import { BrPhase, MatchMode, TeamSize } from '../types';

export interface ZonePhaseDef {
  radius: number;
  waitSec: number;
  shrinkSec: number;
  dps: number;
}

const CLASSIC_ZONES: ZonePhaseDef[] = [
  { radius: 145, waitSec: 22, shrinkSec: 26, dps: 1.5 },
  { radius: 82, waitSec: 18, shrinkSec: 22, dps: 3.5 },
  { radius: 38, waitSec: 14, shrinkSec: 18, dps: 7.0 },
  { radius: 10, waitSec: 10, shrinkSec: 14, dps: 12.0 }
];

const RANKED_ZONES: ZonePhaseDef[] = [
  { radius: 125, waitSec: 16, shrinkSec: 20, dps: 3.0 },
  { radius: 68, waitSec: 14, shrinkSec: 18, dps: 6.0 },
  { radius: 28, waitSec: 10, shrinkSec: 14, dps: 11.0 },
  { radius: 7, waitSec: 8, shrinkSec: 12, dps: 18.0 }
];

/** Unified state manager for Classic BR, Ranked Mode, and Arcade / CS-Style Battle Mode */
export const gameModeManager = {
  matchMode: 'arcade' as MatchMode,
  teamSize: 'squad' as TeamSize,
  mapId: 'kathmandu',
  phase: 'combat' as BrPhase,
  phaseTimer: 0,
  elapsedSec: 0,
  aliveCount: 24,
  totalPlayers: 24,
  planeX: -46,
  planeZ: 0,
  // Blue Zone state
  zoneIdx: 0,
  zoneState: 'wait' as 'wait' | 'shrink',
  zonePhaseLeft: 18,
  zoneCenterX: 0,
  zoneCenterZ: 0,
  zoneRadius: 28,
  zoneTargetRadius: 19.5,
  // Red Zone artillery
  redActive: false,
  redX: 0,
  redZ: 0,
  redRadius: 5.5,
  redTimer: 0,
  redNextIn: 24,
  // Utility/Loot flags
  inBlueZone: false,

  configure(mode: MatchMode, teamSize: TeamSize, mapId: string) {
    this.matchMode = mode;
    this.teamSize = teamSize;
    this.mapId = mapId;
    this.elapsedSec = 0;
    this.zoneIdx = 0;
    this.zoneState = 'wait';
    this.redActive = false;
    this.redNextIn = mode === 'ranked' ? 18 : 26;
    this.inBlueZone = false;

    if (mode === 'tdm' || mode === 'arcade') {
      this.phase = 'combat';
      this.totalPlayers = mode === 'tdm' ? 8 : (teamSize === 'solo' ? 8 : teamSize === 'duo' ? 8 : 10);
      this.aliveCount = this.totalPlayers;
      this.zoneRadius = 60;
      this.zoneTargetRadius = 60;
    } else {
      const table = mode === 'ranked' ? RANKED_ZONES : CLASSIC_ZONES;
      this.phase = 'combat'; // Spawn player firmly grounded in Pochinki town (plane flies overhead atmospherically!)
      this.phaseTimer = 0;
      this.totalPlayers = mode === 'ranked' ? 24 : 20;
      this.aliveCount = this.totalPlayers;
      this.planeX = -110;
      this.planeZ = -6;
      this.zoneCenterX = (Math.random() - 0.5) * 40;
      this.zoneCenterZ = (Math.random() - 0.5) * 40;
      this.zoneRadius = 220;
      this.zoneTargetRadius = table[0].radius;
      this.zonePhaseLeft = table[0].waitSec;
    }
  },

  zones(): ZonePhaseDef[] {
    return this.matchMode === 'ranked' ? RANKED_ZONES : CLASSIC_ZONES;
  },

  currentDps(): number {
    const table = this.zones();
    return table[Math.min(this.zoneIdx, table.length - 1)].dps;
  },

  step(dt: number, playerX: number, playerZ: number): { dropTriggered?: boolean; redBlast?: { x: number; z: number; r: number }; zoneTickDps?: number } {
    this.elapsedSec += dt;
    if (this.matchMode === 'tdm' || this.matchMode === 'arcade') return {};

    const out: { dropTriggered?: boolean; redBlast?: { x: number; z: number; r: number }; zoneTickDps?: number } = {};

    if (this.phase === 'staging') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'plane';
        this.planeX = -36;
        this.planeZ = -4;
      }
      return out;
    }

    if (this.phase === 'plane') {
      this.planeX += 26 * dt;
      if (this.planeX > 48) {
        this.phase = 'parachute';
        out.dropTriggered = true;
      }
      return out;
    }

    if (this.phase === 'combat') {
      const table = this.zones();
      const def = table[Math.min(this.zoneIdx, table.length - 1)];
      this.zonePhaseLeft -= dt;

      if (this.zoneState === 'wait') {
        if (this.zonePhaseLeft <= 0) {
          this.zoneState = 'shrink';
          this.zonePhaseLeft = def.shrinkSec;
          this.zoneTargetRadius = def.radius;
        }
      } else {
        const shrinkRate = Math.max(0.25, (this.zoneRadius - this.zoneTargetRadius) / Math.max(0.4, this.zonePhaseLeft));
        this.zoneRadius = Math.max(this.zoneTargetRadius, this.zoneRadius - shrinkRate * dt);
        if (this.zonePhaseLeft <= 0) {
          if (this.zoneIdx + 1 < table.length) {
            this.zoneIdx += 1;
            this.zoneState = 'wait';
            this.zonePhaseLeft = table[this.zoneIdx].waitSec;
            this.zoneTargetRadius = table[this.zoneIdx].radius;
          } else {
            this.zonePhaseLeft = 0;
          }
        }
      }

      const dZone = Math.hypot(playerX - this.zoneCenterX, playerZ - this.zoneCenterZ);
      this.inBlueZone = dZone > this.zoneRadius;
      if (this.inBlueZone) out.zoneTickDps = def.dps;

      // Red Zone artillery event
      if (!this.redActive) {
        this.redNextIn -= dt;
        if (this.redNextIn <= 0) {
          this.redActive = true;
          this.redX = this.zoneCenterX + (Math.random() - 0.5) * this.zoneRadius * 0.9;
          this.redZ = this.zoneCenterZ + (Math.random() - 0.5) * this.zoneRadius * 0.9;
          this.redTimer = 6.5;
        }
      } else {
        this.redTimer -= dt;
        if (this.redTimer <= 0) {
          this.redActive = false;
          this.redNextIn = 22 + Math.random() * 10;
          out.redBlast = { x: this.redX, z: this.redZ, r: this.redRadius };
        }
      }
    }
    return out;
  }
};
