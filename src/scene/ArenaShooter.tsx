import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { RemotePlayer } from '../net/multiplayer';
import { ARENA_WEAPONS, arenaState, pushDamagePopup, pushKillFeed, resetArenaWeapons, TeamId } from '../utils/arenaState';
import { ride } from '../utils/rideState';

interface ArenaBot {
  id: number;
  name: string;
  team: 'alpha' | 'bravo';
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  angle: number;
  speed: number;
  radius: number;
  shootCd: number;
  respawnTimer: number;
  flashHit: number;
  weaponIdx: number;
  slapMarkTimer: number;
}

interface WeaponDrop {
  id: number;
  x: number;
  z: number;
  weaponIdx: number;
  born: number;
}

/** Realistic gravity-driven blood droplets / dust puffs / slap marks — ZERO laser lines! */
interface ImpactParticle {
  id: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  born: number;
  life: number;
  color: string;
  size: number;
  gravity: number;
}

const CONTAINERS: { x: number; z: number; w: number; h: number; d: number; rot: number; color: string }[] = [
  { x: -13.5, z: -2.5, w: 2.6, h: 2.7, d: 6.8, rot: 0.05, color: '#2b4f6f' }, // Blue steel container
  { x: 13.5, z: -1.5, w: 2.6, h: 2.7, d: 6.8, rot: -0.05, color: '#7a3f28' }, // Rust shipping container
  { x: -8.5, z: 13.0, w: 5.4, h: 2.5, d: 2.5, rot: -0.08, color: '#3b4f3a' }, // Olive flank container
  { x: 8.5, z: 13.0, w: 5.4, h: 2.5, d: 2.5, rot: 0.08, color: '#374151' }
];

const INITIAL_BOTS: ArenaBot[] = [
  { id: 1, name: 'Bravo-01', team: 'bravo', x: -8, z: -8, hp: 100, maxHp: 100, angle: 0.2, speed: 0.72, radius: 11.5, shootCd: 1.8, respawnTimer: 0, flashHit: 0, weaponIdx: 1, slapMarkTimer: 0 },
  { id: 2, name: 'Bravo-02', team: 'bravo', x: 9, z: -7, hp: 100, maxHp: 100, angle: 1.7, speed: 0.84, radius: 12.5, shootCd: 2.1, respawnTimer: 0, flashHit: 0, weaponIdx: 2, slapMarkTimer: 0 },
  { id: 3, name: 'Bravo-03', team: 'bravo', x: 0, z: -14, hp: 100, maxHp: 100, angle: 2.6, speed: 0.65, radius: 13.5, shootCd: 2.3, respawnTimer: 0, flashHit: 0, weaponIdx: 3, slapMarkTimer: 0 },
  { id: 4, name: 'Bravo-04', team: 'bravo', x: 10, z: 6, hp: 100, maxHp: 100, angle: 4.2, speed: 0.88, radius: 9.8, shootCd: 1.9, respawnTimer: 0, flashHit: 0, weaponIdx: 1, slapMarkTimer: 0 },
  { id: 5, name: 'Alpha-02', team: 'alpha', x: -6, z: 9, hp: 100, maxHp: 100, angle: 3.1, speed: 0.76, radius: 10.2, shootCd: 1.9, respawnTimer: 0, flashHit: 0, weaponIdx: 1, slapMarkTimer: 0 },
  { id: 6, name: 'Alpha-03', team: 'alpha', x: 5, z: 5, hp: 100, maxHp: 100, angle: 5.0, speed: 0.68, radius: 8.8, shootCd: 2.2, respawnTimer: 0, flashHit: 0, weaponIdx: 2, slapMarkTimer: 0 }
];

