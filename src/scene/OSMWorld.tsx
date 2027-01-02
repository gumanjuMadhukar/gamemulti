import { memo, Suspense, useEffect, useMemo, useState } from 'react';
import { useTexture } from '@react-three/drei';
import { RigidBody, CuboidCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { CityId, NEPAL_CITIES } from '../data/cities';
import { FUEL_PRICE } from '../data/kathmandu';
import { BuildingFootprint, HomeState, RoadSeg } from '../types';
import { AreaMode } from '../utils/areaMode';
import { StreetLife } from './StreetLife';
import { InteractiveHome } from './InteractiveHome';
import { JatraFestival } from './JatraFestival';
import { FalchaGatherings, FalchaSite } from './FalchaGatherings';
import { CourtyardSocial } from './CourtyardSocial';
import { BasantapurHeritage } from './BasantapurHeritage';
import { NyatapolaTemple } from './NyatapolaTemple';
import { StreetClutter } from './StreetClutter';
import { DrivenCars } from './DrivenCars';
import { PhysicsProps } from './PhysicsProps';
import { CityServices } from './CityServices';
import { NewRoadGate } from './NewRoadGate';
import { PetrolPump } from './PetrolPump';
import { CityBuildings, CityRoads } from './CityBuildings';
import { StaticBatch } from './StaticBatch';
import { hitsBuilding, hitsMonument } from '../utils/collision';
import { CityMap, compactOsm, roadSegments } from '../utils/osm';
import { ride } from '../utils/rideState';
import { findPumpSite, indexRoads } from '../utils/streets';
import { QualityPreset } from '../utils/quality';
import { roofTileTexture, woodTexture } from '../utils/textures';

/** Breaks up texture repetition with large soft stains, and fades old paving to packed earth away from the square. */
function weatherGround(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xy;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec2 vGround;
      float gh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      float gm = gn(vGround * .11) * .55 + gn(vGround * .43) * .3 + gn(vGround * 1.7) * .15;
      diffuseColor.rgb *= mix(.62, 1.22, gm);
      float earth = smoothstep(48., 85., length(vGround) + gm * 34.) * .62;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.29, .235, .17) * mix(.8, 1.15, gm), earth);`);
}

const poolTexture = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,196,120,.8)');
  g.addColorStop(0.5, 'rgba(255,170,90,.25)');
  g.addColorStop(1, 'rgba(255,160,80,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};

const SQUARE_LAMPS: [number, number][] = [[-2, 5], [8, 5], [-13, 12], [20, 1]];

/** Street lamps. After dark each one lays a soft additive pool of light instead of a costly real light. */
function StreetLamps({ roads, buildings, night }: { roads: RoadSeg[]; buildings: BuildingFootprint[]; night: number }) {
  const spots = useMemo(() => roads
    .filter((s, i) => i % 9 === 0 && s.len > 8)
    .map((s) => ({ x: s.x + Math.cos(s.rotY) * (s.width * 0.6), z: s.z - Math.sin(s.rotY) * (s.width * 0.6), rot: s.rotY }))
    .filter((p) => !hitsBuilding(p.x, p.z, buildings, 0.2) && !hitsMonument(p.x, p.z)), [roads, buildings]);
  const pool = useMemo(poolTexture, []);
  const pools = useMemo<[number, number][]>(() => [...SQUARE_LAMPS, ...spots.map((s): [number, number] => [s.x, s.z])], [spots]);
  return (
    <>
      <StaticBatch rebuildKey={`${spots.length}${spots[0]?.x}${night}`}>
        {spots.map((s, i) => (
          <group key={i} position={[s.x, 0, s.z]} rotation={[0, s.rot, 0]}>
            <mesh position={[0, 3, 0]} castShadow><cylinderGeometry args={[0.05, 0.08, 6, 10]} /><meshStandardMaterial color="#4b5054" metalness={0.7} roughness={0.45} /></mesh>
            <mesh position={[-0.6, 5.95, 0]} rotation={[0, 0, Math.PI / 2 - 0.1]}><cylinderGeometry args={[0.03, 0.04, 1.25, 8]} /><meshStandardMaterial color="#4b5054" metalness={0.7} roughness={0.45} /></mesh>
            <mesh position={[-1.25, 5.98, 0]}><boxGeometry args={[0.5, 0.08, 0.2]} /><meshStandardMaterial color="#5c6165" metalness={0.6} roughness={0.5} /></mesh>
            <mesh position={[-1.25, 5.93, 0]}><boxGeometry args={[0.4, 0.03, 0.15]} /><meshStandardMaterial color="#d8d2c2" emissive="#ffc98a" emissiveIntensity={0.05 + night * 2} /></mesh>
          </group>
        ))}
      </StaticBatch>
      {night > 0 && (
        <instancedMesh
          key={pools.length}
          args={[undefined, undefined, pools.length]}
          frustumCulled={false}
          ref={(m) => {
            if (!m) return;
            pools.forEach(([x, z], i) => m.setMatrixAt(i, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, 0.045, z)));
            m.instanceMatrix.needsUpdate = true;
          }}
        >
          <planeGeometry args={[13, 13]} />
          <meshBasicMaterial map={pool} transparent opacity={0.42 * night} blending={THREE.AdditiveBlending} depthWrite={false} />
        </instancedMesh>
      )}
    </>
  );
}

function OSMWorldInner({ cityId, homeState, shakingHands, quality, night, wet, areaMode = 'busy', onNearFalcha, onLoaded, onFailed }: OSMWorldProps) {
  const city = NEPAL_CITIES[cityId];
  const [roads, setRoads] = useState<RoadSeg[]>([]);
  const [buildings, setBuildings] = useState<BuildingFootprint[]>([]);
  const [pump, setPump] = useState<{ x: number; z: number; rot: number } | null>(null);
  const [trees, setTrees] = useState<[number, number][]>([]);

  const [pavingDiff, pavingNorm, pavingRough, brickDiff, brickNorm, asphaltDiff, asphaltNorm] = useTexture([
    '/assets/paving_diff.jpg',
    '/assets/paving_norm.jpg',
    '/assets/paving_rough.jpg',
    '/assets/brick_diff.jpg',
    '/assets/brick_norm.jpg',
    '/assets/asphalt_diff.jpg',
    '/assets/asphalt_norm.jpg'
  ]);

  useMemo(() => {
    for (const t of [pavingDiff, pavingNorm, pavingRough]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(960, 960);
      t.anisotropy = quality.anisotropy;
    }
    // Walls and roads carry real-world UVs, so these tile once per unit
    for (const t of [brickDiff, brickNorm, asphaltDiff, asphaltNorm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 1);
      t.anisotropy = quality.anisotropy;
    }
    for (const t of [pavingDiff, brickDiff, asphaltDiff]) t.colorSpace = THREE.SRGBColorSpace;
  }, [pavingDiff, pavingNorm, pavingRough, brickDiff, brickNorm, asphaltDiff, asphaltNorm, quality.anisotropy]);
  const tile = useMemo(roofTileTexture, []);
  const wood = useMemo(woodTexture, []);

  useEffect(() => {
    let stale = false;
    setRoads([]);
    setBuildings([]);
    setTrees([]);
    setPump(null);

    /** The map ships with the game. The live service is only a fallback, because it is often busy. */
    const load = async (): Promise<CityMap> => {
      try {
        const local = await fetch(`/maps/${cityId}.json`);
        if (local.ok) return await local.json();
      } catch {
        // Fall through to the live map
      }
      const query = `[out:json][timeout:14];(way["highway"](around:${city.radius},${city.lat},${city.lon});way["building"](around:${city.radius - 30},${city.lat},${city.lon});node["natural"="tree"](around:${city.radius - 30},${city.lat},${city.lon}););out geom;`;
      const live = await fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(query));
      if (!live.ok) throw new Error(`Map service answered ${live.status}`);
      return compactOsm(await live.json(), city.lat, city.lon);
    };

    load().then((map) => {
      if (stale) return;
      const roadsOut: RoadSeg[] = roadSegments(map);
      const all: BuildingFootprint[] = [];
      map.b.forEach(([levels, ...flat], i) => {
        const points: [number, number][] = [];
        for (let k = 0; k + 1 < flat.length; k += 2) points.push([flat[k], flat[k + 1]]);
        const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
        const cz = points.reduce((s, p) => s + p[1], 0) / points.length;
        const b = { points, cx, cz, h: (levels || 2 + (i % 4)) * 3.4, color: city.buildingPalette[i % city.buildingPalette.length] };
        const inCourtyard = cityId === 'kathmandu' && cx > -16 && cx < 24 && cz > -16 && cz < 12;
        // The square's own monuments are modelled by hand, so leave out footprints that overlap them or the spawn point
        const overlaps = points.some(([px, pz]) => hitsMonument(px, pz, 0.8)) || hitsBuilding(0, 8, [b], 5);
        if (!inCourtyard && !overlaps && Math.hypot(cx, cz) > 14) all.push(b);
      });
      // Nearest first, so the part of town around the square is always complete
      const buildingsOut = all.sort((a, b) => Math.hypot(a.cx, a.cz) - Math.hypot(b.cx, b.cz)).slice(0, 180);
      const treesOut: [number, number][] = [];
      for (let k = 0; k + 1 < map.t.length && treesOut.length < 60; k += 2) treesOut.push([map.t[k], map.t[k + 1]]);

      indexRoads(roadsOut);
      ride.pump = findPumpSite(roadsOut, all);
      setRoads(roadsOut);
      setBuildings(buildingsOut);
      setTrees(treesOut);
      setPump(ride.pump);
      onLoaded(roadsOut, buildingsOut);
    }).catch(() => { if (!stale) onFailed(); });
    return () => { stale = true; };
  }, [city, cityId, onLoaded, onFailed]);

  return (
    <group>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[1200, 0.2, 1200]} position={[0, -0.2, 0]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[1200, 72]} />
          <meshStandardMaterial
            map={pavingDiff}
            normalMap={pavingNorm}
            roughnessMap={pavingRough}
            normalScale={new THREE.Vector2(1.25, 1.25)}
            roughness={wet ? 0.42 : 1}
            color={wet ? '#8d8f92' : '#ffffff'}
            envMapIntensity={wet ? 1.1 : 0.45}
            onBeforeCompile={weatherGround}
          />
        </mesh>
      </RigidBody>

      <CityRoads roads={roads} map={asphaltDiff} normalMap={asphaltNorm} />
      <StreetLamps roads={roads} buildings={buildings} night={night} />
      <CityBuildings buildings={buildings} brick={brickDiff} night={night} />

      {cityId === 'kathmandu' && <InteractiveHome homeState={homeState} brickDiff={brickDiff} brickNorm={brickNorm} tile={tile} />}
      {cityId === 'kathmandu' && (
        <Suspense fallback={null}>
          <CourtyardSocial shakingHands={shakingHands} />
        </Suspense>
      )}
      <StreetClutter roads={roads} trees={trees} />
      <DrivenCars />
      {pump && <PetrolPump {...pump} price={FUEL_PRICE} night={night} />}
      <PhysicsProps />
      {cityId === 'kathmandu' && <CityServices />}
      {cityId === 'kathmandu' && <NewRoadGate />}
      {cityId === 'kathmandu' && <BasantapurHeritage brickDiff={brickDiff} brickNorm={brickNorm} tile={tile} wood={wood} />}
      {cityId === 'bhaktapur' && <NyatapolaTemple brickDiff={brickDiff} brickNorm={brickNorm} tile={tile} wood={wood} />}
      <JatraFestival active={areaMode === 'jatra'} night={night} valleyMap={false} />
      <Suspense fallback={null}>
        <FalchaGatherings valleyMap={false} onNearChange={onNearFalcha} />
      </Suspense>
      <Suspense fallback={null}>
        <StreetLife roads={roads} buildings={buildings} people={quality.pedestrians} vehicles={quality.vehicles} night={night} areaMode={areaMode} />
      </Suspense>
    </group>
  );
}

interface OSMWorldProps {
  cityId: CityId;
  homeState: HomeState;
  shakingHands: boolean;
  quality: QualityPreset;
  /** 0 by day, up to 1 at night: how strongly windows and lamps glow */
  night: number;
  wet: boolean;
  areaMode?: AreaMode;
  onNearFalcha?: (site: FalchaSite | null) => void;
  onLoaded: (roads: RoadSeg[], buildings: BuildingFootprint[]) => void;
  onFailed: () => void;
}

export const OSMWorld = memo(function OSMWorld(props: OSMWorldProps) {
  return (
    <Suspense fallback={null}>
      <OSMWorldInner {...props} />
    </Suspense>
  );
});
