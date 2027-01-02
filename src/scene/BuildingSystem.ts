import type RAPIER_NS from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { plainSurface, uvSurface, worldSurface } from '../materials/pbrMaterials';
import { SurfaceType } from '../types';

export interface DoorState {
  id: string;
  houseId: string;
  hingeX: number;
  hingeY: number;
  hingeZ: number;
  width: number;
  height: number;
  baseYaw: number; // closed yaw (0 = along +X, PI/2 = along +Z)
  angle: number;
  targetAngle: number;
  open: boolean;
  pivot: THREE.Group | null;
  collider: RAPIER_NS.Collider | null;
  rigidBody: RAPIER_NS.RigidBody | null;
}

export interface HouseLootItem {
  id: string;
  houseId: string;
  kind: 'weapon' | 'ammo' | 'armor' | 'medkit';
  label: string;
  weaponIdx?: number;
  x: number;
  y: number;
  z: number;
  taken: boolean;
  mesh: THREE.Object3D | null;
}

export interface HouseWallSeg {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  isWindowSill?: boolean;
  surface: SurfaceType;
}

export interface StairRamp {
  /** World bounds of climbable ramp */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yBottom: number;
  yTop: number;
  axis: 'x' | 'z';
  dir: 1 | -1; // +1 rises toward maxX/maxZ, -1 rises toward minX/minZ
}

export interface FloorSlab {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
  thickness: number;
  surface: SurfaceType;
}

export interface HouseBlueprint {
  id: string;
  x: number;
  z: number;
  yaw: number; // 0, PI/2, PI, -PI/2 (cardinal rotations keep AABB math exact!)
  w: number;
  d: number;
  floors: 2 | 3;
  floorH: number;
  wallColor: string;
  trimColor: string;
  courtyardColor: string;
  surface: SurfaceType;
  /** Derived world-space structural pieces for ultra-fast collision, raycast & vaulting */
  walls: HouseWallSeg[];
  slabs: FloorSlab[];
  stairs: StairRamp[];
  doors: DoorState[];
  loot: HouseLootItem[];
  /** Courtyard perimeter low brick walls (vaultable with Space!) */
  fenceWalls: HouseWallSeg[];
}

