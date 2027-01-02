import { memo, Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { uvSurface } from '../materials/pbrMaterials';
import { TeamId } from '../utils/arenaState';
import { StaticBatch } from './StaticBatch';

/**
 * Exact Taumadhi Square layout coordinates (shared by both the Lobby Showcase
 * and the playable Battle Arena map `bhaktapur`).
 * Nyatapola sits north-center facing South (+Z) straight across the brick plaza toward the player spawn.
 */
export const TAUMADHI_NYATAPOLA = {
  x: 0,
  z: -24,
  base: 22.4,
  baseD: 24.4,
  core: 9.0,
  plinths: 5,
  plinthH: 1.42,
  get topY() { return this.plinths * this.plinthH; },
  get foot() { return this.baseD / 2 + 1.85; }, // +14.05 local
  get head() { return Math.min(this.baseD / 2, this.core * 0.725) - 0.2; }, // +6.325 local
  sw: 3.6
};

export const TAUMADHI_BHAIRAB = { x: 24, z: -2, halfW: 6.8, halfD: 9.4 };

/** Solid Newari building blocks surrounding the brick plaza so players & bots never clip through walls. */
export const TAUMADHI_BUILDINGS: { x: number; z: number; halfW: number; halfD: number; h: number }[] = [
  // West row (cafes & heritage shops)
  { x: -24, z: -16, halfW: 5.2, halfD: 8.5, h: 11.2 },
  { x: -24, z: 3, halfW: 5.2, halfD: 8.5, h: 10.6 },
  { x: -24, z: 22, halfW: 5.2, halfD: 7.5, h: 9.8 },
  // East row flanking Bhairabnath
  { x: 24, z: -2, halfW: 6.8, halfD: 9.4, h: 18.0 },
  { x: 25, z: -22, halfW: 5.0, halfD: 6.5, h: 10.5 },
  { x: 25, z: 18, halfW: 5.0, halfD: 7.0, h: 10.2 },
  // North flank townhouses behind Nyatapola
  { x: -18, z: -36, halfW: 6.2, halfD: 4.8, h: 11.5 },
  { x: 18, z: -36, halfW: 6.2, halfD: 4.8, h: 11.5 },
  // South courtyard pati arcade / cafe corner
  { x: -12, z: 29, halfW: 6.8, halfD: 4.0, h: 7.2 },
  { x: 14, z: 29, halfW: 6.8, halfD: 4.0, h: 8.4 }
];

/** Solid 3-lane tactical TDM cover crates & concrete barriers placed across Taumadhi Square. */
export const TAUMADHI_TDM_COVER: { x: number; z: number; halfW: number; halfD: number; h: number; kind: 'barrier' | 'crate' | 'sandbag' }[] = [
  // Alpha South Base protective barricades (safe respawn pocket facing Nyatapola!)
  { x: -3.2, z: 16.5, halfW: 1.5, halfD: 0.48, h: 1.18, kind: 'barrier' },
  { x: 3.2, z: 16.5, halfW: 1.5, halfD: 0.48, h: 1.18, kind: 'barrier' },
  // Mid plaza flanking supply crates (3-lane CQB symmetry)
  { x: -8.5, z: -2.5, halfW: 0.85, halfD: 0.65, h: 1.44, kind: 'crate' },
  { x: 8.5, z: -2.5, halfW: 0.85, halfD: 0.65, h: 1.44, kind: 'crate' },
  { x: -12.0, z: 6.5, halfW: 1.45, halfD: 0.52, h: 1.12, kind: 'sandbag' },
  { x: 12.0, z: 6.5, halfW: 1.45, halfD: 0.52, h: 1.12, kind: 'sandbag' },
  { x: -4.2, z: 4.5, halfW: 1.35, halfD: 0.45, h: 1.15, kind: 'barrier' },
  { x: 4.2, z: 4.5, halfW: 1.35, halfD: 0.45, h: 1.15, kind: 'barrier' },
  // Bravo North Plaza cover beside Nyatapola steps
  { x: -8.2, z: -7.5, halfW: 1.4, halfD: 0.5, h: 1.18, kind: 'sandbag' },
  { x: 8.2, z: -7.5, halfW: 1.4, halfD: 0.5, h: 1.18, kind: 'sandbag' }
];

export interface TaumadhiFloorResult {
  floorY: number;
  onClimbable: boolean;
  blocked: boolean;
}

/**
 * Single source of truth for Nyatapola Temple stairs, guardian pedestals, brick plinths,
 * inner sanctum core, 3-lane TDM barriers/crates, and surrounding Taumadhi Square townhouses.
 */
export function sampleTaumadhiFloor(wx: number, wz: number, curFloorY: number): TaumadhiFloorResult {
  // 0. Solid 3-lane TDM cover boxes, sandbags & concrete barriers
  for (const c of TAUMADHI_TDM_COVER) {
    if (curFloorY < c.h - 0.25 && Math.abs(wx - c.x) < c.halfW + 0.42 && Math.abs(wz - c.z) < c.halfD + 0.42) {
      return { floorY: curFloorY, onClimbable: false, blocked: true };
    }
  }
  // 1. Surrounding Newari townhouses & Bhairabnath Temple
  for (const b of TAUMADHI_BUILDINGS) {
    if (Math.abs(wx - b.x) < b.halfW + 0.5 && Math.abs(wz - b.z) < b.halfD + 0.5) {
      return { floorY: curFloorY, onClimbable: false, blocked: true };
    }
  }

  // 2. Nyatapola 5-tier stepped plinth + central stone staircase + 5 guardian pairs
  const N = TAUMADHI_NYATAPOLA;
  const lx = wx - N.x;
  const lz = wz - N.z;
  if (Math.abs(lx) <= N.base / 2 + 0.8 && lz >= -N.baseD / 2 - 0.8 && lz <= N.foot + 0.8) {
    // Guardian pedestals flanking the central staircase
    for (let i = 1; i <= N.plinths; i++) {
      const pd = N.foot + (N.head - N.foot) * ((i - 0.35) / N.plinths);
      const pTop = (i - 1) * N.plinthH + 2.6;
      for (const side of [-1, 1]) {
        const px = side * (N.sw / 2 + 0.85);
        if (Math.abs(lx - px) < 0.82 && Math.abs(lz - pd) < 0.92 && curFloorY < pTop - 0.3) {
          return { floorY: curFloorY, onClimbable: false, blocked: true };
        }
      }
    }

    // Climbable central stone staircase
    if (Math.abs(lx) <= N.sw / 2 + 0.12 && lz >= N.head - 0.45 && lz <= N.foot + 0.45) {
      const t = Math.max(0, Math.min(1, (N.foot - lz) / (N.foot - N.head)));
      const stairY = t * N.topY;
      if (stairY > curFloorY + 1.2) return { floorY: curFloorY, onClimbable: false, blocked: true };
      return { floorY: stairY, onClimbable: true, blocked: false };
    }

    // Brick cheek walls flanking the stairs
    if (Math.abs(lx) > N.sw / 2 + 0.12 && Math.abs(lx) <= N.sw / 2 + 0.56 && lz >= N.head - 0.1 && lz <= N.foot + 0.35) {
      return { floorY: curFloorY, onClimbable: false, blocked: true };
    }

    // Inner sanctum shrine walls (always solid)
    if (Math.abs(lx) <= N.core / 2 + 0.45 && Math.abs(lz) <= N.core / 2 + 0.45) {
      return { floorY: curFloorY, onClimbable: false, blocked: true };
    }

    // Stepped brick plinth tiers (walkable once climbed to that terrace height!)
    for (let i = N.plinths - 1; i >= 0; i--) {
      const k = i / (N.plinths - 1);
      const tw = N.base + (N.core * 1.45 - N.base) * k;
      const td = N.baseD + (N.core * 1.45 - N.baseD) * k;
      const tierTop = (i + 1) * N.plinthH;
      const margin = curFloorY >= tierTop - 1.05 ? 0.12 : 0.48;
      if (Math.abs(lx) <= tw / 2 + margin && Math.abs(lz) <= td / 2 + margin) {
        if (curFloorY >= tierTop - 1.05) return { floorY: tierTop, onClimbable: true, blocked: false };
        return { floorY: curFloorY, onClimbable: false, blocked: true };
      }
    }
  }

  return { floorY: 0, onClimbable: false, blocked: false };
}

/** Fast boolean block test for bots & bullet rays inside Taumadhi Square. */
export function taumadhiSolidHit(wx: number, wy: number, wz: number): boolean {
  for (const c of TAUMADHI_TDM_COVER) {
    if (wy <= c.h && Math.abs(wx - c.x) < c.halfW && Math.abs(wz - c.z) < c.halfD) return true;
  }
  for (const b of TAUMADHI_BUILDINGS) {
    if (wy <= b.h && Math.abs(wx - b.x) < b.halfW && Math.abs(wz - b.z) < b.halfD) return true;
  }
  const N = TAUMADHI_NYATAPOLA;
  const lx = wx - N.x;
  const lz = wz - N.z;
  if (wy <= N.topY + 12 && Math.abs(lx) <= N.core / 2 && Math.abs(lz) <= N.core / 2) return true;
  for (let i = N.plinths - 1; i >= 0; i--) {
    const k = i / (N.plinths - 1);
    const tw = N.base + (N.core * 1.45 - N.base) * k;
    const td = N.baseD + (N.core * 1.45 - N.baseD) * k;
    const tierTop = (i + 1) * N.plinthH;
    if (wy < tierTop - 0.1 && Math.abs(lx) < tw / 2 && Math.abs(lz) < td / 2) return true;
  }
  return false;
}

/** Detailed carved wooden Newari window texture (dark teak lattice). */
function makeNewariWindowTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#2c180e';
  x.fillRect(0, 0, 256, 256);
  // Outer carved frame
  x.strokeStyle = '#4e2c1a';
  x.lineWidth = 14;
  x.strokeRect(10, 10, 236, 236);
  // Three bays of lattice (Tiki-jhyal)
  for (let bay = 0; bay < 3; bay++) {
    const bx = 26 + bay * 70;
    x.fillStyle = '#140c08';
    x.fillRect(bx, 28, 56, 200);
    x.strokeStyle = '#623a24';
    x.lineWidth = 4;
    for (let gy = 38; gy < 224; gy += 18) {
      x.beginPath();
      x.moveTo(bx, gy);
      x.lineTo(bx + 56, gy);
      x.stroke();
    }
    for (let gx = bx + 14; gx < bx + 56; gx += 14) {
      x.beginPath();
      x.moveTo(gx, 28);
      x.lineTo(gx, 228);
      x.stroke();
    }
    x.strokeStyle = '#7c4c2f';
    x.lineWidth = 6;
    x.strokeRect(bx, 28, 56, 200);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Overlapping terracotta Newari jhingati roof tile texture. */
function makeJhingatiTileTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#a44d2a';
  x.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    for (let col = 0; col < 12; col++) {
      const rx = col * 22 + (row % 2) * 11;
      const shade = ((row * 17 + col * 31) % 24) - 12;
      x.fillStyle = `rgb(${168 + shade}, ${82 + Math.round(shade * 0.6)}, ${48 + Math.round(shade * 0.4)})`;
      x.fillRect(rx, y, 20, 14);
      x.fillStyle = 'rgba(20, 8, 4, 0.35)';
      x.fillRect(rx, y + 13, 20, 3);
      x.fillStyle = 'rgba(255, 198, 130, 0.14)';
      x.fillRect(rx, y, 20, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Sculpted guardian statue (wrestlers → elephants → lions → griffins → goddesses). */
function GuardianStatue({ x, y, z, tier }: { x: number; y: number; z: number; tier: number }) {
  const tones = ['#b8a790', '#9d8c78', '#b09d83', '#9e8f7b', '#baa891'];
  const stone = tones[tier - 1] || '#b09d83';
  const dark = '#6d6254';
  return (
    <group position={[x, y, z]}>
      {/* Stepped carved stone pedestal */}
      <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.18, 0.28, 1.48]} />
        <meshStandardMaterial color={dark} roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.98, 0.58, 1.26]} />
        <meshStandardMaterial color="#8f3f2b" roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.12, 0.16, 1.4]} />
        <meshStandardMaterial color={stone} roughness={0.86} />
      </mesh>
      {/* Articulated guardian sculpture */}
      <group position={[0, 1.0, 0]}>
        <mesh position={[0, 0.24, -0.06]} castShadow>
          <boxGeometry args={[0.78, 0.48, 0.92]} />
          <meshStandardMaterial color={dark} roughness={0.9} />
        </mesh>
        {[-0.24, 0.24].map((ox, i) => (
          <mesh key={i} position={[ox, 0.34, 0.34]} castShadow>
            <boxGeometry args={[0.24, 0.62, 0.34]} />
            <meshStandardMaterial color={stone} roughness={0.86} />
          </mesh>
        ))}
        <mesh position={[0, 0.72, -0.04]} castShadow>
          <boxGeometry args={[0.66, 0.58, 0.64]} />
          <meshStandardMaterial color={stone} roughness={0.84} />
        </mesh>
        <mesh position={[0, 1.04, 0.0]} castShadow>
          <boxGeometry args={[0.84, 0.2, 0.44]} />
          <meshStandardMaterial color={stone} roughness={0.84} />
        </mesh>
        {/* Head + distinctive elephant trunk / lion snout / goddess crown */}
        <mesh position={[0, 1.32, 0.08]} castShadow>
          <boxGeometry args={[0.42, 0.4, 0.46]} />
          <meshStandardMaterial color={stone} roughness={0.82} />
        </mesh>
        <mesh position={[0, tier === 2 ? 1.18 : 1.3, 0.34]} castShadow>
          <boxGeometry args={[tier === 2 ? 0.18 : 0.28, tier === 2 ? 0.52 : 0.18, tier === 2 ? 0.3 : 0.22]} />
          <meshStandardMaterial color={dark} roughness={0.88} />
        </mesh>
        <mesh position={[0, 1.66, 0.04]} castShadow>
          <coneGeometry args={[0.22, 0.46, 6]} />
          <meshStandardMaterial color={tier === 5 ? '#c79f48' : dark} metalness={tier === 5 ? 0.55 : 0.05} roughness={0.62} />
        </mesh>
      </group>
    </group>
  );
}

