import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion } from "motion/react";
import {
  ArrowLeft,
  Monitor,
  Smartphone,
  Layers,
  Check,
  ExternalLink,
  RefreshCw,
  Undo2,
  Redo2,
  Copy,
} from "lucide-react";
import {
  CustomHeroConfig,
  DeviceTarget,
  GraphicObject,
  HeroHoverEffect,
  HeroLayerConfig,
  HeroLayerId,
  HeroTransitionDirection,
  HeroTransitionSpeed,
  TextObject,
} from "../types";
import {
  DEFAULT_BG_LAYER,
  DEFAULT_MID_LAYER,
  DEFAULT_FG_LAYER,
  DEFAULT_BACKDROP,
  normalizeHeroConfig,
  getHeroConfig,
  getCachedHeroConfig,
  saveHeroConfig,
  resetHeroConfig,
  downloadHeroConfigJson,
  summonRepoGraphics,
  scanCodeHeroGraphics,
  ScannedHeroGraphic,
  handleHeroAssetImageError,
  resolveThemeAdaptiveTextColor,
} from "../lib/heroService";
import {
  buildObjectPositionStyle,
  computeRotatedImageShiftPx,
  getCachedImageBounds,
  measureImageVisibleBounds,
} from "../lib/heroVisualAlign";
import {
  getHeroEntranceTransition,
  getHeroIdleMotion,
  mergeHeroEntranceAnimate,
  mergeHeroEntranceInitial,
} from "../lib/heroAnimations";
import { soundManager } from "../lib/soundEffects";
import HeroObjectTooltip from "./HeroObjectTooltip";
import HeroLayersMenu from "./HeroLayersMenu";
import HeroAnimatedText from "./HeroAnimatedText";

interface OwnerHeroManagerProps {
  onViewStorefront?: () => void;
  userEmail?: string;
  onTabChange?: (tab: string) => void;
  onClose?: () => void;
}

