<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
send_cors_headers();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';
$body = read_json_body();
if (!$action && isset($body['action'])) $action = (string) $body['action'];

try {
    $pdo = get_pdo();
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => 'Database connection failed. Set the credentials in api/config.local.php.'], 503);
}

if ($method === 'GET' && $action === 'me') {
    $user = require_auth_user($pdo);
    json_response(['ok' => true, 'profile' => hydrate_player_bundle($pdo, $user)]);
}

if ($method !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

if ($action === 'logout') {
    $token = get_bearer_token();
    if ($token) {
        $pdo->prepare('DELETE FROM auth_sessions WHERE token_hash = ?')->execute([hash('sha256', $token)]);
    }
    json_response(['ok' => true]);
}

$email = strtolower(trim((string) ($body['email'] ?? '')));
$password = (string) ($body['password'] ?? '');

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    json_response(['ok' => false, 'error' => 'Enter a valid email address.'], 400);
}
if (strlen($password) < 6) {
    json_response(['ok' => false, 'error' => 'Password must be at least 6 characters.'], 400);
}

if ($action === 'register') {
    if (!within_limit($pdo, 'register', client_ip(), 20, 3600)) {
        json_response(['ok' => false, 'error' => 'Too many new accounts from this network. Please try again later.'], 429);
    }
    $username = trim((string) ($body['username'] ?? ''));
    if (!preg_match('/^[A-Za-z0-9_]{3,20}$/', $username)) {
        json_response(['ok' => false, 'error' => 'Username must be 3–20 chars (letters, numbers, underscore).'], 400);
    }

    $chk = $pdo->prepare('SELECT id, email, username FROM users WHERE email = ? OR username = ? LIMIT 1');
    $chk->execute([$email, $username]);
    if ($existing = $chk->fetch()) {
        $msg = strtolower($existing['email']) === $email ? 'Email is already registered.' : 'Username is already taken.';
        json_response(['ok' => false, 'error' => $msg], 409);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $pdo->beginTransaction();
    try {
        $ins = $pdo->prepare('INSERT INTO users (email, username, password_hash, last_login_at) VALUES (?, ?, ?, NOW())');
        $ins->execute([$email, $username, $hash]);
        $uid = (int) $pdo->lastInsertId();

        // Only scripts/local.mjs sets this, on a developer's own computer: whoever signs up first there runs the place
        if (getenv('EMPIRE_FIRST_ADMIN') === '1' && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
            && (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn() === 0) {
            $pdo->prepare("UPDATE users SET role = 'admin' WHERE id = ?")->execute([$uid]);
        }

        $pdo->prepare('INSERT INTO player_profiles (user_id, equipped_loadout, claimed_rewards) VALUES (?, ?, ?)')->execute([
            $uid,
            json_encode(default_loadout()),
            json_encode([]),
        ]);
        $pdo->prepare('INSERT INTO player_settings (user_id, settings_json) VALUES (?, ?)')->execute([
            $uid,
            json_encode(default_settings()),
        ]);
        $starterItems = [
            ['outfit-ranger', 'outfit'],
            ['helm-tac-olive', 'helmet'],
            ['bag-assault-tan', 'backpack'],
            ['skin-m4-graphite', 'weapon_skin'],
            ['skin-p92-matte', 'weapon_skin'],
            ['skin-s12-carbon', 'weapon_skin'],
            ['skin-awm-olive', 'weapon_skin'],
            ['skin-karambit-steel', 'weapon_skin'],
        ];
        $invIns = $pdo->prepare('INSERT INTO player_inventory (user_id, item_id, category) VALUES (?, ?, ?)');
        foreach ($starterItems as [$itemId, $cat]) {
            $invIns->execute([$uid, $itemId, $cat]);
        }

        $token = bin2hex(random_bytes(32));
        $pdo->prepare('INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))')
            ->execute([$uid, hash('sha256', $token)]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'Registration failed.'], 500);
    }

    $user = ['id' => $uid, 'email' => $email, 'username' => $username];
    json_response(['ok' => true, 'token' => $token, 'profile' => hydrate_player_bundle($pdo, $user)], 201);
}

if ($action === 'login') {
    // Counted per account and network, so nobody can lock another player out from elsewhere
    $who = $email . '|' . client_ip();
    if (!within_limit($pdo, 'login', $who, 8, 900)) {
        json_response(['ok' => false, 'error' => 'Too many attempts. Wait 15 minutes and try again.'], 429);
    }
    $stmt = $pdo->prepare('SELECT id, email, username, password_hash, role, ban_status, ban_until, ban_reason FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) {
        json_response(['ok' => false, 'error' => 'Invalid email or password.'], 401);
    }
    reject_if_banned($user);
    clear_limit($pdo, 'login', $who);

    $pdo->prepare('UPDATE users SET last_login_at = NOW() WHERE id = ?')->execute([$user['id']]);
    $token = bin2hex(random_bytes(32));
    $pdo->prepare('INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))')
        ->execute([$user['id'], hash('sha256', $token), $user['role'] === 'player' ? 720 : 12]); // staff sign in daily

    json_response(['ok' => true, 'token' => $token, 'profile' => hydrate_player_bundle($pdo, $user)]);
}

json_response(['ok' => false, 'error' => 'Unknown auth action.'], 400);
