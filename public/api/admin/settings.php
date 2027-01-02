<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';
admin_only($staff);
if ($method === 'POST') {
    try {
        $changed = save_settings($pdo, is_array($body['settings'] ?? null) ? $body['settings'] : []);
    } catch (SettingError $e) {
        json_response(['ok' => false, 'error' => $e->getMessage()], 400);
    }
    // Names only: values, and above all secrets, stay out of the log
    if ($changed) audit('change_settings', 'settings', 'connections', ['changed' => $changed]);
}
json_response(['ok' => true, 'settings' => public_settings($pdo), 'encryptionReady' => app_key() !== null]);
