<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/lib/payments.php';
send_cors_headers();

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database unavailable.'], 503);
}

$action = (string) ($_GET['action'] ?? 'rewarded_ad');

if ($action === 'packs') {
    $packs = $pdo->query('SELECT id, uc, bonus_uc, price_npr, price_usd FROM uc_packs WHERE active = 1 ORDER BY sort_order, uc')->fetchAll();
    $providers = [];
    foreach (PROVIDERS as $id => $p) {
        if (provider_ready($pdo, $id)) $providers[] = ['id' => $id, 'label' => $p['label'], 'currency' => $p['currency'], 'test' => provider_is_test($pdo, $id)];
    }
    json_response(['ok' => true, 'packs' => $packs, 'providers' => $providers]);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

$raw = file_get_contents('php://input') ?: '';
$body = json_decode($raw, true) ?: [];

if ($action === 'stripe_webhook') {
    if (!stripe_signature_valid($raw, (string) ($_SERVER['HTTP_STRIPE_SIGNATURE'] ?? ''), setting($pdo, 'stripe_webhook_secret'))) {
        json_response(['ok' => false, 'error' => 'Invalid signature.'], 400);
    }
    $type = (string) ($body['type'] ?? '');
    if (str_starts_with($type, 'checkout.session.')) {
        $tx = find_tx($pdo, (string) ($body['data']['object']['client_reference_id'] ?? ''));
        if ($tx && $tx['provider'] === 'stripe') settle_tx($pdo, $tx);
    }
    json_response(['ok' => true]);
}

$user = require_auth_user($pdo);
$uid = (int) $user['id'];

if ($action === 'checkout') {
    if (!within_limit($pdo, 'checkout', (string) $uid, 12, 3600)) {
        json_response(['ok' => false, 'error' => 'Too many checkouts. Please try again later.'], 429);
    }
    try {
        $next = start_checkout($pdo, $user, (string) ($body['packId'] ?? ''), (string) ($body['provider'] ?? ''));
    } catch (PaymentError $e) {
        json_response(['ok' => false, 'error' => $e->getMessage()], 400);
    }
    json_response(['ok' => true, 'next' => $next]);
}

if ($action === 'manual_reference') {
    $ref = trim((string) ($body['reference'] ?? ''));
    if (!preg_match('/^[\w .\/-]{4,64}$/', $ref)) {
        json_response(['ok' => false, 'error' => 'Enter the transfer reference (4-64 letters or digits).'], 400);
    }
    $tx = find_tx($pdo, (string) ($body['key'] ?? ''));
    if (!$tx || (int) $tx['user_id'] !== $uid || $tx['provider'] !== 'manual' || $tx['status'] !== 'pending') {
        json_response(['ok' => false, 'error' => 'Top-up request not found.'], 404);
    }
    $dup = $pdo->prepare("SELECT COUNT(*) FROM payment_transactions WHERE provider = 'manual' AND external_ref = ? AND id <> ?");
    $dup->execute([$ref, $tx['id']]);
    if ((int) $dup->fetchColumn() > 0) {
        json_response(['ok' => false, 'error' => 'This reference has already been submitted.'], 409);
    }
    $pdo->prepare('UPDATE payment_transactions SET external_ref = ? WHERE id = ?')->execute([$ref, $tx['id']]);
    json_response(['ok' => true]);
}

if ($action === 'rewarded_ad') {
    $bpGrant = 250;
    $pdo->beginTransaction();
    try {
        // The cooldown is part of the update, so two quick taps cannot both collect
        $claim = $pdo->prepare(
            'UPDATE player_profiles SET bp_cash = bp_cash + ?, last_ad_claim_at = NOW()
             WHERE user_id = ? AND (last_ad_claim_at IS NULL OR last_ad_claim_at < DATE_SUB(NOW(), INTERVAL 4 HOUR))'
        );
        $claim->execute([$bpGrant, $uid]);
        $claimed = $claim->rowCount() === 1;
        if ($claimed) {
            $pdo->prepare(
                "INSERT INTO payment_transactions (user_id, idempotency_key, provider, bp_delta, status, completed_at)
                 VALUES (?, ?, 'rewarded_ad', ?, 'completed', NOW())"
            )->execute([$uid, 'ad_' . $uid . '_' . bin2hex(random_bytes(8)), $bpGrant]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'Failed to claim reward.'], 500);
    }
    if (!$claimed) json_response(['ok' => false, 'error' => 'The free crate is available every 4 hours.'], 429);
    json_response(['ok' => true, 'bpGranted' => $bpGrant, 'profile' => hydrate_player_bundle($pdo, $user)]);
}

json_response(['ok' => false, 'error' => 'Unknown payment action.'], 400);
