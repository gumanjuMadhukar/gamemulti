import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { Agent, agents, ride } from '../utils/rideState';

export const JATRA_HUBS = [
  { id: 'basantapur', x: 6.5, z: 16.5, yaw: 0.28 },
  { id: 'taumadhi', x: 12069.5, z: 3666.5, yaw: -0.32 },
  { id: 'patan', x: 1776, z: 3424, yaw: -0.2 }
] as const;

const FLAG_COLORS = ['#dc2626', '#f59e0b', '#eab308', '#2563eb', '#16a34a', '#ec4899'];

function RathaChariot({ x, z, yaw }: { x: number; z: number; yaw: number }) {
  const spireRef = useRef<THREE.Group>(null);
  useEffect(() => {
    const obstacle: Agent = {
      kind: 'vehicle',
      x,
      z,
      fx: Math.sin(yaw),
      fz: Math.cos(yaw),
      v: 0,
      halfLen: 2.3,
      halfWidth: 1.55
    };
    agents.add(obstacle);
    return () => { agents.delete(obstacle); };
  }, [x, z, yaw]);

  // Subtle celebratory sway on the tall bamboo chariot spire
  useFrame(({ clock }) => {
    if (spireRef.current) {
      spireRef.current.rotation.z = Math.sin(clock.elapsedTime * 1.4 + x * 0.1) * 0.025;
      spireRef.current.rotation.x = Math.cos(clock.elapsedTime * 1.1 + z * 0.1) * 0.015;
    }
  });

  const wheels: [number, number][] = [[-1.35, -1.35], [1.35, -1.35], [-1.35, 1.35], [1.35, 1.35]];
  return (
    <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
      {/* Four giant carved wooden festival chariot wheels painted ceremonial crimson */}
      {wheels.map(([wx, wz], i) => (
        <group key={i} position={[wx, 0.95, wz]} rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.95, 0.95, 0.28, 16]} />
            <meshStandardMaterial color="#8f1d1b" roughness={0.78} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.56, 0.56, 0.31, 12]} />
            <meshStandardMaterial color="#d97706" roughness={0.55} metalness={0.3} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.2, 0.2, 0.36, 10]} />
            <meshStandardMaterial color="#3b2316" roughness={0.9} />
          </mesh>
        </group>
      ))}
      {/* Heavy dark timber chassis & axles */}
      <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.55, 0.55, 3.8]} />
        <meshStandardMaterial color="#422616" roughness={0.88} />
      </mesh>
      <mesh position={[0, 1.48, 0]} castShadow>
        <boxGeometry args={[2.8, 0.35, 4.1]} />
        <meshStandardMaterial color="#991b1b" roughness={0.7} />
      </mesh>
      {/* Brass corner trim */}
      {[[-1.32, -1.96], [1.32, -1.96], [-1.32, 1.96], [1.32, 1.96]].map(([px, pz], i) => (
        <mesh key={i} position={[px, 2.55, pz]} castShadow>
          <cylinderGeometry args={[0.09, 0.11, 2.0, 8]} />
          <meshStandardMaterial color="#3a2013" roughness={0.82} />
        </mesh>
      ))}
      {/* Inner draped shrine canopy */}
      <mesh position={[0, 2.5, 0]} castShadow>
        <boxGeometry args={[2.1, 1.85, 2.1]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.72} />
      </mesh>
      <mesh position={[0, 3.55, 0]} castShadow>
        <boxGeometry args={[2.9, 0.3, 2.9]} />
        <meshStandardMaterial color="#eab308" metalness={0.55} roughness={0.35} />
      </mesh>
      {/* Tiered pagoda cloth roof & tall pine-bough Jatra spire */}
      <group ref={spireRef} position={[0, 3.7, 0]}>
        <mesh position={[0, 0.7, 0]} castShadow>
          <coneGeometry args={[1.65, 1.4, 4]} />
          <meshStandardMaterial color="#991b1b" roughness={0.75} />
        </mesh>
        <mesh position={[0, 2.2, 0]} castShadow>
          <cylinderGeometry args={[0.38, 0.72, 2.2, 8]} />
          <meshStandardMaterial color="#166534" roughness={0.9} />
        </mesh>
        <mesh position={[0, 4.3, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.38, 2.4, 8]} />
          <meshStandardMaterial color="#15803d" roughness={0.9} />
        </mesh>
        <mesh position={[0, 5.75, 0]}>
          <coneGeometry args={[0.26, 0.8, 8]} />
          <meshStandardMaterial color="#f59e0b" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>
      {/* Pull ropes resting ahead of the chariot */}
      {[-0.7, 0.7].map((rx, i) => (
        <mesh key={i} position={[rx, 0.25, 4.4]} rotation={[Math.PI / 2 - 0.14, 0, 0]}>
          <cylinderGeometry args={[0.055, 0.055, 5.2, 6]} />
          <meshStandardMaterial color="#b08956" roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

/** Colorful overhead toran bunting garlands & glowing brass diyo oil lamps around a square. */
function FestivalGarlands({ x, z, night }: { x: number; z: number; night: number }) {
  const flagsRef = useRef<THREE.InstancedMesh>(null);
  const { poles, flagData, lamps } = useMemo(() => {
    const r = 13.5;
    const poleCoords: [number, number][] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      poleCoords.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const items: { px: number; py: number; pz: number; rot: number; col: THREE.Color }[] = [];
    const spans = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 3], [1, 4], [2, 5]];
    let idx = 0;
    for (const [ai, bi] of spans) {
      const [ax, az] = poleCoords[ai];
      const [bx, bz] = poleCoords[bi];
      const steps = 11;
      const rot = Math.atan2(bz - az, bx - ax);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const sag = Math.sin(t * Math.PI) * 1.15;
        items.push({
          px: ax + (bx - ax) * t,
          py: 5.55 - sag,
          pz: az + (bz - az) * t,
          rot,
          col: new THREE.Color(FLAG_COLORS[idx++ % FLAG_COLORS.length])
        });
      }
    }
    const diyo: [number, number][] = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      return [Math.cos(a) * 6.8, Math.sin(a) * 6.8];
    });
    return { poles: poleCoords, flagData: items, lamps: diyo };
  }, []);

  useEffect(() => {
    const mesh = flagsRef.current;
    if (!mesh) return;
    const d = new THREE.Object3D();
    flagData.forEach((f, i) => {
      d.position.set(f.px, f.py, f.pz);
      d.rotation.set(0, -f.rot, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      mesh.setColorAt(i, f.col);
    });
    mesh.count = flagData.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [flagData]);

  return (
    <group position={[x, 0, z]}>
      {poles.map(([px, pz], i) => (
        <mesh key={i} position={[px, 2.95, pz]} castShadow>
          <cylinderGeometry args={[0.06, 0.085, 5.9, 6]} />
          <meshStandardMaterial color="#6b4423" roughness={0.92} />
        </mesh>
      ))}
      <instancedMesh ref={flagsRef} args={[undefined, undefined, flagData.length]}>
        <boxGeometry args={[0.42, 0.56, 0.04]} />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
      {lamps.map(([lx, lz], i) => (
        <group key={i} position={[lx, 0, lz]}>
          <mesh position={[0, 0.14, 0]}>
            <cylinderGeometry args={[0.18, 0.11, 0.28, 8]} />
            <meshStandardMaterial color="#c99738" metalness={0.75} roughness={0.32} />
          </mesh>
          <mesh position={[0, 0.34, 0]}>
            <sphereGeometry args={[0.09, 6, 6]} />
            <meshStandardMaterial
              color="#fde68a"
              emissive="#f97316"
              emissiveIntensity={1.6 + night * 1.4}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Nepali Jatra festival event layer: towering wooden Ratha chariots, colorful overhead toran garlands,
 * glowing brass oil lamps, and live synthesized dhime drum + bhusya cymbal rhythms near active squares.
 */
export const JatraFestival = memo(function JatraFestival({ active, night = 0, valleyMap = true }: { active: boolean; night?: number; valleyMap?: boolean }) {
  const beatRef = useRef({ acc: 0, step: 0 });
  const hubs = valleyMap ? JATRA_HUBS : [JATRA_HUBS[0]];

  useFrame((_, rawDt) => {
    if (!active) return;
    const dt = Math.min(rawDt, 0.05);
    const b = beatRef.current;
    b.acc += dt;
    if (b.acc < 0.28) return;
    b.acc -= 0.28;
    let closest = Infinity;
    for (const h of hubs) closest = Math.min(closest, Math.hypot(ride.x - h.x, ride.z - h.z));
    if (closest < 140) {
      soundEngine.jatraDrum(b.step++, Math.max(0.08, 1 - closest / 140) * 0.65);
    }
  });

  if (!active) return null;
  return (
    <group name="jatra-festival">
      {hubs.map((h) => (
        <group key={h.id}>
          <RathaChariot x={h.x} z={h.z} yaw={h.yaw} />
          <FestivalGarlands x={h.x} z={h.z} night={night} />
        </group>
      ))}
    </group>
  );
});
