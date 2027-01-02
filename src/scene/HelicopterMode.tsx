import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { arenaState } from '../utils/arenaState';
import { gyroLook, prefs } from '../utils/controls';
import { liftAt, terrain } from '../world/terrain';
import { touch } from '../touch/input';
import { menuIsOpen, mouseLook, takeMouse } from '../utils/mouseLook';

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
  const aim = useRef({ yaw: 0, pitch: 0, zoom: 1, forward: false });

  useEffect(() => { terrain.follow = pos.current; return () => { terrain.follow = null; }; }, []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = (e.key ?? '').toLowerCase();
      if (!k) return;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (!e.repeat && /^[wasd]$/.test(k)) takeMouse();
      keys.current[k] = true;
    };
    const up = (e: KeyboardEvent) => {
      keys.current[(e.key ?? '').toLowerCase()] = false;
    };
    const blur = () => { keys.current = {}; aim.current.forward = false; };
    const onCanvas = (e: MouseEvent) => (e.target as HTMLElement)?.tagName === 'CANVAS';
    const press = (e: MouseEvent) => { if (onCanvas(e)) { takeMouse(); if (e.button === 2) aim.current.forward = true; } };
    const release = (e: MouseEvent) => { if (e.button === 2) aim.current.forward = false; };
    const move = (e: MouseEvent) => {
      if (!document.pointerLockElement && !(onCanvas(e) && !menuIsOpen() && (e.buttons || mouseLook.refused))) return;
      const k = 0.0026 * arenaState.sensitivity, cap = (v: number) => Math.max(-60, Math.min(60, v));
      aim.current.yaw -= cap(e.movementX) * k;
      aim.current.pitch = THREE.MathUtils.clamp(aim.current.pitch + cap(e.movementY) * k * (arenaState.invertY ? 1 : -1), -0.9, 0.5);
    };
    const wheel = (e: WheelEvent) => { if (onCanvas(e)) { e.preventDefault(); aim.current.zoom = THREE.MathUtils.clamp(aim.current.zoom + e.deltaY * 0.0009, 0.6, 2); } };
    const menu = (e: MouseEvent) => { if (onCanvas(e)) e.preventDefault(); };
    const touch = (e: Event) => {
      const { dx, dy } = (e as CustomEvent<{ dx: number; dy: number }>).detail, s = 0.0042 * arenaState.sensitivity * prefs.touchSens;
      aim.current.yaw -= dx * s;
      aim.current.pitch = THREE.MathUtils.clamp(aim.current.pitch + dy * s * (arenaState.invertY ? 1 : -1), -0.9, 0.5);
    };
    window.addEventListener('empire:touch-look', touch);
    window.addEventListener('mousedown', press);
    window.addEventListener('mouseup', release);
    window.addEventListener('mousemove', move);
    window.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('contextmenu', menu);
    window.addEventListener('keydown', down, { passive: false });
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      window.removeEventListener('empire:touch-look', touch);
      window.removeEventListener('mousedown', press);
      window.removeEventListener('mouseup', release);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('contextmenu', menu);
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const k = keys.current;
    const a = aim.current;
    const fwd = (k['w'] || k['arrowup'] || a.forward ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0) + touch.y;
    const keyTurn = (k['a'] || k['arrowleft'] ? 1 : 0) - (k['d'] || k['arrowright'] ? 1 : 0) - touch.x;
    a.yaw += keyTurn * 1.5 * dt;
    const tilt = gyroLook(0, 1);
    if (tilt) { a.yaw += tilt.yaw; a.pitch = THREE.MathUtils.clamp(a.pitch + tilt.pitch, -0.9, 0.5); }
    // The nose swings round to where the mouse looks
    const off = a.yaw - yaw.current;
    const turn = THREE.MathUtils.clamp(off * 2.2, -1, 1);
    const climb = (k[' '] ? 1 : 0) - (k['shift'] ? 1 : 0);

    yaw.current += off * (1 - Math.exp(-3.2 * dt));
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
      pos.current.x + Math.sin(a.yaw) * 14 * a.zoom * Math.cos(a.pitch),
      Math.max(2, pos.current.y + 4.8 - Math.sin(a.pitch) * 14 * a.zoom),
      pos.current.z + Math.cos(a.yaw) * 14 * a.zoom * Math.cos(a.pitch)
    );
    desired.y = Math.max(desired.y, liftAt(desired.x, desired.z) + 1.5);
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
