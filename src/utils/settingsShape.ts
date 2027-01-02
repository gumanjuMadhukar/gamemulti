import { Keybinds, UserSettings } from '../types';
import { DEFAULT_SETTINGS } from './ranks';

// Apart from controls.ts so that the admin page can read a profile without loading the 3D game
const SETTINGS_VERSION = 2;
/**
 * Fills in whatever an older save lacks. Before version 2 the scope and key settings were saved but never
 * used, and some default keys were wrong, so those go back to the defaults instead of suddenly taking effect.
 */
export function normalizeSettings(saved: Partial<UserSettings> | null | undefined): UserSettings {
  const d = DEFAULT_SETTINGS, out = { ...d, ...saved, keybinds: { ...d.keybinds } } as UserSettings;
  if ((saved?.v ?? 1) >= SETTINGS_VERSION) {
    for (const k of Object.keys(d.keybinds) as (keyof Keybinds)[]) out.keybinds[k] = saved?.keybinds?.[k] || d.keybinds[k];
  } else Object.assign(out, { scope2xSens: d.scope2xSens, scope4xSens: d.scope4xSens, scope8xSens: d.scope8xSens, v: SETTINGS_VERSION });
  return out;
}
