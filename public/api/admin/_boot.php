<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/config.php';
send_cors_headers();

/**
 * Included first by every admin endpoint. Leaves $pdo, $staff, $method and $body ready.
 * Moderators may look and may suspend players; anything touching money, roles, releases or the server needs an admin.
 */
try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database unavailable. Check the credentials in api/config.local.php.'], 503);
}
$staff = require_auth_user($pdo);
if (!in_array($staff['role'], ['admin', 'moderator'], true)) {
    json_response(['ok' => false, 'error' => 'This account has no admin access.'], 403);
}
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'GET' && $method !== 'POST') json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
$body = $method === 'POST' ? read_json_body() : [];

set_exception_handler(function (Throwable $e): void {
    error_log('Admin API: ' . $e);
    json_response(['ok' => false, 'error' => 'Something went wrong on the server. Details are in the PHP error log.'], 500);
});

function admin_only(array $staff): void {
    if ($staff['role'] !== 'admin') json_response(['ok' => false, 'error' => 'Only admins can do this.'], 403);
}

function audit(string $action, string $type, string $id, array $details = []): void {
    global $pdo, $staff;
    log_admin_action($pdo, (int) $staff['id'], $action, $type, $id, $details);
}

function page_args(int $per = 25): array {
    $page = max(1, min(10000, (int) ($_GET['page'] ?? 1)));
    return [$page, $per, ($page - 1) * $per];
}

/** Stream rows as a spreadsheet. Cells starting with = + - @ are quoted so Excel cannot run them as formulas. */
function send_csv(string $name, array $columns, PDOStatement $rows): never {
    header('Content-Type: text/csv; charset=utf-8', true);
    header('Content-Disposition: attachment; filename="' . $name . '"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, $columns, ',', '"', '');
    while ($r = $rows->fetch(PDO::FETCH_NUM)) {
        fputcsv($out, array_map(fn($v) => is_string($v) && !is_numeric($v) && preg_match('/^[=+\-@\t\r]/', $v) ? "'" . $v : $v, $r), ',', '"', '');
    }
    exit;
}
