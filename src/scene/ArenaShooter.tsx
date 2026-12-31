import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { RemotePlayer } from '../net/multiplayer';
import { ARENA_WEAPONS, arenaState, pushKillFeed, resetArenaWeapons, TeamId } from '../utils/arenaState';
import { ride } from '../utils/rideState';

interface ArenaBot {
  id: number;
  name: string;
  team: 'alpha' | 'bravo';
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  angle: number;
  speed: number;
  radius: number;
  shootCd: number;
  respawnTimer: number;
  flashHit: number;
}

interface Tracer {
  id: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  born: number;
  color: string;
}

interface ImpactSpark {
  id: number;
  pos: THREE.Vector3;
  born: number;
  color: string;
}

const COVER_BOXES: { x: number; z: number; w: number; h: number; d: number; rot?: number }[] = [
  { x: -6.5, z: -3.5, w: 3.4, h: 1.35, d: 0.9, rot: 0.3 },
  { x: 6.5, z: -2.5, w: 3.4, h: 1.35, d: 0.9, rot: -0.25 },
  { x: 0, z: -8.8, w: 4.2, h: 1.45, d: 0.95, rot: 0 },
  { x: -8.5, z: 7.5, w: 3.2, h: 1.3, d: 0.9, rot: 0.8 },
  { x: 8.5, z: 8.0, w: 3.2, h: 1.3, d: 0.9, rot: -0.75 },
  { x: 0, z: 13.5, w: 4.0, h: 1.35, d: 0.95, rot: 0 }
];

const INITIAL_BOTS: ArenaBot[] = [
  { id: 1, name: 'Bravo-01', team: 'bravo', x: -8, z: -6, vx: 0, vz: 0, hp: 100, maxHp: 100, angle: 0.2, speed: 0.72, radius: 11, shootCd: 1.6, respawnTimer: 0, flashHit: 0 },
  { id: 2, name: 'Bravo-02', team: 'bravo', x: 9, z: -7, vx: 0, vz: 0, hp: 100, maxHp: 100, angle: 1.7, speed: 0.85, radius: 12.5, shootCd: 2.1, respawnTimer: 0, flashHit: 0 },
  { id: 3, name: 'Bravo-03', team: 'bravo', x: 0, z: -12, vx: 0, vz: 0, hp: 120, maxHp: 120, angle: 2.6, speed: 0.65, radius: 14, shootCd: 2.4, respawnTimer: 0, flashHit: 0 },
  { id: 4, name: 'Bravo-04', team: 'bravo', x: 10, z: 10, vx: 0, vz: 0, hp: 100, maxHp: 100, angle: 4.2, speed: 0.9, radius: 9.5, shootCd: 1.9, respawnTimer: 0, flashHit: 0 },
  { id: 5, name: 'Alpha-02', team: 'alpha', x: -6, z: 10, vx: 0, vz: 0, hp: 100, maxHp: 100, angle: 3.1, speed: 0.75, radius: 10, shootCd: 1.8, respawnTimer: 0, flashHit: 0 },
  { id: 6, name: 'Alpha-03', team: 'alpha', x: 5, z: 4, vx: 0, vz: 0, hp: 100, maxHp: 100, angle: 5.0, speed: 0.68, radius: 8.5, shootCd: 2.2, respawnTimer: 0, flashHit: 0 }
];

