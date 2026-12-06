import type { MaterialType, MedalTier } from '../shared/physics';

class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playChalkVoice(charIndex: number): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    // Subtle baroque harpsichord-chalk cadence
    const pitches = [220, 246.94, 261.63, 293.66, 261.63, 246.94];
    const base = pitches[charIndex % pitches.length] ?? 246.94;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.88, now + 0.028);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.034);
  }

  public playPlace(material: MaterialType): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const freqMap: Record<MaterialType, number> = {
      cedar: 290,
      brass: 460,
      iron: 210,
      rubber: 145,
      lead: 108,
    };

    osc.type = material === 'brass' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freqMap[material], now);
    osc.frequency.exponentialRampToValueAtTime(freqMap[material] * 0.52, now + 0.09);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playMagneticLock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [680, 1020].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.032;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, start + 0.045);
      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.06);
    });
  }

  public playNudge(isFineDial = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = isFineDial ? 740 : 520;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, now + 0.032);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playRemove(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.07);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.05);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playThud(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Crisp metallic landing clank: two inharmonic partials plus a short noise tick. */
  public playClank(material: MaterialType): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = material === 'brass' ? 880 : material === 'iron' ? 660 : material === 'lead' ? 520 : 740;
    [base, base * 2.76].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.9, now + 0.1);
      gain.gain.setValueAtTime(idx === 0 ? 0.045 : 0.02, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    });
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.03);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.05, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    src.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
  }
  public playBallastClink(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1280, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.055);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playCreak(intensity = 0.5): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.linearRampToValueAtTime(102, now + 0.14);
    const vol = Math.min(0.04, 0.018 + intensity * 0.02);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playTumble(material: MaterialType): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const baseFreq =
      material === 'brass' ? 420 : material === 'cedar' ? 240 : 140;

    [0, 0.09, 0.2].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + offset;
      const f = baseFreq * (1 - idx * 0.22);
      osc.type = material === 'brass' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(48, f * 0.45), start + 0.08);
      gain.gain.setValueAtTime(0.11 - idx * 0.025, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.1);
    });
  }

  private noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic LCG noise keeps every clatter identical for a given material.
    let seed = 0x2f6e2b1;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    return buffer;
  }

  private noiseHit(
    ctx: AudioContext,
    start: number,
    opts: { freq: number; q: number; vol: number; decay: number; type?: BiquadFilterType }
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, opts.decay + 0.02);
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'bandpass';
    filter.frequency.setValueAtTime(opts.freq, start);
    filter.Q.setValueAtTime(opts.q, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + opts.decay);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(start);
    src.stop(start + opts.decay + 0.02);
  }

  /** Crisp brass vernier detent: two stiff partials plus a tiny noise tick. */
  public playVernierClick(fine = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = fine ? 3100 : 2300;
    [1, 1.51].forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(base * ratio, now);
      gain.gain.setValueAtTime(idx === 0 ? 0.03 : 0.014, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.022);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.026);
    });
    this.noiseHit(ctx, now, { freq: 5200, q: 1.2, vol: 0.05, decay: 0.012, type: 'highpass' });
  }

  /** Sharp timber crack: broadband snap followed by a splintering tail. */
  public playTimberCrack(severe = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.noiseHit(ctx, now, { freq: 1800, q: 0.8, vol: severe ? 0.32 : 0.12, decay: 0.05 });
    this.noiseHit(ctx, now + 0.012, { freq: 900, q: 1.4, vol: severe ? 0.22 : 0.08, decay: 0.09 });
    if (!severe) return;
    this.noiseHit(ctx, now + 0.07, { freq: 2600, q: 2.2, vol: 0.12, decay: 0.04 });
    this.noiseHit(ctx, now + 0.13, { freq: 1400, q: 1.8, vol: 0.09, decay: 0.06 });
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.12);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /**
   * Heavy procedural clatter for a falling block: wood knocks (cedar, rubber thump) or
   * ringing metal (brass, iron, lead) with a bouncing hit cadence.
   */
  public playClatter(material: MaterialType): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const metal = material === 'brass' || material === 'iron' || material === 'lead';
    const weight = material === 'lead' ? 1 : material === 'iron' ? 0.85 : material === 'brass' ? 0.7 : 0.5;
    const hits = [0, 0.11, 0.22, 0.31, 0.38];

    hits.forEach((offset, idx) => {
      const start = now + offset;
      const fall = 1 - idx * 0.17;
      if (metal) {
        const ring = material === 'brass' ? 1180 : material === 'iron' ? 760 : 520;
        [1, 2.76, 5.4].forEach((ratio, p) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(ring * ratio * (1 - idx * 0.03), start);
          gain.gain.setValueAtTime((0.1 / (p + 1)) * fall * (0.6 + weight * 0.5), start);
          gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.16 + p * 0.05);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.3);
        });
        this.noiseHit(ctx, start, { freq: 2400, q: 0.9, vol: 0.16 * fall * weight, decay: 0.04 });
      } else {
        this.noiseHit(ctx, start, {
          freq: material === 'rubber' ? 240 : 760 - idx * 90,
          q: 1.6,
          vol: 0.26 * fall * (0.6 + weight * 0.5),
          decay: 0.07,
        });
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(190 * fall + 60, start);
        osc.frequency.exponentialRampToValueAtTime(70, start + 0.07);
        gain.gain.setValueAtTime(0.1 * fall, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.09);
      }
    });
  }

  public playHoldPulse(stepIndex: number, isGold = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const scale = isGold
      ? [523.25, 659.25, 783.99, 987.77, 1046.5]
      : [392.0, 440.0, 523.25, 587.33, 659.25];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, stepIndex))] ?? 523.25;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isGold ? 0.065 : 0.05, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playEquilibriumWin(tier: MedalTier = 'bronze'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes =
      tier === 'gold'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + i * 0.05;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(tier === 'gold' ? 0.12 : 0.1, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.72);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.76);
    });
  }
}

export const soundEngine = new SoundEngine();