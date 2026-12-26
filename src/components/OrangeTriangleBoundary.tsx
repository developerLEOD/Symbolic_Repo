import React from "react";
import { ArrowLeft } from "lucide-react";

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
  showBackToHome = false,
  onBackToHome
}: OrangeTriangleBoundaryProps) {
  const isTop = position === "top";
  const defaultLabel = isTop
    ? "The Collection"
    : "End of Collection Catalogue";

  return (
    <div className="w-full select-none">
      {isTop ? (
        <div className="w-full bg-brand-accent-ink border-y-2 border-brand-text text-white px-4 sm:px-8 lg:px-12 xl:px-16 py-2.5 flex items-center justify-between gap-4 font-sans text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] overflow-hidden">
          <span className="text-white truncate">{label || defaultLabel}</span>
          {showBackToHome && onBackToHome && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onBackToHome();
              }}
              className="bg-brand-text text-brand-bg hover:bg-white hover:text-brand-text border border-white/50 px-3 py-1 text-[11px] font-sans font-bold uppercase tracking-[0.1em] inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              title="Return to Symbolic Homepage"
              aria-label="Back to Homepage"
            >
              <ArrowLeft size={13} aria-hidden="true" className="shrink-0" />
              <span>Home</span>
            </button>
          )}
        </div>
      ) : (
        <div className="w-full bg-brand-accent-ink border-y-2 border-brand-text text-white px-4 sm:px-8 lg:px-12 xl:px-16 py-2.5 flex items-center justify-between font-sans text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] overflow-hidden">
          <span className="text-white">{label || defaultLabel}</span>
        </div>
      )}
    </div>
  );
}
