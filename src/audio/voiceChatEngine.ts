import { sharedAudio } from './sleep';
import { CastVoice, castVoices } from './voiceCast';
import { findVoice, loadVoices, playClip, warm } from './recorded';
import { Caller, CallKind, CALLS } from '../data/streetCalls';
import { NEPALI_PHRASES, NEWARI_PHRASES, PhraseCategory, SpokenPhrase, VOICE_CHARACTERS, VoiceCharacter, VoiceGroup } from '../data/voiceCharacters';

/** Strict default proximity radius requested for realistic local voices: 10 metres. */
export const MAX_VOICE_RADIUS = 10;

export interface VoiceCaption {
  speaker: string;
  role: string;
  ne: string;
  en: string;
  ts: number;
}

/**
 * Natural proximity & team radio voice engine supporting 112 distinct voice characters
 * and authentic Nepali / Nepal Bhasa (Newari) / tactical callouts.
 * voiceCast gives each of them an installed voice, pitch and pace of their own (ne-NP -> hi-IN -> mr-IN -> en-IN -> en),
 * routes Devanagari script to Indic voices and Romanized fallback to English voices,
 * and adds Web Audio radio squelch clicks for squad/police communications.
 */
const seedOf = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
class VoiceChatEngine {
  public enabled = true;
  /** From the settings, 0 to 1 */
  public volume = 1;
  /** 'auto' blends Newari (Nepal Bhasa) naturally in heritage squares; 'newari' forces Newari; 'nepali' forces Nepali. */
  public languageMode: 'auto' | 'newari' | 'nepali' = 'auto';
  public readonly characters = VOICE_CHARACTERS;
  public readonly characterCount = VOICE_CHARACTERS.length;
  public lastCaption: VoiceCaption | null = null;

