/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared hero entrance, exit, timing, and ambient idle animation library
 * used identically by both the Hero Studio preview and the live storefront Hero.
 */

import type {
  HeroHoverEffect,
  HeroTransitionCurve,
  HeroTransitionDirection,
  HeroTransitionSpeed,
} from "../types";

export interface EntrancePresetMeta {
  id: HeroTransitionDirection;
  label: string;
  group: "Kinetic" | "Slide" | "Tilt" | "Flicker" | "Reveal";
}

export const ENTRANCE_PRESETS: EntrancePresetMeta[] = [
  // Kinetic Typography & Character FX
  { id: "weight-rise", label: "Weight Up", group: "Kinetic" },
  { id: "scramble", label: "Scramble", group: "Kinetic" },
  { id: "scramble-reverse", label: "Decode R", group: "Kinetic" },
  { id: "scrambled-resolution", label: "Scramble Res", group: "Kinetic" },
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
  { id: "scrambled-resolution", label: "Scramble Res" },
  { id: "weight-pulse", label: "Weight Loop" },
  { id: "tracking-breathe", label: "Track Drift" },
  { id: "spin", label: "Spin" },
];

export interface CurvePresetMeta {
  id: HeroTransitionCurve;
  label: string;
  bezier: [number, number, number, number];
}

export const CURVE_PRESETS: CurvePresetMeta[] = [
  { id: "auto", label: "Auto", bezier: [0.16, 1, 0.3, 1] },
  { id: "linear", label: "Linear", bezier: [0, 0, 1, 1] },
  { id: "ease-in", label: "Ease In", bezier: [0.55, 0.055, 0.675, 0.19] },
  { id: "ease-out", label: "Ease Out", bezier: [0.16, 1, 0.3, 1] },
  { id: "ease-in-out", label: "In / Out", bezier: [0.65, 0, 0.35, 1] },
  { id: "expo-out", label: "Expo Out", bezier: [0.19, 1, 0.22, 1] },
  { id: "back-out", label: "Overshoot", bezier: [0.34, 1.56, 0.64, 1] },
  { id: "custom-bounce", label: "Bounce", bezier: [0.66, -0.45, 0.72, 1.45] },
  { id: "custom", label: "Custom", bezier: [0.25, 1, 0.5, 1] },
];

export interface AnimationPairingMeta {
  id: string;
  label: string;
  subtitle: string;
  primary: HeroTransitionDirection;
  secondary?: HeroTransitionDirection;
  curve: HeroTransitionCurve;
  idle?: HeroHoverEffect;
  textOnly?: boolean;
}

export const ANIMATION_PAIRINGS: AnimationPairingMeta[] = [
  {
    id: "editorial-weight",
    label: "Editorial Rise",
    subtitle: "Weight Up + Up",
    primary: "weight-rise",
    secondary: "bottom",
    curve: "expo-out",
    idle: "float",
    textOnly: true,
  },
  {
    id: "cyber-decode",
    label: "Cyber Decode",
    subtitle: "Scramble + Blur",
    primary: "scrambled-resolution",
    secondary: "blur-in",
    curve: "custom-bounce",
    idle: "none",
    textOnly: true,
  },
  {
    id: "track-weight",
    label: "Track & Mass",
    subtitle: "Track In + Weight",
    primary: "tracking-collapse",
    secondary: "weight-rise",
    curve: "ease-in-out",
    idle: "tracking-breathe",
    textOnly: true,
  },
  {
    id: "glyph-weight",
    label: "Glyph Surge",
    subtitle: "Glyph Up + Weight",
    primary: "char-rise",
    secondary: "weight-rise",
    curve: "back-out",
    idle: "weight-pulse",
    textOnly: true,
  },
  {
    id: "slam-whip",
    label: "Brutalist Slam",
    subtitle: "Slam + Whip",
    primary: "slam",
    secondary: "skew-slide",
    curve: "back-out",
    idle: "float",
  },
  {
    id: "focus-lift",
    label: "Focus Lift",
    subtitle: "Blur In + Up",
    primary: "blur-in",
    secondary: "bottom",
    curve: "expo-out",
    idle: "pulse",
  },
  {
    id: "tilt-wipe",
    label: "Drop & Wipe",
    subtitle: "Tilt L + Wipe Up",
    primary: "tilt-left",
    secondary: "wipe-up",
    curve: "ease-out",
    idle: "sway",
  },
  {
    id: "glitch-zoom",
    label: "Glitch Snap",
    subtitle: "Glitch + Zoom",
    primary: "glitch",
    secondary: "scale",
    curve: "expo-out",
    idle: "jitter",
  },
];

