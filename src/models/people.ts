import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { fetchPacked } from '../world/valleyFormat';

/**
 * Realistic people with motion-captured movement, from Microsoft Rocketbox (MIT licence).
 * Everyone shares one skeleton, so any move works on any person. Models face +z with their feet at y = 0.
 */
const CAST = {
  uncle: 'm', kiran: 'm', hari: 'm', player: 'm', elder: 'm', student: 'm', police: 'm', soldier: 'm', boy: 'm',
  sita: 'f', gita: 'f', aama: 'f', maya: 'f', rekha: 'f'
} as const;
export type Who = keyof typeof CAST;
export const isWoman = (w: Who) => CAST[w] === 'f';
export const TOWNSFOLK: Who[] = ['hari', 'sita', 'uncle', 'maya', 'student', 'aama', 'kiran', 'gita', 'elder', 'rekha', 'boy'];
const WITH_HAIR = new Set<Who>(['kiran', 'hari', 'player', 'sita', 'gita', 'aama', 'maya', 'rekha']);

export type Move =
  | 'idle' | 'idle2' | 'look' | 'wait' | 'walk' | 'walk2' | 'stroll' | 'run' | 'sprint' | 'talk' | 'talk2' | 'talkBig' | 'angry' | 'nod' | 'listen'
  | 'shrug' | 'laugh' | 'present' | 'cheer' | 'clap' | 'wave' | 'phone' | 'take' | 'sit' | 'crouch' | 'dance' | 'photo' | 'door' | 'work' | 'drink'
  | 'fIdle' | 'fLook' | 'fWalk' | 'fWalk2' | 'fStroll' | 'fRun' | 'fTalk' | 'fNod' | 'fPhone' | 'fSit' | 'fDance' | 'limp';

const WOMEN: Partial<Record<Move, Move>> = { idle: 'fIdle', idle2: 'fIdle', look: 'fLook', wait: 'fLook', walk: 'fWalk', walk2: 'fWalk2', stroll: 'fStroll', run: 'fRun', talk: 'fTalk', nod: 'fNod', phone: 'fPhone', sit: 'fSit', dance: 'fDance' };
/** The women's version of a move, where there is one */
export const moveFor = (who: Who, m: Move): Move => (isWoman(who) && WOMEN[m]) || m;

interface Pack { bones: string[]; rest: number; clips: Record<string, { fps: number; frames: number; at: number; pace: number }>; data: Int16Array }
let pack: Pack | null = null;
let packLoad: Promise<void> | null = null;
const loadMoves = () => (packLoad ??= fetchPacked('/assets/people/moves.tile').then((r) => {
  if (!r) throw new Error('People moves are missing');
  const n = r.u32();
  const { buf, at } = r.rest();
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, at, n)));
  pack = { ...head, data: new Int16Array(buf, at + n) } as Pack;
}));
/** Metres per second at which a walking or running move matches the ground */
export const paceOf = (m: Move) => pack?.clips[m]?.pace || 1.2;
export const lengthOf = (m: Move) => { const c = pack?.clips[m]; return c ? (c.frames - 1) / c.fps : 1; };

const clips = new Map<string, THREE.AnimationClip>();
function clipFor(m: Move, scale: number) {
  const k = `${m}:${scale.toFixed(2)}`;
  let clip = clips.get(k);
  if (clip) return clip;
  const p = pack!;
  const c = p.clips[m];
  const B = p.bones.length;
  const times = Float32Array.from({ length: c.frames }, (_, f) => f / c.fps);
  const tracks: THREE.KeyframeTrack[] = p.bones.map((name, i) => {
    const v = new Float32Array(c.frames * 4);
    for (let f = 0; f < c.frames; f++) for (let q = 0; q < 4; q++) v[f * 4 + q] = p.data[c.at + (f * B + i) * 4 + q] / 32767;
    return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times as unknown as number[], v as unknown as number[]);
  });
  const o = c.at + c.frames * B * 4;
  const pos = Float32Array.from({ length: c.frames * 3 }, (_, i) => (p.data[o + i] / 100) * scale);
  tracks.push(new THREE.VectorKeyframeTrack(`${p.bones[0]}.position`, times as unknown as number[], pos as unknown as number[]));
  clip = new THREE.AnimationClip(k, -1, tracks);
  clips.set(k, clip);
  return clip;
}

