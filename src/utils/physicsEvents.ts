export type PhysicsKind = 'cone' | 'dustbin' | 'pot' | 'crate' | 'barrel';

export interface PhysicsMaterialDef {
  label: string;
  mass: number;
  restitution: number;
  friction: number;
  linearDamping: number;
  angularDamping: number;
  hitPitch: number;
  halfHeight: number;
  radius: number;
}

/** Real-world inspired physical properties (SI units: kg, m) */
export const PHYSICS_MATERIALS: Record<PhysicsKind, PhysicsMaterialDef> = {
  cone: {
    label: 'Traffic Cone',
    mass: 1.8,
    restitution: 0.36,
    friction: 0.72,
    linearDamping: 0.38,
    angularDamping: 0.55,
    hitPitch: 360,
    halfHeight: 0.34,
    radius: 0.24
  },
  dustbin: {
    label: 'Dustbin',
    mass: 3.2,
    restitution: 0.22,
    friction: 0.58,
    linearDamping: 0.32,
    angularDamping: 0.48,
    hitPitch: 240,
    halfHeight: 0.46,
    radius: 0.26
  },
  pot: {
    label: 'Clay Pot',
    mass: 5.5,
    restitution: 0.08,
    friction: 0.85,
    linearDamping: 0.45,
    angularDamping: 0.65,
    hitPitch: 420,
    halfHeight: 0.32,
    radius: 0.28
  },
  crate: {
    label: 'Wooden Crate',
    mass: 11.5,
    restitution: 0.12,
    friction: 0.82,
    linearDamping: 0.48,
    angularDamping: 0.68,
    hitPitch: 165,
    halfHeight: 0.38,
    radius: 0.42
  },
  barrel: {
    label: 'Metal Drum',
    mass: 19.0,
    restitution: 0.18,
    friction: 0.64,
    linearDamping: 0.38,
    angularDamping: 0.46,
    hitPitch: 130,
    halfHeight: 0.5,
    radius: 0.32
  }
};

export interface ActionImpulseEvent {
  kind: 'kick' | 'punch';
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  strength: number;
  range: number;
}

type ImpulseListener = (ev: ActionImpulseEvent) => void;
const listeners = new Set<ImpulseListener>();

/** Zero-allocation shared player motion state read inside useFrame for physical bumps */
export const playerMotion = {
  x: 0,
  y: 0.72,
  z: 8,
  vx: 0,
  vz: 0,
  speed: 0,
  mounted: true
};

export function emitActionImpulse(ev: ActionImpulseEvent) {
  listeners.forEach((fn) => fn(ev));
}

export function onActionImpulse(fn: ImpulseListener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
