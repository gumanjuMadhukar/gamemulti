import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RealHorseGLB, StreetCow, StreetDog } from '../models/Animals';
import { LocalPerson } from '../models/Characters';
import { Hatchback, NepaliTempo } from '../models/Vehicles';
import { BuildingFootprint, RoadSeg } from '../types';
import { hitsBuilding, hitsMonument } from '../utils/collision';

function Pedestrian({ x, z, yaw, speed, variant, buildings }: {
  x: number; z: number; yaw: number; speed: number; variant: number; buildings: BuildingFootprint[];
}) {
  const grp = useRef<THREE.Group>(null);
  const state = useRef({ x, z, yaw });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = state.current;
    const px = s.x + Math.sin(s.yaw) * 1.6;
    const pz = s.z + Math.cos(s.yaw) * 1.6;
    const blocked =
      Math.hypot(px, pz) > 95 ||
      (px > 5 && px < 19 && pz > -12 && pz < 1) ||
      hitsMonument(px, pz) ||
      hitsBuilding(px, pz, buildings, 0.6);
    if (blocked) s.yaw += 2.2 * dt;
    else {
      s.x += Math.sin(s.yaw) * speed * dt;
      s.z += Math.cos(s.yaw) * speed * dt;
    }
    if (grp.current) {
      grp.current.position.set(s.x, 0, s.z);
      grp.current.rotation.y = s.yaw;
    }
  });

  return <group ref={grp} position={[x, 0, z]}><LocalPerson walking variant={variant} phase={variant * 0.31} /></group>;
}

function MovingVehicle({ seg, offset, kind, tint }: { seg: RoadSeg; offset: number; kind: 'car' | 'taxi' | 'tempo'; tint: string }) {
  const ref = useRef<THREE.Group>(null);
  const tRef = useRef(offset);
  useFrame((_, rawDt) => {
    // Constant street speed in m/s, whatever the segment length
    const spd = kind === 'tempo' ? 4.2 : 6;
    tRef.current = (tRef.current + (Math.min(rawDt, 0.05) * spd) / seg.len) % 1;
    const d = (tRef.current - 0.5) * seg.len;
    ref.current?.position.set(seg.x + Math.sin(seg.rotY) * d - Math.cos(seg.rotY) * 1.2, 0, seg.z + Math.cos(seg.rotY) * d + Math.sin(seg.rotY) * 1.2);
  });
  return (
    <group ref={ref} rotation={[0, seg.rotY, 0]}>
      {kind === 'tempo' ? <NepaliTempo /> : <Hatchback color={tint} taxi={kind === 'taxi'} />}
    </group>
  );
}

const CAR_TINTS = ['#6d1f1c', '#23405f', '#b9bcbd', '#e4e2dc', '#2f4a40', '#33383e'];

export function StreetLife({ roads, buildings = [], people, vehicles }: {
  roads: RoadSeg[]; buildings?: BuildingFootprint[]; people: number; vehicles: number;
}) {
  const peds = useMemo(() => Array.from({ length: people }, (_, i) => ({
    x: Math.cos(i * 1.15 + 0.6) * (13 + (i % 4) * 9),
    z: Math.sin(i * 1.15 + 0.6) * (13 + (i % 4) * 9),
    yaw: (i * 0.9) % (Math.PI * 2),
    speed: 1.25 + (i % 3) * 0.08,
    variant: i
  })), [people]);
  const carSegs = useMemo(() => roads.filter((r) => r.len > 20).slice(0, vehicles), [roads, vehicles]);

  return (
    <group>
      {peds.map((p, i) => <Pedestrian key={i} {...p} buildings={buildings} />)}
      {carSegs.map((seg, i) => (
        <MovingVehicle key={i} seg={seg} offset={(i * 0.19) % 1} kind={i % 3 === 0 ? 'taxi' : i % 3 === 1 ? 'tempo' : 'car'} tint={i % 3 === 0 ? '#17181a' : CAR_TINTS[i % CAR_TINTS.length]} />
      ))}
      {/* Pairs chatting around the square */}
      {([[-7.9, 7.4, 0.9, 3], [-7.0, 7.9, -1.9, 1], [14.8, 4.2, 0.4 + 1.6, 4], [15.8, 3.9, -1.3, 0]] as const).map(([x, z, yaw, v], i) => (
        <group key={i} position={[x, 0, z]} rotation={[0, yaw, 0]}><LocalPerson variant={v} phase={i * 0.7} /></group>
      ))}
      <StreetCow x={-6.5} z={11.5} yaw={0.7} coat="#cfc4b2" />
      <StreetCow x={17.5} z={8.6} yaw={-1.3} coat="#6f5642" />
      <StreetDog x={-3.5} z={2.2} yaw={0.4} coat="#86623f" />
      <StreetDog x={8.5} z={1.8} yaw={-0.8} coat="#40352d" />
      <RealHorseGLB x={-2} z={16} yaw={0.6} buildings={buildings} />
    </group>
  );
}

useGLTF.preload('/assets/horse.glb');