/** Iconic 5-tier Nyatapola Temple rendered with PBR brick, carved dark teak timber & jhingati tiles. */
function NyatapolaHero({
  brickDiff,
  brickNorm,
  tileTex,
  winTex
}: {
  brickDiff: THREE.Texture;
  brickNorm: THREE.Texture;
  tileTex: THREE.Texture;
  winTex: THREE.Texture;
}) {
  const N = TAUMADHI_NYATAPOLA;
  const plinthData = useMemo(() => {
    return Array.from({ length: N.plinths }, (_, i) => {
      const k = i / (N.plinths - 1);
      return {
        i,
        w: N.base + (N.core * 1.45 - N.base) * k,
        d: N.baseD + (N.core * 1.45 - N.baseD) * k,
        y: i * N.plinthH
      };
    });
  }, []);

  const steps = 24;
  const stepDepth = (N.foot - N.head) / steps;
  const tiers = [
    { w: 9.0, wallH: 4.5, eave: 16.4, roofH: 3.1 },
    { w: 7.4, wallH: 3.4, eave: 13.4, roofH: 2.7 },
    { w: 5.9, wallH: 2.9, eave: 10.6, roofH: 2.35 },
    { w: 4.5, wallH: 2.5, eave: 8.1, roofH: 2.0 },
    { w: 3.2, wallH: 2.1, eave: 5.9, roofH: 1.75 }
  ];

  let curY = N.topY;

  return (
    <group position={[N.x, 0, N.z]} name="nyatapola-hero-temple">
      {/* 5 stepped terracotta brick plinth terraces with stone coping */}
      {plinthData.map(({ i, w, d, y }) => (
        <group key={i}>
          <mesh position={[0, y + N.plinthH / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, N.plinthH, d]} />
            <meshStandardMaterial
              map={brickDiff}
              normalMap={brickNorm}
              normalScale={new THREE.Vector2(1.15, 1.15)}
              color={i % 2 === 0 ? '#f2ddcf' : '#e2cdbf'}
              roughness={0.9}
            />
          </mesh>
          <mesh position={[0, y + N.plinthH - 0.08, 0]} receiveShadow>
            <boxGeometry args={[w + 0.22, 0.16, d + 0.22]} />
            <meshStandardMaterial color="#8f8474" roughness={0.86} />
          </mesh>
        </group>
      ))}

      {/* Central stone staircase with crisp treads, dark risers & stepped brick cheek walls */}
      {Array.from({ length: steps }, (_, s) => {
        const d = N.foot + ((N.head - N.foot) * (s + 0.5)) / steps;
        const h = (N.topY * (s + 1)) / steps;
        return (
          <group key={s}>
            <mesh position={[0, h / 2, d]} castShadow receiveShadow>
              <boxGeometry args={[N.sw, h, stepDepth + 0.04]} />
              <meshStandardMaterial color={s % 2 === 0 ? '#a89b88' : '#968978'} roughness={0.88} />
            </mesh>
            <mesh position={[0, h - 0.03, d + stepDepth * 0.49]}>
              <boxGeometry args={[N.sw + 0.02, 0.06, 0.05]} />
              <meshStandardMaterial color="#675d50" roughness={0.95} />
            </mesh>
          </group>
        );
      })}
      {[-1, 1].map((side) => (
        <group key={side}>
          {plinthData.map(({ i, y }) => {
            const segD = (N.foot - N.head) / N.plinths;
            const d = N.foot - segD * (i + 0.5);
            return (
              <mesh key={i} position={[side * (N.sw / 2 + 0.2), (y + N.plinthH) / 2, d]} castShadow receiveShadow>
                <boxGeometry args={[0.4, y + N.plinthH + 0.18, segD + 0.08]} />
                <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#f2ddcf" roughness={0.9} />
              </mesh>
            );
          })}
          {/* All 5 iconic pairs of guardians */}
          {Array.from({ length: N.plinths }, (_, i) => {
            const pd = N.foot + (N.head - N.foot) * (((i + 1) - 0.35) / N.plinths);
            return <GuardianStatue key={i} x={side * (N.sw / 2 + 0.85)} y={i * N.plinthH} z={pd} tier={i + 1} />;
          })}
        </group>
      ))}

      {/* 5 tapering pagoda sanctum stories with carved teak pillars, tundal struts, tiled roofs & brass bells */}
      {tiers.map((t, idx) => {
        const y0 = curY;
        const roofY = y0 + t.wallH;
        curY = roofY + t.roofH * 0.78;
        return (
          <group key={idx}>
            <mesh position={[0, y0 + t.wallH / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[t.w, t.wallH, t.w]} />
              <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#f2ddcf" roughness={0.88} />
            </mesh>
            {/* Dark carved Newari doorway / lattice window on all 4 facades */}
            {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((ry, fi) => (
              <group key={fi} rotation={[0, ry, 0]}>
                <mesh position={[0, y0 + (idx === 0 ? 1.55 : t.wallH * 0.48), t.w / 2 + 0.08]}>
                  <boxGeometry args={[t.w * (idx === 0 ? 0.34 : 0.44), t.wallH * (idx === 0 ? 0.68 : 0.48), 0.2]} />
                  <meshStandardMaterial map={winTex} roughness={0.78} />
                </mesh>
                {/* Slanted carved wooden tundal eaves struts connecting wall cleanly to roof soffit */}
                {[-0.36, -0.18, 0, 0.18, 0.36].map((frac, si) => (
                  <mesh
                    key={si}
                    position={[frac * t.w, y0 + t.wallH - 0.62, t.w / 2 + (t.eave - t.w) * 0.18]}
                    rotation={[0.84, 0, 0]}
                    castShadow
                  >
                    <boxGeometry args={[0.13, (t.eave - t.w) * 0.44, 0.11]} />
                    <meshStandardMaterial color="#3c2214" roughness={0.84} />
                  </mesh>
                ))}
              </group>
            ))}
            {/* Timber soffit & wide fascia rim */}
            <mesh position={[0, roofY, 0]} castShadow>
              <boxGeometry args={[t.eave, 0.18, t.eave]} />
              <meshStandardMaterial color="#3a2013" roughness={0.86} />
            </mesh>
            {/* Sloped overlapping jhingati terracotta pagoda roof */}
            <mesh position={[0, roofY + t.roofH / 2 + 0.05, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
              <coneGeometry args={[t.eave * 0.72, t.roofH, 4]} />
              <meshStandardMaterial map={tileTex} roughness={0.8} />
            </mesh>
            {/* Four gleaming brass hanging corner bells */}
            {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], bi) => (
              <mesh key={bi} position={[sx * (t.eave * 0.49), roofY - 0.18, sz * (t.eave * 0.49)]}>
                <coneGeometry args={[0.11, 0.28, 6]} />
                <meshStandardMaterial color="#e0aa3e" metalness={0.8} roughness={0.28} />
              </mesh>
            ))}
          </group>
        );
      })}

      {/* Gleaming gold gajur pinnacle */}
      <group position={[0, curY + 0.6, 0]}>
        <mesh position={[0, 0.45, 0]}>
          <cylinderGeometry args={[0.28, 0.56, 0.9, 10]} />
          <meshStandardMaterial color="#eab308" metalness={0.86} roughness={0.22} />
        </mesh>
        <mesh position={[0, 1.45, 0]}>
          <coneGeometry args={[0.3, 1.4, 10]} />
          <meshStandardMaterial color="#facc15" metalness={0.9} roughness={0.18} />
        </mesh>
      </group>
    </group>
  );
}

