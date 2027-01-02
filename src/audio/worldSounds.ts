import { soundEngine } from './soundEngine';

/** Short sounds of animals, temples, workshops and festivals. Each is built on the spot, so nothing has to be downloaded. */
export type Spot = NonNullable<ReturnType<typeof soundEngine.place>>;
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A tone whose pitch follows `bend` ([seconds, hertz]) inside a swell of volume */
export function tone({ ctx, out }: Spot, at: number, bend: [number, number][], gain: number, o: { type?: OscillatorType; attack?: number; formant?: [number, number]; vibrato?: [number, number] } = {}) {
  const t0 = ctx.currentTime + at, secs = bend[bend.length - 1][0];
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = o.type ?? 'sine';
  bend.forEach(([t, hz], i) => { if (i) osc.frequency.exponentialRampToValueAtTime(hz, t0 + t); else osc.frequency.setValueAtTime(hz, t0); });
  const up = Math.min(o.attack ?? 0.02, secs * 0.4);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + up);
  g.gain.setValueAtTime(gain, t0 + Math.max(up, secs * 0.6));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + secs);
  if (o.vibrato) {
    const l = ctx.createOscillator(), d = ctx.createGain();
    l.frequency.value = o.vibrato[0]; d.gain.value = o.vibrato[1];
    l.connect(d).connect(osc.frequency); l.start(t0); l.stop(t0 + secs);
  }
  if (o.formant) {
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = o.formant[0]; f.Q.value = o.formant[1];
    osc.connect(f).connect(g);
  } else osc.connect(g);
  g.connect(out);
  osc.start(t0); osc.stop(t0 + secs + 0.02);
}
export function hiss({ ctx, out, noise }: Spot, at: number, secs: number, freq: number, q: number, gain: number, attack = 0.004) {
  const t0 = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; s.loop = true;
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(attack, secs * 0.5));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + secs);
  s.connect(f).connect(g).connect(out);
  s.start(t0, Math.random()); s.stop(t0 + secs + 0.02);
}

