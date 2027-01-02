import { randomInt } from 'node:crypto';
import { ArenaMatch, readPlan } from './arenaMatch.mjs';

export const MAX_ROOM_PLAYERS = 50;
/** Positions leave the server in one message per room, this often. Cost grows with players, not players squared. */
const TICK_MS = 50;
const HEARTBEAT_MS = 30000;
/** A connection this far behind gets no more positions until it catches up, and is dropped if it never does */
const SLOW_BYTES = 128 * 1024;
const DEAD_BYTES = 4 * 1024 * 1024;
/** The game ignores voice and chat from further than 45 m away, so the server does not send it */
const HEARING = 60;
const MSGS_PER_SEC = 120;
/** Everyone sees the start coming, and can still be told that it is not */
const START_MS = 3000;
const PLACES = /^[a-z:]{1,24}$/;
const LOUD_PER_SEC = 4;
const MAX_ROOMS = Number(process.env.EMPIRE_MAX_ROOMS || 5000);
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const OPEN = 1;

/** Which worker process owns a room: everyone with the same code must meet in the same place */
export function shardOf(code, shards) {
  let h = 2166136261;
  for (let i = 0; i < code.length; i++) h = Math.imul(h ^ code.charCodeAt(i), 16777619);
  return (h >>> 0) % shards;
}

export function makeRoomCode(taken, shard = 0, shards = 1) {
  for (;;) {
    let code = 'KTM';
    for (let i = 0; i < 4; i++) code += CHARS[randomInt(CHARS.length)];
    if (!taken(code) && shardOf(code, shards) === shard) return code;
  }
}

