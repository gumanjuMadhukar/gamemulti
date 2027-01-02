import { useState } from 'react';
import { ago, api, download, money, num, title, useLoad, when } from './api';
import { Ask, AskDialog, Choice, LoadState, Pager, Panel, Search, Status, Table, Tone, useToast } from './ui';
import { PageProps } from './AdminApp';

interface Tx {
  id: number; username: string; provider: string; currency: string; amount: string; uc_delta: number; bp_delta: number; status: string;
  external_ref: string | null; idempotency_key: string; note: string; created_at: string; test: number;
}
interface Pack { id: string; uc: number; bonus_uc: number; price_npr: string; price_usd: string; active: number; sort_order: number }
interface Data { rows: Tx[]; total: number; per: number; packs: Pack[]; providers: { id: string; label: string; ready: boolean; test: boolean }[]; cronLastRun: string | null }

const TONE: Record<string, Tone> = { completed: 'good', pending: 'warn', failed: 'idle', refunded: 'bad' };

export function Payments({ go }: PageProps) {
  const toast = useToast();
  const [kind, setKind] = useState<'topups' | 'review' | 'all'>('topups');
  const [status, setStatus] = useState<'' | 'pending' | 'completed' | 'failed' | 'refunded'>('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [ask, setAsk] = useState<Ask | null>(null);
  const query = `kind=${kind}&status=${kind === 'review' ? '' : status}&q=${encodeURIComponent(q)}`;
  const { data, error, loading, reload } = useLoad<Data>(`payments.php?${query}&page=${page}`);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const post = (body: object) => api<Record<string, never>>('payments.php', body);
  const name = (p: string) => data?.providers.find((x) => x.id === p)?.label || title(p);
  const gateway = (p: string) => p === 'esewa' || p === 'khalti' || p === 'stripe';

  const actions = (t: Tx) => {
    const sum = `${money(t.amount, t.currency)} for ${num(t.uc_delta)} UC, ${t.username}`;
    return (
      <span className="mgr-row-actions">
        {t.provider === 'manual' && t.status === 'pending' && <>
          <button type="button" className="primary" onClick={() => setAsk({ title: 'Approve bank transfer', submit: `Credit ${num(t.uc_delta)} UC`, text: <><p>{sum}</p><p>Reference: <b>{t.external_ref || 'not submitted yet'}</b></p><p>Check that the money is in your account first.</p></>, run: async () => { await post({ action: 'approve', id: t.id }); return 'Approved and credited.'; } })}>Approve</button>
          <button type="button" onClick={() => setAsk({ title: 'Reject bank transfer', submit: 'Reject', danger: true, text: sum, fields: [{ name: 'note', label: 'Reason', value: 'Transfer not found' }], run: async (v) => { await post({ action: 'reject', id: t.id, note: v.note }); return 'Rejected.'; } })}>Reject</button></>}
        {gateway(t.provider) && (t.status === 'pending' || t.status === 'failed') && <button type="button" onClick={async () => {
          try {
            const r = await api<{ status: string; detail: string }>('payments.php', { action: 'recheck', id: t.id });
            toast(r.status === 'completed' ? 'Paid. The UC has been credited.' : `${name(t.provider)} says: ${r.detail || r.status}`, r.status !== 'completed');
            reload();
          } catch (e) { toast((e as Error).message, true); }
        }}>Ask {name(t.provider)}</button>}
        {t.status === 'completed' && Number(t.amount) > 0 && <button type="button" onClick={() => setAsk({
          title: 'Record a refund', submit: 'Take UC back', danger: true,
          text: <><p>{sum}</p><p>This takes the UC back and marks the payment as refunded. <b>It does not send money.</b> Return the money in {t.provider === 'manual' ? 'your bank app' : `your ${name(t.provider)} merchant account`}.</p></>,
          fields: [{ name: 'note', label: 'Reason', required: true }],
          run: async (v) => { const r = await api<{ ucAlreadySpent: number }>('payments.php', { action: 'refund', id: t.id, note: v.note }); return r.ucAlreadySpent ? `Refund recorded. ${num(r.ucAlreadySpent)} UC had already been spent.` : 'Refund recorded.'; }
        })}>Refund</button>}
      </span>
    );
  };

  const editPack = (p?: Pack): Ask => ({
    title: p ? `Edit ${p.id}` : 'New UC pack', submit: 'Save pack',
    fields: [
      { name: 'id', label: 'Pack ID', value: p?.id, readOnly: !!p, required: true, help: p ? undefined : 'Lowercase letters, digits and dashes, for example pack-120.' },
      { name: 'uc', label: 'UC', type: 'number', value: p?.uc ?? 100, required: true }, { name: 'bonus_uc', label: 'Bonus UC', type: 'number', value: p?.bonus_uc ?? 0 },
      { name: 'price_npr', label: 'Price in NPR', type: 'number', step: '0.01', value: p?.price_npr ?? 0, help: 'For eSewa, Khalti and bank transfer. 0 hides the pack there.' },
      { name: 'price_usd', label: 'Price in USD', type: 'number', step: '0.01', value: p?.price_usd ?? 0, help: 'For cards. 0 hides the pack there.' },
      { name: 'sort_order', label: 'Position', type: 'number', value: p?.sort_order ?? 9 }, { name: 'active', label: 'On sale', type: 'checkbox', value: p ? !!p.active : true }
    ],
    run: async (v) => { await post({ action: 'save_pack', ...v, uc: Number(v.uc), bonus_uc: Number(v.bonus_uc), price_npr: Number(v.price_npr), price_usd: Number(v.price_usd), sort_order: Number(v.sort_order) }); return 'Pack saved.'; }
  });

  return (
    <>
      <div className="mgr-filters">
        <Choice label="Show" value={kind} onChange={reset(setKind)} options={[['topups', 'Top-ups'], ['review', 'Waiting for approval'], ['all', 'Every balance change']]} />
        {kind !== 'review' && <Choice label="Status" value={status} onChange={reset(setStatus)} options={[['', 'Any status'], ['pending', 'Pending'], ['completed', 'Completed'], ['failed', 'Failed'], ['refunded', 'Refunded']]} />}
        <Search placeholder="Player or reference" onSearch={reset(setQ)} />
        <button type="button" onClick={async () => { try { const r = await api<{ result: { checked: number; completed: number } }>('payments.php', { action: 'recheck_pending' }); toast(r.result.checked ? `Checked ${r.result.checked}, ${r.result.completed} now paid.` : 'Nothing to check.'); reload(); } catch (e) { toast((e as Error).message, true); } }}>Check pending</button>
        <button type="button" onClick={() => download(`payments.php?${query}&format=csv`, 'payments.csv').catch((e) => toast(e.message, true))}>Export CSV</button>
      </div>
      <LoadState error={error} loading={loading} empty={!data} />
      {data && (
        <div className={loading ? 'mgr-dim' : ''}>
          <Table empty={kind === 'review' ? 'No transfers are waiting.' : 'No payments match.'} head={['Player', 'Method', 'Amount', 'Credited', 'Status', 'Created', '']} rows={data.rows.map((t) => ({ key: t.id, cells: [
            <b>{t.username}</b>, <>{name(t.provider)}{!!t.test && <em className="mgr-tag">test</em>}{t.external_ref && <small>{t.external_ref}</small>}</>,
            Number(t.amount) ? money(t.amount, t.currency) : '–', <>{t.uc_delta ? `${num(t.uc_delta)} UC` : ''}{t.bp_delta ? ` ${num(t.bp_delta)} BP` : ''}</>,
            <><Status tone={TONE[t.status]}>{title(t.status)}</Status>{t.note && <small>{t.note}</small>}</>, when(t.created_at), actions(t)
          ] }))} />
          <Pager page={page} per={data.per} total={data.total} onPage={setPage} />
          <div className="mgr-grid">
            <Panel title="UC packs" side={<button type="button" onClick={() => setAsk(editPack())}>New pack</button>}>
              <Table empty="No packs yet." head={['Pack', 'NPR', 'USD', 'Status']} rows={data.packs.map((p) => ({ key: p.id, onOpen: () => setAsk(editPack(p)), cells: [<button type="button" className="link"><b>{num(p.uc)} UC</b>{p.bonus_uc > 0 && <small>+{num(p.bonus_uc)} bonus</small>}</button>, num(p.price_npr), num(p.price_usd), <Status tone={p.active ? 'good' : 'idle'}>{p.active ? 'On sale' : 'Hidden'}</Status>] }))} />
            </Panel>
            <Panel title="Payment methods" side={<button type="button" onClick={() => go('connections')}>Set up</button>}>
              <Table empty="" head={['Method', 'Status']} rows={data.providers.map((p) => ({ key: p.id, cells: [<b>{p.label}</b>, <Status tone={!p.ready ? 'idle' : p.test ? 'warn' : 'good'}>{!p.ready ? 'Not connected' : p.test ? 'Test mode, no real money' : 'Live'}</Status>] }))} />
              <p className="mgr-note">Automatic check of unfinished payments: {data.cronLastRun ? `last ran ${ago(data.cronLastRun)}` : 'not set up yet. Add the cron job shown under Connections.'}</p>
            </Panel>
          </div>
        </div>
      )}
      {ask && <AskDialog ask={ask} onDone={(c) => { setAsk(null); if (c) reload(); }} />}
    </>
  );
}
