import { MAT, MeshBuilder, rgb, RGB, shade } from './meshBuilder';

/**
 * Temples, stupas and public landmarks. Positions and footprints come from OpenStreetMap; heights from published
 * figures where there are any (Nyatapola 33 m, Pashupatinath 23.6 m, Dharahara 72 m, Boudhanath about 40 m).
 */
const C = {
  brick: rgb('#fff0e4'), brickDark: rgb('#b9a294'), stone: rgb('#9c9181'), stoneDark: rgb('#746a5d'),
  pale: rgb('#cfc8ba'), white: rgb('#d9d5ca'), timber: rgb('#3d2316'),
  tile: rgb('#ffe9da'), wood: rgb('#a98a76'), strut: rgb('#c9a890'), cloth: rgb('#a5161c'), gold: rgb('#f2b632'), dark: rgb('#18110e'), cream: rgb('#efe3c4'),
  maroon: rgb('#6d2420'), red: rgb('#a8322a'), green: rgb('#4f7d4a')
};
const FLAGS: RGB[] = ['#2f5597', '#e6e2d6', '#a8322a', '#3d7a4e', '#d0a02e'].map(rgb);

export interface PagodaSpec {
  id: string;
  x: number;
  z: number;
  base: number;
  baseD?: number;
  core: number;
  tiers: number;
  height: number;
  plinths?: number;
  plinthH?: number;
  rot?: number;
  gilt?: boolean;
}

export interface MonumentSample {
  /** Exact walkable elevation at (x, z) on the stair ramp or terrace */
  floorY: number;
  /** True when the player is legitimately standing on a stair or open upper terrace */
  onClimbable: boolean;
  /** True anywhere inside the pagoda's outer footprint (stairs + plinths + guardians) */
  inFootprint: boolean;
  /** True when (x, z) hits a solid plinth wall, stair cheek, guardian pedestal, or sanctum core */
  blocked: boolean;
}

export function getPagodaMetrics(o: { base: number; baseD?: number; core: number; plinths?: number; plinthH?: number }) {
  const plinths = o.plinths ?? 2;
  const ph = o.plinthH ?? 0.7;
  const baseD = o.baseD ?? o.base;
  const topY = plinths * ph;
  const foot = baseD / 2 + Math.min(1.6, topY * 0.35);
  const head = Math.min(baseD / 2, o.core * 0.725) - 0.2;
  const sw = Math.min(3.4, o.core * 0.42);
  return { plinths, ph, baseD, topY, foot, head, sw };
}

export interface Footprint { pts: number[] }
const square = (x: number, z: number, w: number, d: number, rot: number): Footprint => {
  const c = Math.cos(rot), s = Math.sin(rot);
  return { pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [x + (a * w * c) / 2 + (b * d * s) / 2, z - (a * w * s) / 2 + (b * d * c) / 2]) };
};
const circle = (x: number, z: number, r: number): Footprint => ({ pts: Array.from({ length: 16 }, (_, i) => [x + Math.cos((i / 8) * Math.PI) * r, z + Math.sin((i / 8) * Math.PI) * r]).flat() });

/**
 * One roof of a pagoda: steeper towards the top and turned up a little at the corners, with a board along the
 * eave, ridges down the corners and, on the great temples, a pleated red cloth and small bells under the edge.
 */
function roof(m: MeshBuilder, x: number, y: number, z: number, o: { eave: number; top: number; rise: number; rot: number; col: RGB; mat: number; fine: boolean; cloth: boolean }) {
  const U = o.fine ? 10 : 4, W = o.fine ? 4 : 2;
  const lift = o.eave * 0.028;
  const point = (side: number, u: number, v: number, out = 0, up = 0): [number, number, number] => {
    const half = (o.eave + (o.top - o.eave) * v) / 2 + out, a = o.rot + (side * Math.PI) / 2;
    const h = o.rise * (0.72 * v + 0.28 * v * v) + lift * (1 - v) ** 3 * Math.abs(u) ** 5 + up;
    return [x + Math.sin(a) * half + Math.cos(a) * half * u, y + h, z + Math.cos(a) * half - Math.sin(a) * half * u];
  };
  const M = 2.3;
  for (let s = 0; s < 4; s++) {
    for (let j = 0; j < W; j++) for (let i = 0; i < U; i++) {
      const u0 = (i / U) * 2 - 1, u1 = ((i + 1) / U) * 2 - 1, v0 = j / W, v1 = (j + 1) / W;
      const len = Math.hypot((o.eave - o.top) / 2, o.rise) / M, wide = o.eave / 2 / M;
      m.quad(point(s, u0, v0), point(s, u1, v0), point(s, u1, v1), point(s, u0, v1), [u0 * wide, v0 * len, u1 * wide, v1 * len], o.col, o.mat);
    }
    for (let i = 0; i < U; i++) {
      const u0 = (i / U) * 2 - 1, u1 = ((i + 1) / U) * 2 - 1;
      m.quad(point(s, u0, 0, 0.04, -0.2), point(s, u1, 0, 0.04, -0.2), point(s, u1, 0, 0.04, 0.05), point(s, u0, 0, 0.04, 0.05), [u0 * 3, 0, u1 * 3, 0.2], C.wood, MAT.wood);
    }
    // Ridge down the corner
    const hw = 0.13;
    for (let j = 0; j < W; j++) {
      const a = point(s, 1, j / W, 0, 0.16), b = point(s, 1, (j + 1) / W, 0, 0.16), p = point(s, 1 - hw / (o.eave / 4), j / W), q = point(s, 1 - hw / (o.eave / 4), (j + 1) / W);
      const r = point((s + 1) % 4, -1 + hw / (o.eave / 4), j / W), t = point((s + 1) % 4, -1 + hw / (o.eave / 4), (j + 1) / W);
      m.quad(p, a, b, q, [0, 0, 0.2, 0.6], shade(o.col, 0.8), o.mat);
      m.quad(a, r, t, b, [0, 0, 0.2, 0.6], shade(o.col, 0.8), o.mat);
    }
    if (!o.cloth) continue;
    const folds = Math.round(o.eave * 1.6);
    for (let i = 0; i < folds; i++) {
      const u0 = (i / folds) * 2 - 1, u1 = ((i + 1) / folds) * 2 - 1, a = i % 2 ? 0.06 : -0.06;
      const p = point(s, u0, 0, -0.14 - a, -0.62), q = point(s, u1, 0, -0.14 + a, -0.62), r = point(s, u1, 0, -0.14, -0.14), t = point(s, u0, 0, -0.14, -0.14);
      const g0 = point(s, u0, 0, -0.13 - a, -0.7), g1 = point(s, u1, 0, -0.13 + a, -0.7);
      m.quad(p, q, r, t, [0, 0, 1, 1], shade(C.cloth, i % 2 ? 1 : 0.8), MAT.plain);
      m.quad(q, p, t, r, [0, 0, 1, 1], shade(C.cloth, 0.6), MAT.plain);
      m.quad(g0, g1, q, p, [0, 0, 1, 1], C.gold, MAT.plain);
    }
    for (let i = 0; i <= 8; i++) { const p = point(s, (i / 8) * 1.92 - 0.96, 0, 0, -0.52); m.lathe(p[0], p[1], p[2], [[0.11, 0], [0.085, 0.12], [0.03, 0.2], [0.012, 0.34]], 5, C.gold, MAT.gold); }
  }
}

