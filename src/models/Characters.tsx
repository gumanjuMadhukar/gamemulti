import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { playerAct } from '../utils/playerAct';
import { stir } from '../utils/matrices';
import { touch } from '../touch/input';
import { Ragdoll } from '../royale/ragdoll';
import { isWoman, aimBone, isLoaded, loadPerson, Move, moveFor, paceOf, Person, PersonOptions, reachFor, TOWNSFOLK, Who } from './people';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A person from the cast, loaded through Suspense */
export function usePerson(who: Who, o: PersonOptions = {}) {
  if (!isLoaded(who)) throw loadPerson(who);
  const person = useMemo(() => new Person(who, o), [who, o.outfit, o.cap, o.height, o.dye]);
  useEffect(() => () => person.dispose(), [person]);
  return person;
}

type Pose = Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>;
const SIDES = [['L', -1], ['R', 1]] as const;

function curl(p: Person, side: string, amount: number) {
  for (const f of ['1', '2', '3', '4']) for (const [j, k] of [['', 0.7], ['1', 1], ['2', 0.8]] as const) p.bones[`${side}_Finger${f}${j}`]?.rotateZ(-amount * k);
}

/** Seated, kicking and punching poses, solved once against the motorcycle's grips, seat and pegs */
function solveRide(who: Who, attack: '' | 'punch' | 'kick'): Pose {
  const m = new Person(who);
  m.group.rotation.y = Math.PI;
  m.play('idle', { fade: 0 });
  m.update(0.01);
  m.group.updateMatrixWorld(true);
  const b = m.bones;
  b.Root.position.copy(b.Root.parent!.worldToLocal(V(0, 0.94, 0.3)));
  m.group.updateMatrixWorld(true);
  aimBone(b.Spine, b.Spine1, V(0, 1, -0.22));
  aimBone(b.Spine1, b.Spine2, V(0, 1, -0.3));
  aimBone(b.Spine2, b.Neck, V(0, 1, -0.36));
  aimBone(b.Neck, b.Head, V(0, 1, -0.3));
  for (const [s, x] of SIDES) {
    const striking = s === 'R' ? attack : '';
    if (striking === 'punch') reachFor(b[`${s}_UpperArm`], b[`${s}_Forearm`], b[`${s}_Hand`], V(0.8, 1.35, -0.3), V(0.2, -1, 0.2));
    else reachFor(b[`${s}_UpperArm`], b[`${s}_Forearm`], b[`${s}_Hand`], V(x * 0.34, 1.14, -0.12), V(x, -0.75, 0.35));
    if (striking === 'kick') reachFor(b[`${s}_Thigh`], b[`${s}_Calf`], b[`${s}_Foot`], V(0.88, 0.78, 0.05), V(0, 0.4, -1));
    else reachFor(b[`${s}_Thigh`], b[`${s}_Calf`], b[`${s}_Foot`], V(x * 0.19, 0.44, 0.2), V(x * 0.25, 0.25, -1));
    aimBone(b[`${s}_Foot`], b[`${s}_Toe0`], striking === 'kick' ? V(0.7, 0.6, -0.4) : V(x * 0.1, -0.3, -1));
    aimBone(b[`${s}_Hand`], b[`${s}_Finger2`], V(x * 0.1, -0.25, -1));
    curl(m, s, 0.95);
  }
  return new Map(Object.entries(b).map(([k, o]) => [k, { q: o.quaternion.clone(), p: o.position.clone() }]));
}
const rides = new Map<string, Pose>();

let helmetGeo: { shell: THREE.BufferGeometry; visor: THREE.BufferGeometry; rim: THREE.BufferGeometry } | null = null;
function helmet(color: string) {
  helmetGeo ??= {
    shell: new THREE.SphereGeometry(0.143, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.74).scale(0.94, 1.06, 1.1),
    visor: new THREE.SphereGeometry(0.1455, 24, 10, Math.PI * 0.16, Math.PI * 0.68, Math.PI * 0.36, Math.PI * 0.22).scale(0.94, 1.06, 1.1),
    rim: new THREE.TorusGeometry(0.103, 0.011, 8, 28).rotateX(Math.PI / 2).scale(0.94, 1, 1.1).translate(0, -0.104, 0)
  };
  const g = new THREE.Group();
  const shell = new THREE.Mesh(helmetGeo.shell, new THREE.MeshStandardMaterial({ color, roughness: 0.22, metalness: 0.15 }));
  shell.castShadow = true;
  g.add(shell, new THREE.Mesh(helmetGeo.visor, new THREE.MeshStandardMaterial({ color: '#0a0d10', roughness: 0.06, metalness: 0.8 })), new THREE.Mesh(helmetGeo.rim, new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.8 })));
  return g;
}

const MOVES: Move[] = ['idle', 'walk', 'run', 'sprint'];

