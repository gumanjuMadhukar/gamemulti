import { Landmark, TimeMode, WeatherMode } from '../types';

export const CENTER_LAT = 27.7042;
export const CENTER_LON = 85.3068;
export const VALLEY_RADIUS = 220;

// Axis-aligned Interactive Newari Home right beside Basantapur Plaza
export const HOME_BOUNDS = {
  cx: 12,
  cz: -6,
  minX: 6,
  maxX: 18,
  minZ: -11,
  maxZ: -1,
  floorH: 3.4,
  doorX: 12,
  doorZ: -1,
  doorHalfW: 1.15,
  stairMinX: 15.1,
  stairMaxX: 17.5,
  stairStartZ: -2.0, // y = 0
  stairEndZ: -7.8,   // y = 3.4
  winLeft: { x: 8.3, z: -1, y: 1.5 },
  winRight: { x: 15.7, z: -1, y: 1.5 },
  winUp: { x: 12, z: -1, y: 4.8 }
};

export const SOCIAL_SPOTS = {
  teaStall: { x: -8.5, z: -4.2, name: 'Basantapur Chiya Pasal' },
  shopkeeper: { x: -8.5, z: -5.4, name: 'Didi (Tea Seller)' },
  table1: { x: -4.5, z: -1.0 },
  table2: { x: 2.2, z: -4.2 },
  hostInside: { x: 10.2, z: -5.8, name: 'Aama (Home Host)' },
  localFriend: { x: -2.6, z: -1.6, name: 'Suman (Local)' },
  localGuest: { x: 3.4, z: -3.2, name: 'Rina (Local)' }
};

export const LANDMARKS: Landmark[] = [
  { id: 'basantapur', name: 'Basantapur Durbar Square', ne: 'बसन्तपुर दरबार', x: 0, z: 0, kind: 'temple' },
  { id: 'home', name: 'Newari Home (Enter)', ne: 'नेवारी घर', x: 12, z: -1, kind: 'home' },
  { id: 'chiya', name: 'Chiya & Momo Stall', ne: 'चिया र मःम पसल', x: -8.5, z: -4.2, kind: 'cafe' },
  { id: 'kumari', name: 'Kumari Ghar', ne: 'कुमारी घर', x: -24, z: 18, kind: 'temple' },
  { id: 'kasthamandap', name: 'Kasthamandap', ne: 'काष्ठमण्डप', x: -38, z: -22, kind: 'temple' },
  { id: 'hanuman', name: 'Hanuman Dhoka', ne: 'हनुमानढोका', x: 28, z: -18, kind: 'temple' },
  { id: 'asan', name: 'Asan Bazaar', ne: 'असन बजार', x: 95, z: -115, kind: 'market' },
  { id: 'dharahara', name: 'Dharahara Tower', ne: 'धरहरा', x: 145, z: 85, kind: 'tower' }
];

export const TIME_PRESETS: Record<
  TimeMode,
  { label: string; sunPos: [number, number, number]; env: 'dawn' | 'sunset' | 'night' | 'city'; lightInt: number; ambInt: number; fogColor: string; night: boolean }
> = {
  morning: { label: 'Morning', sunPos: [90, 65, 110], env: 'dawn', lightInt: 1.85, ambInt: 0.55, fogColor: '#c9d9e8', night: false },
  golden: { label: 'Golden Hour', sunPos: [120, 28, 85], env: 'sunset', lightInt: 1.75, ambInt: 0.48, fogColor: '#d9b38c', night: false },
  dusk: { label: 'Dusk', sunPos: [-110, 12, -80], env: 'sunset', lightInt: 0.72, ambInt: 0.34, fogColor: '#4c3e5e', night: true },
  night: { label: 'Night', sunPos: [0, 80, 0], env: 'night', lightInt: 0.35, ambInt: 0.25, fogColor: '#121826', night: true },
  vice: { label: 'Vice Sunset', sunPos: [-130, 18, -95], env: 'sunset', lightInt: 1.45, ambInt: 0.42, fogColor: '#c04b8e', night: true }
};

/** NPR per litre */
export const FUEL_PRICE = 20;

export const WEATHER_PRESETS: Record<
  WeatherMode,
  { label: string; fogNear: number; fogFar: number; rain: boolean; grip: number }
> = {
  clear: { label: 'Clear', fogNear: 95, fogFar: 360, rain: false, grip: 1.0 },
  rain: { label: 'Monsoon Rain', fogNear: 48, fogFar: 205, rain: true, grip: 0.75 },
  mist: { label: 'Mountain Mist', fogNear: 30, fogFar: 140, rain: false, grip: 0.9 }
};

// Shared height helper so walking up stairs or standing on the 2nd floor is butter smooth
export function getFloorHeight(x: number, z: number, currentY: number): number {
  const { minX, maxX, minZ, maxZ, floorH, stairMinX, stairMaxX, stairStartZ, stairEndZ } = HOME_BOUNDS;
  const insideXZ = x >= minX + 0.1 && x <= maxX - 0.1 && z >= minZ + 0.1 && z <= maxZ - 0.1;
  if (!insideXZ) return 0;

  // On the staircase ramp
  if (x >= stairMinX && x <= stairMaxX && z <= stairStartZ && z >= stairEndZ) {
    const t = (stairStartZ - z) / (stairStartZ - stairEndZ);
    return Math.max(0, Math.min(floorH, t * floorH));
  }

  // On the second floor (if already upstairs or walking off the top landing)
  if (currentY > 1.8) {
    // Allow dropping back down gently only via staircase
    return floorH;
  }
  return 0;
}
