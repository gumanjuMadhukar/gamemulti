<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
send_cors_headers();

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => true, 'rows' => []]);
}

$mode = (string) ($_GET['mode'] ?? 'ranked');
if ($mode === 'overall') {
    $rows = $pdo->query(
        'SELECT u.username, p.level, p.rank_tier, p.rank_points, p.total_wins, p.total_kills, p.total_damage
         FROM player_profiles p
         INNER JOIN users u ON u.id = p.user_id
         ORDER BY p.rank_points DESC, p.total_kills DESC
         LIMIT 50'
    )->fetchAll();
} else {
    $safe = in_array($mode, ['classic', 'ranked', 'arcade', 'vice', 'race'], true) ? $mode : 'ranked';
    $stmt = $pdo->prepare(
        'SELECT u.username, p.level, p.rank_tier, p.rank_points,
                SUM(CASE WHEN m.placement = 1 THEN 1 ELSE 0 END) AS total_wins,
                SUM(m.kills) AS total_kills,
                SUM(m.damage) AS total_damage
         FROM match_history m
         INNER JOIN users u ON u.id = m.user_id
         INNER JOIN player_profiles p ON p.user_id = m.user_id
         WHERE m.mode = ?
         GROUP BY m.user_id, u.username, p.level, p.rank_tier, p.rank_points
         ORDER BY total_wins DESC, total_kills DESC
         LIMIT 50'
    );
    $stmt->execute([$safe]);
    $rows = $stmt->fetchAll();
}

json_response(['ok' => true, 'mode' => $mode, 'rows' => $rows]);
