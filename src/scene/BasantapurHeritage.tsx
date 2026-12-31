import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { StaticBatch, WorldBox } from './StaticBatch';

/** Four-sided hipped roof slab with UVs in metres */
function HipRoof({ w, top, h, y, tile }: { w: number; top: number; h: number; y: number; tile: THREE.Texture }) {
  const geo = useMemo(() => {
    const pos: number[] = [];
    const uv: number[] = [];
    const [a, b] = [w / 2, top / 2];
    const slope = Math.hypot(a - b, h);
    // A slightly flared eave: the lowest fifth of the roof is flatter than the rest
    const rings = [[a, 0], [a - (a - b) * 0.24, h * 0.16], [b, h]];
    for (let side = 0; side < 4; side++) {
      const c = Math.cos((side * Math.PI) / 2);
      const s = Math.sin((side * Math.PI) / 2);
      for (let k = 0; k < 2; k++) {
        const [r0, y0] = rings[k];
        const [r1, y1] = rings[k + 1];
        const q = [[-r0, y0, r0], [r0, y0, r0], [r1, y1, r1], [-r1, y1, r1]];
        for (const i of [0, 1, 2, 0, 2, 3]) {
          const [x, yy, z] = q[i];
          pos.push(x * c + z * s, yy, -x * s + z * c);
          uv.push(x / 1.7, ((yy / h) * slope) / 1.7);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }, [w, top, h]);
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial map={tile} roughness={0.9} /></mesh>
      {/* Eave boards, soffit and the brass ridge caps on each corner */}
      <mesh position={[0, -0.05, 0]} castShadow><boxGeometry args={[w, 0.1, w]} /><meshStandardMaterial color="#2a1910" roughness={0.9} /></mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[(i % 2 ? 1 : -1) * w * 0.5, 0.12, (i < 2 ? 1 : -1) * w * 0.5]} rotation={[0, 0, (i % 2 ? -1 : 1) * 0.5]}>
          <coneGeometry args={[0.07, 0.42, 6]} /><meshStandardMaterial color="#b48a3a" metalness={0.9} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

const Timber = ({ wood }: { wood: THREE.Texture }) => <meshStandardMaterial map={wood} color="#5a3b28" roughness={0.85} />;
const Gilt = () => <meshStandardMaterial color="#c99a3e" metalness={0.95} roughness={0.3} />;

function CarvedPagoda({ x, z, tiers = 3, scale: k = 1, brickDiff, brickNorm, tile, wood }: {
  x: number; z: number; tiers?: number; scale?: number;
  brickDiff: THREE.Texture; brickNorm: THREE.Texture; tile: THREE.Texture; wood: THREE.Texture;
}) {
  const plinths = 4;
  const base = plinths * 0.62 * k;
  let y = base;
  const levels = Array.from({ length: tiers }, (_, t) => {
    const w = 5.6 * k * (1 - t * (0.62 / tiers));
    const wallH = (t === 0 ? 2.9 : 1.55) * k;
    const lv = { w, wallH, y, eave: w * (t === 0 ? 1.85 : 1.8), rise: (t === tiers - 1 ? 1.9 : 1.25) * k };
    y += wallH + lv.rise * (t === tiers - 1 ? 1 : 0.86);
    return lv;
  });
  return (
    <group position={[x, 0, z]}>
      {Array.from({ length: plinths }, (_, i) => {
        const s = (11.4 - i * 1.5) * k;
        return (
          <group key={i} position={[0, i * 0.62 * k, 0]}>
            <mesh position={[0, 0.27 * k, 0]} castShadow receiveShadow><WorldBox args={[s, 0.54 * k, s]} /><meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#c79a86" roughness={0.94} /></mesh>
            <mesh position={[0, 0.58 * k, 0]} receiveShadow><boxGeometry args={[s + 0.16, 0.08 * k, s + 0.16]} /><meshStandardMaterial color="#8d857a" roughness={0.92} /></mesh>
          </group>
        );
      })}
      {/* Stone stair and guardians */}
      {Array.from({ length: 10 }, (_, i) => (
        <mesh key={i} position={[0, (base * (i + 0.5)) / 10, 5.7 * k + 0.9 - i * 0.31 * k]} receiveShadow castShadow><boxGeometry args={[2.1 * k, base / 10, 0.62 * k]} /><meshStandardMaterial color="#9a9287" roughness={0.93} /></mesh>
      ))}
      {[-1, 1].flatMap((s) => [0, 1, 2].map((i) => {
        const gy = (i + 1) * 0.62 * k;
        const gz = (5.7 - i * 0.75) * k - 0.42 * k;
        return (
          <group key={`${s}${i}`} position={[s * 1.55 * k, gy, gz]} scale={k * 0.62}>
            <mesh position={[0, 0.12, 0]} castShadow><boxGeometry args={[0.8, 0.24, 0.95]} /><meshStandardMaterial color="#7f786e" roughness={0.94} /></mesh>
            <mesh position={[0, 0.66, -0.08]} rotation={[-0.35, 0, 0]} castShadow><capsuleGeometry args={[0.24, 0.5, 6, 12]} /><meshStandardMaterial color="#8d867b" roughness={0.94} /></mesh>
            <mesh position={[0, 1.18, 0.12]} castShadow><icosahedronGeometry args={[0.3, 2]} /><meshStandardMaterial color="#8d867b" roughness={0.94} /></mesh>
            <mesh position={[0, 1.1, 0.36]}><boxGeometry args={[0.24, 0.2, 0.22]} /><meshStandardMaterial color="#7f786e" roughness={0.94} /></mesh>
            {[-0.15, 0.15].map((lx) => <mesh key={lx} position={[lx, 0.5, 0.26]} castShadow><cylinderGeometry args={[0.08, 0.1, 0.55, 8]} /><meshStandardMaterial color="#8d867b" roughness={0.94} /></mesh>)}
          </group>
        );
      }))}
      {levels.map((L, t) => (
        <group key={t}>
          <mesh position={[0, L.y + L.wallH / 2, 0]} castShadow receiveShadow><WorldBox args={[L.w, L.wallH, L.w]} /><meshStandardMaterial map={brickDiff} normalMap={brickNorm} color="#e9c3b0" roughness={0.92} /></mesh>
          <mesh position={[0, L.y + L.wallH - 0.1 * k, 0]}><WorldBox args={[L.w + 0.22 * k, 0.2 * k, L.w + 0.22 * k]} tile={1} /><Timber wood={wood} /></mesh>
          {[0, 1, 2, 3].map((side) => (
            <group key={side} rotation={[0, (side * Math.PI) / 2, 0]}>
              {/* Carved doorway or lattice windows with torana lintel */}
              {(t === 0 ? [0] : [-0.27, 0, 0.27]).map((o) => {
                const [dw, dh] = t === 0 ? [1.5 * k, 2.1 * k] : [L.w * 0.18, L.wallH * 0.62];
                return (
                  <group key={o} position={[o * L.w, L.y + (t === 0 ? dh / 2 : L.wallH * 0.44), L.w / 2]}>
                    <mesh><boxGeometry args={[dw + 0.24 * k, dh + 0.14 * k, 0.16 * k]} /><Timber wood={wood} /></mesh>
                    <mesh position={[0, 0, 0.06 * k]}><boxGeometry args={[dw * 0.8, dh * 0.86, 0.1 * k]} /><meshStandardMaterial color="#120c08" roughness={1} /></mesh>
                    <mesh position={[0, dh / 2 + 0.06 * k, 0.08 * k]}><boxGeometry args={[dw + 0.75 * k, 0.12 * k, 0.24 * k]} /><Timber wood={wood} /></mesh>
                    {t > 0 && [-0.25, 0, 0.25].map((b) => <mesh key={b} position={[b * dw, 0, 0.12 * k]}><boxGeometry args={[0.035 * k, dh * 0.86, 0.03 * k]} /><Timber wood={wood} /></mesh>)}
                  </group>
                );
              })}
              {t === 0 && <mesh position={[0, L.y + 2.35 * k, L.w / 2 + 0.1 * k]} rotation={[Math.PI / 2 - 0.2, 0, 0]}><cylinderGeometry args={[0.85 * k, 0.85 * k, 0.08 * k, 24, 1, false, -Math.PI / 2, Math.PI]} /><Gilt /></mesh>}
              {/* Slanted tundal struts holding up the eaves */}
              {Array.from({ length: 7 }, (_, i) => {
                const run = (L.eave - L.w) / 2;
                const len = Math.hypot(run * 0.8, 0.95 * k);
                return (
                  <mesh key={i} position={[((i - 3) / 3) * L.w * 0.47, L.y + L.wallH - 0.42 * k, L.w / 2 + run * 0.4]} rotation={[Math.atan2(run * 0.8, 0.95 * k), 0, 0]} castShadow>
                    <boxGeometry args={[0.13 * k, len, 0.1 * k]} /><Timber wood={wood} />
                  </mesh>
                );
              })}
            </group>
          ))}
          <HipRoof w={L.eave} top={t === tiers - 1 ? 0.5 * k : L.w * 0.86} h={L.rise} y={L.y + L.wallH + 0.04} tile={tile} />
        </group>
      ))}
      {/* Gajur pinnacle */}
      <group position={[0, y, 0]} scale={k}>
        <mesh position={[0, 0.06, 0]}><boxGeometry args={[0.7, 0.16, 0.7]} /><Gilt /></mesh>
        <mesh position={[0, 0.36, 0]} castShadow><sphereGeometry args={[0.3, 20, 14]} /><Gilt /></mesh>
        <mesh position={[0, 0.72, 0]}><cylinderGeometry args={[0.1, 0.24, 0.34, 16]} /><Gilt /></mesh>
        <mesh position={[0, 1.2, 0]}><coneGeometry args={[0.1, 0.9, 14]} /><Gilt /></mesh>
      </group>
    </group>
  );
}

function GaddiBaithak({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {/* Stone base plinth */}
      <mesh position={[0, 0.65, 0]} receiveShadow castShadow>
        <boxGeometry args={[8.5, 1.3, 28]} />
        <meshStandardMaterial color="#d4cfc7" roughness={0.88} />
      </mesh>
      {/* Main white neoclassical palace body */}
      <mesh position={[1.4, 6.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[5.8, 10.2, 26.5]} />
        <meshStandardMaterial color="#eae6df" roughness={0.78} />
      </mesh>
      {/* Neoclassical cornice & roof parapet */}
      <mesh position={[0.4, 11.6, 0]} castShadow>
        <boxGeometry args={[8.4, 0.9, 27.6]} />
        <meshStandardMaterial color="#f0ece6" roughness={0.76} />
      </mesh>
      {/* Tall fluted Corinthian-style columns along the plaza facade */}
      {Array.from({ length: 7 }, (_, i) => {
        const cz = -11.4 + i * 3.8;
        return (
          <group key={`col-${i}`} position={[-2.6, 1.3, cz]}>
            <mesh position={[0, 0.4, 0]}>
              <boxGeometry args={[1.15, 0.8, 1.15]} />
              <meshStandardMaterial color="#ddd8cf" roughness={0.8} />
            </mesh>
            <mesh position={[0, 5.1, 0]} castShadow>
              <cylinderGeometry args={[0.38, 0.46, 8.8, 14]} />
              <meshStandardMaterial color="#ece8e1" roughness={0.72} />
            </mesh>
            <mesh position={[0, 9.65, 0]}>
              <boxGeometry args={[1.1, 0.45, 1.1]} />
              <meshStandardMaterial color="#ded9d0" roughness={0.78} />
            </mesh>
          </group>
        );
      })}
      {/* Dark tall palace windows behind colonnade */}
      {Array.from({ length: 6 }, (_, i) => {
        const wz = -9.5 + i * 3.8;
        return (
          <mesh key={`gw-${i}`} position={[-1.55, 6.0, wz]}>
            <boxGeometry args={[0.12, 5.2, 1.6]} />
            <meshStandardMaterial color="#1f2937" roughness={0.22} metalness={0.6} />
          </mesh>
        );
      })}
      {/* Black iron perimeter fence along the plaza edge */}
      <mesh position={[-3.95, 1.0, 0]}>
        <boxGeometry args={[0.08, 0.9, 27]} />
        <meshStandardMaterial color="#18181b" metalness={0.8} roughness={0.3} />
      </mesh>
    </group>
  );
}

function PrayerFlagStrings() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { flags, ropes } = useMemo(() => {
    const colors = ['#2f5597', '#dcd8cc', '#a8322a', '#3d7a4e', '#c79a2e'].map((c) => new THREE.Color(c));
    const lines: [[number, number, number], [number, number, number]][] = [
      [[-24, 9.5, 18], [26, 10.5, -18]],
      [[-24, 8.5, 18], [-38, 8.0, -22]],
      [[-38, 7.2, -22], [12, 7.4, -1]]
    ];
    const out: { p: THREE.Vector3; col: THREE.Color; rot: number }[] = [];
    const geos = lines.map(([a, b]) => {
      const at = (t: number) => new THREE.Vector3(THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * 1.6, THREE.MathUtils.lerp(a[2], b[2], t));
      const n = Math.floor(at(0).distanceTo(at(1)) / 0.4);
      for (let i = 1; i < n; i++) out.push({ p: at(i / n), col: colors[i % 5], rot: Math.atan2(b[0] - a[0], b[2] - a[2]) - Math.PI / 2 });
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => at(i / 11))), 30, 0.012, 4);
    });
    return { flags: out, ropes: geos };
  }, []);
  const geo = useMemo(() => new THREE.PlaneGeometry(0.3, 0.34).translate(0, -0.18, 0), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    flags.forEach((f, i) => {
      o.position.copy(f.p);
      o.rotation.set(Math.sin(t * 2.6 + i * 0.35) * 0.35 + 0.2, f.rot, 0, 'YXZ');
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (!m.userData.painted) m.setColorAt(i, f.col);
    });
    m.instanceMatrix.needsUpdate = true;
    if (!m.userData.painted) { m.userData.painted = true; m.instanceColor!.needsUpdate = true; }
  });
  return (
    <group name="prayer-flags">
      <instancedMesh ref={ref} args={[geo, undefined, flags.length]} frustumCulled={false}><meshStandardMaterial side={THREE.DoubleSide} roughness={0.9} /></instancedMesh>
      {ropes.map((g, i) => <mesh key={i} geometry={g}><meshStandardMaterial color="#4a4036" /></mesh>)}
    </group>
  );
}

