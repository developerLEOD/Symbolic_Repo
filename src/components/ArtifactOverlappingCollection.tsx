import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useMotionValue, useSpring } from "motion/react";
import { ChevronLeft, ChevronRight, MoveRight, Layers, Box, Check, Sparkles, Camera, Eye, ShoppingBag, Clock } from "lucide-react";
import { Artifact, Specimen, Product, Category } from "../types";
import { resolveProductImages, normalizeProductCategory, STUDIO_FALLBACK_IMAGE } from "../lib/productService";
import { calculateArtifactSetPrice, isArtifactComingSoon, formatArtifactSequenceLabel } from "../lib/artifactService";
import { buildSpecimenAngleSequence, SpecimenAngleSequenceItem } from "../lib/specimenAngles";
import { soundManager } from "../lib/soundEffects";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import { useAuth } from "../lib/AuthContext";
import {
  DEFAULT_ARTIFACT_DIMENSIONS,
  getExhibitionFrameSize,
  useImageDimensions,
} from "../lib/artifactFrameSizing";

interface ArtifactOverlappingCollectionProps {
  artifacts?: Artifact[];
  specimens?: Specimen[];
  products?: Product[];
  categories?: Category[];
  onProductClick: (entity: Artifact | Product, specimenId?: string) => void;
  onAcquireClick?: (entity: Artifact | Product, specimenId?: string) => void;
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

// Brutalist coordinate offsets for orbiting specimen plates (Clean spacing with subtle overlap)
const SPECIMEN_SCATTER_OFFSETS = [
  { x: "-195px", y: "-4px", rotate: -3.5 },
  { x: "103%", y: "24px", rotate: 3.2 },
  { x: "-190px", y: "196px", rotate: 2.2 },
  { x: "103%", y: "224px", rotate: -2.6 },
  { x: "-185px", y: "396px", rotate: -1.8 },
  { x: "103%", y: "424px", rotate: 2.4 },
  { x: "-195px", y: "596px", rotate: -2.2 },
  { x: "103%", y: "624px", rotate: 2.0 },
  { x: "-190px", y: "796px", rotate: -1.8 },
  { x: "103%", y: "824px", rotate: 1.8 },
  { x: "-185px", y: "996px", rotate: -1.5 },
  { x: "103%", y: "1024px", rotate: 1.5 },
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
  const navigate = useNavigate();
  const triggerAcquire = useCallback((entity: Artifact | Product, specimenId?: string) => {
    if (onAcquireClick) {
      onAcquireClick(entity, specimenId);
    } else {
      const ent: any = entity;
      const identifier = ent.artifactId || ent.productId || ent.sku || ent.id;
      navigate(specimenId ? `/acquisitions/${identifier}?specimen=${specimenId}` : `/acquisitions/${identifier}`);
    }
  }, [onAcquireClick, navigate]);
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
          rawEntity: first,
          isComingSoon: isArtifactComingSoon(first),
        };
      });
    }

    return [];
  }, [artifacts, specimens, products, categories]);

  // Track active specimen preview per artifact card
  const [selectedSpecimenMap, setSelectedSpecimenMap] = useState<Record<string, string | null>>({});
  const [desktopHoverCycleIndex, setDesktopHoverCycleIndex] = useState(0);

  // Desktop state
  const sectionRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [scatterVisibleIdx, setScatterVisibleIdx] = useState<number | null>(null);
  const isInteractingWithSatellitesRef = useRef(false);
  const hasUserInteractedRef = useRef(false);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Minimized cursor-following pointer tooltip state (motion values prevent per-pixel React re-renders)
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

      if (
        tooltipFlipRef.current.flipX !== flipX ||
        tooltipFlipRef.current.flipY !== flipY
      ) {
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

  // Dismiss pointer tooltip while scrolling page so it never lingers orphaned
  useEffect(() => {
    if (tooltipIdx === null) return;
    const hideTooltip = () => setTooltipIdx(null);
    window.addEventListener("scroll", hideTooltip, { passive: true });
    return () => window.removeEventListener("scroll", hideTooltip);
  }, [tooltipIdx]);

  // Collect artifact & active specimen image URLs to resolve exact natural aspect ratios
  const observedImageUrls = useMemo(() => {
    const urls: string[] = [];
    displayItems.forEach((item, idx) => {
      if (item.graphic) urls.push(item.graphic);
      const selectedSpecId = selectedSpecimenMap[item.id];
      if (selectedSpecId) {
        const spec = item.specimens.find((s) => s.id === selectedSpecId);
        const img = spec?.images?.[0] || spec?.thumbnailImage;
        if (img) urls.push(img);
      }
      if (activeIdx === idx) {
        item.specimens.forEach((s) => {
          (s.images || []).forEach((img) => {
            if (img) urls.push(img);
          });
          if (s.thumbnailImage) urls.push(s.thumbnailImage);
        });
      }
    });
    return urls;
  }, [displayItems, selectedSpecimenMap, activeIdx]);

  const { getDimensions, handleImageLoad, resolvedCount } = useImageDimensions(observedImageUrls);

  // Interval-driven clean cycling through specimen angles for the centered active artifact (desktop only)
  useEffect(() => {
    if (activeIdx === null || isMobile) {
      setDesktopHoverCycleIndex(0);
      return;
    }

    const currentItem = displayItems[activeIdx];
    const currentMaskComingSoon = Boolean(currentItem?.isComingSoon) && !isOwner;
    if (!currentItem || currentMaskComingSoon || currentItem.specimens.length === 0) {
      setDesktopHoverCycleIndex(0);
      return;
    }

    const angleSeq = buildSpecimenAngleSequence(currentItem.specimens, currentItem.graphic);
    if (angleSeq.length === 0) return;

    setDesktopHoverCycleIndex(0);
    const interval = setInterval(() => {
      setDesktopHoverCycleIndex((prev) => (prev + 1) % angleSeq.length);
    }, 1600);

    return () => {
      clearInterval(interval);
    };
  }, [activeIdx, displayItems, isMobile]);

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

  // Clean up mobile RAF on unmount
  useEffect(() => {
    return () => {
      if (mobileRafRef.current !== null) {
        cancelAnimationFrame(mobileRafRef.current);
      }
    };
  }, []);

  // Keep activeMobileIdx within bounds
  useEffect(() => {
    if (activeMobileIdx >= displayItems.length && displayItems.length > 0) {
      setActiveMobileIdx(0);
    }
  }, [displayItems.length, activeMobileIdx]);

  // Desktop target scroll & animation references for smooth LERP centering
  const targetScrollRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const isScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastWheelTimeRef = useRef<number>(0);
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

  // Monitor desktop scroll bounds
  const updateScrollBounds = useCallback(() => {
    if (!containerRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = containerRef.current;
    setCanScrollLeft(scrollLeft > 10);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 10);
  }, []);

  // Smooth LERP (Linear Interpolation) scrolling engine to center artifacts
  const lerpScrollTo = useCallback((targetScrollLeft: number, onFrame?: () => void, onComplete?: () => void) => {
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
    const lerpSpeed = 0.12; // buttery, fluid LERP rate
    let lastTime = performance.now();

    const step = (now: number) => {
      if (!containerRef.current) return;
      const deltaMs = Math.min(32, now - lastTime);
      lastTime = now;

      // Frame-rate independent lerp calculation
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
  }, [cancelWheelAnimation, updateScrollBounds]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      if (hoverLeaveTimerRef.current) {
        clearTimeout(hoverLeaveTimerRef.current);
      }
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

  // Step smoothly to a specific artifact by index, LERPing it directly into center without activating preview by default
  const shiftToArtifact = useCallback((targetIdx: number, activatePreview = false) => {
    if (targetIdx < 0 || targetIdx >= displayItems.length) return;
    const desktopContainer = containerRef.current;
    if (desktopContainer) {
      const targetEl = itemRefs.current[targetIdx];
      if (targetEl) {
        markScrollActive();

        // Use immutable offsetLeft / offsetWidth for rock-solid centering
        const cardCenter = targetEl.offsetLeft + targetEl.offsetWidth / 2;
        const targetScroll = cardCenter - desktopContainer.clientWidth / 2;

        if (activatePreview) {
          cancelHoverLeaveTimer();
          setActiveIdx(targetIdx);
          setScatterVisibleIdx(targetIdx);
        }

        lerpScrollTo(targetScroll);
      }
    }
  }, [displayItems.length, lerpScrollTo, markScrollActive, cancelHoverLeaveTimer]);

  // Revert back to default layout (no forced container re-centering)
  const revertToDefault = useCallback(() => {
    cancelHoverLeaveTimer();
    setTooltipIdx(null);
    setActiveIdx(null);
    setScatterVisibleIdx(null);
    setSelectedSpecimenMap({});
  }, [cancelHoverLeaveTimer]);

  // Delayed revert (0.4s) after cursor moves away from artifact hover state
  const scheduleRevertToDefault = useCallback(() => {
    cancelHoverLeaveTimer();
    setTooltipIdx(null);
    hoverLeaveTimerRef.current = setTimeout(() => {
      hoverLeaveTimerRef.current = null;
      setActiveIdx(null);
      setScatterVisibleIdx(null);
      setSelectedSpecimenMap({});
    }, 400);
  }, [cancelHoverLeaveTimer]);

  // Initial mount, resize & dimension-resolution centering for default state
  useEffect(() => {
    if (displayItems.length > 0 && containerRef.current && !hasUserInteractedRef.current && activeIdxRef.current === null) {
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

  // Keep a reference to current activeIdx
  const activeIdxRef = useRef<number | null>(activeIdx);

  useEffect(() => {
    activeIdxRef.current = activeIdx;
  }, [activeIdx]);

  // Wheel scroll listener: never traps normal vertical page scroll!
  // Only smooth-pans horizontally on two-finger horizontal trackpad swipes (deltaX) or Shift+Wheel.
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
      if (!isHorizontalIntent) {
        return;
      }

      const rawDelta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(rawDelta) < 4) return;

      if (desktopContainer && desktopContainer.contains(targetEl)) {
        const currentTarget =
          targetScrollRef.current !== null ? targetScrollRef.current : desktopContainer.scrollLeft;
        const maxScroll = desktopContainer.scrollWidth - desktopContainer.clientWidth;
        if (maxScroll <= 0) return;

        // If already at edge scrolling further out, release back to browser
        if ((currentTarget <= 1 && rawDelta < 0) || (currentTarget >= maxScroll - 1 && rawDelta > 0)) {
          return;
        }

        e.preventDefault();
        markScrollActive();

        // Smooth cumulative horizontal inertia pan rather than discrete 250ms stepped jumps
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

  // Smooth desktop manual pan without activating preview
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

    const next = direction === "right"
      ? Math.min(displayItems.length - 1, closestIdx + 1)
      : Math.max(0, closestIdx - 1);
    shiftToArtifact(next, false);
  };

  // Desktop Mouse Drag-to-pan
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

  // Specimen switching handlers on the centered artifact
  const handleSelectSpecimen = (artifactId: string, specimenId: string | null, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    soundManager.playToggle(0.08);
    setSelectedSpecimenMap((prev) => ({
      ...prev,
      [artifactId]: prev[artifactId] === specimenId ? null : specimenId,
    }));
  };

  const handlePinSpecimen = (artifactId: string, specimenId: string) => {
    setSelectedSpecimenMap((prev) => {
      if (prev[artifactId] === specimenId) return prev;
      soundManager.playToggle(0.06);
      return {
        ...prev,
        [artifactId]: specimenId,
      };
    });
  };

  const handleDesktopItemClick = (item: DisplayArtifact, index: number) => {
    if (hasMovedDuringDrag || (item.isComingSoon && !isOwner)) return;
    soundManager.playClick(0.14);
    const selectedSpecId = selectedSpecimenMap[item.id] || undefined;
    onProductClick(item.rawEntity, selectedSpecId);
  };

  // Mobile scroll tracking throttled via requestAnimationFrame to prevent forced reflow & GPU heating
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
    const mobileChildSpecs = activeMobileItem?.specimens || [];
    const mobileSelectedSpecId = selectedSpecimenMap[activeMobileItem.id];
    const activeMobileSpecimen = mobileChildSpecs.find((s) => s.id === mobileSelectedSpecId) || null;
    const mobileDisplayImg = activeMobileSpecimen?.images?.[0] || activeMobileSpecimen?.thumbnailImage || activeMobileItem.graphic;
    const minMobilePrice = mobileChildSpecs.length > 0 ? Math.min(...mobileChildSpecs.map((s) => s.price)) : 0;

    return (
      <div className="w-full select-none py-2 space-y-4">
        {/* Mobile Header Bar */}
        <div className="px-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-brand-accent inline-block" />
            <span className="font-mono text-[9px] font-black uppercase tracking-wider text-brand-text">
              ARTIFACT {String(activeMobileIdx + 1).padStart(2, "0")} / {String(displayItems.length).padStart(2, "0")}
            </span>
          </div>
          <span className="font-mono text-[8.5px] font-black uppercase bg-brand-text text-brand-bg px-2 py-0.5">
            {activeMobileItem.collectionName?.toUpperCase() || "CANONICAL"}
          </span>
        </div>

        {/* Mobile Horizontal Carousel */}
        <div
          ref={mobileContainerRef}
          onScroll={handleMobileScroll}
          className="w-full flex items-center gap-4 overflow-x-auto snap-x snap-mandatory hide-scrollbar px-6 py-2"
        >
          {displayItems.map((item, idx) => {
            const isCurrent = activeMobileIdx === idx;
            const maskAsComingSoon = Boolean(item.isComingSoon) && !isOwner;
            const itemSelectedSpecId = selectedSpecimenMap[item.id];
            const itemActiveSpec = maskAsComingSoon
              ? null
              : item.specimens.find((s) => s.id === itemSelectedSpecId);
            const cardImg = itemActiveSpec?.images?.[0] || itemActiveSpec?.thumbnailImage || item.graphic;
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
                style={{
                  width: `${mobileFrameSize.width}px`,
                  height: `${mobileFrameSize.height}px`,
                }}
                className={`product-card artifact-card shrink-0 snap-center overflow-hidden ${
                  maskAsComingSoon ? "bg-white" : "bg-brand-bg"
                } border-3 border-brand-text transition-[width,height,transform,box-shadow,opacity] duration-300 relative cursor-pointer ${
                  isCurrent
                    ? "shadow-[8px_8px_0px_#050505] scale-100 ring-2 ring-brand-accent"
                    : "shadow-[3px_3px_0px_#050505] opacity-80 scale-95"
                }`}
              >
                {maskAsComingSoon ? (
                  /* Coming Soon Cover: White bg, Black "Artifact 00x" small + Orange "COMING SOON!" big, NO watermark */
                  <ComingSoonArtifactCover
                    artifactCode={artifactSequenceLabel}
                    variant="exhibition"
                  />
                ) : (
                  /* Central Artwork Graphic — tight border around actual image, zero white banners */
                  <div className="w-full h-full relative flex items-center justify-center bg-brand-bg overflow-hidden">
                    <img
                      src={cardImg}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      onLoad={handleImageLoad(cardImg)}
                      className="w-full h-full object-cover object-center block select-none"
                      loading="lazy"
                    />

                    {/* Archival Watermark on Central Graphic / Artwork */}
                    {(!itemActiveSpec || cardImg === item.graphic) && (
                      <ArtifactWatermark
                        artifactName={item.name}
                        artifactId={item.artifactId}
                        collectionName={item.collectionName}
                        variant="subtle"
                      />
                    )}

                    {/* Top Accession Tag */}
                    <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1 flex-wrap">
                      <span className="font-mono text-[8px] font-black bg-brand-surface text-brand-text px-1.5 py-0.5 border border-brand-text">
                        {item.artifactId}
                      </span>
                      {item.isDraft && (
                        <span className="font-mono text-[7.5px] font-black uppercase bg-amber-100 text-amber-900 px-1.5 py-0.5 border border-amber-500">
                          DRAFT
                        </span>
                      )}
                      {item.isComingSoon && (
                        <span className="font-mono text-[7.5px] font-black uppercase bg-[#ff4500] text-white px-1.5 py-0.5 border border-brand-text">
                          COMING SOON
                        </span>
                      )}
                      {itemActiveSpec && (
                        <span className="font-mono text-[7.5px] font-black uppercase bg-brand-accent text-white px-1.5 py-0.5 border border-brand-text">
                          {itemActiveSpec.medium}
                        </span>
                      )}
                    </div>

                    {/* Top Mode Badge */}
                    <div className="absolute top-2.5 right-2.5 z-10">
                      <span className="font-mono text-[7.5px] font-black uppercase bg-brand-surface/90 text-brand-text/75 px-1.5 py-0.5 border border-brand-text/50">
                        {itemActiveSpec ? "SPECIMEN" : "CENTRAL GRAPHIC"}
                      </span>
                    </div>

                    {/* Arabic Inscription */}
                    {item.inscription && (
                      <div className="absolute bottom-2.5 left-2.5 z-10 bg-brand-bg/95 border-2 border-brand-text px-2 py-0.5 shadow-[1.5px_1.5px_0px_#050505]">
                        <span className="font-serif text-sm font-black text-brand-accent leading-none" dir="rtl">
                          {item.inscription.startsWith("#") ? item.inscription : `# ${item.inscription}`}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Mobile Curatorial Dossier & Specimen Selector (Omitted on public Coming Soon cards) */}
        {activeMobileItem && (!activeMobileItem.isComingSoon || isOwner) && (
          <div className="mx-4 p-4 bg-brand-surface/90 backdrop-blur-md border-2 border-brand-text shadow-[6px_6px_0px_#050505] space-y-3 font-mono">
            {/* Header: Accession & Identity */}
            <div className="flex items-center justify-between text-[8.5px] text-brand-accent font-black uppercase tracking-widest border-b-2 border-brand-text pb-1.5">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-brand-accent inline-block" />
                ARTIFACT // {String(activeMobileIdx + 1).padStart(2, "0")}
                {activeMobileItem.isDraft && " [DRAFT]"}
                {activeMobileItem.isComingSoon && " [COMING SOON]"}
              </span>
              <span className="text-brand-text/70">
                {activeMobileItem.artifactId}
              </span>
            </div>

            {/* Name & Inscription */}
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-base font-black uppercase tracking-tight text-brand-text">
                # {activeMobileItem.name}
              </h3>
              <span className="text-[9px] font-black text-brand-accent uppercase tracking-wider">
                {activeMobileSpecimen ? activeMobileSpecimen.medium : `${mobileChildSpecs.length} SPECIMENS`}
              </span>
            </div>

            {(activeMobileItem.concept || activeMobileItem.symbolicTagline) && (
              <p className="text-[10px] font-bold text-brand-text/80 uppercase tracking-wide border-l-2 border-brand-accent pl-2">
                {activeMobileItem.concept || activeMobileItem.symbolicTagline}
              </p>
            )}

            {/* SEPARATE SPECIMENS SELECTOR OR PRE-LAUNCH ANNOUNCEMENT */}
            {activeMobileItem.isComingSoon && !isOwner ? (
              <div className="border-t border-brand-text/20 pt-2.5 space-y-2">
                <div className="bg-white border-2 border-brand-text p-3 flex items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="text-[8px] font-black uppercase tracking-widest text-[#ff4500] flex items-center gap-1">
                      <Clock size={10} />
                      <span>PRE-LAUNCH ANNOUNCEMENT</span>
                    </span>
                    <p className="text-[10px] font-bold text-black uppercase">
                      {activeMobileItem.launchAnnouncement || `${formatArtifactSequenceLabel(activeMobileItem.rawEntity, activeMobileIdx)} launching soon.`}
                    </p>
                  </div>
                  <span className="shrink-0 px-2 py-1 bg-[#ff4500] text-white text-[8px] font-black uppercase">
                    COMING SOON!
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.14);
                    onProductClick(activeMobileItem.rawEntity);
                  }}
                  className="w-full py-3 px-3 bg-brand-text hover:bg-brand-accent text-brand-bg hover:text-white text-[10.5px] sm:text-xs font-black uppercase tracking-wider border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span>EXPLORE LAUNCH ANNOUNCEMENT</span>
                  <MoveRight size={13} className="shrink-0" />
                </button>
              </div>
            ) : (
              <>
                <div className="border-t border-brand-text/20 pt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[8px] font-black uppercase text-brand-text/80">
                    <span className="flex items-center gap-1">
                      <Layers size={10} className="text-brand-accent" />
                      <span>SEPARATE SPECIMENS ({mobileChildSpecs.length}):</span>
                    </span>
                    <span className="text-brand-accent">TAP TO PREVIEW</span>
                  </div>

                  {/* Scattered Brutalist Specimen Preview Plates */}
                  <div className={`grid gap-2.5 sm:gap-3.5 py-2 px-1 ${
                    mobileChildSpecs.length === 1
                      ? "grid-cols-1 max-w-[180px] mx-auto"
                      : mobileChildSpecs.length === 2
                        ? "grid-cols-2"
                        : "grid-cols-2 sm:grid-cols-3"
                  }`}>
                    {mobileChildSpecs.map((spec, specIdx) => {
                      const isSelected = mobileSelectedSpecId === spec.id;
                      const specImg = spec.images?.[0] || spec.thumbnailImage || activeMobileItem.graphic;

                      return (
                        <button
                          key={spec.id}
                          type="button"
                          onClick={(e) => handleSelectSpecimen(activeMobileItem.id, spec.id, e)}
                          onMouseEnter={() => soundManager.playHover(0.02)}
                          className={`relative p-1.5 text-left border-2 font-mono transition-colors cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? "bg-brand-surface border-brand-accent ring-2 ring-brand-accent shadow-[4px_4px_0px_#ff4500] z-10"
                              : "bg-brand-surface border-brand-text shadow-[3px_3px_0px_#050505] hover:border-brand-accent hover:shadow-[4px_4px_0px_#050505]"
                          }`}
                          title={`Preview ${spec.medium}`}
                        >
                          {/* Specimen Visual Thumbnail */}
                          <div className="w-full h-20 sm:h-24 bg-brand-bg border border-brand-text/30 overflow-hidden flex items-center justify-center relative">
                            <img
                              src={specImg}
                              alt={spec.medium}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain p-1 select-none pointer-events-none"
                              loading="lazy"
                            />
                            {isSelected ? (
                              <div className="absolute top-1 right-1 px-1.5 py-0.5 bg-brand-accent text-white text-[7px] font-black uppercase tracking-wider leading-none shadow-[1px_1px_0px_#050505]">
                                ACTIVE
                              </div>
                            ) : (
                              <div className="absolute top-1 right-1 px-1.5 py-0.5 bg-brand-surface/90 text-brand-text text-[6.5px] font-black uppercase tracking-wider leading-none border border-brand-text/40">
                                0{specIdx + 1}
                              </div>
                            )}
                          </div>

                          {/* Specimen Metadata Info */}
                          <div className="pt-1.5 space-y-0.5">
                            <div className="text-[9px] sm:text-[9.5px] font-black uppercase truncate flex items-center justify-between text-brand-text">
                              <span className="truncate">{spec.medium}</span>
                              {isSelected && <Check size={10} className="text-brand-accent shrink-0 ml-1" />}
                            </div>
                            <div className={`text-[7.5px] font-bold uppercase truncate ${isSelected ? "text-brand-accent" : "text-brand-text/60"}`}>
                              {spec.material || "CANONICAL"}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Direct Explore Artifact & Specimens + Acquire Buttons */}
                <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.14);
                      onProductClick(activeMobileItem.rawEntity, mobileSelectedSpecId || undefined);
                    }}
                    className="flex-1 min-w-[180px] py-3 px-3 bg-brand-text hover:bg-brand-bg text-brand-bg hover:text-brand-text text-[10.5px] sm:text-xs font-black uppercase tracking-wider border-2 border-brand-text shadow-[3px_3px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <span>
                      {activeMobileSpecimen
                        ? `OPEN ${activeMobileSpecimen.medium.toUpperCase()} DOSSIER`
                        : "EXPLORE ARTIFACT & SPECIMENS"}
                    </span>
                    <MoveRight size={13} className="shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.14);
                      triggerAcquire(activeMobileItem.rawEntity, mobileSelectedSpecId || undefined);
                    }}
                    className="shrink-0 py-3 px-4 bg-brand-accent hover:bg-brand-text text-white text-[10.5px] sm:text-xs font-black uppercase tracking-wider border-2 border-brand-text shadow-[3px_3px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ShoppingBag size={13} className="shrink-0" />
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
  // Curated horizontal overlapping presentation of ARTIFACTS featuring their
  // Central Graphics with interactive separate specimen satellites & dossier.
  // =========================================================================
  const overlapPx = viewportWidth >= 1280 ? 96 : viewportWidth >= 1024 ? 84 : 72;
  const satelliteCardWidthPx = viewportWidth >= 1280 ? 176 : viewportWidth >= 1024 ? 168 : 152;
  const satelliteCardHeightPx = viewportWidth >= 1280 ? 208 : viewportWidth >= 1024 ? 198 : 184;
  const satelliteRowStepPx = viewportWidth >= 1280 ? 182 : viewportWidth >= 1024 ? 172 : 160;

  // Compute balanced orientation slot sizes for track edge centering & active hover clearance
  const getItemSlotSize = (it: DisplayArtifact) => {
    const masked = Boolean(it.isComingSoon) && !isOwner;
    const dims = masked ? DEFAULT_ARTIFACT_DIMENSIONS : getDimensions(it.graphic);
    return getExhibitionFrameSize(dims, viewportWidth);
  };

  const firstSlotSize = getItemSlotSize(displayItems[0]);
  const lastSlotSize = getItemSlotSize(displayItems[displayItems.length - 1]);

  // If the centered artifact is currently previewing a wider specimen (e.g. horizontal cap on vertical artifact),
  // add its horizontal overhang to neighbor parting distance so satellites never collide with adjacent cards.
  let activeOverhangPx = 0;
  if (activeIdx !== null && displayItems[activeIdx]) {
    const activeItem = displayItems[activeIdx];
    const activeMasked = Boolean(activeItem.isComingSoon) && !isOwner;
    if (!activeMasked) {
      const activeSlot = getItemSlotSize(activeItem);
      const activeSelSpecId = selectedSpecimenMap[activeItem.id];
      const activeSeq = buildSpecimenAngleSequence(activeItem.specimens, activeItem.graphic);
      const activeAuto = activeSeq.length > 0 && !activeSelSpecId;
      const activeAngle = activeAuto ? activeSeq[desktopHoverCycleIndex % activeSeq.length] : null;
      const activeSpec = activeSelSpecId
        ? activeItem.specimens.find((s) => s.id === activeSelSpecId) || null
        : activeAngle
          ? activeItem.specimens.find((s) => s.id === activeAngle.specimenId) || null
          : null;
      const activeImgUrl = activeAngle
        ? activeAngle.image
        : activeSpec?.images?.[0] || activeSpec?.thumbnailImage || activeItem.graphic;
      const activeFrame = getExhibitionFrameSize(getDimensions(activeImgUrl), viewportWidth);
      activeOverhangPx = Math.max(0, (activeFrame.width - activeSlot.width) / 2);
    }
  }
  const activeHasSatellites =
    activeIdx !== null &&
    Boolean(displayItems[activeIdx]) &&
    !(Boolean(displayItems[activeIdx].isComingSoon) && !isOwner) &&
    displayItems[activeIdx].specimens.length > 0;
  const baseNeighborDisplacement = activeHasSatellites
    ? Math.round(satelliteCardWidthPx + overlapPx + activeOverhangPx + 22)
    : Math.round(overlapPx + activeOverhangPx + 42);

  return (
    <div
      ref={sectionRef}
      onMouseLeave={scheduleRevertToDefault}
      className="relative w-full overflow-hidden select-none py-4"
    >
      {/* Desktop Exhibition Controls */}
      <div className="flex items-center justify-between px-6 sm:px-12 mb-2 font-mono text-[9px] font-black uppercase tracking-wider text-brand-text/70">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 bg-brand-accent inline-block" />
          <span>CURATED ARTIFACT EXHIBITION // {displayItems.length} MASTER ARTIFACTS</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden md:inline-flex items-center gap-1.5 text-[8.5px] font-mono font-bold text-brand-text/65 uppercase tracking-widest border border-brand-text/20 bg-brand-surface/80 px-2 py-0.5 shadow-[1px_1px_0px_#050505]">
            <span className="w-1.5 h-1.5 rounded-none bg-brand-accent animate-pulse" />
            <span>HOVER ARTIFACT TO PREVIEW // PAN OR DRAG TO EXPLORE</span>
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
        className={`w-full overflow-x-auto hide-scrollbar pt-20 sm:pt-24 pb-24 px-0 cursor-grab active:cursor-grabbing transition-all ${
          isDragging ? "select-none" : ""
        }`}
      >
        <div
          ref={trackRef}
          className="flex items-center min-w-max w-max"
          style={{
            minHeight: viewportWidth >= 1280 ? "620px" : viewportWidth >= 1024 ? "580px" : "530px",
            paddingLeft: `calc(50vw - ${Math.round(firstSlotSize.width / 2)}px)`,
            paddingRight: `calc(50vw - ${Math.round(lastSlotSize.width / 2)}px)`,
          }}
        >
          {displayItems.map((item, idx) => {
            const isCentered = activeIdx === idx;
            const baseOffset = SPECIMEN_OFFSETS[idx % SPECIMEN_OFFSETS.length];
            const artifactNum = String(idx + 1).padStart(2, "0");
            const isComingSoon = Boolean(item.isComingSoon);
            const isDraft = Boolean(item.isDraft);
            const maskAsComingSoon = isComingSoon && !isOwner;
            const artifactSequenceLabel = formatArtifactSequenceLabel(item.rawEntity, idx);

            const selectedSpecId = maskAsComingSoon ? null : selectedSpecimenMap[item.id];
            const childSpecimens = item.specimens;
            
            // Multi-angle cycling on centered artifact
            const itemAngleSeq = maskAsComingSoon ? [] : buildSpecimenAngleSequence(childSpecimens, item.graphic);
            const isAutoCycling = !maskAsComingSoon && isCentered && itemAngleSeq.length > 0 && !selectedSpecId;
            const currentAngleItem = isAutoCycling
              ? itemAngleSeq[desktopHoverCycleIndex % itemAngleSeq.length]
              : null;

            const activeSpecimen = maskAsComingSoon
              ? null
              : selectedSpecId 
                ? item.specimens.find((s) => s.id === selectedSpecId) || null 
                : currentAngleItem
                  ? item.specimens.find((s) => s.id === currentAngleItem.specimenId) || null
                  : null;

            const currentImg = currentAngleItem
              ? currentAngleItem.image
              : activeSpecimen?.images?.[0] || activeSpecimen?.thumbnailImage || item.graphic;

            // Exact natural-ratio dimensions calibrated to one optimal size per orientation
            const slotSize = getItemSlotSize(item);
            const frameDims = maskAsComingSoon ? DEFAULT_ARTIFACT_DIMENSIONS : getDimensions(currentImg);
            const frameSize = maskAsComingSoon
              ? slotSize
              : getExhibitionFrameSize(frameDims, viewportWidth);

            // Centered artifact is prominently featured; neighboring artifacts part cleanly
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

            const leftColCount = Math.ceil(childSpecimens.length / 2);
            const rightColCount = Math.floor(childSpecimens.length / 2);
            const satelliteOffsetFromCenter = Math.round(frameSize.width / 2) + 14;

            return (
              <motion.div
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                onMouseEnter={() => {
                  cancelHoverLeaveTimer();
                  // If user is actively dragging or scrolling, ignore hover
                  if (isDragging || isScrollingRef.current) {
                    return;
                  }
                  if (activeIdx !== idx) {
                    setActiveIdx(idx);
                    setScatterVisibleIdx(idx);
                    soundManager.playHover(0.02);
                  }
                }}
                onMouseLeave={(e) => {
                  // Do not revert if cursor moved to a descendant (e.g. dossier, satellites)
                  const related = e.relatedTarget as Node | null;
                  if (related && related instanceof Node && e.currentTarget.contains(related)) {
                    return;
                  }
                  // If moving directly into another artifact card or specimen card, let that handle it
                  const relatedEl = e.relatedTarget as HTMLElement | null;
                  if (relatedEl && relatedEl instanceof Element && (relatedEl.closest(".artifact-card") || relatedEl.closest(".specimen-card"))) {
                    return;
                  }
                  // Hold hover state for 0.4s after cursor leaves before reverting layout
                  scheduleRevertToDefault();
                }}
                onClick={() => {
                  if (maskAsComingSoon) {
                    if (!isCentered) shiftToArtifact(idx, true);
                    return;
                  }
                  if (isCentered) {
                    handleDesktopItemClick(item, idx);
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
                {/* PHYSICAL ORIENTATION-MATCHED ARTIFACT FRAME — hugs actual image with zero white banners */}
                <div
                  data-preview-canvas="true"
                  data-specimen-preview="true"
                  data-orientation={frameSize.orientation}
                  onMouseEnter={(e) => {
                    if (maskAsComingSoon || isDragging || isScrollingRef.current) return;
                    updatePointerTooltip(e.clientX, e.clientY, true);
                    setTooltipIdx(idx);
                  }}
                  onMouseMove={(e) => {
                    if (maskAsComingSoon || isDragging) return;
                    updatePointerTooltip(e.clientX, e.clientY, false);
                    if (tooltipIdx !== idx) setTooltipIdx(idx);
                  }}
                  onMouseLeave={() => {
                    setTooltipIdx((prev) => (prev === idx ? null : prev));
                  }}
                  style={{
                    width: `${frameSize.width}px`,
                    height: `${frameSize.height}px`,
                  }}
                  className={`relative shrink-0 overflow-hidden flex items-center justify-center ${
                    maskAsComingSoon ? "bg-white" : "bg-brand-bg"
                  } border-2 border-brand-text rounded-none transition-[width,height,box-shadow] duration-300 ease-out ${
                    isCentered
                      ? "shadow-[10px_10px_0px_#050505,0_0_0_1.5px_#ff4500] opacity-100"
                      : "shadow-[5px_5px_0px_#050505] opacity-100"
                  }`}
                >
                  {maskAsComingSoon ? (
                    /* Coming Soon Cover: White bg, Black "Artifact 00x" small + Orange "COMING SOON!" big stacked, NO watermark */
                    <div data-preview-canvas="true" className="w-full h-full relative flex items-center justify-center bg-white rounded-none overflow-hidden">
                      <ComingSoonArtifactCover
                        artifactCode={artifactSequenceLabel}
                        variant="exhibition"
                      />
                    </div>
                  ) : (
                    /* Central Graphic Canvas */
                    <div data-preview-canvas="true" data-specimen-preview="true" className="w-full h-full relative flex items-center justify-center bg-brand-bg rounded-none overflow-hidden">
                      <motion.img
                        key={currentImg}
                        src={currentImg}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        onLoad={handleImageLoad(currentImg)}
                        initial={{ opacity: 0.88, scale: 1.02 }}
                        animate={{
                          opacity: 1,
                          scale: 1,
                          transition: {
                            type: "spring",
                            stiffness: 650,
                            damping: 28,
                            mass: 0.4,
                          },
                        }}
                        className="w-full h-full object-cover object-center block select-none pointer-events-none"
                        loading="lazy"
                      />

                      {/* Archival Watermark on Central Graphic / Artwork */}
                      {(!activeSpecimen && !currentAngleItem || currentImg === item.graphic) && (
                        <ArtifactWatermark
                          artifactName={item.name}
                          artifactId={item.artifactId}
                          collectionName={item.collectionName}
                          variant="subtle"
                        />
                      )}

                      {/* Top Accession & Collection Badge */}
                      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 font-mono flex-wrap">
                        <span className="text-[8px] font-black uppercase bg-brand-surface text-brand-text px-2 py-0.5 rounded-none border border-brand-text shadow-[1px_1px_0px_#050505]">
                          {item.artifactId}
                        </span>
                        <span className="text-[7.5px] font-black uppercase bg-brand-text text-brand-bg px-2.5 py-0.5 rounded-none">
                          {item.collectionName?.toUpperCase() || "CANONICAL"}
                        </span>
                        {isDraft && (
                          <span className="text-[7.5px] font-mono font-black uppercase bg-amber-100 text-amber-900 px-2 py-0.5 rounded-none border border-amber-500 shadow-[1px_1px_0px_#050505]">
                            DRAFT
                          </span>
                        )}
                        {isComingSoon && (
                          <span className="text-[7.5px] font-mono font-black uppercase bg-[#ff4500] text-white px-2 py-0.5 rounded-none border border-brand-text shadow-[1px_1px_0px_#050505]">
                            COMING SOON
                          </span>
                        )}
                        {activeSpecimen && (
                          <span className="text-[7.5px] font-mono font-black uppercase bg-brand-accent text-white px-2 py-0.5 rounded-none border border-brand-text shadow-[1px_1px_0px_#050505] flex items-center gap-1">
                            {activeSpecimen.medium}
                          </span>
                        )}
                      </div>

                      {/* Top Right Specimen & Angle Tag */}
                      <div className="absolute top-3 right-3 z-20 flex items-center gap-1 font-mono">
                        {currentAngleItem ? (
                          <span className="text-[7.5px] font-mono font-black uppercase bg-brand-surface/95 text-brand-text px-2.5 py-0.5 rounded-none border border-brand-text shadow-[1px_1px_0px_#050505] flex items-center gap-1">
                            <Camera size={9} className="text-brand-accent" />
                            <span>
                              {currentAngleItem.medium} (ANG 0{currentAngleItem.angleIndex + 1}/0{currentAngleItem.totalAnglesForSpecimen})
                            </span>
                          </span>
                        ) : (
                          <span className={`text-[7.5px] font-mono font-black uppercase px-2.5 py-0.5 rounded-none border shadow-[1px_1px_0px_#050505] transition-colors ${
                            activeSpecimen
                              ? "bg-brand-accent text-white border-brand-text"
                              : "bg-brand-surface/95 text-brand-text/80 border-brand-text"
                          }`}>
                            {activeSpecimen ? "SPECIMEN PINNED" : "ARTWORK"}
                          </span>
                        )}
                      </div>

                      {/* Clean segment dots on auto-cycling */}
                      {isAutoCycling && itemAngleSeq.length > 1 && (
                        <div className="absolute bottom-3 inset-x-4 z-20 flex items-center justify-center gap-1">
                          <div className="bg-brand-surface/90 border border-brand-text px-2.5 py-1 rounded-none flex items-center gap-1.5 shadow-[1px_1px_0px_#050505]">
                            {itemAngleSeq.map((it, aIdx) => {
                              const isActive = aIdx === (desktopHoverCycleIndex % itemAngleSeq.length);
                              return (
                                <div 
                                  key={it.id}
                                  className={`h-1.5 rounded-none transition-all duration-200 ${
                                    isActive 
                                      ? "w-3 bg-brand-accent" 
                                      : "w-1.5 bg-brand-text/30"
                                  }`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Arabic Inscription Plaque */}
                      {!isAutoCycling && item.inscription && (
                        <div className="absolute bottom-2.5 left-2.5 z-20">
                          <div className="bg-brand-bg/95 border-2 border-brand-text px-2.5 py-1 shadow-[2px_2px_0px_#050505] flex items-center">
                            <span className="font-serif text-base sm:text-lg font-black text-brand-accent leading-none" dir="rtl">
                              {item.inscription.startsWith("#") ? item.inscription : `# ${item.inscription}`}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Uncentered Bottom Specimen Count */}
                      {!isCentered && (
                        <div className="absolute bottom-2.5 right-2.5 z-20 font-mono text-[8.5px] font-black uppercase bg-brand-surface text-brand-text px-2 py-0.5 border border-brand-text shadow-[1.5px_1.5px_0px_#050505]">
                          {childSpecimens.length} SPECIMENS
                        </div>
                      )}
                    </div>
                  )}

                </div>

                {/* SLIM FLOATING ACTION STRIP OUTSIDE BENEATH CENTERED ARTIFACT (keeps artwork 100% unobstructed) */}
                <AnimatePresence>
                  {isCentered && !maskAsComingSoon && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.14, ease: "easeOut" }}
                      onClick={(e) => e.stopPropagation()}
                      onMouseEnter={() => {
                        cancelHoverLeaveTimer();
                        setTooltipIdx(null);
                      }}
                      style={{
                        top: `calc(50% + ${Math.round(frameSize.height / 2) + 12}px)`,
                      }}
                      className="absolute left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 font-mono whitespace-nowrap transition-[top] duration-300 ease-out"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          soundManager.playClick(0.14);
                          onProductClick(item.rawEntity, selectedSpecId || undefined);
                        }}
                        className="py-1 px-2.5 bg-brand-text hover:bg-brand-bg text-brand-bg hover:text-brand-text text-[8px] font-black uppercase tracking-wider border border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-1"
                      >
                        <span>
                          {activeSpecimen
                            ? `EXPLORE ${activeSpecimen.medium.toUpperCase()}`
                            : "EXPLORE ARTIFACT"}
                        </span>
                        <MoveRight size={10} className="shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          soundManager.playClick(0.14);
                          triggerAcquire(item.rawEntity, selectedSpecId || undefined);
                        }}
                        className="py-1 px-2.5 bg-brand-accent hover:bg-brand-text text-white text-[8px] font-black uppercase tracking-wider border border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-1"
                      >
                        <ShoppingBag size={9.5} className="shrink-0" />
                        <span>ACQUIRE</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ORBITING SPECIMEN SATELLITES AROUND CENTERED ARTIFACT */}
                <AnimatePresence>
                  {isCentered && !maskAsComingSoon && childSpecimens.length > 0 && (
                    <>
                      {/* Architectural Header floating directly above the active image frame */}
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.15 }}
                        style={{
                          top: `calc(50% - ${Math.round(frameSize.height / 2) + 34}px)`,
                          width: `${frameSize.width}px`,
                        }}
                        className="absolute left-1/2 -translate-x-1/2 flex items-center justify-between pointer-events-none z-40 px-1 font-mono transition-[top,width] duration-300 ease-out"
                      >
                        <div className="flex items-center gap-1.5 bg-brand-bg/95 border border-brand-text/50 px-2 py-0.5 shadow-[1.5px_1.5px_0px_#050505]">
                          <span className="w-1.5 h-1.5 bg-brand-accent inline-block animate-pulse" />
                          <span className="text-[8px] font-black uppercase text-brand-text tracking-widest">
                            SPECIMEN SATELLITES ({childSpecimens.length})
                          </span>
                        </div>
                        {selectedSpecId && (
                          <button
                            type="button"
                            onClick={(e) => handleSelectSpecimen(item.id, null, e)}
                            className="pointer-events-auto bg-brand-accent text-white border border-brand-text px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider hover:bg-brand-text transition-colors shadow-[1px_1px_0px_#050505] cursor-pointer"
                          >
                            RESET PIN ✕
                          </button>
                        )}
                      </motion.div>

                      {/* Orbiting Satellite Cards — balanced vertically around card midpoint */}
                      {childSpecimens.map((spec, specIdx) => {
                        const scatter = SPECIMEN_SCATTER_OFFSETS[specIdx % SPECIMEN_SCATTER_OFFSETS.length];
                        const isSelected = selectedSpecId === spec.id;
                        const specImg = spec.images?.[0] || spec.thumbnailImage || item.graphic;
                        const isLeftCol = specIdx % 2 === 0;
                        const rowIdx = Math.floor(specIdx / 2);
                        const colCount = isLeftCol ? leftColCount : rightColCount;
                        const totalColHeight = (colCount - 1) * satelliteRowStepPx + satelliteCardHeightPx;
                        const staggerY = isLeftCol ? -6 : 8;
                        const topOffsetPx = Math.round(
                          -totalColHeight / 2 + rowIdx * satelliteRowStepPx + staggerY
                        );

                        return (
                          <motion.button
                            key={`satellite-${spec.id}`}
                            type="button"
                            initial={{ opacity: 0, scale: 0.8, y: 12, rotate: scatter.rotate - 6 }}
                            animate={{ opacity: 1, scale: 1, y: 0, rotate: scatter.rotate }}
                            exit={{ opacity: 0, scale: 0.8, y: 8, transition: { duration: 0.08, delay: (childSpecimens.length - 1 - specIdx) * 0.015 } }}
                            transition={{
                              type: "spring",
                              stiffness: 450,
                              damping: 24,
                              delay: 0.04 + specIdx * 0.055,
                            }}
                            whileHover={{ scale: 1.04, zIndex: 60, transition: { duration: 0.12 } }}
                            whileTap={{ scale: 0.98 }}
                            onMouseEnter={() => {
                              cancelHoverLeaveTimer();
                              if (isDragging || isScrollingRef.current) {
                                return;
                              }
                              handlePinSpecimen(item.id, spec.id);
                            }}
                            onClick={(e) => {
                              handleSelectSpecimen(item.id, spec.id, e);
                            }}
                            style={{
                              position: "absolute",
                              width: `${satelliteCardWidthPx}px`,
                              height: `${satelliteCardHeightPx}px`,
                              right: isLeftCol ? `calc(50% + ${satelliteOffsetFromCenter}px)` : undefined,
                              left: !isLeftCol ? `calc(50% + ${satelliteOffsetFromCenter}px)` : undefined,
                              top: `calc(50% + ${topOffsetPx}px)`,
                              pointerEvents: "auto",
                            }}
                            data-product-card="true"
                            data-specimen-card="true"
                            data-specimen-preview="true"
                            className={`product-card specimen-card z-40 bg-brand-surface border-2 transition-[left,right,border-color,box-shadow] duration-300 ease-out p-2 flex flex-col justify-between shadow-[4px_4px_0px_#050505] cursor-pointer text-left ${
                              isSelected
                                ? "border-brand-accent ring-2 ring-brand-accent bg-brand-surface shadow-[6px_6px_0px_#ff4500]"
                                : "border-brand-text hover:border-brand-accent hover:shadow-[6px_6px_0px_#050505]"
                            }`}
                            title={`Hover or click to preview ${spec.medium}`}
                          >
                            {/* Product Mockup Image Container */}
                            <div data-preview-canvas="true" data-specimen-preview="true" className="w-full flex-1 min-h-0 bg-brand-bg overflow-hidden flex items-center justify-center border border-brand-text/30 relative">
                              <img
                                src={specImg}
                                alt={spec.medium}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain p-2 select-none"
                              />
                              {isSelected && (
                                <div className="absolute top-1 right-1 px-1.5 py-0.5 bg-brand-accent text-white text-[7.5px] font-mono font-black uppercase tracking-wider">
                                  ACTIVE
                                </div>
                              )}
                            </div>

                            {/* Specimen Metadata Info */}
                            <div className="space-y-0.5 pt-1.5 border-t border-brand-text/15">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight text-brand-text truncate">
                                  {spec.medium}
                                </span>
                                <span className="font-mono text-[8px] font-black text-brand-accent uppercase tracking-wider shrink-0">
                                  PREVIEW →
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-[8px] font-mono text-brand-text/65 uppercase tracking-wide">
                                <span className="truncate">{spec.material || "CANONICAL STRUCTURE"}</span>
                                <span className="font-bold underline text-brand-text hover:text-brand-accent">
                                  SELECT
                                </span>
                              </div>
                            </div>
                          </motion.button>
                        );
                      })}
                    </>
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
              !(Boolean(displayItems[tooltipIdx].isComingSoon) && !isOwner) && (() => {
                const tipItem = displayItems[tooltipIdx];
                const tipSpecs = tipItem.specimens;
                const tipSelectedId = selectedSpecimenMap[tipItem.id];
                const tipAngleSeq = buildSpecimenAngleSequence(tipSpecs, tipItem.graphic);
                const tipAuto = tipAngleSeq.length > 0 && !tipSelectedId;
                const tipAngle = tipAuto ? tipAngleSeq[desktopHoverCycleIndex % tipAngleSeq.length] : null;
                const tipSpec = tipSelectedId
                  ? tipSpecs.find((s) => s.id === tipSelectedId) || null
                  : tipAngle
                    ? tipSpecs.find((s) => s.id === tipAngle.specimenId) || null
                    : null;
                const tipSetCalc = calculateArtifactSetPrice(tipItem.rawEntity as any, tipSpecs);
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
                    {/* Tiny corner pointer pip oriented toward cursor */}
                    <span
                      aria-hidden="true"
                      className={`absolute w-2 h-2 bg-brand-accent border border-brand-text rotate-45 ${
                        tooltipFlip.flipX ? "-right-1" : "-left-1"
                      } ${tooltipFlip.flipY ? "-bottom-1" : "-top-1"}`}
                    />

                    {/* Row 1: Micro accession & status */}
                    <div className="flex items-center justify-between gap-2 text-[6.5px] font-black uppercase tracking-widest border-b border-brand-text/15 pb-0.5">
                      <span className="text-brand-accent truncate">
                        {tipItem.isDraft
                          ? `DRAFT // ART ${tipArtifactNum}`
                          : tipItem.isComingSoon
                            ? `COMING SOON // ${tipSeqLabel.toUpperCase()}`
                            : `ARTIFACT // ${tipArtifactNum}`}
                      </span>
                      <span className="text-brand-text/60 font-bold shrink-0">
                        {tipItem.artifactId}
                      </span>
                    </div>

                    {/* Row 2: Title & active specimen */}
                    <div className="flex items-baseline justify-between gap-1.5 pt-1">
                      <span className="text-[10.5px] font-black uppercase tracking-tight text-brand-text truncate leading-none">
                        # {tipItem.name}
                      </span>
                      <span className="text-[7px] font-black text-brand-accent uppercase tracking-wider shrink-0 leading-none">
                        {tipSpec ? tipSpec.medium : `${tipSpecs.length} SPEC`}
                      </span>
                    </div>

                    {/* Row 3: Authored concept only (never generic placeholder) */}
                    {tipConcept && (
                      <p className="mt-1 text-[7px] font-bold text-brand-text/75 uppercase tracking-wide line-clamp-1 leading-tight border-l-[1.5px] border-brand-accent pl-1.5">
                        {tipConcept}
                      </p>
                    )}

                    {/* Row 4: Micro action hint & bundle indicator */}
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
