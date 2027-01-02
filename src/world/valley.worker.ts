import { Earcut } from 'three/src/extras/Earcut.js';
import { hitsMonument } from '../utils/collision';
import { blend, buffersOf, MAT, MeshArrays, MeshBuilder, rand, rgb, RGB, shade, V3 } from './meshBuilder';
import { drape } from './drape';
import { heightAt, loadGround } from './groundHeight';
import { Footprint, pagoda, SITES, stupa } from './monuments';
import { AREA, Building, CHUNK, decodeRegion, fetchPacked, KIND, LINE, Line, Region, regionOfTile, TILE, tileIndex } from './valleyFormat';

/** Requests and answers between the map worker and src/world/valleyStore.ts */
export type WorkerRequest = { id: number; kind: 'tile' | 'chunk'; i: number; j: number };
export interface TileResult {
  id: number; kind: 'tile'; i: number; j: number;
  buildings: MeshArrays; /** Open ground, which hides what is behind a hill */ base: MeshArrays; areas: MeshArrays; lines: MeshArrays; contact: MeshArrays;
  /** x, z, size for each tree */
  trees: Float32Array;
  /** Outlines for collision: points of all footprints, and [start, count, cx, cz, radius] for each */
  outline: Float32Array; shapes: Float32Array;
  /** x, z, length, heading, width, drivable, unpaved, index into names */
  roads: Float32Array; names: string[];
}
export interface ChunkResult { id: number; kind: 'chunk'; i: number; j: number; mesh: MeshArrays; lamps: Float32Array }

const FLOOR = 3.4;
const regions = new Map<string, Promise<Region | null>>();
/** Regions kept in memory. Nine cover everything in view; the rest make turning back instant. */
const KEEP = 16;
function region(i: number, j: number) {
  const k = `${i}_${j}`;
  let r = regions.get(k);
  if (r) regions.delete(k);
  else r = fetchPacked(`/maps/valley/${k}.tile`).then((b) => (b ? decodeRegion(b, i, j) : null)).catch(() => { regions.delete(k); return null; });
  regions.set(k, r);
  if (regions.size > KEEP) regions.delete(regions.keys().next().value as string);
  return r;
}

// ---- The hand-built square at the centre keeps its own space
const SPOTS: [number, number, number][] = [[-13.5, 4.5, 7], [18.5, 12, 11], [-4.5, 13.5, 7], [118, 32, 13], [82, 22, 11]];
function reserved(b: Building) {
  if (Math.abs(b.cx) > 260 || Math.abs(b.cz) > 260) return false;
  if (Math.hypot(b.cx, b.cz) < 14 || (b.cx > -16 && b.cx < 24 && b.cz > -16 && b.cz < 12)) return true;
  for (const [x, z, r] of SPOTS) if (Math.hypot(b.cx - x, b.cz - z) < r + b.r * 0.6) return true;
  for (let i = 0; i < b.pts.length; i += 2) if (hitsMonument(b.pts[i], b.pts[i + 1], 0.8) || Math.hypot(b.pts[i], b.pts[i + 1] - 8) < 6) return true;
  return false;
}
function inside(p: Float32Array, x: number, z: number) {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  return c;
}
const free = (list: Building[], x: number, z: number, room: number) => !list.some((b) => Math.hypot(b.cx - x, b.cz - z) < b.r + room && (inside(b.pts, x, z) || b.r < 4));

// ---- Buildings
const TINTS = ['#ebd4c6', '#dfc0ad', '#f0e7dc', '#d5a894', '#e3d5c8', '#cfd8d3', '#d8c79a', '#c9d3dd', '#e0b7a4', '#efe6c8', '#b9c8b4', '#d9b9c0'].map(rgb);
const WHITE = rgb('#ffffff');
const CONCRETE = rgb('#8d8880');
const ROOFS = ['#8d8880', '#9a958b', '#7d7a74', '#7c6a5c', '#6f8a78', '#8a5a4c'].map(rgb);
const CLAY = ['#ffffff', '#f3ddcd', '#e2cdbd', '#ffe9d6', '#cdb7a8'].map(rgb);
const TIN = ['#8fa3ad', '#4f7f9c', '#5d8a6b', '#a3a8a8', '#9c5a48'].map(rgb);

interface Shape { b: Building; p: Float32Array; n: number; floors: number; top: number; style: number; tint: RGB; slab: RGB; /** Clay-tiled roof */ tiled: boolean; r: () => number; rect: { w: number; d: number; rot: number; cx: number; cz: number } }

