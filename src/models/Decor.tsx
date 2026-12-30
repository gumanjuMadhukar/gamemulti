import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/** Authentic double-pennant crimson Flag of Nepal waving in the wind */
export function NepalFlag({ x, z, height = 6.5 }: { x: number; z: number; height?: number }) {
  const flagRef = useRef<THREE.Mesh>(null);
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(1.25, 0.38);
    s.lineTo(0.45, 0.62);
    s.lineTo(1.15, 1.05);
    s.lineTo(0, 1.55);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  }, []);

  useFrame((state) => {
    if (flagRef.current) {
      flagRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 2.4 + x) * 0.18;
    }
  });

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, height / 2, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.06, height, 8]} />
        <meshStandardMaterial color="#a1a1aa" metalness={0.85} roughness={0.25} />
      </mesh>
      <mesh ref={flagRef} geometry={geo} position={[0.04, height - 1.65, 0]}>
        <meshStandardMaterial color="#dc143c" side={THREE.DoubleSide} roughness={0.65} />
      </mesh>
    </group>
  );
}

/** Hanging Kathmandu Bazaar Banner */
export function StreetBanner({
  x,
  z,
  rotY = 0,
  color = '#b91c1c'
}: {
  x: number;
  z: number;
  rotY?: number;
  color?: string;
}) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <mesh position={[-1.4, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 4.4, 6]} />
        <meshStandardMaterial color="#3b2316" />
      </mesh>
      <mesh position={[1.4, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 4.4, 6]} />
        <meshStandardMaterial color="#3b2316" />
      </mesh>
      <mesh position={[0, 3.85, 0]}>
        <boxGeometry args={[2.8, 0.72, 0.05]} />
        <meshStandardMaterial color={color} roughness={0.75} />
      </mesh>
      <mesh position={[0, 3.85, 0.03]}>
        <boxGeometry args={[2.45, 0.44, 0.02]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.6} />
      </mesh>
    </group>
  );
}

/** Ornate Kathmandu Heritage Street Lamp */
export function HeritageLamp({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.35, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.24, 0.7, 8]} />
        <meshStandardMaterial color="#18181b" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position={[0, 2.6, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.1, 4.6, 8]} />
        <meshStandardMaterial color="#27272a" metalness={0.85} roughness={0.3} />
      </mesh>
      <mesh position={[0, 5.05, 0]}>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshStandardMaterial color="#fff3c4" emissive="#ffb84d" emissiveIntensity={1.6} />
      </mesh>
      <mesh position={[0, 5.32, 0]}>
        <coneGeometry args={[0.32, 0.22, 6]} />
        <meshStandardMaterial color="#18181b" metalness={0.85} roughness={0.3} />
      </mesh>
    </group>
  );
}

/** Wind-drifting paper scraps across cobblestones */
export function BlowingPapers() {
  const papers = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        x: Math.cos(i * 1.4) * (6 + (i % 4) * 5),
        z: Math.sin(i * 1.4) * (6 + (i % 4) * 5),
        phase: i * 0.9,
        col: i % 2 === 0 ? '#f5f0e6' : '#fef08a'
      })),
    []
  );
  const refs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    papers.forEach((p, i) => {
      const m = refs.current[i];
      if (!m) return;
      m.position.set(p.x + Math.sin(t * 0.45 + p.phase) * 1.4, 0.04 + Math.max(0, Math.sin(t * 1.6 + p.phase)) * 0.08, p.z + Math.cos(t * 0.4 + p.phase) * 0.8);
      m.rotation.set(-Math.PI / 2 + Math.sin(t + p.phase) * 0.15, 0, t * 0.5 + p.phase);
    });
  });

  return (
    <group name="blowing-papers">
      {papers.map((p, i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }} position={[p.x, 0.04, p.z]}>
          <planeGeometry args={[0.24, 0.18]} />
          <meshStandardMaterial color={p.col} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}
