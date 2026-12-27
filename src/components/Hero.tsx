import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform } from "motion/react";
import { Sliders, Sparkles, Move, Compass, ChevronDown, ArrowRight, BookOpen, X } from "lucide-react";
import { Artifact, CustomHeroConfig, HeroLayerConfig, HeroTransitionDirection, HeroTransitionSpeed, HeroHoverEffect } from "../types";
import { DEFAULT_HERO_CONFIG, getHeroConfig, getCachedHeroConfig, calculateAdaptiveStageHeight, handleHeroAssetImageError } from "../lib/heroService";
import { fetchArtifacts, getCachedArtifacts } from "../lib/artifactService";
import { useAuth } from "../lib/AuthContext";
import { soundManager } from "../lib/soundEffects";
import { usePerformanceMode } from "../lib/performanceMode";

// Tracks whether hero action tooltips have already run on this page load/reload
let heroActionTooltipsShownThisReload = false;

export interface HeroProps {
  onExplore?: () => void;
  onAbout?: () => void;
  onWhy?: () => void;
  onProductClick?: (p: any) => void;
  onOpenOwnerManager?: () => void;
}

/**
 * Calculates initial entrance position for the avatar graphic
 * based on the admin's chosen transition direction.
 */
function getEntranceInitial(dir: HeroTransitionDirection) {
  switch (dir) {
    case "bottom":
      return { y: "40vh", opacity: 0, scale: 0.96 };
    case "top":
      return { y: "-40vh", opacity: 0, scale: 0.96 };
    case "left":
      return { x: "-40vw", opacity: 0, scale: 0.96 };
    case "right":
      return { x: "40vw", opacity: 0, scale: 0.96 };
    case "scale":
      return { scale: 0.8, opacity: 0 };
    case "fade":
    default:
      return { opacity: 0, scale: 0.98 };
  }
}

