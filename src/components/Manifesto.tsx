import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Share2, Check } from "lucide-react";
import LiquidCarveButton from "./LiquidCarveButton";
import { usePerformanceMode } from "../lib/performanceMode";
import { copyTextWithFallback } from "../lib/clipboard";
import { useToast } from "../lib/toastService";
import { soundManager } from "../lib/soundEffects";

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

interface ManifestoProps {
  onBack: () => void;
  onAbout?: () => void;
}

const observations = [
  {
    code: "01",
    title: "YOU ARE NOT CORPORATE BILLBOARD SPACE",
    body: "Modern streetwear and fashion ask you to pay high prices to become walking advertisements for another company's logo. What you wear should communicate your own values and identity—not increase another brand's equity."
  },
  {
    code: "02",
    title: "THE SYMBOL BELONGS TO THE WEARER",
    body: "A symbol printed on your chest should express something about who you are: conviction, discipline, patience, and purpose. SYMBOLIC remains discreet on the interior label because the primary canvas belongs to you."
  },
  {
    code: "03",
    title: "CONFIDENT, UNAPOLOGETIC IDENTITY",
    body: "Muslim identity is not a decorative novelty or a fleeting subculture trend. It is a profound worldview defined by dignity, restraint, and unwavering conviction. We express this through sharp, deliberate, uncompromising form."
  },
  {
    code: "04",
    title: "PERMANENCE OVER THE DROP CYCLE",
    body: "Disposable fast fashion manufactures disposable identity. We build dense 400 GSM combed cotton and high-fire stoneware designed for repeated daily wear and study."
  },
  {
    code: "05",
    title: "THE HIERARCHY OF WEARING",
    body: "WEARER → STATEMENT & SYMBOL → ARTIFACT → BRAND. In that exact order. The brand is merely the maker; the statement is yours."
  },
  {
    code: "06",
    title: "OWN LESS, STAND FOR MORE",
    body: "Reject mindless accumulation. Choose deliberate pieces that represent what you refuse to compromise on, and wear them with intentionality."
  }
];

export default function Manifesto({ onBack, onAbout }: ManifestoProps) {
  const { isOptimizedMode } = usePerformanceMode();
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
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.65, ease: EASE_EDITORIAL }}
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

        {/* Full-Width Horizontal Folio Header */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end border-b-2 border-brand-text pb-10 sm:pb-12">
          <motion.div
            initial={isOptimizedMode ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, ease: EASE_EDITORIAL }}
            className="lg:col-span-7 space-y-4"
          >
            <h1 className="font-display text-5xl sm:text-7xl xl:text-8xl font-extrabold uppercase text-brand-text leading-[0.9] tracking-[-0.04em]">
              Wear what you stand for.
            </h1>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 48, rotate: 2.4 }}
            animate={{ opacity: 1, x: 0, rotate: 1.2 }}
            whileHover={{ rotate: 0, y: -3 }}
            transition={{ duration: 0.62, delay: 0.08, ease: EASE_EDITORIAL }}
            className="lg:col-span-5 space-y-4 border-2 border-brand-text bg-brand-surface-elevated p-6 sm:p-7 shadow-[5px_5px_0px_var(--color-ink)] will-change-transform"
          >
            <p className="font-sans text-sm sm:text-base text-brand-text leading-relaxed">
              <strong className="font-display font-extrabold uppercase tracking-tight">SYMBOLIC</strong>{" "}
              <span className="font-sans text-xs font-semibold italic uppercase text-brand-accent-ink mr-1">Muslims</span>
              exists for those who refuse to be walking billboards. We create heavyweight garments, headwear, and vessels where the symbol represents the wearer&apos;s identity&mdash;not a brand&apos;s corporate status.
            </p>
            <p className="font-sans text-sm text-brand-text/75 leading-relaxed">
              What we choose to possess and wear should communicate what we stand for.
            </p>
          </motion.div>
        </section>

        {/* Primary Axiom & Conviction Asymmetric Spread */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          <motion.div
            initial={{ opacity: 0, x: -56, rotate: -2.6 }}
            whileInView={{ opacity: 1, x: 0, rotate: -1.3 }}
            viewport={{ once: true, amount: 0.12 }}
            whileHover={{ rotate: 0, y: -4 }}
            transition={{ duration: 0.6, ease: EASE_EDITORIAL }}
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
            initial={{ opacity: 0, x: 56, rotate: 2.6 }}
            whileInView={{ opacity: 1, x: 0, rotate: 1.3 }}
            viewport={{ once: true, amount: 0.12 }}
            whileHover={{ rotate: 0, y: -4 }}
            transition={{ duration: 0.6, delay: 0.08, ease: EASE_EDITORIAL }}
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

        {/* Six Observations Wide Fluid Grid */}
        <section className="space-y-8">
          <div className="border-b-2 border-brand-text pb-4 flex flex-wrap justify-between items-end gap-4">
            <div>
              <h3 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-[-0.025em] text-brand-text">
                The Six Observations
              </h3>
            </div>
            <span className="meta-label">
              Wearer &rarr; Symbol &rarr; Artifact &rarr; Brand
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 lg:gap-8">
            {observations.map((item, idx) => {
              const tilt = idx % 3 === 0 ? -1.4 : idx % 3 === 1 ? 1.1 : -0.9;
              const enterX = idx % 2 === 0 ? -30 : 30;
              return (
              <motion.div
                key={item.code}
                initial={{ opacity: 0, x: enterX, y: 14, rotate: tilt * 1.9 }}
                whileInView={{ opacity: 1, x: 0, y: 0, rotate: tilt }}
                viewport={{ once: true, amount: 0.15 }}
                whileHover={{ rotate: 0, y: -4 }}
                transition={{
                  duration: 0.55,
                  delay: idx * 0.05,
                  ease: EASE_EDITORIAL,
                }}
                className="relative bg-brand-surface-elevated border-2 border-brand-text p-6 sm:p-7 space-y-4 shadow-[5px_5px_0px_var(--color-ink)] hover:shadow-[8px_8px_0px_var(--color-ink)] transition-shadow flex flex-col justify-between will-change-transform"
              >
                <span className="font-display text-4xl font-black leading-none text-brand-accent-ink tabular-nums">
                  {item.code}
                </span>
                <div className="space-y-3">
                  <h4 className="font-display text-lg font-bold uppercase tracking-[-0.015em] text-brand-text leading-snug">
                    {item.title}
                  </h4>
                  <p className="font-sans text-sm text-brand-text/80 leading-relaxed">
                    {item.body}
                  </p>
                </div>
              </motion.div>
              );
            })}
          </div>
        </section>

        {/* Full-Width Horizontal Bottom Action Strip */}
        <motion.section
          initial={{ opacity: 0, y: 22, rotate: -1.1 }}
          whileInView={{ opacity: 1, y: 0, rotate: -0.5 }}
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
