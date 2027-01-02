import http from 'node:http';
import path from 'node:path';
import { createHash, timingSafeEqual } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { clusterHost, localHost } from './shared/gameHost.mjs';
import { MAX_ROOM_PLAYERS } from './shared/roomServer.mjs';
import { staticFiles } from './shared/staticFiles.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 4173);
const PHP_API = process.env.PHP_API || '';

/**
 * How many processes run the game: 1 (the default) keeps everything in this one. Set EMPIRE_WORKERS to a number,
 * or to "auto" for one per processor core with one left over for web requests.
 */
const WORKERS = process.env.EMPIRE_WORKERS === 'auto' ? Math.max(1, availableParallelism() - 1) : Math.max(1, Math.min(64, Math.floor(Number(process.env.EMPIRE_WORKERS)) || 1));
const game = WORKERS > 1 ? clusterHost(WORKERS) : localHost(DIST_DIR);
const serveFile = staticFiles(DIST_DIR);

/** Shared with the admin panel (Connections -> Game server key). Without it, the admin routes stay closed. */
const ADMIN_KEY = process.env.EMPIRE_WS_ADMIN_KEY || '';

function isAdminRequest(req) {
  if (ADMIN_KEY.length < 16) return false;
  const digest = (s) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(req.headers.authorization || ''), digest(`Bearer ${ADMIN_KEY}`));
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** The public answers are the same for everyone, so a crowd at the sign-in screen costs one list a second */
let roomsAnswer = { at: 0, body: '' };
function publicRooms(search = '') {
  const open = () => game.list().filter((r) => r.open !== false).sort((a, b) => b.count - a.count);
  const q = search.trim().toLowerCase().slice(0, 32);
  if (q) return JSON.stringify({ rooms: open().filter((r) => [r.code, r.name, r.host, ...r.people].some((s) => s.toLowerCase().includes(q))).slice(0, 100), maxPerRoom: MAX_ROOM_PLAYERS });
  if (Date.now() - roomsAnswer.at > 1000) {
    const rooms = open().slice(0, 100);
    roomsAnswer = { at: Date.now(), body: JSON.stringify({ rooms, maxPerRoom: MAX_ROOM_PLAYERS }) };
  }
  return roomsAnswer.body;
}

async function handleAdmin(req, res, urlPath) {
  if (!isAdminRequest(req)) return sendJson(res, 401, { ok: false, error: 'Unauthorized.' });
  if (req.method === 'GET' && urlPath === '/api/admin/rooms') return sendJson(res, 200, { ok: true, uptimeSec: Math.round(process.uptime()), node: process.version, ...(await game.snapshot()) });
  if (req.method !== 'POST' || urlPath !== '/api/admin/command') return sendJson(res, 404, { ok: false, error: 'Not found.' });
  let raw = '';
  req.on('data', (chunk) => {
    raw += chunk;
    if (raw.length > 4096) req.destroy();
  });
  req.on('end', async () => {
    let cmd;
    try { cmd = JSON.parse(raw); } catch { return sendJson(res, 400, { ok: false, error: 'Invalid JSON.' }); }
    const { status, body } = await game.command(cmd || {});
    sendJson(res, status, body);
  });
}

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/';
  const urlPath = rawUrl.split('?')[0];

  if (urlPath.startsWith('/api/admin/') && !urlPath.endsWith('.php')) return handleAdmin(req, res, urlPath);

  // Health check endpoint for verifying Node server on WHM/cPanel
  if (urlPath === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, rooms: game.list().length, classic: game.classic(), workers: game.workers, uptime: Math.round(process.uptime()) }));
    return;
  }

  // Live public room directory API (max 50 players per room + auto-overflow flag)
  if (urlPath === '/api/rooms') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(publicRooms(new URL(rawUrl, 'http://x').searchParams.get('q') || ''));
    return;
  }

  // What an invite leads to. Works for private rooms too, for whoever has the code.
  if (urlPath === '/api/room') {
    const code = (new URL(rawUrl, 'http://x').searchParams.get('code') || '').trim().toUpperCase();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, room: game.list().find((r) => r.code === code) ?? null }));
    return;
  }

  // Matchmaking: the fullest room that still has space, or the code of a new one
  if (urlPath === '/api/matchmake') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, ...game.matchmake((new URL(rawUrl, 'http://x').searchParams.get('not') || '').toUpperCase()) }));
    return;
  }

  // With PHP_API set (npm run local does), accounts, shop and admin calls are passed on to the PHP service
  if (PHP_API && (/^\/api\/[\w/-]+\.php$/i.test(urlPath) || urlPath.startsWith('/pay/')) && !/\/(lib|config|_boot)/i.test(urlPath)) {
    const to = new URL(urlPath.startsWith('/pay/') ? rawUrl.replace(/^\/pay\/(\w+)\/([\w-]+).*$/, '/api/pay_return.php?p=$1&k=$2') : rawUrl, PHP_API);
    const ask = http.request(to, { method: req.method, headers: { ...req.headers, host: req.headers.host || to.host } }, (ans) => { res.writeHead(ans.statusCode || 502, ans.headers); ans.pipe(res); });
    ask.on('error', () => { if (!res.headersSent) sendJson(res, 502, { ok: false, error: 'The sign-in service is not running.' }); });
    req.pipe(ask);
    return;
  }

  // Without the sign-in service the game plays offline. A plain answer says so, instead of an error each time it asks.
  if (/^\/api\/(?!admin\/)[\w/-]+\.php$/i.test(urlPath) && !/\/(lib|sql|config)/i.test(urlPath)) {
    // The phone app asks from its own address
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    if (urlPath === '/api/track.php') { res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); return; }
    if (urlPath === '/api/manifest.php') return sendJson(res, 200, { ok: true, offline: true, chunks: [], releases: [] });
    return sendJson(res, 200, { ok: false, offline: true, error: 'Accounts are switched off on this server. On your own computer, start the game with “npm run local” to sign in, or play as a guest.' });
  }

  // The rest of the PHP API runs elsewhere
  if (/^\/api\//i.test(urlPath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not available on the game server.');
    return;
  }

  serveFile(req, res, urlPath);
});

server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {});
  game.upgrade(req, socket, head);
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { game.close(); process.exit(0); });

server.listen(PORT, () => {
  console.log(`Empire Rule Multiplayer Server (by madhukargumanju) running on port ${PORT}${WORKERS > 1 ? ` with ${WORKERS} workers` : ''}`);
});
