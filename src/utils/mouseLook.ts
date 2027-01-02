/** Whether the browser has refused to hand over the mouse; moving it over the picture then steers the view instead */
export const mouseLook = { refused: false, forward: false };

const MENUS = '.panel, [role="dialog"], .imap-backdrop, .buy-backdrop, .respawn-overlay, .boot-screen, .city-loading';
export const menuIsOpen = () => !!document.querySelector(MENUS);

/** Takes the mouse for looking and steering. Must be called from a click or key press, which browsers insist on. */
export function takeMouse() {
  if (document.pointerLockElement || menuIsOpen() || !window.matchMedia('(pointer: fine)').matches) return;
  const canvas = document.querySelector('canvas');
  if (!canvas?.requestPointerLock) { mouseLook.refused = true; return; }
  try {
    // Older browsers return nothing and report through an event
    const asked = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    asked?.then(() => { mouseLook.refused = false; }, () => { mouseLook.refused = true; });
  } catch { mouseLook.refused = true; }
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerlockerror', () => { mouseLook.refused = true; });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) mouseLook.refused = false; });
}