const LOOT_POOL: { kind: HouseLootItem['kind']; label: string; weaponIdx?: number; color: string }[] = [
  { kind: 'weapon', label: 'M416 Rifle', weaponIdx: 1, color: '#f59e0b' },
  { kind: 'weapon', label: 'S12K Shotgun', weaponIdx: 2, color: '#ef4444' },
  { kind: 'weapon', label: 'AWM Sniper', weaponIdx: 3, color: '#38bdf8' },
  { kind: 'ammo', label: '5.56mm Ammo Pack', color: '#fde047' },
  { kind: 'armor', label: 'Level 2 Kevlar Vest', color: '#60a5fa' },
  { kind: 'medkit', label: 'First-Aid Medkit', color: '#22c55e' }
];

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Generate a complete Pochinki multi-story enterable house blueprint with stairs, doorways, windows, balcony, rooftop & loot. */
export function buildHouseBlueprint(
  id: string,
  x: number,
  z: number,
  floors: 2 | 3,
  wallColor: string,
  trimColor: string,
  seed: number,
  withCourtyard = true
): HouseBlueprint {
  const rand = seededRng(seed);
  const w = floors === 3 ? 11.4 : 9.6;
  const d = floors === 3 ? 9.4 : 8.2;
  const floorH = 3.15;
  const hw = w / 2;
  const hd = d / 2;
  const wt = 0.28; // wall thickness

  const walls: HouseWallSeg[] = [];
  const slabs: FloorSlab[] = [];
  const stairs: StairRamp[] = [];
  const doors: DoorState[] = [];
  const loot: HouseLootItem[] = [];
  const fenceWalls: HouseWallSeg[] = [];

  const doorW = 1.55;
  const doorH = 2.25;
  const winW = 1.85;
  const winSillH = 0.92; // Crouch height (1.05m) peeks comfortably over sill; Space vaults through!
  const winTopY = 2.22;

  // Ground floor slab
  slabs.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, y: 0.04, thickness: 0.08, surface: 'concrete' });

  for (let fl = 0; fl < floors; fl++) {
    const baseY = fl * floorH;
    const topY = baseY + floorH;

    // Front wall (+Z): Ground floor has central doorway + flanking window; upper floors have windows + balcony door
    if (fl === 0) {
      const sideW = (w - doorW) / 2;
      walls.push({ x: x - hw + sideW / 2, y: baseY + floorH / 2, z: z + hd, w: sideW, h: floorH, d: wt, surface: 'concrete' });
      walls.push({ x: x + hw - sideW / 2, y: baseY + floorH / 2, z: z + hd, w: sideW, h: floorH, d: wt, surface: 'concrete' });
      walls.push({ x, y: baseY + doorH + (floorH - doorH) / 2, z: z + hd, w: doorW, h: floorH - doorH, d: wt, surface: 'concrete' });

      // Interactive hinged front door
      doors.push({
        id: `${id}-door-front`,
        houseId: id,
        hingeX: x - doorW / 2,
        hingeY: baseY,
        hingeZ: z + hd,
        width: doorW,
        height: doorH,
        baseYaw: 0,
        angle: 0,
        targetAngle: 0,
        open: false,
        pivot: null,
        collider: null,
        rigidBody: null
      });
    } else {
      // Upper floor front wall with wide vaultable window
      const sideW = (w - winW) / 2;
      walls.push({ x: x - hw + sideW / 2, y: baseY + floorH / 2, z: z + hd, w: sideW, h: floorH, d: wt, surface: 'concrete' });
      walls.push({ x: x + hw - sideW / 2, y: baseY + floorH / 2, z: z + hd, w: sideW, h: floorH, d: wt, surface: 'concrete' });
      walls.push({ x, y: baseY + winSillH / 2, z: z + hd, w: winW, h: winSillH, d: wt, isWindowSill: true, surface: 'concrete' });
      walls.push({ x, y: baseY + winTopY + (floorH - winTopY) / 2, z: z + hd, w: winW, h: floorH - winTopY, d: wt, surface: 'concrete' });

      // Front balcony slab + low parapet railing
      slabs.push({ minX: x - 2.3, maxX: x + 2.3, minZ: z + hd, maxZ: z + hd + 1.45, y: baseY, thickness: 0.14, surface: 'concrete' });
      walls.push({ x, y: baseY + 0.52, z: z + hd + 1.4, w: 4.6, h: 1.04, d: 0.16, isWindowSill: true, surface: 'concrete' });
    }

    // Back wall (-Z): centered vaultable window on every floor
    const backSideW = (w - winW) / 2;
    walls.push({ x: x - hw + backSideW / 2, y: baseY + floorH / 2, z: z - hd, w: backSideW, h: floorH, d: wt, surface: 'concrete' });
    walls.push({ x: x + hw - backSideW / 2, y: baseY + floorH / 2, z: z - hd, w: backSideW, h: floorH, d: wt, surface: 'concrete' });
    walls.push({ x, y: baseY + winSillH / 2, z: z - hd, w: winW, h: winSillH, d: wt, isWindowSill: true, surface: 'concrete' });
    walls.push({ x, y: baseY + winTopY + (floorH - winTopY) / 2, z: z - hd, w: winW, h: floorH - winTopY, d: wt, surface: 'concrete' });

    // Side walls (-X and +X): solid with side window opening
    const sideSeg = (d - winW) / 2;
    for (const sx of [-1, 1]) {
      const wx = x + sx * hw;
      walls.push({ x: wx, y: baseY + floorH / 2, z: z - hd + sideSeg / 2, w: wt, h: floorH, d: sideSeg, surface: 'concrete' });
      walls.push({ x: wx, y: baseY + floorH / 2, z: z + hd - sideSeg / 2, w: wt, h: floorH, d: sideSeg, surface: 'concrete' });
      walls.push({ x: wx, y: baseY + winSillH / 2, z, w: wt, h: winSillH, d: winW, isWindowSill: true, surface: 'concrete' });
      walls.push({ x: wx, y: baseY + winTopY + (floorH - winTopY) / 2, z, w: wt, h: floorH - winTopY, d: winW, surface: 'concrete' });
    }

    // Interior floor slab above this story, leaving a clean stairwell opening along the east wall (+X)
    const stairW = 2.0;
    slabs.push({
      minX: x - hw,
      maxX: x + hw - stairW - 0.15,
      minZ: z - hd,
      maxZ: z + hd,
      y: topY,
      thickness: 0.18,
      surface: 'wood'
    });
    // Landing slab at top of stairwell
    slabs.push({
      minX: x + hw - stairW - 0.15,
      maxX: x + hw,
      minZ: z + hd - 2.3,
      maxZ: z + hd,
      y: topY,
      thickness: 0.18,
      surface: 'wood'
    });
    // Climbable sloped staircase rising along +Z toward the landing
    stairs.push({
      minX: x + hw - stairW - 0.05,
      maxX: x + hw - 0.15,
      minZ: z - hd + 1.2,
      maxZ: z + hd - 2.2,
      yBottom: baseY,
      yTop: topY,
      axis: 'z',
      dir: 1
    });

    // Spawn 2 randomized floor loot pickups per floor (inside rooms away from stairs!)
    for (let li = 0; li < 2; li++) {
      const pick = LOOT_POOL[Math.floor(rand() * LOOT_POOL.length)];
      loot.push({
        id: `${id}-loot-${fl}-${li}`,
        houseId: id,
        kind: pick.kind,
        label: pick.label,
        weaponIdx: pick.weaponIdx,
        x: x - hw + 1.8 + rand() * (w - stairW - 3.6),
        y: baseY + 0.18,
        z: z - hd + 1.8 + rand() * (d - 3.6),
        taken: false,
        mesh: null
      });
    }
  }

  // Rooftop perimeter low parapet wall (vaultable / crouch-cover sniper roof!)
  const roofY = floors * floorH;
  walls.push({ x, y: roofY + 0.5, z: z - hd, w: w, h: 1.0, d: 0.24, isWindowSill: true, surface: 'concrete' });
  walls.push({ x, y: roofY + 0.5, z: z + hd, w: w, h: 1.0, d: 0.24, isWindowSill: true, surface: 'concrete' });
  walls.push({ x: x - hw, y: roofY + 0.5, z, w: 0.24, h: 1.0, d: d, isWindowSill: true, surface: 'concrete' });
  walls.push({ x: x + hw, y: roofY + 0.5, z, w: 0.24, h: 1.0, d: d, isWindowSill: true, surface: 'concrete' });

  // High-value rooftop loot crate
  const roofPick = LOOT_POOL[Math.floor(rand() * 3)]; // Always a rifle/shotgun/sniper on rooftop!
  loot.push({
    id: `${id}-loot-roof`,
    houseId: id,
    kind: roofPick.kind,
    label: `${roofPick.label} (Roof)`,
    weaponIdx: roofPick.weaponIdx,
    x: x - 1.5,
    y: roofY + 0.18,
    z: z - 0.8,
    taken: false,
    mesh: null
  });

  // Courtyard low brick perimeter wall (vaultable with Space!) with front gate gap
  if (withCourtyard) {
    const pad = 3.2;
    const fx = hw + pad;
    const fz = hd + pad;
    const bh = 1.12;
    const bt = 0.26;
    const gateW = 3.2;
    const sideLen = (fx * 2 - gateW) / 2;
    fenceWalls.push({ x: x - fx + sideLen / 2, y: bh / 2, z: z + fz, w: sideLen, h: bh, d: bt, isWindowSill: true, surface: 'concrete' });
    fenceWalls.push({ x: x + fx - sideLen / 2, y: bh / 2, z: z + fz, w: sideLen, h: bh, d: bt, isWindowSill: true, surface: 'concrete' });
    fenceWalls.push({ x, y: bh / 2, z: z - fz, w: fx * 2, h: bh, d: bt, isWindowSill: true, surface: 'concrete' });
    fenceWalls.push({ x: x - fx, y: bh / 2, z, w: bt, h: bh, d: fz * 2, isWindowSill: true, surface: 'concrete' });
    fenceWalls.push({ x: x + fx, y: bh / 2, z, w: bt, h: bh, d: fz * 2, isWindowSill: true, surface: 'concrete' });
  }

  return {
    id,
    x,
    z,
    yaw: 0,
    w,
    d,
    floors,
    floorH,
    wallColor,
    trimColor,
    courtyardColor: '#a88a6e',
    surface: 'concrete',
    walls,
    slabs,
    stairs,
    doors,
    loot,
    fenceWalls
  };
}

