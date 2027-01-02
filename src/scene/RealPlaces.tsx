import { Suspense, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Shop } from '../data/shops';
import { stallGeometry } from './wares';

const stuff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide });
const COLOURS = [['#7a1f1a', '#f6e6bd'], ['#1f4a5c', '#f4f1e6'], ['#23482f', '#f6e6bd'], ['#5b3418', '#f4dca0'], ['#2b2b52', '#f4f1e6'], ['#8a4a12', '#fff6df']];

function board(s: Shop, i: number) {
  const c = document.createElement('canvas'), [bg, ink] = COLOURS[i % COLOURS.length];
  c.width = 768; c.height = 168;
  const x = c.getContext('2d')!;
  x.fillStyle = bg; x.fillRect(0, 0, 768, 168);
  x.strokeStyle = ink; x.globalAlpha = 0.7; x.lineWidth = 5; x.strokeRect(9, 9, 750, 150); x.globalAlpha = 1;
  x.fillStyle = ink; x.textAlign = 'center';
  let size = 74;
  do x.font = `700 ${size}px "Mukta", "Barlow Condensed", sans-serif`; while (x.measureText(s.name).width > 700 && (size -= 3) > 26);
  x.fillText(s.name, 384, 82 + size * 0.22);
  x.font = '600 27px "Mukta", sans-serif'; x.globalAlpha = 0.85; x.fillText(s.sign, 384, 143);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** The front of a real shop, on the wall of the real house: its name over the door and its goods on a table */
export function PlaceFront({ shop, index, keeper }: { shop: Shop; index: number; keeper: React.ReactNode }) {
  const map = useMemo(() => board(shop, index), [shop, index]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <group name="place-front" position={[shop.x, 0, shop.z]} rotation={[0, shop.rot, 0]}>
      <mesh geometry={stallGeometry(shop.door!)} material={stuff} castShadow receiveShadow />
      <mesh position={[0, 3.02, -0.16]}><boxGeometry args={[2.7, 0.62, 0.07]} /><meshStandardMaterial color="#2c2018" roughness={0.8} /></mesh>
      <mesh position={[0, 3.02, -0.115]}><planeGeometry args={[2.62, 0.57]} /><meshStandardMaterial map={map} roughness={0.55} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.14} /></mesh>
      {keeper && <Suspense fallback={null}><group position={[0, 0, 0.22]}>{keeper}</group></Suspense>}
    </group>
  );
}
