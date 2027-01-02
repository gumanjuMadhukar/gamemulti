import { useMemo } from 'react';
import * as THREE from 'three';

interface NyatapolaProps {
  brickDiff: THREE.Texture;
  brickNorm: THREE.Texture;
  tile: THREE.Texture;
  wood: THREE.Texture;
}

/**
 * Photorealistic 5-tiered Nyatapola Temple + Bhairabnath Temple in Taumadhi Square, Bhaktapur.
 * Built with existing high-res photographic brick PBR maps, carved wooden struts (tudal),
 * jhingati terracotta tiled pagoda roofs, golden gajur pinnacle, and 5 guardian statue pairs.
 */
export function NyatapolaTemple({ brickDiff, brickNorm, tile, wood }: NyatapolaProps) {
  const mats = useMemo(() => ({
    brick: new THREE.MeshStandardMaterial({
      map: brickDiff,
      normalMap: brickNorm,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: '#c96f4b',
      roughness: 0.9,
      metalness: 0.03
    }),
    darkWood: new THREE.MeshStandardMaterial({
      map: wood,
      color: '#4a2e1e',
      roughness: 0.78,
      metalness: 0.08
    }),
    roof: new THREE.MeshStandardMaterial({
      map: tile,
      color: '#9e5338',
      roughness: 0.82,
      metalness: 0.06
    }),
    stone: new THREE.MeshStandardMaterial({
      color: '#b8a894',
      roughness: 0.88,
      metalness: 0.05
    }),
    gold: new THREE.MeshStandardMaterial({
      color: '#e6b83d',
      roughness: 0.24,
      metalness: 0.92
    }),
    sanctum: new THREE.MeshStandardMaterial({
      color: '#24150e',
      roughness: 0.95
    })
  }), [brickDiff, brickNorm, tile, wood]);

  const plinthTiers = [
    { w: 20.0, h: 1.45, y: 0.725 },
    { w: 17.2, h: 1.4, y: 2.15 },
    { w: 14.4, h: 1.35, y: 3.525 },
    { w: 11.8, h: 1.3, y: 4.85 },
    { w: 9.4, h: 1.25, y: 6.125 }
  ];

  const roofTiers = [
    { coreW: 6.8, coreH: 2.75, y: 8.12, roofW: 11.6, roofH: 1.55 },
    { coreW: 5.4, coreH: 2.25, y: 11.05, roofW: 9.4, roofH: 1.38 },
    { coreW: 4.2, coreH: 1.95, y: 13.55, roofW: 7.5, roofH: 1.25 },
    { coreW: 3.2, coreH: 1.65, y: 15.72, roofW: 5.8, roofH: 1.12 },
    { coreW: 2.2, coreH: 1.45, y: 17.6, roofW: 4.1, roofH: 1.0 }
  ];

  // 5 iconic guardian statue pairs flanking the central stairway
  const guardians = [
    { z: 9.2, y: 1.45, h: 1.55, color: '#b5a38d' }, // Wrestlers Jaya & Phattu
    { z: 7.8, y: 2.85, h: 1.45, color: '#a89680' }, // Elephants
    { z: 6.4, y: 4.2, h: 1.35, color: '#c0aa8f' },  // Lions
    { z: 5.1, y: 5.5, h: 1.25, color: '#b3a089' },  // Griffins
    { z: 3.9, y: 6.75, h: 1.15, color: '#cbb79d' }  // Goddesses Singhini & Byaghini
  ];

  return (
    <group name="taumadhi-square-bhaktapur">
      {/* === ICONIC 5-TIER NYATAPOLA TEMPLE === */}
      <group position={[0, 0, -24]}>
        {/* 5 Stepped Red Brick Plinth Terraces */}
        {plinthTiers.map((t, i) => (
          <group key={`plinth-${i}`}>
            <mesh position={[0, t.y, 0]} castShadow receiveShadow material={mats.brick}>
              <boxGeometry args={[t.w, t.h, t.w]} />
            </mesh>
            {/* Subtle carved stone cornice lip on each terrace */}
            <mesh position={[0, t.y + t.h / 2 - 0.08, 0]} receiveShadow material={mats.stone}>
              <boxGeometry args={[t.w + 0.22, 0.16, t.w + 0.22]} />
            </mesh>
          </group>
        ))}

        {/* Steep Central Brick Staircase climbing all 5 tiers */}
        <mesh position={[0, 3.35, 6.95]} rotation={[-0.64, 0, 0]} castShadow receiveShadow material={mats.stone}>
          <boxGeometry args={[3.1, 0.35, 9.6]} />
        </mesh>
        {/* Stair cheek walls */}
        {[-1.72, 1.72].map((sx) => (
          <mesh key={`chk-${sx}`} position={[sx, 3.65, 6.95]} rotation={[-0.64, 0, 0]} castShadow receiveShadow material={mats.brick}>
            <boxGeometry args={[0.38, 0.85, 9.6]} />
          </mesh>
        ))}

        {/* 5 Pairs of Iconic Guardian Statues flanking the staircase */}
        {guardians.map((g, gi) =>
          [-1.75, 1.75].map((sx, si) => (
            <group key={`guard-${gi}-${si}`} position={[sx, g.y, g.z]}>
              <mesh position={[0, g.h * 0.2, 0]} castShadow material={mats.stone}>
                <boxGeometry args={[0.78, g.h * 0.4, 0.86]} />
              </mesh>
              <mesh position={[0, g.h * 0.62, 0.05]} castShadow material={mats.stone}>
                <boxGeometry args={[0.62, g.h * 0.48, 0.66]} />
              </mesh>
              <mesh position={[0, g.h * 0.96, 0.08]} castShadow material={mats.stone}>
                <sphereGeometry args={[0.28, 10, 10]} />
              </mesh>
            </group>
          ))
        )}

        {/* 5 Pagoda Sanctum Tiers + Carved Timber Struts (Tudal) + Jhingati Terracotta Roofs */}
        {roofTiers.map((r, i) => (
          <group key={`tier-${i}`}>
            {/* Sanctum brick core */}
            <mesh position={[0, r.y, 0]} castShadow receiveShadow material={mats.brick}>
              <boxGeometry args={[r.coreW, r.coreH, r.coreW]} />
            </mesh>
            {/* Recessed carved dark sanctum door on front facade */}
            {i === 0 && (
              <mesh position={[0, r.y - 0.2, r.coreW / 2 + 0.04]} material={mats.sanctum}>
                <boxGeometry args={[2.1, 2.15, 0.14]} />
              </mesh>
            )}
            {/* Carved timber struts (tudal) supporting wide overhanging eaves */}
            {[-1, 1].map((side) =>
              [-0.36, 0, 0.36].map((frac, si) => (
                <group key={`strut-${i}-${side}-${si}`}>
                  <mesh
                    position={[frac * r.coreW, r.y + r.coreH * 0.28, side * (r.coreW / 2 + 0.45)]}
                    rotation={[side * 0.55, 0, 0]}
                    castShadow
                    material={mats.darkWood}
                  >
                    <boxGeometry args={[0.18, 1.45, 0.18]} />
                  </mesh>
                  <mesh
                    position={[side * (r.coreW / 2 + 0.45), r.y + r.coreH * 0.28, frac * r.coreW]}
                    rotation={[0, 0, -side * 0.55]}
                    castShadow
                    material={mats.darkWood}
                  >
                    <boxGeometry args={[0.18, 1.45, 0.18]} />
                  </mesh>
                </group>
              ))
            )}
            {/* Flared 4-sided Pagoda Terracotta Roof */}
            <mesh position={[0, r.y + r.coreH / 2 + r.roofH * 0.45, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow material={mats.roof}>
              <coneGeometry args={[r.roofW * 0.72, r.roofH, 4]} />
            </mesh>
            {/* Timber eave trim band */}
            <mesh position={[0, r.y + r.coreH / 2 + 0.08, 0]} material={mats.darkWood}>
              <boxGeometry args={[r.roofW, 0.14, r.roofW]} />
            </mesh>
          </group>
        ))}

        {/* Golden Gajur Pinnacle at peak */}
        <mesh position={[0, 19.35, 0]} castShadow material={mats.gold}>
          <coneGeometry args={[0.38, 1.45, 12]} />
        </mesh>
        <mesh position={[0, 20.15, 0]} material={mats.gold}>
          <sphereGeometry args={[0.2, 12, 12]} />
        </mesh>
      </group>

      {/* === ADJACENT 3-TIER BHAIRABNATH TEMPLE (right side of Taumadhi Square) === */}
      <group position={[22, 0, -16]}>
        <mesh position={[0, 0.65, 0]} castShadow receiveShadow material={mats.brick}>
          <boxGeometry args={[12.5, 1.3, 8.2]} />
        </mesh>
        <mesh position={[0, 2.75, 0]} castShadow receiveShadow material={mats.brick}>
          <boxGeometry args={[10.4, 2.9, 6.4]} />
        </mesh>
        <mesh position={[0, 4.95, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow material={mats.roof}>
          <coneGeometry args={[9.2, 1.55, 4]} />
        </mesh>
        <mesh position={[0, 6.45, 0]} castShadow receiveShadow material={mats.brick}>
          <boxGeometry args={[7.4, 2.2, 4.6]} />
        </mesh>
        <mesh position={[0, 8.15, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow material={mats.roof}>
          <coneGeometry args={[6.8, 1.4, 4]} />
        </mesh>
        <mesh position={[0, 9.65, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow material={mats.roof}>
          <coneGeometry args={[4.4, 1.35, 4]} />
        </mesh>
        {[-1.2, 0, 1.2].map((gx) => (
          <mesh key={`bg-${gx}`} position={[gx, 10.65, 0]} material={mats.gold}>
            <coneGeometry args={[0.18, 0.85, 8]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
