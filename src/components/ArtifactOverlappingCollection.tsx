import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useMotionValue, useSpring } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  MoveRight,
  ShoppingBag,
  RotateCcw,
  Bookmark,
} from "lucide-react";
import { Artifact, ArtifactVariant, Specimen, Product, Category } from "../types";
import { resolveProductImages, normalizeProductCategory, STUDIO_FALLBACK_IMAGE } from "../lib/productService";
import { isArtifactComingSoon, formatArtifactSequenceLabel } from "../lib/artifactService";
import { buildSpecimenAngleSequence } from "../lib/specimenAngles";
import { soundManager } from "../lib/soundEffects";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import ArtifactVariantThumbnailStack, {
  VariantAvailabilityBanner,
  getVariantStackStep,
} from "./ArtifactVariantThumbnailStack";
import { useSpecimenTrackingMap } from "../lib/specimenTrackingService";
import {
  getArtifactVariantAvailabilityState,
  getGrantedSpecimensForVariant,
  useRealtimeNow,
} from "../lib/variantAvailability";
import { useAuth } from "../lib/AuthContext";
import {
  DEFAULT_ARTIFACT_DIMENSIONS,
  getExhibitionFrameSize,
  getMiniStackFrameSize,
  useImageDimensions,
} from "../lib/artifactFrameSizing";
import { usePerformanceMode } from "../lib/performanceMode";
import { useWishlist } from "../lib/wishlistService";

interface ArtifactOverlappingCollectionProps {
  artifacts?: Artifact[];
  specimens?: Specimen[];
  products?: Product[];
  categories?: Category[];
  onProductClick: (entity: Artifact | Product, specimenId?: string, variantId?: string) => void;
  onAcquireClick?: (entity: Artifact | Product, specimenId?: string, variantId?: string) => void;
}

interface DisplayArtifact {
  id: string;
  artifactId: string;
  name: string;
  inscription?: string;
  concept?: string;
  symbolicTagline?: string;
  wearingCommunicates?: string;
  collectionName?: string;
  graphic: string;
  specimens: Specimen[];
  variants: ArtifactVariant[];
  rawEntity: Artifact | Product;
  isComingSoon?: boolean;
  isDraft?: boolean;
  launchDate?: string;
  launchAnnouncement?: string;
}

// Curated architectural vertical & angular offsets to simulate physical exhibition
const SPECIMEN_OFFSETS = [
  { y: -12, rotate: -0.7 },
  { y: 16, rotate: 0.8 },
  { y: -8, rotate: -0.4 },
  { y: 14, rotate: 0.6 },
  { y: -16, rotate: -0.8 },
  { y: 10, rotate: 0.5 },
  { y: -6, rotate: -0.5 },
  { y: 18, rotate: 0.7 },
  { y: -10, rotate: -0.6 },
  { y: 12, rotate: 0.8 },
];

const MINI_STACK_OFFSETS = [
  { y: -3, rotate: -4.2 },
  { y: 4, rotate: 3.1 },
  { y: -2, rotate: -2.6 },
  { y: 5, rotate: 4.4 },
  { y: -4, rotate: -3.5 },
  { y: 3, rotate: 2.4 },
];

function stripGenericArtifactPlaceholder(value?: string, artifactName?: string): string {
  const trimmed = (value || "").trim();
  if (!trimmed) return "";
  const normalized = trimmed.toLowerCase().replace(/\.+$/, "").trim();
  const cleanName = (artifactName || "").trim().toLowerCase();
  if (
    normalized === "symbolic artifact" ||
    (cleanName && normalized === `${cleanName} symbolic artifact`)
  ) {
    return "";
  }
  return trimmed;
}

