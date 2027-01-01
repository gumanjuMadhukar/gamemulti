<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/config.php';
send_cors_headers();

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database unavailable.'], 503);
}

require_admin_user($pdo);

$totalUsers = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
$activeSessions = (int) $pdo->query('SELECT COUNT(*) FROM auth_sessions WHERE expires_at > NOW()')->fetchColumn();
$totalMatches = (int) $pdo->query('SELECT COUNT(*) FROM match_history')->fetchColumn();
$revenueUsd = (float) $pdo->query('SELECT COALESCE(SUM(amount_usd), 0) FROM payment_transactions WHERE status = "completed"')->fetchColumn();
$byMode = $pdo->query('SELECT mode, COUNT(*) AS cnt FROM match_history GROUP BY mode')->fetchAll();
$audits = $pdo->query(
    'SELECT a.id, u.username AS admin_name, a.action, a.target_type, a.target_id, a.details_json, a.created_at
     FROM admin_audit_logs a
     INNER JOIN users u ON u.id = a.admin_user_id
     ORDER BY a.created_at DESC LIMIT 30'
)->fetchAll();

json_response([
    'ok' => true,
    'telemetry' => [
        'totalUsers' => $totalUsers,
        'activeSessions' => $activeSessions,
        'totalMatches' => $totalMatches,
        'revenueUsd' => round($revenueUsd, 2),
        'matchesByMode' => $byMode,
        'phpVersion' => PHP_VERSION,
        'serverTime' => gmdate('c'),
        'dbOk' => true,
    ],
    'auditLogs' => $audits,
]);
