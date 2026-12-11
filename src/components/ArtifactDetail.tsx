import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  X,
  Edit3,
  Plus,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Share2,
  Maximize2,
  Package,
  Layers,
  Clock,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Artifact, Specimen, CartItem } from "../types";
import {
  calculateArtifactSetPrice,
  isArtifactComingSoon,
  formatArtifactSequenceLabel,
} from "../lib/artifactService";
import { soundManager } from "../lib/soundEffects";
import { useAuth } from "../lib/AuthContext";
import { motion } from "motion/react";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import { useSpecimenTrackingMap } from "../lib/specimenTrackingService";
import {
  formatDeadlineDate,
  getArtifactVariantAvailabilityState,
  getArtifactVariantDifferentiators,
  getGrantedSpecimensForVariant,
  getSpecimenDisplayTitle,
  getVariantAvailabilityState,
  resolveVariantRule,
  useRealtimeNow,
} from "../lib/variantAvailability";

interface ArtifactDetailProps {
  artifact: Artifact;
  specimens: Specimen[];
  initialSpecimenId?: string;
  initialVariantId?: string;
  onClose: () => void;
  onAddToCart?: (item: CartItem) => void;
  onOpenLedger?: () => void;
  onEditArtifact?: (artifactId: string) => void;
  onAddSpecimen?: (artifactId: string) => void;
  onDeleteArtifact?: (artifactId: string, artifactName: string) => Promise<void> | void;
  onAcquireClick?: (specimenId?: string, variantId?: string) => void;
}

interface SpecFieldRow {
  key: string;
  label: string;
  value: string;
}

const cleanText = (val?: string | number | null): string => {
  if (val === undefined || val === null) return "";
  return String(val).trim();
};

const formatStatusLabel = (status?: string): string => {
  const s = cleanText(status).toLowerCase();
  if (!s) return "";
  switch (s) {
    case "coming_soon":
    case "coming-soon":
      return "Coming Soon";
    case "sold_out":
      return "Sold Out";
    case "published":
      return "Published";
    case "available":
      return "Available";
    case "draft":
      return "Draft";
    case "active":
      return "Active";
    case "archived":
      return "Archived";
    case "discontinued":
      return "Discontinued";
    default:
      return cleanText(status).replace(/[_-]+/g, " ");
  }
};

const formatFabricGsm = (gsm?: string): string => {
  const clean = cleanText(gsm);
  if (!clean) return "";
  return /^\d+(\.\d+)?$/.test(clean) ? `${clean} GSM` : clean;
};

