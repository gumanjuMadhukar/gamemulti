/**
 * The rules of a Classic match. The same code runs on the game server for online matches and in the browser
 * for offline ones. Players report where they are and what they hit; everything that matters (damage, loot,
 * knock-downs, revives, the zone, who wins) is decided here.
 */
export const MATCH_SECONDS = 900;
export const GUNS = {
  p92: { name: 'P92', kind: 'pistol', ammo: 'a9', dmg: 33, mag: 15, rate: 0.16, auto: false, reload: 1.8, range: 90, spread: 0.012, kick: 0.012, pellets: 1 },
  ump: { name: 'UMP45', kind: 'smg', ammo: 'a9', dmg: 37, mag: 30, rate: 0.09, auto: true, reload: 2.6, range: 160, spread: 0.01, kick: 0.007, pellets: 1 },
  m416: { name: 'M416', kind: 'rifle', ammo: 'a556', dmg: 40, mag: 30, rate: 0.086, auto: true, reload: 2.3, range: 400, spread: 0.0055, kick: 0.0085, pellets: 1 },
  akm: { name: 'AKM', kind: 'rifle', ammo: 'a762', dmg: 47, mag: 30, rate: 0.1, auto: true, reload: 2.7, range: 380, spread: 0.0075, kick: 0.0125, pellets: 1 },
  s686: { name: 'S686', kind: 'shotgun', ammo: 'a12', dmg: 24, mag: 2, rate: 0.28, auto: false, reload: 2.4, range: 38, spread: 0.05, kick: 0.04, pellets: 9 },
  s12k: { name: 'S12K', kind: 'shotgun', ammo: 'a12', dmg: 19, mag: 5, rate: 0.3, auto: false, reload: 2.8, range: 42, spread: 0.055, kick: 0.032, pellets: 9 },
  kar98: { name: 'Kar98k', kind: 'sniper', ammo: 'a762', dmg: 79, mag: 5, rate: 1.75, auto: false, reload: 3.6, range: 700, spread: 0.0012, kick: 0.045, pellets: 1 },
  m24: { name: 'M24', kind: 'sniper', ammo: 'a762', dmg: 84, mag: 5, rate: 1.65, auto: false, reload: 3.4, range: 750, spread: 0.001, kick: 0.045, pellets: 1 },
  awm: { name: 'AWM', kind: 'sniper', ammo: 'a300', dmg: 120, mag: 5, rate: 1.85, auto: false, reload: 4, range: 800, spread: 0.0008, kick: 0.05, pellets: 1 }
};
export const ITEMS = {
  a9: { name: '9 mm ammo', n: 30, w: 0.4 }, a556: { name: '5.56 mm ammo', n: 30, w: 0.5 }, a762: { name: '7.62 mm ammo', n: 30, w: 0.7 },
  a12: { name: '12 gauge shells', n: 10, w: 1.2 }, a300: { name: '.300 Magnum ammo', n: 10, w: 1 },
  bandage: { name: 'Bandage', n: 5, w: 2 }, aid: { name: 'First aid kit', n: 1, w: 10 }, drink: { name: 'Energy drink', n: 1, w: 4 }, nade: { name: 'Frag grenade', n: 1, w: 12 },
  x2: { name: '2x scope', n: 1, w: 0 }, x4: { name: '4x scope', n: 1, w: 0 }, x6: { name: '6x scope', n: 1, w: 0 }
};
for (const k of [1, 2, 3]) {
  ITEMS[`vest${k}`] = { name: `Armour vest level ${k}`, n: 1, w: 0, gear: 'vest', level: k };
  ITEMS[`helm${k}`] = { name: `Helmet level ${k}`, n: 1, w: 0, gear: 'helm', level: k };
  ITEMS[`bag${k}`] = { name: `Backpack level ${k}`, n: 1, w: 0, gear: 'bag', level: k };
}
export const nameOf = (k) => GUNS[k]?.name ?? ITEMS[k]?.name ?? k;
export const CAPACITY = [90, 170, 230, 300];
const CUT = [0, 0.3, 0.4, 0.55];
const WEAR = [0, 200, 220, 250];
/** Seconds before the circle moves, seconds it moves for, its next radius as a share of the map, damage per second outside */
export const ZONES = [
  { wait: 165, move: 120, r: 0.58, dps: 0.6 }, { wait: 100, move: 90, r: 0.32, dps: 1.2 }, { wait: 75, move: 60, r: 0.16, dps: 2.6 },
  { wait: 50, move: 45, r: 0.07, dps: 5 }, { wait: 35, move: 35, r: 0.025, dps: 8 }, { wait: 25, move: 100, r: 0, dps: 12 }
];
export const LEVELS = {
  easy: { name: 'Easy', acc: 0.16, see: 55, react: 1.5, dmg: 0.5 },
  normal: { name: 'Normal', acc: 0.3, see: 80, react: 0.85, dmg: 0.75 },
  hard: { name: 'Hard', acc: 0.46, see: 110, react: 0.5, dmg: 1 },
  expert: { name: 'Expert', acc: 0.64, see: 150, react: 0.28, dmg: 1.15 }
};
export const SIZES = { solo: 1, duo: 2, squad: 4 };
const BLEED = 75;
const RECALL_UNTIL = 600;

