import { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { goodsOf, PRODUCTS, Shop, SHOPS } from '../data/shops';
import { usePerson } from '../models/Characters';
import { Move, reachFor } from '../models/people';
import { playerAct } from '../utils/playerAct';
import { ride } from '../utils/rideState';
import { shopState } from '../utils/shopState';
import { LampSpot } from './LampPool';
import { Kitchen, mealGeometry, Tables } from './Eatery';
import { StaticBatch } from './StaticBatch';
import { PlaceFront } from './RealPlaces';
import { wareGeometry } from './wares';
import type { Ware } from '../data/goods';

let packs: THREE.CanvasTexture | null = null;
/** One picture with the front of every packet, so a whole wall of goods is a single draw call */
function packets() {
  if (packs) return packs;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d')!;
  PRODUCTS.forEach((p, i) => {
    const X = (i % 4) * 256, Y = Math.floor(i / 4) * 256, [a, b] = p.paint;
    x.save();
    x.beginPath(); x.rect(X, Y, 256, 256); x.clip();
    const g = x.createLinearGradient(X, Y, X + 256, Y + 256);
    g.addColorStop(0, a); g.addColorStop(0.55, a); g.addColorStop(1, b);
    x.fillStyle = g; x.fillRect(X, Y, 256, 256);
    if (p.label) {
      x.fillStyle = b; x.beginPath(); x.ellipse(X + 128, Y + 104, 112, 52, -0.12, 0, 7); x.fill();
      x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke();
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `900 ${p.label.length > 8 ? 34 : 46}px "Barlow Condensed", Arial, sans-serif`;
      x.fillText(p.label, X + 128, Y + 118);
      x.font = '700 30px "Mukta", sans-serif'; x.fillText(p.ne, X + 128, Y + 196);
      x.font = '600 18px Arial'; x.fillText(`MRP Rs ${p.price}`, X + 128, Y + 232);
      for (let k = 0; k < 5; k++) { x.fillStyle = 'rgba(255,255,255,.14)'; x.fillRect(X + k * 60 - 20, Y, 16, 256); }
    } else for (let k = 0; k < 5; k++) { x.strokeStyle = b; x.lineWidth = 5; x.beginPath(); x.arc(X + 128, Y - 60 + k * 50, 180, 0.6, 2.5); x.stroke(); }
    x.restore();
  });
  packs = new THREE.CanvasTexture(c);
  packs.colorSpace = THREE.SRGBColorSpace;
  packs.anisotropy = 8;
  return packs;
}
function packGeometry(i: number) {
  const p = PRODUCTS[i];
  const [w, h, d] = p.size;
  const round = p.id === 'water' || p.id === 'cola';
  const g: THREE.BufferGeometry = round ? new THREE.LatheGeometry([[0, 0], [w / 2, 0], [w / 2, h * 0.66], [w * 0.18, h * 0.86], [w * 0.18, h], [0, h]].map(([a, b]) => new THREE.Vector2(a, b)), 10) : new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + THREE.MathUtils.clamp(round ? (uv.getX(k) * 2) % 1 : uv.getX(k), 0.01, 0.99)) / 4, 1 - (Math.floor(i / 4) + 1 - THREE.MathUtils.clamp(uv.getY(k), 0.01, 0.99)) / 4);
  return g;
}
let stock: THREE.BufferGeometry | null = null;
/** Shelves full of goods, packets hanging in strips over the counter, and a glass case of sweets */
function goods() {
  if (stock) return stock;
  const kinds = PRODUCTS.map((_, i) => packGeometry(i));
  const list: THREE.BufferGeometry[] = [];
  const put = (i: number, x: number, y: number, z: number, ry = 0) => list.push(kinds[i].clone().rotateY(ry).translate(x, y, z));
  const rows: number[][] = [[0, 0, 5, 7], [1, 1, 7, 4], [2, 3, 2, 3], [4, 1, 0, 5]];
  rows.forEach((row, r) => {
    const y = 0.72 + r * 0.44;
    let x = -1.86;
    for (let n = 0; x < 1.8; n++) {
      const i = row[Math.floor(((x + 1.9) / 3.8) * row.length)] ?? row[0];
      const [w, h, d] = PRODUCTS[i].size;
      x += w / 2 + 0.008;
      for (let k = 0; k < Math.min(3, Math.floor(0.36 / h)); k++) for (let b = 0; b < 2; b++) put(i, x + Math.sin(n * 3.7 + k) * 0.004, y + k * h, -1.02 + b * (d + 0.01), Math.sin(n * 5.1 + k * 2) * 0.05);
      x += w / 2;
    }
  });
  for (let s = 0; s < 9; s++) for (let k = 0; k < 6; k++) { const i = [4, 1, 5][s % 3]; list.push(kinds[i].clone().scale(0.85, 0.85, 0.35).rotateX(-0.12).translate(-1.75 + s * 0.44, 1.62 + k * 0.17 * (i === 5 ? 0.5 : 1), 0.95)); }
  for (let k = 0; k < 10; k++) put(k % 2 ? 0 : 5, -1.5 + (k % 5) * 0.24, 0.72 + Math.floor(k / 5) * 0.1, 0.62);
  for (let k = 0; k < 4; k++) put(6, 1.2 + k * 0.17, 1.0 + (k % 2) * 0.03, 0.72, k);
  stock = mergeGeometries(list.map((g) => g.index ? g.toNonIndexed() : g));
  return stock;
}

