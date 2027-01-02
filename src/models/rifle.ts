import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Person, reachFor } from './people';

let geo: THREE.BufferGeometry | null = null;
let mat: THREE.Material | null = null;
/** An assault rifle with wooden furniture. The grip is at the origin and the barrel points along +z. */
export function rifle() {
  if (!geo) {
    const STEEL = '#25282b', DARK = '#17191b', WOOD = '#6b3d1f';
    const part = (g: THREE.BufferGeometry, hex: string) => {
      const q = g.index ? g.toNonIndexed() : g;
      const c = new THREE.Color(hex), n = q.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = 0.85 + ((i * 7919) % 30) / 100; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
      q.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return q;
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string, rx = 0) => part(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), hex);
    const tube = (r: number, len: number, y: number, z: number, hex: string) => part(new THREE.CylinderGeometry(r, r, len, 10).rotateX(Math.PI / 2).translate(0, y, z), hex);
    const list = [
      box(0.036, 0.062, 0.25, 0, 0.075, 0.07, STEEL), box(0.033, 0.022, 0.23, 0, 0.116, 0.06, DARK),
      box(0.03, 0.095, 0.036, 0, -0.005, -0.018, WOOD, 0.32),
      box(0.032, 0.04, 0.2, 0, 0.055, -0.14, WOOD, 0.1), box(0.036, 0.115, 0.08, 0, 0.03, -0.265, WOOD, 0.1), box(0.037, 0.12, 0.012, 0, 0.026, -0.31, DARK, 0.1),
      box(0.044, 0.046, 0.17, 0, 0.068, 0.28, WOOD), box(0.036, 0.026, 0.15, 0, 0.108, 0.275, WOOD),
      tube(0.0095, 0.44, 0.075, 0.5, DARK), tube(0.009, 0.16, 0.112, 0.42, STEEL), tube(0.014, 0.055, 0.075, 0.74, STEEL),
      box(0.012, 0.055, 0.016, 0, 0.11, 0.66, DARK), box(0.02, 0.018, 0.04, 0, 0.135, 0.17, DARK),
      box(0.006, 0.02, 0.05, 0, 0.028, 0.032, DARK)
    ];
    for (let i = 0; i < 5; i++) list.push(box(0.026, 0.048, 0.06 - i * 0.002, 0, 0.022 - i * 0.04, 0.125 + i * i * 0.0052, STEEL, -0.08 - i * 0.1));
    for (const g of list) g.deleteAttribute('uv');
    geo = mergeGeometries(list);
    mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.42 });
  }
  const m = new THREE.Mesh(geo, mat!);
  m.castShadow = true;
  return m;
}

const v = { hand: new THREE.Vector3(), pole: new THREE.Vector3(), q: new THREE.Quaternion(), chest: new THREE.Vector3(), at: new THREE.Vector3() };
/**
 * Puts the rifle to a person's shoulder and both hands on it, whatever the legs are doing.
 * `gun` must be a child of person.group. `up` runs from 0, carried low across the body, to 1, aiming. `pitch` tilts the aim.
 */
export function shoulder(p: Person, gun: THREE.Object3D, up: number, pitch = 0) {
  const g = p.group;
  g.updateWorldMatrix(true, true);
  g.worldToLocal(p.bones.Spine2.getWorldPosition(v.chest));
  gun.position.set(v.chest.x - 0.13 - 0.02 * up, v.chest.y - 0.13 + 0.2 * up, v.chest.z + 0.2 + 0.1 * up);
  gun.rotation.set((1 - up) * 0.5 - pitch, (1 - up) * 0.62, 0);
  gun.updateWorldMatrix(true, false);
  g.getWorldQuaternion(v.q);
  reachFor(p.bones.R_UpperArm, p.bones.R_Forearm, p.bones.R_Hand, gun.localToWorld(v.hand.set(-0.02, 0.0, -0.085)), v.pole.set(-0.7, -1, -0.2).applyQuaternion(v.q));
  reachFor(p.bones.L_UpperArm, p.bones.L_Forearm, p.bones.L_Hand, gun.localToWorld(v.hand.set(0.035, 0.015, 0.2)), v.pole.set(0.5, -1, 0).applyQuaternion(v.q));
}
