import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LANDMARKS } from '../data/kathmandu';
import { LocalPerson } from '../models/Characters';
import { soundEngine } from '../audio/soundEngine';
import { playerMotion, ride } from '../utils/physicsEventsBridge';

export const KIRANA_SPOT = { x: -13.5, z: 4.5, name: 'Basantapur Kirana Pasal' };
export const HOSPITAL_SPOT = { x: 18.5, z: 12.0, name: 'City Hospital & Clinic' };
export const BUS_STOP_SPOT = { x: -4.5, z: 13.5, name: 'Sajha Bus Stop' };

export interface RideJob {
  fromName: string;
  toId: string;
  toName: string;
  toX: number;
  toZ: number;
  fare: number;
}

const PASSENGER_SPOTS = [
  { id: 'p-basantapur', name: 'Ramesh', x: 5.5, z: 11.2, toId: 'kumari', fare: 110, variant: 0 },
  { id: 'p-kumari', name: 'Sita', x: -20.5, z: 16.5, toId: 'asan', fare: 180, variant: 1 },
  { id: 'p-hanuman', name: 'Bikram', x: 24.5, z: -15.5, toId: 'dharahara', fare: 220, variant: 2 },
  { id: 'p-asan', name: 'Maya', x: 91.0, z: -110.0, toId: 'basantapur', fare: 190, variant: 3 }
];

const BUS_STOPS = [
  { id: 'basantapur', name: 'Basantapur', x: 0, z: 8 },
  { id: 'home', name: 'Newari Home', x: 12, z: 2.5 },
  { id: 'kumari', name: 'Kumari Ghar', x: -22, z: 18 },
  { id: 'asan', name: 'Asan Bazaar', x: 92, z: -112 },
  { id: 'dharahara', name: 'Dharahara', x: 140, z: 82 }
];

const BUS_ROUTE: [number, number][] = [
  [-4.5, 13.5],
  [26, 13.5],
  [26, -16],
  [-18, -16],
  [-18, 13.5]
];

/** Plain shared object polled in PlayerBike's useFrame for zero-rerender prompts */
export const cityServiceState = {
  activeJob: null as RideJob | null,
  busStopIdx: 0,
  nearPassengerIdx: -1
};

export function tryCityInteract(
  key: 'f' | 'g',
  px: number,
  pz: number,
  npr: number,
  onSpend: (cost: number, hpGain: number, label: string) => void,
  onEarn: (fare: number, xp: number, msg: string) => void,
  onTeleport: (x: number, z: number, label: string) => void,
  onSetTarget: (id: string) => void,
  onToast: (msg: string) => void
): boolean {
  // 1. Kirana & Souvenir Shop
  if (Math.hypot(px - KIRANA_SPOT.x, pz - KIRANA_SPOT.z) < 3.4) {
    if (key === 'f') {
      if (npr < 30) onToast('Not enough NPR for Water (NPR 30)');
      else onSpend(30, 20, 'Bought Cold Water (+20 HP)');
    } else {
      if (npr < 60) onToast('Not enough NPR for Wai-Wai (NPR 60)');
      else onSpend(60, 35, 'Bought Wai-Wai Snack (+35 HP)');
    }
    return true;
  }

  // 1b. Hospital & Pharmacy
  if (Math.hypot(px - HOSPITAL_SPOT.x, pz - HOSPITAL_SPOT.z) < 4.2) {
    if (key === 'f') {
      if (npr < 80) onToast('Hospital checkup costs NPR 80');
      else onSpend(80, 100, 'Doctor treated you — Full 100 HP!');
    } else {
      if (npr < 50) onToast('First-Aid Kit costs NPR 50');
      else onSpend(50, 50, 'Bought First-Aid Kit (+50 HP)');
    }
    return true;
  }

  // 2. Local Sajha Bus Stop
  if (key === 'f' && Math.hypot(px - BUS_STOP_SPOT.x, pz - BUS_STOP_SPOT.z) < 3.6) {
    if (npr < 25) {
      onToast('Local bus fare is NPR 25');
      return true;
    }
    cityServiceState.busStopIdx = (cityServiceState.busStopIdx + 1) % BUS_STOPS.length;
    const stop = BUS_STOPS[cityServiceState.busStopIdx];
    soundEngine.horn();
    onSpend(25, 0, `Rode Sajha Bus to ${stop.name} (-NPR 25)`);
    onTeleport(stop.x, stop.z, stop.name);
    return true;
  }

  // 3. Passenger drop-off
  if (key === 'f' && cityServiceState.activeJob) {
    const job = cityServiceState.activeJob;
    if (Math.hypot(px - job.toX, pz - job.toZ) < 6.5) {
      cityServiceState.activeJob = null;
      soundEngine.chime(880);
      onEarn(job.fare, 65, `Dropped off passenger at ${job.toName}! +NPR ${job.fare} · +65 XP`);
      return true;
    }
  }

  // 4. Passenger pick-up
  if (key === 'f' && !cityServiceState.activeJob) {
    for (const p of PASSENGER_SPOTS) {
      if (Math.hypot(px - p.x, pz - p.z) < 3.8) {
        const dest = LANDMARKS.find((l) => l.id === p.toId) || LANDMARKS[0];
        cityServiceState.activeJob = {
          fromName: p.name,
          toId: dest.id,
          toName: dest.name,
          toX: dest.x,
          toZ: dest.z,
          fare: p.fare
        };
        soundEngine.chime(720);
        onSetTarget(dest.id);
        onToast(`${p.name} boarded! Drop at ${dest.name} for NPR ${p.fare}`);
        return true;
      }
    }
  }
  return false;
}

