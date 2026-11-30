/** Synthesized sounds (Web Audio): zero audio files downloaded. */
export class MinerAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private drill: GainNode | null = null;
  private drilling = false;
  private noise: AudioBuffer | null = null;
  muted = false;

  /** Call from a user gesture. */
  ensure(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext as typeof AudioContext | undefined;
    if (!Ctor) return;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.45;
    master.connect(ctx.destination);
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // Drill: band-passed noise + a buzzing square.
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.8;
    const buzz = ctx.createOscillator();
    buzz.type = 'square';
    buzz.frequency.value = 95;
    const buzzGain = ctx.createGain();
    buzzGain.gain.value = 0.08;
    const drill = ctx.createGain();
    drill.gain.value = 0;
    src.connect(band).connect(drill);
    buzz.connect(buzzGain).connect(drill);
    drill.connect(master);
    src.start();
    buzz.start();
    this.ctx = ctx;
    this.master = master;
    this.drill = drill;
    this.noise = buf;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.02);
  }

  setDrilling(on: boolean): void {
    if (on === this.drilling || !this.drill || !this.ctx) return;
    this.drilling = on;
    this.drill.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.03);
  }

  /** Pickaxe hit: short noise thunk + low knock, pitch varies by material value. */
  pick(bright: number): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1200 + bright * 2500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5, 0.15);
    this.tone(140 + bright * 300, 0.08, 'triangle', 0.25);
  }

  sell(): void {
    [660, 880, 1320].forEach((f, i) => {
      this.tone(f, 0.25, 'triangle', 0.2, i * 0.07);
    });
  }

  beam(up: boolean): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(up ? 200 : 1400, t);
    o.frequency.exponentialRampToValueAtTime(up ? 1400 : 200, t + 1.4);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 1.7);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
