import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liftAt } from '../world/terrain';
import { fetchPacked } from '../world/valleyFormat';

const SCALE = 1 / 100;

const vert = `
varying vec3 vN; varying float vAlt, vDist; varying vec2 vPos;
uniform vec2 eye; uniform float stand;
void main(){
  vec3 p = position;
  vDist = length(p.xz - eye);
  // Hills the rider has come right up to sink away: the city draws those itself
  p.y = mix(-60., p.y, smoothstep(900., 2600., vDist));
  // Earth's curvature hides the feet of the far peaks, as it does in real life
  // From a hilltop the whole horizon lies lower
  p.y -= vDist * vDist / 14650000. + stand;
  vAlt = position.y; vN = normal; vPos = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  // Always behind the city and in front of the sky, whatever the draw distance
  gl_Position.z = gl_Position.w * (.99996 + .000038 * min(1., vDist / 110000.));
}`;
const frag = `
varying vec3 vN; varying float vAlt, vDist; varying vec2 vPos;
uniform vec3 sunDir, sunCol, haze; uniform float light, mist;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
void main(){
  vec3 n = normalize(vN);
  float k = ns(vPos / 420.) * .6 + ns(vPos / 130.) * .4;
  float metres = vAlt + 1310. + (k - .5) * 500.;
  vec3 col = mix(vec3(.085,.13,.05), vec3(.17,.16,.085), smoothstep(.35, .75, k));
  col = mix(col, vec3(.2,.18,.16), smoothstep(3300., 4300., metres));
  col = mix(col, vec3(.86,.9,.96), smoothstep(4900., 5500., metres) * smoothstep(.15, .5, n.y + .15));
  float sun = max(dot(n, sunDir), 0.);
  col *= (sunCol * sun * 1.5 + haze * .62) * light;
  float air = 1. - exp(-vDist / mix(30000., 5000., mist));
  // The valley floor between the last drawn street and the hills is lost in haze
  col = mix(col, haze, max(clamp(air * .86 + .1, 0., 1.), max(1. - smoothstep(-40., 130., vAlt), 1. - smoothstep(2400., 4600., vDist))));
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`;

/** Shivapuri, Phulchoki, Chandragiri and the Himalaya behind them, from real elevation data. */
export function Skyline({ sunPos, sun, horizon, light, mist }: { sunPos: [number, number, number]; sun: string; horizon: string; light: number; mist: number }) {
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  useEffect(() => {
    let alive = true;
    fetchPacked('/maps/valley/skyline.tile').then((r) => {
      if (!r || !alive) return;
      const A = r.u16(), R = r.u16() + 1, near = r.u32(), far = r.u32();
      const pos = new Float32Array(A * R * 3);
      for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) {
        // One more ring inside the data, so that from a hilltop the floor reaches up to the last drawn street
        const rad = j ? near * (far / near) ** ((j - 1) / (R - 2)) : 1, a = (i / A) * Math.PI * 2, k = (j * A + i) * 3, h = j ? r.i16() : 0;
        pos[k] = Math.cos(a) * rad;
        pos[k + 1] = h < 90 ? -60 : h; // the valley floor is drawn by the city itself
        pos[k + 2] = Math.sin(a) * rad;
      }
      const idx: number[] = [];
      for (let j = 0; j + 1 < R; j++) for (let i = 0; i < A; i++) {
        const a = j * A + i, b = j * A + ((i + 1) % A), c = a + A, d = b + A;
        idx.push(a, b, c, b, d, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      setGeometry(g);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide, toneMapped: false, fog: false,
    uniforms: {
      eye: { value: new THREE.Vector2() }, stand: { value: 0 }, sunDir: { value: new THREE.Vector3(...sunPos).normalize() }, sunCol: { value: new THREE.Color(sun) },
      haze: { value: new THREE.Color(horizon) }, light: { value: light }, mist: { value: mist }
    }
  }), [sunPos, sun, horizon, light, mist]);
  useEffect(() => () => material.dispose(), [material]);
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    // Shrunk towards the eye: looks identical, but stays inside the camera's range
    ref.current?.position.copy(camera.position).multiplyScalar(1 - SCALE);
    (material.uniforms.eye.value as THREE.Vector2).set(camera.position.x, camera.position.z);
    material.uniforms.stand.value = -liftAt(0, 0);
  });
  return geometry && <mesh ref={ref} geometry={geometry} material={material} scale={SCALE} frustumCulled={false} renderOrder={9} />;
}
