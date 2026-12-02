import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { ChevronLeft, ChevronRight, MoveRight, Layers, Box, Check, Sparkles, Camera, Eye, ShoppingBag, Clock } from "lucide-react";
import { Artifact, Specimen, Product, Category } from "../types";
import { resolveProductImages, normalizeProductCategory, STUDIO_FALLBACK_IMAGE } from "../lib/productService";
import { calculateArtifactSetPrice, isStorefrontArtifactComingSoon, formatArtifactSequenceLabel, getArtifactVisibilityTag } from "../lib/artifactService";
import { buildSpecimenAngleSequence, SpecimenAngleSequenceItem } from "../lib/specimenAngles";
import { soundManager } from "../lib/soundEffects";
import { useAuth } from "../lib/AuthContext";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import { useComingSoonCampaignState } from "./ComingSoonRibbon";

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
  launchDate?: string;
  launchAnnouncement?: string;
}

// Curated architectural vertical & angular offsets to simulate physical exhibition
const SPECIMEN_OFFSETS = [
  { y: -14, rotate: -1.6 },
  { y: 18, rotate: 1.8 },
  { y: -10, rotate: -1.2 },
  { y: 16, rotate: 1.5 },
  { y: -18, rotate: -1.9 },
  { y: 12, rotate: 1.4 },
  { y: -8, rotate: -1.3 },
  { y: 20, rotate: 1.7 },
  { y: -12, rotate: -1.5 },
  { y: 14, rotate: 1.8 },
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

export default function ArtifactOverlappingCollection({
  artifacts,
  specimens = [],
  products,
  categories = [],
  onProductClick,
  onAcquireClick,
}: ArtifactOverlappingCollectionProps) {
  const { isOwner } = useAuth();
  const { enabled: comingSoonCampaignEnabled } = useComingSoonCampaignState();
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
  // Viewport detection
  const [viewportWidth, setViewportWidth] = useState<number>(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth;
    }
    return 1280;
  });
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      setViewportWidth(window.innerWidth);
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Measure natural aspect ratios of central graphics so landscape & portrait artifacts have relatable visual scale/area
  const [imageAspectMap, setImageAspectMap] = useState<Record<string, number>>({});

  const recordImageAspect = useCallback((url: string | undefined, imgEl: HTMLImageElement) => {
    if (!url || !imgEl.naturalWidth || !imgEl.naturalHeight) return;
    const ratio = imgEl.naturalWidth / imgEl.naturalHeight;
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    setImageAspectMap((prev) => {
      const existing = prev[url];
      if (existing && Math.abs(existing - ratio) < 0.01) return prev;
      return { ...prev, [url]: ratio };
    });
  }, []);

  // Transform input into DisplayArtifact items
  const displayItems = useMemo<DisplayArtifact[]>(() => {
    if (artifacts && artifacts.length > 0) {
      return artifacts.map((art) => {
        const childSpecs = specimens.filter(
          (s) => s.parentArtifactId === art.id || art.specimenIds?.includes(s.id)
        );
        return {
          id: art.id,
          artifactId: art.artifactId || `ART-${art.id.slice(0, 4).toUpperCase()}`,
          name: art.name,
          inscription: art.inscription,
          concept: art.concept || art.shortDescription,
          symbolicTagline: art.symbolicTagline || art.concept,
          wearingCommunicates: (art as any).wearingCommunicates || art.pillar3Communicates,
          collectionName: art.collectionName || "CANONICAL",
          graphic: art.graphic || art.images?.[0] || STUDIO_FALLBACK_IMAGE,
          specimens: childSpecs,
          rawEntity: art,
          isComingSoon: isStorefrontArtifactComingSoon(art),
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
          isComingSoon: isStorefrontArtifactComingSoon(first),
        };
      });
    }

    return [];
  }, [artifacts, specimens, products, categories, comingSoonCampaignEnabled]);

  // Pre-measure natural aspect ratios of central graphics across all exhibition cards
  useEffect(() => {
    let active = true;
    displayItems.forEach((item) => {
      if (!item.graphic || imageAspectMap[item.graphic]) return;
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.onload = () => {
        if (!active || !img.naturalWidth || !img.naturalHeight) return;
        const ratio = img.naturalWidth / img.naturalHeight;
        if (!Number.isFinite(ratio) || ratio <= 0) return;
        setImageAspectMap((prev) =>
          prev[item.graphic] ? prev : { ...prev, [item.graphic]: ratio }
        );
      };
      img.src = item.graphic;
    });
    return () => {
      active = false;
    };
  }, [displayItems]);

  const baseDesktopWidth = useMemo(() => {
    if (viewportWidth >= 1024) return 405;
    if (viewportWidth >= 768) return 355;
    if (viewportWidth >= 640) return 315;
    return 280;
  }, [viewportWidth]);

  const getProportionalCardWidth = useCallback(
    (graphicUrl: string | undefined, isComingSoonCard: boolean, mobileMode: boolean) => {
      const ratio = graphicUrl && imageAspectMap[graphicUrl] ? imageAspectMap[graphicUrl] : 0.78;
      // Tempered proportional scaling relative to ~3:4 portrait (0.78 ratio)
      const aspectFactor = isComingSoonCard
        ? 1
        : Math.min(1.26, Math.max(0.94, Math.pow(ratio / 0.78, 0.33)));

      if (mobileMode) {
        const mobileBase = Math.min(285, Math.round(viewportWidth * 0.72));
        return Math.min(Math.round(viewportWidth * 0.84), Math.round(mobileBase * aspectFactor));
      }

      return Math.min(Math.round(viewportWidth * 0.58), Math.round(baseDesktopWidth * aspectFactor));
    },
    [imageAspectMap, viewportWidth, baseDesktopWidth]
  );

  // Track active specimen preview & pinned specimen per artifact card
  const [selectedSpecimenMap, setSelectedSpecimenMap] = useState<Record<string, string | null>>({});
  const [pinnedSpecimenMap, setPinnedSpecimenMap] = useState<Record<string, string | null>>({});
  const pinnedSpecimenMapRef = useRef<Record<string, string | null>>({});
  const [lockedCanvasHeights, setLockedCanvasHeights] = useState<Record<string, number>>({});
  const [desktopHoverCycleIndex, setDesktopHoverCycleIndex] = useState(0);

  // Desktop state
  const sectionRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [scatterVisibleIdx, setScatterVisibleIdx] = useState<number | null>(null);
  const isInteractingWithSatellitesRef = useRef(false);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Interval-driven clean cycling through specimen angles for the centered active artifact (desktop only)
  useEffect(() => {
    if (activeIdx === null || isMobile) {
      setDesktopHoverCycleIndex(0);
      return;
    }

    const currentItem = displayItems[activeIdx];
    const currentItemHiddenComingSoon = Boolean(currentItem?.isComingSoon);
    if (!currentItem || currentItemHiddenComingSoon || currentItem.specimens.length === 0) {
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
  }, [activeIdx, displayItems, isMobile, isOwner]);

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
  const revertTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const satelliteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelRevertTimer = useCallback(() => {
    if (revertTimeoutRef.current) {
      clearTimeout(revertTimeoutRef.current);
      revertTimeoutRef.current = null;
    }
  }, []);

  const cancelSatelliteTimer = useCallback(() => {
    if (satelliteTimeoutRef.current) {
      clearTimeout(satelliteTimeoutRef.current);
      satelliteTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      cancelRevertTimer();
      cancelSatelliteTimer();
      cancelWheelAnimation();
    };
  }, [cancelWheelAnimation, cancelRevertTimer, cancelSatelliteTimer]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateScrollBounds, { passive: true });
    updateScrollBounds();
    return () => el.removeEventListener("scroll", updateScrollBounds);
  }, [displayItems, updateScrollBounds]);

  const lockArtifactPreviewHeight = useCallback(
    (itemId: string, graphicUrl: string | undefined, widthPx: number, cardEl?: HTMLElement | null) => {
      const ratio = graphicUrl ? imageAspectMap[graphicUrl] : undefined;
      let targetHeight = ratio ? Math.round(widthPx / ratio) : 0;
      if (!targetHeight && cardEl) {
        const stageEl = cardEl.querySelector('[data-graphic-stage="true"]') as HTMLElement | null;
        if (stageEl && stageEl.offsetHeight > 80) {
          targetHeight = Math.round(stageEl.offsetHeight);
        }
      }
      if (!targetHeight) {
        targetHeight = Math.round(widthPx / 0.78);
      }
      setLockedCanvasHeights((prev) =>
        prev[itemId] === targetHeight ? prev : { ...prev, [itemId]: targetHeight }
      );
    },
    [imageAspectMap]
  );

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
          cancelRevertTimer();
          const targetItem = displayItems[targetIdx];
          if (targetItem && !targetItem.isComingSoon) {
            const targetWidth = getProportionalCardWidth(targetItem.graphic, false, false);
            lockArtifactPreviewHeight(targetItem.id, targetItem.graphic, targetWidth, targetEl);
          }
          setActiveIdx(targetIdx);
          setScatterVisibleIdx(targetIdx);
        }

        lerpScrollTo(targetScroll);
      }
    }
  }, [displayItems, getProportionalCardWidth, lockArtifactPreviewHeight, lerpScrollTo, markScrollActive, cancelRevertTimer]);

  // Revert back to default layout (no forced container re-centering)
  const revertToDefault = useCallback(() => {
    cancelRevertTimer();
    cancelSatelliteTimer();
    pinnedSpecimenMapRef.current = {};
    setActiveIdx(null);
    setScatterVisibleIdx(null);
    setSelectedSpecimenMap({});
    setPinnedSpecimenMap({});
    setLockedCanvasHeights({});
  }, [cancelRevertTimer, cancelSatelliteTimer]);

  // Delay 0.5s after cursor leaves artifact preview before collapsing back to default layout
  const scheduleRevert = useCallback(() => {
    cancelRevertTimer();
    revertTimeoutRef.current = setTimeout(() => {
      revertTimeoutRef.current = null;
      cancelSatelliteTimer();
      pinnedSpecimenMapRef.current = {};
      setActiveIdx(null);
      setScatterVisibleIdx(null);
      setSelectedSpecimenMap({});
      setPinnedSpecimenMap({});
      setLockedCanvasHeights({});
    }, 500);
  }, [cancelRevertTimer, cancelSatelliteTimer]);

  // Delay 0.5s after cursor leaves an orbiting specimen satellite before reverting to default (or pinned specimen)
  const scheduleSatelliteDefault = useCallback((artifactId: string) => {
    cancelSatelliteTimer();
    satelliteTimeoutRef.current = setTimeout(() => {
      satelliteTimeoutRef.current = null;
      const fallbackPinned = pinnedSpecimenMapRef.current[artifactId] || null;
      setSelectedSpecimenMap((prev) => ({
        ...prev,
        [artifactId]: fallbackPinned,
      }));
    }, 500);
  }, [cancelSatelliteTimer]);

  // Initial mount & resize centering for default state (centers entire cluster in middle of screen)
  useEffect(() => {
    if (displayItems.length > 0 && containerRef.current) {
      const centerDefaultState = () => {
        const desktopContainer = containerRef.current;
        if (!desktopContainer) return;
        const maxScroll = Math.max(0, desktopContainer.scrollWidth - desktopContainer.clientWidth);
        desktopContainer.scrollLeft = maxScroll / 2;
        updateScrollBounds();
      };
      centerDefaultState();
      const timer = setTimeout(centerDefaultState, 100);
      window.addEventListener("resize", centerDefaultState);
      return () => {
        clearTimeout(timer);
        window.removeEventListener("resize", centerDefaultState);
      };
    }
  }, [displayItems.length, updateScrollBounds]);

  // Keep a reference to current activeIdx
  const activeIdxRef = useRef<number | null>(activeIdx);

  useEffect(() => {
    activeIdxRef.current = activeIdx;
  }, [activeIdx]);

  // Wheel scroll listener: strictly ignores cursor on sides/whitespace so standard page scroll remains intact
  // and preview is NEVER activated by scrolling (strictly hover sensitive)
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      const sectionEl = sectionRef.current;
      const desktopContainer = containerRef.current;
      const mobileContainer = mobileContainerRef.current;

      const targetEl = e.target as HTMLElement | null;
      if (!targetEl) return;

      // When the cursor is on the sides, margins, headers, or empty whitespace (not directly over an artifact card),
      // allow native vertical page scroll and NEVER trigger any carousel movement or preview activation.
      const isInsideCard = Boolean(targetEl.closest(".artifact-card, .specimen-card, .mobile-artifact-card"));
      if (!isInsideCard) {
        return;
      }

      const isInsideDesktop = sectionEl && sectionEl.contains(targetEl);
      const isInsideMobile = mobileContainer && mobileContainer.contains(targetEl);

      if (!isInsideDesktop && !isInsideMobile) {
        return;
      }

      const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(rawDelta) < 6) return;

      if (isInsideDesktop && desktopContainer) {
        // Find closest artifact index from current scroll position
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

        const direction = rawDelta > 0 ? 1 : -1;
        const nextIdx = closestIdx + direction;

        // Boundary check: If user reached edge in the direction of scroll, allow native page scroll
        if (nextIdx < 0 || nextIdx >= displayItems.length) {
          return;
        }

        e.preventDefault();

        const now = Date.now();
        if (now - lastWheelTimeRef.current < 250) {
          return;
        }
        lastWheelTimeRef.current = now;
        markScrollActive();

        soundManager.playToggle(0.04);
        // Scroll without activating preview (preview is ONLY hover sensitive)
        shiftToArtifact(nextIdx, false);
      } else if (isInsideMobile && mobileContainer) {
        const currentMobileIdx = activeMobileIdx;
        const direction = rawDelta > 0 ? 1 : -1;
        const nextIdx = currentMobileIdx + direction;
        if (nextIdx < 0 || nextIdx >= displayItems.length) {
          return;
        }
        e.preventDefault();
        const targetCard = mobileCardRefs.current[nextIdx];
        if (targetCard) {
          targetCard.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
          setActiveMobileIdx(nextIdx);
        }
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      window.removeEventListener("wheel", handleWheel);
    };
  }, [displayItems.length, shiftToArtifact, activeMobileIdx, markScrollActive]);

  // Smooth desktop manual pan without activating preview
  const handlePan = (direction: "left" | "right") => {
    if (!containerRef.current) return;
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

  // Specimen hover preview & click-pin handlers on the centered artifact
  const handleHoverSpecimen = useCallback((artifactId: string, specimenId: string) => {
    cancelRevertTimer();
    cancelSatelliteTimer();
    setSelectedSpecimenMap((prev) => {
      if (prev[artifactId] === specimenId) return prev;
      soundManager.playToggle(0.06);
      return {
        ...prev,
        [artifactId]: specimenId,
      };
    });
  }, [cancelRevertTimer, cancelSatelliteTimer]);

  const handleSelectSpecimen = (artifactId: string, specimenId: string | null, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    cancelSatelliteTimer();
    soundManager.playToggle(0.08);
    const currentPinned = pinnedSpecimenMapRef.current[artifactId] || null;
    const nextSpecId = specimenId === null ? null : (currentPinned === specimenId ? null : specimenId);
    pinnedSpecimenMapRef.current = {
      ...pinnedSpecimenMapRef.current,
      [artifactId]: nextSpecId,
    };
    setPinnedSpecimenMap(pinnedSpecimenMapRef.current);
    setSelectedSpecimenMap((prev) => ({
      ...prev,
      [artifactId]: nextSpecId,
    }));
  };

  const handleDesktopItemClick = (item: DisplayArtifact, index: number) => {
    if (hasMovedDuringDrag) return;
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

  const realArtifactItems = useMemo(
    () => displayItems.filter((it) => !it.isComingSoon),
    [displayItems]
  );

  if (displayItems.length === 0) {
    return null;
  }

  // =========================================================================
  // MOBILE EXHIBITION LAYOUT (< 768px)
  // =========================================================================
  if (isMobile) {
    const activeMobileItem = displayItems[activeMobileIdx] || displayItems[0];
    const activeMobileIsComingSoon = Boolean(activeMobileItem?.isComingSoon);
    const activeMobileRealIdx = activeMobileIsComingSoon
      ? -1
      : realArtifactItems.findIndex((it) => it.id === activeMobileItem.id);
    const mobileChildSpecs = activeMobileIsComingSoon ? [] : (activeMobileItem?.specimens || []);
    const mobileSelectedSpecId = activeMobileIsComingSoon ? null : selectedSpecimenMap[activeMobileItem.id];
    const activeMobileSpecimen = mobileChildSpecs.find((s) => s.id === mobileSelectedSpecId) || null;
    const mobileDisplayImg = activeMobileSpecimen?.images?.[0] || activeMobileItem.graphic;
    const minMobilePrice = mobileChildSpecs.length > 0 ? Math.min(...mobileChildSpecs.map((s) => s.price)) : 0;

    return (
      <div className="w-full select-none py-2 space-y-4">
        {/* Mobile Header Bar */}
        <div className="px-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-brand-accent inline-block" />
            <span className="font-mono text-[9px] font-black uppercase tracking-wider text-brand-text">
              {activeMobileIsComingSoon
                ? "UPCOMING CARD // COMING SOON!"
                : `ARTIFACT ${String((activeMobileRealIdx >= 0 ? activeMobileRealIdx : 0) + 1).padStart(2, "0")} / ${String(realArtifactItems.length).padStart(2, "0")}`}
            </span>
          </div>
          {activeMobileIsComingSoon ? (
            <span className="font-mono text-[8.5px] font-black uppercase bg-[#ff4500] text-white px-2 py-0.5">
              COMING SOON!
            </span>
          ) : (
            <div className="flex items-center gap-1.5">
              {isOwner && (() => {
                const activeTag = getArtifactVisibilityTag(activeMobileItem.rawEntity as Artifact);
                return activeTag ? (
                  <span className={`font-mono text-[8.5px] font-black uppercase px-2 py-0.5 border ${activeTag.badgeClass}`}>
                    {activeTag.label}
                  </span>
                ) : null;
              })()}
              <span className="font-mono text-[8.5px] font-black uppercase bg-brand-text text-brand-bg px-2 py-0.5">
                {activeMobileItem.collectionName?.toUpperCase() || "CANONICAL"}
              </span>
            </div>
          )}
        </div>

        {/* Mobile Horizontal Carousel */}
        <div
          ref={mobileContainerRef}
          onScroll={handleMobileScroll}
          className="w-full flex items-center gap-4 overflow-x-auto snap-x snap-mandatory hide-scrollbar py-5"
          style={{
            paddingLeft: "max(1.5rem, calc(50% - 160px))",
            paddingRight: "max(1.5rem, calc(50% - 160px))",
          }}
        >
        {displayItems.map((item, idx) => {
            const isCurrent = activeMobileIdx === idx;
            const itemSelectedSpecId = selectedSpecimenMap[item.id];
            const itemShowComingSoon = Boolean(item.isComingSoon);
            const itemStatusTag = getArtifactVisibilityTag(item.rawEntity as Artifact);
            const itemActiveSpec = itemShowComingSoon
              ? null
              : item.specimens.find((s) => s.id === itemSelectedSpecId);
            const cardImg = itemActiveSpec?.images?.[0] || item.graphic;
            const artifactSequenceLabel = formatArtifactSequenceLabel(item.rawEntity, idx);
            const mobileRoughRot = isCurrent ? 0 : idx % 2 === 0 ? -1.8 : 1.7;
            const mobileCardWidth = getProportionalCardWidth(item.graphic, itemShowComingSoon, true);
            const isShowingCentralGraphic = !itemActiveSpec || cardImg === item.graphic;

            return (
              <div
                key={item.id}
                ref={(el) => {
                  mobileCardRefs.current[idx] = el;
                }}
                onClick={() => handleMobileSelectIdx(idx)}
                style={{ width: `${mobileCardWidth}px`, transform: `rotate(${mobileRoughRot}deg)` }}
                data-artifact-card={itemShowComingSoon ? undefined : "true"}
                data-coming-soon-card={itemShowComingSoon ? "true" : undefined}
                data-product-card={itemShowComingSoon ? undefined : "true"}
                data-preview-element="true"
                data-artifact-index={idx}
                className={`${itemShowComingSoon ? "coming-soon-card" : "product-card artifact-card"} shrink-0 snap-center ${
                  itemShowComingSoon ? "aspect-[4/5] bg-white" : "h-auto bg-brand-bg"
                } border-3 border-brand-text transition-all duration-300 relative cursor-pointer ${
                  isCurrent
                    ? "shadow-[8px_8px_0px_#050505] scale-100 ring-2 ring-brand-accent"
                    : "shadow-[3px_3px_0px_#050505] opacity-85 scale-95"
                }`}
              >
                {itemShowComingSoon ? (
                  /* Coming Soon Cover Card: White bg, "UPCOMING RELEASE" + Orange "COMING SOON!", NO artifact number or watermark */
                  <ComingSoonArtifactCover
                    label={item.launchAnnouncement || item.launchDate || "UPCOMING RELEASE"}
                    variant="exhibition"
                  />
                ) : (
                  /* Central Artwork Graphic */
                  <div className="w-full relative overflow-hidden bg-brand-bg">
                    <img
                      src={cardImg}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      onLoad={(e) => {
                        if (isShowingCentralGraphic) {
                          recordImageAspect(item.graphic, e.currentTarget);
                        }
                      }}
                      className={
                        isShowingCentralGraphic
                          ? "w-full h-auto block select-none"
                          : "w-full h-auto max-h-[380px] object-contain mx-auto block select-none"
                      }
                      loading="eager"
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
                    <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1">
                      <span className="font-mono text-[8px] font-black bg-brand-surface text-brand-text px-1.5 py-0.5 border border-brand-text">
                        {item.artifactId}
                      </span>
                      {itemActiveSpec && (
                        <span className="font-mono text-[7.5px] font-black uppercase bg-brand-accent text-white px-1.5 py-0.5 border border-brand-text">
                          {itemActiveSpec.medium}
                        </span>
                      )}
                    </div>

                    {/* Top Mode & Owner Status Tag */}
                    <div className="absolute top-2.5 right-2.5 z-20 flex flex-col items-end gap-1">
                      {isOwner && itemStatusTag && (
                        <span className={`font-mono text-[8px] font-black uppercase px-2 py-0.5 border-2 shadow-[2px_2px_0px_#050505] ${itemStatusTag.badgeClass}`}>
                          {itemStatusTag.label}
                        </span>
                      )}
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

        {/* Mobile Curatorial Dossier & Specimen Selector */}
        {activeMobileItem && (
          <div className="mx-4 p-4 bg-brand-surface/90 backdrop-blur-md border-2 border-brand-text shadow-[6px_6px_0px_#050505] space-y-3 font-mono">
            {activeMobileIsComingSoon ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-[8.5px] text-[#ff4500] font-black uppercase tracking-widest border-b-2 border-brand-text pb-1.5">
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 bg-[#ff4500] inline-block" />
                    <span>UPCOMING RELEASE</span>
                  </span>
                  <span className="px-2 py-0.5 bg-[#ff4500] text-white font-black">
                    COMING SOON!
                  </span>
                </div>

                <div className="w-full py-2.5 px-3 bg-white text-black text-[10.5px] sm:text-xs font-black uppercase tracking-wider border-2 border-brand-text flex items-center justify-between gap-2">
                  <span className="truncate">{activeMobileItem.launchDate || "NEW DROP SCHEDULED"}</span>
                  <span className="text-[#ff4500] shrink-0">SOON!</span>
                </div>
              </div>
            ) : (
              <>
                {/* Header: Accession & Identity */}
                <div className="flex items-center justify-between text-[8.5px] text-brand-accent font-black uppercase tracking-widest border-b-2 border-brand-text pb-1.5">
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 bg-brand-accent inline-block" />
                    ARTIFACT // {String(activeMobileIdx + 1).padStart(2, "0")}
                  </span>
                  <span className="text-brand-text/70">
                    {activeMobileItem.artifactId}
                  </span>
                </div>

                {/* Name & Inscription */}
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-base font-black uppercase tracking-tight text-brand-text">
                    # {activeMobileItem.name || formatArtifactSequenceLabel(activeMobileItem.rawEntity, activeMobileIdx)}
                  </h3>
                  <span className="text-[9px] font-black text-brand-accent uppercase tracking-wider">
                    {activeMobileSpecimen ? activeMobileSpecimen.medium : `${mobileChildSpecs.length} SPECIMENS`}
                  </span>
                </div>

                <p className="text-[10px] font-bold text-brand-text/80 uppercase tracking-wide border-l-2 border-brand-accent pl-2">
                  {activeMobileItem.concept || activeMobileItem.symbolicTagline || "Steadfast conviction materialized across multiple physical media."}
                </p>
                <div className="border-t border-brand-text/20 pt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[8px] font-black uppercase text-brand-text/80">
                    <span className="flex items-center gap-1">
                      <Layers size={10} className="text-brand-accent" />
                      <span>SEPARATE SPECIMENS ({mobileChildSpecs.length}):</span>
                    </span>
                    <span className="text-brand-accent">TAP TO PREVIEW</span>
                  </div>

                  {/* Scattered Brutalist Specimen Preview Plates */}
                  <div className={`grid gap-3 sm:gap-3.5 py-3 px-2 ${
                    mobileChildSpecs.length === 1
                      ? "grid-cols-1 max-w-[180px] mx-auto"
                      : mobileChildSpecs.length === 2
                        ? "grid-cols-2"
                        : "grid-cols-2 sm:grid-cols-3"
                  }`}>
                    {mobileChildSpecs.map((spec, specIdx) => {
                      const isSelected = mobileSelectedSpecId === spec.id;
                      const specImg = spec.images?.[0] || activeMobileItem.graphic;
                      const mobileSpecRough = isSelected
                        ? 0
                        : [-2.4, 2.1, -1.8, 2.5, -2.1, 1.9][specIdx % 6];

                      return (
                        <button
                          key={spec.id}
                          type="button"
                          onClick={(e) => handleSelectSpecimen(activeMobileItem.id, spec.id, e)}
                          onMouseEnter={() => soundManager.playHover(0.02)}
                          style={{ transform: `rotate(${mobileSpecRough}deg)` }}
                          className={`relative p-1.5 text-left border-2 font-mono transition-all cursor-pointer flex flex-col justify-between ${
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
  return (
    <div
      ref={sectionRef}
      onMouseLeave={scheduleRevert}
      className="relative w-full overflow-hidden select-none py-4"
    >
      {/* Desktop Exhibition Controls */}
      <div className="flex items-center justify-between px-6 sm:px-12 mb-2 font-mono text-[9px] font-black uppercase tracking-wider text-brand-text/70">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 bg-brand-accent inline-block" />
          <span>
            CURATED ARTIFACT EXHIBITION // {realArtifactItems.length} MASTER{" "}
            {realArtifactItems.length === 1 ? "ARTIFACT" : "ARTIFACTS"}
          </span>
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
        className={`w-full overflow-x-auto hide-scrollbar pt-20 sm:pt-24 pb-56 px-0 cursor-grab active:cursor-grabbing transition-all ${
          isDragging ? "select-none" : ""
        }`}
      >
        <div
          ref={trackRef}
          className="flex items-center justify-center min-w-full w-max"
          style={{
            minHeight: "620px",
            paddingLeft: "220px",
            paddingRight: "220px",
          }}
        >
          {(() => {
            const desktopWidths = displayItems.map((it) =>
              getProportionalCardWidth(it.graphic, Boolean(it.isComingSoon), false)
            );
            const activeCardExtra =
              activeIdx !== null && desktopWidths[activeIdx]
                ? Math.max(0, Math.round((desktopWidths[activeIdx] - baseDesktopWidth) * 0.38))
                : 0;

            return displayItems.map((item, idx) => {
            const isCentered = activeIdx === idx;
            const baseOffset = SPECIMEN_OFFSETS[idx % SPECIMEN_OFFSETS.length];
            const artifactNum = String(idx + 1).padStart(2, "0");
            const isComingSoon = Boolean(item.isComingSoon);
            const statusTag = getArtifactVisibilityTag(item.rawEntity as Artifact);
            const artifactSequenceLabel = formatArtifactSequenceLabel(item.rawEntity, idx);
            const cardWidth = desktopWidths[idx] || baseDesktopWidth;
            const prevCardWidth = idx > 0 ? desktopWidths[idx - 1] || baseDesktopWidth : cardWidth;
            const overlapPx = idx === 0 ? 0 : Math.round(Math.min(cardWidth, prevCardWidth) * 0.43);

            const selectedSpecId = isComingSoon ? null : selectedSpecimenMap[item.id];
            const childSpecimens = item.specimens;
            
            // Multi-angle cycling on centered artifact
            const itemAngleSeq = isComingSoon ? [] : buildSpecimenAngleSequence(childSpecimens, item.graphic);
            const isAutoCycling = !isComingSoon && isCentered && itemAngleSeq.length > 0 && !selectedSpecId;
            const currentAngleItem = isAutoCycling
              ? itemAngleSeq[desktopHoverCycleIndex % itemAngleSeq.length]
              : null;

            const activeSpecimen = isComingSoon
              ? null
              : selectedSpecId 
                ? item.specimens.find((s) => s.id === selectedSpecId) || null 
                : currentAngleItem
                  ? item.specimens.find((s) => s.id === currentAngleItem.specimenId) || null
                  : null;

            const currentImg = currentAngleItem
              ? currentAngleItem.image
              : activeSpecimen?.images?.[0] || item.graphic;
            const isShowingCentralGraphic = (!activeSpecimen && !currentAngleItem) || currentImg === item.graphic;

            const setCalculation = calculateArtifactSetPrice(item.rawEntity as any, childSpecimens);

            // Centered artifact is prominently featured; neighboring artifacts part cleanly
            let displacementX = 0;
            let targetScale = activeIdx === null ? 1 : 0.96;
            let targetZ = 10 + idx;
            let targetY = baseOffset.y;
            let targetRotate = baseOffset.rotate;

            if (isCentered) {
              displacementX = 0;
              targetScale = 1.05;
              targetZ = 50;
              targetY = -18;
              targetRotate = 0;
            } else if (activeIdx !== null && idx < activeIdx) {
              const distanceFactor = Math.max(0, activeIdx - idx - 1);
              displacementX = -(260 + activeCardExtra + distanceFactor * 35);
              targetScale = 0.96;
              targetZ = 10 + idx;
              targetY = baseOffset.y + 4;
            } else if (activeIdx !== null && idx > activeIdx) {
              const distanceFactor = Math.max(0, idx - activeIdx - 1);
              displacementX = +(260 + activeCardExtra + distanceFactor * 35);
              targetScale = 0.96;
              targetZ = 10 + idx;
              targetY = baseOffset.y + 4;
            }

            return (
              <motion.div
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                onMouseEnter={(e) => {
                  cancelRevertTimer();
                  // If user is actively dragging or scrolling, ignore hover
                  if (isDragging || isScrollingRef.current) {
                    return;
                  }
                  if (activeIdx !== idx) {
                    if (!isComingSoon) {
                      lockArtifactPreviewHeight(item.id, item.graphic, cardWidth, e.currentTarget);
                    }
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
                  // Wait 0.7s after cursor moves away before reverting preview
                  scheduleRevert();
                }}
                onClick={() => {
                  if (!isCentered) {
                    shiftToArtifact(idx, true);
                  } else if (!isComingSoon) {
                    handleDesktopItemClick(item, idx);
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
                  width: `${cardWidth}px`,
                  marginLeft: idx === 0 ? "0px" : `-${overlapPx}px`,
                  zIndex: targetZ,
                }}
                data-artifact-card={isCentered && !isComingSoon ? "true" : undefined}
                data-coming-soon-card={isComingSoon ? "true" : undefined}
                data-active-artifact={isCentered ? "true" : undefined}
                data-artifact-index={idx}
                data-specimen-card={isComingSoon ? undefined : "true"}
                data-specimen-preview={isComingSoon ? undefined : "true"}
                className={`product-card artifact-card relative shrink-0 ${
                  isComingSoon ? "aspect-[3/4]" : "h-auto"
                } ${isCentered && isComingSoon ? "cursor-default" : "cursor-pointer"}`}
              >
                {/* PHYSICAL ARTIFACT FRAME */}
                <div
                  data-preview-canvas="true"
                  data-specimen-preview="true"
                  className={`w-full ${
                    isComingSoon ? "h-full bg-white" : "h-auto bg-brand-bg"
                  } relative overflow-visible border-2 border-brand-text rounded-none transition-all duration-300 ${
                    isCentered
                      ? "shadow-[10px_10px_0px_#050505,0_0_0_1.5px_#ff4500] opacity-100"
                      : "shadow-[5px_5px_0px_#050505] opacity-100"
                  }`}
                >
                  {isComingSoon ? (
                    /* Coming Soon Cover Card: White bg, "UPCOMING RELEASE" + Orange "COMING SOON!", NO artifact number or watermark */
                    <div data-preview-canvas="true" className="w-full h-full relative flex items-center justify-center bg-white rounded-none overflow-hidden">
                      <ComingSoonArtifactCover
                        label={item.launchAnnouncement || item.launchDate || "UPCOMING RELEASE"}
                        variant="exhibition"
                      />
                    </div>
                  ) : (() => {
                    const lockedStageHeight =
                      lockedCanvasHeights[item.id] ??
                      (imageAspectMap[item.graphic] ? Math.round(cardWidth / imageAspectMap[item.graphic]) : undefined);
                    const useLockedStage = Boolean(isCentered && lockedStageHeight);

                    return (
                    /* Central Graphic Canvas (locked height while centered so satellites never shift across specimen/slideshow changes) */
                    <div
                      data-graphic-stage="true"
                      data-preview-canvas="true"
                      data-specimen-preview="true"
                      style={useLockedStage ? { height: `${lockedStageHeight}px` } : undefined}
                      className="w-full relative bg-brand-bg rounded-none overflow-hidden flex items-center justify-center"
                    >
                      <motion.img
                        key={currentImg}
                        src={currentImg}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        onLoad={(e) => {
                          if (isShowingCentralGraphic) {
                            recordImageAspect(item.graphic, e.currentTarget);
                          }
                        }}
                        initial={{ scale: 0.92, y: 5 }}
                        animate={{ 
                          scale: 1, 
                          y: 0,
                          transition: {
                            type: "spring",
                            stiffness: 650,
                            damping: 26,
                            mass: 0.4
                          }
                        }}
                        className={
                          useLockedStage
                            ? isShowingCentralGraphic
                              ? "w-full h-full object-cover mx-auto block select-none pointer-events-none"
                              : "w-full h-full object-contain mx-auto block select-none pointer-events-none"
                            : isShowingCentralGraphic
                              ? "w-full h-auto block select-none pointer-events-none"
                              : "w-full h-auto max-h-[540px] object-contain mx-auto block select-none pointer-events-none"
                        }
                        loading="eager"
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
                      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 font-mono">
                        <span className="text-[8px] font-black uppercase bg-brand-surface text-brand-text px-2 py-0.5 rounded-none border border-brand-text shadow-[1px_1px_0px_#050505]">
                          {item.artifactId}
                        </span>
                        <span className="text-[7.5px] font-black uppercase bg-brand-text text-brand-bg px-2.5 py-0.5 rounded-none">
                          {item.collectionName?.toUpperCase() || "CANONICAL"}
                        </span>
                        {activeSpecimen && (
                          <span className="text-[7.5px] font-mono font-black uppercase bg-brand-accent text-white px-2 py-0.5 rounded-none border border-brand-text shadow-[1px_1px_0px_#050505] flex items-center gap-1">
                            {activeSpecimen.medium}
                          </span>
                        )}
                      </div>

                      {/* Top Right Owner Status, Specimen & Angle Tag */}
                      <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-1 font-mono">
                        {isOwner && statusTag && (
                          <span className={`text-[8.5px] font-mono font-black uppercase px-2.5 py-0.5 border-2 shadow-[2px_2px_0px_#050505] ${statusTag.badgeClass}`}>
                            {statusTag.label}
                          </span>
                        )}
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
                            {pinnedSpecimenMap[item.id] ? "SPECIMEN PINNED" : activeSpecimen ? "SPECIMEN PREVIEW" : "ARTWORK"}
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
                    );
                  })()}

                  {/* CURATORIAL ARTIFACT DOSSIER (Always shown on centered artifact) */}
                  <AnimatePresence>
                    {isCentered && (
                      <motion.div
                        initial={{ y: 24, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 24, opacity: 0 }}
                        transition={{ duration: 0.16, ease: "easeOut" }}
                        className={`${
                          isComingSoon
                            ? "absolute inset-x-0 bottom-0 border-t-3 border-brand-text shadow-[0_-6px_20px_rgba(0,0,0,0.25)]"
                            : "absolute -left-[2px] -right-[2px] top-full -mt-[2px] border-2 border-brand-text shadow-[6px_6px_0px_#050505]"
                        } z-30 p-3.5 bg-brand-surface/95 backdrop-blur-md text-brand-text flex flex-col justify-between gap-2.5 font-mono`}
                        onClick={(e) => e.stopPropagation()}
                      >
                      {/* Upper Identification Section */}
                      {isComingSoon ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-[8.5px] text-[#ff4500] font-black uppercase tracking-widest border-b border-brand-text/20 pb-1">
                            <span className="flex items-center gap-1">
                              <span className="w-1.5 h-1.5 bg-[#ff4500] inline-block" />
                              <span>UPCOMING RELEASE</span>
                            </span>
                            <span className="px-2 py-0.5 bg-[#ff4500] text-white font-black">
                              COMING SOON!
                            </span>
                          </div>
                          <div className="w-full py-2 px-2.5 bg-white text-black text-[9px] font-black uppercase tracking-wider border border-brand-text flex items-center justify-between gap-2">
                            <span className="truncate">{item.launchDate || "NEW DROP SCHEDULED"}</span>
                            <span className="text-[#ff4500] shrink-0">SOON!</span>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[8.5px] text-brand-accent font-black uppercase tracking-widest border-b border-brand-text/20 pb-1">
                              <span className="flex items-center gap-1">
                                <span className="w-1.5 h-1.5 bg-brand-accent inline-block" />
                                {`ARTIFACT / ${artifactNum}`}
                              </span>
                              <span className="text-brand-text/60 font-bold">
                                {item.artifactId}
                              </span>
                            </div>

                            <div className="flex items-baseline justify-between gap-2">
                              <h3 className="text-sm sm:text-base font-black uppercase tracking-tight text-brand-text line-clamp-1">
                                # {item.name || artifactSequenceLabel}
                              </h3>
                              <span className="font-mono text-[9px] font-black text-brand-accent uppercase tracking-wider whitespace-nowrap">
                                {activeSpecimen
                                  ? activeSpecimen.medium
                                  : `${childSpecimens.length} SPECIMENS`}
                              </span>
                            </div>

                            <p className="text-[9.5px] font-bold text-brand-text/80 uppercase tracking-wide line-clamp-2 leading-tight border-l-2 border-brand-accent pl-2">
                              {item.concept || item.symbolicTagline || "Steadfast conviction materialized across multiple physical media."}
                            </p>
                          </div>

                          {/* Complete Set Acquisition Bar */}
                          {setCalculation.hasDiscount && setCalculation.setPrice > 0 && (
                            <div className="bg-brand-accent/10 border border-brand-accent/40 p-1.5 flex items-center justify-between font-mono text-[8px]">
                              <div className="flex items-center gap-1 font-black text-brand-text uppercase">
                                <Box size={10} className="text-brand-accent" />
                                <span>FULL SET ({setCalculation.specimenCount} SPECIMENS):</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="font-black text-brand-accent uppercase tracking-wider">BUNDLE AVAILABLE</span>
                              </div>
                            </div>
                          )}

                          {/* Primary Action Buttons: Explore & Acquire */}
                          <div className="pt-1 flex items-stretch gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                soundManager.playClick(0.14);
                                onProductClick(item.rawEntity, selectedSpecId || undefined);
                              }}
                              className="flex-1 py-2 px-2.5 bg-brand-text hover:bg-brand-bg text-brand-bg hover:text-brand-text text-[9px] font-black uppercase tracking-wider border border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <span>
                                {activeSpecimen
                                  ? `EXPLORE ${activeSpecimen.medium.toUpperCase()}`
                                  : "EXPLORE ARTIFACT & SPECIMENS"}
                              </span>
                              <MoveRight size={11} className="shrink-0" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                soundManager.playClick(0.14);
                                triggerAcquire(item.rawEntity, selectedSpecId || undefined);
                              }}
                              className="shrink-0 py-2 px-3 bg-brand-accent hover:bg-brand-text text-white text-[9px] font-black uppercase tracking-wider border border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <ShoppingBag size={11} className="shrink-0" />
                              <span>ACQUIRE</span>
                            </button>
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
                </div>

                {/* ORBITING SPECIMEN SATELLITES AROUND CENTERED ARTIFACT */}
                <AnimatePresence>
                  {isCentered && !isComingSoon && childSpecimens.length > 0 && (
                    <>
                      {/* Architectural Header floating above card */}
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.15 }}
                        className="absolute -top-10 inset-x-0 flex items-center justify-between pointer-events-none z-40 px-2 font-mono"
                      >
                        <div className="flex items-center gap-1.5 bg-brand-bg/95 border border-brand-text/50 px-2 py-0.5 shadow-[1.5px_1.5px_0px_#050505]">
                          <span className="w-1.5 h-1.5 bg-brand-accent inline-block animate-pulse" />
                          <span className="text-[8px] font-black uppercase text-brand-text tracking-widest">
                            SPECIMEN SATELLITES ({childSpecimens.length})
                          </span>
                        </div>
                        {pinnedSpecimenMap[item.id] && (
                          <button
                            type="button"
                            onClick={(e) => handleSelectSpecimen(item.id, null, e)}
                            className="pointer-events-auto bg-brand-accent text-white border border-brand-text px-1.5 py-0.5 text-[7.5px] font-mono font-black uppercase tracking-wider hover:bg-brand-text transition-colors shadow-[1px_1px_0px_#050505] cursor-pointer"
                          >
                            RESET PIN ✕
                          </button>
                        )}
                      </motion.div>

                      {/* Orbiting Satellite Cards */}
                      {childSpecimens.map((spec, specIdx) => {
                        const scatter = SPECIMEN_SCATTER_OFFSETS[specIdx % SPECIMEN_SCATTER_OFFSETS.length];
                        const isSelected = selectedSpecId === spec.id;
                        const specImg = spec.images?.[0] || item.graphic;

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
                            whileHover={{ scale: 1.02, zIndex: 60, transition: { duration: 0.1 } }}
                            whileTap={{ scale: 0.98 }}
                            onMouseEnter={() => {
                              cancelRevertTimer();
                              cancelSatelliteTimer();
                              if (isDragging || isScrollingRef.current) {
                                return;
                              }
                              handleHoverSpecimen(item.id, spec.id);
                            }}
                            onMouseLeave={() => {
                              scheduleSatelliteDefault(item.id);
                            }}
                            onClick={(e) => {
                              handleSelectSpecimen(item.id, spec.id, e);
                            }}
                            style={{
                              position: "absolute",
                              left: scatter.x.includes("%") ? scatter.x : undefined,
                              right: !scatter.x.includes("%") && !scatter.x.startsWith("-") ? scatter.x : undefined,
                              top: scatter.y,
                              marginLeft: !scatter.x.includes("%") && scatter.x.startsWith("-") ? scatter.x : undefined,
                              pointerEvents: "auto",
                            }}
                            data-product-card="true"
                            data-specimen-card="true"
                            data-specimen-preview="true"
                            className={`product-card specimen-card w-38 sm:w-44 h-52 sm:h-56 z-40 bg-brand-surface border-2 transition-colors p-2 flex flex-col justify-between shadow-[4px_4px_0px_#050505] cursor-pointer text-left ${
                              isSelected
                                ? "border-brand-accent ring-2 ring-brand-accent bg-brand-surface shadow-[6px_6px_0px_#ff4500]"
                                : "border-brand-text hover:border-brand-accent hover:shadow-[6px_6px_0px_#050505]"
                            }`}
                            title={`Hover or click to preview ${spec.medium}`}
                          >
                            {/* Product Mockup Image Container */}
                            <div data-preview-canvas="true" data-specimen-preview="true" className="w-full h-30 sm:h-34 bg-brand-bg overflow-hidden flex items-center justify-center border border-brand-text/30 relative">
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
          });
          })()}
        </div>
      </div>
    </div>
  );
}
