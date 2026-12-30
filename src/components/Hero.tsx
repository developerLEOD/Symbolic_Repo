import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Sliders, Sparkles, Move, Compass, ChevronDown } from "lucide-react";
import { Artifact, CustomHeroConfig, HeroLayerConfig, HeroTransitionCurve, HeroTransitionDirection, HeroTransitionSpeed, HeroHoverEffect } from "../types";
import { DEFAULT_HERO_CONFIG, getHeroConfig, getCachedHeroConfig, calculateAdaptiveStageHeight, handleHeroAssetImageError, resolveThemeAdaptiveTextColor } from "../lib/heroService";
import { fetchArtifacts, getCachedArtifacts } from "../lib/artifactService";
import { useAuth } from "../lib/AuthContext";
import { soundManager } from "../lib/soundEffects";
import { usePerformanceMode } from "../lib/performanceMode";
import { useLoaderAnimationReady } from "../lib/loaderState";
import { buildObjectPositionStyle } from "../lib/heroVisualAlign";
import {
  getHeroEntranceTransition,
  getHeroIdleMotion,
  mergeHeroEntranceAnimate,
  mergeHeroEntranceExit,
  mergeHeroEntranceInitial,
} from "../lib/heroAnimations";
import HeroAnimatedText from "./HeroAnimatedText";
import { useComingSoonCampaignState } from "./ComingSoonRibbon";

export interface HeroProps {
  onExplore?: () => void;
  onAbout?: () => void;
  onWhy?: () => void;
  onProductClick?: (p: any) => void;
  onOpenOwnerManager?: () => void;
}

function getSlideshowTransitionSettings(mode?: "fade" | "slide-horizontal" | "slide-vertical" | "zoom") {
  switch (mode) {
    case "slide-horizontal":
      return {
        initial: { x: "25vw", opacity: 0, scale: 0.98 },
        exit: { x: "-25vw", opacity: 0, scale: 0.98 },
        transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1] as const },
      };
    case "slide-vertical":
      return {
        initial: { y: "25vh", opacity: 0, scale: 0.98 },
        exit: { y: "-25vh", opacity: 0, scale: 0.98 },
        transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1] as const },
      };
    case "zoom":
      return {
        initial: { scale: 0.88, opacity: 0 },
        exit: { scale: 1.08, opacity: 0 },
        transition: { duration: 0.75, ease: [0.16, 1, 0.3, 1] as const },
      };
    case "fade":
    default:
      return {
        initial: { opacity: 0, scale: 0.98 },
        exit: { opacity: 0, scale: 0.98 },
        transition: { duration: 0.65, ease: "easeInOut" as const },
      };
  }
}

/**
 * Renders the backdrop layer (full width behind everything)
 */
function renderBackdrop(backdrop?: CustomHeroConfig["backdrop"]) {
  if (!backdrop || !backdrop.isEnabled || !backdrop.imageUrl) return null;
  return (
    <div 
      className="absolute inset-0 z-0 pointer-events-none overflow-hidden"
      style={{ opacity: backdrop.opacity ?? 1 }}
    >
      <img 
        src={backdrop.imageUrl} 
        alt="Hero Backdrop" 
        className="w-full h-full object-cover select-none"
        referrerPolicy="no-referrer"
        loading="eager"
        fetchPriority="high"
        decoding="async"
        onError={handleHeroAssetImageError}
      />
    </div>
  );
}

/**
 * Layer Graphic Renderer with slideshow animation support and responsive mobile transforms
 */
interface LayerGraphicSlideProps {
  item: {
    id: string;
    avatarUrl: string;
    avatarAlt?: string;
    posX: number;
    posY: number;
    size: number;
    rotation?: number;
    opacity?: number;
    transitionDirection?: HeroTransitionDirection;
    secondaryTransitionDirection?: HeroTransitionDirection;
    transitionSpeed?: HeroTransitionSpeed;
    transitionCurve?: HeroTransitionCurve;
    customBezier?: [number, number, number, number];
    transitionDuration?: number;
    transitionDelay?: number;
    hoverEffect?: HeroHoverEffect;
    disableIdleAnimation?: boolean;
    shadow?: boolean;
    border?: boolean;
    captionTitle?: string;
    captionSubtitle?: string;
    deviceTarget?: "both" | "desktop" | "mobile";
    mobileEnabled?: boolean;
    mobilePosX?: number;
    mobilePosY?: number;
    mobileSize?: number;
    mobileRotation?: number;
    mobileStickToBottom?: boolean;
    stickToBottom?: boolean;
    stickToBottomOffset?: number;
    mobileStickToBottomOffset?: number;
    visualCenterX?: boolean;
    visualCenterOffsetPx?: number;
    mobileVisualCenterX?: boolean;
    mobileVisualCenterOffsetPx?: number;
  };
  zIndex: number;
  showCoordinates?: boolean;
  elementRef?: React.Ref<HTMLDivElement>;
  isSlideshow?: boolean;
  slideshowTransition?: "fade" | "slide-horizontal" | "slide-vertical" | "zoom";
  stickToBottom?: boolean;
  stickToBottomOffset?: number;
  mobileStickToBottomOffset?: number;
  isMobile?: boolean;
  isAvatarLayer?: boolean;
  avatarInScreenBounding?: boolean;
}

