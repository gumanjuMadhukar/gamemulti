<?php
declare(strict_types=1);
require __DIR__ . '/_boot.php';
require_once dirname(__DIR__) . '/lib/payments.php';
admin_only($staff);

if ($method === 'GET') {
    $where = ['1 = 1'];
    $args = [];
    $kind = (string) ($_GET['kind'] ?? 'topups');
    $real = "'" . implode("', '", array_keys(PROVIDERS)) . "'";
    if ($kind === 'topups') $where[] = "t.provider IN ($real)";
    if ($kind === 'review') $where[] = "t.provider = 'manual' AND t.status = 'pending' AND t.external_ref IS NOT NULL";
    if (in_array($_GET['status'] ?? '', ['pending', 'completed', 'failed', 'refunded'], true)) {
        $where[] = 't.status = ?';
        $args[] = $_GET['status'];
    }
    if (isset(PROVIDERS[$_GET['provider'] ?? ''])) {
        $where[] = 't.provider = ?';
        $args[] = $_GET['provider'];
    }
    $term = trim((string) ($_GET['q'] ?? ''));
    if ($term !== '') {
        $like = '%' . addcslashes($term, '%_\\') . '%';
        $where[] = '(u.username LIKE ? OR u.email LIKE ? OR t.idempotency_key LIKE ? OR t.external_ref LIKE ?)';
        array_push($args, $like, $like, $like, $like);
    }
    $sql = 'FROM payment_transactions t INNER JOIN users u ON u.id = t.user_id WHERE ' . implode(' AND ', $where);
    $cols = 't.id, u.username, t.provider, t.currency, t.amount, t.uc_delta, t.bp_delta, t.status, t.external_ref, t.idempotency_key, t.pack_id, t.note, t.created_at, t.completed_at';
    if (($_GET['format'] ?? '') === 'csv') {
        $q = $pdo->prepare("SELECT $cols $sql ORDER BY t.id DESC LIMIT 20000");
        $q->execute($args);
        audit('export_payments', 'payments', $kind);
        send_csv('payments-' . gmdate('Y-m-d') . '.csv', ['ID', 'Player', 'Provider', 'Currency', 'Amount', 'UC', 'BP', 'Status', 'Reference', 'Key', 'Pack', 'Note', 'Created (UTC)', 'Completed (UTC)'], $q);
    }
    [$page, $per, $offset] = page_args();
    $count = $pdo->prepare("SELECT COUNT(*) $sql");
    $count->execute($args);
    $q = $pdo->prepare("SELECT $cols, t.user_id, COALESCE(JSON_UNQUOTE(JSON_EXTRACT(t.meta_json, '$.test')), 'false') IN ('true', '1') AS test $sql ORDER BY t.id DESC LIMIT $per OFFSET $offset");
    $q->execute($args);
    $providers = [];
    foreach (PROVIDERS as $id => $p) $providers[] = ['id' => $id, 'label' => $p['label'], 'ready' => provider_ready($pdo, $id), 'test' => provider_is_test($pdo, $id)];
    json_response([
        'ok' => true, 'total' => (int) $count->fetchColumn(), 'page' => $page, 'per' => $per, 'rows' => $q->fetchAll(),
        'packs' => $pdo->query('SELECT * FROM uc_packs ORDER BY sort_order, uc')->fetchAll(),
        'providers' => $providers,
        'cronLastRun' => raw_settings($pdo)['cron_last_run'] ?? null,
    ]);
}

$action = (string) ($body['action'] ?? '');