/** The player and everyone on a motorcycle. Origin sits 0.72 m above the ground, facing -z. */
export function NepaliRider({
  speedRef, mountedRef, waveRef, attackRef, color = '#7f1d1d', who = 'player', isPlayer = false
}: {
  speedRef: React.MutableRefObject<number>;
  mountedRef: React.MutableRefObject<boolean>;
  waveRef: React.MutableRefObject<number>;
  attackRef?: React.MutableRefObject<'' | 'punch' | 'kick'>;
  color?: string;
  who?: Who;
  /** Follows what shops and conversations ask of the player's body */
  isPlayer?: boolean;
}) {
  const person = usePerson(who, { dye: color });
  const gear = useMemo(() => {
    const cap = helmet(color);
    person.attach('Head', cap, V(0, 0.095, 0.02));
    const hair = person.group.getObjectByName('hair');
    const items = {
      cash: new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.004, 0.07), new THREE.MeshStandardMaterial({ color: '#6f9a72', roughness: 0.9 })),
      bag: new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.09), new THREE.MeshStandardMaterial({ color: '#c9a25e', roughness: 0.95 })),
      snack: new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.03), new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.4 }))
    };
    for (const m of Object.values(items)) { m.visible = false; m.castShadow = true; person.hold(m); }
    return { cap, hair, items };
  }, [person, color]);
  const poses = useMemo(() => Object.fromEntries((['', 'punch', 'kick'] as const).map((k) => {
    const id = who + k;
    if (!rides.has(id)) rides.set(id, solveRide(who, k));
    return [k, rides.get(id)!];
  })), [who]);
  const namaste = useRef(0);
  const stretch = useRef(0);
  const doll = useRef<Ragdoll | null>(null);
  const hand = useRef(new THREE.Vector3());
  const giveUp = useRef(0);
  const surrender = (dt: number) => {
    giveUp.current = isPlayer && playerAct.arrested ? Math.min(1, giveUp.current + dt * 1.6) : 0;
    if (!giveUp.current) return;
    const b = person.bones, g = person.group, k = THREE.MathUtils.smoothstep(giveUp.current, 0, 1);
    g.updateWorldMatrix(true, true);
    const turn = g.getWorldQuaternion(new THREE.Quaternion()), head = b.Head.getWorldPosition(new THREE.Vector3());
    for (const [side, s] of [['L', 1], ['R', -1]] as const) reachFor(b[`${side}_UpperArm`], b[`${side}_Forearm`], b[`${side}_Hand`], V(s * 0.13, 0.07, -0.07).applyQuaternion(turn).add(head), V(s, 0.15, 0.1).applyQuaternion(turn).normalize(), k);
  };

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (isPlayer && playerAct.fallen) {
      if (!doll.current) {
        const g = person.group.getWorldQuaternion(new THREE.Quaternion()), v = Math.min(9, Math.abs(speedRef.current));
        gear.cap.visible = mountedRef.current;
        doll.current = new Ragdoll(person, V(0, 0.4, -1.6).applyQuaternion(g), V(0, 0, v).applyQuaternion(g), () => 0);
      }
      doll.current.step(dt);
      return;
    }
    doll.current = null;
    const riding = mountedRef.current;
    gear.cap.visible = riding;
    if (gear.hair) gear.hair.visible = !riding;
    const atk = attackRef?.current || '';
    const b = person.bones;
    if (riding) {
      const pose = poses[atk];
      const k = 1 - Math.exp(-16 * dt);
      for (const [n, t] of pose) { b[n].quaternion.slerp(t.q, k); b[n].position.lerp(t.p, k); }
      surrender(dt);
      return;
    }
    const v = Math.abs(speedRef.current);
    let move: Move;
    let rate = 1;
    if (isPlayer && playerAct.arrested) move = giveUp.current < 1 ? 'idle' : 'crouch';
    else if (isPlayer && playerAct.move) {
      move = playerAct.move;
      playerAct.left -= dt;
      if (playerAct.left <= 0) { playerAct.move = null; playerAct.hold = null; }
    } else if (isPlayer && playerAct.crouch && v < 0.3) move = 'crouch';
    else if (isPlayer && playerAct.air) { move = 'sprint'; rate = 0.25; }
    else {
      move = MOVES[v < 0.25 ? 0 : v < 2.6 ? 1 : v < 6.2 ? 2 : 3];
      if (v >= 0.25) rate = (Math.sign(speedRef.current) || 1) * THREE.MathUtils.clamp(v / paceOf(move), 0.6, 1.9);
    }
    if (isPlayer) for (const k in gear.items) gear.items[k as keyof typeof gear.items].visible = playerAct.hold === k;
    person.play(move, { fade: isPlayer && playerAct.arrested ? 0.6 : 0.22, speed: rate });
    person.update(dt);
    surrender(dt);

    if (isPlayer) {
      stretch.current = THREE.MathUtils.damp(stretch.current, playerAct.reach, 7, dt);
      if (stretch.current > 0.01) {
        person.group.updateWorldMatrix(true, true);
        reachFor(b.R_UpperArm, b.R_Forearm, b.R_Hand, person.group.localToWorld(V(-0.1, 1.17, 0.62)), V(0, -1, 0), stretch.current);
      }
      const h = b.R_Hand.getWorldPosition(hand.current);
      Object.assign(playerAct.hand, { x: h.x, y: h.y, z: h.z });
    }
    namaste.current = THREE.MathUtils.damp(namaste.current, waveRef.current > 0 ? 1 : 0, 8, dt);
    if (namaste.current < 0.02 && !atk) return;
    // Targets are in the person's own space, then turned to face the way they are heading
    const g = person.group;
    g.updateWorldMatrix(true, true);
    const turn = g.getWorldQuaternion(new THREE.Quaternion());
    const at = (x: number, y: number, z: number) => g.localToWorld(V(x, y, z));
    const dir = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(turn);
    if (atk === 'kick') reachFor(b.R_Thigh, b.R_Calf, b.R_Foot, at(-0.1, 1.0, 0.85), dir(0, 1, 0.2));
    else if (atk === 'punch') reachFor(b.R_UpperArm, b.R_Forearm, b.R_Hand, at(-0.06, 1.46, 0.62), dir(-0.4, -1, 0));
    else for (const [s, x] of SIDES) {
      // Palms together in front of the chest
      reachFor(b[`${s}_UpperArm`], b[`${s}_Forearm`], b[`${s}_Hand`], at(-x * 0.035, 1.24, 0.27), dir(-x, -0.9, -0.1), namaste.current);
      if (namaste.current > 0.5) aimBone(b[`${s}_Hand`], b[`${s}_Finger2`], dir(0, 1, 0.12));
    }
  });

  return (
    <group position={[0, -0.72, 0]} rotation={[0, Math.PI, 0]}>
      <primitive object={person.group} />
    </group>
  );
}

