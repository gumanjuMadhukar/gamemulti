import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GUNS } from '../../shared/royale.mjs';
import { isLoaded, loadPerson } from '../models/people';
import { arenaState } from '../utils/arenaState';
import { gyroLook, prefs, scopeFactor } from '../utils/controls';
import { touch } from '../touch/input';
import { menuIsOpen, mouseLook, takeMouse } from '../utils/mouseLook';
import { ride } from '../utils/rideState';
import { sampleMonumentFloor } from '../world/monuments';
import { buildingsNear } from '../world/valleyStore';
import type { BuildingFootprint } from '../types';
import { renderStats } from '../scene/RenderPipeline';
import { Fighter, Pose } from './fighter';
import { begin, friendly, game, happenings, Sample, say } from './session';
import { lootGeometry, gunMaterial } from './guns';
import { bang, boomSound, click, fleshHit, step as footstep, thud, wind } from './sounds';

/** What the screen shows about the player's own hands: read by the HUD */
export const hands = { aim: false, scoped: false, firstPerson: false, bloom: 0, pick: [] as number[], yaw: 0, x: 0, z: 0, bagOpen: false, cook: false, stance: 0, auto: true };
const EYE = [1.55, 1.05, 0.5];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const floorAt = (x: number, z: number, y = 1e3) => { const m = sampleMonumentFloor(x, z, y); return m.onClimbable ? m.floorY : 0; };
const ME_DYE = '#6b5a3c', MATE = '#3f6b4a', FOE = ['#5a4636', '#454f5c', '#5c4a4a', '#4d5540'];

/** Houses close by, as line segments, for moving along walls and stopping bullets */
class Walls {
  list: BuildingFootprint[] = [];
  private x = 1e9; private z = 1e9; private n = -1;
  near(x: number, z: number) {
    if (Math.hypot(x - this.x, z - this.z) < 14 && this.n > 0) return;
    this.list = buildingsNear(x, z, 46);
    this.x = x; this.z = z; this.n = this.list.length;
  }
  /** Moves a circle out of every wall it touches; sliding along them comes out of that by itself */
  push(p: { x: number; z: number }, r: number) {
    for (let pass = 0; pass < 3; pass++) {
      let hit = false;
      for (const b of this.list) {
        if (Math.abs(p.x - b.cx) > 60 || Math.abs(p.z - b.cz) > 60) continue;
        let inside = false, best = Infinity, bx = 0, bz = 0;
        const q = b.points;
        for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
          const [xi, zi] = q[i], [xj, zj] = q[j];
          if (zi > p.z !== zj > p.z && p.x < ((xj - xi) * (p.z - zi)) / (zj - zi) + xi) inside = !inside;
          const dx = xj - xi, dz = zj - zi, t = Math.max(0, Math.min(1, ((p.x - xi) * dx + (p.z - zi) * dz) / (dx * dx + dz * dz || 1)));
          const cx = xi + t * dx, cz = zi + t * dz, d = Math.hypot(p.x - cx, p.z - cz);
          if (d < best) { best = d; bx = cx; bz = cz; }
        }
        if (!inside && best >= r) continue;
        const d = best || 0.001, k = inside ? -(best + r) / d : (r - best) / d;
        p.x += (p.x - bx) * k; p.z += (p.z - bz) * k;
        hit = true;
      }
      if (!hit) return;
    }
  }
  /** How far along a flat ray the first wall is, or Infinity */
  ray(x: number, z: number, dx: number, dz: number, max: number) {
    let best = Infinity;
    for (const b of this.list) for (let i = 0, j = b.points.length - 1; i < b.points.length; j = i++) {
      const [ax, az] = b.points[i], [bx, bz] = b.points[j], ex = bx - ax, ez = bz - az, det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) continue;
      const t = ((ax - x) * ez - (az - z) * ex) / det, u = ((ax - x) * dz - (az - z) * dx) / det;
      if (t > 0.01 && t < best && t < max && u >= 0 && u <= 1) best = t;
    }
    return best;
  }
}

function useKeys(actions: React.MutableRefObject<(k: string) => void>) {
  const keys = useRef<Record<string, boolean>>({});
  const mouse = useRef({ dx: 0, dy: 0, fire: false, fired: false, aim: false, wheel: 0 });
  useEffect(() => {
    const name = (e: KeyboardEvent) => ({ Space: ' ', ShiftLeft: 'shift', ShiftRight: 'shift', ControlLeft: 'ctrl', ControlRight: 'ctrl', AltLeft: 'alt' } as Record<string, string>)[e.code] ?? (e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.code.startsWith('Digit') ? e.code.slice(5) : e.key.toLowerCase());
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || game.phase !== 'playing') return;
      const k = name(e);
      if ([' ', 'tab', 'alt', 'f1', 'f2', 'f3'].includes(k)) e.preventDefault();
      if (k === 'escape') return;
      // The city has its own meanings for these keys
      e.stopImmediatePropagation();
      if (/^[wasd]$/.test(k) && !hands.bagOpen) takeMouse();
      if (!e.repeat) actions.current(k);
      keys.current[k] = true;
    };
    const up = (e: KeyboardEvent) => { const k = name(e); keys.current[k] = false; if (k === 'f') actions.current('f-up'); };
    const press = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS' || game.phase !== 'playing') return;
      const had = !!document.pointerLockElement || mouseLook.refused;
      takeMouse();
      if (!had) return;
      if (e.button === 0) { mouse.current.fire = true; mouse.current.fired = false; }
      if (e.button === 2) mouse.current.aim = prefs.adsToggle ? !mouse.current.aim : true;
      if (e.button === 1) { e.preventDefault(); actions.current('g'); }
    };
    const release = (e: MouseEvent) => { if (e.button === 0) mouse.current.fire = false; if (e.button === 2 && !prefs.adsToggle) mouse.current.aim = false; };
    const touchLook = (e: Event) => { const { dx, dy } = (e as CustomEvent<{ dx: number; dy: number }>).detail; mouse.current.dx += dx * 1.8 * prefs.touchSens; mouse.current.dy += dy * 1.8 * prefs.touchSens; };
    const touchFire = (e: Event) => { mouse.current.fire = (e as CustomEvent<{ down: boolean }>).detail.down; mouse.current.fired = false; };
    const touchAim = (e: Event) => { mouse.current.aim = (e as CustomEvent<{ set: boolean }>).detail.set; };
    window.addEventListener('empire:touch-look', touchLook); window.addEventListener('empire:touch-fire', touchFire); window.addEventListener('empire:touch-ads', touchAim);
    const move = (e: MouseEvent) => {
      if (!document.pointerLockElement && !(mouseLook.refused && (e.target as HTMLElement)?.tagName === 'CANVAS' && !menuIsOpen())) return;
      // Browsers sometimes report one wild jump; a hand never moves that far between two events
      if (Math.abs(e.movementX) > 350 || Math.abs(e.movementY) > 350) return;
      mouse.current.dx += e.movementX; mouse.current.dy += e.movementY;
    };
    const wheel = (e: WheelEvent) => { if ((e.target as HTMLElement)?.tagName === 'CANVAS') { e.preventDefault(); actions.current(e.deltaY > 0 ? 'next' : 'prev'); } };
    const menu = (e: MouseEvent) => { if ((e.target as HTMLElement)?.tagName === 'CANVAS') e.preventDefault(); };
    const blur = () => { keys.current = {}; mouse.current.fire = mouse.current.aim = false; };
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up); window.addEventListener('mousedown', press); window.addEventListener('mouseup', release);
    window.addEventListener('mousemove', move); window.addEventListener('wheel', wheel, { passive: false }); window.addEventListener('contextmenu', menu); window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('empire:touch-look', touchLook); window.removeEventListener('empire:touch-fire', touchFire); window.removeEventListener('empire:touch-ads', touchAim);
      window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up); window.removeEventListener('mousedown', press); window.removeEventListener('mouseup', release);
      window.removeEventListener('mousemove', move); window.removeEventListener('wheel', wheel); window.removeEventListener('contextmenu', menu); window.removeEventListener('blur', blur);
    };
  }, [actions]);
  return { keys, mouse };
}

