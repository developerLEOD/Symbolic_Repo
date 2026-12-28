import React, { useState } from "react";
import { CheckCircle2, Copy, MessageCircle, Send } from "lucide-react";
import { collection, doc, setDoc } from "firebase/firestore";
import { LegalPageLayout } from "./LegalPageLayout";
import { BUSINESS_DETAILS } from "../../data/legalInfo";
import { useAuth } from "../../lib/AuthContext";
import { db } from "../../lib/firebase";

const ISSUE_REASONS = [
  "Size exchange / fit adjustment",
  "Damaged item upon delivery",
  "Wrong item, color, or size dispatched",
  "Manufacturing defect",
  "Return for full refund within 7-day window",
];

const RESOLUTIONS = [
  "Full Refund (IBFT / Raast Transfer)",
  "Size or Item Exchange",
  "Store Credit",
];

export const RefundPolicyPage: React.FC = () => {
  const { user } = useAuth();
  const [orderNumber, setOrderNumber] = useState("");
  const [contactEmail, setContactEmail] = useState(user?.email || "");
  const [contactPhone, setContactPhone] = useState("");
  const [itemDetails, setItemDetails] = useState("");
  const [reason, setReason] = useState(ISSUE_REASONS[0]);
  const [preferredResolution, setPreferredResolution] = useState(RESOLUTIONS[0]);
  const [details, setDetails] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    id: string;
    savedToDb: boolean;
    summaryText: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const buildSummaryText = (refId: string) =>
    [
      `SYMBOLIC RETURN / REFUND REQUEST (${refId})`,
      `Order Number: ${orderNumber.trim()}`,
      `Customer Email: ${contactEmail.trim()}`,
      `Phone: ${contactPhone.trim()}`,
      `Item / Variant: ${itemDetails.trim()}`,
      `Reason: ${reason}`,
      `Preferred Resolution: ${preferredResolution}`,
      `Notes: ${details.trim() || "None"}`,
      `Policy Consent Confirmed: Yes`,
    ].join("\n");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!orderNumber.trim() || !contactEmail.trim() || !contactPhone.trim() || !itemDetails.trim()) {
      setErrorMsg("Please fill in your order number, email, phone number, and item details.");
      return;
    }
    if (!consentAccepted) {
      setErrorMsg("You must confirm that you accept the Refund & Return Policy terms to submit.");
      return;
    }

    setIsSubmitting(true);
    const requestId = `REF-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    try {
      let savedToDb = false;
      if (user) {
        const refDoc = doc(collection(db, "refund_requests"), requestId);
        await setDoc(refDoc, {
          id: requestId,
          userId: user.uid,
          orderNumber: orderNumber.trim().slice(0, 64),
          contactEmail: contactEmail.trim().toLowerCase().slice(0, 120),
          contactPhone: contactPhone.trim().slice(0, 32),
          itemDetails: itemDetails.trim().slice(0, 240),
          reason: reason.slice(0, 120),
          preferredResolution: preferredResolution.slice(0, 120),
          details: details.trim().slice(0, 1000),
          consentAccepted: true,
          consentAcceptedAt: Date.now(),
          status: "submitted",
          createdAt: Date.now(),
        });
        savedToDb = true;
      }

      setSubmittedReceipt({
        id: requestId,
        savedToDb,
        summaryText: buildSummaryText(requestId),
      });
    } catch (err: any) {
      console.error("Refund request error:", err);
      setErrorMsg(
        err?.message || "Could not record your request right now. Please try WhatsApp support directly."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopySummary = async () => {
    if (!submittedReceipt) return;
    try {
      await navigator.clipboard.writeText(submittedReceipt.summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <LegalPageLayout
      docCode="DOC-04 // REFUND POLICY & REQUEST CONSENT"
      title="Refund & Return Policy"
      subtitle="Clear 7-day return and exchange rules for unworn, defective, or incorrectly dispatched orders, plus a direct request and policy consent form."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
      <section className="lg:col-span-5 space-y-3 border-b lg:border-b-0 lg:border-r border-brand-text/25 pb-6 lg:pb-0 lg:pr-8">
        <h2 className="text-lg font-bold uppercase tracking-wide">1. 7-Day Return &amp; Exchange Eligibility</h2>
        <ul className="list-disc pl-6 space-y-2 text-brand-text/85">
          <li>
            <strong>Return Window:</strong> You may request a return, size exchange, or refund within{" "}
            <strong>7 calendar days</strong> of receiving your parcel.
          </li>
          <li>
            <strong>Condition Required:</strong> Returned garments or objects must be unworn,
            unwashed, free of perfume/stains, and returned in original packaging with all tags attached
            (except where an item arrived damaged or defective).
          </li>
          <li>
            <strong>Damaged, Defective, or Incorrect Items:</strong> Please submit a request within 48
            hours of delivery where possible with clear photos via WhatsApp. Return shipping for
            verified defects or studio dispatch errors is covered by {BUSINESS_DETAILS.brandName}.
          </li>
          <li>
            <strong>Change-of-Mind / Size Exchanges:</strong> Return courier costs for non-defective
            size exchanges or change-of-mind returns are covered by the customer unless waived.
          </li>
          <li>
            <strong>Refund Method &amp; Timeline:</strong> Approved refunds are issued in{" "}
            <strong>PKR</strong> via IBFT / Raast bank transfer within <strong>5–7 business days</strong>{" "}
            after we receive and inspect the returned parcel. Cash on Delivery (COD) orders are also
            refunded via bank/Raast transfer.
          </li>
        </ul>
      </section>

      <section
        aria-labelledby="refund-form-heading"
        className="lg:col-span-7 bg-brand-surface border-2 border-brand-text p-6 sm:p-8 neo-shadow"
      >
        <div className="mb-6 border-b-2 border-brand-text pb-4">
          <h2 id="refund-form-heading" className="text-xl sm:text-2xl font-bold uppercase">
            Refund / Return Request &amp; Consent Form
          </h2>
          <p className="text-xs sm:text-sm text-brand-text/80 mt-1">
            {user
              ? `Signed in as ${user.email}. Submitting records your request securely in your account history.`
              : "Tip: You can fill and generate a formatted request below without signing in, or sign in with Google first to save your request directly to our order database."}
          </p>
        </div>

        {submittedReceipt ? (
          <div
            role="status"
            aria-live="polite"
            className="space-y-4 bg-brand-bg border-2 border-brand-text p-5"
          >
            <div className="flex items-center gap-2 text-brand-accent-ink font-bold uppercase text-sm">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              <span>
                {submittedReceipt.savedToDb
                  ? `Request Saved & Logged (${submittedReceipt.id})`
                  : `Request Prepared (${submittedReceipt.id})`}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-brand-text/85">
              {submittedReceipt.savedToDb
                ? "Your refund/return request and consent acknowledgement have been stored in our system. For fastest photo inspection, you can also open WhatsApp with your reference summary below."
                : "Copy the summary below or click Open in WhatsApp to dispatch your return request directly to our support team."}
            </p>
            <pre className="p-3 bg-brand-surface border border-brand-text/40 text-xs overflow-x-auto whitespace-pre-wrap">
              {submittedReceipt.summaryText}
            </pre>
            <div className="flex flex-wrap gap-3">
              <a
                href={`${BUSINESS_DETAILS.whatsappUrl}?text=${encodeURIComponent(
                  submittedReceipt.summaryText
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 bg-brand-text text-brand-bg text-xs font-bold uppercase tracking-wider border-2 border-brand-text hover:bg-brand-accent-ink transition-colors inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>Send via WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={handleCopySummary}
                className="px-4 py-2.5 bg-brand-bg text-brand-text text-xs font-bold uppercase tracking-wider border-2 border-brand-text hover:bg-brand-surface transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>{copied ? "Copied!" : "Copy Summary"}</span>
              </button>
              <button
                type="button"
                onClick={() => setSubmittedReceipt(null)}
                className="px-4 py-2.5 bg-brand-bg text-brand-text text-xs font-bold uppercase tracking-wider border-2 border-brand-text hover:bg-brand-surface transition-colors cursor-pointer"
              >
                Submit Another Request
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {errorMsg && (
              <div
                role="alert"
                className="p-3 bg-brand-warning/10 border-2 border-brand-warning text-brand-warning text-xs font-bold"
              >
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="refund-order-number"
                  className="block text-xs font-bold uppercase tracking-wider mb-1.5"
                >
                  Order Number *
                </label>
                <input
                  id="refund-order-number"
                  type="text"
                  required
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  placeholder="e.g. SYM-2026-1042"
                  className="w-full px-3 py-2.5 bg-brand-bg border-2 border-brand-text text-sm text-brand-text"
                />
              </div>

              <div>
                <label
                  htmlFor="refund-email"
                  className="block text-xs font-bold uppercase tracking-wider mb-1.5"
                >
                  Order Email Address *
                </label>
                <input
                  id="refund-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2.5 bg-brand-bg border-2 border-brand-text text-sm text-brand-text"
                />
              </div>

              <div>
                <label
                  htmlFor="refund-phone"
                  className="block text-xs font-bold uppercase tracking-wider mb-1.5"
                >
                  WhatsApp / Phone Number *
                </label>
                <input
                  id="refund-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+92 300 0000000"
                  className="w-full px-3 py-2.5 bg-brand-bg border-2 border-brand-text text-sm text-brand-text"
                />
              </div>

              <div>
                <label
                  htmlFor="refund-item"
                  className="block text-xs font-bold uppercase tracking-wider mb-1.5"
                >
                  Item Name &amp; Size *
                </label>
                <input
                  id="refund-item"
                  type="text"
                  required
                  value={itemDetails}
                  onChange={(e) => setItemDetails(e.target.value)}
                  placeholder="e.g. Sumud Hoodie - Large"
                  className="w-full px-3 py-2.5 bg-brand-bg border-2 border-brand-text text-sm text-brand-text"
                />
              </div>

              <div>
                <label
                  htmlFor="refund-reason"
                  className="block text-xs font-bold uppercase tracking-wider mb-1.5"
                >
                  Reason for Request *
                </label>
                <select
                  id="refund-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3 py-2.5 bg-brand-bg border-2 border-brand-text text-sm text-brand-text"
                >
                  {ISSUE_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="refund-resolution"
                  className="block text-xs font-bold uppercase tracking-wider mb-1.5"
                >
                  Preferred Resolution *
                </label>
                <select
                  id="refund-resolution"
                  value={preferredResolution}
                  onChange={(e) => setPreferredResolution(e.target.value)}
                  className="w-full px-3 py-2.5 bg-brand-bg border-2 border-brand-text text-sm text-brand-text"
                >
                  {RESOLUTIONS.map((res) => (
                    <option key={res} value={res}>
                      {res}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="refund-notes"
                className="block text-xs font-bold uppercase tracking-wider mb-1.5"
              >
                Condition Notes / Exchange Size Requested
              </label>
              <textarea
                id="refund-notes"
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Describe any defect, requested exchange size, or IBFT/Raast refund instruction..."
                className="w-full px-3 py-2.5 bg-brand-bg border-2 border-brand-text text-sm text-brand-text"
              />
            </div>

            <div className="p-4 bg-brand-bg border-2 border-brand-text flex items-start gap-3">
              <input
                id="refund-policy-consent"
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                required
                className="mt-1 w-4 h-4 accent-[#ff4500] cursor-pointer shrink-0"
              />
              <label htmlFor="refund-policy-consent" className="text-xs text-brand-text/85 cursor-pointer leading-relaxed">
                <strong>Policy &amp; Data Consent Acknowledgement *:</strong> I confirm that the
                submitted details are accurate, I agree to the 7-day return and inspection conditions
                of this Refund Policy, and I consent to SYMBOLIC processing my order and contact
                information to resolve this return or refund request.
              </label>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-3 bg-brand-text text-brand-bg text-xs font-bold uppercase tracking-widest border-2 border-brand-text hover:bg-brand-accent-ink disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center gap-2"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{isSubmitting ? "Submitting Request..." : "Submit Refund / Return Request"}</span>
            </button>
          </form>
        )}
      </section>
      </div>
    </LegalPageLayout>
  );
};

export default RefundPolicyPage;
