import React, { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { smoothScrollToTop } from "../lib/smoothScroll";
import { usePerformanceMode } from "../lib/performanceMode";
import { soundManager } from "../lib/soundEffects";

interface BackToTopButtonProps {
  hidden?: boolean;
}

export default function BackToTopButton({ hidden = false }: BackToTopButtonProps) {
  const { isOptimizedMode } = usePerformanceMode();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (hidden) {
      setVisible(false);
      return;
    }

    const onScroll = () => {
      setVisible((window.scrollY || document.documentElement.scrollTop || 0) > 440);
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [hidden]);

  return (
    <AnimatePresence>
      {visible && !hidden && (
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => {
            soundManager.playClick(0.08);
            smoothScrollToTop(isOptimizedMode);
          }}
          aria-label="Back to top"
          title="Back to top"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[65] w-10 h-10 sm:w-11 sm:h-11 bg-brand-bg/95 hover:bg-brand-accent-ink text-brand-text hover:text-white border-2 border-brand-text neo-shadow-xs hover:neo-shadow flex items-center justify-center transition-colors cursor-pointer group"
        >
          <ArrowUp
            size={17}
            strokeWidth={2.2}
            className="transition-transform duration-150 group-hover:-translate-y-0.5"
            aria-hidden="true"
          />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
