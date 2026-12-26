import { motion } from "motion/react";

interface SpecItem {
  id: string;
  category: string;
  headline: string;
  standard: string;
  gauge: string;
  details: string;
  rationale: string;
}

const SYSTEM_SPECIFICATIONS: SpecItem[] = [
  {
    id: "01",
    category: "Wear",
    headline: "Heavyweight Box-Cut Combed Cotton",
    standard: "400 – 450 GSM Interlock",
    gauge: "450 GSM",
    details:
      "Compact combed ring-spun cotton with high-density 2x2 collar and cuff ribbing, plus double-faced French Terry pullovers with dropped shoulders.",
    rationale:
      "Holds a composed silhouette built for years of daily wear instead of disposable fast-fashion drape.",
  },
  {
    id: "02",
    category: "Vessels",
    headline: "High-Fired Basalt Ceramic Stoneware",
    standard: "1,280°C Kiln Fired · 380 ml",
    gauge: "420 g",
    details:
      "Vitreous ceramic stoneware finished in a matte basalt mineral glaze with an ergonomic handle and debossed base seal.",
    rationale:
      "Substantial thermal mass designed for quiet morning routines and daily presence.",
  },
  {
    id: "03",
    category: "Headwear",
    headline: "6-Panel Brushed Cotton Twill",
    standard: "280 GSM Heavy Twill · Brass Clasp",
    gauge: "280 GSM",
    details:
      "Structured crown with tonal high-density embroidery and a matte anti-corrosive brass clasp with tucked strap.",
    rationale:
      "A clean profile engineered to hold its structure through travel, rain, and regular use.",
  },
  {
    id: "04",
    category: "Inscription",
    headline: "Water-Based Discharge Print",
    standard: "Breathable Pigment · Interior Tag",
    gauge: "Zero-Feel",
    details:
      "Direct-to-fiber pigment that softens with washing rather than cracking. Brand marks remain strictly inside the neck label.",
    rationale:
      "The exterior carries your conviction and message rather than acting as a corporate logo.",
  },
];

export default function SystemSpec() {
  return (
    <section
      id="system-specifications"
      aria-labelledby="system-spec-heading"
      className="w-full max-w-none editorial-section bg-brand-surface border-b-2 border-brand-text"
    >
      <div className="editorial-container space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between border-b-2 border-brand-text pb-5 gap-4">
          <div>
            <h2
              id="system-spec-heading"
              className="font-display text-3xl sm:text-5xl font-extrabold uppercase tracking-[-0.03em] text-brand-text leading-[1.02]"
            >
              Materiality &amp; Tactile Gauge
            </h2>
          </div>
          <p className="font-sans text-sm text-brand-text/75 max-w-sm leading-relaxed">
            Honest material specifications selected for durability, weight, and long-term daily use.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-6 lg:divide-x lg:divide-brand-border">
          {SYSTEM_SPECIFICATIONS.map((spec, idx) => (
            <motion.article
              key={spec.id}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
              className={`flex flex-col justify-between space-y-6 ${
                idx > 0 ? "lg:pl-6" : ""
              } border-b border-brand-border pb-6 lg:border-b-0 lg:pb-0`}
            >
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold text-brand-text tracking-[-0.02em] leading-snug">
                  {spec.headline}
                </h3>

                <p className="font-mono text-[11px] font-medium text-brand-text/70 uppercase tracking-[0.06em]">
                  {spec.standard}
                </p>

                <p className="font-sans text-sm text-brand-text/80 leading-relaxed">
                  {spec.details}
                </p>
              </div>

              <p className="pt-4 border-t border-brand-border font-sans text-xs text-brand-text/75 italic leading-relaxed">
                &ldquo;{spec.rationale}&rdquo;
              </p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