export function getCityServicePrompt(px: number, pz: number): string {
  if (Math.hypot(px - KIRANA_SPOT.x, pz - KIRANA_SPOT.z) < 3.4) {
    return '[F] Buy Water (NPR 30) · [G] Buy Wai-Wai (NPR 60)';
  }
  if (Math.hypot(px - HOSPITAL_SPOT.x, pz - HOSPITAL_SPOT.z) < 4.2) {
    return '[F] Hospital Checkup (NPR 80 → Full HP) · [G] First-Aid Kit (NPR 50)';
  }
  if (Math.hypot(px - BUS_STOP_SPOT.x, pz - BUS_STOP_SPOT.z) < 3.6) {
    const nextStop = BUS_STOPS[(cityServiceState.busStopIdx + 1) % BUS_STOPS.length];
    return `[F] Ride Sajha Bus to ${nextStop.name} (NPR 25)`;
  }
  if (cityServiceState.activeJob) {
    const job = cityServiceState.activeJob;
    if (Math.hypot(px - job.toX, pz - job.toZ) < 6.5) {
      return `[F] Drop off ${job.fromName} (+NPR ${job.fare})`;
    }
  } else {
    for (const p of PASSENGER_SPOTS) {
      if (Math.hypot(px - p.x, pz - p.z) < 3.8) {
        const dest = LANDMARKS.find((l) => l.id === p.toId) || LANDMARKS[0];
        return `[F] Give ${p.name} a lift to ${dest.name} (NPR ${p.fare})`;
      }
    }
  }
  return '';
}

