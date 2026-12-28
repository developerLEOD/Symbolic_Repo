import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Product, Category, Artifact, Specimen } from "../types";
import ArtifactOverlappingCollection from "./ArtifactOverlappingCollection";
import ArtifactCard from "./ArtifactCard";
import OrangeTriangleBoundary from "./OrangeTriangleBoundary";
import { LayoutGrid, Grid, List, ArrowUpRight, Compass, ShieldCheck, ChevronDown, ChevronRight, Layers } from "lucide-react";
import { ProductGridSkeleton } from "./SkeletonLoaders";
import { motion, AnimatePresence, useScroll, useTransform } from "motion/react";
import { smoothScrollToElement } from "../lib/smoothScroll";
import { 
  normalizeProductCategory, 
  normalizeProductCollection, 
  isProductLive, 
  fetchCategories,
  getCachedProducts,
  CANONICAL_CATEGORIES
} from "../lib/productService";
import { 
  fetchArtifacts, 
  fetchSpecimens, 
  getCachedArtifacts, 
  getCachedSpecimens,
  convertArtifactsAndSpecimensToProducts,
  isArtifactComingSoon,
  formatArtifactSequenceLabel
} from "../lib/artifactService";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";
import { useComingSoonCampaignState } from "./ComingSoonRibbon";
import { useSpecimenTrackingMap } from "../lib/specimenTrackingService";
import {
  getArtifactVariantAvailabilityState,
  useRealtimeNow,
} from "../lib/variantAvailability";
import { soundManager } from "../lib/soundEffects";
import { useAuth } from "../lib/AuthContext";
import { usePerformanceMode } from "../lib/performanceMode";

interface ProductGridProps {
  activeCategoryId: string | null;
  onCategoryChange?: (id: string | null) => void;
  onProductClick: (productOrArtifact: any, specimenId?: string, variantId?: string) => void;
  onAcquireClick?: (productOrArtifact: any, specimenId?: string, variantId?: string) => void;
  onTryOnClick?: (entity: any, specimenId?: string) => void;
  refreshKey?: number;
  onCategoriesLoaded?: (categories: Category[]) => void;
}

