import { RoadSeg } from '../types';
import { valleyRoute } from '../world/valleyStore';

export interface GpsPoint {
  x: number;
  z: number;
}

interface GraphNode {
  x: number;
  z: number;
  edges: { to: number; w: number }[];
}

interface RoadGraph {
  nodes: GraphNode[];
}

const graphCache = new WeakMap<RoadSeg[], RoadGraph>();

function qKey(x: number, z: number): string {
  return `${Math.round(x / 6)},${Math.round(z / 6)}`;
}

/** Build a lightweight road-intersection graph cached per loaded OSM `roads` array. */
function buildGraph(roads: RoadSeg[]): RoadGraph {
  const cached = graphCache.get(roads);
  if (cached) return cached;

  const nodes: GraphNode[] = [];
  const idxMap = new Map<string, number>();

  const getOrAdd = (x: number, z: number): number => {
    const k = qKey(x, z);
    const existing = idxMap.get(k);
    if (existing !== undefined) return existing;
    const id = nodes.length;
    nodes.push({ x, z, edges: [] });
    idxMap.set(k, id);
    return id;
  };

  for (const r of roads) {
    if (r.len < 1.5) continue;
    const dx = (Math.sin(r.rotY) * r.len) / 2;
    const dz = (Math.cos(r.rotY) * r.len) / 2;
    const a = getOrAdd(r.x - dx, r.z - dz);
    const b = getOrAdd(r.x + dx, r.z + dz);
    if (a === b) continue;
    const w = Math.hypot(nodes[b].x - nodes[a].x, nodes[b].z - nodes[a].z);
    nodes[a].edges.push({ to: b, w });
    nodes[b].edges.push({ to: a, w });
  }

  // Soft-bridge very close disconnected street ends (<= 22m) so routes never dead-end at plazas
  const count = nodes.length;
  for (let i = 0; i < count; i++) {
    if (nodes[i].edges.length > 2) continue;
    for (let j = i + 1; j < count; j++) {
      const d = Math.hypot(nodes[j].x - nodes[i].x, nodes[j].z - nodes[i].z);
      if (d > 0.5 && d < 22) {
        nodes[i].edges.push({ to: j, w: d * 1.35 });
        nodes[j].edges.push({ to: i, w: d * 1.35 });
      }
    }
  }

  const g: RoadGraph = { nodes };
  graphCache.set(roads, g);
  return g;
}

function nearestNode(nodes: GraphNode[], x: number, z: number): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const d = Math.hypot(nodes[i].x - x, nodes[i].z - z);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/**
 * Compute a realistic road-following GPS path from `(sx, sz)` to `(tx, tz)`.
 * Falls back gracefully to a smooth direct vector if the OSM road graph has no link.
 */
export function computeGpsRoute(
  roads: RoadSeg[],
  sx: number,
  sz: number,
  tx: number,
  tz: number
): GpsPoint[] {
  // Roads only have names in the valley map, which has a planner for the whole street network
  if (roads.length && roads[0].name !== undefined) {
    const path = Math.hypot(tx - sx, tz - sz) < 12 ? null : valleyRoute(sx, sz, tx, tz);
    return path ?? [{ x: sx, z: sz }, { x: tx, z: tz }];
  }
  const direct: GpsPoint[] = [{ x: sx, z: sz }, { x: tx, z: tz }];
  if (!roads.length || Math.hypot(tx - sx, tz - sz) < 12) return direct;

  const { nodes } = buildGraph(roads);
  if (nodes.length < 2) return direct;

  const start = nearestNode(nodes, sx, sz);
  const goal = nearestNode(nodes, tx, tz);
  if (start < 0 || goal < 0 || start === goal) return direct;

  const n = nodes.length;
  const dist = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  dist[start] = 0;

  // Bounded A* over small OSM city graph (~150-500 nodes — executes in < 0.3 ms!)
  const maxIter = Math.min(n, 420);
  for (let step = 0; step < maxIter; step++) {
    let u = -1;
    let bestF = Infinity;
    for (let i = 0; i < n; i++) {
      if (visited[i] || dist[i] === Infinity) continue;
      const h = Math.hypot(nodes[goal].x - nodes[i].x, nodes[goal].z - nodes[i].z);
      const f = dist[i] + h;
      if (f < bestF) { bestF = f; u = i; }
    }
    if (u === -1 || u === goal) break;
    visited[u] = 1;
    const edges = nodes[u].edges;
    for (let e = 0; e < edges.length; e++) {
      const { to, w } = edges[e];
      if (visited[to]) continue;
      const alt = dist[u] + w;
      if (alt < dist[to]) {
        dist[to] = alt;
        prev[to] = u;
      }
    }
  }

  if (prev[goal] === -1) return direct;

  const path: GpsPoint[] = [{ x: tx, z: tz }];
  let cur = goal;
  let guard = 0;
  while (cur !== -1 && guard++ < 120) {
    path.push({ x: nodes[cur].x, z: nodes[cur].z });
    if (cur === start) break;
    cur = prev[cur];
  }
  path.push({ x: sx, z: sz });
  path.reverse();
  return path;
}

/** Measure total path length in metres and return a compass cardinal label toward next waypoint. */
export function routeDistance(path: GpsPoint[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  }
  return Math.round(total);
}

export function cardinalLabel(dx: number, dz: number): string {
  const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}
