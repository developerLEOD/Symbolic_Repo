import React, { useState } from "react";
import { Check, FileText, ChevronLeft, ChevronRight } from "lucide-react";
import { Product, CartItem } from "../types";
import LiquidCarveButton from "./LiquidCarveButton";
import {
  normalizeProductCategory,
  normalizeProductCollection,
  isProductDraftOrHidden,
  resolveProductImages,
  STUDIO_FALLBACK_IMAGE,
} from "../lib/productService";
import { soundManager } from "../lib/soundEffects";

interface FeaturedObjectProps {
  product: Product;
  onViewProduct: (product: Product) => void;
  onAddToCart: (item: CartItem) => void;
}

export default function FeaturedObject({ product, onViewProduct, onAddToCart }: FeaturedObjectProps) {
  if (!product || isProductDraftOrHidden(product)) {
    return null;
  }

  const images = resolveProductImages(product);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [added, setAdded] = useState(false);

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
    setActiveImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const handleNextImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    soundManager.playClick(0.06);
    setActiveImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  };

  const medium = normalizeProductCategory(product).toUpperCase();
  const collectionName = normalizeProductCollection(product);
  const collectionTag = collectionName.toUpperCase();
  const editionLabel =
    product.edition?.replace(/\b\d+\s+SPECIMENS\s*(\/\/\s*)?/gi, "").trim() || "First Run";

  const handleQuickAdd = () => {
    onAddToCart({
      id: `${product.id}-default`,
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: 1,
      image: images[activeImageIndex] || images[0],
      categoryLabel: `${medium} · ${collectionTag}`,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  return (
    <section
      aria-labelledby="featured-object-heading"
      className="w-full max-w-none editorial-section border-b-2 border-brand-text bg-brand-bg"
    >
      <div className="editorial-container">
        <div className="flex flex-col md:flex-row md:items-end justify-between border-b-2 border-brand-text pb-5 mb-10 lg:mb-14 gap-4">
          <div>
            <h2
              id="featured-object-heading"
              className="font-display text-3xl sm:text-5xl font-extrabold uppercase tracking-[-0.03em] text-brand-text leading-[1.02]"
            >
              The Anchor Specimen
            </h2>
          </div>
          <p className="meta-label">
            Edition Run &middot; {editionLabel}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Visual Framing */}
          <div className="lg:col-span-6 space-y-4">
            <div
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${product.name}`}
              onClick={() => {
                soundManager.playClick(0.14);
                onViewProduct(product);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  soundManager.playClick(0.14);
                  onViewProduct(product);
                }
              }}
              onMouseEnter={() => soundManager.playHover(0.065)}
              data-product-card="true"
              data-specimen-card="true"
              data-specimen-preview="true"
              data-preview-canvas="true"
              data-preview-element="true"
              className="group product-card cursor-pointer aspect-[4/5] bg-brand-surface border-2 border-brand-text relative overflow-hidden shadow-[5px_5px_0px_var(--color-ink)] transition-shadow duration-200 hover:shadow-[7px_7px_0px_var(--color-ink)]"
            >
              <img
                key={activeImageIndex}
                src={images[activeImageIndex] || images[0] || STUDIO_FALLBACK_IMAGE}
                alt={`${product.name} — view ${activeImageIndex + 1}`}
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

              <div className="absolute top-4 right-4 z-10 pointer-events-none select-none">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] bg-brand-surface-elevated text-brand-text px-2.5 py-1 border border-brand-text">
                  View 0{activeImageIndex + 1} / 0{images.length}
                </span>
              </div>

              <div className="absolute top-4 left-4 z-10 flex flex-col gap-1.5 items-start">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] bg-brand-text text-brand-bg px-2.5 py-1">
                  {medium}
                </span>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] bg-brand-accent-ink text-white px-2.5 py-0.5">
                  {collectionTag}
                </span>
              </div>

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrevImage}
                    aria-label="Previous view"
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 flex items-center justify-center bg-brand-surface-elevated hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text transition-colors cursor-pointer"
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextImage}
                    aria-label="Next view"
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 flex items-center justify-center bg-brand-surface-elevated hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text transition-colors cursor-pointer"
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </>
              )}

              <div className="absolute bottom-4 right-4 bg-brand-surface-elevated text-brand-text font-sans text-[11px] font-semibold uppercase tracking-[0.08em] px-3 py-1.5 border border-brand-text opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 z-10">
                <FileText size={13} aria-hidden="true" />
                <span>Inspect Details</span>
              </div>
            </div>

            {images.length > 1 && (
              <div className="flex gap-2.5 flex-wrap">
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`View perspective ${idx + 1} of ${product.name}`}
                    aria-pressed={activeImageIndex === idx}
                    onMouseEnter={() => soundManager.playHover(0.04)}
                    onClick={() => {
                      soundManager.playToggle(0.09);
                      setActiveImageIndex(idx);
                    }}
                    className={`w-14 h-16 border-2 relative cursor-pointer overflow-hidden transition-all ${
                      activeImageIndex === idx
                        ? "border-brand-accent-ink -translate-y-0.5"
                        : "border-brand-border hover:border-brand-text opacity-80 hover:opacity-100"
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
                    <span
                      className={`absolute bottom-0 right-0 font-mono text-[10px] font-semibold px-1 leading-tight ${
                        activeImageIndex === idx
                          ? "bg-brand-accent-ink text-white"
                          : "bg-brand-text text-brand-bg"
                      }`}
                    >
                      0{idx + 1}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Editorial Copy & Unboxed Specification Table */}
          <div className="lg:col-span-6 space-y-8 lg:pt-4">
            <div className="space-y-3">
              <h3 className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-[-0.03em] text-brand-text leading-[1.02]">
                {product.name}
              </h3>
              <p className="font-sans text-sm sm:text-base text-brand-text/80 leading-relaxed max-w-xl pt-2">
                {product.description}
              </p>
            </div>

            <dl className="divide-y divide-brand-border border-y border-brand-text/25 font-sans text-xs sm:text-sm">
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <dt className="meta-label shrink-0">Primary Symbol</dt>
                <dd className="font-semibold text-brand-accent-ink text-right">
                  {product.inscription || "The Alif / Conviction"}
                </dd>
              </div>
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <dt className="meta-label shrink-0">Communicates</dt>
                <dd className="font-semibold text-brand-text text-right max-w-[280px]">
                  {product.wearingCommunicates || "Unwavering Integrity"}
                </dd>
              </div>
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <dt className="meta-label shrink-0">Material</dt>
                <dd className="font-semibold text-brand-text text-right">
                  {product.material || "Heavyweight Combed Cotton"}
                </dd>
              </div>
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <dt className="meta-label shrink-0">Weight</dt>
                <dd className="font-mono text-xs font-semibold text-brand-text text-right">
                  {product.weight || "400 GSM"}
                </dd>
              </div>
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <dt className="meta-label shrink-0">Branding</dt>
                <dd className="font-semibold text-brand-text text-right">
                  Internal Label (Wearer First)
                </dd>
              </div>
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <dt className="meta-label shrink-0">Edition</dt>
                <dd className="font-semibold text-brand-text text-right">
                  {editionLabel}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <LiquidCarveButton
                onClick={() => {
                  soundManager.playClick(0.12);
                  onViewProduct(product);
                }}
                variant="primary"
                className="flex-1 py-3.5"
              >
                <span>Examine Specimen Dossier</span>
              </LiquidCarveButton>
              <LiquidCarveButton
                onClick={handleQuickAdd}
                variant="outline"
                className="flex-1 py-3.5"
              >
                {added ? (
                  <>
                    <Check size={15} aria-hidden="true" className="text-brand-accent-ink" />
                    <span>Added to Cart</span>
                  </>
                ) : (
                  <span>Add to Cart</span>
                )}
              </LiquidCarveButton>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
