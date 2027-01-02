export interface RemotePlayer {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  mounted: boolean;
  muted?: boolean;
  lastMsg?: string;
  lastMsgTs?: number;
  /** What they are doing: 'lobby', 'match', or the city they are in. People in another place are not drawn here. */
  place?: string;
  team?: 'alpha' | 'bravo';
  ready?: boolean;
  playing?: boolean;
  /** In a match: aim above the horizon, pose bits (1 crouching, 2 lying, 4 aiming, 8 reloading, 16 bots do not see them), weapon, health */
  arena?: [number, number, number, number];
  /** Where they are drawn at the moment, which is what a shot has to hit */
  shown?: { x: number; y: number; z: number };
  /** In a match, in performance.now() seconds: lying on the ground until, and last heard shooting */
  downUntil?: number;
  shotAt?: number;
  /** Recent reported positions, for drawing them at an even pace */
  track?: Spot[];
}

export interface Plan { mode: 'tdm' | 'arcade' | 'classic'; map: string; size: 'solo' | 'duo' | 'squad'; level: string; bots: boolean }
/** id, name (empty for bots), team, kills, deaths, headshots, damage */
export type ScoreLine = [string, string, 'alpha' | 'bravo', number, number, number, number];
export interface MatchState extends Plan { id: string; target: number; left: number; alpha: number; bravo: number; runner: string; people: [string, 'alpha' | 'bravo'][]; rows: ScoreLine[] }

export interface RoomInfo {
  code: string;
  name: string;
  mode: string;
  city?: string;
  /** Listed for everyone; otherwise only people with the code or link get in */
  open?: boolean;
  plan?: Plan;
  match?: MatchState | null;
  starting?: { plan: Plan; ms: number } | null;
  maxPlayers: number;
  hostId: string;
  count: number;
  players: RemotePlayer[];
}

import { sharedAudio } from '../audio/sleep';
import { wsUrl } from './server';
import { heldUpSince, renderStats } from '../scene/RenderPipeline';
import { Pulse, setLink } from './link';
import { addSpot, Spot } from './track';

export interface RoomListItem {
  code: string;
  name: string;
  mode: string;
  count: number;
  maxPlayers: number;
  full?: boolean;
  city?: string;
  host?: string;
  people?: string[];
  playing?: string;
  open?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  name: string;
  text: string;
  dist: number;
  clarity: number;
  ts: number;
  /** Said to the whole room, not just to whoever stands near */
  room?: boolean;
}

export const VOICE_RANGE = 45;

