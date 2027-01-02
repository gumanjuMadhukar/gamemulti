import { FC, useEffect, useState } from 'react';
import { loginAccount, logoutAccount, restoreSession } from '../net/apiClient';
import { PlayerProfile } from '../types';
import { Activity } from './Activity';
import { Connections } from './Connections';
import { Overview } from './Overview';
import { Payments } from './Payments';
import { Players } from './Players';
import { Releases } from './Releases';
import { Rooms } from './Rooms';
import { Server } from './Server';
import { Store } from './Store';
import { ToastHost } from './ui';
import './admin.css';

const PAGES = {
  overview: ['Overview', Overview, false],
  players: ['Players', Players, false],
  payments: ['Payments', Payments, true],
  store: ['Store', Store, false],
  releases: ['Modes and deploys', Releases, false],
  rooms: ['Live rooms', Rooms, false],
  server: ['Server', Server, false],
  activity: ['Activity log', Activity, true],
  connections: ['Connections', Connections, true]
} as const satisfies Record<string, readonly [string, FC<PageProps> | FC, boolean]>;
export type PageId = keyof typeof PAGES;
export interface PageProps { isAdmin: boolean; go: (p: PageId) => void }

const fromHash = (): PageId => { const h = window.location.hash.slice(1); return h in PAGES ? (h as PageId) : 'overview'; };
const isStaff = (p: PlayerProfile | null) => p?.role === 'admin' || p?.role === 'moderator';

export default function AdminApp() {
  const [me, setMe] = useState<PlayerProfile | null | undefined>(undefined);
  const [page, setPage] = useState<PageId>(fromHash);
  useEffect(() => {
    document.title = 'Empire Rule admin';
    restoreSession().then(setMe);
    const onHash = () => setPage(fromHash());
    const onOut = () => setMe(null);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('admin:signed-out', onOut);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('admin:signed-out', onOut); };
  }, []);

  if (me === undefined) return <main className="mgr-gate"><p className="mgr-note">Checking your sign-in…</p></main>;
  if (!me || !isStaff(me)) return <SignIn me={me} onSignedIn={setMe} />;

  const isAdmin = me.role === 'admin';
  const allowed = (id: PageId) => isAdmin || !PAGES[id][2];
  const current = allowed(page) ? page : 'overview';
  const Page = PAGES[current][1] as FC<PageProps>;
  return (
    <ToastHost>
      <div className="mgr-shell">
        <nav aria-label="Admin sections">
          <p className="mgr-brand">Empire Rule<small>Admin</small></p>
          <ul>{(Object.keys(PAGES) as PageId[]).filter(allowed).map((id) => <li key={id}><a href={`#${id}`} aria-current={id === current ? 'page' : undefined}>{PAGES[id][0]}</a></li>)}</ul>
          <div className="mgr-me"><b>{me.username}</b><small>{isAdmin ? 'Admin' : 'Moderator'}</small><a href="/">Open game</a><button type="button" onClick={async () => { await logoutAccount(); setMe(null); }}>Sign out</button></div>
        </nav>
        <main>
          <h1>{PAGES[current][0]}</h1>
          <Page key={current} isAdmin={isAdmin} go={(p) => { window.location.hash = p; }} />
        </main>
      </div>
    </ToastHost>
  );
}

function SignIn({ me, onSignedIn }: { me: PlayerProfile | null; onSignedIn: (p: PlayerProfile) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(me ? `${me.username} has no admin access. Sign in with a staff account.` : '');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await loginAccount(email, password);
    setBusy(false);
    if (!r.ok || !r.profile) setError(r.offline ? 'The PHP API is not running on this address.' : r.error || 'Sign-in failed.');
    else if (!isStaff(r.profile)) setError(`${r.profile.username} has no admin access.`);
    else onSignedIn(r.profile);
  };
  return (
    <main className="mgr-gate">
      <form className="mgr-form mgr-panel" onSubmit={submit}>
        <h1>Empire Rule admin</h1>
        <label className="mgr-field"><span>Email</span><input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="mgr-field"><span>Password</span><input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="mgr-note bad" role="alert">{error}</p>}
        <footer><a href="/">Back to the game</a><button type="submit" className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></footer>
      </form>
    </main>
  );
}
