<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';
require_once dirname(__DIR__) . '/lib/http.php';
require_once dirname(__DIR__) . '/lib/upkeep.php';

/** Health of the web host, database, cPanel account and game server, plus a few safe maintenance jobs. */
function cpanel(PDO $pdo, string $call, array $args = [], int $timeout = 15): array {
    $token = setting($pdo, 'cpanel_token');
    if ($token === '') return ['connected' => false, 'data' => null, 'error' => ''];
    $r = http_call('GET', setting($pdo, 'cpanel_url') . "/execute/$call" . ($args ? '?' . http_build_query($args) : ''), ['Authorization: cpanel ' . setting($pdo, 'cpanel_user') . ':' . $token], null, $timeout);
    // Some cPanel versions wrap the answer in "result"
    $j = $r['json']['result'] ?? $r['json'] ?? [];
    $good = (int) ($j['status'] ?? 0) === 1;
    return ['connected' => $good, 'data' => $good ? ($j['data'] ?? null) : null, 'error' => $good ? '' : (implode(' ', (array) ($j['errors'] ?? [])) ?: $r['error'] ?: 'HTTP ' . $r['status'])];
}

/** False on hosts that switch a function off, which shared hosting often does */
$can = fn(string $fn) => function_exists($fn);
$view = (string) ($_GET['view'] ?? 'health');

if ($method === 'GET' && $view === 'errors') {
    json_response(['ok' => true, 'errors' => $pdo->query('SELECT * FROM client_errors ORDER BY resolved, last_seen DESC LIMIT 100')->fetchAll()]);
}

if ($method === 'GET' && $view === 'log') {
    admin_only($staff); // logs can contain addresses and file paths
    $r = cpanel($pdo, 'Stats/get_site_errors', ['domain' => parse_url(setting($pdo, 'site_url'), PHP_URL_HOST), 'log' => 'error', 'maxlines' => 150]);
    if ($r['connected']) json_response(['ok' => true, 'source' => 'cPanel site error log', 'lines' => array_map(fn($l) => ['at' => (int) ($l['date'] ?? 0), 'text' => (string) ($l['entry'] ?? '')], $r['data'] ?? [])]);
    $file = (string) ini_get('error_log');
    $file = $file !== '' && $file[0] !== '/' && !preg_match('/^[a-z]:/i', $file) ? dirname(__DIR__) . '/' . $file : $file;
    $lines = [];
    if ($file !== '' && is_readable($file)) {
        $size = filesize($file);
        $tail = (string) file_get_contents($file, false, null, max(0, $size - 40000));
        $lines = array_map(fn($t) => ['at' => 0, 'text' => mb_substr($t, 0, 600)], array_slice(array_filter(explode("\n", $tail)), -150));
    }
    json_response(['ok' => true, 'source' => 'PHP error log', 'lines' => array_reverse(array_values($lines)), 'hint' => $r['error'] ?: 'Connect cPanel under Connections to read the full site log.']);
}

