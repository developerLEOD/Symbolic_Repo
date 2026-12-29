import { useEffect, useMemo, useRef } from "react";
import { soundManager } from "../lib/soundEffects";

interface ScrollBoldTextProps {
  text: string;
  /** Progress from 0 (no words bolded) to 1 (all words bolded) */
  progress: number;
  className?: string;
}

/**
 * Progressively bolds each word from light/muted to crisp bold as scroll progress
 * advances from 0 to 1. Uses an invisible bold sizer behind each word so lines
 * never jump or reflow when font weight changes.
 */
export default function ScrollBoldText({
  text,
  progress,
  className = "",
}: ScrollBoldTextProps) {
  const words = useMemo(() => text.split(/\s+/).filter(Boolean), [text]);
  const clamped = Math.max(0, Math.min(1, progress));
  const total = words.length;

  // Map progress directly onto word index float so every scroll tick advances smoothly
  const exactIndex = clamped * total;

  const boldCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < total; i++) {
      if (exactIndex - i >= 0.45) count++;
    }
    return count;
  }, [exactIndex, total]);

  const prevBoldCountRef = useRef<number>(boldCount);

  useEffect(() => {
    const prev = prevBoldCountRef.current;
    if (boldCount > prev && total > 0) {
      soundManager.playWordBoldTick(boldCount - 1, total);
      if (boldCount === total && prev < total) {
        const settleId = window.setTimeout(() => {
          soundManager.playTextSettle(0.05);
        }, 45);
        prevBoldCountRef.current = boldCount;
        return () => window.clearTimeout(settleId);
      }
    }
    prevBoldCountRef.current = boldCount;
  }, [boldCount, total]);

  return (
    <span className={className}>
      {words.map((word, idx) => {
        // 0 = completely unread, 0..1 = actively transitioning, 1 = fully bold
        const wordAmount = Math.max(0, Math.min(1, exactIndex - idx));
        const isBold = wordAmount >= 0.45;
        const opacity = 0.38 + wordAmount * 0.62;

        return (
          <span key={`${idx}-${word}`} className="inline-block mr-[0.26em] last:mr-0">
            <span className="relative inline-block">
              {/* Invisible bold clone locks width so wrapping never shifts */}
              <span
                aria-hidden="true"
                className="font-bold invisible select-none pointer-events-none"
              >
                {word}
              </span>
              {/* Visible word layer transitioning smoothly from muted regular to crisp bold */}
              <span
                style={{ opacity }}
                className={`absolute inset-0 text-left transition-[opacity,color] duration-150 ${
                  isBold
                    ? "font-bold text-brand-text"
                    : "font-normal text-brand-text/75"
                }`}
              >
                {word}
              </span>
            </span>
          </span>
        );
      })}
    </span>
  );
}
