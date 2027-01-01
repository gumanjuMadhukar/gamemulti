import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment } from '@react-three/drei';
import * as THREE from 'three';
import { BattleMapTheme } from '../data/battleMaps';
import { WEATHER_PRESETS } from '../data/kathmandu';
import { TimeMode, WeatherMode } from '../types';
import { QualityPreset } from '../utils/quality';
import { rng } from '../utils/textures';

interface Look {
  zenith: string; horizon: string; glow: string; sun: string; ground: string;
  sunPos: [number, number, number];
  sunInt: number; hemi: number; env: number; stars: number; cloud: string;
}

const LOOKS: Record<TimeMode, Look> = {
  morning: { zenith: '#2f66a8', horizon: '#bfd2de', glow: '#fff0d2', sun: '#fff1dc', ground: '#8b8478', sunPos: [90, 85, 110], sunInt: 3.3, hemi: 0.9, env: 1.0, stars: 0, cloud: '#ffffff' },
  golden: { zenith: '#2f5f9e', horizon: '#d9b48c', glow: '#ffb866', sun: '#ffc98c', ground: '#8a7560', sunPos: [120, 44, 85], sunInt: 3.6, hemi: 0.95, env: 1.1, stars: 0, cloud: '#ffe3c4' },
  dusk: { zenith: '#1c2747', horizon: '#a8697a', glow: '#ff8a4a', sun: '#ff9a68', ground: '#3b3440', sunPos: [-110, 20, -80], sunInt: 1.5, hemi: 1.0, env: 1.2, stars: 0.35, cloud: '#c9808a' },
  night: { zenith: '#060a16', horizon: '#1d2940', glow: '#3c5078', sun: '#9db6e6', ground: '#10141c', sunPos: [60, 90, 40], sunInt: 0.8, hemi: 1.5, env: 1.6, stars: 1, cloud: '#26324a' },
  vice: { zenith: '#1b1145', horizon: '#e84c8e', glow: '#ff8e53', sun: '#ff70a6', ground: '#2a1638', sunPos: [-130, 22, -95], sunInt: 2.3, hemi: 1.05, env: 1.25, stars: 0.55, cloud: '#ff7eb6' }
};

