import { ALL_GOODS, Product, Shop, SHOPS } from '../data/shops';
import { act, playerAct } from './playerAct';
import { playStreet } from '../audio/streetSounds';
import { voiceChatEngine } from '../audio/voiceChatEngine';
import { seatsOf, sitDown } from './talkState';

export interface Line { who: 'you' | 'keeper'; ne: string; en: string }
type Step = 'greeting' | 'choosing' | 'busy';

/** The conversation at a counter. The 3D shop acts it out, and the panel shows it. */
export const shopState = {
  shop: null as Shop | null,
  step: 'choosing' as Step,
  lines: [] as Line[],
  /** What the scene should show right now */
  scene: { keeper: 'idle' as 'idle' | 'talk' | 'nod' | 'present' | 'fetch' | 'give' | 'shrug', item: null as Product | null, itemAt: 'none' as 'none' | 'shelf' | 'keeper' | 'counter' | 'you', cashAt: 'none' as 'none' | 'you' | 'between' | 'keeper' },
  bag: {} as Record<string, number>,
  /** Asleep in a rented room: the screen is dark */
  asleep: false
};
try { shopState.bag = JSON.parse(localStorage.getItem('empire_bag_v1') || '{}') ?? {}; } catch { /* a private window has no storage */ }

const listeners = new Set<() => void>();
let version = 0;
export const shopVersion = () => version;
export const onShop = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const changed = () => { version++; listeners.forEach((f) => f()); };
const keepBag = () => { try { localStorage.setItem('empire_bag_v1', JSON.stringify(shopState.bag)); } catch { /* not saved */ } };

/** Spoken aloud in this keeper's own voice */
function say(l: Line, woman: boolean) {
  shopState.lines = [...shopState.lines.slice(-5), l];
  changed();
  voiceChatEngine.converse(l.who === 'you' ? 'Bibek' : shopState.shop?.voice ?? (woman ? 'Kanchhi Didi' : 'Asan Sauji'), l.ne, l.en);
}

let visit = 0;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export const nearShop = (x: number, z: number) => SHOPS.find((s) => Math.hypot(x - s.x - Math.sin(s.rot) * 1.9, z - s.z - Math.cos(s.rot) * 1.9) < 2.6) ?? null;

/** Walls and counter of a shop, and the tables of an eatery */
export function hitsShop(x: number, z: number, margin: number) {
  return SHOPS.some((s) => {
    const dx = x - s.x, dz = z - s.z;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7) return false;
    if (s.eatery && seatsOf(s).some((t) => Math.hypot(x - t.tx, z - t.tz) < 0.35 + margin)) return true;
    const c = Math.cos(s.rot), q = Math.sin(s.rot);
    if (s.door) return Math.abs(dx * c - dz * q) < 1 + margin && Math.abs(dx * q + dz * c - 0.42) < 0.72 + margin;
    return Math.abs(dx * c - dz * q) < 2.3 + margin && Math.abs(dx * q + dz * c + 0.1) < 1.3 + margin;
  });
}

export async function enterShop(shop: Shop) {
  if (shopState.shop) return;
  const me = ++visit;
  const fx = Math.sin(shop.rot), fz = Math.cos(shop.rot);
  Object.assign(shopState, { shop, step: 'greeting', lines: [] });
  voiceChatEngine.warm('Bibek', shop.voice ?? 'Asan Sauji');
  Object.assign(shopState.scene, { keeper: 'present', item: null, itemAt: 'none', cashAt: 'none' });
  playerAct.frozen = true;
  playerAct.walkTo = { x: shop.x + fx * 1.72, z: shop.z + fz * 1.72, yaw: shop.rot };
  // Over the customer's shoulder, looking at the keeper and the shelves
  const sx = Math.cos(shop.rot), sz = -Math.sin(shop.rot);
  playerAct.shot = { x: shop.x + fx * 3.1 + sx * 1.15, y: 1.82, z: shop.z + fz * 3.1 + sz * 1.15, lx: shop.x - sx * 0.1, ly: 1.28, lz: shop.z - sz * 0.1 };
  if (document.pointerLockElement) document.exitPointerLock();
  changed();
  await sleep(900);
  if (me !== visit) return;
  say({ who: 'keeper', ne: shop.greeting, en: shop.eatery ? 'Namaste! What would you like to eat?' : 'Namaste! What can I get you?' }, !!shop.woman);
  await sleep(700);
  if (me !== visit) return;
  shopState.step = 'choosing';
  shopState.scene.keeper = 'idle';
  changed();
}

export function leaveShop() {
  if (!shopState.shop) return;
  visit++;
  const { shop } = shopState;
  if (shopState.lines.length > 1) say({ who: 'keeper', ne: 'धन्यवाद! फेरि आउनुहोला।', en: 'Thank you! Please come again.' }, !!shop.woman);
  shopState.shop = null;
  shopState.scene.itemAt = shopState.scene.cashAt = 'none';
  shopState.scene.keeper = 'nod';
  Object.assign(playerAct, { frozen: false, walkTo: null, shot: null, reach: 0 });
  act(null);
  changed();
}

