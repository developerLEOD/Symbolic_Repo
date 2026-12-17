/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useEffect } from "react";
import { useLocation } from "react-router-dom";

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
    if (isMobile) return;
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
  }, [isMobile]);

  // 4 copies (2 symmetric pairs) loop seamlessly at -50% while cutting DOM node count by 50%
  const repeatLong = useMemo(() => Array.from({ length: 4 }), []);

  return (
    <div
      aria-hidden="true"
      style={{ ...spaceGroteskStyle, contain: "strict" }}
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none font-space-grotesk transform-gpu"
    >
      {/* ─── Architectural Registration Crosshairs in Space Grotesk ─── */}
      <div
        style={spaceGroteskStyle}
        className="absolute top-6 left-6 text-[11px] tracking-widest font-bold text-brand-text/18 select-none font-space-grotesk z-10"
      >
        {theme.cornerTopLeft}
      </div>
      <div
        style={spaceGroteskStyle}
        className="absolute top-6 right-6 text-[11px] tracking-widest font-bold text-brand-text/18 select-none font-space-grotesk z-10"
      >
        {theme.cornerTopRight}
      </div>
      <div
        style={spaceGroteskStyle}
        className="absolute bottom-6 left-6 text-[11px] tracking-widest font-bold text-brand-text/18 select-none font-space-grotesk z-10"
      >
        {theme.cornerBottomLeft}
      </div>
      <div
        style={spaceGroteskStyle}
        className="absolute bottom-6 right-6 text-[11px] tracking-widest font-bold text-brand-text/18 select-none font-space-grotesk z-10"
      >
        {theme.cornerBottomRight}
      </div>

      {/* ─── Mobile Lightweight Static Backdrop vs Desktop GPU CSS Ribbons ─── */}
      {isMobile ? (
        <div className="absolute inset-0 flex items-center justify-center opacity-30 pointer-events-none select-none">
          <div className="text-center font-mono space-y-2">
            <div className="text-5xl font-black tracking-tighter text-brand-text/10 lowercase">
              {theme.primaryWord}
            </div>
            <div className="text-[9px] tracking-[0.25em] font-bold text-brand-text/15 uppercase">
              {theme.tagline}
            </div>
          </div>
        </div>
      ) : showDesktopTracks ? (
        <div className="hidden md:flex absolute inset-0 items-center justify-center opacity-70 pointer-events-none">
          <div
            style={{ ...spaceGroteskStyle, contain: "layout style paint" }}
            className="relative w-[340vw] h-[340vh] -rotate-[18deg] flex flex-col justify-center gap-4 sm:gap-6 lg:gap-8 font-space-grotesk transform-gpu"
          >
            {/* ROW 1 */}
            <div
              key={`row-1-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.02s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-b border-brand-text/[0.05] pb-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "240s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-10 whitespace-nowrap text-xs font-bold uppercase tracking-[0.35em] text-brand-text/18`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="tracking-[0.45em] lowercase text-brand-accent/35 font-bold">{theme.highlightWord}</span>
                    <span>•</span>
                    <span className="text-brand-text/20">{theme.tagline}</span>
                    <span>•</span>
                    <span className="text-transparent [-webkit-text-stroke:1.2px_rgba(5,5,5,0.15)] font-bold lowercase tracking-widest">{theme.primaryWord}</span>
                    <span>•</span>
                    <span className="text-brand-text/20">{theme.specimenDescriptor}</span>
                    <span>•</span>
                    <span className="text-brand-text/25 font-bold">[ {theme.primaryWord} ]</span>
                    <span>•</span>
                    <span className="text-brand-text/20">EST. 2024</span>
                    <span>•</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 2 */}
            <div
              key={`row-2-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.04s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden py-1 border-b border-brand-text/[0.05]"
            >
              <div
                style={{ ["--bg-dur" as string]: "260s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-right"} flex items-center gap-8 sm:gap-14 whitespace-nowrap font-black text-4xl sm:text-6xl md:text-7xl lg:text-8xl select-none`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="lowercase tracking-tighter leading-none text-transparent [-webkit-text-stroke:1.5px_rgba(5,5,5,0.16)]">
                      {theme.primaryWord}
                    </span>
                    <span className="text-2xl sm:text-3xl text-brand-accent/28 font-bold">///</span>
                    <span className="uppercase tracking-tight leading-none text-transparent [-webkit-text-stroke:1.5px_rgba(5,5,5,0.14)]">
                      {theme.secondaryWord}
                    </span>
                    <span className="text-xl sm:text-2xl text-brand-text/18 font-light">+</span>
                    <span className="lowercase tracking-[0.25em] leading-none text-transparent [-webkit-text-stroke:1.4px_rgba(5,5,5,0.15)] text-3xl sm:text-5xl">
                      {theme.highlightWord}
                    </span>
                    <span className="text-xl sm:text-2xl text-brand-text/18 font-light">—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 3 */}
            <div
              key={`row-3-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.06s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-b border-brand-text/[0.05] py-1"
            >
              <div
                style={{ ["--bg-dur" as string]: "250s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-8 whitespace-nowrap text-xs sm:text-sm font-bold uppercase tracking-[0.25em] text-brand-text/18`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span>{theme.statementLine1}</span>
                    <span className="text-brand-accent/35 font-bold lowercase tracking-widest text-sm sm:text-base">{theme.highlightWord}</span>
                    <span>{theme.statementLine2}</span>
                    <span className="text-brand-text/22 font-bold">[ {theme.secondaryWord} ]</span>
                    <span>{theme.specimenDescriptor}</span>
                    <span className="text-transparent [-webkit-text-stroke:1.2px_rgba(5,5,5,0.14)] lowercase font-bold text-sm sm:text-base">{theme.primaryWord}</span>
                    <span>—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 4 */}
            <div
              key={`row-4-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.08s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden py-1 border-y border-brand-text/[0.05]"
            >
              <div
                style={{ ["--bg-dur" as string]: "230s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-8 sm:gap-14 whitespace-nowrap font-black select-none text-brand-text/10 text-5xl sm:text-7xl md:text-8xl lg:text-[8vw]`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="lowercase tracking-tighter leading-none">
                      {theme.primaryWord}
                    </span>
                    <span className="text-3xl sm:text-5xl text-brand-accent/28 font-bold">///</span>
                    <span className="uppercase tracking-tight leading-none text-brand-text/14">
                      {theme.secondaryWord}
                    </span>
                    <span className="text-2xl sm:text-4xl text-brand-text/18 font-light">+</span>
                    <span className="lowercase tracking-tighter leading-none text-transparent [-webkit-text-stroke:1.5px_rgba(5,5,5,0.14)]">
                      {theme.highlightWord}
                    </span>
                    <span className="text-xl sm:text-3xl text-brand-accent/28 font-bold tracking-widest">[ 01 ]</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 5 */}
            <div
              key={`row-5-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.1s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-b border-brand-text/[0.05] py-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "270s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-right"} flex items-center gap-10 whitespace-nowrap font-bold text-2xl sm:text-4xl lg:text-5xl lowercase select-none text-brand-text/12`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="tracking-[0.35em] text-brand-text/16">{theme.highlightWord}</span>
                    <span className="text-xl sm:text-2xl text-brand-accent/28">—</span>
                    <span className="tracking-[0.35em] text-transparent [-webkit-text-stroke:1.2px_rgba(5,5,5,0.14)]">{theme.primaryWord}</span>
                    <span className="text-xl sm:text-2xl text-brand-text/18 font-light">•</span>
                    <span className="tracking-[0.2em] uppercase text-xl sm:text-3xl text-brand-text/18">[ {theme.systemTag} ]</span>
                    <span className="text-xl sm:text-2xl text-brand-accent/28 font-bold">///</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 6: Monumental Focal Centerpiece Ribbon */}
            <div
              key={`row-6-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.12s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden py-2 sm:py-3 border-y border-brand-text/[0.07]"
            >
              <div
                style={{ ["--bg-dur" as string]: "220s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-10 sm:gap-16 whitespace-nowrap font-black select-none text-brand-text/14 text-6xl sm:text-8xl md:text-9xl lg:text-[10vw] xl:text-[11.5vw]`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="lowercase tracking-tighter leading-none">
                      {theme.primaryWord}
                    </span>
                    <span className="text-3xl sm:text-5xl lg:text-6xl text-brand-accent/28 font-bold">///</span>
                    <span className="lowercase tracking-tighter leading-none text-transparent [-webkit-text-stroke:1.8px_rgba(5,5,5,0.18)]">
                      {theme.highlightWord}
                    </span>
                    <span className="text-2xl sm:text-4xl lg:text-5xl text-brand-text/18 font-light">+</span>
                    <span className="uppercase tracking-tight leading-none text-brand-text/18">
                      {theme.secondaryWord}
                    </span>
                    <span className="text-xl sm:text-3xl text-brand-accent/30 font-bold tracking-widest">[ 01 ]</span>
                    <span className="lowercase tracking-[0.3em] leading-none text-brand-text/10 text-5xl sm:text-7xl lg:text-[8.5vw]">
                      {theme.highlightWord}
                    </span>
                    <span className="text-3xl sm:text-5xl text-brand-text/22 font-bold">—</span>
                    <span className="lowercase tracking-tighter leading-none text-brand-accent/28">
                      {theme.primaryWord}
                    </span>
                    <span className="text-2xl sm:text-4xl lg:text-5xl text-brand-text/18 font-bold">///</span>
                    <span className="uppercase tracking-tight leading-none text-transparent [-webkit-text-stroke:1.8px_rgba(5,5,5,0.16)]">
                      {theme.secondaryWord}
                    </span>
                    <span className="text-2xl sm:text-4xl text-brand-text/22 font-bold">+</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 7 */}
            <div
              key={`row-7-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.14s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-b border-brand-text/[0.05] py-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "280s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-right"} flex items-center gap-10 whitespace-nowrap font-bold text-3xl sm:text-5xl lg:text-6xl select-none`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="lowercase tracking-tight text-brand-accent/25">{theme.primaryWord}</span>
                    <span className="text-xl sm:text-3xl text-brand-text/18 font-light">+</span>
                    <span className="lowercase tracking-tight text-brand-text/14">{theme.highlightWord}</span>
                    <span className="text-xl sm:text-3xl text-brand-accent/28 font-bold">///</span>
                    <span className="uppercase tracking-tight text-transparent [-webkit-text-stroke:1.4px_rgba(5,5,5,0.14)]">{theme.secondaryWord}</span>
                    <span className="text-xl sm:text-3xl text-brand-text/18 font-light">—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 8 */}
            <div
              key={`row-8-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.16s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden py-1 border-b border-brand-text/[0.05]"
            >
              <div
                style={{ ["--bg-dur" as string]: "260s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-8 sm:gap-14 whitespace-nowrap font-bold select-none text-4xl sm:text-6xl md:text-7xl lg:text-8xl`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="uppercase tracking-tight leading-none text-transparent [-webkit-text-stroke:1.5px_rgba(5,5,5,0.16)]">
                      {theme.secondaryWord}
                    </span>
                    <span className="text-2xl sm:text-4xl text-brand-accent/28 font-bold">///</span>
                    <span className="lowercase tracking-tighter leading-none text-brand-text/14">
                      {theme.primaryWord}
                    </span>
                    <span className="text-xl sm:text-3xl text-brand-text/18 font-light">+</span>
                    <span className="lowercase tracking-[0.25em] leading-none text-transparent [-webkit-text-stroke:1.4px_rgba(5,5,5,0.14)] text-3xl sm:text-5xl">
                      {theme.highlightWord}
                    </span>
                    <span className="text-xl sm:text-3xl text-brand-accent/28 font-bold">—</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* ROW 9 */}
            <div
              key={`row-9-${location.pathname}-${theme.primaryWord}`}
              style={{ ["--enter-delay" as string]: "0.18s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-t border-brand-text/[0.05] pt-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "290s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-right"} flex items-center gap-10 whitespace-nowrap text-xs sm:text-sm font-bold uppercase tracking-[0.25em] text-brand-text/18`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span>{theme.statementLine1}</span>
                    <span>—</span>
                    <span className="text-brand-accent/32 font-bold lowercase tracking-widest text-sm sm:text-base">
                      {theme.highlightWord}
                    </span>
                    <span>—</span>
                    <span>{theme.statementLine2}</span>
                    <span>—</span>
                    <span className="text-brand-text/25 font-bold">
                      [ {theme.secondaryWord} ]
                    </span>
                    <span>—</span>
                    <span>{theme.tagline}</span>
                    <span>—</span>
                    <span className="text-transparent [-webkit-text-stroke:1.3px_rgba(5,5,5,0.15)] lowercase font-bold text-sm sm:text-base">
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
              style={{ ["--enter-delay" as string]: "0.2s" } as React.CSSProperties}
              className="sym-bg-track-enter w-full overflow-hidden border-t border-brand-text/[0.05] pt-1.5"
            >
              <div
                style={{ ["--bg-dur" as string]: "300s" } as React.CSSProperties}
                className={`${prefersReducedMotion ? "" : "sym-bg-scroll-left"} flex items-center gap-10 whitespace-nowrap text-[10px] sm:text-xs font-bold uppercase tracking-[0.35em] text-brand-text/18`}
              >
                {repeatLong.map((_, i) => (
                  <React.Fragment key={i}>
                    <span className="tracking-[0.4em] lowercase text-brand-accent/30 font-bold">{theme.highlightWord}</span>
                    <span>•</span>
                    <span>{theme.systemTag}</span>
                    <span>•</span>
                    <span className="text-transparent [-webkit-text-stroke:1.2px_rgba(5,5,5,0.14)] lowercase font-bold">{theme.primaryWord}</span>
                    <span>•</span>
                    <span>EST. 2024</span>
                    <span>•</span>
                    <span className="text-brand-text/25 font-bold">[ {theme.primaryWord} ]</span>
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
