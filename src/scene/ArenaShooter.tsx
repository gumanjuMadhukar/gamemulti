import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF, useTexture } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { radioEngine } from '../audio/radioEngine';
import { soundEngine } from '../audio/soundEngine';
import {
  findTacticalCoverSpot,
  GeneratedBattleMap,
  getBattleMap,
  MapObstacle,
  mapObstacleHits,
  rayHitsMapCover
} from '../data/battleMaps';
import { RemotePlayer } from '../net/multiplayer';
import { movementSpreadMultiplier, sprayOffsetFor, WALLBANG_MULTIPLIER } from '../utils/ballistics';
import { gameModeManager } from '../utils/gameModeManager';
import { playerMotion } from '../utils/physicsEvents';
import {
  announceKillStreak,
  ARENA_WEAPONS,
  arenaState,
  pushDamagePopup,
  pushKillFeed,
  resetArenaMatch,
  resetArenaWeapons,
  TeamId
} from '../utils/arenaState';
import { ride } from '../utils/rideState';
import { ArenaViewmodel } from './ArenaViewmodel';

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
  moving: boolean;
}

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
  const defs: { name: string; team: 'alpha' | 'bravo'; angle: number; dist: number; weaponIdx: number }[] = [
    { name: 'Bravo-01', team: 'bravo', angle: -2.4, dist: 38, weaponIdx: 1 },
    { name: 'Bravo-02', team: 'bravo', angle: -1.7, dist: 44, weaponIdx: 2 },
    { name: 'Bravo-03', team: 'bravo', angle: -1.0, dist: 50, weaponIdx: 3 },
    { name: 'Bravo-04', team: 'bravo', angle: -0.5, dist: 34, weaponIdx: 1 },
    { name: 'Bravo-05', team: 'bravo', angle: -2.0, dist: 72, weaponIdx: 1 },
    { name: 'Bravo-06', team: 'bravo', angle: -1.3, dist: 84, weaponIdx: 3 },
    { name: 'Alpha-02', team: 'alpha', angle: 2.3, dist: 16, weaponIdx: 1 },
    { name: 'Alpha-03', team: 'alpha', angle: 0.7, dist: 18, weaponIdx: 2 }
  ];

  return defs.map((d, i) => {
    const rawX = px + Math.cos(d.angle) * d.dist;
    const rawZ = pz + Math.sin(d.angle) * d.dist;
    const cover = findTacticalCoverSpot(map, rawX, rawZ, px, pz);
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
      moving: false
    };
  });
}

