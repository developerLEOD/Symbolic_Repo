import { Zap, Sparkles, X } from "lucide-react";
import { usePerformanceMode } from "../lib/performanceMode";
import { soundManager } from "../lib/soundEffects";

export default function OptimizedModeNotice() {
  const {
    isOptimizedMode,
    reason,
    reasonLabel,
    noticeDismissed,
    dismissNotice,
    setManualOverride,
  } = usePerformanceMode();

  if (!isOptimizedMode || noticeDismissed) {
    return null;
  }

  const canRestoreFullMotion = reason !== "reduced-motion";

  return (
    <div
      role="status"
      aria-live="polite"
      data-optimized-state="true"
      className="w-full max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16 pt-2 sm:pt-3"
    >
      <div className="w-full bg-white border-2 border-black shadow-[3px_3px_0px_#000000] px-3.5 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#ff4500] text-white border border-black font-mono text-[10px] font-bold uppercase tracking-[0.1em] shrink-0">
            <Zap size={11} aria-hidden="true" />
            <span>Lite Display</span>
          </span>
          <p className="font-sans text-[11px] sm:text-xs font-medium text-black/85 leading-snug truncate sm:whitespace-normal">
            {reasonLabel}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {canRestoreFullMotion && (
            <button
              type="button"
              onClick={() => {
                soundManager.playToggle(0.08);
                setManualOverride("full");
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-black text-white hover:bg-[#ff4500] border border-black font-sans text-[10px] font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles size={11} aria-hidden="true" />
              <span>Restore Full Motion</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.05);
              dismissNotice();
            }}
            aria-label="Dismiss optimized display notice"
            className="w-6 h-6 inline-flex items-center justify-center bg-white hover:bg-black text-black hover:text-white border border-black transition-colors cursor-pointer"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
