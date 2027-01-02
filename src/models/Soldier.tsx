import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePerson } from './Characters';
import { paceOf, Person } from './people';
import { rifle, shoulder } from './rifle';

const here = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const qTurn = new THREE.Quaternion();
const qParent = new THREE.Quaternion();
const axis = new THREE.Vector3();

/** What a soldier is doing this very frame. Read in the frame loop, so the body never waits for a React render. */
export interface SoldierLive {
  /** Ground speed in m/s */
  speed: number;
  /** Direction of travel relative to the way the soldier faces, in radians about +y; 0 is straight ahead */
  drift: number;
  /** Aim above the horizon, in radians */
  pitch: number;
  aiming: boolean;
  crouching: boolean;
  lean: number;
  reloading: boolean;
  stunned: boolean;
}

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Turn a bone about the vertical axis of the person, on top of its animated pose */
function twist(p: Person, bone: THREE.Object3D, angle: number) {
  bone.parent!.updateWorldMatrix(true, false);
  bone.parent!.getWorldQuaternion(qParent).invert();
  p.group.getWorldQuaternion(qTurn);
  axis.copy(UP).applyQuaternion(qTurn).applyQuaternion(qParent).normalize();
  bone.quaternion.premultiply(qTurn.setFromAxisAngle(axis, angle));
}
const TWISTED = ['Pelvis', 'Spine1', 'Spine2'] as const;

/**
 * A soldier of either side, moving with captured motion and a rifle at the shoulder. Faces +z.
 * The chest and rifle stay on the aim while the hips and legs turn to the direction of travel.
 */
export function SoldierFigure({ team, live }: { team: 'alpha' | 'bravo'; live: () => SoldierLive }) {
  const person = usePerson('soldier', { dye: team === 'alpha' ? '#7a5a3a' : '#46583c' });
  const gun = useMemo(rifle, []);
  const s = useRef({ up: 1, drop: 0, lean: 0, owed: 0, turn: 0, moving: false, running: false, back: false, hips: 0, pitch: 0 }).current;
  const rest = useMemo(() => TWISTED.map((n) => person.bones[n].quaternion.clone()), [person]);
  useEffect(() => { person.group.add(gun); return () => { person.group.remove(gun); }; }, [person, gun]);
  useFrame(({ camera }, raw) => {
    const d = person.group.getWorldPosition(here).distanceTo(camera.position);
    person.shadows(d < 45);
    s.owed += Math.min(raw, 0.05);
    // Behind the camera nobody sees them step
    if (d > 6 && here.applyMatrix4(camera.matrixWorldInverse).z > 2) return;
    s.turn = (s.turn + 1) % (d > 110 ? 3 : d > 65 ? 2 : 1);
    if (s.turn) return;
    const dt = Math.min(s.owed, 0.08);
    s.owed = 0;
    const { speed, drift, pitch, aiming, crouching, lean, reloading, stunned } = live();
    // Separate thresholds for starting and stopping, so that a borderline speed or angle cannot flicker between moves
    s.moving = speed > (s.moving ? 0.25 : 0.55);
    s.running = speed > (s.running ? 2.3 : 2.9);
    const moving = s.moving;
    s.back = moving && Math.abs(drift) > (s.back ? 1.45 : 1.8);
    const hips = moving && !stunned ? THREE.MathUtils.clamp(s.back ? wrapAngle(drift - Math.PI) : drift, -1.2, 1.2) : 0;
    const move = crouching && !moving ? 'crouch' : stunned ? 'angry' : moving ? (s.running ? 'run' : 'walk') : 'idle';
    person.play(move, { fade: 0.16, speed: moving ? (s.back ? -1 : 1) * Math.min(1.55, Math.max(0.55, speed / paceOf(move))) : 1 });
    // The mixer skips bones whose animated value did not change, so last frame's twist is taken off first
    TWISTED.forEach((n, i) => person.bones[n].quaternion.copy(rest[i]));
    person.update(dt);
    TWISTED.forEach((n, i) => rest[i].copy(person.bones[n].quaternion));
    s.up = THREE.MathUtils.damp(s.up, stunned || reloading ? 0 : aiming || !moving ? 1 : 0.42, 11, dt);
    s.drop = THREE.MathUtils.damp(s.drop, crouching ? (moving ? -0.24 : -0.06) : 0, 12, dt);
    s.lean = THREE.MathUtils.damp(s.lean, lean * 0.24, 12, dt);
    person.group.position.y = s.drop;
    person.group.rotation.z = s.lean;
    s.hips = THREE.MathUtils.damp(s.hips, hips, 10, dt);
    s.pitch = THREE.MathUtils.damp(s.pitch, pitch, 25, dt);
    if (Math.abs(s.hips) > 0.002) {
      twist(person, person.bones.Pelvis, s.hips);
      twist(person, person.bones.Spine1, -s.hips / 2);
      twist(person, person.bones.Spine2, -s.hips / 2);
    }
    shoulder(person, gun, s.up, s.pitch * s.up);
  });
  return <primitive object={person.group} />;
}
