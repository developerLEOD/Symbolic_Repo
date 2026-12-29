import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useMotionValue } from "motion/react";
import { usePerformanceMode } from "../lib/performanceMode";

interface ClickBurst {
  id: number;
  x: number;
  y: number;
  color: string;
  isCircle: boolean;
}

interface BoundaryTarget {
  x: number;
  y: number;
  width: number;
  height: number;
}

export default function CustomCursor() {
  const { isOptimizedMode } = usePerformanceMode();
  const dotX = useMotionValue(-100);
  const dotY = useMotionValue(-100);
  const [boundaryTarget, setBoundaryTarget] = useState<BoundaryTarget | null>(null);
  const [isClicked, setIsClicked] = useState(false);
  const [isOverOrange, setIsOverOrange] = useState(false);
  const [isZoomTarget, setIsZoomTarget] = useState(false);
  const [isIdle, setIsIdle] = useState(false);
  const [bursts, setBursts] = useState<ClickBurst[]>([]);
  const [isVisible, setIsVisible] = useState(false);
  const [isOverFooter, setIsOverFooter] = useState(false);

  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const lastPointRef = useRef({ x: -100, y: -100 });
  const activeElementRef = useRef<HTMLElement | null>(null);
  const lastBoundaryRef = useRef<BoundaryTarget | null>(null);

  const [hasMovedPointer, setHasMovedPointer] = useState(false);

  useEffect(() => {
    const isStrictMobilePhone =
      typeof window !== "undefined" &&
      /Android|iPhone|iPod/i.test(navigator.userAgent) &&
      window.matchMedia("(pointer: coarse) and (hover: none)").matches;

    if (isStrictMobilePhone || hasMovedPointer) return;

    const wakeCursor = (e: MouseEvent) => {
      dotX.set(e.clientX);
      dotY.set(e.clientY);
      lastPointRef.current = { x: e.clientX, y: e.clientY };
      setHasMovedPointer(true);
    };

    window.addEventListener("mousemove", wakeCursor, { passive: true, once: true });
    return () => window.removeEventListener("mousemove", wakeCursor);
  }, [hasMovedPointer, dotX, dotY]);

  useEffect(() => {
    if (!hasMovedPointer) return;
    // Only bypass if strictly a mobile phone with touch-only interface (no mouse/pointer)
    const isStrictMobilePhone =
      typeof window !== "undefined" &&
      /Android|iPhone|iPod/i.test(navigator.userAgent) &&
      window.matchMedia("(pointer: coarse) and (hover: none)").matches;

    if (isStrictMobilePhone) return;

    setIsVisible(true);
    document.documentElement.classList.add("custom-cursor-active");
    document.body.classList.add("custom-cursor-active");

    const commitBoundary = (next: BoundaryTarget | null) => {
      const prev = lastBoundaryRef.current;
      if (prev === null && next === null) return;
      if (
        prev &&
        next &&
        Math.abs(prev.x - next.x) < 0.5 &&
        Math.abs(prev.y - next.y) < 0.5 &&
        prev.width === next.width &&
        prev.height === next.height
      ) {
        return;
      }
      lastBoundaryRef.current = next;
      setBoundaryTarget(next);
    };

    const checkOrangeBackground = (el: HTMLElement | null): boolean => {
      if (!el) return false;

      // SPECIMEN PREVIEWS & AVATAR BOUNDING: Treat as interactive preview field (circle lens + corner brackets)
      if (
        el.closest(
          "[data-specimen-preview], [data-preview-canvas], [data-preview-element], [data-specimen-card], [data-artifact-card], [data-product-card], [data-avatar-bounding='true'], .specimen-card, .specimen-preview, .artifact-card, .product-card, .group\\/canvas, [data-preview-image], canvas"
        )
      ) {
        return true;
      }

      let curr: HTMLElement | null = el;
      while (curr && curr !== document.body && curr !== document.documentElement) {
        if (
          curr.hasAttribute?.("data-specimen-preview") ||
          curr.hasAttribute?.("data-preview-canvas") ||
          curr.hasAttribute?.("data-specimen-card") ||
          curr.hasAttribute?.("data-preview-element") ||
          curr.hasAttribute?.("data-artifact-card") ||
          curr.hasAttribute?.("data-product-card") ||
          curr.classList?.contains("specimen-card") ||
          curr.classList?.contains("specimen-preview") ||
          curr.classList?.contains("artifact-card") ||
          curr.classList?.contains("product-card")
        ) {
          return true;
        }

        const classStr = curr.className || "";
        if (typeof classStr === "string") {
          if (
            classStr.includes("specimen-card") ||
            classStr.includes("specimen-preview") ||
            classStr.includes("bg-brand-accent") ||
            classStr.includes("bg-[#ff4500]") ||
            classStr.includes("bg-[#e04006]") ||
            classStr.includes("bg-[#ea580c]") ||
            classStr.includes("bg-[#f97316]") ||
            classStr.includes("bg-orange-")
          ) {
            return true;
          }
        }

        if (
          curr.dataset?.bg === "orange" || 
          curr.dataset?.accent === "orange" || 
          curr.dataset?.specimenPreview === "true" || 
          curr.dataset?.previewCanvas === "true"
        ) {
          return true;
        }

        const style = window.getComputedStyle(curr);
        const bg = style.backgroundColor;
        if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") {
          const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
          if (match) {
            const r = parseInt(match[1], 10);
            const g = parseInt(match[2], 10);
            const b = parseInt(match[3], 10);
            const a = match[4] !== undefined ? parseFloat(match[4]) : 1;

            if (a > 0.2) {
              if (
                (r > 190 && g >= 25 && g <= 150 && b <= 75) ||
                (r > 215 && g >= 40 && g <= 170 && b <= 90)
              ) {
                return true;
              }
            }
          }
        }

        curr = curr.parentElement;
      }
      return false;
    };

    const resetIdleTimer = () => {
      setIsIdle((prev) => (prev ? false : prev));
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
      idleTimerRef.current = setTimeout(() => {
        setIsIdle(true);
      }, 2000);
    };

    const getPaddingOffset = (el: HTMLElement | null) => {
      if (!el) return 8;
      const isArtifactOrCard = Boolean(
        el.closest(".artifact-card, [data-artifact-card='true'], [data-product-card='true'], .specimen-card, .featured-product, [data-featured-object], [data-preview-canvas]") ||
        el.classList.contains("artifact-card") ||
        el.hasAttribute("data-artifact-card")
      );
      return isArtifactOrCard ? 12 : 8;
    };

    const updateHoverAtPoint = (clientX: number, clientY: number) => {
      if (clientX < 0 || clientY < 0) return;
      const target = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      if (!target) {
        activeElementRef.current = null;
        commitBoundary(null);
        return;
      }

      const overFooter = Boolean(target.closest("[data-site-footer='true']"));
      setIsOverFooter((prev) => (prev === overFooter ? prev : overFooter));
      if (overFooter) {
        activeElementRef.current = null;
        commitBoundary(null);
        return;
      }

      const overOrange = checkOrangeBackground(target);
      setIsOverOrange((prev) => (prev === overOrange ? prev : overOrange));

      const zoomTarget = Boolean(target.closest("[data-zoom-canvas='true']"));
      setIsZoomTarget((prev) => (prev === zoomTarget ? prev : zoomTarget));

      const buttonEl = target.closest("button, a, [role='button'], [data-cursor-expand='true']") as HTMLElement | null;
      const cardEl = target.closest(
        ".artifact-card, [data-artifact-card='true'], [data-product-card='true'], [data-avatar-bounding='true'], .specimen-card, .featured-product, [data-featured-object], [data-preview-canvas]"
      ) as HTMLElement | null;

      const elementToExpand = buttonEl || cardEl;

      if (elementToExpand && elementToExpand.isConnected) {
        activeElementRef.current = elementToExpand;
        const rect = elementToExpand.getBoundingClientRect();
        if (rect.width > 8 && rect.height > 8) {
          const paddingOffset = getPaddingOffset(elementToExpand);
          const halfPad = paddingOffset / 2;
          if (elementToExpand.hasAttribute("data-avatar-bounding")) {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const margin = 8;
            const headerHidden = document.documentElement.dataset.headerHidden === "true";
            const rawHeaderOffset = parseFloat(
              getComputedStyle(document.documentElement).getPropertyValue("--sym-header-offset")
            );
            const topInset = headerHidden || !Number.isFinite(rawHeaderOffset) ? margin : Math.max(margin, rawHeaderOffset + 4);
            const left = Math.max(margin, rect.left - halfPad);
            const right = Math.min(vw - margin, rect.right + halfPad);
            const top = Math.max(topInset, rect.top - halfPad);
            const bottom = Math.min(vh - margin, rect.bottom + halfPad);
            if (right - left > 12 && bottom - top > 12) {
              commitBoundary({
                x: (left + right) / 2,
                y: (top + bottom) / 2,
                width: Math.round(right - left),
                height: Math.round(bottom - top),
              });
              return;
            }
          }
          commitBoundary({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            width: Math.round(rect.width + paddingOffset),
            height: Math.round(rect.height + paddingOffset),
          });
          return;
        }
      }

      activeElementRef.current = null;
      commitBoundary(null);
    };

    const onMouseMove = (e: MouseEvent) => {
      document.documentElement.classList.add("custom-cursor-active");
      document.body.classList.add("custom-cursor-active");
      dotX.set(e.clientX);
      dotY.set(e.clientY);
      lastPointRef.current = { x: e.clientX, y: e.clientY };
      setIsVisible((prev) => (prev ? prev : true));
      resetIdleTimer();

      if (hoverRafRef.current === null) {
        hoverRafRef.current = requestAnimationFrame(() => {
          hoverRafRef.current = null;
          updateHoverAtPoint(lastPointRef.current.x, lastPointRef.current.y);
        });
      }
    };

    const onScrollOrShift = () => {
      if (scrollRafRef.current === null && activeElementRef.current && activeElementRef.current.isConnected) {
        scrollRafRef.current = requestAnimationFrame(() => {
          scrollRafRef.current = null;
          const el = activeElementRef.current;
          if (!el || !el.isConnected) return;
          const rect = el.getBoundingClientRect();
          const paddingOffset = getPaddingOffset(el);
          if (el.hasAttribute("data-avatar-bounding")) {
            const halfPad = paddingOffset / 2;
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const margin = 8;
            const headerHidden = document.documentElement.dataset.headerHidden === "true";
            const rawHeaderOffset = parseFloat(
              getComputedStyle(document.documentElement).getPropertyValue("--sym-header-offset")
            );
            const topInset = headerHidden || !Number.isFinite(rawHeaderOffset) ? margin : Math.max(margin, rawHeaderOffset + 4);
            const left = Math.max(margin, rect.left - halfPad);
            const right = Math.min(vw - margin, rect.right + halfPad);
            const top = Math.max(topInset, rect.top - halfPad);
            const bottom = Math.min(vh - margin, rect.bottom + halfPad);
            if (right - left > 12 && bottom - top > 12) {
              commitBoundary({
                x: (left + right) / 2,
                y: (top + bottom) / 2,
                width: Math.round(right - left),
                height: Math.round(bottom - top),
              });
              return;
            }
          }
          commitBoundary({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            width: Math.round(rect.width + paddingOffset),
            height: Math.round(rect.height + paddingOffset),
          });
        });
      }

      // Refresh hovered target gently when scroll settles
      if (scrollDebounceTimerRef.current) {
        clearTimeout(scrollDebounceTimerRef.current);
      }
      scrollDebounceTimerRef.current = setTimeout(() => {
        updateHoverAtPoint(lastPointRef.current.x, lastPointRef.current.y);
      }, 90);
    };

    const onMouseDown = (e: MouseEvent) => {
      setIsClicked(true);
      resetIdleTimer();
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-site-footer='true']")) return;
      const overOrange = checkOrangeBackground(target);
      const currentColor = overOrange ? "#ffffff" : "#ff4500";
      const newBurst: ClickBurst = {
        id: Date.now(),
        x: e.clientX,
        y: e.clientY,
        color: currentColor,
        isCircle: overOrange,
      };
      setBursts((prev) => [...prev.slice(-2), newBurst]);
    };

    const onMouseUp = () => {
      setIsClicked(false);
      resetIdleTimer();
    };

    const onMouseLeave = () => {
      setIsVisible(false);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };

    const onMouseEnter = () => {
      setIsVisible(true);
      resetIdleTimer();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        setIsVisible(false);
        document.documentElement.classList.remove("custom-cursor-active");
        document.body.classList.remove("custom-cursor-active");
      }
    };

    const onFooterHover = (e: Event) => {
      const hovered = Boolean((e as CustomEvent<boolean>).detail);
      setIsOverFooter((prev) => (prev === hovered ? prev : hovered));
      if (hovered) {
        activeElementRef.current = null;
        commitBoundary(null);
      }
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("scroll", onScrollOrShift, { passive: true, capture: true });
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("keydown", onKeyDown, { passive: true });
    window.addEventListener("sym_footer_hover", onFooterHover);
    document.addEventListener("mouseleave", onMouseLeave);
    document.addEventListener("mouseenter", onMouseEnter);

    resetIdleTimer();

    return () => {
      document.documentElement.classList.remove("custom-cursor-active");
      document.body.classList.remove("custom-cursor-active");
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("scroll", onScrollOrShift, { capture: true } as EventListenerOptions);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("sym_footer_hover", onFooterHover);
      document.removeEventListener("mouseleave", onMouseLeave);
      document.removeEventListener("mouseenter", onMouseEnter);
      if (hoverRafRef.current !== null) cancelAnimationFrame(hoverRafRef.current);
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (scrollDebounceTimerRef.current) clearTimeout(scrollDebounceTimerRef.current);
    };
  }, [hasMovedPointer, dotX, dotY]);

  useEffect(() => {
    if (bursts.length === 0) return;
    const timeout = setTimeout(() => {
      setBursts((prev) => prev.slice(1));
    }, 350);
    return () => clearTimeout(timeout);
  }, [bursts]);

  if (!isVisible || isOverFooter) return null;

  // Bounding corners are permanently brand orange (no white color shift)
  const cornerColorClass = "border-[#ff4500]";

  return (
    <div className="fixed inset-0 pointer-events-none z-[9999] overflow-hidden select-none">
      {/* Click Ripple / Burst */}
      <AnimatePresence>
        {bursts.map((b) => (
          <motion.div
            key={b.id}
            style={{
              left: b.x,
              top: b.y,
              borderColor: b.color,
              borderRadius: b.isCircle ? "50%" : "0px",
              boxShadow: b.isCircle ? "0 0 0 1px rgba(5,5,5,0.4)" : "none",
            }}
            initial={{ opacity: 0.95, scale: 0.5, x: "-50%", y: "-50%" }}
            animate={{ opacity: 0, scale: 2.4, x: "-50%", y: "-50%" }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="absolute w-6 h-6 border-2 bg-transparent pointer-events-none"
          />
        ))}
      </AnimatePresence>

      {/* EXPANDED BOUNDARY CORNERS FRAME: Expands directly to the boundary corners of the hovered element */}
      <motion.div
        animate={{
          left: boundaryTarget ? boundaryTarget.x : dotX.get(),
          top: boundaryTarget ? boundaryTarget.y : dotY.get(),
          width: boundaryTarget ? boundaryTarget.width : 22,
          height: boundaryTarget ? boundaryTarget.height : 22,
          opacity: boundaryTarget ? 1 : 0,
          scale: isClicked ? 0.985 : 1,
        }}
        transition={{
          left: { type: "spring", stiffness: 480, damping: 28, mass: 0.12 },
          top: { type: "spring", stiffness: 480, damping: 28, mass: 0.12 },
          width: { type: "spring", stiffness: 440, damping: 26, mass: 0.14 },
          height: { type: "spring", stiffness: 440, damping: 26, mass: 0.14 },
          opacity: { duration: boundaryTarget ? 0.12 : 0.04 },
        }}
        className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none z-[9998]"
      >
        {/* 4 Corner Outline Borders only - comfortably spaced outside the artifact and permanent brand orange */}
        <div className={`absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 pointer-events-none ${cornerColorClass}`} />
        <div className={`absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 pointer-events-none ${cornerColorClass}`} />
        <div className={`absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 pointer-events-none ${cornerColorClass}`} />
        <div className={`absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 pointer-events-none ${cornerColorClass}`} />
      </motion.div>

      {/* MOUSE POINTER CORE DOT: 100% strictly follows mouse position with GPU composited transforms */}
      <motion.div
        style={{
          left: 0,
          top: 0,
          x: dotX,
          y: dotY,
          translateX: "-50%",
          translateY: "-50%",
        }}
        animate={{
          scale: isClicked
            ? 0.75
            : isZoomTarget
              ? 1.45
              : boundaryTarget
                ? 0.9
                : isIdle && !isOptimizedMode
                  ? [0.85, 1.15, 0.85]
                  : 1,
          borderRadius: isOverOrange || isZoomTarget ? "50%" : "0px",
          backgroundColor: isOverOrange ? "#ffffff" : "#ff4500",
          boxShadow: isOverOrange ? "0 0 0 1px var(--color-ink)" : "0 0 0 1px rgba(0,0,0,0.2)",
        }}
        transition={{
          scale: isIdle && !boundaryTarget && !isClicked && !isOptimizedMode
            ? { repeat: Infinity, duration: 2.2, ease: "easeInOut" }
            : { duration: 0.1 },
          borderRadius: { duration: 0.12 },
          backgroundColor: { duration: 0.1 },
          boxShadow: { duration: 0.1 },
        }}
        className="fixed w-2.5 h-2.5 pointer-events-none z-[9999] will-change-transform"
      />
    </div>
  );
}
