// Turns an OpenStreetMap extract into the game's Kathmandu Valley map.
//
//   curl -LO https://download.geofabrik.de/asia/nepal/nepal-latest.osm.pbf
//   node scripts/valley/build.mjs nepal-latest.osm.pbf [folder with terrarium elevation tiles]
//
// Output goes to public/maps/valley/. Map data (c) OpenStreetMap contributors, ODbL 1.0.
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, inflateSync } from 'node:zlib';
import { Earcut } from '../../node_modules/three/src/extras/Earcut.js';
import { readPbf } from './osm-pbf.mjs';
import { LANDMARK_SITES } from './landmark-sites.mjs';

const [pbf, demDir] = process.argv.slice(2);
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../public/maps/valley');

// ---- Same projection as src/utils/osm.ts: metres east and south of Basantapur
const LAT0 = 27.7042, LON0 = 85.3068;
const M_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180), M_LAT = 111132;
const BOX = { s: 27.595, w: 85.195, n: 27.79, e: 85.47 };
const X = (lon) => (lon - LON0) * M_LON;
const Z = (lat) => (LAT0 - lat) * M_LAT;

/** A region is one file; a tile is the piece of it that is drawn or dropped at once. */
export const REGION = 1600, TILE = 400, Q = 20; // Q: steps per metre, so 5 cm
const PER = REGION / TILE;

// ---- Read
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const cap = 4e6;
const ids = new Float64Array(cap), xs = new Float32Array(cap), zs = new Float32Array(cap);
let n = 0;
const find = (id) => { let a = 0, b = n - 1; while (a <= b) { const m = (a + b) >> 1; if (ids[m] === id) return m; if (ids[m] < id) a = m + 1; else b = m - 1; } return -1; };
const trees = [], places = [], fuel = [], ways = [], ringWays = new Map(), relations = [];
const PLACE = new Set(['city', 'town', 'suburb', 'village', 'neighbourhood', 'quarter', 'locality', 'hamlet']);
const named = (t) => t['name:en'] || t.name || '';
const interesting = (t) => t.building || t.highway || t.waterway || t.natural || t.landuse || t.leisure || t.aeroway || t.amenity || t.historic || t.place;

readPbf(pbf, {
  node(id, lat, lon, t) {
    if (lat < BOX.s || lat > BOX.n || lon < BOX.w || lon > BOX.e) return;
    ids[n] = id; xs[n] = X(lon); zs[n] = Z(lat); n++;
    if (!t) return;
    if (t.amenity === 'fuel') fuel.push([Math.round(X(lon)), Math.round(Z(lat))]);
    if (t.natural === 'tree') trees.push([X(lon), Z(lat)]);
    if (PLACE.has(t.place) && named(t)) places.push({ name: named(t), ne: t['name:ne'] || '', kind: t.place, x: Math.round(X(lon)), z: Math.round(Z(lat)) });
  },
  way(id, refs, t) {
    const pts = [];
    for (const r of refs) { const i = find(r); if (i >= 0) pts.push([xs[i], zs[i]]); }
    if (pts.length < 2) return;
    const closed = refs[0] === refs[refs.length - 1] && pts.length === refs.length;
    ringWays.set(id, { pts, closed });
    if (interesting(t)) ways.push({ id, pts, closed, t });
  },
  relation(id, members, t) { if (t.type === 'multipolygon' && interesting(t)) relations.push({ id, members, t }); }
});
log(n, 'nodes,', ways.length, 'ways,', relations.length, 'multipolygons');