/** Build full interior 3D mesh group for a Pochinki house (walls, slabs, sloped stairs, doors, loot). */
export function buildHouseMeshGroup(bp: HouseBlueprint): { group: THREE.Group; disposables: THREE.BufferGeometry[] } {
  const group = new THREE.Group();
  group.name = `house-full-${bp.id}`;

  // Shared by every house with the same tint: never add these to `disposables`
  const wallMat = worldSurface('stucco', bp.wallColor);
  const trimMat = worldSurface('stucco', bp.trimColor);
  const stairMat = worldSurface('stucco', '#a39684');
  const fenceMat = worldSurface('stucco', bp.courtyardColor);
  const doorMat = uvSurface('planks', '#8f6a48', 1, 2);
  const rustMat = uvSurface('rust');
  const brassMat = plainSurface('brass', { color: '#b08d3c', metalness: 0.85, roughness: 0.34 });
  const winFrameMat = plainSurface('win-frame', { color: '#2b2520', roughness: 0.72, metalness: 0.25 });
  const winGlassMat = plainSurface('win-glass', { color: '#1b2630', roughness: 0.14, metalness: 0.65 });

  const disposables: THREE.BufferGeometry[] = [];

  // Realistic recessed dark windows with protruding sills, frames & vertical mullions on front/back facades
  const winGeo = new THREE.BoxGeometry(1.52, 1.18, 0.12);
  const sillGeo = new THREE.BoxGeometry(1.72, 0.11, 0.24);
  const mullGeo = new THREE.BoxGeometry(0.08, 1.16, 0.16);
  const copingGeo = new THREE.BoxGeometry(bp.w + 0.34, 0.18, bp.d + 0.34);
  disposables.push(winGeo, sillGeo, mullGeo, copingGeo);
  for (let fl = 0; fl < bp.floors; fl++) {
    const wy = fl * bp.floorH + 1.55;
    for (const faceZ of [bp.d / 2 + 0.06, -bp.d / 2 - 0.06]) {
      const sign = faceZ > 0 ? 1 : -1;
      for (const wx of [-bp.w * 0.28, bp.w * 0.28]) {
        const glass = new THREE.Mesh(winGeo, winGlassMat);
        glass.position.set(bp.x + wx, wy, bp.z + faceZ);
        group.add(glass);
        const sill = new THREE.Mesh(sillGeo, trimMat);
        sill.position.set(bp.x + wx, wy - 0.62, bp.z + faceZ + sign * 0.06);
        group.add(sill);
        const mull = new THREE.Mesh(mullGeo, winFrameMat);
        mull.position.set(bp.x + wx, wy, bp.z + faceZ + sign * 0.03);
        group.add(mull);
      }
    }
  }
  // Rooftop concrete parapet coping lip (crisp architectural edge silhouette!)
  const coping = new THREE.Mesh(copingGeo, trimMat);
  coping.position.set(bp.x, bp.floors * bp.floorH + 1.0, bp.z);
  group.add(coping);

  // Exterior weathered AC box unit mounted beside front upper window + rooftop rusted rebar clusters
  const acGeo = new THREE.BoxGeometry(0.75, 0.52, 0.36);
  disposables.push(acGeo);
  const acMesh = new THREE.Mesh(acGeo, rustMat);
  acMesh.position.set(bp.x + 2.4, bp.floorH + 1.35, bp.z + bp.d / 2 + 0.28);
  acMesh.castShadow = true;
  group.add(acMesh);

  const rebarGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.95, 5);
  disposables.push(rebarGeo);
  for (const [rx, rz] of [[-bp.w / 2 + 0.2, -bp.d / 2 + 0.2], [bp.w / 2 - 0.2, -bp.d / 2 + 0.2]]) {
    const rb = new THREE.Mesh(rebarGeo, rustMat);
    rb.position.set(bp.x + rx, bp.floors * bp.floorH + 1.25, bp.z + rz);
    group.add(rb);
  }

  // Structural walls via InstancedMesh (only 1 draw call per house!)
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(unitBox);

  const wallIM = new THREE.InstancedMesh(unitBox, wallMat, bp.walls.length);
  wallIM.castShadow = true;
  wallIM.receiveShadow = true;
  const dummy = new THREE.Object3D();
  bp.walls.forEach((ws, i) => {
    dummy.position.set(ws.x, ws.y, ws.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(ws.w, ws.h, ws.d);
    dummy.updateMatrix();
    wallIM.setMatrixAt(i, dummy.matrix);
  });
  wallIM.instanceMatrix.needsUpdate = true;
  group.add(wallIM);

  // Courtyard brick walls via InstancedMesh
  if (bp.fenceWalls.length > 0) {
    const fenceIM = new THREE.InstancedMesh(unitBox, fenceMat, bp.fenceWalls.length);
    fenceIM.castShadow = true;
    fenceIM.receiveShadow = true;
    bp.fenceWalls.forEach((fw, i) => {
      dummy.position.set(fw.x, fw.y, fw.z);
      dummy.scale.set(fw.w, fw.h, fw.d);
      dummy.updateMatrix();
      fenceIM.setMatrixAt(i, dummy.matrix);
    });
    fenceIM.instanceMatrix.needsUpdate = true;
    group.add(fenceIM);
  }

  // Interior floor slabs & balconies
  const slabIM = new THREE.InstancedMesh(unitBox, trimMat, bp.slabs.length);
  slabIM.receiveShadow = true;
  slabIM.castShadow = true;
  bp.slabs.forEach((sl, i) => {
    dummy.position.set((sl.minX + sl.maxX) / 2, sl.y - sl.thickness / 2, (sl.minZ + sl.maxZ) / 2);
    dummy.scale.set(sl.maxX - sl.minX, sl.thickness, sl.maxZ - sl.minZ);
    dummy.updateMatrix();
    slabIM.setMatrixAt(i, dummy.matrix);
  });
  slabIM.instanceMatrix.needsUpdate = true;
  group.add(slabIM);

  // Climbable sloped staircase ramps (smooth visual + exact slope match!)
  for (const st of bp.stairs) {
    const run = st.maxZ - st.minZ;
    const rise = st.yTop - st.yBottom;
    const slopeLen = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);
    const rg = new THREE.BoxGeometry(st.maxX - st.minX, 0.16, slopeLen);
    disposables.push(rg);
    const rm = new THREE.Mesh(rg, stairMat);
    rm.position.set((st.minX + st.maxX) / 2, (st.yBottom + st.yTop) / 2 - 0.06, (st.minZ + st.maxZ) / 2);
    rm.rotation.x = -angle;
    rm.castShadow = true;
    rm.receiveShadow = true;
    group.add(rm);
  }

  // Interactive hinged doors (pivoted right on the hinge edge!)
  for (const d of bp.doors) {
    const pivot = new THREE.Group();
    pivot.position.set(d.hingeX, d.hingeY, d.hingeZ);
    const dg = new THREE.BoxGeometry(d.width, d.height, 0.08);
    disposables.push(dg);
    const dm = new THREE.Mesh(dg, doorMat);
    dm.position.set(d.width / 2, d.height / 2, 0);
    dm.castShadow = true;
    dm.receiveShadow = true;
    pivot.add(dm);

    // Brass handle
    const hg = new THREE.SphereGeometry(0.055, 8, 8);
    disposables.push(hg);
    const hMesh = new THREE.Mesh(hg, brassMat);
    hMesh.position.set(d.width - 0.18, 1.05, 0.06);
    pivot.add(hMesh);

    d.pivot = pivot;
    group.add(pivot);
  }

  // Randomized floor & rooftop loot pickups
  for (const it of bp.loot) {
    const col = it.kind === 'medkit' ? '#22c55e' : it.kind === 'armor' ? '#3b82f6' : it.kind === 'ammo' ? '#eab308' : '#f97316';
    const lg = new THREE.BoxGeometry(it.kind === 'weapon' ? 0.85 : 0.42, 0.18, it.kind === 'weapon' ? 0.22 : 0.36);
    const lm = plainSurface(`loot-${it.kind}`, { color: col, emissive: col, emissiveIntensity: 0.22, roughness: 0.45 });
    disposables.push(lg);
    const mesh = new THREE.Mesh(lg, lm);
    mesh.position.set(it.x, it.y, it.z);
    mesh.rotation.y = (it.x * 1.7 + it.z) % Math.PI;
    it.mesh = mesh;
    group.add(mesh);
  }

  return { group, disposables };
}

