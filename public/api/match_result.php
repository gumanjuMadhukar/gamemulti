<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/lib/modes.php';
send_cors_headers();

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database unavailable.'], 503);
}

$user = require_auth_user($pdo);
$uid = (int) $user['id'];
$b = read_json_body();
// No real match ends this often; stops a script from farming currency
if (!within_limit($pdo, 'match', (string) $uid, 12, 600)) {
    json_response(['ok' => false, 'error' => 'Too many match results.'], 429);
}

$mode = in_array($b['mode'] ?? '', ['classic', 'ranked', 'arcade'], true) ? $b['mode'] : 'classic';
$teamSize = in_array($b['teamSize'] ?? '', ['solo', 'duo', 'squad'], true) ? $b['teamSize'] : 'squad';
$mapId = preg_replace('/[^a-z0-9_-]/', '', strtolower((string) ($b['mapId'] ?? 'kathmandu'))) ?: 'kathmandu';
$totalPlayers = max(2, min(100, (int) ($b['totalPlayers'] ?? ($mode === 'arcade' ? 10 : 24))));
$placement = max(1, min($totalPlayers, (int) ($b['placement'] ?? 1)));
$kills = max(0, min(50, (int) ($b['kills'] ?? 0)));
$headshots = max(0, min($kills, (int) ($b['headshots'] ?? 0)));
$damage = max(0, min(15000, (int) ($b['damage'] ?? 0)));
$survivalSec = max(0, min(3600, (int) ($b['survivalSec'] ?? 0)));

// Server-authoritative RP, XP & BP formula
$isWin = $placement === 1;
$placementRatio = 1.0 - (($placement - 1) / max(1, $totalPlayers - 1));
$rpDelta = 0;
if ($mode === 'ranked') {
    $rpDelta = (int) round(($placementRatio * 48) - 18 + ($kills * 7) + ($headshots * 2) + ($damage / 180));
} elseif ($mode === 'classic') {
    $rpDelta = (int) round(($placementRatio * 18) + ($kills * 3));
}
$mult = reward_multipliers($pdo, $mode);
$xpEarned = (int) round((60 + ($placementRatio * 140) + ($kills * 28) + ($headshots * 10) + ($survivalSec * 0.25)) * $mult['xp']);
$bpEarned = (int) round((80 + ($placementRatio * 180) + ($kills * 35) + ($isWin ? 150 : 0)) * $mult['bp']);

$pdo->beginTransaction();
try {
    $pStmt = $pdo->prepare('SELECT xp, rank_points FROM player_profiles WHERE user_id = ? FOR UPDATE');
    $pStmt->execute([$uid]);
    $row = $pStmt->fetch();
    $newXp = (int) ($row['xp'] ?? 0) + $xpEarned;
    $newLevel = (int) floor($newXp / 500) + 1;
    $newRp = max(800, (int) ($row['rank_points'] ?? 1200) + $rpDelta);
    $newTier = rank_tier_from_rp($newRp);

    $pdo->prepare(
        'UPDATE player_profiles
         SET xp = ?, level = ?, rank_points = ?, rank_tier = ?,
             bp_cash = bp_cash + ?, total_matches = total_matches + 1,
             total_wins = total_wins + ?, total_kills = total_kills + ?, total_damage = total_damage + ?
         WHERE user_id = ?'
    )->execute([$newXp, $newLevel, $newRp, $newTier, $bpEarned, $isWin ? 1 : 0, $kills, $damage, $uid]);

    $pdo->prepare(
        'INSERT INTO match_history (user_id, mode, map_id, team_size, placement, total_players, kills, headshots, damage, survival_sec, rp_delta, xp_earned, bp_earned)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([$uid, $mode, $mapId, $teamSize, $placement, $totalPlayers, $kills, $headshots, $damage, $survivalSec, $rpDelta, $xpEarned, $bpEarned]);

    $pdo->commit();
} catch (Throwable $e) {
    $pdo->rollBack();
    json_response(['ok' => false, 'error' => 'Failed to save match result.'], 500);
}

json_response([
    'ok' => true,
    'summary' => [
        'mode' => $mode,
        'placement' => $placement,
        'totalPlayers' => $totalPlayers,
        'kills' => $kills,
        'headshots' => $headshots,
        'damage' => $damage,
        'rpDelta' => $rpDelta,
        'xpEarned' => $xpEarned,
        'bpEarned' => $bpEarned,
        'rankTier' => $newTier,
        'rankPoints' => $newRp,
    ],
    'profile' => hydrate_player_bundle($pdo, $user),
]);
