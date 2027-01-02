import { memo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LocalPerson } from '../models/Characters';
import { Hatchback, NepaliTempo } from '../models/Vehicles';
import { drive, Look, Victim } from '../utils/driveState';
import { ride } from '../utils/rideState';

export function CarBody({ look }: { look: Look }) {
  return look.kind === 'tempo' ? <NepaliTempo /> : <Hatchback color={look.color} taxi={look.kind === 'taxi'} />;
}

/** The driver who was pulled out: a few angry seconds, then off down the street */
function Evicted({ v }: { v: Victim }) {
  const ref = useRef<THREE.Group>(null);
  const [running, setRunning] = useState(false);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    v.age += dt;
    if (v.age > 2.6 && !running) setRunning(true);
    const away = Math.atan2(v.x - ride.x, v.z - ride.z);
    const want = running ? away : away + Math.PI;
    v.yaw += Math.atan2(Math.sin(want - v.yaw), Math.cos(want - v.yaw)) * (1 - Math.exp(-5 * dt));
    if (running) { v.x += Math.sin(v.yaw) * 3.4 * dt; v.z += Math.cos(v.yaw) * 3.4 * dt; }
    ref.current?.position.set(v.x, 0, v.z);
    if (ref.current) ref.current.rotation.y = v.yaw;
    if (v.age > 11) { drive.victims = drive.victims.filter((q) => q !== v); drive.version++; }
  });
  return <group ref={ref} position={[v.x, 0, v.z]} rotation={[0, v.yaw, 0]}><LocalPerson variant={v.variant} move={running ? 'run' : 'angry'} /></group>;
}

/** Cars the player has left about, and people who lost theirs */
export const DrivenCars = memo(function DrivenCars() {
  const [, draw] = useState(0);
  const seen = useRef(0);
  useFrame(() => { if (seen.current !== drive.version) { seen.current = drive.version; draw(drive.version); } });
  return (
    <>
      {drive.left.map((c) => <group key={c.id} position={[c.x, 0, c.z]} rotation={[0, c.yaw + Math.PI, 0]}><CarBody look={c} /></group>)}
      {drive.victims.map((v) => <Evicted key={v.id} v={v} />)}
    </>
  );
});