function DharaharaTower({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[4.8, 5.4, 3, 18]} />
        <meshStandardMaterial color="#e5e0d8" roughness={0.85} />
      </mesh>
      <mesh position={[0, 21, 0]} castShadow>
        <cylinderGeometry args={[2.1, 3.8, 36, 20]} />
        <meshStandardMaterial color="#f5f1ea" roughness={0.76} />
      </mesh>
      <mesh position={[0, 32, 0]}>
        <cylinderGeometry args={[3.4, 3.4, 0.9, 20]} />
        <meshStandardMaterial color="#e5e0d8" roughness={0.75} />
      </mesh>
      <mesh position={[0, 41.2, 0]}>
        <coneGeometry args={[0.9, 5.2, 12]} />
        <meshStandardMaterial color="#c99a3e" metalness={0.95} roughness={0.3} />
      </mesh>
    </group>
  );
}

function GreatBell({ x, z }: { x: number; z: number }) {
  const bellRef = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (bellRef.current) {
      bellRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 1.1) * 0.035;
    }
  });
  return (
    <group position={[x, 0, z]}>
      {/* Stone base platform */}
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.8, 0.7, 3.2]} />
        <meshStandardMaterial color="#a69f96" roughness={0.92} />
      </mesh>
      {/* Twin timber pillars */}
      {[-1.55, 1.55].map((px, i) => (
        <mesh key={i} position={[px, 2.85, 0]} castShadow>
          <boxGeometry args={[0.38, 4.4, 0.38]} />
          <meshStandardMaterial color="#3f2518" roughness={0.85} />
        </mesh>
      ))}
      {/* Crossbeam */}
      <mesh position={[0, 4.65, 0]} castShadow>
        <boxGeometry args={[3.9, 0.35, 0.48]} />
        <meshStandardMaterial color="#3a2013" roughness={0.85} />
      </mesh>
      {/* Tiled overhanging roof */}
      <mesh position={[0, 5.55, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[3.6, 1.35, 4]} />
        <meshStandardMaterial color="#4e2b18" roughness={0.78} />
      </mesh>
      {/* 3 Golden Pinnacles */}
      {[-0.9, 0, 0.9].map((fx, i) => (
        <mesh key={i} position={[fx, 6.45, 0]}>
          <coneGeometry args={[0.14, 0.72, 8]} />
          <meshStandardMaterial color="#c99a3e" metalness={0.95} roughness={0.3} />
        </mesh>
      ))}
      {/* Suspended Bronze Taleju Bell */}
      <group ref={bellRef} position={[0, 4.5, 0]}>
        <mesh position={[0, -0.55, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 1.1, 8]} />
          <meshStandardMaterial color="#27272a" metalness={0.85} roughness={0.3} />
        </mesh>
        <mesh position={[0, -1.65, 0]} castShadow>
          <cylinderGeometry args={[0.52, 1.05, 1.55, 18]} />
          <meshStandardMaterial color="#6e5738" metalness={0.82} roughness={0.32} />
        </mesh>
        <mesh position={[0, -2.42, 0]}>
          <torusGeometry args={[1.05, 0.08, 10, 20]} />
          <meshStandardMaterial color="#5c472d" metalness={0.8} roughness={0.35} />
        </mesh>
      </group>
    </group>
  );
}

