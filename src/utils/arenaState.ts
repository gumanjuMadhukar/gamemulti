import { getBattleMap, mapObstacleHits } from '../data/battleMaps';
import type { HouseBlueprint } from '../scene/BuildingSystem';
import { PlayerController } from '../scene/PlayerController';
import type { DeathBoxData, FireMode, StanceMode } from '../types';

/** Shared live Pochinki town & human stance/vault/stair bridge between ArenaShooter and PlayerBike. */
export const pochinkiState = {
  activeHouses: [] as HouseBlueprint[],
  playerCtrl: new PlayerController()
};

export type TeamId = 'solo' | 'alpha' | 'bravo';

export interface ArenaWeaponDef {
  id: 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'knife';
  label: string;
  key: '1' | '2' | '3' | '4' | '5';
  price: number;
  magSize: number;
  reloadSec: number;
  damage: number;
  pellets: number;
  spread: number;
  cooldown: number;
  auto: boolean;
  recoilPitch: number;
  color: string;
  pitch: number;
  range: number;
}

export const ARENA_WEAPONS: ArenaWeaponDef[] = [
  { id: 'pistol', label: 'P92 Pistol', key: '1', price: 0, magSize: 12, reloadSec: 1.05, damage: 28, pellets: 1, spread: 0.008, cooldown: 0.21, auto: false, recoilPitch: 0.011, color: '#fde047', pitch: 390, range: 65 },
  { id: 'rifle', label: 'M416 Rifle', key: '2', price: 350, magSize: 30, reloadSec: 1.55, damage: 27, pellets: 1, spread: 0.012, cooldown: 0.09, auto: true, recoilPitch: 0.0085, color: '#fb923c', pitch: 260, range: 85 },
  { id: 'shotgun', label: 'S12K Shotgun', key: '3', price: 300, magSize: 6, reloadSec: 1.75, damage: 21, pellets: 6, spread: 0.068, cooldown: 0.52, auto: false, recoilPitch: 0.025, color: '#f87171', pitch: 140, range: 26 },
  { id: 'sniper', label: 'AWM Sniper', key: '4', price: 650, magSize: 5, reloadSec: 2.0, damage: 105, pellets: 1, spread: 0.0018, cooldown: 0.85, auto: false, recoilPitch: 0.032, color: '#38bdf8', pitch: 110, range: 110 },
  { id: 'knife', label: 'Karambit', key: '5', price: 0, magSize: 1, reloadSec: 0.1, damage: 55, pellets: 1, spread: 0.02, cooldown: 0.38, auto: false, recoilPitch: 0.004, color: '#cbd5e1', pitch: 620, range: 3.8 }
];

export interface ArenaCoverBox {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  h: number;
}

/** Shared solid cover boxes for BOTH player & AI bot collision in Battle Arena */
export const ARENA_COVER_BOXES: ArenaCoverBox[] = [
  // Warehouse left & right corrugated walls
  { x: -6.8, z: -5.0, halfW: 0.42, halfD: 5.3, h: 6.0 },
  { x: 6.8, z: -5.0, halfW: 0.42, halfD: 5.3, h: 6.0 },
  // Shipping containers (exact axis-aligned bounds matching rendered containers)
  { x: -13.5, z: -2.5, halfW: 1.35, halfD: 3.4, h: 2.7 },
  { x: 13.5, z: -1.5, halfW: 1.35, halfD: 3.4, h: 2.7 },
  { x: -8.5, z: 13.0, halfW: 2.7, halfD: 1.3, h: 2.5 },
  { x: 8.5, z: 13.0, halfW: 2.7, halfD: 1.3, h: 2.5 },
  // Timber log pile
  { x: 11.2, z: -9.5, halfW: 2.1, halfD: 1.15, h: 1.6 },
  // Tactical CS wooden crate stacks (mid cover)
  { x: -2.8, z: 2.2, halfW: 0.95, halfD: 0.95, h: 1.55 },
  { x: 3.2, z: -12.2, halfW: 0.95, halfD: 0.95, h: 1.55 },
  { x: -3.2, z: -12.2, halfW: 0.95, halfD: 0.95, h: 1.55 },
  // Concrete Jersey flank barrier (replaces non-colliding floating ramp)
  { x: -8.8, z: 4.5, halfW: 0.48, halfD: 2.35, h: 1.15 }
];

