import type { BikeState } from '../utils/bikeSim';

interface RideSound { bike: BikeState; mounted: boolean; rain: boolean; braking: boolean }

const REF_RPM = 1500;
const CYCLES = 8;

/** All sound is synthesised, so there are no audio files to load. */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private engine!: AudioBufferSourceNode;
  private engineTone!: BiquadFilterNode;
  private engineGain!: GainNode;
  private skid!: GainNode;
  private wind!: GainNode;
  private windTone!: BiquadFilterNode;
  private rain!: GainNode;
  private lastGear = 0;
  public enabled = true;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

    // One exhaust pulse every two crank turns is what gives a big single its thump
    const cycle = Math.round((ctx.sampleRate * 120) / REF_RPM);
    const buf = ctx.createBuffer(1, cycle * CYCLES, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let c = 0; c < CYCLES; c++) {
      const power = 0.86 + Math.random() * 0.14;
      let low = 0;
      for (let i = 0; i < cycle; i++) {
        const t = i / ctx.sampleRate;
        low += ((Math.random() * 2 - 1) - low) * 0.12;
        const bang = Math.sin(2 * Math.PI * 62 * t) * Math.exp(-t * 34) + Math.sin(2 * Math.PI * 131 * t) * Math.exp(-t * 52) * 0.5;
        const crackle = low * Math.exp(-t * 60) * 1.6;
        const valves = low * 0.1 * (Math.abs((i / cycle) * 4 - 2) % 1 < 0.08 ? 1 : 0.25);
        d[c * cycle + i] = (bang + crackle) * power * Math.min(1, i / 40) + valves;
      }
    }
    this.engine = ctx.createBufferSource();
    this.engine.buffer = buf;
    this.engine.loop = true;
    this.engineTone = ctx.createBiquadFilter();
    this.engineTone.type = 'lowpass';
    this.engineTone.frequency.value = 500;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engine.connect(this.engineTone).connect(this.engineGain).connect(this.master);
    this.engine.start();

    const bed = (type: BiquadFilterType, freq: number, q: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      return { f, g };
    };
    this.skid = bed('bandpass', 1050, 5).g;
    const wind = bed('lowpass', 300, 0.4);
    this.wind = wind.g;
    this.windTone = wind.f;
    this.rain = bed('highpass', 2600, 0.3).g;
  }

  /** Called every frame with the live state of the bike */
  update({ bike, mounted, rain, braking }: RideSound) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const set = (p: AudioParam, v: number, tau = 0.06) => p.setTargetAtTime(v, now, tau);
    set(this.master.gain, this.enabled ? 1 : 0, 0.03);
    const running = bike.engineOn && bike.rpm > 200;
    set(this.engine.playbackRate, Math.max(0.3, bike.rpm / REF_RPM), 0.03);
    set(this.engineTone.frequency, 380 + bike.throttle * 1500 + bike.rpm * 0.22);
    // A parked bike keeps ticking over, but further from the ear
    set(this.engineGain.gain, running ? (0.13 + bike.throttle * 0.16) * (mounted ? 1 : 0.35) : 0);
    set(this.skid.gain, bike.skid > 0.25 && mounted ? bike.skid * (rain ? 0.05 : 0.16) : 0, 0.04);
    const v = Math.abs(bike.v);
    set(this.wind.gain, mounted ? Math.min(0.2, v * v * 0.00045) : 0, 0.2);
    set(this.windTone.frequency, 220 + v * 34, 0.2);
    set(this.rain.gain, rain ? 0.035 : 0, 0.5);
    if (bike.gear !== this.lastGear && mounted && running && !braking) this.click(190, 0.07);
    this.lastGear = bike.gear;
  }

  private burst(type: BiquadFilterType, freq: number, gain: number, secs: number, delay = 0) {
    if (!this.ctx || !this.enabled) return;
    const at = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.4), at + secs);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.012, secs * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, at + secs);
    s.connect(f).connect(g).connect(this.master);
    s.start(at, Math.random());
    s.stop(at + secs + 0.02);
  }

  click(freq = 1500, gain = 0.05) { this.burst('bandpass', freq, gain, 0.03); }

  /** 0..1 how hard the hit was */
  crash(force: number) {
    this.burst('lowpass', 240, 0.25 + force * 0.6, 0.35);
    this.burst('bandpass', 2100, 0.1 + force * 0.3, 0.22 + force * 0.4, 0.02);
    if (force > 0.5) this.burst('bandpass', 3400, 0.18, 0.9, 0.12);
  }

  thunder(delay: number) {
    this.burst('lowpass', 150, 0.5, 3.2, delay);
    this.burst('lowpass', 90, 0.45, 4.6, delay + 0.5);
  }

  /** Two-tone horn. Volume and pan place other road users around the listener. */
  horn(gain = 1, pan = 0, pitch = 1) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1100 * pitch;
    f.Q.value = 0.7;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.13 * gain, now + 0.015);
    g.gain.setValueAtTime(0.13 * gain, now + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    f.connect(g).connect(p).connect(this.master);
    for (const hz of [415, 523]) {
      const o = this.ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = hz * pitch;
      o.connect(f);
      o.start(now);
      o.stop(now + 0.4);
    }
  }

  chime(freq = 640) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, now);
    o.frequency.exponentialRampToValueAtTime(freq * 1.38, now + 0.16);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.35);
  }
}

export const soundEngine = new SoundEngine();
