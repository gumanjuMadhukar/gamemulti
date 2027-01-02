<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';
require_once dirname(__DIR__) . '/lib/http.php';

/** Game modes (live, maintenance, multipliers, banner) and deploys through GitHub Actions. */
$WORKFLOW = 'deploy-cpanel.yml';

function github(PDO $pdo, string $method, string $path, ?array $body = null): array {
    $headers = ['Accept: application/vnd.github+json', 'X-GitHub-Api-Version: 2022-11-28'];
    $token = setting($pdo, 'github_token');
    if ($token !== '') $headers[] = 'Authorization: Bearer ' . $token;
    return http_call($method, 'https://api.github.com/repos/' . setting($pdo, 'github_repo') . $path, $headers, $body === null ? null : json_encode($body));
}

if ($method === 'GET' && ($_GET['view'] ?? '') === 'deploys') {
    $r = github($pdo, 'GET', '/actions/workflows/' . $WORKFLOW . '/runs?per_page=15');
    $runs = array_map(fn(array $x) => [
        'id' => $x['id'], 'status' => $x['status'], 'conclusion' => $x['conclusion'], 'event' => $x['event'],
        'commit' => substr((string) $x['head_sha'], 0, 7), 'sha' => $x['head_sha'],
        'title' => (string) ($x['event'] === 'workflow_dispatch' ? $x['display_title'] : explode("\n", (string) ($x['head_commit']['message'] ?? ''))[0]),
        'startedAt' => $x['run_started_at'], 'updatedAt' => $x['updated_at'], 'url' => $x['html_url'],
    ], $r['json']['workflow_runs'] ?? []);
    $buildFile = dirname(__DIR__, 2) . '/build.json';
    json_response([
        'ok' => true,
        'live' => is_file($buildFile) ? json_decode((string) file_get_contents($buildFile), true) : null,
        'runs' => $runs,
        'problem' => $r['status'] === 200 ? '' : 'GitHub: ' . ($r['error'] ?: 'HTTP ' . $r['status']),
        'canDeploy' => $staff['role'] === 'admin' && setting($pdo, 'github_token') !== '',
    ]);
}

if ($method === 'GET') {
    json_response(['ok' => true, 'releases' => $pdo->query("SELECT * FROM game_releases ORDER BY id = 'global' DESC, label")->fetchAll()]);
}
admin_only($staff);

if (($body['action'] ?? '') === 'deploy') {
    $sha = strtolower(trim((string) ($body['sha'] ?? '')));
    if ($sha !== '' && !preg_match('/^[0-9a-f]{40}$/', $sha)) json_response(['ok' => false, 'error' => 'Invalid commit.'], 400);
    if (setting($pdo, 'github_token') === '') json_response(['ok' => false, 'error' => 'Add a GitHub token under Connections first.'], 400);
    // Recorded before the call: a deploy must never happen without a trace of who started it
    audit($sha === '' ? 'deploy_latest' : 'deploy_version', 'deploy', $sha === '' ? 'develop' : substr($sha, 0, 7));
    $r = github($pdo, 'POST', "/actions/workflows/$WORKFLOW/dispatches", ['ref' => 'develop', 'inputs' => ['version' => $sha]]);
    if ($r['status'] < 200 || $r['status'] >= 300) {
        json_response(['ok' => false, 'error' => 'GitHub refused the deploy: ' . ($r['json']['message'] ?? $r['error'] ?: 'HTTP ' . $r['status'])], 502);
    }
    json_response(['ok' => true]);
}

$id = (string) ($body['id'] ?? '');
if (!in_array($body['status'] ?? '', ['live', 'beta', 'maintenance', 'disabled'], true)) json_response(['ok' => false, 'error' => 'Unknown status.'], 400);
$mult = fn(string $k) => max(0.5, min(10.0, round((float) ($body[$k] ?? 1), 2)));
$row = [$body['status'], mb_substr(trim((string) ($body['version'] ?? '1.0.0')), 0, 24), $mult('xp_multiplier'), $mult('bp_multiplier'), mb_substr(trim((string) ($body['banner_message'] ?? '')), 0, 255), !empty($body['force_update']) ? 1 : 0];
$exists = $pdo->prepare('SELECT COUNT(*) FROM game_releases WHERE id = ?');
$exists->execute([$id]);
if ((int) $exists->fetchColumn() === 0) json_response(['ok' => false, 'error' => 'Unknown mode.'], 404);
$pdo->prepare('UPDATE game_releases SET status = ?, version = ?, xp_multiplier = ?, bp_multiplier = ?, banner_message = ?, force_update = ? WHERE id = ?')->execute([...$row, $id]);
audit('update_mode', 'mode', $id, ['status' => $row[0], 'xp' => $row[2], 'bp' => $row[3], 'banner' => $row[4], 'forceUpdate' => $row[5]]);
json_response(['ok' => true]);
