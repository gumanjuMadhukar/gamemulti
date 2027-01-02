import type RAPIER_NS from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { roadSurface, uvSurface, worldSurface } from '../materials/pbrMaterials';
import {
  attachHouseRapierColliders,
  buildHouseBlueprint,
  buildHouseLodMesh,
  buildHouseMeshGroup,
  HouseBlueprint
} from './BuildingSystem';

export const SECTOR_SIZE = 250; // 250m x 250m grid sectors
export const STREAM_RADIUS = 300; // Full interior meshes + Rapier3D colliders within 300m; LOD beyond!

export interface WorldSector {
  key: string;
  sx: number;
  sz: number;
  centerX: number;
  centerZ: number;
  houses: HouseBlueprint[];
  detail: 'unloaded' | 'lod' | 'full';
  group: THREE.Group | null;
  disposables: THREE.BufferGeometry[];
  rapierBodies: RAPIER_NS.RigidBody[];
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Generate a Pochinki-style urban sector at `(0,0)` and neighboring compounds around `(sx, sz)`. */
function buildSectorData(sx: number, sz: number, palette: string[]): WorldSector {
  const key = `${sx},${sz}`;
  const centerX = sx * SECTOR_SIZE;
  const centerZ = sz * SECTOR_SIZE;
  const houses: HouseBlueprint[] = [];

  if (sx === 0 && sz === 0) {
    // === CENTRAL POCHINKI URBAN TOWN ===
    // Two rows of enterable 2-story & 3-story houses flanking the main avenue with courtyards & rooftops!
    const layout: { x: number; z: number; floors: 2 | 3; colorIdx: number; courtyard: boolean }[] = [
      { x: -24, z: -22, floors: 2, colorIdx: 0, courtyard: true },
      { x: 24, z: -22, floors: 3, colorIdx: 1, courtyard: true },
      { x: -24, z: -56, floors: 3, colorIdx: 2, courtyard: true },
      { x: 24, z: -56, floors: 2, colorIdx: 0, courtyard: true },
      { x: -56, z: -26, floors: 2, colorIdx: 1, courtyard: false },
      { x: 56, z: -26, floors: 2, colorIdx: 2, courtyard: false },
      { x: -24, z: 18, floors: 2, colorIdx: 2, courtyard: true },
      { x: 24, z: 18, floors: 2, colorIdx: 0, courtyard: true },
      { x: 0, z: -86, floors: 3, colorIdx: 1, courtyard: true },
      { x: -58, z: 14, floors: 2, colorIdx: 0, courtyard: false },
      { x: 58, z: 14, floors: 3, colorIdx: 1, courtyard: false }
    ];
    layout.forEach((l, i) => {
      houses.push(
        buildHouseBlueprint(
          `pochinki-${i}`,
          l.x,
          l.z,
          l.floors,
          palette[l.colorIdx % palette.length],
          '#c5beb2',
          1000 + i * 73,
          l.courtyard
        )
      );
    });
  } else {
    // Neighboring district compounds across the 2km x 2km open world
    const rand = seeded((sx + 10) * 997 + (sz + 10) * 311);
    const count = Math.abs(sx) <= 1 && Math.abs(sz) <= 1 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const hx = centerX + (rand() - 0.5) * 165;
      const hz = centerZ + (rand() - 0.5) * 165;
      const fl: 2 | 3 = rand() > 0.65 ? 3 : 2;
      houses.push(
        buildHouseBlueprint(
          `sec-${sx}-${sz}-${i}`,
          hx,
          hz,
          fl,
          palette[i % palette.length],
          '#b8b0a4',
          Math.floor(rand() * 100000),
          i === 0
        )
      );
    }
  }

  return {
    key,
    sx,
    sz,
    centerX,
    centerZ,
    houses,
    detail: 'unloaded',
    group: null,
    disposables: [],
    rapierBodies: []
  };
}

function disposeSectorGroup(sec: WorldSector, root: THREE.Group, rapierWorld: RAPIER_NS.World | null) {
  if (sec.group) {
    root.remove(sec.group);
    sec.group = null;
  }
  for (const d of sec.disposables) d.dispose();
  sec.disposables = [];
  if (rapierWorld) {
    for (const b of sec.rapierBodies) {
      try { rapierWorld.removeRigidBody(b); } catch {}
    }
  }
  sec.rapierBodies = [];
  sec.detail = 'unloaded';
}

/**
 * Modular 250m x 250m Pochinki World Streamer:
 * - Full enterable house interiors + Rapier3D physics colliders within 300m of player.
 * - Lightweight low-poly LOD block meshes beyond 300m to keep VRAM & data minimal.
 * - Uses InstancedMesh for connecting asphalt roads and repeated street cover barriers.
 */
export class WorldStreamer {
  public readonly root = new THREE.Group();
  public readonly sectors = new Map<string, WorldSector>();
  public readonly activeHouses: HouseBlueprint[] = [];

  private roadGroup = new THREE.Group();
  private palette: string[];
  private rapierWorld: RAPIER_NS.World | null;
  private RAPIER: typeof RAPIER_NS | null;
  private lastCenterKey = '';

  constructor(palette: string[], rapierWorld: RAPIER_NS.World | null = null, RAPIER: typeof RAPIER_NS | null = null) {
    this.root.name = 'pochinki-world-streamer';
    this.palette = palette;
    this.rapierWorld = rapierWorld;
    this.RAPIER = RAPIER;
    this.buildConnectingRoads();
    this.root.add(this.roadGroup);
  }

