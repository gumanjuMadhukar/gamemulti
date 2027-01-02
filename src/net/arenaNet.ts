import type { MatchState, MultiplayerClient, RemotePlayer, ScoreLine } from './multiplayer';

/**
 * The line between an Arena match on this screen and the same match on everyone else's. While `on` is false the
 * Arena plays by itself, against bots only, exactly as it does without a connection.
 */
export const arenaNet = {
  on: false,
  over: false,
  id: '',
  me: '',
  /** Whether this computer moves the bots for everyone */
  runner: false,
  team: 'alpha' as 'alpha' | 'bravo',
  slot: 0,
  alpha: 0,
  bravo: 0,
  target: 40,
  endsAt: 0,
  rows: [] as ScoreLine[],
  /** The others in the match, by id */
  people: new Map<string, RemotePlayer>(),
  /** Messages for the scene, which acts on them in its next frame */
  inbox: [] as Record<string, any>[],
  /** Who hit this player last, and with what */
  lastHurt: { by: '', zone: 'chest', w: '' },
  client: null as MultiplayerClient | null
};
const KEEP = 300;

export const sayArena = (msg: Record<string, unknown>) => { if (arenaNet.on && !arenaNet.over) arenaNet.client?.say(msg); };

export function takeMatch(m: MatchState, me: string, client: MultiplayerClient) {
  Object.assign(arenaNet, { on: true, over: false, id: m.id, me, client, runner: m.runner === me, alpha: m.alpha, bravo: m.bravo, target: m.target, endsAt: performance.now() + m.left * 1000, rows: m.rows, inbox: [] });
}
export function dropMatch() {
  Object.assign(arenaNet, { on: false, over: false, runner: false, inbox: [], rows: [] });
  arenaNet.people.clear();
}
/** True when the message was about the match */
export function hearArena(msg: Record<string, any>) {
  if (!arenaNet.on) return false;
  if (msg.type === 'runner') { arenaNet.runner = msg.id === arenaNet.me; return true; }
  if (msg.type === 'kill' || msg.type === 'over') { arenaNet.alpha = msg.alpha; arenaNet.bravo = msg.bravo; arenaNet.rows = msg.rows; }
  if (['shot', 'nade', 'bots', 'bot_hit', 'hurt', 'kill', 'over'].includes(msg.type)) {
    arenaNet.inbox.push(msg);
    // A page in the background draws no frames, and does not need the shots it missed
    if (arenaNet.inbox.length > KEEP) arenaNet.inbox = arenaNet.inbox.filter((m) => m.type === 'over' || m.type === 'hurt' || m.type === 'kill').slice(-KEEP / 2);
    return true;
  }
  return false;
}
if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __net: arenaNet });
