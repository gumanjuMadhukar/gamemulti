/**
 * Where the servers are. The website is served by them, so plain paths are enough there. The phone app carries its
 * own copy of the game and has to name them: accounts and shop on the website, rooms and matches on the game server.
 */
const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {});
export const IS_APP = env.MODE === 'app';

const OWN_KEY = 'empire.app.server';
const trim = (s: string) => s.trim().replace(/\/+$/, '');
const site = trim(env.VITE_SITE_URL ?? '');
const play = trim(env.VITE_WS_URL ?? '').replace(/^ws/, 'http');

/** In the app, one address can take the place of both: a game server on your own Wi-Fi, for example */
export const ownServer = () => { if (!IS_APP) return ''; try { return localStorage.getItem(OWN_KEY) ?? ''; } catch { return ''; } };
const own = ownServer();
const php = IS_APP ? own || site : '';
const node = IS_APP ? own || play || site : play;

/** Accounts, shop, results: '/api/auth.php' */
export const apiUrl = (path: string) => php + path;
/** The game server over HTTP: '/api/health', '/api/rooms' */
export const nodeUrl = (path: string) => node + path;
/** The game server's live connection: '/ws?room=X', '/royale' */
export const wsUrl = (path: string) => (node || window.location.origin).replace(/^http/, 'ws') + path;
/** A link that opens this room in any browser */
export const shareUrl = (code: string) => `${IS_APP ? own || site : window.location.origin}/?room=${encodeURIComponent(code)}`;
export const siteUrl = () => php || window.location.origin;

/** '192.168.1.20:4173' -> 'http://192.168.1.20:4173', or '' when it is not an address */
export function readAddress(text: string) {
  const t = trim(text);
  if (!t) return '';
  const near = /^(localhost|10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(t);
  try {
    const u = new URL(/^\w+:\/\//.test(t) ? t.replace(/^ws/, 'http') : `${near ? 'http' : 'https'}://${t}`);
    return /^https?:$/.test(u.protocol) && u.hostname ? u.origin : '';
  } catch { return ''; }
}

export async function answers(address: string) {
  const stop = new AbortController(), timer = window.setTimeout(() => stop.abort(), 6000);
  try {
    const r = await fetch(`${address}/api/health`, { cache: 'no-store', signal: stop.signal });
    return r.ok && !!(await r.json())?.ok;
  } catch { return false; } finally { window.clearTimeout(timer); }
}

/** Takes effect with a fresh start. The sign-in belongs to the old server and is never sent to the new one. */
export function switchServer(address: string) {
  if (address) localStorage.setItem(OWN_KEY, address); else localStorage.removeItem(OWN_KEY);
  localStorage.removeItem('empire.auth.token.v1');
  window.location.replace('/');
}
