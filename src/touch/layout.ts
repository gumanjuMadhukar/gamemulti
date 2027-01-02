/** Every button a thumb can press, where it is by default, and where the player has put it */
export type Place = 'foot' | 'drive' | 'battle' | 'classic' | 'heli';
export type Glyph = 'fire' | 'aim' | 'jump' | 'crouch' | 'reload' | 'grenade' | 'flash' | 'med' | 'bag' | 'fist' | 'kick' | 'eye' | 'view' | 'pin' | 'food' | 'hands' | 'gas' | 'brake' | 'boost' | 'hand' | 'horn' | 'out' | 'left' | 'right' | 'up' | 'down' | 'cloak' | 'armor' | 'dash' | 'vision' | 'map' | 'stick' | 'mode' | 'run';
export interface Control {
  id: string;
  name: string;
  icon: Glyph;
  /** Key it stands for, or what it does by itself */
  key?: string;
  act?: 'stick' | 'fire' | 'aim' | 'eye' | 'left' | 'right' | 'shoot';
  /** Distance of its middle from the nearest corner, and its width, in points on a 390 point high screen */
  h: 'l' | 'r';
  v: 't' | 'b';
  x: number;
  y: number;
  size: number;
  tint?: 'hot' | 'go' | 'stop' | 'cool';
  /** Only there in some modes: `vice`, `free`, `arcade`, or with one of the vehicle steering styles */
  when?: 'vice' | 'free' | 'arcade' | 'stick' | 'buttons';
  /** Where it goes on an upright phone, which has no room between the two thumbs */
  up?: { h?: 'l' | 'r'; x: number; y: number };
}
export interface Spot { h: 'l' | 'r'; v: 't' | 'b'; x: number; y: number; scale: number; opacity: number; on: boolean }

const c = (id: string, name: string, icon: Glyph, does: string, h: 'l' | 'r', x: number, y: number, size: number, more: Partial<Control> = {}): Control =>
  ({ id, name, icon, h, v: 'b', x, y, size, ...(does.startsWith('!') ? { act: does.slice(1) as Control['act'] } : { key: does }), ...more });
const stick = c('stick', 'Move', 'stick', '!stick', 'l', 92, 92, 128);
const fight: Control[] = [
  stick,
  c('fire', 'Fire', 'fire', '!fire', 'r', 108, 104, 78, { tint: 'hot' }),
  c('fireL', 'Fire, left hand', 'fire', '!fire', 'l', 36, 206, 50, { tint: 'hot' }),
  c('aim', 'Aim', 'aim', '!aim', 'r', 70, 194, 54, { tint: 'cool' }),
  c('jump', 'Jump', 'jump', ' ', 'r', 34, 134, 50),
  c('crouch', 'Crouch', 'crouch', 'c', 'r', 42, 64, 48),
  c('reload', 'Reload', 'reload', 'r', 'r', 178, 42, 46),
  c('eye', 'Look around', 'eye', '!eye', 'r', 136, 192, 42),
  c('view', 'First or third person', 'view', 'p', 'r', 26, 246, 38)
];
export const CONTROLS: Record<Place, Control[]> = {
  foot: [
    stick,
    c('jump', 'Jump', 'jump', ' ', 'r', 74, 84, 68, { tint: 'go' }),
    c('punch', 'Punch', 'fist', 'j', 'r', 154, 52, 52),
    c('kick', 'Kick', 'kick', 'k', 'r', 148, 118, 48),
    c('shoot', 'Shoot', 'fire', '!shoot', 'r', 90, 172, 60, { tint: 'hot', when: 'vice' }),
    c('crouch', 'Crouch', 'crouch', 'c', 'r', 30, 150, 46),
    c('eye', 'Look around', 'eye', '!eye', 'r', 210, 44, 42),
    c('view', 'Change the camera', 'view', 'v', 'r', 26, 214, 38),
    c('pin', 'Teleport to the pin', 'pin', 't', 'r', 84, 224, 42, { when: 'free' }),
    c('eat', 'Eat from the bag', 'food', 'z', 'l', 184, 40, 40, { up: { x: 148, y: 190 } }),
    c('greet', 'Namaste', 'hands', 'n', 'l', 184, 88, 40, { up: { x: 36, y: 190 } })
  ],
  drive: [
    { ...stick, name: 'Steer', when: 'stick' },
    c('left', 'Left', 'left', '!left', 'l', 62, 78, 72, { when: 'buttons' }),
    c('right', 'Right', 'right', '!right', 'l', 150, 78, 72, { when: 'buttons' }),
    c('gas', 'Accelerate', 'gas', 'w', 'r', 66, 90, 78, { tint: 'go' }),
    c('brake', 'Brake and reverse', 'brake', 's', 'r', 152, 62, 62, { tint: 'stop' }),
    c('boost', 'Full throttle', 'boost', 'shift', 'r', 62, 178, 52, { tint: 'hot' }),
    c('hand', 'Handbrake', 'hand', ' ', 'r', 146, 136, 48),
    c('shoot', 'Shoot', 'fire', '!shoot', 'r', 128, 204, 54, { tint: 'hot', when: 'vice' }),
    c('out', 'Get out', 'out', 'f', 'r', 220, 104, 44),
    c('horn', 'Horn', 'horn', 'h', 'r', 220, 46, 46),
    c('view', 'Change the camera', 'view', 'v', 'r', 26, 236, 38),
    c('pin', 'Teleport to the pin', 'pin', 't', 'r', 80, 240, 40, { when: 'free' })
  ],
  battle: [
    ...fight,
    c('grenade', 'Grenade', 'grenade', 'g', 'r', 232, 42, 46),
    c('flash', 'Flashbang', 'flash', 'x', 'r', 284, 42, 42, { up: { x: 238, y: 146 } }),
    c('med', 'Medkit', 'med', 'z', 'r', 216, 96, 44),
    c('melee', 'Melee', 'fist', 'q', 'r', 186, 146, 42),
    c('pick', 'Pick up, open', 'hand', 'f', 'r', 266, 92, 42, { up: { h: 'l', x: 146, y: 196 } }),
    c('mode', 'Single or automatic', 'mode', 'v', 'r', 78, 252, 36),
    c('cloak', 'Cloak', 'cloak', 'f1', 'l', 186, 84, 36, { up: { x: 40, y: 264 } }),
    c('armor', 'Armour', 'armor', 'f2', 'l', 228, 84, 36, { up: { x: 84, y: 264 } }),
    c('dash', 'Dash', 'dash', 'f3', 'l', 186, 42, 36, { up: { x: 128, y: 264 } }),
    c('vision', 'Vision', 'vision', 'f4', 'l', 228, 42, 36, { up: { x: 172, y: 264 } })
  ],
  classic: [
    ...fight,
    c('grenade', 'Grenade', 'grenade', 'g', 'r', 232, 42, 46),
    c('med', 'Heal', 'med', 'z', 'r', 216, 96, 44),
    c('pick', 'Pick up, help, jump out', 'hand', 'f', 'r', 196, 148, 48, { tint: 'go' }),
    c('mode', 'Single or automatic', 'mode', 'b', 'r', 78, 252, 36),
    c('bag', 'Backpack', 'bag', 'tab', 'l', 184, 42, 46, { up: { x: 122, y: 204 } }),
    c('map', 'Map', 'map', 'm', 'l', 184, 94, 40, { up: { x: 172, y: 204 } })
  ],
  heli: [
    { ...stick, name: 'Fly' },
    c('up', 'Climb', 'up', ' ', 'r', 66, 150, 70, { tint: 'go' }),
    c('down', 'Descend', 'down', 'shift', 'r', 66, 66, 62)
  ]
};
export const PLACE_NAMES: Record<Place, string> = { foot: 'On foot', drive: 'Driving', battle: 'Arena', classic: 'Classic', heli: 'Helicopter' };

