import React from "react";
import { usePerformanceMode } from "../lib/performanceMode";

const REPEAT_SLOTS = [0, 1, 2, 3, 4, 5];

function BrandTagChunk({ variant }: { variant: "dark" | "light" }) {
  const isDark = variant === "dark";
  return (
    <div className="flex items-center shrink-0">
      {REPEAT_SLOTS.map((slot) => (
        <span
          key={slot}
          className="inline-flex items-baseline gap-3 sm:gap-5 px-6 sm:px-10 select-none whitespace-nowrap"
        >
          <span
            className={`font-display font-black uppercase tracking-[-0.04em] leading-none text-[clamp(2.4rem,8vw,6rem)] ${
              isDark ? "text-white" : "text-black"
            }`}
          >
            SYMBOLIC
          </span>
          <span
            className={`font-sans font-bold italic uppercase tracking-[0.04em] leading-none text-[clamp(1.1rem,3.1vw,2.35rem)] ${
              isDark ? "text-[#ff4500]" : "text-[#ff4500]"
            }`}
          >
            Muslims
          </span>
          <span
            aria-hidden="true"
            className={`inline-block w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 shrink-0 self-center ml-2 sm:ml-4 ${
              isDark ? "bg-white" : "bg-black"
            }`}
          />
        </span>
      ))}
    </div>
  );
}

export default function LoadingScreen() {
  const { isOptimizedMode, isSlowLoading } = usePerformanceMode();
  const simplifyVisuals = isOptimizedMode || isSlowLoading;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading SYMBOLIC Muslims"
      className="fixed inset-0 z-[200] bg-[#ff4500] flex flex-col justify-center gap-4 sm:gap-6 overflow-hidden select-none"
    >
      {/* Upper Horizontal Rectangle — slides in from LEFT, glides LEFT → RIGHT */}
      <div
        className={`w-full bg-black border-y-[3px] border-black shadow-[0_6px_0px_#ffffff] overflow-hidden py-4 sm:py-6 ${
          simplifyVisuals ? "" : "sym-bar-enter-left"
        }`}
      >
        {simplifyVisuals ? (
          <div className="w-full flex items-center justify-center px-4">
            <span className="inline-flex items-baseline gap-2.5 sm:gap-4 whitespace-nowrap">
              <span className="font-display font-black uppercase tracking-[-0.04em] leading-none text-[clamp(2.4rem,8vw,6rem)] text-white">
                SYMBOLIC
              </span>
              <span className="font-sans font-bold italic uppercase tracking-[0.04em] leading-none text-[clamp(1.1rem,3.1vw,2.35rem)] text-[#ff4500]">
                Muslims
              </span>
            </span>
          </div>
        ) : (
          <div className="flex items-center sym-bar-glide-right">
            <BrandTagChunk variant="dark" />
            <BrandTagChunk variant="dark" />
          </div>
        )}
      </div>

      {/* Lower Horizontal Rectangle — slides in from RIGHT, glides RIGHT → LEFT */}
      <div
        className={`w-full bg-white border-y-[3px] border-black shadow-[0_6px_0px_#000000] overflow-hidden py-4 sm:py-6 ${
          simplifyVisuals ? "" : "sym-bar-enter-right"
        }`}
      >
        {simplifyVisuals ? (
          <div className="w-full flex items-center justify-center px-4">
            <span className="inline-flex items-baseline gap-2.5 sm:gap-4 whitespace-nowrap">
              <span className="font-display font-black uppercase tracking-[-0.04em] leading-none text-[clamp(2.4rem,8vw,6rem)] text-black">
                SYMBOLIC
              </span>
              <span className="font-sans font-bold italic uppercase tracking-[0.04em] leading-none text-[clamp(1.1rem,3.1vw,2.35rem)] text-[#ff4500]">
                Muslims
              </span>
            </span>
          </div>
        ) : (
          <div className="flex items-center sym-bar-glide-left">
            <BrandTagChunk variant="light" />
            <BrandTagChunk variant="light" />
          </div>
        )}
      </div>
    </div>
  );
}
