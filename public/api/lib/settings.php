<?php
declare(strict_types=1);

/** Everything the admin panel can configure. Secrets are encrypted at rest and never sent back out. */
const SETTING_DEFS = [
    'site_url' => ['default' => 'https://game.madhukargumanju.com.np', 'type' => 'url'],
    'esewa_enabled' => ['default' => '0', 'type' => 'bool'],
    'esewa_mode' => ['default' => 'test', 'type' => 'mode'],
    'esewa_product_code' => ['default' => 'EPAYTEST'],
    'esewa_secret' => ['secret' => true],
    'khalti_enabled' => ['default' => '0', 'type' => 'bool'],
    'khalti_mode' => ['default' => 'test', 'type' => 'mode'],
    'khalti_secret' => ['secret' => true],
    'stripe_enabled' => ['default' => '0', 'type' => 'bool'],
    'stripe_secret' => ['secret' => true],
    'stripe_webhook_secret' => ['secret' => true],
    'manual_enabled' => ['default' => '0', 'type' => 'bool'],
    'manual_instructions' => ['default' => '', 'max' => 1000],
    'cpanel_url' => ['default' => 'https://madhukargumanju.com.np:2083', 'type' => 'url'],
    'cpanel_user' => ['default' => 'emperor'],
    'cpanel_token' => ['secret' => true],
    'github_repo' => ['default' => 'gumanjuMadhukar/gamemulti', 'pattern' => '~^[\w.-]+/[\w.-]+$~'],
    'github_token' => ['secret' => true],
    'game_server_url' => ['default' => '', 'type' => 'url'],
    'game_server_key' => ['secret' => true],
];

class SettingError extends RuntimeException {}

function app_key(): ?string {
    $k = (string) getenv('EMPIRE_APP_KEY');
    return strlen($k) >= 16 ? hash('sha256', $k, true) : null;
}

function encrypt_secret(string $plain): string {
    $key = app_key();
    if ($key === null) {
        throw new SettingError('Set EMPIRE_APP_KEY (16+ characters) in api/config.local.php before saving keys.');
    }
    $iv = random_bytes(12);
    $tag = '';
    $cipher = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
    return base64_encode($iv . $tag . $cipher);
}

/** Empty string when nothing is stored or EMPIRE_APP_KEY has changed since it was saved. */
function decrypt_secret(string $stored): string {
    $raw = base64_decode($stored, true);
    $key = app_key();
    if ($key === null || $raw === false || strlen($raw) < 29) return '';
    $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
    return $plain === false ? '' : $plain;
}

function raw_settings(PDO $pdo, bool $reload = false): array {
    static $cache = null;
    if ($cache === null || $reload) {
        $cache = $pdo->query('SELECT k, v FROM app_settings')->fetchAll(PDO::FETCH_KEY_PAIR);
    }
    return $cache;
}

function setting(PDO $pdo, string $key): string {
    $def = SETTING_DEFS[$key];
    $stored = raw_settings($pdo)[$key] ?? null;
    if (!empty($def['secret'])) return $stored === null ? '' : decrypt_secret($stored);
    return $stored ?? ($def['default'] ?? '');
}

/** For the admin panel: plain values, and only the last four characters of each secret. */
function public_settings(PDO $pdo): array {
    $out = [];
    foreach (SETTING_DEFS as $key => $def) {
        $value = setting($pdo, $key);
        if (empty($def['secret'])) {
            $out[$key] = $value;
            continue;
        }
        $stored = isset(raw_settings($pdo)[$key]);
        $out[$key] = [
            'set' => $value !== '',
            'hint' => strlen($value) >= 12 ? '••••' . substr($value, -4) : ($value !== '' ? '••••' : ''),
            'unreadable' => $stored && $value === '',
        ];
    }
    return $out;
}

/** @return string[] names of the settings that changed */
function save_settings(PDO $pdo, array $input): array {
    $changed = [];
    $put = $pdo->prepare('INSERT INTO app_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)');
    $del = $pdo->prepare('DELETE FROM app_settings WHERE k = ?');
    $pdo->beginTransaction();
    try {
        foreach ($input as $key => $value) {
            $def = SETTING_DEFS[$key] ?? null;
            if ($def === null) throw new SettingError("Unknown setting: $key");
            if (is_bool($value)) $value = $value ? '1' : '0';
            if (!is_string($value)) throw new SettingError("Invalid value for $key.");
            $value = trim($value);
            if (strlen($value) > ($def['max'] ?? 300)) throw new SettingError("$key is too long.");

            if (!empty($def['secret'])) {
                if ($value === '') $del->execute([$key]);
                else $put->execute([$key, encrypt_secret($value)]);
                $changed[] = $key;
                continue;
            }
            $type = $def['type'] ?? '';
            if ($type === 'bool') $value = $value === '1' ? '1' : '0';
            if ($type === 'mode' && !in_array($value, ['test', 'live'], true)) throw new SettingError("$key must be test or live.");
            if ($type === 'url' && $value !== '') {
                $value = rtrim($value, '/');
                // Tokens travel to these addresses, so plain http is only for a server on this machine
                if (!preg_match('~^(https://[\w.-]+|http://(127\.0\.0\.1|localhost))(:\d+)?$~i', $value)) {
                    throw new SettingError("$key must be an address like https://example.com, without a path.");
                }
            }
            if (isset($def['pattern']) && !preg_match($def['pattern'], $value)) throw new SettingError("$key has the wrong format.");
            if ($value !== setting($pdo, $key)) {
                $put->execute([$key, $value]);
                $changed[] = $key;
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    raw_settings($pdo, true);
    return $changed;
}