export const sideways = () => window.innerWidth >= window.innerHeight;
/** Points to pixels: everything grows with the screen, but not into the size of a plate on a tablet */
export const unit = () => (sideways() ? Math.max(0.8, Math.min(1.35, window.innerHeight / 390)) : Math.max(0.78, Math.min(1.35, window.innerWidth / 430)));

// ---- The player's own arrangement: three of them, each with its own places for an upright and a sideways phone
type Moves = Partial<Record<Place, Record<string, Partial<Spot>>>>;
interface Book { slot: number; slots: { land: Moves; port: Moves }[] }
const KEY = 'empire.rule.touch.v2';
const fresh = (): Book => ({ slot: 0, slots: [0, 1, 2].map(() => ({ land: {}, port: {} })) });
let book = fresh();
try { const b = JSON.parse(localStorage.getItem(KEY) || 'null') as Book | null; if (b?.slots?.length === 3) book = b; } catch { /* unreadable: start over */ }

export const currentSlot = () => book.slot;
export const copyBook = (): Book => structuredClone(book);
export function saveBook(next: Book) {
  book = structuredClone(next);
  try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* only for this session */ }
  window.dispatchEvent(new CustomEvent('empire:touch-layout-changed'));
}
export const movesOf = (b: Book, place: Place) => { const s = b.slots[b.slot][sideways() ? 'land' : 'port']; return (s[place] ??= {}); };
export function spotOf(ctl: Control, moved?: Partial<Spot>): Spot {
  return { h: ctl.h, v: ctl.v, x: ctl.x, y: ctl.y, ...(sideways() ? null : ctl.up), scale: 1, opacity: 1, on: true, ...moved };
}
export function spotsFor(place: Place, b: Book = book) {
  const m = movesOf(b, place);
  return CONTROLS[place].map((ctl) => ({ ctl, spot: spotOf(ctl, m[ctl.id]) }));
}
export type { Book };

/** Ready-made arrangements to start from */
export const PRESETS: { id: string; name: string; about: string; apply: (place: Place) => Record<string, Partial<Spot>> }[] = [
  { id: 'two', name: 'Two thumbs', about: 'The standard places', apply: () => ({}) },
  {
    id: 'claw', name: 'Claw', about: 'Index fingers fire and aim at the top',
    apply: (place): Record<string, Partial<Spot>> => (place === 'battle' || place === 'classic' ? { fireL: { h: 'l', v: 't', x: 176, y: 92, scale: 1.25 }, aim: { h: 'r', v: 't', x: 190, y: 92, scale: 1.1 }, eye: { h: 'r', v: 'b', x: 70, y: 194 } } : {})
  },
  { id: 'lefty', name: 'Left-handed', about: 'Everything mirrored', apply: (place) => Object.fromEntries(CONTROLS[place].map((k) => [k.id, { h: spotOf(k).h === 'l' ? 'r' : 'l' }])) }
];
