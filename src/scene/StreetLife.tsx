import { memo, Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { RealHorseGLB, StreetCow, StreetDog } from '../models/Animals';
import { LocalPerson, NepaliRider } from '../models/Characters';
import { BulletMotorcycle, Hatchback, NepaliTempo } from '../models/Vehicles';
import { BuildingFootprint, RoadSeg } from '../types';
import { hitsBuilding, hitsMonument } from '../utils/collision';
import { Agent, agents, blinkOn, playerAgent, ride } from '../utils/rideState';
import { buildGraph, StreetEdge } from '../utils/streets';

const seconds = () => performance.now() / 1000;

/** Which way a walker should jump to clear anything bearing down on them, or 0 */
function dodge(x: number, z: number) {
  const hornFresh = seconds() - ride.hornAt < 1.2;
  for (const a of agents) {
    if (a.kind === 'person' || a.v < 1.5) continue;
    const dx = x - a.x;
    const dz = z - a.z;
    const ahead = dx * a.fx + dz * a.fz;
    const side = dx * a.fz - dz * a.fx;
    const warned = a === playerAgent && hornFresh;
    if (ahead > -0.5 && ahead < (warned ? 16 : a.v * 1.1 + 1.5) && Math.abs(side) < a.halfWidth + (warned ? 1.5 : 0.8)) {
      const s = side >= 0 ? 1 : -1;
      return { x: a.fz * s, z: -a.fx * s };
    }
  }
  return null;
}

function Pedestrian({ x, z, yaw, speed, variant, buildings }: {
  x: number; z: number; yaw: number; speed: number; variant: number; buildings: BuildingFootprint[];
}) {
  const grp = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const s = useRef({ x, z, yaw, down: 0, vx: 0, vz: 0, tip: 0 }).current;
  const agent = useMemo<Agent>(() => ({
    kind: 'person', x, z, fx: 0, fz: 1, v: speed, halfLen: 0.3, halfWidth: 0.3,
    onHit: (nx, nz, impact) => {
      if (impact < 1.5) return;
      s.down = 4.5;
      s.vx = nx * impact * 0.7;
      s.vz = nz * impact * 0.7;
      s.yaw = Math.atan2(-nx, -nz);
    }
  }), []);
  useEffect(() => { agents.add(agent); return () => { agents.delete(agent); }; }, [agent]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const blocked = (px: number, pz: number) =>
      Math.hypot(px, pz) > 95 ||
      (px > 5 && px < 19 && pz > -12 && pz < 1) ||
      hitsMonument(px, pz) ||
      hitsBuilding(px, pz, buildings, 0.6);
    let v = 0;
    if (s.down > 0) {
      s.down -= dt;
      const drag = Math.exp(-3.2 * dt);
      s.vx *= drag;
      s.vz *= drag;
      if (!blocked(s.x + s.vx * dt, s.z + s.vz * dt)) { s.x += s.vx * dt; s.z += s.vz * dt; }
    } else {
      const jump = dodge(s.x, s.z);
      if (jump && !blocked(s.x + jump.x * 0.5, s.z + jump.z * 0.5)) {
        v = 3.4;
        s.x += jump.x * v * dt;
        s.z += jump.z * v * dt;
        const want = Math.atan2(jump.x, jump.z);
        s.yaw += Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw)) * Math.min(1, 9 * dt);
      } else if (blocked(s.x + Math.sin(s.yaw) * 1.6, s.z + Math.cos(s.yaw) * 1.6)) s.yaw += 2.2 * dt;
      else {
        v = speed;
        s.x += Math.sin(s.yaw) * speed * dt;
        s.z += Math.cos(s.yaw) * speed * dt;
      }
    }
    s.tip = THREE.MathUtils.damp(s.tip, s.down > 1.2 ? 1 : 0, s.down > 1.2 ? 9 : 2.6, dt);
    agent.x = s.x;
    agent.z = s.z;
    agent.fx = Math.sin(s.yaw);
    agent.fz = Math.cos(s.yaw);
    agent.v = v;
    grp.current?.position.set(s.x, s.tip * 0.13, s.z);
    if (grp.current) grp.current.rotation.y = s.yaw;
    if (body.current) body.current.rotation.x = -s.tip * 1.5;
  });

  return <group ref={grp} position={[x, 0, z]}><group ref={body}><LocalPerson walking variant={variant} phase={variant * 0.31} /></group></group>;
}