  private voices: SpeechSynthesisVoice[] = [];
  private cast: Map<string, CastVoice> | null = null;
  private radioCtx: AudioContext | null = null;
  private lastSpokenAt = 0;
  private quietUntil = 0;
  private turn: Promise<void> = Promise.resolve();
  private usedIdx: Record<string, number> = {};

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const refresh = () => {
        try {
          this.voices = window.speechSynthesis.getVoices() || [];
        } catch {
          this.voices = [];
        }
        this.cast = null;
      };
      refresh();
      window.speechSynthesis.onvoiceschanged = refresh;
    }
  }

  /** Walkie-talkie / police radio squelch click cue before & after tactical callouts. */
  private playRadioClick(open: boolean) {
    try {
      this.radioCtx = sharedAudio();
      if (!this.radioCtx) return;
      if (this.radioCtx.state === 'suspended') this.radioCtx.resume().catch(() => {});
      const now = this.radioCtx.currentTime;
      const osc = this.radioCtx.createOscillator();
      const gain = this.radioCtx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(open ? 1320 : 980, now);
      osc.frequency.exponentialRampToValueAtTime(open ? 1640 : 720, now + 0.045);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(gain).connect(this.radioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {
      // Ignore if AudioContext is blocked prior to user gesture
    }
  }

  /** The voice, pitch and pace that belong to this person */
  public voiceOf(char: VoiceCharacter): CastVoice {
    if (this.voices.length === 0 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { this.voices = window.speechSynthesis.getVoices() || []; } catch {}
      if (this.voices.length) this.cast = null;
    }
    this.cast ??= castVoices(this.characters, this.voices);
    return this.cast.get(char.id)!;
  }

  /** A line in a conversation the player is having: always spoken, one after the other. Without a voice that reads Nepali script, in English. */
  public converse(speaker: string, ne: string, en: string) {
    if (!this.enabled) return;
    const who = this.resolveCharacter(speaker), rec = findVoice(ne, { name: speaker, g: who.gender, age: who.age === 'elder' ? 'elder' : 'adult', seed: seedOf(speaker) });
    if (rec) {
      this.lastSpokenAt = performance.now() / 1000;
      // One after the other, as people do
      this.turn = this.turn.then(async () => { const secs = await playClip(rec, 1.5 * this.volume); this.lastSpokenAt = performance.now() / 1000 + secs; await new Promise((ok) => setTimeout(ok, secs * 920)); });
      return;
    }
    if ( typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const c = this.voiceOf(this.resolveCharacter(speaker));
    this.lastSpokenAt = performance.now() / 1000;
    try {
      const u = new SpeechSynthesisUtterance(c.devanagari ? ne : en);
      if (c.voice) { u.voice = c.voice; u.lang = c.voice.lang; } else u.lang = 'en-IN';
      u.pitch = c.pitch;
      u.rate = c.rate;
      u.volume = Math.min(1, this.volume);
      window.speechSynthesis.speak(u);
    } catch { /* speech is an extra */ }
  }

  /** Something said in passing: near enough to hear, not meant for the player. Returns the line, or null if it stays quiet. */
  public overhear(kind: CallKind, by: Caller, gain: number, pan: number, seed = 0) {
    const now = performance.now() / 1000;
    if (!this.enabled || gain < 0.05 || now < this.quietUntil || now - this.lastSpokenAt < 1.2) return null;
    const list = CALLS[kind].filter((c) => c.by.includes(by));
    if (!list.length) return null;
    const line = list[(this.usedIdx[`call-${kind}${by}`] = (this.usedIdx[`call-${kind}${by}`] ?? Math.floor(Math.random() * 20)) + 1) % list.length];
    const rec = findVoice(line.ne, { g: by === 'child' ? undefined : by === 'man' || by === 'elderMan' ? 'm' : 'f', age: by === 'child' ? 'child' : by.startsWith('elder') ? 'elder' : 'adult', seed });
    if (!rec) return null;
    this.quietUntil = now + 0.7;
    void playClip(rec, gain * 1.1 * this.volume, pan).then((secs) => { this.quietUntil = performance.now() / 1000 + secs * 0.6; });
    return line;
  }
  /** Voices that are about to be needed */
  public warm(...names: string[]) { warm(...names); }

  /** Find a specific voice character by name, or hash deterministically into the roster. */
  public resolveCharacter(name: string): VoiceCharacter {
    const exact = this.characters.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (exact) return exact;
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return this.characters[h % this.characters.length];
  }

  /** Pick a rotating character from a specific group (e.g., elder, vendor, jatra, squad, police). */
  public pickCharacter(group?: VoiceGroup): VoiceCharacter {
    const pool = group ? this.characters.filter((c) => c.group === group) : this.characters;
    const key = group || 'all';
    const idx = (this.usedIdx[key] ?? 0) % pool.length;
    this.usedIdx[key] = idx + 1;
    return pool[idx];
  }

  /** Pick a rotating phrase from Nepali or authentic Nepal Bhasa (Newari) bank. */
  public pickPhrase(category: PhraseCategory, useNewari = false): SpokenPhrase {
    const bank = useNewari || this.languageMode === 'newari' ? NEWARI_PHRASES : NEPALI_PHRASES;
    const list = bank[category] || NEPALI_PHRASES[category];
    const key = `ph-${useNewari ? 'newa-' : ''}${category}`;
    const idx = (this.usedIdx[key] ?? 0) % list.length;
    this.usedIdx[key] = idx + 1;
    return list[idx];
  }

  /** Speak raw text (strictly capped to proximity maxRange, default 10 m). */
  public speak(text: string, speaker: string, distMeters = 0, maxRange = MAX_VOICE_RADIUS, priority: 'normal' | 'high' = 'normal') {
    const char = this.resolveCharacter(speaker);
    this.deliver(text, text, text, char, distMeters, maxRange, priority);
  }

  /** Speak an authentic Nepal Bhasa (Newari) / Nepali / tactical phrase using a fitting character from our 112-voice roster. */
  public speakCategory(
    category: PhraseCategory,
    opts?: {
      group?: VoiceGroup;
      speaker?: string;
      dist?: number;
      maxRange?: number;
      priority?: 'normal' | 'high';
      newari?: boolean;
      onSubtitle?: (msg: string) => void;
    }
  ): VoiceCaption | null {
    const groupMap: Record<PhraseCategory, VoiceGroup> = {
      greeting: 'elder',
      bump: Math.random() < 0.4 ? 'youth' : Math.random() < 0.7 ? 'vendor' : 'elder',
      jatra: 'jatra',
      market: 'vendor',
      traffic: 'taxi_driver',
      combat: 'squad',
      police: 'police',
      businessman: 'businessman',
      photographer: 'photographer',
      taxi_driver: 'taxi_driver',
      civic_hero: 'civic_hero',
      hit_scream: 'youth',
      crowd_gather: Math.random() < 0.5 ? 'civic_hero' : 'vendor'
    };
    const char = opts?.speaker ? this.resolveCharacter(opts.speaker) : this.pickCharacter(opts?.group ?? groupMap[category]);
    const wantNewari = this.languageMode === 'newari'
      ? true
      : this.languageMode === 'nepali'
        ? false
        : Boolean(opts?.newari ?? Math.random() < 0.48);
    const phrase = this.pickPhrase(category, wantNewari);
    const caption = this.deliver(
      phrase.ne,
      phrase.ro,
      phrase.en,
      char,
      opts?.dist ?? 2,
      opts?.maxRange ?? MAX_VOICE_RADIUS,
      opts?.priority ?? (category === 'bump' || category === 'hit_scream' ? 'high' : 'normal')
    );
    if (caption && opts?.onSubtitle) {
      opts.onSubtitle(`${char.name}: "${phrase.ro}" (${phrase.en})`);
    }
    return caption;
  }

  private deliver(
    devaText: string,
    romanText: string,
    enSubtitle: string,
    char: VoiceCharacter,
    distMeters: number,
    maxRange: number,
    priority: 'normal' | 'high'
  ): VoiceCaption | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined' || distMeters > maxRange) return null;
    const rec = findVoice(devaText, { name: char.name, g: char.gender, age: char.age === 'elder' ? 'elder' : 'adult', seed: seedOf(char.id) });
    if (!rec && !('speechSynthesis' in window)) return null;

    const now = performance.now() / 1000;
    // Anti-spam throttle so voices sound natural & calmly paced
    if (priority === 'normal' && (now - this.lastSpokenAt < 2.2 || window.speechSynthesis?.speaking)) return null;
    if (priority === 'high' && now - this.lastSpokenAt < 0.9) return null;
    this.lastSpokenAt = now;

    const { voice, pitch, rate, devanagari } = this.voiceOf(char);
    const spoken = (devanagari ? devaText : romanText).trim();
    if (!spoken) return null;

    // Smooth inverse-power distance attenuation: full crisp tone up close, softly fading to silent right at maxRange (10 m)
    const dNorm = Math.max(0, Math.min(1, distMeters / Math.max(1, maxRange)));
    const vol = Math.pow(1 - dNorm, 1.55);
    if (vol < 0.04) return null;

    if (rec) {
      if (char.radio) this.playRadioClick(true);
      void playClip(rec, vol * 1.4 * this.volume).then((secs) => { this.lastSpokenAt = Math.max(this.lastSpokenAt, performance.now() / 1000 + secs - 1); if (char.radio) setTimeout(() => this.playRadioClick(false), secs * 1000); });
      return (this.lastCaption = { speaker: char.name, role: char.role, ne: devaText, en: enSubtitle, ts: now });
    }

    // Subtle per-character frequency/pitch differentiation + gentle smoothing with distance
    const jitter = (Math.random() - 0.5) * 0.02;
    const distPitchShift = -dNorm * 0.04;
    const distRateShift = -dNorm * 0.05;

    try {
      if (priority === 'high' && window.speechSynthesis.speaking) window.speechSynthesis.cancel();
      if (char.radio) this.playRadioClick(true);

      const utter = new SpeechSynthesisUtterance(spoken);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = char.langPref;
      }
      utter.volume = Math.min(1, Math.max(0.05, vol) * this.volume);
      utter.pitch = Math.max(0.5, Math.min(1.7, pitch + jitter + distPitchShift));
      utter.rate = Math.max(0.7, Math.min(1.28, rate + jitter * 0.4 + distRateShift));
      utter.onend = () => { if (char.radio) this.playRadioClick(false); };
      window.speechSynthesis.speak(utter);
    } catch {
      // Gracefully ignore if browser blocks autoplay before user gesture
    }

    const cap: VoiceCaption = { speaker: char.name, role: char.role, ne: devaText, en: enSubtitle, ts: now };
    this.lastCaption = cap;
    return cap;
  }

  public stopAll() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  }
}

export const voiceChatEngine = new VoiceChatEngine();
if (typeof window !== 'undefined') setTimeout(() => void loadVoices(), 3000);
if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __voice: voiceChatEngine });
