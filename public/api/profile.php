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

if ($section === 'unlock_item' && isset($body['itemId'], $body['category'])) {
    $itemId = preg_replace('/[^a-zA-Z0-9_-]/', '', (string) $body['itemId']);
    $cat = (string) $body['category'];
    $allowed = ['outfit', 'helmet', 'backpack', 'weapon_skin', 'emote'];
    $costBp = max(0, (int) ($body['costBp'] ?? 0));
    if (in_array($cat, $allowed, true) && $itemId !== '') {
        $pdo->beginTransaction();
        try {
            $prof = $pdo->prepare('SELECT bp_cash FROM player_profiles WHERE user_id = ? FOR UPDATE');
            $prof->execute([$uid]);
            $cash = (int) ($prof->fetchColumn() ?: 0);
            if ($costBp > $cash) {
                $pdo->rollBack();
                json_response(['ok' => false, 'error' => 'Insufficient BP cash.'], 400);
            }
            if ($costBp > 0) {
                $pdo->prepare('UPDATE player_profiles SET bp_cash = bp_cash - ? WHERE user_id = ?')->execute([$costBp, $uid]);
            }
            $pdo->prepare('INSERT IGNORE INTO player_inventory (user_id, item_id, category) VALUES (?, ?, ?)')
                ->execute([$uid, $itemId, $cat]);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            json_response(['ok' => false, 'error' => 'Purchase failed.'], 500);
        }
    }
}

if ($section === 'claim_reward' && isset($body['rewardId'])) {
    $rid = preg_replace('/[^a-zA-Z0-9_-]/', '', (string) $body['rewardId']);
    $bpGrant = min(2000, max(0, (int) ($body['bp'] ?? 200)));
    $xpGrant = min(1000, max(0, (int) ($body['xp'] ?? 100)));
    if ($rid !== '') {
        $stmt = $pdo->prepare('SELECT claimed_rewards, xp FROM player_profiles WHERE user_id = ?');
        $stmt->execute([$uid]);
        $row = $stmt->fetch();
        $claimed = $row ? (json_decode($row['claimed_rewards'], true) ?: []) : [];
        if (!in_array($rid, $claimed, true)) {
            $claimed[] = $rid;
            $newXp = (int) ($row['xp'] ?? 0) + $xpGrant;
            $newLvl = (int) floor($newXp / 500) + 1;
            $pdo->prepare('UPDATE player_profiles SET claimed_rewards = ?, bp_cash = bp_cash + ?, xp = ?, level = ? WHERE user_id = ?')
                ->execute([json_encode($claimed), $bpGrant, $newXp, $newLvl, $uid]);
        }
    }
}

json_response(['ok' => true, 'profile' => hydrate_player_bundle($pdo, $user)]);