function sign(text: string, sub: string) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 176;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 176);
  g.addColorStop(0, '#c2231d'); g.addColorStop(1, '#8f1512');
  x.fillStyle = g; x.fillRect(0, 0, 1024, 176);
  x.strokeStyle = '#f4d35e'; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 156);
  x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = '800 78px "Mukta", sans-serif'; x.fillText(text, 512, 98);
  x.fillStyle = '#ffe9a6'; x.font = '600 34px "Mukta", sans-serif'; x.fillText(sub, 512, 146);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const MOVES: Record<typeof shopState.scene.keeper, Move> = { idle: 'idle', talk: 'talk', nod: 'nod', present: 'present', fetch: 'take', give: 'idle', shrug: 'shrug' };

function Keeper({ shop }: { shop: Shop }) {
  const p = usePerson(shop.keeper, { cap: shop.keeper === 'uncle' || shop.keeper === 'hari', outfit: 0 });
  const item = useRef<THREE.Mesh>(null);
  const cash = useRef<THREE.Mesh>(null);
  const s = useRef({ yaw: 0, arm: 0, wasItem: 'none', greet: 0 }).current;
  // Meals are kept for the next visit; packets belong to this keeper
  const shapes = useMemo(() => goodsOf(shop).map((q, i) => (shop.door ? wareGeometry(q as Ware) : shop.eatery ? mealGeometry(q.id) : packGeometry(i))), [shop]);
  const v = useMemo(() => ({ hand: new THREE.Vector3(), goal: new THREE.Vector3(), root: new THREE.Vector3(), pole: new THREE.Vector3() }), []);
  useEffect(() => () => { if (!shop.eatery && !shop.door) shapes.forEach((g) => g.dispose()); }, [shapes, shop]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const g = p.group;
    const open = shopState.shop?.id === shop.id;
    const scene = shopState.scene;
    const act = open ? scene.keeper : 'idle';
    p.play(MOVES[act], { fade: 0.3, speed: act === 'fetch' ? 1.5 : 1 });
    s.yaw = THREE.MathUtils.damp(s.yaw, act === 'fetch' ? (shop.door ? 0.5 : Math.PI * 0.86) : 0, 6, dt);
    g.rotation.y = s.yaw;
    p.update(dt);
    g.parent!.updateWorldMatrix(true, false);
    const at = (x: number, y: number, z: number, out: THREE.Vector3) => g.parent!.localToWorld(out.set(x, y, z));
    // The right arm follows what is being handed over
    s.arm = THREE.MathUtils.damp(s.arm, act === 'give' ? 1 : act === 'fetch' ? 0.85 : 0, 7, dt);
    if (s.arm > 0.01) {
      if (act === 'fetch') { if (shop.door) at(0.42, 1.08, 0.5, v.goal); else at(0.35, 1.5, -0.72, v.goal); } else at(-0.06, 1.17, 0.86, v.goal);
      v.pole.set(0, -1, 0);
      reachFor(p.bones.R_UpperArm, p.bones.R_Forearm, p.bones.R_Hand, v.goal, v.pole, s.arm);
    }
    p.bones.R_Hand.getWorldPosition(v.hand);
    const you = playerAct.hand;
    if (item.current) {
      const on = open && scene.itemAt !== 'none' && !!scene.item;
      item.current.visible = on;
      if (on) {
        const k = goodsOf(shop).indexOf(scene.item!);
        if (shapes[k]) item.current.geometry = shapes[k];
        if (scene.itemAt === 'shelf') { if (shop.door) at(0.45, 1.01, 0.55, v.goal); else at(0.35, 1.52, -0.9, v.goal); }
        else if (scene.itemAt === 'keeper') v.goal.copy(v.hand).y -= 0.04;
        else if (scene.itemAt === 'counter') at(0.16, 1.045, 0.98, v.goal);
        else v.goal.set(you.x, you.y - 0.03, you.z);
        g.parent!.worldToLocal(v.goal);
        if (s.wasItem === 'none') item.current.position.copy(v.goal);
        else item.current.position.lerp(v.goal, 1 - Math.exp(-11 * dt));
      }
      s.wasItem = on ? scene.itemAt : 'none';
    }
    if (cash.current) {
      cash.current.visible = open && (scene.cashAt === 'between' || scene.cashAt === 'keeper');
      if (scene.cashAt === 'between') v.goal.set((you.x + v.hand.x) / 2, 1.16, (you.z + v.hand.z) / 2); else v.goal.copy(v.hand);
      cash.current.position.lerp(g.parent!.worldToLocal(v.goal), 1 - Math.exp(-12 * dt));
    }
  });
  return (
    <>
      <primitive object={p.group} />
      <mesh ref={item} visible={false} castShadow>{shop.eatery || shop.door ? <meshStandardMaterial vertexColors roughness={0.5} /> : <meshStandardMaterial map={packets()} roughness={0.42} />}</mesh>
      <mesh ref={cash} visible={false}><boxGeometry args={[0.15, 0.005, 0.07]} /><meshStandardMaterial color="#6f9a72" roughness={0.9} /></mesh>
    </>
  );
}

