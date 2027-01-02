import * as THREE from 'three';
import { ground, heightAt, loadGround } from './groundHeight';

/**
 * Hills without changing the game: everything is still worked out on a flat plane, and the height of the ground is
 * added while drawing, measured from where the player stands. So distances, collisions and multiplayer stay as they are,
 * and around the player "up" is still y = 0.
 */
const params = new THREE.Vector4(0, 0, 1, 0);
/** x: height under the player. y: 1 while hills are on. */
const here = new THREE.Vector4(0, 0, 0, 0);
const empty = new THREE.DataTexture(new Float32Array(1), 1, 1, THREE.RedFormat, THREE.FloatType);
empty.needsUpdate = true;
// three.js copies a material's settings for every material; these have to stay one and the same
const shared = <T extends { clone(): unknown }>(v: T) => { v.clone = () => v; return v; };
shared(params); shared(here);
const map = shared(new THREE.DataTexture(new Float32Array(1), 1, 1, THREE.RedFormat, THREE.FloatType));
map.internalFormat = 'R32F';
map.needsUpdate = true;
const uniforms = { terrainMap: { value: map }, terrainGrid: { value: params }, terrainHere: { value: here } };

const HEAD = `
uniform highp sampler2D terrainMap; uniform vec4 terrainGrid, terrainHere;
#ifdef GROUND_LIFT
attribute float lift;
#endif
float terrainH(vec2 w){
  vec2 size = vec2(textureSize(terrainMap, 0));
  vec2 q = clamp((w - terrainGrid.xy) / terrainGrid.z, vec2(0.), size - 1.001), f = fract(q); ivec2 i = ivec2(q);
  float a = texelFetch(terrainMap, i, 0).r, d = texelFetch(terrainMap, i + 1, 0).r;
  if (f.x > f.y) { float b = texelFetch(terrainMap, i + ivec2(1, 0), 0).r; return a + (b - a) * f.x + (d - b) * f.y; }
  float c = texelFetch(terrainMap, i + ivec2(0, 1), 0).r; return a + (c - a) * f.y + (d - c) * f.x;
}
vec2 terrainSlope(vec2 w){
  if (terrainHere.y == 0.) return vec2(0.);
  float e = terrainGrid.z;
  return vec2(terrainH(w + vec2(e, 0.)) - terrainH(w - vec2(e, 0.)), terrainH(w + vec2(0., e)) - terrainH(w - vec2(0., e))) / (2. * e);
}
float terrainLift(vec2 w){
#if defined( NO_LIFT )
  return 0.;
#elif defined( GROUND_LIFT )
  return (lift - terrainHere.x) * terrainHere.y;
#else
  return terrainHere.y > 0. ? terrainH(w) - terrainHere.x : 0.;
#endif
}`;

/** Runs once, when this file is loaded and so before the first material is drawn */
(function install() {
  const C = THREE.ShaderChunk;
  C.project_vertex = C.project_vertex.replace('mvPosition = modelViewMatrix * mvPosition;', `
#ifdef TERRAIN
  float terrainUp = terrainLift((modelMatrix * mvPosition).xz);
  mvPosition = modelViewMatrix * mvPosition;
  mvPosition.xyz += viewMatrix[1].xyz * terrainUp;
#else
  mvPosition = modelViewMatrix * mvPosition;
#endif`);
  C.worldpos_vertex = C.worldpos_vertex.replace('worldPosition = modelMatrix * worldPosition;', `worldPosition = modelMatrix * worldPosition;
#ifdef TERRAIN
  worldPosition.y += terrainUp;
#endif`);
  for (const k of ['basic', 'lambert', 'phong', 'standard', 'physical', 'toon', 'matcap', 'points', 'dashed', 'depth', 'distanceRGBA', 'normal', 'shadow'] as const) {
    const s = THREE.ShaderLib[k] as { uniforms: Record<string, THREE.IUniform>; vertexShader: string };
    if (!s) continue;
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#define TERRAIN\n#include <common>\n${HEAD}`);
  }
  // Name tags and smoke stand up from a single point
  const sp = THREE.ShaderLib.sprite as { uniforms: Record<string, THREE.IUniform>; vertexShader: string };
  Object.assign(sp.uniforms, uniforms);
  const from = /vec4 mvPosition = modelViewMatrix\s*(\*\s*vec4\( 0\.0, 0\.0, 0\.0, 1\.0 \)|\[ 3 \]);/;
  if (!from.test(sp.vertexShader)) console.warn('Name tags will not follow the hills');
  sp.vertexShader = sp.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace(from, (m) => `${m}\n  mvPosition.xyz += viewMatrix[1].xyz * terrainLift(modelMatrix[3].xz);`);
})();
/** Drawn where it is told to be, hills or not: the sky and things held against the camera */
export function noLift<T extends THREE.Material>(m: T): T { m.defines = { ...m.defines, NO_LIFT: '' }; return m; }

/** For map squares, which know the ground under every point: whole houses stay level on a slope */
export function onGround<T extends THREE.Material>(m: T): T { m.defines = { ...m.defines, GROUND_LIFT: '' }; return m; }
let shade: THREE.MeshDepthMaterial | null = null;
export const groundShadow = () => (shade ??= onGround(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })));
/** For effects with a shader of their own: lifts whatever it computes as modelViewMatrix * vec4(position, 1.) */
export const lifted = (vertex: string) => `${HEAD}\n${vertex.replace(/modelViewMatrix \* vec4\(position, ?1\.0?\)/, '(modelViewMatrix * vec4(position, 1.) + vec4(viewMatrix[1].xyz * terrainLift((modelMatrix * vec4(position, 1.)).xz), 0.))')}`;
export const terrainUniforms = uniforms;

export async function prepareTerrain() {
  const g = await loadGround();
  if (!g || map.image.width === g.nx) return;
  map.image = { data: g.h, width: g.nx, height: g.nz } as never;
  map.dispose();
  map.needsUpdate = true;
  params.set(g.x0, g.z0, g.cell, 0);
}

export const terrain = { on: false, /** What the view follows when that is not the rider */ follow: null as { x: number; z: number } | null };
/** Every frame, before drawing. Hills exist only on the valley map. */
export function setTerrain(on: boolean, x: number, z: number) {
  if (import.meta.env.VITE_TEST && (window as { __flat?: boolean }).__flat) on = false;
  terrain.on = on && !!ground && map.image.width === ground.nx;
  here.set(terrain.on ? heightAt(x, z) : 0, terrain.on ? 1 : 0, 0, 0);
}
/** Height of the ground there, as seen from where the player stands */
export const liftAt = (x: number, z: number) => (terrain.on ? heightAt(x, z) - here.x : 0);
/** Rise per metre along a heading: 0.1 is a 10% climb */
export const gradeAt = (x: number, z: number, fx: number, fz: number) => (terrain.on ? (heightAt(x + fx * 2.5, z + fz * 2.5) - heightAt(x - fx * 2.5, z - fz * 2.5)) / 5 : 0);
/** Metres above sea level */
export const altitudeAt = (x: number, z: number) => (ground?.base ?? 0) + heightAt(x, z);

if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __terrain: { heightAt, gradeAt, altitudeAt, liftAt, terrain } });
