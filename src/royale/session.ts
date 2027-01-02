import { wsUrl } from '../net/server';
import { Field, Match, readField } from '../../shared/royale.mjs';

export interface Gun { k: string; mag: number; scope: number }
export interface Loot { id: number; k: string; x: number; z: number; n: number }
export interface Fighter { id: string; name: string; team: number; bot: boolean }
/** One reported position of another fighter, with the time it was true */
export interface Sample { T: number; x: number; y: number; z: number; yaw: number; pitch: number; stance: number; st: number; gun: string; v: number; flags: number; gear: number }
export interface Feed { id: number; text: string; mine: boolean; at: number }
export type Phase = 'lobby' | 'waiting' | 'loading' | 'playing' | 'ended';
type Msg = Record<string, any>;

const blank = () => ({
  me: '', team: 0, size: 'squad', level: 'normal',
  st: 'plane', hp: 100, down: 0, boost: 0, reloading: 0, act: null as [string, number, number] | null, help: null as string | null, kills: 0,
  guns: [null, null, null] as (Gun | null)[], slot: 2, pack: {} as Record<string, number>, vest: 0, vestHp: 0, helm: 0, helmHp: 0, bag: 0, tags: [] as string[], load: 0, cap: 90,
  /** Where the server last put this player: used when it moves them, and for the plane */
  x: 0, y: 0, z: 0, T: 0, moved: 0,
  names: new Map<string, Fighter>(), others: new Map<string, Sample[]>(), loot: new Map<number, Loot>(), crates: new Map<number, { id: number; x: number; z: number; name: string; team: number; of: string; taken: boolean }>(),
  drops: [] as [number, number, number, number][], towers: [] as [number, number][],
  plane: { x0: 0, z0: 0, dx: 1, dz: 0, v: 42, y: 260, len: 1 }, planeAt: [0, 0] as [number, number], R: 1470,
  zone: [0, 0, 1470, 0, 0, 1470, 0, 0, 0] as number[], alive: 40, mates: [] as [string, number, string, number, number][],
  feed: [] as Feed[], note: '', noteAt: -9, hitAt: -9, hitHead: false, hitKill: false, ouchAt: -9, ouch: { x: 0, z: 0, n: 0 },
  killer: null as { id: string; name: string; how: string } | null, diedAt: 0, end: null as { place: number; kills: number; damage: number; time: number; teams: number } | null, winners: [] as string[],
  watching: '', lootVersion: 0
});
export const game = { phase: 'lobby' as Phase, online: false, queue: null as { n: number; left: number; names: string[] } | null, error: '', field: null as Field | null, ping: -1, /** When the match server last said anything */ heard: 0, ...blank() };
/** Things that happened, for the scene to act out: shots, deaths, blasts */
export const happenings: Msg[] = [];

const subs = new Set<() => void>();
let version = 0;
export const watch = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const versionOf = () => version;
const tell = () => { version++; subs.forEach((f) => f()); };
// The screen is refreshed ten times a second, which is plenty for numbers and much cheaper than every frame
let beat = 0;
const keepTelling = () => { window.clearInterval(beat); beat = window.setInterval(tell, 100); };

let ws: WebSocket | null = null;
let local: { match: Match; me: ReturnType<Match['add']>; timer: number } | null = null;
let feedId = 0;
const now = () => performance.now() / 1000;
const nameOf = (id: string) => (id === game.me ? 'You' : game.names.get(id)?.name ?? '?');
const youOr = (id: string) => (id === game.me ? 'you' : nameOf(id));
const HOW: Record<string, string> = { zone: 'the zone', nade: 'a grenade', bleed: 'bleeding out', left: 'left the match' };
export const friendly = (id: string) => game.names.get(id)?.team === game.team;
export function note(text: string) { game.note = text; game.noteAt = now(); }

