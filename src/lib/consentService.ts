import { useEffect, useState } from "react";

export const CONSENT_STORAGE_KEY = "sym_cookie_consent_v1";
export const CONSENT_VERSION = "2026-12-26";
export const CONSENT_UPDATED_EVENT = "sym_cookie_consent_updated";
export const OPEN_COOKIE_PREFS_EVENT = "sym_open_cookie_preferences";

export interface CookieConsentState {
  necessary: true;
  referralAttribution: boolean;
  decided: boolean;
  updatedAt: number;
  version: string;
}

const DEFAULT_CONSENT: CookieConsentState = {
  necessary: true,
  referralAttribution: false,
  decided: false,
  updatedAt: 0,
  version: CONSENT_VERSION,
};

export function getConsentState(): CookieConsentState {
  if (typeof window === "undefined") return DEFAULT_CONSENT;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return DEFAULT_CONSENT;
    const parsed = JSON.parse(raw);
    return {
      necessary: true,
      referralAttribution: Boolean(parsed?.referralAttribution),
      decided: Boolean(parsed?.decided),
      updatedAt: typeof parsed?.updatedAt === "number" ? parsed.updatedAt : Date.now(),
      version: typeof parsed?.version === "string" ? parsed.version : CONSENT_VERSION,
    };
  } catch {
    return DEFAULT_CONSENT;
  }
}

export function hasReferralConsent(): boolean {
  const state = getConsentState();
  return state.decided && state.referralAttribution;
}

export function saveConsentState(referralAttribution: boolean): CookieConsentState {
  const nextState: CookieConsentState = {
    necessary: true,
    referralAttribution: Boolean(referralAttribution),
    decided: true,
    updatedAt: Date.now(),
    version: CONSENT_VERSION,
  };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(nextState));
      if (!nextState.referralAttribution) {
        window.localStorage.removeItem("sym_applied_referral_code");
        window.sessionStorage.removeItem("sym_ref_visitor_id");
      }
      window.dispatchEvent(new CustomEvent(CONSENT_UPDATED_EVENT, { detail: nextState }));
    } catch {
      // Ignore storage quota errors
    }
  }

  return nextState;
}

export function openCookiePreferences(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_COOKIE_PREFS_EVENT));
  }
}

export function useCookieConsent(): {
  consent: CookieConsentState;
  acceptAll: () => void;
  rejectNonEssential: () => void;
  savePreferences: (referralAttribution: boolean) => void;
} {
  const [consent, setConsent] = useState<CookieConsentState>(() => getConsentState());

  useEffect(() => {
    const handler = () => {
      setConsent(getConsentState());
    };
    window.addEventListener(CONSENT_UPDATED_EVENT, handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(CONSENT_UPDATED_EVENT, handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  return {
    consent,
    acceptAll: () => setConsent(saveConsentState(true)),
    rejectNonEssential: () => setConsent(saveConsentState(false)),
    savePreferences: (referralAttribution: boolean) =>
      setConsent(saveConsentState(referralAttribution)),
  };
}
