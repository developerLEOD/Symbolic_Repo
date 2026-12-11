import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Minus,
  Plus,
  Box,
  Layers,
  ShieldCheck,
  Truck,
  Ruler,
  X,
  ArrowRight,
  Share2,
  ShoppingBag,
  MessageCircle,
  Clock,
} from "lucide-react";
import { Artifact, Specimen, CartItem, Product } from "../types";
import {
  calculateArtifactSetPrice,
  getSpecimenArchitectureSpecs,
  isArtifactComingSoon,
  formatArtifactSequenceLabel,
} from "../lib/artifactService";
import { soundManager } from "../lib/soundEffects";
import { buildWhatsAppProductInquiry, getWhatsAppUrl, STUDIO_WHATSAPP_LOCAL_DISPLAY } from "../lib/whatsappService";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import { useAuth } from "../lib/AuthContext";
import { useSpecimenTrackingMap } from "../lib/specimenTrackingService";
import {
  getArtifactVariantAvailabilityState,
  getArtifactVariantDifferentiators,
  getGrantedSpecimensForVariant,
  getSpecimenDisplayTitle,
  getVariantAvailabilityState,
  getVariantDifferentiators,
  resolveVariantRule,
  useRealtimeNow,
} from "../lib/variantAvailability";

interface ArtifactAcquisitionPageProps {
  artifact?: Artifact | null;
  specimens?: Specimen[];
  product?: Product | null;
  initialSpecimenId?: string;
  initialVariantId?: string;
  onBackToSpec: () => void;
  onAddToCart: (item: CartItem) => void;
  onOpenLedger?: () => void;
}

