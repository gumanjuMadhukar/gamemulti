import { IS_APP } from '../net/server';

let shared: AudioContext | null = null;
const paused = new Set<AudioContext>();

/**
 * The one connection to the speakers, for every kind of sound. Opening one stops the game for up to half a second,
 * so the first explosion must not need its own. On phones it stops with the screen or when another app is in
 * front, and comes back with the game.
 */
export function sharedAudio(): AudioContext | null {
  if (shared) return shared;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return AC ? (shared = new AC()) : null;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (!IS_APP && !matchMedia('(pointer: coarse)').matches) return;
    if (shared?.state === 'running') { paused.add(shared); shared.suspend().catch(() => {}); }
  } else { for (const c of paused) c.resume().catch(() => {}); paused.clear(); }
});