const MAKE = {
  dog(s: Spot) {
    const size = rnd(0.8, 1.25);
    for (let i = 0, n = 1 + Math.floor(rnd(1, 4)); i < n; i++) {
      const t = i * rnd(0.26, 0.4);
      tone(s, t, [[0, 330 * size], [0.05, 540 * size], [0.16, 230 * size]], 0.5, { type: 'sawtooth', formant: [820 * size, 1.1] });
      hiss(s, t, 0.13, 1150 * size, 1.2, 0.28);
    }
  },
  goat(s: Spot) { const p = rnd(0.85, 1.2), d = rnd(0.6, 1); tone(s, 0, [[0, 330 * p], [d * 0.3, 395 * p], [d, 300 * p]], 0.5, { type: 'sawtooth', formant: [1150 * p, 1.6], vibrato: [11, 42], attack: 0.05 }); },
  cow(s: Spot) { const p = rnd(0.85, 1.1), d = rnd(1.3, 2); tone(s, 0, [[0, 98 * p], [d * 0.35, 142 * p], [d, 88 * p]], 0.75, { type: 'sawtooth', formant: [380 * p, 1.1], vibrato: [5, 3], attack: 0.3 }); },
  hen(s: Spot) { for (let i = 0, n = 2 + Math.floor(rnd(0, 5)); i < n; i++) tone(s, i * rnd(0.17, 0.3), [[0, rnd(520, 640)], [0.03, 760], [0.09, 430]], 0.32, { type: 'triangle', formant: [1250, 1] }); },
  rooster(s: Spot) {
    const p = rnd(0.92, 1.1);
    [[0, 0.17, 560, 640], [0.22, 0.13, 690, 720], [0.38, 0.28, 820, 880], [0.7, 0.75, 900, 470]].forEach(([t, d, a, b]) => tone(s, t, [[0, a * p], [d * 0.25, Math.max(a, b) * p], [d, b * p]], 0.42, { type: 'sawtooth', formant: [1750, 1.1], vibrato: [24, 12] }));
  },
  pigeon(s: Spot) { const p = rnd(0.9, 1.12); for (let i = 0; i < 2; i++) { tone(s, i * 0.95, [[0, 255 * p], [0.12, 315 * p], [0.42, 262 * p]], 0.32, { type: 'triangle', vibrato: [26, 20], attack: 0.07 }); tone(s, i * 0.95 + 0.45, [[0, 300 * p], [0.25, 245 * p]], 0.24, { type: 'triangle', attack: 0.06 }); } },
  sparrow(s: Spot) { for (let i = 0, n = 2 + Math.floor(rnd(0, 5)); i < n; i++) { const hz = rnd(3300, 4700); tone(s, i * rnd(0.11, 0.22), [[0, hz], [0.03, hz * 1.25], [0.07, hz * 0.85]], 0.13); } },
  crow(s: Spot) { const p = rnd(0.85, 1.15); for (let i = 0, n = 1 + Math.floor(rnd(1, 4)); i < n; i++) { tone(s, i * 0.42, [[0, 640 * p], [0.06, 760 * p], [0.28, 500 * p]], 0.4, { type: 'sawtooth', formant: [1300, 2.4], vibrato: [62, 90] }); hiss(s, i * 0.42, 0.25, 1500, 2, 0.12, 0.03); } },
  /** A cast bronze bell: partials that do not line up are what makes it sound like metal */
  bell(s: Spot) {
    const hz = rnd(390, 640);
    for (let n = 0, strikes = 1 + Math.floor(rnd(0, 3)); n < strikes; n++) [[0.5, 0.35, 4.5], [1, 0.5, 3.4], [1.19, 0.3, 2.6], [1.51, 0.18, 2], [2.01, 0.26, 1.6], [2.67, 0.12, 0.9], [4.1, 0.08, 0.4]].forEach(([k, a, d]) => {
      const t0 = s.ctx.currentTime + n * 0.85, o = s.ctx.createOscillator(), g = s.ctx.createGain();
      o.frequency.value = hz * k;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(a * 0.5, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g).connect(s.out); o.start(t0); o.stop(t0 + d);
    });
  },
  /** Metal beaten over an anvil: the sound of Patan's statue makers and Bhaktapur's pot menders */
  hammer(s: Spot) { const hz = rnd(1500, 1900); for (let i = 0; i < 7; i++) { const t = i * 0.37 + rnd(0, 0.03), a = i % 2 ? 0.2 : 0.34; [1, 1.47, 2.31].forEach((k, j) => tone(s, t, [[0, hz * k], [0.22 - j * 0.05, hz * k * 0.995]], a / (j + 1), { attack: 0.002 })); hiss(s, t, 0.03, 3200, 0.8, a); } },
  chisel(s: Spot) { for (let i = 0; i < 9; i++) { const t = i * 0.23 + rnd(0, 0.03); hiss(s, t, 0.05, rnd(800, 1100), 3, 0.6); tone(s, t, [[0, 420], [0.05, 260]], 0.22, { type: 'triangle', attack: 0.002 }); } },
  /** An electric grinder biting into metal */
  grinder(s: Spot) { const d = rnd(1.4, 2.6); tone(s, 0, [[0, 180], [0.3, 410], [d * 0.5, 350], [d - 0.3, 405], [d, 170]], 0.16, { type: 'sawtooth', attack: 0.2 }); hiss(s, 0.35, d - 0.6, 4300, 0.9, 0.22, 0.15); },
  sewing(s: Spot) { for (let i = 0, n = 16 + Math.floor(rnd(0, 14)); i < n; i++) hiss(s, i * 0.062, 0.03, i % 2 ? 1700 : 1150, 2.5, 0.26); },
  /** A short phrase on a bamboo flute, in the five notes of the hill tunes */
  flute(s: Spot) {
    const notes = [523, 587, 659, 784, 880, 1047]; let k = 2 + Math.floor(rnd(0, 2)), t = 0;
    for (let i = 0; i < 8; i++) { const d = [0.28, 0.28, 0.56, 0.84][Math.floor(rnd(0, 4))]; tone(s, t, [[0, notes[k] * 0.985], [0.05, notes[k]], [d, notes[k]]], 0.22, { type: 'triangle', attack: 0.05, vibrato: [5.5, 7] }); hiss(s, t, d, notes[k] * 2, 3, 0.035, 0.05); t += d; k = Math.max(0, Math.min(5, k + Math.round(rnd(-2, 2)))); }
  },
  cheer(s: Spot) { for (let i = 0; i < 9; i++) { const hz = rnd(170, 420), d = rnd(0.8, 1.6); tone(s, rnd(0, 0.5), [[0, hz * 0.8], [d * 0.3, hz * 1.3], [d, hz]], 0.13, { type: 'sawtooth', formant: [rnd(700, 1200), 1.4], attack: 0.2, vibrato: [6, 8] }); } hiss(s, 0, 2, 1400, 0.6, 0.15, 0.5); },
  cricket(s: Spot) { const hz = rnd(4100, 4700); for (let i = 0; i < 12; i++) if (i % 4 !== 3) tone(s, i * 0.06, [[0, hz], [0.04, hz]], 0.06); },
  sizzle(s: Spot) { hiss(s, 0, rnd(1.5, 2.6), 5200, 0.5, 0.12, 0.3); for (let i = 0; i < 9; i++) hiss(s, rnd(0, 1.6), 0.02, rnd(2200, 4200), 2, 0.2); }
};
export type WorldSoundKind = keyof typeof MAKE;
export const WORLD_SOUNDS = Object.keys(MAKE) as WorldSoundKind[];