/** Houses as a grid of solid squares, streets as a graph, and the places where things lie */
export class Field {
  constructor(d, bits) {
    Object.assign(this, d);
    this.bits = bits;
    this.links = d.nodes.map(() => []);
    for (const [a, b] of d.edges) { const l = Math.hypot(d.nodes[a][0] - d.nodes[b][0], d.nodes[a][1] - d.nodes[b][1]); this.links[a].push([b, l]); this.links[b].push([a, l]); }
    this.half = (d.n * d.cell) / 2;
    this.cx = d.ox + this.half;
    this.cz = d.oz + this.half;
    this.cells = new Map();
    d.nodes.forEach(([x, z], i) => { const k = `${Math.floor(x / 80)},${Math.floor(z / 80)}`; (this.cells.get(k) ?? this.cells.set(k, []).get(k)).push(i); });
  }
  solid(x, z) {
    const i = Math.floor((x - this.ox) / this.cell), j = Math.floor((z - this.oz) / this.cell);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return false;
    const k = j * this.n + i;
    return (this.bits[k >> 3] & (1 << (k & 7))) !== 0;
  }
  /** Nothing in the way between two points */
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (this.cell * 0.6));
    for (let i = 1; i < n; i++) if (this.solid(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
    return true;
  }
  open(x, z) {
    for (let r = 0; r < 60; r += this.cell) for (let k = 0; k < (r ? 12 : 1); k++) { const a = (k / 12) * 6.283, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!this.solid(px, pz)) return [px, pz]; }
    return [x, z];
  }
  nearest(x, z) {
    let best = -1, d = Infinity;
    const i = Math.floor(x / 80), j = Math.floor(z / 80);
    for (let r = 0; r < 5 && best < 0; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (const k of this.cells.get(`${i + a},${j + b}`) ?? []) { const q = Math.hypot(this.nodes[k][0] - x, this.nodes[k][1] - z); if (q < d) { d = q; best = k; } }
    return best;
  }
  /** Along the streets from one place to another */
  route(ax, az, bx, bz) {
    const s = this.nearest(ax, az), e = this.nearest(bx, bz);
    if (s < 0 || e < 0) return [[bx, bz]];
    const from = new Map([[s, -1]]), cost = new Map([[s, 0]]), open = [[0, s]];
    const [ex, ez] = this.nodes[e];
    for (let n = 0; open.length && n < 2500; n++) {
      let m = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i;
      const [, k] = open.splice(m, 1)[0];
      if (k === e) break;
      for (const [q, l] of this.links[k]) { const c = cost.get(k) + l; if (c < (cost.get(q) ?? Infinity)) { cost.set(q, c); from.set(q, k); open.push([c + Math.hypot(this.nodes[q][0] - ex, this.nodes[q][1] - ez), q]); } }
    }
    if (!from.has(e)) return [[bx, bz]];
    const path = [[bx, bz]];
    for (let k = e; k >= 0; k = from.get(k)) path.unshift(this.nodes[k]);
    return path;
  }
}
/** The grid is stored as base64 of packed bits */
export function readField(json) {
  const raw = atob(json.grid), bits = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bits[i] = raw.charCodeAt(i);
  return new Field(json, bits);
}