/** Newar multi-roofed temple. `height` is ground to pinnacle; proportions follow from it. */
export function pagoda(m: MeshBuilder, x: number, z: number, o: { base: number; baseD?: number; core: number; tiers: number; height: number; plinths?: number; rot?: number; gilt?: boolean; plinthH?: number }): Footprint {
  const rot = o.rot ?? 0;
  const { plinths, ph, baseD, topY, foot, head, sw } = getPagodaMetrics(o);
  for (let i = 0; i < plinths; i++) {
    const k = plinths === 1 ? 0 : i / (plinths - 1);
    const shrink = (v: number) => v + (Math.min(v, o.core * 1.45) - v) * k;
    const tw = shrink(o.base), td = shrink(baseD);
    m.block(x, i * ph, z, tw, ph, td, rot, i % 2 === 0 ? C.brick : shade(C.brick, 0.94), MAT.brick, { capCol: C.stoneDark, capMat: MAT.plain });
    // Subtle dark cornice lip along each brick plinth edge for depth and clarity
    m.block(x, (i + 1) * ph - 0.14, z, tw + 0.16, 0.14, td + 0.16, rot, C.stoneDark, MAT.plain, { capCol: C.stone, capMat: MAT.plain });
  }
  let y = topY;
  // Stair up the front, the +z side before turning (shared metrics with collision/height sampling)
  const fx = Math.sin(rot), fz = Math.cos(rot);
  const steps = Math.max(1, Math.round(y / 0.28));
  const stepDepth = (foot - head) / steps;
  for (let i = 0; i < steps; i++) {
    const d = foot + ((head - foot) * (i + 0.5)) / steps;
    const stepTop = (y * (i + 1)) / steps;
    const col = i % 2 === 0 ? shade(C.stone, 0.92) : C.stoneDark;
    m.block(x + fx * d, 0, z + fz * d, sw, stepTop, stepDepth + 0.03, rot, col, MAT.plain, { capCol: shade(C.stone, 1.04), capMat: MAT.plain });
    // Dark riser edge line so individual steps read crisply in sunlight
    m.block(x + fx * (d + stepDepth * 0.48), stepTop - 0.06, z + fz * (d + stepDepth * 0.48), sw + 0.02, 0.06, 0.05, rot, C.stoneDark, MAT.plain);
  }
  // Stepped brick cheek walls flanking the stair treads
  for (const side of [-1, 1]) {
    for (let i = 0; i < plinths; i++) {
      const segD = (foot - head) / plinths;
      const d = foot - segD * (i + 0.5);
      const px = x + fx * d + fz * side * (sw / 2 + 0.18), pz = z + fz * d - fx * side * (sw / 2 + 0.18);
      m.block(px, 0, pz, 0.36, (i + 1) * ph * 0.92 + 0.18, segD + 0.08, rot, C.brickDark, MAT.brick, { capCol: C.stone, capMat: MAT.plain });
    }
  }
  // Pedestals for the guardians of the great temples. The statues themselves are in src/scene/TempleGuardians.tsx.
  if (plinths >= 3) for (let i = 1; i <= plinths; i++) {
    const d = foot + (head - foot) * ((i - 0.35) / plinths);
    for (const side of [-1, 1]) {
      const px = x + fx * d + fz * side * (sw / 2 + 0.78), pz = z + fz * d - fx * side * (sw / 2 + 0.78), top = (i - 1) * ph;
      m.block(px, top, pz, 1.12, 0.18, 1.42, rot, C.stoneDark, MAT.plain);
      m.block(px, top + 0.18, pz, 0.96, ph * 0.52, 1.24, rot, C.brick, MAT.brick);
      m.block(px, top + ph * 0.7, pz, 1.08, 0.14, 1.36, rot, C.stone, MAT.plain);
    }
  }

  const spire = o.height * 0.075;
  const body = o.height - y - spire;
  let share = 0;
  for (let t = 0; t < o.tiers; t++) share += 1 - t * 0.1;
  for (let t = 0; t < o.tiers; t++) {
    const part = (body / share) * (1 - t * 0.1);
    const w = o.core * (1 - t * (0.62 / o.tiers));
    const wall = part * (t === 0 ? 0.56 : 0.44);
    const last = t === o.tiers - 1;
    const great = o.core > 7;
    m.block(x, y, z, w, wall, w, rot, C.brick, MAT.brick, { cap: false });
    const c = Math.cos(rot), q = Math.sin(rot);
    const eave = w * (last ? 1.95 : 1.75);
    for (let s = 0; s < 4; s++) {
      const a = rot + (s * Math.PI) / 2;
      const nx = Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
      const at = (along: number, up: number, out: number): [number, number, number] => [x + nx * (w / 2 + out) + tx * along, y + up, z + nz * (w / 2 + out) + tz * along];
      const put = (along: number, up: number, out: number, bw: number, bh: number, bd: number, col: RGB, mat: number) => { const p = at(along, up, out); m.block(p[0], p[1], p[2], bw, bh, bd, a, col, mat, { m: 1.1 }); };
      if (t === 0) {
        // Triple door in a carved frame under a gilt torana
        const dw = w * 0.34, dh = wall * 0.66;
        put(0, 0, 0.1, dw * 1.5, dh * 1.08, 0.3, C.wood, MAT.wood);
        for (const k of [-1, 0, 1]) put(k * dw * 0.46, 0.12, 0.24, dw * 0.36, dh * (k ? 0.72 : 0.84), 0.12, k ? C.strut : C.gold, k ? MAT.wood : MAT.gold);
        put(0, dh * 1.08, 0.2, dw * 1.7, 0.16, 0.5, C.wood, MAT.wood);
        if (great) for (let k = 0; k < 7; k++) { const b0 = (k / 7) * Math.PI, b1 = ((k + 1) / 7) * Math.PI, R = dw * 0.56; m.face(at(0, dh * 1.1, 0.34), at(Math.cos(b0) * R, dh * 1.1 + Math.sin(b0) * R * 0.8, 0.3), at(Math.cos(b1) * R, dh * 1.1 + Math.sin(b1) * R * 0.8, 0.3), C.gold, MAT.gold); }
        // Carved columns of the walk around the shrine
        if (great) { for (let k = 0; k < 6; k++) { const p = at((k / 5 - 0.5) * (w + 0.9), 0, 0.45); m.lathe(p[0], p[1], p[2], [[0.2, 0], [0.2, 0.3], [0.13, 0.5], [0.15, wall * 0.5], [0.12, wall * 0.72], [0.26, wall * 0.84]], 7, C.wood, MAT.wood); } put(0, wall * 0.84, 0.45, w + 1.5, 0.22, 0.34, C.wood, MAT.wood); }
      } else for (const k of great ? [-1, 0, 1] : [0]) {
        const ww = w * (great ? (k ? 0.17 : 0.26) : 0.42), wh = wall * 0.5;
        put(k * w * 0.3, wall * 0.14, 0.05, ww * 1.35, wh, 0.2, C.wood, MAT.wood);
        put(k * w * 0.3, wall * 0.2, 0.14, ww * 0.72, wh * 0.72, 0.1, k ? C.dark : C.gold, k ? MAT.plain : MAT.gold);
      }
      // Slanted struts carved with gods, painted under the eaves
      const reach = (eave - w) * 0.34, n = great ? 4 : 2, hw = 0.1 + w * 0.008;
      for (let k = -n; k <= n; k++) {
        const along = (k / n) * w * 0.47, up = t === 0 ? 0.68 : 0.56, col = great && k % 2 ? rgb('#b98a5a') : C.strut;
        m.quad(at(along - hw, wall * up, 0.03), at(along + hw, wall * up, 0.03), at(along + hw, wall * 1.01, reach), at(along - hw, wall * 1.01, reach), [0, 0, 0.3, 1], col, MAT.wood);
        m.quad(at(along + hw, wall * up, 0.03), at(along - hw, wall * up, 0.03), at(along - hw, wall * 1.01, reach - 0.06), at(along + hw, wall * 1.01, reach - 0.06), [0, 0, 0.3, 1], C.wood, MAT.wood);
      }
    }
    m.block(x, y + wall - 0.28, z, w + 0.36, 0.28, w + 0.36, rot, C.wood, MAT.wood, { m: 1.4 });
    y += wall;
    const rise = part - wall;
    const mat = o.gilt ? MAT.gold : MAT.tile;
    const col = o.gilt ? C.gold : shade(C.tile, 0.92 + (t % 2) * 0.08);
    // Underside of boards, visible from the street
    const e = eave / 2;
    const under = (a: number, b: number): readonly [number, number, number] => [x + a * c + b * q, y - 0.1, z - a * q + b * c];
    m.quad(under(-e, -e), under(e, -e), under(e, e), under(-e, e), [0, 0, eave / 2, eave / 2], C.wood, MAT.wood);
    roof(m, x, y, z, { eave, top: last ? 0.5 : w * 0.72, rise, rot, col, mat, fine: great, cloth: great && !o.gilt });
    y += last ? rise : rise * 0.92;
  }
  m.lathe(x, y - 0.1, z, [[0.45, 0], [0.5, spire * 0.25], [0.2, spire * 0.45], [0.28, spire * 0.6], [0.02, spire + 0.1]], 10, C.gold, MAT.gold);
  return square(x, z, o.base, baseD, rot);
}