/** Lightweight low-poly LOD mesh used when a sector is beyond 300m streaming radius! */
export function buildHouseLodMesh(bp: HouseBlueprint): { group: THREE.Group; disposables: THREE.BufferGeometry[] } {
  const g = new THREE.Group();
  const bodyH = bp.floors * bp.floorH;
  const bg = new THREE.BoxGeometry(bp.w, bodyH, bp.d);
  const mesh = new THREE.Mesh(bg, worldSurface('stucco', bp.wallColor));
  mesh.position.set(bp.x, bodyH / 2, bp.z);
  g.add(mesh);
  return { group: g, disposables: [bg] };
}

/** Register static Rapier3D colliders (walls, slabs, sloped stairs) & kinematic door bodies for one house inside active 300m radius. */
export function attachHouseRapierColliders(
  world: RAPIER_NS.World,
  RAPIER: typeof RAPIER_NS,
  bp: HouseBlueprint
): RAPIER_NS.RigidBody[] {
  const bodies: RAPIER_NS.RigidBody[] = [];
  const staticBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  bodies.push(staticBody);

  for (const w of [...bp.walls, ...bp.fenceWalls]) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(w.w / 2, w.h / 2, w.d / 2).setTranslation(w.x, w.y, w.z),
      staticBody
    );
  }
  for (const s of bp.slabs) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid((s.maxX - s.minX) / 2, s.thickness / 2, (s.maxZ - s.minZ) / 2)
        .setTranslation((s.minX + s.maxX) / 2, s.y - s.thickness / 2, (s.minZ + s.maxZ) / 2),
      staticBody
    );
  }
  // Smooth sloped staircase colliders (pairs cleanly with enableAutostep(0.45, 0.25)!)
  for (const st of bp.stairs) {
    const run = st.maxZ - st.minZ;
    const rise = st.yTop - st.yBottom;
    const len = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-angle, 0, 0));
    world.createCollider(
      RAPIER.ColliderDesc.cuboid((st.maxX - st.minX) / 2, 0.08, len / 2)
        .setTranslation((st.minX + st.maxX) / 2, (st.yBottom + st.yTop) / 2 - 0.06, (st.minZ + st.maxZ) / 2)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      staticBody
    );
  }

  // Kinematic door bodies that swing smoothly away from the player
  for (const d of bp.doors) {
    const kb = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(d.hingeX + d.width / 2, d.hingeY + d.height / 2, d.hingeZ)
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(d.width / 2, d.height / 2, 0.05),
      kb
    );
    d.rigidBody = kb;
    d.collider = col;
    bodies.push(kb);
  }

  return bodies;
}

