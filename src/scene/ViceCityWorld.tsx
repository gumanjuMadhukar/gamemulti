import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { LampSpot } from './LampPool';
import { radioEngine } from '../audio/radioEngine';
import { soundEngine } from '../audio/soundEngine';
import { VICE_MISSIONS, ViceMission } from '../data/missions';
import { BuildingFootprint, RoadSeg } from '../types';
import { hitsBuilding, segmentHitsCityCover } from '../utils/collision';
import { computeGpsRoute } from '../utils/gpsRouter';
import { ride } from '../utils/rideState';
import { addWantedHeat, clearViceMission, viceState } from '../utils/viceState';
import { playerAct } from '../utils/playerAct';
import { Arrest, ArrestPlan, planArrest } from './Arrest';

interface PoliceCar {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  hitCd: number;
}

interface SyndicateEnemy {
  id: number;
  x: number;
  z: number;
  hp: number;
  alive: boolean;
  shootCd: number;
}

const PALM_SPOTS: [number, number][] = [
  [-18, 12], [18, 12], [-22, -4], [22, -4], [-14, 24], [14, 24],
  [-30, 8], [30, 8], [-6, 30], [6, 30], [4, -20], [-28, -18]
];

const PROPERTIES: { id: string; name: string; x: number; z: number; cost: number; incomePer10s: number }[] = [
  { id: 'prop-club', name: 'Ocean View Club', x: -12, z: 16, cost: 400, incomePer10s: 35 },
  { id: 'prop-garage', name: 'Asan Tuner Garage', x: 20, z: 18, cost: 650, incomePer10s: 60 },
  { id: 'prop-penthouse', name: 'Durbar Penthouse', x: 16, z: -18, cost: 950, incomePer10s: 95 }
];

const NEON_ARCHES: { x: number; z: number; rot: number; text: string; color: string }[] = [
  { x: 0, z: 22, rot: 0, text: 'VICE KATHMANDU', color: '#ff2e97' },
  { x: 26, z: -2, rot: Math.PI / 2, text: 'NEON DRIVE', color: '#00f5d4' },
  { x: -20, z: 6, rot: -Math.PI / 2, text: 'DURBAR CLUB', color: '#facc15' }
];

function makeNeonSign(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const x = c.getContext('2d')!;
  x.fillStyle = '#0f0620';
  x.fillRect(0, 0, 512, 96);
  x.strokeStyle = color;
  x.lineWidth = 6;
  x.strokeRect(4, 4, 504, 88);
  x.fillStyle = color;
  x.font = 'bold 46px "Barlow Condensed", sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.shadowColor = color;
  x.shadowBlur = 16;
  x.fillText(text, 256, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function PalmTree({ x, z, idx }: { x: number; z: number; idx: number }) {
  const topRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!topRef.current) return;
    topRef.current.rotation.z = Math.sin(clock.elapsedTime * 1.1 + idx) * 0.05;
  });
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 3.2, 0]} rotation={[0.04, idx, 0.06]} castShadow>
        <cylinderGeometry args={[0.14, 0.24, 6.4, 7]} />
        <meshStandardMaterial color="#5c422c" roughness={0.92} />
      </mesh>
      <group ref={topRef} position={[0.18, 6.2, 0]}>
        {Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2;
          return (
            <mesh key={i} position={[Math.cos(a) * 1.1, 0.1, Math.sin(a) * 1.1]} rotation={[0.35, -a, 0.55]}>
              <boxGeometry args={[2.3, 0.08, 0.42]} />
              <meshStandardMaterial color={i % 2 === 0 ? '#1b7a5d' : '#125c46'} roughness={0.75} />
            </mesh>
          );
        })}
      </group>
      <LampSpot position={[0, 1.8, 0]} color={idx % 2 === 0 ? '#ff2e97' : '#00f5d4'} intensity={3.2} distance={10} />
    </group>
  );
}

