import { useEffect, useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { ArrowRight } from "lucide-react";
import { soundManager } from "../lib/soundEffects";
import { smoothScrollToElement } from "../lib/smoothScroll";
import { EASE_GLIDE, getHeaderOffsetPx, useSectionGlideDock } from "../lib/sectionGlide";
import ScrollBoldText from "./ScrollBoldText";

const EASE_SILK = [0.16, 1, 0.3, 1] as const;

const CARD_1_BODY =
  "Modern fashion asks you to pay to advertise someone else’s logo. SYMBOLIC exists for those who refuse to be walking billboards—every piece puts your conviction, discipline, and identity first, while the mark itself stays quiet on the inside.";

const CARD_2_BODY =
  "Explore the meaning behind our mark and read the doctrine shaping every heavyweight garment, vessel, and object before browsing the collection.";

interface ManifestoBridgeProps {
  onAbout: () => void;
  onManifesto: () => void;
  onExploreArtifacts?: () => void;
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

  const prevCard1Ref = useRef(false);
  const prevCard2Ref = useRef(false);
  useEffect(() => {
    if (hasCard1Entered && !prevCard1Ref.current) {
      prevCard1Ref.current = true;
      soundManager.playCardSlide("left", 0.07);
    }
  }, [hasCard1Entered]);

  useEffect(() => {
    if (showCard2 && !prevCard2Ref.current) {
      prevCard2Ref.current = true;
      soundManager.playCardSlide("right", 0.07);
    } else if (!showCard2) {
      prevCard2Ref.current = false;
    }
  }, [showCard2]);

  // Trigger Card 1 entrance as soon as section enters viewport
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    if (el.getBoundingClientRect().top <= window.innerHeight * 0.96) {
      setHasCard1Entered(true);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setHasCard1Entered(true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.01 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Unified first-scroll glide across wheel, touch swipe, and keyboard
  useSectionGlideDock({
    targetId: "manifesto-bridge",
    enabled: true,
    mode: "from-top",
    duration: 1.0,
    onGlideStart: () => setHasCard1Entered(true),
  });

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
        style={{
          top: "var(--sym-header-offset, 0px)",
          height: "calc(100dvh - var(--sym-header-offset, 0px))",
        }}
        className="sticky w-full flex flex-col justify-between sym-frosted-screen border-b-2 border-brand-text overflow-hidden transition-[top,height] duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
      >
        {/* Top edge-to-edge brand orange divider bar */}
        <motion.div
          initial={{ scaleX: 0.94, opacity: 0.85 }}
          animate={hasCard1Entered ? { scaleX: 1, opacity: 1 } : { scaleX: 0.94, opacity: 0.85 }}
          transition={{ duration: 0.7, ease: EASE_SILK }}
          className="w-full h-2.5 sm:h-3.5 lg:h-4 bg-brand-accent-ink origin-left shrink-0"
          aria-hidden="true"
        />

        {/* Overlapping tilted editorial cards stage */}
        <div className="relative flex-1 min-h-0 w-full flex flex-col justify-between lg:justify-center px-3.5 sm:px-6 lg:px-8 xl:px-10 py-3.5 sm:py-5">
          {/* Asymmetric mobile editorial header strip to frame top canvas */}
          <div className="lg:hidden w-full flex items-baseline justify-between border-b border-brand-text/20 pb-2 shrink-0">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-brand-accent-ink">
              Doctrine &amp; Identity
            </span>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-text/60">
              The Premise
            </span>
          </div>

          <div className="relative flex-1 lg:flex-initial w-full max-w-[1620px] mx-auto flex flex-col justify-evenly lg:block py-2 lg:py-0">
            {/* Card 1: Upper-Left — staggered left on mobile, overlapping upper-left on desktop */}
            <motion.article
              initial={{ opacity: 0, x: -170, y: 18, rotate: -3.5 }}
              animate={
                hasCard1Entered
                  ? { opacity: 1, x: 0, y: 0, rotate: -1.4 }
                  : { opacity: 0, x: -170, y: 18, rotate: -3.5 }
              }
              whileHover={{ rotate: -0.75, y: -3 }}
              transition={{ duration: 0.9, delay: 0.08, ease: EASE_SILK }}
              style={{ scale: card1Scale }}
              className="relative z-10 w-[91%] sm:w-[84%] lg:w-[63%] xl:w-[61%] mr-auto bg-brand-surface border-2 border-brand-text px-4.5 py-4.5 sm:px-7 sm:py-6 lg:px-9 lg:py-6 xl:py-8 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
            >
              <h2
                id="manifesto-bridge-heading"
                className="font-display font-extrabold uppercase tracking-[-0.03em] leading-[0.94] text-[clamp(1.6rem,6.2vw,2.6rem)] lg:text-[clamp(1.45rem,min(4.1vw,6vh),4rem)] text-brand-text text-left"
              >
                Wear what{" "}
                <span className="text-brand-accent-ink">you stand for.</span>
              </h2>

              <p className="mt-3 sm:mt-4 lg:mt-5 font-sans text-[clamp(13.5px,3.6vw,17px)] lg:text-[clamp(12.5px,min(1.45vw,2.35vh),19px)] leading-[1.44] max-w-[42ch] lg:max-w-[46ch] text-left">
                <ScrollBoldText text={CARD_1_BODY} progress={card1WordProgress} />
              </p>

              {/* Editorial sequence line */}
              <div className="mt-3.5 sm:mt-5 lg:mt-6 pt-1 flex flex-wrap items-center gap-x-2.5 sm:gap-x-4 gap-y-1 text-[10px] sm:text-[11px] lg:text-[12px] font-bold uppercase tracking-[0.08em] text-brand-text/80">
                <span>Wearer</span>
                <span
                  aria-hidden="true"
                  className="relative inline-flex flex-col items-center text-brand-accent-ink leading-none"
                >
                  <span className="block w-2 h-[2px] bg-brand-accent-ink mb-1.5 rounded-none" />
                  <span className="-mt-1">&rarr;</span>
                </span>
                <span>Symbol</span>
                <span aria-hidden="true" className="text-brand-accent-ink">&rarr;</span>
                <span>Artifact</span>
                <span aria-hidden="true" className="text-brand-accent-ink">&rarr;</span>
                <span className="text-brand-text/45">Brand</span>
              </div>
            </motion.article>

            {/* Card 2: Lower-Right staggered opposite on mobile (clean gap), diagonal corner overlap on desktop */}
            <motion.article
              initial={{ opacity: 0, x: 180, y: 28, rotate: 3.4 }}
              animate={
                showCard2
                  ? { opacity: 1, x: 0, y: 0, rotate: 1.25 }
                  : { opacity: 0, x: 180, y: 28, rotate: 3.4 }
              }
              whileHover={{ rotate: 0.45, y: -3 }}
              transition={{ duration: 0.85, ease: EASE_SILK }}
              className="relative z-20 w-[91%] sm:w-[82%] lg:w-[58%] xl:w-[55%] ml-auto mt-3 sm:mt-5 lg:-mt-16 xl:-mt-22 bg-brand-surface border-2 border-brand-text px-4.5 py-4.5 sm:px-7 sm:py-6 lg:px-9 lg:py-6 xl:py-7 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
              style={{ pointerEvents: showCard2 ? "auto" : "none" }}
            >
              <h3 className="font-display font-extrabold uppercase tracking-[-0.03em] leading-[0.95] text-[clamp(1.4rem,5.4vw,2.2rem)] lg:text-[clamp(1.3rem,min(3.2vw,5vh),3.35rem)] text-brand-text lg:whitespace-nowrap text-left">
                Identity, made physical
              </h3>

              <p className="mt-2.5 sm:mt-3.5 lg:mt-4 font-sans text-[clamp(13px,3.5vw,16.5px)] lg:text-[clamp(12px,min(1.4vw,2.25vh),18px)] leading-[1.44] max-w-[44ch] lg:max-w-[48ch] text-left">
                <ScrollBoldText text={CARD_2_BODY} progress={card2WordProgress} />
              </p>

              <div className="mt-4 sm:mt-5 lg:mt-6 flex flex-wrap sm:flex-nowrap items-stretch sm:items-center gap-2.5 sm:gap-5">
                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    soundManager.playClick(0.14);
                    onAbout();
                  }}
                  className="flex-[1.5] min-w-[156px] justify-center px-3.5 sm:px-4 py-2.5 sm:py-3 lg:py-3.5 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg font-sans text-[11px] sm:text-[13px] font-extrabold uppercase tracking-[0.06em] border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:shadow-[5px_5px_0px_var(--color-ink)] transition-colors flex items-center gap-2 cursor-pointer group whitespace-nowrap"
                >
                  <span>About the Mark</span>
                  <span
                    aria-hidden="true"
                    className="hidden sm:inline font-mono text-sm group-hover:translate-x-1 transition-transform"
                  >
                    -&gt;
                  </span>
                  <ArrowRight
                    size={14}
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
                  className="flex-1 min-w-[104px] justify-center px-3.5 sm:px-4 py-2.5 sm:py-3 lg:py-3.5 bg-brand-text hover:bg-brand-accent-ink text-brand-bg hover:text-white font-sans text-[11px] sm:text-[13px] font-extrabold uppercase tracking-[0.06em] border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:shadow-[5px_5px_0px_var(--color-ink)] transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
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
          className="w-full px-3.5 sm:px-6 lg:px-8 xl:px-10 pb-2.5 sm:pb-3.5 lg:pb-4 shrink-0 flex items-center justify-between gap-4"
        >
          <button
            type="button"
            onClick={handleExploreClick}
            className="font-display text-xs sm:text-sm lg:text-[16px] font-extrabold uppercase tracking-[0.01em] text-brand-accent-ink hover:text-brand-text transition-colors cursor-pointer text-left"
          >
            Scroll to explore artifacts
          </button>

          {/* Subtle scroll reading bar indicator inside section */}
          <div className="flex items-center gap-2 w-20 sm:w-28 h-[3px] bg-brand-text/15 overflow-hidden">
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
