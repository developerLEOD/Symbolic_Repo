/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * SYMBOLIC — Real-Time Individual Specimen Inventory Tracking Service
 */

import { useEffect, useState } from "react";
import { Artifact, CartItem, Specimen, SpecimenTrackingRecord } from "../types";
import { handleFirestoreError, OperationType } from "./firestoreErrors";
import {
  isFirestoreQuotaExceeded,
  isQuotaError,
  markFirestoreQuotaExceeded,
} from "./firestoreCircuitBreaker";

async function loadTrackingDb() {
  const [fb, fs] = await Promise.all([
    import("./firebase"),
    import("firebase/firestore"),
  ]);
  return { db: fb.db, ...fs };
}
import {
  getArtifactVariantAvailabilityState,
  getVariantAvailabilityState,
  getVariantTrackingKey,
  normalizeTrackingDocId,
  SpecimenTrackingMap,
} from "./variantAvailability";

export const SPECIMEN_TRACKING_COLLECTION = "specimen_tracking";
export const SPECIMEN_TRACKING_CACHE_KEY = "sym_specimen_tracking_cache_v1";
export const SPECIMEN_TRACKING_UPDATED_EVENT = "sym_specimen_tracking_updated";

const TRACKING_TTL_MS = 20 * 1000;
const MAX_TRACKING_DOCS = 200;

let memoryTrackingCache: { map: SpecimenTrackingMap; fetchedAt: number } | null = null;
let inFlightTrackingPromise: Promise<SpecimenTrackingMap> | null = null;

function readCachedTrackingMap(): SpecimenTrackingMap {
  if (memoryTrackingCache) return { ...memoryTrackingCache.map };
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(SPECIMEN_TRACKING_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as SpecimenTrackingMap;
    }
  } catch {}
  return {};
}

function writeCachedTrackingMap(map: SpecimenTrackingMap, emitEvent: boolean = false) {
  memoryTrackingCache = { map: { ...map }, fetchedAt: Date.now() };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SPECIMEN_TRACKING_CACHE_KEY, JSON.stringify(map));
    } catch {}
    if (emitEvent) {
      window.dispatchEvent(new CustomEvent(SPECIMEN_TRACKING_UPDATED_EVENT));
    }
  }
}

function patchCachedRecord(record: SpecimenTrackingRecord) {
  const current = readCachedTrackingMap();
  current[record.specimenId] = record;
  writeCachedTrackingMap(current, true);
}

export async function fetchSpecimenTrackingMap(
  forceServer: boolean = false
): Promise<SpecimenTrackingMap> {
  const now = Date.now();
  if (!forceServer && memoryTrackingCache && now - memoryTrackingCache.fetchedAt < TRACKING_TTL_MS) {
    return { ...memoryTrackingCache.map };
  }
  if (!forceServer && inFlightTrackingPromise) {
    return inFlightTrackingPromise;
  }
  if (isFirestoreQuotaExceeded()) {
    return readCachedTrackingMap();
  }

  const run = async (): Promise<SpecimenTrackingMap> => {
    try {
      const { db, collection, getDocs, limit, query } = await loadTrackingDb();
      const q = query(collection(db, SPECIMEN_TRACKING_COLLECTION), limit(MAX_TRACKING_DOCS));
      const snap = await getDocs(q);
      const nextMap: SpecimenTrackingMap = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const sid = String(d?.specimenId || docSnap.id);
        nextMap[sid] = {
          specimenId: sid,
          parentArtifactId: typeof d?.parentArtifactId === "string" ? d.parentArtifactId : undefined,
          claimedCount: Math.max(0, Number(d?.claimedCount || 0)),
          updatedAt: Number(d?.updatedAt || Date.now()),
          lastClaimedAt: typeof d?.lastClaimedAt === "number" ? d.lastClaimedAt : undefined,
        };
      });
      writeCachedTrackingMap(nextMap, false);
      return nextMap;
    } catch (error) {
      if (isQuotaError(error)) {
        markFirestoreQuotaExceeded();
      } else {
        handleFirestoreError(error, OperationType.LIST, SPECIMEN_TRACKING_COLLECTION);
      }
      return readCachedTrackingMap();
    } finally {
      inFlightTrackingPromise = null;
    }
  };

  inFlightTrackingPromise = run();
  return inFlightTrackingPromise;
}

