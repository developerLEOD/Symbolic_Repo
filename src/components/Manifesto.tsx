import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Share2, Check } from "lucide-react";
import LiquidCarveButton from "./LiquidCarveButton";
import { usePerformanceMode } from "../lib/performanceMode";
import { useLoaderAnimationReady } from "../lib/loaderState";
import { copyTextWithFallback } from "../lib/clipboard";
import { useToast } from "../lib/toastService";
import { soundManager } from "../lib/soundEffects";
import SixObservationsStrip from "./SixObservationsStrip";

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

interface ManifestoProps {
  onBack: () => void;
  onAbout?: () => void;
}

export default function Manifesto({ onBack, onAbout }: ManifestoProps) {
  const { isOptimizedMode } = usePerformanceMode();
  const animationsReady = useLoaderAnimationReady();
  const { showToast } = useToast();
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    document.title = "SYMBOLIC // Foundational Manifesto & Doctrine";
  }, []);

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

        {/* Primary Axiom & Conviction Asymmetric Spread */}
        <section
          key={animationsReady ? "manifesto-cards-ready" : "manifesto-cards-hold"}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch overflow-x-clip"
        >
          <motion.div
            initial={isOptimizedMode ? false : { opacity: 0, x: -160, y: 28, rotate: -9 }}
            whileInView={animationsReady ? { opacity: 1, x: 0, y: 0, rotate: -1.5 } : undefined}
            onViewportEnter={() => {
              if (animationsReady) {
                window.setTimeout(() => soundManager.playCardSlide("left", 0.11), 65);
              }
            }}
            viewport={{ once: true, amount: "some" }}
            whileHover={{ rotate: 0, y: -4 }}
            onMouseEnter={() => soundManager.playHover(0.05)}
            transition={animationsReady ? { duration: 0.78, delay: 0.08, ease: EASE_EDITORIAL } : { duration: 0 }}
            className="lg:col-span-7 bg-brand-surface border-2 border-brand-text p-7 sm:p-9 shadow-[6px_6px_0px_var(--color-ink)] hover:shadow-[8px_8px_0px_var(--color-ink)] transition-shadow flex flex-col justify-between space-y-6 cursor-default will-change-transform"
          >
            <div className="space-y-6">
              <h2 className="font-mono text-2xl sm:text-3xl xl:text-4xl font-black uppercase text-brand-text tracking-tight leading-tight">
                SELF-REPRESENTATION OVER CORPORATE PROMOTION.
              </h2>
              <div className="font-mono text-xs sm:text-sm normal-case space-y-4 text-brand-text/85 leading-relaxed">
                <p>
                  Most contemporary clothing turns the wearer into an unpaid advertising surface for multinational logos. People wear brands to signal external status rather than internal conviction.
                </p>
                <p>
                  SYMBOLIC flips this relationship. We keep our branding secondary on interior tags, making the graphic space on the garment a canvas for symbols that communicate personal identity, resilience, and our Deen.
                </p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={isOptimizedMode ? false : { opacity: 0, x: 160, y: 28, rotate: 9 }}
            whileInView={animationsReady ? { opacity: 1, x: 0, y: 0, rotate: 1.5 } : undefined}
            onViewportEnter={() => {
              if (animationsReady) {
                window.setTimeout(() => soundManager.playCardSlide("right", 0.11), 165);
              }
            }}
            viewport={{ once: true, amount: "some" }}
            whileHover={{ rotate: 0, y: -4 }}
            onMouseEnter={() => soundManager.playHover(0.05)}
            transition={animationsReady ? { duration: 0.78, delay: 0.18, ease: EASE_EDITORIAL } : { duration: 0 }}
            className="lg:col-span-5 bg-brand-text text-brand-bg p-7 sm:p-9 border-2 border-brand-text flex flex-col justify-between shadow-[6px_6px_0px_var(--color-ink)] hover:shadow-[8px_8px_0px_var(--color-ink)] transition-shadow cursor-default will-change-transform"
          >
            <div className="space-y-4">
              <p className="font-mono text-xl sm:text-2xl xl:text-[26px] font-black uppercase leading-snug">
                &ldquo;WE CHOOSE TO WEAR WHAT WE STAND FOR, RATHER THAN TURNING OURSELVES INTO WALKING BANNERS FOR OTHER BRANDS.&rdquo;
              </p>
            </div>
            <div className="pt-6 border-t border-brand-bg/20 font-mono text-[10px] uppercase tracking-widest text-brand-accent font-bold flex items-center gap-2">
              <span className="inline-flex flex-col items-end">
                <span className="text-brand-bg text-[11px] font-black leading-tight">SYMBOLIC</span>
                <span className="text-[8.5px] font-bold italic text-brand-accent leading-none">MUSLIMS</span>
              </span>
              <span className="text-brand-bg/65">// SERIES 01</span>
            </div>
          </motion.div>
        </section>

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
