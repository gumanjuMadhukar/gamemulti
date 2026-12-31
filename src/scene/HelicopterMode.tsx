import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/** Smooth aerial Nepal Mountain Rescue Helicopter mode */
export function HelicopterMode() {
  const { camera } = useThree();
  const heliRef = useRef<THREE.Group>(null);
  const mainRotorRef = useRef<THREE.Group>(null);
  const tailRotorRef = useRef<THREE.Group>(null);
  const pos = useRef(new THREE.Vector3(0, 24, 18));
  const yaw = useRef(0);
  const vel = useRef(new THREE.Vector3());
  const keys = useRef<Record<string, boolean>>({});
  const look = useRef(new THREE.Vector3());

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      keys.current[k] = true;
    };
    const up = (e: KeyboardEvent) => {
      keys.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', down, { passive: false });
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const k = keys.current;
    const fwd = (k['w'] || k['arrowup'] ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0);
    const turn = (k['a'] || k['arrowleft'] ? 1 : 0) - (k['d'] || k['arrowright'] ? 1 : 0);
    const climb = (k[' '] ? 1 : 0) - (k['shift'] ? 1 : 0);

    yaw.current += turn * 1.5 * dt;
    const accel = 22;
    vel.current.x += -Math.sin(yaw.current) * fwd * accel * dt;
    vel.current.z += -Math.cos(yaw.current) * fwd * accel * dt;
    vel.current.y += climb * 16 * dt;
    vel.current.multiplyScalar(Math.exp(-2.2 * dt));

    pos.current.addScaledVector(vel.current, dt);
    pos.current.y = THREE.MathUtils.clamp(pos.current.y, 4.5, 110);

    if (heliRef.current) {
      heliRef.current.position.copy(pos.current);
      heliRef.current.rotation.y = yaw.current;
      heliRef.current.rotation.x = THREE.MathUtils.lerp(heliRef.current.rotation.x, -fwd * 0.2, dt * 5);
      heliRef.current.rotation.z = THREE.MathUtils.lerp(heliRef.current.rotation.z, turn * 0.22, dt * 5);
    }
    if (mainRotorRef.current) mainRotorRef.current.rotation.y += dt * 24;
    if (tailRotorRef.current) tailRotorRef.current.rotation.x += dt * 32;

    // Cinematic helicopter chase camera
    const desired = new THREE.Vector3(
      pos.current.x + Math.sin(yaw.current) * 14,
      pos.current.y + 4.8,
      pos.current.z + Math.cos(yaw.current) * 14
    );
    camera.position.lerp(desired, 1 - Math.exp(-7 * dt));
    look.current.lerp(pos.current, 1 - Math.exp(-9 * dt));
    camera.lookAt(look.current);
  });

  return (
    <group ref={heliRef} name="rescue-helicopter">
      {/* Fuselage */}
      <mesh castShadow>
        <boxGeometry args={[2.1, 1.65, 4.2]} />
        <meshStandardMaterial color="#dc2626" roughness={0.35} metalness={0.3} />
      </mesh>
      {/* White rescue stripe */}
      <mesh position={[0, -0.1, 0]}>
        <boxGeometry args={[2.16, 0.36, 4.25]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </mesh>
      {/* Glass cockpit nose */}
      <mesh position={[0, 0.05, -2.35]}>
        <sphereGeometry args={[1.0, 16, 12]} />
        <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.85} />
      </mesh>
      {/* Tail boom */}
      <mesh position={[0, 0.22, 4.4]} castShadow>
        <boxGeometry args={[0.52, 0.52, 4.8]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </mesh>
      {/* Tail fin */}
      <mesh position={[0, 0.95, 6.6]}>
        <boxGeometry args={[0.2, 1.5, 0.85]} />
        <meshStandardMaterial color="#dc2626" roughness={0.4} />
      </mesh>
      {/* Landing skids */}
      {[-1.15, 1.15].map((sx) => (
        <mesh key={sx} position={[sx, -1.25, -0.1]}>
          <boxGeometry args={[0.14, 0.14, 4.4]} />
          <meshStandardMaterial color="#334155" metalness={0.7} />
        </mesh>
      ))}
      {/* Spinning Main Rotor */}
      <group ref={mainRotorRef} position={[0, 1.18, 0]}>
        <mesh>
          <boxGeometry args={[11.2, 0.08, 0.34]} />
          <meshStandardMaterial color="#18181b" roughness={0.4} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[11.2, 0.08, 0.34]} />
          <meshStandardMaterial color="#18181b" roughness={0.4} />
        </mesh>
      </group>
      {/* Spinning Tail Rotor */}
      <group ref={tailRotorRef} position={[0.28, 1.15, 6.65]}>
        <mesh>
          <boxGeometry args={[0.06, 1.9, 0.2]} />
          <meshStandardMaterial color="#18181b" />
        </mesh>
      </group>
      {/* Navigation lights */}
      <mesh position={[-1.15, 0.1, -0.8]}><sphereGeometry args={[0.1, 8, 8]} /><meshBasicMaterial color="#ef4444" /></mesh>
      <mesh position={[1.15, 0.1, -0.8]}><sphereGeometry args={[0.1, 8, 8]} /><meshBasicMaterial color="#22c55e" /></mesh>
    </group>
  );
}
