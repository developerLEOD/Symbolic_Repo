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
  const upperArtifactCode = String(artifactCode || "ARTIFACT 001").toUpperCase();

  if (variant === "compact") {
    return (
      <div
        className={`w-full h-full bg-white flex flex-col items-center justify-center p-1 text-center select-none ${className}`}
        data-coming-soon-cover="true"
      >
        <span className="font-mono text-[6.5px] font-black text-black uppercase leading-none tracking-tight truncate max-w-full">
          {upperArtifactCode}
        </span>
        <span className="font-mono text-[8.5px] font-black text-[#ff4500] uppercase leading-[0.9] tracking-tighter mt-0.5">
          SOON!
        </span>
      </div>
    );
  }

  const labelSizeClass =
    variant === "detail"
      ? "text-lg sm:text-2xl md:text-3xl mb-3 sm:mb-4"
      : variant === "card"
      ? "text-sm sm:text-base md:text-lg mb-2 sm:mb-2.5"
      : "text-base sm:text-lg md:text-xl mb-2.5 sm:mb-3";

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
          className={`font-mono ${labelSizeClass} font-black text-black uppercase tracking-[0.16em] leading-none`}
        >
          {upperArtifactCode}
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
