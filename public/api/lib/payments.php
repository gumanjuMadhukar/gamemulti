<?php
declare(strict_types=1);
require_once __DIR__ . '/http.php';

/**
 * Top-ups. One rule throughout: UC is credited only after this server has asked the gateway whether the
 * money arrived. Browser redirects and webhooks are just a reason to ask.
 */
const PROVIDERS = [
    'esewa' => ['label' => 'eSewa', 'currency' => 'NPR'],
    'khalti' => ['label' => 'Khalti', 'currency' => 'NPR'],
    'stripe' => ['label' => 'Card (Stripe)', 'currency' => 'USD'],
    'manual' => ['label' => 'Bank / QR transfer', 'currency' => 'NPR'],
];

class PaymentError extends RuntimeException {}

function provider_ready(PDO $pdo, string $p): bool {
    if (!isset(PROVIDERS[$p]) || setting($pdo, $p . '_enabled') !== '1') return false;
    return match ($p) {
        'esewa' => setting($pdo, 'esewa_secret') !== '' && setting($pdo, 'esewa_product_code') !== '',
        'khalti' => setting($pdo, 'khalti_secret') !== '',
        'stripe' => setting($pdo, 'stripe_secret') !== '',
        'manual' => setting($pdo, 'manual_instructions') !== '',
    };
}

function provider_is_test(PDO $pdo, string $p): bool {
    return match ($p) {
        'esewa' => setting($pdo, 'esewa_mode') !== 'live',
        'khalti' => setting($pdo, 'khalti_mode') !== 'live',
        'stripe' => !str_contains(setting($pdo, 'stripe_secret'), '_live_'),
        default => false,
    };
}

function gateway_url(PDO $pdo, string $name): string {
    // Automated tests point every gateway at a local stand-in
    $stub = (string) getenv('EMPIRE_GATEWAY_STUB');
    if ($stub !== '') return "$stub/$name";
    $esewaLive = setting($pdo, 'esewa_mode') === 'live';
    $khalti = setting($pdo, 'khalti_mode') === 'live' ? 'https://khalti.com/api/v2/epayment' : 'https://dev.khalti.com/api/v2/epayment';
    return match ($name) {
        'esewa-form' => $esewaLive ? 'https://epay.esewa.com.np/api/epay/main/v2/form' : 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
        'esewa-status' => $esewaLive ? 'https://esewa.com.np/api/epay/transaction/status/' : 'https://rc.esewa.com.np/api/epay/transaction/status/',
        'khalti-initiate' => "$khalti/initiate/",
        'khalti-lookup' => "$khalti/lookup/",
        'stripe-sessions' => 'https://api.stripe.com/v1/checkout/sessions',
    };
}

/** 135.00 -> "135", 99.50 -> "99.5": eSewa signs the amount as text, so it must be written one way only. */
function plain_amount(string|float $amount): string {
    return rtrim(rtrim(number_format((float) $amount, 2, '.', ''), '0'), '.');
}

function esewa_signature(string $message, string $secret): string {
    return base64_encode(hash_hmac('sha256', $message, $secret, true));
}

