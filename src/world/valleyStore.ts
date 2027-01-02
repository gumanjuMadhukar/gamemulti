import { BuildingFootprint, RoadSeg } from '../types';
import { CHUNK, fetchPacked, TILE } from './valleyFormat';
import type { ChunkResult, TileResult, WorkerRequest } from './valley.worker';

/**
 * Main-thread side of the valley map: asks the worker for tiles, answers "what is near here" for
 * collision, traffic and the minimap, names places, and plans routes across the whole valley.
 */
export const VALLEY_CITIES = new Set(['kathmandu', 'bhaktapur', 'patan']);
/** Edges of the mapped area, a little inside the data */
export const VALLEY_BOUNDS = { minX: -10950, maxX: 16000, minZ: -9450, maxZ: 12050 };

export interface Place { name: string; ne: string; kind: string; x: number; z: number }

type Solid = Pick<TileResult, 'outline' | 'shapes' | 'roads' | 'names'>;
const solids = new Map<string, Solid>();
const waiting = new Map<number, (r: TileResult | ChunkResult | null) => void>();
let worker: Worker | null = null;
let nextId = 1;

function ask(kind: WorkerRequest['kind'], i: number, j: number): Promise<TileResult | ChunkResult | null> {
  if (!worker) {
    worker = new Worker(new URL('./valley.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<TileResult | ChunkResult | { id: number; kind: 'failed' }>) => {
      const done = waiting.get(data.id);
      waiting.delete(data.id);
      done?.(data.kind === 'failed' ? null : data);
    };
  }
  const id = nextId++;
  return new Promise((ok) => { waiting.set(id, ok); worker!.postMessage({ id, kind, i, j } satisfies WorkerRequest); });
}

export async function loadTile(i: number, j: number): Promise<TileResult | null> {
  const t = (await ask('tile', i, j)) as TileResult | null;
  if (t) solids.set(`${i},${j}`, { outline: t.outline, shapes: t.shapes, roads: t.roads, names: t.names });
  return t;
}
export const loadChunk = (i: number, j: number) => ask('chunk', i, j) as Promise<ChunkResult | null>;
export const forgetTile = (i: number, j: number) => { solids.delete(`${i},${j}`); };
export const chunkOf = (v: number) => Math.floor(v / CHUNK);

function* around(x: number, z: number, r: number) {
  for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) {
    const s = solids.get(`${i},${j}`);
    if (s) yield s;
  }
}

export function buildingsNear(x: number, z: number, r: number): BuildingFootprint[] {
  const out: BuildingFootprint[] = [];
  for (const { shapes, outline } of around(x, z, r + 60)) {
    for (let k = 0; k < shapes.length; k += 5) {
      const cx = shapes[k + 2], cz = shapes[k + 3];
      if (Math.hypot(cx - x, cz - z) > r + shapes[k + 4]) continue;
      const points: [number, number][] = [];
      for (let q = 0; q < shapes[k + 1]; q++) points.push([outline[(shapes[k] + q) * 2], outline[(shapes[k] + q) * 2 + 1]]);
      out.push({ points, cx, cz, h: 9, color: '#ffffff' });
    }
  }
  return out;
}

export function roadsNear(x: number, z: number, r: number): RoadSeg[] {
  const out: RoadSeg[] = [];
  for (const { roads: a, names } of around(x, z, r)) {
    for (let k = 0; k < a.length; k += 8) {
      if (Math.abs(a[k] - x) > r || Math.abs(a[k + 1] - z) > r) continue;
      out.push({ x: a[k], z: a[k + 1], len: a[k + 2], rotY: a[k + 3], width: a[k + 4], drivable: a[k + 5] === 1, earth: a[k + 6] === 1, name: names[a[k + 7]] });
    }
  }
  return out;
}

// ---- Places and petrol stations
interface Index { places: [string, string, string, number, number][]; fuel: [number, number][] }
export const valley: { places: Place[]; fuel: [number, number][] } = { places: [], fuel: [] };
let indexLoad: Promise<void> | null = null;
export function loadIndex() {
  indexLoad ??= fetch('/maps/valley/index.json').then((r) => r.json()).then((d: Index) => {
    valley.places = d.places.map(([name, ne, kind, x, z]) => ({ name, ne, kind, x, z }));
    valley.fuel = d.fuel;
  }).catch(() => { indexLoad = null; });
  return indexLoad;
}

const REACH: Record<string, number> = { neighbourhood: 450, quarter: 600, suburb: 1100, hamlet: 500, village: 900, locality: 350, town: 900, city: 700 };
/** Name of the neighbourhood around a point, preferring the most local one */
export function placeAt(x: number, z: number): string {
  let best = '';
  let score = Infinity;
  for (const p of valley.places) {
    const d = Math.hypot(p.x - x, p.z - z) / (REACH[p.kind] ?? 500);
    if (d < score) { score = d; best = p.name; }
  }
  return score < 1.6 ? best : 'Kathmandu Valley';
}

