/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from "react";
import {
  AppliedArtifactOfferSummary,
  Artifact,
  ArtifactOfferCompleteSetMode,
  ArtifactOfferConfig,
  ArtifactOfferConstraintMode,
  ArtifactOfferOrderClaim,
  ArtifactOfferTrackingRecord,
  CartItem,
  Specimen,
} from "../types";
import {
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isQuotaError,
} from "./firestoreCircuitBreaker";
import { OperationType, handleFirestoreError } from "./firestoreErrors";

export const ARTIFACT_OFFER_TRACKING_COLLECTION = "artifact_offer_tracking";

const TRACKING_CACHE_TTL_MS = 60 * 1000;
let memoryOfferTrackingMap: Record<string, ArtifactOfferTrackingRecord> = {};
let lastOfferTrackingFetchAt = 0;

export type ArtifactOfferLifecycleStatus =
  | "none"
  | "disabled"
  | "scheduled"
  | "active"
  | "expired"
  | "sold_out";

export interface ArtifactOfferState {
  hasOffer: boolean;
  isActive: boolean;
  status: ArtifactOfferLifecycleStatus;
  offer: ArtifactOfferConfig | null;
  discountPercentage: number;
  claimedCount: number;
  maxSpecimens: number | null;
  remainingSpecimens: number | null;
  timeRemainingMs: number | null;
  countdownLabel: string | null;
  isTimeConstrained: boolean;
  isQuantityConstrained: boolean;
  isUrgent: boolean;
  badgeText: string;
  shortLabel: string;
  statusSummary: string;
  allowsSpecimen: (specimenId?: string, isSetBundle?: boolean) => boolean;
}

export interface CartItemOfferAdjustment {
  itemId: string;
  artifactId: string;
  offerTitle: string;
  discountPercentage: number;
  unitDiscount: number;
  totalDiscount: number;
  discountedUnitPrice: number;
  discountedLineTotal: number;
  discountedUnits: number;
  fullPriceUnits: number;
  note?: string;
}

export interface CartOfferEvaluationResult {
  rawSubtotal: number;
  totalDiscount: number;
  discountedSubtotal: number;
  itemAdjustments: Record<string, CartItemOfferAdjustment>;
  appliedOffers: AppliedArtifactOfferSummary[];
  trackingClaims: ArtifactOfferOrderClaim[];
  privilegePassEligibleBase: number;
  referralEligibleBase: number;
  excludedFromPrivilegePassCount: number;
  excludedFromReferralCount: number;
}

let firestoreModPromise: Promise<{
  db: any;
  fs: typeof import("firebase/firestore");
}> | null = null;

async function getFirestoreRuntime() {
  if (!firestoreModPromise) {
    firestoreModPromise = Promise.all([
      import("./firebase"),
      import("firebase/firestore"),
    ]).then(([fbMod, fsMod]) => ({
      db: fbMod.db,
      fs: fsMod,
    }));
  }
  return firestoreModPromise;
}

