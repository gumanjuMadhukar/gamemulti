import { ReactNode, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const round = (n: number) => Math.round(n * 5) / 5;

/**
 * Draws a subtree of never-moving meshes with a handful of draw calls.
 * Colours are baked into vertices so meshes that differ only by colour share one batch.
 * Children must not animate: they are hidden once merged.
 */
export function StaticBatch({ children, rebuildKey }: { children: ReactNode; rebuildKey?: unknown }) {
  const source = useRef<THREE.Group>(null);
  const target = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const src = source.current;
    const out = target.current;
    if (!src || !out) return;
    src.updateWorldMatrix(true, true);
    const inv = src.matrixWorld.clone().invert();
    const groups = new Map<string, { geos: THREE.BufferGeometry[]; mat: THREE.Material; cast: boolean; receive: boolean }>();

    src.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return;
      const m = mesh.material as THREE.MeshStandardMaterial;
      const lit = m.type === 'MeshStandardMaterial';
      const glow = lit && m.emissiveIntensity > 0 && m.emissive.getHex() !== 0;
      const key = [
        m.type, m.side, m.transparent, m.opacity, m.map?.uuid, m.normalMap?.uuid, m.alphaTest, m.toneMapped,
        lit ? `${round(m.roughness)}|${round(m.metalness)}` : '',
        glow ? `${m.emissive.getHexString()}|${m.emissiveIntensity}` : ''
      ].join();

      let geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      for (const name of Object.keys(geo.attributes)) {
        if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      }
      geo.morphAttributes = {};
      const mat4 = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
      geo.applyMatrix4(mat4);
      const n = geo.attributes.position.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) m.color.toArray(col, i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

      let g = groups.get(key);
      if (!g) {
        const mat = m.clone();
        mat.color.set('#ffffff');
        mat.vertexColors = true;
        g = { geos: [], mat, cast: false, receive: false };
        groups.set(key, g);
      }
      g.geos.push(geo);
      g.cast ||= mesh.castShadow;
      g.receive ||= lit;
    });

    const made: THREE.Mesh[] = [];
    groups.forEach((g) => {
      const merged = mergeGeometries(g.geos, false);
      g.geos.forEach((x) => x.dispose());
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, g.mat);
      mesh.castShadow = g.cast;
      mesh.receiveShadow = g.receive;
      out.add(mesh);
      made.push(mesh);
    });
    src.visible = false;

    return () => {
      src.visible = true;
      made.forEach((m) => {
        out.remove(m);
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
    };
  }, [rebuildKey]);

  return (
    <>
      <group ref={source}>{children}</group>
      <group ref={target} />
    </>
  );
}

/** Box whose UVs are in metres, so textures keep their real-world scale on any size of wall. */
export function WorldBox({ args, tile = 1.8 }: { args: [number, number, number]; tile?: number }) {
  const ref = useRef<THREE.BoxGeometry>(null);
  const [w, h, d] = args;
  useLayoutEffect(() => {
    const uv = ref.current?.attributes.uv as THREE.BufferAttribute | undefined;
    if (!uv) return;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    // Face corner UVs are always (0,1) (1,1) (0,0) (1,0) in BoxGeometry
    for (let f = 0; f < 6; f++) {
      const [u, v] = [dims[f][0] / tile, dims[f][1] / tile];
      [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(([a, b], k) => uv.setXY(f * 4 + k, a * u, b * v));
    }
    uv.needsUpdate = true;
  }, [w, h, d, tile]);
  return <boxGeometry ref={ref} args={args} />;
}
