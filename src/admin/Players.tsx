import { useState } from 'react';
import { ago, api, money, num, title, useLoad, when } from './api';
import { Ask, AskDialog, Choice, LoadState, Modal, Pager, Panel, Search, Status, Table, Tone } from './ui';
import { PageProps } from './AdminApp';

interface User {
  id: number; email: string; username: string; role: string; ban_status: string; ban_until: string | null; ban_reason: string | null;
  created_at: string; last_login_at: string | null; level: number; rank_tier: string; rank_points: number; bp_cash: number; uc_credits: number;
  total_matches: number; total_kills: number; total_wins: number;
}
interface Detail {
  user: User; sessions: number;
  inventory: { item_id: string; category: string; name: string | null }[];
  matches: { mode: string; map_id: string; placement: number; total_players: number; kills: number; damage: number; played_at: string }[];
  ledger: { id: number; provider: string; currency: string; amount: string; uc_delta: number; bp_delta: number; status: string; note: string; created_at: string }[];
}

const METHOD: Record<string, string> = { esewa: 'eSewa', manual: 'Bank / QR transfer', admin_grant: 'Changed by staff', store_spend: 'Store purchase', rewarded_ad: 'Free crate' };

const suspended = (u: User) => u.ban_status === 'perm_ban' || (u.ban_status === 'temp_ban' && !!u.ban_until && Date.parse(`${u.ban_until.replace(' ', 'T')}Z`) > Date.now());
const standing = (u: User): [Tone, string] => (u.ban_status === 'perm_ban' ? ['bad', 'Banned'] : suspended(u) ? ['warn', `Suspended until ${when(u.ban_until)}`] : ['good', 'Active']);

export function Players({ isAdmin }: PageProps) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'' | 'banned' | 'staff' | 'paying'>('');
  const [sort, setSort] = useState<'newest' | 'seen' | 'rank' | 'uc'>('newest');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const { data, error, loading, reload } = useLoad<{ users: User[]; total: number; per: number }>(`users.php?q=${encodeURIComponent(q)}&filter=${filter}&sort=${sort}&page=${page}`);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  return (
    <>
      <div className="mgr-filters">
        <Search placeholder={isAdmin ? 'Name, email or ID' : 'Name or ID'} onSearch={reset(setQ)} />
        <Choice label="Show" value={filter} onChange={reset(setFilter)} options={[['', 'All players'], ['paying', 'Paying'], ['banned', 'Suspended'], ['staff', 'Staff']]} />
        <Choice label="Sort by" value={sort} onChange={reset(setSort)} options={[['newest', 'Newest first'], ['seen', 'Last seen'], ['rank', 'Highest rank'], ['uc', 'Most UC']]} />
      </div>
      <LoadState error={error} loading={loading} empty={!data} />
      {data && (
        <div className={loading ? 'mgr-dim' : ''}>
          <Table empty="No players match." head={['Player', 'Status', 'Rank', 'UC', 'BP', 'Matches', 'Last sign-in']} rows={data.users.map((u) => {
            const [tone, text] = standing(u);
            return { key: u.id, onOpen: () => setOpen(u.id), cells: [
              <button type="button" className="link"><b>{u.username}</b>{u.role !== 'player' && <em className="mgr-tag">{u.role}</em>}<small>{u.email}</small></button>,
              <Status tone={tone}>{text}</Status>, <>{u.rank_tier}<small>{num(u.rank_points ?? 0)} points</small></>, num(u.uc_credits ?? 0), num(u.bp_cash ?? 0), num(u.total_matches ?? 0), ago(u.last_login_at)
            ] };
          })} />
          <Pager page={page} per={data.per} total={data.total} onPage={setPage} />
        </div>
      )}
      {open !== null && <PlayerModal id={open} isAdmin={isAdmin} onClose={() => { setOpen(null); reload(); }} />}
    </>
  );
}

