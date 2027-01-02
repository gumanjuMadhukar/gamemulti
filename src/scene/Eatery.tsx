import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Shop } from '../data/shops';
import { usePerson } from '../models/Characters';
import { Move, Who } from '../models/people';
import { TABLE, talk } from '../utils/talkState';
import { StaticBatch } from './StaticBatch';

const tint = (g: THREE.BufferGeometry, hex: string) => {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new THREE.Color(hex), out = new Float32Array(n * 3);
  q.deleteAttribute('uv');
  for (let i = 0; i < n; i++) c.toArray(out, i * 3);
  q.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return q;
};
const ball = (r: number, x: number, y: number, z: number, hex: string, flat = 1) => tint(new THREE.SphereGeometry(r, 10, 7).scale(1, flat, 1).translate(x, y, z), hex);
const disc = (r: number, h: number, y: number, hex: string, top = r) => tint(new THREE.CylinderGeometry(top, r, h, 22).translate(0, y + h / 2, 0), hex);

const made = new Map<string, THREE.BufferGeometry>();
/** A meal as it is served. Steel plates, a clay bowl for the curd, a glass for the tea. */
export function mealGeometry(id: string) {
  const had = made.get(id);
  if (had) return had;
  const parts: THREE.BufferGeometry[] = [];
  const plate = (r: number) => parts.push(disc(r * 0.8, 0.012, 0, '#c9ced1', r));
  if (id === 'momo') {
    plate(0.14);
    for (let i = 0; i < 10; i++) { const a = i * 0.7, r = i < 7 ? 0.082 : 0.03, t = i < 7 ? i * 0.9 : i * 2.1; parts.push(ball(0.027, Math.cos(t) * r, 0.03, Math.sin(t) * r, i % 2 ? '#f1e6cf' : '#eadcc0', 0.85), ball(0.008, Math.cos(t) * r, 0.053, Math.sin(t) * r + Math.sin(a) * 0.002, '#d9c8a5')); }
    parts.push(disc(0.03, 0.03, 0.01, '#c9ced1').translate(0.1, 0, 0.085), disc(0.027, 0.006, 0.036, '#c8452b').translate(0.1, 0, 0.085));
  } else if (id === 'samaybaji') {
    plate(0.17);
    parts.push(ball(0.06, 0, 0.018, 0, '#f4efdf', 0.5));
    ['#3a2a1c', '#c8862f', '#7c8f3a', '#9b3b22', '#e6d28a', '#5a3a22'].forEach((hex, i) => { const a = (i / 6) * Math.PI * 2; for (let k = 0; k < 5; k++) parts.push(ball(0.016, Math.cos(a) * 0.105 + Math.cos(k * 2.4) * 0.018, 0.02 + (k === 4 ? 0.014 : 0), Math.sin(a) * 0.105 + Math.sin(k * 2.4) * 0.018, hex, 0.8)); });
  } else if (id === 'bara') {
    plate(0.13);
    [0, 1, 2].forEach((k) => parts.push(disc(0.07, 0.014, 0.012 + k * 0.013, k % 2 ? '#a8732c' : '#c08a3c', 0.066).translate(k * 0.014 - 0.014, 0, k * 0.01)));
  } else if (id === 'jujudhau') parts.push(disc(0.045, 0.06, 0, '#a8562f', 0.068), disc(0.06, 0.004, 0.057, '#f6ecd6'));
  else if (id === 'chiya') parts.push(disc(0.024, 0.085, 0, '#c8dcd8', 0.032), disc(0.0245, 0.07, 0.006, '#b98352', 0.031), disc(0.028, 0.002, 0.084, '#a06f42'));
  else parts.push(tint(new THREE.TorusGeometry(0.018, 0.004, 6, 14).rotateX(Math.PI / 2), '#c9a13f'), tint(new THREE.BoxGeometry(0.05, 0.005, 0.008).translate(0.04, 0, 0), '#c9a13f'));
  const g = mergeGeometries(parts)!;
  made.set(id, g);
  return g;
}

const stand = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string) => <mesh position={[x, y, z]} castShadow receiveShadow><boxGeometry args={[w, h, d]} /><meshStandardMaterial color={hex} roughness={0.85} /></mesh>;
const pot = (r: number, h: number, x: number, y: number, z: number, hex: string, metalness = 0.8) => <mesh position={[x, y + h / 2, z]} castShadow><cylinderGeometry args={[r, r * 0.92, h, 20]} /><meshStandardMaterial color={hex} metalness={metalness} roughness={0.35} /></mesh>;