export function arenaCoverHits(x: number, z: number, margin = 0.45): boolean {
  const map = getBattleMap(arenaState.activeMapId);
  return mapObstacleHits(map, x, z, margin);
}

export interface KillFeedEntry {
  id: number;
  text: string;
  team: TeamId;
  headshot?: boolean;
  ts: number;
}

export interface DamagePopup {
  id: number;
  label: string;
  zone: 'head' | 'chest' | 'limb';
  ts: number;
}

export interface RadarBlip {
  x: number;
  z: number;
  kind: 'ally' | 'enemy' | 'drop';
}

export interface ScoreRow {
  name: string;
  team: TeamId;
  kills: number;
  deaths: number;
  headshots: number;
  damage: number;
  isYou?: boolean;
}

/** Shared live Arena TDM + Counter-Strike state read inside useFrame & HUD without heavy prop drilling */
export const arenaState = {
  active: false,
  activeMapId: 'kathmandu',
  fpv: true,
  team: 'alpha' as TeamId,
  weaponIdx: 1,
  ammo: [12, 30, 6, 5, 1],
  ownedWeapons: [true, true, true, true, true],
  reloading: false,
  reloadEndsAt: 0,
  ads: false,
  crouching: false,
  stance: 'stand' as StanceMode,
  lean: 0 as -1 | 0 | 1,
  freeLookActive: false,
  freeLookYaw: 0,
  fireMode: 'auto' as FireMode,
  shotCount: 0,
  holstered: false,
  inCover: false,
  cloakUntil: -10,
  cloakCooldownUntil: -10,
  armorActiveUntil: -10,
  armorCooldownUntil: -10,
  dashCooldownUntil: -10,
  smartVisionUntil: -10,
  smartVisionCooldownUntil: -10,
  skinColor: '#262a2e',
  skinAccent: '#5a5346',
  deathBoxes: [] as DeathBoxData[],
  nearDeathBox: null as DeathBoxData | null,
  lootOpen: false,
  radioCallout: null as { text: string; ts: number } | null,
  aimPitch: 0,
  recoilKick: 0,
  shotFlashAt: -10,
  sensitivity: 1.0,
  invertY: false,
  damageFlashAt: -10,
  damageAngleDeg: 0,
  flashBlindSec: 0,
  spreadBloom: 0,
  hitAt: -10,
  killAt: -10,
  lastHitZone: 'chest' as 'head' | 'chest' | 'limb',
  lastPopup: null as DamagePopup | null,
  streakBanner: null as { label: string; sub: string; ts: number } | null,
  kills: 0,
  deaths: 0,
  damageDealt: 0,
  streak: 0,
  firstBloodDone: false,
  alphaScore: 0,
  bravoScore: 0,
  targetScore: 40,
  matchLeftSec: 600,
  /** How a shared match ended; empty while it runs */
  result: '' as '' | 'alpha' | 'bravo' | 'draw',
  respawnLeftSec: 0,
  spawnProtectUntil: 0,
  pingMs: 0,
  fps: 60,
  botsEnabled: true,
  headshots: 0,
  shotsFired: 0,
  shotsHit: 0,
  armor: 50,
  helmet: true,
  grenades: 2,
  flashbangs: 1,
  medkits: 2,
  buyMenuOpen: false,
  scoreboardOpen: false,
  radarBlips: [] as RadarBlip[],
  scoreboardRows: [] as ScoreRow[],
  killFeed: [] as KillFeedEntry[],
  pointerLocked: false,
  dropsNearPrompt: ''
};

let feedSeq = 0;
export function pushKillFeed(text: string, team: TeamId, headshot = false) {
  arenaState.killFeed.unshift({ id: ++feedSeq, text, team, headshot, ts: performance.now() / 1000 });
  if (arenaState.killFeed.length > 5) arenaState.killFeed.length = 5;
}

