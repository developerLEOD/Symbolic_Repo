import React, { useEffect, useState, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { ChevronRight, Compass, X, MapPin, ArrowUpLeft } from "lucide-react";
import { Category, Product } from "../types";
import { CANONICAL_CATEGORIES, CANONICAL_COLLECTIONS, fetchProductBySlugOrId, getCachedProducts } from "../lib/productService";
import { soundManager } from "../lib/soundEffects";

interface BreadcrumbItem {
  label: string;
  path: string;
  isCurrent: boolean;
  code?: string;
  shortLabel?: string;
}

interface BreadcrumbsProps {
  categories?: Category[];
  currentProduct?: Product | null;
  className?: string;
}

export default function Breadcrumbs({
  categories = CANONICAL_CATEGORIES,
  currentProduct,
  className = "",
}: BreadcrumbsProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [resolvedProduct, setResolvedProduct] = useState<Product | null>(currentProduct || null);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const hoverOpenTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hoverCloseTimerRef = useRef<NodeJS.Timeout | null>(null);

  const pathname = location.pathname;

  // Resolve product if on artifact route
  useEffect(() => {
    if (currentProduct) {
      setResolvedProduct(currentProduct);
      return;
    }

    const artifactMatch = pathname.match(/^\/artifact\/([^/]+)/);
    if (artifactMatch) {
      const artifactId = artifactMatch[1];
      const cachedList = getCachedProducts();
      const foundInCache = cachedList.find(
        (p) =>
          p.id === artifactId ||
          p.productId?.toLowerCase() === artifactId.toLowerCase() ||
          p.sku?.toLowerCase() === artifactId.toLowerCase()
      );

      if (foundInCache) {
        setResolvedProduct(foundInCache);
      } else {
        fetchProductBySlugOrId(artifactId).then((p) => {
          if (p) setResolvedProduct(p);
        });
      }
    } else {
      setResolvedProduct(null);
    }
  }, [pathname, currentProduct]);

  // Click outside listener to collapse
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      if (hoverOpenTimerRef.current) clearTimeout(hoverOpenTimerRef.current);
      if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

  // Collapse on route change
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  // Build the hierarchical breadcrumbs array based on current route
  const buildBreadcrumbs = (): BreadcrumbItem[] => {
    const items: BreadcrumbItem[] = [
      {
        label: "HOME",
        shortLabel: "ROOT",
        path: "/",
        isCurrent: pathname === "/",
      },
    ];

    if (pathname === "/") {
      return items;
    }

    // 1. Artifacts Directory & Category routes
    if (pathname.startsWith("/artifacts")) {
      const parts = pathname.split("/").filter(Boolean);
      const isArtifactsRoot = parts.length === 1;
      items.push({
        label: "ARTIFACTS",
        shortLabel: "INDEX",
        path: "/artifacts",
        isCurrent: isArtifactsRoot,
      });

      if (parts.length > 1) {
        const categoryId = parts[1].toLowerCase();
        const categoryObj = categories.find(
          (c) => c.id.toLowerCase() === categoryId || c.name.toLowerCase() === categoryId
        );
        const categoryLabel = categoryObj ? categoryObj.label || categoryObj.name.toUpperCase() : categoryId.toUpperCase();

        items.push({
          label: categoryLabel,
          shortLabel: categoryLabel.slice(0, 8),
          path: `/artifacts/${categoryId}`,
          isCurrent: true,
        });
      }
      return items;
    }

    // 2. Collection routes
    if (pathname.startsWith("/collection")) {
      const parts = pathname.split("/").filter(Boolean);
      items.push({
        label: "COLLECTIONS",
        shortLabel: "COLL",
        path: "/artifacts",
        isCurrent: parts.length === 1,
      });

      if (parts.length > 1) {
        const collectionId = parts[1].toLowerCase();
        const collectionObj = CANONICAL_COLLECTIONS.find(
          (c) => c.id.toLowerCase() === collectionId
        );
        const collectionLabel = collectionObj ? collectionObj.label : collectionId.replace(/-/g, " ").toUpperCase();

        items.push({
          label: collectionLabel,
          shortLabel: collectionLabel.slice(0, 9),
          path: `/collection/${collectionId}`,
          isCurrent: true,
        });
      }
      return items;
    }

    // 3. Artifact Specific Inspection Dossier (/artifact/:id)
    if (pathname.startsWith("/artifact/")) {
      const parts = pathname.split("/").filter(Boolean);
      const artifactId = parts[1];

      items.push({
        label: "ARTIFACTS",
        shortLabel: "INDEX",
        path: "/artifacts",
        isCurrent: false,
      });

      if (resolvedProduct) {
        const prodCat = resolvedProduct.category?.toLowerCase();
        if (prodCat) {
          const categoryObj = categories.find(
            (c) => c.id.toLowerCase() === prodCat || c.name.toLowerCase() === prodCat
          );
          const categoryLabel = categoryObj ? categoryObj.label || categoryObj.name.toUpperCase() : prodCat.toUpperCase();
          items.push({
            label: categoryLabel,
            shortLabel: categoryLabel.slice(0, 8),
            path: `/artifacts/${prodCat}`,
            isCurrent: false,
          });
        }

        const prodDisplayCode = resolvedProduct.productId || resolvedProduct.sku || "";
        const prodDisplayName = resolvedProduct.name ? resolvedProduct.name.toUpperCase() : "SPECIMEN";
        const label = prodDisplayCode ? `${prodDisplayCode} // ${prodDisplayName}` : prodDisplayName;

        items.push({
          label: label,
          shortLabel: prodDisplayCode || prodDisplayName.slice(0, 8),
          path: pathname,
          isCurrent: true,
          code: prodDisplayCode,
        });
      } else {
        items.push({
          label: `SPECIMEN [${artifactId.toUpperCase()}]`,
          shortLabel: `0x${artifactId.slice(0, 4).toUpperCase()}`,
          path: pathname,
          isCurrent: true,
        });
      }
      return items;
    }

    // 4. About route
    if (pathname.startsWith("/about")) {
      items.push({
        label: "ABOUT SYMBOLIC",
        shortLabel: "ABOUT",
        path: "/about",
        isCurrent: true,
      });
      return items;
    }

    // 5. Manifesto routes
    if (pathname.startsWith("/manifesto") || pathname.startsWith("/why-merchandise")) {
      items.push({
        label: "FOUNDATIONAL MANIFESTO",
        shortLabel: "MANIFESTO",
        path: "/manifesto",
        isCurrent: true,
      });
      return items;
    }

    // 6. Legal & Compliance routes
    if (pathname === "/privacy-policy") {
      items.push({ label: "PRIVACY POLICY", shortLabel: "PRIVACY", path: "/privacy-policy", isCurrent: true });
      return items;
    }
    if (pathname === "/terms-and-conditions") {
      items.push({ label: "TERMS & CONDITIONS", shortLabel: "TERMS", path: "/terms-and-conditions", isCurrent: true });
      return items;
    }
    if (pathname === "/cookie-policy") {
      items.push({ label: "COOKIE POLICY", shortLabel: "COOKIES", path: "/cookie-policy", isCurrent: true });
      return items;
    }
    if (pathname === "/refund-policy") {
      items.push({ label: "REFUND & RETURNS", shortLabel: "REFUND", path: "/refund-policy", isCurrent: true });
      return items;
    }

    // 6. Generic fallback
    const pathSegments = pathname.split("/").filter(Boolean);
    let accumulatedPath = "";
    pathSegments.forEach((segment, index) => {
      accumulatedPath += `/${segment}`;
      const isLast = index === pathSegments.length - 1;
      items.push({
        label: segment.replace(/-/g, " ").toUpperCase(),
        shortLabel: segment.slice(0, 8).toUpperCase(),
        path: accumulatedPath,
        isCurrent: isLast,
      });
    });

    return items;
  };

  const breadcrumbs = buildBreadcrumbs();

  const currentCrumb = breadcrumbs[breadcrumbs.length - 1];
  const previousLevel = breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2] : null;

  const handleNavigate = (path: string) => {
    soundManager.playClick(0.04);
    setIsOpen(false);
    navigate(path);
  };

  const handleMouseEnter = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    // Instant smooth expansion on hover
    hoverOpenTimerRef.current = setTimeout(() => {
      soundManager.playHover(0.02);
      setIsOpen(true);
    }, 40);
  };

  const handleMouseLeave = () => {
    if (hoverOpenTimerRef.current) {
      clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    // Grace period before closing so user can smoothly interact with popout menu
    hoverCloseTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 400);
  };

  const [isScrolledPastHero, setIsScrolledPastHero] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const threshold = window.innerHeight * 0.65;
      setIsScrolledPastHero(window.scrollY > threshold);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const isHome = pathname === "/";
  const shouldHideInHero = isHome && !isScrolledPastHero;

  return (
    <nav
      id="corner-square-nav-trail"
      aria-label="Corner Square Breadcrumb Navigation"
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`fixed left-0 bottom-0 z-40 font-mono select-none transition-all duration-300 ease-out ${
        shouldHideInHero ? "opacity-0 translate-y-8 pointer-events-none scale-90" : "opacity-100 translate-y-0 pointer-events-auto scale-100"
      } ${className}`}
    >
      <div className="relative">
        {/* Compact Bottom-Left Navigation Trail Anchor */}
        <button
          type="button"
          onClick={() => {
            soundManager.playHover(0.02);
            setIsOpen((prev) => !prev);
          }}
          className={`origin-bottom-left transition-all duration-150 flex flex-col items-center justify-between p-2 bg-brand-surface-elevated border-t-2 border-r-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] cursor-pointer group hover:bg-brand-bg ${
            isOpen
              ? "w-14 h-14 sm:w-16 sm:h-16 bg-brand-bg"
              : "w-12 h-12 sm:w-14 sm:h-14"
          }`}
          title="Page Trail"
          aria-expanded={isOpen}
          aria-label="Toggle page trail navigation"
        >
          <div className="w-full flex items-center justify-between pointer-events-none">
            <span className="w-2 h-2 bg-brand-accent-ink" />
            <span className="text-[10px] font-mono font-semibold text-brand-text/80 tabular-nums">
              0{breadcrumbs.length}
            </span>
          </div>

          <span className="text-[10px] font-sans font-bold tracking-[0.06em] text-brand-text uppercase truncate max-w-full text-center leading-none">
            {currentCrumb?.shortLabel?.slice(0, 5) || currentCrumb?.code?.slice(0, 5) || currentCrumb?.label.slice(0, 5)}
          </span>

          <div className="w-full flex items-center justify-center pointer-events-none">
            <Compass
              size={11}
              aria-hidden="true"
              className={`transition-transform duration-200 text-brand-text/75 group-hover:text-brand-text ${
                isOpen ? "rotate-180 text-brand-accent-ink" : ""
              }`}
            />
          </div>
        </button>

        {/* Popout Trail Drawer */}
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              className="absolute left-0 bottom-full mb-2 w-[260px] sm:w-[290px] bg-brand-surface-elevated border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] p-3 z-50 pointer-events-auto"
            >
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-brand-border text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-brand-text">
                <div className="flex items-center gap-1.5">
                  <Compass size={12} aria-hidden="true" className="text-brand-accent-ink" />
                  <span>Location Trail</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close breadcrumb trail"
                  className="p-1 hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1.5 py-0.5 max-h-[240px] overflow-y-auto hide-scrollbar">
                {breadcrumbs.map((crumb, idx) => {
                  const isCurrent = idx === breadcrumbs.length - 1;
                  const stepNum = String(idx + 1).padStart(2, "0");

                  return (
                    <div key={`${crumb.path}-${idx}`} className="relative flex items-center gap-2">
                      <span className="text-[10px] font-mono font-medium text-brand-text/70 shrink-0 w-5 tabular-nums">
                        {stepNum}
                      </span>

                      {isCurrent ? (
                        <div className="flex-1 flex items-center justify-between px-2.5 py-1.5 bg-brand-surface text-brand-text font-semibold border border-brand-text">
                          <span className="text-[11px] font-sans tracking-wide truncate">{crumb.label.replace(/\s*\/\/\s*/g, " · ")}</span>
                          <span className="text-[10px] font-mono bg-brand-accent-ink text-white font-semibold px-1.5 py-0.5 shrink-0 ml-2 uppercase">
                            Now
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleNavigate(crumb.path)}
                          className="flex-1 flex items-center justify-between px-2.5 py-1.5 bg-brand-bg hover:bg-brand-surface text-brand-text border border-brand-border hover:border-brand-text transition-colors text-left font-medium cursor-pointer"
                        >
                          <span className="text-[11px] font-sans tracking-wide truncate">
                            {crumb.label.replace(/\s*\/\/\s*/g, " · ")}
                          </span>
                          <ChevronRight
                            size={12}
                            aria-hidden="true"
                            className="text-brand-text/70 shrink-0 ml-2"
                          />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-2.5 pt-2 border-t border-brand-border flex items-center justify-between text-[11px] font-sans font-semibold">
                {previousLevel ? (
                  <button
                    type="button"
                    onClick={() => handleNavigate(previousLevel.path)}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border border-brand-text text-brand-text uppercase transition-colors cursor-pointer"
                    title={`Go to ${previousLevel.label}`}
                  >
                    <ArrowUpLeft size={12} aria-hidden="true" />
                    <span>Up one level</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-brand-text/75">
                    <MapPin size={12} aria-hidden="true" className="text-brand-accent-ink" />
                    <span>Homepage</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handleNavigate("/")}
                  className="px-2 py-1 bg-brand-surface hover:bg-brand-text hover:text-brand-bg border border-brand-text uppercase text-brand-text transition-colors cursor-pointer"
                >
                  Home
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </nav>
  );
}
