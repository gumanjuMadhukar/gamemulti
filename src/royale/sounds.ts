import { sharedAudio } from '../audio/sleep';

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let volume = 1;
export function setBattleVolume(v: number) { volume = v; if (out) out.gain.value = v; }
let noise: AudioBuffer | null = null;
function audio() {
  if (!ctx) {
    ctx = sharedAudio()!;
    out = ctx.createGain();
    out.gain.value = volume;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
function burst(o: { type?: BiquadFilterType; from: number; to: number; time: number; gain: number; pan?: number; q?: number; after?: number }) {
  try {
    const a = audio(), t = a.currentTime + (o.after ?? 0), s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), p = a.createStereoPanner();
    s.buffer = noise;
    f.type = o.type ?? 'lowpass';
    f.Q.value = o.q ?? 0.7;
    f.frequency.setValueAtTime(o.from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t + o.time);
    g.gain.setValueAtTime(o.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + o.time);
    p.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    s.connect(f).connect(g).connect(p).connect(out!);
    s.start(t, Math.random() * 0.5, o.time + 0.05);
  } catch { /* no sound allowed yet */ }
}
/** A shot: sharp when close, a dull thump with an echo from far away */
export function bang(kind: string, dist: number, pan: number) {
  const k = { pistol: [5200, 0.16, 0.34], smg: [4600, 0.15, 0.32], rifle: [3900, 0.24, 0.46], shotgun: [2600, 0.34, 0.6], sniper: [3200, 0.5, 0.66] }[kind] ?? [4000, 0.2, 0.4];
  const near = 1 / (1 + dist / 45), g = k[2] * near;
  if (g < 0.012) return;
  const late = dist / 340;
  burst({ from: k[0] * (0.25 + near * 0.75), to: 160, time: k[1], gain: g, pan, after: late });
  burst({ from: 420, to: 60, time: k[1] * 2.2, gain: g * 0.7, pan, after: late });
  burst({ from: 1300 * (0.4 + near * 0.6), to: 120, time: 0.9, gain: g * 0.16, pan: -pan * 0.5, after: late + 0.12 });
}
export const boomSound = (dist: number, pan: number) => { const g = 1.1 / (1 + dist / 40); burst({ from: 900, to: 40, time: 1.5, gain: g, pan, after: dist / 340 }); burst({ from: 4000, to: 200, time: 0.25, gain: g * 0.5, pan, after: dist / 340 }); };
export const step = (gain: number, pan = 0) => burst({ from: 700 + Math.random() * 300, to: 120, time: 0.09, gain: gain * 0.1, pan });
export const click = (f = 2400, gain = 0.12) => burst({ type: 'bandpass', from: f, to: f * 0.7, time: 0.05, gain, q: 4 });
export const thud = () => burst({ from: 260, to: 50, time: 0.22, gain: 0.5 });
export const fleshHit = (head: boolean) => burst({ type: 'bandpass', from: head ? 2600 : 900, to: head ? 1400 : 300, time: 0.08, gain: 0.3, q: 2 });
export const wind = (g: number) => burst({ from: 900, to: 500, time: 0.5, gain: g * 0.12 });