/** Create a pending transaction and say where to send the player next. */
function start_checkout(PDO $pdo, array $user, string $packId, string $provider): array {
    if (!provider_ready($pdo, $provider)) throw new PaymentError('This payment method is not available.');
    $q = $pdo->prepare('SELECT * FROM uc_packs WHERE id = ? AND active = 1');
    $q->execute([$packId]);
    $pack = $q->fetch();
    if (!$pack) throw new PaymentError('This pack is no longer on sale.');
    $currency = PROVIDERS[$provider]['currency'];
    $amount = (string) $pack[$currency === 'NPR' ? 'price_npr' : 'price_usd'];
    if ((float) $amount <= 0) throw new PaymentError('This pack is not sold in ' . $currency . '.');
    $uc = (int) $pack['uc'] + (int) $pack['bonus_uc'];

    $key = 'er-' . gmdate('ymdHis') . '-' . bin2hex(random_bytes(8));
    $pdo->prepare(
        "INSERT INTO payment_transactions (user_id, idempotency_key, provider, amount_usd, currency, amount, pack_id, uc_delta, status, meta_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)"
    )->execute([
        $user['id'], $key, $provider, $currency === 'USD' ? $amount : 0, $currency, $amount, $packId, $uc,
        json_encode(['test' => provider_is_test($pdo, $provider)]),
    ]);
    $txId = (int) $pdo->lastInsertId();
    $site = setting($pdo, 'site_url');
    $name = "$uc UC";

    if ($provider === 'manual') {
        return ['kind' => 'manual', 'key' => $key, 'amount' => $amount, 'currency' => $currency, 'instructions' => setting($pdo, 'manual_instructions')];
    }

    if ($provider === 'esewa') {
        $total = plain_amount($amount);
        $code = setting($pdo, 'esewa_product_code');
        return ['kind' => 'form', 'action' => gateway_url($pdo, 'esewa-form'), 'fields' => [
            'amount' => $total,
            'tax_amount' => '0',
            'total_amount' => $total,
            'transaction_uuid' => $key,
            'product_code' => $code,
            'product_service_charge' => '0',
            'product_delivery_charge' => '0',
            // eSewa appends its own ?data=..., so these addresses cannot carry a query string
            'success_url' => "$site/pay/esewa/$key",
            'failure_url' => "$site/pay/esewa/$key",
            'signed_field_names' => 'total_amount,transaction_uuid,product_code',
            'signature' => esewa_signature("total_amount=$total,transaction_uuid=$key,product_code=$code", setting($pdo, 'esewa_secret')),
        ]];
    }

    if ($provider === 'khalti') {
        $r = http_call('POST', gateway_url($pdo, 'khalti-initiate'), khalti_headers($pdo), json_encode([
            'return_url' => "$site/pay/khalti/$key",
            'website_url' => $site,
            'amount' => (int) round((float) $amount * 100),
            'purchase_order_id' => $key,
            'purchase_order_name' => $name,
        ]));
        $ref = (string) ($r['json']['pidx'] ?? '');
        $to = (string) ($r['json']['payment_url'] ?? '');
    } else {
        $r = http_call('POST', gateway_url($pdo, 'stripe-sessions'), stripe_headers($pdo), http_build_query([
            'mode' => 'payment',
            'client_reference_id' => $key,
            'success_url' => "$site/pay/stripe/$key",
            'cancel_url' => "$site/pay/stripe/$key",
            'line_items' => [[
                'quantity' => 1,
                'price_data' => ['currency' => 'usd', 'unit_amount' => (int) round((float) $amount * 100), 'product_data' => ['name' => $name]],
            ]],
        ]));
        $ref = (string) ($r['json']['id'] ?? '');
        $to = (string) ($r['json']['url'] ?? '');
    }
    if ($ref === '' || $to === '') {
        $pdo->prepare("UPDATE payment_transactions SET status = 'failed', note = ? WHERE id = ?")
            ->execute([mb_substr('Gateway refused to start: ' . gateway_error($r), 0, 255), $txId]);
        throw new PaymentError('The payment gateway did not respond correctly. You have not been charged.');
    }
    $pdo->prepare("UPDATE payment_transactions SET meta_json = JSON_SET(meta_json, '$.gatewayRef', ?) WHERE id = ?")->execute([$ref, $txId]);
    return ['kind' => 'redirect', 'url' => $to];
}

function khalti_headers(PDO $pdo): array {
    return ['Authorization: Key ' . setting($pdo, 'khalti_secret'), 'Content-Type: application/json'];
}

function stripe_headers(PDO $pdo): array {
    return ['Authorization: Bearer ' . setting($pdo, 'stripe_secret'), 'Content-Type: application/x-www-form-urlencoded'];
}

function gateway_error(array $r): string {
    if ($r['error'] !== '') return $r['error'];
    $j = $r['json'] ?? [];
    $msg = $j['detail'] ?? $j['error']['message'] ?? $j['error_message'] ?? '';
    return 'HTTP ' . $r['status'] . (is_string($msg) && $msg !== '' ? ": $msg" : '');
}

