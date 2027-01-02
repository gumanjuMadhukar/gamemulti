import { soundEngine } from '../audio/soundEngine';
import type { RoadSeg } from '../types';
import { streetPointNear } from '../world/valleyStore';
import { playerAct } from './playerAct';
import { ride } from './rideState';

/** Jumping to the place marked on the map, and turning to face it */
export const travel = {
  /** The heading to turn to, until the player is there or moves by themselves */
  face: null as number | null,
  /** Which landmark the player marked themselves; the one chosen at the start does not count */
  marked: '',
  /** Name of the place being travelled to, empty when standing still */
  to: '',
  /** Where the streets must be built before the picture comes back */
  spot: null as { x: number; z: number } | null,
  landed: null as (() => void) | null,
  /** Whether a wall, temple or shop stands at a point. Set by the player, who knows the buildings around. */
  blocked: (_x: number, _z: number): boolean => false
};
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
export const onTravel = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const travelName = () => travel.to;

const heading = (fromX: number, fromZ: number, x: number, z: number) => Math.atan2(fromX - x, fromZ - z);
const wait = (ms: number) => new Promise<void>((r) => { window.setTimeout(r, ms); });

/** Turns the player and the view towards a point */
export function facePoint(x: number, z: number) {
  if (Math.hypot(x - ride.x, z - ride.z) > 1) travel.face = heading(ride.x, ride.z, x, z);
}

/** The closest point of a street in the smaller cities, which have all their roads loaded */
function roadPointNear(roads: RoadSeg[], x: number, z: number) {
  let best = { x, z, yaw: 0 }, d = Infinity;
  for (const r of roads) {
    if (!r.drivable) continue;
    const ux = Math.sin(r.rotY), uz = Math.cos(r.rotY);
    const along = Math.max(-r.len / 2, Math.min(r.len / 2, (x - r.x) * ux + (z - r.z) * uz));
    const px = r.x + ux * along, pz = r.z + uz * along, q = Math.hypot(px - x, pz - z);
    if (q < d) { d = q; best = { x: px, z: pz, yaw: Math.atan2(-ux, -uz) }; }
  }
  return best;
}

/** Puts the player, and the vehicle they are on, on the street nearest to a point. False if they cannot leave right now. */
export async function teleportTo(x: number, z: number, name: string, roads: RoadSeg[], inValley: boolean) {
  if (travel.to || playerAct.frozen) return false;
  travel.to = name;
  facePoint(x, z);
  playerAct.frozen = true;
  soundEngine.chime(520);
  tell();
  try {
    // Long enough to see the turn and for the picture to fade
    const [spot] = await Promise.all([inValley ? streetPointNear(x, z) : roadPointNear(roads, x, z), wait(480)]);
    const towards = heading(spot.x, spot.z, x, z);
    let yaw = spot.yaw;
    // On foot you look at the place; a vehicle stands along the street, pointing the better way
    if (!ride.mounted) { if (Math.hypot(x - spot.x, z - spot.z) > 2) yaw = towards; }
    else if (Math.cos(yaw - towards) < 0) yaw += Math.PI;
    travel.face = null;
    const built = inValley ? new Promise<void>((r) => { travel.landed = r; }) : wait(250);
    travel.spot = { x: spot.x, z: spot.z };
    window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: spot.x, z: spot.z, yaw } }));
    await Promise.race([built, wait(12000)]);
    await wait(250);
    // Now the houses are known: if one reaches over the street there, stand a few steps further along
    if (inValley && travel.blocked(ride.x, ride.z)) {
      const free = await streetPointNear(x, z, travel.blocked);
      window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: free.x, z: free.z, yaw: ride.mounted ? free.yaw : heading(free.x, free.z, x, z) } }));
      await wait(120);
    }
    soundEngine.chime(880);
  } finally {
    travel.spot = travel.landed = null;
    travel.to = '';
    if (!playerAct.fallen && !playerAct.arrested) playerAct.frozen = false;
    tell();
  }
  return true;
}
