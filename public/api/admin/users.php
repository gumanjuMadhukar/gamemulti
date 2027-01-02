<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';
$isAdmin = $staff['role'] === 'admin';

$COLS = 'u.id, u.email, u.username, u.role, u.ban_status, u.ban_until, u.ban_reason, u.created_at, u.last_login_at,
         p.level, p.xp, p.rank_tier, p.rank_points, p.bp_cash, p.uc_credits, p.total_matches, p.total_kills, p.total_wins';
$ACTIVE_BAN = "(u.ban_status = 'perm_ban' OR (u.ban_status = 'temp_ban' AND u.ban_until > NOW()))";
$hideEmail = fn(array $u) => $isAdmin ? $u : ['email' => preg_replace('/^(.).*@/', '$1•••@', (string) $u['email'])] + $u;

if ($method === 'GET' && isset($_GET['id'])) {
    $id = (int) $_GET['id'];
    $q = $pdo->prepare("SELECT $COLS FROM users u LEFT JOIN player_profiles p ON p.user_id = u.id WHERE u.id = ?");
    $q->execute([$id]);
    $u = $q->fetch();
    if (!$u) json_response(['ok' => false, 'error' => 'Player not found.'], 404);
    $rows = function (string $sql) use ($pdo, $id): array {
        $q = $pdo->prepare($sql);
        $q->execute([$id]);
        return $q->fetchAll();
    };
    json_response([
        'ok' => true,
        'user' => $hideEmail($u),
        'inventory' => $rows('SELECT i.item_id, i.category, i.acquired_at, s.name FROM player_inventory i LEFT JOIN store_items s ON s.id = i.item_id WHERE i.user_id = ? ORDER BY i.acquired_at DESC'),
        'matches' => $rows('SELECT mode, map_id, placement, total_players, kills, damage, survival_sec, played_at FROM match_history WHERE user_id = ? ORDER BY played_at DESC LIMIT 15'),
        'ledger' => $isAdmin ? $rows('SELECT id, provider, currency, amount, uc_delta, bp_delta, status, note, created_at FROM payment_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 25') : [],
        'sessions' => (int) $rows('SELECT COUNT(*) AS n FROM auth_sessions WHERE user_id = ? AND expires_at > NOW()')[0]['n'],
    ]);
}

if ($method === 'GET') {
    $where = ['1 = 1'];
    $args = [];
    $term = trim((string) ($_GET['q'] ?? ''));
    if ($term !== '') {
        $like = '%' . addcslashes($term, '%_\\') . '%';
        // Searching by email would let moderators confirm addresses they are not shown
        $where[] = $isAdmin ? '(u.username LIKE ? OR u.email LIKE ? OR u.id = ?)' : '(u.username LIKE ? OR u.id = ?)';
        array_push($args, ...($isAdmin ? [$like, $like, (int) $term] : [$like, (int) $term]));
    }
    $filter = (string) ($_GET['filter'] ?? '');
    if ($filter === 'banned') $where[] = $ACTIVE_BAN;
    if ($filter === 'staff') $where[] = "u.role <> 'player'";
    if ($filter === 'paying') $where[] = "EXISTS (SELECT 1 FROM payment_transactions t WHERE t.user_id = u.id AND t.status = 'completed' AND t.amount > 0)";
    $sort = ['newest' => 'u.id DESC', 'seen' => 'u.last_login_at DESC', 'rank' => 'p.rank_points DESC', 'uc' => 'p.uc_credits DESC'][$_GET['sort'] ?? ''] ?? 'u.id DESC';
    $sql = 'FROM users u LEFT JOIN player_profiles p ON p.user_id = u.id WHERE ' . implode(' AND ', $where);
    [$page, $per, $offset] = page_args();
    $count = $pdo->prepare("SELECT COUNT(*) $sql");
    $count->execute($args);
    $q = $pdo->prepare("SELECT $COLS $sql ORDER BY $sort LIMIT $per OFFSET $offset");
    $q->execute($args);
    json_response(['ok' => true, 'total' => (int) $count->fetchColumn(), 'page' => $page, 'per' => $per, 'users' => array_map($hideEmail, $q->fetchAll())]);
}

$id = (int) ($body['userId'] ?? 0);
$action = (string) ($body['action'] ?? '');
$q = $pdo->prepare('SELECT id, username, role FROM users WHERE id = ?');
$q->execute([$id]);
$target = $q->fetch();
if (!$target) json_response(['ok' => false, 'error' => 'Player not found.'], 404);
$self = $id === (int) $staff['id'];
$reason = mb_substr(trim((string) ($body['reason'] ?? '')), 0, 255);
$endSessions = fn() => $pdo->prepare('DELETE FROM auth_sessions WHERE user_id = ?')->execute([$id]);

if ($action === 'ban') {
    if ($self) json_response(['ok' => false, 'error' => 'You cannot suspend yourself.'], 400);
    if (!$isAdmin && $target['role'] !== 'player') json_response(['ok' => false, 'error' => 'Only admins can suspend staff.'], 403);
    $status = in_array($body['banStatus'] ?? '', ['active', 'temp_ban', 'perm_ban'], true) ? $body['banStatus'] : 'active';
    if ($status === 'perm_ban' && !$isAdmin) json_response(['ok' => false, 'error' => 'Only admins can ban permanently.'], 403);
    if ($status !== 'active' && $reason === '') json_response(['ok' => false, 'error' => 'Give a reason; the player will see it.'], 400);
    $hours = max(1, min(8760, (int) ($body['hours'] ?? 24)));
    $until = $status === 'temp_ban' ? gmdate('Y-m-d H:i:s', time() + $hours * 3600) : null;
    $pdo->prepare('UPDATE users SET ban_status = ?, ban_until = ?, ban_reason = ? WHERE id = ?')->execute([$status, $until, $status === 'active' ? null : $reason, $id]);
    if ($status !== 'active') $endSessions();
    audit($status === 'active' ? 'lift_ban' : 'suspend', 'player', $target['username'], ['status' => $status, 'hours' => $status === 'temp_ban' ? $hours : null, 'reason' => $reason]);
    json_response(['ok' => true]);
}

