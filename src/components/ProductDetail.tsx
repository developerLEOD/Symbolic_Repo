import React, { useState, useEffect, useRef } from "react";
import { 
  X, 
  Minus, 
  Plus, 
  Edit3, 
  Trash2, 
  Sliders, 
  ArrowLeft, 
  Check, 
  ChevronLeft, 
  ChevronRight, 
  ShieldCheck, 
  Truck, 
  Maximize2, 
  Ruler, 
  ArrowUpRight,
  ArrowRight,
  Info,
  Bell,
  Clock,
  Share2,
  MessageCircle,
  Bookmark,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Product, ProductVariant, CartItem } from "../types";
import LiquidCarveButton from "./LiquidCarveButton";
import { fetchProductVariantsCached, normalizeProductCategory, normalizeProductCollection, resolveProductImages, STUDIO_FALLBACK_IMAGE } from "../lib/productService";
import { soundManager } from "../lib/soundEffects";
import { PRESET_SYMBOL_KNOWLEDGE } from "../lib/symbolKnowledge";
import { buildWhatsAppProductInquiry, getWhatsAppUrl, STUDIO_WHATSAPP_LOCAL_DISPLAY } from "../lib/whatsappService";
import { useToast } from "../lib/toastService";
import { useWishlist } from "../lib/wishlistService";
import { copyTextWithFallback } from "../lib/clipboard";
import SizeGuideModal from "./SizeGuideModal";
import { motion, AnimatePresence } from "motion/react";

interface ProductDetailProps {
  product: Product;
  categoryLabel: string;
  onClose: () => void;
  onAddToCart: (item: CartItem) => void;
  onOpenLedger?: () => void;
  onEditProduct?: (productId: string) => void;
  onDeleteProduct?: (productId: string, productName: string) => Promise<void> | void;
}

// Symbolic deep knowledge base mapping when detailed thesis fields are not filled
interface SymbolDossier {
  represents: string;
  whyChosen: string;
  communicates: string;
  wearerCarries: string;
}

const DEFAULT_SYMBOL_KNOWLEDGE: Record<string, SymbolDossier> = {
  "أَلِف": {
    represents: "The primary vertical stroke of the Arabic alphabet—symbolizing Divine Oneness (Tawhid), unbending uprightness, and moral clarity that refuses to bow to compromise or falsehood.",
    whyChosen: "The human spine is engineered to stand vertical and steadfast. Alif was chosen as the inaugural symbol because upright moral character precedes all outer adornment.",
    communicates: "An unflinching refusal to compromise sacred principles for social approval. It tells the observer that the individual is anchored to truth.",
    wearerCarries: "An internal oath to maintain total honesty in speech, integrity in dealings, and steadfastness when solitary or public."
  },
  "صُمُود": {
    represents: "Sumud: the enduring Palestinian and Quranic discipline of steadfast rootedness, unyielding perseverance, and steadfast defiance against erasure.",
    whyChosen: "Solidarity with Falasteen is not a fleeting trend or seasonal hashtag; it is an enduring covenant. The symbol anchors this conviction in physical, tactile armor.",
    communicates: "Active, deliberate alignment with the resilient spirit of Palestine and the righteous resistance of an enduring people.",
    wearerCarries: "The solemn memory of ancestral land, the responsibility of bearing moral witness, and daily solidarity in prayers and actions."
  },
  "أَدَب": {
    represents: "Adab: spiritual etiquette, refined restraint, intellectual humility, and the moral discipline that elevates bare knowledge into lived wisdom.",
    whyChosen: "True scholars and seekers have historically prioritized the cultivation of character before the accumulation of intellect. Adab is the vessel through which knowledge is received.",
    communicates: "Quiet intellectual reverence, respect for sacred teachers and tradition, and intentional restraint of speech and appetite.",
    wearerCarries: "The daily reminder that the seeker must first humble the ego before seeking to illuminate the mind."
  },
  "بَصِيرَة": {
    represents: "Basirah: the interior perception and spiritual discernment that penetrates outward illusions to perceive the essential reality of things.",
    whyChosen: "In a consumer society drowned in superficial stimuli and noise, Basirah serves as an optical anchor to return the mind to essential, eternal truths.",
    communicates: "Prioritizing spiritual depth and character over external appearances and societal validation.",
    wearerCarries: "The intentional discipline of guarding the gaze, filtering mental input, and seeking divine guidance in discernment."
  },
  "أَمَانَة": {
    represents: "Amanah: the sacred trust and custodial responsibility placed upon human beings as stewards rather than exploiters of creation.",
    whyChosen: "Everything we bear—our bodies, our intellect, our possessions, and our words—constitutes a sacred trust that will be accounted for.",
    communicates: "Careful custody, professional excellence, and ethical integrity in carrying out responsibilities.",
    wearerCarries: "The consciousness that privilege demands duty, and that all physical resources are entrusted for purposeful service."
  }
};

