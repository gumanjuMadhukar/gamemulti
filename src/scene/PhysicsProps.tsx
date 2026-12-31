import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import {
  onActionImpulse,
  PHYSICS_MATERIALS,
  PhysicsKind,
  playerMotion
} from '../utils/physicsEvents';
import { ride } from '../utils/rideState';

interface PropSpec {
  id: string;
  kind: PhysicsKind;
  x: number;
  z: number;
  color: string;
}

/** Interactive dynamic props placed around the Basantapur courtyard & roadside */
const COURT_PROPS: PropSpec[] = [
  // Right near the starting road so players can immediately test kicks, punches & bumps
  { id: 'cone-1', kind: 'cone', x: 2.2, z: 4.5, color: '#ea580c' },
  { id: 'cone-2', kind: 'cone', x: 3.1, z: 3.2, color: '#ea580c' },
  { id: 'cone-3', kind: 'cone', x: -2.4, z: 3.8, color: '#f97316' },
  { id: 'bin-1', kind: 'dustbin', x: -3.2, z: 5.8, color: '#1f6f4a' },
  { id: 'bin-2', kind: 'dustbin', x: 4.2, z: 6.2, color: '#2b4f7a' },
  { id: 'crate-1', kind: 'crate', x: -4.8, z: 2.5, color: '#9c6f44' },
  { id: 'crate-2', kind: 'crate', x: 5.6, z: 1.8, color: '#8a5e36' },
  { id: 'pot-1', kind: 'pot', x: -1.8, z: 0.4, color: '#a84a2d' },
  { id: 'pot-2', kind: 'pot', x: 2.8, z: -0.6, color: '#9c4026' },
  { id: 'barrel-1', kind: 'barrel', x: 6.2, z: 4.4, color: '#334155' },
  { id: 'barrel-2', kind: 'barrel', x: -6.2, z: 4.6, color: '#7f1d1d' },
  // Near the tea stall & courtyard path
  { id: 'bin-3', kind: 'dustbin', x: 8.6, z: -2.2, color: '#1f6f4a' },
  { id: 'crate-3', kind: 'crate', x: 7.4, z: -3.8, color: '#8c6239' },
  { id: 'pot-3', kind: 'pot', x: -6.8, z: -2.5, color: '#b04e32' },
  { id: 'cone-4', kind: 'cone', x: 0.8, z: -4.2, color: '#ea580c' },
  { id: 'cone-5', kind: 'cone', x: -1.1, z: -4.8, color: '#f97316' },
  // Moveable objects inside the Newari Home living room
  { id: 'home-pot-1', kind: 'pot', x: 9.2, z: -4.2, color: '#b45309' },
  { id: 'home-pot-2', kind: 'pot', x: 13.4, z: -7.2, color: '#9a3412' },
  { id: 'home-crate-1', kind: 'crate', x: 11.4, z: -6.8, color: '#7c4d25' },
  { id: 'home-bin-1', kind: 'dustbin', x: 13.8, z: -3.2, color: '#1f6f4a' }
];

function PropVisual({ kind, color }: { kind: PhysicsKind; color: string }) {
  if (kind === 'cone') {
    return (
      <group>
        <mesh position={[0, -0.3, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.42, 0.06, 0.42]} />
          <meshStandardMaterial color="#1f2428" roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.02, 0]} castShadow>
          <coneGeometry args={[0.19, 0.62, 16]} />
          <meshStandardMaterial color={color} roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.05, 0]}>
          <cylinderGeometry args={[0.105, 0.135, 0.12, 16]} />
          <meshStandardMaterial color="#f5f5f5" roughness={0.35} />
        </mesh>
      </group>
    );
  }
  if (kind === 'dustbin') {
    return (
      <group>
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.21, 0.84, 16]} />
          <meshStandardMaterial color={color} roughness={0.52} metalness={0.18} />
        </mesh>
        <mesh position={[0, 0.44, 0]} castShadow>
          <cylinderGeometry args={[0.27, 0.27, 0.08, 16]} />
          <meshStandardMaterial color="#1e2226" roughness={0.65} />
        </mesh>
      </group>
    );
  }
  if (kind === 'pot') {
    return (
      <group>
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[0.22, 0.17, 0.56, 16]} />
          <meshStandardMaterial color={color} roughness={0.86} />
        </mesh>
        <mesh position={[0, 0.28, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.22, 0.032, 10, 18]} />
          <meshStandardMaterial color={color} roughness={0.82} />
        </mesh>
      </group>
    );
  }
  if (kind === 'crate') {
    return (
      <group>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.78, 0.72, 0.78]} />
          <meshStandardMaterial color={color} roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.24, 0]} castShadow>
          <boxGeometry args={[0.81, 0.08, 0.81]} />
          <meshStandardMaterial color="#5f3f24" roughness={0.92} />
        </mesh>
        <mesh position={[0, -0.24, 0]} castShadow>
          <boxGeometry args={[0.81, 0.08, 0.81]} />
          <meshStandardMaterial color="#5f3f24" roughness={0.92} />
        </mesh>
      </group>
    );
  }
  // barrel
  return (
    <group>
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[0.32, 0.32, 0.98, 20]} />
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.44} />
      </mesh>
      {[-0.28, 0.28].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.325, 0.022, 8, 22]} />
          <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

interface HitRing {
  id: number;
  x: number;
  y: number;
  z: number;
  born: number;
  color: string;
}

const hitRings: HitRing[] = [];
let hitSeq = 0;

