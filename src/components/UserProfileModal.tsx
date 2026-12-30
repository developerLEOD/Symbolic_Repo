import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  X, 
  Package, 
  MapPin, 
  LogOut, 
  Check, 
  AlertCircle, 
  ShoppingBag, 
  Clock, 
  Users, 
  Copy, 
  CheckCheck, 
  Tag, 
  Gift, 
  Link as LinkIcon, 
  ExternalLink, 
  Globe,
  RefreshCw
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { collection, query, where, getDocs, limit } from "firebase/firestore";
import { db } from "../lib/firebase";
import { Order, ReferralSettings } from "../types";
import { formatPaymentMethodLabel } from "../lib/orderService";
import { 
  subscribeReferralSettings,
  getFriendDiscountPercentage, 
  isReferrerRewardUnlocked,
  DEFAULT_REFERRAL_SETTINGS
} from "../lib/referralService";
import LiquidCarveButton from "./LiquidCarveButton";
import { soundManager } from "../lib/soundEffects";
import { copyTextWithFallback } from "../lib/clipboard";
import { useToast } from "../lib/toastService";
import {
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isQuotaError,
} from "../lib/firestoreCircuitBreaker";

const ORDERS_CACHE_TTL_MS = 5 * 60 * 1000;
const userOrdersMemoryCache = new Map<string, { orders: Order[]; fetchedAt: number }>();

export function invalidateUserOrdersCache(uid?: string) {
  if (uid) {
    userOrdersMemoryCache.delete(uid);
  } else {
    userOrdersMemoryCache.clear();
  }
}

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "profile" | "orders" | "referral";
}

/**
 * Safely parse any timestamp representation (number, Firestore Timestamp, ISO string, etc.)
 */
function parseTimestampToMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === "number" && !isNaN(val)) return val;
  if (typeof val === "object" && val !== null) {
    const anyVal = val as Record<string, unknown>;
    if (typeof anyVal.toMillis === "function") {
      try {
        const ms = (anyVal.toMillis as () => number)();
        if (typeof ms === "number" && !isNaN(ms)) return ms;
      } catch {}
    }
    if (typeof anyVal.toDate === "function") {
      try {
        const d = (anyVal.toDate as () => Date)();
        if (d instanceof Date && !isNaN(d.getTime())) return d.getTime();
      } catch {}
    }
    if (typeof anyVal.seconds === "number" && !isNaN(anyVal.seconds)) {
      const nanos = typeof anyVal.nanoseconds === "number" ? anyVal.nanoseconds : 0;
      return anyVal.seconds * 1000 + Math.floor(nanos / 1000000);
    }
  }
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    if (!isNaN(parsed)) return parsed;
  }
  return Date.now();
}

/**
 * Formats order date safely without ever throwing RangeError
 */
function formatDateSafe(val: unknown): string {
  try {
    const ms = parseTimestampToMs(val);
    const d = new Date(ms);
    if (isNaN(d.getTime())) return "RECENT";
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric"
    });
  } catch {
    return "RECENT";
  }
}

/**
 * Defensive normalizer to sanitize Firestore order documents against any missing fields
 */
function normalizeOrder(raw: any, idFallback: string = ""): Order {
  const safeItems = Array.isArray(raw?.items)
    ? raw.items.map((item: any, idx: number) => ({
        id: String(item?.id || `item-${idx}`),
        productId: String(item?.productId || ""),
        variantId: item?.variantId ? String(item.variantId) : undefined,
        specimenId: item?.specimenId ? String(item.specimenId) : undefined,
        artifactId: item?.artifactId ? String(item.artifactId) : undefined,
        name: String(item?.name || "SPECIMEN ARTIFACT"),
        price: typeof item?.price === "number" && !isNaN(item.price) ? item.price : 0,
        quantity: typeof item?.quantity === "number" && !isNaN(item.quantity) && item.quantity > 0 ? item.quantity : 1,
        image: item?.image || item?.thumbnail || "",
        options: item?.options && typeof item.options === "object" ? item.options : undefined
      }))
    : [];

  const rawTotal = typeof raw?.total === "number" && !isNaN(raw.total) ? raw.total : null;
  const computedTotal = rawTotal !== null
    ? rawTotal
    : safeItems.reduce((acc, it) => acc + (it.price * it.quantity), 0);

  const createdAt = parseTimestampToMs(raw?.createdAt);

  return {
    id: String(raw?.id || idFallback || `ORD-${Date.now()}`),
    orderNumber: raw?.orderNumber ? String(raw.orderNumber) : undefined,
    userId: raw?.userId ? String(raw.userId) : undefined,
    items: safeItems,
    subtotal: typeof raw?.subtotal === "number" && !isNaN(raw.subtotal) ? raw.subtotal : computedTotal,
    shipping: typeof raw?.shipping === "number" && !isNaN(raw.shipping) ? raw.shipping : 0,
    discount: typeof raw?.discount === "number" && !isNaN(raw.discount) ? raw.discount : 0,
    total: computedTotal,
    status: (raw?.status as any) || "pending",
    paymentMethod: raw?.paymentMethod ? String(raw.paymentMethod) : "cod",
    paymentStatus: raw?.paymentStatus,
    paymentChannel: raw?.paymentChannel,
    paymentReference: raw?.paymentReference ? String(raw.paymentReference) : undefined,
    customerNotes: raw?.customerNotes ? String(raw.customerNotes) : undefined,
    source: raw?.source,
    whatsappVerification: raw?.whatsappVerification,
    referralCode: raw?.referralCode ? String(raw.referralCode) : null,
    referralDiscount:
      typeof raw?.referralDiscount === "number" && !isNaN(raw.referralDiscount)
        ? raw.referralDiscount
        : undefined,
    privilegePassCode: raw?.privilegePassCode ? String(raw.privilegePassCode) : null,
    privilegePassLabel: raw?.privilegePassLabel ? String(raw.privilegePassLabel) : null,
    privilegePassDiscount:
      typeof raw?.privilegePassDiscount === "number" && !isNaN(raw.privilegePassDiscount)
        ? raw.privilegePassDiscount
        : undefined,
    privilegePassFreeShipping: Boolean(raw?.privilegePassFreeShipping),
    artifactOfferDiscount:
      typeof raw?.artifactOfferDiscount === "number" && !isNaN(raw.artifactOfferDiscount)
        ? raw.artifactOfferDiscount
        : undefined,
    appliedArtifactOffers: Array.isArray(raw?.appliedArtifactOffers)
      ? raw.appliedArtifactOffers
      : undefined,
    courierName: raw?.courierName ? String(raw.courierName) : undefined,
    trackingNumber: raw?.trackingNumber ? String(raw.trackingNumber) : undefined,
    createdAt,
    customerInfo: {
      firstName: String(raw?.customerInfo?.firstName || raw?.firstName || "CUSTODIAN"),
      lastName: String(raw?.customerInfo?.lastName || raw?.lastName || ""),
      email: String(raw?.customerInfo?.email || raw?.email || ""),
      phone: raw?.customerInfo?.phone || raw?.phone || "",
      address: String(raw?.customerInfo?.address || raw?.address || ""),
      city: String(raw?.customerInfo?.city || raw?.city || "STANDARD"),
      zip: String(raw?.customerInfo?.zip || raw?.zip || ""),
      country: String(raw?.customerInfo?.country || raw?.country || "DOMESTIC")
    }
  };
}