/** Ask the gateway what happened. @return array{status:string, ref:string, detail:string} status: completed|pending|failed */
function check_with_gateway(PDO $pdo, array $tx): array {
    $say = fn(string $status, string $detail, string $ref = '') => ['status' => $status, 'ref' => $ref, 'detail' => $detail];
    $gatewayRef = (string) ((json_decode((string) $tx['meta_json'], true) ?: [])['gatewayRef'] ?? '');
    $minor = (int) round((float) $tx['amount'] * 100);
    $old = time() - strtotime((string) $tx['created_at']) > 3600;

    if ($tx['provider'] === 'esewa') {
        $r = http_call('GET', gateway_url($pdo, 'esewa-status') . '?' . http_build_query([
            'product_code' => setting($pdo, 'esewa_product_code'),
            'total_amount' => plain_amount($tx['amount']),
            'transaction_uuid' => $tx['idempotency_key'],
        ]));
        $status = strtoupper((string) ($r['json']['status'] ?? ''));
        if ($status === 'COMPLETE') {
            $paid = (int) round((float) str_replace(',', '', (string) ($r['json']['total_amount'] ?? '0')) * 100);
            if ($paid !== $minor || ($r['json']['transaction_uuid'] ?? '') !== $tx['idempotency_key']) return $say('pending', 'Paid amount does not match the order');
            return $say('completed', $status, (string) ($r['json']['ref_id'] ?? ''));
        }
        if ($status === 'CANCELED' || $status === 'FULL_REFUND') return $say('failed', $status);
        // eSewa also answers NOT_FOUND while the player is still on the payment page
        if ($status === 'NOT_FOUND') return $say($old ? 'failed' : 'pending', $status);
        return $say('pending', $status ?: gateway_error($r));
    }

    if ($tx['provider'] === 'khalti') {
        if ($gatewayRef === '') return $say('failed', 'Never reached Khalti');
        $r = http_call('POST', gateway_url($pdo, 'khalti-lookup'), khalti_headers($pdo), json_encode(['pidx' => $gatewayRef]));
        $status = (string) ($r['json']['status'] ?? '');
        if ($status === 'Completed') {
            if ((int) ($r['json']['total_amount'] ?? 0) !== $minor) return $say('pending', 'Paid amount does not match the order');
            return $say('completed', $status, (string) ($r['json']['transaction_id'] ?? ''));
        }
        if (in_array($status, ['User canceled', 'Expired', 'Refunded'], true)) return $say('failed', $status);
        return $say('pending', $status ?: gateway_error($r));
    }

    if ($tx['provider'] === 'stripe') {
        if ($gatewayRef === '') return $say('failed', 'Never reached Stripe');
        $r = http_call('GET', gateway_url($pdo, 'stripe-sessions') . '/' . rawurlencode($gatewayRef), stripe_headers($pdo));
        $j = $r['json'] ?? [];
        if (($j['payment_status'] ?? '') === 'paid') {
            if ((int) ($j['amount_total'] ?? 0) !== $minor || ($j['currency'] ?? '') !== 'usd' || ($j['client_reference_id'] ?? '') !== $tx['idempotency_key']) {
                return $say('pending', 'Paid amount does not match the order');
            }
            return $say('completed', 'paid', (string) ($j['payment_intent'] ?? ''));
        }
        if (($j['status'] ?? '') === 'expired') return $say('failed', 'expired');
        return $say('pending', (string) ($j['payment_status'] ?? '') ?: gateway_error($r));
    }

    return $say('pending', 'Needs a manual decision');
}

function find_tx(PDO $pdo, string $key): ?array {
    $q = $pdo->prepare('SELECT * FROM payment_transactions WHERE idempotency_key = ?');
    $q->execute([$key]);
    return $q->fetch() ?: null;
}

/** Check one transaction and settle it. Safe to call any number of times. */
function settle_tx(PDO $pdo, array $tx): array {
    if ($tx['provider'] === 'manual' || !isset(PROVIDERS[$tx['provider']])) return ['status' => $tx['status'], 'detail' => ''];
    if (in_array($tx['status'], ['completed', 'refunded'], true)) return ['status' => $tx['status'], 'detail' => ''];
    $r = check_with_gateway($pdo, $tx);
    if ($r['status'] === 'completed') {
        complete_tx($pdo, (int) $tx['id'], $r['ref']);
    } elseif ($r['status'] === 'failed') {
        $pdo->prepare("UPDATE payment_transactions SET status = 'failed', note = ? WHERE id = ? AND status = 'pending'")
            ->execute([mb_substr($r['detail'], 0, 255), $tx['id']]);
    }
    return ['status' => $r['status'], 'detail' => $r['detail']];
}

