import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

export function BikeWheel() {
  return (
    <group>
      <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
        <torusGeometry args={[0.32, 0.085, 14, 28]} />
        <meshStandardMaterial color="#18181b" roughness={0.88} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.24, 0.24, 0.08, 16]} />
        <meshStandardMaterial color="#d4d4d8" metalness={0.88} roughness={0.2} />
      </mesh>
      {[0, Math.PI / 3, (2 * Math.PI) / 3].map((ang, i) => (
        <mesh key={i} rotation={[ang, 0, 0]}>
          <boxGeometry args={[0.02, 0.56, 0.02]} />
          <meshStandardMaterial color="#e4e4e7" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
    </group>
  );
}

export function BulletMotorcycle({
  frontWheelRef,
  rearWheelRef
}: {
  frontWheelRef?: React.RefObject<THREE.Group>;
  rearWheelRef?: React.RefObject<THREE.Group>;
}) {
  return (
    <group position={[0, -0.32, 0]}>
      <group ref={rearWheelRef} position={[0, 0, 0.76]}>
        <BikeWheel />
      </group>
      <group ref={frontWheelRef} position={[0, 0, -0.82]}>
        <BikeWheel />
      </group>
      <mesh position={[0, 0.25, -0.02]} castShadow>
        <boxGeometry args={[0.26, 0.34, 1.25]} />
        <meshStandardMaterial color="#1f2937" metalness={0.68} roughness={0.35} />
      </mesh>
      {[-0.12, 0.12].map((fx, i) => (
        <mesh key={`fork-${i}`} position={[fx, 0.42, -0.72]} rotation={[0.28, 0, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.88, 8]} />
          <meshStandardMaterial color="#d4d4d8" metalness={0.92} roughness={0.18} />
        </mesh>
      ))}
      <mesh position={[0, 0.56, -0.22]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.19, 0.36, 8, 16]} />
        <meshStandardMaterial color="#14532d" metalness={0.78} roughness={0.18} />
      </mesh>
      <mesh position={[0, 0.52, 0.38]} castShadow>
        <boxGeometry args={[0.38, 0.14, 0.72]} />
        <meshStandardMaterial color="#2b1e16" roughness={0.88} />
      </mesh>
      {[-0.2, 0.2].map((sx, i) => (
        <mesh key={`panel-${i}`} position={[sx, 0.34, 0.18]} castShadow>
          <boxGeometry args={[0.14, 0.24, 0.36]} />
          <meshStandardMaterial color="#14532d" metalness={0.72} roughness={0.25} />
        </mesh>
      ))}
      {[-0.18, 0.18].map((sx, i) => (
        <mesh key={`shock-${i}`} position={[sx, 0.24, 0.62]} rotation={[0.32, 0, 0]}>
          <cylinderGeometry args={[0.032, 0.032, 0.44, 8]} />
          <meshStandardMaterial color="#e4e4e7" metalness={0.92} roughness={0.18} />
        </mesh>
      ))}
      <mesh position={[0, 0.44, 0.86]} rotation={[0.55, 0, 0]}>
        <boxGeometry args={[0.24, 0.22, 0.08]} />
        <meshStandardMaterial color="#14532d" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.36, 0.94]}>
        <boxGeometry args={[0.22, 0.12, 0.03]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.5} />
      </mesh>
      <mesh position={[0.22, 0.12, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.052, 0.072, 1.28, 12]} />
        <meshStandardMaterial color="#e4e4e7" metalness={0.95} roughness={0.12} />
      </mesh>
      <mesh position={[0, 0.84, -0.58]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.024, 0.024, 0.86, 8]} />
        <meshStandardMaterial color="#d4d4d8" metalness={0.9} roughness={0.18} />
      </mesh>
      <mesh position={[0, 0.66, -0.84]}>
        <sphereGeometry args={[0.12, 14, 14]} />
        <meshBasicMaterial color="#fff3c4" />
      </mesh>
      <mesh position={[0, 0.48, 0.88]}>
        <boxGeometry args={[0.18, 0.09, 0.05]} />
        <meshBasicMaterial color="#ef4444" />
      </mesh>
    </group>
  );
}

