import { sharedAudio } from './sleep';
import { RadioStationId } from '../utils/viceState';

export const RADIO_STATIONS: { id: RadioStationId; label: string; tag: string }[] = [
  { id: 'off', label: 'Radio Off', tag: 'SILENT' },
  { id: 'vice86', label: 'Vice Synth 86', tag: 'SYNTHWAVE' },
  { id: 'ktmfm', label: 'Kathmandu FM', tag: 'FOLK GROOVE' },
  { id: 'chill', label: 'Himalayan Chill', tag: 'AMBIENT' }
];

/** Pure Web Audio API tactical SFX & synthesized Vice City radio (no external copyrighted MP3s). */
class RadioAndSfxEngine {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private step = 0;
  public station: RadioStationId = 'off';
  public enabled = true;
  private effects: GainNode | null = null;
  private music: GainNode | null = null;
  private volumes = { effects: 1, music: 1 };

  /** From the settings. Music is mixed quietly, so half way up is its natural loudness. */
  setVolume(effects: number, music: number) {
    this.volumes = { effects, music: music * 2 };
    if (this.effects) this.effects.gain.value = this.volumes.effects;
    if (this.music) this.music.gain.value = this.volumes.music;
  }

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      this.ctx = sharedAudio();
      if (!this.ctx) return null;
      this.effects = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.effects.connect(this.ctx.destination);
      this.music.connect(this.ctx.destination);
      this.setVolume(this.volumes.effects, this.volumes.music / 2);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private playNote(freq: number, dur: number, type: OscillatorType, gainPeak: number, filterHz = 2200, music = false) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(filterHz, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(f).connect(g).connect(music ? this.music! : this.effects!);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  setStation(next: RadioStationId) {
    this.station = next;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (next === 'off' || !this.enabled) return;
    this.ensure();
    this.step = 0;
    const bpmMs = next === 'vice86' ? 235 : next === 'ktmfm' ? 260 : 520;
    const bassVice = [110, 110, 146.8, 146.8, 130.8, 130.8, 98, 123.5];
    const leadVice = [440, 523.3, 659.3, 523.3, 587.3, 493.9, 392, 440];
    const ktmScale = [261.6, 293.7, 329.6, 392, 440, 523.3, 392, 329.6];

    this.timer = window.setInterval(() => {
      if (!this.enabled || this.station === 'off') return;
      const i = this.step++;
      if (this.station === 'vice86') {
        this.playNote(bassVice[i % bassVice.length], 0.22, 'sawtooth', 0.032, 620, true);
        if (i % 2 === 0) this.playNote(leadVice[(i / 2) % leadVice.length], 0.34, 'square', 0.016, 1600, true);
        if (i % 4 === 0) this.playNote(62, 0.14, 'sine', 0.06, 260, true); // Kick thump
      } else if (this.station === 'ktmfm') {
        // Warm pentatonic melody + rhythmic madal beat
        this.playNote(ktmScale[i % ktmScale.length], 0.28, 'triangle', 0.028, 1400, true);
        if (i % 2 === 0) this.playNote(i % 4 === 0 ? 92 : 165, 0.12, 'sine', 0.045, 380, true);
      } else if (this.station === 'chill') {
        const pad = [196, 246.9, 293.7, 329.6];
        this.playNote(pad[i % pad.length], 0.9, 'sine', 0.024, 900, true);
        if (i % 2 === 0) this.playNote(pad[(i + 2) % pad.length] * 2, 0.7, 'triangle', 0.01, 1200, true);
      }
    }, bpmMs);
  }

  stopRadio() {
    this.setStation('off');
  }

  /** Crisp Counter-Strike inspired gunshot synthesis */
  gunshot(kind: 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'knife', loud = 1) {
    const ctx = this.ensure();
    if (!ctx) return;
    if (kind === 'knife') {
      this.playNote(680, 0.08, 'triangle', 0.04 * loud, 1800);
      return;
    }
    const now = ctx.currentTime;
    const dur = kind === 'sniper' ? 0.34 : kind === 'shotgun' ? 0.28 : kind === 'rifle' ? 0.12 : 0.14;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(kind === 'sniper' ? 680 : kind === 'shotgun' ? 520 : kind === 'rifle' ? 1150 : 1450, now);
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime((kind === 'sniper' ? 0.28 : kind === 'shotgun' ? 0.25 : 0.16) * loud, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f).connect(g).connect(this.effects!);
    src.start(now);
    // Low punch body
    this.playNote(kind === 'sniper' ? 92 : kind === 'shotgun' ? 78 : 132, 0.11, 'sine', (kind === 'sniper' ? 0.2 : 0.12) * loud, 320);
  }

  /** Iconic crisp CS headshot metallic "dink!" */
  headshotDink() {
    this.playNote(1880, 0.09, 'triangle', 0.14, 4800);
    this.playNote(2740, 0.07, 'sine', 0.09, 5200);
  }

  explosion() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.85;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(340, now);
    f.frequency.exponentialRampToValueAtTime(55, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f).connect(g).connect(this.effects!);
    src.start(now);
    this.playNote(58, 0.55, 'sine', 0.26, 160);
  }

  flashbang() {
    this.playNote(3650, 0.7, 'sine', 0.09, 6000);
    this.playNote(240, 0.16, 'square', 0.08, 1200);
  }

  siren() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.linearRampToValueAtTime(980, now + 0.32);
    osc.frequency.linearRampToValueAtTime(640, now + 0.64);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.036, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.66);
    osc.connect(f).connect(g).connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.68);
  }

  heal() {
    this.playNote(523.3, 0.14, 'sine', 0.08, 2200);
    setTimeout(() => this.playNote(659.3, 0.16, 'sine', 0.08, 2400), 90);
    setTimeout(() => this.playNote(784, 0.22, 'sine', 0.08, 2800), 180);
  }

  missionPassed() {
    const notes = [523.3, 659.3, 784, 1046.5];
    notes.forEach((hz, idx) => setTimeout(() => this.playNote(hz, 0.38, 'triangle', 0.1, 3200), idx * 115));
  }

  missionFailed() {
    const notes = [330, 293.7, 246.9, 196];
    notes.forEach((hz, idx) => setTimeout(() => this.playNote(hz, 0.34, 'sawtooth', 0.06, 900), idx * 130));
  }
}

export const radioEngine = new RadioAndSfxEngine();
