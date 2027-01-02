<?php
declare(strict_types=1);

/**
 * One outgoing HTTPS call. Redirects are not followed, so a token can never be forwarded elsewhere.
 * @return array{status:int, body:string, json:?array, error:string, ms:int}
 */
function http_call(string $method, string $url, array $headers = [], ?string $body = null, int $timeout = 12): array {
    $ch = curl_init($url);
    $opts = [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_USERAGENT => 'game-admin/1.0',
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
    ];
    if ($body !== null) $opts[CURLOPT_POSTFIELDS] = $body;
    curl_setopt_array($ch, $opts);
    $res = curl_exec($ch);
    $out = [
        'status' => (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE),
        'body' => $res === false ? '' : (string) $res,
        'json' => null,
        'error' => $res === false ? curl_error($ch) : '',
        'ms' => (int) round(curl_getinfo($ch, CURLINFO_TOTAL_TIME) * 1000),
    ];
    curl_close($ch);
    $j = json_decode($out['body'], true);
    if (is_array($j)) $out['json'] = $j;
    return $out;
}
