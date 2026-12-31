import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Share2, Check } from "lucide-react";
import LiquidCarveButton from "./LiquidCarveButton";
import { usePerformanceMode } from "../lib/performanceMode";
import { useLoaderAnimationReady } from "../lib/loaderState";
import { useThemeMode } from "../lib/themeMode";
import { copyTextWithFallback } from "../lib/clipboard";
import { useToast } from "../lib/toastService";
import { soundManager } from "../lib/soundEffects";
import { applyWordBoldWave, countBoldedWords, splitWords } from "../lib/wordBoldWave";
import SixObservationsStrip from "./SixObservationsStrip";

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

const CARD1_HEADLINE = "SELF-REPRESENTATION OVER CORPORATE PROMOTION.";
const CARD1_PARA_1 =
  "Most contemporary clothing turns the wearer into an unpaid advertising surface for multinational logos. People wear brands to signal external status rather than internal conviction.";
const CARD1_PARA_2 =
  "SYMBOLIC flips this relationship. We keep our branding secondary on interior tags, making the graphic space on the garment a canvas for symbols that communicate personal identity, resilience, and our Deen.";
const CARD2_QUOTE =
  "\u201CWE CHOOSE TO WEAR WHAT WE STAND FOR, RATHER THAN TURNING OURSELVES INTO WALKING BANNERS FOR OTHER BRANDS.\u201D";

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

interface ManifestoProps {
  onBack: () => void;
  onAbout?: () => void;
}

