/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared hero entrance, exit, timing, and ambient idle animation library
 * used identically by both the Hero Studio preview and the live storefront Hero.
 */

import type { HeroHoverEffect, HeroTransitionDirection, HeroTransitionSpeed } from "../types";

export interface EntrancePresetMeta {
  id: HeroTransitionDirection;
  label: string;
  group: "Kinetic" | "Slide" | "Tilt" | "Flicker" | "Reveal";
}

export const ENTRANCE_PRESETS: EntrancePresetMeta[] = [
  // Kinetic Typography & Character FX
  { id: "scramble", label: "Scramble", group: "Kinetic" },
  { id: "scramble-reverse", label: "Decode R", group: "Kinetic" },
  { id: "tracking-collapse", label: "Track In", group: "Kinetic" },
  { id: "tracking-expand", label: "Track Out", group: "Kinetic" },
  { id: "typewriter", label: "Type", group: "Kinetic" },
  { id: "char-rise", label: "Glyph Up", group: "Kinetic" },
  { id: "flip-in", label: "Split Flip", group: "Kinetic" },
  { id: "slice-reveal", label: "Slice", group: "Kinetic" },
  // Slide
  { id: "bottom", label: "Up", group: "Slide" },
  { id: "top", label: "Down", group: "Slide" },
  { id: "left", label: "Left", group: "Slide" },
  { id: "right", label: "Right", group: "Slide" },
  // Tilt & Dynamic
  { id: "tilt-left", label: "Tilt L", group: "Tilt" },
  { id: "tilt-right", label: "Tilt R", group: "Tilt" },
  { id: "tilt-top-left", label: "Drop L", group: "Tilt" },
  { id: "tilt-top-right", label: "Drop R", group: "Tilt" },
  { id: "skew-slide", label: "Whip", group: "Tilt" },
  { id: "spin-in", label: "Spin", group: "Tilt" },
  // Flicker & Impact
  { id: "flicker", label: "Flicker", group: "Flicker" },
  { id: "flicker-slide", label: "Flicker Up", group: "Flicker" },
  { id: "glitch", label: "Glitch", group: "Flicker" },
  { id: "flash", label: "Flash", group: "Flicker" },
  // Reveal & Focus
  { id: "blur-in", label: "Blur In", group: "Reveal" },
  { id: "wipe-up", label: "Wipe Up", group: "Reveal" },
  { id: "wipe-left", label: "Wipe Side", group: "Reveal" },
  { id: "scale", label: "Zoom", group: "Reveal" },
  { id: "slam", label: "Slam", group: "Reveal" },
  { id: "fade", label: "Fade", group: "Reveal" },
];

export const SPEED_PRESETS: { id: HeroTransitionSpeed; label: string; hint: string }[] = [
  { id: "instant", label: "Snap", hint: "0.2s" },
  { id: "snappy", label: "Snappy", hint: "0.45s" },
  { id: "spring", label: "Spring", hint: "bounce" },
  { id: "smooth", label: "Smooth", hint: "0.85s" },
  { id: "dramatic", label: "Slow", hint: "1.35s" },
  { id: "cinematic", label: "Cinema", hint: "2.1s" },
];

export const IDLE_PRESETS: { id: HeroHoverEffect; label: string }[] = [
  { id: "none", label: "Static" },
  { id: "float", label: "Float" },
  { id: "tilt", label: "Hover Tilt" },
  { id: "pulse", label: "Breathe" },
  { id: "flicker", label: "Flicker" },
  { id: "sway", label: "Sway" },
  { id: "jitter", label: "Glitch" },
  { id: "bounce", label: "Bounce" },
  { id: "drift", label: "Drift" },
  { id: "heartbeat", label: "Heartbeat" },
  { id: "scramble-pulse", label: "Decode Loop" },
  { id: "tracking-breathe", label: "Track Drift" },
  { id: "spin", label: "Spin" },
];

export const DELAY_QUICK_OPTIONS = [0, 0.2, 0.5, 0.9, 1.4, 2.0];

export function getHeroSpeedDurationSeconds(speed: HeroTransitionSpeed = "smooth"): number {
  switch (speed) {
    case "instant":
      return 0.32;
    case "snappy":
      return 0.58;
    case "spring":
      return 0.85;
    case "smooth":
      return 1.05;
    case "dramatic":
      return 1.55;
    case "cinematic":
      return 2.3;
    default:
      return 1.0;
  }
}

const KEYFRAMED_DIRECTIONS = new Set<HeroTransitionDirection>([
  "flicker",
  "flicker-slide",
  "glitch",
  "flash",
  "slice-reveal",
]);

/** Entrance presets driven directly on the characters/spacing inside HeroAnimatedText */
export const TEXT_KINETIC_DIRECTIONS = new Set<HeroTransitionDirection>([
  "scramble",
  "scramble-reverse",
  "tracking-collapse",
  "tracking-expand",
  "typewriter",
  "char-rise",
]);

