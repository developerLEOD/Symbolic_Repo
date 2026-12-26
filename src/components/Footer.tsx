import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { Category } from "../types";
import { BUSINESS_DETAILS } from "../data/legalInfo";
import { openCookiePreferences } from "../lib/consentService";
import ComingSoonRibbon from "./ComingSoonRibbon";

interface FooterProps {
  categories?: Category[];
  onCategoryClick?: (id: string | null) => void;
  onOwnerClick?: () => void;
  onCartClick?: () => void;
}

export default function Footer({ categories, onCategoryClick, onOwnerClick, onCartClick }: FooterProps) {
  const { isOwner } = useAuth();
  const navigate = useNavigate();

  const validCategories = (categories || []).filter((c) => {
    const id = (c.id || "").toLowerCase();
    const name = (c.name || "").toLowerCase();
    const label = (c.label || "").toLowerCase();
    return id !== "garments" && name !== "garments" && label !== "garments";
  });

  const getCategoryPath = (catId: string) => {
    const id = catId.toLowerCase();
    if (id === "be-symbolic") return "/collection/be-symbolic";
    if (id === "be-palestine" || id === "palestine") return "/collection/be-palestine";
    return `/artifacts/${id}`;
  };

  const handleLinkClick = (path: string, catId: string | null) => {
    if (onCategoryClick) onCategoryClick(catId);
    navigate(path);
  };

  return (
    <footer className="w-full max-w-none bg-brand-surface border-t-2 border-brand-text relative">
      <div className="py-14 sm:py-16 lg:py-20">
        <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12 pb-12 border-b border-brand-text/20">
            {/* Brand Column */}
            <div className="md:col-span-5 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 shrink-0 overflow-hidden bg-brand-bg flex items-center justify-center border border-brand-text">
                  <img
                    src="/Logo_NoName.webp"
                    alt="SYMBOLIC geometric emblem mark"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain p-1"
                  />
                </div>
                <div className="flex flex-col">
                  <div className="inline-flex flex-col leading-none w-fit">
                    <h2 className="font-display text-base font-extrabold tracking-[-0.02em] uppercase text-brand-text leading-none">
                      SYMBOLIC
                    </h2>
                    <span className="self-end font-sans text-[10px] font-semibold italic tracking-[0.06em] uppercase text-brand-accent-ink leading-none mt-0.5">
                      Muslims
                    </span>
                  </div>
                  <span className="meta-label mt-1.5">
                    Est. 1446 AH &middot; Lahore, Pakistan
                  </span>
                </div>
              </div>

              <p className="font-sans text-sm text-brand-text/80 max-w-sm leading-relaxed">
                An independent design house crafting heavyweight garments, headwear, and stoneware vessels anchored in conviction and everyday restraint.
              </p>

              <div className="text-xs font-sans text-brand-text/75 space-y-1 pt-2">
                <p className="font-semibold text-brand-text">
                  {BUSINESS_DETAILS.brandName} &middot; Initiative under {BUSINESS_DETAILS.parentInitiative}
                </p>
                <p>Base: {BUSINESS_DETAILS.cityCountry} &middot; All prices in PKR</p>
                <p>Support: {BUSINESS_DETAILS.whatsappDisplay}</p>
              </div>
            </div>

            {/* Links Columns */}
            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8 lg:gap-10">
              <div>
                <h3 className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-brand-text mb-4">Archive</h3>
                <ul className="space-y-2.5 font-sans text-xs sm:text-[13px] font-medium text-brand-text">
                  <li>
                    <Link
                      to="/artifacts"
                      onClick={() => handleLinkClick("/artifacts", null)}
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                    >
                      All Artifacts
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/collection/be-symbolic"
                      onClick={() => handleLinkClick("/collection/be-symbolic", "be-symbolic")}
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                    >
                      Be Symbolic
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/collection/be-palestine"
                      onClick={() => handleLinkClick("/collection/be-palestine", "be-palestine")}
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                    >
                      Be Palestine
                    </Link>
                  </li>
                  {onCartClick && (
                    <li>
                      <button
                        type="button"
                        onClick={onCartClick}
                        className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors cursor-pointer text-left"
                      >
                        Shopping Cart
                      </button>
                    </li>
                  )}
                </ul>
              </div>

              <div>
                <h3 className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-brand-text mb-4">House</h3>
                <ul className="space-y-2.5 font-sans text-xs sm:text-[13px] font-medium text-brand-text">
                  {validCategories.length > 0 &&
                    validCategories.slice(0, 4).map((c) => (
                      <li key={c.id}>
                        <Link
                          to={getCategoryPath(c.id)}
                          onClick={() => handleLinkClick(getCategoryPath(c.id), c.id)}
                          className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                        >
                          {c.label || c.name}
                        </Link>
                      </li>
                    ))}
                  <li>
                    <Link
                      to="/about"
                      onClick={() => handleLinkClick("/about", "about")}
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                    >
                      About Symbolic
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/manifesto"
                      onClick={() => handleLinkClick("/manifesto", "manifesto")}
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                    >
                      Manifesto
                    </Link>
                  </li>
                  {isOwner && onOwnerClick && (
                    <li>
                      <button
                        type="button"
                        onClick={onOwnerClick}
                        className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors cursor-pointer text-left text-brand-text/80"
                      >
                        Studio Manager
                      </button>
                    </li>
                  )}
                </ul>
              </div>

              <div className="col-span-2 sm:col-span-1">
                <h3 className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-brand-text mb-4">Legal &amp; Returns</h3>
                <ul className="space-y-2.5 font-sans text-xs sm:text-[13px] font-medium text-brand-text">
                  <li>
                    <Link
                      to="/privacy-policy"
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                    >
                      Privacy Policy
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/terms-and-conditions"
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                    >
                      Terms &amp; Conditions
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/cookie-policy"
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors"
                    >
                      Cookie Policy
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/refund-policy"
                      className="text-brand-accent-ink font-semibold hover:underline underline-offset-4 transition-colors"
                    >
                      Refund &amp; Return Form
                    </Link>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={openCookiePreferences}
                      className="hover:text-brand-accent-ink hover:underline underline-offset-4 transition-colors cursor-pointer text-left"
                    >
                      Cookie Preferences
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 font-sans text-xs text-brand-text/75">
            <p>
              &copy; 2026 <strong className="font-semibold text-brand-text">SYMBOLIC Muslims</strong>. All original visual works protected.
            </p>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-brand-accent-ink font-semibold">
              Person &rarr; Symbol &rarr; Object
            </p>
          </div>
        </div>
      </div>
      <ComingSoonRibbon variant="footer-banner" />
    </footer>
  );
}
