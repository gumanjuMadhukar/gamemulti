import { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Animal, Beast } from '../models/Animals';
import { LocalPerson } from '../models/Characters';
import { isLoaded, loadPerson, Move, Person, Who } from '../models/people';
import { ride } from '../utils/rideState';
import { NAMES, townspeople } from '../utils/talkState';
import { getPagodaMetrics, PAGODA_SPECS } from '../world/monuments';

interface Square {
  id: string; x: number; z: number;
  pigeons: [number, number, number, number][];
  flags: [number, number, number, number, number, number][];
  banners: [number, number][];
  animals: [Beast, number, number, number, number][];
  people: [Who, Move, number, number, number, number?][];
  guards?: string;
}
/** What makes each old square feel lived in. Positions are in world metres, on open ground checked against the map. */
export const SQUARES: Square[] = [
  {
    id: 'taumadhi', x: 12072, z: 3672, guards: 'nyatapola',
    pigeons: [[12070, 3680, 5, 26], [12060, 3660, 3, 12]],
    flags: [[12049, 9, 3686, 12081, 11, 3690], [12046, 9, 3668, 12060, 10, 3658]],
    banners: [[12066.5, 3661.5], [12072.8, 3659.5], [12084, 3668]],
    animals: [['dog', 12057, 3682, 0.6, 5], ['goat', 12077.5, 3686, 2.1, 0], ['hen', 12080, 3690, 0, 2], ['rooster', 12078, 3691, 0, 2.5]],
    people: [['aama', 'talk', 12074, 3676, 1.2], ['sita', 'nod', 12075.1, 3676.5, -1.9], ['uncle', 'sit', 12068.4, 3664.1, 2.7, 0.5], ['elder', 'talk2', 12066.9, 3664.6, 2.9], ['student', 'photo', 12076, 3668, -2.9], ['gita', 'phone', 12065, 3684, 0.4], ['kiran', 'laugh', 12058.2, 3677.6, 1], ['hari', 'talkBig', 12059.3, 3678.2, -1.9]]
  },
  {
    id: 'patan', x: 1812, z: 3415,
    pigeons: [[1810, 3415, 5, 24]],
    flags: [[1794, 9, 3408, 1826, 10, 3398]],
    banners: [[1796, 3410], [1803, 3404]],
    animals: [['dog2', 1822, 3424, 1, 4]],
    people: [['elder', 'talk', 1806, 3421, 1.4], ['uncle', 'nod', 1807.2, 3421.3, -1.8], ['maya', 'photo', 1805, 3411, -2.2], ['rekha', 'look', 1821, 3409, 2]]
  },
  {
    id: 'boudha', x: 5446, z: -1876,
    pigeons: [[5450, -1877, 7, 34]],
    flags: [],
    banners: [],
    animals: [['dog', 5438, -1876, 2, 4]],
    people: [['aama', 'walk', 5440, -1873, 1.5], ['elder', 'idle', 5456, -1880, 3], ['sita', 'phone', 5461, -1874, -2]]
  },
  {
    id: 'basantapur', x: 0, z: 0,
    pigeons: [[-3, -5, 5, 26]],
    flags: [],
    banners: [],
    animals: [['hen', -11, 9, 0, 2], ['goat', -16, 9, 1, 0]],
    people: [['student', 'photo', 5, -3, -2.6], ['gita', 'talk', 3, 15, 0.5], ['maya', 'nod', 3.9, 16, -2.5]]
  }
];

const STONE = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
/** Dark in the folds and on the undersides, pale where rain and hands have polished it */
function weather(g: THREE.BufferGeometry, tone: string) {
  const n = g.attributes.normal;
  const p = g.attributes.position;
  const c = new THREE.Color(tone);
  const out = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const spots = Math.sin(p.getX(i) * 31) * Math.sin(p.getY(i) * 27) * Math.sin(p.getZ(i) * 29);
    const k = 0.72 + n.getY(i) * 0.24 + spots * 0.12;
    out[i * 3] = c.r * k; out[i * 3 + 1] = c.g * k; out[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}
const plain = (g: THREE.BufferGeometry) => {
  const q = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(q.attributes)) if (k !== 'position') q.deleteAttribute(k);
  q.computeVertexNormals();
  return q;
};

/** A figure carved in the pose of a living person */
function carve(who: Who, move: Move, at: number) {
  const p = new Person(who, { shadow: false });
  p.play(move, { fade: 0 });
  p.update(at);
  p.group.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  const v = new THREE.Vector3();
  p.group.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const src = m.geometry.attributes.position;
    const pos = new Float32Array(src.count * 3);
    for (let i = 0; i < src.count; i++) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); v.toArray(pos, i * 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(m.geometry.index);
    parts.push(g);
  });
  p.dispose();
  const g = mergeGeometries(parts.map((q) => { const s = q.index ? q : q; s.computeVertexNormals(); return s; }));
  return g;
}