type Kind = 'taxi' | 'moto' | 'tempo' | 'car';
const KINDS: Kind[] = ['taxi', 'moto', 'tempo', 'car'];
const SPEC: Record<Kind, { v: number; halfLen: number; halfWidth: number; tow: number; lampX: number; lampY: number; back: number; front: number; horn: number }> = {
  taxi: { v: 8, halfLen: 1.72, halfWidth: 0.78, tow: 3, lampX: 0.6, lampY: 0.74, back: -1.715, front: 1.62, horn: 1.05 },
  car: { v: 8.5, halfLen: 1.72, halfWidth: 0.78, tow: 3, lampX: 0.6, lampY: 0.74, back: -1.715, front: 1.62, horn: 0.92 },
  tempo: { v: 6, halfLen: 1.5, halfWidth: 0.7, tow: 2.8, lampX: 0.5, lampY: 0.75, back: -1.53, front: 1.36, horn: 1.3 },
  moto: { v: 9.5, halfLen: 1.05, halfWidth: 0.38, tow: 1.9, lampX: 0.03, lampY: 0.71, back: -1.02, front: 0.62, horn: 1.18 }
};
const CAR_TINTS = ['#6d1f1c', '#23405f', '#b9bcbd', '#e4e2dc', '#2f4a40', '#33383e'];
const JACKETS = ['#2f3f56', '#5a2320', '#3a4a38', '#4a4038'];

interface Car {
  kind: Kind;
  edge: StreetEdge;
  next: StreetEdge;
  /** How far the point being followed is along its edge */
  s: number;
  gx: number;
  gz: number;
  x: number;
  z: number;
  braking: boolean;
  wait: number;
  pushy: number;
  honk: number;
  lean: number;
  signal: -1 | 0 | 1;
  agent: Agent;
}

const keepLeft = (e: StreetEdge) => Math.max(1.05, Math.min(1.75, e.width / 4));

function pickNext(e: StreetEdge): StreetEdge {
  const ways = e.to.out.filter((o) => o.to !== e.from);
  if (!ways.length) return e.to.out[0] ?? e;
  // Mostly carry straight on, as real traffic does, but favour streets that lead past the rider
  const away = Math.hypot(e.to.x - ride.x, e.to.z - ride.z) || 1;
  const pull = away > 25 ? 3 : 0;
  const weights = ways.map((o) => 0.35 + Math.max(0, o.dx * e.dx + o.dz * e.dz) * 1.5
    + pull * Math.max(0, (o.dx * (ride.x - e.to.x) + o.dz * (ride.z - e.to.z)) / away));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  return ways.find((_, i) => (r -= weights[i]) <= 0) ?? ways[0];
}

function place(c: Car, edges: StreetEdge[], minDist: number) {
  // Never pop up in front of the rider: behind them, or far enough off to go unnoticed
  const unseen = (e: StreetEdge) => {
    const dx = e.from.x - ride.x;
    const dz = e.from.z - ride.z;
    const d = Math.hypot(dx, dz);
    return d > minDist && (minDist < 20 || d > 75 || -dx * Math.sin(ride.yaw) - dz * Math.cos(ride.yaw) < -5);
  };
  const free = (e: StreetEdge) => unseen(e)
    && [...agents].every((a) => a === c.agent || Math.hypot(a.x - e.from.x, a.z - e.from.z) > 7);
  // Prefer streets the player can see over ones at the far edge of the map
  const gap = (e: StreetEdge) => Math.hypot(e.from.x - ride.x, e.from.z - ride.z);
  const home = edges.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  const near = edges.filter((e) => gap(e) < 80 && free(e));
  const linked = near.filter((e) => e.part === home.part);
  const pool = linked.length ? linked : near.length ? near : edges.filter(free);
  const e = pool[Math.floor(Math.random() * pool.length)] ?? edges[Math.floor(Math.random() * edges.length)];
  c.edge = e;
  c.next = pickNext(e);
  c.s = 0;
  const off = keepLeft(e);
  c.gx = e.from.x + e.dz * off;
  c.gz = e.from.z - e.dx * off;
  c.x = c.gx - e.dx * SPEC[c.kind].tow;
  c.z = c.gz - e.dz * SPEC[c.kind].tow;
  Object.assign(c.agent, { x: c.x, z: c.z, fx: e.dx, fz: e.dz, v: 0 });
  c.wait = c.pushy = 0;
}

const dummy = new THREE.Object3D();
const flat = new THREE.Object3D();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

const Rider = memo(function Rider({ color, speed }: { color: string; speed: React.MutableRefObject<number> }) {
  const mounted = useRef(true);
  const wave = useRef(0);
  return <NepaliRider color={color} speedRef={speed} mountedRef={mounted} waveRef={wave} />;
});

