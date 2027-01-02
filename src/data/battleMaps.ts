import { SurfaceType } from '../types';

export type BattleMapId = 'kathmandu' | 'mustang' | 'pokhara' | 'bhaktapur' | 'patan';

export interface MapObstacle {
  id: number;
  kind: 'warehouse' | 'container' | 'building' | 'barrier' | 'crate' | 'sandbag' | 'rock' | 'tower' | 'silo' | 'hut';
  surface: SurfaceType;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  h: number;
  color: string;
  accent?: string;
}

export interface MapFoliage {
  x: number;
  z: number;
  scale: number;
  kind: 'pine' | 'palm' | 'bush' | 'cactus';
}

export interface BattleMapTheme {
  id: BattleMapId;
  name: string;
  codename: string;
  styleTag: string;
  description: string;
  radius: number; // 1000m (1km radius = 2km x 2km playable battleground!)
  groundColor: string;
  groundTint: string;
  outerColor: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  /** Exponential haze instead of the linear near/far fog. */
  fogDensity?: number;
  skyTop: string;
  skyHorizon: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  wallColors: string[];
  containerColors: string[];
  rockColor: string;
  foliageColor: string;
  foliageKind: 'pine' | 'palm' | 'bush' | 'cactus';
  groundTexture: 'asphalt' | 'paving' | 'earth';
  spawnPoints: [number, number][];
}

