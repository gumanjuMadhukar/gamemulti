import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BuildingFootprint } from '../types';
import { hitsBuilding, hitsMonument } from '../utils/collision';
import { heard, playWorldSound, WorldSoundKind } from '../audio/worldSounds';
import { ride } from '../utils/rideState';

/** Animals from Microsoft Rocketbox (MIT licence), moved by turning their bones. Origin between the feet, facing +z. */
export type Beast = 'cow' | 'cow2' | 'dog' | 'dog2' | 'goat' | 'rooster' | 'hen' | 'bird';
type Habit = 'stand' | 'graze' | 'peck' | 'walk';
const BIRDS = new Set<Beast>(['rooster', 'hen', 'bird']);

function BeastBody({ kind, habit, seed, scale }: { kind: Beast; habit: Habit; seed: number; scale: number }) {
  const { scene } = useGLTF(`/assets/animals/${kind}.glb`);
  const map = useTexture(`/assets/animals/${kind}.jpg`);
  const grp = useRef<THREE.Group>(null);
  const body = useMemo(() => {
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    const model = cloneSkinned(scene);
    const bones: Record<string, THREE.Object3D> = {};
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) bones[o.name] = o;
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      m.material = new THREE.MeshStandardMaterial({ map, roughness: 0.9 });
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
    });
    const rest = new Map(Object.values(bones).map((b) => [b, b.quaternion.clone()]));
    return { model, bones, rest };
  }, [scene, map]);
  const here = useRef(new THREE.Vector3()).current;

  useFrame(({ clock, camera }) => {
    if (!grp.current) return;
    const d = grp.current.getWorldPosition(here).distanceTo(camera.position);
    grp.current.visible = d < 90;
    if (d > 60) return;
    const t = clock.elapsedTime + seed * 7.3;
    const { bones: b, rest } = body;
    /** Bones of this skeleton bend around their own z axis, and swing sideways around y */
    const bend = (n: string, z: number, y = 0) => { const o = b[n]; if (o) { o.quaternion.copy(rest.get(o)!); if (z) o.rotateZ(z); if (y) o.rotateY(y); } };
    const wag = Math.sin(t * (kind.startsWith('dog') ? 9 : 1.7)) * (kind.startsWith('dog') ? 0.35 : 0.22);
    for (const n of ['Tail', 'Tail1', 'Tail2', 'Tail3']) bend(n, 0, wag * 0.6);
    if (BIRDS.has(kind)) {
      const beat = Math.max(0, Math.sin(t * 1.3)) > 0.35 ? Math.abs(Math.sin(t * 6.5)) : 0;
      const down = habit === 'peck' ? beat * 0.75 : Math.sin(t * 2.2) * 0.06;
      for (const n of ['Neck', 'Neck1', 'Neck2']) bend(n, -down * 0.8, Math.sin(t * 0.9) * 0.12);
    } else {
      const graze = habit === 'graze' ? 0.34 + Math.sin(t * 0.35) * 0.2 : Math.sin(t * 0.7) * 0.05;
      for (const n of ['Neck', 'Neck1', 'Neck2']) bend(n, -graze, Math.sin(t * 0.43) * 0.09);
      bend('Xtra_Mouth', Math.max(0, Math.sin(t * 5)) * 0.1);
    }
    const s = habit === 'walk' ? t * (BIRDS.has(kind) ? 11 : 7) : 0;
    const swing = habit === 'walk' ? 0.42 : 0;
    for (const [a, c, phase] of [['L_Thigh', 'L_Calf', 0], ['R_Thigh', 'R_Calf', Math.PI], ['L_UpperArm', 'L_Forearm', Math.PI], ['R_UpperArm', 'R_Forearm', 0]] as const) {
      if (BIRDS.has(kind) && a.includes('Arm')) continue;
      bend(a, Math.sin(s + phase) * swing);
      bend(c, -Math.max(0, Math.cos(s + phase)) * swing * 1.1);
    }
  });
  return <group ref={grp} scale={scale}><primitive object={body.model} /></group>;
}

/** What each animal says, how far it carries, and the seconds between, at least and at most */
const CALLS: Record<Beast, [WorldSoundKind, number, number, number]> = {
  cow: ['cow', 55, 14, 40], cow2: ['cow', 55, 14, 40], dog: ['dog', 48, 8, 26], dog2: ['dog', 48, 8, 26], goat: ['goat', 34, 6, 18],
  rooster: ['rooster', 60, 12, 34], hen: ['hen', 18, 2.5, 8], bird: ['sparrow', 24, 2, 7]
};

