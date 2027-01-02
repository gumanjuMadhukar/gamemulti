import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BattleMapTheme } from '../data/battleMaps';
import { WEATHER_PRESETS } from '../data/kathmandu';
import { TimeMode, WeatherMode } from '../types';
import { arenaState } from '../utils/arenaState';
import { touch } from '../touch/input';
import { QualityPreset } from '../utils/quality';
import { rng } from '../utils/textures';
import { Skyline } from './Skyline';
import { cascadesReady, FAR_CASCADE, shadowWindow, sunDisc } from './sunShadows';

interface Look {
  zenith: string; horizon: string; glow: string; sun: string; ground: string;
  sunPos: [number, number, number];
  sunInt: number; hemi: number; env: number; stars: number; cloud: string;
}

const LOOKS: Record<TimeMode, Look> = {
  morning: { zenith: '#2f66a8', horizon: '#bfd2de', glow: '#fff0d2', sun: '#fff1dc', ground: '#8b8478', sunPos: [90, 85, 110], sunInt: 3.3, hemi: 0.9, env: 1.0, stars: 0, cloud: '#ffffff' },
  golden: { zenith: '#3a7cc4', horizon: '#cfdcdf', glow: '#ffdca6', sun: '#ffe0b0', ground: '#a88c66', sunPos: [96, 78, 104], sunInt: 4.5, hemi: 0.75, env: 0.95, stars: 0, cloud: '#fff6ea' },
  dusk: { zenith: '#1c2747', horizon: '#a8697a', glow: '#ff8a4a', sun: '#ff9a68', ground: '#3b3440', sunPos: [-110, 20, -80], sunInt: 1.5, hemi: 1.0, env: 1.2, stars: 0.35, cloud: '#c9808a' },
  night: { zenith: '#060a16', horizon: '#1d2940', glow: '#3c5078', sun: '#9db6e6', ground: '#10141c', sunPos: [60, 90, 40], sunInt: 0.8, hemi: 1.5, env: 1.6, stars: 1, cloud: '#26324a' },
  vice: { zenith: '#1b1145', horizon: '#e84c8e', glow: '#ff8e53', sun: '#ff70a6', ground: '#2a1638', sunPos: [-130, 22, -95], sunInt: 2.3, hemi: 1.05, env: 1.25, stars: 0.55, cloud: '#ff7eb6' }
};

