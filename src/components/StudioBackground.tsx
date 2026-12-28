/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { usePerformanceMode } from "../lib/performanceMode";

export interface PageBackgroundTheme {
  cornerTopLeft: string;
  cornerTopRight: string;
  cornerBottomLeft: string;
  cornerBottomRight: string;
  tagline: string;
  systemTag: string;
  primaryWord: string;
  secondaryWord: string;
  highlightWord: string;
  specimenDescriptor: string;
  statementLine1: string;
  statementLine2: string;
}

/**
 * StudioBackground
 * 
 * Full-screen architectural background layer rendered strictly in Space Grotesk.
 * Covers the entire viewport with subtle diagonal ribbons of route-specific motifs
 * featuring rich typographic variations with clean, high-contrast visibility.
 * 
 * Smooth entrance animation and tranquil continuous drift.
 */
export default function StudioBackground({
  currentView = "home",
  selectedProductTitle,
}: {
  currentView?: string;
  selectedProductTitle?: string;
}) {
  const location = useLocation();
  const { isOptimizedMode } = usePerformanceMode();

  // Explicit Space Grotesk inline style
  const spaceGroteskStyle: React.CSSProperties = {
    fontFamily: "'Space Grotesk', sans-serif",
  };

  // Route-to-theme mapping
  const theme: PageBackgroundTheme = useMemo(() => {
    const path = (currentView || location.pathname).toLowerCase();
    
    if (path.includes('/artifact/') || path.includes('/artifacts')) {
      return {
        cornerTopLeft: '+ ARTIFACTS // CURATED.GALLERY',
        cornerTopRight: 'PROVENANCE RECORD +',
        cornerBottomLeft: '+ MASTER ARTWORKS',
        cornerBottomRight: 'ARTIFACT EXHIBITION +',
        tagline: 'CURATED ARTIFACT SPECIMEN GALLERY',
        systemTag: 'ARTIFACT GALLERY',
        primaryWord: 'artifact',
        secondaryWord: 'ARTIFACTS',
        highlightWord: 'artifact',
        specimenDescriptor: 'MASTER ARTWORK RUNS',
        statementLine1: 'HISTORICAL INSCRIPTIONS AND SPECIMENS',
        statementLine2: 'ORIGINAL ARTIFACT ACQUISITIONS',
      };
    }
    
    if (path.includes('/collection/')) {
      const isPalestine = path.includes('palestine');
      return {
        cornerTopLeft: isPalestine ? '+ COLLECTION // BE.PALESTINE' : '+ COLLECTION // BE.SYMBOLIC',
        cornerTopRight: 'CANONICAL EDITIONS +',
        cornerBottomLeft: '+ PHYSICAL TAXONOMY',
        cornerBottomRight: 'PROVENANCE ASSURED +',
        tagline: isPalestine ? 'PALESTINE SOLIDARITY & HERITAGE SUITE' : 'BE SYMBOLIC FOUNDATIONAL CANON',
        systemTag: 'CURATED COLLECTION',
        primaryWord: isPalestine ? 'palestine' : 'symbolic',
        secondaryWord: isPalestine ? 'SOLIDARITY' : 'CONVICTION',
        highlightWord: isPalestine ? 'palestine' : 'symbolic',
        specimenDescriptor: 'HISTORICAL COMMEMORATIVE RUNS',
        statementLine1: 'COMMEMORATIVE SOLIDARITY & TIMELESS MEMORY',
        statementLine2: 'EVERY THREAD STANDS FOR JUSTICE',
      };
    }

    if (path.includes('/catalog')) {
      return {
        cornerTopLeft: '+ CATALOG // SPECIMEN.INDEX',
        cornerTopRight: 'ARCHIVAL INVENTORY +',
        cornerBottomLeft: '+ PHYSICAL TAXONOMY',
        cornerBottomRight: 'CANONICAL EDITIONS +',
        tagline: 'CATALOGUE RAISONNÉ OF ARCHIVAL GOODS',
        systemTag: 'ARCHIVAL CATALOG',
        primaryWord: 'catalog',
        secondaryWord: 'INVENTORY',
        highlightWord: 'catalog',
        specimenDescriptor: 'REGISTERED SPECIMENS',
        statementLine1: 'EXAMINE THE ENTIRE CATALOG ARCHIVE',
        statementLine2: 'SYSTEMATIC SPECIMEN REGISTRY',
      };
    }

    if (path.includes('/about')) {
      return {
        cornerTopLeft: '+ ABOUT // ATELIER.ORIGIN',
        cornerTopRight: 'EST. 2024 STANDARDS +',
        cornerBottomLeft: '+ HEAVYWEIGHT FABRICATION',
        cornerBottomRight: 'STUDIO ETHOS +',
        tagline: 'THE ATELIER STORY & FABRICATION ETHOS',
        systemTag: 'ABOUT THE ATELIER',
        primaryWord: 'about',
        secondaryWord: 'ATELIER',
        highlightWord: 'atelier',
        specimenDescriptor: 'CRAFT & INTEGRITY',
        statementLine1: 'LEARN ABOUT OUR UNWAVERING DISCIPLINE',
        statementLine2: 'CRAFTED PURPOSE OVER PROMOTION',
      };
    }

    if (path.includes('/manifesto') || path.includes('/why-merchandise')) {
      return {
        cornerTopLeft: '+ CANON // THE.MANIFESTO',
        cornerTopRight: 'SILENT WITNESS +',
        cornerBottomLeft: '+ ZERO EXTERIOR BRANDING',
        cornerBottomRight: 'UPRIGHT POSTURE COVENANT +',
        tagline: 'CANONICAL DECLARATION OF INTENT & DISCIPLINE',
        systemTag: 'THE MANIFESTO',
        primaryWord: 'manifesto',
        secondaryWord: 'MANIFESTO',
        highlightWord: 'manifesto',
        specimenDescriptor: 'UNWAVERING POSTURE',
        statementLine1: 'WHAT YOU CARRY SAYS SOMETHING',
        statementLine2: 'MAKE IT WORTH SAYING WITH DISCIPLINE',
      };
    }

    if (path.includes('/owner')) {
      return {
        cornerTopLeft: '+ SYSTEM // OWNER.STUDIO',
        cornerTopRight: 'ARCHIVE CONTROLS +',
        cornerBottomLeft: '+ SPECIMEN MATRIX & TAXONOMY',
        cornerBottomRight: 'OWNER STUDIO ACCESS +',
        tagline: 'INTERNAL ATELIER MANAGEMENT & STUDIO',
        systemTag: 'OWNER STUDIO',
        primaryWord: 'studio',
        secondaryWord: 'GOVERNANCE',
        highlightWord: 'studio',
        specimenDescriptor: 'SYSTEM MANAGEMENT',
        statementLine1: 'INTERNAL ATELIER MANAGEMENT PORTAL',
        statementLine2: 'SPECIMEN REGISTRY AND CURATION',
      };
    }

    if (path.includes('/p/')) {
      return {
        cornerTopLeft: `+ SPECIMEN // ${selectedProductTitle ? selectedProductTitle.toUpperCase().slice(0, 22) : 'OBJECT.INSPECTION'}`,
        cornerTopRight: 'HEAVYWEIGHT FABRIC +',
        cornerBottomLeft: '+ ZERO EXTERIOR LOGOS',
        cornerBottomRight: 'INSPECTION COMPLETE +',
        tagline: `SPECIMEN INSPECTION: ${selectedProductTitle ? selectedProductTitle.toUpperCase() : 'PHYSICAL INSTRUMENT'}`,
        systemTag: 'SPECIMEN DETAIL',
        primaryWord: 'specimen',
        secondaryWord: 'INSPECT',
        highlightWord: 'specimen',
        specimenDescriptor: 'HEAVYWEIGHT FABRICATION',
        statementLine1: 'DETAILED SPECIMEN INSPECTION & METRICS',
        statementLine2: 'TACTILE HEAVYWEIGHT SPECIFICATIONS',
      };
    }
    
    // Default Home
    return {
      cornerTopLeft: '+ ARCHIVE // SYS.01',
      cornerTopRight: 'CANONICAL ATELIER +',
      cornerBottomLeft: '+ ZERO EXTERIOR MARKS',
      cornerBottomRight: 'ARCHIVAL GRADE +',
      tagline: 'CANONICAL PHYSICAL INSTRUMENTS',
      systemTag: 'ARCHIVAL SYSTEM',
      primaryWord: 'symbolic',
      secondaryWord: 'SYMBOLIC',
      highlightWord: 'symbolic',
      specimenDescriptor: 'ARCHIVAL INSTRUMENTS',
      statementLine1: 'WHAT YOU CARRY SAYS SOMETHING',
      statementLine2: 'MAKE IT WORTH SAYING',
    };
  }, [currentView, location.pathname, selectedProductTitle]);

  // Mobile thermal & battery optimization: completely unmount massive 340vw infinite animation on mobile screens
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const update = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  // Defer heavy desktop typographic marquee rows until browser idle after initial paint
  const [showDesktopTracks, setShowDesktopTracks] = useState(false);
  useEffect(() => {
    if (isMobile || isOptimizedMode) {
      setShowDesktopTracks(false);
      return;
    }
    let timerId: number | null = null;
    let idleId: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(() => setShowDesktopTracks(true), { timeout: 500 });
    } else {
      timerId = window.setTimeout(() => setShowDesktopTracks(true), 250);
    }
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
    };
  }, [isMobile, isOptimizedMode]);

  // 4 copies (2 symmetric pairs) loop seamlessly at -50% while cutting DOM node count by 50%
  const repeatLong = useMemo(() => Array.from({ length: 4 }), []);

  return (
    <div
      aria-hidden="true"
      style={{ ...spaceGroteskStyle, contain: "strict" }}
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none font-space-grotesk transform-gpu transition-colors duration-300"
    >
      {/* ─── Lightweight Static Backdrop (Mobile & Slow-Web Optimized) vs Desktop GPU CSS Ribbons ─── */}
      {isMobile || isOptimizedMode ? (
        <div className="absolute inset-0 flex items-center justify-center opacity-70 pointer-events-none select-none">
          <div className="text-center font-mono space-y-2">
            <div
              className="text-5xl md:text-7xl font-black tracking-tighter lowercase transition-colors duration-300"
              style={{ color: "var(--bg-ribbon-ink-soft)" }}
            >
              {theme.primaryWord}
            </div>
            <div
              className="text-[9px] md:text-[10px] tracking-[0.25em] font-bold uppercase transition-colors duration-300"
              style={{ color: "var(--bg-ribbon-ink)" }}
            >
              {theme.tagline}
            </div>
          </div>
        </div>
      ) : showDesktopTracks ? (
        <div className="hidden md:flex absolute inset-0 items-center justify-center pointer-events-none">
          <div
            style={{ ...spaceGroteskStyle, contain: "layout style paint" }}
            className="relative w-[340vw] h-[340vh] -rotate-[18deg] flex flex-col justify-center gap-4 sm:gap-6 lg:gap-8 font-space-grotesk transform-gpu"
          >
            {/* ROW 1 */}
            <div
              key={`row-1-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.02s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-b pb-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "240s", color: "var(--bg-ribbon-ink)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-10 whitespace-nowrap text-xs font-bold uppercase tracking-[0.35em] transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="tracking-[0.45em] lowercase font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>{theme.highlightWord}</span>
                    <span>•</span>
                    <span>{theme.tagline}</span>
                    <span>•</span>
                    <span className="text-transparent [-webkit-text-stroke:1.2px_var(--stroke-ghost)] font-bold lowercase tracking-widest">{theme.primaryWord}</span>
                    <span>•</span>
                    <span>{theme.specimenDescriptor}</span>
                    <span>•</span>
                    <span className="font-bold" style={{ color: "var(--bg-ribbon-ink-strong)" }}>[ {theme.primaryWord} ]</span>
                    <span>•</span>
                    <span>EST. 2024</span>
                    <span>•</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 2 */}
            <div
              key={`row-2-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.04s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden py-1 border-b"
            >
              <div
                style={{ ["--bg-dur" as string]: "260s", color: "var(--bg-ribbon-ink)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-right"} flex items-center gap-8 sm:gap-14 whitespace-nowrap font-black text-4xl sm:text-6xl md:text-7xl lg:text-8xl select-none transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="lowercase tracking-tighter leading-none text-transparent [-webkit-text-stroke:1.5px_var(--stroke-ghost)]">
                      {theme.primaryWord}
                    </span>
                    <span className="text-2xl sm:text-3xl font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>///</span>
                    <span className="uppercase tracking-tight leading-none text-transparent [-webkit-text-stroke:1.5px_var(--stroke-ghost)]">
                      {theme.secondaryWord}
                    </span>
                    <span className="text-xl sm:text-2xl font-light">+</span>
                    <span className="lowercase tracking-[0.25em] leading-none text-transparent [-webkit-text-stroke:1.4px_var(--stroke-ghost)] text-3xl sm:text-5xl">
                      {theme.highlightWord}
                    </span>
                    <span className="text-xl sm:text-2xl font-light">—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 3 */}
            <div
              key={`row-3-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.06s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-b py-1"
            >
              <div
                style={{ ["--bg-dur" as string]: "250s", color: "var(--bg-ribbon-ink)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-8 whitespace-nowrap text-xs sm:text-sm font-bold uppercase tracking-[0.25em] transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span>{theme.statementLine1}</span>
                    <span className="font-bold lowercase tracking-widest text-sm sm:text-base" style={{ color: "var(--bg-ribbon-accent)" }}>{theme.highlightWord}</span>
                    <span>{theme.statementLine2}</span>
                    <span className="font-bold" style={{ color: "var(--bg-ribbon-ink-strong)" }}>[ {theme.secondaryWord} ]</span>
                    <span>{theme.specimenDescriptor}</span>
                    <span className="text-transparent [-webkit-text-stroke:1.2px_var(--stroke-ghost)] lowercase font-bold text-sm sm:text-base">{theme.primaryWord}</span>
                    <span>—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 4 */}
            <div
              key={`row-4-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.08s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden py-1 border-y"
            >
              <div
                style={{ ["--bg-dur" as string]: "230s", color: "var(--bg-ribbon-ink-soft)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-8 sm:gap-14 whitespace-nowrap font-black select-none text-5xl sm:text-7xl md:text-8xl lg:text-[8vw] transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="lowercase tracking-tighter leading-none">
                      {theme.primaryWord}
                    </span>
                    <span className="text-3xl sm:text-5xl font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>///</span>
                    <span className="uppercase tracking-tight leading-none" style={{ color: "var(--bg-ribbon-ink)" }}>
                      {theme.secondaryWord}
                    </span>
                    <span className="text-2xl sm:text-4xl font-light" style={{ color: "var(--bg-ribbon-ink)" }}>+</span>
                    <span className="lowercase tracking-tighter leading-none text-transparent [-webkit-text-stroke:1.5px_var(--stroke-ghost)]">
                      {theme.highlightWord}
                    </span>
                    <span className="text-xl sm:text-3xl font-bold tracking-widest" style={{ color: "var(--bg-ribbon-accent)" }}>[ 01 ]</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 5 */}
            <div
              key={`row-5-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.1s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-b py-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "270s", color: "var(--bg-ribbon-ink-soft)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-right"} flex items-center gap-10 whitespace-nowrap font-bold text-2xl sm:text-4xl lg:text-5xl lowercase select-none transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="tracking-[0.35em]" style={{ color: "var(--bg-ribbon-ink)" }}>{theme.highlightWord}</span>
                    <span className="text-xl sm:text-2xl" style={{ color: "var(--bg-ribbon-accent)" }}>—</span>
                    <span className="tracking-[0.35em] text-transparent [-webkit-text-stroke:1.2px_var(--stroke-ghost)]">{theme.primaryWord}</span>
                    <span className="text-xl sm:text-2xl font-light" style={{ color: "var(--bg-ribbon-ink)" }}>•</span>
                    <span className="tracking-[0.2em] uppercase text-xl sm:text-3xl" style={{ color: "var(--bg-ribbon-ink)" }}>[ {theme.systemTag} ]</span>
                    <span className="text-xl sm:text-2xl font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>///</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 6: Monumental Focal Centerpiece Ribbon */}
            <div
              key={`row-6-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.12s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden py-2 sm:py-3 border-y"
            >
              <div
                style={{ ["--bg-dur" as string]: "220s", color: "var(--bg-ribbon-ink-soft)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-10 sm:gap-16 whitespace-nowrap font-black select-none text-6xl sm:text-8xl md:text-9xl lg:text-[10vw] xl:text-[11.5vw] transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="lowercase tracking-tighter leading-none">
                      {theme.primaryWord}
                    </span>
                    <span className="text-3xl sm:text-5xl lg:text-6xl font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>///</span>
                    <span className="lowercase tracking-tighter leading-none text-transparent [-webkit-text-stroke:1.8px_var(--stroke-ghost)]">
                      {theme.highlightWord}
                    </span>
                    <span className="text-2xl sm:text-4xl lg:text-5xl font-light" style={{ color: "var(--bg-ribbon-ink)" }}>+</span>
                    <span className="uppercase tracking-tight leading-none" style={{ color: "var(--bg-ribbon-ink)" }}>
                      {theme.secondaryWord}
                    </span>
                    <span className="text-xl sm:text-3xl font-bold tracking-widest" style={{ color: "var(--bg-ribbon-accent)" }}>[ 01 ]</span>
                    <span className="lowercase tracking-[0.3em] leading-none text-5xl sm:text-7xl lg:text-[8.5vw]">
                      {theme.highlightWord}
                    </span>
                    <span className="text-3xl sm:text-5xl font-bold" style={{ color: "var(--bg-ribbon-ink-strong)" }}>—</span>
                    <span className="lowercase tracking-tighter leading-none" style={{ color: "var(--bg-ribbon-accent)" }}>
                      {theme.primaryWord}
                    </span>
                    <span className="text-2xl sm:text-4xl lg:text-5xl font-bold" style={{ color: "var(--bg-ribbon-ink)" }}>///</span>
                    <span className="uppercase tracking-tight leading-none text-transparent [-webkit-text-stroke:1.8px_var(--stroke-ghost)]">
                      {theme.secondaryWord}
                    </span>
                    <span className="text-2xl sm:text-4xl font-bold" style={{ color: "var(--bg-ribbon-ink-strong)" }}>+</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 7 */}
            <div
              key={`row-7-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.14s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-b py-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "280s", color: "var(--bg-ribbon-ink)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-right"} flex items-center gap-10 whitespace-nowrap font-bold text-3xl sm:text-5xl lg:text-6xl select-none transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="lowercase tracking-tight" style={{ color: "var(--bg-ribbon-accent)" }}>{theme.primaryWord}</span>
                    <span className="text-xl sm:text-3xl font-light">+</span>
                    <span className="lowercase tracking-tight" style={{ color: "var(--bg-ribbon-ink-soft)" }}>{theme.highlightWord}</span>
                    <span className="text-xl sm:text-3xl font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>///</span>
                    <span className="uppercase tracking-tight text-transparent [-webkit-text-stroke:1.4px_var(--stroke-ghost)]">{theme.secondaryWord}</span>
                    <span className="text-xl sm:text-3xl font-light">—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 8 */}
            <div
              key={`row-8-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.16s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden py-1 border-b"
            >
              <div
                style={{ ["--bg-dur" as string]: "260s", color: "var(--bg-ribbon-ink)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-8 sm:gap-14 whitespace-nowrap font-bold select-none text-4xl sm:text-6xl md:text-7xl lg:text-8xl transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="uppercase tracking-tight leading-none text-transparent [-webkit-text-stroke:1.5px_var(--stroke-ghost)]">
                      {theme.secondaryWord}
                    </span>
                    <span className="text-2xl sm:text-4xl font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>///</span>
                    <span className="lowercase tracking-tighter leading-none" style={{ color: "var(--bg-ribbon-ink-soft)" }}>
                      {theme.primaryWord}
                    </span>
                    <span className="text-xl sm:text-3xl font-light">+</span>
                    <span className="lowercase tracking-[0.25em] leading-none text-transparent [-webkit-text-stroke:1.4px_var(--stroke-ghost)] text-3xl sm:text-5xl">
                      {theme.highlightWord}
                    </span>
                    <span className="text-xl sm:text-3xl font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 9 */}
            <div
              key={`row-9-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.18s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-t pt-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "290s", color: "var(--bg-ribbon-ink)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-right"} flex items-center gap-10 whitespace-nowrap text-xs sm:text-sm font-bold uppercase tracking-[0.25em] transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span>{theme.statementLine1}</span>
                    <span>—</span>
                    <span className="font-bold lowercase tracking-widest text-sm sm:text-base" style={{ color: "var(--bg-ribbon-accent)" }}>
                      {theme.highlightWord}
                    </span>
                    <span>—</span>
                    <span>{theme.statementLine2}</span>
                    <span>—</span>
                    <span className="font-bold" style={{ color: "var(--bg-ribbon-ink-strong)" }}>
                      [ {theme.secondaryWord} ]
                    </span>
                    <span>—</span>
                    <span>{theme.tagline}</span>
                    <span>—</span>
                    <span className="text-transparent [-webkit-text-stroke:1.3px_var(--stroke-ghost)] lowercase font-bold text-sm sm:text-base">
                      {theme.primaryWord}
                    </span>
                    <span>—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 10 */}
            <div
              key={`row-10-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.2s", borderColor: "var(--bg-ribbon-border)" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-t pt-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "300s", color: "var(--bg-ribbon-ink)" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-10 whitespace-nowrap text-[10px] sm:text-xs font-bold uppercase tracking-[0.35em] transition-colors duration-300`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="tracking-[0.4em] lowercase font-bold" style={{ color: "var(--bg-ribbon-accent)" }}>{theme.highlightWord}</span>
                    <span>•</span>
                    <span>{theme.systemTag}</span>
                    <span>•</span>
                    <span className="text-transparent [-webkit-text-stroke:1.2px_var(--stroke-ghost)] lowercase font-bold">{theme.primaryWord}</span>
                    <span>•</span>
                    <span>EST. 2024</span>
                    <span>•</span>
                    <span className="font-bold" style={{ color: "var(--bg-ribbon-ink-strong)" }}>[ {theme.primaryWord} ]</span>
                    <span>•</span>
                    <span>{theme.specimenDescriptor}</span>
                    <span>•</span>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