/** Wall order, storeys and colours, worked out the same way for the tile and for its close-up detail */
function shapeOf(b: Building): Shape {
  const src = b.pts;
  let area = 0;
  for (let i = 0, j = src.length - 2; i < src.length; j = i, i += 2) area += src[j] * src[i + 1] - src[i] * src[j + 1];
  let p = src;
  if (area > 0) { p = new Float32Array(src.length); for (let i = 0; i < src.length; i += 2) { p[i] = src[src.length - 2 - i]; p[i + 1] = src[src.length - 1 - i]; } }
  const r = rand(b.cx, b.cz);
  let style = b.style;
  let tint = blend(TINTS[Math.floor(r() * TINTS.length)], WHITE, style === 0 || style === 3 ? 0.75 : 0.2);
  if (b.kind === KIND.school) { style = 2; tint = rgb(r() < 0.5 ? '#f2dd9e' : '#e9c9a8'); }
  if (b.kind === KIND.hospital) { style = 1; tint = rgb('#f4f4f0'); }
  if (b.kind === KIND.gompa) { style = 1; tint = rgb('#f6efe0'); }
  const slab = shade(rgb(style === 0 ? '#3a2519' : '#6a655c'), 0.8 + r() * 0.4);
  // Smallest box around the outline, for roofs and temples
  let best = Infinity;
  let rect = { w: 1, d: 1, rot: 0, cx: b.cx, cz: b.cz };
  for (let i = 0; i < p.length; i += 2) {
    const k = (i + 2) % p.length;
    const a = Math.atan2(p[k + 1] - p[i + 1], p[k] - p[i]), c = Math.cos(a), s = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let q = 0; q < p.length; q += 2) { const u = p[q] * c + p[q + 1] * s, v = -p[q] * s + p[q + 1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    if ((u1 - u0) * (v1 - v0) < best) { best = (u1 - u0) * (v1 - v0); const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2; rect = { w: u1 - u0, d: v1 - v0, rot: -a, cx: mu * c - mv * s, cz: mu * s + mv * c }; }
  }
  const k = 0.84 + r() * 0.2;
  const tiled = b.style === 0 && b.kind !== KIND.shed && p.length <= 16 && Math.min(rect.w, rect.d) > 2.6 && Math.min(rect.w, rect.d) < 15 && best < area2(p) * 1.35 && rand(b.cx + 7, b.cz)() < 0.9;
  return { b, p, tiled, n: p.length / 2, floors: b.floors, top: b.floors * FLOOR, style, tint: shade(tint, k), slab, r, rect };
}

function area2(p: Float32Array) {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return Math.abs(a) / 2;
}

/** A pitched roof over the building's box; only for plans that are close to a rectangle */
function gable(m: MeshBuilder, s: Shape, y: number, over: number, pitch: number, col: RGB, mat: number, end: RGB, endMat: number) {
  let { w, d, rot } = s.rect;
  if (d > w) { [w, d] = [d, w]; rot += Math.PI / 2; }
  const h = Math.min(4, (d / 2) * pitch), c = Math.cos(rot), q = Math.sin(rot), a = w / 2 + over, b = d / 2 + over, { cx, cz } = s.rect;
  const at = (x: number, yy: number, z: number): V3 => [cx + x * c + z * q, yy, cz - x * q + z * c];
  const drop = (over / (d / 2)) * h, slope = Math.hypot(b, h + drop) / 1.7, len = (a * 2) / 1.7;
  m.quad(at(-a, y - drop, b), at(a, y - drop, b), at(a, y + h, 0), at(-a, y + h, 0), [0, 0, len, slope], col, mat);
  m.quad(at(a, y - drop, -b), at(-a, y - drop, -b), at(-a, y + h, 0), at(a, y + h, 0), [0, 0, len, slope], col, mat);
  m.face(at(w / 2, y, d / 2), at(w / 2, y, -d / 2), at(w / 2, y + h, 0), end, endMat);
  m.face(at(-w / 2, y, -d / 2), at(-w / 2, y, d / 2), at(-w / 2, y + h, 0), end, endMat);
}

function flatRoof(m: MeshBuilder, p: Float32Array, y: number, col: RGB) {
  const tri = Earcut.triangulate(Array.from(p), [], 2) as number[];
  const start = m.n;
  for (let i = 0; i < p.length; i += 2) m.vert(p[i], y, p[i + 1], 0, 1, 0, p[i] / 4, p[i + 1] / 4, col, MAT.plain);
  for (let i = 0; i < tri.length; i += 3) {
    const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]];
    const up = (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]) < 0;
    m.tri(start + a, start + (up ? b : c), start + (up ? c : b));
  }
}

/** Floors are level, so a house on a slope stands half in the hill and half on a plinth */
function level(p: Float32Array) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.length; i += 2) { const h = heightAt(p[i], p[i + 1]); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  return { at: (lo + hi) / 2, drop: (hi - lo) / 2 };
}

