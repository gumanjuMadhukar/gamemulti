import { arenaState } from '../utils/arenaState';
import { prefs } from '../utils/controls';
import { buzz, fire, look, sendKey, tapKey, touch } from './input';
import type { Control, Place } from './layout';

type Role = { kind: 'stick' } | { kind: 'look' } | { kind: 'button'; ctl: Control; el: HTMLElement };
interface Finger { role: Role; x: number; y: number; x0: number; y0: number; t0: number; last: number; far: boolean }

/** Movement below this share of the stick is a resting thumb */
const DEAD = 0.1;
const QUICK = 220;

/**
 * One listener for the whole screen. Every finger has its own role from the moment it lands, so any number of them
 * work at once: run with one, hold fire with another and turn the view with either.
 */
export class TouchPad {
  private fingers = new Map<number, Finger>();
  private stickEl: HTMLElement | null = null;
  private knob: HTMLElement | null = null;
  private home = { x: 0, y: 0 };
  private centre = { x: 0, y: 0 };
  private reach = 50;
  private aiming = false;
  private tap = { at: 0, x: 0, y: 0 };
  private pair = { at: 0, n: 0 };
  private off: (() => void)[] = [];

  constructor(private root: HTMLElement, private place: Place, private controls: Map<string, Control>) {
    const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void) => { root.addEventListener(t, f, { passive: false }); this.off.push(() => root.removeEventListener(t, f)); };
    on('pointerdown', this.down);
    on('pointermove', this.move);
    on('pointerup', this.up);
    on('pointercancel', this.up);
    on('lostpointercapture', this.up);
    on('contextmenu', (e) => e.preventDefault());
    const stop = () => this.letGo();
    const hide = () => { if (document.hidden) this.letGo(); };
    window.addEventListener('blur', stop); document.addEventListener('visibilitychange', hide); window.addEventListener('resize', stop);
    this.off.push(() => { window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', hide); window.removeEventListener('resize', stop); });
    this.stickEl = root.querySelector('.tp-stick');
    this.knob = root.querySelector('.tp-knob');
  }
  close() { this.letGo(); this.off.forEach((f) => f()); }

  /** Everything comes up: a menu opened, a call came in, the player got on a motorcycle */
  private letGo() {
    for (const [id, f] of [...this.fingers]) this.finish(id, f);
    touch.x = touch.y = touch.steer = 0;
    touch.run = touch.locked = false;
    if (this.aiming) this.aim(false);
    this.showStick(false);
  }

  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tc]');
    const ctl = el ? this.controls.get(el.dataset.tc!) : undefined;
    let role: Role;
    if (ctl && ctl.act !== 'stick') role = { kind: 'button', ctl, el: el! };
    else if (this.onStick(e, !!ctl) && ![...this.fingers.values()].some((f) => f.role.kind === 'stick')) role = { kind: 'stick' };
    else role = { kind: 'look' };
    // The finger keeps its role even when it slides over something else
    try { this.root.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    const now = performance.now();
    const f: Finger = { role, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: now, last: e.timeStamp, far: false };
    this.fingers.set(e.pointerId, f);
    if (role.kind === 'button') this.press(role.ctl, role.el, true);
    else if (role.kind === 'stick') this.grab(e);
  };