/** Nyatapola's five pairs: wrestlers, elephants, lions, griffins and goddesses, each ten times as strong as the last */
function Guardians({ id }: { id: string }) {
  for (const w of ['elder', 'sita'] as Who[]) if (!isLoaded(w)) throw loadPerson(w);
  const elephant = useGLTF('/assets/statues/elephant.glb');
  const lion = useGLTF('/assets/statues/lion.glb');
  const beast = useGLTF('/assets/animals/dog2.glb');
  const mesh = useMemo(() => {
    const first = (o: THREE.Object3D) => { let m: THREE.Mesh | null = null; o.traverse((q) => { if (!m && (q as THREE.Mesh).isMesh) m = q as THREE.Mesh; }); return m! as THREE.Mesh; };
    const body = plain(first(elephant.scene).geometry);
    const mane = plain(first(lion.scene).geometry);
    const dog = first(beast.scene);
    dog.updateWorldMatrix(true, false);
    const torso = plain(dog.geometry).applyMatrix4(dog.matrixWorld);
    torso.computeBoundingBox();
    const size = torso.boundingBox!.getSize(new THREE.Vector3());
    torso.translate(0, -torso.boundingBox!.min.y, -(torso.boundingBox!.min.z + torso.boundingBox!.max.z) / 2).scale(1.25 / size.y, 1.25 / size.y, 1.25 / size.y).scale(1.25, 1, 1);
    const cat = (horn: boolean) => {
      const list = [torso.clone(), mane.clone().scale(1, 1, 1).translate(0, 0.86, 0.62)];
      if (horn) for (const s of [-1, 1]) {
        list.push(plain(new THREE.ConeGeometry(0.06, 0.5, 7)).rotateZ(s * -0.5).translate(s * 0.2, 1.95, 0.6));
        const wing = new THREE.SphereGeometry(0.5, 10, 8).scale(0.12, 0.75, 1).rotateX(-0.5).translate(s * 0.34, 1.35, -0.1);
        list.push(plain(wing));
      }
      return mergeGeometries(list);
    };
    const human = (g: THREE.BufferGeometry) => plain(g);
    const kinds = [
      human(carve('elder', 'crouch', 1)).scale(1.55, 1.55, 1.55),
      body.clone().rotateY(Math.PI / 2).scale(1.75, 1.75, 1.75),
      cat(false), cat(true),
      human(carve('sita', 'idle', 1)).scale(1.02, 1.02, 1.02)
    ];
    for (const g of kinds) g.computeVertexNormals();
    const spec = PAGODA_SPECS.find((q) => q.id === id)!;
    const { plinths, ph, foot, head, sw } = getPagodaMetrics(spec);
    const placed: THREE.BufferGeometry[] = [];
    for (let i = 1; i <= plinths; i++) for (const side of [-1, 1]) {
      const d = foot + (head - foot) * ((i - 0.35) / plinths);
      const g = weather(kinds[i - 1].clone(), ['#a89c88', '#9a9184', '#aa9a80', '#958b7c', '#b0a594'][i - 1]);
      g.translate(side * (sw / 2 + 0.78), (i - 1) * ph + ph * 0.7 + 0.14, d);
      placed.push(g);
    }
    const all = mergeGeometries(placed).rotateY(spec.rot ?? 0);
    return { all, x: spec.x, z: spec.z };
  }, [elephant, lion, beast, id]);
  const mat = useMemo(STONE, []);
  useEffect(() => () => { mesh.all.dispose(); mat.dispose(); }, [mesh, mat]);
  return <mesh geometry={mesh.all} material={mat} position={[mesh.x, 0, mesh.z]} castShadow receiveShadow />;
}

