import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { RealHorseGLB, StreetCow, StreetDog } from '../models/Animals';
import { NepaliMan, NepaliWoman } from '../models/Characters';
import { KathmanduTaxi, NepaliTempo, RealCarGLB } from '../models/Vehicles';
import { BuildingFootprint, RoadSeg } from '../types';

function RealPedestrian({
  x,
  z,
  yaw,
  speed,
  modelUrl,
  buildings
}: {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  modelUrl: string;
  buildings: BuildingFootprint[];
}) {
  const grp = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(modelUrl);
  const cloned = useMemo(() => {
    const c = cloneSkinned(scene);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return c;
  }, [scene]);

  const { actions, names } = useAnimations(animations, grp);
  const state = useRef({ x, z, yaw });

  useEffect(() => {
    const walkClip = names.find((n) => /walk/i.test(n)) || names[0];
    if (walkClip && actions[walkClip]) {
      actions[walkClip]!.reset().fadeIn(0.2).play();
    }
  }, [actions, names]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = state.current;
    const probeX = s.x + Math.sin(s.yaw) * 2.2;
    const probeZ = s.z + Math.cos(s.yaw) * 2.2;
    let blocked = Math.hypot(probeX, probeZ) > 95 || (probeX > 5 && probeX < 19 && probeZ > -12 && probeZ < 0);
    if (!blocked) {
      for (const b of buildings) {
        if (Math.hypot(probeX - b.cx, probeZ - b.cz) < 5.0) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) {
      s.yaw += 2.2 * dt;
    } else {
      s.x += Math.sin(s.yaw) * speed * dt;
      s.z += Math.cos(s.yaw) * speed * dt;
    }
    if (grp.current) {
      grp.current.position.set(s.x, 0, s.z);
      grp.current.rotation.y = s.yaw;
    }
  });

  return (
    <group ref={grp} position={[x, 0, z]}>
      <primitive object={cloned} scale={0.95} />
    </group>
  );
}

function MovingVehicle({
  seg,
  offset,
  kind,
  tint
}: {
  seg: RoadSeg;
  offset: number;
  kind: 'car' | 'taxi' | 'tempo';
  tint: string;
}) {
  const ref = useRef<THREE.Group>(null);
  const tRef = useRef(offset);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const spd = kind === 'tempo' ? 0.14 : 0.22;
    tRef.current = (tRef.current + dt * spd) % 1;
    const d = (tRef.current - 0.5) * seg.len;
    if (ref.current) {
      ref.current.position.set(seg.x + Math.sin(seg.rotY) * d, 0, seg.z + Math.cos(seg.rotY) * d);
      ref.current.rotation.y = seg.rotY + (kind === 'car' ? Math.PI : 0);
    }
  });

  return (
    <group ref={ref}>
      {kind === 'taxi' && <KathmanduTaxi />}
      {kind === 'tempo' && <NepaliTempo />}
      {kind === 'car' && <RealCarGLB tint={tint} />}
    </group>
  );
}

export function StreetLife({
  roads,
  buildings = []
}: {
  roads: RoadSeg[];
  buildings?: BuildingFootprint[];
}) {
  const peds = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        x: Math.cos(i * 1.15) * (14 + (i % 4) * 14),
        z: Math.sin(i * 1.15) * (14 + (i % 4) * 14),
        yaw: (i * 0.9) % (Math.PI * 2),
        speed: 1.15 + (i % 3) * 0.22,
        modelUrl: '/assets/michelle.glb'
      })),
    []
  );

  const carSegs = useMemo(() => roads.filter((r) => r.len > 20).slice(0, 12), [roads]);
  const carTints = ['#b91c1c', '#1d4ed8', '#eab308', '#f5f5f4', '#047857', '#334155'];

  return (
    <group>
      {peds.map((p, i) => (
        <RealPedestrian key={`ped-${i}`} {...p} buildings={buildings} />
      ))}
      {carSegs.map((seg, i) => (
        <MovingVehicle
          key={`veh-${i}`}
          seg={seg}
          offset={(i * 0.19) % 1}
          kind={i % 3 === 0 ? 'taxi' : i % 3 === 1 ? 'tempo' : 'car'}
          tint={carTints[i % carTints.length]}
        />
      ))}
      {/* Authentic Local Nepali Men & Women standing/chatting around Basantapur */}
      <group position={[-10.2, 0, 7.4]} rotation={[0, 0.9, 0]}>
        <NepaliMan shirtColor="#1e3a8a" topi />
      </group>
      <group position={[-9.0, 0, 7.9]} rotation={[0, -1.8, 0]}>
        <NepaliWoman kurtaColor="#be185d" shawlColor="#f59e0b" />
      </group>
      <group position={[14.8, 0, 4.2]} rotation={[0, 0.4, 0]}>
        <NepaliMan shirtColor="#065f46" topi />
      </group>
      <group position={[15.8, 0, 3.6]} rotation={[0, -2.4, 0]}>
        <NepaliWoman kurtaColor="#7c2d12" shawlColor="#fde047" />
      </group>

      {/* Sculpted Kathmandu Animals */}
      <StreetCow x={-6.5} z={10.5} yaw={0.7} coat="#e2d9cb" />
      <StreetCow x={17.5} z={7.2} yaw={-1.3} coat="#8b6b52" />
      <StreetDog x={-3.5} z={2.2} yaw={0.4} coat="#9c6b43" />
      <StreetDog x={8.5} z={1.5} yaw={-0.8} coat="#40352d" />
      <RealHorseGLB x={-6} z={12} yaw={0.6} buildings={buildings} />
    </group>
  );
}

useGLTF.preload('/assets/soldier.glb');
useGLTF.preload('/assets/michelle.glb');
useGLTF.preload('/assets/horse.glb');
useGLTF.preload('/assets/car.glb', '/draco/');
