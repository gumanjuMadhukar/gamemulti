import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { StaticBatch } from './StaticBatch';

/** Local coordinates east of Basantapur along Ganga Path -> New Road */
export const NEW_ROAD_GATE_SPOT = { x: 118, z: 32 };
export const JUDDHA_SALIK_SPOT = { x: 82, z: 22 };

function signCanvas(title: string, subtitle: string, bg: string, fg: string, border?: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = bg;
  x.fillRect(0, 0, 512, 128);
  if (border) {
    x.strokeStyle = border;
    x.lineWidth = 8;
    x.strokeRect(4, 4, 504, 120);
  }
  x.fillStyle = fg;
  x.textAlign = 'center';
  x.font = 'bold 46px "Mukta", sans-serif';
  x.fillText(title, 256, 62);
  x.font = '600 28px "Mukta", sans-serif';
  x.fillStyle = '#e6f5ec';
  x.fillText(subtitle, 256, 102);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Iconic white-and-green Rana-era neoclassical New Road Gate (Juddha Sadak Gate) */
function ArchGate({ x, z, rotY = -Math.PI / 2 }: { x: number; z: number; rotY?: number }) {
  const plaque = useMemo(
    () => signCanvas('नयाँ सडक गेट', 'NEW ROAD · EST. 1934', '#f4f2ec', '#144732', '#144732'),
    []
  );
  useEffect(() => () => plaque.dispose(), [plaque]);

  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <StaticBatch>
        {/* Main white neoclassical piers flanking the central carriageway */}
        {[-4.6, 4.6].map((px) => (
          <group key={px} position={[px, 0, 0]}>
            <mesh position={[0, 3.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[2.1, 6.2, 2.2]} />
              <meshStandardMaterial color="#f2efe8" roughness={0.68} />
            </mesh>
            {/* Granite base plinth */}
            <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
              <boxGeometry args={[2.35, 0.9, 2.45]} />
              <meshStandardMaterial color="#5c5a56" roughness={0.9} />
            </mesh>
            {/* Classic Rana-era green pilaster accent strips */}
            {[-0.85, 0.85].map((ox) => (
              <mesh key={ox} position={[ox, 3.1, 1.12]}>
                <boxGeometry args={[0.18, 5.2, 0.08]} />
                <meshStandardMaterial color="#1f5c3e" roughness={0.55} />
              </mesh>
            ))}
            {/* Side wing pedestrian arch pillar */}
            <mesh position={[Math.sign(px) * 2.55, 2.3, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.1, 4.6, 1.65]} />
              <meshStandardMaterial color="#f2efe8" roughness={0.68} />
            </mesh>
            {/* Side pedestrian arch lintel */}
            <mesh position={[Math.sign(px) * 1.6, 4.15, 0]} castShadow>
              <boxGeometry args={[2.4, 0.9, 1.7]} />
              <meshStandardMaterial color="#eae6dc" roughness={0.68} />
            </mesh>
          </group>
        ))}

        {/* Overhead entablature & stepped cornice spanning the main arch */}
        <mesh position={[0, 6.35, 0]} castShadow receiveShadow>
          <boxGeometry args={[11.8, 1.3, 2.4]} />
          <meshStandardMaterial color="#f2efe8" roughness={0.64} />
        </mesh>
        {/* Semicircular central arch vault */}
        <mesh position={[0, 5.15, 0]} rotation={[0, 0, 0]} castShadow>
          <torusGeometry args={[3.55, 0.45, 10, 28, Math.PI]} />
          <meshStandardMaterial color="#ece8de" roughness={0.62} />
        </mesh>
        {/* Forest-green heritage trim band */}
        <mesh position={[0, 6.98, 0]}>
          <boxGeometry args={[12.3, 0.24, 2.65]} />
          <meshStandardMaterial color="#1f5c3e" roughness={0.5} />
        </mesh>
        {/* Central stepped neoclassical pediment */}
        <mesh position={[0, 7.65, 0]} castShadow>
          <boxGeometry args={[6.4, 1.1, 2.1]} />
          <meshStandardMaterial color="#f5f3ee" roughness={0.62} />
        </mesh>
        <mesh position={[0, 8.32, 0]} castShadow>
          <boxGeometry args={[7.0, 0.26, 2.35]} />
          <meshStandardMaterial color="#1f5c3e" roughness={0.5} />
        </mesh>
      </StaticBatch>

      {/* Front & back signage plaques */}
      {[1.18, -1.18].map((sz, i) => (
        <mesh key={sz} position={[0, 6.35, sz]} rotation={[0, i === 1 ? Math.PI : 0, 0]}>
          <planeGeometry args={[5.2, 1.05]} />
          <meshStandardMaterial map={plaque} roughness={0.48} />
        </mesh>
      ))}
    </group>
  );
}

/** Juddha Salik roundabout monument + Bhaktapur Sallaghari directional sign */
function JuddhaSalik({ x, z }: { x: number; z: number }) {
  const dirSign = useMemo(
    () => signCanvas('← बसन्तपुर   नयाँ सडक →', 'भक्तपुर · सल्लाघारी 12 km →', '#14532d', '#ffffff', '#f8fafc'),
    []
  );
  useEffect(() => () => dirSign.dispose(), [dirSign]);

  return (
    <group position={[x, 0, z]}>
      <StaticBatch>
        {/* Circular roundabout kerb island */}
        <mesh position={[0, 0.14, 0]} receiveShadow>
          <cylinderGeometry args={[3.4, 3.6, 0.28, 28]} />
          <meshStandardMaterial color="#6e6b65" roughness={0.92} />
        </mesh>
        {/* Trimmed green hedge ring */}
        <mesh position={[0, 0.42, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[2.9, 3.0, 0.34, 24]} />
          <meshStandardMaterial color="#365c3b" roughness={0.95} />
        </mesh>
        {/* Stepped stone plinth */}
        <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.2, 0.85, 2.2]} />
          <meshStandardMaterial color="#d8d4ca" roughness={0.78} />
        </mesh>
        <mesh position={[0, 2.15, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.45, 1.65, 1.45]} />
          <meshStandardMaterial color="#ebe7dd" roughness={0.72} />
        </mesh>
        {/* Bronze statue silhouette of PM Juddha Shumsher */}
        <mesh position={[0, 3.7, 0]} castShadow>
          <cylinderGeometry args={[0.28, 0.34, 1.35, 12]} />
          <meshStandardMaterial color="#5c4a2e" metalness={0.78} roughness={0.34} />
        </mesh>
        <mesh position={[0, 4.55, 0]} castShadow>
          <sphereGeometry args={[0.22, 12, 10]} />
          <meshStandardMaterial color="#5c4a2e" metalness={0.78} roughness={0.34} />
        </mesh>
        {/* Steel pole for corridor direction signboard */}
        <mesh position={[5.2, 1.9, -2.5]} castShadow>
          <cylinderGeometry args={[0.06, 0.08, 3.8, 8]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.45} />
        </mesh>
      </StaticBatch>

      {/* Overhead direction sign toward New Road Gate & Bhaktapur Sallaghari */}
      <mesh position={[5.2, 3.3, -2.42]}>
        <planeGeometry args={[3.4, 0.85]} />
        <meshStandardMaterial map={dirSign} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

export function NewRoadGate() {
  return (
    <group name="newroad-gate-corridor">
      <JuddhaSalik x={JUDDHA_SALIK_SPOT.x} z={JUDDHA_SALIK_SPOT.z} />
      <ArchGate x={NEW_ROAD_GATE_SPOT.x} z={NEW_ROAD_GATE_SPOT.z} rotY={Math.PI * 0.48} />
    </group>
  );
}
