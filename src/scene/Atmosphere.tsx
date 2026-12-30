import { Suspense, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Sky } from '@react-three/drei';
import * as THREE from 'three';
import { TIME_PRESETS, WEATHER_PRESETS } from '../data/kathmandu';
import { TimeMode, WeatherMode } from '../types';

function RainStreaks({ active }: { active: boolean }) {
  const ref = useRef<THREE.LineSegments>(null);
  const count = 900;

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 90;
      const ry = Math.random() * 28;
      const rz = (Math.random() - 0.5) * 90;
      arr[i * 6] = rx;
      arr[i * 6 + 1] = ry;
      arr[i * 6 + 2] = rz;
      arr[i * 6 + 3] = rx - 0.14;
      arr[i * 6 + 4] = ry - 1.3;
      arr[i * 6 + 5] = rz;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return geo;
  }, []);

  useFrame((_, rawDt) => {
    if (!active || !ref.current) return;
    const dt = Math.min(rawDt, 0.05);
    const pos = geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const idx = i * 6;
      pos[idx + 1] -= 32 * dt;
      pos[idx + 4] -= 32 * dt;
      if (pos[idx + 1] < 0) {
        pos[idx + 1] = 28;
        pos[idx + 4] = 26.7;
      }
    }
    geometry.attributes.position.needsUpdate = true;
  });

  if (!active) return null;
  return (
    <lineSegments ref={ref} geometry={geometry}>
      <lineBasicMaterial color="#dbeafe" transparent opacity={0.38} />
    </lineSegments>
  );
}

export function Atmosphere({ timeMode, weatherMode }: { timeMode: TimeMode; weatherMode: WeatherMode }) {
  const t = TIME_PRESETS[timeMode];
  const w = WEATHER_PRESETS[weatherMode];
  const useHdriBg = timeMode === 'golden' && weatherMode === 'clear';

  return (
    <>
      <color attach="background" args={[t.fogColor]} />
      <fog attach="fog" args={[t.fogColor, w.fogNear, w.fogFar]} />
      {!t.night && !useHdriBg && <Sky sunPosition={t.sunPos} turbidity={w.rain ? 12 : 6} rayleigh={1.1} />}
      <Suspense fallback={null}>
        <Environment files="/assets/sky.hdr" background={useHdriBg} environmentIntensity={t.night ? 0.25 : 0.9} />
      </Suspense>
      <ambientLight intensity={w.rain ? t.ambInt * 0.75 : t.ambInt * 0.65} />
      <directionalLight
        position={t.sunPos}
        intensity={w.rain ? t.lightInt * 0.55 : t.lightInt}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-camera-left={-180}
        shadow-camera-right={180}
        shadow-camera-top={180}
        shadow-camera-bottom={-180}
      />
      <RainStreaks active={w.rain} />
    </>
  );
}
