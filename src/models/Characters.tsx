import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const RIDER_URL = '/assets/soldier.glb';
const LOCAL_URL = '/assets/michelle.glb';

type Bones = Record<string, THREE.Bone>;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Short bone names ("Hips", "LeftArm") for any Mixamo rig */
function boneMap(root: THREE.Object3D): Bones {
  const out: Bones = {};
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) out[o.name.replace(/^mixamorig:?/, '')] = o as THREE.Bone;
  });
  return out;
}

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();

/** Rotate `bone` so that its `child` lies in direction `dir` (model space, root at identity). */
function aim(bone: THREE.Bone | undefined, child: THREE.Bone | undefined, dir: THREE.Vector3) {
  if (!bone || !child) return;
  bone.updateWorldMatrix(true, true);
  bone.getWorldPosition(va);
  child.getWorldPosition(vb);
  qa.setFromUnitVectors(vb.sub(va).normalize(), dir.clone().normalize());
  bone.getWorldQuaternion(qb);
  qa.multiply(qb);
  bone.parent!.getWorldQuaternion(qb).invert();
  bone.quaternion.copy(qb.multiply(qa));
}

/** Two-bone IK: put the end of a limb on `target`, bending the joint towards `pole`. */
function reach(upper: THREE.Bone, lower: THREE.Bone, end: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3) {
  upper.updateWorldMatrix(true, true);
  const s = upper.getWorldPosition(new THREE.Vector3());
  const m = lower.getWorldPosition(new THREE.Vector3());
  const e = end.getWorldPosition(new THREE.Vector3());
  const a = s.distanceTo(m);
  const b = m.distanceTo(e);
  const to = target.clone().sub(s);
  const d = Math.min(to.length(), (a + b) * 0.995);
  to.normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  const side = pole.clone().addScaledVector(to, -pole.dot(to)).normalize();
  const joint = s.clone().addScaledVector(to, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
  aim(upper, lower, joint.clone().sub(s));
  aim(lower, end, s.clone().addScaledVector(to, d).sub(joint));
}

type Pose = Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>;
const capture = (b: Bones): Pose => new Map(Object.entries(b).map(([k, o]) => [k, { q: o.quaternion.clone(), p: o.position.clone() }]));

/** Seated, kicking and punching poses are solved once against the motorcycle's grips and pegs. */
function solveRide(template: THREE.Object3D, tpose: THREE.AnimationClip, attack: '' | 'punch' | 'kick'): Pose {
  const m = cloneSkinned(template);
  m.position.set(0, 0, 0);
  m.rotation.set(0, 0, 0);
  const mixer = new THREE.AnimationMixer(m);
  mixer.clipAction(tpose).play();
  mixer.setTime(0);
  const b = boneMap(m);
  m.updateMatrixWorld(true);
  const hips = b.Hips;
  hips.position.copy(hips.parent!.worldToLocal(V(0, 0.93, 0.26)));
  aim(b.Spine, b.Spine1, V(0, 1, -0.2));
  aim(b.Spine1, b.Spine2, V(0, 1, -0.36));
  aim(b.Spine2, b.Neck, V(0, 1, -0.42));
  aim(b.Neck, b.Head, V(0, 1, -0.25));
  aim(b.Head, b.HeadTop_End, V(0, 1, 0.02));
  for (const [side, sx] of [['Left', -1], ['Right', 1]] as const) {
    const S = (n: string) => b[side + n];
    const striking = side === 'Right' ? attack : '';
    if (striking === 'punch') reach(S('Arm'), S('ForeArm'), S('Hand'), V(0.8, 1.35, -0.3), V(0.2, -1, 0.2));
    else reach(S('Arm'), S('ForeArm'), S('Hand'), V(sx * 0.33, 1.13, -0.16), V(sx * 1, -0.75, 0.35));
    if (striking === 'kick') reach(S('UpLeg'), S('Leg'), S('Foot'), V(0.88, 0.78, 0.05), V(0, 0.4, -1));
    else reach(S('UpLeg'), S('Leg'), S('Foot'), V(sx * 0.2, 0.42, 0.18), V(sx * 0.22, 0.25, -1));
    aim(S('Foot'), S('ToeBase'), striking === 'kick' ? V(0.7, 0.6, -0.4) : V(sx * 0.1, -0.22, -1));
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
      aim(S('Hand' + f + '1'), S('Hand' + f + '2'), V(0, -0.35, -1));
      aim(S('Hand' + f + '2'), S('Hand' + f + '3'), V(0, -1, -0.1));
      aim(S('Hand' + f + '3'), S('Hand' + f + '4'), V(0, -0.4, 1));
    }
  }
  return capture(b);
}

const rideCache = new Map<string, Pose>();