export function sanitizeCustomBezier(
  raw?: [number, number, number, number]
): [number, number, number, number] {
  if (!Array.isArray(raw) || raw.length !== 4) return [0.25, 1, 0.5, 1];
  const clamp = (v: number, min: number, max: number, fb: number) =>
    Number.isFinite(v) ? Math.round(Math.max(min, Math.min(max, v)) * 100) / 100 : fb;
  return [
    clamp(raw[0], 0, 1, 0.25),
    clamp(raw[1], -0.8, 1.8, 1),
    clamp(raw[2], 0, 1, 0.5),
    clamp(raw[3], -0.8, 1.8, 1),
  ];
}

export function getHeroBezier(
  curve: HeroTransitionCurve = "auto",
  customBezier?: [number, number, number, number]
): [number, number, number, number] {
  if (curve === "custom") {
    return sanitizeCustomBezier(customBezier);
  }
  const found = CURVE_PRESETS.find((c) => c.id === curve);
  return found ? found.bezier : [0.16, 1, 0.3, 1];
}

function sampleCubicBezier(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

/**
 * Solves cubic-bezier(x1, y1, x2, y2) for x = t in [0, 1] and returns y(t).
 * Allows overshoot curves (back-out, custom-bounce, or custom overshoot) cleanly.
 */
export function evalCubicBezier(
  curve: HeroTransitionCurve | undefined,
  t: number,
  customBezier?: [number, number, number, number]
): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0) return 0;
  if (clamped >= 1) return 1;
  if (curve === "linear") return clamped;

  const [x1, y1, x2, y2] = getHeroBezier(curve || "ease-out", customBezier);
  if (x1 === y1 && x2 === y2) return clamped;

  let lo = 0;
  let hi = 1;
  let u = clamped;
  for (let i = 0; i < 14; i++) {
    u = (lo + hi) * 0.5;
    const x = sampleCubicBezier(u, x1, x2);
    if (Math.abs(x - clamped) < 1e-4) break;
    if (x < clamped) lo = u;
    else hi = u;
  }
  return sampleCubicBezier(u, y1, y2);
}

export const DELAY_QUICK_OPTIONS = [0, 0.2, 0.5, 0.9, 1.4, 2.0];

