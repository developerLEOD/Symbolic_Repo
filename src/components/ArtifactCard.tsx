import React, { useState, useMemo, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Artifact, Specimen } from "../types";
import { ArrowUpRight, Layers, Box, Camera, ShoppingBag, Clock, Bookmark } from "lucide-react";
import { calculateArtifactSetPrice, isArtifactComingSoon, formatArtifactSequenceLabel } from "../lib/artifactService";
import { buildSpecimenAngleSequence, SpecimenAngleSequenceItem } from "../lib/specimenAngles";
import { soundManager } from "../lib/soundEffects";
import { motion } from "motion/react";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import ArtifactVariantThumbnailStack, { VariantAvailabilityBanner } from "./ArtifactVariantThumbnailStack";
import { useSpecimenTrackingMap } from "../lib/specimenTrackingService";
import { getArtifactVariantAvailabilityState, getGrantedSpecimensForVariant, useRealtimeNow } from "../lib/variantAvailability";
import { useArtifactOfferTrackingMap, getArtifactOfferState } from "../lib/artifactOfferService";
import { useAuth } from "../lib/AuthContext";
import { getGridCardFrameStyle, getMiniStackFrameSize, useImageDimensions } from "../lib/artifactFrameSizing";
import { usePerformanceMode } from "../lib/performanceMode";
import { useWishlist, buildWishlistKey } from "../lib/wishlistService";

interface ArtifactCardProps {
  key?: React.Key;
  artifact: Artifact;
  specimens: Specimen[];
  onClick: (specimenId?: string, variantId?: string) => void;
  onAcquireClick?: (specimenId?: string, variantId?: string) => void;
  index?: number;
}

