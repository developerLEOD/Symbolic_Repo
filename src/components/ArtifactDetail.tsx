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
  ChevronDown,
  Share2,
  Maximize2,
  Package,
  Clock,
  Ruler,
  ShoppingBag,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Artifact, Specimen, CartItem } from "../types";
import {
  calculateArtifactSetPrice,
  isArtifactComingSoon,
  formatArtifactSequenceLabel,
} from "../lib/artifactService";
import { resolveDirectSpecimenCartItem } from "../lib/possessionHelper";
import { soundManager } from "../lib/soundEffects";
import { useAuth } from "../lib/AuthContext";
import { motion } from "motion/react";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import SizeGuideModal from "./SizeGuideModal";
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
import { getMiniStackFrameSize, useImageDimensions } from "../lib/artifactFrameSizing";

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
  onAddToCart,
  onOpenLedger,
  onEditArtifact,
  onAddSpecimen,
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
  const [setWearableSize, setSetWearableSize] = useState<string>("L");
  const [addedSet, setAddedSet] = useState(false);
  const [addedSpecimen, setAddedSpecimen] = useState(false);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [showFullscreenImage, setShowFullscreenImage] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showAllSpecs, setShowAllSpecs] = useState(false);
  const [showRegistryLedger, setShowRegistryLedger] = useState(false);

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

  const observedStackUrls = useMemo(
    () => [
      artifact.graphic,
      ...artifactVariants.map((v) => v.thumbnail),
      ...childSpecimens.map((s) => s.images?.[0] || s.thumbnailImage),
    ],
    [artifact.graphic, artifactVariants, childSpecimens]
  );
  const { getDimensions: getStackDimensions, handleImageLoad: handleStackImageLoad } =
    useImageDimensions(observedStackUrls);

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

  const syncInspectionUrl = (specId?: string | null, varId?: string | null) => {
    const artKey = artifact.artifactId || artifact.id;
    const params = new URLSearchParams();
    if (specId && specId !== "central_artwork") params.set("specimen", specId);
    if (varId) params.set("variant", varId);
    const q = params.toString();

    const matchedSpec =
      specId && specId !== "central_artwork"
        ? childSpecimens.find((s) => s.id === specId) ||
          rawChildSpecimens.find((s) => s.id === specId)
        : null;
    const matchedVar = varId
      ? artifactVariants.find((v) => v.id === varId)
      : null;

    const transitionLabel = matchedSpec?.medium
      ? matchedSpec.medium
      : specId === "central_artwork"
        ? matchedVar?.name || "Central Artwork"
        : matchedVar?.name || undefined;

    navigate(q ? `/artifact/${artKey}?${q}` : `/artifact/${artKey}`, {
      replace: true,
      state: transitionLabel ? { transitionLabel } : undefined,
    });
  };

  const setBlockedSpecimen = setCalculation.availableSpecimens.find(
    (s) => !getVariantAvailabilityState(s, trackingMap, nowMs).isPurchasable
  );
  const isSetPurchasable = setCalculation.availableSpecimens.length > 0 && !setBlockedSpecimen;

  const handleProceedToAcquire = (specimenId?: string) => {
    const targetSpecimenId = specimenId || activeSpecimen?.id || childSpecimens[0]?.id;
    const { cartItem } = resolveDirectSpecimenCartItem({
      artifact,
      specimens,
      specimenId: targetSpecimenId,
      variantId: activeVariant?.id,
      selectedSize: selectedSizePreview,
      selectedColorId,
      quantity: 1,
      trackingMap,
      isOwner,
    });

    if (!cartItem) return;
    soundManager.playAcquire(0.28);
    if (onAddToCart) {
      onAddToCart(cartItem);
      setAddedSpecimen(true);
      setTimeout(() => setAddedSpecimen(false), 2400);
      if (onOpenLedger) {
        onOpenLedger();
      }
    }
  };

  const handleProceedToSetAcquire = () => {
    if (!isSetPurchasable || setCalculation.availableSpecimens.length === 0) return;
    soundManager.playClick();
    if (onAddToCart) {
      const includedSpecimens = setCalculation.availableSpecimens.map((spec) => ({
        specimenId: spec.id,
        medium: spec.medium,
        price: spec.price,
        size:
          spec.mediumCategory === "wear" || spec.availableSizes?.includes(setWearableSize)
            ? setWearableSize
            : spec.availableSizes?.[0] || "Standard",
        color: spec.color || spec.availableColors?.[0]?.name || "Standard",
      }));

      const cartItem: CartItem = {
        id: `set_${artifact.id}_${setWearableSize}_${Date.now()}`,
        productId: `set_${artifact.id}`,
        artifactId: artifact.id,
        name: `${artifact.name} — COMPLETE ARTIFACT SET (${setCalculation.specimenCount} SPECIMENS)`,
        price: setCalculation.setPrice,
        quantity: 1,
        image:
          artifact.graphic ||
          setCalculation.availableSpecimens[0]?.images?.[0] ||
          "/Logo_NoName.jpg",
        categoryLabel: "COMPLETE SET",
        isSetBundle: true,
        includedSpecimens,
        options: {
          Edition: "Complete Physical Series",
          "Wearable Size": setWearableSize,
          "Total Specimens": `${setCalculation.specimenCount} Pieces`,
        },
      };

      onAddToCart(cartItem);
      setAddedSet(true);
      setTimeout(() => setAddedSet(false), 3000);
      if (onOpenLedger) {
        onOpenLedger();
      }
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
    syncInspectionUrl(specId, activeVariant?.id);
    if (scrollIntoStage && stageRef.current) {
      stageRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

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

  const matrixHasType = childSpecimens.some((s) => cleanText(s.type));
  const matrixHasMaterial = childSpecimens.some((s) => cleanText(s.material) || cleanText(s.weight));
  const matrixHasFitOrDim = childSpecimens.some(
    (s) => cleanText(s.fit) || cleanText(s.dimensions) || cleanText(s.capacity)
  );
  const matrixHasPrint = childSpecimens.some((s) => cleanText(s.printMethod) || cleanText(s.finish));

  const currentImageUrl = displayImages[activeImageIndex] || artifact.graphic || "/Logo_NoName.jpg";
  const showCentralWatermark =
    !maskAsComingSoon && (isViewingArtwork || currentImageUrl === artifact.graphic);
  const primaryInscription = cleanText(activeVariant?.inscription || artifact.inscription);

  return (
    <div className="w-full min-h-screen bg-brand-bg text-brand-text selection:bg-brand-accent selection:text-white pb-24">
      {/* Compact Sticky Exhibition Utility Bar */}
      <div className="sticky top-14 sm:top-16 z-40 bg-brand-bg/95 backdrop-blur-md border-b border-brand-text/20 px-4 sm:px-8 lg:px-12 xl:px-16 py-2.5">
        <div className="w-full max-w-none flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundManager.playClick();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
            >
              <ArrowLeft size={13} />
              <span>Archive</span>
            </button>

            <nav aria-label="Breadcrumb" className="hidden md:flex items-center gap-2 text-xs text-brand-text/55 truncate">
              {cleanText(artifact.collectionName) && (
                <>
                  <span className="truncate uppercase tracking-wider text-[11px]">{artifact.collectionName}</span>
                  <span aria-hidden="true">/</span>
                </>
              )}
              <span className="text-brand-text font-bold uppercase tracking-wider text-[11px] truncate">
                {artifact.name}
              </span>
              {activeVariant && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="text-brand-text/80 font-bold uppercase tracking-wider text-[11px] truncate">
                    {activeVariant.code || activeVariant.name}
                  </span>
                </>
              )}
              {activeSpecimen && !isViewingArtwork && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="text-brand-accent font-bold uppercase tracking-wider text-[11px] truncate">
                    {activeSpecimen.medium}
                  </span>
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
                    className="px-2.5 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit3 size={12} />
                    <span className="hidden sm:inline">Edit Artifact</span>
                  </button>
                )}
                {onAddSpecimen && (
                  <button
                    type="button"
                    onClick={() => onAddSpecimen(artifact.id)}
                    className="px-2.5 py-1.5 bg-brand-accent hover:bg-brand-text text-white border border-brand-text text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={12} />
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
              {copiedLink ? <Check size={14} className="text-emerald-700" /> : <Share2 size={14} />}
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
              <X size={14} />
            </button>
          </div>
        </div>
      </div>

      <main className="w-full max-w-none px-3 sm:px-8 lg:px-12 xl:px-16 pt-3 sm:pt-8">
        {/* ─── 1. IMMEDIATE ABOVE-THE-FOLD ASYMMETRIC CURATORIAL STAGE & ACTION DOSSIER ─── */}
        <section ref={stageRef} aria-label="Artifact Exhibition Stage" className="pb-6 sm:pb-10 border-b-2 border-brand-text">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-8 xl:gap-12 items-start">
            {/* LEFT STAGE (6 Cols · Sticky on Desktop): Hero Canvas + Multi-Angle + Showroom Catalogue Strip */}
            <div className="lg:col-span-6 lg:sticky lg:top-24 space-y-3 sm:space-y-5">
              {/* Primary Framed Canvas — Single Sculptural Neo-Brutalist Elevation */}
              <div className="relative">
                {/* Tactile stacked back-layer peek ONLY when variants exist & viewing central/variant graphic */}
                {!maskAsComingSoon && isViewingArtwork && artifactVariants.length > 0 && (
                  <div
                    aria-hidden="true"
                    className="hidden sm:block absolute inset-0 translate-x-2.5 translate-y-2.5 border-2 border-brand-text bg-brand-surface pointer-events-none"
                  />
                )}

                <div
                  data-preview-canvas="true"
                  data-specimen-preview="true"
                  className={`relative aspect-square sm:aspect-[4/5] ${
                    maskAsComingSoon ? "bg-white" : "bg-brand-surface neo-stripe-subtle"
                  } border-2 border-brand-text shadow-[6px_6px_0px_#050505] sm:shadow-[8px_8px_0px_#050505] flex items-center justify-center overflow-hidden`}
                >
                  {maskAsComingSoon ? (
                    <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} variant="detail" />
                  ) : (
                    <>
                      <motion.img
                        key={
                          isViewingArtwork
                            ? `artwork_${activeVariant?.id || "main"}_${activeImageIndex}`
                            : `${activeSpecimen?.id || "spec"}_${activeVariant?.id || "main"}_${activeImageIndex}`
                        }
                        src={currentImageUrl}
                        alt={
                          isViewingArtwork
                            ? `${artifact.name} — ${activeVariant ? activeVariant.name : "Central Artwork"}`
                            : `${artifact.name} ${activeSpecimen?.medium || ""}`
                        }
                        referrerPolicy="no-referrer"
                        initial={{ opacity: 0.72, scale: 0.97 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.22 }}
                        className="w-full h-full object-contain p-3.5 sm:p-8 relative z-[1]"
                      />

                      {showCentralWatermark && (
                        <ArtifactWatermark
                          artifactName={artifact.name}
                          artifactId={artifact.artifactId}
                          collectionName={artifact.collectionName}
                          variant="full"
                        />
                      )}

                      {/* Top Exhibition Placard */}
                      <div className="absolute top-3.5 left-3.5 z-20 flex items-center gap-2 bg-brand-text text-brand-bg px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em]">
                        <span className="text-brand-accent tabular-nums">
                          {isViewingArtwork
                            ? activeVariant
                              ? activeVariant.code || "VAR"
                              : "00"
                            : cleanText(activeSpecimen?.variantCode) ||
                              String(
                                Math.max(
                                  1,
                                  childSpecimens.findIndex((s) => s.id === activeSpecimen?.id) + 1
                                )
                              ).padStart(2, "0")}
                        </span>
                        <span aria-hidden="true" className="text-brand-bg/35">·</span>
                        <span className="truncate max-w-[200px] sm:max-w-[260px]">
                          {isViewingArtwork
                            ? activeVariant
                              ? activeVariant.name
                              : "Central Graphic"
                            : activeSpecimen
                            ? `${activeSpecimen.medium}${activeSpecimen.sku ? ` · ${activeSpecimen.sku}` : ""}`
                            : ""}
                        </span>
                      </div>

                      <div className="absolute top-3.5 right-3.5 z-20 flex items-center gap-1.5">
                        {displayImages.length > 1 && (
                          <span className="bg-brand-bg border border-brand-text px-2.5 py-1.5 text-[11px] font-bold tabular-nums text-brand-text">
                            {activeImageIndex + 1}/{displayImages.length}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowFullscreenImage(true)}
                          className="p-2 bg-brand-bg hover:bg-brand-accent text-brand-text hover:text-white border border-brand-text transition-colors cursor-pointer"
                          title="Inspect full resolution"
                          aria-label="Open fullscreen viewer"
                        >
                          <Maximize2 size={14} />
                        </button>
                      </div>

                      {displayImages.length > 1 && (
                        <div className="absolute inset-x-3.5 top-1/2 -translate-y-1/2 flex items-center justify-between pointer-events-none z-20">
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.08);
                              setActiveImageIndex((prev) =>
                                prev === 0 ? displayImages.length - 1 : prev - 1
                              );
                            }}
                            aria-label="Previous image"
                            className="pointer-events-auto p-2.5 bg-brand-bg/95 hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text cursor-pointer transition-colors"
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
                            className="pointer-events-auto p-2.5 bg-brand-bg/95 hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text cursor-pointer transition-colors"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Multi-Angle Contact Strip */}
              {!maskAsComingSoon && displayImages.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {displayImages.map((img, i) => (
                    <button
                      key={`${img}-${i}`}
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.06);
                        setActiveImageIndex(i);
                      }}
                      className={`w-14 h-16 sm:w-16 sm:h-18 shrink-0 border-2 bg-brand-surface p-1 transition-all cursor-pointer relative ${
                        activeImageIndex === i
                          ? "border-brand-accent shadow-[3px_3px_0px_#ff4500]"
                          : "border-brand-text/30 hover:border-brand-text"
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

              {/* SHOWROOM CATALOGUE — Horizontal Rail on Mobile, Grid on Desktop */}
              {!maskAsComingSoon &&
                (childSpecimens.length > 0 || cleanText(artifact.graphic) || activeVariant) && (
                  <div className="pt-1 sm:pt-2">
                    <div className="flex items-baseline justify-between gap-3 border-b border-brand-text/30 sm:border-b-2 sm:border-brand-text pb-1.5 sm:pb-2 mb-2.5 sm:mb-3">
                      <div className="flex items-baseline gap-2.5">
                        <h2 className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                          Showroom Catalogue
                        </h2>
                        <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-brand-accent tabular-nums">
                          {String(
                            childSpecimens.length + (activeVariant?.thumbnail || artifact.graphic ? 1 : 0)
                          ).padStart(2, "0")}{" "}
                          Exhibits
                        </span>
                      </div>
                      <span className="hidden sm:inline text-[11px] text-brand-text/55 truncate">
                        {activeVariant ? `Granted in ${activeVariant.name}` : "Select specimen or artwork"}
                      </span>
                    </div>

                    {/* Mobile (< 640px): Frameless Rotated Stacked Horizontal Specimen Rail */}
                    <div className="w-full flex sm:hidden overflow-x-auto hide-scrollbar py-3.5 px-2 snap-x">
                      <div className="mx-auto inline-flex items-center shrink-0">
                      {(() => {
                        const stackOffsets = [
                          { y: -3, rotate: -4.2 },
                          { y: 4, rotate: 3.1 },
                          { y: -2, rotate: -2.6 },
                          { y: 5, rotate: 4.4 },
                          { y: -4, rotate: -3.5 },
                          { y: 3, rotate: 2.4 },
                        ];
                        const hasArtThumb = Boolean(activeVariant?.thumbnail || artifact.graphic);
                        const artThumbUrl = activeVariant?.thumbnail || artifact.graphic || "/Logo_NoName.jpg";
                        const artFrame = getMiniStackFrameSize(getStackDimensions(artThumbUrl), "mobile");
                        return (
                          <>
                            {hasArtThumb && (
                              <button
                                type="button"
                                onClick={() => handleSelectSpecimen("central_artwork")}
                                style={{
                                  transform: isViewingArtwork
                                    ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                    : `translateY(${stackOffsets[0].y}px) rotate(${stackOffsets[0].rotate}deg)`,
                                  zIndex: isViewingArtwork ? 40 : 10,
                                }}
                                className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0 focus:outline-none"
                              >
                                <img
                                  src={artThumbUrl}
                                  alt={activeVariant ? `${artifact.name} — ${activeVariant.name}` : artifact.name}
                                  referrerPolicy="no-referrer"
                                  onLoad={handleStackImageLoad(artThumbUrl)}
                                  style={{
                                    width: `${artFrame.width}px`,
                                    height: `${artFrame.height}px`,
                                  }}
                                  className={`block object-cover border-[1.5px] transition-all ${
                                    isViewingArtwork
                                      ? "border-brand-accent shadow-[4px_4px_0px_#ff4500]"
                                      : "border-brand-text shadow-[3px_3px_0px_#050505]"
                                  }`}
                                  loading="lazy"
                                />
                                <span
                                  className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505] truncate max-w-[84px] ${
                                    isViewingArtwork
                                      ? "bg-brand-accent text-white"
                                      : "bg-brand-text text-brand-bg"
                                  }`}
                                >
                                  {activeVariant ? activeVariant.name : "Artwork"}
                                </span>
                              </button>
                            )}

                            {childSpecimens.map((spec, idx) => {
                              const isSelected = !isViewingArtwork && spec.id === activeSpecimen?.id;
                              const specImg =
                                spec.images?.[0] || spec.thumbnailImage || artifact.graphic || "/Logo_NoName.jpg";
                              const specFrame = getMiniStackFrameSize(getStackDimensions(specImg), "mobile");
                              const offIdx = hasArtThumb ? idx + 1 : idx;
                              const off = stackOffsets[offIdx % stackOffsets.length];

                              return (
                                <button
                                  key={`mob-cat-${spec.id}`}
                                  type="button"
                                  onClick={() => handleSelectSpecimen(spec.id)}
                                  style={{
                                    marginLeft: offIdx === 0 ? "0px" : "-14px",
                                    transform: isSelected
                                      ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                      : `translateY(${off.y}px) rotate(${off.rotate}deg)`,
                                    zIndex: isSelected ? 40 : 10 + offIdx,
                                  }}
                                  className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0 focus:outline-none"
                                >
                                  <img
                                    src={specImg}
                                    alt={getSpecimenDisplayTitle(spec)}
                                    referrerPolicy="no-referrer"
                                    onLoad={handleStackImageLoad(specImg)}
                                    style={{
                                      width: `${specFrame.width}px`,
                                      height: `${specFrame.height}px`,
                                    }}
                                    className={`block object-cover border-[1.5px] transition-all ${
                                      isSelected
                                        ? "border-brand-accent shadow-[4px_4px_0px_#ff4500]"
                                        : "border-brand-text shadow-[3px_3px_0px_#050505]"
                                    }`}
                                    loading="lazy"
                                  />
                                  <span
                                    className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505] truncate max-w-[84px] ${
                                      isSelected
                                        ? "bg-brand-accent text-white"
                                        : "bg-brand-text text-brand-bg"
                                    }`}
                                  >
                                    {getSpecimenDisplayTitle(spec)}
                                  </span>
                                </button>
                              );
                            })}
                          </>
                        );
                      })()}
                      </div>
                    </div>

                    {/* Desktop (>= 640px): Structured Architectural Grid */}
                    <div className="hidden sm:grid sm:grid-cols-4 gap-2">
                      {/* Exhibit 00: Central / Variant Graphic */}
                      {(activeVariant?.thumbnail || artifact.graphic) && (
                        <button
                          type="button"
                          onClick={() => handleSelectSpecimen("central_artwork")}
                          onMouseEnter={() => soundManager.playHover(0.02)}
                          className={`group text-left transition-all cursor-pointer flex flex-col border ${
                            isViewingArtwork
                              ? "border-brand-text bg-brand-text text-brand-bg shadow-[3px_3px_0px_#ff4500]"
                              : "border-brand-text/25 bg-brand-surface/70 hover:border-brand-text text-brand-text"
                          }`}
                        >
                          <div className="relative aspect-square w-full bg-brand-bg overflow-hidden flex items-center justify-center">
                            <img
                              src={activeVariant?.thumbnail || artifact.graphic}
                              alt={activeVariant ? `${artifact.name} — ${activeVariant.name}` : artifact.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform duration-200 select-none pointer-events-none"
                              loading="lazy"
                            />
                            <ArtifactWatermark variant="badge" />
                            <span
                              className={`absolute bottom-0 left-0 px-1.5 py-0.5 text-[10px] font-bold uppercase tabular-nums ${
                                isViewingArtwork
                                  ? "bg-brand-accent text-white"
                                  : "bg-brand-text text-brand-bg"
                              }`}
                            >
                              {activeVariant ? activeVariant.code || "VAR" : "00"}
                            </span>
                          </div>
                          <div className="px-2 py-1.5 flex flex-col justify-between flex-1 min-w-0">
                            <span className="text-[11px] font-bold uppercase leading-tight truncate block">
                              {activeVariant ? activeVariant.name : "Artwork"}
                            </span>
                            <span
                              className={`text-[10px] uppercase tracking-wider truncate mt-0.5 ${
                                isViewingArtwork ? "text-brand-bg/70" : "text-brand-text/55"
                              }`}
                            >
                              Master
                            </span>
                          </div>
                        </button>
                      )}

                      {/* Specimen Plates */}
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
                            className={`group text-left transition-all cursor-pointer flex flex-col border ${
                              isSelected
                                ? "border-brand-text bg-brand-text text-brand-bg shadow-[3px_3px_0px_#ff4500]"
                                : "border-brand-text/25 bg-brand-surface/70 hover:border-brand-text text-brand-text"
                            }`}
                          >
                            <div className="relative aspect-square w-full bg-brand-bg overflow-hidden flex items-center justify-center">
                              <img
                                src={specImg}
                                alt={getSpecimenDisplayTitle(spec)}
                                referrerPolicy="no-referrer"
                                className={`w-full h-full object-contain p-2 group-hover:scale-105 transition-transform duration-200 select-none pointer-events-none ${
                                  isSold ? "opacity-55 grayscale-[40%]" : ""
                                }`}
                                loading="lazy"
                              />
                              <span
                                className={`absolute bottom-0 left-0 px-1.5 py-0.5 text-[10px] font-bold uppercase tabular-nums ${
                                  isSelected
                                    ? "bg-brand-accent text-white"
                                    : "bg-brand-text text-brand-bg"
                                }`}
                              >
                                {cleanText(spec.variantCode) || String(idx + 1).padStart(2, "0")}
                              </span>
                            </div>

                            <div className="px-2 py-1.5 flex flex-col justify-between flex-1 min-w-0">
                              <span className="text-[11px] font-bold uppercase leading-tight truncate block">
                                {getSpecimenDisplayTitle(spec)}
                              </span>
                              <span
                                className={`text-[10px] font-semibold tabular-nums truncate mt-0.5 ${
                                  isSold
                                    ? "text-brand-warning"
                                    : isSelected
                                    ? "text-brand-accent"
                                    : "text-brand-text/65"
                                }`}
                              >
                                {specState.isExpired
                                  ? "Closed"
                                  : specState.isUpcoming
                                  ? "Upcoming"
                                  : specState.isSoldOut
                                  ? "Sold Out"
                                  : `PKR ${spec.price.toLocaleString()}`}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
            </div>

            {/* RIGHT ACTION & SPECIFICATION DOSSIER (6 Cols): Compact Title + Configurator + Acquire CTA + Collapsible Specs */}
            <div className="lg:col-span-6 space-y-4 sm:space-y-6">
              {/* Compact Architectural Title Block + Inline Typographic Inscription */}
              <header className="space-y-2 sm:space-y-3 pb-3 sm:pb-4 border-b-2 border-brand-text">
                {artifactMetadataLine.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-xs font-bold uppercase tracking-[0.14em] text-brand-text/60">
                    {artifactMetadataLine.map((item, idx) => (
                      <React.Fragment key={`${item}-${idx}`}>
                        {idx > 0 && <span aria-hidden="true" className="text-brand-text/25">·</span>}
                        <span className={idx === 0 ? "text-brand-accent" : undefined}>{item}</span>
                      </React.Fragment>
                    ))}
                  </div>
                )}

                <div className="flex items-baseline justify-between gap-x-4 gap-y-1">
                  <h1 className="text-2xl sm:text-4xl xl:text-5xl font-bold uppercase tracking-[-0.03em] text-brand-text leading-[0.95]">
                    {artifact.name}
                  </h1>

                  {primaryInscription && (
                    <span
                      className="text-2xl sm:text-4xl xl:text-5xl font-bold text-brand-accent leading-none shrink-0"
                      dir="rtl"
                      title="Arabic Inscription"
                    >
                      {primaryInscription}
                    </span>
                  )}
                </div>

                {cleanText(artifact.symbolicTagline) && (
                  <p className="text-xs sm:text-base font-semibold text-brand-text/85 leading-snug max-w-prose line-clamp-2 sm:line-clamp-none">
                    {artifact.symbolicTagline}
                  </p>
                )}

                {cleanText(artifact.shortDescription) &&
                  cleanText(artifact.shortDescription) !== cleanText(artifact.symbolicTagline) && (
                    <p className="hidden sm:block text-sm text-brand-text/75 leading-relaxed max-w-prose">
                      {artifact.shortDescription}
                    </p>
                  )}

                {/* Compact Inline Classification & Archive Tally */}
                {((Array.isArray(artifact.tags) && artifact.tags.length > 0) ||
                  (!maskAsComingSoon && childSpecimens.length > 0)) && (
                  <div className="pt-2 border-t border-brand-text/15 flex flex-wrap items-center justify-between gap-2 text-[10.5px] sm:text-xs">
                    {Array.isArray(artifact.tags) && artifact.tags.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-brand-text/75">
                        {artifact.tags.slice(0, 4).map((tag, idx) => (
                          <React.Fragment key={`${tag}-${idx}`}>
                            {idx > 0 && <span aria-hidden="true" className="text-brand-text/25">/</span>}
                            <span className="font-semibold text-brand-text uppercase">{tag}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    ) : (
                      <div />
                    )}

                    {!maskAsComingSoon && childSpecimens.length > 0 && (
                      <div className="flex items-center gap-2.5 tabular-nums font-semibold">
                        <span className="text-brand-text/75">
                          <strong className="text-brand-text">{childSpecimens.length}</strong>{" "}
                          {childSpecimens.length === 1 ? "Specimen" : "Specimens"}
                        </span>
                        {setCalculation.specimenCount > 1 && setCalculation.hasDiscount && (
                          <span className="text-brand-accent font-bold">
                            Full Set · {setCalculation.discountPercent}% Off
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {maskAsComingSoon && (
                  <div className="mt-2 border-t border-brand-text/20 pt-3 flex flex-col gap-1.5">
                    <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-accent">
                      <Clock size={14} className="shrink-0" />
                      <span>
                        {artifactSequenceLabel}
                        {cleanText(artifact.launchDate) ? ` · ${artifact.launchDate}` : ""}
                      </span>
                    </div>
                    {cleanText(artifact.launchAnnouncement) && (
                      <p className="text-sm text-brand-text/80">{artifact.launchAnnouncement}</p>
                    )}
                  </div>
                )}
              </header>

              {/* ARTIFACT EDITIONS & VARIANTS — Horizontal Preview Rail on Mobile, Layered Folio Grid on Desktop */}
              {!maskAsComingSoon && artifactVariants.length > 0 && (
                <section aria-label="Artifact Editions and Variants" className="space-y-2.5 sm:space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                      Editions &amp; Variants ({String(artifactVariants.length + 1).padStart(2, "0")})
                    </h2>
                    <span className="hidden sm:inline text-[11px] text-brand-text/55">
                      Each edition curates its granted specimens
                    </span>
                  </div>

                  {/* Mobile (< 640px): Frameless Rotated Stacked Variant Rail */}
                  <div className="w-full flex sm:hidden overflow-x-auto hide-scrollbar py-3.5 px-2 snap-x">
                    <div className="mx-auto inline-flex items-center shrink-0">
                    {(() => {
                      const stackOffsets = [
                        { y: -3, rotate: -4.2 },
                        { y: 4, rotate: 3.1 },
                        { y: -2, rotate: -2.6 },
                        { y: 5, rotate: 4.4 },
                        { y: -4, rotate: -3.5 },
                      ];
                      const isMainActive = !activeVariant;
                      const mainImgUrl = artifact.graphic || "/Logo_NoName.jpg";
                      const mainFrame = getMiniStackFrameSize(getStackDimensions(mainImgUrl), "mobile");
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playToggle(0.06);
                              setActiveVariantId(null);
                              setActiveSpecimenId("central_artwork");
                              syncInspectionUrl("central_artwork", null);
                            }}
                            style={{
                              transform: isMainActive
                                ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                : `translateY(${stackOffsets[0].y}px) rotate(${stackOffsets[0].rotate}deg)`,
                              zIndex: isMainActive ? 40 : 10,
                            }}
                            className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0 focus:outline-none"
                          >
                            <img
                              src={mainImgUrl}
                              alt={`${artifact.name} Main Edition`}
                              referrerPolicy="no-referrer"
                              onLoad={handleStackImageLoad(mainImgUrl)}
                              style={{
                                width: `${mainFrame.width}px`,
                                height: `${mainFrame.height}px`,
                              }}
                              className={`block object-cover border-[1.5px] transition-all ${
                                isMainActive
                                  ? "border-brand-accent shadow-[4px_4px_0px_#ff4500]"
                                  : "border-brand-text shadow-[3px_3px_0px_#050505]"
                              }`}
                            />
                            <span
                              className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505] truncate max-w-[82px] ${
                                isMainActive
                                  ? "bg-brand-accent text-white"
                                  : "bg-brand-text text-brand-bg"
                              }`}
                            >
                              MAIN
                            </span>
                          </button>

                          {artifactVariants.map((variant, vIdx) => {
                            const isSelectedVar = activeVariant?.id === variant.id;
                            const offset = stackOffsets[(vIdx + 1) % stackOffsets.length];
                            const varImgUrl = variant.thumbnail || artifact.graphic || "/Logo_NoName.jpg";
                            const varFrame = getMiniStackFrameSize(getStackDimensions(varImgUrl), "mobile");
                            return (
                              <button
                                key={`mob-var-${variant.id}`}
                                type="button"
                                onClick={() => {
                                  soundManager.playToggle(0.08);
                                  setActiveVariantId(variant.id);
                                  setActiveSpecimenId("central_artwork");
                                  setActiveImageIndex(0);
                                  syncInspectionUrl("central_artwork", variant.id);
                                }}
                                style={{
                                  marginLeft: "-14px",
                                  transform: isSelectedVar
                                    ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                    : `translateY(${offset.y}px) rotate(${offset.rotate}deg)`,
                                  zIndex: isSelectedVar ? 40 : 11 + vIdx,
                                }}
                                className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0 focus:outline-none"
                              >
                                <img
                                  src={varImgUrl}
                                  alt={variant.name}
                                  referrerPolicy="no-referrer"
                                  onLoad={handleStackImageLoad(varImgUrl)}
                                  style={{
                                    width: `${varFrame.width}px`,
                                    height: `${varFrame.height}px`,
                                  }}
                                  className={`block object-cover border-[1.5px] transition-all ${
                                    isSelectedVar
                                      ? "border-brand-accent shadow-[4px_4px_0px_#ff4500]"
                                      : "border-brand-text shadow-[3px_3px_0px_#050505]"
                                  }`}
                                />
                                <span
                                  className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505] truncate max-w-[86px] ${
                                    isSelectedVar
                                      ? "bg-brand-accent text-white"
                                      : "bg-brand-text text-brand-bg"
                                  }`}
                                >
                                  {variant.name}
                                </span>
                              </button>
                            );
                          })}
                        </>
                      );
                    })()}
                    </div>
                  </div>

                  {/* Desktop (>= 640px): Tactile Layered Folio Grid */}
                  <div className="hidden sm:grid sm:grid-cols-2 gap-3">
                    {/* Main Edition Folio Plate */}
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playToggle(0.06);
                        setActiveVariantId(null);
                        setActiveSpecimenId("central_artwork");
                        syncInspectionUrl("central_artwork", null);
                      }}
                      className={`group relative text-left border-2 transition-all p-3 flex items-center gap-3.5 cursor-pointer ${
                        !activeVariant
                          ? "border-brand-text bg-brand-text text-brand-bg shadow-[5px_5px_0px_#ff4500]"
                          : "border-brand-text/40 bg-brand-surface/70 hover:border-brand-text text-brand-text"
                      }`}
                    >
                      <div className="relative w-14 h-16 shrink-0 bg-brand-bg border border-brand-text/40 overflow-hidden flex items-center justify-center">
                        <img
                          src={artifact.graphic || "/Logo_NoName.jpg"}
                          alt={`${artifact.name} Main Edition`}
                          className="w-full h-full object-contain p-1"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.14em]">
                          <span className={!activeVariant ? "text-brand-accent" : "text-brand-text/60"}>
                            MAIN // 00
                          </span>
                          <span className={!activeVariant ? "text-brand-bg/75" : "text-brand-text/55"}>
                            PRIMARY
                          </span>
                        </div>
                        <div className="text-sm font-bold uppercase tracking-tight truncate">
                          {artifact.name}
                        </div>
                        <div
                          className={`text-[11px] tabular-nums ${
                            !activeVariant ? "text-brand-bg/70" : "text-brand-text/60"
                          }`}
                        >
                          {rawChildSpecimens.length} Specimens Manifested
                        </div>
                      </div>
                    </button>

                    {/* Variant Edition Folio Plates */}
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
                            syncInspectionUrl("central_artwork", variant.id);
                          }}
                          className={`group relative text-left border-2 transition-all p-3 flex items-center gap-3.5 cursor-pointer ${
                            isSelectedVar
                              ? "border-brand-text bg-brand-text text-brand-bg shadow-[5px_5px_0px_#ff4500]"
                              : "border-brand-text/40 bg-brand-surface/70 hover:border-brand-text text-brand-text"
                          }`}
                        >
                          <div className="relative w-14 h-16 shrink-0 bg-brand-bg border border-brand-text/40 overflow-hidden flex items-center justify-center">
                            <img
                              src={variant.thumbnail || artifact.graphic || "/Logo_NoName.jpg"}
                              alt={variant.name}
                              className="w-full h-full object-contain p-1"
                            />
                            {variant.colorHex && (
                              <span
                                className="absolute bottom-0 right-0 w-3 h-3 border-t border-l border-brand-text"
                                style={{ backgroundColor: variant.colorHex }}
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.14em] tabular-nums">
                              <span className={isSelectedVar ? "text-brand-accent" : "text-brand-text/60"}>
                                {variant.code || `VAR-0${vIdx + 1}`}
                              </span>
                              <span
                                className={
                                  vAvail.isSoldOut || vAvail.isExpired
                                    ? "text-brand-warning"
                                    : vAvail.isUrgent || isSelectedVar
                                    ? "text-brand-accent"
                                    : "text-emerald-700"
                                }
                              >
                                {vAvail.badgeText}
                              </span>
                            </div>
                            <div className="text-sm font-bold uppercase tracking-tight truncate">
                              {variant.name}
                            </div>
                            <div
                              className={`text-[11px] tabular-nums ${
                                isSelectedVar ? "text-brand-bg/70" : "text-brand-text/60"
                              }`}
                            >
                              {grantedCount} {grantedCount === 1 ? "Specimen" : "Specimens"} Granted
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* ACTIVE EXHIBIT LEDGER (SPECIMEN OR CENTRAL ARTWORK) */}
              {activeSpecimen || isViewingArtwork ? (
                isViewingArtwork ? (
                  <div className="space-y-4 sm:space-y-5">
                    {/* Active Artwork / Variant Subheader */}
                    <div className="flex items-baseline justify-between gap-4 border-b border-brand-text/25 pb-3">
                      <div>
                        <span className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.16em] text-brand-accent block mb-0.5">
                          {activeVariant
                            ? `Variant Exhibit // ${activeVariant.code || "VAR"}`
                            : "Central Masterwork"}
                        </span>
                        <h2 className="text-xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                          {activeVariant ? activeVariant.name : artifact.name}
                        </h2>
                        {activeVariant?.notes && (
                          <p className="text-xs text-brand-text/70 mt-1 max-w-prose">
                            {activeVariant.notes}
                          </p>
                        )}
                      </div>
                      {cleanText(artifact.artifactId) && (
                        <span className="text-xs font-bold uppercase tracking-widest text-brand-text/55 tabular-nums shrink-0">
                          {artifact.artifactId}
                        </span>
                      )}
                    </div>

                    {/* Variant Real-Time Scarcity Meter */}
                    {activeVariant && activeVariantAvailability && (
                      <div className="space-y-2 py-0.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold uppercase tracking-wider text-brand-text flex items-center gap-1.5">
                            {activeVariantAvailability.hasReleaseWindow && (
                              <Clock size={12} className="text-brand-accent shrink-0" />
                            )}
                            <span>{activeVariantAvailability.headlineText}</span>
                          </span>
                          <span className="tabular-nums font-semibold text-brand-text/65">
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
                          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-brand-text/20 pt-2 text-[11px]">
                            {activeVariantDiffs.map((d) => (
                              <div key={d.key} className="flex flex-col">
                                <dt className="text-brand-text/55 uppercase tracking-wider text-[9.5px]">{d.label}</dt>
                                <dd className="font-semibold text-brand-text truncate" dir={d.isRtl ? "rtl" : undefined}>
                                  {d.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                    )}

                    {/* Quick Index to Manifested Specimens FIRST for instant selection & purchase */}
                    {!maskAsComingSoon && childSpecimens.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between">
                          <h3 className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] text-brand-text">
                            {activeVariant
                              ? `Granted Variant Specimens (${childSpecimens.length})`
                              : `Select Specimen to Acquire (${childSpecimens.length})`}
                          </h3>
                          <span className="text-[10.5px] text-brand-text/55">Tap to configure</span>
                        </div>
                        <div className="divide-y divide-brand-text/15 border-y-2 border-brand-text">
                          {childSpecimens.map((spec, idx) => {
                            const specState = getVariantAvailabilityState(spec, trackingMap, nowMs);
                            return (
                              <button
                                key={spec.id}
                                type="button"
                                onClick={() => handleSelectSpecimen(spec.id)}
                                className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-left hover:bg-brand-surface transition-colors cursor-pointer group"
                              >
                                <div className="flex items-baseline gap-2.5 min-w-0">
                                  <span className="text-[11px] font-bold text-brand-accent tabular-nums shrink-0">
                                    {cleanText(spec.variantCode) || String(idx + 1).padStart(2, "0")}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-xs sm:text-sm font-bold uppercase text-brand-text group-hover:text-brand-accent transition-colors truncate">
                                      {getSpecimenDisplayTitle(spec)}
                                    </div>
                                    <div className="text-[11px] text-brand-text/60 truncate tabular-nums">
                                      {[
                                        cleanText(spec.type),
                                        cleanText(spec.sku),
                                        specState.badgeText,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-xs sm:text-sm font-bold tabular-nums text-brand-text">
                                    PKR {spec.price.toLocaleString()}
                                  </span>
                                  <ArrowRight
                                    size={14}
                                    className="text-brand-text/45 group-hover:text-brand-accent group-hover:translate-x-0.5 transition-all"
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {!maskAsComingSoon && activeVariant && childSpecimens.length === 0 && (
                      <div className="border-y border-dashed border-brand-text/30 py-3 text-xs text-brand-text/70">
                        No physical specimens have been granted variant imagery for {activeVariant.name} yet.
                      </div>
                    )}

                    {/* Collapsible Artifact Registry Ledger */}
                    <div className="border-y border-brand-text/25">
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playToggle(0.05);
                          setShowRegistryLedger((prev) => !prev);
                        }}
                        className="w-full py-2.5 flex items-center justify-between text-left text-[11px] font-bold uppercase tracking-[0.14em] text-brand-text/75 hover:text-brand-text cursor-pointer"
                      >
                        <span>Archive Registry Ledger</span>
                        <ChevronDown
                          size={14}
                          className={`transition-transform duration-200 ${showRegistryLedger ? "rotate-180" : ""}`}
                        />
                      </button>

                      {showRegistryLedger && (
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 pb-3 pt-1 border-t border-brand-text/15 text-xs">
                          {cleanText(artifact.artifactId) && (
                            <div>
                              <dt className="text-[10px] uppercase tracking-wider text-brand-text/55">Artifact ID</dt>
                              <dd className="font-semibold">{artifact.artifactId}</dd>
                            </div>
                          )}
                          {cleanText(artifact.collectionName) && (
                            <div>
                              <dt className="text-[10px] uppercase tracking-wider text-brand-text/55">Collection</dt>
                              <dd className="font-semibold">{artifact.collectionName}</dd>
                            </div>
                          )}
                          {cleanText(artifact.status) && (
                            <div>
                              <dt className="text-[10px] uppercase tracking-wider text-brand-text/55">Status</dt>
                              <dd className="font-semibold">{formatStatusLabel(artifact.status)}</dd>
                            </div>
                          )}
                          {cleanText(artifact.launchDate) && (
                            <div>
                              <dt className="text-[10px] uppercase tracking-wider text-brand-text/55">Schedule / Edition</dt>
                              <dd className="font-semibold">{artifact.launchDate}</dd>
                            </div>
                          )}
                          {cleanText(artifact.releaseInfo) && (
                            <div className="col-span-2">
                              <dt className="text-[10px] uppercase tracking-wider text-brand-text/55">Release Info</dt>
                              <dd className="font-semibold">{artifact.releaseInfo}</dd>
                            </div>
                          )}
                          {typeof artifact.order === "number" && artifact.order < 999 && (
                            <div>
                              <dt className="text-[10px] uppercase tracking-wider text-brand-text/55">Archive Order</dt>
                              <dd className="font-semibold tabular-nums">#{artifact.order}</dd>
                            </div>
                          )}
                        </dl>
                      )}
                    </div>
                  </div>
                ) : activeSpecimen ? (
                  <div className="space-y-4">
                    {/* 1. Compact Valuation & Scarcity Header */}
                    <div className="border-b border-brand-text/25 pb-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand-text/60">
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

                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          {cleanText(activeSpecimen.variantName) && (
                            <span className="block text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand-accent">
                              {activeSpecimen.variantName}
                            </span>
                          )}
                          <h2 className="text-xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                            {activeSpecimen.medium}
                          </h2>
                        </div>
                        <span className="text-xl sm:text-3xl font-bold tabular-nums text-brand-text shrink-0">
                          PKR {activeSpecimen.price.toLocaleString()}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`font-bold uppercase tracking-wider tabular-nums ${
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
                        <span className="text-brand-text/65 font-semibold tabular-nums">
                          {activeAvailability?.sublineText || cleanText(activeSpecimen.edition)}
                        </span>
                      </div>

                      {activeAvailability && (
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
                      )}
                    </div>

                    {/* 2. Colorway Swatches */}
                    {activeSpecimenColors.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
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
                        <div className="flex flex-wrap items-center gap-1.5">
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
                                className={`inline-flex items-center gap-2 px-2.5 py-1 border text-xs font-semibold cursor-pointer transition-colors ${
                                  isActiveColor
                                    ? "border-brand-text bg-brand-text text-brand-bg"
                                    : "border-brand-text/30 bg-brand-bg hover:border-brand-text text-brand-text"
                                }`}
                                aria-pressed={isActiveColor}
                              >
                                <span
                                  className="w-3 h-3 border border-current shrink-0"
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

                    {/* 3. Available Sizes / Format */}
                    {Array.isArray(activeSpecimen.availableSizes) &&
                      activeSpecimen.availableSizes.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold uppercase tracking-[0.14em] text-brand-text/60">
                              Size / Format
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClick(0.05);
                                setShowSizeGuide(true);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-brand-accent hover:text-brand-text underline underline-offset-4 cursor-pointer"
                            >
                              <Ruler size={12} />
                              <span>Size Guide</span>
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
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
                                  className={`px-3 py-1.5 border text-xs font-bold uppercase transition-colors cursor-pointer ${
                                    active
                                      ? "border-brand-text bg-brand-text text-brand-bg shadow-[2px_2px_0px_#ff4500]"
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

                    {/* 4. PRIMARY DIRECT-TO-POSSESSION CTA IMMEDIATELY ABOVE SPECS */}
                    <div className="pt-1 space-y-2">
                      <button
                        type="button"
                        onClick={() => handleProceedToAcquire(activeSpecimen.id)}
                        disabled={maskAsComingSoon || isSpecimenSoldOut}
                        className={`w-full py-3.5 sm:py-4 px-5 border-2 border-brand-text transition-all flex items-center justify-between gap-3 group ${
                          maskAsComingSoon || isSpecimenSoldOut
                            ? "bg-brand-surface text-brand-text/45 cursor-not-allowed"
                            : addedSpecimen
                            ? "bg-emerald-700 text-white shadow-[5px_5px_0px_#050505] cursor-pointer"
                            : "bg-brand-accent hover:bg-brand-text text-white shadow-[5px_5px_0px_#050505] active:translate-x-[2px] active:translate-y-[2px] cursor-pointer"
                        }`}
                      >
                        <div className="text-left min-w-0">
                          <span className="block text-[10px] font-bold uppercase tracking-[0.14em] opacity-85 truncate">
                            {maskAsComingSoon
                              ? "Release Upcoming"
                              : activeAvailability?.isUpcoming
                              ? activeAvailability.headlineText
                              : activeAvailability?.isExpired
                              ? "Release Window Closed"
                              : isSpecimenSoldOut
                              ? "Specimen Allotted"
                              : addedSpecimen
                              ? "Added Straight to Your Possessions"
                              : `Direct to Possession · ${getSpecimenDisplayTitle(activeSpecimen)}`}
                          </span>
                          <span className="text-base sm:text-xl font-bold uppercase tracking-tight flex items-center gap-2">
                            {addedSpecimen ? (
                              <>
                                <Check size={17} />
                                <span>Secured to Possession</span>
                              </>
                            ) : maskAsComingSoon || activeAvailability?.isUpcoming ? (
                              <span>Release Upcoming</span>
                            ) : activeAvailability?.isExpired ? (
                              <span>Window Concluded</span>
                            ) : isSpecimenSoldOut ? (
                              <span>Specimen Allotted</span>
                            ) : (
                              <>
                                <ShoppingBag size={17} />
                                <span>Acquire Specimen</span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-sm font-bold tabular-nums shrink-0">
                          <span>PKR {activeSpecimen.price.toLocaleString()}</span>
                          <ArrowRight
                            size={17}
                            className="group-hover:translate-x-1 transition-transform"
                          />
                        </div>
                      </button>

                      {setCalculation.specimenCount > 1 && onAddToCart && (
                        <button
                          type="button"
                          onClick={handleProceedToSetAcquire}
                          disabled={!isSetPurchasable}
                          className={`w-full py-2.5 px-4 border-2 border-brand-text text-[11px] sm:text-xs font-bold uppercase tracking-wider flex items-center justify-between gap-2 transition-colors ${
                            !isSetPurchasable
                              ? "bg-brand-surface text-brand-text/45 cursor-not-allowed"
                              : addedSet
                              ? "bg-emerald-700 text-white cursor-pointer"
                              : "bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg cursor-pointer"
                          }`}
                        >
                          <span className="truncate">
                            {addedSet
                              ? "Complete Set Secured"
                              : `Complete Set (${setCalculation.specimenCount} Pieces${
                                  setCalculation.hasDiscount
                                    ? ` · Save ${setCalculation.discountPercent}%`
                                    : ""
                                })`}
                          </span>
                          <span className="tabular-nums font-bold shrink-0">
                            PKR {setCalculation.setPrice.toLocaleString()}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* 5. Compact 2x2 Key Specs Highlights + Expandable Full Specification Sheet */}
                    {specimenSpecRows.length > 0 && (() => {
                      const priorityKeys = [
                        "material",
                        "weight",
                        "fabricGsm",
                        "fit",
                        "dimensions",
                        "capacity",
                        "printMethod",
                        "edition",
                      ];
                      const quickHighlights = specimenSpecRows
                        .filter((r) => priorityKeys.includes(r.key))
                        .slice(0, 4);
                      const fallbackHighlights =
                        quickHighlights.length > 0 ? quickHighlights : specimenSpecRows.slice(0, 4);

                      return (
                        <div className="border-y border-brand-text/30 pt-2.5 pb-1 space-y-2">
                          {/* Compact 2x2 Key Highlights */}
                          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                            {fallbackHighlights.map((row) => (
                              <div key={`hi-${row.key}`} className="min-w-0">
                                <dt className="text-[9.5px] uppercase tracking-wider text-brand-text/55 truncate">
                                  {row.label}
                                </dt>
                                <dd className="font-semibold text-brand-text leading-snug line-clamp-1">
                                  {row.value}
                                </dd>
                              </div>
                            ))}
                          </dl>

                          {/* Expandable Full Technical Specification Drawer */}
                          <div className="border-t border-brand-text/15">
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playToggle(0.05);
                                setShowAllSpecs((prev) => !prev);
                              }}
                              aria-expanded={showAllSpecs}
                              className="w-full py-2 flex items-center justify-between text-left text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.14em] text-brand-text hover:text-brand-accent transition-colors cursor-pointer"
                            >
                              <span>
                                {showAllSpecs
                                  ? `Hide Full Specifications (${specimenSpecRows.length})`
                                  : `Full Technical Specifications & Care (${specimenSpecRows.length})`}
                              </span>
                              <ChevronDown
                                size={14}
                                className={`transition-transform duration-200 shrink-0 ${
                                  showAllSpecs ? "rotate-180 text-brand-accent" : "text-brand-text/60"
                                }`}
                              />
                            </button>

                            {showAllSpecs && (
                              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 divide-y sm:divide-y-0 border-t border-brand-text/15 pt-2 pb-2 text-[11px] sm:text-xs">
                                {specimenSpecRows.map((row) => (
                                  <div
                                    key={row.key}
                                    className="py-1.5 sm:border-b sm:border-brand-text/10 flex justify-between items-baseline gap-2.5"
                                  >
                                    <dt className="text-brand-text/55 shrink-0">{row.label}</dt>
                                    <dd className="text-brand-text font-semibold text-right break-words">
                                      {row.value}
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : null
              ) : (
                <div className="border-y-2 border-brand-text/30 py-8 text-center">
                  <p className="text-sm font-bold uppercase tracking-wider text-brand-text/70">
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
            </div>
          </div>
        </section>

        {/* ─── 2. COMPLETE ARTIFACT SET — HIGH-CONTRAST OBSIDIAN FEATURE BAND ─── */}
        {!maskAsComingSoon && setCalculation.specimenCount > 1 && (
          <section
            aria-label="Complete Artifact Set Bundle"
            className="py-10 sm:py-14 border-b border-brand-text/20"
          >
            <div className="bg-brand-text text-brand-bg border-2 border-brand-text shadow-[8px_8px_0px_#ff4500] p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="space-y-4 max-w-2xl">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold uppercase tracking-[0.16em] text-brand-accent">
                  <Package size={14} />
                  <span>Complete Artifact Series</span>
                  {setCalculation.hasDiscount && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{setCalculation.discountPercent}% Set Discount</span>
                    </>
                  )}
                </div>

                <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight leading-none">
                  {artifact.name} — All {setCalculation.specimenCount} Physical Specimens
                </h2>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs sm:text-sm text-brand-bg/75">
                  {setCalculation.availableSpecimens.map((spec, idx) => (
                    <React.Fragment key={spec.id}>
                      {idx > 0 && <span aria-hidden="true" className="text-brand-bg/30">/</span>}
                      <span>
                        <strong className="text-brand-bg">{spec.medium}</strong>{" "}
                        <span className="tabular-nums text-brand-bg/60">
                          PKR {spec.price.toLocaleString()}
                        </span>
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 lg:shrink-0 border-t lg:border-t-0 pt-5 lg:pt-0 border-brand-bg/20">
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-brand-bg/60 mr-1">
                      Wearable Size:
                    </span>
                    {["S", "M", "L", "XL"].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.04);
                          setSetWearableSize(sz);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-bold uppercase border transition-colors cursor-pointer ${
                          setWearableSize === sz
                            ? "bg-brand-accent text-white border-brand-accent"
                            : "bg-transparent text-brand-bg/80 border-brand-bg/30 hover:border-brand-bg"
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>

                  <div className="text-left sm:text-right tabular-nums">
                    {setCalculation.hasDiscount && (
                      <div className="text-xs text-brand-bg/50 line-through">
                        PKR {setCalculation.individualTotal.toLocaleString()}
                      </div>
                    )}
                    <div className="text-3xl font-bold text-brand-bg">
                      PKR {setCalculation.setPrice.toLocaleString()}
                    </div>
                    {setCalculation.hasDiscount && (
                      <div className="text-xs font-bold text-brand-accent">
                        Save PKR {setCalculation.savings.toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>

                {onAddToCart && (
                  <button
                    type="button"
                    onClick={handleProceedToSetAcquire}
                    disabled={!isSetPurchasable}
                    className={`px-6 py-4 text-xs font-bold uppercase tracking-wider border-2 border-brand-bg/30 transition-colors inline-flex items-center justify-center gap-2 shrink-0 ${
                      !isSetPurchasable
                        ? "bg-brand-bg/15 text-brand-bg/45 cursor-not-allowed"
                        : addedSet
                        ? "bg-emerald-600 text-white cursor-pointer"
                        : "bg-brand-accent hover:bg-brand-bg text-white hover:text-brand-text cursor-pointer"
                    }`}
                  >
                    <span>
                      {addedSet
                        ? "Complete Set Secured"
                        : !isSetPurchasable
                        ? "Set Currently Unavailable"
                        : "Acquire Complete Set"}
                    </span>
                    <ArrowRight size={15} />
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ─── 3. CONCEPTUAL NARRATIVE & SYMBOLIC PILLARS — ASYMMETRIC MAGAZINE MONOGRAPH ─── */}
        {(narrativeEntries.length > 0 || activePillars.length > 0) && (
          <section
            aria-label="Artifact Narrative and Pillars"
            className="py-12 sm:py-16 border-b border-brand-text/20"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
              {/* Left Thesis Column */}
              {narrativeEntries.length > 0 && (
                <div className={`${activePillars.length > 0 ? "lg:col-span-5 lg:sticky lg:top-28" : "lg:col-span-12"} space-y-8`}>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-[0.16em] text-brand-accent block mb-1.5">
                      Curatorial Monograph
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                      Artifact Thesis &amp; Overview
                    </h2>
                  </div>

                  <div className="space-y-6 border-t-2 border-brand-text pt-6">
                    {narrativeEntries.map((entry) => (
                      <div key={entry.label} className="space-y-2 pb-5 border-b border-brand-text/15 last:border-b-0 last:pb-0">
                        <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-text/55 block">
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

              {/* Right Numbered Pillars Column (Editorial Hairline Rows, Zero Card Boxes) */}
              {activePillars.length > 0 && (
                <div className={`${narrativeEntries.length > 0 ? "lg:col-span-7" : "lg:col-span-12"} space-y-6`}>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-[0.16em] text-brand-accent block mb-1.5">
                      Conceptual Architecture
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                      Symbolic Pillars of {artifact.name}
                    </h2>
                  </div>

                  <div className="border-t-2 border-brand-text divide-y divide-brand-text/20">
                    {activePillars.map((pillar) => (
                      <div
                        key={pillar.num}
                        className="py-6 grid grid-cols-12 gap-4 sm:gap-6 items-start"
                      >
                        <div className="col-span-3 sm:col-span-2">
                          <span className="text-3xl sm:text-4xl font-bold text-brand-accent tabular-nums leading-none block">
                            {pillar.num}
                          </span>
                        </div>
                        <div className="col-span-9 sm:col-span-10 space-y-1.5">
                          <h3 className="text-xs sm:text-sm font-bold uppercase tracking-[0.12em] text-brand-text">
                            {pillar.title}
                          </h3>
                          <p className="text-sm sm:text-[15px] text-brand-text/85 leading-relaxed max-w-prose">
                            {pillar.body}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ─── 4. MANIFESTED SPECIMENS COMPARISON INDEX (Unboxed Architectural Table) ─── */}
        {!maskAsComingSoon && childSpecimens.length > 1 && (
          <section
            aria-label="Specimens Comparison Matrix"
            className="py-12 sm:py-16"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
              <div>
                <span className="text-xs font-bold uppercase tracking-[0.16em] text-brand-accent block mb-1">
                  Archival Ledger
                </span>
                <h2 className="text-xl sm:text-2xl font-bold uppercase tracking-tight text-brand-text">
                  All Manifested Specimens
                </h2>
              </div>
              <span className="text-xs text-brand-text/55">
                Click any row to load into the exhibition stage ({childSpecimens.length} specimens)
              </span>
            </div>

            <div className="overflow-x-auto border-y-2 border-brand-text">
              <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b-2 border-brand-text text-[11px] font-bold uppercase tracking-wider text-brand-text/65">
                    <th className="py-3.5 pr-4">Specimen</th>
                    <th className="py-3.5 px-4">SKU</th>
                    {matrixHasType && <th className="py-3.5 px-4">Type</th>}
                    {matrixHasMaterial && <th className="py-3.5 px-4">Material &amp; Weight</th>}
                    {matrixHasFitOrDim && <th className="py-3.5 px-4">Fit / Format</th>}
                    {matrixHasPrint && <th className="py-3.5 px-4">Print &amp; Finish</th>}
                    <th className="py-3.5 px-4">Allocation</th>
                    <th className="py-3.5 pl-4 text-right">Valuation</th>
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
                          isCurrent ? "bg-brand-surface font-semibold" : "hover:bg-brand-surface/60"
                        }`}
                      >
                        <td className="py-4 pr-4 font-bold text-brand-text whitespace-nowrap">
                          <span className={isCurrent ? "text-brand-accent" : undefined}>
                            {getSpecimenDisplayTitle(spec)}
                          </span>
                          {cleanText(spec.focalLanguage) && (
                            <span className="block text-[10px] font-normal text-brand-text/55">
                              {spec.focalLanguage}
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4 tabular-nums text-brand-text/75 whitespace-nowrap">
                          {cleanText(spec.sku) || "—"}
                        </td>
                        {matrixHasType && (
                          <td className="py-4 px-4 text-brand-text/80">{cleanText(spec.type) || "—"}</td>
                        )}
                        {matrixHasMaterial && (
                          <td className="py-4 px-4 text-brand-text/80">{matWeight || "—"}</td>
                        )}
                        {matrixHasFitOrDim && (
                          <td className="py-4 px-4 text-brand-text/80">{fitDim || "—"}</td>
                        )}
                        {matrixHasPrint && (
                          <td className="py-4 px-4 text-brand-text/80">{printFinish || "—"}</td>
                        )}
                        <td className="py-4 px-4 tabular-nums whitespace-nowrap">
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
                        <td className="py-4 pl-4 text-right font-bold tabular-nums whitespace-nowrap">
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

      {/* Interactive Specimen Size Guide Modal */}
      <SizeGuideModal
        isOpen={showSizeGuide}
        onClose={() => setShowSizeGuide(false)}
        initialMedium={activeSpecimen?.medium}
        selectedSize={selectedSizePreview}
        availableSizes={activeSpecimen?.availableSizes}
        onSelectSize={(sz) => setSelectedSizePreview(sz)}
      />
    </div>
  );
}
