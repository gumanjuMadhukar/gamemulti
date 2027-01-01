<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/config.php';
send_cors_headers();

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database unavailable.'], 503);
}

$admin = require_admin_user($pdo);
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $rows = $pdo->query('SELECT * FROM game_releases ORDER BY id ASC')->fetchAll();
    json_response(['ok' => true, 'releases' => $rows]);
}

if ($method !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

$b = read_json_body();
$id = preg_replace('/[^a-z0-9_-]/', '', strtolower((string) ($b['id'] ?? '')));
$status = in_array($b['status'] ?? '', ['live', 'beta', 'maintenance', 'disabled'], true) ? $b['status'] : 'live';
$version = substr(trim((string) ($b['version'] ?? '1.0.0')), 0, 24);
$xpMult = max(0.5, min(10.0, (float) ($b['xp_multiplier'] ?? 1.0)));
$bpMult = max(0.5, min(10.0, (float) ($b['bp_multiplier'] ?? 1.0)));
$banner = substr(trim((string) ($b['banner_message'] ?? '')), 0, 255);
$forceUpdate = !empty($b['force_update']) ? 1 : 0;

if ($id === '') {
    json_response(['ok' => false, 'error' => 'Invalid release id.'], 400);
}

$pdo->prepare(
    'UPDATE game_releases
     SET status = ?, version = ?, xp_multiplier = ?, bp_multiplier = ?, banner_message = ?, force_update = ?
     WHERE id = ?'
)->execute([$status, $version, $xpMult, $bpMult, $banner, $forceUpdate, $id]);

log_admin_action($pdo, (int) $admin['id'], 'update_release', 'game_release', $id, [
    'status' => $status,
    'version' => $version,
    'xp_multiplier' => $xpMult,
    'bp_multiplier' => $bpMult,
]);

$rows = $pdo->query('SELECT * FROM game_releases ORDER BY id ASC')->fetchAll();
json_response(['ok' => true, 'releases' => $rows]);