const clock = { value: 0 };
/** Pigeons that peck about, burst into the air when somebody comes close, circle and settle again */
function Pigeons({ x, z, spread, count }: { x: number; z: number; spread: number; count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { geo, mat } = useMemo(() => {
    const c = (hex: string) => new THREE.Color(hex);
    const part = (g: THREE.BufferGeometry, hex: string, wing = 0) => {
      const q = g.index ? g.toNonIndexed() : g;
      q.deleteAttribute('uv');
      const n = q.attributes.position.count;
      const col = new Float32Array(n * 3), w = new Float32Array(n).fill(wing), k = c(hex);
      for (let i = 0; i < n; i++) k.toArray(col, i * 3);
      q.setAttribute('color', new THREE.BufferAttribute(col, 3));
      q.setAttribute('wing', new THREE.BufferAttribute(w, 1));
      return q;
    };
    const wing = (s: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.03, 0.07, s * 0.3, 0.03, 0, 0, 0.03, -0.08, s * 0.3, 0.03, 0, s * 0.17, 0.03, -0.11, 0, 0.03, -0.08], 3)); g.computeVertexNormals(); return part(g, '#87909b', s); };
    const geo = mergeGeometries([
      part(new THREE.SphereGeometry(0.075, 8, 6).scale(0.85, 0.85, 1.7), '#7d8794'),
      part(new THREE.SphereGeometry(0.04, 7, 5).translate(0, 0.085, 0.13), '#4c5f66'),
      part(new THREE.SphereGeometry(0.045, 6, 5).scale(1, 1.3, 1).translate(0, 0.045, 0.1), '#5f7d74'),
      part(new THREE.ConeGeometry(0.012, 0.035, 4).rotateX(Math.PI / 2).translate(0, 0.082, 0.18), '#2b2b2b'),
      part(new THREE.BoxGeometry(0.07, 0.012, 0.12).translate(0, 0, -0.16), '#5d6672'),
      wing(-1), wing(1)
    ]);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.now = clock;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float wing;\nattribute float flying;\nuniform float now;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (wing != 0.) {
            float a = sin(now * 26. + float(gl_InstanceID) * 2.1) * .95 + .2, r = abs(transformed.x);
            vec3 out3 = vec3(wing * r * cos(a), transformed.y + r * sin(a), transformed.z);
            vec3 in3 = vec3(wing * (.062 + r * .05), transformed.y - r * .08, transformed.z * 1.1 - r * .34);
            transformed = mix(in3, out3, flying);
          }`);
    };
    return { geo, mat };
  }, []);
  const flock = useMemo(() => Array.from({ length: count }, (_, i) => {
    const a = i * 2.4, r = Math.sqrt((i + 0.5) / count) * spread;
    return { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, y: 0, yaw: a * 3.1, up: 0, delay: 0, a, r: 5 + (i % 7) * 1.1, v: 0.9 + (i % 5) * 0.09 };
  }), [x, z, spread, count]);
  const flying = useMemo(() => new THREE.InstancedBufferAttribute(new Float32Array(count), 1), [count]);
  useEffect(() => { geo.setAttribute('flying', flying); return () => { geo.dispose(); mat.dispose(); }; }, [geo, mat, flying]);
  const o = useMemo(() => new THREE.Object3D(), []);
  const air = useRef(0);
  useFrame((_, raw) => {
    const m = ref.current;
    if (!m) return;
    const dt = Math.min(raw, 0.05);
    clock.value += dt;
    const near = Math.hypot(ride.x - x, ride.z - z);
    m.visible = near < 130;
    if (!m.visible) return;
    if (air.current <= 0 && near < spread + 3.5 && flock.some((b) => Math.hypot(ride.x - b.x, ride.z - b.z) < 3.4)) { air.current = 11; flock.forEach((b) => { b.delay = Math.hypot(ride.x - b.x, ride.z - b.z) * 0.06; }); }
    // They come down again once the coast is clear
    if (air.current > 0 && (air.current > 3 || near > spread + 5)) air.current -= dt;
    flock.forEach((b, i) => {
      b.delay = Math.max(0, b.delay - dt);
      const aloft = air.current > 2.6 - (i % 5) * 0.35 && b.delay === 0;
      b.up = THREE.MathUtils.damp(b.up, aloft ? 1 : 0, aloft ? 1.5 : 1.1, dt);
      b.a += dt * b.v * (b.up > 0.05 ? 1 : 0);
      const cx = x + Math.cos(b.a) * b.r * 1.7, cz = z + Math.sin(b.a) * b.r * 1.7, k = b.up * b.up * (3 - 2 * b.up);
      const t = clock.value * 0.7 + i * 5.1;
      const peck = b.up < 0.02 && Math.sin(t * 2.3) > 0.2 ? Math.abs(Math.sin(t * 8)) * 0.7 : 0;
      if (b.up < 0.02 && Math.sin(t) > 0.93) { b.x += Math.sin(b.yaw) * dt * 0.5; b.z += Math.cos(b.yaw) * dt * 0.5; b.yaw += dt * Math.sin(i + t) * 2; if (Math.hypot(b.x - x, b.z - z) > spread) b.yaw = Math.atan2(x - b.x, z - b.z); }
      o.position.set(b.x + (cx - b.x) * k, 0.1 + k * (8 + (i % 6) * 0.8) + Math.sin(t * 3) * 0.3 * k, b.z + (cz - b.z) * k);
      o.rotation.set(peck, k > 0.05 ? Math.atan2(-Math.sin(b.a), Math.cos(b.a)) : b.yaw, 0, 'YXZ');
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      flying.setX(i, THREE.MathUtils.clamp(b.up * 9, 0, 1));
    });
    m.instanceMatrix.needsUpdate = true;
    flying.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} castShadow />;
}

const COLOURS = ['#2f5597', '#f0ece2', '#b02a26', '#2f7a4a', '#dba92c'];
/** Strings of prayer flags and tall temple banners, all in one draw call and moved by the wind in the shader */
function Cloth({ flags, banners }: { flags: Square['flags']; banners: Square['banners'] }) {
  const { geo, mat } = useMemo(() => {
    const pos: number[] = [], col: number[] = [], sway: number[] = [], idx: number[] = [];
    const quad = (p: number[][], hex: string, s: number[]) => { const c = new THREE.Color(hex), n = pos.length / 3; p.forEach((v, i) => { pos.push(...v); c.toArray(col, col.length); sway.push(s[i]); }); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    for (const [x0, y0, z0, x1, y1, z1] of flags) {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 0.5), dx = (x1 - x0) / len, dz = (z1 - z0) / len;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * len * 0.07;
        quad([[x - dx * 0.19, y - 0.4, z - dz * 0.19], [x + dx * 0.19, y - 0.4, z + dz * 0.19], [x + dx * 0.19, y, z + dz * 0.19], [x - dx * 0.19, y, z - dz * 0.19]], COLOURS[i % 5], [1, 1, 0, 0]);
        quad([[x - dx * 0.25, y - 0.012, z - dz * 0.25], [x + dx * 0.25, y - 0.012, z + dz * 0.25], [x + dx * 0.25, y + 0.012, z + dz * 0.25], [x - dx * 0.25, y + 0.012, z - dz * 0.25]], '#3a332c', [0, 0, 0, 0]);
      }
    }
    for (const [x, z] of banners) for (let k = 0; k < 14; k++) {
      const y = 7.2 - k * 0.42, w = 0.42 - k * 0.008, band = k % 7 === 3;
      quad([[x + 0.06, y - 0.42, z], [x + 0.06 + w, y - 0.42, z], [x + 0.06 + w, y, z], [x + 0.06, y, z]], band ? '#dba92c' : '#b3201f', [0, 0.3 + k * 0.14, 0.16 + k * 0.14, 0]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.now = clock;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway;\nuniform float now;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float gust = sin(now * 1.7 + position.x * .35 + position.z * .3) * .5 + .7;
          transformed.z += sway * sin(now * 4.3 + position.x * 2.3 + position.y * 1.4) * .13 * gust;
          transformed.x += sway * cos(now * 3.1 + position.z * 2.1) * .06 * gust;`);
    };
    return { geo, mat };
  }, [flags, banners]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  return (
    <>
      <mesh geometry={geo} material={mat} castShadow frustumCulled={false} />
      {banners.map(([x, z]) => <mesh key={`${x}`} position={[x, 3.7, z]} castShadow><cylinderGeometry args={[0.035, 0.05, 7.4, 6]} /><meshStandardMaterial color="#b98d3a" metalness={0.5} roughness={0.45} /></mesh>)}
    </>
  );
}

