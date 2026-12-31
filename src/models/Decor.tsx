import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const W = 1.25;
const H = 1.55;

/** Flag of Nepal painted to the official construction: crimson field, blue border, white moon and sun */
function flagTexture() {
  const c = document.createElement('canvas');
  c.width = 413;
  c.height = 512;
  const x = c.getContext('2d')!;
  const P = (u: number, v: number): [number, number] => [(u / W) * 413, 512 - (v / H) * 512];
  const outline = () => {
    x.beginPath();
    x.moveTo(...P(0, 0));
    x.lineTo(...P(1.25, 0));
    x.lineTo(...P(0.42, 0.78));
    x.lineTo(...P(1.12, 0.78));
    x.lineTo(...P(0, 1.55));
    x.closePath();
  };
  outline();
  x.fillStyle = '#a5132b';
  x.fill();
  x.lineWidth = 34;
  x.lineJoin = 'miter';
  x.strokeStyle = '#17346b';
  outline();
  x.save();
  x.clip();
  x.stroke();
  x.restore();
  x.fillStyle = '#efece4';
  const rays = (cx: number, cy: number, r0: number, r1: number, n: number) => {
    x.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const r = i % 2 ? r0 : r1;
      x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    x.fill();
  };
  const [mx, my] = P(0.32, 1.0);
  x.beginPath();
  x.arc(mx, my - 14, 44, 0, Math.PI);
  x.arc(mx, my - 32, 47, Math.PI * 0.87, Math.PI * 0.13, true);
  x.fill();
  rays(mx, my - 8, 14, 23, 12);
  const [sx, sy] = P(0.35, 0.36);
  rays(sx, sy, 32, 54, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Double-pennant Flag of Nepal rippling from its pole */
export function NepalFlag({ x, z, height = 6.5 }: { x: number; z: number; height?: number }) {
  const { geo, map, rest } = useMemo(() => {
    const g = new THREE.PlaneGeometry(W, H, 14, 14).translate(W / 2, H / 2, 0);
    return { geo: g, map: flagTexture(), rest: Float32Array.from(g.attributes.position.array) };
  }, []);
  useEffect(() => () => { geo.dispose(); map.dispose(); }, [geo, map]);

  useFrame(({ clock }) => {
    const p = geo.attributes.position;
    const t = clock.elapsedTime;
    for (let i = 0; i < p.count; i++) {
      const u = rest[i * 3];
      p.setZ(i, Math.sin(u * 5 - t * 4.2 + rest[i * 3 + 1]) * 0.09 * u);
      p.setY(i, rest[i * 3 + 1] - u * u * 0.09);
    }
    p.needsUpdate = true;
  });

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, height / 2, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.055, height, 12]} />
        <meshStandardMaterial color="#8d9094" metalness={0.85} roughness={0.35} />
      </mesh>
      <mesh position={[0, height + 0.05, 0]}>
        <sphereGeometry args={[0.07, 14, 10]} />
        <meshStandardMaterial color="#c99a3e" metalness={0.95} roughness={0.3} />
      </mesh>
      <mesh geometry={geo} position={[0.04, height - 1.65, 0]} castShadow>
        <meshStandardMaterial map={map} alphaTest={0.5} side={THREE.DoubleSide} roughness={0.8} />
      </mesh>
    </group>
  );
}

/** Printed cloth banner between two bamboo poles */
export function StreetBanner({ x, z, rotY = 0, map }: { x: number; z: number; rotY?: number; map: THREE.Texture }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      {[-1.65, 1.65].map((px) => (
        <mesh key={px} position={[px, 2.3, 0]} castShadow>
          <cylinderGeometry args={[0.03, 0.045, 4.6, 10]} />
          <meshStandardMaterial color="#7d6a48" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 3.95, 0.02]} castShadow><planeGeometry args={[3.2, 0.8]} /><meshStandardMaterial map={map} roughness={0.9} /></mesh>
      <mesh position={[0, 3.95, 0.01]} rotation={[0, Math.PI, 0]}><planeGeometry args={[3.2, 0.8]} /><meshStandardMaterial map={map} roughness={0.9} /></mesh>
    </group>
  );
}

/** Cast-iron heritage lamp with a glazed lantern */
export function HeritageLamp({ x, z }: { x: number; z: number }) {
  const Iron = () => <meshStandardMaterial color="#17191a" metalness={0.8} roughness={0.4} />;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.12, 0]} castShadow><cylinderGeometry args={[0.2, 0.24, 0.24, 12]} /><Iron /></mesh>
      <mesh position={[0, 0.5, 0]} castShadow><cylinderGeometry args={[0.09, 0.15, 0.6, 12]} /><Iron /></mesh>
      <mesh position={[0, 2.2, 0]} castShadow><cylinderGeometry args={[0.04, 0.065, 3.1, 12]} /><Iron /></mesh>
      {[0.85, 2.6, 3.6].map((y) => <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[0.085, 0.085, 0.06, 14]} /><Iron /></mesh>)}
      <mesh position={[0, 3.98, 0]}><cylinderGeometry args={[0.17, 0.1, 0.44, 6]} /><meshStandardMaterial color="#e9dcc0" emissive="#ffb45e" emissiveIntensity={0.8} roughness={0.3} /></mesh>
      {Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        return <mesh key={i} position={[Math.sin(a) * 0.14, 3.98, Math.cos(a) * 0.14]} rotation={[Math.cos(a) * 0.16, 0, -Math.sin(a) * 0.16]}><cylinderGeometry args={[0.01, 0.01, 0.46, 4]} /><Iron /></mesh>;
      })}
      <mesh position={[0, 4.28, 0]} castShadow><coneGeometry args={[0.23, 0.2, 6]} /><Iron /></mesh>
      <mesh position={[0, 4.44, 0]}><sphereGeometry args={[0.035, 8, 8]} /><Iron /></mesh>
    </group>
  );
}

/** Wind-drifting paper scraps across cobblestones */
export function BlowingPapers() {
  const papers = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ({
        x: Math.cos(i * 1.4) * (6 + (i % 4) * 5),
        z: Math.sin(i * 1.4) * (6 + (i % 4) * 5),
        phase: i * 0.9,
        col: i % 2 === 0 ? '#f5f0e6' : '#cfc6ae'
      })),
    []
  );
  const refs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    papers.forEach((p, i) => {
      const m = refs.current[i];
      if (!m) return;
      m.position.set(p.x + Math.sin(t * 0.45 + p.phase) * 1.4, 0.04 + Math.max(0, Math.sin(t * 1.6 + p.phase)) * 0.08, p.z + Math.cos(t * 0.4 + p.phase) * 0.8);
      m.rotation.set(-Math.PI / 2 + Math.sin(t + p.phase) * 0.15, 0, t * 0.5 + p.phase);
    });
  });

  return (
    <group name="blowing-papers">
      {papers.map((p, i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }} position={[p.x, 0.04, p.z]}>
          <planeGeometry args={[0.15, 0.11]} />
          <meshStandardMaterial color={p.col} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}