function addBuilding(m: MeshBuilder, b: Building, outlines: Footprint[]) {
  const s = shapeOf(b);
  const { p, n, r, rect } = s;
  const base = level(p);
  m.lift = base.at;
  if (base.drop > 0.04) for (let i = 0; i < n; i++) {
    const q = (i + 1) % n, d = -base.drop - 0.25, len = Math.hypot(p[q * 2] - p[i * 2], p[q * 2 + 1] - p[i * 2 + 1]);
    m.quad([p[i * 2], d, p[i * 2 + 1]], [p[q * 2], d, p[q * 2 + 1]], [p[q * 2], 0.02, p[q * 2 + 1]], [p[i * 2], 0.02, p[i * 2 + 1]], [0, 0, len / 1.8, -d / 1.8], CONCRETE, MAT.brick);
  }
  const size = Math.min(rect.w, rect.d);
  if (b.kind === KIND.temple && Math.max(rect.w, rect.d) < 26) {
    const tiers = size < 4.5 ? 1 : size < 9 ? 2 : 3;
    outlines.push(pagoda(m, rect.cx, rect.cz, { base: rect.w, baseD: rect.d, core: size * (size < 4.5 ? 0.72 : 0.58), tiers, height: size < 4.5 ? 3.2 + size * 0.5 : Math.min(22, 4.5 + size * 1.05), plinths: size < 6 ? 1 : 2, plinthH: size < 6 ? 0.3 : 0.55, rot: rect.rot, gilt: r() < 0.2 }));
    return;
  }
  if (b.kind === KIND.stupa && size < 40) { outlines.push(stupa(m, rect.cx, rect.cz, { dome: size * 0.4, height: size * 1.05, terraces: [size], terraceH: 0.7, rot: rect.rot, flags: size > 7 })); return; }

  if (b.kind === KIND.shed) {
    const h = s.top * 0.95, col = TIN[Math.floor(r() * TIN.length)];
    for (let i = 0; i < n; i++) {
      const q = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[q * 2], bz = p[q * 2 + 1], len = Math.hypot(bx - ax, bz - az);
      m.quad([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], [0, 0, len / 1.8, h / 1.8], r() < 0.4 ? WHITE : blend(col, CONCRETE, 0.5), r() < 0.5 ? MAT.brick : MAT.plain);
    }
    if (n <= 6) gable(m, s, h, 0.35, 0.3, col, MAT.plain, col, MAT.plain);
    else flatRoof(m, p, h, col);
    return;
  }

  // Shops at street level in the old towns and the bazaars, plain ground floors in the suburbs
  const shop = b.kind === KIND.commercial || r() < (b.style === 0 ? 0.75 : b.floors > 3 ? 0.5 : 0.18);
  for (let i = 0; i < n; i++) {
    const q = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[q * 2], bz = p[q * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) continue;
    const bays = Math.round(len / 3.2);
    const u0 = bays ? Math.floor(r() * 4) / 4 : 0.004;
    // Short returns use a plain strip of wall so windows are never sliced
    const u1 = bays ? u0 + bays / 4 : 0.016;
    let f = 0;
    if (shop) { m.quad([ax, 0, az], [bx, 0, bz], [bx, FLOOR, bz], [ax, FLOOR, az], [u0, 0.002, u1, 0.248], s.tint, s.style); f = 1; }
    while (f < s.floors) {
      const k = Math.min(3, s.floors - f);
      m.quad([ax, f * FLOOR, az], [bx, f * FLOOR, bz], [bx, (f + k) * FLOOR, bz], [ax, (f + k) * FLOOR, az], [u0, 0.252, u1, 0.25 + 0.25 * k - 0.002], s.tint, s.style);
      f += k;
    }
  }
  const pitched = s.tiled || (b.style !== 0 && n <= 5 && size > 3 && size < 11 && b.floors < 3 && r() < 0.14);
  if (s.tiled) gable(m, s, s.top, 0.95, 0.7, shade(CLAY[Math.floor(r() * CLAY.length)], 0.8 + r() * 0.35), MAT.tile, WHITE, MAT.brick);
  else if (pitched) gable(m, s, s.top, 0.7, 0.62, TIN[Math.floor(r() * TIN.length)], MAT.plain, s.tint, MAT.plain);
  else flatRoof(m, p, s.top + 0.02, shade(ROOFS[Math.floor(r() * ROOFS.length)], 0.8));
  if (b.kind === KIND.gompa && size > 6) {
    const w = rect.w * 0.5, d = rect.d * 0.5;
    m.block(rect.cx, s.top, rect.cz, w, 3, d, rect.rot, rgb('#7a2a22'), MAT.plain);
    m.block(rect.cx, s.top + 3, rect.cz, w * 1.5, 2.6, d * 1.5, rect.rot, rgb('#e0ac3f'), MAT.gold, { topW: w * 0.3, topD: 0.4 });
  }
  if (!pitched && b.kind === KIND.plain && r() < 0.5) {
    // Stair head on the roof terrace, a Kathmandu constant
    const w = Math.min(3, rect.w * 0.35), d = Math.min(3.4, rect.d * 0.4);
    m.block(b.cx, s.top, b.cz, w, 2.5, d, rect.rot, s.tint, MAT.plain, { capCol: ROOFS[0] });
  }
}

