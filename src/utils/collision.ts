import type { BuildingFootprint } from '../types';

/** Monuments as circles: [x, z, radius] */
const MONUMENTS: [number, number, number][] = [
  [-24, 18, 7.2],
  [-38, -22, 7.8],
  [-12, 4, 2.1],
  [19, 6, 2.4]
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

/** True when the 2D line segment (ax, az) -> (bx, bz) intersects any city building or monument wall. */
export function segmentHitsCityCover(ax: number, az: number, bx: number, bz: number, buildings: BuildingFootprint[]): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.8) return false;
  const steps = Math.min(96, Math.ceil(len / 0.55));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = ax + dx * t;
    const pz = az + dz * t;
    if (hitsMonument(px, pz, 0.25) || hitsBuilding(px, pz, buildings, 0.25)) return true;
  }
  return false;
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