function parseTimestampMs(isoOrMs?: string | number | null): number | null {
  if (typeof isoOrMs === "number" && Number.isFinite(isoOrMs)) return isoOrMs;
  if (!isoOrMs || typeof isoOrMs !== "string") return null;
  const trimmed = isoOrMs.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

export function normalizeArtifactOffer(raw: any): ArtifactOfferConfig | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;

  const rawDiscount = Number(raw.discountPercentage);
  const discountPercentage = Number.isFinite(rawDiscount)
    ? Math.max(0, Math.min(90, Math.round(rawDiscount)))
    : 0;

  const modeRaw = String(raw.constraintMode || "").toLowerCase();
  const constraintMode: ArtifactOfferConstraintMode =
    modeRaw === "duration" || modeRaw === "quantity" || modeRaw === "both"
      ? (modeRaw as ArtifactOfferConstraintMode)
      : modeRaw === "either"
      ? "both"
      : raw.maxSpecimens && (raw.endsAt || raw.startsAt)
      ? "both"
      : raw.maxSpecimens
      ? "quantity"
      : "duration";

  const completeSetMode: ArtifactOfferCompleteSetMode =
    raw.completeSetMode === "best_of" ? "best_of" : "stack_on_set";

  const maxDiscountPerUnit =
    typeof raw.maxDiscountPerUnit === "number" && Number.isFinite(raw.maxDiscountPerUnit) && raw.maxDiscountPerUnit > 0
      ? Math.round(raw.maxDiscountPerUnit)
      : null;

  const maxSpecimens =
    typeof raw.maxSpecimens === "number" && Number.isFinite(raw.maxSpecimens) && raw.maxSpecimens > 0
      ? Math.round(raw.maxSpecimens)
      : null;

  const minQuantity =
    typeof raw.minQuantity === "number" && Number.isFinite(raw.minQuantity) && raw.minQuantity >= 1
      ? Math.round(raw.minQuantity)
      : 1;

  const maxPerOrder =
    typeof raw.maxPerOrder === "number" && Number.isFinite(raw.maxPerOrder) && raw.maxPerOrder > 0
      ? Math.round(raw.maxPerOrder)
      : null;

  const eligibleSpecimenIds: string[] = Array.isArray(raw.eligibleSpecimenIds)
    ? Array.from(
        new Set<string>(
          raw.eligibleSpecimenIds
            .filter((s: unknown): s is string => typeof s === "string" && s.trim().length > 0)
            .map((s: string) => s.trim())
        )
      )
    : [];

  return {
    enabled: Boolean(raw.enabled),
    offerCycleId: typeof raw.offerCycleId === "string" && raw.offerCycleId.trim()
      ? raw.offerCycleId.trim()
      : undefined,
    title: typeof raw.title === "string" ? raw.title.trim() : "",
    subtitle: typeof raw.subtitle === "string" ? raw.subtitle.trim() : "",
    badgeLabel: typeof raw.badgeLabel === "string" ? raw.badgeLabel.trim() : "",
    discountPercentage,
    maxDiscountPerUnit,
    constraintMode,
    startsAt: typeof raw.startsAt === "string" && raw.startsAt.trim() ? raw.startsAt.trim() : null,
    endsAt: typeof raw.endsAt === "string" && raw.endsAt.trim() ? raw.endsAt.trim() : null,
    maxSpecimens,
    minQuantity,
    maxPerOrder,
    eligibleSpecimenIds,
    applyToCompleteSet: typeof raw.applyToCompleteSet === "boolean" ? raw.applyToCompleteSet : true,
    completeSetMode,
    stackableWithPrivilegePass:
      typeof raw.stackableWithPrivilegePass === "boolean" ? raw.stackableWithPrivilegePass : true,
    stackableWithReferral:
      typeof raw.stackableWithReferral === "boolean" ? raw.stackableWithReferral : true,
    showCountdown: typeof raw.showCountdown === "boolean" ? raw.showCountdown : true,
    showRemainingUnits: typeof raw.showRemainingUnits === "boolean" ? raw.showRemainingUnits : true,
  };
}

export function serializeArtifactOffer(offer?: ArtifactOfferConfig | null): ArtifactOfferConfig | undefined {
  const norm = normalizeArtifactOffer(offer);
  if (!norm) return undefined;
  const hasMeaningfulData =
    norm.enabled ||
    norm.discountPercentage > 0 ||
    Boolean(norm.title) ||
    Boolean(norm.endsAt) ||
    Boolean(norm.maxSpecimens);
  if (!hasMeaningfulData) return undefined;

  return {
    enabled: norm.enabled,
    ...(norm.offerCycleId ? { offerCycleId: norm.offerCycleId } : {}),
    ...(norm.title ? { title: norm.title } : {}),
    ...(norm.subtitle ? { subtitle: norm.subtitle } : {}),
    ...(norm.badgeLabel ? { badgeLabel: norm.badgeLabel } : {}),
    discountPercentage: norm.discountPercentage,
    ...(norm.maxDiscountPerUnit ? { maxDiscountPerUnit: norm.maxDiscountPerUnit } : {}),
    constraintMode: norm.constraintMode,
    ...(norm.startsAt ? { startsAt: norm.startsAt } : {}),
    ...(norm.endsAt ? { endsAt: norm.endsAt } : {}),
    ...(norm.maxSpecimens ? { maxSpecimens: norm.maxSpecimens } : {}),
    ...(norm.minQuantity && norm.minQuantity > 1 ? { minQuantity: norm.minQuantity } : {}),
    ...(norm.maxPerOrder ? { maxPerOrder: norm.maxPerOrder } : {}),
    ...(norm.eligibleSpecimenIds && norm.eligibleSpecimenIds.length > 0
      ? { eligibleSpecimenIds: norm.eligibleSpecimenIds }
      : {}),
    applyToCompleteSet: norm.applyToCompleteSet !== false,
    ...(norm.completeSetMode && norm.completeSetMode !== "stack_on_set"
      ? { completeSetMode: norm.completeSetMode }
      : {}),
    stackableWithPrivilegePass: norm.stackableWithPrivilegePass !== false,
    stackableWithReferral: norm.stackableWithReferral !== false,
    showCountdown: norm.showCountdown !== false,
    showRemainingUnits: norm.showRemainingUnits !== false,
  };
}