export function extractSpecimenDemandFromItems(
  items: CartItem[]
): Map<string, { specimenId: string; quantity: number; parentArtifactId?: string; variantId?: string }> {
  const counts = new Map<
    string,
    { specimenId: string; quantity: number; parentArtifactId?: string; variantId?: string }
  >();

  for (const item of items || []) {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));

    // Individually track ArtifactVariant stock claims if an ArtifactVariant was selected
    if (item.variantId) {
      const varDocId = getVariantTrackingKey(item.variantId);
      const prevVar = counts.get(varDocId);
      counts.set(varDocId, {
        specimenId: varDocId,
        parentArtifactId: item.artifactId,
        variantId: item.variantId,
        quantity: (prevVar?.quantity || 0) + qty,
      });
    }

    if (item.isSetBundle && Array.isArray(item.includedSpecimens) && item.includedSpecimens.length > 0) {
      for (const inc of item.includedSpecimens) {
        if (!inc?.specimenId) continue;
        const docId = normalizeTrackingDocId(inc.specimenId);
        const prev = counts.get(docId);
        counts.set(docId, {
          specimenId: docId,
          parentArtifactId: item.artifactId,
          quantity: (prev?.quantity || 0) + qty,
        });
      }
    } else {
      const rawId = item.specimenId || item.productId;
      if (!rawId || String(rawId).startsWith("manual-") || String(rawId).startsWith("set_")) continue;
      const docId = normalizeTrackingDocId(rawId);
      const prev = counts.get(docId);
      counts.set(docId, {
        specimenId: docId,
        parentArtifactId: item.artifactId,
        quantity: (prev?.quantity || 0) + qty,
      });
    }
  }

  return counts;
}

export interface CartAvailabilityCheckResult {
  ok: boolean;
  reason?: string;
}

export async function validateCartItemsAvailability(
  items: CartItem[],
  specimens: Specimen[],
  artifacts: Artifact[] = []
): Promise<CartAvailabilityCheckResult> {
  const demandMap = extractSpecimenDemandFromItems(items);
  if (demandMap.size === 0 || (specimens.length === 0 && artifacts.length === 0)) {
    return { ok: true };
  }

  const trackingMap = await fetchSpecimenTrackingMap(true);
  const now = Date.now();

  for (const [docId, entry] of demandMap.entries()) {
    // 1. Validate ArtifactVariant demand if this entry is a variant tracking doc
    if (entry.variantId) {
      const parentArt = artifacts.find(
        (a) =>
          (entry.parentArtifactId && (a.id === entry.parentArtifactId || a.artifactId === entry.parentArtifactId)) ||
          a.variants?.some((v) => v.id === entry.variantId)
      );
      const variant = parentArt?.variants?.find((v) => v.id === entry.variantId);
      if (variant) {
        const vState = getArtifactVariantAvailabilityState(variant, trackingMap, now);
        if (vState.isUpcoming) {
          return {
            ok: false,
            reason: `Variant "${variant.name}" has not opened yet (${vState.headlineText}).`,
          };
        }
        if (vState.isExpired) {
          return {
            ok: false,
            reason: `The release window for variant "${variant.name}" has closed.`,
          };
        }
        if (vState.isSoldOut) {
          return {
            ok: false,
            reason: `Variant "${variant.name}" is completely allotted (0 pieces remaining).`,
          };
        }
        if (vState.totalLimit > 0 && entry.quantity > vState.remainingQuantity) {
          return {
            ok: false,
            reason: `Only ${vState.remainingQuantity} piece${vState.remainingQuantity === 1 ? "" : "s"} remaining for variant "${variant.name}".`,
          };
        }
      }
      continue;
    }

    // 2. Validate Specimen demand
    const spec = specimens.find(
      (s) => normalizeTrackingDocId(s.id) === docId || s.id === entry.specimenId
    );
    if (!spec) continue;

    const state = getVariantAvailabilityState(spec, trackingMap, now);
    if (state.isUpcoming) {
      return {
        ok: false,
        reason: `${spec.medium}${spec.variantName ? ` (${spec.variantName})` : ""} has not opened yet (${state.headlineText}).`,
      };
    }
    if (state.isExpired) {
      return {
        ok: false,
        reason: `The release window for ${spec.medium}${spec.variantName ? ` (${spec.variantName})` : ""} has closed.`,
      };
    }
    if (state.isSoldOut) {
      return {
        ok: false,
        reason: `${spec.medium}${spec.variantName ? ` (${spec.variantName})` : ""} is completely allotted (0 pieces remaining).`,
      };
    }
    if (state.remainingQuantity > 0 && entry.quantity > state.remainingQuantity) {
      return {
        ok: false,
        reason: `Only ${state.remainingQuantity} piece${state.remainingQuantity === 1 ? "" : "s"} remaining for ${spec.medium}${spec.variantName ? ` (${spec.variantName})` : ""}.`,
      };
    }
  }

  return { ok: true };
}

