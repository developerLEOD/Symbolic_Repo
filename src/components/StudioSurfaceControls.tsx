import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Sliders, X, Layers, RotateCcw, Check } from "lucide-react";
import { CustomHeroConfig } from "../types";
import {
  DEFAULT_HERO_CONFIG,
  applySurfaceScreenVars,
  getCachedHeroConfig,
  getHeroConfig,
  saveHeroConfig,
} from "../lib/heroService";
import { soundManager } from "../lib/soundEffects";

interface StudioSurfaceControlsProps {
  userEmail?: string;
}

export default function StudioSurfaceControls({ userEmail }: StudioSurfaceControlsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [heroScreenOn, setHeroScreenOn] = useState<boolean>(
    () => getCachedHeroConfig().heroUnderlyingScreen !== false
  );
  const [avatarBoundingOn, setAvatarBoundingOn] = useState<boolean>(
    () => getCachedHeroConfig().avatarInScreenBounding !== false
  );
  const [frostOpacity, setFrostOpacity] = useState<number>(
    () => getCachedHeroConfig().sectionScreenOpacity ?? DEFAULT_HERO_CONFIG.sectionScreenOpacity ?? 0.72
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    getHeroConfig()
      .then((cfg) => {
        if (!mounted) return;
        setHeroScreenOn(cfg.heroUnderlyingScreen !== false);
        setAvatarBoundingOn(cfg.avatarInScreenBounding !== false);
        setFrostOpacity(cfg.sectionScreenOpacity ?? 0.72);
        applySurfaceScreenVars(cfg);
      })
      .catch(() => {});

    const handleUpdated = (e: Event) => {
      const cfg = (e as CustomEvent<CustomHeroConfig>)?.detail;
      if (!mounted || !cfg) return;
      setHeroScreenOn(cfg.heroUnderlyingScreen !== false);
      setAvatarBoundingOn(cfg.avatarInScreenBounding !== false);
      if (typeof cfg.sectionScreenOpacity === "number" && Number.isFinite(cfg.sectionScreenOpacity)) {
        setFrostOpacity(cfg.sectionScreenOpacity);
      }
    };

    window.addEventListener("sym_hero_config_updated", handleUpdated);
    return () => {
      mounted = false;
      window.removeEventListener("sym_hero_config_updated", handleUpdated);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const margin = 12;
    const gap = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(320, Math.max(0, vw - margin * 2));

    // Prefer right-aligning with trigger, then clamp within viewport margins (accounting for 6px offset shadow).
    const maxLeft = Math.max(margin, vw - width - margin);
    const left = Math.min(Math.max(margin, rect.right - width), maxLeft);

    const spaceBelow = vh - (rect.bottom + gap) - margin;
    const spaceAbove = rect.top - gap - margin;

    if (spaceBelow >= 280 || spaceBelow >= spaceAbove) {
      const top = Math.max(margin, rect.bottom + gap);
      setPopoverStyle({
        position: "fixed",
        top,
        left,
        width,
        maxHeight: Math.max(160, vh - top - margin),
      });
    } else {
      setPopoverStyle({
        position: "fixed",
        bottom: Math.max(margin, vh - rect.top + gap),
        left,
        width,
        maxHeight: Math.max(160, spaceAbove),
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) {
      setPopoverStyle(null);
      return;
    }
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (buttonRef.current && buttonRef.current.contains(target)) ||
        (popoverRef.current && popoverRef.current.contains(target))
      ) {
        return;
      }
      setIsOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen]);

  const persistUpdate = (updates: Partial<CustomHeroConfig>, immediate = false) => {
    applySurfaceScreenVars(updates);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const commit = async () => {
      setIsSaving(true);
      try {
        await saveHeroConfig(updates, userEmail, immediate);
        setSavedFlag(true);
        window.setTimeout(() => setSavedFlag(false), 1600);
      } catch {
        // leave live CSS var applied even if disk save fails
      } finally {
        setIsSaving(false);
      }
    };

    if (immediate) {
      void commit();
    } else {
      saveTimerRef.current = window.setTimeout(() => {
        void commit();
      }, 280);
    }
  };

  const handleToggleHeroScreen = () => {
    soundManager.playToggle(0.08);
    const next = !heroScreenOn;
    setHeroScreenOn(next);
    persistUpdate({ heroUnderlyingScreen: next }, true);
  };

  const handleToggleAvatarBounding = () => {
    soundManager.playToggle(0.08);
    const next = !avatarBoundingOn;
    setAvatarBoundingOn(next);
    persistUpdate({ avatarInScreenBounding: next }, true);
  };

  const handleFrostChange = (value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setFrostOpacity(clamped);
    applySurfaceScreenVars({ sectionScreenOpacity: clamped });
    persistUpdate({ sectionScreenOpacity: clamped }, false);
  };

  const handleReset = () => {
    soundManager.playClick(0.08);
    setHeroScreenOn(true);
    setAvatarBoundingOn(true);
    setFrostOpacity(0.72);
    persistUpdate(
      { heroUnderlyingScreen: true, avatarInScreenBounding: true, sectionScreenOpacity: 0.72 },
      true
    );
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          soundManager.playClick(0.08);
          setIsOpen((prev) => !prev);
        }}
        aria-expanded={isOpen}
        aria-label="Open Screen & Backdrop Controls"
        className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 border-2 border-brand-text text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_var(--color-ink)] whitespace-nowrap shrink-0 cursor-pointer ${
          isOpen
            ? "bg-brand-text text-brand-bg"
            : "bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg"
        }`}
        title="Configure Hero Underlying Screen & Frosted Section Opacity"
      >
        <Sliders size={12} aria-hidden="true" className={isOpen ? "text-brand-accent" : "text-brand-accent-ink"} />
        <span className="hidden sm:inline">Screens</span>
      </button>

      {isOpen &&
        popoverStyle &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Screen & Frosted Backdrop Controls"
            style={popoverStyle}
            className="box-border overflow-y-auto bg-brand-surface border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)] z-[200] p-4 space-y-4 font-mono text-brand-text"
          >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-brand-text/20 pb-2.5">
            <div className="flex items-center gap-2">
              <Layers size={13} aria-hidden="true" className="text-brand-accent-ink" />
              <span className="text-[11px] font-black uppercase tracking-wider">
                Screen &amp; Frost Controls
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close screen controls"
              className="w-6 h-6 flex items-center justify-center border border-brand-text/30 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>

          {/* Toggle 1: Hero Underlying Blocking Screen */}
          <div className="space-y-2 pb-3 border-b border-brand-text/15">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-[10px] font-black uppercase tracking-wider">
                  Hero Underlying Screen
                </div>
                <p className="text-[9.5px] font-sans text-brand-text/65 leading-snug">
                  Blocks scrolling diagonal text behind the hero section.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={heroScreenOn}
                onClick={handleToggleHeroScreen}
                className={`px-2.5 py-1 border-2 border-brand-text text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer shrink-0 ${
                  heroScreenOn
                    ? "bg-brand-text text-brand-bg"
                    : "bg-brand-bg text-brand-text/60"
                }`}
              >
                {heroScreenOn ? "ON" : "OFF"}
              </button>
            </div>
          </div>

          {/* Toggle 2: Avatar In-Screen Bounding Effect */}
          <div className="space-y-2 pb-3 border-b border-brand-text/15">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-[10px] font-black uppercase tracking-wider">
                  Avatar In-Screen Bounding
                </div>
                <p className="text-[9.5px] font-sans text-brand-text/65 leading-snug">
                  Frames the hero avatar inside viewport bounds with cursor corner lock.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={avatarBoundingOn}
                onClick={handleToggleAvatarBounding}
                className={`px-2.5 py-1 border-2 border-brand-text text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer shrink-0 ${
                  avatarBoundingOn
                    ? "bg-brand-accent text-white border-brand-accent"
                    : "bg-brand-bg text-brand-text/60"
                }`}
              >
                {avatarBoundingOn ? "ON" : "OFF"}
              </button>
            </div>
          </div>

          {/* Controller 2: Section Frosted Screen Opacity */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
              <span>Frosted Section Opacity</span>
              <span className="text-brand-accent-ink tabular-nums">
                {Math.round(frostOpacity * 100)}%
              </span>
            </div>
            <p className="text-[9.5px] font-sans text-brand-text/65 leading-snug">
              Adjusts frosted screen transparency on Collection, Philosophy, Manifesto, About, and detail sections.
            </p>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={frostOpacity}
              onChange={(e) => handleFrostChange(Number(e.target.value))}
              aria-label="Frosted section screen opacity"
              className="w-full accent-brand-accent cursor-pointer"
            />
            <div className="flex items-center justify-between text-[9px] text-brand-text/50 uppercase tabular-nums">
              <span>0% Clear</span>
              <span>72% Default</span>
              <span>100% Solid</span>
            </div>

            {/* Live Frosted Preview Swatch */}
            <div className="relative h-14 overflow-hidden border border-brand-text bg-brand-bg select-none">
              <div
                aria-hidden="true"
                className="absolute inset-0 flex items-center justify-center -rotate-12 text-lg font-black uppercase tracking-widest whitespace-nowrap"
                style={{ color: "var(--bg-ribbon-ink-strong)" }}
              >
                SYMBOLIC /// CONVICTION /// SYMBOLIC
              </div>
              <div
                className="absolute inset-0 sym-frosted-screen flex items-center justify-between px-3"
                style={{
                  ["--section-screen-opacity" as string]: String(frostOpacity),
                }}
              >
                <span className="text-[9px] font-black uppercase tracking-wider text-brand-text">
                  Frosted Preview
                </span>
                <span className="text-[9px] font-black uppercase text-brand-accent-ink tabular-nums">
                  {Math.round(frostOpacity * 100)}%
                </span>
              </div>
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-between pt-2 border-t border-brand-text/15">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 text-[9.5px] font-black uppercase tracking-wider text-brand-text/70 hover:text-brand-text cursor-pointer"
            >
              <RotateCcw size={11} aria-hidden="true" />
              <span>Reset Default</span>
            </button>
            <span className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase text-brand-text/60">
              {isSaving ? (
                "Saving..."
              ) : savedFlag ? (
                <>
                  <Check size={11} aria-hidden="true" className="text-brand-accent-ink" />
                  <span className="text-brand-accent-ink">Saved</span>
                </>
              ) : (
                "Live Sync"
              )}
            </span>
          </div>
          </div>,
          document.body
        )}
    </div>
  );
}
