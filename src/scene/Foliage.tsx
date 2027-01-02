import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { leafTexture, rng } from '../utils/textures';

export interface Plant { x: number; z: number; scale: number; bush?: boolean }

export function crown(cards: number, rad: number, squash: number, cy: number, size: number, seed: number) {
  const r = rng(seed);
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < cards; i++) {
    const a = r() * Math.PI * 2;
    const y = r() * 2 - 1;
    const q = Math.sqrt(1 - y * y);
    const d = rad * (0.55 + r() * 0.45);
    const c = new THREE.Vector3(Math.cos(a) * q * d, y * d * squash + cy, Math.sin(a) * q * d);
    const g = new THREE.PlaneGeometry(size * (0.8 + r() * 0.5), size * (0.8 + r() * 0.5));
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r() * 3, r() * 6, r() * 3)));
    g.translate(c.x, c.y, c.z);
    // Normals point away from the crown centre so light wraps around the whole canopy
    const p = g.attributes.position;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.set(p.getX(k), (p.getY(k) - cy) / squash, p.getZ(k));
      const shade = 0.4 + 0.75 * Math.min(1, v.length() / rad) * (0.65 + (0.35 * (v.y + rad)) / (2 * rad));
      v.normalize();
      n.setXYZ(k, v.x, v.y, v.z);
      col.fill(shade, k * 3, k * 3 + 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geos.push(g);
  }
  return mergeGeometries(geos)!;
}

export function trunk() {
  const parts = [new THREE.CylinderGeometry(0.13, 0.27, 2.6, 8).translate(0, 1.3, 0)];
  for (let i = 0; i < 5; i++) {
    parts.push(new THREE.CylinderGeometry(0.035, 0.1, 1.9, 5).translate(0, 0.95, 0).rotateZ(0.55 + (i % 2) * 0.25).rotateY(i * 1.256).translate(0, 2.2, 0));
  }
  return mergeGeometries(parts)!;
}

function Instances({ plants, geometry, children }: { plants: Plant[]; geometry: THREE.BufferGeometry; children: React.ReactNode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    plants.forEach((p, i) => {
      o.position.set(p.x, 0, p.z);
      o.rotation.y = (p.x * 7.3 + p.z * 3.1) % 6.28;
      o.scale.set(p.scale, p.scale * (0.9 + (Math.abs(p.x * 3.7) % 0.25)), p.scale);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [plants]);
  return (
    <instancedMesh key={plants.length} ref={ref} args={[geometry, undefined, plants.length]} castShadow receiveShadow>
      {children}
    </instancedMesh>
  );
}

export function Foliage({ plants }: { plants: Plant[] }) {
  const res = useMemo(() => ({ leaf: leafTexture(), tree: crown(70, 1.75, 0.8, 4.1, 1.5, 8), bush: crown(26, 0.55, 0.75, 0.42, 0.62, 9), trunk: trunk() }), []);
  useEffect(() => () => Object.values(res).forEach((x) => x.dispose()), [res]);
  const trees = useMemo(() => plants.filter((p) => !p.bush), [plants]);
  const bushes = useMemo(() => plants.filter((p) => p.bush), [plants]);
  const leaves = <meshStandardMaterial map={res.leaf} alphaTest={0.45} side={THREE.DoubleSide} vertexColors roughness={0.85} envMapIntensity={0.5} />;
  return (
    <group name="foliage">
      {trees.length > 0 && <Instances plants={trees} geometry={res.trunk}><meshStandardMaterial color="#5a4a3c" roughness={0.95} /></Instances>}
      {trees.length > 0 && <Instances plants={trees} geometry={res.tree}>{leaves}</Instances>}
      {bushes.length > 0 && <Instances plants={bushes} geometry={res.bush}>{leaves}</Instances>}
    </group>
  );
}
