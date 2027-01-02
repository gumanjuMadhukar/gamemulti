import type { Agent } from './rideState';

export type CarKind = 'car' | 'taxi' | 'tempo';
export interface Look { kind: CarKind; color: string }
export interface ParkedCar extends Look { id: number; x: number; z: number; yaw: number; agent: Agent }
/** Somebody who has just lost their vehicle: they shout, then run */
export interface Victim { id: number; x: number; z: number; yaw: number; age: number; variant: number }

/** Cars the player is driving or has left somewhere. Yaw is the player's: the front points to (-sin, -cos). */
export const drive = {
  car: null as Look | null,
  left: [] as ParkedCar[],
  victims: [] as Victim[],
  /** Bumped whenever the lists change, so that the scene draws them again */
  version: 0
};
/** Shared parked bike location so the minimap & session persistence always stay in sync. */
export const parkedBikeState = {
  x: 8.2,
  z: 11.4,
  yaw: 0.45
};
let next = 1;

export interface CityVehicleSpawn {
  bike: { x: number; z: number; yaw: number };
  cars: { kind: CarKind; color: string; x: number; z: number; yaw: number }[];
}

/** Curated open-square/street parked bikes, taxis, hatchbacks & tempos so players start on foot and find rides. */
export function cityVehicleSpawns(cityId: string): CityVehicleSpawn {
  if (cityId === 'bhaktapur') {
    return {
      bike: { x: 12062.5, z: 3683.5, yaw: 0.35 },
      cars: [
        { kind: 'taxi', color: '#e5e7eb', x: 12060.5, z: 3696.5, yaw: 1.35 },
        { kind: 'car', color: '#cbd5e1', x: 12080.5, z: 3698.0, yaw: -0.4 },
        { kind: 'tempo', color: '#d8d9d4', x: 12053.5, z: 3692.5, yaw: 0.8 }
      ]
    };
  }
  if (cityId === 'patan') {
    return {
      bike: { x: 1810.5, z: 3421.5, yaw: 0.65 },
      cars: [
        { kind: 'car', color: '#991b1b', x: 1825.5, z: 3423.5, yaw: -0.5 },
        { kind: 'taxi', color: '#f3f4f6', x: 1805.5, z: 3429.0, yaw: 1.2 },
        { kind: 'tempo', color: '#d8d9d4', x: 1828.0, z: 3411.0, yaw: 0.1 }
      ]
    };
  }
  if (cityId === 'kathmandu') {
    return {
      bike: { x: 8.2, z: 11.4, yaw: 0.45 },
      cars: [
        { kind: 'taxi', color: '#f3f4f6', x: -9.5, z: 16.5, yaw: 1.48 },
        { kind: 'car', color: '#991b1b', x: 16.0, z: 19.2, yaw: -0.3 },
        { kind: 'tempo', color: '#d8d9d4', x: -16.8, z: 23.0, yaw: 0.25 }
      ]
    };
  }
  return {
    bike: { x: 7.5, z: 12.0, yaw: 0.5 },
    cars: [
      { kind: 'taxi', color: '#f3f4f6', x: -10.0, z: 16.5, yaw: 1.2 },
      { kind: 'car', color: '#1d4ed8', x: 14.5, z: 20.5, yaw: -0.35 }
    ]
  };
}

/** Replace parked world cars with a saved snapshot or a city's default street fleet. */
export function setParkedCars(
  list: { kind: CarKind; color: string; x: number; z: number; yaw: number }[],
  agents: Set<Agent>
) {
  for (const c of drive.left) agents.delete(c.agent);
  drive.left = [];
  for (const item of list) {
    const agent: Agent = {
      kind: 'vehicle',
      x: item.x,
      z: item.z,
      fx: -Math.sin(item.yaw),
      fz: -Math.cos(item.yaw),
      v: 0,
      halfLen: 1.72,
      halfWidth: 0.78
    };
    agents.add(agent);
    drive.left.push({ ...item, id: next++, agent });
  }
  drive.version++;
}

