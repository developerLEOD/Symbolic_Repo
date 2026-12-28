import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Clock, AlertTriangle, RotateCcw, Layers } from "lucide-react";
import { Artifact, ArtifactVariant } from "../types";
import { soundManager } from "../lib/soundEffects";
import { usePerformanceMode } from "../lib/performanceMode";
import {
  getArtifactVariantAvailabilityState,
  getArtifactVariantDifferentiators,
  SpecimenTrackingMap,
  useRealtimeNow,
} from "../lib/variantAvailability";

export interface StackEntry {
  kind: "main" | "variant";
  id: string; // "__main__" or variant.id
  code: string;
  label: string;
  thumbnail: string;
  swatchHex?: string;
  variant?: ArtifactVariant;
}

export type StackDensity = "exhibition" | "card" | "mobile";

export function getVariantStackStep(density: StackDensity): { stepX: number; stepY: number } {
  if (density === "card") return { stepX: 22, stepY: 17 };
  if (density === "mobile") return { stepX: 24, stepY: 19 };
  return { stepX: 32, stepY: 24 };
}

interface ArtifactVariantThumbnailStackProps {
  artifact: Pick<Artifact, "id" | "name" | "artifactId" | "graphic" | "inscription"> & {
    collectionName?: string;
  };
  variants: ArtifactVariant[];
  activeVariantId: string | null;
  onSelectVariant: (variantId: string | null) => void;
  trackingMap?: SpecimenTrackingMap;
  /** Optional specimen image currently displayed in front frame (e.g. from satellite hover/pin or angle cycle) */
  frontImageUrl: string;
  frontImageAlt: string;
  onFrontImageLoad?: React.ReactEventHandler<HTMLImageElement>;
  /** Overlays rendered inside the front frame canvas (watermarks, top badges, etc.) */
  frontOverlay?: React.ReactNode;
  widthPx?: number;
  heightPx?: number;
  density?: StackDensity;
  isFocused?: boolean;
  /** When true (Collection section), stacked variant cards stay hidden behind the main thumbnail until hovered or active */
  revealOnlyOnHover?: boolean;
  /** Controlled by collection scroll IntersectionObserver so main + variant thumbnails load together on scroll */
  eagerLoad?: boolean;
  onFrontClick?: (e: React.MouseEvent) => void;
  onFrontMouseEnter?: (e: React.MouseEvent) => void;
  onFrontMouseMove?: (e: React.MouseEvent) => void;
  onFrontMouseLeave?: (e: React.MouseEvent) => void;
  className?: string;
}

/**
 * Interactive stacked Artifact Thumbnail deck.
 * - Renders ONLY the Main card if variants.length === 0 (no variant chrome).
 * - When variants exist, stacks Variant Artifact Thumbnail cards clearly tucked out
 *   behind the Main Artifact Thumbnail with exposed imagery, corner tags, and a
 *   subtle physical card-slip indicator movement so variants are unmistakable.
 * - Hovering a peeking corner lifts/nudges it further out; clicking any peeking Variant
 *   animates that Variant Thumbnail smoothly over the Main Thumbnail to the foreground.
 * - Clicking the tucked "MAIN // 00" peeking corner restores the Main Thumbnail to front.
 */
