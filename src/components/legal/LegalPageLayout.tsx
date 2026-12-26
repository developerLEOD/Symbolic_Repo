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
      className="min-h-screen bg-brand-bg text-brand-text pt-12 sm:pt-16 pb-20 px-4 sm:px-8 lg:px-12 xl:px-16"
    >
      <div className="max-w-4xl mx-auto">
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

        <header className="mb-10 bg-brand-surface border-2 border-brand-text p-6 sm:p-8 neo-shadow">
          <h1
            id="legal-page-title"
            className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold uppercase tracking-[-0.03em] leading-[1.02] mb-4"
          >
            {title}
          </h1>
          <p className="font-sans text-sm sm:text-base text-brand-text/80 leading-relaxed max-w-3xl">
            {subtitle}
          </p>
          <p className="font-sans text-xs text-brand-text/65 mt-4">
            Updated {LEGAL_LAST_UPDATED}
          </p>
        </header>

        <div className="space-y-8 text-sm sm:text-base leading-relaxed">
          {children}
        </div>

        <aside
          aria-label="Business operator information"
          className="mt-12 border-2 border-brand-text bg-brand-surface p-6 text-xs sm:text-sm space-y-2"
        >
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-brand-text">
            <ShieldCheck className="w-4 h-4 text-brand-accent-ink" aria-hidden="true" />
            <span>Operator & Contact Record</span>
          </div>
          <p className="text-brand-text/85">
            <strong>Trading Name:</strong> {BUSINESS_DETAILS.brandName} ({BUSINESS_DETAILS.secondaryBrandName}) — Initiative under {BUSINESS_DETAILS.parentInitiative}
          </p>
          <p className="text-brand-text/85">
            <strong>Legal Entity:</strong> {BUSINESS_DETAILS.legalEntityName}
          </p>
          <p className="text-brand-text/85">
            <strong>Operating Jurisdiction:</strong> {BUSINESS_DETAILS.cityCountry}
          </p>
          <p className="text-brand-text/85">
            <strong>Registered / Return Address:</strong> {BUSINESS_DETAILS.registeredAddress}
          </p>
          <p className="text-brand-text/85">
            <strong>WhatsApp Support:</strong> {BUSINESS_DETAILS.whatsappDisplay} &nbsp;|&nbsp;{" "}
            <strong>Email:</strong> {BUSINESS_DETAILS.supportEmail}
          </p>
        </aside>
      </div>
    </article>
  );
};
