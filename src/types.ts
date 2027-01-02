import { CityId } from './data/cities';

export type TimeMode = 'morning' | 'golden' | 'dusk' | 'night' | 'vice';
export type WeatherMode = 'clear' | 'rain' | 'mist';
export type CameraMode = 'chase' | 'close' | 'fpv';
export type GameMode = 'Free Ride' | 'Checkpoint Race' | 'Collect & Earn' | 'Battle Arena' | 'Classic Battle' | 'Vice City' | 'Helicopter';

export type MatchMode = 'tdm' | 'classic' | 'ranked' | 'arcade';
export type TeamSize = 'solo' | 'duo' | 'squad';
export type FireMode = 'auto' | 'semi';
export type SurfaceType = 'concrete' | 'wood' | 'metal' | 'dirt' | 'player';
export type StanceMode = 'stand' | 'crouch' | 'prone';
export type BrPhase = 'staging' | 'plane' | 'parachute' | 'combat' | 'ended';
export type InventoryCategory = 'outfit' | 'helmet' | 'backpack' | 'weapon_skin' | 'vehicle' | 'property' | 'battle_pass' | 'emote';
export type UserRole = 'player' | 'moderator' | 'admin';
export type BanStatus = 'active' | 'muted' | 'temp_ban' | 'perm_ban';
export type ReleaseStatus = 'live' | 'beta' | 'maintenance' | 'disabled';
export type FlagshipMode = 'pubg' | 'csgo' | 'vice' | 'race';
export type BatteryPreset = 'battery' | 'balanced' | 'ultra';

export interface RoadSeg {
  x: number;
  z: number;
  len: number;
  rotY: number;
  width: number;
  /** Open to motor traffic, not a footpath or steps */
  drivable: boolean;
  /** Optional unpaved surface flag used by valley streaming */
  earth?: boolean;
  /** Optional street name */
  name?: string;
}

export interface BuildingFootprint {
  points: [number, number][];
  cx: number;
  cz: number;
  h: number;
  color: string;
}

export interface Landmark {
  id: string;
  name: string;
  ne: string;
  x: number;
  z: number;
  kind: 'temple' | 'tower' | 'stupa' | 'market' | 'home' | 'cafe';
}

export interface LandmarkPin {
  id: string;
  name: string;
  sx: number;
  sy: number;
  dist: number;
}

export interface HomeState {
  doorOpen: boolean;
  winLeftOpen: boolean;
  winRightOpen: boolean;
  winUpOpen: boolean;
}

export interface Collectible {
  id: string;
  x: number;
  z: number;
  kind: 'coin' | 'checkpoint';
  taken: boolean;
}

export interface HudState {
  speedKmh: number;
  rpm: number;
  gear: number;
  mounted: boolean;
  floorY: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  areaName: string;
  cityId: CityId;
  gameMode: GameMode;
  osmRoads: number;
  osmBuildings: number;
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  cameraMode: CameraMode;
  headlightOn: boolean;
  /** Litres left in the tank */
  fuel: number;
  engineOn: boolean;
  /** -1 left, 1 right, 2 hazard */
  indicator: -1 | 0 | 1 | 2;
  soundOn: boolean;
  nearTempleFast: boolean;
  toast: string;
  targetId: string;
  targetDist: number;
  targetBearingDeg: number;
  prompt: string;
  npr: number;
  xp: number;
  level: number;
  hp: number;
  armor: number;
  wantedStars: number;
  chiyaCount: number;
  momoCount: number;
  coinsCollected: number;
  missionsCompleted: number;
  wins: number;
  raceTimer: number;
  raceActive: boolean;
  checkpointIdx: number;
  checkpointTotal: number;
  shakingHands: boolean;
  attacking: '' | 'punch' | 'kick';
  micActive: boolean;
}

/* ===== Cloud Profile, Inventory, Settings & Match History ===== */

export interface Keybinds {
  moveForward: string;
  moveBack: string;
  moveLeft: string;
  moveRight: string;
  sprint: string;
  jump: string;
  crouch: string;
  freeLook: string;
  reload: string;
  fireMode: string;
  interact: string;
  vehicle: string;
  heal: string;
  melee: string;
  grenade: string;
  holster: string;
}

export type TouchGesture = 'none' | 'aim' | 'jump' | 'crouch' | 'reload' | 'heal' | 'view';