// ---- Geometry helpers
const area2 = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a; };
const open = (p) => (p.length > 1 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.05 ? p.slice(0, -1) : p);
const centre = (p) => { let x = 0, z = 0; for (const q of p) { x += q[0]; z += q[1]; } return [x / p.length, z / p.length]; };
/** Drop points that do not change the outline by more than `tol` metres */
function simplify(p, tol, closed) {
  const keep = new Uint8Array(p.length);
  const split = (a, b) => {
    let best = -1, far = tol;
    const [ax, az] = p[a], dx = p[b][0] - ax, dz = p[b][1] - az, len = Math.hypot(dx, dz) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.hypot(dx, dz) < 0.01 ? Math.hypot(p[i][0] - ax, p[i][1] - az) : Math.abs((p[i][0] - ax) * dz - (p[i][1] - az) * dx) / len;
      if (d > far) { far = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; split(a, best); split(best, b); }
  };
  keep[0] = keep[p.length - 1] = 1;
  if (closed && p.length > 4) { const m = p.length >> 1; keep[m] = 1; split(0, m); split(m, p.length - 1); } else split(0, p.length - 1);
  return p.filter((_, i) => keep[i]);
}
/** Join member ways of a multipolygon into closed rings */
function rings(members, role) {
  const parts = members.filter((m) => m.type === 1 && (m.role || 'outer') === role).map((m) => ringWays.get(m.ref)).filter(Boolean).map((w) => w.pts.slice());
  const out = [];
  const same = (a, b) => Math.abs(a[0] - b[0]) < 0.02 && Math.abs(a[1] - b[1]) < 0.02;
  while (parts.length) {
    let r = parts.pop();
    for (let go = true; go && !same(r[0], r[r.length - 1]);) {
      go = false;
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i], end = r[r.length - 1];
        if (same(q[0], end)) r = r.concat(q.slice(1)); else if (same(q[q.length - 1], end)) r = r.concat(q.slice(0, -1).reverse()); else continue;
        parts.splice(i, 1); go = true; break;
      }
    }
    if (r.length > 3) out.push(open(r));
  }
  return out;
}

// ---- Regions
const regions = new Map();
const regionAt = (x, z) => {
  const i = Math.floor(x / REGION), j = Math.floor(z / REGION), k = `${i}_${j}`;
  let r = regions.get(k);
  if (!r) regions.set(k, (r = { i, j, cx: (i + 0.5) * REGION, cz: (j + 0.5) * REGION, tiles: Array.from({ length: PER * PER }, () => ({ b: [], a: new Map(), t: [] })), roads: [], names: new Map() }));
  return r;
};
const tileAt = (r, x, z) => r.tiles[Math.min(PER - 1, Math.max(0, Math.floor((z - r.j * REGION) / TILE))) * PER + Math.min(PER - 1, Math.max(0, Math.floor((x - r.i * REGION) / TILE)))];

