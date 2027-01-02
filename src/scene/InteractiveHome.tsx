import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { LampSpot } from './LampPool';
import * as THREE from 'three';
import { HOME_BOUNDS } from '../data/kathmandu';
import { HomeState } from '../types';
import { StaticBatch, WorldBox } from './StaticBatch';

function HingedWindow({
  x,
  y,
  z,
  open
}: {
  x: number;
  y: number;
  z: number;
  open: boolean;
}) {
  const leftShutter = useRef<THREE.Group>(null);
  const rightShutter = useRef<THREE.Group>(null);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const target = open ? Math.PI * 0.68 : 0;
    if (leftShutter.current) {
      leftShutter.current.rotation.y = THREE.MathUtils.lerp(leftShutter.current.rotation.y, -target, dt * 7);
    }
    if (rightShutter.current) {
      rightShutter.current.rotation.y = THREE.MathUtils.lerp(rightShutter.current.rotation.y, target, dt * 7);
    }
  });

  return (
    <group position={[x, y, z]}>
      {/* Carved timber outer frame */}
      <mesh position={[0, 0.85, 0.06]} castShadow>
        <boxGeometry args={[1.95, 0.16, 0.34]} />
        <meshStandardMaterial color="#3b2316" roughness={0.82} />
      </mesh>
      <mesh position={[0, -0.85, 0.06]} castShadow>
        <boxGeometry args={[1.95, 0.16, 0.38]} />
        <meshStandardMaterial color="#3b2316" roughness={0.82} />
      </mesh>
      <mesh position={[-0.92, 0, 0.06]} castShadow>
        <boxGeometry args={[0.16, 1.85, 0.32]} />
        <meshStandardMaterial color="#3b2316" roughness={0.82} />
      </mesh>
      <mesh position={[0.92, 0, 0.06]} castShadow>
        <boxGeometry args={[0.16, 1.85, 0.32]} />
        <meshStandardMaterial color="#3b2316" roughness={0.82} />
      </mesh>

      {/* Warm interior glow behind window */}
      <mesh position={[0, 0, -0.06]}>
        <planeGeometry args={[1.68, 1.54]} />
        <meshStandardMaterial color="#2a2118" emissive="#ffb86b" emissiveIntensity={0.32} />
      </mesh>

      {/* Left hinged shutter */}
      <group ref={leftShutter} position={[-0.82, 0, 0.16]}>
        <mesh position={[0.41, 0, 0]} castShadow>
          <boxGeometry args={[0.82, 1.52, 0.07]} />
          <meshStandardMaterial color="#5c331e" roughness={0.78} />
        </mesh>
        <mesh position={[0.41, 0, 0.04]}>
          <boxGeometry args={[0.56, 1.15, 0.02]} />
          <meshStandardMaterial color="#422212" roughness={0.85} />
        </mesh>
      </group>

      {/* Right hinged shutter */}
      <group ref={rightShutter} position={[0.82, 0, 0.16]}>
        <mesh position={[-0.41, 0, 0]} castShadow>
          <boxGeometry args={[0.82, 1.52, 0.07]} />
          <meshStandardMaterial color="#5c331e" roughness={0.78} />
        </mesh>
        <mesh position={[-0.41, 0, 0.04]}>
          <boxGeometry args={[0.56, 1.15, 0.02]} />
          <meshStandardMaterial color="#422212" roughness={0.85} />
        </mesh>
      </group>
    </group>
  );
}