export function formatOfferCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return "00S";
  const totalSec = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  if (days > 0) return `${days}D ${pad(hours)}H ${pad(mins)}M`;
  if (hours > 0) return `${pad(hours)}H ${pad(mins)}M ${pad(secs)}S`;
  return `${pad(mins)}M ${pad(secs)}S`;
}

export function calculateOfferUnitSavings(
  basePrice: number,
  offer?: ArtifactOfferConfig | null
): number {
  if (!offer || !offer.enabled || offer.discountPercentage <= 0 || basePrice <= 0) {
    return 0;
  }
  let discount = Math.round(basePrice * (offer.discountPercentage / 100));
  if (offer.maxDiscountPerUnit && offer.maxDiscountPerUnit > 0) {
    discount = Math.min(discount, offer.maxDiscountPerUnit);
  }
  return Math.max(0, Math.min(basePrice, discount));
}

export function getOfferTrackingRecord(
  artifact: Artifact | null | undefined,
  trackingMap?: Record<string, ArtifactOfferTrackingRecord>
): ArtifactOfferTrackingRecord | undefined {
  if (!artifact || !trackingMap) return undefined;
  return trackingMap[artifact.id] || (artifact.artifactId ? trackingMap[artifact.artifactId] : undefined);
}

export function getArtifactOfferState(
  artifact?: Artifact | null,
  trackingMap?: Record<string, ArtifactOfferTrackingRecord>,
  nowMs: number = Date.now()
): ArtifactOfferState {
  const offer = normalizeArtifactOffer(artifact?.offer);
  const emptyAllows = () => false;

  if (!artifact || !offer || !offer.enabled || offer.discountPercentage <= 0) {
    return {
      hasOffer: false,
      isActive: false,
      status: offer && offer.discountPercentage > 0 ? "disabled" : "none",
      offer: offer || null,
      discountPercentage: 0,
      claimedCount: 0,
      maxSpecimens: offer?.maxSpecimens ?? null,
      remainingSpecimens: null,
      timeRemainingMs: null,
      countdownLabel: null,
      isTimeConstrained: false,
      isQuantityConstrained: false,
      isUrgent: false,
      badgeText: "",
      shortLabel: "",
      statusSummary: "",
      allowsSpecimen: emptyAllows,
    };
  }

  const isTimeConstrained = offer.constraintMode === "duration" || offer.constraintMode === "both";
  const isQuantityConstrained = offer.constraintMode === "quantity" || offer.constraintMode === "both";

  const trackingRecord = getOfferTrackingRecord(artifact, trackingMap);
  const sameWave =
    !offer.offerCycleId ||
    !trackingRecord?.offerCycleId ||
    trackingRecord.offerCycleId === offer.offerCycleId;
  const claimedCount = sameWave ? Math.max(0, trackingRecord?.claimedCount || 0) : 0;

  const maxSpecimens = isQuantityConstrained ? offer.maxSpecimens ?? null : null;
  const remainingSpecimens =
    maxSpecimens !== null ? Math.max(0, maxSpecimens - claimedCount) : null;

  const startsMs = isTimeConstrained ? parseTimestampMs(offer.startsAt) : null;
  const endsMs = isTimeConstrained ? parseTimestampMs(offer.endsAt) : null;

  let status: ArtifactOfferLifecycleStatus = "active";
  let timeRemainingMs: number | null = null;
  let countdownLabel: string | null = null;

  if (startsMs !== null && nowMs < startsMs) {
    status = "scheduled";
    timeRemainingMs = Math.max(0, startsMs - nowMs);
    countdownLabel = formatOfferCountdown(timeRemainingMs);
  } else if (endsMs !== null && nowMs >= endsMs) {
    status = "expired";
    timeRemainingMs = 0;
  } else if (remainingSpecimens !== null && remainingSpecimens <= 0) {
    status = "sold_out";
  } else if (endsMs !== null) {
    timeRemainingMs = Math.max(0, endsMs - nowMs);
    countdownLabel = formatOfferCountdown(timeRemainingMs);
  }

  const isActive = status === "active";
  const labelPrefix = offer.badgeLabel || offer.title || "OFFER";
  const discountLabel = `${offer.discountPercentage}% OFF`;

  const parts: string[] = [discountLabel];
  if (isActive && offer.showRemainingUnits !== false && remainingSpecimens !== null && maxSpecimens !== null) {
    parts.push(`${remainingSpecimens}/${maxSpecimens} LEFT`);
  }
  if (isActive && offer.showCountdown !== false && countdownLabel) {
    parts.push(countdownLabel);
  }

  const isUrgent =
    isActive &&
    ((remainingSpecimens !== null && remainingSpecimens <= 5) ||
      (timeRemainingMs !== null && timeRemainingMs < 24 * 60 * 60 * 1000));

  let badgeText = discountLabel;
  if (status === "scheduled") {
    badgeText = `STARTS IN ${countdownLabel || "SOON"} · ${discountLabel}`;
  } else if (status === "expired") {
    badgeText = "OFFER ENDED";
  } else if (status === "sold_out") {
    badgeText = "OFFER QUOTA FILLED";
  } else if (offer.badgeLabel) {
    badgeText = `${offer.badgeLabel} · ${discountLabel}`;
  }

  const statusSummary =
    status === "active"
      ? parts.join(" · ")
      : status === "scheduled"
      ? `Scheduled · ${discountLabel} starts in ${countdownLabel || "soon"}`
      : status === "sold_out"
      ? `${labelPrefix} quota reached (${claimedCount}/${maxSpecimens})`
      : `${labelPrefix} window closed`;

  const allowsSpecimen = (specimenId?: string, isSetBundle?: boolean): boolean => {
    if (!isActive) return false;
    if (isSetBundle) {
      return offer.applyToCompleteSet !== false;
    }
    if (!offer.eligibleSpecimenIds || offer.eligibleSpecimenIds.length === 0) {
      return true;
    }
    if (!specimenId) return false;
    return offer.eligibleSpecimenIds.includes(specimenId);
  };

  return {
    hasOffer: true,
    isActive,
    status,
    offer,
    discountPercentage: offer.discountPercentage,
    claimedCount,
    maxSpecimens,
    remainingSpecimens,
    timeRemainingMs,
    countdownLabel,
    isTimeConstrained,
    isQuantityConstrained,
    isUrgent,
    badgeText,
    shortLabel: offer.badgeLabel || offer.title || discountLabel,
    statusSummary,
    allowsSpecimen,
  };
}