export default function ArtifactVariantThumbnailStack({
  artifact,
  variants,
  activeVariantId,
  onSelectVariant,
  trackingMap = {},
  frontImageUrl,
  frontImageAlt,
  onFrontImageLoad,
  frontOverlay,
  widthPx,
  heightPx,
  density = "exhibition",
  isFocused = false,
  revealOnlyOnHover = false,
  eagerLoad = false,
  onFrontClick,
  onFrontMouseEnter,
  onFrontMouseMove,
  onFrontMouseLeave,
  className = "",
}: ArtifactVariantThumbnailStackProps) {
  const [hoveredPeekId, setHoveredPeekId] = useState<string | null>(null);
  const [hasFanSettled, setHasFanSettled] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const { isOptimizedMode } = usePerformanceMode();
  const disableMotion = Boolean(prefersReducedMotion || isOptimizedMode);

  const hasTimedVariant = useMemo(
    () =>
      (variants || []).some(
        (v) => v.availabilityRule === "release_window" || Boolean(v.releaseWindowEnd)
      ),
    [variants]
  );
  const nowMs = useRealtimeNow(hasTimedVariant);

  const stackEntries = useMemo<StackEntry[]>(() => {
    const mainEntry: StackEntry = {
      kind: "main",
      id: "__main__",
      code: "00",
      label: "MAIN EDITION",
      thumbnail: artifact.graphic || "/Logo_NoName.webp",
    };

    const variantEntries: StackEntry[] = (variants || []).map((v, i) => ({
      kind: "variant",
      id: v.id,
      code: v.code || `V${i + 1}`,
      label: v.name || `VARIANT ${i + 1}`,
      thumbnail: v.thumbnail || artifact.graphic || "/Logo_NoName.webp",
      swatchHex: v.colorHex || undefined,
      variant: v,
    }));

    const all = [mainEntry, ...variantEntries];
    const activeIndex = activeVariantId
      ? all.findIndex((entry) => entry.kind === "variant" && entry.id === activeVariantId)
      : 0;
    const frontIdx = activeIndex >= 0 ? activeIndex : 0;
    const front = all[frontIdx];
    const rest = all.filter((_, i) => i !== frontIdx);
    return [front, ...rest];
  }, [artifact.graphic, variants, activeVariantId]);

  const activeVariant = useMemo(
    () => (activeVariantId ? variants.find((v) => v.id === activeVariantId) || null : null),
    [variants, activeVariantId]
  );

  // Maximum background peeking layers so geometry stays architectural and crisp
  const maxStackDisplay = density === "card" ? 4 : 5;
  const visibleStack = stackEntries.slice(0, maxStackDisplay);
  const backCount = variants.length > 0 ? Math.max(0, visibleStack.length - 1) : 0;
  const showBackStack =
    backCount > 0 && (!revealOnlyOnHover || isFocused || Boolean(activeVariantId));

  useEffect(() => {
    if (!showBackStack) {
      setHoveredPeekId(null);
      setHasFanSettled(false);
      return;
    }
    if (!revealOnlyOnHover) {
      setHasFanSettled(true);
      return;
    }
    const timer = setTimeout(() => {
      setHasFanSettled(true);
    }, 190);
    return () => clearTimeout(timer);
  }, [showBackStack, revealOnlyOnHover]);

  const { stepX, stepY } = getVariantStackStep(density);
  // Keep outer frame dimensions steady when revealOnlyOnHover is true so hovering never shifts/shrinks the front thumbnail
  const padRight = !revealOnlyOnHover && showBackStack ? backCount * stepX : 0;
  const padBottom = !revealOnlyOnHover && showBackStack ? backCount * stepY : 0;

  const frontEntry = visibleStack[0];
  const frontFrameStyle: React.CSSProperties =
    widthPx && heightPx
      ? { width: `${widthPx}px`, height: `${heightPx}px` }
      : { width: "100%", height: "100%" };

  // Absolute back cards must match the front card's exact dimensions (excluding outer padding)
  const backCardStyle: React.CSSProperties =
    widthPx && heightPx
      ? { width: `${widthPx}px`, height: `${heightPx}px` }
      : {
          width: padRight ? `calc(100% - ${padRight}px)` : "100%",
          height: padBottom ? `calc(100% - ${padBottom}px)` : "100%",
        };

  return (
    <div
      className={`relative ${className}`}
      style={{
        width: widthPx ? `${widthPx + padRight}px` : "100%",
        height: heightPx ? `${heightPx + padBottom}px` : "100%",
        paddingRight: padRight ? `${padRight}px` : undefined,
        paddingBottom: padBottom ? `${padBottom}px` : undefined,
      }}
    >
      {/* Background Stacked Thumbnail Cards (Variant cards under Main, or Main tucked under active Variant) */}
      <AnimatePresence>
        {showBackStack &&
          [...visibleStack]
            .map((entry, rank) => ({ entry, rank }))
            .reverse()
            .map(({ entry, rank }) => {
              if (rank === 0) return null;

              const isHoveringThisCorner = hoveredPeekId === entry.id;
              const baseX = rank * stepX;
              const baseY = rank * stepY;
              const baseTiltDeg = Math.min(4.5, rank * 1.5);

              const fanOutX = density === "card" ? 8 : 14;
              const fanOutY = density === "card" ? 6 : 10;
              const shouldIdleFan =
                hasFanSettled &&
                !disableMotion &&
                !isHoveringThisCorner &&
                hoveredPeekId === null;

              const availState =
                entry.kind === "variant" && entry.variant
                  ? getArtifactVariantAvailabilityState(entry.variant, trackingMap, nowMs)
                  : null;

              return (
                <motion.button
                  key={`thumb-stack-${entry.id}`}
                  type="button"
                  aria-label={
                    entry.kind === "main"
                      ? `Return to Main ${artifact.name} thumbnail`
                      : `Select ${entry.label} variant thumbnail`
                  }
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                    setHoveredPeekId(entry.id);
                    soundManager.playHover(0.03);
                  }}
                  onMouseLeave={(e) => {
                    e.stopPropagation();
                    setHoveredPeekId((prev) => (prev === entry.id ? null : prev));
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    soundManager.playToggle(0.09);
                    onSelectVariant(entry.kind === "variant" ? entry.id : null);
                  }}
                  initial={
                    revealOnlyOnHover && !disableMotion
                      ? { x: 0, y: 0, rotate: 0, scale: 0.96, opacity: 0 }
                      : false
                  }
                  animate={
                    isHoveringThisCorner
                      ? {
                          x: baseX + fanOutX,
                          y: baseY + fanOutY,
                          rotate: baseTiltDeg + 1.8,
                          scale: 1,
                          opacity: 1,
                        }
                      : shouldIdleFan
                        ? {
                            x: [baseX, baseX + fanOutX, baseX + fanOutX, baseX, baseX],
                            y: [baseY, baseY + fanOutY, baseY + fanOutY, baseY, baseY],
                            rotate: [
                              baseTiltDeg,
                              baseTiltDeg + 1.8,
                              baseTiltDeg + 1.8,
                              baseTiltDeg,
                              baseTiltDeg,
                            ],
                            scale: 1,
                            opacity: Math.max(0.94, 1 - rank * 0.025),
                          }
                        : {
                            x: baseX,
                            y: baseY,
                            rotate: baseTiltDeg,
                            scale: 1,
                            opacity: Math.max(0.94, 1 - rank * 0.025),
                          }
                  }
                  exit={
                    revealOnlyOnHover && !disableMotion
                      ? {
                          x: 0,
                          y: 0,
                          rotate: 0,
                          scale: 0.96,
                          opacity: 0,
                          transition: { duration: 0.14, ease: [0.32, 0, 0.67, 0] },
                        }
                      : undefined
                  }
                  transition={
                    shouldIdleFan
                      ? {
                          duration: 1.55,
                          times: [0, 0.14, 0.34, 0.52, 1],
                          repeat: Infinity,
                          repeatDelay: 0.35,
                          delay: (rank - 1) * 0.08,
                          ease: [0.22, 1, 0.36, 1],
                        }
                      : {
                          type: "spring",
                          stiffness: 740,
                          damping: 29,
                          mass: 0.3,
                        }
                  }
                style={{
                  ...backCardStyle,
                  zIndex: 25 - rank,
                  transformOrigin: "bottom left",
                }}
                className={`group/peek absolute top-0 left-0 border-2 bg-brand-bg overflow-hidden cursor-pointer text-left transition-colors duration-100 ${
                  isHoveringThisCorner
                    ? "border-brand-accent shadow-[6px_6px_0px_#ff4500]"
                    : "border-brand-text shadow-[4px_4px_0px_var(--color-ink)]"
                }`}
              >
                {/* Variant (or tucked Main) actual thumbnail clearly visible along the tucked-out edges */}
                <img
                  src={entry.thumbnail}
                  alt={entry.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center opacity-95 group-hover/peek:opacity-100 transition-opacity select-none pointer-events-none"
                  loading={eagerLoad ? "eager" : "lazy"}
                  decoding="async"
                />

                {/* Accent edge hairline on the outer right border so layered variant cards pop cleanly */}
                <div
                  className={`absolute inset-y-0 right-0 w-[3px] pointer-events-none transition-colors ${
                    entry.kind === "variant"
                      ? isHoveringThisCorner
                        ? "bg-brand-accent"
                        : "bg-brand-accent/85"
                      : "bg-brand-text/45"
                  }`}
                />

                {/* Compact Top-Right Corner Tab (keeps the middle right strip open to show variant thumbnail artwork) */}
                <div
                  className={`absolute top-1.5 right-1 flex flex-col items-center gap-0.5 px-1 py-1 border pointer-events-none font-mono transition-colors ${
                    isHoveringThisCorner
                      ? "bg-brand-accent text-white border-brand-text shadow-[1px_1px_0px_var(--color-ink)]"
                      : "bg-brand-surface/95 text-brand-text border-brand-text shadow-[1px_1px_0px_var(--color-ink)]"
                  }`}
                >
                  <span className="text-[7px] font-black uppercase tabular-nums leading-none">
                    {entry.code}
                  </span>
                  {entry.swatchHex ? (
                    <span
                      className="w-2 h-2 border border-current shrink-0"
                      style={{ backgroundColor: entry.swatchHex }}
                    />
                  ) : entry.kind === "main" ? (
                    <RotateCcw size={8} />
                  ) : (
                    <Layers size={8} className={isHoveringThisCorner ? "text-white" : "text-brand-accent"} />
                  )}
                  <ArrowUpRight size={8} />
                </div>

                {/* Bottom Exposed Strip: Variant Title + Real-Time Availability Badge */}
                <div
                  className={`absolute inset-x-0 bottom-0 border-t border-brand-text/60 px-2 flex items-center justify-between gap-1.5 font-mono pointer-events-none transition-colors ${
                    density === "card" ? "h-[18px]" : "h-[22px] sm:h-[24px]"
                  } ${
                    isHoveringThisCorner ? "bg-brand-text text-brand-bg" : "bg-brand-surface/95 text-brand-text"
                  }`}
                >
                  <span className="text-[7px] sm:text-[7.5px] font-black uppercase truncate flex items-center gap-1">
                    {entry.kind === "variant" && (
                      <span className="text-brand-accent shrink-0">VAR</span>
                    )}
                    <span className="truncate">
                      {entry.kind === "main" ? "MAIN // 00" : entry.label}
                    </span>
                  </span>
                  {availState && (
                    <span
                      className={`text-[6.5px] sm:text-[7px] font-black uppercase tabular-nums shrink-0 ${
                        availState.isSoldOut || availState.isExpired
                          ? "text-[#ff4500]"
                          : isHoveringThisCorner
                            ? "text-brand-accent"
                            : availState.isUrgent
                              ? "text-brand-accent"
                              : "text-brand-text/80"
                      }`}
                    >
                      {availState.badgeText}
                    </span>
                  )}
                </div>
              </motion.button>
            );
          })}
      </AnimatePresence>

      {/* Foreground Active Artifact Thumbnail (Main Edition or Selected Variant brought over Main) */}
      <motion.div
        key={`front-card-${frontEntry?.id || "main"}`}
        initial={
          variants.length > 0 && !disableMotion
            ? { y: 16, x: 22, rotate: 2.2, scale: 0.985, opacity: 0.95 }
            : false
        }
        animate={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }}
        transition={{
          type: "spring",
          stiffness: 720,
          damping: 32,
          mass: 0.34,
        }}
        style={{
          ...frontFrameStyle,
          zIndex: 35,
        }}
        onClick={onFrontClick}
        onMouseEnter={onFrontMouseEnter}
        onMouseMove={onFrontMouseMove}
        onMouseLeave={onFrontMouseLeave}
        data-preview-canvas="true"
        data-specimen-preview="true"
        data-active-variant-id={activeVariant?.id || undefined}
        className={`relative shrink-0 overflow-hidden flex items-center justify-center bg-brand-bg border-2 transition-[width,height,box-shadow,border-color] duration-300 ease-out ${
          activeVariant
            ? "border-brand-accent shadow-[8px_8px_0px_#ff4500]"
            : isFocused
              ? "border-brand-text shadow-[10px_10px_0px_var(--color-ink),0_0_0_1.5px_#ff4500]"
              : "border-brand-text shadow-[5px_5px_0px_var(--color-ink)]"
        }`}
      >
        <motion.img
          key={frontImageUrl}
          src={frontImageUrl}
          alt={frontImageAlt}
          referrerPolicy="no-referrer"
          onLoad={onFrontImageLoad}
          initial={{ opacity: 0.88, scale: 1.02 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{
            type: "spring",
            stiffness: 650,
            damping: 28,
            mass: 0.4,
          }}
          className="w-full h-full object-cover object-center block select-none pointer-events-none"
          loading={eagerLoad ? "eager" : "lazy"}
          decoding="async"
        />

        {frontOverlay}
      </motion.div>
    </div>
  );
}