/** Ledges, parapets, balconies, water tanks: what you notice from the saddle but not from a street away */
function addDetail(m: MeshBuilder, b: Building) {
  if (b.kind === KIND.temple || b.kind === KIND.stupa || b.kind === KIND.shed) return;
  const s = shapeOf(b);
  const { p, n, r } = s;
  m.lift = level(p).at;
  const size = Math.min(s.rect.w, s.rect.d);
  const mayPitch = s.tiled;
  const rail = rgb('#2a2826');
  for (let i = 0; i < n; i++) {
    const q = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[q * 2], bz = p[q * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.6) continue;
    const tx = (bx - ax) / len, tz = (bz - az) / len, nx = -tz, nz = tx, rot = Math.atan2(-tz, tx);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    m.block(mx, FLOOR - 0.08, mz, len + 0.3, 0.16, 0.6, rot, s.slab, MAT.plain);
    m.block(mx, s.top - 0.08, mz, len + 0.35, 0.2, 0.7, rot, s.slab, MAT.plain);
    if (!mayPitch) m.block(mx - nx * 0.08, s.top + 0.1, mz - nz * 0.08, len, 0.8, 0.16, rot, s.tint, MAT.plain);
    if (len > 5 && s.floors > 2 && r() > 0.5) {
      const y = FLOOR * (1 + Math.floor(r() * (s.floors - 1))), w = Math.min(len * 0.6, 5.5);
      m.block(mx + nx * 0.55, y, mz + nz * 0.55, w, 0.14, 1.1, rot, s.slab, MAT.plain);
      const ex = mx + nx * 1.06, ez = mz + nz * 1.06;
      m.block(ex, y + 1.02, ez, w, 0.05, 0.05, rot, rail, MAT.plain);
      for (let k = 0; k <= 6; k++) { const t = (k / 6 - 0.5) * w; m.block(ex + tx * t, y + 0.12, ez + tz * t, 0.035, 0.92, 0.035, rot, rail, MAT.plain, { cap: false }); }
    }
  }
  if (!mayPitch && r() < 0.6) {
    m.lathe(b.cx + 1.4, s.top + 0.9, b.cz + 0.8, [[0.55, 0], [0.55, 1.1], [0.2, 1.35], [0.01, 1.36]], 10, rgb('#17181a'), MAT.plain);
    m.block(b.cx + 1.4, s.top, b.cz + 0.8, 1, 0.9, 1, 0, CONCRETE, MAT.plain);
  }
}

// ---- Ground. The fourth colour byte tells the shader which surface it is.
const G = { asphalt: 0, dust: 1, grass: 2, forest: 3, farm: 4, water: 5, bare: 6, paved: 7, runway: 8, paint: 9, earth: 10, brick: 11, open: 21 };
const AREA_LOOK: [RGB, number][] = [[rgb('#566b62'), G.water], [rgb('#7d9153'), G.grass], [rgb('#55703f'), G.forest], [rgb('#93a05c'), G.farm], [rgb('#74a04e'), G.grass], [rgb('#b39c78'), G.bare], [rgb('#a9a398'), G.paved], [rgb('#7a7b7d'), G.runway]];
const ORDER = [LINE.river, LINE.stream, LINE.path, LINE.steps, LINE.track, LINE.pedestrian, LINE.service, LINE.residential, LINE.tertiary, LINE.secondary, LINE.primary, LINE.trunk, LINE.taxiway, LINE.runway];