export function calculateSpecimenOfferPrice(
  artifact: Artifact | null | undefined,
  specimen: Specimen | null | undefined,
  trackingMap?: Record<string, ArtifactOfferTrackingRecord>,
  nowMs: number = Date.now()
): {
  basePrice: number;
  finalPrice: number;
  savingsPerUnit: number;
  discountPercentage: number;
  hasActiveDiscount: boolean;
  offerState: ArtifactOfferState;
} {
  const basePrice = Math.max(0, Math.round(specimen?.price || 0));
  const offerState = getArtifactOfferState(artifact, trackingMap, nowMs);

  if (!offerState.isActive || !offerState.offer || !specimen) {
    return {
      basePrice,
      finalPrice: basePrice,
      savingsPerUnit: 0,
      discountPercentage: 0,
      hasActiveDiscount: false,
      offerState,
    };
  }

  if (!offerState.allowsSpecimen(specimen.id, false)) {
    return {
      basePrice,
      finalPrice: basePrice,
      savingsPerUnit: 0,
      discountPercentage: 0,
      hasActiveDiscount: false,
      offerState,
    };
  }

  // Note: minQuantity > 1 unlocks in Cart/Checkout; still display base price on specimen if minQuantity > 1
  if ((offerState.offer.minQuantity || 1) > 1) {
    return {
      basePrice,
      finalPrice: basePrice,
      savingsPerUnit: 0,
      discountPercentage: offerState.discountPercentage,
      hasActiveDiscount: false,
      offerState,
    };
  }

  const savingsPerUnit = calculateOfferUnitSavings(basePrice, offerState.offer);
  const finalPrice = Math.max(0, basePrice - savingsPerUnit);

  return {
    basePrice,
    finalPrice,
    savingsPerUnit,
    discountPercentage: offerState.discountPercentage,
    hasActiveDiscount: savingsPerUnit > 0,
    offerState,
  };
}

