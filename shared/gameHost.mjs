import { fork } from 'node:child_process';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { makeRoomCode, roomServer, shardOf } from './roomServer.mjs';
import { royaleServer } from './royaleServer.mjs';

const WORKER = fileURLToPath(new URL('./gameWorker.mjs', import.meta.url));
const REPORT_MS = 500;
/** Someone sent to a room has this long to arrive before the seat counts as free again */
const HOLD_MS = 8000;

/** Chooses a room for a player who does not care which one, without sending a whole crowd to the same last seat */
function matchmaker(list, newCode) {
  const held = new Map();
  /** `not` is the room the player is in already */
  return (not = '') => {
    const now = Date.now();
    for (const [code, h] of held) { h.until = h.until.filter((t) => t > now); if (!h.until.length) held.delete(code); }
    const seats = (code) => held.get(code)?.until.length ?? 0;
    // Private rooms are only for those who were given the code
    const every = list(), all = every.filter((r) => r.open !== false), known = new Set(every.map((r) => r.code));
    // Rooms handed out a moment ago that nobody has reached yet
    for (const code of held.keys()) if (!known.has(code)) all.push({ code, count: 0, maxPlayers: 12 });
    // The fullest room with space: a city is more fun with people in it
    let best = null;
    for (const r of all) if (r.code !== not && r.count + seats(r.code) < r.maxPlayers && (!best || r.count + seats(r.code) > best.count + seats(best.code))) best = r;
    const code = best?.code ?? newCode((c) => known.has(c) || held.has(c));
    const h = held.get(code) ?? { until: [] };
    h.until.push(now + HOLD_MS);
    held.set(code, h);
    return { roomCode: code, created: !best, maxPlayers: best?.maxPlayers ?? 12, currentPlayers: best?.count ?? 0 };
  };
}

/** Everything in this process: right for one small server, and what each worker runs inside */
export function localHost(distDir, { shard = 0, shards = 1, onMatch } = {}) {
  const city = roomServer({ shard, shards });
  const royale = royaleServer(distDir, { onMatch });
  const cityWss = new WebSocketServer({ noServer: true, maxPayload: 400 * 1024 });
  const royaleWss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  const lag = monitorEventLoopDelay({ resolution: 20 });
  lag.enable();
  const load = () => {
    // How late timers fire: the clearest sign that one Node process has too much to do
    const lagMs = Number(Math.max(0, lag.percentile(99) / 1e6 - 20).toFixed(1));
    lag.reset();
    return { lagMs: Number.isFinite(lagMs) ? lagMs : 0, memoryMb: Math.round(process.memoryUsage().rss / 1048576) };
  };
  return {
    workers: 1,
    list: city.list,
    classic: royale.stats,
    matchmake: matchmaker(city.list, (taken) => makeRoomCode(taken, shard, shards)),
    load,
    detail: city.detail,
    snapshot: async () => ({ players: city.players() + royale.stats().playing, classic: royale.stats(), ...load(), workers: 1, rooms: city.detail() }),
    command: async (cmd) => city.command(cmd),
    commandNow: city.command,
    upgrade(req, socket, head) {
      const where = (req.url || '').split('?')[0];
      if (where === '/ws') cityWss.handleUpgrade(req, socket, head, (ws) => city.connect(ws));
      else if (where === '/royale') royaleWss.handleUpgrade(req, socket, head, (ws) => royale.connect(ws));
      else socket.destroy();
    },
    close() {}
  };
}

/**
 * One front process and several workers, so that the game uses every processor core. The front answers web
 * requests and hands each new connection over to the worker that owns its room; from then on it is not involved.
 */