/** The two-storey timber pavilion on Taumadhi Square, where visitors sit above the crowd and look at Nyatapola */
function pavilion(m: MeshBuilder, x: number, z: number, rot: number): Footprint {
  const c = Math.cos(rot), q = Math.sin(rot), W = 8.4, H = 3.5;
  const at = (a: number, b: number): [number, number] => [x + a * c + b * q, z - a * q + b * c];
  const put = (a: number, y: number, b: number, w: number, h: number, d: number, col: RGB, mat: number) => { const [px, pz] = at(a, b); m.block(px, y, pz, w, h, d, rot, col, mat, { m: 1.3 }); };
  put(0, 0, 0, W + 1.2, 0.5, W + 1.2, C.stone, MAT.plain);
  put(0, 0.5, 0, W - 2.6, H - 0.5, W - 2.6, C.brick, MAT.brick);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, nx = Math.round(Math.sin(a)), nz = Math.round(Math.cos(a));
    const side = (along: number, out: number): [number, number] => [nx * out + nz * along, nz * out - nx * along];
    const wall = (along: number, y: number, out: number, w: number, h: number, d: number, col: RGB, mat: number) => { const [p, r] = side(along, out); put(p, y, r, nz ? w : d, h, nz ? d : w, col, mat); };
    for (let k = 0; k < 5; k++) {
      const [p, r] = side((k / 4 - 0.5) * (W - 0.4), W / 2 - 0.2);
      const [px, pz] = at(p, r);
      m.lathe(px, 0.5, pz, [[0.19, 0], [0.19, 0.3], [0.12, 0.45], [0.14, 1.7], [0.1, 2.5], [0.3, 3]], 7, C.wood, MAT.wood);
      m.lathe(px, H + 0.3, pz, [[0.13, 0], [0.1, 1.1], [0.11, 2], [0.24, 2.45]], 6, C.wood, MAT.wood);
    }
    wall(0, 0.5, W / 2 - 1.32, 1.5, 2.2, 0.16, C.wood, MAT.wood);
    for (const k of [-2, 2]) wall(k, 1.1, W / 2 - 1.3, 1.2, 1.3, 0.14, C.wood, MAT.wood);
    // Gallery: rail with turned bars, and a carved band below it
    wall(0, H - 0.1, W / 2, W + 0.3, 0.42, 0.24, C.wood, MAT.wood);
    wall(0, H + 1.1, W / 2, W + 0.2, 0.1, 0.12, C.wood, MAT.wood);
    for (let k = 0; k < 26; k++) wall(((k + 0.5) / 26 - 0.5) * W, H + 0.3, W / 2, 0.06, 0.82, 0.06, C.strut, MAT.wood);
  }
  put(0, H, 0, W, 0.3, W, C.wood, MAT.wood);
  put(0, H + 0.3, 0, 1.6, 2.5, 1.6, C.brick, MAT.brick);
  const y = H + 2.75;
  put(0, y - 0.16, 0, W + 2.4, 0.1, W + 2.4, C.wood, MAT.wood);
  roof(m, x, y, z, { eave: W + 3.2, top: 3.4, rise: 2.5, rot, col: C.tile, mat: MAT.tile, fine: true, cloth: true });
  put(0, y + 2.3, 0, 3, 1.1, 3, C.wood, MAT.wood);
  roof(m, x, y + 3.3, z, { eave: 5, top: 0.3, rise: 1.9, rot, col: C.tile, mat: MAT.tile, fine: true, cloth: false });
  m.lathe(x, y + 5.1, z, [[0.24, 0], [0.28, 0.2], [0.1, 0.45], [0.14, 0.6], [0.02, 1.2]], 8, C.gold, MAT.gold);
  return square(x, z, W + 0.6, W + 0.6, rot);
}

