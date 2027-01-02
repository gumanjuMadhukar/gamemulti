// Cuts the Classic battlefield out of the valley map: which squares are houses, the street graph, and where loot lies.
//   node scripts/royale/build.mjs        (after scripts/valley/build.mjs)
// Output: public/maps/royale/bhaktapur.json. Map data (c) OpenStreetMap contributors, ODbL 1.0.
import { readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const CX = 12070, CZ = 3600, SIZE = 3000, CELL = 2, N = SIZE / CELL, OX = CX - SIZE / 2, OZ = CZ - SIZE / 2;
const tmp = join(tmpdir(), `valley-worker-${process.pid}.mjs`);
buildSync({ entryPoints: ['src/world/valley.worker.ts'], bundle: true, format: 'esm', outfile: tmp, logLevel: 'error' });
globalThis.self = globalThis;
globalThis.fetch = async (u) => { try { return new Response(readFileSync('public' + u)); } catch { return new Response(null, { status: 404 }); } };
let done; globalThis.postMessage = (m) => done(m);
await import(pathToFileURL(tmp).href); rmSync(tmp);
const bits = new Uint8Array(Math.ceil((N * N) / 8)), index = new Map(), nodes = [], edges = new Set();
const node = (x, z) => { const k = `${Math.round(x / 2)},${Math.round(z / 2)}`; if (!index.has(k)) { index.set(k, nodes.length); nodes.push([+x.toFixed(1), +z.toFixed(1)]); } return index.get(k); };
let houses = 0; const yards = [];
for (let i = Math.floor(OX / 400); i <= Math.floor((OX + SIZE) / 400); i++) for (let j = Math.floor(OZ / 400); j <= Math.floor((OZ + SIZE) / 400); j++) {
  const t = await new Promise((ok) => { done = ok; globalThis.onmessage({ data: { id: 1, kind: 'tile', i, j } }); });
  for (let s = 0; s < t.shapes.length; s += 5) {
    const p = []; for (let q = 0; q < t.shapes[s + 1]; q++) p.push([t.outline[(t.shapes[s] + q) * 2], t.outline[(t.shapes[s] + q) * 2 + 1]]);
    const xs = p.map((v) => v[0]), zs = p.map((v) => v[1]); houses++;
    for (let z = Math.floor((Math.min(...zs) - OZ) / CELL); z <= (Math.max(...zs) - OZ) / CELL; z++) for (let x = Math.floor((Math.min(...xs) - OX) / CELL); x <= (Math.max(...xs) - OX) / CELL; x++) {
      if (x < 0 || z < 0 || x >= N || z >= N) continue;
      const px = OX + (x + 0.5) * CELL, pz = OZ + (z + 0.5) * CELL; let c = false;
      for (let a = 0, b = p.length - 1; a < p.length; b = a++) if (p[a][1] > pz !== p[b][1] > pz && px < ((p[b][0] - p[a][0]) * (pz - p[a][1])) / (p[b][1] - p[a][1]) + p[a][0]) c = !c;
      if (c) { const k = z * N + x; bits[k >> 3] |= 1 << (k & 7); }
    }
    if (houses % 3 === 0) yards.push([(Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...zs) + 2.5]);
  }
  for (let r = 0; r < t.roads.length; r += 8) { const [x, z, len, a] = t.roads.slice(r, r + 4), hx = (Math.sin(a) * len) / 2, hz = (Math.cos(a) * len) / 2; if (Math.abs(x - CX) > SIZE / 2 || Math.abs(z - CZ) > SIZE / 2) continue; const steps = Math.max(1, Math.round(len / 30)); let last = node(x - hx, z - hz); for (let s = 1; s <= steps; s++) { const n = node(x - hx + (2 * hx * s) / steps, z - hz + (2 * hz * s) / steps); if (n !== last) edges.add(last < n ? `${last},${n}` : `${n},${last}`); last = n; } }
}
const solid = (x, z) => { const i = Math.floor((x - OX) / CELL), j = Math.floor((z - OZ) / CELL), k = j * N + i; return i >= 0 && j >= 0 && i < N && j < N && (bits[k >> 3] & (1 << (k & 7))) !== 0; };
// Loot: along streets and behind houses, thinned so that it is never closer than 9 m together
let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const loot = [], grid = new Set();
for (const [x, z] of [...yards, ...nodes.map(([x, z]) => [x + (rnd() - 0.5) * 7, z + (rnd() - 0.5) * 7])].sort(() => rnd() - 0.5)) { const k = `${Math.round(x / 15)},${Math.round(z / 15)}`; if (grid.has(k) || solid(x, z) || Math.hypot(x - CX, z - CZ) > SIZE * 0.49) continue; grid.add(k); loot.push([+x.toFixed(1), +z.toFixed(1)]); if (loot.length >= 1100) break; }
// Recall towers: real squares and crossings spread over the map
const towers = [[12058, 3686], [12665, 3425], [11880, 3560]]; for (const [a, d] of [[0.6, 900], [2.2, 850], [3.9, 950], [5.3, 900]]) { const x = CX + Math.cos(a) * d, z = CZ + Math.sin(a) * d; towers.push(nodes.reduce((b, n) => (Math.hypot(n[0] - x, n[1] - z) < Math.hypot(b[0] - x, b[1] - z) ? n : b))); }
mkdirSync('public/maps/royale', { recursive: true });
writeFileSync('public/maps/royale/bhaktapur.json', JSON.stringify({ ox: OX, oz: OZ, n: N, cell: CELL, grid: Buffer.from(bits).toString('base64'), nodes, edges: [...edges].map((e) => e.split(',').map(Number)), loot, towers }));
console.log(`${houses} houses, ${nodes.length} street points, ${edges.size} links, ${loot.length} loot spots, towers ${towers.length}`);
process.exit(0);
