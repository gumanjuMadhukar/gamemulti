import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Ware, WareKind, WARES } from '../data/goods';

type G = THREE.BufferGeometry;
/** Same attributes everywhere, and the colour in the points, so that a whole stall is one mesh */
const dye = (g: G, hex: string) => {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new THREE.Color(hex), out = new Float32Array(n * 3);
  q.deleteAttribute('uv');
  for (let i = 0; i < n; i++) c.toArray(out, i * 3);
  q.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return q;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string) => dye(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);
const can = (r0: number, r1: number, h: number, x: number, y: number, z: number, hex: string, seg = 16) => dye(new THREE.CylinderGeometry(r1, r0, h, seg).translate(x, y + h / 2, z), hex);
const ball = (r: number, x: number, y: number, z: number, hex: string, flat = 1) => dye(new THREE.SphereGeometry(r, 12, 8).scale(1, flat, 1).translate(x, y, z), hex);
const ring = (r: number, t: number, x: number, y: number, z: number, hex: string) => dye(new THREE.TorusGeometry(r, t, 6, 20).rotateX(Math.PI / 2).translate(x, y, z), hex);
const turned = (p: [number, number][], hex: string) => dye(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 18), hex);

const SHAPES: Record<Ware['shape'], (a: string, b: string) => G[]> = {
  bowl: (a, b) => [turned([[0, 0], [0.045, 0], [0.085, 0.055], [0.078, 0.055], [0.04, 0.01]], a), can(0.074, 0.074, 0.006, 0, 0.044, 0, b)],
  box: (a, b) => [box(0.11, 0.15, 0.045, 0, 0, 0, a), box(0.112, 0.05, 0.047, 0, 0.065, 0, b)],
  cup: (a, b) => [turned([[0, 0], [0.028, 0], [0.038, 0.085], [0.034, 0.085], [0.026, 0.006]], b), can(0.034, 0.036, 0.004, 0, 0.07, 0, a), ring(0.02, 0.005, 0.05, 0.045, 0, b).rotateX(0)],
  plate: (a, b) => [can(0.11, 0.14, 0.014, 0, 0, 0, b, 22), ...[0, 1, 2, 3, 4, 5, 6].map((i) => ball(0.03, i ? Math.cos(i * 1.047) * 0.07 : 0, 0.032, i ? Math.sin(i * 1.047) * 0.07 : 0, a, 0.8))],
  cloth: (a, b) => [box(0.3, 0.05, 0.22, 0, 0, 0, a), box(0.3, 0.012, 0.222, 0, 0.018, 0, b), box(0.06, 0.053, 0.223, 0.09, 0, 0, b)],
  mask: (a, b) => [dye(new THREE.SphereGeometry(0.1, 16, 12, 0, Math.PI).scale(1, 1.2, 0.6).translate(0, 0.13, 0), a), ...[-1, 1].flatMap((s) => [ball(0.022, s * 0.038, 0.155, 0.05, '#f7f2e6'), ball(0.01, s * 0.038, 0.155, 0.07, '#15120f'), dye(new THREE.ConeGeometry(0.012, 0.035, 8).rotateX(Math.PI).translate(s * 0.03, 0.065, 0.058), '#f7f2e6')]), box(0.085, 0.018, 0.02, 0, 0.07, 0.045, '#b5261f'), ...[-2, -1, 0, 1, 2].map((i) => dye(new THREE.ConeGeometry(0.022, 0.07, 8).translate(i * 0.04, 0.265 - Math.abs(i) * 0.012, 0), b)), ball(0.016, 0, 0.195, 0.056, b)],
  scroll: (a, b) => [box(0.24, 0.32, 0.01, 0, 0.02, 0, a), box(0.16, 0.22, 0.012, 0, 0.07, 0.002, b), ball(0.045, 0, 0.18, 0.008, '#2c4f8a', 1).scale(1, 1, 0.25).translate(0, 0, 0.007), can(0.01, 0.01, 0.28, 0, 0, 0, '#5b3418').rotateZ(Math.PI / 2).translate(0.14, 0.02, 0)],
  drum: (a, b) => [dye(new THREE.LatheGeometry([[0.07, -0.17], [0.095, 0], [0.065, 0.17]].map(([x, y]) => new THREE.Vector2(x, y)), 20).rotateZ(Math.PI / 2).translate(0, 0.1, 0), a), ...[-1, 1].map((s) => dye(new THREE.CylinderGeometry(0.068, 0.068, 0.01, 20).rotateZ(Math.PI / 2).translate(s * 0.17, 0.1, 0), b)), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => dye(new THREE.BoxGeometry(0.33, 0.005, 0.005).translate(0, 0.088, 0).rotateX(i * 0.785).translate(0, 0.1, 0), b))],
  flute: (a, b) => [dye(new THREE.CylinderGeometry(0.011, 0.011, 0.42, 10).rotateZ(Math.PI / 2).translate(0, 0.012, 0), a), ...[-2, -1, 0, 1, 2, 3].map((i) => ball(0.005, i * 0.035, 0.022, 0, '#1a120a')), ...[-0.19, 0.19].map((x) => dye(new THREE.CylinderGeometry(0.0125, 0.0125, 0.02, 10).rotateZ(Math.PI / 2).translate(x, 0.012, 0), b))],
  singing: (a, b) => [turned([[0, 0], [0.05, 0.004], [0.09, 0.05], [0.088, 0.075], [0.08, 0.072], [0.045, 0.012]], a), dye(new THREE.CylinderGeometry(0.012, 0.014, 0.17, 10).rotateZ(1.1).translate(0.07, 0.09, 0), b)],
  pot: (a, b) => [turned([[0, 0], [0.05, 0], [0.095, 0.08], [0.07, 0.15], [0.035, 0.18], [0.05, 0.21], [0.04, 0.21]], a), ring(0.088, 0.004, 0, 0.09, 0, b)],
  lamp: (a, b) => [turned([[0, 0], [0.06, 0], [0.03, 0.03], [0.075, 0.09], [0.06, 0.17], [0.02, 0.2]], a), ring(0.07, 0.006, 0, 0.09, 0, b), ball(0.014, 0.075, 0.13, 0, '#f0b040', 1.6)],
  cap: (a, b) => [dye(new THREE.CylinderGeometry(0.072, 0.1, 0.1, 22).translate(0, 0.05, 0), a), ring(0.1, 0.007, 0, 0.012, 0, b), ring(0.088, 0.004, 0, 0.05, 0, b)],
  shoes: (a, b) => [-1, 1].flatMap((s) => [box(0.085, 0.018, 0.25, s * 0.06, 0, 0, b), dye(new THREE.SphereGeometry(0.05, 12, 8).scale(0.82, 0.8, 1.5).translate(s * 0.06, 0.035, 0.045), a), box(0.07, 0.06, 0.1, s * 0.06, 0.015, -0.07, a)]),
  bangles: (a, b) => [0, 1, 2, 3, 4, 5].map((i) => ring(0.034, 0.004, 0, 0.006 + i * 0.01, 0, i % 2 ? b : a)),
  bottle: (a, b) => [turned([[0, 0], [0.038, 0], [0.038, 0.16], [0.014, 0.21], [0.014, 0.25], [0, 0.25]], a), can(0.039, 0.039, 0.06, 0, 0.06, 0, b), can(0.016, 0.016, 0.022, 0, 0.24, 0, b)],
  fruit: (a, b) => [[0, 0, 0], [0.07, 0, 0.02], [-0.06, 0, 0.04], [0.01, 0, -0.07], [0.01, 0.06, 0]].flatMap(([x, y, z]) => [ball(0.038, x, y + 0.037, z, a, 0.93), ball(0.006, x, y + 0.074, z, b)]),
  sweets: (a, b) => [can(0.1, 0.12, 0.01, 0, 0, 0, '#c9ced1', 22), ...[0, 1, 2, 3, 4, 5, 6].map((i) => ball(0.028, i < 5 ? Math.cos(i * 1.257) * 0.058 : (i - 5.5) * 0.05, i < 5 ? 0.03 : 0.07, i < 5 ? Math.sin(i * 1.257) * 0.058 : 0, i % 2 ? b : a, 0.85))],
  book: (a, b) => [box(0.15, 0.022, 0.2, 0, 0, 0, a), box(0.144, 0.014, 0.196, 0.005, 0.004, 0, b), box(0.05, 0.024, 0.06, 0, 0, 0.02, b)],
  knife: (a, b) => [dye(new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0], [0.1, 0.012], [0.19, -0.02], [0.25, -0.075], [0.19, -0.075], [0.11, -0.045], [0, -0.022]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.006, bevelEnabled: false }).rotateX(-Math.PI / 2 + 0.1).translate(-0.06, 0.012, -0.03), a), box(0.11, 0.022, 0.026, -0.115, 0.002, -0.018, b)],
  phone: (a, b) => [box(0.1, 0.03, 0.14, 0, 0, 0, b), box(0.06, 0.012, 0.09, 0, 0.03, 0, a)],
  jug: (a, b) => [turned([[0, 0], [0.06, 0], [0.03, 0.03], [0.08, 0.09], [0.065, 0.15], [0.03, 0.18], [0.05, 0.22]], a), dye(new THREE.CylinderGeometry(0.008, 0.014, 0.12, 8).rotateZ(-0.9).translate(0.1, 0.14, 0), b)],
  key: (a, b) => [ring(0.022, 0.004, 0, 0.005, 0, a), box(0.06, 0.006, 0.01, 0.05, 0, 0, a), box(0.05, 0.008, 0.08, -0.055, 0, 0, b)],
  figure: (a, b) => [can(0.07, 0.06, 0.03, 0, 0, 0, b), ball(0.065, 0, 0.05, 0, a, 0.5), dye(new THREE.CylinderGeometry(0.035, 0.05, 0.1, 14).translate(0, 0.1, 0), a), ball(0.032, 0, 0.18, 0, a, 1.15), dye(new THREE.ConeGeometry(0.02, 0.05, 10).translate(0, 0.235, 0), b), ...[-1, 1].map((s) => dye(new THREE.CapsuleGeometry(0.012, 0.07, 4, 8).rotateZ(s * 0.5).translate(s * 0.055, 0.1, 0.02), a)), ring(0.055, 0.005, 0, 0, 0, b).rotateX(Math.PI / 2).translate(0, 0.18, -0.02)]
};

