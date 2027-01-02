import * as THREE from 'three';
import { getSharedPbrLibrary, PbrMapSet } from './pbrTextures';

/**
 * Shared material instances. Ask for a surface and a tint; the same request always returns the same
 * object, so identical props share one material. Never dispose these from a mesh's cleanup.
 */
export type SurfaceKind = 'stucco' | 'sand' | 'planks' | 'crate' | 'corrugated' | 'rust';

/**
 * world: texels are laid out in metres from world position, so stretched unit boxes never smear the
 *        texture and neighbouring wall pieces continue each other (static, axis-aligned meshes only).
 * uv:    the mesh's own UVs, multiplied by `tile` repeats (moving meshes, crates, cylinders).
 */
type Mapping = 'world' | 'uv' | 'road';

const WORLD_NORMAL_AXES = /* glsl */`
  vec4 pbrPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    pbrPos = instanceMatrix * pbrPos;
  #endif
  pbrPos = modelMatrix * pbrPos;
  vec3 pbrAxis = abs(normal);`;

const UV_CODE: Record<Mapping, string> = {
  world: /* glsl */`${WORLD_NORMAL_AXES}
  vec2 pbrUv = (pbrAxis.y >= pbrAxis.x && pbrAxis.y >= pbrAxis.z) ? pbrPos.xz : pbrAxis.x > pbrAxis.z ? pbrPos.zy : pbrPos.xy;
  pbrUv /= pbrTile;`,
  uv: /* glsl */`
  vec2 pbrUv = uv * pbrTile;`,
  // U across the carriageway, V along it, whichever way the road runs. Box sides get U = -1 (hidden).
  road: /* glsl */`${WORLD_NORMAL_AXES}
  bool pbrAlongX = length(instanceMatrix[0].xyz) > length(instanceMatrix[2].xyz);
  vec2 pbrUv = pbrAlongX ? vec2(uv.y, pbrPos.x / pbrTile.y) : vec2(uv.x, pbrPos.z / pbrTile.y);
  if (pbrAxis.y < 0.5) pbrUv.x = -1.0;`
};

const ASSIGN_UV = /* glsl */`
  #ifdef USE_MAP
    vMapUv = pbrUv;
  #endif
  #ifdef USE_BUMPMAP
    vBumpMapUv = pbrUv;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv = pbrUv;
  #endif`;

/** Large-scale tonal drift from the same sheet, so open ground does not show its repeat. */
const GROUND_MACRO = /* glsl */`
  float pbrMacro = texture2D(map, vMapUv * 0.061 + 0.37).g * 0.6 + texture2D(map, vMapUv * 0.0137 + 0.71).g * 0.4;
  diffuseColor.rgb *= mix(0.62, 1.3, smoothstep(0.55, 0.9, pbrMacro));`;

/** Ragged fade into whatever terrain lies under the road edge. */
const ROAD_EDGE = /* glsl */`
  float pbrEdge = min(vMapUv.x, 1.0 - vMapUv.x);
  diffuseColor.a *= smoothstep(0.0, 0.1, pbrEdge + (sampledDiffuseColor.g - 0.36) * 0.16 - 0.015);`;

function patch(mat: THREE.MeshStandardMaterial, mapping: Mapping, tile: THREE.Vector2, fragment = '') {
  const tileUniform = { value: tile };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.pbrTile = tileUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 pbrTile;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${UV_CODE[mapping]}\n${ASSIGN_UV}`);
    if (fragment) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${fragment}`);
  };
  // The tile size is a uniform, so every material with the same mapping shares one GPU program
  mat.customProgramCacheKey = () => `pbr-${mapping}-${fragment.length}`;
  return mat;
}

function build(set: PbrMapSet, params: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({
    map: set.map,
    bumpMap: set.bumpMap,
    ...(set.roughnessMap ? { roughnessMap: set.roughnessMap } : {}),
    ...params
  });
}

interface SurfaceDef {
  set: (lib: ReturnType<typeof getSharedPbrLibrary>) => PbrMapSet;
  params: THREE.MeshStandardMaterialParameters;
  metres: number;
}

const SURFACES: Record<SurfaceKind, SurfaceDef> = {
  stucco: { set: (l) => l.stucco, params: { bumpScale: 1.4, roughness: 0.95 }, metres: 6.3 },
  sand: { set: (l) => l.sand, params: { bumpScale: 1.6, roughness: 0.97 }, metres: 6 },
  planks: { set: (l) => l.planks, params: { bumpScale: 1.2, roughness: 0.88 }, metres: 1.2 },
  crate: { set: (l) => l.woodCrate, params: { bumpScale: 2.2, roughness: 0.86 }, metres: 1.2 },
  corrugated: { set: (l) => l.corrugated, params: { bumpScale: 2.4, roughness: 1, metalness: 0.3 }, metres: 2.6 },
  rust: { set: (l) => l.rustMetal, params: { bumpScale: 1, roughness: 1, metalness: 0.55 }, metres: 1.6 }
};

const cache = new Map<string, THREE.MeshStandardMaterial>();

function cachedMaterial(key: string, make: () => THREE.MeshStandardMaterial) {
  let m = cache.get(key);
  if (!m) {
    m = make();
    m.name = key;
    cache.set(key, m);
  }
  return m;
}

/** Surface laid out in world metres, for static axis-aligned geometry (instanced or not). */
export function worldSurface(kind: SurfaceKind, color = '#ffffff') {
  return cachedMaterial(`world:${kind}:${color}`, () => {
    const def = SURFACES[kind];
    return patch(build(def.set(getSharedPbrLibrary()), { ...def.params, color }), 'world', new THREE.Vector2(def.metres, def.metres));
  });
}

/** Surface on the mesh's own UVs, repeated `rx` by `ry` times. */
export function uvSurface(kind: SurfaceKind, color = '#ffffff', rx = 1, ry = 1) {
  return cachedMaterial(`uv:${kind}:${color}:${rx}:${ry}`, () => {
    const def = SURFACES[kind];
    return patch(build(def.set(getSharedPbrLibrary()), { ...def.params, color }), 'uv', new THREE.Vector2(rx, ry));
  });
}

/** Open terrain: sand sheet plus macro variation, tinted by the map's ground colour. */
export function groundSurface(color: string) {
  return cachedMaterial(`ground:${color}`, () => {
    const def = SURFACES.sand;
    return patch(build(getSharedPbrLibrary().sand, { ...def.params, color }), 'world', new THREE.Vector2(def.metres, def.metres), GROUND_MACRO);
  });
}

/** Instanced road boxes: 12 m of road per sheet, blending into the terrain at both edges. */
export function roadSurface() {
  return cachedMaterial('road', () =>
    patch(build(getSharedPbrLibrary().asphalt, { bumpScale: 1, roughness: 1, transparent: true }), 'road', new THREE.Vector2(1, 12), ROAD_EDGE));
}

/** Plain untextured material (door brass, loot glow), shared by its parameters. */
export function plainSurface(key: string, params: THREE.MeshStandardMaterialParameters) {
  return cachedMaterial(`plain:${key}`, () => new THREE.MeshStandardMaterial(params));
}
