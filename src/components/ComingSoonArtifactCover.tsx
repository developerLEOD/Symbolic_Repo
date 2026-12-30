import React from "react";
import { motion, useReducedMotion } from "motion/react";

interface ComingSoonArtifactCoverProps {
  artifactCode: string;
  artifactName?: string;
  variant?: "exhibition" | "card" | "compact" | "detail";
  className?: string;
}

const COMING_LETTERS = "COMING".split("");
const SOON_LETTERS = "SOON!".split("");

// Constant expanding-and-closing solid orange circles matching LoadingScreen & ComingSoonIntroOverlay
const CARD_ORANGE_CIRCLES = [
  { id: "c-dot-1", top: "13%", left: "15%", size: 8, duration: 2.8, delay: 0.0, repeatDelay: 0.5 },
  { id: "c-dot-2", top: "18%", left: "84%", size: 16, duration: 3.4, delay: 0.45, repeatDelay: 0.7 },
  { id: "c-dot-3", top: "44%", left: "10%", size: 11, duration: 3.1, delay: 0.9, repeatDelay: 0.6 },
  { id: "c-dot-4", top: "50%", left: "90%", size: 6, duration: 2.6, delay: 0.25, repeatDelay: 0.5 },
  { id: "c-dot-5", top: "81%", left: "16%", size: 18, duration: 3.6, delay: 0.65, repeatDelay: 0.8 },
  { id: "c-dot-6", top: "84%", left: "83%", size: 10, duration: 2.9, delay: 1.15, repeatDelay: 0.6 },
  { id: "c-dot-7", top: "10%", left: "54%", size: 12, duration: 3.2, delay: 1.4, repeatDelay: 0.7 },
  { id: "c-dot-8", top: "89%", left: "48%", size: 7, duration: 2.7, delay: 0.35, repeatDelay: 0.5 },
  { id: "c-dot-9", top: "29%", left: "26%", size: 9, duration: 3.3, delay: 1.7, repeatDelay: 0.8 },
];

/**
 * Renders the canonical Coming Soon cover plate for an unlaunched artifact:
 * - Pure white background with constant expanding/closing orange dots
 * - Kinetic animated "Artifact 00x" label stacked above
 * - Continuous kinetic wave on orange "COMING SOON!" headline
 * - Optional neo-brutalist artifact name plate below
 * - Intentionally omits ArtifactWatermark
 */
