import { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { FUEL_PRICE } from '../data/kathmandu';
import { BuildingFootprint, HomeState, RoadSeg } from '../types';
import { AreaMode } from '../utils/areaMode';
import { QualityPreset } from '../utils/quality';
import { ride } from '../utils/rideState';
import { travel } from '../utils/travel';
import { findPumpSite, indexRoads } from '../utils/streets';
import { barkTexture, leafTexture, roofTileTexture, woodTexture } from '../utils/textures';
import { MeshArrays } from '../world/meshBuilder';
import { groundShadow, prepareTerrain, setTerrain, terrain } from '../world/terrain';
import { CHUNK, TILE } from '../world/valleyFormat';
import { loadCityImages, cityTextures, makeBuildingMaterial, makeContactMaterial, makeGroundMaterial } from '../world/valleyMaterials';
import { buildingsNear, forgetTile, loadChunk, loadIndex, loadRoutes, loadTile, roadsNear, valley } from '../world/valleyStore';
import { BasantapurHeritage } from './BasantapurHeritage';
import { CityServices } from './CityServices';
import { CourtyardSocial } from './CourtyardSocial';
import { crown, trunk } from './Foliage';
import { InteractiveHome } from './InteractiveHome';
import { JatraFestival } from './JatraFestival';
import { FalchaGatherings, FalchaSite } from './FalchaGatherings';
import { NewRoadGate } from './NewRoadGate';
import { PetrolPump } from './PetrolPump';
import { PhysicsProps } from './PhysicsProps';
import { DrivenCars } from './DrivenCars';
import { Shops } from './Shops';
import { SquareLife } from './SquareLife';
import { WorldSound } from './WorldSound';
import { renderStats } from './RenderPipeline';
import { StreetClutter } from './StreetClutter';
import { StreetLife } from './StreetLife';

interface Props {
  homeState: HomeState;
  shakingHands: boolean;
  quality: QualityPreset;
  /** 0 by day, up to 1 at night */
  night: number;
  wet: boolean;
  areaMode?: AreaMode;
  /** Real height of the ground; off where a match needs it flat */
  hills?: boolean;
  onNearFalcha?: (site: FalchaSite | null) => void;
  onLoaded: (roads: RoadSeg[], buildings: BuildingFootprint[]) => void;
  /** Called once, when the blocks around the rider stand */
  onReady: () => void;
}

function toGeometry(a: MeshArrays, half: number, height: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(a.nor, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(a.col, 4, true));
  g.setAttribute('lift', new THREE.BufferAttribute(a.lift, 1));
  g.setIndex(new THREE.BufferAttribute(a.idx, 1));
  // Known without looking at 60,000 points; wide enough for buildings that lean over the edge
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), Math.hypot(half * 1.42 + 45, height / 2) + 70);
  return g;
}

/** Lets the wall images load through the same Suspense boundary as everything else */
class CityImageLoader extends THREE.Loader<ImageBitmap[]> {
  load(size: string, done: (r: ImageBitmap[]) => void, _progress?: unknown, fail?: (e: unknown) => void) { loadCityImages(Number(size)).then(done, fail); }
}

interface Loaded { group: THREE.Group; trees?: Float32Array; lamps?: Float32Array }
const key = (i: number, j: number) => `${i},${j}`;
const gap = (v: number, i: number, size: number) => Math.max(i * size - v, 0, v - (i + 1) * size);

