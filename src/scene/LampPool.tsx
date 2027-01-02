import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface Lamp { at: THREE.Object3D; color: string; intensity: number; distance: number; flicker: boolean }
const lamps = new Set<Lamp>();

/** Marks a place that should give light. The light itself comes from the pool, when the player is near. */
export function LampSpot({ position, color, intensity, distance, flicker = false }: { position: [number, number, number]; color: string; intensity: number; distance: number; flicker?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const lamp = { at: ref.current!, color, intensity, distance, flicker };
    lamps.add(lamp);
    return () => { lamps.delete(lamp); };
  }, [color, intensity, distance, flicker]);
  return <group ref={ref} position={position} />;
}

const SIZE = 3;
const spot = new THREE.Vector3();

/**
 * Every light in the scene is worked out for every pixel, and a change in their number makes the graphics
 * card rebuild every shader. So there are always exactly three, lent to the nearest lamps.
 */
export function LampPool() {
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const lent = useRef<(Lamp | null)[]>(Array(SIZE).fill(null));
  const wait = useRef(0);
  useFrame(({ camera, clock }, dt) => {
    wait.current -= dt;
    if (wait.current <= 0) {
      wait.current = 0.4;
      const near = [...lamps]
        .map((l) => ({ l, d: l.at.getWorldPosition(spot).distanceTo(camera.position) - l.distance }))
        .filter((e) => e.d < 45)
        .sort((a, b) => a.d - b.d)
        .slice(0, SIZE)
        .map((e) => e.l);
      // Lamps that stay lit keep their light, so nothing jumps
      lent.current = lent.current.map((l) => (l && near.includes(l) ? l : null));
      for (const l of near) if (!lent.current.includes(l)) lent.current[lent.current.indexOf(null)] = l;
    }
    lights.current.forEach((light, i) => {
      if (!light) return;
      const l = lent.current[i];
      if (!l || !lamps.has(l)) { light.intensity = 0; return; }
      l.at.getWorldPosition(light.position);
      light.color.set(l.color);
      light.distance = l.distance;
      const t = clock.elapsedTime;
      light.intensity = l.intensity * (l.flicker ? 0.9 + Math.sin(t * 14.3) * 0.25 + Math.cos(t * 23.7) * 0.17 : 1);
    });
  });
  return <>{Array.from({ length: SIZE }, (_, i) => <pointLight key={i} ref={(l) => { lights.current[i] = l; }} intensity={0} decay={2} />)}</>;
}
