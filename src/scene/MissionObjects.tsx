import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Collectible, GameMode } from '../types';

/** Struck brass coin with the endless-knot relief of old Nepali mohars */
function coinTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#808080';
  x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#fff';
  x.lineWidth = 6;
  x.beginPath();
  x.arc(64, 64, 55, 0, 7);
  x.stroke();
  x.lineWidth = 5;
  x.save();
  x.translate(64, 64);
  x.rotate(Math.PI / 4);
  for (const o of [-16, 0, 16]) {
    x.strokeRect(-26, o - 5, 52, 10);
    x.strokeRect(o - 5, -26, 10, 52);
  }
  x.restore();
  return new THREE.CanvasTexture(c);
}

function Coins({ coins }: { coins: Collectible[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const bump = useMemo(coinTexture, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  const live = coins.filter((c) => !c.taken);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    live.forEach((c, i) => {
      o.position.set(c.x, 0.8 + Math.sin(t * 1.8 + c.z) * 0.05, c.z);
      o.rotation.set(Math.PI / 2, 0, t * 1.5 + c.x);
      o.updateMatrix();
      ref.current?.setMatrixAt(i, o.matrix);
    });
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
  });
  if (!live.length) return null;
  return (
    <instancedMesh key={live.length} ref={ref} args={[undefined, undefined, live.length]} castShadow frustumCulled={false}>
      <cylinderGeometry args={[0.2, 0.2, 0.025, 40]} />
      <meshStandardMaterial color="#d6a64b" bumpMap={bump} bumpScale={3} metalness={1} roughness={0.26} emissive="#5c3a08" emissiveIntensity={0.35} />
    </instancedMesh>
  );
}

import { lifted, terrainUniforms } from '../world/terrain';
const beamVert = 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }';
const beamFrag = `varying float vY; uniform vec3 color; uniform float power; void main(){ gl_FragColor = vec4(color, pow(1. - vY, 2.4) * power);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

/** Soft light column and thin ground ring that marks a place without covering it up */
export function Waypoint({ x, z, radius, color, height = 7 }: { x: number; z: number; radius: number; color: string; height?: number }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ color: { value: new THREE.Color(color) }, power: { value: 0.3 }, ...terrainUniforms }), [color]);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.uniforms.power.value = 0.26 + Math.sin(clock.elapsedTime * 2) * 0.07;
  });
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[radius, radius, height, 48, 1, true]} />
        <shaderMaterial ref={mat} vertexShader={lifted(beamVert)} fragmentShader={beamFrag} uniforms={uniforms} transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius - 0.07, radius, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Checkered racing banner texture for checkpoint & start/finish arches */
function checkerTexture(isFinish: boolean) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d')!;
  if (isFinish) {
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < 4; j++) {
        x.fillStyle = (i + j) % 2 === 0 ? '#f8fafc' : '#0f172a';
        x.fillRect(i * 16, j * 16, 16, 16);
      }
    }
  } else {
    x.fillStyle = '#c8331f';
    x.fillRect(0, 0, 256, 64);
    x.fillStyle = '#fff';
    x.font = 'bold 28px sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('CHECKPOINT »', 128, 33);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Glowing animated chevron arrows on the ground pointing along the race track */
function TrackArrows({ checkpoints, activeIdx }: { checkpoints: Collectible[]; activeIdx: number }) {
  const arrowRefs = useRef<(THREE.Mesh | null)[]>([]);
  const arrows = useMemo(() => {
    const out: { x: number; z: number; yaw: number; segIdx: number; step: number }[] = [];
    for (let i = 0; i < checkpoints.length; i++) {
      const a = checkpoints[i];
      const b = checkpoints[(i + 1) % checkpoints.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const count = Math.max(2, Math.floor(dist / 6.5));
      for (let s = 1; s < count; s++) {
        const t = s / count;
        out.push({ x: a.x + dx * t, z: a.z + dz * t, yaw, segIdx: i, step: s });
      }
    }
    return out;
  }, [checkpoints]);

  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    arrows.forEach((ar, idx) => {
      const m = arrowRefs.current[idx];
      if (!m) return;
      const isCurrent = ar.segIdx === activeIdx;
      const pulse = 0.45 + 0.55 * Math.max(0, Math.sin(now * 5.2 - ar.step * 0.85));
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = isCurrent ? 0.35 + pulse * 0.6 : 0.16;
      mat.color.set(isCurrent ? '#ff8b3d' : '#facc15');
    });
  });

  return (
    <group>
      {arrows.map((ar, idx) => (
        <mesh
          key={`arr-${idx}`}
          ref={(el) => { arrowRefs.current[idx] = el; }}
          position={[ar.x, 0.08, ar.z]}
          rotation={[-Math.PI / 2, 0, -ar.yaw]}
        >
          <coneGeometry args={[0.9, 1.5, 3]} />
          <meshBasicMaterial color="#ff8b3d" transparent opacity={0.75} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Overhead checkpoint & start/finish arch gates + edge cones around the battle track */
function BattleRaceTrack({ checkpoints, checkpointIdx }: { checkpoints: Collectible[]; checkpointIdx: number }) {
  const startTex = useMemo(() => checkerTexture(true), []);
  const cpTex = useMemo(() => checkerTexture(false), []);

  return (
    <group name="battle-race-track">
      <TrackArrows checkpoints={checkpoints} activeIdx={checkpointIdx} />
      {checkpoints.map((cp, i) => {
        const next = checkpoints[(i + 1) % checkpoints.length];
        const yaw = Math.atan2(next.x - cp.x, next.z - cp.z);
        const isActive = i === checkpointIdx;
        const isStart = i === checkpoints.length - 1;
        return (
          <group key={cp.id} position={[cp.x, 0, cp.z]} rotation={[0, yaw, 0]}>
            {/* Twin vertical gate pillars */}
            {[-3.6, 3.6].map((px) => (
              <mesh key={px} position={[px, 2.3, 0]} castShadow>
                <cylinderGeometry args={[0.14, 0.16, 4.6, 10]} />
                <meshStandardMaterial
                  color={isActive ? '#ff7a3c' : '#cbd5e1'}
                  emissive={isActive ? '#ff5722' : '#000000'}
                  emissiveIntensity={isActive ? 0.55 : 0}
                  metalness={0.5}
                  roughness={0.4}
                />
              </mesh>
            ))}
            {/* Overhead race banner */}
            <mesh position={[0, 4.4, 0]}>
              <boxGeometry args={[7.4, 0.9, 0.18]} />
              <meshStandardMaterial map={isStart ? startTex : cpTex} />
            </mesh>
            {/* Glowing beacon bulbs on gate corners */}
            {[-3.6, 3.6].map((px) => (
              <mesh key={`lamp-${px}`} position={[px, 4.75, 0]}>
                <sphereGeometry args={[0.22, 10, 8]} />
                <meshBasicMaterial color={isActive ? '#ffae42' : '#38bdf8'} />
              </mesh>
            ))}
            {/* Track edge marker cones */}
            {[-4.3, 4.3].map((cx) => (
              <mesh key={`cone-${cx}`} position={[cx, 0.34, 0]} castShadow>
                <coneGeometry args={[0.22, 0.68, 12]} />
                <meshStandardMaterial color={isActive ? '#f97316' : '#dc2626'} roughness={0.5} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

export function MissionObjects({ gameMode, coins, checkpoints, checkpointIdx }: {
  gameMode: GameMode; coins: Collectible[]; checkpoints: Collectible[]; checkpointIdx: number;
}) {
  const cp = checkpoints[checkpointIdx];
  const next = checkpoints[(checkpointIdx + 1) % checkpoints.length];
  return (
    <group name="mission-objects">
      {(gameMode === 'Collect & Earn' || gameMode === 'Free Ride') && <Coins coins={coins} />}
      {gameMode === 'Checkpoint Race' && (
        <>
          <BattleRaceTrack checkpoints={checkpoints} checkpointIdx={checkpointIdx} />
          {cp && <Waypoint x={cp.x} z={cp.z} radius={3.4} color="#ff7a3c" height={14} />}
          {next && <Waypoint x={next.x} z={next.z} radius={1.9} color="#38bdf8" height={6} />}
        </>
      )}
      {gameMode === 'Battle Arena' && <Waypoint x={0} z={4} radius={18} color="#e2483a" height={2.4} />}
    </group>
  );
}
