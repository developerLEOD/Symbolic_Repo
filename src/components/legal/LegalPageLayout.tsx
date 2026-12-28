import React, { useEffect } from "react";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { BUSINESS_DETAILS, LEGAL_LAST_UPDATED } from "../../data/legalInfo";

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
      className="min-h-screen w-full sym-frosted-screen text-brand-text pt-10 sm:pt-14 pb-16 px-4 sm:px-6 lg:px-10 xl:px-12"
    >
      <div className="w-full">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-brand-text/25 pb-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.1em] text-brand-text hover:text-brand-accent-ink transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Storefront</span>
          </Link>

          <nav aria-label="Legal document navigation" className="flex flex-wrap gap-5 font-sans text-xs font-semibold uppercase tracking-[0.06em]">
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

        <header className="mb-10 bg-brand-surface border-2 border-brand-text p-6 sm:p-8 neo-shadow flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-3">
            <h1
              id="legal-page-title"
              className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold uppercase tracking-[-0.03em] leading-[1.02]"
            >
              {title}
            </h1>
            <p className="font-sans text-sm sm:text-base text-brand-text/80 leading-relaxed">
              {subtitle}
            </p>
          </div>
          <p className="font-sans text-xs text-brand-text/65 whitespace-nowrap shrink-0">
            Updated {LEGAL_LAST_UPDATED}
          </p>
        </header>

        <div className="w-full space-y-8 text-sm sm:text-base leading-relaxed">
          {children}
        </div>

        <aside
          aria-label="Business operator information"
          className="mt-12 border-2 border-brand-text bg-brand-surface p-6 text-xs sm:text-sm space-y-4"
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
        </aside>
      </div>
    </article>
  );
};