  private buildConnectingRoads() {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const segs: [number, number, number, number][] = [
      [0, -40, 12, 1850], // Main North-South highway through Pochinki
      [0, -10, 1850, 12], // East-West avenue
      [-250, 0, 10, 1200],
      [250, 0, 10, 1200],
      [0, -250, 1200, 10],
      [0, 250, 1200, 10]
    ];
    const im = new THREE.InstancedMesh(unitBox, roadSurface(), segs.length);
    im.receiveShadow = true;
    im.renderOrder = -1; // soft edges blend, so roads go before every other transparent layer
    const dummy = new THREE.Object3D();
    segs.forEach(([x, z, w, d], i) => {
      // Crossing roads sit 4 mm apart, otherwise their shared surface flickers
      dummy.position.set(x, 0.03 + i * 0.004, z);
      dummy.scale.set(w, 0.06, d);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    this.roadGroup.add(im);

    // Overhead Utility Power Poles + Sagging Catenary Power Lines along the main avenue
    const poleMat = uvSurface('planks', '#8a725a', 1, 6);
    const wireMat = new THREE.MeshBasicMaterial({ color: '#1b1d20' });
    const poleZs = [-110, -76, -42, -8, 26, 60];
    const poleIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.19, 8.2, 6), poleMat, poleZs.length);
    poleIM.castShadow = true;
    poleZs.forEach((pz, i) => {
      dummy.position.set(7.4, 4.1, pz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleIM.setMatrixAt(i, dummy.matrix);
      if (i < poleZs.length - 1) {
        const nextZ = poleZs[i + 1];
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(7.4, 7.6, pz),
          new THREE.Vector3(7.4, 6.2, (pz + nextZ) / 2),
          new THREE.Vector3(7.4, 7.6, nextZ)
        );
        const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.028, 4, false), wireMat);
        this.roadGroup.add(wire);
      }
    });
    poleIM.instanceMatrix.needsUpdate = true;
    this.roadGroup.add(poleIM);

    // Instanced road-shoulder concrete rubble chunks (zero shadow casting for locked 60 FPS)
    const rubbleGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const rubbleMat = worldSurface('sand', '#b5a68f');
    const rubbleCount = 60;
    const rubbleIM = new THREE.InstancedMesh(rubbleGeo, rubbleMat, rubbleCount);
    const rr = seeded(777);
    for (let i = 0; i < rubbleCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      dummy.position.set(side * (6.2 + rr() * 2.8), 0.1, -90 + rr() * 140);
      dummy.rotation.set(rr() * 3, rr() * 3, rr() * 3);
      dummy.scale.set(0.7 + rr() * 1.1, 0.5 + rr() * 0.7, 0.7 + rr() * 1.1);
      dummy.updateMatrix();
      rubbleIM.setMatrixAt(i, dummy.matrix);
    }
    rubbleIM.instanceMatrix.needsUpdate = true;
    this.roadGroup.add(rubbleIM);
  }

  /** Returns true if `(x, z)` falls inside any generated house or courtyard (keeps trees off rooftops!). */
  public isInsideHouseFootprint(x: number, z: number, pad = 2.5): boolean {
    for (const sec of this.sectors.values()) {
      for (const h of sec.houses) {
        if (Math.abs(x - h.x) < h.w / 2 + pad && Math.abs(z - h.z) < h.d / 2 + pad) return true;
      }
    }
    return false;
  }

  /** Stream sectors around player `(px, pz)`: full interior + colliders <= 300m, lightweight LOD beyond! */
  public update(px: number, pz: number, force = false) {
    const csx = Math.round(px / SECTOR_SIZE);
    const csz = Math.round(pz / SECTOR_SIZE);
    const centerKey = `${csx},${csz}`;
    if (!force && centerKey === this.lastCenterKey) return;
    this.lastCenterKey = centerKey;

    this.activeHouses.length = 0;

    for (let sx = -2; sx <= 2; sx++) {
      for (let sz = -2; sz <= 2; sz++) {
        const key = `${sx},${sz}`;
        let sec = this.sectors.get(key);
        if (!sec) {
          sec = buildSectorData(sx, sz, this.palette);
          this.sectors.set(key, sec);
        }
        const dist = Math.hypot(sec.centerX - px, sec.centerZ - pz);
        const want: 'full' | 'lod' = dist <= STREAM_RADIUS ? 'full' : 'lod';

        if (sec.detail !== want) {
          disposeSectorGroup(sec, this.root, this.rapierWorld);
          const sg = new THREE.Group();
          sg.name = `sector-${key}-${want}`;
          const disp: THREE.BufferGeometry[] = [];
          const bodies: RAPIER_NS.RigidBody[] = [];

          for (const h of sec.houses) {
            if (want === 'full') {
              const built = buildHouseMeshGroup(h);
              sg.add(built.group);
              disp.push(...built.disposables);
              if (this.rapierWorld && this.RAPIER) {
                bodies.push(...attachHouseRapierColliders(this.rapierWorld, this.RAPIER, h));
              }
            } else {
              const lod = buildHouseLodMesh(h);
              sg.add(lod.group);
              disp.push(...lod.disposables);
            }
          }

          sec.group = sg;
          sec.disposables = disp;
          sec.rapierBodies = bodies;
          sec.detail = want;
          this.root.add(sg);
        }

        if (sec.detail === 'full') {
          this.activeHouses.push(...sec.houses);
        }
      }
    }
  }

  public dispose() {
    for (const sec of this.sectors.values()) {
      disposeSectorGroup(sec, this.root, this.rapierWorld);
    }
    this.sectors.clear();
    this.activeHouses.length = 0;
    this.roadGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }
}
