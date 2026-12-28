import React from "react";
import { LegalPageLayout } from "./LegalPageLayout";
import {
  APPLICABLE_LAWS,
  BUSINESS_DETAILS,
  THIRD_PARTY_SERVICES,
} from "../../data/legalInfo";

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <LegalPageLayout
      docCode="DOC-01 // PRIVACY POLICY"
      title="Privacy Policy"
      subtitle="How SYMBOLIC handles customer personal data with data minimization, clear purpose limitation, zero third-party ad tracking, and practical user controls."
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-8">
      <section className="space-y-3 border-b border-brand-text/25 pb-6 lg:order-1">
        <h2 className="text-lg font-bold uppercase tracking-wide">1. Who Controls Your Information</h2>
        <p className="text-brand-text/85">
          This storefront is operated under <strong>{BUSINESS_DETAILS.brandName}</strong> ({" "}
          {BUSINESS_DETAILS.secondaryBrandName}, an initiative under{" "}
          {BUSINESS_DETAILS.parentInitiative}), operating from {BUSINESS_DETAILS.cityCountry}. Formal
          registered entity details: {BUSINESS_DETAILS.legalEntityName} ({BUSINESS_DETAILS.registeredAddress}).
        </p>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6 lg:col-span-2 lg:order-3">
        <h2 className="text-lg font-bold uppercase tracking-wide">2. Data Minimization — What We Collect &amp; Why</h2>
        <p className="text-brand-text/85">
          We collect only information needed to display the store, authenticate your account when you choose to sign in, fulfill orders, and process return or refund requests:
        </p>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-3 list-disc pl-6 text-brand-text/85">
          <li>
            <strong>Required Checkout Delivery Fields:</strong> Email address (for order records),
            recipient first name, street delivery address, city, country, and phone number (for courier
            dispatch and delivery coordination). Last name, apartment/house number, suburb, and postal
            code are marked <em>optional</em>.
          </li>
          <li>
            <strong>Google Sign-In Account Data:</strong> When you sign in via Google OAuth 2.0
            (Firebase Authentication), we receive your Firebase UID, email, Google display name, and
            profile picture URL so you can view past orders and save default delivery details if desired.
          </li>
          <li>
            <strong>Order &amp; Payment Verification Records:</strong> Items ordered, selected sizes/options,
            PKR amounts, delivery method (COD or manual bank transfer reference submitted by you), and
            order status updates. We do <strong>not</strong> store raw credit card numbers or banking
            passwords on our servers.
          </li>
          <li>
            <strong>Refund Requests:</strong> Order number, contact details, issue category, notes, and
            policy consent timestamp submitted through our Refund Request Form.
          </li>
        </ul>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6 lg:order-2">
        <h2 className="text-lg font-bold uppercase tracking-wide">3. No Behavioral Analytics or Ad Tracking</h2>
        <p className="text-brand-text/85">
          SYMBOLIC does <strong>not</strong> embed Google Analytics, Meta Pixel, TikTok Pixel, session
          replay scripts, or third-party advertising trackers. Space Grotesk typography files are
          self-hosted within our application bundle so browsing does not transmit your IP address to
          external font CDNs. We also do not collect IP addresses or hardware fingerprints for referral visits.
        </p>
      </section>

      <section className="space-y-4 border-b border-brand-text/25 pb-6 lg:col-span-2 lg:order-4">
        <h2 className="text-lg font-bold uppercase tracking-wide">4. Third-Party Infrastructure &amp; External Links</h2>
        <p className="text-brand-text/85">
          Only essential infrastructure and user-initiated channels interact with customer data:
        </p>
        <div className="overflow-x-auto border-2 border-brand-text bg-brand-surface">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b-2 border-brand-text bg-brand-text text-brand-bg">
                <th className="p-3 uppercase font-bold">Service</th>
                <th className="p-3 uppercase font-bold">Purpose</th>
                <th className="p-3 uppercase font-bold">Data Shared</th>
              </tr>
            </thead>
            <tbody>
              {THIRD_PARTY_SERVICES.map((item) => (
                <tr key={item.service} className="border-b border-brand-text/25 last:border-b-0">
                  <td className="p-3 font-bold align-top">{item.service}</td>
                  <td className="p-3 text-brand-text/85 align-top">{item.purpose}</td>
                  <td className="p-3 text-brand-text/85 align-top">{item.dataShared}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6 lg:order-5">
        <h2 className="text-lg font-bold uppercase tracking-wide">5. Access Restrictions, Retention &amp; Security</h2>
        <p className="text-brand-text/85">
          Customer account documents, personal orders, and refund requests are restricted in Google
          Cloud Firestore using verified-identity security rules so only you (authenticated with a
          verified Google account) and authorized store administrators can view or manage your personal
          records. Order and tax records are retained as reasonably necessary to fulfill deliveries,
          resolve returns, and comply with Pakistan record-keeping obligations.
        </p>
      </section>

      <section className="space-y-3 border-b border-brand-text/25 pb-6 lg:order-6">
        <h2 className="text-lg font-bold uppercase tracking-wide">6. Your Rights &amp; Applicable Frameworks</h2>
        <p className="text-brand-text/85">
          You can inspect and update saved profile details inside your Profile drawer, decline or revoke
          optional referral storage via Cookie Preferences, or request access to, correction of, or
          deletion of your order/profile record by contacting WhatsApp{" "}
          <strong>{BUSINESS_DETAILS.whatsappDisplay}</strong> or {BUSINESS_DETAILS.supportEmail}.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          {APPLICABLE_LAWS.map((law) => (
            <div key={law.title} className="p-3 bg-brand-surface border border-brand-text/40 text-xs">
              <strong className="block uppercase text-brand-text">{law.title}</strong>
              <span className="text-brand-text/85">{law.summary}</span>
            </div>
          ))}
        </div>
      </section>
      </div>
    </LegalPageLayout>
  );
};

export default PrivacyPolicyPage;