/**
 * Increments tracked claimed counts for each specimen in an order.
 */
export async function claimSpecimensForOrder(
  items: CartItem[],
  specimens: Specimen[] = []
): Promise<void> {
  const demandMap = extractSpecimenDemandFromItems(items);
  if (demandMap.size === 0) return;
  if (isFirestoreQuotaExceeded()) return;

  const now = Date.now();
  const { db, doc, runTransaction } = await loadTrackingDb();

  for (const [docId, entry] of demandMap.entries()) {
    const matchingSpec = specimens.find(
      (s) => normalizeTrackingDocId(s.id) === docId || s.id === entry.specimenId
    );
    const qtyToClaim = Math.min(50, Math.max(1, entry.quantity));
    const ref = doc(db, SPECIMEN_TRACKING_COLLECTION, docId);

    try {
      const updatedRecord = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const existingCount = snap.exists()
          ? Math.max(0, Number(snap.data()?.claimedCount || 0))
          : 0;
        const nextCount = existingCount + qtyToClaim;
        const parentArtifactId =
          entry.parentArtifactId ||
          matchingSpec?.parentArtifactId ||
          (snap.exists() && typeof snap.data()?.parentArtifactId === "string"
            ? snap.data()?.parentArtifactId
            : undefined);

        const payload: SpecimenTrackingRecord = {
          specimenId: docId,
          ...(parentArtifactId ? { parentArtifactId: String(parentArtifactId).slice(0, 128) } : {}),
          claimedCount: nextCount,
          updatedAt: now,
          lastClaimedAt: now,
        };

        if (snap.exists()) {
          tx.update(ref, {
            claimedCount: nextCount,
            updatedAt: now,
            lastClaimedAt: now,
          });
        } else {
          tx.set(ref, payload);
        }

        return payload;
      });

      patchCachedRecord(updatedRecord);
    } catch (error) {
      if (isQuotaError(error)) {
        markFirestoreQuotaExceeded();
      } else {
        handleFirestoreError(error, OperationType.WRITE, `${SPECIMEN_TRACKING_COLLECTION}/${docId}`);
      }
    }
  }
}

/**
 * Decrements tracked claimed counts (clamped at 0) when an owner cancels or deletes an order.
 */