export default function ProductDetail({ 
  product, 
  categoryLabel, 
  onClose, 
  onAddToCart,
  onOpenLedger,
  onEditProduct,
  onDeleteProduct
}: ProductDetailProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [selectedOptions, setSelectedOptions] = useState<{ [key: string]: string }>({});
  const [quantity, setQuantity] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [added, setAdded] = useState(false);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [showFullscreenImage, setShowFullscreenImage] = useState(false);
  const [isPlateZoomed, setIsPlateZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [showStickyAcquire, setShowStickyAcquire] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifySubmitted, setNotifySubmitted] = useState(false);

  const isSoldOut =
    product.availability === false ||
    product.status === "sold_out" ||
    product.status === "discontinued";

  const handleNotifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyEmail) return;
    soundManager.playClick();
    setNotifySubmitted(true);
  };

  const dossierContainerRef = useRef<HTMLDivElement>(null);
  const possessionRef = useRef<HTMLDivElement>(null);

  const mediumType = normalizeProductCategory(product).toUpperCase();
  const collectionName = normalizeProductCollection(product);
  const collectionTag = collectionName.toUpperCase();

  // Extract clean numerical artifact ID (e.g. "SYM-04" -> "04", "SYM-TSH-001" -> "01")
  const rawId = product.productId || product.sku || product.id || "";
  const numericMatch = rawId.match(/\d+/);
  const artifactNumber = numericMatch 
    ? String(parseInt(numericMatch[0], 10)).padStart(3, "0") 
    : "001";
  const specimenNumber = artifactNumber;
  const objectNumber = artifactNumber;

  // Derive monumental artifact name
  const rawName = product.name.trim();
  const artifactTitle = rawName
    .replace(/^THE\s+/i, "")
    .replace(/\s+(HEAVYWEIGHT|FIELD|VESSEL|CAP|TOTE|TEE|HOODIE|STONEWARE)/gi, "")
    .trim() || rawName;

  const editionLabel =
    product.edition?.replace(/\b\d+\s+SPECIMENS\s*(\/\/\s*)?/gi, "").trim() ||
    "FIRST EDITION";

  // Conceptual tagline / thesis
  const conceptualStatement = product.symbolicTagline || 
    product.wearingCommunicates || 
    product.statement || 
    "STEADFAST CONVICTION, MATERIALIZED.";

  // Fetch product variants from local repository/catalog
  useEffect(() => {
    const fetchVariants = async () => {
      try {
        const vars = await fetchProductVariantsCached(product.id);
        setVariants(vars);
        
        if (vars.length > 0) {
          const initialOptions: { [key: string]: string } = {};
          if (vars[0].option1Name) initialOptions[vars[0].option1Name] = vars[0].option1Value!;
          if (vars[0].option2Name) initialOptions[vars[0].option2Name] = vars[0].option2Value!;
          if (vars[0].option3Name) initialOptions[vars[0].option3Name] = vars[0].option3Value!;
          setSelectedOptions(initialOptions);
        } else {
          // If no variants defined and item is wearable, provide standard size default
          if (mediumType === "WEAR") {
            setSelectedOptions({ Size: "M" });
          }
        }
      } catch (err) {
        console.warn("Could not fetch variants:", err);
      }
    };
    fetchVariants();
    window.scrollTo(0, 0);
  }, [product, mediumType]);

  const images = resolveProductImages(product);

  // Keyboard navigation & scroll listener for sticky acquire bar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        soundManager.playToggle(0.06);
        setActiveImageIndex(prev => (prev === 0 ? images.length - 1 : prev - 1));
      } else if (e.key === "ArrowRight") {
        soundManager.playToggle(0.06);
        setActiveImageIndex(prev => (prev === images.length - 1 ? 0 : prev + 1));
      } else if (e.key === "Escape") {
        if (showFullscreenImage) {
          setShowFullscreenImage(false);
        } else if (showSizeGuide) {
          setShowSizeGuide(false);
        } else {
          onClose();
        }
      }
    };

    let scrollRafId: number | null = null;
    const handleScroll = () => {
      if (scrollRafId !== null) return;
      scrollRafId = requestAnimationFrame(() => {
        scrollRafId = null;
        const scrollTop = window.scrollY || document.documentElement.scrollTop;
        const shouldShow = scrollTop > 500;
        setShowStickyAcquire((prev) => (prev === shouldShow ? prev : shouldShow));
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll);
      if (scrollRafId !== null) cancelAnimationFrame(scrollRafId);
    };
  }, [images.length, showFullscreenImage, showSizeGuide, onClose]);

  const selectedVariant = variants.find(v => {
    const vOptions: { [key: string]: string } = {};
    if (v.option1Name) vOptions[v.option1Name] = v.option1Value!;
    if (v.option2Name) vOptions[v.option2Name] = v.option2Value!;
    if (v.option3Name) vOptions[v.option3Name] = v.option3Value!;
    
    return JSON.stringify(vOptions) === JSON.stringify(selectedOptions);
  });

  const handleOptionSelect = (name: string, value: string) => {
    soundManager.playToggle(0.08);
    setSelectedOptions(prev => ({ ...prev, [name]: value }));
  };

  const getOptionValues = (name: string): string[] => {
    const values = new Set<string>();
    variants.forEach(v => {
      if (v.option1Name === name && v.option1Value) values.add(v.option1Value);
      if (v.option2Name === name && v.option2Value) values.add(v.option2Value);
      if (v.option3Name === name && v.option3Value) values.add(v.option3Value);
    });
    return Array.from(values);
  };

  const optionNames = Array.from(new Set(variants.flatMap(v => [v.option1Name, v.option2Name, v.option3Name].filter(Boolean) as string[])));

  const productWishlistLookup = {
    artifactId: product.productId || product.sku || product.id,
    variantId: selectedVariant?.id,
  };
  const isProductSaved = isWishlisted(productWishlistLookup);

  const handleToggleProductWishlist = () => {
    soundManager.playToggle(0.08);
    toggleWishlist({
      artifactId: product.productId || product.sku || product.id,
      id: product.id,
      name: product.name,
      inscription: product.inscription,
      image: images[activeImageIndex] || STUDIO_FALLBACK_IMAGE,
      price: selectedVariant?.price || product.price,
      collectionName,
      variantId: selectedVariant?.id,
      variantName: selectedVariant?.option1Value || undefined,
      selectedSize: selectedOptions.Size || undefined,
    });
  };

  const handlePossess = () => {
    soundManager.playAcquire(0.28);
    onAddToCart({
      id: `${product.id}-${selectedVariant?.id || 'default'}`,
      productId: product.id,
      variantId: selectedVariant?.id,
      name: product.name,
      price: selectedVariant?.price || product.price,
      quantity: quantity,
      image: images[activeImageIndex],
      categoryLabel: `${mediumType} // ${collectionTag}`,
      options: selectedOptions
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2400);
  };

  const scrollToSection = (id: string) => {
    soundManager.playToggle(0.06);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  // Derive symbolic details and prioritize custom owner-edited pillars
  const cleanInscription = product.inscription?.replace(/^#\s*/, "").trim() || "";

  // Documentation Perspectives
  const documentationPlates = [
    {
      title: "PRIMARY ANGLE",
      subtitle: "FRONTAL FORM & SILHOUETTE",
      detail: "Overall physical presence, architectural proportions, and structural balance."
    },
    {
      title: "TACTILE TEXTURE & GRAIN",
      subtitle: "FIBER COMPOSITION & SURFACE DENSITY",
      detail: "High-density weave / stoneware mineral glaze under neutral studio daylight."
    },
    {
      title: "THE INSCRIPTION",
      subtitle: "SCRIPTURAL DEBOSS & CALLIGRAPHIC EMBED",
      detail: "Zero exterior corporate logos. Conviction motif applied with archival precision."
    },
    {
      title: "CONSTRUCTION & JOINERY",
      subtitle: "SEAMS, REINFORCEMENTS & INTERNAL TAPE",
      detail: "Double-needle coverstitching, interior collar binding, and stress-point bar tacks."
    },
    {
      title: "SOVEREIGNTY PROFILE",
      subtitle: "REVERSE ANGLE & INTERNAL MARK",
      detail: "Clean unadorned back. The surface belongs completely to the sovereign wearer."
    }
  ];
  const presetKnowledge = PRESET_SYMBOL_KNOWLEDGE[cleanInscription] || PRESET_SYMBOL_KNOWLEDGE[product.name] || DEFAULT_SYMBOL_KNOWLEDGE[cleanInscription];

  const symbolKnowledge = {
    represents: product.pillar1Represents || product.statementMeaning || presetKnowledge?.represents || "A scriptural distillation of unbending virtue and spiritual integrity.",
    whyChosen: product.pillar2WhyChosen || product.representation || presetKnowledge?.whyChosen || "Chosen as a tangible reminder that physical possessions must ground the soul rather than distract it.",
    communicates: product.pillar3Communicates || product.wearingCommunicates || presetKnowledge?.communicates || "A dignified refusal to conform to transient trends or commercialized identities.",
    wearerCarries: product.pillar4WearerCarries || product.statement || presetKnowledge?.wearerCarries || "An unwavering oath to embody moral uprightness, humility, and steadfast courage in public spaces."
  };

  return (
    <div 
      ref={dossierContainerRef}
      className="w-full min-h-screen sym-frosted-screen text-brand-text"
    >
      {/* 1. TOP ARCHIVAL DOSSIER NAVIGATION BAR */}
      <header
        style={{ top: "var(--sym-header-offset, 0px)" }}
        className="sticky z-30 bg-brand-bg/95 backdrop-blur-md border-b-2 border-brand-text shadow-sm transition-[top] duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
      >
        <div className="w-full max-w-none px-4 sm:px-8 lg:px-12 xl:px-16 py-3 flex items-center justify-between gap-4">
          
          {/* Left: Return action & Specimen Reference */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button 
              type="button"
              onClick={onClose}
              className="flex items-center gap-2 font-mono text-[10.5px] sm:text-xs font-black uppercase tracking-wider text-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer border-2 border-brand-text px-3 py-1.5 bg-brand-surface shadow-[2px_2px_0px_#000000] active:translate-x-[1px] active:translate-y-[1px]"
            >
              <ArrowLeft size={13} /> 
              <span>[ RETURN TO HOMEPAGE ]</span>
            </button>

            <div className="hidden sm:flex items-center gap-2.5 font-mono text-[10.5px] font-black uppercase tracking-wider">
              <span className="text-brand-accent-ink">ARTIFACT DOSSIER // {artifactNumber}</span>
              <span className="opacity-30">/</span>
              <span className="text-brand-text bg-brand-surface px-2 py-0.5 border border-brand-text text-[9px] font-black">
                {collectionTag}
              </span>
            </div>
          </div>

          {/* Right: Quick Section Jump Navigation & Close */}
          <div className="flex items-center gap-3">
            <nav aria-label="Dossier Sections" className="hidden xl:flex items-center gap-1 font-mono text-[10px] font-black uppercase tracking-wider whitespace-nowrap">
              <button 
                type="button"
                onClick={() => scrollToSection("dossier-identity")} 
                className="px-2 py-1 text-brand-text/80 hover:text-brand-accent-ink cursor-pointer transition-colors"
              >
                #IDENTITY
              </button>
              <span className="opacity-30">/</span>
              <button 
                type="button"
                onClick={() => scrollToSection("dossier-visuals")} 
                className="px-2 py-1 text-brand-text/80 hover:text-brand-accent-ink cursor-pointer transition-colors"
              >
                #VISUALS
              </button>
              <span className="opacity-30">/</span>
              <button 
                type="button"
                onClick={() => scrollToSection("dossier-symbol")} 
                className="px-2 py-1 text-brand-text/80 hover:text-brand-accent-ink cursor-pointer transition-colors"
              >
                #THE-SYMBOL
              </button>
              <span className="opacity-30">/</span>
              <button 
                type="button"
                onClick={() => scrollToSection("dossier-specimen")} 
                className="px-2 py-1 text-brand-text/80 hover:text-brand-accent-ink cursor-pointer transition-colors"
              >
                #THE-ARTIFACT
              </button>
              <span className="opacity-30">/</span>
              <button 
                type="button"
                onClick={() => scrollToSection("dossier-possession")} 
                className="px-2.5 py-1 bg-brand-text text-brand-bg hover:bg-brand-accent-ink hover:text-white border border-brand-text transition-colors cursor-pointer shadow-[1.5px_1.5px_0px_#000000]"
              >
                #POSSESSION
              </button>
            </nav>

            {/* Save to Wishlist */}
            <button
              type="button"
              onClick={handleToggleProductWishlist}
              aria-pressed={isProductSaved}
              aria-label={isProductSaved ? "Remove artifact from wishlist" : "Save artifact to wishlist"}
              title={isProductSaved ? "Saved to Wishlist" : "Save to Wishlist"}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 border-2 border-brand-text transition-colors cursor-pointer shadow-[2px_2px_0px_var(--color-ink)] text-[10px] font-mono font-black uppercase tracking-wider ${
                isProductSaved
                  ? "bg-brand-accent-ink text-white"
                  : "bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text"
              }`}
            >
              <Bookmark size={13} fill={isProductSaved ? "currentColor" : "none"} />
              <span className="hidden sm:inline">{isProductSaved ? "SAVED" : "SAVE"}</span>
            </button>

            {/* Copy Dossier Direct URL */}
            <button 
              type="button"
              onClick={async () => {
                soundManager.playClick();
                const identifier = product.productId || product.sku || product.id;
                const canonicalUrl = `${window.location.origin}/artifact/${identifier}`;
                const ok = await copyTextWithFallback(canonicalUrl);
                if (ok) {
                  setCopiedLink(true);
                  showToast({
                    title: "Link Copied",
                    description: artifactTitle,
                    tone: "neutral",
                  });
                  setTimeout(() => setCopiedLink(false), 2400);
                }
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text transition-colors cursor-pointer shadow-[2px_2px_0px_var(--color-ink)] text-[10px] font-mono font-black uppercase tracking-wider"
              title="Copy Artifact URL"
              aria-label={copiedLink ? "Artifact URL copied" : "Copy artifact URL"}
            >
              {copiedLink ? (
                <>
                  <Check size={13} className="text-brand-accent-ink" />
                  <span className="hidden sm:inline">URL COPIED</span>
                </>
              ) : (
                <>
                  <Share2 size={13} />
                  <span className="hidden sm:inline">SHARE</span>
                </>
              )}
            </button>

            {/* Close Action */}
            <button 
              type="button"
              onClick={onClose}
              className="p-1.5 sm:p-2 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text transition-colors cursor-pointer shadow-[2px_2px_0px_var(--color-ink)]"
              title="Dismiss Dossier"
              aria-label="Close product dossier"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* 2. OWNER ARCHIVIST CONTROLS (When Edit/Delete are provided) */}
      {(onEditProduct || onDeleteProduct) && (
        <div className="bg-brand-surface border-b-2 border-brand-text">
          <div className="w-full max-w-none px-4 sm:px-8 lg:px-12 xl:px-16 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase font-black tracking-widest text-brand-accent-ink">
              <Sliders size={13} />
              <span>STUDIO ARCHIVIST CONTROLS // {product.productId || product.sku}</span>
            </div>
            <div className="flex items-center gap-2">
              {onEditProduct && (
                <button
                  type="button"
                  onClick={() => onEditProduct(product.id)}
                  className="px-3 py-1 bg-brand-text text-brand-bg font-mono text-[9px] font-black uppercase tracking-widest hover:bg-brand-accent-ink hover:text-white flex items-center gap-1.5 transition-colors border border-brand-text cursor-pointer"
                >
                  <Edit3 size={11} /> EDIT RECORD
                </button>
              )}
              {onDeleteProduct && (
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  className="px-3 py-1 bg-[#ff4500] text-white font-mono text-[9px] font-black uppercase tracking-widest hover:bg-brand-text hover:text-brand-bg flex items-center gap-1.5 transition-colors border border-brand-text cursor-pointer"
                >
                  <Trash2 size={11} /> EXPUNGE
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MAIN SPECIMEN DOSSIER BODY */}
      <div className="w-full max-w-none px-4 sm:px-8 lg:px-12 xl:px-16 py-12 sm:py-16 space-y-24">

        {/* ============================================================
            SECTION 1: ARTIFACT IDENTIFICATION
            ============================================================ */}
        <section id="dossier-identity" aria-label="Artifact Identification" className="space-y-6 border-b-2 border-brand-text pb-12">
          
          {/* Identity Hierarchy Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs sm:text-sm font-black uppercase tracking-widest bg-brand-text text-brand-bg px-3 py-1 border-2 border-brand-text shadow-[2px_2px_0px_#000000]">
                ARTIFACT / {artifactNumber}
              </span>
              {isSoldOut && (
                <span className="font-mono text-xs sm:text-sm font-black uppercase tracking-widest bg-[#ff4500] text-white px-3 py-1 border-2 border-brand-text shadow-[2px_2px_0px_var(--color-ink)]">
                  SOLD OUT
                </span>
              )}
              <span className="font-mono text-[10px] sm:text-xs font-black uppercase tracking-widest text-brand-accent-ink border border-brand-accent-ink/40 bg-brand-accent/10 px-2.5 py-1">
                COLLECTION // {collectionTag}
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono text-[10px] sm:text-xs uppercase font-bold text-brand-text/75">
              <span>STATUS:</span>
              <span className={`font-black px-2 py-0.5 border border-brand-text ${isSoldOut ? "bg-[#ff4500] text-white" : "text-brand-text bg-brand-surface"}`}>
                {isSoldOut ? "SOLD OUT" : "AVAILABLE"}
              </span>
            </div>
          </div>

          {/* Monumental Inscription & Title Display */}
          <div className="space-y-4 pt-2">
            {/* Arabic Inscription */}
            {product.inscription && (
              <div className="flex items-baseline gap-4">
                <span 
                  dir="rtl" 
                  className="text-4xl sm:text-6xl lg:text-7xl font-serif font-black text-brand-accent-ink tracking-normal leading-none select-none"
                >
                  {product.inscription.startsWith('#') ? product.inscription : `# ${product.inscription}`}
                </span>
              </div>
            )}

            {/* Artifact Title */}
            <h1 className="font-display text-5xl sm:text-7xl lg:text-8xl font-extrabold uppercase tracking-[-0.035em] text-brand-text leading-[0.94]">
              {artifactTitle}
            </h1>

            {/* Conceptual Statement */}
            <div className="max-w-3xl pt-2">
              <div className="bg-brand-surface-elevated border-2 border-brand-text p-5 sm:p-6 shadow-[4px_4px_0px_var(--color-ink)]">
                <p className="font-sans text-base sm:text-lg lg:text-xl font-semibold text-brand-text leading-relaxed">
                  {conceptualStatement}
                </p>
              </div>
            </div>
          </div>

          {/* Dossier Quick Spec Metadata */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 font-mono text-xs border-t border-brand-text/20">
            <div>
              <span className="text-brand-text/75 block text-[9px] uppercase font-bold">MEDIUM</span>
              <span className="font-black uppercase">{mediumType}</span>
            </div>
            <div>
              <span className="text-brand-text/75 block text-[9px] uppercase font-bold">EDITION RUN</span>
              <span className="font-black uppercase text-brand-accent-ink">{editionLabel}</span>
            </div>
            <div>
              <span className="text-brand-text/75 block text-[9px] uppercase font-bold">MATERIAL / DENSITY</span>
              <span className="font-black uppercase text-base truncate block">{product.material || "280 GSM COMBED COTTON"}</span>
            </div>
            <div>
              <span className="text-brand-text/75 block text-[9px] uppercase font-bold">PRIMARY SURFACE</span>
              <span className="font-black uppercase">ZERO EXTERIOR MARKS</span>
            </div>
          </div>
        </section>


        {/* ============================================================
            SECTION 2: VISUAL DOCUMENTATION
            ============================================================ */}
        <section id="dossier-visuals" aria-label="Visual Documentation" className="space-y-8">
          
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b-2 border-brand-text pb-4">
            <div>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold uppercase tracking-[-0.03em]">
                Visual Documentation
              </h2>
            </div>
            <div className="meta-label flex items-center gap-2.5 flex-wrap">
              <span>Unfiltered Studio Light</span>
              <span>&middot;</span>
              <span className="text-brand-accent-ink font-semibold">Ratio: 3:4 Archival Plate</span>
              <span>&middot;</span>
              <span>1:1 Physical Fidelity</span>
            </div>
          </div>

          {/* Main Hero Visual Plate */}
          <div className="relative border-2 border-brand-text bg-brand-surface shadow-[5px_5px_0px_var(--color-ink)] p-4 sm:p-6 lg:p-8">

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              
              {/* Primary Image Viewport (Strict 3:4 Archival Specification) */}
              <div className="lg:col-span-6 xl:col-span-6 flex flex-col items-center justify-center">
                <div 
                  data-artifact-card="true"
                  data-specimen-card="true"
                  data-specimen-preview="true"
                  data-preview-canvas="true"
                  data-zoom-canvas="true"
                  onMouseMove={(e) => {
                    if (!isPlateZoomed) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                    setZoomOrigin({ x, y });
                  }}
                  onMouseLeave={() => {
                    if (isPlateZoomed) setIsPlateZoomed(false);
                  }}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("button")) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                    setZoomOrigin({ x, y });
                    soundManager.playToggle(0.05);
                    setIsPlateZoomed((prev) => !prev);
                  }}
                  className={`w-full max-w-[480px] aspect-[3/4] max-h-[620px] relative bg-brand-bg border-2 border-brand-text overflow-hidden group shadow-[4px_4px_0px_var(--color-ink)] ${
                    isPlateZoomed ? "cursor-zoom-out" : "cursor-zoom-in"
                  }`}
                >
                  <motion.img 
                    key={activeImageIndex}
                    src={images[activeImageIndex] || STUDIO_FALLBACK_IMAGE} 
                    alt={`${artifactTitle} - Perspective 0${activeImageIndex + 1}`}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const target = e.currentTarget as HTMLImageElement;
                      if (target.src !== STUDIO_FALLBACK_IMAGE) {
                        target.src = STUDIO_FALLBACK_IMAGE;
                      }
                    }}
                    initial={{ scale: 0.94, y: 5 }}
                    animate={{ 
                      scale: isPlateZoomed ? 1.85 : 1, 
                      y: 0,
                      transition: {
                        type: "spring",
                        stiffness: 650,
                        damping: 26,
                        mass: 0.4
                      }
                    }}
                    style={{
                      transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                    }}
                    className="absolute inset-0 w-full h-full object-cover select-none"
                  />

                  {/* Perspective Badge */}
                  <div className="absolute top-3 left-3 z-10 flex flex-col gap-1 items-start">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] bg-brand-text text-brand-bg px-2.5 py-1">
                      Plate 0{activeImageIndex + 1} &middot; {documentationPlates[activeImageIndex]?.title || "Documentation"}
                    </span>
                    <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] bg-brand-surface-elevated text-brand-text px-2 py-0.5 border border-brand-text">
                      {documentationPlates[activeImageIndex]?.subtitle || "Archival Plate 3:4"}
                    </span>
                  </div>

                  {/* Lightbox / Zoom Triggers */}
                  <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playToggle(0.05);
                        setIsPlateZoomed((prev) => !prev);
                      }}
                      className={`p-2 border border-brand-text shadow-[2px_2px_0px_var(--color-ink)] transition-colors cursor-pointer ${
                        isPlateZoomed
                          ? "bg-brand-accent-ink text-white"
                          : "bg-brand-surface/90 hover:bg-brand-text hover:text-brand-bg text-brand-text"
                      }`}
                      title={isPlateZoomed ? "Reset Zoom" : "Zoom Plate"}
                      aria-pressed={isPlateZoomed}
                      aria-label={isPlateZoomed ? "Reset image zoom" : "Zoom plate image"}
                    >
                      {isPlateZoomed ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowFullscreenImage(true)}
                      className="p-2 bg-brand-surface/90 hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text shadow-[2px_2px_0px_var(--color-ink)] transition-colors cursor-pointer"
                      title="Inspect Fullscreen Artifact"
                      aria-label="Inspect fullscreen image"
                    >
                      <Maximize2 size={16} />
                    </button>
                  </div>

                  {/* Navigation Arrows */}
                  {images.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playToggle(0.06);
                          setActiveImageIndex(prev => (prev === 0 ? images.length - 1 : prev - 1));
                        }}
                        className="absolute left-3 top-1/2 -translate-y-1/2 z-10 p-2.5 bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] cursor-pointer transition-colors"
                        title="Previous Perspective"
                        aria-label="Previous perspective image"
                      >
                        <ChevronLeft size={20} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playToggle(0.06);
                          setActiveImageIndex(prev => (prev === images.length - 1 ? 0 : prev + 1));
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 z-10 p-2.5 bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] cursor-pointer transition-colors"
                        title="Next Perspective"
                        aria-label="Next perspective image"
                      >
                        <ChevronRight size={20} />
                      </button>
                    </>
                  )}

                  {/* Corner Stamp */}
                  <div className="absolute bottom-3 right-3 z-10 font-mono text-[8px] font-black uppercase tracking-widest bg-brand-bg text-brand-text px-2 py-0.5 border border-brand-text">
                    STUDIO ARCHIVE // PHYSICAL ARTIFACT
                  </div>
                </div>
              </div>

              {/* Documentation Ledger Column */}
              <div className="lg:col-span-6 xl:col-span-6 space-y-4 font-mono flex flex-col justify-between">
                
                {/* Plate Analysis Header */}
                <div className="border-b-2 border-brand-text pb-3">
                  <h3 className="text-lg sm:text-xl font-black uppercase text-brand-text tracking-tight">
                    {documentationPlates[activeImageIndex]?.title || "ARCHIVAL ANGLE"}
                  </h3>
                  <p className="text-[11px] text-brand-text/80 uppercase mt-1 leading-relaxed font-bold">
                    {documentationPlates[activeImageIndex]?.detail || "Uncompromised capture of structural craftsmanship."}
                  </p>
                </div>

                {/* Perspective Selectors (Full List of Plates with 3:4 Previews) */}
                <div className="space-y-2">
                  <span className="text-[9px] font-black uppercase tracking-widest text-brand-text/75 block">
                    REGISTERED PERSPECTIVES:
                  </span>
                  <div className="space-y-2">
                    {images.map((_, idx) => {
                      const isActive = activeImageIndex === idx;
                      const plate = documentationPlates[idx] || { title: `PERSPECTIVE 0${idx + 1}`, subtitle: "TECHNICAL CAPTURE" };
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            soundManager.playClick(0.07);
                            setActiveImageIndex(idx);
                          }}
                          aria-pressed={isActive}
                          className={`w-full text-left px-3 py-2.5 sm:py-3 border-2 transition-all cursor-pointer flex items-center justify-between ${
                            isActive
                              ? "bg-brand-text text-brand-bg border-brand-text shadow-[3px_3px_0px_#000000]"
                              : "bg-brand-surface text-brand-text border-brand-text/70 hover:border-brand-text hover:bg-brand-text/5"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={`text-[10px] font-black font-mono ${isActive ? "text-brand-accent" : "text-brand-text/75"}`}>
                              [0{idx + 1}]
                            </span>
                            <div className="w-8 h-[40px] shrink-0 aspect-[3/4] border border-brand-text/30 bg-brand-bg overflow-hidden">
                              <img 
                                src={images[idx] || STUDIO_FALLBACK_IMAGE} 
                                alt="" 
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  if (target.src !== STUDIO_FALLBACK_IMAGE) target.src = STUDIO_FALLBACK_IMAGE;
                                }}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 truncate">
                              <div className="text-[11px] font-black uppercase truncate">{plate.title}</div>
                              <div className={`text-[9px] uppercase truncate ${isActive ? "text-brand-bg/85" : "text-brand-text/75"}`}>
                                {plate.subtitle}
                              </div>
                            </div>
                          </div>
                          <span className={`text-[8.5px] font-black uppercase shrink-0 px-2 py-0.5 border ${
                            isActive ? "border-brand-accent-ink bg-brand-accent-ink text-white" : "border-brand-text/30 text-brand-text/75"
                          }`}>
                            {isActive ? "ACTIVE" : "VIEW"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Tactile Material Spec Note & Actions */}
                <div className="pt-3 border-t-2 border-brand-text/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-[9.5px] text-brand-text/80 uppercase leading-relaxed flex-1">
                    <span className="font-bold text-brand-text">RECORD NOTE:</span> Batch-finished textiles and kiln-fired mineral glazes may carry subtle surface variations.
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFullscreenImage(true)}
                    className="shrink-0 px-3.5 py-2 bg-brand-text text-brand-bg hover:bg-brand-accent-ink hover:text-white border border-brand-text text-[9px] font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#000000]"
                  >
                    <Maximize2 size={12} />
                    <span>FULLSCREEN</span>
                  </button>
                </div>

              </div>

            </div>
          </div>

          {/* Secondary Visual Strip (Multi-Plate Macro Grid in 3:4 Archival Format) */}
          {images.length > 1 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {images.map((img, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.08);
                    setActiveImageIndex(idx);
                  }}
                  aria-pressed={activeImageIndex === idx}
                  aria-label={`Select plate 0${idx + 1}: ${documentationPlates[idx]?.title || "Perspective"}`}
                  className={`text-left border-2 border-brand-text p-2 bg-brand-surface cursor-pointer group transition-all ${
                    activeImageIndex === idx ? "shadow-[4px_4px_0px_#000000] bg-brand-text/5 border-brand-accent-ink" : "hover:shadow-[2px_2px_0px_#000000]"
                  }`}
                >
                  <div className="aspect-[3/4] overflow-hidden border border-brand-text relative bg-brand-bg">
                    <img 
                      src={img || STUDIO_FALLBACK_IMAGE} 
                      alt="" 
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.src !== STUDIO_FALLBACK_IMAGE) {
                          target.src = STUDIO_FALLBACK_IMAGE;
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-500" 
                    />
                    <span className="absolute bottom-1.5 left-1.5 font-mono text-[8px] font-black bg-brand-text text-brand-bg px-1.5 py-0.5 border border-brand-text">
                      PLATE 0{idx + 1} // 3:4
                    </span>
                  </div>
                  <div className="font-mono text-[9px] font-black uppercase text-brand-text pt-2 truncate">
                    {documentationPlates[idx]?.title || `PLATE 0${idx + 1}`}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>


        {/* ============================================================
            SECTION 3: THE SYMBOL
            ============================================================ */}
        <section id="dossier-symbol" aria-label="The Symbol" className="space-y-8">
          
          <div className="border-b-2 border-brand-text pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-3xl sm:text-5xl font-mono font-black uppercase tracking-tight">
                  # THE SYMBOL
                </h2>
                {cleanInscription && (
                  <span className="font-mono text-xl sm:text-2xl font-black bg-brand-text text-brand-bg px-3.5 py-1 border-2 border-brand-text shadow-[2px_2px_0px_#000000]">
                    {cleanInscription}
                  </span>
                )}
              </div>
              <p className="font-mono text-xs sm:text-sm text-brand-text/80 uppercase mt-2 max-w-2xl leading-relaxed">
                An artifact is not merely apparel or hardware. It is a physical carrier of meaning. What you wear communicates what you believe.
              </p>
            </div>
            
            {onEditProduct && (
              <button
                type="button"
                onClick={() => onEditProduct(product.id)}
                className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface border-2 border-brand-text text-[10px] font-mono font-black uppercase tracking-wider hover:bg-brand-text hover:text-brand-bg transition-all shadow-[2px_2px_0px_#000000] cursor-pointer"
                title="Edit these 4 pillars in Studio Manager"
              >
                <Edit3 size={12} />
                <span>EDIT PILLARS</span>
              </button>
            )}
          </div>

          {/* 4 Pillars of Symbolic Meaning */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            
            {/* 1. What the symbol represents */}
            <div className="border-2 border-brand-text bg-brand-surface p-6 sm:p-8 shadow-[5px_5px_0px_#000000] space-y-3">
              <h3 className="font-mono text-lg sm:text-xl font-black uppercase text-brand-text tracking-tight">
                WHAT THE SYMBOL REPRESENTS
              </h3>
              <p className="font-mono text-xs sm:text-[13px] normal-case text-brand-text/85 leading-relaxed font-normal">
                {symbolKnowledge.represents}
              </p>
            </div>

            {/* 2. Why it was chosen */}
            <div className="border-2 border-brand-text bg-brand-surface p-6 sm:p-8 shadow-[5px_5px_0px_#000000] space-y-3">
              <h3 className="font-mono text-lg sm:text-xl font-black uppercase text-brand-text tracking-tight">
                WHY IT WAS CHOSEN
              </h3>
              <p className="font-mono text-xs sm:text-[13px] normal-case text-brand-text/85 leading-relaxed font-normal">
                {symbolKnowledge.whyChosen}
              </p>
            </div>

            {/* 3. What the artifact communicates */}
            <div className="border-2 border-brand-text bg-brand-surface p-6 sm:p-8 shadow-[5px_5px_0px_#000000] space-y-3">
              <h3 className="font-mono text-lg sm:text-xl font-black uppercase text-brand-text tracking-tight">
                WHAT THE ARTIFACT COMMUNICATES
              </h3>
              <p className="font-mono text-xs sm:text-[13px] normal-case text-brand-text/85 leading-relaxed font-normal">
                {symbolKnowledge.communicates}
              </p>
            </div>

            {/* 4. What idea the wearer is carrying */}
            <div className="border-2 border-brand-text bg-brand-surface p-6 sm:p-8 shadow-[5px_5px_0px_#000000] space-y-3">
              <h3 className="font-mono text-lg sm:text-xl font-black uppercase text-brand-text tracking-tight">
                WHAT IDEA THE WEARER IS CARRYING
              </h3>
              <p className="font-mono text-xs sm:text-[13px] normal-case text-brand-text/85 leading-relaxed font-normal">
                {symbolKnowledge.wearerCarries}
              </p>
            </div>

          </div>

          {/* Dedicated Studio Doctrine Callout */}
          <div className="border-[2.5px] border-brand-text bg-brand-text text-brand-bg p-8 sm:p-10 shadow-[6px_6px_0px_#ff4500] relative">
            <h3 className="font-mono text-2xl sm:text-3xl font-black uppercase tracking-tight">
              "WE DO NOT TURN OUR WEARERS INTO UNPAID BILLBOARDS."
            </h3>
            <p className="font-mono text-xs sm:text-sm opacity-85 uppercase leading-relaxed max-w-3xl mt-2">
              Every millimeter of the visible garment belongs to the human being wearing it. Our maker's insignia is restricted entirely to the internal collar tape or vessel base. You are representing an enduring virtue, not corporate equity.
            </p>
          </div>
        </section>


        {/* ============================================================
            SECTION 4: THE ARTIFACT
            ============================================================ */}
        <section id="dossier-specimen" aria-label="The Artifact Specifications" className="space-y-8">
          
          <div className="border-b-2 border-brand-text pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl sm:text-5xl font-mono font-black uppercase tracking-tight">
                # THE ARTIFACT
              </h2>
            </div>
            <div className="font-mono text-[10px] uppercase font-bold text-brand-text/75">
              PURE FACTUAL DOCUMENTATION • ZERO LUXURY HYPERBOLE
            </div>
          </div>

          {/* Factual Specification Matrix */}
          <div className="border-2 border-brand-text bg-brand-surface shadow-[6px_6px_0px_#000000]">
            <table className="w-full text-left font-mono border-collapse">
              <tbody className="divide-y-2 divide-brand-text text-xs sm:text-sm">
                
                {/* Material */}
                <tr className="hover:bg-brand-text/5">
                  <th className="p-4 sm:p-5 uppercase font-black text-brand-accent-ink text-xs w-1/3 border-r-2 border-brand-text bg-brand-text/5">
                    MATERIAL COMPOSITION
                  </th>
                  <td className="p-4 sm:p-5 uppercase font-bold text-brand-text">
                    {product.material || "HEAVYWEIGHT COMBED RING-SPUN COTTON (280-450 GSM)"}
                  </td>
                </tr>

                {/* Construction */}
                <tr className="hover:bg-brand-text/5">
                  <th className="p-4 sm:p-5 uppercase font-black text-brand-accent-ink text-xs w-1/3 border-r-2 border-brand-text bg-brand-text/5">
                    CONSTRUCTION &amp; JOINERY
                  </th>
                  <td className="p-4 sm:p-5 uppercase text-brand-text/90">
                    Double-needle reinforced coverstitching, 1x1 rib collar binding, twill neck tape reinforcement, and blind hem edge finishing.
                  </td>
                </tr>

                {/* Print Technique */}
                <tr className="hover:bg-brand-text/5">
                  <th className="p-4 sm:p-5 uppercase font-black text-brand-accent-ink text-xs w-1/3 border-r-2 border-brand-text bg-brand-text/5">
                    PRINT &amp; DEBOSS TECHNIQUE
                  </th>
                  <td className="p-4 sm:p-5 uppercase text-brand-text/90">
                    {product.printMethod || "High-density water-based pigment print / stoneware ceramic glaze applied in studio runs."}
                  </td>
                </tr>

                {/* Fit & Silhouette */}
                <tr className="hover:bg-brand-text/5">
                  <th className="p-4 sm:p-5 uppercase font-black text-brand-accent-ink text-xs w-1/3 border-r-2 border-brand-text bg-brand-text/5">
                    FIT &amp; SILHOUETTE
                  </th>
                  <td className="p-4 sm:p-5 uppercase text-brand-text/90">
                    {product.fit || "Boxy architectural cut with dropped shoulders, generous chest clearance, and structured fabric drape."}
                  </td>
                </tr>

                {/* Dimensions */}
                <tr className="hover:bg-brand-text/5">
                  <th className="p-4 sm:p-5 uppercase font-black text-brand-accent-ink text-xs w-1/3 border-r-2 border-brand-text bg-brand-text/5">
                    DIMENSIONS &amp; SPECIFICATIONS
                  </th>
                  <td className="p-4 sm:p-5 uppercase text-brand-text/90">
                    {product.dimensions || product.capacity || "Graded unisex matrix: S (Pit 56cm, Len 70cm) | M (Pit 59cm, Len 72cm) | L (Pit 62cm, Len 74cm) | XL (Pit 65cm, Len 76cm)"}
                  </td>
                </tr>

                {/* Care */}
                <tr className="hover:bg-brand-text/5">
                  <th className="p-4 sm:p-5 uppercase font-black text-brand-accent-ink text-xs w-1/3 border-r-2 border-brand-text bg-brand-text/5">
                    MAINTENANCE &amp; CARE
                  </th>
                  <td className="p-4 sm:p-5 uppercase text-brand-text/90">
                    {product.careInstructions || "Machine wash cold inside-out with neutral detergent. Line dry in shade. Do not tumble dry. Do not iron directly onto debossed calligraphy."}
                  </td>
                </tr>

                {/* Brand Placement Mandate */}
                <tr className="hover:bg-brand-text/5">
                  <th className="p-4 sm:p-5 uppercase font-black text-brand-accent-ink text-xs w-1/3 border-r-2 border-brand-text bg-brand-text/5">
                    MAKER PLACEMENT
                  </th>
                  <td className="p-4 sm:p-5 uppercase font-black text-brand-text">
                    STRICTLY INTERIOR (COLLAR TAPE / BASE STAMP ONLY). NEVER EXTERIOR CHEST.
                  </td>
                </tr>

                {/* Studio Provenance */}
                <tr className="hover:bg-brand-text/5">
                  <th className="p-4 sm:p-5 uppercase font-black text-brand-accent-ink text-xs w-1/3 border-r-2 border-brand-text bg-brand-text/5">
                    STUDIO PROVENANCE
                  </th>
                  <td className="p-4 sm:p-5 uppercase text-brand-text/90">
                    Designed, documented, and finished in limited studio batch runs.
                  </td>
                </tr>

              </tbody>
            </table>
          </div>

          {/* Size Chart Trigger (if wearable) */}
          {mediumType === "WEAR" && (
            <div className="flex justify-start">
              <button
                type="button"
                onClick={() => setShowSizeGuide(true)}
                className="inline-flex items-center gap-2 font-mono text-xs font-black uppercase tracking-wider text-brand-text hover:text-brand-accent border-2 border-brand-text bg-brand-surface px-4 py-2 shadow-[2px_2px_0px_#000000] cursor-pointer"
              >
                <Ruler size={14} />
                <span>EXAMINE DETAILED SIZE CHART &amp; BODY MEASUREMENTS</span>
              </button>
            </div>
          )}
        </section>


        {/* ============================================================
            SECTION 5: POSSESSION
            ============================================================ */}
        <section 
          ref={possessionRef}
          id="dossier-possession" 
          aria-label="Possession Protocol" 
          className="space-y-8 border-t-4 border-brand-text pt-16"
        >
          <div className="border-b-2 border-brand-text pb-4">
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-mono font-black uppercase tracking-tight">
              # POSSESSION
            </h2>
            <p className="font-mono text-xs sm:text-sm text-brand-text/80 uppercase mt-2 max-w-2xl leading-relaxed">
              Now that you understand the artifact and its symbolic weight, register custody of this physical artifact. Allotments are strictly limited per edition.
            </p>
          </div>

          {/* ACQUISITION INTERFACE - DEDICATED LARGE ACQUIRE BUTTON (NO PRICE ON SPECIFICATION PAGE) */}
          <div className="border-[2.5px] border-brand-text bg-brand-surface p-6 sm:p-10 lg:p-12 shadow-[8px_8px_0px_#000000] space-y-8">
            
            {/* Specimen Status Row (NO PRICE) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 border-b-2 border-brand-text pb-6">
              <div>
                <div className="text-xl sm:text-3xl font-mono font-black text-brand-text uppercase tracking-tight">
                  {product.name}
                </div>
                <div className="font-mono text-[10px] text-brand-text/75 uppercase mt-1">
                  EDITION: {editionLabel} • DIRECT STUDIO ORDER
                </div>
              </div>

              {/* Allotment & Batch Status */}
              <div className="font-mono text-left sm:text-right border-l-2 sm:border-l-0 sm:border-r-2 border-brand-accent-ink pl-4 sm:pl-0 sm:pr-4">
                <div className="text-sm sm:text-base font-black uppercase text-brand-accent-ink">
                  {!isSoldOut ? "AVAILABLE" : "ALLOTTED // WAITLIST ONLY"}
                </div>
                <div className="text-[10px] text-brand-text/75 uppercase">
                  BATCH: {editionLabel}
                </div>
              </div>
            </div>

            {/* ONLY THE ACQUIRE BUTTON IN LARGE SIZE */}
            <div className="pt-2 space-y-4">
              <button
                type="button"
                onClick={handlePossess}
                disabled={isSoldOut}
                className="w-full py-6 sm:py-8 px-6 sm:px-10 font-mono text-base sm:text-xl font-black uppercase tracking-wider bg-brand-accent-ink text-white hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)] hover:shadow-[8px_8px_0px_var(--color-ink)] active:translate-x-[2px] active:translate-y-[2px] transition-all flex items-center justify-between gap-4 cursor-pointer group disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <div className="flex flex-col text-left">
                  <span className="text-[10px] sm:text-xs font-bold opacity-90 uppercase tracking-widest">
                    ARCHIVAL PROTOCOL //
                  </span>
                  <span className="text-base sm:text-2xl font-black uppercase tracking-wider">
                    {added ? "SECURED TO POSSESSION" : "ADD TO POSSESSION"}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 bg-black/25 px-4 py-3 border border-current/25 shrink-0 group-hover:bg-brand-accent-ink group-hover:text-white transition-colors">
                  <span className="text-xs font-black uppercase tracking-wider hidden sm:inline">
                    {added ? "OPENING CART" : "ADD TO CART"}
                  </span>
                  <ArrowRight size={22} className="group-hover:translate-x-1 transition-transform" />
                </div>
              </button>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1 text-[10px] font-mono uppercase text-brand-text/75">
                <span className="font-bold tracking-wider">
                  [ ORDER DIRECTLY ON WEBSITE // TRACKED IN STUDIO ARCHIVE ]
                </span>
                <a
                  href={getWhatsAppUrl(buildWhatsAppProductInquiry({
                    name: artifactTitle,
                    sku: product.sku,
                    productId: product.productId,
                    price: product.price,
                    medium: mediumType
                  }))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-brand-text/80 hover:text-brand-text underline underline-offset-2 transition-colors cursor-pointer"
                >
                  <MessageCircle size={12} />
                  <span>Optional: Ask on WhatsApp ({STUDIO_WHATSAPP_LOCAL_DISPLAY})</span>
                </a>
              </div>
            </div>

            {/* Shipping & Custody Logistics */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-6 border-t-2 border-brand-text font-mono text-xs">
              <div className="flex items-start gap-3">
                <Truck size={18} className="text-brand-accent-ink shrink-0 mt-0.5" />
                <div>
                  <div className="font-black uppercase">NATIONWIDE DISPATCH</div>
                  <p className="text-brand-text/75 uppercase text-[10.5px] mt-0.5">
                    2–4 business days via tracked domestic courier across Pakistan.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ShieldCheck size={18} className="text-brand-accent-ink shrink-0 mt-0.5" />
                <div>
                  <div className="font-black uppercase">STUDIO PACKAGING</div>
                  <p className="text-brand-text/75 uppercase text-[10.5px] mt-0.5">
                    Packed in protective kraft studio packaging with order dispatch documentation.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Info size={18} className="text-brand-accent-ink shrink-0 mt-0.5" />
                <div>
                  <div className="font-black uppercase">RETURN &amp; EXCHANGE</div>
                  <p className="text-brand-text/75 uppercase text-[10.5px] mt-0.5">
                    7-day return &amp; size exchange eligibility for unworn items with original tags (see Refund Policy).
                  </p>
                </div>
              </div>
            </div>

          </div>
        </section>

      </div>

      {/* STICKY BOTTOM QUICK-ACQUIRE DOCK (Appears when scrolling deep into the dossier) */}
      {showStickyAcquire && (
        <div
          className="fixed bottom-0 inset-x-0 z-50 bg-brand-bg/95 backdrop-blur-md border-t-2 border-brand-text p-3 sm:p-4 shadow-[0px_-4px_12px_rgba(0,0,0,0.15)]"
        >
          <div className="w-full max-w-none px-4 sm:px-8 lg:px-12 xl:px-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-black uppercase text-brand-accent-ink hidden sm:inline">
                ARTIFACT / {artifactNumber}
              </span>
              <div>
                <div className="font-mono text-xs sm:text-sm font-black uppercase truncate max-w-[200px] sm:max-w-xs text-brand-text">
                  {artifactTitle}
                </div>
                <div className="font-mono text-[10px] font-bold text-brand-accent-ink uppercase">
                  {isSoldOut ? "SOLD OUT // ARCHIVAL EDITION" : "AVAILABLE TO ORDER"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {isSoldOut ? (
                <button
                  type="button"
                  onClick={() => scrollToSection("dossier-possession")}
                  className="px-5 py-2.5 font-mono text-xs font-black uppercase tracking-wider bg-brand-surface text-brand-text hover:bg-brand-accent-ink hover:text-white border-2 border-brand-text shadow-[3px_3px_0px_#000000] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-2"
                >
                  <Bell size={14} className="text-brand-accent-ink" />
                  <span>NOTIFY ME // SOLD OUT</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handlePossess}
                    className="px-5 py-2.5 font-mono text-xs font-black uppercase tracking-wider bg-brand-accent-ink text-white hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <span>{added ? "ADDED TO CART" : "ADD TO CART"}</span>
                    <ArrowRight size={14} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FULLSCREEN ARTIFACT LIGHTBOX */}
      {showFullscreenImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen product view"
          onClick={() => setShowFullscreenImage(false)}
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl max-h-[90vh] border-2 border-white bg-black cursor-default"
          >
            <img 
              src={images[activeImageIndex] || STUDIO_FALLBACK_IMAGE} 
              alt={artifactTitle} 
              referrerPolicy="no-referrer"
              onError={(e) => {
                const target = e.currentTarget;
                if (target.src !== STUDIO_FALLBACK_IMAGE) {
                  target.src = STUDIO_FALLBACK_IMAGE;
                }
              }}
              className="max-w-full max-h-[85vh] object-contain mx-auto"
            />
            <div className="absolute top-3 left-3 bg-black text-white font-mono text-xs px-2.5 py-1 border border-white">
              PLATE 0{activeImageIndex + 1} // {documentationPlates[activeImageIndex]?.title}
            </div>
            <button
              type="button"
              onClick={() => setShowFullscreenImage(false)}
              aria-label="Close fullscreen view"
              className="absolute top-3 right-3 p-2 bg-black text-white hover:bg-white hover:text-black border border-white transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* DETAILED INTERACTIVE SIZE CHART MODAL */}
      <SizeGuideModal
        isOpen={showSizeGuide}
        onClose={() => setShowSizeGuide(false)}
        initialMedium={product.medium || product.name}
        selectedSize={selectedOptions.Size}
        availableSizes={product.availableSizes}
        onSelectSize={(sz) => setSelectedOptions((prev) => ({ ...prev, Size: sz }))}
      />

      {/* DELETE CONFIRMATION MODAL */}
      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-delete-modal-title"
          className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center p-2.5 sm:p-4 overflow-hidden"
        >
          <div className="bg-brand-surface border-2 border-brand-text p-4 sm:p-6 md:p-8 max-w-md w-full max-h-[82dvh] sm:max-h-[88dvh] overflow-y-auto overscroll-contain shadow-[6px_6px_0px_#000000] sm:shadow-[8px_8px_0px_#000000] space-y-4 sm:space-y-6 text-brand-text font-mono">
            <div className="space-y-3">
              <h3 id="product-delete-modal-title" className="text-xl font-black uppercase tracking-tight">CONFIRM EXPULSION</h3>
              <p className="text-xs uppercase text-brand-text/80 leading-relaxed">
                Permanently expunge <strong>"{product.name}"</strong> from archive records and studio ledger?
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t-2 border-brand-text">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 text-xs font-black uppercase border-2 border-brand-text bg-brand-bg hover:bg-brand-text/10 transition-colors cursor-pointer"
              >
                ABORT
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  if (onDeleteProduct) {
                    setIsDeleting(true);
                    try {
                      await onDeleteProduct(product.id, product.name);
                    } finally {
                      setIsDeleting(false);
                      setShowDeleteModal(false);
                    }
                  }
                }}
                className="px-5 py-2 text-xs font-black uppercase bg-[#ff4500] hover:bg-brand-text hover:text-brand-bg text-white border-2 border-brand-text cursor-pointer transition-colors shadow-[2px_2px_0px_var(--color-ink)]"
              >
                {isDeleting ? "EXPUNGING..." : "CONFIRM PURGE"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
