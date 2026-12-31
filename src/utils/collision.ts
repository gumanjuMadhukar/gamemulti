import type { BuildingFootprint } from '../types';

/** Monuments as circles: [x, z, radius] */
const MONUMENTS: [number, number, number][] = [
  [-24, 18, 7.2],
  [-38, -22, 7.8],
  [-12, 4, 2.1],
  [19, 6, 2.4],
  [145, 85, 5.6]
];
const PALACE = { minX: 23.4, maxX: 32.6, minZ: -32.2, maxZ: -3.8 };

export function hitsMonument(x: number, z: number, margin = 0.4): boolean {
  for (const [mx, mz, r] of MONUMENTS) if (Math.hypot(x - mx, z - mz) < r + margin) return true;
  return x > PALACE.minX - margin && x < PALACE.maxX + margin && z > PALACE.minZ - margin && z < PALACE.maxZ + margin;
}

const radii = new WeakMap<BuildingFootprint, number>();
function radiusOf(b: BuildingFootprint) {
  let r = radii.get(b);
  if (r === undefined) {
    r = Math.max(...b.points.map(([px, pz]) => Math.hypot(px - b.cx, pz - b.cz)));
    radii.set(b, r);
  }
  return r;
}

/** True when (x, z) is inside, or within `margin` of, a real building footprint. */
export function hitsBuilding(x: number, z: number, buildings: BuildingFootprint[], margin = 0.5): boolean {
  for (const b of buildings) {
    if (Math.hypot(x - b.cx, z - b.cz) > radiusOf(b) + margin) continue;
    let inside = false;
    const p = b.points;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, zi] = p[i];
      const [xj, zj] = p[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      const dx = xj - xi;
      const dz = zj - zi;
      const t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - xi - t * dx, z - zi - t * dz) < margin) return true;
    }
    if (inside) return true;
  }
  return false;
}
