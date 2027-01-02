/** Plain-array mesh building for the map worker: no three.js, so the worker stays small and starts fast. */

/** What a surface is made of. The first eight are layers of the shared texture, the rest are handled in the shader. */
export const MAT = { newari: 0, stucco: 1, painted: 2, concrete: 3, brick: 4, tile: 5, eyes: 6, wood: 7, plain: 10, lamp: 11, gold: 12 } as const;

export interface MeshArrays { pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; idx: Uint32Array; /** Height of the ground each point stands on */ lift: Float32Array }
export type RGB = readonly [number, number, number];

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const cache = new Map<string, RGB>();
/** '#rrggbb' to linear light, which is what vertex colours are in */
export function rgb(hex: string): RGB {
  let c = cache.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    cache.set(hex, (c = [linear((n >> 16) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255)]));
  }
  return c;
}
export const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const blend = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Small repeatable random generator, so every player sees the same town */
export function rand(x: number, z: number) {
  let s = (Math.round(x * 20) * 73856093) ^ (Math.round(z * 20) * 19349663) ^ 0x5bd1e995;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type V3 = readonly [number, number, number];

export class MeshBuilder {
  private pos = new Float32Array(3 * 4096);
  private nor = new Int8Array(4 * 4096);
  private uv = new Float32Array(2 * 4096);
  private col = new Uint8Array(4 * 4096);
  private idx = new Uint32Array(6 * 4096);
  private up = new Float32Array(4096);
  /** Ground height for what is added next: one level for a whole building, or the ground itself under each point */
  lift: number | ((x: number, z: number) => number) = 0;
  n = 0;
  private m = 0;
  /** Positions are stored relative to this point, because world coordinates here run to 16 km */
  constructor(private ox: number, private oz: number) {}

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: RGB, mat: number) {
    if (this.n * 3 + 3 > this.pos.length) {
      const grow = <T extends Float32Array | Int8Array | Uint8Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; };
      this.pos = grow(this.pos); this.nor = grow(this.nor); this.uv = grow(this.uv); this.col = grow(this.col); this.up = grow(this.up);
    }
    const i = this.n++;
    this.pos[i * 3] = x - this.ox; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z - this.oz;
    this.nor[i * 4] = nx * 127; this.nor[i * 4 + 1] = ny * 127; this.nor[i * 4 + 2] = nz * 127;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    this.col[i * 4] = Math.min(255, c[0] * 255 + 0.5); this.col[i * 4 + 1] = Math.min(255, c[1] * 255 + 0.5); this.col[i * 4 + 2] = Math.min(255, c[2] * 255 + 0.5);
    this.col[i * 4 + 3] = mat;
    this.up[i] = typeof this.lift === 'number' ? this.lift : this.lift(x, z);
    return i;
  }
  tri(a: number, b: number, c: number) {
    if (this.m + 3 > this.idx.length) { const g = new Uint32Array(this.idx.length * 2); g.set(this.idx); this.idx = g; }
    this.idx[this.m++] = a; this.idx[this.m++] = b; this.idx[this.m++] = c;
  }
  /** a, b, c, d counter-clockwise seen from the front; the normal follows from that */
  quad(a: V3, b: V3, c: V3, d: V3, uv: readonly [number, number, number, number], col: RGB, mat: number) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const [u0, v0, u1, v1] = uv;
    const i = this.vert(a[0], a[1], a[2], nx, ny, nz, u0, v0, col, mat);
    this.vert(b[0], b[1], b[2], nx, ny, nz, u1, v0, col, mat);
    this.vert(c[0], c[1], c[2], nx, ny, nz, u1, v1, col, mat);
    this.vert(d[0], d[1], d[2], nx, ny, nz, u0, v1, col, mat);
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
  }
  face(a: V3, b: V3, c: V3, col: RGB, mat: number) {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz) || 1;
    const i = this.vert(a[0], a[1], a[2], nx / l, ny / l, nz / l, 0, 0, col, mat);
    this.vert(b[0], b[1], b[2], nx / l, ny / l, nz / l, 1, 0, col, mat);
    this.vert(c[0], c[1], c[2], nx / l, ny / l, nz / l, 0.5, 1, col, mat);
    this.tri(i, i + 1, i + 2);
  }
  /**
   * Four-sided block standing on y, turned by `rot`. With a smaller top it is a pyramid, a roof or a plinth.
   * `m` is the size of one texture repeat in metres.
   */
  block(cx: number, y: number, cz: number, w: number, h: number, d: number, rot: number, col: RGB, mat: number, opt: { top?: number; topW?: number; topD?: number; m?: number; cap?: boolean; capCol?: RGB; capMat?: number } = {}) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const at = (x: number, yy: number, z: number): V3 => [cx + x * c + z * s, yy, cz - x * s + z * c];
    const k = opt.top ?? 1;
    const a = w / 2, b = d / 2, ta = (opt.topW ?? w * k) / 2, tb = (opt.topD ?? d * k) / 2, m = opt.m ?? 1.8;
    const slant = Math.hypot(h, Math.max(a - ta, b - tb));
    this.quad(at(-a, y, b), at(a, y, b), at(ta, y + h, tb), at(-ta, y + h, tb), [0, 0, w / m, slant / m], col, mat);
    this.quad(at(a, y, b), at(a, y, -b), at(ta, y + h, -tb), at(ta, y + h, tb), [0, 0, d / m, slant / m], col, mat);
    this.quad(at(a, y, -b), at(-a, y, -b), at(-ta, y + h, -tb), at(ta, y + h, -tb), [0, 0, w / m, slant / m], col, mat);
    this.quad(at(-a, y, -b), at(-a, y, b), at(-ta, y + h, tb), at(-ta, y + h, -tb), [0, 0, d / m, slant / m], col, mat);
    if (opt.cap !== false && ta > 0.02) this.quad(at(-ta, y + h, tb), at(ta, y + h, tb), at(ta, y + h, -tb), at(-ta, y + h, -tb), [0, 0, (ta * 2) / m, (tb * 2) / m], opt.capCol ?? col, opt.capMat ?? mat);
  }
  /** Round shape from a profile of [radius, height] pairs, bottom to top */
  lathe(cx: number, y: number, cz: number, profile: readonly (readonly [number, number])[], seg: number, col: RGB, mat: number, rot = 0) {
    for (let p = 0; p + 1 < profile.length; p++) {
      const [r0, y0] = profile[p];
      const [r1, y1] = profile[p + 1];
      const l = Math.hypot(r1 - r0, y1 - y0) || 1;
      const nr = (y1 - y0) / l;
      const ny = (r0 - r1) / l;
      const start = this.n;
      for (let k = 0; k <= seg; k++) {
        const a = rot + (k / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        this.vert(cx + ca * r0, y + y0, cz + sa * r0, ca * nr, ny, sa * nr, k / seg, 0, col, mat);
        this.vert(cx + ca * r1, y + y1, cz + sa * r1, ca * nr, ny, sa * nr, k / seg, 1, col, mat);
      }
      for (let k = 0; k < seg; k++) {
        const i = start + k * 2;
        this.tri(i, i + 1, i + 2);
        this.tri(i + 1, i + 3, i + 2);
      }
    }
  }
  done(): MeshArrays {
    const n = this.n;
    return { pos: this.pos.slice(0, n * 3), nor: this.nor.slice(0, n * 4), uv: this.uv.slice(0, n * 2), col: this.col.slice(0, n * 4), idx: this.idx.slice(0, this.m), lift: this.up.slice(0, n) };
  }
}
export const buffersOf = (m: MeshArrays) => [m.pos.buffer, m.nor.buffer, m.uv.buffer, m.col.buffer, m.idx.buffer, m.lift.buffer] as ArrayBuffer[];
