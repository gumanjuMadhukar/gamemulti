// Finds a front for each real shop around Taumadhi square and writes src/data/taumadhiPlaces.ts.
//   node scripts/valley/taumadhi-places.mjs <named places from OpenStreetMap, one JSON array per line>
// Each line: [metres from the square, x, z, 'n' or 'w', name, Nepali name, kind, cuisine]
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const R = 1600, houses = [];
for (const i of [7]) for (const j of [2]) {
  const b = gunzipSync(readFileSync(join(root, `public/maps/valley/${i}_${j}.tile`))); let p = 1; const u8 = () => b[p++], u16 = () => (p += 2, b.readUInt16LE(p - 2)), u32 = () => (p += 4, b.readUInt32LE(p - 4)), i16 = () => (p += 2, b.readInt16LE(p - 2)), cx = (i + 0.5) * R, cz = (j + 0.5) * R, pts = (n) => Array.from({ length: n }, () => [cx + i16() / 20, cz + i16() / 20]);
  for (let n = u16(); n > 0; n--) { const len = u8(); p += len; }
  for (let n = u16(); n > 0; n--) { p += 3; p += 2; pts(u8()); }
  for (let t = 0; t < 16; t++) { for (let n = u16(); n > 0; n--) { const k = u8(); u8(); houses.push({ kind: k >> 3, p: pts(u8()) }); } for (let n = u8(); n > 0; n--) { u8(); pts(u32()); } pts(u16()); }
}
const inside = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const near = houses.filter((h) => Math.hypot(h.p[0][0] - 12072, h.p[0][1] - 3672) < 280), blocked = (x, z) => near.some((h) => inside(h.p, x, z));
// Hand-built things in the square that the map does not know: temples, cafe, the two stalls
const KEEP = [[12081, 3644, 15], [12091, 3679, 13], [12063, 3670, 9], [12082.5, 3694, 4.5], [12062, 3693.2, 6.5]];
const KIND = { restaurant: 'restaurant', cafe: 'cafe', hanicraft: 'craft', handicraft: 'craft', confectionery: 'sweets', clothes: 'clothes', guest_house: 'lodge', hotel: 'lodge', musical_instrument: 'music', houseware: 'houseware', beauty: 'beauty', cosmetics: 'beauty', greengrocer: 'fruit', convenience: 'store', shoes: 'shoes', pottery: 'pottery', gift: 'craft', mobile_phone: 'phone' };
const special = (n, k) => (k === 'guest_house' ? 'lodge' : /chiya|bhatti/i.test(n) ? 'tea' : /dahi/i.test(n) ? 'curd' : /tapari/i.test(n) ? 'newari' : /bara|newari|newa |laha/i.test(n) && !/lahaping/i.test(n) ? 'newari' : /lahaping/i.test(n) ? 'laphing' : /wood/i.test(n) ? 'wood' : /paper/i.test(n) ? 'paper' : /khukuri/i.test(n) ? 'khukuri' : KIND[k]);
const people = [['hari', 0], ['rekha', 1], ['uncle', 0], ['sita', 1], ['kiran', 0], ['gita', 1], ['elder', 0], ['aama', 1], ['student', 0], ['maya', 1]], taken = [], out = [], left = [];
for (const [d, x, z, , name, ne, kind] of readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l))) {
  const wares = special(name, kind);
  if (!wares || d > 160) { left.push(`${name} (${kind})`); continue; }
  let best = null;
  for (const h of near) for (let i = 0; i < h.p.length; i++) {
    const a = h.p[i], b = h.p[(i + 1) % h.p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 2.1 || h.kind === 1) continue;
    for (let t = 1.05; t <= len - 1.05; t += 0.35) {
      const wx = a[0] + ((b[0] - a[0]) * t) / len, wz = a[1] + ((b[1] - a[1]) * t) / len, far = Math.hypot(wx - x, wz - z);
      if (far > 15 || (best && far >= best.far)) continue;
      let nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len;
      if (inside(h.p, wx + nx * 0.3, wz + nz * 0.3)) { nx = -nx; nz = -nz; }
      const sx = nz, sz = -nx;
      // Room for the stall, the customer and the camera over their shoulder
      let ok = !taken.some((q) => Math.hypot(q[0] - wx, q[1] - wz) < 3.6) && !KEEP.some((q) => Math.hypot(q[0] - wx, q[1] - wz) < q[2]);
      for (let f = 0.35; ok && f <= 3.9; f += 0.35) for (const s of f < 2.4 ? [-1, 0, 1] : [0, 0.6, 1.2]) if (blocked(wx + nx * f + sx * s, wz + nz * f + sz * s)) ok = false;
      if (ok) best = { far, wx, wz, rot: Math.atan2(nx, nz), nx, nz };
    }
  }
  if (!best) { left.push(`${name} (no open front within 15 m)`); continue; }
  taken.push([best.wx, best.wz]);
  const [keeper, woman] = people[out.length % people.length];
  out.push({ id: `real-${out.length}`, door: wares, name: name === name.toUpperCase() && name.length > 4 ? name.replace(/\w+/g, (q) => q[0] + q.slice(1).toLowerCase()) : name, sign: ne, x: +(best.wx + best.nx * 0.3).toFixed(2), z: +(best.wz + best.nz * 0.3).toFixed(2), rot: +best.rot.toFixed(3), keeper, ...(woman ? { woman: true } : {}), moved: +best.far.toFixed(1) });
}
writeFileSync(join(root, 'src/data/taumadhiPlaces.ts'), `import type { RealPlace } from './shops';\n\n/** Real shops, cafes and lodges around Taumadhi square. Names and places (c) OpenStreetMap contributors, ODbL. Written by scripts/valley/taumadhi-places.mjs. */\nexport const TAUMADHI_PLACES: RealPlace[] = [\n${out.map(({ moved, ...o }) => `  ${JSON.stringify(o).replace(/"(\w+)":/g, '$1: ').replace(/,(?=\w+: )/g, ', ')}`).join(',\n')}\n];\n`);
console.log(out.map((o) => `${o.name} -> ${o.door}, door ${o.moved} m from the mapped point`).join('\n')); console.log('left out:', left.join('; '));
