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
  ChevronRight,
  MessageCircle,
  Clock
} from "lucide-react";
import { Artifact, Specimen, CartItem, Product, ProductVariant } from "../types";
import {
  calculateArtifactSetPrice,
  getSpecimenArchitectureSpecs,
  isArtifactComingSoon,
  formatArtifactSequenceLabel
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
  useRealtimeNow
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
  onOpenLedger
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

  // All raw child specimens for the active artifact
  const rawChildSpecimens = artifact 
    ? specimens.filter(s => 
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

  // Acquisition mode: "individual" or "set"
  const [acquisitionMode, setAcquisitionMode] = useState<"individual" | "set">(() => 
    queryMode === "set" ? "set" : "individual"
  );

  // Selected specimen for individual configuration
  const [selectedSpecimenId, setSelectedSpecimenId] = useState<string>(() => {
    if (querySpecimen && childSpecimens.some(s => s.id === querySpecimen)) {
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

  const activeSpecimen = childSpecimens.find(s => s.id === selectedSpecimenId) || childSpecimens[0];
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
  const variantCapQty = activeVariantAvailability && activeVariantAvailability.totalLimit > 0
    ? Math.max(1, activeVariantAvailability.remainingQuantity)
    : specimenCapQty;
  const maxSelectableQty = activeVariant
    ? Math.max(1, Math.min(specimenCapQty, variantCapQty))
    : specimenCapQty;

  // Options for active specimen
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [selectedColor, setSelectedColor] = useState<string>("");
  const [quantity, setQuantity] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  // Set acquisition options
  const [setWearableSize, setSetWearableSize] = useState<string>("L");

  // State feedback
  const [addedIndividual, setAddedIndividual] = useState(false);
  const [addedSet, setAddedSet] = useState(false);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Sync size & color whenever selected specimen changes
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

  // Fallback support for legacy Product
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

  // Calculation for complete set bundle
  const setCalculation = artifact 
    ? calculateArtifactSetPrice(artifact, childSpecimens)
    : { availableSpecimens: [], individualTotal: 0, setPrice: 0, savings: 0, discountPercent: 0, specimenCount: 0, hasDiscount: false };

  const setBlockedSpecimen = setCalculation.availableSpecimens.find(
    (s) => !getVariantAvailabilityState(s, trackingMap, nowMs).isPurchasable
  );
  const isSetPurchasable = setCalculation.availableSpecimens.length > 0 && !setBlockedSpecimen;

  // Specimen images (respecting active variant)
  const displayImages = activeSpecimen?.images?.length
    ? activeSpecimen.images
    : activeVariant?.thumbnail
      ? [activeVariant.thumbnail]
      : (artifact?.images?.length ? artifact.images : [artifact?.graphic || product?.graphic || "/Logo_NoName.jpg"]);

  const isVariantBlocked = Boolean(activeVariant && activeVariantAvailability && !activeVariantAvailability.isPurchasable);
  const isSpecimenSoldOut =
    !activeSpecimen ||
    !activeAvailability ||
    !activeAvailability.isPurchasable ||
    isVariantBlocked;

  // Handle acquiring individual specimen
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
      id: `${activeSpecimen.id}_${activeVariant?.id || "main"}_${selectedSize}_${selectedColor}`.replace(/\s+/g, "_"),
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
      options
    };

    onAddToCart(cartItem);
    setAddedIndividual(true);
    setTimeout(() => setAddedIndividual(false), 2400);
  };

  // Handle acquiring complete artifact set
  const handleAcquireSet = () => {
    if (!artifact || !isSetPurchasable || setCalculation.availableSpecimens.length === 0) return;
    soundManager.playClick();

    const includedSpecimens = setCalculation.availableSpecimens.map(spec => ({
      specimenId: spec.id,
      medium: spec.medium,
      price: spec.price,
      size: (spec.mediumCategory === "wear" || spec.availableSizes?.includes(setWearableSize)) 
        ? setWearableSize 
        : (spec.availableSizes?.[0] || "Standard"),
      color: spec.color || spec.availableColors?.[0]?.name || "Standard"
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
        "Edition": "Complete Physical Series",
        "Wearable Size": setWearableSize,
        "Total Specimens": `${setCalculation.specimenCount} Pieces`
      }
    };

    onAddToCart(cartItem);
    setAddedSet(true);
    setTimeout(() => setAddedSet(false), 2400);
  };

  // Handle legacy product add to cart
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
      options: legacySelectedOptions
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

  // If rendering legacy product
  if (!artifact && product) {
    return (
      <div className="min-h-screen bg-transparent text-brand-text font-mono selection:bg-brand-text selection:text-white pb-24">
        {/* Top Header Navigation */}
        <div className="sticky top-14 sm:top-16 z-40 bg-brand-surface/95 backdrop-blur-md border-b-2 border-brand-text px-4 py-3 flex items-center justify-between shadow-[0_2px_0px_#050505]">
          <button
            type="button"
            onClick={onBackToSpec}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text text-xs font-black uppercase shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>RETURN TO SPECIFICATIONS</span>
          </button>
          <span className="text-xs font-black uppercase text-brand-accent">
            ACQUISITION PROTOCOL // {product.name}
          </span>
        </div>

        <div className="max-w-4xl mx-auto px-4 py-10 space-y-8">
          <div className="border-2 border-brand-text bg-brand-surface p-6 shadow-[6px_6px_0px_#050505]">
            <h1 className="text-2xl sm:text-4xl font-black uppercase text-brand-text">{product.name}</h1>
            <p className="text-xs uppercase text-brand-text/70 mt-1">{product.description}</p>
            
            {/* Price display ONLY on this page */}
            <div className="mt-6 pt-4 border-t-2 border-brand-text flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase text-brand-text/60">ACQUISITION VALUATION:</span>
              <span className="text-3xl font-black text-brand-text">Rs. {product.price.toLocaleString()} PKR</span>
            </div>

            <div className="mt-6 space-y-4">
              {product.availableSizes && product.availableSizes.length > 0 && (
                <div>
                  <span className="text-[10px] font-black uppercase block mb-1">SPECIFICATION // SIZE</span>
                  <div className="flex gap-2">
                    {product.availableSizes.map(sz => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setLegacySelectedOptions(prev => ({ ...prev, Size: sz }))}
                        className={`px-4 py-2 text-xs font-black border uppercase ${
                          legacySelectedOptions["Size"] === sz ? "bg-brand-text text-brand-bg border-brand-text" : "bg-brand-bg text-brand-text border-brand-text/50"
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <span className="text-[10px] font-black uppercase block mb-1">QUANTITY</span>
                <div className="flex items-center gap-3">
                  <div className="flex items-center border-2 border-brand-text bg-brand-bg">
                    <button
                      type="button"
                      onClick={() => setLegacyQuantity(q => Math.max(1, q - 1))}
                      className="p-2 hover:bg-brand-text hover:text-white"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="px-4 font-black">{legacyQuantity}</span>
                    <button
                      type="button"
                      onClick={() => setLegacyQuantity(q => q + 1)}
                      className="p-2 hover:bg-brand-text hover:text-white"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLegacyAcquire}
                className="w-full py-4 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white text-base font-black uppercase border-2 border-brand-text shadow-[4px_4px_0px_#050505] cursor-pointer mt-4"
              >
                {legacyAdded ? "SPECIMEN SECURED TO LEDGER" : `ACQUIRE SPECIMEN • Rs. ${(product.price * legacyQuantity).toLocaleString()} PKR`}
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

  if (isArtifactComingSoon(artifact) && !isOwner) {
    const artifactSequenceLabel = formatArtifactSequenceLabel(artifact, 0);
    return (
      <div className="min-h-screen bg-transparent text-brand-text font-mono pb-24">
        <div className="sticky top-14 sm:top-16 z-40 bg-brand-surface/95 backdrop-blur-md border-b-2 border-brand-text px-4 py-3 flex items-center justify-between shadow-[0_2px_0px_#050505]">
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onBackToSpec();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-xs font-black uppercase shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>RETURN TO ANNOUNCEMENT</span>
          </button>
          <span className="bg-[#ff4500] text-white px-2.5 py-0.5 text-[10px] font-black uppercase">
            COMING SOON!
          </span>
        </div>

        <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
          <div className="border-2 border-brand-text bg-white aspect-[4/5] max-w-md mx-auto shadow-[8px_8px_0px_#050505]">
            <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} variant="detail" />
          </div>

          <div className="border-2 border-brand-text bg-brand-surface p-6 shadow-[6px_6px_0px_#050505] space-y-3 text-center">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#ff4500] block">
              {artifactSequenceLabel.toUpperCase()} // {artifact.launchDate || "UPCOMING LAUNCH"}
            </span>
            <h1 className="text-2xl sm:text-3xl font-black uppercase text-brand-text">
              {artifact.name}
            </h1>
            <p className="text-xs font-bold uppercase text-brand-text/80 max-w-xl mx-auto">
              {artifact.launchAnnouncement || artifact.shortDescription || "This artifact is announced prior to launch. Physical specimens and acquisition open on release day."}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  soundManager.playClick();
                  onBackToSpec();
                }}
                className="px-6 py-3 bg-brand-text text-brand-bg hover:bg-[#ff4500] hover:text-white text-xs font-black uppercase border-2 border-brand-text shadow-[3px_3px_0px_#050505] cursor-pointer transition-colors"
              >
                BACK TO ARTIFACT DOSSIER
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeTotal = (activeSpecimen?.price || 0) * quantity;

  return (
    <div className="min-h-screen bg-transparent text-brand-text font-mono selection:bg-brand-text selection:text-white pb-24">
      {/* Background Architectural Grid Pattern */}
      <div className="fixed inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#050505_1px,transparent_1px)] [background-size:24px_24px]" />

      {/* Top Header Navigation Bar */}
      <div className="sticky top-14 sm:top-16 z-40 bg-brand-surface/95 backdrop-blur-md border-b-2 border-brand-text px-4 py-3 flex items-center justify-between shadow-[0_2px_0px_#050505]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onBackToSpec();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-xs font-black uppercase shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>RETURN TO SPECIFICATIONS</span>
          </button>

          <div className="hidden sm:flex items-center gap-2 text-[10px] text-brand-text/60">
            <span>ARCHIVE</span>
            <span>//</span>
            <span className="text-brand-text font-bold uppercase">{artifact.collectionName}</span>
            <span>//</span>
            <span className="text-brand-accent font-black uppercase">{artifact.name}</span>
            <span>//</span>
            <span className="bg-brand-accent text-white px-1.5 py-0.2 font-black uppercase text-[9px]">
              ACQUISITION SUITE
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onOpenLedger && (
            <button
              type="button"
              onClick={() => {
                soundManager.playClick();
                onOpenLedger();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-xs font-black uppercase shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
            >
              <ShoppingBag size={14} />
              <span className="hidden sm:inline">VIEW LEDGER</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleShare}
            className="p-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
            title="Copy acquisition link"
          >
            {copiedLink ? <Check size={16} className="text-emerald-600" /> : <Share2 size={16} />}
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        
        {/* ─── 1. ARTIFACT IDENTIFICATION & ACQUISITION SUITE HERO ─── */}
        <div className="border-2 border-brand-text bg-brand-surface p-5 sm:p-7 shadow-[6px_6px_0px_#050505] mb-8 relative">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-brand-text pb-4 mb-4">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="font-mono text-[9.5px] font-black uppercase tracking-wider bg-brand-accent text-white px-2 py-0.5">
                  ACQUISITION PROTOCOL
                </span>
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/60 border border-brand-text/30 px-2 py-0.5">
                  CODE: {artifact.artifactId || "SYM-ART"}
                </span>
                <span className="font-mono text-[9.5px] font-black uppercase text-brand-text bg-brand-bg border border-brand-text/40 px-2 py-0.5">
                  {childSpecimens.length} SPECIMENS CATALOGUED
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl md:text-5xl font-mono font-black uppercase tracking-tight text-brand-text leading-none">
                ACQUIRE {artifact.name}
              </h1>
            </div>

            {/* Arabic Inscription Plaque */}
            {artifact.inscription && (
              <div className="bg-brand-bg border-2 border-brand-text px-4 py-2 shadow-[3px_3px_0px_#050505] flex items-center justify-center shrink-0">
                <span className="font-serif text-2xl sm:text-3xl font-black text-brand-accent leading-none" dir="rtl">
                  {artifact.inscription.startsWith('#') ? artifact.inscription : `# ${artifact.inscription}`}
                </span>
              </div>
            )}
          </div>

          <p className="text-xs sm:text-sm font-mono font-bold uppercase text-brand-text/80 leading-relaxed max-w-4xl">
            Select what specimens you wish to acquire, configure specific physical parameters (sizing, fit, quantity), and review verified atelier valuation.
          </p>

          {/* Mode Switcher: Individual Specimen vs Complete Set */}
          {setCalculation.specimenCount > 1 && (
            <div className="mt-6 pt-5 border-t border-brand-text/20 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundManager.playClick();
                  setAcquisitionMode("individual");
                }}
                className={`px-4 py-2.5 font-mono text-xs font-black uppercase tracking-wider border-2 transition-all cursor-pointer flex items-center gap-2 ${
                  acquisitionMode === "individual"
                    ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#050505]"
                    : "bg-brand-bg text-brand-text border-brand-text/40 hover:border-brand-text"
                }`}
              >
                <Layers size={14} className={acquisitionMode === "individual" ? "text-brand-accent" : ""} />
                <span>CHOOSE INDIVIDUAL SPECIMEN ({childSpecimens.length} AVAILABLE)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundManager.playClick();
                  setAcquisitionMode("set");
                }}
                className={`px-5 py-3 font-mono text-xs sm:text-sm font-black uppercase tracking-wider border-2 transition-all cursor-pointer flex items-center gap-2.5 ${
                  acquisitionMode === "set"
                    ? "bg-brand-accent text-white border-brand-text shadow-[4px_4px_0px_#050505]"
                    : "bg-brand-accent text-white border-brand-text hover:bg-brand-text shadow-[4px_4px_0px_#050505]"
                }`}
              >
                <Box size={16} />
                <span>ACQUIRE FULL SET (SAVE {setCalculation.discountPercent}%)</span>
              </button>
            </div>
          )}
        </div>

        {/* ─── 2. ACQUISITION CONFIGURATOR VIEW ─── */}
        {acquisitionMode === "individual" ? (
          <div>
            {/* Edition / Variant Selector (ONLY shown when artifact has variants) */}
            {artifactVariants.length > 0 && (
              <div className="mb-8 border-2 border-brand-text bg-brand-surface p-4 sm:p-5 shadow-[4px_4px_0px_#050505] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-text/20 pb-2">
                  <span className="text-xs font-mono font-black uppercase tracking-wider text-brand-text flex items-center gap-1.5">
                    <Layers size={14} className="text-brand-accent" />
                    <span>EDITION VARIANT SELECTOR</span>
                  </span>
                  <span className="text-[10px] font-mono font-bold uppercase text-brand-text/60">
                    Switching edition updates granted specimens &amp; scarcity tracking
                  </span>
                </div>

                <div className="flex flex-nowrap items-stretch gap-3 overflow-x-auto pb-1 snap-x snap-mandatory">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playToggle(0.06);
                      setSelectedVariantId(null);
                    }}
                    className={`shrink-0 w-[180px] snap-start p-2.5 border-2 text-left flex items-center gap-2.5 cursor-pointer ${
                      !activeVariant
                        ? "border-brand-accent bg-brand-bg ring-1 ring-brand-accent"
                        : "border-brand-text/40 bg-brand-bg hover:border-brand-text"
                    }`}
                  >
                    <img
                      src={artifact.graphic}
                      alt="Main Edition"
                      className="w-11 h-11 object-contain border border-brand-text/30 shrink-0"
                    />
                    <div className="min-w-0 font-mono">
                      <div className="text-[10px] font-black uppercase text-brand-text truncate">MAIN EDITION</div>
                      <div className="text-[8.5px] font-bold uppercase text-brand-text/60">
                        {rawChildSpecimens.length} SPECIMENS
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
                        className={`shrink-0 w-[215px] snap-start p-2.5 border-2 text-left flex items-center gap-2.5 cursor-pointer ${
                          isVarSelected
                            ? "border-brand-accent bg-brand-bg ring-1 ring-brand-accent shadow-[3px_3px_0px_#ff4500]"
                            : "border-brand-text/40 bg-brand-bg hover:border-brand-text"
                        }`}
                      >
                        <img
                          src={v.thumbnail || artifact.graphic}
                          alt={v.name}
                          className="w-11 h-11 object-contain border border-brand-text/30 shrink-0"
                        />
                        <div className="min-w-0 font-mono">
                          <div className="text-[10px] font-black uppercase text-brand-text truncate">
                            {v.code || `VAR-0${vIdx + 1}`} · {v.name}
                          </div>
                          <div className="text-[8px] font-black uppercase text-brand-accent tabular-nums truncate">
                            {vAvail.badgeText}
                          </div>
                          <div className="text-[7.5px] font-bold uppercase text-brand-text/60">
                            {vGranted} SPECIMENS GRANTED
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {activeVariant && activeVariantAvailability && (
                  <div className="bg-brand-bg border border-brand-text p-3 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="font-black uppercase text-brand-accent flex items-center gap-1.5">
                      {activeVariantAvailability.hasReleaseWindow && <Clock size={12} />}
                      <span>{activeVariant.name}: {activeVariantAvailability.headlineText}</span>
                    </span>
                    <span className="font-bold uppercase text-brand-text/70 tabular-nums">
                      {activeVariantAvailability.sublineText}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Step 1: Choose What Specimens to Buy */}
            <div className="mb-8">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-b-2 border-brand-text pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 bg-brand-accent" />
                  <h2 className="text-sm sm:text-base font-mono font-black uppercase tracking-tight text-brand-text">
                    STEP 01 // CHOOSE SPECIMEN TO ACQUIRE
                  </h2>
                </div>
                <span className="text-[10px] font-mono font-bold uppercase text-brand-text/60">
                  {activeVariant
                    ? `Granted for ${activeVariant.name}: ${childSpecimens.length} specimen(s)`
                    : `Tap a specimen plate to view valuation and configure specifications ${childSpecimens.length > 3 ? "// SCROLL HORIZONTALLY →" : ""}`}
                </span>
              </div>

              {activeVariant && childSpecimens.length === 0 && (
                <div className="border-2 border-dashed border-brand-text/40 bg-brand-surface p-6 text-center font-mono text-xs uppercase text-brand-text/70">
                  No physical specimens have granted variant imagery for {activeVariant.name} yet. Switch back to Main Edition or grant specimen images in Studio.
                </div>
              )}

              {/* Horizontal Specimen Plates Strip */}
              <div className="flex flex-nowrap items-stretch gap-3 overflow-x-auto pt-1 pb-3 snap-x snap-mandatory">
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
                      className={`shrink-0 w-[170px] sm:w-[195px] md:w-[215px] snap-start p-3 text-left border-2 font-mono transition-all flex flex-col justify-between cursor-pointer relative ${
                        isSelected
                          ? "bg-brand-surface border-brand-accent ring-2 ring-brand-accent shadow-[4px_4px_0px_#ff4500] z-10"
                          : "bg-brand-surface border-brand-text shadow-[3px_3px_0px_#050505] hover:border-brand-accent hover:shadow-[4px_4px_0px_#050505]"
                      }`}
                    >
                      {/* Thumbnail Container */}
                      <div className="w-full h-28 bg-brand-bg border border-brand-text/30 overflow-hidden flex items-center justify-center relative mb-2">
                        <img
                          src={specImg}
                          alt={getSpecimenDisplayTitle(spec)}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain p-1.5 select-none pointer-events-none"
                        />
                        <div className="absolute top-1 right-1 px-1 py-0.5 bg-brand-surface text-brand-text text-[7px] font-black uppercase tracking-wider border border-brand-text/40 tabular-nums">
                          {spec.variantCode || `0${idx + 1}`}
                        </div>
                        {isSold && (
                          <div className="absolute inset-0 bg-stone-900/60 flex items-center justify-center">
                            <span className="text-[8px] font-black text-white bg-red-600 px-1.5 py-0.5 uppercase">
                              {specState.isExpired ? "CLOSED" : specState.isUpcoming ? "UPCOMING" : "ALLOTTED"}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Info & Price ONLY on this page */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-black uppercase text-brand-text truncate">
                            {getSpecimenDisplayTitle(spec)}
                          </span>
                          {isSelected && <Check size={12} className="text-brand-accent shrink-0 ml-1" />}
                        </div>
                        <p
                          className={`text-[8px] font-bold uppercase truncate tabular-nums ${
                            specState.isUrgent ? "text-brand-accent" : "text-brand-text/60"
                          }`}
                        >
                          {specState.badgeText || spec.focalLanguage || spec.material || "Canonical"}
                        </p>
                        
                        {/* Specimen Valuation - PROUDLY DISPLAYED ON ACQUISITION PAGE */}
                        <div className="pt-1.5 border-t border-brand-text/20 flex items-baseline justify-between">
                          <span className="text-[7.5px] font-bold uppercase text-brand-text/50">VALUATION</span>
                          <span className="text-[11px] font-black text-brand-accent tabular-nums">
                            PKR {spec.price.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Configure Specifications & Sizing for Selected Specimen */}
            {activeSpecimen && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mb-12">
                
                {/* Left Preview Column (5 Cols) */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="relative aspect-square bg-brand-surface border-2 border-brand-text shadow-[6px_6px_0px_#050505] flex items-center justify-center overflow-hidden">
                    <img 
                      src={displayImages[activeImageIndex] || activeSpecimen.thumbnailImage || artifact.graphic} 
                      alt={`${artifact.name} ${activeSpecimen.medium}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-6"
                    />

                    {/* Archival Watermark on Central Graphic */}
                    {(displayImages[activeImageIndex] === artifact.graphic || (!displayImages[activeImageIndex] && !activeSpecimen.thumbnailImage)) && (
                      <ArtifactWatermark
                        artifactName={artifact.name}
                        artifactId={artifact.artifactId}
                        collectionName={artifact.collectionName}
                        variant="subtle"
                      />
                    )}
                    
                    {/* Badge */}
                    <div className="absolute top-3 left-3 z-10 flex flex-col gap-1">
                      <span className="text-[9px] font-mono font-black uppercase bg-brand-text text-brand-bg px-2 py-0.5">
                        CONFIGURING: {activeSpecimen.medium}
                      </span>
                      <span className="text-[8px] font-mono font-black uppercase bg-brand-bg text-brand-text px-2 py-0.5 border border-brand-text shadow-[1px_1px_0px_#050505]">
                        SKU: {activeSpecimen.sku}
                      </span>
                    </div>

                    {/* Allotment status badge */}
                    <div className="absolute top-3 right-3 z-10">
                      <span
                        className={`text-[8.5px] font-mono font-black uppercase px-2 py-0.5 border shadow-[1px_1px_0px_#050505] tabular-nums ${
                          isSpecimenSoldOut
                            ? "bg-red-600 text-white border-red-700"
                            : activeAvailability?.isUrgent
                            ? "bg-brand-accent text-white border-brand-text"
                            : "bg-emerald-600 text-white border-emerald-700"
                        }`}
                      >
                        {activeAvailability?.badgeText || (isSpecimenSoldOut ? "ALLOTTED" : "IN STOCK")}
                      </span>
                    </div>
                  </div>

                  {/* Multi-angle preview thumbnails */}
                  {displayImages.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {displayImages.map((img, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            soundManager.playClick(0.04);
                            setActiveImageIndex(i);
                          }}
                          className={`w-16 h-16 shrink-0 border-2 bg-brand-surface p-1 transition-all cursor-pointer ${
                            activeImageIndex === i 
                              ? "border-brand-accent shadow-[2px_2px_0px_#050505] ring-1 ring-brand-accent" 
                              : "border-brand-text/40 hover:border-brand-text"
                          }`}
                        >
                          <img src={img} alt="" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Material & Physical DNA Card */}
                  <div className="border border-brand-text/30 bg-brand-surface p-4 shadow-[3px_3px_0px_#050505] text-[9.5px] uppercase space-y-1.5">
                    <span className="text-[8px] font-black text-brand-text/60 block">
                      PHYSICAL MANIFESTATION ATTRIBUTES // {getSpecimenDisplayTitle(activeSpecimen)}:
                    </span>
                    {activeDifferentiators.map((diff) => (
                      <div key={diff.key} className="flex justify-between border-b border-brand-text/10 pb-1">
                        <span className="text-brand-text/60">{diff.label}</span>
                        <span className="font-black text-brand-accent">{diff.value}</span>
                      </div>
                    ))}
                    {getSpecimenArchitectureSpecs(activeSpecimen).map((specItem, idx) => (
                      <div key={idx} className="flex justify-between border-b border-brand-text/10 pb-1">
                        <span className="text-brand-text/60">{specItem.label}</span>
                        <span className="font-black text-brand-text">{specItem.value}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right Configuration & Acquisition Column (7 Cols) */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="border-2 border-brand-text bg-brand-surface p-6 sm:p-8 shadow-[6px_6px_0px_#050505]">
                    
                    {/* Header with Title and PRICING (ONLY ON THIS PAGE) */}
                    <div className="border-b-2 border-brand-text pb-5 mb-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3">
                        <div>
                          <span className="text-[9px] font-bold uppercase tracking-wider text-brand-text/60 block">
                            SPECIMEN VALUATION // DIRECT ATELIER
                          </span>
                          {activeSpecimen.variantName && (
                            <span className="text-[11px] font-black uppercase text-brand-accent block mt-0.5">
                              {activeSpecimen.variantName}
                            </span>
                          )}
                          <h2 className="text-2xl sm:text-3xl font-black uppercase text-brand-text leading-tight mt-0.5">
                            {activeSpecimen.medium}
                          </h2>
                          <p className="text-xs uppercase text-brand-text/70 mt-0.5">
                            {activeSpecimen.type || "Official Artifact Manifestation"}
                          </p>
                        </div>

                        {/* PROMINENT PRICE DISPLAY */}
                        <div className="text-left sm:text-right bg-brand-bg sm:bg-transparent p-3 sm:p-0 border sm:border-0 border-brand-text/30">
                          <span className="text-[8.5px] font-bold text-brand-text/60 uppercase block">
                            ACQUISITION PRICE
                          </span>
                          <div className="text-3xl sm:text-4xl font-black text-brand-text tracking-tight tabular-nums">
                            PKR {activeSpecimen.price.toLocaleString()}
                          </div>
                          <span className="text-[8px] font-bold text-brand-text/50 uppercase">
                            [INCLUSIVE OF TAXES • DISPATCH PRIVILEGE]
                          </span>
                        </div>
                      </div>

                      {activeAvailability && (
                        <div className="border border-brand-text bg-brand-bg p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                            <span className="font-black uppercase tracking-wider text-brand-text flex items-center gap-1.5">
                              {activeAvailability.hasReleaseWindow && (
                                <Clock size={12} className="text-brand-accent shrink-0" />
                              )}
                              <span>{activeAvailability.headlineText}</span>
                            </span>
                            <span className="font-bold uppercase text-brand-text/70 tabular-nums">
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

                    {/* Step 2 Controls: Specifications (Size, Color, Quantity) */}
                    <div className="space-y-6">
                      
                      {/* Sizing Specification */}
                      {activeSpecimen.availableSizes && activeSpecimen.availableSizes.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-wider text-brand-text">
                              SELECT SPECIFICATION // SIZE:
                            </span>
                            {activeSpecimen.mediumCategory === "wear" && (
                              <button
                                type="button"
                                onClick={() => setShowSizeGuide(true)}
                                className="text-[9px] font-mono font-bold uppercase text-brand-accent hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <Ruler size={12} />
                                <span>SIZE GUIDE & MEASUREMENTS</span>
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                            {activeSpecimen.availableSizes.map(sz => {
                              const isSelected = selectedSize === sz;
                              return (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => {
                                    soundManager.playClick(0.04);
                                    setSelectedSize(sz);
                                  }}
                                  className={`py-3 px-2 text-center font-mono text-sm font-black uppercase border-2 transition-all cursor-pointer ${
                                    isSelected
                                      ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#050505] -translate-y-0.5"
                                      : "bg-brand-bg text-brand-text border-brand-text/40 hover:border-brand-text shadow-[1.5px_1.5px_0px_#050505]"
                                  }`}
                                >
                                  {sz}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Color Specification (if multiple colors available) */}
                      {activeSpecimen.availableColors && activeSpecimen.availableColors.length > 1 && (
                        <div className="space-y-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-brand-text block">
                            SELECT SPECIFICATION // COLOR:
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {activeSpecimen.availableColors.map(c => {
                              const isSelected = selectedColor === c.name;
                              return (
                                <button
                                  key={c.name}
                                  type="button"
                                  onClick={() => {
                                    soundManager.playClick(0.04);
                                    setSelectedColor(c.name);
                                  }}
                                  className={`px-3.5 py-2 font-mono text-xs font-black uppercase border-2 transition-all cursor-pointer flex items-center gap-2 ${
                                    isSelected
                                      ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#050505]"
                                      : "bg-brand-bg text-brand-text border-brand-text/40 hover:border-brand-text"
                                  }`}
                                >
                                  <span className="w-3 h-3 border border-brand-text shrink-0" style={{ backgroundColor: c.hex }} />
                                  <span>{c.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Quantity Stepper */}
                      <div className="space-y-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-brand-text block">
                          SPECIMEN QUANTITY:
                        </span>
                        <div className="flex items-center gap-4">
                          <div className="flex items-center border-2 border-brand-text bg-brand-bg shadow-[3px_3px_0px_#050505]">
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClick(0.04);
                                setQuantity(q => Math.max(1, q - 1));
                              }}
                              disabled={quantity <= 1}
                              className="p-2.5 hover:bg-brand-text hover:text-white transition-colors disabled:opacity-30 cursor-pointer"
                            >
                              <Minus size={16} />
                            </button>
                            <span className="px-5 font-mono font-black text-base">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClick(0.04);
                                setQuantity(q => Math.min(maxSelectableQty, q + 1));
                              }}
                              disabled={isSpecimenSoldOut || quantity >= maxSelectableQty}
                              className="p-2.5 hover:bg-brand-text hover:text-white transition-colors disabled:opacity-30 cursor-pointer"
                            >
                              <Plus size={16} />
                            </button>
                          </div>

                          <span className="text-[10px] font-bold uppercase text-brand-text/60 tabular-nums">
                            {isSpecimenSoldOut
                              ? activeAvailability?.headlineText || "CURRENTLY ALLOTTED"
                              : `${activeAvailability?.remainingQuantity ?? activeSpecimen.inventory} AVAILABLE IN ARCHIVE`}
                          </span>
                        </div>
                      </div>

                      {/* Order Line Item Summary with Live Calculated Total */}
                      <div className="bg-brand-bg border-2 border-brand-text p-4 shadow-[3px_3px_0px_#050505] space-y-2">
                        <div className="flex items-center justify-between text-[9px] font-bold uppercase text-brand-text/60 border-b border-brand-text/20 pb-1.5">
                          <span>ITEM SPECIFICATION SUMMARY</span>
                          <span>TOTAL SETTLEMENT</span>
                        </div>
                        <div className="flex items-baseline justify-between">
                          <div>
                            <span className="text-xs font-black uppercase text-brand-text block">
                              {artifact.name} — {getSpecimenDisplayTitle(activeSpecimen)}
                            </span>
                            <span className="text-[10px] font-bold text-brand-accent uppercase block">
                              {selectedSize ? `Size: ${selectedSize}` : ""} {selectedColor ? `• Color: ${selectedColor}` : ""} • Qty: {quantity}
                            </span>
                          </div>
                          <span className="text-2xl font-black text-brand-text tabular-nums">
                            PKR {activeTotal.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Primary Acquisition CTA Button */}
                      <div>
                        <button
                          type="button"
                          onClick={handleAcquireSpecimen}
                          disabled={isSpecimenSoldOut}
                          className={`w-full py-4 sm:py-5 px-6 font-mono text-base sm:text-lg font-black uppercase tracking-wider border-2 border-brand-text transition-all flex items-center justify-center gap-3 cursor-pointer ${
                            isSpecimenSoldOut 
                              ? "bg-stone-300 text-stone-600 border-stone-400 cursor-not-allowed" 
                              : addedIndividual
                                ? "bg-emerald-700 text-white border-brand-text shadow-[4px_4px_0px_#050505]"
                                : "bg-brand-accent text-white hover:bg-brand-text shadow-[6px_6px_0px_#050505] active:translate-x-[2px] active:translate-y-[2px]"
                          }`}
                        >
                          {addedIndividual ? (
                            <>
                              <Check size={20} />
                              <span>SPECIMEN SECURED TO LEDGER</span>
                            </>
                          ) : activeVariantAvailability && !activeVariantAvailability.isPurchasable ? (
                            <span>VARIANT {activeVariantAvailability.badgeText}</span>
                          ) : activeAvailability?.isUpcoming ? (
                            <span>RELEASE WINDOW UPCOMING ({activeAvailability.badgeText})</span>
                          ) : activeAvailability?.isExpired ? (
                            <span>RELEASE WINDOW CLOSED</span>
                          ) : isSpecimenSoldOut ? (
                            <span>SPECIMEN ALLOTTED (SOLD OUT)</span>
                          ) : (
                            <>
                              <ShoppingBag size={20} />
                              <span>SECURE {getSpecimenDisplayTitle(activeSpecimen).toUpperCase()} • PKR {activeTotal.toLocaleString()}</span>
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
                            className="w-full mt-2 py-3 px-4 font-mono text-xs font-black uppercase tracking-wider bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-all flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <span>OPEN LEDGER &amp; COMPLETE ORDER ON WEBSITE</span>
                            <ArrowRight size={14} />
                          </button>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[9.5px] font-mono uppercase text-brand-text/60 px-1">
                          <span>DIRECT WEBSITE ORDER &bull; TRACKED IN ACCOUNT</span>
                          <a
                            href={getWhatsAppUrl(buildWhatsAppProductInquiry({
                              name: artifact.name,
                              sku: activeSpecimen.sku,
                              productId: artifact.artifactId,
                              price: activeTotal,
                              medium: activeSpecimen.medium,
                              selectedSize: selectedSize || undefined,
                              selectedColor: selectedColor || undefined
                            }))}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-brand-text/70 hover:text-brand-text underline underline-offset-2 transition-colors cursor-pointer"
                          >
                            <MessageCircle size={11} />
                            <span>Optional: Ask on WhatsApp ({STUDIO_WHATSAPP_LOCAL_DISPLAY})</span>
                          </a>
                        </div>
                      </div>

                      {/* Studio Guarantee Badges */}
                      <div className="pt-2 grid grid-cols-2 gap-3 text-[9px] uppercase text-brand-text/75">
                        <div className="flex items-center gap-2 border border-brand-text/30 p-2 bg-brand-surface">
                          <ShieldCheck size={14} className="text-brand-accent shrink-0" />
                          <span>Guaranteed Heavyweight Physical Specimen</span>
                        </div>
                        <div className="flex items-center gap-2 border border-brand-text/30 p-2 bg-brand-surface">
                          <Truck size={14} className="text-brand-accent shrink-0" />
                          <span>Tracked Atelier Delivery Across Pakistan</span>
                        </div>
                      </div>

                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ─── COMPLETE ARTIFACT SET ACQUISITION VIEW ─── */
          <div className="max-w-4xl mx-auto space-y-8">
            <div className="border-2 border-brand-text bg-brand-surface p-6 sm:p-10 shadow-[8px_8px_0px_#050505]">
              <div className="flex items-center gap-3 border-b-2 border-brand-text pb-4 mb-6">
                <Box size={28} className="text-brand-accent" />
                <div>
                  <h2 className="text-2xl sm:text-3xl font-black uppercase text-brand-text">
                    COMPLETE {artifact.name} ARTIFACT SET
                  </h2>
                  <p className="text-xs uppercase text-brand-text/70 mt-0.5">
                    Acquire all {setCalculation.specimenCount} catalogued physical specimens belonging to this symbol
                  </p>
                </div>
              </div>

              {/* Included Specimens Horizontal Preview & Detailed Manifest */}
              <div className="space-y-3 mb-6">
                <span className="text-[10px] font-black uppercase text-brand-text block">
                  ALL MANIFESTED SPECIMENS INCLUDED IN THIS ARCHIVAL SET:
                </span>

                <div className="flex flex-nowrap items-stretch gap-3 overflow-x-auto pt-1 pb-2 snap-x snap-mandatory">
                  {setCalculation.availableSpecimens.map((spec, idx) => {
                    const specImg = spec.images?.[0] || spec.thumbnailImage || artifact.graphic;
                    return (
                      <div
                        key={`set-preview-${spec.id}`}
                        className="shrink-0 w-[155px] sm:w-[175px] snap-start p-2.5 border-2 border-brand-text bg-brand-bg flex flex-col justify-between shadow-[3px_3px_0px_#050505]"
                      >
                        <div className="w-full h-24 bg-brand-surface border border-brand-text/30 overflow-hidden flex items-center justify-center relative mb-2">
                          <img
                            src={specImg}
                            alt={spec.medium}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-1 select-none pointer-events-none"
                          />
                          <span className="absolute top-1 right-1 px-1 py-0.5 bg-brand-surface text-brand-text text-[7px] font-black border border-brand-text/40">
                            0{idx + 1}
                          </span>
                        </div>
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-black uppercase text-brand-text truncate">{spec.medium}</div>
                          <div className="text-[8.5px] font-black text-brand-accent">PKR {spec.price.toLocaleString()}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="bg-brand-bg border-2 border-brand-text p-4 space-y-2">
                  {setCalculation.availableSpecimens.map((spec, idx) => (
                    <div key={spec.id} className="flex items-center justify-between border-b border-brand-text/15 pb-2 text-xs">
                      <div className="flex items-center gap-2">
                        <Check size={14} className="text-emerald-700" />
                        <span className="font-black text-brand-text">0{idx + 1} // {spec.medium}</span>
                        <span className="text-brand-text/60 text-[10px]">({spec.material || "Canonical"})</span>
                      </div>
                      <span className="font-black text-brand-text">PKR {spec.price.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Wearable Size Selection */}
              <div className="space-y-2 mb-6">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase text-brand-text">
                    SELECT SIZE FOR WEARABLE SPECIMENS (T-SHIRTS, HOODIES, SLEEVES):
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSizeGuide(true)}
                    className="text-[9px] font-bold uppercase text-brand-accent hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Ruler size={11} />
                    <span>SIZING MATRIX</span>
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {["S", "M", "L", "XL"].map(sz => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.04);
                        setSetWearableSize(sz);
                      }}
                      className={`py-3 text-center font-mono text-sm font-black uppercase border-2 transition-all cursor-pointer ${
                        setWearableSize === sz
                          ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#050505]"
                          : "bg-brand-bg text-brand-text border-brand-text/40 hover:border-brand-text"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* PRICE BREAKDOWN AND COMPLETE SET VALUATION (ONLY ON THIS PAGE) */}
              <div className="bg-brand-accent/10 border-2 border-brand-accent p-5 mb-6 space-y-3">
                <div className="flex items-baseline justify-between text-xs text-brand-text/70">
                  <span className="font-bold uppercase">INDIVIDUAL VALUATION SUM:</span>
                  <span className="line-through font-mono text-sm">
                    PKR {setCalculation.individualTotal.toLocaleString()}
                  </span>
                </div>

                <div className="flex items-baseline justify-between border-t border-brand-accent/30 pt-3">
                  <div>
                    <span className="text-xs font-black uppercase text-brand-accent block">
                      COMPLETE SET PRIVILEGE VALUATION
                    </span>
                    {setCalculation.savings > 0 && (
                      <span className="text-[10px] font-black text-emerald-700 block">
                        SAVE PKR {setCalculation.savings.toLocaleString()} ({setCalculation.discountPercent}% SET PRIVILEGE DISCOUNT)
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-3xl sm:text-4xl font-black text-brand-text">
                      PKR {setCalculation.setPrice.toLocaleString()}
                    </span>
                    <span className="text-[8px] font-bold text-brand-text/60 uppercase block">
                      ALL {setCalculation.specimenCount} SPECIMENS INCLUDED
                    </span>
                  </div>
                </div>
              </div>

              {/* Complete Set Acquisition CTA */}
              {!isSetPurchasable && setBlockedSpecimen && (
                <div className="mb-4 p-3 border border-red-600 bg-red-50 text-xs font-mono font-bold text-red-900">
                  Complete set paused: {getSpecimenDisplayTitle(setBlockedSpecimen)} is currently unavailable (
                  {getVariantAvailabilityState(setBlockedSpecimen, trackingMap, nowMs).headlineText}).
                </div>
              )}

              <button
                type="button"
                onClick={handleAcquireSet}
                disabled={!isSetPurchasable}
                className={`w-full py-5 px-6 font-mono text-base sm:text-lg font-black uppercase tracking-wider border-2 border-brand-text transition-all flex items-center justify-center gap-3 ${
                  !isSetPurchasable
                    ? "bg-stone-300 text-stone-600 border-stone-400 cursor-not-allowed"
                    : addedSet
                      ? "bg-emerald-700 text-white border-brand-text shadow-[4px_4px_0px_#050505] cursor-pointer"
                      : "bg-brand-accent text-white hover:bg-brand-text shadow-[6px_6px_0px_#050505] active:translate-x-[2px] active:translate-y-[2px] cursor-pointer"
                }`}
              >
                {addedSet ? (
                  <>
                    <Check size={20} />
                    <span>COMPLETE ARTIFACT SET SECURED TO LEDGER</span>
                  </>
                ) : !isSetPurchasable ? (
                  <span>COMPLETE SET CURRENTLY UNAVAILABLE</span>
                ) : (
                  <>
                    <Box size={20} />
                    <span>ACQUIRE COMPLETE SET • PKR {setCalculation.setPrice.toLocaleString()}</span>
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
                  className="w-full mt-2.5 py-3 px-4 font-mono text-xs font-black uppercase tracking-wider bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>OPEN LEDGER &amp; COMPLETE ORDER ON WEBSITE</span>
                  <ArrowRight size={14} />
                </button>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[9.5px] font-mono uppercase text-brand-text/60 px-1">
                <span>DIRECT WEBSITE ORDER &bull; SAVED TO ARCHIVE</span>
                <a
                  href={getWhatsAppUrl(buildWhatsAppProductInquiry({
                    name: `Complete ${artifact.name} Set`,
                    sku: `${(artifact.artifactId || "ART").toUpperCase()}-SET`,
                    productId: artifact.artifactId,
                    price: setCalculation.setPrice,
                    medium: `Complete Set (${setCalculation.specimenCount} Specimens)`
                  }))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-brand-text/70 hover:text-brand-text underline underline-offset-2 transition-colors cursor-pointer"
                >
                  <MessageCircle size={11} />
                  <span>Optional: Ask about set on WhatsApp ({STUDIO_WHATSAPP_LOCAL_DISPLAY})</span>
                </a>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Sizing Specifications Modal */}
      {showSizeGuide && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-2.5 sm:p-4 overflow-hidden"
          onClick={() => setShowSizeGuide(false)}
        >
          <div 
            className="bg-brand-surface border-2 border-brand-text p-4 sm:p-6 max-w-lg w-full max-h-[82dvh] sm:max-h-[88dvh] overflow-y-auto overscroll-contain shadow-[6px_6px_0px_#050505] sm:shadow-[8px_8px_0px_#050505]"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-3 mb-4">
              <h3 className="text-base font-mono font-black uppercase text-brand-text">
                HEAVYWEIGHT ARCHIVAL SIZING MATRIX
              </h3>
              <button 
                type="button" 
                onClick={() => setShowSizeGuide(false)}
                className="p-1 hover:bg-brand-text hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            
            <table className="w-full text-left font-mono text-xs uppercase border-collapse mb-4">
              <thead>
                <tr className="border-b-2 border-brand-text bg-brand-bg">
                  <th className="p-2">SIZE</th>
                  <th className="p-2">CHEST (IN)</th>
                  <th className="p-2">LENGTH (IN)</th>
                  <th className="p-2">SHOULDER (IN)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-brand-text/30">
                  <td className="p-2 font-black">S</td>
                  <td className="p-2">21.5"</td>
                  <td className="p-2">28.0"</td>
                  <td className="p-2">20.5"</td>
                </tr>
                <tr className="border-b border-brand-text/30">
                  <td className="p-2 font-black">M</td>
                  <td className="p-2">22.5"</td>
                  <td className="p-2">29.0"</td>
                  <td className="p-2">21.5"</td>
                </tr>
                <tr className="border-b border-brand-text/30">
                  <td className="p-2 font-black">L</td>
                  <td className="p-2">23.5"</td>
                  <td className="p-2">30.0"</td>
                  <td className="p-2">22.5"</td>
                </tr>
                <tr className="border-b border-brand-text/30">
                  <td className="p-2 font-black">XL</td>
                  <td className="p-2">24.5"</td>
                  <td className="p-2">31.0"</td>
                  <td className="p-2">23.5"</td>
                </tr>
              </tbody>
            </table>
            <p className="text-[10px] font-mono uppercase text-brand-text/60">
              Engineered with an authentic boxy drop-shoulder cut. If you prefer a tailored profile, size down one step.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
