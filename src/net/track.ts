/** Where another player was, and when this computer heard it */
export interface Spot { t: number; x: number; y: number; z: number; yaw: number }

/** Others are drawn this far in the past, so there is nearly always a next position to move towards at an even pace */
export const BEHIND_MS = 160;
const GAP_MS = 250;
const AHEAD_MS = 140;

export function addSpot(track: Spot[], s: Spot) {
  const last = track[track.length - 1];
  // Someone standing still sends nothing. Without this they would creep through the whole pause once they set off.
  if (last && s.t - last.t > GAP_MS) track.push({ ...last, t: s.t - 90 });
  track.push(s);
  while (track.length > 12) track.shift();
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Writes the position at time `t` into `out`. Past the newest report it carries on briefly, then waits. */
export function spotAt(track: Spot[], t: number, out: Spot) {
  const n = track.length;
  let i = n - 1;
  while (i > 0 && track[i].t > t) i--;
  const a = track[i], b = track[i + 1] ?? a;
  if (b !== a && t > a.t) {
    const k = (t - a.t) / Math.max(1, b.t - a.t);
    // Someone who teleported should appear there, not fly across the city
    if (Math.hypot(b.x - a.x, b.z - a.z) > 30) return Object.assign(out, a);
    out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k;
    out.yaw = a.yaw + wrap(b.yaw - a.yaw) * k;
    return out;
  }
  Object.assign(out, a);
  const p = track[i - 1];
  if (i === n - 1 && p && t > a.t) {
    const dt = a.t - p.t, dx = a.x - p.x, dz = a.z - p.z;
    if (dt > 20 && Math.hypot(dx, dz) < 30) {
      const k = Math.min(t - a.t, AHEAD_MS) / dt;
      out.x += dx * k; out.z += dz * k;
    }
  }
  return out;
}