function findArtifactForCartItem(item: CartItem, artifacts: Artifact[]): Artifact | undefined {
  if (!artifacts || artifacts.length === 0) return undefined;
  if (item.artifactId) {
    const byId = artifacts.find((a) => a.id === item.artifactId || a.artifactId === item.artifactId);
    if (byId) return byId;
  }
  const targetSpecId = item.specimenId || item.productId;
  if (targetSpecId) {
    const bySpec = artifacts.find(
      (a) => a.id === targetSpecId || a.artifactId === targetSpecId || a.specimenIds?.includes(targetSpecId)
    );
    if (bySpec) return bySpec;
  }
  return undefined;
}

export function evaluateCartArtifactOffers(
  items: CartItem[],
  artifacts: Artifact[],
  trackingMap?: Record<string, ArtifactOfferTrackingRecord>,
  nowMs: number = Date.now()
): CartOfferEvaluationResult {
  const safeItems = Array.isArray(items) ? items : [];
  const rawSubtotal = safeItems.reduce((sum, it) => sum + it.price * it.quantity, 0);

  if (safeItems.length === 0 || !artifacts || artifacts.length === 0) {
    return {
      rawSubtotal,
      totalDiscount: 0,
      discountedSubtotal: rawSubtotal,
      itemAdjustments: {},
      appliedOffers: [],
      trackingClaims: [],
      privilegePassEligibleBase: rawSubtotal,
      referralEligibleBase: rawSubtotal,
      excludedFromPrivilegePassCount: 0,
      excludedFromReferralCount: 0,
    };
  }

  // Group qualifying cart items by canonical Artifact ID
  const itemsByArtifact = new Map<string, { artifact: Artifact; items: CartItem[] }>();
  for (const item of safeItems) {
    const art = findArtifactForCartItem(item, artifacts);
    if (!art) continue;
    const existing = itemsByArtifact.get(art.id);
    if (existing) {
      existing.items.push(item);
    } else {
      itemsByArtifact.set(art.id, { artifact: art, items: [item] });
    }
  }

  const itemAdjustments: Record<string, CartItemOfferAdjustment> = {};
  const appliedOffers: AppliedArtifactOfferSummary[] = [];
  const trackingClaims: ArtifactOfferOrderClaim[] = [];
  const nonPassStackItemIds = new Set<string>();
  const nonRefStackItemIds = new Set<string>();

  for (const [, group] of itemsByArtifact) {
    const { artifact, items: artItems } = group;
    const offerState = getArtifactOfferState(artifact, trackingMap, nowMs);
    if (!offerState.isActive || !offerState.offer) continue;

    const offer = offerState.offer;
    const isSetItem = (it: CartItem) => Boolean(it.isSetBundle || it.isCompleteArtifactSet);
    const getSpecimenWeightPerUnit = (it: CartItem): number => {
      if (!isSetItem(it)) return 1;
      if (Array.isArray(it.includedSpecimens) && it.includedSpecimens.length > 0) {
        if (offer.eligibleSpecimenIds && offer.eligibleSpecimenIds.length > 0) {
          const matching = it.includedSpecimens.filter((s) =>
            offer.eligibleSpecimenIds!.includes(s.specimenId)
          ).length;
          return Math.max(1, matching || it.includedSpecimens.length);
        }
        return it.includedSpecimens.length;
      }
      return Math.max(1, artifact.specimenIds?.length || 1);
    };

    const eligibleItems = artItems.filter((it) =>
      offerState.allowsSpecimen(it.specimenId || it.productId, isSetItem(it))
    );
    if (eligibleItems.length === 0) continue;

    // Check minimum quantity across all qualifying items of this artifact in cart
    const totalEligibleUnits = eligibleItems.reduce(
      (sum, it) => sum + it.quantity * getSpecimenWeightPerUnit(it),
      0
    );
    const minRequired = Math.max(1, offer.minQuantity || 1);
    if (totalEligibleUnits < minRequired) continue;

    // Determine remaining offer quota across global remaining + per-order cap
    let remainingPool: number = Infinity;
    if (offerState.remainingSpecimens !== null) {
      remainingPool = Math.min(remainingPool, offerState.remainingSpecimens);
    }
    if (offer.maxPerOrder && offer.maxPerOrder > 0) {
      remainingPool = Math.min(remainingPool, offer.maxPerOrder);
    }

    let totalArtDiscount = 0;
    let totalArtClaimedUnits = 0;

    for (const item of eligibleItems) {
      if (remainingPool <= 0) break;

      const unitsPerCartQty = getSpecimenWeightPerUnit(item);
      const maxUnitsThisItem = item.quantity * unitsPerCartQty;
      const allocatedSpecimenUnits = Number.isFinite(remainingPool)
        ? Math.min(maxUnitsThisItem, remainingPool)
        : maxUnitsThisItem;

      if (allocatedSpecimenUnits <= 0) continue;

      let unitDiscount = 0;
      if (isSetItem(item) && offer.completeSetMode === "best_of" && Array.isArray(item.includedSpecimens) && item.includedSpecimens.length > 0) {
        const individualTotal = item.includedSpecimens.reduce((s, sp) => s + (sp.price || 0), 0);
        const setSavingsAlready = Math.max(0, individualTotal - item.price);
        const offerSavingsOnIndividual = calculateOfferUnitSavings(individualTotal, offer);
        unitDiscount = Math.max(0, offerSavingsOnIndividual - setSavingsAlready);
      } else {
        unitDiscount = calculateOfferUnitSavings(item.price, offer);
      }

      if (unitDiscount <= 0) continue;

      let itemTotalDiscount = 0;
      let discountedUnitsCount = item.quantity;
      let fullPriceUnitsCount = 0;

      if (unitsPerCartQty === 1) {
        discountedUnitsCount = Math.min(item.quantity, allocatedSpecimenUnits);
        fullPriceUnitsCount = Math.max(0, item.quantity - discountedUnitsCount);
        itemTotalDiscount = unitDiscount * discountedUnitsCount;
      } else {
        // Complete Set bundle weighted by specimen count
        const fullDiscount = unitDiscount * item.quantity;
        const ratio = Math.min(1, allocatedSpecimenUnits / maxUnitsThisItem);
        itemTotalDiscount = Math.round(fullDiscount * ratio);
        discountedUnitsCount = item.quantity;
        fullPriceUnitsCount = 0;
      }

      if (itemTotalDiscount <= 0) continue;

      if (Number.isFinite(remainingPool)) {
        remainingPool = Math.max(0, remainingPool - allocatedSpecimenUnits);
      }

      const discountedLineTotal = Math.max(0, item.price * item.quantity - itemTotalDiscount);
      const discountedUnitPrice = Math.max(0, item.price - unitDiscount);

      itemAdjustments[item.id] = {
        itemId: item.id,
        artifactId: artifact.id,
        offerTitle: offerState.shortLabel,
        discountPercentage: offer.discountPercentage,
        unitDiscount,
        totalDiscount: itemTotalDiscount,
        discountedUnitPrice,
        discountedLineTotal,
        discountedUnits: discountedUnitsCount,
        fullPriceUnits: fullPriceUnitsCount,
        note:
          fullPriceUnitsCount > 0
            ? `${discountedUnitsCount} unit${discountedUnitsCount > 1 ? "s" : ""} at offer price (${fullPriceUnitsCount} regular price)`
            : undefined,
      };

      totalArtDiscount += itemTotalDiscount;
      totalArtClaimedUnits += allocatedSpecimenUnits;

      if (offer.stackableWithPrivilegePass === false) {
        nonPassStackItemIds.add(item.id);
      }
      if (offer.stackableWithReferral === false) {
        nonRefStackItemIds.add(item.id);
      }
    }

    if (totalArtDiscount > 0) {
      appliedOffers.push({
        artifactId: artifact.id,
        artifactName: artifact.name,
        ...(offer.offerCycleId ? { offerCycleId: offer.offerCycleId } : {}),
        ...(offerState.shortLabel ? { title: offerState.shortLabel } : {}),
        discountPercentage: offer.discountPercentage,
        discountedSpecimenUnits: totalArtClaimedUnits,
        discountAmount: totalArtDiscount,
      });

      trackingClaims.push({
        artifactId: artifact.id,
        ...(offer.offerCycleId ? { offerCycleId: offer.offerCycleId } : {}),
        units: totalArtClaimedUnits,
      });
    }
  }

  let totalDiscount = 0;
  let privilegePassEligibleBase = 0;
  let referralEligibleBase = 0;

  for (const item of safeItems) {
    const adj = itemAdjustments[item.id];
    const lineNet = adj ? adj.discountedLineTotal : item.price * item.quantity;
    if (adj) totalDiscount += adj.totalDiscount;
    if (!nonPassStackItemIds.has(item.id)) {
      privilegePassEligibleBase += lineNet;
    }
    if (!nonRefStackItemIds.has(item.id)) {
      referralEligibleBase += lineNet;
    }
  }

  return {
    rawSubtotal,
    totalDiscount,
    discountedSubtotal: Math.max(0, rawSubtotal - totalDiscount),
    itemAdjustments,
    appliedOffers,
    trackingClaims,
    privilegePassEligibleBase,
    referralEligibleBase,
    excludedFromPrivilegePassCount: nonPassStackItemIds.size,
    excludedFromReferralCount: nonRefStackItemIds.size,
  };
}

