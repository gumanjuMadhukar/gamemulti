/** One loop of engine sound per kind of vehicle, worked out at a reference speed and played faster or slower */
export type EngineKind = 'bullet' | 'moto' | 'scooter' | 'sport' | 'car' | 'sedan' | 'diesel' | 'taxi' | 'tempo';
export const ENGINE_KINDS: EngineKind[] = ['bullet', 'moto', 'scooter', 'sport', 'car', 'sedan', 'diesel', 'taxi', 'tempo'];
export const REF_RPM = 1500;
const CYCLES = 8;

interface Spec {
  /** Cylinders firing in each two turns of the crank */
  fires: number;
  /** Pitch and decay of the exhaust note, and of the sharper knock on top of it */
  thump: [number, number];
  knock: [number, number, number];
  crackle: number;
  /** Valve and body rattle */
  rattle: number;
  /** How much one firing differs from the next */
  uneven: number;
}
const SPECS: Record<Exclude<EngineKind, 'tempo'>, Spec> = {
  // A 350 cc single: one slow, heavy beat
  bullet: { fires: 1, thump: [62, 34], knock: [131, 52, 0.5], crackle: 1.6, rattle: 0.1, uneven: 0.14 },
  // A 150 cc commuter: the same beat, but small and sharp
  moto: { fires: 1, thump: [118, 58], knock: [310, 85, 0.6], crackle: 1.1, rattle: 0.22, uneven: 0.08 },
  // A 110 cc scooter: soft and buzzing, its belt louder than its exhaust
  scooter: { fires: 1, thump: [142, 74], knock: [395, 120, 0.35], crackle: 0.7, rattle: 0.3, uneven: 0.05 },
  // A 200 cc sports bike: hard and hollow
  sport: { fires: 2, thump: [152, 52], knock: [428, 64, 0.8], crackle: 1.9, rattle: 0.08, uneven: 0.06 },
  // A four-cylinder hatchback runs smoothly
  car: { fires: 4, thump: [84, 60], knock: [168, 90, 0.25], crackle: 0.5, rattle: 0.05, uneven: 0.05 },
  // A larger saloon, hardly more than a hum
  sedan: { fires: 4, thump: [66, 44], knock: [138, 80, 0.18], crackle: 0.3, rattle: 0.03, uneven: 0.03 },
  // A diesel jeep: every stroke a knock
  diesel: { fires: 4, thump: [58, 50], knock: [610, 170, 0.75], crackle: 2, rattle: 0.26, uneven: 0.16 },
  // The old three-cylinder taxi: uneven, with loose panels
  taxi: { fires: 3, thump: [96, 46], knock: [225, 70, 0.55], crackle: 1.3, rattle: 0.34, uneven: 0.3 }
};

export function engineWave(kind: EngineKind, rate: number): Float32Array {
  const cycle = Math.round((rate * 120) / REF_RPM);
  const d = new Float32Array(cycle * CYCLES);
  if (kind === 'tempo') {
    // Electric: no beat at all, just motor hum and the whine of its gears. Whole numbers of waves keep the loop seamless.
    const turns = (hz: number) => (2 * Math.PI * Math.round((hz * d.length) / rate)) / d.length;
    const parts: [number, number][] = [[turns(104), 0.5], [turns(312), 0.24], [turns(728), 0.3], [turns(741), 0.2], [turns(1456), 0.1]];
    for (let i = 0; i < d.length; i++) for (const [w, a] of parts) d[i] += Math.sin(w * i) * a;
  } else {
    const q = SPECS[kind];
    const step = cycle / q.fires;
    for (let n = 0; n < CYCLES * q.fires; n++) {
      const power = 1 - Math.random() * q.uneven;
      const from = Math.round(n * step), to = Math.round((n + 1) * step);
      let low = 0;
      for (let i = from; i < to; i++) {
        const t = (i - from) / rate;
        low += (Math.random() * 2 - 1 - low) * 0.12;
        const bang = Math.sin(2 * Math.PI * q.thump[0] * t) * Math.exp(-t * q.thump[1]) + Math.sin(2 * Math.PI * q.knock[0] * t) * Math.exp(-t * q.knock[1]) * q.knock[2];
        const valves = low * q.rattle * (Math.abs(((i - from) / (to - from)) * 4 - 2) % 1 < 0.08 ? 1 : 0.25);
        d[i] = (bang + low * Math.exp(-t * 60) * q.crackle) * power * Math.min(1, (i - from) / 40, (to - i) / 30) + valves;
      }
    }
  }
  // Equally loud, so that the mix decides which one stands out
  let sum = 0;
  for (const v of d) sum += v * v;
  const k = 0.22 / Math.sqrt(sum / d.length);
  for (let i = 0; i < d.length; i++) d[i] = Math.max(-1, Math.min(1, d[i] * k));
  return d;
}

const GEARS: Record<EngineKind, { idle: number; top: number; steps: number[] }> = {
  bullet: { idle: 1000, top: 3600, steps: [0, 5, 9, 14, 20] },
  moto: { idle: 1400, top: 5600, steps: [0, 4, 7.5, 11, 16] },
  scooter: { idle: 1600, top: 5200, steps: [0] },
  sport: { idle: 1300, top: 6400, steps: [0, 4.5, 8.5, 12.5, 18] },
  car: { idle: 850, top: 3000, steps: [0, 4.5, 9, 14, 20] },
  sedan: { idle: 750, top: 2700, steps: [0, 5, 10, 15, 21] },
  diesel: { idle: 700, top: 2300, steps: [0, 3.5, 7, 12, 18] },
  taxi: { idle: 950, top: 3400, steps: [0, 4, 8, 13, 19] },
  tempo: { idle: 0, top: 0, steps: [] }
};
/** How fast to play the loop for a road user at this speed (m/s): revs climb and drop with every gear */
export function engineRate(kind: EngineKind, speed: number) {
  const v = Math.abs(speed);
  if (kind === 'tempo') return 0.35 + v * 0.13;
  const { idle, top, steps } = GEARS[kind];
  const g = Math.max(0, steps.findIndex((s, i) => v >= s && v < (steps[i + 1] ?? Infinity)));
  const from = steps[g], to = steps[g + 1] ?? from + 8;
  const low = g ? idle + (top - idle) * 0.42 : idle;
  return Math.min(top * 1.15, low + (top - low) * ((v - from) / (to - from))) / REF_RPM;
}
