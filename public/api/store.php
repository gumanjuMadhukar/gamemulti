<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
send_cors_headers();

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database unavailable.'], 503);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'GET') {
    $rows = $pdo->query('SELECT * FROM store_items WHERE active = 1 ORDER BY rarity DESC, name ASC')->fetchAll();
    json_response(['ok' => true, 'items' => $rows]);
}

if ($method !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

$user = require_auth_user($pdo);
$uid = (int) $user['id'];
$b = read_json_body();
$itemId = preg_replace('/[^a-zA-Z0-9_-]/', '', (string) ($b['itemId'] ?? ''));
$currency = ($b['currency'] ?? 'bp') === 'uc' ? 'uc' : 'bp';

$stmt = $pdo->prepare('SELECT * FROM store_items WHERE id = ? AND active = 1 LIMIT 1');
$stmt->execute([$itemId]);
$item = $stmt->fetch();
if (!$item) {
    json_response(['ok' => false, 'error' => 'Store item not found.'], 404);
}

$discount = max(0, min(90, (int) $item['discount_pct']));
$basePrice = $currency === 'uc' ? (int) $item['price_uc'] : (int) $item['price_bp'];
if ($basePrice <= 0) {
    json_response(['ok' => false, 'error' => 'Item cannot be bought with selected currency.'], 400);
}
$cost = (int) max(1, round($basePrice * (1 - $discount / 100)));

$pdo->beginTransaction();
try {
    $chk = $pdo->prepare('SELECT id FROM player_inventory WHERE user_id = ? AND item_id = ? LIMIT 1');
    $chk->execute([$uid, $itemId]);
    if ($chk->fetch()) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'You already own this item.'], 409);
    }

    $col = $currency === 'uc' ? 'uc_credits' : 'bp_cash';
    $pStmt = $pdo->prepare("SELECT {$col} FROM player_profiles WHERE user_id = ? FOR UPDATE");
    $pStmt->execute([$uid]);
    $bal = (int) ($pStmt->fetchColumn() ?: 0);
    if ($bal < $cost) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'Insufficient ' . strtoupper($currency) . ' balance.'], 400);
    }

    $pdo->prepare("UPDATE player_profiles SET {$col} = {$col} - ? WHERE user_id = ?")->execute([$cost, $uid]);
    $pdo->prepare('INSERT INTO player_inventory (user_id, item_id, category) VALUES (?, ?, ?)')
        ->execute([$uid, $itemId, $item['category']]);

    $idemKey = 'store_' . $uid . '_' . $itemId . '_' . time();
    $pdo->prepare(
        'INSERT INTO payment_transactions (user_id, idempotency_key, provider, uc_delta, bp_delta, status, completed_at, meta_json)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)'
    )->execute([
        $uid,
        $idemKey,
        'store_spend',
        $currency === 'uc' ? -$cost : 0,
        $currency === 'bp' ? -$cost : 0,
        'completed',
        json_encode(['itemId' => $itemId, 'name' => $item['name']]),
    ]);

    $pdo->commit();
} catch (Throwable $e) {
    $pdo->rollBack();
    json_response(['ok' => false, 'error' => 'Store transaction failed.'], 500);
}

json_response(['ok' => true, 'purchased' => $itemId, 'cost' => $cost, 'currency' => $currency, 'profile' => hydrate_player_bundle($pdo, $user)]);
