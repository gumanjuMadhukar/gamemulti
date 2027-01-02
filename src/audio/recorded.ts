import { soundEngine } from './soundEngine';

/** Nepali lines recorded by scripts/voices, one file per person. The browser's own voice speaks only what is not among them. */
export interface Recorded { file: string; g: 'm' | 'f'; age: 'child' | 'adult' | 'elder'; clips: Record<string, [number, number]> }
let index: Record<string, Recorded> | null = null;
let loading: Promise<void> | null = null;
export const loadVoices = () => (loading ??= fetch('/assets/voices/index.json').then((r) => (r.ok ? r.json() : null)).then((d) => { index = d; }).catch(() => {}));

/** Same as key() in scripts/voices/speak.py */
export function keyOf(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
}
const packs = new Map<string, Promise<ArrayBuffer | null>>();
const pack = (file: string) => {
  let p = packs.get(file);
  if (!p) packs.set(file, (p = fetch(`/assets/voices/${file}.bin`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => { packs.delete(file); return null; })));
  return p;
};
/** Fetch people's voices before they are needed */
export const warm = (...names: string[]) => { void loadVoices().then(() => names.forEach((n) => { const v = index?.[n]; if (v) void pack(v.file); })); };

export interface Wanted { /** This person if they recorded it */ name?: string; g?: 'm' | 'f'; age?: Recorded['age']; /** The same number always gives the same voice */ seed?: number }
/** Who recorded this line: the person asked for, or somebody like them */
export function findVoice(text: string, w: Wanted): { voice: string; clip: [number, number] } | null {
  if (!index) { void loadVoices(); return null; }
  const k = keyOf(text.trim()), own = w.name ? index[w.name]?.clips[k] : undefined;
  if (own) return { voice: w.name!, clip: own };
  let fit = Object.entries(index).filter(([, v]) => v.clips[k] && (!w.g || v.g === w.g || v.age === 'child'));
  const near = fit.filter(([, v]) => v.age === (w.age ?? 'adult'));
  if (near.length) fit = near;
  if (!fit.length) return null;
  const [voice, v] = fit[(w.seed ?? Math.floor(Math.random() * 997)) % fit.length];
  return { voice, clip: v.clips[k] };
}
/** Seconds of speech, once it has started. 0 if there is no sound at the moment. */
export async function playClip(f: { voice: string; clip: [number, number] }, gain: number, pan = 0): Promise<number> {
  const b = await pack(index![f.voice].file);
  const s = b && soundEngine.place(gain, pan, 12);
  if (!b || !s) return 0;
  try {
    const buf = await s.ctx.decodeAudioData(b.slice(f.clip[0], f.clip[0] + f.clip[1])), q = s.ctx.createBufferSource();
    q.buffer = buf; q.connect(s.out); q.start();
    return buf.duration;
  } catch { return 0; }
}
if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __rec: { findVoice, playClip, voices: () => index } });