function signTex(text: string, sub: string, bg: string, fg: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = bg;
  x.fillRect(0, 0, 512, 128);
  x.fillStyle = fg;
  x.textAlign = 'center';
  x.font = 'bold 46px "Mukta", sans-serif';
  x.fillText(text, 256, 62);
  x.font = '600 28px "Mukta", sans-serif';
  x.fillStyle = '#ffe29c';
  x.fillText(sub, 256, 102);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Realistic Nepali Kirana & Souvenir shop with shopkeeper */
function KiranaShop() {
  const tex = useMemo(() => signTex('किराना पसल · SHOP', 'Water NPR 30 · Wai-Wai NPR 60', '#1f4d3a', '#f7f3e9'), []);
  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <group position={[KIRANA_SPOT.x, 0, KIRANA_SPOT.z]} rotation={[0, 0.4, 0]}>
      {/* Wooden counter */}
      <mesh position={[0, 0.52, 0.7]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 1.04, 0.8]} />
        <meshStandardMaterial color="#6b4423" roughness={0.86} />
      </mesh>
      {/* Back wall with colorful shelves */}
      <mesh position={[0, 1.35, -0.6]} castShadow receiveShadow>
        <boxGeometry args={[3.6, 2.7, 0.25]} />
        <meshStandardMaterial color="#d8c6a6" roughness={0.9} />
      </mesh>
      {/* Goods boxes on shelves */}
      {[-1.1, -0.5, 0.1, 0.7, 1.2].map((sx, i) => (
        <mesh key={i} position={[sx, 1.3 + (i % 2) * 0.42, -0.4]} castShadow>
          <boxGeometry args={[0.38, 0.28, 0.22]} />
          <meshStandardMaterial color={['#dc2626', '#2563eb', '#eab308', '#16a34a', '#ea580c'][i]} roughness={0.6} />
        </mesh>
      ))}
      {/* Corrugated awning */}
      <mesh position={[0, 2.75, 0.45]} rotation={[0.18, 0, 0]} castShadow>
        <boxGeometry args={[3.9, 0.1, 2.2]} />
        <meshStandardMaterial color="#1f4d3a" roughness={0.75} />
      </mesh>
      <mesh position={[0, 2.6, 1.56]}>
        <planeGeometry args={[3.2, 0.56]} />
        <meshStandardMaterial map={tex} roughness={0.5} />
      </mesh>
      {/* Shopkeeper */}
      <group position={[0, 0, -0.05]}>
        <LocalPerson variant={2} phase={1.4} />
      </group>
    </group>
  );
}

/** Green & cream Sajha Yatayat local city bus cruising a loop */
function SajhaBus() {
  const ref = useRef<THREE.Group>(null);
  const progress = useRef(0);
  const sign = useMemo(() => signTex('साझा यातायात', 'Local Route · NPR 25', '#155e3b', '#f8fafc'), []);
  useEffect(() => () => sign.dispose(), [sign]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (!ref.current) return;
    progress.current = (progress.current + dt * 0.065) % 1;
    const totalSegs = BUS_ROUTE.length;
    const scaled = progress.current * totalSegs;
    const i = Math.floor(scaled) % totalSegs;
    const j = (i + 1) % totalSegs;
    const t = scaled - Math.floor(scaled);
    const x = THREE.MathUtils.lerp(BUS_ROUTE[i][0], BUS_ROUTE[j][0], t);
    const z = THREE.MathUtils.lerp(BUS_ROUTE[i][1], BUS_ROUTE[j][1], t);
    const yaw = Math.atan2(BUS_ROUTE[j][0] - BUS_ROUTE[i][0], BUS_ROUTE[j][1] - BUS_ROUTE[i][1]);
    ref.current.position.set(x, 0, z);
    ref.current.rotation.y = yaw;
  });

  return (
    <group ref={ref}>
      {/* Main bus body */}
      <mesh position={[0, 1.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.35, 2.25, 6.4]} />
        <meshStandardMaterial color="#1f6f4a" roughness={0.42} metalness={0.18} />
      </mesh>
      {/* Cream roof stripe */}
      <mesh position={[0, 2.45, 0]} castShadow>
        <boxGeometry args={[2.38, 0.55, 6.42]} />
        <meshStandardMaterial color="#f1efe6" roughness={0.48} />
      </mesh>
      {/* Windshield & side windows */}
      <mesh position={[0, 1.9, 3.21]}>
        <boxGeometry args={[2.0, 0.95, 0.04]} />
        <meshStandardMaterial color="#18222a" roughness={0.15} metalness={0.75} />
      </mesh>
      {[-1.18, 1.18].map((sx) => (
        <mesh key={sx} position={[sx, 1.95, 0]}>
          <boxGeometry args={[0.04, 0.72, 5.4]} />
          <meshStandardMaterial color="#1b2630" roughness={0.18} metalness={0.6} />
        </mesh>
      ))}
      {/* Route banner on sides */}
      <mesh position={[1.19, 1.15, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[2.8, 0.52]} />
        <meshStandardMaterial map={sign} />
      </mesh>
      <mesh position={[-1.19, 1.15, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[2.8, 0.52]} />
        <meshStandardMaterial map={sign} />
      </mesh>
      {/* 4 Wheels */}
      {[[-1.18, 1.95], [1.18, 1.95], [-1.18, -1.95], [1.18, -1.95]].map(([wx, wz], i) => (
        <mesh key={i} position={[wx, 0.48, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.48, 0.48, 0.28, 16]} />
          <meshStandardMaterial color="#141416" roughness={0.92} />
        </mesh>
      ))}
    </group>
  );
}

/** Waiting bus stop shelter */
function BusStopShelter() {
  const tex = useMemo(() => signTex('बस स्टप · BUS STOP', 'Press [F] · Fare NPR 25', '#155e3b', '#ffffff'), []);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group position={[BUS_STOP_SPOT.x, 0, BUS_STOP_SPOT.z]}>
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[3.4, 0.08, 1.4]} />
        <meshStandardMaterial color="#6e706c" roughness={0.95} />
      </mesh>
      <mesh position={[-1.3, 1.25, -0.4]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 2.5, 8]} />
        <meshStandardMaterial color="#155e3b" metalness={0.5} />
      </mesh>
      <mesh position={[1.3, 1.25, -0.4]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 2.5, 8]} />
        <meshStandardMaterial color="#155e3b" metalness={0.5} />
      </mesh>
      <mesh position={[0, 2.5, -0.1]} castShadow>
        <boxGeometry args={[3.2, 0.12, 1.2]} />
        <meshStandardMaterial color="#d8d5ca" roughness={0.6} />
      </mesh>
      <mesh position={[0, 2.25, 0.52]}>
        <planeGeometry args={[2.2, 0.48]} />
        <meshStandardMaterial map={tex} />
      </mesh>
      {/* Subtle ground ring */}
      <mesh position={[0, 0.05, 1.3]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.7, 0.92, 24]} />
        <meshBasicMaterial color="#34d399" transparent opacity={0.65} />
      </mesh>
    </group>
  );
}