/** Toggle nearest hinged door within 2.2m, swinging cleanly AWAY from the player! */
export function toggleNearestDoor(houses: HouseBlueprint[], px: number, py: number, pz: number, maxDist = 2.2): DoorState | null {
  let best: DoorState | null = null;
  let bestD = maxDist;
  for (const h of houses) {
    for (const d of h.doors) {
      const cx = d.hingeX + d.width / 2;
      const cy = d.hingeY + 1.0;
      const cz = d.hingeZ;
      const dist = Math.hypot(cx - px, cy - py, cz - pz);
      if (dist <= bestD) { bestD = dist; best = d; }
    }
  }
  if (!best) return null;
  best.open = !best.open;
  if (best.open) {
    // Swing AWAY from whichever side of the doorway the player is standing on!
    const awaySign = pz >= best.hingeZ ? -1 : 1;
    best.targetAngle = awaySign * (Math.PI * 0.56);
  } else {
    best.targetAngle = 0;
  }
  return best;
}

export function findDoorPrompt(houses: HouseBlueprint[], px: number, py: number, pz: number, maxDist = 2.2): string {
  for (const h of houses) {
    for (const d of h.doors) {
      const dist = Math.hypot(d.hingeX + d.width / 2 - px, d.hingeY + 1.0 - py, d.hingeZ - pz);
      if (dist <= maxDist) return d.open ? '[F] Close Door' : '[F] Open Door';
    }
  }
  return '';
}

