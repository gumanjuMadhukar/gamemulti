import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { BuildingFootprint, RoadSeg } from '../types';
import { FacadeMaps, FacadeStyle, facadeSheet, rng } from '../utils/textures';

const FLOOR = 3.4;
const STYLES: FacadeStyle[] = ['newari', 'stucco', 'painted', 'concrete'];

class MeshData {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  /** Quad a-b-c-d, counter-clockwise seen from the front */
  quad(p: number[][], n: number[], uv: number[][], c: THREE.Color) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...p[i]);
      this.nor.push(...n);
      this.uv.push(...uv[i]);
      this.col.push(c.r, c.g, c.b);
    }
  }
  /** Box sitting on a wall: centre (x, y, z), along-wall direction (tx, tz), outward (nx, nz) */
  wallBox(x: number, y: number, z: number, tx: number, tz: number, nx: number, nz: number, len: number, h: number, depth: number, c: THREE.Color) {
    const P = (a: number, b: number, d: number) => [x + (tx * a * len) / 2 + (nx * d * depth) / 2, y + (b * h) / 2, z + (tz * a * len) / 2 + (nz * d * depth) / 2];
    const u = [[0, 0], [1, 0], [1, 1], [0, 1]];
    this.quad([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [nx, 0, nz], u, c);
    this.quad([P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], [0, 1, 0], u, c);
    this.quad([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], [0, -1, 0], u, c);
    this.quad([P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], [tx, 0, tz], u, c);
    this.quad([P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)], [-tx, 0, -tz], u, c);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

function buildCity(buildings: BuildingFootprint[]) {
  const walls = STYLES.map(() => new MeshData());
  const detail = new MeshData();
  const tanks: THREE.Matrix4[] = [];

  buildings.forEach((b, bi) => {
    const r = rng(Math.round(b.cx * 13 + b.cz * 71) + bi);
    const style = Math.floor(r() * 4);
    const out = walls[style];
    const pts = b.points.filter((p, i) => i === 0 || Math.hypot(p[0] - b.points[i - 1][0], p[1] - b.points[i - 1][1]) > 0.05);
    if (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05) pts.pop();
    if (pts.length < 3) return;
    let area = 0;
    pts.forEach(([x, z], i) => { const [x2, z2] = pts[(i + 1) % pts.length]; area += x * z2 - x2 * z; });
    // Negative area in x/z means walls run with their outside on the right-hand side
    if (area > 0) pts.reverse();

    const tint = new THREE.Color(b.color).lerp(new THREE.Color('#ffffff'), style === 0 ? 0.75 : 0.35).multiplyScalar(0.82 + r() * 0.22);
    const slab = new THREE.Color(style === 0 ? '#3a2519' : '#5f5a52').multiplyScalar(0.8 + r() * 0.4);
    const floors = Math.max(1, Math.round(b.h / FLOOR));
    const top = floors * FLOOR;

    pts.forEach(([ax, az], i) => {
      const [bx, bz] = pts[(i + 1) % pts.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) return;
      const tx = (bx - ax) / len;
      const tz = (bz - az) / len;
      const n = [-tz, 0, tx];
      const bays = Math.round(len / 3.2);
      const start = Math.floor(r() * 4) / 4;
      // Short returns use a plain strip of wall so windows are never sliced
      const u0 = bays ? start : 0.004;
      const u1 = bays ? start + bays / 4 : 0.016;
      for (let f = 0; f < floors; f++) {
        const v0 = f === 0 ? 0 : 0.25 * (1 + ((f - 1 + bi) % 3));
        const y = f * FLOOR;
        out.quad(
          [[ax, y, az], [bx, y, bz], [bx, y + FLOOR, bz], [ax, y + FLOOR, az]],
          n, [[u0, v0 + 0.002], [u1, v0 + 0.002], [u1, v0 + 0.248], [u0, v0 + 0.248]], tint
        );
      }
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      detail.wallBox(mx, FLOOR, mz, tx, tz, n[0], n[2], len + 0.3, 0.16, 0.6, slab);
      detail.wallBox(mx, top + 0.08, mz, tx, tz, n[0], n[2], len + 0.4, 0.2, 0.8, slab);
      detail.wallBox(mx - n[0] * 0.08, top + 0.6, mz - n[2] * 0.08, tx, tz, n[0], n[2], len, 0.85, 0.16, tint);
      if (bays >= 2 && floors > 2 && r() > 0.5) {
        const y = FLOOR * (1 + Math.floor(r() * (floors - 1)));
        const w = Math.min(len * 0.6, 5.5);
        const ox = mx + n[0] * 0.55;
        const oz = mz + n[2] * 0.55;
        const rail = new THREE.Color('#2a2826');
        detail.wallBox(ox, y + 0.06, oz, tx, tz, n[0], n[2], w, 0.14, 1.1, slab);
        const ex = mx + n[0] * 1.06;
        const ez = mz + n[2] * 1.06;
        detail.wallBox(ex, y + 1.05, ez, tx, tz, n[0], n[2], w, 0.05, 0.05, rail);
        for (let k = 0; k <= 8; k++) {
          const s = (k / 8 - 0.5) * w;
          detail.wallBox(ex + tx * s, y + 0.58, ez + tz * s, tx, tz, n[0], n[2], 0.03, 0.95, 0.03, rail);
        }
      }
    });

    const flat = pts.map(([x, z]) => new THREE.Vector2(x, z));
    for (const tri of THREE.ShapeUtils.triangulateShape(flat, [])) {
      const roof = new THREE.Color('#5d5852').multiplyScalar(0.75);
      // Pick the winding whose normal points up
      const [p, q, s] = tri.map((k) => flat[k]);
      const cross = (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
      for (const v of cross > 0 ? [p, s, q] : [p, q, s]) {
        detail.pos.push(v.x, top + 0.12, v.y);
        detail.nor.push(0, 1, 0);
        detail.uv.push(v.x / 4, v.y / 4);
        detail.col.push(roof.r, roof.g, roof.b);
      }
    }
    if (r() > 0.5) tanks.push(new THREE.Matrix4().makeTranslation(b.cx, top + 1.0, b.cz));
  });
  return { walls: walls.map((w) => w.build()), detail: detail.build(), tanks };
}

export function CityBuildings({ buildings, brick, night }: { buildings: BuildingFootprint[]; brick: THREE.Texture; night: number }) {
  const sheets = useMemo<FacadeMaps[]>(() => STYLES.map((s, i) => facadeSheet(s, brick.image as HTMLImageElement, 101 + i * 7)), [brick]);
  useEffect(() => () => sheets.forEach((s) => { s.map.dispose(); s.bump.dispose(); s.glow.dispose(); }), [sheets]);
  const city = useMemo(() => buildCity(buildings), [buildings]);
  useEffect(() => () => { city.walls.forEach((g) => g.dispose()); city.detail.dispose(); }, [city]);

  if (!buildings.length) return null;
  return (
    <group name="city-buildings">
      {city.walls.map((g, i) => (
        <mesh key={i} geometry={g} castShadow receiveShadow>
          <meshStandardMaterial map={sheets[i].map} bumpMap={sheets[i].bump} bumpScale={2.2} emissiveMap={sheets[i].glow} emissive="#ffffff" emissiveIntensity={night} roughness={0.9} vertexColors />
        </mesh>
      ))}
      <mesh geometry={city.detail} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} />
      </mesh>
      <instancedMesh
        key={city.tanks.length}
        args={[undefined, undefined, city.tanks.length]}
        ref={(m) => { if (m) { city.tanks.forEach((t, i) => m.setMatrixAt(i, t)); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); } }}
      >
        <cylinderGeometry args={[0.55, 0.6, 1.4, 14]} />
        <meshStandardMaterial color="#1b1c1e" roughness={0.55} />
      </instancedMesh>
    </group>
  );
}

