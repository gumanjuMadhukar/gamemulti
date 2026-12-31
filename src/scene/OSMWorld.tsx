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

function buildFacadeVariant(
  baseImg: HTMLImageElement | HTMLCanvasElement | undefined,
  bgTint: string,
  frameColor: string,
  shutterColor: string,
  style: 'newari' | 'stucco' | 'mustard' | 'concrete'
) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  if (style === 'newari' && baseImg) {
    ctx.drawImage(baseImg, 0, 0, 512, 512);
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, 512, 512);
  } else {
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, 512, 512);
    // Subtle plaster / concrete grain
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 4, 4);
    }
  }

  for (let row = 0; row < 4; row++) {
    const floorY = row * 128;
    // Floor cornice / balcony band
    ctx.fillStyle = style === 'stucco' ? '#d4cfc7' : frameColor;
    ctx.fillRect(0, floorY + 114, 512, style === 'mustard' ? 14 : 10);

    if (row === 3) {
      // Ground-floor rolling shop shutters & storefront signs
      for (let col = 0; col < 3; col++) {
        const sx = col * 170 + 26;
        ctx.fillStyle = frameColor;
        ctx.fillRect(sx - 6, floorY + 14, 128, 100);
        // Shop signboard strip
        ctx.fillStyle = col === 0 ? '#991b1b' : col === 1 ? '#1e3a8a' : '#065f46';
        ctx.fillRect(sx - 4, floorY + 16, 124, 16);
        ctx.fillStyle = shutterColor;
        ctx.fillRect(sx, floorY + 34, 116, 80);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        for (let sy = floorY + 40; sy < floorY + 114; sy += 7) {
          ctx.fillRect(sx, sy, 116, 2);
        }
      }
    } else {
      for (let col = 0; col < 3; col++) {
        const wx = col * 170 + 42;
        const wy = floorY + 24;
        ctx.fillStyle = frameColor;
        ctx.fillRect(wx - 10, wy - 10, 104, 86);
        const g = ctx.createLinearGradient(wx, wy, wx, wy + 66);
        g.addColorStop(0, style === 'concrete' ? '#475569' : '#334155');
        g.addColorStop(1, '#0f172a');
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, 84, 66);
        if ((row * 3 + col + (style === 'mustard' ? 1 : 0)) % 3 === 0) {
          ctx.fillStyle = 'rgba(255, 206, 130, 0.36)';
          ctx.fillRect(wx, wy, 84, 66);
        }
        ctx.fillStyle = frameColor;
        ctx.fillRect(wx + 27, wy, 4, 66);
        ctx.fillRect(wx + 54, wy, 4, 66);
        ctx.fillRect(wx, wy + 31, 84, 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.085, 0.085);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildMarkedAsphaltTexture(baseImg: HTMLImageElement | HTMLCanvasElement | undefined) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  if (baseImg) {
    ctx.drawImage(baseImg, 0, 0, 256, 256);
    ctx.fillStyle = 'rgba(20, 22, 26, 0.42)';
    ctx.fillRect(0, 0, 256, 256);
  } else {
    ctx.fillStyle = '#3b3d42';
    ctx.fillRect(0, 0, 256, 256);
  }
  // Subtle potholes
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = 'rgba(18, 18, 20, 0.55)';
    ctx.beginPath();
    ctx.ellipse(48 + ((i * 53) % 160), 32 + ((i * 67) % 192), 9 + (i % 3) * 3, 5 + (i % 2) * 3, 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crisp white edge lines & weathered yellow center dashes
  ctx.fillStyle = 'rgba(235, 235, 230, 0.78)';
  ctx.fillRect(8, 0, 5, 256);
  ctx.fillRect(243, 0, 5, 256);
  ctx.fillStyle = 'rgba(244, 197, 66, 0.85)';
  for (let y = 16; y < 256; y += 64) {
    ctx.fillRect(125, y, 6, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function ExtrudedOSMBuilding({
  b,
  facadeTex,
  brickNorm,
  idx
}: {
  b: BuildingFootprint;
  facadeTex: THREE.CanvasTexture;
  brickNorm: THREE.Texture;
  idx: number;
}) {
  const geo = useMemo(() => {
    const shape = new THREE.Shape();
    b.points.forEach(([px, pz], i) => {
      if (i === 0) shape.moveTo(px - b.cx, -(pz - b.cz));
      else shape.lineTo(px - b.cx, -(pz - b.cz));
    });
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }, [b]);

  const awningColors = ['#1e3a8a', '#991b1b', '#065f46', '#92400e'];

  return (
    <RigidBody type="fixed" position={[b.cx, 0, b.cz]}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial
          map={facadeTex}
          normalMap={brickNorm}
          normalScale={new THREE.Vector2(0.42, 0.42)}
          roughness={0.88}
          metalness={0.04}
        />
      </mesh>
      {/* Roof parapet / cornice cap */}
      <mesh position={[0, b.h + 0.18, 0]} castShadow>
        <boxGeometry args={[5.8, 0.36, 5.8]} />
        <meshStandardMaterial color="#3c261c" roughness={0.92} />
      </mesh>
      {/* Iconic Kathmandu black rooftop water tank */}
      {idx % 4 === 0 && (
        <mesh position={[0.6, b.h + 0.85, 0.4]} castShadow>
          <cylinderGeometry args={[0.55, 0.55, 1.0, 12]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} metalness={0.15} />
        </mesh>
      )}
      {idx % 3 === 0 && (
        <mesh position={[0, 3.1, 0]} castShadow>
          <boxGeometry args={[6.2, 0.22, 6.2]} />
          <meshStandardMaterial color={awningColors[idx % awningColors.length]} roughness={0.78} />
        </mesh>
      )}
    </RigidBody>
  );
}

function OSMWorldInner({
  cityId,
  homeState,
  shakingHands,
  onLoaded
}: {
  cityId: CityId;
  homeState: HomeState;
  shakingHands: boolean;
  onLoaded: (roads: RoadSeg[], buildings: BuildingFootprint[]) => void;
}) {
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

  const facadeVariants = useMemo(() => {
    const img = brickDiff.image as HTMLImageElement;
    return [
      buildFacadeVariant(img, 'rgba(72,26,16,0.28)', '#2f1a10', '#4b5563', 'newari'),
      buildFacadeVariant(img, '#eae3d9', '#524940', '#3b4f6b', 'stucco'),
      buildFacadeVariant(img, '#d6a45b', '#3f2c1a', '#52525b', 'mustard'),
      buildFacadeVariant(img, '#9aa5a8', '#27272a', '#374151', 'concrete')
    ];
  }, [brickDiff]);

  const roadTex = useMemo(() => {
    return buildMarkedAsphaltTexture(asphaltDiff.image as HTMLImageElement);
  }, [asphaltDiff]);

  useMemo(() => {
    [pavingDiff, pavingNorm, pavingRough].forEach((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(720, 720);
      t.anisotropy = 8;
    });
    brickDiff.wrapS = brickDiff.wrapT = THREE.RepeatWrapping;
    brickDiff.repeat.set(0.28, 0.28);
    brickNorm.wrapS = brickNorm.wrapT = THREE.RepeatWrapping;
    brickNorm.repeat.set(0.18, 0.18);
    asphaltNorm.wrapS = asphaltNorm.wrapT = THREE.RepeatWrapping;
    asphaltNorm.repeat.set(1, 3);
  }, [pavingDiff, pavingNorm, pavingRough, brickDiff, brickNorm, asphaltNorm]);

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
            if (!inCourtyard && Math.hypot(cx, cz) > 14) {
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

  const lamps = useMemo(() => roads.filter((_, i) => i % 14 === 0 && roads[i].len > 10), [roads]);

  return (
    <group>
      {/* Endless Human-scaled Cobblestone Ground (1600m span, matte stone) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[1200, 0.2, 1200]} position={[0, -0.2, 0]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[1200, 72]} />
          <meshStandardMaterial
            map={pavingDiff}
            normalMap={pavingNorm}
            normalScale={new THREE.Vector2(0.5, 0.5)}
            roughness={1.0}
            metalness={0.0}
            envMapIntensity={0.22}
          />
        </mesh>
      </RigidBody>

      {/* Distant Misty Kathmandu Valley Horizon Ridges (far out, low & atmospheric) */}
      {Array.from({ length: 16 }, (_, i) => {
        const ang = (i / 16) * Math.PI * 2;
        const dist = 820 + (i % 3) * 85;
        const sx = 240 + (i % 3) * 60;
        const sy = 55 + (i % 4) * 22;
        return (
          <mesh
            key={`hill-${i}`}
            position={[Math.cos(ang) * dist, -18, Math.sin(ang) * dist]}
            scale={[sx, sy, sx * 0.65]}
            rotation={[0, -ang, 0]}
          >
            <sphereGeometry args={[1, 20, 14]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#50615c' : '#5e6d68'} roughness={1} envMapIntensity={0.1} />
          </mesh>
        );
      })}

      {/* Real OSM Asphalt Roads with Lane Lines & Potholes (flush with cobblestones) */}
      {roads.map((s, i) => (
        <mesh key={`r-${i}`} position={[s.x, 0.016, s.z]} rotation={[0, s.rotY, 0]} receiveShadow>
          <boxGeometry args={[s.width, 0.032, s.len]} />
          <meshStandardMaterial
            map={roadTex}
            normalMap={asphaltNorm}
            normalScale={new THREE.Vector2(0.6, 0.6)}
            roughness={0.92}
            metalness={0.03}
          />
        </mesh>
      ))}

      {/* Street Lamps */}
      {lamps.map((s, i) => (
        <group key={`l-${i}`} position={[s.x + Math.cos(s.rotY) * (s.width * 0.58), 0, s.z - Math.sin(s.rotY) * (s.width * 0.58)]}>
          <mesh position={[0, 2.8, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.12, 5.6, 8]} />
            <meshStandardMaterial color="#27272a" metalness={0.75} roughness={0.3} />
          </mesh>
          <mesh position={[0, 5.65, 0]}>
            <sphereGeometry args={[0.24, 10, 10]} />
            <meshBasicMaterial color="#ffe4a3" />
          </mesh>
        </group>
      ))}

      {/* Real OSM Extruded Buildings — 4 Distinct Architectural Styles & Colors */}
      {buildings.map((b, i) => (
        <ExtrudedOSMBuilding
          key={`b-${i}`}
          b={b}
          facadeTex={facadeVariants[i % facadeVariants.length]}
          brickNorm={brickNorm}
          idx={i}
        />
      ))}

      <mesh
        position={[Math.cos(0) * 0, 0, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      />
      {/* Interactive Walkable Newari Home (Kathmandu) */}
      {cityId === 'kathmandu' && <InteractiveHome homeState={homeState} brickDiff={brickDiff} brickNorm={brickNorm} />}

      {/* Courtyard Tea/Momo Stall & Social Life */}
      <Suspense fallback={null}>
        <CourtyardSocial shakingHands={shakingHands} />
      </Suspense>

      {/* Real OSM Trees */}
      {trees.map(([tx, tz], i) => (
        <group key={`t-${i}`} position={[tx, 0, tz]}>
          <mesh position={[0, 1.5, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.28, 3.0, 7]} />
            <meshStandardMaterial color="#4a3525" roughness={0.95} />
          </mesh>
          <mesh position={[0, 3.4, 0]} castShadow>
            <dodecahedronGeometry args={[1.35, 1]} />
            <meshStandardMaterial color="#365314" roughness={0.9} />
          </mesh>
          <mesh position={[0.7, 3.0, 0.4]} castShadow>
            <dodecahedronGeometry args={[0.95, 1]} />
            <meshStandardMaterial color="#3f6212" roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Realistic Ground & Roadside Clutter (Bushes, Dustbins, Railings, Garbage, Bollards) */}
      <StreetClutter roads={roads} />

      {/* Full Locally-Coded Basantapur Durbar Square Heritage Monuments */}
      <BasantapurHeritage brickDiff={brickDiff} brickNorm={brickNorm} />

      {/* Real Rigged Pedestrians, High-Poly Cars & Animated Horse with Obstacle Avoidance */}
      <Suspense fallback={null}>
        <StreetLife roads={roads} buildings={buildings} />
      </Suspense>
    </group>
  );
}

export const OSMWorld = memo(function OSMWorld({
  cityId,
  homeState,
  shakingHands,
  onLoaded
}: {
  cityId: CityId;
  homeState: HomeState;
  shakingHands: boolean;
  onLoaded: (roads: RoadSeg[], buildings: BuildingFootprint[]) => void;
}) {
  return (
    <Suspense fallback={null}>
      <OSMWorldInner cityId={cityId} homeState={homeState} shakingHands={shakingHands} onLoaded={onLoaded} />
    </Suspense>
  );
});
