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
    $q = trim((string) ($_GET['q'] ?? ''));
    if ($q !== '') {
        $like = '%' . $q . '%';
        $stmt = $pdo->prepare(
            'SELECT u.id, u.email, u.username, u.role, u.ban_status, u.ban_until, u.ban_reason, u.created_at,
                    p.level, p.xp, p.rank_tier, p.rank_points, p.bp_cash, p.uc_credits, p.total_kills, p.total_wins
             FROM users u
             LEFT JOIN player_profiles p ON p.user_id = u.id
             WHERE u.username LIKE ? OR u.email LIKE ?
             ORDER BY u.id DESC LIMIT 50'
        );
        $stmt->execute([$like, $like]);
        $users = $stmt->fetchAll();
    } else {
        $users = $pdo->query(
            'SELECT u.id, u.email, u.username, u.role, u.ban_status, u.ban_until, u.ban_reason, u.created_at,
                    p.level, p.xp, p.rank_tier, p.rank_points, p.bp_cash, p.uc_credits, p.total_kills, p.total_wins
             FROM users u
             LEFT JOIN player_profiles p ON p.user_id = u.id
             ORDER BY u.id DESC LIMIT 50'
        )->fetchAll();
    }
    json_response(['ok' => true, 'users' => $users]);
}

if ($method !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

$b = read_json_body();
$targetId = (int) ($b['userId'] ?? 0);
$action = (string) ($b['action'] ?? '');
if ($targetId <= 0) {
    json_response(['ok' => false, 'error' => 'Invalid userId.'], 400);
}

if ($action === 'ban') {
    $status = in_array($b['banStatus'] ?? '', ['active', 'muted', 'temp_ban', 'perm_ban'], true) ? $b['banStatus'] : 'active';
    $reason = substr(trim((string) ($b['reason'] ?? '')), 0, 255);
    $hours = max(1, min(8760, (int) ($b['hours'] ?? 24)));
    $until = $status === 'temp_ban' ? gmdate('Y-m-d H:i:s', time() + $hours * 3600) : null;
    $pdo->prepare('UPDATE users SET ban_status = ?, ban_until = ?, ban_reason = ? WHERE id = ?')
        ->execute([$status, $until, $reason, $targetId]);
    log_admin_action($pdo, (int) $admin['id'], 'moderate_user', 'user', (string) $targetId, ['status' => $status, 'reason' => $reason]);
} elseif ($action === 'adjust_balance') {
    $bp = (int) ($b['bpDelta'] ?? 0);
    $uc = (int) ($b['ucDelta'] ?? 0);
    $rp = (int) ($b['rpDelta'] ?? 0);
    $pdo->prepare(
        'UPDATE player_profiles
         SET bp_cash = GREATEST(0, CAST(bp_cash AS SIGNED) + ?),
             uc_credits = GREATEST(0, CAST(uc_credits AS SIGNED) + ?),
             rank_points = GREATEST(800, rank_points + ?)
         WHERE user_id = ?'
    )->execute([$bp, $uc, $rp, $targetId]);
    $newRp = (int) $pdo->query("SELECT rank_points FROM player_profiles WHERE user_id = {$targetId}")->fetchColumn();
    $pdo->prepare('UPDATE player_profiles SET rank_tier = ? WHERE user_id = ?')->execute([rank_tier_from_rp($newRp), $targetId]);
    log_admin_action($pdo, (int) $admin['id'], 'adjust_balance', 'user', (string) $targetId, ['bp' => $bp, 'uc' => $uc, 'rp' => $rp]);
} elseif ($action === 'set_role' && ($admin['role'] ?? '') === 'admin') {
    $role = in_array($b['role'] ?? '', ['player', 'moderator', 'admin'], true) ? $b['role'] : 'player';
    $pdo->prepare('UPDATE users SET role = ? WHERE id = ?')->execute([$role, $targetId]);
    log_admin_action($pdo, (int) $admin['id'], 'set_role', 'user', (string) $targetId, ['role' => $role]);
} elseif ($action === 'reset_password' && ($admin['role'] ?? '') === 'admin') {
    $newPass = (string) ($b['newPassword'] ?? '');
    if (strlen($newPass) < 6) json_response(['ok' => false, 'error' => 'Password must be >= 6 chars.'], 400);
    $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash($newPass, PASSWORD_DEFAULT), $targetId]);
    log_admin_action($pdo, (int) $admin['id'], 'reset_password', 'user', (string) $targetId, []);
} else {
    json_response(['ok' => false, 'error' => 'Action not permitted.'], 403);
}

json_response(['ok' => true]);