export const BATTLE_MAP_THEMES: Record<BattleMapId, BattleMapTheme> = {
  kathmandu: {
    id: 'kathmandu',
    name: 'Erangel Valley',
    codename: 'KATHMANDU CLASSIC',
    styleTag: 'PUBG CLASSIC · FOREST & COMPOUNDS',
    description: '1km-radius temperate valley with steel warehouses, brick compounds, watchtowers, pines, and sandbag trenches.',
    radius: 950,
    groundColor: '#697458',
    groundTint: '#7a8366',
    outerColor: '#4e5942',
    fogColor: '#bccad4',
    fogNear: 110,
    fogFar: 520,
    skyTop: '#3c6e9e',
    skyHorizon: '#c5d2dc',
    sunColor: '#fff2dd',
    sunIntensity: 3.1,
    hemiSky: '#a8c2d8',
    hemiGround: '#4a4f3d',
    wallColors: ['#707368', '#8a7a6a', '#5f675e'],
    containerColors: ['#2d4659', '#613c2d', '#3e4f3c'],
    rockColor: '#6f6c66',
    foliageColor: '#365232',
    foliageKind: 'pine',
    groundTexture: 'paving',
    spawnPoints: [[0, 28], [-18, 42], [22, 36], [-32, 18], [30, 12]]
  },
  mustang: {
    id: 'mustang',
    name: 'Miramar Canyon',
    codename: 'MUSTANG DESERT',
    styleTag: 'MIRAMAR · ARID SAND & RUINS',
    description: '1km-radius sun-scorched canyon with adobe ruins, sandstone mesas, rusted fuel silos, desert containers, and long sniper sightlines.',
    radius: 950,
    groundColor: '#c9a87c',
    groundTint: '#b88c5e',
    outerColor: '#b89872',
    fogColor: '#d8c7ad',
    fogNear: 130,
    fogFar: 600,
    fogDensity: 0.005,
    skyTop: '#4f7fae',
    skyHorizon: '#d8c7ad',
    sunColor: '#fff1d6',
    sunIntensity: 2.8,
    hemiSky: '#c8d8e8',
    hemiGround: '#b89872',
    wallColors: ['#cbb291', '#b59c7d', '#d6c3a2'],
    containerColors: ['#7a4028', '#524942', '#825634'],
    rockColor: '#9e7452',
    foliageColor: '#54693a',
    foliageKind: 'cactus',
    groundTexture: 'earth',
    spawnPoints: [[0, 34], [-26, 28], [28, 30], [-14, 52], [18, 48]]
  },
  pokhara: {
    id: 'pokhara',
    name: 'Sanhok Tropics',
    codename: 'POKHARA JUNGLE',
    styleTag: 'SANHOK · JUNGLE & BAMBOO',
    description: '1km-radius humid jungle filled with bamboo huts, dense palm foliage, mossy boulders, crate camps, and tight ambush lanes.',
    radius: 950,
    groundColor: '#4c613b',
    groundTint: '#556e40',
    outerColor: '#36472a',
    fogColor: '#b2c8b8',
    fogNear: 75,
    fogFar: 380,
    skyTop: '#4c7a78',
    skyHorizon: '#b9cfc2',
    sunColor: '#f5f1db',
    sunIntensity: 2.7,
    hemiSky: '#9ec2b0',
    hemiGround: '#2f3d24',
    wallColors: ['#7c6042', '#5c4d3a', '#4d5d44'],
    containerColors: ['#364d36', '#5a4332', '#2d4547'],
    rockColor: '#5c665d',
    foliageColor: '#255228',
    foliageKind: 'palm',
    groundTexture: 'earth',
    spawnPoints: [[0, 26], [-22, 24], [24, 22], [-10, 44], [14, 42]]
  },
  bhaktapur: {
    id: 'bhaktapur',
    name: 'Taumadhi Square',
    codename: 'NYATAPOLA TEMPLE · BHAKTAPUR',
    styleTag: 'FEATURED · REAL 3D HERITAGE SQUARE',
    description: 'Fight across Bhaktapur’s iconic Taumadhi Square: climb Nyatapola’s 5-tier stone stairs & guardian terraces, flank Bhairabnath Temple, and use Newari brick cafes as cover.',
    radius: 950,
    groundColor: '#8d7a69',
    groundTint: '#9c8671',
    outerColor: '#69584a',
    fogColor: '#d9bca0',
    fogNear: 95,
    fogFar: 460,
    skyTop: '#3e6e9c',
    skyHorizon: '#e0c2a4',
    sunColor: '#ffe7bf',
    sunIntensity: 3.1,
    hemiSky: '#b8cbe0',
    hemiGround: '#825e46',
    wallColors: ['#ab5c42', '#9c523b', '#8f4b37'],
    containerColors: ['#4a2d1d', '#7a3324', '#3d4a44'],
    rockColor: '#7a7064',
    foliageColor: '#3f5236',
    foliageKind: 'bush',
    groundTexture: 'paving',
    spawnPoints: [[0, 14], [-10, 18], [10, 18], [-12, 6], [12, 6]]
  },
  patan: {
    id: 'patan',
    name: 'Vikendi Ridge',
    codename: 'PATAN ALPINE',
    styleTag: 'VIKENDI · SNOW & INDUSTRIAL',
    description: '1km-radius snow-covered industrial basin with concrete bunkers, frosted cargo yards, steel towers, and alpine evergreens.',
    radius: 950,
    groundColor: '#c8d2db',
    groundTint: '#dce4ec',
    outerColor: '#9fb0bf',
    fogColor: '#cfe0ed',
    fogNear: 105,
    fogFar: 520,
    skyTop: '#45719c',
    skyHorizon: '#d6e3ed',
    sunColor: '#f2f7ff',
    sunIntensity: 2.9,
    hemiSky: '#c7dced',
    hemiGround: '#6c7a88',
    wallColors: ['#6e7a85', '#4c5966', '#8a959e'],
    containerColors: ['#273b4f', '#424c54', '#5c3a36'],
    rockColor: '#7a8794',
    foliageColor: '#244034',
    foliageKind: 'pine',
    groundTexture: 'paving',
    spawnPoints: [[0, 30], [-22, 36], [24, 34], [-36, 16], [34, 18]]
  }
};

/** Where a team starts on a map */
export function arenaSpawn(id: BattleMapId, team: string): { x: number; z: number; yaw: number } {
  const [x, z] = id === 'bhaktapur' ? [0, team === 'bravo' ? -8 : 19.5] : BATTLE_MAP_THEMES[id].spawnPoints[0];
  return { x, z, yaw: team === 'bravo' ? Math.PI : 0 };
}
/** Battlefields are about 1 km across around the origin. Anyone further out than this is lost, not playing. */
export const ARENA_LIMIT = 1300;

