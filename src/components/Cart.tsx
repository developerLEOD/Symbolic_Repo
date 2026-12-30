import { useState, useEffect, useRef } from "react";
import { X, Minus, Plus, ArrowRight, Trash2, ArrowLeft, ShieldCheck, Truck, Check, MessageCircle, Ruler, Percent } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Artifact, CartItem, ProductVariant, ReferralSettings } from "../types";
import { soundManager } from "../lib/soundEffects";
import { fetchProductVariantsCached, STUDIO_FALLBACK_IMAGE } from "../lib/productService";
import { fetchArtifacts, getCachedArtifacts } from "../lib/artifactService";
import { useArtifactOfferTrackingMap } from "../lib/artifactOfferService";
import { useRealtimeNow } from "../lib/variantAvailability";
import { calculateFinancialValuation } from "../lib/financialValuation";
import { subscribeReferralSettings, validateReferralCode } from "../lib/referralService";
import { buildWhatsAppCartInquiry, getWhatsAppUrl, STUDIO_WHATSAPP_LOCAL_DISPLAY } from "../lib/whatsappService";
import { hasReferralConsent } from "../lib/consentService";
import SizeGuideModal from "./SizeGuideModal";

interface CartProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (id: string, delta: number) => void;
  onUpdateItem?: (oldId: string, updatedItem: CartItem) => void;
  onRemove: (id: string) => void;
  onCheckout: () => void;
}

// Standard atelier size ladder for wearable objects
const ATELIER_SIZES = ["S", "M", "L", "XL", "XXL"];