/** The kitchen behind the counter, in place of a shop's shelves */
export function Kitchen() {
  return (
    <>
      {stand(3.9, 0.8, 0.6, 0, 0.52, -0.95, '#8a8176')}
      {stand(3.9, 0.04, 0.64, 0, 0.94, -0.95, '#5c5a57')}
      {/* Steamer of momo, rice pot, pressure cooker, tea kettle, griddle for bara */}
      {[0, 1, 2].map((i) => <group key={i}>{pot(0.24, 0.14, -1.3, 0.98 + i * 0.145, -0.95, i % 2 ? '#b9bec2' : '#c9ced1')}</group>)}
      {pot(0.22, 0.3, -0.6, 0.98, -0.95, '#b08a4a')}
      {pot(0.17, 0.22, 0.05, 0.98, -0.95, '#9fa4a8')}
      {pot(0.13, 0.2, 1.55, 0.98, -0.95, '#7d8488')}
      {pot(0.28, 0.03, 0.85, 0.98, -0.95, '#2b2b2b', 0.4)}
      {[0, 1, 2].map((i) => <mesh key={i} position={[0.77 + (i % 2) * 0.17, 1.02, -0.99 + i * 0.05]}><cylinderGeometry args={[0.07, 0.07, 0.015, 16]} /><meshStandardMaterial color="#c08a3c" roughness={0.8} /></mesh>)}
      {stand(3.6, 0.03, 0.3, 0, 1.95, -1.14, '#6e4a2c')}
      {Array.from({ length: 9 }, (_, i) => <mesh key={i} position={[-1.5 + i * 0.37, 2.1, -1.16]} rotation={[1.35, 0, 0]}><cylinderGeometry args={[0.13, 0.1, 0.015, 20]} /><meshStandardMaterial color="#cfd4d7" metalness={0.85} roughness={0.25} /></mesh>)}
    </>
  );
}

function Guest({ who, move, yaw, x, z }: { who: Who; move: Move; yaw: number; x: number; z: number }) {
  const p = usePerson(who, { outfit: 1 });
  useFrame((_, raw) => {
    p.play(move, { fade: 0.3 });
    p.update(Math.min(raw, 0.05));
  });
  return <group position={[x, 0, z]} rotation={[0, yaw, 0]}><primitive object={p.group} /></group>;
}

const TOP = 0.66;
/** Two tables beside the eatery. Somebody already sits at each, on the far side; the near bench is for the player. */
export function Tables({ shop }: { shop: Shop }) {
  const plate = useRef<THREE.Mesh>(null);
  const steam = useRef<THREE.Mesh>(null);
  const food = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), []);
  useEffect(() => () => food.dispose(), [food]);
  useFrame(({ clock, camera }) => {
    const m = plate.current, v = steam.current;
    if (!m || !v) return;
    const on = !!talk.meal && talk.seat !== null && talk.who?.place === shop.id;
    m.visible = on;
    v.visible = on && talk.meal?.id !== 'jujudhau';
    if (!on) return;
    m.geometry = mealGeometry(talk.meal!.id);
    // Which table, from where the seat is in the eatery's own measure
    const side = Math.sign((talk.seat!.tx - shop.x) * Math.cos(shop.rot) - (talk.seat!.tz - shop.z) * Math.sin(shop.rot)) || 1;
    m.position.set(side * TABLE.x, TOP + 0.025, TABLE.z + 0.16);
    m.scale.setScalar(0.72 + talk.left * 0.28);
    v.position.set(m.position.x, TOP + 0.24 + Math.sin(clock.elapsedTime * 1.3) * 0.02, m.position.z);
    v.quaternion.copy(camera.quaternion).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -shop.rot));
    (v.material as THREE.MeshBasicMaterial).opacity = 0.1 + Math.sin(clock.elapsedTime * 2.1) * 0.03;
  });
  return (
    <>
      <StaticBatch>
        {[-1, 1].map((side) => (
          <group key={side} position={[side * TABLE.x, 0, TABLE.z]}>
            {stand(1.15, 0.05, 0.62, 0, TOP, 0, '#7a5230')}
            {[[-0.5, -0.24], [0.5, -0.24], [-0.5, 0.24], [0.5, 0.24]].map(([x, z]) => <group key={`${x}${z}`}>{stand(0.06, TOP, 0.06, x, TOP / 2, z, '#5d3d22')}</group>)}
            {[-1, 1].map((n) => <group key={n}>{stand(1.15, 0.05, 0.3, 0, 0.42, n * (TABLE.seat + 0.06), '#7a5230')}{[-0.48, 0.48].map((x) => <group key={x}>{stand(0.06, 0.42, 0.24, x, 0.21, n * (TABLE.seat + 0.06), '#5d3d22')}</group>)}</group>)}
            {pot(0.03, 0.09, -0.22, TOP + 0.02, -0.14, '#c8dcd8', 0.1)}
            {pot(0.045, 0.2, 0.42, TOP + 0.02, -0.05, '#a9b0b4')}
          </group>
        ))}
      </StaticBatch>
      <mesh ref={plate} material={food} visible={false} castShadow />
      <mesh ref={steam} visible={false}><circleGeometry args={[0.12, 16]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.1} depthWrite={false} /></mesh>
      <Suspense fallback={null}>
        <Guest who="aama" move="sit" yaw={0} x={-TABLE.x} z={TABLE.z - TABLE.seat} />
        <Guest who="uncle" move="sit" yaw={0} x={TABLE.x} z={TABLE.z - TABLE.seat} />
      </Suspense>
    </>
  );
}
