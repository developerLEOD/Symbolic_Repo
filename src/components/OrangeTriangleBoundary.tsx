import { ArrowLeft } from "lucide-react";
import { motion } from "motion/react";
import { usePerformanceMode } from "../lib/performanceMode";

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

interface OrangeTriangleBoundaryProps {
  position: "top" | "bottom";
  label?: string;
  sublabel?: string;
  code?: string;
  showBackToHome?: boolean;
  onBackToHome?: () => void;
}

export default function OrangeTriangleBoundary({
  position,
  label,
  sublabel,
  showBackToHome = false,
  onBackToHome,
}: OrangeTriangleBoundaryProps) {
  const { isOptimizedMode } = usePerformanceMode();
  const isTop = position === "top";
  const resolvedLabel = label || (isTop ? "Artifacts" : "End of Collection Catalogue");
  const repeatCount = 8;

  if (isTop) {
    return (
      <div className="relative w-full select-none overflow-x-clip py-5 sm:py-7 lg:py-10 z-20">
        <motion.div
          initial={isOptimizedMode ? false : { opacity: 0, y: -12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: "some" }}
          transition={{ duration: isOptimizedMode ? 0 : 0.55, ease: EASE_EDITORIAL }}
          className="relative -mx-8 w-[calc(100%+4rem)] -rotate-[1.35deg] origin-center bg-brand-accent-ink border-y-[3px] border-brand-text text-white shadow-[0_6px_0px_var(--color-ink)] py-3 sm:py-4 lg:py-5 overflow-hidden will-change-transform"
        >
          <h2 className="sr-only">
            {resolvedLabel}
            {sublabel ? ` — ${sublabel}` : ""}
          </h2>

          {isOptimizedMode ? (
            <div className="flex items-center justify-center gap-6 px-8 whitespace-nowrap">
              <span className="text-[52px] sm:text-[74px] lg:text-[98px] font-black uppercase tracking-[-0.03em] text-white leading-[0.82]">
                {resolvedLabel}
              </span>
              {sublabel && (
                <span className="inline-flex items-center px-3 py-1 bg-black text-white font-mono text-xs sm:text-sm font-bold uppercase tracking-[0.12em] tabular-nums whitespace-nowrap border border-white/25">
                  {sublabel}
                </span>
              )}
            </div>
          ) : (
            <div
              className="animate-marquee flex items-center whitespace-nowrap"
              style={{ animationDuration: "28s" }}
              aria-hidden="true"
            >
              {Array.from({ length: repeatCount }).map((_, idx) => (
                <div key={`top-mq-${idx}`} className="flex items-center shrink-0 gap-6 sm:gap-8 px-4 sm:px-6">
                  <span className="text-[52px] sm:text-[74px] lg:text-[98px] font-black uppercase tracking-[-0.03em] text-white leading-[0.82]">
                    {resolvedLabel}
                  </span>
                  {sublabel && (
                    <span className="inline-flex items-center px-2.5 sm:px-3.5 py-1 sm:py-1.5 bg-brand-text text-brand-bg font-mono text-[11px] sm:text-sm lg:text-base font-extrabold uppercase tracking-[0.12em] tabular-nums whitespace-nowrap border-2 border-white/25 leading-none">
                      {sublabel}
                    </span>
                  )}
                  <span
                    className="inline-block w-3 h-3 sm:w-4 sm:h-4 bg-brand-text rotate-45 shrink-0"
                    aria-hidden="true"
                  />
                </div>
              ))}
            </div>
          )}

          {showBackToHome && onBackToHome && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onBackToHome();
              }}
              className="absolute right-8 sm:right-12 top-1/2 -translate-y-1/2 z-10 bg-black text-white hover:bg-white hover:text-black border-2 border-white/60 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 shadow-[2px_2px_0px_rgba(0,0,0,0.65)]"
              title="Return to Symbolic Homepage"
              aria-label="Back to Homepage"
            >
              <ArrowLeft size={13} aria-hidden="true" className="shrink-0" />
              <span>Home</span>
            </button>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="relative w-full select-none overflow-x-clip py-4 sm:py-6 lg:py-8 z-20">
      <motion.div
        initial={isOptimizedMode ? false : { opacity: 0, y: 10 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: "some" }}
        transition={{ duration: isOptimizedMode ? 0 : 0.45, ease: EASE_EDITORIAL }}
        className="relative -mx-8 w-[calc(100%+4rem)] rotate-[1.15deg] origin-center bg-brand-accent-ink border-y-2 border-brand-text text-white shadow-[0_5px_0px_var(--color-ink)] py-3 sm:py-3.5 lg:py-4 overflow-hidden will-change-transform"
      >
        <span className="sr-only">
          {resolvedLabel}
          {sublabel ? ` — ${sublabel}` : ""}
        </span>

        {isOptimizedMode ? (
          <div className="flex items-center justify-center gap-4 px-8 whitespace-nowrap text-xs sm:text-sm lg:text-base font-extrabold uppercase tracking-[0.14em]">
            <span className="text-white">{resolvedLabel}</span>
            {sublabel && (
              <span className="text-white/90 tabular-nums">{sublabel}</span>
            )}
          </div>
        ) : (
          <div
            className="animate-marquee-reverse flex items-center whitespace-nowrap"
            style={{ animationDuration: "32s" }}
            aria-hidden="true"
          >
            {Array.from({ length: repeatCount }).map((_, idx) => (
              <div
                key={`bot-mq-${idx}`}
                className="flex items-center shrink-0 gap-5 sm:gap-7 px-3 sm:px-5 text-xs sm:text-sm lg:text-[15px] font-extrabold uppercase tracking-[0.14em] leading-none"
              >
                <span className="text-white">{resolvedLabel}</span>
                {sublabel && (
                  <span className="text-white/90 tabular-nums">{sublabel}</span>
                )}
                <span
                  className="inline-block w-2 h-2 sm:w-2.5 sm:h-2.5 bg-white rotate-45 shrink-0"
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
}