export async function fetchArtifactOfferTrackingMap(): Promise<
  Record<string, ArtifactOfferTrackingRecord>
> {
  if (isFirestoreQuotaExceeded()) {
    return { ...memoryOfferTrackingMap };
  }

  const now = Date.now();
  if (
    lastOfferTrackingFetchAt > 0 &&
    now - lastOfferTrackingFetchAt < TRACKING_CACHE_TTL_MS
  ) {
    return { ...memoryOfferTrackingMap };
  }

  try {
    const { db, fs } = await getFirestoreRuntime();
    const snap = await fs.getDocs(fs.collection(db, ARTIFACT_OFFER_TRACKING_COLLECTION));
    const map: Record<string, ArtifactOfferTrackingRecord> = {};
    snap.forEach((docSnap: any) => {
      const data = docSnap.data() || {};
      const artifactId = String(data.artifactId || docSnap.id);
      map[artifactId] = {
        artifactId,
        offerCycleId: typeof data.offerCycleId === "string" ? data.offerCycleId : undefined,
        claimedCount:
          typeof data.claimedCount === "number" && data.claimedCount >= 0
            ? data.claimedCount
            : 0,
        updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : Date.now(),
        lastOrderId: typeof data.lastOrderId === "string" ? data.lastOrderId : undefined,
      };
    });
    memoryOfferTrackingMap = map;
    lastOfferTrackingFetchAt = Date.now();
    return { ...map };
  } catch (err) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
    return { ...memoryOfferTrackingMap };
  }
}