/** Smoothly animate all open/closing hinged doors and update their kinematic Rapier colliders. */
export function stepDoors(houses: HouseBlueprint[], dt: number) {
  for (const h of houses) {
    for (const d of h.doors) {
      if (Math.abs(d.angle - d.targetAngle) < 0.005) continue;
      d.angle = THREE.MathUtils.lerp(d.angle, d.targetAngle, 1 - Math.exp(-9 * dt));
      if (d.pivot) d.pivot.rotation.y = d.angle;
      if (d.rigidBody) {
        const half = d.width / 2;
        const cx = d.hingeX + Math.cos(d.angle) * half;
        const cz = d.hingeZ - Math.sin(d.angle) * half;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d.angle, 0));
        d.rigidBody.setNextKinematicTranslation({ x: cx, y: d.hingeY + d.height / 2, z: cz });
        d.rigidBody.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      }
    }
  }
}

/** Exact floor height under `(x, z)` including ground (`0`), sloped stairs, balconies & rooftops! */
export function sampleBuildingFloorY(houses: HouseBlueprint[], x: number, z: number, curFloorY: number): number {
  let best = 0;
  for (const h of houses) {
    if (x < h.x - h.w - 4 || x > h.x + h.w + 4 || z < h.z - h.d - 4 || z > h.z + h.d + 4) continue;

    // 1. Check climbable interior sloped staircases first
    for (const st of h.stairs) {
      if (x >= st.minX - 0.1 && x <= st.maxX + 0.1 && z >= st.minZ - 0.35 && z <= st.maxZ + 0.35) {
        const t = THREE.MathUtils.clamp((z - st.minZ) / Math.max(0.01, st.maxZ - st.minZ), 0, 1);
        const sy = st.yBottom + (st.dir === 1 ? t : 1 - t) * (st.yTop - st.yBottom);
        if (sy <= curFloorY + 1.05 && sy >= best) best = sy;
      }
    }

    // 2. Check horizontal slabs (rooms, landings, balconies, rooftops)
    for (const sl of h.slabs) {
      if (x >= sl.minX && x <= sl.maxX && z >= sl.minZ && z <= sl.maxZ) {
        if (sl.y <= curFloorY + 0.72 && sl.y >= best) best = sl.y;
      }
    }
  }
  return best;
}

