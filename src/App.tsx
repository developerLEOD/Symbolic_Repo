/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { Routes, Route, useNavigate, useParams, useLocation, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { Product, CartItem, Category } from "./types";
import Header from "./components/Header";
import Hero from "./components/Hero";
import ManifestoBridge from "./components/ManifestoBridge";
import ErrorBoundary from "./components/ErrorBoundary";
import LoadingScreen from "./components/LoadingScreen";
import ScrollToTop from "./components/ScrollToTop";
import Breadcrumbs from "./components/Breadcrumbs";
import StudioBackground from "./components/StudioBackground";
import CustomCursor from "./components/CustomCursor";
import { TileOverlay, formatRouteName } from "./components/TileTransition";
import { AuthProvider, useAuth } from "./lib/AuthContext";
import { fetchCategories, deleteProductAndVariants, isProductLive, fetchProducts, getCachedProducts } from "./lib/productService";
import { fetchSpecimens, getCachedSpecimens } from "./lib/artifactService";
import { useSpecimenTrackingMap } from "./lib/specimenTrackingService";
import { resolveDirectSpecimenCartItem, resolveLegacyProductCartItem } from "./lib/possessionHelper";
import { soundManager } from "./lib/soundEffects";
import { ReferralSettings } from "./types";
import ComingSoonRibbon, { useComingSoonCampaignState } from "./components/ComingSoonRibbon";
import { PerformanceModeProvider, usePerformanceMode } from "./lib/performanceMode";
import { markLoaderComplete } from "./lib/loaderState";
import { ThemeProvider } from "./lib/themeMode";
import { ToastProvider, useToast } from "./lib/toastService";
import { WishlistProvider, WishlistItem } from "./lib/wishlistService";
import ToastViewport from "./components/ToastViewport";
import WishlistDrawer from "./components/WishlistDrawer";
import ReadingProgressBar from "./components/ReadingProgressBar";
import BackToTopButton from "./components/BackToTopButton";
import { ProductGridSkeleton, ArtifactDetailSkeleton, PageSkeleton } from "./components/SkeletonLoaders";

const ProductGrid = lazy(() => import("./components/ProductGrid"));
const Philosophy = lazy(() => import("./components/Philosophy"));
const Footer = lazy(() => import("./components/Footer"));
const ProductDetail = lazy(() => import("./components/ProductDetail"));
const ProductRouteHandler = lazy(() => import("./components/ProductRouteHandler"));
const Manifesto = lazy(() => import("./components/Manifesto"));
const About = lazy(() => import("./components/About"));
const Cart = lazy(() => import("./components/Cart"));
const OwnerProductManager = lazy(() => import("./components/OwnerProductManager"));
const CheckoutModal = lazy(() => import("./components/CheckoutModal"));
const AuthModal = lazy(() => import("./components/AuthModal"));
const UserProfileModal = lazy(() => import("./components/UserProfileModal"));
const ReferralNotification = lazy(() => import("./components/ReferralNotification"));
const ArtifactDatabaseDiagnosticPanel = lazy(() => import("./components/ArtifactDatabaseDiagnosticPanel"));
const ComingSoonIntroOverlay = lazy(() => import("./components/ComingSoonIntroOverlay"));
const PrivacyPolicyPage = lazy(() => import("./components/legal/PrivacyPolicyPage"));
const TermsConditionsPage = lazy(() => import("./components/legal/TermsConditionsPage"));
const CookiePolicyPage = lazy(() => import("./components/legal/CookiePolicyPage"));
const RefundPolicyPage = lazy(() => import("./components/legal/RefundPolicyPage"));
const CookieConsentBanner = lazy(() => import("./components/legal/CookieConsentBanner"));
import { CONSENT_UPDATED_EVENT, hasReferralConsent } from "./lib/consentService";

function scrollToCatalogSection(id: string = "catalog-section") {
  window.dispatchEvent(new CustomEvent("sym_section_glide"));
  import("./lib/smoothScroll")
    .then((m) => m.smoothScrollToElement(id, 0, { duration: 0.9 }))
    .catch(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
}

function scrollPageTopImmediate() {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  import("./lib/smoothScroll")
    .then((m) => m.smoothScrollToTop(true))
    .catch(() => {});
}

// Wrapper for /artifacts and /artifacts/:category views
function ArtifactsDirectoryView({
  onProductClick,
  onAcquireClick,
  refreshKey,
  onCategoriesLoaded,
  flagshipProduct,
  onAddToCart,
  onNavigateManifesto,
  onNavigateAbout,
}: {
  onProductClick: (p: Product) => void;
  onAcquireClick: (p: Product, specimenId?: string) => void;
  refreshKey: number;
  onCategoriesLoaded: (cats: Category[]) => void;
  flagshipProduct: Product | null;
  onAddToCart: (item: CartItem) => void;
  onNavigateManifesto: () => void;
  onNavigateAbout: () => void;
}) {
  const { categoryId } = useParams<{ categoryId?: string }>();
  const navigate = useNavigate();

  return (
    <div className="pt-2 sm:pt-4">
      {/* Top Breadcrumb & Back to Homepage Bar */}
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16 mb-3 sm:mb-5">
        <div className="flex items-center justify-between gap-4 py-2.5 px-3.5 sm:px-4 bg-brand-surface border border-brand-text">
          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.08);
              navigate("/");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text font-sans text-xs font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer group select-none"
            title="Return to Symbolic Homepage"
            aria-label="Back to Homepage"
          >
            <ArrowLeft size={14} aria-hidden="true" className="text-brand-accent-ink group-hover:text-brand-bg group-hover:-translate-x-0.5 transition-transform" />
            <span>Home</span>
          </button>

          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-text/75">
            <span className="hidden sm:inline">Collection</span>
            <span className="hidden sm:inline text-brand-text/30">&middot;</span>
            <span className="text-brand-accent-ink">
              {categoryId ? categoryId.replace(/-/g, " ").toUpperCase() : "All Artifacts"}
            </span>
          </div>
        </div>
      </div>

      <Suspense fallback={<ProductGridSkeleton />}>
        <ProductGrid
          activeCategoryId={categoryId || null}
          onCategoryChange={(catId) => {
            if (!catId) navigate("/artifacts");
            else navigate(`/artifacts/${catId}`);
          }}
          onProductClick={onProductClick}
          onAcquireClick={onAcquireClick}
          refreshKey={refreshKey}
          onCategoriesLoaded={onCategoriesLoaded}
        />
      </Suspense>

      <Suspense fallback={null}>
        <Philosophy 
          onReadManifesto={onNavigateManifesto}
          onReadAbout={onNavigateAbout}
        />
      </Suspense>
    </div>
  );
}

// Wrapper for /collection/:collectionId views
function CollectionDirectoryView({
  onProductClick,
  onAcquireClick,
  refreshKey,
  onCategoriesLoaded,
  flagshipProduct,
  onAddToCart,
  onNavigateManifesto,
  onNavigateAbout,
}: {
  onProductClick: (p: Product) => void;
  onAcquireClick: (p: Product, specimenId?: string) => void;
  refreshKey: number;
  onCategoriesLoaded: (cats: Category[]) => void;
  flagshipProduct: Product | null;
  onAddToCart: (item: CartItem) => void;
  onNavigateManifesto: () => void;
  onNavigateAbout: () => void;
}) {
  const { collectionId } = useParams<{ collectionId?: string }>();
  const navigate = useNavigate();

  return (
    <div className="pt-2 sm:pt-4">
      {/* Top Breadcrumb & Back to Homepage Bar */}
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16 mb-3 sm:mb-5">
        <div className="flex items-center justify-between gap-4 py-2.5 px-3.5 sm:px-4 bg-brand-surface border border-brand-text">
          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.08);
              navigate("/");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text font-sans text-xs font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer group select-none"
            title="Return to Symbolic Homepage"
            aria-label="Back to Homepage"
          >
            <ArrowLeft size={14} aria-hidden="true" className="text-brand-accent-ink group-hover:text-brand-bg group-hover:-translate-x-0.5 transition-transform" />
            <span>Home</span>
          </button>

          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-text/75">
            <span className="hidden sm:inline">Series</span>
            <span className="hidden sm:inline text-brand-text/30">&middot;</span>
            <span className="text-brand-accent-ink">
              {collectionId ? collectionId.replace(/-/g, " ").toUpperCase() : "All Collections"}
            </span>
          </div>
        </div>
      </div>

      <Suspense fallback={<ProductGridSkeleton />}>
        <ProductGrid
          activeCategoryId={collectionId || null}
          onCategoryChange={(catId) => {
            if (!catId) navigate("/artifacts");
            else navigate(`/artifacts/${catId}`);
          }}
          onProductClick={onProductClick}
          onAcquireClick={onAcquireClick}
          refreshKey={refreshKey}
          onCategoriesLoaded={onCategoriesLoaded}
        />
      </Suspense>

      <Suspense fallback={null}>
        <Philosophy 
          onReadManifesto={onNavigateManifesto}
          onReadAbout={onNavigateAbout}
        />
      </Suspense>
    </div>
  );
}