/** All streets in one mesh. World-space UVs and round joints keep junctions seamless. */
export function CityRoads({ roads, map, normalMap }: { roads: RoadSeg[]; map: THREE.Texture; normalMap: THREE.Texture }) {
  const { surface, lines } = useMemo(() => {
    const surf = new MeshData();
    const mark = new MeshData();
    const asphalt = new THREE.Color('#f2ece2');
    const dust = new THREE.Color('#d6c4aa');
    const paint = new THREE.Color('#cfcabb');
    const up = [0, 1, 0];
    for (const s of roads) {
      const dx = Math.sin(s.rotY);
      const dz = Math.cos(s.rotY);
      const at = (a: number, c: number, y: number) => [s.x + dx * a + dz * c, y, s.z + dz * a - dx * c];
      const strip = (m: MeshData, a0: number, a1: number, c0: number, c1: number, y: number, col: THREE.Color) => {
        const p = [at(a0, c1, y), at(a0, c0, y), at(a1, c0, y), at(a1, c1, y)];
        m.quad(p, up, p.map((v) => [v[0] / 4, v[2] / 4]), col);
      };
      const disc = (a: number, rad: number, y: number, col: THREE.Color) => {
        const c = at(a, 0, y);
        for (let k = 0; k < 14; k++) {
          const t0 = (k / 14) * Math.PI * 2;
          const t1 = ((k + 1) / 14) * Math.PI * 2;
          for (const v of [c, [c[0] + Math.sin(t0) * rad, y, c[2] + Math.cos(t0) * rad], [c[0] + Math.sin(t1) * rad, y, c[2] + Math.cos(t1) * rad]]) {
            surf.pos.push(...v);
            surf.nor.push(...up);
            surf.uv.push(v[0] / 4, v[2] / 4);
            surf.col.push(col.r, col.g, col.b);
          }
        }
      };
      const L = s.len / 2;
      const W = s.width / 2;
      strip(surf, -L, L, -W - 0.35, W + 0.35, 0.014, dust);
      strip(surf, -L, L, -W, W, 0.024, asphalt);
      for (const e of [-L, L]) { disc(e, W + 0.35, 0.014, dust); disc(e, W, 0.024, asphalt); }
      if (s.width > 7) for (let a = -L + 1; a + 2 < L; a += 5) strip(mark, a, a + 2, -0.06, 0.06, 0.032, paint);
    }
    return { surface: surf.build(), lines: mark.build() };
  }, [roads]);
  useEffect(() => () => { surface.dispose(); lines.dispose(); }, [surface, lines]);

  if (!roads.length) return null;
  return (
    <>
      <mesh geometry={surface} receiveShadow>
        <meshStandardMaterial map={map} normalMap={normalMap} vertexColors roughness={0.95} envMapIntensity={0.5} />
      </mesh>
      <mesh geometry={lines} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.9} transparent opacity={0.55} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
    </>
  );
}
