import { motion } from "motion/react";
import { usePerformanceMode } from "../lib/performanceMode";
import { soundManager } from "../lib/soundEffects";

interface PhilosophyProps {
  onReadManifesto?: () => void;
  onReadAbout?: () => void;
}

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

export default function Philosophy({ onReadManifesto, onReadAbout }: PhilosophyProps) {
  const { isOptimizedMode } = usePerformanceMode();

  const tenets = [
    {
      id: "1",
      title: "Refusal of Billboard Culture",
      description:
        "When you wear an oversized corporate logo, you pay to advertise another company. What you wear should communicate your own convictions, not someone else's brand equity.",
      mandate: "You are not a billboard",
    },
    {
      id: "2",
      title: "The Symbol Belongs to You",
      description:
        "Every motif represents an idea: conviction, patience, discipline, and clarity. SYMBOLIC remains secondary on interior labels so your identity stays primary.",
      mandate: "Wearer over brand",
    },
    {
      id: "3",
      title: "Objects of Weight & Intention",
      description:
        "Disposable fashion produces disposable habits. We build dense combed cotton textiles and high-fire ceramic stoneware meant for years of disciplined daily use.",
      mandate: "Intentional possession",
    },
  ];

  return (
    <section
      aria-labelledby="philosophy-heading"
      className="w-full max-w-none py-14 sm:py-20 bg-white border-b-2 border-black overflow-hidden"
    >
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16 space-y-8 sm:space-y-10">
        <div className="relative flex flex-col md:flex-row md:items-end justify-between pb-5 gap-5">
          <motion.h2
            id="philosophy-heading"
            initial={isOptimizedMode ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: isOptimizedMode ? 0 : 0.5, ease: EASE_EDITORIAL }}
            className="text-3xl sm:text-5xl font-extrabold uppercase tracking-[-0.03em] text-black leading-[1.0]"
          >
            Why We Wear What We Wear
          </motion.h2>
          <motion.div
            initial={isOptimizedMode ? false : { opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: isOptimizedMode ? 0 : 0.45, delay: isOptimizedMode ? 0 : 0.08, ease: EASE_EDITORIAL }}
            className="flex flex-wrap items-center gap-3 shrink-0"
          >
            {onReadAbout && (
              <motion.button
                type="button"
                whileHover={isOptimizedMode ? undefined : { y: -2 }}
                whileTap={isOptimizedMode ? undefined : { scale: 0.97 }}
                transition={{ duration: 0.14, ease: EASE_EDITORIAL }}
                onClick={() => {
                  soundManager.playClick(0.1);
                  onReadAbout();
                }}
                className="px-5 py-2.5 bg-white hover:bg-black text-black hover:text-white border border-black shadow-[2px_2px_0px_#000000] text-xs font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer"
              >
                About the Mark
              </motion.button>
            )}
            {onReadManifesto && (
              <motion.button
                type="button"
                whileHover={isOptimizedMode ? undefined : { y: -2 }}
                whileTap={isOptimizedMode ? undefined : { scale: 0.97 }}
                transition={{ duration: 0.14, ease: EASE_EDITORIAL }}
                onClick={() => {
                  soundManager.playClick(0.1);
                  onReadManifesto();
                }}
                className="px-5 py-2.5 bg-black hover:bg-[#ff4500] text-white border border-black shadow-[2px_2px_0px_#ff4500] text-xs font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer"
              >
                Read Manifesto
              </motion.button>
            )}
          </motion.div>

          {/* Animated Hairline Divider */}
          <motion.div
            aria-hidden="true"
            initial={isOptimizedMode ? false : { scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: isOptimizedMode ? 0 : 0.65, ease: EASE_EDITORIAL }}
            style={{ transformOrigin: "left" }}
            className="absolute bottom-0 inset-x-0 h-[2px] bg-black"
          />
        </div>

        <motion.div
          initial={isOptimizedMode ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: isOptimizedMode ? 0 : 0.45, ease: EASE_EDITORIAL }}
          className="grid grid-cols-1 md:grid-cols-3 border-2 border-black divide-y-2 md:divide-y-0 md:divide-x-2 divide-black bg-white shadow-[4px_4px_0px_#000000]"
        >
          {tenets.map((item, idx) => (
            <motion.article
              key={item.id}
              initial={isOptimizedMode ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: isOptimizedMode ? 0 : 0.45,
                delay: isOptimizedMode ? 0 : idx * 0.08,
                ease: EASE_EDITORIAL,
              }}
              className="group p-5 sm:p-7 md:p-5 lg:p-7 xl:p-8 flex flex-col justify-between gap-5 sm:gap-6 transition-colors hover:bg-black/[0.015]"
            >
              <div className="space-y-4 sm:space-y-5">
                <div className="flex items-center gap-3 sm:gap-4 md:gap-3 lg:gap-4">
                  <span className="shrink-0 select-none font-display text-[68px] sm:text-[78px] md:text-[58px] lg:text-[72px] xl:text-[84px] font-black leading-[0.76] tracking-[-0.05em] text-[#ff4500] tabular-nums transition-transform duration-200 group-hover:translate-x-0.5">
                    {item.id}
                  </span>
                  <h3 className="flex-1 min-w-0 text-2xl sm:text-[28px] md:text-lg lg:text-2xl xl:text-[28px] font-extrabold uppercase tracking-[-0.025em] text-black leading-[1.06]">
                    {item.title}
                  </h3>
                </div>

                <p className="w-full text-[15px] sm:text-base md:text-sm lg:text-[15px] xl:text-base text-black/75 leading-relaxed">
                  {item.description}
                </p>
              </div>

              <p className="w-full pt-4 border-t border-black/15 text-[11px] font-bold uppercase tracking-[0.1em] text-black group-hover:text-[#ff4500] transition-colors">
                {item.mandate}
              </p>
            </motion.article>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
