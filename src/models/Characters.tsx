import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/** Authentic everyday Nepali motorcycle rider with proper seated & walking joint hierarchy */
export function NepaliRider({
  speedRef,
  mountedRef,
  waveRef,
  attackRef
}: {
  speedRef: React.MutableRefObject<number>;
  mountedRef: React.MutableRefObject<boolean>;
  waveRef: React.MutableRefObject<number>;
  attackRef?: React.MutableRefObject<'' | 'punch' | 'kick'>;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const kneeL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const kneeR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const elbowL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const elbowR = useRef<THREE.Group>(null);
  const phase = useRef(0);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const ms = Math.abs(speedRef.current);
    const isMounted = mountedRef.current;

    if (rootRef.current) {
      const targetY = isMounted ? -0.14 : -0.72;
      const targetZ = isMounted ? 0.36 : 0.0;
      rootRef.current.position.y = THREE.MathUtils.lerp(rootRef.current.position.y, targetY, dt * 10);
      rootRef.current.position.z = THREE.MathUtils.lerp(rootRef.current.position.z, targetZ, dt * 10);
    }

    const atk = attackRef?.current || '';
    if (isMounted) {
      // Natural straddling seated riding pose gripping the handlebars
      if (torsoRef.current) torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, 0.24, dt * 10);
      if (legL.current) legL.current.rotation.set(-1.05, 0, -0.26);
      // Road Rash Kick while riding!
      if (legR.current) {
        if (atk === 'kick') legR.current.rotation.set(-0.35, 0, 1.25);
        else legR.current.rotation.set(-1.05, 0, 0.26);
      }
      if (kneeL.current) kneeL.current.rotation.x = 1.2;
      if (kneeR.current) kneeR.current.rotation.x = atk === 'kick' ? 0.15 : 1.2;
      if (armL.current) armL.current.rotation.set(-1.12, 0.14, 0.06);
      if (armR.current) {
        armR.current.rotation.set(atk === 'punch' ? -1.55 : -1.12, -0.14, -0.06);
      }
      if (elbowL.current) elbowL.current.rotation.x = -0.32;
      if (elbowR.current) elbowR.current.rotation.x = atk === 'punch' ? -0.08 : -0.32;
    } else {
      // Smooth natural walking / running stride
      const walking = ms > 0.25;
      if (walking) phase.current += ms * dt * 2.9;
      const swing = walking ? Math.sin(phase.current) * (ms > 4.8 ? 0.65 : 0.44) : 0;
      const bob = walking ? Math.abs(Math.sin(phase.current)) * 0.04 : 0;
      if (rootRef.current) rootRef.current.position.y += bob;
      if (torsoRef.current) {
        const bow = waveRef.current > 0 ? 0.18 : walking ? 0.06 : 0;
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, bow, dt * 10);
      }
      if (legL.current) legL.current.rotation.set(swing, 0, 0);
      if (legR.current) legR.current.rotation.set(atk === 'kick' ? -1.35 : -swing, 0, 0);
      if (kneeL.current) kneeL.current.rotation.x = Math.max(0, -swing * 0.65);
      if (kneeR.current) kneeR.current.rotation.x = atk === 'kick' ? 0.1 : Math.max(0, swing * 0.65);
      if (armL.current) armL.current.rotation.set(-swing * 0.72, 0, -0.06);
      if (armR.current) {
        const wave = atk === 'punch' ? -1.65 : waveRef.current > 0 ? -1.4 : swing * 0.72;
        armR.current.rotation.set(wave, 0, 0.06);
      }
      if (elbowL.current) elbowL.current.rotation.x = -0.25;
      if (elbowR.current) elbowR.current.rotation.x = atk === 'punch' ? -0.05 : waveRef.current > 0 ? -0.45 : -0.25;
    }
  });

  return (
    <group ref={rootRef} position={[0, -0.14, 0.36]}>
      {/* Hips */}
      <mesh position={[0, 0.86, 0]} castShadow>
        <capsuleGeometry args={[0.14, 0.12, 6, 10]} />
        <meshStandardMaterial color="#1e293b" roughness={0.88} />
      </mesh>

      {/* Upper body / Torso pivot */}
      <group ref={torsoRef} position={[0, 0.9, 0]}>
        {/* Jacket torso */}
        <mesh position={[0, 0.3, 0]} castShadow>
          <capsuleGeometry args={[0.18, 0.32, 8, 12]} />
          <meshStandardMaterial color="#7f1d1d" roughness={0.78} />
        </mesh>
        {/* Neck */}
        <mesh position={[0, 0.6, 0]}>
          <cylinderGeometry args={[0.065, 0.075, 0.12, 8]} />
          <meshStandardMaterial color="#c68642" roughness={0.65} />
        </mesh>
        {/* Open-face Helmet with Visor */}
        <mesh position={[0, 0.76, 0]} castShadow>
          <sphereGeometry args={[0.175, 16, 16]} />
          <meshStandardMaterial color="#f5f0e6" roughness={0.22} metalness={0.18} />
        </mesh>
        <mesh position={[0, 0.74, -0.13]} scale={[1.0, 0.52, 0.55]}>
          <sphereGeometry args={[0.15, 12, 10]} />
          <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.85} />
        </mesh>
        {/* Left Arm */}
        <group ref={armL} position={[-0.24, 0.5, 0]}>
          <mesh position={[0, -0.16, 0]} castShadow>
            <capsuleGeometry args={[0.058, 0.24, 6, 10]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.8} />
          </mesh>
          <group ref={elbowL} position={[0, -0.32, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <capsuleGeometry args={[0.05, 0.22, 6, 10]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.28, 0]}>
              <sphereGeometry args={[0.052, 8, 8]} />
              <meshStandardMaterial color="#18181b" roughness={0.7} />
            </mesh>
          </group>
        </group>
        {/* Right Arm */}
        <group ref={armR} position={[0.24, 0.5, 0]}>
          <mesh position={[0, -0.16, 0]} castShadow>
            <capsuleGeometry args={[0.058, 0.24, 6, 10]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.8} />
          </mesh>
          <group ref={elbowR} position={[0, -0.32, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <capsuleGeometry args={[0.05, 0.22, 6, 10]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.28, 0]}>
              <sphereGeometry args={[0.052, 8, 8]} />
              <meshStandardMaterial color="#18181b" roughness={0.7} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Left Leg */}
      <group ref={legL} position={[-0.12, 0.82, 0]}>
        <mesh position={[0, -0.2, 0]} castShadow>
          <capsuleGeometry args={[0.075, 0.28, 6, 10]} />
          <meshStandardMaterial color="#1e293b" roughness={0.88} />
        </mesh>
        <group ref={kneeL} position={[0, -0.42, 0]}>
          <mesh position={[0, -0.19, 0]} castShadow>
            <capsuleGeometry args={[0.062, 0.28, 6, 10]} />
            <meshStandardMaterial color="#1e293b" roughness={0.88} />
          </mesh>
          <mesh position={[0, -0.39, -0.05]} castShadow>
            <boxGeometry args={[0.11, 0.08, 0.22]} />
            <meshStandardMaterial color="#3f2d22" roughness={0.75} />
          </mesh>
        </group>
      </group>

      {/* Right Leg */}
      <group ref={legR} position={[0.12, 0.82, 0]}>
        <mesh position={[0, -0.2, 0]} castShadow>
          <capsuleGeometry args={[0.075, 0.28, 6, 10]} />
          <meshStandardMaterial color="#1e293b" roughness={0.88} />
        </mesh>
        <group ref={kneeR} position={[0, -0.42, 0]}>
          <mesh position={[0, -0.19, 0]} castShadow>
            <capsuleGeometry args={[0.062, 0.28, 6, 10]} />
            <meshStandardMaterial color="#1e293b" roughness={0.88} />
          </mesh>
          <mesh position={[0, -0.39, -0.05]} castShadow>
            <boxGeometry args={[0.11, 0.08, 0.22]} />
            <meshStandardMaterial color="#3f2d22" roughness={0.75} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** Everyday Nepali local man (optionally wearing traditional Dhaka Topi) */
export function NepaliMan({
  shirtColor = '#1e3a8a',
  topi = true
}: {
  shirtColor?: string;
  topi?: boolean;
}) {
  return (
    <group>
      <mesh position={[0, 1.15, 0]} castShadow>
        <capsuleGeometry args={[0.17, 0.36, 8, 12]} />
        <meshStandardMaterial color={shirtColor} roughness={0.82} />
      </mesh>
      <mesh position={[0, 1.56, 0]} castShadow>
        <sphereGeometry args={[0.145, 12, 12]} />
        <meshStandardMaterial color="#c68642" roughness={0.68} />
      </mesh>
      {topi && (
        <mesh position={[0, 1.69, -0.01]} rotation={[-0.08, 0, 0]} castShadow>
          <cylinderGeometry args={[0.125, 0.14, 0.11, 10]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.85} />
        </mesh>
      )}
      {[-0.22, 0.22].map((ax, i) => (
        <mesh key={i} position={[ax, 1.12, 0]} castShadow>
          <capsuleGeometry args={[0.052, 0.44, 6, 8]} />
          <meshStandardMaterial color={shirtColor} roughness={0.82} />
        </mesh>
      ))}
      {[-0.1, 0.1].map((lx, i) => (
        <mesh key={i} position={[lx, 0.44, 0]} castShadow>
          <capsuleGeometry args={[0.068, 0.56, 6, 8]} />
          <meshStandardMaterial color="#334155" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/** Everyday Nepali girl/woman in colorful Kurta & shawl */
export function NepaliWoman({ kurtaColor = '#be185d', shawlColor = '#f59e0b' }: { kurtaColor?: string; shawlColor?: string }) {
  return (
    <group>
      <mesh position={[0, 1.02, 0]} castShadow>
        <capsuleGeometry args={[0.16, 0.48, 8, 12]} />
        <meshStandardMaterial color={kurtaColor} roughness={0.85} />
      </mesh>
      {/* Draped shawl / dupatta */}
      <mesh position={[0, 1.24, 0.08]} rotation={[0.15, 0, 0.25]}>
        <boxGeometry args={[0.38, 0.09, 0.22]} />
        <meshStandardMaterial color={shawlColor} roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.52, 0]} castShadow>
        <sphereGeometry args={[0.135, 12, 12]} />
        <meshStandardMaterial color="#c68642" roughness={0.65} />
      </mesh>
      {/* Dark hair */}
      <mesh position={[0, 1.56, 0.05]}>
        <sphereGeometry args={[0.142, 10, 10]} />
        <meshStandardMaterial color="#18181b" roughness={0.9} />
      </mesh>
      {[-0.1, 0.1].map((lx, i) => (
        <mesh key={i} position={[lx, 0.36, 0]} castShadow>
          <capsuleGeometry args={[0.058, 0.46, 6, 8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.88} />
        </mesh>
      ))}
    </group>
  );
}