/** Rigged motorcyclist in armoured riding gear. Origin sits 0.72 m above the ground, facing -z. */
export function NepaliRider({
  speedRef, mountedRef, waveRef, attackRef, color = '#7f1d1d'
}: {
  speedRef: React.MutableRefObject<number>;
  mountedRef: React.MutableRefObject<boolean>;
  waveRef: React.MutableRefObject<number>;
  attackRef?: React.MutableRefObject<'' | 'punch' | 'kick'>;
  color?: string;
}) {
  const { scene, animations } = useGLTF(RIDER_URL);
  const rig = useMemo(() => {
    const model = cloneSkinned(scene);
    const tint = new THREE.Color(color).lerp(new THREE.Color('#8d8d8d'), 0.12);
    const visors: THREE.Mesh[] = [];
    model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      if (/visor/i.test(mesh.name)) {
        mat.color.set('#0b0d10');
        mat.roughness = 0.08;
        mat.metalness = 0.7;
        visors.push(mesh);
      } else {
        // The source texture is skin-toned armour; keep only its light and dark, then dye it like fabric
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.dye = { value: tint };
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 dye;')
            .replace('#include <map_fragment>', `#include <map_fragment>
              float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
              diffuseColor.rgb = mix(vec3(.012), dye, smoothstep(.03, .42, lum)) * mix(.55, 1.25, smoothstep(.1, .7, lum));`);
        };
        mat.roughness = 0.72;
        mat.metalness = 0.05;
      }
      mesh.material = mat;
    });
    const mixer = new THREE.AnimationMixer(model);
    const act = Object.fromEntries(['Idle', 'Walk', 'Run'].map((n) => {
      const a = mixer.clipAction(animations.find((c) => c.name === n)!);
      a.play();
      a.setEffectiveWeight(n === 'Idle' ? 1 : 0);
      return [n, a];
    }));
    return { model, mixer, act, bones: boneMap(model) };
  }, [scene, animations, color]);

  const poses = useMemo(() => {
    const tpose = animations.find((c) => c.name === 'TPose')!;
    return Object.fromEntries((['', 'punch', 'kick'] as const).map((k) => {
      if (!rideCache.has(k)) rideCache.set(k, solveRide(scene, tpose, k));
      return [k, rideCache.get(k)!];
    }));
  }, [scene, animations]);

  useEffect(() => {
    Object.values(rig.act).forEach((a) => a.play());
    return () => { rig.mixer.stopAllAction(); };
  }, [rig]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const { bones, mixer, act } = rig;
    const atk = attackRef?.current || '';
    if (mountedRef.current) {
      const pose = poses[atk];
      const k = 1 - Math.exp(-16 * dt);
      for (const name in bones) {
        const t = pose.get(name);
        if (!t) continue;
        bones[name].quaternion.slerp(t.q, k);
        bones[name].position.lerp(t.p, k);
      }
      return;
    }
    const v = Math.abs(speedRef.current);
    const run = THREE.MathUtils.clamp((v - 3.6) / 2, 0, 1);
    const walk = THREE.MathUtils.clamp(v / 1.2, 0, 1) * (1 - run);
    const ease = 1 - Math.exp(-10 * dt);
    const w: Record<string, number> = { Idle: 1 - walk - run, Walk: walk, Run: run };
    for (const n in act) act[n].setEffectiveWeight(THREE.MathUtils.lerp(act[n].getEffectiveWeight(), w[n], ease));
    act.Walk.timeScale = Math.sign(speedRef.current || 1) * Math.max(0.7, v / 1.9);
    act.Run.timeScale = Math.max(0.7, v / 5.4);
    mixer.update(dt);

    const { RightArm, RightForeArm, RightHand, RightUpLeg, RightLeg, RightFoot, Spine } = bones;
    if (waveRef.current > 0 || atk) {
      // Offsets are in the rider's own space, then turned to face the way the rider is heading
      rig.model.getWorldQuaternion(qa);
      const heading = qa.clone();
      const at = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(heading);
      const from = (o: THREE.Bone, x: number, y: number, z: number) => o.getWorldPosition(new THREE.Vector3()).add(at(x, y, z));
      if (atk === 'kick') reach(RightUpLeg, RightLeg, RightFoot, from(RightUpLeg, 0.05, 0.05, -0.85), at(0, 1, -0.2));
      else if (atk === 'punch') reach(RightArm, RightForeArm, RightHand, from(RightArm, -0.12, 0.02, -0.46), at(0.4, -1, 0));
      else {
        Spine.rotateX(-0.12);
        reach(RightArm, RightForeArm, RightHand, from(RightArm, -0.08, 0.2 + Math.sin(state.clock.elapsedTime * 9) * 0.04, -0.28), at(1, -0.6, 0));
      }
    }
  });

  return (
    <group position={[0, -0.72, 0]}>
      <primitive object={rig.model} />
    </group>
  );
}

