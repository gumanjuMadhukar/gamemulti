import type { VoiceCharacter } from '../data/voiceCharacters';

/** Who speaks with which installed voice, and how high and fast. The same person always sounds the same. */
export interface CastVoice { voice: SpeechSynthesisVoice | null; pitch: number; rate: number; /** The voice can read Nepali script */ devanagari: boolean }
type V = Pick<SpeechSynthesisVoice, 'name' | 'lang'>;

// Browsers write some names in the script of the language itself
const WOMAN = /हिन्दी|हेमकला|स्वरा|आरोही|अनन्या|काव्या|female|woman|hemkala|swara|neerja|priya|aditi|aarohi|ananya|kavya|heera|kalpana|veena|lekha|samantha|aria|jenny|ava|emma|michelle|ana\b|libby|sonia|maisie|zira|hazel|susan|karen|moira|tessa|natasha|us english/i;
const MAN = /सागर|मधुर|मनोहर|आरव|कुणाल|रेहान|\bmale|\bman\b|sagar|madhur|prabhat|hemant|ravi|rishi|manohar|aarav|kunal|rehaan|david|mark|george|guy|daniel|alex|andrew|brian|christopher|eric|ryan|thomas|william|james|fred/i;
export const voiceGender = (v: V): 'm' | 'f' | '?' => (WOMAN.test(v.name) ? 'f' : MAN.test(v.name) ? 'm' : '?');

/** Voices that sound right for a street in Nepal, best first: Nepali, then others that read the same script, then Indian English */
function suitable(voices: V[], gender: 'm' | 'f') {
  const rank = (v: V) => {
    const l = v.lang.toLowerCase().replace('_', '-');
    const at = l.startsWith('ne') ? 0 : l.startsWith('hi') ? 1 : l.startsWith('mr') ? 2 : l === 'en-in' ? 3 : /^en/.test(l) ? 4 : 9;
    return at * 10 + (/natural|neural|online|google/i.test(v.name) ? 0 : 5);
  };
  const fit = voices.filter((v) => rank(v) < 90 && voiceGender(v) === gender).sort((a, b) => rank(a) - rank(b));
  const any = fit.length ? fit : voices.filter((v) => rank(v) < 90).sort((a, b) => rank(a) - rank(b));
  const local = any.filter((v) => rank(v) < 30);
  // Foreign English voices only when there is nothing closer
  const near = any.filter((v) => rank(v) < 40);
  return { script: local.slice(0, 6), all: (near.length ? near : any).slice(0, 12) };
}

const SPAN = { m: [0.55, 1.28], f: [0.82, 1.62] } as const;
const PACE = [-0.13, 0.05, -0.04, 0.14];

/**
 * Casts everybody at once. People are dealt out over the suitable voices, and those who share one are spread over
 * its whole range of pitch, deepest first, with neighbours in pitch also speaking at clearly different speeds.
 */
export function castVoices(people: VoiceCharacter[], voices: SpeechSynthesisVoice[]): Map<string, CastVoice> {
  const cast = new Map<string, CastVoice>();
  for (const gender of ['m', 'f'] as const) {
    const pool = suitable(voices, gender);
    const group = people.filter((p) => p.gender === gender);
    const shared = new Map<V | null, VoiceCharacter[]>();
    for (const p of group) {
      // English speakers may have any of them, the others one that reads Nepali script; always the least used so far
      const from = p.langPref !== 'en-IN' && pool.script.length ? pool.script : pool.all;
      let v: V | null = null;
      for (const q of from) if (!v || (shared.get(q)?.length ?? 0) < (shared.get(v)?.length ?? 0)) v = q;
      shared.set(v, [...(shared.get(v) ?? []), p]);
    }
    const [lo, hi] = SPAN[gender];
    for (const [v, list] of shared) {
      list.sort((a, b) => a.pitch - b.pitch || a.rate - b.rate || a.id.localeCompare(b.id));
      list.forEach((p, i) => cast.set(p.id, {
        voice: v as SpeechSynthesisVoice | null,
        pitch: list.length > 1 ? lo + ((hi - lo) * i) / (list.length - 1) : Math.max(lo, Math.min(hi, p.pitch)),
        rate: Math.max(0.72, Math.min(1.25, p.rate + PACE[i % PACE.length])),
        devanagari: !!v && /^(ne|hi|mr)/i.test(v.lang)
      }));
    }
  }
  return cast;
}