export default function ProductGrid({ 
  activeCategoryId, 
  onCategoryChange, 
  onProductClick, 
  onAcquireClick,
  refreshKey = 0, 
  onCategoriesLoaded 
}: ProductGridProps) {
  const { isOwner } = useAuth();
  const { isOptimizedMode } = usePerformanceMode();
  const { enabled: comingSoonEnabled } = useComingSoonCampaignState();
  const trackingMap = useSpecimenTrackingMap();
  // Master Archival state
  const [artifacts, setArtifacts] = useState<Artifact[]>(() => getCachedArtifacts());
  const [specimens, setSpecimens] = useState<Specimen[]>(() => getCachedSpecimens());
  const [products, setProducts] = useState<Product[]>(() => getCachedProducts());
  const [categories, setCategories] = useState<Category[]>(CANONICAL_CATEGORIES);
  const [loading, setLoading] = useState(() => getCachedArtifacts().length === 0);
  const [reverifying, setReverifying] = useState(false);
  const [selectedCollection, setSelectedCollection] = useState<"all" | "be-symbolic" | "be-palestine">("all");
  const [viewMode, setViewMode] = useState<"exhibition" | "grid" | "ledger">("exhibition");
  const hasTimedVariant = useMemo(
    () =>
      specimens.some((s) => s.availabilityRule === "release_window" || Boolean(s.releaseWindowEnd)) ||
      artifacts.some((a) =>
        (a.variants || []).some((v) => v.availabilityRule === "release_window" || Boolean(v.releaseWindowEnd))
      ),
    [specimens, artifacts]
  );
  const nowMs = useRealtimeNow(viewMode === "ledger" && hasTimedVariant);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [expandedLedgerArtifactIds, setExpandedLedgerArtifactIds] = useState<Record<string, boolean>>({});

  const location = useLocation();
  const navigate = useNavigate();

  const handleAcquireEntity = useCallback((entity: any, specimenId?: string, variantId?: string) => {
    if (onAcquireClick) {
      onAcquireClick(entity, specimenId, variantId);
    } else {
      const identifier = entity.artifactId || entity.productId || entity.sku || entity.id;
      const params = new URLSearchParams();
      if (specimenId) params.set("specimen", specimenId);
      if (variantId) params.set("variant", variantId);
      const q = params.toString();
      navigate(q ? `/artifact/${identifier}?${q}` : `/artifact/${identifier}`);
    }
  }, [onAcquireClick, navigate]);

  // Sync collection if activeCategoryId points to a collection from header
  useEffect(() => {
    if (activeCategoryId === "be-palestine" || activeCategoryId === "palestine") {
      setSelectedCollection("be-palestine");
    } else if (activeCategoryId === "be-symbolic") {
      setSelectedCollection("be-symbolic");
    } else {
      setSelectedCollection("all");
    }
  }, [activeCategoryId]);

  const syncArchiveData = useCallback(async () => {
    try {
      setReverifying(true);
      const [loadedCats, arts, specs] = await Promise.all([
        fetchCategories(),
        fetchArtifacts(),
        fetchSpecimens()
      ]);
      const prods = convertArtifactsAndSpecimensToProducts(arts || [], specs || []);

      if (loadedCats && loadedCats.length > 0) {
        setCategories(loadedCats);
        if (onCategoriesLoaded) onCategoriesLoaded(loadedCats);
      }

      if (prods && prods.length > 0) {
        setProducts(prods);
      }

      if (arts && arts.length > 0) {
        setArtifacts(arts);
      }

      if (specs && specs.length > 0) {
        setSpecimens(specs);
      }
    } catch (err) {
      console.warn("Archive background sync note (using cached/preset archive):", err);
    } finally {
      setLoading(false);
      setReverifying(false);
    }
  }, [onCategoriesLoaded]);

  useEffect(() => {
    syncArchiveData();
  }, [refreshKey, syncArchiveData]);

  useEffect(() => {
    const handleArtifactsUpdated = () => {
      syncArchiveData();
    };
    window.addEventListener("sym_artifacts_updated", handleArtifactsUpdated);
    return () => window.removeEventListener("sym_artifacts_updated", handleArtifactsUpdated);
  }, [syncArchiveData]);

  // Derive active medium (Wear, Carry, Headwear, Vessels)
  const activeMedium = (activeCategoryId === "be-palestine" || activeCategoryId === "palestine" || activeCategoryId === "be-symbolic")
    ? null
    : activeCategoryId;

  // Filter Artifacts
  const filteredArtifacts = useMemo(() => {
    const base = artifacts.filter((art) => {
      // 1. Collection filter
      if (selectedCollection === "be-palestine") {
        const cName = (art.collectionName || "").toLowerCase();
        if (!cName.includes("palestine") && !cName.includes("falasteen")) return false;
      } else if (selectedCollection === "be-symbolic") {
        const cName = (art.collectionName || "").toLowerCase();
        if (!cName.includes("symbolic")) return false;
      }

      // Child specimens
      const childSpecs = specimens.filter(
        (s) =>
          s.parentArtifactId === art.id ||
          s.parentArtifactId === art.artifactId ||
          art.specimenIds?.includes(s.id)
      );

      // 2. Medium filter
      if (activeMedium) {
        const targetMed = activeMedium.toLowerCase();
        const hasMedium = childSpecs.some((s) => {
          const med = (s.medium || "").toLowerCase();
          const cat = (s.mediumCategory || "").toLowerCase();
          if (cat === targetMed) return true;
          if (targetMed === "wear") return med.includes("t-shirt") || med.includes("tee") || med.includes("hoodie") || med.includes("sleeve") || med.includes("wear");
          if (targetMed === "carry") return med.includes("tote") || med.includes("bag") || med.includes("carry");
          if (targetMed === "headwear") return med.includes("cap") || med.includes("hat") || med.includes("head");
          if (targetMed === "vessels") return med.includes("mug") || med.includes("cup") || med.includes("vessel") || med.includes("ceramic");
          return med.includes(targetMed);
        });
        if (!hasMedium) return false;
      }

      // 3. In stock only (excludes unreleased coming_soon artifacts for public visitors)
      if (inStockOnly) {
        if (!isOwner && isArtifactComingSoon(art)) return false;
        const hasStock = childSpecs.some((s) => s.availability && s.status !== "sold_out");
        if (!hasStock) return false;
      }

      // Skip archived artifacts; allow draft & coming_soon artifacts for studio owners
      if (art.status === "archived") return false;
      if (!isOwner && art.status === "draft") return false;

      // When Coming Soon Drop Mode is OFF, hide unlaunched coming_soon teaser entries from public visitors
      if (!isOwner && !comingSoonEnabled && isArtifactComingSoon(art)) return false;

      return true;
    });

    // If Coming Soon Drop Mode is ON, guarantee a single pure "Artifact XXX Coming Soon" slot in Collection
    if (
      comingSoonEnabled &&
      !inStockOnly &&
      !activeMedium &&
      selectedCollection === "all" &&
      !base.some(isArtifactComingSoon)
    ) {
      const nextNum = base.length + 1;
      const virtualComingSoon: Artifact = {
        id: "virtual_coming_soon_next",
        artifactId: `SYM-${String(nextNum).padStart(2, "0")}`,
        name: "COMING SOON",
        shortDescription: "",
        description: "",
        graphic: "/Logo_NoName.webp",
        images: ["/Logo_NoName.webp"],
        collectionName: "Be Symbolic",
        tags: [],
        status: "coming_soon",
        isComingSoon: true,
        comingSoon: true,
        specimenIds: [],
        order: nextNum,
      };
      return [...base, virtualComingSoon];
    }

    return base;
  }, [artifacts, specimens, selectedCollection, activeMedium, inStockOnly, comingSoonEnabled, isOwner]);

  // Mediums (Categories)
  const mediums: { id: string | null; label: string; shortLabel: string }[] = [
    { id: null, label: "All", shortLabel: "Medium" },
    { id: "wear", label: "Wear", shortLabel: "Wear" },
    { id: "carry", label: "Carry", shortLabel: "Carry" },
    { id: "headwear", label: "Headwear", shortLabel: "Headwear" },
    { id: "vessels", label: "Vessels", shortLabel: "Vessels" },
  ];

  // Ethos Collections
  const ethosCollections = [
    { id: "all" as const, label: "All Series", shortLabel: "Series" },
    { id: "be-symbolic" as const, label: "Be Symbolic", shortLabel: "Symbolic" },
    { id: "be-palestine" as const, label: "Be Palestine", shortLabel: "Palestine" },
  ];

  const currentCategoryName = activeMedium ? activeMedium.toUpperCase() : (selectedCollection !== "all" ? selectedCollection.toUpperCase() : "");

  // Total counts
  const totalArtifactsCount = filteredArtifacts.length;

  const toggleLedgerExpand = (artId: string) => {
    soundManager.playToggle(0.06);
    setExpandedLedgerArtifactIds((prev) => ({
      ...prev,
      [artId]: !prev[artId],
    }));
  };

  const sectionRef = useRef<HTMLDivElement>(null);
  const hasAutoDockedRef = useRef(false);
  const isDockGlidingRef = useRef(false);

  const { scrollYProgress: entryProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "start 72px"],
  });

  const sectionY = useTransform(entryProgress, [0, 1], [68, 0]);
  const sectionOpacity = useTransform(entryProgress, [0, 0.45, 1], [0.55, 0.92, 1]);
  const innerY = useTransform(entryProgress, [0, 1], [44, 0]);
  const innerScale = useTransform(entryProgress, [0, 1], [0.975, 1]);

  // Smooth glide-dock into Artifacts when scrolling down past the end of Section 2 (home page only)
  useEffect(() => {
    if (location.pathname !== "/") return;

    const getHeaderOffset = () => (window.innerWidth >= 640 ? 64 : 56);
    const easeGlide = (t: number) => 1 - Math.pow(1 - t, 4.2);
    let releaseTimer: number | null = null;

    const triggerDockGlide = () => {
      if (hasAutoDockedRef.current || isDockGlidingRef.current) return;
      hasAutoDockedRef.current = true;
      isDockGlidingRef.current = true;

      smoothScrollToElement("catalog-section", -getHeaderOffset(), {
        duration: 0.95,
        easing: easeGlide,
        lock: true,
        onComplete: () => {
          isDockGlidingRef.current = false;
        },
      });

      releaseTimer = window.setTimeout(() => {
        isDockGlidingRef.current = false;
      }, 1150);
    };

    const handleWheel = (e: WheelEvent) => {
      if (isDockGlidingRef.current) {
        e.preventDefault();
        return;
      }
      if (hasAutoDockedRef.current) return;
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (e.deltaY <= 4) return;
      if (document.body.style.overflow === "hidden") return;

      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const headerOffset = getHeaderOffset();
      // Trigger once the top edge of Artifacts enters the lower half of the viewport
      if (rect.top > headerOffset + 48 && rect.top < window.innerHeight * 0.92) {
        e.preventDefault();
        triggerDockGlide();
      } else if (rect.top <= headerOffset + 12) {
        hasAutoDockedRef.current = true;
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      if (releaseTimer !== null) window.clearTimeout(releaseTimer);
      window.removeEventListener("wheel", handleWheel);
    };
  }, [location.pathname]);

  // Only render bespoke skeleton state if there are zero artifacts loaded yet
  if (loading && artifacts.length === 0) {
    return <ProductGridSkeleton />;
  }

  return (
    <div ref={sectionRef} id="catalog-section" className="relative z-40 w-full max-w-none">
    <motion.section 
      aria-label="Artifacts" 
      data-collection-section="true" 
      style={{ y: sectionY, opacity: sectionOpacity }}
      className="relative w-full max-w-none mt-0 mb-8 sm:mb-14 sym-frosted-screen border-x-0 border-b-2 border-brand-text shadow-none will-change-transform"
    >
      {/* Anchor for Collection Section smooth scrolling */}
      <div id="collection-section" className="absolute -top-16 left-0 w-full pointer-events-none" aria-hidden="true" />
      {/* TOP ORANGE BOUNDARY STRIP (SOLE HEADING) */}
      <OrangeTriangleBoundary 
        position="top" 
        label="ARTIFACTS"
        sublabel={`${totalArtifactsCount < 10 ? `0${totalArtifactsCount}` : totalArtifactsCount} ${totalArtifactsCount === 1 ? "Artifact" : "Artifacts"}`}
      />

      <motion.div
        style={{ y: innerY, scale: innerScale }}
        className="px-4 sm:px-8 lg:px-12 xl:px-16 py-5 sm:py-8 space-y-5 sm:space-y-6 origin-top will-change-transform"
      >
        {/* MINIMAL FILTER & VIEW TOOLBAR */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-4 border-b border-brand-text/20 pb-3 sm:pb-4">
          {/* Mobile (< 640px): Compact non-truncating selects + toggle */}
          <div className="sm:hidden flex flex-1 min-w-0 items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <select
                aria-label="Filter by medium"
                value={activeMedium ?? ""}
                onChange={(e) => {
                  soundManager.playClick(0.08);
                  const val = e.target.value;
                  if (onCategoryChange) onCategoryChange(val ? val : null);
                }}
                className={`w-full h-7 appearance-none pl-2 pr-5 text-[10px] font-semibold uppercase tracking-[0.04em] border transition-colors cursor-pointer ${
                  activeMedium !== null
                    ? "bg-brand-text text-brand-bg border-brand-text"
                    : "bg-brand-surface text-brand-text border-brand-text/30"
                }`}
              >
                {mediums.map((item) => (
                  <option key={item.id ?? "all"} value={item.id ?? ""} className="bg-brand-bg text-brand-text">
                    {item.shortLabel}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={11}
                aria-hidden="true"
                className={`pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 ${
                  activeMedium !== null ? "text-brand-bg" : "text-brand-text/60"
                }`}
              />
            </div>

            <div className="relative min-w-0 flex-1">
              <select
                aria-label="Filter by collection"
                value={selectedCollection}
                onChange={(e) => {
                  soundManager.playClick(0.08);
                  setSelectedCollection(e.target.value as "all" | "be-symbolic" | "be-palestine");
                }}
                className={`w-full h-7 appearance-none pl-2 pr-5 text-[10px] font-semibold uppercase tracking-[0.04em] border transition-colors cursor-pointer ${
                  selectedCollection !== "all"
                    ? "bg-brand-text text-brand-bg border-brand-text"
                    : "bg-brand-surface text-brand-text border-brand-text/30"
                }`}
              >
                {ethosCollections.map((col) => (
                  <option key={col.id} value={col.id} className="bg-brand-bg text-brand-text">
                    {col.shortLabel}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={11}
                aria-hidden="true"
                className={`pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 ${
                  selectedCollection !== "all" ? "text-brand-bg" : "text-brand-text/60"
                }`}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                soundManager.playToggle(0.06);
                setInStockOnly(!inStockOnly);
              }}
              aria-pressed={inStockOnly}
              aria-label="Filter artifacts in stock only"
              className={`h-7 px-2 border text-[10px] font-semibold uppercase tracking-[0.04em] transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center ${
                inStockOnly
                  ? "bg-brand-accent-ink text-white border-brand-accent-ink"
                  : "bg-brand-surface text-brand-text border-brand-text/30"
              }`}
            >
              In Stock
            </button>
          </div>

          {/* Desktop (>= 640px): Quiet inline medium links with animated sliding indicator */}
          <div className="hidden sm:flex items-center gap-5 overflow-x-auto hide-scrollbar min-w-0">
            {mediums.map((item) => {
              const isSelected = activeMedium === item.id;
              return (
                <button
                  key={item.id ?? "all"}
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.08);
                    if (onCategoryChange) onCategoryChange(item.id);
                  }}
                  className={`relative py-1 text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? "text-brand-accent-ink"
                      : "text-brand-text/65 hover:text-brand-text"
                  }`}
                >
                  {item.label}
                  {isSelected && (
                    <motion.span
                      layoutId={isOptimizedMode ? undefined : "collectionMediumUnderline"}
                      transition={{ type: "spring", stiffness: 500, damping: 36 }}
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-0.5 h-[1.5px] bg-brand-accent-ink"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Right side: Desktop compact series select & In Stock + View Switcher */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block relative">
              <select
                aria-label="Filter by collection"
                value={selectedCollection}
                onChange={(e) => {
                  soundManager.playClick(0.08);
                  setSelectedCollection(e.target.value as "all" | "be-symbolic" | "be-palestine");
                }}
                className={`h-7 appearance-none pl-2.5 pr-6 text-[10px] font-semibold uppercase tracking-[0.06em] border transition-colors cursor-pointer ${
                  selectedCollection !== "all"
                    ? "bg-brand-text text-brand-bg border-brand-text"
                    : "bg-brand-surface text-brand-text border-brand-text/30 hover:border-brand-text"
                }`}
              >
                {ethosCollections.map((col) => (
                  <option key={col.id} value={col.id} className="bg-brand-bg text-brand-text">
                    {col.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={11}
                aria-hidden="true"
                className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 ${
                  selectedCollection !== "all" ? "text-brand-bg" : "text-brand-text/60"
                }`}
              />
            </div>

            <button
              id="filter-available-only-btn"
              type="button"
              onClick={() => {
                soundManager.playToggle(0.06);
                setInStockOnly(!inStockOnly);
              }}
              className={`hidden sm:inline-flex items-center h-7 px-2.5 border text-[10px] font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer whitespace-nowrap shrink-0 select-none ${
                inStockOnly
                  ? "bg-brand-accent-ink text-white border-brand-accent-ink"
                  : "bg-brand-surface text-brand-text border-brand-text/30 hover:border-brand-text"
              }`}
              title="Toggle showing only artifacts currently in stock"
              aria-pressed={inStockOnly}
              aria-label="Filter artifacts in stock only"
            >
              In Stock
            </button>

            {/* Compact View Switcher with sliding active indicator */}
            <div className="inline-flex items-center border border-brand-text/30 bg-brand-surface shrink-0">
              <button
                id="view-mode-exhibition-btn"
                type="button"
                onClick={() => {
                  soundManager.playToggle(0.06);
                  setViewMode("exhibition");
                }}
                className={`relative w-7 h-7 flex items-center justify-center transition-colors cursor-pointer select-none ${
                  viewMode === "exhibition"
                    ? "text-brand-bg"
                    : "bg-transparent text-brand-text/65 hover:text-brand-text"
                }`}
                title="Exhibition Showcase"
                aria-label="Exhibition Showcase"
                aria-pressed={viewMode === "exhibition"}
              >
                {viewMode === "exhibition" && (
                  <motion.span
                    layoutId={isOptimizedMode ? undefined : "collectionViewModePill"}
                    transition={{ type: "spring", stiffness: 520, damping: 36 }}
                    aria-hidden="true"
                    className="absolute inset-0 bg-brand-text z-0"
                  />
                )}
                <LayoutGrid size={13} aria-hidden="true" className="relative z-10" />
              </button>
              <button
                id="view-mode-cards-btn"
                type="button"
                onClick={() => {
                  soundManager.playToggle(0.06);
                  setViewMode("grid");
                }}
                className={`relative w-7 h-7 flex items-center justify-center border-x border-brand-text/15 transition-colors cursor-pointer select-none ${
                  viewMode === "grid"
                    ? "text-brand-bg"
                    : "bg-transparent text-brand-text/65 hover:text-brand-text"
                }`}
                title="Grid View"
                aria-label="Grid View"
                aria-pressed={viewMode === "grid"}
              >
                {viewMode === "grid" && (
                  <motion.span
                    layoutId={isOptimizedMode ? undefined : "collectionViewModePill"}
                    transition={{ type: "spring", stiffness: 520, damping: 36 }}
                    aria-hidden="true"
                    className="absolute inset-0 bg-brand-text z-0"
                  />
                )}
                <Grid size={13} aria-hidden="true" className="relative z-10" />
              </button>
              <button
                id="view-mode-ledger-btn"
                type="button"
                onClick={() => {
                  soundManager.playToggle(0.06);
                  setViewMode("ledger");
                }}
                className={`relative w-7 h-7 flex items-center justify-center transition-colors cursor-pointer select-none ${
                  viewMode === "ledger"
                    ? "text-brand-bg"
                    : "bg-transparent text-brand-text/65 hover:text-brand-text"
                }`}
                title="Table View"
                aria-label="Table View"
                aria-pressed={viewMode === "ledger"}
              >
                {viewMode === "ledger" && (
                  <motion.span
                    layoutId={isOptimizedMode ? undefined : "collectionViewModePill"}
                    transition={{ type: "spring", stiffness: 520, damping: 36 }}
                    aria-hidden="true"
                    className="absolute inset-0 bg-brand-text z-0"
                  />
                )}
                <List size={13} aria-hidden="true" className="relative z-10" />
              </button>
            </div>
          </div>
        </div>

      {/* 3. ARTIFACTS DISPLAY: EXHIBITION, CARDS, OR ARCHIVAL LEDGER */}
      {filteredArtifacts.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-5 border border-dashed border-brand-text/40 bg-brand-surface/50 max-w-2xl mx-auto my-8">
          <div className="space-y-2.5">
            <h3 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight text-brand-text">
              No Artifacts in This View
            </h3>
            <p className="font-sans text-sm text-brand-text/75 leading-relaxed max-w-md mx-auto">
              Pieces for {currentCategoryName || "this selection"} are currently in fabrication. Reset filters to view the full collection.
            </p>
          </div>

          <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedCollection("all");
                setInStockOnly(false);
                if (onCategoryChange) onCategoryChange(null);
              }}
              className="px-5 py-2.5 bg-brand-text text-brand-bg hover:bg-brand-accent-ink hover:text-white font-sans text-xs font-bold uppercase tracking-[0.08em] border border-brand-text transition-colors cursor-pointer"
            >
              View All Artifacts
            </button>
            <button
              type="button"
              disabled={reverifying}
              onClick={() => syncArchiveData()}
              className="px-5 py-2.5 bg-brand-surface-elevated text-brand-text hover:bg-brand-text hover:text-brand-bg disabled:opacity-50 font-sans text-xs font-semibold uppercase tracking-[0.08em] border border-brand-text transition-colors cursor-pointer"
            >
              {reverifying ? "Refreshing..." : "Refresh Catalog"}
            </button>
          </div>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {viewMode === "ledger" ? (
            <motion.div
              key="ledger-view"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="border-2 border-brand-text bg-brand-surface-elevated shadow-[4px_4px_0px_var(--color-ink)] overflow-x-auto"
            >
              <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-brand-text bg-brand-text text-brand-bg font-mono text-[11px] uppercase tracking-[0.1em] font-semibold">
                <th className="p-3.5">Artifact</th>
                <th className="p-3.5">Inscription</th>
                <th className="p-3.5">Series</th>
                <th className="p-3.5">Mediums</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border text-xs">
              {filteredArtifacts.map((art, idx) => {
                const artifactNum = String(idx + 1).padStart(2, "0");
                const isComingSoon = isArtifactComingSoon(art);
                const isDraft = art.status === "draft";
                const maskAsComingSoon = isComingSoon && !isOwner;
                const artifactSequenceLabel = formatArtifactSequenceLabel(art, idx);
                const childSpecs = maskAsComingSoon
                  ? []
                  : specimens.filter(
                      (s) =>
                        s.parentArtifactId === art.id ||
                        s.parentArtifactId === art.artifactId ||
                        art.specimenIds?.includes(s.id)
                    );
                const isExpanded = !maskAsComingSoon && (expandedLedgerArtifactIds[art.id] ?? true);

                if (maskAsComingSoon) {
                  return (
                    <tr key={art.id} className="bg-brand-surface">
                      <td className="p-3.5" colSpan={5}>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-brand-bg p-0.5 border border-brand-text flex items-center justify-center shrink-0">
                            <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} variant="compact" />
                          </div>
                          <span className="font-mono text-xs font-black uppercase text-brand-text tracking-wider">
                            {artifactSequenceLabel.toUpperCase()}
                          </span>
                          <span className="px-2 py-0.5 bg-brand-accent-ink text-white font-mono text-[10px] font-semibold uppercase tracking-wider">
                            Coming Soon
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <React.Fragment key={art.id}>
                    {/* Master Artifact Primary Row */}
                    <tr 
                      className="bg-brand-surface hover:bg-brand-bg/80 transition-colors cursor-pointer group"
                      onClick={() => toggleLedgerExpand(art.id)}
                    >
                      <td className="p-3.5">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            className="text-brand-accent p-0.5 hover:bg-brand-text/10"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLedgerExpand(art.id);
                            }}
                          >
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                          <div className="w-10 h-10 bg-brand-bg p-1 border border-brand-text flex items-center justify-center shrink-0">
                            <img
                              src={art.graphic || "/Logo_NoName.webp"}
                              alt={art.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <div>
                            <div className="font-black uppercase tracking-tight text-brand-text group-hover:text-brand-accent transition-colors flex items-center gap-2 flex-wrap">
                              <span>{art.name}</span>
                              <span className="text-[8.5px] font-bold text-brand-text/60">
                                [{art.artifactId || `ART-${artifactNum}`}]
                              </span>
                              {isDraft && (
                                <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-brand-bg text-brand-text border border-brand-text">
                                  DRAFT
                                </span>
                              )}
                              {isComingSoon && (
                                <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-brand-accent-ink text-white border border-brand-text">
                                  COMING SOON
                                </span>
                              )}
                            </div>
                            <div className="text-[9px] text-brand-text/70 uppercase line-clamp-1 max-w-xs">
                              {art.concept || art.symbolicTagline || "Canonical Artifact"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5">
                        {art.inscription ? (
                          <span className="font-serif text-base font-black text-brand-accent" dir="rtl">
                            {art.inscription.startsWith("#") ? art.inscription : `# ${art.inscription}`}
                          </span>
                        ) : (
                          <span className="text-brand-text/40">—</span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 border border-brand-text text-[9px] font-black uppercase bg-brand-bg">
                          {art.collectionName || "CANONICAL"}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1 font-bold uppercase text-[10px]">
                          <Layers size={11} className="text-brand-accent shrink-0" />
                          <span>
                            {childSpecs.length > 0
                              ? childSpecs.map((s) => s.medium).join(" · ")
                              : "ARCHIVE"}
                          </span>
                        </div>
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              soundManager.playClick(0.12);
                              onProductClick(art);
                            }}
                            className="inline-flex items-center gap-1 text-[9px] font-black uppercase px-2.5 py-1 bg-brand-text text-brand-bg hover:bg-brand-bg hover:text-brand-text border border-brand-text transition-all shadow-[1px_1px_0px_var(--color-ink)] cursor-pointer whitespace-nowrap"
                          >
                            <span>EXPLORE</span>
                            <ArrowUpRight size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              soundManager.playClick(0.14);
                              handleAcquireEntity(art);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-sans font-bold uppercase tracking-[0.06em] px-2.5 py-1.5 bg-brand-accent-ink text-white hover:bg-brand-text hover:text-brand-bg border border-brand-text transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>Acquire</span>
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Nested Separate Specimens Records */}
                    {isExpanded && childSpecs.map((spec) => {
                      const isManualSoldOut =
                        spec.availability === false ||
                        spec.status === "sold_out" ||
                        spec.status === "discontinued";
                      const variantDetails = [
                        spec.variantName,
                        spec.focalLanguage,
                        spec.typography,
                        spec.material,
                        spec.fit,
                      ]
                        .filter(Boolean)
                        .join(" // ");

                      return (
                        <tr
                          key={spec.id}
                          onClick={() => {
                            soundManager.playClick(0.12);
                            onProductClick(art, spec.id);
                          }}
                          className="bg-brand-text/[0.02] hover:bg-brand-accent/5 border-t border-brand-text/10 cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 pl-12 pr-3.5" colSpan={2}>
                            <div className="flex items-center gap-3">
                              <div className="w-7 h-7 bg-brand-surface border border-brand-text/40 p-0.5 flex items-center justify-center shrink-0">
                                <img
                                  src={spec.images?.[0] || spec.thumbnailImage || art.graphic || "/Logo_NoName.webp"}
                                  alt={spec.medium}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              </div>
                              <div>
                                <div className="font-black uppercase text-[10px] text-brand-text flex items-center gap-2 flex-wrap">
                                  <span className="text-brand-accent">↳</span>
                                  <span>{spec.medium}</span>
                                  {spec.variantName && (
                                    <span className="text-brand-accent text-[9px]">
                                      · {spec.variantName}
                                    </span>
                                  )}
                                  <span className="text-[8px] font-normal text-brand-text/60">
                                    [SKU: {spec.sku}]
                                  </span>
                                </div>
                                <div className="text-[8.5px] text-brand-text/70 uppercase">
                                  {variantDetails || "ARCHIVAL SPECIMEN"}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span className="text-[9px] font-bold text-brand-text/70 uppercase">
                              {spec.editionDetails || "ARCHIVAL SPECIMEN"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span
                              className={`text-[9px] font-black uppercase tabular-nums ${
                                isManualSoldOut ? "text-brand-accent-ink" : "text-brand-text"
                              }`}
                            >
                              {isManualSoldOut ? "SOLD OUT" : "AVAILABLE"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            <span className="text-[8.5px] font-black uppercase text-brand-text underline hover:text-brand-accent">
                              VIEW SPECIMEN
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {/* Nested Limited Artifact Variants (Only when art.variants has entries) */}
                    {isExpanded && (art.variants || []).map((variant) => {
                      const vAvail = getArtifactVariantAvailabilityState(variant, trackingMap, nowMs);
                      const vDiff = [
                        variant.focalLanguage,
                        variant.typography,
                        variant.colorway,
                      ]
                        .filter(Boolean)
                        .join(" // ");
                      return (
                        <tr
                          key={`ledger-var-${variant.id}`}
                          onClick={() => {
                            soundManager.playClick(0.12);
                            onProductClick(art, undefined, variant.id);
                          }}
                          className="bg-brand-accent/[0.04] hover:bg-brand-accent/10 border-t border-brand-text/15 cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 pl-12 pr-3.5" colSpan={2}>
                            <div className="flex items-center gap-3">
                              <div className="w-7 h-7 bg-brand-surface border border-brand-accent p-0.5 flex items-center justify-center shrink-0">
                                <img
                                  src={variant.thumbnail || art.graphic || "/Logo_NoName.webp"}
                                  alt={variant.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              </div>
                              <div>
                                <div className="font-black uppercase text-[10px] text-brand-accent flex items-center gap-2 flex-wrap">
                                  <span>↳ VARIANT // {variant.name}</span>
                                  {variant.code && (
                                    <span className="text-[8px] font-bold text-brand-text/60">
                                      [{variant.code}]
                                    </span>
                                  )}
                                </div>
                                <div className="text-[8.5px] text-brand-text/70 uppercase">
                                  {vDiff || "LIMITED ARTIFACT VARIANT"}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span className="text-[9px] font-bold text-brand-accent uppercase">
                              {variant.colorway || variant.focalLanguage || "LIMITED VARIANT"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span
                              className={`text-[9px] font-black uppercase tabular-nums ${
                                vAvail.isSoldOut || vAvail.isExpired
                                  ? "text-brand-accent-ink"
                                  : vAvail.isUrgent
                                    ? "text-brand-accent-ink"
                                    : "text-brand-text"
                              }`}
                            >
                              {vAvail.badgeText}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            <span className="text-[8.5px] font-black uppercase text-brand-accent underline">
                              OPEN VARIANT
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </motion.div>
      ) : viewMode === "grid" ? (
        /* ARTIFACT CARDS GRID VIEW */
        <motion.div
          key="grid-view"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8"
        >
          {filteredArtifacts.map((art, idx) => (
            <ArtifactCard
              key={art.id}
              artifact={art}
              specimens={specimens}
              onClick={(specimenId, variantId) => onProductClick(art, specimenId, variantId)}
              onAcquireClick={(specimenId, variantId) => handleAcquireEntity(art, specimenId, variantId)}
              index={idx}
            />
          ))}
        </motion.div>
      ) : (
        /* 4. CURATED HORIZONTAL OVERLAPPING ARTIFACT EXHIBITION */
        <motion.div
          key="exhibition-view"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
        >
          <ArtifactOverlappingCollection 
            artifacts={filteredArtifacts}
            specimens={specimens}
            categories={categories} 
            onProductClick={(entity, specimenId, variantId) => onProductClick(entity, specimenId, variantId)} 
            onAcquireClick={(entity, specimenId, variantId) => handleAcquireEntity(entity, specimenId, variantId)}
          />
        </motion.div>
      )}
    </AnimatePresence>
  )}
      </motion.div>

      {/* BOTTOM ORANGE TRIANGLE BOUNDARY STRIP */}
      <OrangeTriangleBoundary
        position="bottom"
        label="End of Collection Catalogue"
      />
    </motion.section>
    </div>
  );
}
