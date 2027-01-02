/**
 * Aiming and steering by moving the phone. The gyroscope reports how fast the phone turns, which needs no
 * calibration and does not drift while it is held still; the orientation sensor only says which way is up.
 */
export type GyroMode = 'off' | 'scope' | 'always';

/** Radians turned since the last time someone asked */
const turned = { yaw: 0, pitch: 0, at: 0 };
/** Which way is up, seen from the phone: x to its right edge, y to its top edge, z out of the screen */
const up = { x: 0, y: 1, z: 0, known: false };
export const gyroStatus = { listening: false, working: false, denied: false };

const RAD = Math.PI / 180;
/** Below this many radians a second a hand is only trembling */
const STEADY = 0.012;

const screenAngle = () => (screen.orientation?.angle ?? Number((window as unknown as { orientation?: number }).orientation ?? 0)) * RAD;

/** Turning speeds in radians a second around the phone's own axes, as yaw (left is positive) and pitch (up is positive) on the screen */
export function toView(wx: number, wy: number, wz: number, angle: number, u: { x: number; y: number; z: number; known: boolean }) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const pitch = wx * c - wy * s;
  const across = wx * s + wy * c;
  // Turning on the spot counts fully however far the phone is tilted back
  const world = u.known ? wx * u.x + wy * u.y + wz * u.z : across;
  const yaw = Math.sign(world) * Math.min(Math.abs(world) * 1.41, Math.hypot(across, wz));
  return { yaw, pitch };
}

/** How far the phone is tipped sideways like a steering wheel, in radians; left is positive */
export function tiltOf(angle: number, u: { x: number; y: number }) {
  return Math.asin(Math.max(-1, Math.min(1, u.x * Math.cos(angle) - u.y * Math.sin(angle))));
}

function onMotion(e: DeviceMotionEvent) {
  const r = e.rotationRate;
  if (!r || r.alpha === null || r.beta === null || r.gamma === null) return;
  const now = performance.now(), dt = Math.min(0.05, (now - turned.at) / 1000);
  turned.at = now;
  gyroStatus.working = true;
  const v = toView(r.alpha! * RAD, r.beta! * RAD, r.gamma! * RAD, screenAngle(), up);
  const speed = Math.hypot(v.yaw, v.pitch), keep = speed < STEADY ? speed / STEADY : 1;
  turned.yaw += v.yaw * keep * dt;
  turned.pitch += v.pitch * keep * dt;
}
function onOrientation(e: DeviceOrientationEvent) {
  if (e.beta === null || e.gamma === null) return;
  const b = e.beta * RAD, g = e.gamma * RAD;
  up.x = -Math.cos(b) * Math.sin(g); up.y = Math.sin(b); up.z = Math.cos(b) * Math.cos(g); up.known = true;
}

type Asks = { requestPermission?: () => Promise<'granted' | 'denied'> };
/** iPhones ask the player first, and only right after a tap. Resolves to whether the sensors may be used. */
export async function askForGyro(): Promise<boolean> {
  try {
    for (const k of ['DeviceMotionEvent', 'DeviceOrientationEvent'] as const) {
      const ask = (window as unknown as Record<string, Asks | undefined>)[k]?.requestPermission;
      if (ask && (await ask.call((window as unknown as Record<string, Asks>)[k])) !== 'granted') { gyroStatus.denied = true; return false; }
    }
    gyroStatus.denied = false;
    return 'DeviceMotionEvent' in window;
  } catch { return false; }
}
const needsAsking = () => typeof (window as unknown as { DeviceMotionEvent?: Asks }).DeviceMotionEvent?.requestPermission === 'function';

export function setGyro(mode: GyroMode) {
  const on = mode !== 'off';
  if (on === gyroStatus.listening) return;
  gyroStatus.listening = on;
  const f = on ? window.addEventListener : window.removeEventListener;
  f.call(window, 'devicemotion', onMotion as EventListener);
  f.call(window, 'deviceorientation', onOrientation as EventListener);
  if (!on) { gyroStatus.working = false; up.known = false; }
  // The permission is forgotten when the page reloads, so ask again at the first tap
  else if (needsAsking()) window.addEventListener('pointerup', () => { if (gyroStatus.listening && !gyroStatus.working) askForGyro(); }, { once: true });
}

/** What the phone has turned since the last frame; always emptied, so nothing piles up while it is not wanted */
export function takeGyro() {
  const out = { yaw: turned.yaw, pitch: turned.pitch };
  turned.yaw = turned.pitch = 0;
  return out;
}

/** Steering from -1 (right) to 1 (left) by tipping the phone; 25 degrees is full lock */
export function gyroSteer() {
  if (!gyroStatus.listening || !up.known) return 0;
  const t = tiltOf(screenAngle(), up), dead = 0.045;
  return Math.max(-1, Math.min(1, (Math.sign(t) * Math.max(0, Math.abs(t) - dead)) / (25 * RAD)));
}
