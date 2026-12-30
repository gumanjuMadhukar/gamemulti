export function Dustbin({ x, z, color = '#15803d' }: { x: number; z: number; color?: string }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[0.3, 0.34, 0.16, 10]} />
        <meshStandardMaterial color="#3f3f46" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.56, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.24, 0.84, 12]} />
        <meshStandardMaterial color={color} roughness={0.62} metalness={0.25} />
      </mesh>
      <mesh position={[0, 1.0, 0]} castShadow>
        <cylinderGeometry args={[0.31, 0.29, 0.12, 12]} />
        <meshStandardMaterial color="#18181b" roughness={0.55} />
      </mesh>
    </group>
  );
}

export function StreetBush({ x, z, scale = 1 }: { x: number; z: number; scale?: number }) {
  return (
    <group position={[x, 0, z]} scale={scale}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <dodecahedronGeometry args={[0.55, 1]} />
        <meshStandardMaterial color="#365314" roughness={0.94} />
      </mesh>
      <mesh position={[0.38, 0.32, 0.22]} castShadow>
        <dodecahedronGeometry args={[0.4, 1]} />
        <meshStandardMaterial color="#3f6212" roughness={0.94} />
      </mesh>
      <mesh position={[-0.35, 0.28, -0.2]} castShadow>
        <dodecahedronGeometry args={[0.38, 1]} />
        <meshStandardMaterial color="#4d7c0f" roughness={0.94} />
      </mesh>
    </group>
  );
}

export function IronRailing({ x, z, len = 6, rotY = 0 }: { x: number; z: number; len?: number; rotY?: number }) {
  const posts = Math.max(2, Math.floor(len / 1.5) + 1);
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0.9, 0]} castShadow>
        <boxGeometry args={[len, 0.06, 0.06]} />
        <meshStandardMaterial color="#27272a" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.48, 0]}>
        <boxGeometry args={[len, 0.05, 0.05]} />
        <meshStandardMaterial color="#27272a" metalness={0.8} roughness={0.35} />
      </mesh>
      {Array.from({ length: posts }, (_, i) => (
        <mesh key={i} position={[-len / 2 + (i * len) / (posts - 1), 0.46, 0]} castShadow>
          <boxGeometry args={[0.06, 0.92, 0.06]} />
          <meshStandardMaterial color="#18181b" metalness={0.82} roughness={0.32} />
        </mesh>
      ))}
    </group>
  );
}

export function GarbageCluster({ x, z, seed }: { x: number; z: number; seed: number }) {
  const colors = ['#cbd5e1', '#fef08a', '#60a5fa', '#78716c', '#fca5a5', '#3f3f46'];
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.19, 0]} scale={[1, 0.78, 0.92]} castShadow>
        <dodecahedronGeometry args={[0.26, 0]} />
        <meshStandardMaterial color={seed % 2 === 0 ? '#1e293b' : '#334155'} roughness={0.6} />
      </mesh>
      <mesh position={[0.32, 0.13, 0.18]} rotation={[0, seed * 0.7, 0]} castShadow>
        <boxGeometry args={[0.34, 0.24, 0.28]} />
        <meshStandardMaterial color="#9a7b56" roughness={0.95} />
      </mesh>
      {[0, 1, 2, 3, 4].map((k) => {
        const ang = seed * 1.9 + k * 1.3;
        const r = 0.28 + (k % 3) * 0.24;
        return (
          <mesh
            key={k}
            position={[Math.cos(ang) * r, 0.04, Math.sin(ang) * r]}
            rotation={[-Math.PI / 2, 0, ang]}
          >
            <planeGeometry args={[0.18 + (k % 2) * 0.08, 0.14]} />
            <meshStandardMaterial color={colors[(seed + k) % colors.length]} roughness={0.85} side={2} />
          </mesh>
        );
      })}
    </group>
  );
}

export function BrickStack({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.3, 0.64, 0.9]} />
        <meshStandardMaterial color="#9c422c" roughness={0.95} />
      </mesh>
      <mesh position={[0.12, 0.78, -0.06]} rotation={[0, 0.12, 0]} castShadow>
        <boxGeometry args={[0.92, 0.28, 0.68]} />
        <meshStandardMaterial color="#a84b32" roughness={0.95} />
      </mesh>
    </group>
  );
}

export function StoneBollard({ x, z }: { x: number; z: number }) {
  return (
    <mesh position={[x, 0.42, z]} castShadow>
      <cylinderGeometry args={[0.14, 0.18, 0.84, 8]} />
      <meshStandardMaterial color="#8c877f" roughness={0.92} />
    </mesh>
  );
}

export function TrafficCone({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[0.38, 0.08, 0.38]} />
        <meshStandardMaterial color="#18181b" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.34, 0]} castShadow>
        <coneGeometry args={[0.14, 0.56, 8]} />
        <meshStandardMaterial color="#ea580c" roughness={0.5} />
      </mesh>
    </group>
  );
}

/** Iconic Kathmandu concrete electric pole with crossarm & insulators */
export function ElectricPole({ x, z, rotY = 0 }: { x: number; z: number; rotY?: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <mesh position={[0, 4.0, 0]} castShadow>
        <boxGeometry args={[0.24, 8.0, 0.22]} />
        <meshStandardMaterial color="#9ca3af" roughness={0.92} />
      </mesh>
      <mesh position={[0, 7.2, 0]}>
        <boxGeometry args={[1.6, 0.12, 0.12]} />
        <meshStandardMaterial color="#374151" metalness={0.75} roughness={0.4} />
      </mesh>
      {[-0.68, 0, 0.68].map((ix, i) => (
        <mesh key={i} position={[ix, 7.36, 0]}>
          <cylinderGeometry args={[0.05, 0.07, 0.18, 6]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}