/** An animal standing about, or wandering around the spot where it lives */
export function Animal({ kind, x, z, yaw = 0, habit = 'stand', roam = 0, scale = 1 }: { kind: Beast; x: number; z: number; yaw?: number; habit?: Habit; roam?: number; scale?: number }) {
  const ref = useRef<THREE.Group>(null);
  const s = useRef({ x, z, yaw, turn: 0, call: 2 + Math.random() * 8 }).current;
  const seed = Math.abs(Math.sin(x * 12.9 + z * 78.2));
  useFrame(({ camera }, raw) => {
    s.call -= raw;
    if (s.call < 0) {
      const [sound, range, least, most] = CALLS[kind];
      s.call = least + Math.random() * (most - least);
      const h = heard(s.x, s.z, ride, camera.matrixWorld.elements, range);
      playWorldSound(sound, h.gain, h.pan);
    }
    if (!roam || !ref.current) return;
    const dt = Math.min(raw, 0.05);
    const v = BIRDS.has(kind) ? 0.35 : 0.9;
    s.turn += (Math.random() - 0.5) * dt * 3;
    s.turn *= 0.99;
    // Head for home once it has strayed
    if (Math.hypot(s.x - x, s.z - z) > roam) { const want = Math.atan2(x - s.x, z - s.z); s.yaw += Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw)) * dt * 1.5; } else s.yaw += s.turn * dt;
    s.x += Math.sin(s.yaw) * v * dt;
    s.z += Math.cos(s.yaw) * v * dt;
    ref.current.position.set(s.x, 0, s.z);
    ref.current.rotation.y = s.yaw;
  });
  return (
    <group ref={ref} position={[x, 0, z]} rotation={[0, yaw, 0]}>
      <Suspense fallback={null}><BeastBody kind={kind} habit={roam ? 'walk' : habit} seed={seed} scale={scale} /></Suspense>
    </group>
  );
}

export function StreetCow({ x, z, yaw = 0, coat }: { x: number; z: number; yaw?: number; coat?: string }) {
  return <Animal kind={coat === '#6f5642' ? 'cow' : 'cow2'} x={x} z={z} yaw={yaw} habit="graze" />;
}

export function StreetDog({ x, z, yaw = 0, coat }: { x: number; z: number; yaw?: number; coat?: string }) {
  return <Animal kind={coat === '#40352d' ? 'dog2' : 'dog'} x={x} z={z} yaw={yaw} roam={coat === '#40352d' ? 6 : 0} />;
}

/** Real animated Horse GLB with intelligent obstacle-avoiding wandering AI */
export function RealHorseGLB({
  x,
  z,
  yaw,
  buildings = []
}: {
  x: number;
  z: number;
  yaw: number;
  buildings?: BuildingFootprint[];
}) {
  const grp = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF('/assets/horse.glb');
  const cloned = useMemo(() => {
    const c = cloneSkinned(scene);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    return c;
  }, [scene]);
  const { actions, names } = useAnimations(animations, grp);
  const ai = useRef({ x, z, yaw, speed: 3.1, turnTimer: 0 });

  useEffect(() => {
    const clip = names[0];
    if (clip && actions[clip]) {
      actions[clip]!.timeScale = 0.78;
      actions[clip]!.play();
    }
  }, [actions, names]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = ai.current;
    // Look ahead for buildings, pagoda, or plaza bounds
    const probeX = s.x + Math.sin(s.yaw) * 3.8;
    const probeZ = s.z + Math.cos(s.yaw) * 3.8;
    let blocked =
      Math.hypot(probeX, probeZ) > 28 ||
      hitsMonument(probeX, probeZ, 1.2) ||
      (probeX > 4.5 && probeX < 19.5 && probeZ > -12.5 && probeZ < 0.5);

    if (!blocked) blocked = hitsBuilding(probeX, probeZ, buildings, 1.2);

    if (blocked) {
      s.yaw += 1.6 * dt * 2.2;
      s.turnTimer = 0.5;
    } else {
      if (s.turnTimer > 0) s.turnTimer -= dt;
      s.x += Math.sin(s.yaw) * s.speed * dt;
      s.z += Math.cos(s.yaw) * s.speed * dt;
    }

    if (grp.current) {
      grp.current.position.set(s.x, 0, s.z);
      grp.current.rotation.y = s.yaw;
    }
  });

  return (
    <group ref={grp} position={[x, 0, z]} rotation={[0, yaw, 0]}>
      <primitive object={cloned} scale={0.011} />
    </group>
  );
}
