import * as THREE from 'three';
import { onGround } from './terrain';

/**
 * Painted once by facadeSheet() in src/utils/textures.ts and shipped as images, because painting them at
 * startup froze the page for seconds. Relief files hold the surface height in red and lit windows in green.
 */
const STYLES = ['newari', 'stucco', 'painted', 'concrete'];
/** The last layer is plain plaster, used only for fine detail close to the camera */
const LAYERS = 9;

/** Buddha's eyes and the question-mark nose, as painted on all four sides of a stupa's harmika */
function eyes(x: CanvasRenderingContext2D, S: number) {
  x.fillStyle = '#e2b04a';
  x.fillRect(0, 0, S, S);
  x.fillStyle = '#b5322a';
  x.fillRect(0, S * 0.1, S, S * 0.05);
  for (const s of [-1, 1]) {
    const cx = S * (0.5 + s * 0.23), cy = S * 0.42;
    x.fillStyle = '#f5f1e6';
    x.beginPath(); x.ellipse(cx, cy, S * 0.17, S * 0.075, 0, 0, 7); x.fill();
    x.fillStyle = '#24457c';
    x.beginPath(); x.arc(cx, cy - S * 0.005, S * 0.06, 0, 7); x.fill();
    x.fillStyle = '#0d0d10';
    x.beginPath(); x.arc(cx, cy - S * 0.005, S * 0.03, 0, 7); x.fill();
    x.fillRect(cx - S * 0.18, cy - S * 0.1, S * 0.36, S * 0.035);
    x.strokeStyle = '#a8322a'; x.lineWidth = S * 0.025;
    x.beginPath(); x.arc(cx, cy + S * 0.05, S * 0.22, -2.6, -0.55); x.stroke();
  }
  x.strokeStyle = '#a8322a'; x.lineWidth = S * 0.03;
  x.beginPath(); x.arc(S * 0.5, S * 0.56, S * 0.05, 2.6, 7.2); x.lineTo(S * 0.5, S * 0.7); x.stroke();
  x.fillStyle = '#a8322a';
  x.beginPath(); x.arc(S * 0.5, S * 0.27, S * 0.02, 0, 7); x.fill();
}

export interface CityTextures { map: THREE.Texture; aux: THREE.Texture; dispose: () => void }

/** Downloads and decodes the wall images away from the main thread. */
export function loadCityImages(size: number): Promise<ImageBitmap[]> {
  const files = ['wall', 'relief'].flatMap((k) => [...STYLES, 'brick', 'tile', 'wood', 'plaster'].map((s) => `city/${s}_${k}`));
  return Promise.all(files.map(async (f) => {
    const blob = await (await fetch(`/assets/${f}.jpg`)).blob();
    return createImageBitmap(blob, { imageOrientation: 'flipY', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size });
  }));
}

/**
 * All wall and roof textures in two arrays, so a whole block of the city is a single draw call. three.js can
 * only fill texture arrays from main memory; here each picture is uploaded once and copied on the graphics card.
 */
function makeCityTextures(renderer: THREE.WebGLRenderer, images: ImageBitmap[], size: number): CityTextures {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const painted = (draw: (x: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d')!;
    x.setTransform(1, 0, 0, -1, 0, size);
    draw(x);
    return c;
  };
  const [w0, w1, w2, w3, brick, tile, wood, plaster, r0, r1, r2, r3, brickR, tileR, woodR, plasterR] = images;
  const flat = painted((x) => { x.fillStyle = '#800000'; x.fillRect(0, 0, size, size); });
  const levels = Math.floor(Math.log2(size)) + 1;
  const made: WebGLTexture[] = [];
  const aniso = renderer.extensions.get('EXT_texture_filter_anisotropic');
  const copyFrom = gl.createFramebuffer();
  const upload = gl.createTexture();
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);

  const build = (sources: TexImageSource[], internal: number, single: number) => {
    const t = gl.createTexture()!;
    made.push(t);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, internal, size, size, sources.length);
    gl.bindTexture(gl.TEXTURE_2D, upload);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, copyFrom);
    sources.forEach((img, layer) => {
      gl.texImage2D(gl.TEXTURE_2D, 0, single, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, upload, 0);
      gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, 0, 0, size, size);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    // Hand the finished texture to three.js under a stand-in object
    const stand = new THREE.DataArrayTexture(null, size, size, sources.length);
    const props = renderer.properties.get(stand) as { __webglTexture: WebGLTexture; __webglInit: boolean };
    props.__webglTexture = t;
    props.__webglInit = true;
    return stand;
  };
  const map = build([w0, w1, w2, w3, brick, tile, painted((x) => eyes(x, size)), wood, plaster], gl.SRGB8_ALPHA8, gl.SRGB8_ALPHA8);
  const aux = build([r0, r1, r2, r3, brickR, tileR, flat, woodR, plasterR], gl.RGBA8, gl.RGBA8);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.deleteFramebuffer(copyFrom);
  gl.deleteTexture(upload);
  renderer.resetState();
  return { map, aux, dispose: () => made.forEach((t) => gl.deleteTexture(t)) };
}

