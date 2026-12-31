function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export interface WordBoldWaveOptions {
  reduced?: boolean;
  isDarkMode?: boolean;
  /** Invert light/dark shade polarity for dark-background cards in light mode (and vice versa). */
  inverted?: boolean;
  /** Maximum optical stroke width added as each word bolds (e.g. 0.62 or "0.024em"). */
  maxStroke?: number | string;
  /** Optional per-word accent flag (renders in brand orange #ff4500 when active). */
  accents?: boolean[];
  /** Resting opacity before a word is bolded (defaults to 0.36). */
  restOpacity?: number;
  /** Wave spread across the word list (defaults to 0.90). */
  spread?: number;
  /** Individual word transition span (defaults to 0.10). */
  span?: number;
}

/**
 * Applies a smooth, zero-reflow scroll-driven optical bolding wave across word span refs.
 * Uses color, opacity, and paint-order stroke-width so lines never reflow or jump.
 */
export function applyWordBoldWave(
  nodes: Array<HTMLSpanElement | null>,
  progress: number,
  options: WordBoldWaveOptions = {}
): void {
  const count = nodes.length;
  if (count === 0) return;

  const {
    reduced = false,
    isDarkMode = false,
    inverted = false,
    maxStroke = 0.62,
    accents,
    restOpacity = 0.36,
    spread = 0.9,
    span = 0.1,
  } = options;

  const effectiveDark = inverted ? !isDarkMode : isDarkMode;
  const restShade = effectiveDark ? 124 : 156;
  const activeShade = effectiveDark ? 248 : 14;
  const isCssString = typeof maxStroke === "string";
  const numericMax = isCssString ? parseFloat(maxStroke) || 0 : maxStroke;
  const unit = isCssString ? maxStroke.replace(/^-?[\d.]+/, "") || "px" : "px";

  if (reduced) {
    for (let i = 0; i < count; i++) {
      const el = nodes[i];
      if (!el) continue;
      el.style.color = accents?.[i]
        ? "rgb(255, 69, 0)"
        : `rgb(${activeShade}, ${activeShade}, ${activeShade})`;
      el.style.opacity = "1";
      el.style.webkitTextStrokeWidth = `${numericMax}${unit}`;
    }
    return;
  }

  const denom = Math.max(1, count - 1);

  for (let i = 0; i < count; i++) {
    const el = nodes[i];
    if (!el) continue;
    const wStart = count === 1 ? 0 : (i / denom) * spread;
    const raw = clamp((progress - wStart) / span, 0, 1);
    const wp = 1 - Math.pow(1 - raw, 3);

    if (accents?.[i]) {
      const r = Math.round(lerp(effectiveDark ? 156 : 244, 255, wp));
      const g = Math.round(lerp(effectiveDark ? 72 : 182, 69, wp));
      const b = Math.round(lerp(effectiveDark ? 44 : 160, 0, wp));
      el.style.color = `rgb(${r}, ${g}, ${b})`;
    } else {
      const ch = Math.round(lerp(restShade, activeShade, wp));
      el.style.color = `rgb(${ch}, ${ch}, ${ch})`;
    }

    const op = lerp(accents?.[i] ? Math.max(restOpacity, 0.44) : restOpacity, 1, wp);
    const stroke = lerp(0, numericMax, wp);

    el.style.opacity = op.toFixed(3);
    el.style.webkitTextStrokeWidth = `${stroke.toFixed(4)}${unit}`;
  }
}

/**
 * Counts how many words have crossed the tactile bold threshold (>= 0.42).
 * Used to emit synchronized letterpress tick audio on upward count transitions.
 */
export function countBoldedWords(
  count: number,
  progress: number,
  reduced: boolean = false,
  spread: number = 0.9,
  span: number = 0.1
): number {
  if (count === 0) return 0;
  if (reduced) return count;
  const denom = Math.max(1, count - 1);
  let bold = 0;
  for (let i = 0; i < count; i++) {
    const wStart = count === 1 ? 0 : (i / denom) * spread;
    const raw = clamp((progress - wStart) / span, 0, 1);
    if (raw >= 0.42) bold++;
  }
  return bold;
}

/**
 * Splits a text string into clean word tokens without losing leading/trailing punctuation.
 */
export function splitWords(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}
