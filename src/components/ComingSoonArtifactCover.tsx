import React from "react";

interface ComingSoonArtifactCoverProps {
  artifactCode: string;
  variant?: "exhibition" | "card" | "compact" | "detail";
  className?: string;
}

/**
 * Renders the canonical Coming Soon cover plate for an unlaunched artifact:
 * - Pure white background
 * - Small black "Artifact 00x" label stacked above
 * - Big orange "COMING SOON!" headline
 * - Intentionally omits ArtifactWatermark
 */
export default function ComingSoonArtifactCover({
  artifactCode,
  variant = "exhibition",
  className = "",
}: ComingSoonArtifactCoverProps) {
  if (variant === "compact") {
    return (
      <div
        className={`w-full h-full bg-white flex flex-col items-center justify-center p-1 text-center select-none ${className}`}
        data-coming-soon-cover="true"
      >
        <span className="font-mono text-[6px] font-bold text-black leading-none tracking-tight truncate max-w-full">
          {artifactCode}
        </span>
        <span className="font-mono text-[7px] font-black text-[#ff4500] uppercase leading-[0.95] tracking-tighter mt-0.5">
          SOON!
        </span>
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

  return (
    <div
      className={`w-full h-full bg-white flex flex-col items-center justify-center p-5 sm:p-8 text-center select-none ${className}`}
      data-coming-soon-cover="true"
    >
      <div className="flex flex-col items-center justify-center max-w-full">
        <span
          className={`font-mono ${labelSizeClass} font-bold text-black tracking-[0.14em] mb-2 sm:mb-2.5`}
        >
          {artifactCode}
        </span>
        <span
          className={`font-mono ${headlineSizeClass} font-black text-[#ff4500] uppercase tracking-tight leading-[0.95]`}
        >
          COMING
          <br />
          SOON!
        </span>
      </div>
    </div>
  );
}