export interface GeneratedBattleMap {
  id: BattleMapId;
  theme: BattleMapTheme;
  obstacles: MapObstacle[];
  foliage: MapFoliage[];
  /** Coarse spatial hash (32m cells) for O(1) collision & raycast checks across 1km! */
  grid: Map<string, MapObstacle[]>;
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const CELL = 32;
function cellKey(cx: number, cz: number) { return `${cx},${cz}`; }

const cache = new Map<BattleMapId, GeneratedBattleMap>();

export function getBattleMap(rawId: string): GeneratedBattleMap {
  const id: BattleMapId = (rawId in BATTLE_MAP_THEMES ? rawId : 'kathmandu') as BattleMapId;
  const hit = cache.get(id);
  if (hit) return hit;

  const theme = BATTLE_MAP_THEMES[id];
  const seedMap: Record<BattleMapId, number> = { kathmandu: 101, mustang: 202, pokhara: 303, bhaktapur: 404, patan: 505 };
  const rand = seeded(seedMap[id]);
  const obstacles: MapObstacle[] = [];
  const foliage: MapFoliage[] = [];
  let seq = 1;

  const push = (o: Omit<MapObstacle, 'id'>) => {
    // Keep immediate player spawn pad clear so nobody spawns inside a wall!
    const [sx, sz] = theme.spawnPoints[0];
    if (Math.hypot(o.x - sx, o.z - sz) < Math.max(o.halfW, o.halfD) + 5.5) return;
    obstacles.push({ id: seq++, ...o });
  };

  // --- 1. Distinct Hand-Crafted Hero Centerpiece Layout per Map ---
  if (id === 'kathmandu') {
    // Classic Erangel Pochinki / Warehouse crossroad with flanking nests
    push({ kind: 'warehouse', surface: 'metal', x: 0, z: -8, halfW: 6.8, halfD: 0.45, h: 6.2, color: theme.wallColors[0] });
    push({ kind: 'warehouse', surface: 'metal', x: 14, z: -8, halfW: 0.45, halfD: 6.8, h: 6.2, color: theme.wallColors[0] });
    push({ kind: 'warehouse', surface: 'metal', x: -16, z: -12, halfW: 6.2, halfD: 0.45, h: 5.8, color: theme.wallColors[2] });
    push({ kind: 'tower', surface: 'concrete', x: -24, z: 8, halfW: 2.2, halfD: 2.2, h: 10.5, color: theme.wallColors[1] });
    push({ kind: 'tower', surface: 'concrete', x: 26, z: -26, halfW: 2.2, halfD: 2.2, h: 10.5, color: theme.wallColors[1] });
    for (const [cx, cz] of [[-9, 4], [9, 6], [-4, 14], [12, 16], [0, -24], [-18, -28], [22, 4]]) {
      push({ kind: 'barrier', surface: 'concrete', x: cx, z: cz, halfW: 2.2, halfD: 0.48, h: 1.2, color: '#8f8b82' });
    }
    for (const [sx, sz] of [[-6, 12], [6, 12], [6, -16], [-10, -2], [18, -2]]) {
      push({ kind: 'sandbag', surface: 'dirt', x: sx, z: sz, halfW: 1.8, halfD: 0.55, h: 1.15, color: '#9c8b6d' });
    }
  } else if (id === 'mustang') {
    // Miramar Canyon: giant sandstone mesas, rusted fuel silos & long desert sightlines
    push({ kind: 'silo', surface: 'metal', x: -12, z: -14, halfW: 2.8, halfD: 2.8, h: 9.0, color: '#7a4f38' });
    push({ kind: 'silo', surface: 'metal', x: -4, z: -16, halfW: 2.8, halfD: 2.8, h: 9.0, color: '#6b4936' });
    push({ kind: 'rock', surface: 'concrete', x: 18, z: -6, halfW: 5.2, halfD: 3.4, h: 6.5, color: theme.rockColor });
    push({ kind: 'rock', surface: 'concrete', x: -24, z: 6, halfW: 4.5, halfD: 4.0, h: 5.5, color: theme.rockColor });
    push({ kind: 'building', surface: 'concrete', x: 6, z: -28, halfW: 6.0, halfD: 3.8, h: 4.2, color: theme.wallColors[0] });
    push({ kind: 'building', surface: 'concrete', x: -20, z: -32, halfW: 5.5, halfD: 4.2, h: 4.8, color: theme.wallColors[2] });
    push({ kind: 'container', surface: 'metal', x: 10, z: 8, halfW: 1.4, halfD: 3.4, h: 2.7, color: theme.containerColors[0] });
    push({ kind: 'container', surface: 'metal', x: -8, z: 10, halfW: 3.4, halfD: 1.4, h: 2.7, color: theme.containerColors[1] });
  } else if (id === 'pokhara') {
    // Sanhok Tropics: staggered bamboo huts, jungle boulders & mossy log cover
    for (const [hx, hz] of [[-12, -10], [10, -14], [-4, -26], [18, 2], [-18, 6], [6, 12]]) {
      push({ kind: 'hut', surface: 'wood', x: hx, z: hz, halfW: 3.2, halfD: 2.8, h: 3.6, color: '#7a5c3c' });
    }
    for (const [rx, rz] of [[-6, 4], [14, -4], [-22, -20], [2, -10], [-14, 18]]) {
      push({ kind: 'rock', surface: 'concrete', x: rx, z: rz, halfW: 2.4, halfD: 2.0, h: 2.4, color: theme.rockColor });
    }
  } else if (id === 'bhaktapur') {
    // Urban CQB Fortress: symmetric brick blocks forming tight CS-style alley lanes
    for (const [bx, bz] of [[-12, -4], [12, -4], [-12, -22], [12, -22], [-28, -12], [28, -12], [0, -34]]) {
      push({ kind: 'building', surface: 'concrete', x: bx, z: bz, halfW: 4.6, halfD: 4.0, h: 6.8, color: theme.wallColors[0] });
    }
    for (const [cx, cz] of [[0, -10], [0, 8], [-20, 10], [20, 10], [-4, -18], [4, -18]]) {
      push({ kind: 'barrier', surface: 'concrete', x: cx, z: cz, halfW: 2.1, halfD: 0.55, h: 1.3, color: '#8f8b82' });
    }
  } else {
    // Vikendi Alpine Industrial: concrete bunkers, twin steel hangars & frosted cargo rows
    for (const [cx, cz] of [[-14, -10], [-14, -2], [14, -10], [14, -2], [0, -24], [0, 4]]) {
      push({ kind: 'container', surface: 'metal', x: cx, z: cz, halfW: 1.4, halfD: 3.5, h: 2.8, color: theme.containerColors[Math.floor(rand() * theme.containerColors.length)] });
    }
    push({ kind: 'building', surface: 'concrete', x: 0, z: -12, halfW: 5.5, halfD: 2.8, h: 4.6, color: theme.wallColors[0] });
    push({ kind: 'tower', surface: 'metal', x: -26, z: -22, halfW: 2.4, halfD: 2.4, h: 11.5, color: theme.wallColors[1] });
    push({ kind: 'tower', surface: 'metal', x: 26, z: 14, halfW: 2.4, halfD: 2.4, h: 11.5, color: theme.wallColors[1] });
  }

  // --- 2. Dense Tactical Battleground Across 1 km Radius (2 km × 2 km!) ---
  // Inner combat ring (40m..220m): high-density compounds, crates, containers, barriers, rocks
  for (let i = 0; i < 165; i++) {
    const a = rand() * Math.PI * 2;
    const r = 34 + rand() * 195;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const roll = rand();
    if (roll < 0.2) {
      push({ kind: 'container', surface: 'metal', x, z, halfW: rand() > 0.5 ? 3.2 : 1.35, halfD: rand() > 0.5 ? 1.35 : 3.2, h: 2.7, color: theme.containerColors[i % theme.containerColors.length] });
    } else if (roll < 0.4) {
      push({ kind: 'crate', surface: 'wood', x, z, halfW: 1.15, halfD: 1.15, h: 1.6 + rand() * 0.9, color: id === 'mustang' ? '#9e7f54' : '#8b6844' });
    } else if (roll < 0.58) {
      push({ kind: 'barrier', surface: 'concrete', x, z, halfW: rand() > 0.5 ? 2.4 : 0.5, halfD: rand() > 0.5 ? 0.5 : 2.4, h: 1.25, color: '#8a867e' });
    } else if (roll < 0.74) {
      push({ kind: 'rock', surface: 'concrete', x, z, halfW: 1.8 + rand() * 2.8, halfD: 1.8 + rand() * 2.8, h: 1.8 + rand() * 3.8, color: theme.rockColor });
    } else if (roll < 0.88) {
      push({ kind: id === 'pokhara' ? 'hut' : 'building', surface: id === 'pokhara' ? 'wood' : 'concrete', x, z, halfW: 3.6 + rand() * 2.6, halfD: 3.2 + rand() * 2.4, h: 3.8 + rand() * 3.5, color: theme.wallColors[i % theme.wallColors.length] });
    } else {
      push({ kind: id === 'mustang' ? 'silo' : 'tower', surface: 'metal', x, z, halfW: 2.2, halfD: 2.2, h: 7.5 + rand() * 4.5, color: theme.wallColors[(i + 1) % theme.wallColors.length] });
    }
  }

  // Outer 1km battleground ring (220m..920m): distant compounds, ridge boulders & outposts
  for (let i = 0; i < 190; i++) {
    const a = rand() * Math.PI * 2;
    const r = 225 + rand() * 685;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const roll = rand();
    if (roll < 0.35) {
      push({ kind: 'building', surface: 'concrete', x, z, halfW: 4.5 + rand() * 4.5, halfD: 4.0 + rand() * 4.0, h: 5 + rand() * 8, color: theme.wallColors[i % theme.wallColors.length] });
    } else if (roll < 0.68) {
      push({ kind: 'rock', surface: 'concrete', x, z, halfW: 4 + rand() * 7, halfD: 4 + rand() * 7, h: 4 + rand() * 14, color: theme.rockColor });
    } else {
      push({ kind: 'tower', surface: 'metal', x, z, halfW: 3.0, halfD: 3.0, h: 10 + rand() * 8, color: theme.wallColors[(i + 1) % theme.wallColors.length] });
    }
  }

  // Foliage clusters (non-blocking visual cover + natural sightline breakers)
  const foliageCount = id === 'pokhara' ? 360 : id === 'mustang' ? 120 : 260;
  for (let i = 0; i < foliageCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + Math.pow(rand(), 0.72) * 860;
    foliage.push({
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      scale: 0.8 + rand() * 0.9,
      kind: theme.foliageKind
    });
  }

  // Build O(1) spatial hash grid for ultra-fast collision & line-of-sight across 1 km
  const grid = new Map<string, MapObstacle[]>();
  for (const o of obstacles) {
    const x0 = Math.floor((o.x - o.halfW - 2) / CELL);
    const x1 = Math.floor((o.x + o.halfW + 2) / CELL);
    const z0 = Math.floor((o.z - o.halfD - 2) / CELL);
    const z1 = Math.floor((o.z + o.halfD + 2) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz);
        let bucket = grid.get(k);
        if (!bucket) { bucket = []; grid.set(k, bucket); }
        bucket.push(o);
      }
    }
  }

  const built: GeneratedBattleMap = { id, theme, obstacles, foliage, grid };
  cache.set(id, built);
  return built;
}

