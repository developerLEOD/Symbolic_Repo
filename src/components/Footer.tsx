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

const hasVerifiedEmail = (email: string) =>
  email.includes("@") && !email.trim().startsWith("[");

export default function Footer({ onCategoryClick, onOwnerClick, onCartClick }: FooterProps) {
  const { isOwner } = useAuth();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const { isOptimizedMode, manualOverride, setManualOverride } = usePerformanceMode();
  const skipMotion = Boolean(prefersReducedMotion || isOptimizedMode);

  const handleRouteClick = (path: string, catId: string | null) => {
    if (onCategoryClick) onCategoryClick(catId);
    navigate(path);
  };

  const verifiedEmail = hasVerifiedEmail(BUSINESS_DETAILS.supportEmail)
    ? BUSINESS_DETAILS.supportEmail.trim()
    : null;

  const revealInitial = skipMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 };
  const revealVisible = { opacity: 1, y: 0 };

  const nextDisplayMode =
    manualOverride === "auto"
      ? isOptimizedMode
        ? "full"
        : "optimized"
      : manualOverride === "optimized"
        ? "full"
        : "auto";
  const displayModeLabel =
    manualOverride === "auto"
      ? isOptimizedMode
        ? "Display: Auto (Lite)"
        : "Display: Full Motion"
      : manualOverride === "optimized"
        ? "Display: Lite Mode"
        : "Display: Full Motion";

  return (
    <footer className="relative w-full max-w-none overflow-hidden bg-[#ff4500] text-white border-t-2 border-black">
      {/* Actual SYMBOLIC Logo Background: Orange Surface + Big White Dot (10px offset from top-right corner) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          initial={skipMotion ? false : { scale: 0.72, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: skipMotion ? 0 : 0.7, ease: EASE_EDITORIAL }}
          className="absolute top-[10px] right-[10px] rounded-full bg-white w-24 h-24 sm:w-32 sm:h-32 md:w-36 md:h-36 lg:w-44 lg:h-44 xl:w-52 xl:h-52"
        />
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 w-full">
        {/* Top editorial grid & legal row */}
        <div className="w-full max-w-[1680px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 pt-14 sm:pt-16 lg:pt-20">
          {/* Three-Column Information Layout */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-10 sm:gap-8 lg:gap-14 sm:pr-36 md:pr-44 lg:pr-52 xl:pr-60 pb-12 sm:pb-14 border-b border-white/25">
            {/* Column 01 — Navigation */}
            <motion.div
              initial={revealInitial}
              whileInView={revealVisible}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: skipMotion ? 0 : 0.5, ease: EASE_EDITORIAL }}
            >
              <h3 className="flex items-baseline gap-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/75 mb-5">
                <span className="tabular-nums text-white/60">01</span>
                <span>Navigation</span>
              </h3>
              <ul className="space-y-2.5 text-sm sm:text-[15px] font-medium text-white">
                <li>
                  <Link
                    to="/"
                    onClick={() => handleRouteClick("/", null)}
                    className="inline-flex items-center gap-1.5 py-0.5 transition-all duration-200 hover:underline underline-offset-4 decoration-2 hover:translate-x-1 focus-visible:outline-white"
                  >
                    <span>Home</span>
                  </Link>
                </li>
                <li>
                  <Link
                    to="/artifacts"
                    onClick={() => handleRouteClick("/artifacts", null)}
                    className="inline-flex items-center gap-1.5 py-0.5 transition-all duration-200 hover:underline underline-offset-4 decoration-2 hover:translate-x-1 focus-visible:outline-white"
                  >
                    <span>Collection</span>
                  </Link>
                </li>
                <li>
                  <Link
                    to="/collection/be-symbolic"
                    onClick={() => handleRouteClick("/collection/be-symbolic", "be-symbolic")}
                    className="inline-flex items-center gap-1.5 py-0.5 text-white/85 transition-all duration-200 hover:text-white hover:underline underline-offset-4 decoration-2 hover:translate-x-1 focus-visible:outline-white"
                  >
                    <span>Be Symbolic</span>
                  </Link>
                </li>
                <li>
                  <Link
                    to="/collection/be-palestine"
                    onClick={() => handleRouteClick("/collection/be-palestine", "be-palestine")}
                    className="inline-flex items-center gap-1.5 py-0.5 text-white/85 transition-all duration-200 hover:text-white hover:underline underline-offset-4 decoration-2 hover:translate-x-1 focus-visible:outline-white"
                  >
                    <span>Be Palestine</span>
                  </Link>
                </li>
                <li>
                  <Link
                    to="/about"
                    onClick={() => handleRouteClick("/about", "about")}
                    className="inline-flex items-center gap-1.5 py-0.5 transition-all duration-200 hover:underline underline-offset-4 decoration-2 hover:translate-x-1 focus-visible:outline-white"
                  >
                    <span>About</span>
                  </Link>
                </li>
                <li>
                  <Link
                    to="/manifesto"
                    onClick={() => handleRouteClick("/manifesto", "manifesto")}
                    className="inline-flex items-center gap-1.5 py-0.5 transition-all duration-200 hover:underline underline-offset-4 decoration-2 hover:translate-x-1 focus-visible:outline-white"
                  >
                    <span>Manifesto</span>
                  </Link>
                </li>
                <li>
                  <a
                    href={BUSINESS_DETAILS.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 py-0.5 transition-all duration-200 hover:underline underline-offset-4 decoration-2 hover:translate-x-1 focus-visible:outline-white"
                  >
                    <span>Contact</span>
                  </a>
                </li>
                {onCartClick && (
                  <li>
                    <button
                      type="button"
                      onClick={onCartClick}
                      className="inline-flex items-center gap-1.5 py-0.5 text-left transition-all duration-200 hover:underline underline-offset-4 decoration-2 hover:translate-x-1 cursor-pointer focus-visible:outline-white"
                    >
                      <span>Shopping Cart</span>
                    </button>
                  </li>
                )}
                {isOwner && onOwnerClick && (
                  <li>
                    <button
                      type="button"
                      onClick={onOwnerClick}
                      className="inline-flex items-center gap-1.5 py-0.5 text-left text-white/85 transition-all duration-200 hover:text-white hover:underline underline-offset-4 decoration-2 hover:translate-x-1 cursor-pointer focus-visible:outline-white"
                    >
                      <span>Studio Manager</span>
                    </button>
                  </li>
                )}
              </ul>
            </motion.div>

            {/* Column 02 — Contact */}
            <motion.div
              id="footer-contact"
              initial={revealInitial}
              whileInView={revealVisible}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: skipMotion ? 0 : 0.5, delay: skipMotion ? 0 : 0.06, ease: EASE_EDITORIAL }}
            >
              <h3 className="flex items-baseline gap-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/75 mb-5">
                <span className="tabular-nums text-white/60">02</span>
                <span>Contact</span>
              </h3>
              <div className="space-y-3 text-sm sm:text-[15px] font-medium text-white">
                {verifiedEmail && (
                  <p>
                    <a
                      href={`mailto:${verifiedEmail}`}
                      className="inline-flex items-center gap-1.5 py-0.5 transition-all duration-200 hover:underline underline-offset-4 decoration-2 focus-visible:outline-white"
                    >
                      {verifiedEmail}
                    </a>
                  </p>
                )}
                <p>
                  <a
                    href={BUSINESS_DETAILS.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 py-0.5 tabular-nums transition-all duration-200 hover:underline underline-offset-4 decoration-2 focus-visible:outline-white"
                  >
                    <span>{BUSINESS_DETAILS.whatsappDisplay}</span>
                    <ArrowUpRight size={14} className="text-white/80" aria-hidden="true" />
                  </a>
                </p>
                <div className="pt-1 space-y-1 text-xs sm:text-[13px] leading-relaxed font-medium text-white/80">
                  <p>{BUSINESS_DETAILS.cityCountry}</p>
                  <p>{BUSINESS_DETAILS.parentInitiative}</p>
                  <p>{BUSINESS_DETAILS.currency}</p>
                </div>
              </div>
            </motion.div>

            {/* Column 03 — Social */}
            <motion.div
              initial={revealInitial}
              whileInView={revealVisible}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: skipMotion ? 0 : 0.5, delay: skipMotion ? 0 : 0.12, ease: EASE_EDITORIAL }}
            >
              <h3 className="flex items-baseline gap-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/75 mb-5">
                <span className="tabular-nums text-white/60">03</span>
                <span>Social</span>
              </h3>
              <ul className="space-y-4 text-sm sm:text-[15px] font-medium text-white">
                <li>
                  <a
                    href={BUSINESS_DETAILS.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex flex-col gap-0.5 py-0.5 transition-all duration-200 focus-visible:outline-white"
                  >
                    <span className="inline-flex items-center gap-2 group-hover:underline underline-offset-4 decoration-2">
                      <Instagram size={15} className="text-white" aria-hidden="true" />
                      <span>Instagram</span>
                      <ArrowUpRight
                        size={14}
                        className="text-white/80 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
                        aria-hidden="true"
                      />
                    </span>
                    <span className="text-xs text-white/80 group-hover:text-white transition-colors">
                      {BUSINESS_DETAILS.instagramHandle}
                    </span>
                  </a>
                </li>
                <li>
                  <a
                    href={BUSINESS_DETAILS.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex flex-col gap-0.5 py-0.5 transition-all duration-200 focus-visible:outline-white"
                  >
                    <span className="inline-flex items-center gap-2 group-hover:underline underline-offset-4 decoration-2">
                      <MessageCircle size={15} className="text-white" aria-hidden="true" />
                      <span>WhatsApp</span>
                      <ArrowUpRight
                        size={14}
                        className="text-white/80 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
                        aria-hidden="true"
                      />
                    </span>
                    <span className="text-xs text-white/80 group-hover:text-white transition-colors">
                      Direct studio inquiries &amp; orders
                    </span>
                  </a>
                </li>
              </ul>
            </motion.div>
          </div>

          {/* Legal Information Row */}
          <motion.div
            initial={revealInitial}
            whileInView={revealVisible}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              duration: skipMotion ? 0 : 0.55,
              delay: skipMotion ? 0 : 0.08,
              ease: EASE_EDITORIAL,
            }}
            className="pt-6 pb-8 sm:pt-7 sm:pb-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 text-[11px] sm:text-xs font-medium text-white/85"
          >
            <p>
              &copy; 2026 <span className="text-white font-bold">SYMBOLIC Muslims</span>. All original visual works protected.
            </p>
            <nav aria-label="Legal links" className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link
                to="/privacy-policy"
                className="transition-colors duration-200 hover:text-white hover:underline underline-offset-4 focus-visible:outline-white whitespace-nowrap"
              >
                Privacy Policy
              </Link>
              <Link
                to="/terms-and-conditions"
                className="transition-colors duration-200 hover:text-white hover:underline underline-offset-4 focus-visible:outline-white whitespace-nowrap"
              >
                Terms &amp; Conditions
              </Link>
              <Link
                to="/cookie-policy"
                className="transition-colors duration-200 hover:text-white hover:underline underline-offset-4 focus-visible:outline-white whitespace-nowrap"
              >
                Cookie Policy
              </Link>
              <Link
                to="/refund-policy"
                className="font-semibold text-white transition-colors duration-200 hover:underline underline-offset-4 focus-visible:outline-white whitespace-nowrap"
              >
                Refund &amp; Return Form
              </Link>
              <button
                type="button"
                onClick={openCookiePreferences}
                className="transition-colors duration-200 hover:text-white hover:underline underline-offset-4 cursor-pointer focus-visible:outline-white whitespace-nowrap"
              >
                Cookie Preferences
              </button>
              <button
                type="button"
                onClick={() => {
                  soundManager.playToggle(0.06);
                  setManualOverride(nextDisplayMode);
                }}
                className="border border-white/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-white hover:bg-white hover:text-[#ff4500] transition-colors cursor-pointer focus-visible:outline-white whitespace-nowrap"
                title="Switch between Auto, Lite Display, and Full Motion"
              >
                {displayModeLabel}
              </button>
            </nav>
          </motion.div>
        </div>

        {/* Monumental Edge-to-Edge Wordmark */}
        <motion.div
          initial={skipMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{
            duration: skipMotion ? 0 : 0.85,
            delay: skipMotion ? 0 : 0.12,
            ease: EASE_EDITORIAL,
          }}
          className="w-full px-0 pt-2 pb-3 sm:pb-5 lg:pb-6 select-none"
        >
          <span className="sr-only">SYMBOLIC Muslims</span>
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
                fill="#FFFFFF"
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
              <span className="font-sans font-bold italic uppercase tracking-[0.14em] text-white text-xs sm:text-sm lg:text-base leading-none">
                Muslims
              </span>
            </div>
          </div>
        </motion.div>
      </div>
    </footer>
  );
}
