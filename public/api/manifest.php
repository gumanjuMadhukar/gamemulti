<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
send_cors_headers();

$baseDir = dirname(__DIR__);
$catalog = [
    ['id' => 'kathmandu', 'name' => 'Basantapur (Kathmandu)', 'mode' => 'classic', 'file' => '/maps/kathmandu.json', 'version' => '1.2.0', 'required' => true, 'description' => 'Core Durbar Square heritage arena & urban alleys.'],
    ['id' => 'bhaktapur', 'name' => 'Bhaktapur Courtyard', 'mode' => 'ranked', 'file' => '/maps/bhaktapur.json', 'version' => '1.1.0', 'required' => false, 'description' => 'Dense brick lanes suited for ranked close-quarters drops.'],
    ['id' => 'patan', 'name' => 'Patan Royal Sector', 'mode' => 'classic', 'file' => '/maps/patan.json', 'version' => '1.1.0', 'required' => false, 'description' => 'Multi-compound courtyards with vertical sightlines.'],
    ['id' => 'pokhara', 'name' => 'Pokhara Lakeside', 'mode' => 'classic', 'file' => '/maps/pokhara.json', 'version' => '1.0.2', 'required' => false, 'description' => 'Open lakeside approaches for sniper & vehicle rotation.'],
    ['id' => 'mustang', 'name' => 'Mustang High Pass', 'mode' => 'arcade', 'file' => '/maps/mustang.json', 'version' => '1.0.1', 'required' => false, 'description' => 'High-altitude arid ridge arena with long-range cover.'],
];

$chunks = [];
foreach ($catalog as $item) {
    $abs = $baseDir . $item['file'];
    $exists = is_file($abs);
    $chunks[] = [
        'id' => $item['id'],
        'name' => $item['name'],
        'mode' => $item['mode'],
        'url' => $item['file'],
        'version' => $item['version'],
        'required' => $item['required'],
        'description' => $item['description'],
        'sizeBytes' => $exists ? (int) filesize($abs) : 0,
        'hash' => $exists ? substr(hash_file('sha256', $abs) ?: '', 0, 16) : $item['version'],
        'available' => $exists,
    ];
}

// Merge live Admin release controls from MySQL if configured
$releases = [
    ['id' => 'pubg', 'label' => 'PUBG Battle Royale', 'status' => 'live', 'version' => '1.2.0', 'xp_multiplier' => 1.0, 'bp_multiplier' => 1.0, 'banner_message' => '', 'force_update' => 0],
    ['id' => 'csgo', 'label' => 'CS:GO Tactical Bomb / Arena', 'status' => 'live', 'version' => '1.2.0', 'xp_multiplier' => 1.0, 'bp_multiplier' => 1.0, 'banner_message' => '', 'force_update' => 0],
    ['id' => 'vice', 'label' => 'Vice City Open-World', 'status' => 'live', 'version' => '1.1.0', 'xp_multiplier' => 1.0, 'bp_multiplier' => 1.0, 'banner_message' => '', 'force_update' => 0],
    ['id' => 'race', 'label' => 'Street & Circuit Race', 'status' => 'live', 'version' => '1.0.0', 'xp_multiplier' => 1.0, 'bp_multiplier' => 1.0, 'banner_message' => '', 'force_update' => 0],
    ['id' => 'global', 'label' => 'Global Platform Settings', 'status' => 'live', 'version' => '1.2.0', 'xp_multiplier' => 1.0, 'bp_multiplier' => 1.0, 'banner_message' => '', 'force_update' => 0],
];

try {
    $pdo = get_pdo();
    $rows = $pdo->query('SELECT id, label, status, version, xp_multiplier, bp_multiplier, banner_message, force_update FROM game_releases')->fetchAll();
    if ($rows) $releases = $rows;
} catch (Throwable $e) {
    // Graceful static fallback before DB configuration
}

json_response([
    'ok' => true,
    'seasonId' => CURRENT_SEASON_ID,
    'generatedAt' => gmdate('c'),
    'chunks' => $chunks,
    'releases' => $releases,
]);
