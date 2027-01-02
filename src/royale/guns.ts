import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GUNS, ITEMS } from '../../shared/royale.mjs';

const STEEL = '#25282b', DARK = '#15171a', WOOD = '#6b3d1f', TAN = '#8a7656', OLIVE = '#4a5138';
const geos = new Map<string, THREE.BufferGeometry>();
let mat: THREE.MeshStandardMaterial | null = null;
const part = (g: THREE.BufferGeometry, hex: string) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); const c = new THREE.Color(hex), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const k = 0.86 + ((i * 7919) % 29) / 100; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; } q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string, rx = 0) => part(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), hex);
const tube = (r: number, len: number, y: number, z: number, hex: string, x = 0) => part(new THREE.CylinderGeometry(r, r, len, 10).rotateX(Math.PI / 2).translate(x, y, z), hex);

/** Shapes differ where it shows: length, stock, magazine, sights. Grip at the origin, barrel along +z. */
function gunParts(k: string, scope: number) {
  const kind = GUNS[k]?.kind, L: THREE.BufferGeometry[] = [];
  const body = k === 'akm' || k === 'kar98' || k === 's686' ? WOOD : k === 'awm' ? OLIVE : k === 'm24' ? TAN : DARK;
  if (kind === 'pistol') {
    L.push(box(0.028, 0.034, 0.19, 0, 0.055, 0.06, STEEL), box(0.027, 0.1, 0.045, 0, -0.005, -0.012, DARK, 0.2), tube(0.008, 0.03, 0.058, 0.165, DARK), box(0.008, 0.012, 0.01, 0, 0.077, 0.14, DARK), box(0.006, 0.02, 0.045, 0, 0.022, 0.035, DARK));
    return L;
  }
  const long = kind === 'sniper' ? 0.66 : kind === 'smg' ? 0.22 : kind === 'shotgun' ? 0.48 : 0.42;
  L.push(box(0.036, 0.06, 0.26, 0, 0.075, 0.07, STEEL), box(0.03, 0.095, 0.036, 0, -0.005, -0.018, body, 0.32), box(0.006, 0.02, 0.05, 0, 0.028, 0.032, DARK));
  L.push(box(0.032, 0.04, 0.2, 0, 0.055, -0.14, body, 0.1), box(0.036, 0.115, 0.08, 0, 0.03, -0.265, body, 0.1), box(0.037, 0.12, 0.012, 0, 0.026, -0.31, DARK, 0.1));
  L.push(box(0.044, 0.046, kind === 'sniper' ? 0.3 : 0.18, 0, 0.066, kind === 'sniper' ? 0.33 : 0.28, body));
  if (k === 's686') L.push(tube(0.012, long, 0.078, 0.2 + long / 2 + 0.1, STEEL, -0.013), tube(0.012, long, 0.078, 0.2 + long / 2 + 0.1, STEEL, 0.013)); else L.push(tube(kind === 'shotgun' ? 0.013 : 0.0095, long, 0.078, 0.2 + long / 2 + 0.08, DARK), tube(0.015, 0.06, 0.078, 0.28 + long, STEEL));
  if (k === 'akm') for (let i = 0; i < 5; i++) L.push(box(0.026, 0.048, 0.06 - i * 0.002, 0, 0.022 - i * 0.04, 0.125 + i * i * 0.0052, STEEL, -0.08 - i * 0.1));
  else if (k === 'm416' || k === 'ump' || k === 's12k' || k === 'awm') L.push(box(0.026, k === 'awm' ? 0.07 : 0.17, 0.058, 0, k === 'awm' ? 0.02 : -0.03, 0.115, DARK, -0.1));
  if (kind === 'sniper') L.push(tube(0.006, 0.05, 0.085, -0.02, STEEL, 0.035), box(0.016, 0.016, 0.016, 0.06, 0.083, -0.02, STEEL));
  if (scope) L.push(tube(0.019, 0.11 + scope * 0.022, 0.142, 0.05, DARK), tube(0.025, 0.035, 0.142, 0.12 + scope * 0.011, DARK), box(0.014, 0.03, 0.03, 0, 0.115, 0.02, DARK), box(0.014, 0.03, 0.03, 0, 0.115, 0.08, DARK));
  else L.push(box(0.01, 0.045, 0.014, 0, 0.11, 0.24 + long * 0.7, DARK), box(0.02, 0.016, 0.03, 0, 0.115, 0.0, DARK));
  return L;
}
export const gunMaterial = () => (mat ??= new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.42 }));
export function gunGeometry(k: string, scope = 0) {
  const id = `${k}:${scope}`;
  let g = geos.get(id);
  if (!g) { g = mergeGeometries(gunParts(k, scope)); geos.set(id, g); }
  return g;
}

