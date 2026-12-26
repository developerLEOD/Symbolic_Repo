import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, X, Sliders, ShoppingBag } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAuth } from "../lib/AuthContext";
import { soundManager } from "../lib/soundEffects";
import { useComingSoonCampaignState } from "./ComingSoonRibbon";

const STUDIO_ORDERS_UPDATED_EVENT = "sym_studio_orders_updated";

interface HeaderProps {
  onCartClick: () => void;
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
  cartCount,
  onOwnerClick,
  onAuthClick,
}: HeaderProps) {
  const { user, userProfile, isOwner } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(0);
  const [scrolled, setScrolled] = useState(false);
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
        const next = window.scrollY > 24;
        setScrolled((prev) => (prev === next ? prev : next));
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMenuOpen]);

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

  const formattedCartCount = String(cartCount).padStart(2, "0");

  return (
    <header
      className={`fixed ${showTopOffset ? "top-7" : "top-0"} left-0 w-full z-50 h-14 sm:h-16 transition-[background-color,border-color,box-shadow] duration-200 select-none ${
        scrolled || isMenuOpen
          ? "bg-brand-bg border-b-2 border-brand-text"
          : "bg-brand-bg/92 backdrop-blur-md border-b border-brand-border"
      }`}
    >
      <div className="w-full h-full px-4 sm:px-8 lg:px-12 xl:px-16 flex items-center justify-between gap-4">
        {/* Left: Brand Wordmark */}
        <Link
          to="/"
          aria-label="SYMBOLIC homepage"
          className="group flex items-center gap-2.5 sm:gap-3 shrink-0"
        >
          <div className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 overflow-hidden bg-brand-surface flex items-center justify-center border border-brand-text">
            <img
              src="/Logo_NoName.webp"
              alt="SYMBOLIC logo"
              referrerPolicy="no-referrer"
              decoding="async"
              className="w-full h-full object-contain p-0.5"
            />
          </div>
          <div className="inline-flex flex-col leading-none shrink-0">
            <span className="font-display font-extrabold tracking-[-0.02em] uppercase text-brand-text text-sm sm:text-base leading-none">
              SYMBOLIC
            </span>
            <span className="self-end font-sans font-semibold italic tracking-[0.06em] uppercase text-brand-accent-ink text-[10px] leading-none mt-0.5">
              Muslims
            </span>
          </div>
        </Link>

        {/* Center: Primary Navigation (Desktop) */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7 lg:gap-9 shrink-0">
          {NAV_LINKS.map((item) => {
            const active = item.match(location.pathname);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`relative py-1.5 font-sans text-xs font-semibold uppercase tracking-[0.1em] whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "text-brand-accent-ink"
                    : "text-brand-text/80 hover:text-brand-text"
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-brand-accent-ink"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right: Utility & Cart Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {isOwner && onOwnerClick && (
            <button
              type="button"
              onClick={() => {
                soundManager.playClick(0.12);
                onOwnerClick();
              }}
              className="h-9 sm:h-10 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 text-[11px] font-sans uppercase font-semibold tracking-[0.08em] bg-brand-surface-elevated text-brand-text border border-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={
                pendingOrdersCount > 0
                  ? `Open Studio (${pendingOrdersCount} pending order${pendingOrdersCount === 1 ? "" : "s"})`
                  : "Open Studio Manager"
              }
              aria-label={
                pendingOrdersCount > 0
                  ? `Studio (${pendingOrdersCount} pending orders)`
                  : "Studio"
              }
            >
              <Sliders size={13} aria-hidden="true" className="text-brand-accent-ink shrink-0" />
              <span className="hidden sm:inline">Studio</span>
              {pendingOrdersCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 bg-brand-accent-ink text-white font-mono text-[10px] font-semibold tabular-nums">
                  {pendingOrdersCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.12);
              onAuthClick();
            }}
            className="h-9 sm:h-10 inline-flex items-center justify-center px-2.5 sm:px-3.5 text-[11px] font-sans uppercase font-semibold tracking-[0.08em] bg-transparent text-brand-text border border-brand-border-strong hover:bg-brand-surface transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title={user ? "Account & Orders" : "Sign In"}
            aria-label={user ? "Open customer account and orders" : "Sign in"}
          >
            {user ? (
              <span className="truncate max-w-[84px] sm:max-w-[120px]">
                {userProfile?.displayName || "Account"}
              </span>
            ) : (
              <span>Sign In</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.14);
              onCartClick();
            }}
            className="h-9 sm:h-10 inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 text-[11px] font-sans uppercase font-bold tracking-[0.08em] bg-brand-text text-brand-bg border border-brand-text hover:bg-brand-accent-ink hover:border-brand-accent-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Open Shopping Cart"
            aria-label={`Open shopping cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
          >
            <ShoppingBag size={13} aria-hidden="true" className="shrink-0" />
            <span className="hidden sm:inline">Cart</span>
            <span className="font-mono font-semibold tabular-nums">({formattedCartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.08);
              setIsMenuOpen((prev) => !prev);
            }}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-nav-menu"
            aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="md:hidden h-9 w-9 inline-flex items-center justify-center border border-brand-text bg-brand-surface-elevated text-brand-text cursor-pointer shrink-0"
          >
            {isMenuOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.nav
            id="mobile-nav-menu"
            aria-label="Mobile navigation"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="md:hidden w-full bg-brand-bg border-b-2 border-brand-text shadow-[0_6px_0px_rgba(15,13,10,0.08)]"
          >
            <div className="px-4 py-3 flex flex-col divide-y divide-brand-border">
              {NAV_LINKS.map((item) => {
                const active = item.match(location.pathname);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setIsMenuOpen(false)}
                    className={`py-3 font-display text-lg font-bold tracking-tight uppercase transition-colors ${
                      active ? "text-brand-accent-ink" : "text-brand-text"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
