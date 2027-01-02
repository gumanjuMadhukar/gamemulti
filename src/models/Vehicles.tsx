import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
      <meshPhysicalMaterial color={color} metalness={0.45} roughness={0.4} clearcoat={1} clearcoatRoughness={0.08} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** Classic 350 single. Built in ground coordinates, then dropped 0.72 m to the vehicle origin. Faces -z. */
export function BulletMotorcycle({
  frontWheelRef, rearWheelRef, paint = '#16241c'
}: {
  frontWheelRef?: React.Ref<THREE.Group>;
  rearWheelRef?: React.Ref<THREE.Group>;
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
  // An element, not a component: a component made in here would be a new one at every redraw, and its shader built again
  const coat = <meshPhysicalMaterial color={paint} metalness={0.45} roughness={0.38} clearcoat={1} clearcoatRoughness={0.06} />;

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
            <mesh position={[s * 0.115, 0.55, 0.24]} rotation={[0, 0, Math.PI / 2]} scale={[1, 1, 1.25]} castShadow><cylinderGeometry args={[0.115, 0.125, 0.06, 24]} />{coat}</mesh>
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
        <mesh geometry={tank} position={[0, 0.86, -0.12]} castShadow>{coat}</mesh>
        <mesh position={[0, 0.995, -0.14]}><cylinderGeometry args={[0.032, 0.036, 0.02, 18]} /><Chrome /></mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.157, 0.885, -0.2]} rotation={[0, s * 0.1, 0]}><boxGeometry args={[0.004, 0.022, 0.13]} /><meshStandardMaterial color="#b8923f" metalness={0.9} roughness={0.3} /></mesh>
        ))}
        <mesh geometry={seat} position={[0, 0.77, 0.17]} castShadow><meshStandardMaterial color="#2c1e16" roughness={0.75} /></mesh>
        {/* Arc angles run from the back of the wheel (0) over the top (PI/2) to the front (PI) */}
        <Fender z={0.68} from={Math.PI * 0.13} to={Math.PI * 0.72} color={paint} />
        <Fender z={-0.71} from={Math.PI * 0.14} to={Math.PI * 0.82} color={paint} />
        {/* Headlamp nacelle and clocks */}
        <mesh position={[0, 0.93, -0.53]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.085, 0.092, 0.13, 26]} />{coat}</mesh>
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

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const AXLES = [-1.06, 1.06];
let carGeo: { body: THREE.BufferGeometry; cabin: THREE.BufferGeometry; arch: THREE.BufferGeometry; tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry } | null = null;
/** Smooth pressed-steel shapes: cross-sections blended along the length of the car */
function carShapes() {
  if (carGeo) return carGeo;
  const loft = (nz: number, nu: number, at: (t: number, u: number) => P3, group: (t: number, u: number) => number) => {
    const pos: number[] = [], idx: number[][] = [[], []];
    for (let i = 0; i <= nz; i++) for (let k = 0; k <= nu; k++) pos.push(...at(i / nz, k / nu));
    for (let i = 0; i < nz; i++) for (let k = 0; k < nu; k++) { const a = i * (nu + 1) + k, b = a + 1, c = a + nu + 1, d = c + 1; idx[group((i + 0.5) / nz, (k + 0.5) / nu)].push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex([...idx[0], ...idx[1]]);
    g.addGroup(0, idx[0].length, 0);
    g.addGroup(idx[0].length, idx[1].length, 1);
    g.computeVertexNormals();
    return g;
  };
  // Lower body: u runs from one sill, over the bonnet or boot, to the other
  const body = loft(64, 26, (t, u) => {
    const z = -1.74 + t * 3.48, e = Math.abs(z) / 1.74;
    const end = Math.sqrt(Math.max(0, 1 - Math.pow(e, 9)));
    const wide = (0.79 - 0.07 * Math.pow(e, 3)) * (0.35 + 0.65 * end) ;
    const top = (z > 0.55 ? 0.93 - smooth(0.55, 1.7, z) * 0.2 : 0.95 - smooth(-1.2, -1.74, z) * 0.06) - (1 - end) * 0.22;
    let low = 0.24 + Math.pow(e, 6) * 0.07 + (1 - end) * 0.16;
    for (const a of AXLES) { const d = Math.abs(z - a); if (d < 0.37) low = Math.max(low, 0.29 + Math.sqrt(0.37 * 0.37 - d * d) * 0.98); }
    const q = (u - 0.5) * 2, s = Math.sign(q), k = Math.abs(q);
    // Side up to the shoulder, then across the top
    if (k > 0.42) { const v = (k - 0.42) / 0.58, y = top - 0.05 - v * (top - 0.05 - low); const belly = Math.sin(Math.min(1, (y - low) / Math.max(0.05, top - low)) * Math.PI) * 0.035; return [s * (wide - 0.02 + belly - (y > 0.72 ? 0.012 : 0) - v * v * 0.02), y, z]; }
    const v = k / 0.42;
    return [s * wide * (0.97 * Math.pow(v, 0.9)), top + 0.02 * (1 - v * v) - Math.pow(v, 6) * 0.05, z];
  }, () => 0);
  const cabin = loft(40, 24, (t, u) => {
    const z = -1.6 + t * 2.52;
    const rise = smooth(-1.62, -1.2, z) * (1 - smooth(0.02, 0.92, z));
    const y1 = 0.9 + 0.57 * Math.pow(rise, 0.82);
    const a = (u - 0.5) * 2, s = Math.sign(a), k = Math.abs(a);
    const wide = 0.725 - 0.03 * (1 - rise);
    if (k > 0.5) { const v = (k - 0.5) / 0.5; return [s * (wide - (1 - v) * 0.13 * rise), y1 - 0.03 - v * (y1 - 0.03 - 0.89), z]; }
    const v = k / 0.5;
    return [s * (wide - 0.13 * rise) * v * (1 - Math.pow(v, 8) * 0.02), y1 + 0.03 * (1 - v * v) * rise - Math.pow(v, 7) * 0.03, z];
  }, (t, u) => {
    const z = -1.6 + t * 2.52, k = Math.abs(u - 0.5) * 2;
    const roofTop = k < 0.5;
    if (roofTop) return (z > 0.1 && z < 0.84 && k < 0.45) || (z < -1.22 && z > -1.56 && k < 0.43) ? 1 : 0;
    const pillar = Math.abs(z + 0.36) < 0.045 || z < -1.22 || z > 0.42 || Math.abs(z + 1.0) < 0.03;
    return !pillar && k > 0.56 && k < 0.95 ? 1 : 0;
  });
  const tyre = new THREE.TorusGeometry(0.235, 0.062, 12, 30).scale(1, 1, 1.35).rotateY(Math.PI / 2);
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.19, 0.19, 0.05, 24, 1, true).rotateZ(Math.PI / 2), new THREE.CylinderGeometry(0.05, 0.05, 0.07, 14).rotateZ(Math.PI / 2)];
  for (let i = 0; i < 7; i++) parts.push(new THREE.BoxGeometry(0.035, 0.16, 0.042).translate(0, 0.11, 0).rotateX((i / 7) * Math.PI * 2));
  const rim = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  const arch = new THREE.CylinderGeometry(0.36, 0.36, 1.36, 24, 1, false).rotateZ(Math.PI / 2);
  carGeo = { body, cabin, arch, tyre, rim };
  return carGeo;
}

