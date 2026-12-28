import React from "react";
import { Settings2 } from "lucide-react";
import { LegalPageLayout } from "./LegalPageLayout";
import { openCookiePreferences, useCookieConsent } from "../../lib/consentService";

const STORAGE_INVENTORY = [
  {
    name: "sym_cart",
    type: "Browser localStorage (Strictly Necessary)",
    purpose: "Preserves your selected items, garment sizes, colors, and quantities in your shopping bag.",
    consentRequired: "No — strictly required to provide requested shopping bag functionality.",
  },
  {
    name: "sym_cookie_consent_v1",
    type: "Browser localStorage (Strictly Necessary)",
    purpose: "Records your consent preference so we do not repeatedly prompt you or overwrite your choice.",
    consentRequired: "No — required to remember your privacy preference.",
  },
  {
    name: "Firebase Auth Storage / IndexedDB",
    type: "Browser IndexedDB / Cookies (Strictly Necessary when signing in)",
    purpose: "Maintains your authenticated Google Sign-In session for customer order viewing and checkout.",
    consentRequired: "No — only created when you choose to sign in.",
  },
  {
    name: "sym_applied_referral_code & sym_ref_visitor_id",
    type: "Browser localStorage / sessionStorage (Non-Essential Referral Attribution)",
    purpose: "Remembers a `?ref=` referral invitation code across page views and prevents duplicate visit counting.",
    consentRequired: "Yes — stored only after you choose Accept All or enable Referral Attribution.",
  },
];

export const CookiePolicyPage: React.FC = () => {
  const { consent } = useCookieConsent();

  return (
    <LegalPageLayout
      docCode="DOC-03 // COOKIE & STORAGE POLICY"
      title="Cookie & Browser Storage Policy"
      subtitle="Transparent breakdown of strictly necessary browser storage vs optional referral attribution—and why no ad or analytics cookies are used."
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-8">
      <section className="space-y-3 border-b border-brand-text/25 pb-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">1. Do You Need a Cookie Consent Banner Here?</h2>
        <p className="text-brand-text/85">
          For strictly necessary cart and authentication storage, consent is generally exempt under
          ePrivacy / GDPR rules. However, storing referral attribution tokens (`sym_applied_referral_code`,
          `sym_ref_visitor_id`) for marketing/referral rewards is non-essential tracking under EU/UK
          ePrivacy and international privacy standards. To keep your store protected globally, we hold
          non-essential referral storage until you consent via our interactive banner below.
        </p>

        <div className="p-4 bg-brand-surface border-2 border-brand-text flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs space-y-1">
            <p className="font-bold uppercase">
              Current Status:{" "}
              {!consent.decided
                ? "Not Yet Selected (Non-Essential Paused)"
                : consent.referralAttribution
                ? "All Permitted (Essential + Referral Attribution)"
                : "Strictly Necessary Only"}
            </p>
            <p className="text-brand-text/80">
              You can change or withdraw your consent at any time.
            </p>
          </div>
          <button
            type="button"
            onClick={openCookiePreferences}
            className="px-4 py-2 bg-brand-text text-brand-bg text-xs font-bold uppercase tracking-wider border-2 border-brand-text hover:bg-brand-accent-ink transition-colors cursor-pointer inline-flex items-center gap-2"
          >
            <Settings2 className="w-4 h-4" aria-hidden="true" />
            <span>Update Storage Preferences</span>
          </button>
        </div>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6 lg:col-span-2 lg:order-3">
        <h2 className="text-lg font-bold uppercase tracking-wide">2. Complete Inventory of Browser Storage &amp; Cookies</h2>
        <div className="overflow-x-auto border-2 border-brand-text bg-brand-surface">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b-2 border-brand-text bg-brand-text text-brand-bg">
                <th className="p-3 uppercase font-bold">Key / Mechanism</th>
                <th className="p-3 uppercase font-bold">Category</th>
                <th className="p-3 uppercase font-bold">Purpose</th>
                <th className="p-3 uppercase font-bold">Consent Rule</th>
              </tr>
            </thead>
            <tbody>
              {STORAGE_INVENTORY.map((row) => (
                <tr key={row.name} className="border-b border-brand-text/25 last:border-b-0">
                  <td className="p-3 font-bold align-top">{row.name}</td>
                  <td className="p-3 text-brand-text/85 align-top">{row.type}</td>
                  <td className="p-3 text-brand-text/85 align-top">{row.purpose}</td>
                  <td className="p-3 text-brand-text/85 align-top">{row.consentRequired}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6 lg:order-2">
        <h2 className="text-lg font-bold uppercase tracking-wide">3. Third-Party Cookies &amp; Analytics Check</h2>
        <p className="text-brand-text/85">
          This application contains <strong>zero</strong> third-party analytics trackers (no Google
          Analytics, Tag Manager, Meta Pixel, TikTok Pixel, or Microsoft Clarity) and serves its
          brand font (`Space Grotesk`) locally from within the site bundle. External cookies may only
          be set by Google Sign-In (`accounts.google.com`) when you actively choose to authenticate.
        </p>
      </section>
      </div>
    </LegalPageLayout>
  );
};

export default CookiePolicyPage;