function NeonArch({ x, z, rot, text, color }: { x: number; z: number; rot: number; text: string; color: string }) {
  const tex = useMemo(() => makeNeonSign(text, color), [text, color]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      {[-4.2, 4.2].map((px) => (
        <mesh key={px} position={[px, 3.6, 0]} castShadow>
          <cylinderGeometry args={[0.14, 0.18, 7.2, 10]} />
          <meshStandardMaterial color="#181224" metalness={0.7} roughness={0.3} emissive={color} emissiveIntensity={0.35} />
        </mesh>
      ))}
      <mesh position={[0, 6.9, 0]}>
        <boxGeometry args={[8.8, 1.45, 0.25]} />
        <meshStandardMaterial map={tex} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.9} />
      </mesh>
    </group>
  );
}

export function ViceCityWorld({
  roads,
  buildings = [],
  onMissionPassed,
  onMissionFailed,
  onPoliceHit,
  onBusted,
  onIncome,
  onSetTarget,
  onToast
}: {
  roads: RoadSeg[];
  buildings?: BuildingFootprint[];
  onMissionPassed: (m: ViceMission) => void;
  onMissionFailed: (m: ViceMission, reason: string) => void;
  onPoliceHit: (dmg: number, msg: string) => void;
  onBusted: (bail: number, msg: string) => void;
  onIncome?: (amount: number, msg: string) => void;
  onSetTarget: (x: number, z: number) => void;
  onToast: (msg: string) => void;
}) {
  const { camera } = useThree();
  const policeRef = useRef<PoliceCar[]>([]);
  const policeMeshes = useRef<(THREE.Group | null)[]>([]);
  const [arrest, setArrest] = useState<ArrestPlan | null>(null);
  const barRedRefs = useRef<(THREE.Mesh | null)[]>([]);
  const barBlueRefs = useRef<(THREE.Mesh | null)[]>([]);
  const enemiesRef = useRef<SyndicateEnemy[]>([]);
  const enemyMeshes = useRef<(THREE.Group | null)[]>([]);
  const lastMissionSeen = useRef<string | null>(null);
  const lastStageSeen = useRef(-1);
  const ownedPropsRef = useRef<Set<string>>(new Set());
  const incomeTimerRef = useRef(0);
  const arrowRefs = useRef<(THREE.Group | null)[]>([]);
  const beaconRingRef = useRef<THREE.Mesh>(null);
  const routeCheckRef = useRef(0);
  const [, force] = useState(0);

  // Purchasable Vice City Businesses [F] + passive Coin income every 10s
  useEffect(() => {
    const onBuyProp = (e: KeyboardEvent) => {
      const k = (e.key ?? '').toLowerCase();
      if (k !== 'f' && k !== 'e') return;
      for (const prop of PROPERTIES) {
        if (!ownedPropsRef.current.has(prop.id) && Math.hypot(ride.x - prop.x, ride.z - prop.z) < 4.5) {
          ownedPropsRef.current.add(prop.id);
          soundEngine.chime(960);
          onToast(`Acquired ${prop.name}! Generates +${prop.incomePer10s} Coins / 10s`);
          force((n) => n + 1);
          break;
        }
      }
    };
    window.addEventListener('keydown', onBuyProp);
    return () => window.removeEventListener('keydown', onBuyProp);
  }, [onToast]);

  useEffect(() => {
    viceState.active = true;
    radioEngine.setStation(viceState.radioStation === 'off' ? 'vice86' : viceState.radioStation);
    return () => {
      viceState.active = false;
      viceState.wantedStars = 0;
      viceState.heatSec = 0;
      viceState.policeCount = 0;
      viceState.bustedMeter = 0;
      viceState.bustedActive = false;
      viceState.wastedActive = false;
      viceState.blips = [];
      policeRef.current = [];
      enemiesRef.current = [];
    };
  }, []);

  // Shoot Syndicate gang enemies with Left-Click while in Vice City mode
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS' || e.button !== 0) return;
      if (viceState.missionBoardOpen) return;
      const alive = enemiesRef.current.filter((en) => en.alive);
      if (alive.length === 0) return;
      const origin = camera.position.clone();
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      radioEngine.gunshot('pistol');
      for (const en of alive) {
        const target = new THREE.Vector3(en.x, 1.2, en.z);
        const t = target.clone().sub(origin).dot(dir);
        if (
          t > 0 && t < 48 &&
          origin.clone().addScaledVector(dir, t).distanceTo(target) < 1.35 &&
          !segmentHitsCityCover(origin.x, origin.z, en.x, en.z, buildings)
        ) {
          en.hp -= 55;
          soundEngine.chime(920);
          if (en.hp <= 0) {
            en.alive = false;
            onToast('Syndicate guard eliminated!');
            force((n) => n + 1);
          }
          break;
        }
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [camera, onToast]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() / 1000;
    const t = clock.elapsedTime;

    // Auto-start a mission when riding into its start corona
    if (!viceState.activeMissionId && !viceState.bustedActive && !viceState.wastedActive) {
      for (const m of VICE_MISSIONS) {
        if (Math.hypot(ride.x - m.startX, ride.z - m.startZ) < 3.6 && !viceState.missionBoardOpen) {
          viceState.activeMissionId = m.id;
          viceState.stageIdx = 0;
          viceState.stageTotal = m.stages.length;
          viceState.timeLeftSec = m.timeLimitSec;
          viceState.timeLimitSec = m.timeLimitSec;
          viceState.banner = { kind: 'start', title: `${m.code}: ${m.title}`, subtitle: m.stages[0].label, ts: now };
          onToast(`Mission Started: ${m.title}`);
          force((n) => n + 1);
          break;
        }
      }
    }

    // Track active mission progression & timer
    const mission = viceState.activeMissionId ? VICE_MISSIONS.find((m) => m.id === viceState.activeMissionId) || null : null;
    if (mission && !viceState.bustedActive && !viceState.wastedActive) {
      const stage = mission.stages[viceState.stageIdx];
      viceState.stageTotal = mission.stages.length;
      if (mission.id !== lastMissionSeen.current || viceState.stageIdx !== lastStageSeen.current) {
        lastMissionSeen.current = mission.id;
        lastStageSeen.current = viceState.stageIdx;
        viceState.objectiveX = stage.x;
        viceState.objectiveZ = stage.z;
        viceState.objectiveLabel = stage.label;
        viceState.objectiveColor = stage.color;
        onSetTarget(stage.x, stage.z);
        if (stage.triggerWanted) {
          addWantedHeat(0, stage.triggerWanted);
          radioEngine.siren();
          onToast(`WANTED LEVEL ${viceState.wantedStars}★ — Police alerted!`);
        }
        if (stage.kind === 'eliminate' && stage.enemies) {
          enemiesRef.current = Array.from({ length: stage.enemies }, (_, i) => {
            const a = (i / stage.enemies!) * Math.PI * 2;
            return { id: i, x: stage.x + Math.cos(a) * 6.5, z: stage.z + Math.sin(a) * 6.5, hp: 100, alive: true, shootCd: 1.5 + Math.random() };
          });
          force((n) => n + 1);
        }
      }

      // Update floating 3D road-following GPS directional chevrons in front of the player!
      routeCheckRef.current -= dt;
      if (routeCheckRef.current <= 0) {
        routeCheckRef.current = 0.45;
        const path = computeGpsRoute(roads, ride.x, ride.z, stage.x, stage.z);
        const nextPt = path.length > 1 ? path[Math.min(1, path.length - 1)] : { x: stage.x, z: stage.z };
        const farPt = path.length > 2 && Math.hypot(nextPt.x - ride.x, nextPt.z - ride.z) < 7 ? path[2] : nextPt;
        viceState.nextRouteX = farPt.x;
        viceState.nextRouteZ = farPt.z;
      }
      const gx = viceState.nextRouteX - ride.x;
      const gz = viceState.nextRouteZ - ride.z;
      const gDist = Math.hypot(gx, gz) || 1;
      const gYaw = Math.atan2(gx, gz);
      for (let ai = 0; ai < 4; ai++) {
        const am = arrowRefs.current[ai];
        if (!am) continue;
        const show = gDist > 5 && !viceState.missionBoardOpen;
        am.visible = show;
        if (show) {
          const step = 4.2 + ai * 2.8 + ((t * 4.5) % 2.8);
          am.position.set(ride.x + (gx / gDist) * step, 0.18, ride.z + (gz / gDist) * step);
          am.rotation.y = gYaw;
          const sc = 1.0 - ai * 0.12;
          am.scale.setScalar(sc);
        }
      }

      viceState.timeLeftSec -= dt;
      if (viceState.timeLeftSec <= 0) {
        clearViceMission();
        enemiesRef.current = [];
        radioEngine.missionFailed();
        viceState.banner = { kind: 'failed', title: 'MISSION FAILED', subtitle: 'Time ran out!', ts: now };
        onMissionFailed(mission, 'Time ran out!');
        force((n) => n + 1);
      } else if (stage.kind === 'eliminate') {
        const alive = enemiesRef.current.filter((e) => e.alive);
        viceState.enemiesLeft = alive.length;
        for (const en of alive) {
          const d = Math.hypot(ride.x - en.x, ride.z - en.z);
          if (d < 2.1 && Math.abs(ride.bike.v) > 3) {
            en.alive = false;
            soundEngine.crash(0.6);
            onToast('Syndicate guard taken out!');
          } else if (d < 28) {
            en.shootCd -= dt;
            if (en.shootCd <= 0) {
              en.shootCd = 2.4 + Math.random() * 1.4;
              if (Math.random() < 0.35 && !segmentHitsCityCover(en.x, en.z, ride.x, ride.z, buildings)) {
                onPoliceHit(8, 'Syndicate gunfire!');
              }
            }
          }
        }
        if (enemiesRef.current.length > 0 && enemiesRef.current.every((e) => !e.alive)) {
          if (viceState.stageIdx + 1 >= mission.stages.length) {
            viceState.completedIds.add(mission.id);
            clearViceMission();
            radioEngine.missionPassed();
            viceState.banner = { kind: 'passed', title: 'MISSION PASSED!', subtitle: mission.title, reward: `+NPR ${mission.rewardNpr} · +${mission.rewardXp} Respect`, ts: now };
            onMissionPassed(mission);
          } else {
            viceState.stageIdx += 1;
            soundEngine.chime(880);
            onToast(`Objective updated: ${mission.stages[viceState.stageIdx].label}`);
          }
          force((n) => n + 1);
        }
      } else {
        const dObj = Math.hypot(ride.x - stage.x, ride.z - stage.z);
        if (dObj <= stage.radius) {
          if (viceState.stageIdx + 1 >= mission.stages.length) {
            viceState.completedIds.add(mission.id);
            clearViceMission();
            enemiesRef.current = [];
            radioEngine.missionPassed();
            viceState.banner = { kind: 'passed', title: 'MISSION PASSED!', subtitle: mission.title, reward: `+NPR ${mission.rewardNpr} · +${mission.rewardXp} Respect`, ts: now };
            onMissionPassed(mission);
          } else {
            viceState.stageIdx += 1;
            soundEngine.chime(760);
            onToast(`Next: ${mission.stages[viceState.stageIdx].label}`);
          }
          force((n) => n + 1);
        }
      }
    } else {
      lastMissionSeen.current = null;
      lastStageSeen.current = -1;
      for (let ai = 0; ai < 4; ai++) {
        if (arrowRefs.current[ai]) arrowRefs.current[ai]!.visible = false;
      }
    }

    if (beaconRingRef.current) {
      const pulse = 1 + Math.sin(t * 4.5) * 0.14;
      beaconRingRef.current.scale.set(pulse, pulse, 1);
    }

    // Update Syndicate enemy meshes
    enemiesRef.current.forEach((en, idx) => {
      const m = enemyMeshes.current[idx];
      if (!m) return;
      m.visible = en.alive;
      if (en.alive) {
        m.position.set(en.x, 0, en.z);
        m.rotation.y = Math.atan2(ride.x - en.x, ride.z - en.z);
      }
    });

    // Wanted level police spawn, chase AI & heat cooldown
    // The cars that made the arrest stay until it is over, and back off if they are on top of the player
    const desiredPolice = viceState.bustedActive ? policeRef.current.length : Math.min(3, viceState.wantedStars);
    while (policeRef.current.length < desiredPolice) {
      const a = Math.random() * Math.PI * 2;
      policeRef.current.push({ x: ride.x + Math.cos(a) * 38, z: ride.z + Math.sin(a) * 38, yaw: 0, speed: 0, hitCd: 1.5 });
    }
    if (policeRef.current.length > desiredPolice) policeRef.current.length = desiredPolice;
    viceState.policeCount = policeRef.current.length;
    policeMeshes.current.forEach((m, i) => { if (m) m.visible = i < policeRef.current.length; });
    if (viceState.bustedActive) policeRef.current.forEach((cop, i) => {
      const dx = cop.x - ride.x, dz = cop.z - ride.z, d = Math.hypot(dx, dz) || 1;
      if (d < 5) { const s = Math.min(5 - d, dt * 5), bx = cop.x + (dx / d) * s, bz = cop.z + (dz / d) * s; if (!hitsBuilding(bx, bz, buildings, 0.8)) { cop.x = bx; cop.z = bz; } }
      policeMeshes.current[i]?.position.set(cop.x, 0, cop.z);
      const flash = Math.sin(t * 14 + i) > 0;
      (barRedRefs.current[i]?.material as THREE.MeshBasicMaterial | undefined)?.color.set(flash ? '#ff1f3d' : '#4a0814');
      (barBlueRefs.current[i]?.material as THREE.MeshBasicMaterial | undefined)?.color.set(!flash ? '#00a2ff' : '#082040');
    });
    else if (arrest) setArrest(null);

    if (viceState.wantedStars > 0 && !viceState.bustedActive && !viceState.wastedActive) {
      if (now - viceState.lastSirenAt > 4.5) {
        viceState.lastSirenAt = now;
        radioEngine.siren();
      }
      let nearCop = false;
      let arrestRange = false;
      policeRef.current.forEach((cop, i) => {
        const dx = ride.x - cop.x;
        const dz = ride.z - cop.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 24) nearCop = true;
        if (dist < 7.8) arrestRange = true;
        const wantYaw = Math.atan2(dx, dz);
        cop.yaw += Math.atan2(Math.sin(wantYaw - cop.yaw), Math.cos(wantYaw - cop.yaw)) * Math.min(1, dt * 3.2);
        const targetSpd = dist > 5 ? 9.5 + viceState.wantedStars * 1.4 : 3.5;
        cop.speed = THREE.MathUtils.lerp(cop.speed, targetSpd, dt * 2.5);
        const cnx = cop.x + Math.sin(cop.yaw) * cop.speed * dt;
        const cnz = cop.z + Math.cos(cop.yaw) * cop.speed * dt;
        if (!hitsBuilding(cnx, cop.z, buildings, 0.8)) cop.x = cnx;
        if (!hitsBuilding(cop.x, cnz, buildings, 0.8)) cop.z = cnz;
        cop.hitCd = Math.max(0, cop.hitCd - dt);
        if (dist < 3.4 && cop.hitCd <= 0) {
          cop.hitCd = 2.6;
          soundEngine.crash(0.45);
          onPoliceHit(10 + viceState.wantedStars * 2, 'Police cruiser rammed you!');
        }
        const m = policeMeshes.current[i];
        if (m) {
          m.position.set(cop.x, 0, cop.z);
          m.rotation.y = cop.yaw;
        }
        const flash = Math.sin(t * 14 + i) > 0;
        if (barRedRefs.current[i]) (barRedRefs.current[i]!.material as THREE.MeshBasicMaterial).color.set(flash ? '#ff1f3d' : '#4a0814');
        if (barBlueRefs.current[i]) (barBlueRefs.current[i]!.material as THREE.MeshBasicMaterial).color.set(!flash ? '#00a2ff' : '#082040');
      });

      // GTA Vice City BUSTED arrest mechanic when police trap a slow/stopped player!
      if (arrestRange && Math.abs(ride.bike.v) < 5.2) {
        viceState.bustedMeter = Math.min(100, viceState.bustedMeter + dt * (34 + viceState.wantedStars * 6));
        if (viceState.bustedMeter >= 100) {
          viceState.bustedMeter = 0;
          viceState.bustedActive = true;
          viceState.wantedStars = 0;
          viceState.heatSec = 0;
          setArrest(planArrest(ride.x, ride.z, ride.yaw, policeRef.current, playerAct.driving, buildings));
          enemiesRef.current = [];
          if (mission) clearViceMission();
          radioEngine.missionFailed();
          const bail = 200;
          viceState.banner = { kind: 'busted', title: 'BUSTED', subtitle: 'Arrested by Kathmandu PD', reward: `Bail -NPR ${bail} · Heat Cleared`, ts: now };
          onBusted(bail, 'BUSTED! Arrested by police · Released on NPR 200 bail');
          force((n) => n + 1);
        }
      } else {
        viceState.bustedMeter = Math.max(0, viceState.bustedMeter - dt * 38);
      }

      viceState.heatSec -= dt * (nearCop ? 0.22 : 1.0);
      if (viceState.heatSec <= 0 && !viceState.bustedActive) {
        viceState.wantedStars = Math.max(0, viceState.wantedStars - 1);
        viceState.heatSec = viceState.wantedStars > 0 ? 18 : 0;
        if (viceState.wantedStars === 0) onToast('Police heat lost! You are clear.');
      }
    } else if (viceState.wantedStars === 0) {
      viceState.bustedMeter = Math.max(0, viceState.bustedMeter - dt * 45);
    }

    // Passive income tick for owned Vice City businesses
    if (ownedPropsRef.current.size > 0) {
      incomeTimerRef.current += dt;
      if (incomeTimerRef.current >= 10) {
        incomeTimerRef.current = 0;
        const payout = PROPERTIES.filter((p) => ownedPropsRef.current.has(p.id)).reduce((s, p) => s + p.incomePer10s, 0);
        if (payout > 0) {
          if (onIncome) onIncome(payout, `Business Income Collected: +NPR ${payout}!`);
          else onToast(`Business Income Collected: +NPR ${payout}!`);
        }
      }
    }

    // Export blips for radar/HUD/GPS minimap
    const blips: typeof viceState.blips = [];
    for (const cop of policeRef.current) blips.push({ x: cop.x, z: cop.z, kind: 'police' });
    for (const en of enemiesRef.current) if (en.alive) blips.push({ x: en.x, z: en.z, kind: 'enemy' });
    if (mission) {
      const st = mission.stages[viceState.stageIdx];
      blips.push({ x: st.x, z: st.z, kind: 'objective', label: mission.code });
    } else {
      for (const m of VICE_MISSIONS) {
        if (!viceState.completedIds.has(m.id)) blips.push({ x: m.startX, z: m.startZ, kind: 'mission', label: m.code });
      }
    }
    for (const prop of PROPERTIES) {
      blips.push({ x: prop.x, z: prop.z, kind: 'business', label: ownedPropsRef.current.has(prop.id) ? '✓' : '$' });
    }
    viceState.blips = blips;
  });

  return (
    <group name="vice-city-world">
      {/* Swaying Miami-style Neon Palm Trees */}
      {PALM_SPOTS.map(([x, z], i) => <PalmTree key={`palm-${i}`} x={x} z={z} idx={i} />)}

      {/* Purchasable Vice City Safehouses & Businesses */}
      {PROPERTIES.map((prop) => {
        const owned = ownedPropsRef.current.has(prop.id);
        return (
          <group key={prop.id} position={[prop.x, 0, prop.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
              <ringGeometry args={[1.6, 2.25, 28]} />
              <meshBasicMaterial color={owned ? '#22c55e' : '#00f5d4'} transparent opacity={0.8} depthWrite={false} />
            </mesh>
            <mesh position={[0, 1.4, 0]}>
              <octahedronGeometry args={[0.55, 0]} />
              <meshStandardMaterial color={owned ? '#22c55e' : '#00f5d4'} emissive={owned ? '#16a34a' : '#00f5d4'} emissiveIntensity={0.9} />
            </mesh>
          </group>
        );
      })}

      {/* Glowing Neon District Arches */}
      {NEON_ARCHES.map((a, i) => <NeonArch key={`arch-${i}`} {...a} />)}

      {/* Story Mission Start Coronas (when no mission active) */}
      {!viceState.activeMissionId && VICE_MISSIONS.map((m) => {
        const done = viceState.completedIds.has(m.id);
        return (
          <group key={m.id} position={[m.startX, 0, m.startZ]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
              <ringGeometry args={[1.6, 2.2, 32]} />
              <meshBasicMaterial color={done ? '#22c55e' : m.accent} transparent opacity={0.85} depthWrite={false} />
            </mesh>
            <mesh position={[0, 2.2, 0]}>
              <cylinderGeometry args={[1.4, 1.4, 4.4, 24, 1, true]} />
              <meshBasicMaterial color={done ? '#22c55e' : m.accent} transparent opacity={0.18} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}

      {/* Sleek Pulsing Active Mission Objective Beacon (replaces clunky giant white diamond!) */}
      {viceState.activeMissionId && (
        <group position={[viceState.objectiveX, 0, viceState.objectiveZ]}>
          <mesh ref={beaconRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
            <ringGeometry args={[2.6, 3.2, 42]} />
            <meshBasicMaterial color={viceState.objectiveColor} transparent opacity={0.82} depthWrite={false} />
          </mesh>
          <mesh position={[0, 14, 0]}>
            <cylinderGeometry args={[1.4, 2.1, 28, 24, 1, true]} />
            <meshBasicMaterial color={viceState.objectiveColor} transparent opacity={0.14} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 2.6, 0]}>
            <octahedronGeometry args={[0.42, 0]} />
            <meshStandardMaterial color={viceState.objectiveColor} emissive={viceState.objectiveColor} emissiveIntensity={1.25} transparent opacity={0.92} />
          </mesh>
        </group>
      )}

      {/* 3D Animated Ground GPS Route Direction Chevrons pointing along streets! */}
      {[0, 1, 2, 3].map((ai) => (
        <group key={`gps-arr-${ai}`} ref={(el) => { arrowRefs.current[ai] = el; }} visible={false}>
          <mesh position={[-0.36, 0, 0]} rotation={[-Math.PI / 2, 0, -0.55]}>
            <planeGeometry args={[0.24, 0.85]} />
            <meshBasicMaterial color="#00f5d4" transparent opacity={0.78 - ai * 0.14} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
          <mesh position={[0.36, 0, 0]} rotation={[-Math.PI / 2, 0, 0.55]}>
            <planeGeometry args={[0.24, 0.85]} />
            <meshBasicMaterial color="#00f5d4" transparent opacity={0.78 - ai * 0.14} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Syndicate Gang Enemies */}
      {enemiesRef.current.map((en, idx) => (
        <group key={`syn-${en.id}`} ref={(el) => { enemyMeshes.current[idx] = el; }} position={[en.x, 0, en.z]}>
          <mesh position={[0, 0.95, 0]} castShadow><capsuleGeometry args={[0.3, 0.95, 6, 10]} /><meshStandardMaterial color="#f8fafc" roughness={0.5} /></mesh>
          <mesh position={[0, 1.25, 0]} castShadow><boxGeometry args={[0.62, 0.55, 0.36]} /><meshStandardMaterial color="#ff2e97" roughness={0.4} /></mesh>
          <mesh position={[0, 1.82, 0]} castShadow><sphereGeometry args={[0.24, 10, 10]} /><meshStandardMaterial color="#27272a" /></mesh>
          <mesh position={[0, 2.35, 0]}><planeGeometry args={[0.9, 0.12]} /><meshBasicMaterial color="#ff2e97" side={THREE.DoubleSide} /></mesh>
        </group>
      ))}

      {arrest && <Suspense fallback={null}><Arrest plan={arrest} /></Suspense>}

      {/* Police Chase Cruisers with Flashing Red/Blue Lightbars */}
      {[0, 1, 2].map((i) => (
        <group key={`cop-${i}`} ref={(el) => { policeMeshes.current[i] = el; }} visible={false}>
          <mesh position={[0, 0.65, 0]} castShadow>
            <boxGeometry args={[1.85, 0.85, 4.1]} />
            <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.35} />
          </mesh>
          <mesh position={[0, 1.22, -0.15]} castShadow>
            <boxGeometry args={[1.6, 0.62, 2.1]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
          <mesh ref={(el) => { barRedRefs.current[i] = el; }} position={[-0.38, 1.62, -0.1]}>
            <boxGeometry args={[0.52, 0.16, 0.24]} />
            <meshBasicMaterial color="#ff1f3d" />
          </mesh>
          <mesh ref={(el) => { barBlueRefs.current[i] = el; }} position={[0.38, 1.62, -0.1]}>
            <boxGeometry args={[0.52, 0.16, 0.24]} />
            <meshBasicMaterial color="#00a2ff" />
          </mesh>
        </group>
      ))}
    </group>
  );
}
