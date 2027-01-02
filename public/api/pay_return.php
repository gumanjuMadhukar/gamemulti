<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/lib/payments.php';

/** Gateways send the player's browser back to /pay/<provider>/<transaction key>, which .htaccess maps here. */
$provider = (string) ($_GET['p'] ?? '');
$key = (string) ($_GET['k'] ?? '');
$result = 'error';
$site = '';
try {
    $pdo = get_pdo();
    $site = setting($pdo, 'site_url');
    if (preg_match('/^er-[0-9]{12}-[0-9a-f]{16}$/', $key)) {
        $tx = find_tx($pdo, $key);
        // Whatever the gateway added to the address is ignored on purpose: only its own answer counts
        if ($tx && $tx['provider'] === $provider) $result = settle_tx($pdo, $tx)['status'];
    }
} catch (Throwable $e) {
    error_log('Payment return failed: ' . $e->getMessage());
}
header('Cache-Control: no-store');
header('Location: ' . $site . '/?payment=' . rawurlencode($result), true, 303);