/** Mark paid and credit the UC, exactly once however many callbacks race here. */
function complete_tx(PDO $pdo, int $id, string $ref, string $note = ''): bool {
    $pdo->beginTransaction();
    try {
        $q = $pdo->prepare('SELECT user_id, uc_delta, status FROM payment_transactions WHERE id = ? FOR UPDATE');
        $q->execute([$id]);
        $tx = $q->fetch();
        // 'failed' is included: money can still arrive after a timeout, and then the player must get their UC
        $ok = $tx && in_array($tx['status'], ['pending', 'failed'], true);
        if ($ok) {
            $pdo->prepare("UPDATE payment_transactions SET status = 'completed', completed_at = NOW(), external_ref = COALESCE(NULLIF(?, ''), external_ref), note = ? WHERE id = ?")
                ->execute([mb_substr($ref, 0, 128), mb_substr($note, 0, 255), $id]);
            $pdo->prepare('UPDATE player_profiles SET uc_credits = uc_credits + ? WHERE user_id = ?')->execute([(int) $tx['uc_delta'], $tx['user_id']]);
        }
        $pdo->commit();
        return $ok;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

/** Record a refund and take the UC back. Returns how much UC could not be recovered because it was spent. */
function refund_tx(PDO $pdo, int $id, string $note): int {
    $pdo->beginTransaction();
    try {
        $q = $pdo->prepare('SELECT user_id, uc_delta, status, provider FROM payment_transactions WHERE id = ? FOR UPDATE');
        $q->execute([$id]);
        $tx = $q->fetch();
        if (!$tx || $tx['status'] !== 'completed' || !isset(PROVIDERS[$tx['provider']])) throw new PaymentError('Only completed top-ups can be refunded.');
        $b = $pdo->prepare('SELECT uc_credits FROM player_profiles WHERE user_id = ? FOR UPDATE');
        $b->execute([$tx['user_id']]);
        $have = (int) $b->fetchColumn();
        $take = min($have, (int) $tx['uc_delta']);
        $pdo->prepare('UPDATE player_profiles SET uc_credits = uc_credits - ? WHERE user_id = ?')->execute([$take, $tx['user_id']]);
        $pdo->prepare("UPDATE payment_transactions SET status = 'refunded', note = ? WHERE id = ?")->execute([mb_substr($note, 0, 255), $id]);
        $pdo->commit();
        return (int) $tx['uc_delta'] - $take;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

/** Settle top-ups whose player never came back from the gateway. @return array{checked:int, completed:int, failed:int} */
function recheck_pending(PDO $pdo, int $limit = 25): array {
    $q = $pdo->prepare(
        "SELECT * FROM payment_transactions
         WHERE status = 'pending' AND provider IN ('esewa', 'khalti', 'stripe')
           AND created_at > DATE_SUB(NOW(), INTERVAL 7 DAY) AND created_at < DATE_SUB(NOW(), INTERVAL 2 MINUTE)
         ORDER BY created_at DESC LIMIT " . max(1, $limit)
    );
    $q->execute();
    $out = ['checked' => 0, 'completed' => 0, 'failed' => 0];
    foreach ($q->fetchAll() as $tx) {
        $out['checked']++;
        $s = settle_tx($pdo, $tx)['status'];
        if (isset($out[$s])) $out[$s]++;
    }
    return $out;
}

/** Stripe-Signature: t=<unix>,v1=<hex hmac of "t.body">; several v1 entries appear while a secret is being rolled. */
function stripe_signature_valid(string $body, string $header, string $secret, int $toleranceSec = 300): bool {
    $t = '';
    $sigs = [];
    foreach (explode(',', $header) as $part) {
        [$k, $v] = array_pad(explode('=', trim($part), 2), 2, '');
        if ($k === 't') $t = $v;
        if ($k === 'v1') $sigs[] = $v;
    }
    if ($secret === '' || !ctype_digit($t) || abs(time() - (int) $t) > $toleranceSec) return false;
    $want = hash_hmac('sha256', "$t.$body", $secret);
    foreach ($sigs as $s) if (hash_equals($want, $s)) return true;
    return false;
}
