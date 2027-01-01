import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml'
};

/** @type {Map<string, { code: string, name: string, mode: string, maxPlayers: number, hostId: string, createdAt: number, clients: Map<string, { ws: WebSocket, player: any }> }>} */
const rooms = new Map();
let nextId = 1;

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'KTM';
  for (let i = 0; i < 3; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function serializeRoom(room) {
  return {
    code: room.code,
    name: room.name,
    mode: room.mode,
    maxPlayers: room.maxPlayers,
    hostId: room.hostId,
    count: room.clients.size,
    players: Array.from(room.clients.values()).map((c) => c.player)
  };
}

function broadcastRoom(room, payload, excludeWs = null) {
  const raw = JSON.stringify(payload);
  for (const { ws } of room.clients.values()) {
    if (ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    }
  }
}

function syncRoomMeta(room) {
  broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
}

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/';
  const urlPath = rawUrl.split('?')[0];

  // Health check endpoint for verifying Node server on WHM/cPanel
  if (urlPath === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) }));
    return;
  }

  // Live public room directory API
  if (urlPath === '/api/rooms') {
    const list = Array.from(rooms.values()).map((r) => ({
      code: r.code,
      name: r.name,
      mode: r.mode,
      count: r.clients.size,
      maxPlayers: r.maxPlayers
    }));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ rooms: list }));
    return;
  }

  let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  const id = `p${nextId++}`;
  /** @type {any} */
  let currentRoom = null;
  let currentPlayer = {
    id,
    name: `Rider ${nextId - 1}`,
    color: '#7f1d1d',
    x: 0,
    y: 0.72,
    z: 8,
    yaw: 0,
    speed: 0,
    mounted: true,
    muted: false
  };

  function leaveCurrentRoom(reason = '') {
    if (!currentRoom) return;
    const room = currentRoom;
    room.clients.delete(id);
    currentRoom = null;

    if (reason) {
      try { ws.send(JSON.stringify({ type: 'kicked', reason })); } catch {}
    }

    if (room.clients.size === 0) {
      rooms.delete(room.code);
      return;
    }

    if (room.hostId === id) {
      room.hostId = room.clients.keys().next().value;
    }
    broadcastRoom(room, { type: 'player_leave', id });
    syncRoomMeta(room);
  }

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }

    if (msg.type === 'create_room' || msg.type === 'join_room') {
      leaveCurrentRoom();
      currentPlayer.name = String(msg.name || currentPlayer.name).slice(0, 18).trim() || currentPlayer.name;
      currentPlayer.color = String(msg.color || currentPlayer.color);
      currentPlayer.muted = false;

      let room = null;
      if (msg.type === 'create_room') {
        const code = makeRoomCode();
        room = {
          code,
          name: String(msg.roomName || `${currentPlayer.name}'s Kathmandu Room`).slice(0, 32).trim(),
          mode: String(msg.mode || 'Free Ride'),
          maxPlayers: Math.min(24, Math.max(2, Number(msg.maxPlayers) || 12)),
          hostId: id,
          createdAt: Date.now(),
          clients: new Map()
        };
        rooms.set(code, room);
      } else {
        const reqCode = String(msg.code || '').trim().toUpperCase();
        room = rooms.get(reqCode);
        if (!room) {
          // Auto-create room if joining a custom shared code that isn't active yet
          if (/^[A-Z0-9]{4,8}$/.test(reqCode)) {
            room = {
              code: reqCode,
              name: `Room ${reqCode}`,
              mode: 'Free Ride',
              maxPlayers: 12,
              hostId: id,
              createdAt: Date.now(),
              clients: new Map()
            };
            rooms.set(reqCode, room);
          } else {
            ws.send(JSON.stringify({ type: 'error', message: 'Invalid room code. Try creating a new room.' }));
            return;
          }
        }
        if (room.clients.size >= room.maxPlayers) {
          ws.send(JSON.stringify({ type: 'error', message: `Room ${room.code} is full (${room.maxPlayers}/${room.maxPlayers}).` }));
          return;
        }
      }

      currentRoom = room;
      room.clients.set(id, { ws, player: currentPlayer });
      ws.send(JSON.stringify({ type: 'welcome', id, room: serializeRoom(room) }));
      broadcastRoom(room, { type: 'player_join', player: currentPlayer }, ws);
      syncRoomMeta(room);
    } else if (msg.type === 'move' && currentRoom) {
      currentPlayer.x = Number(msg.x) || 0;
      currentPlayer.y = Number(msg.y) || 0.72;
      currentPlayer.z = Number(msg.z) || 0;
      currentPlayer.yaw = Number(msg.yaw) || 0;
      currentPlayer.speed = Number(msg.speed) || 0;
      currentPlayer.mounted = Boolean(msg.mounted);
      broadcastRoom(currentRoom, { type: 'player_move', player: currentPlayer }, ws);
    } else if (msg.type === 'chat' && currentRoom) {
      if (currentPlayer.muted) {
        ws.send(JSON.stringify({ type: 'error', message: 'You are muted by the room host.' }));
        return;
      }
      const text = String(msg.text || '').trim().slice(0, 140);
      if (!text) return;
      broadcastRoom(currentRoom, {
        type: 'chat',
        id,
        name: currentPlayer.name,
        text,
        x: currentPlayer.x,
        z: currentPlayer.z,
        ts: Date.now()
      });
    } else if (msg.type === 'voice' && currentRoom) {
      if (currentPlayer.muted) return;
      const audio = String(msg.audio || '');
      if (!audio || audio.length > 380000) return;
      broadcastRoom(currentRoom, {
        type: 'voice',
        id,
        name: currentPlayer.name,
        audio,
        x: currentPlayer.x,
        z: currentPlayer.z,
        ts: Date.now()
      }, ws);
    } else if (msg.type === 'action' && currentRoom) {
      broadcastRoom(currentRoom, {
        type: 'action',
        id,
        name: currentPlayer.name,
        kind: msg.kind === 'kick' ? 'kick' : 'punch',
        x: currentPlayer.x,
        z: currentPlayer.z,
        ts: Date.now()
      }, ws);
    } else if (msg.type === 'kick_player' && currentRoom && currentRoom.hostId === id) {
      const targetId = String(msg.targetId || '');
      const entry = currentRoom.clients.get(targetId);
      if (entry && targetId !== id) {
        entry.ws.send(JSON.stringify({ type: 'kicked', reason: 'Removed by the room host.' }));
        currentRoom.clients.delete(targetId);
        broadcastRoom(currentRoom, { type: 'player_leave', id: targetId });
        syncRoomMeta(currentRoom);
      }
    } else if (msg.type === 'promote_host' && currentRoom && currentRoom.hostId === id) {
      const targetId = String(msg.targetId || '');
      if (currentRoom.clients.has(targetId)) {
        currentRoom.hostId = targetId;
        syncRoomMeta(currentRoom);
      }
    } else if (msg.type === 'toggle_mute' && currentRoom && currentRoom.hostId === id) {
      const targetId = String(msg.targetId || '');
      const entry = currentRoom.clients.get(targetId);
      if (entry) {
        entry.player.muted = !entry.player.muted;
        syncRoomMeta(currentRoom);
      }
    } else if (msg.type === 'leave_room') {
      leaveCurrentRoom();
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom();
  });
});

server.listen(PORT, () => {
  console.log(`Empire Rule Multiplayer Server (by madhukargumanju) running on port ${PORT}`);
});