/** Buddhist stupa: terraces, whitewashed dome, painted eyes and the thirteen gilt rings. */
export function stupa(m: MeshBuilder, x: number, z: number, o: { dome: number; height: number; terraces?: number[]; terraceH?: number; rot?: number; flags?: boolean }): Footprint {
  const rot = o.rot ?? 0;
  const th = o.terraceH ?? 0.8;
  const terraces = o.terraces ?? [];
  terraces.forEach((w, i) => {
    // Each terrace is a square with a projecting middle on every side, which gives the twenty-cornered mandala plan
    m.block(x, i * th, z, w * 0.84, th, w * 0.84, rot, C.white, MAT.plain);
    m.block(x, i * th, z, w, th * 0.995, w * 0.5, rot, C.white, MAT.plain);
    m.block(x, i * th, z, w * 0.5, th * 0.995, w, rot, C.white, MAT.plain);
  });
  let y = terraces.length * th;
  const R = o.dome;
  const drum = R * 0.16;
  m.lathe(x, y, z, [[R * 1.06, 0], [R * 1.06, drum * 0.7], [R, drum]], 40, C.white, MAT.plain);
  const arc: [number, number][] = Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * 1.42; return [R * Math.cos(a), drum + R * 0.86 * Math.sin(a)]; });
  m.lathe(x, y, z, arc, 40, C.white, MAT.plain);
  // Saffron wash thrown in a lotus pattern
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const at = (t: number, da: number, lift = 1.004): readonly [number, number, number] => { const q = t * 1.42; const r = R * Math.cos(q) * lift + 0.02; return [x + Math.cos(a + da) * r, y + drum + R * 0.86 * Math.sin(q) * lift + 0.02, z + Math.sin(a + da) * r]; };
    m.face(at(0.42, -0.05), at(0.66, 0), at(0.42, 0.05), rgb('#d9a441'), MAT.plain);
  }
  y += drum + R * 0.86 * Math.sin(1.42);
  const rest = o.height - y;
  const cube = Math.min(R * 0.42, rest * 0.42);
  m.block(x, y - 0.3, z, cube * 1.15, cube * 0.95 + 0.3, cube * 1.15, rot, C.cream, MAT.eyes, { m: cube * 1.15, capCol: C.gold, capMat: MAT.gold });
  y += cube * 0.95;
  m.block(x, y, z, cube * 1.4, cube * 0.1, cube * 1.4, rot, C.gold, MAT.gold);
  const spire = o.height - y;
  for (let i = 0; i < 13; i++) { const k = 1 - i / 13.5; m.block(x, y + cube * 0.1 + (spire * 0.66 * i) / 13, z, cube * 0.95 * k, (spire * 0.66) / 15, cube * 0.95 * k, rot, C.gold, MAT.gold); }
  const u = y + cube * 0.1 + spire * 0.66;
  m.lathe(x, u, z, [[0.05, 0], [cube * 0.4, 0.05], [cube * 0.34, spire * 0.06], [cube * 0.1, spire * 0.08], [0.12, spire * 0.24]], 14, C.gold, MAT.gold);
  if (o.flags) {
    const reach = (terraces[0] ?? R * 2.6) * 0.5;
    for (let k = 0; k < 16; k++) {
      const a = rot + (k / 16) * Math.PI * 2 + 0.1;
      const n = Math.round(reach * 1.3);
      for (let i = 1; i < n; i++) {
        const t = i / n;
        const px = x + Math.cos(a) * reach * t, pz = z + Math.sin(a) * reach * t;
        const py = u + (4 - u) * t - Math.sin(t * Math.PI) * reach * 0.07;
        const dx = Math.cos(a) * 0.24, dz = Math.sin(a) * 0.24, c = FLAGS[i % 5];
        m.quad([px - dx, py - 0.42, pz - dz], [px + dx, py - 0.42, pz + dz], [px + dx, py, pz + dz], [px - dx, py, pz - dz], [0, 0, 1, 1], c, MAT.plain);
        m.quad([px + dx, py - 0.42, pz + dz], [px - dx, py - 0.42, pz - dz], [px - dx, py, pz - dz], [px + dx, py, pz + dz], [0, 0, 1, 1], c, MAT.plain);
      }
    }
  }
  return terraces.length ? square(x, z, terraces[0] * 0.92, terraces[0] * 0.92, rot) : circle(x, z, R * 1.1);
}