export function ArenaShooter({
  team,
  remotePlayers,
  onKill,
  onPlayerHit,
  onRemoteHit
}: {
  team: TeamId;
  remotePlayers: Map<string, RemotePlayer>;
  onKill: (rewardNpr: number, rewardXp: number, weapon: string) => void;
  onPlayerHit: (dmg: number, attacker: string) => void;
  onRemoteHit?: (targetId: string, kind: 'punch' | 'kick') => void;
}) {
  const { camera } = useThree();
  const botsRef = useRef<ArenaBot[]>(INITIAL_BOTS.map((b) => ({ ...b })));
  const botGroups = useRef<(THREE.Group | null)[]>([]);
  const tracersRef = useRef<Tracer[]>([]);
  const sparksRef = useRef<ImpactSpark[]>([]);
  const seq = useRef(0);
  const lastShot = useRef(0);
  const firing = useRef(false);
  const flashRef = useRef<THREE.PointLight>(null);
  const flashTimer = useRef(0);
  const [, force] = useState(0);

  useEffect(() => {
    arenaState.active = true;
    arenaState.team = team;
    resetArenaWeapons();
    return () => {
      arenaState.active = false;
      arenaState.ads = false;
      arenaState.aimPitch = 0;
    };
  }, [team]);

  const startReload = () => {
    const w = ARENA_WEAPONS[arenaState.weaponIdx];
    if (arenaState.reloading || arenaState.ammo[arenaState.weaponIdx] >= w.magSize) return;
    arenaState.reloading = true;
    arenaState.reloadEndsAt = performance.now() / 1000 + w.reloadSec;
    soundEngine.click(900, 0.08);
  };

  const fireShot = () => {
    const now = performance.now() / 1000;
    const wi = arenaState.weaponIdx;
    const w = ARENA_WEAPONS[wi];
    if (arenaState.reloading) return;
    if (arenaState.ammo[wi] <= 0) {
      startReload();
      return;
    }
    if (now - lastShot.current < w.cooldown) return;
    lastShot.current = now;
    arenaState.ammo[wi] -= 1;
    if (arenaState.ammo[wi] === 0) startReload();

    flashTimer.current = 0.075;
    ride.shake = Math.min(1, ride.shake + (w.id === 'shotgun' ? 0.42 : 0.14));
    arenaState.spreadBloom = Math.min(0.06, arenaState.spreadBloom + (w.id === 'shotgun' ? 0.03 : 0.012));
    arenaState.aimPitch = Math.min(0.55, arenaState.aimPitch + w.recoilPitch * (arenaState.ads ? 0.55 : 1));
    soundEngine.chime(w.pitch + (Math.random() - 0.5) * 28);

    const origin = camera.position.clone();
    const baseDir = new THREE.Vector3();
    camera.getWorldDirection(baseDir);

    const spreadScale = arenaState.ads ? 0.35 : 1.0;
    let killedNow = false;
    let hitAny = false;

    for (let p = 0; p < w.pellets; p++) {
      const dir = baseDir.clone();
      const s = (w.spread + arenaState.spreadBloom) * spreadScale;
      dir.x += (Math.random() - 0.5) * s;
      dir.y += (Math.random() - 0.5) * s;
      dir.z += (Math.random() - 0.5) * s;
      dir.normalize();

      const end = origin.clone().addScaledVector(dir, 75);
      let bestT = 75;
      let hitBot: ArenaBot | null = null;
      let hitRemote: RemotePlayer | null = null;
      let isHeadshot = false;

      // Also raycast against REAL multiplayer players in the same room!
      for (const rp of remotePlayers.values()) {
        const bodyCenter = new THREE.Vector3(rp.x, rp.y + 0.35, rp.z);
        const headCenter = new THREE.Vector3(rp.x, rp.y + 1.15, rp.z);
        const projH = headCenter.clone().sub(origin).dot(dir);
        if (projH > 0 && projH < bestT && origin.clone().addScaledVector(dir, projH).distanceTo(headCenter) < 0.38) {
          bestT = projH;
          hitRemote = rp;
          hitBot = null;
          isHeadshot = true;
          continue;
        }
        const projB = bodyCenter.clone().sub(origin).dot(dir);
        if (projB > 0 && projB < bestT && origin.clone().addScaledVector(dir, projB).distanceTo(bodyCenter) < 0.72) {
          bestT = projB;
          hitRemote = rp;
          hitBot = null;
          isHeadshot = false;
        }
      }

      for (const bot of botsRef.current) {
        if (bot.respawnTimer > 0) continue;
        // Skip friendly fire in squad modes
        if (arenaState.team !== 'solo' && bot.team === arenaState.team) continue;

        const bodyCenter = new THREE.Vector3(bot.x, 1.05, bot.z);
        const headCenter = new THREE.Vector3(bot.x, 1.85, bot.z);

        const toHead = headCenter.clone().sub(origin);
        const projH = toHead.dot(dir);
        if (projH > 0 && projH < bestT && origin.clone().addScaledVector(dir, projH).distanceTo(headCenter) < 0.36) {
          bestT = projH;
          hitBot = bot;
          isHeadshot = true;
          continue;
        }
        const toBody = bodyCenter.clone().sub(origin);
        const projB = toBody.dot(dir);
        if (projB > 0 && projB < bestT && origin.clone().addScaledVector(dir, projB).distanceTo(bodyCenter) < 0.68) {
          bestT = projB;
          hitBot = bot;
          isHeadshot = false;
        }
      }

      if (hitRemote) {
        hitAny = true;
        end.copy(origin).addScaledVector(dir, bestT);
        sparksRef.current.push({
          id: ++seq.current,
          pos: end.clone(),
          born: now,
          color: isHeadshot ? '#ff3333' : '#fde047'
        });
        pushKillFeed(`You ${isHeadshot ? '★ HS' : '▸'} ${hitRemote.name} (${w.label})`, arenaState.team);
        onRemoteHit?.(hitRemote.id, isHeadshot ? 'kick' : 'punch');
        if (isHeadshot) onKill(40, 20, `${w.label} HIT ${hitRemote.name}`);
      } else if (hitBot) {
        hitAny = true;
        end.copy(origin).addScaledVector(dir, bestT);
        const dmg = Math.round(w.damage * (isHeadshot ? 1.85 : 1));
        hitBot.hp -= dmg;
        hitBot.flashHit = 0.14;
        sparksRef.current.push({
          id: ++seq.current,
          pos: end.clone(),
          born: now,
          color: isHeadshot ? '#ff4444' : '#fde047'
        });
        if (hitBot.hp <= 0) {
          hitBot.respawnTimer = 4.0;
          hitBot.hp = hitBot.maxHp;
          killedNow = true;
          arenaState.kills += 1;
          arenaState.streak += 1;
          if (arenaState.team === 'alpha') arenaState.alphaScore += 1;
          if (arenaState.team === 'bravo') arenaState.bravoScore += 1;
          pushKillFeed(`You ${isHeadshot ? '★ HS' : '▸'} ${hitBot.name} (${w.label})`, arenaState.team);
          onKill(isHeadshot ? 130 : 90, isHeadshot ? 65 : 45, isHeadshot ? `${w.label} HEADSHOT` : w.label);
        }
      } else {
        // Ground intersection spark for realistic misses
        if (dir.y < -0.02) {
          const tG = -origin.y / dir.y;
          if (tG > 0.5 && tG < 75) {
            end.copy(origin).addScaledVector(dir, tG);
            sparksRef.current.push({ id: ++seq.current, pos: end.clone().add(new THREE.Vector3(0, 0.08, 0)), born: now, color: '#cbd5e1' });
          }
        }
      }

      tracersRef.current.push({
        id: ++seq.current,
        from: origin.clone().addScaledVector(baseDir, 0.85).add(new THREE.Vector3(0, -0.16, 0)),
        to: end,
        born: now,
        color: w.color
      });
    }

    if (hitAny) {
      arenaState.hitAt = now;
      soundEngine.chime(killedNow ? 1180 : 940);
    }
    if (killedNow) arenaState.killAt = now;
    force((n) => n + 1);
  };

  // Input listeners: 1/2/3/Q weapons, V reload, LMB auto/semi fire, RMB ADS zoom
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === '1') { arenaState.weaponIdx = 0; arenaState.reloading = false; soundEngine.click(1200, 0.05); }
      if (e.key === '2') { arenaState.weaponIdx = 1; arenaState.reloading = false; soundEngine.click(1200, 0.05); }
      if (e.key === '3') { arenaState.weaponIdx = 2; arenaState.reloading = false; soundEngine.click(1200, 0.05); }
      if (k === 'q') { arenaState.weaponIdx = (arenaState.weaponIdx + 1) % ARENA_WEAPONS.length; arenaState.reloading = false; soundEngine.click(1200, 0.05); }
      if (k === 'v') startReload();
    };
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS') return;
      if (e.button === 0) {
        firing.current = true;
        fireShot();
      } else if (e.button === 2) {
        arenaState.ads = true;
      }
    };
    const onUp = (e: MouseEvent) => {
      if (e.button === 0) firing.current = false;
      if (e.button === 2) arenaState.ads = false;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
    };
  });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() / 1000;

    // Reload completion
    if (arenaState.reloading && now >= arenaState.reloadEndsAt) {
      arenaState.reloading = false;
      arenaState.ammo[arenaState.weaponIdx] = ARENA_WEAPONS[arenaState.weaponIdx].magSize;
      soundEngine.click(1450, 0.07);
    }

    // Automatic rifle hold-to-fire
    if (firing.current && ARENA_WEAPONS[arenaState.weaponIdx].auto) {
      fireShot();
    }

    // Recover crosshair bloom smoothly
    arenaState.spreadBloom = Math.max(0, arenaState.spreadBloom - dt * 0.09);

    if (flashRef.current) {
      flashTimer.current = Math.max(0, flashTimer.current - dt);
      flashRef.current.position.copy(camera.position);
      flashRef.current.intensity = flashTimer.current > 0 ? 22 : 0;
    }

    // Update team AI bots: strafe, fight opposing team, shoot tracers back!
    botsRef.current.forEach((b, i) => {
      const g = botGroups.current[i];
      if (b.respawnTimer > 0) {
        b.respawnTimer = Math.max(0, b.respawnTimer - dt);
        if (g) g.visible = false;
        return;
      }
      if (g) g.visible = true;
      b.flashHit = Math.max(0, b.flashHit - dt);
      b.angle += b.speed * dt * 0.42;
      const targetX = Math.cos(b.angle) * b.radius;
      const targetZ = 4 + Math.sin(b.angle) * b.radius;
      b.vx = targetX - b.x;
      b.vz = targetZ - b.z;
      b.x = targetX;
      b.z = targetZ;

      if (g) {
        g.position.set(b.x, 0, b.z);
        g.rotation.y = Math.atan2(ride.x - b.x, ride.z - b.z);
      }

      // Opposing bot shoots occasional visible tracer at player
      const isEnemy = arenaState.team === 'solo' || b.team !== arenaState.team;
      if (isEnemy) {
        b.shootCd -= dt;
        if (b.shootCd <= 0) {
          b.shootCd = 2.6 + Math.random() * 2.2;
          const dist = Math.hypot(ride.x - b.x, ride.z - b.z);
          if (dist < 32) {
            const botEye = new THREE.Vector3(b.x, 1.45, b.z);
            const aimErr = new THREE.Vector3((Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.4);
            const targetPos = new THREE.Vector3(ride.x, 1.25, ride.z).add(aimErr);
            tracersRef.current.push({
              id: ++seq.current,
              from: botEye,
              to: targetPos,
              born: now,
              color: b.team === 'bravo' ? '#60a5fa' : '#f87171'
            });
            if (Math.random() < 0.36) {
              arenaState.damageFlashAt = now;
              onPlayerHit(6 + Math.floor(Math.random() * 6), b.name);
            }
          }
        }
      }
    });

    const prevT = tracersRef.current.length;
    tracersRef.current = tracersRef.current.filter((t) => now - t.born < 0.14);
    sparksRef.current = sparksRef.current.filter((s) => now - s.born < 0.28);
    if (tracersRef.current.length !== prevT) force((n) => n + 1);
  });

  return (
    <group name="arena-shooter">
      <pointLight ref={flashRef} color="#ffd166" distance={18} decay={2} intensity={0} />

      {/* Tactical Sandbag / Concrete Cover Barricades */}
      {COVER_BOXES.map((c, i) => (
        <group key={`cov-${i}`} position={[c.x, c.h / 2, c.z]} rotation={[0, c.rot || 0, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[c.w, c.h, c.d]} />
            <meshStandardMaterial color="#8f836e" roughness={0.95} />
          </mesh>
          <mesh position={[0, c.h * 0.36, 0]}>
            <boxGeometry args={[c.w + 0.04, 0.18, c.d + 0.04]} />
            <meshStandardMaterial color="#3f3b35" roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Team Bots (Alpha Red vs Bravo Blue) */}
      {botsRef.current.map((b, i) => {
        const isAlly = arenaState.team !== 'solo' && b.team === arenaState.team;
        const suit = b.flashHit > 0 ? '#ffffff' : b.team === 'alpha' ? '#dc2626' : '#2563eb';
        return (
          <group key={b.id} ref={(el) => { botGroups.current[i] = el; }} position={[b.x, 0, b.z]}>
            <mesh position={[0, 0.98, 0]} castShadow>
              <capsuleGeometry args={[0.31, 0.92, 6, 12]} />
              <meshStandardMaterial color={suit} roughness={0.5} />
            </mesh>
            {/* Helmet */}
            <mesh position={[0, 1.82, 0]} castShadow>
              <sphereGeometry args={[0.24, 12, 10]} />
              <meshStandardMaterial color={isAlly ? '#166534' : '#111827'} roughness={0.35} metalness={0.45} />
            </mesh>
            {/* Rifle prop */}
            <mesh position={[0.28, 1.15, 0.36]}>
              <boxGeometry args={[0.08, 0.1, 0.65]} />
              <meshStandardMaterial color="#1f2937" metalness={0.7} />
            </mesh>
            {/* HP bar */}
            <mesh position={[0, 2.32, 0]}>
              <planeGeometry args={[1.05 * Math.max(0.08, b.hp / b.maxHp), 0.12]} />
              <meshBasicMaterial color={isAlly ? '#22c55e' : b.hp > 45 ? '#f59e0b' : '#ef4444'} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}

      {/* Bullet Tracers */}
      {tracersRef.current.map((t) => {
        const mid = t.from.clone().add(t.to).multiplyScalar(0.5);
        const len = Math.max(0.2, t.from.distanceTo(t.to));
        const quat = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          t.to.clone().sub(t.from).normalize()
        );
        return (
          <mesh key={t.id} position={mid} quaternion={quat}>
            <cylinderGeometry args={[0.024, 0.024, len, 4]} />
            <meshBasicMaterial color={t.color} transparent opacity={0.92} />
          </mesh>
        );
      })}

      {/* Bullet Impact Sparks */}
      {sparksRef.current.map((s) => (
        <mesh key={s.id} position={s.pos}>
          <sphereGeometry args={[0.16, 6, 6]} />
          <meshBasicMaterial color={s.color} transparent opacity={0.88} />
        </mesh>
      ))}
    </group>
  );
}
