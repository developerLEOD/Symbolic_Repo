import React from "react";

interface ComingSoonArtifactCoverProps {
  artifactCode?: string;
  label?: string;
  variant?: "exhibition" | "card" | "compact" | "detail";
  className?: string;
}

/**
 * Renders the canonical Coming Soon card plate (strictly a teaser card, not an artifact):
 * - Pure white background
 * - Small black "UPCOMING RELEASE" label stacked above
 * - Big orange "COMING SOON!" headline
 * - Intentionally omits ArtifactWatermark and any ARTIFACT 00X numbering
 */
export default function ComingSoonArtifactCover({
  artifactCode,
  label,
  variant = "exhibition",
  className = "",
}: ComingSoonArtifactCoverProps) {
  const rawLabel = (label || artifactCode || "").trim();
  const isArtifactNumberLabel = /^artifact\b/i.test(rawLabel);
  const displayLabel = (!rawLabel || isArtifactNumberLabel ? "UPCOMING RELEASE" : rawLabel).toUpperCase();

  if (variant === "compact") {
    return (
      <div
        className={`w-full h-full bg-white flex flex-col items-center justify-center p-1 text-center select-none ${className}`}
        data-coming-soon-cover="true"
      >
        <span className="font-mono text-[6px] font-black text-black uppercase leading-none tracking-tight truncate max-w-full">
          UPCOMING
        </span>
        <span className="font-mono text-[8.5px] font-black text-[#ff4500] uppercase leading-[0.9] tracking-tighter mt-0.5">
          SOON!
        </span>
      </div>
    );
  }

  const labelSizeClass =
    variant === "detail"
      ? "text-sm sm:text-lg md:text-xl mb-3 sm:mb-4"
      : variant === "card"
      ? "text-xs sm:text-sm md:text-base mb-2 sm:mb-2.5"
      : "text-sm sm:text-base md:text-lg mb-2.5 sm:mb-3";

  const headlineSizeClass =
    variant === "detail"
      ? "text-6xl sm:text-7xl md:text-8xl"
      : variant === "card"
      ? "text-4xl sm:text-5xl md:text-[52px]"
      : "text-5xl sm:text-6xl md:text-[64px]";

  return (
    <div
      className={`w-full h-full bg-white flex flex-col items-center justify-center p-4 sm:p-6 text-center select-none ${className}`}
      data-coming-soon-cover="true"
    >
      <div className="flex flex-col items-center justify-center max-w-full">
        <span
          className={`font-mono ${labelSizeClass} font-black text-black uppercase tracking-[0.18em] leading-none`}
        >
          {displayLabel}
        </span>
        <span
          className={`font-mono ${headlineSizeClass} font-black text-[#ff4500] uppercase tracking-tight leading-[0.9]`}
        >
          COMING
          <br />
          SOON!
        </span>
      </div>
    </div>
  );
}
