import React, { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, X, ShoppingBag, Bookmark, Sun, Moon, Volume2, VolumeX, Layers } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { useAuth } from "../lib/AuthContext";
import { soundManager } from "../lib/soundEffects";
import { useComingSoonCampaignState } from "./ComingSoonRibbon";
import { usePerformanceMode } from "../lib/performanceMode";
import { useLoaderAnimationReady } from "../lib/loaderState";
import { useThemeMode } from "../lib/themeMode";
import { useWishlist } from "../lib/wishlistService";

const STUDIO_ORDERS_UPDATED_EVENT = "sym_studio_orders_updated";

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

interface HeaderProps {
  onCartClick: () => void;
  onWishlistClick?: () => void;
  cartCount: number;
  onCategoryClick?: (id: string | null) => void;
  onOwnerClick?: () => void;
  onAuthClick: () => void;
  onReferralClick?: () => void;
  onTryOnClick?: () => void;
}

const NAV_LINKS = [
  { label: "Collection", path: "/artifacts", match: (p: string) => p.startsWith("/artifacts") || p === "/collection/be-symbolic" },
  { label: "Be Palestine", path: "/collection/be-palestine", match: (p: string) => p.startsWith("/collection/be-palestine") },
  { label: "About", path: "/about", match: (p: string) => p.startsWith("/about") },
  { label: "Manifesto", path: "/manifesto", match: (p: string) => p.startsWith("/manifesto") || p.startsWith("/why-merchandise") },
];

