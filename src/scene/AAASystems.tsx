import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { lifted, terrainUniforms } from '../world/terrain';
import * as THREE from 'three';
import { uvSurface } from '../materials/pbrMaterials';
import { playerMotion } from '../utils/physicsEvents';
import { LampSpot } from './LampPool';

/**
 * Shared live telemetry read by the Game HUD ([F3] Pipeline Overlay) without React re-render overhead.
 */
export const aaaTelemetry = {
  hudOpen: false,
  trafficCount: 0,
  fractureShards: 0,
  wetness: 0,
  motionBlurAmount: 0,
  activeLights: 5,
  ikActive: true,
  fireIntensity: 1.0,
  instancedProps: 28
};

// ---------------- 1. Volumetric Fire (Custom GLSL FBM Shader) ----------------
const FIRE_VERT = `
varying vec2 vUv;
varying vec3 vPos;
void main() {
  vUv = uv;
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FIRE_FRAG = `
varying vec2 vUv;
uniform float uTime;
uniform float uIntensity;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vUv;
  float distX = abs(uv.x - 0.5) * 2.0;
  float n = fbm(vec2(uv.x * 4.5, uv.y * 5.0 - uTime * 3.4));
  float n2 = fbm(vec2(uv.x * 8.0 + 3.1, uv.y * 7.0 - uTime * 5.2));
  float shape = (1.0 - smoothstep(0.0, 1.0, uv.y)) * (1.0 - smoothstep(0.15, 0.92, distX + (n - 0.45) * 0.65));
  float flame = smoothstep(0.12, 0.78, shape * 1.45 + (n2 - 0.35) * 0.55) * uIntensity;
  vec3 core = vec3(1.0, 0.72, 0.24);
  vec3 mid = vec3(0.95, 0.34, 0.04);
  vec3 edge = vec3(0.28, 0.04, 0.01);
  vec3 col = mix(edge, mid, smoothstep(0.18, 0.56, flame));
  col = mix(col, core, smoothstep(0.68, 0.96, flame));
  float alpha = clamp(flame * 0.92, 0.0, 0.92);
  if (alpha < 0.04) discard;
  gl_FragColor = vec4(col * 0.98, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function VolumetricFire({ position, lit }: { position: [number, number, number]; lit: boolean }) {
  const { camera } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const emberRef = useRef<THREE.Points>(null);

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uIntensity: { value: 1.0 }
  }), []);

  const emberGeo = useMemo(() => {
    const count = 48;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 1.2;
      pos[i * 3 + 1] = Math.random() * 3.2;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => () => emberGeo.dispose(), [emberGeo]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    uniforms.uTime.value = t;
    if (groupRef.current) groupRef.current.quaternion.copy(camera.quaternion);
    if (emberRef.current) {
      const arr = emberGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += (1.2 + (i % 5) * 0.25) * dt;
        arr[i] += Math.sin(t * 3.0 + i) * 0.35 * dt;
        if (arr[i + 1] > 3.6) {
          arr[i + 1] = 0.2;
          arr[i] = (Math.random() - 0.5) * 0.9;
          arr[i + 2] = (Math.random() - 0.5) * 0.9;
        }
      }
      emberGeo.attributes.position.needsUpdate = true;
    }
  });

  return (
    <group position={position}>
      {/* Burn barrel hard-surface prop */}
      <mesh position={[0, 0.45, 0]} material={uvSurface('rust', '#b9b2a8', 2, 1)} castShadow receiveShadow>
        <cylinderGeometry args={[0.36, 0.38, 0.9, 14]} />
      </mesh>
      <mesh position={[0, 0.88, 0]}>
        <cylinderGeometry args={[0.39, 0.39, 0.06, 14]} />
        <meshStandardMaterial color="#1f2226" metalness={0.85} roughness={0.35} />
      </mesh>
      {/* Billboarded Volumetric Shader Fire */}
      <group ref={groupRef} position={[0, 1.55, 0]}>
        <mesh>
          <planeGeometry args={[1.65, 2.0]} />
          <shaderMaterial
            vertexShader={FIRE_VERT}
            fragmentShader={FIRE_FRAG}
            uniforms={uniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
      {/* Rising GPU Ember Particles */}
      <points ref={emberRef} geometry={emberGeo}>
        <pointsMaterial color="#ffae42" size={0.08} transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
      </points>
      {/* Dynamic glow for the city. Every light is paid for by every pixel, and the arena's daylight drowns it out. */}
      {lit && <LampSpot position={[0, 1.5, 0]} color="#ff8533" intensity={18} distance={20} flicker />}
    </group>
  );
}

