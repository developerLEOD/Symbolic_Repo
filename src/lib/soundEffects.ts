// Industrial tactile synthesized audio engine using Web Audio API.
// Engineered specifically for the TACTILE BLUE CLACK profile (Mechanical Switch).

class TactileSoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private masterVolume: number = 1.0;
  private pitchMultiplier: number = 1.1;
  private lastHoverTime: number = 0;
  private impulseNoiseBuffer: AudioBuffer | null = null;

  private listeners: Set<(sound: string) => void> = new Set();

  constructor() {
    if (typeof window !== "undefined") {
      const savedMute = localStorage.getItem("symbolic_audio_muted");
      if (savedMute !== null) {
        this.isMuted = savedMute === "true";
      }
    }
  }

  public subscribe(fn: (sound: string) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(sound: string) {
    if (this.isMuted) return;
    this.listeners.forEach(fn => {
      try { fn(sound); } catch { /* noop */ }
    });
  }

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getImpulseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.impulseNoiseBuffer && this.impulseNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.impulseNoiseBuffer;
    }
    const bufferSize = Math.floor(ctx.sampleRate * 0.04);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.15));
    }
    this.impulseNoiseBuffer = buffer;
    return buffer;
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (typeof window !== "undefined") {
      localStorage.setItem("symbolic_audio_muted", String(this.isMuted));
    }
    return this.isMuted;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (typeof window !== "undefined") {
      localStorage.setItem("symbolic_audio_muted", String(this.isMuted));
    }
  }

  // --- TACTILE BLUE SWITCH HOVER (Tick) ---
  public playHover(volumeInput: number = 0.045) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastHoverTime < 32) return;
    this.lastHoverTime = now;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const jitter = 1 + (Math.random() * 0.04 - 0.02);
      const effectiveVol = volumeInput * this.masterVolume;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1400 * pitch, t);
      filter.Q.setValueAtTime(2.2, t);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(effectiveVol * 0.9, t);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(540 * pitch * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(240 * pitch, t + 0.014);

      oscGain.gain.setValueAtTime(0.85, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.014);

      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start(t);
      osc.stop(t + 0.016);
      this.notify("hover");
    } catch {
      // AudioContext fallback
    }
  }

  // --- TACTILE BLUE CLACK (Dual-Stage Click) ---
  public playClick(volumeInput: number = 0.18) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const jitter = 1 + (Math.random() * 0.04 - 0.02);
      const effectiveVol = volumeInput * this.masterVolume;

      // Filter
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1100 * pitch, t);
      filter.Q.setValueAtTime(1.5, t);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(effectiveVol * 1.15, t);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      // Stage 1: Leaf Clack Snap
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "square";
      osc1.frequency.setValueAtTime(880 * pitch * jitter, t);
      osc1.frequency.exponentialRampToValueAtTime(280 * pitch, t + 0.016);

      gain1.gain.setValueAtTime(0.55, t);
      gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.016);

      osc1.connect(gain1);
      gain1.connect(filter);
      osc1.start(t);
      osc1.stop(t + 0.018);

      // Stage 2: Bottom-Out Body
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(180 * pitch * jitter, t + 0.006);
      osc2.frequency.exponentialRampToValueAtTime(70 * pitch, t + 0.034);

      gain2.gain.setValueAtTime(0.85, t + 0.006);
      gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.034);

      osc2.connect(gain2);
      gain2.connect(filter);
      osc2.start(t + 0.006);
      osc2.stop(t + 0.036);
      this.notify("click");
    } catch {
      // AudioContext fallback
    }
  }

  public playToggle(volumeInput: number = 0.12) {
    this.playClick(volumeInput);
  }

  public playSuccess(volumeInput: number = 0.2) {
    this.playClick(volumeInput);
  }

  // --- ACQUIRE SPECIMEN CHIME (Mechanical Metallic Lock) ---
  public playAcquire(volumeInput: number = 0.28) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      // Stage 1: Initial crisp strike
      this.playClick(volumeInput * 0.9);

      // Stage 2: Resonant Harmonic Lock (Two chime harmonics)
      [587.33, 880.0, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq * pitch, t + 0.04 * i);
        
        gain.gain.setValueAtTime(effectiveVol * 0.35, t + 0.04 * i);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32 + 0.05 * i);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + 0.04 * i);
        osc.stop(t + 0.35 + 0.05 * i);
      });
      this.notify("acquire");
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: PORTAL WAVE REVEAL ---
  public playComingSoonReveal(volumeInput: number = 0.2) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      // 1. Sub-bass architectural swell (expanding orange-to-white portal)
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = "sine";
      subOsc.frequency.setValueAtTime(68, t);
      subOsc.frequency.exponentialRampToValueAtTime(142 * pitch, t + 0.42);
      subGain.gain.setValueAtTime(0.001, t);
      subGain.gain.linearRampToValueAtTime(effectiveVol * 0.9, t + 0.08);
      subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.56);
      subOsc.connect(subGain);
      subGain.connect(ctx.destination);
      subOsc.start(t);
      subOsc.stop(t + 0.58);

      // 2. Filtered air whoosh across bandpass
      const bufferSize = Math.floor(ctx.sampleRate * 0.45);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(280, t);
      filter.frequency.exponentialRampToValueAtTime(1850 * pitch, t + 0.36);
      filter.Q.setValueAtTime(1.8, t);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(effectiveVol * 0.38, t);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);

      noiseSrc.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noiseSrc.start(t);

      // 3. Initial mechanical shutter lock click
      this.playClick(volumeInput * 0.65);
      this.notify("comingSoonReveal");
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: KINETIC LETTER TYPE STRIKE ---
  public playKineticLetterTick(index: number = 0, total: number = 10, volumeInput: number = 0.06) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const progress = total > 1 ? Math.min(1, Math.max(0, index / (total - 1))) : 0;
      const pitch = this.pitchMultiplier * (0.92 + progress * 0.38);
      const effectiveVol = volumeInput * this.masterVolume;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1600 * pitch, t);
      filter.Q.setValueAtTime(2.6, t);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(effectiveVol, t);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(760 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(320 * pitch, t + 0.022);
      oscGain.gain.setValueAtTime(0.8, t);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);

      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start(t);
      osc.stop(t + 0.026);
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: HEADLINE RESOLVE HARMONIC ---
  public playComingSoonResolve(volumeInput: number = 0.18) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      // Crisp architectural fifth/octave chord shimmer
      [440.0, 659.25, 880.0].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq * pitch, t + i * 0.045);

        gain.gain.setValueAtTime(0.001, t + i * 0.045);
        gain.gain.linearRampToValueAtTime(effectiveVol * (0.34 - i * 0.06), t + i * 0.045 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.48 + i * 0.06);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + i * 0.045);
        osc.stop(t + 0.52 + i * 0.06);
      });
      this.notify("comingSoonResolve");
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: PORTAL COLLAPSE / DISMISS ---
  public playComingSoonExit(volumeInput: number = 0.15) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      // Tactile latch snap
      this.playClick(volumeInput * 0.75);

      // Smooth downward portal close tone
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(320 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(84, t + 0.28);

      gain.gain.setValueAtTime(effectiveVol * 0.55, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
      this.notify("comingSoonExit");
    } catch {
      // AudioContext fallback
    }
  }
}

export const soundManager = new TactileSoundManager();