interface Body { scene: THREE.Object3D; map: THREE.Texture; normal: THREE.Texture; hair?: THREE.Texture; hip: number }
const bodies = new Map<Who, Promise<Body>>();
const ready = new Map<Who, Body>();
const pictures = new THREE.TextureLoader();
const picture = async (f: string, srgb: boolean) => {
  const t = await pictures.loadAsync(`/assets/people/${f}`);
  t.flipY = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
export function loadPerson(who: Who): Promise<Body> {
  let b = bodies.get(who);
  if (!b) {
    b = Promise.all([new GLTFLoader().loadAsync(`/assets/people/${who}.glb`), picture(`${who}.jpg`, true), picture(`${who}_n.jpg`, false), WITH_HAIR.has(who) ? picture(`${who}_h.webp`, true) : undefined, loadMoves()]).then(([g, map, normal, hair]) => {
      g.scene.updateMatrixWorld(true);
      const hip = g.scene.getObjectByName('Bip01_Pelvis')!.getWorldPosition(new THREE.Vector3()).y;
      const body = { scene: g.scene, map, normal, hair, hip };
      ready.set(who, body);
      return body;
    });
    b.catch(() => bodies.delete(who));
    bodies.set(who, b);
  }
  return b;
}

export const isLoaded = (who: Who) => ready.has(who);

/** Clothes of one outfit in several colours; faces, hands and arms keep their own colour. */
function clothes(body: Body, dye: THREE.Color | null) {
  const m = new THREE.MeshStandardMaterial({ map: body.map, normalMap: body.normal, roughness: 0.82, metalness: 0 });
  m.normalScale.set(0.9, -0.9);
  const tint = { value: new THREE.Vector4(dye?.r ?? 0, dye?.g ?? 0, dye?.b ?? 0, dye ? 1 : 0) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.dye = tint;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 dye;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float cloth = step(vMapUv.x, .5);
        float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
        float skinTone = smoothstep(.06, .16, diffuseColor.r - diffuseColor.b) * smoothstep(-.02, .05, diffuseColor.r - diffuseColor.g) * smoothstep(.08, .18, lum);
        cloth *= 1. - skinTone;
        diffuseColor.rgb = mix(diffuseColor.rgb, dye.rgb * (lum * 2.1 + .03), cloth * dye.a * .85);
        // Skin is a little warmer and darker than in the studio scans
        diffuseColor.rgb *= mix(vec3(.9, .8, .7), vec3(1.), cloth);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.58, .9, cloth);');
  };
  m.customProgramCacheKey = () => 'person';
  return m;
}
const DYES = [null, '#7d2230', '#274a6b', '#3d5b3a', '#8a6a2e', '#4a3a5e', '#8f8a80', '#20262c'].map((c) => (c ? new THREE.Color(c) : null));
const materials = new Map<string, THREE.Material[]>();
function dressed(who: Who, body: Body, outfit: number, own?: string) {
  const k = `${who}:${own ?? outfit % DYES.length}`;
  let m = materials.get(k);
  if (!m) {
    m = [clothes(body, own ? new THREE.Color(own) : DYES[outfit % DYES.length])];
    if (body.hair) m.push(new THREE.MeshStandardMaterial({ map: body.hair, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, color: '#8a7a70' }));
    materials.set(k, m);
  }
  return m;
}

let topiGeo: THREE.BufferGeometry | null = null;
let topiMat: THREE.Material | null = null;
/** Dhaka topi, the national cap: woven diamonds in red, black and cream, taller at the back */
function topi() {
  if (!topiGeo) {
    topiGeo = new THREE.CylinderGeometry(8.9, 10.4, 9.5, 28, 3, false);
    const p = topiGeo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.74); p.setY(i, p.getY(i) + Math.sin((p.getX(i) + 9) * 0.17) * 1.6 + p.getZ(i) * -0.12); }
    topiGeo.computeVertexNormals();
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#7d1a20'; x.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 32; i++) for (let j = 0; j < 8; j++) {
      x.fillStyle = ['#b8a98c', '#1d1a1c', '#a8541f', '#16120f', '#244a39'][(i * 3 + j * 2) % 5];
      x.beginPath(); x.moveTo(i * 8 + 4, j * 8); x.lineTo(i * 8 + 7.4, j * 8 + 4); x.lineTo(i * 8 + 4, j * 8 + 8); x.lineTo(i * 8 + 0.6, j * 8 + 4); x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    topiMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
  }
  const m = new THREE.Mesh(topiGeo, topiMat!);
  m.castShadow = true;
  return m;
}

export interface PersonOptions { outfit?: number; cap?: boolean; height?: number; shadow?: boolean; /** A colour of their own for the clothes */ dye?: string }

export class Person {
  readonly group = new THREE.Group();
  readonly bones: Record<string, THREE.Bone> = {};
  readonly mixer: THREE.AnimationMixer;
  /** Skeleton and skin, below the group that places them */
  readonly model: THREE.Object3D;
  private actions = new Map<Move, THREE.AnimationAction>();
  private now: THREE.AnimationAction | null = null;
  private scale: number;
  private then: (() => void) | null = null;
  private skin: THREE.Mesh | null = null;
  move: Move = 'idle';

