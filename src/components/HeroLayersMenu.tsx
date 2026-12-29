import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Image as ImageIcon,
  Type,
  Trash2,
  Play,
  Download,
  Upload,
  Copy,
  RotateCcw,
  Sparkles,
  Layers,
} from "lucide-react";
import { CustomHeroConfig, GraphicObject, HeroLayerConfig, HeroLayerId, TextObject } from "../types";
import { soundManager } from "../lib/soundEffects";

interface HeroLayersMenuProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  config: CustomHeroConfig;
  activeLayerId: HeroLayerId;
  activeObjectId: string;
  isSaving: boolean;
  onSelectLayer: (layerId: HeroLayerId) => void;
  onToggleLayer: (layerId: HeroLayerId) => void;
  onSelectObject: (layerId: HeroLayerId, objectId: string) => void;
  onAddGraphic: () => void;
  onAddText: () => void;
  onDeleteObject: (layerId: HeroLayerId, objectId: string) => void;
  onUpdateStage: (updates: Partial<CustomHeroConfig>) => void;
  onReplay: () => void;
  onSummonAssets: () => void;
  onExportJson: () => void;
  onCopyJson: () => void;
  onImportJson: () => void;
  onReset: () => void;
  onClose: () => void;
}

const LAYER_META: { id: HeroLayerId; label: string }[] = [
  { id: "fg", label: "Foreground" },
  { id: "mid", label: "Avatar" },
  { id: "bg", label: "Background" },
  { id: "backdrop", label: "Backdrop" },
];