/** Where another fighter is right now: between the last two reports, a moment in the past, so that movement is even */
function between(q: Sample[], T: number, out: Pose & { vx: number; vz: number }) {
  let i = q.length - 1;
  while (i > 0 && q[i - 1].T > T) i--;
  const b = q[i], a = q[Math.max(0, i - 1)], k = b.T > a.T ? THREE.MathUtils.clamp((T - a.T) / (b.T - a.T), 0, 1.25) : 1;
  out.x = a.x + (b.x - a.x) * k; out.y = Math.max(0, a.y + (b.y - a.y) * k); out.z = a.z + (b.z - a.z) * k;
  out.yaw = a.yaw + wrap(b.yaw - a.yaw) * k; out.pitch = a.pitch + (b.pitch - a.pitch) * k;
  const dt = Math.max(0.02, b.T - a.T), vx = (b.x - a.x) / dt, vz = (b.z - a.z) / dt;
  out.vx += (vx - out.vx) * 0.25; out.vz += (vz - out.vz) * 0.25;
  out.v = Math.min(8, Math.hypot(out.vx, out.vz));
  out.dir = out.v > 0.3 ? wrap(Math.atan2(-out.vx, -out.vz) - out.yaw) : out.dir;
  Object.assign(out, { stance: b.stance, st: b.st, gun: b.gun, aim: (b.flags & 1) !== 0, reloading: (b.flags & 2) !== 0, busy: (b.flags & 4) !== 0, helm: b.gear >> 4, vest: (b.gear >> 2) & 3, bag: b.gear & 3 });
}
const pose = (): Pose & { vx: number; vz: number } => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, v: 0, dir: 0, stance: 0, st: 2, aim: false, reloading: false, busy: false, gun: '', scope: 0, helm: 0, vest: 0, bag: 0, air: false, vx: 0, vz: 0 });