export function clusterHost(count) {
  const blank = () => ({ list: [], classic: { matches: 0, waiting: 0, playing: 0, full: false }, lagMs: 0, memoryMb: 0, sent: 0 });
  const workers = [];
  const asks = new Map();
  /** The worker where each Classic queue is gathering at the moment */
  const queues = new Map();
  let askId = 0, closing = false;

  function start(i) {
    const proc = fork(WORKER, [String(i), String(count)], { serialization: 'advanced' });
    workers[i] = { proc, ...blank() };
    proc.on('message', (m) => {
      const w = workers[i];
      if (m.t === 'report') Object.assign(w, { list: m.list, classic: m.classic, lagMs: m.lagMs, memoryMb: m.memoryMb, sent: 0 });
      else if (m.t === 'match') { if (queues.get(m.key) === i) queues.delete(m.key); }
      else if (m.t === 'reply') { asks.get(m.id)?.(m.body); asks.delete(m.id); }
    });
    proc.on('error', (e) => console.error(`Game worker ${i}:`, e.message));
    proc.on('exit', (code) => {
      for (const [k, v] of queues) if (v === i) queues.delete(k);
      if (closing) return;
      console.error(`Game worker ${i} stopped (${code}). Starting it again.`);
      workers[i] = { proc: null, ...blank() };
      setTimeout(() => { if (!closing) start(i); }, 1000);
    });
  }
  for (let i = 0; i < count; i++) start(i);

  const load = (w) => (w.proc ? w.list.reduce((n, r) => n + r.count, 0) + w.classic.playing * 2 + w.classic.waiting + w.sent : Infinity);
  const quietest = (ok = () => true) => {
    let best = 0, least = Infinity;
    workers.forEach((w, i) => { const l = ok(w) ? load(w) : Infinity; if (l < least) { least = l; best = i; } });
    return best;
  };
  const ask = (i, what, cmd) => new Promise((ok) => {
    const id = ++askId;
    const late = setTimeout(() => { asks.delete(id); ok(null); }, 2000);
    asks.set(id, (body) => { clearTimeout(late); ok(body); });
    if (workers[i].proc?.connected) workers[i].proc.send({ t: 'ask', id, what, cmd });
  });
  const list = () => workers.flatMap((w) => w.list);
  const classic = () => workers.reduce((s, w) => ({ matches: s.matches + w.classic.matches, waiting: s.waiting + w.classic.waiting, playing: s.playing + w.classic.playing }), { matches: 0, waiting: 0, playing: 0 });

  function ownerOf(url) {
    const q = url.searchParams;
    if (url.pathname === '/ws') {
      const code = (q.get('room') || '').trim().toUpperCase();
      return /^[A-Z0-9]{4,8}$/.test(code) ? shardOf(code, count) : quietest();
    }
    // Everyone waiting for the same kind of match is sent to one worker until that match begins
    const key = /^\w+:\w+$/.test(q.get('q') || '') ? q.get('q') : 'squad:normal';
    if (!queues.has(key)) queues.set(key, quietest((w) => !w.classic.full));
    return queues.get(key);
  }

  return {
    workers: count,
    list,
    classic,
    matchmake: matchmaker(list, (taken) => makeRoomCode(taken, quietest(), count)),
    async snapshot() {
      const rooms = (await Promise.all(workers.map((_, i) => ask(i, 'detail')))).flatMap((r) => r ?? []);
      return {
        players: rooms.reduce((n, r) => n + r.players.length, 0) + classic().playing, classic: classic(),
        lagMs: Math.max(...workers.map((w) => w.lagMs)), workers: count,
        memoryMb: Math.round(process.memoryUsage().rss / 1048576) + workers.reduce((n, w) => n + w.memoryMb, 0), rooms
      };
    },
    async command(cmd) {
      const gone = { status: 503, body: { ok: false, error: 'The game server did not answer.' } };
      if (cmd.room) return (await ask(shardOf(String(cmd.room).toUpperCase(), count), 'command', cmd)) ?? gone;
      const all = (await Promise.all(workers.map((_, i) => ask(i, 'command', cmd)))).filter(Boolean);
      if (!all.length) return gone;
      return all[0].body.ok ? { status: 200, body: { ok: true, reached: all.reduce((n, r) => n + (r.body.reached ?? 0), 0) } } : all[0];
    },
    upgrade(req, socket, head) {
      const url = new URL(req.url || '/', 'http://x');
      if (url.pathname !== '/ws' && url.pathname !== '/royale') { socket.destroy(); return; }
      const w = workers[ownerOf(url)];
      if (!w.proc?.connected) { socket.destroy(); return; }
      w.sent++;
      // This process must stop reading first: until the worker confirms, both hold the connection, and a player's
      // first message could be swallowed here. pause() is not enough, because it still takes in one more piece.
      socket.pause();
      socket._handle?.readStop?.();
      w.proc.send({ t: 'socket', req: { method: req.method, url: req.url, headers: req.headers }, head }, socket, (e) => { if (e) socket.destroy(); });
    },
    close() { closing = true; for (const w of workers) w.proc?.kill(); }
  };
}

/** The other end of clusterHost, inside a worker process */
export function runWorker(distDir, shard, shards) {
  const host = localHost(distDir, { shard, shards, onMatch: (key) => process.send({ t: 'match', key }) });
  process.on('message', (m, socket) => {
    if (m.t === 'socket') {
      if (!socket) return;
      socket.on('error', () => {});
      host.upgrade(m.req, socket, Buffer.from(m.head));
    } else if (m.t === 'ask') process.send({ t: 'reply', id: m.id, body: m.what === 'detail' ? host.detail() : host.commandNow(m.cmd || {}) });
  });
  setInterval(() => process.send({ t: 'report', list: host.list(), classic: host.classic(), ...host.load() }), REPORT_MS);
  process.on('disconnect', () => process.exit(0));
}