export function useArtifactOfferTrackingMap(): Record<string, ArtifactOfferTrackingRecord> {
  const [trackingMap, setTrackingMap] = useState<Record<string, ArtifactOfferTrackingRecord>>(
    () => ({ ...memoryOfferTrackingMap })
  );

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    if (isFirestoreQuotaExceeded()) {
      return;
    }

    const startListener = async () => {
      try {
        const { db, fs } = await getFirestoreRuntime();
        if (!active || isFirestoreQuotaExceeded()) return;
        const colRef = fs.collection(db, ARTIFACT_OFFER_TRACKING_COLLECTION);
        unsubscribe = fs.onSnapshot(
          colRef,
          (snap: any) => {
            const map: Record<string, ArtifactOfferTrackingRecord> = {};
            snap.forEach((docSnap: any) => {
              const data = docSnap.data() || {};
              const artifactId = String(data.artifactId || docSnap.id);
              map[artifactId] = {
                artifactId,
                offerCycleId:
                  typeof data.offerCycleId === "string" ? data.offerCycleId : undefined,
                claimedCount:
                  typeof data.claimedCount === "number" && data.claimedCount >= 0
                    ? data.claimedCount
                    : 0,
                updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : Date.now(),
                lastOrderId:
                  typeof data.lastOrderId === "string" ? data.lastOrderId : undefined,
              };
            });
            memoryOfferTrackingMap = map;
            lastOfferTrackingFetchAt = Date.now();
            if (active) {
              setTrackingMap(map);
            }
          },
          (err: any) => {
            if (isQuotaError(err)) {
              markFirestoreQuotaExceeded();
            }
          }
        );
      } catch (err) {
        if (isQuotaError(err)) {
          markFirestoreQuotaExceeded();
        }
      }
    };

    const handleLocalUpdate = () => {
      if (active) {
        setTrackingMap({ ...memoryOfferTrackingMap });
      }
    };
    window.addEventListener("sym_offer_tracking_updated", handleLocalUpdate);

    void startListener();

    return () => {
      active = false;
      window.removeEventListener("sym_offer_tracking_updated", handleLocalUpdate);
      if (unsubscribe) unsubscribe();
    };
  }, []);

  return trackingMap;
}