if ($action === 'save_pack') {
    $id = strtolower(trim((string) ($body['id'] ?? '')));
    if (!preg_match('/^[a-z0-9-]{3,48}$/', $id)) json_response(['ok' => false, 'error' => 'Pack id: 3-48 lowercase letters, digits or dashes.'], 400);
    $uc = (int) ($body['uc'] ?? 0);
    $npr = round((float) ($body['price_npr'] ?? 0), 2);
    $usd = round((float) ($body['price_usd'] ?? 0), 2);
    if ($uc < 1 || $uc > 1000000) json_response(['ok' => false, 'error' => 'UC must be between 1 and 1,000,000.'], 400);
    if ($npr < 0 || $usd < 0 || ($npr == 0 && $usd == 0)) json_response(['ok' => false, 'error' => 'Set a price in NPR or USD.'], 400);
    if ($npr > 0 && $npr < 10) json_response(['ok' => false, 'error' => 'Khalti does not accept less than NPR 10.'], 400);
    $row = [$id, $uc, max(0, min(1000000, (int) ($body['bonus_uc'] ?? 0))), $npr, $usd, !empty($body['active']) ? 1 : 0, (int) ($body['sort_order'] ?? 0)];
    $pdo->prepare('REPLACE INTO uc_packs (id, uc, bonus_uc, price_npr, price_usd, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)')->execute($row);
    audit('save_pack', 'uc_pack', $id, ['uc' => $uc, 'npr' => $npr, 'usd' => $usd, 'active' => $row[5]]);
    json_response(['ok' => true]);
}

if ($action === 'recheck_pending') {
    json_response(['ok' => true, 'result' => recheck_pending($pdo, 10)]);
}

$q = $pdo->prepare('SELECT * FROM payment_transactions WHERE id = ?');
$q->execute([(int) ($body['id'] ?? 0)]);
$tx = $q->fetch();
if (!$tx || !isset(PROVIDERS[$tx['provider']])) json_response(['ok' => false, 'error' => 'Top-up not found.'], 404);
$note = mb_substr(trim((string) ($body['note'] ?? '')), 0, 200);

if ($action === 'recheck') {
    $r = settle_tx($pdo, $tx);
    json_response(['ok' => true, 'status' => $r['status'], 'detail' => $r['detail']]);
}
if ($action === 'approve') {
    // Gateways are never overruled by hand: use recheck, which asks them
    if ($tx['provider'] !== 'manual') json_response(['ok' => false, 'error' => 'Only bank transfers are approved by hand.'], 400);
    if (!complete_tx($pdo, (int) $tx['id'], (string) $tx['external_ref'], $note)) json_response(['ok' => false, 'error' => 'This top-up was already handled.'], 409);
    audit('approve_payment', 'payment', (string) $tx['id'], ['uc' => (int) $tx['uc_delta'], 'amount' => $tx['amount'], 'note' => $note]);
    json_response(['ok' => true]);
}
if ($action === 'reject') {
    if ($tx['provider'] !== 'manual') json_response(['ok' => false, 'error' => 'Only bank transfers are rejected by hand.'], 400);
    $u = $pdo->prepare("UPDATE payment_transactions SET status = 'failed', note = ? WHERE id = ? AND status = 'pending'");
    $u->execute([$note !== '' ? $note : 'Transfer not found', $tx['id']]);
    if ($u->rowCount() === 0) json_response(['ok' => false, 'error' => 'This top-up was already handled.'], 409);
    audit('reject_payment', 'payment', (string) $tx['id'], ['note' => $note]);
    json_response(['ok' => true]);
}
if ($action === 'refund') {
    if ($note === '') json_response(['ok' => false, 'error' => 'Give a reason for the record.'], 400);
    try {
        $spent = refund_tx($pdo, (int) $tx['id'], $note);
    } catch (PaymentError $e) {
        json_response(['ok' => false, 'error' => $e->getMessage()], 409);
    }
    audit('refund_payment', 'payment', (string) $tx['id'], ['amount' => $tx['amount'], 'currency' => $tx['currency'], 'note' => $note, 'ucAlreadySpent' => $spent]);
    json_response(['ok' => true, 'ucAlreadySpent' => $spent]);
}
json_response(['ok' => false, 'error' => 'Unknown action.'], 400);