/**
 * Initial motion state before an element enters the stage.
 */
export function getHeroEntranceInitial(dir: HeroTransitionDirection = "fade"): Record<string, any> {
  switch (dir) {
    case "bottom":
      return { y: 180, opacity: 0, scale: 0.96 };
    case "top":
      return { y: -180, opacity: 0, scale: 0.96 };
    case "left":
      return { x: -220, opacity: 0, scale: 0.96 };
    case "right":
      return { x: 220, opacity: 0, scale: 0.96 };
    case "tilt-left":
      return { x: -160, y: 120, rotate: -18, opacity: 0, scale: 0.94 };
    case "tilt-right":
      return { x: 160, y: 120, rotate: 18, opacity: 0, scale: 0.94 };
    case "tilt-top-left":
      return { x: -140, y: -140, rotate: -14, opacity: 0, scale: 0.94 };
    case "tilt-top-right":
      return { x: 140, y: -140, rotate: 14, opacity: 0, scale: 0.94 };
    case "spin-in":
      return { rotate: -75, scale: 0.45, opacity: 0 };
    case "skew-slide":
      return { x: -200, skewX: -26, opacity: 0 };
    case "flicker":
      return { opacity: 0 };
    case "flicker-slide":
      return { y: 90, opacity: 0 };
    case "glitch":
      return { x: -18, opacity: 0, skewX: -10 };
    case "flash":
      return { scale: 1.09, opacity: 0 };
    case "scramble":
    case "scramble-reverse":
    case "typewriter":
      return { opacity: 0.01 };
    case "tracking-collapse":
      return { opacity: 0, filter: "blur(6px)", scale: 1.03 };
    case "tracking-expand":
      return { opacity: 0, filter: "blur(4px)", scale: 0.95 };
    case "char-rise":
      return { opacity: 1 };
    case "flip-in":
      return { opacity: 0, rotateX: -88, y: 24, transformPerspective: 900 };
    case "slice-reveal":
      return { opacity: 0, clipPath: "inset(0% 0% 100% 0%)", x: -16 };
    case "blur-in":
      return { opacity: 0, scale: 1.04, filter: "blur(18px)" };
    case "wipe-up":
      return { opacity: 1, clipPath: "inset(100% 0% 0% 0%)" };
    case "wipe-left":
      return { opacity: 1, clipPath: "inset(0% 100% 0% 0%)" };
    case "scale":
      return { scale: 0.35, opacity: 0 };
    case "slam":
      return { scale: 1.75, opacity: 0, filter: "blur(8px)" };
    case "fade":
    default:
      return { opacity: 0, scale: 0.98 };
  }
}

/**
 * Target (settled) animation state for entrance — includes multi-frame flicker
 * and glitch sequences so they strobe cleanly on load and replay.
 */
export function getHeroEntranceAnimate(
  dir: HeroTransitionDirection = "fade",
  targetOpacity: number = 1
): Record<string, any> {
  const o = Math.max(0, Math.min(1, targetOpacity));
  switch (dir) {
    case "flicker":
      return {
        opacity: [0, o, o * 0.12, o * 0.92, o * 0.18, o * 0.98, o * 0.4, o],
      };
    case "flicker-slide":
      return {
        y: [90, 28, 12, 0],
        opacity: [0, o * 0.95, o * 0.15, o, o * 0.25, o],
      };
    case "glitch":
      return {
        x: [-18, 14, -10, 8, -4, 3, 0],
        skewX: [-10, 8, -6, 4, 0, 0, 0],
        opacity: [0, o, o * 0.2, o * 0.95, o * 0.35, o, o],
      };
    case "flash":
      return {
        scale: [1.09, 0.98, 1.03, 1],
        opacity: [0, o, o * 0.25, o],
      };
    case "scramble":
    case "scramble-reverse":
    case "typewriter":
      return { opacity: o };
    case "tracking-collapse":
    case "tracking-expand":
      return { opacity: o, filter: "blur(0px)", scale: 1 };
    case "char-rise":
      return { opacity: o };
    case "flip-in":
      return { opacity: o, rotateX: 0, y: 0, transformPerspective: 900 };
    case "slice-reveal":
      return {
        opacity: [0, o, o, o],
        x: [-16, 12, -5, 0],
        clipPath: [
          "inset(42% 0% 42% 0%)",
          "inset(18% 0% 18% 0%)",
          "inset(5% 0% 5% 0%)",
          "inset(0% 0% 0% 0%)",
        ],
      };
    case "blur-in":
      return { opacity: o, scale: 1, filter: "blur(0px)" };
    case "slam":
      return { opacity: o, scale: 1, filter: "blur(0px)" };
    case "wipe-up":
    case "wipe-left":
      return { opacity: o, clipPath: "inset(0% 0% 0% 0%)" };
    case "skew-slide":
      return { x: 0, skewX: 0, opacity: o };
    case "tilt-left":
    case "tilt-right":
    case "tilt-top-left":
    case "tilt-top-right":
    case "spin-in":
      return { x: 0, y: 0, rotate: 0, scale: 1, opacity: o };
    default:
      return { x: 0, y: 0, scale: 1, opacity: o };
  }
}