if ($action === 'end_sessions') {
    if (!$isAdmin && $target['role'] !== 'player') json_response(['ok' => false, 'error' => 'Only admins can sign staff out.'], 403);
    $endSessions();
    audit('end_sessions', 'player', $target['username']);
    json_response(['ok' => true]);
}

admin_only($staff);

if ($action === 'adjust_balance') {
    $bp = max(-1000000, min(1000000, (int) ($body['bpDelta'] ?? 0)));
    $uc = max(-1000000, min(1000000, (int) ($body['ucDelta'] ?? 0)));
    $rp = max(-5000, min(5000, (int) ($body['rpDelta'] ?? 0)));
    if ($reason === '') json_response(['ok' => false, 'error' => 'Give a reason for the record.'], 400);
    $pdo->beginTransaction();
    try {
        $p = $pdo->prepare('SELECT bp_cash, uc_credits, rank_points FROM player_profiles WHERE user_id = ? FOR UPDATE');
        $p->execute([$id]);
        $now = $p->fetch();
        if (!$now) throw new RuntimeException('missing profile');
        $newBp = max(0, (int) $now['bp_cash'] + $bp);
        $newUc = max(0, (int) $now['uc_credits'] + $uc);
        $newRp = max(800, (int) $now['rank_points'] + $rp);
        $pdo->prepare('UPDATE player_profiles SET bp_cash = ?, uc_credits = ?, rank_points = ?, rank_tier = ? WHERE user_id = ?')
            ->execute([$newBp, $newUc, $newRp, rank_tier_from_rp($newRp), $id]);
        // In the same ledger as purchases, so every balance can be explained later
        $pdo->prepare("INSERT INTO payment_transactions (user_id, idempotency_key, provider, uc_delta, bp_delta, status, completed_at, note) VALUES (?, ?, 'admin_grant', ?, ?, 'completed', NOW(), ?)")
            ->execute([$id, 'grant_' . bin2hex(random_bytes(12)), $newUc - (int) $now['uc_credits'], $newBp - (int) $now['bp_cash'], $reason]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    audit('adjust_balance', 'player', $target['username'], ['bp' => $bp, 'uc' => $uc, 'rp' => $rp, 'reason' => $reason]);
    json_response(['ok' => true]);
}

if ($action === 'set_role') {
    $role = in_array($body['role'] ?? '', ['player', 'moderator', 'admin'], true) ? $body['role'] : 'player';
    // Also guarantees that at least one admin is always left
    if ($self) json_response(['ok' => false, 'error' => 'Ask another admin to change your own role.'], 400);
    $pdo->prepare('UPDATE users SET role = ? WHERE id = ?')->execute([$role, $id]);
    $endSessions();
    audit('set_role', 'player', $target['username'], ['from' => $target['role'], 'to' => $role]);
    json_response(['ok' => true]);
}

if ($action === 'reset_password') {
    $temp = rtrim(strtr(base64_encode(random_bytes(9)), '+/', 'xy'), '=');
    $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash($temp, PASSWORD_DEFAULT), $id]);
    $endSessions();
    audit('reset_password', 'player', $target['username']);
    json_response(['ok' => true, 'temporaryPassword' => $temp]);
}

if ($action === 'grant_item' || $action === 'remove_item') {
    $itemId = (string) ($body['itemId'] ?? '');
    if ($action === 'grant_item') {
        $i = $pdo->prepare('SELECT id, category FROM store_items WHERE id = ?');
        $i->execute([$itemId]);
        $item = $i->fetch();
        if (!$item) json_response(['ok' => false, 'error' => 'No such store item.'], 404);
        $pdo->prepare('INSERT IGNORE INTO player_inventory (user_id, item_id, category) VALUES (?, ?, ?)')->execute([$id, $item['id'], $item['category']]);
    } else {
        $pdo->prepare('DELETE FROM player_inventory WHERE user_id = ? AND item_id = ?')->execute([$id, $itemId]);
    }
    audit($action, 'player', $target['username'], ['item' => $itemId]);
    json_response(['ok' => true]);
}

if ($action === 'delete_account') {
    if ($self || $target['role'] !== 'player') json_response(['ok' => false, 'error' => 'Staff accounts cannot be deleted. Change the role first.'], 400);
    if (($body['confirm'] ?? '') !== $target['username']) json_response(['ok' => false, 'error' => 'Type the username exactly to confirm.'], 400);
    $paid = $pdo->prepare("SELECT COUNT(*) FROM payment_transactions WHERE user_id = ? AND amount > 0 AND status IN ('completed', 'refunded')");
    $paid->execute([$id]);
    if ((int) $paid->fetchColumn() > 0) {
        // Deleting the row would also delete payment records that have to be kept
        $gone = 'deleted_' . $id;
        $pdo->prepare("UPDATE users SET email = ?, username = ?, password_hash = '', ban_status = 'perm_ban', ban_reason = 'Account deleted' WHERE id = ?")->execute([$gone . '@invalid', $gone, $id]);
        $endSessions();
        audit('anonymise_account', 'player', (string) $id);
        json_response(['ok' => true, 'kept' => 'payment records']);
    }
    $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
    audit('delete_account', 'player', (string) $id);
    json_response(['ok' => true]);
}

json_response(['ok' => false, 'error' => 'Unknown action.'], 400);