function StonePillar({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {/* Stepped octagonal plinth */}
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.8, 2.2, 0.9, 8]} />
        <meshStandardMaterial color="#9c958b" roughness={0.9} />
      </mesh>
      {/* Tall carved stone shaft (Pratap Malla style) */}
      <mesh position={[0, 5.2, 0]} castShadow>
        <cylinderGeometry args={[0.42, 0.56, 8.8, 8]} />
        <meshStandardMaterial color="#8c867c" roughness={0.88} />
      </mesh>
      {/* Lotus capital */}
      <mesh position={[0, 9.75, 0]} castShadow>
        <cylinderGeometry args={[1.15, 0.48, 0.8, 12]} />
        <meshStandardMaterial color="#7d776e" roughness={0.86} />
      </mesh>
      {/* Royal kneeling statue silhouette */}
      <mesh position={[0, 10.65, 0]} castShadow>
        <capsuleGeometry args={[0.28, 0.55, 6, 10]} />
        <meshStandardMaterial color="#524e48" metalness={0.4} roughness={0.6} />
      </mesh>
      <mesh position={[0, 11.45, 0]}>
        <sphereGeometry args={[0.22, 10, 10]} />
        <meshStandardMaterial color="#d4af37" metalness={0.75} roughness={0.28} />
      </mesh>
    </group>
  );
}