/** Adds and removes squares of the city around the camera; at most one is handed to the GPU per frame. */
function CityStream({ quality, buildings, base, ground, lines, onChange }: {
  quality: QualityPreset; buildings: THREE.Material; base: THREE.Material; ground: THREE.Material; lines: THREE.Material;
  onChange: (tiles: Map<string, Loaded>, chunks: Map<string, Loaded>) => void;
}) {
  const root = useRef<THREE.Group>(null);
  const state = useRef({ tiles: new Map<string, Loaded>(), chunks: new Map<string, Loaded>(), busy: new Set<string>(), ready: [] as (() => void)[], alive: true });
  const mats = useRef({ buildings, base, ground, lines });
  mats.current = { buildings, base, ground, lines };
  const changed = useRef(onChange);
  changed.current = onChange;

  useEffect(() => {
    const s = state.current;
    s.alive = true;
    return () => {
      s.alive = false;
      for (const [k, t] of s.tiles) { dispose(t); const [i, j] = k.split(',').map(Number); forgetTile(i, j); }
      for (const c of s.chunks.values()) dispose(c);
      s.tiles.clear(); s.chunks.clear(); s.ready.length = 0;
    };
  }, []);

  const dispose = (l: Loaded) => { l.group.removeFromParent(); l.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); };
  const mesh = (a: MeshArrays, mat: THREE.Material, half: number, height: number, order: number, shadow: boolean) => {
    const m = new THREE.Mesh(toGeometry(a, half, height), mat);
    m.renderOrder = order;
    m.castShadow = shadow;
    if (shadow) m.customDepthMaterial = groundShadow();
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  };

  useFrame(({ camera }) => {
    const s = state.current;
    const parent = root.current;
    if (!parent) return;
    const job = s.ready.shift();
    if (job) { job(); changed.current(s.tiles, s.chunks); }

    const { x, z } = camera.position;
    const sweep = (size: number, reach: number, have: Map<string, Loaded>, tag: string, max: number, load: (i: number, j: number) => Promise<(() => Loaded) | null>, drop: (i: number, j: number) => void) => {
      let nearest: [number, number, number] | null = null;
      for (let i = Math.floor((x - reach) / size); i <= Math.floor((x + reach) / size); i++) for (let j = Math.floor((z - reach) / size); j <= Math.floor((z + reach) / size); j++) {
        const d = Math.hypot(gap(x, i, size), gap(z, j, size));
        if (d < reach && !have.has(key(i, j)) && !s.busy.has(tag + key(i, j)) && (!nearest || d < nearest[2])) nearest = [i, j, d];
      }
      let running = 0;
      for (const b of s.busy) if (b.startsWith(tag)) running++;
      if (nearest && running < max) {
        const [i, j] = nearest;
        const k = key(i, j);
        s.busy.add(tag + k);
        load(i, j).then((make) => {
          if (!s.alive) { drop(i, j); return; }
          s.ready.push(() => {
            s.busy.delete(tag + k);
            if (!make) return;
            const l = make();
            l.group.position.set((i + 0.5) * size, 0, (j + 0.5) * size);
            l.group.updateMatrixWorld(true);
            parent.add(l.group);
            have.set(k, l);
          });
        });
      }
      for (const [k, l] of have) {
        const [i, j] = k.split(',').map(Number);
        if (Math.hypot(gap(x, i, size), gap(z, j, size)) < reach + size * 0.6) continue;
        dispose(l);
        have.delete(k);
        drop(i, j);
        changed.current(s.tiles, s.chunks);
      }
    };
    sweep(TILE, quality.viewDistance, s.tiles, 't', 3, (i, j) => loadTile(i, j).then((t) => t && (() => {
      const group = new THREE.Group();
      const m = mats.current;
      if (t.base.idx.length) group.add(mesh(t.base, m.base, TILE / 2, 1, -4.5, false));
      if (t.areas.idx.length) group.add(mesh(t.areas, m.ground, TILE / 2, 1, -4, false));
      if (t.lines.idx.length) group.add(mesh(t.lines, m.lines, TILE / 2, 1, -3, false));
      if (t.contact.idx.length) { const shade = mesh(t.contact, contactMat(), TILE / 2, 1, -2, false); group.add(shade); }
      if (t.buildings.idx.length) group.add(mesh(t.buildings, m.buildings, TILE / 2, 70, 0, true));
      return { group, trees: t.trees };
    })), forgetTile);
    sweep(CHUNK, quality.detailDistance, s.chunks, 'c', 2, (i, j) => loadChunk(i, j).then((c) => c && (() => {
      const group = new THREE.Group();
      if (c.mesh.idx.length) group.add(mesh(c.mesh, mats.current.buildings, CHUNK / 2, 30, 0, true));
      return { group, lamps: c.lamps };
    })), () => {});
  });
  return <group ref={root} name="valley-tiles" />;
}

let contact: THREE.Material | null = null;
const contactMat = () => (contact ??= makeContactMaterial());

/** Instances gathered from all loaded squares into one draw call */
function useInstances(capacity: number) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => { if (ref.current) { ref.current.count = 0; } }, [capacity]);
  return ref;
}