/** Real rigged tactical 3D soldier bot cloned from `/assets/soldier.glb` with rifle, crouch & lean posture! */
function ArenaBotSoldier({
  team,
  isAlly,
  hpRatio,
  hitFlash,
  blind,
  crouching,
  lean,
  moving,
  statusTag
}: {
  team: 'alpha' | 'bravo';
  isAlly: boolean;
  hpRatio: number;
  hitFlash: boolean;
  blind: boolean;
  crouching: boolean;
  lean: number;
  moving: boolean;
  statusTag: '' | 'HEAL' | 'RLD' | 'COVER' | 'PEEK';
}) {
  const { scene, animations } = useGLTF('/assets/soldier.glb');
  const postureRef = useRef<THREE.Group>(null);
  const rig = useMemo(() => {
    const model = cloneSkinned(scene);
    const baseDye = team === 'alpha' ? '#5e2c2a' : '#2c3e54';
    const dye = new THREE.Color(baseDye);
    let rightHand: THREE.Bone | null = null;
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone && /RightHand$/i.test(o.name)) rightHand = o as THREE.Bone;
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      if (/visor/i.test(mesh.name)) {
        mat.color.set('#0c1014');
        mat.roughness = 0.14;
        mat.metalness = 0.72;
      } else {
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.dye = { value: dye };
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 dye;')
            .replace('#include <map_fragment>', `#include <map_fragment>
              float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
              diffuseColor.rgb = mix(vec3(.03), dye, smoothstep(.04, .45, lum)) * mix(.65, 1.25, smoothstep(.1, .75, lum));`);
        };
        mat.roughness = 0.76;
        mat.metalness = 0.14;
      }
      mesh.material = mat;
    });

    let attachedGun: THREE.Group | null = null;
    if (rightHand) {
      attachedGun = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.07, 0.48),
        new THREE.MeshStandardMaterial({ color: '#24282c', metalness: 0.7, roughness: 0.35 })
      );
      body.position.set(0, 0.12, -0.02);
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.014, 0.28, 8),
        new THREE.MeshStandardMaterial({ color: '#181b1e', metalness: 0.85, roughness: 0.26 })
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.13, -0.36);
      const mag = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.12, 0.052),
        new THREE.MeshStandardMaterial({ color: '#1c2024', roughness: 0.6 })
      );
      mag.position.set(0, 0.04, -0.08);
      mag.rotation.x = 0.2;
      attachedGun.add(body, barrel, mag);
      attachedGun.rotation.set(-Math.PI / 2, 0, 0);
      (rightHand as THREE.Bone).add(attachedGun);
    }

    const mixer = new THREE.AnimationMixer(model);
    const walkClip = animations.find((c) => c.name === 'Walk') || animations[0];
    const act = mixer.clipAction(walkClip);
    act.play();
    act.timeScale = 1.1;
    return { model, mixer, act, rightHand, attachedGun };
  }, [scene, animations, team]);

  useEffect(() => () => {
    rig.mixer.stopAllAction();
    if (rig.attachedGun && rig.rightHand) (rig.rightHand as THREE.Bone).remove(rig.attachedGun);
  }, [rig]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    rig.act.timeScale = blind ? 0 : moving ? 1.18 : 0.12;
    rig.mixer.update(dt);
    if (postureRef.current) {
      const targetScaleY = crouching ? 0.66 : 1.0;
      const targetY = crouching ? -0.14 : 0;
      const targetRoll = lean * 0.22;
      postureRef.current.scale.y = THREE.MathUtils.lerp(postureRef.current.scale.y, targetScaleY, dt * 10);
      postureRef.current.position.y = THREE.MathUtils.lerp(postureRef.current.position.y, targetY, dt * 10);
      postureRef.current.rotation.z = THREE.MathUtils.lerp(postureRef.current.rotation.z, targetRoll, dt * 10);
    }
  });

  const barY = crouching ? 1.48 : 2.08;
  const tagColor = statusTag === 'HEAL' ? '#22c55e' : statusTag === 'RLD' ? '#f59e0b' : statusTag === 'PEEK' ? '#ef4444' : '#38bdf8';

  return (
    <group>
      <group ref={postureRef}>
        <group rotation={[0, Math.PI, 0]}>
          <primitive object={rig.model} />
        </group>
      </group>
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

/** Procedural PBR biome textures for the 2.2 km battleground */
function makeBiomeTextures(groundTint: string) {
  const earth = document.createElement('canvas');
  earth.width = earth.height = 256;
  const ex = earth.getContext('2d')!;
  ex.fillStyle = groundTint;
  ex.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const dark = Math.random() > 0.5;
    ex.fillStyle = dark ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.09)';
    ex.fillRect(x, y, 1 + Math.random() * 2.8, 1 + Math.random() * 2.8);
  }
  const earthTex = new THREE.CanvasTexture(earth);
  earthTex.wrapS = earthTex.wrapT = THREE.RepeatWrapping;
  earthTex.repeat.set(95, 95);
  earthTex.colorSpace = THREE.SRGBColorSpace;

  const steel = document.createElement('canvas');
  steel.width = steel.height = 128;
  const sx = steel.getContext('2d')!;
  sx.fillStyle = '#d4d4d8';
  sx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 12) {
    sx.fillStyle = 'rgba(30,26,22,0.14)';
    sx.fillRect(x, 0, 4, 128);
  }
  const steelTex = new THREE.CanvasTexture(steel);
  steelTex.wrapS = steelTex.wrapT = THREE.RepeatWrapping;
  steelTex.colorSpace = THREE.SRGBColorSpace;

  const wood = document.createElement('canvas');
  wood.width = wood.height = 128;
  const wx = wood.getContext('2d')!;
  wx.fillStyle = '#8b6844';
  wx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 3) {
    wx.fillStyle = `rgba(38,22,12,${0.08 + Math.random() * 0.14})`;
    wx.fillRect(0, y, 128, 1.5);
  }
  wx.strokeStyle = 'rgba(30,16,8,0.45)';
  wx.lineWidth = 6;
  wx.strokeRect(3, 3, 122, 122);
  const woodTex = new THREE.CanvasTexture(wood);
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.colorSpace = THREE.SRGBColorSpace;

  const ao = document.createElement('canvas');
  ao.width = ao.height = 64;
  const ax = ao.getContext('2d')!;
  const ag = ax.createRadialGradient(32, 32, 4, 32, 32, 30);
  ag.addColorStop(0, 'rgba(10,10,10,0.48)');
  ag.addColorStop(1, 'rgba(10,10,10,0)');
  ax.fillStyle = ag;
  ax.fillRect(0, 0, 64, 64);
  const aoTex = new THREE.CanvasTexture(ao);

  return { earthTex, steelTex, woodTex, aoTex };
}

