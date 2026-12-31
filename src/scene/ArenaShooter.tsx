import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { ride } from '../utils/rideState';

export interface WeaponDef {
  id: 'pistol' | 'rifle' | 'shotgun';
  label: string;
  damage: number;
  pellets: number;
  spread: number;
  cooldown: number;
  color: string;
  pitch: number;
}

export const WEAPONS: WeaponDef[] = [
  { id: 'pistol', label: 'Pistol', damage: 28, pellets: 1, spread: 0.008, cooldown: 0.24, color: '#fde047', pitch: 380 },
  { id: 'rifle', label: 'Rifle (M4)', damage: 34, pellets: 1, spread: 0.015, cooldown: 0.11, color: '#fb923c', pitch: 260 },
  { id: 'shotgun', label: 'Shotgun', damage: 18, pellets: 5, spread: 0.065, cooldown: 0.55, color: '#f87171', pitch: 150 }
];

interface TargetBot {
  id: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  angle: number;
  speed: number;
  radius: number;
}

interface Tracer {
  id: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  born: number;
  color: string;
}

const INITIAL_BOTS: TargetBot[] = [
  { id: 1, x: -8, z: -6, hp: 100, maxHp: 100, angle: 0, speed: 0.65, radius: 10 },
  { id: 2, x: 9, z: -7, hp: 100, maxHp: 100, angle: 1.8, speed: 0.85, radius: 11 },
  { id: 3, x: -6, z: 12, hp: 100, maxHp: 100, angle: 3.2, speed: 0.72, radius: 12 },
  { id: 4, x: 10, z: 10, hp: 100, maxHp: 100, angle: 4.5, speed: 0.9, radius: 9 },
  { id: 5, x: 0, z: -12, hp: 120, maxHp: 120, angle: 2.1, speed: 0.55, radius: 14 }
];

