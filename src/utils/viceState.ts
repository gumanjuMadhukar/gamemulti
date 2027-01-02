export type RadioStationId = 'off' | 'vice86' | 'ktmfm' | 'chill';

export interface MissionBanner {
  kind: 'passed' | 'failed' | 'start' | 'busted' | 'wasted';
  title: string;
  subtitle: string;
  reward?: string;
  ts: number;
}

export interface ViceTargetBlip {
  x: number;
  z: number;
  kind: 'police' | 'enemy' | 'objective' | 'mission' | 'business';
  label?: string;
}

/** Shared mutable state for GTA Vice City mode, Wanted heat & Story Missions (zero React overhead in useFrame). */
export const viceState = {
  active: false,
  wantedStars: 0, // 0..5
  heatSec: 0,
  policeCount: 0,
  bustedMeter: 0, // 0..100 — fills when police pin down slow player
  bustedActive: false,
  wastedActive: false,
  activeMissionId: null as string | null,
  stageIdx: 0,
  stageTotal: 0,
  timeLeftSec: 0,
  timeLimitSec: 90,
  enemiesLeft: 0,
  objectiveX: 0,
  objectiveZ: 0,
  objectiveLabel: '',
  objectiveColor: '#ff2e97',
  nextRouteX: 0,
  nextRouteZ: 0,
  banner: null as MissionBanner | null,
  completedIds: new Set<string>(),
  missionBoardOpen: false,
  radioStation: 'vice86' as RadioStationId,
  blips: [] as ViceTargetBlip[],
  lastPoliceHitAt: -10,
  lastSirenAt: -10
};

export function addWantedHeat(starsDelta = 1, minStars = 1) {
  const next = Math.min(5, Math.max(minStars, viceState.wantedStars + starsDelta));
  viceState.wantedStars = next;
  viceState.heatSec = Math.max(viceState.heatSec, 18 + next * 6);
}

export function clearViceMission() {
  viceState.activeMissionId = null;
  viceState.stageIdx = 0;
  viceState.stageTotal = 0;
  viceState.timeLeftSec = 0;
  viceState.enemiesLeft = 0;
  viceState.objectiveLabel = '';
}

if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __vice: viceState });
