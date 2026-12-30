import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SOCIAL_SPOTS } from '../data/kathmandu';

function AnimatedLocal({
  x,
  y = 0,
  z,
  yaw,
  modelUrl,
  waveActive
}: {
  x: number;
  y?: number;
  z: number;
  yaw: number;
  modelUrl: string;
  waveActive?: boolean;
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

  useEffect(() => {
    const idleClip = names.find((n) => /idle/i.test(n)) || names[0];
    if (idleClip && actions[idleClip]) {
      actions[idleClip]!.reset().fadeIn(0.2).play();
    }
  }, [actions, names]);

  useFrame((state) => {
    if (!grp.current) return;
    const t = state.clock.elapsedTime;
    // Gentle nodding / conversational sway, stronger bow on handshake
    grp.current.rotation.x = waveActive ? 0.14 : Math.sin(t * 1.4 + x) * 0.025;
    grp.current.rotation.y = yaw + (waveActive ? 0 : Math.sin(t * 0.6 + z) * 0.08);
  });

  return (
    <group ref={grp} position={[x, y, z]} rotation={[0, yaw, 0]}>
      <primitive object={cloned} scale={0.95} />
    </group>
  );
}

function SteamPuffs({ x, y, z }: { x: number; y: number; z: number }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const phase = ((t * 0.55 + i * 0.33) % 1);
      m.position.set(x + Math.sin(t + i) * 0.08, y + phase * 1.2, z);
      m.scale.setScalar(0.12 + phase * 0.28);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.42;
    });
  });

  return (
    <group>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }}>
          <sphereGeometry args={[0.4, 8, 8]} />
          <meshBasicMaterial color="#f5f5f4" transparent opacity={0.35} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function TeaTable({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {/* Round wooden table */}
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.85, 0.85, 0.08, 16]} />
        <meshStandardMaterial color="#5c3820" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.16, 0.72, 8]} />
        <meshStandardMaterial color="#3b2316" roughness={0.85} />
      </mesh>
      {/* Steaming Chiya cups & Momo plate */}
      <mesh position={[-0.28, 0.82, 0.12]} castShadow>
        <cylinderGeometry args={[0.055, 0.045, 0.12, 8]} />
        <meshStandardMaterial color="#e7e5e4" roughness={0.3} />
      </mesh>
      <mesh position={[0.26, 0.82, -0.15]} castShadow>
        <cylinderGeometry args={[0.055, 0.045, 0.12, 8]} />
        <meshStandardMaterial color="#d97706" roughness={0.35} />
      </mesh>
      <mesh position={[0.05, 0.79, 0.25]} castShadow>
        <cylinderGeometry args={[0.2, 0.16, 0.04, 12]} />
        <meshStandardMaterial color="#d4d4d8" metalness={0.8} roughness={0.2} />
      </mesh>
      {/* Wooden stools around table */}
      {[[-0.95, 0], [0.95, 0], [0, -0.95]].map(([sx, sz], i) => (
        <mesh key={i} position={[sx, 0.26, sz]} castShadow receiveShadow>
          <cylinderGeometry args={[0.26, 0.24, 0.52, 10]} />
          <meshStandardMaterial color="#4e2e1a" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

export function CourtyardSocial({ shakingHands }: { shakingHands: boolean }) {
  const stall = SOCIAL_SPOTS.teaStall;
  return (
    <group name="courtyard-social">
      {/* Basantapur Chiya & Momo Stall */}
      <group position={[stall.x, 0, stall.z]}>
        {/* Wooden counter */}
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.4, 1.04, 1.4]} />
          <meshStandardMaterial color="#6b3f23" roughness={0.85} />
        </mesh>
        {/* Steel counter top */}
        <mesh position={[0, 1.06, 0]} receiveShadow>
          <boxGeometry args={[4.5, 0.06, 1.48]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.75} roughness={0.28} />
        </mesh>
        {/* Striped terracotta & cream canopy */}
        <mesh position={[0, 2.85, 0.15]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[4.8, 0.16, 2.4]} />
          <meshStandardMaterial color="#9f2b1f" roughness={0.78} />
        </mesh>
        {[[-2.1, 0.65], [2.1, 0.65], [-2.1, -0.65], [2.1, -0.65]].map(([px, pz], i) => (
          <mesh key={i} position={[px, 1.42, pz]} castShadow>
            <cylinderGeometry args={[0.055, 0.055, 2.85, 6]} />
            <meshStandardMaterial color="#3b2316" />
          </mesh>
        ))}
        {/* Aluminum Momo Steamer */}
        <mesh position={[-1.0, 1.32, 0.05]} castShadow>
          <cylinderGeometry args={[0.32, 0.32, 0.48, 16]} />
          <meshStandardMaterial color="#d4d4d8" metalness={0.85} roughness={0.22} />
        </mesh>
        {/* Brass Chiya Kettle */}
        <mesh position={[0.9, 1.24, 0.1]} castShadow>
          <cylinderGeometry args={[0.18, 0.24, 0.34, 12]} />
          <meshStandardMaterial color="#c89d3c" metalness={0.82} roughness={0.24} />
        </mesh>
        <SteamPuffs x={-1.0} y={1.58} z={0.05} />
        <SteamPuffs x={0.9} y={1.42} z={0.1} />
        <pointLight position={[0, 2.5, 0.2]} color="#ffcc80" intensity={5} distance={9} decay={2} />
      </group>

      {/* Shopkeeper Didi behind counter */}
      <AnimatedLocal x={SOCIAL_SPOTS.shopkeeper.x} z={SOCIAL_SPOTS.shopkeeper.z} yaw={0} modelUrl="/assets/michelle.glb" />

      {/* Courtyard Tea Tables */}
      <TeaTable x={SOCIAL_SPOTS.table1.x} z={SOCIAL_SPOTS.table1.z} />
      <TeaTable x={SOCIAL_SPOTS.table2.x} z={SOCIAL_SPOTS.table2.z} />

      {/* Locals hanging out, talking, and ready to greet/shake hands */}
      <AnimatedLocal
        x={SOCIAL_SPOTS.localFriend.x}
        z={SOCIAL_SPOTS.localFriend.z}
        yaw={-0.7}
        modelUrl="/assets/michelle.glb"
        waveActive={shakingHands}
      />
      <AnimatedLocal
        x={SOCIAL_SPOTS.localGuest.x}
        z={SOCIAL_SPOTS.localGuest.z}
        yaw={-1.9}
        modelUrl="/assets/michelle.glb"
        waveActive={shakingHands}
      />
      {/* Home Host Aama waiting inside the Newari home */}
      <AnimatedLocal
        x={SOCIAL_SPOTS.hostInside.x}
        z={SOCIAL_SPOTS.hostInside.z}
        yaw={0.4}
        modelUrl="/assets/michelle.glb"
        waveActive={shakingHands}
      />

      {/* Warm Hanging String Lanterns across the Courtyard */}
      {Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        const lx = THREE.MathUtils.lerp(-6.2, 8.2, t);
        const lz = THREE.MathUtils.lerp(-3.5, -1.2, t);
        const ly = 3.55 - Math.sin(t * Math.PI) * 0.48;
        return (
          <mesh key={`lant-${i}`} position={[lx, ly, lz]}>
            <sphereGeometry args={[0.11, 8, 8]} />
            <meshBasicMaterial color="#ffe29a" />
          </mesh>
        );
      })}
    </group>
  );
}
