export type TeamId = 'solo' | 'alpha' | 'bravo';

export interface ArenaWeaponDef {
  id: 'pistol' | 'rifle' | 'shotgun';
  label: string;
  key: '1' | '2' | '3';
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
  { id: 'pistol', label: 'P92 Pistol', key: '1', magSize: 12, reloadSec: 1.15, damage: 28, pellets: 1, spread: 0.008, cooldown: 0.22, auto: false, recoilPitch: 0.012, color: '#fde047', pitch: 390 },
  { id: 'rifle', label: 'M416 Rifle', key: '2', magSize: 30, reloadSec: 1.75, damage: 26, pellets: 1, spread: 0.014, cooldown: 0.095, auto: true, recoilPitch: 0.01, color: '#fb923c', pitch: 260 },
  { id: 'shotgun', label: 'S12K Shotgun', key: '3', magSize: 6, reloadSec: 1.9, damage: 19, pellets: 6, spread: 0.068, cooldown: 0.56, auto: false, recoilPitch: 0.028, color: '#f87171', pitch: 140 }
];

export interface KillFeedEntry {
  id: number;
  text: string;
  team: TeamId;
  ts: number;
}

/** Shared live Arena state read inside useFrame & HUD without heavy prop drilling */
export const arenaState = {
  active: false,
  team: 'alpha' as TeamId,
  weaponIdx: 1,
  ammo: [12, 30, 6],
  reloading: false,
  reloadEndsAt: 0,
  ads: false,
  aimPitch: 0, // vertical look angle in radians (-0.55 .. +0.55)
  sensitivity: 1.0,
  invertY: false,
  damageFlashAt: -10,
  spreadBloom: 0,
  hitAt: -10,
  killAt: -10,
  kills: 0,
  deaths: 0,
  streak: 0,
  alphaScore: 0,
  bravoScore: 0,
  killFeed: [] as KillFeedEntry[],
  pointerLocked: false
};

let feedSeq = 0;
export function pushKillFeed(text: string, team: TeamId) {
  arenaState.killFeed.unshift({ id: ++feedSeq, text, team, ts: performance.now() / 1000 });
  if (arenaState.killFeed.length > 4) arenaState.killFeed.length = 4;
}

export function resetArenaWeapons() {
  arenaState.ammo = ARENA_WEAPONS.map((w) => w.magSize);
  arenaState.reloading = false;
  arenaState.ads = false;
  arenaState.spreadBloom = 0;
}
