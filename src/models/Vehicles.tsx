import { useMemo } from 'react';
import * as THREE from 'three';
import { StaticBatch } from '../scene/StaticBatch';

type P3 = [number, number, number];

/** Round tube through points: frames, exhausts and handlebars */
function Tube({ pts, r, children, seg = 24 }: { pts: P3[]; r: number; seg?: number; children: React.ReactNode }) {
  const geo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.3), seg, r, 8), []);
  return <mesh geometry={geo} castShadow>{children}</mesh>;
}

const Chrome = () => <meshStandardMaterial color="#c9ccd0" metalness={1} roughness={0.2} />;
const Black = () => <meshStandardMaterial color="#141416" metalness={0.4} roughness={0.6} />;
const Rubber = () => <meshStandardMaterial color="#131313" roughness={0.95} />;
const Alloy = () => <meshStandardMaterial color="#8b8f94" metalness={0.8} roughness={0.4} />;

export function BikeWheel() {
  return (
    <StaticBatch>
      <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
        <torusGeometry args={[0.285, 0.048, 12, 40]} />
        <Rubber />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.243, 0.014, 8, 40]} />
        <Chrome />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.045, 0.045, 0.15, 14]} />
        <Alloy />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[-0.055, 0, 0]}>
        <cylinderGeometry args={[0.105, 0.105, 0.006, 24]} />
        <Alloy />
      </mesh>
      {Array.from({ length: 28 }, (_, i) => {
        const a = (i / 28) * Math.PI * 2;
        return (
          <mesh key={i} position={[(i % 2 ? 1 : -1) * 0.02, Math.cos(a) * 0.14, Math.sin(a) * 0.14]} rotation={[a + (i % 4 < 2 ? 0.22 : -0.22), 0, 0]}>
            <cylinderGeometry args={[0.0018, 0.0018, 0.21, 3]} />
            <Chrome />
          </mesh>
        );
      })}
    </StaticBatch>
  );
}

