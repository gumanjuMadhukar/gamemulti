<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
send_cors_headers();

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database unavailable.'], 503);
}

$action = (string) ($_GET['action'] ?? 'rewarded_ad');
$raw = file_get_contents('php://input') ?: '';
$body = json_decode($raw, true) ?: [];

$UC_PACKS = [
    'pack-60' => ['uc' => 60, 'usd' => 0.99],
    'pack-325' => ['uc' => 325, 'usd' => 4.99],
    'pack-660' => ['uc' => 660, 'usd' => 9.99],
    'pack-1800' => ['uc' => 1800, 'usd' => 24.99],
];

if ($action === 'create_intent') {
    $user = require_auth_user($pdo);
    $packId = (string) ($body['packId'] ?? 'pack-60');
    $provider = in_array($body['provider'] ?? '', ['stripe', 'paypal', 'razorpay', 'esewa'], true) ? $body['provider'] : 'stripe';
    if (!isset($UC_PACKS[$packId])) {
        json_response(['ok' => false, 'error' => 'Unknown currency pack.'], 400);
    }
    $pack = $UC_PACKS[$packId];
    $idem = 'intent_' . bin2hex(random_bytes(12));
    $pdo->prepare(
        'INSERT INTO payment_transactions (user_id, idempotency_key, provider, amount_usd, uc_delta, status, meta_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)'
    )->execute([$user['id'], $idem, $provider, $pack['usd'], $pack['uc'], 'pending', json_encode(['packId' => $packId])]);

    json_response([
        'ok' => true,
        'idempotencyKey' => $idem,
        'provider' => $provider,
        'amountUsd' => $pack['usd'],
        'ucAmount' => $pack['uc'],
        'message' => 'Pending payment intent created. Complete via gateway webhook to credit UC.',
    ]);
}

if ($action === 'webhook') {
    // HMAC-SHA256 signature verification ready for Stripe / PayPal / Razorpay / eSewa gateways
    $sig = $_SERVER['HTTP_X_PAYMENT_SIGNATURE'] ?? '';
    $secret = getenv('EMPIRE_PAYMENT_SECRET') ?: PAYMENT_WEBHOOK_SECRET;
    $expected = hash_hmac('sha256', $raw, $secret);
    if (!$sig || !hash_equals($expected, $sig)) {
        json_response(['ok' => false, 'error' => 'Invalid webhook signature.'], 401);
    }

    $idem = (string) ($body['idempotencyKey'] ?? '');
    $extRef = (string) ($body['externalRef'] ?? '');
    if ($idem === '') {
        json_response(['ok' => false, 'error' => 'Missing idempotencyKey.'], 400);
    }

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT * FROM payment_transactions WHERE idempotency_key = ? FOR UPDATE');
        $stmt->execute([$idem]);
        $tx = $stmt->fetch();
        if (!$tx) {
            $pdo->rollBack();
            json_response(['ok' => false, 'error' => 'Transaction not found.'], 404);
        }
        if ($tx['status'] === 'completed') {
            $pdo->commit();
            json_response(['ok' => true, 'duplicate' => true]);
        }

        $pdo->prepare('UPDATE payment_transactions SET status = "completed", external_ref = ? WHERE id = ?')
            ->execute([$extRef, $tx['id']]);
        if ((int) $tx['uc_delta'] > 0) {
            $pdo->prepare('UPDATE player_profiles SET uc_credits = uc_credits + ? WHERE user_id = ?')
                ->execute([(int) $tx['uc_delta'], (int) $tx['user_id']]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'Webhook processing error.'], 500);
    }

    json_response(['ok' => true, 'creditedUc' => (int) $tx['uc_delta']]);
}

if ($action === 'rewarded_ad') {
    $user = require_auth_user($pdo);
    $uid = (int) $user['id'];
    $stmt = $pdo->prepare('SELECT last_ad_claim_at FROM player_profiles WHERE user_id = ? LIMIT 1');
    $stmt->execute([$uid]);
    $last = $stmt->fetchColumn();
    if ($last && (time() - strtotime((string) $last)) < 60 * 60 * 4) {
        json_response(['ok' => false, 'error' => 'Daily rewarded crate is on cooldown (every 4 hours).'], 429);
    }

    $bpGrant = 250;
    $idem = 'ad_' . $uid . '_' . date('YmdH');
    $pdo->beginTransaction();
    try {
        $pdo->prepare('UPDATE player_profiles SET bp_cash = bp_cash + ?, last_ad_claim_at = NOW() WHERE user_id = ?')
            ->execute([$bpGrant, $uid]);
        $pdo->prepare(
            'INSERT IGNORE INTO payment_transactions (user_id, idempotency_key, provider, bp_delta, status)
             VALUES (?, ?, "rewarded_ad", ?, "completed")'
        )->execute([$uid, $idem, $bpGrant]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'Failed to claim reward.'], 500);
    }

    json_response(['ok' => true, 'bpGranted' => $bpGrant, 'profile' => hydrate_player_bundle($pdo, $user)]);
}

json_response(['ok' => false, 'error' => 'Unknown payment action.'], 400);