/** `old`: in the lanes of an old town, which are laid with brick */
function addLine(m: MeshBuilder, l: Line, pass: 'edge' | 'top' | 'paint', old = false) {
  const p = l.pts, n = p.length / 2;
  const water = l.cls === LINE.river || l.cls === LINE.stream;
  const foot = l.cls === LINE.path || l.cls === LINE.steps || l.cls === LINE.pedestrian;
  let w = l.width / 2, col = rgb('#f2ece2'), mat = G.asphalt;
  if (water) { col = rgb('#5f6f60'); mat = G.water; } else if (l.cls >= LINE.runway) { col = rgb('#6d6f72'); mat = G.runway; } else if (l.earth) { col = rgb('#a98d68'); mat = G.earth; } else if (old && l.cls >= LINE.residential) { col = rgb('#f4e6da'); mat = G.brick; } else if (foot) { col = rgb('#b5a894'); mat = G.paved; }
  if (pass === 'edge') {
    if (l.cls >= LINE.runway) { w += 4; col = rgb('#8d9a64'); mat = G.grass; } else if (water) { w += 3; col = rgb('#8f8460'); mat = G.bare; } else if (foot || l.earth || mat === G.brick) return;
    else { w += l.cls <= LINE.secondary ? 1.6 : 0.5; col = rgb(l.cls <= LINE.secondary ? '#b9b1a4' : '#cdb999'); mat = l.cls <= LINE.secondary ? G.paved : G.dust; }
  }
  const strip = (x0: number, z0: number, x1: number, z1: number, off: number, half: number, c: RGB, k: number) => {
    const d = Math.hypot(x1 - x0, z1 - z0) || 1, px = ((z1 - z0) / d), pz = (-(x1 - x0) / d);
    const a = m.vert(x0 + px * (off + half), 0, z0 + pz * (off + half), 0, 1, 0, 0, 0, c, k), b = m.vert(x0 + px * (off - half), 0, z0 + pz * (off - half), 0, 1, 0, 0, 0, c, k);
    const e = m.vert(x1 + px * (off - half), 0, z1 + pz * (off - half), 0, 1, 0, 0, 0, c, k), f = m.vert(x1 + px * (off + half), 0, z1 + pz * (off + half), 0, 1, 0, 0, 0, c, k);
    m.tri(a, b, e); m.tri(a, e, f);
  };
  if (pass === 'paint') {
    if (l.earth || l.width < 6.8 || (l.cls > LINE.tertiary && l.cls < LINE.runway)) return;
    const white = rgb('#d8d4c6'), air = l.cls === LINE.runway;
    for (let i = 0; i + 1 < n; i++) {
      const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 0.5) continue;
      const on = air ? 30 : 2.4, gap = air ? 20 : 3.6, half = air ? 0.45 : 0.07;
      // No paint across junctions, which is where mapped roads end
      const from = i === 0 && !air ? 9 : 0.5, to = i + 2 >= n && !air ? len - 9 : len;
      for (let a = from; a < to; a += on + gap) { const t0 = a / len, t1 = Math.min(1, (a + on) / len); strip(x0 + (x1 - x0) * t0, z0 + (z1 - z0) * t0, x0 + (x1 - x0) * t1, z0 + (z1 - z0) * t1, 0, half, white, G.paint); }
      if (l.cls === LINE.trunk || air) for (const side of [-1, 1]) strip(x0, z0, x1, z1, side * (w - 0.35), half, white, G.paint);
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const x = p[i * 2], z = p[i * 2 + 1];
    if (i + 1 < n) strip(x, z, p[i * 2 + 2], p[i * 2 + 3], 0, w, col, mat);
    // Round joints keep bends and junctions closed
    if (l.cls >= LINE.runway) continue;
    const c = m.vert(x, 0, z, 0, 1, 0, 0, 0, col, mat), K = w > 2.4 ? 18 : 10;
    for (let k = 0; k <= K; k++) { const a = (k / K) * Math.PI * 2; m.vert(x + Math.cos(a) * w, 0, z + Math.sin(a) * w, 0, 1, 0, 0, 0, col, mat); if (k) m.tri(c, c + k + 1, c + k); }
  }
}

/** Lines of a region that touch a square. Roads are cut into pieces of 90 m at most, so their midpoints are enough. */
function linesIn(reg: Region, x0: number, z0: number, size: number): Line[] {
  const out: Line[] = [];
  for (const l of reg.lines) {
    const p = l.pts;
    let run = -1;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x = (p[i] + p[i + 2]) / 2, z = (p[i + 1] + p[i + 3]) / 2;
      const here = x >= x0 && x < x0 + size && z >= z0 && z < z0 + size;
      if (here && run < 0) run = i;
      if (run >= 0 && (!here || i + 5 >= p.length)) { out.push({ ...l, pts: p.subarray(run, here ? i + 4 : i + 2) }); run = -1; }
    }
  }
  return out;
}

/** A band of shade around a footprint, 1.5 m wide */
function addContact(m: MeshBuilder, p: Float32Array) {
  const n = p.length / 2, black: RGB = [0, 0, 0];
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1];
  const side = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const q = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[q * 2], bz = p[q * 2 + 1], len = Math.hypot(bx - ax, bz - az);
    if (len < 0.3) continue;
    const tx = (bx - ax) / len, tz = (bz - az) / len, nx = tz * side * 1.5, nz = -tx * side * 1.5;
    const a = m.vert(ax, 0.012, az, 0, 1, 0, 0, 0, black, 0), b = m.vert(bx, 0.012, bz, 0, 1, 0, 1, 0, black, 0), c = m.vert(bx + nx, 0.012, bz + nz, 0, 1, 0, 1, 1, black, 0), d = m.vert(ax + nx, 0.012, az + nz, 0, 1, 0, 0, 1, black, 0);
    m.tri(a, b, c); m.tri(a, c, d); m.tri(a, c, b); m.tri(a, d, c);
  }
}