/** Stone tower temple in the North Indian style, with pavilions around the upper floors */
function shikhara(m: MeshBuilder, x: number, z: number, o: { base: number; height: number; rot: number; col: RGB }): Footprint {
  const { base: b, height: h, rot, col } = o;
  m.block(x, 0, z, b, h * 0.06, b, rot, shade(col, 0.85), MAT.plain);
  let y = h * 0.06;
  for (let t = 0; t < 3; t++) {
    const w = b * (0.82 - t * 0.17), fh = h * (0.15 - t * 0.015);
    m.block(x, y, z, w * 0.66, fh, w * 0.66, rot, col, MAT.plain);
    const c = Math.cos(rot), s = Math.sin(rot);
    for (let i = 0; i < 16; i++) {
      const side = Math.floor(i / 4), f = ((i % 4) / 4 - 0.5) * w, e = w / 2;
      const [a, d] = [[f, e], [e, -f], [-f, -e], [-e, f]][side];
      m.block(x + a * c + d * s, y, z - a * s + d * c, w * 0.05, fh, w * 0.05, rot, col, MAT.plain);
    }
    m.block(x, y + fh, z, w * 1.1, h * 0.018, w * 1.1, rot, shade(col, 0.9), MAT.plain);
    y += fh + h * 0.018;
    for (const [a, d] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const px = x + (a * c + d * s) * w * 0.42, pz = z + (-a * s + d * c) * w * 0.42;
      m.lathe(px, y, pz, [[w * 0.07, 0], [w * 0.075, h * 0.03], [w * 0.04, h * 0.06], [0.03, h * 0.085]], 6, col, MAT.plain);
      m.lathe(px, y + h * 0.085, pz, [[0.07, 0], [0.01, 0.4]], 5, C.gold, MAT.gold);
    }
  }
  const left = h - y;
  m.lathe(x, y, z, [[b * 0.2, 0], [b * 0.205, left * 0.3], [b * 0.16, left * 0.62], [b * 0.07, left * 0.86], [b * 0.08, left * 0.89], [0.05, left * 0.93]], 12, col, MAT.plain, rot);
  m.lathe(x, y + left * 0.93, z, [[0.3, 0], [0.02, left * 0.07]], 8, C.gold, MAT.gold);
  return square(x, z, b, b, rot);
}

