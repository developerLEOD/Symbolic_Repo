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
    <footer className="w-full max-w-none bg-white border-t-2 border-black relative">
      <div className="py-12 sm:py-16">
        <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12 pb-10 border-b border-black/15">
            {/* Brand Column */}
            <div className="md:col-span-5 space-y-5">
              <div className="flex items-center gap-3">
                <img
                  src="/Logo_NoName.webp"
                  alt="SYMBOLIC geometric emblem mark"
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  className="w-9 h-9 object-contain shrink-0"
                />
                <div className="inline-flex flex-col leading-none">
                  <h2 className="text-xl font-extrabold tracking-[-0.03em] uppercase text-black leading-[0.8]">
                    SYMBOLIC
                  </h2>
                  <span className="self-end text-[10px] font-semibold italic tracking-[0.06em] uppercase text-[#ff4500] leading-[0.9] -mt-0.5">
                    Muslims
                  </span>
                </div>
              </div>

              <p className="text-sm text-black/75 max-w-sm leading-relaxed">
                An independent design house crafting heavyweight garments, headwear, and stoneware vessels anchored in conviction and everyday restraint.
              </p>

              <div className="text-xs text-black/70 space-y-1 pt-1">
                <p className="font-semibold text-black">
                  {BUSINESS_DETAILS.brandName} &middot; {BUSINESS_DETAILS.parentInitiative}
                </p>
                <p>{BUSINESS_DETAILS.cityCountry} &middot; PKR &middot; {BUSINESS_DETAILS.whatsappDisplay}</p>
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
