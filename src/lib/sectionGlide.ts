import { useEffect, useRef } from "react";
import { smoothScrollToElement } from "./smoothScroll";

export const EASE_GLIDE = (t: number): number => 1 - Math.pow(1 - t, 4.2);

export function getHeaderOffsetPx(): number {
  if (typeof document === "undefined" || typeof window === "undefined") return 0;
  if (document.documentElement.dataset.headerHidden === "true") return 0;
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--sym-header-offset");
  const parsed = parseFloat(raw);
  if (Number.isFinite(parsed)) return parsed;
  return window.innerWidth >= 640 ? 64 : 56;
}

export function isScrollBlockedByOverlay(target: EventTarget | null): boolean {
  if (typeof document === "undefined") return true;
  if (document.body.style.overflow === "hidden") return true;
  if (target instanceof HTMLElement) {
    if (target.closest("[data-lenis-prevent]")) return true;
    const tag = target.tagName;
    if (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      target.isContentEditable
    ) {
      return true;
    }
  }
  return false;
}

interface UseSectionGlideDockOptions {
  targetId: string;
  enabled: boolean;
  /** Mode "from-top" fires at scrollY <= 56 (Hero -> Section 2). Mode "on-approach" fires when section top enters viewport. */
  mode: "from-top" | "on-approach";
  duration?: number;
  onGlideStart?: () => void;
}

/**
 * Unified silky glide-docking controller for wheel, touch swipe, and keyboard
 * navigation (ArrowDown, PageDown, Space). Releases completely once docked so
 * users can always scroll freely up or down.
 */
export function useSectionGlideDock({
  targetId,
  enabled,
  mode,
  duration = 0.98,
  onGlideStart,
}: UseSectionGlideDockOptions) {
  const hasDockedRef = useRef(false);
  const isGlidingRef = useRef(false);
  const onGlideStartRef = useRef(onGlideStart);
  onGlideStartRef.current = onGlideStart;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let touchStartY: number | null = null;
    let releaseTimer: number | null = null;

    const canTriggerNow = (): boolean => {
      if (hasDockedRef.current || isGlidingRef.current) return false;

      if (mode === "from-top") {
        if (window.scrollY > 56) {
          hasDockedRef.current = true;
          return false;
        }
        return true;
      }

      const target = document.getElementById(targetId);
      if (!target) return false;
      const rect = target.getBoundingClientRect();

      if (rect.top <= 12) {
        hasDockedRef.current = true;
        return false;
      }

      // Fire when the section's top edge enters the lower viewport
      return rect.top > 40 && rect.top < window.innerHeight * 0.94;
    };

    const triggerGlide = () => {
      if (hasDockedRef.current || isGlidingRef.current) return;
      hasDockedRef.current = true;
      isGlidingRef.current = true;
      onGlideStartRef.current?.();

      // Hide header cleanly in sync so docked section sits flush at top: 0
      window.dispatchEvent(new CustomEvent("sym_section_glide"));

      smoothScrollToElement(targetId, 0, {
        duration,
        easing: EASE_GLIDE,
        lock: true,
        onComplete: () => {
          isGlidingRef.current = false;
        },
      });

      releaseTimer = window.setTimeout(() => {
        isGlidingRef.current = false;
      }, Math.round(duration * 1000) + 220);
    };

    const handleScrollReset = () => {
      if (isGlidingRef.current) return;
      if (mode === "from-top") {
        if (window.scrollY <= 4 && hasDockedRef.current) {
          hasDockedRef.current = false;
        }
      } else {
        const target = document.getElementById(targetId);
        if (!target) return;
        const rect = target.getBoundingClientRect();
        // Re-arm once user scrolls well back above the section
        if (rect.top > window.innerHeight * 1.15 && hasDockedRef.current) {
          hasDockedRef.current = false;
        }
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (isGlidingRef.current) {
        e.preventDefault();
        return;
      }
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (e.deltaY <= 4) return;
      if (isScrollBlockedByOverlay(e.target)) return;

      if (canTriggerNow()) {
        e.preventDefault();
        triggerGlide();
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (isGlidingRef.current || isScrollBlockedByOverlay(e.target)) {
        touchStartY = null;
        return;
      }
      touchStartY = e.touches[0]?.clientY ?? null;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isGlidingRef.current) {
        e.preventDefault();
        return;
      }
      if (touchStartY === null) return;
      const currentY = e.touches[0]?.clientY ?? touchStartY;
      const deltaY = touchStartY - currentY;
      if (deltaY > 18) {
        if (canTriggerNow()) {
          e.preventDefault();
          touchStartY = null;
          triggerGlide();
        }
      }
    };

    const handleTouchEnd = () => {
      touchStartY = null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isGlidingRef.current) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isScrollBlockedByOverlay(e.target)) return;

      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") {
        if (canTriggerNow()) {
          e.preventDefault();
          triggerGlide();
        }
      }
    };

    window.addEventListener("scroll", handleScrollReset, { passive: true });
    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      if (releaseTimer !== null) window.clearTimeout(releaseTimer);
      window.removeEventListener("scroll", handleScrollReset);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [targetId, enabled, mode, duration]);
}
