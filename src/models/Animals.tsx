import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BuildingFootprint } from '../types';

/** Sculpted Kathmandu street cow with gentle head-nod idle animation */
export function StreetCow({ x, z, yaw = 0, coat = '#ddd5c7' }: { x: number; z: number; yaw?: number; coat?: string }) {
  const headRef = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (headRef.current) {
      headRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.9 + x) * 0.08 + 0.1;
    }
  });

  return (
    <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
      {/* Rounded torso */}
      <mesh position={[0, 0.96, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <capsuleGeometry args={[0.38, 0.95, 8, 14]} />
        <meshStandardMaterial color={coat} roughness={0.92} />
      </mesh>
      {/* Shoulder hump */}
      <mesh position={[0, 1.32, 0.36]} scale={[0.7, 0.6, 0.85]} castShadow>
        <sphereGeometry args={[0.28, 10, 10]} />
        <meshStandardMaterial color={coat} roughness={0.92} />
      </mesh>
      {/* Head & horns */}
      <group ref={headRef} position={[0, 1.18, 0.86]}>
        <mesh position={[0, 0, 0.18]} rotation={[0.45, 0, 0]} castShadow>
          <capsuleGeometry args={[0.17, 0.28, 6, 10]} />
          <meshStandardMaterial color={coat} roughness={0.9} />
        </mesh>
        <mesh position={[0, -0.1, 0.38]}>
          <sphereGeometry args={[0.12, 8, 8]} />
          <meshStandardMaterial color="#8d7a6e" roughness={0.85} />
        </mesh>
        {[-0.14, 0.14].map((hx, i) => (
          <mesh key={i} position={[hx, 0.18, 0.08]} rotation={[0.2, 0, i === 0 ? 0.5 : -0.5]}>
            <coneGeometry args={[0.035, 0.2, 6]} />
            <meshStandardMaterial color="#d4cfc4" roughness={0.6} />
          </mesh>
        ))}
      </group>
      {/* 4 Legs */}
      {[[-0.24, 0.5], [0.24, 0.5], [-0.24, -0.52], [0.24, -0.52]].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.36, lz]} castShadow>
          <cylinderGeometry args={[0.075, 0.06, 0.72, 8]} />
          <meshStandardMaterial color="#cfc5b4" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/** Friendly Kathmandu stray dog with wagging tail */
export function StreetDog({ x, z, yaw = 0, coat = '#9c6b43' }: { x: number; z: number; yaw?: number; coat?: string }) {
  const tailRef = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (tailRef.current) {
      tailRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 7 + x) * 0.45;
    }
  });

  return (
    <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
      <mesh position={[0, 0.38, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.14, 0.42, 6, 10]} />
        <meshStandardMaterial color={coat} roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.54, 0.34]} castShadow>
        <sphereGeometry args={[0.13, 10, 10]} />
        <meshStandardMaterial color={coat} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.51, 0.47]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.045, 0.065, 0.14, 8]} />
        <meshStandardMaterial color="#271c15" roughness={0.8} />
      </mesh>
      <mesh ref={tailRef} position={[0, 0.5, -0.34]} rotation={[-0.65, 0, 0]}>
        <cylinderGeometry args={[0.025, 0.04, 0.28, 6]} />
        <meshStandardMaterial color={coat} roughness={0.9} />
      </mesh>
      {[[-0.09, 0.18], [0.09, 0.18], [-0.09, -0.18], [0.09, -0.18]].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.16, lz]} castShadow>
          <cylinderGeometry args={[0.035, 0.03, 0.32, 6]} />
          <meshStandardMaterial color={coat} roughness={0.92} />
        </mesh>
      ))}
    </group>
  );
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
      Math.hypot(probeX - -24, probeZ - 18) < 9.5 ||
      (probeX > 4.5 && probeX < 19.5 && probeZ > -12.5 && probeZ < 0.5);

    if (!blocked) {
      for (const b of buildings) {
        if (Math.hypot(probeX - b.cx, probeZ - b.cz) < 6.5) {
          blocked = true;
          break;
        }
      }
    }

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