export function pushDamagePopup(dmg: number, zone: 'head' | 'chest' | 'limb') {
  arenaState.lastHitZone = zone;
  arenaState.lastPopup = {
    id: ++feedSeq,
    label: zone === 'head' ? `HEADSHOT -${dmg}!` : zone === 'chest' ? `CHEST -${dmg}` : `-${dmg}`,
    zone,
    ts: performance.now() / 1000
  };
}

export function announceKillStreak(streak: number, firstBlood: boolean) {
  const now = performance.now() / 1000;
  if (firstBlood) {
    arenaState.streakBanner = { label: 'FIRST BLOOD!', sub: '+NPR 100 Opening Bonus', ts: now };
    return;
  }
  const map: Record<number, { label: string; sub: string }> = {
    2: { label: 'DOUBLE KILL', sub: '2 Eliminations in a row' },
    3: { label: 'TRIPLE KILL', sub: 'On fire!' },
    4: { label: 'QUADRA KILL', sub: 'Squad wipe incoming!' },
    5: { label: 'RAMPAGE!', sub: '5 Streak!' }
  };
  if (streak >= 6) {
    arenaState.streakBanner = { label: 'UNSTOPPABLE!', sub: `${streak} Kill Streak!` , ts: now };
  } else if (map[streak]) {
    arenaState.streakBanner = { ...map[streak], ts: now };
  }
}

export function resetArenaWeapons() {
  arenaState.ammo = ARENA_WEAPONS.map((w) => w.magSize);
  arenaState.reloading = false;
  arenaState.ads = false;
  arenaState.crouching = false;
  arenaState.spreadBloom = 0;
  arenaState.respawnLeftSec = 0;
  arenaState.spawnProtectUntil = performance.now() / 1000 + 2.5;
  arenaState.armor = 100;
  arenaState.helmet = true;
  arenaState.stance = 'stand';
  arenaState.lean = 0;
  arenaState.freeLookActive = false;
  arenaState.freeLookYaw = 0;
  arenaState.shotCount = 0;
  arenaState.nearDeathBox = null;
  arenaState.lootOpen = false;
  arenaState.dropsNearPrompt = '';
}

export function resetArenaMatch() {
  resetArenaWeapons();
  arenaState.alphaScore = 0;
  arenaState.bravoScore = 0;
  arenaState.result = '';
  arenaState.kills = 0;
  arenaState.deaths = 0;
  arenaState.damageDealt = 0;
  arenaState.streak = 0;
  arenaState.firstBloodDone = false;
  arenaState.streakBanner = null;
  arenaState.headshots = 0;
  arenaState.shotsFired = 0;
  arenaState.shotsHit = 0;
  arenaState.armor = 50;
  arenaState.helmet = true;
  arenaState.grenades = 2;
  arenaState.flashbangs = 1;
  arenaState.medkits = 2;
  arenaState.buyMenuOpen = false;
  arenaState.scoreboardOpen = false;
  arenaState.deathBoxes = [];
  arenaState.nearDeathBox = null;
  arenaState.lootOpen = false;
  arenaState.fireMode = 'auto';
  arenaState.holstered = false;
  arenaState.inCover = false;
  arenaState.cloakUntil = -10;
  arenaState.cloakCooldownUntil = -10;
  arenaState.armorActiveUntil = -10;
  arenaState.armorCooldownUntil = -10;
  arenaState.dashCooldownUntil = -10;
  arenaState.smartVisionUntil = -10;
  arenaState.smartVisionCooldownUntil = -10;
  arenaState.radioCallout = null;
  arenaState.flashBlindSec = 0;
  arenaState.matchLeftSec = 600;
  arenaState.killFeed = [];
  arenaState.lastPopup = null;
  arenaState.radarBlips = [];
  arenaState.scoreboardRows = [];
  arenaState.aimPitch = 0;
  arenaState.damageFlashAt = -10;
  arenaState.hitAt = -10;
  arenaState.killAt = -10;
}
if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __arena: arenaState });