/** Long white palace front with columns and a pediment, like the Rana palaces */
function palace(m: MeshBuilder, x: number, z: number, w: number, d: number, rot: number, h: number, col: RGB): Footprint {
  const c = Math.cos(rot), s = Math.sin(rot);
  const at = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c];
  m.block(x, 0, z, w, 1.4, d, rot, C.stone, MAT.plain);
  m.block(x, 1.4, z, w * 0.98, h - 1.4, d * 0.86, rot, col, MAT.plain, { capCol: C.pale });
  m.block(x, h - 1, z, w, 1.1, d * 0.9, rot, shade(col, 0.95), MAT.plain);
  const n = Math.round(w / 4.2);
  for (const side of [1, -1]) {
    for (let i = 0; i <= n; i++) {
      const [px, pz] = at((i / n - 0.5) * w * 0.96, side * d * 0.47);
      m.lathe(px, 1.4, pz, [[0.55, 0], [0.42, 0.4], [0.36, h - 3.2], [0.6, h - 2.6]], 8, col, MAT.plain);
    }
    for (let i = 0; i < n; i++) for (let f = 0; f < 2; f++) {
      const [px, pz] = at(((i + 0.5) / n - 0.5) * w * 0.96, side * d * 0.432);
      m.block(px, 2.4 + f * (h - 3) * 0.48, pz, 1.5, (h - 3) * 0.32, 0.16, rot, rgb('#26323a'), MAT.plain);
    }
    const [gx, gz] = at(0, side * d * 0.45);
    m.block(gx, h, gz, w * 0.2, 1.2, 2.4, rot, col, MAT.plain);
    m.block(gx, h + 1.2, gz, w * 0.2, 3, 2.4, rot, col, MAT.plain, { topW: 0.4, topD: 2.2 });
  }
  return square(x, z, w, d, rot);
}

/** The rebuilt 72 m Dharahara: a tapering white tower with a viewing balcony and gilt cap */
function dharahara(m: MeshBuilder, x: number, z: number): Footprint {
  m.lathe(x, 0, z, [[9, 0], [9, 1.2], [7.4, 1.2], [7.4, 4.6], [6.6, 5]], 20, C.pale, MAT.plain);
  m.lathe(x, 5, z, [[5.2, 0], [4.7, 18], [4.1, 36], [3.6, 50]], 24, C.white, MAT.plain);
  for (let f = 0; f < 15; f++) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + (f % 2) * 0.5, r = 5.18 - f * 0.108;
    m.block(x + Math.cos(a) * r, 8 + f * 3.1, z + Math.sin(a) * r, 0.7, 1.3, 0.24, Math.PI / 2 - a, rgb('#2a3138'), MAT.plain);
  }
  m.lathe(x, 55, z, [[3.6, 0], [5.4, 0.8], [5.4, 1.1], [3.4, 1.1]], 24, C.pale, MAT.plain);
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; m.block(x + Math.cos(a) * 5.2, 56.1, z + Math.sin(a) * 5.2, 0.08, 1.2, 0.08, a, C.pale, MAT.plain); }
  m.lathe(x, 56.1, z, [[3.3, 0], [3, 4.5], [3.5, 4.8]], 20, C.white, MAT.plain);
  m.lathe(x, 60.9, z, [[3.5, 0], [3.2, 2.2], [1.9, 4.2], [0.5, 5.2]], 20, C.white, MAT.plain);
  m.lathe(x, 66, z, [[0.7, 0], [0.8, 0.9], [0.3, 1.6], [0.4, 2.4], [0.02, 6]], 12, C.gold, MAT.gold);
  return circle(x, z, 9);
}

function clockTower(m: MeshBuilder, x: number, z: number): Footprint {
  m.block(x, 0, z, 6.4, 1, 6.4, 0, C.stone, MAT.plain);
  m.block(x, 1, z, 4.6, 19, 4.6, 0, C.cream, MAT.plain, { top: 0.88 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    m.block(x + Math.sin(a) * 2.06, 15.2, z + Math.cos(a) * 2.06, 2.6, 2.6, 0.2, a, C.white, MAT.plain);
    m.block(x + Math.sin(a) * 2.18, 16.5, z + Math.cos(a) * 2.18, 0.14, 1, 0.1, a, C.dark, MAT.plain);
    m.block(x + Math.sin(a) * 2.18 + Math.cos(a) * 0.3, 16.4, z + Math.cos(a) * 2.18 - Math.sin(a) * 0.3, 0.7, 0.14, 0.1, a, C.dark, MAT.plain);
  }
  m.block(x, 20, z, 5, 0.6, 5, 0, C.pale, MAT.plain);
  m.block(x, 20.6, z, 3.6, 5, 3.6, 0, C.maroon, MAT.plain, { top: 0.06 });
  return square(x, z, 6.4, 6.4, 0);
}

/** Ring of stepped seating around an open pitch */
function stadium(m: MeshBuilder, x: number, z: number, w: number, d: number, rot: number): Footprint[] {
  const out: Footprint[] = [];
  const c = Math.cos(rot), s = Math.sin(rot);
  const seats = [rgb('#b5402f'), rgb('#2f5d9a'), rgb('#d9d6cc')];
  const N = 44;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.07) continue; // tunnels at both ends
    for (let t = 0; t < 5; t++) {
      const k = 0.74 + t * 0.058;
      const px = Math.cos(a) * w * 0.5 * k, pz = Math.sin(a) * d * 0.5 * k;
      const len = (Math.PI * Math.hypot(Math.sin(a) * w * k, Math.cos(a) * d * k)) / N + 0.6;
      m.block(x + px * c + pz * s, 0, z - px * s + pz * c, len, 1.6 + t * 1.7, (Math.min(w, d) * 0.058) / 2 + 0.4, rot + Math.atan2(-Math.cos(a) * d, -Math.sin(a) * w) + (Math.cos(a) * 0) + Math.PI, t === 4 ? C.pale : seats[(i >> 2) % 3], MAT.plain);
    }
    const px = Math.cos(a) * w * 0.43, pz = Math.sin(a) * d * 0.43;
    out.push(square(x + px * c + pz * s, z - px * s + pz * c, (Math.PI * (w + d) * 0.45) / N + 1, w * 0.15, rot + Math.atan2(Math.cos(a) * d, Math.sin(a) * w)));
  }
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const px = (a * c * w + b * s * d) * 0.44, pz = (-a * s * w + b * c * d) * 0.44;
    m.lathe(x + px, 0, z + pz, [[0.6, 0], [0.3, 34]], 8, rgb('#8c9296'), MAT.plain);
    m.block(x + px, 33, z + pz, 7, 4, 0.5, Math.atan2(-px, -pz), rgb('#f3f1e6'), MAT.lamp);
  }
  return out;
}

