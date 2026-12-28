import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { soundManager } from "../lib/soundEffects";
import { smoothScrollToElement } from "../lib/smoothScroll";

const EASE_SILK = [0.16, 1, 0.3, 1] as const;
const EASE_GLIDE = (t: number) => 1 - Math.pow(1 - t, 4.2);

interface ManifestoBridgeProps {
  onAbout: () => void;
  onManifesto: () => void;
  onExploreArtifacts?: () => void;
}

function isScrollBlockedByOverlay(target: EventTarget | null): boolean {
  if (typeof document === "undefined") return true;
  if (document.body.style.overflow === "hidden") return true;
  if (target instanceof HTMLElement) {
    if (target.closest("[data-lenis-prevent]")) return true;
    const tag = target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
      return true;
    }
  }
  return false;
}

export default function ManifestoBridge({
  onAbout,
  onManifesto,
  onExploreArtifacts,
}: ManifestoBridgeProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [hasEntered, setHasEntered] = useState(false);
  const hasAutoGlidedRef = useRef(false);
  const isGlidingRef = useRef(false);

  // Trigger card slide-in when the section becomes visible in the viewport
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setHasEntered(true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.14 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // First-scroll cinematic glide: smoothly rises the 2nd section up to fill the viewport
  useEffect(() => {
    let touchStartY: number | null = null;
    let releaseTimer: number | null = null;

    const triggerFirstScrollGlide = () => {
      if (hasAutoGlidedRef.current || isGlidingRef.current) return;
      hasAutoGlidedRef.current = true;
      isGlidingRef.current = true;
      setHasEntered(true);

      smoothScrollToElement("manifesto-bridge", 0, {
        duration: 1.05,
        easing: EASE_GLIDE,
        lock: true,
        onComplete: () => {
          isGlidingRef.current = false;
        },
      });

      // Fallback safety release in case an external event interrupts onComplete
      releaseTimer = window.setTimeout(() => {
        isGlidingRef.current = false;
      }, 1250);
    };

    const handleWheel = (e: WheelEvent) => {
      if (isGlidingRef.current) {
        e.preventDefault();
        return;
      }
      if (hasAutoGlidedRef.current) return;
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (e.deltaY <= 4) return;
      if (window.scrollY > 56) {
        hasAutoGlidedRef.current = true;
        return;
      }
      if (isScrollBlockedByOverlay(e.target)) return;

      e.preventDefault();
      triggerFirstScrollGlide();
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (hasAutoGlidedRef.current || window.scrollY > 56) return;
      if (isScrollBlockedByOverlay(e.target)) {
        touchStartY = null;
        return;
      }
      touchStartY = e.touches[0]?.clientY ?? null;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isGlidingRef.current) {
        e.preventDefault();
        return;
      }
      if (hasAutoGlidedRef.current || touchStartY === null) return;
      if (window.scrollY > 56) {
        hasAutoGlidedRef.current = true;
        touchStartY = null;
        return;
      }
      const currentY = e.touches[0]?.clientY ?? touchStartY;
      const deltaY = touchStartY - currentY;
      if (deltaY > 18) {
        e.preventDefault();
        touchStartY = null;
        triggerFirstScrollGlide();
      }
    };

    const handleTouchEnd = () => {
      touchStartY = null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (hasAutoGlidedRef.current || isGlidingRef.current) return;
      if (window.scrollY > 56) {
        hasAutoGlidedRef.current = true;
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isScrollBlockedByOverlay(e.target)) return;

      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        triggerFirstScrollGlide();
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      if (releaseTimer !== null) window.clearTimeout(releaseTimer);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleExploreClick = () => {
    soundManager.playClick(0.1);
    if (onExploreArtifacts) {
      onExploreArtifacts();
    } else {
      smoothScrollToElement("catalog-section", -12, { duration: 0.9, easing: EASE_GLIDE });
    }
  };

  return (
    <motion.section
      id="manifesto-bridge"
      ref={sectionRef}
      aria-labelledby="manifesto-bridge-heading"
      initial={{ y: 24, opacity: 0.94 }}
      animate={hasEntered ? { y: 0, opacity: 1 } : { y: 24, opacity: 0.94 }}
      transition={{ duration: 0.95, ease: EASE_SILK }}
      className="relative z-30 w-full max-w-none min-h-[100svh] sm:min-h-[92vh] lg:min-h-[96vh] flex flex-col justify-between sym-frosted-screen border-b-2 border-brand-text overflow-x-clip"
    >
      {/* Top edge-to-edge brand orange divider bar */}
      <motion.div
        initial={{ scaleX: 0.96, opacity: 0.85 }}
        animate={hasEntered ? { scaleX: 1, opacity: 1 } : { scaleX: 0.96, opacity: 0.85 }}
        transition={{ duration: 0.75, ease: EASE_SILK }}
        className="w-full h-3.5 sm:h-4 lg:h-5 bg-brand-accent-ink origin-left shrink-0"
        aria-hidden="true"
      />

      {/* Overlapping tilted editorial cards stage */}
      <div className="relative flex-1 w-full flex flex-col justify-center px-3 sm:px-6 lg:px-8 xl:px-10 py-8 sm:py-12 lg:py-14">
        <div className="relative w-full mx-auto">
          {/* Card 1: Upper-Left — slides in smoothly from the LEFT */}
          <motion.article
            initial={{ opacity: 0, x: -170, y: 18, rotate: -3.5 }}
            animate={
              hasEntered
                ? { opacity: 1, x: 0, y: 0, rotate: -1.65 }
                : { opacity: 0, x: -170, y: 18, rotate: -3.5 }
            }
            whileHover={{ rotate: -0.75, y: -4 }}
            transition={{ duration: 0.95, delay: 0.12, ease: EASE_SILK }}
            className="relative z-10 w-full lg:w-[63%] xl:w-[61%] bg-brand-surface border-2 border-brand-text px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
          >
            <h2
              id="manifesto-bridge-heading"
              className="font-display font-extrabold uppercase tracking-[-0.03em] leading-[0.94] text-[clamp(2rem,4.6vw,4.35rem)] text-brand-text"
            >
              Wear what{" "}
              <span className="text-brand-accent-ink">you stand for.</span>
            </h2>

            <p className="mt-5 sm:mt-7 font-sans text-[15px] sm:text-lg lg:text-[21px] text-brand-text/85 leading-[1.45] max-w-[38ch] lg:max-w-[44ch]">
              Modern fashion asks you to pay to advertise someone else&rsquo;s logo.{" "}
              <strong className="font-semibold text-brand-text">SYMBOLIC</strong> exists for those who refuse to be walking billboards&mdash;every piece puts your conviction, discipline, and identity first, while the mark itself stays quiet on the inside.
            </p>

            {/* Editorial sequence line */}
            <div className="mt-7 sm:mt-10 pt-2 flex flex-wrap items-center gap-x-3.5 sm:gap-x-5 gap-y-2 text-[11px] sm:text-[13px] font-bold uppercase tracking-[0.08em] text-brand-text/80">
              <span>Wearer</span>
              <span aria-hidden="true" className="relative inline-flex flex-col items-center text-brand-accent-ink leading-none">
                <span className="block w-2.5 h-[2px] bg-brand-accent-ink mb-2 rounded-none" />
                <span className="-mt-1">&rarr;</span>
              </span>
              <span>Symbol</span>
              <span aria-hidden="true" className="text-brand-accent-ink">&rarr;</span>
              <span>Artifact</span>
              <span aria-hidden="true" className="text-brand-accent-ink">&rarr;</span>
              <span className="text-brand-text/45">Brand</span>
            </div>
          </motion.article>

          {/* Card 2: Lower-Right overlapping corner — slides in smoothly from the RIGHT */}
          <motion.article
            initial={{ opacity: 0, x: 170, y: 26, rotate: 3.1 }}
            animate={
              hasEntered
                ? { opacity: 1, x: 0, y: 0, rotate: 1.35 }
                : { opacity: 0, x: 170, y: 26, rotate: 3.1 }
            }
            whileHover={{ rotate: 0.45, y: -4 }}
            transition={{ duration: 0.98, delay: 0.24, ease: EASE_SILK }}
            className="relative z-20 w-full lg:w-[58%] xl:w-[55%] lg:ml-auto -mt-3 sm:-mt-5 lg:-mt-28 xl:-mt-32 bg-brand-surface border-2 border-brand-text px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-9 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
          >
            <h3 className="font-display font-extrabold uppercase tracking-[-0.03em] leading-[0.95] text-[clamp(1.65rem,3.4vw,3.6rem)] text-brand-text lg:whitespace-nowrap">
              Identity, made physical
            </h3>

            <p className="mt-4 sm:mt-6 font-sans text-[15px] sm:text-lg lg:text-[20px] text-brand-text/80 leading-[1.45] max-w-[40ch] lg:max-w-[46ch]">
              Explore the meaning behind our mark and read the doctrine shaping every heavyweight garment, vessel, and object before browsing the collection.
            </p>

            <div className="mt-7 sm:mt-9 flex flex-col sm:flex-row items-stretch sm:items-center gap-4 sm:gap-7">
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  soundManager.playClick(0.14);
                  onAbout();
                }}
                className="flex-[1.6] justify-center px-6 py-4 sm:py-4.5 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg font-sans text-xs sm:text-[15px] font-extrabold uppercase tracking-[0.06em] border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[6px_6px_0px_var(--color-ink)] transition-colors flex items-center gap-2.5 cursor-pointer group whitespace-nowrap"
              >
                <span>About the Mark</span>
                <span aria-hidden="true" className="hidden sm:inline font-mono text-sm group-hover:translate-x-1 transition-transform">
                  -&gt;
                </span>
                <ArrowRight
                  size={15}
                  aria-hidden="true"
                  className="sm:hidden group-hover:translate-x-0.5 transition-transform shrink-0"
                />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  soundManager.playClick(0.12);
                  onManifesto();
                }}
                className="flex-1 justify-center px-6 py-4 sm:py-4.5 bg-brand-text hover:bg-brand-accent-ink text-brand-bg hover:text-white font-sans text-xs sm:text-[15px] font-extrabold uppercase tracking-[0.06em] border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[6px_6px_0px_var(--color-ink)] transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <span>Manifesto</span>
              </motion.button>
            </div>
          </motion.article>
        </div>
      </div>

      {/* Bottom-left orange caption prompt */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={hasEntered ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
        transition={{ duration: 0.65, delay: 0.55, ease: EASE_SILK }}
        className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 pb-5 sm:pb-6 lg:pb-7 shrink-0"
      >
        <button
          type="button"
          onClick={handleExploreClick}
          className="font-display text-sm sm:text-base lg:text-[19px] font-extrabold uppercase tracking-[0.01em] text-brand-accent-ink hover:text-brand-text transition-colors cursor-pointer text-left"
        >
          Scroll to explore artifacts
        </button>
      </motion.div>
    </motion.section>
  );
}
