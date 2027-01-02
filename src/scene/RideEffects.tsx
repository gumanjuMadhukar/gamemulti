import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { blinkOn, ride } from '../utils/rideState';

const MAX = 320;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

import { lifted, terrainUniforms } from '../world/terrain';

const vert = `
attribute float size; attribute vec4 tint; varying vec4 vTint;
uniform float scale;
void main(){ vTint = tint; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv;
  gl_PointSize = min(size * scale / max(.3, -mv.z), 420.); }`;
const frag = `
varying vec4 vTint;
void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = vTint.a * pow(max(0., 1. - d), 1.4); if (a < .004) discard; gl_FragColor = vec4(vTint.rgb, a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

/** Dust, exhaust, tyre smoke, spray, sparks and rain splashes, drawn as one pool in a single call */
function Particles({ light }: { light: number }) {
  const p = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    geo.setAttribute('size', new THREE.BufferAttribute(new Float32Array(MAX), 1));
    geo.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(MAX * 4), 4));
    return {
      geo,
      vel: new Float32Array(MAX * 3),
      life: new Float32Array(MAX),
      span: new Float32Array(MAX).fill(1),
      alpha: new Float32Array(MAX),
      grow: new Float32Array(MAX),
      fall: new Float32Array(MAX),
      next: 0
    };
  }, []);
  useEffect(() => () => p.geo.dispose(), [p]);
  const uniforms = useMemo(() => ({ scale: { value: 800 }, ...terrainUniforms }), []);
  const owed = useRef({ dust: 0, exhaust: 0, smoke: 0, spray: 0, splash: 0, spark: 0 });

  useFrame(({ size, camera, gl }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const pos = p.geo.attributes.position.array as Float32Array;
    const sz = p.geo.attributes.size.array as Float32Array;
    const tint = p.geo.attributes.tint.array as Float32Array;
    uniforms.scale.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan((((camera as THREE.PerspectiveCamera).fov ?? 55) * Math.PI) / 360));

    const { bike } = ride;
    const v = Math.abs(bike.v);
    const fx = -Math.sin(ride.yaw);
    const fz = -Math.cos(ride.yaw);
    const spawn = (x: number, y: number, z: number, vel: [number, number, number], s: number, grow: number, span: number, rgb: [number, number, number], a: number, fall = 0, lit = light) => {
      const i = p.next;
      p.next = (i + 1) % MAX;
      pos.set([x, y, z], i * 3);
      p.vel.set(vel, i * 3);
      p.life[i] = p.span[i] = span;
      p.alpha[i] = a;
      p.grow[i] = grow;
      p.fall[i] = fall;
      sz[i] = s;
      tint.set([rgb[0] * lit, rgb[1] * lit, rgb[2] * lit, a], i * 4);
    };
    /** A point on the bike: metres to its right, up and forward */
    const at = (right: number, fwd: number): [number, number] => [ride.x - fz * right + fx * fwd, ride.z + fx * right + fz * fwd];
    const emit = (key: keyof typeof owed.current, perSec: number, make: () => void) => {
      owed.current[key] += perSec * dt;
      while (owed.current[key] >= 1) { owed.current[key]--; make(); }
    };

    if (ride.mounted) {
      const sliding = ride.down > 1.2 && v > 1;
      if (bike.engineOn && !ride.down) {
        emit('exhaust', 5 + bike.throttle * 16, () => {
          const [x, z] = at(0.18, -1.02);
          const c = 0.42 - bike.throttle * 0.12;
          spawn(x, 0.32, z, [-fx * 1.1 + rand(-0.15, 0.15), rand(0.1, 0.35), -fz * 1.1 + rand(-0.15, 0.15)], 0.09, 0.55, rand(0.5, 1), [c, c, c * 1.03], 0.05 + bike.throttle * 0.07);
        });
      }
      if (ride.surface === 'earth' && !ride.wet && v > 2.5) {
        emit('dust', Math.min(46, v * 3.4 + bike.skid * 20), () => {
          const [x, z] = at(rand(-0.12, 0.12), -0.8);
          spawn(x, 0.12, z, [fx * v * 0.22 + rand(-0.5, 0.5), rand(0.3, 1), fz * v * 0.22 + rand(-0.5, 0.5)], 0.35, 1.7, rand(0.9, 1.9), [0.44, 0.35, 0.25], 0.16);
        });
      }
      if (ride.wet && v > 3) {
        emit('spray', Math.min(70, v * 5), () => {
          const front = Math.random() < 0.35;
          const [x, z] = at(rand(-0.08, 0.08), front ? 0.6 : -0.95);
          spawn(x, 0.12, z, [fx * v * 0.4 + rand(-0.9, 0.9), rand(0.6, 1.2 + v * 0.1), fz * v * 0.4 + rand(-0.9, 0.9)], 0.13, 0.7, rand(0.3, 0.65), [0.62, 0.66, 0.7], 0.16, 4.5);
        });
      }
      if (bike.skid > 0.3 && !ride.wet && ride.surface !== 'earth') {
        emit('smoke', bike.skid * 34, () => {
          const [x, z] = at(rand(-0.16, 0.16), rand(-1.1, -0.6));
          spawn(x, 0.1, z, [fx * v * 0.15 + rand(-1, 1), rand(0.2, 1), fz * v * 0.15 + rand(-1, 1)], rand(0.16, 0.42), rand(0.9, 2.1), rand(0.5, 1.5), [0.5, 0.49, 0.48], rand(0.05, 0.13));
        });
      }
      if (sliding && !ride.wet) emit('spark', v * 9, () => {
        const [x, z] = at(rand(-0.5, 0.5), rand(-0.4, 0.4));
        spawn(x, 0.08, z, [fx * v * 0.5 + rand(-2, 2), rand(0.5, 2.6), fz * v * 0.5 + rand(-2, 2)], 0.05, 0, rand(0.2, 0.55), [5, 2.4, 0.7], 1, 9.8, 1);
      });
    }
    if (ride.sparksAt > 0) {
      for (let n = 0; n < ride.sparksAt; n++) {
        const [x, z] = at(rand(-0.3, 0.3), 0.9);
        spawn(x, rand(0.3, 0.9), z, [rand(-3, 3) - fx * 2, rand(0.5, 3.5), rand(-3, 3) - fz * 2], 0.05, 0, rand(0.25, 0.6), [5, 2.4, 0.7], 1, 9.8, 1);
      }
      ride.sparksAt = 0;
    }
    if (ride.wet) {
      emit('splash', 70, () => {
        const a = Math.random() * 6.283;
        const r = 1.5 + Math.random() * 11;
        spawn(ride.x + fx * 4 + Math.cos(a) * r, 0.06, ride.z + fz * 4 + Math.sin(a) * r, [0, 0.9, 0], 0.07, 0.35, 0.17, [0.75, 0.79, 0.83], 0.4, 6);
      });
    }

    for (let i = 0; i < MAX; i++) {
      if (p.life[i] <= 0) continue;
      p.life[i] -= dt;
      const j = i * 3;
      const drag = p.fall[i] ? 1 : Math.exp(-2.4 * dt);
      p.vel[j] *= drag;
      p.vel[j + 1] = p.vel[j + 1] * drag - p.fall[i] * dt;
      p.vel[j + 2] *= drag;
      pos[j] += p.vel[j] * dt;
      pos[j + 1] = Math.max(0.03, pos[j + 1] + p.vel[j + 1] * dt);
      pos[j + 2] += p.vel[j + 2] * dt;
      sz[i] += p.grow[i] * dt;
      tint[i * 4 + 3] = p.life[i] > 0 ? p.alpha[i] * (p.life[i] / p.span[i]) : 0;
    }
    p.geo.attributes.position.needsUpdate = true;
    p.geo.attributes.size.needsUpdate = true;
    p.geo.attributes.tint.needsUpdate = true;
  });

  return (
    <points geometry={p.geo} frustumCulled={false} renderOrder={5}>
      <shaderMaterial vertexShader={lifted(vert)} fragmentShader={frag} uniforms={uniforms} transparent depthWrite={false} />
    </points>
  );
}

const MARKS = 420;
/** Rubber left by a sliding rear tyre. The oldest marks are reused first. */
function SkidMarks() {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MARKS * 12), 3));
    const idx: number[] = [];
    for (let i = 0; i < MARKS; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    g.setIndex(idx);
    return g;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  const last = useRef<{ x: number; z: number } | null>(null);
  const next = useRef(0);
  useFrame(() => {
    if (!ride.mounted || ride.bike.skid < 0.3 || ride.wet || ride.surface === 'earth' || ride.down) { last.current = null; return; }
    const x = ride.x + Math.sin(ride.yaw) * 0.68;
    const z = ride.z + Math.cos(ride.yaw) * 0.68;
    const from = last.current;
    if (!from) { last.current = { x, z }; return; }
    const d = Math.hypot(x - from.x, z - from.z);
    if (d < 0.14) return;
    if (d < 2) {
      const ox = (-(z - from.z) / d) * 0.045;
      const oz = ((x - from.x) / d) * 0.045;
      const Y = 0.052;
      const arr = geo.attributes.position as THREE.BufferAttribute;
      arr.array.set([from.x - ox, Y, from.z - oz, from.x + ox, Y, from.z + oz, x - ox, Y, z - oz, x + ox, Y, z + oz], next.current * 12);
      arr.needsUpdate = true;
      next.current = (next.current + 1) % MARKS;
    }
    last.current = { x, z };
  });
  return (
    <mesh geometry={geo} frustumCulled={false} renderOrder={2}>
      <meshBasicMaterial color="#0a0a0b" transparent opacity={0.5} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

const beamVert = `varying float vT; varying vec3 vN; varying vec3 vV;
void main(){ vT = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const beamFrag = `uniform float power; varying float vT; varying vec3 vN; varying vec3 vV;
void main(){ float edge = pow(abs(dot(vN, vV)), 2.); gl_FragColor = vec4(vec3(1., .88, .62) * power * edge * pow(vT, 2.6), 1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

/** Working lamps, in the bike's own space: brake light, flashing indicators and the headlight beam */
export function BikeLights({ on, haze }: { on: boolean; haze: number }) {
  const brake = useRef<THREE.Mesh>(null);
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const uniforms = useMemo(() => ({ power: { value: 0 }, ...terrainUniforms }), []);
  uniforms.power.value = haze;
  const lit = useRef(false);
  useFrame(() => {
    const now = performance.now() / 1000;
    const flash = ride.indicator !== 0 && blinkOn(now);
    if (flash !== lit.current) { lit.current = flash; if (ride.indicator) soundEngine.click(flash ? 1700 : 1250, 0.045); }
    if (brake.current) brake.current.visible = ride.braking;
    if (left.current) left.current.visible = flash && ride.indicator !== 1;
    if (right.current) right.current.visible = flash && ride.indicator !== -1;
  });
  return (
    <>
      <mesh ref={brake} position={[0, -0.01, 1.012]}>
        <boxGeometry args={[0.112, 0.075, 0.05]} />
        <meshBasicMaterial color={[1.7, 0.03, 0.015]} />
      </mesh>
      {([[left, -1], [right, 1]] as const).map(([ref, s]) => (
        <group key={s} ref={ref}>
          {[[0.16, -0.5], [-0.04, 0.95]].map(([y, z]) => (
            <mesh key={z} position={[s * 0.17, y, z]}><sphereGeometry args={[0.036, 10, 8]} /><meshBasicMaterial color={[1.9, 0.5, 0.015]} /></mesh>
          ))}
        </group>
      ))}
      {on && haze > 0 && (
        <mesh position={[0, 0.05, -4.9]} rotation={[Math.PI / 2 - 0.05, 0, 0]} renderOrder={6}>
          <cylinderGeometry args={[0.08, 1.7, 8.6, 28, 1, true]} />
          <shaderMaterial vertexShader={lifted(beamVert)} fragmentShader={beamFrag} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
        </mesh>
      )}
    </>
  );
}

/** Distant lightning: one soft swell of light, then thunder a few seconds later */
function Storm() {
  const lamp = useRef<THREE.AmbientLight>(null);
  const t = useRef({ next: 9, flash: 0 });
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  useFrame((_, dt) => {
    const s = t.current;
    s.next -= dt;
    if (s.next <= 0) {
      s.next = rand(18, 40);
      s.flash = calm ? 0 : 1;
      soundEngine.thunder(rand(1.2, 3.5));
    }
    s.flash = Math.max(0, s.flash - dt * 1.7);
    if (lamp.current) lamp.current.intensity = Math.sin(s.flash * Math.PI) * 1.3;
  });
  return <ambientLight ref={lamp} color="#cfdcff" intensity={0} />;
}

export function RideEffects({ light, wet }: { light: number; wet: boolean }) {
  return (
    <>
      <Particles light={light} />
      <SkidMarks />
      {wet && <Storm />}
    </>
  );
}