const clean = (s, max) => String(s ?? '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);
const num = (v, digits, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Number(Math.max(-20000, Math.min(20000, n)).toFixed(digits)) : fallback;
};

/** City rooms: who is in them, where they are, and what they say. One of these runs per process. */
export function roomServer({ shard = 0, shards = 1 } = {}) {
  /** @type {Map<string, any>} */
  const rooms = new Map();
  const sockets = new Set();
  let nextId = 1;

  const post = (c, raw) => { if (c.ws.readyState === OPEN) c.ws.send(raw); };
  const tell = (c, payload) => post(c, JSON.stringify(payload));
  function broadcast(room, payload, except = null, near = null) {
    const raw = JSON.stringify(payload);
    for (const c of room.clients.values()) {
      if (c === except) continue;
      // People in another mode or city stand at coordinates of their own
      if (near && c.player.place !== near.place) continue;
      if (near && Math.hypot(c.player.x - near.x, c.player.z - near.z) > HEARING) continue;
      post(c, raw);
    }
  }
  const serialize = (room) => ({
    code: room.code, name: room.name, mode: room.mode, city: room.city, open: room.open, plan: room.plan, maxPlayers: room.maxPlayers, hostId: room.hostId,
    match: room.match && !room.match.over ? room.match.state() : null, starting: room.starting ? { plan: room.starting.plan, ms: Math.max(0, room.starting.at - Date.now()) } : null,
    count: room.clients.size, players: [...room.clients.values()].map((c) => c.player)
  });
  const syncMeta = (room) => broadcast(room, { type: 'room_update', room: serialize(room) });

  function open(code, msg, hostId, name) {
    const size = Math.min(24, Math.max(2, Math.floor(Number(msg.maxPlayers)) || 12));
    const room = {
      code, name: clean(msg.roomName, 32) || name, mode: clean(msg.mode, 24) || 'Free Ride', city: clean(msg.city, 16).toLowerCase() || 'kathmandu', open: msg.open !== false, plan: readPlan(msg.plan),
      maxPlayers: size, hostId, createdAt: Date.now(), clients: new Map(), moved: new Set(), match: null, starting: null, barred: new Set()
    };
    rooms.set(code, room);
    return room;
  }

  function leave(c) {
    const room = c.room;
    if (!room) return;
    c.room = null;
    room.clients.delete(c.id);
    room.moved.delete(c);
    quit(room, c);
    if (!room.clients.size) { clearTimeout(room.starting?.timer); rooms.delete(room.code); return; }
    if (room.hostId === c.id) room.hostId = room.clients.keys().next().value;
    broadcast(room, { type: 'player_leave', id: c.id });
    syncMeta(room);
  }

  // ---- Matches
  function quit(room, c) {
    if (!room.match?.in.has(c.id)) return;
    room.match.leave(c);
    if (!room.match.in.size) room.match = null;
  }
  function join(room, c) {
    if (!room.match || room.match.over) return;
    const { team } = room.match.enter(c);
    const mates = [...room.match.in.values()].filter((q) => q.stat.team === team);
    tell(c, { type: 'match', team, slot: mates.indexOf(c), match: room.match.state() });
    syncMeta(room);
  }
  function start(room) {
    clearTimeout(room.starting?.timer);
    const plan = room.starting.plan;
    room.starting = null;
    for (const c of room.clients.values()) c.player.ready = false;
    if (plan.mode !== 'classic') room.match = new ArenaMatch(plan, `${room.code}-${Date.now().toString(36)}`);
    broadcast(room, { type: 'go', plan });
    syncMeta(room);
  }

  function enter(c, msg) {
    leave(c);
    const refuse = (message) => tell(c, { type: 'error', join: true, message });
    const p = c.player;
    p.name = clean(msg.name, 18) || p.name;
    if (/^#[0-9a-f]{3,8}$/i.test(msg.color)) p.color = msg.color;
    Object.assign(p, { muted: false, ready: false, playing: false, away: false, place: PLACES.test(msg.place) ? msg.place : undefined, team: msg.team === 'bravo' ? 'bravo' : 'alpha' });
    c.key = clean(msg.key, 40) || c.id;
    c.batched = msg.v >= 2;
    let room;
    if (msg.type === 'create_room') {
      if (rooms.size >= MAX_ROOMS) return refuse('The server is full. Try again in a few minutes.');
      room = open(makeRoomCode((code) => rooms.has(code), shard, shards), msg, c.id, `${p.name}'s room`);
    } else {
      const code = String(msg.code || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{4,8}$/.test(code)) return refuse('That is not a room code. Codes look like KTM4F7Q.');
      // Only a page from before the server was split into workers can end up here
      if (shardOf(code, shards) !== shard) return refuse('Please reload the game, then join this room again.');
      room = rooms.get(code);
      // A shared code whose room has emptied opens again
      if (!room) {
        if (rooms.size >= MAX_ROOMS) return refuse('The server is full. Try again in a few minutes.');
        room = open(code, msg, c.id, `Room ${code}`);
      }
      if (room.clients.size >= room.maxPlayers) return refuse(`Room ${room.code} is full (${room.maxPlayers} of ${room.maxPlayers}).`);
      if (room.barred.has(c.key)) return refuse('The host removed you from this room.');
    }
    c.room = room;
    room.clients.set(c.id, c);
    tell(c, { type: 'welcome', id: c.id, room: serialize(room) });
    broadcast(room, { type: 'player_join', player: p }, c);
    syncMeta(room);
  }

  function receive(c, msg) {
    const { room, player: p } = c;
    if (msg.type === 'ping') return tell(c, { type: 'pong', t: Number(msg.t) || 0 });
    if (msg.type === 'create_room' || msg.type === 'join_room') return enter(c, msg);
    if (!room) return;
    if (room.match && (msg.type === 'shot' || msg.type === 'hit' || msg.type === 'bots' || msg.type === 'died' || msg.type === 'nade')) return room.match.receive(c, msg);
    const here = { id: c.id, name: p.name, x: p.x, z: p.z, ts: Date.now() };
    const host = room.hostId === c.id;
    const target = host ? room.clients.get(String(msg.targetId || '')) : null;
    switch (msg.type) {
      case 'move':
        p.x = num(msg.x, 2); p.y = num(msg.y, 2, 0.72); p.z = num(msg.z, 2);
        p.yaw = num(msg.yaw, 3); p.speed = num(msg.speed, 1); p.mounted = Boolean(msg.mounted);
        // In a match: where they aim, how they stand, their weapon and their health
        p.arena = Array.isArray(msg.a) ? [num(msg.a[0], 2), num(msg.a[1], 0) & 31, num(msg.a[2], 0) & 7, Math.max(0, Math.min(100, num(msg.a[3], 0)))] : undefined;
        room.moved.add(c);
        break;
      case 'chat': {
        if (p.muted) return tell(c, { type: 'error', message: 'You are muted by the room host.' });
        const text = String(msg.text || '').trim().slice(0, 140);
        // In the city you hear whoever is near; the squad's own line reaches everyone in the room
        if (text) broadcast(room, { type: 'chat', ...here, text, room: msg.room ? 1 : undefined }, null, msg.room ? null : p);
        break;
      }
      case 'voice':
        if (!p.muted && typeof msg.audio === 'string' && msg.audio.startsWith('data:audio/') && msg.audio.length <= 380000) broadcast(room, { type: 'voice', ...here, audio: msg.audio }, c, p);
        break;
      case 'action':
        broadcast(room, { type: 'action', ...here, kind: msg.kind === 'kick' ? 'kick' : 'punch' }, c, p);
        break;
      case 'kick_player':
        if (target && target !== c) { room.barred.add(target.key); tell(target, { type: 'kicked', reason: 'Removed by the room host.' }); leave(target); }
        break;
      case 'promote_host':
        if (target) { room.hostId = target.id; syncMeta(room); }
        break;
      case 'toggle_mute':
        if (target) { target.player.muted = !target.player.muted; syncMeta(room); }
        break;
      case 'ready':
        p.ready = Boolean(msg.on);
        syncMeta(room);
        break;
      case 'team':
        if (!p.playing) { p.team = msg.team === 'bravo' ? 'bravo' : 'alpha'; syncMeta(room); }
        break;
      case 'place':
        if (!PLACES.test(msg.place)) break;
        p.place = msg.place;
        // The room list shows what its host is doing
        if (host) { room.mode = clean(msg.mode, 24) || room.mode; room.city = clean(msg.city, 16).toLowerCase() || room.city; }
        syncMeta(room);
        break;
      case 'away':
        p.away = Boolean(msg.on);
        room.match?.pickRunner();
        break;
      case 'room_setup':
        if (!host) break;
        if (typeof msg.open === 'boolean') room.open = msg.open;
        if (msg.name) room.name = clean(msg.name, 32) || room.name;
        if (msg.maxPlayers) room.maxPlayers = Math.min(24, Math.max(room.clients.size, 2, Math.floor(Number(msg.maxPlayers)) || 12));
        if (msg.plan) room.plan = readPlan(msg.plan);
        syncMeta(room);
        break;
      case 'start':
        if (!host || (room.match && !room.match.over)) break;
        if (room.starting) { if (msg.now) start(room); break; }
        room.plan = readPlan(msg.plan);
        room.starting = { plan: room.plan, at: Date.now() + START_MS, timer: setTimeout(() => { if (room.starting) start(room); }, START_MS) };
        syncMeta(room);
        break;
      case 'stop_start':
        if (!host || !room.starting) break;
        clearTimeout(room.starting.timer);
        room.starting = null;
        syncMeta(room);
        break;
      case 'gather':
        // Everyone who says yes comes to where the host is
        if (host) broadcast(room, { type: 'gather', name: p.name, mode: clean(msg.mode, 24), city: clean(msg.city, 16).toLowerCase(), place: p.place, x: p.x, z: p.z }, c);
        break;
      case 'enter_match':
        join(room, c);
        break;
      case 'quit_match':
        quit(room, c);
        syncMeta(room);
        break;
      case 'leave_room':
        leave(c);
        break;
    }
  }

  const tick = setInterval(() => {
    for (const room of rooms.values()) {
      const result = room.match?.finish();
      if (result) { room.match.tell(result); for (const c of [...room.match.in.values()]) room.match.leave(c); room.match = null; syncMeta(room); }
      if (!room.moved.size) continue;
      const movers = [...room.moved];
      room.moved.clear();
      const raw = JSON.stringify({ type: 'moves', p: movers.map(({ id, player: p }) => [id, p.x, p.y, p.z, p.yaw, p.speed, p.mounted ? 1 : 0, ...(p.arena ?? [])]) });
      let old = null;
      for (const c of room.clients.values()) {
        if (c.ws.readyState !== OPEN) continue;
        if (c.ws.bufferedAmount > SLOW_BYTES) { if (c.ws.bufferedAmount > DEAD_BYTES) c.ws.terminate(); continue; }
        if (c.batched) { if (movers.length > 1 || movers[0] !== c) c.ws.send(raw); continue; }
        // Pages loaded before this format existed still get one message per player
        old ??= movers.map((m) => [m, JSON.stringify({ type: 'player_move', player: m.player })]);
        for (const [m, one] of old) if (m !== c) c.ws.send(one);
      }
    }
  }, TICK_MS);

  // A phone that loses its signal never says goodbye
  const heart = setInterval(() => {
    for (const c of sockets) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.ws.ping();
    }
  }, HEARTBEAT_MS);
  tick.unref(); heart.unref();

  return {
    rooms,
    connect(ws) {
      const id = `p${shard ? `${shard}-` : ''}${nextId++}`;
      const c = {
        ws, id, room: null, alive: true, batched: false, since: Date.now(), n: 0, loud: 0,
        player: { id, name: `Rider ${nextId - 1}`, color: '#7f1d1d', x: 0, y: 0.72, z: 8, yaw: 0, speed: 0, mounted: true, muted: false }
      };
      sockets.add(c);
      ws.on('pong', () => { c.alive = true; });
      ws.on('message', (data) => {
        c.alive = true;
        const now = Date.now();
        if (now - c.since > 1000) { c.since = now; c.n = c.loud = 0; }
        if (++c.n > MSGS_PER_SEC) return;
        if (data.length > 2048 && ++c.loud > LOUD_PER_SEC) return;
        let msg;
        try { msg = JSON.parse(String(data)); } catch { return; }
        if (msg && typeof msg === 'object') receive(c, msg);
      });
      ws.on('close', () => { sockets.delete(c); leave(c); });
      ws.on('error', () => {});
    },
    players: () => { let n = 0; for (const r of rooms.values()) n += r.clients.size; return n; },
    /** For the public room list and for matchmaking */
    list: () => [...rooms.values()].map((r) => ({
      code: r.code, name: r.name, mode: r.mode, city: r.city, open: r.open, count: r.clients.size, maxPlayers: r.maxPlayers, full: r.clients.size >= r.maxPlayers,
      host: r.clients.get(r.hostId)?.player.name ?? '', people: [...r.clients.values()].slice(0, 12).map((c) => c.player.name), playing: r.match ? r.match.plan.mode : ''
    })),
    /** For the admin panel */
    detail: () => [...rooms.values()].map((r) => ({
      code: r.code, name: r.name, mode: r.mode, maxPlayers: r.maxPlayers, hostId: r.hostId, createdAt: r.createdAt,
      players: [...r.clients.values()].map(({ player: p }) => ({ id: p.id, name: p.name, muted: !!p.muted }))
    })),
    command(cmd) {
      const room = cmd.room ? rooms.get(String(cmd.room).toUpperCase()) : null;
      const drop = (c, reason) => { tell(c, { type: 'kicked', reason }); c.ws.close(4001, 'removed by admin'); };
      if (cmd.room && !room) return { status: 404, body: { ok: false, error: 'Room not found.' } };
      if (cmd.type === 'announce') {
        const text = String(cmd.text || '').trim().slice(0, 200);
        const targets = room ? [room] : [...rooms.values()];
        for (const r of targets) broadcast(r, { type: 'announcement', text });
        return { status: 200, body: { ok: true, reached: targets.reduce((n, r) => n + r.clients.size, 0) } };
      }
      if (cmd.type === 'close_room' && room) {
        for (const c of [...room.clients.values()]) drop(c, 'This room was closed by an administrator.');
        return { status: 200, body: { ok: true } };
      }
      if (cmd.type === 'kick' && room) {
        const c = room.clients.get(String(cmd.playerId || ''));
        if (!c) return { status: 404, body: { ok: false, error: 'Player not found.' } };
        drop(c, 'Removed by an administrator.');
        return { status: 200, body: { ok: true } };
      }
      return { status: 400, body: { ok: false, error: 'Unknown command.' } };
    }
  };
}
