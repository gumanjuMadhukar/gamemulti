<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';
admin_only($staff);
$where = '1 = 1';
$args = [];
$term = trim((string) ($_GET['q'] ?? ''));
if ($term !== '') {
    $like = '%' . addcslashes($term, '%_\\') . '%';
    $where = '(u.username LIKE ? OR a.action LIKE ? OR a.target_id LIKE ?)';
    $args = [$like, $like, $like];
}
[$page, $per, $offset] = page_args(50);
$count = $pdo->prepare("SELECT COUNT(*) FROM admin_audit_logs a INNER JOIN users u ON u.id = a.admin_user_id WHERE $where");
$count->execute($args);
$q = $pdo->prepare("SELECT a.id, u.username AS admin, a.action, a.target_type, a.target_id, a.details_json, a.created_at FROM admin_audit_logs a INNER JOIN users u ON u.id = a.admin_user_id WHERE $where ORDER BY a.id DESC LIMIT $per OFFSET $offset");
$q->execute($args);
json_response(['ok' => true, 'total' => (int) $count->fetchColumn(), 'page' => $page, 'per' => $per, 'rows' => $q->fetchAll()]);
