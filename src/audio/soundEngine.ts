import { sharedAudio } from './sleep';
import type { BikeState } from '../utils/bikeSim';
import { ENGINE_KINDS, EngineKind, engineRate, engineWave, REF_RPM } from './engineWaves';

interface RideSound { bike: BikeState; mounted: boolean; rain: boolean; braking: boolean; /** What is being ridden or driven */ kind?: EngineKind }
interface Motor { src: AudioBufferSourceNode; tone: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode }
/** The nearest road user of one kind */
export interface NearVehicle { dist: number; speed: number; pan: number; /** Metres a second towards the listener */ closing: number }

/** All sound is synthesised, so there are no audio files to load. */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private waves = new Map<EngineKind, AudioBuffer>();
  /** One running engine for the player and one for each kind of vehicle in the street, made when first needed */
  private motors = new Map<string, Motor>();
  private trafficAt = 0;
  private crowd: GainNode | null = null;
  private crowdAt = 0;
  private skid!: GainNode;
  private wind!: GainNode;
  private windTone!: BiquadFilterNode;
  private rain!: GainNode;
  private lastGear = 0;
  public enabled = true;
  /** From the settings, 0 to 1 */
  public volume = 1;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const ctx = (this.ctx = sharedAudio());
    if (!ctx) return;
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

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

  private motor(id: string, kind: EngineKind): Motor {
    const ctx = this.ctx!;
    let m = this.motors.get(id);
    if (m) return m;
    let wave = this.waves.get(kind);
    if (!wave) {
      const d = engineWave(kind, ctx.sampleRate);
      wave = ctx.createBuffer(1, d.length, ctx.sampleRate);
      wave.getChannelData(0).set(d);
      this.waves.set(kind, wave);
    }
    m = { src: ctx.createBufferSource(), tone: ctx.createBiquadFilter(), gain: ctx.createGain(), pan: ctx.createStereoPanner() };
    m.src.buffer = wave;
    m.src.loop = true;
    m.tone.type = 'lowpass';
    m.tone.frequency.value = 500;
    m.gain.gain.value = 0;
    m.src.connect(m.tone).connect(m.gain).connect(m.pan).connect(this.master);
    m.src.start();
    this.motors.set(id, m);
    return m;
  }

  /** The street around the player, every frame: one engine per kind of vehicle follows the nearest of that kind */
  traffic(near: Partial<Record<EngineKind, NearVehicle>>) {
    if (!this.ctx || !this.enabled) return;
    const now = (this.trafficAt = this.ctx.currentTime);
    for (const kind of ENGINE_KINDS) {
      const v = near[kind];
      const k = v ? Math.max(0, 1 - v.dist / 45) : 0;
      if (!k && !this.motors.has(`t-${kind}`)) continue;
      const m = this.motor(`t-${kind}`, kind);
      m.gain.gain.setTargetAtTime(k * k * (kind === 'tempo' ? 0.07 + Math.abs(v?.speed ?? 0) * 0.006 : 0.2), now, 0.09);
      if (!v) continue;
      // Higher while it comes closer, lower once it has passed
      m.src.playbackRate.setTargetAtTime(engineRate(kind, v.speed) * (1 + Math.max(-25, Math.min(25, v.closing)) / 340), now, 0.07);
      m.tone.frequency.setTargetAtTime(350 + k * 2100, now, 0.1);
      m.pan.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, v.pan)), now, 0.06);
    }
  }

  /** People talking all around, from 0 (an empty street) to 1 (a festival) */
  murmur(level: number, wave: (rate: number) => Float32Array) {
    if (!this.ctx || !this.enabled) return;
    if (!this.crowd) {
      if (level < 0.03) return;
      const ctx = this.ctx, rate = 16000, d = wave(rate);
      const buf = ctx.createBuffer(1, d.length, rate);
      buf.getChannelData(0).set(d);
      this.crowd = ctx.createGain();
      this.crowd.gain.value = 0;
      this.crowd.connect(this.master);
      // The same recording twice, out of step and at slightly different pitch, one on each side
      [[-0.55, 0.96, 0], [0.55, 1.05, 2.3]].forEach(([side, speed, from]) => {
        const s = ctx.createBufferSource(), p = ctx.createStereoPanner();
        s.buffer = buf; s.loop = true; s.playbackRate.value = speed; p.pan.value = side;
        s.connect(p).connect(this.crowd!);
        s.start(0, from);
      });
    }
    this.crowdAt = this.ctx.currentTime;
    this.crowd.gain.setTargetAtTime(Math.min(1, level) * 0.16, this.crowdAt, 0.6);
  }

  /** Where a short sound can be played into, at a given loudness and side. Null while sound is off. */
  place(gain: number, pan: number, secs: number) {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return null;
    const out = this.ctx.createGain(), p = this.ctx.createStereoPanner();
    out.gain.value = gain;
    p.pan.value = Math.max(-0.95, Math.min(0.95, pan));
    out.connect(p).connect(this.master);
    setTimeout(() => p.disconnect(), secs * 1000);
    return { ctx: this.ctx, out, noise: this.noise };
  }

  /** Called every frame with the live state of the bike */
  update({ bike, mounted, rain, braking, kind = 'bullet' }: RideSound) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const set = (p: AudioParam, v: number, tau = 0.06) => p.setTargetAtTime(v, now, tau);
    set(this.master.gain, this.enabled ? this.volume : 0, 0.03);
    const running = bike.engineOn && bike.rpm > 200;
    for (const k of ENGINE_KINDS) {
      const own = k === kind;
      if (!own && !this.motors.has(k)) continue;
      const m = this.motor(k, k);
      // A parked bike keeps ticking over, but further from the ear
      const loud = !running || !own ? 0 : k === 'tempo' ? 0.03 + Math.min(0.1, Math.abs(bike.v) * 0.012) + bike.throttle * 0.03 : (0.13 + bike.throttle * 0.16) * (mounted ? 1 : 0.35);
      set(m.gain.gain, loud);
      if (!own) continue;
      set(m.src.playbackRate, k === 'tempo' ? engineRate(k, bike.v) : Math.max(0.3, bike.rpm / REF_RPM), 0.03);
      set(m.tone.frequency, 380 + bike.throttle * 1500 + bike.rpm * 0.22);
    }
    // Streets and crowds fall silent when their part of the world is no longer there
    if (now - this.trafficAt > 0.5) for (const k of ENGINE_KINDS) { const m = this.motors.get(`t-${k}`); if (m) set(m.gain.gain, 0, 0.2); }
    if (this.crowd && now - this.crowdAt > 1.5) set(this.crowd.gain, 0, 0.4);
    set(this.skid.gain, bike.skid > 0.25 && mounted ? bike.skid * (rain ? 0.05 : 0.16) : 0, 0.04);
    const v = Math.abs(bike.v);
    set(this.wind.gain, mounted ? Math.min(0.2, v * v * 0.00045) : 0, 0.2);
    set(this.windTone.frequency, 220 + v * 34, 0.2);
    set(this.rain.gain, rain ? 0.035 : 0, 0.5);
    if (bike.gear !== this.lastGear && mounted && running && !braking && kind !== 'tempo') this.click(190, 0.07);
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

  /** Soft muffled bump when brushing or pushing against a pedestrian in a crowd. */
  bump(intensity = 0.7) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(118 + Math.random() * 24, now);
    o.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    const vol = Math.min(0.28, 0.08 + intensity * 0.16);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    o.connect(g).connect(this.master);
    o.start(now);
    o.stop(now + 0.14);
    this.burst('lowpass', 280, vol * 0.45, 0.09);
  }

  /** Newari Jatra festival rhythm: low dhime bass drum + crisp bhusya/jhyali cymbals. */
  jatraDrum(step: number, gain = 0.55) {
    if (!this.ctx || !this.enabled || gain <= 0.02) return;
    const now = this.ctx.currentTime;
    const beat = step % 8;
    // Dhime resonant low membrane hits on 0, 2, 3, 5, 6
    if (beat === 0 || beat === 2 || beat === 3 || beat === 5 || beat === 6) {
      const accent = beat === 0 || beat === 3 ? 1 : 0.68;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      const baseHz = beat === 0 ? 74 : beat === 3 ? 86 : 98;
      o.frequency.setValueAtTime(baseHz * 1.45, now);
      o.frequency.exponentialRampToValueAtTime(baseHz, now + 0.09);
      const vol = 0.18 * gain * accent;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(vol, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      o.connect(g).connect(this.master);
      o.start(now);
      o.stop(now + 0.25);
      this.burst('bandpass', 420, vol * 0.35, 0.05);
    }
    // Crisp metallic bhusya cymbals on off-beats 1, 4, 7
    if (beat === 1 || beat === 4 || beat === 7) {
      this.burst('highpass', 4800, 0.065 * gain * (beat === 4 ? 1.2 : 0.85), beat === 4 ? 0.18 : 0.1);
    }
  }

  /** Heavy realistic thud + low body impact when a vehicle knocks down a pedestrian. */
  bodyHit(force = 0.8) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.45, 0.22 + force * 0.16);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(118, now);
    o.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    o.connect(g).connect(this.master);
    o.start(now);
    o.stop(now + 0.24);
    this.burst('lowpass', 360, vol * 0.55, 0.15);
    this.burst('bandpass', 920, vol * 0.18, 0.09);
  }

  /** Raspy descending crow caws when a street impact panics crows overhead. */
  crowCaw(count = 2) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < count; i++) {
      const t0 = now + i * 0.34 + Math.random() * 0.08;
      const o = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      const base = 760 + Math.random() * 140;
      o.frequency.setValueAtTime(base, t0);
      o.frequency.exponentialRampToValueAtTime(base * 0.62, t0 + 0.26);
      f.type = 'bandpass';
      f.frequency.setValueAtTime(1150, t0);
      f.Q.value = 3.2;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.075, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
      o.connect(f).connect(g).connect(this.master);
      o.start(t0);
      o.stop(t0 + 0.3);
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
if (import.meta.env.VITE_TEST && typeof window !== 'undefined') Object.assign(window, { __sound: soundEngine });