/** From the counter to a table, with the plate just bought or only to chat */
export function takeSeat(meal: Product | null = null) {
  const shop = shopState.shop;
  if (!shop?.eatery) return;
  shopState.lines = [];
  leaveShop();
  void sitDown(shop, meal);
}

/** Ask, be served, pay, and take it: each step waits for the movement that goes with it */
export async function order(p: Product, money: number, pay: (amount: number, label: string) => void) {
  const shop = shopState.shop;
  if (!shop || shopState.step !== 'choosing') return;
  const me = visit;
  const s = shopState.scene;
  const on = () => me === visit;
  shopState.step = 'busy';
  act('talk', 1.5);
  say({ who: 'you', ne: `${p.ne} दिनुस् न।`, en: `${p.ask}.` }, false);
  await sleep(1500); if (!on()) return;
  if (money < p.price) {
    s.keeper = 'shrug';
    say({ who: 'keeper', ne: `यसको ${p.price} रुपैयाँ पर्छ, पैसा पुगेन नि।`, en: `That is ${p.price} rupees. You don't have enough.` }, !!shop.woman);
    await sleep(2200); if (!on()) return;
    s.keeper = 'idle'; shopState.step = 'choosing'; changed();
    return;
  }
  s.keeper = 'nod';
  say({ who: 'keeper', ne: `हुन्छ। ${p.price} रुपैयाँ।`, en: `Sure. That is ${p.price} rupees.` }, !!shop.woman);
  await sleep(900); if (!on()) return;
  Object.assign(s, { keeper: 'fetch', item: p, itemAt: 'shelf' }); changed();
  await sleep(750); if (!on()) return;
  s.itemAt = 'keeper';
  await sleep(850); if (!on()) return;
  Object.assign(s, { keeper: 'give', itemAt: 'counter' });
  s.cashAt = 'you';
  playerAct.reach = 1;
  act('idle', 30, 'cash');
  await sleep(900); if (!on()) return;
  act('idle', 30);
  s.cashAt = 'between';
  await sleep(450); if (!on()) return;
  s.cashAt = 'keeper';
  playStreet('notes', 0.7);
  playStreet('coins', 0.7);
  pay(p.price, `${p.en} · NPR ${p.price}`);
  await sleep(500); if (!on()) return;
  Object.assign(s, { itemAt: 'you', cashAt: 'none' });
  if (shop.eatery || p.id === 'room') {
    await sleep(700); if (!on()) return;
    if (p.id === 'room') {
      say({ who: 'keeper', ne: 'यो चाबी लिनुस्, माथिको कोठा हो। राम्ररी सुत्नुस्!', en: 'Here is the key, the room is upstairs. Sleep well!' }, !!shop.woman);
      await sleep(2600); if (!on()) return;
      shopState.asleep = true; changed();
      await sleep(1600);
      window.dispatchEvent(new CustomEvent('empire:slept'));
      await sleep(1400);
      shopState.asleep = false;
      leaveShop();
      return;
    }
    say({ who: 'keeper', ne: 'टेबलमा बस्नुस्, मिठो मानेर खानुस्!', en: 'Have a seat at the table. Enjoy your meal!' }, !!shop.woman);
    await sleep(1200); if (!on()) return;
    takeSeat(p);
    return;
  }
  shopState.bag = { ...shopState.bag, [p.id]: (shopState.bag[p.id] ?? 0) + 1 };
  keepBag();
  await sleep(800); if (!on()) return;
  playerAct.reach = 0;
  s.itemAt = 'none';
  act(null);
  s.keeper = 'nod';
  say({ who: 'keeper', ne: 'लिनुस्। अरू केही?', en: 'Here you are. Anything else?' }, !!shop.woman);
  await sleep(900); if (!on()) return;
  s.keeper = 'idle';
  shopState.step = 'choosing';
  changed();
}

export function reply(ne: string, en: string) { if (shopState.shop) say({ who: 'keeper', ne, en }, !!shopState.shop.woman); }

/** Eat something from the bag: the thing that fits the hunger best */
export function eatFromBag(hp: number): Product | null {
  const have = ALL_GOODS.filter((p) => p.hp && shopState.bag[p.id] > 0).sort((a, b) => Math.abs(100 - hp - a.hp) - Math.abs(100 - hp - b.hp));
  const p = have[0];
  if (!p) return null;
  const left = shopState.bag[p.id] - 1;
  shopState.bag = { ...shopState.bag, [p.id]: left };
  if (!left) delete shopState.bag[p.id];
  keepBag();
  act('drink', 2.6, 'snack');
  changed();
  return p;
}
