<?php
declare(strict_types=1);

/** Live multipliers an admin set for this kind of match, combined with the platform-wide ones. */
function reward_multipliers(PDO $pdo, string $matchMode): array {
    $release = ['classic' => 'pubg', 'ranked' => 'pubg', 'arcade' => 'csgo', 'vice' => 'vice', 'race' => 'race'][$matchMode] ?? 'pubg';
    $q = $pdo->prepare("SELECT xp_multiplier, bp_multiplier FROM game_releases WHERE id IN (?, 'global')");
    $q->execute([$release]);
    $xp = $bp = 1.0;
    foreach ($q->fetchAll() as $r) {
        $xp *= (float) $r['xp_multiplier'];
        $bp *= (float) $r['bp_multiplier'];
    }
    return ['xp' => $xp, 'bp' => $bp];
}