// ---- Buildings
const KIND = { plain: 0, temple: 1, stupa: 2, school: 3, hospital: 4, commercial: 5, shed: 6, gompa: 7 };
const kindOf = (t, name) => {
  const b = t.building;
  const worship = b === 'temple' || t.amenity === 'place_of_worship' || t.amenity === 'temple' || /temple|mandir/i.test(name);
  if (/stupa|chaitya/i.test(name) && worship) return KIND.stupa;
  if (b === 'monastery' || t.amenity === 'monastery' || /gompa|gumba|monastery|vihar/i.test(name)) return KIND.gompa;
  if (worship && !/guest|hotel|school|college|hospital|bank/i.test(name)) return KIND.temple;
  if (/school|college|university|kindergarten|educational/.test(`${b} ${t.amenity}`)) return KIND.school;
  if (/hospital|clinic|health_post/.test(`${b} ${t.amenity}`)) return KIND.hospital;
  if (/commercial|retail|office|hotel|government|public|mixed_use/.test(b || '')) return KIND.commercial;
  if (/industrial|shed|greenhouse|warehouse|garage|roof|farm_auxiliary|hangar|barn/.test(b || '') || t.man_made === 'kiln') return KIND.shed;
  return KIND.plain;
};
// Old Newar town centres are brick and timber; newer districts are painted concrete
const OLD_TOWNS = [[0, 0, 750], [X(85.3252), Z(27.6735), 650], [X(85.4285), Z(27.6718), 900], [X(85.2777), Z(27.6789), 420], [X(85.3875), Z(27.6805), 480], [X(85.3033), Z(27.6297), 250], [X(85.2936), Z(27.6403), 250]];
const hash = (a, b) => { let h = (Math.round(a * 20) * 73856093) ^ (Math.round(b * 20) * 19349663); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const raw = [];
const addBuilding = (pts, t) => {
  let p = open(pts);
  if (p.length < 3) return;
  const a = Math.abs(area2(p)) / 2;
  if (a < 6 || a > 60000) return;
  const [cx, cz] = centre(p);
  if (LANDMARK_SITES.some((s) => Math.hypot(cx - s.x, cz - s.z) < s.clear)) return;
  // Room for the modelled petrol stations
  if (fuel.some(([x, z]) => Math.hypot(cx - x, cz - z) < 8)) return;
  p = open(simplify([...p, p[0]], 0.25, true));
  if (p.length < 3) return;
  if (p.length > 120) p = open(simplify([...p, p[0]], 1, true));
  raw.push({ p, a, cx, cz, t, kind: kindOf(t, named(t)) });
};
for (const w of ways) if (w.closed && w.t.building && w.t.building !== 'no') addBuilding(w.pts, w.t);
for (const w of ways) if (w.t.amenity === 'fuel') fuel.push(centre(open(w.pts)).map(Math.round));
for (const r of relations) if (r.t.building) for (const o of rings(r.members, 'outer')) addBuilding(o, r.t);
// Temples mapped only as places of worship, without a building tag
for (const w of ways) if (w.closed && !w.t.building && w.t.amenity === 'place_of_worship' && !w.t.landuse && Math.abs(area2(open(w.pts))) / 2 < 260) addBuilding(w.pts, w.t);

const dense = new Map();
const dk = (x, z) => `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
for (const b of raw) dense.set(dk(b.cx, b.cz), (dense.get(dk(b.cx, b.cz)) || 0) + 1);
let guessed = 0;
for (const b of raw) {
  const r = hash(b.cx, b.cz);
  let floors = parseFloat(b.t['building:levels']);
  if (!(floors > 0) && parseFloat(b.t.height) > 2) floors = parseFloat(b.t.height) / 3.2;
  if (!(floors > 0)) {
    // OSM rarely records storeys here, so estimate from how built-up the surrounding hectare is
    guessed++;
    const d = dense.get(dk(b.cx, b.cz)) || 1;
    floors = b.kind === KIND.shed || b.a < 22 ? 1 : b.kind === KIND.commercial ? 3 + r * 4 : b.kind === KIND.school || b.kind === KIND.hospital ? 2 + r * 2.5 : d > 45 ? 3 + r * 2.6 : d > 18 ? 2 + r * 2.9 : 1 + r * 2.3;
    if (b.a > 900) floors = Math.min(floors, 4);
  }
  b.floors = Math.max(1, Math.min(30, Math.round(floors)));
  const old = OLD_TOWNS.some(([x, z, rad]) => Math.hypot(b.cx - x, b.cz - z) < rad * (0.8 + hash(b.cz, b.cx) * 0.4));
  const q = hash(b.cx + 7, b.cz - 3);
  b.style = old ? (q < 0.66 ? 0 : q < 0.82 ? 1 : q < 0.92 ? 2 : 3) : q < 0.06 ? 0 : q < 0.42 ? 1 : q < 0.76 ? 2 : 3;
  const reg = regionAt(b.cx, b.cz);
  tileAt(reg, b.cx, b.cz).b.push(b);
}
log(raw.length, 'buildings,', guessed, 'with estimated storeys');

// ---- Ground cover, as triangles cut to tiles
const AREA = { water: 0, grass: 1, forest: 2, farm: 3, pitch: 4, bare: 5, paved: 6, runway: 7 };
const areaOf = (t) => {
  if (t.natural === 'water' || t.waterway === 'riverbank' || t.landuse === 'reservoir' || t.leisure === 'swimming_pool') return AREA.water;
  if (t.natural === 'wood' || t.landuse === 'forest' || t.natural === 'scrub') return AREA.forest;
  if (t.leisure === 'pitch' || t.leisure === 'track' || t.name === 'Tundikhel') return AREA.pitch;
  if (/^(park|garden|common|playground|golf_course|nature_reserve)$/.test(t.leisure || '') || /^(grass|meadow|recreation_ground|village_green|cemetery|religious)$/.test(t.landuse || '') || t.natural === 'grassland') return AREA.grass;
  if (/^(farmland|orchard|farmyard|plant_nursery|greenhouse_horticulture)$/.test(t.landuse || '')) return AREA.farm;
  if (/^(brownfield|construction|greenfield)$/.test(t.landuse || '') || /^(sand|bare_rock|shingle)$/.test(t.natural || '')) return AREA.bare;
  if (t.amenity === 'parking' || t.place === 'square' || t.aeroway === 'apron' || (t.highway === 'pedestrian' && t.area === 'yes')) return AREA.paved;
  return -1;
};
function clip(poly, axis, limit, keepLess) {
  const out = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i], ia = keepLess ? a[axis] <= limit : a[axis] >= limit, ib = keepLess ? b[axis] <= limit : b[axis] >= limit;
    if (ia !== ib) { const k = (limit - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
    if (ib) out.push(b);
  }
  return out;
}
let tris = 0;
function addArea(kind, outer, holes = []) {
  const flat = [], holeAt = [];
  const o = simplify([...outer, outer[0]], 0.8, true).slice(0, -1);
  if (o.length < 3 || Math.abs(area2(o)) < 30) return;
  for (const p of o) flat.push(p[0], p[1]);
  for (const h of holes) { holeAt.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
  const idx = Earcut.triangulate(flat, holeAt, 2);
  for (let k = 0; k < idx.length; k += 3) {
    const tri = [0, 1, 2].map((q) => [flat[idx[k + q] * 2], flat[idx[k + q] * 2 + 1]]);
    const x = tri.map((p) => p[0]), z = tri.map((p) => p[1]);
    for (let i = Math.floor(Math.min(...x) / TILE); i <= Math.floor(Math.max(...x) / TILE); i++) {
      const col = clip(clip(tri, 0, i * TILE, false), 0, (i + 1) * TILE, true);
      if (col.length < 3) continue;
      for (let j = Math.floor(Math.min(...z) / TILE); j <= Math.floor(Math.max(...z) / TILE); j++) {
        const cell = clip(clip(col, 1, j * TILE, false), 1, (j + 1) * TILE, true);
        if (cell.length < 3 || Math.abs(area2(cell)) < 1) continue;
        const tile = tileAt(regionAt((i + 0.5) * TILE, (j + 0.5) * TILE), (i + 0.5) * TILE, (j + 0.5) * TILE);
        let list = tile.a.get(kind);
        if (!list) tile.a.set(kind, (list = []));
        for (let q = 1; q + 1 < cell.length; q++) { list.push(cell[0], cell[q], cell[q + 1]); tris++; }
      }
    }
  }
}
for (const w of ways) if (w.closed && !w.t.building) { const k = areaOf(w.t); if (k >= 0) addArea(k, open(w.pts)); }
for (const r of relations) {
  const k = r.t.building ? -1 : areaOf(r.t);
  if (k < 0) continue;
  const inner = rings(r.members, 'inner');
  for (const o of rings(r.members, 'outer')) {
    const inside = ([px, pz]) => { let c = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) if (o[i][1] > pz !== o[j][1] > pz && px < ((o[j][0] - o[i][0]) * (pz - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) c = !c; return c; };
    addArea(k, o, inner.filter((h) => inside(h[0])));
  }
}
log(tris, 'ground triangles');
for (const [x, z] of trees) tileAt(regionAt(x, z), x, z).t.push([x, z]);

// ---- Streets, rivers and runways: lines with a width
const LINE = { trunk: 0, primary: 1, secondary: 2, tertiary: 3, residential: 4, service: 5, track: 6, pedestrian: 7, path: 8, steps: 9, river: 20, stream: 21, runway: 22, taxiway: 23 };
function lineOf(t) {
  if (t.waterway === 'river') return [LINE.river, parseFloat(t.width) || 22];
  if (/^(stream|canal|drain)$/.test(t.waterway || '') && !t.tunnel) return [LINE.stream, parseFloat(t.width) || 3.5];
  if (t.aeroway === 'runway') return [LINE.runway, 46];
  if (t.aeroway === 'taxiway') return [LINE.taxiway, 18];
  const h = (t.highway || '').replace('_link', '');
  const lanes = parseInt(t.lanes) || 0, one = t.oneway === 'yes';
  const w = parseFloat(t.width);
  const pick = (k, d) => [LINE[k], w > 1.5 && w < 30 ? w : lanes ? Math.max(d * 0.8, Math.min(16, lanes * 3.2)) : d];
  if (t.area === 'yes') return null;
  switch (h) {
    case 'trunk': case 'motorway': return pick('trunk', one ? 8 : 12);
    case 'primary': return pick('primary', one ? 7.5 : 10.5);
    case 'secondary': return pick('secondary', one ? 6.5 : 8.5);
    case 'tertiary': return pick('tertiary', 7);
    case 'residential': case 'unclassified': case 'living_street': case 'road': return pick('residential', 5.2);
    case 'service': return pick('service', 4.2);
    case 'track': return [LINE.track, 3.4];
    case 'pedestrian': return [LINE.pedestrian, 4.6];
    case 'footway': case 'path': case 'cycleway': case 'bridleway': case 'corridor': return [LINE.path, 2];
    case 'steps': return [LINE.steps, 2.4];
    default: return null;
  }
}
const graphWays = [];
let km = 0;
for (const w of ways) {
  const l = lineOf(w.t);
  if (!l || (w.closed && w.t.area === 'yes')) continue;
  // Split long pieces so each part lands in the tile it runs through
  const p = [w.pts[0]];
  for (let i = 1; i < w.pts.length; i++) {
    const a = w.pts[i - 1], b = w.pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.ceil(d / 90);
    for (let s = 1; s <= k; s++) p.push([a[0] + ((b[0] - a[0]) * s) / k, a[1] + ((b[1] - a[1]) * s) / k]);
    km += d / 1000;
  }
  const flags = (w.t.bridge && w.t.bridge !== 'no' ? 1 : 0) | (/^(unpaved|dirt|ground|earth|gravel|mud|sand|compacted|fine_gravel)$/.test(w.t.surface || '') || l[0] === LINE.track ? 2 : 0);
  const name = named(w.t).slice(0, 60);
  let run = null, where = null;
  for (let i = 1; i < p.length; i++) {
    const r = regionAt((p[i - 1][0] + p[i][0]) / 2, (p[i - 1][1] + p[i][1]) / 2);
    if (r !== where || run.length >= 250) { run = [p[i - 1]]; where = r; r.roads.push({ cls: l[0], width: l[1], flags, name, pts: run }); }
    run.push(p[i]);
  }
  if (l[0] <= LINE.service) graphWays.push({ pts: w.pts, cls: l[0] });
}
log(Math.round(km), 'km of lines');

// ---- Write region files
class Writer {
  constructor() { this.b = Buffer.alloc(1 << 20); this.p = 0; }
  room(k) { if (this.p + k > this.b.length) this.b = Buffer.concat([this.b, Buffer.alloc(this.b.length)]); }
  u8(v) { this.room(1); this.b.writeUInt8(v, this.p); this.p += 1; }
  u16(v) { this.room(2); this.b.writeUInt16LE(v, this.p); this.p += 2; }
  i16(v) { this.room(2); this.b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v))), this.p); this.p += 2; }
  u32(v) { this.room(4); this.b.writeUInt32LE(v, this.p); this.p += 4; }
  i32(v) { this.room(4); this.b.writeInt32LE(Math.round(v), this.p); this.p += 4; }
  str(s) { const e = Buffer.from(s, 'utf8'); this.u8(Math.min(255, e.length)); this.room(255); e.copy(this.b, this.p, 0, 255); this.p += Math.min(255, e.length); }
  done() { return this.b.subarray(0, this.p); }
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const save = (name, w) => { const z = gzipSync(w, { level: 9 }); writeFileSync(join(OUT, name), z); return z.length; };

let bytes = 0;
const index = [];
for (const r of regions.values()) {
  const w = new Writer();
  const pt = ([x, z]) => { w.i16((x - r.cx) * Q); w.i16((z - r.cz) * Q); };
  w.u8(1); // format version
  const names = [''], nameId = new Map([['', 0]]);
  for (const l of r.roads) if (!nameId.has(l.name)) { nameId.set(l.name, names.length); names.push(l.name); }
  w.u16(names.length);
  names.forEach((s) => w.str(s));
  w.u16(r.roads.length);
  for (const l of r.roads) { w.u8(l.cls); w.u8(l.flags); w.u8(Math.min(255, Math.round(l.width * 4))); w.u16(nameId.get(l.name)); w.u8(l.pts.length); l.pts.forEach(pt); }
  for (const t of r.tiles) {
    w.u16(t.b.length);
    for (const b of t.b) { w.u8((b.kind << 3) | b.style); w.u8(b.floors); w.u8(b.p.length); b.p.forEach(pt); }
    w.u8(t.a.size);
    for (const [kind, list] of t.a) { w.u8(kind); w.u32(list.length); list.forEach(pt); }
    w.u16(t.t.length);
    t.t.forEach(pt);
  }
  bytes += save(`${r.i}_${r.j}.tile`, w.done());
  index.push([r.i, r.j]);
}
log(regions.size, 'regions,', (bytes / 1e6).toFixed(1), 'MB');

// ---- Route planner: junctions joined by simplified streets, for directions across the whole valley
{
  const key = (p) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  const uses = new Map();
  for (const w of graphWays) w.pts.forEach((p, i) => { const k = key(p); uses.set(k, (uses.get(k) || 0) + (i === 0 || i === w.pts.length - 1 ? 2 : 1)); });
  const nodes = [], nodeId = new Map(), edges = [];
  const node = (p) => { const k = key(p); let i = nodeId.get(k); if (i === undefined) { nodeId.set(k, (i = nodes.length)); nodes.push(p); } return i; };
  for (const w of graphWays) {
    let run = [w.pts[0]];
    for (let i = 1; i < w.pts.length; i++) {
      run.push(w.pts[i]);
      if (i === w.pts.length - 1 || uses.get(key(w.pts[i])) > 1) { edges.push({ a: node(run[0]), b: node(run[run.length - 1]), cls: w.cls, pts: run }); run = [w.pts[i]]; }
    }
  }
  // Keep the connected network; isolated driveways would only strand the route
  const parent = nodes.map((_, i) => i);
  const root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (const e of edges) parent[root(e.a)] = root(e.b);
  const size = new Map();
  nodes.forEach((_, i) => size.set(root(i), (size.get(root(i)) || 0) + 1));
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0];
  const map = new Map();
  nodes.forEach((_, i) => { if (root(i) === main) map.set(i, map.size); });
  const good = edges.filter((e) => map.has(e.a) && e.a !== e.b);
  const w = new Writer();
  w.u32(map.size);
  for (const i of map.keys()) { w.i32(nodes[i][0] * 10); w.i32(nodes[i][1] * 10); }
  w.u32(good.length);
  for (const e of good) {
    let len = 0;
    for (let i = 1; i < e.pts.length; i++) len += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]);
    let p = simplify(e.pts, 2.5, false).slice(1, -1);
    if (p.length > 250) p = p.filter((_, i) => i % 2 === 0);
    w.u32(map.get(e.a)); w.u32(map.get(e.b)); w.u8(e.cls); w.u32(Math.round(len * 10)); w.u8(p.length);
    for (const q of p) { w.i16((q[0] - nodes[e.a][0]) * 10); w.i16((q[1] - nodes[e.a][1]) * 10); }
  }
  log('routes:', map.size, 'junctions of', nodes.length, '-', good.length, 'streets,', (save('routes.tile', w.done()) / 1e6).toFixed(2), 'MB');
}

// ---- Skyline: the real hills and Himalaya, on a polar grid around the valley
if (demDir && existsSync(demDir)) {
  const png = (file) => {
    const b = readFileSync(file); let p = 8, w = 0, h = 0, ch = 3; const idat = [];
    while (p < b.length) { const len = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8); if (type === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); ch = b[p + 17] === 6 ? 4 : 3; } else if (type === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + len)); p += 12 + len; }
    const d = inflateSync(Buffer.concat(idat)), stride = w * ch, out = Buffer.alloc(stride * h);
    for (let y = 0; y < h; y++) {
      const f = d[y * (stride + 1)];
      for (let x = 0; x < stride; x++) {
        const v = d[y * (stride + 1) + 1 + x], a = x >= ch ? out[y * stride + x - ch] : 0, u = y ? out[(y - 1) * stride + x] : 0, c = x >= ch && y ? out[(y - 1) * stride + x - ch] : 0;
        let q = 0;
        if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
        out[y * stride + x] = v + q;
      }
    }
    return { at: (x, y) => { const i = y * stride + x * ch; return out[i] * 256 + out[i + 1] + out[i + 2] / 256 - 32768; } };
  };
  const zoom = 9, tiles = new Map();
  const sample = (px, py) => {
    const tx = Math.floor(px / 256), ty = Math.floor(py / 256), k = `${zoom}-${tx}-${ty}`;
    if (!tiles.has(k)) { const f = join(demDir, `${k}.png`); tiles.set(k, existsSync(f) ? png(f) : null); }
    const t = tiles.get(k);
    return t ? t.at(px - tx * 256, py - ty * 256) : 0;
  };
  const height = (x, z) => {
    const lat = LAT0 - z / M_LAT, lon = LON0 + x / M_LON, nn = 256 * 2 ** zoom, r = (lat * Math.PI) / 180;
    const px = ((lon + 180) / 360) * nn - 0.5, py = ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * nn - 0.5;
    const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
    return (sample(ix, iy) * (1 - fx) + sample(ix + 1, iy) * fx) * (1 - fy) + (sample(ix, iy + 1) * (1 - fx) + sample(ix + 1, iy + 1) * fx) * fy;
  };
  const A = 540, R = 56, near = 3500, far = 105000, FLOOR = 1310;
  const w = new Writer();
  w.u16(A); w.u16(R); w.u32(near); w.u32(far);
  let top = 0;
  for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) {
    const rad = near * (far / near) ** (j / (R - 1)), a = (i / A) * Math.PI * 2;
    const h = height(Math.cos(a) * rad, Math.sin(a) * rad);
    top = Math.max(top, h);
    w.i16(h - FLOOR);
  }
  log('skyline: highest point', Math.round(top), 'm,', (save('skyline.tile', w.done()) / 1e3).toFixed(0), 'KB');
}

const order = ['city', 'town', 'suburb', 'quarter', 'village', 'neighbourhood', 'hamlet', 'locality'];
const seen = new Set();
const list = places.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).filter((p) => { const k = `${p.name.toLowerCase()}|${Math.round(p.x / 900)}|${Math.round(p.z / 900)}`; return seen.has(k) ? false : seen.add(k); });
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ region: REGION, tile: TILE, q: Q, regions: index, fuel: fuel.filter((f, i) => fuel.findIndex((g) => Math.hypot(f[0] - g[0], f[1] - g[1]) < 40) === i), places: list.map((p) => [p.name, p.ne, p.kind, p.x, p.z]) }));
log(list.length, 'named places. Done.');
