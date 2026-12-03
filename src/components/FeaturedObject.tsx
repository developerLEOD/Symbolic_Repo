import React, { useState } from "react";
import { ShoppingBag, Check, FileText, ChevronLeft, ChevronRight } from "lucide-react";
import { Product, CartItem } from "../types";
import LiquidCarveButton from "./LiquidCarveButton";
import { normalizeProductCategory, normalizeProductCollection, isProductDraftOrHidden, resolveProductImages, STUDIO_FALLBACK_IMAGE } from "../lib/productService";
import { soundManager } from "../lib/soundEffects";

interface FeaturedObjectProps {
  product: Product;
  onViewProduct: (product: Product) => void;
  onAddToCart: (item: CartItem) => void;
}

export default function FeaturedObject({ product, onViewProduct, onAddToCart }: FeaturedObjectProps) {
  // Guard: Never show drafted or hidden products as statement pieces
  if (!product || isProductDraftOrHidden(product)) {
    return null;
  }

  const images = resolveProductImages(product);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [added, setAdded] = useState(false);

  // Pre-fetch all focal specimen angles so toggling perspectives is instant
  React.useEffect(() => {
    if (images && images.length > 0) {
      images.forEach((src) => {
        if (src) {
          const img = new Image();
          img.src = src;
        }
      });
    }
  }, [images]);

  const handlePrevImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    soundManager.playClick(0.06);
    setActiveImageIndex(prev => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const handleNextImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    soundManager.playClick(0.06);
    setActiveImageIndex(prev => (prev === images.length - 1 ? 0 : prev + 1));
  };

  const medium = normalizeProductCategory(product).toUpperCase();
  const collectionName = normalizeProductCollection(product);
  const collectionTag = collectionName.toUpperCase();

  const handleQuickAdd = () => {
    onAddToCart({
      id: `${product.id}-default`,
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: 1,
      image: images[activeImageIndex] || images[0],
      categoryLabel: `${medium} // ${collectionTag}`
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  return (
    <section 
      className="w-full max-w-none py-20 px-4 sm:px-8 lg:px-12 xl:px-16 border-b-2 border-brand-text"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between border-b-2 border-brand-text pb-4 mb-10 gap-4">
        <div>
          <span className="font-mono text-xs font-black uppercase text-brand-accent tracking-widest bg-brand-accent/10 px-3 py-1 rounded-none border border-brand-accent/30 inline-block">
            [ 02 // FOCAL SPECIMEN ]
          </span>
          <h2 className="text-3xl sm:text-5xl font-mono font-black uppercase tracking-tight mt-2 text-brand-text">
            THE ANCHOR SPECIMEN
          </h2>
        </div>
        <div className="font-mono text-xs uppercase font-bold text-brand-text/70 bg-brand-surface/90 px-3 py-1.5 rounded-none border border-brand-text/25">
          EDITION RUN // {product.edition?.replace(/ARTIFACTS/gi, "SPECIMENS") || "050 SPECIMENS"}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Product Visual Framing */}
        <div className="lg:col-span-6 space-y-4">
          <div className="relative">
            <div 
              onClick={() => {
                soundManager.playClick(0.14);
                onViewProduct(product);
              }}
              onMouseEnter={() => soundManager.playHover(0.065)}
              data-product-card="true"
              data-specimen-card="true"
              data-specimen-preview="true"
              data-preview-canvas="true"
              data-preview-element="true"
              className="group product-card cursor-pointer aspect-[4/5] bg-brand-surface border-[2.5px] border-brand-text rounded-none relative overflow-hidden shadow-[8px_8px_0px_#050505] hover:shadow-[12px_12px_0px_#050505] active:translate-x-1 active:translate-y-1 active:shadow-[3px_3px_0px_#050505] transition-all duration-150"
            >
              <img 
                key={activeImageIndex}
                src={images[activeImageIndex] || images[0] || STUDIO_FALLBACK_IMAGE} 
                alt={product.name}
                referrerPolicy="no-referrer"
                loading="eager"
                fetchPriority="high"
                decoding="async"
                onError={(e) => {
                  const target = e.currentTarget;
                  if (target.src !== STUDIO_FALLBACK_IMAGE) {
                    target.src = STUDIO_FALLBACK_IMAGE;
                  }
                }}
                className="w-full h-full object-cover"
              />

              {/* Blueprint Reticle Marker */}
              <div className="absolute top-4 right-4 z-10 pointer-events-none select-none">
                <span className="font-mono text-[8px] font-black uppercase tracking-widest bg-brand-bg text-brand-text px-2.5 py-1 rounded-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505]">
                  ⌖ HERO // angles [0{activeImageIndex + 1}]
                </span>
              </div>

              <div className="absolute top-4 left-4 z-10 flex flex-col gap-1.5 items-start">
                <span className="font-mono text-[9px] font-black uppercase tracking-widest bg-brand-text text-brand-bg px-3 py-1 rounded-none border-2 border-brand-text shadow-[2px_2px_0px_#050505]">
                  [ {medium} ]
                </span>
                <span className="font-mono text-[8px] font-black uppercase tracking-widest bg-brand-accent text-white px-2.5 py-0.5 rounded-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505]">
                  {collectionTag}
                </span>
              </div>

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrevImage}
                    aria-label="Previous view"
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full flex items-center justify-center bg-brand-surface/95 hover:bg-brand-text hover:text-white text-brand-text border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-colors cursor-pointer"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextImage}
                    aria-label="Next view"
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full flex items-center justify-center bg-brand-surface/95 hover:bg-brand-text hover:text-white text-brand-text border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-colors cursor-pointer"
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}

              <div className="absolute bottom-4 right-4 bg-brand-bg text-brand-text font-mono text-[10px] font-black uppercase tracking-widest px-3.5 py-1.5 rounded-none border-2 border-brand-text shadow-[2px_2px_0px_#050505] opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 z-10">
                <FileText size={12} />
                <span>INSPECT ARTIFACT DETAILS →</span>
              </div>
            </div>
          </div>

          {/* Perspective Selector Mini Thumbnails */}
          {images.length > 1 && (
            <div className="flex gap-2.5">
              {images.map((img, idx) => (
                <button
                  key={idx}
                  onMouseEnter={() => soundManager.playHover(0.04)}
                  onClick={() => {
                    soundManager.playToggle(0.09);
                    setActiveImageIndex(idx);
                  }}
                  className={`w-14 h-16 border-2 rounded-none relative cursor-pointer overflow-hidden transition-all ${
                    activeImageIndex === idx 
                      ? 'border-brand-accent shadow-[3px_3px_0px_#050505] -translate-y-0.5' 
                      : 'border-brand-text opacity-70 hover:opacity-100 shadow-[1px_1px_0px_#050505]'
                  }`}
                >
                  <img 
                    src={img || STUDIO_FALLBACK_IMAGE} 
                    alt="" 
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.src !== STUDIO_FALLBACK_IMAGE) {
                        target.src = STUDIO_FALLBACK_IMAGE;
                      }
                    }}
                    className="w-full h-full object-cover" 
                  />
                  <span className={`absolute bottom-0.5 right-0.5 font-mono text-[7px] font-black px-1 rounded-none leading-none ${
                    activeImageIndex === idx ? 'bg-brand-accent text-white' : 'bg-brand-text text-brand-bg'
                  }`}>
                    0{idx + 1}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Metadata & Specifications */}
        <div className="lg:col-span-6 space-y-7">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-[10px] font-black uppercase tracking-widest text-brand-text bg-brand-surface px-3 py-1 rounded-none border border-brand-text">
                  [ {medium} ]
                </span>
                <span className="font-mono text-xs font-black uppercase tracking-widest text-brand-accent">
                  {collectionTag} // SERIES 01
                </span>
              </div>
              <span className="font-mono text-xs font-bold text-brand-text/50">|</span>
              <span className="font-mono text-xs font-bold text-brand-text/70 uppercase">
                AVAILABLE: {product.inventory} SPECIMENS
              </span>
            </div>
            <h3 className="text-4xl sm:text-5xl font-mono font-black uppercase tracking-tight text-brand-text">
              {product.name}
            </h3>
            <div className="font-mono text-xs font-black uppercase tracking-widest text-brand-accent bg-brand-accent/10 px-3.5 py-1.5 rounded-none border border-brand-accent/30 inline-block">
              EDITION: {product.edition?.replace(/ARTIFACTS/gi, "SPECIMENS") || "050 SPECIMENS // FIRST RUN"}
            </div>
          </div>

          <div className="bg-brand-surface/90 backdrop-blur-md border-2 border-brand-text p-4 rounded-none shadow-[4px_4px_0px_#050505] relative">
            <span className="absolute -top-1.5 -left-1.5 font-mono text-[9px] font-black text-brand-text select-none pointer-events-none">+</span>
            <span className="absolute -top-1.5 -right-1.5 font-mono text-[9px] font-black text-brand-text select-none pointer-events-none">+</span>
            <p className="font-mono text-xs sm:text-sm uppercase text-brand-text leading-relaxed font-bold">
              {product.description}
            </p>
          </div>

          {/* Statement & Specification Grid */}
          <div className="bg-brand-surface border-[2.5px] border-brand-text p-6 rounded-none shadow-[6px_6px_0px_#050505] font-mono text-xs space-y-2.5 relative">
            <span className="absolute -top-1.5 -left-1.5 font-mono text-[10px] font-black text-brand-text select-none pointer-events-none">+</span>
            <span className="absolute -top-1.5 -right-1.5 font-mono text-[10px] font-black text-brand-text select-none pointer-events-none">+</span>
            <span className="absolute -bottom-1.5 -left-1.5 font-mono text-[10px] font-black text-brand-text select-none pointer-events-none">+</span>
            <span className="absolute -bottom-1.5 -right-1.5 font-mono text-[10px] font-black text-brand-text select-none pointer-events-none">+</span>
            <div className="flex justify-between border-b border-brand-text/15 pb-2">
              <span className="opacity-60">PRIMARY SYMBOL:</span>
              <span className="font-black text-brand-accent">{product.inscription || "THE ALIF / CONVICTION"}</span>
            </div>
            <div className="flex justify-between border-b border-brand-text/15 pb-2">
              <span className="opacity-60">WHAT IT COMMUNICATES:</span>
              <span className="font-black text-right max-w-[240px] truncate">{product.wearingCommunicates || "UNWAVERING INTEGRITY"}</span>
            </div>
            <div className="flex justify-between border-b border-brand-text/15 pb-2">
              <span className="opacity-60">MATERIAL STRUCTURE:</span>
              <span className="font-black">{product.material || "100% COMBED ORGANIC COTTON"}</span>
            </div>
            <div className="flex justify-between border-b border-brand-text/15 pb-2">
              <span className="opacity-60">WEIGHT DENSITY:</span>
              <span className="font-black">{product.weight || "400 GSM"}</span>
            </div>
            <div className="flex justify-between border-b border-brand-text/15 pb-2">
              <span className="opacity-60">BRAND HIERARCHY:</span>
              <span className="font-black text-brand-text">INTERNAL LABEL (WEARER FIRST)</span>
            </div>
            <div className="flex justify-between">
              <span className="opacity-60">BATCH SPECIFICATION:</span>
              <span className="font-black text-brand-text">{product.edition?.replace(/ARTIFACTS/gi, "SPECIMENS") || "050 SPECIMENS"}</span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-4 pt-2">
            <LiquidCarveButton 
              onClick={() => {
                soundManager.playClick(0.12);
                onViewProduct(product);
              }}
              variant="primary"
              className="flex-1 py-4 text-xs font-mono font-black"
            >
              <span>EXAMINE SPECIMEN DOSSIER →</span>
            </LiquidCarveButton>
            <LiquidCarveButton 
              onClick={handleQuickAdd}
              variant="secondary"
              className="flex-1 py-4 text-xs font-mono font-black"
            >
              {added ? (
                <>
                  <Check size={16} className="text-brand-accent" />
                  <span>REGISTERED FOR CUSTODY</span>
                </>
              ) : (
                <span>TAKE POSSESSION →</span>
              )}
            </LiquidCarveButton>
          </div>
        </div>
      </div>
    </section>
  );
}