function Fender({ z, from, to, color }: { z: number; from: number; to: number; color: string }) {
  const geo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.365, 0.365, 0.13, 20, 1, true, from, to - from);
    g.rotateZ(Math.PI / 2);
    return g;
  }, [from, to]);
  return (
    <mesh geometry={geo} position={[0, 0.333, z]} castShadow>
      <meshStandardMaterial color={color} metalness={0.45} roughness={0.28} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** Classic 350 single. Built in ground coordinates, then dropped 0.72 m to the vehicle origin. Faces -z. */
export function BulletMotorcycle({
  frontWheelRef, rearWheelRef, paint = '#16241c'
}: {
  frontWheelRef?: React.RefObject<THREE.Group>;
  rearWheelRef?: React.RefObject<THREE.Group>;
  paint?: string;
}) {
  const tank = useMemo(() => {
    const g = new THREE.SphereGeometry(1, 28, 18);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      // Teardrop: broad at the headstock, narrow at the seat, flat underneath
      p.setXYZ(i, p.getX(i) * (0.155 - z * 0.045), Math.max(-0.55, p.getY(i)) * 0.135, z * 0.31);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const seat = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.13, 0); s.quadraticCurveTo(-0.15, 0.075, 0, 0.085); s.quadraticCurveTo(0.15, 0.075, 0.13, 0); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.62, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 10 });
    return g;
  }, []);
  const Paint = () => <meshStandardMaterial color={paint} metalness={0.45} roughness={0.22} />;

  return (
    <group position={[0, -0.72, 0]}>
      <group ref={rearWheelRef} position={[0, 0.333, 0.68]}><BikeWheel /></group>
      <group ref={frontWheelRef} position={[0, 0.333, -0.71]}><BikeWheel /></group>
      <StaticBatch rebuildKey={paint}>
        {/* Frame */}
        <Tube r={0.018} pts={[[0, 0.93, -0.42], [0, 0.6, -0.3], [0, 0.27, -0.2], [0, 0.24, 0.2], [0, 0.4, 0.34]]}><Black /></Tube>
        <Tube r={0.018} pts={[[0, 0.9, -0.4], [0, 0.76, 0], [0, 0.72, 0.3]]}><Black /></Tube>
        {[-1, 1].map((s) => (
          <group key={s}>
            <Tube r={0.014} pts={[[s * 0.05, 0.74, 0.1], [s * 0.12, 0.74, 0.5], [s * 0.12, 0.7, 0.86]]}><Black /></Tube>
            <Tube r={0.016} pts={[[s * 0.08, 0.36, 0.22], [s * 0.095, 0.335, 0.68]]}><Black /></Tube>
            {/* Twin shocks */}
            <Tube r={0.011} pts={[[s * 0.12, 0.7, 0.54], [s * 0.115, 0.36, 0.66]]}><Chrome /></Tube>
            <Tube r={0.026} pts={[[s * 0.12, 0.66, 0.555], [s * 0.117, 0.46, 0.625]]}><Black /></Tube>
            {/* Telescopic fork */}
            <Tube r={0.017} pts={[[s * 0.085, 0.98, -0.44], [s * 0.085, 0.6, -0.6]]}><Chrome /></Tube>
            <Tube r={0.025} pts={[[s * 0.085, 0.64, -0.585], [s * 0.085, 0.32, -0.71]]}><Alloy /></Tube>
            {/* Handlebar, grip and mirror */}
            <Tube r={0.011} pts={[[0, 1.0, -0.42], [s * 0.12, 1.05, -0.42], [s * 0.24, 1.09, -0.3], [s * 0.4, 1.085, -0.2]]}><Chrome /></Tube>
            <Tube r={0.017} seg={4} pts={[[s * 0.29, 1.088, -0.265], [s * 0.41, 1.084, -0.195]]}><Rubber /></Tube>
            <Tube r={0.005} pts={[[s * 0.25, 1.09, -0.3], [s * 0.34, 1.26, -0.32]]}><Chrome /></Tube>
            <mesh position={[s * 0.36, 1.29, -0.32]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.058, 0.05, 0.02, 20]} /><Chrome /></mesh>
            {/* Side cover, knee pad, foot peg, indicators */}
            <mesh position={[s * 0.115, 0.55, 0.24]} rotation={[0, 0, Math.PI / 2]} scale={[1, 1, 1.25]} castShadow><cylinderGeometry args={[0.115, 0.125, 0.06, 24]} /><Paint /></mesh>
            <mesh position={[s * 0.147, 0.85, -0.03]} scale={[0.012, 0.05, 0.12]}><sphereGeometry args={[1, 14, 10]} /><Rubber /></mesh>
            <mesh position={[s * 0.2, 0.34, 0.1]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.014, 0.014, 0.13, 8]} /><Rubber /></mesh>
            {[-0.5, 0.95].map((z) => (
              <mesh key={z} position={[s * 0.17, z < 0 ? 0.88 : 0.68, z]}><sphereGeometry args={[0.027, 10, 8]} /><meshStandardMaterial color="#c56a12" roughness={0.25} /></mesh>
            ))}
          </group>
        ))}
        {/* Engine: crankcase, finned barrel, head */}
        <mesh position={[0, 0.35, 0.0]} castShadow><boxGeometry args={[0.2, 0.17, 0.4]} /><Alloy /></mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.11, 0.35, s > 0 ? -0.06 : 0.02]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.105, 0.115, 0.045, 24]} /><Chrome /></mesh>
        ))}
        {Array.from({ length: 10 }, (_, i) => (
          <mesh key={i} position={[0, 0.455 + i * 0.025, -0.1 - i * 0.004]}><boxGeometry args={[i > 6 ? 0.2 : 0.18, 0.012, 0.19]} /><Alloy /></mesh>
        ))}
        <mesh position={[0, 0.57, -0.11]}><cylinderGeometry args={[0.07, 0.07, 0.26, 16]} /><Black /></mesh>
        <Tube r={0.022} pts={[[0.03, 0.66, -0.2], [0.08, 0.56, -0.33], [0.12, 0.33, -0.24], [0.15, 0.27, 0.1]]}><Chrome /></Tube>
        <Tube r={0.042} pts={[[0.155, 0.27, 0.1], [0.17, 0.29, 0.5], [0.175, 0.31, 0.95]]}><Chrome /></Tube>
        {/* Tank with chrome filler and gold pinstripe */}
        <mesh geometry={tank} position={[0, 0.86, -0.12]} castShadow><Paint /></mesh>
        <mesh position={[0, 0.995, -0.14]}><cylinderGeometry args={[0.032, 0.036, 0.02, 18]} /><Chrome /></mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.157, 0.885, -0.2]} rotation={[0, s * 0.1, 0]}><boxGeometry args={[0.004, 0.022, 0.13]} /><meshStandardMaterial color="#b8923f" metalness={0.9} roughness={0.3} /></mesh>
        ))}
        <mesh geometry={seat} position={[0, 0.77, 0.17]} castShadow><meshStandardMaterial color="#2c1e16" roughness={0.75} /></mesh>
        {/* Arc angles run from the back of the wheel (0) over the top (PI/2) to the front (PI) */}
        <Fender z={0.68} from={Math.PI * 0.13} to={Math.PI * 0.72} color={paint} />
        <Fender z={-0.71} from={Math.PI * 0.14} to={Math.PI * 0.82} color={paint} />
        {/* Headlamp nacelle and clocks */}
        <mesh position={[0, 0.93, -0.53]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.085, 0.092, 0.13, 26]} /><Paint /></mesh>
        <mesh position={[0, 0.93, -0.6]} rotation={[0, 0, 0]}><torusGeometry args={[0.092, 0.01, 8, 28]} /><Chrome /></mesh>
        <mesh position={[0, 0.93, -0.6]} rotation={[0, Math.PI, 0]}><circleGeometry args={[0.088, 24]} /><meshStandardMaterial color="#fff6dc" emissive="#ffe2a8" emissiveIntensity={0.9} roughness={0.1} /></mesh>
        <mesh position={[0, 1.03, -0.47]} rotation={[0.55, 0, 0]}><cylinderGeometry args={[0.045, 0.045, 0.035, 20]} /><Black /></mesh>
        {/* Tail lamp and Bagmati number plate */}
        <mesh position={[0, 0.71, 1.0]}><boxGeometry args={[0.1, 0.065, 0.05]} /><meshStandardMaterial color="#8f1010" emissive="#ff1a10" emissiveIntensity={0.7} roughness={0.25} /></mesh>
        <mesh position={[0, 0.6, 1.03]} rotation={[-0.12, 0, 0]}><boxGeometry args={[0.19, 0.12, 0.008]} /><meshStandardMaterial color="#8c1c1c" roughness={0.5} /></mesh>
      </StaticBatch>
    </group>
  );
}

