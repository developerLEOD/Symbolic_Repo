import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import type {
  HeroHoverEffect,
  HeroTransitionCurve,
  HeroTransitionDirection,
  HeroTransitionSpeed,
} from "../types";
import {
  evalCubicBezier,
  getHeroBezier,
  getHeroSpeedDurationSeconds,
} from "../lib/heroAnimations";
import { soundManager } from "../lib/soundEffects";

const SCRAMBLE_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*/+-_=[]";
const EASE_OUT_EXPO = (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

function randomGlyph(): string {
  return SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)];
}

/** Deterministic shuffled index order so decode-reverse looks organic and intentional */
function buildShuffledIndices(length: number): number[] {
  const arr = Array.from({ length }, (_, i) => i);
  let seed = length * 9301 + 49297;
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 9301 + 49297) % 233280;
    const j = Math.floor((seed / 233280) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface HeroAnimatedTextProps {
  text: string;
  direction?: HeroTransitionDirection;
  pairedDirection?: HeroTransitionDirection;
  speed?: HeroTransitionSpeed;
  curve?: HeroTransitionCurve;
  customBezier?: [number, number, number, number];
  customDuration?: number;
  delay?: number;
  hoverEffect?: HeroHoverEffect;
  disableIdle?: boolean;
  fontSize: number;
  targetLetterSpacing: number;
  baseFontWeight?: number | string;
  targetFontWeight?: number;
  paused?: boolean;
}

export default function HeroAnimatedText({
  text,
  direction = "fade",
  pairedDirection,
  speed = "smooth",
  curve = "auto",
  customBezier,
  customDuration,
  delay = 0,
  hoverEffect = "none",
  disableIdle = false,
  fontSize,
  targetLetterSpacing,
  baseFontWeight = 900,
  targetFontWeight,
  paused = false,
}: HeroAnimatedTextProps) {
  const safeDelayMs = Math.max(0, Math.min(5000, (Number.isFinite(delay) ? delay : 0) * 1000));
  const durationSec = getHeroSpeedDurationSeconds(speed, customDuration);
  const durationMs = durationSec * 1000;

  const hasDir = (target: HeroTransitionDirection) =>
    direction === target || pairedDirection === target;

  const isScrambledResolution = hasDir("scrambled-resolution");
  const isScrambleReverse = hasDir("scramble-reverse");
  const isScramble = hasDir("scramble") || isScrambleReverse || isScrambledResolution;
  const isTypewriter = hasDir("typewriter");
  const isTrackingCollapse = hasDir("tracking-collapse");
  const isTrackingExpand = hasDir("tracking-expand");
  const isCharRise = hasDir("char-rise");
  const isWeightRise = hasDir("weight-rise");
  const isWeightLoop = !disableIdle && hoverEffect === "weight-pulse";

  const resolvedTargetWeight = useMemo(() => {
    const raw =
      typeof targetFontWeight === "number" && Number.isFinite(targetFontWeight)
        ? targetFontWeight
        : Number(baseFontWeight || 900);
    return Math.max(300, Math.min(950, Number.isFinite(raw) ? raw : 900));
  }, [targetFontWeight, baseFontWeight]);

  const [displayText, setDisplayText] = useState<string>(() => {
    if (isTypewriter) return "";
    if (isScramble) {
      return text.replace(/[^\s\n]/g, () => randomGlyph());
    }
    return text;
  });
  const [showCursor, setShowCursor] = useState<boolean>(isTypewriter);
  const [animatedSpacing, setAnimatedSpacing] = useState<number | null>(() => {
    if (isTrackingCollapse) return targetLetterSpacing + Math.max(24, fontSize * 0.36);
    if (isTrackingExpand) return targetLetterSpacing - Math.max(12, fontSize * 0.16);
    return null;
  });

  const [animatedWeight, setAnimatedWeight] = useState<number | null>(() =>
    isWeightRise || isWeightLoop ? 300 : null
  );

  const shuffledOrder = useMemo(() => buildShuffledIndices(text.length), [text.length]);
  const entranceDoneRef = useRef<boolean>(false);

  // Scramble / Typewriter / Tracking / Weight-Rise entrance engine
  useEffect(() => {
    entranceDoneRef.current = false;

    const isIdleScrambledLoop = !disableIdle && hoverEffect === "scrambled-resolution";

    const hasActiveTextEntrance =
      (isScramble && !isIdleScrambledLoop) ||
      isTypewriter ||
      isTrackingCollapse ||
      isTrackingExpand ||
      (isWeightRise && !isWeightLoop);

    if (!hasActiveTextEntrance) {
      setDisplayText(text);
      setAnimatedSpacing(null);
      if (!isWeightLoop) setAnimatedWeight(null);
      setShowCursor(false);
      entranceDoneRef.current = true;
      return;
    }

    let rafId = 0;
    let startTimer = 0;
    let cursorHideTimer = 0;
    let lastScrambleTick = 0;
    let cancelled = false;

    const startSpacing = isTrackingCollapse
      ? targetLetterSpacing + Math.max(24, fontSize * 0.36)
      : targetLetterSpacing - Math.max(12, fontSize * 0.16);

    if (isTypewriter) {
      setDisplayText("");
      setShowCursor(!paused);
    } else if (isScramble) {
      setDisplayText(text.replace(/[^\s\n]/g, () => randomGlyph()));
      setShowCursor(false);
    } else if (isWeightRise) {
      setDisplayText(text);
      setShowCursor(false);
      setAnimatedWeight(300);
    } else {
      setDisplayText(text);
      setShowCursor(false);
      setAnimatedSpacing(startSpacing);
    }

    if (paused) {
      return;
    }

    const effectiveCurve: HeroTransitionCurve =
      curve && curve !== "auto"
        ? curve
        : isWeightRise
          ? "ease-in-out"
          : "expo-out";

    const startSequence = () => {
      if (cancelled) return;
      const t0 = performance.now();
      let lastShownCount = 0;
      let lastSettledCount = 0;

      if (isTrackingCollapse || isTrackingExpand) {
        soundManager.playTrackingSweep(isTrackingCollapse ? "collapse" : "expand");
      }

      const step = (now: number) => {
        if (cancelled) return;
        const elapsed = now - t0;
        const effectiveDurationMs = isScrambledResolution
          ? Math.max(650, durationMs)
          : Math.max(180, durationMs);
        const rawProgress = Math.min(1, elapsed / effectiveDurationMs);
        const curvedProgress = evalCubicBezier(effectiveCurve, rawProgress, customBezier);

        if (isScramble) {
          // Throttle glyph swaps to ~26fps for crisp brutalist readout feel
          if (now - lastScrambleTick > 36 || rawProgress >= 1) {
            lastScrambleTick = now;
            // For scrambled-resolution, scramble ALL chars for the first 18%, then lock evenly left-to-right
            const decodeRatio = isScrambledResolution
              ? Math.max(0, Math.min(1, (rawProgress - 0.18) / 0.78))
              : curve && curve !== "auto"
                ? Math.max(0, Math.min(1, curvedProgress))
                : EASE_OUT_EXPO(rawProgress);
            const settledCount = Math.floor(decodeRatio * text.length);
            if (settledCount > lastSettledCount) {
              lastSettledCount = settledCount;
              soundManager.playScrambleTick(settledCount, text.length);
            }

            if (isScrambleReverse) {
              const revealed = new Set(shuffledOrder.slice(0, settledCount));
              let next = "";
              for (let i = 0; i < text.length; i++) {
                const ch = text[i];
                if (ch === " " || ch === "\n" || revealed.has(i) || rawProgress >= 1) {
                  next += ch;
                } else {
                  next += randomGlyph();
                }
              }
              setDisplayText(next);
            } else {
              let next = "";
              for (let i = 0; i < text.length; i++) {
                const ch = text[i];
                if (ch === " " || ch === "\n" || i < settledCount || rawProgress >= 1) {
                  next += ch;
                } else {
                  next += randomGlyph();
                }
              }
              setDisplayText(next);
            }
          }
        } else if (isTypewriter) {
          const prog = curve && curve !== "auto" ? Math.max(0, Math.min(1, curvedProgress)) : rawProgress;
          const shown = Math.floor(prog * text.length);
          if (shown > lastShownCount) {
            const newlyTyped = text[shown - 1];
            lastShownCount = shown;
            if (newlyTyped && newlyTyped !== " " && newlyTyped !== "\n") {
              soundManager.playTextTypeTick(shown, text.length);
            }
          }
          setDisplayText(text.slice(0, shown));
        }

        if (isTrackingCollapse || isTrackingExpand) {
          const eased = curve && curve !== "auto" ? curvedProgress : EASE_OUT_EXPO(rawProgress);
          const current = startSpacing + (targetLetterSpacing - startSpacing) * eased;
          setAnimatedSpacing(current);
        }
        if (isWeightRise) {
          const nextW = 300 + (resolvedTargetWeight - 300) * curvedProgress;
          setAnimatedWeight(nextW);
        }

        if (rawProgress < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          entranceDoneRef.current = true;
          soundManager.playTextSettle(0.055);
          setDisplayText(text);
          if (isTrackingCollapse || isTrackingExpand) {
            setAnimatedSpacing(null);
          }
          if (isWeightRise) {
            setAnimatedWeight(resolvedTargetWeight);
          }
          if (isTypewriter) {
            cursorHideTimer = window.setTimeout(() => {
              if (!cancelled) setShowCursor(false);
            }, 650);
          }
        }
      };

      rafId = requestAnimationFrame(step);
    };

    startTimer = window.setTimeout(startSequence, safeDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      window.clearTimeout(cursorHideTimer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    text,
    direction,
    pairedDirection,
    durationMs,
    safeDelayMs,
    fontSize,
    targetLetterSpacing,
    isScramble,
    isScrambleReverse,
    isScrambledResolution,
    isTypewriter,
    isTrackingCollapse,
    isTrackingExpand,
    isWeightRise,
    isWeightLoop,
    resolvedTargetWeight,
    shuffledOrder,
    hoverEffect,
    disableIdle,
    curve,
    customBezier,
    paused,
  ]);

  // Ambient idle scramble pulse — briefly flickers 1–3 random characters back to decoded state
  useEffect(() => {
    if (paused || disableIdle || hoverEffect !== "scramble-pulse") return;
    let active = true;
    let burstTimer = 0;
    let resetTimer = 0;

    const triggerBurst = () => {
      if (!active || !entranceDoneRef.current) return;
      const nonSpaceIndices: number[] = [];
      for (let i = 0; i < text.length; i++) {
        if (text[i] !== " " && text[i] !== "\n") nonSpaceIndices.push(i);
      }
      if (nonSpaceIndices.length === 0) return;

      const swapCount = Math.min(3, Math.max(1, Math.floor(nonSpaceIndices.length * 0.25)));
      let frames = 0;

      const runFrame = () => {
        if (!active) return;
        if (frames >= 5) {
          setDisplayText(text);
          return;
        }
        frames += 1;
        const chosen = new Set<number>();
        for (let k = 0; k < swapCount; k++) {
          chosen.add(nonSpaceIndices[Math.floor(Math.random() * nonSpaceIndices.length)]);
        }
        let next = "";
        for (let i = 0; i < text.length; i++) {
          next += chosen.has(i) ? randomGlyph() : text[i];
        }
        setDisplayText(next);
        resetTimer = window.setTimeout(runFrame, 65);
      };

      runFrame();
    };

    const schedule = () => {
      burstTimer = window.setTimeout(() => {
        triggerBurst();
        schedule();
      }, 2800 + Math.random() * 2200);
    };

    schedule();
    return () => {
      active = false;
      window.clearTimeout(burstTimer);
      window.clearTimeout(resetTimer);
    };
  }, [text, hoverEffect, disableIdle, paused]);

  // Ambient idle Scrambled Character Resolution (2.90s loop synchronized in phase with Framer Motion)
  useEffect(() => {
    if (paused || disableIdle || hoverEffect !== "scrambled-resolution") return;
    let active = true;
    let rafId = 0;
    let lastSwap = 0;
    let settledThisCycle = false;
    const cycleMs = 2900;
    const t0 = performance.now();

    const step = (now: number) => {
      if (!active) return;
      const phase = ((now - t0) % cycleMs) / cycleMs;

      if (phase < 0.36) {
        settledThisCycle = false;
        if (now - lastSwap > 38) {
          lastSwap = now;
          // Keep all chars scrambled across 0 -> 10%, then resolve cleanly letter-by-letter across 10% -> 36%
          const resolveP = Math.max(0, Math.min(1, (phase - 0.1) / 0.26));
          const resolvedCount = Math.floor(resolveP * text.length);
          let next = "";
          for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (ch === " " || ch === "\n" || i < resolvedCount) {
              next += ch;
            } else {
              next += randomGlyph();
            }
          }
          setDisplayText(next);
        }
      } else if (!settledThisCycle) {
        settledThisCycle = true;
        setDisplayText(text);
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      setDisplayText(text);
    };
  }, [text, hoverEffect, disableIdle, paused]);

  // Ambient idle font-weight pulse (Thin 300 <-> Target Weight respecting curve & speed)
  useEffect(() => {
    if (paused || !isWeightLoop) return;
    let active = true;
    let rafId = 0;
    const cycleMs = Math.max(1800, durationMs * 2.2);
    const loopCurve: HeroTransitionCurve =
      curve && curve !== "auto" ? curve : "ease-in-out";
    const t0 = performance.now();

    const tick = (now: number) => {
      if (!active) return;
      const phase = ((now - t0) % cycleMs) / cycleMs;
      const u = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
      const eased = evalCubicBezier(loopCurve, u, customBezier);
      setAnimatedWeight(300 + (resolvedTargetWeight - 300) * eased);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
    };
  }, [isWeightLoop, durationMs, curve, customBezier, resolvedTargetWeight, paused]);

  // Ambient idle tracking breathe
  useEffect(() => {
    if (paused || disableIdle || hoverEffect !== "tracking-breathe") {
      if (!isTrackingCollapse && !isTrackingExpand) setAnimatedSpacing(null);
      return;
    }

    let rafId = 0;
    let active = true;
    const delta = Math.max(4, fontSize * 0.055);
    const t0 = performance.now();

    const tick = (now: number) => {
      if (!active) return;
      if (entranceDoneRef.current) {
        const wave = Math.sin(((now - t0) / 4200) * Math.PI * 2);
        setAnimatedSpacing(targetLetterSpacing + wave * delta);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
    };
  }, [hoverEffect, disableIdle, fontSize, targetLetterSpacing, isTrackingCollapse, isTrackingExpand, paused]);

  // Subtle cascading chime for char-rise reveal
  useEffect(() => {
    if (!isCharRise || paused) return;
    const totalChars = Math.max(1, text.replace(/\n/g, "").length);
    const staggerStep = Math.min(0.06, Math.max(0.018, (durationSec * 0.55) / totalChars));
    const stepStride = Math.max(1, Math.ceil(totalChars / 7));
    const timers: number[] = [];

    for (let i = 0; i < totalChars; i += stepStride) {
      const id = window.setTimeout(() => {
        soundManager.playCharRiseTick(i, totalChars);
      }, safeDelayMs + i * staggerStep * 1000);
      timers.push(id);
    }

    const settleId = window.setTimeout(() => {
      soundManager.playTextSettle(0.05);
    }, safeDelayMs + totalChars * staggerStep * 1000 + 180);
    timers.push(settleId);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [isCharRise, text, durationSec, safeDelayMs, paused]);

  const weightStrokePx =
    animatedWeight !== null
      ? Math.max(0, (animatedWeight - 300) / 100) * Math.max(0.35, fontSize * 0.0085)
      : null;

  const spanStyle: React.CSSProperties | undefined =
    animatedSpacing !== null || weightStrokePx !== null
      ? {
          ...(animatedSpacing !== null ? { letterSpacing: `${animatedSpacing}px` } : {}),
          ...(weightStrokePx !== null
            ? {
                fontWeight: 300,
                paintOrder: "stroke fill",
                WebkitTextStrokeColor: "currentColor",
                WebkitTextStrokeWidth: `${weightStrokePx.toFixed(3)}px`,
              }
            : {}),
        }
      : undefined;

  // Per-character masked slide-up ("char-rise"), compatible with paired weight/tracking
  if (isCharRise) {
    const lines = text.split("\n");
    const totalChars = Math.max(1, text.replace(/\n/g, "").length);
    const staggerStep = Math.min(0.06, Math.max(0.018, (durationSec * 0.55) / totalChars));
    const charEase =
      curve && curve !== "auto"
        ? getHeroBezier(curve, customBezier)
        : ([0.16, 1, 0.3, 1] as const);
    let globalIdx = 0;

    return (
      <span className="inline-block" style={spanStyle}>
        {lines.map((line, lineIdx) => (
          <React.Fragment key={lineIdx}>
            {Array.from(line).map((char, charIdx) => {
              const idx = globalIdx++;
              return (
                <span
                  key={`${lineIdx}-${charIdx}`}
                  className="inline-block overflow-hidden align-top"
                  style={{ lineHeight: "inherit" }}
                >
                  <motion.span
                    className="inline-block"
                    initial={{ y: "108%", opacity: 0, rotate: 6 }}
                    animate={
                      paused
                        ? { y: "108%", opacity: 0, rotate: 6 }
                        : { y: "0%", opacity: 1, rotate: 0 }
                    }
                    transition={
                      paused
                        ? { duration: 0 }
                        : {
                            duration: Math.max(0.32, durationSec * 0.6),
                            delay: safeDelayMs / 1000 + idx * staggerStep,
                            ease: charEase,
                          }
                    }
                  >
                    {char === " " ? "\u00A0" : char}
                  </motion.span>
                </span>
              );
            })}
            {lineIdx < lines.length - 1 && <br />}
          </React.Fragment>
        ))}
      </span>
    );
  }

  return (
    <span className="inline" style={spanStyle}>
      {displayText}
      {isTypewriter && showCursor && (
        <span
          aria-hidden="true"
          className="inline-block ml-[0.06em] w-[0.5em] h-[0.82em] bg-brand-accent align-baseline animate-pulse"
        />
      )}
    </span>
  );
}