/** Iconic Kathmandu Black & White Taxi with yellow roof sign */
export function KathmanduTaxi() {
  return (
    <group>
      {/* Lower black body */}
      <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.68, 0.56, 3.6]} />
        <meshStandardMaterial color="#18181b" roughness={0.35} metalness={0.35} />
      </mesh>
      {/* Upper white roof & pillars */}
      <mesh position={[0, 1.06, -0.1]} castShadow>
        <boxGeometry args={[1.48, 0.5, 2.05]} />
        <meshStandardMaterial color="#f4f4f5" roughness={0.42} metalness={0.15} />
      </mesh>
      {/* Glass windshield / windows */}
      <mesh position={[0, 1.04, -0.1]}>
        <boxGeometry args={[1.51, 0.36, 1.78]} />
        <meshStandardMaterial color="#1e293b" roughness={0.12} metalness={0.85} />
      </mesh>
      {/* Yellow TAXI sign on roof */}
      <mesh position={[0, 1.38, 0.1]}>
        <boxGeometry args={[0.52, 0.14, 0.2]} />
        <meshStandardMaterial color="#facc15" emissive="#ca8a04" emissiveIntensity={0.4} />
      </mesh>
      {/* 4 Wheels */}
      {[[-0.82, 1.12], [0.82, 1.12], [-0.82, -1.12], [0.82, -1.12]].map(([wx, wz], i) => (
        <mesh key={i} position={[wx, 0.28, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.28, 0.28, 0.18, 12]} />
          <meshStandardMaterial color="#18181b" roughness={0.9} />
        </mesh>
      ))}
      {/* Headlights & Taillights */}
      {[-0.56, 0.56].map((hx, i) => (
        <mesh key={`hl-${i}`} position={[hx, 0.62, 1.81]}>
          <boxGeometry args={[0.28, 0.14, 0.04]} />
          <meshBasicMaterial color="#fff7cc" />
        </mesh>
      ))}
      {[-0.56, 0.56].map((tx, i) => (
        <mesh key={`tl-${i}`} position={[tx, 0.62, -1.81]}>
          <boxGeometry args={[0.28, 0.14, 0.04]} />
          <meshBasicMaterial color="#ef4444" />
        </mesh>
      ))}
    </group>
  );
}

/** Iconic Kathmandu Blue/White Safa Tempo (3-wheel electric micro-transport) */
export function NepaliTempo() {
  return (
    <group>
      {/* Passenger cabin */}
      <mesh position={[0, 0.72, -0.15]} castShadow>
        <boxGeometry args={[1.42, 0.78, 2.3]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.45} metalness={0.2} />
      </mesh>
      {/* White roof canopy */}
      <mesh position={[0, 1.72, -0.05]} castShadow>
        <boxGeometry args={[1.46, 0.12, 2.6]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.6} />
      </mesh>
      {/* Front windshield cowl */}
      <mesh position={[0, 1.18, 0.92]} rotation={[-0.2, 0, 0]} castShadow>
        <boxGeometry args={[1.38, 0.9, 0.12]} />
        <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.8} />
      </mesh>
      {/* Corner roof posts */}
      {[[-0.66, 0.92], [0.66, 0.92], [-0.66, -1.2], [0.66, -1.2]].map(([px, pz], i) => (
        <mesh key={i} position={[px, 1.38, pz]}>
          <cylinderGeometry args={[0.035, 0.035, 0.72, 6]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.7} />
        </mesh>
      ))}
      {/* 3 Wheels (1 front, 2 rear) */}
      <mesh position={[0, 0.25, 1.25]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.25, 0.25, 0.18, 12]} />
        <meshStandardMaterial color="#18181b" roughness={0.9} />
      </mesh>
      {[-0.72, 0.72].map((wx, i) => (
        <mesh key={i} position={[wx, 0.25, -0.78]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.25, 0.25, 0.18, 12]} />
          <meshStandardMaterial color="#18181b" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/** High-poly PBR GLB car wrapper */
export function RealCarGLB({ tint }: { tint: string }) {
  const { scene } = useGLTF('/assets/car.glb', '/draco/');
  const cloned = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && /body/i.test(mesh.name)) {
          mesh.material = mat.clone();
          (mesh.material as THREE.MeshStandardMaterial).color.set(tint);
        }
      }
    });
    return c;
  }, [scene, tint]);

  return <primitive object={cloned} scale={0.9} />;
}