// ---- Routes
interface Graph { x: Float32Array; z: Float32Array; first: Uint32Array; to: Uint32Array; edge: Uint32Array; len: Float32Array; cls: Uint8Array; a: Uint32Array; shape: Float32Array[]; grid: Map<number, number[]> }
let graph: Graph | null = null;
let graphLoad: Promise<void> | null = null;
const CELL = 300;
const cell = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);

export function loadRoutes() {
  graphLoad ??= fetchPacked('/maps/valley/routes.tile').then((r) => {
    if (!r) return;
    const n = r.u32();
    const x = new Float32Array(n), z = new Float32Array(n);
    const grid = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      x[i] = r.i32() / 10; z[i] = r.i32() / 10;
      const k = cell(x[i], z[i]);
      const list = grid.get(k);
      if (list) list.push(i); else grid.set(k, [i]);
    }
    const m = r.u32();
    const a = new Uint32Array(m), b = new Uint32Array(m), cls = new Uint8Array(m), len = new Float32Array(m), shape: Float32Array[] = new Array(m);
    const degree = new Uint32Array(n + 1);
    for (let e = 0; e < m; e++) {
      a[e] = r.u32(); b[e] = r.u32(); cls[e] = r.u8(); len[e] = r.u32() / 10;
      const p = new Float32Array(r.u8() * 2);
      for (let q = 0; q < p.length; q += 2) { p[q] = x[a[e]] + r.i16() / 10; p[q + 1] = z[a[e]] + r.i16() / 10; }
      shape[e] = p;
      degree[a[e]]++; degree[b[e]]++;
    }
    const first = new Uint32Array(n + 1);
    for (let i = 0; i < n; i++) first[i + 1] = first[i] + degree[i];
    const at = first.slice(), to = new Uint32Array(m * 2), edge = new Uint32Array(m * 2);
    for (let e = 0; e < m; e++) { to[at[a[e]]] = b[e]; edge[at[a[e]]++] = e; to[at[b[e]]] = a[e]; edge[at[b[e]]++] = e; }
    graph = { x, z, first, to, edge, len, cls, a, shape, grid };
  }).catch(() => { graphLoad = null; });
  return graphLoad;
}

/** Nearest junction of the street network, or -1 */
function nearest(g: Graph, x: number, z: number) {
  let best = -1, d = Infinity;
  for (let ring = 0; ring < 12 && (best < 0 || ring * CELL < d + CELL); ring++) {
    for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
      for (const k of g.grid.get(cell(x + i * CELL, z + j * CELL)) || []) { const q = Math.hypot(g.x[k] - x, g.z[k] - z); if (q < d) { d = q; best = k; } }
    }
  }
  return best;
}
/** A spot on a real street near (x, z), to put a bike down */
export async function streetNear(x: number, z: number): Promise<{ x: number; z: number; yaw: number }> {
  await loadRoutes();
  const g = graph;
  const k = g ? nearest(g, x, z) : -1;
  if (!g || k < 0) return { x, z, yaw: 0 };
  const e = g.edge[g.first[k]], o = g.to[g.first[k]], p = g.shape[e];
  const fwd = g.a[e] === k;
  const nx = p.length ? p[fwd ? 0 : p.length - 2] : g.x[o], nz = p.length ? p[fwd ? 1 : p.length - 1] : g.z[o];
  return { x: g.x[k], z: g.z[k], yaw: Math.atan2(-(nx - g.x[k]), -(nz - g.z[k])) };
}

/** The closest point on any street to (x, z), and the way the street runs there. With `blocked`, one where the player has room to stand. */
export async function streetPointNear(x: number, z: number, blocked?: (x: number, z: number) => boolean): Promise<{ x: number; z: number; yaw: number }> {
  await loadRoutes();
  const g = graph;
  let best = { x, z, yaw: 0 }, d = Infinity;
  if (!g) return best;
  const line = (ax: number, az: number, bx: number, bz: number) => {
    const ux = bx - ax, uz = bz - az, l2 = ux * ux + uz * uz;
    if (!l2) return;
    const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l2));
    const px = ax + ux * t, pz = az + uz * t, q = (px - x) ** 2 + (pz - z) ** 2;
    if (q >= d || (blocked && q > 250 * 250)) return;
    const yaw = Math.atan2(-ux, -uz);
    if (!blocked?.(px, pz)) { d = q; best = { x: px, z: pz, yaw }; return; }
    // Along the street from there, a step at a time both ways
    const l = Math.sqrt(l2);
    for (const way of [1, -1]) for (let s = 1.5; s < 120; s += 1.5) {
      const k = t + (way * s) / l;
      if (k < 0 || k > 1 || q + s * s >= d) break;
      const sx = ax + ux * k, sz = az + uz * k;
      if (!blocked(sx, sz)) { d = (sx - x) ** 2 + (sz - z) ** 2; best = { x: sx, z: sz, yaw }; break; }
    }
  };
  for (let k = 0; k < g.x.length; k++) for (let i = g.first[k]; i < g.first[k + 1]; i++) {
    const e = g.edge[i];
    if (g.a[e] !== k) continue; // every street once, from its first end
    let ax = g.x[k], az = g.z[k];
    const p = g.shape[e], o = g.to[i];
    for (let q = 0; q < p.length; q += 2) { line(ax, az, p[q], p[q + 1]); ax = p[q]; az = p[q + 1]; }
    line(ax, az, g.x[o], g.z[o]);
  }
  return d === Infinity ? streetNear(x, z) : best;
}