export default function Manifesto({ onBack, onAbout }: ManifestoProps) {
  const { isOptimizedMode } = usePerformanceMode();
  const animationsReady = useLoaderAnimationReady();
  const { isDark } = useThemeMode();
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const { showToast } = useToast();
  const [copiedLink, setCopiedLink] = useState(false);
  const [card1Entered, setCard1Entered] = useState(false);
  const [card2Entered, setCard2Entered] = useState(false);

  const cardsTrackRef = useRef<HTMLDivElement | null>(null);
  const cardsFrameRef = useRef<HTMLDivElement | null>(null);
  const cardsSectionRef = useRef<HTMLElement | null>(null);
  const card1Ref = useRef<HTMLDivElement | null>(null);
  const card2Ref = useRef<HTMLDivElement | null>(null);

  const c1HeadRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const c1P1Refs = useRef<Array<HTMLSpanElement | null>>([]);
  const c1P2Refs = useRef<Array<HTMLSpanElement | null>>([]);
  const c2QuoteRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const refreshThemeRef = useRef<(() => void) | null>(null);

  const c1HeadWords = useMemo(() => splitWords(CARD1_HEADLINE), []);
  const c1P1Words = useMemo(() => splitWords(CARD1_PARA_1), []);
  const c1P2Words = useMemo(() => splitWords(CARD1_PARA_2), []);
  const c2QuoteWords = useMemo(() => splitWords(CARD2_QUOTE), []);

  useEffect(() => {
    document.title = "SYMBOLIC // Foundational Manifesto & Doctrine";
  }, []);

  useEffect(() => {
    refreshThemeRef.current?.();
  }, [isDark]);

  // Smooth scroll-driven word bolding & letterpress tick audio for the two asymmetric spread cards
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = mq.matches || isOptimizedMode;

    const currentP = { c1h: 0, c1p1: 0, c1p2: 0, c2q: 0 };
    const targetP = { c1h: 0, c1p1: 0, c1p2: 0, c2q: 0 };
    const prevBold = { c1h: 0, c1p1: 0, c1p2: 0, c2q: 0 };
    const settled = { c1p2: false, c2q: false };

    let rafId: number | null = null;
    let lastTs = 0;

    const applyWaves = (emitAudio: boolean) => {
      const darkNow =
        isDarkRef.current || document.documentElement.classList.contains("dark");

      applyWordBoldWave(c1HeadRefs.current, currentP.c1h, {
        reduced,
        isDarkMode: darkNow,
        maxStroke: "0.012em",
        restOpacity: 0.42,
        spread: 0.88,
        span: 0.12,
      });
      applyWordBoldWave(c1P1Refs.current, currentP.c1p1, {
        reduced,
        isDarkMode: darkNow,
        maxStroke: 0.55,
        restOpacity: 0.36,
        spread: 0.92,
        span: 0.08,
      });
      applyWordBoldWave(c1P2Refs.current, currentP.c1p2, {
        reduced,
        isDarkMode: darkNow,
        maxStroke: 0.55,
        restOpacity: 0.36,
        spread: 0.92,
        span: 0.08,
      });
      applyWordBoldWave(c2QuoteRefs.current, currentP.c2q, {
        reduced,
        isDarkMode: darkNow,
        inverted: true,
        maxStroke: "0.012em",
        restOpacity: 0.36,
        spread: 0.92,
        span: 0.08,
      });

      const hBold = countBoldedWords(c1HeadWords.length, currentP.c1h, reduced, 0.88, 0.12);
      const p1Bold = countBoldedWords(c1P1Words.length, currentP.c1p1, reduced, 0.92, 0.08);
      const p2Bold = countBoldedWords(c1P2Words.length, currentP.c1p2, reduced, 0.92, 0.08);
      const qBold = countBoldedWords(c2QuoteWords.length, currentP.c2q, reduced, 0.92, 0.08);

      if (emitAudio && !reduced) {
        if (hBold > prevBold.c1h) {
          soundManager.playWordBoldTick(hBold - 1, c1HeadWords.length, { pitchOffset: 0.94 });
        } else if (p1Bold > prevBold.c1p1) {
          soundManager.playWordBoldTick(p1Bold - 1, c1P1Words.length, { pitchOffset: 1.0 });
        } else if (p2Bold > prevBold.c1p2) {
          soundManager.playWordBoldTick(p2Bold - 1, c1P2Words.length, { pitchOffset: 1.05 });
          if (p2Bold === c1P2Words.length && !settled.c1p2) {
            settled.c1p2 = true;
            soundManager.playTextSettle(0.055);
          }
        } else if (qBold > prevBold.c2q) {
          soundManager.playWordBoldTick(qBold - 1, c2QuoteWords.length, {
            pitchOffset: 0.89,
            isAccent: qBold === c2QuoteWords.length,
          });
          if (qBold === c2QuoteWords.length && !settled.c2q) {
            settled.c2q = true;
            soundManager.playTextSettle(0.062);
          }
        }
      }

      if (p2Bold < Math.floor(c1P2Words.length * 0.5)) settled.c1p2 = false;
      if (qBold < Math.floor(c2QuoteWords.length * 0.5)) settled.c2q = false;

      prevBold.c1h = hBold;
      prevBold.c1p1 = p1Bold;
      prevBold.c1p2 = p2Bold;
      prevBold.c2q = qBold;
    };

    const computeTargets = () => {
      if (reduced) {
        targetP.c1h = 1;
        targetP.c1p1 = 1;
        targetP.c1p2 = 1;
        targetP.c2q = 1;
        return;
      }

      const vh = window.innerHeight || 800;
      const isDesktop = window.innerWidth >= 1024;
      const track = cardsTrackRef.current;
      const frame = cardsFrameRef.current;
      const c1 = card1Ref.current;
      const c2 = card2Ref.current;

      if (isDesktop && track && frame) {
        const headerOffset =
          parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue(
              "--sym-header-offset"
            )
          ) || 64;
        const tRect = track.getBoundingClientRect();
        const frameH = frame.offsetHeight || Math.max(1, vh - headerOffset);
        const maxScroll = Math.max(1, tRect.height - frameH);
        const overall = clamp01((headerOffset - tRect.top) / maxScroll);

        // Strictly sequential while pinned dead-center in viewport:
        // Card 1 completes first, brief pause, Card 2 completes at 0.86, holds bold until 1.0
        targetP.c1h = clamp01(overall / 0.12);
        targetP.c1p1 = clamp01((overall - 0.12) / 0.22);
        targetP.c1p2 = clamp01((overall - 0.34) / 0.22);
        targetP.c2q = clamp01((overall - 0.6) / 0.26);
        return;
      }

      // Mobile / tablet stacked layout: finish each card while fully inside viewport
      if (c1) {
        const r1 = c1.getBoundingClientRect();
        const start1 = vh * 0.86;
        const end1 = Math.max(vh * 0.32, vh * 0.56 - r1.height * 0.35);
        const p1 = clamp01((start1 - r1.top) / Math.max(1, start1 - end1));
        targetP.c1h = clamp01(p1 / 0.18);
        targetP.c1p1 = clamp01((p1 - 0.18) / 0.38);
        targetP.c1p2 = clamp01((p1 - 0.56) / 0.44);
      }

      if (c2) {
        const r2 = c2.getBoundingClientRect();
        const start2 = vh * 0.86;
        const end2 = Math.max(vh * 0.34, vh * 0.6 - r2.height * 0.35);
        const p2 = clamp01((start2 - r2.top) / Math.max(1, start2 - end2));
        targetP.c2q = clamp01(p2 / 0.92);
      }
    };

    const tick = (ts: number) => {
      rafId = null;
      const dt = Math.min(0.05, Math.max(0.001, lastTs ? (ts - lastTs) / 1000 : 0.016));
      lastTs = ts;

      if (reduced) {
        currentP.c1h = 1;
        currentP.c1p1 = 1;
        currentP.c1p2 = 1;
        currentP.c2q = 1;
        applyWaves(false);
        return;
      }

      const alpha = 1 - Math.exp(-dt * 14);
      let maxDiff = 0;

      (Object.keys(currentP) as Array<keyof typeof currentP>).forEach((k) => {
        const diff = targetP[k] - currentP[k];
        if (Math.abs(diff) < 0.002) {
          currentP[k] = targetP[k];
        } else {
          currentP[k] += diff * alpha;
          maxDiff = Math.max(maxDiff, Math.abs(targetP[k] - currentP[k]));
        }
      });

      applyWaves(true);

      if (maxDiff >= 0.002) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        lastTs = 0;
      }
    };

    const scheduleFrame = () => {
      computeTargets();
      if (reduced) {
        currentP.c1h = 1;
        currentP.c1p1 = 1;
        currentP.c1p2 = 1;
        currentP.c2q = 1;
        applyWaves(false);
        return;
      }
      if (rafId === null) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onMqChange = (e: MediaQueryListEvent) => {
      reduced = e.matches || isOptimizedMode;
      scheduleFrame();
    };

    // Initial silent paint
    computeTargets();
    currentP.c1h = targetP.c1h;
    currentP.c1p1 = targetP.c1p1;
    currentP.c1p2 = targetP.c1p2;
    currentP.c2q = targetP.c2q;
    applyWaves(false);

    refreshThemeRef.current = () => applyWaves(false);

    mq.addEventListener("change", onMqChange);
    window.addEventListener("scroll", scheduleFrame, { passive: true });
    window.addEventListener("resize", scheduleFrame, { passive: true });

    return () => {
      refreshThemeRef.current = null;
      mq.removeEventListener("change", onMqChange);
      window.removeEventListener("scroll", scheduleFrame);
      window.removeEventListener("resize", scheduleFrame);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [animationsReady, c1HeadWords.length, c1P1Words.length, c1P2Words.length, c2QuoteWords.length, isOptimizedMode]);

  const handleCopyManifestoLink = async () => {
    soundManager.playClick(0.08);
    const ok = await copyTextWithFallback(window.location.href);
    if (ok) {
      setCopiedLink(true);
      showToast({
        title: "Link Copied",
        description: "Manifesto URL copied to clipboard.",
        tone: "accent",
      });
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const c1InnerShown = isOptimizedMode || (animationsReady && card1Entered);
  const c2InnerShown = isOptimizedMode || (animationsReady && card2Entered);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="w-full max-w-none min-h-screen sym-frosted-screen pb-20 border-b-2 border-brand-text overflow-x-clip"
    >
      {/* Top edge-to-edge brand orange stripe matching Home editorial posters */}
      <motion.div
        initial={{ scaleX: 0.94 }}
        animate={{ scaleX: animationsReady ? 1 : 0.94 }}
        transition={animationsReady ? { duration: 0.65, ease: EASE_EDITORIAL } : { duration: 0 }}
        className="w-full h-3.5 sm:h-4 lg:h-5 bg-brand-accent-ink origin-left mb-8 sm:mb-10"
        aria-hidden="true"
      />
      <div className="editorial-container space-y-14 sm:space-y-20">
        {/* Top Utility Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.1em] text-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors border border-brand-text bg-brand-surface-elevated px-4 py-2 cursor-pointer"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Home</span>
          </button>

          <button
            type="button"
            onClick={handleCopyManifestoLink}
            aria-label="Copy link to Manifesto"
            className="inline-flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.1em] text-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors border border-brand-text bg-brand-surface-elevated px-4 py-2 cursor-pointer"
          >
            {copiedLink ? <Check size={14} className="text-brand-accent-ink" aria-hidden="true" /> : <Share2 size={14} aria-hidden="true" />}
            <span>{copiedLink ? "Link Copied" : "Share Manifesto"}</span>
          </button>
        </div>

        {/* Full-Width Centered Folio Header */}
        <section className="border-b-2 border-brand-text pb-10 sm:pb-12 text-center">
          <motion.div
            initial={isOptimizedMode ? false : { opacity: 0, y: 18 }}
            animate={animationsReady ? { opacity: 1, y: 0 } : isOptimizedMode ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
            onAnimationStart={() => {
              if (animationsReady) soundManager.playCardSlide("up", 0.065);
            }}
            transition={animationsReady ? { duration: 0.48, ease: EASE_EDITORIAL } : { duration: 0 }}
            className="mx-auto max-w-5xl"
          >
            <h1 className="font-display text-5xl sm:text-7xl xl:text-8xl font-extrabold uppercase text-brand-text leading-[0.9] tracking-[-0.04em] text-center">
              Wear what you stand for.
            </h1>
          </motion.div>
        </section>

        {/* Primary Axiom & Conviction Asymmetric Spread — pinned on desktop until both cards finish bolding */}
        <div ref={cardsTrackRef} className="relative lg:min-h-[215vh]">
          <div
            ref={cardsFrameRef}
            className="lg:sticky lg:top-[var(--sym-header-offset,4rem)] lg:h-[calc(100svh-var(--sym-header-offset,4rem))] lg:flex lg:items-center lg:py-8 overflow-x-clip"
          >
            <section
              ref={cardsSectionRef}
              key={animationsReady ? "manifesto-cards-ready" : "manifesto-cards-hold"}
              className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch"
            >
          {/* Left Light Card */}
          <motion.div
            ref={card1Ref}
            initial={isOptimizedMode ? false : { opacity: 0, x: -160, y: 32, rotate: -9, scale: 0.96 }}
            whileInView={animationsReady ? { opacity: 1, x: 0, y: 0, rotate: -1.5, scale: 1 } : undefined}
            onViewportEnter={() => {
              setCard1Entered(true);
              if (animationsReady) {
                window.setTimeout(() => soundManager.playCardSlide("left", 0.11), 60);
              }
            }}
            viewport={{ once: true, amount: "some" }}
            whileHover={{ rotate: 0, y: -4 }}
            onMouseEnter={() => soundManager.playHover(0.05)}
            transition={animationsReady ? { duration: 0.68, delay: 0.06, ease: EASE_EDITORIAL } : { duration: 0 }}
            className="lg:col-span-7 bg-brand-surface border-2 border-brand-text p-7 sm:p-9 shadow-[6px_6px_0px_var(--color-ink)] hover:shadow-[8px_8px_0px_var(--color-ink)] transition-shadow flex flex-col justify-between space-y-6 cursor-default will-change-transform"
          >
            <div className="space-y-6">
              <motion.h2
                initial={isOptimizedMode ? false : { opacity: 0, y: 18 }}
                animate={c1InnerShown ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
                transition={{ duration: 0.48, delay: 0.16, ease: EASE_EDITORIAL }}
                className="font-mono text-2xl sm:text-3xl xl:text-4xl font-black uppercase tracking-tight leading-tight"
                aria-label={CARD1_HEADLINE}
              >
                {c1HeadWords.map((word, idx) => (
                  <span key={`c1h-${idx}`}>
                    <span
                      ref={(el) => {
                        c1HeadRefs.current[idx] = el;
                      }}
                      className="about-scroll-callout inline-block"
                    >
                      {word}
                    </span>
                    {idx < c1HeadWords.length - 1 ? " " : null}
                  </span>
                ))}
              </motion.h2>
              <div className="font-mono text-xs sm:text-sm normal-case space-y-4 leading-relaxed">
                <motion.p
                  initial={isOptimizedMode ? false : { opacity: 0, y: 14 }}
                  animate={c1InnerShown ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
                  transition={{ duration: 0.48, delay: 0.26, ease: EASE_EDITORIAL }}
                  aria-label={CARD1_PARA_1}
                >
                  {c1P1Words.map((word, idx) => (
                    <span key={`c1p1-${idx}`}>
                      <span
                        ref={(el) => {
                          c1P1Refs.current[idx] = el;
                        }}
                        className="about-scroll-callout inline-block"
                      >
                        {word}
                      </span>
                      {idx < c1P1Words.length - 1 ? " " : null}
                    </span>
                  ))}
                </motion.p>
                <motion.p
                  initial={isOptimizedMode ? false : { opacity: 0, y: 14 }}
                  animate={c1InnerShown ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
                  transition={{ duration: 0.48, delay: 0.36, ease: EASE_EDITORIAL }}
                  aria-label={CARD1_PARA_2}
                >
                  {c1P2Words.map((word, idx) => (
                    <span key={`c1p2-${idx}`}>
                      <span
                        ref={(el) => {
                          c1P2Refs.current[idx] = el;
                        }}
                        className="about-scroll-callout inline-block"
                      >
                        {word}
                      </span>
                      {idx < c1P2Words.length - 1 ? " " : null}
                    </span>
                  ))}
                </motion.p>
              </div>
            </div>
          </motion.div>

          {/* Right Inverted Quote Card — enters cleanly after Card 1 lands */}
          <motion.div
            ref={card2Ref}
            initial={isOptimizedMode ? false : { opacity: 0, x: 160, y: 32, rotate: 9, scale: 0.96 }}
            whileInView={animationsReady ? { opacity: 1, x: 0, y: 0, rotate: 1.5, scale: 1 } : undefined}
            onViewportEnter={() => {
              setCard2Entered(true);
              if (animationsReady) {
                window.setTimeout(() => soundManager.playCardSlide("right", 0.11), 520);
              }
            }}
            viewport={{ once: true, amount: "some" }}
            whileHover={{ rotate: 0, y: -4 }}
            onMouseEnter={() => soundManager.playHover(0.05)}
            transition={animationsReady ? { duration: 0.68, delay: 0.52, ease: EASE_EDITORIAL } : { duration: 0 }}
            className="lg:col-span-5 bg-brand-text text-brand-bg p-7 sm:p-9 border-2 border-brand-text flex flex-col justify-between shadow-[6px_6px_0px_var(--color-ink)] hover:shadow-[8px_8px_0px_var(--color-ink)] transition-shadow cursor-default will-change-transform"
          >
            <div className="space-y-4">
              <motion.p
                initial={isOptimizedMode ? false : { opacity: 0, y: 18 }}
                animate={c2InnerShown ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
                transition={{ duration: 0.52, delay: 0.64, ease: EASE_EDITORIAL }}
                className="font-mono text-xl sm:text-2xl xl:text-[26px] font-black uppercase leading-snug"
                aria-label={CARD2_QUOTE}
              >
                {c2QuoteWords.map((word, idx) => (
                  <span key={`c2q-${idx}`}>
                    <span
                      ref={(el) => {
                        c2QuoteRefs.current[idx] = el;
                      }}
                      className="about-scroll-callout inline-block"
                    >
                      {word}
                    </span>
                    {idx < c2QuoteWords.length - 1 ? " " : null}
                  </span>
                ))}
              </motion.p>
            </div>
            <div className="pt-6 space-y-0">
              <motion.div
                initial={isOptimizedMode ? false : { scaleX: 0 }}
                animate={c2InnerShown ? { scaleX: 1 } : { scaleX: 0 }}
                transition={{ duration: 0.52, delay: 0.78, ease: EASE_EDITORIAL }}
                className="h-px w-full bg-brand-bg/20 origin-left mb-6"
                aria-hidden="true"
              />
              <motion.div
                initial={isOptimizedMode ? false : { opacity: 0, y: 10 }}
                animate={c2InnerShown ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
                transition={{ duration: 0.45, delay: 0.88, ease: EASE_EDITORIAL }}
                className="font-mono text-[10px] uppercase tracking-widest text-brand-accent font-bold flex items-center gap-2"
              >
                <span className="inline-flex flex-col items-end">
                  <span className="text-brand-bg text-[11px] font-black leading-tight">SYMBOLIC</span>
                  <span className="text-[8.5px] font-bold italic text-brand-accent leading-none">MUSLIMS</span>
                </span>
                <span className="text-brand-bg/65">// SERIES 01</span>
              </motion.div>
            </div>
          </motion.div>
            </section>
          </div>
        </div>

      </div>

      {/* Pure White Full-Bleed Editorial Six Observations with Continuous #ff4500 Scroll Strip */}
      <div className="mt-14 sm:mt-20">
        <SixObservationsStrip />
      </div>

      <div className="editorial-container mt-14 sm:mt-20">
        {/* Full-Width Horizontal Bottom Action Strip */}
        <motion.section
          initial={{ opacity: 0, y: 22, rotate: -1.1 }}
          whileInView={{ opacity: 1, y: 0, rotate: -0.5 }}
          onViewportEnter={() => soundManager.playCardSlide("up", 0.11)}
          onMouseEnter={() => soundManager.playHover(0.05)}
          whileHover={{ rotate: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.55, ease: EASE_EDITORIAL }}
          className="bg-brand-surface border-2 border-brand-text p-8 sm:p-12 shadow-[6px_6px_0px_var(--color-ink)] flex flex-col lg:flex-row lg:items-center justify-between gap-8 will-change-transform"
        >
          <div className="space-y-2 max-w-2xl">
            <h3 className="font-mono text-3xl sm:text-4xl xl:text-5xl font-black uppercase tracking-tight text-brand-text leading-none">
              CHOOSE WHAT YOU REPRESENT
            </h3>
            <p className="font-mono text-xs sm:text-sm normal-case text-brand-text/80 leading-relaxed">
              Explore heavyweight garments, clean headwear, and stoneware vessels built to communicate who you are.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 shrink-0">
            <LiquidCarveButton
              onClick={onBack}
              variant="primary"
              className="px-10 py-4 text-xs font-mono font-black"
            >
              <span>EXPLORE ALL ARTIFACTS →</span>
            </LiquidCarveButton>
            {onAbout && (
              <LiquidCarveButton
                onClick={onAbout}
                variant="outline"
                className="px-8 py-4 text-xs font-mono font-black"
              >
                <span>ABOUT THE MARK &amp; LEOD →</span>
              </LiquidCarveButton>
            )}
          </div>
        </motion.section>
      </div>
    </motion.div>
  );
}