/** Textured photographic ground overlay for asphalt / paving biome themes */
function PhotoBiomeGround({ kind, color }: { kind: 'asphalt' | 'paving'; color: string }) {
  const paths = kind === 'asphalt'
    ? ['/assets/asphalt_diff.jpg', '/assets/asphalt_norm.jpg']
    : ['/assets/paving_diff.jpg', '/assets/paving_norm.jpg'];
  const [diff, norm] = useTexture(paths);
  useMemo(() => {
    for (const t of [diff, norm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(160, 160);
      t.anisotropy = 8;
    }
    diff.colorSpace = THREE.SRGBColorSpace;
  }, [diff, norm]);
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

/** Ultra-fast InstancedMesh renderer for the entire 1 km radius (~355 obstacles + 120–360 foliage in ~15 draw calls!) */
function BattleMapWorld({
  map,
  tex
}: {
  map: GeneratedBattleMap;
  tex: { earthTex: THREE.CanvasTexture; steelTex: THREE.CanvasTexture; woodTex: THREE.CanvasTexture; aoTex: THREE.CanvasTexture };
}) {
  const { theme, obstacles, foliage } = map;

  const grouped = useMemo(() => {
    const out: Record<MapObstacle['kind'], MapObstacle[]> = {
      warehouse: [], container: [], building: [], barrier: [], crate: [],
      sandbag: [], rock: [], tower: [], silo: [], hut: []
    };
    for (const o of obstacles) out[o.kind].push(o);
    return out;
  }, [obstacles]);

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

    // Foliage instancing (biome-specific pine, palm, bush, cactus!)
    if (trunkRef.current && canopyRef.current && foliage.length) {
      foliage.forEach((f, i) => {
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
  }, [grouped, foliage, theme.id]);

  const roofCount = grouped.hut.length + grouped.building.length;

  return (
    <group name={`battleground-${map.id}`}>
      {/* 2.2 km Solid Ground Collider + Biome Base Floor */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[1100, 0.25, 1100]} position={[0, -0.25, 0]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[2200, 2200]} />
          <meshStandardMaterial
            map={tex.earthTex}
            color={theme.groundColor}
            roughness={theme.id === 'patan' ? 0.82 : 0.96}
          />
        </mesh>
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

      {/* Unique Centerpiece Landmark Accent per Biome (instant visual identity at spawn!) */}
      {theme.id === 'kathmandu' && (
        <group position={[6, 0, -8]}>
          {/* Erangel Hangar Roof & Warm Sodium Lights */}
          <mesh position={[0, 6.55, 0]} castShadow>
            <boxGeometry args={[16.2, 0.35, 14.5]} />
            <meshStandardMaterial color="#3c433a" map={tex.steelTex} roughness={0.78} metalness={0.38} />
          </mesh>
          <pointLight position={[0, 5.2, 0]} color="#ffefd6" intensity={30} distance={26} decay={2} />
        </group>
      )}
      {theme.id === 'mustang' && (
        <group position={[-8, 0, -15]}>
          {/* Miramar Industrial Fuel Pipe Bridge */}
          <mesh position={[0, 6.8, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.45, 0.45, 10, 12]} />
            <meshStandardMaterial color="#734530" metalness={0.55} roughness={0.65} />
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
        <instancedMesh ref={(el) => { refMap.current.warehouse = el; }} args={[undefined, undefined, grouped.warehouse.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial map={tex.steelTex} roughness={0.78} metalness={0.3} />
        </instancedMesh>
      )}
      {grouped.container.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.container = el; }} args={[undefined, undefined, grouped.container.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial map={tex.steelTex} roughness={0.72} metalness={0.35} />
        </instancedMesh>
      )}
      {grouped.building.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.building = el; }} args={[undefined, undefined, grouped.building.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.9} metalness={0.05} />
        </instancedMesh>
      )}
      {grouped.barrier.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.barrier = el; }} args={[undefined, undefined, grouped.barrier.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.92} />
        </instancedMesh>
      )}
      {grouped.crate.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.crate = el; }} args={[undefined, undefined, grouped.crate.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial map={tex.woodTex} roughness={0.88} />
        </instancedMesh>
      )}
      {grouped.sandbag.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.sandbag = el; }} args={[undefined, undefined, grouped.sandbag.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.95} />
        </instancedMesh>
      )}
      {grouped.rock.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.rock = el; }} args={[undefined, undefined, grouped.rock.length]} castShadow receiveShadow>
          <dodecahedronGeometry args={[0.68, 0]} />
          <meshStandardMaterial roughness={0.94} flatShading />
        </instancedMesh>
      )}
      {grouped.tower.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.tower = el; }} args={[undefined, undefined, grouped.tower.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial map={tex.steelTex} roughness={0.75} metalness={0.35} />
        </instancedMesh>
      )}
      {grouped.silo.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.silo = el; }} args={[undefined, undefined, grouped.silo.length]} castShadow receiveShadow>
          <cylinderGeometry args={[0.88, 0.92, 1, 14]} />
          <meshStandardMaterial map={tex.steelTex} roughness={0.62} metalness={0.48} />
        </instancedMesh>
      )}
      {grouped.hut.length > 0 && (
        <instancedMesh ref={(el) => { refMap.current.hut = el; }} args={[undefined, undefined, grouped.hut.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial map={tex.woodTex} roughness={0.9} />
        </instancedMesh>
      )}
      {roofCount > 0 && (
        <instancedMesh ref={roofRef} args={[undefined, undefined, roofCount]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.86} />
        </instancedMesh>
      )}

      {/* Instanced Biome Foliage (Pine / Palm / Bush / Cactus) */}
      {foliage.length > 0 && (
        <>
          <instancedMesh ref={trunkRef} args={[undefined, undefined, foliage.length]} castShadow>
            <cylinderGeometry args={[0.45, 0.65, 1, 6]} />
            <meshStandardMaterial color={theme.foliageKind === 'cactus' ? theme.foliageColor : '#59422e'} roughness={0.95} />
          </instancedMesh>
          <instancedMesh ref={canopyRef} args={[undefined, undefined, foliage.length]} castShadow>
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

export function ArenaShooter({
  mapId,
  team,
  remotePlayers,
  onKill,
  onPlayerHit,
  onHeal,
  onPickup,
  onRemoteHit,
  onMatchEnd
}: {
  mapId: string;
  team: TeamId;
  remotePlayers: Map<string, RemotePlayer>;
  onKill: (rewardNpr: number, rewardXp: number, weapon: string) => void;
  onPlayerHit: (dmg: number, attacker: string) => void;
  onHeal?: (amount: number, label: string) => void;
  onPickup?: (label: string) => void;
  onRemoteHit?: (targetId: string, kind: 'punch' | 'kick') => void;
  onMatchEnd?: (placement: number) => void;
}) {
  const { camera } = useThree();
  const battleMap = useMemo(() => getBattleMap(mapId), [mapId]);
  const tex = useMemo(() => makeBiomeTextures(battleMap.theme.groundColor), [battleMap.theme.groundColor]);
  useEffect(() => () => {
    tex.earthTex.dispose();
    tex.steelTex.dispose();
    tex.woodTex.dispose();
    tex.aoTex.dispose();
  }, [tex]);

  const botsRef = useRef<ArenaBot[]>([]);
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

  const syncScoreboard = () => {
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

  const awardBotKill = (bot: ArenaBot, weaponLabel: string, isHead: boolean, now: number) => {
    dropsRef.current.push({ id: ++seq.current, x: bot.x, z: bot.z, weaponIdx: Math.min(3, bot.weaponIdx), born: now });
    if (dropsRef.current.length > 10) dropsRef.current.shift();
    const wIdx = Math.min(3, bot.weaponIdx);
    const wDef = ARENA_WEAPONS[wIdx];
    arenaState.deathBoxes.push({
      id: ++seq.current,
      ownerName: bot.name,
      x: bot.x,
      z: bot.z,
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

    bot.respawnTimer = gameModeManager.matchMode === 'arcade' ? 3.8 : 999;
    if (gameModeManager.matchMode !== 'arcade') {
      gameModeManager.aliveCount = Math.max(1, gameModeManager.aliveCount - 1);
      if (gameModeManager.aliveCount <= 1 && !matchEndedRef.current) {
        matchEndedRef.current = true;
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
    arenaState.streak += 1;
    const isFirst = !arenaState.firstBloodDone;
    if (isFirst) arenaState.firstBloodDone = true;
    announceKillStreak(arenaState.streak, isFirst);
    if (arenaState.team === 'alpha') arenaState.alphaScore += 1;
    if (arenaState.team === 'bravo') arenaState.bravoScore += 1;
    if (gameModeManager.matchMode === 'arcade' && (arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore) && !matchEndedRef.current) {
      matchEndedRef.current = true;
      const win = (arenaState.team === 'alpha' && arenaState.alphaScore >= arenaState.targetScore) || (arenaState.team === 'bravo' && arenaState.bravoScore >= arenaState.targetScore);
      onMatchEnd?.(win ? 1 : 2);
    }
    pushKillFeed(`You ${isHead ? '⌖ HS' : '▸'} ${bot.name} (${weaponLabel})`, arenaState.team, isHead);
    const bonus = (isHead ? 45 : 0) + (isFirst ? 100 : 0);
    onKill(95 + bonus, isHead ? 75 : 45, isHead ? `${weaponLabel} HEADSHOT` : weaponLabel);
    syncScoreboard();
  };

  const damageBot = (bot: ArenaBot, rawDmg: number, weaponLabel: string, isHead: boolean, now: number) => {
    const absorbed = bot.armor > 0 && !isHead ? Math.min(bot.armor, Math.round(rawDmg * 0.35)) : 0;
    bot.armor = Math.max(0, bot.armor - absorbed);
    const dmg = Math.max(4, rawDmg - absorbed);
    bot.hp -= dmg;
    bot.flashHit = 0.16;
    arenaState.damageDealt += dmg;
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
      awardBotKill(bot, weaponLabel, isHead, now);
      return true;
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
    throwablesRef.current.push({
      kind,
      pos: camera.position.clone().addScaledVector(dir, 0.8),
      vel: dir.multiplyScalar(15.5).add(new THREE.Vector3(0, 4.2, 0)),
      fuse: kind === 'frag' ? 1.75 : 1.15
    });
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
    for (const bot of botsRef.current) {
      if (bot.respawnTimer > 0) continue;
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
    if (arenaState.respawnLeftSec > 0 || arenaState.buyMenuOpen || arenaState.lootOpen) return;
    if (arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore) return;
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
    const moveSpread = movementSpreadMultiplier(Math.abs(playerMotion.speed), arenaState.stance, arenaState.ads);
    arenaState.spreadBloom = Math.min(0.05, arenaState.spreadBloom + (w.id === 'shotgun' ? 0.025 : 0.007) * moveSpread);
    arenaState.aimPitch = Math.min(0.48, arenaState.aimPitch + kick.pitch * (arenaState.ads ? 0.45 : 1) * (arenaState.stance === 'prone' ? 0.5 : 1));
    radioEngine.gunshot(w.id);

    const origin = camera.position.clone();
    const baseDir = new THREE.Vector3();
    camera.getWorldDirection(baseDir);
    const muzzle = origin.clone().addScaledVector(baseDir, 0.9);
    const shotRange = Math.min(130, w.range * 1.45);

    let killedNow = false;
    let hitAny = false;
    let hitHead = false;

    for (let p = 0; p < w.pellets; p++) {
      const dir = baseDir.clone();
      const s = (w.spread + arenaState.spreadBloom) * moveSpread;
      dir.x += (Math.random() - 0.5) * s + kick.yaw * 0.4;
      dir.y += (Math.random() - 0.5) * s;
      dir.z += (Math.random() - 0.5) * s;
      dir.normalize();

      const coverHit = rayHitsMapCover(battleMap, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, shotRange);
      const wallbang = coverHit ? WALLBANG_MULTIPLIER[coverHit.surface] : 1.0;
      let bestT = coverHit && wallbang <= 0 ? coverHit.t : shotRange;
      let hitBot: ArenaBot | null = null;
      let hitRemote: RemotePlayer | null = null;
      let zone: 'head' | 'chest' | 'limb' = 'chest';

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

      for (const bot of botsRef.current) {
        if (bot.respawnTimer > 0) continue;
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

      if (hitRemote) {
        hitAny = true;
        arenaState.shotsHit += 1;
        arenaState.damageDealt += dmg;
        if (zone === 'head') { hitHead = true; arenaState.headshots += 1; }
        spawnBurst(hitPos, dir, zone === 'head' ? 'head' : 'blood');
        pushDamagePopup(dmg, zone);
        pushKillFeed(`You ${zone === 'head' ? '⌖ HS' : '▸'} ${hitRemote.name} (${w.label})`, arenaState.team, zone === 'head');
        onRemoteHit?.(hitRemote.id, zone === 'head' ? 'kick' : 'punch');
        if (zone === 'head') onKill(45, 25, `${w.label} HEADSHOT`);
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

    if (hitAny) {
      arenaState.hitAt = now;
      if (hitHead) radioEngine.headshotDink();
      else soundEngine.chime(killedNow ? 1240 : 880);
    }
    if (killedNow) arenaState.killAt = now;
    force((n) => n + 1);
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
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'b') {
        arenaState.fireMode = arenaState.fireMode === 'auto' ? 'semi' : 'auto';
        soundEngine.click(1350, 0.06);
        return;
      }
      if (k === 'f2') {
        arenaState.buyMenuOpen = !arenaState.buyMenuOpen;
        if (arenaState.buyMenuOpen && document.pointerLockElement) document.exitPointerLock();
        return;
      }
      if (k === 'control' || k === 'c') {
        arenaState.stance = arenaState.stance === 'crouch' ? 'stand' : 'crouch';
        arenaState.crouching = arenaState.stance === 'crouch';
      }
      if (k === 'z') {
        arenaState.stance = arenaState.stance === 'prone' ? 'stand' : 'prone';
        arenaState.crouching = arenaState.stance !== 'stand';
      }
      if (k === 'q') arenaState.lean = -1;
      if (k === 'e') arenaState.lean = 1;
      if (k === 'alt') { e.preventDefault(); arenaState.freeLookActive = true; }
      if (k === 'escape') {
        arenaState.buyMenuOpen = false;
        arenaState.lootOpen = false;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        if (arenaState.nearDeathBox) arenaState.lootOpen = !arenaState.lootOpen;
        else arenaState.scoreboardOpen = true;
      }
      if (['1', '2', '3', '4', '5'].includes(e.key)) {
        arenaState.weaponIdx = Number(e.key) - 1;
        arenaState.reloading = false;
        soundEngine.click(1200, 0.05);
      }
      if (k === 'p') arenaState.fpv = !arenaState.fpv;
      if (k === 'v' || k === 'r') reloadRef.current();
      if (k === 't' && gameModeManager.matchMode === 'arcade') {
        const distA = Math.hypot(ride.x - 10, ride.z + 10);
        const distB = Math.hypot(ride.x + 10, ride.z + 10);
        if (!bombState.current.planted && (distA < 6 || distB < 6)) {
          bombState.current = { planted: true, site: distA < distB ? 'A' : 'B', x: distA < distB ? 10 : -10, z: -10, fuse: 25, beepCd: 1.0 };
          soundEngine.chime(980);
          arenaState.radioCallout = { text: `BOMB PLANTED AT SITE ${bombState.current.site}! (25s)`, ts: performance.now() / 1000 };
        }
      }
      if (k === 'g') throwRef.current('frag');
      if (k === 'x') throwRef.current('flash');
      if (k === 'h') medkitRef.current();
      if (k === 'j') meleeRef.current('punch');
      if (k === 'k') meleeRef.current('kick');
      if (k === 'f') {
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
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'control') { arenaState.stance = 'stand'; arenaState.crouching = false; }
      if (k === 'q' && arenaState.lean === -1) arenaState.lean = 0;
      if (k === 'e' && arenaState.lean === 1) arenaState.lean = 0;
      if (k === 'alt') arenaState.freeLookActive = false;
      if (e.key === 'Tab') arenaState.scoreboardOpen = false;
    };
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS' || arenaState.buyMenuOpen || arenaState.lootOpen) return;
      if (e.button === 0) { firing.current = true; fireShotRef.current(); }
      else if (e.button === 2) { arenaState.ads = true; }
    };
    const onUp = (e: MouseEvent) => {
      if (e.button === 0) { firing.current = false; arenaState.shotCount = 0; }
      if (e.button === 2) arenaState.ads = false;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
    };
  }, [onMatchEnd]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() / 1000;

    arenaState.matchLeftSec = Math.max(0, arenaState.matchLeftSec - dt);
    if (arenaState.flashBlindSec > 0) arenaState.flashBlindSec = Math.max(0, arenaState.flashBlindSec - dt);

    if (arenaState.respawnLeftSec > 0) {
      arenaState.respawnLeftSec = Math.max(0, arenaState.respawnLeftSec - dt);
      if (arenaState.respawnLeftSec === 0) {
        const [sx, sz] = battleMap.theme.spawnPoints[0];
        window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: sx, z: sz, yaw: 0 } }));
        resetArenaWeapons();
      }
    }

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

    // Update thrown Frag Grenades & Flashbangs (from both player AND bots!)
    const liveThrown: ThrowableObj[] = [];
    for (const th of throwablesRef.current) {
      th.fuse -= dt;
      th.vel.y -= 18 * dt;
      const nx = th.pos.x + th.vel.x * dt;
      const nz = th.pos.z + th.vel.z * dt;
      if (mapObstacleHits(battleMap, nx, th.pos.z, 0.25)) th.vel.x *= -0.45;
      else th.pos.x = nx;
      if (mapObstacleHits(battleMap, th.pos.x, nz, 0.25)) th.vel.z *= -0.45;
      else th.pos.z = nz;
      th.pos.y += th.vel.y * dt;
      if (th.pos.y < 0.16) {
        th.pos.y = 0.16;
        th.vel.y *= -0.42;
        th.vel.x *= 0.72;
        th.vel.z *= 0.72;
      }

      if (th.fuse <= 0) {
        if (th.kind === 'frag') {
          radioEngine.explosion();
          ride.shake = Math.min(1, ride.shake + 0.65);
          spawnBurst(th.pos, upVec, 'explosion');
          shockwavesRef.current.push({ pos: th.pos.clone(), born: now, life: 0.45, color: '#ff8c00' });
          if (th.fromBot) {
            const dp = Math.hypot(ride.x - th.pos.x, ride.z - th.pos.z);
            if (dp < 8.5 && arenaState.respawnLeftSec <= 0 && now >= arenaState.spawnProtectUntil) {
              const rawDmg = Math.round(52 * (1 - dp / 9));
              const absorbed = arenaState.armor > 0 ? Math.min(arenaState.armor, Math.round(rawDmg * 0.45)) : 0;
              arenaState.armor = Math.max(0, arenaState.armor - absorbed);
              arenaState.damageFlashAt = now;
              onPlayerHit(Math.max(5, rawDmg - absorbed), 'ENEMY FRAG');
            }
          } else {
            for (const bot of botsRef.current) {
              if (bot.respawnTimer > 0) continue;
              if (arenaState.team !== 'solo' && bot.team === arenaState.team) continue;
              const d = Math.hypot(bot.x - th.pos.x, bot.z - th.pos.z);
              if (d < 9.5) {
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
            if (Math.hypot(bot.x - th.pos.x, bot.z - th.pos.z) < 12) bot.blindTimer = 3.2;
          }
          if (Math.hypot(ride.x - th.pos.x, ride.z - th.pos.z) < 8) arenaState.flashBlindSec = 1.4;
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
        if (!mapObstacleHits(battleMap, nx, b.z, 0.5)) b.x = nx;
        if (!mapObstacleHits(battleMap, b.x, nz, 0.5)) b.z = nz;
        b.moving = true;
        b.heading = Math.atan2(dx, dz);
      } else {
        b.moving = false;
      }
      return dist;
    };

    botsRef.current.forEach((b, i) => {
      const g = botGroups.current[i];
      if (!arenaState.botsEnabled || b.respawnTimer > 0) {
        if (b.respawnTimer > 0) b.respawnTimer = Math.max(0, b.respawnTimer - dt);
        if (g) g.visible = false;
        return;
      }
      if (g) g.visible = true;
      b.flashHit = Math.max(0, b.flashHit - dt);
      b.blindTimer = Math.max(0, b.blindTimer - dt);
      b.grenadeCd = Math.max(0, b.grenadeCd - dt);
      b.moving = false;

      const isEnemy = arenaState.team === 'solo' || b.team !== arenaState.team;
      radar.push({ x: b.x, z: b.z, kind: isEnemy ? 'enemy' : 'ally' });

      if (b.blindTimer <= 0) {
        const pdx = ride.x - b.x;
        const pdz = ride.z - b.z;
        const pDist = Math.hypot(pdx, pdz);
        const dirToPlayerX = pdx / (pDist || 1);
        const dirToPlayerZ = pdz / (pDist || 1);
        const losBlocked = rayHitsMapCover(battleMap, b.x, 1.4, b.z, dirToPlayerX, 0, dirToPlayerZ, Math.max(0.5, pDist - 0.6));

        // Allies follow/hold cover near player instead of charging away
        if (!isEnemy) {
          const goalX = ride.x + (i % 2 === 0 ? -7 : 7);
          const goalZ = ride.z + 4;
          if (Math.hypot(goalX - b.x, goalZ - b.z) > 6) moveToward(b, goalX, goalZ, 4.1);
          b.crouching = pDist < 12;
          b.lean = 0;
          b.heading = Math.atan2(pdx, pdz);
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
                const cov = findTacticalCoverSpot(battleMap, b.x, b.z, ride.x, ride.z);
                if (cov) {
                  b.coverX = cov.x; b.coverZ = cov.z;
                  b.peekX = cov.peekX; b.peekZ = cov.peekZ;
                  b.hasCover = true;
                  b.state = 'seek_cover';
                  b.stateTimer = 3.2;
                }
              } else {
                moveToward(b, ride.x, ride.z, 3.8);
              }
            } else if (b.state === 'seek_cover') {
              b.crouching = false;
              b.lean = 0;
              const dCov = moveToward(b, b.coverX, b.coverZ, 5.1);
              if (dCov < 1.1 || b.stateTimer <= 0) {
                b.state = 'hiding';
                b.crouching = true;
                b.stateTimer = 1.3 + Math.random() * 1.1;
                if (b.hp < 55 && b.medkits > 0) b.healTimer = 2.2;
                else if (b.ammo <= 0) b.reloadTimer = 1.65;
              }
            } else if (b.state === 'hiding') {
              b.crouching = true;
              b.lean = 0;
              b.heading = Math.atan2(pdx, pdz);
              // Toss a real frag grenade if player is holding behind cover in throw range!
              if (b.grenades > 0 && b.grenadeCd <= 0 && pDist > 10 && pDist < 32 && losBlocked) {
                b.grenades -= 1;
                b.grenadeCd = 14 + Math.random() * 6;
                throwablesRef.current.push({
                  kind: 'frag',
                  fromBot: true,
                  pos: new THREE.Vector3(b.x, 1.5, b.z),
                  vel: new THREE.Vector3(dirToPlayerX * (pDist * 0.62), 6.2, dirToPlayerZ * (pDist * 0.62)),
                  fuse: 2.0
                });
              }
              if (b.stateTimer <= 0) {
                if (b.peekCount >= 2 || pDist > 75) {
                  b.peekCount = 0;
                  b.state = 'flank';
                  b.stateTimer = 3.0;
                  const side = Math.random() > 0.5 ? 1 : -1;
                  const flankX = b.x + (-dirToPlayerZ) * side * 14 + dirToPlayerX * 6;
                  const flankZ = b.z + dirToPlayerX * side * 14 + dirToPlayerZ * 6;
                  const cov = findTacticalCoverSpot(battleMap, flankX, flankZ, ride.x, ride.z);
                  if (cov) {
                    b.coverX = cov.x; b.coverZ = cov.z;
                    b.peekX = cov.peekX; b.peekZ = cov.peekZ;
                    b.hasCover = true;
                  }
                } else {
                  b.state = 'peek_attack';
                  b.stateTimer = 1.6 + Math.random() * 0.8;
                  b.burstLeft = 3;
                  b.shootCd = 0.25;
                  b.peekCount += 1;
                }
              }
            } else if (b.state === 'peek_attack') {
              b.crouching = false;
              b.lean = b.id % 2 === 0 ? 1 : -1;
              if (b.hasCover) moveToward(b, b.peekX, b.peekZ, 3.3);
              b.heading = Math.atan2(pdx, pdz);

              if (b.ammo <= 0) {
                b.state = 'seek_cover';
                b.stateTimer = 2.0;
                b.reloadTimer = 1.65;
              } else if (!losBlocked && pDist < 85 && arenaState.respawnLeftSec <= 0 && now >= arenaState.spawnProtectUntil) {
                b.shootCd -= dt;
                if (b.shootCd <= 0 && b.burstLeft > 0) {
                  b.burstLeft -= 1;
                  b.ammo -= 1;
                  b.shootCd = 0.22 + Math.random() * 0.14;
                  const from = new THREE.Vector3(b.x, 1.48, b.z);
                  spawnTracer(from, new THREE.Vector3(ride.x + (Math.random() - 0.5) * 0.9, 1.25, ride.z + (Math.random() - 0.5) * 0.9), '#ff9c5a');
                  const hitChance = Math.max(0.12, 0.38 - pDist * 0.004);
                  if (Math.random() < hitChance) {
                    const rawDmg = 6 + Math.floor(Math.random() * 6);
                    const absorbed = arenaState.armor > 0 ? Math.min(arenaState.armor, Math.round(rawDmg * 0.5)) : 0;
                    arenaState.armor = Math.max(0, arenaState.armor - absorbed);
                    const finalDmg = rawDmg - absorbed;
                    b.damage += finalDmg;
                    arenaState.damageFlashAt = now;
                    const worldAngle = Math.atan2(-(b.x - ride.x), -(b.z - ride.z));
                    arenaState.damageAngleDeg = THREE.MathUtils.radToDeg(worldAngle - ride.yaw);
                    soundEngine.chime(210);
                    onPlayerHit(finalDmg, b.name);
                  }
                }
              }

              if (b.stateTimer <= 0 || b.burstLeft <= 0) {
                b.state = 'seek_cover';
                b.stateTimer = 1.6;
              }
            } else if (b.state === 'flank') {
              b.crouching = false;
              b.lean = 0;
              const dFlank = moveToward(b, b.coverX, b.coverZ, 5.0);
              if (dFlank < 1.2 || b.stateTimer <= 0) {
                b.state = 'hiding';
                b.crouching = true;
                b.stateTimer = 1.0 + Math.random() * 0.8;
              }
            }
          }
        }
      }

      if (g) {
        g.position.set(b.x, 0, b.z);
        g.rotation.y = b.heading;
      }
    });

    arenaState.radarBlips = radar;
    if (Math.random() < 0.05) syncScoreboard();
  });

  return (
    <group name={`battle-arena-${battleMap.id}`}>
      <ArenaViewmodel />
      <pointLight ref={flashRef} color="#ffd166" distance={20} decay={2} intensity={0} />

      {/* Full 1 km Radius Instanced Biome Map World */}
      <BattleMapWorld map={battleMap} tex={tex} />

      {/* Tactical Supply Crates dropped by fallen bots */}
      {dropsRef.current.map((d) => {
        const w = ARENA_WEAPONS[d.weaponIdx];
        return (
          <group key={`drop-${d.id}`} position={[d.x, 0.2, d.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.175, 0]}>
              <planeGeometry args={[1.3, 1.0]} />
              <meshBasicMaterial map={tex.aoTex} transparent depthWrite={false} />
            </mesh>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.84, 0.4, 0.54]} />
              <meshStandardMaterial color="#4e583b" map={tex.steelTex} roughness={0.78} metalness={0.18} />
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
              <meshBasicMaterial map={tex.aoTex} transparent depthWrite={false} />
            </mesh>
            <Suspense fallback={null}>
              <ArenaBotSoldier
                team={b.team}
                isAlly={isAlly}
                hpRatio={b.hp / b.maxHp}
                hitFlash={b.flashHit > 0}
                blind={b.blindTimer > 0}
                crouching={b.crouching}
                lean={b.lean}
                moving={b.moving}
                statusTag={statusTag}
              />
            </Suspense>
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
            <meshBasicMaterial map={tex.aoTex} transparent depthWrite={false} />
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
      {gameModeManager.matchMode === 'arcade' && [[10, -10], [-10, -10]].map(([bx, bz], i) => (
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