/** Waiting passengers with animated beacon rings for ride-sharing fares */
function WaitingPassengers() {
  const [hasJob, setHasJob] = useState(false);
  useFrame(() => {
    const active = !!cityServiceState.activeJob;
    if (active !== hasJob) setHasJob(active);
    // Keep ride.shake reference warm without unused warnings
    void playerMotion.x;
    void ride.shake;
  });

  if (hasJob) return null;
  return (
    <group>
      {PASSENGER_SPOTS.map((p) => (
        <group key={p.id} position={[p.x, 0, p.z]}>
          <LocalPerson variant={p.variant} phase={p.x * 0.1} />
          <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.62, 0.86, 24]} />
            <meshBasicMaterial color="#f59e0b" transparent opacity={0.78} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** City Hospital & Pharmacy Clinic with Doctor & Ambulance Bay */
function HospitalClinic() {
  const tex = useMemo(() => signTex('अस्पताल · HOSPITAL', '24h Emergency · First-Aid NPR 50', '#991b1b', '#ffffff'), []);
  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <group position={[HOSPITAL_SPOT.x, 0, HOSPITAL_SPOT.z]} rotation={[0, -0.35, 0]}>
      {/* Main white clinic building */}
      <mesh position={[0, 2.2, -1.6]} castShadow receiveShadow>
        <boxGeometry args={[6.4, 4.4, 4.2]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.62} />
      </mesh>
      {/* Red emergency canopy & stripe */}
      <mesh position={[0, 2.9, 1.1]} castShadow>
        <boxGeometry args={[4.4, 0.16, 1.8]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.45} />
      </mesh>
      <mesh position={[0, 3.6, 0.52]}>
        <planeGeometry args={[4.4, 0.72]} />
        <meshStandardMaterial map={tex} />
      </mesh>
      {/* Red cross emblem on roof */}
      <mesh position={[0, 4.95, 0.4]}>
        <boxGeometry args={[0.9, 0.28, 0.18]} />
        <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.45} />
      </mesh>
      <mesh position={[0, 4.95, 0.4]}>
        <boxGeometry args={[0.28, 0.9, 0.18]} />
        <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.45} />
      </mesh>
      {/* Doctor greeting outside */}
      <group position={[0, 0, 1.25]}>
        <LocalPerson variant={1} phase={0.7} />
      </group>
      <mesh position={[0, 0.05, 1.9]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.7, 0.95, 24]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

export function CityServices() {
  return (
    <group name="city-services">
      <KiranaShop />
      <HospitalClinic />
      <BusStopShelter />
      <SajhaBus />
      <WaitingPassengers />
    </group>
  );
}