/** Filled in by the street traffic: lets the player stop and take a vehicle */
export const traffic = {
  nearest: (_x: number, _z: number, _reach: number): { slot: number; look: Look; x: number; z: number; fx: number; fz: number } | null => null,
  hold: (_slot: number, _on: boolean) => {},
  take: (_slot: number) => {}
};

export function leaveCar(look: Look, x: number, z: number, yaw: number, agents: Set<Agent>) {
  const agent: Agent = { kind: 'vehicle', x, z, fx: -Math.sin(yaw), fz: -Math.cos(yaw), v: 0, halfLen: 1.72, halfWidth: 0.78 };
  agents.add(agent);
  drive.left.push({ ...look, id: next++, x, z, yaw, agent });
  // Keep up to 8 parked cars around the map before towing the oldest
  while (drive.left.length > 8) agents.delete(drive.left.shift()!.agent);
  drive.version++;
}
export function pickUpCar(c: ParkedCar, agents: Set<Agent>) {
  agents.delete(c.agent);
  drive.left = drive.left.filter((q) => q !== c);
  drive.version++;
}
export function throwOut(x: number, z: number, yaw: number, variant: number) {
  drive.victims.push({ id: next++, x, z, yaw, age: 0, variant });
  drive.version++;
}

/** The parts of the ride state that a car changes too */
interface Motion { v: number; yawRate: number; throttle: number; rpm: number; gear: number; skid: number; lean: number; pitch: number }
const TOP = [0, 6, 12, 19, 27, 40];
/** A small front-wheel-drive car: it grips, runs wide when pushed, and slides on the handbrake */
export function stepCar(b: Motion, input: { gas: number; brake: boolean; hand: boolean; steer: number }, wet: boolean, dt: number, s: { wheel: number }) {
  const grip = wet ? 0.68 : 1;
  s.wheel += (input.steer - s.wheel) * (1 - Math.exp(-(input.steer ? 5.5 : 8) * dt));
  const power = 5.4 * (1 - Math.max(0, b.v) / 36);
  let a = 0;
  if (input.gas > 0) a = b.v < -0.3 ? 8 : power * input.gas;
  if (input.brake) a = b.v > 0.4 ? -9 * grip : b.v > -7 ? -3.2 : 0;
  if (input.hand) a -= Math.sign(b.v) * Math.min(6 * grip, Math.abs(b.v) / dt);
  a -= Math.sign(b.v) * (0.25 + b.v * b.v * 0.0024);
  if (!input.gas && !input.brake && Math.abs(b.v) < 0.2) { b.v = 0; a = 0; }
  b.v += a * dt;
  // Steering angle shrinks with speed, and the tyres can only hold so much sideways force
  const angle = s.wheel * 0.56 / (1 + Math.abs(b.v) * 0.055);
  const want = (b.v / 2.35) * Math.tan(angle);
  const most = (input.hand ? 12.5 : 8.2) * grip / Math.max(3, Math.abs(b.v));
  const yaw = Math.max(-most, Math.min(most, want)) * (input.hand && Math.abs(b.v) > 4 ? 1.5 : 1);
  b.yawRate += (yaw - b.yawRate) * (1 - Math.exp(-9 * dt));
  b.skid = Math.min(1, Math.max(input.hand && Math.abs(b.v) > 3 ? 0.8 : 0, (Math.abs(want) - most) * 1.4, 0));
  b.lean = Math.max(-0.06, Math.min(0.06, -b.yawRate * b.v * 0.006));
  b.pitch = Math.max(-0.025, Math.min(0.03, -a * 0.0032));
  b.throttle = input.gas;
  const v = Math.abs(b.v);
  let g = 1;
  while (g < 5 && v > TOP[g]) g++;
  b.gear = v < 0.3 ? 0 : g;
  b.rpm = 850 + Math.min(1, (v - TOP[g - 1] * 0.55) / (TOP[g] - TOP[g - 1] * 0.55)) * 5200 * (v > 0.3 ? 1 : 0) + input.gas * 500;
}

// Handles for automated checks; builds for players leave this out
if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __traffic: traffic, __drive: drive, __parked: parkedBikeState });
