import { useEffect, useRef, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, Instagram, MessageCircle } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useAuth } from "../lib/AuthContext";
import { Category } from "../types";
import { BUSINESS_DETAILS } from "../data/legalInfo";
import { openCookiePreferences } from "../lib/consentService";
import { usePerformanceMode } from "../lib/performanceMode";
import { soundManager } from "../lib/soundEffects";

interface FooterProps {
  categories?: Category[];
  onCategoryClick?: (id: string | null) => void;
  onOwnerClick?: () => void;
  onCartClick?: () => void;
}

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;
const CORNER_OFFSET = 10;
const HOVER_SCALE = 0.68;
const LERP_FACTOR = 0.12;
const SETTLE_EPS = 0.15;

const hasVerifiedEmail = (email: string) =>
  email.includes("@") && !email.trim().startsWith("[");

function getRestDiameter(viewportWidth: number): number {
  if (viewportWidth >= 1280) return 208; // xl:w-52
  if (viewportWidth >= 1024) return 176; // lg:w-44
  if (viewportWidth >= 768) return 144; // md:w-36
  if (viewportWidth >= 640) return 128; // sm:w-32
  return 96; // w-24
}

export default function Footer({ onCategoryClick, onOwnerClick, onCartClick }: FooterProps) {
  const { isOwner } = useAuth();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const { isOptimizedMode } = usePerformanceMode();
  const skipMotion = Boolean(prefersReducedMotion || isOptimizedMode);

  const footerRef = useRef<HTMLElement>(null);
  const circleRef = useRef<HTMLDivElement>(null);
  const darkOverlayRef = useRef<HTMLDivElement>(null);

  const animRef = useRef<{
    cx: number;
    cy: number;
    cr: number;
    tx: number;
    ty: number;
    tr: number;
    hovered: boolean;
    initialized: boolean;
    rafId: number | null;
  }>({
    cx: 0,
    cy: 0,
    cr: 104,
    tx: 0,
    ty: 0,
    tr: 104,
    hovered: false,
    initialized: false,
    rafId: null,
  });

  // Shared hover key keeps white base & black clipped overlay pixel-aligned on link hover
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const emitFooterHover = useCallback((hovered: boolean) => {
    window.dispatchEvent(new CustomEvent<boolean>("sym_footer_hover", { detail: hovered }));
  }, []);

  const applyCircleVisuals = useCallback((cx: number, cy: number, cr: number) => {
    if (circleRef.current) {
      const size = cr * 2;
      circleRef.current.style.width = `${size}px`;
      circleRef.current.style.height = `${size}px`;
      circleRef.current.style.transform = `translate3d(${(cx - cr).toFixed(2)}px, ${(cy - cr).toFixed(2)}px, 0)`;
    }
    if (darkOverlayRef.current) {
      darkOverlayRef.current.style.clipPath = `circle(${cr.toFixed(2)}px at ${cx.toFixed(2)}px ${cy.toFixed(2)}px)`;
    }
  }, []);

  const getRestState = useCallback(() => {
    const el = footerRef.current;
    const width = el ? el.clientWidth : window.innerWidth;
    const restR = getRestDiameter(window.innerWidth) / 2;
    return {
      x: width - CORNER_OFFSET - restR,
      y: CORNER_OFFSET + restR,
      r: restR,
    };
  }, []);

  const stepLerp = useCallback(() => {
    const s = animRef.current;
    const dx = s.tx - s.cx;
    const dy = s.ty - s.cy;
    const dr = s.tr - s.cr;

    if (
      Math.abs(dx) < SETTLE_EPS &&
      Math.abs(dy) < SETTLE_EPS &&
      Math.abs(dr) < SETTLE_EPS
    ) {
      s.cx = s.tx;
      s.cy = s.ty;
      s.cr = s.tr;
      applyCircleVisuals(s.cx, s.cy, s.cr);
      s.rafId = null;
      return;
    }

    s.cx += dx * LERP_FACTOR;
    s.cy += dy * LERP_FACTOR;
    s.cr += dr * LERP_FACTOR;
    applyCircleVisuals(s.cx, s.cy, s.cr);
    s.rafId = requestAnimationFrame(stepLerp);
  }, [applyCircleVisuals]);

  const scheduleLerp = useCallback(() => {
    const s = animRef.current;
    if (s.rafId === null) {
      s.rafId = requestAnimationFrame(stepLerp);
    }
  }, [stepLerp]);

  useEffect(() => {
    const syncRest = () => {
      const rest = getRestState();
      const s = animRef.current;
      if (!s.initialized) {
        s.cx = rest.x;
        s.cy = rest.y;
        s.cr = rest.r;
        s.tx = rest.x;
        s.ty = rest.y;
        s.tr = rest.r;
        s.initialized = true;
        applyCircleVisuals(s.cx, s.cy, s.cr);
      } else if (!s.hovered) {
        s.tx = rest.x;
        s.ty = rest.y;
        s.tr = rest.r;
        scheduleLerp();
      } else {
        s.tr = rest.r * HOVER_SCALE;
        scheduleLerp();
      }
    };

    syncRest();
    window.addEventListener("resize", syncRest);
    const el = footerRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(syncRest);
      ro.observe(el);
    }

    return () => {
      window.removeEventListener("resize", syncRest);
      if (ro) ro.disconnect();
      if (animRef.current.rafId !== null) {
        cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = null;
      }
      // Ensure header always returns if user navigates away while hovering footer
      emitFooterHover(false);
    };
  }, [getRestState, applyCircleVisuals, scheduleLerp, emitFooterHover]);

  const handlePointerEnter = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch") return;
      const el = footerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const rest = getRestState();
      const s = animRef.current;
      s.hovered = true;
      s.tx = e.clientX - rect.left;
      s.ty = e.clientY - rect.top;
      s.tr = rest.r * HOVER_SCALE;
      emitFooterHover(true);
      scheduleLerp();
    },
    [getRestState, emitFooterHover, scheduleLerp]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch") return;
      const el = footerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const rest = getRestState();
      const s = animRef.current;
      if (!s.hovered) {
        s.hovered = true;
        emitFooterHover(true);
      }
      s.tx = e.clientX - rect.left;
      s.ty = e.clientY - rect.top;
      s.tr = rest.r * HOVER_SCALE;
      scheduleLerp();
    },
    [getRestState, emitFooterHover, scheduleLerp]
  );

  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch") return;
      const rest = getRestState();
      const s = animRef.current;
      s.hovered = false;
      s.tx = rest.x;
      s.ty = rest.y;
      s.tr = rest.r;
      setHoveredKey(null);
      emitFooterHover(false);
      scheduleLerp();
    },
    [getRestState, emitFooterHover, scheduleLerp]
  );

  const handleRouteClick = (path: string, catId: string | null) => {
    soundManager.playClick(0.08);
    emitFooterHover(false);
    if (onCategoryClick) onCategoryClick(catId);
    navigate(path);
  };

  const verifiedEmail = hasVerifiedEmail(BUSINESS_DETAILS.supportEmail)
    ? BUSINESS_DETAILS.supportEmail.trim()
    : null;

  const revealInitial = skipMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 };
  const revealVisible = { opacity: 1, y: 0 };

  const renderFooterContent = (isDark: boolean) => {
    const textMain = isDark ? "text-black" : "text-white";
    const textSoft = isDark ? "text-black/80" : "text-white/80";
    const textMuted = isDark ? "text-black/75" : "text-white/75";
    const textIndex = isDark ? "text-black/60" : "text-white/60";
    const divider = isDark ? "border-black/25" : "border-white/25";
    const svgFill = isDark ? "#000000" : "#FFFFFF";

    const linkClasses = (key: string, extra = "") =>
      `inline-flex items-center gap-1.5 py-0.5 transition-all duration-200 underline-offset-4 decoration-2 focus-visible:outline-white ${
        hoveredKey === key ? "underline translate-x-1" : ""
      } ${extra}`;

    const navItemProps = (key: string) =>
      isDark
        ? {}
        : {
            onMouseEnter: () => {
              setHoveredKey(key);
              soundManager.playHover(0.022);
            },
            onMouseLeave: () => setHoveredKey((prev) => (prev === key ? null : prev)),
          };

    const renderLinkItem = (
      key: string,
      label: string,
      to: string,
      catId: string | null,
      extra = ""
    ) => {
      if (isDark) {
        return <span className={linkClasses(key, extra)}>{label}</span>;
      }
      return (
        <Link
          to={to}
          onClick={() => handleRouteClick(to, catId)}
          className={linkClasses(key, extra)}
          {...navItemProps(key)}
        >
          <span>{label}</span>
        </Link>
      );
    };

    const renderActionItem = (
      key: string,
      label: string,
      onClick: () => void,
      extra = ""
    ) => {
      if (isDark) {
        return <span className={linkClasses(key, extra)}>{label}</span>;
      }
      return (
        <button
          type="button"
          onClick={() => {
            soundManager.playClick(0.08);
            onClick();
          }}
          className={`${linkClasses(key, extra)} text-left cursor-none`}
          {...navItemProps(key)}
        >
          <span>{label}</span>
        </button>
      );
    };

    return (
      <div className="w-full">
        {/* Top editorial grid & copyright row */}
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-14 sm:pt-16 lg:pt-20">
          {/* Four-Column Information Layout */}
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 sm:gap-8 lg:gap-12 sm:pr-36 md:pr-44 lg:pr-52 xl:pr-60 pb-12 sm:pb-14 border-b ${divider}`}
          >
            {/* Column 01 — Navigation */}
            <motion.div
              initial={isDark ? false : revealInitial}
              whileInView={isDark ? undefined : revealVisible}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: skipMotion ? 0 : 0.5, ease: EASE_EDITORIAL }}
            >
              <h3 className={`flex items-baseline gap-2.5 text-[11px] font-bold uppercase tracking-[0.14em] ${textMuted} mb-5`}>
                <span className={`tabular-nums ${textIndex}`}>01</span>
                <span>Navigation</span>
              </h3>
              <ul className={`space-y-2.5 text-sm sm:text-[15px] font-medium ${textMain}`}>
                <li>{renderLinkItem("nav-home", "Home", "/", null)}</li>
                <li>{renderLinkItem("nav-collection", "Collection", "/artifacts", null)}</li>
                <li>{renderLinkItem("nav-about", "About", "/about", "about")}</li>
                <li>{renderLinkItem("nav-manifesto", "Manifesto", "/manifesto", "manifesto")}</li>
                {onCartClick && (
                  <li>
                    {renderActionItem("nav-cart", "Shopping Cart", () => {
                      emitFooterHover(false);
                      onCartClick();
                    })}
                  </li>
                )}
                {isOwner && onOwnerClick && (
                  <li>
                    {renderActionItem("nav-studio", "Studio Manager", () => {
                      emitFooterHover(false);
                      onOwnerClick();
                    })}
                  </li>
                )}
              </ul>
            </motion.div>

            {/* Column 02 — Contact */}
            <motion.div
              id={isDark ? undefined : "footer-contact"}
              initial={isDark ? false : revealInitial}
              whileInView={isDark ? undefined : revealVisible}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: skipMotion ? 0 : 0.5, delay: skipMotion ? 0 : 0.06, ease: EASE_EDITORIAL }}
            >
              <h3 className={`flex items-baseline gap-2.5 text-[11px] font-bold uppercase tracking-[0.14em] ${textMuted} mb-5`}>
                <span className={`tabular-nums ${textIndex}`}>02</span>
                <span>Contact</span>
              </h3>
              <div className={`space-y-3 text-sm sm:text-[15px] font-medium ${textMain}`}>
                {verifiedEmail && (
                  <p>
                    {isDark ? (
                      <span
                        className={`inline-flex items-center gap-1.5 py-0.5 underline-offset-4 decoration-2 ${
                          hoveredKey === "contact-email" ? "underline" : ""
                        }`}
                      >
                        {verifiedEmail}
                      </span>
                    ) : (
                      <a
                        href={`mailto:${verifiedEmail}`}
                        className={`inline-flex items-center gap-1.5 py-0.5 transition-all duration-200 underline-offset-4 decoration-2 focus-visible:outline-white ${
                          hoveredKey === "contact-email" ? "underline" : ""
                        }`}
                        {...navItemProps("contact-email")}
                      >
                        {verifiedEmail}
                      </a>
                    )}
                  </p>
                )}
                <p>
                  {isDark ? (
                    <span
                      className={`inline-flex items-center gap-1.5 py-0.5 tabular-nums underline-offset-4 decoration-2 ${
                        hoveredKey === "contact-phone" ? "underline" : ""
                      }`}
                    >
                      <span>{BUSINESS_DETAILS.whatsappDisplay}</span>
                      <ArrowUpRight size={14} className={textSoft} aria-hidden="true" />
                    </span>
                  ) : (
                    <a
                      href={BUSINESS_DETAILS.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 py-0.5 tabular-nums transition-all duration-200 underline-offset-4 decoration-2 focus-visible:outline-white ${
                        hoveredKey === "contact-phone" ? "underline" : ""
                      }`}
                      {...navItemProps("contact-phone")}
                    >
                      <span>{BUSINESS_DETAILS.whatsappDisplay}</span>
                      <ArrowUpRight size={14} className={textSoft} aria-hidden="true" />
                    </a>
                  )}
                </p>
                <div className={`pt-1 space-y-1 text-xs sm:text-[13px] leading-relaxed font-medium ${textSoft}`}>
                  <p>{BUSINESS_DETAILS.cityCountry}</p>
                  <p>{BUSINESS_DETAILS.parentInitiative}</p>
                  <p>{BUSINESS_DETAILS.currency}</p>
                </div>
              </div>
            </motion.div>

            {/* Column 03 — Social */}
            <motion.div
              initial={isDark ? false : revealInitial}
              whileInView={isDark ? undefined : revealVisible}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: skipMotion ? 0 : 0.5, delay: skipMotion ? 0 : 0.12, ease: EASE_EDITORIAL }}
            >
              <h3 className={`flex items-baseline gap-2.5 text-[11px] font-bold uppercase tracking-[0.14em] ${textMuted} mb-5`}>
                <span className={`tabular-nums ${textIndex}`}>03</span>
                <span>Social</span>
              </h3>
              <ul className={`space-y-4 text-sm sm:text-[15px] font-medium ${textMain}`}>
                <li>
                  {isDark ? (
                    <span className="inline-flex flex-col gap-0.5 py-0.5">
                      <span
                        className={`inline-flex items-center gap-2 underline-offset-4 decoration-2 ${
                          hoveredKey === "social-ig" ? "underline" : ""
                        }`}
                      >
                        <Instagram size={15} className={textMain} aria-hidden="true" />
                        <span>Instagram</span>
                        <ArrowUpRight
                          size={14}
                          className={`${textSoft} transition-transform duration-200 ${
                            hoveredKey === "social-ig" ? "translate-x-0.5 -translate-y-0.5" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <span className={`text-xs ${textSoft}`}>
                        {BUSINESS_DETAILS.instagramHandle}
                      </span>
                    </span>
                  ) : (
                    <a
                      href={BUSINESS_DETAILS.instagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-col gap-0.5 py-0.5 transition-all duration-200 focus-visible:outline-white"
                      {...navItemProps("social-ig")}
                    >
                      <span
                        className={`inline-flex items-center gap-2 underline-offset-4 decoration-2 ${
                          hoveredKey === "social-ig" ? "underline" : ""
                        }`}
                      >
                        <Instagram size={15} className={textMain} aria-hidden="true" />
                        <span>Instagram</span>
                        <ArrowUpRight
                          size={14}
                          className={`${textSoft} transition-transform duration-200 ${
                            hoveredKey === "social-ig" ? "translate-x-0.5 -translate-y-0.5 text-white" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <span className={`text-xs ${textSoft} transition-colors`}>
                        {BUSINESS_DETAILS.instagramHandle}
                      </span>
                    </a>
                  )}
                </li>
                <li>
                  {isDark ? (
                    <span className="inline-flex flex-col gap-0.5 py-0.5">
                      <span
                        className={`inline-flex items-center gap-2 underline-offset-4 decoration-2 ${
                          hoveredKey === "social-wa" ? "underline" : ""
                        }`}
                      >
                        <MessageCircle size={15} className={textMain} aria-hidden="true" />
                        <span>WhatsApp</span>
                        <ArrowUpRight
                          size={14}
                          className={`${textSoft} transition-transform duration-200 ${
                            hoveredKey === "social-wa" ? "translate-x-0.5 -translate-y-0.5" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <span className={`text-xs ${textSoft}`}>
                        Direct studio inquiries &amp; orders
                      </span>
                    </span>
                  ) : (
                    <a
                      href={BUSINESS_DETAILS.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-col gap-0.5 py-0.5 transition-all duration-200 focus-visible:outline-white"
                      {...navItemProps("social-wa")}
                    >
                      <span
                        className={`inline-flex items-center gap-2 underline-offset-4 decoration-2 ${
                          hoveredKey === "social-wa" ? "underline" : ""
                        }`}
                      >
                        <MessageCircle size={15} className={textMain} aria-hidden="true" />
                        <span>WhatsApp</span>
                        <ArrowUpRight
                          size={14}
                          className={`${textSoft} transition-transform duration-200 ${
                            hoveredKey === "social-wa" ? "translate-x-0.5 -translate-y-0.5 text-white" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <span className={`text-xs ${textSoft} transition-colors`}>
                        Direct studio inquiries &amp; orders
                      </span>
                    </a>
                  )}
                </li>
              </ul>
            </motion.div>

            {/* Column 04 — Legal */}
            <motion.div
              initial={isDark ? false : revealInitial}
              whileInView={isDark ? undefined : revealVisible}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: skipMotion ? 0 : 0.5, delay: skipMotion ? 0 : 0.18, ease: EASE_EDITORIAL }}
            >
              <h3 className={`flex items-baseline gap-2.5 text-[11px] font-bold uppercase tracking-[0.14em] ${textMuted} mb-5`}>
                <span className={`tabular-nums ${textIndex}`}>04</span>
                <span>Legal</span>
              </h3>
              {isDark ? (
                <ul className={`space-y-2.5 text-sm sm:text-[15px] font-medium ${textMain}`}>
                  <li>{renderLinkItem("legal-privacy", "Privacy Policy", "/privacy-policy", null)}</li>
                  <li>{renderLinkItem("legal-terms", "Terms & Conditions", "/terms-and-conditions", null)}</li>
                  <li>{renderLinkItem("legal-cookie", "Cookie Policy", "/cookie-policy", null)}</li>
                  <li>{renderLinkItem("legal-refund", "Refund & Return Form", "/refund-policy", null, "font-semibold")}</li>
                  <li>{renderActionItem("legal-prefs", "Cookie Preferences", openCookiePreferences)}</li>
                </ul>
              ) : (
                <nav aria-label="Legal links">
                  <ul className={`space-y-2.5 text-sm sm:text-[15px] font-medium ${textMain}`}>
                    <li>{renderLinkItem("legal-privacy", "Privacy Policy", "/privacy-policy", null)}</li>
                    <li>{renderLinkItem("legal-terms", "Terms & Conditions", "/terms-and-conditions", null)}</li>
                    <li>{renderLinkItem("legal-cookie", "Cookie Policy", "/cookie-policy", null)}</li>
                    <li>{renderLinkItem("legal-refund", "Refund & Return Form", "/refund-policy", null, "font-semibold")}</li>
                    <li>{renderActionItem("legal-prefs", "Cookie Preferences", openCookiePreferences)}</li>
                  </ul>
                </nav>
              )}
            </motion.div>
          </div>

          {/* Copyright Row */}
          <motion.div
            initial={isDark ? false : revealInitial}
            whileInView={isDark ? undefined : revealVisible}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              duration: skipMotion ? 0 : 0.55,
              delay: skipMotion ? 0 : 0.08,
              ease: EASE_EDITORIAL,
            }}
            className={`pt-6 pb-8 sm:pt-7 sm:pb-10 flex items-center justify-between gap-4 text-[11px] sm:text-xs font-medium ${isDark ? "text-black/85" : "text-white/85"}`}
          >
            <p>
              &copy; 2026 <span className={`${textMain} font-bold`}>SYMBOLIC Muslims</span>. All original visual works protected.
            </p>
          </motion.div>
        </div>

        {/* Monumental Edge-to-Edge Wordmark */}
        <motion.div
          initial={isDark || skipMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
          whileInView={isDark ? undefined : { opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{
            duration: skipMotion ? 0 : 0.85,
            delay: skipMotion ? 0 : 0.12,
            ease: EASE_EDITORIAL,
          }}
          className="w-full px-0 pt-2 pb-3 sm:pb-5 lg:pb-6 select-none"
        >
          {!isDark && <span className="sr-only">SYMBOLIC Muslims</span>}
          <div className="w-full flex flex-col">
            <svg
              viewBox="0 0 1000 170"
              role="presentation"
              aria-hidden="true"
              className="w-full h-auto block"
              preserveAspectRatio="xMidYMid meet"
            >
              <text
                x="500"
                y="164"
                textAnchor="middle"
                textLength="1008"
                lengthAdjust="spacing"
                fill={svgFill}
                style={{
                  fontFamily: '"Space Grotesk", ui-sans-serif, system-ui, sans-serif',
                  fontSize: "226px",
                  fontWeight: 700,
                }}
              >
                SYMBOLIC
              </text>
            </svg>
            <div className="w-full px-3 sm:px-5 lg:px-6 pt-1 flex items-center justify-end">
              <span className={`font-sans font-bold italic uppercase tracking-[0.14em] ${textMain} text-xs sm:text-sm lg:text-base leading-none`}>
                Muslims
              </span>
            </div>
          </div>
        </motion.div>
      </div>
    );
  };

  return (
    <footer
      ref={footerRef}
      data-site-footer="true"
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative w-full max-w-none overflow-hidden bg-[#ff4500] text-white border-t-2 border-black cursor-none"
    >
      {/* Interactive White Circle: rests top-right, shrinks & lerps smoothly to cursor on hover */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-0">
        <div
          ref={circleRef}
          className="absolute top-0 left-0 rounded-full bg-white will-change-transform"
        />
      </div>

      {/* Base White Foreground Content */}
      <div className="relative z-10 w-full">
        {renderFooterContent(false)}
      </div>

      {/* Black Foreground Clone Clipped Exactly to the White Circle (per-character/sub-pixel inversion) */}
      <div
        ref={darkOverlayRef}
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-20 w-full"
        style={{ clipPath: "circle(0px at 0px 0px)" }}
      >
        {renderFooterContent(true)}
      </div>
    </footer>
  );
}