const plates = new Map<string, THREE.CanvasTexture>();
/** Bagmati plates: red with white script for private cars, black for taxis */
function plate(taxi: boolean) {
  const k = String(taxi);
  if (!plates.has(k)) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = taxi ? '#111' : '#a5161c'; x.fillRect(0, 0, 256, 64);
    x.strokeStyle = '#fff'; x.lineWidth = 4; x.strokeRect(4, 4, 248, 56);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '700 38px "Mukta", sans-serif';
    x.fillText(taxi ? 'बा २ ज ४१०७' : 'बा १८ च ६२५३', 128, 46);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    plates.set(k, t);
  }
  return plates.get(k)!;
}

/** Small city hatchback, the shape of most Kathmandu taxis. Faces +z. */
export function Hatchback({ color, taxi = false }: { color: string; taxi?: boolean }) {
  const g = carShapes();
  const coat = <meshPhysicalMaterial color={color} metalness={0.45} roughness={0.38} clearcoat={1} clearcoatRoughness={0.05} envMapIntensity={1.25} side={THREE.DoubleSide} />;
  const mats = useMemo(() => [
    new THREE.MeshPhysicalMaterial({ color, metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.25, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: '#0d1216', metalness: 0.9, roughness: 0.05, envMapIntensity: 1.5, side: THREE.DoubleSide })
  ], [color]);
  return (
    <group>
      <mesh geometry={g.cabin} material={mats} castShadow />
      <StaticBatch rebuildKey={color}>
        <mesh geometry={g.body} castShadow receiveShadow>{coat}</mesh>
        <mesh position={[0, 0.34, 0]}><boxGeometry args={[1.3, 0.2, 3.1]} /><meshStandardMaterial color="#0b0c0d" roughness={1} /></mesh>
        {AXLES.map((z) => <mesh key={z} geometry={g.arch} position={[0, 0.34, z]}><meshStandardMaterial color="#08090a" roughness={1} side={THREE.DoubleSide} /></mesh>)}
        {[-1, 1].map((s) => (
          <group key={s}>
            {AXLES.map((z) => (
              <group key={z} position={[s * 0.68, 0.297, z]}>
                <mesh geometry={g.tyre} castShadow><Rubber /></mesh>
                <mesh geometry={g.rim} position={[s * 0.055, 0, 0]}><meshStandardMaterial color="#b9bdc2" metalness={0.85} roughness={0.3} side={THREE.DoubleSide} /></mesh>
              </group>
            ))}
            {/* Door gaps, handles, sill, mirrors */}
            {[-0.38, 0.5, -1.02].map((z) => <mesh key={z} position={[s * 0.795, 0.64, z]}><boxGeometry args={[0.012, 0.52, 0.012]} /><meshStandardMaterial color="#0c0d0e" roughness={1} /></mesh>)}
            {[-0.24, -0.9].map((z) => <mesh key={z} position={[s * 0.815, 0.8, z]}><boxGeometry args={[0.03, 0.028, 0.15]} /><Chrome /></mesh>)}
            <mesh position={[s * 0.775, 0.27, 0]}><boxGeometry args={[0.05, 0.07, 1.42]} /><Black /></mesh>
            <mesh position={[s * 0.86, 0.99, 0.46]} scale={[0.1, 0.07, 0.055]} castShadow><sphereGeometry args={[1, 14, 10]} />{coat}</mesh>
            {/* Lights behind clear covers */}
            <mesh position={[s * 0.56, 0.7, 1.585]} rotation={[-0.3, s * 0.42, 0]} scale={[0.17, 0.07, 0.075]}><sphereGeometry args={[1, 18, 12]} /><meshStandardMaterial color="#f4f6f8" emissive="#fff2d2" emissiveIntensity={0.55} metalness={0.3} roughness={0.06} /></mesh>
            <mesh position={[s * 0.64, 0.76, -1.615]} rotation={[0, s * -0.4, 0]} scale={[0.065, 0.14, 0.07]}><sphereGeometry args={[1, 14, 10]} /><meshStandardMaterial color="#9c1210" emissive="#ff1a10" emissiveIntensity={0.4} roughness={0.12} /></mesh>
            <mesh position={[s * 0.53, 0.4, 1.7]}><sphereGeometry args={[0.05, 12, 8]} /><meshStandardMaterial color="#e8ecee" roughness={0.1} metalness={0.4} /></mesh>
          </group>
        ))}
        {/* Grille, bumpers, wipers, roof rails */}
        <mesh position={[0, 0.62, 1.715]}><boxGeometry args={[0.62, 0.07, 0.03]} /><Black /></mesh>
        <mesh position={[0, 0.66, 1.725]}><boxGeometry args={[0.66, 0.014, 0.02]} /><Chrome /></mesh>
        <mesh position={[0, 0.42, 1.7]}><boxGeometry args={[0.9, 0.12, 0.06]} /><Black /></mesh>
        <mesh position={[0, 0.4, -1.72]}><boxGeometry args={[1.1, 0.1, 0.06]} /><Black /></mesh>
        {[-0.28, 0.2].map((x) => <mesh key={x} position={[x, 0.985, 0.86]} rotation={[-0.72, 0, 0.35]}><boxGeometry args={[0.014, 0.4, 0.014]} /><Black /></mesh>)}
        <mesh position={[0.5, 1.6, -1.05]} rotation={[-0.5, 0, 0]}><cylinderGeometry args={[0.004, 0.006, 0.4, 5]} /><Black /></mesh>
      </StaticBatch>
      {[[1.742, 0], [-1.765, Math.PI]].map(([z, r]) => <mesh key={z} position={[0, 0.49, z]} rotation={[0, r, 0]}><planeGeometry args={[0.44, 0.11]} /><meshStandardMaterial map={plate(taxi)} roughness={0.5} /></mesh>)}
      {taxi && <mesh position={[0, 1.56, -0.35]} castShadow><boxGeometry args={[0.44, 0.13, 0.16]} /><meshStandardMaterial color="#e8b21c" emissive="#ffb300" emissiveIntensity={0.35} roughness={0.4} /></mesh>}
    </group>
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
      {/* Back door with its window, step, lights and grab rail; roof rack on top */}
      <mesh position={[0, 1.0, -1.57]}><boxGeometry args={[0.74, 1.2, 0.03]} /><meshStandardMaterial color="#c9cbc6" roughness={0.45} /></mesh>
      <mesh position={[0, 1.33, -1.592]}><boxGeometry args={[0.58, 0.42, 0.02]} /><meshStandardMaterial color="#141a1f" metalness={0.6} roughness={0.12} /></mesh>
      <mesh position={[0, 0.78, -1.592]}><boxGeometry args={[0.7, 0.3, 0.015]} /><meshStandardMaterial color="#24568a" metalness={0.25} roughness={0.42} /></mesh>
      <mesh position={[0, 0.3, -1.66]} castShadow><boxGeometry args={[0.9, 0.05, 0.24]} /><Black /></mesh>
      <mesh position={[0.45, 1.1, -1.62]}><cylinderGeometry args={[0.012, 0.012, 0.8, 8]} /><Chrome /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.56, 0.72, -1.57]}><boxGeometry args={[0.13, 0.2, 0.04]} /><meshStandardMaterial color="#9c1210" emissive="#ff1a10" emissiveIntensity={0.4} roughness={0.2} /></mesh>)}
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.56, 1.86, -0.35]}><boxGeometry args={[0.03, 0.03, 1.9]} /><Alloy /></mesh>)}
      {[-1.2, -0.6, 0, 0.5].map((z) => <mesh key={z} position={[0, 1.84, z]}><boxGeometry args={[1.15, 0.025, 0.025]} /><Alloy /></mesh>)}
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.78, 1.25, 1.02]}><boxGeometry args={[0.1, 0.16, 0.04]} /><Black /></mesh>)}
      <CarWheels x={0.62} zs={[-0.95]} r={0.26} />
    </StaticBatch>
  );
}