/** Upward ceiling clearance check before standing up from Crouch or Prone! */
export function sampleCeilingY(houses: HouseBlueprint[], x: number, z: number, curFloorY: number): number {
  let ceil = 999;
  for (const h of houses) {
    if (x < h.x - h.w || x > h.x + h.w || z < h.z - h.d || z > h.z + h.d) continue;
    for (const sl of h.slabs) {
      if (x >= sl.minX && x <= sl.maxX && z >= sl.minZ && z <= sl.maxZ) {
        const underside = sl.y - sl.thickness;
        if (underside > curFloorY + 0.25 && underside < ceil) ceil = underside;
      }
    }
  }
  return ceil;
}

/** Check solid wall/door collision at `(x, footY, z)` for player height `bodyH`. Closed doors block movement; open doors allow passage! */
export function buildingWallHits(houses: HouseBlueprint[], x: number, footY: number, z: number, bodyH = 1.65, margin = 0.36): boolean {
  for (const h of houses) {
    if (Math.abs(x - h.x) > h.w + 6 || Math.abs(z - h.z) > h.d + 6) continue;
    for (const w of [...h.walls, ...h.fenceWalls]) {
      const wMinY = w.y - w.h / 2;
      const wMaxY = w.y + w.h / 2;
      if (footY >= wMaxY - 0.1 || footY + bodyH <= wMinY + 0.1) continue;
      if (Math.abs(x - w.x) < w.w / 2 + margin && Math.abs(z - w.z) < w.d / 2 + margin) return true;
    }
    for (const d of h.doors) {
      if (d.open) continue;
      if (footY >= d.hingeY + d.height || footY + bodyH <= d.hingeY) continue;
      const cx = d.hingeX + d.width / 2;
      if (Math.abs(x - cx) < d.width / 2 + margin && Math.abs(z - d.hingeZ) < 0.22 + margin) return true;
    }
  }
  return false;
}

