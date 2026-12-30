import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { 
  X, 
  Check, 
  ShieldCheck, 
  ArrowRight, 
  Lock, 
  Truck, 
  CreditCard, 
  ShoppingBag, 
  MessageCircle, 
  User as UserIcon,
  Tag,
  CheckCircle2,
  AlertCircle,
  Gift,
  Copy,
  ExternalLink,
  Clock,
  Smartphone,
  Banknote,
  Building2,
  KeyRound,
  Percent
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Artifact, CartItem, OrderPaymentChannel, PaymentSettings, ReferralSettings } from "../types";
import LiquidCarveButton from "./LiquidCarveButton";
import { useAuth } from "../lib/AuthContext";
import {
  createOrderRecord,
  formatPaymentMethodLabel,
} from "../lib/orderService";
import {
  DEFAULT_PAYMENT_SETTINGS,
  getCachedPaymentSettings,
  subscribePaymentSettings,
} from "../lib/paymentSettingsService";
import { isFirestoreQuotaExceeded, isQuotaError } from "../lib/firestoreCircuitBreaker";
import { 
  subscribeReferralSettings,
  validateReferralCode, 
  recordReferralUsage,
  getFriendDiscountPercentage,
  isReferrerRewardUnlocked
} from "../lib/referralService";
import {
  APPLIED_PRIVILEGE_PASS_STORAGE_KEY,
  formatPassBenefit,
  normalizePassCode,
  recordPrivilegePassRedemption,
  validatePrivilegePass,
} from "../lib/privilegePassService";
import {
  AppliedPrivilegePassState,
  calculateFinancialValuation,
} from "../lib/financialValuation";
import { 
  buildWhatsAppOrderDirective, 
  getWhatsAppUrl, 
  OrderSnapshotData,
  STUDIO_WHATSAPP_LOCAL_DISPLAY
} from "../lib/whatsappService";
import { invalidateUserOrdersCache } from "./UserProfileModal";
import { fetchArtifacts, fetchSpecimens, getCachedArtifacts } from "../lib/artifactService";
import {
  claimSpecimensForOrder,
  validateCartItemsAvailability,
} from "../lib/specimenTrackingService";
import {
  claimArtifactOffersForOrder,
  evaluateCartArtifactOffers,
  fetchArtifactOfferTrackingMap,
  useArtifactOfferTrackingMap,
} from "../lib/artifactOfferService";
import { useRealtimeNow } from "../lib/variantAvailability";
import { hasReferralConsent } from "../lib/consentService";
import { copyTextWithFallback } from "../lib/clipboard";
import { useToast } from "../lib/toastService";
import { soundManager } from "../lib/soundEffects";

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onClearCart: () => void;
  onViewOrders?: () => void;
  onOpenAuth?: (mode?: "signin" | "signup", customNotice?: string) => void;
}

type CheckoutPaymentMethod = "cod" | "bank_transfer" | "whatsapp_interaction";

const BANK_TRANSFER_CHANNELS: OrderPaymentChannel[] = [
  "IBFT",
  "Raast",
  "Nayapay",
  "Meezan",
  "Other",
];

