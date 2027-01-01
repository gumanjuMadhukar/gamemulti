import { SurfaceType } from '../types';

export interface SprayKick {
  pitch: number; // Vertical climb (radians)
  yaw: number;   // Horizontal sway (radians)
}

/**
 * Deterministic Counter-Strike 2 style 2D recoil spray patterns.
 * First 3 bullets climb cleanly; shots 4-10 climb sharply; shots 11+ weave left/right (learnable!).
 */
const RIFLE_PATTERN: [number, number][] = [
  [0.006, 0.0], [0.009, 0.001], [0.012, -0.002], [0.014, 0.003], [0.015, 0.005],
  [0.014, 0.004], [0.011, -0.004], [0.008, -0.008], [0.005, -0.01], [0.003, -0.006],
  [0.002, 0.005], [0.002, 0.009], [0.001, 0.007], [0.001, -0.005], [0.001, -0.008]
];

export function sprayOffsetFor(weaponId: 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'knife', shotIdx: number): SprayKick {
  if (weaponId === 'rifle') {
    const [p, y] = RIFLE_PATTERN[Math.min(shotIdx, RIFLE_PATTERN.length - 1)];
    return { pitch: p, yaw: y };
  }
  if (weaponId === 'shotgun') return { pitch: 0.026, yaw: ((shotIdx % 2 === 0 ? 1 : -1) * 0.006) };
  if (weaponId === 'sniper') return { pitch: 0.036, yaw: 0.0 };
  if (weaponId === 'pistol') return { pitch: 0.01 + Math.min(shotIdx, 4) * 0.0015, yaw: (shotIdx % 2 === 0 ? 0.0015 : -0.0015) };
  return { pitch: 0.002, yaw: 0 };
}

/** Counter-strafing (speed near 0) restores pin-point CS accuracy; running inflates spread! */
export function movementSpreadMultiplier(speedMs: number, stance: 'stand' | 'crouch' | 'prone', ads: boolean): number {
  const stanceFactor = stance === 'prone' ? 0.35 : stance === 'crouch' ? 0.55 : 1.0;
  const movePenalty = speedMs < 0.35 ? 1.0 : 1.0 + Math.min(2.6, speedMs * 0.42);
  const adsFactor = ads ? 0.22 : 1.0;
  return stanceFactor * movePenalty * adsFactor;
}

/** Material penetration ("wallbang") damage multiplier */
export const WALLBANG_MULTIPLIER: Record<SurfaceType, number> = {
  wood: 0.62,     // Bullets pierce wooden crates & doors at 62% damage
  dirt: 0.35,
  metal: 0.0,     // Heavy shipping containers & warehouse steel block bullets
  concrete: 0.0,  // Brick/concrete stops bullets
  player: 1.0
};
