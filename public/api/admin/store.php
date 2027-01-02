<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';

if ($method === 'GET') {
    json_response(['ok' => true, 'items' => $pdo->query(
        'SELECT s.*, (SELECT COUNT(*) FROM player_inventory i WHERE i.item_id = s.id) AS owners FROM store_items s ORDER BY s.category, s.name'
    )->fetchAll()]);
}
admin_only($staff);

$id = strtolower(trim((string) ($body['id'] ?? '')));
$name = mb_substr(trim((string) ($body['name'] ?? '')), 0, 96);
$cat = (string) ($body['category'] ?? '');
$rar = (string) ($body['rarity'] ?? '');
$hex = fn(string $k, string $d) => preg_match('/^#[0-9a-f]{6}$/i', (string) ($body[$k] ?? '')) ? $body[$k] : $d;
if (!preg_match('/^[a-z0-9_-]{3,64}$/', $id)) json_response(['ok' => false, 'error' => 'Item id: 3-64 lowercase letters, digits or dashes.'], 400);
if ($name === '') json_response(['ok' => false, 'error' => 'Give the item a name.'], 400);
if (!in_array($cat, ['outfit', 'helmet', 'backpack', 'weapon_skin', 'vehicle', 'battle_pass', 'emote'], true)) json_response(['ok' => false, 'error' => 'Unknown category.'], 400);
if (!in_array($rar, ['common', 'rare', 'epic', 'legendary'], true)) json_response(['ok' => false, 'error' => 'Unknown rarity.'], 400);
$bp = max(0, min(10000000, (int) ($body['price_bp'] ?? 0)));
$uc = max(0, min(10000000, (int) ($body['price_uc'] ?? 0)));
$disc = max(0, min(90, (int) ($body['discount_pct'] ?? 0)));
$active = !empty($body['active']) ? 1 : 0;

$pdo->prepare(
    'INSERT INTO store_items (id, name, category, rarity, price_bp, price_uc, discount_pct, color_hex, accent_hex, description, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), category = VALUES(category), rarity = VALUES(rarity), price_bp = VALUES(price_bp),
       price_uc = VALUES(price_uc), discount_pct = VALUES(discount_pct), color_hex = VALUES(color_hex), accent_hex = VALUES(accent_hex),
       description = VALUES(description), active = VALUES(active)'
)->execute([$id, $name, $cat, $rar, $bp, $uc, $disc, $hex('color_hex', '#46523c'), $hex('accent_hex', '#f97316'), mb_substr(trim((string) ($body['description'] ?? '')), 0, 255), $active]);
audit('save_item', 'store_item', $id, ['price_bp' => $bp, 'price_uc' => $uc, 'discount_pct' => $disc, 'active' => $active]);
json_response(['ok' => true]);
