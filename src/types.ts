import { CityId } from './data/cities';

export type TimeMode = 'morning' | 'golden' | 'dusk' | 'night';
export type WeatherMode = 'clear' | 'rain' | 'mist';
export type CameraMode = 'chase' | 'close' | 'fpv';
export type GameMode = 'Free Ride' | 'Checkpoint Race' | 'Collect & Earn' | 'Battle Arena' | 'Helicopter';

export interface RoadSeg {
  x: number;
  z: number;
  len: number;
  rotY: number;
  width: number;
  /** Open to motor traffic, not a footpath or steps */
  drivable: boolean;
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