export function ArenaShooter({
  onKill
}: {
  onKill: (rewardNpr: number, rewardXp: number, weapon: string) => void;
}) {
  const { camera } = useThree();
  const [weaponIdx, setWeaponIdx] = useState(1); // Default Rifle
  const botsRef = useRef<TargetBot[]>(INITIAL_BOTS.map((b) => ({ ...b })));
  const botGroups = useRef<(THREE.Group | null)[]>([]);
  const tracersRef = useRef<Tracer[]>([]);
  const tracerSeq = useRef(0);
  const lastShot = useRef(0);
  const [, force] = useState(0);
  const flashRef = useRef<THREE.PointLight>(null);
  const flashTimer = useRef(0);

  // Keyboard weapon switch (1/2/3 or Q) + Left-click shooting
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '1') setWeaponIdx(0);
      if (e.key === '2') setWeaponIdx(1);
      if (e.key === '3') setWeaponIdx(2);
      if (e.key.toLowerCase() === 'q') setWeaponIdx((i) => (i + 1) % WEAPONS.length);
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS') return;
      const now = performance.now() / 1000;
      const w = WEAPONS[weaponIdx];
      if (now - lastShot.current < w.cooldown) return;
      lastShot.current = now;
      flashTimer.current = 0.08;
      ride.shake = Math.min(1, ride.shake + (w.id === 'shotgun' ? 0.38 : 0.16));
      soundEngine.chime(w.pitch);

      const origin = camera.position.clone();
      const baseDir = new THREE.Vector3();
      camera.getWorldDirection(baseDir);

      let anyKilled = false;
      for (let p = 0; p < w.pellets; p++) {
        const dir = baseDir.clone();
        dir.x += (Math.random() - 0.5) * w.spread;
        dir.y += (Math.random() - 0.5) * w.spread;
        dir.z += (Math.random() - 0.5) * w.spread;
        dir.normalize();

        const end = origin.clone().addScaledVector(dir, 65);
        let bestT = 65;
        let hitBot: TargetBot | null = null;

        for (const bot of botsRef.current) {
          const bCenter = new THREE.Vector3(bot.x, 1.05, bot.z);
          const toBot = bCenter.clone().sub(origin);
          const proj = toBot.dot(dir);
          if (proj < 0 || proj > bestT) continue;
          const closest = origin.clone().addScaledVector(dir, proj);
          if (closest.distanceTo(bCenter) < 0.95) {
            bestT = proj;
            hitBot = bot;
          }
        }
        if (hitBot) {
          end.copy(origin).addScaledVector(dir, bestT);
          hitBot.hp -= w.damage;
          if (hitBot.hp <= 0) {
            hitBot.hp = hitBot.maxHp;
            hitBot.angle += Math.PI;
            anyKilled = true;
            onKill(90, 45, w.label);
          } else {
            soundEngine.chime(980); // Crisp hit-marker tick
          }
        }
        tracersRef.current.push({
          id: ++tracerSeq.current,
          from: origin.clone().addScaledVector(baseDir, 0.9).add(new THREE.Vector3(0, -0.18, 0)),
          to: end,
          born: now,
          color: w.color
        });
      }
      if (anyKilled) soundEngine.chime(1120);
      force((n) => n + 1);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onMouse);
    };
  }, [camera, onKill, weaponIdx]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() / 1000;

    if (flashRef.current) {
      flashTimer.current = Math.max(0, flashTimer.current - dt);
      flashRef.current.position.copy(camera.position);
      flashRef.current.intensity = flashTimer.current > 0 ? 18 : 0;
    }

    // Patrol combat bots around the Battle Arena
    botsRef.current.forEach((b, i) => {
      b.angle += b.speed * dt * 0.45;
      b.x = Math.cos(b.angle) * b.radius;
      b.z = 4 + Math.sin(b.angle) * b.radius;
      const g = botGroups.current[i];
      if (g) {
        g.position.set(b.x, 0, b.z);
        g.rotation.y = -b.angle;
      }
    });

    // Prune expired tracers
    const prevLen = tracersRef.current.length;
    tracersRef.current = tracersRef.current.filter((t) => now - t.born < 0.14);
    if (tracersRef.current.length !== prevLen) force((n) => n + 1);
  });

  return (
    <group name="arena-shooter">
      <pointLight ref={flashRef} color="#ffcf75" distance={16} decay={2} intensity={0} />

      {/* Combat target bots */}
      {botsRef.current.map((b, i) => (
        <group key={b.id} ref={(el) => { botGroups.current[i] = el; }} position={[b.x, 0, b.z]}>
          {/* Body */}
          <mesh position={[0, 1.0, 0]} castShadow>
            <capsuleGeometry args={[0.32, 0.95, 6, 12]} />
            <meshStandardMaterial color="#b91c1c" roughness={0.55} />
          </mesh>
          {/* Head / helmet */}
          <mesh position={[0, 1.85, 0]} castShadow>
            <sphereGeometry args={[0.25, 12, 10]} />
            <meshStandardMaterial color="#1f2937" roughness={0.4} metalness={0.4} />
          </mesh>
          {/* HP bar floating above bot */}
          <mesh position={[0, 2.35, 0]}>
            <planeGeometry args={[1.0 * Math.max(0.08, b.hp / b.maxHp), 0.12]} />
            <meshBasicMaterial color={b.hp > 50 ? '#22c55e' : '#ef4444'} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}

      {/* Glowing bullet tracer streaks */}
      {tracersRef.current.map((t) => {
        const mid = t.from.clone().add(t.to).multiplyScalar(0.5);
        const len = t.from.distanceTo(t.to);
        const quat = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          t.to.clone().sub(t.from).normalize()
        );
        return (
          <mesh key={t.id} position={mid} quaternion={quat}>
            <cylinderGeometry args={[0.025, 0.025, len, 4]} />
            <meshBasicMaterial color={t.color} transparent opacity={0.9} />
          </mesh>
        );
      })}
    </group>
  );
}