function SquareScene({ s }: { s: Square }) {
  // Those standing on the ground can be talked to
  useEffect(() => {
    const here = s.people.filter((p) => !p[5] && NAMES[p[0]]).map(([who, , x, z]) => ({ name: NAMES[who]!, x, z, place: s.id }));
    here.forEach((p) => townspeople.add(p));
    return () => here.forEach((p) => townspeople.delete(p));
  }, [s]);
  return (
    <group>
      {s.guards && <Suspense fallback={null}><Guardians id={s.guards} /></Suspense>}
      {s.pigeons.map(([x, z, r, n]) => <Pigeons key={`${x}${z}`} x={x} z={z} spread={r} count={n} />)}
      <Cloth flags={s.flags} banners={s.banners} />
      {s.animals.map(([kind, x, z, yaw, roam]) => <Animal key={`${kind}${x}`} kind={kind} x={x} z={z} yaw={yaw} roam={roam} habit={kind === 'hen' || kind === 'rooster' ? 'peck' : 'graze'} />)}
      {s.people.map(([who, move, x, z, yaw, y], i) => (
        <group key={`${who}${x}`} position={[x, y ?? 0, z]} rotation={[0, yaw, 0]}><LocalPerson who={who} move={move} phase={i * 1.7} variant={i * 5 + 2} outfit={i % 4} /></group>
      ))}
    </group>
  );
}

/** Mounts the details of a square only while the rider is near it */
export const SquareLife = memo(function SquareLife() {
  const [id, setId] = useState('');
  const wait = useRef(0);
  useFrame((_, dt) => {
    wait.current -= dt;
    if (wait.current > 0) return;
    wait.current = 0.5;
    const near = SQUARES.find((s) => Math.hypot(s.x - ride.x, s.z - ride.z) < (s.id === id ? 210 : 170));
    if ((near?.id ?? '') !== id) setId(near?.id ?? '');
  });
  const s = SQUARES.find((q) => q.id === id);
  return s ? <SquareScene key={s.id} s={s} /> : null;
});
