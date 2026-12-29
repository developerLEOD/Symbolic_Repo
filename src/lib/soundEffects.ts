// Industrial tactile synthesized audio engine using Web Audio API.
// Engineered specifically for SYMBOLIC: Tactile Blue Clack + Kinetic Text & Architectural Motion Synth.

class TactileSoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private masterVolume: number = 1.0;
  private pitchMultiplier: number = 1.1;
  private lastHoverTime: number = 0;
  private lastWordTickTime: number = 0;
  private lastTypeTickTime: number = 0;
  private lastScrambleTickTime: number = 0;
  private lastCharRiseTime: number = 0;
  private lastCardSlideTime: number = 0;
  private lastObsRevealTime: number = 0;
  private lastFocusSnapTime: number = 0;
  private impulseNoiseBuffer: AudioBuffer | null = null;
  private gestureUnlockBound: boolean = false;

  private listeners: Set<(sound: string) => void> = new Set();

  constructor() {
    if (typeof window !== "undefined") {
      const savedMute = localStorage.getItem("symbolic_audio_muted");
      if (savedMute !== null) {
        this.isMuted = savedMute === "true";
      }
      this.bindGestureUnlock();
    }
  }

  private bindGestureUnlock() {
    if (this.gestureUnlockBound || typeof window === "undefined") return;
    this.gestureUnlockBound = true;

    const unlock = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!this.ctx) {
          this.ctx = new AudioCtx();
        }
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        if (this.ctx.state === "running") {
          remove();
        }
      } catch {
        // Ignore until next user gesture
      }
    };

    const remove = () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("mousedown", unlock, true);
      window.removeEventListener("touchstart", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };

    window.addEventListener("pointerdown", unlock, { passive: true, capture: true });
    window.addEventListener("mousedown", unlock, { passive: true, capture: true });
    window.addEventListener("touchstart", unlock, { passive: true, capture: true });
    window.addEventListener("keydown", unlock, { passive: true, capture: true });
  }

  public subscribe(fn: (sound: string) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(sound: string) {
    if (this.isMuted) return;
    this.listeners.forEach((fn) => {
      try {
        fn(sound);
      } catch {
        /* noop */
      }
    });
  }

  /**
   * Used for active user gestures (clicks, toggles, explicit interactions) —
   * initializes and resumes AudioContext if needed.
   */
  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Used for scroll-driven, hover, and motion-choreographed sounds —
   * avoids queuing sounds on a suspended AudioContext before first user gesture.
   */
  private getRunningContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const ua = (navigator as unknown as { userActivation?: { hasBeenActive: boolean } }).userActivation;
      if (ua?.hasBeenActive) {
        return this.getContext();
      }
      return null;
    }
    if (this.ctx.state === "running") {
      return this.ctx;
    }
    const ua = (navigator as unknown as { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (ua?.hasBeenActive && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return null;
  }

  private getImpulseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.impulseNoiseBuffer && this.impulseNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.impulseNoiseBuffer;
    }
    const bufferSize = Math.floor(ctx.sampleRate * 0.045);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.16));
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
    if (!this.isMuted) {
      this.playThemeSwitch(false, 0.1);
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
    if (now - this.lastHoverTime < 34) return;
    this.lastHoverTime = now;

    try {
      const ctx = this.getRunningContext();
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

      // Stage 2: Resonant Harmonic Lock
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

  // =========================================================================
  // TEXT ANIMATION AUDIO SUITE
  // =========================================================================

  /**
   * Snappy tactile ink-stamp / mechanical keycap tick for scroll word-by-word
   * bolding (About.tsx & ScrollBoldText.tsx). Accent (#ff4500) words add a warm
   * golden harmonic ping.
   */
  public playWordBoldTick(
    wordIndex: number = 0,
    totalWords: number = 12,
    options?: { isAccent?: boolean; pitchOffset?: number; volume?: number }
  ) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastWordTickTime < 28) return;
    this.lastWordTickTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const progress = totalWords > 1 ? Math.min(1, Math.max(0, wordIndex / (totalWords - 1))) : 0;
      const pentatonicSteps = [1, 1.059, 1.122, 1.189, 1.26, 1.335];
      const stepFactor = pentatonicSteps[wordIndex % pentatonicSteps.length];
      const pitch =
        this.pitchMultiplier *
        (0.92 + progress * 0.24) *
        (options?.pitchOffset ?? 1) *
        (0.97 + stepFactor * 0.03);
      const effectiveVol = (options?.volume ?? (options?.isAccent ? 0.058 : 0.038)) * this.masterVolume;

      // Crisp woody/switch body
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime((options?.isAccent ? 1850 : 1450) * pitch, t);
      filter.Q.setValueAtTime(2.4, t);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(effectiveVol, t);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime((options?.isAccent ? 760 : 620) * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(250 * pitch, t + 0.018);
      oscGain.gain.setValueAtTime(0.82, t);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start(t);
      osc.stop(t + 0.022);

      // Subtle paper/key transient grain
      const noise = ctx.createBufferSource();
      noise.buffer = this.getImpulseBuffer(ctx);
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(effectiveVol * 0.42, t);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
      noise.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.016);

      // Warm harmonic overtone ring for accent (#ff4500) highlighted words
      if (options?.isAccent) {
        const chime = ctx.createOscillator();
        const chimeGain = ctx.createGain();
        chime.type = "sine";
        chime.frequency.setValueAtTime(880 * pitch, t);
        chimeGain.gain.setValueAtTime(0.0001, t);
        chimeGain.gain.linearRampToValueAtTime(effectiveVol * 0.52, t + 0.008);
        chimeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        chime.connect(chimeGain);
        chimeGain.connect(ctx.destination);
        chime.start(t);
        chime.stop(t + 0.15);
      }
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Gentle harmonic resolution when a full text body finishes bolding or decoding.
   */
  public playTextSettle(volumeInput: number = 0.06) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      [523.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq * pitch, t + i * 0.035);
        gain.gain.setValueAtTime(0.0001, t + i * 0.035);
        gain.gain.linearRampToValueAtTime(effectiveVol * (i === 0 ? 0.45 : 0.32), t + i * 0.035 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22 + i * 0.04);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + i * 0.035);
        osc.stop(t + 0.24 + i * 0.04);
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Typewriter mechanical strike tick for HeroAnimatedText "typewriter" mode.
   */
  public playTextTypeTick(charIndex: number = 0, totalChars: number = 20, volumeInput: number = 0.045) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastTypeTickTime < 30) return;
    this.lastTypeTickTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const progress = totalChars > 1 ? Math.min(1, Math.max(0, charIndex / (totalChars - 1))) : 0;
      const jitter = 1 + (Math.random() * 0.06 - 0.03);
      const pitch = this.pitchMultiplier * (0.95 + progress * 0.18) * jitter;
      const effectiveVol = volumeInput * this.masterVolume;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(2100 * pitch, t);
      filter.Q.setValueAtTime(2.0, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(effectiveVol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);

      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(980 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(340 * pitch, t + 0.016);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.022);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Precision digital cipher grain for HeroAnimatedText "scramble" & "scramble-reverse".
   */
  public playScrambleTick(settledCount: number = 0, totalChars: number = 12, volumeInput: number = 0.032) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastScrambleTickTime < 44) return;
    this.lastScrambleTickTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const progress = totalChars > 1 ? Math.min(1, Math.max(0, settledCount / totalChars)) : 0;
      const pitch = this.pitchMultiplier * (0.85 + progress * 0.45);
      const effectiveVol = volumeInput * this.masterVolume;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(2400 * pitch, t);
      filter.Q.setValueAtTime(3.2, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(effectiveVol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);

      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime((1150 + Math.random() * 280) * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(520 * pitch, t + 0.016);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.02);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Rising silk pluck for HeroAnimatedText "char-rise" letter cascade.
   */
  public playCharRiseTick(index: number = 0, total: number = 12, volumeInput: number = 0.032) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastCharRiseTime < 42) return;
    this.lastCharRiseTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const progress = total > 1 ? Math.min(1, Math.max(0, index / (total - 1))) : 0;
      const pitch = this.pitchMultiplier * (0.9 + progress * 0.4);
      const effectiveVol = volumeInput * this.masterVolume;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(480 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(720 * pitch, t + 0.035);

      gain.gain.setValueAtTime(effectiveVol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Subtle air tracking sweep for "tracking-collapse" / "tracking-expand".
   */
  public playTrackingSweep(mode: "collapse" | "expand", volumeInput: number = 0.055) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(mode === "collapse" ? 320 : 190, t);
      osc.frequency.exponentialRampToValueAtTime(mode === "collapse" ? 160 : 340, t + 0.22);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(mode === "collapse" ? 950 : 420, t);
      filter.frequency.exponentialRampToValueAtTime(mode === "collapse" ? 320 : 1100, t + 0.22);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(effectiveVol, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    } catch {
      // AudioContext fallback
    }
  }

  // =========================================================================
  // ARCHITECTURAL MOTION, CARDS, DRAWERS & TRANSITIONS ("AND ELSE")
  // =========================================================================

  /**
   * Weighted cotton/cardboard slide & settle for editorial cards
   * (Manifesto, ManifestoBridge, Philosophy, About callouts & slides).
   */
  public playCardSlide(
    direction: "left" | "right" | "up" | "down" = "left",
    volumeInput: number = 0.075
  ) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastCardSlideTime < 110) return;
    this.lastCardSlideTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      // Soft filtered noise card brush
      const bufferSize = Math.floor(ctx.sampleRate * 0.14);
      const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      const startFreq = direction === "right" ? 360 : direction === "up" ? 280 : 420;
      const endFreq = direction === "right" ? 680 : direction === "up" ? 760 : 540;
      filter.frequency.setValueAtTime(startFreq, t);
      filter.frequency.exponentialRampToValueAtTime(endFreq, t + 0.12);
      filter.Q.setValueAtTime(1.4, t);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(effectiveVol * 0.65, t);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(t);

      // Gentle soft low thock as card settles into frame
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(68, t + 0.13);
      oscGain.gain.setValueAtTime(0.0001, t + 0.05);
      oscGain.gain.linearRampToValueAtTime(effectiveVol * 0.72, t + 0.065);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(t + 0.05);
      osc.stop(t + 0.16);
      this.notify("cardSlide");
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Weighted smooth quint-elastic downward glide for the Logo transition (About.tsx).
   */
  public playElasticGlide(volumeInput: number = 0.085) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(108, t);
      osc.frequency.exponentialRampToValueAtTime(215, t + 0.22);
      osc.frequency.exponentialRampToValueAtTime(155, t + 0.44);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(effectiveVol * 0.85, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Magnetic dock settle when the downward Logo locks cleanly into Section 2.
   */
  public playLogoLock(volumeInput: number = 0.09) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = "triangle";
      sub.frequency.setValueAtTime(170 * pitch, t);
      sub.frequency.exponentialRampToValueAtTime(72, t + 0.14);
      subGain.gain.setValueAtTime(effectiveVol * 0.9, t);
      subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(t);
      sub.stop(t + 0.17);

      const ring = ctx.createOscillator();
      const ringGain = ctx.createGain();
      ring.type = "sine";
      ring.frequency.setValueAtTime(659.25 * pitch, t + 0.02);
      ringGain.gain.setValueAtTime(0.0001, t + 0.02);
      ringGain.gain.linearRampToValueAtTime(effectiveVol * 0.35, t + 0.03);
      ringGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      ring.connect(ringGain);
      ringGain.connect(ctx.destination);
      ring.start(t + 0.02);
      ring.stop(t + 0.27);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Ascending pentatonic exhibition pulse when Observations 01..06 reveal on scroll.
   */
  public playObservationReveal(index: number = 0, volumeInput: number = 0.075) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastObsRevealTime < 90) return;
    this.lastObsRevealTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;
      const scale = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
      const baseFreq = scale[Math.max(0, index) % scale.length];

      // Warm low body
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = "triangle";
      thud.frequency.setValueAtTime(140, t);
      thud.frequency.exponentialRampToValueAtTime(68, t + 0.1);
      thudGain.gain.setValueAtTime(effectiveVol * 0.55, t);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      thud.connect(thudGain);
      thudGain.connect(ctx.destination);
      thud.start(t);
      thud.stop(t + 0.13);

      // Crystalline index chime
      const chime = ctx.createOscillator();
      const chimeGain = ctx.createGain();
      chime.type = "sine";
      chime.frequency.setValueAtTime(baseFreq * pitch, t);
      chimeGain.gain.setValueAtTime(0.0001, t);
      chimeGain.gain.linearRampToValueAtTime(effectiveVol * 0.58, t + 0.012);
      chimeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      chime.connect(chimeGain);
      chimeGain.connect(ctx.destination);
      chime.start(t);
      chime.stop(t + 0.3);
      this.notify("observationReveal");
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Cascading architectural mosaic sweep for TileOverlay route transitions.
   */
  public playTileSweep(phase: "in" | "out", volumeInput: number = 0.09) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      const notes = phase === "in" ? [330, 440, 554.37, 659.25] : [659.25, 493.88, 392.0];
      const spacing = phase === "in" ? 0.036 : 0.03;

      notes.forEach((freq, i) => {
        const start = t + i * spacing;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(freq * 2.2 * pitch, start);
        filter.Q.setValueAtTime(1.8, start);

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq * pitch, start);
        osc.frequency.exponentialRampToValueAtTime(freq * pitch * (phase === "in" ? 1.05 : 0.85), start + 0.055);

        gain.gain.setValueAtTime(effectiveVol * 0.42, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.095);
      });
      this.notify(phase === "in" ? "tileIn" : "tileOut");
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Architectural sliding latch open for Cart, WishlistDrawer, Header tooltip, Modals.
   */
  public playDrawerOpen(volumeInput: number = 0.085) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(210 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(440 * pitch, t + 0.09);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(effectiveVol * 0.72, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Architectural sliding latch close for drawers, overlays, modals.
   */
  public playDrawerClose(volumeInput: number = 0.075) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(380 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(160 * pitch, t + 0.09);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(effectiveVol * 0.7, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Distinct dual-tone chime when toggling Dark vs Light mode.
   */
  public playThemeSwitch(toDark: boolean, volumeInput: number = 0.1) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;
      const freqs = toDark ? [587.33, 392.0] : [440.0, 659.25];

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, t + idx * 0.045);

        gain.gain.setValueAtTime(0.0001, t + idx * 0.045);
        gain.gain.linearRampToValueAtTime(effectiveVol * 0.55, t + idx * 0.045 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.045 + 0.18);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + idx * 0.045);
        osc.stop(t + idx * 0.045 + 0.2);
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Subtle storefront toast notification cue.
   */
  public playToast(tone: "neutral" | "accent" = "neutral", volumeInput: number = 0.09) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;
      const notes = tone === "accent" ? [659.25, 987.77] : [523.25, 659.25];

      notes.forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f * pitch, t + i * 0.04);

        gain.gain.setValueAtTime(0.0001, t + i * 0.04);
        gain.gain.linearRampToValueAtTime(effectiveVol * 0.45, t + i * 0.04 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.04 + 0.16);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + i * 0.04);
        osc.stop(t + i * 0.04 + 0.18);
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Subtle magnetic detent tick when exhibition artifacts snap into center focus.
   */
  public playFocusSnap(index: number = 0, total: number = 6, volumeInput: number = 0.042) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastFocusSnapTime < 75) return;
    this.lastFocusSnapTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const progress = total > 1 ? Math.min(1, Math.max(0, index / (total - 1))) : 0.5;
      const pitch = this.pitchMultiplier * (0.94 + progress * 0.22);
      const effectiveVol = volumeInput * this.masterVolume;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(420 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(190 * pitch, t + 0.025);

      gain.gain.setValueAtTime(effectiveVol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.032);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Clean downward latch release when removing items from Cart / Wishlist.
   */
  public playRemove(volumeInput: number = 0.095) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(145, t + 0.09);

      gain.gain.setValueAtTime(effectiveVol * 0.75, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Expanding dot portal bloom sound for LoadingScreen exit.
   */
  public playPortalExpand(volumeInput: number = 0.1) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const pitch = this.pitchMultiplier;
      const effectiveVol = volumeInput * this.masterVolume;

      const sub = ctx.createOscillator();
      const gain = ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(95, t);
      sub.frequency.exponentialRampToValueAtTime(220 * pitch, t + 0.34);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(effectiveVol * 0.68, t + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);

      sub.connect(gain);
      gain.connect(ctx.destination);
      sub.start(t);
      sub.stop(t + 0.45);
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: PORTAL WAVE REVEAL ---
  public playComingSoonReveal(volumeInput: number = 0.2) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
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
      const ctx = this.getRunningContext();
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
      const ctx = this.getRunningContext();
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