const deg = Math.PI / 180;
interface Site { id: string; x: number; z: number; r: number; build: (m: MeshBuilder, x: number, z: number) => Footprint | Footprint[] }
/** Single source of truth for pagoda dimensions used by both rendering and collision/stairs. */
export const PAGODA_SPECS: PagodaSpec[] = [
  { id: 'pashupati', x: 4125, z: -697, base: 19, core: 10.5, tiers: 2, height: 23.6, plinths: 1, rot: 53 * deg, gilt: true },
  { id: 'nyatapola', x: 12081, z: 3644, base: 23, baseD: 26, core: 9, tiers: 5, height: 33, plinths: 5, plinthH: 1.45, rot: -18 * deg },
  { id: 'bhairabnath', x: 12091, z: 3679, base: 15, baseD: 17, core: 10, tiers: 3, height: 22, plinths: 1, rot: -11 * deg },
  { id: 'dattatreya', x: 12671, z: 3407, base: 15, core: 9, tiers: 3, height: 19, plinths: 2, rot: 90 * deg },
  { id: 'taleju', x: 1815, z: 3446, base: 17, core: 10, tiers: 3, height: 27, plinths: 3, plinthH: 2.2, rot: -14 * deg },
  { id: 'changu', x: 11936, z: -1350, base: 13, core: 8.5, tiers: 2, height: 15, plinths: 2, rot: 15 * deg, gilt: true },
  { id: 'annapurna', x: 535, z: -352, base: 5.4, core: 3.6, tiers: 3, height: 11, plinths: 1, plinthH: 0.4, rot: 90 * deg, gilt: true }
];
const pagodaSite = (id: string) => {
  const o = PAGODA_SPECS.find((p) => p.id === id)!;
  return (m: MeshBuilder, x: number, z: number) => pagoda(m, x, z, o);
};

/** Half the width of a person: walls and ledges start this far before they are drawn */
const BODY = 0.3;
/** The most a walker can step up at once. Jumping adds to it. */
const STEP = 0.6;

/** Height of a pagoda's stone at a spot in its own frame: 0 beside it, Infinity where nobody can stand. */
function pagodaHeight(s: PagodaSpec, lx: number, lz: number): number {
  const { plinths, ph, baseD, topY, foot, head, sw } = getPagodaMetrics(s);
  // The great temples have columns around the shrine
  const core = s.core / 2 + BODY + (s.core > 7 ? 0.35 : 0);
  if (Math.abs(lx) < core && Math.abs(lz) < core) return Infinity;
  if (lz > head && lz < foot + BODY) {
    if (Math.abs(lx) < sw / 2) return clamp01((foot - lz) / (foot - head)) * topY;
    // Cheek walls, and the guardians that stand outside them
    if (Math.abs(lx) < sw / 2 + 0.36 + BODY) return Infinity;
    if (plinths >= 3) for (let i = 1; i <= plinths; i++) {
      const pd = foot + (head - foot) * ((i - 0.35) / plinths);
      if (Math.abs(Math.abs(lx) - sw / 2 - 0.78) < 0.56 + BODY && Math.abs(lz - pd) < 0.71 + BODY) return Infinity;
    }
  }
  for (let i = plinths - 1; i >= 0; i--) {
    const k = plinths === 1 ? 0 : i / (plinths - 1);
    const half = (v: number) => (v + (Math.min(v, s.core * 1.45) - v) * k) / 2 + BODY;
    if (Math.abs(lx) < half(s.base) && Math.abs(lz) < half(baseD)) return (i + 1) * ph;
  }
  return 0;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Where the stone of the valley's pagodas is, and whether somebody at height `curFloorY` can move there.
 * It depends only on the place, never on how someone got there, so staying put is always allowed and nobody gets stuck.
 */
export function sampleMonumentFloor(wx: number, wz: number, curFloorY: number, mounted = false, lift = 0): MonumentSample {
  for (const s of PAGODA_SPECS) {
    const dx = wx - s.x;
    const dz = wz - s.z;
    if (Math.abs(dx) > s.base + 6 || Math.abs(dz) > s.base + 6) continue;
    const c = Math.cos(s.rot ?? 0), sn = Math.sin(s.rot ?? 0);
    // Local frame matching pagoda(): local +x = (cos, -sin), local +z = (sin, cos)
    const h = pagodaHeight(s, dx * c - dz * sn, dx * sn + dz * c);
    if (h === 0) return { floorY: 0, onClimbable: false, inFootprint: true, blocked: false };
    const blocked = mounted ? h > 0.3 : (h === Infinity || h - curFloorY > STEP + lift + 0.12);
    return { floorY: blocked ? curFloorY : h, onClimbable: !blocked, inFootprint: true, blocked };
  }
  return { floorY: 0, onClimbable: false, inFootprint: false, blocked: false };
}

/** The nearest open ground spot with room to stand, for anyone who ends up trapped inside a monument ledge */
export function stepOutOfMonument(x: number, z: number, _onGround = true): { x: number; z: number; y: number } | null {
  for (let r = 0.5; r < 28; r += 0.5) for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    const m = sampleMonumentFloor(px, pz, 0);
    if (!m.blocked && m.floorY === 0) return { x: px, z: pz, y: 0 };
  }
  return null;
}