export function getHeroSpeedDurationSeconds(
  speed: HeroTransitionSpeed = "smooth",
  customDuration?: number
): number {
  if (typeof customDuration === "number" && Number.isFinite(customDuration) && customDuration > 0) {
    return Math.max(0.15, Math.min(5.0, customDuration));
  }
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

/** Entrance presets driven directly on the characters/spacing/weight inside HeroAnimatedText */
export const TEXT_KINETIC_DIRECTIONS = new Set<HeroTransitionDirection>([
  "weight-rise",
  "scramble",
  "scramble-reverse",
  "scrambled-resolution",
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
    case "weight-rise":
      return { opacity: 0.72, scale: 0.992 };
    case "scramble":
    case "scramble-reverse":
    case "typewriter":
      return { opacity: 0.01 };
    case "scrambled-resolution":
      return { opacity: 0, y: 28, scale: 0.96, filter: "blur(6px)" };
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
    case "weight-rise":
      return { opacity: o, scale: 1 };
    case "scramble":
    case "scramble-reverse":
    case "typewriter":
      return { opacity: o };
    case "scrambled-resolution":
      return { opacity: o, y: 0, scale: 1, filter: "blur(0px)" };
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
    case "scrambled-resolution":
      return { opacity: 0, y: -24, scale: 1.03, filter: "blur(4px)" };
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
    case "weight-rise":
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
 * Merges initial states for paired animations (primary + optional secondary).
 */
export function mergeHeroEntranceInitial(
  primary: HeroTransitionDirection = "fade",
  secondary?: HeroTransitionDirection
): Record<string, any> {
  const a = getHeroEntranceInitial(primary);
  if (!secondary || secondary === primary) return a;
  const b = getHeroEntranceInitial(secondary);
  const merged: Record<string, any> = { ...b, ...a };

  if (typeof a.opacity === "number" && typeof b.opacity === "number") {
    merged.opacity = Math.min(a.opacity, b.opacity);
  }
  if (typeof a.scale === "number" && typeof b.scale === "number") {
    // Prefer dramatic scale (e.g., 0.35 or 1.75) over subtle slide scale (0.96/0.992)
    merged.scale = Math.abs(1 - b.scale) > Math.abs(1 - a.scale) ? b.scale : a.scale;
  }
  if (a.x === undefined && b.x !== undefined) merged.x = b.x;
  if (a.y === undefined && b.y !== undefined) merged.y = b.y;
  if (a.rotate === undefined && b.rotate !== undefined) merged.rotate = b.rotate;
  if (a.skewX === undefined && b.skewX !== undefined) merged.skewX = b.skewX;
  if (a.filter === undefined && b.filter !== undefined) merged.filter = b.filter;
  if (a.clipPath === undefined && b.clipPath !== undefined) merged.clipPath = b.clipPath;
  if (a.rotateX === undefined && b.rotateX !== undefined) merged.rotateX = b.rotateX;
  if (a.transformPerspective === undefined && b.transformPerspective !== undefined) {
    merged.transformPerspective = b.transformPerspective;
  }

  return merged;
}

/**
 * Merges settled animate targets for paired animations while avoiding scalar/keyframe array conflicts.
 */
export function mergeHeroEntranceAnimate(
  primary: HeroTransitionDirection = "fade",
  targetOpacity: number = 1,
  secondary?: HeroTransitionDirection
): Record<string, any> {
  const a = getHeroEntranceAnimate(primary, targetOpacity);
  if (!secondary || secondary === primary) return a;
  const b = getHeroEntranceAnimate(secondary, targetOpacity);
  const merged: Record<string, any> = { ...b, ...a };

  // Preserve keyframed arrays when one animation uses multi-step keyframes
  for (const key of Object.keys(b)) {
    if (Array.isArray(b[key]) && !Array.isArray(a[key])) {
      merged[key] = b[key];
    }
  }
  return merged;
}

/**
 * Merges exit states for paired animations.
 */
export function mergeHeroEntranceExit(
  primary: HeroTransitionDirection = "fade",
  secondary?: HeroTransitionDirection
): Record<string, any> {
  const a = getHeroEntranceExit(primary);
  if (!secondary || secondary === primary) return a;
  const b = getHeroEntranceExit(secondary);
  return { ...b, ...a };
}

/**
 * Computes the Framer Motion transition object respecting speed, duration, curve preset, custom bezier, paired anim, and delay.
 */
export function getHeroEntranceTransition(
  speed: HeroTransitionSpeed = "smooth",
  delay: number = 0,
  dir: HeroTransitionDirection = "fade",
  curve: HeroTransitionCurve = "auto",
  customDuration?: number,
  customBezier?: [number, number, number, number],
  secondaryDir?: HeroTransitionDirection
): Record<string, any> {
  const safeDelay = Math.max(0, Math.min(5, Number.isFinite(delay) ? delay : 0));
  const hasSecondary = Boolean(secondaryDir && secondaryDir !== dir);
  const effectiveKeyframedDir = KEYFRAMED_DIRECTIONS.has(dir)
    ? dir
    : hasSecondary && secondaryDir && KEYFRAMED_DIRECTIONS.has(secondaryDir)
      ? secondaryDir
      : null;
  const isKeyframed = Boolean(effectiveKeyframedDir);

  const durationBySpeed: Record<HeroTransitionSpeed, number> = {
    instant: 0.24,
    snappy: 0.48,
    spring: 0.72,
    smooth: 0.88,
    dramatic: 1.35,
    cinematic: 2.1,
  };

  const hasCustomDuration =
    typeof customDuration === "number" && Number.isFinite(customDuration) && customDuration > 0;
  const resolvedDur = hasCustomDuration
    ? Math.max(0.15, Math.min(5.0, customDuration))
    : durationBySpeed[speed] ?? 0.88;
  const hasExplicitCurve = Boolean(curve && curve !== "auto");
  const explicitBezier = hasExplicitCurve ? getHeroBezier(curve, customBezier) : undefined;
  const isOvershootCurve =
    curve === "back-out" ||
    curve === "custom-bounce" ||
    Boolean(
      explicitBezier &&
        (explicitBezier[1] < 0 || explicitBezier[1] > 1 || explicitBezier[3] < 0 || explicitBezier[3] > 1)
    );

  if (isKeyframed && effectiveKeyframedDir) {
    const baseDur = hasCustomDuration ? resolvedDur : durationBySpeed[speed] ?? 0.75;
    if (effectiveKeyframedDir === "flicker") {
      return {
        duration: Math.max(0.42, baseDur),
        delay: safeDelay,
        times: [0, 0.12, 0.22, 0.42, 0.56, 0.72, 0.84, 1],
        ease: "linear",
      };
    }
    if (effectiveKeyframedDir === "flicker-slide") {
      return {
        duration: Math.max(0.55, baseDur),
        delay: safeDelay,
        times: [0, 0.2, 0.36, 0.58, 0.76, 1],
        ease: explicitBezier ?? ([0.16, 1, 0.3, 1] as const),
      };
    }
    if (effectiveKeyframedDir === "glitch") {
      return {
        duration: Math.max(0.45, Math.min(1.4, baseDur)),
        delay: safeDelay,
        times: [0, 0.14, 0.28, 0.44, 0.62, 0.82, 1],
        ease: "linear",
      };
    }
    if (effectiveKeyframedDir === "slice-reveal") {
      return {
        duration: Math.max(0.45, baseDur),
        delay: safeDelay,
        times: [0, 0.28, 0.62, 1],
        ease: explicitBezier ?? ([0.16, 1, 0.3, 1] as const),
      };
    }
    return {
      duration: Math.max(0.35, baseDur * 0.85),
      delay: safeDelay,
      times: [0, 0.25, 0.55, 1],
      ease: explicitBezier ?? ([0.16, 1, 0.3, 1] as const),
    };
  }

  // Only treat container timing as purely kinetic-stub when NO spatial/reveal animation is paired
  const bothKineticOnly =
    TEXT_KINETIC_DIRECTIONS.has(dir) &&
    (!hasSecondary || !secondaryDir || TEXT_KINETIC_DIRECTIONS.has(secondaryDir));

  if (bothKineticOnly) {
    // Keep outer container fast & crisp while HeroAnimatedText handles the full kinetic sequence
    if (dir === "scrambled-resolution" || secondaryDir === "scrambled-resolution") {
      const dur = hasCustomDuration ? resolvedDur : Math.max(0.65, resolvedDur);
      return {
        duration: dur,
        ease: explicitBezier ?? ([0.66, -0.45, 0.72, 1.45] as const),
        delay: safeDelay,
        opacity: { duration: Math.max(0.24, dur * 0.42), ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay },
        filter: { duration: Math.max(0.35, dur * 0.68), ease: "easeOut", delay: safeDelay },
      };
    }
    if (
      dir === "weight-rise" ||
      dir === "tracking-collapse" ||
      dir === "tracking-expand" ||
      secondaryDir === "weight-rise" ||
      secondaryDir === "tracking-collapse" ||
      secondaryDir === "tracking-expand"
    ) {
      const dur = hasCustomDuration ? resolvedDur : Math.max(0.35, resolvedDur);
      return {
        duration: dur,
        ease: explicitBezier ?? ([0.16, 1, 0.3, 1] as const),
        delay: safeDelay,
        ...(isOvershootCurve
          ? { opacity: { duration: Math.max(0.2, dur * 0.45), ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay } }
          : {}),
      };
    }
    return { duration: 0.12, ease: "linear", delay: safeDelay };
  }

  if (hasExplicitCurve) {
    return {
      duration: resolvedDur,
      ease: explicitBezier,
      delay: safeDelay,
      ...(isOvershootCurve
        ? { opacity: { duration: Math.max(0.2, resolvedDur * 0.45), ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay } }
        : {}),
    };
  }

  switch (speed) {
    case "instant":
      return { duration: hasCustomDuration ? resolvedDur : 0.22, ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay };
    case "snappy":
      return { duration: hasCustomDuration ? resolvedDur : 0.45, ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay };
    case "smooth":
      return { duration: hasCustomDuration ? resolvedDur : 0.85, ease: [0.25, 0.1, 0.25, 1] as const, delay: safeDelay };
    case "dramatic":
      return { duration: hasCustomDuration ? resolvedDur : 1.35, ease: [0.16, 1, 0.3, 1] as const, delay: safeDelay };
    case "cinematic":
      return { duration: hasCustomDuration ? resolvedDur : 2.1, ease: [0.22, 1, 0.36, 1] as const, delay: safeDelay };
    case "spring":
    default:
      if (hasCustomDuration) {
        return { duration: resolvedDur, ease: [0.34, 1.4, 0.64, 1] as const, delay: safeDelay };
      }
      return { type: "spring" as const, stiffness: 300, damping: 22, delay: safeDelay };
  }
}

/**
 * Returns animate + transition props for continuous idle / ambient effects.
 */
export function getHeroIdleMotion(
  effect: HeroHoverEffect | undefined,
  disabled: boolean,
  baseExtraRotate?: number,
  speed: HeroTransitionSpeed = "smooth",
  curve: HeroTransitionCurve = "auto",
  customDuration?: number,
  customBezier?: [number, number, number, number]
): { animate: Record<string, any>; transition: Record<string, any> } {
  const rotExtra = baseExtraRotate ? { rotate: baseExtraRotate } : {};
  if (disabled || !effect || effect === "none" || effect === "tilt") {
    return { animate: rotExtra, transition: { duration: 0.2 } };
  }
  const baseDurSec = getHeroSpeedDurationSeconds(speed, customDuration);
  const loopEase = curve && curve !== "auto" ? getHeroBezier(curve, customBezier) : "easeInOut";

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
    case "scrambled-resolution":
      return {
        animate: {
          y: [28, 0, 0, -24],
          scale: [0.96, 1, 1, 1.03],
          opacity: [0, 1, 1, 0],
          filter: ["blur(6px)", "blur(0px)", "blur(0px)", "blur(4px)"],
          ...rotExtra,
        },
        transition: {
          repeat: Infinity,
          duration: 2.9,
          times: [0, 0.32, 0.72, 1],
          ease: [0.66, -0.45, 0.72, 1.45] as const,
          opacity: {
            repeat: Infinity,
            duration: 2.9,
            times: [0, 0.14, 0.72, 1],
            ease: "easeOut",
          },
          filter: {
            repeat: Infinity,
            duration: 2.9,
            times: [0, 0.28, 0.72, 1],
            ease: "easeOut",
          },
        },
      };
    case "weight-pulse":
      return {
        animate: { scale: [1, 1.012, 1], ...rotExtra },
        transition: {
          repeat: Infinity,
          duration: Math.max(1.8, baseDurSec * 2.2),
          ease: loopEase,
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