function ImpactRings() {
  const [, setTick] = useState(0);
  const refs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(() => {
    const now = performance.now() / 1000;
    let changed = false;
    while (hitRings.length && now - hitRings[0].born > 0.42) {
      hitRings.shift();
      changed = true;
    }
    if (changed) setTick((v) => v + 1);
    hitRings.forEach((r, i) => {
      const m = refs.current[i];
      if (!m) return;
      const t = Math.min(1, (now - r.born) / 0.42);
      m.position.set(r.x, r.y, r.z);
      m.scale.setScalar(0.35 + t * 2.1);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.78;
    });
  });

  return (
    <group>
      {hitRings.map((r, i) => (
        <mesh key={r.id} ref={(el) => { refs.current[i] = el; }} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.35, 0.56, 20]} />
          <meshBasicMaterial color={r.color} transparent opacity={0.78} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function DynamicProp({ spec }: { spec: PropSpec }) {
  const bodyRef = useRef<RapierRigidBody>(null);
  const lastBump = useRef(0);
  const mat = PHYSICS_MATERIALS[spec.kind];

  // React to rider Kick / Punch impulses with realistic mass-based physics
  useEffect(() => {
    return onActionImpulse((ev) => {
      const body = bodyRef.current;
      if (!body) return;
      const t = body.translation();
      const dx = t.x - ev.x;
      const dz = t.z - ev.z;
      const dist = Math.hypot(dx, dz);
      if (dist > ev.range || dist < 0.001) return;

      // Favor objects in front of the rider's facing direction
      const nx = dx / dist;
      const nz = dz / dist;
      const align = nx * ev.dirX + nz * ev.dirZ;
      if (align < -0.25) return;

      // Direction blends rider attack direction with radial push away from foot/fist
      const fx = nx * 0.45 + ev.dirX * 0.55;
      const fz = nz * 0.45 + ev.dirZ * 0.55;
      const fLen = Math.hypot(fx, fz) || 1;
      const falloff = 1 - (dist / ev.range) * 0.35;
      const imp = ev.strength * falloff;
      const lift = ev.kind === 'kick' ? 0.42 : 0.18;

      body.wakeUp();
      body.applyImpulseAtPoint(
        { x: (fx / fLen) * imp, y: imp * lift, z: (fz / fLen) * imp },
        { x: t.x, y: t.y + mat.halfHeight * 0.55, z: t.z },
        true
      );
      body.applyTorqueImpulse(
        {
          x: (fz / fLen) * imp * 0.18,
          y: (Math.random() - 0.5) * imp * 0.08,
          z: -(fx / fLen) * imp * 0.18
        },
        true
      );

      // Material-pitched impact audio (lighter objects sound higher) + shockwave & camera punch
      soundEngine.chime(mat.hitPitch);
      ride.shake = Math.min(1, ride.shake + (ev.kind === 'kick' ? 0.42 : 0.24));
      hitRings.push({
        id: ++hitSeq,
        x: t.x,
        y: Math.max(0.08, t.y),
        z: t.z,
        born: performance.now() / 1000,
        color: ev.kind === 'kick' ? '#fb923c' : '#fde047'
      });
    });
  }, [mat]);

  // Realistic momentum transfer when riding or walking into a prop
  useFrame((state) => {
    const body = bodyRef.current;
    if (!body) return;
    const now = state.clock.elapsedTime;
    if (now - lastBump.current < 0.18) return;

    const t = body.translation();
    const dx = t.x - playerMotion.x;
    const dz = t.z - playerMotion.z;
    const hitDist = mat.radius + (playerMotion.mounted ? 0.72 : 0.42);
    const dist = Math.hypot(dx, dz);
    if (dist > hitDist || dist < 0.001) return;

    const speed = Math.abs(playerMotion.speed);
    if (speed < 0.4) return;

    lastBump.current = now;
    const nx = dx / dist;
    const nz = dz / dist;
    // Bike has far more momentum than a walking rider
    const riderMass = playerMotion.mounted ? 185 : 68;
    const effectiveImpulse = Math.min(48, (riderMass * speed) * 0.065);

    body.wakeUp();
    body.applyImpulseAtPoint(
      { x: nx * effectiveImpulse, y: effectiveImpulse * 0.28, z: nz * effectiveImpulse },
      { x: t.x, y: t.y + mat.halfHeight * 0.4, z: t.z },
      true
    );
    body.applyTorqueImpulse(
      { x: nz * effectiveImpulse * 0.14, y: 0, z: -nx * effectiveImpulse * 0.14 },
      true
    );
    if (speed > 2.0) soundEngine.chime(mat.hitPitch * 0.9);
  });

  return (
    <RigidBody
      ref={bodyRef}
      type="dynamic"
      position={[spec.x, mat.halfHeight + 0.04, spec.z]}
      colliders={false}
      mass={mat.mass}
      restitution={mat.restitution}
      friction={mat.friction}
      linearDamping={mat.linearDamping}
      angularDamping={mat.angularDamping}
    >
      {spec.kind === 'crate' ? (
        <CuboidCollider args={[0.39, 0.36, 0.39]} />
      ) : (
        <CylinderCollider args={[mat.halfHeight, mat.radius]} />
      )}
      <PropVisual kind={spec.kind} color={spec.color} />
    </RigidBody>
  );
}

export function PhysicsProps() {
  return (
    <group name="physics-props">
      {COURT_PROPS.map((spec) => (
        <DynamicProp key={spec.id} spec={spec} />
      ))}
      <ImpactRings />
    </group>
  );
}
