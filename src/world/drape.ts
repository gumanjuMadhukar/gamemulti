import { ground, heightAt } from './groundHeight';
import type { MeshArrays } from './meshBuilder';

/**
 * Lays flat ground shapes over the hills. Triangles are cut along the creases of the ground, so that a road
 * lies exactly in the surface instead of cutting through a rise or hanging over a dip. Order is kept.
 */
export function drape(m: MeshArrays, ox: number, oz: number): MeshArrays {
  const g = ground;
  if (!g) return m;
  const n = m.pos.length / 3, pos = Array.from(m.pos), uv = Array.from(m.uv), col = Array.from(m.col), idx: number[] = [];
  const U: number[] = new Array(n), V: number[] = new Array(n);
  for (let i = 0; i < n; i++) { U[i] = (m.pos[i * 3] + ox - g.x0) / g.cell; V[i] = (m.pos[i * 3 + 2] + oz - g.z0) / g.cell; }
  const E = 1e-5;
  // The three families of creases: along x, along z, and the diagonal of each cell
  const at = (i: number, k: number) => (k === 0 ? U[i] : k === 1 ? V[i] : U[i] - V[i]);
  const between = (a: number, b: number, t: number) => {
    const i = U.length, mix = (s: number[], w: number) => { for (let q = 0; q < w; q++) s.push(s[a * w + q] + (s[b * w + q] - s[a * w + q]) * t); };
    mix(pos, 3); mix(uv, 2); mix(col, 4); mix(U, 1); mix(V, 1);
    return i;
  };
  let cuts = new Map<string, number>();
  const cut = (poly: number[], k: number, out: (p: number[]) => void) => {
    let lo = Infinity, hi = -Infinity;
    for (const i of poly) { const v = at(i, k); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    let rest = poly;
    for (let line = Math.floor(lo + E) + 1; line < hi - E; line++) {
      const below: number[] = [], above: number[] = [];
      for (let q = 0; q < rest.length; q++) {
        const a = rest[q], b = rest[(q + 1) % rest.length], da = at(a, k) - line, db = at(b, k) - line;
        if (da <= E) below.push(a);
        if (da >= -E) above.push(a);
        if ((da < -E && db > E) || (da > E && db < -E)) {
          const key = a < b ? `${a},${b},${k},${line}` : `${b},${a},${k},${line}`;
          let c = cuts.get(key);
          if (c === undefined) cuts.set(key, (c = between(a, b, da / (da - db))));
          below.push(c); above.push(c);
        }
      }
      if (below.length > 2) out(below);
      rest = above;
      if (rest.length < 3) return;
    }
    out(rest);
  };
  for (let t = 0; t < m.idx.length; t += 3) {
    const tri = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    if (cuts.size) cuts = new Map();
    cut(tri, 0, (a) => cut(a, 1, (b) => cut(b, 2, (c) => { for (let q = 1; q + 1 < c.length; q++) idx.push(c[0], c[q], c[q + 1]); })));
  }
  const lift = new Float32Array(U.length), nor = new Int8Array(U.length * 4);
  for (let i = 0; i < U.length; i++) { lift[i] = heightAt(pos[i * 3] + ox, pos[i * 3 + 2] + oz); nor[i * 4 + 1] = 127; }
  return { pos: new Float32Array(pos), nor, uv: new Float32Array(uv), col: new Uint8Array(col), idx: new Uint32Array(idx), lift };
}
