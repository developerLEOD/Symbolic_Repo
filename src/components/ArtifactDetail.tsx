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
  Bookmark,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Artifact, Specimen, CartItem } from "../types";
import {
  calculateArtifactSetPrice,
  isArtifactComingSoon,
  formatArtifactSequenceLabel,
} from "../lib/artifactService";
import {
  resolveDirectSpecimenCartItem,
  getSpecimenFabricOptions,
  isHoodieOrSweatshirtSpecimen,
} from "../lib/possessionHelper";
import { soundManager } from "../lib/soundEffects";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../lib/toastService";
import { useWishlist } from "../lib/wishlistService";
import { copyTextWithFallback } from "../lib/clipboard";
import { motion, AnimatePresence } from "motion/react";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import SizeGuideModal from "./SizeGuideModal";
import { useSpecimenTrackingMap } from "../lib/specimenTrackingService";
import {
  getArtifactVariantAvailabilityState,
  getArtifactVariantDifferentiators,
  getGrantedSpecimensForVariant,
  getSpecimenDisplayTitle,
  useRealtimeNow,
} from "../lib/variantAvailability";
import { getMiniStackFrameSize, useImageDimensions } from "../lib/artifactFrameSizing";
import {
  useArtifactOfferTrackingMap,
  getArtifactOfferState,
  calculateSpecimenOfferPrice,
  calculateOfferUnitSavings,
} from "../lib/artifactOfferService";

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
  const { showToast } = useToast();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const navigate = useNavigate();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const thumbnailRefs = useRef<(HTMLButtonElement | null)[]>([]);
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

  const offerTrackingMap = useArtifactOfferTrackingMap();

  const hasAnyReleaseWindow = useMemo(
    () =>
      artifactVariants.some((v) => v.availabilityRule === "release_window" || Boolean(v.releaseWindowEnd)) ||
      Boolean(
        artifact.offer?.enabled &&
          (artifact.offer.constraintMode === "duration" || artifact.offer.constraintMode === "both")
      ),
    [artifactVariants, artifact.offer]
  );
  const nowMs = useRealtimeNow(!maskAsComingSoon && hasAnyReleaseWindow);

  const offerState = useMemo(
    () => (maskAsComingSoon ? null : getArtifactOfferState(artifact, offerTrackingMap, nowMs)),
    [maskAsComingSoon, artifact, offerTrackingMap, nowMs]
  );

  const setCalculation = useMemo(
    () => calculateArtifactSetPrice(artifact, rawChildSpecimens),
    [artifact, rawChildSpecimens]
  );

  const setOfferPricing = useMemo(() => {
    const baseSetPrice = setCalculation.setPrice;
    if (!offerState?.isActive || !offerState.offer || offerState.offer.applyToCompleteSet === false) {
      return { baseSetPrice, finalSetPrice: baseSetPrice, savings: 0, hasOffer: false };
    }
    if ((offerState.offer.minQuantity || 1) > setCalculation.specimenCount) {
      return { baseSetPrice, finalSetPrice: baseSetPrice, savings: 0, hasOffer: false };
    }
    let savings = 0;
    if (offerState.offer.completeSetMode === "best_of") {
      const setSavingsAlready = Math.max(0, setCalculation.individualTotal - baseSetPrice);
      const offerOnIndividual = calculateOfferUnitSavings(setCalculation.individualTotal, offerState.offer);
      savings = Math.max(0, offerOnIndividual - setSavingsAlready);
    } else {
      savings = calculateOfferUnitSavings(baseSetPrice, offerState.offer);
    }
    const finalSetPrice = Math.max(0, baseSetPrice - savings);
    return { baseSetPrice, finalSetPrice, savings, hasOffer: savings > 0 };
  }, [setCalculation, offerState]);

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
  const [selectedFabric, setSelectedFabric] = useState<string>("");
  const [setWearableSize, setSetWearableSize] = useState<string>("L");
  const [setWearableFabric, setSetWearableFabric] = useState<string>("Cotton");
  const [addedSet, setAddedSet] = useState(false);
  const [addedSpecimen, setAddedSpecimen] = useState(false);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [showFullscreenImage, setShowFullscreenImage] = useState(false);
  const [isStageZoomed, setIsStageZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [isLightboxZoomed, setIsLightboxZoomed] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showAllSpecs, setShowAllSpecs] = useState(false);
  const [showRegistryLedger, setShowRegistryLedger] = useState(false);
  const [showStoryAndPillars, setShowStoryAndPillars] = useState(false);
  const [showComparisonMatrix, setShowComparisonMatrix] = useState(false);

  useEffect(() => {
    setActiveImageIndex(0);
    if (activeSpecimen) {
      const colors = activeSpecimen.availableColors || [];
      setSelectedColorId(colors[0]?.id || "");
      const sizes = activeSpecimen.availableSizes || [];
      setSelectedSizePreview(sizes[0] || "");
      const fabrics = getSpecimenFabricOptions(activeSpecimen);
      setSelectedFabric(fabrics[0] || "");
    } else {
      setSelectedColorId("");
      setSelectedSizePreview("");
      setSelectedFabric("");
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
      return unique.length > 0 ? unique : ["/Logo_NoName.webp"];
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
    return [artifact.graphic || "/Logo_NoName.webp"];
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
    setIsStageZoomed(false);
    setIsLightboxZoomed(false);
    const activeThumb = thumbnailRefs.current[activeImageIndex];
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  }, [activeImageIndex, activeSpecimenId, activeVariantId]);

  useEffect(() => {
    if (!showFullscreenImage) {
      setIsLightboxZoomed(false);
    }
  }, [showFullscreenImage]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingTarget =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTypingTarget) return;

      if (e.key === "Escape") {
        if (isLightboxZoomed) {
          setIsLightboxZoomed(false);
        } else if (showFullscreenImage) {
          setShowFullscreenImage(false);
        } else if (isStageZoomed) {
          setIsStageZoomed(false);
        }
      } else if (e.key === "ArrowLeft" && displayImages.length > 1) {
        soundManager.playToggle(0.05);
        setActiveImageIndex((prev) => (prev === 0 ? displayImages.length - 1 : prev - 1));
      } else if (e.key === "ArrowRight" && displayImages.length > 1) {
        soundManager.playToggle(0.05);
        setActiveImageIndex((prev) => (prev === displayImages.length - 1 ? 0 : prev + 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showFullscreenImage, isLightboxZoomed, isStageZoomed, displayImages.length]);

  const activeVariantAvailability = useMemo(
    () => (activeVariant ? getArtifactVariantAvailabilityState(activeVariant, trackingMap, nowMs) : null),
    [activeVariant, trackingMap, nowMs]
  );

  const activeVariantDiffs = useMemo(
    () => (activeVariant ? getArtifactVariantDifferentiators(activeVariant, artifact) : []),
    [activeVariant, artifact]
  );

  const isManualSpecimenSoldOut = useMemo(
    () =>
      !activeSpecimen ||
      activeSpecimen.availability === false ||
      activeSpecimen.status === "sold_out" ||
      activeSpecimen.status === "discontinued",
    [activeSpecimen]
  );

  const isSpecimenSoldOut =
    isManualSpecimenSoldOut ||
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
    (s) => s.availability === false || s.status === "sold_out" || s.status === "discontinued"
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
      selectedFabric,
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

  const setFabricOptions = useMemo(() => {
    const set = new Set<string>();
    setCalculation.availableSpecimens.forEach((spec) => {
      getSpecimenFabricOptions(spec).forEach((f) => set.add(f));
    });
    return Array.from(set);
  }, [setCalculation.availableSpecimens]);

  const handleProceedToSetAcquire = () => {
    if (!isSetPurchasable || setCalculation.availableSpecimens.length === 0) return;
    soundManager.playCartAdd({ isBundle: true, volume: 0.28 });
    if (onAddToCart) {
      const activeSetFabric =
        setFabricOptions.length > 0
          ? setFabricOptions.includes(setWearableFabric)
            ? setWearableFabric
            : setFabricOptions[0]
          : "";
      const includedSpecimens = setCalculation.availableSpecimens.map((spec) => {
        const specFabrics = getSpecimenFabricOptions(spec);
        const resolvedSpecFabric =
          specFabrics.length > 0
            ? specFabrics.includes(activeSetFabric)
              ? activeSetFabric
              : specFabrics[0]
            : undefined;
        return {
          specimenId: spec.id,
          medium: spec.medium,
          price: spec.price,
          size:
            spec.mediumCategory === "wear" || spec.availableSizes?.includes(setWearableSize)
              ? setWearableSize
              : spec.availableSizes?.[0] || "Standard",
          color: spec.color || spec.availableColors?.[0]?.name || "Standard",
          ...(resolvedSpecFabric ? { fabric: resolvedSpecFabric } : {}),
        };
      });

      const setOptions: { [key: string]: string } = {
        Edition: "Complete Physical Series",
        "Wearable Size": setWearableSize,
        "Total Specimens": `${setCalculation.specimenCount} Pieces`,
      };
      if (activeSetFabric) {
        const hasFleece = setCalculation.availableSpecimens.some((s) =>
          isHoodieOrSweatshirtSpecimen(s)
        );
        setOptions[hasFleece ? "Hoodie/Sweatshirt Fabric" : "Fabric"] = activeSetFabric;
      }

      const cartItem: CartItem = {
        id: `set_${artifact.id}_${setWearableSize}${activeSetFabric ? `_${activeSetFabric}` : ""}_${Date.now()}`,
        productId: `set_${artifact.id}`,
        artifactId: artifact.id,
        name: `${artifact.name} — COMPLETE ARTIFACT SET (${setCalculation.specimenCount} SPECIMENS)`,
        price: setCalculation.setPrice,
        quantity: 1,
        image:
          artifact.graphic ||
          setCalculation.availableSpecimens[0]?.images?.[0] ||
          "/Logo_NoName.webp",
        categoryLabel: "COMPLETE SET",
        isSetBundle: true,
        includedSpecimens,
        options: setOptions,
      };

      onAddToCart(cartItem);
      setAddedSet(true);
      setTimeout(() => setAddedSet(false), 3000);
      if (onOpenLedger) {
        onOpenLedger();
      }
    }
  };

  const handleShare = async () => {
    soundManager.playClick();
    if (typeof window === "undefined") return;
    const ok = await copyTextWithFallback(window.location.href);
    if (ok) {
      setCopiedLink(true);
      showToast({
        title: "Link Copied",
        description: activeSpecimen
          ? `${artifact.name} — ${activeSpecimen.medium}`
          : artifact.name,
        tone: "neutral",
      });
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      showToast({
        title: "Copy Unavailable",
        description: "Unable to copy artifact URL automatically.",
        tone: "accent",
      });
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
    pushIf(
      "edition",
      "Edition",
      cleanText(activeSpecimen.edition).replace(/\b\d+\s+SPECIMENS\s*(\/\/\s*)?/gi, "").trim()
    );
    pushIf("editionDetails", "Edition Details", activeSpecimen.editionDetails);
    pushIf("careInstructions", "Care Instructions", activeSpecimen.careInstructions);
    pushIf("sku", "SKU", activeSpecimen.sku);

    const colorStr = cleanText(activeSpecimen.color);
    const hexStr = cleanText(activeSpecimen.colorHex);
    if (colorStr) {
      pushIf("color", "Primary Finish / Color", hexStr ? `${colorStr} (${hexStr})` : colorStr);
    }
    pushIf("status", "Status", formatStatusLabel(activeSpecimen.status));

    return rows;
  }, [activeSpecimen]);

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

  const currentImageUrl = displayImages[activeImageIndex] || artifact.graphic || "/Logo_NoName.webp";
  const showComingSoonArtworkPlate =
    maskAsComingSoon ||
    (isComingSoon && isViewingArtwork && (!currentImageUrl || currentImageUrl === "/Logo_NoName.webp"));
  const showCentralWatermark =
    !showComingSoonArtworkPlate && (isViewingArtwork || currentImageUrl === artifact.graphic);
  const primaryInscription = cleanText(activeVariant?.inscription || artifact.inscription);

  const wishlistLookup = useMemo(
    () => ({
      artifactId: artifact.artifactId || artifact.id,
      specimenId: !isViewingArtwork && activeSpecimen ? activeSpecimen.id : undefined,
      variantId: activeVariant?.id,
    }),
    [artifact.artifactId, artifact.id, isViewingArtwork, activeSpecimen, activeVariant?.id]
  );
  const isCurrentWishlisted = isWishlisted(wishlistLookup);

  const handleToggleWishlist = () => {
    soundManager.playToggle(0.08);
    toggleWishlist({
      artifactId: artifact.artifactId || artifact.id,
      id: artifact.id,
      name: artifact.name,
      inscription: primaryInscription || artifact.inscription,
      image: currentImageUrl,
      price: activeSpecimen?.price ?? childSpecimens[0]?.price,
      collectionName: artifact.collectionName,
      specimenId: !isViewingArtwork && activeSpecimen ? activeSpecimen.id : undefined,
      specimenMedium: !isViewingArtwork && activeSpecimen ? activeSpecimen.medium : undefined,
      variantId: activeVariant?.id,
      variantName: activeVariant?.name,
      selectedSize: selectedSizePreview || undefined,
      selectedFabric: selectedFabric || undefined,
      selectedColor: activeColorObj?.name,
    });
  };

  return (
    <div className="w-full min-h-screen sym-frosted-screen text-brand-text selection:bg-brand-accent selection:text-white pb-24">
      {/* Compact Sticky Exhibition Utility Bar */}
      <div
        style={{ top: "var(--sym-header-offset, 0px)" }}
        className="sticky z-40 bg-brand-bg/95 backdrop-blur-md border-b border-brand-text/20 px-4 sm:px-8 lg:px-12 xl:px-16 py-2.5 transition-[top] duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
      >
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

            <nav aria-label="Breadcrumb" className="hidden md:flex items-center gap-2 text-xs text-brand-text/75 truncate">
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
                  <span className="text-brand-accent-ink font-bold uppercase tracking-wider text-[11px] truncate">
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
                    className="px-2.5 py-1.5 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg border border-brand-text text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>Add Specimen</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handleToggleWishlist}
              aria-pressed={isCurrentWishlisted}
              aria-label={isCurrentWishlisted ? "Remove from saved wishlist" : "Save to wishlist"}
              title={isCurrentWishlisted ? "Saved to Wishlist" : "Save to Wishlist"}
              className={`p-2 border transition-colors cursor-pointer ${
                isCurrentWishlisted
                  ? "bg-brand-accent-ink text-white border-brand-text"
                  : "bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border-brand-text/40"
              }`}
            >
              <Bookmark size={14} fill={isCurrentWishlisted ? "currentColor" : "none"} />
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="p-2 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text/40 transition-colors cursor-pointer"
              title="Copy link"
              aria-label="Copy artifact link"
            >
              {copiedLink ? <Check size={14} className="text-[#ff4500]" /> : <Share2 size={14} />}
            </button>

            <button
              type="button"
              onClick={() => {
                soundManager.playClick();
                onClose();
              }}
              className="p-2 bg-brand-text text-brand-bg hover:bg-brand-accent-ink hover:text-white transition-colors border border-brand-text cursor-pointer"
              aria-label="Close specification showroom"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className="w-full max-w-none px-3 sm:px-8 lg:px-12 xl:px-16 pt-3 sm:pt-8">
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
                  data-zoom-canvas={!maskAsComingSoon ? "true" : undefined}
                  onMouseMove={(e) => {
                    if (!isStageZoomed || showComingSoonArtworkPlate) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                    setZoomOrigin({ x, y });
                  }}
                  onMouseLeave={() => {
                    if (isStageZoomed) setIsStageZoomed(false);
                  }}
                  onClick={(e) => {
                    if (showComingSoonArtworkPlate) return;
                    if ((e.target as HTMLElement).closest("button")) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                    setZoomOrigin({ x, y });
                    soundManager.playToggle(0.05);
                    setIsStageZoomed((prev) => !prev);
                  }}
                  className={`relative aspect-square sm:aspect-[4/5] ${
                    showComingSoonArtworkPlate ? "bg-brand-surface" : "bg-brand-surface neo-stripe-subtle"
                  } border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)] sm:shadow-[8px_8px_0px_var(--color-ink)] flex items-center justify-center overflow-hidden ${
                    showComingSoonArtworkPlate ? "" : isStageZoomed ? "cursor-zoom-out" : "cursor-zoom-in"
                  }`}
                >
                  {showComingSoonArtworkPlate ? (
                    <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} artifactName={artifact.name} variant="detail" />
                  ) : (
                    <>
                      <AnimatePresence mode="wait">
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
                          initial={{ opacity: 0.45, scale: 0.985 }}
                          animate={{ opacity: 1, scale: isStageZoomed ? 1.85 : 1 }}
                          exit={{ opacity: 0.45 }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          style={{
                            transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                          }}
                          className="w-full h-full object-contain p-3.5 sm:p-8 relative z-[1] select-none"
                        />
                      </AnimatePresence>

                      {showCentralWatermark && !isStageZoomed && (
                        <ArtifactWatermark
                          artifactName={artifact.name}
                          artifactId={artifact.artifactId}
                          collectionName={artifact.collectionName}
                          variant="full"
                        />
                      )}

                      {/* Top Exhibition Placard */}
                      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 bg-brand-text text-brand-bg px-2.5 py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em]">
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
                        <span className="truncate max-w-[160px] sm:max-w-[220px]">
                          {isViewingArtwork
                            ? activeVariant
                              ? activeVariant.name
                              : "Artwork"
                            : activeSpecimen?.medium || ""}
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
                          onClick={() => {
                            soundManager.playToggle(0.05);
                            setIsStageZoomed((prev) => !prev);
                          }}
                          className={`p-2 border border-brand-text transition-colors cursor-pointer ${
                            isStageZoomed
                              ? "bg-brand-accent-ink text-white"
                              : "bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg"
                          }`}
                          title={isStageZoomed ? "Reset zoom" : "Zoom into texture"}
                          aria-pressed={isStageZoomed}
                          aria-label={isStageZoomed ? "Reset stage zoom" : "Zoom into image"}
                        >
                          {isStageZoomed ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowFullscreenImage(true)}
                          className="p-2 bg-brand-bg hover:bg-brand-accent-ink text-brand-text hover:text-white border border-brand-text transition-colors cursor-pointer"
                          title="Inspect full resolution"
                          aria-label="Open fullscreen viewer"
                        >
                          <Maximize2 size={14} />
                        </button>
                      </div>

                      {displayImages.length > 1 && !isStageZoomed && (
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
                      ref={(el) => {
                        thumbnailRefs.current[i] = el;
                      }}
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.06);
                        setActiveImageIndex(i);
                      }}
                      className={`w-14 h-16 sm:w-16 sm:h-18 shrink-0 border-2 bg-brand-surface p-1 transition-all cursor-pointer relative ${
                        activeImageIndex === i
                          ? "border-brand-accent-ink shadow-[3px_3px_0px_#ff4500]"
                          : "border-brand-text/30 hover:border-brand-text"
                      }`}
                      aria-label={`View angle ${i + 1}`}
                      aria-pressed={activeImageIndex === i}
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

            {/* RIGHT ACTION & SPECIFICATION DOSSIER (6 Cols): Clean Header -> Options -> Acquire -> Specs -> Catalogue & Editions */}
            <div className="lg:col-span-6 space-y-4 sm:space-y-5">
              {/* Minimal Title Header */}
              <header className="space-y-1.5 pb-3 border-b-2 border-brand-text">
                <div className="flex items-baseline justify-between gap-x-4 gap-y-1">
                  <h1 className="text-2xl sm:text-4xl xl:text-5xl font-bold uppercase tracking-[-0.03em] text-brand-text leading-[0.95]">
                    {artifact.name}
                  </h1>

                  {primaryInscription && (
                    <span
                      className="text-2xl sm:text-4xl xl:text-5xl font-bold text-brand-accent-ink leading-none shrink-0"
                      dir="rtl"
                      title="Arabic Inscription"
                    >
                      {primaryInscription}
                    </span>
                  )}
                </div>

                {cleanText(artifact.symbolicTagline) && (
                  <p className="text-xs sm:text-sm font-medium text-brand-text/80 leading-snug max-w-prose line-clamp-2">
                    {artifact.symbolicTagline}
                  </p>
                )}

                {maskAsComingSoon && (
                  <div className="mt-2 border-t border-brand-text/20 pt-2.5 flex flex-col gap-1">
                    <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-accent-ink">
                      <Clock size={14} className="shrink-0" />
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

              {/* ACTIVE EXHIBIT LEDGER (SPECIMEN OR CENTRAL ARTWORK) */}
              {activeSpecimen || isViewingArtwork ? (
                isViewingArtwork ? (
                  <div className="space-y-4 sm:space-y-5">
                    {/* Active Artwork / Variant Subheader */}
                    <div className="flex items-baseline justify-between gap-4 border-b border-brand-text/25 pb-3">
                      <div>
                        <h2 className="text-xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                          {activeVariant ? activeVariant.name : artifact.name}
                        </h2>
                        {activeVariant?.notes && (
                          <p className="text-xs text-brand-text/75 mt-1 max-w-prose">
                            {activeVariant.notes}
                          </p>
                        )}
                      </div>
                      {cleanText(artifact.artifactId) && (
                        <span className="text-xs font-bold uppercase tracking-widest text-brand-text/75 tabular-nums shrink-0">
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
                              <Clock size={12} className="text-brand-accent-ink shrink-0" />
                            )}
                            <span>{activeVariantAvailability.headlineText}</span>
                          </span>
                          <span className="tabular-nums font-semibold text-brand-text/75">
                            {activeVariantAvailability.sublineText}
                          </span>
                        </div>
                        <div className="h-[3px] w-full bg-brand-text/15 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              !activeVariantAvailability.isPurchasable
                                ? "bg-brand-text/30"
                                : activeVariantAvailability.isUrgent
                                ? "bg-brand-accent-ink"
                                : "bg-brand-text"
                            }`}
                            style={{ width: `${Math.round(activeVariantAvailability.progressRatio * 100)}%` }}
                          />
                        </div>
                        {activeVariantDiffs.length > 0 && (
                          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-brand-text/20 pt-2 text-[11px]">
                            {activeVariantDiffs.map((d) => (
                              <div key={d.key} className="flex flex-col">
                                <dt className="text-brand-text/75 uppercase tracking-wider text-[9.5px]">{d.label}</dt>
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
                              ? "Granted Variant Specimens"
                              : "Select Specimen to Configure"}
                          </h3>
                          <span className="text-[10.5px] text-brand-text/75">Select to configure</span>
                        </div>
                        <div className="divide-y divide-brand-text/15 border-y-2 border-brand-text">
                          {childSpecimens.map((spec, idx) => {
                            const isManualSold =
                              spec.availability === false ||
                              spec.status === "sold_out" ||
                              spec.status === "discontinued";
                            return (
                              <button
                                key={spec.id}
                                type="button"
                                onClick={() => handleSelectSpecimen(spec.id)}
                                className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-left hover:bg-brand-surface transition-colors cursor-pointer group"
                              >
                                <div className="flex items-baseline gap-2.5 min-w-0">
                                  <span className="text-[11px] font-bold text-brand-accent-ink tabular-nums shrink-0">
                                    {cleanText(spec.variantCode) || String(idx + 1).padStart(2, "0")}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-xs sm:text-sm font-bold uppercase text-brand-text group-hover:text-brand-accent-ink transition-colors truncate">
                                      {getSpecimenDisplayTitle(spec)}
                                    </div>
                                    <div className="text-[11px] text-brand-text/75 truncate tabular-nums">
                                      {[
                                        cleanText(spec.type),
                                        cleanText(spec.sku),
                                        isManualSold ? "Sold Out" : "",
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
                  <div className="space-y-3.5">
                    {/* 1. Ultra-Clean Valuation & Scarcity Header */}
                    {(() => {
                      const activeSpecimenOffer = calculateSpecimenOfferPrice(
                        artifact,
                        activeSpecimen,
                        offerTrackingMap,
                        nowMs
                      );
                      const isOfferEligibleForSpecimen = offerState?.allowsSpecimen(activeSpecimen.id, false) ?? false;
                      const minQty = offerState?.offer?.minQuantity || 1;
                      const maxPerOrder = offerState?.offer?.maxPerOrder || 0;
                      return (
                        <div className="border-b border-brand-text/20 pb-2.5 space-y-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <div className="min-w-0">
                              {cleanText(activeSpecimen.variantName) && (
                                <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-brand-accent-ink">
                                  {activeSpecimen.variantName}
                                </span>
                              )}
                              <h2 className="text-xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                                {activeSpecimen.medium}
                              </h2>
                            </div>
                            <div className="text-right shrink-0">
                              {activeSpecimenOffer.hasActiveDiscount ? (
                                <>
                                  <span className="block text-xs sm:text-sm font-mono font-bold line-through text-brand-text/45 tabular-nums">
                                    PKR {activeSpecimenOffer.basePrice.toLocaleString()}
                                  </span>
                                  <span className="text-xl sm:text-3xl font-bold tabular-nums text-brand-accent-ink">
                                    PKR {activeSpecimenOffer.finalPrice.toLocaleString()}
                                  </span>
                                </>
                              ) : (
                                <span className="text-xl sm:text-3xl font-bold tabular-nums text-brand-text">
                                  PKR {activeSpecimen.price.toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>

                          {offerState && offerState.isActive && offerState.offer && (
                            <div className="border border-brand-accent bg-brand-surface px-3 py-2 space-y-1 shadow-[2px_2px_0px_var(--color-ink)]">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono">
                                <span className="font-black uppercase tracking-wider text-brand-accent-ink">
                                  {offerState.badgeText}
                                  {offerState.offer.title ? ` · ${offerState.offer.title}` : ""}
                                </span>
                                {offerState.countdownLabel && offerState.offer.showCountdown !== false && (
                                  <span className="inline-flex items-center gap-1 font-bold uppercase text-brand-text tabular-nums">
                                    <Clock size={11} className="text-brand-accent-ink" />
                                    {offerState.countdownLabel}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-brand-text/80">
                                <span>
                                  {activeSpecimenOffer.hasActiveDiscount
                                    ? `Save PKR ${activeSpecimenOffer.savingsPerUnit.toLocaleString()} per unit on this specimen.`
                                    : !isOfferEligibleForSpecimen
                                    ? offerState.offer.subtitle || "Selective specimens on this artifact qualify for this release offer."
                                    : minQty > 1
                                    ? `Requires ${minQty}+ specimens in bag to unlock ${offerState.discountPercentage}% OFF.`
                                    : offerState.offer.subtitle || offerState.statusSummary}
                                </span>
                                <span className="font-mono font-bold tabular-nums text-brand-text">
                                  {offerState.remainingSpecimens !== null &&
                                  offerState.maxSpecimens !== null &&
                                  offerState.offer.showRemainingUnits !== false
                                    ? `${offerState.remainingSpecimens}/${offerState.maxSpecimens} UNITS LEFT`
                                    : minQty > 1
                                    ? `MIN QTY ${minQty}`
                                    : maxPerOrder > 0
                                    ? `LIMIT ${maxPerOrder}/ORDER`
                                    : ""}
                                </span>
                              </div>
                              {offerState.remainingSpecimens !== null &&
                                offerState.maxSpecimens !== null &&
                                offerState.maxSpecimens > 0 &&
                                offerState.offer.showRemainingUnits !== false && (
                                  <div className="h-[3px] w-full bg-brand-text/15 overflow-hidden">
                                    <div
                                      className="h-full bg-brand-accent-ink transition-all duration-500"
                                      style={{
                                        width: `${Math.max(0, Math.min(100, Math.round((offerState.remainingSpecimens / offerState.maxSpecimens) * 100)))}%`,
                                      }}
                                    />
                                  </div>
                                )}
                            </div>
                          )}

                          {offerState && !offerState.isActive && offerState.hasOffer && offerState.offer?.enabled && (
                            <div className="border border-brand-text/20 bg-brand-bg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono text-brand-text/75">
                              <span className="font-bold uppercase tracking-wider">{offerState.badgeText}</span>
                              <span className="font-semibold uppercase tabular-nums">{offerState.statusSummary}</span>
                            </div>
                          )}

                          {activeVariant && activeVariantAvailability ? (
                            <>
                              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                                <span
                                  className={`font-bold uppercase tracking-wider tabular-nums ${
                                    !activeVariantAvailability.isPurchasable
                                      ? "text-brand-warning"
                                      : activeVariantAvailability.isUrgent
                                      ? "text-brand-accent-ink"
                                      : "text-brand-text"
                                  }`}
                                >
                                  {activeVariantAvailability.headlineText}
                                </span>
                                <span className="text-brand-text/75 font-semibold truncate tabular-nums">
                                  {activeVariantAvailability.sublineText}
                                </span>
                              </div>
                              <div className="h-[3px] w-full bg-brand-text/15 overflow-hidden">
                                <div
                                  className={`h-full transition-all duration-500 ${
                                    !activeVariantAvailability.isPurchasable
                                      ? "bg-brand-text/30"
                                      : activeVariantAvailability.isUrgent
                                      ? "bg-brand-accent-ink"
                                      : "bg-brand-text"
                                  }`}
                                  style={{ width: `${Math.round(activeVariantAvailability.progressRatio * 100)}%` }}
                                />
                              </div>
                            </>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-[10.5px]">
                              <span
                                className={`font-bold uppercase tracking-wider ${
                                  isManualSpecimenSoldOut ? "text-[#ff4500]" : "text-brand-text"
                                }`}
                              >
                                {isManualSpecimenSoldOut ? "Sold Out" : "Available"}
                              </span>
                              {cleanText(activeSpecimen.edition).replace(/\b\d+\s+SPECIMENS\s*(\/\/\s*)?/gi, "").trim() && (
                                <span className="text-brand-text/75 font-semibold truncate">
                                  {cleanText(activeSpecimen.edition).replace(/\b\d+\s+SPECIMENS\s*(\/\/\s*)?/gi, "").trim()}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* 2. Colorway Swatches */}
                    {activeSpecimenColors.length > 0 && (
                      <div className="space-y-1">
                        <span className="block text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand-text/75">
                          {activeSpecimenColors.length > 1 ? "Colorways" : "Colorway"}
                        </span>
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
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="font-bold uppercase tracking-[0.14em] text-brand-text/75">
                              Size
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClick(0.05);
                                setShowSizeGuide(true);
                              }}
                              className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-brand-accent-ink hover:text-brand-text underline underline-offset-4 cursor-pointer"
                            >
                              <Ruler size={11} />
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
                                  aria-pressed={active}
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

                    {/* 3B. Fabric Option (Hoodies & Sweatshirts / Custom Fabrics) */}
                    {(() => {
                      const fabricOptions = getSpecimenFabricOptions(activeSpecimen);
                      if (fabricOptions.length === 0) return null;
                      return (
                        <div className="space-y-1">
                          <span className="block text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand-text/75">
                            Fabric
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {fabricOptions.map((fabric) => {
                              const active = (selectedFabric || fabricOptions[0]) === fabric;
                              return (
                                <button
                                  key={fabric}
                                  type="button"
                                  onClick={() => {
                                    soundManager.playClick(0.05);
                                    setSelectedFabric(fabric);
                                  }}
                                  aria-pressed={active}
                                  className={`px-3 py-1.5 border text-xs font-bold uppercase transition-colors cursor-pointer ${
                                    active
                                      ? "border-brand-text bg-brand-text text-brand-bg shadow-[2px_2px_0px_#ff4500]"
                                      : "border-brand-text/30 bg-brand-bg text-brand-text hover:border-brand-text"
                                  }`}
                                >
                                  {fabric}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Live Configuration Feedback Summary */}
                    {(activeColorObj || selectedSizePreview || selectedFabric) && (
                      <div
                        aria-live="polite"
                        className="text-[10.5px] font-mono uppercase tracking-wider text-brand-text/70 flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5"
                      >
                        <span className="text-brand-text font-bold">Configured:</span>
                        <span>
                          {[
                            activeColorObj?.name,
                            selectedSizePreview ? `Size ${selectedSizePreview}` : "",
                            selectedFabric,
                          ]
                            .filter(Boolean)
                            .join(" / ")}
                        </span>
                      </div>
                    )}

                    {/* 4. PRIMARY DIRECT-TO-POSSESSION CTA */}
                    <div className="pt-0.5 space-y-2">
                      <div className="flex items-stretch gap-2">
                        <button
                          type="button"
                          onClick={() => handleProceedToAcquire(activeSpecimen.id)}
                          disabled={maskAsComingSoon || isSpecimenSoldOut}
                          className={`flex-1 min-w-0 py-3.5 px-4 sm:px-5 border-2 border-brand-text transition-all flex items-center justify-between gap-3 group ${
                            maskAsComingSoon || isSpecimenSoldOut
                              ? "bg-brand-surface text-brand-text/60 cursor-not-allowed"
                              : addedSpecimen
                              ? "bg-brand-text text-brand-bg shadow-[5px_5px_0px_#ff4500] cursor-pointer"
                              : "bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg shadow-[5px_5px_0px_var(--color-ink)] active:translate-x-[2px] active:translate-y-[2px] cursor-pointer"
                          }`}
                        >
                          <span className="text-base sm:text-lg font-bold uppercase tracking-tight flex items-center gap-2 min-w-0">
                            {addedSpecimen ? (
                              <>
                                <Check size={17} />
                                <span>Added to Cart</span>
                              </>
                            ) : maskAsComingSoon || activeVariantAvailability?.isUpcoming ? (
                              <span>Release Upcoming</span>
                            ) : activeVariantAvailability?.isExpired ? (
                              <span>Window Concluded</span>
                            ) : activeVariant && activeVariantAvailability?.isSoldOut ? (
                              <span>Variant Allotted</span>
                            ) : isSpecimenSoldOut ? (
                              <span>Sold Out</span>
                            ) : (
                              <>
                                <ShoppingBag size={17} />
                                <span>Add to Cart</span>
                              </>
                            )}
                          </span>
                          <div className="flex items-center gap-2 text-sm font-bold tabular-nums shrink-0">
                            {(() => {
                              const specOffer = calculateSpecimenOfferPrice(
                                artifact,
                                activeSpecimen,
                                offerTrackingMap,
                                nowMs
                              );
                              return specOffer.hasActiveDiscount ? (
                                <>
                                  <span className="line-through opacity-65 text-xs">
                                    {specOffer.basePrice.toLocaleString()}
                                  </span>
                                  <span>PKR {specOffer.finalPrice.toLocaleString()}</span>
                                </>
                              ) : (
                                <span>PKR {activeSpecimen.price.toLocaleString()}</span>
                              );
                            })()}
                            <ArrowRight
                              size={17}
                              className="group-hover:translate-x-1 transition-transform"
                            />
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={handleToggleWishlist}
                          aria-pressed={isCurrentWishlisted}
                          aria-label={isCurrentWishlisted ? "Remove from saved list" : "Save specimen to wishlist"}
                          title={isCurrentWishlisted ? "Saved to Wishlist" : "Save to Wishlist"}
                          className={`w-12 sm:w-14 shrink-0 border-2 border-brand-text shadow-[5px_5px_0px_var(--color-ink)] flex items-center justify-center transition-colors cursor-pointer ${
                            isCurrentWishlisted
                              ? "bg-brand-accent-ink text-white"
                              : "bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg"
                          }`}
                        >
                          <Bookmark size={18} fill={isCurrentWishlisted ? "currentColor" : "none"} />
                        </button>
                      </div>

                      {setCalculation.specimenCount > 1 && onAddToCart && (
                        <button
                          type="button"
                          onClick={handleProceedToSetAcquire}
                          disabled={!isSetPurchasable}
                          className={`w-full py-2.5 px-4 border-2 border-brand-text text-[11px] font-bold uppercase tracking-wider flex items-center justify-between gap-2 transition-colors ${
                            !isSetPurchasable
                              ? "bg-brand-surface text-brand-text/45 cursor-not-allowed"
                              : addedSet
                              ? "bg-brand-text text-brand-bg cursor-pointer"
                              : "bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg cursor-pointer"
                          }`}
                        >
                          <span className="truncate">
                            {addedSet
                              ? "Complete Set Secured"
                              : `Complete Set${
                                  setOfferPricing.hasOffer
                                    ? ` · ${offerState?.discountPercentage}% Offer Applied`
                                    : setCalculation.hasDiscount
                                    ? ` · Save ${setCalculation.discountPercent}%`
                                    : ""
                                }`}
                          </span>
                          <span className="tabular-nums font-bold shrink-0">
                            {setOfferPricing.hasOffer && (
                              <span className="line-through opacity-60 mr-1.5 text-[10px]">
                                {setOfferPricing.baseSetPrice.toLocaleString()}
                              </span>
                            )}
                            PKR {setOfferPricing.finalSetPrice.toLocaleString()}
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

              {/* 6. SHOWROOM CATALOGUE — Moved Below Acquire Buttons & Technical Specifications */}
              {!maskAsComingSoon &&
                (childSpecimens.length > 0 || cleanText(artifact.graphic) || activeVariant) && (
                  <div className="pt-1 space-y-2">
                    <div className="flex items-baseline justify-between gap-3 border-b border-brand-text/30 pb-1.5">
                      <div className="flex items-baseline gap-2.5">
                        <h2 className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                          Showroom Catalogue
                        </h2>
                      </div>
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
                        const artThumbUrl = activeVariant?.thumbnail || artifact.graphic || "/Logo_NoName.webp";
                        const artFrame = getMiniStackFrameSize(getStackDimensions(artThumbUrl), "mobile");
                        return (
                          <>
                            {hasArtThumb && (
                              <button
                                type="button"
                                onClick={() => handleSelectSpecimen("central_artwork")}
                                aria-pressed={isViewingArtwork}
                                aria-label={`Select ${activeVariant ? activeVariant.name : "Artwork"}`}
                                style={{
                                  transform: isViewingArtwork
                                    ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                    : `translateY(${stackOffsets[0].y}px) rotate(${stackOffsets[0].rotate}deg)`,
                                  zIndex: isViewingArtwork ? 40 : 10,
                                }}
                                className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0"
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
                                      ? "border-brand-accent-ink shadow-[4px_4px_0px_#ff4500]"
                                      : "border-brand-text shadow-[3px_3px_0px_var(--color-ink)]"
                                  }`}
                                  loading="lazy"
                                />
                                <span
                                  className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_var(--color-ink)] truncate max-w-[84px] ${
                                    isViewingArtwork
                                      ? "bg-brand-accent-ink text-white"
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
                                spec.images?.[0] || spec.thumbnailImage || artifact.graphic || "/Logo_NoName.webp";
                              const specFrame = getMiniStackFrameSize(getStackDimensions(specImg), "mobile");
                              const offIdx = hasArtThumb ? idx + 1 : idx;
                              const off = stackOffsets[offIdx % stackOffsets.length];

                              return (
                                <button
                                  key={`mob-cat-${spec.id}`}
                                  type="button"
                                  onClick={() => handleSelectSpecimen(spec.id)}
                                  aria-pressed={isSelected}
                                  aria-label={`Select specimen ${getSpecimenDisplayTitle(spec)}`}
                                  style={{
                                    marginLeft: offIdx === 0 ? "0px" : "-14px",
                                    transform: isSelected
                                      ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                      : `translateY(${off.y}px) rotate(${off.rotate}deg)`,
                                    zIndex: isSelected ? 40 : 10 + offIdx,
                                  }}
                                  className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0"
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
                                        ? "border-brand-accent-ink shadow-[4px_4px_0px_#ff4500]"
                                        : "border-brand-text shadow-[3px_3px_0px_var(--color-ink)]"
                                    }`}
                                    loading="lazy"
                                  />
                                  <span
                                    className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_var(--color-ink)] truncate max-w-[84px] ${
                                      isSelected
                                        ? "bg-brand-accent-ink text-white"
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
                                  ? "bg-brand-accent-ink text-white"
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
                                isViewingArtwork ? "text-brand-bg/85" : "text-brand-text/75"
                              }`}
                            >
                              Master
                            </span>
                          </div>
                        </button>
                      )}

                      {childSpecimens.map((spec, idx) => {
                        const isSelected = !isViewingArtwork && spec.id === activeSpecimen?.id;
                        const isSold =
                          spec.availability === false ||
                          spec.status === "sold_out" ||
                          spec.status === "discontinued";
                        const specImg =
                          spec.images?.[0] || spec.thumbnailImage || artifact.graphic || "/Logo_NoName.webp";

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
                                    ? "bg-brand-accent-ink text-white"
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
                              {(() => {
                                const tileOffer = calculateSpecimenOfferPrice(
                                  artifact,
                                  spec,
                                  offerTrackingMap,
                                  nowMs
                                );
                                return (
                                  <span
                                    className={`text-[10px] font-semibold tabular-nums truncate mt-0.5 ${
                                      isSold
                                        ? "text-brand-warning"
                                        : isSelected
                                        ? "text-brand-accent"
                                        : tileOffer.hasActiveDiscount
                                        ? "text-[#ff4500]"
                                        : "text-brand-text/75"
                                    }`}
                                  >
                                    {isSold
                                      ? "Sold Out"
                                      : tileOffer.hasActiveDiscount
                                      ? `PKR ${tileOffer.finalPrice.toLocaleString()} (${tileOffer.discountPercentage}% OFF)`
                                      : `PKR ${spec.price.toLocaleString()}`}
                                  </span>
                                );
                              })()}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* 7. EDITIONS & VARIANTS — Moved Below Showroom Catalogue */}
              {!maskAsComingSoon && artifactVariants.length > 0 && (
                <section aria-label="Artifact Editions and Variants" className="space-y-2 pt-1">
                  <div className="flex items-baseline justify-between gap-2 border-b border-brand-text/30 pb-1.5">
                    <h2 className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                      Editions &amp; Variants ({String(artifactVariants.length + 1).padStart(2, "0")})
                    </h2>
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
                      const mainImgUrl = artifact.graphic || "/Logo_NoName.webp";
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
                            aria-pressed={isMainActive}
                            aria-label={`Select Main Edition of ${artifact.name}`}
                            style={{
                              transform: isMainActive
                                ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                : `translateY(${stackOffsets[0].y}px) rotate(${stackOffsets[0].rotate}deg)`,
                              zIndex: isMainActive ? 40 : 10,
                            }}
                            className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0"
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
                                  ? "border-brand-accent-ink shadow-[4px_4px_0px_#ff4500]"
                                  : "border-brand-text shadow-[3px_3px_0px_var(--color-ink)]"
                              }`}
                            />
                            <span
                              className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_var(--color-ink)] truncate max-w-[82px] ${
                                isMainActive
                                  ? "bg-brand-accent-ink text-white"
                                  : "bg-brand-text text-brand-bg"
                              }`}
                            >
                              MAIN
                            </span>
                          </button>

                          {artifactVariants.map((variant, vIdx) => {
                            const isSelectedVar = activeVariant?.id === variant.id;
                            const offset = stackOffsets[(vIdx + 1) % stackOffsets.length];
                            const varImgUrl = variant.thumbnail || artifact.graphic || "/Logo_NoName.webp";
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
                                aria-pressed={isSelectedVar}
                                aria-label={`Select variant ${variant.name}`}
                                style={{
                                  marginLeft: "-14px",
                                  transform: isSelectedVar
                                    ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                    : `translateY(${offset.y}px) rotate(${offset.rotate}deg)`,
                                  zIndex: isSelectedVar ? 40 : 11 + vIdx,
                                }}
                                className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0"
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
                                      ? "border-brand-accent-ink shadow-[4px_4px_0px_#ff4500]"
                                      : "border-brand-text shadow-[3px_3px_0px_var(--color-ink)]"
                                  }`}
                                />
                                <span
                                  className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_var(--color-ink)] truncate max-w-[86px] ${
                                    isSelectedVar
                                      ? "bg-brand-accent-ink text-white"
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
                          src={artifact.graphic || "/Logo_NoName.webp"}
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
                          Standard Edition
                        </div>
                      </div>
                    </button>

                    {artifactVariants.map((variant, vIdx) => {
                      const isSelectedVar = activeVariant?.id === variant.id;
                      const vAvail = getArtifactVariantAvailabilityState(variant, trackingMap, nowMs);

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
                              src={variant.thumbnail || artifact.graphic || "/Logo_NoName.webp"}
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
                                    : "text-brand-text"
                                }
                              >
                                {vAvail.badgeText}
                              </span>
                            </div>
                            <div className="text-sm font-bold uppercase tracking-tight truncate">
                              {variant.name}
                            </div>
                            <div
                              className={`text-[11px] truncate ${
                                isSelectedVar ? "text-brand-bg/70" : "text-brand-text/60"
                              }`}
                            >
                              {variant.colorway || variant.focalLanguage || "Limited Variant"}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          </div>
        </section>

        {/* ─── 2. COMPLETE ARTIFACT SET — COMPACT FEATURE BAND ─── */}
        {!maskAsComingSoon && setCalculation.specimenCount > 1 && (
          <section
            aria-label="Complete Artifact Set Bundle"
            className="py-6 sm:py-10 border-b border-brand-text/20"
          >
            <div className="bg-brand-text text-brand-bg border-2 border-brand-text shadow-[6px_6px_0px_#ff4500] p-4 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2.5 max-w-2xl">
                <h2 className="text-xl sm:text-2xl font-bold uppercase tracking-tight leading-none">
                  {artifact.name} — Complete Set
                  {setCalculation.hasDiscount ? ` · ${setCalculation.discountPercent}% Off` : ""}
                </h2>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs text-brand-bg/75">
                  {setCalculation.availableSpecimens.map((spec, idx) => (
                    <React.Fragment key={spec.id}>
                      {idx > 0 && <span aria-hidden="true" className="text-brand-bg/30">/</span>}
                      <span className="font-semibold text-brand-bg/90">{spec.medium}</span>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 lg:shrink-0 border-t lg:border-t-0 pt-4 lg:pt-0 border-brand-bg/20">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-brand-bg/60 mr-1">
                      Size:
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
                            ? "bg-brand-accent-ink text-white border-brand-accent-ink"
                            : "bg-transparent text-brand-bg/85 border-brand-bg/30 hover:border-brand-bg"
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>

                  {setFabricOptions.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-brand-bg/75 mr-1">
                        Fabric:
                      </span>
                      {setFabricOptions.map((fab) => {
                        const isSelected =
                          (setFabricOptions.includes(setWearableFabric)
                            ? setWearableFabric
                            : setFabricOptions[0]) === fab;
                        return (
                          <button
                            key={fab}
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.04);
                              setSetWearableFabric(fab);
                            }}
                            aria-pressed={isSelected}
                            className={`px-2.5 py-1 text-[11px] font-bold uppercase border transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-brand-accent-ink text-white border-brand-accent-ink"
                                : "bg-transparent text-brand-bg/85 border-brand-bg/30 hover:border-brand-bg"
                            }`}
                          >
                            {fab}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="text-left sm:text-right tabular-nums">
                    {(setCalculation.hasDiscount || setOfferPricing.hasOffer) && (
                      <span className="text-xs text-brand-bg/65 line-through mr-2">
                        PKR{" "}
                        {(setOfferPricing.hasOffer
                          ? setOfferPricing.baseSetPrice
                          : setCalculation.individualTotal
                        ).toLocaleString()}
                      </span>
                    )}
                    <span className="text-2xl sm:text-3xl font-bold text-brand-bg">
                      PKR {setOfferPricing.finalSetPrice.toLocaleString()}
                    </span>
                  </div>
                </div>

                {onAddToCart && (
                  <button
                    type="button"
                    onClick={handleProceedToSetAcquire}
                    disabled={!isSetPurchasable}
                    className={`px-5 py-3.5 text-xs font-bold uppercase tracking-wider border-2 border-brand-bg/30 transition-colors inline-flex items-center justify-center gap-2 shrink-0 ${
                      !isSetPurchasable
                        ? "bg-brand-bg/15 text-brand-bg/60 cursor-not-allowed"
                        : addedSet
                        ? "bg-brand-bg text-brand-text cursor-pointer"
                        : "bg-brand-accent-ink hover:bg-brand-bg text-white hover:text-brand-text cursor-pointer"
                    }`}
                  >
                    <span>
                      {addedSet
                        ? "Complete Set Added"
                        : !isSetPurchasable
                        ? "Unavailable"
                        : "Add Complete Set to Cart"}
                    </span>
                    <ArrowRight size={15} />
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ─── 3. COLLAPSIBLE STORY & SYMBOLIC PILLARS ─── */}
        {(narrativeEntries.length > 0 || activePillars.length > 0) && (
          <section
            aria-label="Artifact Narrative and Pillars"
            className="border-b border-brand-text/20"
          >
            <button
              type="button"
              onClick={() => {
                soundManager.playToggle(0.05);
                setShowStoryAndPillars((prev) => !prev);
              }}
              aria-expanded={showStoryAndPillars}
              className="w-full py-4 flex items-center justify-between text-left cursor-pointer group"
            >
              <div>
                <h2 className="text-sm sm:text-base font-bold uppercase tracking-tight text-brand-text group-hover:text-brand-accent-ink transition-colors">
                  Artifact Story &amp; Symbolic Pillars
                </h2>
              </div>
              <ChevronDown
                size={16}
                className={`transition-transform duration-200 shrink-0 ${
                  showStoryAndPillars ? "rotate-180 text-brand-accent-ink" : "text-brand-text/75"
                }`}
              />
            </button>

            {showStoryAndPillars && (
              <div className="pb-8 pt-2 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start border-t border-brand-text/15">
                {narrativeEntries.length > 0 && (
                  <div className={`${activePillars.length > 0 ? "lg:col-span-5" : "lg:col-span-12"} space-y-4`}>
                    {narrativeEntries.map((entry) => (
                      <div key={entry.label} className="space-y-1.5 pb-4 border-b border-brand-text/15 last:border-b-0 last:pb-0">
                        <span className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-brand-text/75 block">
                          {entry.label}
                        </span>
                        <p className="text-sm text-brand-text leading-relaxed max-w-prose">
                          {entry.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {activePillars.length > 0 && (
                  <div className={`${narrativeEntries.length > 0 ? "lg:col-span-7" : "lg:col-span-12"} divide-y divide-brand-text/20 border-t lg:border-t-0 border-brand-text/20`}>
                    {activePillars.map((pillar) => (
                      <div
                        key={pillar.num}
                        className="py-4 grid grid-cols-12 gap-3 sm:gap-5 items-start"
                      >
                        <div className="col-span-2">
                          <span className="text-2xl sm:text-3xl font-bold text-brand-accent-ink tabular-nums leading-none block">
                            {pillar.num}
                          </span>
                        </div>
                        <div className="col-span-10 space-y-1">
                          <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-brand-text">
                            {pillar.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-brand-text/85 leading-relaxed max-w-prose">
                            {pillar.body}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* ─── 4. COLLAPSIBLE SPECIMENS COMPARISON INDEX ─── */}
        {!maskAsComingSoon && childSpecimens.length > 1 && (
          <section
            aria-label="Specimens Comparison Matrix"
            className="border-b border-brand-text/20"
          >
            <button
              type="button"
              onClick={() => {
                soundManager.playToggle(0.05);
                setShowComparisonMatrix((prev) => !prev);
              }}
              aria-expanded={showComparisonMatrix}
              className="w-full py-4 flex items-center justify-between text-left cursor-pointer group"
            >
              <div>
                <h2 className="text-sm sm:text-base font-bold uppercase tracking-tight text-brand-text group-hover:text-brand-accent-ink transition-colors">
                  Compare All Specimens
                </h2>
              </div>
              <ChevronDown
                size={16}
                className={`transition-transform duration-200 shrink-0 ${
                  showComparisonMatrix ? "rotate-180 text-brand-accent-ink" : "text-brand-text/75"
                }`}
              />
            </button>

            {showComparisonMatrix && (
            <div className="overflow-x-auto border-t-2 border-brand-text pb-4">
              <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b-2 border-brand-text text-[11px] font-bold uppercase tracking-wider text-brand-text/75">
                    <th className="py-3 pr-4">Specimen</th>
                    <th className="py-3 px-4">SKU</th>
                    {matrixHasType && <th className="py-3 px-4">Type</th>}
                    {matrixHasMaterial && <th className="py-3 px-4">Material &amp; Weight</th>}
                    {matrixHasFitOrDim && <th className="py-3 px-4">Fit / Format</th>}
                    {matrixHasPrint && <th className="py-3 px-4">Print &amp; Finish</th>}
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 pl-4 text-right">Valuation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-text/15">
                  {childSpecimens.map((spec) => {
                    const isCurrent = !isViewingArtwork && spec.id === activeSpecimen?.id;
                    const sold =
                      spec.availability === false ||
                      spec.status === "sold_out" ||
                      spec.status === "discontinued";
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
                        tabIndex={0}
                        role="button"
                        aria-label={`Inspect ${getSpecimenDisplayTitle(spec)}`}
                        onClick={() => handleSelectSpecimen(spec.id, true)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleSelectSpecimen(spec.id, true);
                          }
                        }}
                        className={`cursor-pointer transition-colors ${
                          isCurrent ? "bg-brand-surface font-semibold" : "hover:bg-brand-surface/60"
                        }`}
                      >
                        <td className="py-3 pr-4 font-bold text-brand-text whitespace-nowrap">
                          <span className={isCurrent ? "text-brand-accent-ink" : undefined}>
                            {getSpecimenDisplayTitle(spec)}
                          </span>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-brand-text/75 whitespace-nowrap">
                          {cleanText(spec.sku) || "—"}
                        </td>
                        {matrixHasType && (
                          <td className="py-3 px-4 text-brand-text/80">{cleanText(spec.type) || "—"}</td>
                        )}
                        {matrixHasMaterial && (
                          <td className="py-3 px-4 text-brand-text/80">{matWeight || "—"}</td>
                        )}
                        {matrixHasFitOrDim && (
                          <td className="py-3 px-4 text-brand-text/80">{fitDim || "—"}</td>
                        )}
                        {matrixHasPrint && (
                          <td className="py-3 px-4 text-brand-text/80">{printFinish || "—"}</td>
                        )}
                        <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                          <span
                            className={sold ? "text-[#ff4500]" : "text-brand-text"}
                          >
                            {sold ? "Sold Out" : "Available"}
                          </span>
                        </td>
                        <td className="py-3 pl-4 text-right font-bold tabular-nums whitespace-nowrap">
                          {(() => {
                            const rowOffer = calculateSpecimenOfferPrice(
                              artifact,
                              spec,
                              offerTrackingMap,
                              nowMs
                            );
                            if (rowOffer.hasActiveDiscount) {
                              return (
                                <span className="inline-flex items-baseline gap-1.5 justify-end">
                                  <span className="text-[10.5px] line-through text-brand-text/45 font-medium">
                                    PKR {rowOffer.basePrice.toLocaleString()}
                                  </span>
                                  <span className="text-brand-accent-ink font-black">
                                    PKR {rowOffer.finalPrice.toLocaleString()}
                                  </span>
                                </span>
                              );
                            }
                            return <>PKR {spec.price.toLocaleString()}</>;
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
          </section>
        )}
      </div>

      {/* Fullscreen Image Lightbox Modal */}
      {showFullscreenImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen artifact view"
          className="fixed inset-0 z-[100] bg-black/95 flex flex-col items-center justify-center p-4"
          onClick={() => setShowFullscreenImage(false)}
        >
          <div className="absolute top-4 right-4 flex items-center gap-2 z-30">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                soundManager.playToggle(0.05);
                setIsLightboxZoomed((prev) => !prev);
              }}
              aria-pressed={isLightboxZoomed}
              aria-label={isLightboxZoomed ? "Zoom out" : "Zoom in"}
              className={`p-2 border transition-colors cursor-pointer ${
                isLightboxZoomed
                  ? "bg-[#ff4500] text-white border-[#ff4500]"
                  : "bg-black/60 text-white border-white/30 hover:border-white"
              }`}
            >
              {isLightboxZoomed ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
            </button>
            <button
              type="button"
              onClick={() => setShowFullscreenImage(false)}
              className="p-2 text-white hover:text-brand-accent transition-colors cursor-pointer"
              aria-label="Close fullscreen viewer"
            >
              <X size={24} />
            </button>
          </div>

          {displayImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick(0.08);
                  setActiveImageIndex((prev) => (prev === 0 ? displayImages.length - 1 : prev - 1));
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-2.5 bg-white/10 hover:bg-brand-accent-ink text-white transition-colors z-30 cursor-pointer"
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
                className="absolute right-4 top-1/2 -translate-y-1/2 p-2.5 bg-white/10 hover:bg-brand-accent-ink text-white transition-colors z-30 cursor-pointer"
                aria-label="Next fullscreen image"
              >
                <ChevronRight size={20} />
              </button>
            </>
          )}

          <div
            className={`relative max-h-[85vh] max-w-[90vw] flex items-center justify-center overflow-hidden ${
              isLightboxZoomed ? "cursor-zoom-out" : "cursor-zoom-in"
            }`}
            onClick={(e) => {
              e.stopPropagation();
              setIsLightboxZoomed((prev) => !prev);
            }}
          >
            <img
              src={currentImageUrl}
              alt={artifact.name}
              referrerPolicy="no-referrer"
              className={`max-h-[85vh] max-w-[90vw] object-contain transition-transform duration-300 ${
                isLightboxZoomed ? "scale-150" : "scale-100"
              }`}
            />
            {showCentralWatermark && !isLightboxZoomed && (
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