const NAMES = ['Aarav', 'Bibek', 'Chirag', 'Dipesh', 'Elina', 'Gaurav', 'Hira', 'Ishan', 'Jenisha', 'Kiran', 'Laxmi', 'Manish', 'Nabin', 'Ojaswi', 'Prabin', 'Rojina', 'Sagar', 'Trishna', 'Ujjwal', 'Yubraj', 'Anish', 'Binita', 'Deepa', 'Kabita', 'Milan', 'Nirmal', 'Pooja', 'Rabin', 'Sunita', 'Suraj', 'Asmita', 'Bikash', 'Garima', 'Kushal', 'Mina', 'Prakash', 'Roshan', 'Sarita', 'Umesh', 'Bimala'];
const LOOT = [
  ['m416', 7], ['akm', 7], ['ump', 8], ['s12k', 4], ['s686', 5], ['kar98', 3], ['m24', 1.6], ['p92', 7],
  ['a9', 11], ['a556', 15], ['a762', 15], ['a12', 7], ['bandage', 12], ['aid', 5], ['drink', 9], ['nade', 5],
  ['vest1', 8], ['vest2', 5], ['vest3', 1.1], ['helm1', 8], ['helm2', 5], ['helm3', 1.1], ['bag1', 7], ['bag2', 4], ['bag3', 1.2], ['x2', 5], ['x4', 3], ['x6', 1.2]
];
const LOOT_SUM = LOOT.reduce((s, l) => s + l[1], 0);
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Match {
  constructor({ field, size = 'squad', level = 'normal', total = 40, seed = Date.now() }) {
    Object.assign(this, { field, size: SIZES[size] ?? 4, sizeName: size, level, skill: LEVELS[level] ?? LEVELS.normal, total, time: 0, over: false, started: false });
    let s = seed % 2147483646 + 1;
    this.rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    this.players = new Map();
    this.loot = new Map();
    this.crates = new Map();
    this.nades = [];
    this.drops = [];
    /** Messages waiting to go out: { to: id or undefined for everyone, team: number, ...message } */
    this.out = [];
    this.nextId = 1;
    this.nextTeam = 1;
    this.R = field.half * 0.98;
    this.zone = { x: field.cx, z: field.cz, r: this.R, nx: field.cx, nz: field.cz, nr: this.R, sx: field.cx, sz: field.cz, sr: this.R, i: 0, left: ZONES[0].wait, moving: false };
    const a = this.rnd() * 6.283, off = (this.rnd() - 0.5) * this.R * 0.7;
    const dx = Math.cos(a), dz = Math.sin(a), run = this.R * 1.05;
    this.plane = { x0: field.cx - dx * run - dz * off, z0: field.cz - dz * run + dx * off, dx, dz, v: 42, y: 260, len: run * 2 };
    this.pickNext();
  }
  say(m) { this.out.push(m); }
  add(name, { id = `b${this.nextId++}`, team, bot = false } = {}) {
    const p = {
      id, name, bot, team: team ?? this.nextTeam++, x: 0, y: 260, z: 0, yaw: 0, pitch: 0, stance: 0, v: 0, aim: 0, st: 'plane', hp: 100, down: 0, downs: 0,
      guns: [null, null, { k: 'p92', mag: 15, scope: 0 }], slot: 2, pack: { a9: 30, bandage: 3 }, vest: 0, vestHp: 0, helm: 0, helmHp: 0, bag: 0, boost: 0,
      kills: 0, damage: 0, act: null, lastShot: -9, reloading: 0, lastHurt: null, place: 0, diedAt: 0, tags: [], recalled: false, gone: false
    };
    if (bot) p.ai = { jump: 4 + this.rnd() * (this.plane.len / this.plane.v - 8), path: [], think: this.rnd(), foe: null, seen: 0, side: 1, sideT: 0, burst: 0, goal: null, stuck: 0, skill: 0.75 + this.rnd() * 0.5 };
    this.players.set(id, p);
    return p;
  }
  /** Fills teams and the field with bots, lays out the loot, and sends the plane off */
  start() {
    const teams = new Map();
    for (const p of this.players.values()) teams.set(p.team, (teams.get(p.team) ?? 0) + 1);
    const names = [...NAMES].sort(() => this.rnd() - 0.5);
    const bot = (team) => this.add(names[(this.players.size) % names.length] + (this.players.size >= names.length ? ` ${this.players.size}` : ''), { team, bot: true });
    for (const [team, n] of teams) for (let i = n; i < this.size; i++) bot(team);
    while (this.players.size < this.total) { const t = this.nextTeam++; for (let i = 0; i < this.size; i++) bot(t); }
    // A team leaves the plane together
    for (const p of this.players.values()) if (p.bot) { const mate = [...this.players.values()].find((q) => q.team === p.team && q.bot); p.ai.jump = mate.ai.jump + this.rnd() * 0.8; p.ai.lead = [...this.players.values()].find((q) => q.team === p.team && !q.bot)?.id ?? null; }
    for (const [x, z] of this.field.loot) { const n = 1 + Math.floor(this.rnd() * 3); for (let i = 0; i < n; i++) this.put(this.roll(), x + (this.rnd() - 0.5) * 2.4, z + (this.rnd() - 0.5) * 2.4); }
    this.started = true;
    this.out = [];
  }
  roll() { let r = this.rnd() * LOOT_SUM; for (const [k, w] of LOOT) if ((r -= w) <= 0) return k; return 'a556'; }
  put(k, x, z, n = ITEMS[k]?.n ?? 1, extra = {}) {
    const it = { id: this.nextId++, k, x: +x.toFixed(1), z: +z.toFixed(1), n, ...extra };
    this.loot.set(it.id, it);
    if (this.started) this.say({ t: 'loot', add: [it] });
    return it;
  }
  hello(p) { return { t: 'start', you: p.id, team: p.team, size: this.sizeName, level: this.level, plane: this.plane, R: this.R, loot: [...this.loot.values()], crates: [...this.crates.values()], names: [...this.players.values()].map((q) => [q.id, q.name, q.team, q.bot ? 1 : 0]), towers: this.field.towers }; }
  pack(p) { return { t: 'inv', guns: p.guns, slot: p.slot, pack: p.pack, vest: p.vest, vestHp: p.vestHp, helm: p.helm, helmHp: p.helmHp, bag: p.bag, tags: p.tags, load: this.load(p), cap: CAPACITY[p.bag] }; }
  load(p) { return Object.entries(p.pack).reduce((s, [k, n]) => s + n * (ITEMS[k]?.w ?? 0), 0); }
  changed(p) { if (!p.bot) p.dirty = true; }
  mates(p) { return [...this.players.values()].filter((q) => q.team === p.team && q !== p); }

  // ---- What a player asks for
  input(p, m) {
    if (this.over || p.gone) return;
    const up = p.st === 'alive';
    switch (m.t) {
      case 'm': {
        if (p.st === 'plane' || p.st === 'dead') return;
        const x = +m.x, y = +m.y, z = +m.z;
        if (![x, y, z, +m.yaw, +m.pitch].every(Number.isFinite)) return;
        // Nobody covers ground faster than a sprint; a little slack is kept for uneven connections
        const since = Math.min(1.5, this.time - (p.movedAt ?? this.time) + 0.1), most = (p.st === 'fall' ? 34 : 9.5) * since + 2;
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > most && p.movedAt !== undefined) { this.say({ to: p.id, t: 'back', x: p.x, y: p.y, z: p.z }); p.movedAt = this.time; return; }
        p.movedAt = this.time;
        if (p.act && d > 0.25 && p.act.kind !== 'reload') this.stop(p);
        Object.assign(p, { x, y: clamp(y, 0, 300), z, yaw: +m.yaw, pitch: clamp(+m.pitch, -1.5, 1.5), stance: m.s ? (m.s === 2 ? 2 : 1) : 0, v: clamp(+m.v || 0, 0, 40), aim: m.a ? 1 : 0 });
        if (p.st === 'fall' && y < 0.3) { p.st = 'alive'; p.landedAt = this.time; this.changed(p); }
        return;
      }
      case 'jump': if (p.st === 'plane' && this.time > 2) this.leave(p); return;
      case 'f': if (up) this.fire(p, m); return;
      case 'r': if (up) this.reload(p); return;
      case 'w': if (up && p.guns[m.i]) { p.slot = m.i; this.stop(p); p.reloading = 0; this.changed(p); } return;
      case 'p': if (up) this.pick(p, +m.id); return;
      case 'drop': if (up) this.dropItem(p, String(m.k), +m.n || 1); return;
      case 'u': if (up) this.use(p, m.k); return;
      case 'hold': this.holdOn(p, m); return;
      case 'c': this.stop(p); return;
      case 'g': if (up && p.pack.nade > 0) this.toss(p, m); return;
    }
  }
  planeAt(t = this.time) { const d = Math.min(this.plane.len, Math.max(0, t - 2) * this.plane.v); return [this.plane.x0 + this.plane.dx * d, this.plane.z0 + this.plane.dz * d, d >= this.plane.len]; }
  leave(p) { const [x, z] = this.planeAt(); Object.assign(p, { st: 'fall', x, z, y: this.plane.y, movedAt: undefined }); this.say({ t: 'out', id: p.id, x, y: p.y, z }); }
  stop(p) { if (p.act) { p.act = null; this.changed(p); } }
  begin(p, kind, total, extra = {}) { p.act = { kind, left: total, total, ...extra }; }
  reload(p) {
    const g = p.guns[p.slot];
    if (!g || p.reloading || g.mag >= GUNS[g.k].mag || !(p.pack[GUNS[g.k].ammo] > 0)) return;
    this.stop(p);
    p.reloading = GUNS[g.k].reload;
  }
  use(p, k) {
    if (!(p.pack[k] > 0) || p.act) return;
    if (k === 'bandage' && p.hp < 75) this.begin(p, 'bandage', 3.5);
    if (k === 'aid' && p.hp < 75) this.begin(p, 'aid', 6);
    if (k === 'drink' && p.boost < 100) this.begin(p, 'drink', 3.5);
  }
  /** Things done by holding a key: reviving, taking a fallen teammate's tag, calling them back at a tower */
  holdOn(p, m) {
    if (!m.on) { if (p.act && ['revive', 'tag', 'recall'].includes(p.act.kind)) this.stop(p); return; }
    if (p.st !== 'alive' || p.act) return;
    const near = this.nearHelp(p);
    if (near) this.begin(p, near.kind, { revive: 8, tag: 4, recall: 8 }[near.kind], { id: near.id });
  }
  nearHelp(p) {
    const hurt = this.mates(p).find((q) => q.st === 'down' && Math.hypot(q.x - p.x, q.z - p.z) < 2.6);
    if (hurt) return { kind: 'revive', id: hurt.id };
    for (const c of this.crates.values()) if (c.team === p.team && !c.taken && Math.hypot(c.x - p.x, c.z - p.z) < 3 && this.time < RECALL_UNTIL && !this.players.get(c.of)?.recalled) return { kind: 'tag', id: c.id };
    if (p.tags.length && this.time < RECALL_UNTIL && this.field.towers.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 5)) return { kind: 'recall', id: p.tags[0] };
    return null;
  }
  finish(p, a) {
    const eat = (k) => { p.pack[k]--; if (!p.pack[k]) delete p.pack[k]; };
    if (a.kind === 'bandage') { eat('bandage'); p.hp = Math.min(75, p.hp + 15); } else if (a.kind === 'aid') { eat('aid'); p.hp = Math.max(p.hp, 75); } else if (a.kind === 'drink') { eat('drink'); p.boost = Math.min(100, p.boost + 45); }
    else if (a.kind === 'revive') { const q = this.players.get(a.id); if (q?.st === 'down') { Object.assign(q, { st: 'alive', hp: 12, down: 0 }); this.changed(q); this.say({ t: 'up', id: q.id, by: p.id }); } }
    else if (a.kind === 'tag') { const c = this.crates.get(a.id); if (c && !c.taken) { c.taken = true; p.tags.push(c.of); this.say({ t: 'tag', crate: c.id, by: p.id, of: c.of }); } }
    else if (a.kind === 'recall') {
      const q = this.players.get(a.id);
      p.tags = p.tags.filter((i) => i !== a.id);
      if (q && q.st === 'dead' && !q.gone) {
        Object.assign(q, { st: 'fall', hp: 100, x: p.x + 6, z: p.z + 6, y: 230, guns: [null, null, { k: 'p92', mag: 15, scope: 0 }], slot: 2, pack: { a9: 45, bandage: 2 }, vest: 0, helm: 0, bag: 0, boost: 0, recalled: true, movedAt: undefined, act: null, place: 0 });
        if (q.ai) Object.assign(q.ai, { path: [], foe: null, goal: null });
        this.changed(q);
        this.say({ t: 'recall', id: q.id, by: p.id, x: q.x, y: q.y, z: q.z });
      }
    }
    p.act = null;
    this.changed(p);
  }
  pick(p, id) {
    const it = this.loot.get(id);
    if (!it || Math.hypot(it.x - p.x, it.z - p.z) > 3.6) return;
    const give = (k, n, extra) => this.put(k, p.x + (this.rnd() - 0.5) * 1.6, p.z + (this.rnd() - 0.5) * 1.6, n, extra);
    if (GUNS[it.k]) {
      const pistol = GUNS[it.k].kind === 'pistol';
      let s = pistol ? 2 : !p.guns[0] ? 0 : !p.guns[1] ? 1 : p.slot < 2 ? p.slot : 0;
      const old = p.guns[s];
      if (old) give(old.k, 1, { mag: old.mag, scope: old.scope });
      p.guns[s] = { k: it.k, mag: it.mag ?? 0, scope: it.scope ?? 0 };
      p.slot = s;
      p.reloading = 0;
    } else if (ITEMS[it.k].gear) {
      const { gear, level } = ITEMS[it.k];
      if (p[gear]) give(`${gear}${p[gear]}`, 1, gear === 'bag' ? {} : { hp: p[`${gear}Hp`] });
      p[gear] = level;
      if (gear !== 'bag') p[`${gear}Hp`] = it.hp ?? WEAR[level];
    } else if (it.k[0] === 'x') {
      const g = p.guns.find((q, i) => q && i < 2 && q.scope < +it.k[1] && GUNS[q.k].kind !== 'shotgun');
      if (!g) { this.say({ to: p.id, t: 'note', text: 'No gun of yours can use that scope' }); return; }
      if (g.scope) give(`x${g.scope}`, 1);
      g.scope = +it.k[1];
    } else {
      const room = Math.floor((CAPACITY[p.bag] - this.load(p)) / ITEMS[it.k].w), n = Math.min(room, it.n);
      if (n <= 0) { this.say({ to: p.id, t: 'note', text: 'Your bag is full. Find a bigger backpack.' }); return; }
      p.pack[it.k] = (p.pack[it.k] ?? 0) + n;
      if (n < it.n) { it.n -= n; this.changed(p); return; }
    }
    this.loot.delete(id);
    this.say({ t: 'loot', del: [id] });
    this.changed(p);
  }
  dropItem(p, k, n) {
    if (/^gun[01]$/.test(k)) { const s = +k[3], g = p.guns[s]; if (!g) return; this.put(g.k, p.x + 0.8, p.z, 1, { mag: g.mag, scope: g.scope }); p.guns[s] = null; if (p.slot === s) p.slot = p.guns[1 - s] ? 1 - s : 2; this.changed(p); return; }
    const c = Math.min(p.pack[k] ?? 0, Math.max(1, Math.floor(n)));
    if (!c) return;
    p.pack[k] -= c;
    if (!p.pack[k]) delete p.pack[k];
    this.put(k, p.x + 0.8, p.z + 0.4, c);
    this.changed(p);
  }
  toss(p, m) {
    p.pack.nade--;
    if (!p.pack.nade) delete p.pack.nade;
    const v = (m.v ?? []).map(Number);
    if (v.length !== 3 || !v.every(Number.isFinite)) return;
    const k = Math.min(1, 24 / (Math.hypot(...v) || 1));
    const g = { id: this.nextId++, by: p.id, x: p.x, y: p.y + 1.5, z: p.z, vx: v[0] * k, vy: v[1] * k, vz: v[2] * k, fuse: 3.4 };
    this.nades.push(g);
    this.say({ t: 'nade', ...g });
    this.changed(p);
  }

  // ---- Shooting
  fire(p, m) {
    const g = p.guns[p.slot];
    if (!g || p.reloading || g.mag <= 0) return;
    const gun = GUNS[g.k];
    if (this.time - p.lastShot < gun.rate * 0.75) return;
    p.lastShot = this.time;
    g.mag--;
    this.stop(p);
    this.changed(p);
    const d = Array.isArray(m.d) ? m.d.slice(0, 3).map(Number) : [0, 0, -1];
    this.say({ t: 'shot', id: p.id, k: g.k, d: d.map((v) => +(v || 0).toFixed(3)) });
    const hits = Array.isArray(m.hits) ? m.hits.slice(0, gun.pellets) : [];
    const sum = new Map();
    for (const h of hits) {
      const q = this.players.get(h.id);
      if (!q || q === p || q.team === p.team || (q.st !== 'alive' && q.st !== 'down' && q.st !== 'fall')) continue;
      const dist = Math.hypot(q.x - p.x, q.z - p.z);
      if (dist > gun.range || (q.y < 15 && !this.field.clear(p.x, p.z, q.x, q.z))) continue;
      const zone = h.zone === 'head' ? 'head' : h.zone === 'limb' ? 'limb' : 'chest';
      const e = sum.get(q.id) ?? { q, n: 0, zone };
      e.n += this.worth(gun, dist, zone);
      if (zone === 'head') e.zone = 'head';
      sum.set(q.id, e);
    }
    for (const { q, n, zone } of sum.values()) this.hurt(q, n, p, zone, g.k);
  }
  worth(gun, dist, zone) {
    const far = clamp(1 - Math.max(0, dist - gun.range * 0.18) / (gun.range * 1.3), 0.35, 1);
    return gun.dmg * far * (zone === 'head' ? 2.3 : zone === 'limb' ? 0.55 : 1);
  }
  hurt(q, n, by, zone, how) {
    if (q.st === 'dead' || q.st === 'plane' || this.over) return;
    for (const [part, gear] of [['head', 'helm'], ['chest', 'vest']]) if (zone === part && q[gear]) { const cut = n * CUT[q[gear]]; n -= cut; q[`${gear}Hp`] -= cut; if (q[`${gear}Hp`] <= 0) { q[gear] = 0; q[`${gear}Hp`] = 0; } this.changed(q); }
    if (by?.bot && !q.bot) n *= this.skill.dmg;
    n = Math.round(n * 10) / 10;
    if (by && by !== q) { by.damage += Math.min(n, q.hp); q.lastHurt = by.id; }
    q.hp -= n;
    if (q.act && q.act.kind !== 'reload') this.stop(q);
    if (by) { this.say({ to: by.id, t: 'hit', id: q.id, n: Math.round(n), zone, x: q.x, y: q.y, z: q.z }); this.say({ to: q.id, t: 'ouch', n: Math.round(n), x: by.x, z: by.z, zone }); }
    if (q.hp > 0) return;
    const standing = this.mates(q).some((m) => m.st === 'alive' || m.st === 'fall' || m.st === 'plane');
    if (q.st !== 'down' && standing) {
      q.downs++;
      Object.assign(q, { st: 'down', hp: 100, down: Math.max(20, BLEED - (q.downs - 1) * 20), downBy: by?.id, reloading: 0, act: null });
      this.say({ t: 'down', id: q.id, by: by?.id, how, zone, x: by?.x ?? q.x, z: by?.z ?? q.z });
      this.changed(q);
    } else this.kill(q, by, how, zone);
  }
  kill(q, by, how, zone) {
    const who = this.players.get(q.downBy) ?? by;
    Object.assign(q, { st: 'dead', hp: 0, act: null, diedAt: this.time, reloading: 0 });
    if (who && who !== q && who.team !== q.team) { who.kills++; this.changed(who); }
    this.say({ t: 'kill', id: q.id, by: who?.id ?? null, how, zone, x: by?.x ?? q.x, z: by?.z ?? q.z });
    const crate = { id: this.nextId++, x: q.x, z: q.z, of: q.id, name: q.name, team: q.team, taken: false };
    this.crates.set(crate.id, crate);
    this.say({ t: 'crate', ...crate });
    const near = () => [q.x + (this.rnd() - 0.5) * 2.6, q.z + (this.rnd() - 0.5) * 2.6];
    for (const g of q.guns) if (g && g.k !== 'p92') this.put(g.k, ...near(), 1, { mag: g.mag, scope: g.scope });
    for (const [k, n] of Object.entries(q.pack)) this.put(k, ...near(), n);
    for (const gear of ['vest', 'helm', 'bag']) if (q[gear]) this.put(`${gear}${q[gear]}`, ...near(), 1, gear === 'bag' ? {} : { hp: q[`${gear}Hp`] });
    q.pack = {};
    q.downBy = undefined;
    // Nobody left standing means nobody can be revived
    const team = [...this.players.values()].filter((m) => m.team === q.team);
    if (!team.some((m) => m.st === 'alive' || m.st === 'fall' || m.st === 'plane')) for (const m of team) if (m.st === 'down') this.kill(m, this.players.get(m.downBy), 'bleed');
    this.settle();
  }
  alive() { return [...this.players.values()].filter((p) => p.st !== 'dead' && !p.gone); }
  settle() {
    if (this.over || !this.started) return;
    const alive = this.alive(), teams = new Set(alive.map((p) => p.team));
    for (const p of this.players.values()) if (p.st === 'dead' && !p.place && !alive.some((q) => q.team === p.team)) for (const q of this.players.values()) if (q.team === p.team) q.place = teams.size + 1;
    for (const p of this.players.values()) if (!p.bot && p.place && !p.told) { p.told = true; this.say({ to: p.id, t: 'end', place: p.place, kills: p.kills, damage: Math.round(p.damage), time: Math.round(this.time), teams: this.nextTeam - 1 }); }
    if (teams.size <= 1) this.win([...teams][0]);
  }
  win(team) {
    this.over = true;
    for (const p of this.players.values()) if (p.team === team) { p.place = 1; if (!p.bot) this.say({ to: p.id, t: 'end', place: 1, kills: p.kills, damage: Math.round(p.damage), time: Math.round(this.time), teams: this.nextTeam - 1 }); }
    this.say({ t: 'over', team, names: [...this.players.values()].filter((p) => p.team === team).map((p) => p.name) });
  }
  /** A real player closed the game: their character drops out of the match */
  quit(p) { p.gone = true; if (p.st !== 'dead') { p.st = 'dead'; this.say({ t: 'kill', id: p.id, by: null, how: 'left' }); } this.settle(); }

  // ---- Time
  pickNext() {
    const z = this.zone, next = ZONES[z.i].r * this.R, room = Math.max(0, z.r - next) * 0.72, a = this.rnd() * 6.283, d = Math.sqrt(this.rnd()) * room;
    Object.assign(z, { nx: z.x + Math.cos(a) * d, nz: z.z + Math.sin(a) * d, nr: next });
  }
  tick(dt) {
    if (this.over || !this.started) return;
    this.time += dt;
    const z = this.zone;
    z.left -= dt;
    if (z.moving) { const k = clamp(1 - z.left / ZONES[z.i].move, 0, 1); z.x = z.sx + (z.nx - z.sx) * k; z.z = z.sz + (z.nz - z.sz) * k; z.r = z.sr + (z.nr - z.sr) * k; }
    if (z.left <= 0) {
      if (!z.moving) { Object.assign(z, { moving: true, left: ZONES[z.i].move, sx: z.x, sz: z.z, sr: z.r }); this.say({ t: 'zone', moving: true }); if (z.i < 4) this.airdrop(); }
      else if (z.i < ZONES.length - 1) { z.i++; z.moving = false; z.left = ZONES[z.i].wait; this.pickNext(); this.say({ t: 'zone', moving: false }); }
    }
    const last = this.planeAt()[2];
    for (const p of this.players.values()) {
      if (p.st === 'dead') continue;
      if (p.st === 'plane') { const [x, zz] = this.planeAt(); p.x = x; p.z = zz; if (last || (p.ai && this.time - 2 > p.ai.jump)) this.leave(p); continue; }
      if (p.reloading > 0 && (p.reloading -= dt) <= 0) { p.reloading = 0; const g = p.guns[p.slot]; if (g) { const a = GUNS[g.k].ammo, n = Math.min(GUNS[g.k].mag - g.mag, p.pack[a] ?? 0); g.mag += n; p.pack[a] -= n; if (!p.pack[a]) delete p.pack[a]; } this.changed(p); }
      if (p.act && (p.act.left -= dt) <= 0) this.finish(p, p.act);
      if (p.act?.kind === 'revive') { const q = this.players.get(p.act.id); if (!q || q.st !== 'down' || Math.hypot(q.x - p.x, q.z - p.z) > 3.5) this.stop(p); }
      if (p.boost > 0 && p.st === 'alive') { p.boost = Math.max(0, p.boost - dt * 0.9); p.hp = Math.min(100, p.hp + dt * 1.1); }
      const safe = Math.hypot(p.x - z.x, p.z - z.z) < z.r;
      if (p.st !== 'fall' && !safe) { p.hp -= ZONES[z.i].dps * dt; if (p.hp <= 0) this.hurt(p, 0.01, null, 'zone', 'zone'); }
      if (p.st === 'down') { const held = [...this.players.values()].some((q) => q.act?.kind === 'revive' && q.act.id === p.id); if (!held) p.down -= dt; if (p.down <= 0) this.kill(p, this.players.get(p.downBy), 'bleed'); continue; }
      if (p.ai && p.st !== 'dead') this.think(p, dt);
    }
    for (const g of [...this.nades]) {
      g.vy -= 14 * dt;
      const nx = g.x + g.vx * dt, nz = g.z + g.vz * dt;
      if (this.field.solid(nx, nz) && g.y < 9) { g.vx *= -0.35; g.vz *= -0.35; } else { g.x = nx; g.z = nz; }
      g.y += g.vy * dt;
      if (g.y < 0.08) { g.y = 0.08; g.vy = Math.abs(g.vy) * 0.3; g.vx *= 0.6; g.vz *= 0.6; }
      if ((g.fuse -= dt) > 0) continue;
      this.nades.splice(this.nades.indexOf(g), 1);
      this.say({ t: 'boom', id: g.id, x: g.x, y: g.y, z: g.z });
      const by = this.players.get(g.by);
      for (const q of [...this.players.values()]) { const d = Math.hypot(q.x - g.x, q.z - g.z); if (d < 9 && q.y < 8 && (q === by || q.team !== by?.team) && this.field.clear(g.x, g.z, q.x, q.z)) this.hurt(q, 130 * (1 - d / 9) ** 1.2, by, 'chest', 'nade'); }
    }
    for (const d of this.drops) if (!d.done && (d.y -= dt * 9) <= 0) { d.done = true; d.y = 0; const spread = () => [d.x + (this.rnd() - 0.5) * 3, d.z + (this.rnd() - 0.5) * 3]; this.put('awm', ...spread(), 1, { mag: 5, scope: 6 }); this.put('a300', ...spread(), 15); for (const k of ['vest3', 'helm3', 'bag3', 'aid', 'drink', 'nade']) this.put(k, ...spread()); this.say({ t: 'landed', id: d.id }); }
    if (this.time >= MATCH_SECONDS) {
      // Time is up: most players standing wins, then most kills
      const score = new Map();
      for (const p of this.alive()) score.set(p.team, (score.get(p.team) ?? 0) + 1000 + p.hp / 10);
      for (const p of this.players.values()) if (score.has(p.team)) score.set(p.team, score.get(p.team) + p.kills * 20);
      const best = [...score].sort((a, b) => b[1] - a[1]);
      best.forEach(([team], i) => { if (i) for (const p of this.players.values()) if (p.team === team) { p.place = i + 1; if (!p.bot && !p.told) { p.told = true; this.say({ to: p.id, t: 'end', place: i + 1, kills: p.kills, damage: Math.round(p.damage), time: MATCH_SECONDS, teams: this.nextTeam - 1 }); } } });
      this.win(best[0]?.[0]);
    }
  }
  airdrop() { const a = this.rnd() * 6.283, d = this.rnd() * this.zone.nr * 0.7, [x, z] = this.field.open(this.zone.nx + Math.cos(a) * d, this.zone.nz + Math.sin(a) * d); const c = { id: this.nextId++, x, y: 140, z, done: false }; this.drops.push(c); this.say({ t: 'airdrop', id: c.id, x, y: c.y, z }); }

  // ---- Bots
  think(p, dt) {
    const a = p.ai, f = this.field;
    if (p.st === 'fall') {
      const lead = this.players.get(a.lead);
      if (!a.land) { const g = lead && lead.st !== 'dead' && lead.st !== 'plane' ? [lead.x, lead.z] : [p.x + this.plane.dx * 30 + (this.rnd() - 0.5) * 120, p.z + this.plane.dz * 30 + (this.rnd() - 0.5) * 120]; a.land = f.open(...g); }
      const d = Math.hypot(a.land[0] - p.x, a.land[1] - p.z) || 1, v = Math.min(18, d);
      p.x += ((a.land[0] - p.x) / d) * v * dt; p.z += ((a.land[1] - p.z) / d) * v * dt;
      p.y -= (p.y > 80 ? 40 : 9) * dt;
      p.yaw = Math.atan2(-(a.land[0] - p.x), -(a.land[1] - p.z));
      if (p.y <= 0) { p.y = 0; p.st = 'alive'; a.land = null; [p.x, p.z] = f.open(p.x, p.z); }
      return;
    }
    a.think -= dt;
    a.seen = Math.max(0, a.seen - dt);
    const s = this.skill, z = this.zone;
    if (a.think <= 0) {
      a.think = 0.35 + this.rnd() * 0.2;
      // Look for the nearest enemy in sight
      let foe = null, near = s.see * (p.hp < 30 ? 0.6 : 1);
      for (const q of this.players.values()) {
        if (q.team === p.team || (q.st !== 'alive' && q.st !== 'down')) continue;
        // Real players get a moment to find a weapon, unless they start the fight
        if (!q.bot && this.time - (q.landedAt ?? 0) < 20 && q.lastShot < (q.landedAt ?? 0)) continue;
        const d = Math.hypot(q.x - p.x, q.z - p.z) * (q.st === 'down' ? 1.8 : 1) * (q.stance ? 1.35 : 1) * (q.id === p.lastHurt ? 0.5 : 1);
        const facing = Math.abs(turn(p.yaw, Math.atan2(-(q.x - p.x), -(q.z - p.z)))) < 1.35 || d < 14 || q.id === p.lastHurt || this.time - q.lastShot < 1.2;
        if (d < near && facing && f.clear(p.x, p.z, q.x, q.z)) { near = d; foe = q; }
      }
      if (foe && foe !== a.foe) a.seen = (s.react * (0.7 + this.rnd() * 0.8)) / a.skill;
      a.foe = foe;
      if (!foe) this.plan(p);
      // Help yourself to whatever lies underfoot
      for (const it of this.loot.values()) if (Math.hypot(it.x - p.x, it.z - p.z) < 2.6 && this.wants(p, it)) { this.pick(p, it.id); break; }
    }
    if (a.foe && (a.foe.st === 'dead' || a.foe.gone)) a.foe = null;
    if (a.foe) return this.fight(p, dt);
    p.aim = 0;
    const g = p.guns[p.slot];
    if (g && g.mag < GUNS[g.k].mag * 0.5) this.reload(p);
    if (p.act) { p.v = 0; p.stance = 1; return; }
    p.stance = 0;
    this.walk(p, dt, Math.hypot(p.x - z.x, p.z - z.z) > z.r * 0.95 || a.hurry ? 6.3 : 4.6);
  }
  wants(p, it) {
    const gun = GUNS[it.k];
    if (gun) return gun.kind !== 'pistol' && (!p.guns[0] || (!p.guns[1] && p.guns[0].k !== it.k));
    const i = ITEMS[it.k];
    if (i.gear) return p[i.gear] < i.level;
    if (it.k[0] === 'x') return p.guns.some((g, s) => g && s < 2 && g.scope < +it.k[1] && GUNS[g.k].kind !== 'shotgun');
    if (it.k[0] === 'a' && it.k !== 'aid') return p.guns.some((g) => g && GUNS[g.k].ammo === it.k) && (p.pack[it.k] ?? 0) < 150 && this.load(p) < CAPACITY[p.bag] - 10;
    return (p.pack[it.k] ?? 0) < (it.k === 'bandage' ? 10 : 3) && this.load(p) < CAPACITY[p.bag] - 14;
  }
  plan(p) {
    const a = p.ai, z = this.zone;
    a.hurry = false;
    if (p.act) return;
    // Best gun in hand
    const order = [0, 1, 2].filter((i) => p.guns[i] && (p.guns[i].mag > 0 || p.pack[GUNS[p.guns[i].k].ammo] > 0));
    if (order.length && order[0] !== p.slot) { p.slot = order[0]; p.reloading = 0; }
    const help = this.nearHelp(p);
    if (help) { this.begin(p, help.kind, { revive: 8, tag: 4, recall: 8 }[help.kind], { id: help.id }); return; }
    if (p.hp < 60 && p.pack.aid) return this.use(p, 'aid');
    if (p.hp < 60 && p.pack.bandage) return this.use(p, 'bandage');
    const go = (x, zz, hurry) => { a.hurry = hurry; if (!a.goal || Math.hypot(a.goal[0] - x, a.goal[1] - zz) > 12) { a.goal = [x, zz]; a.path = this.field.clear(p.x, p.z, x, zz) ? [[x, zz]] : this.field.route(p.x, p.z, x, zz); } };
    const hurt = this.mates(p).find((q) => q.st === 'down' && Math.hypot(q.x - p.x, q.z - p.z) < 90);
    if (hurt) { a.goal = null; return go(hurt.x, hurt.z, true); }
    if (p.tags.length && this.time < RECALL_UNTIL - 40) { const t = [...this.field.towers].sort((u, w) => Math.hypot(u[0] - p.x, u[1] - p.z) - Math.hypot(w[0] - p.x, w[1] - p.z))[0]; if (t && Math.hypot(t[0] - p.x, t[1] - p.z) < 350) return go(t[0], t[1], true); }
    const out = Math.hypot(p.x - z.nx, p.z - z.nz);
    if (out > z.nr * 0.85 && (z.moving || z.left < out / 4 + 15)) { const k = (z.nr * 0.5) / out, [x, zz] = this.field.open(z.nx + (p.x - z.nx) * k, z.nz + (p.z - z.nz) * k); return go(x, zz, true); }
    const lead = this.players.get(a.lead);
    if (lead && lead.st !== 'dead' && Math.hypot(lead.x - p.x, lead.z - p.z) > 22) { a.goal = null; return go(...this.field.open(lead.x + (this.rnd() - 0.5) * 8, lead.z + (this.rnd() - 0.5) * 8), Math.hypot(lead.x - p.x, lead.z - p.z) > 45); }
    if (a.path.length) return;
    let best = null, d = p.guns[0] ? 45 : 110;
    for (const it of this.loot.values()) { const q = Math.hypot(it.x - p.x, it.z - p.z); if (q < d && q > 2 && this.wants(p, it)) { d = q; best = it; } }
    if (best) return go(best.x, best.z, false);
    const n = this.field.nodes[Math.floor(this.rnd() * this.field.nodes.length)];
    const r = Math.hypot(n[0] - z.nx, n[1] - z.nz);
    if (r < z.nr && Math.hypot(n[0] - p.x, n[1] - p.z) < 260) go(n[0], n[1], false);
  }
  walk(p, dt, v) {
    const a = p.ai;
    while (a.path.length && Math.hypot(a.path[0][0] - p.x, a.path[0][1] - p.z) < 1.6) a.path.shift();
    if (!a.path.length) { p.v = 0; a.goal = null; return; }
    const [x, z] = a.path[0], d = Math.hypot(x - p.x, z - p.z) || 1;
    p.yaw += turn(p.yaw, Math.atan2(-(x - p.x), -(z - p.z))) * Math.min(1, dt * 7);
    if (!this.step(p, ((x - p.x) / d) * v * dt, ((z - p.z) / d) * v * dt)) { a.stuck += dt; if (a.stuck > 1.2) { a.stuck = 0; a.path = this.field.route(p.x, p.z, ...(a.goal ?? [x, z])); const n = this.field.nearest(p.x, p.z); if (n >= 0 && this.field.solid(p.x, p.z)) [p.x, p.z] = this.field.nodes[n]; } } else a.stuck = Math.max(0, a.stuck - dt);
    p.v = v;
  }
  step(p, dx, dz) {
    const f = this.field, free = (x, z) => !f.solid(x, z) || f.solid(p.x, p.z);
    if (free(p.x + dx, p.z + dz)) { p.x += dx; p.z += dz; return true; }
    if (free(p.x + dx, p.z)) { p.x += dx; return Math.abs(dx) > Math.abs(dz) * 0.4; }
    if (free(p.x, p.z + dz)) { p.z += dz; return Math.abs(dz) > Math.abs(dx) * 0.4; }
    return false;
  }
  fight(p, dt) {
    const a = p.ai, q = a.foe, s = this.skill, d = Math.hypot(q.x - p.x, q.z - p.z);
    p.act = null;
    p.yaw += turn(p.yaw, Math.atan2(-(q.x - p.x), -(q.z - p.z))) * Math.min(1, dt * 9);
    p.pitch = Math.atan2(q.y - p.y, d);
    p.aim = 1;
    const g = p.guns[p.slot], gun = g && GUNS[g.k];
    a.sideT -= dt;
    if (a.sideT <= 0) { a.sideT = 0.5 + this.rnd() * 1.1; a.side = [-1, 1, 0][Math.floor(this.rnd() * 3)]; p.stance = d > 35 && this.rnd() < 0.5 ? 1 : 0; }
    const ux = (q.x - p.x) / (d || 1), uz = (q.z - p.z) / (d || 1), want = gun?.kind === 'shotgun' ? 12 : 30, ahead = d > want * 1.6 ? 0.7 : d < want * 0.4 ? -0.5 : 0, v = p.stance ? 1.6 : 3.4;
    this.step(p, (-uz * a.side + ux * ahead) * v * dt, (ux * a.side + uz * ahead) * v * dt);
    p.v = a.side || ahead ? v : 0;
    if (!g || p.reloading) return;
    if (g.mag <= 0) { if (p.pack[gun.ammo] > 0) this.reload(p); else { const o = [0, 1, 2].find((i) => p.guns[i]?.mag > 0); if (o !== undefined) p.slot = o; } return; }
    if (a.seen > 0 || this.time - p.lastShot < gun.rate || d > gun.range) return;
    if (a.burst <= 0) { a.burst = gun.auto ? 3 + Math.floor(this.rnd() * 6) : 1; a.seen = gun.auto ? 0.25 + this.rnd() * 0.5 : gun.rate * 0.3; return; }
    a.burst--;
    p.lastShot = this.time;
    g.mag--;
    const dy = (q.y + (q.st === 'down' ? 0.5 : q.stance ? 0.9 : 1.25) - p.y - 1.45) / (d || 1);
    this.say({ t: 'shot', id: p.id, k: g.k, d: [+(ux + (this.rnd() - 0.5) * 0.04).toFixed(3), +(dy + (this.rnd() - 0.5) * 0.03).toFixed(3), +(uz + (this.rnd() - 0.5) * 0.04).toFixed(3)] });
    const reach = clamp(1.15 - d / (gun.kind === 'sniper' ? 320 : gun.kind === 'shotgun' ? 34 : 130), 0.06, 1);
    if (this.rnd() < s.acc * a.skill * reach * (q.v > 5 ? 0.6 : q.v > 2 ? 0.8 : 1) * (q.stance ? 0.8 : 1)) {
      const zone = this.rnd() < 0.1 + s.acc * 0.15 ? 'head' : this.rnd() < 0.3 ? 'limb' : 'chest';
      this.hurt(q, this.worth(gun, d, zone) * (gun.pellets > 1 ? 1 + this.rnd() * 3.5 : 1), p, zone, g.k);
      // Shot at from nowhere: turn and answer
      if (q.ai && !q.ai.foe) { q.ai.foe = p; q.ai.seen = s.react; }
    }
  }
  /** What one player needs to know right now */
  view(p) {
    const list = [], r1 = (v) => Math.round(v * 100) / 100;
    for (const q of this.players.values()) {
      if (q === p || q.st === 'dead' || q.st === 'plane') continue;
      if (q.team !== p.team && Math.hypot(q.x - p.x, q.z - p.z) > 380) continue;
      list.push([q.id, r1(q.x), r1(q.y), r1(q.z), r1(q.yaw), r1(q.pitch), q.stance, { fall: 1, alive: 2, down: 3 }[q.st], q.guns[q.slot]?.k ?? '', r1(q.v), q.aim | (q.reloading ? 2 : 0) | (q.act ? 4 : 0), q.helm * 16 + q.vest * 4 + q.bag]);
    }
    const z = this.zone, mates = this.mates(p).map((q) => [q.id, Math.round(q.hp), q.st, q.kills, Math.round(q.down)]);
    return { t: 's', T: r1(this.time), hp: r1(p.hp), st: p.st, down: Math.round(p.down), boost: Math.round(p.boost), rl: r1(p.reloading), act: p.act && [p.act.kind, r1(p.act.left), p.act.total], kills: p.kills, x: p.x, y: p.y, z: p.z, p: list, mates, zone: [z.x, z.z, z.r, z.nx, z.nz, z.nr, z.i, z.moving ? 1 : 0, Math.ceil(z.left)].map(r1), alive: this.alive().length, drops: this.drops.map((d) => [d.id, d.x, r1(d.y), d.z]), plane: this.planeAt().slice(0, 2).map(r1), help: p.bot ? null : this.nearHelp(p)?.kind ?? null };
  }
  /** Takes the waiting messages for one player */
  static pick(out, p) { return out.filter((m) => m.to === undefined || m.to === p.id); }
}
