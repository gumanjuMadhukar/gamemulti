<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
send_cors_headers();

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database unavailable.'], 503);
}

$user = require_auth_user($pdo);
$uid = (int) $user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    json_response(['ok' => true, 'profile' => hydrate_player_bundle($pdo, $user)]);
}

if ($method !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

$body = read_json_body();
$section = (string) ($body['section'] ?? 'all');

if ($section === 'settings' || isset($body['userSettings'])) {
    $merged = array_replace_recursive(default_settings(), is_array($body['userSettings'] ?? null) ? $body['userSettings'] : []);
    $pdo->prepare(
        'INSERT INTO player_settings (user_id, settings_json) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE settings_json = VALUES(settings_json)'
    )->execute([$uid, json_encode($merged)]);
}

if ($section === 'loadout' || isset($body['equippedLoadout'])) {
    $loadout = is_array($body['equippedLoadout'] ?? null) ? $body['equippedLoadout'] : default_loadout();
    $pdo->prepare('UPDATE player_profiles SET equipped_loadout = ? WHERE user_id = ?')
        ->execute([json_encode($loadout), $uid]);
}

if ($section === 'unlock_item' && isset($body['itemId'])) {
    // The price comes from the store table; the browser only says which price it showed the player
    $q = $pdo->prepare('SELECT id, category, price_bp, discount_pct FROM store_items WHERE id = ? AND active = 1 AND price_bp > 0');
    $q->execute([(string) $body['itemId']]);
    $item = $q->fetch();
    if (!$item) json_response(['ok' => false, 'error' => 'This item is not on sale.'], 404);
    $cost = (int) max(1, round((int) $item['price_bp'] * (1 - (int) $item['discount_pct'] / 100)));
    if ($cost > (int) ($body['costBp'] ?? 0)) {
        json_response(['ok' => false, 'error' => "The price is now $cost BP."], 409);
    }
    $pdo->beginTransaction();
    try {
        $own = $pdo->prepare('INSERT IGNORE INTO player_inventory (user_id, item_id, category) VALUES (?, ?, ?)');
        $own->execute([$uid, $item['id'], $item['category']]);
        $paid = true;
        if ($own->rowCount() === 1) {
            $pay = $pdo->prepare('UPDATE player_profiles SET bp_cash = bp_cash - ? WHERE user_id = ? AND bp_cash >= ?');
            $pay->execute([$cost, $uid, $cost]);
            $paid = $pay->rowCount() === 1;
        }
        if (!$paid) {
            $pdo->rollBack();
            json_response(['ok' => false, 'error' => 'Insufficient BP cash.'], 400);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'Purchase failed.'], 500);
    }
}

if ($section === 'claim_reward' && isset($body['rewardId'])) {
    // Mirrors SEASON_TASKS in src/utils/ranks.ts: [profile column, target, BP, XP]
    $tasks = [
        's01-first-drop' => ['total_matches', 1, 200, 120],
        's01-eliminator' => ['total_kills', 5, 350, 180],
        's01-sharpshooter' => ['total_damage', 600, 400, 220],
        's01-winner' => ['total_wins', 1, 650, 350],
        's01-veteran' => ['total_kills', 20, 900, 500],
    ];
    $rid = (string) $body['rewardId'];
    if (!isset($tasks[$rid])) json_response(['ok' => false, 'error' => 'Unknown reward.'], 404);
    [$column, $target, $bpGrant, $xpGrant] = $tasks[$rid];
    $pdo->beginTransaction();
    $stmt = $pdo->prepare('SELECT * FROM player_profiles WHERE user_id = ? FOR UPDATE');
    $stmt->execute([$uid]);
    $row = $stmt->fetch();
    $claimed = json_decode($row['claimed_rewards'], true) ?: [];
    if ((int) $row[$column] < $target) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'This task is not finished yet.'], 400);
    }
    if (!in_array($rid, $claimed, true)) {
        $claimed[] = $rid;
        $newXp = (int) $row['xp'] + $xpGrant;
        $pdo->prepare('UPDATE player_profiles SET claimed_rewards = ?, bp_cash = bp_cash + ?, xp = ?, level = ? WHERE user_id = ?')
            ->execute([json_encode($claimed), $bpGrant, $newXp, (int) floor($newXp / 500) + 1, $uid]);
    }
    $pdo->commit();
}

json_response(['ok' => true, 'profile' => hydrate_player_bundle($pdo, $user)]);