let sharedChimeCtx: AudioContext | null = null;
let audioUnlocked = false;
if (typeof window !== 'undefined') {
  const unlock = () => {
    audioUnlocked = true;
    if (sharedChimeCtx && sharedChimeCtx.state === 'suspended') {
      sharedChimeCtx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { once: true, passive: true });
  window.addEventListener('keydown', unlock, { once: true, passive: true });
}

export function playProximityChime(
  senderX: number,
  senderZ: number,
  listenerX: number,
  listenerZ: number,
  listenerYaw: number,
  soundEnabled: boolean
) {
  if (!soundEnabled || !audioUnlocked) return;
  const dist = Math.hypot(senderX - listenerX, senderZ - listenerZ);
  if (dist > VOICE_RANGE) return;
  const gainLevel = dist <= 10 ? 1.0 : Math.max(0.05, 1 - (dist - 10) / (VOICE_RANGE - 10));

  const dx = senderX - listenerX;
  const dz = senderZ - listenerZ;
  const rightX = Math.cos(listenerYaw);
  const rightZ = -Math.sin(listenerYaw);
  const pan = dist > 0.5 ? Math.max(-1, Math.min(1, (dx * rightX + dz * rightZ) / dist)) : 0;

  try {
    const ctx = (sharedChimeCtx = sharedAudio());
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + (1 - gainLevel) * -140, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(760, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.09 * gainLevel, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    panner.pan.value = pan;

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Ignore blocked autoplay
  }
}

export interface JoinOptions {
  action: 'create' | 'join';
  name: string;
  color: string;
  code?: string;
  roomName?: string;
  mode?: string;
  city?: string;
  team?: 'solo' | 'alpha' | 'bravo';
  maxPlayers?: number;
  open?: boolean;
  /** Go where the room is playing, rather than to `mode` and `city` */
  follow?: boolean;
}

/** Tells two visits of the same browser tab apart from two people, so a reload keeps its score in a match */
const tabKey = (() => {
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  try { let k = sessionStorage.getItem('empire.tab'); if (!k) sessionStorage.setItem('empire.tab', (k = fresh())); return k; } catch { return fresh(); }
})();
type Msg = Record<string, any>;

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  public myId: string | null = null;
  private players = new Map<string, RemotePlayer>();
  private lastSend = 0;
  private pingTimer: number | null = null;
  private retryTimer = 0;
  private retries = 0;
  /** The room to return to if the connection drops */
  private seat: { code: string; opts: JoinOptions } | null = null;
  private lastMove = '';
  private pulse = new Pulse();
  private lastOpts: JoinOptions | null = null;
  private beatAt = 0;

  /** Joining was refused: full, closed or a wrong code */
  public onRefused: ((message: string) => void) | null = null;
  /** In a room, the first time and after every reconnect */
  public onSeated: ((room: RoomInfo, first: boolean) => void) | null = null;
  /** Everything about squads and matches */
  public onSquad: ((msg: Msg) => void) | null = null;
  public onAnnouncement: ((text: string) => void) | null = null;
  public onVoice: ((msg: { id: string; name: string; audio: string; x: number; z: number }) => void) | null = null;
  public onAction: ((msg: { id: string; name: string; kind: 'punch' | 'kick'; x: number; z: number }) => void) | null = null;

  constructor(
    private onPlayersChange: (players: Map<string, RemotePlayer>) => void,
    private onRoomChange: (room: RoomInfo | null, myId: string | null) => void,
    private onChat: (msg: { id: string; name: string; text: string; x: number; z: number; ts: number; room?: 1 }) => void,
    private onStatus: (connected: boolean) => void,
    private onError: (message: string) => void,
    private onKicked: (reason: string) => void
  ) {
    window.addEventListener('online', this.retryNow);
    document.addEventListener('visibilitychange', this.wake);
  }

  private wake = () => { this.pulse.wake(); this.beatAt = performance.now(); if (this.seat) this.say({ type: 'away', on: document.hidden }); };

  say(msg: Msg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg)); }

  /** Connect again at once: to the same room if there was one */
  retryNow = () => {
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    window.clearTimeout(this.retryTimer);
    if (this.seat) this.connectAndEnter({ ...this.seat.opts, action: 'join', code: this.seat.code });
    else if (this.lastOpts) this.connectAndEnter(this.lastOpts);
  };

  /** Once a second: ask for an answer every other time, and give up on a line that has gone dead */
  private beat = () => {
    const now = performance.now();
    // Hidden tabs and sleeping computers stop the clock, which is not the server's fault
    if (document.hidden || now - this.beatAt > 4000) { this.wake(); if (document.hidden) return; }
    this.beatAt = now;
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    if (this.pulse.silence > 12000) { this.lost(this.ws); return; }
    if (++this.beats % 2) this.ws.send(JSON.stringify({ type: 'ping', t: now }));
    setLink({ health: this.pulse.judge(), ping: this.pulse.ping });
  };
  private beats = 0;

  /** The connection is gone, whether it said so or just fell silent */
  private lost(ws: WebSocket) {
    if (this.ws !== ws) return;
    this.ws = null;
    ws.close();
    if (this.pingTimer) { window.clearInterval(this.pingTimer); this.pingTimer = null; }
    renderStats.pingMs = -1;
    this.onStatus(false);
    const seat = this.seat;
    if (!seat) { setLink({ mode: 'solo', health: 'good', ping: -1 }); return; }
    // Nobody moves any more, so nobody is left standing in the street
    this.players.clear();
    this.onPlayersChange(new Map());
    // Everyone loses a restarting server at the same moment, so they must not all come back at the same moment
    const wait = Math.min(15000, 800 * 2 ** Math.min(6, this.retries++)) * (0.5 + Math.random());
    setLink({ mode: 'reconnecting', health: 'good', ping: -1, retryAt: performance.now() + wait });
    window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => { if (this.seat === seat) this.retryNow(); }, wait);
  }

  connectAndEnter(opts: JoinOptions) {
    const again = this.retries > 0;
    this.lastOpts = opts;
    // The server needs the room before the connection opens, to send it to the right process
    const room = opts.action === 'join' && opts.code ? `?room=${encodeURIComponent(opts.code.trim().toUpperCase())}` : '';
    const url = wsUrl('/ws' + room);
    let settled = false;
    const fallbackTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        this.ws?.close();
        if (again) return;
        this.onStatus(false);
        this.onError('Multiplayer server offline — entering Kathmandu in Solo Mode.');
      }
    }, 2800);

    try {
      this.ws = new WebSocket(url);
    } catch {
      clearTimeout(fallbackTimer);
      setLink({ mode: 'solo' });
      this.onStatus(false);
      this.onError('Multiplayer server offline — entering Kathmandu in Solo Mode.');
      return;
    }

    const ws = this.ws;
    this.ws.onopen = () => {
      settled = true;
      clearTimeout(fallbackTimer);
      this.onStatus(true);
      if (this.pingTimer) window.clearInterval(this.pingTimer);
      this.wake();
      this.beats = 0;
      setLink({ mode: 'online', health: 'good', ping: -1, reachable: true });
      this.beat();
      this.pingTimer = window.setInterval(this.beat, 1000);
      // A room that has emptied opens again when someone returns to it, so joining says what it should be, too
      const seat = { key: tabKey, name: opts.name, color: opts.color, team: opts.team, roomName: opts.roomName, mode: opts.mode, city: opts.city, maxPlayers: opts.maxPlayers, open: opts.open };
      if (opts.action === 'create') {
        this.ws?.send(
          JSON.stringify({
            type: 'create_room',
            v: 2,
            ...seat
          })
        );
      } else {
        this.ws?.send(
          JSON.stringify({
            type: 'join_room',
            v: 2,
            ...seat,
            code: opts.code
          })
        );
      }
    };

    this.ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.type === 'pong') {
        const t = Number(msg.t);
        if (t > 0) { this.pulse.trip(performance.now() - t, heldUpSince(t)); renderStats.pingMs = this.pulse.ping; }
        return;
      }
      if (msg.type === 'welcome') {
        this.myId = msg.id;
        const room = msg.room as RoomInfo, first = !this.seat;
        this.seat = { code: room.code, opts };
        this.retries = 0;
        this.players.clear();
        for (const p of room.players) {
          if (p.id !== this.myId) this.players.set(p.id, p);
        }
        this.onPlayersChange(new Map(this.players));
        this.onRoomChange(room, this.myId);
        // Update browser URL cleanly with shareable room code
        const u = new URL(window.location.href);
        u.searchParams.set('room', room.code);
        window.history.replaceState({}, '', u.toString());
        if (document.hidden) this.say({ type: 'away', on: true });
        this.onSeated?.(room, first);
      } else if (msg.type === 'room_update') {
        const room = msg.room as RoomInfo;
        for (const p of room.players) {
          const have = this.players.get(p.id);
          if (have) Object.assign(have, { name: p.name, team: p.team, ready: p.ready, place: p.place, playing: p.playing, muted: p.muted });
        }
        this.onPlayersChange(new Map(this.players));
        this.onRoomChange(room, this.myId);
      } else if (msg.type === 'player_join') {
        const p = msg.player as RemotePlayer;
        if (p.id !== this.myId) {
          this.players.set(p.id, p);
          this.onPlayersChange(new Map(this.players));
        }
      } else if (msg.type === 'moves') {
        // Where people are is read straight from these objects every frame; the page itself is only told about changes it shows
        let changed = false;
        for (const [id, x, y, z, yaw, speed, mounted, ...arena] of msg.p as [string, number, number, number, number, number, number, ...number[]][]) {
          const p = id === this.myId ? undefined : this.players.get(id);
          if (!p) continue;
          if (p.mounted !== !!mounted) changed = true;
          Object.assign(p, { x, y, z, yaw, speed, mounted: !!mounted, arena: arena.length === 4 ? arena : undefined });
          addSpot((p.track ??= []), { t: performance.now(), x, y, z, yaw });
        }
        if (changed) this.onPlayersChange(new Map(this.players));
      } else if (msg.type === 'player_move') {
        const p = msg.player as RemotePlayer;
        if (p.id !== this.myId) {
          const prev = this.players.get(p.id);
          this.players.set(p.id, { ...prev, ...p });
          this.onPlayersChange(new Map(this.players));
        }
      } else if (msg.type === 'player_leave') {
        this.players.delete(msg.id);
        this.onPlayersChange(new Map(this.players));
      } else if (msg.type === 'chat') {
        if (msg.id !== this.myId) {
          const p = this.players.get(msg.id);
          if (p) {
            Object.assign(p, { lastMsg: msg.text, lastMsgTs: msg.ts });
            this.onPlayersChange(new Map(this.players));
          }
        }
        this.onChat(msg);
      } else if (msg.type === 'voice') {
        this.onVoice?.(msg);
      } else if (msg.type === 'announcement') {
        this.onAnnouncement?.(String(msg.text || ''));
      } else if (msg.type === 'action') {
        this.onAction?.(msg);
      } else if (msg.type === 'error') {
        if (msg.join && this.onRefused) { this.lastOpts = this.seat = null; this.onRefused(String(msg.message)); }
        else this.onError(String(msg.message || 'Room error'));
      } else if (msg.type === 'kicked') {
        this.seat = null;
        this.onKicked(String(msg.reason || 'Removed from room'));
      } else this.onSquad?.(msg);
    };

    this.ws.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(fallbackTimer);
        if (again) return;
        this.onStatus(false);
        this.onError('Multiplayer server offline — entering Kathmandu in Solo Mode.');
      }
    };

    this.ws.onclose = () => {
      clearTimeout(fallbackTimer);
      this.lost(ws);
    };
  }

  sendMove(x: number, y: number, z: number, yaw: number, speed: number, mounted: boolean, a?: [number, number, number, number]) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - this.lastSend < 50) return; // 20 Hz ultra-smooth multiplayer sync
    // On a slow line old positions would queue up and arrive late; skipping them keeps the newest one fresh
    if (this.ws.bufferedAmount > 8192) return;
    const raw = JSON.stringify({ type: 'move', x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), yaw: +yaw.toFixed(3), speed: +speed.toFixed(1), mounted, a });
    // Standing still needs no messages
    if (raw === this.lastMove && now - this.lastSend < 2000) return;
    this.lastMove = raw;
    this.lastSend = now;
    this.ws.send(raw);
  }

  sendChat(text: string, room = false) {
    this.say({ type: 'chat', text, room });
  }

  sendVoice(audioDataUrl: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'voice', audio: audioDataUrl }));
  }

  sendAction(kind: 'punch' | 'kick') {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'action', kind }));
  }

  kickPlayer(targetId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'kick_player', targetId }));
    }
  }

  promoteHost(targetId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'promote_host', targetId }));
    }
  }

  toggleMute(targetId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'toggle_mute', targetId }));
    }
  }

  disconnect() {
    this.seat = null;
    this.lastOpts = null;
    window.removeEventListener('online', this.retryNow);
    document.removeEventListener('visibilitychange', this.wake);
    setLink({ mode: 'idle', health: 'good', ping: -1 });
    window.clearTimeout(this.retryTimer);
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    renderStats.pingMs = -1;
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
