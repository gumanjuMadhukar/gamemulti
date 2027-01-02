import { EquippedLoadout, InventoryCategory, UserSettings } from '../types';

export interface RankTierDef {
  name: string;
  minRp: number;
  color: string;
}

export const RANK_TIERS: RankTierDef[] = [
  { name: 'Bronze V', minRp: 800, color: '#a16207' },
  { name: 'Silver III', minRp: 1300, color: '#94a3b8' },
  { name: 'Gold V', minRp: 1500, color: '#eab308' },
  { name: 'Gold II', minRp: 1700, color: '#facc15' },
  { name: 'Platinum V', minRp: 2000, color: '#22d3ee' },
  { name: 'Platinum II', minRp: 2200, color: '#06b6d4' },
  { name: 'Diamond V', minRp: 2500, color: '#818cf8' },
  { name: 'Diamond III', minRp: 2700, color: '#6366f1' },
  { name: 'Diamond I', minRp: 2900, color: '#a855f7' },
  { name: 'Crown V', minRp: 3200, color: '#ec4899' },
  { name: 'Crown III', minRp: 3500, color: '#f43f5e' },
  { name: 'Crown I', minRp: 3700, color: '#fb7185' },
  { name: 'Ace', minRp: 4200, color: '#f97316' },
  { name: 'Conqueror', minRp: 4700, color: '#ef4444' }
];

export function rankTierOf(rp: number): RankTierDef {
  let cur = RANK_TIERS[0];
  for (const t of RANK_TIERS) {
    if (rp >= t.minRp) cur = t;
  }
  return cur;
}

export function nextRankTierOf(rp: number): RankTierDef | null {
  return RANK_TIERS.find((t) => t.minRp > rp) || null;
}

export function computeLocalRpDelta(mode: 'tdm' | 'classic' | 'ranked' | 'arcade', placement: number, totalPlayers: number, kills: number, headshots: number, damage: number): number {
  const ratio = 1 - (placement - 1) / Math.max(1, totalPlayers - 1);
  if (mode === 'ranked') return Math.round(ratio * 48 - 18 + kills * 7 + headshots * 2 + damage / 180);
  if (mode === 'classic') return Math.round(ratio * 18 + kills * 3);
  if (mode === 'tdm') return Math.round(kills * 2 + (placement === 1 ? 8 : 0));
  return 0;
}

export interface CosmeticItem {
  id: string;
  name: string;
  category: InventoryCategory;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  color: string;
  accent: string;
  costBp: number;
  weaponKey?: 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'knife';
}

export const COSMETIC_CATALOG: CosmeticItem[] = [
  // Outfits
  { id: 'outfit-ranger', name: 'Himalayan Ranger', category: 'outfit', rarity: 'common', color: '#46523c', accent: '#6d7a5c', costBp: 0 },
  { id: 'outfit-slate', name: 'Urban Shadow Ops', category: 'outfit', rarity: 'rare', color: '#2b3644', accent: '#485b70', costBp: 400 },
  { id: 'outfit-desert', name: 'Mustang Sand Viper', category: 'outfit', rarity: 'epic', color: '#7a6346', accent: '#b09169', costBp: 750 },
  { id: 'outfit-crimson', name: 'Gurkha Crimson Guard', category: 'outfit', rarity: 'legendary', color: '#5e2426', accent: '#c2410c', costBp: 1200 },
  // Helmets
  { id: 'helm-tac-olive', name: 'Ops-Core Olive', category: 'helmet', rarity: 'common', color: '#3b4232', accent: '#1f2428', costBp: 0 },
  { id: 'helm-spec-black', name: 'Spec-Ops Carbon', category: 'helmet', rarity: 'rare', color: '#1f2428', accent: '#38bdf8', costBp: 350 },
  { id: 'helm-spetz-gold', name: 'Level-3 Sovereign', category: 'helmet', rarity: 'legendary', color: '#3a342a', accent: '#eab308', costBp: 950 },
  // Backpacks
  { id: 'bag-assault-tan', name: 'Assault Pack Tan', category: 'backpack', rarity: 'common', color: '#6b5c46', accent: '#3e3528', costBp: 0 },
  { id: 'bag-recon-slate', name: 'Recon Pack Slate', category: 'backpack', rarity: 'rare', color: '#2c353d', accent: '#64748b', costBp: 300 },
  { id: 'bag-medic-red', name: 'Combat Medic Pack', category: 'backpack', rarity: 'epic', color: '#5b2b2b', accent: '#f8fafc', costBp: 600 },
  // Weapon Skins
  { id: 'skin-m4-graphite', name: 'M416 Graphite', category: 'weapon_skin', weaponKey: 'rifle', rarity: 'common', color: '#2a2e33', accent: '#5a5346', costBp: 0 },
  { id: 'skin-m4-arctic', name: 'M416 Glacier', category: 'weapon_skin', weaponKey: 'rifle', rarity: 'legendary', color: '#3b5c73', accent: '#a5f3fc', costBp: 900 },
  { id: 'skin-m4-gold', name: 'M416 Royal Brass', category: 'weapon_skin', weaponKey: 'rifle', rarity: 'epic', color: '#383024', accent: '#facc15', costBp: 650 },
  { id: 'skin-awm-olive', name: 'AWM Tundra Olive', category: 'weapon_skin', weaponKey: 'sniper', rarity: 'common', color: '#495440', accent: '#1e2226', costBp: 0 },
  { id: 'skin-awm-crimson', name: 'AWM Bloodline', category: 'weapon_skin', weaponKey: 'sniper', rarity: 'epic', color: '#5e1f22', accent: '#f87171', costBp: 700 },
  { id: 'skin-s12-carbon', name: 'S12K Carbon', category: 'weapon_skin', weaponKey: 'shotgun', rarity: 'common', color: '#272a2e', accent: '#4b5563', costBp: 0 },
  { id: 'skin-p92-matte', name: 'P92 Matte Black', category: 'weapon_skin', weaponKey: 'pistol', rarity: 'common', color: '#25292e', accent: '#52525b', costBp: 0 },
  { id: 'skin-karambit-steel', name: 'Karambit Brushed Steel', category: 'weapon_skin', weaponKey: 'knife', rarity: 'common', color: '#b9c2cc', accent: '#e2e8f0', costBp: 0 },
  { id: 'skin-karambit-fade', name: 'Karambit Tiger Tooth', category: 'weapon_skin', weaponKey: 'knife', rarity: 'legendary', color: '#ca8a04', accent: '#fde047', costBp: 800 }
];

