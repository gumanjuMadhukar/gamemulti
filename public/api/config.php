<?php
declare(strict_types=1);

/**
 * Empire Rule (by madhukargumanju) — Shared PHP 8.2 API Config, Auth & Admin Middleware
 */

// Real credentials live only on the server, in api/config.local.php. Deploys never touch that file, e.g.:
//   <?php putenv('EMPIRE_DB_PASS=...'); putenv('EMPIRE_APP_KEY=a-long-random-string');
// EMPIRE_APP_KEY encrypts the gateway keys and tokens saved in the admin panel.
if (is_file(__DIR__ . '/config.local.php')) {
    require __DIR__ . '/config.local.php';
}

date_default_timezone_set('UTC');
ini_set('display_errors', '0');

require_once __DIR__ . '/lib/schema.php';
require_once __DIR__ . '/lib/settings.php';
require_once __DIR__ . '/lib/limits.php';

const DB_HOST = 'localhost';
const DB_NAME = 'emperor_empirerule';
const DB_USER = 'emperor_empirerule';
const DB_PASS = 'CHANGE_ME_STRONG_PASSWORD';
const CURRENT_SEASON_ID = 'S01';

function send_cors_headers(): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '*';
    header("Access-Control-Allow-Origin: {$origin}");
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Payment-Signature');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');

    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function json_response(array $payload, int $status = 200): never {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function get_pdo(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) return $pdo;

    $host = getenv('EMPIRE_DB_HOST') ?: DB_HOST;
    $name = getenv('EMPIRE_DB_NAME') ?: DB_NAME;
    $user = getenv('EMPIRE_DB_USER') ?: DB_USER;
    $pass = getenv('EMPIRE_DB_PASS') ?: DB_PASS;

    $dsn = "mysql:host={$host};dbname={$name};charset=utf8mb4";
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '+00:00'",
    ]);
    try {
        ensure_schema($pdo);
    } catch (Throwable $e) {
        error_log('Empire Rule schema update failed: ' . $e->getMessage());
        $pdo = null;
        throw $e;
    }
    return $pdo;
}

function get_bearer_token(): ?string {
    $hdr = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? '';
    if (!$hdr && function_exists('getallheaders')) {
        $all = getallheaders();
        $hdr = $all['Authorization'] ?? $all['authorization'] ?? '';
    }
    if (preg_match('/^Bearer\s+([A-Za-z0-9._-]+)$/', trim($hdr), $m)) {
        return $m[1];
    }
    return null;
}

function reject_if_banned(array $user): void {
    if (($user['ban_status'] ?? 'active') === 'perm_ban') {
        json_response(['ok' => false, 'error' => 'Account permanently banned: ' . ($user['ban_reason'] ?: 'Policy violation')], 403);
    }
    if (($user['ban_status'] ?? 'active') === 'temp_ban' && !empty($user['ban_until']) && strtotime($user['ban_until']) > time()) {
        json_response(['ok' => false, 'error' => 'Account suspended until ' . $user['ban_until']], 403);
    }
}

function require_auth_user(PDO $pdo): array {
    $token = get_bearer_token();
    if (!$token) {
        json_response(['ok' => false, 'error' => 'Missing authentication token.'], 401);
    }
    $hash = hash('sha256', $token);
    $stmt = $pdo->prepare(
        'SELECT u.id, u.email, u.username, u.role, u.ban_status, u.ban_until, u.ban_reason
         FROM auth_sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > NOW()
         LIMIT 1'
    );
    $stmt->execute([$hash]);
    $user = $stmt->fetch();
    if (!$user) {
        json_response(['ok' => false, 'error' => 'Session expired or invalid.'], 401);
    }
    reject_if_banned($user);
    return $user;
}

/** Signed-in player, or null when there is no valid session. Never ends the request. */
function optional_user_id(PDO $pdo): ?int {
    $token = get_bearer_token();
    if (!$token) return null;
    $stmt = $pdo->prepare('SELECT user_id FROM auth_sessions WHERE token_hash = ? AND expires_at > NOW()');
    $stmt->execute([hash('sha256', $token)]);
    $id = $stmt->fetchColumn();
    return $id === false ? null : (int) $id;
}

function log_admin_action(PDO $pdo, int $adminId, string $action, string $targetType, string $targetId, array $details = []): void {
    // Deliberately not caught: an admin change that cannot be recorded should fail loudly
    $pdo->prepare(
        'INSERT INTO admin_audit_logs (admin_user_id, action, target_type, target_id, details_json)
         VALUES (?, ?, ?, ?, ?)'
    )->execute([$adminId, $action, $targetType, $targetId, json_encode($details, JSON_UNESCAPED_UNICODE)]);
}

function default_loadout(): array {
    return [
        'outfitId' => 'outfit-ranger',
        'helmetId' => 'helm-tac-olive',
        'backpackId' => 'bag-assault-tan',
        'vehicleId' => 'veh-bullet-green',
        'weaponSkins' => [
            'rifle' => 'skin-m4-graphite',
            'pistol' => 'skin-p92-matte',
            'shotgun' => 'skin-s12-carbon',
            'sniper' => 'skin-awm-olive',
            'knife' => 'skin-karambit-steel',
        ],
    ];
}

