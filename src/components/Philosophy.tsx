import { motion } from "motion/react";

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
      className="w-full max-w-none py-14 sm:py-20 bg-white border-b-2 border-black"
    >
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16 space-y-8 sm:space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between border-b-2 border-black pb-5 gap-5">
          <h2
            id="philosophy-heading"
            className="text-3xl sm:text-5xl font-extrabold uppercase tracking-[-0.03em] text-black leading-[1.0]"
          >
            Why We Wear What We Wear
          </h2>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {onReadAbout && (
              <button
                type="button"
                onClick={onReadAbout}
                className="px-5 py-2.5 bg-white hover:bg-black text-black hover:text-white border border-black shadow-[2px_2px_0px_#000000] text-xs font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer"
              >
                About the Mark
              </button>
            )}
            {onReadManifesto && (
              <button
                type="button"
                onClick={onReadManifesto}
                className="px-5 py-2.5 bg-black hover:bg-[#ff4500] text-white border border-black shadow-[2px_2px_0px_#ff4500] text-xs font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer"
              >
                Read Manifesto
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 border-2 border-black divide-y-2 md:divide-y-0 md:divide-x-2 divide-black bg-white shadow-[4px_4px_0px_#000000]">
          {tenets.map((item, idx) => (
            <motion.article
              key={item.id}
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.3, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
              className="p-6 sm:p-8 flex flex-col justify-between space-y-6"
            >
              <div className="space-y-3">
                <span className="inline-block text-xs font-bold uppercase tracking-[0.12em] text-[#ff4500] tabular-nums">
                  {item.id}
                </span>
                <h3 className="text-xl sm:text-2xl font-bold uppercase tracking-[-0.02em] text-black leading-snug">
                  {item.title}
                </h3>
                <p className="text-sm text-black/75 leading-relaxed">
                  {item.description}
                </p>
              </div>
              <p className="pt-4 border-t border-black/15 text-[11px] font-bold uppercase tracking-[0.1em] text-black">
                {item.mandate}
              </p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
