/**
 * Motorcycle dynamics for a 350 cc single, in SI units. No rendering code, so it can be tested on its own.
 * Force = engine torque through the gearbox - drag - rolling resistance - brakes, capped by tyre grip.
 */
export type Surface = 'asphalt' | 'paving' | 'earth';

export interface BikeInput {
  /** 0..1 */
  throttle: number;
  /** Both brakes, modulated just below lock-up */
  brake: boolean;
  /** Rear wheel locked: longer stop, skid marks, less cornering grip */
  rearBrake: boolean;
  /** +1 left, -1 right */
  steer: number;
}

export interface BikeState {
  v: number;
  rpm: number;
  /** 0 is neutral */
  gear: number;
  throttle: number;
  steer: number;
  yawRate: number;
  lean: number;
  pitch: number;
  accel: number;
  shiftT: number;
  skid: number;
  fuel: number;
  engineOn: boolean;
}

export interface BikeEnv { surface: Surface; wet: boolean; engineLevel: number; gripLevel: number }

export const TANK_LITRES = 13;
const G = 9.81;
const MASS = 275;
const WHEEL_R = 0.333;
const RATIO = [0, 19.1, 12.5, 9.5, 7.6, 6.4];
const IDLE = 1000;
const REDLINE = 6500;
const GRIP: Record<Surface, number> = { asphalt: 0.92, paving: 0.74, earth: 0.56 };

export const newBike = (fuel = TANK_LITRES): BikeState => ({
  v: 0, rpm: IDLE, gear: 0, throttle: 0, steer: 0, yawRate: 0, lean: 0, pitch: 0, accel: 0, shiftT: 0, skid: 0, fuel, engineOn: true
});

/** Peak 27 Nm at 4000 rpm, falling away towards the red line */
export function torqueAt(rpm: number) {
  if (rpm > REDLINE) return 0;
  const x = (rpm - 4000) / 4000;
  return 27 * Math.max(0.3, 1 - x * x * 0.75);
}

export function gripOf(env: BikeEnv) {
  return GRIP[env.surface] * (env.wet ? 0.68 : 1) * (1 + (env.gripLevel - 1) * 0.07);
}

const approach = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

export function stepBike(s: BikeState, input: BikeInput, env: BikeEnv, dt: number) {
  if (s.fuel <= 0) s.engineOn = false;
  const mu = gripOf(env);
  const braking = input.brake || input.rearBrake;
  s.throttle = approach(s.throttle, braking ? 0 : input.throttle, 7, dt);
  const wheelRpm = (gear: number) => (Math.max(0, s.v) / WHEEL_R) * RATIO[gear] * 9.549;

  // Automatic clutch and gearbox: change up later the harder the throttle is held
  if (s.shiftT > 0) s.shiftT -= dt;
  else if (s.engineOn) {
    if (s.gear === 0) { if (input.throttle > 0 && !braking) s.gear = 1; }
    else if (s.v < 0.3 && input.throttle === 0) s.gear = 0;
    else if (s.gear < 5 && wheelRpm(s.gear) > 3300 + s.throttle * 2500) { s.gear++; s.shiftT = 0.22; }
    else if (s.gear > 1 && wheelRpm(s.gear) < 1700 + s.throttle * 700) { s.gear--; s.shiftT = 0.16; }
  }

  let drive = 0;
  if (s.engineOn) {
    const linked = s.gear ? wheelRpm(s.gear) : 0;
    const target = s.gear === 0 ? IDLE + s.throttle * 3500 : Math.max(IDLE + s.throttle * 1700, linked);
    s.rpm = approach(s.rpm, Math.min(REDLINE, target), 14, dt);
    if (s.gear && s.shiftT <= 0) {
      drive = (torqueAt(s.rpm) * (1 + (env.engineLevel - 1) * 0.14) * s.throttle * RATIO[s.gear] * 0.9) / WHEEL_R;
      // Closed throttle: the engine holds the bike back
      if (s.v > 1) drive -= (1 - s.throttle) * 6 * RATIO[s.gear];
    }
    s.fuel = Math.max(0, s.fuel - (0.0004 + s.throttle * (s.rpm / REDLINE) * 0.03) * dt);
  } else {
    s.rpm = approach(s.rpm, 0, 5, dt);
    s.gear = 0;
  }

  // Rear tyre can only pass on about two thirds of the bike's weight as drive
  const maxDrive = mu * MASS * G * 0.66;
  const spin = Math.max(0, drive - maxDrive) / maxDrive;
  drive = Math.min(drive, maxDrive);
  const before = s.v;
  const resist = 0.33 * s.v * Math.abs(s.v) + (Math.abs(s.v) > 0.05 ? Math.sign(s.v) * MASS * G * (env.surface === 'earth' ? 0.035 : 0.018) : 0);
  s.v += ((drive - resist) / MASS) * dt;

  let brakeG = 0;
  if (s.v > 0 && braking) {
    // Rider and ABS stop short of the full tyre limit; a locked rear wheel manages far less
    brakeG = input.brake ? mu * 0.82 : mu * 0.42;
    s.v = Math.max(0, s.v - brakeG * G * dt);
  }
  // Too slow for the engine to matter: paddle backwards, or push a dead bike along
  if (s.v < 0.4 && input.brake) s.v = approach(s.v, -1.1, 3, dt);
  else if (s.v < 1.5 && input.throttle > 0 && !s.engineOn && !input.rearBrake) s.v = approach(s.v, 1.4, 2, dt);
  else if (Math.abs(s.v) < 0.12 && drive <= 0) s.v = 0;
  else if (s.v < 0) s.v = approach(s.v, 0, 5, dt);

  const locked = input.rearBrake && before > 2;
  s.skid = locked ? Math.min(1, before / 8) : Math.min(1, spin * 1.5);

  // Friction circle: grip spent on braking is not available for turning
  const left = Math.sqrt(Math.max(0.15, 1 - (brakeG / mu) ** 2));
  const latMax = mu * G * 0.78 * left * (locked ? 0.6 : 1);
  s.steer = approach(s.steer, input.steer, 5.5, dt);
  const speed = Math.abs(s.v);
  const rate = speed < 0.05 ? 0 : Math.min(speed / 2.4, latMax / speed);
  s.yawRate = s.steer * rate * (s.v < 0 ? -1 : 1);
  s.lean = approach(s.lean, Math.atan((speed * s.yawRate) / G), 9, dt);

  s.accel = approach(s.accel, (s.v - before) / Math.max(dt, 1e-4), 10, dt);
  s.pitch = approach(s.pitch, Math.max(-0.075, Math.min(0.06, s.accel * 0.011)), 9, dt);
  return s;
}