function ShopFront({ shop }: { shop: Shop }) {
  const board = useMemo(() => sign(shop.sign, `${shop.name} · ${shop.eatery ? 'मम, बारा, समयबजि, चिया, कोठा' : 'किराना, चिसो, खाजा'}`), [shop]);
  useEffect(() => () => board.dispose(), [board]);
  const wood = <meshStandardMaterial color="#6e4a2c" roughness={0.75} />;
  return (
    <group position={[shop.x, 0, shop.z]} rotation={[0, shop.rot, 0]}>
      <StaticBatch>
        <mesh position={[0, 0.06, 0]} receiveShadow><boxGeometry args={[4.5, 0.12, 2.9]} /><meshStandardMaterial color="#9b9184" roughness={0.95} /></mesh>
        <mesh position={[0, 1.5, -1.36]} castShadow receiveShadow><boxGeometry args={[4.5, 3, 0.16]} /><meshStandardMaterial color="#cfd8c8" roughness={0.9} /></mesh>
        {[-1, 1].map((s) => <mesh key={s} position={[s * 2.17, 1.5, -0.1]} castShadow receiveShadow><boxGeometry args={[0.16, 3, 2.6]} /><meshStandardMaterial color="#c4cfbd" roughness={0.9} /></mesh>)}
        <mesh position={[0, 3.04, 0]} castShadow><boxGeometry args={[4.7, 0.12, 3]} /><meshStandardMaterial color="#8d877c" roughness={0.95} /></mesh>
        {/* Corrugated awning on iron brackets */}
        {Array.from({ length: 24 }, (_, i) => <mesh key={i} position={[-2.3 + i * 0.2, 2.66, 1.75]} rotation={[0.24, 0, 0]} castShadow><boxGeometry args={[0.19, i % 2 ? 0.02 : 0.05, 1.25]} /><meshStandardMaterial color={i % 2 ? '#5f8fa5' : '#6d9db3'} metalness={0.5} roughness={0.45} /></mesh>)}
        {/* Shelves */}
        {shop.eatery ? <Kitchen /> : <>{[0.7, 1.14, 1.58, 2.02, 2.46].map((y) => <mesh key={y} position={[0, y, -1.0]} castShadow receiveShadow><boxGeometry args={[4.1, 0.03, 0.46]} />{wood}</mesh>)}
        {[-2, -0.95, 0, 0.95, 2].map((x) => <mesh key={x} position={[x, 1.3, -1.0]}><boxGeometry args={[0.04, 2.35, 0.46]} />{wood}</mesh>)}</>}
        {/* Counter: timber front, steel top, glass case */}
        <mesh position={[0, 0.52, 0.94]} castShadow receiveShadow><boxGeometry args={[4, 0.86, 0.1]} />{wood}</mesh>
        {Array.from({ length: 8 }, (_, i) => <mesh key={i} position={[-1.75 + i * 0.5, 0.52, 1.0]}><boxGeometry args={[0.42, 0.68, 0.03]} /><meshStandardMaterial color="#7d5634" roughness={0.7} /></mesh>)}
        <mesh position={[0, 0.99, 0.86]} castShadow receiveShadow><boxGeometry args={[4.1, 0.05, 0.6]} /><meshStandardMaterial color="#b9bcbd" metalness={0.75} roughness={0.35} /></mesh>
        {/* Scales, sweet jars, sack of rice, gas bottle, crates of drinks */}
        <mesh position={[0.72, 1.07, 0.84]} castShadow><boxGeometry args={[0.26, 0.09, 0.24]} /><meshStandardMaterial color="#e3e0d6" roughness={0.5} /></mesh>
        <mesh position={[0.72, 1.13, 0.84]}><cylinderGeometry args={[0.14, 0.14, 0.012, 20]} /><meshStandardMaterial color="#c9ccd0" metalness={0.9} roughness={0.25} /></mesh>
        {[0, 1, 2, 3].map((i) => (
          <group key={i} position={[-1.85 + i * 0.2, 1.02, 0.78]}>
            <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[0.078, 0.078, 0.17, 14]} /><meshStandardMaterial color={['#d8542f', '#e7b63c', '#5b9e48', '#b04a8a'][i]} roughness={0.35} /></mesh>
            <mesh position={[0, 0.205, 0]}><cylinderGeometry args={[0.072, 0.072, 0.04, 14]} /><meshStandardMaterial color="#b3201f" roughness={0.5} /></mesh>
          </group>
        ))}
        {[[-1.75, 1.5], [-1.3, 1.62]].map(([x, z], i) => <mesh key={x} position={[x, 0.33, z]} scale={[1, 1.35, 0.8]} castShadow><sphereGeometry args={[0.27, 14, 10]} /><meshStandardMaterial color={i ? '#d9cdb0' : '#cdb98c'} roughness={1} /></mesh>)}
        {[0, 1, 2].map((i) => <mesh key={i} position={[1.62, 0.16 + i * 0.28, 1.45]} castShadow><boxGeometry args={[0.46, 0.25, 0.34]} /><meshStandardMaterial color={['#b3201f', '#2a5d9c', '#b3201f'][i]} roughness={0.6} /></mesh>)}
        <mesh position={[2.5, 0.34, 1.1]} castShadow><capsuleGeometry args={[0.16, 0.34, 6, 16]} /><meshStandardMaterial color="#b5301f" roughness={0.45} metalness={0.3} /></mesh>
      </StaticBatch>
      {shop.eatery ? <Tables shop={shop} /> : <mesh geometry={goods()} castShadow><meshStandardMaterial map={packets()} roughness={0.45} /></mesh>}
      <mesh position={[0, 3.3, 1.42]}><planeGeometry args={[4.5, 0.78]} /><meshStandardMaterial map={board} roughness={0.5} emissive="#ffffff" emissiveMap={board} emissiveIntensity={0.18} /></mesh>
      <mesh position={[0, 3.3, 1.4]} castShadow><boxGeometry args={[4.6, 0.86, 0.03]} /><meshStandardMaterial color="#3a2b20" /></mesh>
      <mesh position={[0, 2.62, 0.1]}><sphereGeometry args={[0.05, 10, 8]} /><meshStandardMaterial color="#fff1c9" emissive="#ffdf9a" emissiveIntensity={2.2} /></mesh>
      <LampSpot position={[0, 2.35, 0.25]} color="#ffe0ad" intensity={7} distance={6.5} />
      <Suspense fallback={null}><group position={[0, 0.12, 0.22]}><Keeper shop={shop} /></group></Suspense>
    </group>
  );
}