function Play() {
  for (const w of ['soldier'] as const) if (!isLoaded(w)) throw loadPerson(w);
  const { camera, scene } = useThree();
  const world = useMemo(() => new THREE.Group(), []);
  const walls = useMemo(() => new Walls(), []);
  const me = useMemo(() => new Fighter('soldier', ME_DYE), []);
  const others = useRef(new Map<string, { f: Fighter; p: ReturnType<typeof pose>; gone: number; stepAt: number }>());
  const s = useRef({
    x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, stance: 0, air: false, moved: -1, sent: 0, lastShot: -9, kickP: 0, kickY: 0, bloom: 0, fov: 58, dist: 2.6, eye: 1.55, side: 0.5,
    free: 0, freeP: 0, T: 0, walked: 0, holding: false, looked: 0, autoJump: false, landed: 0, shake: 0, land: 0, deathYaw: 0, dry: false, climb: 0
  }).current;
  const mine = useMemo(pose, []);

  // ---- Things in the scene that are not people
  const fx = useMemo(() => {
    const tracer = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.018, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: '#ffd58a', transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }), 48);
    const puff = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.55, depthWrite: false, roughness: 1 }), 220);
    const flash = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: '#ffdf9a', transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }), 16);
    for (const m of [tracer, puff, flash]) { m.frustumCulled = false; m.count = 0; }
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 128, 1, true), new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { t: { value: 0 }, r: { value: 1 } },
      vertexShader: 'varying vec2 u; varying vec3 w; void main(){ u = uv; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: 'varying vec2 u; varying vec3 w; uniform float t, r; void main(){ float line = smoothstep(.93, 1., sin(w.y * .9 - t * 1.6) * .5 + .5) * .12; float grid = smoothstep(.97, 1., sin(u.x * r * .8) * .5 + .5) * .06; float a = mix(.34, .05, smoothstep(0., .75, u.y)) + line + grid; gl_FragColor = vec4(.16, .45, .95, a); }'
    }));
    wall.frustumCulled = false;
    wall.renderOrder = 5;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.994, 1, 128).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    const plane = new THREE.Group();
    const grey = new THREE.MeshStandardMaterial({ color: '#5d655c', roughness: 0.6, metalness: 0.3 }), dark = new THREE.MeshStandardMaterial({ color: '#23282a', roughness: 0.5 });
    plane.add(new THREE.Mesh(new THREE.CapsuleGeometry(2.1, 20, 8, 20).rotateX(Math.PI / 2), grey), new THREE.Mesh(new THREE.BoxGeometry(34, 0.5, 3.6).translate(0, 1.9, -2), grey), new THREE.Mesh(new THREE.BoxGeometry(12, 0.35, 2.4).translate(0, 1.4, 12), grey), new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 3).translate(0, 4, 12), grey), new THREE.Mesh(new THREE.BoxGeometry(2.6, 1, 1.4).translate(0, 1, -11.6), dark));
    for (const x of [-11, -5.5, 5.5, 11]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.4, 3.4, 12).rotateX(Math.PI / 2).translate(x, 1.5, -3.6), dark), prop = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 0.06), dark); prop.position.set(x, 1.5, -5.4); prop.name = 'prop'; plane.add(e, prop); }
    const towers = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#8d9699', metalness: 0.6, roughness: 0.4 }), blue = new THREE.MeshStandardMaterial({ color: '#2b6cff', emissive: '#2b6cff', emissiveIntensity: 1.6 });
    for (const [x, z] of game.towers) { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 0.4, 8).translate(0, 0.2, 0), steel), new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 7, 8).translate(0, 3.7, 0), steel), new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10).translate(0, 7.4, 0), blue), new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.3).translate(0, 1.3, 0.35), blue)); g.position.set(x, floorAt(x, z), z); g.traverse((o) => { o.castShadow = true; }); towers.add(g); }
    world.add(tracer, puff, flash, wall, ring, plane, towers);
    return { tracer, puff, flash, wall, ring, plane, towers, tracers: [] as { a: THREE.Vector3; d: THREE.Vector3; len: number; at: number; done: number }[], puffs: [] as { p: THREE.Vector3; v: THREE.Vector3; c: string; size: number; grow: number; life: number; age: number; fall: number }[], flashes: [] as { f: Fighter; at: number }[], nades: new Map<number, { m: THREE.Mesh; v: THREE.Vector3 }>() };
  }, [world]);
  const ground = useRef({ meshes: new Map<number, THREE.Object3D>(), version: -1, x: 1e9, z: 1e9 });
  const boxes = useRef(new Map<string, THREE.Object3D>());

  useEffect(() => {
    scene.add(world);
    world.add(me.root);
    hands.firstPerson = false; hands.bagOpen = false; hands.stance = 0;
    return () => { world.removeFromParent(); for (const o of others.current.values()) o.f.dispose(); others.current.clear(); me.dispose(); };
  }, [scene, world, me]);

  const puff = (p: THREE.Vector3, c: string, n: number, o: Partial<{ speed: number; size: number; grow: number; life: number; fall: number; up: number }> = {}) => { for (let i = 0; i < n && fx.puffs.length < 220; i++) { const k = o.speed ?? 1; fx.puffs.push({ p: p.clone(), v: new THREE.Vector3((Math.random() - 0.5) * 2 * k, (Math.random() * 1.2 + (o.up ?? 0)) * k, (Math.random() - 0.5) * 2 * k), c, size: (o.size ?? 0.05) * (0.6 + Math.random() * 0.8), grow: o.grow ?? 0.2, life: (o.life ?? 0.5) * (0.7 + Math.random() * 0.6), age: 0, fall: o.fall ?? 6 }); } };
  const tracerTo = (a: THREE.Vector3, d: THREE.Vector3, len: number) => { if (fx.tracers.length < 48) fx.tracers.push({ a: a.clone(), d: d.clone(), len, at: 0, done: len }); };
  const hear = (x: number, z: number) => { const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz), e = camera.matrixWorld.elements; return { d, pan: (dx * e[0] + dz * e[2]) / (d + 2) }; };

  // ---- Shooting
  const shoot = () => {
    const g = game.guns[game.slot];
    if (!g || game.st !== 'alive' || game.reloading > 0 || game.act && game.act[0] !== 'reload') return;
    const gun = GUNS[g.k], now = performance.now() / 1000;
    if (now - s.lastShot < gun.rate) return;
    if (g.mag <= 0) { if (!s.dry) { click(1800); s.dry = true; } if ((game.pack[gun.ammo] ?? 0) > 0) say({ t: 'r' }); return; }
    s.lastShot = now;
    g.mag--;
    const aim = new THREE.Vector3(), from = camera.position.clone();
    camera.getWorldDirection(aim);
    // What the crosshair is on, then from the barrel towards it
    walls.near(s.x, s.z);
    const flat = Math.hypot(aim.x, aim.z) || 1e-4;
    let far = Math.min(gun.range, walls.ray(from.x, from.z, aim.x / flat, aim.z / flat, gun.range) / flat);
    if (aim.y < 0) far = Math.min(far, from.y / -aim.y);
    const look = trace(from, aim, far);
    const point = from.clone().addScaledVector(aim, look.t);
    const muzzle = hands.scoped || hands.firstPerson ? from.clone().addScaledVector(aim, 0.4) : me.muzzle(new THREE.Vector3());
    const main = point.sub(muzzle).normalize();
    const steady = (hands.aim ? 0.45 : 1.25) * (s.stance ? 0.72 : 1) * (1 + Math.hypot(s.vx, s.vz) * 0.16) * (s.air ? 2.6 : 1);
    const hits: { id: string; zone: string }[] = [], dirs: number[][] = [];
    for (let i = 0; i < gun.pellets; i++) {
      const wide = (gun.spread * steady + s.bloom * 0.006) * Math.sqrt(Math.random()), a = Math.random() * 6.283;
      const d = main.clone().add(new THREE.Vector3(Math.cos(a) * wide, Math.sin(a) * wide, Math.sin(a * 1.7) * wide)).normalize(), fl = Math.hypot(d.x, d.z) || 1e-4;
      let end = Math.min(gun.range, walls.ray(muzzle.x, muzzle.z, d.x / fl, d.z / fl, gun.range) / fl);
      const wall = end < gun.range;
      if (d.y < 0) end = Math.min(end, muzzle.y / -d.y);
      const h = trace(muzzle, d, end);
      if (h.id) { hits.push({ id: h.id, zone: h.zone }); puff(muzzle.clone().addScaledVector(d, h.t), '#7c0d0d', 5, { speed: 1.3, size: 0.045, life: 0.45 }); } else if (wall || d.y < 0) puff(muzzle.clone().addScaledVector(d, end - 0.05), '#a99a84', 3, { speed: 0.9, size: 0.06, grow: 0.7, fall: 1.5, life: 0.6 });
      if (i < 3) { tracerTo(muzzle, d, h.t); dirs.push(d.toArray()); }
    }
    say({ t: 'f', d: dirs[0], hits });
    bang(gun.kind, 0, 0);
    fx.flashes.push({ f: me, at: 0 });
    me.kicked = Math.min(1.6, me.kicked + 1);
    const hold = (hands.aim ? 0.75 : 1) * (s.stance ? 0.72 : 1);
    s.kickP += gun.kick * hold; s.kickY += (Math.random() - 0.5) * gun.kick * 0.7 * hold;
    s.bloom = Math.min(3, s.bloom + 0.5);
    s.shake = Math.min(1, s.shake + gun.kick * 9);
  };
  /** First fighter along a ray: head, chest or limbs, measured against where they are drawn */
  const trace = (o: THREE.Vector3, d: THREE.Vector3, far: number) => {
    let t = far, id = '', zone = 'chest';
    const at = new THREE.Vector3();
    for (const [k, { f, p }] of others.current) {
      if (f.doll || friendly(k)) continue;
      const dx = p.x - o.x, dz = p.z - o.z, along = dx * d.x + (p.y + 1 - o.y) * d.y + dz * d.z;
      if (along < 0 || along > t + 1.5) continue;
      const b = f.person.bones, test = (n: string, r: number, z: string) => { b[n].getWorldPosition(at).sub(o); const q = at.dot(d); if (q < 0) return; const miss = at.lengthSq() - q * q; if (miss < r * r) { const e = q - Math.sqrt(r * r - miss); if (e < t || (z === 'head' && id === k)) { t = Math.min(t, e); id = k; zone = z; } } };
      if (Math.hypot(dx, p.y + 1 - o.y, dz) ** 2 - along * along > 1.9) continue;
      test('L_Calf', 0.14, 'limb'); test('R_Calf', 0.14, 'limb'); test('L_Thigh', 0.17, 'limb'); test('R_Thigh', 0.17, 'limb'); test('L_Forearm', 0.1, 'limb'); test('R_Forearm', 0.1, 'limb');
      test('Pelvis', 0.2, 'chest'); test('Spine1', 0.21, 'chest'); test('Spine2', 0.23, 'chest'); test('Head', 0.16, 'head');
    }
    return { t, id, zone };
  };

  const actions = useRef((_: string) => {});
  actions.current = (k) => {
    if (k === 'f-up') { if (s.holding) { s.holding = false; say({ t: 'hold', on: false }); } return; }
    if (game.st === 'plane') { if (k === 'f' || k === ' ') say({ t: 'jump' }); return; }
    if (k === 'tab' || k === 'i') { hands.bagOpen = !hands.bagOpen; if (hands.bagOpen && document.pointerLockElement) document.exitPointerLock(); else if (!hands.bagOpen) setTimeout(takeMouse, 0); return; }
    if (k === 'p' || k === 'v') { hands.firstPerson = !hands.firstPerson; return; }
    if (game.st !== 'alive') return;
    const has = [0, 1, 2].filter((i) => game.guns[i]);
    if (k === '1' || k === '2' || k === '3') { const i = +k - 1; if (game.guns[i]) { say({ t: 'w', i }); click(1500, 0.08); } }
    if (k === 'next' || k === 'prev') { const i = has[(has.indexOf(game.slot) + (k === 'next' ? 1 : -1) + has.length) % has.length]; if (i !== undefined && i !== game.slot) { say({ t: 'w', i }); click(1500, 0.08); } }
    if (k === 'r') { say({ t: 'r' }); click(1100, 0.1); }
    if (k === 'f' || k === 'e') { if (game.help) { s.holding = true; say({ t: 'hold', on: true }); } else if (hands.pick[0]) { say({ t: 'p', id: hands.pick[0] }); click(900, 0.1); } }
    if (k === 'c') s.stance = s.stance === 1 ? 0 : 1;
    if (k === '6' || k === 'z') say({ t: 'u', k: game.hp < 75 && game.pack.aid && (game.hp < 45 || !game.pack.bandage) ? 'aid' : game.hp < 75 ? 'bandage' : 'drink' });
    if (k === '7') say({ t: 'u', k: 'aid' });
    if (k === '8') say({ t: 'u', k: 'drink' });
    if (k === 'x') say({ t: 'c' });
    if (k === 'b') hands.auto = !hands.auto;
    if (k === 'g' && game.pack.nade > 0) { const d = new THREE.Vector3(); camera.getWorldDirection(d); say({ t: 'g', v: [d.x * 17, d.y * 17 + 4.5, d.z * 17] }); click(700, 0.15); }
    if (k === ' ' && !s.air) { if (s.stance) s.stance = 0; else { s.vy = 4.4; s.air = true; } }
  };
  const { keys, mouse } = useKeys(actions);

  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.05), now = performance.now() / 1000, k = keys.current, m = mouse.current;
    const cam = camera as THREE.PerspectiveCamera;
    if (game.phase === 'loading') {
      // Take off once the city below is built
      s.looked += dt;
      const built = (scene.getObjectByName('valley-tiles')?.children.length ?? 0) > 6 && renderStats.shadersReady;
      if ((built && s.looked > 1.2) || s.looked > 12) { s.looked = 0; begin(); }
      return;
    }
    // ---- Where the server put us
    if (s.moved !== game.moved) { s.moved = game.moved; s.x = game.x; s.y = game.y; s.z = game.z; s.vx = s.vz = s.vy = 0; if (game.st !== 'dead' && me.doll) me.rise(); if (game.st === 'fall') s.yaw = Math.atan2(-game.plane.dx, -game.plane.dz); }
    const dead = game.st === 'dead', down = game.st === 'down', alive = game.st === 'alive', falling = game.st === 'fall', inPlane = game.st === 'plane';

    // ---- Looking: the mouse turns the view directly, with no smoothing that would feel like lag
    const g = game.guns[game.slot], gun = g ? GUNS[g.k] : null, scope = g?.scope ?? 0;
    hands.aim = m.aim && alive && !game.reloading && !game.act && !s.air;
    hands.scoped = hands.aim && scope >= 4;
    const zoom = hands.aim ? (scope === 6 ? 9 : scope === 4 ? 14 : scope === 2 ? 27 : 38) : falling || inPlane ? 68 : prefs.fov + 2 + (Math.hypot(s.vx, s.vz) > 5.4 ? 4 : 0);
    const through = hands.aim ? scope || 1 : 0, sens = 0.0023 * arenaState.sensitivity * (cam.fov / 58) * scopeFactor(through);
    const tilt = gyroLook(through, cam.fov / 58);
    const mx = m.dx * sens - (tilt?.yaw ?? 0), my = m.dy * sens * (arenaState.invertY ? -1 : 1) - (tilt?.pitch ?? 0);
    m.dx = m.dy = 0;
    if (k.alt || inPlane || dead) { s.free = wrap(s.free - mx); s.freeP = THREE.MathUtils.clamp(s.freeP - my, -1, 0.8); } else {
      s.yaw = wrap(s.yaw - mx); s.pitch = THREE.MathUtils.clamp(s.pitch - my, -1.35, 1.35);
      s.free += (0 - s.free) * (1 - Math.exp(-12 * dt)); s.freeP += (0 - s.freeP) * (1 - Math.exp(-12 * dt));
    }
    // Recoil pushes the view up, then lets most of it come back
    const kp = s.kickP * (1 - Math.exp(-26 * dt)), ky = s.kickY * (1 - Math.exp(-26 * dt));
    s.kickP -= kp; s.kickY -= ky; s.pitch = Math.min(1.35, s.pitch + kp); s.yaw += ky; s.climb += kp;
    if (!m.fire && s.climb > 0) { const back = s.climb * (1 - Math.exp(-7 * dt)); s.climb -= back; s.pitch -= back * 0.7; }
    s.bloom *= Math.exp(-5 * dt);

    // ---- Moving
    const fwd = (k.w ? 1 : 0) - (k.s ? 1 : 0) + touch.y, side = (k.d ? 1 : 0) - (k.a ? 1 : 0) + touch.x, len = Math.max(1, Math.hypot(fwd, side));
    if (inPlane) { [s.x, s.z] = game.planeAt; s.y = game.plane.y; } else if (falling) {
      // Head down dives faster and further; the parachute opens by itself
      const open = s.y < 78, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), v = open ? 11 : 19, f = fwd > 0 ? 1 : fwd < 0 ? 0.15 : 0.45;
      const tx = (-sin * f + cos * side * 0.6) * v, tz = (-cos * f - sin * side * 0.6) * v, ease = 1 - Math.exp(-1.6 * dt);
      s.vx += (tx - s.vx) * ease; s.vz += (tz - s.vz) * ease;
      s.vy += ((open ? (fwd > 0 ? -8 : -6) : fwd > 0 ? -44 : -34) - s.vy) * (1 - Math.exp(-(open ? 3.2 : 1.5) * dt));
      s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
      const out = Math.hypot(s.x - game.field!.cx, s.z - game.field!.cz), R = game.field!.half * 0.97;
      if (out > R) { s.x = game.field!.cx + ((s.x - game.field!.cx) * R) / out; s.z = game.field!.cz + ((s.z - game.field!.cz) * R) / out; }
      if (s.y < 16) { walls.near(s.x, s.z); walls.push(s, 0.6); }
      if (Math.random() < dt * 4) wind(open ? 0.3 : 1);
      const fl = floorAt(s.x, s.z);
      if (s.y <= fl) { s.y = fl; s.vx *= 0.4; s.vz *= 0.4; s.vy = 0; thud(); s.land = 1; }
    } else if (!dead) {
      const shift = (k.shift || touch.run) && fwd > 0 && !hands.aim && !down, busy = !!game.act && game.act[0] !== 'reload';
      if (k.ctrl && alive) s.stance = 1; else if (s.stance === 1 && s.looked === 1 && !k.ctrl) s.stance = 0;
      s.looked = k.ctrl ? 1 : 0;
      if (shift) s.stance = 0;
      const top = down ? 0.9 : busy ? 0 : s.stance ? 2.1 : shift ? (game.slot === 2 ? 6.5 : 6.2) : hands.aim ? 2.4 : 4.3, back = fwd < 0 ? 0.8 : 1;
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), want = fwd || side ? top * back : 0;
      const tx = ((-sin * fwd + cos * side) / len) * want, tz = ((-cos * fwd - sin * side) / len) * want;
      // Feet push off and brake with a limited force, so starts, stops and turns carry weight
      const dx = tx - s.vx, dz = tz - s.vz, need = Math.hypot(dx, dz), most = (s.air ? 5 : want ? 26 : 34) * dt, take = need > most ? most / need : 1;
      s.vx += dx * take; s.vz += dz * take;
      walls.near(s.x, s.z);
      const ox = s.x, oz = s.z;
      s.x += s.vx * dt; s.z += s.vz * dt;
      // Temples: up their steps, not through their sides
      const mon = (x: number, z: number) => sampleMonumentFloor(x, z, s.y, false, 0.25).blocked;
      if (mon(s.x, s.z)) { if (!mon(s.x, oz)) s.z = oz; else if (!mon(ox, s.z)) s.x = ox; else { s.x = ox; s.z = oz; } }
      walls.push(s, 0.34);
      const fx2 = game.field!, out = Math.hypot(s.x - fx2.cx, s.z - fx2.cz);
      if (out > fx2.half * 0.98) { s.x = fx2.cx + ((s.x - fx2.cx) * fx2.half * 0.98) / out; s.z = fx2.cz + ((s.z - fx2.cz) * fx2.half * 0.98) / out; }
      // What a wall took away is no longer speed
      const rx = (s.x - ox) / dt, rz = (s.z - oz) / dt;
      if (Math.hypot(rx, rz) < Math.hypot(s.vx, s.vz)) { s.vx = rx; s.vz = rz; }
      const fl = floorAt(s.x, s.z, s.y + 0.6);
      if (s.air) { s.vy -= 12.5 * dt; s.y += s.vy * dt; if (s.y <= fl && s.vy < 0) { s.y = fl; s.air = false; s.land = Math.min(1, -s.vy / 7); s.vy = 0; thud(); } } else if (s.y > fl + 0.7) { s.air = true; s.vy = 0; } else s.y += (fl - s.y) * (1 - Math.exp(-16 * dt));
      const v = Math.hypot(s.vx, s.vz);
      s.walked += v * dt;
      if (!s.air && s.walked > (v > 5 ? 2.5 : v > 2.6 ? 1.9 : 1.35)) { s.walked = 0; footstep(s.stance ? 0.3 : v > 5 ? 1.3 : 0.8); }
    }
    s.land *= Math.exp(-7 * dt);

    // ---- Telling the server, twenty times a second
    if (now - s.sent > 0.05 && !inPlane && !dead) { s.sent = now; say({ t: 'm', x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), yaw: +s.yaw.toFixed(3), pitch: +s.pitch.toFixed(3), s: s.stance, v: +Math.hypot(s.vx, s.vz).toFixed(1), a: hands.aim ? 1 : 0 }); }
    if (m.fire && gun && (gun.auto && hands.auto ? true : !m.fired)) { const before = s.lastShot; shoot(); if (s.lastShot !== before || g!.mag <= 0) m.fired = true; }
    if (!m.fire) s.dry = false;

    // The city streams around this point
    const eyeOn = dead && game.watching ? others.current.get(game.watching)?.p : null;
    Object.assign(ride, { x: eyeOn?.x ?? s.x, z: eyeOn?.z ?? s.z, yaw: s.yaw, mounted: false });
    Object.assign(hands, { yaw: s.yaw, x: ride.x, z: ride.z, stance: s.stance, bloom: s.bloom + Math.hypot(s.vx, s.vz) * 0.12 + (s.air ? 1.5 : 0) });

    // ---- Own body
    Object.assign(mine, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, v: Math.hypot(s.vx, s.vz), stance: s.stance, st: falling ? 1 : down ? 3 : 2, aim: hands.aim || now - s.lastShot < 0.35, reloading: game.reloading > 0, busy: !!game.act && game.act[0] !== 'reload', gun: g?.k ?? '', scope, helm: game.helm, vest: game.vest, bag: game.bag, air: s.air });
    if (mine.v > 0.3) mine.dir = wrap(Math.atan2(-s.vx, -s.vz) - s.yaw);
    me.root.visible = !inPlane && !(alive && (hands.firstPerson || hands.scoped));
    me.update(mine, dt);

    // ---- Everybody else, a little in the past so that there is always a next position to move towards
    const late = game.online ? 0.14 : 0.11, target = game.T - late;
    s.T = Math.abs(target - s.T) > 0.6 ? target : s.T + dt + (target - s.T) * Math.min(1, dt * 3);
    for (const [id, q] of game.others) {
      let o = others.current.get(id);
      const far = Math.hypot(q[q.length - 1].x - ride.x, q[q.length - 1].z - ride.z);
      if (!o) { if (far > 260) continue; o = { f: new Fighter('soldier', friendly(id) ? MATE : FOE[id.charCodeAt(id.length - 1) % 4]), p: pose(), gone: 0, stepAt: 0 }; others.current.set(id, o); world.add(o.f.root); }
      if (o.f.doll && q[q.length - 1].st !== 0 && o.gone > 1) o.f.rise();
      o.gone = 0;
      between(q, s.T, o.p);
      o.f.person.shadows(far < 60);
      o.f.root.visible = far < 300;
      o.f.update(o.p, far > 120 && Math.random() < 0.5 ? 0 : dt);
      if (o.p.v > 1.5 && o.p.st === 2 && far < 34) { o.stepAt += o.p.v * dt; if (o.stepAt > 2) { o.stepAt = 0; const h = hear(o.p.x, o.p.z); footstep((1 - far / 34) * (o.p.v > 4 ? 1.5 : 0.7), h.pan); } }
    }
    for (const [id, o] of others.current) if (!game.others.has(id)) { o.gone += dt; if (o.f.doll) o.f.update(o.p, dt); if (o.gone > (o.f.doll ? 25 : 0.6)) { o.f.dispose(); others.current.delete(id); } }

    // ---- What happened since the last frame
    for (const e of happenings.splice(0)) {
      const o = others.current.get(e.id);
      if (e.t === 'shot' && e.id !== game.me && o) {
        const from = o.f.muzzle(new THREE.Vector3()), d = new THREE.Vector3(...(e.d as [number, number, number])).normalize(), h = hear(from.x, from.z);
        bang(GUNS[e.k].kind, h.d, h.pan);
        o.f.kicked = Math.min(1.5, o.f.kicked + 1);
        fx.flashes.push({ f: o.f, at: 0 });
        if (h.d < 220) tracerTo(from, d, Math.min(160, game.field!.clear(from.x, from.z, from.x + d.x * 60, from.z + d.z * 60) ? 120 : 30));
      } else if (e.t === 'shot' && e.id !== game.me) { const q = game.others.get(e.id)?.slice(-1)[0]; if (q) { const h = hear(q.x, q.z); bang(GUNS[e.k].kind, h.d, h.pan); } }
      if (e.t === 'hit') fleshHit(e.zone === 'head');
      if (e.t === 'ouch') { s.shake = Math.min(1.4, s.shake + 0.35); thud(); puff(new THREE.Vector3(s.x, s.y + 1.2, s.z), '#7c0d0d', 4, { speed: 0.9, size: 0.04 }); }
      if (e.t === 'kill') {
        const self = e.id === game.me, f = self ? me : o?.f;
        if (f && !f.doll) {
          const p = self ? mine : o!.p, away = new THREE.Vector3(p.x - (e.x ?? p.x), 0, p.z - (e.z ?? p.z));
          if (away.lengthSq() > 0.01) away.normalize(); else away.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
          const power = e.how === 'nade' ? 6 : GUNS[e.how]?.kind === 'shotgun' ? 4.2 : GUNS[e.how]?.kind === 'sniper' ? 3.4 : e.how === 'zone' || e.how === 'bleed' ? 0.5 : 2.1;
          f.fall(away.multiplyScalar(power).setY(e.how === 'nade' ? 3 : 0.5), new THREE.Vector3(self ? s.vx : o!.p.vx, 0, self ? s.vz : o!.p.vz), (x, z) => floorAt(x, z, p.y + 0.6));
          puff(new THREE.Vector3(p.x, p.y + 1.2, p.z), '#6d0a0a', 9, { speed: 1.2, size: 0.06 });
          if (self) { s.deathYaw = s.yaw; s.free = 0; s.freeP = 0; if (document.pointerLockElement && game.size === 'solo') document.exitPointerLock(); }
          if (!self) o!.gone = 0;
        }
      }
      if (e.t === 'nade') { const b = new THREE.Mesh(lootGeometry('nade'), gunMaterial()); b.position.set(e.x, e.y, e.z); world.add(b); fx.nades.set(e.id, { m: b, v: new THREE.Vector3(e.vx, e.vy, e.vz) }); }
      if (e.t === 'boom') { const n = fx.nades.get(e.id); n?.m.removeFromParent(); fx.nades.delete(e.id); const h = hear(e.x, e.z), at = new THREE.Vector3(e.x, e.y + 0.3, e.z); boomSound(h.d, h.pan); puff(at, '#ffb347', 12, { speed: 4, size: 0.5, grow: 2.5, life: 0.28, fall: 0 }); puff(at, '#3b3631', 30, { speed: 3.2, size: 0.7, grow: 2.2, life: 1.5, fall: -0.4, up: 0.6 }); puff(at, '#6b5b45', 20, { speed: 7, size: 0.09, life: 0.9, up: 1 }); s.shake = Math.min(2, s.shake + 14 / (h.d + 4)); }
    }

    // ---- Effects
    const o3 = new THREE.Object3D(), up = new THREE.Vector3();
    fx.tracers = fx.tracers.filter((t) => { t.at += dt * 420; return t.at < t.len; });
    fx.tracer.count = fx.tracers.length;
    fx.tracers.forEach((t, i) => { o3.position.copy(t.a).addScaledVector(t.d, t.at); o3.lookAt(up.copy(o3.position).add(t.d)); o3.scale.set(1, 1, Math.min(7, t.len - t.at)); o3.updateMatrix(); fx.tracer.setMatrixAt(i, o3.matrix); });
    fx.puffs = fx.puffs.filter((p) => { p.age += dt; p.v.y -= p.fall * dt; p.v.multiplyScalar(Math.exp(-1.6 * dt)); p.p.addScaledVector(p.v, dt); if (p.p.y < 0.02) { p.p.y = 0.02; p.v.set(0, 0, 0); } return p.age < p.life; });
    fx.puff.count = fx.puffs.length;
    const col = new THREE.Color();
    fx.puffs.forEach((p, i) => { const q = p.age / p.life; o3.position.copy(p.p); o3.rotation.set(0, i, 0); o3.scale.setScalar((p.size + p.grow * p.age) * (1 - q * q)); o3.updateMatrix(); fx.puff.setMatrixAt(i, o3.matrix); fx.puff.setColorAt(i, col.set(p.c)); });
    fx.flashes = fx.flashes.filter((f) => (f.at += dt) < 0.045).slice(-16);
    fx.flash.count = fx.flashes.length;
    fx.flashes.forEach((f, i) => { f.f.muzzle(o3.position); o3.rotation.set(Math.random() * 3, Math.random() * 3, 0); o3.scale.setScalar(0.7 + Math.random() * 1.1); o3.updateMatrix(); fx.flash.setMatrixAt(i, o3.matrix); });
    for (const q of [fx.tracer, fx.puff, fx.flash]) q.instanceMatrix.needsUpdate = true;
    if (fx.puff.instanceColor) fx.puff.instanceColor.needsUpdate = true;
    for (const n of fx.nades.values()) { n.v.y -= 14 * dt; const p = n.m.position; if (game.field!.solid(p.x + n.v.x * dt, p.z + n.v.z * dt) && p.y < 9) { n.v.x *= -0.35; n.v.z *= -0.35; } p.addScaledVector(n.v, dt); if (p.y < 0.08) { p.y = 0.08; n.v.y = Math.abs(n.v.y) * 0.3; n.v.x *= 0.6; n.v.z *= 0.6; } n.m.rotation.x += n.v.length() * dt * 2; }
    const [zx, zz, zr, nx, nz, nr] = game.zone;
    fx.wall.position.set(zx, 80, zz); fx.wall.scale.set(Math.max(0.5, zr), 160, Math.max(0.5, zr)); (fx.wall.material as THREE.ShaderMaterial).uniforms.t.value = clock.elapsedTime; (fx.wall.material as THREE.ShaderMaterial).uniforms.r.value = zr;
    fx.ring.position.set(nx, 0.12, nz); fx.ring.scale.setScalar(Math.max(1, nr));
    const pl = game.plane; fx.plane.visible = game.T < pl.len / pl.v + 6;
    if (fx.plane.visible) { const d = Math.max(0, s.T + 0.11 - 2) * pl.v; fx.plane.position.set(pl.x0 + pl.dx * d, pl.y + 2, pl.z0 + pl.dz * d); fx.plane.rotation.y = Math.atan2(-pl.dx, -pl.dz); fx.plane.children.forEach((c) => { if (c.name === 'prop') c.rotation.z += dt * 30; }); if (inPlane) { s.x = fx.plane.position.x; s.z = fx.plane.position.z; } }

    // ---- Loot lying near, death crates, airdrops
    const gr = ground.current;
    if (gr.version !== game.lootVersion || Math.hypot(gr.x - s.x, gr.z - s.z) > 6) {
      gr.version = game.lootVersion; gr.x = s.x; gr.z = s.z;
      const want = new Set<number>();
      if (s.y < 30) for (const l of game.loot.values()) if (Math.abs(l.x - s.x) < 52 && Math.abs(l.z - s.z) < 52) want.add(l.id);
      for (const [id, o] of gr.meshes) if (!want.has(id)) { o.removeFromParent(); gr.meshes.delete(id); }
      for (const id of want) if (!gr.meshes.has(id)) { const l = game.loot.get(id)!, q = new THREE.Mesh(lootGeometry(l.k), gunMaterial()); q.position.set(l.x, floorAt(l.x, l.z) + 0.02, l.z); q.rotation.y = (id * 2.4) % 6.28; world.add(q); gr.meshes.set(id, q); }
    }
    hands.pick = [];
    if (alive) { const near = [...game.loot.values()].map((l) => ({ l, d: Math.hypot(l.x - s.x, l.z - s.z) + Math.abs(wrap(Math.atan2(-(l.x - s.x), -(l.z - s.z)) - s.yaw)) * 0.45 })).filter((e) => Math.hypot(e.l.x - s.x, e.l.z - s.z) < 2.9).sort((a, b) => a.d - b.d); hands.pick = near.slice(0, 7).map((e) => e.l.id); }
    const show = (key: string, make: () => THREE.Object3D, x: number, y: number, z: number) => { let q = boxes.current.get(key); if (!q) { q = make(); boxes.current.set(key, q); world.add(q); } q.position.set(x, y, z); q.visible = Math.hypot(x - ride.x, z - ride.z) < 320; };
    for (const c of game.crates.values()) show(`c${c.id}`, () => { const q = new THREE.Group(), w = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.55).translate(0, 0.25, 0), new THREE.MeshStandardMaterial({ color: '#5b4a30', roughness: 0.9 })), glow = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 30, 6, 1, true).translate(0, 15, 0), new THREE.MeshBasicMaterial({ color: '#7dff9a', transparent: true, opacity: 0.16, depthWrite: false })); w.castShadow = true; q.add(w, glow); return q; }, c.x, floorAt(c.x, c.z), c.z);
    for (const [id, x, y, z] of game.drops) { show(`d${id}`, () => { const q = new THREE.Group(), w = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.3, 1.7).translate(0, 0.65, 0), new THREE.MeshStandardMaterial({ color: '#a32018', roughness: 0.6 })), top = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.2, 1.76).translate(0, 1.3, 0), new THREE.MeshStandardMaterial({ color: '#2c5fa8', roughness: 0.6 })); w.castShadow = true; q.add(w, top); return q; }, x, y, z); if (Math.random() < dt * 9) puff(new THREE.Vector3(x, y + 1.5, z), '#c2281e', 1, { speed: 0.5, size: 0.9, grow: 1.1, life: 3.6, fall: -2.2, up: 1 }); }

    // ---- Camera: moves with the body exactly, and only eases what should feel soft
    s.fov += (zoom - s.fov) * (1 - Math.exp(-14 * dt));
    if (Math.abs(cam.fov - s.fov) > 0.01) { cam.fov = s.fov; cam.updateProjectionMatrix(); }
    s.shake *= Math.exp(-9 * dt);
    const jolt = s.shake * 0.02, yaw = s.yaw + s.free, pitch = THREE.MathUtils.clamp(s.pitch + s.freeP, -1.4, 1.4);
    const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    if (dead) {
      // The camera drifts round the fallen body, then goes to a teammate who is still standing
      const w = eyeOn, since = now - game.diedAt;
      const c = w ? new THREE.Vector3(w.x, w.y + 1.4, w.z) : me.doll?.middle.clone() ?? new THREE.Vector3(s.x, 0.3, s.z);
      const a = w ? w.yaw + s.free : s.deathYaw + 0.6 + since * 0.14 + s.free, r = w ? 3.4 : Math.min(4.6, 2.4 + since * 0.45), h = w ? 0.9 - s.freeP * 2 : Math.min(2.6, 1 + since * 0.35);
      const at = c.clone().add(new THREE.Vector3(Math.sin(a) * r, h, Math.cos(a) * r));
      walls.near(c.x, c.z);
      const hit = walls.ray(c.x, c.z, Math.sin(a), Math.cos(a), r + 0.4);
      if (hit < r + 0.3) at.set(c.x + Math.sin(a) * Math.max(0.5, hit - 0.35), at.y, c.z + Math.cos(a) * Math.max(0.5, hit - 0.35));
      cam.position.lerp(at, since < 0.05 && !w ? 1 : 1 - Math.exp(-5 * dt));
      cam.lookAt(c);
      return;
    }
    if (inPlane) { const c = fx.plane.position; cam.position.copy(c).addScaledVector(dir, -38).add(new THREE.Vector3(0, 9, 0)); cam.lookAt(c); return; }
    const eye = EYE[down ? 2 : s.stance] - s.land * 0.16;
    s.eye += (eye - s.eye) * (1 - Math.exp(-11 * dt));
    const close = hands.firstPerson || hands.scoped;
    const head = new THREE.Vector3(s.x, s.y + s.eye, s.z);
    const wantDist = falling ? 7 : hands.aim ? 1.35 : down ? 2.3 : 2.5;
    s.dist += (wantDist - s.dist) * (1 - Math.exp(-10 * dt));
    if (close) cam.position.copy(head).addScaledVector(dir, 0.12);
    else {
      const sideWant = falling ? 0 : hands.aim ? 0.42 : 0.52;
      s.side += (sideWant - s.side) * (1 - Math.exp(-9 * dt));
      walls.near(s.x, s.z);
      // First out to the shoulder, then back: each stops at a wall
      const so = Math.min(s.side, Math.max(0.05, walls.ray(s.x, s.z, right.x, right.z, 1.2) - 0.25));
      const base = head.clone().addScaledVector(right, so).add(new THREE.Vector3(0, 0.16, 0)), fl = Math.hypot(dir.x, dir.z) || 1e-3;
      const room = s.y < 12 ? walls.ray(base.x, base.z, -dir.x / fl, -dir.z / fl, 9) / fl - 0.3 : 99;
      cam.position.copy(base).addScaledVector(dir, -Math.max(0.35, Math.min(s.dist, room)));
      cam.position.y = Math.max(cam.position.y, floorAt(cam.position.x, cam.position.z, s.y + 1) + 0.25);
    }
    const sway = hands.scoped ? 0.0022 * (s.stance ? 0.6 : 1) : 0, t = clock.elapsedTime;
    cam.rotation.set(pitch + Math.sin(t * 1.1) * sway + (Math.random() - 0.5) * jolt * calm, yaw + Math.cos(t * 0.8) * sway + (Math.random() - 0.5) * jolt * calm, 0, 'YXZ');
  });
  return null;
}

/** Mounted in the city once a match has been found */
export function RoyaleScene() {
  useEffect(() => { Object.assign(ride, { x: game.plane.x0 + game.plane.dx * game.plane.len * 0.1, z: game.plane.z0 + game.plane.dz * game.plane.len * 0.1, mounted: false }); }, []);
  return <Suspense fallback={null}><Play /></Suspense>;
}