export default function ComingSoonArtifactCover({
  artifactCode,
  artifactName,
  variant = "exhibition",
  className = "",
}: ComingSoonArtifactCoverProps) {
  const shouldReduceMotion = useReducedMotion();
  const trimmedName = artifactName?.trim() || "";

  if (variant === "compact") {
    return (
      <div
        className={`relative overflow-hidden w-full h-full bg-brand-bg flex flex-col items-center justify-center p-1 text-center select-none ${className}`}
        data-coming-soon-cover="true"
      >
        {!shouldReduceMotion && (
          <>
            <motion.span
              aria-hidden="true"
              className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-brand-accent pointer-events-none"
              animate={{ scale: [0, 1.2, 0.7, 0], opacity: [0, 0.9, 0.6, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut", times: [0, 0.45, 0.8, 1] }}
            />
            <motion.span
              aria-hidden="true"
              className="absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full bg-brand-accent pointer-events-none"
              animate={{ scale: [0, 1.2, 0.7, 0], opacity: [0, 0.9, 0.6, 0] }}
              transition={{ duration: 2.4, delay: 1.1, repeat: Infinity, ease: "easeInOut", times: [0, 0.45, 0.8, 1] }}
            />
          </>
        )}
        <span className="relative z-10 font-mono text-[6px] font-bold text-brand-text leading-none tracking-tight truncate max-w-full">
          {artifactCode}
        </span>
        <motion.span
          className="relative z-10 font-mono text-[7px] font-black text-[#ff4500] uppercase leading-[0.95] tracking-tighter mt-0.5"
          animate={
            shouldReduceMotion
              ? undefined
              : { opacity: [0.85, 1, 0.85], scale: [1, 1.05, 1] }
          }
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
        >
          SOON!
        </motion.span>
      </div>
    );
  }

  const labelSizeClass =
    variant === "detail"
      ? "text-sm sm:text-base"
      : variant === "card"
      ? "text-xs sm:text-sm"
      : "text-xs sm:text-sm";

  const headlineSizeClass =
    variant === "detail"
      ? "text-4xl sm:text-5xl md:text-6xl"
      : variant === "card"
      ? "text-2xl sm:text-3xl md:text-4xl"
      : "text-3xl sm:text-4xl md:text-[42px]";

  const nameSizeClass =
    variant === "detail"
      ? "text-xs sm:text-sm md:text-base"
      : variant === "card"
      ? "text-[11px] sm:text-xs"
      : "text-xs sm:text-[13px]";

  const dotScaleMultiplier = variant === "detail" ? 1.35 : 1;

  return (
    <div
      className={`relative overflow-hidden w-full h-full bg-brand-bg flex flex-col items-center justify-center p-5 sm:p-8 text-center select-none ${className}`}
      data-coming-soon-cover="true"
    >
      {/* Constant Expanding & Closing Orange Dots Constellation */}
      {!shouldReduceMotion && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
          {CARD_ORANGE_CIRCLES.map((circle) => {
            const diameter = Math.round(circle.size * dotScaleMultiplier);
            return (
              <motion.div
                key={circle.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none bg-brand-accent will-change-transform"
                style={{
                  top: circle.top,
                  left: circle.left,
                  width: `${diameter}px`,
                  height: `${diameter}px`,
                }}
                initial={{ scale: 0, opacity: 0 }}
                animate={{
                  scale: [0, 1.25, 0.7, 0],
                  opacity: [0, 0.9, 0.55, 0],
                }}
                transition={{
                  duration: circle.duration,
                  delay: circle.delay,
                  repeat: Infinity,
                  repeatDelay: circle.repeatDelay,
                  ease: "easeInOut",
                  times: [0, 0.45, 0.8, 1],
                }}
              />
            );
          })}
        </div>
      )}

      {/* Animated Center Typography Stack */}
      <div className="relative z-10 flex flex-col items-center justify-center max-w-full">
        <motion.span
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={
            shouldReduceMotion
              ? { opacity: 1 }
              : {
                  opacity: [0.72, 1, 0.72],
                  y: [0, -2, 0],
                }
          }
          transition={{
            duration: 2.8,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className={`font-mono ${labelSizeClass} font-bold text-brand-text tracking-[0.14em] mb-2 sm:mb-2.5 inline-block`}
        >
          {artifactCode}
        </motion.span>

        <span
          className={`font-mono ${headlineSizeClass} font-black text-[#ff4500] uppercase tracking-tight leading-[0.95] flex flex-col items-center`}
          aria-label={trimmedName ? `${trimmedName} — Coming Soon!` : "Coming Soon!"}
        >
          {/* Line 1: COMING */}
          <span className="flex items-center justify-center whitespace-nowrap">
            {COMING_LETTERS.map((char, idx) => (
              <motion.span
                key={`c-${idx}`}
                className="inline-block will-change-transform"
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={
                  shouldReduceMotion
                    ? { opacity: 1 }
                    : {
                        opacity: [1, 0.82, 1, 1],
                        y: [0, -6, 0, 0],
                        scale: [1, 1.07, 1, 1],
                      }
                }
                transition={
                  shouldReduceMotion
                    ? undefined
                    : {
                        duration: 1.05,
                        delay: idx * 0.075,
                        repeat: Infinity,
                        repeatDelay: 2.1,
                        ease: "easeInOut",
                        times: [0, 0.35, 0.7, 1],
                      }
                }
              >
                {char}
              </motion.span>
            ))}
          </span>

          {/* Line 2: SOON! */}
          <span className="flex items-center justify-center whitespace-nowrap">
            {SOON_LETTERS.map((char, idx) => (
              <motion.span
                key={`s-${idx}`}
                className="inline-block will-change-transform"
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={
                  shouldReduceMotion
                    ? { opacity: 1 }
                    : {
                        opacity: [1, 0.82, 1, 1],
                        y: [0, -6, 0, 0],
                        scale: [1, 1.07, 1, 1],
                      }
                }
                transition={
                  shouldReduceMotion
                    ? undefined
                    : {
                        duration: 1.05,
                        delay: 0.45 + idx * 0.075,
                        repeat: Infinity,
                        repeatDelay: 2.1,
                        ease: "easeInOut",
                        times: [0, 0.35, 0.7, 1],
                      }
                }
              >
                {char}
              </motion.span>
            ))}
          </span>
        </span>

        {trimmedName && (
          <motion.span
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : {
                    opacity: [0.84, 1, 0.84],
                    y: [0, 2, 0],
                  }
            }
            transition={{
              duration: 2.8,
              delay: 0.25,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            className={`mt-3.5 sm:mt-4 inline-block font-mono ${nameSizeClass} font-black uppercase tracking-[0.16em] text-brand-text bg-brand-bg/95 border border-brand-text px-3 py-1 shadow-[2px_2px_0px_var(--color-ink)] max-w-full truncate`}
          >
            {trimmedName}
          </motion.span>
        )}
      </div>
    </div>
  );
}