export default function CheckoutModal({ isOpen, onClose, items, onClearCart, onViewOrders, onOpenAuth }: CheckoutModalProps) {
  const { user, userProfile, signInWithGoogle } = useAuth();
  const { showToast } = useToast();
  const [step, setStep] = useState<"details" | "shipping" | "payment" | "success">("details");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderNumber, setOrderNumber] = useState("");
  const [savedOrderDocId, setSavedOrderDocId] = useState("");
  const [savedLocallyOnly, setSavedLocallyOnly] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);
  const [completedOrderSnapshot, setCompletedOrderSnapshot] = useState<OrderSnapshotData | null>(null);
  const [showDirectivePreview, setShowDirectivePreview] = useState(false);
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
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

    if (isOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      const timer = window.setTimeout(() => {
        closeButtonRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(timer);
    } else if (previousFocusRef.current && document.body.contains(previousFocusRef.current)) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isOpen]);

  const handleGoogleSignInDirect = async () => {
    try {
      await signInWithGoogle();
    } catch (err: any) {
      console.error("Google sign in failed:", err);
    }
  };

  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(() => getCachedPaymentSettings());
  const isCodPaused = paymentSettings.codPaused !== false;

  const [formData, setFormData] = useState<{
    email: string;
    firstName: string;
    lastName: string;
    houseNo: string;
    street: string;
    suburb: string;
    city: string;
    zip: string;
    country: string;
    phone: string;
    customerNotes: string;
    paymentMethod: CheckoutPaymentMethod;
    paymentChannel: OrderPaymentChannel;
    paymentReference: string;
  }>(() => ({
    email: "",
    firstName: "",
    lastName: "",
    houseNo: "",
    street: "",
    suburb: "",
    city: "",
    zip: "",
    country: "Pakistan",
    phone: "",
    customerNotes: "",
    paymentMethod: getCachedPaymentSettings().codPaused !== false ? "bank_transfer" : "cod",
    paymentChannel: "IBFT",
    paymentReference: ""
  }));

  useEffect(() => {
    const unsubscribe = subscribePaymentSettings((settings) => {
      setPaymentSettings(settings);
    });
    return unsubscribe;
  }, [isOpen]);

  useEffect(() => {
    if (isCodPaused && formData.paymentMethod === "cod") {
      setFormData((prev) => ({
        ...prev,
        paymentMethod: "bank_transfer",
        paymentChannel: prev.paymentChannel === "COD" ? "IBFT" : prev.paymentChannel,
      }));
    }
  }, [isCodPaused, formData.paymentMethod]);

  const lastAutofilledUidRef = useRef<string | null>(null);

  // Reset modal step if reopened with items in cart after a previous order success
  useEffect(() => {
    if (isOpen && items.length > 0 && step === "success") {
      setStep("details");
      setCompletedOrderSnapshot(null);
      setShowDirectivePreview(false);
      setSubmitError(null);
      setValidationError(null);
    }
  }, [isOpen, items.length, step]);

  const handleCloseModal = () => {
    if (step === "success") {
      setStep("details");
      setShowDirectivePreview(false);
    }
    setSubmitError(null);
    setValidationError(null);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleCloseModal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, step]);

  // Auto-fill from authenticated user profile (updates cleanly when switching accounts)
  useEffect(() => {
    if (!user) {
      lastAutofilledUidRef.current = null;
      return;
    }

    const uidChanged = lastAutofilledUidRef.current !== user.uid;
    lastAutofilledUidRef.current = user.uid;

    const nameParts = (userProfile?.displayName || user.displayName || "").trim().split(" ");
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || "";

    setFormData((prev) => ({
      ...prev,
      email: uidChanged ? (user.email || "") : (prev.email || user.email || ""),
      firstName: uidChanged ? firstName : (prev.firstName || firstName),
      lastName: uidChanged ? lastName : (prev.lastName || lastName),
      phone: uidChanged ? (userProfile?.phone || "") : (prev.phone || userProfile?.phone || ""),
      street: uidChanged ? (userProfile?.address || "") : (prev.street || userProfile?.address || ""),
      city: uidChanged ? (userProfile?.city || "") : (prev.city || userProfile?.city || ""),
      zip: uidChanged ? (userProfile?.zip || "") : (prev.zip || userProfile?.zip || ""),
    }));
  }, [user, userProfile]);

  // Referral System States
  const [referralSettings, setReferralSettings] = useState<ReferralSettings | null>(null);
  const [referralCodeInput, setReferralCodeInput] = useState("");
  const [isApplyingReferral, setIsApplyingReferral] = useState(false);
  const [appliedReferral, setAppliedReferral] = useState<{
    code: string;
    discountAmount: number;
    discountPercentage: number;
    message: string;
    referrerUid?: string;
    referrerEmail?: string;
    isReferrerReward?: boolean;
  } | null>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("sym_applied_referral_code");
      if (saved) {
        return {
          code: saved,
          discountAmount: 0,
          discountPercentage: 10,
          message: `Referral code linked (${saved})`
        };
      }
    }
    return null;
  });
  const [referralMessage, setReferralMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Privilege Pass States
  const [passCodeInput, setPassCodeInput] = useState("");
  const [isApplyingPass, setIsApplyingPass] = useState(false);
  const [appliedPrivilegePass, setAppliedPrivilegePass] =
    useState<AppliedPrivilegePassState | null>(null);
  const [passMessage, setPassMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Artifact Offer States
  const [artifacts, setArtifacts] = useState<Artifact[]>(() => getCachedArtifacts());
  const offerTrackingMap = useArtifactOfferTrackingMap();
  const hasTimedOffers = artifacts.some(
    (a) =>
      a.offer?.enabled &&
      (a.offer.constraintMode === "duration" || a.offer.constraintMode === "both")
  );
  const nowMs = useRealtimeNow(isOpen && hasTimedOffers);

  useEffect(() => {
    if (!isOpen) return;
    fetchArtifacts()
      .then((list) => setArtifacts(list))
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    const handleUpdated = () => {
      setArtifacts(getCachedArtifacts());
    };
    window.addEventListener("sym_artifacts_updated", handleUpdated);
    return () => window.removeEventListener("sym_artifacts_updated", handleUpdated);
  }, []);

  // Dynamic, single-source-of-truth financial valuation
  const valuation = calculateFinancialValuation({
    items,
    appliedReferral,
    referralSettings,
    appliedPrivilegePass,
    artifacts,
    artifactOfferTrackingMap: offerTrackingMap,
    nowMs,
  });

  const subtotal = valuation.subtotal;
  const discount = valuation.discountAmount;
  const shipping = valuation.shippingFee;
  const total = valuation.total;
  const isComplimentaryShipping = valuation.isComplimentaryShipping;

  useEffect(() => {
    if (!isOpen) return;

    const unsubscribe = subscribeReferralSettings((settings) => {
      setReferralSettings(settings);
      if (!settings.isEnabled) {
        setAppliedReferral(null);
        setReferralMessage(null);
        return;
      }

      const savedCode = hasReferralConsent() ? localStorage.getItem("sym_applied_referral_code") : null;
      if (savedCode) {
        setReferralCodeInput(savedCode);
        if (valuation.subtotalAfterArtifactOffers > 0) {
          validateReferralCode(savedCode, valuation.subtotalAfterArtifactOffers, user?.email || formData.email, user?.uid, settings).then(res => {
            if (res.valid) {
              setAppliedReferral({
                code: res.referrerCode,
                discountAmount: res.discountAmount,
                discountPercentage: res.discountPercentage,
                message: res.message,
                referrerUid: res.referrerUid,
                referrerEmail: res.referrerEmail,
                isReferrerReward: res.isReferrerReward
              });
            }
          }).catch(console.warn);
        }
      }
    });

    return () => unsubscribe();
  }, [isOpen, user?.uid, user?.email, valuation.subtotalAfterArtifactOffers]);

  // Restore & re-validate any saved Privilege Pass when checkout opens or account changes
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const savedPassCode = localStorage.getItem(APPLIED_PRIVILEGE_PASS_STORAGE_KEY);
    if (!savedPassCode) return;

    setPassCodeInput(savedPassCode);
    const currentSubtotal = items.reduce(
      (sum, it) => sum + (Number(it?.price) || 0) * Math.max(1, Number(it?.quantity) || 1),
      0
    );
    if (currentSubtotal <= 0) return;

    validatePrivilegePass(savedPassCode, currentSubtotal)
      .then((res) => {
        if (res.valid && res.pass) {
          setAppliedPrivilegePass({
            code: res.pass.code,
            label: res.pass.label,
            discountType: res.pass.discountType,
            discountValue: res.pass.discountValue,
            maxDiscountCap: res.pass.maxDiscountCap,
            minimumOrderAmount: res.pass.minimumOrderAmount,
            freeShipping: res.pass.freeShipping,
            stackableWithReferral: res.pass.stackableWithReferral,
            description: res.pass.description,
          });
        } else {
          setAppliedPrivilegePass(null);
          localStorage.removeItem(APPLIED_PRIVILEGE_PASS_STORAGE_KEY);
        }
      })
      .catch(() => {});
  }, [isOpen, user?.uid]);

  const handleApplyReferral = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!referralCodeInput.trim()) return;

    setIsApplyingReferral(true);
    setReferralMessage(null);

    try {
      const result = await validateReferralCode(
        referralCodeInput,
        valuation.subtotalAfterArtifactOffers,
        user?.email || formData.email,
        user?.uid,
        referralSettings || undefined
      );

      if (result.valid) {
        setAppliedReferral({
          code: result.referrerCode,
          discountAmount: result.discountAmount,
          discountPercentage: result.discountPercentage,
          message: result.message,
          referrerUid: result.referrerUid,
          referrerEmail: result.referrerEmail,
          isReferrerReward: result.isReferrerReward
        });
        if (typeof window !== "undefined" && hasReferralConsent()) {
          localStorage.setItem("sym_applied_referral_code", result.referrerCode);
        }
        setReferralMessage({ type: "success", text: result.message });
      } else {
        setAppliedReferral(null);
        setReferralMessage({ type: "error", text: result.message });
      }
    } catch (err: any) {
      setAppliedReferral(null);
      setReferralMessage({ type: "error", text: err?.message || "Failed to validate referral code." });
    } finally {
      setIsApplyingReferral(false);
    }
  };

  const handleRemoveReferral = () => {
    setAppliedReferral(null);
    setReferralCodeInput("");
    setReferralMessage(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem("sym_applied_referral_code");
    }
  };

  const handleApplyPrivilegePass = async () => {
    const cleaned = normalizePassCode(passCodeInput);
    if (!cleaned) return;

    setIsApplyingPass(true);
    setPassMessage(null);
    setSubmitError(null);

    try {
      const result = await validatePrivilegePass(cleaned, valuation.subtotalAfterArtifactOffers);
      if (result.valid && result.pass) {
        const nextPass: AppliedPrivilegePassState = {
          code: result.pass.code,
          label: result.pass.label,
          discountType: result.pass.discountType,
          discountValue: result.pass.discountValue,
          maxDiscountCap: result.pass.maxDiscountCap,
          minimumOrderAmount: result.pass.minimumOrderAmount,
          freeShipping: result.pass.freeShipping,
          stackableWithReferral: result.pass.stackableWithReferral,
          description: result.pass.description,
        };
        setAppliedPrivilegePass(nextPass);
        setPassCodeInput(result.pass.code);
        if (typeof window !== "undefined") {
          localStorage.setItem(APPLIED_PRIVILEGE_PASS_STORAGE_KEY, result.pass.code);
        }
        const stackNote =
          appliedReferral && !result.pass.stackableWithReferral
            ? " (Referral discount paused while this non-stackable pass is active.)"
            : "";
        setPassMessage({ type: "success", text: `${result.message}${stackNote}` });
      } else {
        setAppliedPrivilegePass(null);
        setPassMessage({ type: "error", text: result.message });
      }
    } catch (err: any) {
      setAppliedPrivilegePass(null);
      setPassMessage({
        type: "error",
        text: err?.message || "Could not verify Privilege Pass right now.",
      });
    } finally {
      setIsApplyingPass(false);
    }
  };

  const handleRemovePrivilegePass = () => {
    setAppliedPrivilegePass(null);
    setPassCodeInput("");
    setPassMessage(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem(APPLIED_PRIVILEGE_PASS_STORAGE_KEY);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    if (validationError) setValidationError(null);
    if (submitError) setSubmitError(null);
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const getActiveOrderSnapshot = (overrideOrderNo?: string, explicitSnapshot?: OrderSnapshotData): OrderSnapshotData => {
    if (explicitSnapshot) {
      return explicitSnapshot;
    }

    if (completedOrderSnapshot) {
      return {
        ...completedOrderSnapshot,
        orderNumber: overrideOrderNo || completedOrderSnapshot.orderNumber || orderNumber
      };
    }

    return {
      orderNumber: overrideOrderNo || orderNumber || "SYM-ACQUISITION",
      items: items.length > 0 ? items : [],
      subtotal: valuation.subtotal,
      shipping: valuation.shippingFee,
      discount: valuation.discountAmount,
      artifactOfferDiscount: valuation.artifactOfferDiscountAmount,
      total: valuation.total,
      totalSavings: valuation.totalSavings,
      isComplimentaryShipping: valuation.isComplimentaryShipping,
      referralCode: valuation.isReferralEligible ? (appliedReferral?.code || null) : null,
      referralDiscountPercentage: valuation.isReferralEligible ? valuation.referralDiscountPercentage : 0,
      referralDiscount: valuation.referralDiscountAmount,
      privilegePassCode: valuation.isPrivilegePassEligible ? (appliedPrivilegePass?.code || null) : null,
      privilegePassLabel: valuation.isPrivilegePassEligible ? (appliedPrivilegePass?.label || null) : null,
      privilegePassDiscount: valuation.privilegePassDiscountAmount,
      privilegePassFreeShipping: valuation.privilegePassFreeShipping,
      paymentMethod: formData.paymentMethod,
      paymentMethodLabel: formatPaymentMethodLabel(formData.paymentMethod),
      paymentChannel: formData.paymentMethod === "cod" ? "COD" : formData.paymentChannel,
      paymentReference: formData.paymentReference.trim() || undefined,
      customerNotes: formData.customerNotes.trim() || undefined,
      customerInfo: {
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        phone: formData.phone,
        houseNo: formData.houseNo,
        street: formData.street,
        suburb: formData.suburb,
        city: formData.city,
        zip: formData.zip,
        country: formData.country,
      }
    };
  };

  const generateWhatsAppMessage = (overrideOrderNo?: string, explicitSnapshot?: OrderSnapshotData) => {
    const snapshot = getActiveOrderSnapshot(overrideOrderNo, explicitSnapshot);
    return buildWhatsAppOrderDirective(snapshot);
  };

  const handleCopyDirective = async (overrideOrderNo?: string, explicitSnapshot?: OrderSnapshotData) => {
    const message = generateWhatsAppMessage(overrideOrderNo, explicitSnapshot);
    const ok = await copyTextWithFallback(message);
    if (ok) {
      setIsCopied(true);
      showToast({ title: "Order summary copied", tone: "neutral" });
      window.setTimeout(() => setIsCopied(false), 3000);
    } else {
      showToast({ title: "Unable to copy order summary", tone: "accent" });
    }
  };

  const handleCompleteOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!user) {
      setIsSubmitting(false);
      if (onOpenAuth) {
        onOpenAuth("signup", "REGISTRATION MANDATORY // Studio protocol mandates all custodians register before acquiring physical artifacts.");
      }
      return;
    }

    if (items.length === 0) {
      setSubmitError("Your custody ledger is empty. Add a specimen before submitting an order.");
      return;
    }

    if (!acceptedPolicies) {
      setSubmitError("Please confirm the Terms & Conditions, Privacy Policy, and Refund Policy checkbox before placing your order.");
      return;
    }

    if (isCodPaused && formData.paymentMethod === "cod") {
      setFormData((prev) => ({
        ...prev,
        paymentMethod: "bank_transfer",
        paymentChannel: prev.paymentChannel === "COD" ? "IBFT" : prev.paymentChannel,
      }));
      setSubmitError(
        paymentSettings.codPauseReason ||
          DEFAULT_PAYMENT_SETTINGS.codPauseReason ||
          "Cash on Delivery is temporarily paused. Please complete your order via Direct Bank Transfer or WhatsApp coordination."
      );
      return;
    }

    setIsSubmitting(true);

    const randomOrderNo = "SYM-" + Math.floor(100000 + Math.random() * 900000);
    const trimmedRef = formData.paymentMethod === "bank_transfer" ? formData.paymentReference.trim().slice(0, 120) : "";
    const trimmedNotes = formData.customerNotes.trim().slice(0, 1000);
    const chosenChannel: OrderPaymentChannel =
      formData.paymentMethod === "cod"
        ? "COD"
        : formData.paymentMethod === "bank_transfer"
        ? formData.paymentChannel
        : "IBFT";
    const isOptionalWa = formData.paymentMethod === "whatsapp_interaction";

    // Re-verify active Privilege Pass right before saving so paused/exhausted passes are caught
    if (appliedPrivilegePass && valuation.isPrivilegePassEligible && !isFirestoreQuotaExceeded()) {
      const liveCheck = await validatePrivilegePass(appliedPrivilegePass.code, valuation.subtotalAfterArtifactOffers);
      if (!liveCheck.valid) {
        setAppliedPrivilegePass(null);
        if (typeof window !== "undefined") {
          localStorage.removeItem(APPLIED_PRIVILEGE_PASS_STORAGE_KEY);
        }
        setPassMessage({ type: "error", text: liveCheck.message });
        setSubmitError(`Privilege Pass update: ${liveCheck.message} Please review your total and place the order again.`);
        setIsSubmitting(false);
        return;
      }
    }

    // Re-verify live individual specimen & artifact variant availability, release windows, and artifact offer quotas
    const [allSpecimens, allArtifacts, freshOfferTrackingMap] = await Promise.all([
      fetchSpecimens().catch(() => []),
      fetchArtifacts().catch(() => []),
      fetchArtifactOfferTrackingMap().catch(() => offerTrackingMap),
    ]);
    if (allArtifacts.length > 0) {
      setArtifacts(allArtifacts);
    }
    if ((allSpecimens.length > 0 || allArtifacts.length > 0) && !isFirestoreQuotaExceeded()) {
      const stockCheck = await validateCartItemsAvailability(items, allSpecimens, allArtifacts);
      if (!stockCheck.ok) {
        setSubmitError(
          stockCheck.reason ||
            "One or more selected specimen variants are no longer available."
        );
        setIsSubmitting(false);
        return;
      }
      if (valuation.artifactOfferDiscountAmount > 0 && allArtifacts.length > 0) {
        const liveOfferCheck = evaluateCartArtifactOffers(
          items,
          allArtifacts,
          freshOfferTrackingMap,
          Date.now()
        );
        if (liveOfferCheck.totalDiscount !== valuation.artifactOfferDiscountAmount) {
          setSubmitError(
            "An Artifact Offer has expired or its remaining quota just changed. Please review your updated valuation before confirming."
          );
          setIsSubmitting(false);
          return;
        }
      }
    }

    const activePass = valuation.isPrivilegePassEligible ? appliedPrivilegePass : null;
    const activeReferral = valuation.isReferralEligible ? appliedReferral : null;

    // Capture full, immutable snapshot before cart is cleared
    const orderSnapshot: OrderSnapshotData = {
      orderNumber: randomOrderNo,
      items: [...items],
      subtotal: valuation.subtotal,
      shipping: valuation.shippingFee,
      discount: valuation.discountAmount,
      artifactOfferDiscount: valuation.artifactOfferDiscountAmount,
      total: valuation.total,
      totalSavings: valuation.totalSavings,
      isComplimentaryShipping: valuation.isComplimentaryShipping,
      referralCode: activeReferral?.code || null,
      referralDiscountPercentage: activeReferral ? valuation.referralDiscountPercentage : 0,
      referralDiscount: valuation.referralDiscountAmount,
      privilegePassCode: activePass?.code || null,
      privilegePassLabel: activePass?.label || null,
      privilegePassDiscount: valuation.privilegePassDiscountAmount,
      privilegePassFreeShipping: valuation.privilegePassFreeShipping,
      paymentMethod: formData.paymentMethod,
      paymentMethodLabel: formatPaymentMethodLabel(formData.paymentMethod),
      paymentChannel: chosenChannel,
      paymentReference: trimmedRef || undefined,
      customerNotes: trimmedNotes || undefined,
      customerInfo: {
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        houseNo: formData.houseNo.trim(),
        street: formData.street.trim(),
        suburb: formData.suburb.trim(),
        city: formData.city.trim(),
        zip: formData.zip.trim(),
        country: formData.country.trim() || "Pakistan"
      }
    };

    const addressLine = [
      formData.houseNo.trim(),
      formData.street.trim(),
      formData.suburb.trim()
    ].filter(Boolean).join(", ");

    const orderPayload = {
      orderNumber: randomOrderNo,
      userId: user.uid,
      items: [...items],
      subtotal: valuation.subtotal,
      shipping: valuation.shippingFee,
      discount: valuation.discountAmount,
      total: valuation.total,
      totalSavings: valuation.totalSavings,
      isComplimentaryShipping: valuation.isComplimentaryShipping,
      referralCode: activeReferral ? activeReferral.code : null,
      referrerUid: activeReferral?.referrerUid || null,
      isReferrerReward: Boolean(activeReferral?.isReferrerReward),
      ...(valuation.referralDiscountAmount > 0
        ? { referralDiscount: valuation.referralDiscountAmount }
        : {}),
      ...(valuation.artifactOfferDiscountAmount > 0
        ? {
            artifactOfferDiscount: valuation.artifactOfferDiscountAmount,
            appliedArtifactOffers: valuation.appliedArtifactOffers,
            artifactOfferClaims: valuation.artifactOfferClaims,
            artifactOfferTracked: true,
          }
        : {}),
      ...(activePass
        ? {
            privilegePassCode: activePass.code.slice(0, 32),
            privilegePassLabel: activePass.label.slice(0, 80),
            privilegePassDiscount: valuation.privilegePassDiscountAmount,
            privilegePassDiscountType: activePass.discountType,
            privilegePassDiscountValue: activePass.discountValue,
            privilegePassFreeShipping: Boolean(valuation.privilegePassFreeShipping),
          }
        : {}),
      status: (isOptionalWa ? "pending_wa_verification" : "pending") as "pending" | "pending_wa_verification",
      paymentMethod: formData.paymentMethod,
      paymentStatus: (trimmedRef ? "awaiting_confirmation" : "unpaid") as "unpaid" | "awaiting_confirmation",
      paymentChannel: chosenChannel,
      paymentReference: trimmedRef || undefined,
      customerNotes: trimmedNotes || undefined,
      source: "web_checkout" as const,
      specimenStockTracked: true,
      ...(isOptionalWa
        ? {
            whatsappVerification: {
              status: "unverified" as const,
              paymentChannel: chosenChannel,
            },
          }
        : {}),
      createdAt: Date.now(),
      customerInfo: {
        firstName: formData.firstName.trim().slice(0, 80),
        lastName: formData.lastName.trim().slice(0, 80),
        email: formData.email.trim().slice(0, 128),
        phone: formData.phone.trim().slice(0, 40),
        address: addressLine.slice(0, 300),
        city: formData.city.trim().slice(0, 80),
        zip: formData.zip.trim().slice(0, 24),
        country: (formData.country.trim() || "Pakistan").slice(0, 80)
      }
    };

    try {
      const createdOrder = await createOrderRecord(orderPayload);
      const isLocalFallback = createdOrder.id.startsWith("local-") || isFirestoreQuotaExceeded();

      // Record referral redemption if code applied and eligible (non-blocking)
      if (activeReferral && !isLocalFallback) {
        try {
          await recordReferralUsage({
            referrerUid: activeReferral.referrerUid,
            referrerCode: activeReferral.code,
            refereeEmail: formData.email.trim(),
            refereeUid: user.uid,
            orderId: createdOrder.id,
            orderTotal: valuation.total,
            discountApplied: valuation.referralDiscountAmount,
            isReferrerReward: activeReferral.isReferrerReward
          });
        } catch (refErr) {
          console.warn("Referral usage logging note:", refErr);
        }
      }

      // Record Privilege Pass redemption count (non-blocking)
      if (activePass && !isLocalFallback) {
        try {
          await recordPrivilegePassRedemption(activePass.code);
        } catch (passErr) {
          console.warn("Privilege Pass usage logging note:", passErr);
        }
      }

      // Claim individual specimen inventory tracking counts (non-blocking)
      if (!isLocalFallback) {
        try {
          await claimSpecimensForOrder(items, allSpecimens);
        } catch (stockErr) {
          console.warn("Specimen tracking claim note:", stockErr);
        }
      }

      // Claim artifact-specific offer quota counts (non-blocking)
      if (!isLocalFallback && valuation.artifactOfferClaims.length > 0) {
        try {
          await claimArtifactOffersForOrder(valuation.artifactOfferClaims, createdOrder.id);
        } catch (offerErr) {
          console.warn("Artifact offer tracking claim note:", offerErr);
        }
      }

      // Clear saved Privilege Pass from storage once redeemed
      if (activePass && typeof window !== "undefined") {
        localStorage.removeItem(APPLIED_PRIVILEGE_PASS_STORAGE_KEY);
      }
      setAppliedPrivilegePass(null);
      setPassCodeInput("");
      setPassMessage(null);

      // Sync customer's local orders cache and bust in-memory cache so Profile -> Orders reflects this order right away
      try {
        const cacheKey = `sym_user_cached_orders_${user.uid}`;
        const existing = JSON.parse(localStorage.getItem(cacheKey) || "[]");
        const nextCached = [createdOrder, ...existing.filter((o: any) => o?.id !== createdOrder.id)];
        localStorage.setItem(cacheKey, JSON.stringify(nextCached));
      } catch (_) {}
      invalidateUserOrdersCache(user.uid);

      setCompletedOrderSnapshot(orderSnapshot);
      setOrderNumber(randomOrderNo);
      setSavedOrderDocId(createdOrder.id);
      setSavedLocallyOnly(isLocalFallback);
      soundManager.playSuccess(0.2);
      setStep("success");
      onClearCart();
    } catch (err: any) {
      if (isQuotaError(err)) {
        const fallbackId = `local-${Date.now()}`;
        try {
          const cacheKey = `sym_user_cached_orders_${user.uid}`;
          const existing = JSON.parse(localStorage.getItem(cacheKey) || "[]");
          localStorage.setItem(cacheKey, JSON.stringify([{ id: fallbackId, ...orderPayload }, ...existing]));
        } catch (_) {}
        invalidateUserOrdersCache(user.uid);
        setCompletedOrderSnapshot(orderSnapshot);
        setOrderNumber(randomOrderNo);
        setSavedOrderDocId(fallbackId);
        setSavedLocallyOnly(true);
        soundManager.playSuccess(0.2);
        setStep("success");
        onClearCart();
      } else {
        console.error("Failed to save order to Firestore:", err);
        setSubmitError(
          "We could not record your order in the database right now. Your cart is still intact — please retry, or optionally message us on WhatsApp."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[90] flex items-center justify-center p-2.5 sm:p-6 overflow-hidden">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleCloseModal}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />
        <motion.div 
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-modal-title"
          initial={{ scale: 0.96, opacity: 0, y: 16 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.96, opacity: 0, y: 16 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-3xl max-h-[82dvh] sm:max-h-[88dvh] bg-brand-bg/95 backdrop-blur-md border-2 border-brand-text shadow-[6px_6px_0px_var(--color-ink)] sm:shadow-2xl z-[100] flex flex-col overflow-hidden"
        >
          {/* Pinned Header — Always visible at top on mobile */}
          <div className="shrink-0 px-4 py-3 sm:px-7 sm:py-4 border-b-2 border-brand-text flex items-center justify-between gap-2 bg-brand-surface/95 backdrop-blur-md z-10">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck size={18} aria-hidden="true" className="text-brand-accent-ink shrink-0" />
              <div className="min-w-0">
                <h2 id="checkout-modal-title" className="text-[11px] sm:text-xs font-mono font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] truncate">
                  CUSTODY TRANSFER PROTOCOL
                </h2>
                <p className="text-[8.5px] sm:text-[9px] font-mono text-brand-text/75 uppercase truncate">
                  FINALIZATION OF ARTIFACT POSSESSION
                </p>
              </div>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleCloseModal}
              aria-label="Close checkout dialog"
              className="shrink-0 p-1.5 sm:p-2 border border-brand-text bg-brand-bg hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer shadow-[1px_1px_0px_var(--color-ink)]"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div data-lenis-prevent className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-7">
            {step === "success" ? (
              /* ACQUISITION CERTIFICATE / ARCHIVE ENTRY */
              <div className="space-y-5 sm:space-y-7 max-w-xl mx-auto">
                <div className="border-[2.5px] border-brand-text bg-brand-surface p-4 sm:p-7 shadow-[6px_6px_0px_#ff4500] relative space-y-4 sm:space-y-5">
                  {/* Corner Crosshairs */}
                  <span className="absolute -top-2 -left-2 font-mono text-[12px] font-black text-brand-text select-none">+</span>
                  <span className="absolute -top-2 -right-2 font-mono text-[12px] font-black text-brand-text select-none">+</span>
                  <span className="absolute -bottom-2 -left-2 font-mono text-[12px] font-black text-brand-text select-none">+</span>
                  <span className="absolute -bottom-2 -right-2 font-mono text-[12px] font-black text-brand-text select-none">+</span>

                  {/* Certificate Header */}
                  <div className="border-b-2 border-brand-text pb-4 space-y-1">
                    <div className="flex items-center justify-between text-[9px] font-mono font-black uppercase tracking-widest text-brand-accent">
                      <span>[ OFFICIAL ARCHIVAL DEED ]</span>
                      <span>STUDIO ARCHIVE // OFFICIAL REGISTRY</span>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-mono font-black uppercase tracking-tight text-brand-text">
                      CERTIFICATE OF ARTIFACT POSSESSION
                    </h3>
                    <p className="text-[10px] font-mono uppercase text-brand-text/70">
                      ACQUISITION REGISTRY ENTRY NO. #{orderNumber}
                    </p>
                  </div>

                  {/* Possessor & Coordinates */}
                  {(() => {
                    const displayCustomer = completedOrderSnapshot?.customerInfo || formData;
                    const displayTotal = completedOrderSnapshot ? completedOrderSnapshot.total : total;
                    const displayMethod = completedOrderSnapshot?.paymentMethod || formData.paymentMethod;
                    const displayMethodLabel =
                      completedOrderSnapshot?.paymentMethodLabel || formatPaymentMethodLabel(displayMethod);
                    const displayChannel = completedOrderSnapshot?.paymentChannel;
                    const displayPaymentRef = completedOrderSnapshot?.paymentReference;
                    const displayItemsCount = (completedOrderSnapshot?.items || []).reduce(
                      (acc, it) => acc + (it.quantity || 1),
                      0
                    );
                    const currentOrderSummary = generateWhatsAppMessage(orderNumber, completedOrderSnapshot || undefined);
                    const isOptionalWa = displayMethod === "whatsapp_interaction";

                    return (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono border-b border-brand-text/20 pb-4">
                          <div className="space-y-1">
                            <span className="text-[9px] uppercase font-bold text-brand-text/60 block">REGISTERED POSSESSOR:</span>
                            <p className="font-black uppercase text-brand-text">
                              {displayCustomer.firstName} {displayCustomer.lastName}
                            </p>
                            <p className="text-[10px] text-brand-text/75">{displayCustomer.email}</p>
                            <p className="text-[10px] text-brand-text/75">PHONE: {displayCustomer.phone}</p>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[9px] uppercase font-bold text-brand-text/60 block">DISPATCH COORDINATES:</span>
                            <p className="text-[10px] font-bold uppercase leading-relaxed text-brand-text">
                              {displayCustomer.houseNo ? `${displayCustomer.houseNo}, ` : ''}{displayCustomer.street}<br />
                              {displayCustomer.suburb && `${displayCustomer.suburb}, `}{displayCustomer.city}<br />
                              {displayCustomer.country} {displayCustomer.zip ? `[POST: ${displayCustomer.zip}]` : ""}
                            </p>
                          </div>
                        </div>

                        {/* Settlement Total & Protocol Status */}
                        <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-xs border-b border-brand-text/20 pb-4">
                          <div>
                            <span className="text-[8.5px] uppercase font-bold text-brand-text/60 block">SETTLEMENT METHOD</span>
                            <span className="font-black uppercase text-brand-text">
                              {displayMethodLabel}
                              {displayMethod === "bank_transfer" && displayChannel ? ` (${displayChannel})` : ""}
                            </span>
                            {displayPaymentRef && (
                              <span className="text-[9.5px] font-bold text-brand-text block mt-0.5">
                                REF: {displayPaymentRef}
                              </span>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="text-[8.5px] uppercase font-bold text-brand-text/60 block">
                              CUSTODY VALUATION ({displayItemsCount} {displayItemsCount === 1 ? "PIECE" : "PIECES"})
                            </span>
                            <span className="font-black text-base text-brand-accent">Rs. {displayTotal.toLocaleString()} PKR</span>
                            {(completedOrderSnapshot?.artifactOfferDiscount || 0) > 0 && (
                              <span className="block text-[9px] font-bold text-brand-accent-ink mt-0.5 tabular-nums">
                                ARTIFACT OFFER: -Rs. {(completedOrderSnapshot?.artifactOfferDiscount || 0).toLocaleString()}
                              </span>
                            )}
                            {completedOrderSnapshot?.privilegePassCode && (
                              <span className="block text-[9px] font-bold text-brand-text mt-0.5">
                                PASS: {completedOrderSnapshot.privilegePassCode}
                                {(completedOrderSnapshot.privilegePassDiscount || 0) > 0
                                  ? ` (-Rs. ${(completedOrderSnapshot.privilegePassDiscount || 0).toLocaleString()})`
                                  : completedOrderSnapshot.privilegePassFreeShipping
                                  ? " (FREE DISPATCH)"
                                  : ""}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Website Confirmation Banner */}
                        {savedLocallyOnly ? (
                          <div className="bg-[#ff4500]/10 border-2 border-[#ff4500] p-4 text-center space-y-1.5">
                            <div className="flex items-center justify-center gap-2 font-mono text-xs font-black uppercase text-brand-accent-ink">
                              <AlertCircle size={15} className="shrink-0" />
                              <span>SAVED LOCALLY // DATABASE QUOTA REACHED</span>
                            </div>
                            <p className="font-mono text-[9.5px] sm:text-[10px] uppercase text-brand-accent-ink font-bold leading-relaxed">
                              Daily database write capacity is temporarily full. Copy your summary below or optionally send it on WhatsApp so our studio can process order #{orderNumber}.
                            </p>
                          </div>
                        ) : (
                          <div className="bg-brand-bg border-2 border-brand-text p-4 text-center space-y-1.5 shadow-[3px_3px_0px_var(--color-ink)]">
                            <div className="flex items-center justify-center gap-2 font-mono text-xs font-black uppercase text-brand-text">
                              <CheckCircle2 size={15} className="shrink-0" />
                              <span>ORDER SAVED TO STUDIO ARCHIVE</span>
                            </div>
                            <p className="font-mono text-[9.5px] sm:text-[10px] uppercase text-brand-text/85 font-bold leading-relaxed">
                              {isOptionalWa
                                ? "Your order is registered on the website. Since you selected optional WhatsApp coordination, you may open WhatsApp below whenever convenient."
                                : displayMethod === "bank_transfer"
                                ? "Your order is recorded directly in our studio ledger for confirmation. We will confirm payment & dispatch status right inside your account's Orders tab."
                                : "Your Cash on Delivery order is recorded directly in our studio ledger. Track live confirmation and courier tracking updates anytime under My Account → Orders."}
                            </p>
                            {savedOrderDocId && (
                              <span className="inline-block text-[8.5px] font-mono text-brand-text/50 uppercase">
                                STATUS: PENDING STUDIO CONFIRMATION &bull; RECORD ID: {savedOrderDocId.slice(0, 12).toUpperCase()}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Archival Authenticity Statement */}
                        <div className="space-y-2 pt-1">
                          <p className="text-[10px] font-mono uppercase text-brand-text/80 leading-relaxed">
                            "You have acquired an authentic artifact of conviction and steadfast identity. Our studio is now reviewing your order for physical custody transfer."
                          </p>
                          <div className="font-mono text-[8px] tracking-widest text-brand-text/40 uppercase font-bold pt-1">
                            ||||| | ||||| || |||||| | [SYMBOLIC CORPUS — VERIFIED ARCHIVAL ENTRY]
                          </div>
                        </div>

                        {/* Collapsible Order Summary Inspection */}
                        <div className="pt-2 border-t border-brand-text/10">
                          <button
                            type="button"
                            onClick={() => setShowDirectivePreview(!showDirectivePreview)}
                            className="text-[9px] font-mono font-bold uppercase tracking-widest text-brand-text/60 hover:text-brand-text flex items-center gap-1.5 transition-colors mx-auto cursor-pointer"
                          >
                            <span>{showDirectivePreview ? "[-] HIDE ORDER SUMMARY TEXT" : "[+] PREVIEW ORDER SUMMARY TEXT"}</span>
                          </button>
                          {showDirectivePreview && (
                            <div className="mt-3 p-4 bg-brand-bg border-2 border-brand-text/30 font-mono text-[9.5px] leading-relaxed text-brand-text whitespace-pre-wrap select-all max-h-60 overflow-y-auto">
                              {currentOrderSummary}
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Primary Website Actions */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  {onViewOrders && (
                    <button
                      type="button"
                      onClick={() => {
                        setStep("details");
                        setShowDirectivePreview(false);
                        onViewOrders();
                      }}
                      className="w-full sm:w-auto bg-brand-accent text-white px-7 py-4 text-[10px] font-mono font-black uppercase tracking-[0.18em] hover:bg-brand-text hover:text-brand-bg transition-all flex items-center justify-center gap-2 border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] cursor-pointer"
                    >
                      <ShoppingBag size={14} /> VIEW MY ORDERS
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      setStep("details");
                      setShowDirectivePreview(false);
                    }}
                    className="w-full sm:w-auto bg-brand-text text-brand-bg px-7 py-4 text-[10px] font-mono font-black uppercase tracking-[0.18em] hover:bg-brand-accent-ink hover:text-white transition-all border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] cursor-pointer"
                  >
                    RETURN TO STOREFRONT
                  </button>
                </div>

                {/* Optional Secondary Utilities (Copy / WhatsApp) */}
                <div className="pt-3 border-t border-brand-text/15 flex flex-col sm:flex-row items-center justify-center gap-4 text-[9.5px] font-mono uppercase text-brand-text/65">
                  <button
                    type="button"
                    onClick={() => handleCopyDirective(orderNumber, completedOrderSnapshot || undefined)}
                    className="inline-flex items-center gap-1.5 font-bold hover:text-brand-text underline underline-offset-2 cursor-pointer"
                  >
                    <Copy size={12} /> {isCopied ? "ORDER SUMMARY COPIED!" : "COPY ORDER SUMMARY"}
                  </button>
                  <span className="hidden sm:inline opacity-30">|</span>
                  <a
                    href={getWhatsAppUrl(generateWhatsAppMessage(orderNumber, completedOrderSnapshot || undefined))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-bold hover:text-brand-text underline underline-offset-2 cursor-pointer"
                  >
                    <MessageCircle size={12} /> OPTIONAL: SHARE ON WHATSAPP ({STUDIO_WHATSAPP_LOCAL_DISPLAY})
                  </a>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCompleteOrder} className="space-y-4 sm:space-y-6">
                {/* Progress Steps */}
                <div className="flex items-center justify-between gap-2 border-b-2 border-brand-text pb-3 sm:pb-4 font-mono">
                  <div className={`flex items-center gap-1.5 sm:gap-2 text-[9.5px] sm:text-xs font-black uppercase tracking-tight sm:tracking-wider ${step === "details" ? "text-brand-accent-ink" : "text-brand-text/75"}`}>
                    <span className="w-5 h-5 shrink-0 border-2 border-current flex items-center justify-center text-[10px]">1</span>
                    <span className="leading-tight">DETAILS</span>
                  </div>
                  <div className={`flex items-center gap-1.5 sm:gap-2 text-[9.5px] sm:text-xs font-black uppercase tracking-tight sm:tracking-wider ${step === "shipping" ? "text-brand-accent-ink" : "text-brand-text/75"}`}>
                    <span className="w-5 h-5 shrink-0 border-2 border-current flex items-center justify-center text-[10px]">2</span>
                    <span className="leading-tight">LOGISTICS</span>
                  </div>
                  <div className={`flex items-center gap-1.5 sm:gap-2 text-[9.5px] sm:text-xs font-black uppercase tracking-tight sm:tracking-wider ${step === "payment" ? "text-brand-accent-ink" : "text-brand-text/75"}`}>
                    <span className="w-5 h-5 shrink-0 border-2 border-current flex items-center justify-center text-[10px]">3</span>
                    <span className="leading-tight">SETTLEMENT</span>
                  </div>
                </div>

                {step === "details" && (
                  <div className="space-y-3.5 sm:space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 border-b border-brand-text/10 pb-2.5">
                      <h3 className="font-mono font-black uppercase text-sm sm:text-base tracking-tight">Personal &amp; Delivery Details</h3>
                      {user ? (
                        <div className="flex items-center gap-1.5 font-mono text-[9.5px] sm:text-[10px] font-bold text-brand-text bg-[#ff4500]/10 px-2 py-0.5 sm:px-2.5 sm:py-1 border border-[#ff4500] truncate max-w-full">
                          <Check size={11} className="shrink-0" />
                          <span className="truncate">LOGGED IN AS {user.email}</span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenAuth?.("signin")}
                            className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase text-brand-text bg-brand-surface border-2 border-brand-text px-2.5 py-1.5 shadow-[2px_2px_0px_var(--color-ink)] hover:bg-brand-text hover:text-brand-bg transition-all active:translate-x-[1px] active:translate-y-[1px] cursor-pointer"
                          >
                            <UserIcon size={12} className="text-brand-accent shrink-0" />
                            <span>[ HAVE AN ACCOUNT? SIGN IN ]</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenAuth?.("signup", "REGISTRATION MANDATORY // Studio protocol mandates all custodians register before acquiring physical artifacts.")}
                            className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase text-white bg-brand-accent border-2 border-brand-text px-2.5 py-1.5 shadow-[2px_2px_0px_var(--color-ink)] hover:bg-brand-text hover:text-brand-bg transition-all active:translate-x-[1px] active:translate-y-[1px] cursor-pointer"
                          >
                            <ShieldCheck size={12} className="shrink-0" />
                            <span>[ REGISTER FIRST ]</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {!user && (
                      <div className="p-4 sm:p-5 border-2 border-brand-text bg-[#ff4500]/10 shadow-[4px_4px_0px_var(--color-ink)] space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-brand-text/20 pb-2.5">
                          <div className="flex items-center gap-2 font-mono text-xs font-black uppercase text-brand-accent">
                            <ShieldCheck size={16} className="shrink-0" />
                            <span>ARCHIVAL DISCIPLINE // REGISTRATION MANDATORY</span>
                          </div>
                          <span className="self-start sm:self-auto text-[9px] font-mono font-black uppercase text-white bg-brand-accent px-2 py-0.5 border border-brand-text shadow-[1px_1px_0px_var(--color-ink)]">
                            MUST BE REGISTERED FIRST
                          </span>
                        </div>
                        
                        <p className="text-[11px] font-mono text-brand-text/90 uppercase font-bold leading-relaxed">
                          In accordance with Symbolic studio protocol, physical artifact custody transfer requires an authenticated studio account. You must register your identity or sign in before dispatch logistics can be authorized.
                        </p>

                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onOpenAuth?.("signup", "REGISTRATION MANDATORY // Studio protocol mandates all custodians register before acquiring physical artifacts.")}
                            className="px-4 py-2.5 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white font-mono text-xs font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-2"
                          >
                            <UserIcon size={14} />
                            <span>INITIALIZE REGISTRATION (REQUIRED)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenAuth?.("signin")}
                            className="px-4 py-2.5 bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg font-mono text-xs font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-2"
                          >
                            <span>SIGN IN TO IDENTITY</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleGoogleSignInDirect}
                            className="px-4 py-2.5 bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg font-mono text-xs font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer flex items-center gap-2"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                            </svg>
                            <span>CONTINUE WITH GOOGLE</span>
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
                      <div className="space-y-1 col-span-2">
                        <label htmlFor="checkout-email" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">Email Address *</label>
                        <input
                          id="checkout-email"
                          required
                          type="email"
                          name="email"
                          autoComplete="email"
                          value={formData.email}
                          onChange={handleChange}
                          placeholder="you@example.com"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="checkout-first-name" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">Recipient Name *</label>
                        <input
                          id="checkout-first-name"
                          required
                          type="text"
                          name="firstName"
                          autoComplete="given-name"
                          value={formData.firstName}
                          onChange={handleChange}
                          placeholder="e.g. Tariq"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="checkout-last-name" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">Last Name (Optional)</label>
                        <input
                          id="checkout-last-name"
                          type="text"
                          name="lastName"
                          autoComplete="family-name"
                          value={formData.lastName}
                          onChange={handleChange}
                          placeholder="e.g. Mansoor"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="checkout-house" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">House / Apt # (Optional)</label>
                        <input
                          id="checkout-house"
                          type="text"
                          name="houseNo"
                          autoComplete="address-line2"
                          value={formData.houseNo}
                          onChange={handleChange}
                          placeholder="House / Flat (if applicable)"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="checkout-street" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">Street / Delivery Address *</label>
                        <input
                          id="checkout-street"
                          required
                          type="text"
                          name="street"
                          autoComplete="street-address"
                          value={formData.street}
                          onChange={handleChange}
                          placeholder="Street, block, or delivery point"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1 col-span-2 sm:col-span-1">
                        <label htmlFor="checkout-suburb" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">Sector / Area (Optional)</label>
                        <input
                          id="checkout-suburb"
                          type="text"
                          name="suburb"
                          autoComplete="address-level3"
                          value={formData.suburb}
                          onChange={handleChange}
                          placeholder="e.g. Sector F-7 / Gulberg"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="checkout-city" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">City *</label>
                        <input
                          id="checkout-city"
                          required
                          type="text"
                          name="city"
                          autoComplete="address-level2"
                          value={formData.city}
                          onChange={handleChange}
                          placeholder="Islamabad / Lahore"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="checkout-zip" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">Postal Code (Optional)</label>
                        <input
                          id="checkout-zip"
                          type="text"
                          name="zip"
                          autoComplete="postal-code"
                          value={formData.zip}
                          onChange={handleChange}
                          placeholder="44000"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1 col-span-2 sm:col-span-1">
                        <label htmlFor="checkout-phone" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">Phone Number *</label>
                        <input
                          id="checkout-phone"
                          required
                          type="tel"
                          name="phone"
                          autoComplete="tel"
                          value={formData.phone}
                          onChange={handleChange}
                          placeholder="+92 300 1234567"
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs focus:outline-none focus:border-brand-accent-ink"
                        />
                      </div>
                      <div className="space-y-1 col-span-2">
                        <label htmlFor="checkout-notes" className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-tight text-brand-text/80 block">
                          Delivery / Order Notes (Optional)
                        </label>
                        <textarea
                          id="checkout-notes"
                          rows={2}
                          name="customerNotes"
                          maxLength={1000}
                          value={formData.customerNotes}
                          onChange={handleChange}
                          placeholder="Landmark, preferred delivery window, or sizing instructions..."
                          className="w-full bg-brand-surface border border-brand-text/30 px-3 py-2 text-xs focus:outline-none focus:border-brand-accent-ink resize-none"
                        />
                      </div>
                    </div>

                    {validationError && (
                      <div role="alert" className="p-2.5 border-2 border-[#ff4500] bg-brand-surface text-brand-accent-ink font-mono text-[10px] font-bold uppercase flex items-center gap-2">
                        <AlertCircle size={14} aria-hidden="true" className="shrink-0" />
                        <span>{validationError}</span>
                      </div>
                    )}

                    <div className="pt-3 sm:pt-4 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-4 border-t border-brand-text/10">
                      {!user ? (
                        <div className="flex items-center gap-2 text-[11px] font-mono font-black uppercase text-brand-accent-ink">
                          <AlertCircle size={14} aria-hidden="true" className="shrink-0" />
                          <span>MANDATORY: REGISTER OR SIGN IN TO CONTINUE</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase text-brand-text">
                          <Check size={14} aria-hidden="true" className="shrink-0 text-brand-accent-ink" />
                          <span>AUTHENTICATED ACCOUNT CONFIRMED</span>
                        </div>
                      )}

                      <LiquidCarveButton
                        type="button"
                        onClick={() => {
                          if (!user) {
                            if (onOpenAuth) {
                              onOpenAuth("signup", "REGISTRATION MANDATORY // Studio protocol mandates all custodians register before acquiring physical artifacts.");
                            }
                            return;
                          }
                          if (
                            formData.email.trim() &&
                            formData.firstName.trim() &&
                            formData.street.trim() &&
                            formData.city.trim() &&
                            formData.phone.trim()
                          ) {
                            setValidationError(null);
                            setStep("shipping");
                          } else {
                            setValidationError("Please complete all required recipient name, email, phone, street address, and city fields.");
                          }
                        }}
                        variant="primary"
                        className="w-full sm:w-auto py-3.5 text-xs"
                      >
                        {!user ? (
                          <>REGISTER / SIGN IN TO PROCEED <ArrowRight size={14} /></>
                        ) : (
                          <>Continue to Shipping <ArrowRight size={14} /></>
                        )}
                      </LiquidCarveButton>
                    </div>
                  </div>
                )}

                {step === "shipping" && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <h3 className="font-mono font-black uppercase text-base tracking-tight">Shipping Method</h3>
                      {valuation.isComplimentaryShipping && (
                        <span className="text-[9px] font-mono font-black text-brand-text bg-brand-surface px-2.5 py-1 border border-[#ff4500] uppercase tracking-widest">
                          COMPLIMENTARY THRESHOLD UNLOCKED
                        </span>
                      )}
                    </div>
                    <div className="space-y-4">
                      <label className="flex items-center justify-between p-4 border-2 border-brand-text bg-brand-surface cursor-pointer shadow-[2px_2px_0px_var(--color-ink)]">
                        <div className="flex items-center gap-4">
                          <Truck size={20} aria-hidden="true" className="text-brand-accent-ink shrink-0" />
                          <div>
                            <p className="text-xs font-bold uppercase tracking-tight">Courier Dispatch (Pakistan)</p>
                            <p className="text-[10px] text-brand-text/80">
                              {valuation.isComplimentaryShipping 
                                ? "Complimentary dispatch unlocked (subtotal exceeds Rs. 15,000 PKR)."
                                : "Estimated dispatch within 2–5 business days via courier."}
                            </p>
                            {!valuation.isComplimentaryShipping && valuation.amountNeededForComplimentaryShipping > 0 && (
                              <p className="text-[9px] font-mono text-brand-accent font-bold mt-1">
                                Add Rs. {valuation.amountNeededForComplimentaryShipping.toLocaleString()} PKR more to unlock complimentary dispatch!
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="text-xs font-mono font-black ml-4 shrink-0">
                          {valuation.isComplimentaryShipping ? (
                            <span className="text-brand-accent-ink font-black">COMPLIMENTARY</span>
                          ) : (
                            `Rs. ${valuation.shippingFee.toLocaleString()} PKR`
                          )}
                        </span>
                      </label>
                    </div>

                    <div className="pt-6 flex justify-between">
                      <button
                        type="button"
                        onClick={() => setStep("details")}
                        className="text-[10px] font-bold uppercase tracking-tight opacity-60 hover:opacity-100"
                      >
                        Back
                      </button>
                      <LiquidCarveButton
                        type="button"
                        onClick={() => setStep("payment")}
                        variant="primary"
                        className="py-3.5 text-xs"
                      >
                        Continue to Payment <ArrowRight size={14} />
                      </LiquidCarveButton>
                    </div>
                  </div>
                )}

                {step === "payment" && (
                  <div className="space-y-6">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-mono font-black uppercase text-base tracking-tight">
                          SETTLEMENT PROTOCOL
                        </h3>
                        <span className="text-[9px] font-mono font-black text-brand-bg uppercase tracking-widest bg-brand-text px-2.5 py-0.5 border border-brand-text">
                          DIRECT WEBSITE ORDER
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-brand-text/65 uppercase mt-1">
                        YOUR ORDER IS SAVED DIRECTLY TO OUR STUDIO DATABASE &amp; TRACKED IN YOUR ACCOUNT
                      </p>
                    </div>

                    {/* Website Settlement Method Selector */}
                    <div className="space-y-3">
                      {/* Primary Option 1: Direct Bank Transfer (Website) */}
                      <div
                        className={`border-2 transition-all ${
                          formData.paymentMethod === "bank_transfer"
                            ? "border-brand-accent bg-brand-surface shadow-[4px_4px_0px_var(--color-ink)]"
                            : "border-brand-text/30 bg-brand-surface/70 hover:border-brand-text"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setFormData(prev => ({
                              ...prev,
                              paymentMethod: "bank_transfer",
                              paymentChannel: prev.paymentChannel === "COD" ? "IBFT" : prev.paymentChannel,
                            }))
                          }
                          className="w-full text-left p-4 cursor-pointer space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <div className={`w-6 h-6 flex items-center justify-center shrink-0 border border-brand-text ${
                                formData.paymentMethod === "bank_transfer" ? "bg-brand-accent text-white" : "bg-brand-bg text-brand-text"
                              }`}>
                                <Building2 size={14} />
                              </div>
                              <div>
                                <p className="text-xs font-mono font-black uppercase tracking-tight text-brand-text">
                                  Direct Bank Transfer (IBFT / Raast / Nayapay)
                                </p>
                                <p className="text-[9px] font-mono text-brand-text/65 uppercase">
                                  PLACE ORDER ON WEBSITE &bull; STUDIO CONFIRMS TRANSFER IN LEDGER
                                </p>
                              </div>
                            </div>
                            <span className={`text-[8px] font-mono font-black uppercase px-2 py-0.5 border shrink-0 ${
                              formData.paymentMethod === "bank_transfer"
                                ? "bg-brand-accent text-white border-brand-text"
                                : "bg-brand-bg text-brand-text/60 border-brand-text/30"
                            }`}>
                              {formData.paymentMethod === "bank_transfer" ? "SELECTED" : isCodPaused ? "PRIMARY" : "WEBSITE"}
                            </span>
                          </div>
                          <p className="text-[10px] font-mono text-brand-text/75 pl-8">
                            Reserve your pieces now on the website. If you already transferred, enter your transaction reference below; otherwise leave it blank and settle after studio confirmation.
                          </p>
                        </button>

                        {formData.paymentMethod === "bank_transfer" && (
                          <div className="px-4 pb-4 pt-2 border-t border-brand-text/15 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-brand-bg/60">
                            <div className="space-y-1">
                              <label className="text-[9px] font-mono font-black uppercase text-brand-text/70 block">
                                Preferred Transfer Channel
                              </label>
                              <select
                                name="paymentChannel"
                                value={formData.paymentChannel}
                                onChange={handleChange}
                                className="w-full bg-brand-bg text-brand-text border border-brand-text px-3 py-2 text-xs font-mono font-bold focus:outline-none focus:border-brand-accent"
                              >
                                {BANK_TRANSFER_CHANNELS.map(ch => (
                                  <option key={ch} value={ch}>{ch}</option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[9px] font-mono font-black uppercase text-brand-text/70 block">
                                Transaction / Receipt Ref (Optional)
                              </label>
                              <input
                                type="text"
                                name="paymentReference"
                                maxLength={120}
                                value={formData.paymentReference}
                                onChange={handleChange}
                                placeholder="e.g. RAAST-88412 (or leave blank)"
                                className="w-full bg-brand-bg text-brand-text border border-brand-text px-3 py-2 text-xs font-mono focus:outline-none focus:border-brand-accent"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Cash on Delivery (Website) — Paused or Active */}
                      <button
                        type="button"
                        disabled={isCodPaused}
                        aria-disabled={isCodPaused}
                        onClick={() => {
                          if (isCodPaused) return;
                          setFormData(prev => ({ ...prev, paymentMethod: "cod", paymentChannel: "COD" }));
                        }}
                        className={`w-full text-left p-4 border-2 transition-all space-y-2 ${
                          isCodPaused
                            ? "border-dashed border-brand-text/25 bg-brand-bg/60 opacity-65 cursor-not-allowed"
                            : formData.paymentMethod === "cod"
                            ? "border-brand-accent bg-brand-surface shadow-[4px_4px_0px_var(--color-ink)] cursor-pointer"
                            : "border-brand-text/30 bg-brand-surface/70 hover:border-brand-text cursor-pointer"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-6 h-6 flex items-center justify-center shrink-0 border border-brand-text ${
                              isCodPaused
                                ? "bg-[#ff4500]/10 text-[#ff4500] border-[#ff4500]"
                                : formData.paymentMethod === "cod"
                                ? "bg-brand-accent text-white"
                                : "bg-brand-bg text-brand-text"
                            }`}>
                              <Banknote size={14} />
                            </div>
                            <div>
                              <p className={`text-xs font-mono font-black uppercase tracking-tight text-brand-text ${isCodPaused ? "line-through opacity-75" : ""}`}>
                                Cash on Delivery (COD)
                              </p>
                              <p className="text-[9px] font-mono text-brand-text/65 uppercase">
                                {isCodPaused
                                  ? "TEMPORARILY SUSPENDED // BANK TRANSFER OR WHATSAPP ACTIVE"
                                  : "PAY UPON VERIFIED COURIER ARRIVAL // NO EXTERNAL APP REQUIRED"}
                              </p>
                            </div>
                          </div>
                          <span className={`text-[8px] font-mono font-black uppercase px-2 py-0.5 border shrink-0 ${
                            isCodPaused
                              ? "bg-[#ff4500] text-white border-brand-text"
                              : formData.paymentMethod === "cod"
                              ? "bg-brand-accent text-white border-brand-text"
                              : "bg-brand-bg text-brand-text/60 border-brand-text/30"
                          }`}>
                            {isCodPaused ? "PAUSED" : formData.paymentMethod === "cod" ? "SELECTED" : "PRIMARY"}
                          </span>
                        </div>
                        <p className="text-[10px] font-mono text-brand-text/75 pl-8">
                          {isCodPaused
                            ? (paymentSettings.codPauseReason ||
                              DEFAULT_PAYMENT_SETTINGS.codPauseReason)
                            : "Order is submitted directly on the website. Our studio confirms allocation and posts your courier tracking number inside your account."}
                        </p>
                      </button>

                      {/* Subtle Secondary Option: Optional WhatsApp Coordination */}
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, paymentMethod: "whatsapp_interaction" }))}
                        className={`w-full text-left px-4 py-3 border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          formData.paymentMethod === "whatsapp_interaction"
                            ? "border-brand-text bg-brand-surface shadow-[2px_2px_0px_var(--color-ink)]"
                            : "border-brand-text/20 bg-brand-bg/50 hover:border-brand-text/50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MessageCircle size={14} className="text-brand-text/60 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono font-bold uppercase tracking-tight text-brand-text/85 truncate">
                              Coordinate Payment via WhatsApp ({STUDIO_WHATSAPP_LOCAL_DISPLAY})
                            </p>
                            <p className="text-[9px] font-mono text-brand-text/55 uppercase">
                              STILL SAVES YOUR ORDER ON THE WEBSITE — WHATSAPP LINK AVAILABLE AFTER CONFIRMATION
                            </p>
                          </div>
                        </div>
                        <span className={`text-[8px] font-mono font-black uppercase px-2 py-0.5 border shrink-0 ${
                          formData.paymentMethod === "whatsapp_interaction"
                            ? "bg-brand-text text-brand-bg border-brand-text"
                            : "text-brand-text/55 border-brand-text/25"
                        }`}>
                          {formData.paymentMethod === "whatsapp_interaction" ? "SELECTED" : "OPTIONAL"}
                        </span>
                      </button>

                      {/* Compact Coming-Soon Card Note */}
                      <div className="flex items-center justify-between px-3 py-2 border border-dashed border-brand-text/20 text-[9px] font-mono uppercase text-brand-text/50">
                        <span className="flex items-center gap-1.5">
                          <CreditCard size={12} />
                          <span>Online Card Gateway (Visa / Mastercard / 1Link)</span>
                        </span>
                        <span>COMING SOON</span>
                      </div>
                    </div>

                    {/* Privilege Pass Box (Studio Clearance / Discount Codes) */}
                    <div className="bg-brand-surface p-4 border-2 border-brand-text/20 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <KeyRound size={14} className="text-brand-accent" />
                          <span className="text-xs font-mono font-black uppercase tracking-wider text-brand-text">
                            Privilege Pass
                          </span>
                        </div>
                        <span className="text-[9px] font-mono font-black uppercase tracking-wider text-brand-text/70 bg-brand-bg px-2 py-0.5 border border-brand-text/25">
                          ARCHIVE CLEARANCE
                        </span>
                      </div>

                      {appliedPrivilegePass ? (
                        <div
                          className="p-3 border-2 border-[#ff4500] bg-brand-bg flex items-start sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <CheckCircle2
                              size={16}
                              className={`shrink-0 mt-0.5 ${
                                valuation.isPrivilegePassEligible
                                  ? "text-brand-text"
                                  : "text-[#ff4500]"
                              }`}
                            />
                            <div className="min-w-0">
                              <div
                                className={`text-xs font-mono font-black uppercase tracking-wider ${
                                  valuation.isPrivilegePassEligible
                                    ? "text-brand-text"
                                    : "text-[#ff4500]"
                                }`}
                              >
                                PASS VERIFIED: {appliedPrivilegePass.code} ({formatPassBenefit(appliedPrivilegePass)})
                              </div>
                              <div
                                className={`text-[10px] font-sans mt-0.5 ${
                                  valuation.isPrivilegePassEligible
                                    ? "text-brand-text/85"
                                    : "text-[#ff4500]"
                                }`}
                              >
                                {valuation.isPrivilegePassEligible ? (
                                  <>
                                    <strong>{appliedPrivilegePass.label}</strong>
                                    {valuation.privilegePassDiscountAmount > 0
                                      ? ` — -Rs. ${valuation.privilegePassDiscountAmount.toLocaleString()} PKR`
                                      : ""}
                                    {valuation.isPrivilegePassCapped
                                      ? ` (capped at Rs. ${valuation.privilegePassDiscountCap.toLocaleString()})`
                                      : ""}
                                    {valuation.privilegePassFreeShipping
                                      ? " + complimentary dispatch"
                                      : ""}
                                    .
                                  </>
                                ) : (
                                  valuation.privilegePassIneligibleReason
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleRemovePrivilegePass}
                            className="text-[10px] font-mono font-black uppercase text-[#ff4500] hover:underline cursor-pointer shrink-0"
                          >
                            REMOVE
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              maxLength={32}
                              value={passCodeInput}
                              onChange={(e) => {
                                setPassCodeInput(normalizePassCode(e.target.value));
                                setPassMessage(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleApplyPrivilegePass();
                                }
                              }}
                              placeholder="Enter Privilege Pass code"
                              className="flex-grow bg-brand-bg text-brand-text border border-brand-text/30 px-3 py-2 text-xs font-mono font-black uppercase tracking-[0.1em] focus:outline-none focus:border-brand-accent shadow-[1px_1px_0px_var(--color-ink)]"
                            />
                            <button
                              type="button"
                              onClick={handleApplyPrivilegePass}
                              disabled={isApplyingPass || !passCodeInput.trim()}
                              className="px-4 py-2 bg-brand-text text-brand-bg text-[10px] font-mono font-black uppercase tracking-wider hover:bg-brand-accent hover:text-white disabled:opacity-40 transition-colors cursor-pointer shadow-[2px_2px_0px_var(--color-ink)] whitespace-nowrap"
                            >
                              {isApplyingPass ? "VERIFYING..." : "VERIFY PASS"}
                            </button>
                          </div>

                          {passMessage && (
                            <div
                              className={`p-2.5 text-[10px] flex items-center gap-2 border border-[#ff4500] bg-brand-bg ${
                                passMessage.type === "success"
                                  ? "text-brand-text"
                                  : "text-brand-accent-ink"
                              }`}
                            >
                              {passMessage.type === "success" ? (
                                <CheckCircle2 size={13} className="shrink-0" />
                              ) : (
                                <AlertCircle size={13} className="shrink-0" />
                              )}
                              <span>{passMessage.text}</span>
                            </div>
                          )}

                          <p className="text-[9px] text-brand-text/65 font-sans leading-relaxed">
                            Open to all accounts (old &amp; new), including repeat or re-placed orders. Enter your Studio-issued Privilege Pass code to unlock its assigned concession.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Friend Referral & Referrer Reward Box (Only shown if referral program is active) */}
                    {referralSettings?.isEnabled && (
                      <div className="bg-brand-surface p-4 border border-brand-text/15 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Tag size={14} aria-hidden="true" className="text-brand-accent-ink" />
                            <span className="text-xs font-black uppercase tracking-wider">Referral Program</span>
                          </div>
                          <span className="text-[9px] font-mono font-black uppercase text-brand-accent-ink bg-brand-accent/10 px-2 py-0.5 border border-brand-accent/40">
                            REFERRERS EARN {referralSettings.referrerRewardPercentage}% OFF
                          </span>
                        </div>

                        {/* Logged in User Unlocked Reward Banner */}
                        {user && !appliedReferral && (() => {
                          const ordersCount = userProfile?.referralsCount ?? 0;
                          const visitsCount = userProfile?.referralVisitsCount ?? 0;
                          const unlockCheck = isReferrerRewardUnlocked(ordersCount, visitsCount, referralSettings);

                          if (!unlockCheck.unlocked) return null;

                          return (
                            <div className="p-3 bg-brand-accent/10 border-2 border-brand-accent-ink flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2">
                                <Gift size={16} aria-hidden="true" className="text-brand-accent-ink shrink-0" />
                                <div>
                                  <div className="text-xs font-mono font-black uppercase text-brand-accent-ink">
                                    REWARD UNLOCKED ({unlockCheck.reason === "orders" ? `${ordersCount} ORDERS MET` : `${visitsCount} VISITS MET`})!
                                  </div>
                                  <div className="text-[10px] text-brand-text/85">
                                    You met your referral milestone. Claim your {referralSettings.referrerRewardPercentage}% discount!
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const code = userProfile?.referralCode || "SYM-REWARD";
                                  setReferralCodeInput(code);
                                  validateReferralCode(code, valuation.subtotal, user.email || formData.email, user.uid, referralSettings).then(res => {
                                    if (res.valid) {
                                      setAppliedReferral({
                                        code: res.referrerCode,
                                        discountAmount: res.discountAmount,
                                        discountPercentage: res.discountPercentage,
                                        message: res.message,
                                        referrerUid: res.referrerUid,
                                        referrerEmail: res.referrerEmail,
                                        isReferrerReward: true
                                      });
                                      if (typeof window !== "undefined" && hasReferralConsent()) {
                                        localStorage.setItem("sym_applied_referral_code", res.referrerCode);
                                      }
                                      setReferralMessage({ type: "success", text: res.message });
                                    }
                                  });
                                }}
                                className="px-3 py-1.5 bg-[#ff4500] text-white font-mono text-[10px] font-black uppercase tracking-wider hover:bg-brand-text hover:text-brand-bg transition-colors shadow-[2px_2px_0px_var(--color-ink)] shrink-0 cursor-pointer"
                              >
                                CLAIM REWARD
                              </button>
                            </div>
                          );
                        })()}

                        {appliedReferral ? (
                          <div className="p-3 border border-[#ff4500] bg-brand-bg flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <CheckCircle2 size={16} className={valuation.referralDiscountAmount > 0 ? "text-brand-text shrink-0" : "text-[#ff4500] shrink-0"} />
                              <div>
                                <div className={`text-xs font-mono font-black uppercase tracking-wider ${
                                  valuation.referralDiscountAmount > 0 ? "text-brand-text" : "text-[#ff4500]"
                                }`}>
                                  {appliedReferral.isReferrerReward
                                    ? `REWARD APPLIED: ${appliedReferral.code} (${appliedReferral.discountPercentage}% OFF)` 
                                    : `FRIEND PRIVILEGE APPLIED: ${appliedReferral.code} (${appliedReferral.discountPercentage}% OFF)`}
                                </div>
                                <div className={`text-[10px] font-sans ${
                                  valuation.referralDiscountAmount > 0 ? "text-brand-text/85" : "text-[#ff4500]"
                                }`}>
                                  {valuation.isReferralEligible
                                    ? (appliedReferral.message || `Privilege activated. -Rs. ${valuation.referralDiscountAmount.toLocaleString()} PKR discounted.`)
                                    : (valuation.referralIneligibleReason || appliedReferral.message)}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleRemoveReferral}
                              className="text-[10px] font-mono font-black uppercase text-[#ff4500] hover:underline cursor-pointer ml-3 shrink-0"
                            >
                              REMOVE
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={referralCodeInput}
                                onChange={(e) => {
                                  setReferralCodeInput(e.target.value.toUpperCase());
                                  setReferralMessage(null);
                                }}
                                placeholder="Enter friend's code or your reward code"
                                className="flex-grow bg-brand-bg text-brand-text border border-brand-text/20 px-3 py-2 text-xs font-mono font-bold uppercase focus:outline-none focus:border-brand-accent shadow-[1px_1px_0px_var(--color-ink)]"
                              />
                              <button
                                type="button"
                                onClick={handleApplyReferral}
                                disabled={isApplyingReferral || !referralCodeInput.trim()}
                                className="px-4 py-2 bg-brand-text text-brand-bg text-[10px] font-mono font-black uppercase tracking-wider hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer shadow-[2px_2px_0px_var(--color-ink)] whitespace-nowrap"
                              >
                                {isApplyingReferral ? "CHECKING..." : "APPLY CODE"}
                              </button>
                            </div>

                            {referralMessage && (
                              <div className={`p-2.5 text-[10px] flex items-center gap-2 bg-brand-bg border border-[#ff4500] ${
                                referralMessage.type === "success" 
                                  ? "text-brand-text" 
                                  : "text-brand-accent-ink"
                              }`}>
                                {referralMessage.type === "success" ? <CheckCircle2 size={13} className="shrink-0" /> : <AlertCircle size={13} className="shrink-0" />}
                                <span>{referralMessage.text}</span>
                              </div>
                            )}

                            <p className="text-[9px] text-brand-text/70 font-sans leading-relaxed">
                              Friends receive {getFriendDiscountPercentage(referralSettings)}% OFF immediately. Referrers unlock {referralSettings.referrerRewardPercentage}% OFF when they reach EITHER {referralSettings.minimumReferrals} friend orders OR {referralSettings.minimumVisits ?? 35} studio visits!
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Order Cost Breakdown */}
                    <div className="bg-brand-surface p-4 border border-brand-text/10 space-y-2.5">
                      <div className="flex justify-between text-xs text-brand-text/70">
                        <span className="font-mono uppercase font-bold text-[10px]">Artifact Subtotal</span>
                        <span className="font-mono font-bold tabular-nums">Rs. {valuation.subtotal.toLocaleString()} PKR</span>
                      </div>

                      {valuation.artifactOfferDiscountAmount > 0 && (
                        <div className="flex justify-between text-xs text-brand-accent font-bold">
                          <span className="flex items-center gap-1 font-mono uppercase text-[10px]">
                            <Percent size={12} />
                            <span>
                              Artifact Offer Savings
                              {valuation.appliedArtifactOffers.length > 0
                                ? ` (${valuation.appliedArtifactOffers.map((o) => `${o.artifactName} · ${o.discountPercentage}%`).join(", ")})`
                                : ""}
                            </span>
                          </span>
                          <span className="font-mono font-black tabular-nums">
                            -Rs. {valuation.artifactOfferDiscountAmount.toLocaleString()} PKR
                          </span>
                        </div>
                      )}

                      {valuation.privilegePassDiscountAmount > 0 && appliedPrivilegePass && (
                        <div className="flex justify-between text-xs text-brand-accent font-bold">
                          <span className="flex items-center gap-1 font-mono uppercase text-[10px]">
                            <KeyRound size={12} />
                            <span>
                              Privilege Pass ({appliedPrivilegePass.code}
                              {appliedPrivilegePass.discountType === "percentage"
                                ? ` • ${appliedPrivilegePass.discountValue}%`
                                : ""}
                              )
                            </span>
                          </span>
                          <span className="font-mono font-black">
                            -Rs. {valuation.privilegePassDiscountAmount.toLocaleString()} PKR
                          </span>
                        </div>
                      )}

                      {valuation.referralDiscountAmount > 0 && (
                        <div className="flex justify-between text-xs text-brand-accent font-bold">
                          <span className="flex items-center gap-1 font-mono uppercase text-[10px]">
                            <Tag size={12} />
                            <span>
                              {appliedReferral?.isReferrerReward
                                ? "Affiliation Reward"
                                : "Referral Privilege"}{" "}
                              ({valuation.referralDiscountPercentage}%)
                            </span>
                          </span>
                          <span className="font-mono font-black">
                            -Rs. {valuation.referralDiscountAmount.toLocaleString()} PKR
                          </span>
                        </div>
                      )}

                      <div className="flex justify-between text-xs text-brand-text/70">
                        <span className="font-mono uppercase font-bold text-[10px]">Atelier Dispatch &amp; Logistics</span>
                        <span className="font-mono font-bold">
                          {valuation.isComplimentaryShipping ? (
                            <span className="text-brand-accent-ink font-black">
                              COMPLIMENTARY{valuation.privilegePassFreeShipping ? " (PASS)" : ""}
                            </span>
                          ) : (
                            `Rs. ${valuation.shippingFee.toLocaleString()} PKR`
                          )}
                        </span>
                      </div>

                      {valuation.totalSavings > 0 && (
                        <div className="flex justify-between text-xs text-brand-text bg-brand-bg p-2 border border-[#ff4500]">
                          <span className="font-mono uppercase font-bold text-[10px]">Total Privileges Saved</span>
                          <span className="font-mono font-black">Rs. {valuation.totalSavings.toLocaleString()} PKR</span>
                        </div>
                      )}

                      <div className="pt-2.5 border-t border-brand-text/10 flex items-center justify-between">
                        <div className="space-y-0.5">
                          <p className="text-xs font-mono font-black uppercase tracking-tight">TOTAL VALUATION</p>
                          <p className="text-[9px] font-mono text-brand-text/60 uppercase">Inclusive of direct packaging and custody deed</p>
                        </div>
                        <span className="text-lg font-mono font-black uppercase text-brand-text">
                          Rs. {valuation.total.toLocaleString()} PKR
                        </span>
                      </div>
                    </div>

                    <div className="p-3.5 bg-brand-surface border-2 border-brand-text flex items-start gap-3">
                      <input
                        id="checkout-policy-consent"
                        type="checkbox"
                        checked={acceptedPolicies}
                        onChange={(e) => {
                          setAcceptedPolicies(e.target.checked);
                          if (submitError) setSubmitError(null);
                        }}
                        required
                        className="mt-0.5 w-4 h-4 accent-[#ff4500] cursor-pointer shrink-0"
                      />
                      <label htmlFor="checkout-policy-consent" className="text-[11px] font-sans text-brand-text/85 cursor-pointer leading-relaxed">
                        I have reviewed and agree to the{" "}
                        <Link to="/terms-and-conditions" onClick={handleCloseModal} className="underline font-bold text-brand-accent-ink hover:text-brand-text">
                          Terms &amp; Conditions
                        </Link>
                        ,{" "}
                        <Link to="/privacy-policy" onClick={handleCloseModal} className="underline font-bold text-brand-accent-ink hover:text-brand-text">
                          Privacy Policy
                        </Link>
                        , and{" "}
                        <Link to="/refund-policy" onClick={handleCloseModal} className="underline font-bold text-brand-accent-ink hover:text-brand-text">
                          7-Day Refund &amp; Return Policy
                        </Link>
                        .
                      </label>
                    </div>

                    {submitError && (
                      <div role="alert" className="p-3.5 border-2 border-[#ff4500] bg-brand-surface text-brand-accent-ink font-mono text-[10px] space-y-2">
                        <div className="flex items-start gap-2 font-bold uppercase">
                          <AlertCircle size={14} aria-hidden="true" className="shrink-0 mt-0.5 text-[#ff4500]" />
                          <span>{submitError}</span>
                        </div>
                        <div className="pl-5">
                          <a
                            href={getWhatsAppUrl(generateWhatsAppMessage())}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-black uppercase underline underline-offset-2 text-brand-accent-ink hover:text-brand-text"
                          >
                            <MessageCircle size={11} aria-hidden="true" />
                            <span>Optional: Send order via WhatsApp ({STUDIO_WHATSAPP_LOCAL_DISPLAY})</span>
                          </a>
                        </div>
                      </div>
                    )}

                    <div className="pt-4 flex flex-col sm:flex-row justify-between items-center gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          setSubmitError(null);
                          setStep("shipping");
                        }}
                        className="text-[10px] font-mono font-black uppercase tracking-wider text-brand-text/80 hover:text-brand-text cursor-pointer"
                      >
                        ← BACK TO LOGISTICS
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full sm:w-auto bg-[#ff4500] text-white hover:bg-brand-text hover:text-brand-bg px-8 py-4 text-xs font-mono font-black uppercase tracking-[0.18em] transition-all flex items-center justify-center gap-2 border-2 border-brand-text shadow-[4px_4px_0px_var(--color-ink)] cursor-pointer disabled:opacity-50"
                      >
                        {isSubmitting ? (
                          "SAVING ORDER TO ARCHIVE..."
                        ) : (
                          <>
                            <ShieldCheck size={16} aria-hidden="true" />
                            <span>
                              {formData.paymentMethod === "whatsapp_interaction"
                                ? "SAVE ORDER & CONTINUE"
                                : `PLACE ORDER • RS. ${valuation.total.toLocaleString()} PKR`}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