/** Plays a sound at a volume from 0 to 1, and from -1 (left) to 1 (right) */
export function playWorldSound(kind: WorldSoundKind, gain: number, pan = 0) {
  if (gain < 0.02) return;
  const s = soundEngine.place(gain * 0.5, pan, kind === 'bell' ? 7 : 4.5);
  if (s) MAKE[kind](s);
}

if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __play: playWorldSound, __kinds: WORLD_SOUNDS });

/** How loud a place is for the listener, and on which side. `e` is the camera's world matrix. */
export function heard(x: number, z: number, at: { x: number; z: number }, e: ArrayLike<number>, range: number) {
  const dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz);
  return { gain: d < range ? (1 - d / range) ** 1.6 : 0, pan: (dx * e[0] + dz * e[2]) / (d + 2) };
}

/** Many people talking at once, too far away to follow: a few seconds that repeat without a seam */
export function murmurWave(rate: number): Float32Array {
  const n = rate * 5, d = new Float32Array(n);
  for (let p = 0; p < 9; p++) {
    const base = p % 2 ? rnd(165, 235) : rnd(95, 140), size = p % 2 ? 1.15 : 1;
    for (let at = Math.floor(rnd(0, 0.4) * rate), end = at + n; at < end;) {
      const len = Math.floor(rnd(0.1, 0.24) * rate), hz = base * rnd(0.88, 1.18), f1 = rnd(320, 760) * size, f2 = rnd(950, 2100) * size;
      const parts: [number, number][] = [];
      for (let h = 1; h <= 8; h++) { const f = hz * h, a = Math.exp(-(((f - f1) / 170) ** 2)) + 0.45 * Math.exp(-(((f - f2) / 260) ** 2)); if (a > 0.05) parts.push([(2 * Math.PI * f) / rate, a]); }
      for (const [w, a] of parts) {
        // Each sample of a sine follows from the two before it, which is far quicker than working out every one
        const k = 2 * Math.cos(w); let s1 = -Math.sin(w), s2 = -Math.sin(2 * w);
        for (let i = 0; i < len; i++) { const s0 = k * s1 - s2; s2 = s1; s1 = s0; const r = i / len; d[(at + i) % n] += s0 * a * 16 * r * r * (1 - r) * (1 - r); }
      }
      at += len + Math.floor((Math.random() < 0.16 ? rnd(0.4, 1.1) : rnd(0, 0.05)) * rate);
    }
  }
  let top = 0;
  for (const v of d) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < n; i++) d[i] = (d[i] / top) * 0.8;
  return d;
}
