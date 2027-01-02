import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useTexture } from '@react-three/drei';
import { CuboidCollider, RigidBody, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { radioEngine } from '../audio/radioEngine';
import { soundEngine } from '../audio/soundEngine';
import { voiceChatEngine } from '../audio/voiceChatEngine';
import {
  findTacticalCoverSpot,
  GeneratedBattleMap,
  getBattleMap,
  MapObstacle,
  mapObstacleHits,
  rayHitsMapCover
} from '../data/battleMaps';
import { groundSurface, uvSurface, worldSurface } from '../materials/pbrMaterials';
import { arenaNet, sayArena } from '../net/arenaNet';
import { RemotePlayer } from '../net/multiplayer';
import { addSpot, BEHIND_MS, type Spot, spotAt } from '../net/track';
import { movementSpreadMultiplier, sprayOffsetFor, WALLBANG_MULTIPLIER } from '../utils/ballistics';
import { gameModeManager } from '../utils/gameModeManager';
import { playerMotion } from '../utils/physicsEvents';
import {
  announceKillStreak,
  ARENA_WEAPONS,
  arenaState,
  pochinkiState,
  pushDamagePopup,
  pushKillFeed,
  resetArenaMatch,
  resetArenaWeapons,
  TeamId
} from '../utils/arenaState';
import { prefs } from '../utils/controls';
import { SoldierFigure, SoldierLive, wrapAngle } from '../models/Soldier';
import { ride } from '../utils/rideState';
import { ArenaViewmodel } from './ArenaViewmodel';
import {
  buildingWallHits,
  findDoorPrompt,
  rayHitsBuildingsAndDoors,
  stepDoors,
  toggleNearestDoor
} from './BuildingSystem';
import { noteShadowMover } from './sunShadows';
import { sampleTaumadhiFloor, TAUMADHI_TDM_COVER, TaumadhiSquareScene, taumadhiSolidHit } from './TaumadhiSquareScene';
import { WorldStreamer } from './WorldStreamer';
import { ARENA_LIMIT, arenaSpawn, type BattleMapId } from '../data/battleMaps';

type BotAiState = 'advance' | 'seek_cover' | 'hiding' | 'peek_attack' | 'flank';

interface ArenaBot {
  id: number;
  name: string;
  team: 'alpha' | 'bravo';
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  armor: number;
  ammo: number;
  maxAmmo: number;
  reloadTimer: number;
  medkits: number;
  healTimer: number;
  grenades: number;
  grenadeCd: number;
  state: BotAiState;
  stateTimer: number;
  peekCount: number;
  coverX: number;
  coverZ: number;
  peekX: number;
  peekZ: number;
  hasCover: boolean;
  crouching: boolean;
  lean: number;
  burstLeft: number;
  shootCd: number;
  respawnTimer: number;
  blindTimer: number;
  flashHit: number;
  weaponIdx: number;
  kills: number;
  deaths: number;
  damage: number;
  heading: number;
  /** Where the bot wants to face; the heading turns there smoothly */
  face: number;
  /** Measured velocity in m/s, smoothed, which drives the legs */
  vx: number;
  vz: number;
  /** In a shared match: a real player has this bot's place */
  benched?: boolean;
  /** Where the bot was, as told by the computer that moves it */
  track?: Spot[];
}

/** What the player's body looks like from outside, between two frames */
interface Body { spot: Spot; vx: number; vz: number; flash: number }
/** A soldier stands 1.84 m tall here, and a little over 1.2 m crouched */
const tallness = (rp: RemotePlayer) => ((rp.arena?.[1] ?? 0) & 3 ? 0.66 : 1);
const PER_SIDE = 4;

interface WeaponDrop {
  id: number;
  x: number;
  z: number;
  weaponIdx: number;
  born: number;
}

interface ThrowableObj {
  kind: 'frag' | 'flash';
  fromBot?: boolean;
  /** In a shared match: the bot that threw it, or that it came from another computer, which works out whom it hurts */
  botId?: number;
  relayed?: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
}

interface ImpactParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  born: number;
  life: number;
  color: string;
  size: number;
  gravity: number;
}

interface BulletTracer {
  from: THREE.Vector3;
  to: THREE.Vector3;
  born: number;
  life: number;
  color: string;
}

interface Shockwave {
  pos: THREE.Vector3;
  born: number;
  life: number;
  color: string;
}

function makeInitialBots(map: GeneratedBattleMap): ArenaBot[] {
  const [px, pz] = map.theme.spawnPoints[0];
  const isTdm = gameModeManager.matchMode === 'tdm' || arenaNet.on;
  // Balanced PUBG 4v4 TDM roster: 3 Alpha allies (with You = 4!) vs 4 Bravo enemies across Taumadhi Square!
  const defs: { name: string; team: 'alpha' | 'bravo'; x: number; z: number; angle: number; dist: number; weaponIdx: number }[] = isTdm
    ? [
        { name: 'Bravo-01', team: 'bravo', x: -10.5, z: -5.5, angle: -2.2, dist: 38, weaponIdx: 1 },
        { name: 'Bravo-02', team: 'bravo', x: 10.5, z: -5.5, angle: -1.6, dist: 42, weaponIdx: 2 },
        { name: 'Bravo-03', team: 'bravo', x: -4.5, z: -8.5, angle: -1.2, dist: 46, weaponIdx: 3 },
        { name: 'Bravo-04', team: 'bravo', x: 4.5, z: -8.5, angle: -0.7, dist: 40, weaponIdx: 1 },
        { name: 'Alpha-02', team: 'alpha', x: -6.2, z: 17.5, angle: 2.3, dist: 16, weaponIdx: 1 },
        { name: 'Alpha-03', team: 'alpha', x: 6.2, z: 17.5, angle: 0.7, dist: 16, weaponIdx: 2 },
        { name: 'Alpha-04', team: 'alpha', x: 0.0, z: 14.2, angle: 1.5, dist: 14, weaponIdx: 3 },
        // Both sides can be real players, so each needs four bots to fill up with
        ...(arenaNet.on ? [{ name: 'Alpha-01', team: 'alpha' as const, x: 3.2, z: 16.4, angle: 1.2, dist: 15, weaponIdx: 1 }] : [])
      ]
    : [
        { name: 'Bravo-01', team: 'bravo', x: -12, z: -6, angle: -2.4, dist: 38, weaponIdx: 1 },
        { name: 'Bravo-02', team: 'bravo', x: 12, z: -6, angle: -1.7, dist: 44, weaponIdx: 2 },
        { name: 'Bravo-03', team: 'bravo', x: -5, z: -9, angle: -1.0, dist: 50, weaponIdx: 3 },
        { name: 'Bravo-04', team: 'bravo', x: 6, z: -9, angle: -0.5, dist: 34, weaponIdx: 1 },
        { name: 'Bravo-05', team: 'bravo', x: -14, z: 2, angle: -2.0, dist: 72, weaponIdx: 1 },
        { name: 'Bravo-06', team: 'bravo', x: 14, z: 2, angle: -1.3, dist: 84, weaponIdx: 3 },
        { name: 'Alpha-02', team: 'alpha', x: -7, z: 18, angle: 2.3, dist: 16, weaponIdx: 1 },
        { name: 'Alpha-03', team: 'alpha', x: 7, z: 18, angle: 0.7, dist: 18, weaponIdx: 2 }
      ];

  return defs.map((d, i) => {
    const rawX = map.id === 'bhaktapur' ? d.x : px + Math.cos(d.angle) * d.dist;
    const rawZ = map.id === 'bhaktapur' ? d.z : pz + Math.sin(d.angle) * d.dist;
    const cover = map.id === 'bhaktapur' ? null : findTacticalCoverSpot(map, rawX, rawZ, px, pz);
    const sx = cover ? cover.x : rawX;
    const sz = cover ? cover.z : rawZ;
    return {
      id: i + 1,
      name: d.name,
      team: d.team,
      x: sx,
      z: sz,
      hp: 100,
      maxHp: 100,
      armor: 60,
      ammo: 24,
      maxAmmo: 24,
      reloadTimer: 0,
      medkits: 2,
      healTimer: 0,
      grenades: 2,
      grenadeCd: 7 + i * 1.4,
      state: d.team === 'bravo' && cover ? 'hiding' : 'advance',
      stateTimer: 1.0 + Math.random() * 1.4,
      peekCount: 0,
      coverX: cover ? cover.x : sx,
      coverZ: cover ? cover.z : sz,
      peekX: cover ? cover.peekX : sx,
      peekZ: cover ? cover.peekZ : sz,
      hasCover: !!cover,
      crouching: d.team === 'bravo' && !!cover,
      lean: 0,
      burstLeft: 0,
      shootCd: 1.2 + Math.random() * 1.4,
      respawnTimer: 0,
      blindTimer: 0,
      flashHit: 0,
      weaponIdx: d.weaponIdx,
      kills: 0,
      deaths: 0,
      damage: 0,
      heading: Math.atan2(px - sx, pz - sz),
      face: Math.atan2(px - sx, pz - sz),
      vx: 0,
      vz: 0
    };
  });
}

/** A soldier with health bar and status marks */
function ArenaBotSoldier({
  team,
  isAlly,
  hpRatio,
  hitFlash,
  crouching,
  live,
  statusTag
}: {
  team: 'alpha' | 'bravo';
  isAlly: boolean;
  hpRatio: number;
  hitFlash: boolean;
  crouching: boolean;
  live: () => SoldierLive;
  statusTag: '' | 'HEAL' | 'RLD' | 'COVER' | 'PEEK';
}) {
  const barY = crouching ? 1.48 : 2.08;
  const tagColor = statusTag === 'HEAL' ? '#22c55e' : statusTag === 'RLD' ? '#f59e0b' : statusTag === 'PEEK' ? '#ef4444' : '#38bdf8';

  return (
    <group>
      <SoldierFigure team={team} live={live} />
      {hitFlash && (
        <mesh position={[0, crouching ? 0.9 : 1.35, 0]}>
          <sphereGeometry args={[0.16, 8, 8]} />
          <meshBasicMaterial color="#dc2626" transparent opacity={0.45} depthWrite={false} />
        </mesh>
      )}
      {statusTag === 'HEAL' && (
        <mesh position={[0, crouching ? 1.62 : 2.22, 0]}>
          <boxGeometry args={[0.18, 0.06, 0.06]} />
          <meshBasicMaterial color="#22c55e" />
        </mesh>
      )}
      <group position={[0, barY, 0]}>
        <mesh>
          <planeGeometry args={[0.72, 0.065]} />
          <meshBasicMaterial color="#0f172a" transparent opacity={0.78} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[-(0.72 * (1 - Math.max(0.05, hpRatio))) / 2, 0, 0.004]}>
          <planeGeometry args={[0.7 * Math.max(0.05, hpRatio), 0.045]} />
          <meshBasicMaterial color={isAlly ? '#22c55e' : hpRatio > 0.45 ? '#eab308' : '#ef4444'} side={THREE.DoubleSide} />
        </mesh>
        {statusTag && (
          <mesh position={[0.45, 0, 0.006]}>
            <planeGeometry args={[0.12, 0.065]} />
            <meshBasicMaterial color={tagColor} side={THREE.DoubleSide} />
          </mesh>
        )}
      </group>
    </group>
  );
}

