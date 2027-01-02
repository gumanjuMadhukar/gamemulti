<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';

$days = (int) ($_GET['days'] ?? 30);
if (!in_array($days, [7, 30, 90], true)) $days = 30;
$since = gmdate('Y-m-d', time() - ($days - 1) * 86400);
$before = gmdate('Y-m-d', time() - (2 * $days - 1) * 86400);

$one = function (string $sql, array $args = []) use ($pdo): float {
    $q = $pdo->prepare($sql);
    $q->execute($args);
    return (float) ($q->fetchColumn() ?: 0);
};
/** Current period and the one before it, for the change figure on each tile */
$both = fn(string $expr, string $from, string $col) => [
    'now' => $one("SELECT $expr FROM $from AND $col >= ?", [$since]),
    'before' => $one("SELECT $expr FROM $from AND $col >= ? AND $col < ?", [$before, $since]),
];
$daily = function (string $expr, string $from, string $col) use ($pdo, $since, $days): array {
    $q = $pdo->prepare("SELECT DATE($col), $expr FROM $from AND $col >= ? GROUP BY DATE($col)");
    $q->execute([$since]);
    $map = $q->fetchAll(PDO::FETCH_KEY_PAIR);
    $out = [];
    for ($i = 0; $i < $days; $i++) $out[] = (float) ($map[gmdate('Y-m-d', strtotime($since) + $i * 86400)] ?? 0);
    return $out;
};

// Sandbox payments complete like real ones, so they are kept out of the revenue figures
$paid = "payment_transactions WHERE status = 'completed' AND amount > 0 AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta_json, '$.test')), 'false') NOT IN ('true', '1')";
$sum = 'COALESCE(SUM(amount), 0)';
$dates = [];
for ($i = 0; $i < $days; $i++) $dates[] = gmdate('Y-m-d', strtotime($since) + $i * 86400);

$isAdmin = $staff['role'] === 'admin';
$online = $pdo->query('SELECT mode, COUNT(*) AS n FROM usage_sessions WHERE last_seen_at > DATE_SUB(NOW(), INTERVAL 150 SECOND) GROUP BY mode ORDER BY n DESC')->fetchAll();

$group = function (string $col) use ($pdo, $since): array {
    $q = $pdo->prepare("SELECT $col AS label, COUNT(*) AS n, ROUND(AVG(NULLIF(fps, 0))) AS fps FROM usage_sessions WHERE started_at >= ? GROUP BY $col ORDER BY n DESC LIMIT 8");
    $q->execute([$since]);
    return $q->fetchAll();
};

json_response([
    'ok' => true,
    'days' => $days,
    'dates' => $dates,
    'online' => $online,
    'totals' => [
        'players' => (int) $one('SELECT COUNT(*) FROM users'),
        'signups' => $both('COUNT(*)', 'users WHERE 1', 'created_at'),
        'visits' => $both('COUNT(*)', 'usage_sessions WHERE 1', 'started_at'),
        'matches' => $both('COUNT(*)', 'match_history WHERE 1', 'played_at'),
        'avgMinutes' => round($one('SELECT AVG(TIMESTAMPDIFF(SECOND, started_at, last_seen_at)) / 60 FROM usage_sessions WHERE started_at >= ?', [$since]), 1),
        'npr' => $isAdmin ? $both($sum, "$paid AND currency = 'NPR'", 'completed_at') : null,
        'usd' => $isAdmin ? $both($sum, "$paid AND currency = 'USD'", 'completed_at') : null,
    ],
    'daily' => [
        'visits' => $daily('COUNT(*)', 'usage_sessions WHERE 1', 'started_at'),
        'signups' => $daily('COUNT(*)', 'users WHERE 1', 'created_at'),
        'matches' => $daily('COUNT(*)', 'match_history WHERE 1', 'played_at'),
        'npr' => $isAdmin ? $daily($sum, "$paid AND currency = 'NPR'", 'completed_at') : null,
    ],
    'byMode' => $group('mode'),
    'byDevice' => $group('device'),
    'byQuality' => $group('quality'),
    'attention' => [
        'manualPayments' => $isAdmin ? (int) $one("SELECT COUNT(*) FROM payment_transactions WHERE provider = 'manual' AND status = 'pending' AND external_ref IS NOT NULL") : 0,
        'openErrors' => (int) $one('SELECT COUNT(*) FROM client_errors WHERE resolved = 0 AND last_seen > DATE_SUB(NOW(), INTERVAL 7 DAY)'),
        'notLive' => $pdo->query("SELECT label, status FROM game_releases WHERE status IN ('maintenance', 'disabled')")->fetchAll(),
    ],
]);
