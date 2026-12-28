import React from "react";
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
  onBackToHome
}: OrangeTriangleBoundaryProps) {
  const { isOptimizedMode } = usePerformanceMode();
  const isTop = position === "top";
  const defaultLabel = isTop
    ? "Artifacts"
    : "End of Collection Catalogue";

  return (
    <div className="w-full select-none">
      {isTop ? (
        <div className="w-full bg-brand-accent-ink border-y-2 border-brand-text text-white px-4 sm:px-8 lg:px-12 xl:px-16 py-[4px] sm:py-[5px] flex items-center justify-between gap-4 overflow-x-hidden">
          <motion.h2
            initial={isOptimizedMode ? false : { opacity: 0, x: -24 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: "some" }}
            transition={{ duration: isOptimizedMode ? 0 : 0.55, ease: EASE_EDITORIAL }}
            className="text-[44px] sm:text-[64px] lg:text-[84px] font-extrabold uppercase tracking-[-0.03em] text-white leading-[0.76] whitespace-nowrap"
          >
            {label || defaultLabel}
          </motion.h2>
          <motion.div
            initial={isOptimizedMode ? false : { opacity: 0, x: 14 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: "some" }}
            transition={{ duration: isOptimizedMode ? 0 : 0.45, delay: isOptimizedMode ? 0 : 0.08, ease: EASE_EDITORIAL }}
            className="flex items-center gap-3 shrink-0"
          >
            {sublabel && (
              <span className="text-xs sm:text-sm font-semibold uppercase tracking-[0.1em] text-white/90 tabular-nums whitespace-nowrap leading-none">
                {sublabel}
              </span>
            )}
            {showBackToHome && onBackToHome && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onBackToHome();
                }}
                className="bg-black text-white hover:bg-white hover:text-black border border-white/50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                title="Return to Symbolic Homepage"
                aria-label="Back to Homepage"
              >
                <ArrowLeft size={13} aria-hidden="true" className="shrink-0" />
                <span>Home</span>
              </button>
            )}
          </motion.div>
        </div>
      ) : (
        <motion.div
          initial={isOptimizedMode ? false : { opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: "some" }}
          transition={{ duration: isOptimizedMode ? 0 : 0.45, ease: EASE_EDITORIAL }}
          className="w-full bg-brand-accent-ink border-y-2 border-brand-text text-white px-4 sm:px-8 lg:px-12 xl:px-16 py-4 sm:py-5 flex items-center justify-between text-xs sm:text-sm font-bold uppercase tracking-[0.12em] overflow-hidden"
        >
          <span className="text-white">{label || defaultLabel}</span>
          {sublabel && (
            <span className="text-xs font-semibold uppercase tracking-[0.1em] text-white/90 tabular-nums whitespace-nowrap">
              {sublabel}
            </span>
          )}
        </motion.div>
      )}
    </div>
  );
}
