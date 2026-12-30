import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  X,
  AlignCenterHorizontal,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Trash2,
  Copy,
  ClipboardPaste,
  Play,
  RefreshCw,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Italic,
  Image as ImageIcon,
  Type,
  Layers,
  Check,
  GripHorizontal,
} from "lucide-react";
import {
  CustomHeroConfig,
  DeviceTarget,
  GraphicObject,
  HeroHoverEffect,
  HeroLayerConfig,
  HeroLayerId,
  HeroTransitionCurve,
  HeroTransitionDirection,
  HeroTransitionSpeed,
  TextObject,
} from "../types";
import {
  ScannedHeroGraphic,
  handleHeroAssetImageError,
} from "../lib/heroService";
import {
  ANIMATION_PAIRINGS,
  CURVE_PRESETS,
  DELAY_QUICK_OPTIONS,
  ENTRANCE_PRESETS,
  IDLE_PRESETS,
  SPEED_PRESETS,
  getHeroBezier,
  getHeroSpeedDurationSeconds,
  sanitizeCustomBezier,
} from "../lib/heroAnimations";
import { soundManager } from "../lib/soundEffects";

type InspectorTab = "position" | "style" | "motion";

const ENTRANCE_GROUPS: Array<"Kinetic" | "Slide" | "Tilt" | "Flicker" | "Reveal"> = [
  "Kinetic",
  "Slide",
  "Tilt",
  "Flicker",
  "Reveal",
];