  private move = (e: PointerEvent) => {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (!f.far && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) > 10) f.far = true;
    f.x = e.clientX; f.y = e.clientY;
    if (f.role.kind === 'stick') { this.push(e.clientX, e.clientY); return; }
    // Every held button also turns the view. A thumb rolling on a button is not meant to, until it really travels.
    if (f.role.kind === 'button' && !f.far) return;
    if (!dx && !dy) return;
    const ms = Math.max(4, e.timeStamp - f.last);
    f.last = e.timeStamp;
    // Quick swipes turn further than slow ones, for a half turn without lifting the thumb
    const speed = Math.hypot(dx, dy) / ms, gain = 1 + prefs.touchAccel * Math.min(1.4, Math.max(0, speed - 0.3));
    look(dx * gain, dy * gain);
  };

  private up = (e: PointerEvent) => {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const tapped = e.type === 'pointerup' && !f.far && performance.now() - f.t0 < QUICK;
    this.finish(e.pointerId, f, tapped);
    if (tapped && f.role.kind === 'look') this.tapped(f);
  };

  private finish(id: number, f: Finger, tapped = false) {
    this.fingers.delete(id);
    if (f.role.kind === 'button') this.press(f.role.ctl, f.role.el, false, tapped);
    else if (f.role.kind === 'stick') {
      touch.steer = 0;
      if (!touch.locked) { touch.x = touch.y = 0; touch.run = false; }
      this.showStick(false);
    }
  }

  // ---- Buttons
  private press(ctl: Control, el: HTMLElement, down: boolean, tapped = false) {
    el.classList.toggle('held', down);
    if (down) buzz(prefs.haptics);
    if (ctl.key) sendKey(ctl.key, down);
    else if (ctl.act === 'fire') fire(down);
    else if (ctl.act === 'eye') sendKey('alt', down);
    else if (ctl.act === 'left' || ctl.act === 'right') {
      const turn = ctl.act === 'left' ? 1 : -1;
      touch.steer = down ? turn : touch.steer === turn ? 0 : touch.steer;
    } else if (ctl.act === 'shoot' && down) {
      document.querySelector('canvas')?.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
    } else if (ctl.act === 'aim') {
      // Tap: stays until the next tap. Hold: lasts as long as the finger does. Both: a short press counts as a tap.
      if (down) { if (this.isAiming() && prefs.touchAim !== 'hold') { this.aim(false); el.dataset.was = '1'; } else { this.aim(true); el.dataset.was = ''; } }
      else if (prefs.touchAim === 'hold' || (prefs.touchAim === 'both' && !tapped && !el.dataset.was)) this.aim(false);
    }
  }
  private isAiming() { return this.place === 'battle' ? arenaState.ads : this.aiming; }
  private aim(on: boolean) {
    this.aiming = on;
    if (this.place === 'battle') { arenaState.ads = on; if (!on) arenaState.inCover = false; }
    else window.dispatchEvent(new CustomEvent('empire:touch-ads', { detail: { set: on } }));
    this.root.querySelector('[data-tc="aim"]')?.classList.toggle('on', on);
  }

  // ---- Gestures on the free part of the screen
  private tapped(f: Finger) {
    const now = performance.now();
    if (now - this.pair.at < 160) this.pair.n++; else this.pair = { at: now, n: 1 };
    if (this.pair.n === 2) { this.pair.n = 0; this.tap.at = 0; this.gesture(prefs.twoFingerTap); return; }
    if (now - this.tap.at < 320 && Math.hypot(f.x - this.tap.x, f.y - this.tap.y) < 60 && now - this.tap.at > 60) { this.tap.at = 0; this.gesture(prefs.doubleTap); return; }
    this.tap = { at: now, x: f.x, y: f.y };
  }
  private gesture(g: typeof prefs.doubleTap) {
    if (g === 'none') return;
    const fighting = this.place === 'battle' || this.place === 'classic';
    buzz(prefs.haptics, 14);
    if (g === 'aim') { if (fighting) this.aim(!this.isAiming()); }
    else if (g === 'jump') tapKey(' ');
    else if (g === 'crouch') tapKey('c');
    else if (g === 'reload') { if (fighting) tapKey('r'); }
    else if (g === 'view') tapKey(fighting ? 'p' : 'v');
    else if (g === 'heal') { if (fighting) tapKey('z'); }
  }

  // ---- The stick
  private onStick(e: PointerEvent, onIt: boolean) {
    if (!this.stickEl) return false;
    if (onIt) return true;
    if (prefs.stickMode === 'fixed') return false;
    // A floating stick appears wherever the thumb lands on its half of the screen
    const left = this.stickEl.dataset.side === 'l', w = window.innerWidth;
    return (left ? e.clientX < w * 0.42 : e.clientX > w * 0.58) && e.clientY > window.innerHeight * 0.3;
  }
  private grab(e: PointerEvent) {
    const r = this.stickEl!.getBoundingClientRect();
    // The element may still be displaced from last time
    this.home = { x: this.stickEl!.offsetLeft + this.stickEl!.offsetWidth / 2, y: this.stickEl!.offsetTop + this.stickEl!.offsetHeight / 2 };
    this.reach = r.width * 0.4;
    touch.locked = false;
    this.centre = prefs.stickMode === 'fixed' ? { ...this.home } : { x: e.clientX, y: e.clientY };
    this.showStick(true);
    this.push(e.clientX, e.clientY);
  }
  private push(px: number, py: number) {
    let dx = px - this.centre.x, dy = py - this.centre.y;
    const d = Math.hypot(dx, dy), R = this.reach;
    const walking = this.place !== 'drive' && this.place !== 'heli';
    const lock = walking && dy < -R * 2.1 && Math.abs(dx) < -dy * 0.55;
    if (prefs.stickMode === 'follow' && d > R && !lock && dy > -R * 1.2) {
      this.centre.x += dx * (1 - R / d); this.centre.y += dy * (1 - R / d);
      dx = px - this.centre.x; dy = py - this.centre.y;
      this.showStick(true);
    }
    const len = Math.hypot(dx, dy) || 1, k = Math.min(1, R / len), nx = (dx * k) / R, ny = (-dy * k) / R, m = Math.hypot(nx, ny);
    const live = m < DEAD ? 0 : (m - DEAD) / (1 - DEAD) / m;
    if (this.place === 'drive') touch.steer = -Math.sign(nx) * Math.min(1, Math.abs(nx * live)) ** 1.35;
    else {
      touch.x = nx * live; touch.y = ny * live;
      touch.run = walking && ny > 0.5 && m > 0.97 && d > R * 1.12;
    }
    if (lock !== touch.locked) { touch.locked = lock; if (lock) buzz(prefs.haptics, 18); }
    if (lock) { touch.x = 0; touch.y = 1; touch.run = true; }
    if (this.knob) this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    this.stickEl!.classList.toggle('run', touch.run);
    this.stickEl!.classList.toggle('locked', lock);
  }
  private showStick(held: boolean) {
    const el = this.stickEl;
    if (!el) return;
    el.classList.toggle('held', held);
    el.style.transform = held ? `translate(${this.centre.x - this.home.x}px, ${this.centre.y - this.home.y}px)` : '';
    if (!held) { if (this.knob) this.knob.style.transform = ''; if (!touch.locked) el.classList.remove('run', 'locked'); }
  }
}
