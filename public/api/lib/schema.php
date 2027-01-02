<?php
declare(strict_types=1);

/**
 * Database structure, applied automatically: a deploy that needs new tables brings them along, with
 * no phpMyAdmin step. Changes only ever add, so rolling back to an older build stays safe.
 */
const SCHEMA_VERSION = 2;

function ensure_schema(PDO $pdo): void {
    if (schema_version($pdo) >= SCHEMA_VERSION) return;
    // Two visitors can arrive during a deploy; only one may run the upgrade
    if ((int) $pdo->query("SELECT GET_LOCK('empire_schema', 20)")->fetchColumn() !== 1) {
        throw new RuntimeException('Database upgrade already in progress.');
    }
    try {
        $v = schema_version($pdo);
        if ($v < 1) {
            run_sql_file($pdo, dirname(__DIR__) . '/sql/001_base.sql');
            $pdo->exec('CREATE TABLE IF NOT EXISTS app_settings (
                k VARCHAR(64) NOT NULL PRIMARY KEY,
                v TEXT NOT NULL,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
            set_schema_version($pdo, 1);
        }
        if ($v < 2) {
            migrate_admin_console($pdo);
            set_schema_version($pdo, 2);
        }
    } finally {
        $pdo->query("SELECT RELEASE_LOCK('empire_schema')")->fetchColumn();
    }
}

function schema_version(PDO $pdo): int {
    try {
        return (int) $pdo->query("SELECT v FROM app_settings WHERE k = 'schema_version'")->fetchColumn();
    } catch (PDOException $e) {
        if ($e->getCode() === '42S02') return 0; // table does not exist yet
        throw $e;
    }
}

function set_schema_version(PDO $pdo, int $v): void {
    $pdo->prepare("INSERT INTO app_settings (k, v) VALUES ('schema_version', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)")->execute([(string) $v]);
}

function run_sql_file(PDO $pdo, string $file): void {
    $sql = preg_replace('/^--.*$/m', '', (string) file_get_contents($file));
    foreach (preg_split('/;\s*(\r?\n|$)/', $sql) as $stmt) {
        if (trim($stmt) !== '') $pdo->exec($stmt);
    }
}

function add_column(PDO $pdo, string $table, string $column, string $definition): void {
    $q = $pdo->prepare('SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?');
    $q->execute([$table, $column]);
    if ((int) $q->fetchColumn() === 0) $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
}

function add_index(PDO $pdo, string $table, string $name, string $columns): void {
    $q = $pdo->prepare('SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?');
    $q->execute([$table, $name]);
    if ((int) $q->fetchColumn() === 0) $pdo->exec("ALTER TABLE `$table` ADD INDEX `$name` ($columns)");
}

function migrate_admin_console(PDO $pdo): void {
    $tail = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

    // Payments: any provider, real local currency, and a note for manual decisions
    $pdo->exec('ALTER TABLE payment_transactions MODIFY provider VARCHAR(24) NOT NULL');
    add_column($pdo, 'payment_transactions', 'currency', "CHAR(3) NOT NULL DEFAULT 'USD'");
    add_column($pdo, 'payment_transactions', 'amount', 'DECIMAL(12, 2) NOT NULL DEFAULT 0.00');
    add_column($pdo, 'payment_transactions', 'pack_id', 'VARCHAR(48) NULL');
    add_column($pdo, 'payment_transactions', 'note', "VARCHAR(255) NOT NULL DEFAULT ''");
    add_column($pdo, 'payment_transactions', 'completed_at', 'DATETIME NULL');
    $pdo->exec('UPDATE payment_transactions SET amount = amount_usd WHERE amount = 0 AND amount_usd > 0');
    $pdo->exec("UPDATE payment_transactions SET completed_at = created_at WHERE completed_at IS NULL AND status IN ('completed', 'refunded')");
    add_index($pdo, 'payment_transactions', 'idx_pay_status', 'status, created_at');
    add_index($pdo, 'payment_transactions', 'idx_pay_completed', 'completed_at');
    add_index($pdo, 'match_history', 'idx_history_time', 'played_at');
    add_index($pdo, 'player_inventory', 'idx_inv_item', 'item_id');
    add_index($pdo, 'users', 'idx_users_created', 'created_at');

    $pdo->exec("CREATE TABLE IF NOT EXISTS uc_packs (
        id VARCHAR(48) NOT NULL PRIMARY KEY,
        uc INT UNSIGNED NOT NULL,
        bonus_uc INT UNSIGNED NOT NULL DEFAULT 0,
        price_npr DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        price_usd DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        active TINYINT(1) NOT NULL DEFAULT 1,
        sort_order SMALLINT NOT NULL DEFAULT 0
    ) $tail");
    $pdo->exec("INSERT IGNORE INTO uc_packs (id, uc, price_npr, price_usd, sort_order) VALUES
        ('pack-60', 60, 135, 0.99, 1), ('pack-325', 325, 680, 4.99, 2),
        ('pack-660', 660, 1350, 9.99, 3), ('pack-1800', 1800, 3400, 24.99, 4)");

    // Everything the locker sells needs a price the server knows, or it has to believe the browser
    $pdo->exec("INSERT IGNORE INTO store_items (id, name, category, rarity, price_bp, color_hex, accent_hex) VALUES
        ('outfit-slate', 'Urban Shadow Ops', 'outfit', 'rare', 400, '#2b3644', '#485b70'),
        ('helm-spec-black', 'Spec-Ops Carbon', 'helmet', 'rare', 350, '#1f2428', '#38bdf8'),
        ('helm-spetz-gold', 'Level-3 Sovereign', 'helmet', 'legendary', 950, '#3a342a', '#eab308'),
        ('bag-recon-slate', 'Recon Pack Slate', 'backpack', 'rare', 300, '#2c353d', '#64748b'),
        ('bag-medic-red', 'Combat Medic Pack', 'backpack', 'epic', 600, '#5b2b2b', '#f8fafc'),
        ('skin-awm-crimson', 'AWM Bloodline', 'weapon_skin', 'epic', 700, '#5e1f22', '#f87171')");

    // One row per visit, kept alive by a heartbeat. No IP address or browser fingerprint is stored.
    $pdo->exec("CREATE TABLE IF NOT EXISTS usage_sessions (
        id CHAR(32) NOT NULL PRIMARY KEY,
        user_id BIGINT UNSIGNED NULL,
        started_at DATETIME NOT NULL,
        last_seen_at DATETIME NOT NULL,
        mode VARCHAR(24) NOT NULL DEFAULT 'menu',
        device VARCHAR(12) NOT NULL DEFAULT 'desktop',
        quality VARCHAR(12) NOT NULL DEFAULT '',
        fps SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        build VARCHAR(16) NOT NULL DEFAULT '',
        KEY idx_usage_seen (last_seen_at),
        KEY idx_usage_started (started_at),
        KEY idx_usage_user (user_id)
    ) $tail");

    $pdo->exec("CREATE TABLE IF NOT EXISTS client_errors (
        fingerprint CHAR(40) NOT NULL PRIMARY KEY,
        message VARCHAR(300) NOT NULL,
        source VARCHAR(200) NOT NULL DEFAULT '',
        build VARCHAR(16) NOT NULL DEFAULT '',
        hits INT UNSIGNED NOT NULL DEFAULT 1,
        resolved TINYINT(1) NOT NULL DEFAULT 0,
        first_seen DATETIME NOT NULL,
        last_seen DATETIME NOT NULL,
        KEY idx_err_seen (last_seen)
    ) $tail");

    $pdo->exec("CREATE TABLE IF NOT EXISTS rate_limits (
        bucket CHAR(40) NOT NULL PRIMARY KEY,
        hits INT UNSIGNED NOT NULL,
        resets_at DATETIME NOT NULL,
        KEY idx_rl_reset (resets_at)
    ) $tail");
}
