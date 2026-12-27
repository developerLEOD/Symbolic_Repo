import Lenis from "lenis";

let lenisInstance: Lenis | null = null;
let isPaused = false;

const shouldBypassSmoothScroll = (): boolean => {
  if (typeof window === "undefined") return true;
  if (document.documentElement.classList.contains("sym-optimized-mode")) return true;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  return false;
};

const isInsideScrollableOverlay = (node: HTMLElement | null): boolean => {
  if (!node) return false;
  if (node.closest("[data-lenis-prevent]")) return true;
  if (node.tagName === "TEXTAREA" || node.tagName === "SELECT") return true;

  let curr: HTMLElement | null = node;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    const style = window.getComputedStyle(curr);
    if (style.position === "fixed" && curr.offsetHeight >= window.innerHeight * 0.65) {
      // Allow fixed overlays/modals with internal vertical scrollbars to scroll natively
      if (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        curr.scrollHeight > curr.clientHeight + 2
      ) {
        return true;
      }
    }
    curr = curr.parentElement;
  }
  return false;
};

export function initSmoothScroll(): Lenis | null {
  if (typeof window === "undefined") return null;
  if (shouldBypassSmoothScroll()) return null;

  if (lenisInstance) {
    return lenisInstance;
  }

  lenisInstance = new Lenis({
    lerp: 0.1,
    wheelMultiplier: 0.95,
    smoothWheel: true,
    syncTouch: false,
    autoRaf: true,
    allowNestedScroll: true,
    anchors: true,
    prevent: isInsideScrollableOverlay,
  });

  if (isPaused) {
    lenisInstance.stop();
  }

  return lenisInstance;
}

export function destroySmoothScroll(): void {
  if (lenisInstance) {
    lenisInstance.destroy();
    lenisInstance = null;
  }
}

export function setSmoothScrollPaused(paused: boolean): void {
  isPaused = paused;
  if (!lenisInstance) return;
  if (paused) {
    lenisInstance.stop();
  } else {
    lenisInstance.start();
    lenisInstance.resize();
  }
}

export function smoothScrollToTop(immediate = false): void {
  if (typeof window === "undefined") return;
  if (lenisInstance) {
    lenisInstance.scrollTo(0, { immediate, force: true });
    if (immediate) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  } else {
    window.scrollTo({ top: 0, left: 0, behavior: immediate ? "instant" : "smooth" });
  }
}

export function smoothScrollToElement(id: string, offset = -16): void {
  if (typeof document === "undefined") return;
  const target = document.getElementById(id);
  if (!target) return;

  if (lenisInstance && !isPaused) {
    lenisInstance.scrollTo(target, { offset });
  } else {
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

export function getLenisInstance(): Lenis | null {
  return lenisInstance;
}
