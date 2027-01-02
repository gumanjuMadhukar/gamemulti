<?php
declare(strict_types=1);

/** cPanel -> Cron Jobs, every 10 minutes: php /home/emperor/game.madhukargumanju.com.np/api/cron.php */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/lib/payments.php';
require_once __DIR__ . '/lib/upkeep.php';

$pdo = get_pdo();
echo json_encode(['payments' => recheck_pending($pdo), 'cleanup' => clean_up($pdo)]) . "\n";
$pdo->prepare("INSERT INTO app_settings (k, v) VALUES ('cron_last_run', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)")->execute([gmdate('c')]);