export default function ArtifactAcquisitionPage({
  artifact,
  specimens = [],
  product,
  initialSpecimenId,
  initialVariantId,
  onBackToSpec,
  onAddToCart,
  onOpenLedger,
}: ArtifactAcquisitionPageProps) {
  const { isOwner } = useAuth();
  const trackingMap = useSpecimenTrackingMap();
  const [searchParams] = useSearchParams();
  const queryMode = searchParams.get("mode");
  const querySpecimen = searchParams.get("specimen") || searchParams.get("specimenId") || initialSpecimenId;
  const queryVariant = searchParams.get("variant") || searchParams.get("variantId") || initialVariantId;

  const artifactVariants = artifact && Array.isArray(artifact.variants) ? artifact.variants : [];
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(() => {
    if (queryVariant && artifactVariants.some((v) => v.id === queryVariant)) {
      return queryVariant;
    }
    return null;
  });

  useEffect(() => {
    if (queryVariant && artifactVariants.some((v) => v.id === queryVariant)) {
      setSelectedVariantId(queryVariant);
    }
  }, [queryVariant, artifactVariants]);

  const activeVariant = selectedVariantId
    ? artifactVariants.find((v) => v.id === selectedVariantId) || null
    : null;

  const rawChildSpecimens = artifact
    ? specimens.filter(
        (s) =>
          s.parentArtifactId === artifact.id ||
          s.parentArtifactId === artifact.artifactId ||
          artifact.specimenIds?.includes(s.id)
      )
    : [];

  // Strict filtering: if an Artifact Variant is active, ONLY specimens granted images appear
  const grantedEntries = getGrantedSpecimensForVariant(activeVariant, rawChildSpecimens);
  const childSpecimens: Specimen[] = grantedEntries.map(({ specimen, images }) => ({
    ...specimen,
    images,
    thumbnailImage: images[0] || specimen.thumbnailImage,
  }));

  const hasAnyReleaseWindow =
    rawChildSpecimens.some((s) => resolveVariantRule(s) === "release_window") ||
    artifactVariants.some((v) => v.availabilityRule === "release_window" || Boolean(v.releaseWindowEnd));
  const nowMs = useRealtimeNow(Boolean(artifact) && hasAnyReleaseWindow);

  const [acquisitionMode, setAcquisitionMode] = useState<"individual" | "set">(() =>
    queryMode === "set" ? "set" : "individual"
  );

  const [selectedSpecimenId, setSelectedSpecimenId] = useState<string>(() => {
    if (querySpecimen && childSpecimens.some((s) => s.id === querySpecimen)) {
      return querySpecimen;
    }
    return childSpecimens[0]?.id || "";
  });

  useEffect(() => {
    if (childSpecimens.length === 0) {
      setSelectedSpecimenId("");
    } else if (!childSpecimens.some((s) => s.id === selectedSpecimenId)) {
      setSelectedSpecimenId(childSpecimens[0].id);
    }
  }, [childSpecimens, selectedSpecimenId]);

  useEffect(() => {
    if (queryMode === "set") {
      setAcquisitionMode("set");
    }
  }, [queryMode]);

  const activeSpecimen = childSpecimens.find((s) => s.id === selectedSpecimenId) || childSpecimens[0];
  const activeAvailability = activeSpecimen
    ? getVariantAvailabilityState(activeSpecimen, trackingMap, nowMs)
    : null;
  const activeVariantAvailability = activeVariant
    ? getArtifactVariantAvailabilityState(activeVariant, trackingMap, nowMs)
    : null;
  const activeDifferentiators = activeVariant
    ? getArtifactVariantDifferentiators(activeVariant, artifact)
    : activeSpecimen
    ? getVariantDifferentiators(activeSpecimen, artifact)
    : [];
  const specimenCapQty = activeAvailability
    ? Math.max(1, activeAvailability.remainingQuantity || (activeAvailability.hasReleaseWindow ? 10 : 1))
    : 1;
  const variantCapQty =
    activeVariantAvailability && activeVariantAvailability.totalLimit > 0
      ? Math.max(1, activeVariantAvailability.remainingQuantity)
      : specimenCapQty;
  const maxSelectableQty = activeVariant
    ? Math.max(1, Math.min(specimenCapQty, variantCapQty))
    : specimenCapQty;

  const [selectedSize, setSelectedSize] = useState<string>("");
  const [selectedColor, setSelectedColor] = useState<string>("");
  const [quantity, setQuantity] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [setWearableSize, setSetWearableSize] = useState<string>("L");
  const [addedIndividual, setAddedIndividual] = useState(false);
  const [addedSet, setAddedSet] = useState(false);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (activeSpecimen) {
      if (activeSpecimen.availableSizes && activeSpecimen.availableSizes.length > 0) {
        setSelectedSize(activeSpecimen.availableSizes[0]);
      } else {
        setSelectedSize("Standard");
      }

      if (activeSpecimen.availableColors && activeSpecimen.availableColors.length > 0) {
        setSelectedColor(activeSpecimen.availableColors[0].name);
      } else {
        setSelectedColor(activeSpecimen.color || "Standard");
      }

      setActiveImageIndex(0);
      setQuantity(1);
    }
  }, [selectedSpecimenId, activeSpecimen]);

  useEffect(() => {
    setQuantity((q) => Math.max(1, Math.min(q, maxSelectableQty)));
  }, [maxSelectableQty]);

  const [legacySelectedOptions, setLegacySelectedOptions] = useState<{ [key: string]: string }>({});
  const [legacyQuantity, setLegacyQuantity] = useState(1);
  const [legacyAdded, setLegacyAdded] = useState(false);

  useEffect(() => {
    if (product && !artifact) {
      const initialOpts: { [key: string]: string } = {};
      if (product.availableSizes && product.availableSizes.length > 0) {
        initialOpts["Size"] = product.availableSizes[0];
      }
      if (product.availableColors && product.availableColors.length > 0) {
        initialOpts["Color"] = product.availableColors[0].name;
      }
      setLegacySelectedOptions(initialOpts);
    }
  }, [product, artifact]);

  const setCalculation = artifact
    ? calculateArtifactSetPrice(artifact, childSpecimens)
    : {
        availableSpecimens: [],
        individualTotal: 0,
        setPrice: 0,
        savings: 0,
        discountPercent: 0,
        specimenCount: 0,
        hasDiscount: false,
      };

  const setBlockedSpecimen = setCalculation.availableSpecimens.find(
    (s) => !getVariantAvailabilityState(s, trackingMap, nowMs).isPurchasable
  );
  const isSetPurchasable = setCalculation.availableSpecimens.length > 0 && !setBlockedSpecimen;

  const displayImages = activeSpecimen?.images?.length
    ? activeSpecimen.images
    : activeVariant?.thumbnail
    ? [activeVariant.thumbnail]
    : artifact?.images?.length
    ? artifact.images
    : [artifact?.graphic || product?.graphic || "/Logo_NoName.jpg"];

  const isVariantBlocked = Boolean(
    activeVariant && activeVariantAvailability && !activeVariantAvailability.isPurchasable
  );
  const isSpecimenSoldOut =
    !activeSpecimen ||
    !activeAvailability ||
    !activeAvailability.isPurchasable ||
    isVariantBlocked;

  const handleAcquireSpecimen = () => {
    if (!activeSpecimen || isSpecimenSoldOut || !artifact) return;
    soundManager.playClick();

    const options: { [key: string]: string } = {};
    if (activeVariant) options["Variant"] = activeVariant.name;
    if (activeVariant?.focalLanguage || activeSpecimen.focalLanguage) {
      options["Language"] = activeVariant?.focalLanguage || activeSpecimen.focalLanguage!;
    }
    if (selectedSize) options["Size"] = selectedSize;
    if (selectedColor) options["Color"] = selectedColor;
    if (activeSpecimen.type) options["Type"] = activeSpecimen.type;

    const variantLabel = activeVariant ? ` (${activeVariant.name})` : "";
    const cartItem: CartItem = {
      id: `${activeSpecimen.id}_${activeVariant?.id || "main"}_${selectedSize}_${selectedColor}`.replace(
        /\s+/g,
        "_"
      ),
      productId: activeSpecimen.id,
      specimenId: activeSpecimen.id,
      artifactId: artifact.id,
      variantId: activeVariant?.id,
      variantName: activeVariant?.name,
      variantCode: activeVariant?.code,
      variantGraphic: activeVariant?.thumbnail,
      name: `${artifact.name}${variantLabel} — ${getSpecimenDisplayTitle(activeSpecimen)}`,
      price: activeSpecimen.price,
      quantity,
      image: displayImages[0] || activeVariant?.thumbnail || artifact.graphic,
      categoryLabel: activeSpecimen.mediumCategory?.toUpperCase() || "SPECIMEN",
      medium: getSpecimenDisplayTitle(activeSpecimen),
      options,
    };

    onAddToCart(cartItem);
    setAddedIndividual(true);
    setTimeout(() => setAddedIndividual(false), 2400);
  };

  const handleAcquireSet = () => {
    if (!artifact || !isSetPurchasable || setCalculation.availableSpecimens.length === 0) return;
    soundManager.playClick();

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
      image: artifact.graphic || displayImages[0],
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
    setTimeout(() => setAddedSet(false), 2400);
  };

  const handleLegacyAcquire = () => {
    if (!product) return;
    soundManager.playClick();

    const cartItem: CartItem = {
      id: `${product.id}_${JSON.stringify(legacySelectedOptions)}`,
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: legacyQuantity,
      image: product.graphic || product.images?.[0] || "/Logo_NoName.jpg",
      categoryLabel: product.medium?.toUpperCase() || product.categoryId?.toUpperCase() || "ARTIFACT",
      options: legacySelectedOptions,
    };

    onAddToCart(cartItem);
    setLegacyAdded(true);
    setTimeout(() => setLegacyAdded(false), 2400);
  };

  const handleShare = () => {
    soundManager.playClick();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  // Legacy Product Fallback View
  if (!artifact && product) {
    return (
      <div className="min-h-screen bg-brand-bg text-brand-text selection:bg-brand-accent selection:text-white pb-24">
        <div className="sticky top-14 sm:top-16 z-40 bg-brand-bg/95 backdrop-blur-md border-b border-brand-text/20 px-4 sm:px-6 lg:px-8 py-2.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBackToSpec}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text text-[11px] font-bold uppercase tracking-wider cursor-pointer"
            >
              <ArrowLeft size={13} />
              <span>Return to Specifications</span>
            </button>
            <span className="text-[11px] font-bold uppercase tracking-widest text-brand-accent truncate">
              Acquisition Protocol · {product.name}
            </span>
          </div>
        </div>

        <div className="max-w-3xl mx-auto px-4 py-12 space-y-6">
          <div className="border-t-2 border-b-2 border-brand-text py-8 space-y-6">
            <div>
              <h1 className="text-3xl sm:text-5xl font-bold uppercase tracking-tight text-brand-text">
                {product.name}
              </h1>
              <p className="text-sm text-brand-text/75 mt-2 max-w-prose">{product.description}</p>
            </div>

            <div className="py-4 border-y border-brand-text/20 flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-text/60">
                Acquisition Valuation
              </span>
              <span className="text-3xl font-bold tabular-nums text-brand-text">
                PKR {product.price.toLocaleString()}
              </span>
            </div>

            <div className="space-y-5">
              {product.availableSizes && product.availableSizes.length > 0 && (
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider block mb-2 text-brand-text/70">
                    Size
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {product.availableSizes.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setLegacySelectedOptions((prev) => ({ ...prev, Size: sz }))}
                        className={`px-4 py-2 text-xs font-bold border-2 uppercase cursor-pointer ${
                          legacySelectedOptions["Size"] === sz
                            ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#ff4500]"
                            : "bg-brand-bg text-brand-text border-brand-text/30 hover:border-brand-text"
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider block mb-2 text-brand-text/70">
                  Quantity
                </span>
                <div className="inline-flex items-center border-2 border-brand-text bg-brand-bg">
                  <button
                    type="button"
                    onClick={() => setLegacyQuantity((q) => Math.max(1, q - 1))}
                    className="p-2.5 hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="px-5 font-bold tabular-nums">{legacyQuantity}</span>
                  <button
                    type="button"
                    onClick={() => setLegacyQuantity((q) => q + 1)}
                    className="p-2.5 hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLegacyAcquire}
                className="w-full py-4 bg-brand-accent text-white hover:bg-brand-text text-sm sm:text-base font-bold uppercase tracking-wider border-2 border-brand-text shadow-[6px_6px_0px_#050505] cursor-pointer transition-colors"
              >
                {legacyAdded
                  ? "Specimen Secured to Ledger"
                  : `Acquire Specimen • PKR ${(product.price * legacyQuantity).toLocaleString()}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!artifact) {
    return null;
  }

  // Coming Soon Pre-Launch Non-Owner Guard
  if (isArtifactComingSoon(artifact) && !isOwner) {
    const artifactSequenceLabel = formatArtifactSequenceLabel(artifact, 0);
    return (
      <div className="min-h-screen bg-brand-bg text-brand-text pb-24">
        <div className="sticky top-14 sm:top-16 z-40 bg-brand-bg/95 backdrop-blur-md border-b border-brand-text/20 px-4 sm:px-6 lg:px-8 py-2.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                soundManager.playClick();
                onBackToSpec();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-[11px] font-bold uppercase tracking-wider cursor-pointer"
            >
              <ArrowLeft size={13} />
              <span>Return to Announcement</span>
            </button>
            <span className="bg-brand-accent text-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest">
              Coming Soon
            </span>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-6 border-2 border-brand-text bg-white aspect-[4/5] shadow-[8px_8px_0px_#050505]">
            <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} variant="detail" />
          </div>

          <div className="md:col-span-6 space-y-5">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-brand-accent block">
              {artifactSequenceLabel.toUpperCase()} · {artifact.launchDate || "Upcoming Launch"}
            </span>
            <h1 className="text-3xl sm:text-5xl font-bold uppercase tracking-tight text-brand-text leading-[0.94]">
              {artifact.name}
            </h1>
            <p className="text-sm sm:text-base text-brand-text/80 leading-relaxed max-w-prose">
              {artifact.launchAnnouncement ||
                artifact.shortDescription ||
                "This artifact is announced prior to launch. Physical specimens and acquisition open on release day."}
            </p>
            <button
              type="button"
              onClick={() => {
                soundManager.playClick();
                onBackToSpec();
              }}
              className="px-6 py-3.5 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white text-xs font-bold uppercase tracking-wider border-2 border-brand-text shadow-[4px_4px_0px_#050505] cursor-pointer transition-colors"
            >
              Back to Artifact Dossier
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeTotal = (activeSpecimen?.price || 0) * quantity;
  const activeImgSrc =
    displayImages[activeImageIndex] || activeSpecimen?.thumbnailImage || artifact.graphic;

  return (
    <div className="min-h-screen bg-brand-bg text-brand-text selection:bg-brand-accent selection:text-white pb-24">
      {/* Sticky Architectural Utility Strip */}
      <div className="sticky top-14 sm:top-16 z-40 bg-brand-bg/95 backdrop-blur-md border-b border-brand-text/20 px-4 sm:px-6 lg:px-8 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundManager.playClick();
                onBackToSpec();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
            >
              <ArrowLeft size={13} />
              <span>Specifications</span>
            </button>

            <nav aria-label="Breadcrumb" className="hidden md:flex items-center gap-2 text-[11px] uppercase tracking-wider text-brand-text/55 truncate">
              <span className="truncate">{artifact.collectionName || "Archive"}</span>
              <span aria-hidden="true">/</span>
              <span className="text-brand-text font-bold truncate">{artifact.name}</span>
              <span aria-hidden="true">/</span>
              <span className="text-brand-accent font-bold">Acquisition Desk</span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenLedger && (
              <button
                type="button"
                onClick={() => {
                  soundManager.playClick();
                  onOpenLedger();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-[11px] font-bold uppercase tracking-wider cursor-pointer"
              >
                <ShoppingBag size={13} />
                <span className="hidden sm:inline">View Ledger</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleShare}
              className="p-2 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text/40 transition-colors cursor-pointer"
              title="Copy acquisition link"
              aria-label="Copy acquisition link"
            >
              {copiedLink ? <Check size={14} className="text-emerald-700" /> : <Share2 size={14} />}
            </button>
          </div>
        </div>
      </div>

      {/* Main 12-Col Asymmetric Atelier Workspace */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-start">
          {/* LEFT STAGE (6 Cols · Sticky on Desktop): Active Exhibition Pedestal + Multi-Angle + Physical DNA */}
          <div className="lg:col-span-6 lg:sticky lg:top-28 space-y-6">
            {acquisitionMode === "individual" && activeSpecimen ? (
              <>
                <div className="relative aspect-[4/5] bg-brand-surface neo-stripe-subtle border-2 border-brand-text shadow-[8px_8px_0px_#050505] flex items-center justify-center overflow-hidden">
                  <img
                    src={activeImgSrc}
                    alt={`${artifact.name} ${activeSpecimen.medium}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-5 sm:p-9 relative z-[1]"
                  />

                  {(activeImgSrc === artifact.graphic ||
                    (!displayImages[activeImageIndex] && !activeSpecimen.thumbnailImage)) && (
                    <ArtifactWatermark
                      artifactName={artifact.name}
                      artifactId={artifact.artifactId}
                      collectionName={artifact.collectionName}
                      variant="subtle"
                    />
                  )}

                  {/* Top-Left Exhibit Placard */}
                  <div className="absolute top-3.5 left-3.5 z-10 flex items-center gap-2 bg-brand-text text-brand-bg px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em]">
                    <span className="text-brand-accent">
                      {activeSpecimen.variantCode ||
                        String(
                          Math.max(1, childSpecimens.findIndex((s) => s.id === activeSpecimen.id) + 1)
                        ).padStart(2, "0")}
                    </span>
                    <span aria-hidden="true" className="text-brand-bg/35">·</span>
                    <span>{activeSpecimen.medium}</span>
                    {activeSpecimen.sku && (
                      <>
                        <span aria-hidden="true" className="text-brand-bg/35">·</span>
                        <span className="text-brand-bg/75 tabular-nums">{activeSpecimen.sku}</span>
                      </>
                    )}
                  </div>

                  {/* Top-Right Scarcity Status */}
                  <div className="absolute top-3.5 right-3.5 z-10">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1.5 border border-brand-text tabular-nums ${
                        isSpecimenSoldOut
                          ? "bg-brand-warning text-white"
                          : activeAvailability?.isUrgent
                          ? "bg-brand-accent text-white"
                          : "bg-brand-bg text-brand-text"
                      }`}
                    >
                      {activeAvailability?.badgeText || (isSpecimenSoldOut ? "Allotted" : "In Stock")}
                    </span>
                  </div>
                </div>

                {/* Multi-Angle Preview Contact Strip */}
                {displayImages.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {displayImages.map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.04);
                          setActiveImageIndex(i);
                        }}
                        className={`w-14 h-16 shrink-0 border-2 bg-brand-surface p-1 transition-all cursor-pointer ${
                          activeImageIndex === i
                            ? "border-brand-accent shadow-[3px_3px_0px_#ff4500]"
                            : "border-brand-text/30 hover:border-brand-text"
                        }`}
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

                {/* Unboxed Physical DNA & Differentiators Ledger */}
                {(activeDifferentiators.length > 0 ||
                  getSpecimenArchitectureSpecs(activeSpecimen).length > 0) && (
                  <div>
                    <div className="flex items-baseline justify-between pb-2 border-b-2 border-brand-text">
                      <span className="text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                        Physical Specification DNA
                      </span>
                      <span className="text-[11px] uppercase tracking-wider text-brand-text/55">
                        {getSpecimenDisplayTitle(activeSpecimen)}
                      </span>
                    </div>
                    <dl className="divide-y divide-brand-text/15 border-b-2 border-brand-text text-xs">
                      {activeDifferentiators.map((diff) => (
                        <div key={diff.key} className="py-2.5 flex justify-between gap-4">
                          <dt className="text-brand-text/60">{diff.label}</dt>
                          <dd className="font-bold text-brand-accent text-right">{diff.value}</dd>
                        </div>
                      ))}
                      {getSpecimenArchitectureSpecs(activeSpecimen).map((specItem, idx) => (
                        <div key={idx} className="py-2.5 flex justify-between gap-4">
                          <dt className="text-brand-text/60">{specItem.label}</dt>
                          <dd className="font-semibold text-brand-text text-right">{specItem.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </>
            ) : acquisitionMode === "set" && setCalculation.availableSpecimens.length > 0 ? (
              /* Set Mode Left Stage: Architectural Contact Collage + Manifest */
              <div className="space-y-6">
                <div className="border-2 border-brand-text bg-brand-surface p-4 sm:p-5 shadow-[8px_8px_0px_#050505]">
                  <div className="flex items-baseline justify-between border-b-2 border-brand-text pb-2.5 mb-4">
                    <span className="text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                      Series Manifest · {setCalculation.specimenCount} Physical Pieces
                    </span>
                    <span className="text-xs font-bold uppercase text-brand-accent tabular-nums">
                      {artifact.artifactId || "SERIES"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {setCalculation.availableSpecimens.map((spec, idx) => {
                      const specImg = spec.images?.[0] || spec.thumbnailImage || artifact.graphic;
                      return (
                        <div
                          key={`set-preview-${spec.id}`}
                          className="border border-brand-text bg-brand-bg flex flex-col justify-between"
                        >
                          <div className="relative aspect-square w-full overflow-hidden flex items-center justify-center bg-white">
                            <img
                              src={specImg}
                              alt={spec.medium}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain p-2 select-none pointer-events-none"
                            />
                            <span className="absolute bottom-0 left-0 px-1.5 py-0.5 bg-brand-text text-brand-bg text-[10px] font-bold tabular-nums">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                          </div>
                          <div className="px-2 py-1.5 border-t border-brand-text/20">
                            <div className="text-[11px] font-bold uppercase text-brand-text truncate">
                              {spec.medium}
                            </div>
                            <div className="text-[10px] font-bold text-brand-accent tabular-nums">
                              PKR {spec.price.toLocaleString()}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Set Itemized Manifest List */}
                <div>
                  <div className="pb-2 border-b-2 border-brand-text text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                    Included Archival Manifest
                  </div>
                  <div className="divide-y divide-brand-text/15 border-b-2 border-brand-text text-xs">
                    {setCalculation.availableSpecimens.map((spec, idx) => (
                      <div key={spec.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Check size={13} className="text-emerald-700 shrink-0" />
                          <span className="font-bold uppercase text-brand-text truncate">
                            {String(idx + 1).padStart(2, "0")} · {spec.medium}
                          </span>
                          <span className="text-brand-text/55 truncate">
                            {spec.material || "Canonical"}
                          </span>
                        </div>
                        <span className="font-bold text-brand-text tabular-nums shrink-0">
                          PKR {spec.price.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* Fallback exhibition canvas if variant has 0 granted specimens */
              <div className="aspect-[4/5] bg-brand-surface border-2 border-brand-text shadow-[8px_8px_0px_#050505] flex items-center justify-center p-8">
                <img
                  src={activeVariant?.thumbnail || artifact.graphic || "/Logo_NoName.jpg"}
                  alt={artifact.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
            )}
          </div>

          {/* RIGHT ATELIER DESK (6 Cols): Integrated Header + Mode Toggle + Variants + Specimen Grid + Configurator */}
          <div className="lg:col-span-6 space-y-7">
            {/* Editorial Acquisition Header */}
            <header className="space-y-4 pb-6 border-b-2 border-brand-text">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold uppercase tracking-[0.14em] text-brand-text/60">
                <span className="text-brand-accent">Acquisition Protocol</span>
                <span aria-hidden="true">·</span>
                <span>{artifact.artifactId || "SYM-ART"}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {childSpecimens.length} {childSpecimens.length === 1 ? "Specimen" : "Specimens"}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                <h1 className="text-3xl sm:text-5xl font-bold uppercase tracking-[-0.03em] text-brand-text leading-[0.92]">
                  Acquire {artifact.name}
                </h1>
                {artifact.inscription && (
                  <span
                    className="text-3xl sm:text-4xl font-bold text-brand-accent leading-none shrink-0"
                    dir="rtl"
                  >
                    {artifact.inscription}
                  </span>
                )}
              </div>

              <p className="text-xs sm:text-sm text-brand-text/75 leading-relaxed max-w-prose">
                Configure physical parameters, variant edition availability, and direct atelier allotment.
              </p>

              {/* Unified Mode Switcher */}
              {setCalculation.specimenCount > 1 && (
                <div className="grid grid-cols-2 border-2 border-brand-text">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setAcquisitionMode("individual");
                    }}
                    className={`py-3 px-3 text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                      acquisitionMode === "individual"
                        ? "bg-brand-text text-brand-bg"
                        : "bg-brand-bg text-brand-text hover:bg-brand-surface"
                    }`}
                  >
                    <Layers
                      size={14}
                      className={acquisitionMode === "individual" ? "text-brand-accent" : ""}
                    />
                    <span>Individual ({childSpecimens.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setAcquisitionMode("set");
                    }}
                    className={`py-3 px-3 text-[11px] sm:text-xs font-bold uppercase tracking-wider border-l-2 border-brand-text transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                      acquisitionMode === "set"
                        ? "bg-brand-accent text-white"
                        : "bg-brand-bg text-brand-text hover:bg-brand-surface"
                    }`}
                  >
                    <Box size={14} />
                    <span>
                      Complete Set
                      {setCalculation.hasDiscount ? ` · Save ${setCalculation.discountPercent}%` : ""}
                    </span>
                  </button>
                </div>
              )}
            </header>

            {acquisitionMode === "individual" ? (
              <div className="space-y-7">
                {/* 01 // Edition & Variant Selector (Only if artifact has variants) */}
                {artifactVariants.length > 0 && (
                  <section aria-label="Edition Variant Selector" className="space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                        01 · Select Edition ({artifactVariants.length + 1})
                      </h2>
                      <span className="text-[11px] text-brand-text/55">
                        Filters granted specimens &amp; scarcity
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playToggle(0.06);
                          setSelectedVariantId(null);
                        }}
                        className={`p-2.5 border-2 text-left flex items-center gap-3 transition-all cursor-pointer ${
                          !activeVariant
                            ? "border-brand-text bg-brand-text text-brand-bg shadow-[4px_4px_0px_#ff4500]"
                            : "border-brand-text/35 bg-brand-surface/70 hover:border-brand-text text-brand-text"
                        }`}
                      >
                        <img
                          src={artifact.graphic}
                          alt="Main Edition"
                          className="w-11 h-12 object-contain bg-brand-bg border border-brand-text/40 shrink-0 p-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">
                            MAIN // 00
                          </div>
                          <div className="text-xs font-bold uppercase truncate">
                            Main Edition
                          </div>
                          <div
                            className={`text-[10px] tabular-nums ${
                              !activeVariant ? "text-brand-bg/70" : "text-brand-text/60"
                            }`}
                          >
                            {rawChildSpecimens.length} Specimens
                          </div>
                        </div>
                      </button>

                      {artifactVariants.map((v, vIdx) => {
                        const isVarSelected = activeVariant?.id === v.id;
                        const vAvail = getArtifactVariantAvailabilityState(v, trackingMap, nowMs);
                        const vGranted = rawChildSpecimens.filter(
                          (s) => (v.specimenImages?.[s.id] || []).length > 0
                        ).length;

                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              soundManager.playToggle(0.08);
                              setSelectedVariantId(v.id);
                            }}
                            className={`p-2.5 border-2 text-left flex items-center gap-3 transition-all cursor-pointer ${
                              isVarSelected
                                ? "border-brand-text bg-brand-text text-brand-bg shadow-[4px_4px_0px_#ff4500]"
                                : "border-brand-text/35 bg-brand-surface/70 hover:border-brand-text text-brand-text"
                            }`}
                          >
                            <img
                              src={v.thumbnail || artifact.graphic}
                              alt={v.name}
                              className="w-11 h-12 object-contain bg-brand-bg border border-brand-text/40 shrink-0 p-0.5"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider tabular-nums">
                                <span className={isVarSelected ? "text-brand-accent" : "text-brand-text/60"}>
                                  {v.code || `VAR-0${vIdx + 1}`}
                                </span>
                                <span
                                  className={
                                    vAvail.isSoldOut || vAvail.isExpired
                                      ? "text-brand-warning"
                                      : "text-brand-accent"
                                  }
                                >
                                  {vAvail.badgeText}
                                </span>
                              </div>
                              <div className="text-xs font-bold uppercase truncate">{v.name}</div>
                              <div
                                className={`text-[10px] tabular-nums ${
                                  isVarSelected ? "text-brand-bg/70" : "text-brand-text/60"
                                }`}
                              >
                                {vGranted} Granted
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {activeVariant && activeVariantAvailability && (
                      <div className="border-y border-brand-text/20 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold uppercase text-brand-accent flex items-center gap-1.5">
                          {activeVariantAvailability.hasReleaseWindow && <Clock size={12} />}
                          <span>
                            {activeVariant.name}: {activeVariantAvailability.headlineText}
                          </span>
                        </span>
                        <span className="font-semibold text-brand-text/65 tabular-nums">
                          {activeVariantAvailability.sublineText}
                        </span>
                      </div>
                    )}
                  </section>
                )}

                {/* 02 // Specimen Plates Contact Grid (Cleanly bounded inside 6-col rail) */}
                <section aria-label="Specimen Plate Selector" className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                      {artifactVariants.length > 0 ? "02 · Choose Specimen" : "01 · Choose Specimen"}
                    </h2>
                    <span className="text-[11px] text-brand-text/55">
                      {activeVariant
                        ? `${childSpecimens.length} granted in ${activeVariant.name}`
                        : "Select plate to configure"}
                    </span>
                  </div>

                  {activeVariant && childSpecimens.length === 0 ? (
                    <div className="border-y border-dashed border-brand-text/30 py-6 text-xs text-brand-text/70">
                      No physical specimens have granted variant imagery for {activeVariant.name} yet. Switch to Main Edition or grant specimen images in Studio.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {childSpecimens.map((spec, idx) => {
                        const isSelected = spec.id === selectedSpecimenId;
                        const specState = getVariantAvailabilityState(spec, trackingMap, nowMs);
                        const isSold = !specState.isPurchasable;
                        const specImg = spec.images?.[0] || spec.thumbnailImage || artifact.graphic;

                        return (
                          <button
                            key={spec.id}
                            type="button"
                            onClick={() => {
                              soundManager.playClick();
                              setSelectedSpecimenId(spec.id);
                            }}
                            className={`group text-left border-2 transition-all cursor-pointer flex flex-col justify-between ${
                              isSelected
                                ? "border-brand-text bg-brand-text text-brand-bg shadow-[4px_4px_0px_#ff4500]"
                                : "border-brand-text/35 bg-brand-surface/70 hover:border-brand-text text-brand-text"
                            }`}
                          >
                            <div className="relative aspect-[4/3] w-full bg-brand-bg overflow-hidden flex items-center justify-center">
                              <img
                                src={specImg}
                                alt={getSpecimenDisplayTitle(spec)}
                                referrerPolicy="no-referrer"
                                className={`w-full h-full object-contain p-2 select-none pointer-events-none ${
                                  isSold ? "opacity-55 grayscale-[40%]" : ""
                                }`}
                              />
                              <span
                                className={`absolute bottom-0 left-0 px-1.5 py-0.5 text-[10px] font-bold uppercase tabular-nums ${
                                  isSelected
                                    ? "bg-brand-accent text-white"
                                    : "bg-brand-text text-brand-bg"
                                }`}
                              >
                                {spec.variantCode || String(idx + 1).padStart(2, "0")}
                              </span>
                              {isSold && (
                                <span className="absolute top-1.5 right-1.5 text-[9px] font-bold uppercase bg-brand-warning text-white px-1.5 py-0.5">
                                  {specState.isExpired
                                    ? "Closed"
                                    : specState.isUpcoming
                                    ? "Soon"
                                    : "Allotted"}
                                </span>
                              )}
                            </div>

                            <div className="p-2.5 space-y-0.5">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-bold uppercase truncate">
                                  {getSpecimenDisplayTitle(spec)}
                                </span>
                                {isSelected && <Check size={12} className="text-brand-accent shrink-0" />}
                              </div>
                              <div className="text-[11px] font-bold text-brand-accent tabular-nums">
                                PKR {spec.price.toLocaleString()}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* 03 // Direct Atelier Valuation & Parameter Console (Clean hairline layout) */}
                {activeSpecimen && (
                  <section aria-label="Specimen Configuration" className="border-t-2 border-brand-text pt-6 space-y-6">
                    {/* Prominent Specimen Price & Scarcity Header */}
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3">
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-text/55 block">
                            Direct Atelier Valuation
                          </span>
                          {activeSpecimen.variantName && (
                            <span className="text-xs font-bold uppercase text-brand-accent block mt-0.5">
                              {activeSpecimen.variantName}
                            </span>
                          )}
                          <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text mt-0.5">
                            {activeSpecimen.medium}
                          </h2>
                          <p className="text-xs text-brand-text/65 mt-0.5">
                            {activeSpecimen.type || "Official Artifact Manifestation"}
                          </p>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-text/55 block">
                            Unit Valuation
                          </span>
                          <div className="text-3xl sm:text-4xl font-bold text-brand-text tracking-tight tabular-nums">
                            PKR {activeSpecimen.price.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      {activeAvailability && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold uppercase tracking-wider text-brand-text flex items-center gap-1.5">
                              {activeAvailability.hasReleaseWindow && (
                                <Clock size={12} className="text-brand-accent shrink-0" />
                              )}
                              <span>{activeAvailability.headlineText}</span>
                            </span>
                            <span className="font-semibold text-brand-text/65 tabular-nums">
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

                    {/* Sizing Controls */}
                    {activeSpecimen.availableSizes && activeSpecimen.availableSizes.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-[0.14em] text-brand-text">
                            Size / Format
                          </span>
                          {activeSpecimen.mediumCategory === "wear" && (
                            <button
                              type="button"
                              onClick={() => setShowSizeGuide(true)}
                              className="text-xs font-bold uppercase text-brand-accent hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Ruler size={13} />
                              <span>Size Guide &amp; Measurements</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                          {activeSpecimen.availableSizes.map((sz) => {
                            const isSelected = selectedSize === sz;
                            return (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => {
                                  soundManager.playClick(0.04);
                                  setSelectedSize(sz);
                                }}
                                className={`py-2.5 px-2 text-center text-xs sm:text-sm font-bold uppercase border-2 transition-all cursor-pointer ${
                                  isSelected
                                    ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#ff4500]"
                                    : "bg-brand-bg text-brand-text border-brand-text/30 hover:border-brand-text"
                                }`}
                              >
                                {sz}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Colorway Selection */}
                    {activeSpecimen.availableColors && activeSpecimen.availableColors.length > 1 && (
                      <div className="space-y-2.5">
                        <span className="text-xs font-bold uppercase tracking-[0.14em] text-brand-text block">
                          Colorway
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {activeSpecimen.availableColors.map((c) => {
                            const isSelected = selectedColor === c.name;
                            return (
                              <button
                                key={c.name}
                                type="button"
                                onClick={() => {
                                  soundManager.playClick(0.04);
                                  setSelectedColor(c.name);
                                }}
                                className={`px-3.5 py-2 text-xs font-bold uppercase border-2 transition-all cursor-pointer flex items-center gap-2 ${
                                  isSelected
                                    ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#ff4500]"
                                    : "bg-brand-bg text-brand-text border-brand-text/30 hover:border-brand-text"
                                }`}
                              >
                                <span
                                  className="w-3 h-3 border border-current shrink-0"
                                  style={{ backgroundColor: c.hex }}
                                />
                                <span>{c.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Quantity Stepper */}
                    <div className="space-y-2.5">
                      <span className="text-xs font-bold uppercase tracking-[0.14em] text-brand-text block">
                        Quantity
                      </span>
                      <div className="flex items-center gap-4">
                        <div className="inline-flex items-center border-2 border-brand-text bg-brand-bg">
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.04);
                              setQuantity((q) => Math.max(1, q - 1));
                            }}
                            disabled={quantity <= 1}
                            className="p-2.5 hover:bg-brand-text hover:text-brand-bg transition-colors disabled:opacity-30 cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            <Minus size={15} />
                          </button>
                          <span className="px-5 font-bold text-base tabular-nums">{quantity}</span>
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.04);
                              setQuantity((q) => Math.min(maxSelectableQty, q + 1));
                            }}
                            disabled={isSpecimenSoldOut || quantity >= maxSelectableQty}
                            className="p-2.5 hover:bg-brand-text hover:text-brand-bg transition-colors disabled:opacity-30 cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus size={15} />
                          </button>
                        </div>

                        <span className="text-xs font-semibold text-brand-text/65 tabular-nums">
                          {isSpecimenSoldOut
                            ? activeAvailability?.headlineText || "Currently Allotted"
                            : `${activeAvailability?.remainingQuantity ?? activeSpecimen.inventory} Available in Archive`}
                        </span>
                      </div>
                    </div>

                    {/* Unboxed Settlement Ledger Line */}
                    <div className="border-y-2 border-brand-text py-4 flex items-baseline justify-between gap-4">
                      <div className="min-w-0">
                        <span className="text-xs font-bold uppercase text-brand-text block truncate">
                          {artifact.name} — {getSpecimenDisplayTitle(activeSpecimen)}
                        </span>
                        <span className="text-xs text-brand-accent font-semibold block mt-0.5">
                          {[selectedSize, selectedColor, `Qty ${quantity}`].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-brand-text/55 block">
                          Total Settlement
                        </span>
                        <span className="text-2xl sm:text-3xl font-bold text-brand-text tabular-nums">
                          PKR {activeTotal.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Primary Acquisition CTA */}
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={handleAcquireSpecimen}
                        disabled={isSpecimenSoldOut}
                        className={`w-full py-4 sm:py-5 px-6 text-sm sm:text-base font-bold uppercase tracking-wider border-2 border-brand-text transition-all flex items-center justify-center gap-3 ${
                          isSpecimenSoldOut
                            ? "bg-stone-300 text-stone-600 border-stone-400 cursor-not-allowed"
                            : addedIndividual
                            ? "bg-emerald-700 text-white border-brand-text shadow-[4px_4px_0px_#050505] cursor-pointer"
                            : "bg-brand-accent text-white hover:bg-brand-text shadow-[6px_6px_0px_#050505] active:translate-x-[2px] active:translate-y-[2px] cursor-pointer"
                        }`}
                      >
                        {addedIndividual ? (
                          <>
                            <Check size={18} />
                            <span>Specimen Secured to Ledger</span>
                          </>
                        ) : activeVariantAvailability && !activeVariantAvailability.isPurchasable ? (
                          <span>Variant {activeVariantAvailability.badgeText}</span>
                        ) : activeAvailability?.isUpcoming ? (
                          <span>Release Window Upcoming ({activeAvailability.badgeText})</span>
                        ) : activeAvailability?.isExpired ? (
                          <span>Release Window Closed</span>
                        ) : isSpecimenSoldOut ? (
                          <span>Specimen Allotted (Sold Out)</span>
                        ) : (
                          <>
                            <ShoppingBag size={18} />
                            <span>
                              Secure {getSpecimenDisplayTitle(activeSpecimen)} • PKR{" "}
                              {activeTotal.toLocaleString()}
                            </span>
                          </>
                        )}
                      </button>

                      {addedIndividual && onOpenLedger && (
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick();
                            onOpenLedger();
                          }}
                          className="w-full py-3.5 px-4 text-xs font-bold uppercase tracking-wider bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white border-2 border-brand-text shadow-[4px_4px_0px_#050505] transition-all flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span>Open Ledger &amp; Complete Order</span>
                          <ArrowRight size={14} />
                        </button>
                      )}

                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-brand-text/65">
                        <div className="flex items-center gap-4">
                          <span className="inline-flex items-center gap-1.5">
                            <ShieldCheck size={13} className="text-brand-accent" />
                            <span>Heavyweight Specimen</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Truck size={13} className="text-brand-accent" />
                            <span>Tracked Nationwide Dispatch</span>
                          </span>
                        </div>

                        <a
                          href={getWhatsAppUrl(
                            buildWhatsAppProductInquiry({
                              name: artifact.name,
                              sku: activeSpecimen.sku,
                              productId: artifact.artifactId,
                              price: activeTotal,
                              medium: activeSpecimen.medium,
                              selectedSize: selectedSize || undefined,
                              selectedColor: selectedColor || undefined,
                            })
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-brand-text hover:text-brand-accent underline underline-offset-4 transition-colors cursor-pointer"
                        >
                          <MessageCircle size={12} />
                          <span>Ask on WhatsApp ({STUDIO_WHATSAPP_LOCAL_DISPLAY})</span>
                        </a>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            ) : (
              /* COMPLETE ARTIFACT SET DESK */
              <div className="space-y-7">
                <div>
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-brand-accent block mb-1">
                    Complete Series Acquisition
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-brand-text">
                    Full {artifact.name} Artifact Set
                  </h2>
                  <p className="text-xs sm:text-sm text-brand-text/70 mt-1">
                    Acquire all {setCalculation.specimenCount} catalogued physical specimens belonging to this symbol in a single release bundle.
                  </p>
                </div>

                {/* Wearable Size Selector */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-[0.14em] text-brand-text">
                      Wearable Specimen Size
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSizeGuide(true)}
                      className="text-xs font-bold uppercase text-brand-accent hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Ruler size={12} />
                      <span>Sizing Matrix</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {["S", "M", "L", "XL"].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.04);
                          setSetWearableSize(sz);
                        }}
                        className={`py-3 text-center text-sm font-bold uppercase border-2 transition-all cursor-pointer ${
                          setWearableSize === sz
                            ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#ff4500]"
                            : "bg-brand-bg text-brand-text border-brand-text/30 hover:border-brand-text"
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                {/* High-Contrast Complete Set Valuation Monolith */}
                <div className="bg-brand-text text-brand-bg border-2 border-brand-text shadow-[6px_6px_0px_#ff4500] p-6 space-y-4">
                  <div className="flex items-baseline justify-between text-xs text-brand-bg/65">
                    <span className="uppercase tracking-wider">Individual Valuation Sum</span>
                    <span className="line-through tabular-nums text-sm">
                      PKR {setCalculation.individualTotal.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-4 border-t border-brand-bg/20 pt-4">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-brand-accent block">
                        Set Privilege Valuation
                      </span>
                      {setCalculation.savings > 0 && (
                        <span className="text-xs font-semibold text-brand-bg/80 block mt-0.5 tabular-nums">
                          Save PKR {setCalculation.savings.toLocaleString()} ({setCalculation.discountPercent}% Off)
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-3xl sm:text-4xl font-bold tabular-nums">
                        PKR {setCalculation.setPrice.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-brand-bg/60 uppercase block">
                        {setCalculation.specimenCount} Specimens Included
                      </span>
                    </div>
                  </div>
                </div>

                {!isSetPurchasable && setBlockedSpecimen && (
                  <div className="p-3.5 border-2 border-brand-warning bg-red-50 text-xs font-bold text-red-900">
                    Complete set paused: {getSpecimenDisplayTitle(setBlockedSpecimen)} is currently unavailable (
                    {getVariantAvailabilityState(setBlockedSpecimen, trackingMap, nowMs).headlineText}).
                  </div>
                )}

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={handleAcquireSet}
                    disabled={!isSetPurchasable}
                    className={`w-full py-4 sm:py-5 px-6 text-sm sm:text-base font-bold uppercase tracking-wider border-2 border-brand-text transition-all flex items-center justify-center gap-3 ${
                      !isSetPurchasable
                        ? "bg-stone-300 text-stone-600 border-stone-400 cursor-not-allowed"
                        : addedSet
                        ? "bg-emerald-700 text-white border-brand-text shadow-[4px_4px_0px_#050505] cursor-pointer"
                        : "bg-brand-accent text-white hover:bg-brand-text shadow-[6px_6px_0px_#050505] active:translate-x-[2px] active:translate-y-[2px] cursor-pointer"
                    }`}
                  >
                    {addedSet ? (
                      <>
                        <Check size={18} />
                        <span>Complete Set Secured to Ledger</span>
                      </>
                    ) : !isSetPurchasable ? (
                      <span>Complete Set Currently Unavailable</span>
                    ) : (
                      <>
                        <Box size={18} />
                        <span>Acquire Complete Set • PKR {setCalculation.setPrice.toLocaleString()}</span>
                      </>
                    )}
                  </button>

                  {addedSet && onOpenLedger && (
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        onOpenLedger();
                      }}
                      className="w-full py-3.5 px-4 text-xs font-bold uppercase tracking-wider bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white border-2 border-brand-text shadow-[4px_4px_0px_#050505] transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Open Ledger &amp; Complete Order</span>
                      <ArrowRight size={14} />
                    </button>
                  )}

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-brand-text/65">
                    <span>Direct Website Order · Tracked Dispatch</span>
                    <a
                      href={getWhatsAppUrl(
                        buildWhatsAppProductInquiry({
                          name: `Complete ${artifact.name} Set`,
                          sku: `${(artifact.artifactId || "ART").toUpperCase()}-SET`,
                          productId: artifact.artifactId,
                          price: setCalculation.setPrice,
                          medium: `Complete Set (${setCalculation.specimenCount} Specimens)`,
                        })
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-brand-text hover:text-brand-accent underline underline-offset-4 transition-colors cursor-pointer"
                    >
                      <MessageCircle size={12} />
                      <span>Ask about set on WhatsApp ({STUDIO_WHATSAPP_LOCAL_DISPLAY})</span>
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Sizing Specifications Modal */}
      {showSizeGuide && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-3 sm:p-4 overflow-hidden"
          onClick={() => setShowSizeGuide(false)}
        >
          <div
            className="bg-brand-surface border-2 border-brand-text p-5 sm:p-6 max-w-lg w-full max-h-[82dvh] sm:max-h-[88dvh] overflow-y-auto overscroll-contain shadow-[8px_8px_0px_#050505]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-3 mb-4">
              <h3 className="text-base font-bold uppercase text-brand-text">
                Heavyweight Archival Sizing Matrix
              </h3>
              <button
                type="button"
                onClick={() => setShowSizeGuide(false)}
                className="p-1.5 hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                aria-label="Close sizing matrix"
              >
                <X size={16} />
              </button>
            </div>

            <table className="w-full text-left text-xs uppercase border-collapse mb-4">
              <thead>
                <tr className="border-b-2 border-brand-text bg-brand-bg">
                  <th className="p-2.5">Size</th>
                  <th className="p-2.5">Chest (IN)</th>
                  <th className="p-2.5">Length (IN)</th>
                  <th className="p-2.5">Shoulder (IN)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-text/20">
                <tr>
                  <td className="p-2.5 font-bold">S</td>
                  <td className="p-2.5 tabular-nums">21.5&quot;</td>
                  <td className="p-2.5 tabular-nums">28.0&quot;</td>
                  <td className="p-2.5 tabular-nums">20.5&quot;</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-bold">M</td>
                  <td className="p-2.5 tabular-nums">22.5&quot;</td>
                  <td className="p-2.5 tabular-nums">29.0&quot;</td>
                  <td className="p-2.5 tabular-nums">21.5&quot;</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-bold">L</td>
                  <td className="p-2.5 tabular-nums">23.5&quot;</td>
                  <td className="p-2.5 tabular-nums">30.0&quot;</td>
                  <td className="p-2.5 tabular-nums">22.5&quot;</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-bold">XL</td>
                  <td className="p-2.5 tabular-nums">24.5&quot;</td>
                  <td className="p-2.5 tabular-nums">31.0&quot;</td>
                  <td className="p-2.5 tabular-nums">23.5&quot;</td>
                </tr>
              </tbody>
            </table>
            <p className="text-xs text-brand-text/65">
              Engineered with an authentic boxy drop-shoulder cut. Size down one step for a tailored profile.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