function PlazaPigeons({ cx, cz }: { cx: number; cz: number }) {
  const flock = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        x: cx + Math.cos(i * 1.3) * (1.8 + (i % 5) * 1.15),
        z: cz + Math.sin(i * 1.3) * (1.8 + (i % 5) * 1.15),
        phase: i * 0.7,
        yaw: i * 0.9,
        fly: i % 5 === 0
      })),
    [cx, cz]
  );
  const refs = useRef<(THREE.Group | null)[]>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    flock.forEach((p, i) => {
      const m = refs.current[i];
      if (!m) return;
      if (p.fly) {
        const ang = t * 0.65 + p.phase;
        m.position.set(cx + Math.cos(ang) * 7.5, 4.2 + Math.sin(t * 2.2 + p.phase) * 0.8, cz + Math.sin(ang) * 7.5);
        m.rotation.y = -ang;
      } else {
        m.position.set(p.x, 0.14 + Math.abs(Math.sin(t * 3.8 + p.phase)) * 0.06, p.z);
        m.rotation.x = Math.sin(t * 4.2 + p.phase) > 0.7 ? 0.35 : 0;
      }
    });
  });

  return (
    <group name="plaza-pigeons">
      {flock.map((p, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }} position={[p.x, 0.14, p.z]} rotation={[0, p.yaw, 0]}>
          <mesh castShadow>
            <capsuleGeometry args={[0.055, 0.11, 4, 8]} />
            <meshStandardMaterial color={i % 3 === 0 ? '#64748b' : '#475569'} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.1, 0.05]}>
            <sphereGeometry args={[0.032, 8, 6]} />
            <meshStandardMaterial color="#334155" roughness={0.85} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function BasantapurHeritage({
  brickDiff,
  brickNorm,
  tile,
  wood
}: {
  brickDiff: THREE.Texture;
  brickNorm: THREE.Texture;
  tile: THREE.Texture;
  wood: THREE.Texture;
}) {
  return (
    <group name="basantapur-heritage">
      <StaticBatch>
      {/* Kumari Ghar / 5-Tier Stepped Pagoda */}
      <CarvedPagoda x={-24} z={18} tiers={5} scale={1.08} brickDiff={brickDiff} brickNorm={brickNorm} tile={tile} wood={wood} />
      {/* Kasthamandap Pavilion */}
      <CarvedPagoda x={-38} z={-22} tiers={3} scale={1.18} brickDiff={brickDiff} brickNorm={brickNorm} tile={tile} wood={wood} />
      {/* Gaddi Baithak / Hanuman Dhoka white neoclassical colonnade */}
      <GaddiBaithak x={28} z={-18} />
      {/* Pratap Malla Stone Pillar */}
      <StonePillar x={-12} z={4} />
      <DharaharaTower x={145} z={85} />
      </StaticBatch>
      <GreatBell x={19} z={6} />
      {/* Animated Flock of Durbar Square Pigeons */}
      <PlazaPigeons cx={-12} cz={4} />
      {/* Prayer Flag Strings across Durbar Square */}
      <PrayerFlagStrings />
    </group>
  );
}