export function queryMapObstacles(map: GeneratedBattleMap, x: number, z: number, radius = 6): MapObstacle[] {
  const out = new Set<MapObstacle>();
  const x0 = Math.floor((x - radius) / CELL);
  const x1 = Math.floor((x + radius) / CELL);
  const z0 = Math.floor((z - radius) / CELL);
  const z1 = Math.floor((z + radius) / CELL);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cz = z0; cz <= z1; cz++) {
      const bucket = map.grid.get(cellKey(cx, cz));
      if (!bucket) continue;
      for (const o of bucket) out.add(o);
    }
  }
  return Array.from(out);
}

export function mapObstacleHits(map: GeneratedBattleMap, x: number, z: number, margin = 0.48): boolean {
  if (Math.hypot(x, z) > map.theme.radius) return true;
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  const bucket = map.grid.get(cellKey(cx, cz));
  if (!bucket) return false;
  for (const b of bucket) {
    if (Math.abs(x - b.x) < b.halfW + margin && Math.abs(z - b.z) < b.halfD + margin) return true;
  }
  return false;
}

/** Find a REAL tactical hiding spot directly behind a nearby obstacle opposite the threat! */
export function findTacticalCoverSpot(
  map: GeneratedBattleMap,
  botX: number,
  botZ: number,
  threatX: number,
  threatZ: number
): { x: number; z: number; peekX: number; peekZ: number; obstacle: MapObstacle } | null {
  const candidates = queryMapObstacles(map, botX, botZ, 28);
  let best: { score: number; x: number; z: number; peekX: number; peekZ: number; obstacle: MapObstacle } | null = null;

  for (const o of candidates) {
    if (o.h < 1.05) continue;
    const tx = o.x - threatX;
    const tz = o.z - threatZ;
    const tLen = Math.hypot(tx, tz) || 1;
    // Place hiding spot on the EXACT far side of the obstacle opposite the player!
    const ax = tx / tLen;
    const az = tz / tLen;
    const hx = o.x + ax * (o.halfW + 1.05);
    const hz = o.z + az * (o.halfD + 1.05);
    if (mapObstacleHits(map, hx, hz, 0.45)) continue;

    // Lateral peek point beside the obstacle edge so the bot leans/steps out to fire
    const px = hx + (-az) * (o.halfW + 1.15);
    const pz = hz + ax * (o.halfD + 1.15);

    const dBot = Math.hypot(hx - botX, hz - botZ);
    const dThreat = Math.hypot(hx - threatX, hz - threatZ);
    if (dThreat < 6 || dThreat > 65) continue;

    const score = dBot + Math.abs(dThreat - 22) * 0.45;
    if (!best || score < best.score) {
      best = { score, x: hx, z: hz, peekX: px, peekZ: pz, obstacle: o };
    }
  }
  return best ? { x: best.x, z: best.z, peekX: best.peekX, peekZ: best.peekZ, obstacle: best.obstacle } : null;
}

