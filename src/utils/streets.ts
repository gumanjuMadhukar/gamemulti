import type { BuildingFootprint, RoadSeg } from '../types';
import { hitsBuilding, hitsMonument } from './collision';
import type { Surface } from './bikeSim';

export interface StreetNode { x: number; z: number; out: StreetEdge[] }
export interface StreetEdge { from: StreetNode; to: StreetNode; len: number; dx: number; dz: number; width: number; /** Streets with the same number can be reached from one another */ part: number }

const CELL = 20;
let grid = new Map<string, RoadSeg[]>();

function distTo(r: RoadSeg, x: number, z: number) {
  const dx = Math.sin(r.rotY);
  const dz = Math.cos(r.rotY);
  const t = Math.max(-r.len / 2, Math.min(r.len / 2, (x - r.x) * dx + (z - r.z) * dz));
  return Math.hypot(x - r.x - dx * t, z - r.z - dz * t);
}

export function indexRoads(roads: RoadSeg[]) {
  grid = new Map();
  for (const r of roads) {
    const h = r.len / 2 + r.width;
    for (let i = Math.floor((r.x - h) / CELL); i <= Math.floor((r.x + h) / CELL); i++) {
      for (let j = Math.floor((r.z - h) / CELL); j <= Math.floor((r.z + h) / CELL); j++) {
        const k = `${i},${j}`;
        const list = grid.get(k);
        if (list) list.push(r);
        else grid.set(k, [r]);
      }
    }
  }
}

/** What the tyres are on. Matches the look of the ground: paved square, tarmac streets, packed earth beyond. */
export function surfaceAt(x: number, z: number): Surface {
  for (const r of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) if (distTo(r, x, z) < r.width / 2 + 0.2) return r.earth ? 'earth' : 'asphalt';
  return Math.hypot(x, z) < 62 ? 'paving' : 'earth';
}

/** Is a straight street clear of the hand-built square, its monuments and the walk-in home? */
function clearRun(r: RoadSeg) {
  for (let d = -r.len / 2; d <= r.len / 2; d += 2) {
    const x = r.x + Math.sin(r.rotY) * d;
    const z = r.z + Math.cos(r.rotY) * d;
    if (hitsMonument(x, z, 1.6) || (x > -14 && x < 21 && z > -13 && z < 15)) return false;
  }
  return true;
}

/** Directed graph of the streets that traffic may use */
export function buildGraph(roads: RoadSeg[]): StreetEdge[] {
  const nodes = new Map<string, StreetNode>();
  const node = (x: number, z: number) => {
    const k = `${Math.round(x * 2)},${Math.round(z * 2)}`;
    let n = nodes.get(k);
    if (!n) nodes.set(k, (n = { x, z, out: [] }));
    return n;
  };
  let pool = roads.filter((r) => r.drivable && clearRun(r));
  // Old towns can be almost fully pedestrian on the map; motorbikes and taxis use those lanes in real life
  if (pool.reduce((s, r) => s + r.len, 0) < 350) pool = roads.filter((r) => r.width > 4 && clearRun(r));
  const edges: StreetEdge[] = [];
  for (const r of pool) {
    const dx = Math.sin(r.rotY);
    const dz = Math.cos(r.rotY);
    const a = node(r.x - (dx * r.len) / 2, r.z - (dz * r.len) / 2);
    const b = node(r.x + (dx * r.len) / 2, r.z + (dz * r.len) / 2);
    if (a === b) continue;
    for (const [from, to, s] of [[a, b, 1], [b, a, -1]] as const) {
      const e = { from, to, len: r.len, dx: dx * s, dz: dz * s, width: r.width, part: -1 };
      from.out.push(e);
      edges.push(e);
    }
  }
  let part = 0;
  for (const start of edges) {
    if (start.part >= 0) continue;
    const queue = [start];
    start.part = part;
    for (let e = queue.pop(); e; e = queue.pop()) {
      for (const o of e.to.out) if (o.part < 0) { o.part = part; queue.push(o); }
    }
    part++;
  }
  return edges;
}

/** First kerbside gap, nearest the square, that fits a small filling station */
export function findPumpSite(roads: RoadSeg[], buildings: BuildingFootprint[]) {
  for (const room of [3.6, 2.8, 2.2]) {
    let best: { x: number; z: number; rot: number } | null = null;
    let bestD = Infinity;
    for (const r of roads) {
      if (r.len < 6) continue;
      for (const side of [1, -1]) for (const along of [0, -r.len / 4, r.len / 4]) {
        const off = side * (r.width / 2 + room + 0.4);
        const x = r.x + Math.sin(r.rotY) * along + Math.cos(r.rotY) * off;
        const z = r.z + Math.cos(r.rotY) * along - Math.sin(r.rotY) * off;
        const d = Math.hypot(x, z);
        if (d < 32 || d >= bestD || hitsMonument(x, z, room + 0.5) || hitsBuilding(x, z, buildings, room)) continue;
        if (roads.some((o) => o !== r && Math.abs(o.x - x) < 90 && Math.abs(o.z - z) < 90 && distTo(o, x, z) < o.width / 2 + room * 0.8)) continue;
        best = { x, z, rot: r.rotY - (side * Math.PI) / 2 };
        bestD = d;
      }
    }
    if (best) return best;
  }
  return null;
}
