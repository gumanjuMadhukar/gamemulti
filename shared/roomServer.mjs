import { randomInt } from 'node:crypto';

export const MAX_ROOM_PLAYERS = 50;
/** Positions leave the server in one message per room, this often. Cost grows with players, not players squared. */
const TICK_MS = 50;
const HEARTBEAT_MS = 30000;
/** A connection this far behind gets no more positions until it catches up, and is dropped if it never does */
const SLOW_BYTES = 128 * 1024;
const DEAD_BYTES = 4 * 1024 * 1024;
/** The game ignores voice and chat from further than 45 m away, so the server does not send it */
const HEARING = 60;
const MSGS_PER_SEC = 60;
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
      if (near && Math.hypot(c.player.x - near.x, c.player.z - near.z) > HEARING) continue;
      post(c, raw);
    }
  }
  const serialize = (room) => ({
    code: room.code, name: room.name, mode: room.mode, maxPlayers: room.maxPlayers, hostId: room.hostId,
    count: room.clients.size, players: [...room.clients.values()].map((c) => c.player)
  });
  const syncMeta = (room) => broadcast(room, { type: 'room_update', room: serialize(room) });

  function open(code, name, mode, maxPlayers, hostId) {
    const room = { code, name, mode, maxPlayers, hostId, createdAt: Date.now(), clients: new Map(), moved: new Set() };
    rooms.set(code, room);
    return room;
  }

  function leave(c) {
    const room = c.room;
    if (!room) return;
    c.room = null;
    room.clients.delete(c.id);
    room.moved.delete(c);
    if (!room.clients.size) { rooms.delete(room.code); return; }
    if (room.hostId === c.id) room.hostId = room.clients.keys().next().value;
    broadcast(room, { type: 'player_leave', id: c.id });
    syncMeta(room);
  }

  function enter(c, msg) {
    leave(c);
    const p = c.player;
    p.name = clean(msg.name, 18) || p.name;
    if (/^#[0-9a-f]{3,8}$/i.test(msg.color)) p.color = msg.color;
    p.muted = false;
    c.batched = msg.v >= 2;
    let room;
    if (msg.type === 'create_room') {
      if (rooms.size >= MAX_ROOMS) return tell(c, { type: 'error', message: 'The server is full. Try again in a few minutes.' });
      const size = Math.min(24, Math.max(2, Math.floor(Number(msg.maxPlayers)) || 12));
      room = open(makeRoomCode((code) => rooms.has(code), shard, shards), clean(msg.roomName, 32) || `${p.name}'s Kathmandu Room`, clean(msg.mode, 24) || 'Free Ride', size, c.id);
    } else {
      const code = String(msg.code || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{4,8}$/.test(code)) return tell(c, { type: 'error', message: 'Invalid room code. Try creating a new room.' });
      // Only a page from before the server was split into workers can end up here
      if (shardOf(code, shards) !== shard) return tell(c, { type: 'error', message: 'Please reload the game, then join this room again.' });
      room = rooms.get(code);
      // A shared code whose room has emptied opens again
      if (!room) {
        if (rooms.size >= MAX_ROOMS) return tell(c, { type: 'error', message: 'The server is full. Try again in a few minutes.' });
        room = open(code, `Room ${code}`, 'Free Ride', 12, c.id);
      }
      if (room.clients.size >= room.maxPlayers) return tell(c, { type: 'error', message: `Room ${room.code} is full (${room.maxPlayers}/${room.maxPlayers}).` });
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
    const here = { id: c.id, name: p.name, x: p.x, z: p.z, ts: Date.now() };
    const host = room.hostId === c.id;
    const target = host ? room.clients.get(String(msg.targetId || '')) : null;
    switch (msg.type) {
      case 'move':
        p.x = num(msg.x, 2); p.y = num(msg.y, 2, 0.72); p.z = num(msg.z, 2);
        p.yaw = num(msg.yaw, 3); p.speed = num(msg.speed, 1); p.mounted = Boolean(msg.mounted);
        room.moved.add(c);
        break;
      case 'chat': {
        if (p.muted) return tell(c, { type: 'error', message: 'You are muted by the room host.' });
        const text = String(msg.text || '').trim().slice(0, 140);
        if (text) broadcast(room, { type: 'chat', ...here, text }, null, p);
        break;
      }
      case 'voice':
        if (!p.muted && typeof msg.audio === 'string' && msg.audio.startsWith('data:audio/') && msg.audio.length <= 380000) broadcast(room, { type: 'voice', ...here, audio: msg.audio }, c, p);
        break;
      case 'action':
        broadcast(room, { type: 'action', ...here, kind: msg.kind === 'kick' ? 'kick' : 'punch' }, c, p);
        break;
      case 'kick_player':
        if (target && target !== c) { tell(target, { type: 'kicked', reason: 'Removed by the room host.' }); leave(target); }
        break;
      case 'promote_host':
        if (target) { room.hostId = target.id; syncMeta(room); }
        break;
      case 'toggle_mute':
        if (target) { target.player.muted = !target.player.muted; syncMeta(room); }
        break;
      case 'leave_room':
        leave(c);
        break;
    }
  }

  const tick = setInterval(() => {
    for (const room of rooms.values()) {
      if (!room.moved.size) continue;
      const movers = [...room.moved];
      room.moved.clear();
      const raw = JSON.stringify({ type: 'moves', p: movers.map(({ id, player: p }) => [id, p.x, p.y, p.z, p.yaw, p.speed, p.mounted ? 1 : 0]) });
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
    list: () => [...rooms.values()].map((r) => ({ code: r.code, name: r.name, mode: r.mode, count: r.clients.size, maxPlayers: r.maxPlayers, full: r.clients.size >= r.maxPlayers })),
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
