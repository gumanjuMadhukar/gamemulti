// Real ground height for the valley map, written to public/maps/valley/ground.tile.
//   node scripts/valley/terrain.mjs <folder with terrarium tiles named 12-x-y.png>     (lists missing tiles and stops)
// Tiles: https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/<x>/<y>.png (Terrain Tiles on AWS: SRTM and others)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, inflateSync } from 'node:zlib';

const dir = process.argv[2], OUT = join(dirname(fileURLToPath(import.meta.url)), '../../public/maps/valley/ground.tile');
const LAT0 = 27.7042, LON0 = 85.3068, M_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180), M_LAT = 111132;
// The corners of every 25 m cell are also corners of the streamed ground, so streets lie exactly on it
const CELL = 25, X0 = -11600, Z0 = -10400, NX = 1129, NZ = 925, UNIT = 0.05, ZOOM = 12;
/** Places built by hand on level ground: x, z, level radius, radius at which the real slope is back */
const LEVEL = [[0, 0, 60, 130], [100, 28, 30, 80], [12072, 3672, 52, 120], [12671, 3407, 26, 70], [1812, 3420, 55, 120], [5452, -1910, 62, 130], [-1617, -1193, 32, 75], [4125, -697, 26, 70], [527, 407, 22, 60], [500, 401, 22, 60], [841, -400, 24, 60], [936, -411, 12, 40], [1508, 650, 95, 170], [1313, -1273, 45, 100], [808, 1028, 135, 220], [11936, -1350, 18, 50], [3852, -1298, 16, 45], [535, -352, 10, 35], [268, -1206, 14, 45]];

function png(file) {
  const b = readFileSync(file); let p = 8, w = 0, h = 0, ch = 3; const idat = [];
  while (p < b.length) { const len = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8); if (type === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); ch = b[p + 17] === 6 ? 4 : 3; } else if (type === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + len)); p += 12 + len; }
  const d = inflateSync(Buffer.concat(idat)), st = w * ch, o = Buffer.alloc(st * h);
  for (let y = 0; y < h; y++) { const f = d[y * (st + 1)]; for (let x = 0; x < st; x++) {
    const a = x >= ch ? o[y * st + x - ch] : 0, u = y ? o[(y - 1) * st + x] : 0, c = x >= ch && y ? o[(y - 1) * st + x - ch] : 0; let q = 0;
    if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
    o[y * st + x] = d[y * (st + 1) + 1 + x] + q; } }
  return (x, y) => { const i = y * st + x * ch; return o[i] * 256 + o[i + 1] + o[i + 2] / 256 - 32768; };
}
const N = 256 * 2 ** ZOOM, PX = (x) => ((LON0 + x / M_LON + 180) / 360) * N - 0.5, PY = (z) => { const r = ((LAT0 - z / M_LAT) * Math.PI) / 180; return ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * N - 0.5; };
const tiles = new Map(), missing = [];
for (let tx = Math.floor((PX(X0) - 1) / 256); tx <= Math.floor((PX(X0 + NX * CELL) + 1) / 256); tx++) for (let ty = Math.floor((PY(Z0) - 1) / 256); ty <= Math.floor((PY(Z0 + NZ * CELL) + 1) / 256); ty++) { const f = join(dir, `${ZOOM}-${tx}-${ty}.png`); if (existsSync(f)) tiles.set(`${tx},${ty}`, png(f)); else missing.push(`${ZOOM}/${tx}/${ty}`); }
if (missing.length) { console.log(missing.join('\n')); process.exit(2); }
const px = (x, y) => tiles.get(`${Math.floor(x / 256)},${Math.floor(y / 256)}`)(((x % 256) + 256) % 256, ((y % 256) + 256) % 256);
let g = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = PX(X0 + i * CELL), y = PY(Z0 + j * CELL), a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b; g[j * NX + i] = (px(a, b) * (1 - u) + px(a + 1, b) * u) * (1 - v) + (px(a, b + 1) * (1 - u) + px(a + 1, b + 1) * u) * v; }
// The radar measured roofs as well as streets: a smooth over about two houses leaves the hill and takes away the bumps
const K = [0.06, 0.24, 0.4, 0.24, 0.06];
for (let pass = 0; pass < 2; pass++) for (const [dx, dz] of [[1, 0], [0, 1]]) { const o = new Float32Array(g.length); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { let s = 0; for (let k = -2; k <= 2; k++) s += K[k + 2] * g[Math.max(0, Math.min(NZ - 1, j + k * dz)) * NX + Math.max(0, Math.min(NX - 1, i + k * dx))]; o[j * NX + i] = s; } g = o; }
for (const [x, z, r, far] of LEVEL) {
  let s = 0, n = 0; const each = (f) => { for (let j = Math.floor((z - far - Z0) / CELL); j <= (z + far - Z0) / CELL + 1; j++) for (let i = Math.floor((x - far - X0) / CELL); i <= (x + far - X0) / CELL + 1; i++) f(j * NX + i, Math.hypot(X0 + i * CELL - x, Z0 + j * CELL - z)); };
  each((k, d) => { if (d < r + CELL * 0.6) { s += g[k]; n++; } });
  // A cell wider than asked, because the surface between two corners is flat
  each((k, d) => { const t = Math.max(0, Math.min(1, (d - r - CELL) / (far - r))), w = t * t * (3 - 2 * t); g[k] = (s / n) * (1 - w) + g[k] * w; });
}
const base = Math.round(g[Math.round(-Z0 / CELL) * NX + Math.round(-X0 / CELL)]), head = Buffer.alloc(18), body = Buffer.alloc(g.length * 2);
head.writeInt32LE(X0, 0); head.writeInt32LE(Z0, 4); head.writeUInt16LE(CELL, 8); head.writeUInt16LE(NX, 10); head.writeUInt16LE(NZ, 12); head.writeUInt16LE(base, 14); head.writeUInt16LE(UNIT * 1000, 16);
// Differences between neighbours pack far better than the heights themselves
for (let j = 0; j < NZ; j++) for (let i = 0, last = 0; i < NX; i++) { const v = Math.max(-32000, Math.min(32000, Math.round((g[j * NX + i] - base) / UNIT))); body.writeInt16LE(((v - last + 32768) & 65535) - 32768, (j * NX + i) * 2); last = v; }
const z = gzipSync(Buffer.concat([head, body]), { level: 9 }); writeFileSync(OUT, z);
const at = (x, z2) => g[Math.round((z2 - Z0) / CELL) * NX + Math.round((x - X0) / CELL)];
console.log((z.length / 1e3).toFixed(0), 'KB, base', base, 'm'); for (const [n, x, z2] of [['Taumadhi', 12072, 3672], ['Dattatreya', 12671, 3407], ['Hanumante', 12000, 4200], ['Swayambhu top', -1617, -1193], ['300 m east of it', -1317, -1193], ['Boudha', 5452, -1910], ['Patan', 1812, 3420], ['Changu', 11936, -1350], ['Thamel', 268, -1206]]) console.log(n, Math.round(at(x, z2)), 'm');
