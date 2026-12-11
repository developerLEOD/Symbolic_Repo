import { useEffect, useState } from "react";
import { Artifact, ArtifactVariant, Specimen, SpecimenTrackingRecord, VariantAvailabilityRule } from "../types";

export type SpecimenTrackingMap = Record<string, SpecimenTrackingRecord>;

export interface VariantAvailabilityState {
  rule: VariantAvailabilityRule;
  claimedCount: number;
  baseInventory: number;
  totalLimit: number;
  remainingQuantity: number;
  isLimitedRun: boolean;
  hasReleaseWindow: boolean;
  releaseStartMs: number | null;
  releaseEndMs: number | null;
  isUpcoming: boolean;
  isExpired: boolean;
  isSoldOut: boolean;
  isPurchasable: boolean;
  isUrgent: boolean;
  progressRatio: number; // 0 to 1 remaining fraction
  countdown: {
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    compact: string;
    verbose: string;
  } | null;
  badgeText: string;
  headlineText: string;
  sublineText: string;
}

export interface VariantDifferentiator {
  key: string;
  label: string;
  value: string;
  isRtl?: boolean;
  swatchHex?: string;
}

function cleanStr(val?: string | number | null): string {
  if (val === undefined || val === null) return "";
  return String(val).trim();
}

export function normalizeTrackingDocId(specimenId: string): string {
  const cleaned = String(specimenId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_");
  return (cleaned || "specimen").slice(0, 128);
}

export function resolveVariantRule(specimen: Partial<Specimen>): VariantAvailabilityRule {
  if (specimen.availabilityRule === "release_window") {
    return "release_window";
  }
  if (specimen.availabilityRule === "limited_quantity") {
    return "limited_quantity";
  }
  if (cleanStr(specimen.releaseWindowEnd)) {
    const parsed = Date.parse(cleanStr(specimen.releaseWindowEnd));
    if (Number.isFinite(parsed)) {
      return "release_window";
    }
  }
  return "limited_quantity";
}

function formatCountdown(msRemaining: number) {
  const safeMs = Math.max(0, msRemaining);
  const totalSeconds = Math.floor(safeMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  const compact =
    days > 0
      ? `${days}D : ${pad(hours)}H : ${pad(minutes)}M : ${pad(seconds)}S`
      : `${pad(hours)}H : ${pad(minutes)}M : ${pad(seconds)}S`;

  const verbose =
    days > 0
      ? `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`
      : `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;

  return { days, hours, minutes, seconds, compact, verbose };
}

export function formatDeadlineDate(timestampMs: number | null): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return "";
  try {
    return new Date(timestampMs).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function getVariantAvailabilityState(
  specimen: Specimen,
  trackingMap: SpecimenTrackingMap = {},
  nowMs: number = Date.now()
): VariantAvailabilityState {
  const rule = resolveVariantRule(specimen);
  const docId = normalizeTrackingDocId(specimen.id);
  const tracking = trackingMap[specimen.id] || trackingMap[docId];
  const claimedCount = Math.max(0, Number(tracking?.claimedCount || 0));

  const rawInventory =
    typeof specimen.inventory === "number" && Number.isFinite(specimen.inventory)
      ? Math.max(0, specimen.inventory)
      : 0;
  const rawCap =
    typeof specimen.limitedQuantity === "number" &&
    Number.isFinite(specimen.limitedQuantity) &&
    specimen.limitedQuantity > 0
      ? Math.max(specimen.limitedQuantity, rawInventory)
      : rawInventory;

  const remainingQuantity = Math.max(0, rawInventory - claimedCount);
  const totalLimit = Math.max(rawCap, remainingQuantity + claimedCount, 0);

  const parsedStart = cleanStr(specimen.releaseWindowStart)
    ? Date.parse(cleanStr(specimen.releaseWindowStart))
    : NaN;
  const parsedEnd = cleanStr(specimen.releaseWindowEnd)
    ? Date.parse(cleanStr(specimen.releaseWindowEnd))
    : NaN;

  const releaseStartMs = Number.isFinite(parsedStart) ? parsedStart : null;
  const releaseEndMs = Number.isFinite(parsedEnd) ? parsedEnd : null;
  const hasReleaseWindow = rule === "release_window" && releaseEndMs !== null;

  const isUpcoming = Boolean(releaseStartMs !== null && nowMs < releaseStartMs);
  const isExpired = Boolean(hasReleaseWindow && releaseEndMs !== null && nowMs >= releaseEndMs);

  const baseDisabled =
    specimen.availability === false ||
    specimen.status === "sold_out" ||
    specimen.status === "discontinued";

  const isSoldOut = baseDisabled || (rule === "limited_quantity" && remainingQuantity <= 0);
  const isPurchasable = !isSoldOut && !isUpcoming && !isExpired;

  let countdown: VariantAvailabilityState["countdown"] = null;
  if (hasReleaseWindow) {
    if (isUpcoming && releaseStartMs !== null) {
      countdown = formatCountdown(releaseStartMs - nowMs);
    } else if (!isExpired && releaseEndMs !== null) {
      countdown = formatCountdown(releaseEndMs - nowMs);
    } else {
      countdown = formatCountdown(0);
    }
  }

  const msToEnd = releaseEndMs !== null ? Math.max(0, releaseEndMs - nowMs) : 0;
  const lowStockThreshold = totalLimit > 0 ? Math.max(3, Math.ceil(totalLimit * 0.25)) : 3;

  const isUrgent =
    isPurchasable &&
    ((hasReleaseWindow && msToEnd > 0 && msToEnd <= 48 * 3600 * 1000) ||
      (rule === "limited_quantity" && remainingQuantity > 0 && remainingQuantity <= lowStockThreshold));

  const progressRatio =
    hasReleaseWindow && releaseEndMs !== null
      ? (() => {
          if (isExpired) return 0;
          const spanStart = releaseStartMs ?? (releaseEndMs - 14 * 24 * 3600 * 1000);
          const span = Math.max(1, releaseEndMs - spanStart);
          return Math.max(0, Math.min(1, (releaseEndMs - nowMs) / span));
        })()
      : totalLimit > 0
        ? Math.max(0, Math.min(1, remainingQuantity / totalLimit))
        : 0;

  let badgeText = "";
  let headlineText = "";
  let sublineText = "";

  if (hasReleaseWindow) {
    if (isSoldOut) {
      badgeText = "ALLOTTED";
      headlineText = "ALL SPECIMENS ALLOTTED";
      sublineText = "Release allocation claimed";
    } else if (isUpcoming && countdown) {
      badgeText = `OPENS ${countdown.compact}`;
      headlineText = `OPENS IN ${countdown.compact}`;
      sublineText = releaseStartMs ? `Window opens ${formatDeadlineDate(releaseStartMs)}` : "Upcoming release";
    } else if (isExpired) {
      badgeText = "WINDOW CLOSED";
      headlineText = "RELEASE WINDOW CLOSED";
      sublineText = releaseEndMs ? `Closed ${formatDeadlineDate(releaseEndMs)}` : "Release concluded";
    } else if (countdown) {
      badgeText = `${countdown.compact} LEFT`;
      headlineText = `CLOSES IN ${countdown.compact}`;
      sublineText = releaseEndMs
        ? `Ends ${formatDeadlineDate(releaseEndMs)}${remainingQuantity > 0 ? ` · ${remainingQuantity} left` : ""}`
        : `${remainingQuantity} remaining`;
    }
  } else {
    if (isSoldOut) {
      badgeText = "ALLOTTED";
      headlineText = "EDITION ALLOTTED // SOLD OUT";
      sublineText = totalLimit > 0 ? `0 of ${totalLimit} specimens remaining` : "Sold out";
    } else if (totalLimit > remainingQuantity || (typeof specimen.limitedQuantity === "number" && specimen.limitedQuantity > 0)) {
      badgeText = `${remainingQuantity}/${totalLimit} LEFT`;
      headlineText = `${String(remainingQuantity).padStart(2, "0")} OF ${String(totalLimit).padStart(2, "0")} REMAINING`;
      sublineText = claimedCount > 0 ? `${claimedCount} claimed by custodians` : `Strict edition of ${totalLimit}`;
    } else {
      badgeText = `${remainingQuantity} LEFT`;
      headlineText = `${String(remainingQuantity).padStart(2, "0")} SPECIMENS REMAINING`;
      sublineText = isUrgent ? "Low archival reserve remaining" : "Individually tracked stock";
    }
  }

  return {
    rule,
    claimedCount,
    baseInventory: rawInventory,
    totalLimit,
    remainingQuantity,
    isLimitedRun: rule === "limited_quantity",
    hasReleaseWindow,
    releaseStartMs,
    releaseEndMs,
    isUpcoming,
    isExpired,
    isSoldOut,
    isPurchasable,
    isUrgent,
    progressRatio,
    countdown,
    badgeText,
    headlineText,
    sublineText,
  };
}

export function getVariantDifferentiators(
  specimen: Specimen,
  parentArtifact?: Partial<Artifact> | null
): VariantDifferentiator[] {
  const items: VariantDifferentiator[] = [];

  if (cleanStr(specimen.focalLanguage)) {
    items.push({
      key: "focalLanguage",
      label: "Language",
      value: cleanStr(specimen.focalLanguage),
    });
  }
  if (cleanStr(specimen.typography)) {
    items.push({
      key: "typography",
      label: "Typography",
      value: cleanStr(specimen.typography),
    });
  }
  if (cleanStr(specimen.color)) {
    items.push({
      key: "color",
      label: "Colorway",
      value: cleanStr(specimen.color),
      swatchHex: cleanStr(specimen.colorHex) || undefined,
    });
  }
  const inscription = cleanStr(specimen.variantInscription);
  if (inscription && inscription !== cleanStr(parentArtifact?.inscription)) {
    items.push({
      key: "variantInscription",
      label: "Inscription",
      value: inscription,
      isRtl: /[\u0600-\u06FF]/.test(inscription),
    });
  }
  if (cleanStr(specimen.variantName)) {
    items.push({
      key: "variantName",
      label: "Edition Cut",
      value: cleanStr(specimen.variantName),
    });
  } else if (cleanStr(specimen.type)) {
    items.push({
      key: "type",
      label: "Cut",
      value: cleanStr(specimen.type),
    });
  }

  return items;
}

export function getSpecimenDisplayTitle(specimen: Specimen): string {
  const variantName = cleanStr(specimen.variantName);
  if (variantName) {
    return `${specimen.medium} — ${variantName}`;
  }
  return specimen.medium;
}

export function getVariantTrackingKey(variantId: string): string {
  return normalizeTrackingDocId(`var_${variantId}`);
}

export function resolveArtifactVariantRule(variant: Partial<ArtifactVariant>): VariantAvailabilityRule {
  if (variant.availabilityRule === "release_window") return "release_window";
  if (variant.availabilityRule === "limited_quantity") return "limited_quantity";
  if (cleanStr(variant.releaseWindowEnd)) {
    const parsed = Date.parse(cleanStr(variant.releaseWindowEnd));
    if (Number.isFinite(parsed)) return "release_window";
  }
  return "limited_quantity";
}

export function getArtifactVariantAvailabilityState(
  variant: ArtifactVariant,
  trackingMap: SpecimenTrackingMap = {},
  nowMs: number = Date.now()
): VariantAvailabilityState {
  const rule = resolveArtifactVariantRule(variant);
  const trackingKey = getVariantTrackingKey(variant.id);
  const tracking = trackingMap[trackingKey] || trackingMap[variant.id];
  const claimedCount = Math.max(0, Number(tracking?.claimedCount || 0));

  const hasExplicitCap =
    typeof variant.limitedQuantity === "number" &&
    Number.isFinite(variant.limitedQuantity) &&
    variant.limitedQuantity >= 0;

  const totalLimit = hasExplicitCap ? Math.max(0, Math.floor(variant.limitedQuantity!)) : 0;
  const remainingQuantity = hasExplicitCap ? Math.max(0, totalLimit - claimedCount) : 0;

  const parsedStart = cleanStr(variant.releaseWindowStart)
    ? Date.parse(cleanStr(variant.releaseWindowStart))
    : NaN;
  const parsedEnd = cleanStr(variant.releaseWindowEnd)
    ? Date.parse(cleanStr(variant.releaseWindowEnd))
    : NaN;

  const releaseStartMs = Number.isFinite(parsedStart) ? parsedStart : null;
  const releaseEndMs = Number.isFinite(parsedEnd) ? parsedEnd : null;
  const hasReleaseWindow = rule === "release_window" && releaseEndMs !== null;

  const isUpcoming = Boolean(releaseStartMs !== null && nowMs < releaseStartMs);
  const isExpired = Boolean(hasReleaseWindow && releaseEndMs !== null && nowMs >= releaseEndMs);

  const statusDisabled = variant.status === "sold_out" || variant.status === "discontinued";
  const isSoldOut =
    statusDisabled ||
    (rule === "limited_quantity" && (!hasExplicitCap || remainingQuantity <= 0)) ||
    (hasReleaseWindow && hasExplicitCap && totalLimit > 0 && remainingQuantity <= 0);

  const isPurchasable = !isSoldOut && !isUpcoming && !isExpired;

  let countdown: VariantAvailabilityState["countdown"] = null;
  if (hasReleaseWindow) {
    if (isUpcoming && releaseStartMs !== null) {
      countdown = formatCountdown(releaseStartMs - nowMs);
    } else if (!isExpired && releaseEndMs !== null) {
      countdown = formatCountdown(releaseEndMs - nowMs);
    } else {
      countdown = formatCountdown(0);
    }
  }

  const msToEnd = releaseEndMs !== null ? Math.max(0, releaseEndMs - nowMs) : 0;
  const lowStockThreshold = totalLimit > 0 ? Math.max(3, Math.ceil(totalLimit * 0.25)) : 3;

  const isUrgent =
    isPurchasable &&
    ((hasReleaseWindow && msToEnd > 0 && msToEnd <= 48 * 3600 * 1000) ||
      (hasExplicitCap && totalLimit > 0 && remainingQuantity > 0 && remainingQuantity <= lowStockThreshold));

  const progressRatio =
    hasReleaseWindow && releaseEndMs !== null
      ? (() => {
          if (isExpired) return 0;
          const spanStart = releaseStartMs ?? releaseEndMs - 14 * 24 * 3600 * 1000;
          const span = Math.max(1, releaseEndMs - spanStart);
          return Math.max(0, Math.min(1, (releaseEndMs - nowMs) / span));
        })()
      : totalLimit > 0
        ? Math.max(0, Math.min(1, remainingQuantity / totalLimit))
        : 0;

  let badgeText = "";
  let headlineText = "";
  let sublineText = "";

  if (hasReleaseWindow) {
    if (isSoldOut) {
      badgeText = "ALLOTTED";
      headlineText = "VARIANT EDITION ALLOTTED";
      sublineText = "All pieces claimed";
    } else if (isUpcoming && countdown) {
      badgeText = `OPENS ${countdown.compact}`;
      headlineText = `OPENS IN ${countdown.compact}`;
      sublineText = releaseStartMs ? `Opens ${formatDeadlineDate(releaseStartMs)}` : "Upcoming edition";
    } else if (isExpired) {
      badgeText = "WINDOW CLOSED";
      headlineText = "RELEASE WINDOW CLOSED";
      sublineText = releaseEndMs ? `Closed ${formatDeadlineDate(releaseEndMs)}` : "Release concluded";
    } else if (countdown) {
      badgeText = `${countdown.compact}`;
      headlineText = `CLOSES IN ${countdown.compact}`;
      sublineText = releaseEndMs
        ? `Until ${formatDeadlineDate(releaseEndMs)}${totalLimit > 0 ? ` · ${remainingQuantity}/${totalLimit} left` : ""}`
        : totalLimit > 0
          ? `${remainingQuantity} left`
          : "Timed release open";
    }
  } else {
    if (isSoldOut) {
      badgeText = "ALLOTTED";
      headlineText = "EDITION ALLOTTED // 0 LEFT";
      sublineText = totalLimit > 0 ? `0 of ${totalLimit} pieces remaining` : "Sold out";
    } else {
      badgeText = `${remainingQuantity}/${totalLimit} LEFT`;
      headlineText = `${String(remainingQuantity).padStart(2, "0")} OF ${String(totalLimit).padStart(2, "0")} REMAINING`;
      sublineText = claimedCount > 0 ? `${claimedCount} claimed · strict edition` : `Limited run of ${totalLimit} pieces`;
    }
  }

  return {
    rule,
    claimedCount,
    baseInventory: totalLimit,
    totalLimit,
    remainingQuantity,
    isLimitedRun: rule === "limited_quantity",
    hasReleaseWindow,
    releaseStartMs,
    releaseEndMs,
    isUpcoming,
    isExpired,
    isSoldOut,
    isPurchasable,
    isUrgent,
    progressRatio,
    countdown,
    badgeText,
    headlineText,
    sublineText,
  };
}

export function getArtifactVariantDifferentiators(
  variant: ArtifactVariant,
  parentArtifact?: Partial<Artifact> | null
): VariantDifferentiator[] {
  const items: VariantDifferentiator[] = [];
  if (cleanStr(variant.focalLanguage)) {
    items.push({ key: "focalLanguage", label: "Language", value: cleanStr(variant.focalLanguage) });
  }
  if (cleanStr(variant.typography)) {
    items.push({ key: "typography", label: "Type", value: cleanStr(variant.typography) });
  }
  if (cleanStr(variant.colorway)) {
    items.push({
      key: "colorway",
      label: "Colorway",
      value: cleanStr(variant.colorway),
      swatchHex: cleanStr(variant.colorHex) || undefined,
    });
  }
  const inscription = cleanStr(variant.inscription);
  if (inscription && inscription !== cleanStr(parentArtifact?.inscription)) {
    items.push({
      key: "inscription",
      label: "Inscription",
      value: inscription,
      isRtl: /[\u0600-\u06FF]/.test(inscription),
    });
  }
  return items;
}

/**
 * Returns specimens allowed for preview when a Variant is active.
 * STRICT RULE: If a variant is selected, ONLY specimens explicitly granted non-empty variant images
 * are returned; specimens without granted variant images are hidden from variant preview.
 */
export function getGrantedSpecimensForVariant(
  variant: ArtifactVariant | null | undefined,
  specimens: Specimen[]
): Array<{ specimen: Specimen; images: string[] }> {
  if (!variant) {
    return (specimens || []).map((specimen) => ({
      specimen,
      images:
        specimen.images && specimen.images.length > 0
          ? specimen.images
          : specimen.thumbnailImage
            ? [specimen.thumbnailImage]
            : [],
    }));
  }

  const map = variant.specimenImages || {};
  const result: Array<{ specimen: Specimen; images: string[] }> = [];
  for (const specimen of specimens || []) {
    const granted = map[specimen.id];
    if (Array.isArray(granted) && granted.length > 0) {
      const validUrls = granted.filter((u) => typeof u === "string" && u.trim().length > 0);
      if (validUrls.length > 0) {
        result.push({ specimen, images: validUrls });
      }
    }
  }
  return result;
}

// ─── Shared 1-second module ticker so multiple mounted cards stay synchronized with zero timer bloat ───
const listeners = new Set<() => void>();
let tickerInterval: ReturnType<typeof setInterval> | null = null;
let sharedNow = Date.now();

function startSharedTicker() {
  if (tickerInterval !== null || typeof window === "undefined") return;
  tickerInterval = setInterval(() => {
    sharedNow = Date.now();
    listeners.forEach((cb) => cb());
  }, 1000);
}

function stopSharedTickerIfIdle() {
  if (listeners.size === 0 && tickerInterval !== null) {
    clearInterval(tickerInterval);
    tickerInterval = null;
  }
}

export function useRealtimeNow(enabled: boolean = true): number {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    const onTick = () => setNow(sharedNow);
    listeners.add(onTick);
    startSharedTicker();
    setNow(Date.now());
    return () => {
      listeners.delete(onTick);
      stopSharedTickerIfIdle();
    };
  }, [enabled]);

  return now;
}
