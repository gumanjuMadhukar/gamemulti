import { CityId } from '../data/cities';

export interface SaveProgress {
  npr: number;
  xp: number;
  level: number;
  chiyaCount: number;
  momoCount: number;
  coinsCollected: number;
  missionsCompleted: number;
  wins: number;
  lastCity: CityId;
  bestRaceSec: number | null;
  engineLevel: number;
  gripLevel: number;
  bikeColor: string;
  /** Litres in the tank */
  fuel: number;
  completedMissions: string[];
  bestArenaKills: number;
}

const KEY = 'empire.rule.save.v1';

export const DEFAULT_SAVE: SaveProgress = {
  npr: 500,
  xp: 0,
  level: 1,
  chiyaCount: 0,
  momoCount: 0,
  coinsCollected: 0,
  missionsCompleted: 0,
  wins: 0,
  lastCity: 'kathmandu',
  bestRaceSec: null,
  engineLevel: 1,
  gripLevel: 1,
  bikeColor: '#14532d',
  fuel: 9,
  completedMissions: [],
  bestArenaKills: 0
};

export function loadProgress(): SaveProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SAVE;
    return { ...DEFAULT_SAVE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SAVE;
  }
}

export function saveProgress(p: SaveProgress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Ignore storage quota errors
  }
}
