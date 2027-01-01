import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { soundEngine } from '../../audio/soundEngine';
import { ride } from '../../utils/rideState';

export const raceTelemetry = {
  active: false,
  lap: 1,
  totalLaps: 3,
  checkpoint: 0,
  driftScore: 0,
  nitro: 100,
  position: 1,
  totalRacers: 4,
  lapTimeSec: 0,
  finished: false
};

const CIRCUIT: [number, number][] = [
  [0, -18],
  [26, -26],
  [44, -4],
  [40, 22],
  [12, 34],
  [-18, 28],
  [-36, 4],
  [-22, -16]
];

/**
 * Street & Circuit Race Mode:
 * 3-lap checkpoint validation, Nitrous boost (Shift) with dynamic FOV, Drift Score (Space),
 * slipstream drafting, and 3 rubber-banding AI rival cars!
 */
export function RaceMode({
  onRaceFinish,
  onToast
}: {
  onRaceFinish: (placement: number, driftScore: number, elapsedSec: number) => void;
  onToast: (msg: string) => void;
}) {
  const { camera } = useThree();
  const rivalRefs = useRef<(THREE.Group | null)[]>([]);
  const rivals = useRef([
    { progress: 0.04, speed: 0.068, color: '#ef4444', laneOffset: -2.2 },
    { progress: 0.02, speed: 0.062, color: '#3b82f6', laneOffset: 2.2 },
    { progress: 0.06, speed: 0.058, color: '#eab308', laneOffset: 0.0 }
  ]);
  const keys = useRef<Record<string, boolean>>({});
  const finishSent = useRef(false);
  const [, force] = useState(0);

  const checker = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 32;
    const x = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 2; j++) {
        x.fillStyle = (i + j) % 2 === 0 ? '#f8fafc' : '#0f172a';
        x.fillRect(i * 16, j * 16, 16, 16);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);

  useEffect(() => {
    raceTelemetry.active = true;
    raceTelemetry.lap = 1;
    raceTelemetry.checkpoint = 0;
    raceTelemetry.driftScore = 0;
    raceTelemetry.nitro = 100;
    raceTelemetry.lapTimeSec = 0;
    raceTelemetry.finished = false;
    finishSent.current = false;

    const down = (e: KeyboardEvent) => { keys.current[e.key.toLowerCase()] = true; };
    const up = (e: KeyboardEvent) => { keys.current[e.key.toLowerCase()] = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      raceTelemetry.active = false;
      checker.dispose();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [checker]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (raceTelemetry.finished) return;
    raceTelemetry.lapTimeSec += dt;

    // Nitrous boost (Shift) + FOV kick
    const boosting = !!keys.current['shift'] && raceTelemetry.nitro > 4 && ride.bike.v > 4;
    if (boosting) {
      raceTelemetry.nitro = Math.max(0, raceTelemetry.nitro - 28 * dt);
      ride.bike.v = Math.min(34, ride.bike.v + 12 * dt);
    } else {
      raceTelemetry.nitro = Math.min(100, raceTelemetry.nitro + 8 * dt);
    }
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = boosting ? 76 : 56 + Math.min(12, Math.abs(ride.bike.v) * 0.45);
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 6);
      camera.updateProjectionMatrix();
    }

    // Drift score accumulation when sliding/handbraking (Space)
    if (keys.current[' '] && Math.abs(ride.bike.v) > 6) {
      raceTelemetry.driftScore += Math.round(Math.abs(ride.bike.v) * 4.5 * dt);
    }

    // Update rubber-banding AI rivals along closed spline
    let aheadCount = 0;
    const playerLapFrac = (raceTelemetry.lap - 1) + raceTelemetry.checkpoint / CIRCUIT.length;
    rivals.current.forEach((rv, i) => {
      const gap = playerLapFrac - rv.progress;
      const rubber = THREE.MathUtils.clamp(1 + gap * 0.25, 0.78, 1.32);
      rv.progress += rv.speed * rubber * dt;
      if (rv.progress > playerLapFrac) aheadCount++;

      const norm = ((rv.progress % 1) + 1) % 1;
      const scaled = norm * CIRCUIT.length;
      const idx = Math.floor(scaled) % CIRCUIT.length;
      const next = (idx + 1) % CIRCUIT.length;
      const t = scaled - Math.floor(scaled);
      const x = THREE.MathUtils.lerp(CIRCUIT[idx][0], CIRCUIT[next][0], t);
      const z = THREE.MathUtils.lerp(CIRCUIT[idx][1], CIRCUIT[next][1], t);
      const dx = CIRCUIT[next][0] - CIRCUIT[idx][0];
      const dz = CIRCUIT[next][1] - CIRCUIT[idx][1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const rx = x + nx * rv.laneOffset;
      const rz = z + nz * rv.laneOffset;

      // Slipstream bonus if drafting behind rival
      if (Math.hypot(ride.x - rx, ride.z - rz) < 7.5 && Math.abs(ride.bike.v) > 6) {
        ride.bike.v = Math.min(35, ride.bike.v + 3.5 * dt);
      }

      const grp = rivalRefs.current[i];
      if (grp) {
        grp.position.set(rx, 0, rz);
        grp.rotation.y = Math.atan2(dx, dz);
      }
    });
    raceTelemetry.position = 1 + aheadCount;

    // Checkpoint & lap validation
    const [cx, cz] = CIRCUIT[raceTelemetry.checkpoint];
    if (Math.hypot(ride.x - cx, ride.z - cz) < 7.5) {
      soundEngine.chime(760);
      if (raceTelemetry.checkpoint + 1 >= CIRCUIT.length) {
        raceTelemetry.checkpoint = 0;
        if (raceTelemetry.lap >= raceTelemetry.totalLaps) {
          raceTelemetry.finished = true;
          if (!finishSent.current) {
            finishSent.current = true;
            onRaceFinish(raceTelemetry.position, raceTelemetry.driftScore, raceTelemetry.lapTimeSec);
          }
        } else {
          raceTelemetry.lap += 1;
          onToast(`LAP ${raceTelemetry.lap}/${raceTelemetry.totalLaps} · Position #${raceTelemetry.position}`);
        }
      } else {
        raceTelemetry.checkpoint += 1;
      }
      force((n) => n + 1);
    }
  });

  const [ax, az] = CIRCUIT[raceTelemetry.checkpoint];

  return (
    <group name="street-race-mode">
      {/* Glowing active race gate beacon */}
      <group position={[ax, 0, az]}>
        <mesh position={[0, 4.5, 0]}>
          <boxGeometry args={[9.5, 0.9, 0.25]} />
          <meshStandardMaterial map={checker} />
        </mesh>
        {[-4.6, 4.6].map((px) => (
          <mesh key={px} position={[px, 2.25, 0]}>
            <cylinderGeometry args={[0.16, 0.2, 4.5, 8]} />
            <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={0.6} />
          </mesh>
        ))}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
          <ringGeometry args={[4.4, 5.2, 32]} />
          <meshBasicMaterial color="#00f5d4" transparent opacity={0.8} depthWrite={false} />
        </mesh>
      </group>

      {/* AI Rival Supercars */}
      {rivals.current.map((rv, i) => (
        <group key={i} ref={(el) => { rivalRefs.current[i] = el; }}>
          <mesh position={[0, 0.55, 0]} castShadow>
            <boxGeometry args={[1.9, 0.65, 4.2]} />
            <meshStandardMaterial color={rv.color} metalness={0.65} roughness={0.28} />
          </mesh>
          <mesh position={[0, 1.02, -0.25]} castShadow>
            <boxGeometry args={[1.6, 0.48, 2.0]} />
            <meshStandardMaterial color="#111827" metalness={0.85} roughness={0.18} />
          </mesh>
          <mesh position={[0, 0.92, -2.0]}>
            <boxGeometry args={[1.8, 0.08, 0.35]} />
            <meshStandardMaterial color="#1f2937" metalness={0.7} />
          </mesh>
          {[-0.65, 0.65].map((tx) => (
            <mesh key={tx} position={[tx, 0.52, -2.12]}>
              <boxGeometry args={[0.38, 0.14, 0.04]} />
              <meshBasicMaterial color="#ef4444" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
