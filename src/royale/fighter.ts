import * as THREE from 'three';
import { aimBone, Move, paceOf, Person, reachFor, Who } from '../models/people';
import { gunGeometry, gunMaterial, lootGeometry } from './guns';
import { Ragdoll } from './ragdoll';

/** Everything the body needs to know to move naturally */
export interface Pose {
  x: number; y: number; z: number; yaw: number; pitch: number;
  /** Speed over the ground, and its direction relative to the way the body faces (0 ahead, PI/2 left) */
  v: number; dir: number;
  stance: number; st: number; aim: boolean; reloading: boolean; busy: boolean;
  gun: string; scope: number; helm: number; vest: number; bag: number; air: boolean;
}
const UP = new THREE.Vector3(0, 1, 0), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Turns a bone about the vertical, whatever pose it is in */
function twist(b: THREE.Object3D, angle: number) {
  b.parent!.getWorldQuaternion(q1);
  q2.setFromAxisAngle(v1.copy(UP).applyQuaternion(q1.invert()), angle);
  b.quaternion.premultiply(q2);
  b.updateWorldMatrix(false, true);
}

/** The backpack from the ground, stood up and strapped on, one shape for each level */
const bagGeo = (lv: number) => lootGeometry(`bag${lv}`).clone().scale(0.72, 0.72, 0.72).rotateX(-Math.PI / 2).translate(0, 0.02, 0.06);
const bagGeos: THREE.BufferGeometry[] = [];
const chuteGeo = (() => {
  // A square canopy of seven cells, curved across
  const g = new THREE.BoxGeometry(7.4, 0.3, 2.7, 14, 1, 3), p = g.attributes.position, c = new Float32Array(p.count * 3), a = new THREE.Color('#b8862b'), b = new THREE.Color('#3a4630');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) - (x * x) * 0.085 + Math.abs(Math.sin((x / 7.4) * Math.PI * 7)) * 0.16 + 6.9); (Math.abs(Math.round((x / 7.4) * 7)) % 2 ? a : b).toArray(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
})();
const chuteMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
const lineGeo = (() => { const g = new THREE.BufferGeometry(), v: number[] = []; for (const s of [-1, 1]) for (const x of [1, 2.3, 3.5]) for (const z of [-1.1, 1.1]) v.push(s * 0.2, 1.55, 0, s * x, 6.85 - x * x * 0.085, z); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g; })();
const lineMat = new THREE.LineBasicMaterial({ color: '#20221f' });

export class Fighter {
  readonly person: Person;
  readonly root = new THREE.Group();
  private gun = new THREE.Mesh(undefined, gunMaterial());
  private bag = new THREE.Mesh(undefined, gunMaterial());
  private chute = new THREE.Group();
  private s = { yaw: 0, legs: 0, up: 0, kick: 0, bend: 0, back: 1, moving: false, lie: 0 };
  doll: Ragdoll | null = null;
  kicked = 0;

  constructor(readonly who: Who, dye: string) {
    this.person = new Person(who, { dye });
    this.person.attach('Spine2', this.bag, new THREE.Vector3(0, 0.02, -0.21));
    this.gun.castShadow = this.bag.castShadow = true;
    this.chute.add(new THREE.Mesh(chuteGeo, chuteMat), new THREE.LineSegments(lineGeo, lineMat));
    this.chute.visible = false;
    this.root.add(this.person.group, this.gun, this.chute);
  }
  fall(push: THREE.Vector3, carried: THREE.Vector3, ground: (x: number, z: number) => number) {
    this.chute.visible = false;
    this.doll = new Ragdoll(this.person, push, carried, ground);
    this.gun.visible = false;
  }
  rise() { this.doll = null; this.gun.visible = true; }