export default function HeroLayersMenu({
  isOpen,
  anchorRef,
  config,
  activeLayerId,
  activeObjectId,
  isSaving,
  onSelectLayer,
  onToggleLayer,
  onSelectObject,
  onAddGraphic,
  onAddText,
  onDeleteObject,
  onUpdateStage,
  onReplay,
  onSummonAssets,
  onExportJson,
  onCopyJson,
  onImportJson,
  onReset,
  onClose,
}: HeroLayersMenuProps) {
  const [tab, setTab] = useState<"layers" | "stage">("layers");
  const [style, setStyle] = useState<React.CSSProperties | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    const btn = anchorRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const margin = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(296, vw - margin * 2);
    const maxLeft = Math.max(margin, vw - width - margin);
    const left = Math.min(Math.max(margin, rect.left), maxLeft);
    const top = Math.max(margin, rect.bottom + 8);
    setStyle({
      position: "fixed",
      top,
      left,
      width,
      maxHeight: Math.max(220, vh - top - margin),
    });
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (anchorRef.current && anchorRef.current.contains(target)) ||
        (popoverRef.current && popoverRef.current.contains(target))
      ) {
        return;
      }
      onClose();
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen, anchorRef, onClose]);

  if (!isOpen || !style || typeof document === "undefined") return null;

  const activeLayerObj: HeroLayerConfig | undefined =
    activeLayerId === "bg"
      ? config.bgLayer
      : activeLayerId === "fg"
      ? config.fgLayer
      : activeLayerId === "mid"
      ? config.midLayer
      : undefined;

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Hero Layers and Stage Settings"
      data-hero-tooltip="true"
      style={style}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="z-[230] flex flex-col bg-brand-surface border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)] text-brand-text overflow-hidden box-border select-none"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 bg-brand-bg border-b border-brand-text/20 shrink-0">
        <div className="flex items-center gap-1.5">
          <Layers size={13} className="text-brand-accent" />
          <span className="font-mono text-[11px] font-black uppercase tracking-wider">
            Layers &amp; Stage
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="w-6 h-6 flex items-center justify-center border border-brand-text/25 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg cursor-pointer transition-colors"
        >
          <X size={12} />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 border-b border-brand-text/20 bg-brand-bg/50 shrink-0">
        {(["layers", "stage"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              soundManager.playClick(0.05);
              setTab(t);
            }}
            className={`py-2 font-mono text-[10.5px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              tab === t
                ? "bg-brand-text text-brand-bg"
                : "text-brand-text/60 hover:text-brand-text"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="p-3 overflow-y-auto flex-1 space-y-3">
        {tab === "layers" && (
          <>
            {/* Layers list */}
            <div className="space-y-1">
              {LAYER_META.map(({ id, label }) => {
                const layer =
                  id === "backdrop"
                    ? config.backdrop
                    : id === "bg"
                    ? config.bgLayer
                    : id === "fg"
                    ? config.fgLayer
                    : config.midLayer;
                const isEnabled = Boolean(layer?.isEnabled);
                const isSelected = activeLayerId === id;

                return (
                  <div
                    key={id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 border transition-colors ${
                      isSelected
                        ? "border-brand-text bg-brand-text text-brand-bg"
                        : "border-brand-text/20 bg-brand-bg/40 hover:border-brand-text/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.05);
                        onSelectLayer(id);
                      }}
                      className="flex-1 text-left font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer"
                    >
                      {label}
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isEnabled}
                      aria-label={`Toggle ${label}`}
                      onClick={() => {
                        soundManager.playToggle(0.08);
                        onToggleLayer(id);
                      }}
                      className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase cursor-pointer transition-colors ${
                        isEnabled
                          ? "bg-brand-accent text-white border-brand-accent"
                          : isSelected
                          ? "bg-transparent text-brand-bg/70 border-brand-bg/40"
                          : "bg-brand-surface text-brand-text/55 border-brand-text/30"
                      }`}
                    >
                      {isEnabled ? "On" : "Off"}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Active layer objects */}
            {activeLayerId !== "backdrop" && activeLayerObj && (
              <div className="pt-2.5 border-t border-brand-text/15 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/60">
                    Objects
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onAddGraphic}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-brand-text/40 hover:bg-brand-text hover:text-brand-bg font-mono text-[9px] font-bold uppercase cursor-pointer transition-colors"
                    >
                      <Plus size={10} />
                      <span>Image</span>
                    </button>
                    <button
                      type="button"
                      onClick={onAddText}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-brand-accent text-brand-accent-ink hover:bg-brand-accent hover:text-white font-mono text-[9px] font-bold uppercase cursor-pointer transition-colors"
                    >
                      <Plus size={10} />
                      <span>Text</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  {activeLayerObj.avatarUrl && (
                    <button
                      type="button"
                      onClick={() => onSelectObject(activeLayerId, "graphic")}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 border text-left font-mono text-[10px] cursor-pointer transition-colors ${
                        activeObjectId === "graphic"
                          ? "border-brand-accent bg-brand-accent/10 text-brand-text font-bold"
                          : "border-brand-text/15 hover:border-brand-text/50"
                      }`}
                    >
                      <ImageIcon size={11} className="text-brand-accent shrink-0" />
                      <span className="truncate">
                        {activeLayerObj.avatarAlt || "Main Graphic"}
                      </span>
                    </button>
                  )}

                  {(activeLayerObj.graphicObjects || []).map((g: GraphicObject, idx: number) => (
                    <div
                      key={g.id}
                      className={`flex items-center gap-1 border transition-colors ${
                        activeObjectId === g.id
                          ? "border-brand-accent bg-brand-accent/10"
                          : "border-brand-text/15 hover:border-brand-text/50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectObject(activeLayerId, g.id)}
                        className="flex-1 flex items-center gap-2 px-2 py-1.5 text-left font-mono text-[10px] min-w-0 cursor-pointer"
                      >
                        <ImageIcon size={11} className="text-brand-text/60 shrink-0" />
                        <span className="truncate">{g.avatarAlt || `Graphic ${idx + 2}`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteObject(activeLayerId, g.id)}
                        aria-label="Delete graphic"
                        className="p-1.5 text-brand-text/40 hover:text-brand-accent cursor-pointer"
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                  ))}

                  {(activeLayerObj.textObjects || []).map((t: TextObject, idx: number) => (
                    <div
                      key={t.id}
                      className={`flex items-center gap-1 border transition-colors ${
                        activeObjectId === t.id
                          ? "border-brand-accent bg-brand-accent/10"
                          : "border-brand-text/15 hover:border-brand-text/50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectObject(activeLayerId, t.id)}
                        className="flex-1 flex items-center gap-2 px-2 py-1.5 text-left font-mono text-[10px] min-w-0 cursor-pointer"
                      >
                        <Type size={11} className="text-brand-text/60 shrink-0" />
                        <span className="truncate">{t.text || `Text ${idx + 1}`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteObject(activeLayerId, t.id)}
                        aria-label="Delete text"
                        className="p-1.5 text-brand-text/40 hover:text-brand-accent cursor-pointer"
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab === "stage" && (
          <div className="space-y-3.5">
            {/* Hero Underlying Screen Toggle */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider">
                  Hero Screen
                </div>
                <p className="text-[10px] text-brand-text/55 leading-tight">
                  Blocks scrolling background text
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.heroUnderlyingScreen !== false}
                onClick={() => {
                  soundManager.playToggle(0.08);
                  onUpdateStage({
                    heroUnderlyingScreen: config.heroUnderlyingScreen === false,
                  });
                }}
                className={`px-2.5 py-1 border border-brand-text font-mono text-[9.5px] font-bold uppercase cursor-pointer transition-colors shrink-0 ${
                  config.heroUnderlyingScreen !== false
                    ? "bg-brand-text text-brand-bg"
                    : "bg-brand-bg text-brand-text/60"
                }`}
              >
                {config.heroUnderlyingScreen !== false ? "On" : "Off"}
              </button>
            </div>

            {/* Frosted Section Opacity */}
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider">
                <span className="text-brand-text/75">Frosted Opacity</span>
                <span className="tabular-nums text-brand-accent-ink">
                  {Math.round((config.sectionScreenOpacity ?? 0.72) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={config.sectionScreenOpacity ?? 0.72}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  document.documentElement.style.setProperty(
                    "--section-screen-opacity",
                    String(val)
                  );
                  onUpdateStage({ sectionScreenOpacity: val });
                }}
                className="w-full accent-brand-accent cursor-pointer"
              />
            </div>

            {/* Grid Dots Opacity */}
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider">
                <span className="text-brand-text/75">Grid Dots</span>
                <span className="tabular-nums text-brand-accent-ink">
                  {Math.round((config.gridOpacity ?? 0.12) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={config.gridOpacity ?? 0.12}
                onChange={(e) => onUpdateStage({ gridOpacity: Number(e.target.value) })}
                className="w-full accent-brand-accent cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateStage({
                    showCanvasBoundingBox: config.showCanvasBoundingBox === false,
                  })
                }
                className={`py-1.5 border font-mono text-[9.5px] font-bold uppercase cursor-pointer ${
                  config.showCanvasBoundingBox !== false
                    ? "bg-brand-text text-brand-bg border-brand-text"
                    : "bg-brand-bg border-brand-text/30 text-brand-text/65"
                }`}
              >
                Grid: {config.showCanvasBoundingBox !== false ? "On" : "Off"}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateStage({
                    canvasOverflowVisible: config.canvasOverflowVisible === false,
                  })
                }
                className={`py-1.5 border font-mono text-[9.5px] font-bold uppercase cursor-pointer ${
                  config.canvasOverflowVisible !== false
                    ? "bg-brand-text text-brand-bg border-brand-text"
                    : "bg-brand-bg border-brand-text/30 text-brand-text/65"
                }`}
              >
                Overflow: {config.canvasOverflowVisible !== false ? "On" : "Off"}
              </button>
            </div>

            {/* Avatar In-Screen Bounding Effect Toggle */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-brand-text/15">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider">
                  Avatar In-Screen Bound
                </div>
                <p className="text-[10px] text-brand-text/55 leading-tight">
                  Screen-clamped corner frame &amp; cursor lock
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.avatarInScreenBounding !== false}
                onClick={() => {
                  soundManager.playToggle(0.08);
                  onUpdateStage({
                    avatarInScreenBounding: config.avatarInScreenBounding === false,
                  });
                }}
                className={`px-2.5 py-1 border border-brand-text font-mono text-[9.5px] font-bold uppercase cursor-pointer transition-colors shrink-0 ${
                  config.avatarInScreenBounding !== false
                    ? "bg-brand-accent text-white border-brand-accent"
                    : "bg-brand-bg text-brand-text/60"
                }`}
              >
                {config.avatarInScreenBounding !== false ? "On" : "Off"}
              </button>
            </div>

            {/* Utilities */}
            <div className="pt-2.5 border-t border-brand-text/15 space-y-1.5">
              <button
                type="button"
                onClick={onReplay}
                className="w-full py-1.5 border border-brand-text/40 hover:bg-brand-text hover:text-brand-bg font-mono text-[10px] font-bold uppercase flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Play size={11} />
                <span>Replay Motion</span>
              </button>

              <button
                type="button"
                onClick={onSummonAssets}
                disabled={isSaving}
                className="w-full py-1.5 border border-brand-accent text-brand-accent-ink hover:bg-brand-accent hover:text-white font-mono text-[10px] font-bold uppercase flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              >
                <Sparkles size={11} />
                <span>Load Repo Graphics</span>
              </button>

              <div className="grid grid-cols-3 gap-1 pt-1">
                <button
                  type="button"
                  onClick={onImportJson}
                  className="py-1.5 border border-brand-text/30 hover:border-brand-text font-mono text-[9px] font-bold uppercase flex items-center justify-center gap-1 cursor-pointer"
                  title="Import JSON config"
                >
                  <Upload size={10} />
                  <span>Import</span>
                </button>
                <button
                  type="button"
                  onClick={onExportJson}
                  className="py-1.5 border border-brand-text/30 hover:border-brand-text font-mono text-[9px] font-bold uppercase flex items-center justify-center gap-1 cursor-pointer"
                  title="Export JSON config"
                >
                  <Download size={10} />
                  <span>Export</span>
                </button>
                <button
                  type="button"
                  onClick={onCopyJson}
                  className="py-1.5 border border-brand-text/30 hover:border-brand-text font-mono text-[9px] font-bold uppercase flex items-center justify-center gap-1 cursor-pointer"
                  title="Copy JSON config"
                >
                  <Copy size={10} />
                  <span>Copy</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onReset}
                disabled={isSaving}
                className="w-full py-1 text-[9.5px] font-mono text-brand-text/55 hover:text-brand-accent uppercase flex items-center justify-center gap-1 cursor-pointer pt-1"
              >
                <RotateCcw size={10} />
                <span>Reset Canvas</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