export function InteractiveHome({
  homeState,
  brickDiff,
  brickNorm,
  tile
}: {
  homeState: HomeState;
  tile: THREE.Texture;
  brickDiff: THREE.Texture;
  brickNorm: THREE.Texture;
}) {
  const doorPivot = useRef<THREE.Group>(null);
  const { cx, cz, minX, maxX, minZ, maxZ, floorH, doorX, doorZ, stairMinX, stairMaxX, stairStartZ, stairEndZ } = HOME_BOUNDS;
  const w = maxX - minX; // 12
  const d = maxZ - minZ; // 10
  const totalH = floorH * 2; // 6.8

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const target = homeState.doorOpen ? -Math.PI * 0.62 : 0;
    if (doorPivot.current) {
      doorPivot.current.rotation.y = THREE.MathUtils.lerp(doorPivot.current.rotation.y, target, dt * 7);
    }
  });

  const steps = 14;
  const stairMidX = (stairMinX + stairMaxX) / 2;
  const stairW = stairMaxX - stairMinX;

  return (
    <group name="newari-interactive-home">
      <LampSpot position={[cx - 1.5, 2.7, cz]} color="#ffd599" intensity={6} distance={10} />
      <LampSpot position={[cx, floorH + 2.7, cz]} color="#ffd599" intensity={6} distance={10} />
      <StaticBatch>
      {/* Ground floor interior stone/timber floor */}
      <mesh position={[cx, 0.04, cz]} receiveShadow>
        <boxGeometry args={[w, 0.08, d]} />
        <meshStandardMaterial color="#6e4b32" roughness={0.85} />
      </mesh>
      {/* Woven Nepali rug inside living room */}
      <mesh position={[cx - 1.5, 0.09, cz + 0.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[4.4, 3.0]} />
        <meshStandardMaterial color="#8f2d24" roughness={0.95} />
      </mesh>
      {/* Low carved wooden table & cushions inside */}
      <mesh position={[cx - 1.5, 0.36, cz + 0.5]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 0.12, 0.9]} />
        <meshStandardMaterial color="#422514" roughness={0.78} />
      </mesh>
      {[[-2.1, 0.16, 0.5], [-0.9, 0.16, 0.5], [-1.5, 0.16, -0.35]].map(([ox, oy, oz], i) => (
        <mesh key={`cush-${i}`} position={[cx + ox, oy, cz + oz]} castShadow>
          <boxGeometry args={[0.75, 0.24, 0.68]} />
          <meshStandardMaterial color={i % 2 === 0 ? '#b45309' : '#1e3a8a'} roughness={0.9} />
        </mesh>
      ))}

      {/* Back & Side Solid Walls */}
      <mesh position={[cx, totalH / 2, minZ]} castShadow receiveShadow>
        <WorldBox args={[w, totalH, 0.36]} />
        <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#ffe6d8" roughness={0.92} />
      </mesh>
      <mesh position={[minX, totalH / 2, cz]} castShadow receiveShadow>
        <WorldBox args={[0.36, totalH, d]} />
        <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#ffe6d8" roughness={0.92} />
      </mesh>
      <mesh position={[maxX, totalH / 2, cz]} castShadow receiveShadow>
        <WorldBox args={[0.36, totalH, d]} />
        <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#ffe6d8" roughness={0.92} />
      </mesh>

      {/* Front Wall (with Doorway Opening at x: 10.85..13.15, h: 0..2.75) */}
      <mesh position={[8.42, totalH / 2, maxZ]} castShadow receiveShadow>
        <WorldBox args={[4.85, totalH, 0.36]} />
        <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#ffe6d8" roughness={0.92} />
      </mesh>
      <mesh position={[15.58, totalH / 2, maxZ]} castShadow receiveShadow>
        <WorldBox args={[4.85, totalH, 0.36]} />
        <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#ffe6d8" roughness={0.92} />
      </mesh>
      {/* Lintel above front door up to 2nd floor roof */}
      <mesh position={[doorX, 2.75 + (totalH - 2.75) / 2, maxZ]} castShadow receiveShadow>
        <WorldBox args={[2.3, totalH - 2.75, 0.36]} />
        <meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#ffe6d8" roughness={0.92} />
      </mesh>

      {/* Carved Door Frame + Hinged Front Door */}
      <mesh position={[doorX, 2.78, doorZ + 0.08]}>
        <boxGeometry args={[2.55, 0.22, 0.48]} />
        <meshStandardMaterial color="#3b2316" roughness={0.82} />
      </mesh>
      <mesh position={[doorX - 1.2, 1.38, doorZ + 0.08]}>
        <boxGeometry args={[0.2, 2.76, 0.44]} />
        <meshStandardMaterial color="#3b2316" roughness={0.82} />
      </mesh>
      <mesh position={[doorX + 1.2, 1.38, doorZ + 0.08]}>
        <boxGeometry args={[0.2, 2.76, 0.44]} />
        <meshStandardMaterial color="#3b2316" roughness={0.82} />
      </mesh>
      </StaticBatch>
      <group ref={doorPivot} position={[doorX - 1.1, 0, doorZ + 0.04]}>
        <mesh position={[1.1, 1.36, 0]} castShadow>
          <boxGeometry args={[2.2, 2.72, 0.1]} />
          <meshStandardMaterial color="#59311d" roughness={0.76} />
        </mesh>
        {/* Brass door handle */}
        <mesh position={[1.92, 1.28, 0.09]}>
          <sphereGeometry args={[0.075, 10, 10]} />
          <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.25} />
        </mesh>
      </group>

      {/* 3 Openable/Closable Newari Windows */}
      <HingedWindow x={HOME_BOUNDS.winLeft.x} y={HOME_BOUNDS.winLeft.y} z={HOME_BOUNDS.winLeft.z + 0.16} open={homeState.winLeftOpen} />
      <HingedWindow x={HOME_BOUNDS.winRight.x} y={HOME_BOUNDS.winRight.y} z={HOME_BOUNDS.winRight.z + 0.16} open={homeState.winRightOpen} />
      <HingedWindow x={HOME_BOUNDS.winUp.x} y={HOME_BOUNDS.winUp.y} z={HOME_BOUNDS.winUp.z + 0.16} open={homeState.winUpOpen} />

      <StaticBatch>
      {/* 2nd Floor Slab (leaving cutout above the staircase on right side) */}
      <mesh position={[10.55, floorH, cz]} receiveShadow castShadow>
        <boxGeometry args={[9.1, 0.24, d]} />
        <meshStandardMaterial color="#5c3d28" roughness={0.88} />
      </mesh>
      {/* Landing behind staircase */}
      <mesh position={[stairMidX, floorH, -9.4]} receiveShadow castShadow>
        <boxGeometry args={[stairW + 0.5, 0.24, 3.2]} />
        <meshStandardMaterial color="#5c3d28" roughness={0.88} />
      </mesh>

      {/* Wooden Balcony overlooking Basantapur Plaza */}
      <mesh position={[cx, floorH, maxZ + 0.9]} receiveShadow castShadow>
        <boxGeometry args={[8.2, 0.2, 1.5]} />
        <meshStandardMaterial color="#4a2e1c" roughness={0.88} />
      </mesh>
      <mesh position={[cx, floorH + 0.95, maxZ + 1.58]}>
        <boxGeometry args={[8.2, 0.1, 0.12]} />
        <meshStandardMaterial color="#3b2316" roughness={0.82} />
      </mesh>
      {Array.from({ length: 11 }, (_, i) => (
        <mesh key={`bal-${i}`} position={[cx - 3.9 + i * 0.78, floorH + 0.5, maxZ + 1.58]}>
          <boxGeometry args={[0.08, 0.9, 0.08]} />
          <meshStandardMaterial color="#3b2316" roughness={0.85} />
        </mesh>
      ))}

      {/* Solid Wooden Staircase (14 steps ascending from z=-2.0 to z=-7.8) */}
      {Array.from({ length: steps }, (_, i) => {
        const t = (i + 0.5) / steps;
        const sy = t * floorH;
        const sz = stairStartZ - t * (stairStartZ - stairEndZ);
        return (
          <mesh key={`step-${i}`} position={[stairMidX, sy - 0.08, sz]} castShadow receiveShadow>
            <boxGeometry args={[stairW, 0.18, 0.5]} />
            <meshStandardMaterial color="#5c3820" roughness={0.85} />
          </mesh>
        );
      })}
      {/* Staircase handrail */}
      <mesh position={[stairMinX, floorH / 2 + 0.85, (stairStartZ + stairEndZ) / 2]} rotation={[Math.atan2(floorH, stairStartZ - stairEndZ), 0, 0]}>
        <boxGeometry args={[0.08, 0.08, Math.hypot(floorH, stairStartZ - stairEndZ)]} />
        <meshStandardMaterial color="#3b2316" roughness={0.8} />
      </mesh>

      {/* Sloped Traditional Newari Tiled Roof */}
      <mesh position={[cx, totalH + 1.15, cz + 2.7]} rotation={[0.38, 0, 0]} castShadow>
        <WorldBox args={[w + 1.8, 0.28, 6.2]} tile={2.2} />
        <meshStandardMaterial map={tile} roughness={0.9} />
      </mesh>
      <mesh position={[cx, totalH + 1.15, cz - 2.7]} rotation={[-0.38, 0, 0]} castShadow>
        <WorldBox args={[w + 1.8, 0.28, 6.2]} tile={2.2} />
        <meshStandardMaterial map={tile} roughness={0.9} />
      </mesh>

      </StaticBatch>
      <StaticBatch>
      {/* Entrance Sign & Terracotta Marigold Pots */}
      {[doorX - 1.7, doorX + 1.7].map((px, i) => (
        <group key={`pot-${i}`} position={[px, 0, doorZ + 0.65]}>
          <mesh position={[0, 0.28, 0]} castShadow>
            <cylinderGeometry args={[0.28, 0.2, 0.56, 10]} />
            <meshStandardMaterial color="#b45338" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.65, 0]} castShadow>
            <icosahedronGeometry args={[0.24, 2]} />
            <meshStandardMaterial color="#3f6212" roughness={0.9} />
          </mesh>
          <mesh position={[0.08, 0.78, 0.1]}>
            <sphereGeometry args={[0.08, 6, 6]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.7} />
          </mesh>
        </group>
      ))}
      </StaticBatch>
    </group>
  );
}