/**
 * Exit state matching the element's entrance direction (used by slideshows).
 */
export function getHeroEntranceExit(dir: HeroTransitionDirection = "fade"): Record<string, any> {
  switch (dir) {
    case "bottom":
      return { y: 120, opacity: 0, scale: 0.96 };
    case "top":
      return { y: -120, opacity: 0, scale: 0.96 };
    case "left":
      return { x: -160, opacity: 0, scale: 0.96 };
    case "right":
      return { x: 160, opacity: 0, scale: 0.96 };
    case "tilt-left":
      return { x: -120, y: 80, rotate: -12, opacity: 0 };
    case "tilt-right":
      return { x: 120, y: 80, rotate: 12, opacity: 0 };
    case "tilt-top-left":
      return { x: -110, y: -80, rotate: -10, opacity: 0 };
    case "tilt-top-right":
      return { x: 110, y: -80, rotate: 10, opacity: 0 };
    case "spin-in":
      return { rotate: 45, scale: 0.6, opacity: 0 };
    case "skew-slide":
      return { x: 140, skewX: 20, opacity: 0 };
    case "flip-in":
      return { opacity: 0, rotateX: 85, transformPerspective: 900 };
    case "slice-reveal":
      return { opacity: 0, clipPath: "inset(45% 0% 45% 0%)", x: 14 };
    case "tracking-collapse":
    case "tracking-expand":
      return { opacity: 0, filter: "blur(6px)" };
    case "blur-in":
      return { opacity: 0, filter: "blur(14px)" };
    case "wipe-up":
      return { opacity: 0, clipPath: "inset(0% 0% 100% 0%)" };
    case "wipe-left":
      return { opacity: 0, clipPath: "inset(0% 0% 0% 100%)" };
    case "scale":
    case "slam":
      return { scale: 0.82, opacity: 0 };
    case "scramble":
    case "scramble-reverse":
    case "typewriter":
    case "char-rise":
    case "flicker":
    case "flicker-slide":
    case "glitch":
    case "flash":
    case "fade":
    default:
      return { opacity: 0, scale: 0.98 };
  }
}

/**
 * Computes the Framer Motion transition object respecting BOTH speed preset and entry delay.
 * Note: keyframed sequences (flicker / glitch / flash) use tween easing so Framer Motion
 * plays every strobe keyframe cleanly rather than rejecting spring keyframes.
 */
export function getHeroEntranceTransition(
  speed: HeroTransitionSpeed = "smooth",
  delay: number = 0,
  dir: HeroTransitionDirection = "fade"
): Record<string, any> {
  const safeDelay = Math.max(0, Math.min(5, Number.isFinite(delay) ? delay : 0));
  const isKeyframed = KEYFRAMED_DIRECTIONS.has(dir);

  const durationBySpeed: Record<HeroTransitionSpeed, number> = {
    instant: 0.24,
    snappy: 0.48,
    spring: 0.72,
    smooth: 0.88,
    dramatic: 1.35,
    cinematic: 2.1,
  };

  if (isKeyframed) {
    const baseDur = durationBySpeed[speed] ?? 0.75;
    if (dir === "flicker") {
      return {
        duration: Math.max(0.42, baseDur),
        delay: safeDelay,
        times: [0, 0.12, 0.22, 0.42, 0.56, 0.72, 0.84, 1],
        ease: "linear",
      };
    }
    if (dir === "flicker-slide") {
      return {
        duration: Math.max(0.55, baseDur),
        delay: safeDelay,
        times: [0, 0.2, 0.36, 0.58, 0.76, 1],
        ease: [0.16, 1, 0.3, 1] as const,
      };
    }
    if (dir === "glitch") {
      return {
        duration: Math.max(0.45, Math.min(1.4, baseDur)),
        delay: safeDelay,
        times: [0, 0.14, 0.28, 0.44, 0.62, 0.82, 1],
        ease: "linear",
      };
    }
    if (dir === "slice-reveal") {
      return {
        duration: Math.max(0.45, baseDur),
        delay: safeDelay,
        times: [0, 0.28, 0.62, 1],
        ease: [0.16, 1, 0.3, 1] as const,
      };
    }
    return {
      duration: Math.max(0.35, baseDur * 0.85),
      delay: safeDelay,
      times: [0, 0.25, 0.55, 1],
      ease: [0.16, 1, 0.3, 1] as const,
    };
  }

  if (TEXT_KINETIC_DIRECTIONS.has(dir)) {
    // Keep outer container fast & crisp while HeroAnimatedText handles the full kinetic sequence
    if (dir === "tracking-collapse" || dir === "tracking-expand") {
      return {
        duration: Math.max(0.35, durationBySpeed[speed] ?? 0.88),
        ease: [0.16, 1, 0.3, 1] as const,
        delay: safeDelay,
      };
    }
    return { duration: 0.12, ease: "linear", delay: safeDelay };
  }

  switch (speed) {
    case "instant":
      return { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay };
    case "snappy":
      return { duration: 0.45, ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay };
    case "smooth":
      return { duration: 0.85, ease: [0.25, 0.1, 0.25, 1] as const, delay: safeDelay };
    case "dramatic":
      return { duration: 1.35, ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay };
    case "cinematic":
      return { duration: 2.1, ease: [0.22, 1, 0.36, 1] as const, delay: safeDelay };
    case "spring":
    default:
      return { type: "spring" as const, stiffness: 300, damping: 22, delay: safeDelay };
  }
}