export async function releaseSpecimensForOrder(items: CartItem[]): Promise<boolean> {
  const demandMap = extractSpecimenDemandFromItems(items);
  if (demandMap.size === 0 || isFirestoreQuotaExceeded()) return false;

  const now = Date.now();
  let releasedAny = false;
  const { db, doc, runTransaction } = await loadTrackingDb();

  for (const [docId, entry] of demandMap.entries()) {
    const qtyToRelease = Math.max(1, entry.quantity);
    const ref = doc(db, SPECIMEN_TRACKING_COLLECTION, docId);

    try {
      const updated = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return null;
        const prevData = snap.data() || {};
        const prevCount = Math.max(0, Number(prevData.claimedCount || 0));
        const nextCount = Math.max(0, prevCount - qtyToRelease);

        const nextPayload: SpecimenTrackingRecord = {
          specimenId: docId,
          ...(typeof prevData.parentArtifactId === "string"
            ? { parentArtifactId: prevData.parentArtifactId }
            : {}),
          claimedCount: nextCount,
          updatedAt: now,
          ...(typeof prevData.lastClaimedAt === "number"
            ? { lastClaimedAt: prevData.lastClaimedAt }
            : {}),
        };

        tx.set(ref, nextPayload);
        return nextPayload;
      });

      if (updated) {
        patchCachedRecord(updated);
        releasedAny = true;
      }
    } catch (error) {
      if (isQuotaError(error)) {
        markFirestoreQuotaExceeded();
      } else {
        handleFirestoreError(error, OperationType.WRITE, `${SPECIMEN_TRACKING_COLLECTION}/${docId}`);
      }
    }
  }

  return releasedAny;
}

/**
 * Studio owner helper to reset or adjust tracked claims for an individual specimen.
 */
export async function resetSpecimenTrackingCount(
  specimenId: string,
  parentArtifactId?: string,
  nextCount: number = 0
): Promise<void> {
  const docId = normalizeTrackingDocId(specimenId);
  if (isFirestoreQuotaExceeded()) return;
  const now = Date.now();
  const safeCount = Math.max(0, Math.floor(Number(nextCount) || 0));
  const payload: SpecimenTrackingRecord = {
    specimenId: docId,
    ...(parentArtifactId ? { parentArtifactId: String(parentArtifactId).slice(0, 128) } : {}),
    claimedCount: safeCount,
    updatedAt: now,
  };

  try {
    const { db, doc, getDoc, setDoc } = await loadTrackingDb();
    const ref = doc(db, SPECIMEN_TRACKING_COLLECTION, docId);
    const snap = await getDoc(ref);
    if (snap.exists() && typeof snap.data()?.lastClaimedAt === "number") {
      payload.lastClaimedAt = snap.data()?.lastClaimedAt;
    }
    await setDoc(ref, payload);
    patchCachedRecord(payload);
  } catch (error) {
    if (isQuotaError(error)) {
      markFirestoreQuotaExceeded();
    } else {
      handleFirestoreError(error, OperationType.WRITE, `${SPECIMEN_TRACKING_COLLECTION}/${docId}`);
    }
  }
}

export async function resetArtifactVariantTrackingCount(
  variantId: string,
  parentArtifactId?: string,
  nextCount: number = 0
): Promise<void> {
  return resetSpecimenTrackingCount(getVariantTrackingKey(variantId), parentArtifactId, nextCount);
}

/**
 * React hook returning the reactive SpecimenTrackingMap synchronized with Firestore & local updates.
 */
export function useSpecimenTrackingMap(): SpecimenTrackingMap {
  const [trackingMap, setTrackingMap] = useState<SpecimenTrackingMap>(() => readCachedTrackingMap());

  useEffect(() => {
    let active = true;
    let timerId: number | null = null;
    let idleId: number | null = null;

    const sync = (forceServer: boolean = false) => {
      if (!active) return;
      fetchSpecimenTrackingMap(forceServer).then((map) => {
        if (active) setTrackingMap(map);
      });
    };

    const scheduleDeferredSync = () => {
      if (!active) return;
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === "function") {
        idleId = win.requestIdleCallback(() => sync(false), { timeout: 2500 });
      } else {
        timerId = window.setTimeout(() => sync(false), 1800);
      }
    };

    if (document.readyState === "complete") {
      timerId = window.setTimeout(scheduleDeferredSync, 600);
    } else {
      window.addEventListener("load", scheduleDeferredSync, { once: true });
    }

    const onUpdated = () => {
      if (active) {
        setTrackingMap(readCachedTrackingMap());
      }
    };

    window.addEventListener(SPECIMEN_TRACKING_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener("load", scheduleDeferredSync);
      window.removeEventListener(SPECIMEN_TRACKING_UPDATED_EVENT, onUpdated);
      if (timerId !== null) window.clearTimeout(timerId);
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
    };
  }, []);

  return trackingMap;
}
