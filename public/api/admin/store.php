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
    $items = $pdo->query('SELECT * FROM store_items ORDER BY created_at DESC')->fetchAll();
    $txs = $pdo->query(
        'SELECT t.id, u.username, t.provider, t.amount_usd, t.uc_delta, t.bp_delta, t.status, t.created_at
         FROM payment_transactions t
         INNER JOIN users u ON u.id = t.user_id
         ORDER BY t.created_at DESC LIMIT 50'
    )->fetchAll();
    json_response(['ok' => true, 'items' => $items, 'transactions' => $txs]);
}

if ($method !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

$b = read_json_body();
$id = preg_replace('/[^a-zA-Z0-9_-]/', '', (string) ($b['id'] ?? ''));
$name = substr(trim((string) ($b['name'] ?? '')), 0, 96);
$cat = in_array($b['category'] ?? '', ['outfit', 'helmet', 'backpack', 'weapon_skin', 'vehicle', 'battle_pass', 'emote'], true) ? $b['category'] : 'weapon_skin';
$rar = in_array($b['rarity'] ?? '', ['common', 'rare', 'epic', 'legendary'], true) ? $b['rarity'] : 'rare';
$bp = max(0, (int) ($b['price_bp'] ?? 0));
$uc = max(0, (int) ($b['price_uc'] ?? 0));
$disc = max(0, min(90, (int) ($b['discount_pct'] ?? 0)));
$color = substr((string) ($b['color_hex'] ?? '#46523c'), 0, 16);
$accent = substr((string) ($b['accent_hex'] ?? '#f97316'), 0, 16);
$desc = substr(trim((string) ($b['description'] ?? '')), 0, 255);
$active = !isset($b['active']) || $b['active'] ? 1 : 0;

if ($id === '' || $name === '') {
    json_response(['ok' => false, 'error' => 'Item id and name are required.'], 400);
}

$pdo->prepare(
    'INSERT INTO store_items (id, name, category, rarity, price_bp, price_uc, discount_pct, color_hex, accent_hex, description, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       name = VALUES(name), category = VALUES(category), rarity = VALUES(rarity),
       price_bp = VALUES(price_bp), price_uc = VALUES(price_uc), discount_pct = VALUES(discount_pct),
       color_hex = VALUES(color_hex), accent_hex = VALUES(accent_hex), description = VALUES(description), active = VALUES(active)'
)->execute([$id, $name, $cat, $rar, $bp, $uc, $disc, $color, $accent, $desc, $active]);

log_admin_action($pdo, (int) $admin['id'], 'upsert_store_item', 'store_item', $id, ['price_bp' => $bp, 'price_uc' => $uc, 'discount_pct' => $disc]);
json_response(['ok' => true, 'id' => $id]);
