import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Product, Category, Artifact, Specimen } from "../types";
import ArtifactOverlappingCollection from "./ArtifactOverlappingCollection";
import ArtifactCard from "./ArtifactCard";
import OrangeTriangleBoundary from "./OrangeTriangleBoundary";
import { LayoutGrid, Grid, List, ArrowUpRight, Compass, ShieldCheck, ChevronDown, ChevronRight, Layers } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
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
  getVariantAvailabilityState,
  useRealtimeNow,
} from "../lib/variantAvailability";
import { soundManager } from "../lib/soundEffects";
import { useAuth } from "../lib/AuthContext";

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
  const { enabled: comingSoonEnabled } = useComingSoonCampaignState();
  const trackingMap = useSpecimenTrackingMap();
  // Master Archival state
  const [artifacts, setArtifacts] = useState<Artifact[]>(() => getCachedArtifacts());
  const [specimens, setSpecimens] = useState<Specimen[]>(() => getCachedSpecimens());
  const [products, setProducts] = useState<Product[]>(() => getCachedProducts());
  const [categories, setCategories] = useState<Category[]>(CANONICAL_CATEGORIES);
  const [loading, setLoading] = useState(false);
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

  const handleBackToHome = useCallback(() => {
    soundManager.playClick(0.08);
    if (location.pathname === "/") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      navigate("/");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [location.pathname, navigate]);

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
  const mediums: { id: string | null; label: string }[] = [
    { id: null, label: "ALL MEDIUMS" },
    { id: "wear", label: "WEAR" },
    { id: "carry", label: "CARRY" },
    { id: "headwear", label: "HEADWEAR" },
    { id: "vessels", label: "VESSELS" },
  ];

  // Ethos Collections
  const ethosCollections = [
    { id: "all" as const, label: "ALL COLLECTIONS" },
    { id: "be-symbolic" as const, label: "BE SYMBOLIC" },
    { id: "be-palestine" as const, label: "BE PALESTINE" },
  ];

  const currentCategoryName = activeMedium ? activeMedium.toUpperCase() : (selectedCollection !== "all" ? selectedCollection.toUpperCase() : "");

  // Total counts
  const totalArtifactsCount = filteredArtifacts.length;
  const totalSpecimensCount = useMemo(() => {
    let count = 0;
    filteredArtifacts.forEach((art) => {
      const childSpecs = specimens.filter(
        (s) => s.parentArtifactId === art.id || art.specimenIds?.includes(s.id)
      );
      count += childSpecs.length;
    });
    return count;
  }, [filteredArtifacts, specimens]);

  const toggleLedgerExpand = (artId: string) => {
    soundManager.playToggle(0.06);
    setExpandedLedgerArtifactIds((prev) => ({
      ...prev,
      [artId]: !prev[artId],
    }));
  };

  // Only render skeleton state if there are zero artifacts loaded
  if (loading && artifacts.length === 0) {
    return (
      <div className="w-full max-w-none px-4 sm:px-8 lg:px-12 xl:px-16 py-24 space-y-12 bg-transparent">
        <div className="flex justify-between items-center border-b-2 border-brand-text pb-6">
          <div className="w-64 h-10 bg-brand-surface animate-pulse" />
          <div className="w-32 h-8 bg-brand-surface animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="aspect-[4/5] bg-brand-surface animate-pulse border-2 border-brand-text" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section 
      id="catalog-section" 
      aria-label="The Collection" 
      data-collection-section="true" 
      className="w-full max-w-none mt-0 mb-8 sm:mb-14 relative bg-brand-surface/25 border-x-0 border-b-2 border-brand-text shadow-none"
    >
      {/* Anchor for Collection Section smooth scrolling */}
      <div id="collection-section" className="absolute -top-16 left-0 w-full pointer-events-none" aria-hidden="true" />
      {/* TOP ORANGE TRIANGLE BOUNDARY STRIP */}
      <OrangeTriangleBoundary 
        position="top" 
        label="THE COLLECTION"
        showBackToHome={true}
        onBackToHome={handleBackToHome}
      />

      <div className="px-3 sm:px-8 lg:px-12 xl:px-16 py-4 sm:py-10 space-y-3 sm:space-y-7">
        {/* 1. CLEAN ARCHITECTURAL HEADER */}
        <div className="border-b sm:border-b-2 border-brand-text pb-3 sm:pb-5 space-y-2.5 sm:space-y-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-2.5 sm:gap-4">
            <div className="space-y-1 sm:space-y-2">
              <div className="hidden sm:flex items-center gap-2 text-[10px] font-mono font-black uppercase tracking-widest text-brand-accent">
                <span>
                  {selectedCollection === "be-palestine"
                    ? "COLLECTION FALASTEEN"
                    : selectedCollection === "be-symbolic"
                      ? "COLLECTION BE SYMBOLIC"
                      : "PERMANENT ARCHIVE"}
                </span>
                <span aria-hidden="true" className="text-brand-text/30">·</span>
                <span className="text-brand-text/65 tabular-nums">
                  {totalArtifactsCount < 10 ? `0${totalArtifactsCount}` : totalArtifactsCount} ARTIFACTS · {totalSpecimensCount} SPECIMENS
                </span>
              </div>
              <div className="flex items-baseline justify-between sm:justify-start gap-2.5 flex-wrap">
                <h2 className="text-xl sm:text-4xl lg:text-5xl font-mono font-black uppercase tracking-tight text-brand-text leading-none">
                  THE COLLECTION
                </h2>
                <span className="sm:hidden font-mono text-[10px] font-bold text-brand-text/65 uppercase tracking-wider tabular-nums whitespace-nowrap">
                  {totalArtifactsCount < 10 ? `0${totalArtifactsCount}` : totalArtifactsCount} ARTIFACTS · {totalSpecimensCount} SPECIMENS
                </span>
              </div>
            </div>

            {/* Perspective View Switcher */}
            <div className="grid grid-cols-3 sm:inline-flex p-0.5 sm:p-1 border-2 border-brand-text bg-brand-surface shadow-[2px_2px_0px_#050505] sm:shadow-[4px_4px_0px_#050505] gap-0.5 sm:gap-1 shrink-0">
              <button
                id="view-mode-exhibition-btn"
                type="button"
                onClick={() => {
                  soundManager.playToggle(0.06);
                  setViewMode("exhibition");
                }}
                className={`px-2 sm:px-3.5 py-1.5 font-mono text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none whitespace-nowrap ${
                  viewMode === "exhibition"
                    ? "bg-brand-text text-brand-bg"
                    : "bg-transparent text-brand-text hover:bg-brand-text/10"
                }`}
                title="Exhibition View: Curated interactive overlapping artifacts showcase"
                aria-label="Switch to Exhibition View"
              >
                <LayoutGrid size={12} className="shrink-0" />
                <span>EXHIBITION</span>
              </button>
              <button
                id="view-mode-cards-btn"
                type="button"
                onClick={() => {
                  soundManager.playToggle(0.06);
                  setViewMode("grid");
                }}
                className={`px-2 sm:px-3.5 py-1.5 font-mono text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none whitespace-nowrap ${
                  viewMode === "grid"
                    ? "bg-brand-text text-brand-bg"
                    : "bg-transparent text-brand-text hover:bg-brand-text/10"
                }`}
                title="Cards View: Clean structured catalogue grid"
                aria-label="Switch to Cards Grid View"
              >
                <Grid size={12} className="shrink-0" />
                <span>CARDS</span>
              </button>
              <button
                id="view-mode-ledger-btn"
                type="button"
                onClick={() => {
                  soundManager.playToggle(0.06);
                  setViewMode("ledger");
                }}
                className={`px-2 sm:px-3.5 py-1.5 font-mono text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none whitespace-nowrap ${
                  viewMode === "ledger"
                    ? "bg-brand-text text-brand-bg"
                    : "bg-transparent text-brand-text hover:bg-brand-text/10"
                }`}
                title="Ledger View: Technical inventory specification table"
                aria-label="Switch to Registry Ledger View"
              >
                <List size={12} className="shrink-0" />
                <span>LEDGER</span>
              </button>
            </div>
          </div>

          <p className="hidden sm:block font-space-grotesk text-sm text-brand-text/80 leading-relaxed max-w-2xl">
            Master artworks featuring their central graphic inscription, materialized across separate physical specimens.
          </p>
        </div>

        {/* 2. MEDIUMS & COLLECTION FILTERS — Side-by-Side Dropdowns on Mobile, Rails on Desktop */}
        {/* Mobile (< 640px): Side-by-Side Dropdowns + Compact In-Stock Toggle */}
        <div className="sm:hidden flex items-stretch gap-1.5 pb-2.5 border-b border-brand-text/20">
          {/* Mediums Dropdown */}
          <div className="relative flex-1 min-w-0">
            <select
              aria-label="Filter by medium"
              value={activeMedium ?? ""}
              onChange={(e) => {
                soundManager.playClick(0.08);
                const val = e.target.value;
                if (onCategoryChange) onCategoryChange(val ? val : null);
              }}
              className={`w-full h-full appearance-none pl-2.5 pr-6 py-2 font-mono text-[9px] font-black uppercase tracking-wider border transition-colors cursor-pointer truncate focus:outline-none ${
                activeMedium !== null
                  ? "bg-brand-text text-brand-bg border-brand-text"
                  : "bg-brand-surface text-brand-text border-brand-text/40"
              }`}
            >
              {mediums.map((item) => (
                <option key={item.id ?? "all"} value={item.id ?? ""} className="bg-brand-surface text-brand-text">
                  {item.label}
                </option>
              ))}
            </select>
            <ChevronDown
              size={12}
              aria-hidden="true"
              className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 ${
                activeMedium !== null ? "text-brand-bg" : "text-brand-text/70"
              }`}
            />
          </div>

          {/* Collections Dropdown */}
          <div className="relative flex-1 min-w-0">
            <select
              aria-label="Filter by collection"
              value={selectedCollection}
              onChange={(e) => {
                soundManager.playClick(0.08);
                setSelectedCollection(e.target.value as "all" | "be-symbolic" | "be-palestine");
              }}
              className={`w-full h-full appearance-none pl-2.5 pr-6 py-2 font-mono text-[9px] font-black uppercase tracking-wider border transition-colors cursor-pointer truncate focus:outline-none ${
                selectedCollection !== "all"
                  ? "bg-brand-text text-brand-bg border-brand-text"
                  : "bg-brand-surface text-brand-text border-brand-text/40"
              }`}
            >
              {ethosCollections.map((col) => (
                <option key={col.id} value={col.id} className="bg-brand-surface text-brand-text">
                  {col.label}
                </option>
              ))}
            </select>
            <ChevronDown
              size={12}
              aria-hidden="true"
              className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 ${
                selectedCollection !== "all" ? "text-brand-bg" : "text-brand-text/70"
              }`}
            />
          </div>

          {/* Compact In-Stock Toggle */}
          <button
            type="button"
            onClick={() => {
              soundManager.playToggle(0.06);
              setInStockOnly(!inStockOnly);
            }}
            aria-pressed={inStockOnly}
            aria-label="Filter artifacts in stock only"
            className={`px-2 py-2 border font-mono text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              inStockOnly
                ? "bg-brand-accent text-white border-brand-text"
                : "bg-brand-surface text-brand-text border-brand-text/40"
            }`}
          >
            IN STOCK
          </button>
        </div>

        {/* Desktop (>= 640px): Mediums & Collection Rails */}
        <div className="hidden sm:flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-brand-text/20">
          {/* Primary Medium Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar">
            <span className="font-mono text-[9px] font-black uppercase tracking-widest text-brand-text/60 shrink-0">
              MEDIUMS //
            </span>
            <div className="inline-flex items-center gap-1 p-1 border-2 border-brand-text bg-brand-surface shadow-[3px_3px_0px_#050505] flex-nowrap shrink-0">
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
                    className={`px-3.5 py-1.5 text-[10px] font-mono font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center whitespace-nowrap shrink-0 ${
                      isSelected
                        ? "bg-brand-text text-brand-bg"
                        : "bg-transparent text-brand-text hover:bg-brand-text/10"
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ethos Collections & Availability */}
          <div className="flex items-center gap-3 overflow-x-auto hide-scrollbar">
            <div className="inline-flex items-center gap-1 p-1 border-2 border-brand-text bg-brand-surface shadow-[3px_3px_0px_#050505] flex-nowrap shrink-0">
              {ethosCollections.map((col) => {
                const isSelected = selectedCollection === col.id;
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.08);
                      setSelectedCollection(col.id);
                    }}
                    className={`px-3 py-1.5 text-[10px] font-mono font-black uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? "bg-brand-text text-brand-bg"
                        : "bg-transparent text-brand-text hover:bg-brand-text/10"
                    }`}
                  >
                    {col.label}
                  </button>
                );
              })}
            </div>

            {/* In-Stock Filter */}
            <button
              id="filter-available-only-btn"
              type="button"
              onClick={() => {
                soundManager.playToggle(0.06);
                setInStockOnly(!inStockOnly);
              }}
              className={`px-3.5 py-1.5 border-2 border-brand-text font-mono text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1.5 shadow-[3px_3px_0px_#050505] whitespace-nowrap shrink-0 select-none ${
                inStockOnly
                  ? "bg-brand-accent text-white"
                  : "bg-brand-surface text-brand-text hover:bg-brand-text/10"
              }`}
              title="Filter by availability: toggle between showing all items or only artifacts currently in stock"
              aria-pressed={inStockOnly}
              aria-label="Filter artifacts in stock only"
            >
              <span>IN STOCK ONLY</span>
            </button>
          </div>
        </div>

      {/* 3. ARTIFACTS DISPLAY: EXHIBITION, CARDS, OR ARCHIVAL LEDGER */}
      {filteredArtifacts.length === 0 ? (
        /* Empty / In Fabrication State */
        <div className="py-20 px-6 text-center space-y-6 border-2 border-dashed border-brand-text/40 bg-brand-surface/50 p-8 sm:p-14 shadow-[4px_4px_0px_#050505] max-w-2xl mx-auto my-8 font-mono">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-brand-accent text-white text-[10px] font-black uppercase tracking-widest border border-brand-text shadow-[2px_2px_0px_#050505]">
            <span className="w-2 h-2 rounded-none bg-white animate-pulse" />
            <span>[ STATUS: IN FABRICATION // ATELIER PROTOCOL ACTIVE ]</span>
          </div>
          
          <div className="space-y-3">
            <h3 className="text-3xl sm:text-4xl font-black uppercase tracking-tight text-brand-text">
              ALLOTMENTS IN FABRICATION
            </h3>
            <p className="text-xs uppercase text-brand-text/80 leading-relaxed max-w-md mx-auto">
              Artifacts for [{currentCategoryName ? ` ${currentCategoryName} ` : " THIS SELECTION "}] are currently being tailored under strict material mandates.
            </p>
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
            <button 
              type="button"
              onClick={() => { 
                setSelectedCollection("all");
                setInStockOnly(false);
                if (onCategoryChange) onCategoryChange(null); 
              }} 
              className="px-6 py-3 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white text-xs font-black uppercase tracking-widest border-2 border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer"
            >
              EXPLORE ALL REGISTERED ARTIFACTS
            </button>
            <button 
              type="button"
              disabled={reverifying}
              onClick={() => syncArchiveData()} 
              className="px-6 py-3 bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg disabled:opacity-50 text-xs font-black uppercase tracking-widest border-2 border-brand-text shadow-[2px_2px_0px_#050505] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-2"
            >
              {reverifying ? (
                <>
                  <span className="w-2 h-2 rounded-none bg-brand-accent animate-ping" />
                  <span>VERIFYING ARCHIVE...</span>
                </>
              ) : (
                <span>RE-VERIFY COLLECTION STATUS</span>
              )}
            </button>
          </div>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {viewMode === "ledger" ? (
            /* ARCHIVAL REGISTRY LEDGER VIEW (Organized by Artifact with separate Specimens) */
            <motion.div
              key="ledger-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="border-2 border-brand-text bg-brand-surface shadow-[6px_6px_0px_#050505] overflow-x-auto"
            >
              <table className="w-full text-left font-mono border-collapse">
            <thead>
              <tr className="border-b-2 border-brand-text bg-brand-text text-brand-bg text-[9.5px] uppercase tracking-widest font-black">
                <th className="p-3.5">MASTER ARTIFACT // CENTRAL GRAPHIC</th>
                <th className="p-3.5">INSCRIPTION</th>
                <th className="p-3.5">COLLECTION</th>
                <th className="p-3.5">SEPARATE SPECIMENS</th>
                <th className="p-3.5 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-brand-text text-xs">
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
                    <tr key={art.id} className="bg-white">
                      <td className="p-3.5" colSpan={5}>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-white p-0.5 border border-brand-text flex items-center justify-center shrink-0">
                            <ComingSoonArtifactCover artifactCode={artifactSequenceLabel} variant="compact" />
                          </div>
                          <span className="font-mono text-xs font-black uppercase text-black tracking-wider">
                            {artifactSequenceLabel.toUpperCase()}
                          </span>
                          <span className="px-2 py-0.5 bg-[#ff4500] text-white font-mono text-[10px] font-black uppercase tracking-wider">
                            COMING SOON!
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
                                <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-amber-100 text-amber-900 border border-amber-500">
                                  DRAFT
                                </span>
                              )}
                              {isComingSoon && (
                                <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-[#ff4500] text-white border border-brand-text">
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
                        <div className="flex items-center gap-1 font-bold">
                          <Layers size={11} className="text-brand-accent" />
                          <span>{childSpecs.length} SPECIMENS</span>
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
                            className="inline-flex items-center gap-1 text-[9px] font-black uppercase px-2.5 py-1 bg-brand-text text-brand-bg hover:bg-brand-bg hover:text-brand-text border border-brand-text transition-all shadow-[1px_1px_0px_#050505] cursor-pointer whitespace-nowrap"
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
                            className="inline-flex items-center gap-1 text-[9px] font-black uppercase px-2.5 py-1 bg-brand-accent text-white hover:bg-brand-text border border-brand-text transition-all shadow-[1px_1px_0px_#050505] cursor-pointer whitespace-nowrap"
                          >
                            <span>ACQUIRE</span>
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Nested Separate Specimens Records */}
                    {isExpanded && childSpecs.map((spec) => {
                      const avail = getVariantAvailabilityState(spec, trackingMap, nowMs);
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
                              {spec.editionDetails || spec.edition || "ARCHIVAL SPECIMEN"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span
                              className={`text-[9px] font-black uppercase tabular-nums ${
                                avail.isSoldOut || avail.isExpired
                                  ? "text-red-600"
                                  : avail.isUrgent
                                    ? "text-brand-accent"
                                    : "text-emerald-700"
                              }`}
                            >
                              {avail.badgeText}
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
                              {Object.keys(variant.specimenImages || {}).filter((k) => (variant.specimenImages[k] || []).length > 0).length} SPECIMENS GRANTED
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span
                              className={`text-[9px] font-black uppercase tabular-nums ${
                                vAvail.isSoldOut || vAvail.isExpired
                                  ? "text-red-600"
                                  : vAvail.isUrgent
                                    ? "text-brand-accent"
                                    : "text-emerald-700"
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
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 sm:gap-8"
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

        {/* Persistent Bottom Collection Navigation Bar */}
        <div className="pt-8 mt-6 border-t-2 border-brand-text flex flex-wrap items-center justify-between gap-4 font-mono select-none">
          <div className="flex items-center gap-2 text-[9.5px] sm:text-[10px] font-black uppercase tracking-widest text-brand-text/75">
            <span className="w-2.5 h-2.5 bg-brand-accent inline-block" />
            <span>COLLECTION REGISTER TERMINUS // {totalArtifactsCount} ARTIFACTS LOADED</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border-2 border-brand-text shadow-[2px_2px_0px_#050505] text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
              title="Return to top of Collection"
            >
              <span>↑ TOP OF ARCHIVE</span>
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM ORANGE TRIANGLE BOUNDARY STRIP */}
      <OrangeTriangleBoundary 
        position="bottom" 
        label="THE COLLECTION // END OF CATALOGUE"
      />
    </section>
  );
}
