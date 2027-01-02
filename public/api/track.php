<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
send_cors_headers();

/** Anonymous heartbeat (once a minute while playing) and crash reports, for the admin panel's usage figures. */
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') json_response(['ok' => false], 405);
try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false], 503);
}
$b = read_json_body();
// Generous, because whole campuses and mobile networks share one address
if (!within_limit($pdo, 'track', client_ip(), 600, 300)) json_response(['ok' => false], 429);
$word = fn(string $k, int $max) => substr((string) preg_replace('/[^\w .:-]/', '', is_scalar($b[$k] ?? '') ? (string) ($b[$k] ?? '') : ''), 0, $max);

if (isset($b['error'])) {
    if (!within_limit($pdo, 'client-error', client_ip(), 20, 600)) json_response(['ok' => false], 429);
    $message = mb_substr(trim(is_string($b['error']) ? $b['error'] : ''), 0, 300);
    $source = mb_substr(is_string($b['source'] ?? null) ? $b['source'] : '', 0, 200);
    if ($message === '') json_response(['ok' => false], 400);
    $fp = sha1($message . '|' . $source);
    $u = $pdo->prepare('UPDATE client_errors SET hits = hits + 1, last_seen = NOW(), build = ?, resolved = 0 WHERE fingerprint = ?');
    $u->execute([$word('build', 16), $fp]);
    if ($u->rowCount() === 0) {
        // Capped, so a broken or hostile client cannot fill the table
        $pdo->prepare(
            'INSERT IGNORE INTO client_errors (fingerprint, message, source, build, first_seen, last_seen)
             SELECT ?, ?, ?, ?, NOW(), NOW() FROM DUAL WHERE (SELECT COUNT(*) FROM client_errors) < 500'
        )->execute([$fp, $message, $source, $word('build', 16)]);
    }
    json_response(['ok' => true]);
}

$sid = (string) ($b['sid'] ?? '');
if (!preg_match('/^[0-9a-f]{32}$/', $sid)) json_response(['ok' => false], 400);
$pdo->prepare(
    'INSERT INTO usage_sessions (id, user_id, started_at, last_seen_at, mode, device, quality, fps, build)
     VALUES (?, ?, NOW(), NOW(), ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE last_seen_at = NOW(), user_id = COALESCE(VALUES(user_id), user_id), mode = VALUES(mode),
       quality = VALUES(quality), fps = IF(VALUES(fps) > 0, VALUES(fps), fps), build = VALUES(build)'
)->execute([
    $sid, optional_user_id($pdo), $word('mode', 24) ?: 'menu', ($b['device'] ?? '') === 'mobile' ? 'mobile' : 'desktop',
    $word('quality', 12), max(0, min(500, (int) ($b['fps'] ?? 0))), $word('build', 16),
]);
json_response(['ok' => true]);
