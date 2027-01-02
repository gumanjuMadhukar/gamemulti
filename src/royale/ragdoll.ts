import * as THREE from 'three';
import { aimBone, Person } from '../models/people';

const JOINTS = ['Pelvis', 'Neck', 'Head', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot'] as const;
const [PEL, NECK, HEAD, LA, LE, LH, RA, RE, RH, LT, LK, LF, RT, RK, RF] = JOINTS.map((_, i) => i);
/** Joints held at a fixed distance: bones, and braces that keep chest and hips in shape */
const RODS: [number, number, number][] = [[NECK, HEAD, 1], [NECK, LA, 1], [NECK, RA, 1], [LA, RA, 1], [LA, LE, 1], [LE, LH, 1], [RA, RE, 1], [RE, RH, 1], [PEL, LT, 1], [PEL, RT, 1], [LT, RT, 1], [LT, LK, 1], [LK, LF, 1], [RT, RK, 1], [RK, RF, 1], [PEL, NECK, 1], [LA, LT, 0.7], [RA, RT, 0.7], [LA, RT, 0.7], [RA, LT, 0.7], [HEAD, LA, 0.35], [HEAD, RA, 0.35]];
/** Joints that may come no closer than this share of their distance when upright: knees and elbows do not fold flat */
const GAPS: [number, number, number][] = [[LT, LF, 0.5], [RT, RF, 0.5], [LA, LH, 0.4], [RA, RH, 0.4], [HEAD, PEL, 0.75], [LK, RK, 0.6], [LF, RF, 0.5], [LH, PEL, 0.3], [RH, PEL, 0.3]];
const THICK = [0.11, 0.1, 0.11, 0.09, 0.06, 0.05, 0.09, 0.06, 0.05, 0.1, 0.07, 0.06, 0.1, 0.07, 0.06];

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion();

/** Lets go of a body: from now on weight, momentum and the ground decide how it lies */
export class Ragdoll {
  private at: THREE.Vector3[];
  private was: THREE.Vector3[];
  private rods: [number, number, number, number][];
  private gaps: [number, number, number][];
  private base: THREE.Quaternion;
  private root: THREE.Quaternion;
  private still = 0;
  constructor(private p: Person, push: THREE.Vector3, carried: THREE.Vector3, private ground: (x: number, z: number) => number) {
    p.group.updateMatrixWorld(true);
    this.at = JOINTS.map((j) => p.bones[j].getWorldPosition(new THREE.Vector3()));
    const dt = 1 / 60;
    this.was = this.at.map((v, i) => {
      // A hit lands on the upper body; the legs give way under it
      const k = [0.5, 1, 1.25, 1, 0.9, 0.8, 1, 0.9, 0.8, 0.3, 0.1, 0, 0.3, 0.15, 0][i];
      return v.clone().addScaledVector(carried, -dt).addScaledVector(push, -dt * k).add(new THREE.Vector3((Math.random() - 0.5) * 0.008, 0, (Math.random() - 0.5) * 0.008));
    });
    this.rods = RODS.map(([i, j, s]) => [i, j, this.at[i].distanceTo(this.at[j]), s]);
    this.gaps = GAPS.map(([i, j, s]) => [i, j, this.at[i].distanceTo(this.at[j]) * s]);
    this.base = this.frame(new THREE.Quaternion()).invert();
    this.root = p.bones.Root.getWorldQuaternion(new THREE.Quaternion());
  }
  /** Which way the hips face, from the two hip joints and the line of the back */
  private frame(out: THREE.Quaternion) {
    a.subVectors(this.at[LT], this.at[RT]).normalize();
    b.subVectors(this.at[NECK], this.at[PEL]).normalize();
    c.crossVectors(a, b).normalize();
    b.crossVectors(c, a);
    return out.setFromRotationMatrix(m.makeBasis(a, b, c));
  }
  step(raw: number) {
    if (this.still > 1.2) return;
    const n = Math.max(1, Math.round(Math.min(raw, 0.05) * 60));
    let moved = 0;
    for (let s = 0; s < n; s++) {
      this.at.forEach((v, i) => {
        const o = this.was[i], floor = this.ground(v.x, v.z) + THICK[i], low = v.y < floor + 0.02, k = low ? 0.72 : 0.992;
        a.subVectors(v, o).multiplyScalar(k);
        o.copy(v);
        v.add(a);
        v.y -= 9.8 / 3600;
        moved = Math.max(moved, a.lengthSq());
      });
      for (let it = 0; it < 9; it++) {
        for (const [i, j, len, stiff] of this.rods) { const A = this.at[i], B = this.at[j]; a.subVectors(B, A); const d = a.length() || 1; a.multiplyScalar(((d - len) / d) * 0.5 * stiff); A.add(a); B.sub(a); }
        for (const [i, j, len] of this.gaps) { const A = this.at[i], B = this.at[j]; a.subVectors(B, A); const d = a.length() || 1; if (d < len) { a.multiplyScalar(((d - len) / d) * 0.5); A.add(a); B.sub(a); } }
        this.at.forEach((v, i) => { const floor = this.ground(v.x, v.z) + THICK[i]; if (v.y < floor) v.y = floor; });
      }
    }
    this.still = moved < 2e-6 ? this.still + raw : 0;
    this.pose();
  }
  private pose() {
    const { bones } = this.p, root = bones.Root;
    q.copy(this.frame(q)).multiply(this.base).multiply(this.root);
    const up = root.parent!;
    up.updateWorldMatrix(true, false);
    root.quaternion.copy(up.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
    root.position.copy(up.worldToLocal(c.copy(this.at[PEL])));
    root.updateWorldMatrix(false, true);
    const turn = (from: string, to: string, i: number, j: number) => aimBone(bones[from], bones[to], new THREE.Vector3().subVectors(this.at[j], this.at[i]));
    turn('Neck', 'Head', NECK, HEAD);
    for (const [s, i, j, k, t, u, v] of [['L', LA, LE, LH, LT, LK, LF], ['R', RA, RE, RH, RT, RK, RF]] as const) {
      turn(`${s}_UpperArm`, `${s}_Forearm`, i, j);
      turn(`${s}_Forearm`, `${s}_Hand`, j, k);
      turn(`${s}_Thigh`, `${s}_Calf`, t, u);
      turn(`${s}_Calf`, `${s}_Foot`, u, v);
    }
  }
  get middle() { return this.at[PEL]; }
}