/** Pooled additive bullet impact & concrete debris sprite flashes */
function ImpactDebrisSprites({
  poolRef
}: {
  poolRef: React.MutableRefObject<{ pos: THREE.Vector3; born: number; life: number; scale: number }[]>;
}) {
  const { camera } = useThree();
  const tex = useTexture('/assets/arena/impact_debris.jpg');
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.offset.set(0.32, 0.24);
    tex.repeat.set(0.54, 0.54);
  }, [tex]);
  useFrame(() => {
    const now = performance.now() / 1000;
    poolRef.current = poolRef.current.filter((item) => now - item.born < item.life);
    for (let i = 0; i < 8; i++) {
      const m = meshRefs.current[i];
      if (!m) continue;
      const item = poolRef.current[i];
      m.visible = !!item;
      if (item) {
        const t = (now - item.born) / item.life;
        m.position.copy(item.pos);
        m.quaternion.copy(camera.quaternion);
        m.scale.setScalar(item.scale * (0.65 + t * 0.85));
        (m.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.92;
      }
    }
  });
  return (
    <>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={`imp-${i}`} ref={(el) => { meshRefs.current[i] = el; }} visible={false}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={tex} blending={THREE.AdditiveBlending} transparent depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

/** Soft contact-shadow blob under soldiers and loot */
function makeContactShadow() {
  const ao = document.createElement('canvas');
  ao.width = ao.height = 64;
  const ax = ao.getContext('2d')!;
  const ag = ax.createRadialGradient(32, 32, 4, 32, 32, 30);
  ag.addColorStop(0, 'rgba(10,10,10,0.48)');
  ag.addColorStop(1, 'rgba(10,10,10,0)');
  ax.fillStyle = ag;
  ax.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(ao);
}

/** Textured photographic ground overlay for asphalt / paving biome themes */
function PhotoBiomeGround({ kind, color }: { kind: 'asphalt' | 'paving'; color: string }) {
  const paths = kind === 'asphalt'
    ? ['/assets/asphalt_diff.jpg', '/assets/asphalt_norm.jpg']
    : ['/assets/paving_diff.jpg', '/assets/paving_norm.jpg'];
  const [diff, norm] = useTexture(paths);
  useMemo(() => {
    const rep = kind === 'paving' ? 780 : 520;
    for (const t of [diff, norm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep, rep);
      t.anisotropy = 8;
    }
    diff.colorSpace = THREE.SRGBColorSpace;
  }, [diff, norm, kind]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} receiveShadow>
      <planeGeometry args={[2000, 2000]} />
      <meshStandardMaterial
        map={diff}
        normalMap={norm}
        normalScale={new THREE.Vector2(0.8, 0.8)}
        color={color}
        roughness={0.92}
      />
    </mesh>
  );
}

/** Laid flat in the geometry itself, because world-mapped surfaces read the face direction from it */
const GROUND_GEOMETRY = new THREE.PlaneGeometry(2200, 2200).rotateX(-Math.PI / 2);

/** Ultra-fast InstancedMesh renderer for the entire 1 km radius (~355 obstacles + 120–360 foliage in ~15 draw calls!) */
function BattleMapWorld({
  map,
  streamer
}: {
  map: GeneratedBattleMap;
  streamer: WorldStreamer;
}) {
  const { theme, obstacles, foliage } = map;

  // Exclude procedural props/foliage overlapping Pochinki town center or Bhaktapur's Taumadhi Square!
  const clearCenter = map.id === 'bhaktapur' ? 52 : 78;
  const cleanObstacles = useMemo(
    () => obstacles.filter((o) => Math.hypot(o.x, o.z + (map.id === 'bhaktapur' ? 4 : 30)) > clearCenter && !streamer.isInsideHouseFootprint(o.x, o.z, 4)),
    [obstacles, streamer, map.id, clearCenter]
  );
  const cleanFoliage = useMemo(
    () => foliage.filter((f) => Math.hypot(f.x, f.z + (map.id === 'bhaktapur' ? 4 : 30)) > Math.max(48, clearCenter - 8) && !streamer.isInsideHouseFootprint(f.x, f.z, 4.5)),
    [foliage, streamer, map.id, clearCenter]
  );

  const grouped = useMemo(() => {
    const out: Record<MapObstacle['kind'], MapObstacle[]> = {
      warehouse: [], container: [], building: [], barrier: [], crate: [],
      sandbag: [], rock: [], tower: [], silo: [], hut: []
    };
    for (const o of cleanObstacles) out[o.kind].push(o);
    return out;
  }, [cleanObstacles]);

  const refMap = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const roofRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    const applyBoxes = (key: string, items: MapObstacle[], yOffset = 0, wMul = 2, dMul = 2, hMul = 1) => {
      const m = refMap.current[key];
      if (!m || !items.length) return;
      items.forEach((o, i) => {
        dummy.position.set(o.x, (o.h * hMul) / 2 + yOffset, o.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(o.halfW * wMul, o.h * hMul, o.halfD * dMul);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        col.set(o.color);
        m.setColorAt(i, col);
      });
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    };

    applyBoxes('warehouse', grouped.warehouse);
    applyBoxes('container', grouped.container);
    applyBoxes('building', grouped.building);
    applyBoxes('barrier', grouped.barrier);
    applyBoxes('crate', grouped.crate);
    applyBoxes('sandbag', grouped.sandbag);
    applyBoxes('rock', grouped.rock);
    applyBoxes('tower', grouped.tower);
    applyBoxes('silo', grouped.silo, 0, 1, 1, 1);
    applyBoxes('hut', grouped.hut);

    // Roof caps on huts & buildings for unmistakable silhouette per biome!
    const roofItems = [...grouped.hut, ...grouped.building];
    if (roofRef.current && roofItems.length) {
      roofItems.forEach((o, i) => {
        dummy.position.set(o.x, o.h + (o.kind === 'hut' ? 0.55 : 0.16), o.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(o.halfW * 2.18, o.kind === 'hut' ? 1.1 : 0.32, o.halfD * 2.18);
        dummy.updateMatrix();
        roofRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(theme.id === 'patan' ? '#e2ebf2' : o.kind === 'hut' ? '#5e4529' : '#4a4e52');
        roofRef.current!.setColorAt(i, col);
      });
      roofRef.current.instanceMatrix.needsUpdate = true;
      if (roofRef.current.instanceColor) roofRef.current.instanceColor.needsUpdate = true;
    }

    // Foliage instancing (biome-specific pine, palm, bush, cactus — kept cleanly off house roofs!)
    if (trunkRef.current && canopyRef.current && cleanFoliage.length) {
      cleanFoliage.forEach((f, i) => {
        const trunkH = f.kind === 'palm' ? 6.5 * f.scale : f.kind === 'cactus' ? 2.8 * f.scale : f.kind === 'bush' ? 0.4 * f.scale : 3.2 * f.scale;
        dummy.position.set(f.x, trunkH / 2, f.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(
          f.kind === 'cactus' ? 0.34 * f.scale : f.kind === 'bush' ? 0.25 : 0.3 * f.scale,
          trunkH,
          f.kind === 'cactus' ? 0.34 * f.scale : f.kind === 'bush' ? 0.25 : 0.3 * f.scale
        );
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(f.x, f.kind === 'palm' ? trunkH : f.kind === 'cactus' ? trunkH * 0.65 : f.kind === 'bush' ? 0.85 * f.scale : trunkH + 1.8 * f.scale, f.z);
        dummy.rotation.set(0, i * 0.7, 0);
        if (f.kind === 'palm') dummy.scale.set(2.4 * f.scale, 0.55 * f.scale, 2.4 * f.scale);
        else if (f.kind === 'cactus') dummy.scale.set(0.95 * f.scale, 0.26 * f.scale, 0.26 * f.scale);
        else if (f.kind === 'bush') dummy.scale.set(1.25 * f.scale, 0.9 * f.scale, 1.25 * f.scale);
        else dummy.scale.set(1.9 * f.scale, 4.0 * f.scale, 1.9 * f.scale);
        dummy.updateMatrix();
        canopyRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      canopyRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [grouped, cleanFoliage, theme.id]);

  const roofCount = grouped.hut.length + grouped.building.length;

  return (
    <group name={`battleground-${map.id}`}>
      {/* 2.2 km Solid Ground Collider + Biome Base Floor */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[1100, 0.25, 1100]} position={[0, -0.25, 0]} />
        <mesh geometry={GROUND_GEOMETRY} material={groundSurface(theme.groundColor)} receiveShadow />
      </RigidBody>

      {/* High-res photographic ground overlay for Urban & Valley/Alpine maps */}
      {(theme.groundTexture === 'asphalt' || theme.groundTexture === 'paving') && (
        <Suspense fallback={null}>
          <PhotoBiomeGround kind={theme.groundTexture} color={theme.groundColor} />
        </Suspense>
      )}

      {/* Subtle 950m Tactical Playfield Boundary Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
        <ringGeometry args={[theme.radius - 1.5, theme.radius + 1.5, 96]} />
        <meshBasicMaterial color={theme.skyHorizon} transparent opacity={0.45} side={THREE.DoubleSide} />
      </mesh>

      {/* Grounded Erangel Steel-Framed Hangar (real steel corner columns + rear wall, never a floating roof!) */}
      {theme.id === 'kathmandu' && (
        <group position={[28, 0, -28]}>
          {[[-7.6, -6.8], [7.6, -6.8], [-7.6, 6.8], [7.6, 6.8]].map(([px, pz], i) => (
            <mesh key={i} position={[px, 3.2, pz]} castShadow receiveShadow>
              <boxGeometry args={[0.45, 6.4, 0.45]} />
              <meshStandardMaterial color="#3c4248" metalness={0.78} roughness={0.38} />
            </mesh>
          ))}
          <mesh position={[0, 3.2, -6.8]} material={worldSurface('corrugated', '#697065')} castShadow receiveShadow>
            <boxGeometry args={[15.6, 6.4, 0.35]} />
          </mesh>
          <mesh position={[0, 6.55, 0]} material={worldSurface('corrugated', '#5f675e')} castShadow>
            <boxGeometry args={[16.2, 0.35, 14.5]} />
          </mesh>
        </group>
      )}
      {theme.id === 'mustang' && (
        <group position={[-8, 0, -15]}>
          {/* Miramar Industrial Fuel Pipe Bridge */}
          <mesh position={[0, 6.8, 0]} rotation={[0, 0, Math.PI / 2]} material={uvSurface('rust', '#ffffff', 2, 5)} castShadow>
            <cylinderGeometry args={[0.45, 0.45, 10, 12]} />
          </mesh>
        </group>
      )}
      {theme.id === 'pokhara' && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
          <ringGeometry args={[4, 48, 32]} />
          <meshStandardMaterial color="#405730" transparent opacity={0.28} roughness={0.95} />
        </mesh>
      )}

      {/* Instanced Solid Obstacles (~10 draw calls for 355+ real cover objects across 1 km!) */}
      {grouped.warehouse.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.warehouse = el; }} args={[undefined, undefined, grouped.warehouse.length]} material={worldSurface('corrugated')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {grouped.container.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.container = el; }} args={[undefined, undefined, grouped.container.length]} material={worldSurface('corrugated')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {grouped.building.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.building = el; }} args={[undefined, undefined, grouped.building.length]} material={worldSurface('stucco')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {grouped.barrier.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.barrier = el; }} args={[undefined, undefined, grouped.barrier.length]} material={worldSurface('stucco')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {grouped.crate.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.crate = el; }} args={[undefined, undefined, grouped.crate.length]} material={uvSurface('crate')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {grouped.sandbag.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.sandbag = el; }} args={[undefined, undefined, grouped.sandbag.length]} material={worldSurface('sand')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {grouped.rock.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.rock = el; }} args={[undefined, undefined, grouped.rock.length]} material={worldSurface('sand')} castShadow receiveShadow>
          <dodecahedronGeometry args={[0.68, 0]} />
        </instancedMesh>
      )}
      {grouped.tower.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.tower = el; }} args={[undefined, undefined, grouped.tower.length]} material={worldSurface('corrugated')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {grouped.silo.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.silo = el; }} args={[undefined, undefined, grouped.silo.length]} material={uvSurface('corrugated', '#ffffff', 5, 3)} castShadow receiveShadow>
          <cylinderGeometry args={[0.88, 0.92, 1, 14]} />
        </instancedMesh>
      )}
      {grouped.hut.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.hut = el; }} args={[undefined, undefined, grouped.hut.length]} material={worldSurface('planks')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {roofCount > 0 && (
        <instancedMesh ref={roofRef} args={[undefined, undefined, roofCount]} material={worldSurface('stucco')} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}

      {/* Instanced Biome Foliage (Pine / Palm / Bush / Cactus) */}
      {cleanFoliage.length > 0 && (
        <>
          <instancedMesh ref={trunkRef} args={[undefined, undefined, cleanFoliage.length]} castShadow>
            <cylinderGeometry args={[0.45, 0.65, 1, 6]} />
            <meshStandardMaterial color={theme.foliageKind === 'cactus' ? theme.foliageColor : '#59422e'} roughness={0.95} />
          </instancedMesh>
          <instancedMesh ref={canopyRef} args={[undefined, undefined, cleanFoliage.length]} castShadow>
            {theme.foliageKind === 'pine' ? (
              <coneGeometry args={[0.9, 1, 7]} />
            ) : theme.foliageKind === 'bush' ? (
              <icosahedronGeometry args={[0.75, 0]} />
            ) : (
              <boxGeometry args={[1, 1, 1]} />
            )}
            <meshStandardMaterial color={theme.foliageColor} roughness={0.9} />
          </instancedMesh>
        </>
      )}
    </group>
  );
}

const isTdmSpawnX = (team: TeamId, isTau: boolean, fallbackX: number) => isTau ? 0 : fallbackX + (team === 'bravo' ? 0 : 0);
const isTdmSpawnZ = (team: TeamId, isTau: boolean, fallbackZ: number) => isTau ? (team === 'bravo' ? -8 : 19.5) : fallbackZ;