function CustomBezierPad({
  value,
  onChange,
  onCommit,
}: {
  value: [number, number, number, number];
  onChange: (next: [number, number, number, number]) => void;
  onCommit?: () => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef<1 | 2 | null>(null);
  const [x1, y1, x2, y2] = sanitizeCustomBezier(value);

  const toClientBezier = useCallback(
    (clientX: number, clientY: number): [number, number] | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const vbX = -10 + ((clientX - rect.left) / rect.width) * 120;
      const vbY = -50 + ((clientY - rect.top) / rect.height) * 200;
      const nx = Math.round(Math.max(0, Math.min(1, vbX / 100)) * 100) / 100;
      const ny = Math.round(Math.max(-0.5, Math.min(1.5, (100 - vbY) / 100)) * 100) / 100;
      return [nx, ny];
    },
    []
  );

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const handle = draggingRef.current;
    if (!handle) return;
    const pt = toClientBezier(e.clientX, e.clientY);
    if (!pt) return;
    if (handle === 1) {
      onChange([pt[0], pt[1], x2, y2]);
    } else {
      onChange([x1, y1, pt[0], pt[1]]);
    }
  };

  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    onCommit?.();
  };

  const cx1 = x1 * 100;
  const cy1 = (1 - y1) * 100;
  const cx2 = x2 * 100;
  const cy2 = (1 - y2) * 100;

  return (
    <div className="p-2 border border-brand-text/25 bg-brand-bg/70 space-y-2">
      <svg
        ref={svgRef}
        viewBox="-10 -50 120 200"
        className="w-full h-[116px] bg-brand-bg border border-brand-text/20 touch-none select-none cursor-crosshair"
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <rect
          x="0"
          y="0"
          width="100"
          height="100"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="0.9"
          strokeDasharray="3 3"
        />
        <line
          x1="0"
          y1="100"
          x2="100"
          y2="0"
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="0.8"
          strokeDasharray="2 2"
        />
        <line x1="0" y1="100" x2={cx1} y2={cy1} stroke="#ff4500" strokeOpacity="0.7" strokeWidth="1.2" />
        <line x1="100" y1="0" x2={cx2} y2={cy2} stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.2" />
        <path
          d={`M 0 100 C ${cx1} ${cy1}, ${cx2} ${cy2}, 100 0`}
          fill="none"
          stroke="#ff4500"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="0" cy="100" r="2.6" fill="currentColor" fillOpacity="0.5" />
        <circle cx="100" cy="0" r="2.6" fill="currentColor" fillOpacity="0.5" />
        <circle
          cx={cx1}
          cy={cy1}
          r="6"
          fill="#ff4500"
          stroke="#ffffff"
          strokeWidth="1.5"
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            e.stopPropagation();
            draggingRef.current = 1;
            svgRef.current?.setPointerCapture(e.pointerId);
          }}
        />
        <circle
          cx={cx2}
          cy={cy2}
          r="6"
          fill="var(--color-ink)"
          stroke="#ffffff"
          strokeWidth="1.5"
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            e.stopPropagation();
            draggingRef.current = 2;
            svgRef.current?.setPointerCapture(e.pointerId);
          }}
        />
      </svg>

      <div className="grid grid-cols-2 gap-x-2.5 gap-y-1.5 font-mono text-[8.5px]">
        {(
          [
            { label: "P1 X1", idx: 0, min: 0, max: 1 },
            { label: "P1 Y1", idx: 1, min: -0.8, max: 1.8 },
            { label: "P2 X2", idx: 2, min: 0, max: 1 },
            { label: "P2 Y2", idx: 3, min: -0.8, max: 1.8 },
          ] as const
        ).map((ctrl) => (
          <div key={ctrl.label} className="space-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-brand-text/65 font-bold">{ctrl.label}</span>
              <span className="tabular-nums text-brand-accent-ink font-bold">
                {value[ctrl.idx].toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={ctrl.min}
              max={ctrl.max}
              step={0.01}
              value={value[ctrl.idx]}
              onChange={(e) => {
                const copy: [number, number, number, number] = [x1, y1, x2, y2];
                copy[ctrl.idx] = Number(e.target.value);
                onChange(copy);
              }}
              aria-label={ctrl.label}
              className="w-full accent-brand-accent cursor-pointer"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface HeroObjectTooltipProps {
  isOpen: boolean;
  anchorRect: DOMRect | null;
  activeLayerId: HeroLayerId;
  activeObjectId: string;
  deviceMode: "desktop" | "mobile";
  currentLayer: any;
  isMainGraphic: boolean;
  isGraphicSelected: boolean;
  selectedSecondaryGraphic?: GraphicObject;
  selectedTextObject?: TextObject;
  currentGraphicEntity: any;
  codeGraphics: ScannedHeroGraphic[];
  isScanningCode: boolean;
  onRefreshCodeGraphics: () => void;
  nudgeStep: number;
  onNudgeStepChange: (step: number) => void;
  onNudge: (dx: number, dy: number) => void;
  onCenterVisually: () => void;
  isAligningVisual?: boolean;
  onUpdateObject: (updates: Record<string, any>) => void;
  onUpdateLayer: (updates: Partial<HeroLayerConfig>) => void;
  onUpdateBackdrop: (updates: Partial<NonNullable<CustomHeroConfig["backdrop"]>>) => void;
  onDeleteObject?: () => void;
  onCopyParams: () => void;
  hasClipboard: boolean;
  onPasteToAll: () => void;
  onReplay: () => void;
  onClose: () => void;
  getVal: (key: string, fallback: any) => any;
  avatarInScreenBounding?: boolean;
  onToggleAvatarInScreenBounding?: () => void;
}

export default function HeroObjectTooltip({
  isOpen,
  anchorRect,
  activeLayerId,
  activeObjectId,
  deviceMode,
  currentLayer,
  isMainGraphic,
  isGraphicSelected,
  selectedSecondaryGraphic,
  selectedTextObject,
  currentGraphicEntity,
  codeGraphics,
  isScanningCode,
  onRefreshCodeGraphics,
  nudgeStep,
  onNudgeStepChange,
  onNudge,
  onCenterVisually,
  isAligningVisual = false,
  onUpdateObject,
  onUpdateLayer,
  onUpdateBackdrop,
  onDeleteObject,
  onCopyParams,
  hasClipboard,
  onPasteToAll,
  onReplay,
  onClose,
  getVal,
  avatarInScreenBounding = true,
  onToggleAvatarInScreenBounding,
}: HeroObjectTooltipProps) {
  const [tab, setTab] = useState<InspectorTab>(
    activeLayerId === "backdrop" ? "style" : "position"
  );
  const [copiedFlash, setCopiedFlash] = useState(false);
  const [customDragPos, setCustomDragPos] = useState<{ left: number; top: number } | null>(null);
  const [dragState, setDragState] = useState<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
  } | null>(null);
  const [computedStyle, setComputedStyle] = useState<React.CSSProperties | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const isMobileMode = deviceMode === "mobile";
  const isBackdrop = activeLayerId === "backdrop";

  // Reset custom drag offset whenever the user selects a different object
  useEffect(() => {
    setCustomDragPos(null);
    if (isBackdrop) setTab("style");
    else if (tab === "style" && isBackdrop) setTab("position");
  }, [activeLayerId, activeObjectId, isBackdrop]);

  // Compute smart viewport-clamped anchor position
  const updatePosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;

    // Compact bottom sheet on small phones
    if (vw < 640) {
      setComputedStyle({
        position: "fixed",
        left: margin,
        right: margin,
        bottom: margin,
        maxHeight: Math.min(440, Math.round(vh * 0.56)),
      });
      return;
    }

    const panelW = 304;
    const maxH = Math.min(540, vh - margin * 2 - 56);

    if (customDragPos) {
      const clampedLeft = Math.min(Math.max(margin, customDragPos.left), vw - panelW - margin);
      const clampedTop = Math.min(Math.max(margin, customDragPos.top), vh - 120);
      setComputedStyle({
        position: "fixed",
        left: clampedLeft,
        top: clampedTop,
        width: panelW,
        maxHeight: vh - clampedTop - margin,
      });
      return;
    }

    const gap = 16;
    let left = vw - panelW - 20;
    let top = 76;

    if (anchorRect && anchorRect.width > 0 && anchorRect.height > 0) {
      const spaceRight = vw - anchorRect.right - gap - margin;
      const spaceLeft = anchorRect.left - gap - margin;

      if (spaceRight >= panelW) {
        left = anchorRect.right + gap;
      } else if (spaceLeft >= panelW) {
        left = anchorRect.left - gap - panelW;
      } else {
        // Object spans most of the viewport: dock cleanly to right edge without obscuring center
        left = vw - panelW - 16;
      }

      const desiredTop = anchorRect.top + Math.min(24, anchorRect.height * 0.15);
      top = Math.min(Math.max(68, desiredTop), Math.max(68, vh - Math.min(maxH, 420) - margin));
    }

    setComputedStyle({
      position: "fixed",
      left: Math.min(Math.max(margin, left), vw - panelW - margin),
      top,
      width: panelW,
      maxHeight: Math.max(240, vh - top - margin),
    });
  }, [anchorRect, customDragPos]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [isOpen, updatePosition]);

  // Header drag to reposition the tooltip anywhere on desktop
  useEffect(() => {
    if (!dragState) return;
    const onMove = (e: MouseEvent) => {
      setCustomDragPos({
        left: dragState.origLeft + (e.clientX - dragState.startX),
        top: dragState.origTop + (e.clientY - dragState.startY),
      });
    };
    const onUp = () => setDragState(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [dragState]);

  // Esc key closes tooltip
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !computedStyle || typeof document === "undefined") return null;

  const isMobileOverride = Boolean(isMobileMode && getVal("mobileEnabled", false));
  const curPosX = isMobileMode ? getVal("mobilePosX", getVal("posX", 50)) : getVal("posX", 50);
  const curPosY = isMobileMode ? getVal("mobilePosY", getVal("posY", 50)) : getVal("posY", 50);
  const curSize = isMobileMode ? getVal("mobileSize", getVal("size", 180)) : getVal("size", 180);
  const curFontSize = isMobileMode
    ? getVal("mobileFontSize", getVal("fontSize", 64))
    : getVal("fontSize", 64);
  const curRotation = isMobileMode
    ? getVal("mobileRotation", getVal("rotation", 0))
    : getVal("rotation", 0);
  const curOpacity = getVal("opacity", 1);
  const curStickBottom = Boolean(
    isMobileMode
      ? getVal("mobileStickToBottom", getVal("stickToBottom", false))
      : getVal("stickToBottom", false)
  );
  const curStickOffset = Number(
    isMobileMode
      ? getVal("mobileStickToBottomOffset", getVal("stickToBottomOffset", 0))
      : getVal("stickToBottomOffset", 0)
  );
  const curLineHeight = Number(
    isMobileMode
      ? getVal("mobileLineHeight", getVal("lineHeight", 1.1))
      : getVal("lineHeight", 1.1)
  );
  const curLetterSpacing = Number(
    isMobileMode
      ? getVal("mobileLetterSpacing", getVal("letterSpacing", 0))
      : getVal("letterSpacing", 0)
  );
  const isVisuallyCentered = Boolean(
    isMobileMode
      ? getVal(
          "mobileVisualCenterX",
          activeLayerId === "mid" && isGraphicSelected
            ? getVal("visualCenterX", false)
            : isMobileOverride
              ? false
              : getVal("visualCenterX", false)
        )
      : getVal("visualCenterX", false)
  );
  const visualOffsetPx = Number(
    isMobileMode
      ? getVal(
          "mobileVisualCenterOffsetPx",
          activeLayerId === "mid" && isGraphicSelected
            ? getVal("visualCenterOffsetPx", 0)
            : isMobileOverride
              ? 0
              : getVal("visualCenterOffsetPx", 0)
        )
      : getVal("visualCenterOffsetPx", 0)
  );
  const currentTarget: DeviceTarget = getVal("deviceTarget", "both") || "both";

  const objectTitle = isBackdrop
    ? "Backdrop"
    : selectedTextObject
    ? "Text"
    : isMainGraphic
    ? activeLayerId === "mid"
      ? "Main Avatar"
      : "Main Graphic"
    : selectedSecondaryGraphic?.avatarAlt || "Graphic";

  const layerLabel =
    activeLayerId === "backdrop"
      ? "Backdrop"
      : activeLayerId === "bg"
      ? "Background"
      : activeLayerId === "mid"
      ? "Avatar"
      : "Foreground";

  const isMobileAvatarAutoCentered = Boolean(
    isMobileMode && activeLayerId === "mid" && isGraphicSelected && !isMobileOverride
  );

  const handleHeaderDragStart = (e: React.MouseEvent<HTMLDivElement>) => {
    if (window.innerWidth < 640) return;
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragState({
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
    });
  };

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={`${objectTitle} Inspector`}
      data-hero-tooltip="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={computedStyle}
      className="z-[220] flex flex-col bg-brand-surface border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)] text-brand-text overflow-hidden box-border select-none"
    >
      {/* Compact Header (draggable on desktop) */}
      <div
        onMouseDown={handleHeaderDragStart}
        className="flex items-center justify-between gap-2 px-3 py-2.5 bg-brand-bg border-b border-brand-text/20 shrink-0 cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-2 min-w-0">
          {selectedTextObject ? (
            <Type size={13} className="text-brand-accent shrink-0" />
          ) : isBackdrop ? (
            <Layers size={13} className="text-brand-accent shrink-0" />
          ) : (
            <ImageIcon size={13} className="text-brand-accent shrink-0" />
          )}
          <div className="min-w-0 flex items-baseline gap-1.5">
            <span className="text-[12px] font-bold tracking-tight truncate">
              {objectTitle}
            </span>
            <span className="text-[10px] font-mono text-brand-text/50 shrink-0">
              {layerLabel}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <GripHorizontal size={13} className="hidden sm:block text-brand-text/30 mr-0.5" aria-hidden="true" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="w-7 h-7 flex items-center justify-center border border-brand-text/25 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Segmented Tabs (Hidden for Backdrop since it only has Style) */}
      {!isBackdrop && (
        <div className="grid grid-cols-3 border-b border-brand-text/20 bg-brand-bg/50 shrink-0">
          {(["position", "style", "motion"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                soundManager.playClick(0.05);
                setTab(t);
              }}
              className={`py-2 text-[11px] font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                tab === t
                  ? "bg-brand-text text-brand-bg"
                  : "text-brand-text/60 hover:text-brand-text hover:bg-brand-text/5"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      <div className="p-3.5 overflow-y-auto flex-1 space-y-4 text-[11px]">
        {/* BACKDROP CONTROLS */}
        {isBackdrop && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-brand-text/70">
                Visible
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(currentLayer?.isEnabled)}
                onClick={() => {
                  soundManager.playToggle(0.08);
                  onUpdateBackdrop({ isEnabled: !currentLayer?.isEnabled });
                }}
                className={`px-2.5 py-1 border border-brand-text font-mono text-[10px] font-bold uppercase cursor-pointer transition-colors ${
                  currentLayer?.isEnabled
                    ? "bg-brand-accent text-white border-brand-accent"
                    : "bg-brand-bg text-brand-text/60"
                }`}
              >
                {currentLayer?.isEnabled ? "On" : "Off"}
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider">
                <span className="text-brand-text/70">Opacity</span>
                <span className="tabular-nums text-brand-accent-ink">
                  {Math.round((currentLayer?.opacity ?? 1) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={currentLayer?.opacity ?? 1}
                onChange={(e) => onUpdateBackdrop({ opacity: Number(e.target.value) })}
                className="w-full accent-brand-accent cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-mono text-[10px] font-bold uppercase tracking-wider text-brand-text/70 block">
                Image Path
              </label>
              <input
                type="text"
                value={currentLayer?.imageUrl || ""}
                onChange={(e) => onUpdateBackdrop({ imageUrl: e.target.value })}
                placeholder="/assets/hero/backdrop/..."
                className="w-full bg-brand-bg border border-brand-text/35 focus:border-brand-accent px-2.5 py-1.5 font-mono text-[10px] outline-none"
              />
            </div>
          </div>
        )}

        {/* TAB 1: POSITION */}
        {!isBackdrop && tab === "position" && (
          <div className="space-y-4">
            {/* Active Transform Device Scope Indicator */}
            <div className="flex items-center justify-between px-2.5 py-1.5 border border-brand-text/20 bg-brand-bg font-mono text-[9.5px] uppercase tracking-wider">
              <span className="text-brand-text/65 font-bold">Editing Transform</span>
              <span
                className={`font-black px-1.5 py-0.5 ${
                  isMobileMode
                    ? "bg-brand-accent text-white"
                    : "bg-brand-text text-brand-bg"
                }`}
              >
                {isMobileMode ? (isMobileOverride ? "Mobile (Custom)" : "Mobile") : "PC / Desktop"}
              </span>
            </div>

            {/* Hero Feature: Adaptive Visual Center Alignment */}
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onCenterVisually}
                disabled={isAligningVisual}
                className={`w-full py-2.5 px-3 border-2 border-brand-text font-mono text-[10.5px] font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                  isVisuallyCentered
                    ? "bg-brand-accent text-white shadow-[2px_2px_0px_var(--color-ink)]"
                    : "bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white shadow-[2px_2px_0px_var(--color-ink)]"
                }`}
                title="Aligns visible edges equidistant from left and right screen sides (accounts for transparent padding and rotation)"
              >
                <AlignCenterHorizontal size={14} aria-hidden="true" />
                <span>
                  {isAligningVisual
                    ? "Measuring..."
                    : isVisuallyCentered
                    ? "Visually Centered"
                    : "Center Visually"}
                </span>
              </button>
              {isVisuallyCentered && (
                <p className="font-mono text-[9.5px] text-brand-text/60 text-center tabular-nums">
                  Balanced from both edges
                  {Math.abs(visualOffsetPx) >= 0.5
                    ? ` · ${visualOffsetPx > 0 ? "+" : ""}${visualOffsetPx}px optical shift`
                    : " · exact"}
                </p>
              )}
              {isMobileAvatarAutoCentered && (
                <p className="font-mono text-[9.5px] text-brand-accent-ink leading-snug">
                  Enable Separate Mobile Layout below (or drag/adjust) to unlock mobile positioning for the avatar.
                </p>
              )}
            </div>

            {/* Scale / Font Size */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider">
                <span className="text-brand-text/70">
                  {isGraphicSelected ? "Size" : "Font Size"}
                </span>
                <span className="tabular-nums text-brand-accent-ink">
                  {isGraphicSelected ? `${Math.round(curSize)}px` : `${Math.round(curFontSize)}px`}
                </span>
              </div>
              <input
                type="range"
                min={isGraphicSelected ? (isMobileMode ? 30 : 40) : isMobileMode ? 10 : 12}
                max={isGraphicSelected ? 2000 : isMobileMode ? 140 : 400}
                step={isGraphicSelected ? 5 : 2}
                value={isGraphicSelected ? curSize : curFontSize}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (isMobileMode) {
                    onUpdateObject(
                      isGraphicSelected
                        ? { mobileEnabled: true, mobileSize: val }
                        : { mobileEnabled: true, mobileFontSize: val }
                    );
                  } else {
                    onUpdateObject(isGraphicSelected ? { size: val } : { fontSize: val });
                  }
                }}
                className="w-full accent-brand-accent cursor-pointer"
              />
            </div>

            {/* Rotation */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider">
                <span className="text-brand-text/70">Rotation</span>
                <div className="flex items-center gap-2">
                  {curRotation !== 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateObject(
                          isMobileMode
                            ? { mobileEnabled: true, mobileRotation: 0 }
                            : { rotation: 0 }
                        )
                      }
                      className="text-[9px] text-brand-text/50 hover:text-brand-text cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                  <span className="tabular-nums text-brand-accent-ink">{curRotation}°</span>
                </div>
              </div>
              <input
                type="range"
                min={-45}
                max={45}
                step={1}
                value={curRotation}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateObject(
                    isMobileMode
                      ? { mobileEnabled: true, mobileRotation: val }
                      : { rotation: val }
                  );
                }}
                className="w-full accent-brand-accent cursor-pointer"
              />
            </div>

            {/* Opacity */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider">
                <span className="text-brand-text/70">Opacity</span>
                <span className="tabular-nums text-brand-accent-ink">
                  {Math.round(curOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={curOpacity}
                onChange={(e) => onUpdateObject({ opacity: Number(e.target.value) })}
                className="w-full accent-brand-accent cursor-pointer"
              />
            </div>

            {/* Fine Nudge */}
            {!isMobileAvatarAutoCentered && (
              <div className="pt-2 border-t border-brand-text/15 space-y-2">
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-brand-text/70">
                    Nudge
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-brand-text/60">
                      X {isVisuallyCentered ? "AUTO" : `${Math.round(curPosX * 10) / 10}%`} · B{" "}
                      {curStickBottom
                        ? `${curStickOffset}px`
                        : `${Math.round((100 - curPosY) * 10) / 10}%`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNudgeStepChange(nudgeStep === 1 ? 5 : 1)}
                      className="px-1.5 py-0.5 border border-brand-text/30 hover:border-brand-text text-[9px] font-bold tabular-nums cursor-pointer"
                      title="Toggle nudge step"
                    >
                      {nudgeStep}%
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onNudge(-1, 0)}
                    aria-label="Nudge left"
                    className="py-1.5 border border-brand-text/35 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ArrowLeft size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNudge(1, 0)}
                    aria-label="Nudge right"
                    className="py-1.5 border border-brand-text/35 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ArrowRight size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNudge(0, -1)}
                    aria-label="Nudge up"
                    className="py-1.5 border border-brand-text/35 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNudge(0, 1)}
                    aria-label="Nudge down"
                    className="py-1.5 border border-brand-text/35 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
              </div>
            )}

            {/* Bottom Anchor */}
            <div className="pt-2 border-t border-brand-text/15 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-brand-text/70">
                  Stick to Bottom
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={curStickBottom}
                  onClick={() => {
                    soundManager.playToggle(0.08);
                    if (isMobileMode) {
                      onUpdateObject({
                        mobileEnabled: true,
                        mobileStickToBottom: !curStickBottom,
                      });
                    } else {
                      onUpdateObject({ stickToBottom: !curStickBottom });
                    }
                  }}
                  className={`px-2.5 py-0.5 border border-brand-text font-mono text-[9.5px] font-bold uppercase cursor-pointer transition-colors ${
                    curStickBottom
                      ? "bg-brand-text text-brand-bg"
                      : "bg-brand-bg text-brand-text/60"
                  }`}
                >
                  {curStickBottom ? "On" : "Off"}
                </button>
              </div>

              {curStickBottom && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-mono text-[9.5px]">
                    <span className="text-brand-text/60">Bottom Offset</span>
                    <span className="tabular-nums text-brand-accent-ink">{curStickOffset}px</span>
                  </div>
                  <input
                    type="range"
                    min={-150}
                    max={500}
                    step={2}
                    value={curStickOffset}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateObject(
                        isMobileMode
                          ? { mobileEnabled: true, mobileStickToBottomOffset: val }
                          : { stickToBottomOffset: val }
                      );
                    }}
                    className="w-full accent-brand-accent cursor-pointer"
                  />
                </div>
              )}

              {activeLayerId === "mid" && isGraphicSelected && onToggleAvatarInScreenBounding && (
                <div className="pt-2 border-t border-brand-text/15 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-brand-text/70 block">
                      In-Screen Bounding
                    </span>
                    <span className="font-mono text-[8.5px] text-brand-text/50 block leading-tight">
                      Locks avatar size within side screen bounds
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={avatarInScreenBounding}
                    onClick={() => {
                      soundManager.playToggle(0.08);
                      onToggleAvatarInScreenBounding();
                    }}
                    className={`px-2.5 py-0.5 border border-brand-text font-mono text-[9.5px] font-bold uppercase cursor-pointer transition-colors shrink-0 ${
                      avatarInScreenBounding
                        ? "bg-brand-accent text-white border-brand-accent"
                        : "bg-brand-bg text-brand-text/60"
                    }`}
                  >
                    {avatarInScreenBounding ? "On" : "Off"}
                  </button>
                </div>
              )}
            </div>

            {/* Device Scope & Mobile Override */}
            <div className="pt-2 border-t border-brand-text/15 space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="font-bold uppercase tracking-wider text-brand-text/70">
                  Show On
                </span>
                <div className="flex border border-brand-text/40">
                  {(["both", "desktop", "mobile"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.05);
                        onUpdateObject({ deviceTarget: mode });
                      }}
                      className={`px-2 py-0.5 text-[9px] font-bold uppercase cursor-pointer transition-colors ${
                        currentTarget === mode
                          ? "bg-brand-text text-brand-bg"
                          : "text-brand-text/60 hover:text-brand-text"
                      }`}
                    >
                      {mode === "both" ? "All" : mode === "desktop" ? "PC" : "Mobile"}
                    </button>
                  ))}
                </div>
              </div>

              {isMobileMode && (
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-brand-text/70">
                    Separate Mobile Layout
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isMobileOverride}
                    onClick={() => {
                      soundManager.playToggle(0.08);
                      if (!isMobileOverride) {
                        onUpdateObject({
                          mobileEnabled: true,
                          mobilePosX: getVal("mobilePosX", getVal("posX", 50)),
                          mobilePosY: getVal("mobilePosY", getVal("posY", 50)),
                          mobileRotation: getVal("mobileRotation", getVal("rotation", 0)),
                          mobileStickToBottom: getVal(
                            "mobileStickToBottom",
                            getVal("stickToBottom", false)
                          ),
                          mobileStickToBottomOffset: getVal(
                            "mobileStickToBottomOffset",
                            getVal("stickToBottomOffset", 0)
                          ),
                          ...(isGraphicSelected
                            ? {
                                mobileSize: getVal(
                                  "mobileSize",
                                  Math.min(getVal("size", 180), 300)
                                ),
                              }
                            : {
                                mobileFontSize: getVal(
                                  "mobileFontSize",
                                  Math.min(getVal("fontSize", 64), 40)
                                ),
                                mobileLineHeight: getVal(
                                  "mobileLineHeight",
                                  getVal("lineHeight", 1.1)
                                ),
                                mobileLetterSpacing: getVal(
                                  "mobileLetterSpacing",
                                  getVal("letterSpacing", 0)
                                ),
                              }),
                        });
                      } else {
                        onUpdateObject({ mobileEnabled: false });
                      }
                    }}
                    className={`px-2.5 py-0.5 border border-brand-text font-mono text-[9.5px] font-bold uppercase cursor-pointer transition-colors ${
                      isMobileOverride
                        ? "bg-brand-accent text-white border-brand-accent"
                        : "bg-brand-bg text-brand-text/60"
                    }`}
                  >
                    {isMobileOverride ? "Custom" : "Inherit"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: STYLE */}
        {!isBackdrop && tab === "style" && isGraphicSelected && (
          <div className="space-y-3.5">
            {/* Current preview + URL */}
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-brand-bg border border-brand-text/30 shrink-0 overflow-hidden flex items-center justify-center p-1">
                {currentGraphicEntity?.avatarUrl ? (
                  <img
                    src={currentGraphicEntity.avatarUrl}
                    alt=""
                    onError={handleHeroAssetImageError}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-[9px] font-mono text-brand-text/40">—</span>
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <label className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65 block">
                  Asset Path
                </label>
                <input
                  type="text"
                  value={currentGraphicEntity?.avatarUrl || ""}
                  onChange={(e) => onUpdateObject({ avatarUrl: e.target.value })}
                  placeholder="/assets/hero/..."
                  className="w-full bg-brand-bg border border-brand-text/35 focus:border-brand-accent px-2 py-1 font-mono text-[10px] outline-none"
                />
              </div>
            </div>

            {/* Frame switches */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateObject({ border: !getVal("border", false) })}
                className={`py-1.5 border border-brand-text/40 font-mono text-[10px] font-bold uppercase cursor-pointer transition-colors ${
                  getVal("border", false)
                    ? "bg-brand-text text-brand-bg border-brand-text"
                    : "bg-brand-bg text-brand-text/70 hover:text-brand-text"
                }`}
              >
                Border: {getVal("border", false) ? "On" : "Off"}
              </button>
              <button
                type="button"
                onClick={() => onUpdateObject({ shadow: !getVal("shadow", false) })}
                className={`py-1.5 border border-brand-text/40 font-mono text-[10px] font-bold uppercase cursor-pointer transition-colors ${
                  getVal("shadow", false)
                    ? "bg-brand-text text-brand-bg border-brand-text"
                    : "bg-brand-bg text-brand-text/70 hover:text-brand-text"
                }`}
              >
                Shadow: {getVal("shadow", false) ? "On" : "Off"}
              </button>
            </div>

            {/* Optional Caption */}
            <div className="space-y-1.5 pt-2 border-t border-brand-text/15">
              <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65 block">
                Caption
              </span>
              <input
                type="text"
                value={getVal("captionTitle", "")}
                onChange={(e) => onUpdateObject({ captionTitle: e.target.value })}
                placeholder="Title (optional)"
                className="w-full bg-brand-bg border border-brand-text/30 focus:border-brand-accent px-2 py-1 font-mono text-[10px] outline-none"
              />
              <input
                type="text"
                value={getVal("captionSubtitle", "")}
                onChange={(e) => onUpdateObject({ captionSubtitle: e.target.value })}
                placeholder="Subtitle (optional)"
                className="w-full bg-brand-bg border border-brand-text/30 focus:border-brand-accent px-2 py-1 font-mono text-[10px] outline-none"
              />
            </div>

            {/* Quick Asset Picker */}
            <div className="space-y-2 pt-2 border-t border-brand-text/15">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65">
                  Assets ({codeGraphics.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.06);
                    onRefreshCodeGraphics();
                  }}
                  disabled={isScanningCode}
                  className="inline-flex items-center gap-1 font-mono text-[9px] text-brand-text/60 hover:text-brand-text cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={10} className={isScanningCode ? "animate-spin" : ""} />
                  <span>Rescan</span>
                </button>
              </div>
              {codeGraphics.length === 0 ? (
                <p className="font-mono text-[9.5px] text-brand-text/50 py-2 text-center border border-dashed border-brand-text/20">
                  No graphics found in /assets/hero
                </p>
              ) : (
                <div className="grid grid-cols-4 gap-1.5 max-h-[140px] overflow-y-auto pr-0.5">
                  {codeGraphics.map((item) => {
                    const url = item.avatarUrl || item.assetPath;
                    const isSelected = currentGraphicEntity?.avatarUrl === url;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.06);
                          onUpdateObject({
                            avatarUrl: url,
                            avatarAlt: item.name,
                            assetPath: item.assetPath,
                            serialNumber: item.serialNumber,
                          });
                        }}
                        title={item.name}
                        className={`aspect-square p-1 border overflow-hidden bg-brand-bg cursor-pointer transition-all ${
                          isSelected
                            ? "border-2 border-brand-accent"
                            : "border-brand-text/25 hover:border-brand-text"
                        }`}
                      >
                        <img
                          src={url}
                          alt={item.name}
                          onError={handleHeroAssetImageError}
                          className="w-full h-full object-contain"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {!isBackdrop && tab === "style" && selectedTextObject && (
          <div className="space-y-3.5">
            <div className="space-y-1">
              <label className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65 block">
                Text
              </label>
              <textarea
                rows={2}
                value={selectedTextObject.text}
                onChange={(e) => onUpdateObject({ text: e.target.value })}
                className="w-full bg-brand-bg border border-brand-text/35 focus:border-brand-accent px-2.5 py-1.5 font-mono text-[11px] font-bold outline-none resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65 block">
                  Color
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={selectedTextObject.color || "#050505"}
                    onChange={(e) => onUpdateObject({ color: e.target.value })}
                    className="w-7 h-7 bg-transparent border border-brand-text/30 p-0 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={selectedTextObject.color || "#050505"}
                    onChange={(e) => onUpdateObject({ color: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-text/30 px-1.5 py-1 font-mono text-[10px] outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65 block">
                  Align
                </span>
                <div className="grid grid-cols-3 border border-brand-text/35 h-[30px]">
                  {(["left", "center", "right"] as const).map((align) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() => onUpdateObject({ textAlign: align })}
                      className={`flex items-center justify-center cursor-pointer transition-colors ${
                        (selectedTextObject.textAlign || "center") === align
                          ? "bg-brand-text text-brand-bg"
                          : "text-brand-text/60 hover:text-brand-text"
                      }`}
                    >
                      {align === "left" && <AlignLeft size={12} />}
                      {align === "center" && <AlignCenter size={12} />}
                      {align === "right" && <AlignRight size={12} />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65 block">
                  Weight
                </span>
                <select
                  value={selectedTextObject.fontWeight || 900}
                  onChange={(e) => onUpdateObject({ fontWeight: Number(e.target.value) })}
                  className="w-full bg-brand-bg border border-brand-text/35 px-1.5 py-1 font-mono text-[10px] outline-none"
                >
                  <option value={300}>Light (300)</option>
                  <option value={400}>Regular</option>
                  <option value={500}>Medium</option>
                  <option value={600}>SemiBold</option>
                  <option value={700}>Bold</option>
                  <option value={800}>Extra Bold</option>
                  <option value={900}>Black</option>
                </select>
              </div>
              <div className="space-y-1">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65 block">
                  Case
                </span>
                <select
                  value={selectedTextObject.textTransform || "none"}
                  onChange={(e) => onUpdateObject({ textTransform: e.target.value })}
                  className="w-full bg-brand-bg border border-brand-text/35 px-1.5 py-1 font-mono text-[10px] outline-none"
                >
                  <option value="none">Normal</option>
                  <option value="uppercase">Upper</option>
                  <option value="lowercase">Lower</option>
                  <option value="capitalize">Title</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between font-mono text-[9.5px]">
                  <span className="text-brand-text/65 uppercase">
                    Line Height {isMobileMode ? "(M)" : "(PC)"}
                  </span>
                  <span className="tabular-nums text-brand-accent-ink">
                    {curLineHeight}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2.6}
                  step={0.05}
                  value={curLineHeight}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onUpdateObject(
                      isMobileMode
                        ? { mobileEnabled: true, mobileLineHeight: val }
                        : { lineHeight: val }
                    );
                  }}
                  className="w-full accent-brand-accent cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between font-mono text-[9.5px]">
                  <span className="text-brand-text/65 uppercase">
                    Tracking {isMobileMode ? "(M)" : "(PC)"}
                  </span>
                  <span className="tabular-nums text-brand-accent-ink">
                    {curLetterSpacing}px
                  </span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={36}
                  step={1}
                  value={curLetterSpacing}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onUpdateObject(
                      isMobileMode
                        ? { mobileEnabled: true, mobileLetterSpacing: val }
                        : { letterSpacing: val }
                    );
                  }}
                  className="w-full accent-brand-accent cursor-pointer"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onUpdateObject({ italic: !selectedTextObject.italic })}
              className={`w-full py-1.5 border border-brand-text/40 font-mono text-[10px] font-bold uppercase flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                selectedTextObject.italic
                  ? "bg-brand-text text-brand-bg border-brand-text"
                  : "bg-brand-bg text-brand-text/70 hover:text-brand-text"
              }`}
            >
              <Italic size={11} />
              <span>Italic</span>
            </button>
          </div>
        )}

        {/* TAB 3: MOTION */}
        {!isBackdrop && tab === "motion" && (
          <div className="space-y-4">
            {/* Entrance Presets (Grouped) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65">
                  Entrance ({ENTRANCE_PRESETS.length})
                </span>
                <span className="font-mono text-[9px] font-bold uppercase text-brand-accent-ink">
                  {ENTRANCE_PRESETS.find(
                    (p) => p.id === getVal("transitionDirection", "fade")
                  )?.label || "Fade"}
                </span>
              </div>

              <div className="space-y-2.5 max-h-[245px] overflow-y-auto pr-0.5">
                {ENTRANCE_GROUPS.map((group) => (
                  <div key={group} className="space-y-1">
                    <span className="block font-mono text-[8.5px] uppercase tracking-widest text-brand-text/45">
                      {group}
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {ENTRANCE_PRESETS.filter((p) => p.group === group).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            soundManager.playClick(0.05);
                            onUpdateObject({ transitionDirection: opt.id });
                            window.setTimeout(() => onReplay(), 20);
                          }}
                          className={`py-1.5 px-1 border font-mono text-[9px] font-bold uppercase cursor-pointer transition-colors truncate ${
                            getVal("transitionDirection", "fade") === opt.id
                              ? "bg-brand-text text-brand-bg border-brand-text"
                              : "bg-brand-bg border-brand-text/30 text-brand-text/75 hover:text-brand-text hover:border-brand-text"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Animation Pairing (Quick Combos + Custom 2nd Animation) */}
            {(() => {
              const primaryDir = getVal("transitionDirection", "fade") as HeroTransitionDirection;
              const secondaryDir = getVal(
                "secondaryTransitionDirection",
                undefined
              ) as HeroTransitionDirection | undefined;
              const pairingOptions = ANIMATION_PAIRINGS.filter((p) =>
                selectedTextObject ? true : !p.textOnly
              );

              return (
                <div className="pt-2 border-t border-brand-text/15 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65">
                      Animation Pairing
                    </span>
                    {secondaryDir && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick(0.05);
                            onUpdateObject({
                              transitionDirection: secondaryDir,
                              secondaryTransitionDirection: primaryDir,
                            });
                            window.setTimeout(() => onReplay(), 20);
                          }}
                          className="px-1.5 py-0.5 border border-brand-text/30 font-mono text-[8px] font-bold uppercase text-brand-text/75 hover:text-brand-text cursor-pointer"
                          title="Swap primary and paired animation"
                        >
                          Swap
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick(0.04);
                            onUpdateObject({ secondaryTransitionDirection: undefined });
                            window.setTimeout(() => onReplay(), 20);
                          }}
                          className="px-1.5 py-0.5 border border-brand-text/30 font-mono text-[8px] font-bold uppercase text-brand-accent-ink hover:border-brand-accent cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>

                  {/* +2nd Entrance selector */}
                  <div className="space-y-1">
                    <span className="block font-mono text-[8.5px] uppercase tracking-widest text-brand-text/50">
                      Pair With (+2nd Anim)
                    </span>
                    <select
                      value={secondaryDir || ""}
                      onChange={(e) => {
                        const val = e.target.value as HeroTransitionDirection | "";
                        soundManager.playClick(0.05);
                        onUpdateObject({
                          secondaryTransitionDirection: val || undefined,
                        });
                        window.setTimeout(() => onReplay(), 20);
                      }}
                      aria-label="Pair with second entrance animation"
                      className="w-full bg-brand-bg border border-brand-text/35 px-2 py-1.5 font-mono text-[9.5px] font-bold uppercase outline-none cursor-pointer"
                    >
                      <option value="">None (Single Animation)</option>
                      {ENTRANCE_GROUPS.map((group) => (
                        <optgroup key={group} label={group}>
                          {ENTRANCE_PRESETS.filter(
                            (p) => p.group === group && p.id !== primaryDir
                          ).map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              + {opt.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  {/* Quick Curated Combos */}
                  <div className="space-y-1">
                    <span className="block font-mono text-[8.5px] uppercase tracking-widest text-brand-text/50">
                      Curated Pairings
                    </span>
                    <div className="grid grid-cols-2 gap-1">
                      {pairingOptions.map((combo) => {
                        const isActive =
                          primaryDir === combo.primary &&
                          secondaryDir === combo.secondary;
                        return (
                          <button
                            key={combo.id}
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.05);
                              onUpdateObject({
                                transitionDirection: combo.primary,
                                secondaryTransitionDirection: combo.secondary,
                                transitionCurve: combo.curve,
                                ...(combo.idle
                                  ? { hoverEffect: combo.idle, disableIdleAnimation: false }
                                  : {}),
                              });
                              window.setTimeout(() => onReplay(), 20);
                            }}
                            className={`text-left px-1.5 py-1 border font-mono cursor-pointer transition-colors ${
                              isActive
                                ? "bg-brand-text text-brand-bg border-brand-text"
                                : "bg-brand-bg border-brand-text/25 text-brand-text/80 hover:border-brand-text"
                            }`}
                          >
                            <span className="block text-[8.5px] font-bold uppercase truncate">
                              {combo.label}
                            </span>
                            <span
                              className={`block text-[7.5px] uppercase truncate ${
                                isActive ? "text-brand-bg/75" : "text-brand-text/50"
                              }`}
                            >
                              {combo.subtitle}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Target Font Weight for Thin -> X Weight Increase Animations */}
            {selectedTextObject &&
              (getVal("transitionDirection", "fade") === "weight-rise" ||
                getVal("secondaryTransitionDirection", undefined) === "weight-rise" ||
                getVal("hoverEffect", "none") === "weight-pulse") && (() => {
                const resolvedTarget = Number(
                  getVal("targetFontWeight", selectedTextObject.fontWeight || 900)
                );
                return (
                  <div className="pt-2 border-t border-brand-text/15 space-y-2">
                    <div className="flex items-center justify-between font-mono text-[9.5px]">
                      <span className="font-bold uppercase tracking-wider text-brand-text/65">
                        Target Weight (300 → X)
                      </span>
                      <span className="tabular-nums font-bold text-brand-accent-ink">
                        {resolvedTarget}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={300}
                      max={950}
                      step={25}
                      value={resolvedTarget}
                      onChange={(e) =>
                        onUpdateObject({ targetFontWeight: Number(e.target.value) })
                      }
                      aria-label="Target font weight"
                      className="w-full accent-brand-accent cursor-pointer"
                    />
                    <div className="grid grid-cols-6 gap-1">
                      {[400, 500, 600, 700, 800, 900].map((w) => {
                        const active = Math.abs(resolvedTarget - w) < 15;
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.04);
                              onUpdateObject({ targetFontWeight: w });
                              window.setTimeout(() => onReplay(), 20);
                            }}
                            className={`py-1 border font-mono text-[8.5px] font-bold tabular-nums cursor-pointer transition-colors ${
                              active
                                ? "bg-brand-accent text-white border-brand-accent"
                                : "bg-brand-bg border-brand-text/25 text-brand-text/65 hover:text-brand-text"
                            }`}
                          >
                            {w}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

            {/* Entry Delay */}
            <div className="pt-2 border-t border-brand-text/15 space-y-2">
              <div className="flex items-center justify-between font-mono text-[9.5px]">
                <span className="font-bold uppercase tracking-wider text-brand-text/65">
                  Entry Delay
                </span>
                <span className="tabular-nums font-bold text-brand-accent-ink">
                  {Number(getVal("transitionDelay", 0)).toFixed(2)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={4}
                step={0.05}
                value={Number(getVal("transitionDelay", 0))}
                onChange={(e) =>
                  onUpdateObject({ transitionDelay: Number(e.target.value) })
                }
                aria-label="Entry delay in seconds"
                className="w-full accent-brand-accent cursor-pointer"
              />
              <div className="grid grid-cols-6 gap-1">
                {DELAY_QUICK_OPTIONS.map((d) => {
                  const active = Math.abs(Number(getVal("transitionDelay", 0)) - d) < 0.01;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.04);
                        onUpdateObject({ transitionDelay: d });
                        window.setTimeout(() => onReplay(), 20);
                      }}
                      className={`py-1 border font-mono text-[8.5px] font-bold tabular-nums cursor-pointer transition-colors ${
                        active
                          ? "bg-brand-accent text-white border-brand-accent"
                          : "bg-brand-bg border-brand-text/25 text-brand-text/65 hover:text-brand-text"
                      }`}
                    >
                      {d}s
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Speed & Duration */}
            {(() => {
              const curSpeed = getVal("transitionSpeed", "spring") as HeroTransitionSpeed;
              const customDur = getVal("transitionDuration", undefined) as number | undefined;
              const resolvedDur = getHeroSpeedDurationSeconds(curSpeed, customDur);
              const hasCustomDur =
                typeof customDur === "number" && Number.isFinite(customDur) && customDur > 0;

              return (
                <div className="pt-2 border-t border-brand-text/15 space-y-2">
                  <div className="flex items-center justify-between font-mono text-[9.5px]">
                    <span className="font-bold uppercase tracking-wider text-brand-text/65">
                      Speed / Duration
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="tabular-nums font-bold text-brand-accent-ink">
                        {resolvedDur.toFixed(2)}s
                      </span>
                      {hasCustomDur && (
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick(0.04);
                            onUpdateObject({ transitionDuration: undefined });
                            window.setTimeout(() => onReplay(), 20);
                          }}
                          className="px-1 py-0.5 border border-brand-text/30 text-[8px] font-bold uppercase text-brand-text/65 hover:text-brand-text cursor-pointer"
                          title="Reset custom duration to speed preset"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {SPEED_PRESETS.map((spd) => (
                      <button
                        key={spd.id}
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.05);
                          onUpdateObject({
                            transitionSpeed: spd.id,
                            transitionDuration: undefined,
                          });
                          window.setTimeout(() => onReplay(), 20);
                        }}
                        className={`py-1.5 px-1 border font-mono text-[9px] font-bold uppercase cursor-pointer transition-colors ${
                          curSpeed === spd.id && !hasCustomDur
                            ? "bg-brand-text text-brand-bg border-brand-text"
                            : "bg-brand-bg border-brand-text/30 text-brand-text/75 hover:text-brand-text"
                        }`}
                      >
                        {spd.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={4.0}
                    step={0.05}
                    value={resolvedDur}
                    onChange={(e) =>
                      onUpdateObject({ transitionDuration: Number(e.target.value) })
                    }
                    aria-label="Animation duration in seconds"
                    className="w-full accent-brand-accent cursor-pointer"
                  />
                </div>
              );
            })()}

            {/* Easing Curve (Ease In / Out + Custom Bezier) */}
            {(() => {
              const curCurve = (getVal("transitionCurve", "auto") || "auto") as HeroTransitionCurve;
              const rawCustom = getVal("customBezier", undefined) as
                | [number, number, number, number]
                | undefined;
              const activeBezier = getHeroBezier(curCurve, rawCustom);
              const [x1, y1, x2, y2] = activeBezier;
              const px1 = (3 + x1 * 30).toFixed(1);
              const py1 = (19 - y1 * 16).toFixed(1);
              const px2 = (3 + x2 * 30).toFixed(1);
              const py2 = (19 - y2 * 16).toFixed(1);
              const activeMeta = CURVE_PRESETS.find((c) => c.id === curCurve);

              return (
                <div className="pt-2 border-t border-brand-text/15 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65 block">
                        Easing Curve
                      </span>
                      <span className="font-mono text-[8px] uppercase text-brand-accent-ink block tabular-nums truncate">
                        {activeMeta?.label || "Auto"} ({x1}, {y1}, {x2}, {y2})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {curCurve !== "custom" && (
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick(0.05);
                            onUpdateObject({
                              transitionCurve: "custom",
                              customBezier: [...activeBezier],
                            });
                          }}
                          className="px-1.5 py-0.5 border border-brand-text/30 font-mono text-[8px] font-bold uppercase text-brand-text/70 hover:text-brand-text cursor-pointer"
                          title="Copy current curve into Custom Bezier editor"
                        >
                          Edit
                        </button>
                      )}
                      <svg
                        width={36}
                        height={22}
                        viewBox="0 0 36 22"
                        className="border border-brand-text/30 bg-brand-bg shrink-0"
                        aria-hidden="true"
                      >
                        <line
                          x1="3"
                          y1="19"
                          x2="33"
                          y2="3"
                          stroke="currentColor"
                          strokeOpacity="0.2"
                          strokeWidth="1"
                          strokeDasharray="2 2"
                        />
                        <path
                          d={`M 3 19 C ${px1} ${py1}, ${px2} ${py2}, 33 3`}
                          fill="none"
                          stroke="#ff4500"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {CURVE_PRESETS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.05);
                          if (c.id === "custom" && !rawCustom) {
                            onUpdateObject({
                              transitionCurve: "custom",
                              customBezier: [...activeBezier],
                            });
                          } else {
                            onUpdateObject({ transitionCurve: c.id });
                          }
                          window.setTimeout(() => onReplay(), 20);
                        }}
                        className={`py-1.5 px-1 border font-mono text-[8.5px] font-bold uppercase cursor-pointer transition-colors truncate ${
                          curCurve === c.id
                            ? "bg-brand-text text-brand-bg border-brand-text"
                            : "bg-brand-bg border-brand-text/30 text-brand-text/75 hover:text-brand-text"
                        }`}
                        title={
                          c.id === "custom"
                            ? "Custom draggable cubic-bezier curve"
                            : `${c.label} cubic-bezier(${c.bezier.join(", ")})`
                        }
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>

                  {curCurve === "custom" && (
                    <CustomBezierPad
                      value={sanitizeCustomBezier(rawCustom)}
                      onChange={(nextBezier) =>
                        onUpdateObject({
                          transitionCurve: "custom",
                          customBezier: nextBezier,
                        })
                      }
                      onCommit={() => window.setTimeout(() => onReplay(), 20)}
                    />
                  )}
                </div>
              );
            })()}

            {/* Idle / Ambient Motion */}
            {!(activeLayerId === "mid" && isGraphicSelected) && (
              <div className="pt-2 border-t border-brand-text/15 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65">
                    Ambient Loop
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateObject({
                        disableIdleAnimation: !getVal("disableIdleAnimation", false),
                      })
                    }
                    className={`px-1.5 py-0.5 border font-mono text-[9px] font-bold uppercase cursor-pointer ${
                      getVal("disableIdleAnimation", false)
                        ? "bg-brand-accent text-white border-brand-accent"
                        : "border-brand-text/30 text-brand-text/60"
                    }`}
                  >
                    {getVal("disableIdleAnimation", false) ? "Paused" : "Active"}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {IDLE_PRESETS.map((hov) => (
                    <button
                      key={hov.id}
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.05);
                        onUpdateObject({
                          hoverEffect: hov.id,
                          disableIdleAnimation: false,
                        });
                      }}
                      className={`py-1.5 px-1 border font-mono text-[9px] font-bold uppercase cursor-pointer transition-colors truncate ${
                        getVal("hoverEffect", "none") === hov.id
                          ? "bg-brand-text text-brand-bg border-brand-text"
                          : "bg-brand-bg border-brand-text/30 text-brand-text/75 hover:text-brand-text"
                      }`}
                    >
                      {hov.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Avatar Slideshow */}
            {activeLayerId === "mid" && isGraphicSelected && (
              <div className="pt-2 border-t border-brand-text/15 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/65">
                    Slideshow
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(currentLayer?.slideshowEnabled)}
                    onClick={() => {
                      soundManager.playToggle(0.08);
                      onUpdateLayer({ slideshowEnabled: !currentLayer?.slideshowEnabled });
                    }}
                    className={`px-2 py-0.5 border border-brand-text font-mono text-[9px] font-bold uppercase cursor-pointer ${
                      currentLayer?.slideshowEnabled
                        ? "bg-brand-accent text-white border-brand-accent"
                        : "bg-brand-bg text-brand-text/60"
                    }`}
                  >
                    {currentLayer?.slideshowEnabled ? "On" : "Off"}
                  </button>
                </div>

                {currentLayer?.slideshowEnabled && (
                  <>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between font-mono text-[9.5px]">
                        <span className="text-brand-text/60">Interval</span>
                        <span className="tabular-nums text-brand-accent-ink">
                          {currentLayer?.slideshowInterval || 4}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        step={1}
                        value={currentLayer?.slideshowInterval || 4}
                        onChange={(e) =>
                          onUpdateLayer({ slideshowInterval: Number(e.target.value) })
                        }
                        className="w-full accent-brand-accent cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      {(["fade", "slide-horizontal", "slide-vertical", "zoom"] as const).map(
                        (mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => onUpdateLayer({ slideshowTransition: mode })}
                            className={`py-1 border font-mono text-[8.5px] font-bold uppercase cursor-pointer ${
                              (currentLayer?.slideshowTransition || "fade") === mode
                                ? "bg-brand-text text-brand-bg border-brand-text"
                                : "bg-brand-bg border-brand-text/30 text-brand-text/65"
                            }`}
                          >
                            {mode === "slide-horizontal"
                              ? "Slide H"
                              : mode === "slide-vertical"
                              ? "Slide V"
                              : mode}
                          </button>
                        )
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onReplay}
              className="w-full py-2 border border-brand-text bg-brand-bg hover:bg-brand-text hover:text-brand-bg font-mono text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Play size={11} />
              <span>Replay Entrance</span>
            </button>
          </div>
        )}
      </div>

      {/* Minimal Footer Actions */}
      {!isBackdrop && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-brand-bg border-t border-brand-text/20 shrink-0">
          <div className="flex items-center gap-1.5">
            {isGraphicSelected && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onCopyParams();
                    setCopiedFlash(true);
                    window.setTimeout(() => setCopiedFlash(false), 1400);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-brand-text/30 hover:border-brand-text font-mono text-[9.5px] font-bold uppercase cursor-pointer transition-colors"
                  title="Copy object style and transform"
                >
                  {copiedFlash ? (
                    <>
                      <Check size={10} className="text-brand-accent" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={10} />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                {hasClipboard && (
                  <button
                    type="button"
                    onClick={onPasteToAll}
                    className="inline-flex items-center gap-1 px-2 py-1 border border-brand-accent text-brand-accent-ink hover:bg-brand-accent hover:text-white font-mono text-[9.5px] font-bold uppercase cursor-pointer transition-colors"
                    title="Apply copied parameters to all graphics in this layer"
                  >
                    <ClipboardPaste size={10} />
                    <span>Apply All</span>
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {onDeleteObject && !isMainGraphic && (
              <button
                type="button"
                onClick={onDeleteObject}
                className="inline-flex items-center gap-1 px-2 py-1 border border-brand-accent/60 text-brand-accent-ink hover:bg-brand-accent hover:text-white font-mono text-[9.5px] font-bold uppercase cursor-pointer transition-colors"
                title="Remove object"
              >
                <Trash2 size={10} />
                <span>Delete</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundManager.playClick(0.05);
                if (isMobileMode) {
                  onUpdateObject({
                    mobileEnabled: true,
                    mobilePosX: 50,
                    mobilePosY: 50,
                    mobileRotation: 0,
                    mobileVisualCenterX: false,
                    mobileVisualCenterOffsetPx: 0,
                  });
                } else {
                  onUpdateObject({
                    posX: 50,
                    posY: 50,
                    rotation: 0,
                    visualCenterX: false,
                    visualCenterOffsetPx: 0,
                  });
                }
              }}
              className="p-1 border border-brand-text/25 hover:border-brand-text text-brand-text/60 hover:text-brand-text cursor-pointer"
              title={`Reset ${isMobileMode ? "mobile" : "PC"} position & rotation`}
              aria-label={`Reset ${isMobileMode ? "mobile" : "PC"} position and rotation`}
            >
              <RotateCcw size={11} />
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