function getExitInitial(dir: HeroTransitionDirection) {
  switch (dir) {
    case "bottom":
      return { y: "40vh", opacity: 0, scale: 0.96 };
    case "top":
      return { y: "-40vh", opacity: 0, scale: 0.96 };
    case "left":
      return { x: "40vw", opacity: 0, scale: 0.96 };
    case "right":
      return { x: "-40vw", opacity: 0, scale: 0.96 };
    case "scale":
      return { scale: 0.8, opacity: 0 };
    case "fade":
    default:
      return { opacity: 0, scale: 0.98 };
  }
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
 * Calculates transition timing and easing based on the selected speed mode
 */
function getTransitionSettings(speed: HeroTransitionSpeed, delay: number = 0.15) {
  switch (speed) {
    case "snappy":
      return { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const, delay };
    case "smooth":
      return { duration: 0.95, ease: [0.25, 0.1, 0.25, 1] as const, delay };
    case "dramatic":
      return { duration: 1.45, ease: [0.16, 1, 0.3, 1] as const, delay };
    case "spring":
    default:
      return { type: "spring" as const, stiffness: 300, damping: 22, delay };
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
    transitionSpeed?: HeroTransitionSpeed;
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
  isOptimizedMode,
}: LayerGraphicSlideProps & { isOptimizedMode?: boolean }) {
  // Check device target visibility
  const target = item.deviceTarget || "both";
  if (target === "desktop" && isMobile) return null;
  if (target === "mobile" && !isMobile) return null;

  // Resolve responsive coordinates & size
  const isMobileAvatarCentered = Boolean(isMobile && isAvatarLayer);
  const useMobile = Boolean(isMobile && item.mobileEnabled);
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
  
  const initialAnim = isOptimizedMode
    ? false
    : slideSettings 
      ? slideSettings.initial 
      : getEntranceInitial(item.transitionDirection || "bottom");

  const exitAnim = slideSettings 
    ? slideSettings.exit 
    : getExitInitial(item.transitionDirection || "bottom");

  const animTransition = isOptimizedMode
    ? { duration: 0.05 }
    : slideSettings 
      ? slideSettings.transition 
      : getTransitionSettings(item.transitionSpeed || "spring", item.transitionDelay || 0.15);

  const disableContinuousLoop = Boolean(isOptimizedMode || isAvatarLayer || item.disableIdleAnimation);

  return (
    <motion.div
      ref={elementRef}
      key={item.id}
      initial={initialAnim}
      animate={{
        x: 0,
        y: 0,
        scale: 1,
        opacity: item.opacity ?? 1,
      }}
      exit={exitAnim}
      transition={animTransition}
      className="absolute flex flex-col items-center select-none"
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
          : finalStickToBottom
          ? {
              left: `${finalPosX}%`,
              bottom: isMobile ? `${5 + baseOffset}px` : `${baseOffset}px`,
              top: "auto",
              transform: `translateX(-50%) rotate(${finalRotation}deg)`,
              transformOrigin: "bottom center",
              zIndex: zIndex,
            }
          : {
              left: `${finalPosX}%`,
              top: `${finalPosY}%`,
              transform: `translate(-50%, -50%) rotate(${finalRotation}deg)`,
              transformOrigin: "center",
              zIndex: zIndex,
            }
      }
    >
      <motion.div
        animate={{
          ...(
            !disableContinuousLoop && item.hoverEffect === "float"
              ? { y: [0, -10, 0] }
              : !disableContinuousLoop && item.hoverEffect === "pulse"
              ? { scale: [1, 1.025, 1] }
              : {}
          ),
          ...(isMobileAvatarCentered && finalRotation ? { rotate: finalRotation } : {}),
        }}
        transition={
          disableContinuousLoop || !item.hoverEffect || item.hoverEffect === "none" || item.hoverEffect === "tilt"
            ? { duration: 0.2 }
            : {
                repeat: Infinity,
                duration: item.hoverEffect === "float" ? 3.5 : 2.5,
                ease: "easeInOut",
              }
        }
        whileHover={
          !isOptimizedMode && !isAvatarLayer && item.hoverEffect === "tilt"
            ? { scale: 1.04, rotate: finalRotation + 5 }
            : undefined
        }
        onMouseEnter={isAvatarLayer ? undefined : () => soundManager.playHover(0.04)}
        className="flex flex-col items-center"
        style={isMobileAvatarCentered ? { maxWidth: "92%" } : undefined}
      >
        <div
          className={`relative select-none transition-all duration-300 ${
            item.border ? "border-3 sm:border-4 border-brand-text bg-brand-surface" : "bg-transparent border-0"
          } ${
            item.shadow ? "shadow-[8px_8px_0px_#000000] hover:shadow-[12px_12px_0px_#000000]" : "shadow-none"
          }`}
          style={{
            width: item.border || item.shadow ? (isMobile ? `clamp(30px, ${finalSize}px, 92vw)` : `${Math.max(30, finalSize)}px`) : "auto",
            height: item.border || item.shadow ? (isMobile ? `clamp(30px, ${finalSize}px, 92vw)` : `${Math.max(30, finalSize)}px`) : "auto",
            maxWidth: isMobileAvatarCentered ? "100%" : undefined,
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
              width: isMobile ? `clamp(30px, ${finalSize}px, 92vw)` : `${Math.max(30, finalSize)}px`,
              maxWidth: isMobileAvatarCentered ? "100%" : undefined,
              height: "auto",
            }}
            className={`${item.border || item.shadow ? "w-full h-full object-cover" : "object-contain"} select-none pointer-events-none drop-shadow-lg`}
          />

          {showCoordinates && (
            <>
              <div className="absolute top-1 left-1.5 font-mono text-[7px] sm:text-[8px] font-black text-black/70 bg-white/75 px-1 pointer-events-none">
                {isMobileAvatarCentered ? "CENTER (M)" : `+${finalPosX}X`}
              </div>
              <div className="absolute bottom-1 right-1.5 font-mono text-[7px] sm:text-[8px] font-black text-black/70 bg-white/75 px-1 pointer-events-none">
                {isMobileAvatarCentered ? "BOT (M)" : `+${finalPosY}Y`}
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
    </motion.div>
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
  isOptimizedMode = false,
}: {
  layer?: HeroLayerConfig;
  zIndex?: number;
  showCoordinates?: boolean;
  elementRef?: React.Ref<HTMLDivElement>;
  isMobile?: boolean;
  isOptimizedMode?: boolean;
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
    transitionSpeed?: HeroTransitionSpeed;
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
      transitionSpeed: layer.transitionSpeed,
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
        transitionSpeed: g.transitionSpeed,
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

  // Auto-cycle through visible graphics if slideshow is enabled (paused when optimized to save CPU & bandwidth)
  useEffect(() => {
    if (!isSlideshowActive || graphicsLenRef.current <= 1) return;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % graphicsLenRef.current);
    }, intervalSeconds * 1000);
    return () => clearInterval(timer);
  }, [isSlideshowActive, intervalSeconds]);

  // Keep slideIndex within bounds
  const safeSlideIndex = isOptimizedMode ? 0 : slideIndex % (visibleGraphics.length || 1);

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
                isOptimizedMode={isOptimizedMode}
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
              isOptimizedMode={isOptimizedMode}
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
          <motion.div
            key={textObj.id}
            initial={getEntranceInitial(textObj.transitionDirection || "fade")}
            animate={{
              x: 0,
              y: 0,
              scale: 1,
              opacity: textObj.opacity ?? 1,
            }}
            transition={getTransitionSettings(textObj.transitionSpeed || "smooth", textObj.transitionDelay || 0.2)}
            className="absolute flex flex-col items-center select-none"
            style={
              finalStickToBottom
                ? {
                    left: `${finalPosX}%`,
                    bottom: isMobile ? `${5 + baseOffset}px` : `${baseOffset}px`,
                    top: "auto",
                    transform: `translateX(-50%) rotate(${finalRotation}deg)`,
                    transformOrigin: "bottom center",
                    zIndex: zIndex + 1,
                  }
                : {
                    left: `${finalPosX}%`,
                    top: `${finalPosY}%`,
                    transform: `translate(-50%, -50%) rotate(${finalRotation}deg)`,
                    transformOrigin: "center",
                    zIndex: zIndex + 1,
                  }
            }
          >
            <motion.div
              animate={
                !isOptimizedMode && !textObj.disableIdleAnimation && textObj.hoverEffect === "float"
                  ? { y: [0, -8, 0] }
                  : !isOptimizedMode && !textObj.disableIdleAnimation && textObj.hoverEffect === "pulse"
                  ? { scale: [1, 1.05, 1] }
                  : {}
              }
              transition={{
                repeat: !isOptimizedMode && !textObj.disableIdleAnimation ? Infinity : 0,
                duration: textObj.hoverEffect === "float" ? 3.6 : 2.4,
                ease: "easeInOut",
              }}
              className="whitespace-pre-line font-mono pointer-events-auto cursor-default"
              style={{
                fontSize: `${finalFontSize || (isMobile ? 36 : 64)}px`,
                color: textObj.color || "#000000",
                textAlign: textObj.textAlign || "center",
                lineHeight: finalLineHeight,
                letterSpacing: `${finalLetterSpacing}px`,
                fontWeight: textObj.fontWeight || 900,
                textTransform: textObj.textTransform || "none",
                fontStyle: textObj.italic ? "italic" : "normal",
              }}
            >
              {textObj.text}
            </motion.div>
          </motion.div>
        );
      })}
    </React.Fragment>
  );
}

