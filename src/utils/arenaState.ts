export type TeamId = 'solo' | 'alpha' | 'bravo';

export interface ArenaWeaponDef {
  id: 'pistol' | 'rifle' | 'shotgun' | 'sniper';
  label: string;
  key: '1' | '2' | '3' | '4';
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
}

export const ARENA_WEAPONS: ArenaWeaponDef[] = [
  { id: 'pistol', label: 'P92 Pistol', key: '1', magSize: 12, reloadSec: 1.1, damage: 28, pellets: 1, spread: 0.008, cooldown: 0.22, auto: false, recoilPitch: 0.011, color: '#fde047', pitch: 390 },
  { id: 'rifle', label: 'M416 Rifle', key: '2', magSize: 30, reloadSec: 1.65, damage: 27, pellets: 1, spread: 0.013, cooldown: 0.09, auto: true, recoilPitch: 0.009, color: '#fb923c', pitch: 260 },
  { id: 'shotgun', label: 'S12K Shotgun', key: '3', magSize: 6, reloadSec: 1.85, damage: 20, pellets: 6, spread: 0.068, cooldown: 0.54, auto: false, recoilPitch: 0.026, color: '#f87171', pitch: 140 },
  { id: 'sniper', label: 'AWM Sniper', key: '4', magSize: 5, reloadSec: 2.1, damage: 95, pellets: 1, spread: 0.002, cooldown: 0.85, auto: false, recoilPitch: 0.032, color: '#38bdf8', pitch: 110 }
];

export interface KillFeedEntry {
  id: number;
  text: string;
  team: TeamId;
  ts: number;
}

export interface DamagePopup {
  id: number;
  label: string;
  zone: 'head' | 'chest' | 'limb';
  ts: number;
}

/** Shared live Arena TDM state read inside useFrame & HUD without heavy prop drilling */
export const arenaState = {
  active: false,
  team: 'alpha' as TeamId,
  weaponIdx: 1,
  ammo: [12, 30, 6, 5],
  reloading: false,
  reloadEndsAt: 0,
  ads: false,
  aimPitch: 0,
  sensitivity: 1.0,
  invertY: false,
  damageFlashAt: -10,
  spreadBloom: 0,
  hitAt: -10,
  killAt: -10,
  lastHitZone: 'chest' as 'head' | 'chest' | 'limb',
  lastPopup: null as DamagePopup | null,
  kills: 0,
  deaths: 0,
  streak: 0,
  alphaScore: 0,
  bravoScore: 0,
  targetScore: 40,
  matchLeftSec: 600,
  respawnLeftSec: 0,
  pingMs: 0,
  fps: 60,
  botsEnabled: true,
  headshots: 0,
  shotsFired: 0,
  shotsHit: 0,
  killFeed: [] as KillFeedEntry[],
  pointerLocked: false,
  dropsNearPrompt: ''
};

let feedSeq = 0;
export function pushKillFeed(text: string, team: TeamId) {
  arenaState.killFeed.unshift({ id: ++feedSeq, text, team, ts: performance.now() / 1000 });
  if (arenaState.killFeed.length > 4) arenaState.killFeed.length = 4;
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

export function resetArenaWeapons() {
  arenaState.ammo = ARENA_WEAPONS.map((w) => w.magSize);
  arenaState.reloading = false;
  arenaState.ads = false;
  arenaState.spreadBloom = 0;
  arenaState.respawnLeftSec = 0;
  arenaState.dropsNearPrompt = '';
}
