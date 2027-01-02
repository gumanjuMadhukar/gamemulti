<?php
declare(strict_types=1);

/** True while `$who` has made no more than `$max` attempts in the window. Only a hash of `$who` is stored. */
function within_limit(PDO $pdo, string $what, string $who, int $max, int $windowSec): bool {
    $bucket = sha1($what . '|' . $who);
    $pdo->prepare(
        'INSERT INTO rate_limits (bucket, hits, resets_at) VALUES (?, 1, DATE_ADD(NOW(), INTERVAL ? SECOND))
         ON DUPLICATE KEY UPDATE
           hits = IF(resets_at < NOW(), 1, hits + 1),
           resets_at = IF(resets_at < NOW(), VALUES(resets_at), resets_at)'
    )->execute([$bucket, $windowSec]);
    $q = $pdo->prepare('SELECT hits FROM rate_limits WHERE bucket = ?');
    $q->execute([$bucket]);
    return (int) $q->fetchColumn() <= $max;
}

function clear_limit(PDO $pdo, string $what, string $who): void {
    $pdo->prepare('DELETE FROM rate_limits WHERE bucket = ?')->execute([sha1($what . '|' . $who)]);
}

function client_ip(): string {
    return (string) ($_SERVER['REMOTE_ADDR'] ?? '');
}
