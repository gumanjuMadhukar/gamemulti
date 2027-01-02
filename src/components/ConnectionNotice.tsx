import { IS_APP } from '../net/server';
import { useEffect, useState } from 'react';
import { askServer, Link, LinkHealth, useLink } from '../net/link';
import { game as royale } from '../royale/session';
import './connection.css';

type Note = { id: string; tone: 'warn' | 'bad' | 'ok'; bars: number; title: string; text: string; action?: string };

const HEALTH: Record<Exclude<LinkHealth, 'good'>, (ping: number) => Note> = {
  slow: (p) => ({ id: 'slow', tone: 'warn', bars: 1, title: `Slow connection (${p} ms)`, text: 'Other players may react late.' }),
  unstable: () => ({ id: 'unstable', tone: 'warn', bars: 2, title: 'Unstable connection', text: 'Other players may jump around.' }),
  stalled: () => ({ id: 'stalled', tone: 'bad', bars: 0, title: 'The server is not answering', text: 'Waiting for the connection to come back.' })
};

function noteFor(link: Link, offline: boolean, inBattle: boolean): Note | null {
  if (offline) return { id: 'offline', tone: 'bad', bars: 0, title: 'No internet connection', text: 'Check your Wi-Fi or mobile data.' };
  if (inBattle) {
    if (!royale.online || royale.phase !== 'playing' || !royale.heard) return null;
    if (performance.now() - royale.heard > 2500) return HEALTH.stalled(0);
    return royale.ping > 220 ? HEALTH.slow(royale.ping) : null;
  }
  if (link.mode === 'online') return link.health === 'good' ? null : HEALTH[link.health](link.ping);
  if (link.mode === 'reconnecting') {
    const s = Math.ceil((link.retryAt - performance.now()) / 1000);
    return { id: 'reconnecting', tone: 'bad', bars: 0, title: 'Connection lost', text: s > 0 ? `Trying again in ${s} s. Other players are hidden until then.` : 'Reconnecting to your room…', action: 'Try now' };
  }
  if (link.reachable === false) return { id: 'off', tone: 'bad', bars: 0, title: 'The game server is off', text: IS_APP ? 'You can play alone, but not with others.' : 'This page is a saved copy. You can play alone, but not with others.', action: 'Hide' };
  if (link.mode === 'solo' && link.reachable) return { id: 'back', tone: 'ok', bars: 3, title: 'The game server is available', text: 'You are playing alone.', action: 'Go online' };
  return null;
}

/** Warns about a slow, broken or missing connection, and offers the way back. */
export function ConnectionNotice({ inBattle, onRetry }: { inBattle: boolean; onRetry: () => void }) {
  const link = useLink();
  const [offline, setOffline] = useState(!navigator.onLine);
  const [hidden, setHidden] = useState('');
  const [, tick] = useState(0);

  useEffect(() => {
    const read = () => setOffline(!navigator.onLine);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    const id = window.setInterval(() => { if (!document.hidden) tick((n) => n + 1); }, 1000);
    return () => { window.removeEventListener('online', read); window.removeEventListener('offline', read); window.clearInterval(id); };
  }, []);

  // While connected, the connection itself shows that the server is there
  const ask = link.mode === 'idle' || link.mode === 'solo';
  useEffect(() => {
    if (!ask) return;
    askServer();
    const id = window.setInterval(() => { if (!document.hidden) askServer(); }, 10_000);
    return () => window.clearInterval(id);
  }, [ask]);

  const note = noteFor(link, offline, inBattle);
  const id = note?.id ?? '';
  // Hiding lasts until something else happens
  useEffect(() => { setHidden((h) => (h === id ? h : '')); }, [id]);
  if (!note || hidden === id) return null;
  const act = () => { if (note.id === 'off') setHidden(id); else onRetry(); };
  return (
    <div className={`link-note ${note.tone}`} role="status">
      <div className="link-bars" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} className={n <= note.bars ? 'on' : ''} />)}</div>
      <div><b>{note.title}</b><span>{note.text}</span></div>
      {note.action && <button type="button" onClick={act}>{note.action}</button>}
    </div>
  );
}