if ($method === 'GET') {
    $status = [];
    foreach ($pdo->query("SHOW GLOBAL STATUS WHERE Variable_name IN ('Uptime', 'Threads_connected', 'Questions', 'Slow_queries')")->fetchAll(PDO::FETCH_NUM) as [$k, $v]) $status[$k] = (int) $v;
    $maxConn = (int) $pdo->query('SELECT @@max_connections')->fetchColumn();
    $tables = $pdo->query('SELECT table_name AS name, table_rows AS approx_rows, data_length + index_length AS bytes FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY bytes DESC')->fetchAll();

    $root = dirname(__DIR__, 2);
    $load = $can('sys_getloadavg') ? sys_getloadavg() : false;
    $mem = null;
    if (@is_readable('/proc/meminfo') && preg_match_all('/^(MemTotal|MemAvailable):\s+(\d+)/m', (string) @file_get_contents('/proc/meminfo'), $m)) {
        $kv = array_combine($m[1], $m[2]);
        if (isset($kv['MemTotal'], $kv['MemAvailable'])) $mem = ['total' => $kv['MemTotal'] * 1024, 'used' => ($kv['MemTotal'] - $kv['MemAvailable']) * 1024];
    }

    $site = setting($pdo, 'site_url');
    $host = (string) parse_url($site, PHP_URL_HOST);
    $cert = null;
    $sock = @stream_socket_client("ssl://$host:443", $no, $err, 5, STREAM_CLIENT_CONNECT, stream_context_create(['ssl' => ['capture_peer_cert' => true, 'SNI_enabled' => true, 'peer_name' => $host]]));
    if ($sock) {
        $x = openssl_x509_parse(stream_context_get_params($sock)['options']['ssl']['peer_certificate']);
        if ($x) $cert = ['expiresAt' => gmdate('c', $x['validTo_time_t']), 'daysLeft' => (int) floor(($x['validTo_time_t'] - time()) / 86400), 'issuer' => (string) ($x['issuer']['O'] ?? '')];
        fclose($sock);
    }

    $gs = setting($pdo, 'game_server_url');
    $game = ['configured' => $gs !== '', 'up' => false, 'latencyMs' => null, 'rooms' => null, 'uptimeSec' => null, 'error' => ''];
    if ($gs !== '') {
        $r = http_call('GET', "$gs/api/health", [], null, 6);
        $game = ['up' => !empty($r['json']['ok']), 'latencyMs' => $r['ms'], 'rooms' => $r['json']['rooms'] ?? null, 'uptimeSec' => $r['json']['uptime'] ?? null, 'error' => $r['error']] + $game;
    }

    $usage = cpanel($pdo, 'ResourceUsage/get_usages');
    json_response([
        'ok' => true,
        'php' => ['version' => PHP_VERSION, 'memoryLimit' => ini_get('memory_limit'), 'opcache' => $can('opcache_get_status') && ini_get('opcache.enable') === '1', 'missing' => array_values(array_filter(['curl', 'openssl', 'mbstring', 'pdo_mysql'], fn($e) => !extension_loaded($e)))],
        'host' => [
            'load' => $load ?: null,
            'memory' => $mem,
            'disk' => $can('disk_total_space') && @disk_total_space($root) ? ['total' => disk_total_space($root), 'used' => disk_total_space($root) - disk_free_space($root)] : null,
        ],
        'db' => ['version' => $pdo->getAttribute(PDO::ATTR_SERVER_VERSION), 'uptimeSec' => $status['Uptime'] ?? 0, 'connections' => $status['Threads_connected'] ?? 0, 'maxConnections' => $maxConn, 'slowQueries' => $status['Slow_queries'] ?? 0, 'tables' => $tables],
        'certificate' => $cert,
        'gameServer' => $game,
        'cpanel' => ['connected' => $usage['connected'], 'configured' => setting($pdo, 'cpanel_token') !== '', 'error' => $usage['error'], 'usages' => array_map(
            fn($u) => ['label' => html_entity_decode((string) ($u['description'] ?? $u['id'] ?? '')), 'usage' => $u['usage'] ?? 0, 'maximum' => $u['maximum'] ?? null, 'formatter' => $u['formatter'] ?? null],
            $usage['data'] ?? []
        )],
        'cronLastRun' => raw_settings($pdo)['cron_last_run'] ?? null,
        'encryptionReady' => app_key() !== null,
    ]);
}

$action = (string) ($body['action'] ?? '');
if ($action === 'resolve_error') {
    $pdo->prepare('UPDATE client_errors SET resolved = ? WHERE fingerprint = ?')->execute([!empty($body['resolved']) ? 1 : 0, (string) ($body['fingerprint'] ?? '')]);
    json_response(['ok' => true]);
}
admin_only($staff);
if ($action === 'clean_up') {
    $r = clean_up($pdo);
    audit('clean_up', 'server', 'database', $r);
    json_response(['ok' => true, 'removed' => $r]);
}
if ($action === 'backup') {
    $r = cpanel($pdo, 'Backup/fullbackup_to_homedir', ['homedir' => 'include'], 30);
    if (!$r['connected']) json_response(['ok' => false, 'error' => $r['error'] !== '' ? 'cPanel: ' . $r['error'] : 'Connect cPanel under Connections first.'], 502);
    audit('start_backup', 'server', 'cpanel');
    json_response(['ok' => true]);
}
json_response(['ok' => false, 'error' => 'Unknown action.'], 400);