const made = new Map<string, G>();
export function wareGeometry(w: Ware) {
  let g = made.get(w.id);
  if (!g) made.set(w.id, (g = mergeGeometries(SHAPES[w.shape](w.paint[0], w.paint[1]))!));
  return g;
}

const CLOTH: Partial<Record<WareKind, string>> = { craft: '#7d1a20', wood: '#4a3424', music: '#5a2a1a', clothes: '#ece3cf', newari: '#b5261f', curd: '#e9dfc6', tea: '#3f5a3a', cafe: '#2f4a40', beauty: '#8a2f5a', lodge: '#23405f', paper: '#d9c08a', fruit: '#4d6b2f' };
const stalls = new Map<WareKind, G>();
/** A table before the door with everything that is for sale, a cloth over it, and a striped awning */
export function stallGeometry(kind: WareKind) {
  const had = stalls.get(kind);
  if (had) return had;
  const wares: Ware[] = WARES[kind], cloth = CLOTH[kind] ?? '#8a6a3a', parts: G[] = [
    box(1.9, 0.05, 0.56, 0, 0.94, 0.86, '#6e4a2c'), box(1.92, 0.012, 0.58, 0, 0.99, 0.86, cloth), box(1.92, 0.5, 0.012, 0, 0.5, 1.15, cloth), box(1.92, 0.03, 0.016, 0, 0.52, 1.152, '#e7c777'),
    ...[-0.9, 0.9].flatMap((x) => [0.62, 1.1].map((z) => box(0.06, 0.94, 0.06, x, 0, z, '#5d3d22')))
  ];
  for (let i = 0; i < 14; i++) parts.push(dye(new THREE.BoxGeometry(0.16, 0.018, 1.3).rotateX(0.3).translate(-1.04 + i * 0.16, 2.52, 0.38), i % 2 ? '#efe6d2' : cloth));
  for (const x of [-1.05, 1.05]) parts.push(dye(new THREE.CylinderGeometry(0.018, 0.018, 1.15, 6).rotateX(Math.PI / 2 - 0.5).translate(x, 2.14, 0.25), '#3a3a3a'));
  const wide = 1.7 / wares.length;
  wares.forEach((w, i) => {
    const g = wareGeometry(w), x = -0.85 + (i + 0.5) * wide, small = Math.max(1, Math.min(3, Math.floor(wide / 0.16)));
    for (let row = 0; row < 2; row++) for (let k = 0; k < small; k++) parts.push(g.clone().rotateY(Math.sin(i * 7 + k * 3 + row) * 0.25).translate(x + (k - (small - 1) / 2) * 0.16, 1.002, 0.73 + row * 0.22));
  });
  const g = mergeGeometries(parts)!;
  stalls.set(kind, g);
  return g;
}
