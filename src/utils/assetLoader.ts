import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

let loaderSingleton: GLTFLoader | null = null;
let dracoSingleton: DRACOLoader | null = null;
let ktx2Singleton: KTX2Loader | null = null;
const gltfCache = new Map<string, Promise<GLTF>>();

/**
 * Low-bandwidth GPU-compressed GLTF loader combining local Draco WASM, KTX2 Basis Universal,
 * and Meshopt decoders (zero external CDN latency; VRAM stays compressed on GPU).
 */
export function getOptimizedGltfLoader(renderer?: THREE.WebGLRenderer): GLTFLoader {
  if (!loaderSingleton) {
    loaderSingleton = new GLTFLoader();

    dracoSingleton = new DRACOLoader();
    dracoSingleton.setDecoderPath('/draco/gltf/');
    dracoSingleton.preload();
    loaderSingleton.setDRACOLoader(dracoSingleton);

    loaderSingleton.setMeshoptDecoder(MeshoptDecoder);
  }
  if (renderer && !ktx2Singleton) {
    try {
      ktx2Singleton = new KTX2Loader();
      ktx2Singleton.setTranscoderPath('/basis/');
      ktx2Singleton.detectSupport(renderer);
      loaderSingleton.setKTX2Loader(ktx2Singleton);
    } catch {
      // Optional /basis/ transcoder skipped gracefully when only GLB/JPG assets are requested
    }
  }
  return loaderSingleton;
}

export function loadOptimizedGlb(url: string, renderer?: THREE.WebGLRenderer): Promise<GLTF> {
  const cached = gltfCache.get(url);
  if (cached) return cached;
  const loader = getOptimizedGltfLoader(renderer);
  const p = new Promise<GLTF>((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
  gltfCache.set(url, p);
  return p;
}

/** Properly dispose cloned Three.js geometries & materials when hot-swapping game modes */
export function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
}
