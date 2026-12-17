import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useMotionValue, useSpring } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  MoveRight,
  Layers,
  Box,
  Camera,
  ShoppingBag,
  Clock,
  RotateCcw,
} from "lucide-react";
import { Artifact, ArtifactVariant, Specimen, Product, Category } from "../types";
import { resolveProductImages, normalizeProductCategory, STUDIO_FALLBACK_IMAGE } from "../lib/productService";
import { calculateArtifactSetPrice, isArtifactComingSoon, formatArtifactSequenceLabel } from "../lib/artifactService";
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
  { y: -2, rotate: 3.7 },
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
    if (!hasScrolledToCollection || displayItems.length === 0) return;

    const urlsToWarm: string[] = [];
    const queueUrl = (u?: string) => {
      if (u && !preloadedUrlsRef.current.has(u) && !urlsToWarm.includes(u)) {
        urlsToWarm.push(u);
      }
    };

    displayItems.forEach((item) => {
      if (item.isComingSoon && !isOwner) return;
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
  }, [hasScrolledToCollection, displayItems, isOwner]);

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
    if (activeIdx === null || isMobile) {
      setDesktopHoverCycleIndex(0);
      return;
    }

    const currentItem = displayItems[activeIdx];
    const currentMaskComingSoon = Boolean(currentItem?.isComingSoon) && !isOwner;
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
  }, [activeIdx, displayItems, isMobile, isOwner, getEffectivePreviewData]);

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

      if (Math.abs(current - clampedTarget) < 0.8) {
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
    [cancelWheelAnimation, updateScrollBounds]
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
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      setActiveMobileIdx(idx);
    }
  };

  if (displayItems.length === 0) {
    return null;
  }

  // =========================================================================
  // MOBILE EXHIBITION LAYOUT (< 768px)
  // =========================================================================
  if (isMobile) {
    const activeMobileItem = displayItems[activeMobileIdx] || displayItems[0];
    const mobileMaskComingSoon = Boolean(activeMobileItem?.isComingSoon) && !isOwner;
    const {
      activeVariant: activeMobileVariant,
      grantedEntries: mobileGrantedEntries,
      effectiveSpecimens: mobileEffectiveSpecs,
      baseThumbnail: mobileBaseThumb,
    } = getEffectivePreviewData(activeMobileItem);
    const mobileSelectedSpecId = selectedSpecimenMap[activeMobileItem.id] || null;
    const activeMobileSpecimen =
      mobileEffectiveSpecs.find((s) => s.id === mobileSelectedSpecId) || null;

    return (
      <div ref={mobileRootRef} className="w-full select-none py-1 space-y-2.5">
        {/* Compact Mobile Header Bar */}
        <div className="px-3 flex items-center justify-between text-[9.5px] font-mono font-bold uppercase tracking-wider text-brand-text/75">
          <div className="flex items-center gap-2 tabular-nums">
            <span className="text-brand-accent font-black">
              {String(activeMobileIdx + 1).padStart(2, "0")} / {String(displayItems.length).padStart(2, "0")}
            </span>
            <span aria-hidden="true" className="text-brand-text/30">·</span>
            <span className="text-brand-text font-black truncate max-w-[160px]">
              {activeMobileItem.name}
            </span>
          </div>
          <span className="text-[9px] font-black uppercase text-brand-text/60 shrink-0">
            {activeMobileItem.collectionName || "CANONICAL"}
          </span>
        </div>

        {/* Mobile Horizontal Carousel */}
        <div
          ref={mobileContainerRef}
          onScroll={handleMobileScroll}
          className="w-full flex items-center gap-4 overflow-x-auto snap-x snap-mandatory hide-scrollbar px-4 py-2"
        >
          {displayItems.map((item, idx) => {
            const isCurrent = activeMobileIdx === idx;
            const maskAsComingSoon = Boolean(item.isComingSoon) && !isOwner;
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
            const mobileFrameDims = maskAsComingSoon
              ? DEFAULT_ARTIFACT_DIMENSIONS
              : getDimensions(cardImg);
            const mobileFrameSize = getExhibitionFrameSize(mobileFrameDims, viewportWidth);

            return (
              <div
                key={item.id}
                ref={(el) => {
                  mobileCardRefs.current[idx] = el;
                }}
                onClick={() => handleMobileSelectIdx(idx)}
                data-artifact-card="true"
                data-product-card="true"
                data-preview-element="true"
                data-artifact-index={idx}
                data-orientation={mobileFrameSize.orientation}
                className={`product-card artifact-card shrink-0 snap-center relative cursor-pointer transition-transform duration-300 ${
                  isCurrent ? "scale-100" : "opacity-85 scale-95"
                }`}
              >
                {maskAsComingSoon ? (
                  <div
                    style={{
                      width: `${mobileFrameSize.width}px`,
                      height: `${mobileFrameSize.height}px`,
                    }}
                    className={`bg-white border-3 border-brand-text overflow-hidden ${
                      isCurrent ? "shadow-[6px_6px_0px_#050505] ring-2 ring-brand-accent" : "shadow-[3px_3px_0px_#050505]"
                    }`}
                  >
                    <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} variant="exhibition" />
                  </div>
                ) : (
                  <ArtifactVariantThumbnailStack
                    artifact={item}
                    variants={item.variants}
                    activeVariantId={cardVariant?.id || null}
                    onSelectVariant={(varId) => handleSelectVariant(item, varId)}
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

                        {/* Clean Corner Tag */}
                        {(itemActiveSpec || cardVariant) && (
                          <div className="absolute top-2 left-2 z-10">
                            <span className="font-mono text-[8px] font-black uppercase bg-brand-accent text-white px-1.5 py-0.5 border border-brand-text">
                              {itemActiveSpec ? itemActiveSpec.medium : cardVariant?.code || cardVariant?.name}
                            </span>
                          </div>
                        )}

                        {/* Inscription */}
                        {(cardVariant?.inscription || item.inscription) && (
                          <div className="absolute bottom-2 left-2 z-10 bg-brand-bg/95 border border-brand-text px-2 py-0.5 shadow-[1.5px_1.5px_0px_#050505]">
                            <span className="font-serif text-sm font-black text-brand-accent leading-none" dir="rtl">
                              {(cardVariant?.inscription || item.inscription || "").startsWith("#")
                                ? cardVariant?.inscription || item.inscription
                                : `# ${cardVariant?.inscription || item.inscription}`}
                            </span>
                          </div>
                        )}
                      </>
                    }
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Clean Compact Mobile Variant & Specimen Rail */}
        {activeMobileItem && (!activeMobileItem.isComingSoon || isOwner) && (
          <div className="mx-3 p-3 bg-brand-surface/95 backdrop-blur-md border-2 border-brand-text shadow-[4px_4px_0px_#050505] space-y-2.5 font-mono">
            {/* Minimal Title Row */}
            <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-brand-text/20">
              <h3 className="text-sm font-black uppercase tracking-tight text-brand-text truncate">
                {activeMobileItem.name}
              </h3>
              <span className="text-[9px] font-bold text-brand-accent uppercase tracking-wider shrink-0">
                {activeMobileSpecimen
                  ? activeMobileSpecimen.medium
                  : activeMobileVariant
                    ? activeMobileVariant.name
                    : `${mobileEffectiveSpecs.length} SPECIMENS`}
              </span>
            </div>

            {activeMobileItem.isComingSoon && !isOwner ? (
              <div className="space-y-2">
                <div className="bg-white border border-brand-text p-2.5 flex items-center justify-between gap-2">
                  <span className="text-[9.5px] font-bold text-black uppercase truncate">
                    {activeMobileItem.launchAnnouncement ||
                      `${formatArtifactSequenceLabel(activeMobileItem.rawEntity, activeMobileIdx)} launching soon.`}
                  </span>
                  <span className="shrink-0 px-2 py-0.5 bg-[#ff4500] text-white text-[8px] font-black uppercase">
                    SOON
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.14);
                    onProductClick(activeMobileItem.rawEntity);
                  }}
                  className="w-full py-2.5 px-3 bg-brand-text hover:bg-brand-accent text-brand-bg hover:text-white text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span>PREVIEW DROP</span>
                  <MoveRight size={12} className="shrink-0" />
                </button>
              </div>
            ) : (
              <>
                {/* Horizontally Stacked Variant Previews (Frameless + Organic Rotations) */}
                {!mobileMaskComingSoon && activeMobileItem.variants.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[8.5px] font-bold uppercase tracking-wider text-brand-text/60">
                      <span>VARIANTS ({activeMobileItem.variants.length + 1})</span>
                    </div>

                    <div className="w-full flex overflow-x-auto hide-scrollbar py-4 px-2.5 snap-x">
                      <div className="mx-auto inline-flex items-center shrink-0">
                      {(() => {
                        const isMainActive = !activeMobileVariant;
                        const mainOffset = MINI_STACK_OFFSETS[0];
                        const mainImgUrl = activeMobileItem.graphic;
                        const mainFrame = getMiniStackFrameSize(getDimensions(mainImgUrl), "mobile");
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playToggle(0.06);
                              handleSelectVariant(activeMobileItem, null);
                            }}
                            style={{
                              transform: isMainActive
                                ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                : `translateY(${mainOffset.y}px) rotate(${mainOffset.rotate}deg)`,
                              zIndex: isMainActive ? 40 : 10,
                            }}
                            className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0 focus:outline-none"
                          >
                            <img
                              src={mainImgUrl}
                              alt="Main"
                              referrerPolicy="no-referrer"
                              loading={hasScrolledToCollection ? "eager" : "lazy"}
                              decoding="async"
                              onLoad={handleImageLoad(mainImgUrl)}
                              style={{
                                width: `${mainFrame.width}px`,
                                height: `${mainFrame.height}px`,
                              }}
                              className={`block object-cover border-[1.5px] transition-all ${
                                isMainActive
                                  ? "border-brand-accent shadow-[4px_4px_0px_#ff4500]"
                                  : "border-brand-text shadow-[3px_3px_0px_#050505]"
                              }`}
                            />
                            <span
                              className={`-mt-2.5 relative z-10 px-2 py-0.5 text-[8.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505] truncate max-w-[116px] ${
                                isMainActive
                                  ? "bg-brand-accent text-white"
                                  : "bg-brand-text text-brand-bg"
                              }`}
                            >
                              MAIN
                            </span>
                          </button>
                        );
                      })()}

                      {activeMobileItem.variants.map((variant, vIdx) => {
                        const isSelectedVar = activeMobileVariant?.id === variant.id;
                        const offset = MINI_STACK_OFFSETS[(vIdx + 1) % MINI_STACK_OFFSETS.length];
                        const varImgUrl = variant.thumbnail || activeMobileItem.graphic;
                        const varFrame = getMiniStackFrameSize(getDimensions(varImgUrl), "mobile");
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            onClick={() => {
                              soundManager.playToggle(0.08);
                              handleSelectVariant(activeMobileItem, variant.id);
                            }}
                            style={{
                              marginLeft: "-12px",
                              transform: isSelectedVar
                                ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                : `translateY(${offset.y}px) rotate(${offset.rotate}deg)`,
                              zIndex: isSelectedVar ? 40 : 11 + vIdx,
                            }}
                            className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0 focus:outline-none"
                          >
                            <img
                              src={varImgUrl}
                              alt={variant.name}
                              referrerPolicy="no-referrer"
                              loading={hasScrolledToCollection ? "eager" : "lazy"}
                              decoding="async"
                              onLoad={handleImageLoad(varImgUrl)}
                              style={{
                                width: `${varFrame.width}px`,
                                height: `${varFrame.height}px`,
                              }}
                              className={`block object-cover border-[1.5px] transition-all ${
                                isSelectedVar
                                  ? "border-brand-accent shadow-[4px_4px_0px_#ff4500]"
                                  : "border-brand-text shadow-[3px_3px_0px_#050505]"
                              }`}
                            />
                            <span
                              className={`-mt-2.5 relative z-10 px-2 py-0.5 text-[8.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505] truncate max-w-[116px] ${
                                isSelectedVar
                                  ? "bg-brand-accent text-white"
                                  : "bg-brand-text text-brand-bg"
                              }`}
                            >
                              {variant.name || variant.code || `VAR ${vIdx + 1}`}
                            </span>
                          </button>
                        );
                      })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Horizontally Stacked Specimen Previews (Frameless + Organic Rotations) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[8.5px] font-bold uppercase tracking-wider text-brand-text/60">
                    <span>SPECIMENS ({mobileGrantedEntries.length})</span>
                    {activeMobileSpecimen && (
                      <button
                        type="button"
                        onClick={() => handleSelectSpecimen(activeMobileItem.id, null)}
                        className="text-brand-accent underline cursor-pointer text-[8.5px] font-bold uppercase"
                      >
                        SHOW ARTWORK
                      </button>
                    )}
                  </div>

                  {mobileGrantedEntries.length > 0 ? (
                    <div className="w-full flex overflow-x-auto hide-scrollbar py-4 px-2.5 snap-x">
                      <div className="mx-auto inline-flex items-center shrink-0">
                      {mobileGrantedEntries.map(({ specimen: spec, images: specImgs }, sIdx) => {
                        const isPinned = mobileSelectedSpecId === spec.id;
                        const offset = MINI_STACK_OFFSETS[sIdx % MINI_STACK_OFFSETS.length];
                        const specImgUrl = specImgs[0] || mobileBaseThumb;
                        const specFrame = getMiniStackFrameSize(getDimensions(specImgUrl), "mobile");
                        return (
                          <button
                            key={spec.id}
                            type="button"
                            onClick={() => handleSelectSpecimen(activeMobileItem.id, spec.id)}
                            style={{
                              marginLeft: sIdx === 0 ? "0px" : "-12px",
                              transform: isPinned
                                ? "translateY(-5px) rotate(0deg) scale(1.06)"
                                : `translateY(${offset.y}px) rotate(${offset.rotate}deg)`,
                              zIndex: isPinned ? 40 : 10 + sIdx,
                            }}
                            className="relative shrink-0 snap-start flex flex-col items-center cursor-pointer transition-transform duration-200 bg-transparent border-0 p-0 focus:outline-none"
                          >
                            <img
                              src={specImgUrl}
                              alt={spec.medium}
                              referrerPolicy="no-referrer"
                              loading={hasScrolledToCollection ? "eager" : "lazy"}
                              decoding="async"
                              onLoad={handleImageLoad(specImgUrl)}
                              style={{
                                width: `${specFrame.width}px`,
                                height: `${specFrame.height}px`,
                              }}
                              className={`block object-cover border-[1.5px] transition-all ${
                                isPinned
                                  ? "border-brand-accent shadow-[4px_4px_0px_#ff4500]"
                                  : "border-brand-text shadow-[3px_3px_0px_#050505]"
                              }`}
                            />
                            <span
                              className={`-mt-2.5 relative z-10 px-2 py-0.5 text-[8.5px] font-mono font-black uppercase tracking-wider leading-none border border-brand-text shadow-[1.5px_1.5px_0px_#050505] truncate max-w-[116px] ${
                                isPinned
                                  ? "bg-brand-accent text-white"
                                  : "bg-brand-text text-brand-bg"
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
                    <p className="text-[9px] font-bold uppercase text-brand-text/55">
                      No specimens in this edition.
                    </p>
                  )}
                </div>

                {/* Compact Single-Row Actions */}
                <div className="grid grid-cols-2 gap-2 pt-0.5">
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
                    className="py-2.5 px-2.5 bg-brand-text hover:bg-brand-bg text-brand-bg hover:text-brand-text text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                    className="py-2.5 px-2.5 bg-brand-accent hover:bg-brand-text text-white text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ShoppingBag size={12} className="shrink-0" />
                    <span>ACQUIRE</span>
                  </button>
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
  const overlapPx = viewportWidth >= 1280 ? 96 : viewportWidth >= 1024 ? 84 : 72;
  const satelliteCardWidthPx = viewportWidth >= 1280 ? 156 : viewportWidth >= 1024 ? 144 : 132;
  const satelliteCardHeightPx = viewportWidth >= 1280 ? 184 : viewportWidth >= 1024 ? 172 : 158;
  const satelliteRowStepPx = viewportWidth >= 1280 ? 196 : viewportWidth >= 1024 ? 182 : 168;

  const getItemSlotSize = (it: DisplayArtifact) => {
    const masked = Boolean(it.isComingSoon) && !isOwner;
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
    const activeMasked = Boolean(activeItem.isComingSoon) && !isOwner;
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
      {/* Desktop Exhibition Controls */}
      <div className="flex items-center justify-between px-6 sm:px-12 mb-2 font-mono text-[9px] font-black uppercase tracking-wider text-brand-text/70">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 bg-brand-accent inline-block" />
          <span>CURATED ARTIFACT EXHIBITION // {displayItems.length} MASTER ARTIFACTS</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden md:inline-flex items-center gap-1.5 text-[8.5px] font-mono font-bold text-brand-text/65 uppercase tracking-widest border border-brand-text/20 bg-brand-surface/80 px-2 py-0.5 shadow-[1px_1px_0px_#050505]">
            <Layers size={10} className="text-brand-accent" />
            <span>HOVER TO REVEAL SPECIMENS // PAN OR DRAG TO EXPLORE</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handlePan("left")}
              disabled={!canScrollLeft}
              data-cursor-snap="true"
              className="w-8 h-8 rounded-full border-2 border-brand-text bg-brand-surface disabled:opacity-30 hover:bg-brand-text hover:text-brand-bg transition-colors shadow-[2px_2px_0px_#050505] flex items-center justify-center cursor-pointer"
              title="Previous Artifact"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => handlePan("right")}
              disabled={!canScrollRight}
              data-cursor-snap="true"
              className="w-8 h-8 rounded-full border-2 border-brand-text bg-brand-surface disabled:opacity-30 hover:bg-brand-text hover:text-brand-bg transition-colors shadow-[2px_2px_0px_#050505] flex items-center justify-center cursor-pointer"
              title="Next Artifact"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Overlapping Staging Area */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUpOrLeave}
        onMouseLeave={handleMouseUpOrLeave}
        className={`w-full overflow-x-auto overflow-y-visible hide-scrollbar pt-12 sm:pt-14 pb-44 sm:pb-52 px-0 cursor-grab active:cursor-grabbing transition-all ${
          isDragging ? "select-none" : ""
        }`}
      >
        <div
          ref={trackRef}
          className="flex items-center min-w-max w-max"
          style={{
            minHeight: viewportWidth >= 1280 ? "470px" : viewportWidth >= 1024 ? "440px" : "410px",
            paddingLeft: `calc(50vw - ${Math.round(firstSlotSize.width / 2)}px)`,
            paddingRight: `calc(50vw - ${Math.round(lastSlotSize.width / 2)}px)`,
          }}
        >
          {displayItems.map((item, idx) => {
            const isCentered = activeIdx === idx;
            const baseOffset = SPECIMEN_OFFSETS[idx % SPECIMEN_OFFSETS.length];
            const isComingSoon = Boolean(item.isComingSoon);
            const isDraft = Boolean(item.isDraft);
            const maskAsComingSoon = isComingSoon && !isOwner;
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
                    if (!isCentered) shiftToArtifact(idx, true);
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

                        return (
                          <motion.button
                            key={`sat-l-${spec.id}-${activeVariant?.id || "main"}`}
                            type="button"
                            initial={{ opacity: 0, scale: 0.85, x: 0, y: centerRowOffset }}
                            animate={{
                              opacity: 1,
                              scale: isSpecPinned ? 1.04 : 1,
                              x: satelliteLeftX,
                              y: centerRowOffset,
                            }}
                            exit={{ opacity: 0, scale: 0.85, x: 0 }}
                            whileHover={{ scale: 1.05, y: centerRowOffset - 4 }}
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
                              zIndex: isSpecPinned ? 60 : 45,
                            }}
                            className={`specimen-card absolute flex flex-col justify-between bg-brand-surface border-2 overflow-hidden text-left cursor-pointer transition-colors ${
                              isSpecPinned
                                ? "border-brand-accent shadow-[5px_5px_0px_#ff4500] ring-1 ring-brand-accent"
                                : isSpecCycled
                                  ? "border-brand-accent/80 shadow-[4px_4px_0px_#050505]"
                                  : "border-brand-text shadow-[4px_4px_0px_#050505] hover:border-brand-accent"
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
                              {activeVariant && (
                                <span className="absolute top-1 left-1 bg-brand-accent text-white font-mono text-[6.5px] font-black uppercase px-1 py-0.2 border border-brand-text">
                                  {activeVariant.code || "VAR"}
                                </span>
                              )}
                            </div>
                            <div className="px-2 py-1.5 border-t border-brand-text bg-brand-surface font-mono">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[8.5px] font-black uppercase text-brand-text truncate">
                                  {spec.medium}
                                </span>
                                {isSpecPinned && (
                                  <span className="text-[6.5px] font-black text-brand-accent uppercase shrink-0">
                                    PIN
                                  </span>
                                )}
                              </div>
                              <div className="text-[7px] font-bold uppercase text-brand-text/60 truncate">
                                {spec.material || spec.sku}
                              </div>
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

                        return (
                          <motion.button
                            key={`sat-r-${spec.id}-${activeVariant?.id || "main"}`}
                            type="button"
                            initial={{ opacity: 0, scale: 0.85, x: 0, y: centerRowOffset }}
                            animate={{
                              opacity: 1,
                              scale: isSpecPinned ? 1.04 : 1,
                              x: satelliteRightX,
                              y: centerRowOffset,
                            }}
                            exit={{ opacity: 0, scale: 0.85, x: 0 }}
                            whileHover={{ scale: 1.05, y: centerRowOffset - 4 }}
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
                              zIndex: isSpecPinned ? 60 : 45,
                            }}
                            className={`specimen-card absolute flex flex-col justify-between bg-brand-surface border-2 overflow-hidden text-left cursor-pointer transition-colors ${
                              isSpecPinned
                                ? "border-brand-accent shadow-[5px_5px_0px_#ff4500] ring-1 ring-brand-accent"
                                : isSpecCycled
                                  ? "border-brand-accent/80 shadow-[4px_4px_0px_#050505]"
                                  : "border-brand-text shadow-[4px_4px_0px_#050505] hover:border-brand-accent"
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
                              {activeVariant && (
                                <span className="absolute top-1 left-1 bg-brand-accent text-white font-mono text-[6.5px] font-black uppercase px-1 py-0.2 border border-brand-text">
                                  {activeVariant.code || "VAR"}
                                </span>
                              )}
                            </div>
                            <div className="px-2 py-1.5 border-t border-brand-text bg-brand-surface font-mono">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[8.5px] font-black uppercase text-brand-text truncate">
                                  {spec.medium}
                                </span>
                                {isSpecPinned && (
                                  <span className="text-[6.5px] font-black text-brand-accent uppercase shrink-0">
                                    PIN
                                  </span>
                                )}
                              </div>
                              <div className="text-[7px] font-bold uppercase text-brand-text/60 truncate">
                                {spec.material || spec.sku}
                              </div>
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
                    className={`relative shrink-0 overflow-hidden flex items-center justify-center bg-white border-2 border-brand-text ${
                      isCentered
                        ? "shadow-[10px_10px_0px_#050505,0_0_0_1.5px_#ff4500]"
                        : "shadow-[5px_5px_0px_#050505]"
                    }`}
                  >
                    <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} variant="exhibition" />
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
                      if (isDragging || isScrollingRef.current) return;
                      updatePointerTooltip(e.clientX, e.clientY, true);
                      setTooltipIdx(idx);
                    }}
                    onFrontMouseMove={(e) => {
                      if (isDragging) return;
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

                        {/* Top Accession & Collection / Active Variant Badge */}
                        <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 font-mono flex-wrap">
                          <span className="text-[8px] font-black uppercase bg-brand-surface text-brand-text px-2 py-0.5 border border-brand-text shadow-[1px_1px_0px_#050505]">
                            {item.artifactId}
                          </span>
                          <span className="text-[7.5px] font-black uppercase bg-brand-text text-brand-bg px-2.5 py-0.5">
                            {item.collectionName?.toUpperCase() || "CANONICAL"}
                          </span>
                          {activeVariant && (
                            <span className="text-[7.5px] font-black uppercase bg-brand-accent text-white px-2 py-0.5 border border-brand-text shadow-[1px_1px_0px_#050505]">
                              {activeVariant.code || activeVariant.name}
                            </span>
                          )}
                          {isDraft && (
                            <span className="text-[7.5px] font-black uppercase bg-amber-100 text-amber-900 px-2 py-0.5 border border-amber-500">
                              DRAFT
                            </span>
                          )}
                          {isComingSoon && (
                            <span className="text-[7.5px] font-black uppercase bg-[#ff4500] text-white px-2 py-0.5 border border-brand-text">
                              COMING SOON
                            </span>
                          )}
                          {activeSpecimen && (
                            <span className="text-[7.5px] font-black uppercase bg-brand-accent text-white px-2 py-0.5 border border-brand-text">
                              {activeSpecimen.medium}
                            </span>
                          )}
                        </div>

                        {/* Top Right Angle / Status Tag */}
                        <div className="absolute top-3 right-3 z-20 flex items-center gap-1 font-mono">
                          {currentAngleItem ? (
                            <span className="text-[7.5px] font-black uppercase bg-brand-surface/95 text-brand-text px-2.5 py-0.5 border border-brand-text shadow-[1px_1px_0px_#050505] flex items-center gap-1">
                              <Camera size={9} className="text-brand-accent" />
                              <span>
                                {currentAngleItem.medium} (0{currentAngleItem.angleIndex + 1}/0
                                {currentAngleItem.totalAnglesForSpecimen})
                              </span>
                            </span>
                          ) : (
                            <span
                              className={`text-[7.5px] font-black uppercase px-2.5 py-0.5 border shadow-[1px_1px_0px_#050505] ${
                                activeSpecimen || activeVariant
                                  ? "bg-brand-accent text-white border-brand-text"
                                  : item.variants.length > 0
                                    ? "bg-brand-surface text-brand-text border-brand-accent"
                                    : "bg-brand-surface/95 text-brand-text/80 border-brand-text"
                              }`}
                            >
                              {activeSpecimen
                                ? "SPECIMEN PINNED"
                                : activeVariant
                                  ? "VARIANT ARTWORK"
                                  : item.variants.length > 0
                                    ? `ARTWORK · +${item.variants.length} VAR`
                                    : "ARTWORK"}
                            </span>
                          )}
                        </div>

                        {/* Segment dots on auto-cycling */}
                        {isAutoCycling && itemAngleSeq.length > 1 && (
                          <div className="absolute bottom-3 inset-x-4 z-20 flex items-center justify-center gap-1">
                            <div className="bg-brand-surface/90 border border-brand-text px-2.5 py-1 flex items-center gap-1.5 shadow-[1px_1px_0px_#050505]">
                              {itemAngleSeq.map((it, aIdx) => {
                                const isActiveDot = aIdx === (desktopHoverCycleIndex % itemAngleSeq.length);
                                return (
                                  <div
                                    key={it.id}
                                    className={`h-1.5 transition-all duration-200 ${
                                      isActiveDot ? "w-3 bg-brand-accent" : "w-1.5 bg-brand-text/30"
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Arabic Inscription Plaque */}
                        {!isAutoCycling && activeInscription && (
                          <div className="absolute bottom-2.5 left-2.5 z-20">
                            <div className="bg-brand-bg/95 border-2 border-brand-text px-2.5 py-1 shadow-[2px_2px_0px_#050505] flex items-center">
                              <span className="font-serif text-base sm:text-lg font-black text-brand-accent leading-none" dir="rtl">
                                {activeInscription.startsWith("#") ? activeInscription : `# ${activeInscription}`}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Reset Specimen Pin button */}
                        {selectedSpecId && (
                          <button
                            type="button"
                            onClick={(e) => handleSelectSpecimen(item.id, null, e)}
                            className="absolute bottom-2.5 right-2.5 z-20 text-[7.5px] font-mono font-black uppercase bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white px-2 py-0.5 border border-brand-text shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
                          >
                            VIEW {activeVariant ? "VARIANT" : "ARTWORK"}
                          </button>
                        )}

                        {/* Uncentered Bottom Specimen Count */}
                        {!isCentered && (
                          <div className="absolute bottom-2.5 right-2.5 z-20 font-mono text-[8.5px] font-black uppercase bg-brand-surface text-brand-text px-2 py-0.5 border border-brand-text shadow-[1.5px_1.5px_0px_#050505]">
                            {item.specimens.length} SPECIMENS
                          </div>
                        )}
                      </>
                    }
                  />
                )}

                {/* COMPACT CENTERED ACTION STRIP + REAL-TIME VARIANT BANNER (Only when Variant selected) */}
                <AnimatePresence>
                  {isCentered && !maskAsComingSoon && (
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
                        top: `calc(50% + ${Math.round(frameSize.height / 2) + (stackBackCount > 0 ? stackBackCount * exhibitionStepY + 20 : 14)}px)`,
                        width: `${Math.max(frameSize.width, 300)}px`,
                      }}
                      className="absolute left-1/2 -translate-x-1/2 z-40 space-y-2 transition-[top,width] duration-300 ease-out"
                    >
                      {activeVariant && (
                        <VariantAvailabilityBanner
                          artifact={item}
                          variant={activeVariant}
                          trackingMap={trackingMap}
                          grantedSpecimenCount={grantedEntries.length}
                          onReturnToMain={() => handleSelectVariant(item, null)}
                        />
                      )}

                      {/* Quick Variant Selector Chips only if variants exist and none is currently active (gives obvious cue alongside peeking corners) */}
                      {!activeVariant && item.variants.length > 0 && (
                        <div className="flex flex-wrap items-center justify-center gap-1 font-mono">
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
                                className="px-2 py-1 border border-brand-text bg-brand-surface hover:bg-brand-accent hover:text-white text-brand-text text-[7.5px] font-black uppercase shadow-[2px_2px_0px_#050505] transition-colors cursor-pointer inline-flex items-center gap-1.5"
                                title={`Stack ${v.name} over Main artwork`}
                              >
                                {v.colorHex && (
                                  <span
                                    className="w-2 h-2 border border-current shrink-0"
                                    style={{ backgroundColor: v.colorHex }}
                                  />
                                )}
                                <span>{v.code || `VAR 0${vIdx + 1}`}</span>
                                <span className="opacity-70 tabular-nums">({vAvail.badgeText})</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center justify-center gap-2 font-mono whitespace-nowrap">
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
                          className="flex-1 py-1.5 px-3 bg-brand-text hover:bg-brand-bg text-brand-bg hover:text-brand-text text-[8.5px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <span className="truncate">
                            {activeSpecimen
                              ? `EXPLORE ${activeSpecimen.medium}`.toUpperCase()
                              : activeVariant
                                ? `EXPLORE ${activeVariant.name}`.toUpperCase()
                                : "EXPLORE ARTIFACT"}
                          </span>
                          <MoveRight size={10} className="shrink-0" />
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
                          className="shrink-0 py-1.5 px-3.5 bg-brand-accent hover:bg-brand-text text-white text-[8.5px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <ShoppingBag size={10} className="shrink-0" />
                          <span>ACQUIRE</span>
                        </button>
                      </div>

                      {activeVariant && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            soundManager.playToggle(0.06);
                            handleSelectVariant(item, null);
                          }}
                          className="w-full py-1 text-center font-mono text-[7.5px] font-black uppercase text-brand-text/65 hover:text-brand-accent cursor-pointer flex items-center justify-center gap-1"
                        >
                          <RotateCcw size={8} />
                          <span>RETURN TO MAIN ARTWORK</span>
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* MINIMIZED CURSOR-FOLLOWING ARTIFACT POINTER TOOLTIP */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {!isDragging &&
              tooltipIdx !== null &&
              activeIdx === tooltipIdx &&
              displayItems[tooltipIdx] &&
              !(Boolean(displayItems[tooltipIdx].isComingSoon) && !isOwner) &&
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
                const tipSetCalc = calculateArtifactSetPrice(tipItem.rawEntity as any, tipItem.specimens);
                const tipArtifactNum = String(tooltipIdx + 1).padStart(2, "0");
                const tipSeqLabel = formatArtifactSequenceLabel(tipItem.rawEntity, tooltipIdx);
                const tipConcept =
                  stripGenericArtifactPlaceholder(tipItem.concept, tipItem.name) ||
                  stripGenericArtifactPlaceholder(tipItem.symbolicTagline, tipItem.name);

                return (
                  <motion.div
                    key={`artifact-pointer-tooltip-${tipItem.id}`}
                    ref={tooltipRef}
                    role="tooltip"
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.94 }}
                    transition={{ duration: 0.12, ease: "easeOut" }}
                    style={{
                      x: smoothTooltipX,
                      y: smoothTooltipY,
                    }}
                    className="fixed top-0 left-0 z-[85] pointer-events-none select-none will-change-transform w-[216px] max-w-[244px] bg-brand-surface/95 backdrop-blur-md text-brand-text border-[1.5px] border-brand-text shadow-[3px_3px_0px_#050505] px-2.5 py-1.5 font-mono"
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute w-2 h-2 bg-brand-accent border border-brand-text rotate-45 ${
                        tooltipFlip.flipX ? "-right-1" : "-left-1"
                      } ${tooltipFlip.flipY ? "-bottom-1" : "-top-1"}`}
                    />

                    <div className="flex items-center justify-between gap-2 text-[6.5px] font-black uppercase tracking-widest border-b border-brand-text/15 pb-0.5">
                      <span className="text-brand-accent truncate">
                        {tipVariant
                          ? `VARIANT // ${tipVariant.code || tipVariant.name}`
                          : tipItem.isDraft
                            ? `DRAFT // ART ${tipArtifactNum}`
                            : tipItem.isComingSoon
                              ? `COMING SOON // ${tipSeqLabel.toUpperCase()}`
                              : `ARTIFACT // ${tipArtifactNum}`}
                      </span>
                      <span className="text-brand-text/60 font-bold shrink-0">
                        {tipItem.artifactId}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-1.5 pt-1">
                      <span className="text-[10.5px] font-black uppercase tracking-tight text-brand-text truncate leading-none">
                        # {tipItem.name}
                      </span>
                      <span className="text-[7px] font-black text-brand-accent uppercase tracking-wider shrink-0 leading-none">
                        {tipSpec ? tipSpec.medium : `${tipSpecs.length} SPEC`}
                      </span>
                    </div>

                    {tipConcept && (
                      <p className="mt-1 text-[7px] font-bold text-brand-text/75 uppercase tracking-wide line-clamp-1 leading-tight border-l-[1.5px] border-brand-accent pl-1.5">
                        {tipConcept}
                      </p>
                    )}

                    <div className="mt-1 pt-0.5 border-t border-brand-text/15 flex items-center justify-between gap-1.5 text-[6.5px] font-black uppercase tracking-wider">
                      <span className="text-brand-text/80 flex items-center gap-1 truncate">
                        <span className="truncate">
                          {tipSpec ? `CLICK FOR ${tipSpec.medium}` : "CLICK TO EXPLORE"}
                        </span>
                        <MoveRight size={8} className="shrink-0 text-brand-accent" />
                      </span>
                      {tipSetCalc.hasDiscount && tipSetCalc.setPrice > 0 && (
                        <span className="text-brand-accent flex items-center gap-0.5 shrink-0">
                          <Box size={7.5} />
                          <span>SET</span>
                        </span>
                      )}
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
