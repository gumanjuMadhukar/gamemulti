import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePerson } from '../models/Characters';
import { paceOf } from '../models/people';
import { BuildingFootprint } from '../types';
import { hitsBuilding, segmentHitsCityCover } from '../utils/collision';
import { playerAct } from '../utils/playerAct';

export interface ArrestPlan { x: number; z: number; /** Where the player faces */ fx: number; fz: number; officers: { fromX: number; fromZ: number; toX: number; toZ: number }[] }

/** Two officers run in from the nearest cars, one on each side of the player. Also places the camera where nothing blocks the view. */
export function planArrest(x: number, z: number, yaw: number, cars: { x: number; z: number }[], wide: boolean, buildings: BuildingFootprint[]): ArrestPlan {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), gap = wide ? 1.75 : 0.95;
  const clear = (ax: number, az: number) => !hitsBuilding(ax, az, buildings, 0.5) && !segmentHitsCityCover(x, z, ax, az, buildings);
  const officers = [-1, 1].map((side) => {
    const toX = x - fz * side * gap - fx * 0.45, toZ = z + fx * side * gap - fz * 0.45;
    const car = [...cars].sort((a, b) => Math.hypot(a.x - toX, a.z - toZ) - Math.hypot(b.x - toX, b.z - toZ))[0];
    let dx = car ? car.x - x : -fx, dz = car ? car.z - z : -fz;
    const d = Math.hypot(dx, dz) || 1, run = 7;
    dx /= d; dz /= d;
    let from = { x: toX + dx * run, z: toZ + dz * run };
    for (let i = 1; i < 12 && !clear(from.x, from.z); i++) { const a = i * 0.55; from = { x: toX + Math.cos(a) * run, z: toZ + Math.sin(a) * run }; }
    return { fromX: from.x, fromZ: from.z, toX, toZ };
  });
  // In front and a little to the side; otherwise the first direction with an open view
  const front = Math.atan2(fz, fx);
  for (const off of [0.6, -0.6, 0.1, 1.2, -1.2, 1.9, -1.9, 2.7]) {
    const cx = x + Math.cos(front + off) * 4.6, cz = z + Math.sin(front + off) * 4.6;
    if (clear(cx, cz)) { playerAct.shot = { x: cx, y: 1.75, z: cz, lx: x, ly: 0.95, lz: z }; break; }
  }
  return { x, z, fx, fz, officers };
}

function Officer({ plan, i }: { plan: ArrestPlan; i: number }) {
  const person = usePerson('police');
  const from = plan.officers[i], t = useRef(-i * 0.25), at = useRef(0);
  const path = useMemo(() => ({ len: Math.hypot(from.toX - from.fromX, from.toZ - from.fromZ), yaw: Math.atan2(from.toX - from.fromX, from.toZ - from.fromZ) }), [from]);
  const face = Math.atan2(plan.x - from.toX, plan.z - from.toZ);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), g = person.group;
    t.current += dt;
    if (t.current > 0) at.current = Math.min(path.len, at.current + 4.4 * dt);
    const k = at.current / path.len, there = k >= 1;
    g.position.set(from.fromX + (from.toX - from.fromX) * k, 0, from.fromZ + (from.toZ - from.fromZ) * k);
    const want = there ? face : path.yaw;
    g.rotation.y = at.current === 0 ? want : g.rotation.y + Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * (1 - Math.exp(-9 * dt));
    if (there) person.play(i ? 'angry' : 'take', { fade: 0.3 });
    else person.play('run', { fade: 0.2, speed: THREE.MathUtils.clamp(4.4 / paceOf('run'), 0.6, 1.6) });
    person.update(dt);
  });
  return <primitive object={person.group} />;
}

export const Arrest = ({ plan }: { plan: ArrestPlan }) => <>{plan.officers.map((_, i) => <Officer key={i} plan={plan} i={i} />)}</>;
