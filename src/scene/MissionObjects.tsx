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

const beamVert = 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }';
const beamFrag = 'varying float vY; uniform vec3 color; uniform float power; void main(){ gl_FragColor = vec4(color, pow(1. - vY, 2.4) * power); }';

/** Soft light column and thin ground ring that marks a place without covering it up */
export function Waypoint({ x, z, radius, color, height = 7 }: { x: number; z: number; radius: number; color: string; height?: number }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ color: { value: new THREE.Color(color) }, power: { value: 0.3 } }), [color]);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.uniforms.power.value = 0.26 + Math.sin(clock.elapsedTime * 2) * 0.07;
  });
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[radius, radius, height, 48, 1, true]} />
        <shaderMaterial ref={mat} vertexShader={beamVert} fragmentShader={beamFrag} uniforms={uniforms} transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius - 0.07, radius, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function MissionObjects({ gameMode, coins, checkpoints, checkpointIdx }: {
  gameMode: GameMode; coins: Collectible[]; checkpoints: Collectible[]; checkpointIdx: number;
}) {
  const cp = checkpoints[checkpointIdx];
  const next = checkpoints[checkpointIdx + 1];
  return (
    <group name="mission-objects">
      {(gameMode === 'Collect & Earn' || gameMode === 'Free Ride') && <Coins coins={coins} />}
      {gameMode === 'Checkpoint Race' && cp && <Waypoint x={cp.x} z={cp.z} radius={3.4} color="#ff7a3c" height={13} />}
      {gameMode === 'Checkpoint Race' && next && <Waypoint x={next.x} z={next.z} radius={1.6} color="#8a8f98" height={5} />}
      {gameMode === 'Battle Arena' && <Waypoint x={0} z={4} radius={18} color="#e2483a" height={2.4} />}
    </group>
  );
}
