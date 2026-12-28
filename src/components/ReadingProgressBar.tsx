import React, { useEffect, useState } from "react";

interface ReadingProgressBarProps {
  topOffsetPx?: number;
  hidden?: boolean;
}

export default function ReadingProgressBar({
  topOffsetPx = 0,
  hidden = false,
}: ReadingProgressBarProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (hidden) {
      setProgress(0);
      return;
    }

    let rafId = 0;

    const updateProgress = () => {
      rafId = 0;
      const doc = document.documentElement;
      const scrollTop = window.scrollY || doc.scrollTop || 0;
      const scrollRange = Math.max(0, doc.scrollHeight - window.innerHeight);
      if (scrollRange <= 0) {
        setProgress(0);
        return;
      }
      const next = Math.min(1, Math.max(0, scrollTop / scrollRange));
      setProgress(next);
    };

    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateProgress);
    };

    updateProgress();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, [hidden]);

  if (hidden || progress <= 0.005) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed left-0 right-0 h-[2px] z-[70] pointer-events-none bg-transparent"
      style={{ top: `${topOffsetPx}px` }}
    >
      <div
        className="h-full w-full bg-brand-accent-ink origin-left will-change-transform transition-transform duration-75 ease-out"
        style={{ transform: `scaleX(${progress})` }}
      />
    </div>
  );
}