function LayerGraphicItem({ 
  item, 
  zIndex, 
  showCoordinates, 
  elementRef, 
  isSlideshow, 
  slideshowTransition, 
  stickToBottom,
  stickToBottomOffset,
  mobileStickToBottomOffset,
  isMobile,
  isAvatarLayer,
  avatarInScreenBounding = true,
  isOptimizedMode,
  animationsReady = true,
}: LayerGraphicSlideProps & { isOptimizedMode?: boolean; animationsReady?: boolean }) {
  // Check device target visibility
  const target = item.deviceTarget || "both";
  if (target === "desktop" && isMobile) return null;
  if (target === "mobile" && !isMobile) return null;

  // Resolve responsive coordinates & size
  const useMobile = Boolean(isMobile && item.mobileEnabled);
  const isMobileAvatarCentered = Boolean(isMobile && isAvatarLayer && !useMobile);
  const finalPosX = useMobile ? (item.mobilePosX ?? item.posX) : item.posX;
  const finalPosY = useMobile ? (item.mobilePosY ?? item.posY) : item.posY;
  const finalSize = useMobile ? (item.mobileSize ?? item.size) : item.size;
  const finalRotation = useMobile ? (item.mobileRotation ?? item.rotation ?? 0) : (item.rotation ?? 0);
  const finalStickToBottom = useMobile 
    ? Boolean(item.mobileStickToBottom ?? stickToBottom) 
    : Boolean(stickToBottom);
  const baseOffset = useMobile
    ? (item.mobileStickToBottomOffset ?? mobileStickToBottomOffset ?? item.stickToBottomOffset ?? stickToBottomOffset ?? 0)
    : (item.stickToBottomOffset ?? stickToBottomOffset ?? 0);

  const slideSettings = isSlideshow ? getSlideshowTransitionSettings(slideshowTransition) : null;
  
  const dir = item.transitionDirection || "bottom";
  const pairedDir = item.secondaryTransitionDirection;
  const initialAnim = isOptimizedMode
    ? false
    : slideSettings
    ? slideSettings.initial
    : mergeHeroEntranceInitial(dir, pairedDir);

  const targetAnimateProps = isOptimizedMode
    ? { opacity: item.opacity ?? 1 }
    : slideSettings
    ? { x: 0, y: 0, scale: 1, opacity: item.opacity ?? 1 }
    : mergeHeroEntranceAnimate(dir, item.opacity ?? 1, pairedDir);

  const animateProps = !animationsReady
    ? isOptimizedMode
      ? { opacity: item.opacity ?? 1 }
      : (initialAnim as Record<string, any>)
    : targetAnimateProps;

  const exitAnim = slideSettings ? slideSettings.exit : mergeHeroEntranceExit(dir, pairedDir);

  const animTransition = !animationsReady
    ? { duration: 0 }
    : isOptimizedMode
    ? { duration: 0.05 }
    : slideSettings
    ? slideSettings.transition
    : getHeroEntranceTransition(
        item.transitionSpeed || "spring",
        item.transitionDelay ?? 0.15,
        dir,
        item.transitionCurve || "auto",
        item.transitionDuration,
        item.customBezier,
        pairedDir
      );

  const disableContinuousLoop = Boolean(!animationsReady || isOptimizedMode || isAvatarLayer || item.disableIdleAnimation);
  const isBoundingActive = Boolean(isAvatarLayer && avatarInScreenBounding);
  const isAvatarUnbounded = Boolean(isAvatarLayer && !avatarInScreenBounding);
  const clampedSizeExpr = `clamp(30px, ${Math.max(30, finalSize)}px, ${isMobile ? "92vw" : "96vw"})`;
  const resolvedWidth = isBoundingActive
    ? clampedSizeExpr
    : !isAvatarLayer && isMobile
      ? `clamp(30px, ${finalSize}px, 92vw)`
      : `${Math.max(30, finalSize)}px`;

  return (
    <div
      ref={elementRef}
      key={item.id}
      className="absolute flex flex-col items-center select-none pointer-events-none"
      style={
        isMobileAvatarCentered
          ? {
              left: 0,
              right: 0,
              bottom: 0,
              top: "auto",
              transformOrigin: "bottom center",
              zIndex: zIndex,
            }
          : buildObjectPositionStyle({
              posX: finalPosX,
              posY: finalPosY,
              rotation: finalRotation,
              stickToBottom: finalStickToBottom,
              bottomOffsetPx: isMobile ? 5 + baseOffset : baseOffset,
              visualCenterX: isMobile
                ? Boolean(
                    item.mobileVisualCenterX ??
                      (isAvatarLayer ? item.visualCenterX : useMobile ? false : item.visualCenterX)
                  )
                : Boolean(item.visualCenterX),
              visualCenterOffsetPx: isMobile
                ? Number(
                    item.mobileVisualCenterOffsetPx ??
                      (isAvatarLayer
                        ? item.visualCenterOffsetPx ?? 0
                        : useMobile
                          ? 0
                          : item.visualCenterOffsetPx ?? 0)
                  )
                : Number(item.visualCenterOffsetPx ?? 0),
              zIndex,
            })
      }
    >
      <motion.div
        initial={initialAnim}
        animate={animateProps}
        exit={exitAnim}
        transition={animTransition}
        className="flex flex-col items-center"
        style={
          isAvatarUnbounded
            ? { maxWidth: "none", width: "max-content" }
            : isBoundingActive
              ? { maxWidth: isMobileAvatarCentered ? "100%" : "96vw" }
              : isMobileAvatarCentered
                ? { maxWidth: "100%" }
                : undefined
        }
      >
      {(() => {
        const idle = getHeroIdleMotion(
          item.hoverEffect,
          disableContinuousLoop,
          isMobileAvatarCentered && finalRotation ? finalRotation : undefined,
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
          !isOptimizedMode && !isAvatarLayer && item.hoverEffect === "tilt"
            ? { scale: 1.04, rotate: finalRotation + 5 }
            : undefined
        }
        onMouseEnter={isAvatarLayer ? undefined : () => soundManager.playHover(0.04)}
        className="flex flex-col items-center"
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
        <div
          className={`relative select-none transition-all duration-300 pointer-events-none ${
            item.border ? "border-3 sm:border-4 border-brand-text bg-brand-surface" : "bg-transparent border-0"
          } ${
            item.shadow ? "shadow-[8px_8px_0px_var(--color-ink)] hover:shadow-[12px_12px_0px_var(--color-ink)]" : "shadow-none"
          }`}
          style={{
            width: item.border || item.shadow ? resolvedWidth : "auto",
            height: item.border || item.shadow ? resolvedWidth : "auto",
            maxWidth: isAvatarUnbounded ? "none" : isBoundingActive || isMobileAvatarCentered ? "100%" : undefined,
            overflow: "visible",
          }}
        >
          <img 
            src={item.avatarUrl} 
            alt={item.avatarAlt || "SYMBOLIC Hero Graphic"} 
            referrerPolicy="no-referrer"
            loading="eager"
            fetchPriority="high"
            decoding="async"
            onError={handleHeroAssetImageError}
            style={{
              width: resolvedWidth,
              minWidth: isAvatarUnbounded ? `${Math.max(30, finalSize)}px` : undefined,
              maxWidth: isAvatarUnbounded
                ? "none"
                : isBoundingActive
                  ? isMobile
                    ? "92vw"
                    : "96vw"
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
            } select-none pointer-events-none drop-shadow-lg`}
          />

          {showCoordinates && (
            <>
              <div className="absolute top-1 left-1.5 font-mono text-[7px] sm:text-[8px] font-black text-brand-text/75 bg-brand-bg/85 px-1 pointer-events-none">
                {isMobileAvatarCentered ? "CENTER (M)" : `+${finalPosX}X`}
              </div>
              <div className="absolute bottom-1 right-1.5 font-mono text-[7px] sm:text-[8px] font-black text-brand-text/75 bg-brand-bg/85 px-1 pointer-events-none">
                {isMobileAvatarCentered
                  ? "BOT (M)"
                  : finalStickToBottom
                    ? `${baseOffset}px↑`
                    : `${Math.round((100 - finalPosY) * 10) / 10}%↑`}
              </div>
            </>
          )}
        </div>

        {(item.captionTitle || item.captionSubtitle) && (
          <div className="mt-3 text-center pointer-events-none select-none max-w-xs space-y-1">
            {item.captionTitle && (
              <div className="inline-block px-3 py-1 bg-brand-text text-brand-bg font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2.5px_2.5px_0px_#ff4500]">
                {item.captionTitle}
              </div>
            )}
            {item.captionSubtitle && (
              <div className="font-mono text-[8.5px] sm:text-[9.5px] font-bold uppercase tracking-widest text-brand-text/75 bg-brand-surface/90 px-2.5 py-0.5 border border-brand-text/40 shadow-sm">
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
}

/**
 * Renders an individual hero layer (Background, Middle, or Foreground)
 * Automatically supports Slideshow Cycling when layer.slideshowEnabled is true
 * and respects deviceTarget (PC/Mobile/Both) and separate mobile transforms.
 */
function SingleLayerRenderer({
  layer, 
  zIndex = 20, 
  showCoordinates,
  elementRef,
  isMobile,
  avatarInScreenBounding = true,
  isOptimizedMode = false,
  animationsReady = true,
}: {
  layer?: HeroLayerConfig;
  zIndex?: number;
  showCoordinates?: boolean;
  elementRef?: React.Ref<HTMLDivElement>;
  isMobile?: boolean;
  avatarInScreenBounding?: boolean;
  isOptimizedMode?: boolean;
  animationsReady?: boolean;
}) {
  const [slideIndex, setSlideIndex] = useState(0);

  // Gather all graphics available in this layer
  const allGraphics: Array<{
    id: string;
    avatarUrl: string;
    avatarAlt?: string;
    posX: number;
    posY: number;
    size: number;
    rotation?: number;
    opacity?: number;
    transitionDirection?: HeroTransitionDirection;
    secondaryTransitionDirection?: HeroTransitionDirection;
    transitionSpeed?: HeroTransitionSpeed;
    transitionCurve?: HeroTransitionCurve;
    customBezier?: [number, number, number, number];
    transitionDuration?: number;
    transitionDelay?: number;
    hoverEffect?: HeroHoverEffect;
    disableIdleAnimation?: boolean;
    shadow?: boolean;
    border?: boolean;
    captionTitle?: string;
    captionSubtitle?: string;
    deviceTarget?: "both" | "desktop" | "mobile";
    mobileEnabled?: boolean;
    mobilePosX?: number;
    mobilePosY?: number;
    mobileSize?: number;
    mobileRotation?: number;
    mobileStickToBottom?: boolean;
    stickToBottom?: boolean;
    stickToBottomOffset?: number;
    mobileStickToBottomOffset?: number;
    visualCenterX?: boolean;
    visualCenterOffsetPx?: number;
    mobileVisualCenterX?: boolean;
    mobileVisualCenterOffsetPx?: number;
  }> = [];

  if (layer?.avatarUrl) {
    allGraphics.push({
      id: `${layer.id}-main`,
      avatarUrl: layer.avatarUrl,
      avatarAlt: layer.avatarAlt,
      posX: layer.posX,
      posY: layer.posY,
      size: layer.size,
      rotation: layer.rotation,
      opacity: layer.opacity,
      transitionDirection: layer.transitionDirection,
      secondaryTransitionDirection: layer.secondaryTransitionDirection,
      transitionSpeed: layer.transitionSpeed,
      transitionCurve: layer.transitionCurve,
      customBezier: layer.customBezier,
      transitionDuration: layer.transitionDuration,
      transitionDelay: layer.transitionDelay,
      hoverEffect: layer.hoverEffect,
      disableIdleAnimation: layer.disableIdleAnimation,
      shadow: layer.shadow,
      border: layer.border,
      captionTitle: layer.captionTitle,
      captionSubtitle: layer.captionSubtitle,
      deviceTarget: layer.deviceTarget || "both",
      mobileEnabled: layer.mobileEnabled,
      mobilePosX: layer.mobilePosX,
      mobilePosY: layer.mobilePosY,
      mobileSize: layer.mobileSize,
      mobileRotation: layer.mobileRotation,
      mobileStickToBottom: layer.mobileStickToBottom,
      stickToBottom: layer.stickToBottom,
      stickToBottomOffset: layer.stickToBottomOffset,
      mobileStickToBottomOffset: layer.mobileStickToBottomOffset,
      visualCenterX: layer.visualCenterX,
      visualCenterOffsetPx: layer.visualCenterOffsetPx,
      mobileVisualCenterX: layer.mobileVisualCenterX,
      mobileVisualCenterOffsetPx: layer.mobileVisualCenterOffsetPx,
    });
  }

  if (layer?.graphicObjects && layer.graphicObjects.length > 0) {
    layer.graphicObjects.forEach(g => {
      allGraphics.push({
        id: g.id,
        avatarUrl: g.avatarUrl,
        avatarAlt: g.avatarAlt,
        posX: g.posX,
        posY: g.posY,
        size: g.size,
        rotation: g.rotation,
        opacity: g.opacity,
        transitionDirection: g.transitionDirection,
        secondaryTransitionDirection: g.secondaryTransitionDirection,
        transitionSpeed: g.transitionSpeed,
        transitionCurve: g.transitionCurve,
        customBezier: g.customBezier,
        transitionDuration: g.transitionDuration,
        transitionDelay: g.transitionDelay,
        hoverEffect: g.hoverEffect,
        disableIdleAnimation: g.disableIdleAnimation,
        shadow: g.shadow,
        border: g.border,
        captionTitle: g.captionTitle,
        captionSubtitle: g.captionSubtitle,
        deviceTarget: g.deviceTarget || "both",
        mobileEnabled: g.mobileEnabled,
        mobilePosX: g.mobilePosX,
        mobilePosY: g.mobilePosY,
        mobileSize: g.mobileSize,
        mobileRotation: g.mobileRotation,
        mobileStickToBottom: g.mobileStickToBottom,
        stickToBottom: g.stickToBottom,
        stickToBottomOffset: g.stickToBottomOffset,
        mobileStickToBottomOffset: g.mobileStickToBottomOffset,
        visualCenterX: g.visualCenterX,
        visualCenterOffsetPx: g.visualCenterOffsetPx,
        mobileVisualCenterX: g.mobileVisualCenterX,
        mobileVisualCenterOffsetPx: g.mobileVisualCenterOffsetPx,
      });
    });
  }

  // Filter graphics by screen visibility (desktop vs mobile)
  const visibleGraphics = allGraphics.filter(g => {
    const target = g.deviceTarget || "both";
    if (target === "desktop" && isMobile) return false;
    if (target === "mobile" && !isMobile) return false;
    return true;
  });

  const isSlideshowActive = Boolean(
    !isOptimizedMode && layer?.slideshowEnabled !== false && visibleGraphics.length > 1
  );
  const intervalSeconds = Math.max(1, layer?.slideshowInterval || 4);

  const graphicsLenRef = useRef(visibleGraphics.length);
  graphicsLenRef.current = visibleGraphics.length;

  // Auto-cycle through visible graphics if slideshow is enabled (paused while loading screen is up or optimized)
  useEffect(() => {
    if (!animationsReady || !isSlideshowActive || graphicsLenRef.current <= 1) return;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % graphicsLenRef.current);
    }, intervalSeconds * 1000);
    return () => clearInterval(timer);
  }, [animationsReady, isSlideshowActive, intervalSeconds]);

  // Keep slideIndex within bounds
  const safeSlideIndex = isOptimizedMode ? 0 : slideIndex % (visibleGraphics.length || 1);

  const prevSlideIdxRef = useRef<number>(safeSlideIndex);
  useEffect(() => {
    if (prevSlideIdxRef.current !== safeSlideIndex && isSlideshowActive) {
      soundManager.playFocusSnap(safeSlideIndex, visibleGraphics.length || 1, 0.026);
    }
    prevSlideIdxRef.current = safeSlideIndex;
  }, [safeSlideIndex, isSlideshowActive, visibleGraphics.length]);

  // Lazy-prefetch only the next upcoming slideshow graphic after initial visible hero renders
  useEffect(() => {
    if (!isSlideshowActive || visibleGraphics.length <= 1 || isOptimizedMode) return;
    const nextIdx = (safeSlideIndex + 1) % visibleGraphics.length;
    const nextUrl = visibleGraphics[nextIdx]?.avatarUrl;
    if (!nextUrl) return;

    let cancelled = false;
    const prefetchNext = () => {
      if (cancelled) return;
      const img = new Image();
      img.decoding = "async";
      img.src = nextUrl;
    };

    const delayMs = safeSlideIndex === 0 ? 1800 : 350;
    const timer = window.setTimeout(prefetchNext, delayMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isSlideshowActive, safeSlideIndex, visibleGraphics, isOptimizedMode]);

  // Filter text objects by screen visibility
  const visibleTextObjects = (layer?.textObjects || []).filter(textObj => {
    const target = textObj.deviceTarget || "both";
    if (target === "desktop" && isMobile) return false;
    if (target === "mobile" && !isMobile) return false;
    return true;
  });

  const hasContent = visibleGraphics.length > 0 || visibleTextObjects.length > 0;
  if (!layer || !layer.isEnabled || !hasContent) return null;

  return (
    <React.Fragment key={layer.id}>
      {/* Graphic Elements: Either Slideshow Cycling or Static Array */}
      {isSlideshowActive ? (
        <>
          <AnimatePresence mode="wait">
            {visibleGraphics[safeSlideIndex] && (
              <LayerGraphicItem
                key={visibleGraphics[safeSlideIndex].id}
                item={visibleGraphics[safeSlideIndex]}
                zIndex={zIndex}
                showCoordinates={showCoordinates}
                elementRef={elementRef}
                isSlideshow={true}
                slideshowTransition={layer.slideshowTransition || "fade"}
                stickToBottom={visibleGraphics[safeSlideIndex].stickToBottom ?? (layer.id === "mid")}
                stickToBottomOffset={visibleGraphics[safeSlideIndex].stickToBottomOffset ?? layer.stickToBottomOffset}
                mobileStickToBottomOffset={visibleGraphics[safeSlideIndex].mobileStickToBottomOffset ?? layer.mobileStickToBottomOffset}
                isMobile={isMobile}
                isAvatarLayer={layer.id === "mid"}
                avatarInScreenBounding={avatarInScreenBounding}
                isOptimizedMode={isOptimizedMode}
                animationsReady={animationsReady}
              />
            )}
          </AnimatePresence>

        </>
      ) : (
        <>
          {(isOptimizedMode && layer.slideshowEnabled !== false && visibleGraphics.length > 1
            ? visibleGraphics.slice(0, 1)
            : visibleGraphics
          ).map((item, idx) => (
            <LayerGraphicItem
              key={item.id}
              item={item}
              zIndex={zIndex}
              showCoordinates={showCoordinates}
              elementRef={idx === 0 ? elementRef : undefined}
              isSlideshow={false}
              slideshowTransition={layer.slideshowTransition || "fade"}
              stickToBottom={item.stickToBottom ?? (layer.id === "mid")}
              stickToBottomOffset={item.stickToBottomOffset ?? layer.stickToBottomOffset}
              mobileStickToBottomOffset={item.mobileStickToBottomOffset ?? layer.mobileStickToBottomOffset}
              isMobile={isMobile}
              isAvatarLayer={layer.id === "mid"}
              avatarInScreenBounding={avatarInScreenBounding}
              isOptimizedMode={isOptimizedMode}
              animationsReady={animationsReady}
            />
          ))}
        </>
      )}

      {/* Independent Text Objects with responsive mobile transforms */}
      {visibleTextObjects.map(textObj => {
        const useMobile = Boolean(isMobile && textObj.mobileEnabled);
        const finalPosX = useMobile ? (textObj.mobilePosX ?? textObj.posX) : textObj.posX;
        const finalPosY = useMobile ? (textObj.mobilePosY ?? textObj.posY) : textObj.posY;
        const finalFontSize = useMobile ? (textObj.mobileFontSize ?? textObj.fontSize) : textObj.fontSize;
        const finalRotation = useMobile ? (textObj.mobileRotation ?? textObj.rotation ?? 0) : (textObj.rotation ?? 0);
        const finalLineHeight = useMobile ? (textObj.mobileLineHeight ?? textObj.lineHeight ?? 1.1) : (textObj.lineHeight ?? 1.1);
        const finalLetterSpacing = useMobile ? (textObj.mobileLetterSpacing ?? textObj.letterSpacing ?? 0) : (textObj.letterSpacing ?? 0);

        const finalStickToBottom = useMobile 
          ? Boolean(textObj.mobileStickToBottom ?? textObj.stickToBottom) 
          : Boolean(textObj.stickToBottom);
        const baseOffset = useMobile
          ? (textObj.mobileStickToBottomOffset ?? textObj.stickToBottomOffset ?? 0)
          : (textObj.stickToBottomOffset ?? 0);

        return (
          <div
            key={textObj.id}
            className="absolute flex flex-col items-center select-none"
            style={buildObjectPositionStyle({
              posX: finalPosX,
              posY: finalPosY,
              rotation: finalRotation,
              stickToBottom: finalStickToBottom,
              bottomOffsetPx: isMobile ? 5 + baseOffset : baseOffset,
              visualCenterX: isMobile
                ? Boolean(textObj.mobileVisualCenterX ?? (useMobile ? false : textObj.visualCenterX))
                : Boolean(textObj.visualCenterX),
              visualCenterOffsetPx: isMobile
                ? Number(textObj.mobileVisualCenterOffsetPx ?? (useMobile ? 0 : textObj.visualCenterOffsetPx ?? 0))
                : Number(textObj.visualCenterOffsetPx ?? 0),
              zIndex: zIndex + 1,
            })}
          >
            <motion.div
              initial={
                isOptimizedMode
                  ? false
                  : mergeHeroEntranceInitial(
                      textObj.transitionDirection || "fade",
                      textObj.secondaryTransitionDirection
                    )
              }
              animate={
                isOptimizedMode
                  ? { opacity: textObj.opacity ?? 1 }
                  : !animationsReady
                  ? mergeHeroEntranceInitial(
                      textObj.transitionDirection || "fade",
                      textObj.secondaryTransitionDirection
                    )
                  : mergeHeroEntranceAnimate(
                      textObj.transitionDirection || "fade",
                      textObj.opacity ?? 1,
                      textObj.secondaryTransitionDirection
                    )
              }
              transition={
                !animationsReady
                  ? { duration: 0 }
                  : isOptimizedMode
                  ? { duration: 0.05 }
                  : getHeroEntranceTransition(
                      textObj.transitionSpeed || "smooth",
                      textObj.transitionDelay ?? 0.2,
                      textObj.transitionDirection || "fade",
                      textObj.transitionCurve || "auto",
                      textObj.transitionDuration,
                      textObj.customBezier,
                      textObj.secondaryTransitionDirection
                    )
              }
            >
            {(() => {
              const isWeightAnimActive =
                textObj.transitionDirection === "weight-rise" ||
                textObj.secondaryTransitionDirection === "weight-rise" ||
                (!isOptimizedMode &&
                  !textObj.disableIdleAnimation &&
                  textObj.hoverEffect === "weight-pulse");
              const textIdle = getHeroIdleMotion(
                textObj.hoverEffect,
                Boolean(!animationsReady || isOptimizedMode || textObj.disableIdleAnimation),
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
                !isOptimizedMode && textObj.hoverEffect === "tilt"
                  ? { scale: 1.04, rotate: 4 }
                  : undefined
              }
              className="whitespace-pre-line font-mono pointer-events-auto cursor-default transition-colors duration-300"
              style={{
                fontSize: `${finalFontSize || (isMobile ? 36 : 64)}px`,
                color: resolveThemeAdaptiveTextColor(textObj.color),
                textAlign: textObj.textAlign || "center",
                lineHeight: finalLineHeight,
                letterSpacing: `${finalLetterSpacing}px`,
                fontWeight: isWeightAnimActive ? 300 : textObj.fontWeight || 900,
                textTransform: textObj.textTransform || "none",
                fontStyle: textObj.italic ? "italic" : "normal",
              }}
            >
              <HeroAnimatedText
                text={textObj.text}
                direction={textObj.transitionDirection || "fade"}
                pairedDirection={textObj.secondaryTransitionDirection}
                speed={textObj.transitionSpeed || "smooth"}
                curve={textObj.transitionCurve || "auto"}
                customBezier={textObj.customBezier}
                customDuration={textObj.transitionDuration}
                delay={textObj.transitionDelay ?? 0.2}
                hoverEffect={textObj.hoverEffect || "none"}
                disableIdle={Boolean(!animationsReady || isOptimizedMode || textObj.disableIdleAnimation)}
                paused={!animationsReady}
                fontSize={finalFontSize || (isMobile ? 36 : 64)}
                targetLetterSpacing={finalLetterSpacing}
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
}

export default function Hero({ onOpenOwnerManager }: HeroProps) {
  const { isOwner, user } = useAuth();
  const { isOptimizedMode } = usePerformanceMode();
  const animationsReady = useLoaderAnimationReady();
  const { isActive: isComingSoonActive } = useComingSoonCampaignState();
  const [config, setConfig] = useState<CustomHeroConfig>(() => getCachedHeroConfig());
  
  // Real-time responsive device detector (mobile vs desktop)
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < 768;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const heroStageRef = useRef<HTMLDivElement>(null);
  const mainGraphicRef = useRef<HTMLDivElement>(null);
  const [measuredLowestHeight, setMeasuredLowestHeight] = useState<number | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>(() => getCachedArtifacts());

  // Load artifacts to drive the Hero Launch Announcement Ribbon for upcoming releases
  useEffect(() => {
    let active = true;
    const syncArtifacts = () => {
      fetchArtifacts().then((list) => {
        if (active) setArtifacts(list);
      }).catch(() => {});
    };
    syncArtifacts();

    const handleArtifactsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Artifact[]>)?.detail;
      if (active && Array.isArray(detail)) {
        setArtifacts(detail);
      } else {
        syncArtifacts();
      }
    };

    window.addEventListener("sym_artifacts_updated", handleArtifactsUpdated);
    return () => {
      active = false;
      window.removeEventListener("sym_artifacts_updated", handleArtifactsUpdated);
    };
  }, []);

  // Load hero metadata once on mount from the canonical JSON configuration file
  // and listen for manual studio update events without polling or Firestore leakage
  useEffect(() => {
    let mounted = true;
    const fetchLatest = () => {
      getHeroConfig().then((loadedConfig) => {
        if (mounted) {
          setConfig(loadedConfig);
        }
      });
    };

    fetchLatest();

    const handleConfigEvent = (e: any) => {
      if (mounted && e?.detail) {
        setConfig(e.detail);
      } else {
        fetchLatest();
      }
    };

    window.addEventListener("sym_hero_config_updated", handleConfigEvent);

    return () => {
      mounted = false;
      window.removeEventListener("sym_hero_config_updated", handleConfigEvent);
    };
  }, []);

  // Measure DOM lowest pixel of the MAIN graphic
  useEffect(() => {
    const measureLowestPixel = () => {
      if (!heroStageRef.current || !mainGraphicRef.current) return;
      const stageTop = heroStageRef.current.getBoundingClientRect().top;
      const graphicBottom = mainGraphicRef.current.getBoundingClientRect().bottom;
      const measuredHeight = graphicBottom - stageTop + 0; // 0px bottom architectural padding
      if (measuredHeight > 0) {
        setMeasuredLowestHeight(Math.ceil(measuredHeight));
      }
    };

    measureLowestPixel();
    const timer = setTimeout(measureLowestPixel, 300);

    window.addEventListener("resize", measureLowestPixel);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", measureLowestPixel);
    };
  }, [config, isMobile]);



  // Calculated adaptive stage height from formula (with mobile-awareness)
  const calculatedHeight = calculateAdaptiveStageHeight(config, isMobile);
  
  // Final stage height adapts automatically to the lowest pixel of the MAIN graphic
  const finalCanvasHeight = measuredLowestHeight || calculatedHeight;

  const stageTopPx = (isMobile ? 56 : 64) + (isComingSoonActive ? 28 : 0);

  return (
    <section 
      id="hero-canvas" 
      aria-label="Symbolic Adaptive Hero Section"
      className="relative pt-0 px-0 w-full max-w-none border-b-2 border-brand-text select-none overflow-visible"
    >
      {/* The Adaptive Hero Canvas Stage */}
      <div 
        ref={heroStageRef}
        className={`relative w-full transition-all duration-300 ${
          config.heroUnderlyingScreen !== false ? "bg-brand-bg" : "bg-transparent"
        } ${
          config.showCanvasBoundingBox !== false 
            ? "border-b-2 border-brand-text shadow-[0_4px_0px_var(--color-ink)]" 
            : "border-0 shadow-none"
        } overflow-visible`}
        style={{
          ["--hero-vh" as string]: isMobile ? "1svh" : "1dvh",
          minHeight: `calc(${isMobile ? "100svh" : "100dvh"} - ${stageTopPx}px)`,
          height: `calc(${isMobile ? "100svh" : "100dvh"} - ${stageTopPx}px)`,
          ...(config.heroUnderlyingScreen !== false && config.showCanvasBoundingBox !== false ? {
            backgroundImage: `radial-gradient(rgba(var(--grid-dot-color), ${config.gridOpacity ?? 0.12}) 1px, transparent 1px)`,
            backgroundSize: "28px 28px",
            backgroundPosition: "center center",
          } : {})
        }}
      >
        {/* Subtle Architectural Grid Coordinates & Origin Tags */}
        {config.showCoordinates && (
          <div className="absolute inset-0 pointer-events-none select-none z-10">
            <span className="absolute top-2.5 left-3 font-mono text-[8.5px] sm:text-[9px] font-black tracking-widest text-brand-text/30">
              + CANVAS_ORIGIN [0, 0]
            </span>
            <span className="absolute top-2.5 right-3 font-mono text-[8.5px] sm:text-[9px] font-black tracking-widest text-brand-text/30">
              // STAGE: ACTIVE
            </span>
            <span className="absolute bottom-2.5 left-3 font-mono text-[8.5px] sm:text-[9px] font-black tracking-widest text-brand-text/30">
              + [X:{config.posX}%, Y:{config.posY}%]
            </span>
            <span className="absolute bottom-2.5 right-3 font-mono text-[8.5px] sm:text-[9px] font-black tracking-widest text-brand-text/30">
              SYMBOLIC // MONOLITH
            </span>

            {/* Center Reticle Guideline */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 opacity-15 flex items-center justify-center">
              <div className="w-full h-[1px] bg-brand-text" />
              <div className="h-full w-[1px] bg-brand-text absolute" />
            </div>
          </div>
        )}

        {/* The Backdrop Layer (Z-0) */}
        {renderBackdrop(config.backdrop)}

        {/* Admin Quick Controller Jump Button (Visible to Authenticated Owners) */}
        {isOwner && onOpenOwnerManager && (
          <div className="absolute bottom-3 right-3 z-[54]">
            <button
              type="button"
              onClick={() => {
                soundManager.playClick(0.1);
                onOpenOwnerManager();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface-elevated hover:bg-brand-text hover:text-brand-bg text-brand-text border border-brand-text shadow-[2px_2px_0px_var(--color-accent-ink)] text-[11px] font-sans font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer"
              title="Open Hero Studio Controller"
            >
              <Compass size={13} aria-hidden="true" className="text-brand-accent-ink shrink-0" />
              <span>Customize Hero</span>
            </button>
          </div>
        )}

        {/* 3-Layer Hero System: Background, Middle, Foreground */}
        {config.isEnabled && (
          <>
            {/* Background Layer (Z-10) */}
            <div
              className={`absolute inset-0 pointer-events-none z-10 ${
                config.canvasOverflowVisible === false ? "overflow-hidden" : "overflow-visible"
              }`}
            >
              <div className="relative w-full h-full pointer-events-none">
                <SingleLayerRenderer 
                  layer={config.bgLayer} 
                  zIndex={10} 
                  showCoordinates={config.showCoordinates} 
                  isMobile={isMobile}
                  isOptimizedMode={isOptimizedMode}
                  animationsReady={animationsReady}
                />
              </div>
            </div>

            {/* Avatar Layer (Z-52, overlaps header at z-50 while staying pointer-events-none) */}
            <div
              className="absolute inset-0 pointer-events-none z-[52] overflow-visible"
              style={
                config.canvasOverflowVisible === false
                  ? { clipPath: "inset(-100vh 0 0 0)" }
                  : undefined
              }
            >
              <div className="relative w-full h-full pointer-events-none">
                <SingleLayerRenderer 
                  layer={config.midLayer} 
                  zIndex={52} 
                  showCoordinates={config.showCoordinates} 
                  elementRef={mainGraphicRef} 
                  isMobile={isMobile}
                  avatarInScreenBounding={config.avatarInScreenBounding !== false}
                  isOptimizedMode={isOptimizedMode}
                  animationsReady={animationsReady}
                />
              </div>
            </div>

            {/* Foreground Layer (Z-53, stays above Avatar and below Coming Soon Ribbon) */}
            <div
              className="absolute inset-0 pointer-events-none z-[53] overflow-visible"
              style={
                config.canvasOverflowVisible === false
                  ? { clipPath: "inset(-100vh 0 0 0)" }
                  : undefined
              }
            >
              <div className="relative w-full h-full pointer-events-none">
                <SingleLayerRenderer 
                  layer={config.fgLayer} 
                  zIndex={53} 
                  showCoordinates={config.showCoordinates} 
                  isMobile={isMobile}
                  isOptimizedMode={isOptimizedMode}
                  animationsReady={animationsReady}
                />
              </div>
            </div>
          </>
        )}

        {/* Scroll Indicator */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center z-20 pointer-events-none opacity-65">
          <motion.div
            animate={!animationsReady || isOptimizedMode ? undefined : { y: [0, 5, 0] }}
            transition={!animationsReady || isOptimizedMode ? undefined : { repeat: Infinity, duration: 2, ease: "easeInOut" }}
            className="text-brand-text/60"
          >
            <ChevronDown size={18} aria-hidden="true" />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
