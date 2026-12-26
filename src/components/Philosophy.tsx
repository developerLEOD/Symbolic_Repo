import { motion } from "motion/react";
import LiquidCarveButton from "./LiquidCarveButton";

interface PhilosophyProps {
  onReadManifesto?: () => void;
  onReadAbout?: () => void;
}

export default function Philosophy({ onReadManifesto, onReadAbout }: PhilosophyProps) {
  const tenets = [
    {
      id: "01",
      title: "Refusal of Billboard Culture",
      description:
        "When you wear an oversized corporate logo, you pay to advertise another company. What you wear should communicate your own convictions, not someone else's brand equity.",
      mandate: "You are not a billboard",
    },
    {
      id: "02",
      title: "The Symbol Belongs to You",
      description:
        "Every motif represents an idea: conviction, patience, discipline, and clarity. SYMBOLIC remains secondary on interior labels so your identity stays primary.",
      mandate: "Wearer over brand",
    },
    {
      id: "03",
      title: "Objects of Weight & Intention",
      description:
        "Disposable fashion produces disposable habits. We build dense combed cotton textiles and high-fire ceramic stoneware meant for years of disciplined daily use.",
      mandate: "Intentional possession",
    },
  ];

  return (
    <section
      aria-labelledby="philosophy-heading"
      className="w-full max-w-none editorial-section bg-brand-bg border-b-2 border-brand-text"
    >
      <div className="editorial-container space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between border-b-2 border-brand-text pb-5 gap-6">
          <div>
            <h2
              id="philosophy-heading"
              className="font-display text-3xl sm:text-5xl font-extrabold uppercase tracking-[-0.03em] text-brand-text leading-[1.02]"
            >
              Why We Wear What We Wear
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {onReadAbout && (
              <LiquidCarveButton onClick={onReadAbout} variant="outline" shape="box">
                <span>About the Mark</span>
              </LiquidCarveButton>
            )}
            {onReadManifesto && (
              <LiquidCarveButton onClick={onReadManifesto} variant="primary" shape="box">
                <span>Read Manifesto</span>
              </LiquidCarveButton>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {tenets.map((item, idx) => (
            <motion.article
              key={item.id}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
              className="p-7 sm:p-8 bg-brand-surface-elevated border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] flex flex-col justify-between space-y-8"
            >
              <div className="space-y-5">
                <h3 className="font-display text-2xl font-bold uppercase tracking-[-0.02em] text-brand-text leading-snug">
                  {item.title}
                </h3>
                <p className="font-sans text-sm text-brand-text/80 leading-relaxed">
                  {item.description}
                </p>
              </div>
              <p className="pt-4 border-t border-brand-border font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-accent-ink">
                {item.mandate}
              </p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
