import { useEffect, useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import ScrollBoldText from "./ScrollBoldText";
import { soundManager } from "../lib/soundEffects";
import { useSectionGlideDock } from "../lib/sectionGlide";

interface PhilosophyProps {
  onReadManifesto?: () => void;
  onReadAbout?: () => void;
}

const EASE_SILK = [0.16, 1, 0.3, 1] as const;

const TENETS = [
  {
    id: "1",
    title: "Refusal of Billboard Culture",
    description:
      "When you wear an oversized corporate logo, you pay to advertise another company. What you wear should communicate your own convictions, not someone else's brand equity.",
    mandate: "You are not a billboard",
    mandateAccent: true,
    hasCornerDot: true,
  },
  {
    id: "2",
    title: "The Symbol Belongs to You",
    description:
      "Every motif represents an idea: conviction, patience, discipline, and clarity. SYMBOLIC remains secondary on interior labels so your identity stays primary.",
    mandate: "Wearer over brand",
    mandateAccent: true,
    hasCornerDot: false,
  },
  {
    id: "3",
    title: "Objects of Weight & Intention",
    description:
      "Disposable fashion produces disposable habits. We build dense combed cotton textiles and high-fire ceramic stoneware meant for years of disciplined daily use.",
    mandate: "Intentional possession",
    mandateAccent: false,
    hasCornerDot: false,
  },
] as const;

export default function Philosophy({ onReadManifesto, onReadAbout }: PhilosophyProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);

  const { scrollYProgress } = useScroll({
    target: wrapperRef,
    offset: ["start start", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    setProgress(latest);
  });

  // Unified glide-dock into Why We Wear across wheel, touch swipe, and keyboard
  useSectionGlideDock({
    targetId: "why-we-wear",
    enabled: true,
    mode: "on-approach",
    duration: 0.98,
  });

  const [hasEntered, setHasEntered] = useState(false);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    if (el.getBoundingClientRect().top <= window.innerHeight * 0.94) {
      setHasEntered(true);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setHasEntered(true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.01 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Choreography timeline across 0 -> 1 pinned scroll progress:
  // Card 1: slides in (on approach or >= 0.01), bolds words (0.05 -> 0.33)
  // Card 2: slides in (0.30 -> 0.40), bolds words (0.37 -> 0.65)
  // Card 3: slides in (0.62 -> 0.72), bolds words (0.69 -> 0.95)
  const card1Visible = hasEntered || progress >= 0.01;
  const card2Visible = progress >= 0.3;
  const card3Visible = progress >= 0.62;

  const prevCardsRef = useRef<[boolean, boolean, boolean]>([false, false, false]);
  useEffect(() => {
    const prev = prevCardsRef.current;
    if (card1Visible && !prev[0]) soundManager.playCardSlide("left", 0.072);
    if (card2Visible && !prev[1]) soundManager.playCardSlide("up", 0.072);
    if (card3Visible && !prev[2]) soundManager.playCardSlide("right", 0.072);
    prevCardsRef.current = [card1Visible, card2Visible, card3Visible];
  }, [card1Visible, card2Visible, card3Visible]);

  const card1WordProgress = Math.max(0, Math.min(1, (progress - 0.05) / 0.28));
  const card2WordProgress = Math.max(0, Math.min(1, (progress - 0.37) / 0.28));
  const card3WordProgress = Math.max(0, Math.min(1, (progress - 0.69) / 0.26));

  return (
    <div
      id="why-we-wear"
      ref={wrapperRef}
      className="relative z-40 w-full h-[300svh] sm:h-[325svh] lg:h-[355svh]"
    >
      <section
        aria-labelledby="philosophy-heading"
        style={{
          top: "var(--sym-header-offset, 0px)",
          height: "calc(100dvh - var(--sym-header-offset, 0px))",
        }}
        className="sticky w-full flex flex-col justify-between sym-frosted-screen border-b-2 border-brand-text overflow-hidden transition-[top,height] duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
      >
        {/* Full-width solid brand orange top banner matching reference */}
        <motion.div
          initial={{ y: -12, opacity: 0.9 }}
          whileInView={{ y: 0, opacity: 1 }}
          viewport={{ once: true, amount: "some" }}
          transition={{ duration: 0.6, ease: EASE_SILK }}
          className="w-full bg-brand-accent-ink py-2.5 sm:py-3 lg:py-3.5 px-4 text-center shrink-0 border-b border-brand-text/20"
        >
          <h2
            id="philosophy-heading"
            className="font-display font-medium sm:font-semibold uppercase tracking-[-0.02em] text-white text-[clamp(1.2rem,min(3.6vw,5vh),3rem)] leading-none"
          >
            Why We Wear What We Wear
          </h2>
        </motion.div>

        {/* Three overlapping tilted editorial cards stage */}
        <div className="relative flex-1 min-h-0 w-full overflow-hidden flex items-stretch lg:items-center justify-center px-3.5 sm:px-6 lg:px-8 py-2.5 sm:py-4">
          {/* Desktop overlapping poster composition (exact match to Artboard 2, vh-safe) */}
          <div className="hidden lg:block relative w-full h-full max-w-[1680px] mx-auto">
            {/* Card 1 — Upper-Left, tilted counter-clockwise */}
            <motion.article
              initial={{ opacity: 0, x: -160, y: 20, rotate: -9 }}
              animate={
                card1Visible
                  ? { opacity: 1, x: 0, y: 0, rotate: -4.8 }
                  : { opacity: 0, x: -160, y: 20, rotate: -9 }
              }
              whileHover={{ rotate: -2.2, y: -5, zIndex: 40 }}
              transition={{ duration: 0.85, ease: EASE_SILK }}
              className="absolute left-[1.5%] top-[3.5%] w-[44%] z-10 bg-brand-surface border-2 border-brand-text px-6 py-5 xl:px-9 xl:py-7 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
            >
              {TENETS[0].hasCornerDot && (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 left-2.5 w-2.5 h-2.5 bg-brand-accent-ink"
                />
              )}
              <div className="flex items-center gap-3.5 xl:gap-5">
                <span className="shrink-0 select-none font-display text-[clamp(56px,8.6vh,94px)] font-black leading-[0.76] tracking-[-0.05em] text-brand-accent-ink tabular-nums">
                  {TENETS[0].id}
                </span>
                <h3 className="flex-1 min-w-0 font-display text-[clamp(20px,3vh,31px)] font-extrabold uppercase tracking-[-0.025em] text-brand-text leading-[1.03]">
                  {TENETS[0].title}
                </h3>
              </div>
              <p className="mt-3 xl:mt-4.5 font-sans text-[clamp(15px,2.35vh,21px)] leading-[1.36]">
                <ScrollBoldText text={TENETS[0].description} progress={card1WordProgress} />
              </p>
              <p className="mt-3.5 xl:mt-5 pt-2.5 border-t border-brand-text/15 font-sans text-[12px] xl:text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-brand-accent-ink">
                {TENETS[0].mandate}
              </p>
            </motion.article>

            {/* Card 2 — Lower-Center, gently tilted clockwise */}
            <motion.article
              initial={{ opacity: 0, y: 120, rotate: 4 }}
              animate={
                card2Visible
                  ? { opacity: 1, y: 0, rotate: 1.2 }
                  : { opacity: 0, y: 120, rotate: 4 }
              }
              whileHover={{ rotate: 0, y: -5, zIndex: 40 }}
              transition={{ duration: 0.85, ease: EASE_SILK }}
              style={{ pointerEvents: card2Visible ? "auto" : "none" }}
              className="absolute left-[28%] bottom-[3%] w-[44%] z-20 bg-brand-surface border-2 border-brand-text px-6 py-5 xl:px-9 xl:py-7 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
            >
              <div className="flex items-center gap-3.5 xl:gap-5">
                <span className="shrink-0 select-none font-display text-[clamp(56px,8.6vh,94px)] font-black leading-[0.76] tracking-[-0.05em] text-brand-accent-ink tabular-nums">
                  {TENETS[1].id}
                </span>
                <h3 className="flex-1 min-w-0 font-display text-[clamp(20px,3vh,31px)] font-extrabold uppercase tracking-[-0.025em] text-brand-text leading-[1.03]">
                  {TENETS[1].title}
                </h3>
              </div>
              <p className="mt-3 xl:mt-4.5 font-sans text-[clamp(15px,2.35vh,21px)] leading-[1.36]">
                <ScrollBoldText text={TENETS[1].description} progress={card2WordProgress} />
              </p>
              <p className="mt-3.5 xl:mt-5 pt-2.5 border-t border-brand-text/15 font-sans text-[12px] xl:text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-brand-accent-ink">
                {TENETS[1].mandate}
              </p>
            </motion.article>

            {/* Card 3 — Upper-Right, tilted clockwise */}
            <motion.article
              initial={{ opacity: 0, x: 160, y: 12, rotate: 6.5 }}
              animate={
                card3Visible
                  ? { opacity: 1, x: 0, y: 0, rotate: 2.6 }
                  : { opacity: 0, x: 160, y: 12, rotate: 6.5 }
              }
              whileHover={{ rotate: 0.9, y: -5, zIndex: 40 }}
              transition={{ duration: 0.85, ease: EASE_SILK }}
              style={{ pointerEvents: card3Visible ? "auto" : "none" }}
              className="absolute right-[1.5%] top-[4.5%] w-[44%] z-30 bg-brand-surface border-2 border-brand-text px-6 py-5 xl:px-9 xl:py-7 shadow-[4px_4px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow will-change-transform"
            >
              <div className="flex items-center gap-3.5 xl:gap-5">
                <span className="shrink-0 select-none font-display text-[clamp(56px,8.6vh,94px)] font-black leading-[0.76] tracking-[-0.05em] text-brand-accent-ink tabular-nums">
                  {TENETS[2].id}
                </span>
                <h3 className="flex-1 min-w-0 font-display text-[clamp(20px,3vh,31px)] font-extrabold uppercase tracking-[-0.025em] text-brand-text leading-[1.03]">
                  {TENETS[2].title}
                </h3>
              </div>
              <p className="mt-3 xl:mt-4.5 font-sans text-[clamp(15px,2.35vh,21px)] leading-[1.36]">
                <ScrollBoldText text={TENETS[2].description} progress={card3WordProgress} />
              </p>
              <p className="mt-3.5 xl:mt-5 pt-2.5 border-t border-brand-text/15 font-sans text-[12px] xl:text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-brand-text">
                {TENETS[2].mandate}
              </p>
            </motion.article>
          </div>

          {/* Mobile / Tablet staggered asymmetric deck — fills stage cleanly without dead-center lump or empty voids */}
          <div className="lg:hidden w-full h-full max-w-2xl mx-auto flex flex-col justify-evenly gap-2.5 sm:gap-4 py-1">
            {TENETS.map((item, idx) => {
              const visible = idx === 0 ? card1Visible : idx === 1 ? card2Visible : card3Visible;
              const wp =
                idx === 0
                  ? card1WordProgress
                  : idx === 1
                  ? card2WordProgress
                  : card3WordProgress;
              const rot = idx === 0 ? -1.15 : idx === 1 ? 1.05 : -0.9;
              const enterX = idx === 1 ? 80 : -80;
              const alignClass =
                idx === 1
                  ? "w-[90%] sm:w-[85%] ml-auto"
                  : idx === 2
                  ? "w-[91%] sm:w-[86%] mr-auto"
                  : "w-[90%] sm:w-[85%] mr-auto";

              return (
                <motion.article
                  key={item.id}
                  initial={{ opacity: 0, x: enterX, y: 12, rotate: rot * 1.6 }}
                  animate={
                    visible
                      ? { opacity: 1, x: 0, y: 0, rotate: rot }
                      : { opacity: 0, x: enterX, y: 12, rotate: rot * 1.6 }
                  }
                  transition={{ duration: 0.7, ease: EASE_SILK }}
                  className={`relative ${alignClass} bg-brand-surface border-2 border-brand-text px-4 py-3.5 sm:px-6 sm:py-5 shadow-[3px_3px_0px_var(--color-ink)] will-change-transform`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3.5">
                    <span className="shrink-0 font-display text-3xl sm:text-5xl font-black leading-[0.8] text-brand-accent-ink tabular-nums">
                      {item.id}
                    </span>
                    <h3 className="flex-1 min-w-0 font-display text-[15.5px] sm:text-[21px] font-extrabold uppercase tracking-[-0.02em] text-brand-text leading-tight">
                      {item.title}
                    </h3>
                  </div>
                  <p className="mt-2 sm:mt-2.5 font-sans text-[13.5px] sm:text-[16px] leading-[1.38]">
                    <ScrollBoldText text={item.description} progress={wp} />
                  </p>
                  <p
                    className={`mt-2 sm:mt-2.5 pt-1.5 border-t border-brand-text/15 font-sans text-[10.5px] sm:text-[12px] font-extrabold uppercase tracking-[0.06em] ${
                      idx === 1 ? "text-right" : "text-left"
                    } ${item.mandateAccent ? "text-brand-accent-ink" : "text-brand-text"}`}
                  >
                    {item.mandate}
                  </p>
                </motion.article>
              );
            })}
          </div>
        </div>

        {/* Bottom brand orange bar matching reference */}
        <div className="w-full bg-brand-accent-ink px-4 sm:px-8 h-6 sm:h-7 flex items-center justify-between sm:justify-end gap-5 shrink-0">
          <span className="sm:hidden font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-white/85">
            Three Tenets
          </span>
          <div className="flex items-center gap-5">
          {(onReadAbout || onReadManifesto) && (
            <>
              {onReadAbout && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.1);
                    onReadAbout();
                  }}
                  className="font-mono text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.12em] text-white/90 hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  About the Mark
                </button>
              )}
              {onReadManifesto && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.1);
                    onReadManifesto();
                  }}
                  className="font-mono text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.12em] text-white hover:text-black underline underline-offset-2 cursor-pointer"
                >
                  Manifesto
                </button>
              )}
            </>
          )}
          </div>
        </div>
      </section>
    </div>
  );
}