function take(m: Msg) {
  switch (m.t) {
    case 'queue': game.queue = { n: m.n, left: m.left, names: m.names }; break;
    case 'start':
      Object.assign(game, blank(), { me: m.you, team: m.team, size: m.size, level: m.level, plane: m.plane, R: m.R, towers: m.towers, phase: 'loading', queue: null });
      for (const [id, name, team, bot] of m.names) game.names.set(id, { id, name, team, bot: !!bot });
      for (const l of m.loot) game.loot.set(l.id, l);
      game.planeAt = [m.plane.x0, m.plane.z0];
      happenings.length = 0;
      break;
    case 's': {
      Object.assign(game, { T: m.T, hp: m.hp, down: m.down, boost: m.boost, reloading: m.rl, act: m.act, kills: m.kills, zone: m.zone, alive: m.alive, mates: m.mates, drops: m.drops, planeAt: m.plane, help: m.help, x: m.x, y: m.y, z: m.z });
      if (m.st !== game.st) { const was = game.st; game.st = m.st; if (m.st === 'fall') { game.moved++; game.killer = null; game.diedAt = 0; } if (was === 'down' && m.st === 'alive') note('You are back on your feet'); }
      const seen = new Set<string>();
      for (const [id, x, y, z, yaw, pitch, stance, st, gun, v, flags, gear] of m.p) {
        seen.add(id);
        const q = game.others.get(id) ?? [];
        q.push({ T: m.T, x, y, z, yaw, pitch, stance, st, gun, v, flags, gear });
        while (q.length > 12) q.shift();
        game.others.set(id, q);
      }
      for (const [id, q] of game.others) if (!seen.has(id) && m.T - q[q.length - 1].T > 0.5) game.others.delete(id);
      break;
    }
    case 'inv': Object.assign(game, { guns: m.guns, slot: m.slot, pack: m.pack, vest: m.vest, vestHp: m.vestHp, helm: m.helm, helmHp: m.helmHp, bag: m.bag, tags: m.tags, load: m.load, cap: m.cap }); break;
    case 'loot': for (const l of m.add ?? []) game.loot.set(l.id, l); for (const id of m.del ?? []) game.loot.delete(id); game.lootVersion++; break;
    case 'crate': game.crates.set(m.id, m as never); break;
    case 'tag': { const c = game.crates.get(m.crate); if (c) c.taken = true; if (friendly(m.by)) note(`${nameOf(m.by)} picked up the tag of ${nameOf(m.of)}. Take it to a recall tower.`); break; }
    case 'back': Object.assign(game, { x: m.x, y: m.y, z: m.z }); game.moved++; break;
    case 'note': if (game.phase === 'playing') note(m.text); else { game.error = m.text; game.phase = 'lobby'; } break;
    case 'hit': game.hitAt = now(); game.hitHead = m.zone === 'head'; game.hitKill = false; happenings.push(m); break;
    case 'ouch': game.ouchAt = now(); game.ouch = { x: m.x, z: m.z, n: m.n }; happenings.push(m); break;
    case 'down': case 'kill': {
      const mine = friendly(m.id) || (m.by && friendly(m.by));
      const how = HOW[m.how] ?? m.how?.toUpperCase();
      const text = m.t === 'down' ? `${m.by ? nameOf(m.by) : 'The zone'} knocked down ${youOr(m.id)}` : m.how === 'left' ? `${nameOf(m.id)} left the match` : m.by ? `${nameOf(m.by)} killed ${youOr(m.id)} · ${how}` : `${nameOf(m.id)} ${m.id === game.me ? 'were' : 'was'} killed by ${how}`;
      game.feed = [{ id: ++feedId, text, mine: !!mine, at: now() }, ...game.feed].slice(0, 6);
      if (m.by === game.me) { game.hitAt = now(); game.hitKill = true; note(m.t === 'down' ? `You knocked down ${nameOf(m.id)}` : `You killed ${nameOf(m.id)}`); }
      if (m.t === 'kill' && m.id === game.me) { game.killer = { id: m.by ?? '', name: m.by ? nameOf(m.by) : '', how }; game.diedAt = now(); }
      happenings.push(m);
      break;
    }
    case 'recall': if (friendly(m.id)) note(`${nameOf(m.id)} ${m.id === game.me ? 'are' : 'is'} back in the match`); happenings.push(m); break;
    case 'up': if (friendly(m.id)) note(`${nameOf(m.by)} revived ${youOr(m.id)}`); break;
    case 'zone': note(m.moving ? 'The safe zone is shrinking' : 'A new safe zone is marked on the map'); break;
    case 'airdrop': note('An airdrop is coming down. Look for the red smoke.'); break;
    case 'end': game.end = m as never; break;
    case 'over': game.winners = m.names; break;
    case 'shot': case 'nade': case 'boom': case 'out': happenings.push(m); break;
    case 'pong': game.ping = Math.round(performance.now() - m.n); break;
  }
  if (happenings.length > 400) happenings.splice(0, 200);
}

