import { voiceChatEngine } from '../audio/voiceChatEngine';
import type { Product, Shop } from '../data/shops';
import { ABOUT, BYE, HELLO, NAMES, Say, Topic, TOPICS } from '../data/townTalk';
import { act, playerAct } from './playerAct';
import { ride } from './rideState';

/** Somebody the player can talk to. The squares add their people while they are on screen. */
export interface Townsperson { name: string; x: number; z: number; place: string }
export const townspeople = new Set<Townsperson>();
export const nearPerson = (x: number, z: number) => {
  let best: Townsperson | null = null, d = 2.1;
  for (const p of townspeople) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; best = p; } }
  return best;
};

export interface Seat { x: number; z: number; yaw: number; guest: string; /** Middle of the table */ tx: number; tz: number }
/** Places at the two tables beside an eatery: you sit on the near side, somebody is already on the far side */
export function seatsOf(s: Shop): Seat[] {
  const c = Math.cos(s.rot), q = Math.sin(s.rot);
  const at = (x: number, z: number) => ({ x: s.x + x * c + z * q, z: s.z - x * q + z * c });
  return [-1, 1].map((side, i) => {
    const seat = at(side * TABLE.x, TABLE.z + TABLE.seat), t = at(side * TABLE.x, TABLE.z);
    return { x: seat.x, z: seat.z, yaw: s.rot, guest: i ? 'Nabin Kaka' : 'Mina Phupu', tx: t.x, tz: t.z };
  });
}
/** In the eatery's own measure: how far to the side and in front its tables are, and the seats from their middle */
export const TABLE = { x: 3.9, z: 1, seat: 0.78 };

export const talk = {
  who: null as { name: string; place: string } | null,
  lines: [] as { mine: boolean; say: Say }[],
  busy: false,
  seat: null as Seat | null,
  /** On the table, and how much of it is left */
  meal: null as Product | null,
  left: 0
};
const listeners = new Set<() => void>();
let version = 0;
export const talkVersion = () => version;
export const onTalk = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const changed = () => { version++; listeners.forEach((f) => f()); };
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
let visit = 0;
const turns: Record<string, number> = {};
/** Goes through a list in order, starting at a place that depends on the person */
function pick<T>(key: string, list: T[]): T {
  if (turns[key] === undefined) { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; turns[key] = h; }
  return list[turns[key]++ % list.length];
}
function line(mine: boolean, say: Say) {
  talk.lines = [...talk.lines.slice(-5), { mine, say }];
  voiceChatEngine.converse(mine ? 'Bibek' : talk.who!.name, say.ne, say.en);
  changed();
}

export async function startTalk(p: Townsperson) {
  if (talk.who || playerAct.frozen) return;
  voiceChatEngine.warm('Bibek', p.name);
  const me = ++visit;
  const dx = p.x - ride.x, dz = p.z - ride.z, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d;
  Object.assign(talk, { who: p, lines: [], busy: true, seat: null, meal: null });
  playerAct.frozen = true;
  playerAct.walkTo = { x: p.x - fx * 1.25, z: p.z - fz * 1.25, yaw: Math.atan2(-fx, -fz) };
  playerAct.shot = { x: p.x - fx * 2.5 + fz * 0.95, y: 1.72, z: p.z - fz * 2.5 - fx * 0.95, lx: p.x, ly: 1.35, lz: p.z };
  if (document.pointerLockElement) document.exitPointerLock();
  changed();
  await sleep(700);
  if (me !== visit) return;
  line(false, pick(`hello-${p.name}`, HELLO));
  talk.busy = false;
  changed();
}

/** Take a place at a table, with a meal or just to chat */
export async function sitDown(shop: Shop, meal: Product | null) {
  const me = ++visit;
  const seat = seatsOf(shop).sort((a, b) => Math.hypot(a.x - ride.x, a.z - ride.z) - Math.hypot(b.x - ride.x, b.z - ride.z))[0];
  Object.assign(talk, { who: { name: seat.guest, place: shop.id }, lines: [], busy: true, seat, meal, left: 1 });
  playerAct.frozen = true;
  playerAct.walkTo = { x: seat.x, z: seat.z, yaw: seat.yaw };
  // From the open side of the table, so that both faces can be seen
  const c = Math.cos(shop.rot), q = Math.sin(shop.rot), side = Math.sign((seat.tx - shop.x) * c - (seat.tz - shop.z) * q) || 1;
  playerAct.shot = { x: seat.tx + side * c * 2.3 + q * 0.9, y: 1.55, z: seat.tz - side * q * 2.3 + c * 0.9, lx: seat.tx, ly: 0.85, lz: seat.tz };
  changed();
  for (let i = 0; i < 40 && Math.hypot(ride.x - seat.x, ride.z - seat.z) > 0.15; i++) { await sleep(100); if (me !== visit) return; }
  await sleep(350); if (me !== visit) return;
  act('sit');
  await sleep(500); if (me !== visit) return;
  line(false, meal ? { ne: 'आउनुस्, सँगै खाऔं।', en: 'Come, let us eat together.' } : pick(`hello-${seat.guest}`, HELLO));
  talk.busy = false;
  changed();
  if (!meal) return;
  for (let bite = 1; bite <= 4; bite++) {
    await sleep(900); if (me !== visit) return;
    playerAct.reach = 0.75;
    await sleep(800); if (me !== visit) return;
    playerAct.reach = 0;
    talk.left = 1 - bite / 4;
    changed();
  }
  window.dispatchEvent(new CustomEvent('empire:eat', { detail: { hp: meal.hp, label: meal.en } }));
  talk.meal = null;
  changed();
}

export async function askAbout(t: Topic) {
  if (!talk.who || talk.busy) return;
  const me = visit, { name, place } = talk.who;
  talk.busy = true;
  if (!talk.seat) act('talk', 1.6);
  line(true, t.ask);
  await sleep(1500); if (me !== visit) return;
  line(false, t.id === 'place' ? pick(`place-${name}`, [...(ABOUT[place] ?? []), ...t.replies]) : pick(`${t.id}-${name}`, t.replies));
  await sleep(700); if (me !== visit) return;
  talk.busy = false;
  changed();
}

export function endTalk() {
  if (!talk.who) return;
  visit++;
  // Whoever gets up before the plate is empty has still had what was eaten
  if (talk.meal && talk.left < 1) window.dispatchEvent(new CustomEvent('empire:eat', { detail: { hp: Math.round(talk.meal.hp * (1 - talk.left)), label: talk.meal.en } }));
  line(false, pick(`bye-${talk.who.name}`, BYE));
  Object.assign(talk, { who: null, seat: null, meal: null, busy: false });
  Object.assign(playerAct, { frozen: false, walkTo: null, shot: null, reach: 0 });
  act(null);
  changed();
}
export { NAMES, TOPICS };