/** Angles are turned so that local +x follows the mapped long edge. */
export const SITES: Site[] = [
  { id: 'boudha', x: 5444, z: -1926, r: 60, build: (m, x, z) => stupa(m, x, z, { dome: 18, height: 40, terraces: [81, 66, 52], terraceH: 2.2, rot: 9 * deg, flags: true }) },
  { id: 'swayambhu', x: -1617, z: -1193, r: 30, build: (m, x, z) => [
    stupa(m, x, z, { dome: 9.5, height: 25, terraces: [25], terraceH: 1.2, rot: 42 * deg, flags: true }),
    shikhara(m, x + 20, z - 7, { base: 6, height: 15, rot: 42 * deg, col: C.white }), shikhara(m, x + 8, z + 21, { base: 6, height: 15, rot: 42 * deg, col: C.white })] },
  { id: 'pashupati', x: 4125, z: -697, r: 20, build: pagodaSite('pashupati') },
  { id: 'nyatapola', x: 12081, z: 3644, r: 22, build: pagodaSite('nyatapola') },
  { id: 'bhairabnath', x: 12091, z: 3679, r: 16, build: pagodaSite('bhairabnath') },
  { id: 'dattatreya', x: 12671, z: 3407, r: 16, build: pagodaSite('dattatreya') },
  { id: 'krishna', x: 1790, z: 3398, r: 12, build: (m, x, z) => shikhara(m, x, z, { base: 13, height: 20, rot: -15 * deg, col: rgb('#a9a093') }) },
  { id: 'taleju', x: 1815, z: 3446, r: 16, build: pagodaSite('taleju') },
  { id: 'cafe', x: 12063, z: 3670, r: 9, build: (m, x, z) => pavilion(m, x, z, -18 * deg) },
  { id: 'dharahara', x: 527, z: 407, r: 14, build: dharahara },
  { id: 'dharahara-old', x: 500, z: 401, r: 14, build: (m, x, z) => { m.lathe(x, 0, z, [[9.5, 0], [9.5, 0.7], [7.5, 0.7], [7.5, 1.5], [5.6, 1.5], [5, 6.2], [4.1, 7.4], [3.9, 5.5]], 16, C.pale, MAT.plain); return circle(x, z, 7.5); } },
  { id: 'rani', x: 841, z: -400, r: 14, build: (m, x, z) => {
    m.block(x, 0, z, 18, 1.1, 18, 0, C.stone, MAT.plain);
    m.block(x, 1.1, z, 9, 5, 9, 0, C.white, MAT.plain);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) m.lathe(x + a * 5.6, 1.1, z + b * 5.6, [[1.1, 0], [1.1, 2.4], [1.3, 2.6], [0.7, 4], [0.05, 5]], 10, C.white, MAT.plain);
    m.lathe(x, 6.1, z, [[3.4, 0], [3.5, 2.4], [2.4, 6], [1, 8.6], [0.9, 9]], 16, C.white, MAT.plain);
    m.lathe(x, 15.1, z, [[0.5, 0], [0.02, 2.2]], 8, C.gold, MAT.gold);
    // Causeway to the eastern bank
    m.block(x + 30, 0, z, 44, 0.9, 3.4, 0, C.stone, MAT.plain);
    return square(x, z, 10, 10, 0);
  } },
  { id: 'ghantaghar', x: 936, z: -411, r: 8, build: clockTower },
  { id: 'singha', x: 1508, z: 650, r: 90, build: (m, x, z) => palace(m, x, z, 164, 46, 77 * deg, 17, C.white) },
  { id: 'narayanhiti', x: 1313, z: -1273, r: 40, build: (m, x, z) => { const f = palace(m, x, z, 55, 27, -98 * deg, 15, rgb('#e2c9bd')); m.block(x, 15, z, 15, 12, 15, -98 * deg, rgb('#e2c9bd'), MAT.plain); m.block(x, 27, z, 20, 9, 20, -98 * deg, C.tile, MAT.tile, { top: 0.04, cap: false }); return f; } },
  { id: 'stadium', x: 808, z: 1028, r: 130, build: (m, x, z) => stadium(m, x, z, 220, 132, -73 * deg) },
  { id: 'changu', x: 11936, z: -1350, r: 14, build: pagodaSite('changu') },
  { id: 'chabahil', x: 3852, z: -1298, r: 12, build: (m, x, z) => stupa(m, x, z, { dome: 6, height: 17, terraces: [15], terraceH: 1, rot: 29 * deg, flags: true }) },
  { id: 'annapurna', x: 535, z: -352, r: 6, build: pagodaSite('annapurna') }
];
