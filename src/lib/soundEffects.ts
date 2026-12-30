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
  private silentUnlockDone: boolean = false;
  private pendingActions: Array<{
    key?: string;
    expiresAt: number;
    fn: (ctx: AudioContext) => void;
  }> = [];

  private listeners: Set<(sound: string) => void> = new Set();

  constructor() {
    if (typeof window !== "undefined") {
      const savedMute = localStorage.getItem("symbolic_audio_muted");
      if (savedMute !== null) {
        this.isMuted = savedMute === "true";
      }
      this.bindGestureUnlock();
      this.bindGlobalButtonHaptics();
      this.tryEagerAudioInit();
    }
  }

  private getAudioCtor(): typeof AudioContext | null {
    if (typeof window === "undefined") return null;
    return (
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext ||
      null
    );
  }

  private wireContextState(ctx: AudioContext) {
    ctx.onstatechange = () => {
      if (ctx.state === "running") {
        this.flushPendingActions();
      }
    };
  }

  /**
   * Eagerly create/resume AudioContext at startup where the browser already permits it
   * (e.g. high Media Engagement Index, prior tab interaction, or relaxed iframe policy),
   * and re-resume when tab regains visibility.
   */
  private tryEagerAudioInit() {
    try {
      const AudioCtx = this.getAudioCtor();
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.wireContextState(this.ctx);
      }
      if (this.ctx.state === "suspended") {
        this.ctx
          .resume()
          .then(() => {
            if (this.ctx?.state === "running") {
              this.flushPendingActions();
            }
          })
          .catch(() => {});
      }
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && this.ctx?.state === "suspended") {
          const ua = (navigator as unknown as { userActivation?: { hasBeenActive: boolean } })
            .userActivation;
          if (ua?.hasBeenActive) {
            this.ctx
              .resume()
              .then(() => {
                if (this.ctx?.state === "running") {
                  this.flushPendingActions();
                }
              })
              .catch(() => {});
          }
        }
      });
    } catch {
      // Browsers blocking AudioContext construction pre-gesture fall back to gesture unlock
    }
  }

  /**
   * Plays a 1-sample zeroed buffer inside a user gesture so iOS/mobile WebKit
   * physically unlocks hardware audio output on first tap.
   */
  private primeContextInGesture(ctx: AudioContext) {
    if (this.silentUnlockDone) return;
    try {
      const buf = ctx.createBuffer(1, 1, Math.max(22050, ctx.sampleRate || 44100));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
      this.silentUnlockDone = true;
    } catch {
      // Ignore if context is not yet writable
    }
  }

  private flushPendingActions() {
    if (!this.ctx || this.ctx.state !== "running" || this.isMuted) {
      if (this.isMuted) this.pendingActions = [];
      return;
    }
    const now = Date.now();
    const valid = this.pendingActions.filter((item) => item.expiresAt >= now);
    this.pendingActions = [];
    for (const item of valid) {
      try {
        item.fn(this.ctx);
      } catch {
        // Ignore individual callback failures
      }
    }
  }

  private bindGestureUnlock() {
    if (this.gestureUnlockBound || typeof window === "undefined") return;
    this.gestureUnlockBound = true;

    const events = [
      "pointerdown",
      "pointerup",
      "mousedown",
      "touchstart",
      "touchend",
      "click",
      "keydown",
    ] as const;

    const remove = () => {
      events.forEach((evt) => window.removeEventListener(evt, unlock, true));
    };

    const unlock = () => {
      try {
        const AudioCtx = this.getAudioCtor();
        if (!AudioCtx) return;
        if (!this.ctx) {
          this.ctx = new AudioCtx();
          this.wireContextState(this.ctx);
        }
        this.primeContextInGesture(this.ctx);

        if (this.ctx.state === "running") {
          remove();
          this.flushPendingActions();
          return;
        }

        if (this.ctx.state === "suspended") {
          this.ctx
            .resume()
            .then(() => {
              if (this.ctx?.state === "running") {
                remove();
                this.flushPendingActions();
              }
            })
            .catch(() => {});
        }
      } catch {
        // Ignore until next user gesture
      }
    };

    events.forEach((evt) => window.addEventListener(evt, unlock, { passive: true, capture: true }));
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

  public unlock() {
    try {
      const AudioCtx = this.getAudioCtor();
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.wireContextState(this.ctx);
      }
      this.primeContextInGesture(this.ctx);
      if (this.ctx.state === "suspended") {
        this.ctx
          .resume()
          .then(() => {
            if (this.ctx?.state === "running") {
              this.flushPendingActions();
            }
          })
          .catch(() => {});
      } else if (this.ctx.state === "running") {
        this.flushPendingActions();
      }
    } catch {
      // Ignore
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx = this.getAudioCtor();
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
          this.wireContextState(this.ctx);
        } catch {
          return null;
        }
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx
        .resume()
        .then(() => {
          if (this.ctx?.state === "running") {
            this.flushPendingActions();
          }
        })
        .catch(() => {});
    }
    return this.ctx;
  }

  private getRunningContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      this.getContext();
    }
    if (!this.ctx) return null;
    if (this.ctx.state === "running") {
      return this.ctx;
    }
    const ua = (navigator as unknown as { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (ua?.hasBeenActive && this.ctx.state === "suspended") {
      this.ctx
        .resume()
        .then(() => {
          if (this.ctx?.state === "running") {
            this.flushPendingActions();
          }
        })
        .catch(() => {});
    }
    return null;
  }

  /**
   * Executes immediately when AudioContext is running.
   * When suspended (e.g. during async resume on first user tap or right before initial unlock),
   * optionally queues the callback so it fires immediately once the browser unlocks audio.
   */
  private runWithAudioContext(
    fn: (ctx: AudioContext) => void,
    options?: {
      queueIfSuspended?: boolean;
      dedupeKey?: string;
      ttlMs?: number;
      forceCreate?: boolean;
    }
  ): boolean {
    if (typeof window === "undefined" || this.isMuted) return false;
    const ctx = options?.forceCreate ? this.getContext() : this.getRunningContext() ?? this.getContext();
    if (!ctx) return false;

    if (ctx.state === "running") {
      try {
        fn(ctx);
        return true;
      } catch {
        return false;
      }
    }

    if (ctx.state === "suspended") {
      ctx
        .resume()
        .then(() => {
          if (this.ctx?.state === "running") {
            this.flushPendingActions();
          }
        })
        .catch(() => {});
    }

    if (options?.queueIfSuspended) {
      const expiresAt = Date.now() + (options.ttlMs ?? 1800);
      if (options.dedupeKey) {
        this.pendingActions = this.pendingActions.filter((item) => item.key !== options.dedupeKey);
      }
      this.pendingActions.push({
        key: options.dedupeKey,
        expiresAt,
        fn,
      });
      if (this.pendingActions.length > 6) {
        this.pendingActions = this.pendingActions.slice(-6);
      }
    }

    return false;
  }

  /**
   * Peak-normalized 0.6s pink noise buffer (Voss-McCartney approximation) for warm,
   * natural physical textures: heavy paper, cotton, air brushes, damped clicks.
   */
  private getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.pinkNoiseBuffer && this.pinkNoiseRate === ctx.sampleRate) {
      return this.pinkNoiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let peak = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }
    const norm = peak > 0 ? 0.85 / peak : 0.22;
    for (let i = 0; i < length; i++) {
      data[i] *= norm;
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
  public playHover(volumeInput: number = 0.05) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastHoverTime < 45) return;
    this.lastHoverTime = now;

    this.runWithAudioContext((ctx) => {
      const t = ctx.currentTime;
      const effectiveVol = Math.max(0.045, volumeInput * 1.45) * this.masterVolume;

      // Soft dry cotton / brushed aluminum micro-tick (~9ms)
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1550 + Math.random() * 280,
        q: 0.85,
        durSec: 0.009,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.42,
        pink: true,
      });
      this.notify("hover");
    });
  }

  // --- PRECISION MECHANICAL SWITCH CLICK + HAPTIC BODY ---
  public playClick(volumeInput: number = 0.18) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const jitter = 0.96 + Math.random() * 0.08;
        const effectiveVol = Math.max(0.11, volumeInput) * this.masterVolume;

        // 1. Solid low-mass polymer thud (15ms)
        this.playDampedBody(ctx, t, 148 * jitter, 62, 0.015, effectiveVol * 0.42);
        // 2. Crisp damped switch actuator transient (8ms pink-filtered snap)
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: 1750 * jitter,
          q: 1.1,
          durSec: 0.008,
          attackSec: 0.001,
          gainVal: effectiveVol * 0.36,
          pink: true,
        });
        // 3. Tiny secondary housing settle (6ms later)
        this.playNoiseBurst(ctx, t + 0.006, {
          filterType: "lowpass",
          freqStart: 950,
          q: 0.7,
          durSec: 0.011,
          attackSec: 0.0015,
          gainVal: effectiveVol * 0.18,
          pink: true,
        });

        this.triggerDeviceHaptic(6);
        this.notify("click");
      },
      { queueIfSuspended: true, dedupeKey: "ui-click", ttlMs: 900, forceCreate: true }
    );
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

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const jitter = 0.96 + Math.random() * 0.08;
        const defaultVol = variant === "primary" ? 0.18 : variant === "stepper" ? 0.12 : 0.13;
        const effectiveVol = (volumeInput ?? defaultVol) * this.masterVolume;

        if (variant === "primary") {
          this.playDampedBody(ctx, t, 128 * jitter, 52, 0.018, effectiveVol * 0.45);
          this.playNoiseBurst(ctx, t, {
            filterType: "bandpass",
            freqStart: 1500 * jitter,
            q: 1.0,
            durSec: 0.009,
            attackSec: 0.001,
            gainVal: effectiveVol * 0.34,
            pink: true,
          });
        } else if (variant === "stepper") {
          this.playDampedBody(ctx, t, 165 * jitter, 82, 0.01, effectiveVol * 0.28);
          this.playNoiseBurst(ctx, t, {
            filterType: "bandpass",
            freqStart: 2150 * jitter,
            q: 1.2,
            durSec: 0.006,
            attackSec: 0.001,
            gainVal: effectiveVol * 0.3,
            pink: true,
          });
        } else {
          this.playDampedBody(ctx, t, 145 * jitter, 68, 0.012, effectiveVol * 0.34);
          this.playNoiseBurst(ctx, t, {
            filterType: "bandpass",
            freqStart: 1680 * jitter,
            q: 1.05,
            durSec: 0.007,
            attackSec: 0.001,
            gainVal: effectiveVol * 0.28,
            pink: true,
          });
        }

        this.triggerDeviceHaptic(variant === "primary" ? 10 : variant === "stepper" ? 5 : 6);
        this.notify("hapticTap");
      },
      { queueIfSuspended: true, dedupeKey: "ui-haptic", ttlMs: 900, forceCreate: true }
    );
  }

  public playToggle(volumeInput: number = 0.14) {
    this.playClick(volumeInput);
  }

  public playSuccess(volumeInput: number = 0.2) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = volumeInput * this.masterVolume;

        this.playDampedBody(ctx, t, 120, 56, 0.018, effectiveVol * 0.38);
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: 1600,
          q: 1.0,
          durSec: 0.008,
          gainVal: effectiveVol * 0.28,
        });

        this.playDampedBody(ctx, t + 0.055, 142, 68, 0.02, effectiveVol * 0.34);
        this.playNoiseBurst(ctx, t + 0.055, {
          filterType: "bandpass",
          freqStart: 1950,
          q: 1.0,
          durSec: 0.008,
          gainVal: effectiveVol * 0.25,
        });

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
          gain.gain.linearRampToValueAtTime(effectiveVol * 0.16, t + 0.065);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
          osc.connect(gain);
          gain.connect(lp);
          osc.start(t + 0.05);
          osc.stop(t + 0.26);
        });

        this.triggerDeviceHaptic([8, 25, 12]);
        this.notify("click");
      },
      { queueIfSuspended: true, dedupeKey: "ui-success", ttlMs: 1200, forceCreate: true }
    );
  }

  /**
   * Weighted magnetic archival case lock for cart additions.
   */
  public playCartAdd(options?: { isBundle?: boolean; count?: number; volume?: number }) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastCartAddTime < 140) return;
    this.lastCartAddTime = now;
    this.lastHapticTriggerTime = now;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const isBundle = Boolean(options?.isBundle);
        const effectiveVol = (options?.volume ?? (isBundle ? 0.26 : 0.24)) * this.masterVolume;

        this.playDampedBody(ctx, t, 140, 56, 0.018, effectiveVol * 0.38);
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: 2050,
          q: 1.15,
          durSec: 0.008,
          attackSec: 0.001,
          gainVal: effectiveVol * 0.3,
          pink: true,
        });

        this.playDampedBody(ctx, t + 0.042, 88, 46, 0.028, effectiveVol * 0.46);
        this.playNoiseBurst(ctx, t + 0.042, {
          filterType: "lowpass",
          freqStart: 680,
          q: 0.7,
          durSec: 0.022,
          attackSec: 0.002,
          gainVal: effectiveVol * 0.2,
          pink: true,
        });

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
          gain.gain.linearRampToValueAtTime(effectiveVol * 0.16, t + 0.055 + i * 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24 + i * 0.02);
          osc.connect(gain);
          gain.connect(lp);
          osc.start(t + 0.04 + i * 0.012);
          osc.stop(t + 0.26 + i * 0.02);
        });

        this.triggerDeviceHaptic(isBundle ? [12, 24, 16] : [10, 20, 12]);
        this.notify("acquire");
      },
      { queueIfSuspended: true, dedupeKey: "cart-add", ttlMs: 1200, forceCreate: true }
    );
  }

  public playAcquire(volumeInput: number = 0.28) {
    this.playCartAdd({ volume: volumeInput });
  }

  // =========================================================================
  // EDITORIAL TEXT ANIMATION ACOUSTICS (PAPER, INK & DAMPED KEYS)
  // =========================================================================

  /**
   * Crisp damped ink/letterpress stamp tick for word-by-word scroll bolding.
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

    this.runWithAudioContext((ctx) => {
      const t = ctx.currentTime;
      const jitter = 0.96 + Math.random() * 0.08;
      const pitchShift = (options?.pitchOffset ?? 1) * jitter;
      const effectiveVol =
        Math.max(0.085, (options?.volume ?? (options?.isAccent ? 0.115 : 0.095))) *
        this.masterVolume;

      // Soft damped woody letterpress body
      this.playDampedBody(
        ctx,
        t,
        (options?.isAccent ? 168 : 192) * pitchShift,
        72,
        options?.isAccent ? 0.016 : 0.012,
        effectiveVol * 0.62
      );

      // Dry short paper grain tick
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: (options?.isAccent ? 1160 : 1440) * pitchShift,
        q: 0.9,
        durSec: options?.isAccent ? 0.013 : 0.009,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.56,
        pink: true,
      });
    });
  }

  /**
   * Warm felt-damped settle when a full body of text finishes revealing.
   */
  public playTextSettle(volumeInput: number = 0.095) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.09, volumeInput * 1.65) * this.masterVolume;

        // Soft air rest + warm low-passed settle note
        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: 620,
          freqEnd: 260,
          q: 0.65,
          durSec: 0.095,
          attackSec: 0.012,
          gainVal: effectiveVol * 0.36,
          pink: true,
        });

        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(480, t);
        lp.connect(ctx.destination);

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(220.0, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(effectiveVol * 0.32, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
        osc.connect(gain);
        gain.connect(lp);
        osc.start(t);
        osc.stop(t + 0.21);
      },
      { queueIfSuspended: true, dedupeKey: "text-settle", ttlMs: 1800 }
    );
  }

  /**
   * Dry mechanical typewriter keystroke for HeroAnimatedText "typewriter" mode.
   */
  public playTextTypeTick(_charIndex: number = 0, _totalChars: number = 20, volumeInput: number = 0.085) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastTypeTickTime < 34) return;
    this.lastTypeTickTime = now;

    this.runWithAudioContext((ctx) => {
      const t = ctx.currentTime;
      const jitter = 0.94 + Math.random() * 0.12;
      const effectiveVol = Math.max(0.08, volumeInput * 1.5) * this.masterVolume;

      this.playDampedBody(ctx, t, 198 * jitter, 82, 0.011, effectiveVol * 0.54);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 2050 * jitter,
        q: 1.05,
        durSec: 0.008,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.5,
        pink: true,
      });
    });
  }

  /**
   * Crisp micro-shutter aperture ticks for text scramble decode.
   */
  public playScrambleTick(_settledCount: number = 0, _totalChars: number = 12, volumeInput: number = 0.075) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastScrambleTickTime < 46) return;
    this.lastScrambleTickTime = now;

    this.runWithAudioContext((ctx) => {
      const t = ctx.currentTime;
      const effectiveVol = Math.max(0.075, volumeInput * 1.65) * this.masterVolume;

      this.playDampedBody(ctx, t, 180 + Math.random() * 24, 78, 0.008, effectiveVol * 0.34);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1700 + Math.random() * 550,
        q: 0.95,
        durSec: 0.007,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.52,
        pink: true,
      });
    });
  }

  /**
   * Cardstock leaf whisper for "char-rise" letter cascades.
   */
  public playCharRiseTick(_index: number = 0, _total: number = 12, volumeInput: number = 0.07) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastCharRiseTime < 46) return;
    this.lastCharRiseTime = now;

    this.runWithAudioContext((ctx) => {
      const t = ctx.currentTime;
      const effectiveVol = Math.max(0.07, volumeInput * 1.7) * this.masterVolume;

      this.playDampedBody(ctx, t, 145 + Math.random() * 18, 68, 0.009, effectiveVol * 0.32);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1120 + Math.random() * 280,
        q: 0.75,
        durSec: 0.012,
        attackSec: 0.002,
        gainVal: effectiveVol * 0.5,
        pink: true,
      });
    });
  }

  /**
   * Audible air brush across heavyweight cotton paper for tracking collapse/expand.
   */
  public playTrackingSweep(mode: "collapse" | "expand", volumeInput: number = 0.095) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.095, volumeInput * 1.65) * this.masterVolume;

        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: mode === "collapse" ? 960 : 380,
          freqEnd: mode === "collapse" ? 340 : 980,
          q: 0.65,
          durSec: 0.17,
          attackSec: 0.025,
          gainVal: effectiveVol * 0.5,
          pink: true,
        });
      },
      { queueIfSuspended: true, dedupeKey: "tracking-sweep", ttlMs: 1800 }
    );
  }

  // =========================================================================
  // ARCHITECTURAL MOTION, CARDS, DRAWERS & TRANSITIONS
  // =========================================================================

  /**
   * Heavyweight cotton/cardstock slide + damped desk settle for editorial cards.
   */
  public playCardSlide(
    direction: "left" | "right" | "up" | "down" = "left",
    volumeInput: number = 0.11
  ) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastCardSlideTime < 60) return;
    this.lastCardSlideTime = now;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.13, volumeInput * 1.85) * this.masterVolume;
        const startFreq = direction === "right" ? 560 : direction === "up" ? 480 : 720;
        const endFreq = direction === "right" ? 1080 : direction === "up" ? 920 : 520;

        // Warm archival paper brush across drafting mat
        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: startFreq,
          freqEnd: endFreq,
          q: 0.65,
          durSec: 0.135,
          attackSec: 0.018,
          gainVal: effectiveVol * 0.52,
          pink: true,
        });

        // Crisp paper-edge stop + cushioned felt contact as card rests
        this.playNoiseBurst(ctx, t + 0.045, {
          filterType: "bandpass",
          freqStart: 1220,
          q: 0.85,
          durSec: 0.018,
          attackSec: 0.002,
          gainVal: effectiveVol * 0.34,
          pink: true,
        });
        this.playDampedBody(ctx, t + 0.048, 114, 52, 0.024, effectiveVol * 0.54);
        this.notify("cardSlide");
      },
      { queueIfSuspended: true, dedupeKey: `card-slide-${direction}`, ttlMs: 1600 }
    );
  }

  /**
   * Smooth aerodynamic dark air sweep for Phase 2 downward Logo glide.
   */
  public playElasticGlide(volumeInput: number = 0.11) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.13, volumeInput * 1.65) * this.masterVolume;

        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: 280,
          freqEnd: 720,
          q: 0.65,
          durSec: 0.3,
          attackSec: 0.06,
          gainVal: effectiveVol * 0.52,
          pink: true,
        });
        this.playDampedBody(ctx, t + 0.04, 82, 54, 0.08, effectiveVol * 0.32);
      },
      { queueIfSuspended: true, dedupeKey: "elastic-glide", ttlMs: 1400 }
    );
  }

  /**
   * Heavy rubber/stone dock thud + micro brushed click when Logo locks into Section 2.
   */
  public playLogoLock(volumeInput: number = 0.12) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.15, volumeInput * 1.75) * this.masterVolume;

        this.playDampedBody(ctx, t, 112, 48, 0.03, effectiveVol * 0.64);
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: 1420,
          q: 0.9,
          durSec: 0.01,
          attackSec: 0.001,
          gainVal: effectiveVol * 0.44,
          pink: true,
        });
      },
      { queueIfSuspended: true, dedupeKey: "logo-lock", ttlMs: 1400 }
    );
  }

  /**
   * Dry camera/print registration click when Observations 01..06 reveal on scroll.
   */
  public playObservationReveal(index: number = 0, volumeInput: number = 0.1) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastObsRevealTime < 55) return;
    this.lastObsRevealTime = now;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.12, volumeInput * 1.8) * this.masterVolume;
        const subtleStep = 1 + (index % 6) * 0.035;

        this.playDampedBody(ctx, t, 144 * subtleStep, 64, 0.018, effectiveVol * 0.58);
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: 1420 * subtleStep,
          q: 0.9,
          durSec: 0.011,
          attackSec: 0.001,
          gainVal: effectiveVol * 0.52,
          pink: true,
        });
        this.notify("observationReveal");
      },
      { queueIfSuspended: true, dedupeKey: `obs-${index}`, ttlMs: 1600 }
    );
  }

  /**
   * Architectural shutter/louver ripple for TileOverlay route transitions.
   */
  public playTileSweep(phase: "in" | "out", volumeInput: number = 0.1) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.11, volumeInput * 1.45) * this.masterVolume;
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
            gainVal: effectiveVol * 0.42,
            pink: true,
          });
          this.playDampedBody(ctx, start, 118, 56, 0.014, effectiveVol * 0.34);
        });
        this.notify(phase === "in" ? "tileIn" : "tileOut");
      },
      { queueIfSuspended: true, dedupeKey: `tile-${phase}`, ttlMs: 1200, forceCreate: true }
    );
  }

  /**
   * Dry cabinet slide + soft latch for opening drawers, menus, and modals.
   */
  public playDrawerOpen(volumeInput: number = 0.1) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.1, volumeInput * 1.35) * this.masterVolume;

        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: 420,
          freqEnd: 780,
          q: 0.65,
          durSec: 0.085,
          attackSec: 0.012,
          gainVal: effectiveVol * 0.42,
          pink: true,
        });
        this.playDampedBody(ctx, t + 0.005, 122, 58, 0.016, effectiveVol * 0.38);
      },
      { queueIfSuspended: true, dedupeKey: "drawer-open", ttlMs: 900, forceCreate: true }
    );
  }

  /**
   * Soft felt-damped closure for closing drawers, menus, and modals.
   */
  public playDrawerClose(volumeInput: number = 0.095) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.095, volumeInput * 1.35) * this.masterVolume;

        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: 640,
          freqEnd: 300,
          q: 0.65,
          durSec: 0.075,
          attackSec: 0.008,
          gainVal: effectiveVol * 0.38,
          pink: true,
        });
        this.playDampedBody(ctx, t + 0.025, 98, 48, 0.018, effectiveVol * 0.4);
      },
      { queueIfSuspended: true, dedupeKey: "drawer-close", ttlMs: 900, forceCreate: true }
    );
  }

  /**
   * Crisp physical hardware relay switch when toggling Dark vs Light mode.
   */
  public playThemeSwitch(toDark: boolean, volumeInput: number = 0.14) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.12, volumeInput) * this.masterVolume;

        this.playDampedBody(ctx, t, toDark ? 115 : 150, 54, 0.015, effectiveVol * 0.42);
        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: toDark ? 980 : 1650,
          q: 1.0,
          durSec: 0.008,
          gainVal: effectiveVol * 0.34,
          pink: true,
        });

        this.playDampedBody(ctx, t + 0.022, toDark ? 88 : 124, 48, 0.017, effectiveVol * 0.36);
        this.playNoiseBurst(ctx, t + 0.022, {
          filterType: "bandpass",
          freqStart: toDark ? 680 : 1280,
          q: 0.9,
          durSec: 0.009,
          gainVal: effectiveVol * 0.28,
          pink: true,
        });

        this.triggerDeviceHaptic(8);
      },
      { queueIfSuspended: true, dedupeKey: "theme-switch", ttlMs: 900, forceCreate: true }
    );
  }

  /**
   * Restrained studio ceramic tap for storefront toast alerts.
   */
  public playToast(tone: "neutral" | "accent" = "neutral", volumeInput: number = 0.095) {
    if (this.isMuted) return;
    if (Date.now() - this.lastCartAddTime < 250) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.09, volumeInput * 1.35) * this.masterVolume;

        this.playNoiseBurst(ctx, t, {
          filterType: "bandpass",
          freqStart: tone === "accent" ? 1350 : 1050,
          q: 0.9,
          durSec: 0.008,
          gainVal: effectiveVol * 0.34,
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
        gain.gain.linearRampToValueAtTime(effectiveVol * 0.26, t + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        osc.connect(gain);
        gain.connect(lp);
        osc.start(t);
        osc.stop(t + 0.12);
      },
      { queueIfSuspended: true, dedupeKey: "toast", ttlMs: 1200 }
    );
  }

  /**
   * Dry camera aperture detent tick when centering exhibition artifacts or slides.
   */
  public playFocusSnap(index: number = 0, _total: number = 6, volumeInput: number = 0.065) {
    if (this.isMuted) return;
    const now = Date.now();
    if (now - this.lastFocusSnapTime < 85) return;
    this.lastFocusSnapTime = now;

    this.runWithAudioContext((ctx) => {
      const t = ctx.currentTime;
      const subtleOffset = 1 + ((index % 5) - 2) * 0.025;
      const effectiveVol = Math.max(0.075, volumeInput * 1.55) * this.masterVolume;

      this.playDampedBody(ctx, t, 152 * subtleOffset, 72, 0.011, effectiveVol * 0.42);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1520 * subtleOffset,
        q: 1.0,
        durSec: 0.007,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.42,
        pink: true,
      });
    });
  }

  /**
   * Dry physical unlatch thump + soft paper release when removing items.
   */
  public playRemove(volumeInput: number = 0.11) {
    if (this.isMuted) return;
    this.lastHapticTriggerTime = Date.now();

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.11, volumeInput) * this.masterVolume;

        this.playDampedBody(ctx, t, 104, 46, 0.022, effectiveVol * 0.48);
        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: 620,
          freqEnd: 280,
          q: 0.7,
          durSec: 0.024,
          attackSec: 0.002,
          gainVal: effectiveVol * 0.34,
          pink: true,
        });
        this.triggerDeviceHaptic(8);
      },
      { queueIfSuspended: true, dedupeKey: "ui-remove", ttlMs: 900, forceCreate: true }
    );
  }

  /**
   * Deep restrained studio room-air swell for LoadingScreen exit.
   */
  public playPortalExpand(volumeInput: number = 0.11) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.12, volumeInput * 1.45) * this.masterVolume;

        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: 220,
          freqEnd: 560,
          q: 0.65,
          durSec: 0.34,
          attackSec: 0.06,
          gainVal: effectiveVol * 0.44,
          pink: true,
        });

        const sub = ctx.createOscillator();
        const gain = ctx.createGain();
        sub.type = "sine";
        sub.frequency.setValueAtTime(64, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(effectiveVol * 0.28, t + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
        sub.connect(gain);
        gain.connect(ctx.destination);
        sub.start(t);
        sub.stop(t + 0.38);
      },
      { queueIfSuspended: true, dedupeKey: "portal-expand", ttlMs: 2400 }
    );
  }

  // --- COMING SOON OVERLAY: ARCHITECTURAL SUB-AIR PORTAL ---
  public playComingSoonReveal(volumeInput: number = 0.18) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = volumeInput * this.masterVolume;

        const subOsc = ctx.createOscillator();
        const subGain = ctx.createGain();
        subOsc.type = "sine";
        subOsc.frequency.setValueAtTime(58, t);
        subGain.gain.setValueAtTime(0.001, t);
        subGain.gain.linearRampToValueAtTime(effectiveVol * 0.35, t + 0.1);
        subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        subOsc.connect(subGain);
        subGain.connect(ctx.destination);
        subOsc.start(t);
        subOsc.stop(t + 0.52);

        this.playNoiseBurst(ctx, t, {
          filterType: "lowpass",
          freqStart: 240,
          freqEnd: 620,
          q: 0.65,
          durSec: 0.42,
          attackSec: 0.09,
          gainVal: effectiveVol * 0.36,
          pink: true,
        });

        this.playClick(volumeInput * 0.6);
        this.notify("comingSoonReveal");
      },
      { queueIfSuspended: true, dedupeKey: "coming-soon-reveal", ttlMs: 2400 }
    );
  }

  // --- COMING SOON OVERLAY: DRY MECHANICAL LETTER STRIKE ---
  public playKineticLetterTick(index: number = 0, _total: number = 10, volumeInput: number = 0.08) {
    if (this.isMuted) return;

    this.runWithAudioContext((ctx) => {
      const t = ctx.currentTime;
      const jitter = 0.95 + (index % 4) * 0.03;
      const effectiveVol = Math.max(0.08, volumeInput * 1.4) * this.masterVolume;

      this.playDampedBody(ctx, t, 175 * jitter, 76, 0.011, effectiveVol * 0.5);
      this.playNoiseBurst(ctx, t, {
        filterType: "bandpass",
        freqStart: 1850 * jitter,
        q: 1.05,
        durSec: 0.008,
        attackSec: 0.001,
        gainVal: effectiveVol * 0.46,
        pink: true,
      });
    });
  }

  // --- COMING SOON OVERLAY: DARK MUSEUM HARMONIC RESOLVE ---
  public playComingSoonResolve(volumeInput: number = 0.16) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.14, volumeInput * 1.25) * this.masterVolume;

        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(460, t);
        lp.connect(ctx.destination);

        [146.83, 220.0].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, t + i * 0.03);

          gain.gain.setValueAtTime(0.001, t + i * 0.03);
          gain.gain.linearRampToValueAtTime(effectiveVol * 0.28, t + i * 0.03 + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36 + i * 0.04);

          osc.connect(gain);
          gain.connect(lp);
          osc.start(t + i * 0.03);
          osc.stop(t + 0.4 + i * 0.04);
        });
        this.notify("comingSoonResolve");
      },
      { queueIfSuspended: true, dedupeKey: "coming-soon-resolve", ttlMs: 1800 }
    );
  }

  // --- COMING SOON OVERLAY: DAMPED LATCH & AIR CLOSE ---
  public playComingSoonExit(volumeInput: number = 0.16) {
    if (this.isMuted) return;

    this.runWithAudioContext(
      (ctx) => {
        const t = ctx.currentTime;
        const effectiveVol = Math.max(0.14, volumeInput) * this.masterVolume;

        this.playClick(volumeInput * 0.7);
        this.playNoiseBurst(ctx, t + 0.02, {
          filterType: "lowpass",
          freqStart: 460,
          freqEnd: 180,
          q: 0.65,
          durSec: 0.18,
          attackSec: 0.02,
          gainVal: effectiveVol * 0.34,
          pink: true,
        });
        this.playDampedBody(ctx, t + 0.03, 82, 46, 0.026, effectiveVol * 0.42);
        this.notify("comingSoonExit");
      },
      { queueIfSuspended: true, dedupeKey: "coming-soon-exit", ttlMs: 1200, forceCreate: true }
    );
  }
}

export const soundManager = new TactileSoundManager();