// Home page view
function HomeView({
  onProductClick,
  onAcquireClick,
  refreshKey,
  onCategoriesLoaded,
  flagshipProduct,
  onAddToCart,
  onNavigateManifesto,
  onNavigateAbout,
  onOpenOwnerManager,
}: {
  onProductClick: (p: Product) => void;
  onAcquireClick: (p: Product, specimenId?: string) => void;
  refreshKey: number;
  onCategoriesLoaded: (cats: Category[]) => void;
  flagshipProduct: Product | null;
  onAddToCart: (item: CartItem) => void;
  onNavigateManifesto: () => void;
  onNavigateAbout: () => void;
  onOpenOwnerManager?: () => void;
}) {
  const navigate = useNavigate();

  return (
    <>
      <Hero
        onExplore={() => {
          scrollToCatalogSection("catalog-section");
        }}
        onProductClick={onProductClick}
        onOpenOwnerManager={onOpenOwnerManager}
      />

      <ManifestoBridge
        onAbout={() => navigate("/about")}
        onManifesto={() => navigate("/manifesto")}
        onExploreArtifacts={() => scrollToCatalogSection("catalog-section")}
      />

      <Suspense fallback={<ProductGridSkeleton />}>
        <ProductGrid
          activeCategoryId={null}
          onCategoryChange={(catId) => {
            if (catId) navigate(`/artifacts/${catId}`);
            else navigate("/artifacts");
          }}
          onProductClick={onProductClick}
          onAcquireClick={onAcquireClick}
          refreshKey={refreshKey}
          onCategoriesLoaded={onCategoriesLoaded}
        />
      </Suspense>

      <Suspense fallback={null}>
        <Philosophy 
          onReadManifesto={onNavigateManifesto}
          onReadAbout={onNavigateAbout}
        />
      </Suspense>
    </>
  );
}

type StudioTab =
  | "artifacts"
  | "specimens"
  | "upload"
  | "catalog"
  | "orders"
  | "passes"
  | "referrals"
  | "taxonomy"
  | "hero";

const VALID_STUDIO_TABS = new Set<StudioTab>([
  "artifacts",
  "specimens",
  "upload",
  "catalog",
  "orders",
  "passes",
  "referrals",
  "taxonomy",
  "hero",
]);