function PlayerModal({ id, isAdmin, onClose }: { id: number; isAdmin: boolean; onClose: () => void }) {
  const { data, error, loading, reload } = useLoad<Detail>(`users.php?id=${id}`);
  const store = useLoad<{ items: { id: string; name: string }[] }>('store.php');
  const [ask, setAsk] = useState<Ask | null>(null);
  const u = data?.user;
  const post = (action: string, extra: object = {}) => api<Record<string, string>>('users.php', { userId: id, action, ...extra });
  const canModerate = u && (isAdmin || u.role === 'player');

  const suspend = (): Ask => ({
    title: `Suspend ${u!.username}`, submit: 'Suspend', danger: true,
    text: 'They are signed out at once and see your reason when they try to sign in.',
    fields: [
      { name: 'length', label: 'For how long', type: 'select', value: '24', options: [['1', '1 hour'], ['24', '1 day'], ['72', '3 days'], ['168', '1 week'], ['720', '30 days'], ...(isAdmin ? [['perm', 'Permanently'] as const] : [])] },
      { name: 'reason', label: 'Reason', required: true }
    ],
    run: async (v) => { await post('ban', { banStatus: v.length === 'perm' ? 'perm_ban' : 'temp_ban', hours: Number(v.length) || 0, reason: v.reason }); return `${u!.username} is suspended.`; }
  });
  const balance = (): Ask => ({
    title: `Change balance of ${u!.username}`, submit: 'Apply change',
    text: `Now: ${num(u!.uc_credits)} UC, ${num(u!.bp_cash)} BP, ${num(u!.rank_points)} rank points. Use a minus sign to take away.`,
    fields: [{ name: 'uc', label: 'UC', type: 'number', value: 0 }, { name: 'bp', label: 'BP', type: 'number', value: 0 }, { name: 'rp', label: 'Rank points', type: 'number', value: 0 }, { name: 'reason', label: 'Reason', required: true, help: 'Kept in the activity log and the ledger.' }],
    run: async (v) => { await post('adjust_balance', { ucDelta: Number(v.uc), bpDelta: Number(v.bp), rpDelta: Number(v.rp), reason: v.reason }); return 'Balance changed.'; }
  });
  const role = (): Ask => ({
    title: `Role of ${u!.username}`, submit: 'Change role',
    text: <><p>Moderators can look up players and suspend them for a time.</p><p>Admins can do everything here, including payments, deploys and making other admins.</p></>,
    fields: [{ name: 'role', label: 'Role', type: 'select', value: u!.role, options: [['player', 'Player'], ['moderator', 'Moderator'], ['admin', 'Admin']] }],
    run: async (v) => { await post('set_role', { role: v.role }); return `${u!.username} is now ${v.role}. They need to sign in again.`; }
  });
  const password = (): Ask => ({
    title: `Reset password of ${u!.username}`, submit: 'Create temporary password', danger: true,
    text: 'The current password stops working and they are signed out everywhere.',
    run: async () => {
      const r = await post('reset_password');
      setShown(r.temporaryPassword);
      return 'Password reset.';
    }
  });
  const remove = (): Ask => ({
    title: `Delete ${u!.username}`, submit: 'Delete account', danger: true,
    text: 'This cannot be undone. If they ever paid, the payment records are kept and the account is stripped of its name and email instead.',
    fields: [{ name: 'confirm', label: `Type ${u!.username} to confirm`, required: true }],
    run: async (v) => { await post('delete_account', { confirm: v.confirm }); setTimeout(onClose); return 'Account deleted.'; }
  });
  const grant = (): Ask => ({
    title: `Give ${u!.username} an item`, submit: 'Give item',
    fields: [{ name: 'item', label: 'Item', type: 'select', value: store.data?.items[0]?.id, options: (store.data?.items || []).map((i) => [i.id, i.name] as const) }],
    run: async (v) => { await post('grant_item', { itemId: v.item }); return 'Item added.'; }
  });
  const [shown, setShown] = useState('');

  return (
    <Modal wide title={u?.username || 'Player'} onClose={onClose}>
      <LoadState error={error} loading={loading} empty={!data} />
      {data && u && (
        <>
          <p className="mgr-facts">
            <Status tone={standing(u)[0]}>{standing(u)[1]}</Status>
            <span>{u.email}</span><span>{title(u.role)}</span><span>Joined {when(u.created_at)}</span><span>Signed in on {data.sessions} {data.sessions === 1 ? 'device' : 'devices'}</span>
          </p>
          {suspended(u) && <p className="mgr-note">Reason: {u.ban_reason || 'none given'}</p>}
          {shown && <p className="mgr-note">Temporary password, shown only once: <code>{shown}</code> Send it privately and ask them to contact you if it does not work.</p>}
          <div className="mgr-actions">
            {canModerate && (suspended(u)
              ? <button type="button" className="primary" onClick={() => setAsk({ title: `Lift suspension of ${u.username}`, submit: 'Lift suspension', run: async () => { await post('ban', { banStatus: 'active' }); return 'Suspension lifted.'; } })}>Lift suspension</button>
              : <button type="button" onClick={() => setAsk(suspend())}>Suspend</button>)}
            {canModerate && <button type="button" onClick={() => setAsk({ title: `Sign ${u.username} out`, text: 'Ends every session. They can sign in again straight away.', submit: 'Sign out everywhere', run: async () => { await post('end_sessions'); return 'Signed out everywhere.'; } })}>Sign out</button>}
            {isAdmin && <><button type="button" onClick={() => setAsk(balance())}>Change balance</button><button type="button" disabled={!store.data} onClick={() => setAsk(grant())}>Give item</button><button type="button" onClick={() => setAsk(role())}>Change role</button><button type="button" onClick={() => setAsk(password())}>Reset password</button><button type="button" className="danger" onClick={() => setAsk(remove())}>Delete</button></>}
          </div>
          <div className="mgr-tiles small">
            {[['Level', u.level], ['UC', u.uc_credits], ['BP', u.bp_cash], ['Matches', u.total_matches], ['Wins', u.total_wins], ['Kills', u.total_kills]].map(([l, v]) => <div key={l} className="mgr-tile"><small>{l}</small><b>{num(v ?? 0)}</b></div>)}
          </div>
          {isAdmin && <Panel title="Money and currency"><Table empty="Nothing yet." head={['When', 'What', 'Amount', 'UC', 'BP', 'Status']} rows={data.ledger.map((t) => ({ key: t.id, cells: [when(t.created_at), <>{METHOD[t.provider] || title(t.provider)}{t.note && <small>{t.note}</small>}</>, Number(t.amount) ? money(t.amount, t.currency) : '–', num(t.uc_delta), num(t.bp_delta), title(t.status)] }))} /></Panel>}
          <Panel title="Recent matches"><Table empty="No matches yet." head={['When', 'Mode', 'Map', 'Place', 'Kills', 'Damage']} rows={data.matches.map((m, i) => ({ key: i, cells: [when(m.played_at), title(m.mode), title(m.map_id), `${m.placement} of ${m.total_players}`, m.kills, num(m.damage)] }))} /></Panel>
          <Panel title="Items"><ul className="mgr-chips">{data.inventory.map((i) => <li key={i.item_id}>{i.name || i.item_id}{isAdmin && <button type="button" aria-label={`Remove ${i.name || i.item_id}`} onClick={() => setAsk({ title: `Remove ${i.name || i.item_id}`, text: 'The player loses this item without a refund.', submit: 'Remove item', danger: true, run: async () => { await post('remove_item', { itemId: i.item_id }); return 'Item removed.'; } })}>✕</button>}</li>)}</ul></Panel>
        </>
      )}
      {ask && <AskDialog ask={ask} onDone={(changed) => { setAsk(null); if (changed) reload(); }} />}
    </Modal>
  );
}