/**
 * Returns animate + transition props for continuous idle / ambient effects.
 */
export function getHeroIdleMotion(
  effect: HeroHoverEffect | undefined,
  disabled: boolean,
  baseExtraRotate?: number
): { animate: Record<string, any>; transition: Record<string, any> } {
  const rotExtra = baseExtraRotate ? { rotate: baseExtraRotate } : {};
  if (disabled || !effect || effect === "none" || effect === "tilt") {
    return { animate: rotExtra, transition: { duration: 0.2 } };
  }

  switch (effect) {
    case "float":
      return {
        animate: { y: [0, -10, 0], ...rotExtra },
        transition: { repeat: Infinity, duration: 3.4, ease: "easeInOut" },
      };
    case "pulse":
      return {
        animate: { scale: [1, 1.035, 1], ...rotExtra },
        transition: { repeat: Infinity, duration: 2.5, ease: "easeInOut" },
      };
    case "flicker":
      return {
        animate: { opacity: [1, 1, 0.32, 1, 0.85, 0.18, 1, 1], ...rotExtra },
        transition: {
          repeat: Infinity,
          duration: 3.8,
          times: [0, 0.42, 0.45, 0.49, 0.72, 0.74, 0.78, 1],
          ease: "linear",
        },
      };
    case "sway":
      return {
        animate: {
          rotate: baseExtraRotate
            ? [baseExtraRotate - 4, baseExtraRotate + 4, baseExtraRotate - 4]
            : [-4, 4, -4],
        },
        transition: { repeat: Infinity, duration: 4.2, ease: "easeInOut" },
      };
    case "jitter":
      return {
        animate: {
          x: [0, 0, -4, 4, -2, 0, 0],
          opacity: [1, 1, 0.65, 1, 0.8, 1, 1],
          ...rotExtra,
        },
        transition: {
          repeat: Infinity,
          duration: 3.2,
          times: [0, 0.76, 0.79, 0.82, 0.85, 0.88, 1],
          ease: "linear",
        },
      };
    case "bounce":
      return {
        animate: { y: [0, -14, 0, -6, 0], ...rotExtra },
        transition: {
          repeat: Infinity,
          duration: 2.1,
          times: [0, 0.32, 0.56, 0.74, 1],
          ease: "easeInOut",
        },
      };
    case "drift":
      return {
        animate: { x: [-12, 12, -12], ...rotExtra },
        transition: { repeat: Infinity, duration: 6.0, ease: "easeInOut" },
      };
    case "heartbeat":
      return {
        animate: { scale: [1, 1.07, 1, 1.05, 1, 1], ...rotExtra },
        transition: {
          repeat: Infinity,
          duration: 2.2,
          times: [0, 0.14, 0.28, 0.42, 0.58, 1],
          ease: "easeInOut",
        },
      };
    case "spin":
      return {
        animate: { rotate: [0, 360] },
        transition: { repeat: Infinity, duration: 18, ease: "linear" },
      };
    case "scramble-pulse":
      // Character glitching handled directly inside HeroAnimatedText; subtle micro-shift for graphics
      return {
        animate: { opacity: [1, 1, 0.88, 1, 1], ...rotExtra },
        transition: {
          repeat: Infinity,
          duration: 3.6,
          times: [0, 0.72, 0.75, 0.8, 1],
          ease: "linear",
        },
      };
    case "tracking-breathe":
      return {
        animate: { scaleX: [1, 1.025, 1], ...rotExtra },
        transition: { repeat: Infinity, duration: 4.5, ease: "easeInOut" },
      };
    default:
      return { animate: rotExtra, transition: { duration: 0.2 } };
  }
}
