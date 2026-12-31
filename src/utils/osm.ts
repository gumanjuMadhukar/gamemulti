/**
 * Street map in local metres: x east, z south, origin at the city's centre point.
 * r: [highway class, x, z, x, z, ...]  b: [levels or 0, x, z, ...]  t: [x, z, x, z, ...]
 * Data (c) OpenStreetMap contributors, ODbL.
 */
export interface CityMap { r: (string | number)[][]; b: number[][]; t: number[] }

interface OsmElement { type: string; tags?: Record<string, string>; lat?: number; lon?: number; geometry?: { lat: number; lon: number }[] }

export function compactOsm(data: { elements: OsmElement[] }, lat0: number, lon0: number): CityMap {
  const mLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const at = (lat: number, lon: number) => [Math.round((lon - lon0) * mLon * 100) / 100, Math.round((lat - lat0) * -11113200) / 100];
  const out: CityMap = { r: [], b: [], t: [] };
  for (const e of data.elements) {
    if (e.type === 'node' && e.tags?.natural === 'tree') out.t.push(...at(e.lat!, e.lon!));
    else if (e.geometry && e.geometry.length > 1) {
      const pts = e.geometry.flatMap((p) => at(p.lat, p.lon));
      if (e.tags?.highway) out.r.push([e.tags.highway, ...pts]);
      else if (e.tags?.building && e.geometry.length > 2) out.b.push([Number(e.tags['building:levels']) || 0, ...pts]);
    }
  }
  return out;
}

const FOOT = new Set(['footway', 'path', 'steps', 'corridor', 'cycleway', 'bridleway']);

/** Straight street pieces, as wide as that class of street usually is */
export function roadSegments(map: CityMap) {
  const out: { x: number; z: number; len: number; rotY: number; width: number; drivable: boolean }[] = [];
  for (const [cls, ...rest] of map.r) {
    const p = rest as number[];
    const kind = String(cls).replace('_link', '');
    const width = /^(trunk|primary|secondary)$/.test(kind) ? 7.5 : FOOT.has(kind) ? 2.6 : kind === 'pedestrian' ? 4.6 : 5.2;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i];
      const dz = p[i + 3] - p[i + 1];
      const len = Math.hypot(dx, dz);
      if (len < 1 || len > 160) continue;
      out.push({ x: p[i] + dx / 2, z: p[i + 1] + dz / 2, len, rotY: Math.atan2(dx, dz), width, drivable: width > 5 });
    }
  }
  return out;
}