export default function Hero({ onExplore, onAbout, onWhy, onProductClick, onOpenOwnerManager }: HeroProps) {
  const navigate = useNavigate();
  const { isOwner, user } = useAuth();
  const { isOptimizedMode } = usePerformanceMode();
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
  const [showActionTooltips, setShowActionTooltips] = useState(false);
  const [artifacts, setArtifacts] = useState<Artifact[]>(() => getCachedArtifacts());

  // Subtle architectural pointer depth across hero layers (desktop + full motion only)
  const pointerNormX = useMotionValue(0);
  const pointerNormY = useMotionValue(0);
  const smoothPX = useSpring(pointerNormX, { stiffness: 120, damping: 24, mass: 0.4 });
  const smoothPY = useSpring(pointerNormY, { stiffness: 120, damping: 24, mass: 0.4 });
  const bgParallaxX = useTransform(smoothPX, [-1, 1], [-8, 8]);
  const bgParallaxY = useTransform(smoothPY, [-1, 1], [-6, 6]);
  const midParallaxX = useTransform(smoothPX, [-1, 1], [-3, 3]);
  const midParallaxY = useTransform(smoothPY, [-1, 1], [-2, 2]);
  const fgParallaxX = useTransform(smoothPX, [-1, 1], [10, -10]);
  const fgParallaxY = useTransform(smoothPY, [-1, 1], [7, -7]);

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isMobile || isOptimizedMode || !heroStageRef.current) return;
    const rect = heroStageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerNormX.set(Math.max(-1, Math.min(1, nx)));
    pointerNormY.set(Math.max(-1, Math.min(1, ny)));
  };

  const handleStageMouseLeave = () => {
    pointerNormX.set(0);
    pointerNormY.set(0);
  };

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

  // Show explanatory tooltips attached to the two action buttons 2.5s after a page reload
  useEffect(() => {
    if (config.heroButtons?.showButtons === false || heroActionTooltipsShownThisReload) {
      return;
    }

    const showTimer = setTimeout(() => {
      heroActionTooltipsShownThisReload = true;
      setShowActionTooltips(true);
    }, 2500);

    return () => clearTimeout(showTimer);
  }, [config.heroButtons?.showButtons]);

  // Vanish automatically after 7 seconds
  useEffect(() => {
    if (!showActionTooltips) return;

    const hideTimer = setTimeout(() => {
      setShowActionTooltips(false);
    }, 7000);

    return () => clearTimeout(hideTimer);
  }, [showActionTooltips]);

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

  return (
    <section 
      id="hero-canvas" 
      aria-label="Symbolic Adaptive Hero Section"
      className={`relative z-20 pt-0 px-0 w-full max-w-none border-b-2 border-brand-text select-none ${
        config.canvasOverflowVisible !== false ? "overflow-visible" : "overflow-hidden"
      }`}
    >
      {/* The Adaptive Hero Canvas Stage */}
      <div 
        ref={heroStageRef}
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
        className={`relative w-full transition-all duration-300 ${
          config.showCanvasBoundingBox !== false 
            ? "bg-white border-b-2 border-black shadow-[0_4px_0px_#000000]" 
            : "bg-transparent border-0 shadow-none"
        } ${config.canvasOverflowVisible !== false ? "overflow-visible" : "overflow-hidden"}`}
        style={{
          minHeight: isMobile ? "calc(100svh - 4rem)" : "calc(100dvh - 5rem)",
          height: isMobile ? "calc(100svh - 4rem)" : "calc(100dvh - 5rem)",
          ...(config.showCanvasBoundingBox !== false ? {
            backgroundImage: `radial-gradient(rgba(0, 0, 0, ${config.gridOpacity ?? 0.12}) 1px, transparent 1px)`,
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
          <div className="absolute bottom-3 right-3 z-30">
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

        {/* 3-Layer Hero System: Background, Middle, Foreground with subtle pointer depth parallax */}
        {config.isEnabled && (
          <>
            {/* Background Layer (Z-10) */}
            <motion.div
              style={isMobile || isOptimizedMode ? undefined : { x: bgParallaxX, y: bgParallaxY }}
              className="absolute inset-0 pointer-events-none z-10"
            >
              <div className="relative w-full h-full pointer-events-auto">
                <SingleLayerRenderer 
                  layer={config.bgLayer} 
                  zIndex={10} 
                  showCoordinates={config.showCoordinates} 
                  isMobile={isMobile}
                  isOptimizedMode={isOptimizedMode}
                />
              </div>
            </motion.div>

            {/* Avatar Layer (Z-20, Avatar Graphic Slideshow) */}
            <motion.div
              style={isMobile || isOptimizedMode ? undefined : { x: midParallaxX, y: midParallaxY }}
              className="absolute inset-0 pointer-events-none z-20"
            >
              <div className="relative w-full h-full pointer-events-auto">
                <SingleLayerRenderer 
                  layer={config.midLayer} 
                  zIndex={20} 
                  showCoordinates={config.showCoordinates} 
                  elementRef={mainGraphicRef} 
                  isMobile={isMobile}
                  isOptimizedMode={isOptimizedMode}
                />
              </div>
            </motion.div>

            {/* Foreground Layer (Z-30) */}
            <motion.div
              style={isMobile || isOptimizedMode ? undefined : { x: fgParallaxX, y: fgParallaxY }}
              className="absolute inset-0 pointer-events-none z-30"
            >
              <div className="relative w-full h-full pointer-events-auto">
                <SingleLayerRenderer 
                  layer={config.fgLayer} 
                  zIndex={30} 
                  showCoordinates={config.showCoordinates} 
                  isMobile={isMobile}
                  isOptimizedMode={isOptimizedMode}
                />
              </div>
            </motion.div>
          </>
        )}

        {/* Hero Navigation Action Buttons (with deviceTarget and mobile transforms) */}
        {(() => {
          if (config.heroButtons?.showButtons === false) return null;
          const btnTarget = config.heroButtons?.deviceTarget || "both";
          if (btnTarget === "desktop" && isMobile) return null;
          if (btnTarget === "mobile" && !isMobile) return null;

          const btnUseMobile = Boolean(isMobile && config.heroButtons?.mobileEnabled);
          const btnX = btnUseMobile ? (config.heroButtons?.mobilePosX ?? config.heroButtons?.posX ?? 50) : (config.heroButtons?.posX ?? 50);
          const btnY = btnUseMobile ? (config.heroButtons?.mobilePosY ?? config.heroButtons?.posY ?? 85) : (config.heroButtons?.posY ?? 85);

          return (
            <motion.div 
              initial={isOptimizedMode ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: isOptimizedMode ? 0 : 0.55, delay: isOptimizedMode ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="absolute z-40 flex flex-col sm:flex-row flex-wrap justify-center items-center gap-3 sm:gap-4 max-w-[calc(100%-2rem)] pointer-events-auto select-none"
              style={{
                left: `${btnX}%`,
                top: `${btnY}%`,
                transform: "translate(-50%, -50%)"
              }}
            >
            <div className="relative flex flex-col items-center">
              <AnimatePresence>
                {showActionTooltips && (
                  <motion.div
                    role="tooltip"
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 sm:left-auto sm:right-0 sm:translate-x-0 z-50 w-56 sm:w-64 bg-brand-surface-elevated text-brand-text border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] px-3.5 py-3 text-left pointer-events-auto"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-sans text-xs leading-snug text-brand-text/85">
                        Explore the studio&apos;s mission, identity, and the meaning behind our mark.
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowActionTooltips(false);
                        }}
                        aria-label="Dismiss tooltip"
                        className="text-brand-text/60 hover:text-brand-text transition-colors cursor-pointer p-0.5 shrink-0"
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </div>
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-[7px] left-1/2 -translate-x-1/2 sm:left-auto sm:right-14 sm:translate-x-0 w-3 h-3 bg-brand-surface-elevated border-r-2 border-b-2 border-brand-text rotate-45"
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => {
                  soundManager.playClick(0.14);
                  setShowActionTooltips(false);
                  if (onAbout) {
                    onAbout();
                  } else {
                    navigate(config.heroButtons?.button1Link || "/about");
                  }
                }}
                className="px-6 sm:px-8 py-3 bg-brand-accent-ink hover:bg-brand-text text-white font-sans text-xs sm:text-[13px] font-bold uppercase tracking-[0.1em] border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:shadow-[4px_4px_0px_var(--color-ink)] transition-[background-color,box-shadow,transform] flex items-center gap-2.5 cursor-pointer group whitespace-nowrap"
              >
                <span>{config.heroButtons?.button1Label || "ABOUT THE MARK"}</span>
                <ArrowRight size={15} aria-hidden="true" className="group-hover:translate-x-0.5 transition-transform" />
              </motion.button>
            </div>

            <div className="relative flex flex-col items-center">
              <AnimatePresence>
                {showActionTooltips && (
                  <motion.div
                    role="tooltip"
                    initial={{ opacity: 0, y: isMobile ? -8 : 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: isMobile ? -6 : 6, scale: 0.97 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1], delay: 0.06 }}
                    className="absolute top-full mt-3 left-1/2 -translate-x-1/2 sm:top-auto sm:mt-0 sm:bottom-full sm:mb-3 sm:left-0 sm:translate-x-0 z-50 w-56 sm:w-64 bg-brand-surface-elevated text-brand-text border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] px-3.5 py-3 text-left pointer-events-auto"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute -top-[7px] left-1/2 -translate-x-1/2 sm:top-auto sm:-bottom-[7px] sm:left-12 sm:translate-x-0 w-3 h-3 bg-brand-surface-elevated border-l-2 border-t-2 sm:border-l-0 sm:border-t-0 sm:border-r-2 sm:border-b-2 border-brand-text rotate-45"
                    />
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-sans text-xs leading-snug text-brand-text/85">
                        Read our doctrine: conviction garments built for identity, never corporate logos.
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowActionTooltips(false);
                        }}
                        aria-label="Dismiss tooltip"
                        className="text-brand-text/60 hover:text-brand-text transition-colors cursor-pointer p-0.5 shrink-0"
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => {
                  soundManager.playClick(0.12);
                  setShowActionTooltips(false);
                  if (onWhy) {
                    onWhy();
                  } else {
                    navigate(config.heroButtons?.button2Link || "/manifesto");
                  }
                }}
                className="px-6 sm:px-8 py-3 bg-brand-surface-elevated text-brand-text hover:bg-brand-text hover:text-brand-bg font-sans text-xs sm:text-[13px] font-bold uppercase tracking-[0.1em] border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:shadow-[4px_4px_0px_var(--color-ink)] transition-[background-color,color,box-shadow,transform] flex items-center gap-2.5 cursor-pointer group whitespace-nowrap"
              >
                <BookOpen size={15} aria-hidden="true" className="text-brand-accent-ink group-hover:text-brand-bg transition-colors" />
                <span>{config.heroButtons?.button2Label || "MANIFESTO"}</span>
              </motion.button>
            </div>
          </motion.div>
        );
      })()}

        {/* Scroll Indicator */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center z-20 pointer-events-none opacity-65">
          <motion.div
            animate={isOptimizedMode ? undefined : { y: [0, 5, 0] }}
            transition={isOptimizedMode ? undefined : { repeat: Infinity, duration: 2, ease: "easeInOut" }}
            className="text-brand-text/60"
          >
            <ChevronDown size={18} aria-hidden="true" />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