export default function ArtifactOverlappingCollection({
  artifacts,
  specimens = [],
  products,
  categories = [],
  onProductClick,
  onAcquireClick,
}: ArtifactOverlappingCollectionProps) {
  const { isOwner } = useAuth();
  const { isOptimizedMode } = usePerformanceMode();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const trackingMap = useSpecimenTrackingMap();
  const navigate = useNavigate();

  const triggerAcquire = useCallback(
    (entity: Artifact | Product, specimenId?: string, variantId?: string) => {
      if (onAcquireClick) {
        onAcquireClick(entity, specimenId, variantId);
      } else {
        const ent: any = entity;
        const identifier = ent.artifactId || ent.productId || ent.sku || ent.id;
        const params = new URLSearchParams();
        if (specimenId) params.set("specimen", specimenId);
        if (variantId) params.set("variant", variantId);
        const q = params.toString();
        navigate(q ? `/artifact/${identifier}?${q}` : `/artifact/${identifier}`);
      }
    },
    [onAcquireClick, navigate]
  );

  // Viewport width tracking for responsive orientation-balanced frame sizing
  const [viewportWidth, setViewportWidth] = useState<number>(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth;
    }
    return 1280;
  });
  const isMobile = viewportWidth < 768;

  useEffect(() => {
    const handleResize = () => {
      setViewportWidth(window.innerWidth);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Transform input into DisplayArtifact items
  const displayItems = useMemo<DisplayArtifact[]>(() => {
    if (artifacts && artifacts.length > 0) {
      return artifacts.map((art) => {
        const childSpecs = specimens.filter(
          (s) =>
            s.parentArtifactId === art.id ||
            s.parentArtifactId === art.artifactId ||
            art.specimenIds?.includes(s.id)
        );
        return {
          id: art.id,
          artifactId: art.artifactId || `ART-${art.id.slice(0, 4).toUpperCase()}`,
          name: art.name,
          inscription: art.inscription,
          concept:
            stripGenericArtifactPlaceholder(art.concept, art.name) ||
            stripGenericArtifactPlaceholder(art.shortDescription, art.name),
          symbolicTagline:
            stripGenericArtifactPlaceholder(art.symbolicTagline, art.name) ||
            stripGenericArtifactPlaceholder(art.concept, art.name),
          wearingCommunicates: (art as any).wearingCommunicates || art.pillar3Communicates,
          collectionName: art.collectionName || "CANONICAL",
          graphic: art.graphic || art.images?.[0] || STUDIO_FALLBACK_IMAGE,
          specimens: childSpecs,
          variants: Array.isArray(art.variants) ? art.variants : [],
          rawEntity: art,
          isComingSoon: isArtifactComingSoon(art),
          isDraft: art.status === "draft",
          launchDate: art.launchDate || "",
          launchAnnouncement: art.launchAnnouncement || "",
        };
      });
    }

    // Fallback if only legacy products are passed: group by parentArtifactId or name
    if (products && products.length > 0) {
      const grouped = new Map<string, Product[]>();
      products.forEach((p) => {
        const groupKey = p.parentArtifactId || p.name.split(" - ")[0].split(" // ")[0];
        if (!grouped.has(groupKey)) {
          grouped.set(groupKey, []);
        }
        grouped.get(groupKey)!.push(p);
      });

      return Array.from(grouped.entries()).map(([key, groupProds], idx) => {
        const first = groupProds[0];
        const synthSpecimens: Specimen[] = groupProds.map((p) => ({
          id: p.id,
          parentArtifactId: key,
          sku: p.sku || p.productId || `SP-${p.id}`,
          medium: (categories.find((c) => c.id === p.categoryId)?.label || normalizeProductCategory(p)).toUpperCase(),
          material: p.material || "PREMIUM STRUCTURE",
          fit: p.fit || "RELAXED ARCHIVAL FIT",
          price: p.price,
          availability: p.inventory > 0,
          inventory: p.inventory,
          status: (p.status === "coming-soon" ? "allotted" : p.inventory > 0 ? "available" : "sold_out") as any,
          images: resolveProductImages(p),
          thumbnailImage: p.thumbnailImage || resolveProductImages(p)[0],
          edition: p.edition || "ARCHIVAL EDITION",
        }));

        return {
          id: first.id,
          artifactId: first.productId || `ART-${String(idx + 1).padStart(2, "0")}`,
          name: key,
          inscription: first.inscription,
          concept: (first as any).story || first.description,
          symbolicTagline: first.symbolicTagline || first.wearingCommunicates,
          wearingCommunicates: first.wearingCommunicates,
          collectionName: first.collectionName || "CANONICAL",
          graphic: first.graphic || resolveProductImages(first)[0] || STUDIO_FALLBACK_IMAGE,
          specimens: synthSpecimens,
          variants: [],
          rawEntity: first,
          isComingSoon: isArtifactComingSoon(first),
        };
      });
    }

    return [];
  }, [artifacts, specimens, products, categories]);

  // Track active Variant (artifactId -> variantId | null) & active Specimen preview (artifactId -> specimenId | null)
  const [selectedVariantMap, setSelectedVariantMap] = useState<Record<string, string | null>>({});
  const [selectedSpecimenMap, setSelectedSpecimenMap] = useState<Record<string, string | null>>({});
  const [desktopHoverCycleIndex, setDesktopHoverCycleIndex] = useState(0);

  const hasTimedVariants = useMemo(
    () =>
      displayItems.some((item) =>
        item.variants.some((v) => v.availabilityRule === "release_window" || Boolean(v.releaseWindowEnd))
      ),
    [displayItems]
  );
  const nowMs = useRealtimeNow(hasTimedVariants);

  // Desktop & Mobile scroll-activation state for joint main + satellite preview loading
  const sectionRef = useRef<HTMLDivElement>(null);
  const mobileRootRef = useRef<HTMLDivElement>(null);
  const [hasScrolledToCollection, setHasScrolledToCollection] = useState(false);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const hasUserInteractedRef = useRef(false);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (hasScrolledToCollection || typeof window === "undefined") return;
    const targetEl =
      document.getElementById("catalog-section") ||
      sectionRef.current ||
      mobileRootRef.current;

    if (!targetEl || typeof IntersectionObserver === "undefined") {
      setHasScrolledToCollection(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasScrolledToCollection(true);
          observer.disconnect();
        }
      },
      { rootMargin: "350px 0px", threshold: 0.01 }
    );
    observer.observe(targetEl);
    return () => observer.disconnect();
  }, [hasScrolledToCollection, isMobile]);

  // Jointly load main artifact/variant previews along with orbiting satellite specimen images on scroll
  useEffect(() => {
    if (isOptimizedMode || !hasScrolledToCollection || displayItems.length === 0) return;

    const urlsToWarm: string[] = [];
    const queueUrl = (u?: string) => {
      if (u && !preloadedUrlsRef.current.has(u) && !urlsToWarm.includes(u)) {
        urlsToWarm.push(u);
      }
    };

    displayItems.forEach((item) => {
      if (item.isComingSoon) return;
      queueUrl(item.graphic);
      item.variants.forEach((v) => queueUrl(v.thumbnail));
      const { grantedEntries } = getGrantedSpecimensForVariant
        ? { grantedEntries: getGrantedSpecimensForVariant(null, item.specimens) }
        : { grantedEntries: [] };
      grantedEntries.forEach(({ specimen, images }) => {
        queueUrl(images?.[0] || specimen.thumbnailImage);
      });
    });

    if (urlsToWarm.length === 0) return;

    const timers: number[] = [];
    urlsToWarm.forEach((url, idx) => {
      const id = window.setTimeout(() => {
        if (preloadedUrlsRef.current.has(url)) return;
        preloadedUrlsRef.current.add(url);
        const img = new Image();
        img.decoding = "async";
        img.src = url;
      }, idx * 25);
      timers.push(id);
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [isOptimizedMode, hasScrolledToCollection, displayItems, isOwner]);

  // Minimized cursor-following pointer tooltip state
  const [tooltipIdx, setTooltipIdx] = useState<number | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipFlipRef = useRef<{ flipX: boolean; flipY: boolean }>({ flipX: false, flipY: false });
  const [tooltipFlip, setTooltipFlip] = useState<{ flipX: boolean; flipY: boolean }>({
    flipX: false,
    flipY: false,
  });
  const rawTooltipX = useMotionValue(-9999);
  const rawTooltipY = useMotionValue(-9999);
  const smoothTooltipX = useSpring(rawTooltipX, { stiffness: 580, damping: 38, mass: 0.28 });
  const smoothTooltipY = useSpring(rawTooltipY, { stiffness: 580, damping: 38, mass: 0.28 });

  const updatePointerTooltip = useCallback(
    (clientX: number, clientY: number, immediate = false) => {
      if (typeof window === "undefined") return;
      const offset = 16;
      const margin = 12;
      const tipW = tooltipRef.current?.offsetWidth || 220;
      const tipH = tooltipRef.current?.offsetHeight || 64;

      const flipX = clientX + offset + tipW > window.innerWidth - margin;
      const flipY = clientY + offset + tipH > window.innerHeight - margin;
      const nextX = flipX ? Math.max(margin, clientX - tipW - 14) : clientX + offset;
      const nextY = flipY ? Math.max(margin, clientY - tipH - 14) : clientY + offset;

      if (tooltipFlipRef.current.flipX !== flipX || tooltipFlipRef.current.flipY !== flipY) {
        tooltipFlipRef.current = { flipX, flipY };
        setTooltipFlip({ flipX, flipY });
      }

      if (immediate) {
        rawTooltipX.jump(nextX);
        rawTooltipY.jump(nextY);
        smoothTooltipX.jump(nextX);
        smoothTooltipY.jump(nextY);
      } else {
        rawTooltipX.set(nextX);
        rawTooltipY.set(nextY);
      }
    },
    [rawTooltipX, rawTooltipY, smoothTooltipX, smoothTooltipY]
  );

  // Dismiss pointer tooltip while scrolling page
  useEffect(() => {
    if (tooltipIdx === null) return;
    const hideTooltip = () => setTooltipIdx(null);
    window.addEventListener("scroll", hideTooltip, { passive: true });
    return () => window.removeEventListener("scroll", hideTooltip);
  }, [tooltipIdx]);

  // Helper to resolve effective specimen list & angle sequence respecting any active Variant
  const getEffectivePreviewData = useCallback(
    (item: DisplayArtifact) => {
      const varId = selectedVariantMap[item.id] || null;
      const activeVariant = varId ? item.variants.find((v) => v.id === varId) || null : null;
      const grantedEntries = getGrantedSpecimensForVariant(activeVariant, item.specimens);
      const effectiveSpecimens: Specimen[] = grantedEntries.map(({ specimen, images }) => ({
        ...specimen,
        images,
        thumbnailImage: images[0] || specimen.thumbnailImage,
      }));
      const baseThumbnail = activeVariant?.thumbnail || item.graphic;
      return { activeVariant, grantedEntries, effectiveSpecimens, baseThumbnail };
    },
    [selectedVariantMap]
  );

  // Collect observed image URLs for natural ratio calibration
  const observedImageUrls = useMemo(() => {
    const urls: string[] = [];
    displayItems.forEach((item, idx) => {
      if (item.graphic) urls.push(item.graphic);
      item.variants.forEach((v) => {
        if (v.thumbnail) urls.push(v.thumbnail);
        Object.values(v.specimenImages || {}).forEach((arr) => {
          (arr || []).forEach((u) => {
            if (u) urls.push(u);
          });
        });
      });
      const selectedSpecId = selectedSpecimenMap[item.id];
      const { effectiveSpecimens } = getEffectivePreviewData(item);
      effectiveSpecimens.forEach((s) => {
        const primaryThumb = s.images?.[0] || s.thumbnailImage;
        if (primaryThumb) urls.push(primaryThumb);
      });
      if (selectedSpecId) {
        const spec = effectiveSpecimens.find((s) => s.id === selectedSpecId);
        const img = spec?.images?.[0] || spec?.thumbnailImage;
        if (img) urls.push(img);
      }
      if (activeIdx === idx) {
        effectiveSpecimens.forEach((s) => {
          (s.images || []).forEach((img) => {
            if (img) urls.push(img);
          });
          if (s.thumbnailImage) urls.push(s.thumbnailImage);
        });
      }
    });
    return urls;
  }, [displayItems, selectedSpecimenMap, activeIdx, getEffectivePreviewData]);

  const { getDimensions, handleImageLoad, resolvedCount } = useImageDimensions(observedImageUrls);

  // Interval-driven auto-angle cycling on centered artifact (desktop only)
  useEffect(() => {
    if (isOptimizedMode || activeIdx === null || isMobile) {
      setDesktopHoverCycleIndex(0);
      return;
    }

    const currentItem = displayItems[activeIdx];
    const currentMaskComingSoon = Boolean(currentItem?.isComingSoon);
    if (!currentItem || currentMaskComingSoon) {
      setDesktopHoverCycleIndex(0);
      return;
    }

    const { effectiveSpecimens, baseThumbnail } = getEffectivePreviewData(currentItem);
    if (effectiveSpecimens.length === 0) {
      setDesktopHoverCycleIndex(0);
      return;
    }

    const angleSeq = buildSpecimenAngleSequence(effectiveSpecimens, baseThumbnail);
    if (angleSeq.length === 0) return;

    setDesktopHoverCycleIndex(0);
    const interval = setInterval(() => {
      setDesktopHoverCycleIndex((prev) => (prev + 1) % angleSeq.length);
    }, 1600);

    return () => {
      clearInterval(interval);
    };
  }, [isOptimizedMode, activeIdx, displayItems, isMobile, isOwner, getEffectivePreviewData]);

  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeftState, setScrollLeftState] = useState(0);
  const [hasMovedDuringDrag, setHasMovedDuringDrag] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  // Mobile state
  const mobileContainerRef = useRef<HTMLDivElement>(null);
  const mobileCardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const mobileRafRef = useRef<number | null>(null);
  const [activeMobileIdx, setActiveMobileIdx] = useState<number>(0);

  useEffect(() => {
    return () => {
      if (mobileRafRef.current !== null) {
        cancelAnimationFrame(mobileRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (activeMobileIdx >= displayItems.length && displayItems.length > 0) {
      setActiveMobileIdx(0);
    }
  }, [displayItems.length, activeMobileIdx]);

  // Smooth LERP scrolling refs
  const targetScrollRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const isScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hoverLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markScrollActive = useCallback(() => {
    isScrollingRef.current = true;
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = setTimeout(() => {
      isScrollingRef.current = false;
    }, 150);
  }, []);

  const cancelWheelAnimation = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    targetScrollRef.current = null;
  }, []);

  const updateScrollBounds = useCallback(() => {
    if (!containerRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = containerRef.current;
    setCanScrollLeft(scrollLeft > 10);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 10);
  }, []);

  const lerpScrollTo = useCallback(
    (targetScrollLeft: number, onFrame?: () => void, onComplete?: () => void) => {
      const desktopContainer = containerRef.current;
      if (!desktopContainer) return;

      cancelWheelAnimation();

      const maxScroll = desktopContainer.scrollWidth - desktopContainer.clientWidth;
      const clampedTarget = Math.max(0, Math.min(maxScroll, targetScrollLeft));
      let current = desktopContainer.scrollLeft;

      if (isOptimizedMode || Math.abs(current - clampedTarget) < 0.8) {
        desktopContainer.scrollLeft = clampedTarget;
        updateScrollBounds();
        onFrame?.();
        onComplete?.();
        return;
      }

      targetScrollRef.current = clampedTarget;
      const lerpSpeed = 0.12;
      let lastTime = performance.now();

      const step = (now: number) => {
        if (!containerRef.current) return;
        const deltaMs = Math.min(32, now - lastTime);
        lastTime = now;

        const dynamicFactor = 1 - Math.pow(1 - lerpSpeed, deltaMs / 16.666);
        const diff = clampedTarget - current;
        current += diff * dynamicFactor;

        containerRef.current.scrollLeft = current;
        updateScrollBounds();
        onFrame?.();

        if (Math.abs(clampedTarget - current) > 0.5) {
          rafIdRef.current = requestAnimationFrame(step);
        } else {
          containerRef.current.scrollLeft = clampedTarget;
          rafIdRef.current = null;
          targetScrollRef.current = null;
          updateScrollBounds();
          onFrame?.();
          onComplete?.();
        }
      };

      rafIdRef.current = requestAnimationFrame(step);
    },
    [cancelWheelAnimation, isOptimizedMode, updateScrollBounds]
  );

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      if (hoverLeaveTimerRef.current) clearTimeout(hoverLeaveTimerRef.current);
      cancelWheelAnimation();
    };
  }, [cancelWheelAnimation]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateScrollBounds, { passive: true });
    updateScrollBounds();
    return () => el.removeEventListener("scroll", updateScrollBounds);
  }, [displayItems, updateScrollBounds]);

  const cancelHoverLeaveTimer = useCallback(() => {
    if (hoverLeaveTimerRef.current) {
      clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
  }, []);

  const shiftToArtifact = useCallback(
    (targetIdx: number, activatePreview = false) => {
      if (targetIdx < 0 || targetIdx >= displayItems.length) return;
      const desktopContainer = containerRef.current;
      if (desktopContainer) {
        const targetEl = itemRefs.current[targetIdx];
        if (targetEl) {
          markScrollActive();
          const cardCenter = targetEl.offsetLeft + targetEl.offsetWidth / 2;
          const targetScroll = cardCenter - desktopContainer.clientWidth / 2;

          if (activatePreview) {
            cancelHoverLeaveTimer();
            setActiveIdx(targetIdx);
          }

          lerpScrollTo(targetScroll);
        }
      }
    },
    [displayItems.length, lerpScrollTo, markScrollActive, cancelHoverLeaveTimer]
  );

  const scheduleRevertToDefault = useCallback(() => {
    cancelHoverLeaveTimer();
    setTooltipIdx(null);
    hoverLeaveTimerRef.current = setTimeout(() => {
      hoverLeaveTimerRef.current = null;
      setActiveIdx(null);
      setSelectedSpecimenMap({});
      setSelectedVariantMap({});
    }, 400);
  }, [cancelHoverLeaveTimer]);

  const activeIdxRef = useRef<number | null>(activeIdx);
  useEffect(() => {
    activeIdxRef.current = activeIdx;
  }, [activeIdx]);

  const prevFocusIdxRef = useRef<number | null>(null);
  useEffect(() => {
    if (activeIdx !== null && prevFocusIdxRef.current !== activeIdx) {
      soundManager.playFocusSnap(activeIdx, displayItems.length, 0.036);
    }
    prevFocusIdxRef.current = activeIdx;
  }, [activeIdx, displayItems.length]);

  const prevMobileIdxRef = useRef<number>(0);
  useEffect(() => {
    if (prevMobileIdxRef.current !== activeMobileIdx && isMobile) {
      soundManager.playFocusSnap(activeMobileIdx, displayItems.length, 0.036);
    }
    prevMobileIdxRef.current = activeMobileIdx;
  }, [activeMobileIdx, displayItems.length, isMobile]);

  // Initial centering
  useEffect(() => {
    if (
      displayItems.length > 0 &&
      containerRef.current &&
      !hasUserInteractedRef.current &&
      activeIdxRef.current === null
    ) {
      const centerDefaultState = () => {
        const desktopContainer = containerRef.current;
        if (!desktopContainer) return;
        const firstEl = itemRefs.current[0];
        const lastEl = itemRefs.current[displayItems.length - 1];
        if (firstEl && lastEl) {
          const groupSpan = lastEl.offsetLeft + lastEl.offsetWidth - firstEl.offsetLeft;
          if (groupSpan <= desktopContainer.clientWidth - 48) {
            const groupMid = (firstEl.offsetLeft + lastEl.offsetLeft + lastEl.offsetWidth) / 2;
            desktopContainer.scrollLeft = Math.max(0, groupMid - desktopContainer.clientWidth / 2);
            updateScrollBounds();
            return;
          }
        }
        const centerIdx = Math.floor(displayItems.length / 2);
        const centerEl = itemRefs.current[centerIdx] || firstEl;
        if (centerEl) {
          const cardCenter = centerEl.offsetLeft + centerEl.offsetWidth / 2;
          desktopContainer.scrollLeft = Math.max(0, cardCenter - desktopContainer.clientWidth / 2);
          updateScrollBounds();
        }
      };
      centerDefaultState();
      const timer = setTimeout(centerDefaultState, 100);
      return () => clearTimeout(timer);
    }
  }, [displayItems.length, resolvedCount, viewportWidth, updateScrollBounds]);

  // Horizontal trackpad wheel support without trapping vertical page scroll
  useEffect(() => {
    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    const handleWheel = (e: WheelEvent) => {
      const desktopContainer = containerRef.current;
      const mobileContainer = mobileContainerRef.current;
      const targetEl = e.target as HTMLElement | null;
      if (!targetEl) return;

      const isHorizontalIntent =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.15 || (e.shiftKey && Math.abs(e.deltaY) > 0);
      if (!isHorizontalIntent) return;

      const rawDelta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(rawDelta) < 4) return;

      if (desktopContainer && desktopContainer.contains(targetEl)) {
        const currentTarget =
          targetScrollRef.current !== null ? targetScrollRef.current : desktopContainer.scrollLeft;
        const maxScroll = desktopContainer.scrollWidth - desktopContainer.clientWidth;
        if (maxScroll <= 0) return;

        if ((currentTarget <= 1 && rawDelta < 0) || (currentTarget >= maxScroll - 1 && rawDelta > 0)) {
          return;
        }

        e.preventDefault();
        markScrollActive();
        const nextTarget = Math.max(0, Math.min(maxScroll, currentTarget + rawDelta * 1.15));
        lerpScrollTo(nextTarget);
      } else if (mobileContainer && mobileContainer.contains(targetEl)) {
        const maxScroll = mobileContainer.scrollWidth - mobileContainer.clientWidth;
        if (maxScroll <= 0) return;
        const current = mobileContainer.scrollLeft;
        if ((current <= 1 && rawDelta < 0) || (current >= maxScroll - 1 && rawDelta > 0)) {
          return;
        }
        e.preventDefault();
        mobileContainer.scrollLeft = Math.max(0, Math.min(maxScroll, current + rawDelta));
      }
    };

    sectionEl.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      sectionEl.removeEventListener("wheel", handleWheel);
    };
  }, [displayItems.length, lerpScrollTo, markScrollActive]);

  const handlePan = (direction: "left" | "right") => {
    if (!containerRef.current) return;
    hasUserInteractedRef.current = true;
    cancelWheelAnimation();
    markScrollActive();
    soundManager.playToggle(0.06);
    const desktopContainer = containerRef.current;
    const containerCenter = desktopContainer.scrollLeft + desktopContainer.clientWidth / 2;
    let closestIdx = 0;
    let minDistance = Infinity;

    itemRefs.current.forEach((el, idx) => {
      if (!el) return;
      const cardCenter = el.offsetLeft + el.offsetWidth / 2;
      const dist = Math.abs(containerCenter - cardCenter);
      if (dist < minDistance) {
        minDistance = dist;
        closestIdx = idx;
      }
    });

    const next =
      direction === "right"
        ? Math.min(displayItems.length - 1, closestIdx + 1)
        : Math.max(0, closestIdx - 1);
    shiftToArtifact(next, false);
  };

  // Mouse drag-to-pan
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    hasUserInteractedRef.current = true;
    setTooltipIdx(null);
    cancelWheelAnimation();
    markScrollActive();
    setIsDragging(true);
    setHasMovedDuringDrag(false);
    setStartX(e.pageX - containerRef.current.offsetLeft);
    setScrollLeftState(containerRef.current.scrollLeft);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !containerRef.current) return;
    markScrollActive();
    e.preventDefault();
    const x = e.pageX - containerRef.current.offsetLeft;
    const walk = (x - startX) * 1.35;
    if (Math.abs(x - startX) > 6) {
      setHasMovedDuringDrag(true);
    }
    containerRef.current.scrollLeft = scrollLeftState - walk;
  };

  const handleMouseUpOrLeave = () => {
    if (isDragging && hasMovedDuringDrag && containerRef.current) {
      const container = containerRef.current;
      const containerCenter = container.scrollLeft + container.clientWidth / 2;
      let closestIdx = 0;
      let minDistance = Infinity;

      itemRefs.current.forEach((el, idx) => {
        if (!el) return;
        const cardCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(containerCenter - cardCenter);
        if (dist < minDistance) {
          minDistance = dist;
          closestIdx = idx;
        }
      });

      shiftToArtifact(closestIdx, false);
    }
    setIsDragging(false);
  };

  // Switch active Variant for an Artifact (null restores Main)
  const handleSelectVariant = useCallback(
    (item: DisplayArtifact, variantId: string | null) => {
      setSelectedVariantMap((prev) => ({
        ...prev,
        [item.id]: variantId,
      }));
      // Ensure pinned specimen is cleared if not granted images on the newly selected variant
      setSelectedSpecimenMap((prev) => {
        const pinnedId = prev[item.id];
        if (!pinnedId) return prev;
        const nextVar = variantId ? item.variants.find((v) => v.id === variantId) || null : null;
        const allowed = getGrantedSpecimensForVariant(nextVar, item.specimens);
        if (!allowed.some((entry) => entry.specimen.id === pinnedId)) {
          return { ...prev, [item.id]: null };
        }
        return prev;
      });
    },
    []
  );

  // Specimen toggling (for satellites & mobile pills)
  const handleSelectSpecimen = (artifactId: string, specimenId: string | null, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    soundManager.playToggle(0.08);
    setSelectedSpecimenMap((prev) => ({
      ...prev,
      [artifactId]: prev[artifactId] === specimenId ? null : specimenId,
    }));
  };

  const handleDesktopItemClick = (item: DisplayArtifact) => {
    if (hasMovedDuringDrag || (item.isComingSoon && !isOwner)) return;
    soundManager.playClick(0.14);
    const selectedSpecId = selectedSpecimenMap[item.id] || undefined;
    const selectedVarId = selectedVariantMap[item.id] || undefined;
    onProductClick(item.rawEntity, selectedSpecId, selectedVarId);
  };

  const handleMobileScroll = () => {
    if (mobileRafRef.current !== null) return;
    mobileRafRef.current = requestAnimationFrame(() => {
      mobileRafRef.current = null;
      if (!mobileContainerRef.current) return;
      const container = mobileContainerRef.current;
      const scrollCenter = container.scrollLeft + container.clientWidth / 2;

      let closestIdx = 0;
      let minDistance = Infinity;

      mobileCardRefs.current.forEach((el, idx) => {
        if (!el) return;
        const cardCenter = el.offsetLeft + el.offsetWidth / 2;
        const distance = Math.abs(scrollCenter - cardCenter);
        if (distance < minDistance) {
          minDistance = distance;
          closestIdx = idx;
        }
      });

      if (closestIdx !== activeMobileIdx) {
        setActiveMobileIdx(closestIdx);
      }
    });
  };

  const handleMobileSelectIdx = (idx: number) => {
    const el = mobileCardRefs.current[idx];
    if (el && mobileContainerRef.current) {
      soundManager.playClick(0.08);
      el.scrollIntoView({ behavior: isOptimizedMode ? "auto" : "smooth", inline: "center", block: "nearest" });
      setActiveMobileIdx(idx);
    }
  };

  if (displayItems.length === 0) {
    return null;
  }

  // =========================================================================
  // MOBILE EXHIBITION LAYOUT (< 768px) — Overlapping Angled Exhibition +
  // Overlapping Angled Big-Sized Variant & Specimen Previews
  // =========================================================================
  if (isMobile) {
    const activeMobileItem = displayItems[activeMobileIdx] || displayItems[0];
    const mobileMaskComingSoon = Boolean(activeMobileItem?.isComingSoon);
    const {
      activeVariant: activeMobileVariant,
      grantedEntries: mobileGrantedEntries,
      effectiveSpecimens: mobileEffectiveSpecs,
      baseThumbnail: mobileBaseThumb,
    } = getEffectivePreviewData(activeMobileItem);
    const mobileSelectedSpecId = selectedSpecimenMap[activeMobileItem.id] || null;
    const activeMobileSpecimen =
      mobileEffectiveSpecs.find((s) => s.id === mobileSelectedSpecId) || null;

    const getMobileSlotSize = (it: DisplayArtifact) => {
      const masked = Boolean(it.isComingSoon);
      const dims = masked ? DEFAULT_ARTIFACT_DIMENSIONS : getDimensions(it.graphic);
      return getExhibitionFrameSize(dims, viewportWidth);
    };

    const firstMobileSlot = getMobileSlotSize(displayItems[0]);
    const lastMobileSlot = getMobileSlotSize(displayItems[displayItems.length - 1]);
    const mobileOverlapPx = Math.round(Math.min(88, Math.max(54, viewportWidth * 0.21)));
    const mobileNeighborDisplacement = Math.round(Math.min(36, Math.max(20, viewportWidth * 0.08)));

    return (
      <div ref={mobileRootRef} className="w-full select-none py-1 space-y-2.5 overflow-x-clip">
        {/* Minimal Mobile Counter & Step Navigation Header */}
        <div className="px-4 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.06em] text-brand-text">
          <div className="flex items-center gap-2 tabular-nums min-w-0">
            <span className="text-[#ff4500] shrink-0">
              {String(activeMobileIdx + 1).padStart(2, "0")}/{String(displayItems.length).padStart(2, "0")}
            </span>
            <span className="truncate">
              {activeMobileItem.name}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleMobileSelectIdx(Math.max(0, activeMobileIdx - 1))}
              disabled={activeMobileIdx <= 0}
              aria-label="Previous artifact"
              className="w-7 h-7 border border-brand-text bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg disabled:opacity-30 flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => handleMobileSelectIdx(Math.min(displayItems.length - 1, activeMobileIdx + 1))}
              disabled={activeMobileIdx >= displayItems.length - 1}
              aria-label="Next artifact"
              className="w-7 h-7 border border-brand-text bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg disabled:opacity-30 flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Mobile Horizontal Overlapping Angled Exhibition Carousel (Matches Desktop PC Fashion) */}
        <div
          ref={mobileContainerRef}
          onScroll={handleMobileScroll}
          className="w-full overflow-x-auto snap-x snap-mandatory hide-scrollbar pt-6 pb-12"
        >
          <div
            className="flex items-center min-w-max w-max"
            style={{
              minHeight: `${Math.max(320, Math.round(viewportWidth * 0.88))}px`,
              paddingLeft: `calc(50vw - ${Math.round(firstMobileSlot.width / 2)}px)`,
              paddingRight: `calc(50vw - ${Math.round(lastMobileSlot.width / 2)}px)`,
            }}
          >
            {displayItems.map((item, idx) => {
              const isCurrent = activeMobileIdx === idx;
              const baseOffset = SPECIMEN_OFFSETS[idx % SPECIMEN_OFFSETS.length];
              const maskAsComingSoon = Boolean(item.isComingSoon);
              const {
                activeVariant: cardVariant,
                effectiveSpecimens: cardSpecs,
                baseThumbnail: cardBaseThumb,
              } = getEffectivePreviewData(item);
              const itemSelectedSpecId = selectedSpecimenMap[item.id];
              const itemActiveSpec = maskAsComingSoon
                ? null
                : cardSpecs.find((s) => s.id === itemSelectedSpecId) || null;
              const cardImg =
                itemActiveSpec?.images?.[0] || itemActiveSpec?.thumbnailImage || cardBaseThumb;
              const artifactSequenceLabel = formatArtifactSequenceLabel(item.rawEntity, idx);
              const slotSize = getMobileSlotSize(item);
              const mobileFrameDims = maskAsComingSoon
                ? DEFAULT_ARTIFACT_DIMENSIONS
                : getDimensions(cardImg);
              const mobileFrameSize = maskAsComingSoon
                ? slotSize
                : getExhibitionFrameSize(mobileFrameDims, viewportWidth);

              // PC-style overlapping neighbor displacement & angled depth
              const distanceFromActive = Math.abs(idx - activeMobileIdx);
              let displacementX = 0;
              let targetScale = 0.9;
              let targetY = Math.round(baseOffset.y * 0.55);
              let targetRotate = Number((baseOffset.rotate * 2.4).toFixed(2));
              let targetZ = Math.max(10, 42 - distanceFromActive * 4);

              if (isCurrent) {
                displacementX = 0;
                targetScale = 1;
                targetY = -6;
                targetRotate = 0;
                targetZ = 50;
              } else if (idx < activeMobileIdx) {
                const distFactor = Math.max(0, activeMobileIdx - idx - 1);
                displacementX = -(mobileNeighborDisplacement + distFactor * 14);
              } else {
                const distFactor = Math.max(0, idx - activeMobileIdx - 1);
                displacementX = +(mobileNeighborDisplacement + distFactor * 14);
              }

              return (
                <motion.div
                  key={item.id}
                  ref={(el) => {
                    mobileCardRefs.current[idx] = el;
                  }}
                  onClick={() => {
                    if (isCurrent && (!maskAsComingSoon || isOwner)) {
                      soundManager.playClick(0.14);
                      onProductClick(
                        item.rawEntity,
                        itemSelectedSpecId || undefined,
                        cardVariant?.id
                      );
                    } else {
                      handleMobileSelectIdx(idx);
                    }
                  }}
                  animate={{
                    x: displacementX,
                    y: targetY,
                    rotate: targetRotate,
                    scale: targetScale,
                    zIndex: targetZ,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 350,
                    damping: 28,
                    mass: 0.5,
                  }}
                  style={{
                    width: `${slotSize.width}px`,
                    height: `${slotSize.height}px`,
                    marginLeft: idx === 0 ? "0px" : `-${mobileOverlapPx}px`,
                    zIndex: targetZ,
                  }}
                  data-artifact-card="true"
                  data-active-artifact={isCurrent ? "true" : undefined}
                  data-product-card="true"
                  data-preview-element="true"
                  data-artifact-index={idx}
                  data-orientation={mobileFrameSize.orientation}
                  className="product-card artifact-card shrink-0 snap-center relative flex items-center justify-center cursor-pointer"
                >
                  {maskAsComingSoon ? (
                    <div
                      style={{
                        width: `${mobileFrameSize.width}px`,
                        height: `${mobileFrameSize.height}px`,
                      }}
                      className={`bg-brand-surface border-2 border-brand-text overflow-hidden ${
                        isCurrent
                          ? "shadow-[8px_8px_0px_var(--color-ink),0_0_0_1.5px_#ff4500]"
                          : "shadow-[4px_4px_0px_var(--color-ink)]"
                      }`}
                    >
                      <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} artifactName={item.name} variant="exhibition" />
                    </div>
                  ) : (
                    <ArtifactVariantThumbnailStack
                      artifact={item}
                      variants={item.variants}
                      activeVariantId={cardVariant?.id || null}
                      onSelectVariant={(varId) => {
                        if (!isCurrent) handleMobileSelectIdx(idx);
                        handleSelectVariant(item, varId);
                      }}
                      trackingMap={trackingMap}
                      frontImageUrl={cardImg}
                      frontImageAlt={cardVariant ? `${item.name} — ${cardVariant.name}` : item.name}
                      onFrontImageLoad={handleImageLoad(cardImg)}
                      widthPx={mobileFrameSize.width}
                      heightPx={mobileFrameSize.height}
                      density="mobile"
                      isFocused={isCurrent}
                      revealOnlyOnHover
                      eagerLoad={hasScrolledToCollection}
                      frontOverlay={
                        <>
                          {(!itemActiveSpec || cardImg === cardBaseThumb) && (
                            <ArtifactWatermark
                              artifactName={item.name}
                              artifactId={item.artifactId}
                              collectionName={item.collectionName}
                              variant="subtle"
                            />
                          )}

                          {(itemActiveSpec || cardVariant) && (
                            <div className="absolute top-2.5 left-2.5 z-10">
                              <span className="text-[9px] font-bold uppercase tracking-[0.06em] bg-[#ff4500] text-white px-2 py-0.5 border border-brand-text">
                                {itemActiveSpec ? itemActiveSpec.medium : cardVariant?.code || cardVariant?.name}
                              </span>
                            </div>
                          )}
                        </>
                      }
                    />
                  )}
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* Clean Neo-Brutalist Mobile Specimen & Action Panel */}
        {activeMobileItem && (!activeMobileItem.isComingSoon || isOwner) && (
          <div className="mx-3 p-3.5 bg-brand-surface border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] space-y-3">
            <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-brand-text/15">
              <h3 className="text-sm font-bold uppercase tracking-tight text-brand-text truncate">
                {activeMobileItem.name}
              </h3>
              <span className="text-[10px] font-semibold text-[#ff4500] uppercase tracking-wider shrink-0">
                {activeMobileSpecimen
                  ? activeMobileSpecimen.medium
                  : activeMobileVariant
                    ? activeMobileVariant.name
                    : "MAIN"}
              </span>
            </div>

            {activeMobileItem.isComingSoon ? (
              <div className="space-y-2.5">
                <div className="bg-brand-bg border border-brand-text p-2.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-brand-text uppercase truncate">
                    {activeMobileItem.launchAnnouncement ||
                      `${formatArtifactSequenceLabel(activeMobileItem.rawEntity, activeMobileIdx)} launching soon.`}
                  </span>
                  <span className="shrink-0 px-2 py-0.5 bg-[#ff4500] text-white text-[9px] font-bold uppercase">
                    SOON
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.14);
                    onProductClick(activeMobileItem.rawEntity);
                  }}
                  className="w-full py-2.5 px-3 bg-brand-text hover:bg-[#ff4500] text-brand-bg hover:text-white text-[11px] font-bold uppercase tracking-wider border border-brand-text transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span>{isOwner ? "INSPECT DROP" : "PREVIEW DROP"}</span>
                  <MoveRight size={13} className="shrink-0" />
                </button>
              </div>
            ) : (
              <>
                {/* Overlapping Angled Big-Sized Variant Previews */}
                {!mobileMaskComingSoon && activeMobileItem.variants.length > 0 && (
                  <div className="space-y-1">
                    <span className="block text-[9px] font-bold uppercase tracking-[0.08em] text-brand-text/60">
                      VARIANTS ({activeMobileItem.variants.length + 1})
                    </span>

                    <div className="w-full flex overflow-x-auto hide-scrollbar py-3.5 px-2 snap-x">
                      <div className="mx-auto inline-flex items-center shrink-0">
                        {(() => {
                          const isMainActive = !activeMobileVariant;
                          const mainThumbUrl = activeMobileItem.graphic || STUDIO_FALLBACK_IMAGE;
                          const mainFrame = getMiniStackFrameSize(getDimensions(mainThumbUrl), "mobile");
                          const mainOff = MINI_STACK_OFFSETS[0];
                          return (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  soundManager.playToggle(0.06);
                                  handleSelectVariant(activeMobileItem, null);
                                }}
                                aria-pressed={isMainActive}
                                style={{
                                  transform: isMainActive
                                    ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                    : `translateY(${mainOff.y}px) rotate(${mainOff.rotate}deg)`,
                                  zIndex: isMainActive ? 40 : 10,
                                }}
                                className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0"
                              >
                                <img
                                  src={mainThumbUrl}
                                  alt="Main"
                                  referrerPolicy="no-referrer"
                                  onLoad={handleImageLoad(mainThumbUrl)}
                                  style={{
                                    width: `${mainFrame.width}px`,
                                    height: `${mainFrame.height}px`,
                                  }}
                                  className={`block object-cover border-[1.5px] transition-all ${
                                    isMainActive
                                      ? "border-[#ff4500] shadow-[4px_4px_0px_#ff4500]"
                                      : "border-brand-text shadow-[3px_3px_0px_var(--color-ink)]"
                                  }`}
                                />
                                <span
                                  className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_var(--color-ink)] truncate max-w-[84px] ${
                                    isMainActive ? "bg-[#ff4500] text-white" : "bg-brand-text text-brand-bg"
                                  }`}
                                >
                                  MAIN
                                </span>
                              </button>

                              {activeMobileItem.variants.map((variant, vIdx) => {
                                const isSelectedVar = activeMobileVariant?.id === variant.id;
                                const varImgUrl = variant.thumbnail || activeMobileItem.graphic;
                                const varFrame = getMiniStackFrameSize(getDimensions(varImgUrl), "mobile");
                                const varOff = MINI_STACK_OFFSETS[(vIdx + 1) % MINI_STACK_OFFSETS.length];
                                return (
                                  <button
                                    key={variant.id}
                                    type="button"
                                    onClick={() => {
                                      soundManager.playToggle(0.08);
                                      handleSelectVariant(activeMobileItem, variant.id);
                                    }}
                                    aria-pressed={isSelectedVar}
                                    style={{
                                      marginLeft: "-14px",
                                      transform: isSelectedVar
                                        ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                        : `translateY(${varOff.y}px) rotate(${varOff.rotate}deg)`,
                                      zIndex: isSelectedVar ? 40 : 11 + vIdx,
                                    }}
                                    className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0"
                                  >
                                    <img
                                      src={varImgUrl}
                                      alt={variant.name}
                                      referrerPolicy="no-referrer"
                                      onLoad={handleImageLoad(varImgUrl)}
                                      style={{
                                        width: `${varFrame.width}px`,
                                        height: `${varFrame.height}px`,
                                      }}
                                      className={`block object-cover border-[1.5px] transition-all ${
                                        isSelectedVar
                                          ? "border-[#ff4500] shadow-[4px_4px_0px_#ff4500]"
                                          : "border-brand-text shadow-[3px_3px_0px_var(--color-ink)]"
                                      }`}
                                    />
                                    <span
                                      className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_var(--color-ink)] truncate max-w-[84px] ${
                                        isSelectedVar ? "bg-[#ff4500] text-white" : "bg-brand-text text-brand-bg"
                                      }`}
                                    >
                                      {variant.name || variant.code || `VAR ${vIdx + 1}`}
                                    </span>
                                  </button>
                                );
                              })}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                )}

                {/* Overlapping Angled Big-Sized Specimen Previews */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.08em] text-brand-text/60">
                    <span>SPECIMENS</span>
                    {activeMobileSpecimen && (
                      <button
                        type="button"
                        onClick={() => handleSelectSpecimen(activeMobileItem.id, null)}
                        className="text-[#ff4500] underline cursor-pointer text-[9px] font-bold uppercase"
                      >
                        SHOW ARTWORK
                      </button>
                    )}
                  </div>

                  {mobileGrantedEntries.length > 0 ? (
                    <div className="w-full flex overflow-x-auto hide-scrollbar py-3.5 px-2 snap-x">
                      <div className="mx-auto inline-flex items-center shrink-0">
                        {mobileGrantedEntries.map(({ specimen: spec, images: specImgs }, sIdx) => {
                          const isPinned = mobileSelectedSpecId === spec.id;
                          const specImgUrl = specImgs[0] || mobileBaseThumb;
                          const specFrame = getMiniStackFrameSize(getDimensions(specImgUrl), "mobile");
                          const off = MINI_STACK_OFFSETS[sIdx % MINI_STACK_OFFSETS.length];
                          return (
                            <button
                              key={spec.id}
                              type="button"
                              aria-label={`Preview ${spec.medium} specimen`}
                              aria-pressed={isPinned}
                              onClick={() => handleSelectSpecimen(activeMobileItem.id, spec.id)}
                              style={{
                                marginLeft: sIdx === 0 ? "0px" : "-14px",
                                transform: isPinned
                                  ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                  : `translateY(${off.y}px) rotate(${off.rotate}deg)`,
                                zIndex: isPinned ? 40 : 10 + sIdx,
                              }}
                              className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0"
                            >
                              <img
                                src={specImgUrl}
                                alt={spec.medium}
                                referrerPolicy="no-referrer"
                                onLoad={handleImageLoad(specImgUrl)}
                                style={{
                                  width: `${specFrame.width}px`,
                                  height: `${specFrame.height}px`,
                                }}
                                className={`block object-cover border-[1.5px] transition-all ${
                                  isPinned
                                    ? "border-[#ff4500] shadow-[4px_4px_0px_#ff4500]"
                                    : "border-brand-text shadow-[3px_3px_0px_var(--color-ink)]"
                                }`}
                              />
                              <span
                                className={`-mt-2 relative z-10 px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_var(--color-ink)] truncate max-w-[84px] ${
                                  isPinned ? "bg-[#ff4500] text-white" : "bg-brand-text text-brand-bg"
                                }`}
                              >
                                {spec.medium}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[10px] font-medium uppercase text-brand-text/55">
                      No specimens in this edition.
                    </p>
                  )}
                </div>

                {/* Clean Action Row: Explore + Acquire + Wishlist Save */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.14);
                      onProductClick(
                        activeMobileItem.rawEntity,
                        mobileSelectedSpecId || undefined,
                        activeMobileVariant?.id
                      );
                    }}
                    className="flex-1 min-w-0 py-2.5 px-3 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg text-[10px] font-bold uppercase tracking-wider border border-brand-text transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <span className="truncate">
                      {activeMobileSpecimen ? activeMobileSpecimen.medium.toUpperCase() : "EXPLORE"}
                    </span>
                    <MoveRight size={12} className="shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.14);
                      triggerAcquire(
                        activeMobileItem.rawEntity,
                        mobileSelectedSpecId || undefined,
                        activeMobileVariant?.id
                      );
                    }}
                    className="flex-1 min-w-0 py-2.5 px-3 bg-brand-text hover:bg-[#ff4500] text-brand-bg hover:text-white text-[10px] font-bold uppercase tracking-wider border border-brand-text transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ShoppingBag size={12} className="shrink-0" />
                    <span>ACQUIRE</span>
                  </button>

                  {(() => {
                    const mobileLookup = {
                      artifactId: activeMobileItem.artifactId,
                      specimenId: activeMobileSpecimen?.id,
                      variantId: activeMobileVariant?.id,
                    };
                    const saved = isWishlisted(mobileLookup);
                    const saveImg =
                      activeMobileSpecimen?.images?.[0] ||
                      activeMobileSpecimen?.thumbnailImage ||
                      activeMobileVariant?.thumbnail ||
                      activeMobileItem.graphic;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playToggle(0.08);
                          toggleWishlist({
                            artifactId: activeMobileItem.artifactId,
                            id: activeMobileItem.id,
                            name: activeMobileItem.name,
                            inscription: activeMobileItem.inscription,
                            image: saveImg || STUDIO_FALLBACK_IMAGE,
                            price: activeMobileSpecimen?.price ?? activeMobileItem.specimens[0]?.price,
                            collectionName: activeMobileItem.collectionName,
                            specimenId: activeMobileSpecimen?.id,
                            specimenMedium: activeMobileSpecimen?.medium,
                            variantId: activeMobileVariant?.id,
                            variantName: activeMobileVariant?.name,
                          });
                        }}
                        aria-pressed={saved}
                        aria-label={saved ? `Remove ${activeMobileItem.name} from wishlist` : `Save ${activeMobileItem.name} to wishlist`}
                        title={saved ? "Saved to Wishlist" : "Save to Wishlist"}
                        className={`w-10 h-[38px] shrink-0 border border-brand-text flex items-center justify-center transition-colors cursor-pointer ${
                          saved
                            ? "bg-brand-accent-ink text-white"
                            : "bg-brand-bg text-brand-text hover:bg-brand-text hover:text-brand-bg"
                        }`}
                      >
                        <Bookmark size={14} fill={saved ? "currentColor" : "none"} />
                      </button>
                    );
                  })()}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // DESKTOP EXHIBITION LAYOUT (>= 768px)
  // Clean centered artifacts + orbiting Specimen Satellites on hover +
  // stacked Variant Artifact Thumbnail corners ONLY when variants exist.
  // =========================================================================
  const overlapPx = viewportWidth >= 1280 ? 110 : viewportWidth >= 1024 ? 96 : 80;
  const satelliteCardWidthPx = viewportWidth >= 1280 ? 168 : viewportWidth >= 1024 ? 154 : 140;
  const satelliteCardHeightPx = viewportWidth >= 1280 ? 198 : viewportWidth >= 1024 ? 184 : 168;
  const satelliteRowStepPx = viewportWidth >= 1280 ? 174 : viewportWidth >= 1024 ? 162 : 148;

  const getItemSlotSize = (it: DisplayArtifact) => {
    const masked = Boolean(it.isComingSoon);
    const dims = masked ? DEFAULT_ARTIFACT_DIMENSIONS : getDimensions(it.graphic);
    return getExhibitionFrameSize(dims, viewportWidth);
  };

  const firstSlotSize = getItemSlotSize(displayItems[0]);
  const lastSlotSize = getItemSlotSize(displayItems[displayItems.length - 1]);

  const { stepX: exhibitionStepX, stepY: exhibitionStepY } = getVariantStackStep("exhibition");

  // Calculate displacement so centered satellites + stacked variant corners never collide with neighbors
  let activeExtraClearancePx = 0;
  if (activeIdx !== null && displayItems[activeIdx]) {
    const activeItem = displayItems[activeIdx];
    const activeMasked = Boolean(activeItem.isComingSoon);
    if (!activeMasked) {
      const activeSlot = getItemSlotSize(activeItem);
      const { activeVariant, grantedEntries, effectiveSpecimens, baseThumbnail } =
        getEffectivePreviewData(activeItem);
      const activeSelSpecId = selectedSpecimenMap[activeItem.id];
      const activeSeq = buildSpecimenAngleSequence(effectiveSpecimens, baseThumbnail);
      const activeAuto = activeSeq.length > 0 && !activeSelSpecId;
      const activeAngle = activeAuto ? activeSeq[desktopHoverCycleIndex % activeSeq.length] : null;
      const activeSpec = activeSelSpecId
        ? effectiveSpecimens.find((s) => s.id === activeSelSpecId) || null
        : activeAngle
          ? effectiveSpecimens.find((s) => s.id === activeAngle.specimenId) || null
          : null;
      const activeImgUrl = activeAngle
        ? activeAngle.image
        : activeSpec?.images?.[0] || activeSpec?.thumbnailImage || baseThumbnail;
      const activeFrame = getExhibitionFrameSize(getDimensions(activeImgUrl), viewportWidth);
      const frameOverhangPx = Math.max(0, (activeFrame.width - activeSlot.width) / 2);
      const stackBackCount = activeItem.variants.length > 0 ? Math.min(4, activeItem.variants.length) : 0;
      const stackOverhangPx = stackBackCount > 0 ? stackBackCount * exhibitionStepX + 12 : 0;
      const satelliteClearancePx =
        grantedEntries.length > 0 ? satelliteCardWidthPx + 42 : 0;
      activeExtraClearancePx = Math.max(
        frameOverhangPx + stackOverhangPx,
        frameOverhangPx + stackOverhangPx + satelliteClearancePx
      );
    }
  }
  const baseNeighborDisplacement = Math.round(overlapPx + activeExtraClearancePx + 48);

  return (
    <div
      ref={sectionRef}
      onMouseLeave={scheduleRevertToDefault}
      className="relative w-full overflow-x-clip overflow-y-visible select-none py-4"
    >
      {/* Desktop Exhibition Navigation Controls */}
      <div className="flex items-center justify-end gap-2 px-4 sm:px-6 mb-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.08em] tabular-nums text-brand-text/60 mr-2">
          {String((activeIdx ?? 0) + 1).padStart(2, "0")} / {String(displayItems.length).padStart(2, "0")}
        </span>
        <button
          type="button"
          onClick={() => handlePan("left")}
          disabled={!canScrollLeft}
          data-cursor-snap="true"
          aria-label="Previous artifact"
          className="w-8 h-8 border border-brand-text bg-brand-surface text-brand-text disabled:opacity-30 hover:bg-brand-text hover:text-brand-bg transition-colors flex items-center justify-center cursor-pointer"
          title="Previous Artifact"
        >
          <ChevronLeft size={15} />
        </button>
        <button
          type="button"
          onClick={() => handlePan("right")}
          disabled={!canScrollRight}
          data-cursor-snap="true"
          aria-label="Next artifact"
          className="w-8 h-8 border border-brand-text bg-brand-surface text-brand-text disabled:opacity-30 hover:bg-brand-text hover:text-brand-bg transition-colors flex items-center justify-center cursor-pointer"
          title="Next Artifact"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      {/* Horizontal Overlapping Staging Area */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUpOrLeave}
        onMouseLeave={handleMouseUpOrLeave}
        className={`w-full overflow-x-auto overflow-y-visible hide-scrollbar pt-12 sm:pt-16 pb-48 sm:pb-56 px-0 cursor-grab active:cursor-grabbing transition-all ${
          isDragging ? "select-none" : ""
        }`}
      >
        <div
          ref={trackRef}
          className="flex items-center min-w-max w-max"
          style={{
            minHeight: viewportWidth >= 1280 ? "580px" : viewportWidth >= 1024 ? "520px" : "456px",
            paddingLeft: `calc(50vw - ${Math.round(firstSlotSize.width / 2)}px)`,
            paddingRight: `calc(50vw - ${Math.round(lastSlotSize.width / 2)}px)`,
          }}
        >
          {displayItems.map((item, idx) => {
            const isCentered = activeIdx === idx;
            const baseOffset = SPECIMEN_OFFSETS[idx % SPECIMEN_OFFSETS.length];
            const isComingSoon = Boolean(item.isComingSoon);
            const isDraft = Boolean(item.isDraft);
            const maskAsComingSoon = isComingSoon;
            const artifactSequenceLabel = formatArtifactSequenceLabel(item.rawEntity, idx);

            const selectedSpecId = maskAsComingSoon ? null : selectedSpecimenMap[item.id] || null;
            const {
              activeVariant,
              grantedEntries,
              effectiveSpecimens,
              baseThumbnail,
            } = maskAsComingSoon
              ? {
                  activeVariant: null,
                  grantedEntries: [],
                  effectiveSpecimens: [],
                  baseThumbnail: item.graphic,
                }
              : getEffectivePreviewData(item);

            // Multi-angle cycling strictly on granted specimens
            const itemAngleSeq = maskAsComingSoon
              ? []
              : buildSpecimenAngleSequence(effectiveSpecimens, baseThumbnail);
            const isAutoCycling =
              !maskAsComingSoon && isCentered && itemAngleSeq.length > 0 && !selectedSpecId;
            const currentAngleItem = isAutoCycling
              ? itemAngleSeq[desktopHoverCycleIndex % itemAngleSeq.length]
              : null;

            const activeSpecimen = maskAsComingSoon
              ? null
              : selectedSpecId
                ? effectiveSpecimens.find((s) => s.id === selectedSpecId) || null
                : currentAngleItem
                  ? effectiveSpecimens.find((s) => s.id === currentAngleItem.specimenId) || null
                  : null;

            const currentImg = currentAngleItem
              ? currentAngleItem.image
              : activeSpecimen?.images?.[0] || activeSpecimen?.thumbnailImage || baseThumbnail;

            const slotSize = getItemSlotSize(item);
            const frameDims = maskAsComingSoon ? DEFAULT_ARTIFACT_DIMENSIONS : getDimensions(currentImg);
            const frameSize = maskAsComingSoon
              ? slotSize
              : getExhibitionFrameSize(frameDims, viewportWidth);

            const stackBackCount =
              !maskAsComingSoon && item.variants.length > 0 ? Math.min(4, item.variants.length) : 0;
            const stackPeekRightPx = stackBackCount > 0 ? stackBackCount * exhibitionStepX + 12 : 0;

            // Orbiting satellites placement (left & right around centered artifact)
            const leftSatellites = grantedEntries.filter((_, sIdx) => sIdx % 2 === 0);
            const rightSatellites = grantedEntries.filter((_, sIdx) => sIdx % 2 === 1);
            const satelliteLeftX = -Math.round(frameSize.width / 2 + 24 + satelliteCardWidthPx / 2);
            const satelliteRightX = Math.round(
              frameSize.width / 2 + stackPeekRightPx + 24 + satelliteCardWidthPx / 2
            );

            // Neighbor parting displacement
            let displacementX = 0;
            let targetScale = activeIdx === null ? 1 : 0.96;
            let targetZ = 10 + idx;
            let targetY = baseOffset.y;
            let targetRotate = baseOffset.rotate;

            if (isCentered) {
              displacementX = 0;
              targetScale = 1.04;
              targetZ = 50;
              targetY = -12;
              targetRotate = 0;
            } else if (activeIdx !== null && idx < activeIdx) {
              const distanceFactor = Math.max(0, activeIdx - idx - 1);
              displacementX = -(baseNeighborDisplacement + distanceFactor * 35);
              targetScale = 0.96;
              targetZ = 10 + idx;
              targetY = baseOffset.y + 4;
            } else if (activeIdx !== null && idx > activeIdx) {
              const distanceFactor = Math.max(0, idx - activeIdx - 1);
              displacementX = +(baseNeighborDisplacement + distanceFactor * 35);
              targetScale = 0.96;
              targetZ = 10 + idx;
              targetY = baseOffset.y + 4;
            }

            const activeInscription = activeVariant?.inscription || item.inscription;

            return (
              <motion.div
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                onMouseEnter={() => {
                  cancelHoverLeaveTimer();
                  if (isDragging || isScrollingRef.current) return;
                  if (activeIdx !== idx) {
                    setActiveIdx(idx);
                    soundManager.playHover(0.02);
                  }
                }}
                onMouseLeave={(e) => {
                  const related = e.relatedTarget as Node | null;
                  if (related && related instanceof Node && e.currentTarget.contains(related)) {
                    return;
                  }
                  const relatedEl = e.relatedTarget as HTMLElement | null;
                  if (
                    relatedEl &&
                    relatedEl instanceof Element &&
                    (relatedEl.closest(".artifact-card") || relatedEl.closest(".specimen-card"))
                  ) {
                    return;
                  }
                  scheduleRevertToDefault();
                }}
                onClick={() => {
                  if (maskAsComingSoon) {
                    if (!isCentered) {
                      shiftToArtifact(idx, true);
                    } else if (isOwner) {
                      handleDesktopItemClick(item);
                    }
                    return;
                  }
                  if (isCentered) {
                    handleDesktopItemClick(item);
                  } else {
                    shiftToArtifact(idx, true);
                  }
                }}
                animate={{
                  x: displacementX,
                  y: targetY,
                  rotate: targetRotate,
                  scale: targetScale,
                  zIndex: targetZ,
                }}
                transition={{
                  type: "spring",
                  stiffness: 350,
                  damping: 28,
                  mass: 0.5,
                }}
                style={{
                  width: `${slotSize.width}px`,
                  height: `${slotSize.height}px`,
                  marginLeft: idx === 0 ? "0px" : `-${overlapPx}px`,
                  zIndex: targetZ,
                }}
                data-artifact-card={isCentered ? "true" : undefined}
                data-active-artifact={isCentered ? "true" : undefined}
                data-artifact-index={idx}
                data-orientation={frameSize.orientation}
                data-specimen-card="true"
                data-specimen-preview="true"
                className="product-card artifact-card relative shrink-0 flex items-center justify-center cursor-pointer"
              >
                {/* ORBITING SPECIMEN SATELLITES (Filtered to granted variant images when variant is active!) */}
                <AnimatePresence>
                  {isCentered && !maskAsComingSoon && grantedEntries.length > 0 && (
                    <>
                      {/* Left Column Satellites */}
                      {leftSatellites.map(({ specimen: spec, images: specImgs }, colIdx) => {
                        const totalCol = leftSatellites.length;
                        const centerRowOffset = (colIdx - (totalCol - 1) / 2) * satelliteRowStepPx;
                        const isSpecPinned = selectedSpecId === spec.id;
                        const isSpecCycled = !selectedSpecId && activeSpecimen?.id === spec.id;
                        const satImg = specImgs[0] || baseThumbnail;
                        const satAngle = isSpecPinned ? 0 : colIdx % 2 === 0 ? -2.4 : 2.1;

                        return (
                          <motion.button
                            key={`sat-l-${spec.id}-${activeVariant?.id || "main"}`}
                            type="button"
                            initial={{ opacity: 0, scale: 0.85, x: 0, y: centerRowOffset, rotate: 0 }}
                            animate={{
                              opacity: 1,
                              scale: isSpecPinned ? 1.04 : 1,
                              x: satelliteLeftX,
                              y: centerRowOffset,
                              rotate: satAngle,
                            }}
                            exit={{ opacity: 0, scale: 0.85, x: 0, rotate: 0 }}
                            whileHover={{ scale: 1.05, y: centerRowOffset - 4, rotate: 0 }}
                            transition={{
                              type: "spring",
                              stiffness: 360,
                              damping: 26,
                              delay: colIdx * 0.04,
                            }}
                            onMouseEnter={() => {
                              cancelHoverLeaveTimer();
                              setTooltipIdx(null);
                              soundManager.playHover(0.02);
                            }}
                            onClick={(e) => handleSelectSpecimen(item.id, spec.id, e)}
                            style={{
                              width: `${satelliteCardWidthPx}px`,
                              height: `${satelliteCardHeightPx}px`,
                              left: "50%",
                              top: "50%",
                              marginLeft: `-${Math.round(satelliteCardWidthPx / 2)}px`,
                              marginTop: `-${Math.round(satelliteCardHeightPx / 2)}px`,
                              zIndex: isSpecPinned ? 60 : 45 + colIdx,
                            }}
                            className={`specimen-card absolute flex flex-col justify-between bg-brand-surface overflow-hidden text-left cursor-pointer transition-colors ${
                              isSpecPinned
                                ? "border-2 border-[#ff4500] shadow-[4px_4px_0px_#ff4500]"
                                : isSpecCycled
                                  ? "border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)]"
                                  : "border border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:border-[#ff4500]"
                            }`}
                          >
                            <div className="w-full flex-1 bg-brand-bg overflow-hidden relative flex items-center justify-center p-1.5">
                              <img
                                src={satImg}
                                alt={spec.medium}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain select-none pointer-events-none"
                                loading={hasScrolledToCollection ? "eager" : "lazy"}
                                decoding="async"
                              />
                            </div>
                            <div className={`px-2 py-1.5 border-t border-brand-text flex items-center justify-between gap-1 ${
                              isSpecPinned ? "bg-[#ff4500] text-white" : "bg-brand-surface text-brand-text"
                            }`}>
                              <span className="text-[9.5px] font-bold uppercase tracking-wide truncate">
                                {spec.medium}
                              </span>
                            </div>
                          </motion.button>
                        );
                      })}

                      {/* Right Column Satellites */}
                      {rightSatellites.map(({ specimen: spec, images: specImgs }, colIdx) => {
                        const totalCol = rightSatellites.length;
                        const centerRowOffset = (colIdx - (totalCol - 1) / 2) * satelliteRowStepPx;
                        const isSpecPinned = selectedSpecId === spec.id;
                        const isSpecCycled = !selectedSpecId && activeSpecimen?.id === spec.id;
                        const satImg = specImgs[0] || baseThumbnail;
                        const satAngle = isSpecPinned ? 0 : colIdx % 2 === 0 ? 2.4 : -2.1;

                        return (
                          <motion.button
                            key={`sat-r-${spec.id}-${activeVariant?.id || "main"}`}
                            type="button"
                            initial={{ opacity: 0, scale: 0.85, x: 0, y: centerRowOffset, rotate: 0 }}
                            animate={{
                              opacity: 1,
                              scale: isSpecPinned ? 1.04 : 1,
                              x: satelliteRightX,
                              y: centerRowOffset,
                              rotate: satAngle,
                            }}
                            exit={{ opacity: 0, scale: 0.85, x: 0, rotate: 0 }}
                            whileHover={{ scale: 1.05, y: centerRowOffset - 4, rotate: 0 }}
                            transition={{
                              type: "spring",
                              stiffness: 360,
                              damping: 26,
                              delay: colIdx * 0.04,
                            }}
                            onMouseEnter={() => {
                              cancelHoverLeaveTimer();
                              setTooltipIdx(null);
                              soundManager.playHover(0.02);
                            }}
                            onClick={(e) => handleSelectSpecimen(item.id, spec.id, e)}
                            style={{
                              width: `${satelliteCardWidthPx}px`,
                              height: `${satelliteCardHeightPx}px`,
                              left: "50%",
                              top: "50%",
                              marginLeft: `-${Math.round(satelliteCardWidthPx / 2)}px`,
                              marginTop: `-${Math.round(satelliteCardHeightPx / 2)}px`,
                              zIndex: isSpecPinned ? 60 : 45 + colIdx,
                            }}
                            className={`specimen-card absolute flex flex-col justify-between bg-brand-surface overflow-hidden text-left cursor-pointer transition-colors ${
                              isSpecPinned
                                ? "border-2 border-[#ff4500] shadow-[4px_4px_0px_#ff4500]"
                                : isSpecCycled
                                  ? "border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)]"
                                  : "border border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:border-[#ff4500]"
                            }`}
                          >
                            <div className="w-full flex-1 bg-brand-bg overflow-hidden relative flex items-center justify-center p-1.5">
                              <img
                                src={satImg}
                                alt={spec.medium}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain select-none pointer-events-none"
                                loading={hasScrolledToCollection ? "eager" : "lazy"}
                                decoding="async"
                              />
                            </div>
                            <div className={`px-2 py-1.5 border-t border-brand-text flex items-center justify-between gap-1 ${
                              isSpecPinned ? "bg-[#ff4500] text-white" : "bg-brand-surface text-brand-text"
                            }`}>
                              <span className="text-[9.5px] font-bold uppercase tracking-wide truncate">
                                {spec.medium}
                              </span>
                            </div>
                          </motion.button>
                        );
                      })}
                    </>
                  )}
                </AnimatePresence>

                {/* ARTIFACT THUMBNAIL + STACKED VARIANT THUMBNAILS (Zero variant chrome if item.variants.length === 0) */}
                {maskAsComingSoon ? (
                  <div
                    data-preview-canvas="true"
                    style={{
                      width: `${frameSize.width}px`,
                      height: `${frameSize.height}px`,
                    }}
                    className={`relative shrink-0 overflow-hidden flex items-center justify-center bg-brand-surface border-2 border-brand-text ${
                      isCentered
                        ? "shadow-[10px_10px_0px_var(--color-ink),0_0_0_1.5px_#ff4500]"
                        : "shadow-[5px_5px_0px_var(--color-ink)]"
                    }`}
                  >
                    <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} artifactName={item.name} variant="exhibition" />
                  </div>
                ) : (
                  <ArtifactVariantThumbnailStack
                    artifact={item}
                    variants={item.variants}
                    activeVariantId={activeVariant?.id || null}
                    onSelectVariant={(varId) => {
                      cancelHoverLeaveTimer();
                      setActiveIdx(idx);
                      handleSelectVariant(item, varId);
                    }}
                    trackingMap={trackingMap}
                    frontImageUrl={currentImg}
                    frontImageAlt={activeVariant ? `${item.name} — ${activeVariant.name}` : item.name}
                    onFrontImageLoad={handleImageLoad(currentImg)}
                    widthPx={frameSize.width}
                    heightPx={frameSize.height}
                    density="exhibition"
                    isFocused={isCentered}
                    revealOnlyOnHover
                    eagerLoad={hasScrolledToCollection}
                    onFrontMouseEnter={(e) => {
                      if (isOptimizedMode || isDragging || isScrollingRef.current) return;
                      updatePointerTooltip(e.clientX, e.clientY, true);
                      setTooltipIdx(idx);
                    }}
                    onFrontMouseMove={(e) => {
                      if (isOptimizedMode || isDragging) return;
                      updatePointerTooltip(e.clientX, e.clientY, false);
                      if (tooltipIdx !== idx) setTooltipIdx(idx);
                    }}
                    onFrontMouseLeave={() => {
                      setTooltipIdx((prev) => (prev === idx ? null : prev));
                    }}
                    frontOverlay={
                      <>
                        {((!activeSpecimen && !currentAngleItem) || currentImg === baseThumbnail) && (
                          <ArtifactWatermark
                            artifactName={item.name}
                            artifactId={item.artifactId}
                            collectionName={item.collectionName}
                            variant="subtle"
                          />
                        )}

                        {/* Single Minimal Top-Left Tag */}
                        <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
                          <span className="text-[9px] font-bold uppercase bg-brand-surface text-brand-text px-2 py-0.5 border border-brand-text tracking-[0.06em]">
                            {item.artifactId}
                          </span>
                          {(isComingSoon || isDraft || activeSpecimen || activeVariant) && (
                            <span className="text-[9px] font-bold uppercase bg-[#ff4500] text-white px-2 py-0.5 border border-brand-text tracking-[0.06em]">
                              {isComingSoon
                                ? "SOON"
                                : isDraft
                                  ? "DRAFT"
                                  : activeSpecimen
                                    ? activeSpecimen.medium
                                    : activeVariant?.code || activeVariant?.name}
                            </span>
                          )}
                        </div>

                        {/* Minimal Progress Bar Only During Active Angle Cycling */}
                        {isAutoCycling && itemAngleSeq.length > 1 && (
                          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 bg-brand-surface border border-brand-text px-2 py-1 flex items-center gap-1">
                            {itemAngleSeq.map((it, aIdx) => {
                              const isActiveDot = aIdx === (desktopHoverCycleIndex % itemAngleSeq.length);
                              return (
                                <div
                                  key={it.id}
                                  className={`h-[3px] transition-all duration-200 ${
                                    isActiveDot ? "w-4 bg-[#ff4500]" : "w-1.5 bg-brand-text/25"
                                  }`}
                                />
                              );
                            })}
                          </div>
                        )}

                        {selectedSpecId && (
                          <button
                            type="button"
                            onClick={(e) => handleSelectSpecimen(item.id, null, e)}
                            className="absolute bottom-3 right-3 z-20 text-[9px] font-bold uppercase bg-brand-text text-brand-bg hover:bg-[#ff4500] hover:text-white px-2 py-1 border border-brand-text cursor-pointer tracking-[0.06em] transition-colors"
                          >
                            RESET VIEW
                          </button>
                        )}
                      </>
                    }
                  />
                )}

                {/* CLEAN CENTERED ACTION BAR BELOW EXHIBITION CARD */}
                <AnimatePresence>
                  {isCentered && (!maskAsComingSoon || isOwner) && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      onClick={(e) => e.stopPropagation()}
                      onMouseEnter={() => {
                        cancelHoverLeaveTimer();
                        setTooltipIdx(null);
                      }}
                      style={{
                        top: `calc(50% + ${Math.round(frameSize.height / 2) + (stackBackCount > 0 ? stackBackCount * exhibitionStepY + 18 : 14)}px)`,
                        width: `${Math.max(frameSize.width, 280)}px`,
                      }}
                      className="absolute left-1/2 -translate-x-1/2 z-40 space-y-2 transition-[top,width] duration-300 ease-out"
                    >
                      {maskAsComingSoon ? (
                        <div className="flex items-center justify-center gap-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              soundManager.playClick(0.14);
                              onProductClick(item.rawEntity);
                            }}
                            className="flex-1 py-2 px-3 bg-brand-text hover:bg-[#ff4500] text-brand-bg hover:text-white text-[10px] font-bold uppercase tracking-wider border border-brand-text shadow-[2px_2px_0px_var(--color-ink)] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            <span className="truncate">INSPECT DROP</span>
                            <MoveRight size={12} className="shrink-0" />
                          </button>
                        </div>
                      ) : (
                        <>
                      {activeVariant && (
                        <VariantAvailabilityBanner
                          artifact={item}
                          variant={activeVariant}
                          trackingMap={trackingMap}
                          grantedSpecimenCount={grantedEntries.length}
                          onReturnToMain={() => handleSelectVariant(item, null)}
                        />
                      )}

                      {!activeVariant && item.variants.length > 0 && (
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          {item.variants.map((v, vIdx) => {
                            const vAvail = getArtifactVariantAvailabilityState(v, trackingMap, nowMs);
                            return (
                              <button
                                key={`quick-var-${v.id}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  soundManager.playToggle(0.08);
                                  handleSelectVariant(item, v.id);
                                }}
                                className="px-2 py-0.5 border border-brand-text bg-brand-surface hover:bg-[#ff4500] hover:text-white text-brand-text text-[9px] font-bold uppercase transition-colors cursor-pointer inline-flex items-center gap-1.5"
                                title={`Select ${v.name}`}
                              >
                                {v.colorHex && (
                                  <span
                                    className="w-2 h-2 border border-current shrink-0"
                                    style={{ backgroundColor: v.colorHex }}
                                  />
                                )}
                                <span>{v.code || `VAR 0${vIdx + 1}`}</span>
                                <span className="opacity-65 tabular-nums">{vAvail.badgeText}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center justify-center gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            soundManager.playClick(0.14);
                            onProductClick(
                              item.rawEntity,
                              selectedSpecId || undefined,
                              activeVariant?.id
                            );
                          }}
                          className="flex-1 py-2 px-3 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg text-[10px] font-bold uppercase tracking-wider border border-brand-text shadow-[2px_2px_0px_var(--color-ink)] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <span className="truncate">
                            {activeSpecimen
                              ? `EXPLORE ${activeSpecimen.medium}`.toUpperCase()
                              : activeVariant
                                ? `EXPLORE ${activeVariant.name}`.toUpperCase()
                                : "EXPLORE"}
                          </span>
                          <MoveRight size={12} className="shrink-0" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            soundManager.playClick(0.14);
                            triggerAcquire(
                              item.rawEntity,
                              selectedSpecId || undefined,
                              activeVariant?.id
                            );
                          }}
                          className="shrink-0 py-2 px-4 bg-brand-text hover:bg-[#ff4500] text-brand-bg hover:text-white text-[10px] font-bold uppercase tracking-wider border border-brand-text shadow-[2px_2px_0px_var(--color-ink)] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <ShoppingBag size={12} className="shrink-0" />
                          <span>ACQUIRE</span>
                        </button>

                        {(() => {
                          const desktopLookup = {
                            artifactId: item.artifactId,
                            specimenId: activeSpecimen?.id,
                            variantId: activeVariant?.id,
                          };
                          const isSaved = isWishlisted(desktopLookup);
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                soundManager.playToggle(0.08);
                                toggleWishlist({
                                  artifactId: item.artifactId,
                                  id: item.id,
                                  name: item.name,
                                  inscription: activeInscription || item.inscription,
                                  image: currentImg || item.graphic,
                                  price: activeSpecimen?.price ?? item.specimens[0]?.price,
                                  collectionName: item.collectionName,
                                  specimenId: activeSpecimen?.id,
                                  specimenMedium: activeSpecimen?.medium,
                                  variantId: activeVariant?.id,
                                  variantName: activeVariant?.name,
                                });
                              }}
                              aria-pressed={isSaved}
                              aria-label={isSaved ? `Remove ${item.name} from wishlist` : `Save ${item.name} to wishlist`}
                              title={isSaved ? "Saved to Wishlist" : "Save to Wishlist"}
                              className={`shrink-0 py-2 px-2.5 border border-brand-text shadow-[2px_2px_0px_var(--color-ink)] transition-colors cursor-pointer flex items-center justify-center ${
                                isSaved
                                  ? "bg-brand-accent-ink text-white"
                                  : "bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg"
                              }`}
                            >
                              <Bookmark size={12} fill={isSaved ? "currentColor" : "none"} />
                            </button>
                          );
                        })()}
                      </div>

                      {activeVariant && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            soundManager.playToggle(0.06);
                            handleSelectVariant(item, null);
                          }}
                          className="w-full py-0.5 text-center text-[9px] font-bold uppercase text-brand-text/65 hover:text-[#ff4500] cursor-pointer flex items-center justify-center gap-1"
                        >
                          <RotateCcw size={9} />
                          <span>RETURN TO MAIN</span>
                        </button>
                      )}
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* MINIMAL NEO-BRUTALIST POINTER TOOLTIP */}
      {!isOptimizedMode && typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {!isDragging &&
              tooltipIdx !== null &&
              activeIdx === tooltipIdx &&
              displayItems[tooltipIdx] &&
              !Boolean(displayItems[tooltipIdx].isComingSoon) &&
              (() => {
                const tipItem = displayItems[tooltipIdx];
                const { activeVariant: tipVariant, effectiveSpecimens: tipSpecs, baseThumbnail } =
                  getEffectivePreviewData(tipItem);
                const tipSelectedId = selectedSpecimenMap[tipItem.id];
                const tipAngleSeq = buildSpecimenAngleSequence(tipSpecs, baseThumbnail);
                const tipAuto = tipAngleSeq.length > 0 && !tipSelectedId;
                const tipAngle = tipAuto
                  ? tipAngleSeq[desktopHoverCycleIndex % tipAngleSeq.length]
                  : null;
                const tipSpec = tipSelectedId
                  ? tipSpecs.find((s) => s.id === tipSelectedId) || null
                  : tipAngle
                    ? tipSpecs.find((s) => s.id === tipAngle.specimenId) || null
                    : null;

                return (
                  <motion.div
                    key={`artifact-pointer-tooltip-${tipItem.id}`}
                    ref={tooltipRef}
                    role="tooltip"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.12, ease: "easeOut" }}
                    style={{
                      x: smoothTooltipX,
                      y: smoothTooltipY,
                    }}
                    className="fixed top-0 left-0 z-[85] pointer-events-none select-none will-change-transform max-w-[240px] bg-brand-surface text-brand-text border border-brand-text shadow-[3px_3px_0px_var(--color-ink)] px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-bold uppercase tracking-tight text-brand-text truncate">
                        {tipItem.name}
                      </span>
                      <span className="text-[9px] font-bold text-[#ff4500] uppercase tracking-wider shrink-0">
                        {tipSpec
                          ? tipSpec.medium
                          : tipVariant
                            ? tipVariant.code || tipVariant.name
                            : tipItem.artifactId}
                      </span>
                    </div>
                  </motion.div>
                );
              })()}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