/** The shops around the rider */
export const Shops = memo(function Shops() {
  const [near, setNear] = useState<Shop[]>([]);
  const [close, setClose] = useState<Set<string>>(new Set());
  const wait = useRef(0);
  useFrame((_, dt) => {
    wait.current -= dt;
    if (wait.current > 0) return;
    wait.current = 0.5;
    const now = SHOPS.filter((s) => Math.hypot(s.x - ride.x, s.z - ride.z) < (s.door ? 75 : 120));
    // People cost far more to draw than tables
    const by = now.filter((s) => s.door && Math.hypot(s.x - ride.x, s.z - ride.z) < 24).sort((a, b) => Math.hypot(a.x - ride.x, a.z - ride.z) - Math.hypot(b.x - ride.x, b.z - ride.z)).slice(0, 4).map((s) => s.id);
    if (by.length !== close.size || by.some((id) => !close.has(id))) setClose(new Set(by));
    if (now.length !== near.length || now.some((s, i) => s !== near[i])) setNear(now);
  });
  return <>{near.map((s) => (s.door ? <PlaceFront key={s.id} shop={s} index={SHOPS.indexOf(s)} keeper={close.has(s.id) ? <Keeper shop={s} /> : null} /> : <ShopFront key={s.id} shop={s} />))}</>;
});