export function ArenaShooter({
  team,
  remotePlayers,
  onKill,
  onPlayerHit,
  onPickup,
  onRemoteHit
}: {
  team: TeamId;
  remotePlayers: Map<string, RemotePlayer>;
  onKill: (rewardNpr: number, rewardXp: number, weapon: string) => void;
  onPlayerHit: (dmg: number, attacker: string) => void;
  onPickup?: (label: string) => void;
  onRemoteHit?: (targetId: string, kind: 'punch' | 'kick') => void;
}) {
  const { camera } = useThree();
  const botsRef = useRef<ArenaBot[]>(INITIAL_BOTS.map((b) => ({ ...b })));
  const botGroups = useRef<(THREE.Group | null)[]>([]);
  const dropsRef = useRef<WeaponDrop[]>([]);
  const particlesRef = useRef<ImpactParticle[]>([]);
  const seq = useRef(0);
  const lastShot = useRef(0);
  const firing = useRef(false);
  const flashRef = useRef<THREE.PointLight>(null);
  const flashTimer = useRef(0);
  const [, force] = useState(0);

  useEffect(() => {
    arenaState.active = true;
    arenaState.team = team;
    arenaState.matchLeftSec = 600;
    resetArenaWeapons();
    return () => {
      arenaState.active = false;
      arenaState.ads = false;
      arenaState.aimPitch = 0;
      arenaState.respawnLeftSec = 0;
      arenaState.dropsNearPrompt = '';
    };
  }, [team]);

  const spawnBloodBurst = (pos: THREE.Vector3, dir: THREE.Vector3, isHead: boolean) => {
    const now = performance.now() / 1000;
    const count = isHead ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const spray = new THREE.Vector3(
        dir.x * 1.4 + (Math.random() - 0.5) * 3.8,
        Math.random() * 2.6 + (isHead ? 1.0 : 0.4),
        dir.z * 1.4 + (Math.random() - 0.5) * 3.8
      );
      particlesRef.current.push({
        id: ++seq.current,
        pos: pos.clone(),
        vel: spray,
        born: now,
        life: 0.42 + Math.random() * 0.35,
        color: i % 3 === 0 ? '#6e0d0d' : '#a81313', // Realistic dark crimson blood tones
        size: isHead ? 0.085 + Math.random() * 0.06 : 0.06 + Math.random() * 0.04,
        gravity: 9.8
      });
    }
  };

  const spawnDustPuff = (pos: THREE.Vector3) => {
    const now = performance.now() / 1000;
    for (let i = 0; i < 6; i++) {
      particlesRef.current.push({
        id: ++seq.current,
        pos: pos.clone(),
        vel: new THREE.Vector3((Math.random() - 0.5) * 2.2, 0.8 + Math.random() * 1.5, (Math.random() - 0.5) * 2.2),
        born: now,
        life: 0.35 + Math.random() * 0.25,
        color: '#a89b82', // Sand/concrete puff
        size: 0.1 + Math.random() * 0.08,
        gravity: 2.0
      });
    }
  };

  const startReload = () => {
    const w = ARENA_WEAPONS[arenaState.weaponIdx];
    if (arenaState.reloading || arenaState.ammo[arenaState.weaponIdx] >= w.magSize) return;
    arenaState.reloading = true;
    arenaState.reloadEndsAt = performance.now() / 1000 + w.reloadSec;
    soundEngine.click(900, 0.08);
  };

  const pickupDrop = (drop: WeaponDrop) => {
    const w = ARENA_WEAPONS[drop.weaponIdx];
    arenaState.weaponIdx = drop.weaponIdx;
    arenaState.ammo[drop.weaponIdx] = w.magSize;
    arenaState.reloading = false;
    soundEngine.chime(880);
    onPickup?.(`Picked up ${w.label} (Full Mag +25% HP)`);
  };

  const performMeleeSlap = (kind: 'punch' | 'kick') => {
    const now = performance.now() / 1000;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    for (const bot of botsRef.current) {
      if (bot.respawnTimer > 0) continue;
      if (arenaState.team !== 'solo' && bot.team === arenaState.team) continue;
      const d = Math.hypot(bot.x - ride.x, bot.z - ride.z);
      if (d > 3.6) continue;
      const dmg = kind === 'kick' ? 38 : 26;
      bot.hp -= dmg;
      bot.flashHit = 0.2;
      bot.slapMarkTimer = 4.5; // Visible crimson handprint/bruise mark stays on target!
      spawnBloodBurst(new THREE.Vector3(bot.x, 1.78, bot.z), fwd, false);
      pushDamagePopup(dmg, kind === 'kick' ? 'chest' : 'head');
      soundEngine.chime(kind === 'kick' ? 190 : 280);
      if (bot.hp <= 0) {
        bot.respawnTimer = 4.0;
        bot.hp = bot.maxHp;
        arenaState.kills += 1;
        pushKillFeed(`You ${kind === 'kick' ? 'KICKED' : 'SLAPPED'} ${bot.name}`, arenaState.team);
        onKill(110, 55, kind === 'kick' ? 'KICK KO' : 'SLAP KO');
      }
      force((n) => n + 1);
      break;
    }
    void now;
  };

  useEffect(() => {
    if (arenaState.active) {
      arenaState.botsEnabled = arenaState.botsEnabled ?? true;
    }
  }, []);

  const fireShot = () => {
    if (arenaState.respawnLeftSec > 0) return;
    if (arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore) return;
    arenaState.shotsFired += 1;
    const now = performance.now() / 1000;
    const wi = arenaState.weaponIdx;
    const w = ARENA_WEAPONS[wi];
    if (arenaState.reloading) return;
    if (arenaState.ammo[wi] <= 0) { startReload(); return; }
    if (now - lastShot.current < w.cooldown) return;
    lastShot.current = now;
    arenaState.ammo[wi] -= 1;
    if (arenaState.ammo[wi] === 0) startReload();

    flashTimer.current = 0.065;
    ride.shake = Math.min(1, ride.shake + (w.id === 'sniper' ? 0.48 : w.id === 'shotgun' ? 0.4 : 0.12));
    arenaState.spreadBloom = Math.min(0.052, arenaState.spreadBloom + (w.id === 'shotgun' ? 0.028 : 0.009));
    arenaState.aimPitch = Math.min(0.58, arenaState.aimPitch + w.recoilPitch * (arenaState.ads ? 0.5 : 1));
    soundEngine.chime(w.pitch + (Math.random() - 0.5) * 24);

    const origin = camera.position.clone();
    const baseDir = new THREE.Vector3();
    camera.getWorldDirection(baseDir);

    const spreadScale = arenaState.ads ? 0.25 : 1.0;
    let killedNow = false;
    let hitAny = false;
    let hitHead = false;

    for (let p = 0; p < w.pellets; p++) {
      const dir = baseDir.clone();
      const s = (w.spread + arenaState.spreadBloom) * spreadScale;
      dir.x += (Math.random() - 0.5) * s;
      dir.y += (Math.random() - 0.5) * s;
      dir.z += (Math.random() - 0.5) * s;
      dir.normalize();

      let bestT = 85;
      let hitBot: ArenaBot | null = null;
      let hitRemote: RemotePlayer | null = null;
      let zone: 'head' | 'chest' | 'limb' = 'chest';

      // Remote players hit zones
      for (const rp of remotePlayers.values()) {
        const head = new THREE.Vector3(rp.x, rp.y + 1.15, rp.z);
        const chest = new THREE.Vector3(rp.x, rp.y + 0.52, rp.z);
        const limb = new THREE.Vector3(rp.x, rp.y - 0.15, rp.z);
        const ph = head.clone().sub(origin).dot(dir);
        if (ph > 0 && ph < bestT && origin.clone().addScaledVector(dir, ph).distanceTo(head) < 0.38) {
          bestT = ph; hitRemote = rp; hitBot = null; zone = 'head'; continue;
        }
        const pc = chest.clone().sub(origin).dot(dir);
        if (pc > 0 && pc < bestT && origin.clone().addScaledVector(dir, pc).distanceTo(chest) < 0.58) {
          bestT = pc; hitRemote = rp; hitBot = null; zone = 'chest'; continue;
        }
        const pl = limb.clone().sub(origin).dot(dir);
        if (pl > 0 && pl < bestT && origin.clone().addScaledVector(dir, pl).distanceTo(limb) < 0.48) {
          bestT = pl; hitRemote = rp; hitBot = null; zone = 'limb';
        }
      }

      // AI bots hit zones
      for (const bot of botsRef.current) {
        if (bot.respawnTimer > 0) continue;
        if (arenaState.team !== 'solo' && bot.team === arenaState.team) continue;
        const head = new THREE.Vector3(bot.x, 1.84, bot.z);
        const chest = new THREE.Vector3(bot.x, 1.24, bot.z);
        const limb = new THREE.Vector3(bot.x, 0.55, bot.z);

        const ph = head.clone().sub(origin).dot(dir);
        if (ph > 0 && ph < bestT && origin.clone().addScaledVector(dir, ph).distanceTo(head) < 0.36) {
          bestT = ph; hitBot = bot; hitRemote = null; zone = 'head'; continue;
        }
        const pc = chest.clone().sub(origin).dot(dir);
        if (pc > 0 && pc < bestT && origin.clone().addScaledVector(dir, pc).distanceTo(chest) < 0.56) {
          bestT = pc; hitBot = bot; hitRemote = null; zone = 'chest'; continue;
        }
        const pl = limb.clone().sub(origin).dot(dir);
        if (pl > 0 && pl < bestT && origin.clone().addScaledVector(dir, pl).distanceTo(limb) < 0.46) {
          bestT = pl; hitBot = bot; hitRemote = null; zone = 'limb';
        }
      }

      const mult = zone === 'head' ? 2.1 : zone === 'chest' ? 1.0 : 0.72;
      const dmg = Math.round(w.damage * mult);
      const hitPos = origin.clone().addScaledVector(dir, bestT);

      if (hitRemote) {
        hitAny = true;
        arenaState.shotsHit += 1;
        if (zone === 'head') { hitHead = true; arenaState.headshots += 1; }
        spawnBloodBurst(hitPos, dir, zone === 'head');
        pushDamagePopup(dmg, zone);
        pushKillFeed(`You ${zone === 'head' ? '★ HS' : '▸'} ${hitRemote.name} (${w.label})`, arenaState.team);
        onRemoteHit?.(hitRemote.id, zone === 'head' ? 'kick' : 'punch');
        if (zone === 'head') onKill(45, 25, `${w.label} HEADSHOT`);
      } else if (hitBot) {
        hitAny = true;
        arenaState.shotsHit += 1;
        if (zone === 'head') { hitHead = true; arenaState.headshots += 1; }
        hitBot.hp -= dmg;
        hitBot.flashHit = 0.16;
        spawnBloodBurst(hitPos, dir, zone === 'head');
        pushDamagePopup(dmg, zone);
        if (hitBot.hp <= 0) {
          dropsRef.current.push({ id: ++seq.current, x: hitBot.x, z: hitBot.z, weaponIdx: hitBot.weaponIdx, born: now });
          if (dropsRef.current.length > 8) dropsRef.current.shift();
          hitBot.respawnTimer = 4.0;
          hitBot.hp = hitBot.maxHp;
          hitBot.slapMarkTimer = 0;
          killedNow = true;
          arenaState.kills += 1;
          arenaState.streak += 1;
          if (arenaState.team === 'alpha') arenaState.alphaScore += 1;
          if (arenaState.team === 'bravo') arenaState.bravoScore += 1;
          pushKillFeed(`You ${zone === 'head' ? '★ HS' : '▸'} ${hitBot.name} (${w.label})`, arenaState.team);
          onKill(zone === 'head' ? 140 : 95, zone === 'head' ? 70 : 45, zone === 'head' ? `${w.label} HEADSHOT` : w.label);
        }
      } else if (dir.y < -0.02) {
        const tG = -origin.y / dir.y;
        if (tG > 0.5 && tG < 85) {
          spawnDustPuff(origin.clone().addScaledVector(dir, tG).add(new THREE.Vector3(0, 0.08, 0)));
        }
      }
    }

    if (hitAny) {
      arenaState.hitAt = now;
      soundEngine.chime(killedNow ? 1240 : hitHead ? 1080 : 880);
    }
    if (killedNow) arenaState.killAt = now;
    force((n) => n + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        arenaState.weaponIdx = Number(e.key) - 1;
        arenaState.reloading = false;
        soundEngine.click(1200, 0.05);
      }
      if (k === 'q') { arenaState.weaponIdx = (arenaState.weaponIdx + 1) % ARENA_WEAPONS.length; arenaState.reloading = false; }
      if (k === 'v') startReload();
      if (k === 'j') performMeleeSlap('punch');
      if (k === 'k') performMeleeSlap('kick');
      if (k === 'f') {
        const idx = dropsRef.current.findIndex((d) => Math.hypot(d.x - ride.x, d.z - ride.z) < 3.0);
        if (idx >= 0) {
          const [picked] = dropsRef.current.splice(idx, 1);
          pickupDrop(picked);
          force((n) => n + 1);
        }
      }
    };
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS') return;
      if (e.button === 0) { firing.current = true; fireShot(); }
      else if (e.button === 2) { arenaState.ads = true; }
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

    arenaState.matchLeftSec = Math.max(0, arenaState.matchLeftSec - dt);
    if (arenaState.respawnLeftSec > 0) {
      arenaState.respawnLeftSec = Math.max(0, arenaState.respawnLeftSec - dt);
      if (arenaState.respawnLeftSec === 0) {
        window.dispatchEvent(new CustomEvent('yatra:teleport', { detail: { x: 0, z: 14 } }));
        resetArenaWeapons();
      }
    }
    if (Math.random() < 0.04) arenaState.pingMs = 15 + Math.floor(Math.random() * 10);

    const nearDrop = dropsRef.current.find((d) => Math.hypot(d.x - ride.x, d.z - ride.z) < 3.0);
    arenaState.dropsNearPrompt = nearDrop ? `[F] Pick up ${ARENA_WEAPONS[nearDrop.weaponIdx].label}` : '';
    const touchIdx = dropsRef.current.findIndex((d) => Math.hypot(d.x - ride.x, d.z - ride.z) < 1.5);
    if (touchIdx >= 0) {
      const [picked] = dropsRef.current.splice(touchIdx, 1);
      pickupDrop(picked);
      force((n) => n + 1);
    }

    if (arenaState.reloading && now >= arenaState.reloadEndsAt) {
      arenaState.reloading = false;
      arenaState.ammo[arenaState.weaponIdx] = ARENA_WEAPONS[arenaState.weaponIdx].magSize;
      soundEngine.click(1450, 0.07);
    }
    if (firing.current && ARENA_WEAPONS[arenaState.weaponIdx].auto) fireShot();
    arenaState.spreadBloom = Math.max(0, arenaState.spreadBloom - dt * 0.1);

    if (flashRef.current) {
      flashTimer.current = Math.max(0, flashTimer.current - dt);
      flashRef.current.position.copy(camera.position);
      flashRef.current.intensity = flashTimer.current > 0 ? 22 : 0;
    }

    // Update gravity-driven blood & dust particles
    const alive: ImpactParticle[] = [];
    for (const pt of particlesRef.current) {
      if (now - pt.born < pt.life) {
        pt.vel.y -= pt.gravity * dt;
        pt.pos.addScaledVector(pt.vel, dt);
        if (pt.pos.y < 0.04) { pt.pos.y = 0.04; pt.vel.multiplyScalar(0.3); }
        alive.push(pt);
      }
    }
    if (alive.length !== particlesRef.current.length || alive.length > 0) {
      particlesRef.current = alive;
      force((n) => n + 1);
    }

    // Update TDM bots (skip if Bots OFF!)
    botsRef.current.forEach((b, i) => {
      const g = botGroups.current[i];
      if (!arenaState.botsEnabled || b.respawnTimer > 0) {
        if (b.respawnTimer > 0) b.respawnTimer = Math.max(0, b.respawnTimer - dt);
        if (g) g.visible = false;
        return;
      }
      if (g) g.visible = true;
      b.flashHit = Math.max(0, b.flashHit - dt);
      b.slapMarkTimer = Math.max(0, b.slapMarkTimer - dt);
      b.angle += b.speed * dt * 0.44;
      b.x = Math.cos(b.angle) * b.radius;
      b.z = Math.sin(b.angle) * b.radius;
      if (g) {
        g.position.set(b.x, 0, b.z);
        g.rotation.y = Math.atan2(ride.x - b.x, ride.z - b.z);
      }

      const isEnemy = arenaState.team === 'solo' || b.team !== arenaState.team;
      if (isEnemy && arenaState.respawnLeftSec <= 0) {
        b.shootCd -= dt;
        if (b.shootCd <= 0) {
          b.shootCd = 2.6 + Math.random() * 2.0;
          if (Math.hypot(ride.x - b.x, ride.z - b.z) < 34 && Math.random() < 0.34) {
            arenaState.damageFlashAt = now;
            soundEngine.chime(210);
            onPlayerHit(7 + Math.floor(Math.random() * 7), b.name);
          }
        }
      }
    });
  });

  return (
    <group name="standalone-tdm-warehouse">
      <pointLight ref={flashRef} color="#ffd166" distance={20} decay={2} intensity={0} />

      {/* Ground Collider & Expansive Realistic Battlefield Terrain */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[120, 0.25, 120]} position={[0, -0.25, 0]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[240, 240]} />
          <meshStandardMaterial color="#736c58" roughness={0.98} />
        </mesh>
      </RigidBody>

      {/* Arena Inner Gravel / Concrete Pad */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <planeGeometry args={[42, 42]} />
        <meshStandardMaterial color="#85765f" roughness={0.95} />
      </mesh>

      {/* Distant Mountain Ridges around the Arena (matching PUBG Warehouse horizon) */}
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        const r = 82 + (i % 3) * 14;
        return (
          <mesh key={`mtn-${i}`} position={[Math.cos(a) * r, 10 + (i % 3) * 6, Math.sin(a) * r]} rotation={[0, -a, 0]}>
            <coneGeometry args={[28 + (i % 2) * 12, 26 + (i % 3) * 14, 6]} />
            <meshStandardMaterial color="#6e6b5c" roughness={0.98} />
          </mesh>
        );
      })}

      {/* Center Corrugated Steel Warehouse Barn (Matching Image 2 & 3) */}
      <group position={[0, 0, -5]}>
        <mesh position={[-6.8, 3.0, 0]} castShadow receiveShadow><boxGeometry args={[0.45, 6.0, 10.5]} /><meshStandardMaterial color="#6b7265" roughness={0.85} metalness={0.25} /></mesh>
        <mesh position={[6.8, 3.0, 0]} castShadow receiveShadow><boxGeometry args={[0.45, 6.0, 10.5]} /><meshStandardMaterial color="#6b7265" roughness={0.85} metalness={0.25} /></mesh>
        {/* Pitched warehouse roof */}
        <mesh position={[-3.6, 6.8, 0]} rotation={[0, 0, 0.25]} castShadow><boxGeometry args={[7.8, 0.3, 11.2]} /><meshStandardMaterial color="#4e544a" roughness={0.78} metalness={0.35} /></mesh>
        <mesh position={[3.6, 6.8, 0]} rotation={[0, 0, -0.25]} castShadow><boxGeometry args={[7.8, 0.3, 11.2]} /><meshStandardMaterial color="#4e544a" roughness={0.78} metalness={0.35} /></mesh>
        {/* Open steel doorway headers */}
        <mesh position={[0, 5.2, 5.1]} castShadow><boxGeometry args={[14.0, 1.6, 0.4]} /><meshStandardMaterial color="#787163" roughness={0.82} /></mesh>
        <mesh position={[0, 5.2, -5.1]} castShadow><boxGeometry args={[14.0, 1.6, 0.4]} /><meshStandardMaterial color="#787163" roughness={0.82} /></mesh>
      </group>

      {/* Stacked Timber Log Pile (Matching Image 3) */}
      <group position={[11.2, 0, -9.5]}>
        {[0, 1, 2].map((row) =>
          Array.from({ length: 4 - row }, (_, col) => (
            <mesh key={`log-${row}-${col}`} position={[0, 0.28 + row * 0.48, -0.9 + col * 0.56 + row * 0.28]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.25, 0.25, 4.2, 12]} />
              <meshStandardMaterial color="#7c5636" roughness={0.94} />
            </mesh>
          ))
        )}
      </group>

      {/* Wooden Flanking Ramp (Matching Image 1 & 2) */}
      <mesh position={[-8.8, 0.85, 4.2]} rotation={[0.32, 0.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.6, 0.2, 5.2]} />
        <meshStandardMaterial color="#8d6b43" roughness={0.92} />
      </mesh>

      {/* Perimeter Concrete Walls */}
      {[[0, -21, 42.8, 0.8], [0, 21, 42.8, 0.8], [-21, 0, 0.8, 42.8], [21, 0, 0.8, 42.8]].map(([wx, wz, ww, wd], i) => (
        <mesh key={`wall-${i}`} position={[wx, 2.0, wz]} castShadow receiveShadow>
          <boxGeometry args={[ww, 4.0, wd]} />
          <meshStandardMaterial color="#6e6a62" roughness={0.9} />
        </mesh>
      ))}

      {/* Ribbed Shipping Containers */}
      {CONTAINERS.map((c, i) => (
        <group key={`cont-${i}`} position={[c.x, c.h / 2, c.z]} rotation={[0, c.rot, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[c.w, c.h, c.d]} />
            <meshStandardMaterial color={c.color} roughness={0.6} metalness={0.4} />
          </mesh>
          {Array.from({ length: 7 }, (_, ri) => (
            <mesh key={ri} position={[0, 0, -c.d * 0.42 + ri * (c.d * 0.14)]}>
              <boxGeometry args={[c.w + 0.08, c.h - 0.18, 0.14]} />
              <meshStandardMaterial color={c.color} roughness={0.5} metalness={0.48} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Oil Drums & Supply Crates */}
      {[[-10.2, 0.5, '#1d4ed8'], [-10.2, 1.4, '#8b261d'], [10.4, 2.4, '#1d4ed8'], [10.4, 3.3, '#c2711c']].map(([dx, dz, col], i) => (
        <mesh key={`drm-${i}`} position={[dx as number, 0.52, dz as number]} castShadow receiveShadow>
          <cylinderGeometry args={[0.34, 0.34, 1.04, 16]} />
          <meshStandardMaterial color={col as string} metalness={0.55} roughness={0.45} />
        </mesh>
      ))}

      {/* Dropped Loot Weapon Crates */}
      {dropsRef.current.map((d) => {
        const w = ARENA_WEAPONS[d.weaponIdx];
        return (
          <group key={`drop-${d.id}`} position={[d.x, 0.22, d.z]}>
            <mesh castShadow><boxGeometry args={[0.75, 0.36, 0.42]} /><meshStandardMaterial color={w.color} emissive={w.color} emissiveIntensity={0.45} /></mesh>
            <mesh position={[0, 1.2, 0]}><cylinderGeometry args={[0.05, 0.18, 2.2, 10, 1, true]} /><meshBasicMaterial color={w.color} transparent opacity={0.28} depthWrite={false} side={THREE.DoubleSide} /></mesh>
          </group>
        );
      })}

      {/* TDM Bots with Armored Vests, Helmets, Backpacks & Hit/Slap Bruise Marks */}
      {botsRef.current.map((b, i) => {
        const isAlly = arenaState.team !== 'solo' && b.team === arenaState.team;
        const suit = b.flashHit > 0 ? '#991b1b' : b.team === 'alpha' ? '#7f1d1d' : '#1e3a8a';
        return (
          <group key={b.id} ref={(el) => { botGroups.current[i] = el; }} position={[b.x, 0, b.z]}>
            <mesh position={[0, 0.95, 0]} castShadow><capsuleGeometry args={[0.31, 0.92, 6, 12]} /><meshStandardMaterial color={suit} roughness={0.55} /></mesh>
            <mesh position={[0, 1.24, 0]} castShadow><boxGeometry args={[0.62, 0.52, 0.42]} /><meshStandardMaterial color="#27272a" roughness={0.7} /></mesh>
            <mesh position={[0, 1.26, -0.28]} castShadow><boxGeometry args={[0.42, 0.55, 0.2]} /><meshStandardMaterial color="#44403c" roughness={0.85} /></mesh>
            <mesh position={[0, 1.84, 0]} castShadow><sphereGeometry args={[0.25, 12, 10]} /><meshStandardMaterial color={isAlly ? '#166534' : '#1f2937'} roughness={0.38} metalness={0.45} /></mesh>
            {/* Visible crimson hand-slap bruise mark when slapped/punched */}
            {b.slapMarkTimer > 0 && (
              <mesh position={[0.16, 1.82, 0.2]}>
                <circleGeometry args={[0.11, 10]} />
                <meshBasicMaterial color="#dc2626" transparent opacity={0.88} side={THREE.DoubleSide} />
              </mesh>
            )}
            <mesh position={[0.3, 1.18, 0.36]}><boxGeometry args={[0.08, 0.1, 0.72]} /><meshStandardMaterial color="#0f172a" metalness={0.75} /></mesh>
            <mesh position={[0, 2.34, 0]}><planeGeometry args={[1.05 * Math.max(0.08, b.hp / b.maxHp), 0.13]} /><meshBasicMaterial color={isAlly ? '#22c55e' : b.hp > 45 ? '#f59e0b' : '#ef4444'} side={THREE.DoubleSide} /></mesh>
          </group>
        );
      })}

      {/* Realistic Blood Splatter & Dust Puff Particles (NO Laser Lines!) */}
      {particlesRef.current.map((pt) => (
        <mesh key={pt.id} position={pt.pos}>
          <sphereGeometry args={[pt.size, 6, 6]} />
          <meshBasicMaterial color={pt.color} transparent opacity={Math.max(0, 1 - (performance.now() / 1000 - pt.born) / pt.life)} />
        </mesh>
      ))}
    </group>
  );
}
