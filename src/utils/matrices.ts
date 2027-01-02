import * as THREE from 'three';

type Node = THREE.Object3D & { _stale?: boolean; _awake?: boolean };
const plain = THREE.Object3D.prototype.updateMatrixWorld;

function walk(o: Node, force: boolean) {
  if (!o.visible) { o._stale = true; return; }
  // Shown again: whatever moved around it in the meantime has not reached it yet
  if (o._stale) { o._stale = false; force = true; }
  if (o._awake === false && !force) return;
  if (o._awake) o._awake = false;
  // Skinned meshes, cameras and the like do more than this, so they look after themselves
  if (o.updateMatrixWorld !== plain) { o.updateMatrixWorld(force); return; }
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || force) {
    if (o.matrixWorldAutoUpdate) {
      if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      else o.matrixWorld.copy(o.matrix);
    }
    o.matrixWorldNeedsUpdate = false;
    force = true;
  }
  const c = o.children;
  for (let i = 0; i < c.length; i++) walk(c[i], force);
}

/**
 * Places everything in the scene before it is drawn, as three.js does, but leaves out what is hidden and the bodies
 * of people who did not move. The city has thousands of both, and on a phone they cost more than drawing it.
 */
export function quickMatrices(scene: THREE.Scene) {
  scene.updateMatrixWorld = (force?: boolean) => {
    if (scene.matrixAutoUpdate) scene.updateMatrix();
    if (scene.matrixWorldNeedsUpdate || force) { scene.matrixWorld.copy(scene.matrix); scene.matrixWorldNeedsUpdate = false; force = true; }
    for (const c of scene.children) walk(c, !!force);
  };
}
/** Marks a body whose bones were just moved. From then on it is skipped in every frame where this is not called. */
export const stir = (body: THREE.Object3D) => { (body as Node)._awake = true; };
