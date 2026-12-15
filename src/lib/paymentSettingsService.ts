/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * SYMBOLIC MUSLIMS — Settlement & COD Availability Service
 */

import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import { PaymentSettings } from "../types";
import { handleFirestoreError, OperationType } from "./firestoreErrors";
import {
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isQuotaError,
} from "./firestoreCircuitBreaker";

export const PAYMENT_SETTINGS_DOC_PATH = "settings/payment";
export const PAYMENT_SETTINGS_CACHE_KEY = "sym_payment_settings_cache_v1";
export const PAYMENT_SETTINGS_EVENT = "sym-payment-settings-updated";

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  codPaused: true,
  codPauseReason:
    "Cash on Delivery (COD) is temporarily paused. Please complete your order via Direct Bank Transfer (IBFT / Raast / Nayapay) or WhatsApp coordination.",
};

const PAYMENT_SETTINGS_TTL_MS = 2 * 60 * 1000;
let memoryPaymentSettingsCache: PaymentSettings | null = null;
let lastPaymentFetchTime = 0;
let hasLoadedRemotePaymentSettings = false;
let inFlightPaymentPromise: Promise<PaymentSettings> | null = null;

export function getCachedPaymentSettings(): PaymentSettings {
  if (memoryPaymentSettingsCache) {
    return memoryPaymentSettingsCache;
  }
  if (typeof window === "undefined") return DEFAULT_PAYMENT_SETTINGS;
  try {
    const raw = localStorage.getItem(PAYMENT_SETTINGS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const merged: PaymentSettings = { ...DEFAULT_PAYMENT_SETTINGS, ...parsed };
      memoryPaymentSettingsCache = merged;
      return merged;
    }
  } catch {}
  return DEFAULT_PAYMENT_SETTINGS;
}

export function setCachedPaymentSettings(settings: PaymentSettings): void {
  const merged: PaymentSettings = { ...DEFAULT_PAYMENT_SETTINGS, ...settings };
  memoryPaymentSettingsCache = merged;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(PAYMENT_SETTINGS_CACHE_KEY, JSON.stringify(merged));
    } catch {}
    try {
      window.dispatchEvent(new CustomEvent(PAYMENT_SETTINGS_EVENT, { detail: merged }));
    } catch {}
  }
}

export async function getPaymentSettings(forceServer: boolean = false): Promise<PaymentSettings> {
  const cached = getCachedPaymentSettings();
  const now = Date.now();

  if (
    !forceServer &&
    memoryPaymentSettingsCache &&
    hasLoadedRemotePaymentSettings &&
    now - lastPaymentFetchTime < PAYMENT_SETTINGS_TTL_MS
  ) {
    return memoryPaymentSettingsCache;
  }

  if (isFirestoreQuotaExceeded()) {
    return cached;
  }

  if (!forceServer && inFlightPaymentPromise) {
    return inFlightPaymentPromise;
  }

  const run = async (): Promise<PaymentSettings> => {
    try {
      const docRef = doc(db, "settings", "payment");
      const snap = await getDoc(docRef);
      hasLoadedRemotePaymentSettings = true;
      lastPaymentFetchTime = Date.now();
      if (snap.exists()) {
        const data: PaymentSettings = {
          ...DEFAULT_PAYMENT_SETTINGS,
          ...(snap.data() as Partial<PaymentSettings>),
        };
        setCachedPaymentSettings(data);
        return data;
      }
      memoryPaymentSettingsCache = cached;
      return cached;
    } catch (err) {
      if (isQuotaError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        try {
          handleFirestoreError(err, OperationType.GET, PAYMENT_SETTINGS_DOC_PATH);
        } catch (wrappedErr) {
          console.warn("Could not fetch payment settings from Firestore, using cached defaults:", wrappedErr);
        }
      }
      return cached;
    }
  };

  if (forceServer) {
    return run();
  }

  inFlightPaymentPromise = run().finally(() => {
    inFlightPaymentPromise = null;
  });

  return inFlightPaymentPromise;
}

export async function updatePaymentSettings(
  patch: Partial<PaymentSettings>,
  updatedBy?: string
): Promise<PaymentSettings> {
  const current = getCachedPaymentSettings();
  const updated: PaymentSettings = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
    updatedBy: updatedBy || current.updatedBy || "owner",
  };

  lastPaymentFetchTime = Date.now();
  hasLoadedRemotePaymentSettings = true;
  setCachedPaymentSettings(updated);

  if (!isFirestoreQuotaExceeded()) {
    try {
      const docRef = doc(db, "settings", "payment");
      await setDoc(docRef, updated, { merge: true });
    } catch (err) {
      if (isQuotaError(err)) {
        markFirestoreQuotaExceeded();
        return updated;
      }
      handleFirestoreError(err, OperationType.WRITE, PAYMENT_SETTINGS_DOC_PATH);
    }
  }

  return updated;
}

export function subscribePaymentSettings(
  callback: (settings: PaymentSettings) => void
): () => void {
  callback(getCachedPaymentSettings());

  if (!isFirestoreQuotaExceeded()) {
    getPaymentSettings(false).then(callback).catch(() => {});
  }

  if (typeof window === "undefined") return () => {};

  const handleEvent = (e: Event) => {
    const custom = e as CustomEvent<PaymentSettings>;
    if (custom.detail) {
      callback(custom.detail);
    }
  };

  window.addEventListener(PAYMENT_SETTINGS_EVENT, handleEvent);
  return () => {
    window.removeEventListener(PAYMENT_SETTINGS_EVENT, handleEvent);
  };
}