function StudioSubUrlRouteView({
  categories,
  onProductPublished,
  overrideTab,
}: {
  categories: Category[];
  onProductPublished: () => void;
  overrideTab?: StudioTab;
}) {
  const { tab } = useParams<{ tab?: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const normalizedTab = tab?.toLowerCase() as StudioTab | undefined;
  const activeTab: StudioTab =
    overrideTab ||
    (normalizedTab && VALID_STUDIO_TABS.has(normalizedTab) ? normalizedTab : "artifacts");
  const editProductId = searchParams.get("edit");

  return (
    <Suspense fallback={<LoadingScreen />}>
      <OwnerProductManager
        onClose={() => navigate("/")}
        onProductPublished={onProductPublished}
        categories={categories}
        initialTab={activeTab}
        initialEditProductId={editProductId}
        layoutMode="page"
        onTabChange={(newTab) => {
          const targetPath = `/studio/${newTab}`;
          if (location.pathname === targetPath) return;
          navigate(targetPath);
        }}
        onViewProductInStore={(catId) => {
          if (catId) navigate(`/artifacts/${catId}`);
          else navigate("/artifacts");
        }}
      />
    </Suspense>
  );
}

function StorefrontApp({
  isLoading,
  setIsLoading,
}: {
  isLoading: boolean;
  setIsLoading: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { user, isOwner } = useAuth();
  const { isOptimizedMode, notifyAppReady } = usePerformanceMode();
  const { showToast } = useToast();
  const trackingMap = useSpecimenTrackingMap();
  const navigate = useNavigate();
  const location = useLocation();

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [destinationName, setDestinationName] = useState("");
  const prevLocationRef = useRef<string | null>(null);

  useEffect(() => {
    const currentLocation = location.pathname + location.search;
    if (prevLocationRef.current === null) {
      prevLocationRef.current = currentLocation;
      return;
    }
    if (prevLocationRef.current !== currentLocation) {
      prevLocationRef.current = currentLocation;
      const navState = location.state as { transitionLabel?: string } | null;
      setDestinationName(formatRouteName(location.pathname, location.search, navState?.transitionLabel));
      setIsTransitioning(true);
    }
  }, [location.pathname, location.search, location.state]);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [hasMountedCart, setHasMountedCart] = useState(false);
  const [hasMountedCheckout, setHasMountedCheckout] = useState(false);
  const [hasMountedAuth, setHasMountedAuth] = useState(false);
  const [hasMountedProfile, setHasMountedProfile] = useState(false);
  const [profileInitialTab, setProfileInitialTab] = useState<"profile" | "orders" | "referral">("orders");
  const [authDefaultTab, setAuthDefaultTab] = useState<"signin" | "signup">("signin");
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [pendingOpenCheckoutAfterAuth, setPendingOpenCheckoutAfterAuth] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (isCartOpen) setHasMountedCart(true);
  }, [isCartOpen]);
  useEffect(() => {
    if (isCheckoutOpen) {
      setHasMountedCheckout(true);
      window.dispatchEvent(new Event("sym_wake_auth"));
    }
  }, [isCheckoutOpen]);
  useEffect(() => {
    if (isAuthOpen) {
      setHasMountedAuth(true);
      window.dispatchEvent(new Event("sym_wake_auth"));
    }
  }, [isAuthOpen]);
  useEffect(() => {
    if (isProfileOpen) {
      setHasMountedProfile(true);
      window.dispatchEvent(new Event("sym_wake_auth"));
    }
  }, [isProfileOpen]);

  const [flagshipProduct, setFlagshipProduct] = useState<Product | null>(() => {
    const cached = getCachedProducts();
    const live = cached.filter(isProductLive);
    return live.find(p => p.productId === "SYM-01" || p.productId === "SYM-TSH-001" || p.sku === "SYM-TSH-001") || live[0] || null;
  });
  const [referralWelcomeBanner, setReferralWelcomeBanner] = useState<{ code: string; referrerName?: string } | null>(null);
  const [referralSettings, setReferralSettings] = useState<ReferralSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([
    { id: "wear", name: "Wear", description: "Daily armor of modesty and dignified public posture", label: "WEAR", order: 1 },
    { id: "carry", name: "Carry", description: "Instruments of transit and stewardship", label: "CARRY", order: 2 },
    { id: "headwear", name: "Headwear", description: "Crown of focus and gaze-restraint", label: "HEADWEAR", order: 3 },
    { id: "vessels", name: "Vessels", description: "Rituals of sustenance and contemplation", label: "VESSELS", order: 4 }
  ]);

  useEffect(() => {
    const init = async () => {
      try {
        const [loadedCats, prods] = await Promise.all([
          fetchCategories(),
          fetchProducts()
        ]);

        if (loadedCats.length > 0) {
          setCategories(loadedCats);
        }

        const liveProds = prods.filter(isProductLive);
        const flagship = liveProds.find(p => p.productId === "SYM-01" || p.productId === "SYM-TSH-001" || p.sku === "SYM-TSH-001") || liveProds[0] || null;
        setFlagshipProduct(flagship);
      } catch (err) {
        console.error("Initialization failed:", err);
      } finally {
        notifyAppReady();
        setIsLoading(false);
      }
    };
    init();

    const savedCart = localStorage.getItem("sym_cart") || localStorage.getItem("twl_cart");
    if (savedCart) {
      try {
        setCart(JSON.parse(savedCart));
      } catch (e) {
        console.error("Failed to load cart", e);
      }
    }
  }, [refreshKey]);

  useEffect(() => {
    localStorage.setItem("sym_cart", JSON.stringify(cart));
  }, [cart]);

  // Synchronize storefront products whenever the studio catalog runs an automated sync
  useEffect(() => {
    const handleSyncEvent = () => {
      setRefreshKey(k => k + 1);
    };
    window.addEventListener("sym_products_cache_synced", handleSyncEvent);
    return () => window.removeEventListener("sym_products_cache_synced", handleSyncEvent);
  }, []);

  // Track inbound visits via referral link (?ref=CODE or ?referral=CODE) only after user consents to referral attribution
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let active = true;

    const recordParamIfConsented = async () => {
      if (!active || typeof window === "undefined") return;
      if (!hasReferralConsent()) return;
      const params = new URLSearchParams(window.location.search);
      const refParam = params.get("ref") || params.get("referral");
      if (!refParam) return;
      try {
        const { trackReferralVisit } = await import("./lib/referralService");
        const res = await trackReferralVisit(refParam, user?.uid, user?.email);
        if (res.success && active) {
          setReferralWelcomeBanner({
            code: refParam.toUpperCase(),
            referrerName: res.referrerName
          });
        }
      } catch {}
    };

    const initReferral = async () => {
      if (!active) return;
      try {
        const { subscribeReferralSettings } = await import("./lib/referralService");
        if (!active) return;
        unsubscribe = subscribeReferralSettings((settings) => {
          if (!active) return;
          setReferralSettings(settings);
          if (!settings.isEnabled) {
            setReferralWelcomeBanner(null);
          }
        });

        await recordParamIfConsented();
      } catch {}
    };

    const handleConsentChange = () => {
      if (!hasReferralConsent()) {
        setReferralWelcomeBanner(null);
      } else {
        void recordParamIfConsented();
      }
    };
    window.addEventListener(CONSENT_UPDATED_EVENT, handleConsentChange);

    const hasReferralParam =
      typeof window !== "undefined" &&
      (window.location.search.includes("ref=") || window.location.search.includes("referral="));
    const timerId = window.setTimeout(() => void initReferral(), user || hasReferralParam ? 0 : 1800);

    return () => {
      active = false;
      window.clearTimeout(timerId);
      window.removeEventListener(CONSENT_UPDATED_EVENT, handleConsentChange);
      if (unsubscribe) unsubscribe();
    };
  }, [user?.uid, user?.email]);

  // Sync global grid opacity and frosted section screen opacity with hero configuration
  useEffect(() => {
    const syncSurfaceVars = async () => {
      const { getHeroConfig, applySurfaceScreenVars } = await import("./lib/heroService");
      const config = await getHeroConfig();
      applySurfaceScreenVars(config);
    };
    syncSurfaceVars();

    const handleConfigUpdate = (e: any) => {
      const newConfig = e.detail;
      if (!newConfig) return;
      if (newConfig.gridOpacity !== undefined) {
        document.documentElement.style.setProperty("--grid-opacity", String(newConfig.gridOpacity));
      }
      if (typeof newConfig.sectionScreenOpacity === "number" && Number.isFinite(newConfig.sectionScreenOpacity)) {
        const clamped = Math.max(0, Math.min(1, newConfig.sectionScreenOpacity));
        document.documentElement.style.setProperty("--section-screen-opacity", String(clamped));
      }
    };

    window.addEventListener("sym_hero_config_updated", handleConfigUpdate);
    return () => window.removeEventListener("sym_hero_config_updated", handleConfigUpdate);
  }, []);

  // Lazily initialize Lenis smooth scrolling after storefront becomes interactive / on first wheel or idle (disabled in Optimized Mode)
  const lenisLoadedRef = useRef(false);
  useEffect(() => {
    if (isLoading || isOptimizedMode) {
      if (lenisLoadedRef.current) {
        lenisLoadedRef.current = false;
        import("./lib/smoothScroll").then((m) => m.destroySmoothScroll()).catch(() => {});
      }
      return;
    }
    let cancelled = false;
    let timerId: number | null = null;

    const bootSmoothScroll = () => {
      if (cancelled || lenisLoadedRef.current) return;
      lenisLoadedRef.current = true;
      import("./lib/smoothScroll")
        .then((m) => {
          if (!cancelled) m.initSmoothScroll();
        })
        .catch(() => {});
    };

    const onFirstWheel = () => bootSmoothScroll();
    window.addEventListener("wheel", onFirstWheel, { passive: true, once: true });
    timerId = window.setTimeout(bootSmoothScroll, 1500);

    return () => {
      cancelled = true;
      window.removeEventListener("wheel", onFirstWheel);
      if (timerId !== null) window.clearTimeout(timerId);
      if (lenisLoadedRef.current) {
        lenisLoadedRef.current = false;
        import("./lib/smoothScroll").then((m) => m.destroySmoothScroll()).catch(() => {});
      }
    };
  }, [isLoading, isOptimizedMode]);

  // Pause document smooth scrolling while fullscreen modals/overlays are active
  useEffect(() => {
    if (!lenisLoadedRef.current) return;
    const hasBlockingOverlay =
      isLoading ||
      isTransitioning ||
      isCartOpen ||
      isWishlistOpen ||
      isCheckoutOpen ||
      isAuthOpen ||
      isProfileOpen ||
      Boolean(selectedProduct);
    import("./lib/smoothScroll")
      .then((m) => m.setSmoothScrollPaused(hasBlockingOverlay))
      .catch(() => {});
  }, [
    isLoading,
    isTransitioning,
    isCartOpen,
    isWishlistOpen,
    isCheckoutOpen,
    isAuthOpen,
    isProfileOpen,
    selectedProduct,
  ]);

  const handleAddToCart = (item: CartItem) => {
    soundManager.playCartAdd({
      isBundle: Boolean(item.isSetBundle),
      count: item.quantity,
    });
    setCart(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        return prev.map(i => i.id === item.id ? { ...i, quantity: i.quantity + item.quantity } : i);
      }
      return [...prev, item];
    });
    setIsCartOpen(true);
    const sizeLabel = item.options?.Size || item.options?.size;
    showToast({
      title: "Added to Cart",
      description: `${item.name}${sizeLabel ? ` · Size ${sizeLabel}` : ""}`,
      tone: "accent",
    });
  };

  const handleUpdateCartQuantity = (id: string, delta: number) => {
    soundManager.playHapticTap("stepper", 0.08);
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const newQty = Math.max(1, item.quantity + delta);
        return { ...item, quantity: newQty };
      }
      return item;
    }));
  };

  const handleUpdateCartItem = (oldId: string, updatedItem: CartItem) => {
    setCart(prev => {
      const existingIndex = prev.findIndex(item => item.id === updatedItem.id);
      if (existingIndex > -1 && updatedItem.id !== oldId) {
        return prev
          .filter(item => item.id !== oldId)
          .map(item => item.id === updatedItem.id 
            ? { ...item, quantity: item.quantity + updatedItem.quantity } 
            : item
          );
      }
      return prev.map(item => item.id === oldId ? updatedItem : item);
    });
  };

  const handleRemoveFromCart = (id: string) => {
    const removedItem = cart.find(item => item.id === id);
    setCart(prev => prev.filter(item => item.id !== id));
    if (removedItem) {
      showToast({
        title: "Removed from Cart",
        description: removedItem.name,
        tone: "neutral",
        actionLabel: "Undo",
        onAction: () => {
          soundManager.playCartAdd({
            isBundle: Boolean(removedItem.isSetBundle),
            count: removedItem.quantity,
            volume: 0.2,
          });
          setCart(prev => (prev.some(i => i.id === removedItem.id) ? prev : [...prev, removedItem]));
        },
      });
    }
  };

  const handleProductPublished = () => {
    setRefreshKey(prev => prev + 1);
  };

  const handleEditProductFromDetail = (productId: string) => {
    setSelectedProduct(null);
    navigate(`/studio/upload?edit=${encodeURIComponent(productId)}`);
  };

  const handleDeleteProductFromDetail = async (productId: string, productName: string) => {
    try {
      await deleteProductAndVariants(productId);
      setSelectedProduct(null);
      handleProductPublished();
    } catch (err) {
      console.error("Failed to remove product:", err);
    }
  };

  const handleProductSelect = (productOrArtifact: any, specimenId?: string, variantId?: string) => {
    // Navigate to canonical URL for this artifact or specimen
    const identifier = productOrArtifact.artifactId || productOrArtifact.productId || productOrArtifact.sku || productOrArtifact.id;
    const params = new URLSearchParams();
    if (specimenId) params.set("specimen", specimenId);
    if (variantId) params.set("variant", variantId);
    const q = params.toString();
    navigate(q ? `/artifact/${identifier}?${q}` : `/artifact/${identifier}`);
  };

  const handleAcquireSelect = async (productOrArtifact: any, specimenId?: string, variantId?: string) => {
    const isArtifactEntity =
      Array.isArray(productOrArtifact?.specimenIds) ||
      Array.isArray(productOrArtifact?.variants) ||
      Boolean(productOrArtifact?.artifactId);

    if (isArtifactEntity) {
      let cachedSpecs = getCachedSpecimens();
      if (cachedSpecs.length === 0) {
        try {
          cachedSpecs = await fetchSpecimens();
        } catch {}
      }
      const { cartItem } = resolveDirectSpecimenCartItem({
        artifact: productOrArtifact,
        specimens: cachedSpecs,
        specimenId,
        variantId,
        trackingMap,
        isOwner,
      });
      if (cartItem) {
        soundManager.playAcquire(0.28);
        handleAddToCart(cartItem);
        return;
      }
    } else if (productOrArtifact) {
      const { cartItem } = resolveLegacyProductCartItem({
        product: productOrArtifact,
        isOwner,
      });
      if (cartItem) {
        soundManager.playAcquire(0.28);
        handleAddToCart(cartItem);
        return;
      }
    }

    const identifier =
      productOrArtifact?.artifactId ||
      productOrArtifact?.productId ||
      productOrArtifact?.sku ||
      productOrArtifact?.id;
    if (identifier) {
      const params = new URLSearchParams();
      if (specimenId) params.set("specimen", specimenId);
      if (variantId) params.set("variant", variantId);
      const q = params.toString();
      navigate(q ? `/artifact/${identifier}?${q}` : `/artifact/${identifier}`);
    }
  };

  const handleOpenReferral = () => {
    if (user) {
      setProfileInitialTab("referral");
      setIsProfileOpen(true);
    } else {
      setAuthDefaultTab("signup");
      setAuthNotice("SIGN UP TO UNLOCK YOUR AFFILIATION NETWORK // Share symbolic transmission codes and earn 20% discount privileges.");
      setIsAuthOpen(true);
    }
  };

  const { isActive: isComingSoonActive } = useComingSoonCampaignState();
  const [loadingScreenDone, setLoadingScreenDone] = useState(false);
  const [comingSoonIntroDone, setComingSoonIntroDone] = useState(false);

  useEffect(() => {
    if (loadingScreenDone && comingSoonIntroDone) {
      markLoaderComplete(true);
    }
  }, [loadingScreenDone, comingSoonIntroDone]);

  const isStudioRoute =
    location.pathname.startsWith("/studio") ||
    location.pathname.startsWith("/owner") ||
    location.pathname.startsWith("/avatar_graphics");

  return (
    <>
      <Suspense fallback={null}>
        <ComingSoonIntroOverlay
          isAppReady={!isLoading}
          isStudioRoute={isStudioRoute}
          onIntroComplete={() => setComingSoonIntroDone(true)}
          onExploreDrop={() => {
            if (location.pathname !== "/") {
              navigate("/");
              window.setTimeout(() => {
                scrollToCatalogSection("catalog-section");
              }, 220);
            } else {
              scrollToCatalogSection("catalog-section");
            }
          }}
        />
      </Suspense>
      <LoadingScreen isReady={!isLoading} onComplete={() => setLoadingScreenDone(true)} />
      <div className="relative min-h-screen bg-brand-bg font-mono text-brand-text selection:bg-brand-text selection:text-white overflow-x-clip neo-grid-backdrop">
      <a href="#main-content" className="skip-to-content">
        Skip to main content
      </a>
      <StudioBackground currentView={location.pathname} />
      <CustomCursor />
      <ScrollToTop />

      {!isStudioRoute && (
        <ComingSoonRibbon
          variant="global-top"
          onActionClick={() => {
            if (location.pathname !== "/") {
              navigate("/");
              setTimeout(() => {
                scrollToCatalogSection("catalog-section");
              }, 200);
            } else {
              scrollToCatalogSection("catalog-section");
            }
          }}
        />
      )}

      <TileOverlay
        isActive={isTransitioning}
        destinationName={destinationName}
        onCover={() => {
          scrollPageTopImmediate();
        }}
        onComplete={() => {
          setIsTransitioning(false);
        }}
      />

      {referralWelcomeBanner && (
        <div
          role="region"
          aria-label="Referral discount notice"
          className="bg-brand-surface text-brand-text px-4 py-2 font-mono text-[11px] flex flex-wrap items-center justify-between gap-3 border-b-2 border-brand-text shadow-[0_2px_0px_#000000] sticky top-0 z-[60]"
        >
          <div className="flex items-center gap-2.5">
            <span className="font-black uppercase tracking-wider bg-brand-text text-brand-bg px-2 py-0.5 text-[9px] shrink-0">
              AFFILIATION LINKED
            </span>
            <span className="text-[11px] text-brand-text/90 uppercase tracking-wide">
              ACCREDITED BY <strong className="font-black text-brand-text">{referralWelcomeBanner.referrerName || "COLLEAGUE"}</strong> (KEY: <strong className="font-black text-brand-accent-ink">{referralWelcomeBanner.code}</strong>) — PRIVILEGE LOGGED FOR DISPATCH.
            </span>
          </div>
          <button 
            type="button"
            aria-label="Dismiss referral notice"
            onClick={() => setReferralWelcomeBanner(null)} 
            className="text-brand-text hover:bg-brand-text hover:text-brand-bg text-[10px] font-black uppercase px-2 py-0.5 border border-brand-text transition-colors cursor-pointer shrink-0"
          >
            DISMISS [X]
          </button>
        </div>
      )}

      {!isStudioRoute && (
        <Header 
          onCartClick={() => setIsCartOpen(true)}
          onWishlistClick={() => setIsWishlistOpen(true)}
          cartCount={cart.reduce((s, i) => s + i.quantity, 0)}
          onOwnerClick={isOwner ? () => navigate("/studio/artifacts") : undefined}
          onAuthClick={() => {
            if (user) {
              setProfileInitialTab("orders");
              setIsProfileOpen(true);
            } else {
              setAuthDefaultTab("signin");
              setIsAuthOpen(true);
            }
          }}
          onReferralClick={handleOpenReferral}
        />
      )}

      <ReadingProgressBar
        hidden={isStudioRoute}
        topOffsetPx={isComingSoonActive && !isStudioRoute ? 28 : 0}
      />

      <div className={`${isStudioRoute ? "pt-0" : isComingSoonActive ? "pt-[84px] sm:pt-[92px]" : "pt-14 sm:pt-16"} relative`}>
        {!isStudioRoute && location.pathname !== "/" && <Breadcrumbs categories={categories} />}
        
        <main id="main-content" tabIndex={-1} className="min-h-screen bg-transparent relative z-10 focus:outline-none">
          <Routes location={location}>
            {/* Dedicated Sub-URL Routes for Studio & Hero Canvas */}
            <Route
              path="/studio"
              element={
                <StudioSubUrlRouteView
                  categories={categories}
                  onProductPublished={handleProductPublished}
                />
              }
            />
            <Route
              path="/studio/:tab"
              element={
                <StudioSubUrlRouteView
                  categories={categories}
                  onProductPublished={handleProductPublished}
                />
              }
            />
            <Route
              path="/avatar_graphics"
              element={
                <StudioSubUrlRouteView
                  overrideTab="hero"
                  categories={categories}
                  onProductPublished={handleProductPublished}
                />
              }
            />
            <Route
              path="/owner"
              element={
                <StudioSubUrlRouteView
                  categories={categories}
                  onProductPublished={handleProductPublished}
                />
              }
            />

            {/* Home Route */}
            <Route
              path="/"
              element={
                <HomeView
                  onProductClick={handleProductSelect}
                  onAcquireClick={handleAcquireSelect}
                  refreshKey={refreshKey}
                  onCategoriesLoaded={cats => { if (cats.length > 0) setCategories(cats); }}
                  flagshipProduct={flagshipProduct}
                  onAddToCart={handleAddToCart}
                  onNavigateManifesto={() => navigate("/manifesto")}
                  onNavigateAbout={() => navigate("/about")}
                  onOpenOwnerManager={() => navigate("/studio/hero")}
                />
              }
            />

          {/* Canonical Artifacts Directory */}
          <Route
            path="/artifacts"
            element={
              <ArtifactsDirectoryView
                onProductClick={handleProductSelect}
                onAcquireClick={handleAcquireSelect}
                refreshKey={refreshKey}
                onCategoriesLoaded={cats => { if (cats.length > 0) setCategories(cats); }}
                flagshipProduct={flagshipProduct}
                onAddToCart={handleAddToCart}
                onNavigateManifesto={() => navigate("/manifesto")}
                onNavigateAbout={() => navigate("/about")}
              />
            }
          />

          {/* Artifacts filtered by medium (wear, carry, headwear, vessels, etc.) */}
          <Route
            path="/artifacts/:categoryId"
            element={
              <ArtifactsDirectoryView
                onProductClick={handleProductSelect}
                onAcquireClick={handleAcquireSelect}
                refreshKey={refreshKey}
                onCategoriesLoaded={cats => { if (cats.length > 0) setCategories(cats); }}
                flagshipProduct={flagshipProduct}
                onAddToCart={handleAddToCart}
                onNavigateManifesto={() => navigate("/manifesto")}
                onNavigateAbout={() => navigate("/about")}
              />
            }
          />

          {/* Collections routes (/collection/be-symbolic, /collection/be-palestine, and /collections) */}
          <Route
            path="/collections"
            element={
              <ArtifactsDirectoryView
                onProductClick={handleProductSelect}
                onAcquireClick={handleAcquireSelect}
                refreshKey={refreshKey}
                onCategoriesLoaded={cats => { if (cats.length > 0) setCategories(cats); }}
                flagshipProduct={flagshipProduct}
                onAddToCart={handleAddToCart}
                onNavigateManifesto={() => navigate("/manifesto")}
                onNavigateAbout={() => navigate("/about")}
              />
            }
          />
          <Route
            path="/collection"
            element={
              <ArtifactsDirectoryView
                onProductClick={handleProductSelect}
                onAcquireClick={handleAcquireSelect}
                refreshKey={refreshKey}
                onCategoriesLoaded={cats => { if (cats.length > 0) setCategories(cats); }}
                flagshipProduct={flagshipProduct}
                onAddToCart={handleAddToCart}
                onNavigateManifesto={() => navigate("/manifesto")}
                onNavigateAbout={() => navigate("/about")}
              />
            }
          />
          <Route
            path="/collection/:collectionId"
            element={
              <CollectionDirectoryView
                onProductClick={handleProductSelect}
                onAcquireClick={handleAcquireSelect}
                refreshKey={refreshKey}
                onCategoriesLoaded={cats => { if (cats.length > 0) setCategories(cats); }}
                flagshipProduct={flagshipProduct}
                onAddToCart={handleAddToCart}
                onNavigateManifesto={() => navigate("/manifesto")}
                onNavigateAbout={() => navigate("/about")}
              />
            }
          />

            <Route
              path="/artifact/:id"
              element={
                <Suspense fallback={<ArtifactDetailSkeleton />}>
                  <ProductRouteHandler
                    onAddToCart={handleAddToCart}
                    onOpenLedger={() => setIsCartOpen(true)}
                    onEditProduct={isOwner ? handleEditProductFromDetail : undefined}
                    onProductDeleted={handleProductPublished}
                  />
                </Suspense>
              }
            />
            <Route
              path="/artifact/:id/inspect"
              element={
                <Suspense fallback={<ArtifactDetailSkeleton />}>
                  <ProductRouteHandler
                    onAddToCart={handleAddToCart}
                    onOpenLedger={() => setIsCartOpen(true)}
                    onEditProduct={isOwner ? handleEditProductFromDetail : undefined}
                    onProductDeleted={handleProductPublished}
                  />
                </Suspense>
              }
            />

            {/* About SYMBOLIC Dossier */}
            <Route 
              path="/about" 
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <About 
                    onBack={() => navigate("/")} 
                    onWhyWeWear={() => navigate("/manifesto")} 
                  />
                </Suspense>
              } 
            />

            {/* Foundational Manifesto & Doctrine */}
            <Route 
              path="/manifesto" 
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <Manifesto 
                    onBack={() => navigate("/")} 
                    onAbout={() => navigate("/about")} 
                  />
                </Suspense>
              } 
            />

            {/* Backward compatibility route for /why-merchandise */}
            <Route 
              path="/why-merchandise" 
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <Manifesto 
                    onBack={() => navigate("/")} 
                    onAbout={() => navigate("/about")} 
                  />
                </Suspense>
              } 
            />

            {/* Legal & Compliance Routes */}
            <Route
              path="/privacy-policy"
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <PrivacyPolicyPage />
                </Suspense>
              }
            />
            <Route
              path="/terms-and-conditions"
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <TermsConditionsPage />
                </Suspense>
              }
            />
            <Route
              path="/cookie-policy"
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <CookiePolicyPage />
                </Suspense>
              }
            />
            <Route
              path="/refund-policy"
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <RefundPolicyPage />
                </Suspense>
              }
            />

            {/* Fallback route back to home */}
            <Route
              path="*"
              element={
                <HomeView
                  onProductClick={handleProductSelect}
                  onAcquireClick={handleAcquireSelect}
                  refreshKey={refreshKey}
                  onCategoriesLoaded={cats => { if (cats.length > 0) setCategories(cats); }}
                  flagshipProduct={flagshipProduct}
                  onAddToCart={handleAddToCart}
                  onNavigateManifesto={() => navigate("/manifesto")}
                  onNavigateAbout={() => navigate("/about")}
                  onOpenOwnerManager={isOwner ? () => navigate("/studio/hero") : undefined}
                />
              }
            />
          </Routes>
        </main>

        {!isStudioRoute && (
          <Suspense fallback={null}>
            <Footer 
              categories={categories}
              onCategoryClick={(catId) => {
                if (!catId) navigate("/artifacts");
                else if (catId === "about") navigate("/about");
                else if (catId === "manifesto" || catId === "why-merchandise") navigate("/manifesto");
                else if (catId === "be-symbolic") navigate("/collection/be-symbolic");
                else if (catId === "be-palestine" || catId === "palestine") navigate("/collection/be-palestine");
                else navigate(`/artifacts/${catId}`);
              }}
              onOwnerClick={isOwner ? () => navigate("/studio/artifacts") : undefined} 
              onCartClick={() => setIsCartOpen(true)}
            />
          </Suspense>
        )}
        </div>

        {/* Legacy/in-page modal fallback if selectedProduct is ever set directly */}
        <AnimatePresence>
          {selectedProduct && (
            <Suspense fallback={null}>
              <ProductDetail 
                product={selectedProduct}
                categoryLabel={selectedProduct.category ? selectedProduct.category.toUpperCase() : 'ARTIFACT'}
                onClose={() => setSelectedProduct(null)}
                onAddToCart={handleAddToCart}
                onOpenLedger={() => setIsCartOpen(true)}
                onEditProduct={isOwner ? handleEditProductFromDetail : undefined}
                onDeleteProduct={isOwner ? handleDeleteProductFromDetail : undefined}
              />
            </Suspense>
          )}
        </AnimatePresence>

        {hasMountedCart && (
          <Suspense fallback={null}>
            <Cart 
              isOpen={isCartOpen}
              onClose={() => setIsCartOpen(false)}
              items={cart}
              onUpdateQuantity={handleUpdateCartQuantity}
              onUpdateItem={handleUpdateCartItem}
              onRemove={handleRemoveFromCart}
              onCheckout={() => {
                setIsCartOpen(false);
                if (!user) {
                  setAuthDefaultTab("signup");
                  setAuthNotice("REGISTRATION MANDATORY // In accordance with Symbolic studio protocol, all custodians must be registered to acquire physical artifacts.");
                  setPendingOpenCheckoutAfterAuth(true);
                  setIsAuthOpen(true);
                } else {
                  setIsCheckoutOpen(true);
                }
              }}
            />
          </Suspense>
        )}

        {hasMountedCheckout && (
          <Suspense fallback={null}>
            <CheckoutModal
              isOpen={isCheckoutOpen}
              onClose={() => setIsCheckoutOpen(false)}
              items={cart}
              onClearCart={() => setCart([])}
              onViewOrders={() => {
                setIsCheckoutOpen(false);
                setProfileInitialTab("orders");
                setIsProfileOpen(true);
              }}
              onOpenAuth={(mode = "signup", customNotice) => {
                setAuthDefaultTab(mode);
                setAuthNotice(customNotice || "REGISTRATION MANDATORY // You must maintain a registered studio identity to finalize artifact custody.");
                setIsAuthOpen(true);
              }}
            />
          </Suspense>
        )}

        {/* Auth Modal (Sign In / Register / Reset) */}
        {hasMountedAuth && (
          <Suspense fallback={null}>
            <AuthModal
              isOpen={isAuthOpen}
              onClose={() => {
                setIsAuthOpen(false);
                setAuthNotice(null);
              }}
              defaultTab={authDefaultTab}
              notice={authNotice}
              onSuccess={() => {
                if (pendingOpenCheckoutAfterAuth) {
                  setIsCheckoutOpen(true);
                  setPendingOpenCheckoutAfterAuth(false);
                }
              }}
            />
          </Suspense>
        )}

        {/* User Profile & Past Orders Modal */}
        {hasMountedProfile && (
          <ErrorBoundary onReset={() => setIsProfileOpen(false)}>
            <Suspense fallback={null}>
              <UserProfileModal
                isOpen={isProfileOpen}
                onClose={() => setIsProfileOpen(false)}
                initialTab={profileInitialTab}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* Floating Refer A Friend Notification (Shown when homepage is opened in a new tab) */}
        {referralSettings && (
          <Suspense fallback={null}>
            <ReferralNotification
              settings={referralSettings}
              onOpenReferral={handleOpenReferral}
              isHomepage={location.pathname === "/"}
            />
          </Suspense>
        )}

        {/* Code Repository & GitHub JSON Artifacts Diagnostic Panel (Owner Only) */}
        {isOwner && (
          <Suspense fallback={null}>
            <ArtifactDatabaseDiagnosticPanel 
              onOpenStudio={() => navigate("/studio/artifacts")}
            />
          </Suspense>
        )}

        {/* Cookie & Storage Preferences Banner */}
        {!isStudioRoute && (
          <Suspense fallback={null}>
            <CookieConsentBanner />
          </Suspense>
        )}

        {/* Saved Artifacts / Wishlist Drawer */}
        <WishlistDrawer
          isOpen={isWishlistOpen}
          onClose={() => setIsWishlistOpen(false)}
          onInspectItem={(item: WishlistItem) => {
            const params = new URLSearchParams();
            if (item.specimenId) params.set("specimen", item.specimenId);
            if (item.variantId) params.set("variant", item.variantId);
            const q = params.toString();
            navigate(q ? `/artifact/${item.artifactId}?${q}` : `/artifact/${item.artifactId}`);
          }}
          onQuickAcquire={(item: WishlistItem) => {
            const sizeVal = item.selectedSize || "M";
            const fabricVal = item.selectedFabric || "Heavyweight";
            handleAddToCart({
              id: `${item.specimenId || item.id}-${item.variantId || "base"}-${sizeVal}-${fabricVal}`,
              productId: item.specimenId || item.artifactId,
              artifactId: item.artifactId,
              specimenId: item.specimenId,
              medium: item.specimenMedium || "Specimen",
              categoryLabel: item.specimenMedium || "SPECIMEN",
              variantId: item.variantId,
              variantName: item.variantName,
              name: item.name,
              price: item.price || 0,
              image: item.image,
              options: {
                Size: sizeVal,
                Fabric: fabricVal,
                ...(item.selectedColor ? { Color: item.selectedColor } : {}),
              },
              quantity: 1,
            });
            setIsWishlistOpen(false);
          }}
        />

        {/* Back to Top Button */}
        <BackToTopButton
          hidden={
            isStudioRoute ||
            isCartOpen ||
            isWishlistOpen ||
            isCheckoutOpen ||
            isAuthOpen ||
            isProfileOpen ||
            Boolean(selectedProduct)
          }
        />

        {/* Storefront Editorial Notifications */}
        <ToastViewport />
      </div>
      </>
    );
}

function MotionConfigBridge({
  isLoading,
  setIsLoading,
}: {
  isLoading: boolean;
  setIsLoading: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <MotionConfig reducedMotion="never">
      <ErrorBoundary>
        <ThemeProvider>
          <ToastProvider>
            <WishlistProvider>
              <AuthProvider>
                <StorefrontApp isLoading={isLoading} setIsLoading={setIsLoading} />
              </AuthProvider>
            </WishlistProvider>
          </ToastProvider>
        </ThemeProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}

export default function App() {
  const [isLoading, setIsLoading] = useState(true);

  return (
    <PerformanceModeProvider
      isAppLoading={isLoading}
      onForceSkipLoader={() => {
        setIsLoading(false);
        markLoaderComplete(true);
      }}
    >
      <MotionConfigBridge isLoading={isLoading} setIsLoading={setIsLoading} />
    </PerformanceModeProvider>
  );
}
