import React, { useEffect, useRef, useState } from "react";
import { usePerformanceMode } from "../lib/performanceMode";
import { soundManager } from "../lib/soundEffects";

interface LoadingScreenProps {
  /** When true, the small white circle expands to fill the orange screen and reveals the app. */
  isReady?: boolean;
  /** Invoked once the loading screen has completely cleared the viewport. */
  onComplete?: () => void;
}

type LoaderPhase = "loading" | "expanding" | "fading" | "done";

export default function LoadingScreen({ isReady = false, onComplete }: LoadingScreenProps) {
  const { isOptimizedMode, isSlowLoading } = usePerformanceMode();
  const simplifyVisuals = isOptimizedMode || isSlowLoading;
  const [phase, setPhase] = useState<LoaderPhase>("loading");
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!isReady || phase !== "loading") return;

    if (simplifyVisuals) {
      setPhase("fading");
      const doneTimer = window.setTimeout(() => setPhase("done"), 180);
      return () => window.clearTimeout(doneTimer);
    }

    // Brief beat so the orange canvas + white dot read cleanly even on cached instant loads
    const startExpandTimer = window.setTimeout(() => {
      setPhase("expanding");
    }, 220);

    return () => window.clearTimeout(startExpandTimer);
  }, [isReady, phase, simplifyVisuals]);

  useEffect(() => {
    if (phase === "expanding") {
      soundManager.playPortalExpand(0.1);
      const fadeTimer = window.setTimeout(() => setPhase("fading"), 620);
      return () => window.clearTimeout(fadeTimer);
    }
    if (phase === "fading") {
      const doneTimer = window.setTimeout(() => setPhase("done"), 340);
      return () => window.clearTimeout(doneTimer);
    }
    if (phase === "done") {
      onCompleteRef.current?.();
    }
  }, [phase]);

  if (phase === "done") return null;

  const isExpanding = phase === "expanding" || phase === "fading";
  const isFading = phase === "fading";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading SYMBOLIC Muslims"
      className={`fixed inset-0 z-[200] bg-[#ff4500] overflow-hidden select-none transition-opacity duration-[320ms] ease-out ${
        isFading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Centered small white circle — pulses while loading, then expands across the full screen */}
      <div
        aria-hidden="true"
        className={`absolute left-1/2 top-1/2 w-5 h-5 rounded-full bg-white ${
          isExpanding
            ? "sym-dot-expand"
            : simplifyVisuals
              ? "-translate-x-1/2 -translate-y-1/2"
              : "sym-dot-pulse"
        }`}
      />
    </div>
  );
}
