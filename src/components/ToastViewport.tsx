import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Bookmark, ShoppingBag, Link2, X } from "lucide-react";
import { useToast } from "../lib/toastService";
import { soundManager } from "../lib/soundEffects";

export default function ToastViewport() {
  const { toasts, dismissToast } = useToast();

  return (
    <div
      className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-[180] w-[calc(100%-1.5rem)] max-w-sm pointer-events-none flex flex-col gap-2"
      role="region"
      aria-label="Storefront notifications"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isAccent = toast.tone === "accent";
          const lower = toast.title.toLowerCase();
          const IconComp = lower.includes("link") || lower.includes("copied")
            ? Link2
            : lower.includes("saved") || lower.includes("wishlist")
            ? Bookmark
            : lower.includes("cart")
            ? ShoppingBag
            : Check;

          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="status"
              className={`pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2.5 border-2 border-brand-text bg-brand-bg text-brand-text neo-shadow-sm`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-6 h-6 shrink-0 flex items-center justify-center border border-brand-text ${
                    isAccent
                      ? "bg-brand-accent-ink text-white"
                      : "bg-brand-text text-brand-bg"
                  }`}
                  aria-hidden="true"
                >
                  <IconComp size={13} strokeWidth={2.3} />
                </div>
                <div className="min-w-0">
                  <p className="font-sans text-[11px] font-bold uppercase tracking-[0.06em] leading-tight truncate">
                    {toast.title}
                  </p>
                  {toast.description && (
                    <p className="font-sans text-[10px] text-brand-text/70 leading-tight truncate mt-0.5">
                      {toast.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.08);
                      toast.onAction?.();
                      dismissToast(toast.id);
                    }}
                    className="px-2.5 py-1 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg font-sans text-[10px] font-bold uppercase tracking-[0.08em] border border-brand-text transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {toast.actionLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.05);
                    dismissToast(toast.id);
                  }}
                  aria-label="Dismiss notification"
                  className="w-6 h-6 flex items-center justify-center text-brand-text/65 hover:text-brand-text hover:bg-brand-text/10 transition-colors cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
