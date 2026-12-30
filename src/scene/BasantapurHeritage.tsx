import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody } from '@react-three/rapier';
import * as THREE from 'three';

function CarvedPagoda({
  x,
  z,
  tiers = 3,
  scale = 1,
  brickDiff,
  brickNorm
}: {
  x: number;
  z: number;
  tiers?: number;
  scale?: number;
  brickDiff: THREE.Texture;
  brickNorm: THREE.Texture;
}) {
  return (
    <RigidBody type="fixed" position={[x, 0, z]}>
      {/* Stepped terracotta plinth */}
      {[0, 1, 2, 3].map((step) => {
        const sz = (12 - step * 1.9) * scale;
        return (
          <mesh key={`pl-${step}`} position={[0, (0.38 + step * 0.72) * scale, 0]} castShadow receiveShadow>
            <boxGeometry args={[sz, 0.72 * scale, sz]} />
            <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#d49c88" roughness={0.9} />
          </mesh>
        );
      })}
      {/* Stone Guardian Lions flanking the front staircase */}
      {[-1.7 * scale, 1.7 * scale].map((lx, i) => (
        <group key={`lion-${i}`} position={[lx, 1.45 * scale, 4.6 * scale]}>
          <mesh position={[0, 0.4 * scale, 0]} castShadow>
            <boxGeometry args={[0.9 * scale, 0.8 * scale, 1.2 * scale]} />
            <meshStandardMaterial color="#8c8780" roughness={0.92} />
          </mesh>
          <mesh position={[0, 1.0 * scale, 0.25 * scale]} castShadow>
            <sphereGeometry args={[0.42 * scale, 10, 10]} />
            <meshStandardMaterial color="#9a958e" roughness={0.9} />
          </mesh>
        </group>
      ))}
      {/* Tiers with overhanging tiled roofs & wooden struts */}
      {Array.from({ length: tiers }, (_, tier) => {
        const s = (1 - tier * 0.17) * scale;
        const y = (3.1 + tier * 2.55) * scale;
        const roofW = 5.9 * s;
        return (
          <group key={`tier-${tier}`}>
            <mesh position={[0, y + 1.0 * scale, 0]} castShadow receiveShadow>
              <boxGeometry args={[4.6 * s, 2.0 * scale, 4.6 * s]} />
              <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#ad5240" roughness={0.85} />
            </mesh>
            {/* Dark carved timber cornice band */}
            <mesh position={[0, y + 2.0 * scale, 0]}>
              <boxGeometry args={[5.0 * s, 0.22 * scale, 5.0 * s]} />
              <meshStandardMaterial color="#3b2316" roughness={0.85} />
            </mesh>
            {/* Angled roof struts */}
            {[-1.6, 0, 1.6].map((off, si) => (
              <mesh key={`st-${si}`} position={[off * s, y + 1.8 * scale, 2.45 * s]} rotation={[0.6, 0, 0]}>
                <boxGeometry args={[0.14 * scale, 1.1 * scale, 0.14 * scale]} />
                <meshStandardMaterial color="#3a2013" roughness={0.85} />
              </mesh>
            ))}
            {/* Tiered Jhingati tile roof */}
            <mesh position={[0, y + 2.6 * scale, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
              <coneGeometry args={[roofW, 1.38 * scale, 4]} />
              <meshStandardMaterial color="#4e2b18" roughness={0.78} />
            </mesh>
          </group>
        );
      })}
      {/* Gleaming golden gajur spire */}
      <mesh position={[0, (3.1 + tiers * 2.55 + 1.15) * scale, 0]}>
        <coneGeometry args={[0.42 * scale, 2.1 * scale, 10]} />
        <meshStandardMaterial color="#f4c430" metalness={0.85} roughness={0.18} />
      </mesh>
      <mesh position={[0, (3.1 + tiers * 2.55 + 0.18) * scale, 0]}>
        <sphereGeometry args={[0.52 * scale, 10, 10]} />
        <meshStandardMaterial color="#f4c430" metalness={0.85} roughness={0.18} />
      </mesh>
    </RigidBody>
  );
}

function GaddiBaithak({ x, z }: { x: number; z: number }) {
  return (
    <RigidBody type="fixed" position={[x, 0, z]}>
      {/* Stone base plinth */}
      <mesh position={[0, 0.65, 0]} receiveShadow castShadow>
        <boxGeometry args={[8.5, 1.3, 28]} />
        <meshStandardMaterial color="#d4cfc7" roughness={0.88} />
      </mesh>
      {/* Main white neoclassical palace body */}
      <mesh position={[1.4, 6.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[5.8, 10.2, 26.5]} />
        <meshStandardMaterial color="#eae6df" roughness={0.78} />
      </mesh>
      {/* Neoclassical cornice & roof parapet */}
      <mesh position={[0.4, 11.6, 0]} castShadow>
        <boxGeometry args={[8.4, 0.9, 27.6]} />
        <meshStandardMaterial color="#f0ece6" roughness={0.76} />
      </mesh>
      {/* Tall fluted Corinthian-style columns along the plaza facade */}
      {Array.from({ length: 7 }, (_, i) => {
        const cz = -11.4 + i * 3.8;
        return (
          <group key={`col-${i}`} position={[-2.6, 1.3, cz]}>
            <mesh position={[0, 0.4, 0]}>
              <boxGeometry args={[1.15, 0.8, 1.15]} />
              <meshStandardMaterial color="#ddd8cf" roughness={0.8} />
            </mesh>
            <mesh position={[0, 5.1, 0]} castShadow>
              <cylinderGeometry args={[0.38, 0.46, 8.8, 14]} />
              <meshStandardMaterial color="#ece8e1" roughness={0.72} />
            </mesh>
            <mesh position={[0, 9.65, 0]}>
              <boxGeometry args={[1.1, 0.45, 1.1]} />
              <meshStandardMaterial color="#ded9d0" roughness={0.78} />
            </mesh>
          </group>
        );
      })}
      {/* Dark tall palace windows behind colonnade */}
      {Array.from({ length: 6 }, (_, i) => {
        const wz = -9.5 + i * 3.8;
        return (
          <mesh key={`gw-${i}`} position={[-1.55, 6.0, wz]}>
            <boxGeometry args={[0.12, 5.2, 1.6]} />
            <meshStandardMaterial color="#1f2937" roughness={0.22} metalness={0.6} />
          </mesh>
        );
      })}
      {/* Black iron perimeter fence along the plaza edge */}
      <mesh position={[-3.95, 1.0, 0]}>
        <boxGeometry args={[0.08, 0.9, 27]} />
        <meshStandardMaterial color="#18181b" metalness={0.8} roughness={0.3} />
      </mesh>
    </RigidBody>
  );
}

function PrayerFlagStrings() {
  const colors = ['#2563eb', '#f8fafc', '#dc2626', '#16a34a', '#eab308'];
  const flags = useMemo(() => {
    const out: { x: number; y: number; z: number; col: string; rot: number }[] = [];
    const lines: [[number, number, number], [number, number, number]][] = [
      [[-24, 9.5, 18], [26, 10.5, -18]],
      [[-24, 8.5, 18], [-38, 8.0, -22]],
      [[-38, 7.2, -22], [12, 7.2, -1]]
    ];
    lines.forEach(([a, b], li) => {
      const count = 18;
      for (let i = 1; i < count; i++) {
        const t = i / count;
        out.push({
          x: THREE.MathUtils.lerp(a[0], b[0], t),
          y: THREE.MathUtils.lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * 1.4,
          z: THREE.MathUtils.lerp(a[2], b[2], t),
          col: colors[(i + li) % colors.length],
          rot: Math.atan2(b[0] - a[0], b[2] - a[2])
        });
      }
    });
    return out;
  }, []);

  return (
    <group name="prayer-flags">
      {flags.map((f, i) => (
        <mesh key={i} position={[f.x, f.y, f.z]} rotation={[0, f.rot + Math.PI / 2, 0.12]}>
          <planeGeometry args={[0.42, 0.34]} />
          <meshBasicMaterial color={f.col} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

function DharaharaTower({ x, z }: { x: number; z: number }) {
  return (
    <RigidBody type="fixed" position={[x, 0, z]}>
      <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[4.8, 5.4, 3, 18]} />
        <meshStandardMaterial color="#e5e0d8" roughness={0.85} />
      </mesh>
      <mesh position={[0, 21, 0]} castShadow>
        <cylinderGeometry args={[2.1, 3.8, 36, 20]} />
        <meshStandardMaterial color="#f5f1ea" roughness={0.76} />
      </mesh>
      <mesh position={[0, 32, 0]}>
        <cylinderGeometry args={[3.4, 3.4, 0.9, 20]} />
        <meshStandardMaterial color="#e5e0d8" roughness={0.75} />
      </mesh>
      <mesh position={[0, 41.2, 0]}>
        <coneGeometry args={[0.9, 5.2, 12]} />
        <meshStandardMaterial color="#f4c430" metalness={0.85} roughness={0.2} />
      </mesh>
    </RigidBody>
  );
}

function GreatBell({ x, z }: { x: number; z: number }) {
  const bellRef = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (bellRef.current) {
      bellRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 1.1) * 0.035;
    }
  });
  return (
    <RigidBody type="fixed" position={[x, 0, z]}>
      {/* Stone base platform */}
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.8, 0.7, 3.2]} />
        <meshStandardMaterial color="#a69f96" roughness={0.92} />
      </mesh>
      {/* Twin timber pillars */}
      {[-1.55, 1.55].map((px, i) => (
        <mesh key={i} position={[px, 2.85, 0]} castShadow>
          <boxGeometry args={[0.38, 4.4, 0.38]} />
          <meshStandardMaterial color="#3f2518" roughness={0.85} />
        </mesh>
      ))}
      {/* Crossbeam */}
      <mesh position={[0, 4.65, 0]} castShadow>
        <boxGeometry args={[3.9, 0.35, 0.48]} />
        <meshStandardMaterial color="#3a2013" roughness={0.85} />
      </mesh>
      {/* Tiled overhanging roof */}
      <mesh position={[0, 5.55, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[3.6, 1.35, 4]} />
        <meshStandardMaterial color="#4e2b18" roughness={0.78} />
      </mesh>
      {/* 3 Golden Pinnacles */}
      {[-0.9, 0, 0.9].map((fx, i) => (
        <mesh key={i} position={[fx, 6.45, 0]}>
          <coneGeometry args={[0.14, 0.72, 8]} />
          <meshStandardMaterial color="#f4c430" metalness={0.88} roughness={0.18} />
        </mesh>
      ))}
      {/* Suspended Bronze Taleju Bell */}
      <group ref={bellRef} position={[0, 4.5, 0]}>
        <mesh position={[0, -0.55, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 1.1, 8]} />
          <meshStandardMaterial color="#27272a" metalness={0.85} roughness={0.3} />
        </mesh>
        <mesh position={[0, -1.65, 0]} castShadow>
          <cylinderGeometry args={[0.52, 1.05, 1.55, 18]} />
          <meshStandardMaterial color="#6e5738" metalness={0.82} roughness={0.32} />
        </mesh>
        <mesh position={[0, -2.42, 0]}>
          <torusGeometry args={[1.05, 0.08, 10, 20]} />
          <meshStandardMaterial color="#5c472d" metalness={0.8} roughness={0.35} />
        </mesh>
      </group>
    </RigidBody>
  );
}

function StonePillar({ x, z }: { x: number; z: number }) {
  return (
    <RigidBody type="fixed" position={[x, 0, z]}>
      {/* Stepped octagonal plinth */}
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.8, 2.2, 0.9, 8]} />
        <meshStandardMaterial color="#9c958b" roughness={0.9} />
      </mesh>
      {/* Tall carved stone shaft (Pratap Malla style) */}
      <mesh position={[0, 5.2, 0]} castShadow>
        <cylinderGeometry args={[0.42, 0.56, 8.8, 8]} />
        <meshStandardMaterial color="#8c867c" roughness={0.88} />
      </mesh>
      {/* Lotus capital */}
      <mesh position={[0, 9.75, 0]} castShadow>
        <cylinderGeometry args={[1.15, 0.48, 0.8, 12]} />
        <meshStandardMaterial color="#7d776e" roughness={0.86} />
      </mesh>
      {/* Royal kneeling statue silhouette */}
      <mesh position={[0, 10.65, 0]} castShadow>
        <capsuleGeometry args={[0.28, 0.55, 6, 10]} />
        <meshStandardMaterial color="#524e48" metalness={0.4} roughness={0.6} />
      </mesh>
      <mesh position={[0, 11.45, 0]}>
        <sphereGeometry args={[0.22, 10, 10]} />
        <meshStandardMaterial color="#d4af37" metalness={0.75} roughness={0.28} />
      </mesh>
    </RigidBody>
  );
}

function PlazaPigeons({ cx, cz }: { cx: number; cz: number }) {
  const flock = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        x: cx + Math.cos(i * 1.3) * (1.8 + (i % 5) * 1.15),
        z: cz + Math.sin(i * 1.3) * (1.8 + (i % 5) * 1.15),
        phase: i * 0.7,
        yaw: i * 0.9,
        fly: i % 5 === 0
      })),
    [cx, cz]
  );
  const refs = useRef<(THREE.Group | null)[]>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    flock.forEach((p, i) => {
      const m = refs.current[i];
      if (!m) return;
      if (p.fly) {
        const ang = t * 0.65 + p.phase;
        m.position.set(cx + Math.cos(ang) * 7.5, 4.2 + Math.sin(t * 2.2 + p.phase) * 0.8, cz + Math.sin(ang) * 7.5);
        m.rotation.y = -ang;
      } else {
        m.position.set(p.x, 0.14 + Math.abs(Math.sin(t * 3.8 + p.phase)) * 0.06, p.z);
        m.rotation.x = Math.sin(t * 4.2 + p.phase) > 0.7 ? 0.35 : 0;
      }
    });
  });

  return (
    <group name="plaza-pigeons">
      {flock.map((p, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }} position={[p.x, 0.14, p.z]} rotation={[0, p.yaw, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.12, 6, 6]} />
            <meshStandardMaterial color={i % 3 === 0 ? '#64748b' : '#475569'} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.08, 0.09]}>
            <sphereGeometry args={[0.065, 6, 6]} />
            <meshStandardMaterial color="#334155" roughness={0.85} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function BasantapurHeritage({
  brickDiff,
  brickNorm
}: {
  brickDiff: THREE.Texture;
  brickNorm: THREE.Texture;
}) {
  return (
    <group name="basantapur-heritage">
      {/* Kumari Ghar / 5-Tier Stepped Pagoda */}
      <CarvedPagoda x={-24} z={18} tiers={5} scale={1.08} brickDiff={brickDiff} brickNorm={brickNorm} />
      {/* Kasthamandap Pavilion */}
      <CarvedPagoda x={-38} z={-22} tiers={3} scale={1.18} brickDiff={brickDiff} brickNorm={brickNorm} />
      {/* Gaddi Baithak / Hanuman Dhoka white neoclassical colonnade */}
      <GaddiBaithak x={28} z={-18} />
      {/* Iconic Taleju Great Bell */}
      <GreatBell x={19} z={6} />
      {/* Pratap Malla Stone Pillar */}
      <StonePillar x={-12} z={4} />
      {/* Animated Flock of Durbar Square Pigeons */}
      <PlazaPigeons cx={-12} cz={4} />
      {/* Dharahara Tower in the Kathmandu skyline */}
      <DharaharaTower x={145} z={85} />
      {/* Prayer Flag Strings across Durbar Square */}
      <PrayerFlagStrings />
    </group>
  );
}
