import { motion } from "motion/react";
import { ArrowRight, BookOpen } from "lucide-react";
import { soundManager } from "../lib/soundEffects";
import { usePerformanceMode } from "../lib/performanceMode";

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

interface ManifestoBridgeProps {
  onAbout: () => void;
  onManifesto: () => void;
}

export default function ManifestoBridge({ onAbout, onManifesto }: ManifestoBridgeProps) {
  const { isOptimizedMode } = usePerformanceMode();

  return (
    <section
      aria-labelledby="manifesto-bridge-heading"
      className="relative w-full max-w-none py-14 sm:py-16 lg:py-20 sym-frosted-screen border-b-2 border-brand-text overflow-hidden"
    >
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-6 items-stretch">
          {/* Left Philosophy & Manifesto Statement Card — subtle artifact-style tilt */}
          <motion.div
            initial={isOptimizedMode ? false : { opacity: 0, y: 18, rotate: -0.8 }}
            whileInView={{ opacity: 1, y: 0, rotate: -0.8 }}
            whileHover={isOptimizedMode ? undefined : { rotate: 0, y: -3 }}
            viewport={{ once: true, amount: "some" }}
            transition={{ duration: isOptimizedMode ? 0 : 0.45, ease: EASE_EDITORIAL }}
            className="lg:col-span-7 relative z-10 bg-brand-surface border-2 border-brand-text p-6 sm:p-8 lg:p-10 shadow-[5px_5px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-accent-ink)] transition-shadow flex flex-col justify-between gap-6 will-change-transform"
          >
            <h2
              id="manifesto-bridge-heading"
              className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold uppercase tracking-[-0.035em] leading-[0.95] text-brand-text"
            >
              Wear what you{" "}
              <span className="text-brand-accent-ink">stand for.</span>
            </h2>

            <p className="font-sans text-sm sm:text-base lg:text-[17px] text-brand-text/80 leading-relaxed max-w-4xl">
              Modern fashion asks you to pay to advertise someone else&rsquo;s logo.{" "}
              <strong className="font-bold text-brand-text">SYMBOLIC</strong> exists for those who refuse to be walking billboards&mdash;every piece puts your conviction, discipline, and identity first, while the mark itself stays quiet on the inside.
            </p>

            <div className="pt-4 border-t border-brand-text/15 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] sm:text-xs font-bold uppercase tracking-[0.12em] text-brand-text/75">
              <span>Wearer</span>
              <span aria-hidden="true" className="text-brand-accent-ink">&rarr;</span>
              <span>Symbol</span>
              <span aria-hidden="true" className="text-brand-accent-ink">&rarr;</span>
              <span>Artifact</span>
              <span aria-hidden="true" className="text-brand-accent-ink">&rarr;</span>
              <span className="text-brand-text/45">Brand</span>
            </div>
          </motion.div>

          {/* Right Action Card — opposite subtle artifact-style tilt, slightly overlapping on desktop */}
          <motion.div
            initial={isOptimizedMode ? false : { opacity: 0, y: 22, rotate: 0.9 }}
            whileInView={{ opacity: 1, y: 0, rotate: 0.9 }}
            whileHover={isOptimizedMode ? undefined : { rotate: 0, y: -3 }}
            viewport={{ once: true, amount: "some" }}
            transition={{
              duration: isOptimizedMode ? 0 : 0.48,
              delay: isOptimizedMode ? 0 : 0.08,
              ease: EASE_EDITORIAL,
            }}
            className="lg:col-span-5 lg:-ml-4 relative z-20 bg-brand-surface border-2 border-brand-text p-6 sm:p-8 lg:p-10 shadow-[5px_5px_0px_var(--color-ink)] hover:shadow-[7px_7px_0px_var(--color-ink)] transition-shadow flex flex-col justify-between gap-6 will-change-transform"
          >
            <div className="space-y-3">
              <h3 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-[-0.03em] leading-[1.0] text-brand-text">
                Identity, made physical.
              </h3>
              <p className="font-sans text-sm sm:text-[15px] text-brand-text/75 leading-relaxed">
                Explore the meaning behind our mark and read the doctrine shaping every heavyweight garment, vessel, and object before browsing the collection.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center gap-3 pt-2">
              <motion.button
                type="button"
                whileHover={isOptimizedMode ? undefined : { y: -1 }}
                whileTap={isOptimizedMode ? undefined : { scale: 0.98 }}
                onClick={() => {
                  soundManager.playClick(0.14);
                  onAbout();
                }}
                className="flex-1 justify-center px-6 py-3.5 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg font-sans text-xs sm:text-[13px] font-bold uppercase tracking-[0.1em] border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:shadow-[4px_4px_0px_var(--color-ink)] transition-colors flex items-center gap-2.5 cursor-pointer group whitespace-nowrap"
              >
                <span>About the Mark</span>
                <ArrowRight
                  size={15}
                  aria-hidden="true"
                  className="group-hover:translate-x-0.5 transition-transform shrink-0"
                />
              </motion.button>

              <motion.button
                type="button"
                whileHover={isOptimizedMode ? undefined : { y: -1 }}
                whileTap={isOptimizedMode ? undefined : { scale: 0.98 }}
                onClick={() => {
                  soundManager.playClick(0.12);
                  onManifesto();
                }}
                className="flex-1 justify-center px-6 py-3.5 bg-brand-text hover:bg-brand-accent-ink text-brand-bg hover:text-white font-sans text-xs sm:text-[13px] font-bold uppercase tracking-[0.1em] border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:shadow-[4px_4px_0px_var(--color-ink)] transition-colors flex items-center gap-2.5 cursor-pointer group whitespace-nowrap"
              >
                <BookOpen
                  size={15}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>Manifesto</span>
              </motion.button>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
