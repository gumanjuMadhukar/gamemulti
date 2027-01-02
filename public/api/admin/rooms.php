<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';
require_once dirname(__DIR__) . '/lib/http.php';

/** Live multiplayer rooms, relayed from the Node game server. Its key never reaches the browser. */
function game_server(PDO $pdo, string $method, string $path, ?array $body = null): array {
    $url = setting($pdo, 'game_server_url');
    if ($url === '' || setting($pdo, 'game_server_key') === '') {
        json_response(['ok' => false, 'notConnected' => true, 'error' => 'The game server is not connected. Add its address and key under Connections.'], 409);
    }
    $r = http_call($method, $url . $path, ['Authorization: Bearer ' . setting($pdo, 'game_server_key'), 'Content-Type: application/json'], $body === null ? null : json_encode($body), 8);
    if ($r['status'] === 200 && $r['json']) return $r['json'] + ['latencyMs' => $r['ms']];
    $why = $r['status'] === 401 ? 'it rejected the key' : ($r['status'] === 404 ? 'it runs an older version without admin support' : ($r['error'] ?: 'HTTP ' . $r['status']));
    json_response(['ok' => false, 'error' => "The game server did not answer as expected: $why."], 502);
}

if ($method === 'GET') json_response(['ok' => true] + game_server($pdo, 'GET', '/api/admin/rooms'));

$action = (string) ($body['action'] ?? '');
if (!in_array($action, ['announce', 'close_room', 'kick'], true)) json_response(['ok' => false, 'error' => 'Unknown action.'], 400);
if ($action !== 'kick') admin_only($staff);
$cmd = [
    'type' => $action,
    'room' => mb_substr((string) ($body['room'] ?? ''), 0, 8),
    'playerId' => mb_substr((string) ($body['playerId'] ?? ''), 0, 16),
    'text' => mb_substr(trim((string) ($body['text'] ?? '')), 0, 200),
];
if ($action === 'announce' && $cmd['text'] === '') json_response(['ok' => false, 'error' => 'Write a message first.'], 400);
$r = game_server($pdo, 'POST', '/api/admin/command', $cmd);
audit($action, 'room', $cmd['room'] ?: 'all', array_filter(['player' => $cmd['playerId'], 'text' => $cmd['text']]));
json_response(['ok' => true] + $r);