function profile(points: [number, number][], width: number, bevel: number) {
  const s = new THREE.Shape();
  points.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

function CarWheels({ x, zs, r }: { x: number; zs: number[]; r: number }) {
  return (
    <>
      {zs.flatMap((z) => [-1, 1].map((s) => (
        <group key={`${z}${s}`} position={[s * x, r, z]} rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow><cylinderGeometry args={[r, r, 0.17, 22]} /><Rubber /></mesh>
          <mesh><cylinderGeometry args={[r * 0.6, r * 0.6, 0.18, 14]} /><Alloy /></mesh>
        </group>
      )))}
    </>
  );
}

/** Small city hatchback, the shape of most Kathmandu taxis. Faces +z. */
export function Hatchback({ color, taxi = false }: { color: string; taxi?: boolean }) {
  const { body, cabin } = useMemo(() => ({
    body: profile([[-1.62, 0.3], [-1.66, 0.62], [-1.56, 0.92], [0.72, 0.94], [1.42, 0.8], [1.62, 0.6], [1.62, 0.3]], 1.46, 0.06),
    cabin: profile([[-1.5, 0.9], [-1.32, 1.36], [-1.1, 1.42], [0.02, 1.42], [0.2, 1.37], [0.78, 0.9]], 1.3, 0.05)
  }), []);
  const Paint = () => <meshStandardMaterial color={color} metalness={0.4} roughness={0.32} />;
  return (
    <StaticBatch rebuildKey={color}>
      <mesh geometry={body} castShadow><Paint /></mesh>
      <mesh geometry={cabin} castShadow><meshStandardMaterial color="#141a1f" metalness={0.6} roughness={0.12} /></mesh>
      <mesh position={[0, 1.465, -0.55]} castShadow><boxGeometry args={[1.22, 0.05, 1.18]} /><meshStandardMaterial color={taxi ? '#e9e7e0' : color} metalness={0.35} roughness={0.35} /></mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* Pillars between the windows */}
          {[-1.12, -0.42].map((z) => <mesh key={z} position={[s * 0.655, 1.17, z]}><boxGeometry args={[0.015, 0.48, 0.07]} /><Paint /></mesh>)}
          <mesh position={[s * 0.735, 0.62, -0.05]}><boxGeometry args={[0.012, 0.04, 2.5]} /><Black /></mesh>
          <mesh position={[s * 0.78, 0.98, 0.52]}><boxGeometry args={[0.14, 0.1, 0.07]} /><Black /></mesh>
          <mesh position={[s * 0.55, 0.68, 1.62]}><boxGeometry args={[0.28, 0.14, 0.1]} /><meshStandardMaterial color="#f5f1e4" emissive="#ffe9bd" emissiveIntensity={0.5} roughness={0.15} /></mesh>
          <mesh position={[s * 0.6, 0.74, -1.68]}><boxGeometry args={[0.16, 0.24, 0.06]} /><meshStandardMaterial color="#7d1212" emissive="#ff1a10" emissiveIntensity={0.35} roughness={0.25} /></mesh>
        </group>
      ))}
      <mesh position={[0, 0.36, 1.66]}><boxGeometry args={[1.42, 0.17, 0.12]} /><Black /></mesh>
      <mesh position={[0, 0.36, -1.7]}><boxGeometry args={[1.42, 0.17, 0.12]} /><Black /></mesh>
      <mesh position={[0, 0.56, 1.69]}><boxGeometry args={[0.6, 0.09, 0.03]} /><Black /></mesh>
      <mesh position={[0, 0.36, 1.725]}><boxGeometry args={[0.44, 0.1, 0.01]} /><meshStandardMaterial color={taxi ? '#1d1d1d' : '#8c1c1c'} roughness={0.5} /></mesh>
      {taxi && <mesh position={[0, 1.56, -0.4]}><boxGeometry args={[0.42, 0.13, 0.16]} /><meshStandardMaterial color="#e8b21c" emissive="#ffb300" emissiveIntensity={0.3} /></mesh>}
      <CarWheels x={0.66} zs={[-1.05, 1.0]} r={0.29} />
    </StaticBatch>
  );
}

