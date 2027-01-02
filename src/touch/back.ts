import { tapKey } from './input';

/** What a press on "back" closes, the topmost first */
const CLOSERS = ['.app-server-box [aria-label="Close"]', '.rg-pause .main', '.rg-big', '.rg-close', '.rd-close', 'button[aria-label^="Close"]'];
const OPEN = '.tp-edit, .settings-modal, .guide, .shop-talk, .buy-modal, .vice-modal';
const MENUS = ['.rg-menu', 'button[aria-label="Trip menu"]'];
const seen = (q: string) => [...document.querySelectorAll<HTMLElement>(q)].reverse().find((e) => e.getClientRects().length);

/** The phone's back button. False when there is nothing to go back from, so the app may step aside. */
function empireBack() {
  for (const q of CLOSERS) { const el = seen(q); if (el) { el.click(); return true; } }
  if (seen(OPEN)) { tapKey('escape'); return true; }
  for (const q of MENUS) { const el = seen(q); if (el) { el.click(); return true; } }
  if (seen('.auth-bg, .pl-topbar, .rg-lobby')) return false;
  tapKey('o');
  return true;
}
Object.assign(window, { empireBack });