const AMMO: Record<string, string> = { a9: '#c9a03a', a556: '#4f8a4a', a762: '#b06a2c', a12: '#b0302a', a300: '#3f6fa8' };
/** What lies on the ground */
export function lootGeometry(k: string) {
  if (GUNS[k]) return gunGeometry(k).clone().rotateZ(Math.PI / 2).translate(0, 0.06, -0.15).scale(1.25, 1.25, 1.25);
  const id = `loot:${k}`;
  let g = geos.get(id);
  if (g) return g;
  const L: THREE.BufferGeometry[] = [], i = ITEMS[k], lv = i?.level ?? 0, tone = ['', '#8a8f86', '#5d6b4a', '#2f3436'][lv];
  if (i?.gear === 'vest') L.push(box(0.42, 0.14, 0.5, 0, 0.09, 0, tone), box(0.3, 0.05, 0.16, 0, 0.17, 0.08, DARK), box(0.1, 0.06, 0.1, -0.13, 0.18, -0.12, tone), box(0.1, 0.06, 0.1, 0.13, 0.18, -0.12, tone), box(0.07, 0.05, 0.2, -0.13, 0.13, 0.32, DARK), box(0.07, 0.05, 0.2, 0.13, 0.13, 0.32, DARK));
  else if (i?.gear === 'helm') L.push(part(new THREE.SphereGeometry(0.17, 16, 10, 0, 6.3, 0, 1.75).scale(1, 0.95, 1.18), tone), box(0.24, 0.025, 0.1, 0, 0.02, 0.19, tone, 0.2)), L.push(...(lv > 2 ? [box(0.22, 0.1, 0.02, 0, 0.04, 0.2, '#0b0d10')] : []));
  else if (i?.gear === 'bag') { const s = 0.75 + lv * 0.16; L.push(box(0.34 * s, 0.24 * s, 0.5 * s, 0, 0.13 * s, 0, tone), box(0.26 * s, 0.1 * s, 0.26 * s, 0, 0.29 * s, 0.04, tone), box(0.05, 0.02, 0.44 * s, -0.1, 0.02, 0.1, DARK), part(new THREE.CylinderGeometry(0.06 * s, 0.06 * s, 0.36 * s, 10).rotateZ(Math.PI / 2).translate(0, 0.14 * s, -0.3 * s), TAN)); }
  else if (AMMO[k]) L.push(box(0.2, 0.1, 0.13, 0, 0.05, 0, AMMO[k]), box(0.205, 0.03, 0.135, 0, 0.075, 0, '#e8dfc8'), ...[0, 1, 2].map((n) => tube(0.011, 0.07, 0.11, 0.0, '#d9b25a', -0.05 + n * 0.05)));
  else if (k === 'aid') L.push(box(0.3, 0.14, 0.22, 0, 0.08, 0, '#b3241f'), box(0.12, 0.01, 0.04, 0, 0.153, 0, '#fff'), box(0.04, 0.01, 0.12, 0, 0.153, 0, '#fff'));
  else if (k === 'bandage') L.push(part(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 14).translate(0, 0.045, 0), '#ece6d8'), part(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 14).translate(0.12, 0.04, 0.02), '#e0d8c6'));
  else if (k === 'drink') L.push(part(new THREE.CylinderGeometry(0.035, 0.035, 0.14, 14).translate(0, 0.07, 0), '#2456a6'), part(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 14).translate(0, 0.07, 0), '#d8dde2'));
  else if (k === 'nade') L.push(part(new THREE.SphereGeometry(0.055, 12, 9).scale(1, 1.2, 1).translate(0, 0.065, 0), OLIVE), part(new THREE.CylinderGeometry(0.018, 0.022, 0.05, 8).translate(0, 0.14, 0), STEEL), box(0.012, 0.08, 0.02, 0.03, 0.12, 0, STEEL));
  else L.push(tube(0.032, 0.18, 0.04, 0, DARK), tube(0.04, 0.05, 0.04, 0.1, DARK), box(0.03, 0.03, 0.05, 0, 0.08, 0, DARK));
  g = mergeGeometries(L).scale(1.2, 1.2, 1.2);
  geos.set(id, g);
  return g;
}
