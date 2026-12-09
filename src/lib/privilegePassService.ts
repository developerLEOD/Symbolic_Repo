/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * SYMBOLIC — Privilege Pass Registry & Redemption Service
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
  increment,
} from "firebase/firestore";
import { db } from "./firebase";
import { PrivilegePass, PrivilegePassDiscountType } from "../types";
import { handleFirestoreError, OperationType } from "./firestoreErrors";
import {
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isQuotaError,
} from "./firestoreCircuitBreaker";

export const PRIVILEGE_PASSES_COLLECTION = "privilege_passes";
export const PRIVILEGE_PASSES_CACHE_KEY = "sym_privilege_passes_cache_v1";
export const APPLIED_PRIVILEGE_PASS_STORAGE_KEY = "sym_applied_privilege_pass_v1";

const PASSES_CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_PASSES_FETCH = 200;

export const PASS_CODE_REGEX = /^[A-Z0-9_-]{2,32}$/;

let memoryPassesCache: { passes: PrivilegePass[]; fetchedAt: number } | null = null;

export function normalizePassCode(raw: string): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

export function generateSymbolicPassCode(prefix: string = "PASS"): string {
  const cleanPrefix = normalizePassCode(prefix).slice(0, 8) || "PASS";
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${cleanPrefix}-${suffix}`;
}

export type PrivilegePassLifecycleState =
  | "active"
  | "paused"
  | "scheduled"
  | "expired"
  | "exhausted";

export function getPassLifecycleState(
  pass: PrivilegePass,
  now: number = Date.now()
): PrivilegePassLifecycleState {
  if (!pass.isActive) return "paused";
  if (pass.usageLimit && pass.usageLimit > 0 && pass.usageCount >= pass.usageLimit) {
    return "exhausted";
  }
  if (pass.startsAt && pass.startsAt > now) {
    return "scheduled";
  }
  if (pass.expiresAt && pass.expiresAt < now) {
    return "expired";
  }
  return "active";
}

export function formatPassBenefit(
  pass: Pick<
    PrivilegePass,
    "discountType" | "discountValue" | "maxDiscountCap" | "freeShipping"
  >
): string {
  const val = Math.max(0, Number(pass.discountValue) || 0);
  const parts: string[] = [];

  if (pass.discountType === "percentage") {
    if (val > 0) {
      const cap =
        pass.maxDiscountCap && pass.maxDiscountCap > 0
          ? ` (MAX RS. ${pass.maxDiscountCap.toLocaleString()})`
          : "";
      parts.push(`${val}% OFF${cap}`);
    }
  } else {
    if (val > 0) {
      parts.push(`RS. ${val.toLocaleString()} OFF`);
    }
  }

  if (pass.freeShipping) {
    parts.push("FREE DISPATCH");
  }

  return parts.length > 0 ? parts.join(" + ") : "0% OFF";
}

function normalizePassRecord(raw: any, idFallback: string = ""): PrivilegePass {
  const code = normalizePassCode(raw?.code || raw?.id || idFallback);
  const discountType: PrivilegePassDiscountType =
    raw?.discountType === "fixed" ? "fixed" : "percentage";
  const rawValue = Number(raw?.discountValue);
  const discountValue = isNaN(rawValue)
    ? 0
    : discountType === "percentage"
    ? Math.max(0, Math.min(100, rawValue))
    : Math.max(0, Math.round(rawValue));

  const maxDiscountCap = Math.max(0, Math.round(Number(raw?.maxDiscountCap) || 0));
  const minimumOrderAmount = Math.max(0, Math.round(Number(raw?.minimumOrderAmount) || 0));
  const usageLimit = Math.max(0, Math.floor(Number(raw?.usageLimit) || 0));
  const usageCount = Math.max(0, Math.floor(Number(raw?.usageCount) || 0));

  return {
    id: code || String(idFallback),
    code: code || String(idFallback),
    label: String(raw?.label || "PRIVILEGE PASS").trim().slice(0, 80),
    description: raw?.description ? String(raw.description).trim().slice(0, 300) : "",
    discountType,
    discountValue,
    maxDiscountCap,
    minimumOrderAmount,
    freeShipping: Boolean(raw?.freeShipping),
    isActive: raw?.isActive !== false,
    stackableWithReferral: Boolean(raw?.stackableWithReferral),
    usageLimit,
    usageCount,
    startsAt: typeof raw?.startsAt === "number" && !isNaN(raw.startsAt) ? raw.startsAt : null,
    expiresAt: typeof raw?.expiresAt === "number" && !isNaN(raw.expiresAt) ? raw.expiresAt : null,
    lastUsedAt: typeof raw?.lastUsedAt === "number" && !isNaN(raw.lastUsedAt) ? raw.lastUsedAt : null,
    createdAt: typeof raw?.createdAt === "number" && !isNaN(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: typeof raw?.updatedAt === "number" && !isNaN(raw.updatedAt) ? raw.updatedAt : Date.now(),
    createdBy: raw?.createdBy ? String(raw.createdBy).slice(0, 128) : undefined,
    updatedBy: raw?.updatedBy ? String(raw.updatedBy).slice(0, 128) : undefined,
  };
}

function buildFirestorePassPayload(pass: PrivilegePass): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    code: pass.code,
    label: pass.label.slice(0, 80),
    description: (pass.description || "").slice(0, 300),
    discountType: pass.discountType,
    discountValue: pass.discountValue,
    maxDiscountCap: pass.maxDiscountCap || 0,
    minimumOrderAmount: pass.minimumOrderAmount || 0,
    freeShipping: Boolean(pass.freeShipping),
    isActive: Boolean(pass.isActive),
    stackableWithReferral: Boolean(pass.stackableWithReferral),
    usageLimit: pass.usageLimit || 0,
    usageCount: pass.usageCount || 0,
    startsAt: pass.startsAt ?? null,
    expiresAt: pass.expiresAt ?? null,
    lastUsedAt: pass.lastUsedAt ?? null,
    createdAt: pass.createdAt,
    updatedAt: pass.updatedAt,
  };
  if (pass.createdBy) payload.createdBy = pass.createdBy.slice(0, 128);
  if (pass.updatedBy) payload.updatedBy = pass.updatedBy.slice(0, 128);
  return payload;
}

function savePassesCache(passes: PrivilegePass[]): void {
  memoryPassesCache = { passes, fetchedAt: Date.now() };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(PRIVILEGE_PASSES_CACHE_KEY, JSON.stringify(passes));
    } catch {}
  }
}

export function loadPassesCache(): PrivilegePass[] {
  if (memoryPassesCache) return memoryPassesCache.passes;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(PRIVILEGE_PASSES_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const list = parsed.map((item, idx) => normalizePassRecord(item, `PASS-${idx}`));
          memoryPassesCache = { passes: list, fetchedAt: Date.now() };
          return list;
        }
      }
    } catch {}
  }
  return [];
}

export function invalidatePrivilegePassesCache(): void {
  memoryPassesCache = null;
}

/**
 * Fetches all Privilege Passes for Studio management (Owner-only collection list).
 */
export async function fetchAllPrivilegePasses(
  forceServer: boolean = false
): Promise<PrivilegePass[]> {
  if (
    !forceServer &&
    memoryPassesCache &&
    Date.now() - memoryPassesCache.fetchedAt < PASSES_CACHE_TTL_MS
  ) {
    return memoryPassesCache.passes;
  }

  if (isFirestoreQuotaExceeded()) {
    return loadPassesCache();
  }

  try {
    const snap = await getDocs(
      query(collection(db, PRIVILEGE_PASSES_COLLECTION), limit(MAX_PASSES_FETCH))
    );
    const list = snap.docs
      .map((d) => normalizePassRecord({ id: d.id, ...d.data() }, d.id))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    savePassesCache(list);
    return list;
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return loadPassesCache();
    }
    const msg = err?.message || "";
    if (msg.includes("Missing or insufficient permissions")) {
      handleFirestoreError(err, OperationType.LIST, PRIVILEGE_PASSES_COLLECTION);
    }
    console.warn("Failed to fetch privilege passes from Firestore, using cache:", err);
    return loadPassesCache();
  }
}

export interface PrivilegePassDraft {
  code: string;
  label: string;
  description?: string;
  discountType: PrivilegePassDiscountType;
  discountValue: number;
  maxDiscountCap?: number;
  minimumOrderAmount?: number;
  freeShipping?: boolean;
  isActive: boolean;
  stackableWithReferral?: boolean;
  usageLimit?: number;
  startsAt?: number | null;
  expiresAt?: number | null;
}

function validateDraft(draft: PrivilegePassDraft): string | null {
  const code = normalizePassCode(draft.code);
  if (!PASS_CODE_REGEX.test(code)) {
    return "Pass code must be 2–32 characters (letters, numbers, hyphens, or underscores).";
  }
  if (!draft.label || !draft.label.trim()) {
    return "Pass label is required.";
  }
  const val = Number(draft.discountValue) || 0;
  if (val <= 0 && !draft.freeShipping) {
    return "Enter a discount greater than 0 or enable complimentary dispatch.";
  }
  if (draft.discountType === "percentage" && val > 100) {
    return "Percentage discount cannot exceed 100%.";
  }
  if (draft.startsAt && draft.expiresAt && draft.expiresAt <= draft.startsAt) {
    return "Expiration date must be after the start date.";
  }
  return null;
}

/**
 * Creates a new Privilege Pass in Firestore (document ID = normalized uppercase code).
 */
export async function createPrivilegePass(
  draft: PrivilegePassDraft,
  actorEmail?: string
): Promise<PrivilegePass> {
  const validationErr = validateDraft(draft);
  if (validationErr) throw new Error(validationErr);

  const code = normalizePassCode(draft.code);
  const now = Date.now();
  const normalized = normalizePassRecord(
    {
      ...draft,
      id: code,
      code,
      usageCount: 0,
      lastUsedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: actorEmail || "owner",
      updatedBy: actorEmail || "owner",
    },
    code
  );

  if (isFirestoreQuotaExceeded()) {
    const existing = loadPassesCache();
    if (existing.some((p) => p.code === code)) {
      throw new Error(`A Privilege Pass with code "${code}" already exists.`);
    }
    savePassesCache([normalized, ...existing]);
    return normalized;
  }

  const ref = doc(db, PRIVILEGE_PASSES_COLLECTION, code);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      throw new Error(`A Privilege Pass with code "${code}" already exists.`);
    }
    await setDoc(ref, buildFirestorePassPayload(normalized));
    const current = loadPassesCache().filter((p) => p.code !== code);
    savePassesCache([normalized, ...current]);
    return normalized;
  } catch (err: any) {
    if (err?.message?.includes("already exists")) throw err;
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      const current = loadPassesCache().filter((p) => p.code !== code);
      savePassesCache([normalized, ...current]);
      return normalized;
    }
    handleFirestoreError(err, OperationType.CREATE, `${PRIVILEGE_PASSES_COLLECTION}/${code}`);
    throw err;
  }
}

/**
 * Updates an existing Privilege Pass. Supports safely renaming the pass code.
 */
export async function updatePrivilegePass(
  existingCode: string,
  draft: PrivilegePassDraft,
  existingRecord: PrivilegePass,
  actorEmail?: string
): Promise<PrivilegePass> {
  const validationErr = validateDraft(draft);
  if (validationErr) throw new Error(validationErr);

  const oldCode = normalizePassCode(existingCode);
  const nextCode = normalizePassCode(draft.code);
  const now = Date.now();

  const updated = normalizePassRecord(
    {
      ...existingRecord,
      ...draft,
      id: nextCode,
      code: nextCode,
      usageCount: existingRecord.usageCount || 0,
      lastUsedAt: existingRecord.lastUsedAt ?? null,
      createdAt: existingRecord.createdAt || now,
      createdBy: existingRecord.createdBy || actorEmail || "owner",
      updatedAt: now,
      updatedBy: actorEmail || "owner",
    },
    nextCode
  );

  if (isFirestoreQuotaExceeded()) {
    const current = loadPassesCache();
    if (oldCode !== nextCode && current.some((p) => p.code === nextCode)) {
      throw new Error(`A Privilege Pass with code "${nextCode}" already exists.`);
    }
    const nextList = [updated, ...current.filter((p) => p.code !== oldCode && p.code !== nextCode)]
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    savePassesCache(nextList);
    return updated;
  }

  try {
    const nextRef = doc(db, PRIVILEGE_PASSES_COLLECTION, nextCode);
    if (oldCode !== nextCode) {
      const collision = await getDoc(nextRef);
      if (collision.exists()) {
        throw new Error(`Cannot rename: Privilege Pass "${nextCode}" already exists.`);
      }
      await setDoc(nextRef, buildFirestorePassPayload(updated));
      await deleteDoc(doc(db, PRIVILEGE_PASSES_COLLECTION, oldCode));
    } else {
      await setDoc(nextRef, buildFirestorePassPayload(updated));
    }

    const current = loadPassesCache();
    const nextList = [updated, ...current.filter((p) => p.code !== oldCode && p.code !== nextCode)]
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    savePassesCache(nextList);
    return updated;
  } catch (err: any) {
    if (err?.message?.includes("already exists")) throw err;
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      const current = loadPassesCache();
      const nextList = [updated, ...current.filter((p) => p.code !== oldCode && p.code !== nextCode)];
      savePassesCache(nextList);
      return updated;
    }
    handleFirestoreError(err, OperationType.UPDATE, `${PRIVILEGE_PASSES_COLLECTION}/${nextCode}`);
    throw err;
  }
}

/**
 * Quick pause / activate toggle for a Privilege Pass.
 */
export async function togglePrivilegePassActive(
  pass: PrivilegePass,
  nextActive: boolean,
  actorEmail?: string
): Promise<PrivilegePass> {
  return updatePrivilegePass(
    pass.code,
    {
      code: pass.code,
      label: pass.label,
      description: pass.description,
      discountType: pass.discountType,
      discountValue: pass.discountValue,
      maxDiscountCap: pass.maxDiscountCap,
      minimumOrderAmount: pass.minimumOrderAmount,
      freeShipping: pass.freeShipping,
      isActive: nextActive,
      stackableWithReferral: pass.stackableWithReferral,
      usageLimit: pass.usageLimit,
      startsAt: pass.startsAt,
      expiresAt: pass.expiresAt,
    },
    pass,
    actorEmail
  );
}

/**
 * Permanently deletes a Privilege Pass from Firestore.
 */
export async function deletePrivilegePass(code: string): Promise<void> {
  const cleanCode = normalizePassCode(code);
  const remaining = loadPassesCache().filter((p) => p.code !== cleanCode);
  savePassesCache(remaining);

  if (isFirestoreQuotaExceeded()) return;

  try {
    await deleteDoc(doc(db, PRIVILEGE_PASSES_COLLECTION, cleanCode));
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, `${PRIVILEGE_PASSES_COLLECTION}/${cleanCode}`);
    throw err;
  }
}

export interface PrivilegePassValidationResult {
  valid: boolean;
  code: string;
  pass?: PrivilegePass;
  discountAmount: number;
  message: string;
}

/**
 * Validates a Privilege Pass code entered by a customer at checkout using a single-doc getDoc.
 * (Customers cannot list all passes — keeping VIP/private pass codes confidential.)
 */
export async function validatePrivilegePass(
  rawCode: string,
  subtotal: number
): Promise<PrivilegePassValidationResult> {
  const code = normalizePassCode(rawCode);
  if (!PASS_CODE_REGEX.test(code)) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      message: "Enter a valid Privilege Pass code (2–32 alphanumeric characters).",
    };
  }

  let pass: PrivilegePass | null = null;

  if (!isFirestoreQuotaExceeded()) {
    try {
      const snap = await getDoc(doc(db, PRIVILEGE_PASSES_COLLECTION, code));
      if (snap.exists()) {
        pass = normalizePassRecord({ id: snap.id, ...snap.data() }, snap.id);
      }
    } catch (err: any) {
      if (isQuotaError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn("Could not validate privilege pass from Firestore:", err);
        return {
          valid: false,
          code,
          discountAmount: 0,
          message: "Unable to verify Privilege Pass right now. Please try again.",
        };
      }
    }
  }

  // Fallback to local cache only when offline/quota-exceeded
  if (!pass && isFirestoreQuotaExceeded()) {
    pass = loadPassesCache().find((p) => p.code === code) || null;
  }

  if (!pass) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      message: `Privilege Pass "${code}" was not found in the Studio registry.`,
    };
  }

  const now = Date.now();
  const state = getPassLifecycleState(pass, now);

  if (state === "paused") {
    return {
      valid: false,
      code,
      pass,
      discountAmount: 0,
      message: `Privilege Pass "${code}" is currently inactive.`,
    };
  }

  if (state === "scheduled" && pass.startsAt) {
    return {
      valid: false,
      code,
      pass,
      discountAmount: 0,
      message: `Privilege Pass "${code}" activates on ${new Date(pass.startsAt).toLocaleDateString()}.`,
    };
  }

  if (state === "expired") {
    return {
      valid: false,
      code,
      pass,
      discountAmount: 0,
      message: `Privilege Pass "${code}" has expired.`,
    };
  }

  if (state === "exhausted") {
    return {
      valid: false,
      code,
      pass,
      discountAmount: 0,
      message: `Privilege Pass "${code}" has reached its redemption limit.`,
    };
  }

  const minOrder = pass.minimumOrderAmount || 0;
  if (minOrder > 0 && subtotal < minOrder) {
    const needed = minOrder - subtotal;
    return {
      valid: false,
      code,
      pass,
      discountAmount: 0,
      message: `Requires a minimum subtotal of Rs. ${minOrder.toLocaleString()} PKR (add Rs. ${needed.toLocaleString()} PKR more).`,
    };
  }

  let discountAmount = 0;
  if (pass.discountType === "percentage") {
    const rawDiscount = Math.round((subtotal * pass.discountValue) / 100);
    discountAmount =
      pass.maxDiscountCap && pass.maxDiscountCap > 0
        ? Math.min(rawDiscount, pass.maxDiscountCap)
        : rawDiscount;
  } else {
    discountAmount = Math.min(subtotal, Math.round(pass.discountValue));
  }

  const benefitLabel = formatPassBenefit(pass);
  const message =
    discountAmount > 0 && pass.freeShipping
      ? `${pass.label} verified — -Rs. ${discountAmount.toLocaleString()} PKR + complimentary dispatch.`
      : discountAmount > 0
      ? `${pass.label} verified (${benefitLabel}) — -Rs. ${discountAmount.toLocaleString()} PKR applied.`
      : pass.freeShipping
      ? `${pass.label} verified — complimentary archival dispatch unlocked.`
      : `${pass.label} verified.`;

  return {
    valid: true,
    code: pass.code,
    pass,
    discountAmount,
    message,
  };
}

/**
 * Atomically increments the usageCount of a Privilege Pass after a website order is saved.
 * Non-blocking: order success never depends on this counter increment.
 */
export async function recordPrivilegePassRedemption(code: string): Promise<void> {
  const cleanCode = normalizePassCode(code);
  if (!PASS_CODE_REGEX.test(cleanCode)) return;

  const now = Date.now();
  const cached = loadPassesCache();
  if (cached.length > 0) {
    savePassesCache(
      cached.map((p) =>
        p.code === cleanCode
          ? { ...p, usageCount: (p.usageCount || 0) + 1, lastUsedAt: now }
          : p
      )
    );
  }

  if (isFirestoreQuotaExceeded()) return;

  try {
    await updateDoc(doc(db, PRIVILEGE_PASSES_COLLECTION, cleanCode), {
      usageCount: increment(1),
      lastUsedAt: now,
    });
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return;
    }
    console.warn("Could not increment Privilege Pass usage count:", err);
  }
}

/**
 * Releases one redemption slot back to a Privilege Pass when a pass-bearing order
 * is cancelled or deleted from Studio, so customers can re-order using the pass.
 */
export async function releasePrivilegePassRedemption(code: string): Promise<void> {
  const cleanCode = normalizePassCode(code);
  if (!PASS_CODE_REGEX.test(cleanCode)) return;

  const now = Date.now();
  const cached = loadPassesCache();
  if (cached.length > 0) {
    savePassesCache(
      cached.map((p) =>
        p.code === cleanCode
          ? { ...p, usageCount: Math.max(0, (p.usageCount || 0) - 1), updatedAt: now }
          : p
      )
    );
  }

  if (isFirestoreQuotaExceeded()) return;

  try {
    const ref = doc(db, PRIVILEGE_PASSES_COLLECTION, cleanCode);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;

    const currentCount = Math.max(0, Math.floor(Number(snap.data()?.usageCount) || 0));
    if (currentCount <= 0) return;

    const nextCount = Math.max(0, currentCount - 1);
    await updateDoc(ref, {
      usageCount: nextCount,
      updatedAt: now,
    });

    const latestCached = loadPassesCache();
    if (latestCached.length > 0) {
      savePassesCache(
        latestCached.map((p) =>
          p.code === cleanCode ? { ...p, usageCount: nextCount, updatedAt: now } : p
        )
      );
    }
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return;
    }
    console.warn("Could not release Privilege Pass redemption slot:", err);
  }
}

/**
 * Re-consumes one redemption slot when the owner restores a previously cancelled
 * pass-bearing order back to an active status.
 */
export async function consumePrivilegePassRedemptionAsOwner(code: string): Promise<void> {
  const cleanCode = normalizePassCode(code);
  if (!PASS_CODE_REGEX.test(cleanCode)) return;

  const now = Date.now();
  const cached = loadPassesCache();
  if (cached.length > 0) {
    savePassesCache(
      cached.map((p) =>
        p.code === cleanCode
          ? { ...p, usageCount: (p.usageCount || 0) + 1, lastUsedAt: now, updatedAt: now }
          : p
      )
    );
  }

  if (isFirestoreQuotaExceeded()) return;

  try {
    const ref = doc(db, PRIVILEGE_PASSES_COLLECTION, cleanCode);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;

    const currentCount = Math.max(0, Math.floor(Number(snap.data()?.usageCount) || 0));
    const nextCount = currentCount + 1;
    await updateDoc(ref, {
      usageCount: nextCount,
      lastUsedAt: now,
      updatedAt: now,
    });

    const latestCached = loadPassesCache();
    if (latestCached.length > 0) {
      savePassesCache(
        latestCached.map((p) =>
          p.code === cleanCode
            ? { ...p, usageCount: nextCount, lastUsedAt: now, updatedAt: now }
            : p
        )
      );
    }
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return;
    }
    console.warn("Could not re-consume Privilege Pass redemption slot:", err);
  }
}