/** Fast spatial-hash raycast against solid 1 km map obstacles (wood huts/crates allow wallbangs!) */
export function rayHitsMapCover(
  map: GeneratedBattleMap,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxT: number
): { t: number; metal: boolean; surface: SurfaceType; obstacle: MapObstacle } | null {
  const checked = new Set<number>();
  let bestT = maxT;
  let bestObs: MapObstacle | null = null;
  let bestFound = false;
  const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
  const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

  // Step through 32m coarse cells along the ray (only a handful of lookups even at 120m!)
  const steps = Math.max(1, Math.ceil(maxT / 16));
  const stepLen = maxT / steps;
  for (let s = 0; s <= steps; s++) {
    const px = ox + dx * (s * stepLen);
    const pz = oz + dz * (s * stepLen);
    const cx = Math.floor(px / CELL);
    const cz = Math.floor(pz / CELL);
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        const bucket = map.grid.get(cellKey(cx + gx, cz + gz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const b = bucket[i];
          if (checked.has(b.id)) continue;
          checked.add(b.id);
          const tx1 = (b.x - b.halfW - ox) * invX;
          const tx2 = (b.x + b.halfW - ox) * invX;
          const ty1 = (0 - oy) * invY;
          const ty2 = (b.h - oy) * invY;
          const tz1 = (b.z - b.halfD - oz) * invZ;
          const tz2 = (b.z + b.halfD - oz) * invZ;
          const tmin = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2), Math.min(tz1, tz2));
          const tmax = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2), Math.max(tz1, tz2));
          if (tmax >= Math.max(0.05, tmin) && tmin < bestT && tmin > 0.05) {
            bestT = tmin;
            bestObs = b;
            bestFound = true;
          }
        }
      }
    }
    if (bestFound && bestT < s * stepLen) break;
  }

  if (!bestObs) return null;
  const hit = bestObs as MapObstacle;
  return { t: bestT, metal: hit.surface === 'metal', surface: hit.surface, obstacle: hit };
}