/** Bhairabnath Temple (broad 3-tier rectangular terracotta pagoda on east side of Taumadhi Square). */
function BhairabnathTemple({ brickDiff, brickNorm, tileTex, winTex }: { brickDiff: THREE.Texture; brickNorm: THREE.Texture; tileTex: THREE.Texture; winTex: THREE.Texture }) {
  const tiers = [
    { w: 12.2, d: 17.2, h: 4.8, eave: 1.85, roofH: 2.7 },
    { w: 9.6, d: 14.2, h: 3.1, eave: 1.75, roofH: 2.3 },
    { w: 7.0, d: 10.6, h: 2.4, eave: 1.65, roofH: 2.0 }
  ];
  let y = 1.1;
  return (
    <group position={[TAUMADHI_BHAIRAB.x, 0, TAUMADHI_BHAIRAB.z]} name="bhairabnath-temple">
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[13.6, 1.1, 18.8]} />
        <meshStandardMaterial color="#8f8474" roughness={0.9} />
      </mesh>
      {tiers.map((t, i) => {
        const y0 = y;
        y += t.h + t.roofH * 0.72;
        return (
          <group key={i}>
            <mesh position={[0, y0 + t.h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[t.w, t.h, t.d]} />
              <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#f2ddcf" roughness={0.9} />
            </mesh>
            <mesh position={[-t.w / 2 - 0.08, y0 + t.h * 0.45, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <boxGeometry args={[t.d * 0.34, t.h * 0.56, 0.16]} />
              <meshStandardMaterial map={winTex} roughness={0.8} />
            </mesh>
            <mesh position={[0, y0 + t.h, 0]} castShadow>
              <boxGeometry args={[t.w + t.eave * 2, 0.2, t.d + t.eave * 2]} />
              <meshStandardMaterial color="#3c2214" roughness={0.86} />
            </mesh>
            <mesh position={[0, y0 + t.h + t.roofH / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[t.w + t.eave * 1.4, t.roofH, t.d + t.eave * 1.4]} />
              <meshStandardMaterial map={tileTex} roughness={0.82} />
            </mesh>
          </group>
        );
      })}
      {/* Iconic row of 7 gilt pinnacles along Bhairabnath's ridge */}
      {[-3.2, -2.1, -1.05, 0, 1.05, 2.1, 3.2].map((pz, i) => (
        <mesh key={i} position={[0, y + 1.05, pz]}>
          <coneGeometry args={[0.2, 0.85, 8]} />
          <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.22} />
        </mesh>
      ))}
    </group>
  );
}

/** Surrounding Bhaktapur brick townhouse with carved wood windows, shop awning & rooftop cafe umbrellas. */
function NewariTownhouse({
  x,
  z,
  halfW,
  halfD,
  h,
  brickDiff,
  brickNorm,
  tileTex,
  winTex,
  hasCafe
}: {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  h: number;
  brickDiff: THREE.Texture;
  brickNorm: THREE.Texture;
  tileTex: THREE.Texture;
  winTex: THREE.Texture;
  hasCafe?: boolean;
}) {
  const faceDir = x < 0 ? 1 : x > 0 ? -1 : 0;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[halfW * 2, h, halfD * 2]} />
        <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#f2ddcf" roughness={0.9} />
      </mesh>
      {/* Carved timber bands + windows facing into Taumadhi Square */}
      {faceDir !== 0 && [0.35, 0.65].map((fy, fi) => (
        <group key={fi}>
          {[-halfD * 0.55, 0, halfD * 0.55].map((wz, wi) => (
            <mesh key={wi} position={[faceDir * (halfW + 0.08), h * fy, wz]} rotation={[0, Math.PI / 2, 0]}>
              <boxGeometry args={[2.1, 1.85, 0.18]} />
              <meshStandardMaterial map={winTex} roughness={0.8} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Sloped tiled roof overhang */}
      <mesh position={[0, h + 1.05, 0]} castShadow receiveShadow>
        <boxGeometry args={[halfW * 2 + 1.3, 0.35, halfD * 2 + 1.1]} />
        <meshStandardMaterial color="#3c2316" roughness={0.86} />
      </mesh>
      <mesh position={[0, h + 1.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[halfW * 2 + 0.9, 1.1, halfD * 2 + 0.8]} />
        <meshStandardMaterial map={tileTex} roughness={0.84} />
      </mesh>
      {/* Crimson rooftop cafe umbrellas just like real Taumadhi Square photos! */}
      {hasCafe && [-halfD * 0.48, halfD * 0.42].map((uz, ui) => (
        <group key={ui} position={[faceDir * (halfW - 1.2), h + 2.1, uz]}>
          <mesh position={[0, 1.0, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 2.0, 6]} />
            <meshStandardMaterial color="#422616" roughness={0.9} />
          </mesh>
          <mesh position={[0, 2.05, 0]}>
            <coneGeometry args={[1.65, 0.55, 8]} />
            <meshStandardMaterial color={ui === 0 ? '#dc2626' : '#ea580c'} roughness={0.78} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Real rigged 3D operator standing on Taumadhi Square for the Lobby Hero Showcase. */
function ShowcaseOperator({ position, rotY, dyeHex, scale = 1.0 }: { position: [number, number, number]; rotY: number; dyeHex: string; scale?: number }) {
  const { scene, animations } = useGLTF('/assets/soldier.glb');
  const rig = useMemo(() => {
    const model = cloneSkinned(scene);
    const dye = new THREE.Color(dyeHex);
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
        mat.color.set('#0e141a');
        mat.roughness = 0.14;
        mat.metalness = 0.78;
      } else {
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.dye = { value: dye };
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 dye;')
            .replace('#include <map_fragment>', `#include <map_fragment>
              float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
              diffuseColor.rgb = mix(vec3(.04), dye, smoothstep(.04, .48, lum)) * mix(.72, 1.32, smoothstep(.1, .78, lum));`);
        };
        mat.roughness = 0.72;
        mat.metalness = 0.18;
      }
      mesh.material = mat;
    });

    if (rightHand) {
      const gun = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.075, 0.56),
        new THREE.MeshStandardMaterial({ color: '#1f242a', metalness: 0.78, roughness: 0.3 })
      );
      body.position.set(0, 0.12, -0.02);
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.013, 0.015, 0.34, 8),
        new THREE.MeshStandardMaterial({ color: '#111518', metalness: 0.88, roughness: 0.24 })
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.13, -0.4);
      const optic = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.045, 0.11),
        new THREE.MeshStandardMaterial({ color: '#2b3036', metalness: 0.65, roughness: 0.32 })
      );
      optic.position.set(0, 0.18, -0.02);
      gun.add(body, barrel, optic);
      gun.rotation.set(-Math.PI / 2, 0, 0);
      (rightHand as THREE.Bone).add(gun);
    }

    const mixer = new THREE.AnimationMixer(model);
    const clip = animations.find((c) => /idle/i.test(c.name)) || animations[0];
    const act = mixer.clipAction(clip);
    act.play();
    act.timeScale = 0.28;
    return { model, mixer };
  }, [scene, animations, dyeHex]);

  useEffect(() => () => { rig.mixer.stopAllAction(); }, [rig]);
  useFrame((_, rawDt) => { rig.mixer.update(Math.min(rawDt, 0.05)); });

  return (
    <group position={position} rotation={[0, rotY, 0]} scale={scale}>
      <primitive object={rig.model} />
    </group>
  );
}

/** Gently circling pigeons + floating sunlit incense dust motes. */
function TaumadhiAtmosphereLife() {
  const dustRef = useRef<THREE.Points>(null);
  const birdsRef = useRef<(THREE.Group | null)[]>([]);
  const dustGeo = useMemo(() => {
    const n = 160;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 44;
      pos[i * 3 + 1] = 0.8 + Math.random() * 20;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 44 - 8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  useEffect(() => () => dustGeo.dispose(), [dustGeo]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (dustRef.current) dustRef.current.rotation.y = t * 0.015;
    birdsRef.current.forEach((b, i) => {
      if (!b) return;
      const a = t * (0.28 + (i % 3) * 0.06) + i * 0.78;
      const r = 11 + (i % 4) * 3.8;
      b.position.set(Math.cos(a) * r, 17 + (i % 5) * 2.1 + Math.sin(t * 1.4 + i) * 0.6, -22 + Math.sin(a) * r);
      b.rotation.y = -a;
      b.rotation.z = Math.sin(t * 7 + i * 2) * 0.25;
    });
  });

  return (
    <>
      <points ref={dustRef} geometry={dustGeo}>
        <pointsMaterial color="#ffe4b5" size={0.14} transparent opacity={0.45} depthWrite={false} />
      </points>
      {Array.from({ length: 8 }, (_, i) => (
        <group key={i} ref={(el) => { birdsRef.current[i] = el; }}>
          <mesh rotation={[0, 0, 0.2]}>
            <boxGeometry args={[0.38, 0.04, 0.14]} />
            <meshBasicMaterial color="#1f1b18" />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** Cinematic golden-hour camera framing the operator center-right with Nyatapola rising majestically behind. */
function LobbyHeroCamera() {
  const { camera } = useThree();
  const target = useMemo(() => new THREE.Vector3(0.4, 8.2, -20), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    camera.position.set(
      1.35 + Math.sin(t * 0.16) * 1.1,
      2.85 + Math.sin(t * 0.12) * 0.16,
      16.2 + Math.cos(t * 0.14) * 0.45
    );
    target.set(0.35 + Math.sin(t * 0.12) * 0.2, 8.4, -20.0);
    camera.lookAt(target);
  });
  return null;
}

function TaumadhiInner({
  mode,
  team = 'alpha',
  outfitColor = '#5e2c2a'
}: {
  mode: 'lobby' | 'arena';
  team?: TeamId;
  outfitColor?: string;
}) {
  const [brickDiff, brickNorm, pavingDiff, pavingNorm] = useTexture([
    '/assets/city/brick_wall.jpg',
    '/assets/brick_norm.jpg',
    '/assets/paving_diff.jpg',
    '/assets/paving_norm.jpg'
  ]);
  const winTex = useMemo(makeNewariWindowTex, []);
  const tileTex = useMemo(makeJhingatiTileTex, []);

  useMemo(() => {
    for (const t of [brickDiff, brickNorm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(4, 1.5);
      t.anisotropy = 8;
    }
    for (const t of [pavingDiff, pavingNorm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(22, 22);
      t.anisotropy = 8;
    }
    brickDiff.colorSpace = THREE.SRGBColorSpace;
    pavingDiff.colorSpace = THREE.SRGBColorSpace;
  }, [brickDiff, brickNorm, pavingDiff, pavingNorm]);

  useEffect(() => () => { winTex.dispose(); tileTex.dispose(); }, [winTex, tileTex]);

  const leadDye = outfitColor || (team === 'bravo' ? '#2c3e54' : '#5e2c2a');
  const lampSpots: [number, number][] = [
    [-4.2, -9.2], [4.2, -9.2], [-9.2, -4.5], [9.2, -4.5],
    [-11.5, 4.0], [11.5, 4.0], [-7.5, 11.5], [7.5, 11.5]
  ];

  return (
    <group name={`taumadhi-square-${mode}`}>
      {mode === 'lobby' && (
        <>
          <LobbyHeroCamera />
          {/* Warm golden-hour Bhaktapur lighting rig */}
          <hemisphereLight args={['#a9c8e8', '#9e6b48', 0.92]} />
          <directionalLight position={[28, 34, 24]} intensity={2.9} color="#ffe7bf" castShadow shadow-mapSize={[2048, 2048]} />
          <directionalLight position={[-18, 12, -12]} intensity={0.75} color="#ffd0a1" />
          <fog attach="fog" args={['#d9bca0', 38, 145]} />
        </>
      )}

      {/* Authentic brick-paved Taumadhi Square courtyard */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -4]} receiveShadow>
        <planeGeometry args={[92, 92]} />
        <meshStandardMaterial
          map={pavingDiff}
          normalMap={pavingNorm}
          normalScale={new THREE.Vector2(1.05, 1.05)}
          color="#cfb194"
          roughness={0.88}
        />
      </mesh>

      {/* Hundreds of separate blocks, drawn as a few */}
      <StaticBatch>
      {/* Hero 5-Tier Nyatapola Temple + Bhairabnath Temple */}
      <NyatapolaHero brickDiff={brickDiff} brickNorm={brickNorm} tileTex={tileTex} winTex={winTex} />
      <BhairabnathTemple brickDiff={brickDiff} brickNorm={brickNorm} tileTex={tileTex} winTex={winTex} />

      {/* Surrounding 360° Newari Brick Heritage Townhouses & Rooftop Cafes */}
      {TAUMADHI_BUILDINGS.filter((b) => !(b.x === TAUMADHI_BHAIRAB.x && b.z === TAUMADHI_BHAIRAB.z)).map((b, i) => (
        <NewariTownhouse
          key={i}
          {...b}
          brickDiff={brickDiff}
          brickNorm={brickNorm}
          tileTex={tileTex}
          winTex={winTex}
          hasCafe={i === 1 || i === 4 || i === 8}
        />
      ))}
      </StaticBatch>

      {/* Symmetric 3-Lane PUBG 4v4 TDM Cover Layout (Alpha South Base vs Bravo North/Plaza Base) */}
      {mode === 'arena' && (
        <group name="taumadhi-tdm-cover">
          {TAUMADHI_TDM_COVER.map((c, i) => (
            <mesh
              key={i}
              position={[c.x, c.h / 2, c.z]}
              material={uvSurface(c.kind === 'crate' ? 'crate' : c.kind === 'sandbag' ? 'sand' : 'stucco', c.kind === 'barrier' ? '#9e978e' : c.kind === 'sandbag' ? '#b09a72' : '#9c8662')}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[c.halfW * 2, c.h, c.halfD * 2]} />
            </mesh>
          ))}
          {/* Subtle Team Base ground markers */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 19.5]}>
            <ringGeometry args={[2.6, 3.0, 32]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.48} depthWrite={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -6.5]}>
            <ringGeometry args={[2.6, 3.0, 32]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.42} depthWrite={false} />
          </mesh>
        </group>
      )}

      <StaticBatch>
      {/* Glowing brass diyo oil lamps lining the courtyard */}
      {lampSpots.map(([lx, lz], i) => (
        <group key={i} position={[lx, 0, lz]}>
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.24, 0.3, 0.44, 8]} />
            <meshStandardMaterial color="#8f7856" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <sphereGeometry args={[0.1, 6, 6]} />
            <meshStandardMaterial color="#fde68a" emissive="#f97316" emissiveIntensity={1.9} toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Prayer flag garlands connected cleanly by a catenary rope anchored to West & East townhouses */}
      {Array.from({ length: 18 }, (_, i) => {
        const t = i / 17;
        const px = -18.8 + t * 37.6;
        const py = 10.1 - Math.sin(t * Math.PI) * 1.15;
        const nt = (i + 1) / 17;
        const nx = -18.8 + nt * 37.6;
        const ny = 10.1 - Math.sin(nt * Math.PI) * 1.15;
        const segLen = Math.hypot(nx - px, ny - py);
        const segAng = Math.atan2(ny - py, nx - px);
        const cols = ['#2563eb', '#f8fafc', '#dc2626', '#16a34a', '#eab308'];
        return (
          <group key={i}>
            {i < 17 && (
              <mesh position={[(px + nx) / 2, (py + ny) / 2, -10.5]} rotation={[0, 0, segAng]}>
                <boxGeometry args={[segLen + 0.04, 0.04, 0.04]} />
                <meshStandardMaterial color="#2a1f18" roughness={0.95} />
              </mesh>
            )}
            <mesh position={[px, py - 0.26, -10.5]} rotation={[0, 0, Math.PI]}>
              <coneGeometry args={[0.24, 0.48, 3]} />
              <meshStandardMaterial color={cols[i % 5]} roughness={0.88} />
            </mesh>
          </group>
        );
      })}
      </StaticBatch>

      {/* Real rigged 3D operator squad showcase in the Lobby (standing cleanly on the brick square — no floating bike!) */}
      {mode === 'lobby' && (
        <group name="lobby-operator-squad">
          {/* Subtle brass/stone showcase ring beneath the lead operator */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[2.6, 0.04, 5.2]}>
            <ringGeometry args={[0.82, 0.98, 40]} />
            <meshBasicMaterial color="#f5a623" transparent opacity={0.75} depthWrite={false} />
          </mesh>
          <Suspense fallback={null}>
            <ShowcaseOperator position={[2.6, 0.02, 5.2]} rotY={-0.38} dyeHex={leadDye} scale={1.12} />
            <ShowcaseOperator position={[4.5, 0.02, 2.8]} rotY={-0.55} dyeHex="#2c3e54" scale={1.04} />
            <ShowcaseOperator position={[0.9, 0.02, 2.4]} rotY={0.22} dyeHex="#3c4d3a" scale={1.04} />
          </Suspense>
        </group>
      )}

      <TaumadhiAtmosphereLife />
    </group>
  );
}

/**
 * Photorealistic Bhaktapur Taumadhi Square & Nyatapola Temple 3D scene.
 * Reused in BOTH the live Lobby Showcase and the playable `bhaktapur` Battleground.
 */
export const TaumadhiSquareScene = memo(function TaumadhiSquareScene(props: {
  mode: 'lobby' | 'arena';
  team?: TeamId;
  outfitColor?: string;
}) {
  return (
    <Suspense fallback={null}>
      <TaumadhiInner {...props} />
    </Suspense>
  );
});
