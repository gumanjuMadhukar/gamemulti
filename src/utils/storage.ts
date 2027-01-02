import { BattleMapId } from '../data/battleMaps';
import { CityId } from '../data/cities';
import { CameraMode, GameMode, MatchMode, TeamSize, TimeMode, WeatherMode } from '../types';
import { AreaMode } from './areaMode';
import { TeamId } from './arenaState';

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

export interface ParkedCarSnapshot {
  kind: 'car' | 'taxi' | 'tempo';
  color: string;
  x: number;
  z: number;
  yaw: number;
}

export interface SessionState {
  bootDone: boolean;
  joined: boolean;
  playerName: string;
  riderColor: string;
  roomCode?: string;
  roomName?: string;
  gameMode: GameMode;
  arenaStarted: boolean;
  matchMode: MatchMode;
  teamSize: TeamSize;
  activeMapId: BattleMapId;
  arenaTeam: TeamId;
  cityId: CityId;
  areaMode: AreaMode;
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  cameraMode: CameraMode;
  targetId: string;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  mounted: boolean;
  activeCar: { kind: 'car' | 'taxi' | 'tempo'; color: string } | null;
  parkedBike: { x: number; z: number; yaw: number };
  parkedCars: ParkedCarSnapshot[];
  savedAt: number;
}

const KEY = 'empire.rule.save.v1';
const SESSION_KEY = 'empire.rule.session.v1';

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

export function loadSession(): SessionState | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as SessionState;
  } catch {
    return null;
  }
}

export function saveSession(s: SessionState) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearJoinedSession() {
  try {
    const cur = loadSession();
    if (!cur) return;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...cur, joined: false, arenaStarted: false, savedAt: Date.now() }));
  } catch {
    // Ignore storage quota errors
  }
}