export default function Header({
  onCartClick,
  onWishlistClick,
  cartCount,
  onOwnerClick,
  onAuthClick,
}: HeaderProps) {
  const { user, userProfile, isOwner } = useAuth();
  const { isOptimizedMode } = usePerformanceMode();
  const prefersReducedMotion = useReducedMotion();
  const animationsReady = useLoaderAnimationReady();
  const { isDark, toggleTheme } = useThemeMode();
  const { count: wishlistCount } = useWishlist();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSoundMuted, setIsSoundMuted] = useState<boolean>(() => soundManager.getIsMuted());
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(0);
  const [scrolled, setScrolled] = useState(false);
  const [hiddenOnScroll, setHiddenOnScroll] = useState(false);
  const [hiddenByFooter, setHiddenByFooter] = useState(false);
  const [isHeaderFocused, setIsHeaderFocused] = useState(false);

  const handleToggleMute = () => {
    const nextMuted = soundManager.toggleMute();
    setIsSoundMuted(nextMuted);
  };
  const lastScrollYRef = useRef(0);
  const glideHideUntilRef = useRef<number>(0);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const menuPanelRef = useRef<HTMLElement | null>(null);
  const firstMenuLinkRef = useRef<HTMLAnchorElement | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const wasMenuOpenRef = useRef(false);
  const isPinnedOpenRef = useRef(false);

  const location = useLocation();
  const { isActive: isComingSoonActive } = useComingSoonCampaignState();
  const isStudioRoute =
    location.pathname.startsWith("/studio") ||
    location.pathname.startsWith("/owner") ||
    location.pathname.startsWith("/avatar_graphics");
  const showTopOffset = isComingSoonActive && !isStudioRoute;

  useEffect(() => {
    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const y = window.scrollY || 0;
        const delta = y - lastScrollYRef.current;
        lastScrollYRef.current = y;

        const nextScrolled = y > 24;
        setScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));

        if (Date.now() < glideHideUntilRef.current) {
          setHiddenOnScroll(true);
        } else if (y <= 140) {
          setHiddenOnScroll(false);
        } else if (delta > 12 && y > 220) {
          setHiddenOnScroll(true);
        } else if (delta < -6) {
          setHiddenOnScroll(false);
        }
      });
    };
    lastScrollYRef.current = typeof window !== "undefined" ? window.scrollY || 0 : 0;
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    setIsMenuOpen(false);
    isPinnedOpenRef.current = false;
    setHiddenOnScroll(false);
  }, [location.pathname]);

  useEffect(() => {
    if (isMenuOpen) {
      if (!wasMenuOpenRef.current) {
        soundManager.playDrawerOpen(0.065);
      }
      wasMenuOpenRef.current = true;
      const timer = isPinnedOpenRef.current
        ? window.setTimeout(() => {
            firstMenuLinkRef.current?.focus();
          }, 40)
        : null;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          soundManager.playDrawerClose(0.06);
          isPinnedOpenRef.current = false;
          setIsMenuOpen(false);
        }
      };
      const onPointerDown = (e: MouseEvent) => {
        const target = e.target as Node;
        if (
          menuContainerRef.current?.contains(target) ||
          menuPanelRef.current?.contains(target)
        ) {
          return;
        }
        isPinnedOpenRef.current = false;
        setIsMenuOpen(false);
      };
      window.addEventListener("keydown", onKeyDown);
      document.addEventListener("mousedown", onPointerDown);
      return () => {
        if (timer !== null) window.clearTimeout(timer);
        window.removeEventListener("keydown", onKeyDown);
        document.removeEventListener("mousedown", onPointerDown);
      };
    } else if (wasMenuOpenRef.current) {
      wasMenuOpenRef.current = false;
      soundManager.playDrawerClose(0.055);
      if (isPinnedOpenRef.current) {
        isPinnedOpenRef.current = false;
        menuButtonRef.current?.focus();
      }
    }
  }, [isMenuOpen]);

  useEffect(() => {
    return () => {
      if (hoverOpenTimerRef.current !== null) window.clearTimeout(hoverOpenTimerRef.current);
      if (hoverCloseTimerRef.current !== null) window.clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

  const canHoverExpand = () =>
    typeof window !== "undefined" &&
    window.innerWidth >= 768 &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const handleMenuHoverEnter = () => {
    if (!canHoverExpand()) return;
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    if (isMenuOpen) return;
    hoverOpenTimerRef.current = window.setTimeout(() => {
      soundManager.playHover(0.02);
      setIsMenuOpen(true);
    }, 65);
  };

  const handleMenuHoverLeave = () => {
    if (!canHoverExpand()) return;
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (isPinnedOpenRef.current) return;
    hoverCloseTimerRef.current = window.setTimeout(() => {
      if (!isPinnedOpenRef.current) setIsMenuOpen(false);
    }, 240);
  };

  useEffect(() => {
    const onFooterHover = (e: Event) => {
      const hovered = Boolean((e as CustomEvent<boolean>).detail);
      setHiddenByFooter(hovered);
    };
    const onSectionGlide = () => {
      glideHideUntilRef.current = Date.now() + 950;
      setHiddenOnScroll(true);
    };
    window.addEventListener("sym_footer_hover", onFooterHover);
    window.addEventListener("sym_section_glide", onSectionGlide);
    return () => {
      window.removeEventListener("sym_footer_hover", onFooterHover);
      window.removeEventListener("sym_section_glide", onSectionGlide);
    };
  }, []);

  // Studio owners only: check Firestore (cached / quota-safe) for pending new orders
  useEffect(() => {
    if (!isOwner || !user) {
      setPendingOrdersCount(0);
      return;
    }

    let cancelled = false;
    const syncPendingOrders = async () => {
      try {
        const { fetchAllOrders, countPendingOrders } = await import("../lib/orderService");
        const list = await fetchAllOrders(false);
        if (!cancelled) {
          setPendingOrdersCount(countPendingOrders(list));
        }
      } catch {
        // Silent fail on transient network/quota errors
      }
    };

    void syncPendingOrders();
    const handleOrdersUpdated = () => void syncPendingOrders();
    const handleFocus = () => {
      if (document.visibilityState === "visible") void syncPendingOrders();
    };

    window.addEventListener(STUDIO_ORDERS_UPDATED_EVENT, handleOrdersUpdated);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleFocus);

    return () => {
      cancelled = true;
      window.removeEventListener(STUDIO_ORDERS_UPDATED_EVENT, handleOrdersUpdated);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleFocus);
    };
  }, [isOwner, user?.uid]);

  const isHidden = (hiddenByFooter || hiddenOnScroll) && !isMenuOpen && !isHeaderFocused;

  // Keep global CSS variable synced with header visibility so sections fill top: 0 seamlessly when minimized
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const applyOffset = () => {
      const isMobileViewport = window.innerWidth < 640;
      const basePx = isMobileViewport ? 56 : 64;
      const offsetPx = isHidden || isStudioRoute ? 0 : basePx + (showTopOffset ? 28 : 0);
      document.documentElement.style.setProperty("--sym-header-offset", `${offsetPx}px`);
      document.documentElement.dataset.headerHidden = isHidden ? "true" : "false";
    };
    applyOffset();
    window.addEventListener("resize", applyOffset);
    return () => window.removeEventListener("resize", applyOffset);
  }, [isHidden, isStudioRoute, showTopOffset]);

  return (
    <motion.header
      initial={isOptimizedMode ? false : { y: -10, opacity: 0 }}
      animate={
        !animationsReady && !isOptimizedMode
          ? { y: -10, opacity: 0 }
          : { y: isHidden ? "-100%" : 0, opacity: isHidden ? 0 : 1 }
      }
      transition={
        !animationsReady && !isOptimizedMode
          ? { duration: 0 }
          : { duration: isOptimizedMode ? 0.12 : 0.26, ease: EASE_EDITORIAL }
      }
      onFocus={() => setIsHeaderFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsHeaderFocused(false);
        }
      }}
      className={`fixed ${showTopOffset ? "top-7" : "top-0"} left-0 w-full ${
        isMenuOpen ? "z-[65]" : "z-50"
      } h-14 sm:h-16 transition-colors duration-200 select-none ${
        isHidden ? "pointer-events-none" : ""
      } ${
        isMenuOpen
          ? "bg-brand-bg border-b border-brand-text/20"
          : scrolled
            ? "bg-brand-bg/92 backdrop-blur-md border-b border-brand-text/15"
            : "bg-transparent"
      }`}
    >
      <div className="w-full h-full px-2.5 sm:px-4 lg:px-5 xl:px-6 grid grid-cols-[1fr_auto_1fr] md:flex md:items-center md:justify-between items-center gap-2 sm:gap-3">
        {/* Brand Lockup with Logo (Center on mobile, Left on PC) */}
        <Link
          to="/"
          aria-label="SYMBOLIC Muslims homepage"
          className="group order-2 md:order-1 inline-flex items-center gap-1.5 sm:gap-2 shrink-0 justify-self-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ff4500]"
        >
          <motion.img
            src="/Logo_NoName.webp"
            alt="SYMBOLIC logo"
            referrerPolicy="no-referrer"
            decoding="async"
            whileHover={isOptimizedMode ? undefined : { scale: 1.06, rotate: -2 }}
            transition={{ type: "spring", stiffness: 420, damping: 24 }}
            className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0"
          />
          <span className="inline-flex flex-col leading-none">
            <span className="font-display font-extrabold tracking-[-0.03em] uppercase text-brand-text text-lg sm:text-xl md:text-[22px] leading-[0.8] group-hover:text-brand-accent-ink transition-colors duration-200">
              SYMBOLIC
            </span>
            <span className="self-end font-sans font-semibold italic tracking-[0.06em] uppercase text-brand-accent-ink text-[8.5px] sm:text-[9.5px] leading-[0.9] mt-[2px]">
              Muslims
            </span>
          </span>
        </Link>

        {/* Controls: Split Left/Right on mobile, grouped Right on PC */}
        <div className="contents md:flex md:items-center md:gap-2 md:order-2">
          {/* Three-Line Menu Button + Desktop Floating Tooltip Anchor */}
          <div
            ref={menuContainerRef}
            onMouseEnter={handleMenuHoverEnter}
            onMouseLeave={handleMenuHoverLeave}
            className="order-1 md:order-1 md:relative flex items-center justify-start"
          >
            <motion.button
              ref={menuButtonRef}
              type="button"
              whileHover={isOptimizedMode ? undefined : { scale: 1.05 }}
              whileTap={isOptimizedMode ? undefined : { scale: 0.94 }}
              transition={{ duration: 0.14, ease: EASE_EDITORIAL }}
              onClick={() => {
                soundManager.playClick(0.08);
                if (isMenuOpen && !isPinnedOpenRef.current) {
                  isPinnedOpenRef.current = true;
                } else {
                  const next = !isMenuOpen;
                  isPinnedOpenRef.current = next;
                  setIsMenuOpen(next);
                }
              }}
              aria-expanded={isMenuOpen}
              aria-controls="site-nav-menu"
              aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="relative h-8 w-8 sm:h-9 sm:w-9 -ml-1 md:ml-0 inline-flex items-center justify-center text-brand-text hover:text-brand-accent-ink transition-colors cursor-pointer shrink-0"
            >
              {isMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </motion.button>

            {/* Desktop Floating Tooltip Panel (md+ anchored directly under Menu button) */}
            <AnimatePresence>
              {isMenuOpen && (
                <motion.nav
                  ref={menuPanelRef}
                  aria-label="Primary navigation"
                  role="dialog"
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: isOptimizedMode ? 0 : 0.18, ease: EASE_EDITORIAL }}
                  className="hidden md:block absolute top-full left-1/2 -translate-x-1/2 mt-3 w-[290px] lg:w-[320px] bg-brand-bg/95 backdrop-blur-md border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)] z-[70] origin-top"
                >
                  {/* Tooltip pointer arrow */}
                  <span
                    aria-hidden="true"
                    className="absolute -top-[7px] left-1/2 -translate-x-1/2 w-3 h-3 bg-brand-bg border-t-2 border-l-2 border-brand-text rotate-45"
                  />

                  <div className="relative px-4 pt-3 pb-2 border-b border-brand-text/20 flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-brand-text/70">
                      Navigation
                    </span>
                    <span className="w-2 h-2 bg-brand-accent-ink" aria-hidden="true" />
                  </div>

                  <div className="relative px-4 py-2 flex flex-col divide-y divide-brand-text/15">
                    {NAV_LINKS.map((item, idx) => {
                      const active = item.match(location.pathname);
                      return (
                        <motion.div
                          key={item.path}
                          initial={isOptimizedMode ? false : { opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{
                            duration: isOptimizedMode ? 0 : 0.18,
                            delay: isOptimizedMode ? 0 : idx * 0.025,
                            ease: EASE_EDITORIAL,
                          }}
                        >
                          <Link
                            to={item.path}
                            onMouseEnter={() => soundManager.playHover(0.024)}
                            onClick={() => {
                              soundManager.playClick(0.09);
                              isPinnedOpenRef.current = false;
                              setIsMenuOpen(false);
                            }}
                            className={`py-2.5 text-base font-semibold tracking-tight uppercase transition-all duration-150 hover:translate-x-1 sym-editorial-link ${
                              active ? "text-brand-accent-ink" : "text-brand-text hover:text-brand-accent-ink"
                            }`}
                          >
                            {item.label}
                          </Link>
                        </motion.div>
                      );
                    })}

                    {onWishlistClick && (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.1);
                          isPinnedOpenRef.current = false;
                          setIsMenuOpen(false);
                          onWishlistClick();
                        }}
                        className="py-2.5 flex items-center justify-between text-left text-xs font-semibold uppercase tracking-[0.1em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Bookmark size={13} aria-hidden="true" className={wishlistCount > 0 ? "text-brand-accent-ink fill-brand-accent-ink" : ""} />
                          <span>Saved Artifacts</span>
                        </span>
                        {wishlistCount > 0 && (
                          <span className="font-mono text-xs font-bold tabular-nums text-brand-accent-ink">
                            {wishlistCount}
                          </span>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playThemeSwitch(!isDark);
                        toggleTheme();
                      }}
                      aria-pressed={isDark}
                      className="py-2.5 flex items-center justify-between text-left text-xs font-semibold uppercase tracking-[0.1em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        {isDark ? <Sun size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}
                        <span>Appearance</span>
                      </span>
                      <span className="font-mono text-[11px] font-bold text-brand-accent-ink">
                        {isDark ? "Dark" : "Light"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleMute}
                      aria-pressed={!isSoundMuted}
                      className="py-2.5 flex items-center justify-between text-left text-xs font-semibold uppercase tracking-[0.1em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        {isSoundMuted ? <VolumeX size={13} aria-hidden="true" /> : <Volume2 size={13} aria-hidden="true" />}
                        <span>Audio Synth</span>
                      </span>
                      <span className="font-mono text-[11px] font-bold text-brand-accent-ink">
                        {isSoundMuted ? "Muted" : "On"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.12);
                        isPinnedOpenRef.current = false;
                        setIsMenuOpen(false);
                        onAuthClick();
                      }}
                      className="py-2.5 text-left text-xs font-semibold uppercase tracking-[0.1em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
                    >
                      {user ? userProfile?.displayName || "Account" : "Sign In"}
                    </button>

                    {isOwner && onOwnerClick && (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.12);
                          isPinnedOpenRef.current = false;
                          setIsMenuOpen(false);
                          onOwnerClick();
                        }}
                        className="py-2.5 flex items-center justify-between text-left text-xs font-semibold uppercase tracking-[0.1em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
                      >
                        <span>Studio</span>
                        {pendingOrdersCount > 0 && (
                          <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 bg-brand-accent-ink text-white text-[11px] font-bold tabular-nums leading-none">
                            {pendingOrdersCount}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                </motion.nav>
              )}
            </AnimatePresence>
          </div>

          {/* Right Utility Controls: Audio Toggle, Theme Toggle, Saved Wishlist, Cart */}
          <div className="order-3 md:order-2 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isSoundMuted ? "Unmute sound effects" : "Mute sound effects"}
              title={isSoundMuted ? "Unmute sound effects" : "Mute sound effects"}
              aria-pressed={!isSoundMuted}
              className="hidden sm:inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center border border-brand-text/25 bg-brand-surface hover:border-brand-text hover:text-brand-accent-ink text-brand-text transition-colors cursor-pointer shrink-0"
            >
              {isSoundMuted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
            </button>

            <button
              type="button"
              onClick={() => {
                soundManager.playThemeSwitch(!isDark);
                toggleTheme();
              }}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
              aria-pressed={isDark}
              className="hidden sm:inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center border border-brand-text/25 bg-brand-surface hover:border-brand-text hover:text-brand-accent-ink text-brand-text transition-colors cursor-pointer shrink-0"
            >
              {isDark ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
            </button>

            {onWishlistClick && (
              <button
                type="button"
                onClick={() => {
                  soundManager.playClick(0.1);
                  onWishlistClick();
                }}
                aria-label={`Open saved artifacts, ${wishlistCount} ${wishlistCount === 1 ? "item" : "items"}`}
                title="Saved Artifacts"
                className="relative h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 inline-flex items-center justify-center gap-1.5 border border-brand-text/25 bg-brand-surface hover:border-brand-text hover:text-brand-accent-ink text-brand-text transition-colors cursor-pointer shrink-0"
              >
                <Bookmark
                  size={13}
                  aria-hidden="true"
                  className={wishlistCount > 0 ? "text-brand-accent-ink fill-brand-accent-ink" : ""}
                />
                {wishlistCount > 0 && (
                  <span className="font-mono font-bold tabular-nums text-[10px] leading-none">
                    {wishlistCount}
                  </span>
                )}
              </button>
            )}

            {isOwner && onOwnerClick && (
              <div
                className={`shrink-0 ${
                  pendingOrdersCount > 0 && !isOptimizedMode && !prefersReducedMotion
                    ? "sym-studio-jitter"
                    : ""
                }`}
              >
                <motion.button
                  type="button"
                  whileHover={isOptimizedMode ? undefined : { y: -1 }}
                  whileTap={isOptimizedMode ? undefined : { scale: 0.96 }}
                  transition={{ duration: 0.14, ease: EASE_EDITORIAL }}
                  onClick={() => {
                    soundManager.playClick(0.12);
                    onOwnerClick();
                  }}
                  title={
                    pendingOrdersCount > 0
                      ? `Open Studio — ${pendingOrdersCount} new ${pendingOrdersCount === 1 ? "order" : "orders"}`
                      : "Open Studio"
                  }
                  aria-label={
                    pendingOrdersCount > 0
                      ? `Open Studio, ${pendingOrdersCount} new ${pendingOrdersCount === 1 ? "order" : "orders"}`
                      : "Open Studio"
                  }
                  className={`relative h-8 w-8 sm:h-9 sm:w-auto sm:px-3 inline-flex items-center justify-center gap-1.5 border text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    pendingOrdersCount > 0
                      ? "border-brand-accent-ink bg-brand-surface text-brand-text hover:bg-brand-accent-ink hover:text-white"
                      : "border-brand-text/25 bg-brand-surface hover:border-brand-text hover:text-brand-accent-ink text-brand-text"
                  }`}
                >
                  <Layers size={13} aria-hidden="true" className="shrink-0" />
                  <span className="hidden sm:inline">Studio</span>
                  {pendingOrdersCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-brand-accent-ink ring-2 ring-brand-bg pointer-events-none"
                    />
                  )}
                </motion.button>
              </div>
            )}

            <motion.button
              type="button"
              whileHover={isOptimizedMode ? undefined : { y: -1 }}
              whileTap={isOptimizedMode ? undefined : { scale: 0.96 }}
              transition={{ duration: 0.14, ease: EASE_EDITORIAL }}
              onClick={() => {
                soundManager.playClick(0.14);
                onCartClick();
              }}
              className="h-8 sm:h-9 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 text-[11px] font-semibold uppercase tracking-[0.08em] bg-brand-text text-brand-bg hover:bg-brand-accent-ink hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Open Shopping Cart"
              aria-label={`Open shopping cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
            >
              <ShoppingBag size={13} aria-hidden="true" className="shrink-0" />
              <span className="hidden sm:inline">Cart</span>
              <AnimatePresence mode="popLayout" initial={false}>
                {cartCount > 0 && (
                  <motion.span
                    key={cartCount}
                    initial={isOptimizedMode ? false : { scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={isOptimizedMode ? undefined : { scale: 0.6, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 500, damping: 24 }}
                    className="font-bold tabular-nums text-[10px] leading-none inline-block"
                  >
                    {cartCount}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation Drawer (< md only; PC uses anchored tooltip panel above) */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.nav
            id="site-nav-menu"
            aria-label="Primary navigation"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: isOptimizedMode ? 0 : 0.22, ease: EASE_EDITORIAL }}
            className="md:hidden w-full bg-brand-bg border-b-2 border-brand-text shadow-[0_6px_0px_var(--color-ink)]"
          >
            <div className="max-w-md px-3 sm:px-4 lg:px-5 xl:px-6 py-4 flex flex-col divide-y divide-brand-text/15">
              {NAV_LINKS.map((item, idx) => {
                const active = item.match(location.pathname);
                return (
                  <motion.div
                    key={item.path}
                    initial={isOptimizedMode ? false : { opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      duration: isOptimizedMode ? 0 : 0.24,
                      delay: isOptimizedMode ? 0 : idx * 0.04,
                      ease: EASE_EDITORIAL,
                    }}
                  >
                    <Link
                      ref={idx === 0 ? firstMenuLinkRef : undefined}
                      to={item.path}
                      onClick={() => setIsMenuOpen(false)}
                      className={`py-3.5 text-lg font-semibold tracking-tight uppercase transition-all duration-150 hover:translate-x-1 sym-editorial-link ${
                        active ? "text-brand-accent-ink" : "text-brand-text hover:text-brand-accent-ink"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </motion.div>
                );
              })}

              {onWishlistClick && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.1);
                    setIsMenuOpen(false);
                    onWishlistClick();
                  }}
                  className="py-3.5 flex items-center justify-between text-left text-sm font-medium uppercase tracking-[0.08em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bookmark size={14} aria-hidden="true" className={wishlistCount > 0 ? "text-brand-accent-ink fill-brand-accent-ink" : ""} />
                    <span>Saved Artifacts</span>
                  </span>
                  {wishlistCount > 0 && (
                    <span className="font-mono text-xs font-bold tabular-nums text-brand-accent-ink">
                      {wishlistCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  soundManager.playThemeSwitch(!isDark);
                  toggleTheme();
                }}
                aria-pressed={isDark}
                className="py-3.5 flex items-center justify-between text-left text-sm font-medium uppercase tracking-[0.08em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  {isDark ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
                  <span>Appearance</span>
                </span>
                <span className="font-mono text-xs font-bold text-brand-accent-ink">
                  {isDark ? "Dark" : "Light"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-pressed={!isSoundMuted}
                className="py-3.5 flex items-center justify-between text-left text-sm font-medium uppercase tracking-[0.08em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  {isSoundMuted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                  <span>Audio Synth</span>
                </span>
                <span className="font-mono text-xs font-bold text-brand-accent-ink">
                  {isSoundMuted ? "Muted" : "On"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundManager.playClick(0.12);
                  setIsMenuOpen(false);
                  onAuthClick();
                }}
                className="py-3.5 text-left text-sm font-medium uppercase tracking-[0.08em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
              >
                {user ? userProfile?.displayName || "Account" : "Sign In"}
              </button>

              {isOwner && onOwnerClick && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.12);
                    setIsMenuOpen(false);
                    onOwnerClick();
                  }}
                  className="py-3.5 flex items-center justify-between text-left text-sm font-medium uppercase tracking-[0.08em] text-brand-text/85 hover:text-brand-accent-ink transition-colors cursor-pointer"
                >
                  <span>Studio</span>
                  {pendingOrdersCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 bg-brand-accent-ink text-white text-[11px] font-bold tabular-nums leading-none">
                      {pendingOrdersCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