function default_settings(): array {
    return [
        'preset' => 'balanced',
        'quality' => 'medium',
        'renderScale' => 1.0,
        'dynamicDpr' => true,
        'shadows' => true,
        'bloom' => true,
        'particleDensity' => 1.0,
        'drawDistance' => 900,
        'fpsCap' => 60,
        'masterVol' => 0.85,
        'sfxVol' => 0.9,
        'radioVol' => 0.45,
        'voiceVol' => 0.8,
        'crosshairColor' => '#fde047',
        'crosshairSize' => 8,
        'crosshairGap' => 6,
        'crosshairDot' => true,
        'sensitivity' => 1.0,
        'scope2xSens' => 0.85,
        'scope4xSens' => 0.65,
        'scope8xSens' => 0.42,
        'vehicleSens' => 1.0,
        'invertY' => false,
        'keybinds' => [
            'moveForward' => 'w',
            'moveBack' => 's',
            'moveLeft' => 'a',
            'moveRight' => 'd',
            'sprint' => 'shift',
            'jump' => ' ',
            'crouch' => 'c',
            'prone' => 'z',
            'leanLeft' => 'q',
            'leanRight' => 'e',
            'freeLook' => 'alt',
            'reload' => 'r',
            'fireMode' => 'b',
            'interact' => 'f',
        ],
    ];
}

function rank_tier_from_rp(int $rp): string {
    if ($rp >= 4700) return 'Conqueror';
    if ($rp >= 4200) return 'Ace';
    if ($rp >= 3700) return 'Crown I';
    if ($rp >= 3500) return 'Crown III';
    if ($rp >= 3200) return 'Crown V';
    if ($rp >= 2900) return 'Diamond I';
    if ($rp >= 2700) return 'Diamond III';
    if ($rp >= 2500) return 'Diamond V';
    if ($rp >= 2200) return 'Platinum II';
    if ($rp >= 2000) return 'Platinum V';
    if ($rp >= 1700) return 'Gold II';
    if ($rp >= 1500) return 'Gold V';
    if ($rp >= 1300) return 'Silver III';
    return 'Bronze V';
}

function hydrate_player_bundle(PDO $pdo, array $user): array {
    $uid = (int) $user['id'];

    $profStmt = $pdo->prepare('SELECT * FROM player_profiles WHERE user_id = ? LIMIT 1');
    $profStmt->execute([$uid]);
    $profile = $profStmt->fetch();

    if (!$profile) {
        $ins = $pdo->prepare('INSERT INTO player_profiles (user_id, equipped_loadout, claimed_rewards) VALUES (?, ?, ?)');
        $ins->execute([$uid, json_encode(default_loadout()), json_encode([])]);
        $profStmt->execute([$uid]);
        $profile = $profStmt->fetch();
    }

    $invStmt = $pdo->prepare('SELECT item_id, category FROM player_inventory WHERE user_id = ? ORDER BY acquired_at ASC');
    $invStmt->execute([$uid]);
    $inventory = $invStmt->fetchAll();

    $setStmt = $pdo->prepare('SELECT settings_json FROM player_settings WHERE user_id = ? LIMIT 1');
    $setStmt->execute([$uid]);
    $setRow = $setStmt->fetch();
    $settings = $setRow ? (json_decode($setRow['settings_json'], true) ?: default_settings()) : default_settings();

    $histStmt = $pdo->prepare(
        'SELECT id, mode, map_id, team_size, placement, total_players, kills, headshots, damage, survival_sec, rp_delta, xp_earned, bp_earned, played_at
         FROM match_history WHERE user_id = ? ORDER BY played_at DESC LIMIT 20'
    );
    $histStmt->execute([$uid]);
    $history = $histStmt->fetchAll();

    return [
        'id' => $uid,
        'email' => $user['email'],
        'username' => $user['username'],
        'role' => $user['role'] ?? 'player',
        'banStatus' => $user['ban_status'] ?? 'active',
        'avatarId' => $profile['avatar_id'],
        'level' => (int) $profile['level'],
        'xp' => (int) $profile['xp'],
        'rankTier' => $profile['rank_tier'],
        'rankPoints' => (int) $profile['rank_points'],
        'seasonId' => $profile['season_id'],
        'currencies' => [
            'bp' => (int) $profile['bp_cash'],
            'uc' => (int) $profile['uc_credits'],
            'silver' => (int) $profile['silver_frags'],
        ],
        'stats' => [
            'matches' => (int) $profile['total_matches'],
            'wins' => (int) $profile['total_wins'],
            'kills' => (int) $profile['total_kills'],
            'damage' => (int) $profile['total_damage'],
        ],
        'ownedInventory' => array_map(fn($r) => ['itemId' => $r['item_id'], 'category' => $r['category']], $inventory),
        'equippedLoadout' => json_decode($profile['equipped_loadout'], true) ?: default_loadout(),
        'claimedRewards' => json_decode($profile['claimed_rewards'], true) ?: [],
        'userSettings' => array_replace_recursive(default_settings(), $settings),
        'matchHistory' => $history,
    ];
}