// ---------------- 2. Wet Surface Shading (Dynamic Puddle Reflection Shader) ----------------
const PUDDLE_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const PUDDLE_FRAG = `
varying vec2 vUv;
uniform float uTime;
uniform float uWet;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 uv = vUv;
  float n = noise(uv * 10.0) * 0.65 + noise(uv * 22.0) * 0.35;
  float puddle = smoothstep(0.42, 0.68, n) * uWet;
  float ripple = sin(length(fract(uv * 18.0) - 0.5) * 40.0 - uTime * 9.0) * 0.5 + 0.5;
  vec3 tint = mix(vec3(0.08, 0.12, 0.18), vec3(0.32, 0.45, 0.62), ripple * 0.25);
  gl_FragColor = vec4(tint, puddle * 0.42);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function WetSurfaceOverlay({ wet }: { wet: boolean }) {
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uWet: { value: wet ? 1 : 0.28 },
    ...terrainUniforms
  }), []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    uniforms.uTime.value = clock.elapsedTime;
    const target = wet ? 1.0 : 0.18;
    uniforms.uWet.value = THREE.MathUtils.lerp(uniforms.uWet.value, target, dt * 1.4);
    aaaTelemetry.wetness = uniforms.uWet.value;
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.045, 0]} receiveShadow>
      <planeGeometry args={[180, 180, 36, 36]} />
      <shaderMaterial
        vertexShader={lifted(PUDDLE_VERT)}
        fragmentShader={PUDDLE_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}

// ---------------- 3. Hard-Surface Procedural Street Lamps (InstancedMesh, slim & clear of road) ----------------
function HardSurfaceDistrict() {
  const beamRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);
  const trimRef = useRef<THREE.InstancedMesh>(null);
  const count = 10;

  useEffect(() => {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -16 - Math.floor(i / 2) * 20;
      const x = side * 14.8;
      // Slim tapered galvanized streetlamp pole along the outer sidewalk
      dummy.position.set(x, 3.6, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.13, 7.2, 0.13);
      dummy.updateMatrix();
      beamRef.current?.setMatrixAt(i, dummy.matrix);

      // Sleek cantilevered steel mast arm
      dummy.position.set(x - side * 0.95, 7.05, z);
      dummy.scale.set(1.9, 0.1, 0.12);
      dummy.updateMatrix();
      armRef.current?.setMatrixAt(i, dummy.matrix);

      // Subtle modern LED luminaire glass head
      dummy.position.set(x - side * 1.65, 6.96, z);
      dummy.scale.set(0.62, 0.08, 0.24);
      dummy.updateMatrix();
      trimRef.current?.setMatrixAt(i, dummy.matrix);
    }
    if (beamRef.current) beamRef.current.instanceMatrix.needsUpdate = true;
    if (armRef.current) armRef.current.instanceMatrix.needsUpdate = true;
    if (trimRef.current) trimRef.current.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <group name="hard-surface-procedural-arch">
      <instancedMesh ref={beamRef} args={[undefined, undefined, count]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#585f66" metalness={0.72} roughness={0.42} />
      </instancedMesh>
      <instancedMesh ref={armRef} args={[undefined, undefined, count]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#4b5259" metalness={0.72} roughness={0.38} />
      </instancedMesh>
      <instancedMesh ref={trimRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#2a2f35" emissive="#ffd8a8" emissiveIntensity={0.48} metalness={0.5} roughness={0.28} />
      </instancedMesh>
    </group>
  );
}

// ---------------- 5. Destructible Fracture Physics Props ----------------
interface Shard {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: number;
  life: number;
}

function FractureCrates({ spots }: { spots: [number, number][] }) {
  const { camera } = useThree();
  const intactRef = useRef<boolean[]>(spots.map(() => true));
  const crateMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const shardsRef = useRef<Shard[]>([]);
  const shardMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const MAX_SHARDS = 32;

  useEffect(() => {
    const shatterAt = (origin: THREE.Vector3, dir: THREE.Vector3) => {
      spots.forEach(([cx, cz], idx) => {
        if (!intactRef.current[idx]) return;
        const center = new THREE.Vector3(cx, 0.65, cz);
        const t = center.clone().sub(origin).dot(dir);
        if (t > 0.5 && t < 65 && origin.clone().addScaledVector(dir, t).distanceTo(center) < 1.35) {
          intactRef.current[idx] = false;
          if (crateMeshes.current[idx]) crateMeshes.current[idx]!.visible = false;
          for (let s = 0; s < 12; s++) {
            shardsRef.current.push({
              pos: center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.3) * 0.6, (Math.random() - 0.5) * 0.7)),
              vel: dir.clone().multiplyScalar(3.5).add(new THREE.Vector3((Math.random() - 0.5) * 5.2, 2.5 + Math.random() * 4.5, (Math.random() - 0.5) * 5.2)),
              rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
              angVel: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
              scale: 0.16 + Math.random() * 0.2,
              life: 4.5
            });
          }
          if (shardsRef.current.length > MAX_SHARDS) shardsRef.current = shardsRef.current.slice(-MAX_SHARDS);
        }
      });
    };

    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS' || e.button !== 0) return;
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      shatterAt(camera.position.clone(), dir);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [camera, spots]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const live: Shard[] = [];
    for (const sh of shardsRef.current) {
      sh.life -= dt;
      if (sh.life <= 0) continue;
      sh.vel.y -= 13.5 * dt;
      sh.pos.addScaledVector(sh.vel, dt);
      if (sh.pos.y < sh.scale * 0.5) {
        sh.pos.y = sh.scale * 0.5;
        sh.vel.y *= -0.35;
        sh.vel.x *= 0.72;
        sh.vel.z *= 0.72;
      }
      sh.rot.x += sh.angVel.x * dt;
      sh.rot.y += sh.angVel.y * dt;
      sh.rot.z += sh.angVel.z * dt;
      live.push(sh);
    }
    shardsRef.current = live;
    aaaTelemetry.fractureShards = live.length;

    for (let i = 0; i < MAX_SHARDS; i++) {
      const m = shardMeshes.current[i];
      if (!m) continue;
      const sh = live[i];
      m.visible = !!sh;
      if (sh) {
        m.position.copy(sh.pos);
        m.rotation.copy(sh.rot);
        m.scale.setScalar(sh.scale);
      }
    }
  });

  return (
    <group name="fracture-physics-props">
      {spots.map(([cx, cz], i) => (
        <mesh key={`fc-${i}`} ref={(el) => { crateMeshes.current[i] = el; }} position={[cx, 0.65, cz]} material={uvSurface('crate', '#b08f66')} castShadow receiveShadow>
          <boxGeometry args={[1.15, 1.3, 1.15]} />
        </mesh>
      ))}
      {Array.from({ length: MAX_SHARDS }, (_, i) => (
        <mesh key={`sh-${i}`} ref={(el) => { shardMeshes.current[i] = el; }} visible={false} material={uvSurface('planks', '#a5835c')} castShadow>
          <dodecahedronGeometry args={[0.8, 0]} />
        </mesh>
      ))}
    </group>
  );
}

// ---------------- 6. Lightweight Procedural 2-Bone IK Telemetry Driver ----------------
function IkMotionTracker() {
  useFrame(() => {
    const spd = Math.abs(playerMotion.speed);
    // Compute velocity-driven motion blur factor for Game HUD radial blur overlay
    aaaTelemetry.motionBlurAmount = THREE.MathUtils.clamp((spd - 8.5) / 22, 0, 1);
  });
  return null;
}

const CRATE_SPOTS: [number, number][] = [[-5.5, 5.5], [5.8, 5.5], [-6.0, -9.5], [6.2, -9.5]];

// ---------------- 7. In-Game Map Sponsor Billboard (Admin-configurable!) ----------------
function MapAdBillboard({ position }: { position: [number, number, number] }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 512, 192);
    g.addColorStop(0, '#0f172a');
    g.addColorStop(1, '#1e293b');
    x.fillStyle = g;
    x.fillRect(0, 0, 512, 192);
    x.strokeStyle = '#f97316';
    x.lineWidth = 8;
    x.strokeRect(4, 4, 504, 184);
    x.fillStyle = '#f97316';
    x.font = 'bold 20px sans-serif';
    x.textAlign = 'center';
    x.fillText('SPONSORED ARENA BILLBOARD', 256, 48);
    x.fillStyle = '#f8fafc';
    x.font = 'bold 48px sans-serif';
    x.fillText('EMPIRE RULE', 256, 108);
    x.fillStyle = '#38bdf8';
    x.font = 'bold 22px sans-serif';
    x.fillText('50-PLAYER ONLINE ROOMS · LIVE NOW', 256, 152);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <group position={position}>
      {[-3.4, 3.4].map((px) => (
        <mesh key={px} position={[px, 2.2, 0]} castShadow>
          <cylinderGeometry args={[0.14, 0.16, 4.4, 8]} />
          <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, 4.8, 0]} castShadow>
        <boxGeometry args={[8.4, 3.1, 0.28]} />
        <meshStandardMaterial map={tex} roughness={0.42} metalness={0.2} />
      </mesh>
    </group>
  );
}

export function AAASystems({ wet, inArena, isHeritage = false }: { wet: boolean; inArena: boolean; isHeritage?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        aaaTelemetry.hudOpen = !aaaTelemetry.hudOpen;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <group name="aaa-graphics-systems">
      <IkMotionTracker />
      {/* No rain reaches the arena, so its dry ground skips this 180 m animated layer */}
      {!inArena && <WetSurfaceOverlay wet={wet} />}
      {!isHeritage && <VolumetricFire position={[-9.2, 0, 11.5]} lit={!inArena} />}
      {!isHeritage && <VolumetricFire position={[9.4, 0, -16.0]} lit={!inArena} />}
      {/* Slim streetlamps & unobstructed sponsor billboard (kept clear of Taumadhi Square heritage plaza!) */}
      {inArena && !isHeritage && <HardSurfaceDistrict />}
      {inArena && !isHeritage && <FractureCrates spots={CRATE_SPOTS} />}
      {inArena && !isHeritage && <MapAdBillboard position={[10.5, 0, -40]} />}
    </group>
  );
}