interface VariantAvailabilityBannerProps {
  artifact: Pick<Artifact, "inscription">;
  variant: ArtifactVariant;
  trackingMap?: SpecimenTrackingMap;
  grantedSpecimenCount: number;
  onReturnToMain?: () => void;
  compact?: boolean;
}

/**
 * Restrained editorial scarcity & countdown strip displayed when a limited Variant is brought forward.
 */
export function VariantAvailabilityBanner({
  artifact,
  variant,
  trackingMap = {},
  grantedSpecimenCount,
  onReturnToMain,
  compact = false,
}: VariantAvailabilityBannerProps) {
  const nowMs = useRealtimeNow(
    variant.availabilityRule === "release_window" || Boolean(variant.releaseWindowEnd)
  );
  const avail = getArtifactVariantAvailabilityState(variant, trackingMap, nowMs);
  const diffs = getArtifactVariantDifferentiators(variant, artifact);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`border-2 border-brand-text bg-brand-surface shadow-[4px_4px_0px_var(--color-ink)] font-mono ${
        compact ? "p-2.5 space-y-1.5" : "p-3 space-y-2"
      }`}
    >
      {/* Top Variant Identity + Return to Main */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {variant.colorHex && (
            <span
              className="w-2.5 h-2.5 border border-brand-text shrink-0"
              style={{ backgroundColor: variant.colorHex }}
            />
          )}
          <span className="text-[10px] sm:text-[11px] font-black uppercase text-brand-text truncate">
            {variant.name}
          </span>
          {variant.code && (
            <span className="text-[8px] font-black uppercase text-brand-accent shrink-0 tabular-nums">
              [{variant.code}]
            </span>
          )}
        </div>

        {onReturnToMain && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              soundManager.playToggle(0.06);
              onReturnToMain();
            }}
            className="text-[7.5px] font-black uppercase px-1.5 py-0.5 bg-brand-bg hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text transition-colors cursor-pointer shrink-0 flex items-center gap-1"
          >
            <RotateCcw size={8} />
            <span>MAIN</span>
          </button>
        )}
      </div>

      {/* Zero-pill Typographic Differentiators */}
      {diffs.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[7.5px] sm:text-[8px] font-bold uppercase text-brand-text/75">
          {diffs.map((d, i) => (
            <React.Fragment key={d.key}>
              {i > 0 && <span className="text-brand-text/30">·</span>}
              <span className="inline-flex items-center gap-1 min-w-0">
                <span className="text-brand-text/50">{d.label}:</span>
                <span
                  className={`text-brand-text truncate ${d.isRtl ? "font-serif text-[10px]" : ""}`}
                  dir={d.isRtl ? "rtl" : undefined}
                >
                  {d.value}
                </span>
              </span>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Prominent Real-Time Scarcity / Countdown Readout */}
      <div
        className={`border border-brand-text/20 px-2.5 py-1.5 space-y-1 ${
          avail.isSoldOut || avail.isExpired
            ? "bg-brand-surface"
            : avail.isUrgent
              ? "bg-brand-accent/10"
              : "bg-brand-bg/90"
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-[8px] sm:text-[8.5px] font-black uppercase tracking-wider">
          <span className="inline-flex items-center gap-1 text-brand-text/75 shrink-0">
            {avail.hasReleaseWindow ? (
              <Clock
                size={10}
                className={
                  avail.isExpired
                    ? "text-[#ff4500]"
                    : avail.isUrgent
                      ? "text-brand-accent"
                      : "text-brand-text"
                }
              />
            ) : (
              <AlertTriangle
                size={10}
                className={
                  avail.isSoldOut
                    ? "text-[#ff4500]"
                    : avail.isUrgent
                      ? "text-brand-accent"
                      : "text-brand-text/70"
                }
              />
            )}
            <span>{avail.hasReleaseWindow ? "RELEASE WINDOW" : "LIMITED RUN"}</span>
          </span>

          <span
            className={`tabular-nums truncate ${
              avail.isSoldOut || avail.isExpired
                ? "text-[#ff4500]"
                : avail.isUrgent
                  ? "text-brand-accent"
                  : "text-brand-text"
            }`}
          >
            {avail.headlineText}
          </span>
        </div>

        <div className="w-full h-[3px] bg-brand-text/15 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              avail.isSoldOut || avail.isExpired
                ? "bg-[#ff4500]"
                : avail.isUrgent
                  ? "bg-brand-accent"
                  : "bg-brand-text"
            }`}
            style={{
              width: `${Math.round(
                Math.max(avail.isSoldOut || avail.isExpired ? 0 : 6, avail.progressRatio * 100)
              )}%`,
            }}
          />
        </div>

        <div className="flex items-center justify-between text-[7px] font-bold uppercase text-brand-text/60 tabular-nums">
          <span className="truncate">{avail.sublineText}</span>
          <span className="shrink-0">
            {grantedSpecimenCount > 0 ? "VARIANT EDITION" : "ARTWORK PREVIEW ONLY"}
          </span>
        </div>
      </div>
    </div>
  );
}
