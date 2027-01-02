import { fetchPacked } from './valleyFormat';

/**
 * Real height of the ground, from scripts/valley/terrain.mjs. Metres, relative to Basantapur.
 * Between grid points the ground is made of flat triangles, and everything that lies on it uses the same ones.
 * No three.js here: the map worker needs it too.
 */
export interface Ground { x0: number; z0: number; cell: number; nx: number; nz: number; base: number; h: Float32Array }
export let ground: Ground | null = null;
let load: Promise<Ground | null> | null = null;
export const loadGround = () => (load ??= fetchPacked('/maps/valley/ground.tile').then((r) => {
  if (!r) return null;
  const x0 = r.i32(), z0 = r.i32(), cell = r.u16(), nx = r.u16(), nz = r.u16(), base = r.u16(), unit = r.u16() / 1000;
  const { buf, at } = r.rest(), d = new DataView(buf), h = new Float32Array(nx * nz);
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0, v = 0; i < nx; i++, k++) { v = ((v + d.getInt16(at + k * 2, true) + 32768) & 65535) - 32768; h[k] = v * unit; }
  return (ground = { x0, z0, cell, nx, nz, base, h });
}).catch(() => null));

/** 0 where there is no height data, which leaves the world flat */
export function heightAt(x: number, z: number) {
  const g = ground;
  if (!g) return 0;
  const u = Math.max(0, Math.min(g.nx - 1.001, (x - g.x0) / g.cell)), v = Math.max(0, Math.min(g.nz - 1.001, (z - g.z0) / g.cell));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * g.nx + i, h = g.h;
  return a > b ? h[k] + (h[k + 1] - h[k]) * a + (h[k + g.nx + 1] - h[k + 1]) * b : h[k] + (h[k + g.nx] - h[k]) * b + (h[k + g.nx + 1] - h[k + g.nx]) * a;
}