const here = new THREE.Vector3();

interface LocalProps { walking?: boolean; variant?: number; phase?: number; who?: Who; move?: Move; pace?: number; cap?: boolean; outfit?: number }

/** Somebody in the street. Faces +z. Each person loads on their own, so nothing around them has to wait. */
export function LocalPerson(p: LocalProps) {
  return <Suspense fallback={null}><Local {...p} /></Suspense>;
}

const VOICE: Partial<Record<Who, 'child' | 'elderMan' | 'elderWoman'>> = { boy: 'child', elder: 'elderMan', uncle: 'elderMan', aama: 'elderWoman' };
/** How the person drawn for this number should sound */
export const voiceOfVariant = (v: number) => { const w = TOWNSFOLK[((v % TOWNSFOLK.length) + TOWNSFOLK.length) % TOWNSFOLK.length]; return VOICE[w] ?? (isWoman(w) ? 'woman' as const : 'man' as const); };

function Local({ walking = false, variant = 0, phase = 0, who, move, pace = 1.3, cap, outfit }: LocalProps) {
  const name = who ?? TOWNSFOLK[((variant % TOWNSFOLK.length) + TOWNSFOLK.length) % TOWNSFOLK.length];
  const person = usePerson(name, {
    outfit: outfit ?? Math.floor(variant / TOWNSFOLK.length) + (variant % 3),
    cap: cap ?? (name === 'uncle' || (name === 'hari' && variant % 2 === 0)),
    height: name === 'boy' ? 1 : 0.9 + ((variant * 37) % 9) / 100
  });
  const wanted: Move = move ?? (walking ? (variant % 2 ? 'walk2' : 'walk') : (['idle', 'talk', 'listen', 'look', 'phone', 'wait', 'talk2'] as Move[])[variant % 7]);
  useEffect(() => {
    const m = moveFor(name, wanted);
    person.play(wanted, { from: phase, speed: walking ? pace / paceOf(m) : 1 });
  }, [person, name, wanted, phase, walking, pace]);

  const owed = useRef(0);
  const turn = useRef(variant % 4);
  useFrame(({ camera }, dt) => {
    const d = person.group.getWorldPosition(here).distanceTo(camera.position);
    // Nobody sees the people beside and behind the camera move; the nearest still throw shadows into the picture
    const eye = camera as THREE.PerspectiveCamera;
    here.applyMatrix4(eye.matrixWorldInverse);
    const slope = Math.tan((eye.fov * Math.PI) / 360) * eye.aspect;
    const seen = d < (touch.on ? 7 : 16) || (here.z < 2.5 && Math.abs(here.x) < -here.z * slope + 3.5);
    person.group.visible = d < 85 && seen;
    owed.current = Math.min(0.4, owed.current + Math.min(dt, 0.05));
    if (d > 85) { owed.current = 0; return; }
    if (!seen) return;
    // People further away move at a lower frame rate, which nobody can see but the processor feels
    turn.current = (turn.current + 1) % (d > 45 ? 4 : d > (touch.on ? 12 : 22) ? 2 : 1);
    if (turn.current) return;
    person.shadows(d < (touch.on ? 16 : 30));
    person.update(owed.current);
    stir(person.model);
    owed.current = 0;
  });
  return <primitive object={person.group} />;
}