export function say(m: Msg) {
  if (local) local.match.input(local.me, m);
  else if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

async function field() {
  if (!game.field) {
    const r = await fetch('/maps/royale/bhaktapur.json');
    if (!r.ok) throw new Error('The battlefield could not be loaded');
    game.field = readField(await r.json());
  }
  return game.field;
}
function stop() {
  if (local) { window.clearInterval(local.timer); local = null; }
  if (ws) { ws.onclose = null; try { ws.send(JSON.stringify({ t: 'leave' })); } catch { /* already closed */ } ws.close(); ws = null; }
}

export interface Options { name: string; size: string; level: string; online: boolean; party: string }
let last: Options | null = null;
export async function play(o: Options) {
  last = o;
  stop();
  Object.assign(game, blank(), { phase: 'waiting', online: o.online, error: '', queue: null, ping: -1, heard: 0 });
  keepTelling();
  tell();
  try {
    const f = await field();
    if (o.online) return online(o);
    const match = new Match({ field: f, size: o.size, level: o.level, total: 40 });
    const me = match.add(o.name || 'You', { id: 'me' });
    match.start();
    take(match.hello(me));
    take(match.pack(me));
    let t = performance.now();
    const step = () => {
      const n = performance.now(), dt = Math.min(0.25, (n - t) / 1000);
      t = n;
      // The clock waits until the city around the player stands
      if (game.phase === 'loading') return;
      match.tick(dt);
      const out = match.out;
      match.out = [];
      for (const m of Match.pick(out, me)) take(m);
      if (me.dirty) { me.dirty = false; take(match.pack(me)); }
      take(match.view(me));
    };
    local = { match, me, timer: window.setInterval(step, 50) };
  } catch (e) { game.error = (e as Error).message; game.phase = 'lobby'; tell(); }
}
function online(o: Options) {
  const s = new WebSocket(wsUrl(`/royale?q=${o.size}:${o.level}`));
  ws = s;
  const fail = window.setTimeout(() => s.close(), 6000);
  s.onopen = () => { window.clearTimeout(fail); s.send(JSON.stringify({ t: 'join', name: o.name, size: o.size, level: o.level, party: o.party })); };
  s.onmessage = (e) => { game.heard = performance.now(); try { take(JSON.parse(String(e.data))); } catch { /* not for us */ } };
  const ping = window.setInterval(() => { if (s.readyState === WebSocket.OPEN) s.send(JSON.stringify({ t: 'ping', n: performance.now() })); }, 3000);
  s.onclose = () => {
    window.clearTimeout(fail);
    window.clearInterval(ping);
    if (ws !== s) return;
    ws = null;
    if (game.phase === 'waiting') { game.error = 'The match server cannot be reached. You can still play offline.'; game.phase = 'lobby'; } else if (!game.end) { game.error = 'The connection to the match was lost.'; game.phase = 'lobby'; }
    tell();
  };
}
export const again = () => { if (last) play(last); };
export function begin() { if (game.phase === 'loading') { game.phase = 'playing'; tell(); } }
export function toLobby() { stop(); window.clearInterval(beat); Object.assign(game, blank(), { phase: 'lobby', queue: null, error: '' }); tell(); }

if (import.meta.env.VITE_TEST) Object.assign(window, { __royale: game, __local: () => local });
