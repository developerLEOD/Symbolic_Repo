import React from "react";
import { Link } from "react-router-dom";
import { LegalPageLayout } from "./LegalPageLayout";
import { BUSINESS_DETAILS, IMAGE_COPYRIGHT_NOTICE } from "../../data/legalInfo";

export const TermsConditionsPage: React.FC = () => {
  return (
    <LegalPageLayout
      docCode="DOC-02 // TERMS & CONDITIONS"
      title="Terms & Conditions"
      subtitle="Clear commercial terms governing orders placed through SYMBOLIC in PKR, delivery timelines, intellectual property rights, and statutory consumer protections."
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-8">
      <section className="space-y-3 border-b border-brand-text/25 pb-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">1. Acceptance &amp; Eligibility</h2>
        <p className="text-brand-text/85">
          By accessing this website or placing an order with{" "}
          <strong>{BUSINESS_DETAILS.brandName}</strong> ({BUSINESS_DETAILS.secondaryBrandName}), you
          confirm that the information you submit is accurate and that you are legally capable of
          entering a binding purchase contract (or have guardian authorization where applicable under
          Pakistani contract law).
        </p>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">2. Product Descriptions &amp; Availability</h2>
        <p className="text-brand-text/85">
          We aim to describe garment weights, compositions, print techniques, dimensions, and colors
          accurately. Minor tonal variations can occur due to monitor calibration or natural batch
          dyeing/printing characteristics. All items are subject to stock availability; if an item
          becomes unavailable after checkout, we will notify you promptly and issue a full refund of any
          prepaid amount.
        </p>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">3. Pricing, Payment &amp; Order Verification</h2>
        <ul className="list-disc pl-6 space-y-2 text-brand-text/85">
          <li>All listed prices and delivery charges are displayed in <strong>{BUSINESS_DETAILS.currency}</strong> prior to order submission.</li>
          <li>
            Accepted payment channels include <strong>Cash on Delivery (COD)</strong> (when active)
            and manual bank/digital transfers (<strong>IBFT, Meezan Bank, Raast, Nayapay</strong>).
          </li>
          <li>
            Bank transfer orders require payment reference confirmation before dispatch. In the event of
            an obvious pricing or technical calculation error, we reserve the right to cancel the
            affected order prior to dispatch and refund any amounts paid.
          </li>
        </ul>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">4. Dispatch &amp; Delivery</h2>
        <p className="text-brand-text/85">
          Estimated dispatch across Pakistan is <strong>2–5 business days</strong> via courier once an
          order is confirmed and verified. Delivery timeframes are estimates and may be affected by
          courier capacity, public holidays, weather, or remote locations. Risk of loss passes upon
          delivery to the address you provide; if an item arrives damaged, see our{" "}
          <Link to="/refund-policy" className="underline font-bold text-brand-accent-ink">
            Refund &amp; Return Policy
          </Link>
          .
        </p>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">5. Returns, Exchanges &amp; Refunds</h2>
        <p className="text-brand-text/85">
          Eligible items may be returned or exchanged within <strong>7 days of delivery</strong>{" "}
          subject to the terms and inspection criteria set out in our{" "}
          <Link to="/refund-policy" className="underline font-bold text-brand-accent-ink">
            Refund Policy &amp; Request Form
          </Link>
          . Nothing in these Terms limits non-waivable rights provided under applicable Consumer
          Protection Acts in Pakistan.
        </p>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">6. Intellectual Property &amp; Copyright</h2>
        <p className="text-brand-text/85">{IMAGE_COPYRIGHT_NOTICE}</p>
        <p className="text-brand-text/85">
          You may not reproduce, scrape for commercial resale, counterfeit, or redistribute SYMBOLIC
          brand marks, typography, product mockups, or graphic artwork without written permission.
        </p>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">7. Acceptable Use &amp; Liability</h2>
        <p className="text-brand-text/85">
          You agree not to bypass security rules, submit fraudulent orders, abuse referral or privilege
          pass mechanisms, or interfere with storefront infrastructure. To the maximum extent permitted
          by law, our aggregate liability for any order claim is limited to the PKR purchase price paid
          for that order, excluding liability that cannot be excluded under statute.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-wide">8. Governing Law &amp; Disputes</h2>
        <p className="text-brand-text/85">
          These Terms are governed by the laws of Pakistan (including the Electronic Transactions
          Ordinance, 2002 and relevant Consumer Protection legislation). Any disputes not resolved
          amicably through customer support ({BUSINESS_DETAILS.whatsappDisplay}) shall be subject to
          competent courts/consumer tribunals in Islamabad, Pakistan, without depriving consumers of
          mandatory local consumer protection jurisdiction.
        </p>
      </section>
      </div>
    </LegalPageLayout>
  );
};

export default TermsConditionsPage;
