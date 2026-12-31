import { memo, Suspense, useEffect, useMemo, useState } from 'react';
import { useTexture } from '@react-three/drei';
import { RigidBody, CuboidCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { CityId, NEPAL_CITIES } from '../data/cities';
import { BuildingFootprint, HomeState, RoadSeg } from '../types';
import { StreetLife } from './StreetLife';
import { InteractiveHome } from './InteractiveHome';
import { CourtyardSocial } from './CourtyardSocial';
import { BasantapurHeritage } from './BasantapurHeritage';
import { StreetClutter } from './StreetClutter';
import { PhysicsProps } from './PhysicsProps';
import { CityBuildings, CityRoads } from './CityBuildings';
import { StaticBatch } from './StaticBatch';
import { hitsBuilding, hitsMonument } from '../utils/collision';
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

function OSMWorldInner({ cityId, homeState, shakingHands, quality, night, wet, onLoaded }: OSMWorldProps) {
  const city = NEPAL_CITIES[cityId];
  const [roads, setRoads] = useState<RoadSeg[]>([]);
  const [buildings, setBuildings] = useState<BuildingFootprint[]>([]);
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
      t.repeat.set(720, 720);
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
    const query = `[out:json][timeout:14];(way["highway"](around:${city.radius},${city.lat},${city.lon});way["building"](around:${city.radius - 30},${city.lat},${city.lon});node["natural"="tree"](around:${city.radius - 30},${city.lat},${city.lon}););out geom;`;
    setRoads([]);
    setBuildings([]);
    setTrees([]);
    fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(query))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.elements) return;
        const mLat = 111132;
        const mLon = 111320 * Math.cos((city.lat * Math.PI) / 180);
        const rOut: RoadSeg[] = [];
        const bOut: BuildingFootprint[] = [];
        const tOut: [number, number][] = [];
        const palette = city.buildingPalette;

        for (const el of data.elements) {
          if (el.type === 'node' && el.tags?.natural === 'tree') {
            tOut.push([(el.lon - city.lon) * mLon, -(el.lat - city.lat) * mLat]);
            continue;
          }
          if (!el.geometry || el.geometry.length < 2) continue;
          if (el.tags?.highway) {
            const width = el.tags.highway === 'primary' || el.tags.highway === 'secondary' ? 7.5 : 5.2;
            for (let i = 0; i < el.geometry.length - 1; i++) {
              const a = el.geometry[i];
              const b = el.geometry[i + 1];
              const ax = (a.lon - city.lon) * mLon;
              const az = -(a.lat - city.lat) * mLat;
              const bx = (b.lon - city.lon) * mLon;
              const bz = -(b.lat - city.lat) * mLat;
              const len = Math.hypot(bx - ax, bz - az);
              if (len < 1 || len > 160) continue;
              rOut.push({ x: (ax + bx) / 2, z: (az + bz) / 2, len, rotY: Math.atan2(bx - ax, bz - az), width });
            }
          } else if (el.tags?.building && el.geometry.length >= 3 && bOut.length < 180) {
            const pts: [number, number][] = el.geometry.map((pt: { lat: number; lon: number }) => [
              (pt.lon - city.lon) * mLon,
              -(pt.lat - city.lat) * mLat
            ]);
            let sx = 0, sz = 0;
            for (const [px, pz] of pts) { sx += px; sz += pz; }
            const cx = sx / pts.length;
            const cz = sz / pts.length;
            const levels = Number(el.tags['building:levels']) || (2 + (bOut.length % 4));
            const h = levels * 3.4;
            const inCourtyard = cityId === 'kathmandu' && cx > -16 && cx < 24 && cz > -16 && cz < 12;
            // The square's own monuments are modelled by hand, so leave out footprints that overlap them or the spawn point
            const overlaps = pts.some(([px, pz]) => hitsMonument(px, pz, 0.8)) || hitsBuilding(0, 8, [{ points: pts, cx, cz, h, color: '' }], 5);
            if (!inCourtyard && !overlaps && Math.hypot(cx, cz) > 14) {
              bOut.push({ points: pts, cx, cz, h, color: palette[bOut.length % palette.length] });
            }
          }
        }
        setRoads(rOut);
        setBuildings(bOut);
        setTrees(tOut.slice(0, 60));
        onLoaded(rOut, bOut);
      })
      .catch(() => {});
  }, [city, cityId, onLoaded]);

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
            normalScale={new THREE.Vector2(0.9, 0.9)}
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
      <Suspense fallback={null}>
        <CourtyardSocial shakingHands={shakingHands} />
      </Suspense>
      <StreetClutter roads={roads} trees={trees} />
      <PhysicsProps />
      <BasantapurHeritage brickDiff={brickDiff} brickNorm={brickNorm} tile={tile} wood={wood} />
      <Suspense fallback={null}>
        <StreetLife roads={roads} buildings={buildings} people={quality.pedestrians} vehicles={quality.vehicles} />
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
  onLoaded: (roads: RoadSeg[], buildings: BuildingFootprint[]) => void;
}

export const OSMWorld = memo(function OSMWorld(props: OSMWorldProps) {
  return (
    <Suspense fallback={null}>
      <OSMWorldInner {...props} />
    </Suspense>
  );
});