/** Vehicles that follow the real street map: they keep left, queue, give way and use their lights */
function Traffic({ roads, count, night }: { roads: RoadSeg[]; count: number; night: number }) {
  const edges = useMemo(() => buildGraph(roads), [roads]);
  const groups = useRef<(THREE.Group | null)[]>([]);
  const wheels = useRef<Record<number, (THREE.Group | null)[]>>({});
  const lamps = useRef<THREE.InstancedMesh>(null);
  const beams = useRef<THREE.InstancedMesh>(null);
  const riding = useRef(1);

  const cars = useMemo(() => {
    if (edges.length < 4) return [];
    return Array.from({ length: count }, (_, i): Car => ({
      kind: KINDS[i % 4], edge: edges[0], next: edges[0], s: 0, gx: 0, gz: 0, x: 1e4, z: 1e4,
      braking: false, wait: 0, pushy: 0, honk: 0, lean: 0, signal: 0,
      agent: { kind: 'vehicle', x: 1e4 + i * 20, z: 1e4, fx: 0, fz: 1, v: 0, halfLen: SPEC[KINDS[i % 4]].halfLen, halfWidth: SPEC[KINDS[i % 4]].halfWidth }
    }));
  }, [edges, count]);

  useEffect(() => {
    for (const c of cars) {
      place(c, edges, 18);
      agents.add(c.agent);
      c.agent.onHit = () => { c.agent.v = 0; c.wait = 0; c.pushy = 0; };
    }
    return () => cars.forEach((c) => agents.delete(c.agent));
  }, [cars, edges]);

  const beamTexture = useMemo(() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const x = cv.getContext('2d')!;
    const g = x.createRadialGradient(32, 58, 2, 32, 40, 40);
    g.addColorStop(0, 'rgba(255,232,186,.9)');
    g.addColorStop(0.5, 'rgba(255,222,170,.25)');
    g.addColorStop(1, 'rgba(255,220,170,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  }, []);
  const colours = useMemo(() => ({ red: new THREE.Color(1.7, 0.03, 0.015), amber: new THREE.Color(1.9, 0.5, 0.015) }), []);

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = seconds();
    cars.forEach((c, i) => {
      const spec = SPEC[c.kind];
      const a = c.agent;

      // Slow for the corner that is coming up
      const turn = 1 - (c.edge.dx * c.next.dx + c.edge.dz * c.next.dz);
      const left = c.edge.len - c.s;
      let want = spec.v;
      if (turn > 0.12 && left < 14) want = Math.min(want, Math.max(2.2, spec.v * (1 - turn * 0.75)) + left * 0.4);
      const cross = c.edge.dx * c.next.dz - c.edge.dz * c.next.dx;
      c.signal = left < 16 && Math.abs(cross) > 0.55 ? (cross > 0 ? 1 : -1) : 0;

      // Queue behind, or stop for, whatever is in the way
      let blocker: Agent | null = null;
      for (const o of agents) {
        if (o === a || (c.pushy > 0 && o.kind === 'vehicle')) continue;
        const dx = o.x - a.x;
        const dz = o.z - a.z;
        const ahead = dx * a.fx + dz * a.fz;
        if (ahead < 0 || ahead > 26) continue;
        const along = Math.abs(o.fx * a.fx + o.fz * a.fz);
        const reach = o.halfLen * along + o.halfWidth * (1 - along);
        const breadth = o.halfWidth * along + o.halfLen * (1 - along);
        if (Math.abs(dx * a.fz - dz * a.fx) > a.halfWidth + breadth + 0.35) continue;
        const gap = ahead - a.halfLen - reach - 1.4;
        const closing = Math.max(0, (o.fx * a.fx + o.fz * a.fz) * o.v);
        const safe = gap <= 0 ? 0 : Math.sqrt(2 * 3.2 * gap + closing * closing);
        if (safe < want) { want = safe; blocker = o; }
      }
      c.braking = want < a.v - 0.4 || a.v < 0.2;
      a.v = want > a.v ? Math.min(want, a.v + 2.1 * dt) : Math.max(want, a.v - 7.5 * dt);

      c.pushy = Math.max(0, c.pushy - dt);
      c.wait = blocker && a.v < 0.4 ? c.wait + dt : 0;
      const toPlayer = Math.hypot(a.x - ride.x, a.z - ride.z);
      if (c.wait > 1.8 && now > c.honk && blocker !== null && toPlayer < 45) {
        c.honk = now + 3.5 + Math.random() * 5;
        const e = camera.matrixWorld.elements;
        soundEngine.horn(Math.max(0.05, 1 - toPlayer / 45) * 0.8, ((a.x - ride.x) * e[0] + (a.z - ride.z) * e[2]) / (toPlayer + 2), spec.horn);
      }
      // Two vehicles waiting for each other: one squeezes through, or leaves if nobody is watching
      if (c.wait > 5 + (i % 3) && blocker?.kind === 'vehicle') {
        if (toPlayer > 60) place(c, edges, 35);
        else c.pushy = 2.5;
        c.wait = 0;
      }

      // The front of the vehicle is towed along the lane, so corners come out as smooth curves
      c.s += a.v * dt;
      while (c.s >= c.edge.len) {
        c.s -= c.edge.len;
        const deadEnd = c.edge.to.out.length < 2;
        c.edge = c.next;
        c.next = pickNext(c.edge);
        if (deadEnd && toPlayer > 60) { place(c, edges, 35); break; }
      }
      // Keep the traffic where the rider is, not on the far side of town
      if (toPlayer > 95 || (toPlayer > 65 && c.wait > 4)) place(c, edges, 35);
      const off = keepLeft(c.edge);
      const tx = c.edge.from.x + c.edge.dx * c.s + c.edge.dz * off;
      const tz = c.edge.from.z + c.edge.dz * c.s - c.edge.dx * off;
      const follow = 1 - Math.exp(-Math.max(1.2, a.v * 0.9) * dt * (a.v > 0.05 ? 1 : 0));
      c.gx += (tx - c.gx) * follow;
      c.gz += (tz - c.gz) * follow;
      let hx = c.gx - c.x;
      let hz = c.gz - c.z;
      const d = Math.hypot(hx, hz) || 1;
      hx /= d;
      hz /= d;
      const swing = Math.atan2(a.fz * hx - a.fx * hz, a.fx * hx + a.fz * hz);
      c.x = c.gx - hx * spec.tow;
      c.z = c.gz - hz * spec.tow;
      Object.assign(a, { x: c.x, z: c.z, fx: hx, fz: hz });

      const g = groups.current[i];
      const yaw = Math.atan2(hx, hz);
      if (g) {
        g.position.set(c.x, 0, c.z);
        g.rotation.y = yaw;
        g.visible = toPlayer < 190;
        if (c.kind === 'moto') {
          c.lean = THREE.MathUtils.damp(c.lean, THREE.MathUtils.clamp((-swing / Math.max(dt, 0.004)) * a.v * 0.09, -0.45, 0.45), 6, dt);
          g.rotation.z = c.lean;
          for (const w of wheels.current[i] ?? []) if (w) w.rotation.x -= (a.v * dt) / 0.333;
        }
      }

      dummy.position.set(c.x, 0, c.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      const show = (slot: number, on: boolean, x: number, y: number, z: number, wide: number) => {
        if (!lamps.current) return;
        if (!on || toPlayer > 120) return lamps.current.setMatrixAt(i * 6 + slot, HIDDEN);
        flat.position.set(x, y, z);
        flat.scale.set(wide, 0.09, 0.03);
        flat.rotation.set(0, 0, 0);
        flat.updateMatrix();
        lamps.current.setMatrixAt(i * 6 + slot, flat.matrix.premultiply(dummy.matrix));
      };
      show(0, c.braking, -spec.lampX, spec.lampY, spec.back, c.kind === 'moto' ? 0.05 : 0.17);
      show(1, c.braking, spec.lampX, spec.lampY, spec.back, c.kind === 'moto' ? 0.05 : 0.17);
      const flash = c.signal !== 0 && blinkOn(now + i * 0.13);
      // Facing +z, the vehicle's left is +x
      const sx = -c.signal * (c.kind === 'moto' ? 0.17 : spec.lampX);
      show(2, flash, sx, spec.lampY - 0.17, spec.back, 0.1);
      show(3, flash, sx, spec.lampY + 0.1, spec.front, 0.1);
      if (beams.current) {
        flat.position.set(0, 0.06, spec.front + 3.6);
        flat.rotation.set(-Math.PI / 2, 0, Math.PI);
        flat.scale.set(c.kind === 'moto' ? 3 : 4.6, 7.4, 1);
        flat.updateMatrix();
        beams.current.setMatrixAt(i, flat.matrix.premultiply(dummy.matrix));
      }
    });
    if (lamps.current) lamps.current.instanceMatrix.needsUpdate = true;
    if (beams.current) beams.current.instanceMatrix.needsUpdate = true;
  });

  if (!cars.length) return null;
  return (
    <>
      {cars.map((c, i) => (
        <group key={i} ref={(g) => { groups.current[i] = g; }}>
          {c.kind === 'tempo' ? <NepaliTempo /> : c.kind === 'moto' ? (
            <group position={[0, 0.72, 0]} rotation={[0, Math.PI, 0]}>
              <BulletMotorcycle
                paint={CAR_TINTS[(i * 5) % CAR_TINTS.length]}
                frontWheelRef={(g) => { (wheels.current[i] ??= [])[0] = g; }}
                rearWheelRef={(g) => { (wheels.current[i] ??= [])[1] = g; }}
              />
              <Suspense fallback={null}><Rider color={JACKETS[(i >> 2) % JACKETS.length]} speed={riding} /></Suspense>
            </group>
          ) : <Hatchback color={c.kind === 'taxi' ? '#17181a' : CAR_TINTS[i % CAR_TINTS.length]} taxi={c.kind === 'taxi'} />}
        </group>
      ))}
      <instancedMesh
        key={`l${cars.length}`}
        ref={(m) => {
          (lamps as React.MutableRefObject<THREE.InstancedMesh | null>).current = m;
          if (!m) return;
          for (let i = 0; i < cars.length * 6; i++) { m.setMatrixAt(i, HIDDEN); m.setColorAt(i, i % 6 < 2 ? colours.red : colours.amber); }
        }}
        args={[undefined, undefined, cars.length * 6]}
        frustumCulled={false}
      >
        <boxGeometry />
        <meshBasicMaterial />
      </instancedMesh>
      {night > 0 && (
        <instancedMesh key={`b${cars.length}`} ref={beams} args={[undefined, undefined, cars.length]} frustumCulled={false}>
          <planeGeometry />
          <meshBasicMaterial map={beamTexture} transparent opacity={0.6 * night} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
        </instancedMesh>
      )}
    </>
  );
}

const PAIRS = [[-7.9, 7.4, 0.9, 3], [-7.0, 7.9, -1.9, 1], [14.8, 4.2, 0.4 + 1.6, 4], [15.8, 3.9, -1.3, 0]] as const;
const COWS = [[-6.5, 11.5, 0.7, '#cfc4b2'], [17.5, 8.6, -1.3, '#6f5642']] as const;

/** People and cows that stay put still have to be ridden around */
function useStandingAgents() {
  useEffect(() => {
    const list: Agent[] = [
      ...PAIRS.map(([x, z]): Agent => ({ kind: 'person', x, z, fx: 0, fz: 1, v: 0, halfLen: 0.3, halfWidth: 0.3 })),
      ...COWS.map(([x, z, yaw]): Agent => ({ kind: 'vehicle', x, z, fx: Math.sin(yaw), fz: Math.cos(yaw), v: 0, halfLen: 1, halfWidth: 0.4 }))
    ];
    list.forEach((a) => agents.add(a));
    return () => list.forEach((a) => agents.delete(a));
  }, []);
}

export function StreetLife({ roads, buildings = [], people, vehicles, night }: {
  roads: RoadSeg[]; buildings?: BuildingFootprint[]; people: number; vehicles: number; night: number;
}) {
  useStandingAgents();
  const peds = useMemo(() => Array.from({ length: people }, (_, i) => ({
    x: Math.cos(i * 1.15 + 0.6) * (13 + (i % 4) * 9),
    z: Math.sin(i * 1.15 + 0.6) * (13 + (i % 4) * 9),
    yaw: (i * 0.9) % (Math.PI * 2),
    speed: 1.25 + (i % 3) * 0.08,
    variant: i
  })), [people]);

  return (
    <group>
      {peds.map((p, i) => <Pedestrian key={i} {...p} buildings={buildings} />)}
      <Traffic roads={roads} count={vehicles} night={night} />
      {/* Pairs chatting around the square */}
      {PAIRS.map(([x, z, yaw, v], i) => (
        <group key={i} position={[x, 0, z]} rotation={[0, yaw, 0]}><LocalPerson variant={v} phase={i * 0.7} /></group>
      ))}
      {COWS.map(([x, z, yaw, coat]) => <StreetCow key={x} x={x} z={z} yaw={yaw} coat={coat} />)}
      <StreetDog x={-3.5} z={2.2} yaw={0.4} coat="#86623f" />
      <StreetDog x={8.5} z={1.8} yaw={-0.8} coat="#40352d" />
      <RealHorseGLB x={-2} z={16} yaw={0.6} buildings={buildings} />
    </group>
  );
}

useGLTF.preload('/assets/horse.glb');
