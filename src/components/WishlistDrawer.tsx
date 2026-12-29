import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X, Bookmark, ArrowRight, Trash2, ShoppingBag } from "lucide-react";
import { useWishlist, WishlistItem } from "../lib/wishlistService";
import { soundManager } from "../lib/soundEffects";

interface WishlistDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onInspectItem: (item: WishlistItem) => void;
  onQuickAcquire?: (item: WishlistItem) => void;
}

export default function WishlistDrawer({
  isOpen,
  onClose,
  onInspectItem,
  onQuickAcquire,
}: WishlistDrawerProps) {
  const { items, removeWishlistItem, clearWishlist } = useWishlist();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const prevOpenRef = useRef(isOpen);

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      soundManager.playDrawerOpen(0.08);
    } else if (!isOpen && prevOpenRef.current) {
      soundManager.playDrawerClose(0.065);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 60);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        soundManager.playClick(0.08);
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[150] flex justify-end overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wishlist-drawer-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              soundManager.playClick(0.08);
              onClose();
            }}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            aria-hidden="true"
          />

          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md h-full bg-brand-bg text-brand-text border-l-2 border-brand-text neo-shadow-lg flex flex-col"
          >
            {/* Header */}
            <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b-2 border-brand-text bg-brand-surface">
              <div className="flex items-center gap-2.5">
                <Bookmark size={16} className="text-brand-accent-ink" strokeWidth={2.2} aria-hidden="true" />
                <h2
                  id="wishlist-drawer-title"
                  className="font-display text-sm font-extrabold uppercase tracking-[0.12em]"
                >
                  Saved Artifacts
                </h2>
                <span className="font-mono text-xs font-bold text-brand-text/65 tabular-nums">
                  ({items.length})
                </span>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => {
                  soundManager.playClick(0.08);
                  onClose();
                }}
                aria-label="Close saved artifacts"
                className="w-9 h-9 flex items-center justify-center border-2 border-brand-text bg-brand-bg hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3"
              data-lenis-prevent
            >
              {items.length === 0 ? (
                <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center px-6 py-12 border-2 border-dashed border-brand-text/25 bg-brand-surface">
                  <Bookmark size={28} strokeWidth={1.5} className="text-brand-text/40 mb-4" aria-hidden="true" />
                  <p className="font-display text-base font-bold uppercase tracking-[0.06em] mb-1.5">
                    No Saved Artifacts Yet
                  </p>
                  <p className="font-sans text-xs text-brand-text/65 leading-relaxed max-w-xs">
                    Bookmark pieces while exploring the exhibition or detail room to keep a private shortlist ready.
                  </p>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {items.map((item) => (
                    <motion.div
                      key={item.key}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 24 }}
                      transition={{ duration: 0.18 }}
                      className="border-2 border-brand-text bg-brand-surface p-3 flex gap-3.5 neo-shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.08);
                          onInspectItem(item);
                          onClose();
                        }}
                        aria-label={`Inspect ${item.name}`}
                        className="w-20 h-24 shrink-0 border border-brand-text/30 bg-brand-bg overflow-hidden cursor-pointer flex items-center justify-center p-1"
                      >
                        <img
                          src={item.image || "/Logo_NoName.webp"}
                          alt={item.name}
                          className="w-full h-full object-contain"
                          loading="lazy"
                        />
                      </button>

                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClick(0.08);
                                onInspectItem(item);
                                onClose();
                              }}
                              className="text-left font-display text-sm font-bold uppercase tracking-tight leading-snug hover:text-brand-accent-ink transition-colors cursor-pointer truncate"
                            >
                              {item.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playRemove(0.08);
                                removeWishlistItem(item.key);
                              }}
                              aria-label={`Remove ${item.name} from saved`}
                              className="p-1 text-brand-text/60 hover:text-brand-accent-ink transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] font-sans text-brand-text/70">
                            {item.specimenMedium && <span>{item.specimenMedium}</span>}
                            {item.variantName && (
                              <>
                                <span aria-hidden="true">&middot;</span>
                                <span>{item.variantName}</span>
                              </>
                            )}
                            {item.selectedSize && (
                              <>
                                <span aria-hidden="true">&middot;</span>
                                <span>Size {item.selectedSize}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="pt-2.5 mt-2 border-t border-brand-text/15 flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold tabular-nums">
                            {typeof item.price === "number" && item.price > 0
                              ? `PKR ${item.price.toLocaleString()}`
                              : "View Edition"}
                          </span>

                          <div className="flex items-center gap-1.5">
                            {onQuickAcquire && typeof item.price === "number" && item.price > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundManager.playClick(0.1);
                                  onQuickAcquire(item);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg font-sans text-[10px] font-bold uppercase tracking-[0.06em] border border-brand-text transition-colors cursor-pointer"
                              >
                                <ShoppingBag size={11} aria-hidden="true" />
                                <span>Add</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClick(0.08);
                                onInspectItem(item);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg font-sans text-[10px] font-bold uppercase tracking-[0.06em] border border-brand-text transition-colors cursor-pointer"
                            >
                              <span>Inspect</span>
                              <ArrowRight size={11} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
            </div>

            {/* Footer */}
            {items.length > 0 && (
              <div className="shrink-0 p-4 sm:p-5 border-t-2 border-brand-text bg-brand-surface flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playRemove(0.09);
                    clearWishlist();
                  }}
                  className="font-sans text-[11px] font-semibold uppercase tracking-[0.08em] text-brand-text/70 hover:text-brand-accent-ink transition-colors cursor-pointer sym-editorial-link"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.08);
                    onClose();
                  }}
                  className="px-4 py-2 bg-brand-text text-brand-bg hover:bg-brand-accent-ink hover:text-white font-sans text-[11px] font-bold uppercase tracking-[0.08em] border border-brand-text transition-colors cursor-pointer"
                >
                  Continue Browsing
                </button>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