async function buildTile(req: WorkerRequest): Promise<TileResult> {
  await loadGround();
  const { i, j } = req;
  const [ri, rj] = regionOfTile(i, j);
  const reg = await region(ri, rj);
  const x0 = i * TILE, z0 = j * TILE, ox = x0 + TILE / 2, oz = z0 + TILE / 2;
  const mesh = new MeshBuilder(ox, oz), areas = new MeshBuilder(ox, oz), lines = new MeshBuilder(ox, oz);
  const contact = new MeshBuilder(ox, oz), base = new MeshBuilder(ox, oz);
  base.lift = heightAt;
  const extra: Footprint[] = [];
  const solid: Building[] = [];
  const trees: number[] = [];
  const roads: number[] = [];
  const names: string[] = [''];
  if (reg) {
    const tile = reg.tiles[tileIndex(i, j)];
    for (const b of tile.buildings) {
      if (reserved(b)) continue;
      const before = extra.length;
      addBuilding(mesh, b, extra);
      if (extra.length === before) solid.push(b);
      if (extra.length === before) addContact(contact, b.pts); else addContact(contact, Float32Array.from(extra[before].pts));
    }
    // Trodden, half-paved ground where houses stand close together, fading to fields between settlements
    const CELLS = 16, step = TILE / CELLS, weight = new Float32Array((CELLS + 1) ** 2), age = new Float32Array((CELLS + 1) ** 2);
    const count = new Map<number, number>();
    const newar = new Map<number, number>();
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      const other = a || c ? await region(...regionOfTile(i + a, j + c)) : reg;
      for (const b of other?.tiles[tileIndex(i + a, j + c)].buildings ?? []) {
        const u = Math.floor((b.cx - x0) / step) + 8, v = Math.floor((b.cz - z0) / step) + 8;
        if (u >= 0 && v >= 0 && u < 32 && v < 32) { count.set(u * 32 + v, (count.get(u * 32 + v) ?? 0) + 1); if (b.style === 0) newar.set(u * 32 + v, (newar.get(u * 32 + v) ?? 0) + 1); }
      }
    }
    for (let a = 0; a <= CELLS; a++) for (let c = 0; c <= CELLS; c++) {
      let sum = 0;
      for (let u = -3; u < 3; u++) for (let v = -3; v < 3; v++) sum += count.get((a + u + 8) * 32 + c + v + 8) ?? 0;
      weight[a * (CELLS + 1) + c] = Math.min(1, sum / 34);
      let old = 0;
      for (let u = -3; u < 3; u++) for (let v = -3; v < 3; v++) old += newar.get((a + u + 8) * 32 + c + v + 8) ?? 0;
      // Old towns are two thirds Newar houses; suburbs have one in twenty
      age[a * (CELLS + 1) + c] = sum > 12 ? Math.max(0, Math.min(1, (old / sum - 0.2) * 3)) : 0;
    }
    const first = base.n;
    for (let a = 0; a <= CELLS; a++) for (let c = 0; c <= CELLS; c++) { const w = weight[a * (CELLS + 1) + c]; base.vert(x0 + a * step, 0, z0 + c * step, 0, 1, 0, 0, 0, [w, age[a * (CELLS + 1) + c], w], G.open); }
    for (let a = 0; a < CELLS; a++) for (let c = 0; c < CELLS; c++) { const q = first + a * (CELLS + 1) + c; base.tri(q, q + 1, q + CELLS + 2); base.tri(q, q + CELLS + 2, q + CELLS + 1); }

    for (const kind of [AREA.farm, AREA.bare, AREA.forest, AREA.grass, AREA.paved, AREA.runway, AREA.pitch, AREA.water]) {
      for (const a of tile.areas) {
        if (a.kind !== kind) continue;
        const [col, mat] = AREA_LOOK[kind], t = a.tris;
        for (let k = 0; k < t.length; k += 6) {
          const flip = (t[k + 2] - t[k]) * (t[k + 5] - t[k + 1]) - (t[k + 3] - t[k + 1]) * (t[k + 4] - t[k]) > 0;
          const v = [0, 2, 4].map((q) => areas.vert(t[k + q], 0, t[k + q + 1], 0, 1, 0, 0, 0, col, mat));
          areas.tri(v[0], flip ? v[2] : v[1], flip ? v[1] : v[2]);
        }
      }
    }
    const here = linesIn(reg, x0, z0, TILE).sort((a, b) => ORDER.indexOf(a.cls as never) - ORDER.indexOf(b.cls as never));
    for (const l of here) if (l.cls >= LINE.river) { addLine(lines, l, 'edge'); addLine(lines, l, 'top'); }
    const isOld = (l: Line) => { const k = (l.pts.length >> 2) * 2, a = Math.round((l.pts[k] - x0) / step), c = Math.round((l.pts[k + 1] - z0) / step); return (age[Math.max(0, Math.min(CELLS, a)) * (CELLS + 1) + Math.max(0, Math.min(CELLS, c))] ?? 0) > 0.45; };
    for (const l of here) if (l.cls < LINE.river) addLine(lines, l, 'edge', isOld(l));
    for (const l of here) if (l.cls < LINE.river) addLine(lines, l, 'top', isOld(l));
    for (const l of here) if (!isOld(l)) addLine(lines, l, 'paint');
    for (const l of here) {
      if (l.cls >= LINE.river) continue;
      let name = names.indexOf(l.name);
      if (name < 0) name = names.push(l.name) - 1;
      for (let k = 0; k + 3 < l.pts.length; k += 2) {
        const dx = l.pts[k + 2] - l.pts[k], dz = l.pts[k + 3] - l.pts[k + 1], len = Math.hypot(dx, dz);
        if (len < 0.2) continue;
        roads.push(l.pts[k] + dx / 2, l.pts[k + 1] + dz / 2, len, Math.atan2(dx, dz), l.width, l.cls <= LINE.service ? 1 : 0, l.earth ? 1 : 0, name);
      }
    }

    // Trees: mapped ones, woods, parks, and the odd garden tree between houses
    const r = rand(ox, oz);
    const clear = (x: number, z: number) => {
      if (Math.hypot(x, z) < 48 || !free(solid, x, z, 1.2)) return false;
      for (let k = 0; k < roads.length; k += 8) {
        const sx = Math.sin(roads[k + 3]), sz = Math.cos(roads[k + 3]), t = Math.max(-roads[k + 2] / 2, Math.min(roads[k + 2] / 2, (x - roads[k]) * sx + (z - roads[k + 1]) * sz));
        if (Math.hypot(x - roads[k] - sx * t, z - roads[k + 1] - sz * t) < roads[k + 4] / 2 + 1.4) return false;
      }
      return !SITES.some((s) => Math.hypot(s.x - x, s.z - z) < s.r);
    };
    for (let k = 0; k < tile.trees.length; k += 2) if (trees.length < 360 && clear(tile.trees[k], tile.trees[k + 1])) trees.push(tile.trees[k], tile.trees[k + 1], 0.9 + r() * 0.5);
    for (const a of tile.areas) {
      const every = a.kind === AREA.forest ? 110 : a.kind === AREA.grass ? 620 : 0;
      if (!every) continue;
      const t = a.tris;
      for (let k = 0; k < t.length && trees.length < 900; k += 6) {
        const size = Math.abs((t[k + 2] - t[k]) * (t[k + 5] - t[k + 1]) - (t[k + 3] - t[k + 1]) * (t[k + 4] - t[k])) / 2;
        for (let q = Math.floor(size / every + r()); q > 0 && trees.length < 900; q--) {
          let u = r(), v = r();
          if (u + v > 1) { u = 1 - u; v = 1 - v; }
          const x = t[k] + (t[k + 2] - t[k]) * u + (t[k + 4] - t[k]) * v, z = t[k + 1] + (t[k + 3] - t[k + 1]) * u + (t[k + 5] - t[k + 1]) * v;
          if (clear(x, z)) trees.push(x, z, (a.kind === AREA.forest ? 1.1 : 0.9) + r() * 0.8);
        }
      }
    }
    for (let k = 0; k < 46; k++) { const x = x0 + r() * TILE, z = z0 + r() * TILE; if (clear(x, z)) trees.push(x, z, 0.7 + r() * 0.6); }
  }
  for (const s of SITES) {
    if (Math.floor(s.x / TILE) !== i || Math.floor(s.z / TILE) !== j) continue;
    mesh.lift = heightAt(s.x, s.z);
    const f = s.build(mesh, s.x, s.z);
    extra.push(...(Array.isArray(f) ? f : [f]));
  }

  const outlines = [...solid.map((b) => Array.from(b.pts)), ...extra.map((f) => f.pts)];
  const shapes: number[] = [];
  const flat: number[] = [];
  for (const o of outlines) {
    const n = o.length / 2;
    let cx = 0, cz = 0, rad = 0;
    for (let k = 0; k < o.length; k += 2) { cx += o[k] / n; cz += o[k + 1] / n; }
    for (let k = 0; k < o.length; k += 2) rad = Math.max(rad, Math.hypot(o[k] - cx, o[k + 1] - cz));
    shapes.push(flat.length / 2, n, cx, cz, rad);
    for (const v of o) flat.push(v);
  }
  return { id: req.id, kind: 'tile', i, j, buildings: mesh.done(), base: base.done(), areas: drape(areas.done(), ox, oz), lines: drape(lines.done(), ox, oz), contact: drape(contact.done(), ox, oz), trees: new Float32Array(trees), outline: new Float32Array(flat), shapes: new Float32Array(shapes), roads: new Float32Array(roads), names };
}