export interface UserSettings {
  /** Which version of these settings was saved */
  v: number;
  /** smaa smooths the finished picture; msaa samples every edge four times; max does both */
  aa: 'off' | 'smaa' | 'msaa' | 'max';
  /** Lower the resolution for a moment when the frame rate drops */
  dynamicRes: boolean;
  style: 'classic' | 'colorful' | 'realistic' | 'soft' | 'movie';
  brightness: number;
  filmEffects: boolean;
  fov: number;
  drawDistance: number;
  showRadar: boolean;
  voiceVol: number;
  touchSens: number;
  /** How much further a quick swipe turns than a slow one; 0 is the same */
  touchAccel: number;
  /** fixed stays in place, float appears under the thumb, follow also comes along with it */
  stickMode: 'fixed' | 'float' | 'follow';
  touchAim: 'tap' | 'hold' | 'both';
  /** Steering on a touch screen: with the stick, or with two arrows */
  touchDrive: 'stick' | 'buttons';
  touchOpacity: number;
  /** A second fire button for the left hand */
  leftFire: boolean;
  haptics: boolean;
  doubleTap: TouchGesture;
  twoFingerTap: TouchGesture;
  vehicleSens: number;
  adsSens: number;
  adsToggle: boolean;
  mouseSteer: boolean;
  gyro: 'off' | 'scope' | 'always';
  gyroSens: number;
  gyroAdsSens: number;
  gyroScopeSens: number;
  gyroInvertY: boolean;
  gyroSteer: boolean;
  quality: 'low' | 'medium' | 'high';
  renderScale: number;
  shadows: boolean;
  fpsCap: number;
  masterVol: number;
  sfxVol: number;
  radioVol: number;
  crosshairColor: string;
  crosshairSize: number;
  crosshairGap: number;
  crosshairDot: boolean;
  sensitivity: number;
  scope2xSens: number;
  scope4xSens: number;
  scope8xSens: number;
  invertY: boolean;
  keybinds: Keybinds;
}

export interface EquippedLoadout {
  outfitId: string;
  helmetId: string;
  backpackId: string;
  weaponSkins: Record<'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'knife', string>;
}

export interface InventoryItemRef {
  itemId: string;
  category: InventoryCategory;
}

export interface MatchHistoryRow {
  id: number;
  mode: MatchMode;
  map_id: string;
  team_size: TeamSize;
  placement: number;
  total_players: number;
  kills: number;
  headshots: number;
  damage: number;
  survival_sec: number;
  rp_delta: number;
  xp_earned: number;
  bp_earned: number;
  played_at: string;
}

export interface PlayerProfile {
  id: number;
  email: string;
  username: string;
  role?: UserRole;
  banStatus?: BanStatus;
  avatarId: string;
  level: number;
  xp: number;
  rankTier: string;
  rankPoints: number;
  seasonId: string;
  currencies: { bp: number; uc: number; silver: number };
  stats: { matches: number; wins: number; kills: number; damage: number };
  ownedInventory: InventoryItemRef[];
  equippedLoadout: EquippedLoadout;
  claimedRewards: string[];
  userSettings: UserSettings;
  matchHistory: MatchHistoryRow[];
  isGuest?: boolean;
}

export interface ManifestChunk {
  id: string;
  name: string;
  mode: MatchMode;
  url: string;
  version: string;
  required: boolean;
  description: string;
  sizeBytes: number;
  hash: string;
  available: boolean;
}

export interface DownloadProgress {
  id: string;
  status: 'idle' | 'downloading' | 'cached' | 'error';
  loaded: number;
  total: number;
  pct: number;
  speedMbps: number;
  error?: string;
}

export interface DeathBoxItem {
  id: string;
  kind: 'weapon' | 'ammo' | 'medkit' | 'grenade' | 'flashbang' | 'armor';
  label: string;
  qty: number;
  weaponIdx?: number;
}

export interface DeathBoxData {
  id: number;
  ownerName: string;
  x: number;
  z: number;
  items: DeathBoxItem[];
  createdAt: number;
}

export interface GameReleaseConfig {
  id: string;
  label: string;
  status: ReleaseStatus;
  version: string;
  xp_multiplier: number;
  bp_multiplier: number;
  banner_message: string;
  force_update: number;
}

export interface StoreItemDef {
  id: string;
  name: string;
  category: InventoryCategory;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  price_bp: number;
  price_uc: number;
  discount_pct: number;
  color_hex: string;
  accent_hex: string;
  description: string;
  active?: number;
}

export interface LeaderboardRow {
  username: string;
  level: number;
  rank_tier: string;
  rank_points: number;
  total_wins: number;
  total_kills: number;
  total_damage: number;
}

export interface PostMatchSummary {
  mode: MatchMode;
  mapId: string;
  teamSize: TeamSize;
  placement: number;
  totalPlayers: number;
  kills: number;
  headshots: number;
  damage: number;
  survivalSec: number;
  rpDelta: number;
  xpEarned: number;
  bpEarned: number;
  rankTier: string;
  rankPoints: number;
  syncedToCloud: boolean;
}