export default function UserProfileModal({ isOpen, onClose, initialTab }: UserProfileModalProps) {
  const { user, userProfile, isOwner, signOutUser, updateUserProfileData, isQuotaExceeded, quotaUpgradeUrl } = useAuth();
  const { showToast } = useToast();
  const [ordersRefreshTick, setOrdersRefreshTick] = useState(0);
  
  const [activeTab, setActiveTab] = useState<"profile" | "orders" | "referral">(initialTab || "orders");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [referralSettings, setReferralSettings] = useState<ReferralSettings | null>(DEFAULT_REFERRAL_SETTINGS);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const prevOpenRef = useRef(isOpen);

  useEffect(() => {
    if (prevOpenRef.current !== isOpen) {
      if (isOpen) {
        soundManager.playDrawerOpen(0.08);
      } else {
        soundManager.playDrawerClose(0.07);
      }
      prevOpenRef.current = isOpen;
    }
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  
  // Profile edit state
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [zip, setZip] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const unsubscribe = subscribeReferralSettings((settings) => {
      if (settings) {
        setReferralSettings(settings);
        if (!settings.isEnabled && activeTab === "referral") {
          setActiveTab("orders");
        }
      }
    });
    return () => unsubscribe();
  }, [isOpen, activeTab]);

  useEffect(() => {
    if (userProfile) {
      setDisplayName(userProfile.displayName || user?.displayName || "");
      setPhone(userProfile.phone || "");
      setAddress(userProfile.address || "");
      setCity(userProfile.city || "");
      setZip(userProfile.zip || "");
      if (userProfile.referralCode && typeof window !== "undefined") {
        try {
          localStorage.setItem("sym_user_referral_code", userProfile.referralCode);
        } catch {
          // ignore
        }
      }
    }
  }, [userProfile, user]);

  // Load User Orders safely
  useEffect(() => {
    if (!isOpen || !user) return;

    let isMounted = true;

    const cachedEntry = userOrdersMemoryCache.get(user.uid);
    if (ordersRefreshTick === 0 && cachedEntry && Date.now() - cachedEntry.fetchedAt < ORDERS_CACHE_TTL_MS) {
      setOrders(cachedEntry.orders);
      setLoadingOrders(false);
      return;
    }

    const fetchOrders = async () => {
      setLoadingOrders(true);
      try {
        const ordersRef = collection(db, "orders");
        let rawOrders: any[] = [];

        let hadRemoteFetchSuccess = false;

        if (!isFirestoreQuotaExceeded()) {
          // Primary Query: Fetch orders associated with the user's UID
          try {
            if (user.uid) {
              const q1 = query(ordersRef, where("userId", "==", user.uid), limit(100));
              const snap1 = await getDocs(q1);
              rawOrders = snap1.docs.map(doc => ({ id: doc.id, ...doc.data() }));
              hadRemoteFetchSuccess = true;
            }
          } catch (err1) {
            if (isQuotaError(err1)) markFirestoreQuotaExceeded();
            console.warn("Could not query orders by userId:", err1);
          }

          // Secondary Query: If user has an email and no orders by UID were found, check by customer email
          if (rawOrders.length === 0 && user.email && !isFirestoreQuotaExceeded()) {
            try {
              const q2 = query(ordersRef, where("customerInfo.email", "==", user.email), limit(100));
              const snap2 = await getDocs(q2);
              rawOrders = snap2.docs.map(doc => ({ id: doc.id, ...doc.data() }));
              hadRemoteFetchSuccess = true;
            } catch (err2) {
              if (isQuotaError(err2)) markFirestoreQuotaExceeded();
              hadRemoteFetchSuccess = false;
              console.warn("Could not query orders by email:", err2);
            }
          }
        }

        // Sync local cache on clean fetch (even when 0 orders remain after deletions),
        // or fall back to cached data only if network/quota prevented fetching.
        const cacheKey = `sym_user_cached_orders_${user.uid}`;
        if (hadRemoteFetchSuccess) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify(rawOrders));
          } catch (_) {}
        } else if (typeof window !== "undefined") {
          try {
            const cached = localStorage.getItem(cacheKey);
            if (cached) {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed)) rawOrders = parsed;
            }
          } catch (_) {}
        }

        // Defensively normalize every single order to prevent any render-time exceptions
        const safeOrders = rawOrders.map((raw, idx) => normalizeOrder(raw, `ord-${idx}`));

        // Sort by createdAt descending
        safeOrders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        userOrdersMemoryCache.set(user.uid, { orders: safeOrders, fetchedAt: Date.now() });

        if (isMounted) {
          setOrders(safeOrders);
        }
      } catch (err) {
        console.warn("User orders load fallback:", err);
      } finally {
        if (isMounted) {
          setLoadingOrders(false);
        }
      }
    };

    fetchOrders();

    return () => {
      isMounted = false;
    };
  }, [isOpen, user, ordersRefreshTick]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setSaveError(null);
    try {
      await updateUserProfileData({
        displayName,
        phone,
        address,
        city,
        zip
      });
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
    } catch (err: any) {
      setSaveError(err.message || "Failed to update profile information.");
    } finally {
      setSavingProfile(false);
    }
  };

  // Keyboard accessibility: dismiss on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        soundManager.playClick(0.08);
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Lock body scroll & manage focus restoration while modal is active
  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      document.body.style.overflow = "hidden";
      const timer = window.setTimeout(() => {
        closeButtonRef.current?.focus();
      }, 40);
      return () => {
        window.clearTimeout(timer);
        document.body.style.overflow = "";
      };
    } else if (previousFocusRef.current && document.body.contains(previousFocusRef.current)) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isOpen]);

  const handleSignOut = async () => {
    await signOutUser();
    onClose();
  };

  if (!isOpen || !user) return null;

  const rawIdentity = userProfile?.displayName || user.displayName || user.email || "CUSTODIAN";
  const initialLetter = (String(rawIdentity).charAt(0) || "U").toUpperCase();

  return (
    <AnimatePresence>
      <div 
        className="fixed inset-0 z-[140] overflow-hidden p-2.5 sm:p-4 md:p-6 flex items-center justify-center bg-black/80 backdrop-blur-sm"
        onClick={() => {
          soundManager.playClick(0.08);
          onClose();
        }}
      >
        <motion.div 
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-modal-title"
          initial={{ opacity: 0, scale: 0.96, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 15 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-2xl bg-brand-bg border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)] sm:shadow-[8px_8px_0px_var(--color-ink)] p-3.5 sm:p-7 max-h-[82dvh] sm:max-h-[min(88dvh,820px)] flex flex-col overflow-hidden"
        >
          {/* Header Bar */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b-2 border-brand-text pb-3 mb-3 sm:pb-4 sm:mb-5">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 bg-brand-text text-brand-bg flex items-center justify-center font-mono font-black text-sm sm:text-base border-2 border-brand-text shadow-[2px_2px_0px_var(--color-ink)]">
                {initialLetter}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <h3 id="profile-modal-title" className="font-mono text-xs sm:text-sm font-black uppercase text-brand-text truncate">
                    {userProfile?.displayName || user.displayName || "SYMBOLIC MEMBER"}
                  </h3>
                  <span className={`font-mono text-[8px] sm:text-[9px] font-black uppercase px-1.5 sm:px-2 py-0.5 border border-brand-text whitespace-nowrap ${
                    userProfile?.role === "admin" ? "bg-[#ff4500] text-white font-black" : "bg-brand-accent-ink text-white"
                  }`}>
                    {userProfile?.role === "admin" ? "OWNER" : "MEMBER"}
                  </span>
                </div>
                <p className="font-mono text-[10px] sm:text-xs text-brand-text/75 truncate">{user.email || "VERIFIED STATION"}</p>
              </div>
            </div>
            
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex items-center gap-1 font-mono text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider px-2 sm:px-3 py-1 sm:py-1.5 bg-brand-surface border-2 border-brand-text text-brand-text hover:bg-[#ff4500] hover:text-white transition-colors cursor-pointer"
                title="Sign out of account"
              >
                <LogOut size={11} />
                <span className="hidden xs:inline">SIGN OUT</span>
              </button>
              <button 
                ref={closeButtonRef}
                type="button"
                onClick={() => {
                  soundManager.playClick(0.1);
                  onClose();
                }}
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-brand-text hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text shadow-[2px_2px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer font-mono text-[10px] font-black uppercase select-none group"
                title="Close Profile (Esc)"
                aria-label="Close"
              >
                <span className="hidden sm:inline">CLOSE</span>
                <X size={14} className="group-hover:rotate-90 transition-transform" />
              </button>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div role="tablist" aria-label="Account sections" className={`shrink-0 grid ${referralSettings?.isEnabled ? "grid-cols-3" : "grid-cols-2"} gap-1.5 sm:gap-2 mb-3.5 sm:mb-5 font-mono text-[9.5px] sm:text-xs font-black uppercase`}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "orders"}
              onClick={() => setActiveTab("orders")}
              className={`py-2 sm:py-2.5 px-2 text-center border-2 border-brand-text transition-all flex items-center justify-center gap-1.5 cursor-pointer truncate ${
                activeTab === "orders"
                  ? "bg-brand-text text-brand-bg shadow-[2px_2px_0px_var(--color-ink)]"
                  : "bg-brand-surface text-brand-text hover:bg-brand-text/10"
              }`}
            >
              <Package size={13} className="shrink-0" />
              <span className="truncate">ORDERS ({orders.length})</span>
            </button>
            {referralSettings?.isEnabled && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "referral"}
                onClick={() => setActiveTab("referral")}
                className={`py-2 sm:py-2.5 px-2 text-center border-2 border-brand-text transition-all flex items-center justify-center gap-1.5 cursor-pointer truncate ${
                  activeTab === "referral"
                    ? "bg-brand-text text-brand-bg shadow-[2px_2px_0px_var(--color-ink)]"
                    : "bg-brand-surface text-brand-text hover:bg-brand-text/10"
                }`}
              >
                <Users size={13} className="shrink-0 text-brand-accent" />
                <span className="truncate">REFERRAL</span>
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "profile"}
              onClick={() => setActiveTab("profile")}
              className={`py-2 sm:py-2.5 px-2 text-center border-2 border-brand-text transition-all flex items-center justify-center gap-1.5 cursor-pointer truncate ${
                activeTab === "profile"
                  ? "bg-brand-text text-brand-bg shadow-[2px_2px_0px_var(--color-ink)]"
                  : "bg-brand-surface text-brand-text hover:bg-brand-text/10"
              }`}
            >
              <MapPin size={13} className="shrink-0" />
              <span className="truncate">IDENTITY</span>
            </button>
          </div>

          {/* Firestore Quota Notice Banner (Visible to studio owners only) */}
          {isQuotaExceeded && isOwner && (
            <div className="mb-4 p-3 border-2 border-brand-accent bg-brand-accent/10 text-brand-text text-[11px] font-mono leading-relaxed shadow-[2px_2px_0px_#ff4500]">
              <div className="flex items-start gap-2">
                <AlertCircle size={15} className="text-brand-accent shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-bold text-brand-accent uppercase tracking-wider mb-1">
                    Firestore Free Tier Quota Limit Reached
                  </p>
                  <p className="text-brand-text/80 text-[10px] mb-2">
                    Daily free read units have reached capacity for today. The application is running smoothly using offline cached profile data. Quota automatically resets tomorrow.
                  </p>
                  <a
                    href={quotaUpgradeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-white bg-brand-accent hover:bg-brand-text hover:text-brand-bg px-2.5 py-1 border border-brand-text transition-colors shadow-[1px_1px_0px_var(--color-ink)]"
                  >
                    <span>ENABLE BILLING / UPGRADE DATABASE</span>
                    <ExternalLink size={10} />
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Tab Content */}
          <div data-lenis-prevent className="overflow-y-auto overscroll-contain flex-1 pr-1 space-y-4 font-mono text-xs">
            {activeTab === "orders" ? (
              <div>
                {loadingOrders ? (
                  <div className="py-12 text-center text-brand-text/60">
                    <p className="animate-pulse">SEARCHING DISPATCH RECORDS...</p>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="bg-brand-surface border-2 border-brand-text p-8 text-center space-y-3">
                    <ShoppingBag size={28} className="mx-auto text-brand-text/40" />
                    <p className="font-black uppercase tracking-wider text-brand-text">NO ACQUISITIONS RECORDED YET</p>
                    <p className="text-brand-text/60 text-[11px] uppercase">
                      Your confirmed orders and dispatch tracking numbers will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-[10px] text-brand-text/65 uppercase">
                      <span>LIVE STATUS FROM STUDIO ARCHIVE</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (user?.uid) invalidateUserOrdersCache(user.uid);
                          setOrdersRefreshTick((t) => t + 1);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 border border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg font-black transition-colors cursor-pointer"
                      >
                        <RefreshCw size={10} />
                        <span>REFRESH</span>
                      </button>
                    </div>
                    {orders.map((order) => {
                      const orderDate = formatDateSafe(order.createdAt);

                      const statusColor = 
                        order.status === "delivered" ? "bg-brand-text text-brand-bg" :
                        order.status === "shipped" ? "bg-brand-accent text-white" :
                        order.status === "confirmed" ? "bg-brand-text text-brand-bg" :
                        order.status === "wa_verified" ? "bg-brand-text text-brand-bg" :
                        order.status === "pending" ? "bg-[#ff4500] text-white" :
                        order.status === "pending_wa_verification" ? "bg-[#ff4500] text-white" :
                        order.status === "processing" ? "bg-brand-text text-brand-bg" :
                        order.status === "cancelled" ? "bg-[#ff4500] text-white" :
                        "bg-brand-text text-brand-bg";

                      const statusLabel =
                        order.status === "pending"
                          ? "PENDING CONFIRMATION"
                          : order.status === "confirmed"
                          ? "CONFIRMED"
                          : order.status === "pending_wa_verification"
                          ? "PENDING (WA OPTIONAL)"
                          : order.status === "wa_verified"
                          ? "CONFIRMED (WA)"
                          : (order.status || "pending").toUpperCase();

                      const displayOrderId = (order.orderNumber || order.id || "ORD").slice(0, 14).toUpperCase();
                      const displayTotal = (order.total ?? 0).toLocaleString();
                      const safeItems = order.items || [];
                      const city = order.customerInfo?.city || "STANDARD";
                      const country = order.customerInfo?.country || "DOMESTIC";

                      return (
                        <div 
                          key={order.id}
                          className="bg-brand-surface border-2 border-brand-text p-4 sm:p-5 shadow-[3px_3px_0px_var(--color-ink)] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between border-b border-brand-text/20 pb-2.5 gap-2">
                            <div>
                              <span className="font-black uppercase text-brand-accent">
                                ORDER #{displayOrderId}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-brand-text/60 mt-0.5">
                                <Clock size={11} />
                                <span>{orderDate}</span>
                                {order.privilegePassCode && (
                                  <span className="ml-1 px-1.5 py-0.2 bg-brand-bg text-brand-text border border-[#ff4500] text-[9px] font-black uppercase">
                                    PASS: {order.privilegePassCode}
                                    {(order.privilegePassDiscount || 0) > 0
                                      ? ` (-Rs. ${(order.privilegePassDiscount || 0).toLocaleString()})`
                                      : order.privilegePassFreeShipping
                                      ? " (FREE SHIP)"
                                      : ""}
                                  </span>
                                )}
                                {(order.artifactOfferDiscount || 0) > 0 && (
                                  <span className="ml-1 px-1.5 py-0.2 bg-brand-bg text-brand-accent-ink border border-brand-accent text-[9px] font-black uppercase tabular-nums">
                                    OFFER: -Rs. {(order.artifactOfferDiscount || 0).toLocaleString()}
                                    {order.appliedArtifactOffers && order.appliedArtifactOffers.length > 0
                                      ? ` (${order.appliedArtifactOffers.map((o) => o.artifactName).join(", ")})`
                                      : ""}
                                  </span>
                                )}
                                {order.trackingNumber && (
                                  <span className="ml-1 font-bold text-brand-text">
                                    &bull; {order.courierName ? `${order.courierName}: ` : "TRK: "}
                                    {order.trackingNumber}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className={`px-2.5 py-0.5 text-[9px] font-black uppercase border border-brand-text ${statusColor}`}>
                                {statusLabel}
                              </span>
                              <span className="font-black text-sm text-brand-text">
                                Rs. {displayTotal}
                              </span>
                            </div>
                          </div>

                          {/* Order Items */}
                          <div className="space-y-2 pt-1">
                            {safeItems.map((item, idx) => {
                              const itemTotal = ((item.price || 0) * (item.quantity || 1)).toLocaleString();
                              return (
                                <div key={item.id || idx} className="flex items-center justify-between text-[11px]">
                                  <div className="flex items-center gap-2.5">
                                    {item.image && (
                                      <img 
                                        src={item.image} 
                                        alt={item.name}
                                        className="w-9 h-9 object-cover border border-brand-text bg-brand-bg shrink-0" 
                                      />
                                    )}
                                    <div>
                                      <p className="font-black uppercase truncate max-w-[200px] sm:max-w-[280px]">{item.name}</p>
                                      <p className="text-[10px] text-brand-text/60 uppercase">
                                        QTY: {item.quantity || 1} {item.options?.Size ? `• SIZE: ${item.options.Size}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="font-bold">Rs. {itemTotal}</span>
                                </div>
                              );
                            })}
                          </div>

                          {/* Shipping destination & Payment Info */}
                          <div className="pt-2 border-t border-brand-text/15 text-[10px] text-brand-text/70 uppercase flex flex-wrap justify-between gap-2">
                            <span>DESTINATION: {city}, {country}</span>
                            <span>
                              {formatPaymentMethodLabel(order.paymentMethod)}
                              {order.paymentStatus === "paid" ? " • PAID" : order.paymentStatus === "awaiting_confirmation" ? " • VERIFYING PAYMENT" : ""}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (activeTab === "referral" && referralSettings?.isEnabled) ? (
              <div className="space-y-4">
                {/* Big Orange Header Banner */}
                <div className="p-4 bg-brand-surface border-2 border-brand-text space-y-2 shadow-[2px_2px_0px_var(--color-ink)]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest text-brand-accent-ink bg-brand-accent/10 px-2 py-0.5 border border-brand-accent/30">
                      EXCLUSIVE MEMBER PROGRAM
                    </span>
                    <Gift size={16} className="text-brand-accent-ink" />
                  </div>
                  <div className="font-mono text-2xl sm:text-3xl font-black uppercase text-brand-accent-ink tracking-tight leading-none">
                    REFER A FRIEND!
                  </div>
                  <p className="text-[11px] text-brand-text/80 font-sans leading-relaxed">
                    Share your personal referral link or code. Unlock <span className="font-bold text-brand-accent-ink">{referralSettings?.referrerRewardPercentage ?? 20}% OFF</span> your next purchase when <span className="font-bold text-brand-text font-mono underline decoration-[#ff4500] decoration-2">{referralSettings?.minimumReferrals ?? 2} friends</span> place an order <span className="font-bold text-brand-accent-ink">OR</span> when <span className="font-bold text-brand-text font-mono underline decoration-[#ff4500] decoration-2">{referralSettings?.minimumVisits ?? 35} unique visitors</span> browse the studio through your link! Referred friends also get <span className="font-bold text-brand-accent-ink font-mono">{referralSettings ? getFriendDiscountPercentage(referralSettings) : 10}% OFF</span> immediately.
                  </p>
                </div>

                {/* Shareable Link & Code Display Card */}
                {(() => {
                  const fallbackSuffix = (user?.uid ? user.uid.substring(0, 8) : "MEMBER").toUpperCase();
                  const userCode = userProfile?.referralCode || ("SYM-" + fallbackSuffix);
                  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://symbolic.store";
                  const shareableUrl = `${baseUrl}?ref=${userCode}`;

                  return (
                    <div className="p-4 sm:p-5 border-2 border-brand-text bg-brand-surface shadow-[4px_4px_0px_var(--color-ink)] space-y-4">
                      {/* Direct Link Section */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] font-black uppercase tracking-wider text-brand-text/75 flex items-center gap-1.5">
                            <Globe size={11} className="text-brand-accent-ink" />
                            YOUR PERSONAL REFERRAL LINK (CONSENT-GATED ATTRIBUTION)
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 p-2.5 bg-brand-bg border-2 border-brand-text">
                          <span className="font-mono text-[11px] sm:text-xs font-bold text-brand-text truncate select-all">
                            {shareableUrl}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              soundManager.playClick(0.06);
                              const ok = await copyTextWithFallback(shareableUrl);
                              if (ok) {
                                setCopiedLink(true);
                                showToast({ title: "Referral link copied", tone: "neutral" });
                                window.setTimeout(() => setCopiedLink(false), 2500);
                              } else {
                                showToast({ title: "Unable to copy referral link", tone: "accent" });
                              }
                            }}
                            aria-label="Copy referral link"
                            className="flex items-center gap-1 px-3 py-1.5 bg-brand-accent-ink text-white text-[10px] font-black uppercase tracking-wider hover:bg-brand-text hover:text-brand-bg transition-all cursor-pointer shadow-[2px_2px_0px_var(--color-ink)] active:translate-x-0.5 active:translate-y-0.5 shrink-0"
                          >
                            {copiedLink ? <CheckCheck size={12} /> : <LinkIcon size={12} />}
                            <span>{copiedLink ? "COPIED" : "COPY LINK"}</span>
                          </button>
                        </div>
                      </div>

                      {/* Direct Code Section */}
                      <div className="space-y-1.5">
                        <span className="text-[9px] font-black uppercase tracking-wider text-brand-text/75 flex items-center gap-1.5">
                          <Tag size={11} className="text-brand-accent-ink" />
                          OR SHARE DIRECT CODE (FOR CHECKOUT)
                        </span>
                        <div className="flex items-center justify-between gap-3 p-2.5 bg-brand-bg border-2 border-brand-text">
                          <span className="font-mono text-sm sm:text-base font-black tracking-widest text-brand-text select-all">
                            {userCode}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              soundManager.playClick(0.06);
                              const ok = await copyTextWithFallback(userCode);
                              if (ok) {
                                setCopiedCode(true);
                                showToast({ title: "Referral code copied", tone: "neutral" });
                                window.setTimeout(() => setCopiedCode(false), 2500);
                              } else {
                                showToast({ title: "Unable to copy referral code", tone: "accent" });
                              }
                            }}
                            aria-label="Copy referral code"
                            className="flex items-center gap-1 px-3 py-1.5 bg-brand-text text-brand-bg text-[10px] font-black uppercase tracking-wider hover:bg-brand-accent-ink hover:text-white transition-all cursor-pointer shadow-[2px_2px_0px_var(--color-ink)] active:translate-x-0.5 active:translate-y-0.5 shrink-0"
                          >
                            {copiedCode ? <CheckCheck size={12} /> : <Copy size={12} />}
                            <span>{copiedCode ? "COPIED" : "COPY CODE"}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Dual-Unlock Progress Cards with OR Condition */}
                {(() => {
                  const currentOrders = userProfile?.referralsCount ?? 0;
                  const currentVisits = userProfile?.referralVisitsCount ?? 0;
                  const targetOrders = Math.max(1, referralSettings?.minimumReferrals ?? 2);
                  const targetVisits = Math.max(1, referralSettings?.minimumVisits ?? 35);
                  const rewardPercent = referralSettings?.referrerRewardPercentage ?? 20;
                  const friendDiscount = referralSettings ? getFriendDiscountPercentage(referralSettings) : 10;

                  const ordersPercent = Math.min(100, Math.round((currentOrders / targetOrders) * 100));
                  const visitsPercent = Math.min(100, Math.round((currentVisits / targetVisits) * 100));

                  const check = referralSettings 
                    ? isReferrerRewardUnlocked(currentOrders, currentVisits, referralSettings)
                    : { unlocked: currentOrders >= targetOrders, progressText: "" };
                  
                  const isUnlocked = check.unlocked;

                  return (
                    <div className="space-y-3">
                      {/* Overall Status Banner */}
                      <div className={`p-3.5 border-2 font-mono shadow-[3px_3px_0px_var(--color-ink)] flex items-center justify-between gap-3 ${
                        isUnlocked ? "bg-brand-surface text-brand-text border-[#ff4500]" : "bg-brand-surface text-brand-accent-ink border-[#ff4500]"
                      }`}>
                        <div className="space-y-0.5">
                          <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                            <Gift size={13} className={isUnlocked ? "text-brand-text" : "text-[#ff4500]"} />
                            {isUnlocked ? "REWARD UNLOCKED & READY TO CLAIM" : "MILESTONE IN PROGRESS"}
                          </span>
                          <p className="text-xs font-bold leading-tight">
                            {isUnlocked 
                              ? `You have unlocked ${rewardPercent}% OFF your next order! Use your code at checkout to claim.`
                              : `Reach EITHER goal below to unlock your exclusive ${rewardPercent}% discount!`
                            }
                          </p>
                        </div>
                        <span className={`px-2.5 py-1 text-[10px] font-black uppercase border border-current shrink-0 ${
                          isUnlocked ? "bg-brand-text text-brand-bg" : "bg-[#ff4500] text-white"
                        }`}>
                          {isUnlocked ? "ACTIVE" : "LOCKED"}
                        </span>
                      </div>

                      {/* Dual Progress: Orders [OR] Visits */}
                      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch gap-2.5">
                        {/* Option 1: Checkout Orders */}
                        <div className={`p-3.5 border-2 bg-brand-surface shadow-[2px_2px_0px_var(--color-ink)] flex flex-col justify-between space-y-2.5 ${
                          currentOrders >= targetOrders ? "border-[#ff4500]" : "border-brand-text"
                        }`}>
                          <div>
                            <div className="flex items-center justify-between text-[9px] font-mono font-black uppercase text-brand-text/70 mb-1">
                              <span>GOAL A: COMPLETED ORDERS</span>
                              <span className={currentOrders >= targetOrders ? "text-brand-text font-bold" : ""}>
                                {currentOrders >= targetOrders ? "✓ COMPLETED" : "IN PROGRESS"}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between">
                              <span className="font-mono text-2xl font-black text-brand-text">
                                {currentOrders} <span className="text-xs text-brand-text/50 font-normal">/ {targetOrders} ORDERS</span>
                              </span>
                              <span className="font-mono text-xs font-bold text-brand-text/70">{ordersPercent}%</span>
                            </div>
                            {/* Progress bar */}
                            <div className="w-full bg-brand-bg border border-brand-text h-2.5 mt-2 overflow-hidden">
                              <div 
                                className={`h-full transition-all duration-500 ${currentOrders >= targetOrders ? "bg-brand-text" : "bg-[#ff4500]"}`}
                                style={{ width: `${ordersPercent}%` }}
                              />
                            </div>
                          </div>
                          <p className="text-[10px] text-brand-text/75 font-sans leading-snug">
                            {currentOrders >= targetOrders 
                              ? "Goal achieved! Your referral orders qualify you for reward."
                              : `Need ${Math.max(1, targetOrders - currentOrders)} more friend checkout order${(targetOrders - currentOrders) > 1 ? "s" : ""}.`}
                          </p>
                        </div>

                        {/* Middle OR Divider */}
                        <div className="flex md:flex-col items-center justify-center p-1 font-mono font-black text-xs text-brand-accent-ink uppercase tracking-widest bg-brand-surface border-2 border-brand-text shadow-[1px_1px_0px_var(--color-ink)]">
                          <span>O</span>
                          <span>R</span>
                        </div>

                        {/* Option 2: Website Visits */}
                        <div className={`p-3.5 border-2 bg-brand-surface shadow-[2px_2px_0px_var(--color-ink)] flex flex-col justify-between space-y-2.5 ${
                          currentVisits >= targetVisits ? "border-[#ff4500]" : "border-brand-text"
                        }`}>
                          <div>
                            <div className="flex items-center justify-between text-[9px] font-mono font-black uppercase text-brand-text/75 mb-1">
                              <span>GOAL B: STUDIO VISITS</span>
                              <span className={currentVisits >= targetVisits ? "text-brand-text font-bold" : ""}>
                                {currentVisits >= targetVisits ? "✓ COMPLETED" : "IN PROGRESS"}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between">
                              <span className="font-mono text-2xl font-black text-brand-text">
                                {currentVisits} <span className="text-xs text-brand-text/75 font-normal">/ {targetVisits} VISITS</span>
                              </span>
                              <span className="font-mono text-xs font-bold text-brand-text/75">{visitsPercent}%</span>
                            </div>
                            {/* Progress bar */}
                            <div className="w-full bg-brand-bg border border-brand-text h-2.5 mt-2 overflow-hidden">
                              <div 
                                className={`h-full transition-all duration-500 ${currentVisits >= targetVisits ? "bg-brand-text" : "bg-brand-accent-ink"}`}
                                style={{ width: `${visitsPercent}%` }}
                              />
                            </div>
                          </div>
                          <p className="text-[10px] text-brand-text/75 font-sans leading-snug">
                            {currentVisits >= targetVisits
                              ? "Goal achieved! Your referral link traffic qualifies you for reward."
                              : `Need ${Math.max(1, targetVisits - currentVisits)} more website visitor${(targetVisits - currentVisits) > 1 ? "s" : ""}.`}
                          </p>
                        </div>
                      </div>

                      {/* Rates and Privileges Overview */}
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div className="p-3 border-2 border-brand-text bg-brand-surface shadow-[2px_2px_0px_var(--color-ink)]">
                          <span className="text-[9px] font-black uppercase text-brand-text/75 block">YOUR REWARD PRIVILEGE</span>
                          <span className="text-xl font-black font-mono text-brand-accent-ink">{rewardPercent}% OFF</span>
                          <span className="text-[9px] text-brand-text/75 block mt-0.5">Unlocked once either goal is met</span>
                        </div>
                        <div className="p-3 border-2 border-brand-text bg-brand-surface shadow-[2px_2px_0px_var(--color-ink)]">
                          <span className="text-[9px] font-black uppercase text-brand-text/75 block">FRIEND PRIVILEGE (HALF)</span>
                          <span className="text-xl font-black font-mono text-brand-text">{friendDiscount}% OFF</span>
                          <span className="text-[9px] text-brand-text/75 block mt-0.5">Instant checkout discount for friends</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Program Rules Card */}
                <div className="p-3.5 border border-brand-text/20 bg-brand-surface text-[10px] space-y-2 text-brand-text/85 font-sans">
                  <div className="font-mono font-black uppercase text-brand-text text-[11px] flex items-center gap-1.5">
                    <Tag size={12} className="text-brand-accent-ink" />
                    <span>REFERRAL PROTOCOL & RULES</span>
                  </div>
                  <ul className="list-disc pl-4 space-y-1.5 text-[10px]">
                    <li>
                      <strong className="text-brand-text font-mono">Immediate Friend Discount:</strong> Any friend using your link or code immediately receives <span className="font-bold text-brand-accent-ink font-mono">{referralSettings ? getFriendDiscountPercentage(referralSettings) : 10}% OFF</span> their purchase at checkout.
                    </li>
                    <li>
                      <strong className="text-brand-text font-mono">Dual-Unlock OR Milestone:</strong> You unlock your <span className="font-bold text-brand-accent-ink font-mono">{referralSettings?.referrerRewardPercentage ?? 20}% OFF</span> reward as soon as <span className="font-bold">EITHER</span> {referralSettings?.minimumReferrals ?? 2} friends complete an order <span className="font-bold text-brand-accent-ink">OR</span> {referralSettings?.minimumVisits ?? 35} unique visitors visit through your link.
                    </li>
                    <li>
                      <strong className="text-brand-text font-mono">Automatic Visit Tracking:</strong> Unique visits through your link are counted automatically per visitor session.
                    </li>
                    <li>
                      <strong className="text-brand-text font-mono">Redeeming Your Reward:</strong> Once unlocked, enter your referral code during checkout to apply your {referralSettings?.referrerRewardPercentage ?? 20}% discount!
                    </li>
                  </ul>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="p-3 bg-brand-surface border-2 border-brand-text text-[11px] text-brand-text/80 uppercase">
                  Saved address details are automatically applied during checkout for rapid order transmission.
                </div>

                {profileSaved && (
                  <div className="p-3 bg-[#ff4500]/10 border-2 border-[#ff4500] text-brand-text flex items-center gap-2 font-bold uppercase text-[11px]">
                    <Check size={16} />
                    <span>Identity and shipping profile saved successfully.</span>
                  </div>
                )}

                {saveError && (
                  <div className="p-3 bg-[#ff4500]/10 border-2 border-[#ff4500] text-[#ff4500] flex items-center gap-2 font-bold uppercase text-[11px]">
                    <AlertCircle size={16} />
                    <span>{saveError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="profile-display-name" className="block text-[10px] font-black uppercase tracking-wider text-brand-text mb-1">
                      DISPLAY NAME
                    </label>
                    <input
                      id="profile-display-name"
                      type="text"
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Tariq Mansoor"
                      className="w-full bg-brand-surface border-2 border-brand-text px-3 py-2 text-xs uppercase font-bold text-brand-text focus:outline-none focus:border-brand-accent"
                    />
                  </div>

                  <div>
                    <label htmlFor="profile-phone" className="block text-[10px] font-black uppercase tracking-wider text-brand-text mb-1">
                      PHONE CONTACT
                    </label>
                    <input
                      id="profile-phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+92 300 1234567"
                      className="w-full bg-brand-surface border-2 border-brand-text px-3 py-2 text-xs font-bold text-brand-text focus:outline-none focus:border-brand-accent"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="profile-address" className="block text-[10px] font-black uppercase tracking-wider text-brand-text mb-1">
                    STREET ADDRESS
                  </label>
                  <input
                    id="profile-address"
                    type="text"
                    autoComplete="street-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="House / Apartment / Building, Street"
                    className="w-full bg-brand-surface border-2 border-brand-text px-3 py-2 text-xs uppercase font-bold text-brand-text focus:outline-none focus:border-brand-accent"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="profile-city" className="block text-[10px] font-black uppercase tracking-wider text-brand-text mb-1">
                      CITY
                    </label>
                    <input
                      id="profile-city"
                      type="text"
                      autoComplete="address-level2"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Lahore / Karachi"
                      className="w-full bg-brand-surface border-2 border-brand-text px-3 py-2 text-xs uppercase font-bold text-brand-text focus:outline-none focus:border-brand-accent"
                    />
                  </div>

                  <div>
                    <label htmlFor="profile-zip" className="block text-[10px] font-black uppercase tracking-wider text-brand-text mb-1">
                      POSTAL CODE
                    </label>
                    <input
                      id="profile-zip"
                      type="text"
                      autoComplete="postal-code"
                      value={zip}
                      onChange={(e) => setZip(e.target.value)}
                      placeholder="e.g. 54000"
                      className="w-full bg-brand-surface border-2 border-brand-text px-3 py-2 text-xs uppercase font-bold text-brand-text focus:outline-none focus:border-brand-accent"
                    />
                  </div>
                </div>

                <div className="pt-3 flex items-center justify-between">
                  <LiquidCarveButton
                    type="submit"
                    variant="primary"
                    disabled={savingProfile}
                    className="py-3 px-6 text-xs font-mono font-black"
                  >
                    <span>{savingProfile ? "SAVING..." : "SAVE PROFILE DATA"}</span>
                  </LiquidCarveButton>
                </div>
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