async function buildChunk(req: WorkerRequest): Promise<ChunkResult> {
  await loadGround();
  const { i, j } = req;
  const x0 = i * CHUNK, z0 = j * CHUNK;
  const ti = Math.floor(x0 / TILE), tj = Math.floor(z0 / TILE);
  const reg = await region(...regionOfTile(ti, tj));
  const m = new MeshBuilder(x0 + CHUNK / 2, z0 + CHUNK / 2);
  const lamps: number[] = [];
  if (reg) {
    const all = reg.tiles[tileIndex(ti, tj)].buildings;
    const near = all.filter((b) => b.cx > x0 - 30 && b.cx < x0 + CHUNK + 30 && b.cz > z0 - 30 && b.cz < z0 + CHUNK + 30);
    for (const b of near) if (b.cx >= x0 && b.cx < x0 + CHUNK && b.cz >= z0 && b.cz < z0 + CHUNK && !reserved(b)) addDetail(m, b);
    const steel = rgb('#565b5f'), pole = rgb('#8d8a84'), wire = rgb('#141414');
    // Nothing may stand on a carriageway, including the one that crosses
    const streets = linesIn(reg, x0 - 40, z0 - 40, CHUNK + 80).filter((l) => l.cls < LINE.track);
    const onRoad = (x: number, z: number) => streets.some((l) => {
      for (let k = 0; k + 3 < l.pts.length; k += 2) {
        const ax = l.pts[k], az = l.pts[k + 1], dx = l.pts[k + 2] - ax, dz = l.pts[k + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(x - ax - dx * t, z - az - dz * t) < l.width / 2 + 0.25) return true;
      }
      return false;
    });
    for (const l of linesIn(reg, x0, z0, CHUNK)) {
      if (l.cls > LINE.service) continue;
      const lit = l.cls <= LINE.secondary;
      const p = l.pts;
      let carry = lit ? 12 : 8;
      let last: V3 | null = null;
      for (let k = 0; k + 3 < p.length; k += 2) {
        const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
        for (; carry < len; carry += lit ? 30 : 26) {
          const side = l.width / 2 + (lit ? 1 : 0.45);
          const x = p[k] + ux * carry + uz * side, z = p[k + 1] + uz * carry - ux * side;
          if (Math.hypot(x, z) < 40 || !free(near, x, z, 0.3) || onRoad(x, z)) { last = null; continue; }
          const rot = Math.atan2(uz, -ux) + Math.PI / 2, foot = heightAt(x, z);
          m.lift = foot;
          if (lit) {
            m.lathe(x, 0, z, [[0.1, 0], [0.06, 7.4]], 6, steel, MAT.plain);
            const ax = x - uz * 1.1, az = z + ux * 1.1;
            m.block((x + ax) / 2, 7.3, (z + az) / 2, 0.08, 0.08, 2.2, Math.atan2(-uz, ux), steel, MAT.plain);
            m.block(ax - uz * 0.3, 7.24, az + ux * 0.3, 0.26, 0.1, 0.7, Math.atan2(-uz, ux), rgb('#efe6d0'), MAT.lamp);
            lamps.push(ax - uz * 0.8, az + ux * 0.8);
            last = null;
            continue;
          }
          m.lathe(x, 0, z, [[0.15, 0], [0.1, 8]], 6, pole, MAT.plain);
          m.block(x, 7.3, z, 1.5, 0.09, 0.09, rot + Math.PI / 2, steel, MAT.plain);
          const at: V3 = [x, 7.2, z];
          if (last) {
            // The famous tangle: a few sagging bundles between poles, up or down the hill
            const climb = heightAt(last[0], last[2]) - foot;
            for (let q = 0; q < 5; q++) {
              const sag = 0.35 + q * 0.28, off = (q - 2) * 0.22, y = 7.25 - q * 0.17;
              let px = last[0] + uz * off, py = y + climb, pz = last[2] - ux * off;
              for (let t = 1; t <= 5; t++) {
                const f = t / 5, nx = last[0] + (at[0] - last[0]) * f + uz * off, nz = last[2] + (at[2] - last[2]) * f - ux * off, ny = y + climb * (1 - f) - Math.sin(f * Math.PI) * sag, h = 0.018 + q * 0.006;
                m.quad([px, py - h, pz], [nx, ny - h, nz], [nx, ny + h, nz], [px, py + h, pz], [0, 0, 1, 1], wire, MAT.plain);
                m.quad([nx, ny - h, nz], [px, py - h, pz], [px, py + h, pz], [nx, ny + h, nz], [0, 0, 1, 1], wire, MAT.plain);
                px = nx; py = ny; pz = nz;
              }
            }
          }
          last = at;
        }
        carry -= len;
      }
      if (l.bridge) for (let k = 0; k + 3 < p.length; k += 2) {
        const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], len = Math.hypot(dx, dz) || 1, rot = Math.atan2(-dz, dx);
        m.lift = heightAt((p[k] + p[k + 2]) / 2, (p[k + 1] + p[k + 3]) / 2);
        for (const side of [-1, 1]) m.block((p[k] + p[k + 2]) / 2 + (dz / len) * side * (l.width / 2 + 0.3), 0, (p[k + 1] + p[k + 3]) / 2 - (dx / len) * side * (l.width / 2 + 0.3), len, 0.95, 0.22, rot, rgb('#b9b3a6'), MAT.plain);
      }
    }
  }
  return { id: req.id, kind: 'chunk', i, j, mesh: m.done(), lamps: new Float32Array(lamps) };
}

const post = self as unknown as { postMessage(m: unknown, t: Transferable[]): void; onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null };
// One at a time, nearest first: the queue is ordered by the main thread
let chain: Promise<unknown> = Promise.resolve();
post.onmessage = ({ data }) => {
  chain = chain.then(async () => {
    if (data.kind === 'tile') {
      const t = await buildTile(data);
      post.postMessage(t, [...buffersOf(t.buildings), ...buffersOf(t.base), ...buffersOf(t.areas), ...buffersOf(t.lines), ...buffersOf(t.contact), t.trees.buffer, t.outline.buffer, t.shapes.buffer, t.roads.buffer] as ArrayBuffer[]);
    } else {
      const c = await buildChunk(data);
      post.postMessage(c, [...buffersOf(c.mesh), c.lamps.buffer] as ArrayBuffer[]);
    }
  }).catch((e) => { console.error('Map worker:', e); post.postMessage({ id: data.id, kind: 'failed' }, []); });
};
