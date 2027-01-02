import { newBike, Surface } from './bikeSim';

/** One road user that others can see, avoid or hit */
export interface Agent {
  kind: 'vehicle' | 'person' | 'rider';
  x: number;
  z: number;
  /** Heading as a unit vector */
  fx: number;
  fz: number;
  v: number;
  /** Who is heard when they speak */
  voice?: 'man' | 'woman' | 'elderMan' | 'elderWoman' | 'child';
  halfLen: number;
  halfWidth: number;
  /** Called when the player rides into it. (nx, nz) points away from the player. */
  onHit?: (nx: number, nz: number, speed: number) => void;
}

export const agents = new Set<Agent>();

/** Live ride data shared between the frame loops. Plain object: writing to it never re-renders React. */
export const ride = {
  /** Health, copied here so that the scene can read it */
  hp: 100,
  bike: newBike(),
  x: 0,
  z: 8,
  yaw: 0,
  mounted: false,
  surface: 'paving' as Surface,
  wet: false,
  braking: false,
  /** -1 left, 1 right, 2 hazard */
  indicator: 0 as -1 | 0 | 1 | 2,
  headlight: false,
  /** Seconds left on the ground after a fall */
  down: 0,
  shake: 0,
  hornAt: -10,
  sparksAt: 0,
  /** Where the rider starts again after a crash */
  spawn: { x: 0, z: 8, yaw: 0 },
  pump: null as null | { x: number; z: number; rot: number }
};

/** The player as other road users see them */
export const playerAgent: Agent = { kind: 'rider', x: 0, z: 8, fx: 0, fz: -1, v: 0, halfLen: 1, halfWidth: 0.4 };
agents.add(playerAgent);

export const blinkOn = (t: number) => t % 0.72 < 0.38;

// Handles for automated checks; builds for players leave this out
if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __ride: ride });
