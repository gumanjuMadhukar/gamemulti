import { Keybinds, UserSettings } from '../types';
import { radioEngine } from '../audio/radioEngine';
import { soundEngine } from '../audio/soundEngine';
import { voiceChatEngine } from '../audio/voiceChatEngine';
import { setBattleVolume } from '../royale/sounds';
import { arenaState } from './arenaState';
import { menuIsOpen } from './mouseLook';
import { DEFAULT_SETTINGS } from './ranks';
import { setGyro, takeGyro } from './gyro';

/** The player's choices, as the running game reads them every frame */
export const prefs: UserSettings = structuredClone(DEFAULT_SETTINGS);

export { normalizeSettings } from './settingsShape';

export function applySettings(next: UserSettings) {
  Object.assign(prefs, next);
  arenaState.sensitivity = next.sensitivity;
  arenaState.invertY = next.invertY;
  soundEngine.volume = next.masterVol * next.sfxVol;
  radioEngine.setVolume(next.masterVol * next.sfxVol, next.masterVol * next.radioVol);
  setBattleVolume(next.masterVol * next.sfxVol);
  voiceChatEngine.volume = next.masterVol * next.voiceVol;
  setGyro(next.gyro);
  buildKeys(next.keybinds);
  // Buttons may have to appear, disappear or fade
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('empire:touch-layout-changed'));
}

/** PUBG-style picture looks. The screen compositor applies them, so they cost the game almost nothing. */
const STYLES: Record<UserSettings['style'], string> = { classic: '', colorful: 'saturate(1.28) contrast(1.04)', realistic: 'saturate(0.86) contrast(1.06)', soft: 'contrast(0.92) brightness(1.04)', movie: 'contrast(1.12) saturate(0.92) sepia(0.08)' };
export function pictureStyle(s: UserSettings) {
  const filter = `${STYLES[s.style] ?? ''}${s.brightness !== 1 ? ` brightness(${s.brightness})` : ''}`.trim();
  return filter ? { filter } : undefined;
}

/** What the player is looking through: 0 nothing, 1 iron or red-dot sights, otherwise the scope's power */
export function scopeFactor(scope: number) {
  return scope >= 6 ? prefs.scope8xSens : scope >= 4 ? prefs.scope4xSens : scope >= 2 ? prefs.scope2xSens : scope > 0 ? prefs.adsSens : 1;
}
export const arenaScope = () => (!arenaState.active || !arenaState.ads ? 0 : arenaState.weaponIdx === 3 ? 8 : 1);

/** How far the phone has turned the view since the last frame, with the player's settings applied */
export function gyroLook(scope: number, zoom: number) {
  const g = takeGyro();
  if (prefs.gyro === 'off' || (prefs.gyro === 'scope' && !scope) || menuIsOpen()) return null;
  if (!g.yaw && !g.pitch) return null;
  const k = scope >= 2 ? prefs.gyroScopeSens * zoom : scope ? prefs.gyroAdsSens * zoom : prefs.gyroSens;
  return { yaw: g.yaw * k, pitch: g.pitch * k * (prefs.gyroInvertY ? -1 : 1) };
}

// ---- Own keys: the chosen key is turned into the key the game listens for
interface Press { key: string; code: string }
let typed = new Map<string, Press>();
/** Keys that did something before the player moved it elsewhere, and now do nothing */
let retired = new Set<string>();
const heldAs = new Map<string, Press>();
const CODES: Record<string, string> = { ' ': 'Space', shift: 'ShiftLeft', control: 'ControlLeft', alt: 'AltLeft' };
const pressFor = (k: string): Press => ({ key: k.length > 1 ? k[0].toUpperCase() + k.slice(1) : k, code: CODES[k] ?? (/^[a-z]$/.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : '') });

function buildKeys(binds: Keybinds) {
  typed = new Map();
  const names = Object.keys(DEFAULT_SETTINGS.keybinds) as (keyof Keybinds)[];
  const used = new Set(names.map((k) => binds[k] || DEFAULT_SETTINGS.keybinds[k]));
  retired = new Set(names.map((k) => DEFAULT_SETTINGS.keybinds[k]).filter((k) => !used.has(k)));
  for (const k of names) {
    if (binds[k] && binds[k] !== DEFAULT_SETTINGS.keybinds[k]) typed.set(binds[k], pressFor(DEFAULT_SETTINGS.keybinds[k]));
  }
}

function translate(e: KeyboardEvent) {
  if (!e.isTrusted) return;
  const el = e.target as HTMLElement | null;
  const key = (e.key ?? '').toLowerCase();
  const down = e.type === 'keydown';
  // Leave browser shortcuts alone
  if (down && ((e.ctrlKey && key !== 'control') || e.metaKey)) return;
  // A key that went down as something else must also come up as that, whatever has changed since
  const to = down ? typed.get(key) : heldAs.get(e.code) ?? null;
  const dead = down && !to && retired.has(key);
  if (!to && !dead) return;
  if (down && (/^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName ?? '') || el?.isContentEditable || document.querySelector('[data-own-keys]'))) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!to) return;
  if (down) heldAs.set(e.code, to); else heldAs.delete(e.code);
  (el ?? window).dispatchEvent(new KeyboardEvent(e.type, { ...to, repeat: e.repeat, bubbles: true, cancelable: true }));
}
// Runs when the module loads, before any part of the game starts listening, so it hears each key first
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', translate, true);
  window.addEventListener('keyup', translate, true);
  window.addEventListener('blur', () => heldAs.clear());
}
