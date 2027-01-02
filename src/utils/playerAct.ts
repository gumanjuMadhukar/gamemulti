import type { Move } from '../models/people';

/** What the player's body is doing besides moving: set by shops, conversations and vehicles, read by the model every frame */
export const playerAct = {
  move: null as Move | null,
  /** Seconds left, or Infinity until cleared */
  left: 0,
  hold: null as 'cash' | 'bag' | 'snack' | null,
  /** Movement keys are ignored, as while paying at a counter */
  frozen: false,
  /** Where to walk while frozen, and which way to face there */
  walkTo: null as { x: number; z: number; yaw: number } | null,
  /** A fixed camera for conversations: where it stands and what it looks at */
  shot: null as { x: number; y: number; z: number; lx: number; ly: number; lz: number } | null,
  /** 0 to 1: right arm stretched out over a counter */
  reach: 0,
  /** Where the player's right hand is, in the world */
  hand: { x: 0, y: 1, z: 0 },
  /** Lying where they fell, until they wake up at the start */
  fallen: false,
  /** Hands behind the head, held by the police */
  arrested: false,
  crouch: false,
  /** Off the ground */
  air: false,
  /** Driving a car: the body sits inside it */
  driving: false
};
export function act(move: Move | null, seconds = Infinity, hold: typeof playerAct.hold = null) {
  Object.assign(playerAct, { move, left: move ? seconds : 0, hold });
}
