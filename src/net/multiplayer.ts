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
}

export interface RoomInfo {
  code: string;
  name: string;
  mode: string;
  maxPlayers: number;
  hostId: string;
  count: number;
  players: RemotePlayer[];
}

export interface RoomListItem {
  code: string;
  name: string;
  mode: string;
  count: number;
  maxPlayers: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  name: string;
  text: string;
  dist: number;
  clarity: number;
  ts: number;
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
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!sharedChimeCtx) sharedChimeCtx = new AC();
    const ctx = sharedChimeCtx;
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
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  public myId: string | null = null;
  private players = new Map<string, RemotePlayer>();
  private lastSend = 0;

  public onVoice: ((msg: { id: string; name: string; audio: string; x: number; z: number }) => void) | null = null;
  public onAction: ((msg: { id: string; name: string; kind: 'punch' | 'kick'; x: number; z: number }) => void) | null = null;

  constructor(
    private onPlayersChange: (players: Map<string, RemotePlayer>) => void,
    private onRoomChange: (room: RoomInfo | null, myId: string | null) => void,
    private onChat: (msg: { id: string; name: string; text: string; x: number; z: number; ts: number }) => void,
    private onStatus: (connected: boolean) => void,
    private onError: (message: string) => void,
    private onKicked: (reason: string) => void
  ) {}

  connectAndEnter(opts: JoinOptions) {
    const customWs = (import.meta as unknown as { env?: { VITE_WS_URL?: string } }).env?.VITE_WS_URL;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = customWs ? `${customWs.replace(/\/$/, '')}/ws` : `${proto}//${window.location.host}/ws`;
    let settled = false;
    const fallbackTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        this.ws?.close();
        this.onStatus(false);
        this.onError('Multiplayer server offline — entering Kathmandu in Solo Mode.');
      }
    }, 2800);

    try {
      this.ws = new WebSocket(url);
    } catch {
      clearTimeout(fallbackTimer);
      this.onStatus(false);
      this.onError('Multiplayer server offline — entering Kathmandu in Solo Mode.');
      return;
    }

    this.ws.onopen = () => {
      settled = true;
      clearTimeout(fallbackTimer);
      this.onStatus(true);
      if (opts.action === 'create') {
        this.ws?.send(
          JSON.stringify({
            type: 'create_room',
            name: opts.name,
            color: opts.color,
            roomName: opts.roomName,
            mode: opts.mode,
            maxPlayers: opts.maxPlayers
          })
        );
      } else {
        this.ws?.send(
          JSON.stringify({
            type: 'join_room',
            name: opts.name,
            color: opts.color,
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
      if (msg.type === 'welcome') {
        this.myId = msg.id;
        const room = msg.room as RoomInfo;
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
      } else if (msg.type === 'room_update') {
        const room = msg.room as RoomInfo;
        this.onRoomChange(room, this.myId);
      } else if (msg.type === 'player_join') {
        const p = msg.player as RemotePlayer;
        if (p.id !== this.myId) {
          this.players.set(p.id, p);
          this.onPlayersChange(new Map(this.players));
        }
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
            this.players.set(msg.id, { ...p, lastMsg: msg.text, lastMsgTs: msg.ts });
            this.onPlayersChange(new Map(this.players));
          }
        }
        this.onChat(msg);
      } else if (msg.type === 'voice') {
        this.onVoice?.(msg);
      } else if (msg.type === 'action') {
        this.onAction?.(msg);
      } else if (msg.type === 'error') {
        this.onError(String(msg.message || 'Room error'));
      } else if (msg.type === 'kicked') {
        this.onKicked(String(msg.reason || 'Removed from room'));
      }
    };

    this.ws.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(fallbackTimer);
        this.onStatus(false);
        this.onError('Multiplayer server offline — entering Kathmandu in Solo Mode.');
      }
    };

    this.ws.onclose = () => {
      clearTimeout(fallbackTimer);
      this.onStatus(false);
    };
  }

  sendMove(x: number, y: number, z: number, yaw: number, speed: number, mounted: boolean) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - this.lastSend < 50) return; // 20 Hz ultra-smooth multiplayer sync
    this.lastSend = now;
    this.ws.send(JSON.stringify({ type: 'move', x, y, z, yaw, speed, mounted }));
  }

  sendChat(text: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'chat', text }));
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
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
    this.ws?.close();
    this.ws = null;
  }
}