  constructor(readonly who: Who, o: PersonOptions = {}) {
    const body = ready.get(who);
    if (!body) throw new Error(`${who} has not been loaded`);
    const model = cloneSkinned(body.scene);
    this.model = model;
    const mats = dressed(who, body, o.outfit ?? 0, o.dye);
    model.traverse((n) => {
      if ((n as THREE.Bone).isBone) { this.bones[n.name.replace(/^Bip01_?/, '') || 'Root'] = n as THREE.Bone; return; }
      const m = n as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      m.material = m.name === 'hair' ? mats[1] : mats[0];
      if (m.name !== 'hair') this.skin = m;
      m.castShadow = o.shadow !== false && m.name !== 'hair';
      m.receiveShadow = true;
      m.frustumCulled = false;
    });
    this.scale = body.hip / pack!.rest;
    this.group.add(model);
    if (o.height) this.group.scale.setScalar(o.height);
    if (o.cap) {
      const c = topi();
      c.scale.setScalar(0.01);
      this.attach('Head', c, new THREE.Vector3(0, 0.195, -0.012));
    }
    this.mixer = new THREE.AnimationMixer(model);
    this.mixer.addEventListener('finished', () => { const f = this.then; this.then = null; f?.(); });
  }

  /** Fix something to a bone, placed in metres with y up and z forward from it. Call before the first move. */
  attach(bone: string, o: THREE.Object3D, offset: THREE.Vector3) {
    const b = this.bones[bone];
    this.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(this.group.matrixWorld);
    const at = b.getWorldPosition(new THREE.Vector3()).applyMatrix4(new THREE.Matrix4().copy(this.group.matrixWorld).invert()).add(offset);
    o.updateMatrix();
    const m = inv.multiply(new THREE.Matrix4().makeTranslation(at.x, at.y, at.z)).multiply(new THREE.Matrix4().makeScale(o.scale.x, o.scale.y, o.scale.z));
    m.decompose(o.position, o.quaternion, o.scale);
    b.add(o);
  }
  /** Put something in the right hand */
  hold(o: THREE.Object3D) {
    const b = this.bones.R_Hand;
    const g = new THREE.Group();
    g.scale.setScalar(100);
    g.position.set(9, 2.5, 0);
    g.add(o);
    b.add(g);
  }
  shadows(on: boolean) { if (this.skin && this.skin.castShadow !== on) this.skin.castShadow = on; }

  private action(m: Move) {
    let a = this.actions.get(m);
    if (!a) { a = this.mixer.clipAction(clipFor(m, this.scale)); this.actions.set(m, a); }
    return a;
  }

  /** Blend into a move. With `once`, it plays a single time and then calls `then`. */
  play(move: Move, o: { fade?: number; once?: boolean; speed?: number; from?: number; then?: () => void } = {}) {
    const m = moveFor(this.who, move);
    const a = this.action(m);
    a.timeScale = o.speed ?? 1;
    if (a === this.now && !o.once) return a;
    a.reset();
    a.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = !!o.once;
    a.timeScale = o.speed ?? 1;
    if (o.from) a.time = o.from % a.getClip().duration;
    a.play();
    const fade = o.fade ?? 0.25;
    if (this.now && this.now !== a && fade) a.crossFadeFrom(this.now, fade, false);
    else this.now?.stop();
    this.now = a;
    this.move = m;
    this.then = o.then ?? null;
    return a;
  }
  speed(v: number) { if (this.now) this.now.timeScale = v; }
  update(dt: number) { this.mixer.update(dt); }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }
}

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
/** Turn `bone` so that `child` lies in world direction `dir` */
export function aimBone(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3) {
  bone.updateWorldMatrix(true, true);
  bone.getWorldPosition(va);
  child.getWorldPosition(vb);
  qa.setFromUnitVectors(vb.sub(va).normalize(), dir.clone().normalize());
  bone.getWorldQuaternion(qb);
  qa.multiply(qb);
  bone.parent!.getWorldQuaternion(qb).invert();
  bone.quaternion.copy(qb.multiply(qa));
  bone.updateWorldMatrix(false, true);
}
/** Put the end of an arm or leg on `target` (world), with the joint bending towards `pole`. `k` blends it in. */
export function reachFor(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3, k = 1) {
  upper.updateWorldMatrix(true, true);
  const s = upper.getWorldPosition(new THREE.Vector3());
  const m = lower.getWorldPosition(new THREE.Vector3());
  const e = end.getWorldPosition(new THREE.Vector3());
  const goal = k < 1 ? e.clone().lerp(target, k) : target;
  const a = s.distanceTo(m);
  const b = m.distanceTo(e);
  const to = goal.clone().sub(s);
  const d = Math.min(to.length(), (a + b) * 0.995);
  to.normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  const side = pole.clone().addScaledVector(to, -pole.dot(to)).normalize();
  const joint = s.clone().addScaledVector(to, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
  if (k < 1) joint.lerpVectors(m, joint, k);
  aimBone(upper, lower, joint.sub(s));
  lower.getWorldPosition(vb);
  aimBone(lower, end, s.addScaledVector(to, d).sub(vb));
}