// Pinned to the far plane and drawn after everything solid, so only pixels that really show sky pay for clouds
const skyVert = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = (projectionMatrix * modelViewMatrix * vec4(position,1.0)).xyww; }`;
const skyFrag = `
varying vec3 vDir;
uniform vec3 zenith, horizon, glow, sunCol, ground, cloudCol, sunDir;
uniform float stars, cover, disc;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*ns(p); p=p*2.03+17.; a*=.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.);
  float sd = max(dot(d, sunDir), 0.);
  vec3 col = mix(horizon, zenith, pow(smoothstep(0., .7, up), .42));
  col += glow * (pow(sd, 6.) * .28 + pow(sd, 48.) * .4) * (1. - cover * .7);
  if (d.y > .015) {
    vec2 uv = d.xz / (d.y + .14);
    float n = fbm(uv * 1.15 + 3.);
    float c = smoothstep(mix(.56, .2, cover), mix(.9, .58, cover), n);
    float lit = fbm(uv * 1.15 + 3. + sunDir.xz * .18);
    vec3 cc = mix(cloudCol * .62, cloudCol, smoothstep(.75, .3, lit)) + glow * pow(sd, 8.) * .3;
    col = mix(col, mix(cc, horizon * .8, cover * .6), c * smoothstep(.015, .16, d.y) * .82);
    if (stars > 0.) {
      vec2 g = d.xz / (1. + d.y) * 210.;
      float s = step(.9965, h2(floor(g))) * smoothstep(.45, .1, length(fract(g) - .5));
      col += s * stars * (1. - c) * smoothstep(.05, .3, d.y);
    }
  }
  col += sunCol * smoothstep(.99955, .99985, sd) * 9. * disc * (1. - cover);
  col = mix(col, ground, smoothstep(0., -.06, d.y));
  // Not tone mapped, like scene fog, so the horizon and the haze in front of it are the same colour
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`;

function makeSkyMaterial(look: Look, cover: number, disc: number) {
  return new THREE.ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    uniforms: {
      zenith: { value: new THREE.Color(look.zenith) },
      horizon: { value: new THREE.Color(look.horizon) },
      glow: { value: new THREE.Color(look.glow) },
      sunCol: { value: new THREE.Color(look.sun) },
      ground: { value: new THREE.Color(look.ground) },
      cloudCol: { value: new THREE.Color(look.cloud) },
      sunDir: { value: new THREE.Vector3(...look.sunPos).normalize() },
      stars: { value: look.stars },
      cover: { value: cover },
      disc: { value: disc }
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false
  });
}

const SKY_GEOMETRY = new THREE.SphereGeometry(1, 32, 20);

function SkyDome({ look, cover }: { look: Look; cover: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const material = useMemo(() => makeSkyMaterial(look, cover, 1), [look, cover]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }) => { ref.current?.position.copy(camera.position); });
  return <mesh ref={ref} geometry={SKY_GEOMETRY} material={material} scale={1200} frustumCulled={false} renderOrder={10} />;
}

/** Reflections and soft fill: the sky is baked into one small environment map per look, never per frame. */
function SkyEnvironment({ look, cover }: { look: Look; cover: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const material = makeSkyMaterial(look, cover, 0);
    const bakeScene = new THREE.Scene();
    const dome = new THREE.Mesh(SKY_GEOMETRY, material);
    dome.scale.setScalar(10);
    bakeScene.add(dome);
    const pmrem = new THREE.PMREMGenerator(gl);
    const baked = pmrem.fromScene(bakeScene, 0, 0.1, 50);
    pmrem.dispose();
    material.dispose();
    scene.environment = baked.texture;
    scene.environmentIntensity = look.env;
    return () => {
      if (scene.environment === baked.texture) scene.environment = null;
      baked.dispose();
    };
  }, [gl, scene, look, cover]);
  return null;
}

/** Layered valley ridges with the Himalayan snow line to the north (-z), or low desert mesas around the player. */
function Ridges({ look, haze, desert = false }: { look: Look; haze: number; desert?: boolean }) {
  const group = useRef<THREE.Group>(null);
  // The desert battleground is wider than the ridge ring, so there the ring travels with the player
  useFrame(({ camera }) => { if (desert) group.current?.position.set(camera.position.x, 0, camera.position.z); });
  const geos = useMemo(() => {
    const horizon = new THREE.Color(look.horizon);
    const lightness = Math.max(0.12, Math.min(1, look.sunInt / 3.3));
    const layers = desert ? [
      { r: 1080, base: 34, amp: 96, seed: 31, col: '#9a8a80', fade: 0.7, snow: false },
      { r: 940, base: 14, amp: 74, seed: 37, col: '#98806a', fade: 0.58, snow: false },
      { r: 820, base: 4, amp: 44, seed: 41, col: '#94775a', fade: 0.44, snow: false }
    ] : [
      { r: 1080, base: 62, amp: 120, seed: 5, col: '#6f86a6', fade: 0.5, snow: true },
      { r: 940, base: 40, amp: 50, seed: 11, col: '#5d7284', fade: 0.55, snow: false },
      { r: 820, base: 20, amp: 32, seed: 23, col: '#46584f', fade: 0.36, snow: false }
    ];
    return layers.map((L) => {
      const r = rng(L.seed);
      const waves = Array.from({ length: 14 }, (_, i) => ({ f: 5 + Math.floor(i * i * 1.3 + r() * 4), p: r() * 6.28, a: 1 / (1 + i * 0.75) }));
      const N = desert ? 200 : 420;
      const R = desert ? 4 : 7;
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      const c = new THREE.Color();
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        let h = 0;
        let tot = 0;
        for (const w of waves) { h += w.a * (1 - Math.abs(Math.sin(a * w.f * 0.5 + w.p))); tot += w.a; }
        const north = Math.max(0, -Math.sin(a));
        // Mesas: flatten the peaks into tablelands with steep shoulders
        const mesa = desert ? THREE.MathUtils.smoothstep(h / tot, 0.34, 0.5) * 0.7 + (h / tot) * 0.3 : h / tot;
        const height = L.snow ? (L.base + L.amp * (h / tot) * 1.6) * Math.pow(north, 0.6) : L.base + L.amp * mesa;
        for (let k = 0; k < R; k++) {
          const t = k / (R - 1);
          pos.push(Math.cos(a) * L.r, -12 + (height + 12) * t, Math.sin(a) * L.r);
          const crease = desert
            ? 0.94 + 0.12 * Math.sin(a * 46 + Math.sin(a * 19) * 3) - t * 0.05
            : 0.82 + 0.3 * Math.sin(a * 160 + t * 9 + Math.sin(a * 67) * 4);
          c.set(L.col).multiplyScalar(crease);
          if (L.snow && t > 0.45 + 0.16 * Math.sin(a * 90)) c.set('#f2f5fa').multiplyScalar(0.5 + crease * 0.24);
          c.multiplyScalar(lightness);
          c.lerp(horizon, Math.min(1, L.fade + (1 - t) * 0.4 + haze));
          col.push(c.r, c.g, c.b);
          if (i < N && k < R - 1) {
            const q = i * R + k;
            idx.push(q, q + 1, q + R, q + 1, q + R + 1, q + R);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      return g;
    });
  }, [look, haze, desert]);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  return (
    <group ref={group}>
      {/* After solid geometry and nearest first, so covered ridges cost nothing */}
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} renderOrder={9 - i} frustumCulled={false}>
          <meshBasicMaterial vertexColors side={THREE.DoubleSide} fog={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function RainStreaks() {
  const ref = useRef<THREE.LineSegments>(null);
  const geometry = useMemo(() => {
    const r = rng(3);
    const arr = new Float32Array(1400 * 6);
    for (let i = 0; i < 1400; i++) {
      const [x, y, z] = [(r() - 0.5) * 50, r() * 22, (r() - 0.5) * 50];
      arr.set([x, y, z, x - 0.05, y - 0.55 - r() * 0.3, z], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ camera }, rawDt) => {
    if (!ref.current) return;
    const dt = Math.min(rawDt, 0.05);
    const pos = geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < pos.length; i += 6) {
      const drop = pos[i + 1] < 0 ? 22 : -26 * dt;
      pos[i + 1] += drop;
      pos[i + 4] += drop;
    }
    geometry.attributes.position.needsUpdate = true;
    ref.current.position.set(camera.position.x, 0, camera.position.z);
  });
  return (
    <lineSegments ref={ref} geometry={geometry} frustumCulled={false}>
      <lineBasicMaterial color="#c3d0da" transparent opacity={0.26} depthWrite={false} />
    </lineSegments>
  );
}

const DUST_BOX = new THREE.Vector3(44, 9, 44);
const dustVert = `
uniform float time, scale; uniform vec3 wind, box; varying float vFade;
void main(){
  // Motes live in the world and wrap in a box around the camera; the CPU only advances the clock
  vec3 p = position * box + wind * time + .35 * sin(time * .4 + position.zxy * 40.);
  vec3 rel = mod(p - cameraPosition + box * .5, box) - box * .5;
  vec4 mv = viewMatrix * vec4(cameraPosition + rel, 1.);
  vFade = smoothstep(.5, .32, length(rel.xz) / box.x) * smoothstep(.4, 2., -mv.z);
  gl_PointSize = clamp(.05 * scale / max(.3, -mv.z), 1.5, 12.);
  gl_Position = projectionMatrix * mv;
}`;
const dustFrag = `
uniform vec3 color; uniform float opacity; varying float vFade;
void main(){
  float d = length(gl_PointCoord - .5) * 2.;
  float a = (1. - smoothstep(.1, 1., d)) * opacity * vFade;
  if (a < .004) discard;
  gl_FragColor = vec4(color, a);
  #include <colorspace_fragment>
}`;

function DustMotes({ color, opacity, count, wind }: { color: string; opacity: number; count: number; wind: [number, number, number] }) {
  const [wx, wy, wz] = wind;
  const geometry = useMemo(() => {
    const r = rng(77);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, r), 3));
    return g;
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: dustVert,
    fragmentShader: dustFrag,
    uniforms: {
      time: { value: 0 },
      scale: { value: 800 },
      wind: { value: new THREE.Vector3(wx, wy, wz) },
      box: { value: DUST_BOX },
      color: { value: new THREE.Color(color) },
      opacity: { value: opacity }
    },
    transparent: true,
    depthWrite: false
  }), [color, opacity, wx, wy, wz]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock, size, viewport }) => {
    material.uniforms.time.value = clock.elapsedTime;
    material.uniforms.scale.value = size.height * viewport.dpr;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

const STILL_REFRESH_MS = 250;
const SUN_DISTANCE = 130;

/**
 * Sun whose shadow window follows the player. The window moves in whole shadow texels, so edges never
 * crawl. In the arena the map is redrawn only when the window moves, when a soldier inside it moves
 * (rate-limited by the preset), or a few times a second to catch doors and debris.
 */
function FollowSun({ look, dim, quality, focus, shadows, arena }: {
  look: Look;
  dim: number;
  quality: QualityPreset;
  focus: React.MutableRefObject<{ x: number; z: number }>;
  shadows: boolean;
  arena: boolean;
}) {
  const light = useRef<THREE.DirectionalLight>(null);
  const gl = useThree((s) => s.gl);
  const wide = !arena && cascadesReady ? quality.cascade : undefined;
  const R = wide?.near ?? quality.shadowRange;
  const farLight = useRef<THREE.DirectionalLight>(null);
  const farAt = useRef({ x: NaN, z: NaN, at: 0 });
  const axes = useMemo(() => {
    const dir = new THREE.Vector3(...look.sunPos).normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
    return { dir, right, up: new THREE.Vector3().crossVectors(dir, right) };
  }, [look]);
  const last = useRef({ u: NaN, v: NaN, at: 0 });
  const odd = useRef(false);

  useEffect(() => {
    gl.shadowMap.autoUpdate = !arena;
    gl.shadowMap.needsUpdate = true;
    last.current.u = NaN;
    farAt.current.x = NaN;
    return () => { gl.shadowMap.autoUpdate = true; };
  }, [gl, arena, quality, look, shadows]);

  useFrame(({ camera }) => {
    const l = light.current;
    if (!l) return;
    const { dir, right, up } = axes;
    const { x, z } = focus.current;
    sunDisc.position.copy(camera.position).addScaledVector(dir, 900);
    const fl = farLight.current;
    if (fl && wide) {
      // The wide map changes little from frame to frame, so it is redrawn only now and then
      const f = farAt.current, t = performance.now();
      if (!(Math.hypot(x - f.x, z - f.z) < 10) || t - f.at > wide.ms) {
        const step = (2 * wide.far) / quality.shadowSize, a = x * right.x + z * right.z, b = x * up.x + z * up.z;
        fl.target.position.set(x, 0, z).addScaledVector(right, Math.round(a / step) * step - a).addScaledVector(up, Math.round(b / step) * step - b);
        fl.position.copy(fl.target.position).addScaledVector(dir, SUN_DISTANCE * 1.6);
        fl.target.updateMatrixWorld();
        fl.updateMatrixWorld();
        fl.shadow.needsUpdate = true;
        Object.assign(f, { x, z, at: t });
      }
    }
    const texel = (2 * R) / quality.shadowSize;
    // Cars and bikes redraw every frame anyway; on foot, moving in ~2 m hops keeps redraws rare
    const step = arena ? texel * Math.max(1, Math.round(2 / texel)) : texel;
    const u0 = x * right.x + z * right.z;
    const v0 = x * up.x + z * up.z;
    const u = Math.round(u0 / step) * step;
    const v = Math.round(v0 / step) * step;
    const now = performance.now();
    const moved = u !== last.current.u || v !== last.current.v;
    if (moved) {
      last.current.u = u;
      last.current.v = v;
      l.target.position.set(x, 0, z).addScaledVector(right, u - u0).addScaledVector(up, v - v0);
      l.position.copy(l.target.position).addScaledVector(dir, SUN_DISTANCE);
      l.target.updateMatrixWorld();
    }
    if (!arena) {
      // Drawing everything again for the sun's shadow is a fifth of a phone's work; every other frame looks the same
      l.shadow.autoUpdate = !touch.on;
      odd.current = !odd.current;
      if (touch.on && odd.current) l.shadow.needsUpdate = true;
      return;
    }
    l.shadow.autoUpdate = true;
    shadowWindow.x = x;
    shadowWindow.z = z;
    shadowWindow.range = R;
    const busy = shadowWindow.moverNear || !arenaState.fpv;
    if (moved || now - last.current.at >= (busy ? quality.shadowRefreshMs - 2 : STILL_REFRESH_MS)) {
      last.current.at = now;
      shadowWindow.moverNear = false;
      gl.shadowMap.needsUpdate = true;
    }
  });
  return (
    <>
    <directionalLight
      key={`${quality.shadowSize}-${R}`}
      ref={light}
      color={look.sun}
      intensity={look.sunInt * dim}
      castShadow={shadows}
      shadow-mapSize={[quality.shadowSize, quality.shadowSize]}
      shadow-bias={-0.0005}
      // Must cover what the soft edge samples, or low sun draws stripes on flat ground
      shadow-normalBias={Math.max(0.04, ((2 * R) / quality.shadowSize) * 1.6)}
      shadow-camera-left={-R}
      shadow-camera-right={R}
      shadow-camera-top={R}
      shadow-camera-bottom={-R}
      shadow-camera-near={10}
      shadow-camera-far={260}
    />
    {/* Gives no light of its own: the sun above looks its shadows up here once they are too far for the sharp map */}
    {wide && shadows && (
      <directionalLight
        key={`far-${quality.shadowSize}-${wide.far}`}
        ref={farLight}
        intensity={0}
        castShadow
        shadow-autoUpdate={false}
        shadow-radius={FAR_CASCADE}
        shadow-mapSize={[quality.shadowSize, quality.shadowSize]}
        shadow-bias={-0.0008}
        shadow-normalBias={((2 * wide.far) / quality.shadowSize) * 1.6}
        shadow-camera-left={-wide.far}
        shadow-camera-right={wide.far}
        shadow-camera-top={wide.far}
        shadow-camera-bottom={-wide.far}
        shadow-camera-near={10}
        shadow-camera-far={460}
      />
    )}
    <primitive object={sunDisc} visible={look.stars < 1 && dim === 1 && !arena} />
    </>
  );
}

const DESERT_WIND: [number, number, number] = [1.5, 0.05, 0.6];
const STILL_AIR: [number, number, number] = [0.05, 0.01, 0.03];

export const Atmosphere = memo(function Atmosphere({
  timeMode, weatherMode, quality, focus, shadows, arenaTheme, valleyMap
}: {
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  quality: QualityPreset;
  focus: React.MutableRefObject<{ x: number; z: number }>;
  shadows: boolean;
  arenaTheme?: BattleMapTheme | null;
  /** Show the valley's real surroundings, and fade the city out where its streets stop being drawn */
  valleyMap: boolean;
}) {
  const desert = arenaTheme?.id === 'mustang';
  const w = WEATHER_PRESETS[weatherMode];
  const cover = arenaTheme ? (arenaTheme.id === 'pokhara' ? 0.42 : arenaTheme.id === 'mustang' ? 0.08 : 0.25) : (weatherMode === 'rain' ? 1 : weatherMode === 'mist' ? 0.6 : 0.12);
  const look = useMemo<Look>(() => {
    if (arenaTheme) {
      return {
        zenith: arenaTheme.skyTop,
        horizon: arenaTheme.skyHorizon,
        glow: arenaTheme.skyHorizon,
        sun: arenaTheme.sunColor,
        ground: arenaTheme.outerColor,
        sunPos: arenaTheme.id === 'mustang' ? [110, 95, 70] : [85, 92, 110],
        sunInt: arenaTheme.sunIntensity,
        hemi: 1.05,
        env: arenaTheme.id === 'mustang' ? 0.5 : 0.9,
        stars: 0,
        cloud: arenaTheme.id === 'mustang' ? '#fff4e0' : '#f1f5f9'
      };
    }
    const L = LOOKS[timeMode];
    if (weatherMode === 'clear') return L;
    const grey = new THREE.Color(weatherMode === 'rain' ? '#6f7a84' : '#a9b2b6').multiplyScalar(timeMode === 'night' ? 0.12 : timeMode === 'dusk' ? 0.45 : 1);
    const mix = (c: string, k: number) => `#${new THREE.Color(c).lerp(grey, k).getHexString()}`;
    return { ...L, zenith: mix(L.zenith, 0.75), horizon: mix(L.horizon, 0.7), cloud: mix(L.cloud, 0.5), stars: 0 };
  }, [timeMode, weatherMode, arenaTheme]);

  return (
    <>
      {arenaTheme?.fogDensity
        ? <fogExp2 key="haze" attach="fog" args={[arenaTheme.fogColor, arenaTheme.fogDensity]} />
        : arenaTheme
          ? <fog key="linear" attach="fog" args={[arenaTheme.fogColor, arenaTheme.fogNear, arenaTheme.fogFar]} />
          // Thickens like real haze, and is complete (98%) where the streets stop being drawn
          : <fogExp2 key="haze" attach="fog" args={[look.horizon, 2 / (valleyMap ? Math.min(w.fogFar * 1.9, quality.viewDistance * 0.97) : w.fogFar * 1.5)]} />}
      <SkyDome look={look} cover={cover} />
      {valleyMap && !arenaTheme && <Skyline sunPos={look.sunPos} sun={look.sun} horizon={look.horizon} light={Math.max(0.12, Math.min(1, look.sunInt / 3.3))} mist={weatherMode === 'clear' ? 0 : 1} />}
      {((!arenaTheme && !valleyMap) || desert) && <Ridges look={look} haze={weatherMode === 'clear' || desert ? 0 : 0.4} desert={desert} />}
      <SkyEnvironment look={look} cover={cover} />
      {/* Night sky colours are too dark to light anything, so moonlit fill gets its own blue */}
      <hemisphereLight args={arenaTheme ? [arenaTheme.hemiSky, arenaTheme.hemiGround, desert ? 0.8 : 0.98] : (timeMode === 'night' ? ['#6f8cc4', '#4a4238', 0.75] : [look.horizon, look.ground, look.hemi * 0.92])} />
      <FollowSun look={look} dim={arenaTheme ? 1 : (weatherMode === 'rain' ? 0.3 : weatherMode === 'mist' ? 0.55 : 1)} quality={quality} focus={focus} shadows={shadows} arena={!!arenaTheme} />
      {/* Coloured fill for the city; the arena relies on one sun plus sky and ground bounce */}
      {!arenaTheme && (
        <directionalLight
          position={[-look.sunPos[0] * 0.6, Math.max(18, look.sunPos[1] * 0.4), -look.sunPos[2] * 0.6]}
          color={timeMode === 'night' ? '#8ab4f8' : timeMode === 'vice' ? '#00f5d4' : timeMode === 'dusk' ? '#c89ab2' : '#ffcf9c'}
          intensity={timeMode === 'night' ? 0.32 : timeMode === 'vice' ? 0.85 : 0.48}
        />
      )}
      {desert && <DustMotes color="#fff0d6" opacity={0.5} count={quality.dustMotes} wind={DESERT_WIND} />}
      {!arenaTheme && !w.rain && (
        <DustMotes
          color={timeMode === 'golden' ? '#ffe0b2' : timeMode === 'dusk' ? '#e8c4c4' : '#f1ede4'}
          opacity={timeMode === 'night' ? 0.14 : timeMode === 'golden' ? 0.34 : 0.22}
          count={quality.dustMotes}
          wind={STILL_AIR}
        />
      )}
      {w.rain && <RainStreaks />}
    </>
  );
});