export default function ArtifactCard({
  artifact,
  specimens,
  onClick,
  onAcquireClick,
  index = 0,
}: ArtifactCardProps) {
  const navigate = useNavigate();
  const [isHovered, setIsHovered] = useState(false);
  const [hoverCycleIndex, setHoverCycleIndex] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [selectedSpecimenId, setSelectedSpecimenId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hoverLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      if (hoverLeaveTimerRef.current) clearTimeout(hoverLeaveTimerRef.current);
    };
  }, []);

  const { isOwner } = useAuth();
  const { isOptimizedMode } = usePerformanceMode();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const trackingMap = useSpecimenTrackingMap();
  const offerTrackingMap = useArtifactOfferTrackingMap();
  const offerNowMs = useRealtimeNow(
    Boolean(artifact.offer?.enabled && (artifact.offer.constraintMode === "duration" || artifact.offer.constraintMode === "both"))
  );
  const offerState = useMemo(
    () => getArtifactOfferState(artifact, offerTrackingMap, offerNowMs),
    [artifact, offerTrackingMap, offerNowMs]
  );
  const artifactNum = String(index + 1).padStart(2, "0");
  const isComingSoon = isArtifactComingSoon(artifact);
  const isDraft = artifact.status === "draft";
  const maskAsComingSoon = isComingSoon;
  const artifactSequenceLabel = formatArtifactSequenceLabel(artifact, index);

  const variants = useMemo(
    () => (Array.isArray(artifact.variants) ? artifact.variants : []),
    [artifact.variants]
  );
  const activeVariant = useMemo(
    () => (selectedVariantId ? variants.find((v) => v.id === selectedVariantId) || null : null),
    [variants, selectedVariantId]
  );

  const childSpecimens = useMemo(() => {
    return specimens.filter(
      (s) =>
        s.parentArtifactId === artifact.id ||
        s.parentArtifactId === artifact.artifactId ||
        artifact.specimenIds?.includes(s.id)
    );
  }, [specimens, artifact.id, artifact.artifactId, artifact.specimenIds]);

  const grantedEntries = useMemo(
    () => (maskAsComingSoon ? [] : getGrantedSpecimensForVariant(activeVariant, childSpecimens)),
    [maskAsComingSoon, activeVariant, childSpecimens]
  );

  const effectiveSpecimens = useMemo<Specimen[]>(
    () =>
      grantedEntries.map(({ specimen, images }) => ({
        ...specimen,
        images,
        thumbnailImage: images[0] || specimen.thumbnailImage,
      })),
    [grantedEntries]
  );

  const baseGraphic = activeVariant?.thumbnail || artifact.graphic || "/Logo_NoName.webp";

  const handleSelectVariant = (variantId: string | null) => {
    setSelectedVariantId(variantId);
    if (selectedSpecimenId) {
      const nextVar = variantId ? variants.find((v) => v.id === variantId) || null : null;
      const nextGranted = getGrantedSpecimensForVariant(nextVar, childSpecimens);
      if (!nextGranted.some((entry) => entry.specimen.id === selectedSpecimenId)) {
        setSelectedSpecimenId(null);
      }
    }
  };

  // Multi-angle sequential list across granted specimens
  const angleSequence = useMemo(() => {
    if (maskAsComingSoon) return [];
    return buildSpecimenAngleSequence(effectiveSpecimens, baseGraphic);
  }, [effectiveSpecimens, baseGraphic, maskAsComingSoon]);

  useEffect(() => {
    if (
      isOptimizedMode ||
      maskAsComingSoon ||
      !isHovered ||
      angleSequence.length === 0 ||
      selectedSpecimenId !== null ||
      (typeof window !== "undefined" && window.innerWidth < 768)
    ) {
      setHoverCycleIndex(0);
      return;
    }

    setHoverCycleIndex(0);
    const interval = setInterval(() => {
      setHoverCycleIndex((prev) => (prev + 1) % angleSequence.length);
    }, 1500);

    return () => clearInterval(interval);
  }, [isOptimizedMode, isHovered, angleSequence.length, selectedSpecimenId, maskAsComingSoon]);

  useEffect(() => {
    if (!isOptimizedMode && !maskAsComingSoon && isHovered && angleSequence.length > 0) {
      angleSequence.forEach((item) => {
        if (item.image) {
          const img = new Image();
          img.src = item.image;
        }
      });
    }
  }, [isOptimizedMode, isHovered, angleSequence, maskAsComingSoon]);

  const isAutoCycling =
    !isOptimizedMode && !maskAsComingSoon && isHovered && angleSequence.length > 0 && selectedSpecimenId === null;
  const currentAngleItem: SpecimenAngleSequenceItem | null = isAutoCycling
    ? angleSequence[hoverCycleIndex % angleSequence.length]
    : null;

  const activeSpecimen = maskAsComingSoon
    ? null
    : selectedSpecimenId
      ? effectiveSpecimens.find((s) => s.id === selectedSpecimenId) || null
      : currentAngleItem
        ? effectiveSpecimens.find((s) => s.id === currentAngleItem.specimenId) || null
        : null;

  const setCalculation = calculateArtifactSetPrice(artifact, childSpecimens);

  const displayImage = currentAngleItem
    ? currentAngleItem.image
    : activeSpecimen
      ? activeSpecimen.images?.[0] || activeSpecimen.thumbnailImage || baseGraphic
      : baseGraphic;

  const observedUrls = useMemo(
    () => [
      artifact.graphic,
      displayImage,
      ...variants.map((v) => v.thumbnail),
      ...grantedEntries.map(({ specimen: s, images }) => images[0] || s.thumbnailImage),
      ...angleSequence.map((a) => a.image),
    ],
    [artifact.graphic, displayImage, variants, grantedEntries, angleSequence]
  );
  const { getDimensions, handleImageLoad } = useImageDimensions(observedUrls);
  const displayDims = getDimensions(displayImage);
  const canvasFrameStyle = getGridCardFrameStyle(displayDims);

  const handleCardClick = () => {
    soundManager.playClick();
    onClick(selectedSpecimenId || activeSpecimen?.id || undefined, activeVariant?.id);
  };

  if (maskAsComingSoon) {
    return (
      <motion.div
        initial={isOptimizedMode ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          isOptimizedMode
            ? { duration: 0 }
            : {
                type: "spring",
                stiffness: 240,
                damping: 24,
                delay: Math.min(index * 0.035, 0.22),
              }
        }
        ref={cardRef}
        onClick={isOwner ? handleCardClick : undefined}
        role={isOwner ? "button" : undefined}
        tabIndex={isOwner ? 0 : undefined}
        aria-label={isOwner ? `Inspect upcoming ${artifact.name}` : undefined}
        onKeyDown={
          isOwner
            ? (e) => {
                if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  handleCardClick();
                }
              }
            : undefined
        }
        className={`rounded-none border-2 border-brand-text bg-brand-surface-elevated shadow-[4px_4px_0px_var(--color-ink)] relative flex items-stretch justify-center min-h-[340px] h-full ${
          isOwner ? "cursor-pointer hover:border-brand-accent transition-colors" : ""
        }`}
        data-coming-soon-card="true"
      >
        <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} artifactName={artifact.name} variant="card" className="flex-1 min-h-[335px]" />
      </motion.div>
    );
  }

  const activeInscription = activeVariant?.inscription || artifact.inscription;

  return (
    <motion.div
      initial={isOptimizedMode ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        isOptimizedMode
          ? { duration: 0 }
          : {
              type: "spring",
              stiffness: 240,
              damping: 24,
              delay: Math.min(index * 0.035, 0.22),
            }
      }
      whileHover={
        isOptimizedMode
          ? undefined
          : {
              y: -4,
              scale: 1.012,
              transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
            }
      }
      whileTap={
        isOptimizedMode
          ? undefined
          : {
              scale: 0.985,
              y: -1,
              transition: { duration: 0.12, ease: "easeOut" },
            }
      }
      ref={cardRef}
      className={`group artifact-card cursor-pointer rounded-none border-2 transition-[background-color,box-shadow,transform] duration-150 flex flex-col justify-between relative p-3.5 sm:p-4 ${
        isHovered
          ? "border-brand-text bg-brand-surface-elevated shadow-[6px_6px_0px_var(--color-ink)]"
          : "border-brand-text bg-brand-surface shadow-[3px_3px_0px_var(--color-ink)]"
      }`}
      data-product-card="true"
      data-artifact-card="true"
      data-specimen-card="true"
      data-specimen-preview="true"
      data-preview-element="true"
      role="button"
      tabIndex={0}
      aria-label={`Explore ${artifact.name}`}
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          handleCardClick();
        }
      }}
      onMouseEnter={() => {
        if (hoverLeaveTimerRef.current) {
          clearTimeout(hoverLeaveTimerRef.current);
          hoverLeaveTimerRef.current = null;
        }
        if (hoverTimerRef.current) {
          clearTimeout(hoverTimerRef.current);
        }
        hoverTimerRef.current = setTimeout(() => {
          soundManager.playHover(0.04);
          setIsHovered(true);
        }, 200);
      }}
      onMouseLeave={() => {
        if (hoverTimerRef.current) {
          clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
        if (hoverLeaveTimerRef.current) {
          clearTimeout(hoverLeaveTimerRef.current);
        }
        hoverLeaveTimerRef.current = setTimeout(() => {
          hoverLeaveTimerRef.current = null;
          setIsHovered(false);
          setSelectedSpecimenId(null);
        }, 400);
      }}
    >
      {/* Top Identification Header */}
      <div className="flex items-center justify-between gap-2 border-b border-brand-text/20 pb-2 mb-3 font-mono text-[10px] font-medium uppercase tracking-[0.08em]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-brand-text/70 tabular-nums">{artifactNum}</span>
          <span aria-hidden="true" className="text-brand-text/30">&middot;</span>
          <span className="text-brand-text/85 truncate">{artifact.collectionName || "Canonical"}</span>
        </div>

        <span className="text-[10px] font-semibold uppercase text-brand-accent-ink shrink-0 tabular-nums">
          {isDraft
            ? "Draft"
            : isComingSoon
              ? "Coming Soon"
              : offerState.isActive
                ? offerState.badgeText
                : activeVariant
                  ? getArtifactVariantAvailabilityState(activeVariant, trackingMap).badgeText
                  : variants.length > 0
                    ? `${variants.length} ${variants.length === 1 ? "Variant" : "Variants"}`
                    : "Main Edition"}
        </span>
      </div>

      {/* Central Visual Graphic + Stacked Variant Thumbnail Corners */}
      <div className="w-full flex items-center justify-center mb-2 sm:mb-3 h-[268px] sm:h-[328px]">
        <div style={canvasFrameStyle} className="relative h-full max-h-full">
          <ArtifactVariantThumbnailStack
            artifact={artifact}
            variants={variants}
            activeVariantId={activeVariant?.id || null}
            onSelectVariant={handleSelectVariant}
            trackingMap={trackingMap}
            frontImageUrl={displayImage}
            frontImageAlt={
              activeSpecimen
                ? `${artifact.name} — ${activeSpecimen.medium}`
                : activeVariant
                  ? `${artifact.name} — ${activeVariant.name}`
                  : artifact.name
            }
            onFrontImageLoad={handleImageLoad(displayImage)}
            density="card"
            isFocused={isHovered}
            revealOnlyOnHover
            frontOverlay={
              <>
                {((!activeSpecimen && !currentAngleItem) || displayImage === baseGraphic) && (
                  <ArtifactWatermark
                    artifactName={artifact.name}
                    artifactId={artifact.artifactId}
                    collectionName={artifact.collectionName}
                    variant="subtle"
                  />
                )}

                <div className="absolute top-2 left-2 z-10 flex items-center gap-1 flex-wrap">
                  <span className="text-[8px] font-mono tracking-widest font-black bg-brand-surface/95 text-brand-text px-1.5 py-0.5 uppercase border border-brand-text shadow-[1px_1px_0px_var(--color-ink)]">
                    {artifact.artifactId || `ART-${artifactNum}`}
                  </span>
                  {activeVariant && (
                    <span className="text-[7.5px] font-mono font-black uppercase bg-brand-accent-ink text-white px-1.5 py-0.5 border border-brand-text shadow-[1px_1px_0px_var(--color-ink)]">
                      {activeVariant.code || activeVariant.name}
                    </span>
                  )}
                  {activeSpecimen && (
                    <span className="text-[7.5px] font-mono font-black uppercase bg-brand-text text-brand-bg px-1.5 py-0.5 border border-brand-text shadow-[1px_1px_0px_var(--color-ink)]">
                      {activeSpecimen.medium}
                    </span>
                  )}
                </div>

                <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
                  {currentAngleItem ? (
                    <span className="text-[7.5px] font-mono font-black uppercase bg-brand-surface/95 text-brand-text px-1.5 py-0.5 border border-brand-text shadow-[1px_1px_0px_var(--color-ink)] flex items-center gap-1">
                      <Camera size={9} className="text-brand-accent-ink" />
                      <span>
                        {currentAngleItem.medium} (0{currentAngleItem.angleIndex + 1}/0
                        {currentAngleItem.totalAnglesForSpecimen})
                      </span>
                    </span>
                  ) : (
                    <span
                      className={`text-[7.5px] font-mono font-black uppercase px-1.5 py-0.5 border shadow-[1px_1px_0px_var(--color-ink)] ${
                        activeSpecimen || activeVariant
                          ? "bg-brand-accent-ink text-white border-brand-text"
                          : variants.length > 0
                            ? "bg-brand-surface text-brand-text border-brand-accent"
                            : "bg-brand-surface/90 text-brand-text/80 border-brand-text/60"
                      }`}
                    >
                      {activeSpecimen
                        ? "SPECIMEN PINNED"
                        : activeVariant
                          ? "VARIANT"
                          : variants.length > 0
                            ? `ARTWORK · +${variants.length} VAR`
                            : "ARTWORK"}
                    </span>
                  )}
                </div>

                {isAutoCycling && angleSequence.length > 1 && (
                  <div className="absolute bottom-2.5 inset-x-3 z-10 flex items-center justify-center gap-1">
                    <div className="bg-brand-surface/90 border border-brand-text px-2 py-0.5 flex items-center gap-1.5 shadow-[1px_1px_0px_var(--color-ink)]">
                      {angleSequence.map((item, aIdx) => {
                        const isActiveDot = aIdx === (hoverCycleIndex % angleSequence.length);
                        return (
                          <div
                            key={item.id}
                            className={`h-1.5 transition-all duration-200 ${
                              isActiveDot ? "w-3 bg-brand-accent" : "w-1.5 bg-brand-text/30"
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                {!isAutoCycling && activeInscription && (
                  <div className="absolute bottom-2 left-2 z-10">
                    <div className="bg-brand-bg/95 border-2 border-brand-text px-2 py-0.5 shadow-[1.5px_1.5px_0px_var(--color-ink)] flex items-center">
                      <span className="font-serif text-base sm:text-lg font-black text-brand-accent leading-none" dir="rtl">
                        {activeInscription.startsWith("#") ? activeInscription : `# ${activeInscription}`}
                      </span>
                    </div>
                  </div>
                )}

                {selectedSpecimenId && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedSpecimenId(null);
                    }}
                    className="absolute bottom-2 right-2 z-10 text-[7.5px] font-mono font-black uppercase bg-brand-text text-brand-bg px-1.5 py-0.5 border border-brand-text shadow-[1px_1px_0px_var(--color-ink)] hover:bg-brand-accent hover:text-white transition-colors cursor-pointer"
                  >
                    VIEW {activeVariant ? "VARIANT" : "ARTWORK"}
                  </button>
                )}
              </>
            }
          />
        </div>
      </div>

      {/* Artifact Title, Concept, Active Variant Availability, & Specimen Selector */}
      <div className="space-y-2.5 flex-1 flex flex-col justify-between">
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-lg sm:text-xl font-bold uppercase text-brand-text tracking-[-0.02em] group-hover:text-brand-accent-ink transition-colors truncate">
              {artifact.name}
            </h3>
            <span className="font-mono text-[10px] font-semibold text-brand-accent-ink uppercase tracking-[0.08em] whitespace-nowrap">
              {activeSpecimen
                ? activeSpecimen.medium
                : activeVariant
                  ? activeVariant.name
                  : "Archive"}
            </span>
          </div>

          {(() => {
            const cleanCopy = (val?: string) => {
              const trimmed = (val || "").trim();
              if (!trimmed) return "";
              const norm = trimmed.toLowerCase().replace(/\.+$/, "").trim();
              const artName = (artifact.name || "").trim().toLowerCase();
              if (norm === "symbolic artifact" || (artName && norm === `${artName} symbolic artifact`)) {
                return "";
              }
              return trimmed;
            };
            const summary =
              cleanCopy(artifact.shortDescription) ||
              cleanCopy(artifact.concept) ||
              cleanCopy(artifact.symbolicTagline);
            return summary ? (
              <p className="hidden sm:block font-sans text-xs text-brand-text/75 leading-relaxed line-clamp-2">
                {summary}
              </p>
            ) : null;
          })()}
        </div>

        {/* Real-time Availability Banner ONLY when an Artifact Variant is active on tablet+ */}
        {activeVariant && (
          <div className="hidden sm:block">
            <VariantAvailabilityBanner
              artifact={artifact}
              variant={activeVariant}
              trackingMap={trackingMap}
              grantedSpecimenCount={grantedEntries.length}
              onReturnToMain={() => handleSelectVariant(null)}
              compact
            />
          </div>
        )}

        {/* Horizontally Stacked Specimen Previews (Frameless + Organic Rotations) */}
        {grantedEntries.length > 0 && (
          <div className="border-t border-brand-text/20 pt-1">
            <div className="w-full flex overflow-x-auto hide-scrollbar py-2.5 px-1.5 snap-x">
              <div className="mx-auto inline-flex items-center shrink-0">
              {grantedEntries.map(({ specimen: spec, images: specImgs }, sIdx) => {
                const isPinned = selectedSpecimenId === spec.id;
                const offsets = [
                  { y: -2, rotate: -4 },
                  { y: 3, rotate: 3.1 },
                  { y: -2, rotate: -2.4 },
                  { y: 4, rotate: 4.2 },
                  { y: -3, rotate: -3.2 },
                  { y: 2, rotate: 2.5 },
                ];
                const offset = offsets[sIdx % offsets.length];
                const specImgUrl = specImgs[0] || baseGraphic;
                const specFrame = getMiniStackFrameSize(getDimensions(specImgUrl), "card");
                return (
                  <button
                    key={spec.id}
                    type="button"
                    aria-label={`Preview ${spec.medium} specimen`}
                    aria-pressed={isPinned}
                    onClick={(e) => {
                      e.stopPropagation();
                      soundManager.playToggle(0.06);
                      setSelectedSpecimenId((prev) => (prev === spec.id ? null : spec.id));
                    }}
                    style={{
                      marginLeft: sIdx === 0 ? "0px" : "-12px",
                      transform: isPinned
                        ? "translateY(-4px) rotate(0deg) scale(1.06)"
                        : `translateY(${offset.y}px) rotate(${offset.rotate}deg)`,
                      zIndex: isPinned ? 40 : 10 + sIdx,
                    }}
                    className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0"
                  >
                    <img
                      src={specImgUrl}
                      alt={spec.medium}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      onLoad={handleImageLoad(specImgUrl)}
                      style={{
                        width: `${specFrame.width}px`,
                        height: `${specFrame.height}px`,
                      }}
                      className={`block object-cover border-[1.5px] transition-all ${
                        isPinned
                          ? "border-brand-accent shadow-[3px_3px_0px_#ff4500]"
                          : "border-brand-text shadow-[2px_2px_0px_var(--color-ink)]"
                      }`}
                    />
                    <span
                      className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1px_1px_0px_var(--color-ink)] truncate max-w-[68px] ${
                        isPinned
                          ? "bg-brand-accent-ink text-white"
                          : "bg-brand-text text-brand-bg"
                      }`}
                    >
                      {spec.medium}
                    </span>
                  </button>
                );
              })}
              </div>
            </div>
          </div>
        )}

        {/* Active Artifact Offer Compact Status Line */}
        {offerState.isActive && (
          <div className="bg-brand-accent/10 border border-brand-accent-ink/40 px-2 py-1 flex items-center justify-between gap-2 font-mono text-[9px] tabular-nums">
            <span className="font-black text-brand-accent-ink uppercase truncate">
              {offerState.shortLabel} ({offerState.discountPercentage}% OFF)
            </span>
            <span className="font-bold text-brand-text/80 uppercase shrink-0">
              {offerState.remainingSpecimens !== null && offerState.offer?.showRemainingUnits !== false
                ? `${offerState.remainingSpecimens}/${offerState.maxSpecimens} LEFT`
                : offerState.countdownLabel && offerState.offer?.showCountdown !== false
                ? offerState.countdownLabel
                : "ACTIVE"}
            </span>
          </div>
        )}

        {/* Complete Set Acquisition Teaser */}
        {setCalculation.hasDiscount && setCalculation.setPrice > 0 && !activeVariant && !offerState.isActive && (
          <div className="hidden sm:flex bg-brand-accent/5 border border-brand-accent/30 p-1.5 items-center justify-between font-mono text-[8px]">
            <div className="flex items-center gap-1 font-black text-brand-text uppercase">
              <Box size={10} className="text-brand-accent-ink" />
              <span>COMPLETE SET BUNDLE:</span>
            </div>
            <span className="font-black text-brand-accent-ink uppercase tracking-wider">BUNDLE AVAILABLE</span>
          </div>
        )}

        {/* Action Buttons */}
        {(() => {
          const wishlistLookup = {
            artifactId: artifact.artifactId || artifact.id,
            specimenId: selectedSpecimenId || activeSpecimen?.id || undefined,
            variantId: activeVariant?.id,
          };
          const saved = isWishlisted(buildWishlistKey(wishlistLookup));
          return (
            <div className="border-t border-brand-text/20 pt-3 flex items-stretch gap-2">
              <button
                type="button"
                data-action="true"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick();
                  onClick(selectedSpecimenId || activeSpecimen?.id || undefined, activeVariant?.id);
                }}
                className="flex-1 flex items-center justify-between gap-1.5 py-2 px-3 bg-brand-surface-elevated group-hover:bg-brand-text text-brand-text group-hover:text-brand-bg border border-brand-text transition-colors font-sans text-[11px] font-semibold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap overflow-hidden"
              >
                <span className="truncate sm:hidden">
                  {activeSpecimen ? activeSpecimen.medium : "Explore"}
                </span>
                <span className="truncate hidden sm:inline">
                  {activeSpecimen
                    ? `Explore ${activeSpecimen.medium}`
                    : activeVariant
                      ? `Explore ${activeVariant.name}`
                      : "Explore Artifact"}
                </span>
                <ArrowUpRight size={13} aria-hidden="true" className="shrink-0 group-hover:text-brand-accent transition-colors" />
              </button>

              <button
                type="button"
                data-action="true"
                aria-pressed={saved}
                aria-label={saved ? `Remove ${artifact.name} from saved` : `Save ${artifact.name}`}
                title={saved ? "Saved" : "Save Artifact"}
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playToggle(0.08);
                  const fallbackSpec = activeSpecimen || effectiveSpecimens[0];
                  toggleWishlist({
                    artifactId: artifact.artifactId || artifact.id,
                    id: artifact.id,
                    name: artifact.name,
                    inscription: activeInscription,
                    image: displayImage,
                    price: fallbackSpec?.price || setCalculation.setPrice || undefined,
                    collectionName: artifact.collectionName,
                    specimenId: wishlistLookup.specimenId,
                    specimenMedium: fallbackSpec?.medium,
                    variantId: activeVariant?.id,
                    variantName: activeVariant?.name,
                  });
                }}
                className={`shrink-0 w-9 flex items-center justify-center border border-brand-text transition-colors cursor-pointer ${
                  saved
                    ? "bg-brand-text text-brand-accent-ink"
                    : "bg-brand-surface-elevated text-brand-text hover:border-brand-accent-ink hover:text-brand-accent-ink"
                }`}
              >
                <Bookmark size={14} aria-hidden="true" className={saved ? "fill-current" : ""} />
              </button>

              <button
                type="button"
                data-action="true"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick(0.14);
                  const specId = selectedSpecimenId || activeSpecimen?.id || undefined;
                  const varId = activeVariant?.id;
                  if (onAcquireClick) {
                    onAcquireClick(specId, varId);
                  } else {
                    const identifier = artifact.artifactId || artifact.id;
                    const params = new URLSearchParams();
                    if (specId) params.set("specimen", specId);
                    if (varId) params.set("variant", varId);
                    const q = params.toString();
                    navigate(q ? `/artifact/${identifier}?${q}` : `/artifact/${identifier}`);
                  }
                }}
                className="shrink-0 flex items-center justify-center gap-1.5 py-2 px-3 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg border border-brand-text transition-colors font-sans text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag size={13} aria-hidden="true" className="shrink-0" />
                <span>Acquire</span>
              </button>
            </div>
          );
        })()}
      </div>
    </motion.div>
  );
}
