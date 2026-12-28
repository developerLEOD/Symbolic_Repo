import React, { useEffect } from "react";
import { motion } from "motion/react";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { BUSINESS_DETAILS, LEGAL_LAST_UPDATED } from "../../data/legalInfo";

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

interface LegalPageLayoutProps {
  docCode: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export const LegalPageLayout: React.FC<LegalPageLayoutProps> = ({
  docCode,
  title,
  subtitle,
  children,
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [docCode]);

  return (
    <article
      aria-labelledby="legal-page-title"
      className="min-h-screen w-full sym-frosted-screen text-brand-text pb-20 overflow-x-clip border-b-2 border-brand-text"
    >
      {/* Top edge-to-edge brand orange stripe matching editorial poster pages */}
      <motion.div
        initial={{ scaleX: 0.94 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.6, ease: EASE_EDITORIAL }}
        className="w-full h-3.5 sm:h-4 lg:h-5 bg-brand-accent-ink origin-left mb-8 sm:mb-10"
        aria-hidden="true"
      />

      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-brand-text/25 pb-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.1em] text-brand-text hover:text-brand-accent-ink transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Storefront</span>
          </Link>

          <nav
            aria-label="Legal document navigation"
            className="flex flex-wrap gap-5 font-sans text-xs font-semibold uppercase tracking-[0.06em]"
          >
            <Link to="/privacy-policy" className="hover:text-brand-accent-ink underline underline-offset-4">
              Privacy
            </Link>
            <Link to="/terms-and-conditions" className="hover:text-brand-accent-ink underline underline-offset-4">
              Terms
            </Link>
            <Link to="/cookie-policy" className="hover:text-brand-accent-ink underline underline-offset-4">
              Cookies
            </Link>
            <Link to="/refund-policy" className="hover:text-brand-accent-ink underline underline-offset-4">
              Refunds &amp; Returns
            </Link>
          </nav>
        </div>

        {/* Tilted brutalist poster header */}
        <motion.header
          initial={{ opacity: 0, x: -48, rotate: -2.2 }}
          animate={{ opacity: 1, x: 0, rotate: -0.9 }}
          whileHover={{ rotate: 0 }}
          transition={{ duration: 0.65, ease: EASE_EDITORIAL }}
          className="mb-10 bg-brand-surface border-2 border-brand-text p-6 sm:p-8 lg:p-10 shadow-[6px_6px_0px_var(--color-ink)] flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 will-change-transform"
        >
          <div className="space-y-3">
            <h1
              id="legal-page-title"
              className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold uppercase tracking-[-0.03em] leading-[1.02]"
            >
              {title}
            </h1>
            <p className="font-sans text-sm sm:text-base text-brand-text/80 leading-relaxed max-w-4xl">
              {subtitle}
            </p>
          </div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-brand-accent-ink whitespace-nowrap shrink-0">
            Updated {LEGAL_LAST_UPDATED}
          </p>
        </motion.header>

        {/* Main document surface card with crisp poster framing */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.08, ease: EASE_EDITORIAL }}
          className="w-full bg-brand-surface/90 border-2 border-brand-text p-6 sm:p-8 lg:p-10 shadow-[5px_5px_0px_var(--color-ink)] space-y-8 text-sm sm:text-base leading-relaxed"
        >
          {children}
        </motion.div>

        {/* Tilted operator record poster */}
        <motion.aside
          aria-label="Business operator information"
          initial={{ opacity: 0, x: 40, rotate: 1.8 }}
          whileInView={{ opacity: 1, x: 0, rotate: 0.7 }}
          whileHover={{ rotate: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.6, ease: EASE_EDITORIAL }}
          className="mt-12 border-2 border-brand-text bg-brand-surface p-6 sm:p-7 shadow-[5px_5px_0px_var(--color-ink)] text-xs sm:text-sm space-y-4 will-change-transform"
        >
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-brand-text border-b border-brand-text/20 pb-3">
            <ShieldCheck className="w-4 h-4 text-brand-accent-ink" aria-hidden="true" />
            <span>Operator &amp; Contact Record</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-2.5 text-brand-text/85">
            <p>
              <strong>Trading Name:</strong> {BUSINESS_DETAILS.brandName} ({BUSINESS_DETAILS.secondaryBrandName}) — Initiative under {BUSINESS_DETAILS.parentInitiative}
            </p>
            <p>
              <strong>Legal Entity:</strong> {BUSINESS_DETAILS.legalEntityName}
            </p>
            <p>
              <strong>Operating Jurisdiction:</strong> {BUSINESS_DETAILS.cityCountry}
            </p>
            <p className="md:col-span-2 xl:col-span-2">
              <strong>Registered / Return Address:</strong> {BUSINESS_DETAILS.registeredAddress}
            </p>
            <p>
              <strong>WhatsApp Support:</strong> {BUSINESS_DETAILS.whatsappDisplay} &nbsp;|&nbsp;{" "}
              <strong>Email:</strong> {BUSINESS_DETAILS.supportEmail}
            </p>
          </div>
        </motion.aside>
      </div>
    </article>
  );
};
