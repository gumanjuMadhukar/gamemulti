import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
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
}

interface WeaponDrop {
  id: number;
  x: number;
  z: number;
  weaponIdx: number;
  born: number;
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
  scale: number;
}

/** PUBG Warehouse-style shipping containers & concrete cover */
const CONTAINERS: { x: number; z: number; w: number; h: number; d: number; rot: number; color: string }[] = [
  { x: -10.5, z: -3.5, w: 2.5, h: 2.6, d: 6.2, rot: 0.12, color: '#1d4ed8' }, // Blue flanking container
  { x: 10.5, z: -2.0, w: 2.5, h: 2.6, d: 6.2, rot: -0.1, color: '#9a3412' }, // Rust-orange container
  { x: -1.5, z: -10.5, w: 6.0, h: 2.5, d: 2.4, rot: 0.04, color: '#3f6212' }, // Olive center container
  { x: -6.5, z: 12.5, w: 4.8, h: 2.4, d: 2.3, rot: -0.15, color: '#334155' },
  { x: 7.5, z: 12.0, w: 4.8, h: 2.4, d: 2.3, rot: 0.2, color: '#1e3a8a' }
];

const LOW_COVERS: { x: number; z: number; w: number; h: number; d: number; rot: number }[] = [
  { x: -4.2, z: -1.5, w: 2.6, h: 1.2, d: 0.8, rot: 0.2 },
  { x: 4.4, z: -1.0, w: 2.6, h: 1.2, d: 0.8, rot: -0.25 },
  { x: 0, z: 5.5, w: 3.4, h: 1.15, d: 0.85, rot: 0 },
  { x: -5.5, z: 6.5, w: 2.4, h: 1.2, d: 0.8, rot: 0.8 },
  { x: 5.8, z: 6.5, w: 2.4, h: 1.2, d: 0.8, rot: -0.8 }
];

