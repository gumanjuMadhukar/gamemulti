import { IS_APP } from '../net/server';

/**
 * What the player's thumbs are doing right now. The touch layer writes it the moment a finger moves and the
 * game reads it every frame, so nothing waits for a redraw of the page in between.
 */
export const touch = {
  /** A touch screen is being used: the game shows its buttons and stops listening to the mouse */
  on: false,
  /** The stick: x to the right and y forward, both -1 to 1 */
  x: 0,
  y: 0,
  /** Pushed all the way forward, or locked there */
  run: false,
  locked: false,
  /** Steering of a vehicle: left is positive */
  steer: 0
};

if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __touch: touch });

const CODES: Record<string, string> = { ' ': 'Space', shift: 'ShiftLeft', control: 'ControlLeft', alt: 'AltLeft', tab: 'Tab', escape: 'Escape', f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4' };
const KEYS: Record<string, string> = { shift: 'Shift', control: 'Control', alt: 'Alt', tab: 'Tab', escape: 'Escape', f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4' };
/** Presses or lets go of a key of the game, by its default name */
export function sendKey(k: string, down: boolean) {
  const code = CODES[k] ?? (/^[a-z]$/.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : '');
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: KEYS[k] ?? k, code, bubbles: true, cancelable: true }));
}
export function tapKey(k: string) {
  sendKey(k, true);
  window.setTimeout(() => sendKey(k, false), 60);
}
export const look = (dx: number, dy: number) => window.dispatchEvent(new CustomEvent('empire:touch-look', { detail: { dx, dy } }));
export const fire = (down: boolean) => window.dispatchEvent(new CustomEvent('empire:touch-fire', { detail: { down } }));

/** How long a tap on the glass is felt. Phones without a motor, and iPhones, simply ignore it. */
export function buzz(on: boolean, ms = 8) {
  if (on) try { navigator.vibrate?.(ms); } catch { /* not allowed before the first tap */ }
}

/** Fills the screen and turns it sideways where the browser allows it. Only works straight from a tap. */
export async function fillScreen() {
  // The app is already full screen and sideways
  if (!touch.on || IS_APP) return;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch { /* iPhones and desktop browsers: the page stays as it is */ }
}

function setTouch(on: boolean) {
  if (touch.on === on) return;
  touch.on = on;
  document.documentElement.classList.toggle('touch', on);
  window.dispatchEvent(new CustomEvent('empire:touch-changed'));
}
const listen = (f: () => void) => { window.addEventListener('empire:touch-changed', f); return () => window.removeEventListener('empire:touch-changed', f); };
export const onTouchChange = listen;
export const touchOn = () => touch.on;

if (typeof window !== 'undefined') {
  setTouch(window.matchMedia('(hover: none) and (pointer: coarse)').matches);
  // A laptop with a touch screen gets the buttons as soon as it is touched, and loses them when the mouse is used
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') setTouch(true); }, true);
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && touch.on && (e.movementX || e.movementY) && window.matchMedia('(any-hover: hover) and (any-pointer: fine)').matches) setTouch(false); }, true);
  // Anything on the screen that names a key can be tapped, or held, instead of pressing that key
  const held = new Map<number, string>();
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    const k = (e.target as HTMLElement)?.closest?.('[data-key]')?.getAttribute('data-key');
    if (!k) return;
    e.preventDefault();
    held.set(e.pointerId, k);
    sendKey(k, true);
  }, true);
  for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, (e) => { const k = held.get(e.pointerId); if (k) { held.delete(e.pointerId); sendKey(k, false); } }, true);
}

/**
 * Game buttons act when the finger lands. A window they open can have a button of its own right there, and lifting
 * the finger must not press that one too.
 */
const played = new Set<number>();
window.addEventListener('pointerdown', (e) => { if ((e.target as Element | null)?.closest?.('.touch-pad')) played.add(e.pointerId); else played.delete(e.pointerId); }, true);
window.addEventListener('click', (e) => { if (e.isTrusted && played.has((e as PointerEvent).pointerId)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