export function ArenaShooter({
  mapId,
  team,
  remotePlayers,
  onKill,
  onPlayerHit,
  onHeal,
  onPickup,
  onMatchEnd
}: {
  mapId: string;
  team: TeamId;
  remotePlayers: Map<string, RemotePlayer>;
  onKill: (rewardNpr: number, rewardXp: number, weapon: string) => void;
  onPlayerHit: (dmg: number, attacker: string) => void;
  onHeal?: (amount: number, label: string) => void;
  onPickup?: (label: string) => void;
  onMatchEnd?: (placement: number) => void;
}) {
  const { camera } = useThree();
  const { world, rapier } = useRapier();
  const battleMap = useMemo(() => getBattleMap(mapId), [mapId]);
  /** Whether this match began as a shared one. It goes on alone if the connection drops. */
  const shared = useRef(arenaNet.on).current;
  const peopleRef = useRef(remotePlayers);
  peopleRef.current = remotePlayers;
  /** The real players of this match */
  const people = () => (arenaNet.on ? [...peopleRef.current.values()].filter((p) => p.playing) : []);
  const bodies = useRef(new Map<string, Body>()).current;
  const manGroups = useRef(new Map<string, THREE.Group>()).current;
  const botShots = useRef<number[][]>([]);
  const botsSentAt = useRef(0);
  const streamer = useMemo(() => {
    const ws = new WorldStreamer(battleMap.theme.wallColors, world, rapier);
    ws.update(0, 12, true);
    return ws;
  }, [battleMap, world, rapier]);
  useEffect(() => {
    pochinkiState.activeHouses = streamer.activeHouses;
    pochinkiState.playerCtrl.attachRapier(world);
    const [sx, sz] = battleMap.theme.spawnPoints[0];
    pochinkiState.playerCtrl.snapToGround(streamer.activeHouses, sx, sz);
    // The four of a side start next to each other instead of inside each other
    if (arenaNet.on) {
      const at = home();
      Object.assign(ride, { ...at, spawn: at });
      window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { ...at, onFoot: true } }));
    }
    return () => {
      streamer.dispose();
      pochinkiState.activeHouses = [];
    };
  }, [streamer, world, battleMap]);
  const lostFor = useRef(0);
  /** Where this player starts in a shared match */
  const home = () => {
    const bravo = arenaNet.team === 'bravo', tau = battleMap.id === 'bhaktapur';
    const at = arenaSpawn(battleMap.id as BattleMapId, arenaNet.team);
    // On the large maps the sides begin at opposite ends of the town
    if (bravo && !tau) at.z -= 46;
    const free = (x: number, z: number) => (tau ? !sampleTaumadhiFloor(x, z, 0).blocked : !streamer.isInsideHouseFootprint(x, z, 1.2)) && !mapObstacleHits(battleMap, x, z, 0.7);
    const side = Math.ceil((arenaNet.slot % 8) / 2) * (arenaNet.slot % 2 ? 2 : -2);
    for (let r = 0; r < 24; r += 1.5) {
      for (let a = 0; a < (r ? 10 : 1); a++) {
        const x = at.x + side + Math.sin(a * 0.628) * r, z = at.z + Math.cos(a * 0.628) * r;
        if (free(x, z)) return { x, z, yaw: at.yaw };
      }
    }
    return at;
  };
  const contactTex = useMemo(makeContactShadow, []);
  useEffect(() => () => contactTex.dispose(), [contactTex]);

  const botsRef = useRef<ArenaBot[]>([]);
  const botTargetCache = useRef<Map<number, { kind: 'player' | 'bot' | 'man'; x: number; y: number; z: number; dist: number; blocked: boolean; bot?: ArenaBot; man?: RemotePlayer; score: number } | null>>(new Map());
  const aiScanAt = useRef(0);
  const botGroups = useRef<(THREE.Group | null)[]>([]);
  const dropsRef = useRef<WeaponDrop[]>([]);
  const particlesRef = useRef<ImpactParticle[]>([]);
  const tracersRef = useRef<BulletTracer[]>([]);
  const throwablesRef = useRef<ThrowableObj[]>([]);
  const shockwavesRef = useRef<Shockwave[]>([]);
  const impactSpritesRef = useRef<{ pos: THREE.Vector3; born: number; life: number; scale: number }[]>([]);
  const bulletHolesRef = useRef<{ pos: THREE.Vector3; color: string }[]>([]);
  const holeMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const zoneRingRef = useRef<THREE.Mesh>(null);
  const redZoneRef = useRef<THREE.Mesh>(null);
  const planeRef = useRef<THREE.Group>(null);
  const matchEndedRef = useRef(false);
  const zoneTickAccum = useRef(0);
  const bombState = useRef({ planted: false, site: 'A', x: 10, z: -10, fuse: 25, beepCd: 1.0 });
  const bombMeshRef = useRef<THREE.Mesh>(null);

  const MAX_PARTICLES = 96;
  const MAX_TRACERS = 18;
  const MAX_THROWN = 10;
  const particleMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const tracerMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const thrownMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const waveMeshes = useRef<(THREE.Mesh | null)[]>([]);

  const seq = useRef(0);
  const lastShot = useRef(0);
  const firing = useRef(false);
  const flashRef = useRef<THREE.PointLight>(null);
  const flashTimer = useRef(0);
  const [, force] = useState(0);

  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpMid = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);

  useEffect(() => {
    arenaState.active = true;
    arenaState.activeMapId = battleMap.id;
    arenaState.team = team;
    resetArenaMatch();
    botsRef.current = makeInitialBots(battleMap);
    dropsRef.current = [];
    particlesRef.current = [];
    tracersRef.current = [];
    throwablesRef.current = [];
    shockwavesRef.current = [];
    matchEndedRef.current = false;
    return () => {
      arenaState.active = false;
      arenaState.ads = false;
      arenaState.crouching = false;
      arenaState.buyMenuOpen = false;
      arenaState.scoreboardOpen = false;
      arenaState.aimPitch = 0;
      arenaState.respawnLeftSec = 0;
      arenaState.dropsNearPrompt = '';
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch {}
      }
    };
  }, [battleMap, team]);

  const spawnBurst = (pos: THREE.Vector3, dir: THREE.Vector3, kind: 'blood' | 'head' | 'spark' | 'dust' | 'explosion') => {
    const now = performance.now() / 1000;
    const count = kind === 'explosion' ? 28 : kind === 'head' ? 16 : kind === 'blood' ? 10 : 7;
    for (let i = 0; i < count; i++) {
      const speed = kind === 'explosion' ? 6.5 : kind === 'spark' ? 4.5 : 3.2;
      const spray = new THREE.Vector3(
        dir.x * 1.1 + (Math.random() - 0.5) * speed,
        Math.random() * (kind === 'explosion' ? 6.5 : 2.6) + 0.5,
        dir.z * 1.1 + (Math.random() - 0.5) * speed
      );
      const color =
        kind === 'explosion'
          ? (i % 2 === 0 ? '#ff7b00' : '#fde047')
          : kind === 'spark'
            ? (i % 2 === 0 ? '#fff099' : '#fb923c')
            : kind === 'dust'
              ? '#b4a58d'
              : (i % 3 === 0 ? '#6e0d0d' : '#b91c1c');
      particlesRef.current.push({
        pos: pos.clone(),
        vel: spray,
        born: now,
        life: kind === 'explosion' ? 0.65 + Math.random() * 0.4 : 0.35 + Math.random() * 0.3,
        color,
        size: kind === 'explosion' ? 0.16 + Math.random() * 0.14 : kind === 'head' ? 0.08 + Math.random() * 0.05 : 0.055 + Math.random() * 0.04,
        gravity: kind === 'dust' ? 2.0 : 9.8
      });
    }
  };

  const spawnTracer = (from: THREE.Vector3, to: THREE.Vector3, color: string) => {
    tracersRef.current.push({ from: from.clone(), to: to.clone(), born: performance.now() / 1000, life: 0.085, color });
    if (tracersRef.current.length > MAX_TRACERS) tracersRef.current.shift();
  };

  const nameOf = (id: string) => {
    if (id === arenaNet.me) return 'You';
    const bot = /^b\d+$/.test(id) ? botsRef.current.find((b) => `b${b.id}` === id) : null;
    return bot?.name ?? peopleRef.current.get(id)?.name ?? arenaNet.rows.find((r) => r[0] === id)?.[1] ?? 'Someone';
  };

  const syncScoreboard = () => {
    if (arenaNet.on) {
      arenaState.scoreboardRows = arenaNet.rows
        .filter(([id, , , k, d]) => k || d || !botsRef.current.find((b) => `b${b.id}` === id)?.benched)
        .map(([id, , side, kills, deaths, headshots, damage]) => ({ name: nameOf(id), team: side, kills, deaths, headshots, damage, isYou: id === arenaNet.me }))
        .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.damage - a.damage);
      const mine = arenaNet.rows.find((r) => r[0] === arenaNet.me);
      if (mine) { arenaState.kills = mine[3]; arenaState.deaths = mine[4]; arenaState.headshots = mine[5]; arenaState.damageDealt = mine[6]; }
      return;
    }
    const rows = [
      {
        name: 'You',
        team: arenaState.team,
        kills: arenaState.kills,
        deaths: arenaState.deaths,
        headshots: arenaState.headshots,
        damage: arenaState.damageDealt,
        isYou: true
      },
      ...botsRef.current.map((b) => ({
        name: b.name,
        team: b.team,
        kills: b.kills,
        deaths: b.deaths,
        headshots: 0,
        damage: b.damage
      }))
    ];
    rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.damage - a.damage);
    arenaState.scoreboardRows = rows;
  };

  /** The weapon and the box that someone leaves behind */
  const dropLoot = (ownerName: string, x: number, z: number, weaponIdx: number, now: number) => {
    const wIdx = Math.min(3, weaponIdx);
    dropsRef.current.push({ id: ++seq.current, x, z, weaponIdx: wIdx, born: now });
    if (dropsRef.current.length > 10) dropsRef.current.shift();
    const wDef = ARENA_WEAPONS[wIdx];
    arenaState.deathBoxes.push({
      id: ++seq.current,
      ownerName,
      x,
      z,
      createdAt: now,
      items: [
        { id: `w-${seq.current}`, kind: 'weapon', label: wDef.label, qty: 1, weaponIdx: wIdx },
        { id: `a-${seq.current}`, kind: 'ammo', label: 'Ammo Pack', qty: wDef.magSize },
        { id: `m-${seq.current}`, kind: 'medkit', label: 'First-Aid Medkit', qty: 1 },
        { id: `g-${seq.current}`, kind: 'grenade', label: 'Frag Grenade', qty: 1 },
        { id: `ar-${seq.current}`, kind: 'armor', label: 'Kevlar Plate (+35)', qty: 35 }
      ]
    });
    if (arenaState.deathBoxes.length > 10) arenaState.deathBoxes.shift();
  };

  const botDown = (bot: ArenaBot) => {
    Object.assign(bot, { respawnTimer: 3.2, hp: bot.maxHp, armor: 60, ammo: bot.maxAmmo, medkits: 2, grenades: 2, blindTimer: 0, state: 'seek_cover', hasCover: false });
  };

  /** The reward and the cheering for taking someone out */
  const celebrate = (weaponLabel: string, isHead: boolean) => {
    arenaState.streak += 1;
    const isFirst = !arenaState.firstBloodDone;
    if (isFirst) arenaState.firstBloodDone = true;
    announceKillStreak(arenaState.streak, isFirst);
    if (Math.random() < 0.55) {
      voiceChatEngine.speakCategory('combat', { speaker: 'Alpha-02', dist: 4, maxRange: 45 });
    }
    const bonus = (isHead ? 45 : 0) + (isFirst ? 100 : 0);
    onKill(95 + bonus, isHead ? 75 : 45, isHead ? `${weaponLabel} HEADSHOT` : weaponLabel);
  };

  const awardBotKill = (bot: ArenaBot, weaponLabel: string, isHead: boolean, now: number, by: string) => {
    if (arenaNet.on) {
      botDown(bot);
      sayArena({ type: 'died', bot: bot.id, by, zone: isHead ? 'head' : 'chest', w: weaponLabel });
      return;
    }
    dropLoot(bot.name, bot.x, bot.z, bot.weaponIdx, now);
    bot.respawnTimer = (gameModeManager.matchMode === 'tdm' || gameModeManager.matchMode === 'arcade') ? 3.2 : 999;
    if (gameModeManager.matchMode !== 'tdm' && gameModeManager.matchMode !== 'arcade') {
      gameModeManager.aliveCount = Math.max(1, gameModeManager.aliveCount - 1);
      if (gameModeManager.aliveCount <= 1 && !matchEndedRef.current) {
        matchEndedRef.current = true;
        arenaState.damageFlashAt = -10;
        arenaState.flashBlindSec = 0;
        onMatchEnd?.(1);
      }
    }
    bot.deaths += 1;
    bot.hp = bot.maxHp;
    bot.armor = 60;
    bot.ammo = bot.maxAmmo;
    bot.medkits = 2;
    bot.grenades = 2;
    bot.blindTimer = 0;
    bot.state = 'seek_cover';
    bot.hasCover = false;
    arenaState.kills += 1;
    if (arenaState.team === 'alpha') arenaState.alphaScore += 1;
    if (arenaState.team === 'bravo') arenaState.bravoScore += 1;
    if ((gameModeManager.matchMode === 'tdm' || gameModeManager.matchMode === 'arcade') && (arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore) && !matchEndedRef.current) {
      matchEndedRef.current = true;
      arenaState.damageFlashAt = -10;
      arenaState.flashBlindSec = 0;
      const win = (arenaState.team === 'alpha' && arenaState.alphaScore >= arenaState.targetScore) || (arenaState.team === 'bravo' && arenaState.bravoScore >= arenaState.targetScore);
      onMatchEnd?.(win ? 1 : 2);
    }
    pushKillFeed(`You ${isHead ? '⌖ HS' : '▸'} ${bot.name} (${weaponLabel})`, arenaState.team, isHead);
    celebrate(weaponLabel, isHead);
    syncScoreboard();
  };

  /** `by` names who shot when it was another player; the one who moves the bots works out what it did to them */
  const damageBot = (bot: ArenaBot, rawDmg: number, weaponLabel: string, isHead: boolean, now: number, by = '') => {
    if (arenaNet.on && !by) {
      sayArena({ type: 'hit', to: `b${bot.id}`, n: rawDmg, zone: isHead ? 'head' : 'chest', w: weaponLabel });
      if (!arenaNet.runner) { bot.flashHit = 0.16; return false; }
    }
    const absorbed = bot.armor > 0 && !isHead ? Math.min(bot.armor, Math.round(rawDmg * 0.35)) : 0;
    bot.armor = Math.max(0, bot.armor - absorbed);
    const dmg = Math.max(4, rawDmg - absorbed);
    bot.hp -= dmg;
    bot.flashHit = 0.16;
    if (!by) arenaState.damageDealt += dmg;
    // Immediately react tactically when shot: break open exposure and seek nearest cover!
    if (bot.hp > 0 && bot.state !== 'hiding') {
      const cover = findTacticalCoverSpot(battleMap, bot.x, bot.z, ride.x, ride.z);
      if (cover) {
        bot.coverX = cover.x;
        bot.coverZ = cover.z;
        bot.peekX = cover.peekX;
        bot.peekZ = cover.peekZ;
        bot.hasCover = true;
        bot.state = 'seek_cover';
        bot.stateTimer = 2.6;
      }
    }
    if (bot.hp <= 0) {
      awardBotKill(bot, weaponLabel, isHead, now, by || arenaNet.me);
      return !arenaNet.on;
    }
    return false;
  };

  const startReload = () => {
    const w = ARENA_WEAPONS[arenaState.weaponIdx];
    if (w.id === 'knife' || arenaState.reloading || arenaState.ammo[arenaState.weaponIdx] >= w.magSize) return;
    arenaState.reloading = true;
    arenaState.reloadEndsAt = performance.now() / 1000 + w.reloadSec;
    soundEngine.click(900, 0.08);
  };

  const pickupDrop = (drop: WeaponDrop) => {
    const w = ARENA_WEAPONS[drop.weaponIdx];
    arenaState.weaponIdx = drop.weaponIdx;
    arenaState.ammo[drop.weaponIdx] = w.magSize;
    arenaState.reloading = false;
    arenaState.armor = Math.min(100, arenaState.armor + 20);
    soundEngine.chime(880);
    onPickup?.(`Picked up ${w.label} (+Armor & Full Mag)`);
  };

  const throwUtility = (kind: 'frag' | 'flash') => {
    if (arenaState.respawnLeftSec > 0 || arenaState.buyMenuOpen) return;
    if (kind === 'frag') {
      if (arenaState.grenades <= 0) return;
      arenaState.grenades -= 1;
    } else {
      if (arenaState.flashbangs <= 0) return;
      arenaState.flashbangs -= 1;
    }
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const thrown: ThrowableObj = {
      kind,
      pos: camera.position.clone().addScaledVector(dir, 0.8),
      vel: dir.multiplyScalar(15.5).add(new THREE.Vector3(0, 4.2, 0)),
      fuse: kind === 'frag' ? 1.75 : 1.15
    };
    throwablesRef.current.push(thrown);
    sayArena({ type: 'nade', kind, p: thrown.pos.toArray(), v: thrown.vel.toArray() });
    voiceChatEngine.speakCategory('combat', { speaker: 'Alpha-01', dist: 2, maxRange: 45, priority: 'high' });
    soundEngine.click(kind === 'frag' ? 620 : 1200, 0.09);
  };

  const useMedkit = () => {
    if (arenaState.respawnLeftSec > 0 || arenaState.medkits <= 0) return;
    arenaState.medkits -= 1;
    radioEngine.heal();
    onHeal?.(50, 'First-Aid Medkit used (+50 HP)');
  };

  const performMeleeSlap = (kind: 'punch' | 'kick') => {
    const now = performance.now() / 1000;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    for (const rp of people()) {
      if (rp.team === arenaNet.team || now < (rp.downUntil ?? 0) || !rp.shown || Math.hypot(rp.shown.x - ride.x, rp.shown.z - ride.z) > 3.8) continue;
      const dmg = kind === 'kick' ? 42 : 30;
      spawnBurst(new THREE.Vector3(rp.shown.x, rp.shown.y + 1.5, rp.shown.z), fwd, 'blood');
      pushDamagePopup(dmg, 'chest');
      soundEngine.chime(kind === 'kick' ? 190 : 280);
      sayArena({ type: 'hit', to: rp.id, n: dmg, zone: 'chest', w: kind === 'kick' ? 'KICK KO' : 'SLAP KO' });
      return;
    }
    for (const bot of botsRef.current) {
      if (bot.respawnTimer > 0 || bot.benched) continue;
      if (arenaState.team !== 'solo' && bot.team === arenaState.team) continue;
      if (Math.hypot(bot.x - ride.x, bot.z - ride.z) > 3.8) continue;
      const dmg = kind === 'kick' ? 42 : 30;
      spawnBurst(new THREE.Vector3(bot.x, 1.5, bot.z), fwd, 'blood');
      pushDamagePopup(dmg, kind === 'kick' ? 'chest' : 'head');
      soundEngine.chime(kind === 'kick' ? 190 : 280);
      damageBot(bot, dmg, kind === 'kick' ? 'KICK KO' : 'SLAP KO', false, now);
      force((n) => n + 1);
      break;
    }
  };

  const fireShot = () => {
    if (arenaState.respawnLeftSec > 0 || arenaState.buyMenuOpen || arenaState.lootOpen || arenaState.result) return;
    if (arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore) return;
    if (arenaState.holstered) { arenaState.holstered = false; soundEngine.click(1150, 0.05); }
    const now = performance.now() / 1000;
    const wi = arenaState.weaponIdx;
    const w = ARENA_WEAPONS[wi];
    if (arenaState.reloading) return;
    if (w.id !== 'knife' && arenaState.ammo[wi] <= 0) { startReload(); return; }
    if (now - lastShot.current < w.cooldown) return;
    lastShot.current = now;
    if (w.id !== 'knife') {
      arenaState.ammo[wi] -= 1;
      arenaState.shotsFired += 1;
      if (arenaState.ammo[wi] === 0) startReload();
    }

    flashTimer.current = w.id === 'knife' ? 0 : 0.065;
    arenaState.shotFlashAt = now;
    arenaState.shotCount += 1;
    const kick = sprayOffsetFor(w.id, arenaState.shotCount);
    ride.shake = Math.min(1, ride.shake + (w.id === 'sniper' ? 0.42 : w.id === 'shotgun' ? 0.36 : w.id === 'knife' ? 0.05 : 0.09));
    const moveSpread = movementSpreadMultiplier(Math.abs(playerMotion.speed), arenaState.stance, arenaState.ads) * (arenaState.inCover ? 0.55 : 1);
    arenaState.spreadBloom = Math.min(0.05, arenaState.spreadBloom + (w.id === 'shotgun' ? 0.025 : 0.007) * moveSpread);
    arenaState.aimPitch = Math.min(0.48, arenaState.aimPitch + kick.pitch * (arenaState.ads ? 0.45 : 1) * (arenaState.stance === 'prone' ? 0.5 : 1) * (arenaState.inCover ? 0.55 : 1));
    radioEngine.gunshot(w.id);

    const origin = camera.position.clone();
    const baseDir = new THREE.Vector3();
    camera.getWorldDirection(baseDir);
    const muzzle = origin.clone().addScaledVector(baseDir, 0.9);
    const shotRange = Math.min(130, w.range * 1.45);

    let killedNow = false;
    let hitAny = false;
    let hitHead = false;
    const foes = people().filter((rp) => rp.team !== arenaNet.team && rp.shown && rp.arena && now >= (rp.downUntil ?? 0));
    /** All pellets of one shot reach a player as one hit */
    const landed = new Map<string, { n: number; zone: string }>();
    let lastTo: THREE.Vector3 | null = null;

    for (let p = 0; p < w.pellets; p++) {
      const dir = baseDir.clone();
      const s = (w.spread + arenaState.spreadBloom) * moveSpread;
      dir.x += (Math.random() - 0.5) * s + kick.yaw * 0.4;
      dir.y += (Math.random() - 0.5) * s;
      dir.z += (Math.random() - 0.5) * s;
      dir.normalize();

      const obsHit = rayHitsMapCover(battleMap, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, shotRange);
      const bldHit = battleMap.id === 'bhaktapur' ? null : rayHitsBuildingsAndDoors(streamer.activeHouses, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, shotRange);
      let tauHitT: number | null = null;
      if (battleMap.id === 'bhaktapur') {
        const maxT = Math.min(shotRange, obsHit?.t ?? shotRange);
        for (let step = 0.25; step < maxT; step += 0.25) {
          if (taumadhiSolidHit(origin.x + dir.x * step, origin.y + dir.y * step, origin.z + dir.z * step)) {
            tauHitT = step;
            break;
          }
        }
      }
      const coverHit = tauHitT !== null
        ? { t: tauHitT, metal: false, surface: 'concrete' as const }
        : bldHit && (!obsHit || bldHit.t < obsHit.t)
          ? { t: bldHit.t, metal: false, surface: bldHit.surface }
          : obsHit;
      const wallbang = coverHit ? WALLBANG_MULTIPLIER[coverHit.surface] : 1.0;
      let bestT = coverHit && wallbang <= 0 ? coverHit.t : shotRange;
      let hitBot: ArenaBot | null = null;
      let hitRemote: RemotePlayer | null = null;
      let zone: 'head' | 'chest' | 'limb' = 'chest';

      for (const rp of foes) {
        // Where the player sees them, not where the newest message says they have got to
        const { x, y, z } = rp.shown!, tall = tallness(rp);
        const head = new THREE.Vector3(x, y + 1.84 * tall, z);
        const chest = new THREE.Vector3(x, y + 1.24 * tall, z);
        const limb = new THREE.Vector3(x, y + 0.55 * tall, z);
        const ph = head.clone().sub(origin).dot(dir);
        if (ph > 0 && ph < bestT && origin.clone().addScaledVector(dir, ph).distanceTo(head) < 0.36) {
          bestT = ph; hitRemote = rp; hitBot = null; zone = 'head'; continue;
        }
        const pc = chest.clone().sub(origin).dot(dir);
        if (pc > 0 && pc < bestT && origin.clone().addScaledVector(dir, pc).distanceTo(chest) < 0.56) {
          bestT = pc; hitRemote = rp; hitBot = null; zone = 'chest'; continue;
        }
        const pl = limb.clone().sub(origin).dot(dir);
        if (pl > 0 && pl < bestT && origin.clone().addScaledVector(dir, pl).distanceTo(limb) < 0.46) {
          bestT = pl; hitRemote = rp; hitBot = null; zone = 'limb';
        }
      }

      for (const bot of botsRef.current) {
        if (bot.respawnTimer > 0 || bot.benched) continue;
        if (arenaState.team !== 'solo' && bot.team === arenaState.team) continue;
        const cy = bot.crouching ? 0.66 : 1.0;
        const head = new THREE.Vector3(bot.x, 1.84 * cy, bot.z);
        const chest = new THREE.Vector3(bot.x, 1.24 * cy, bot.z);
        const limb = new THREE.Vector3(bot.x, 0.55 * cy, bot.z);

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

      const mult = zone === 'head' ? 2.15 : zone === 'chest' ? 1.0 : 0.72;
      const dmg = Math.round(w.damage * mult * (coverHit && wallbang > 0 && wallbang < 1 ? wallbang : 1));
      const hitPos = origin.clone().addScaledVector(dir, bestT);
      if (w.id !== 'knife') spawnTracer(muzzle, hitPos, w.color);
      lastTo = hitPos;

      if (hitRemote) {
        hitAny = true;
        arenaState.shotsHit += 1;
        if (zone === 'head') hitHead = true;
        spawnBurst(hitPos, dir, zone === 'head' ? 'head' : 'blood');
        pushDamagePopup(dmg, zone);
        const sum = landed.get(hitRemote.id) ?? { n: 0, zone };
        sum.n += dmg;
        if (zone === 'head') sum.zone = zone;
        landed.set(hitRemote.id, sum);
        const body = bodies.get(hitRemote.id);
        if (body) body.flash = now + 0.16;
      } else if (hitBot) {
        hitAny = true;
        arenaState.shotsHit += 1;
        if (zone === 'head') { hitHead = true; arenaState.headshots += 1; }
        spawnBurst(hitPos, dir, zone === 'head' ? 'head' : 'blood');
        pushDamagePopup(dmg, zone);
        if (damageBot(hitBot, dmg, w.label, zone === 'head', now)) killedNow = true;
      } else if (coverHit) {
        spawnBurst(hitPos, dir.clone().negate(), coverHit.metal ? 'spark' : 'dust');
        impactSpritesRef.current.push({ pos: hitPos.clone(), born: now, life: 0.28, scale: coverHit.metal ? 0.72 : 0.95 });
        if (impactSpritesRef.current.length > 8) impactSpritesRef.current.shift();
        bulletHolesRef.current.push({ pos: hitPos.clone(), color: coverHit.metal ? '#111417' : '#2a2621' });
        if (bulletHolesRef.current.length > 36) bulletHolesRef.current.shift();
      } else if (dir.y < -0.02) {
        const tG = -origin.y / dir.y;
        if (tG > 0.5 && tG < shotRange) {
          const gp = origin.clone().addScaledVector(dir, tG).add(new THREE.Vector3(0, 0.08, 0));
          spawnBurst(gp, upVec, 'dust');
          impactSpritesRef.current.push({ pos: gp.clone(), born: now, life: 0.28, scale: 0.9 });
          if (impactSpritesRef.current.length > 8) impactSpritesRef.current.shift();
        }
      }
    }

    for (const [to, { n, zone }] of landed) sayArena({ type: 'hit', to, n, zone, w: w.label });
    if (lastTo) sayArena({ type: 'shot', w: wi, f: muzzle.toArray(), t: lastTo.toArray() });

    if (hitAny) {
      arenaState.hitAt = now;
      if (hitHead) radioEngine.headshotDink();
      else soundEngine.chime(killedNow ? 1240 : 880);
    }
    if (killedNow) arenaState.killAt = now;
    // Do NOT call force() on every bullet shot — tracers/particles/flash animate in useFrame with zero React stutter!
  };

  const fireShotRef = useRef(fireShot);
  fireShotRef.current = fireShot;
  const meleeRef = useRef(performMeleeSlap);
  meleeRef.current = performMeleeSlap;
  const reloadRef = useRef(startReload);
  reloadRef.current = startReload;
  const pickupRef = useRef(pickupDrop);
  pickupRef.current = pickupDrop;
  const throwRef = useRef(throwUtility);
  throwRef.current = throwUtility;
  const medkitRef = useRef(useMedkit);
  medkitRef.current = useMedkit;

  useEffect(() => {
    const activateArmor = (now: number) => {
      if (now < arenaState.armorCooldownUntil) return;
      arenaState.armor = Math.min(100, arenaState.armor + 25);
      arenaState.armorActiveUntil = now + 8.0;
      arenaState.armorCooldownUntil = now + 18.0;
      soundEngine.chime(980);
      arenaState.radioCallout = { text: 'ARMOR OVERDRIVE ACTIVE (+25 Shield · -50% DMG)', ts: now };
    };
    const tryInteract = () => {
      // 1. Toggle nearest hinged house door within 2.2m (swings smoothly away from player!)
      const door = toggleNearestDoor(streamer.activeHouses, ride.x, pochinkiState.playerCtrl.footY + 1.0, ride.z, 2.2);
      if (door) {
        soundEngine.click(door.open ? 520 : 380, 0.09);
        return;
      }
      // 2. Pick up randomized floor/rooftop house loot within 2.2m
      for (const h of streamer.activeHouses) {
        const item = h.loot.find((it) => !it.taken && Math.hypot(it.x - ride.x, it.z - ride.z) < 2.2 && Math.abs(it.y - pochinkiState.playerCtrl.footY) < 1.6);
        if (item) {
          item.taken = true;
          if (item.mesh) item.mesh.visible = false;
          if (item.kind === 'weapon' && typeof item.weaponIdx === 'number') {
            arenaState.weaponIdx = item.weaponIdx;
            arenaState.ammo[item.weaponIdx] = ARENA_WEAPONS[item.weaponIdx].magSize;
            arenaState.reloading = false;
            arenaState.holstered = false;
          } else if (item.kind === 'ammo') {
            arenaState.ammo[arenaState.weaponIdx] = ARENA_WEAPONS[arenaState.weaponIdx].magSize;
          } else if (item.kind === 'medkit') {
            arenaState.medkits += 1;
          } else if (item.kind === 'armor') {
            arenaState.armor = Math.min(100, arenaState.armor + 35);
          }
          soundEngine.chime(880);
          onPickup?.(`Looted ${item.label}`);
          return;
        }
      }
      if (bombState.current.planted && Math.hypot(ride.x - bombState.current.x, ride.z - bombState.current.z) < 4.5) {
        bombState.current.planted = false;
        soundEngine.chime(1240);
        arenaState.radioCallout = { text: 'BOMB DEFUSED! DEFENDERS WIN ROUND!', ts: performance.now() / 1000 };
        onMatchEnd?.(1);
        return;
      }
      if (arenaState.nearDeathBox) {
        arenaState.lootOpen = !arenaState.lootOpen;
        if (arenaState.lootOpen && document.pointerLockElement) document.exitPointerLock();
        return;
      }
      const idx = dropsRef.current.findIndex((d) => Math.hypot(d.x - ride.x, d.z - ride.z) < 3.0);
      if (idx >= 0) {
        const [picked] = dropsRef.current.splice(idx, 1);
        pickupRef.current(picked);
        force((n) => n + 1);
      }
    };

    let ctrlHeld = false;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
      const k = (e.key ?? '').toLowerCase();
      if (!k) return;
      const now = performance.now() / 1000;
      if (k === 'b' && !e.repeat) {
        arenaState.buyMenuOpen = !arenaState.buyMenuOpen;
        if (arenaState.buyMenuOpen && document.pointerLockElement) document.exitPointerLock();
        return;
      }
      if (k === 'v' && !e.repeat) {
        arenaState.fireMode = arenaState.fireMode === 'auto' ? 'semi' : 'auto';
        soundEngine.click(1350, 0.06);
        return;
      }
      // Classic Augmentations: F1 Cloak, F2 Armor, F3 Stealth Dash (PlayerBike), F4 Smart Vision
      if (e.key === 'F1') {
        e.preventDefault();
        if (now >= arenaState.cloakCooldownUntil) {
          arenaState.cloakUntil = now + 6.0;
          arenaState.cloakCooldownUntil = now + 16.0;
          soundEngine.chime(420);
          arenaState.radioCallout = { text: 'CLOAK ENGAGED (Invisible to bots for 6s)', ts: now };
        }
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        activateArmor(now);
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        if (now >= arenaState.smartVisionCooldownUntil) {
          arenaState.smartVisionUntil = now + 8.0;
          arenaState.smartVisionCooldownUntil = now + 18.0;
          soundEngine.chime(1120);
          arenaState.radioCallout = { text: 'SMART VISION ACTIVE (Threats Highlighted)', ts: now };
        }
        return;
      }
      // Hold Ctrl to crouch (tracked separately so releasing Ctrl never cancels a C toggle!)
      if (k === 'control' && !e.repeat) {
        ctrlHeld = true;
        arenaState.stance = 'crouch';
        arenaState.crouching = true;
      }
      if (k === 'c' && !e.repeat) {
        ctrlHeld = false;
        arenaState.stance = arenaState.stance === 'crouch' ? 'stand' : 'crouch';
        arenaState.crouching = arenaState.stance !== 'stand';
      }
      // Classic Z = Quick Health (Medkit), X = Quick Energy / Flashbang
      if (k === 'z' && !e.repeat) { medkitRef.current(); return; }
      if (k === 'x' && !e.repeat) { throwRef.current('flash'); return; }
      // Classic Q = Close-range Takedown / Melee, E = Universal Interact (F kept as alias)
      if (k === 'q' && !e.repeat) { meleeRef.current('punch'); return; }
      if ((k === 'e' || k === 'f') && !e.repeat) { tryInteract(); return; }
      // Classic H = Holster / Draw weapon
      if (k === 'h' && !e.repeat) {
        arenaState.holstered = !arenaState.holstered;
        arenaState.ads = false;
        soundEngine.click(arenaState.holstered ? 620 : 1180, 0.06);
        return;
      }
      if (k === 'alt') { e.preventDefault(); arenaState.freeLookActive = true; }
      if (k === 'escape' || k === 'backspace') {
        arenaState.buyMenuOpen = false;
        arenaState.lootOpen = false;
        firing.current = false;
        arenaState.ads = false;
        arenaState.inCover = false;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        if (arenaState.nearDeathBox) arenaState.lootOpen = !arenaState.lootOpen;
        else arenaState.scoreboardOpen = true;
      }
      // Quickslots 1–5 Weapons, 6–9 Items
      if (['1', '2', '3', '4', '5'].includes(e.key) && !e.repeat) {
        arenaState.weaponIdx = Number(e.key) - 1;
        arenaState.holstered = false;
        arenaState.reloading = false;
        soundEngine.click(1200, 0.05);
      }
      if (e.key === '6' && !e.repeat) medkitRef.current();
      if (e.key === '7' && !e.repeat) throwRef.current('frag');
      if (e.key === '8' && !e.repeat) throwRef.current('flash');
      if (e.key === '9' && !e.repeat) activateArmor(now);
      if (k === 'p' && !e.repeat) arenaState.fpv = !arenaState.fpv;
      if (k === 'r' && !e.repeat) reloadRef.current();
      if (k === 't' && !e.repeat && gameModeManager.matchMode === 'arcade' && !shared) {
        const distA = Math.hypot(ride.x - 10, ride.z + 10);
        const distB = Math.hypot(ride.x + 10, ride.z + 10);
        if (!bombState.current.planted && (distA < 6 || distB < 6)) {
          bombState.current = { planted: true, site: distA < distB ? 'A' : 'B', x: distA < distB ? 10 : -10, z: -10, fuse: 25, beepCd: 1.0 };
          soundEngine.chime(980);
          arenaState.radioCallout = { text: `BOMB PLANTED AT SITE ${bombState.current.site}! (25s)`, ts: now };
        }
      }
      if (k === 'g' && !e.repeat) throwRef.current('frag');
      if (k === 'j' && !e.repeat) meleeRef.current('punch');
      if (k === 'k' && !e.repeat) meleeRef.current('kick');
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = (e.key ?? '').toLowerCase();
      if (!k) return;
      if (k === 'control' && ctrlHeld) {
        ctrlHeld = false;
        arenaState.stance = 'stand';
        arenaState.crouching = false;
      }
      if (k === 'alt') arenaState.freeLookActive = false;
      if (e.key === 'Tab') arenaState.scoreboardOpen = false;
    };
    const onBlur = () => {
      firing.current = false;
      ctrlHeld = false;
      arenaState.ads = false;
      arenaState.inCover = false;
      arenaState.freeLookActive = false;
      arenaState.scoreboardOpen = false;
    };
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS' || arenaState.buyMenuOpen || arenaState.lootOpen) return;
      e.preventDefault();
      const dir = e.deltaY > 0 ? 1 : -1;
      arenaState.weaponIdx = (arenaState.weaponIdx + dir + ARENA_WEAPONS.length) % ARENA_WEAPONS.length;
      arenaState.holstered = false;
      arenaState.reloading = false;
      soundEngine.click(1200, 0.05);
    };
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS' || arenaState.buyMenuOpen || arenaState.lootOpen) return;
      if (e.button === 0) {
        firing.current = true;
        fireShotRef.current();
      } else if (e.button === 1) {
        e.preventDefault();
        throwRef.current('frag');
      } else if (e.button === 2) {
        arenaState.ads = prefs.adsToggle ? !arenaState.ads : true;
        if (!arenaState.ads) { arenaState.inCover = false; return; }
        const dirX = -Math.sin(ride.yaw);
        const dirZ = -Math.cos(ride.yaw);
        const nearCov =
          mapObstacleHits(battleMap, ride.x + dirX * 1.15, ride.z + dirZ * 1.15, 0.65) ||
          (battleMap.id === 'bhaktapur'
            ? sampleTaumadhiFloor(ride.x + dirX * 1.15, ride.z + dirZ * 1.15, 0).blocked
            : buildingWallHits(streamer.activeHouses, ride.x + dirX * 1.15, 0, ride.z + dirZ * 1.15, 1.5, 0.55));
        arenaState.inCover = nearCov;
      }
    };
    const onUp = (e: MouseEvent) => {
      if (e.button === 0) { firing.current = false; arenaState.shotCount = 0; }
      if (e.button === 2 && !prefs.adsToggle) { arenaState.ads = false; arenaState.inCover = false; }
    };
    const onTouchFire = (e: Event) => {
      const { down } = (e as CustomEvent<{ down: boolean }>).detail;
      firing.current = !!down;
      if (down) fireShotRef.current();
      else arenaState.shotCount = 0;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('empire:touch-fire', onTouchFire);
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('empire:touch-fire', onTouchFire);
      window.removeEventListener('wheel', onWheel);
    };
  }, [onMatchEnd, battleMap, streamer]);

  const botSpot = useRef<Spot>({ t: 0, x: 0, y: 0, z: 0, yaw: 0 }).current;
  const myMove = useRef({ x: ride.x, z: ride.z, at: 0, speed: 0 }).current;

  /** What the others see of this player */
  const tellMatch = (now: number) => {
    if (now - myMove.at < 0.05) return;
    const gone = Math.hypot(ride.x - myMove.x, ride.z - myMove.z);
    Object.assign(myMove, { speed: gone < 3 ? gone / (now - myMove.at) : 0, x: ride.x, z: ride.z, at: now });
    const hidden = now < arenaState.cloakUntil || now < arenaState.spawnProtectUntil || arenaState.respawnLeftSec > 0;
    const pose = (arenaState.stance === 'crouch' ? 1 : arenaState.stance === 'prone' ? 2 : 0) | (arenaState.ads || now - lastShot.current < 0.6 ? 4 : 0) | (arenaState.reloading ? 8 : 0) | (hidden ? 16 : 0);
    arenaNet.client?.sendMove(ride.x, pochinkiState.playerCtrl.footY + 0.72, ride.z, ride.yaw, myMove.speed, false, [Math.round(arenaState.aimPitch * 100) / 100, pose, arenaState.weaponIdx, ride.hp]);
  };

  /** What the match has to say since the last frame */
  const hearMatch = (now: number) => {
    arenaState.matchLeftSec = Math.max(0, (arenaNet.endsAt - performance.now()) / 1000);
    arenaState.alphaScore = arenaNet.alpha;
    arenaState.bravoScore = arenaNet.bravo;
    for (const m of arenaNet.inbox.splice(0)) {
      if (m.type === 'shot') {
        const rp = peopleRef.current.get(m.id), w = ARENA_WEAPONS[m.w] ?? ARENA_WEAPONS[1];
        if (!rp) continue;
        rp.shotAt = now;
        // From the weapon that is seen, not from the camera behind it
        const from = rp.shown ? new THREE.Vector3(rp.shown.x, rp.shown.y + 1.42 * tallness(rp), rp.shown.z) : new THREE.Vector3(...(m.f as [number, number, number]));
        if (w.id !== 'knife') spawnTracer(from, new THREE.Vector3(...(m.t as [number, number, number])), rp.team === arenaNet.team ? '#38bdf8' : '#ff9c5a');
        const loud = 1 - Math.hypot(from.x - ride.x, from.z - ride.z) / 130;
        if (loud > 0.05) radioEngine.gunshot(w.id, loud * loud);
      } else if (m.type === 'nade') {
        throwablesRef.current.push({ kind: m.kind, relayed: true, pos: new THREE.Vector3(...(m.p as [number, number, number])), vel: new THREE.Vector3(...(m.v as [number, number, number])), fuse: m.bot ? 2.0 : m.kind === 'frag' ? 1.75 : 1.15 });
      } else if (m.type === 'bots') {
        if (arenaNet.runner) continue;
        const seen = new Set<number>();
        for (const [id, x, z, heading, hp, flags, lean] of m.b as number[][]) {
          const b = botsRef.current.find((q) => q.id === id);
          if (!b) continue;
          seen.add(id);
          // A bot that starts again elsewhere appears there
          if (b.track?.length && flags & 2) b.track.length = 0;
          addSpot((b.track ??= []), { t: performance.now(), x, y: 0, z, yaw: heading });
          Object.assign(b, { hp, lean, crouching: !!(flags & 1), state: flags & 4 ? 'peek_attack' : flags & 1 ? 'hiding' : 'advance', healTimer: flags & 8 ? 1 : 0, reloadTimer: flags & 16 ? 1 : 0, blindTimer: flags & 32 ? 1 : 0 });
          b.respawnTimer = flags & 2 ? Math.max(0.3, b.respawnTimer) : 0;
        }
        for (const b of botsRef.current) b.benched = !seen.has(b.id);
        for (const [id, x, y, z] of m.s as number[][]) {
          const b = botsRef.current.find((q) => q.id === id);
          if (b) spawnTracer(new THREE.Vector3(b.x, 1.48, b.z), new THREE.Vector3(x, y, z), b.team === arenaNet.team ? '#38bdf8' : '#ff9c5a');
        }
      } else if (m.type === 'bot_hit') {
        const b = botsRef.current.find((q) => q.id === m.bot);
        if (b && !b.benched && b.respawnTimer <= 0) damageBot(b, m.n, m.w, m.zone === 'head', now, m.by);
      } else if (m.type === 'hurt') {
        if (arenaState.respawnLeftSec > 0 || now < arenaState.spawnProtectUntil || arenaState.result) continue;
        const raw = now < arenaState.armorActiveUntil ? Math.round(m.n * 0.5) : m.n;
        const absorbed = m.zone === 'head' ? 0 : Math.min(arenaState.armor, Math.round(raw * 0.45));
        arenaState.armor -= absorbed;
        arenaState.damageFlashAt = now;
        arenaState.damageAngleDeg = THREE.MathUtils.radToDeg(Math.atan2(ride.x - m.x, ride.z - m.z) - ride.yaw);
        soundEngine.chime(210);
        arenaNet.lastHurt = { by: m.by, zone: m.zone, w: m.w };
        onPlayerHit(Math.max(1, raw - absorbed), nameOf(m.by));
      } else if (m.type === 'kill') {
        const bot = botsRef.current.find((b) => `b${b.id}` === m.id), rp = peopleRef.current.get(m.id);
        const side = arenaNet.rows.find((r) => r[0] === (m.by || m.id))?.[2] ?? 'alpha';
        if (bot) {
          dropLoot(bot.name, bot.x, bot.z, bot.weaponIdx, now);
          if (!arenaNet.runner) bot.respawnTimer = 3.2;
        } else if (rp) {
          rp.downUntil = now + 2.65;
          if (rp.shown) { dropLoot(rp.name, rp.shown.x, rp.shown.z, rp.arena?.[2] ?? 1, now); spawnBurst(new THREE.Vector3(rp.shown.x, rp.shown.y + 1.2, rp.shown.z), upVec, 'blood'); }
        }
        pushKillFeed(m.by ? `${nameOf(m.by)} ${m.head ? '⌖ HS' : '▸'} ${nameOf(m.id)} (${m.w})` : `${nameOf(m.id)} fell`, side, m.head);
        if (m.by === arenaNet.me) { arenaState.killAt = now; celebrate(m.w, m.head); }
        syncScoreboard();
        force((n) => n + 1);
      } else if (m.type === 'over') {
        arenaNet.over = true;
        arenaState.result = m.win;
        arenaState.respawnLeftSec = 0;
        arenaState.damageFlashAt = -10;
        arenaState.flashBlindSec = 0;
        firing.current = false;
        syncScoreboard();
        if (!matchEndedRef.current) { matchEndedRef.current = true; onMatchEnd?.(m.win === arenaNet.team ? 1 : 2); }
      }
    }
  };

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() / 1000;

    if (arenaNet.on) { hearMatch(now); tellMatch(now); }
    else arenaState.matchLeftSec = Math.max(0, arenaState.matchLeftSec - dt);
    if (arenaState.flashBlindSec > 0) arenaState.flashBlindSec = Math.max(0, arenaState.flashBlindSec - dt);

    if (arenaState.respawnLeftSec > 0) {
      arenaState.respawnLeftSec = Math.max(0, arenaState.respawnLeftSec - dt);
      if (arenaState.respawnLeftSec === 0) {
        const isTau = battleMap.id === 'bhaktapur';
        const sx = isTdmSpawnX(arenaState.team, isTau, battleMap.theme.spawnPoints[0][0]);
        const sz = isTdmSpawnZ(arenaState.team, isTau, battleMap.theme.spawnPoints[0][1]);
        window.dispatchEvent(new CustomEvent('empire:teleport', { detail: shared ? home() : { x: sx, z: sz, yaw: arenaState.team === 'bravo' ? Math.PI : 0 } }));
        resetArenaWeapons();
        arenaState.spawnProtectUntil = now + 3.5;
      }
    }

    // Stream 250m Pochinki sectors around player & smoothly swing interactive hinged doors
    // Not at once: for a moment while leaving, the player is already back in the city
    lostFor.current = Math.hypot(ride.x, ride.z) > ARENA_LIMIT ? lostFor.current + dt : 0;
    if (lostFor.current > 1) window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { ...(shared ? home() : arenaSpawn(battleMap.id as BattleMapId, arenaState.team)), onFoot: true } }));
    streamer.update(ride.x, ride.z);
    pochinkiState.activeHouses = streamer.activeHouses;
    stepDoors(streamer.activeHouses, dt);

    const doorPrompt = findDoorPrompt(streamer.activeHouses, ride.x, pochinkiState.playerCtrl.footY + 1.0, ride.z, 2.2);
    let lootPrompt = '';
    if (!doorPrompt) {
      for (const h of streamer.activeHouses) {
        const it = h.loot.find((x) => !x.taken && Math.hypot(x.x - ride.x, x.z - ride.z) < 2.2 && Math.abs(x.y - pochinkiState.playerCtrl.footY) < 1.6);
        if (it) { lootPrompt = `[F] Loot ${it.label}`; break; }
      }
    }

    const nearDrop = dropsRef.current.find((d) => Math.hypot(d.x - ride.x, d.z - ride.z) < 3.0);
    arenaState.dropsNearPrompt = doorPrompt || lootPrompt || (nearDrop ? `[F] Pick up ${ARENA_WEAPONS[nearDrop.weaponIdx].label}` : '');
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
    if (firing.current && !arenaState.buyMenuOpen && !arenaState.lootOpen && arenaState.fireMode === 'auto' && ARENA_WEAPONS[arenaState.weaponIdx].auto) fireShot();
    arenaState.spreadBloom = Math.max(0, arenaState.spreadBloom - dt * 0.12);

    // CS:GO C4 bomb timer
    if (bombState.current.planted && gameModeManager.matchMode === 'arcade') {
      bombState.current.fuse -= dt;
      bombState.current.beepCd -= dt;
      if (bombState.current.beepCd <= 0) {
        soundEngine.click(1600 + (25 - bombState.current.fuse) * 35, 0.08);
        bombState.current.beepCd = Math.max(0.16, bombState.current.fuse / 25);
      }
      if (bombState.current.fuse <= 0) {
        bombState.current.planted = false;
        radioEngine.explosion();
        ride.shake = 0.85;
        shockwavesRef.current.push({ pos: new THREE.Vector3(bombState.current.x, 0.4, bombState.current.z), born: now, life: 0.7, color: '#f97316' });
        arenaState.radioCallout = { text: `SITE ${bombState.current.site} DETONATED! ATTACKERS WIN!`, ts: now };
        onMatchEnd?.(2);
      }
    }
    if (bombMeshRef.current) {
      bombMeshRef.current.visible = bombState.current.planted;
      if (bombState.current.planted) bombMeshRef.current.position.set(bombState.current.x, 0.12, bombState.current.z);
    }

    // Classic / Ranked BR zones, cargo plane & Red Zone artillery
    const brStep = gameModeManager.step(dt, ride.x, ride.z);
    if (brStep.zoneTickDps) {
      zoneTickAccum.current += dt;
      if (zoneTickAccum.current >= 1.0) {
        zoneTickAccum.current = 0;
        onPlayerHit(Math.round(brStep.zoneTickDps), 'BLUE ZONE');
      }
    }
    if (brStep.redBlast) {
      radioEngine.explosion();
      ride.shake = Math.min(1, ride.shake + 0.5);
      shockwavesRef.current.push({ pos: new THREE.Vector3(brStep.redBlast.x, 0.2, brStep.redBlast.z), born: now, life: 0.65, color: '#ef4444' });
      if (Math.hypot(ride.x - brStep.redBlast.x, ride.z - brStep.redBlast.z) < brStep.redBlast.r) {
        onPlayerHit(24, 'RED ZONE ARTILLERY');
      }
    }
    if (planeRef.current) {
      planeRef.current.visible = gameModeManager.phase === 'plane';
      planeRef.current.position.set(gameModeManager.planeX, 28, gameModeManager.planeZ);
    }
    if (zoneRingRef.current) {
      zoneRingRef.current.visible = gameModeManager.matchMode !== 'arcade';
      zoneRingRef.current.position.set(gameModeManager.zoneCenterX, 12, gameModeManager.zoneCenterZ);
      zoneRingRef.current.scale.set(gameModeManager.zoneRadius, 1, gameModeManager.zoneRadius);
    }
    if (redZoneRef.current) {
      redZoneRef.current.visible = gameModeManager.redActive;
      redZoneRef.current.position.set(gameModeManager.redX, 0.06, gameModeManager.redZ);
      redZoneRef.current.scale.setScalar(gameModeManager.redRadius);
    }

    const nearBox = arenaState.deathBoxes.find((db) => db.items.length > 0 && Math.hypot(db.x - ride.x, db.z - ride.z) < 3.4) || null;
    arenaState.nearDeathBox = nearBox;
    if (nearBox) arenaState.dropsNearPrompt = `[F] Loot ${nearBox.ownerName}'s Death Box`;

    for (let i = 0; i < 36; i++) {
      const hm = holeMeshes.current[i];
      if (!hm) continue;
      const hole = bulletHolesRef.current[i];
      hm.visible = !!hole;
      if (hole) {
        hm.position.copy(hole.pos);
        (hm.material as THREE.MeshBasicMaterial).color.set(hole.color);
      }
    }

    if (flashRef.current) {
      flashTimer.current = Math.max(0, flashTimer.current - dt);
      flashRef.current.position.copy(camera.position);
      flashRef.current.intensity = flashTimer.current > 0 ? 22 : 0;
    }

    // Unified absolute 3D wall/cover/temple line-of-sight blocker
    const isLineBlocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.4) return false;
      const ux = dx / dist, uy = dy / dist, uz = dz / dist;
      const span = Math.max(0.2, dist - 0.35);
      if (rayHitsMapCover(battleMap, ax, ay, az, ux, uy, uz, span)) return true;
      if (battleMap.id === 'bhaktapur') {
        for (let step = 0.5; step < span; step += 0.5) {
          if (taumadhiSolidHit(ax + ux * step, ay + uy * step, az + uz * step)) return true;
        }
      } else if (rayHitsBuildingsAndDoors(streamer.activeHouses, ax, ay, az, ux, uy, uz, span)) {
        return true;
      }
      return false;
    };

    // Update thrown Frag Grenades & Flashbangs (from both player AND bots!)
    const liveThrown: ThrowableObj[] = [];
    for (const th of throwablesRef.current) {
      th.fuse -= dt;
      th.vel.y -= 18 * dt;
      const nx = th.pos.x + th.vel.x * dt;
      const nz = th.pos.z + th.vel.z * dt;
      const hitWallX =
        mapObstacleHits(battleMap, nx, th.pos.z, 0.25) ||
        (battleMap.id === 'bhaktapur' ? taumadhiSolidHit(nx, th.pos.y, th.pos.z) : buildingWallHits(streamer.activeHouses, nx, Math.max(0, th.pos.y - 0.2), th.pos.z, 0.4, 0.25));
      const hitWallZ =
        mapObstacleHits(battleMap, th.pos.x, nz, 0.25) ||
        (battleMap.id === 'bhaktapur' ? taumadhiSolidHit(th.pos.x, th.pos.y, nz) : buildingWallHits(streamer.activeHouses, th.pos.x, Math.max(0, th.pos.y - 0.2), nz, 0.4, 0.25));
      if (hitWallX) th.vel.x *= -0.45;
      else th.pos.x = nx;
      if (hitWallZ) th.vel.z *= -0.45;
      else th.pos.z = nz;
      th.pos.y += th.vel.y * dt;
      if (th.pos.y < 0.16) {
        th.pos.y = 0.16;
        th.vel.y *= -0.42;
        th.vel.x *= 0.72;
        th.vel.z *= 0.72;
      }

      if (th.fuse <= 0) {
        const playerCenterY = pochinkiState.playerCtrl.footY + (arenaState.stance === 'prone' ? 0.35 : arenaState.stance === 'crouch' ? 0.85 : 1.35);
        if (th.kind === 'frag') {
          radioEngine.explosion();
          ride.shake = Math.min(1, ride.shake + 0.65);
          spawnBurst(th.pos, upVec, 'explosion');
          shockwavesRef.current.push({ pos: th.pos.clone(), born: now, life: 0.45, color: '#ff8c00' });
          // Whoever threw it, or moves the bot that did, works out whom it reached
          if (arenaNet.on && !th.relayed) {
            const from = th.botId !== undefined ? botsRef.current.find((b) => b.id === th.botId)?.team : arenaNet.team;
            const reached = people().filter((p) => p.team !== from && p.shown && now >= (p.downUntil ?? 0)).map((p) => ({ id: p.id, x: p.shown!.x, y: p.shown!.y + 1.35 * tallness(p), z: p.shown!.z }));
            if (from !== arenaNet.team) reached.push({ id: arenaNet.me, x: ride.x, y: playerCenterY, z: ride.z });
            for (const p of reached) {
              const d = Math.hypot(p.x - th.pos.x, p.z - th.pos.z);
              if (d > 8.5 || isLineBlocked(th.pos.x, th.pos.y + 0.25, th.pos.z, p.x, p.y, p.z)) continue;
              const n = Math.round((th.botId !== undefined ? 52 : 120) * (1 - d / 9));
              if (th.botId === undefined) pushDamagePopup(n, 'chest');
              sayArena({ type: 'hit', to: p.id, n, zone: 'chest', w: 'FRAG GRENADE', bot: th.botId, x: th.pos.x, z: th.pos.z });
            }
          }
          if (th.relayed || (arenaNet.on && th.fromBot)) {
            // Seen and heard here, counted there
          } else if (th.fromBot) {
            const dp = Math.hypot(ride.x - th.pos.x, ride.z - th.pos.z);
            const blockedByWall = isLineBlocked(th.pos.x, th.pos.y + 0.25, th.pos.z, ride.x, playerCenterY, ride.z);
            if (!blockedByWall && dp < 8.5 && arenaState.respawnLeftSec <= 0 && now >= arenaState.spawnProtectUntil) {
              const baseDmg = Math.round(52 * (1 - dp / 9));
              const rawDmg = now < arenaState.armorActiveUntil ? Math.round(baseDmg * 0.5) : baseDmg;
              const absorbed = arenaState.armor > 0 ? Math.min(arenaState.armor, Math.round(rawDmg * 0.45)) : 0;
              arenaState.armor = Math.max(0, arenaState.armor - absorbed);
              arenaState.damageFlashAt = now;
              onPlayerHit(Math.max(5, rawDmg - absorbed), 'ENEMY FRAG');
            }
          } else {
            for (const bot of botsRef.current) {
              if (bot.respawnTimer > 0 || bot.benched) continue;
              if (arenaState.team !== 'solo' && bot.team === arenaState.team) continue;
              const d = Math.hypot(bot.x - th.pos.x, bot.z - th.pos.z);
              if (d < 9.5 && !isLineBlocked(th.pos.x, th.pos.y + 0.25, th.pos.z, bot.x, bot.crouching ? 0.85 : 1.35, bot.z)) {
                const dmg = Math.round(135 * (1 - d / 10));
                pushDamagePopup(dmg, 'chest');
                damageBot(bot, dmg, 'FRAG GRENADE', false, now);
              }
            }
          }
        } else {
          radioEngine.flashbang();
          shockwavesRef.current.push({ pos: th.pos.clone(), born: now, life: 0.35, color: '#ffffff' });
          for (const bot of botsRef.current) {
            if (bot.respawnTimer > 0) continue;
            if (Math.hypot(bot.x - th.pos.x, bot.z - th.pos.z) < 12 && !isLineBlocked(th.pos.x, th.pos.y + 0.25, th.pos.z, bot.x, 1.4, bot.z)) {
              bot.blindTimer = 3.2;
            }
          }
          if (Math.hypot(ride.x - th.pos.x, ride.z - th.pos.z) < 8 && !isLineBlocked(th.pos.x, th.pos.y + 0.25, th.pos.z, ride.x, playerCenterY, ride.z)) {
            arenaState.flashBlindSec = 1.4;
          }
        }
        continue;
      }
      liveThrown.push(th);
    }
    throwablesRef.current = liveThrown.slice(0, MAX_THROWN);
    for (let i = 0; i < MAX_THROWN; i++) {
      const m = thrownMeshes.current[i];
      if (!m) continue;
      const th = throwablesRef.current[i];
      m.visible = !!th;
      if (th) {
        m.position.copy(th.pos);
        (m.material as THREE.MeshStandardMaterial).color.set(th.kind === 'frag' ? '#3f5a38' : '#e2e8f0');
      }
    }

    // Shockwaves
    shockwavesRef.current = shockwavesRef.current.filter((sw) => now - sw.born < sw.life);
    for (let i = 0; i < 4; i++) {
      const wm = waveMeshes.current[i];
      if (!wm) continue;
      const sw = shockwavesRef.current[i];
      wm.visible = !!sw;
      if (sw) {
        const t = (now - sw.born) / sw.life;
        wm.position.copy(sw.pos);
        wm.scale.setScalar(0.8 + t * 9.5);
        const mat = wm.material as THREE.MeshBasicMaterial;
        mat.color.set(sw.color);
        mat.opacity = (1 - t) * 0.65;
      }
    }

    // Particles
    const alive: ImpactParticle[] = [];
    for (const pt of particlesRef.current) {
      if (now - pt.born < pt.life) {
        pt.vel.y -= pt.gravity * dt;
        pt.pos.addScaledVector(pt.vel, dt);
        if (pt.pos.y < 0.04) { pt.pos.y = 0.04; pt.vel.multiplyScalar(0.3); }
        alive.push(pt);
      }
    }
    particlesRef.current = alive.length > MAX_PARTICLES ? alive.slice(-MAX_PARTICLES) : alive;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mesh = particleMeshes.current[i];
      if (!mesh) continue;
      const pt = particlesRef.current[i];
      if (!pt) { mesh.visible = false; continue; }
      mesh.visible = true;
      mesh.position.copy(pt.pos);
      mesh.scale.setScalar(pt.size);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(pt.color);
      mat.opacity = Math.max(0, 1 - (now - pt.born) / pt.life);
    }

    // Bullet tracers
    tracersRef.current = tracersRef.current.filter((tr) => now - tr.born < tr.life);
    for (let i = 0; i < MAX_TRACERS; i++) {
      const tm = tracerMeshes.current[i];
      if (!tm) continue;
      const tr = tracersRef.current[i];
      if (!tr) { tm.visible = false; continue; }
      tm.visible = true;
      tmpDir.copy(tr.to).sub(tr.from);
      const len = tmpDir.length();
      tmpMid.copy(tr.from).addScaledVector(tmpDir, 0.5);
      tm.position.copy(tmpMid);
      tm.scale.set(1, Math.max(0.2, len), 1);
      if (len > 0.01) {
        tmpDir.normalize();
        tmpQ.setFromUnitVectors(upVec, tmpDir);
        tm.quaternion.copy(tmpQ);
      }
      const mat = tm.material as THREE.MeshBasicMaterial;
      mat.color.set(tr.color);
      mat.opacity = Math.max(0, 1 - (now - tr.born) / tr.life) * 0.85;
    }

    // ===== TACTICAL SOLDIER AI FSM (Cover-Seeking, Crouch Hiding, Peek Bursts, Reload, Medkit Heal, Grenades & Flanking!) =====
    const radar: typeof arenaState.radarBlips = [];
    for (const d of dropsRef.current) radar.push({ x: d.x, z: d.z, kind: 'drop' });

    const moveToward = (b: ArenaBot, tx: number, tz: number, spd: number): number => {
      const dx = tx - b.x;
      const dz = tz - b.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.25) {
        const vx = (dx / dist) * spd * dt;
        const vz = (dz / dist) * spd * dt;
        const nx = b.x + vx;
        const nz = b.z + vz;
        const canStep = (tx2: number, tz2: number) =>
          (battleMap.id !== 'bhaktapur' || !sampleTaumadhiFloor(tx2, tz2, 0).blocked) &&
          (Math.hypot(tx2, tz2 + 30) <= 78 || !mapObstacleHits(battleMap, tx2, tz2, 0.5)) &&
          (battleMap.id === 'bhaktapur' || !buildingWallHits(streamer.activeHouses, tx2, 0, tz2, 1.65, 0.45));
        if (canStep(nx, b.z)) b.x = nx;
        if (canStep(b.x, nz)) b.z = nz;
        b.face = Math.atan2(dx, dz);
      }
      return dist;
    };

    // The real players, where their last messages put them
    const others = people();
    for (const rp of others) {
      let body = bodies.get(rp.id);
      if (!body) bodies.set(rp.id, (body = { spot: { t: 0, x: rp.x, y: rp.y, z: rp.z, yaw: rp.yaw }, vx: 0, vz: 0, flash: 0 }));
      const wasX = body.spot.x, wasZ = body.spot.z;
      if (rp.track?.length) spotAt(rp.track, performance.now() - BEHIND_MS, body.spot);
      const { x, y, z, yaw } = body.spot;
      rp.shown = { x, y: y - 0.72, z };
      if (dt > 0 && Math.hypot(x - wasX, z - wasZ) < 2) {
        const settle = 1 - Math.exp(-12 * dt);
        body.vx += ((x - wasX) / dt - body.vx) * settle;
        body.vz += ((z - wasZ) / dt - body.vz) * settle;
      }
      const up = now >= (rp.downUntil ?? 0) && rp.arena !== undefined, g = manGroups.get(rp.id);
      if (g) { g.visible = up; g.position.set(x, y - 0.72, z); g.rotation.y = yaw + Math.PI; }
      if (!up) continue;
      noteShadowMover(x, z);
      // Friends always show; an enemy gives away the spot by shooting
      if (rp.team === arenaNet.team) radar.push({ x, z, kind: 'ally' });
      else if (now - (rp.shotAt ?? -10) < 2) radar.push({ x, z, kind: 'enemy' });
    }
    if (shared && !(arenaNet.on && !arenaNet.runner)) {
      const left = { alpha: PER_SIDE, bravo: PER_SIDE };
      left[arenaNet.team] -= 1;
      for (const rp of others) left[rp.team ?? 'alpha'] -= 1;
      for (const b of botsRef.current) b.benched = !arenaState.botsEnabled || left[b.team]-- <= 0;
    }
    const followed = arenaNet.on && !arenaNet.runner;
    const lastThinker = botsRef.current.reduce((n, b, i) => (b.benched || b.respawnTimer > 0 || b.blindTimer > 0 ? n : i), -1);

    botsRef.current.forEach((b, i) => {
      const g = botGroups.current[i];
      if (b.benched || arenaState.result) { if (g) g.visible = !b.benched && b.respawnTimer <= 0; return; }
      if (followed) {
        const fromX = b.x, fromZ = b.z;
        b.respawnTimer = Math.max(0, b.respawnTimer - dt);
        b.flashHit = Math.max(0, b.flashHit - dt);
        if (b.track?.length) {
          const at = spotAt(b.track, performance.now() - BEHIND_MS, botSpot);
          b.x = at.x; b.z = at.z; b.heading = b.face = at.yaw;
        }
        if (dt > 0 && Math.hypot(b.x - fromX, b.z - fromZ) < 2) {
          const settle = 1 - Math.exp(-12 * dt);
          b.vx += ((b.x - fromX) / dt - b.vx) * settle;
          b.vz += ((b.z - fromZ) / dt - b.vz) * settle;
        }
        if (g) { g.visible = b.respawnTimer <= 0; g.position.set(b.x, 0, b.z); g.rotation.y = b.heading; }
        if (b.respawnTimer <= 0) { noteShadowMover(b.x, b.z); radar.push({ x: b.x, z: b.z, kind: b.team === arenaNet.team ? 'ally' : 'enemy' }); }
        return;
      }
      if (b.track) b.track.length = 0;
      if (!arenaState.botsEnabled || b.respawnTimer > 0) {
        if (b.respawnTimer > 0) {
          b.respawnTimer = Math.max(0, b.respawnTimer - dt);
          if (b.respawnTimer === 0 && (gameModeManager.matchMode === 'tdm' || gameModeManager.matchMode === 'arcade')) {
            // Respawn bot back on its own protected team base!
            b.x = (b.team === 'alpha' ? -6 + (i % 3) * 6 : -9 + (i % 4) * 6);
            b.z = battleMap.id === 'bhaktapur' ? (b.team === 'alpha' ? 17.5 : -7.5) : (b.team === 'alpha' ? 28 : -18);
            b.hp = b.maxHp;
            b.armor = 60;
            b.ammo = b.maxAmmo;
          }
        }
        if (g) g.visible = false;
        return;
      }
      if (g) g.visible = true;
      b.flashHit = Math.max(0, b.flashHit - dt);
      b.blindTimer = Math.max(0, b.blindTimer - dt);
      b.grenadeCd = Math.max(0, b.grenadeCd - dt);
      const wasX = b.x;
      const wasZ = b.z;

      const isEnemy = arenaState.team === 'solo' || b.team !== arenaState.team;
      radar.push({ x: b.x, z: b.z, kind: isEnemy ? 'enemy' : 'ally' });

      if (b.blindTimer <= 0) {
        // Unified Smart Cover Selector: hides on the exact far side of Taumadhi barriers OR 1km obstacles!
        const findSmartCover = (bx: number, bz: number, tx: number, tz: number) => {
          if (battleMap.id === 'bhaktapur') {
            let best: { score: number; x: number; z: number; peekX: number; peekZ: number } | null = null;
            for (const c of TAUMADHI_TDM_COVER) {
              const vx = c.x - tx;
              const vz = c.z - tz;
              const vl = Math.hypot(vx, vz) || 1;
              const ax = vx / vl, az = vz / vl;
              const hx = c.x + ax * (c.halfW + 0.95);
              const hz = c.z + az * (c.halfD + 0.95);
              if (sampleTaumadhiFloor(hx, hz, 0).blocked) continue;
              const px = hx + (-az) * (c.halfW + 1.05);
              const pz = hz + ax * (c.halfD + 1.05);
              const score = Math.hypot(hx - bx, hz - bz) + Math.abs(Math.hypot(hx - tx, hz - tz) - 18) * 0.35;
              if (!best || score < best.score) best = { score, x: hx, z: hz, peekX: px, peekZ: pz };
            }
            if (best) return best;
          }
          return findTacticalCoverSpot(battleMap, bx, bz, tx, tz);
        };

        // Overrides the direction of travel, so a bot can step sideways with its rifle on the target
        const faceToward = (tx: number, tz: number) => { b.face = Math.atan2(tx - b.x, tz - b.z); };

        // Squad dispersion repulsion so teammates NEVER clump side-by-side in the road!
        for (const other of botsRef.current) {
          if (other.id === b.id || other.respawnTimer > 0 || other.benched) continue;
          const sx = b.x - other.x;
          const sz = b.z - other.z;
          const sd = Math.hypot(sx, sz);
          if (sd > 0.05 && sd < 2.8) {
            const push = (2.8 - sd) * 1.4 * dt;
            const nx = b.x + (sx / sd) * push;
            const nz = b.z + (sz / sd) * push;
            if ((battleMap.id !== 'bhaktapur' || !sampleTaumadhiFloor(nx, nz, 0).blocked) && !mapObstacleHits(battleMap, nx, nz, 0.45)) {
              b.x = nx;
              b.z = nz;
            }
          }
        }

        // Dynamic Multi-Target Threat Scoring (cached every 0.18s to avoid 40+ raycasts/frame; exact LOS still checked on shot!)
        const playerEyeY = pochinkiState.playerCtrl.footY + (arenaState.stance === 'prone' ? 0.36 : arenaState.stance === 'crouch' ? 0.88 : 1.46);
        const botEyeY = b.crouching ? 1.0 : 1.5;
        let bestTarget = botTargetCache.current.get(b.id) ?? null;
        if (now >= aiScanAt.current || !bestTarget || (bestTarget.bot && (bestTarget.bot.respawnTimer > 0 || bestTarget.bot.benched)) || (bestTarget.man && now < (bestTarget.man.downUntil ?? 0))) {
          if (i === lastThinker) aiScanAt.current = now + 0.18;
          bestTarget = null;
          if (isEnemy && now >= arenaState.cloakUntil && arenaState.respawnLeftSec <= 0 && gameModeManager.phase === 'combat' && now >= arenaState.spawnProtectUntil) {
            const d = Math.hypot(ride.x - b.x, ride.z - b.z);
            const blk = isLineBlocked(b.x, botEyeY, b.z, ride.x, playerEyeY, ride.z);
            const idealD = b.weaponIdx === 2 ? 14 : b.weaponIdx === 3 ? 42 : 28;
            const score = (blk ? 0 : 65) + 45 - Math.abs(d - idealD) * 0.5;
            bestTarget = { kind: 'player', x: ride.x, y: playerEyeY, z: ride.z, dist: d, blocked: blk, score };
          }
          for (const rp of others) {
            if (rp.team === b.team || !rp.shown || now < (rp.downUntil ?? 0) || (rp.arena?.[1] ?? 16) & 16) continue;
            const { x, z } = rp.shown, y = rp.shown.y + 1.46 * tallness(rp);
            const d = Math.hypot(x - b.x, z - b.z);
            const blk = isLineBlocked(b.x, botEyeY, b.z, x, y, z);
            const score = (blk ? 0 : 65) + 45 - Math.abs(d - (b.weaponIdx === 2 ? 14 : b.weaponIdx === 3 ? 42 : 28)) * 0.5;
            if (!bestTarget || score > bestTarget.score) bestTarget = { kind: 'man', x, y, z, dist: d, blocked: blk, man: rp, score };
          }
          for (const foe of botsRef.current) {
            if (foe.team === b.team || foe.respawnTimer > 0 || foe.benched) continue;
            const d = Math.hypot(foe.x - b.x, foe.z - b.z);
            const fy = foe.crouching ? 0.92 : 1.42;
            const blk = isLineBlocked(b.x, botEyeY, b.z, foe.x, fy, foe.z);
            const idealD = b.weaponIdx === 2 ? 14 : b.weaponIdx === 3 ? 42 : 28;
            const lowHpBonus = foe.hp < 45 ? 24 : 0;
            const score = (blk ? 0 : 60) + lowHpBonus + 40 - Math.abs(d - idealD) * 0.5;
            if (!bestTarget || score > bestTarget.score) {
              bestTarget = { kind: 'bot', x: foe.x, y: fy, z: foe.z, dist: d, blocked: blk, bot: foe, score };
            }
          }
          botTargetCache.current.set(b.id, bestTarget);
        } else if (bestTarget.kind === 'player') {
          bestTarget.x = ride.x; bestTarget.y = playerEyeY; bestTarget.z = ride.z;
          bestTarget.dist = Math.hypot(ride.x - b.x, ride.z - b.z);
        } else if (bestTarget.man?.shown) {
          bestTarget.x = bestTarget.man.shown.x; bestTarget.z = bestTarget.man.shown.z;
          bestTarget.y = bestTarget.man.shown.y + 1.46 * tallness(bestTarget.man);
          bestTarget.dist = Math.hypot(bestTarget.x - b.x, bestTarget.z - b.z);
        } else if (bestTarget.bot) {
          bestTarget.x = bestTarget.bot.x; bestTarget.z = bestTarget.bot.z;
          bestTarget.y = bestTarget.bot.crouching ? 0.92 : 1.42;
          bestTarget.dist = Math.hypot(bestTarget.bot.x - b.x, bestTarget.bot.z - b.z);
        }

        const tdx = (bestTarget ? bestTarget.x : ride.x) - b.x;
        const tdz = (bestTarget ? bestTarget.z : ride.z) - b.z;
        const pDist = bestTarget ? bestTarget.dist : Math.hypot(tdx, tdz);
        const dirToTargetX = tdx / (pDist || 1);
        const dirToTargetZ = tdz / (pDist || 1);
        const losBlocked = bestTarget ? bestTarget.blocked : true;

        // Shared Intelligent Tactical FSM for BOTH Alpha allies & Bravo enemies!
        if (!isEnemy && !bestTarget) {
          const flankSide = i % 2 === 0 ? -10 : 10;
          moveToward(b, ride.x + flankSide, ride.z - 6, 3.8);
          b.crouching = false;
          b.lean = 0;
        } else {
          // 1. Heal or reload behind cover when low!
          if (b.reloadTimer > 0) {
            b.reloadTimer -= dt;
            b.crouching = true;
            b.lean = 0;
            if (b.reloadTimer <= 0) {
              b.ammo = b.maxAmmo;
              b.state = 'peek_attack';
              b.stateTimer = 1.6;
              b.burstLeft = 3;
            }
          } else if (b.healTimer > 0) {
            b.healTimer -= dt;
            b.crouching = true;
            b.lean = 0;
            if (b.healTimer <= 0) {
              b.hp = Math.min(b.maxHp, b.hp + 40);
              b.medkits -= 1;
              b.state = 'peek_attack';
              b.stateTimer = 1.5;
            }
          } else {
            b.stateTimer -= dt;

            if (b.state === 'advance') {
              b.crouching = false;
              b.lean = 0;
              if (pDist < 72 || !losBlocked) {
                const cov = findSmartCover(b.x, b.z, bestTarget ? bestTarget.x : ride.x, bestTarget ? bestTarget.z : ride.z);
                if (cov) {
                  b.coverX = cov.x; b.coverZ = cov.z;
                  b.peekX = cov.peekX; b.peekZ = cov.peekZ;
                  b.hasCover = true;
                  b.state = 'seek_cover';
                  b.stateTimer = 3.0;
                }
              } else {
                moveToward(b, bestTarget ? bestTarget.x : ride.x, bestTarget ? bestTarget.z : ride.z, 4.1);
              }
            } else if (b.state === 'seek_cover') {
              b.crouching = false;
              b.lean = 0;
              const dCov = moveToward(b, b.coverX, b.coverZ, 5.2);
              if (dCov < 1.15 || b.stateTimer <= 0) {
                b.state = 'hiding';
                b.crouching = true;
                b.stateTimer = 1.1 + Math.random() * 0.9;
                if (b.hp < 55 && b.medkits > 0) b.healTimer = 2.0;
                else if (b.ammo <= 0) b.reloadTimer = 1.55;
              }
            } else if (b.state === 'hiding') {
              b.crouching = true;
              b.lean = 0;
              if (bestTarget) faceToward(bestTarget.x, bestTarget.z);
              // Toss a real frag grenade over cover if enemy hides within throw range!
              if (bestTarget && (bestTarget.kind === 'man' || (isEnemy && bestTarget.kind === 'player')) && b.grenades > 0 && b.grenadeCd <= 0 && pDist > 10 && pDist < 32 && losBlocked) {
                b.grenades -= 1;
                b.grenadeCd = 14 + Math.random() * 6;
                const thrown: ThrowableObj = {
                  kind: 'frag',
                  fromBot: true,
                  botId: arenaNet.on ? b.id : undefined,
                  pos: new THREE.Vector3(b.x, 1.5, b.z),
                  vel: new THREE.Vector3(dirToTargetX * (pDist * 0.62), 6.2, dirToTargetZ * (pDist * 0.62)),
                  fuse: 2.0
                };
                throwablesRef.current.push(thrown);
                sayArena({ type: 'nade', kind: 'frag', p: thrown.pos.toArray(), v: thrown.vel.toArray(), bot: b.team });
              }
              if (b.stateTimer <= 0) {
                if (b.peekCount >= 2 || pDist > 75) {
                  b.peekCount = 0;
                  b.state = 'flank';
                  b.stateTimer = 2.8;
                  const side = Math.random() > 0.5 ? 1 : -1;
                  const tx = bestTarget ? bestTarget.x : ride.x;
                  const tz = bestTarget ? bestTarget.z : ride.z;
                  const flankX = b.x + (-dirToTargetZ) * side * 14 + dirToTargetX * 5;
                  const flankZ = b.z + dirToTargetX * side * 14 + dirToTargetZ * 5;
                  const cov = findSmartCover(flankX, flankZ, tx, tz);
                  if (cov) {
                    b.coverX = cov.x; b.coverZ = cov.z;
                    b.peekX = cov.peekX; b.peekZ = cov.peekZ;
                    b.hasCover = true;
                  }
                } else {
                  b.state = 'peek_attack';
                  b.stateTimer = 1.5 + Math.random() * 0.7;
                  b.burstLeft = b.weaponIdx === 3 ? 2 : 4;
                  b.shootCd = 0.22;
                  b.peekCount += 1;
                }
              }
            } else if (b.state === 'peek_attack') {
              b.crouching = false;
              b.lean = b.id % 2 === 0 ? 1 : -1;
              const strafePhase = Math.sin(now * 3.8 + b.id * 1.9) > 0 ? 1 : -1;
              const strafeX = b.x + (-dirToTargetZ) * strafePhase * 2.2 * dt;
              const strafeZ = b.z + dirToTargetX * strafePhase * 2.2 * dt;
              if (b.hasCover) moveToward(b, b.peekX, b.peekZ, 3.6);
              else if ((battleMap.id !== 'bhaktapur' || !sampleTaumadhiFloor(strafeX, strafeZ, 0).blocked) && !buildingWallHits(streamer.activeHouses, strafeX, 0, strafeZ, 1.65, 0.45)) {
                b.x = strafeX;
                b.z = strafeZ;
              }
              if (bestTarget) faceToward(bestTarget.x, bestTarget.z);

              const idealRange = b.weaponIdx === 2 ? 22 : b.weaponIdx === 3 ? 115 : 88;
              if (b.ammo <= 0) {
                b.state = 'seek_cover';
                b.stateTimer = 2.0;
                b.reloadTimer = 1.55;
              } else if (bestTarget && !losBlocked && pDist < idealRange) {
                b.shootCd -= dt;
                if (b.shootCd <= 0 && b.burstLeft > 0) {
                  b.burstLeft -= 1;
                  b.ammo -= 1;
                  b.shootCd = b.weaponIdx === 3 ? 0.92 : b.weaponIdx === 2 ? 0.55 : 0.16 + Math.random() * 0.1;
                  const from = new THREE.Vector3(b.x, 1.48, b.z);
                  const spread = Math.min(0.95, 0.22 + pDist * 0.011);
                  const tracerCol = b.team === arenaState.team ? '#38bdf8' : '#ff9c5a';
                  const to = new THREE.Vector3(bestTarget.x + (Math.random() - 0.5) * spread, bestTarget.y - 0.12, bestTarget.z + (Math.random() - 0.5) * spread);
                  spawnTracer(from, to, tracerCol);
                  if (arenaNet.on) botShots.current.push([b.id, to.x, to.y, to.z]);
                  const baseAcc = b.weaponIdx === 3 ? 0.52 : b.weaponIdx === 2 ? 0.44 : 0.36;
                  const hitChance = Math.max(0.12, baseAcc - pDist * 0.003);
                  if (Math.random() < hitChance && !isLineBlocked(b.x, botEyeY, b.z, bestTarget.x, bestTarget.y, bestTarget.z)) {
                    if (arenaNet.on && bestTarget.kind !== 'bot') {
                      // This player too is told by the server, so every hit is counted the same way
                      const n = b.weaponIdx === 3 ? 18 : b.weaponIdx === 2 ? 12 : 6 + Math.floor(Math.random() * 5);
                      sayArena({ type: 'hit', to: bestTarget.man?.id ?? arenaNet.me, bot: b.id, n, zone: 'chest', w: ARENA_WEAPONS[b.weaponIdx].label, x: b.x, z: b.z });
                    } else if (bestTarget.kind === 'player') {
                      const baseDmg = b.weaponIdx === 3 ? 18 : b.weaponIdx === 2 ? 12 : 6 + Math.floor(Math.random() * 5);
                      const rawDmg = now < arenaState.armorActiveUntil ? Math.round(baseDmg * 0.5) : baseDmg;
                      const absorbed = arenaState.armor > 0 ? Math.min(arenaState.armor, Math.round(rawDmg * 0.5)) : 0;
                      arenaState.armor = Math.max(0, arenaState.armor - absorbed);
                      const finalDmg = rawDmg - absorbed;
                      b.damage += finalDmg;
                      arenaState.damageFlashAt = now;
                      const worldAngle = Math.atan2(-(b.x - ride.x), -(b.z - ride.z));
                      arenaState.damageAngleDeg = THREE.MathUtils.radToDeg(worldAngle - ride.yaw);
                      soundEngine.chime(210);
                      onPlayerHit(finalDmg, b.name);
                    } else if (bestTarget.bot) {
                      const foe = bestTarget.bot;
                      const isHs = b.weaponIdx === 3 && Math.random() < 0.32;
                      const dmg = (b.weaponIdx === 3 ? 28 : b.weaponIdx === 2 ? 22 : 15) * (isHs ? 1.8 : 1);
                      foe.hp -= dmg;
                      foe.flashHit = 0.14;
                      b.damage += Math.round(dmg);
                      if (foe.hp <= 0 && arenaNet.on) {
                        awardBotKill(foe, ARENA_WEAPONS[b.weaponIdx].label, isHs, now, `b${b.id}`);
                      } else if (foe.hp <= 0) {
                        foe.respawnTimer = (gameModeManager.matchMode === 'tdm' || gameModeManager.matchMode === 'arcade') ? 3.2 : 999;
                        foe.deaths += 1;
                        foe.hp = foe.maxHp;
                        b.kills += 1;
                        if (b.team === 'alpha') arenaState.alphaScore += 1;
                        else arenaState.bravoScore += 1;
                        pushKillFeed(`${b.name} ${isHs ? '⌖ HS' : '▸'} ${foe.name}`, b.team, isHs);
                        if ((gameModeManager.matchMode === 'tdm' || gameModeManager.matchMode === 'arcade') && (arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore) && !matchEndedRef.current) {
                          matchEndedRef.current = true;
                          arenaState.damageFlashAt = -10;
                          arenaState.flashBlindSec = 0;
                          onMatchEnd?.(b.team === arenaState.team ? 1 : 2);
                        }
                      }
                    }
                  }
                }
              }

              if (b.stateTimer <= 0 || b.burstLeft <= 0) {
                b.state = 'seek_cover';
                b.stateTimer = 1.45;
              }
            } else if (b.state === 'flank') {
              b.crouching = false;
              b.lean = 0;
              const dFlank = moveToward(b, b.coverX, b.coverZ, 5.1);
              if (dFlank < 1.2 || b.stateTimer <= 0) {
                b.state = 'hiding';
                b.crouching = true;
                b.stateTimer = 0.9 + Math.random() * 0.7;
              }
            }
          }
        }
      }

      // One turn per frame, after every decision is made, and legs that follow what the body really did
      b.heading += wrapAngle(b.face - b.heading) * (1 - Math.exp(-11 * dt));
      if (dt > 0) {
        const settle = 1 - Math.exp(-12 * dt);
        b.vx += ((b.x - wasX) / dt - b.vx) * settle;
        b.vz += ((b.z - wasZ) / dt - b.vz) * settle;
      }

      if (g) {
        g.position.set(b.x, 0, b.z);
        g.rotation.y = b.heading;
        if (b.respawnTimer <= 0) noteShadowMover(b.x, b.z);
      }
    });

    // The others see the bots through these, ten times a second
    if (arenaNet.on && arenaNet.runner && now - botsSentAt.current > 0.1) {
      botsSentAt.current = now;
      const on = botsRef.current.filter((b) => !b.benched);
      sayArena({
        type: 'bots', s: botShots.current,
        b: on.map((b) => [b.id, b.x, b.z, b.heading, b.hp, (b.crouching ? 1 : 0) | (b.respawnTimer > 0 ? 2 : 0) | (b.state === 'peek_attack' ? 4 : 0) | (b.healTimer > 0 ? 8 : 0) | (b.reloadTimer > 0 ? 16 : 0) | (b.blindTimer > 0 ? 32 : 0), b.lean, b.team === 'bravo' ? 1 : 0].map((v) => Math.round(v * 100) / 100))
      });
      botShots.current = [];
    }

    arenaState.radarBlips = radar;
    if (Math.random() < 0.05) syncScoreboard();
  });

  return (
    <group name={`battle-arena-${battleMap.id}`}>
      <ArenaViewmodel />
      <pointLight ref={flashRef} color="#ffd166" distance={20} decay={2} intensity={0} />

      {/* Full 1 km Radius Instanced Biome Map World + Taumadhi Square Hero Map (or Streamed Pochinki Town) */}
      <BattleMapWorld map={battleMap} streamer={streamer} />
      {battleMap.id === 'bhaktapur' ? (
        <TaumadhiSquareScene mode="arena" team={team} />
      ) : (
        <primitive object={streamer.root} />
      )}

      {/* Tactical Supply Crates dropped by fallen bots */}
      {dropsRef.current.map((d) => {
        const w = ARENA_WEAPONS[d.weaponIdx];
        return (
          <group key={`drop-${d.id}`} position={[d.x, 0.2, d.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.175, 0]}>
              <planeGeometry args={[1.3, 1.0]} />
              <meshBasicMaterial map={contactTex} transparent depthWrite={false} />
            </mesh>
            <mesh material={uvSurface('crate', '#8b9468')} castShadow receiveShadow>
              <boxGeometry args={[0.84, 0.4, 0.54]} />
            </mesh>
            <mesh position={[0, 0.14, 0]}>
              <boxGeometry args={[0.88, 0.08, 0.58]} />
              <meshStandardMaterial color="#2f3528" roughness={0.62} metalness={0.45} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.16, 0]}>
              <ringGeometry args={[0.56, 0.64, 24]} />
              <meshBasicMaterial color={w.color === '#fde047' ? '#38bdf8' : w.color} transparent opacity={0.72} depthWrite={false} />
            </mesh>
          </group>
        );
      })}

      {/* Tactical AI Soldiers (real `/assets/soldier.glb` rigged bots with cover-seeking crouch/lean/heal/reload!) */}
      {botsRef.current.map((b, i) => {
        const isAlly = arenaState.team !== 'solo' && b.team === arenaState.team;
        const statusTag = b.healTimer > 0 ? 'HEAL' : b.reloadTimer > 0 ? 'RLD' : b.state === 'peek_attack' ? 'PEEK' : b.state === 'hiding' ? 'COVER' : '';
        return (
          <group key={b.id} ref={(el) => { botGroups.current[i] = el; }} position={[b.x, 0, b.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
              <planeGeometry args={[1.2, 1.2]} />
              <meshBasicMaterial map={contactTex} transparent depthWrite={false} />
            </mesh>
            <Suspense fallback={null}>
              <ArenaBotSoldier
                team={b.team}
                isAlly={isAlly}
                hpRatio={b.hp / b.maxHp}
                hitFlash={b.flashHit > 0}
                crouching={b.crouching}
                live={() => ({
                  speed: Math.hypot(b.vx, b.vz),
                  drift: wrapAngle(Math.atan2(b.vx, b.vz) - b.heading),
                  pitch: 0,
                  aiming: b.state === 'peek_attack' || Math.hypot(b.vx, b.vz) < 0.4,
                  crouching: b.crouching,
                  lean: b.lean,
                  reloading: b.reloadTimer > 0 || b.healTimer > 0,
                  stunned: b.blindTimer > 0
                })}
                statusTag={statusTag}
              />
            </Suspense>
          </group>
        );
      })}

      {/* The real players of a shared match */}
      {people().map((rp) => {
        const ally = rp.team === arenaNet.team, team = rp.team ?? 'alpha';
        return (
          <group key={rp.id} ref={(el) => { if (el) manGroups.set(rp.id, el); else manGroups.delete(rp.id); }} visible={false}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
              <planeGeometry args={[1.2, 1.2]} />
              <meshBasicMaterial map={contactTex} transparent depthWrite={false} />
            </mesh>
            <Suspense fallback={null}>
              <ArenaBotSoldier
                team={team}
                isAlly={ally}
                hpRatio={(rp.arena?.[3] ?? 100) / 100}
                hitFlash={(bodies.get(rp.id)?.flash ?? 0) > performance.now() / 1000}
                crouching={tallness(rp) < 1}
                live={() => {
                  const b = bodies.get(rp.id), pose = rp.arena?.[1] ?? 0, speed = b ? Math.hypot(b.vx, b.vz) : 0;
                  return { speed, drift: b ? wrapAngle(Math.atan2(b.vx, b.vz) - b.spot.yaw - Math.PI) : 0, pitch: rp.arena?.[0] ?? 0, aiming: !!(pose & 4) || speed < 0.4, crouching: !!(pose & 3), lean: 0, reloading: !!(pose & 8), stunned: false };
                }}
                statusTag=""
              />
            </Suspense>
            {/* Enemies are not labelled: finding them is the game */}
            {ally && <Html position={[0, 2.35, 0]} center distanceFactor={14}><div className="remote-tag ally"><b>{rp.name}</b></div></Html>}
          </group>
        );
      })}

      {/* Pooled Thrown Grenades / Flashbangs */}
      {Array.from({ length: MAX_THROWN }, (_, i) => (
        <mesh key={`th-${i}`} ref={(el) => { thrownMeshes.current[i] = el; }} visible={false} castShadow>
          <sphereGeometry args={[0.14, 10, 8]} />
          <meshStandardMaterial color="#3f5a38" metalness={0.45} roughness={0.4} />
        </mesh>
      ))}

      {/* Pooled Additive Bullet Impact Debris Sprites */}
      <Suspense fallback={null}>
        <ImpactDebrisSprites poolRef={impactSpritesRef} />
      </Suspense>

      {/* Persistent Bullet-Hole Decals */}
      {Array.from({ length: 36 }, (_, i) => (
        <mesh key={`bh-${i}`} ref={(el) => { holeMeshes.current[i] = el; }} visible={false}>
          <sphereGeometry args={[0.042, 6, 6]} />
          <meshBasicMaterial color="#18181b" />
        </mesh>
      ))}

      {/* 3D Tactical Death Boxes */}
      {arenaState.deathBoxes.filter((db) => db.items.length > 0).map((db) => (
        <group key={`db-${db.id}`} position={[db.x, 0.22, db.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.19, 0]}>
            <planeGeometry args={[1.3, 1.0]} />
            <meshBasicMaterial map={contactTex} transparent depthWrite={false} />
          </mesh>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.88, 0.42, 0.56]} />
            <meshStandardMaterial color="#4e583b" roughness={0.76} metalness={0.22} />
          </mesh>
          <mesh position={[0, 0.16, 0]}>
            <boxGeometry args={[0.92, 0.08, 0.6]} />
            <meshStandardMaterial color="#2f3528" roughness={0.62} metalness={0.48} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.17, 0]}>
            <ringGeometry args={[0.58, 0.66, 24]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Battle Royale Cargo Plane Flyover */}
      <group ref={planeRef} visible={false} position={[-110, 28, -6]}>
        <mesh castShadow><boxGeometry args={[14, 2.8, 3.2]} /><meshStandardMaterial color="#4b5563" metalness={0.55} roughness={0.45} /></mesh>
        <mesh position={[0, 0.4, 0]}><boxGeometry args={[3.4, 0.45, 18]} /><meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} /></mesh>
        <mesh position={[-6.2, 2.2, 0]}><boxGeometry args={[2.2, 3.6, 0.45]} /><meshStandardMaterial color="#374151" /></mesh>
      </group>

      {/* CS:GO Bombsite A & B Markers + Live C4 Charge */}
      {gameModeManager.matchMode === 'arcade' && !shared && [[10, -10], [-10, -10]].map(([bx, bz], i) => (
        <mesh key={`site-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[bx, 0.028, bz]}>
          <ringGeometry args={[2.1, 2.5, 24]} />
          <meshBasicMaterial color="#ef4444" transparent opacity={0.35} depthWrite={false} />
        </mesh>
      ))}
      <mesh ref={bombMeshRef} visible={false} position={[10, 0.12, -10]}>
        <boxGeometry args={[0.38, 0.18, 0.28]} />
        <meshStandardMaterial color="#f59e0b" emissive="#ef4444" emissiveIntensity={0.85} />
      </mesh>

      {/* Shrinking Blue Zone Cylinder */}
      <mesh ref={zoneRingRef} visible={false} position={[0, 12, 0]}>
        <cylinderGeometry args={[1, 1, 26, 64, 1, true]} />
        <meshBasicMaterial color="#0ea5e9" transparent opacity={0.18} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      {/* Red Zone Artillery Warning Circle */}
      <mesh ref={redZoneRef} visible={false} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <circleGeometry args={[1, 32]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.28} depthWrite={false} />
      </mesh>

      {/* Pooled Shockwaves */}
      {Array.from({ length: 4 }, (_, i) => (
        <mesh key={`sw-${i}`} ref={(el) => { waveMeshes.current[i] = el; }} visible={false}>
          <sphereGeometry args={[1, 20, 16]} />
          <meshBasicMaterial color="#ff9e3d" transparent opacity={0.32} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}

      {/* Pooled Bullet Tracers */}
      {Array.from({ length: MAX_TRACERS }, (_, i) => (
        <mesh key={`tr-${i}`} ref={(el) => { tracerMeshes.current[i] = el; }} visible={false}>
          <cylinderGeometry args={[0.016, 0.016, 1, 5]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.8} depthWrite={false} />
        </mesh>
      ))}

      {/* Pooled Particles */}
      {Array.from({ length: MAX_PARTICLES }, (_, i) => (
        <mesh key={`pt-${i}`} ref={(el) => { particleMeshes.current[i] = el; }} visible={false}>
          <sphereGeometry args={[1, 6, 6]} />
          <meshBasicMaterial color="#a81313" transparent opacity={1} />
        </mesh>
      ))}
    </group>
  );
}
