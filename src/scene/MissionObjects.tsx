import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Collectible, GameMode } from '../types';

function SpinningCoin({ x, z }: { x: number; z: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!ref.current) return;
    ref.current.rotation.y = state.clock.elapsedTime * 2.8 + x;
    ref.current.position.y = 0.85 + Math.sin(state.clock.elapsedTime * 3.2 + z) * 0.16;
  });

  return (
    <mesh ref={ref} position={[x, 0.85, z]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.42, 0.42, 0.1, 16]} />
      <meshStandardMaterial color="#facc15" emissive="#eab308" emissiveIntensity={0.8} metalness={0.88} roughness={0.18} />
    </mesh>
  );
}

function RaceGate({ x, z, index }: { x: number; z: number; index: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (ref.current) {
      ref.current.rotation.y = state.clock.elapsedTime * 1.4;
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.08;
      ref.current.scale.setScalar(pulse);
    }
  });

  return (
    <group position={[x, 0, z]}>
      <mesh ref={ref} position={[0, 2.2, 0]}>
        <torusGeometry args={[2.6, 0.22, 10, 32]} />
        <meshBasicMaterial color={index === 0 ? '#22c55e' : '#facc15'} />
      </mesh>
      <mesh position={[0, 6.5, 0]}>
        <cylinderGeometry args={[0.08, 0.08, 13, 8]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.35} />
      </mesh>
    </group>
  );
}

export function MissionObjects({
  gameMode,
  coins,
  checkpoints,
  checkpointIdx
}: {
  gameMode: GameMode;
  coins: Collectible[];
  checkpoints: Collectible[];
  checkpointIdx: number;
}) {
  const activeCp = checkpoints[checkpointIdx];

  return (
    <group name="mission-objects">
      {/* Collect & Earn coins (visible in Collect & Earn and Free Ride) */}
      {(gameMode === 'Collect & Earn' || gameMode === 'Free Ride') &&
        coins.filter((c) => !c.taken).map((c) => <SpinningCoin key={c.id} x={c.x} z={c.z} />)}

      {/* Sequential Checkpoint Race Ring */}
      {gameMode === 'Checkpoint Race' && activeCp && (
        <RaceGate x={activeCp.x} z={activeCp.z} index={checkpointIdx} />
      )}

      {/* Battle Arena Fighting Ring */}
      {gameMode === 'Battle Arena' && (
        <group position={[0, 0.08, 4]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[18, 18.8, 48]} />
            <meshBasicMaterial color="#ef4444" side={THREE.DoubleSide} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[18, 48]} />
            <meshBasicMaterial color="#7f1d1d" transparent opacity={0.14} />
          </mesh>
        </group>
      )}
    </group>
  );
}