const INITIAL_BOTS: ArenaBot[] = [
  { id: 1, name: 'Bravo-01', team: 'bravo', x: -8, z: -7, hp: 100, maxHp: 100, angle: 0.2, speed: 0.72, radius: 11.5, shootCd: 1.4, respawnTimer: 0, flashHit: 0, weaponIdx: 1 },
  { id: 2, name: 'Bravo-02', team: 'bravo', x: 9, z: -8, hp: 100, maxHp: 100, angle: 1.7, speed: 0.86, radius: 13, shootCd: 1.8, respawnTimer: 0, flashHit: 0, weaponIdx: 2 },
  { id: 3, name: 'Bravo-03', team: 'bravo', x: 0, z: -13, hp: 100, maxHp: 100, angle: 2.6, speed: 0.65, radius: 14, shootCd: 2.1, respawnTimer: 0, flashHit: 0, weaponIdx: 3 },
  { id: 4, name: 'Bravo-04', team: 'bravo', x: 10, z: 8, hp: 100, maxHp: 100, angle: 4.2, speed: 0.9, radius: 9.8, shootCd: 1.7, respawnTimer: 0, flashHit: 0, weaponIdx: 1 },
  { id: 5, name: 'Alpha-02', team: 'alpha', x: -6, z: 9, hp: 100, maxHp: 100, angle: 3.1, speed: 0.76, radius: 10.5, shootCd: 1.8, respawnTimer: 0, flashHit: 0, weaponIdx: 1 },
  { id: 6, name: 'Alpha-03', team: 'alpha', x: 5, z: 4, hp: 100, maxHp: 100, angle: 5.0, speed: 0.68, radius: 8.8, shootCd: 2.2, respawnTimer: 0, flashHit: 0, weaponIdx: 2 }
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
    onPickup?.(`Picked up ${w.label} (Full Mag +25 HP)`);
  };

  const fireShot = () => {
    if (arenaState.respawnLeftSec > 0) return;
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

    flashTimer.current = 0.07;
    ride.shake = Math.min(1, ride.shake + (w.id === 'sniper' ? 0.48 : w.id === 'shotgun' ? 0.42 : 0.13));
    arenaState.spreadBloom = Math.min(0.055, arenaState.spreadBloom + (w.id === 'shotgun' ? 0.03 : 0.01));
    arenaState.aimPitch = Math.min(0.58, arenaState.aimPitch + w.recoilPitch * (arenaState.ads ? 0.52 : 1));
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

      const end = origin.clone().addScaledVector(dir, 85);
      let bestT = 85;
      let hitBot: ArenaBot | null = null;
      let hitRemote: RemotePlayer | null = null;
      let zone: 'head' | 'chest' | 'limb' = 'chest';

      // Check real remote multiplayer players (head / chest / limb zones)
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

      // Check AI TDM bots (head / chest / limb zones)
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

      if (hitRemote) {
        hitAny = true;
        if (zone === 'head') hitHead = true;
        end.copy(origin).addScaledVector(dir, bestT);
        sparksRef.current.push({
          id: ++seq.current, pos: end.clone(), born: now,
          color: zone === 'head' ? '#ff2a2a' : '#fde047', scale: zone === 'head' ? 0.28 : 0.16
        });
        pushDamagePopup(dmg, zone);
        pushKillFeed(`You ${zone === 'head' ? '★ HS' : '▸'} ${hitRemote.name} (${w.label})`, arenaState.team);
        onRemoteHit?.(hitRemote.id, zone === 'head' ? 'kick' : 'punch');
        if (zone === 'head') onKill(45, 25, `${w.label} HEADSHOT`);
      } else if (hitBot) {
        hitAny = true;
        if (zone === 'head') hitHead = true;
        end.copy(origin).addScaledVector(dir, bestT);
        hitBot.hp -= dmg;
        hitBot.flashHit = 0.14;
        pushDamagePopup(dmg, zone);
        sparksRef.current.push({
          id: ++seq.current, pos: end.clone(), born: now,
          color: zone === 'head' ? '#ff2a2a' : zone === 'chest' ? '#fb923c' : '#fde047',
          scale: zone === 'head' ? 0.3 : 0.16
        });
        if (hitBot.hp <= 0) {
          // Drop opponent's weapon crate on the ground so the player can pick it up!
          dropsRef.current.push({
            id: ++seq.current,
            x: hitBot.x,
            z: hitBot.z,
            weaponIdx: hitBot.weaponIdx,
            born: now
          });
          if (dropsRef.current.length > 8) dropsRef.current.shift();

          hitBot.respawnTimer = 4.0;
          hitBot.hp = hitBot.maxHp;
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
          end.copy(origin).addScaledVector(dir, tG);
          sparksRef.current.push({ id: ++seq.current, pos: end.clone().add(new THREE.Vector3(0, 0.08, 0)), born: now, color: '#cbd5e1', scale: 0.13 });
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
      soundEngine.chime(killedNow ? 1240 : hitHead ? 1080 : 880);
    }
    if (killedNow) arenaState.killAt = now;
    force((n) => n + 1);
  };

  // Controls: 1/2/3/4/Q weapons, V reload, F pick up dropped gun, LMB fire, RMB ADS zoom
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        arenaState.weaponIdx = Number(e.key) - 1;
        arenaState.reloading = false;
        soundEngine.click(1200, 0.05);
      }
      if (k === 'q') {
        arenaState.weaponIdx = (arenaState.weaponIdx + 1) % ARENA_WEAPONS.length;
        arenaState.reloading = false;
        soundEngine.click(1200, 0.05);
      }
      if (k === 'v') startReload();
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
        window.dispatchEvent(new CustomEvent('yatra:teleport', { detail: { x: 0, z: 8 } }));
        resetArenaWeapons();
      }
    }

    // Subtle realistic ping fluctuation around 16-24 ms
    if (Math.random() < 0.04) {
      arenaState.pingMs = 15 + Math.floor(Math.random() * 11);
    }

    // Check dropped weapon proximity for auto-pickup prompt
    const nearDrop = dropsRef.current.find((d) => Math.hypot(d.x - ride.x, d.z - ride.z) < 3.0);
    arenaState.dropsNearPrompt = nearDrop ? `[F] Pick up ${ARENA_WEAPONS[nearDrop.weaponIdx].label}` : '';

    // Auto-pickup when walking straight over a dropped crate within 1.5m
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

    if (firing.current && ARENA_WEAPONS[arenaState.weaponIdx].auto) {
      fireShot();
    }

    arenaState.spreadBloom = Math.max(0, arenaState.spreadBloom - dt * 0.1);

    if (flashRef.current) {
      flashTimer.current = Math.max(0, flashTimer.current - dt);
      flashRef.current.position.copy(camera.position);
      flashRef.current.intensity = flashTimer.current > 0 ? 22 : 0;
    }

    // Bot patrol, respawn, and incoming enemy fire
    botsRef.current.forEach((b, i) => {
      const g = botGroups.current[i];
      if (b.respawnTimer > 0) {
        b.respawnTimer = Math.max(0, b.respawnTimer - dt);
        if (g) g.visible = false;
        return;
      }
      if (g) g.visible = true;
      b.flashHit = Math.max(0, b.flashHit - dt);
      b.angle += b.speed * dt * 0.44;
      b.x = Math.cos(b.angle) * b.radius;
      b.z = 2 + Math.sin(b.angle) * b.radius;

      if (g) {
        g.position.set(b.x, 0, b.z);
        g.rotation.y = Math.atan2(ride.x - b.x, ride.z - b.z);
      }

      const isEnemy = arenaState.team === 'solo' || b.team !== arenaState.team;
      if (isEnemy && arenaState.respawnLeftSec <= 0) {
        b.shootCd -= dt;
        if (b.shootCd <= 0) {
          b.shootCd = 2.4 + Math.random() * 2.0;
          if (Math.hypot(ride.x - b.x, ride.z - b.z) < 34) {
            tracersRef.current.push({
              id: ++seq.current,
              from: new THREE.Vector3(b.x, 1.45, b.z),
              to: new THREE.Vector3(ride.x + (Math.random() - 0.5) * 1.2, 1.25, ride.z + (Math.random() - 0.5) * 1.2),
              born: now,
              color: b.team === 'bravo' ? '#60a5fa' : '#f87171'
            });
            if (Math.random() < 0.34) {
              arenaState.damageFlashAt = now;
              onPlayerHit(7 + Math.floor(Math.random() * 7), b.name);
            }
          }
        }
      }
    });

    const prevT = tracersRef.current.length;
    const prevS = sparksRef.current.length;
    tracersRef.current = tracersRef.current.filter((t) => now - t.born < 0.14);
    sparksRef.current = sparksRef.current.filter((s) => now - s.born < 0.3);
    if (tracersRef.current.length !== prevT || sparksRef.current.length !== prevS) force((n) => n + 1);
  });

  return (
    <group name="arena-shooter-tdm">
      <pointLight ref={flashRef} color="#ffd166" distance={20} decay={2} intensity={0} />

      {/* Dedicated PUBG Warehouse / 1v1 Arena Battlefield Compound */}
      {/* Packed-dirt & tactical concrete floor pad */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[38, 38]} />
        <meshStandardMaterial color="#8f7e65" roughness={0.96} />
      </mesh>
      {/* Concrete center runway lane */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[6.2, 36]} />
        <meshStandardMaterial color="#6e6b64" roughness={0.92} />
      </mesh>
      {/* Perimeter concrete walls enclosing the 38m x 38m arena */}
      {[[0, -19, 38.6, 0.8], [0, 19, 38.6, 0.8], [-19, 0, 0.8, 38.6], [19, 0, 0.8, 38.6]].map(([wx, wz, ww, wd], i) => (
        <group key={`wall-${i}`} position={[wx, 1.85, wz]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[ww, 3.7, wd]} />
            <meshStandardMaterial color="#6b6862" roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.78, 0]}>
            <boxGeometry args={[ww + 0.06, 0.22, wd + 0.06]} />
            <meshStandardMaterial color="#ca8a04" roughness={0.6} />
          </mesh>
        </group>
      ))}
      {/* 4 Corner Guard Towers with Floodlight Masts */}
      {[[-17.2, -17.2], [17.2, -17.2], [-17.2, 17.2], [17.2, 17.2]].map(([tx, tz], i) => (
        <group key={`twr-${i}`} position={[tx, 0, tz]}>
          <mesh position={[0, 3.4, 0]} castShadow>
            <boxGeometry args={[2.6, 6.8, 2.6]} />
            <meshStandardMaterial color="#4b5563" roughness={0.82} />
          </mesh>
          <mesh position={[0, 7.1, 0]}>
            <boxGeometry args={[3.4, 0.5, 3.4]} />
            <meshStandardMaterial color="#334155" metalness={0.5} />
          </mesh>
          <mesh position={[0, 8.6, 0]}>
            <cylinderGeometry args={[0.1, 0.14, 3.0, 8]} />
            <meshStandardMaterial color="#1f2937" metalness={0.7} />
          </mesh>
          <mesh position={[0, 10.1, 0]}>
            <boxGeometry args={[1.3, 0.45, 0.35]} />
            <meshStandardMaterial color="#fff8e1" emissive="#ffe599" emissiveIntensity={1.6} />
          </mesh>
        </group>
      ))}

      {/* Ribbed Shipping Containers (PUBG Warehouse flanking lanes) */}
      {CONTAINERS.map((c, i) => (
        <group key={`cont-${i}`} position={[c.x, c.h / 2, c.z]} rotation={[0, c.rot, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[c.w, c.h, c.d]} />
            <meshStandardMaterial color={c.color} roughness={0.58} metalness={0.42} />
          </mesh>
          {/* Steel vertical corrugation ribs for realistic container look */}
          {Array.from({ length: 7 }, (_, ri) => (
            <mesh key={ri} position={[0, 0, -c.d * 0.42 + ri * (c.d * 0.14)]}>
              <boxGeometry args={[c.w + 0.08, c.h - 0.18, 0.14]} />
              <meshStandardMaterial color={c.color} roughness={0.5} metalness={0.5} />
            </mesh>
          ))}
          <mesh position={[0, c.h * 0.46, 0]}>
            <boxGeometry args={[c.w + 0.1, 0.16, c.d + 0.1]} />
            <meshStandardMaterial color="#1e293b" roughness={0.68} />
          </mesh>
        </group>
      ))}

      {/* Oil Drum Stacks & Wooden Supply Crates */}
      {[[-8.2, -0.5, '#1d4ed8'], [-8.2, 0.5, '#b91c1c'], [8.4, 2.2, '#1d4ed8'], [8.4, 3.2, '#d97706']].map(([dx, dz, col], i) => (
        <mesh key={`drm-${i}`} position={[dx as number, 0.52, dz as number]} castShadow receiveShadow>
          <cylinderGeometry args={[0.34, 0.34, 1.04, 16]} />
          <meshStandardMaterial color={col as string} metalness={0.55} roughness={0.45} />
        </mesh>
      ))}
      {[[-3.4, -7.8], [3.6, -7.2], [-2.2, 9.5], [3.4, 9.0]].map(([cx, cz], i) => (
        <mesh key={`scrt-${i}`} position={[cx, 0.6, cz]} castShadow receiveShadow>
          <boxGeometry args={[1.25, 1.2, 1.25]} />
          <meshStandardMaterial color="#8b6239" roughness={0.9} />
        </mesh>
      ))}

      {/* Low Peeking Cover Barricades */}
      {LOW_COVERS.map((c, i) => (
        <mesh key={`low-${i}`} position={[c.x, c.h / 2, c.z]} rotation={[0, c.rot, 0]} castShadow receiveShadow>
          <boxGeometry args={[c.w, c.h, c.d]} />
          <meshStandardMaterial color="#8c806c" roughness={0.95} />
        </mesh>
      ))}

      {/* Dropped Weapon Loot Crates (Glowing beacon for pickup!) */}
      {dropsRef.current.map((d) => {
        const w = ARENA_WEAPONS[d.weaponIdx];
        return (
          <group key={`drop-${d.id}`} position={[d.x, 0.25, d.z]}>
            <mesh castShadow>
              <boxGeometry args={[0.75, 0.36, 0.42]} />
              <meshStandardMaterial color={w.color} emissive={w.color} emissiveIntensity={0.45} />
            </mesh>
            <mesh position={[0, 1.4, 0]}>
              <cylinderGeometry args={[0.06, 0.22, 2.6, 12, 1, true]} />
              <meshBasicMaterial color={w.color} transparent opacity={0.32} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}

      {/* Alpha vs Bravo TDM Bots with Head/Chest/Limb HP Bars */}
      {botsRef.current.map((b, i) => {
        const isAlly = arenaState.team !== 'solo' && b.team === arenaState.team;
        const suit = b.flashHit > 0 ? '#ffffff' : b.team === 'alpha' ? '#dc2626' : '#2563eb';
        return (
          <group key={b.id} ref={(el) => { botGroups.current[i] = el; }} position={[b.x, 0, b.z]}>
            <mesh position={[0, 0.95, 0]} castShadow>
              <capsuleGeometry args={[0.31, 0.92, 6, 12]} />
              <meshStandardMaterial color={suit} roughness={0.5} />
            </mesh>
            {/* Armored vest chest plate */}
            <mesh position={[0, 1.24, 0]} castShadow>
              <boxGeometry args={[0.62, 0.52, 0.42]} />
              <meshStandardMaterial color={isAlly ? '#166534' : '#1e293b'} roughness={0.6} />
            </mesh>
            {/* Helmet head */}
            <mesh position={[0, 1.84, 0]} castShadow>
              <sphereGeometry args={[0.25, 12, 10]} />
              <meshStandardMaterial color={isAlly ? '#15803d' : '#111827'} roughness={0.35} metalness={0.5} />
            </mesh>
            {/* Weapon silhouette */}
            <mesh position={[0.3, 1.18, 0.36]}>
              <boxGeometry args={[0.08, 0.1, 0.72]} />
              <meshStandardMaterial color="#0f172a" metalness={0.75} />
            </mesh>
            {/* HP bar */}
            <mesh position={[0, 2.34, 0]}>
              <planeGeometry args={[1.05 * Math.max(0.08, b.hp / b.maxHp), 0.13]} />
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

      {/* Hit Sparks */}
      {sparksRef.current.map((s) => (
        <mesh key={s.id} position={s.pos}>
          <sphereGeometry args={[s.scale, 6, 6]} />
          <meshBasicMaterial color={s.color} transparent opacity={0.9} />
        </mesh>
      ))}
    </group>
  );
}
