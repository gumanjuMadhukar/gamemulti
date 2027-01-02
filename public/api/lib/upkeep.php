<?php
declare(strict_types=1);

/** Remove rows nobody needs any more. Money, matches, players and the audit log are never touched. */
function clean_up(PDO $pdo): array {
    return [
        'expiredSessions' => (int) $pdo->exec('DELETE FROM auth_sessions WHERE expires_at < NOW()'),
        'oldVisits' => (int) $pdo->exec('DELETE FROM usage_sessions WHERE last_seen_at < DATE_SUB(NOW(), INTERVAL 180 DAY)'),
        'oldErrors' => (int) $pdo->exec('DELETE FROM client_errors WHERE last_seen < DATE_SUB(NOW(), INTERVAL 60 DAY)'),
        'rateLimits' => (int) $pdo->exec('DELETE FROM rate_limits WHERE resets_at < NOW()'),
    ];
}
