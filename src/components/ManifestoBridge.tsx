import { useEffect, useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { ArrowRight } from "lucide-react";
import { soundManager } from "../lib/soundEffects";
import { smoothScrollToElement } from "../lib/smoothScroll";
import ScrollBoldText from "./ScrollBoldText";

const EASE_SILK = [0.16, 1, 0.3, 1] as const;
const EASE_GLIDE = (t: number) => 1 - Math.pow(1 - t, 4.2);

const CARD_1_BODY =
  "Modern fashion asks you to pay to advertise someone else’s logo. SYMBOLIC exists for those who refuse to be walking billboards—every piece puts your conviction, discipline, and identity first, while the mark itself stays quiet on the inside.";

const CARD_2_BODY =
  "Explore the meaning behind our mark and read the doctrine shaping every heavyweight garment, vessel, and object before browsing the collection.";

interface ManifestoBridgeProps {
  onAbout: () => void;
  onManifesto: () => void;
  onExploreArtifacts?: () => void;
}

function getHeaderOffsetPx(): number {
  if (typeof window === "undefined") return 64;
  return window.innerWidth >= 640 ? 64 : 56;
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
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [hasCard1Entered, setHasCard1Entered] = useState(false);
  const [card1WordProgress, setCard1WordProgress] = useState(0);
  const [card2WordProgress, setCard2WordProgress] = useState(0);
  const [showCard2, setShowCard2] = useState(false);
  const hasAutoGlidedRef = useRef(false);
  const isGlidingRef = useRef(false);

  // Track scroll progress across the pinned 2nd section stage
  const { scrollYProgress } = useScroll({
    target: wrapperRef,
    offset: ["start start", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    // Card 1 words bold smoothly across 0.03 -> 0.44
    const wp1 = Math.max(0, Math.min(1, (latest - 0.03) / 0.41));
    setCard1WordProgress(wp1);

    // Card 2 slides in cleanly right as Card 1 finishes bolding
    setShowCard2(latest >= 0.42);

    // Card 2 words bold smoothly across 0.50 -> 0.90
    const wp2 = Math.max(0, Math.min(1, (latest - 0.5) / 0.4));
    setCard2WordProgress(wp2);
  });

  // Subtle vertical scale settle for Card 1 while Card 2 lands on top of it
  const card1Scale = useTransform(scrollYProgress, [0.42, 0.72], [1, 0.985]);
  const promptOpacity = useTransform(scrollYProgress, [0.82, 0.97], [0, 1]);
  const promptY = useTransform(scrollYProgress, [0.82, 0.97], [14, 0]);

  // Trigger Card 1 entrance as soon as section enters viewport
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setHasCard1Entered(true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.04 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // First-scroll cinematic glide: smoothly moves down to Section 2 with Card 1 sliding in
  useEffect(() => {
    let touchStartY: number | null = null;
    let releaseTimer: number | null = null;

    const triggerFirstScrollGlide = () => {
      if (hasAutoGlidedRef.current || isGlidingRef.current) return;
      hasAutoGlidedRef.current = true;
      isGlidingRef.current = true;
      setHasCard1Entered(true);

      smoothScrollToElement("manifesto-bridge", -getHeaderOffsetPx(), {
        duration: 1.0,
        easing: EASE_GLIDE,
        lock: true,
        onComplete: () => {
          isGlidingRef.current = false;
        },
      });

      releaseTimer = window.setTimeout(() => {
        isGlidingRef.current = false;
      }, 1200);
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
      smoothScrollToElement("catalog-section", -getHeaderOffsetPx(), {
        duration: 0.95,
        easing: EASE_GLIDE,
      });
    }
  };

  return (
    <div
      id="manifesto-bridge"
      ref={wrapperRef}
      className="relative z-30 w-full h-[300svh] sm:h-[325svh] lg:h-[355svh]"
    >
      <section
        aria-labelledby="manifesto-bridge-heading"
        className="sticky top-14 sm:top-16 w-full h-[calc(100svh-3.5rem)] sm:h-[calc(100svh-4rem)] flex flex-col justify-between sym-frosted-screen border-b-2 border-brand-text overflow-hidden"
      >
        {/* Top edge-to-edge brand orange divider bar */}
        <motion.div
          initial={{ scaleX: 0.94, opacity: 0.85 }}
          animate={hasCard1Entered ? { scaleX: 1, opacity: 1 } : { scaleX: 0.94, opacity: 0.85 }}
          transition={{ duration: 0.7, ease: EASE_SILK }}
          className="w-full h-3 sm:h-4 lg:h-5 bg-brand-accent-ink origin-left shrink-0"
          aria-hidden="true"
        />

        {/* Overlapping tilted editorial cards stage */}
        <div className="relative flex-1 w-full flex flex-col justify-center px-3 sm:px-6 lg:px-8 xl:px-10 py-4 sm:py-6 lg:py-8">
          <div className="relative w-full mx-auto">
            {/* Card 1: Upper-Left — slides in immediately on first scroll, words bold progressively */}
            <motion.article
              initial={{ opacity: 0, x: -170, y: 18, rotate: -3.5 }}
              animate={
                hasCard1Entered
                  ? { opacity: 1, x: 0, y: 0, rotate: -1.65 }
                  : { opacity: 0, x: -170, y: 18, rotate: -3.5 }
              }
              whileHover={{ rotate: -0.75, y: -3 }}
              transition={{ duration: 0.9, delay: 0.08, ease: EASE_SILK }}
              style={{ scale: card1Scale }}
              className="relative z-10 w-full lg:w-[63%] xl:w-[61%] bg-brand-surface border-2 border-brand-text px-5 py-5 sm:px-8 sm:py-7 lg:px-10 lg:py-9 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
            >
              <h2
                id="manifesto-bridge-heading"
                className="font-display font-extrabold uppercase tracking-[-0.03em] leading-[0.94] text-[clamp(1.75rem,4.3vw,4.15rem)] text-brand-text"
              >
                Wear what{" "}
                <span className="text-brand-accent-ink">you stand for.</span>
              </h2>

              <p className="mt-4 sm:mt-6 font-sans text-[14px] sm:text-[17px] lg:text-[20px] leading-[1.45] max-w-[40ch] lg:max-w-[44ch]">
                <ScrollBoldText text={CARD_1_BODY} progress={card1WordProgress} />
              </p>

              {/* Editorial sequence line */}
              <div className="mt-5 sm:mt-8 pt-1.5 flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-2 text-[10.5px] sm:text-[12.5px] font-bold uppercase tracking-[0.08em] text-brand-text/80">
                <span>Wearer</span>
                <span
                  aria-hidden="true"
                  className="relative inline-flex flex-col items-center text-brand-accent-ink leading-none"
                >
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

            {/* Card 2: Lower-Right overlapping corner — slides in AFTER Card 1 finishes bolding (no bolding) */}
            <motion.article
              initial={{ opacity: 0, x: 180, y: 28, rotate: 3.4 }}
              animate={
                showCard2
                  ? { opacity: 1, x: 0, y: 0, rotate: 1.35 }
                  : { opacity: 0, x: 180, y: 28, rotate: 3.4 }
              }
              whileHover={{ rotate: 0.45, y: -3 }}
              transition={{ duration: 0.85, ease: EASE_SILK }}
              className="relative z-20 w-full lg:w-[58%] xl:w-[55%] lg:ml-auto -mt-3 sm:-mt-5 lg:-mt-24 xl:-mt-28 bg-brand-surface border-2 border-brand-text px-5 py-5 sm:px-8 sm:py-7 lg:px-10 lg:py-8 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
              style={{ pointerEvents: showCard2 ? "auto" : "none" }}
            >
              <h3 className="font-display font-extrabold uppercase tracking-[-0.03em] leading-[0.95] text-[clamp(1.5rem,3.3vw,3.5rem)] text-brand-text lg:whitespace-nowrap">
                Identity, made physical
              </h3>

              <p className="mt-3 sm:mt-5 font-sans text-[14px] sm:text-[16px] lg:text-[19px] leading-[1.45] max-w-[42ch] lg:max-w-[46ch]">
                <ScrollBoldText text={CARD_2_BODY} progress={card2WordProgress} />
              </p>

              <div className="mt-5 sm:mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-6">
                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    soundManager.playClick(0.14);
                    onAbout();
                  }}
                  className="flex-[1.6] justify-center px-5 py-3.5 sm:py-4 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg font-sans text-xs sm:text-[14px] font-extrabold uppercase tracking-[0.06em] border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[6px_6px_0px_var(--color-ink)] transition-colors flex items-center gap-2.5 cursor-pointer group whitespace-nowrap"
                >
                  <span>About the Mark</span>
                  <span
                    aria-hidden="true"
                    className="hidden sm:inline font-mono text-sm group-hover:translate-x-1 transition-transform"
                  >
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
                  className="flex-1 justify-center px-5 py-3.5 sm:py-4 bg-brand-text hover:bg-brand-accent-ink text-brand-bg hover:text-white font-sans text-xs sm:text-[14px] font-extrabold uppercase tracking-[0.06em] border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[6px_6px_0px_var(--color-ink)] transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <span>Manifesto</span>
                </motion.button>
              </div>
            </motion.article>
          </div>
        </div>

        {/* Bottom-left orange caption prompt */}
        <motion.div
          style={{ opacity: promptOpacity, y: promptY }}
          className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 pb-4 sm:pb-5 lg:pb-6 shrink-0 flex items-center justify-between gap-4"
        >
          <button
            type="button"
            onClick={handleExploreClick}
            className="font-display text-xs sm:text-sm lg:text-[17px] font-extrabold uppercase tracking-[0.01em] text-brand-accent-ink hover:text-brand-text transition-colors cursor-pointer text-left"
          >
            Scroll to explore artifacts
          </button>

          {/* Subtle scroll reading bar indicator inside section */}
          <div className="hidden sm:flex items-center gap-2 w-28 h-[3px] bg-brand-text/15 overflow-hidden">
            <motion.div
              className="h-full bg-brand-accent-ink origin-left w-full"
              style={{ scaleX: scrollYProgress }}
            />
          </div>
        </motion.div>
      </section>
    </div>
  );
}
