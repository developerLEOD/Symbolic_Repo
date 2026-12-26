import React, { useEffect, useState } from "react";
import { Cookie, Settings2, X } from "lucide-react";
import { Link } from "react-router-dom";
import {
  OPEN_COOKIE_PREFS_EVENT,
  useCookieConsent,
} from "../../lib/consentService";

export const CookieConsentBanner: React.FC = () => {
  const { consent, acceptAll, rejectNonEssential, savePreferences } = useCookieConsent();
  const [isPrefsOpen, setIsPrefsOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [referralToggle, setReferralToggle] = useState<boolean>(consent.referralAttribution);

  useEffect(() => {
    setReferralToggle(consent.referralAttribution);
  }, [consent.referralAttribution]);

  useEffect(() => {
    const handleOpen = () => {
      setManualOpen(true);
      setIsPrefsOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_PREFS_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_COOKIE_PREFS_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    if (!manualOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setManualOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [manualOpen]);

  const isVisible = !consent.decided || manualOpen;
  if (!isVisible) return null;

  return (
    <aside
      role="dialog"
      aria-modal={manualOpen ? "true" : undefined}
      aria-labelledby="cookie-consent-heading"
      aria-describedby="cookie-consent-desc"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-[85] bg-brand-bg text-brand-text border-2 border-brand-text neo-shadow-lg p-5 font-mono"
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex items-center gap-2">
          <Cookie className="w-4 h-4 text-brand-accent-ink shrink-0" aria-hidden="true" />
          <h2 id="cookie-consent-heading" className="text-xs font-black uppercase tracking-widest">
            Storage &amp; Cookie Notice
          </h2>
        </div>
        {manualOpen && (
          <button
            type="button"
            onClick={() => setManualOpen(false)}
            aria-label="Close cookie preferences"
            className="p-1 border border-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <p id="cookie-consent-desc" className="text-xs text-brand-text/85 leading-relaxed mb-4">
        We use essential browser storage for your bag and Google Sign-In session. We do{" "}
        <strong>not</strong> run third-party ad pixels or behavioral analytics. Choose whether we
        may remember referral attribution links. Read our{" "}
        <Link
          to="/cookie-policy"
          className="underline font-bold text-brand-accent-ink hover:text-brand-text"
        >
          Cookie Policy
        </Link>{" "}
        and{" "}
        <Link
          to="/privacy-policy"
          className="underline font-bold text-brand-accent-ink hover:text-brand-text"
        >
          Privacy Policy
        </Link>
        .
      </p>

      {isPrefsOpen && (
        <div className="mb-4 space-y-3 border-t border-b border-brand-text/30 py-3 text-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-bold uppercase">Strictly Necessary Storage</p>
              <p className="text-[11px] text-brand-text/75">
                Required for shopping bag (`sym_cart`), consent choice, and Firebase Sign-In. Always active.
              </p>
            </div>
            <span className="shrink-0 px-2 py-0.5 bg-brand-surface border border-brand-text text-[10px] font-bold uppercase">
              Active
            </span>
          </div>

          <div className="flex items-start justify-between gap-3">
            <label htmlFor="consent-referral-toggle" className="cursor-pointer">
              <span className="block font-bold uppercase">Referral Attribution</span>
              <span className="block text-[11px] text-brand-text/75">
                Remembers friend `?ref=` invite codes in browser storage during checkout.
              </span>
            </label>
            <input
              id="consent-referral-toggle"
              type="checkbox"
              checked={referralToggle}
              onChange={(e) => setReferralToggle(e.target.checked)}
              className="mt-1 w-4 h-4 accent-[#ff4500] cursor-pointer shrink-0"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            rejectNonEssential();
            setManualOpen(false);
          }}
          className="flex-1 min-w-[120px] px-3 py-2 text-[11px] font-bold uppercase tracking-wider bg-brand-bg text-brand-text border-2 border-brand-text hover:bg-brand-surface transition-colors cursor-pointer"
        >
          Essential Only
        </button>

        {isPrefsOpen ? (
          <button
            type="button"
            onClick={() => {
              savePreferences(referralToggle);
              setManualOpen(false);
            }}
            className="flex-1 min-w-[120px] px-3 py-2 text-[11px] font-bold uppercase tracking-wider bg-brand-text text-brand-bg border-2 border-brand-text hover:bg-brand-accent-ink transition-colors cursor-pointer"
          >
            Save Preferences
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsPrefsOpen(true)}
            className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider bg-brand-surface text-brand-text border-2 border-brand-text hover:bg-brand-mute transition-colors cursor-pointer inline-flex items-center gap-1.5"
            aria-label="Manage cookie preferences"
          >
            <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Manage</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            acceptAll();
            setManualOpen(false);
          }}
          className="flex-1 min-w-[120px] px-3 py-2 text-[11px] font-bold uppercase tracking-wider bg-brand-text text-brand-bg border-2 border-brand-text hover:bg-brand-accent-ink transition-colors cursor-pointer"
        >
          Accept All
        </button>
      </div>
    </aside>
  );
};

export default CookieConsentBanner;
