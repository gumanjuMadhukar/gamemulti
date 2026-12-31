class SoundEngine {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private sub: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  public enabled = true;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.osc = this.ctx.createOscillator();
    this.osc.type = 'sawtooth';
    this.sub = this.ctx.createOscillator();
    this.sub.type = 'triangle';
    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 140;
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0;

    this.osc.connect(this.filter);
    this.sub.connect(this.filter);
    this.filter.connect(this.gain);
    this.gain.connect(this.ctx.destination);
    this.osc.start();
    this.sub.start();
  }

  updateEngine(rpm: number, active: boolean, throttle: boolean) {
    if (!this.ctx || !this.gain || !this.osc || !this.sub || !this.filter) return;
    const now = this.ctx.currentTime;
    if (!this.enabled || !active) {
      this.gain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const base = 26 + (rpm / 6500) * 90;
    this.osc.frequency.setTargetAtTime(base, now, 0.05);
    this.sub.frequency.setTargetAtTime(base * 0.5, now, 0.05);
    this.filter.frequency.setTargetAtTime(110 + (throttle ? 180 : 60) + (rpm / 6500) * 240, now, 0.06);
    this.gain.gain.setTargetAtTime(0.03 + (throttle ? 0.035 : 0.01), now, 0.06);
  }

  horn() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    [440, 554].forEach((f) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(0.055, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      o.connect(g);
      g.connect(this.ctx!.destination);
      o.start(now);
      o.stop(now + 0.26);
    });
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
    g.connect(this.ctx.destination);
    o.start(now);
    o.stop(now + 0.35);
  }
}

export const soundEngine = new SoundEngine();