interface Pictures { maps: THREE.Texture[]; images: ImageBitmap[]; size: number }
const GROUND_MAPS = ['/assets/paving_diff.jpg', '/assets/paving_norm.jpg', '/assets/brick_diff.jpg', '/assets/brick_norm.jpg', '/assets/asphalt_diff.jpg', '/assets/asphalt_norm.jpg', '/assets/city/pave_wall.jpg'];

function LoadPictures({ size, anisotropy, onDone }: { size: number; anisotropy: number; onDone: (p: Pictures) => void }) {
  const maps = useTexture(GROUND_MAPS);
  // Before any effect runs: useTexture sends the pictures to the graphics card in one, and wrapping is fixed then
  useMemo(() => maps.forEach((t, i) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 1);
    t.anisotropy = anisotropy;
    if (i % 2 === 0) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
  }), [maps, anisotropy]);
  const images = useLoader(CityImageLoader, String(size));
  useEffect(() => { let on = true; prepareTerrain().finally(() => { if (on) onDone({ maps, images, size }); }); return () => { on = false; }; }, [maps, images, size, onDone]);
  return null;
}

function ValleyInner({ homeState, shakingHands, quality, night, wet, areaMode = 'busy', hills = true, onNearFalcha, onLoaded, onReady, pictures }: Props & { pictures: Pictures }) {
  const [paving, pavingN, brick, brickN, asphalt, asphaltN, lane] = pictures.maps;
  const tile = useMemo(roofTileTexture, []);
  const wood = useMemo(woodTexture, []);

  const uniforms = useRef({ night: { value: 0 }, wet: { value: 0 }, flow: { value: 0 } }).current;
  uniforms.night.value = night;
  uniforms.wet.value = wet ? 1 : 0;
  const gl = useThree((t) => t.gl);
  const textures = useMemo(() => cityTextures(gl, pictures.images, pictures.size), [gl, pictures]);
  const wallMat = useMemo(() => makeBuildingMaterial(textures, uniforms, pictures.size > 512), [textures, uniforms, pictures.size]);
  const grounds = useMemo(() => { const t = { asphalt, asphaltN, paving, pavingN, brick: lane }; return { plane: makeGroundMaterial(t, uniforms, 'plane'), base: makeGroundMaterial(t, uniforms, 'base'), layer: makeGroundMaterial(t, uniforms, 'layer') }; }, [asphalt, asphaltN, paving, pavingN, lane, uniforms]);

  // Open ground that travels with the camera; its pattern stays fixed to the world
  const plane = useMemo(() => {
    // Same 25 m cells and the same diagonals as the ground itself
    const N = 108, g = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) pos.push((i - N / 2) * 25, 0, (j - N / 2) * 25);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const q = i * (N + 1) + j; if (Math.hypot(i - N / 2, j - N / 2) < N / 2) idx.push(q, q + 1, q + N + 2, q, q + N + 2, q + N + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    const n = g.attributes.position.count;
    const c = new Uint8Array(n * 4).fill(255);
    for (let i = 0; i < n; i++) c[i * 4 + 3] = 20;
    g.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
    return g;
  }, []);
  const planeRef = useRef<THREE.Mesh>(null);

  const [near, setNear] = useState<{ roads: RoadSeg[]; buildings: BuildingFootprint[] }>({ roads: [], buildings: [] });
  const [core, setCore] = useState<{ roads: RoadSeg[]; pump: { x: number; z: number; rot: number } | null }>({ roads: [], pump: null });
  const [pump, setPump] = useState<{ x: number; z: number; rot: number } | null>(null);
  const squares = useRef<{ tiles: Map<string, Loaded>; chunks: Map<string, Loaded>; dirty: boolean }>({ tiles: new Map(), chunks: new Map(), dirty: false });
  const at = useRef({ x: Infinity, z: Infinity, count: 0 });
  useEffect(() => { loadIndex(); loadRoutes(); }, []);

  const trunks = useInstances(quality.trees);
  const crowns = useInstances(quality.trees);
  const pools = useInstances(160);
  const tree = useMemo(() => ({ leaf: leafTexture(), bark: barkTexture(), crown: crown(26, 1.9, 0.82, 4.3, 2.5, 8), trunk: trunk() }), []);
  useEffect(() => () => { tree.leaf.dispose(); tree.bark.dispose(); tree.crown.dispose(); tree.trunk.dispose(); }, [tree]);
  const glow = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,196,120,.8)'); g.addColorStop(0.5, 'rgba(255,170,90,.25)'); g.addColorStop(1, 'rgba(255,160,80,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }, []);
  const coreRef = useRef(core);
  coreRef.current = core;

  const scatter = (x: number, z: number) => {
    const o = new THREE.Object3D();
    const list: [number, number, number, number][] = [];
    for (const t of squares.current.tiles.values()) if (t.trees) for (let k = 0; k < t.trees.length; k += 3) { const d = Math.hypot(t.trees[k] - x, t.trees[k + 1] - z); if (d < 340) list.push([t.trees[k], t.trees[k + 1], t.trees[k + 2], d]); }
    if (list.length > quality.trees) { list.sort((a, b) => a[3] - b[3]); list.length = quality.trees; }
    if (trunks.current && crowns.current) {
      list.forEach(([tx, tz, s], i) => {
        o.position.set(tx, 0, tz);
        o.rotation.y = (tx * 7.3 + tz * 3.1) % 6.28;
        o.scale.set(s, s * (0.9 + (Math.abs(tx * 3.7) % 0.3)), s);
        o.updateMatrix();
        trunks.current!.setMatrixAt(i, o.matrix);
        crowns.current!.setMatrixAt(i, o.matrix);
      });
      for (const m of [trunks.current, crowns.current]) { m.count = list.length; m.instanceMatrix.needsUpdate = true; }
    }
    if (pools.current) {
      let n = 0;
      for (const c of squares.current.chunks.values()) if (c.lamps) for (let k = 0; k < c.lamps.length && n < 160; k += 2) pools.current.setMatrixAt(n++, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(c.lamps[k], 0.045, c.lamps[k + 1]));
      pools.current.count = n;
      pools.current.instanceMatrix.needsUpdate = true;
    }
  };

  const clock = useRef(0);
  const ready = useRef(false);
  // Once the player has moved, and again just before the ground is drawn: a frame late would make it tremble
  const level = () => { const at = terrain.follow ?? ride; setTerrain(hills, at.x, at.z); };
  useFrame(level);
  useEffect(() => () => setTerrain(false, 0, 0), []);
  useFrame(({ camera }, dt) => {
    if (planeRef.current) planeRef.current.position.set(Math.round(camera.position.x / 25) * 25, 0, Math.round(camera.position.z / 25) * 25);
    uniforms.flow.value = (uniforms.flow.value + Math.min(dt, 0.05)) % 600;
    clock.current += dt;
    if (clock.current < 0.2) return;
    clock.current = 0;
    const sq = squares.current;
    const around = () => { const near = [-120, 0, 120]; return near.every((a) => near.every((b) => sq.tiles.has(key(Math.floor((ride.x + a) / TILE), Math.floor((ride.z + b) / TILE))))); };
    if (!ready.current) {
      ready.current = renderStats.shadersReady && around();
      if (ready.current) onReady();
    }
    // The picture stays covered after a jump until the streets there stand
    if (travel.landed && travel.spot && Math.hypot(ride.x - travel.spot.x, ride.z - travel.spot.z) < 40 && around()) travel.landed();
    const moved = Math.hypot(ride.x - at.current.x, ride.z - at.current.z);
    if (!sq.dirty && moved < 55) return;
    const fresh = sq.dirty;
    sq.dirty = false;
    at.current = { x: ride.x, z: ride.z, count: sq.tiles.size };
    scatter(camera.position.x, camera.position.z);
    const roads = roadsNear(ride.x, ride.z, 330);
    const buildings = buildingsNear(ride.x, ride.z, 150);
    indexRoads(roads);
    setNear({ roads, buildings });
    onLoaded(roads, buildings);
    // The square's own clutter and filling station are laid out once, when its streets arrive
    if (fresh && !coreRef.current.roads.length && Math.hypot(ride.x, ride.z) < 400 && ['0,0', '-1,0', '0,-1', '-1,-1'].every((k) => sq.tiles.has(k))) {
      const r = roadsNear(0, 0, 210);
      setCore({ roads: r, pump: findPumpSite(r, buildingsNear(0, 0, 210)) });
    }
    // Nearest petrol station: a real one from the map, or the one by the square
    let best = coreRef.current.pump;
    let d = best ? Math.hypot(best.x - ride.x, best.z - ride.z) : 420;
    for (const [x, z] of valley.fuel) {
      const q = Math.hypot(x - ride.x, z - ride.z);
      if (q >= Math.min(d, 420)) continue;
      let to = Infinity;
      let rot = 0;
      for (const s of roads) {
        const sx = Math.sin(s.rotY), sz = Math.cos(s.rotY), t = Math.max(-s.len / 2, Math.min(s.len / 2, (x - s.x) * sx + (z - s.z) * sz)), dx = s.x + sx * t - x, dz = s.z + sz * t - z;
        if (s.drivable && Math.hypot(dx, dz) < to) { to = Math.hypot(dx, dz); rot = Math.atan2(dx, dz); }
      }
      d = q;
      best = { x, z, rot };
    }
    ride.pump = best;
    setPump((p) => (p?.x === best?.x && p?.z === best?.z && p?.rot === best?.rot ? p : best));
  });

  return (
    <group>
      <RigidBody type="fixed" colliders={false}><CuboidCollider args={[1200, 0.2, 1200]} position={[0, -0.2, 0]} /></RigidBody>
      <mesh ref={planeRef} geometry={plane} material={grounds.plane} renderOrder={-5} receiveShadow frustumCulled={false} onBeforeRender={level} />
      <CityStream quality={quality} buildings={wallMat} base={grounds.base} ground={grounds.layer} lines={grounds.layer} onChange={(tiles, chunks) => { squares.current = { tiles, chunks, dirty: true }; }} />

      <instancedMesh key={`t${quality.trees}`} ref={trunks} args={[tree.trunk, undefined, quality.trees]} frustumCulled={false} castShadow><meshStandardMaterial map={tree.bark} color="#c9b8a4" roughness={0.95} /></instancedMesh>
      <instancedMesh key={`c${quality.trees}`} ref={crowns} args={[tree.crown, undefined, quality.trees]} frustumCulled={false} castShadow receiveShadow>
        <meshStandardMaterial map={tree.leaf} alphaTest={0.45} side={THREE.DoubleSide} vertexColors roughness={0.85} envMapIntensity={0.5} />
      </instancedMesh>
      <instancedMesh ref={pools} args={[undefined, undefined, 160]} frustumCulled={false} visible={night > 0}>
        <planeGeometry args={[13, 13]} />
        <meshBasicMaterial map={glow} transparent opacity={0.42 * night} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      <InteractiveHome homeState={homeState} brickDiff={brick} brickNorm={brickN} tile={tile} />
      <Suspense fallback={null}><CourtyardSocial shakingHands={shakingHands} /></Suspense>
      <StreetClutter roads={core.roads} trees={NO_TREES} />
      {pump && <PetrolPump key={`${pump.x},${pump.z}`} {...pump} price={FUEL_PRICE} night={night} />}
      <PhysicsProps />
      <CityServices />
      <SquareLife />
      <WorldSound night={night} areaMode={areaMode} />
      <Shops />
      <DrivenCars />
      <NewRoadGate />
      <BasantapurHeritage brickDiff={brick} brickNorm={brickN} tile={tile} wood={wood} />
      <JatraFestival active={areaMode === 'jatra'} night={night} valleyMap />
      <Suspense fallback={null}>
        <FalchaGatherings valleyMap onNearChange={onNearFalcha} />
      </Suspense>
      <Suspense fallback={null}>
        <StreetLife roads={near.roads} buildings={near.buildings} people={quality.pedestrians} vehicles={quality.vehicles} night={night} areaMode={areaMode} />
      </Suspense>
    </group>
  );
}
const NO_TREES: [number, number][] = [];

/** The whole Kathmandu Valley, streamed in around the player. Map data (c) OpenStreetMap contributors. */
export const ValleyWorld = memo(function ValleyWorld(props: Props) {
  // React restarts whatever it builds after a Suspense pause each time the HUD updates, and the city is a lot
  // to start over. So only the loading waits in Suspense; the city itself then mounts in one go.
  const [pictures, setPictures] = useState<Pictures | null>(null);
  return (
    <>
      <Suspense fallback={null}><LoadPictures size={props.quality.citySheet} anisotropy={props.quality.anisotropy} onDone={setPictures} /></Suspense>
      {pictures && <Suspense fallback={null}><ValleyInner {...props} pictures={pictures} /></Suspense>}
    </>
  );
});