export default function ArtifactDetail({
  artifact,
  specimens,
  initialSpecimenId,
  initialVariantId,
  onClose,
  onEditArtifact,
  onAddSpecimen,
  onAcquireClick,
}: ArtifactDetailProps) {
  const { isOwner } = useAuth();
  const navigate = useNavigate();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const trackingMap = useSpecimenTrackingMap();

  const isComingSoon = isArtifactComingSoon(artifact);
  const isDraft = artifact.status === "draft";
  const maskAsComingSoon = isComingSoon && !isOwner;
  const artifactSequenceLabel = formatArtifactSequenceLabel(artifact, 0);

  const artifactVariants = useMemo(
    () => (maskAsComingSoon || !Array.isArray(artifact.variants) ? [] : artifact.variants),
    [maskAsComingSoon, artifact.variants]
  );

  const [activeVariantId, setActiveVariantId] = useState<string | null>(() => {
    if (initialVariantId && artifactVariants.some((v) => v.id === initialVariantId)) {
      return initialVariantId;
    }
    return null;
  });

  useEffect(() => {
    if (initialVariantId && artifactVariants.some((v) => v.id === initialVariantId)) {
      setActiveVariantId(initialVariantId);
    } else if (!initialVariantId) {
      setActiveVariantId(null);
    }
  }, [initialVariantId, artifactVariants]);

  const activeVariant = useMemo(
    () => (activeVariantId ? artifactVariants.find((v) => v.id === activeVariantId) || null : null),
    [artifactVariants, activeVariantId]
  );

  const rawChildSpecimens = useMemo(() => {
    if (maskAsComingSoon) return [];
    return specimens.filter(
      (s) =>
        s.parentArtifactId === artifact.id ||
        s.parentArtifactId === artifact.artifactId ||
        artifact.specimenIds?.includes(s.id)
    );
  }, [maskAsComingSoon, specimens, artifact.id, artifact.artifactId, artifact.specimenIds]);

  const grantedSpecimenEntries = useMemo(
    () => getGrantedSpecimensForVariant(activeVariant, rawChildSpecimens),
    [activeVariant, rawChildSpecimens]
  );

  const childSpecimens = useMemo<Specimen[]>(
    () =>
      grantedSpecimenEntries.map(({ specimen, images }) => ({
        ...specimen,
        images,
        thumbnailImage: images[0] || specimen.thumbnailImage,
      })),
    [grantedSpecimenEntries]
  );

  const hasAnyReleaseWindow = useMemo(
    () =>
      rawChildSpecimens.some((s) => resolveVariantRule(s) === "release_window") ||
      artifactVariants.some((v) => v.availabilityRule === "release_window" || Boolean(v.releaseWindowEnd)),
    [rawChildSpecimens, artifactVariants]
  );
  const nowMs = useRealtimeNow(!maskAsComingSoon && hasAnyReleaseWindow);

  const setCalculation = useMemo(
    () => calculateArtifactSetPrice(artifact, rawChildSpecimens),
    [artifact, rawChildSpecimens]
  );

  const [activeSpecimenId, setActiveSpecimenId] = useState<string>(() => {
    if (maskAsComingSoon) return "central_artwork";
    if (initialSpecimenId && childSpecimens.some((s) => s.id === initialSpecimenId)) {
      return initialSpecimenId;
    }
    if (initialVariantId && !initialSpecimenId) {
      return "central_artwork";
    }
    return childSpecimens[0]?.id || (artifact.graphic ? "central_artwork" : "");
  });

  useEffect(() => {
    if (maskAsComingSoon) {
      setActiveSpecimenId("central_artwork");
      return;
    }
    if (initialSpecimenId && childSpecimens.some((s) => s.id === initialSpecimenId)) {
      setActiveSpecimenId(initialSpecimenId);
    } else if (
      activeSpecimenId !== "central_artwork" &&
      !childSpecimens.some((s) => s.id === activeSpecimenId)
    ) {
      setActiveSpecimenId(activeVariant ? "central_artwork" : childSpecimens[0]?.id || "central_artwork");
    }
  }, [initialSpecimenId, childSpecimens, maskAsComingSoon, artifact.graphic, activeSpecimenId, activeVariant]);

  const isViewingArtwork = maskAsComingSoon || activeSpecimenId === "central_artwork";

  const activeSpecimen = isViewingArtwork
    ? null
    : childSpecimens.find((s) => s.id === activeSpecimenId) || childSpecimens[0] || null;

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [selectedColorId, setSelectedColorId] = useState<string>("");
  const [selectedSizePreview, setSelectedSizePreview] = useState<string>("");
  const [showFullscreenImage, setShowFullscreenImage] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setActiveImageIndex(0);
    if (activeSpecimen) {
      const colors = activeSpecimen.availableColors || [];
      setSelectedColorId(colors[0]?.id || "");
      const sizes = activeSpecimen.availableSizes || [];
      setSelectedSizePreview(sizes[0] || "");
    } else {
      setSelectedColorId("");
      setSelectedSizePreview("");
    }
  }, [activeSpecimenId, activeSpecimen]);

  const displayImages = useMemo(() => {
    if (isViewingArtwork) {
      const list = activeVariant
        ? [activeVariant.thumbnail, artifact.graphic].filter(Boolean)
        : [
            ...(artifact.graphic ? [artifact.graphic] : []),
            ...(Array.isArray(artifact.images) ? artifact.images : []),
          ].filter(Boolean);
      const unique = Array.from(new Set(list));
      return unique.length > 0 ? unique : ["/Logo_NoName.jpg"];
    }
    if (activeSpecimen?.images && activeSpecimen.images.length > 0) {
      return activeSpecimen.images;
    }
    if (activeSpecimen?.thumbnailImage) {
      return [activeSpecimen.thumbnailImage];
    }
    if (activeVariant?.thumbnail) {
      return [activeVariant.thumbnail];
    }
    if (artifact.images && artifact.images.length > 0) {
      return artifact.images;
    }
    return [artifact.graphic || "/Logo_NoName.jpg"];
  }, [isViewingArtwork, activeSpecimen, activeVariant, artifact.graphic, artifact.images]);

  useEffect(() => {
    if (!showFullscreenImage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowFullscreenImage(false);
      } else if (e.key === "ArrowLeft" && displayImages.length > 1) {
        setActiveImageIndex((prev) => (prev === 0 ? displayImages.length - 1 : prev - 1));
      } else if (e.key === "ArrowRight" && displayImages.length > 1) {
        setActiveImageIndex((prev) => (prev === displayImages.length - 1 ? 0 : prev + 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showFullscreenImage, displayImages.length]);

  const activeVariantAvailability = useMemo(
    () => (activeVariant ? getArtifactVariantAvailabilityState(activeVariant, trackingMap, nowMs) : null),
    [activeVariant, trackingMap, nowMs]
  );

  const activeVariantDiffs = useMemo(
    () => (activeVariant ? getArtifactVariantDifferentiators(activeVariant, artifact) : []),
    [activeVariant, artifact]
  );

  const activeAvailability = useMemo(
    () =>
      activeSpecimen
        ? getVariantAvailabilityState(activeSpecimen, trackingMap, nowMs)
        : null,
    [activeSpecimen, trackingMap, nowMs]
  );

  const isSpecimenSoldOut =
    !activeSpecimen ||
    !activeAvailability ||
    !activeAvailability.isPurchasable ||
    Boolean(activeVariant && activeVariantAvailability && !activeVariantAvailability.isPurchasable);

  const handleProceedToAcquire = (specimenId?: string) => {
    soundManager.playClick();
    if (onAcquireClick) {
      onAcquireClick(specimenId, activeVariant?.id);
    } else {
      const targetSpecimenId = specimenId || activeSpecimen?.id;
      const params = new URLSearchParams();
      if (targetSpecimenId) params.set("specimen", targetSpecimenId);
      if (activeVariant?.id) params.set("variant", activeVariant.id);
      const q = params.toString();
      navigate(`/acquisitions/${artifact.artifactId || artifact.id}${q ? `?${q}` : ""}`);
    }
  };

  const handleProceedToSetAcquire = () => {
    soundManager.playClick();
    if (onAcquireClick) {
      onAcquireClick(undefined, activeVariant?.id);
    } else {
      const params = new URLSearchParams({ mode: "set" });
      if (activeVariant?.id) params.set("variant", activeVariant.id);
      navigate(`/acquisitions/${artifact.artifactId || artifact.id}?${params.toString()}`);
    }
  };

  const handleShare = () => {
    soundManager.playClick();
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleSelectSpecimen = (specId: string, scrollIntoStage = false) => {
    soundManager.playClick();
    setActiveSpecimenId(specId);
    if (scrollIntoStage && stageRef.current) {
      stageRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Authentic specification rows strictly from activeSpecimen JSON (no invented fallbacks)
  const specimenSpecRows = useMemo<SpecFieldRow[]>(() => {
    if (!activeSpecimen) return [];
    const rows: SpecFieldRow[] = [];
    const pushIf = (key: string, label: string, val?: string | number | null) => {
      const cleaned = cleanText(val);
      if (cleaned) rows.push({ key, label, value: cleaned });
    };

    pushIf("variantName", "Variant Edition", activeSpecimen.variantName);
    pushIf("variantCode", "Variant Code", activeSpecimen.variantCode);
    pushIf("focalLanguage", "Focal Language", activeSpecimen.focalLanguage);
    pushIf("typography", "Typography", activeSpecimen.typography);
    pushIf("variantInscription", "Variant Inscription", activeSpecimen.variantInscription);
    pushIf("variantNotes", "Variant Distinction", activeSpecimen.variantNotes);
    pushIf("medium", "Medium", activeSpecimen.medium);
    pushIf("mediumCategory", "Category", activeSpecimen.mediumCategory);
    pushIf("type", "Type", activeSpecimen.type);
    if (
      cleanText(activeSpecimen.garmentType) &&
      cleanText(activeSpecimen.garmentType) !== cleanText(activeSpecimen.type)
    ) {
      pushIf("garmentType", "Garment Type", activeSpecimen.garmentType);
    }
    pushIf("material", "Material", activeSpecimen.material);
    pushIf("weight", "Weight", activeSpecimen.weight);
    pushIf("fabricGsm", "Fabric GSM", formatFabricGsm(activeSpecimen.fabricGsm));
    pushIf("fit", "Fit", activeSpecimen.fit);
    pushIf("printMethod", "Print / Application", activeSpecimen.printMethod);
    pushIf("finish", "Finish", activeSpecimen.finish);
    pushIf("dimensions", "Dimensions", activeSpecimen.dimensions);
    pushIf("capacity", "Capacity", activeSpecimen.capacity);
    pushIf("edition", "Edition", activeSpecimen.edition);
    pushIf("editionDetails", "Edition Details", activeSpecimen.editionDetails);
    pushIf("careInstructions", "Care Instructions", activeSpecimen.careInstructions);
    pushIf("sku", "SKU", activeSpecimen.sku);

    const colorStr = cleanText(activeSpecimen.color);
    const hexStr = cleanText(activeSpecimen.colorHex);
    if (colorStr) {
      pushIf("color", "Primary Finish / Color", hexStr ? `${colorStr} (${hexStr})` : colorStr);
    }
    if (activeAvailability) {
      pushIf(
        "availabilityRule",
        "Availability Rule",
        activeAvailability.hasReleaseWindow
          ? "Timed Release Window"
          : "Strictly Limited Quantity"
      );
      if (activeAvailability.hasReleaseWindow) {
        if (activeAvailability.releaseStartMs) {
          pushIf("releaseWindowStart", "Window Opens", formatDeadlineDate(activeAvailability.releaseStartMs));
        }
        if (activeAvailability.releaseEndMs) {
          pushIf("releaseWindowEnd", "Window Closes", formatDeadlineDate(activeAvailability.releaseEndMs));
        }
      }
      if (activeAvailability.totalLimit > 0) {
        pushIf(
          "inventory",
          "Tracked Remaining",
          `${activeAvailability.remainingQuantity} of ${activeAvailability.totalLimit} remaining`
        );
      } else {
        pushIf("inventory", "Inventory", `${activeSpecimen.inventory} in stock`);
      }
    } else {
      pushIf("inventory", "Inventory", `${activeSpecimen.inventory} in stock`);
    }
    pushIf("status", "Status", formatStatusLabel(activeSpecimen.status));

    return rows;
  }, [activeSpecimen, activeAvailability]);

  // Authentic conceptual / narrative entries from artifact JSON (deduplicated, zero fake fallbacks)
  const narrativeEntries = useMemo(() => {
    const entries: Array<{ label: string; text: string }> = [];
    const seen = new Set<string>();
    const addUnique = (label: string, raw?: string) => {
      const cleaned = cleanText(raw);
      if (!cleaned) return;
      const norm = cleaned.toLowerCase();
      if (seen.has(norm)) return;
      seen.add(norm);
      entries.push({ label, text: cleaned });
    };
    addUnique("Concept", artifact.concept);
    addUnique("Overview", artifact.description);
    addUnique("Summary", artifact.shortDescription);
    if (artifact.launchAnnouncement) {
      addUnique("Launch Announcement", artifact.launchAnnouncement);
    }
    return entries;
  }, [artifact.concept, artifact.description, artifact.shortDescription, artifact.launchAnnouncement]);

  // Authentic Pillars strictly from artifact JSON (omits empty pillars completely)
  const activePillars = useMemo(() => {
    const raw = [
      { num: "01", title: "What the Symbol Represents", body: cleanText(artifact.pillar1Represents) },
      { num: "02", title: "Why It Was Chosen", body: cleanText(artifact.pillar2WhyChosen) },
      { num: "03", title: "What the Artifact Communicates", body: cleanText(artifact.pillar3Communicates) },
      { num: "04", title: "What Idea the Wearer Carries", body: cleanText(artifact.pillar4WearerCarries) },
    ];
    return raw.filter((p) => p.body.length > 0);
  }, [
    artifact.pillar1Represents,
    artifact.pillar2WhyChosen,
    artifact.pillar3Communicates,
    artifact.pillar4WearerCarries,
  ]);

  // Artifact-level showroom metadata items strictly from JSON
  const artifactMetadataLine = useMemo(() => {
    const items: string[] = [];
    if (cleanText(artifact.artifactId)) items.push(cleanText(artifact.artifactId));
    if (cleanText(artifact.collectionName)) items.push(cleanText(artifact.collectionName));
    if (maskAsComingSoon) {
      items.push("Coming Soon");
    } else if (isDraft && isOwner) {
      items.push("Owner Preview · Draft");
    } else if (isComingSoon && isOwner) {
      items.push("Owner Preview · Coming Soon");
    } else if (cleanText(artifact.status)) {
      items.push(formatStatusLabel(artifact.status));
    }
    if (cleanText(artifact.launchDate)) items.push(cleanText(artifact.launchDate));
    if (cleanText(artifact.releaseInfo)) items.push(cleanText(artifact.releaseInfo));
    return items;
  }, [artifact.artifactId, artifact.collectionName, artifact.status, artifact.launchDate, artifact.releaseInfo, maskAsComingSoon, isDraft, isOwner, isComingSoon]);

  // Colorway display for active specimen
  const activeSpecimenColors = useMemo(() => {
    if (!activeSpecimen) return [];
    if (Array.isArray(activeSpecimen.availableColors) && activeSpecimen.availableColors.length > 0) {
      return activeSpecimen.availableColors;
    }
    if (cleanText(activeSpecimen.color)) {
      return [
        {
          id: "primary",
          name: cleanText(activeSpecimen.color),
          hex: cleanText(activeSpecimen.colorHex) || "#1C1C1C",
        },
      ];
    }
    return [];
  }, [activeSpecimen]);

  const activeColorObj =
    activeSpecimenColors.find((c) => c.id === selectedColorId) || activeSpecimenColors[0] || null;

  // Determine which columns have data in Comparison Matrix across all child specimens
  const matrixHasType = childSpecimens.some((s) => cleanText(s.type));
  const matrixHasMaterial = childSpecimens.some((s) => cleanText(s.material) || cleanText(s.weight));
  const matrixHasFitOrDim = childSpecimens.some(
    (s) => cleanText(s.fit) || cleanText(s.dimensions) || cleanText(s.capacity)
  );
  const matrixHasPrint = childSpecimens.some((s) => cleanText(s.printMethod) || cleanText(s.finish));

  const currentImageUrl = displayImages[activeImageIndex] || artifact.graphic || "/Logo_NoName.jpg";
  const showCentralWatermark =
    !maskAsComingSoon && (isViewingArtwork || currentImageUrl === artifact.graphic);

  return (
    <div className="w-full min-h-screen bg-brand-bg text-brand-text selection:bg-brand-text selection:text-brand-bg pb-24">
      {/* Top Showroom Utility Bar */}
      <div className="sticky top-14 sm:top-16 z-40 bg-brand-bg/95 backdrop-blur-md border-b border-brand-text/20 px-4 sm:px-6 lg:px-8 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundManager.playClick();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0"
            >
              <ArrowLeft size={14} />
              <span>Archive</span>
            </button>

            <nav aria-label="Breadcrumb" className="hidden md:flex items-center gap-2 text-xs text-brand-text/60 truncate">
              {cleanText(artifact.collectionName) && (
                <>
                  <span className="truncate">{artifact.collectionName}</span>
                  <span aria-hidden="true">/</span>
                </>
              )}
              <span className="text-brand-text font-semibold truncate">{artifact.name}</span>
              {activeSpecimen && !isViewingArtwork && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="text-brand-accent font-semibold truncate">{activeSpecimen.medium}</span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isOwner && (
              <>
                {onEditArtifact && (
                  <button
                    type="button"
                    onClick={() => onEditArtifact(artifact.id)}
                    className="px-2.5 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit3 size={13} />
                    <span className="hidden sm:inline">Edit Artifact</span>
                  </button>
                )}
                {onAddSpecimen && (
                  <button
                    type="button"
                    onClick={() => onAddSpecimen(artifact.id)}
                    className="px-2.5 py-1.5 bg-brand-accent hover:bg-brand-text text-white border border-brand-text text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={13} />
                    <span>Add Specimen</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handleShare}
              className="p-2 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text/40 transition-colors cursor-pointer"
              title="Copy link"
              aria-label="Copy artifact link"
            >
              {copiedLink ? <Check size={15} className="text-emerald-700" /> : <Share2 size={15} />}
            </button>

            <button
              type="button"
              onClick={() => {
                soundManager.playClick();
                onClose();
              }}
              className="p-2 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white transition-colors border border-brand-text cursor-pointer"
              aria-label="Close specification showroom"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* ─── 1. EXHIBITION HEADER BAND ─── */}
        <header className="pt-8 sm:pt-12 pb-8 border-b border-brand-text/20">
          {/* Unboxed Typographic Metadata Line (Zero Pills) */}
          {artifactMetadataLine.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold uppercase tracking-[0.14em] text-brand-text/65 mb-4">
              {artifactMetadataLine.map((item, idx) => (
                <React.Fragment key={`${item}-${idx}`}>
                  {idx > 0 && <span aria-hidden="true" className="text-brand-text/30">·</span>}
                  <span className={idx === 0 ? "text-brand-accent font-bold" : undefined}>{item}</span>
                </React.Fragment>
              ))}
            </div>
          )}

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold uppercase tracking-tight text-brand-text leading-[0.96]">
                {artifact.name}
              </h1>

              {cleanText(artifact.symbolicTagline) && (
                <p className="text-base sm:text-lg font-medium text-brand-text/85 leading-snug max-w-prose">
                  {artifact.symbolicTagline}
                </p>
              )}

              {cleanText(artifact.shortDescription) &&
                cleanText(artifact.shortDescription) !== cleanText(artifact.symbolicTagline) && (
                  <p className="text-sm sm:text-base text-brand-text/70 leading-relaxed max-w-prose">
                    {artifact.shortDescription}
                  </p>
                )}
            </div>

            {/* Arabic / Primary Inscription Plaque (Strictly if populated in JSON) */}
            {cleanText(artifact.inscription) && (
              <div className="self-start md:self-end border border-brand-text bg-brand-surface px-5 py-3 shrink-0">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-text/55 mb-1">
                  Inscription
                </span>
                <span className="text-3xl sm:text-4xl font-bold text-brand-accent leading-none block" dir="rtl">
                  {artifact.inscription}
                </span>
              </div>
            )}
          </div>

          {/* Real JSON Tags & Set Availability Strip (Unboxed typographic row) */}
          {((Array.isArray(artifact.tags) && artifact.tags.length > 0) ||
            (!maskAsComingSoon && setCalculation.specimenCount > 1 && setCalculation.hasDiscount)) && (
            <div className="mt-6 pt-5 border-t border-brand-text/10 flex flex-wrap items-center justify-between gap-4 text-xs">
              {Array.isArray(artifact.tags) && artifact.tags.length > 0 ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-brand-text/70">
                  <span className="uppercase tracking-[0.14em] text-brand-text/45 font-semibold">
                    Classification:
                  </span>
                  {artifact.tags.map((tag, idx) => (
                    <React.Fragment key={`${tag}-${idx}`}>
                      {idx > 0 && <span aria-hidden="true" className="text-brand-text/30">·</span>}
                      <span className="font-semibold text-brand-text">{tag}</span>
                    </React.Fragment>
                  ))}
                </div>
              ) : (
                <div />
              )}

              {!maskAsComingSoon && childSpecimens.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-brand-text/75 tabular-nums">
                  <span>
                    <strong className="text-brand-text">{childSpecimens.length}</strong>{" "}
                    {childSpecimens.length === 1 ? "Specimen" : "Specimens"} in Archive
                  </span>
                  {setCalculation.specimenCount > 1 && setCalculation.hasDiscount && (
                    <span className="text-brand-accent font-semibold">
                      Complete Set · {setCalculation.discountPercent}% Off
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Coming Soon Pre-Launch Notice (Strict JSON fields only) */}
          {maskAsComingSoon && (
            <div className="mt-6 border border-brand-text/30 bg-brand-surface p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-text">
                <Clock size={14} className="text-brand-accent shrink-0" />
                <span>
                  {artifactSequenceLabel}
                  {cleanText(artifact.launchDate) ? ` · ${artifact.launchDate}` : ""}
                </span>
              </div>
              {cleanText(artifact.launchAnnouncement) && (
                <p className="text-xs sm:text-sm text-brand-text/80">{artifact.launchAnnouncement}</p>
              )}
            </div>
          )}
        </header>

        {/* ─── 1.5 LIMITED ARTIFACT VARIANT SWITCHER (ONLY WHEN VARIANTS EXIST) ─── */}
        {!maskAsComingSoon && artifactVariants.length > 0 && (
          <section aria-label="Limited Edition Variants" className="py-6 border-b border-brand-text/20 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers size={15} className="text-brand-accent" />
                <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                  Artifact Editions &amp; Variants ({artifactVariants.length + 1})
                </h2>
              </div>
              <span className="text-xs text-brand-text/55">
                Switch between Main Edition and limited-run Variants; only granted specimens appear per variant
              </span>
            </div>

            <div className="flex flex-nowrap items-stretch gap-3 overflow-x-auto pb-2 snap-x snap-mandatory">
              {/* Main Edition Card */}
              <button
                type="button"
                onClick={() => {
                  soundManager.playToggle(0.06);
                  setActiveVariantId(null);
                  setActiveSpecimenId("central_artwork");
                }}
                className={`shrink-0 w-[190px] sm:w-[220px] snap-start p-3 text-left border transition-colors flex flex-col justify-between cursor-pointer ${
                  !activeVariant
                    ? "border-brand-accent bg-brand-surface ring-1 ring-brand-accent"
                    : "border-brand-text/25 bg-brand-bg hover:border-brand-text"
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-brand-text/60 mb-2">
                  <span>MAIN // 00</span>
                  <span className={!activeVariant ? "text-brand-accent" : "text-brand-text/70"}>
                    PRIMARY
                  </span>
                </div>
                <div className="w-full h-24 bg-brand-bg border border-brand-text/15 overflow-hidden flex items-center justify-center mb-2">
                  <img
                    src={artifact.graphic || "/Logo_NoName.jpg"}
                    alt={`${artifact.name} Main Edition`}
                    className="w-full h-full object-contain p-1"
                  />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase text-brand-text truncate">{artifact.name}</div>
                  <div className="text-[11px] text-brand-text/60 truncate mt-0.5">
                    {rawChildSpecimens.length} Physical Specimens
                  </div>
                </div>
              </button>

              {/* Limited Variant Cards */}
              {artifactVariants.map((variant, vIdx) => {
                const isSelectedVar = activeVariant?.id === variant.id;
                const vAvail = getArtifactVariantAvailabilityState(variant, trackingMap, nowMs);
                const grantedCount = rawChildSpecimens.filter(
                  (s) => (variant.specimenImages?.[s.id] || []).length > 0
                ).length;

                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => {
                      soundManager.playToggle(0.08);
                      setActiveVariantId(variant.id);
                      setActiveSpecimenId("central_artwork");
                      setActiveImageIndex(0);
                    }}
                    className={`shrink-0 w-[205px] sm:w-[235px] snap-start p-3 text-left border transition-colors flex flex-col justify-between cursor-pointer ${
                      isSelectedVar
                        ? "border-brand-accent bg-brand-surface ring-1 ring-brand-accent"
                        : "border-brand-text/25 bg-brand-bg hover:border-brand-text"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider mb-2 tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-brand-text/65">
                        {variant.colorHex && (
                          <span
                            className="w-2.5 h-2.5 border border-brand-text/60 inline-block"
                            style={{ backgroundColor: variant.colorHex }}
                          />
                        )}
                        <span>{variant.code || `VAR-0${vIdx + 1}`}</span>
                      </span>
                      <span
                        className={
                          vAvail.isSoldOut || vAvail.isExpired
                            ? "text-brand-warning"
                            : vAvail.isUrgent
                              ? "text-brand-accent"
                              : "text-emerald-700"
                        }
                      >
                        {vAvail.badgeText}
                      </span>
                    </div>

                    <div className="w-full h-24 bg-brand-bg border border-brand-text/15 overflow-hidden flex items-center justify-center mb-2">
                      <img
                        src={variant.thumbnail || artifact.graphic || "/Logo_NoName.jpg"}
                        alt={variant.name}
                        className="w-full h-full object-contain p-1"
                      />
                    </div>

                    <div>
                      <div className="text-xs font-bold uppercase text-brand-text truncate">
                        {variant.name}
                      </div>
                      <div className="text-[11px] text-brand-text/60 truncate mt-0.5 tabular-nums">
                        {grantedCount} {grantedCount === 1 ? "Specimen" : "Specimens"} Granted
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ─── 2. SPECIMEN SWITCHER BAR ─── */}
        {!maskAsComingSoon && (childSpecimens.length > 0 || cleanText(artifact.graphic) || activeVariant) && (
          <section aria-label="Exhibition Specimens" className="py-6 border-b border-brand-text/20">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Layers size={15} className="text-brand-accent" />
                <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                  Showroom Catalogue ({childSpecimens.length + (activeVariant?.thumbnail || artifact.graphic ? 1 : 0)} Exhibits)
                </h2>
              </div>
              <span className="text-xs text-brand-text/55">
                {activeVariant
                  ? `Showing ${childSpecimens.length} granted specimen(s) for ${activeVariant.name}`
                  : "Select any specimen or the central artwork to inspect full specifications"}
              </span>
            </div>

            <div className="flex flex-nowrap items-stretch gap-3 overflow-x-auto pb-2 snap-x snap-mandatory">
              {/* Central Artwork / Active Variant Thumbnail Tab */}
              {(activeVariant?.thumbnail || artifact.graphic) && (
                <button
                  type="button"
                  onClick={() => handleSelectSpecimen("central_artwork")}
                  onMouseEnter={() => soundManager.playHover(0.02)}
                  className={`shrink-0 w-[180px] sm:w-[205px] snap-start p-3 text-left border transition-colors flex flex-col justify-between cursor-pointer group ${
                    isViewingArtwork
                      ? "border-brand-accent bg-brand-surface ring-1 ring-brand-accent"
                      : "border-brand-text/25 bg-brand-bg hover:border-brand-text"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-brand-text/60 mb-2 tabular-nums">
                    <span>{activeVariant ? activeVariant.code || "VAR" : "00"}</span>
                    <span className={isViewingArtwork ? "text-brand-accent" : "text-brand-text/70"}>
                      {activeVariant ? "Variant Graphic" : "Central Graphic"}
                    </span>
                  </div>

                  <div className="w-full h-24 bg-brand-bg border border-brand-text/15 overflow-hidden flex items-center justify-center relative mb-2.5">
                    <img
                      src={activeVariant?.thumbnail || artifact.graphic}
                      alt={activeVariant ? `${artifact.name} — ${activeVariant.name}` : artifact.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-1.5 select-none pointer-events-none group-hover:scale-105 transition-transform duration-200"
                      loading="lazy"
                    />
                    <ArtifactWatermark variant="badge" />
                  </div>

                  <div>
                    <div className="text-xs font-bold uppercase text-brand-text truncate group-hover:text-brand-accent transition-colors">
                      {activeVariant ? activeVariant.name : artifact.name}
                    </div>
                    <div className="text-[11px] text-brand-text/60 truncate mt-0.5">
                      {activeVariant ? `${artifact.name} Variant` : artifact.artifactId}
                    </div>
                  </div>
                </button>
              )}

              {/* Child Specimen Tabs */}
              {childSpecimens.map((spec, idx) => {
                const isSelected = !isViewingArtwork && spec.id === activeSpecimen?.id;
                const specState = getVariantAvailabilityState(spec, trackingMap, nowMs);
                const isSold = !specState.isPurchasable;
                const specImg =
                  spec.images?.[0] || spec.thumbnailImage || artifact.graphic || "/Logo_NoName.jpg";

                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => handleSelectSpecimen(spec.id)}
                    onMouseEnter={() => soundManager.playHover(0.02)}
                    className={`shrink-0 w-[180px] sm:w-[215px] snap-start p-3 text-left border transition-colors flex flex-col justify-between cursor-pointer group ${
                      isSelected
                        ? "border-brand-accent bg-brand-surface ring-1 ring-brand-accent"
                        : "border-brand-text/25 bg-brand-bg hover:border-brand-text"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider mb-2 tabular-nums">
                      <span className="text-brand-text/55">
                        {cleanText(spec.variantCode) || String(idx + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={
                          isSold
                            ? "text-brand-warning"
                            : isSelected
                            ? "text-brand-accent"
                            : "text-brand-text/70"
                        }
                      >
                        {specState.isExpired
                          ? "Window Closed"
                          : specState.isUpcoming
                          ? "Upcoming"
                          : specState.isSoldOut
                          ? "Sold Out"
                          : `PKR ${spec.price.toLocaleString()}`}
                      </span>
                    </div>

                    <div className="w-full h-24 bg-brand-bg border border-brand-text/15 overflow-hidden flex items-center justify-center relative mb-2.5">
                      <img
                        src={specImg}
                        alt={getSpecimenDisplayTitle(spec)}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain p-1.5 select-none pointer-events-none group-hover:scale-105 transition-transform duration-200"
                        loading="lazy"
                      />
                    </div>

                    <div>
                      <div className="text-xs font-bold uppercase text-brand-text truncate group-hover:text-brand-accent transition-colors">
                        {getSpecimenDisplayTitle(spec)}
                      </div>
                      <div
                        className={`text-[11px] truncate mt-0.5 tabular-nums ${
                          specState.isUrgent ? "text-brand-accent font-semibold" : "text-brand-text/60"
                        }`}
                      >
                        {specState.badgeText || cleanText(spec.type) || cleanText(spec.sku)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ─── 3. MAIN SHOWROOM GALLERY & SPECIFICATION LEDGER ─── */}
        <section
          ref={stageRef}
          aria-label="Active Exhibit Showroom"
          className="py-8 sm:py-10 border-b border-brand-text/20"
        >
          {activeSpecimen || isViewingArtwork ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              {/* Left Column: High-Clarity Gallery Canvas (Sticky on Desktop) */}
              <div className="lg:col-span-7 lg:sticky lg:top-32 space-y-4">
                <div
                  data-preview-canvas="true"
                  data-specimen-preview="true"
                  className={`relative aspect-[4/5] ${
                    maskAsComingSoon ? "bg-white" : "bg-brand-surface"
                  } border border-brand-text/30 flex items-center justify-center overflow-hidden`}
                >
                  {maskAsComingSoon ? (
                    <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} variant="detail" />
                  ) : (
                    <>
                      <motion.img
                        key={
                          isViewingArtwork
                            ? `artwork_${activeImageIndex}`
                            : `${activeSpecimen?.id || "spec"}_${activeImageIndex}`
                        }
                        src={currentImageUrl}
                        alt={
                          isViewingArtwork
                            ? `${artifact.name} — Central Artwork`
                            : `${artifact.name} ${activeSpecimen?.medium || ""}`
                        }
                        referrerPolicy="no-referrer"
                        initial={{ opacity: 0.75, scale: 0.97 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.2 }}
                        className="w-full h-full object-contain p-4 sm:p-8"
                      />

                      {showCentralWatermark && (
                        <ArtifactWatermark
                          artifactName={artifact.name}
                          artifactId={artifact.artifactId}
                          collectionName={artifact.collectionName}
                          variant="full"
                        />
                      )}

                      {/* Minimal Corner Actions & Index */}
                      <div className="absolute top-3 left-3 z-20 bg-brand-bg/95 border border-brand-text/30 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand-text">
                        {isViewingArtwork
                          ? "Central Artwork"
                          : activeSpecimen
                          ? `${activeSpecimen.medium}${activeSpecimen.sku ? ` · ${activeSpecimen.sku}` : ""}`
                          : ""}
                      </div>

                      <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
                        {displayImages.length > 1 && (
                          <span className="bg-brand-bg/95 border border-brand-text/30 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-brand-text">
                            {activeImageIndex + 1} / {displayImages.length}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowFullscreenImage(true)}
                          className="p-2 bg-brand-bg/95 hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text/40 transition-colors cursor-pointer"
                          title="Inspect full resolution"
                          aria-label="Open fullscreen viewer"
                        >
                          <Maximize2 size={15} />
                        </button>
                      </div>

                      {displayImages.length > 1 && (
                        <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 flex items-center justify-between pointer-events-none z-10">
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.08);
                              setActiveImageIndex((prev) =>
                                prev === 0 ? displayImages.length - 1 : prev - 1
                              );
                            }}
                            aria-label="Previous image"
                            className="pointer-events-auto p-2.5 bg-brand-bg/90 hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text/40 cursor-pointer transition-colors"
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.08);
                              setActiveImageIndex((prev) =>
                                prev === displayImages.length - 1 ? 0 : prev + 1
                              );
                            }}
                            aria-label="Next image"
                            className="pointer-events-auto p-2.5 bg-brand-bg/90 hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text/40 cursor-pointer transition-colors"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* All-Angle Thumbnail Strip */}
                {!maskAsComingSoon && displayImages.length > 1 && (
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {displayImages.map((img, i) => (
                      <button
                        key={`${img}-${i}`}
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.06);
                          setActiveImageIndex(i);
                        }}
                        className={`w-16 h-16 sm:w-20 sm:h-20 shrink-0 border overflow-hidden bg-brand-surface p-1 transition-all cursor-pointer ${
                          activeImageIndex === i
                            ? "border-brand-accent ring-1 ring-brand-accent"
                            : "border-brand-text/25 hover:border-brand-text"
                        }`}
                        aria-label={`View angle ${i + 1}`}
                      >
                        <img
                          src={img}
                          alt={`Angle ${i + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Column: Complete JSON Specification & Exhibition Dossier */}
              <div className="lg:col-span-5 space-y-6">
                {isViewingArtwork ? (
                  /* ── Central Artwork / Active Variant Registry Card ── */
                  <div className="space-y-6">
                    <div className="border-b border-brand-text pb-5">
                      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-accent block mb-1">
                        {activeVariant ? `Limited Variant Exhibit // ${activeVariant.code || "VAR"}` : "Central Artwork Exhibit"}
                      </span>
                      <div className="flex items-baseline justify-between gap-4">
                        <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                          {activeVariant ? activeVariant.name : artifact.name}
                        </h2>
                        {cleanText(artifact.artifactId) && (
                          <span className="text-sm font-bold text-brand-text/75 tabular-nums shrink-0">
                            {artifact.artifactId}
                          </span>
                        )}
                      </div>
                      {activeVariant?.notes && (
                        <p className="text-xs text-brand-text/70 mt-2">{activeVariant.notes}</p>
                      )}
                    </div>

                    {/* Variant Real-Time Scarcity & Differentiation Panel */}
                    {activeVariant && activeVariantAvailability && (
                      <div className="border border-brand-text bg-brand-surface p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs font-mono">
                          <span className="font-bold uppercase tracking-wider text-brand-text flex items-center gap-1.5">
                            {activeVariantAvailability.hasReleaseWindow && (
                              <Clock size={12} className="text-brand-accent shrink-0" />
                            )}
                            <span>{activeVariantAvailability.headlineText}</span>
                          </span>
                          <span className="tabular-nums text-brand-text/70">
                            {activeVariantAvailability.sublineText}
                          </span>
                        </div>
                        <div className="h-[3px] w-full bg-brand-text/15 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              !activeVariantAvailability.isPurchasable
                                ? "bg-brand-text/30"
                                : activeVariantAvailability.isUrgent
                                  ? "bg-brand-accent"
                                  : "bg-brand-text"
                            }`}
                            style={{ width: `${Math.round(activeVariantAvailability.progressRatio * 100)}%` }}
                          />
                        </div>
                        {activeVariantDiffs.length > 0 && (
                          <dl className="divide-y divide-brand-text/10 border-t border-brand-text/15 pt-2 text-xs">
                            {activeVariantDiffs.map((d) => (
                              <div key={d.key} className="py-1.5 flex justify-between gap-3">
                                <dt className="text-brand-text/60">{d.label}</dt>
                                <dd className="font-semibold text-right" dir={d.isRtl ? "rtl" : undefined}>
                                  {d.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                    )}

                    {/* Registry Definition Ledger (Strictly populated JSON fields) */}
                    <dl className="divide-y divide-brand-text/15 border-y border-brand-text/20 text-sm">
                      {cleanText(artifact.artifactId) && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-brand-text/60">Artifact ID</dt>
                          <dd className="font-semibold text-right">{artifact.artifactId}</dd>
                        </div>
                      )}
                      {cleanText(artifact.collectionName) && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-brand-text/60">Collection</dt>
                          <dd className="font-semibold text-right">{artifact.collectionName}</dd>
                        </div>
                      )}
                      {cleanText(artifact.status) && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-brand-text/60">Status</dt>
                          <dd className="font-semibold text-right">
                            {formatStatusLabel(artifact.status)}
                          </dd>
                        </div>
                      )}
                      {cleanText(artifact.launchDate) && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-brand-text/60">Schedule / Edition</dt>
                          <dd className="font-semibold text-right">{artifact.launchDate}</dd>
                        </div>
                      )}
                      {cleanText(artifact.releaseInfo) && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-brand-text/60">Release Info</dt>
                          <dd className="font-semibold text-right">{artifact.releaseInfo}</dd>
                        </div>
                      )}
                      {cleanText(activeVariant?.inscription || artifact.inscription) && (
                        <div className="py-3 flex items-center justify-between gap-4">
                          <dt className="text-brand-text/60">Inscription</dt>
                          <dd className="text-xl font-bold text-brand-accent" dir="rtl">
                            {activeVariant?.inscription || artifact.inscription}
                          </dd>
                        </div>
                      )}
                      {typeof artifact.order === "number" && artifact.order < 999 && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-brand-text/60">Archive Order</dt>
                          <dd className="font-semibold tabular-nums text-right">#{artifact.order}</dd>
                        </div>
                      )}
                    </dl>

                    {!maskAsComingSoon && activeVariant && childSpecimens.length === 0 && (
                      <div className="border border-dashed border-brand-text/30 bg-brand-surface p-4 text-xs text-brand-text/70">
                        No physical specimens have been granted variant imagery for {activeVariant.name} yet.
                      </div>
                    )}

                    {!maskAsComingSoon && childSpecimens.length > 0 && (
                      <div className="space-y-3 pt-1">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-brand-text">
                            {activeVariant
                              ? `Granted Variant Specimens (${childSpecimens.length})`
                              : `Manifested Physical Specimens (${childSpecimens.length})`}
                          </h3>
                          <span className="text-xs text-brand-text/55">Click to inspect</span>
                        </div>
                        <div className="divide-y divide-brand-text/15 border border-brand-text/25 bg-brand-surface">
                          {childSpecimens.map((spec) => {
                            const specState = getVariantAvailabilityState(spec, trackingMap, nowMs);
                            return (
                              <button
                                key={spec.id}
                                type="button"
                                onClick={() => handleSelectSpecimen(spec.id)}
                                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-brand-bg transition-colors cursor-pointer group"
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-bold uppercase text-brand-text group-hover:text-brand-accent transition-colors truncate">
                                    {getSpecimenDisplayTitle(spec)}
                                  </div>
                                  <div className="text-xs text-brand-text/60 truncate tabular-nums">
                                    {[
                                      cleanText(spec.focalLanguage),
                                      cleanText(spec.type),
                                      cleanText(spec.sku),
                                      specState.badgeText,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-sm font-bold tabular-nums text-brand-text">
                                    PKR {spec.price.toLocaleString()}
                                  </span>
                                  <ArrowRight
                                    size={15}
                                    className="text-brand-text/50 group-hover:text-brand-accent group-hover:translate-x-0.5 transition-all"
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : activeSpecimen ? (
                  /* ── Active Specimen Showroom Ledger ── */
                  <div className="space-y-6">
                    {/* Specimen Title, Category, Price & Stock */}
                    <div className="border-b border-brand-text pb-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-brand-text/60">
                        <span>
                          {[
                            cleanText(activeSpecimen.variantCode),
                            cleanText(activeSpecimen.mediumCategory),
                            cleanText(activeSpecimen.type),
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Physical Specimen"}
                        </span>
                        {cleanText(activeSpecimen.sku) && (
                          <span className="tabular-nums">{activeSpecimen.sku}</span>
                        )}
                      </div>

                      <div className="flex items-baseline justify-between gap-4">
                        <div className="min-w-0">
                          {cleanText(activeSpecimen.variantName) && (
                            <span className="block text-[11px] font-bold uppercase tracking-[0.14em] text-brand-accent mb-0.5">
                              {activeSpecimen.variantName}
                            </span>
                          )}
                          <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                            {activeSpecimen.medium}
                          </h2>
                        </div>
                        <span className="text-2xl sm:text-3xl font-bold tabular-nums text-brand-text shrink-0">
                          PKR {activeSpecimen.price.toLocaleString()}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-semibold uppercase tracking-wider tabular-nums ${
                            isSpecimenSoldOut
                              ? "text-brand-warning"
                              : activeAvailability?.isUrgent
                              ? "text-brand-accent"
                              : "text-emerald-700"
                          }`}
                        >
                          {activeAvailability?.headlineText ||
                            (isSpecimenSoldOut ? "Sold Out" : `${activeSpecimen.inventory} in stock`)}
                        </span>
                        {cleanText(activeSpecimen.edition) && (
                          <span className="text-brand-text/65 font-medium">
                            {activeSpecimen.edition}
                          </span>
                        )}
                      </div>

                      {/* Real-time Availability Meter / Countdown Banner */}
                      {activeAvailability && (
                        <div className="border border-brand-text/25 bg-brand-surface px-3.5 py-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                            <span className="font-bold uppercase tracking-wider text-brand-text flex items-center gap-1.5">
                              {activeAvailability.hasReleaseWindow && (
                                <Clock size={12} className="text-brand-accent shrink-0" />
                              )}
                              <span>
                                {activeAvailability.hasReleaseWindow
                                  ? "Timed Release Window"
                                  : "Individual Specimen Allocation"}
                              </span>
                            </span>
                            <span className="tabular-nums text-brand-text/70">
                              {activeAvailability.sublineText}
                            </span>
                          </div>
                          <div className="h-[3px] w-full bg-brand-text/15 overflow-hidden">
                            <div
                              className={`h-full transition-all duration-500 ${
                                !activeAvailability.isPurchasable
                                  ? "bg-brand-text/30"
                                  : activeAvailability.isUrgent
                                  ? "bg-brand-accent"
                                  : "bg-brand-text"
                              }`}
                              style={{ width: `${Math.round(activeAvailability.progressRatio * 100)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Colorways Swatches (Strictly from JSON availableColors / color / colorHex) */}
                    {activeSpecimenColors.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold uppercase tracking-[0.14em] text-brand-text/60">
                            {activeSpecimenColors.length > 1 ? "Colorways" : "Colorway"}
                          </span>
                          {activeColorObj && (
                            <span className="font-semibold text-brand-text">
                              {activeColorObj.name}
                              {activeColorObj.hex ? (
                                <span className="text-brand-text/50 ml-1.5 uppercase tabular-nums">
                                  {activeColorObj.hex}
                                </span>
                              ) : null}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          {activeSpecimenColors.map((col) => {
                            const isActiveColor = activeColorObj?.id === col.id;
                            return (
                              <button
                                key={col.id || col.name}
                                type="button"
                                onClick={() => {
                                  soundManager.playClick(0.05);
                                  setSelectedColorId(col.id);
                                }}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 border text-xs font-medium cursor-pointer transition-colors ${
                                  isActiveColor
                                    ? "border-brand-text bg-brand-surface font-semibold"
                                    : "border-brand-text/25 bg-brand-bg hover:border-brand-text"
                                }`}
                                aria-pressed={isActiveColor}
                              >
                                <span
                                  className="w-3.5 h-3.5 border border-brand-text/40 shrink-0"
                                  style={{ backgroundColor: col.hex || "#1C1C1C" }}
                                  aria-hidden="true"
                                />
                                <span>{col.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Available Sizes / Format (Strictly from JSON availableSizes across all categories) */}
                    {Array.isArray(activeSpecimen.availableSizes) &&
                      activeSpecimen.availableSizes.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold uppercase tracking-[0.14em] text-brand-text/60">
                              Available Sizes / Format
                            </span>
                            <span className="text-brand-text/55 tabular-nums">
                              {activeSpecimen.availableSizes.length}{" "}
                              {activeSpecimen.availableSizes.length === 1 ? "Option" : "Options"}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {activeSpecimen.availableSizes.map((size) => {
                              const active = selectedSizePreview === size;
                              return (
                                <button
                                  key={size}
                                  type="button"
                                  onClick={() => {
                                    soundManager.playClick(0.05);
                                    setSelectedSizePreview(size);
                                  }}
                                  className={`px-3 py-1.5 border text-xs font-semibold transition-colors cursor-pointer ${
                                    active
                                      ? "border-brand-text bg-brand-text text-brand-bg"
                                      : "border-brand-text/30 bg-brand-bg text-brand-text hover:border-brand-text"
                                  }`}
                                >
                                  {size}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    {/* Complete Physical Specification Table (Strictly populated JSON keys) */}
                    {specimenSpecRows.length > 0 && (
                      <div className="border border-brand-text/25 bg-brand-surface">
                        <div className="px-4 py-2.5 border-b border-brand-text/20 flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-[0.14em] text-brand-text">
                            Specimen Specifications
                          </span>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-text/55">
                            {activeSpecimen.medium}
                          </span>
                        </div>
                        <dl className="divide-y divide-brand-text/15 text-xs sm:text-[13px]">
                          {specimenSpecRows.map((row) => (
                            <div
                              key={row.key}
                              className="px-4 py-2.5 grid grid-cols-12 gap-3 items-baseline"
                            >
                              <dt className="col-span-5 text-brand-text/60 font-medium">
                                {row.label}
                              </dt>
                              <dd className="col-span-7 text-brand-text font-semibold text-right break-words">
                                {row.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}

                    {/* Primary Acquisition CTA */}
                    <div className="pt-2 space-y-2.5">
                      <button
                        type="button"
                        onClick={() => handleProceedToAcquire(activeSpecimen.id)}
                        className="w-full py-4 px-6 bg-brand-accent hover:bg-brand-text text-white border border-brand-text shadow-[4px_4px_0px_#050505] transition-colors flex items-center justify-between gap-4 cursor-pointer group"
                      >
                        <div className="text-left">
                          <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-white/85">
                            {activeAvailability?.isUpcoming
                              ? activeAvailability.headlineText
                              : activeAvailability?.isExpired
                              ? "Release Window Closed"
                              : isSpecimenSoldOut
                              ? "View Acquisition Options"
                              : `Acquire ${getSpecimenDisplayTitle(activeSpecimen)}`}
                          </span>
                          <span className="text-lg sm:text-xl font-bold uppercase tracking-wide">
                            {activeAvailability?.isUpcoming
                              ? "Release Upcoming"
                              : activeAvailability?.isExpired
                              ? "Window Concluded"
                              : isSpecimenSoldOut
                              ? "Specimen Allotted"
                              : "Acquire Specimen"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-sm font-bold tabular-nums shrink-0">
                          <span>PKR {activeSpecimen.price.toLocaleString()}</span>
                          <ArrowRight
                            size={18}
                            className="group-hover:translate-x-1 transition-transform"
                          />
                        </div>
                      </button>

                      {setCalculation.specimenCount > 1 && (
                        <button
                          type="button"
                          onClick={handleProceedToSetAcquire}
                          className="w-full py-3 px-4 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text/40 text-xs font-bold uppercase tracking-wider flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <span>
                            Or Acquire Complete Set ({setCalculation.specimenCount} Specimens
                            {setCalculation.hasDiscount
                              ? ` · Save ${setCalculation.discountPercent}%`
                              : ""}
                            )
                          </span>
                          <span className="tabular-nums">
                            PKR {setCalculation.setPrice.toLocaleString()}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="border border-brand-text/25 bg-brand-surface p-8 text-center">
              <p className="text-sm font-semibold uppercase tracking-wider text-brand-text/70">
                No physical specimens currently registered for this artifact.
              </p>
              {isOwner && onAddSpecimen && (
                <button
                  type="button"
                  onClick={() => onAddSpecimen(artifact.id)}
                  className="mt-4 px-4 py-2 bg-brand-text text-brand-bg text-xs font-bold uppercase border border-brand-text cursor-pointer"
                >
                  Add First Specimen
                </button>
              )}
            </div>
          )}
        </section>

        {/* ─── 4. COMPLETE ARTIFACT SET SHOWROOM (FROM ARTIFACT JSON SET PRICING) ─── */}
        {!maskAsComingSoon && setCalculation.specimenCount > 1 && (
          <section
            aria-label="Complete Artifact Set Bundle"
            className="py-8 sm:py-10 border-b border-brand-text/20"
          >
            <div className="border border-brand-text bg-brand-surface p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold uppercase tracking-[0.14em] text-brand-accent">
                  <Package size={14} />
                  <span>Complete Artifact Set</span>
                  {setCalculation.hasDiscount && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{setCalculation.discountPercent}% Set Discount</span>
                    </>
                  )}
                </div>

                <h2 className="text-xl sm:text-2xl font-bold uppercase tracking-tight text-brand-text">
                  {artifact.name} — All {setCalculation.specimenCount} Available Specimens
                </h2>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs sm:text-sm text-brand-text/75">
                  {setCalculation.availableSpecimens.map((spec, idx) => (
                    <React.Fragment key={spec.id}>
                      {idx > 0 && <span aria-hidden="true" className="text-brand-text/30">·</span>}
                      <span>
                        <strong className="text-brand-text">{spec.medium}</strong>{" "}
                        <span className="tabular-nums text-brand-text/60">
                          (PKR {spec.price.toLocaleString()})
                        </span>
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4 lg:shrink-0 border-t lg:border-t-0 pt-4 lg:pt-0 border-brand-text/15">
                <div className="text-left sm:text-right tabular-nums">
                  {setCalculation.hasDiscount && (
                    <div className="text-xs text-brand-text/55 line-through">
                      PKR {setCalculation.individualTotal.toLocaleString()}
                    </div>
                  )}
                  <div className="text-2xl font-bold text-brand-text">
                    PKR {setCalculation.setPrice.toLocaleString()}
                  </div>
                  {setCalculation.hasDiscount && (
                    <div className="text-xs font-semibold text-brand-accent">
                      Save PKR {setCalculation.savings.toLocaleString()}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleProceedToSetAcquire}
                  className="px-6 py-3.5 bg-brand-text hover:bg-brand-accent text-brand-bg hover:text-white text-xs font-bold uppercase tracking-wider border border-brand-text transition-colors inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                  <span>Acquire Complete Set</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ─── 5. MANIFESTED SPECIMENS COMPARISON MATRIX ─── */}
        {!maskAsComingSoon && childSpecimens.length > 1 && (
          <section
            aria-label="Specimens Comparison Matrix"
            className="py-8 sm:py-10 border-b border-brand-text/20"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
              <h2 className="text-lg sm:text-xl font-bold uppercase tracking-tight text-brand-text">
                All Manifested Specimens
              </h2>
              <span className="text-xs text-brand-text/55">
                Side-by-side specification index across {childSpecimens.length} specimens
              </span>
            </div>

            <div className="overflow-x-auto border border-brand-text/25 bg-brand-surface">
              <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-brand-text/25 bg-brand-bg text-[11px] font-bold uppercase tracking-wider text-brand-text/65">
                    <th className="py-3 px-4">Specimen</th>
                    <th className="py-3 px-4">SKU</th>
                    {matrixHasType && <th className="py-3 px-4">Type</th>}
                    {matrixHasMaterial && <th className="py-3 px-4">Material & Weight</th>}
                    {matrixHasFitOrDim && <th className="py-3 px-4">Fit / Format</th>}
                    {matrixHasPrint && <th className="py-3 px-4">Print & Finish</th>}
                    <th className="py-3 px-4">Stock</th>
                    <th className="py-3 px-4 text-right">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-text/15">
                  {childSpecimens.map((spec) => {
                    const isCurrent = !isViewingArtwork && spec.id === activeSpecimen?.id;
                    const specState = getVariantAvailabilityState(spec, trackingMap, nowMs);
                    const sold = !specState.isPurchasable;
                    const matWeight = [cleanText(spec.material), cleanText(spec.weight)]
                      .filter(Boolean)
                      .join(" · ");
                    const fitDim = [cleanText(spec.fit), cleanText(spec.dimensions), cleanText(spec.capacity)]
                      .filter(Boolean)
                      .join(" · ");
                    const printFinish = [cleanText(spec.printMethod), cleanText(spec.finish)]
                      .filter(Boolean)
                      .join(" · ");

                    return (
                      <tr
                        key={spec.id}
                        onClick={() => handleSelectSpecimen(spec.id, true)}
                        className={`cursor-pointer transition-colors ${
                          isCurrent ? "bg-brand-bg font-semibold" : "hover:bg-brand-bg/70"
                        }`}
                      >
                        <td className="py-3.5 px-4 font-bold text-brand-text whitespace-nowrap">
                          <span className={isCurrent ? "text-brand-accent" : undefined}>
                            {getSpecimenDisplayTitle(spec)}
                          </span>
                          {cleanText(spec.focalLanguage) && (
                            <span className="block text-[10px] font-normal text-brand-text/55">
                              {spec.focalLanguage}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-brand-text/75 whitespace-nowrap">
                          {cleanText(spec.sku) || "—"}
                        </td>
                        {matrixHasType && (
                          <td className="py-3.5 px-4 text-brand-text/80">{cleanText(spec.type) || "—"}</td>
                        )}
                        {matrixHasMaterial && (
                          <td className="py-3.5 px-4 text-brand-text/80">{matWeight || "—"}</td>
                        )}
                        {matrixHasFitOrDim && (
                          <td className="py-3.5 px-4 text-brand-text/80">{fitDim || "—"}</td>
                        )}
                        {matrixHasPrint && (
                          <td className="py-3.5 px-4 text-brand-text/80">{printFinish || "—"}</td>
                        )}
                        <td className="py-3.5 px-4 tabular-nums whitespace-nowrap">
                          <span
                            className={
                              sold
                                ? "text-brand-warning"
                                : specState.isUrgent
                                ? "text-brand-accent font-semibold"
                                : "text-emerald-700"
                            }
                          >
                            {specState.badgeText || `${specState.remainingQuantity} in stock`}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold tabular-nums whitespace-nowrap">
                          PKR {spec.price.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ─── 6. CONCEPTUAL NARRATIVE & SYMBOLIC PILLARS (STRICTLY CONDITIONAL ON JSON DATA) ─── */}
        {(narrativeEntries.length > 0 || activePillars.length > 0) && (
          <section aria-label="Artifact Narrative and Pillars" className="py-8 sm:py-12 space-y-10">
            {narrativeEntries.length > 0 && (
              <div className="space-y-5">
                <h2 className="text-lg sm:text-xl font-bold uppercase tracking-tight text-brand-text">
                  Artifact Thesis & Overview
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {narrativeEntries.map((entry) => (
                    <div
                      key={entry.label}
                      className="border border-brand-text/20 bg-brand-surface p-5 space-y-2"
                    >
                      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-accent block">
                        {entry.label}
                      </span>
                      <p className="text-sm sm:text-base text-brand-text leading-relaxed max-w-prose">
                        {entry.text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activePillars.length > 0 && (
              <div className="space-y-5">
                <div className="border-b border-brand-text/20 pb-3">
                  <span className="text-xs font-bold uppercase tracking-[0.14em] text-brand-accent block mb-1">
                    Conceptual Architecture
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold uppercase tracking-tight text-brand-text">
                    Symbolic Pillars of {artifact.name}
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {activePillars.map((pillar) => (
                    <div
                      key={pillar.num}
                      className="border border-brand-text/25 bg-brand-surface p-5 space-y-2"
                    >
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-brand-accent tabular-nums">
                        <span>Pillar {pillar.num}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-brand-text/70">{pillar.title}</span>
                      </div>
                      <p className="text-sm sm:text-[15px] text-brand-text leading-relaxed max-w-prose">
                        {pillar.body}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Fullscreen Image Lightbox Modal */}
      {showFullscreenImage && (
        <div
          className="fixed inset-0 z-[100] bg-black/95 flex flex-col items-center justify-center p-4"
          onClick={() => setShowFullscreenImage(false)}
        >
          <button
            type="button"
            onClick={() => setShowFullscreenImage(false)}
            className="absolute top-4 right-4 p-2 text-white hover:text-brand-accent transition-colors z-30 cursor-pointer"
            aria-label="Close fullscreen viewer"
          >
            <X size={24} />
          </button>

          {displayImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick(0.08);
                  setActiveImageIndex((prev) => (prev === 0 ? displayImages.length - 1 : prev - 1));
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-2.5 bg-white/10 hover:bg-brand-accent text-white transition-colors z-30 cursor-pointer"
                aria-label="Previous fullscreen image"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick(0.08);
                  setActiveImageIndex((prev) => (prev === displayImages.length - 1 ? 0 : prev + 1));
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-2.5 bg-white/10 hover:bg-brand-accent text-white transition-colors z-30 cursor-pointer"
                aria-label="Next fullscreen image"
              >
                <ChevronRight size={20} />
              </button>
            </>
          )}

          <div
            className="relative max-h-[85vh] max-w-[90vw] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={currentImageUrl}
              alt={artifact.name}
              referrerPolicy="no-referrer"
              className="max-h-[85vh] max-w-[90vw] object-contain"
            />
            {showCentralWatermark && (
              <ArtifactWatermark
                artifactName={artifact.name}
                artifactId={artifact.artifactId}
                collectionName={artifact.collectionName}
                variant="full"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
