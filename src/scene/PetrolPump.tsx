import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Agent, agents } from '../utils/rideState';
import { StaticBatch } from './StaticBatch';

function sign(lines: [string, number, string][], w: number, h: number, bg: string) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.fillStyle = bg;
  x.fillRect(0, 0, w, h);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const step = h / lines.length;
  lines.forEach(([t, px, col], i) => {
    x.font = `600 ${px}px "Barlow Condensed", "Mukta", "Nirmala UI", sans-serif`;
    x.fillStyle = col;
    x.fillText(t, w / 2, step * (i + 0.55), w * 0.92);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Small roadside filling station. Its open side faces +z, towards the street. */
export function PetrolPump({ x, z, rot, price, night }: { x: number; z: number; rot: number; price: number; night: number }) {
  const fascia = useMemo(() => sign([['पेट्रोल पम्प   PETROL', 74, '#f4f1e8']], 1024, 128, '#8c2a1e'), []);
  const board = useMemo(() => sign([['PETROL', 40, '#f4f1e8'], [`NPR ${price} / L`, 46, '#ffd27a']], 256, 160, '#1c2226'), [price]);
  useEffect(() => () => fascia.dispose(), [fascia]);
  useEffect(() => () => board.dispose(), [board]);

  useEffect(() => {
    const solid: Agent = { kind: 'vehicle', x, z, fx: Math.cos(rot), fz: -Math.sin(rot), v: 0, halfLen: 0.95, halfWidth: 0.42 };
    agents.add(solid);
    return () => { agents.delete(solid); };
  }, [x, z, rot]);

  const steel = <meshStandardMaterial color="#a9adb0" metalness={0.6} roughness={0.42} />;
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      <StaticBatch rebuildKey={`${price}${night}`}>
        <mesh position={[0, 0.04, 0]}><boxGeometry args={[5, 0.08, 3.6]} /><meshStandardMaterial color="#77756f" roughness={0.95} /></mesh>
        <mesh position={[0, 0.13, 0]} castShadow><boxGeometry args={[1.9, 0.14, 0.8]} /><meshStandardMaterial color="#c9c5b8" roughness={0.9} /></mesh>
        {/* Two dispensers with display, hose and nozzle */}
        {[-0.45, 0.45].map((px) => (
          <group key={px} position={[px, 0.2, 0]}>
            <mesh position={[0, 0.72, 0]} castShadow><boxGeometry args={[0.6, 1.44, 0.42]} /><meshStandardMaterial color="#d9d6cc" metalness={0.2} roughness={0.4} /></mesh>
            <mesh position={[0, 0.34, 0]}><boxGeometry args={[0.615, 0.5, 0.435]} /><meshStandardMaterial color="#8c2a1e" metalness={0.2} roughness={0.45} /></mesh>
            {[1, -1].map((s) => (
              <mesh key={s} position={[0, 1.1, s * 0.212]}><boxGeometry args={[0.42, 0.24, 0.012]} /><meshStandardMaterial color="#1a211c" emissive="#8fd6a0" emissiveIntensity={0.25} roughness={0.2} /></mesh>
            ))}
            <mesh position={[0.31 * Math.sign(px), 0.95, 0.05]} castShadow><boxGeometry args={[0.05, 0.22, 0.09]} /><meshStandardMaterial color="#17191a" roughness={0.6} /></mesh>
            <mesh position={[0.35 * Math.sign(px), 0.72, 0.05]} rotation={[0, 0, 0]}><torusGeometry args={[0.22, 0.017, 8, 20, Math.PI]} /><meshStandardMaterial color="#17191a" roughness={0.8} /></mesh>
          </group>
        ))}
        {/* Canopy on two posts behind the island, so bikes can pull in from the street */}
        {[-2.2, 2.2].map((px) => <mesh key={px} position={[px, 1.6, -1.4]} castShadow><cylinderGeometry args={[0.07, 0.07, 3.2, 12]} />{steel}</mesh>)}
        <mesh position={[0, 3.25, -0.1]} castShadow><boxGeometry args={[5, 0.16, 3.3]} /><meshStandardMaterial color="#d5d2c8" roughness={0.6} /></mesh>
        <mesh position={[0, 3.16, 0]}><boxGeometry args={[1.6, 0.03, 0.3]} /><meshStandardMaterial color="#f3efe2" emissive="#fff0cf" emissiveIntensity={0.15 + night * 2.2} /></mesh>
        <mesh position={[0, 3.3, 1.565]}><boxGeometry args={[5, 0.5, 0.03]} /><meshStandardMaterial color="#8c2a1e" roughness={0.5} /></mesh>
      </StaticBatch>
      <mesh position={[0, 3.3, 1.585]}><planeGeometry args={[3.9, 0.49]} /><meshStandardMaterial map={fascia} roughness={0.5} emissiveMap={fascia} emissive="#ffffff" emissiveIntensity={night * 0.8} /></mesh>
      <mesh position={[-1.75, 1.35, 1.2]}><planeGeometry args={[0.8, 0.5]} /><meshStandardMaterial map={board} roughness={0.6} side={THREE.DoubleSide} emissiveMap={board} emissive="#ffffff" emissiveIntensity={night * 0.6} /></mesh>
      <mesh position={[-1.75, 0.6, 1.19]}><cylinderGeometry args={[0.025, 0.025, 1.1, 8]} />{steel}</mesh>
    </group>
  );
}