export async function claimArtifactOffersForOrder(
  claims: ArtifactOfferOrderClaim[],
  orderId?: string
): Promise<boolean> {
  if (!claims || claims.length === 0 || isFirestoreQuotaExceeded()) {
    return false;
  }

  try {
    const { db, fs } = await getFirestoreRuntime();
    await fs.runTransaction(db, async (tx: any) => {
      for (const claim of claims) {
        if (!claim.artifactId || !claim.units || claim.units <= 0) continue;
        const qty = Math.min(50, Math.round(claim.units));
        const ref = fs.doc(db, ARTIFACT_OFFER_TRACKING_COLLECTION, claim.artifactId);
        const snap = await tx.get(ref);
        const now = Date.now();

        if (!snap.exists()) {
          tx.set(ref, {
            artifactId: claim.artifactId,
            ...(claim.offerCycleId ? { offerCycleId: claim.offerCycleId } : {}),
            claimedCount: qty,
            updatedAt: now,
            ...(orderId ? { lastOrderId: orderId } : {}),
          });
        } else {
          const data = snap.data() || {};
          const existingCycle = typeof data.offerCycleId === "string" ? data.offerCycleId : undefined;
          const sameCycle =
            !claim.offerCycleId || !existingCycle || existingCycle === claim.offerCycleId;
          const currentCount = sameCycle && typeof data.claimedCount === "number"
            ? Math.max(0, data.claimedCount)
            : 0;
          const nextCount = currentCount + qty;

          tx.update(ref, {
            ...(claim.offerCycleId ? { offerCycleId: claim.offerCycleId } : {}),
            claimedCount: nextCount,
            updatedAt: now,
            ...(orderId ? { lastOrderId: orderId } : {}),
          });
        }
      }
    });

    lastOfferTrackingFetchAt = 0;
    return true;
  } catch (err) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
    try {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        ARTIFACT_OFFER_TRACKING_COLLECTION
      );
    } catch {}
    return false;
  }
}

export async function releaseArtifactOffersForOrder(
  claims: ArtifactOfferOrderClaim[]
): Promise<boolean> {
  if (!claims || claims.length === 0 || isFirestoreQuotaExceeded()) {
    return false;
  }

  try {
    const { db, fs } = await getFirestoreRuntime();
    await fs.runTransaction(db, async (tx: any) => {
      for (const claim of claims) {
        if (!claim.artifactId || !claim.units || claim.units <= 0) continue;
        const ref = fs.doc(db, ARTIFACT_OFFER_TRACKING_COLLECTION, claim.artifactId);
        const snap = await tx.get(ref);
        if (!snap.exists()) continue;

        const data = snap.data() || {};
        const existingCycle = typeof data.offerCycleId === "string" ? data.offerCycleId : undefined;
        // Never decrement a newer offer wave when cancelling an order from a previous wave
        if (claim.offerCycleId && existingCycle && existingCycle !== claim.offerCycleId) {
          continue;
        }
        const currentCount =
          typeof data.claimedCount === "number" ? Math.max(0, data.claimedCount) : 0;
        const nextCount = Math.max(0, currentCount - Math.round(claim.units));

        tx.update(ref, {
          claimedCount: nextCount,
          updatedAt: Date.now(),
        });
      }
    });

    lastOfferTrackingFetchAt = 0;
    return true;
  } catch (err) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
    return false;
  }
}

export async function resetArtifactOfferTrackingCount(
  artifactId: string,
  offerCycleId?: string,
  nextCount: number = 0
): Promise<void> {
  const safeCount = Math.max(0, Math.round(nextCount));
  const now = Date.now();
  const nextRecord: ArtifactOfferTrackingRecord = {
    artifactId,
    ...(offerCycleId ? { offerCycleId } : {}),
    claimedCount: safeCount,
    updatedAt: now,
  };

  memoryOfferTrackingMap = {
    ...memoryOfferTrackingMap,
    [artifactId]: nextRecord,
  };
  lastOfferTrackingFetchAt = now;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_offer_tracking_updated"));
  }

  if (isFirestoreQuotaExceeded()) return;

  try {
    const { db, fs } = await getFirestoreRuntime();
    const ref = fs.doc(db, ARTIFACT_OFFER_TRACKING_COLLECTION, artifactId);
    await fs.setDoc(ref, nextRecord, { merge: false });
  } catch (err) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `${ARTIFACT_OFFER_TRACKING_COLLECTION}/${artifactId}`
    );
  }
}