const skyVert = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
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
  gl_FragColor = vec4(col, 1.);
}`;

function SkyDome({ look, cover, disc = 1 }: { look: Look; cover: number; disc?: number }) {
  const uniforms = useMemo(() => ({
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
  }), [look, cover, disc]);
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => { if (disc) ref.current?.position.copy(camera.position); });
  return (
    <mesh ref={ref} scale={1200} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[1, 32, 20]} />
      <shaderMaterial key={`${look.zenith}${cover}`} vertexShader={skyVert} fragmentShader={skyFrag} uniforms={uniforms} side={THREE.BackSide} depthWrite={false} fog={false} toneMapped={false} />
    </mesh>
  );
}

/** Layered valley ridges, with the snow line of the Himalaya to the north (-z). */
function Ridges({ look, haze }: { look: Look; haze: number }) {
  const geos = useMemo(() => {
    const horizon = new THREE.Color(look.horizon);
    const lightness = Math.max(0.12, Math.min(1, look.sunInt / 3.3));
    const layers = [
      { r: 1080, base: 62, amp: 120, seed: 5, col: '#6f86a6', fade: 0.5, snow: true },
      { r: 940, base: 40, amp: 50, seed: 11, col: '#5d7284', fade: 0.55, snow: false },
      { r: 820, base: 20, amp: 32, seed: 23, col: '#46584f', fade: 0.36, snow: false }
    ];
    return layers.map((L) => {
      const r = rng(L.seed);
      const waves = Array.from({ length: 14 }, (_, i) => ({ f: 5 + Math.floor(i * i * 1.3 + r() * 4), p: r() * 6.28, a: 1 / (1 + i * 0.75) }));
      const N = 420;
      const R = 7;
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
        const height = L.snow ? (L.base + L.amp * (h / tot) * 1.6) * Math.pow(north, 0.6) : L.base + L.amp * (h / tot);
        for (let k = 0; k < R; k++) {
          const t = k / (R - 1);
          pos.push(Math.cos(a) * L.r, -12 + (height + 12) * t, Math.sin(a) * L.r);
          const crease = 0.82 + 0.3 * Math.sin(a * 160 + t * 9 + Math.sin(a * 67) * 4);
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
  }, [look, haze]);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  return (
    <>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} renderOrder={-9 + i} frustumCulled={false}>
          <meshBasicMaterial vertexColors side={THREE.DoubleSide} fog={false} depthWrite={false} />
        </mesh>
      ))}
    </>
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

function makeSoftDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function DustMotes({ color, opacity }: { color: string; opacity: number }) {
  const ref = useRef<THREE.Points>(null);
  const dotTex = useMemo(makeSoftDot, []);
  useEffect(() => () => dotTex.dispose(), [dotTex]);
  const geometry = useMemo(() => {
    const r = rng(77);
    const count = 180;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (r() - 0.5) * 44;
      arr[i * 3 + 1] = 0.5 + r() * 8.5;
      arr[i * 3 + 2] = (r() - 0.5) * 44;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ camera, clock }, rawDt) => {
    if (!ref.current) return;
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const pos = geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] += Math.sin(t * 0.25 + i) * 0.08 * dt;
      pos[i + 1] += Math.cos(t * 0.18 + i * 0.7) * 0.05 * dt;
      if (pos[i + 1] > 9.5) pos[i + 1] = 0.6;
      if (pos[i + 1] < 0.4) pos[i + 1] = 8.8;
    }
    geometry.attributes.position.needsUpdate = true;
    ref.current.position.set(camera.position.x, 0, camera.position.z);
  });
  return (
    <points ref={ref} geometry={geometry} frustumCulled={false}>
      <pointsMaterial map={dotTex} color={color} size={0.14} sizeAttenuation transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
}

/** Sun whose shadow window follows the player, so shadow detail stays sharp anywhere on the map. */
function FollowSun({ look, dim, quality, focus }: { look: Look; dim: number; quality: QualityPreset; focus: React.MutableRefObject<{ x: number; z: number }> }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const dir = useMemo(() => new THREE.Vector3(...look.sunPos).normalize(), [look]);
  const R = quality.shadowRange;
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    // Snap to a coarse grid so shadow edges do not crawl while riding
    const x = Math.round(focus.current.x / 2) * 2;
    const z = Math.round(focus.current.z / 2) * 2;
    l.target.position.set(x, 0, z);
    l.position.set(x + dir.x * 130, dir.y * 130, z + dir.z * 130);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      key={`${quality.shadowSize}`}
      ref={light}
      color={look.sun}
      intensity={look.sunInt * dim}
      castShadow
      shadow-mapSize={[quality.shadowSize, quality.shadowSize]}
      shadow-bias={-0.0004}
      shadow-normalBias={0.05}
      shadow-camera-left={-R}
      shadow-camera-right={R}
      shadow-camera-top={R}
      shadow-camera-bottom={-R}
      shadow-camera-near={10}
      shadow-camera-far={260}
    />
  );
}

export const Atmosphere = memo(function Atmosphere({
  timeMode, weatherMode, quality, focus, arenaTheme
}: {
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  quality: QualityPreset;
  focus: React.MutableRefObject<{ x: number; z: number }>;
  arenaTheme?: BattleMapTheme | null;
}) {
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
        env: 0.9,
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
      <fog attach="fog" args={arenaTheme ? [arenaTheme.fogColor, arenaTheme.fogNear, arenaTheme.fogFar] : [look.horizon, w.fogNear * 0.7, w.fogFar * 1.5]} />
      <SkyDome look={look} cover={cover} />
      {!arenaTheme && <Ridges look={look} haze={weatherMode === 'clear' ? 0 : 0.4} />}
      <Environment key={arenaTheme ? arenaTheme.id : `${timeMode}-${weatherMode}`} frames={1} resolution={128} environmentIntensity={look.env}>
        <SkyDome look={look} cover={cover} disc={0} />
      </Environment>
      {/* Night sky colours are too dark to light anything, so moonlit fill gets its own blue */}
      <hemisphereLight args={arenaTheme ? [arenaTheme.hemiSky, arenaTheme.hemiGround, 0.98] : (timeMode === 'night' ? ['#6f8cc4', '#4a4238', 0.75] : [look.horizon, look.ground, look.hemi * 0.92])} />
      <FollowSun look={look} dim={arenaTheme ? 1 : (weatherMode === 'rain' ? 0.3 : weatherMode === 'mist' ? 0.55 : 1)} quality={quality} focus={focus} />
      {/* Subtle neutral sky fill in Battle Arena (eliminates red/orange glow bleed on walls!) */}
      <directionalLight
        position={[-look.sunPos[0] * 0.6, Math.max(18, look.sunPos[1] * 0.4), -look.sunPos[2] * 0.6]}
        color={arenaTheme ? arenaTheme.hemiSky : (timeMode === 'night' ? '#8ab4f8' : timeMode === 'vice' ? '#00f5d4' : timeMode === 'dusk' ? '#c89ab2' : '#ffcf9c')}
        intensity={arenaTheme ? 0.42 : (timeMode === 'night' ? 0.32 : timeMode === 'vice' ? 0.85 : 0.48)}
      />
      {!arenaTheme && !w.rain && (
        <DustMotes
          color={timeMode === 'golden' ? '#ffe0b2' : timeMode === 'dusk' ? '#e8c4c4' : '#f1ede4'}
          opacity={timeMode === 'night' ? 0.14 : timeMode === 'golden' ? 0.34 : 0.22}
        />
      )}
      {w.rain && <RainStreaks />}
    </>
  );
});