export default function Cart({ 
  isOpen, 
  onClose, 
  items, 
  onUpdateQuantity, 
  onUpdateItem,
  onRemove, 
  onCheckout 
}: CartProps) {
  // Cache of product variants from local repository
  const [productVariantsMap, setProductVariantsMap] = useState<Record<string, ProductVariant[]>>({});
  const [itemToRemove, setItemToRemove] = useState<string | null>(null);
  const [referralSettings, setReferralSettings] = useState<ReferralSettings | null>(null);
  const [appliedReferral, setAppliedReferral] = useState<{
    code: string;
    discountAmount: number;
    discountPercentage: number;
    message?: string;
  } | null>(null);
  const [sizeGuideState, setSizeGuideState] = useState<{ item: CartItem; medium: string } | null>(null);
  const cartContainerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const prevOpenRef = useRef(isOpen);

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      soundManager.playDrawerOpen(0.085);
    } else if (!isOpen && prevOpenRef.current) {
      soundManager.playDrawerClose(0.07);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      const timer = window.setTimeout(() => {
        closeButtonRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    } else if (previousFocusRef.current && document.body.contains(previousFocusRef.current)) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isOpen]);

  const [artifacts, setArtifacts] = useState<Artifact[]>(() => getCachedArtifacts());
  const offerTrackingMap = useArtifactOfferTrackingMap();
  const hasTimedOffers = artifacts.some(
    (a) =>
      a.offer?.enabled &&
      (a.offer.constraintMode === "duration" || a.offer.constraintMode === "both")
  );
  const nowMs = useRealtimeNow(isOpen && hasTimedOffers);

  // Refresh artifacts metadata whenever Cart opens or studio updates artifacts
  useEffect(() => {
    if (!isOpen) return;
    fetchArtifacts()
      .then((list) => setArtifacts(list))
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    const handleUpdated = () => {
      setArtifacts(getCachedArtifacts());
    };
    window.addEventListener("sym_artifacts_updated", handleUpdated);
    return () => window.removeEventListener("sym_artifacts_updated", handleUpdated);
  }, []);

  // Synced single-source-of-truth financial valuation
  const valuation = calculateFinancialValuation({
    items,
    appliedReferral,
    referralSettings,
    artifacts,
    artifactOfferTrackingMap: offerTrackingMap,
    nowMs,
  });

  const subtotal = valuation.subtotal;
  const isComplimentaryShipping = valuation.isComplimentaryShipping;
  const shipping = valuation.shippingFee;
  const total = valuation.total;
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);

  // Subscribe to referral settings and check for saved referral code
  useEffect(() => {
    if (!isOpen) return;

    const unsubscribe = subscribeReferralSettings((settings) => {
      setReferralSettings(settings);
      if (!settings.isEnabled) {
        setAppliedReferral(null);
        return;
      }

      const savedCode = hasReferralConsent() ? localStorage.getItem("sym_applied_referral_code") : null;
      if (savedCode && valuation.subtotalAfterArtifactOffers > 0) {
        validateReferralCode(savedCode, valuation.subtotalAfterArtifactOffers, undefined, undefined, settings)
          .then((res) => {
            if (res.valid) {
              setAppliedReferral({
                code: res.referrerCode,
                discountAmount: res.discountAmount,
                discountPercentage: res.discountPercentage,
                message: res.message
              });
            }
          })
          .catch(console.warn);
      }
    });

    return () => unsubscribe();
  }, [isOpen, valuation.subtotalAfterArtifactOffers]);

  // Fetch local variants for products in cart if available
  useEffect(() => {
    if (!isOpen || items.length === 0) return;

    const fetchVariantsForItems = async () => {
      const newMap = { ...productVariantsMap };
      let updated = false;

      for (const item of items) {
        if (!newMap[item.productId]) {
          try {
            const vars = await fetchProductVariantsCached(item.productId);
            newMap[item.productId] = vars;
            updated = true;
          } catch (err) {
            console.warn("Could not fetch variants for item in cart:", item.productId, err);
            newMap[item.productId] = [];
            updated = true;
          }
        }
      }

      if (updated) {
        setProductVariantsMap(newMap);
      }
    };

    fetchVariantsForItems();
  }, [isOpen, items]);

  // Keyboard shortcut listener: ESC to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !sizeGuideState) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, sizeGuideState, onClose]);

  // Derive monumental artifact number and identifier
  const getArtifactCode = (item: CartItem, index: number): string => {
    const raw = item.productId || item.id || "";
    const numMatch = raw.match(/\d+/);
    if (numMatch) {
      return `artifact ${String(parseInt(numMatch[0], 10)).padStart(3, "0")}`;
    }
    const upperName = item.name.toUpperCase();
    if (upperName.includes("ALIF") || upperName.includes("TSH-001")) return "artifact 001";
    if (upperName.includes("SUMUD FIELD") || upperName.includes("HOODIE")) return "artifact 004";
    if (upperName.includes("ADAB") || upperName.includes("VESSEL")) return "artifact 003";
    if (upperName.includes("PALESTINE") || upperName.includes("FALASTEEN")) return "artifact 002";
    if (upperName.includes("BASIRAH") || upperName.includes("CAP") || upperName.includes("HAT")) return "artifact 005";
    if (upperName.includes("AMANAH") || upperName.includes("TOTE") || upperName.includes("BAG")) return "artifact 006";
    return `artifact ${String(index + 1).padStart(3, "0")}`;
  };

  // Derive Arabic symbol or inscription if present
  const getArtifactSymbol = (item: CartItem): string | null => {
    const upper = (item.name + " " + (item.categoryLabel || "")).toUpperCase();
    if (upper.includes("ALIF")) return "# أَلِف";
    if (upper.includes("SUMUD") || upper.includes("PALESTINE") || upper.includes("FALASTEEN")) return "# صُمُود";
    if (upper.includes("ADAB")) return "# أَدَب";
    if (upper.includes("BASIRAH")) return "# بَصِيرَة";
    if (upper.includes("AMANAH")) return "# أَمَانَة";
    return null;
  };

  // Handle switching variant / size
  const handleSelectOption = (item: CartItem, optionName: string, optionValue: string) => {
    soundManager.playToggle(0.08);
    if (!onUpdateItem) return;

    const updatedOptions = { ...(item.options || {}), [optionName]: optionValue };
    
    // Check if there is a matching Firestore variant with custom pricing
    const availableVariants = productVariantsMap[item.productId] || [];
    const matchedVariant = availableVariants.find(v => {
      if (v.option1Name === optionName && v.option1Value === optionValue) return true;
      if (v.option2Name === optionName && v.option2Value === optionValue) return true;
      if (v.option3Name === optionName && v.option3Value === optionValue) return true;
      return false;
    });

    const newVariantId = matchedVariant ? matchedVariant.id : optionValue;
    const newCompositeId = matchedVariant
      ? `${item.productId}-${matchedVariant.id}`
      : item.variantId
      ? `${item.productId}-${item.variantId}-${optionValue}`
      : `${item.productId}-${newVariantId}`;
    const newPrice = matchedVariant?.price ? matchedVariant.price : item.price;

    const updatedItem: CartItem = {
      ...item,
      id: newCompositeId,
      variantId: matchedVariant?.id || item.variantId,
      price: newPrice,
      options: updatedOptions
    };

    onUpdateItem(item.id, updatedItem);
  };

  return (
    <>
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop Layer */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              soundManager.playToggle(0.05);
              onClose();
            }}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[70]"
          />

          {/* Architectural Possessions Ledger Panel */}
          <motion.div 
            ref={cartContainerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cart-drawer-title"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 280 }}
            className="fixed inset-y-0 right-0 h-screen max-h-[100dvh] w-full max-w-xl bg-brand-bg/95 backdrop-blur-md z-[80] shadow-[0_0_50px_rgba(0,0,0,0.4)] flex flex-col border-l-2 border-brand-text text-brand-text font-mono selection:bg-brand-text selection:text-brand-bg overflow-hidden"
          >
            
            {/* 1. HEADER: YOUR POSSESSIONS DOSSIER */}
            <header className="p-4 sm:p-5 border-b-2 border-brand-text bg-brand-surface/90 backdrop-blur-md shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[8.5px] font-black uppercase tracking-widest bg-brand-accent-ink text-white px-2 py-0.5 border border-brand-text shadow-[1px_1px_0px_var(--color-ink)]">
                      CUSTODY TRANSFER
                    </span>
                    <span className="text-[9.5px] font-mono font-bold text-brand-text/75 uppercase">
                      ATELIER ARCHIVE
                    </span>
                  </div>

                  {/* Main Header Title */}
                  <h1 id="cart-drawer-title" className="text-xl sm:text-2xl font-mono font-black tracking-tight uppercase text-brand-text leading-none flex items-center gap-2">
                    <span># YOUR CART</span>
                  </h1>

                  <div className="flex items-center gap-2 text-[9.5px] text-brand-text/75 uppercase font-black">
                    <span className="text-brand-accent-ink">SELECTED SPECIMENS</span>
                    <span className="opacity-30">/</span>
                    <span className="bg-brand-text text-brand-bg px-1.5 py-0.5 border border-brand-text">
                      [ {totalQuantity < 10 ? `0${totalQuantity}` : totalQuantity} {totalQuantity === 1 ? "SPECIMEN" : "SPECIMENS"} ]
                    </span>
                  </div>
                </div>

                {/* Dismiss Button */}
                <button 
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => {
                    soundManager.playToggle(0.05);
                    onClose();
                  }} 
                  className="p-1.5 sm:p-2 border-2 border-brand-text bg-brand-bg hover:bg-brand-text hover:text-brand-bg transition-colors shadow-[2px_2px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] cursor-pointer"
                  title="Close Cart Drawer"
                  aria-label="Close shopping cart"
                >
                  <X size={16} />
                </button>
              </div>
            </header>

            {/* 2. SELECTED SPECIMENS LIST (FLEX-1 MIN-H-0 OVERFLOW-Y-AUTO) */}
            <div data-lenis-prevent className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
              {items.length === 0 ? (
                /* Empty Possessions State */
                <div className="h-full flex flex-col items-center justify-center text-center space-y-5 border-2 border-dashed border-brand-text/30 p-6 sm:p-10 bg-brand-surface/30 my-auto">
                  <div className="space-y-2.5 max-w-sm">
                    <h2 className="text-lg sm:text-xl font-mono font-black uppercase tracking-tight text-brand-text">
                      NO SPECIMENS CURRENTLY SELECTED
                    </h2>
                    <p className="text-brand-text/75 font-mono text-xs leading-relaxed normal-case">
                      You have not yet registered physical instruments for custody transfer. Explore the collection to inspect artifacts carrying enduring conviction.
                    </p>
                  </div>

                  <button 
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.1);
                      onClose();
                      const catalog = document.getElementById("catalog-section");
                      if (catalog) {
                        catalog.scrollIntoView({ behavior: "smooth" });
                      }
                    }}
                    className="px-5 py-3 bg-brand-text text-brand-bg hover:bg-brand-accent-ink hover:text-white font-mono text-xs font-black uppercase tracking-widest border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-2"
                  >
                    <span>EXAMINE THE COLLECTION</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              ) : (
                /* Iterative Selected Artifact Dossiers */
                <AnimatePresence mode="popLayout">
                  {items.map((item, idx) => {
                  const artifactCode = getArtifactCode(item, idx);
                  const symbolInscription = getArtifactSymbol(item);
                  const isApparel = item.categoryLabel?.toUpperCase().includes("WEAR") || 
                    item.name.toUpperCase().includes("HOODIE") || 
                    item.name.toUpperCase().includes("TEE") || 
                    item.name.toUpperCase().includes("SHIRT");

                  const currentSize = item.options?.Size || item.options?.size || "M";
                  const availableVariants = productVariantsMap[item.productId] || [];
                  const variantSizes = availableVariants
                    .map(v => v.option1Value || v.option2Value || v.option3Value)
                    .filter(Boolean) as string[];

                  // Use fetched sizes if available, otherwise standard atelier ladder for apparel
                  const sizeOptions = variantSizes.length > 0 
                    ? Array.from(new Set(variantSizes)) 
                    : (isApparel ? ATELIER_SIZES : []);

                  const isConfirmingRemove = itemToRemove === item.id;

                  return (
                    <motion.article 
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 24 }}
                      transition={{ duration: 0.2 }}
                      key={item.id} 
                      className="border-2 border-brand-text bg-brand-surface shadow-[3px_3px_0px_var(--color-ink)] p-3.5 sm:p-4 space-y-3 relative group"
                    >
                      {/* Corner Registration Crosshairs */}
                      <span className="absolute -top-1.5 -left-1.5 font-mono text-[9px] font-black text-brand-text select-none pointer-events-none">+</span>
                      <span className="absolute -top-1.5 -right-1.5 font-mono text-[9px] font-black text-brand-text select-none pointer-events-none">+</span>

                      {/* Header Line: Artifact Number & Category & Symbol */}
                      <div className="flex items-center justify-between gap-2 border-b border-brand-text/20 pb-2 text-[9.5px]">
                        <div className="flex items-center gap-2">
                          <span className="font-black bg-brand-text text-brand-bg px-1.5 py-0.5 border border-brand-text uppercase text-[8.5px]">
                            {artifactCode}
                          </span>
                          {symbolInscription && (
                            <span dir="rtl" className="font-serif font-black text-brand-accent text-xs">
                              {symbolInscription}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-[8.5px] uppercase font-bold text-brand-text/75">
                            {item.categoryLabel}
                          </span>

                          {/* Quick Release Action */}
                          <button 
                            type="button"
                            onClick={() => {
                              soundManager.playToggle(0.06);
                              setItemToRemove(isConfirmingRemove ? null : item.id);
                            }}
                            aria-label={isConfirmingRemove ? `Cancel removing ${item.name}` : `Remove ${item.name} from cart`}
                            className={`px-1.5 py-0.5 text-[8.5px] font-black uppercase border transition-colors cursor-pointer ${
                              isConfirmingRemove
                                ? "bg-[#ff4500] text-white border-[#ff4500]"
                                : "bg-brand-bg text-brand-text/75 hover:text-brand-accent-ink hover:border-brand-accent border-brand-text/40"
                            }`}
                            title="Remove item from cart"
                          >
                            {isConfirmingRemove ? "CANCEL" : "REMOVE"}
                          </button>
                        </div>
                      </div>

                      {/* Removal Confirmation Bar if active */}
                      <AnimatePresence>
                        {isConfirmingRemove && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="bg-brand-bg border-2 border-[#ff4500] p-2.5 space-y-1.5 text-brand-text font-mono"
                          >
                            <div className="flex items-center justify-between text-[10.5px] font-black uppercase">
                              <span>CONFIRM RELEASE OF SPECIMEN?</span>
                              <Trash2 size={12} className="text-[#ff4500]" />
                            </div>
                            <p className="text-[9px] uppercase opacity-90 leading-tight">
                              This physical specimen will be de-registered from your possession ledger.
                            </p>
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  soundManager.playRemove(0.09);
                                  onRemove(item.id);
                                  setItemToRemove(null);
                                }}
                                className="flex-1 py-1 bg-[#ff4500] hover:bg-brand-text hover:text-brand-bg text-white font-black text-[9.5px] uppercase border border-brand-text shadow-[1px_1px_0px_var(--color-ink)] transition-colors cursor-pointer"
                              >
                                [ CONFIRM RELEASE ]
                              </button>
                              <button
                                type="button"
                                onClick={() => setItemToRemove(null)}
                                className="px-2.5 py-1 bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg font-bold text-[9.5px] uppercase border border-brand-text transition-colors cursor-pointer"
                              >
                                CANCEL
                              </button>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Main Dossier Split: Image Plate + Specifications */}
                      <div className="grid grid-cols-12 gap-3 items-start">
                        
                        {/* Archival Documentation Image Plate */}
                        <div className="col-span-4 sm:col-span-3 aspect-[3/4] bg-brand-bg border-2 border-brand-text relative overflow-hidden group/img shrink-0">
                          <img 
                            src={item.image || STUDIO_FALLBACK_IMAGE} 
                            alt={item.name} 
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const target = e.currentTarget;
                              if (target.src !== STUDIO_FALLBACK_IMAGE) {
                                target.src = STUDIO_FALLBACK_IMAGE;
                              }
                            }}
                            className="w-full h-full object-cover" 
                          />
                          <span className="absolute bottom-1 right-1 text-[7px] font-black uppercase bg-brand-text text-brand-bg px-1 py-0.5 border border-brand-text pointer-events-none">
                            PLATE
                          </span>
                        </div>

                        {/* Object Specifications & Interactive Controls */}
                        <div className="col-span-8 sm:col-span-9 space-y-2.5">
                          
                          {/* Artifact Title */}
                          <div>
                            <h3 className="text-xs sm:text-sm font-mono font-black uppercase tracking-tight text-brand-text leading-tight">
                              {item.name}
                            </h3>
                            {(item.variantName || item.variantCode) && (
                              <div className="mt-1 inline-flex items-center gap-1.5 px-1.5 py-0.5 bg-brand-accent/10 border border-brand-accent/40 text-[8.5px] font-black uppercase text-brand-accent-ink tracking-wider">
                                {item.variantCode && <span>{item.variantCode}</span>}
                                {item.variantCode && item.variantName && <span className="opacity-40">·</span>}
                                {item.variantName && <span>{item.variantName}</span>}
                              </div>
                            )}
                            {(() => {
                              const adj = valuation.offerEvaluation.itemAdjustments[item.id];
                              if (adj && adj.totalDiscount > 0) {
                                return (
                                  <div className="mt-1 space-y-0.5">
                                    <div className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-brand-accent/10 border border-brand-accent text-[8.5px] font-mono font-black uppercase text-brand-accent-ink tracking-wider">
                                      <Percent size={9} />
                                      <span>{adj.discountPercentage}% OFF</span>
                                      {adj.offerTitle && <span className="opacity-70">· {adj.offerTitle}</span>}
                                    </div>
                                    <div className="font-mono text-[9px] uppercase font-bold tabular-nums">
                                      <span className="line-through text-brand-text/45 mr-1.5">
                                        Rs. {item.price.toLocaleString()}
                                      </span>
                                      <span className="text-brand-accent-ink font-black">
                                        Rs. {adj.discountedUnitPrice.toLocaleString()} PKR / UNIT
                                      </span>
                                    </div>
                                    {adj.note && (
                                      <p className="font-mono text-[8.5px] text-brand-accent-ink font-bold uppercase">
                                        {adj.note}
                                      </p>
                                    )}
                                  </div>
                                );
                              }
                              return (
                                <div className="font-mono text-[9px] text-brand-text/75 uppercase font-bold mt-0.5">
                                  VALUATION: Rs. {item.price.toLocaleString()} PKR / UNIT
                                </div>
                              );
                            })()}
                          </div>

                          {/* Selected Configuration & Variant Switcher */}
                          <div className="space-y-1 pt-1 border-t border-brand-text/15">
                            <div className="flex items-center justify-between text-[9px] font-bold">
                              <span className="text-brand-text/75 uppercase">CONFIGURATION:</span>
                              <span className="text-brand-text font-black uppercase">
                                {Object.entries(item.options || {}).map(([k, v]) => `${k}: ${v}`).join(" // ") || "STANDARD SPECIFICATION"}
                              </span>
                            </div>

                            {/* Interactive Size / Variant Switcher (if wearable or variants exist) */}
                            {sizeOptions.length > 0 && (
                              <div className="pt-0.5">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span className="text-[8px] uppercase font-bold text-brand-text/75">
                                    SWITCH SIZE / FIT:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      soundManager.playClick(0.05);
                                      setSizeGuideState({
                                        item,
                                        medium: item.medium || item.name,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 text-[8.5px] font-bold uppercase text-brand-text/80 hover:text-brand-accent-ink underline underline-offset-2 cursor-pointer"
                                  >
                                    <Ruler size={10} />
                                    <span>Size Guide</span>
                                  </button>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {sizeOptions.map((size) => {
                                    const isSelected = currentSize.toUpperCase() === size.toUpperCase();
                                    return (
                                      <button
                                        key={size}
                                        type="button"
                                        aria-pressed={isSelected}
                                        onClick={() => handleSelectOption(item, "Size", size)}
                                        className={`px-1.5 py-0.5 text-[9px] font-mono font-black uppercase border transition-all cursor-pointer ${
                                          isSelected
                                            ? "bg-brand-text text-brand-bg border-brand-text shadow-[1px_1px_0px_var(--color-ink)]"
                                            : "bg-brand-bg text-brand-text/80 border-brand-text/40 hover:border-brand-text hover:bg-brand-surface"
                                        }`}
                                      >
                                        {size}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Interactive Fabric Switcher (Cotton / Polyester for hoodies & sweatshirts) */}
                            {(() => {
                              const currentFabric = item.options?.Fabric || item.options?.fabric || "";
                              const nameUpper = (item.name || "").toUpperCase();
                              const mediumUpper = (item.medium || "").toUpperCase();
                              const isHoodieOrSweat =
                                nameUpper.includes("HOODIE") ||
                                nameUpper.includes("SWEATSHIRT") ||
                                mediumUpper.includes("HOODIE") ||
                                mediumUpper.includes("SWEATSHIRT");
                              if (!currentFabric && !isHoodieOrSweat) return null;
                              const fabricChoices = Array.from(
                                new Set(["Cotton", "Polyester", ...(currentFabric ? [currentFabric] : [])])
                              );
                              return (
                                <div className="pt-0.5">
                                  <span className="text-[8px] uppercase font-bold text-brand-text/50 block mb-1">
                                    SWITCH FABRIC:
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {fabricChoices.map((fab) => {
                                      const isSelected =
                                        (currentFabric || "Cotton").toLowerCase() === fab.toLowerCase();
                                      return (
                                        <button
                                          key={fab}
                                          type="button"
                                          aria-pressed={isSelected}
                                          onClick={() => handleSelectOption(item, "Fabric", fab)}
                                          className={`px-1.5 py-0.5 text-[9px] font-mono font-black uppercase border transition-all cursor-pointer ${
                                            isSelected
                                              ? "bg-brand-text text-brand-bg border-brand-text shadow-[1px_1px_0px_var(--color-ink)]"
                                              : "bg-brand-bg text-brand-text/80 border-brand-text/40 hover:border-brand-text hover:bg-brand-surface"
                                          }`}
                                        >
                                          {fab}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}
                          </div>

                          {/* Quantity Controls & Line Settlement */}
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-brand-text/20">
                            {/* Tactile Quantity Stepper with Spring Buttons */}
                            <div className="flex items-center border-2 border-brand-text bg-brand-bg shadow-[1px_1px_0px_var(--color-ink)]">
                              <motion.button 
                                type="button"
                                whileTap={{ scale: 0.8 }}
                                onClick={() => {
                                  soundManager.playToggle(0.06);
                                  if (item.quantity === 1) {
                                    setItemToRemove(item.id);
                                  } else {
                                    onUpdateQuantity(item.id, -1);
                                  }
                                }}
                                aria-label={`Decrease quantity of ${item.name}`}
                                className="p-1 sm:p-1.5 hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer select-none"
                                title="Decrease Quantity"
                              >
                                <Minus size={10} />
                              </motion.button>
                              
                              <motion.span 
                                key={item.quantity}
                                initial={{ scale: 1.3, color: "#ff4500" }}
                                animate={{ scale: 1, color: "inherit" }}
                                transition={{ type: "spring", stiffness: 500, damping: 15 }}
                                className="w-6 text-center font-mono text-[11px] font-black select-none"
                              >
                                {item.quantity}
                              </motion.span>

                              <motion.button 
                                type="button"
                                whileTap={{ scale: 0.8 }}
                                onClick={() => {
                                  soundManager.playToggle(0.06);
                                  onUpdateQuantity(item.id, 1);
                                }}
                                aria-label={`Increase quantity of ${item.name}`}
                                className="p-1 sm:p-1.5 hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer select-none"
                                title="Increase Quantity"
                              >
                                <Plus size={10} />
                              </motion.button>
                            </div>

                            {/* Extended Line Total */}
                            <div className="text-right tabular-nums">
                              <span className="text-[7.5px] uppercase font-bold text-brand-text/75 block">
                                LINE VALUATION
                              </span>
                              {(() => {
                                const adj = valuation.offerEvaluation.itemAdjustments[item.id];
                                if (adj && adj.totalDiscount > 0) {
                                  return (
                                    <div>
                                      <span className="block text-[9.5px] font-mono line-through text-brand-text/45">
                                        Rs. {(item.price * item.quantity).toLocaleString()}
                                      </span>
                                      <span className="text-xs sm:text-sm font-mono font-black tracking-tight text-brand-accent-ink">
                                        Rs. {adj.discountedLineTotal.toLocaleString()}
                                      </span>
                                    </div>
                                  );
                                }
                                return (
                                  <span className="text-xs sm:text-sm font-mono font-black tracking-tight text-brand-text">
                                    Rs. {(item.price * item.quantity).toLocaleString()}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>

                        </div>

                      </div>
                    </motion.article>
                  );
                })}
                </AnimatePresence>
              )}
            </div>

            {/* 3. FINANCIAL SUMMARY & PROCEED TO POSSESSION */}
            {items.length > 0 && (
              <footer className="p-3.5 sm:p-4 border-t-2 border-brand-text bg-brand-surface/90 backdrop-blur-md shrink-0 space-y-2.5 shadow-[0_-4px_10px_rgba(0,0,0,0.04)]">
                
                {/* Complimentary Shipping Progress Threshold */}
                {!valuation.isComplimentaryShipping && valuation.subtotalAfterArtifactOffers > 0 && (
                  <div className="p-2 bg-brand-bg border border-brand-accent/30 text-[9px] font-mono space-y-1">
                    <div className="flex justify-between items-center font-bold">
                      <span className="text-brand-text/80">COMPLIMENTARY DISPATCH THRESHOLD</span>
                      <span className="text-brand-accent-ink font-black tabular-nums">
                        Rs. {valuation.amountNeededForComplimentaryShipping.toLocaleString()} PKR REMAINING
                      </span>
                    </div>
                    <div className="w-full h-1 bg-brand-surface border border-brand-text/20 overflow-hidden">
                      <div 
                        className="h-full bg-brand-accent-ink transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.round((valuation.subtotalAfterArtifactOffers / 15000) * 100))}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Financial Ledger Calculation Matrix */}
                <div className="space-y-1.5 font-mono text-[10.5px] sm:text-[11.5px] uppercase border-b border-brand-text/20 pb-2">
                  <div className="flex justify-between items-center text-brand-text/80">
                    <span>SPECIMENS VALUATION ({totalQuantity} {totalQuantity === 1 ? "SPECIMEN" : "SPECIMENS"})</span>
                    <span className="font-bold text-brand-text tabular-nums">Rs. {valuation.subtotal.toLocaleString()} PKR</span>
                  </div>

                  {valuation.artifactOfferDiscountAmount > 0 && (
                    <div className="flex justify-between items-center text-brand-accent-ink font-bold">
                      <span>ARTIFACT OFFER SAVINGS</span>
                      <span className="font-black tabular-nums">-Rs. {valuation.artifactOfferDiscountAmount.toLocaleString()} PKR</span>
                    </div>
                  )}

                  {valuation.referralDiscountAmount > 0 && (
                    <div className="flex justify-between items-center text-brand-accent-ink font-bold">
                      <span>REFERRAL PRIVILEGE ({valuation.referralDiscountPercentage}% OFF)</span>
                      <span className="font-black tabular-nums">-Rs. {valuation.referralDiscountAmount.toLocaleString()} PKR</span>
                    </div>
                  )}

                  <div className="flex justify-between items-center text-brand-text/80">
                    <span className="flex items-center gap-1.5">
                      <Truck size={11} className="text-brand-accent-ink" />
                      <span>TRACKED DOMESTIC TRANSIT</span>
                    </span>
                    <span className="font-bold text-brand-text">
                      {valuation.isComplimentaryShipping ? (
                        <span className="text-[#ff4500] font-black">COMPLIMENTARY</span>
                      ) : (
                        `Rs. ${valuation.shippingFee.toLocaleString()} PKR`
                      )}
                    </span>
                  </div>

                  {valuation.totalSavings > 0 && (
                    <div className="flex justify-between items-center text-[9px] text-brand-text bg-brand-surface px-2 py-0.5 border border-[#ff4500]">
                      <span>TOTAL PRIVILEGE SAVINGS</span>
                      <span className="font-black">Rs. {valuation.totalSavings.toLocaleString()} PKR</span>
                    </div>
                  )}

                  {/* Settlement Total (Prominent & Non-Negotiable Clarity) */}
                  <div className="flex justify-between items-baseline pt-1.5 border-t border-brand-text/30 font-black text-brand-text">
                    <span className="text-xs uppercase tracking-wider">
                      TOTAL SETTLEMENT
                    </span>
                    <div className="text-right">
                      <div className="text-lg sm:text-xl text-brand-accent-ink tracking-tight">
                        Rs. {valuation.total.toLocaleString()}{" "}
                        <span className="text-[10px] font-bold text-brand-text/75">PKR</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Direct Assurance Notes */}
                <div className="text-[8px] sm:text-[8.5px] text-brand-text/75 uppercase leading-tight font-bold flex items-center gap-1.5">
                  <ShieldCheck size={11} className="text-brand-accent-ink shrink-0" />
                  <span>PRICES IN PKR • TRACKED DOMESTIC COURIER (2–4 BUSINESS DAYS)</span>
                </div>

                {/* Primary Actions */}
                <div className="space-y-1.5 pt-0.5">
                  <motion.button 
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ type: "spring", stiffness: 450, damping: 18 }}
                    onClick={() => {
                      soundManager.playClick(0.18);
                      onCheckout();
                    }}
                    className="w-full py-3 px-4 bg-brand-text text-brand-bg hover:bg-brand-accent-ink hover:text-white font-mono text-xs sm:text-sm font-black uppercase tracking-widest border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] active:shadow-[1px_1px_0px_var(--color-ink)] transition-colors cursor-pointer flex items-center justify-center gap-2 select-none group"
                  >
                    <span>PROCEED TO CHECKOUT</span>
                    <ArrowRight size={14} className="group-hover:translate-x-1.5 transition-transform" />
                  </motion.button>

                  <div className="flex items-center justify-between gap-2 pt-1 text-[9px] font-mono uppercase">
                    <button 
                      type="button"
                      onClick={() => {
                        soundManager.playToggle(0.06);
                        onClose();
                      }}
                      className="font-bold tracking-wider text-brand-text/75 hover:text-brand-text cursor-pointer transition-colors"
                    >
                      [ CONTINUE BROWSING ]
                    </button>

                    <a
                      href={getWhatsAppUrl(buildWhatsAppCartInquiry(items, valuation))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-brand-text/75 hover:text-brand-text underline underline-offset-2 transition-colors cursor-pointer"
                      title={`Optional WhatsApp inquiry (${STUDIO_WHATSAPP_LOCAL_DISPLAY})`}
                    >
                      <MessageCircle size={10} />
                      <span>Optional: Ask on WhatsApp</span>
                    </a>
                  </div>
                </div>

              </footer>
            )}

          </motion.div>
        </>
      )}
    </AnimatePresence>

    {sizeGuideState && (
      <SizeGuideModal
        isOpen={Boolean(sizeGuideState)}
        onClose={() => setSizeGuideState(null)}
        initialMedium={sizeGuideState.medium}
        selectedSize={sizeGuideState.item.options?.Size || sizeGuideState.item.options?.size}
        onSelectSize={(sz) => handleSelectOption(sizeGuideState.item, "Size", sz)}
      />
    )}
    </>
  );
}