/** Dual forward/downward raycast vault detector: finds vault landing spot over brick walls & through open windows! */
export function probeWindowOrWallVault(
  houses: HouseBlueprint[],
  x: number,
  footY: number,
  z: number,
  fx: number,
  fz: number
): { targetX: number; targetY: number; targetZ: number } | null {
  const probeX = x + fx * 1.15;
  const probeZ = z + fz * 1.15;
  for (const h of houses) {
    if (Math.abs(x - h.x) > h.w + 6 || Math.abs(z - h.z) > h.d + 6) continue;
    for (const w of [...h.walls, ...h.fenceWalls]) {
      if (!w.isWindowSill) continue;
      const top = w.y + w.h / 2;
      if (top < footY + 0.45 || top > footY + 1.45) continue;
      if (Math.abs(probeX - w.x) < w.w / 2 + 0.55 && Math.abs(probeZ - w.z) < w.d / 2 + 0.55) {
        const landX = x + fx * 2.15;
        const landZ = z + fz * 2.15;
        if (!buildingWallHits(houses, landX, footY, landZ, 1.35, 0.3)) {
          return { targetX: landX, targetY: footY, targetZ: landZ };
        }
      }
    }
  }
  return null;
}

/** Bullet & Bot LOS raycast against all enterable Pochinki house walls & closed kinematic doors! */
export function rayHitsBuildingsAndDoors(
  houses: HouseBlueprint[],
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxT: number
): { t: number; surface: SurfaceType } | null {
  const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
  const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;
  let bestT = maxT;
  let hit = false;
  let hitSurf: SurfaceType = 'concrete';

  const testBox = (cx: number, cy: number, cz: number, hw: number, hh: number, hd: number, surf: SurfaceType) => {
    const tx1 = (cx - hw - ox) * invX;
    const tx2 = (cx + hw - ox) * invX;
    const ty1 = (cy - hh - oy) * invY;
    const ty2 = (cy + hh - oy) * invY;
    const tz1 = (cz - hd - oz) * invZ;
    const tz2 = (cz + hd - oz) * invZ;
    const tmin = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2), Math.min(tz1, tz2));
    const tmax = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2), Math.max(tz1, tz2));
    if (tmax >= Math.max(0.05, tmin) && tmin < bestT && tmin > 0.05) {
      bestT = tmin;
      hit = true;
      hitSurf = surf;
    }
  };

  for (const h of houses) {
    if (Math.hypot(h.x - ox, h.z - oz) > maxT + 20) continue;
    for (const w of [...h.walls, ...h.fenceWalls]) {
      testBox(w.x, w.y, w.z, w.w / 2, w.h / 2, w.d / 2, w.surface);
    }
    for (const d of h.doors) {
      if (d.open) continue;
      testBox(d.hingeX + d.width / 2, d.hingeY + d.height / 2, d.hingeZ, d.width / 2, d.height / 2, 0.06, 'wood');
    }
  }
  return hit ? { t: bestT, surface: hitSurf } : null;
}
