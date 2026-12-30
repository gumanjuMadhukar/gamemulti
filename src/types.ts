export type TimeMode = 'morning' | 'golden' | 'dusk' | 'night';
export type WeatherMode = 'clear' | 'rain' | 'mist';
export type CameraMode = 'chase' | 'close' | 'fpv';

export interface RoadSeg {
  x: number;
  z: number;
  len: number;
  rotY: number;
  width: number;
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

export interface InteractableTarget {
  id: string;
  label: string;
  ne?: string;
  kind: 'door' | 'window' | 'person' | 'tea' | 'momo' | 'bike';
}

export interface HomeState {
  doorOpen: boolean;
  winLeftOpen: boolean;
  winRightOpen: boolean;
  winUpOpen: boolean;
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
  osmRoads: number;
  osmBuildings: number;
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  cameraMode: CameraMode;
  headlightOn: boolean;
  soundOn: boolean;
  nearTempleFast: boolean;
  toast: string;
  targetId: string;
  targetDist: number;
  targetBearingDeg: number;
  prompt: string;
  npr: number;
  chiyaCount: number;
  momoCount: number;
  shakingHands: boolean;
}
