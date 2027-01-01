import { useEffect, useState } from 'react';
import { getAuthToken } from '../net/apiClient';
import { GameReleaseConfig, PlayerProfile, StoreItemDef } from '../types';

interface AdminUserRow {
  id: number;
  email: string;
  username: string;
  role: string;
  ban_status: string;
  level: number;
  rank_tier: string;
  rank_points: number;
  bp_cash: number;
  uc_credits: number;
  total_kills: number;
  total_wins: number;
}

interface Telemetry {
  totalUsers: number;
  activeSessions: number;
  totalMatches: number;
  revenueUsd: number;
  phpVersion: string;
  serverTime: string;
  dbOk: boolean;
}

export function AdminPortal({
  profile,
  onExit
}: {
  profile: PlayerProfile;
  onExit: () => void;
}) {
  const [tab, setTab] = useState<'overview' | 'releases' | 'users' | 'store'>('overview');
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [releases, setReleases] = useState<GameReleaseConfig[]>([
    { id: 'pubg', label: 'PUBG Battle Royale', status: 'live', version: '1.2.0', xp_multiplier: 1, bp_multiplier: 1, banner_message: '', force_update: 0 },
    { id: 'csgo', label: 'CS:GO Tactical Bomb / Arena', status: 'live', version: '1.2.0', xp_multiplier: 1, bp_multiplier: 1, banner_message: '', force_update: 0 },
    { id: 'vice', label: 'Vice City Open-World', status: 'live', version: '1.1.0', xp_multiplier: 1, bp_multiplier: 1, banner_message: '', force_update: 0 },
    { id: 'race', label: 'Street & Circuit Race', status: 'live', version: '1.0.0', xp_multiplier: 1, bp_multiplier: 1, banner_message: '', force_update: 0 }
  ]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [query, setQuery] = useState('');
  const [storeItems, setStoreItems] = useState<StoreItemDef[]>([]);
  const [msg, setMsg] = useState('');
  const [newItem, setNewItem] = useState({ id: '', name: '', category: 'weapon_skin', price_bp: 500, price_uc: 80, discount_pct: 0 });

  const hdr = (): HeadersInit => ({
    'Content-Type': 'application/json',
    ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {})
  });

  const loadAll = async () => {
    try {
      const [ov, rel, usr, st] = await Promise.all([
        fetch('/api/admin/overview.php', { headers: hdr() }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/admin/releases.php', { headers: hdr() }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`/api/admin/users.php?q=${encodeURIComponent(query)}`, { headers: hdr() }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/admin/store.php', { headers: hdr() }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      ]);
      if (ov?.telemetry) setTelemetry(ov.telemetry);
      if (rel?.releases) setReleases(rel.releases);
      if (usr?.users) setUsers(usr.users);
      if (st?.items) setStoreItems(st.items);
      if (!ov) setMsg('Local preview mode — deploy dist/api/ + MySQL on cPanel with an admin account for live server control.');
    } catch {
      setMsg('Admin PHP API offline.');
    }
  };

  useEffect(() => { loadAll(); }, []);

  const updateRelease = async (rel: GameReleaseConfig) => {
    setMsg('');
    const res = await fetch('/api/admin/releases.php', { method: 'POST', headers: hdr(), body: JSON.stringify(rel) });
    if (res.ok) {
      const d = await res.json();
      if (d?.releases) setReleases(d.releases);
      setMsg(`Saved release config for ${rel.label}.`);
    } else {
      setMsg('Could not update release (requires live PHP admin session).');
    }
  };

  const moderateUser = async (userId: number, action: string, payload: Record<string, unknown>) => {
    const res = await fetch('/api/admin/users.php', {
      method: 'POST',
      headers: hdr(),
      body: JSON.stringify({ userId, action, ...payload })
    });
    if (res.ok) {
      setMsg(`Action "${action}" applied to user #${userId}.`);
      loadAll();
    } else {
      setMsg('Moderation failed (requires admin role).');
    }
  };

  const saveStoreItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/store.php', { method: 'POST', headers: hdr(), body: JSON.stringify(newItem) });
    if (res.ok) {
      setMsg(`Saved store item "${newItem.name}".`);
      setNewItem({ id: '', name: '', category: 'weapon_skin', price_bp: 500, price_uc: 80, discount_pct: 0 });
      loadAll();
    } else {
      setMsg('Failed to save item (requires admin role).');
    }
  };

  return (
    <div className="admin-portal">
      <header className="ap-head">
        <div>
          <span className="cs-badge">EMPIRE RULE · BY MADHUKARGUMANJU · ADMIN PORTAL</span>
          <h2>Live-Ops &amp; Release Control Center</h2>
          <small>Signed in as <b>{profile.username}</b> ({profile.role || 'player'})</small>
        </div>
        <button type="button" className="tdm-exit" onClick={onExit}>← Return to Game</button>
      </header>

      <div className="settings-tabs" style={{ marginBottom: 14 }}>
        {(['overview', 'releases', 'users', 'store'] as const).map((t) => (
          <button key={t} type="button" className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
            {t.toUpperCase()}
          </button>
        ))}
      </div>

      {msg && <div className="lobby-error" style={{ background: 'rgba(56,189,248,0.16)', borderColor: '#38bdf8', color: '#e0f2fe', marginBottom: 14 }}>{msg}</div>}

      {tab === 'overview' && (
        <div className="ap-grid">
          <div className="ap-stat"><small>REGISTERED PLAYERS</small><b>{telemetry?.totalUsers ?? 1}</b></div>
          <div className="ap-stat"><small>ACTIVE SESSIONS</small><b>{telemetry?.activeSessions ?? 1}</b></div>
          <div className="ap-stat"><small>MATCHES PLAYED</small><b>{telemetry?.totalMatches ?? profile.stats.matches}</b></div>
          <div className="ap-stat"><small>REVENUE (USD)</small><b>${telemetry?.revenueUsd?.toFixed(2) ?? '0.00'}</b></div>
          <div className="ap-stat"><small>PHP RUNTIME</small><b>{telemetry?.phpVersion ?? '8.2 (Deploy)'}</b></div>
          <div className="ap-stat"><small>MYSQL STATUS</small><b style={{ color: telemetry?.dbOk ? '#4ade80' : '#facc15' }}>{telemetry?.dbOk ? 'ONLINE' : 'LOCAL'}</b></div>
        </div>
      )}

      {tab === 'releases' && (
        <div className="ap-list">
          {releases.map((r, i) => (
            <div key={r.id} className="ap-row">
              <div>
                <b>{r.label}</b>
                <small>{r.id} · v{r.version}</small>
              </div>
              <select
                value={r.status}
                onChange={(e) => {
                  const next = [...releases];
                  next[i] = { ...r, status: e.target.value as GameReleaseConfig['status'] };
                  setReleases(next);
                }}
              >
                <option value="live">Live</option>
                <option value="beta">Beta</option>
                <option value="maintenance">Maintenance</option>
                <option value="disabled">Disabled</option>
              </select>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="10"
                title="XP Multiplier"
                value={r.xp_multiplier}
                onChange={(e) => {
                  const next = [...releases];
                  next[i] = { ...r, xp_multiplier: Number(e.target.value) };
                  setReleases(next);
                }}
                style={{ width: 68 }}
              />
              <input
                type="text"
                placeholder="Banner message"
                value={r.banner_message}
                onChange={(e) => {
                  const next = [...releases];
                  next[i] = { ...r, banner_message: e.target.value };
                  setReleases(next);
                }}
                style={{ flex: 1 }}
              />
              <button type="button" className="mc-btn" onClick={() => updateRelease(r)}>Save</button>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input className="login-input" placeholder="Search username or email..." value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="button" className="mc-btn" onClick={loadAll}>Search</button>
          </div>
          <div className="mvp-board" style={{ width: '100%' }}>
            <table>
              <thead><tr><th>USER</th><th>ROLE</th><th>STATUS</th><th>RANK</th><th>BP / UC</th><th>ACTIONS</th></tr></thead>
              <tbody>
                {users.length === 0 ? (
                  <tr><td colSpan={6} style={{ color: '#94a3b8' }}>No MySQL user rows loaded (local preview).</td></tr>
                ) : users.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.username}</b><br /><small>{u.email}</small></td>
                    <td>{u.role}</td>
                    <td>{u.ban_status}</td>
                    <td>{u.rank_tier} ({u.rank_points})</td>
                    <td>{u.bp_cash} / {u.uc_credits}</td>
                    <td style={{ display: 'flex', gap: 4 }}>
                      <button type="button" className="tdm-exit" onClick={() => moderateUser(u.id, 'adjust_balance', { bpDelta: 500, ucDelta: 50 })}>+500BP</button>
                      <button type="button" className="tdm-exit" onClick={() => moderateUser(u.id, 'ban', { banStatus: u.ban_status === 'active' ? 'temp_ban' : 'active', reason: 'Admin moderation' })}>
                        {u.ban_status === 'active' ? 'Ban' : 'Unban'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'store' && (
        <div>
          <form onSubmit={saveStoreItem} className="ap-row" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
            <input required placeholder="id (e.g. skin-ak-neon)" value={newItem.id} onChange={(e) => setNewItem({ ...newItem, id: e.target.value })} />
            <input required placeholder="Item name" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
            <input type="number" placeholder="BP" value={newItem.price_bp} onChange={(e) => setNewItem({ ...newItem, price_bp: Number(e.target.value) })} style={{ width: 80 }} />
            <input type="number" placeholder="UC" value={newItem.price_uc} onChange={(e) => setNewItem({ ...newItem, price_uc: Number(e.target.value) })} style={{ width: 80 }} />
            <input type="number" placeholder="Disc %" value={newItem.discount_pct} onChange={(e) => setNewItem({ ...newItem, discount_pct: Number(e.target.value) })} style={{ width: 72 }} />
            <button type="submit" className="mc-btn">Add / Update Item</button>
          </form>
          <div className="ap-list">
            {storeItems.map((it) => (
              <div key={it.id} className="ap-row">
                <div><b>{it.name}</b><small>{it.id} · {it.category}</small></div>
                <span>{it.price_bp} BP</span>
                <span>{it.price_uc} UC</span>
                <span>-{it.discount_pct}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
