// Architectural tactile acoustic synthesizer using Web Audio API.
// Engineered for SYMBOLIC: organic micro-noise transients, damped physical thuds,
// heavy archival paper friction, and restrained hardware detents. Zero arcade synths.

class TactileSoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private masterVolume: number = 1.0;
  private lastHoverTime: number = 0;
  private lastWordTickTime: number = 0;
  private lastTypeTickTime: number = 0;
  private lastScrambleTickTime: number = 0;
  private lastCharRiseTime: number = 0;
  private lastCardSlideTime: number = 0;
  private lastObsRevealTime: number = 0;
  private lastFocusSnapTime: number = 0;
  private lastHapticTriggerTime: number = 0;
  private lastCartAddTime: number = 0;

  private pinkNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseRate: number = 0;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private whiteNoiseRate: number = 0;

  private gestureUnlockBound: boolean = false;
  private buttonHapticsBound: boolean = false;

  private listeners: Set<(sound: string) => void> = new Set();

  constructor() {
    if (typeof window !== "undefined") {
      const savedMute = localStorage.getItem("symbolic_audio_muted");
      if (savedMute !== null) {
        this.isMuted = savedMute === "true";
      }
      this.bindGestureUnlock();
      this.bindGlobalButtonHaptics();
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

  private bindGlobalButtonHaptics() {
    if (this.buttonHapticsBound || typeof document === "undefined") return;
    this.buttonHapticsBound = true;

    const handleGlobalClick = (event: MouseEvent) => {
      if (this.isMuted) return;
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const btn = target.closest(
        'button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"], summary, [data-haptic="true"]'
      ) as HTMLElement | null;
      if (!btn) return;

      if (target.closest('[data-sound="none"]')) return;
      if ((btn as HTMLButtonElement).disabled || btn.getAttribute("aria-disabled") === "true") {
        return;
      }

      const now = Date.now();
      if (now - this.lastHapticTriggerTime < 90) return;

      const label = (
        btn.getAttribute("aria-label") ||
        btn.textContent ||
        ""
      )
        .toLowerCase()
        .trim();
      const explicitMode = btn.dataset.haptic;
      const isSubmit =
        (btn.tagName === "BUTTON" || btn.tagName === "INPUT") &&
        (btn as HTMLButtonElement).type === "submit";

      let variant: "primary" | "subtle" | "stepper" = "subtle";
      if (explicitMode === "primary" || isSubmit) {
        variant = "primary";
      } else if (
        explicitMode === "stepper" ||
        label === "+" ||
        label === "-" ||
        label === "−" ||
        label.includes("increase") ||
        label.includes("decrease") ||
        label.includes("previous") ||
        label.includes("next")
      ) {
        variant = "stepper";
      }

      this.playHapticTap(variant);
    };

    document.addEventListener("click", handleGlobalClick);
  }

  private triggerDeviceHaptic(pattern: number | number[]) {
    if (this.isMuted || typeof navigator === "undefined") return;
    try {
      const nav = navigator as unknown as {
        vibrate?: (p: number | number[]) => boolean;
        userActivation?: { hasBeenActive?: boolean; isActive?: boolean };
      };
      if (typeof nav.vibrate === "function" && nav.userActivation?.isActive) {
        nav.vibrate(pattern);
      }
    } catch {
      // Ignore if vibration is unsupported
    }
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

  /**
   * 0.5s looping pink noise buffer (Voss-McCartney approximation) for warm,
   * natural physical textures: heavy paper, cotton, air brushes, damped clicks.
   */
  private getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.pinkNoiseBuffer && this.pinkNoiseRate === ctx.sampleRate) {
      return this.pinkNoiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    this.pinkNoiseBuffer = buffer;
    this.pinkNoiseRate = ctx.sampleRate;
    return buffer;
  }

  private getWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.whiteNoiseBuffer && this.whiteNoiseRate === ctx.sampleRate) {
      return this.whiteNoiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = buffer;
    this.whiteNoiseRate = ctx.sampleRate;
    return buffer;
  }

  /**
   * Short filtered physical contact noise transient (2ms–18ms).
   * Produces crisp hardware switch, shutter, or paper contact with zero tonal beep.
   */
  private playNoiseBurst(
    ctx: AudioContext,
    t: number,
    options: {
      filterType?: BiquadFilterType;
      freqStart: number;
      freqEnd?: number;
      q?: number;
      durSec: number;
      attackSec?: number;
      gainVal: number;
      pink?: boolean;
    }
  ) {
    const buf = options.pink === false ? this.getWhiteNoiseBuffer(ctx) : this.getPinkNoiseBuffer(ctx);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType ?? "bandpass";
    filter.Q.setValueAtTime(options.q ?? 0.9, t);
    filter.frequency.setValueAtTime(options.freqStart, t);
    if (options.freqEnd && options.freqEnd !== options.freqStart) {
      filter.frequency.linearRampToValueAtTime(options.freqEnd, t + options.durSec);
    }

    const gain = ctx.createGain();
    const atk = Math.min(options.attackSec ?? 0.002, options.durSec * 0.4);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(options.gainVal, t + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + options.durSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    // Random offset into buffer so consecutive taps have slight organic texture variation
    const maxOffset = Math.max(0.01, buf.duration - options.durSec - 0.02);
    const offset = Math.random() * maxOffset;
    src.start(t, offset, options.durSec + 0.01);
  }

  /**
   * Tightly damped sub-bass/wood physical body impulse (6ms–28ms).
   * Settling in <25ms means it feels like solid physical weight without singing a cartoon pitch.
   */
  private playDampedBody(
    ctx: AudioContext,
    t: number,
    startFreq: number,
    endFreq: number,
    durSec: number,
    volume: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), t + durSec);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + durSec + 0.005);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + durSec + 0.008);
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
      this.playThemeSwitch(false, 0.12);
    }
    return this.isMuted;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (typeof window !== "undefined") {
      localStorage.setItem("symbolic_audio_muted", String(this.isMuted));
    }
  }

  // --- MATTE MICRO-BRUSH HOVER ---
  public playHover(volumeInput: number = 0.045) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastHoverTime < 45) return;
    this.lastHoverTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      // Ultra-soft dry paper / aluminum micro-tick (~6ms)
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1550 + Math.random() * 250,
        q: 0.85,
        durSec: 0.007,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.42,
        pink: true,
      });
      this.notify("hover");
    } catch {
      // AudioContext fallback
    }
  }

  // --- PRECISION MECHANICAL SWITCH CLICK + HAPTIC BODY ---
  public playClick(volumeInput: number = 0.18) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const jitter = 0.96 + Math.random() * 0.08;
      const effectiveVol = volumeInput * this.masterVolume;

      // 1. Solid low-mass polymer thud (14ms)
      this.playDampedBody(ctx, t, 148 * jitter, 62, 0.014, effectiveVol * 0.34);
      // 2. Crisp damped switch actuator transient (7ms pink-filtered snap)
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1750 * jitter,
        q: 1.15,
        durSec: 0.008,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.55,
        pink: true,
      });
      // 3. Tiny secondary housing settle (5ms later)
      this.playNoiseBurst(ctx, t + 0.006, {
        filterType: "lowpass",
        freqStart: 950,
        q: 0.7,
        durSec: 0.011,
        attackSec: 0.0015,
        gainVal: effectiveVol * 0.24,
        pink: true,
      });

      this.triggerDeviceHaptic(6);
      this.notify("click");
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Subtle acoustic haptic tap for standard interactive UI buttons & controls.
   */
  public playHapticTap(
    variant: "primary" | "subtle" | "stepper" = "subtle",
    volumeInput?: number
  ) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastHapticTriggerTime < 34) return;
    this.lastHapticTriggerTime = now;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const jitter = 0.96 + Math.random() * 0.08;
      const defaultVol = variant === "primary" ? 0.16 : variant === "stepper" ? 0.1 : 0.11;
      const effectiveVol = (volumeInput ?? defaultVol) * this.masterVolume;

      if (variant === "primary") {
        this.playDampedBody(ctx, t, 128 * jitter, 52, 0.018, effectiveVol * 0.42);
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: 1500 * jitter,
          q: 1.0,
          durSec: 0.009,
          attackSec: 0.001,
          gainVal: effectiveVol * 0.52,
          pink: true,
        });
      } else if (variant === "stepper") {
        this.playDampedBody(ctx, t, 165 * jitter, 82, 0.009, effectiveVol * 0.24);
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: 2150 * jitter,
          q: 1.25,
          durSec: 0.005,
          attackSec: 0.001,
          gainVal: effectiveVol * 0.46,
          pink: true,
        });
      } else {
        this.playDampedBody(ctx, t, 145 * jitter, 68, 0.012, effectiveVol * 0.28);
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: 1680 * jitter,
          q: 1.05,
          durSec: 0.006,
          attackSec: 0.001,
          gainVal: effectiveVol * 0.42,
          pink: true,
        });
      }

      this.triggerDeviceHaptic(variant === "primary" ? 10 : variant === "stepper" ? 5 : 6);
      this.notify("hapticTap");
    } catch {
      // AudioContext fallback
    }
  }

  public playToggle(volumeInput: number = 0.12) {
    this.playClick(volumeInput);
  }

  public playSuccess(volumeInput: number = 0.2) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      // Grounded double-latch relay + soft low-passed ceramic harmonic settle
      this.playDampedBody(ctx, t, 120, 56, 0.018, effectiveVol * 0.35);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1600,
        q: 1.0,
        durSec: 0.008,
        gainVal: effectiveVol * 0.4,
      });

      this.playDampedBody(ctx, t + 0.055, 142, 68, 0.02, effectiveVol * 0.3);
      this.playNoiseBurst(ctx, t + 0.055, {
        filterType: "bandpass",
        freqStart: 1950,
        q: 1.0,
        durSec: 0.007,
        gainVal: effectiveVol * 0.35,
      });

      // Subtle low-passed warm fifth (no high arcade ring)
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(520, t);
      lp.connect(ctx.destination);

      [220.0, 329.63].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t + 0.05);
        gain.gain.setValueAtTime(0.0001, t + 0.05);
        gain.gain.linearRampToValueAtTime(effectiveVol * 0.14, t + 0.065);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        osc.connect(gain);
        gain.connect(lp);
        osc.start(t + 0.05);
        osc.stop(t + 0.26);
      });

      this.triggerDeviceHaptic([8, 25, 12]);
      this.notify("click");
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Weighted magnetic archival case lock for cart additions.
   * Synthesizes a tactile latch click followed by a deep matte felt settle
   * and an understated low-passed warm fifth — no arcade coin/bell arpeggios.
   */
  public playCartAdd(options?: { isBundle?: boolean; count?: number; volume?: number }) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastCartAddTime < 140) return;
    this.lastCartAddTime = now;
    this.lastHapticTriggerTime = now;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const isBundle = Boolean(options?.isBundle);
      const effectiveVol = (options?.volume ?? (isBundle ? 0.26 : 0.24)) * this.masterVolume;

      // 1. Crisp magnetic clasp contact
      this.playDampedBody(ctx, t, 140, 56, 0.018, effectiveVol * 0.36);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 2050,
        q: 1.15,
        durSec: 0.008,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.45,
        pink: true,
      });

      // 2. Heavy matte case settle 42ms later
      this.playDampedBody(ctx, t + 0.042, 88, 46, 0.028, effectiveVol * 0.44);
      this.playNoiseBurst(ctx, t + 0.042, {
        filterType: "lowpass",
        freqStart: 680,
        q: 0.7,
        durSec: 0.022,
        attackSec: 0.002,
        gainVal: effectiveVol * 0.24,
        pink: true,
      });

      // 3. Restrained warm brushed-wood harmonic bed (flat pitch, low-passed < 480Hz)
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(480, t);
      lp.connect(ctx.destination);

      const chord = isBundle ? [146.83, 220.0, 293.66] : [196.0, 293.66];
      chord.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t + 0.04 + i * 0.012);
        gain.gain.setValueAtTime(0.0001, t + 0.04 + i * 0.012);
        gain.gain.linearRampToValueAtTime(effectiveVol * 0.14, t + 0.055 + i * 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24 + i * 0.02);
        osc.connect(gain);
        gain.connect(lp);
        osc.start(t + 0.04 + i * 0.012);
        osc.stop(t + 0.26 + i * 0.02);
      });

      this.triggerDeviceHaptic(isBundle ? [12, 24, 16] : [10, 20, 12]);
      this.notify("acquire");
    } catch {
      // AudioContext fallback
    }
  }

  public playAcquire(volumeInput: number = 0.28) {
    this.playCartAdd({ volume: volumeInput });
  }

  // =========================================================================
  // EDITORIAL TEXT ANIMATION ACOUSTICS (PAPER, INK & DAMPED KEYS)
  // =========================================================================

  /**
   * Subtle damped ink/paper stamp tick for word-by-word scroll bolding.
   * Consistent natural pitch (+/- 4% jitter, no bouncy musical scales).
   */
  public playWordBoldTick(
    _wordIndex: number = 0,
    _totalWords: number = 12,
    options?: { isAccent?: boolean; pitchOffset?: number; volume?: number }
  ) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastWordTickTime < 34) return;
    this.lastWordTickTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const jitter = 0.96 + Math.random() * 0.08;
      const pitchShift = (options?.pitchOffset ?? 1) * jitter;
      const effectiveVol =
        (options?.volume ?? (options?.isAccent ? 0.055 : 0.042)) * this.masterVolume;

      // Soft damped thock (feels like ink stamping heavyweight cotton)
      this.playDampedBody(
        ctx,
        t,
        (options?.isAccent ? 128 : 148) * pitchShift,
        58,
        options?.isAccent ? 0.014 : 0.009,
        effectiveVol * 0.55
      );

      // Dry short paper grain tick
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: (options?.isAccent ? 980 : 1280) * pitchShift,
        q: 0.9,
        durSec: options?.isAccent ? 0.012 : 0.008,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.72,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Barely-there warm felt settle when a full body of text finishes revealing.
   */
  public playTextSettle(volumeInput: number = 0.045) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      // Soft air rest + warm low-passed single settle note
      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: 420,
        freqEnd: 220,
        q: 0.65,
        durSec: 0.075,
        attackSec: 0.012,
        gainVal: effectiveVol * 0.3,
        pink: true,
      });

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(380, t);
      lp.connect(ctx.destination);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(196.0, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(effectiveVol * 0.28, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain);
      gain.connect(lp);
      osc.start(t);
      osc.stop(t + 0.18);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Dry mechanical typewriter keystroke for HeroAnimatedText "typewriter" mode.
   */
  public playTextTypeTick(_charIndex: number = 0, _totalChars: number = 20, volumeInput: number = 0.05) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastTypeTickTime < 34) return;
    this.lastTypeTickTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const jitter = 0.94 + Math.random() * 0.12;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playDampedBody(ctx, t, 175 * jitter, 76, 0.008, effectiveVol * 0.45);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 2050 * jitter,
        q: 1.1,
        durSec: 0.006,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.65,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Quiet micro-shutter aperture ticks for text scramble decode.
   */
  public playScrambleTick(_settledCount: number = 0, _totalChars: number = 12, volumeInput: number = 0.036) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastScrambleTickTime < 48) return;
    this.lastScrambleTickTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1700 + Math.random() * 550,
        q: 1.0,
        durSec: 0.005,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.55,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Gentle cardstock leaf whisper for "char-rise" letter cascades.
   */
  public playCharRiseTick(_index: number = 0, _total: number = 12, volumeInput: number = 0.032) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastCharRiseTime < 48) return;
    this.lastCharRiseTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 950 + Math.random() * 250,
        q: 0.75,
        durSec: 0.011,
        attackSec: 0.002,
        gainVal: effectiveVol * 0.45,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Soft air brush across cotton paper for tracking collapse/expand.
   */
  public playTrackingSweep(mode: "collapse" | "expand", volumeInput: number = 0.05) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: mode === "collapse" ? 720 : 340,
        freqEnd: mode === "collapse" ? 320 : 760,
        q: 0.65,
        durSec: 0.14,
        attackSec: 0.03,
        gainVal: effectiveVol * 0.38,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  // =========================================================================
  // ARCHITECTURAL MOTION, CARDS, DRAWERS & TRANSITIONS
  // =========================================================================

  /**
   * Heavyweight cotton/cardstock slide + damped table settle for editorial cards.
   */
  public playCardSlide(
    direction: "left" | "right" | "up" | "down" = "left",
    volumeInput: number = 0.065
  ) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastCardSlideTime < 120) return;
    this.lastCardSlideTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;
      const startFreq = direction === "right" ? 380 : direction === "up" ? 320 : 440;
      const endFreq = direction === "right" ? 560 : direction === "up" ? 520 : 360;

      // Soft pink-noise paper brush (zero shrill resonance)
      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: startFreq,
        freqEnd: endFreq,
        q: 0.6,
        durSec: 0.11,
        attackSec: 0.025,
        gainVal: effectiveVol * 0.36,
        pink: true,
      });

      // Cushioned felt contact as card rests
      this.playDampedBody(ctx, t + 0.055, 76, 46, 0.02, effectiveVol * 0.34);
      this.notify("cardSlide");
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Subdued dark air movement for Phase 2 downward Logo glide (no wobbling sine!).
   */
  public playElasticGlide(volumeInput: number = 0.065) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: 240,
        freqEnd: 420,
        q: 0.6,
        durSec: 0.28,
        attackSec: 0.08,
        gainVal: effectiveVol * 0.32,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Heavy rubber/stone dock thud + micro brushed click when Logo locks into Section 2.
   */
  public playLogoLock(volumeInput: number = 0.085) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playDampedBody(ctx, t, 88, 44, 0.028, effectiveVol * 0.55);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1350,
        q: 0.9,
        durSec: 0.008,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.34,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Dry camera/print registration click when Observations 01..06 reveal on scroll.
   */
  public playObservationReveal(index: number = 0, volumeInput: number = 0.06) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastObsRevealTime < 100) return;
    this.lastObsRevealTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;
      const subtleStep = 1 + (index % 6) * 0.035;

      this.playDampedBody(ctx, t, 118 * subtleStep, 56, 0.015, effectiveVol * 0.45);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1280 * subtleStep,
        q: 0.9,
        durSec: 0.009,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.48,
        pink: true,
      });
      this.notify("observationReveal");
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Architectural shutter/louver ripple for TileOverlay route transitions
   * (crisp physical noise shutters instead of arcade arpeggios).
   */
  public playTileSweep(phase: "in" | "out", volumeInput: number = 0.075) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;
      const freqs = phase === "in" ? [1450, 1100, 820] : [820, 1150, 1500];
      const spacing = 0.034;

      freqs.forEach((f, i) => {
        const start = t + i * spacing;
        this.playNoiseBurst(ctx, start, {
          filterType: "bandpass",
          freqStart: f,
          q: 0.95,
          durSec: 0.018,
          attackSec: 0.002,
          gainVal: effectiveVol * 0.36,
          pink: true,
        });
        this.playDampedBody(ctx, start, 105, 55, 0.012, effectiveVol * 0.22);
      });
      this.notify(phase === "in" ? "tileIn" : "tileOut");
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Dry cabinet slide + soft latch for opening drawers, menus, and modals.
   */
  public playDrawerOpen(volumeInput: number = 0.075) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: 380,
        freqEnd: 680,
        q: 0.65,
        durSec: 0.08,
        attackSec: 0.012,
        gainVal: effectiveVol * 0.38,
        pink: true,
      });
      this.playDampedBody(ctx, t + 0.005, 115, 58, 0.014, effectiveVol * 0.32);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Soft felt-damped closure for closing drawers, menus, and modals.
   */
  public playDrawerClose(volumeInput: number = 0.07) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: 580,
        freqEnd: 280,
        q: 0.65,
        durSec: 0.07,
        attackSec: 0.008,
        gainVal: effectiveVol * 0.35,
        pink: true,
      });
      this.playDampedBody(ctx, t + 0.025, 92, 48, 0.018, effectiveVol * 0.36);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Crisp physical hardware relay switch when toggling Dark vs Light mode.
   */
  public playThemeSwitch(toDark: boolean, volumeInput: number = 0.12) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      // Double-throw physical toggle switch (snap + settle)
      this.playDampedBody(ctx, t, toDark ? 110 : 145, 54, 0.014, effectiveVol * 0.36);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: toDark ? 980 : 1650,
        q: 1.0,
        durSec: 0.007,
        gainVal: effectiveVol * 0.45,
        pink: true,
      });

      this.playDampedBody(ctx, t + 0.022, toDark ? 86 : 122, 48, 0.016, effectiveVol * 0.32);
      this.playNoiseBurst(ctx, t + 0.022, {
        filterType: "bandpass",
        freqStart: toDark ? 680 : 1280,
        q: 0.9,
        durSec: 0.008,
        gainVal: effectiveVol * 0.34,
        pink: true,
      });

      this.triggerDeviceHaptic(8);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Restrained studio ceramic tap for storefront toast alerts.
   */
  public playToast(tone: "neutral" | "accent" = "neutral", volumeInput: number = 0.075) {
    if (this.isMuted) return;
    if (Date.now() - this.lastCartAddTime < 250) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: tone === "accent" ? 1350 : 1050,
        q: 0.9,
        durSec: 0.007,
        gainVal: effectiveVol * 0.36,
        pink: true,
      });

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(520, t);
      lp.connect(ctx.destination);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(tone === "accent" ? 329.63 : 261.63, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(effectiveVol * 0.3, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(gain);
      gain.connect(lp);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Dry camera aperture detent tick when centering exhibition artifacts or slides.
   */
  public playFocusSnap(index: number = 0, _total: number = 6, volumeInput: number = 0.045) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastFocusSnapTime < 85) return;
    this.lastFocusSnapTime = now;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const subtleOffset = 1 + ((index % 5) - 2) * 0.025;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playDampedBody(ctx, t, 142 * subtleOffset, 72, 0.009, effectiveVol * 0.35);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1520 * subtleOffset,
        q: 1.0,
        durSec: 0.005,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.52,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Dry physical unlatch thump + soft paper release when removing items.
   */
  public playRemove(volumeInput: number = 0.09) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playDampedBody(ctx, t, 98, 46, 0.02, effectiveVol * 0.45);
      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: 620,
        freqEnd: 280,
        q: 0.7,
        durSec: 0.024,
        attackSec: 0.002,
        gainVal: effectiveVol * 0.36,
        pink: true,
      });
      this.triggerDeviceHaptic(8);
    } catch {
      // AudioContext fallback
    }
  }

  /**
   * Deep restrained studio room-air swell for LoadingScreen exit.
   */
  public playPortalExpand(volumeInput: number = 0.085) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: 180,
        freqEnd: 460,
        q: 0.6,
        durSec: 0.34,
        attackSec: 0.06,
        gainVal: effectiveVol * 0.35,
        pink: true,
      });

      const sub = ctx.createOscillator();
      const gain = ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(58, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(effectiveVol * 0.25, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      sub.connect(gain);
      gain.connect(ctx.destination);
      sub.start(t);
      sub.stop(t + 0.38);
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: ARCHITECTURAL SUB-AIR PORTAL ---
  public playComingSoonReveal(volumeInput: number = 0.16) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      // Steady deep room tone (no rising cartoon swell)
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = "sine";
      subOsc.frequency.setValueAtTime(55, t);
      subGain.gain.setValueAtTime(0.001, t);
      subGain.gain.linearRampToValueAtTime(effectiveVol * 0.35, t + 0.1);
      subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      subOsc.connect(subGain);
      subGain.connect(ctx.destination);
      subOsc.start(t);
      subOsc.stop(t + 0.52);

      // Smooth warm low-passed pink-noise air movement
      this.playNoiseBurst(ctx, t, {
        filterType: "lowpass",
        freqStart: 220,
        freqEnd: 580,
        q: 0.65,
        durSec: 0.42,
        attackSec: 0.09,
        gainVal: effectiveVol * 0.32,
        pink: true,
      });

      this.playClick(volumeInput * 0.6);
      this.notify("comingSoonReveal");
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: DRY MECHANICAL LETTER STRIKE ---
  public playKineticLetterTick(index: number = 0, _total: number = 10, volumeInput: number = 0.055) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const jitter = 0.95 + ((index % 4) * 0.03);
      const effectiveVol = volumeInput * this.masterVolume;

      this.playDampedBody(ctx, t, 160 * jitter, 72, 0.01, effectiveVol * 0.45);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1850 * jitter,
        q: 1.1,
        durSec: 0.007,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.6,
        pink: true,
      });
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: DARK MUSEUM HARMONIC RESOLVE ---
  public playComingSoonResolve(volumeInput: number = 0.14) {
    if (this.isMuted) return;

    try {
      const ctx = this.getRunningContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(420, t);
      lp.connect(ctx.destination);

      // Understated dark fifth (zero high octave bells)
      [146.83, 220.0].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t + i * 0.03);

        gain.gain.setValueAtTime(0.001, t + i * 0.03);
        gain.gain.linearRampToValueAtTime(effectiveVol * 0.25, t + i * 0.03 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36 + i * 0.04);

        osc.connect(gain);
        gain.connect(lp);
        osc.start(t + i * 0.03);
        osc.stop(t + 0.4 + i * 0.04);
      });
      this.notify("comingSoonResolve");
    } catch {
      // AudioContext fallback
    }
  }

  // --- COMING SOON OVERLAY: DAMPED LATCH & AIR CLOSE ---
  public playComingSoonExit(volumeInput: number = 0.14) {
    if (this.isMuted) return;

    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const effectiveVol = volumeInput * this.masterVolume;

      this.playClick(volumeInput * 0.7);
      this.playNoiseBurst(ctx, t + 0.02, {
        filterType: "lowpass",
        freqStart: 420,
        freqEnd: 160,
        q: 0.65,
        durSec: 0.18,
        attackSec: 0.02,
        gainVal: effectiveVol * 0.32,
        pink: true,
      });
      this.playDampedBody(ctx, t + 0.03, 76, 44, 0.026, effectiveVol * 0.38);
      this.notify("comingSoonExit");
    } catch {
      // AudioContext fallback
    }
  }
}

export const soundManager = new TactileSoundManager();