// Time per metre: main roads are preferred, as a local would
const COST = [0.62, 0.68, 0.75, 0.85, 1.1, 1.5];

interface Pt { x: number; z: number }
function plan(g: Graph, sx: number, sz: number, tx: number, tz: number): Pt[] | null {
  const start = nearest(g, sx, sz), goal = nearest(g, tx, tz);
  if (start < 0 || goal < 0) return null;
  const n = g.x.length;
  const cost = new Float32Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), from = new Int32Array(n).fill(-1);
  const heap: number[] = [], key: number[] = [];
  const push = (v: number, k: number) => { let i = heap.length; heap.push(v); key.push(k); while (i) { const p = (i - 1) >> 1; if (key[p] <= k) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = v; key[i] = k; };
  const pop = () => { const top = heap[0], v = heap.pop()!, k = key.pop()!; const len = heap.length; if (len) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= len) break; if (c + 1 < len && key[c + 1] < key[c]) c++; if (key[c] >= k) break; heap[i] = heap[c]; key[i] = key[c]; i = c; } heap[i] = v; key[i] = k; } return top; };
  const guess = (i: number) => Math.hypot(g.x[i] - g.x[goal], g.z[i] - g.z[goal]) * COST[0];
  const closed = new Uint8Array(n);
  cost[start] = 0;
  push(start, guess(start));
  while (heap.length) {
    const u = pop();
    if (u === goal) break;
    if (closed[u]) continue;
    closed[u] = 1;
    for (let q = g.first[u]; q < g.first[u + 1]; q++) {
      const v = g.to[q], e = g.edge[q], c = cost[u] + g.len[e] * COST[g.cls[e]];
      if (c < cost[v]) { cost[v] = c; via[v] = e; from[v] = u; push(v, c + guess(v)); }
    }
  }
  if (start !== goal && from[goal] < 0) return null;
  const out: Pt[] = [{ x: tx, z: tz }];
  for (let v = goal; v !== start; v = from[v]) {
    out.push({ x: g.x[v], z: g.z[v] });
    const p = g.shape[via[v]], fwd = g.a[via[v]] === from[v];
    for (let q = 0; q < p.length; q += 2) { const k = fwd ? p.length - 2 - q : q; out.push({ x: p[k], z: p[k + 1] }); }
  }
  out.push({ x: g.x[start], z: g.z[start] }, { x: sx, z: sz });
  return out.reverse();
}

let last: { tx: number; tz: number; path: Pt[]; at: number } | null = null;
/**
 * Route for the minimap, asked for many times a second. The planned route is reused and trimmed while the
 * rider follows it, and planned again only after leaving it or choosing another destination.
 */
export function valleyRoute(sx: number, sz: number, tx: number, tz: number): Pt[] | null {
  if (!graph) { loadRoutes(); return null; }
  if (last && last.tx === tx && last.tz === tz) {
    let best = -1, d = Infinity, bx = 0, bz = 0;
    const p = last.path;
    for (let i = 0; i + 1 < p.length && i < 60; i++) {
      const dx = p[i + 1].x - p[i].x, dz = p[i + 1].z - p[i].z, l = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((sx - p[i].x) * dx + (sz - p[i].z) * dz) / l));
      const q = Math.hypot(p[i].x + dx * t - sx, p[i].z + dz * t - sz);
      if (q < d) { d = q; best = i; bx = p[i].x + dx * t; bz = p[i].z + dz * t; }
    }
    if (d < 35 || performance.now() - last.at < 1500) {
      if (best > 0) last.path = [{ x: bx, z: bz }, ...p.slice(best + 1)];
      return [{ x: sx, z: sz }, ...last.path];
    }
  }
  const path = plan(graph, sx, sz, tx, tz);
  last = path && { tx, tz, path, at: performance.now() };
  return path;
}

/** Every street of the network by class, for drawing the big map */
export function streetPaths(): Path2D[] | null {
  const g = graph;
  if (!g) return null;
  const out = Array.from({ length: 6 }, () => new Path2D());
  const b = new Uint32Array(g.a.length);
  for (let i = 0; i < g.x.length; i++) for (let q = g.first[i]; q < g.first[i + 1]; q++) if (g.a[g.edge[q]] === i) b[g.edge[q]] = g.to[q];
  for (let e = 0; e < g.a.length; e++) {
    const p = out[g.cls[e]], s = g.shape[e];
    p.moveTo(g.x[g.a[e]], g.z[g.a[e]]);
    for (let q = 0; q < s.length; q += 2) p.lineTo(s[q], s[q + 1]);
    p.lineTo(g.x[b[e]], g.z[b[e]]);
  }
  return out;
}