export interface SeasonTask {
  id: string;
  title: string;
  desc: string;
  target: number;
  bpReward: number;
  xpReward: number;
  metric: 'kills' | 'matches' | 'wins' | 'damage';
}

export const SEASON_TASKS: SeasonTask[] = [
  { id: 's01-first-drop', title: 'First Deployment', desc: 'Complete 1 match in Classic, Ranked, or Arcade.', target: 1, bpReward: 200, xpReward: 120, metric: 'matches' },
  { id: 's01-eliminator', title: 'Warehouse Sweeper', desc: 'Score 5 eliminations across any mode.', target: 5, bpReward: 350, xpReward: 180, metric: 'kills' },
  { id: 's01-sharpshooter', title: 'Damage Dealer', desc: 'Deal 600 total tactical damage.', target: 600, bpReward: 400, xpReward: 220, metric: 'damage' },
  { id: 's01-winner', title: 'Winner Chicken Dinner', desc: 'Secure 1st place Victory in any match.', target: 1, bpReward: 650, xpReward: 350, metric: 'wins' },
  { id: 's01-veteran', title: 'Season Veteran', desc: 'Accumulate 20 eliminations in Season 01.', target: 20, bpReward: 900, xpReward: 500, metric: 'kills' }
];

export const DEFAULT_LOADOUT: EquippedLoadout = {
  outfitId: 'outfit-ranger',
  helmetId: 'helm-tac-olive',
  backpackId: 'bag-assault-tan',
  weaponSkins: {
    rifle: 'skin-m4-graphite',
    pistol: 'skin-p92-matte',
    shotgun: 'skin-s12-carbon',
    sniper: 'skin-awm-olive',
    knife: 'skin-karambit-steel'
  }
};

export const DEFAULT_SETTINGS: UserSettings = {
  v: 2,
  aa: 'max',
  dynamicRes: true,
  style: 'classic',
  brightness: 1,
  filmEffects: true,
  fov: 56,
  drawDistance: 1,
  showRadar: true,
  voiceVol: 0.8,
  touchSens: 1,
  touchAccel: 0.35,
  stickMode: 'float',
  touchAim: 'both',
  touchDrive: 'stick',
  touchOpacity: 0.85,
  leftFire: true,
  haptics: true,
  doubleTap: 'none',
  twoFingerTap: 'none',
  vehicleSens: 1,
  adsSens: 1,
  adsToggle: false,
  mouseSteer: true,
  gyro: 'off',
  gyroSens: 1,
  gyroAdsSens: 1,
  gyroScopeSens: 1,
  gyroInvertY: false,
  gyroSteer: false,
  quality: 'medium',
  renderScale: 1.0,
  shadows: true,
  fpsCap: 60,
  masterVol: 0.85,
  sfxVol: 0.9,
  radioVol: 0.45,
  crosshairColor: '#fde047',
  crosshairSize: 8,
  crosshairGap: 6,
  crosshairDot: true,
  sensitivity: 1.0,
  scope2xSens: 1,
  scope4xSens: 1,
  scope8xSens: 1,
  invertY: false,
  keybinds: {
    moveForward: 'w',
    moveBack: 's',
    moveLeft: 'a',
    moveRight: 'd',
    sprint: 'shift',
    jump: ' ',
    crouch: 'c',
    freeLook: 'alt',
    reload: 'r',
    fireMode: 'v',
    interact: 'e',
    vehicle: 'f',
    heal: 'z',
    melee: 'q',
    grenade: 'g',
    holster: 'h'
  }
};