/** Safa Tempo: three-wheeled electric microbus. Faces +z. */
export function NepaliTempo() {
  const shell = useMemo(() => profile([[-1.5, 0.35], [-1.52, 1.66], [-1.4, 1.78], [0.75, 1.78], [0.98, 1.6], [1.3, 0.98], [1.42, 0.62], [1.36, 0.35]], 1.36, 0.06), []);
  return (
    <StaticBatch>
      <mesh geometry={shell} castShadow><meshStandardMaterial color="#d8d9d4" metalness={0.2} roughness={0.45} /></mesh>
      <mesh position={[0, 0.62, -0.1]}><boxGeometry args={[1.385, 0.34, 2.7]} /><meshStandardMaterial color="#24568a" metalness={0.25} roughness={0.42} /></mesh>
      <mesh position={[0, 1.3, -0.35]}><boxGeometry args={[1.38, 0.46, 1.95]} /><meshStandardMaterial color="#141a1f" metalness={0.6} roughness={0.15} /></mesh>
      <mesh position={[0, 1.31, 1.145]} rotation={[-0.475, 0, 0]}><boxGeometry args={[1.18, 0.56, 0.03]} /><meshStandardMaterial color="#141a1f" metalness={0.6} roughness={0.12} /></mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          {[-0.95, -0.35, 0.25].map((z) => <mesh key={z} position={[s * 0.695, 1.3, z]}><boxGeometry args={[0.012, 0.48, 0.07]} /><meshStandardMaterial color="#d8d9d4" roughness={0.45} /></mesh>)}
          <mesh position={[s * 0.45, 0.72, 1.42]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.09, 0.09, 0.05, 18]} /><meshStandardMaterial color="#f5f1e4" emissive="#ffe9bd" emissiveIntensity={0.5} /></mesh>
        </group>
      ))}
      <mesh position={[0, 0.25, 1.05]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.25, 0.25, 0.14, 20]} /><Rubber /></mesh>
      <CarWheels x={0.62} zs={[-0.95]} r={0.26} />
    </StaticBatch>
  );
}