let kept: { renderer: THREE.WebGLRenderer; size: number; textures: CityTextures } | null = null;

/** The city's textures, made once and kept: coming back from the arena or another city must not build them again. */
export function cityTextures(renderer: THREE.WebGLRenderer, images: ImageBitmap[], size: number): CityTextures {
  if (kept?.renderer === renderer && kept.size === size) return kept.textures;
  const old = kept;
  kept = { renderer, size, textures: makeCityTextures(renderer, images, size) };
  // The old set may still be on screen for the frame in which the new one takes over
  if (old?.renderer === renderer) setTimeout(() => old.textures.dispose(), 2000);
  return kept.textures;
}

export interface CityUniforms { night: { value: number }; wet: { value: number }; flow: { value: number } }

/** Walls, roofs, monuments and street furniture. The fourth colour byte picks the surface, see MAT in meshBuilder.ts. */
export function makeBuildingMaterial(tex: CityTextures, u: CityUniforms, relief: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { cityMap: { value: tex.map }, cityAux: { value: tex.aux }, night: u.night, wet: u.wet });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCityUv;\nvarying float vCityY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCityUv = uv;\nvCityY = (modelMatrix * vec4(position, 1.)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCityUv;\nvarying float vCityY;\nuniform sampler2DArray cityMap, cityAux;\nuniform float night, wet;')
      .replace('#include <map_fragment>', `
        int surf = int(vColor.a * 255. + .5);
        vec3 cityUv = vec3(vCityUv, float(min(surf, ${LAYERS - 1})));
        vec3 cityTex = texture(cityMap, cityUv).rgb;
        // Height, lit window, and what it is: 0 glass, half timber or concrete, 1 wall
        vec3 relief = texture(cityAux, vec3(vCityUv, float(min(surf, 7)))).rgb;
        float glass = surf < 4 ? 1. - smoothstep(.05, .14, relief.b) : 0.;
        if (surf < 10) diffuseColor.rgb *= cityTex;
        if (surf == 0 || surf == 3 || surf == 4) diffuseColor.rgb *= vec3(.84, .96, 1.04);
        if (surf < 4) {
          // Close to the wall the picture runs out of pixels, and a photograph of the surface takes over
          float close = 1. - smoothstep(.0009, .004, max(length(dFdx(vCityUv)), length(dFdy(vCityUv))));
          float layer = surf == 0 ? 4. : 8.;
          vec3 fine = texture(cityMap, vec3(vCityUv * 6., layer)).rgb / max(textureLod(cityMap, vec3(.5, .5, layer), 12.).rgb, vec3(.02));
          diffuseColor.rgb *= mix(vec3(1.), clamp(fine, .25, 2.), smoothstep(.75, .95, relief.b) * close * (surf == 0 ? .4 : .85));
          // Splashed dirt and less light towards the street
          float stain = fract(sin(dot(floor(vCityUv * 90.), vec2(12.9, 78.2))) * 43758.5) * .18;
          diffuseColor.rgb *= mix(vec3(.5, .46, .41), vec3(1.), smoothstep(-.15, .95, vCityY - stain)) * mix(.84, 1., smoothstep(0., 8., vCityY));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .4, .44), glass * .75);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(surf == 12 ? .3 : mix(roughness, .55, wet), .06, glass);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = surf == 12 ? .55 : glass * .82;')
      .replace('#include <normal_fragment_maps>', relief ? `
        if (surf < 8) {
          vec2 st = dFdx(vCityUv), tt = dFdy(vCityUv);
          vec2 dh = vec2(texture(cityAux, cityUv + vec3(st, 0.)).r, texture(cityAux, cityUv + vec3(tt, 0.)).r) - relief.r;
          dh *= surf < 4 ? 2.2 : surf == 5 ? 3.4 : 2.6;
          vec3 sx = normalize(dFdx(-vViewPosition)), sy = normalize(dFdy(-vViewPosition));
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
        }` : '')
      .replace('#include <emissivemap_fragment>', `
        if (surf < 4) totalEmissiveRadiance += smoothstep(.06, .6, relief.g) * vec3(1., .72, .42) * night * (glass > .5 ? vec3(.8) : cityTex * 2.6 + .03);
        if (surf == 11) totalEmissiveRadiance += vec3(1., .8, .52) * (.06 + night * 2.4);`);
  };
  m.customProgramCacheKey = () => `valley-buildings-${relief}`;
  return onGround(m);
}

/** Soft darkness where walls meet the ground, which is what makes a building look as if it stands there */
export function makeContactMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: '#0c0906', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = uv.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOut;').replace('#include <map_fragment>', 'diffuseColor.a = pow(1. - vOut, 2.) * .68;');
  };
  return onGround(m);
}

/** Open ground, fields, water and streets. They are painted in order before anything else, so nothing flickers. */
export function makeGroundMaterial(t: { asphalt: THREE.Texture; asphaltN: THREE.Texture; paving: THREE.Texture; pavingN: THREE.Texture; brick: THREE.Texture }, u: CityUniforms, kind: 'plane' | 'base' | 'layer') {
  const layer = kind === 'layer';
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.6, depthWrite: !layer, polygonOffset: kind !== 'base', polygonOffsetFactor: layer ? -1 : 2, polygonOffsetUnits: layer ? -4 : 8 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { asphaltMap: { value: t.asphalt }, asphaltN: { value: t.asphaltN }, pavingMap: { value: t.paving }, pavingN: { value: t.pavingN }, brickMap: { value: t.brick }, wet: u.wet, flow: u.flow });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround, vSlope;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.)).xz;\nvSlope = terrainSlope(vGround);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vGround, vSlope;
        uniform sampler2D asphaltMap, asphaltN, pavingMap, pavingN, brickMap;
        uniform float wet, flow;
        float gh(vec2 p){ p = mod(p, 289.); return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        int surf = int(vColor.a * 255. + .5);
        vec2 gp = vGround, gdx = dFdx(gp), gdy = dFdy(gp);
        float grain = gn(gp * .11) * .5 + gn(gp * .43) * .3 + gn(gp * 2.3) * .2;
        float rough = .96;
        vec3 bumpN = vec3(0., 0., 1.);
        vec3 tint = vec3(1.);
        if (surf == 0) {
          tint = textureGrad(asphaltMap, gp / 4., gdx / 4., gdy / 4.).rgb * mix(.78, 1.2, grain) * vec3(1.12, 1.02, .88);
          // Dust drifts over it, and repairs show as darker patches
          tint = mix(tint, vec3(.3, .25, .19), smoothstep(.5, .85, gn(gp * .21 + 3.) * .7 + gn(gp * 1.9) * .3) * .4);
          tint *= mix(1., .74, step(.83, gh(floor(gp / vec2(3.1, 4.7)))) * step(.5, gn(gp * .13 + 50.)));
          bumpN = textureGrad(asphaltN, gp / 4., gdx / 4., gdy / 4.).xyz * 2. - 1.;
        } else if (surf == 4) {
          // Small terraced plots, each at its own stage of the season
          vec2 plot = vec2(gp.x * .034 + gn(gp * .008) * 1.6, gp.y * .052 + gn(gp * .009 + 7.) * 1.6);
          float h = gh(floor(plot));
          vec2 e = abs(fract(plot) - .5);
          tint = mix(vec3(1.15, 1.05, .6), h < .5 ? vec3(.62, .95, .5) : vec3(1.02, .82, .6), step(.3, h)) * mix(.8, 1.15, grain);
          tint *= mix(.62, 1., smoothstep(.5, .47, max(e.x, e.y)));
        } else if (surf == 5) {
          // Two sheets of ripples sliding over each other, with foam where the current is strong
          rough = .07;
          vec2 a = gp * .8 + vec2(flow * .55, flow * .38), b = gp * 1.7 - vec2(flow * .3, -flow * .62);
          float e = .18;
          vec2 slope = vec2(gn(a + vec2(e, 0.)) - gn(a - vec2(e, 0.)), gn(a + vec2(0., e)) - gn(a - vec2(0., e))) + .6 * vec2(gn(b + vec2(e, 0.)) - gn(b - vec2(e, 0.)), gn(b + vec2(0., e)) - gn(b - vec2(0., e)));
          // Ripples smaller than a pixel would only glitter, so they fade with distance
          float calm = 1. - smoothstep(.06, .5, length(abs(gdx) + abs(gdy)));
          bumpN = vec3(-slope * .9 * calm, 1.);
          rough += (1. - calm) * .16;
          float foam = smoothstep(.66, .82, gn(gp * vec2(.5, .42) + vec2(flow * .42, flow * .3)) * .7 + gn(a * 2.4) * .3);
          tint = vec3(mix(.55, .95, grain)) + foam * calm * vec3(.9, .95, .9);
          rough += foam * .5;
        } else if (surf == 11) {
          vec2 q = gp / 2.1;
          tint = textureGrad(brickMap, q, gdx / 2.1, gdy / 2.1).rgb * mix(.8, 1.25, grain);
          bumpN = vec3((gn(gp * 9.) - .5) * .12, (gn(gp * 9. + 5.) - .5) * .12, 1.);
        } else if (surf == 7) {
          vec2 b = gp * vec2(2.2, 1.1);
          b.x += .5 * mod(floor(b.y), 2.);
          vec2 f = abs(fract(b) - .5), w = fwidth(b);
          float joint = max(smoothstep(.5 - .06 - w.x, .5, f.x), smoothstep(.5 - .06 - w.y, .5, f.y)) * (1. - smoothstep(.25, .8, max(w.x, w.y)));
          tint = vec3(mix(.78, 1.12, grain) * (1. - joint * .4) * mix(.92, 1.06, gh(floor(b))));
        } else if (surf == 9) {
          tint = vec3(mix(.55, 1., smoothstep(.25, .6, gn(gp * 3.1))));
        } else if (surf >= 20) {
          // Unmapped land: dusty yards and worn paving in town, rough grass and earth outside it
          float town = surf == 21 ? vColor.r : 0.;
          float fine = textureGrad(asphaltMap, gp / 3., gdx / 3., gdy / 3.).g;
          vec3 field = mix(vec3(.2, .165, .1), vec3(.125, .16, .055), smoothstep(.3, .6, grain)) * mix(.7, 1.25, gn(gp * 1.7));
          vec3 yard = mix(vec3(.25, .205, .155), vec3(.235, .22, .2), smoothstep(.42, .62, gn(gp * .05) * .6 + grain * .4));
          yard = mix(yard, vec3(.12, .135, .06), smoothstep(.68, .8, gn(gp * .23 + 40.)) * .6);
          tint = mix(field, yard, smoothstep(.12, .42, town + (grain - .5) * .22)) * mix(.5, 1.6, fine) * mix(.76, 1.2, gn(gp * 7.) * .6 + gn(gp * 19.) * .4) * vec3(1.14, 1.02, .84);
          // The squares and courtyards of the old towns are laid with brick
          float laid = surf == 21 ? smoothstep(.3, .5, vColor.g + (grain - .5) * .12) : 0.;
          if (laid > .001) tint = mix(tint, textureGrad(brickMap, gp / 2.1, gdx / 2.1, gdy / 2.1).rgb * vec3(1., .95, .88) * mix(.78, 1.28, grain), laid);
          diffuseColor.rgb = vec3(1.);
          float old = 1. - smoothstep(48., 85., length(gp) + grain * 30.);
          if (old > .001) {
            vec2 q = gp / 1.25;
            tint = mix(tint, textureGrad(pavingMap, q, gdx / 1.25, gdy / 1.25).rgb * mix(.62, 1.22, grain), old);
            bumpN = mix(bumpN, (textureGrad(pavingN, q, gdx / 1.25, gdy / 1.25).xyz * 2. - 1.) * vec3(1.25, 1.25, 1.), old);
          }
        } else {
          float fine = textureGrad(asphaltMap, gp / 3., gdx / 3., gdy / 3.).g;
          tint = vec3(mix(.66, 1.18, grain) * mix(.6, 1.45, fine));
          if (surf == 2 || surf == 3) tint *= mix(vec3(1.25, 1.05, .8), vec3(.85, 1., .85), gn(gp * .06 + 9.));
        }
        diffuseColor.rgb *= tint * mix(1., .62, wet);`)
      // On open ground the vertex colour says how built-up and how old the place is, not what colour it has
      .replace('#include <color_fragment>', 'if (surf < 20) diffuseColor.rgb *= vColor.rgb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(rough, min(rough, .38), wet);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vec3(bumpN.x - vSlope.x, max(bumpN.z, .2), -bumpN.y - vSlope.y)), 0.)).xyz);');
  };
  m.customProgramCacheKey = () => 'valley-ground';
  return kind === 'plane' ? m : onGround(m);
}