export default function OwnerHeroManager({
  onViewStorefront,
  userEmail,
  onTabChange,
  onClose,
}: OwnerHeroManagerProps) {
  const [config, setConfig] = useState<CustomHeroConfig>(() => getCachedHeroConfig());
  const [activeLayerId, setActiveLayerId] = useState<HeroLayerId>("mid");
  const [activeObjectId, setActiveObjectId] = useState<string>("graphic");
  const [previewDeviceMode, setPreviewDeviceMode] = useState<"desktop" | "mobile">("desktop");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Clean click-to-expand tooltip state (closed by default so stage stays uncluttered)
  const [isTooltipOpen, setIsTooltipOpen] = useState(false);
  const [isLayersMenuOpen, setIsLayersMenuOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);

  // Center guide flash when aligning visually or dragging near center
  const [showCenterGuide, setShowCenterGuide] = useState(false);
  const [isAligningVisual, setIsAligningVisual] = useState(false);

  const [previewKey, setPreviewKey] = useState(0);
  const [nudgeStep, setNudgeStep] = useState<number>(1);
  const [studioSlideIndices, setStudioSlideIndices] = useState<Record<string, number>>({});
  const [codeGraphics, setCodeGraphics] = useState<ScannedHeroGraphic[]>([]);
  const [isScanningCode, setIsScanningCode] = useState(false);
  const [hasClipboard, setHasClipboard] = useState<boolean>(
    () => typeof window !== "undefined" && Boolean((window as any).sym_graphic_clipboard)
  );

  const canvasRef = useRef<HTMLDivElement>(null);
  const layersBtnRef = useRef<HTMLButtonElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const elementRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const guideTimerRef = useRef<number | null>(null);
  const dragInfoRef = useRef<{
    pointerId?: number;
    layerId: HeroLayerId;
    objectId: string;
    startClientX: number;
    startClientY: number;
    startPosX: number;
    startPosY: number;
    isStickBottom: boolean;
    startBottomOffset: number;
    moved: boolean;
  } | null>(null);

  const showToast = useCallback((msg: string, ms = 2400) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  const flashCenterGuide = useCallback((ms = 1600) => {
    setShowCenterGuide(true);
    if (guideTimerRef.current !== null) window.clearTimeout(guideTimerRef.current);
    guideTimerRef.current = window.setTimeout(() => setShowCenterGuide(false), ms);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (guideTimerRef.current !== null) window.clearTimeout(guideTimerRef.current);
    };
  }, []);

  // Undo / Redo history stack (snapshots coalesced smoothly across continuous drags/sliders)
  const historyPastRef = useRef<string[]>([]);
  const historyFutureRef = useRef<string[]>([]);
  const lastCommittedRef = useRef<string>("");
  const isRestoringHistoryRef = useRef<boolean>(false);
  const historyTimerRef = useRef<number | null>(null);
  const [historyMeta, setHistoryMeta] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: historyPastRef.current.length > 0,
      canRedo: historyFutureRef.current.length > 0,
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (historyPastRef.current.length === 0) return;
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
    }
    const previous = historyPastRef.current.pop()!;
    const currentJson = JSON.stringify(config);
    historyFutureRef.current.push(currentJson);
    if (historyFutureRef.current.length > 40) historyFutureRef.current.shift();
    lastCommittedRef.current = previous;
    isRestoringHistoryRef.current = true;
    try {
      setConfig(JSON.parse(previous));
      soundManager.playClick(0.05);
      showToast("Undid last change", 1200);
    } catch {}
    syncHistoryMeta();
  }, [config, showToast, syncHistoryMeta]);

  const handleRedo = useCallback(() => {
    if (historyFutureRef.current.length === 0) return;
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
    }
    const next = historyFutureRef.current.pop()!;
    const currentJson = JSON.stringify(config);
    historyPastRef.current.push(currentJson);
    if (historyPastRef.current.length > 40) historyPastRef.current.shift();
    lastCommittedRef.current = next;
    isRestoringHistoryRef.current = true;
    try {
      setConfig(JSON.parse(next));
      soundManager.playClick(0.05);
      showToast("Redid change", 1200);
    } catch {}
    syncHistoryMeta();
  }, [config, showToast, syncHistoryMeta]);

  // Coalesce config mutations into clean undo steps (one step per drag/scrub/edit burst)
  useEffect(() => {
    if (isLoading) return;
    const serialized = JSON.stringify(config);
    if (!lastCommittedRef.current) {
      lastCommittedRef.current = serialized;
      return;
    }
    if (isRestoringHistoryRef.current) {
      isRestoringHistoryRef.current = false;
      return;
    }
    if (serialized === lastCommittedRef.current) return;

    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
    }
    historyTimerRef.current = window.setTimeout(() => {
      historyPastRef.current.push(lastCommittedRef.current);
      if (historyPastRef.current.length > 40) historyPastRef.current.shift();
      historyFutureRef.current = [];
      lastCommittedRef.current = serialized;
      syncHistoryMeta();
      historyTimerRef.current = null;
    }, 360);

    return () => {
      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current);
      }
    };
  }, [config, isLoading, syncHistoryMeta]);

  // Keyboard shortcuts: Ctrl/Cmd+Z (Undo), Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y (Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  // Load hero config on mount
  useEffect(() => {
    let mounted = true;
    getHeroConfig().then((loaded) => {
      if (!mounted) return;
      const normalized = normalizeHeroConfig(loaded);
      lastCommittedRef.current = JSON.stringify(normalized);
      historyPastRef.current = [];
      historyFutureRef.current = [];
      syncHistoryMeta();
      setConfig(normalized);
      if (loaded.activeEditingLayer) {
        setActiveLayerId(loaded.activeEditingLayer);
      }
      setIsLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [syncHistoryMeta]);

  // Scan repo graphics catalog
  const refreshCodeGraphics = useCallback(async () => {
    setIsScanningCode(true);
    try {
      const scanned = await scanCodeHeroGraphics();
      setCodeGraphics(scanned);
    } finally {
      setIsScanningCode(false);
    }
  }, []);

  useEffect(() => {
    refreshCodeGraphics();
  }, [refreshCodeGraphics]);

  // Debounced auto-save to hero-config.json
  const isFirstMountRef = useRef(true);
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      saveHeroConfig(config, userEmail, false).catch(() => {});
    }, 450);
    return () => window.clearTimeout(timer);
  }, [config, userEmail]);

  // Auto-cycle slideshow preview
  useEffect(() => {
    const activeLayers: HeroLayerConfig[] = [
      config.midLayer,
      config.bgLayer,
      config.fgLayer,
    ].filter(Boolean) as HeroLayerConfig[];
    const hasSlideshow = activeLayers.some((l) => l.isEnabled && l.slideshowEnabled);
    if (!hasSlideshow) return;

    const intervalMs = Math.max(1, config.midLayer?.slideshowInterval || 4) * 1000;
    const timer = window.setInterval(() => {
      setStudioSlideIndices((prev) => {
        const next = { ...prev };
        activeLayers.forEach((l) => {
          if (l.isEnabled && l.slideshowEnabled) {
            const total = (l.avatarUrl ? 1 : 0) + (l.graphicObjects?.length || 0);
            if (total > 1) {
              next[l.id] = ((prev[l.id] || 0) + 1) % total;
            }
          }
        });
        return next;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [config]);

  // Active layer & object getters
  const activeLayerKey =
    activeLayerId === "bg"
      ? "bgLayer"
      : activeLayerId === "fg"
      ? "fgLayer"
      : activeLayerId === "backdrop"
      ? "backdrop"
      : "midLayer";

  const currentLayer: any =
    activeLayerId === "backdrop"
      ? config.backdrop || DEFAULT_BACKDROP
      : config[activeLayerKey as keyof CustomHeroConfig] ||
        (activeLayerId === "bg"
          ? DEFAULT_BG_LAYER
          : activeLayerId === "fg"
          ? DEFAULT_FG_LAYER
          : DEFAULT_MID_LAYER);

  const isMainGraphic = activeObjectId === "graphic";
  const selectedSecondaryGraphic: GraphicObject | undefined = currentLayer.graphicObjects?.find(
    (g: GraphicObject) => g.id === activeObjectId
  );
  const selectedSecondaryGraphicIndex: number =
    currentLayer.graphicObjects?.findIndex((g: GraphicObject) => g.id === activeObjectId) ?? -1;
  const isGraphicSelected = activeLayerId !== "backdrop" && (isMainGraphic || !!selectedSecondaryGraphic);
  const selectedTextObject: TextObject | undefined = currentLayer.textObjects?.find(
    (t: TextObject) => t.id === activeObjectId
  );
  const selectedTextIndex: number =
    currentLayer.textObjects?.findIndex((t: TextObject) => t.id === activeObjectId) ?? -1;
  const currentGraphicEntity: any = isMainGraphic ? currentLayer : selectedSecondaryGraphic;

  const updateStage = (updates: Partial<CustomHeroConfig>) => {
    setConfig((prev) => ({ ...prev, ...updates }));
  };

  const updateLayerProps = useCallback(
    (updates: Partial<HeroLayerConfig>, layerIdOverride?: HeroLayerId) => {
      const targetLayerId = layerIdOverride || activeLayerId;
      const targetKey =
        targetLayerId === "bg"
          ? "bgLayer"
          : targetLayerId === "fg"
          ? "fgLayer"
          : "midLayer";
      setConfig((prev) => {
        const base =
          (prev[targetKey] as HeroLayerConfig) ||
          (targetLayerId === "bg"
            ? DEFAULT_BG_LAYER
            : targetLayerId === "fg"
            ? DEFAULT_FG_LAYER
            : DEFAULT_MID_LAYER);
        const updated = { ...base, ...updates };
        return {
          ...prev,
          activeEditingLayer: targetLayerId,
          [targetKey]: updated,
          ...(targetLayerId === "mid" ? updates : {}),
        };
      });
    },
    [activeLayerId]
  );

  const updateBackdrop = (updates: Partial<NonNullable<CustomHeroConfig["backdrop"]>>) => {
    setConfig((prev) => ({
      ...prev,
      backdrop: { ...(prev.backdrop || DEFAULT_BACKDROP), ...updates },
    }));
  };

  const updateObjectForTarget = useCallback(
    (layerId: HeroLayerId, objectId: string, updates: Record<string, any>) => {
      if (layerId === "backdrop") {
        setConfig((prev) => ({
          ...prev,
          backdrop: { ...(prev.backdrop || DEFAULT_BACKDROP), ...updates },
        }));
        return;
      }

      const targetKey =
        layerId === "bg" ? "bgLayer" : layerId === "fg" ? "fgLayer" : "midLayer";

      if (objectId === "graphic") {
        updateLayerProps(updates, layerId);
        return;
      }

      setConfig((prev) => {
        const base =
          (prev[targetKey] as HeroLayerConfig) ||
          (layerId === "bg"
            ? DEFAULT_BG_LAYER
            : layerId === "fg"
            ? DEFAULT_FG_LAYER
            : DEFAULT_MID_LAYER);

        const gIdx = (base.graphicObjects || []).findIndex((g) => g.id === objectId);
        if (gIdx >= 0) {
          const nextGraphics = [...(base.graphicObjects || [])];
          nextGraphics[gIdx] = { ...nextGraphics[gIdx], ...updates };
          return {
            ...prev,
            [targetKey]: { ...base, graphicObjects: nextGraphics },
          };
        }

        const tIdx = (base.textObjects || []).findIndex((t) => t.id === objectId);
        if (tIdx >= 0) {
          const nextTexts = [...(base.textObjects || [])];
          nextTexts[tIdx] = { ...nextTexts[tIdx], ...updates };
          return {
            ...prev,
            [targetKey]: { ...base, textObjects: nextTexts },
          };
        }

        return prev;
      });
    },
    [updateLayerProps]
  );

  const updateActiveObjectProps = useCallback(
    (updates: Record<string, any>) => {
      updateObjectForTarget(activeLayerId, activeObjectId, updates);
    },
    [activeLayerId, activeObjectId, updateObjectForTarget]
  );

  const getActiveObjectValue = useCallback(
    (key: string, fallback: any): any => {
      if (activeLayerId === "backdrop") {
        return (config.backdrop as any)?.[key] ?? (DEFAULT_BACKDROP as any)[key] ?? fallback;
      }
      if (isMainGraphic) return (currentLayer as any)?.[key] ?? fallback;
      if (selectedSecondaryGraphic) return (selectedSecondaryGraphic as any)[key] ?? fallback;
      if (selectedTextObject) return (selectedTextObject as any)[key] ?? fallback;
      return fallback;
    },
    [activeLayerId, config.backdrop, isMainGraphic, currentLayer, selectedSecondaryGraphic, selectedTextObject]
  );

  // Measure anchor DOMRect for the currently selected object
  const refreshAnchorRect = useCallback(
    (layerId = activeLayerId, objectId = activeObjectId) => {
      const node = elementRefs.current.get(`${layerId}:${objectId}`);
      if (node) {
        setAnchorRect(node.getBoundingClientRect());
      } else {
        setAnchorRect(null);
      }
    },
    [activeLayerId, activeObjectId]
  );

  useEffect(() => {
    if (!isTooltipOpen) return;
    const raf = window.requestAnimationFrame(() => refreshAnchorRect());
    return () => window.cancelAnimationFrame(raf);
  }, [isTooltipOpen, activeLayerId, activeObjectId, config, previewDeviceMode, refreshAnchorRect]);

  /**
   * Adaptive Visual Centering:
   * Scans the actual visible pixels (alpha bounds + rotation) for graphics or
   * the rendered glyph box for text, and computes the exact optical shift so
   * left edge distance === right edge distance across any screen width.
   */
  const handleCenterVisually = useCallback(async () => {
    if (activeLayerId === "backdrop") return;
    const stageEl = canvasRef.current;
    const objEl = elementRefs.current.get(`${activeLayerId}:${activeObjectId}`);
    if (!stageEl || !objEl) return;

    soundManager.playClick(0.08);
    setIsAligningVisual(true);

    try {
      const isMobile = previewDeviceMode === "mobile";
      const rotation = Number(
        isMobile
          ? getActiveObjectValue("mobileRotation", getActiveObjectValue("rotation", 0))
          : getActiveObjectValue("rotation", 0)
      );
      const stickBottom = Boolean(
        isMobile
          ? getActiveObjectValue("mobileStickToBottom", getActiveObjectValue("stickToBottom", false))
          : getActiveObjectValue("stickToBottom", false)
      );

      let shiftPx = 0;

      if (isGraphicSelected) {
        const imgEl = objEl.querySelector("img") as HTMLImageElement | null;
        const src = getActiveObjectValue("avatarUrl", "");
        const renderedW = imgEl ? imgEl.offsetWidth : objEl.offsetWidth;
        const renderedH = imgEl ? imgEl.offsetHeight : objEl.offsetHeight;

        if (renderedW > 0 && renderedH > 0) {
          const bounds = await measureImageVisibleBounds(src);
          shiftPx = computeRotatedImageShiftPx(
            renderedW,
            renderedH,
            bounds,
            rotation,
            stickBottom
          );
        }
      } else if (selectedTextObject) {
        const w = objEl.offsetWidth;
        const h = objEl.offsetHeight;
        const letterSpacing = Number(
          isMobile
            ? getActiveObjectValue(
                "mobileLetterSpacing",
                getActiveObjectValue("letterSpacing", 0)
              )
            : getActiveObjectValue("letterSpacing", 0)
        );
        if (w > 0 && h > 0) {
          // CSS applies letter-spacing after the final glyph too; adjust right edge
          // so the actual visible glyph ink is centered optically from both edges.
          const bounds = {
            minX: 0,
            minY: 0,
            maxX: Math.max(0.05, (w - letterSpacing) / w),
            maxY: 1,
          };
          shiftPx = computeRotatedImageShiftPx(w, h, bounds, rotation, stickBottom);
        } else {
          shiftPx = Math.round((letterSpacing / 2) * 10) / 10;
        }
      }

      const stageWidth = stageEl.getBoundingClientRect().width || 1;
      const equivPosX = Math.round((50 + (shiftPx / stageWidth) * 100) * 10) / 10;

      if (isMobile) {
        updateActiveObjectProps({
          mobileEnabled: true,
          mobilePosX: equivPosX,
          mobileVisualCenterX: true,
          mobileVisualCenterOffsetPx: shiftPx,
        });
      } else {
        updateActiveObjectProps({
          posX: equivPosX,
          visualCenterX: true,
          visualCenterOffsetPx: shiftPx,
        });
      }

      flashCenterGuide(1800);
      showToast(
        Math.abs(shiftPx) >= 0.5
          ? `Visually centered (${shiftPx > 0 ? "+" : ""}${shiftPx}px optical shift)`
          : "Visually centered (exact)"
      );
    } finally {
      setIsAligningVisual(false);
    }
  }, [
    activeLayerId,
    activeObjectId,
    previewDeviceMode,
    isGraphicSelected,
    selectedTextObject,
    getActiveObjectValue,
    updateActiveObjectProps,
    flashCenterGuide,
    showToast,
  ]);

  // Keep adaptive visual shift in sync when user changes Size or Rotation while centered
  const handleObjectUpdateFromTooltip = useCallback(
    (updates: Record<string, any>) => {
      const isMobile = previewDeviceMode === "mobile";
      const isCentered = Boolean(
        isMobile
          ? getActiveObjectValue("mobileVisualCenterX", getActiveObjectValue("visualCenterX", false))
          : getActiveObjectValue("visualCenterX", false)
      );

      // Recompute optical shift automatically when scaling or rotating a visually centered graphic
      if (
        isCentered &&
        isGraphicSelected &&
        (updates.size !== undefined ||
          updates.mobileSize !== undefined ||
          updates.rotation !== undefined ||
          updates.mobileRotation !== undefined ||
          updates.stickToBottom !== undefined ||
          updates.mobileStickToBottom !== undefined)
      ) {
        const objEl = elementRefs.current.get(`${activeLayerId}:${activeObjectId}`);
        const imgEl = objEl?.querySelector("img") as HTMLImageElement | null;
        const src = getActiveObjectValue("avatarUrl", "");
        const cachedBounds = getCachedImageBounds(src);
        if (imgEl && imgEl.naturalWidth > 0 && cachedBounds) {
          const nextSize = Number(
            isMobile
              ? updates.mobileSize ?? getActiveObjectValue("mobileSize", getActiveObjectValue("size", 180))
              : updates.size ?? getActiveObjectValue("size", 180)
          );
          const nextRot = Number(
            isMobile
              ? updates.mobileRotation ?? getActiveObjectValue("mobileRotation", getActiveObjectValue("rotation", 0))
              : updates.rotation ?? getActiveObjectValue("rotation", 0)
          );
          const nextStick = Boolean(
            isMobile
              ? updates.mobileStickToBottom ?? getActiveObjectValue("mobileStickToBottom", getActiveObjectValue("stickToBottom", false))
              : updates.stickToBottom ?? getActiveObjectValue("stickToBottom", false)
          );
          const aspect = imgEl.naturalHeight / imgEl.naturalWidth;
          const shiftPx = computeRotatedImageShiftPx(
            nextSize,
            nextSize * aspect,
            cachedBounds,
            nextRot,
            nextStick
          );
          const stageW = canvasRef.current?.getBoundingClientRect().width || 1;
          const equivPosX = Math.round((50 + (shiftPx / stageW) * 100) * 10) / 10;
          if (isMobile) {
            updates = {
              ...updates,
              mobilePosX: equivPosX,
              mobileVisualCenterOffsetPx: shiftPx,
            };
          } else {
            updates = {
              ...updates,
              posX: equivPosX,
              visualCenterOffsetPx: shiftPx,
            };
          }
        }
      }

      updateActiveObjectProps(updates);
    },
    [activeLayerId, activeObjectId, previewDeviceMode, isGraphicSelected, getActiveObjectValue, updateActiveObjectProps]
  );

  // Nudge active object (clears visual-center lock when moving horizontally)
  const handleNudge = useCallback(
    (dx: number, dy: number) => {
      soundManager.playClick(0.04);
      const isMobile = previewDeviceMode === "mobile";
      const curX = Number(
        isMobile
          ? getActiveObjectValue("mobilePosX", getActiveObjectValue("posX", 50))
          : getActiveObjectValue("posX", 50)
      );
      const curY = Number(
        isMobile
          ? getActiveObjectValue("mobilePosY", getActiveObjectValue("posY", 50))
          : getActiveObjectValue("posY", 50)
      );
      const isStickBottom = Boolean(
        isMobile
          ? getActiveObjectValue("mobileStickToBottom", getActiveObjectValue("stickToBottom", false))
          : getActiveObjectValue("stickToBottom", false)
      );
      const curBottomOffset = Number(
        isMobile
          ? getActiveObjectValue(
              "mobileStickToBottomOffset",
              getActiveObjectValue("stickToBottomOffset", 0)
            )
          : getActiveObjectValue("stickToBottomOffset", 0)
      );
      const newX = Math.round(Math.max(-80, Math.min(180, curX + dx * nudgeStep)) * 10) / 10;
      const newY = Math.round(Math.max(-80, Math.min(180, curY + dy * nudgeStep)) * 10) / 10;
      const newBottomOffset = Math.round(
        Math.max(-150, Math.min(800, curBottomOffset - dy * nudgeStep * 4))
      );

      if (isMobile) {
        updateActiveObjectProps({
          mobileEnabled: true,
          ...(dx !== 0 ? { mobilePosX: newX, mobileVisualCenterX: false, mobileVisualCenterOffsetPx: 0 } : {}),
          ...(dy !== 0
            ? isStickBottom
              ? { mobileStickToBottomOffset: newBottomOffset }
              : { mobilePosY: newY }
            : {}),
        });
      } else {
        updateActiveObjectProps({
          ...(dx !== 0 ? { posX: newX, visualCenterX: false, visualCenterOffsetPx: 0 } : {}),
          ...(dy !== 0
            ? isStickBottom
              ? { stickToBottomOffset: newBottomOffset }
              : { posY: newY }
            : {}),
        });
      }
    },
    [previewDeviceMode, nudgeStep, getActiveObjectValue, updateActiveObjectProps]
  );

  // Keyboard arrows nudge selected object
  useEffect(() => {
    if (!isTooltipOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        handleNudge(0, -1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        handleNudge(0, 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleNudge(-1, 0);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNudge(1, 0);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isTooltipOpen, handleNudge]);

  // Smooth pointer drag handling (distinguishes click vs drag cleanly)
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragInfoRef.current;
      if (!drag || !canvasRef.current) return;

      const dxPx = e.clientX - drag.startClientX;
      const dyPx = e.clientY - drag.startClientY;

      if (!drag.moved && Math.hypot(dxPx, dyPx) < 4) return;
      drag.moved = true;

      const rect = canvasRef.current.getBoundingClientRect();
      const viewportH = window.innerHeight || rect.height || 1;
      const newX = Math.round(
        Math.max(-80, Math.min(180, drag.startPosX + (dxPx / rect.width) * 100))
      );
      const newY = Math.round(
        Math.max(-80, Math.min(180, drag.startPosY + (dyPx / viewportH) * 100))
      );
      const newBottomOffset = Math.round(
        Math.max(-150, Math.min(800, drag.startBottomOffset - dyPx))
      );

      if (Math.abs(newX - 50) <= 1) {
        setShowCenterGuide(true);
      } else {
        setShowCenterGuide(false);
      }

      if (previewDeviceMode === "mobile") {
        updateObjectForTarget(drag.layerId, drag.objectId, {
          mobileEnabled: true,
          mobilePosX: newX,
          ...(drag.isStickBottom
            ? { mobileStickToBottomOffset: newBottomOffset }
            : { mobilePosY: newY }),
          mobileVisualCenterX: false,
          mobileVisualCenterOffsetPx: 0,
        });
      } else {
        updateObjectForTarget(drag.layerId, drag.objectId, {
          posX: newX,
          ...(drag.isStickBottom
            ? { stickToBottomOffset: newBottomOffset }
            : { posY: newY }),
          visualCenterX: false,
          visualCenterOffsetPx: 0,
        });
      }
    };

    const onUp = () => {
      const drag = dragInfoRef.current;
      if (!drag) return;
      dragInfoRef.current = null;
      setShowCenterGuide(false);
      if (!drag.moved) {
        // Pure click: open anchored tooltip for this object
        soundManager.playClick(0.06);
        setIsLayersMenuOpen(false);
        setIsTooltipOpen(true);
        window.requestAnimationFrame(() => refreshAnchorRect(drag.layerId, drag.objectId));
      } else {
        // Finished dragging: keep tooltip synced to new position if open
        soundManager.playClick(0.04);
        window.requestAnimationFrame(() => refreshAnchorRect(drag.layerId, drag.objectId));
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [previewDeviceMode, updateObjectForTarget, refreshAnchorRect]);

  const startObjectPointer = (
    e: React.MouseEvent,
    layerId: HeroLayerId,
    objectId: string,
    posX: number,
    posY: number,
    isStickBottom: boolean,
    bottomOffset: number
  ) => {
    e.stopPropagation();
    setActiveLayerId(layerId);
    setActiveObjectId(objectId);
    updateStage({ activeEditingLayer: layerId });
    dragInfoRef.current = {
      layerId,
      objectId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPosX: posX,
      startPosY: posY,
      isStickBottom,
      startBottomOffset: bottomOffset,
      moved: false,
    };
  };

  // Save & file handlers
  const handleSave = async () => {
    setIsSaving(true);
    soundManager.playClick(0.12);
    try {
      await saveHeroConfig(config, userEmail, true);
      setSaveSuccess(true);
      showToast("Saved hero configuration");
      window.setTimeout(() => setSaveSuccess(false), 2200);
    } catch (err: any) {
      showToast("Save failed: " + (err?.message || "Error"), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsSaving(true);
    try {
      const parsed = JSON.parse(await file.text());
      const normalized = normalizeHeroConfig(parsed);
      const saved = await saveHeroConfig(normalized, userEmail, true);
      setConfig(saved);
      setPreviewKey((k) => k + 1);
      showToast("Imported JSON config");
    } catch (err: any) {
      showToast("Invalid JSON: " + (err?.message || "Error"), 3500);
    } finally {
      setIsSaving(false);
      if (e.target) e.target.value = "";
    }
  };

  const handleSummonGraphics = async () => {
    setIsSaving(true);
    try {
      const { config: updated, count } = await summonRepoGraphics(config);
      setConfig(updated);
      await refreshCodeGraphics();
      setPreviewKey((k) => k + 1);
      showToast(`Loaded ${count} graphics from /assets/hero`);
    } catch (err: any) {
      showToast("Load failed: " + (err?.message || "Error"), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyJson = () => {
    soundManager.playClick(0.08);
    navigator.clipboard
      .writeText(JSON.stringify(config, null, 2))
      .then(() => {
        setCopySuccess(true);
        showToast("Copied JSON to clipboard");
        window.setTimeout(() => setCopySuccess(false), 1600);
      })
      .catch(() => showToast("Failed to copy JSON"));
  };

  const handleReset = async () => {
    if (!window.confirm("Reset hero canvas back to default settings?")) return;
    setIsSaving(true);
    try {
      const reset = await resetHeroConfig(userEmail);
      setConfig(reset);
      setIsTooltipOpen(false);
      setPreviewKey((k) => k + 1);
      showToast("Reset to default canvas");
    } finally {
      setIsSaving(false);
    }
  };

  // Layer actions for Layers menu
  const handleToggleLayer = (layerId: HeroLayerId) => {
    if (layerId === "backdrop") {
      updateBackdrop({ isEnabled: !config.backdrop?.isEnabled });
      return;
    }
    const layerKey = layerId === "bg" ? "bgLayer" : layerId === "fg" ? "fgLayer" : "midLayer";
    const cur = Boolean(config[layerKey]?.isEnabled);
    updateLayerProps({ isEnabled: !cur }, layerId);
  };

  const handleAddGraphic = () => {
    const targetLayerId = activeLayerId === "backdrop" ? "mid" : activeLayerId;
    const newGraphic: GraphicObject = {
      id: `graphic_${Date.now()}`,
      avatarUrl: "/Logo_NoName.webp",
      avatarAlt: "Graphic",
      posX: 50,
      posY: 50,
      size: 160,
      rotation: 0,
      opacity: 1,
      transitionDirection: "fade",
      transitionSpeed: "smooth",
      hoverEffect: "none",
      shadow: false,
      border: false,
    };
    const key =
      targetLayerId === "bg" ? "bgLayer" : targetLayerId === "fg" ? "fgLayer" : "midLayer";
    const existing = config[key]?.graphicObjects || [];
    updateLayerProps({ isEnabled: true, graphicObjects: [...existing, newGraphic] }, targetLayerId);
    setActiveLayerId(targetLayerId);
    setActiveObjectId(newGraphic.id);
    setIsLayersMenuOpen(false);
    setIsTooltipOpen(true);
    soundManager.playClick(0.08);
  };

  const handleAddText = () => {
    const targetLayerId = activeLayerId === "backdrop" ? "mid" : activeLayerId;
    const newText: TextObject = {
      id: `text_${Date.now()}`,
      text: "NEW TEXT",
      posX: 50,
      posY: 42,
      fontSize: 64,
      color: "#050505",
      rotation: 0,
      opacity: 1,
      transitionDirection: "fade",
      transitionSpeed: "smooth",
      hoverEffect: "none",
      textAlign: "center",
      lineHeight: 1.1,
      letterSpacing: 0,
      fontWeight: 900,
      textTransform: "none",
      italic: false,
    };
    const key =
      targetLayerId === "bg" ? "bgLayer" : targetLayerId === "fg" ? "fgLayer" : "midLayer";
    const existing = config[key]?.textObjects || [];
    updateLayerProps({ isEnabled: true, textObjects: [...existing, newText] }, targetLayerId);
    setActiveLayerId(targetLayerId);
    setActiveObjectId(newText.id);
    setIsLayersMenuOpen(false);
    setIsTooltipOpen(true);
    soundManager.playClick(0.08);
  };

  const handleDeleteObject = (layerId: HeroLayerId, objectId: string) => {
    if (layerId === "backdrop" || objectId === "graphic") return;
    const key = layerId === "bg" ? "bgLayer" : layerId === "fg" ? "fgLayer" : "midLayer";
    const base = config[key];
    if (!base) return;
    updateLayerProps(
      {
        graphicObjects: (base.graphicObjects || []).filter((g) => g.id !== objectId),
        textObjects: (base.textObjects || []).filter((t) => t.id !== objectId),
      },
      layerId
    );
    if (activeObjectId === objectId) {
      setActiveObjectId("graphic");
      setIsTooltipOpen(false);
    }
    soundManager.playClick(0.08);
  };

  const handleCopyParams = () => {
    if (!currentGraphicEntity) return;
    soundManager.playClick(0.08);
    (window as any).sym_graphic_clipboard = { ...currentGraphicEntity };
    setHasClipboard(true);
    showToast("Copied style & transform");
  };

  const handlePasteToAll = () => {
    const clipboard = (window as any).sym_graphic_clipboard;
    if (!clipboard || activeLayerId === "backdrop") return;
    soundManager.playClick(0.1);
    const params = {
      posX: clipboard.posX,
      posY: clipboard.posY,
      size: clipboard.size,
      rotation: clipboard.rotation,
      opacity: clipboard.opacity,
      transitionDirection: clipboard.transitionDirection,
      secondaryTransitionDirection: clipboard.secondaryTransitionDirection,
      transitionSpeed: clipboard.transitionSpeed,
      transitionCurve: clipboard.transitionCurve,
      customBezier: clipboard.customBezier,
      transitionDuration: clipboard.transitionDuration,
      transitionDelay: clipboard.transitionDelay,
      targetFontWeight: clipboard.targetFontWeight,
      hoverEffect: clipboard.hoverEffect,
      disableIdleAnimation: clipboard.disableIdleAnimation,
      shadow: clipboard.shadow,
      border: clipboard.border,
      stickToBottom: clipboard.stickToBottom,
      stickToBottomOffset: clipboard.stickToBottomOffset,
      mobileEnabled: clipboard.mobileEnabled,
      mobilePosX: clipboard.mobilePosX,
      mobilePosY: clipboard.mobilePosY,
      mobileSize: clipboard.mobileSize,
      mobileRotation: clipboard.mobileRotation,
      mobileStickToBottom: clipboard.mobileStickToBottom,
      mobileStickToBottomOffset: clipboard.mobileStickToBottomOffset,
      visualCenterX: clipboard.visualCenterX,
      visualCenterOffsetPx: clipboard.visualCenterOffsetPx,
      mobileVisualCenterX: clipboard.mobileVisualCenterX,
      mobileVisualCenterOffsetPx: clipboard.mobileVisualCenterOffsetPx,
    };

    setConfig((prev) => {
      const layer = prev[activeLayerKey as keyof CustomHeroConfig] as HeroLayerConfig;
      if (!layer) return prev;
      const nextLayer: HeroLayerConfig = {
        ...layer,
        ...params,
        graphicObjects: (layer.graphicObjects || []).map((g) => ({ ...g, ...params })),
      };
      return {
        ...prev,
        [activeLayerKey]: nextLayer,
        ...(activeLayerId === "mid" ? params : {}),
      };
    });
    showToast("Applied to all graphics in layer");
  };

  // Motion helpers powered by shared heroAnimations library (matches live Hero 1:1)

  const renderStudioBackdrop = (backdrop?: CustomHeroConfig["backdrop"]) => {
    if (!backdrop || !backdrop.isEnabled || !backdrop.imageUrl) return null;
    return (
      <div
        key="studio-backdrop"
        className="absolute inset-0 z-0 pointer-events-none overflow-hidden"
        style={{ opacity: backdrop.opacity ?? 1 }}
      >
        <img
          src={backdrop.imageUrl}
          alt="Studio Backdrop"
          onError={handleHeroAssetImageError}
          className="w-full h-full object-cover select-none"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  };

  const renderStudioPreviewLayer = (layer?: HeroLayerConfig, zIndex: number = 20) => {
    const hasContent =
      layer?.avatarUrl ||
      (layer?.textObjects && layer.textObjects.length > 0) ||
      (layer?.graphicObjects && layer.graphicObjects.length > 0);
    if (!layer || !layer.isEnabled || !hasContent) return null;

    const isActiveLayer = layer.id === activeLayerId;
    const isMobileMode = previewDeviceMode === "mobile";

    const layerGraphics: Array<any> = [];
    if (layer.avatarUrl) {
      layerGraphics.push({
        ...layer,
        id: "graphic",
        isMain: true,
      });
    }
    if (layer.graphicObjects && layer.graphicObjects.length > 0) {
      layer.graphicObjects.forEach((g) => {
        layerGraphics.push({ ...g, isMain: false });
      });
    }

    const isItemVisible = (target?: DeviceTarget) => {
      if (!target || target === "both") return true;
      return isMobileMode ? target === "mobile" : target === "desktop";
    };

    const visibleGraphics = layerGraphics.filter((g) => isItemVisible(g.deviceTarget));
    const isSlideshowActive = Boolean(layer.slideshowEnabled && visibleGraphics.length > 1);
    const currentSlideIdx = studioSlideIndices[layer.id] || 0;
    const safeSlideIdx = currentSlideIdx % (visibleGraphics.length || 1);
    const defaultLayerStickBottom = Boolean(layer.stickToBottom ?? layer.id === "mid");
    const graphicsToRender = isSlideshowActive
      ? [visibleGraphics[safeSlideIdx]]
      : visibleGraphics;

    return (
      <React.Fragment key={layer.id}>
        {graphicsToRender.map((item) => {
          const isSelected = isActiveLayer && activeObjectId === item.id && isTooltipOpen;
          const useMobile = Boolean(isMobileMode && item.mobileEnabled);

          const effectivePosX = useMobile && item.mobilePosX !== undefined ? item.mobilePosX : item.posX;
          const effectivePosY = useMobile && item.mobilePosY !== undefined ? item.mobilePosY : item.posY;
          const effectiveSize = useMobile && item.mobileSize !== undefined ? item.mobileSize : item.size || 180;
          const effectiveRotation = useMobile && item.mobileRotation !== undefined ? item.mobileRotation : item.rotation || 0;
          const effectiveStickBottom =
            useMobile && item.mobileStickToBottom !== undefined
              ? Boolean(item.mobileStickToBottom)
              : Boolean(item.stickToBottom ?? (item.isMain ? defaultLayerStickBottom : false));
          const baseOffset = useMobile
            ? item.mobileStickToBottomOffset ??
              layer.mobileStickToBottomOffset ??
              item.stickToBottomOffset ??
              layer.stickToBottomOffset ??
              0
            : item.stickToBottomOffset ?? layer.stickToBottomOffset ?? 0;

          const effectiveVisualCenter = isMobileMode
            ? Boolean(
                item.mobileVisualCenterX ??
                  (layer.id === "mid" ? item.visualCenterX : useMobile ? false : item.visualCenterX)
              )
            : Boolean(item.visualCenterX);
          const effectiveVisualOffset = isMobileMode
            ? Number(
                item.mobileVisualCenterOffsetPx ??
                  (layer.id === "mid"
                    ? item.visualCenterOffsetPx ?? 0
                    : useMobile
                      ? 0
                      : item.visualCenterOffsetPx ?? 0)
              )
            : Number(item.visualCenterOffsetPx ?? 0);

          const isMobileAvatarCentered = Boolean(isMobileMode && layer.id === "mid" && !useMobile);

          const posStyle: React.CSSProperties = isMobileAvatarCentered
            ? {
                left: 0,
                right: 0,
                bottom: 0,
                top: "auto",
                transformOrigin: "bottom center",
                zIndex,
              }
            : buildObjectPositionStyle({
                posX: effectivePosX,
                posY: effectivePosY,
                rotation: effectiveRotation,
                stickToBottom: effectiveStickBottom,
                bottomOffsetPx: isMobileMode ? 5 + baseOffset : baseOffset,
                visualCenterX: effectiveVisualCenter,
                visualCenterOffsetPx: effectiveVisualOffset,
                zIndex,
              });

          const isAvatarLayer = layer.id === "mid";
          const isBoundingActive = Boolean(isAvatarLayer && config.avatarInScreenBounding !== false);
          const isAvatarUnbounded = Boolean(isAvatarLayer && config.avatarInScreenBounding === false);
          const studioBoundLimit = isMobileMode ? "92cqw" : "96cqw";
          const resolvedSizePx = Math.max(30, Math.round(effectiveSize));
          const studioWidthExpr = isBoundingActive
            ? `clamp(30px, ${resolvedSizePx}px, ${studioBoundLimit})`
            : !isAvatarLayer && isMobileMode
              ? `clamp(30px, ${resolvedSizePx}px, 92cqw)`
              : `${resolvedSizePx}px`;

          return (
            <div
              key={`${layer.id}-${item.id}-${previewKey}`}
              ref={(el) => {
                const key = `${layer.id}:${item.id}`;
                if (el) elementRefs.current.set(key, el);
                else elementRefs.current.delete(key);
              }}
              className="absolute flex flex-col items-center cursor-grab active:cursor-grabbing"
              style={posStyle}
              onMouseDown={(e) =>
                startObjectPointer(
                  e,
                  layer.id,
                  item.id,
                  effectivePosX,
                  effectivePosY,
                  effectiveStickBottom,
                  baseOffset
                )
              }
              onClick={(e) => e.stopPropagation()}
            >
              <motion.div
                initial={mergeHeroEntranceInitial(
                  item.transitionDirection || "fade",
                  item.secondaryTransitionDirection
                )}
                animate={mergeHeroEntranceAnimate(
                  item.transitionDirection || "fade",
                  item.opacity ?? 1,
                  item.secondaryTransitionDirection
                )}
                transition={getHeroEntranceTransition(
                  item.transitionSpeed || "smooth",
                  item.transitionDelay ?? 0,
                  item.transitionDirection || "fade",
                  item.transitionCurve || "auto",
                  item.transitionDuration,
                  item.customBezier,
                  item.secondaryTransitionDirection
                )}
                className="flex flex-col items-center"
                style={
                  isAvatarUnbounded
                    ? { maxWidth: "none", width: "max-content" }
                    : isBoundingActive
                      ? { maxWidth: isMobileAvatarCentered ? "100%" : "96cqw" }
                      : isMobileAvatarCentered
                        ? { maxWidth: "100%" }
                        : undefined
                }
              >
              {(() => {
                const idle = getHeroIdleMotion(
                  item.hoverEffect,
                  Boolean(layer.id === "mid" || item.disableIdleAnimation),
                  isMobileAvatarCentered && effectiveRotation ? effectiveRotation : undefined,
                  item.transitionSpeed || "smooth",
                  item.transitionCurve || "auto",
                  item.transitionDuration,
                  item.customBezier
                );
                return (
              <motion.div
                animate={idle.animate}
                transition={idle.transition}
                whileHover={
                  layer.id !== "mid" && item.hoverEffect === "tilt"
                    ? { scale: 1.04, rotate: 5 }
                    : undefined
                }
                className="flex flex-col items-center relative group"
                style={
                  isAvatarUnbounded
                    ? { maxWidth: "none", width: "max-content" }
                    : isBoundingActive
                      ? { maxWidth: isMobileAvatarCentered ? "92%" : "100%" }
                      : isMobileAvatarCentered
                        ? { maxWidth: "92%" }
                        : undefined
                }
              >
                {/* Clean subtle selection outline (only when selected) */}
                <div
                  className={`absolute -inset-2 pointer-events-none transition-opacity z-40 ${
                    isSelected
                      ? "border-2 border-dashed border-brand-accent opacity-100"
                      : "border border-brand-text/0 group-hover:border-brand-accent/45 opacity-0 group-hover:opacity-100"
                  }`}
                />

                <div
                  className={`relative select-none ${
                    item.border ? "border-3 sm:border-4 border-brand-text bg-brand-surface" : ""
                  } ${item.shadow ? "shadow-[8px_8px_0px_var(--color-ink)]" : ""}`}
                  style={{
                    width: item.border || item.shadow ? studioWidthExpr : "auto",
                    height: item.border || item.shadow ? studioWidthExpr : "auto",
                    maxWidth: isAvatarUnbounded ? "none" : isBoundingActive || isMobileAvatarCentered ? "100%" : undefined,
                    overflow: "visible",
                  }}
                >
                  <img
                    src={item.avatarUrl}
                    alt={item.avatarAlt || "Layer Graphic"}
                    referrerPolicy="no-referrer"
                    onError={handleHeroAssetImageError}
                    style={{
                      width: studioWidthExpr,
                      minWidth: isAvatarUnbounded ? `${resolvedSizePx}px` : undefined,
                      maxWidth: isAvatarUnbounded
                        ? "none"
                        : isBoundingActive
                          ? studioBoundLimit
                          : isMobileAvatarCentered
                            ? "100%"
                            : undefined,
                      height: "auto",
                    }}
                    className={`${
                      item.border || item.shadow
                        ? "w-full h-full object-cover"
                        : isAvatarLayer
                          ? "object-contain object-bottom"
                          : "object-contain"
                    } select-none pointer-events-none drop-shadow-md`}
                  />
                </div>

                {(item.captionTitle || item.captionSubtitle) && (
                  <div className="mt-2 text-center pointer-events-none select-none max-w-xs space-y-0.5">
                    {item.captionTitle && (
                      <div className="inline-block px-2.5 py-0.5 bg-brand-text text-brand-bg font-mono text-[9px] font-black uppercase tracking-wider border border-brand-text shadow-[2px_2px_0px_#ff4500]">
                        {item.captionTitle}
                      </div>
                    )}
                    {item.captionSubtitle && (
                      <div className="font-mono text-[8px] font-bold uppercase tracking-widest text-brand-text/75 bg-brand-surface/90 px-2 py-0.5 border border-brand-text">
                        {item.captionSubtitle}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
                );
              })()}
              </motion.div>
            </div>
          );
        })}

        {/* Independent Text Objects */}
        {(layer.textObjects || [])
          .filter((t) => isItemVisible(t.deviceTarget))
          .map((textObj) => {
            const isSelected = isActiveLayer && activeObjectId === textObj.id && isTooltipOpen;
            const useMobile = Boolean(isMobileMode && textObj.mobileEnabled);
            const effectivePosX =
              useMobile && textObj.mobilePosX !== undefined ? textObj.mobilePosX : textObj.posX;
            const effectivePosY =
              useMobile && textObj.mobilePosY !== undefined ? textObj.mobilePosY : textObj.posY;
            const effectiveFontSize =
              useMobile && textObj.mobileFontSize !== undefined
                ? textObj.mobileFontSize
                : textObj.fontSize || 64;
            const effectiveRotation =
              useMobile && textObj.mobileRotation !== undefined
                ? textObj.mobileRotation
                : textObj.rotation || 0;
            const effectiveLineHeight =
              useMobile && textObj.mobileLineHeight !== undefined
                ? textObj.mobileLineHeight
                : textObj.lineHeight || 1.1;
            const effectiveLetterSpacing =
              useMobile && textObj.mobileLetterSpacing !== undefined
                ? textObj.mobileLetterSpacing
                : textObj.letterSpacing || 0;
            const effectiveStickBottom =
              useMobile && textObj.mobileStickToBottom !== undefined
                ? Boolean(textObj.mobileStickToBottom)
                : Boolean(textObj.stickToBottom);
            const baseOffset = useMobile
              ? textObj.mobileStickToBottomOffset ?? textObj.stickToBottomOffset ?? 0
              : textObj.stickToBottomOffset ?? 0;

            const effectiveVisualCenter = isMobileMode
              ? Boolean(textObj.mobileVisualCenterX ?? (useMobile ? false : textObj.visualCenterX))
              : Boolean(textObj.visualCenterX);
            const effectiveVisualOffset = isMobileMode
              ? Number(
                  textObj.mobileVisualCenterOffsetPx ??
                    (useMobile ? 0 : textObj.visualCenterOffsetPx ?? 0)
                )
              : Number(textObj.visualCenterOffsetPx ?? 0);

            return (
              <div
                key={`${layer.id}-text-${textObj.id}-${previewKey}`}
                ref={(el) => {
                  const key = `${layer.id}:${textObj.id}`;
                  if (el) elementRefs.current.set(key, el);
                  else elementRefs.current.delete(key);
                }}
                className="absolute flex flex-col items-center cursor-grab active:cursor-grabbing group"
                style={buildObjectPositionStyle({
                  posX: effectivePosX,
                  posY: effectivePosY,
                  rotation: effectiveRotation,
                  stickToBottom: effectiveStickBottom,
                  bottomOffsetPx: isMobileMode ? 5 + baseOffset : baseOffset,
                  visualCenterX: effectiveVisualCenter,
                  visualCenterOffsetPx: effectiveVisualOffset,
                  zIndex: zIndex + 1,
                })}
                onMouseDown={(e) =>
                  startObjectPointer(
                    e,
                    layer.id,
                    textObj.id,
                    effectivePosX,
                    effectivePosY,
                    effectiveStickBottom,
                    baseOffset
                  )
                }
                onClick={(e) => e.stopPropagation()}
              >
                <motion.div
                  initial={mergeHeroEntranceInitial(
                    textObj.transitionDirection || "fade",
                    textObj.secondaryTransitionDirection
                  )}
                  animate={mergeHeroEntranceAnimate(
                    textObj.transitionDirection || "fade",
                    textObj.opacity ?? 1,
                    textObj.secondaryTransitionDirection
                  )}
                  transition={getHeroEntranceTransition(
                    textObj.transitionSpeed || "smooth",
                    textObj.transitionDelay ?? 0,
                    textObj.transitionDirection || "fade",
                    textObj.transitionCurve || "auto",
                    textObj.transitionDuration,
                    textObj.customBezier,
                    textObj.secondaryTransitionDirection
                  )}
                >
                {(() => {
                  const isWeightAnimActive =
                    textObj.transitionDirection === "weight-rise" ||
                    textObj.secondaryTransitionDirection === "weight-rise" ||
                    (!textObj.disableIdleAnimation && textObj.hoverEffect === "weight-pulse");
                  const textIdle = getHeroIdleMotion(
                    textObj.hoverEffect,
                    Boolean(textObj.disableIdleAnimation),
                    undefined,
                    textObj.transitionSpeed || "smooth",
                    textObj.transitionCurve || "auto",
                    textObj.transitionDuration,
                    textObj.customBezier
                  );
                  return (
                <motion.div
                  animate={textIdle.animate}
                  transition={textIdle.transition}
                  whileHover={
                    textObj.hoverEffect === "tilt" ? { scale: 1.04, rotate: 4 } : undefined
                  }
                  className="whitespace-pre-line font-mono pointer-events-auto relative transition-colors duration-300"
                  style={{
                    fontSize: `${effectiveFontSize}px`,
                    color: resolveThemeAdaptiveTextColor(textObj.color),
                    textAlign: textObj.textAlign || "center",
                    lineHeight: effectiveLineHeight,
                    letterSpacing: `${effectiveLetterSpacing}px`,
                    fontWeight: isWeightAnimActive ? 300 : textObj.fontWeight || 900,
                    textTransform: textObj.textTransform || "none",
                    fontStyle: textObj.italic ? "italic" : "normal",
                  }}
                >
                  <div
                    className={`absolute -inset-2 pointer-events-none transition-opacity ${
                      isSelected
                        ? "border-2 border-dashed border-brand-accent opacity-100"
                        : "border border-brand-text/0 group-hover:border-brand-accent/45 opacity-0 group-hover:opacity-100"
                    }`}
                  />
                  <HeroAnimatedText
                    text={textObj.text}
                    direction={textObj.transitionDirection || "fade"}
                    pairedDirection={textObj.secondaryTransitionDirection}
                    speed={textObj.transitionSpeed || "smooth"}
                    curve={textObj.transitionCurve || "auto"}
                    customBezier={textObj.customBezier}
                    customDuration={textObj.transitionDuration}
                    delay={textObj.transitionDelay ?? 0}
                    hoverEffect={textObj.hoverEffect || "none"}
                    disableIdle={Boolean(textObj.disableIdleAnimation)}
                    fontSize={effectiveFontSize}
                    targetLetterSpacing={effectiveLetterSpacing}
                    baseFontWeight={textObj.fontWeight || 900}
                    targetFontWeight={textObj.targetFontWeight}
                  />
                </motion.div>
                  );
                })()}
                </motion.div>
              </div>
            );
          })}
      </React.Fragment>
    );
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-brand-bg font-mono">
        <div className="text-center space-y-2">
          <RefreshCw size={20} className="animate-spin text-brand-accent mx-auto" />
          <p className="text-[11px] font-bold uppercase tracking-widest text-brand-text/60">
            Loading Canvas
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] h-[100dvh] w-full overflow-hidden bg-brand-bg text-brand-text select-none flex flex-col">
      {/* Minimal Corner Toolbar (replaces the cluttered horizontal ribbon & side strip) */}
      <div className="fixed top-3 left-3 z-[140] flex items-center gap-1.5 bg-brand-surface/95 backdrop-blur-sm border-2 border-brand-text p-1 shadow-[3px_3px_0px_var(--color-ink)]">
        {(onClose || onTabChange) && (
          <button
            type="button"
            onClick={async () => {
              soundManager.playClick(0.08);
              await saveHeroConfig(config, userEmail, true).catch(() => {});
              if (onTabChange) onTabChange("artifacts");
              else if (onClose) onClose();
            }}
            aria-label="Back to Studio"
            title="Back to Studio"
            className="w-8 h-8 flex items-center justify-center border border-brand-text/25 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
          >
            <ArrowLeft size={14} />
          </button>
        )}

        {/* Viewport Toggle */}
        <div className="flex items-center border border-brand-text/30">
          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.06);
              setPreviewDeviceMode("desktop");
            }}
            aria-label="Desktop preview"
            title="Desktop preview"
            className={`w-8 h-8 flex items-center justify-center transition-colors cursor-pointer ${
              previewDeviceMode === "desktop"
                ? "bg-brand-text text-brand-bg"
                : "text-brand-text/60 hover:text-brand-text"
            }`}
          >
            <Monitor size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.06);
              setPreviewDeviceMode("mobile");
            }}
            aria-label="Mobile preview"
            title="Mobile preview"
            className={`w-8 h-8 flex items-center justify-center border-l border-brand-text/30 transition-colors cursor-pointer ${
              previewDeviceMode === "mobile"
                ? "bg-brand-accent text-white"
                : "text-brand-text/60 hover:text-brand-text"
            }`}
          >
            <Smartphone size={13} />
          </button>
        </div>

        {/* Undo / Redo */}
        <div className="flex items-center border border-brand-text/30">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!historyMeta.canUndo}
            aria-label="Undo (Ctrl+Z)"
            title="Undo (Ctrl+Z)"
            className="w-8 h-8 flex items-center justify-center text-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-brand-text"
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!historyMeta.canRedo}
            aria-label="Redo (Ctrl+Y)"
            title="Redo (Ctrl+Y)"
            className="w-8 h-8 flex items-center justify-center border-l border-brand-text/30 text-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-brand-text"
          >
            <Redo2 size={13} />
          </button>
        </div>

        {/* Layers & Stage Menu Trigger */}
        <button
          ref={layersBtnRef}
          type="button"
          onClick={() => {
            soundManager.playClick(0.06);
            setIsLayersMenuOpen((prev) => !prev);
          }}
          aria-expanded={isLayersMenuOpen}
          className={`h-8 px-2.5 flex items-center gap-1.5 border font-mono text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
            isLayersMenuOpen
              ? "bg-brand-text text-brand-bg border-brand-text"
              : "border-brand-text/30 hover:border-brand-text text-brand-text"
          }`}
        >
          <Layers size={12} />
          <span className="hidden sm:inline">Layers</span>
        </button>

        {/* Copy JSON */}
        <button
          type="button"
          onClick={handleCopyJson}
          aria-label="Copy JSON config"
          title="Copy JSON config"
          className={`h-8 px-2.5 flex items-center gap-1.5 border font-mono text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
            copySuccess
              ? "bg-brand-text text-brand-bg border-brand-text"
              : "border-brand-text/30 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg text-brand-text"
          }`}
        >
          {copySuccess ? <Check size={12} /> : <Copy size={12} />}
          <span className="hidden sm:inline">{copySuccess ? "Copied" : "Copy"}</span>
        </button>

        {/* Save */}
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="h-8 px-3 bg-brand-accent hover:bg-brand-text text-white font-mono text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-1"
        >
          {saveSuccess ? <Check size={12} /> : null}
          <span>{isSaving ? "Saving" : saveSuccess ? "Saved" : "Save"}</span>
        </button>

        {onViewStorefront && (
          <button
            type="button"
            onClick={async () => {
              await saveHeroConfig(config, userEmail, true).catch(() => {});
              onViewStorefront();
            }}
            aria-label="Open live site"
            title="Open live site"
            className="w-8 h-8 flex items-center justify-center border border-brand-text/25 hover:border-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
          >
            <ExternalLink size={13} />
          </button>
        )}

        <input
          ref={jsonFileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportJsonFile}
          className="hidden"
        />
      </div>

      {/* Subtle Transient Toast */}
      {toast && (
        <div className="fixed top-3 right-3 z-[240] bg-brand-text text-brand-bg border border-brand-accent px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider shadow-[3px_3px_0px_#ff4500] pointer-events-none">
          {toast}
        </div>
      )}

      {/* Full-Height Edge-to-Edge Hero Canvas Stage */}
      <div
        onClick={() => {
          setIsTooltipOpen(false);
          setIsLayersMenuOpen(false);
        }}
        className="relative w-full h-[100dvh] flex-1 overflow-hidden select-none flex items-center justify-center"
      >
        <div
          className={
            previewDeviceMode === "mobile"
              ? "h-full w-full max-w-[414px] mx-auto py-4 px-3 flex flex-col"
              : "h-full w-full relative"
          }
        >
          <div
            ref={canvasRef}
            className={`relative w-full h-full flex-1 transition-colors duration-300 ${
              config.heroUnderlyingScreen !== false ? "bg-brand-bg" : "bg-transparent"
            } ${
              previewDeviceMode === "mobile"
                ? "border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)]"
                : "border-0"
            } ${
              config.canvasOverflowVisible !== false ? "overflow-visible" : "overflow-hidden"
            } select-none`}
            style={{
              containerType: "inline-size",
              ["--hero-vh" as string]: previewDeviceMode === "mobile" ? "1svh" : "1dvh",
              ...(config.heroUnderlyingScreen !== false && config.showCanvasBoundingBox !== false
                ? {
                    backgroundImage: `radial-gradient(rgba(var(--grid-dot-color), ${
                      config.gridOpacity ?? 0.12
                    }) 1px, transparent 1px)`,
                    backgroundSize: "24px 24px",
                    backgroundPosition: "center center",
                  }
                : {}),
            }}
          >
            {/* Diagonal scrolling background preview when Hero Underlying Screen is OFF */}
            {config.heroUnderlyingScreen === false && (
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0 flex items-center justify-center"
              >
                <div
                  className="w-[240%] -rotate-[18deg] flex flex-col gap-6 whitespace-nowrap font-black text-6xl uppercase tracking-tighter text-center opacity-80"
                  style={{ color: "var(--bg-ribbon-ink)" }}
                >
                  <div>SYMBOLIC /// ARCHIVAL /// SYMBOLIC /// CONVICTION ///</div>
                  <div style={{ color: "var(--bg-ribbon-accent)" }}>
                    BE SYMBOLIC /// MAKE IT WORTH SAYING /// BE SYMBOLIC ///
                  </div>
                  <div>WHAT YOU CARRY SAYS SOMETHING /// SYMBOLIC ///</div>
                </div>
              </div>
            )}

            {/* Vertical Visual Center Guide (flashes on align or drag near center) */}
            {showCenterGuide && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1px] border-l border-dashed border-brand-accent z-[90]"
              />
            )}

            {/* Hero Layers */}
            {config.isEnabled && (
              <>
                {renderStudioBackdrop(config.backdrop)}
                {renderStudioPreviewLayer(config.bgLayer, 10)}
                {renderStudioPreviewLayer(config.midLayer, 20)}
                {renderStudioPreviewLayer(config.fgLayer, 30)}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Layers & Stage Popover */}
      <HeroLayersMenu
        isOpen={isLayersMenuOpen}
        anchorRef={layersBtnRef}
        config={config}
        activeLayerId={activeLayerId}
        activeObjectId={activeObjectId}
        isSaving={isSaving}
        onSelectLayer={(layerId) => {
          setActiveLayerId(layerId);
          updateStage({ activeEditingLayer: layerId });
          if (layerId === "backdrop") {
            setIsLayersMenuOpen(false);
            setIsTooltipOpen(true);
            setAnchorRect(null);
          }
        }}
        onToggleLayer={handleToggleLayer}
        onSelectObject={(layerId, objectId) => {
          setActiveLayerId(layerId);
          setActiveObjectId(objectId);
          setIsLayersMenuOpen(false);
          setIsTooltipOpen(true);
          window.requestAnimationFrame(() => refreshAnchorRect(layerId, objectId));
        }}
        onAddGraphic={handleAddGraphic}
        onAddText={handleAddText}
        onDeleteObject={handleDeleteObject}
        onUpdateStage={updateStage}
        onReplay={() => {
          soundManager.playToggle(0.08);
          setPreviewKey((k) => k + 1);
        }}
        onSummonAssets={handleSummonGraphics}
        onExportJson={() => {
          soundManager.playClick(0.08);
          downloadHeroConfigJson(config);
          showToast("Exported hero-config.json");
        }}
        onImportJson={() => jsonFileInputRef.current?.click()}
        onReset={handleReset}
        onClose={() => setIsLayersMenuOpen(false)}
      />

      {/* Expanding Object-Anchored Tooltip Inspector */}
      <HeroObjectTooltip
        isOpen={isTooltipOpen}
        anchorRect={anchorRect}
        activeLayerId={activeLayerId}
        activeObjectId={activeObjectId}
        deviceMode={previewDeviceMode}
        currentLayer={currentLayer}
        isMainGraphic={isMainGraphic}
        isGraphicSelected={isGraphicSelected}
        selectedSecondaryGraphic={selectedSecondaryGraphic}
        selectedTextObject={selectedTextObject}
        currentGraphicEntity={currentGraphicEntity}
        codeGraphics={codeGraphics}
        isScanningCode={isScanningCode}
        onRefreshCodeGraphics={refreshCodeGraphics}
        nudgeStep={nudgeStep}
        onNudgeStepChange={setNudgeStep}
        onNudge={handleNudge}
        onCenterVisually={handleCenterVisually}
        isAligningVisual={isAligningVisual}
        onUpdateObject={handleObjectUpdateFromTooltip}
        onUpdateLayer={(updates) => updateLayerProps(updates)}
        onUpdateBackdrop={updateBackdrop}
        onDeleteObject={
          activeLayerId !== "backdrop" && activeObjectId !== "graphic"
            ? () => handleDeleteObject(activeLayerId, activeObjectId)
            : undefined
        }
        onCopyParams={handleCopyParams}
        hasClipboard={hasClipboard}
        onPasteToAll={handlePasteToAll}
        onReplay={() => {
          soundManager.playToggle(0.08);
          setPreviewKey((k) => k + 1);
        }}
        onClose={() => setIsTooltipOpen(false)}
        getVal={getActiveObjectValue}
        avatarInScreenBounding={config.avatarInScreenBounding !== false}
        onToggleAvatarInScreenBounding={() =>
          updateStage({
            avatarInScreenBounding: config.avatarInScreenBounding === false,
          })
        }
      />
    </div>
  );
}