/** Re-express the rider rig's clips on the civilian rig, matching world-space motion from T-pose to T-pose. */
function retarget(src: THREE.Object3D, srcAnims: THREE.AnimationClip[], dst: THREE.Object3D, dstAnims: THREE.AnimationClip[], name: string) {
  const s = cloneSkinned(src);
  const d = cloneSkinned(dst);
  const sm = new THREE.AnimationMixer(s);
  const dm = new THREE.AnimationMixer(d);
  const rest = (m: THREE.AnimationMixer, clips: THREE.AnimationClip[], root: THREE.Object3D) => {
    m.clipAction(clips.find((c) => c.name === 'TPose')!).play();
    m.setTime(0);
    root.updateMatrixWorld(true);
  };
  rest(sm, srcAnims, s);
  rest(dm, dstAnims, d);
  const sb = boneMap(s);
  const db = boneMap(d);
  const names = Object.keys(db).filter((n) => sb[n] && !/Hand.+\d$/.test(n));
  const wq = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion());
  const sRest = Object.fromEntries(names.map((n) => [n, wq(sb[n]).invert()]));
  const dRest = Object.fromEntries(names.map((n) => [n, wq(db[n])]));
  const hipRest = db.Hips.getWorldPosition(new THREE.Vector3());
  const sHip0 = sb.Hips.getWorldPosition(new THREE.Vector3()).y;
  // The two rigs face opposite ways
  const turn = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI);

  sm.stopAllAction();
  const clip = srcAnims.find((c) => c.name === name)!;
  sm.clipAction(clip).play();
  const N = Math.max(12, Math.round(clip.duration * 24));
  const times: number[] = [];
  const q: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]));
  const hip: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * clip.duration * 0.9999;
    times.push(t);
    sm.setTime(t);
    s.updateMatrixWorld(true);
    // boneMap order is parent-first, so each parent is final before its children are solved
    for (const n of names) {
      const world = turn.clone().multiply(wq(sb[n]).multiply(sRest[n])).multiply(turn.clone().invert()).multiply(dRest[n]);
      db[n].quaternion.copy(wq(db[n].parent!).invert().multiply(world));
      db[n].updateMatrixWorld(true);
      q[n].push(...db[n].quaternion.toArray());
    }
    const y = sb.Hips.getWorldPosition(new THREE.Vector3()).y / sHip0;
    hip.push(...db.Hips.parent!.worldToLocal(V(hipRest.x, hipRest.y * y, hipRest.z)).toArray());
  }
  const tracks: THREE.KeyframeTrack[] = names.map((n) => new THREE.QuaternionKeyframeTrack(`${db[n].name}.quaternion`, times, q[n]));
  tracks.push(new THREE.VectorKeyframeTrack(`${db.Hips.name}.position`, times, hip));
  return new THREE.AnimationClip(name, clip.duration, tracks);
}

const localClips: Record<string, THREE.AnimationClip> = {};
const outfits: (THREE.Texture | null)[] = [];
const OUTFIT_HUES: [number, number][] = [[0.6, 0.35], [0.98, 0.5], [0.42, 0.3], [0.08, 0.3], [0.74, 0.28], [0.55, 0.08]];

/** Recolour the saturated yellow of the source outfit so passers-by do not all dress alike. */
function outfit(map: THREE.Texture, i: number) {
  if (outfits[i]) return outfits[i]!;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(map.image as CanvasImageSource, 0, 0, 512, 512);
  const data = ctx.getImageData(0, 0, 512, 512);
  const p = data.data;
  const col = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };
  const [h, s] = OUTFIT_HUES[i];
  for (let k = 0; k < p.length; k += 4) {
    if (p[k] < 90 || p[k + 1] < p[k] * 0.55 || p[k + 2] > p[k] * 0.55) continue;
    col.setRGB(p[k] / 255, p[k + 1] / 255, p[k + 2] / 255).getHSL(hsl);
    col.setHSL(h, s, hsl.l * 0.72);
    p[k] = col.r * 255;
    p[k + 1] = col.g * 255;
    p[k + 2] = col.b * 255;
  }
  ctx.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = map.flipY;
  outfits[i] = t;
  return t;
}

/** Passer-by with proper walk and idle motion. Faces +z. */
export function LocalPerson({ walking = false, variant = 0, phase = 0 }: { walking?: boolean; variant?: number; phase?: number }) {
  const rider = useGLTF(RIDER_URL);
  const local = useGLTF(LOCAL_URL);
  const group = useRef<THREE.Group>(null);
  const rig = useMemo(() => {
    for (const n of ['Walk', 'Idle']) localClips[n] ??= retarget(rider.scene, rider.animations, local.scene, local.animations, n);
    const model = cloneSkinned(local.scene);
    model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      if (mat.map) mat.map = outfit(mat.map, variant % OUTFIT_HUES.length);
      mesh.material = mat;
    });
    const mixer = new THREE.AnimationMixer(model);
    return { model, mixer, action: mixer.clipAction(localClips[walking ? 'Walk' : 'Idle']) };
  }, [rider, local, walking, variant]);
  useEffect(() => {
    rig.action.play();
    rig.mixer.setTime(phase);
    return () => { rig.mixer.stopAllAction(); };
  }, [rig, phase]);

  useFrame(({ camera }, dt) => {
    if (!group.current) return;
    const d = group.current.getWorldPosition(va).distanceTo(camera.position);
    group.current.visible = d < 75;
    if (d < 75) rig.mixer.update(Math.min(dt, 0.05));
  });
  return (
    <group ref={group} scale={0.93 + ((variant * 37) % 10) / 100}>
      <primitive object={rig.model} />
    </group>
  );
}

useGLTF.preload(RIDER_URL);
useGLTF.preload(LOCAL_URL);