  update(p: Pose, dt: number) {
    if (this.doll) { this.doll.step(dt); return; }
    const { person, s } = this, b = person.bones;
    const flying = p.st === 1, down = p.st === 3;
    // ---- Legs: pick the move for the speed, and turn the hips towards where the feet are going
    const pace = p.v;
    s.moving = s.moving ? pace > 0.25 : pace > 0.5;
    let move: Move = 'idle', rate = 1, legs = 0;
    if (flying) { move = 'sprint'; rate = 0.12; } else if (down) { move = 'crouch'; rate = 0.6; } else if (s.moving) {
      const behind = Math.abs(p.dir) > 1.9;
      legs = behind ? wrap(p.dir - Math.PI) : p.dir;
      move = pace > 5.2 && !behind ? 'sprint' : pace > 2.5 ? 'run' : 'walk';
      rate = THREE.MathUtils.clamp(pace / paceOf(move), 0.65, 1.75) * (behind ? -1 : 1);
    } else if (p.stance) move = 'crouch'; else if (p.air) { move = 'sprint'; rate = 0.2; }
    s.legs = wrap(s.legs + wrap(legs - s.legs) * (1 - Math.exp(-11 * dt)));
    person.play(move, { fade: 0.18, speed: rate });
    person.speed(rate);
    person.update(dt);
    // Crouched walking: hips low, back bent
    const low = p.stance && s.moving && !flying ? 1 : 0;
    s.bend += (low - s.bend) * (1 - Math.exp(-10 * dt));
    person.group.position.set(p.x, p.y - s.bend * 0.3, p.z);
    person.group.rotation.set(0, p.yaw + Math.PI + s.legs, 0);
    if (flying) { const dive = p.y > 78 ? 1 : 0; s.lie += (dive - s.lie) * (1 - Math.exp(-5 * dt)); person.group.rotation.x = s.lie * 1.25; if (s.lie > 0.05) person.group.position.y += s.lie * 0.6; } else s.lie = 0;
    person.group.updateMatrixWorld(true);
    if (s.bend > 0.01) for (const [side, x] of [['L', 1], ['R', -1]] as const) { const foot = b[`${side}_Foot`].getWorldPosition(new THREE.Vector3()); foot.y = Math.max(p.y + 0.09, foot.y + s.bend * 0.3); reachFor(b[`${side}_Thigh`], b[`${side}_Calf`], b[`${side}_Foot`], foot, v2.set(Math.sin(person.group.rotation.y) + x * 0.15, 0.2, Math.cos(person.group.rotation.y)), s.bend); }
    // The chest keeps facing where the gun points
    for (const [n, k] of [['Spine1', 0.45], ['Spine2', 0.4], ['Neck', 0.15]] as const) twist(b[n], -s.legs * k);

    // ---- Parachute, bag, helmet weight
    this.chute.visible = flying && p.y <= 78 && p.y > 0.3;
    if (this.chute.visible) { this.chute.position.set(p.x, p.y, p.z); this.chute.rotation.set(0, p.yaw + Math.PI, Math.sin(performance.now() / 900) * 0.05); }
    this.bag.visible = p.bag > 0;
    if (p.bag) this.bag.geometry = bagGeos[p.bag] ??= bagGeo(p.bag);

    // ---- Arms
    const face = p.yaw + Math.PI;
    const world = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(p.x + Math.cos(face) * x + Math.sin(face) * z, y, p.z - Math.sin(face) * x + Math.cos(face) * z);
    const pole = (x: number, y: number, z: number) => new THREE.Vector3(Math.cos(face) * x + Math.sin(face) * z, y, -Math.sin(face) * x + Math.cos(face) * z);
    if (flying) {
      this.gun.visible = false;
      const wide = s.lie > 0.5;
      for (const [side, x] of [['L', 1], ['R', -1]] as const) { const sh = b[`${side}_UpperArm`].getWorldPosition(new THREE.Vector3()); reachFor(b[`${side}_UpperArm`], b[`${side}_Forearm`], b[`${side}_Hand`], sh.add(pole(x * (wide ? 0.45 : 0.12), wide ? 0.1 : 0.48, wide ? 0.25 : 0.1)), pole(x, -0.4, -0.2)); }
      return;
    }
    if (down) {
      // One hand on the wound, the other on the ground
      this.gun.visible = false;
      for (const n of ['Spine1', 'Spine2'] as const) { const bone = b[n], child = b[n === 'Spine1' ? 'Spine2' : 'Neck']; aimBone(bone, child, pole(0, 1, 0.75 + Math.sin(performance.now() / 500) * 0.05)); }
      reachFor(b.R_UpperArm, b.R_Forearm, b.R_Hand, world(0.02, p.y + 0.62, 0.34, v1), pole(-1, -0.4, 0));
      reachFor(b.L_UpperArm, b.L_Forearm, b.L_Hand, world(0.34, p.y + 0.12, 0.5, v1), pole(1, 0.2, -0.3));
      return;
    }
    if (p.busy || !p.gun) { this.gun.visible = false; return; }
    this.gun.visible = true;
    const g = gunGeometry(p.gun, p.scope);
    if (this.gun.geometry !== g) this.gun.geometry = g;
    const sprint = pace > 5.2, pistol = p.gun === 'p92';
    s.up += ((p.aim ? 1 : sprint || p.reloading ? 0 : 0.72) - s.up) * (1 - Math.exp(-12 * dt));
    this.kicked *= Math.exp(-14 * dt);
    const chest = b.Spine2.getWorldPosition(v1).y, u = s.up, reload = p.reloading ? Math.sin(performance.now() / 260) * 0.05 : 0;
    const gx = pistol ? -0.06 : -0.13 - 0.02 * u, gy = chest - 0.14 + 0.2 * u + reload, gz = (pistol ? 0.42 : 0.2) + 0.1 * u - this.kicked * 0.07;
    world(gx, gy, gz, this.gun.position);
    this.gun.rotation.set((1 - u) * 0.5 - p.pitch * u - this.kicked * 0.05, face + (1 - u) * 0.62, 0, 'YXZ');
    this.gun.updateMatrixWorld(true);
    reachFor(b.R_UpperArm, b.R_Forearm, b.R_Hand, this.gun.localToWorld(new THREE.Vector3(-0.02, 0, -0.085)), pole(-0.7, -1, -0.2));
    reachFor(b.L_UpperArm, b.L_Forearm, b.L_Hand, this.gun.localToWorld(pistol ? new THREE.Vector3(0.05, -0.02, -0.06) : p.reloading ? new THREE.Vector3(0.05, -0.1, 0.1) : new THREE.Vector3(0.035, 0.012, 0.2)), pole(0.5, -1, 0));
    // Head follows the aim up and down
    aimBone(b.Neck, b.Head, pole(0, 1, 0.12 - p.pitch * 0.35));
  }
  muzzle(out: THREE.Vector3) { return this.gun.visible ? this.gun.localToWorld(out.set(0, 0.078, 0.75)) : this.person.bones.Spine2.getWorldPosition(out); }
  dispose() { this.person.dispose(); this.root.removeFromParent(); }
}
