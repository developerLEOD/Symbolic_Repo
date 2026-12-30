/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  ShoppingBag,
  MessageCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  Copy,
  Check,
  Truck,
  Package,
  AlertCircle,
  FileText,
  Archive,
  RotateCcw,
  Trash2,
  Plus,
  Download,
  User as UserIcon,
  MapPin,
  Phone,
  Mail,
  Tag,
  ShieldCheck,
  X,
  ExternalLink,
  Sparkles,
  Flag,
  Send,
  ClipboardCheck,
  Save,
  Banknote,
  ChevronDown,
  ChevronUp,
  Globe,
} from "lucide-react";
import {
  Order,
  OrderPaymentChannel,
  OrderPaymentStatus,
  OrderStatus,
  PaymentSettings,
  QualityCheckReminderInfo,
  WhatsAppVerificationStatus,
  WhatsAppVerificationInfo,
} from "../types";
import {
  fetchAllOrders,
  updateOrderRecord,
  createOrderRecord,
  deleteOrderRecord,
  isOldOrder,
  getOrderAgeDays,
  isOrderTwoMonthsOld,
  isOrderDueForQualityCheck,
  formatOrderQualityAgeLabel,
  getOrderReferenceCode,
  formatRelativeOrderAge,
  formatPaymentMethodLabel,
  isOrderPendingAction,
  isWhatsAppOrder,
} from "../lib/orderService";
import {
  getCachedPaymentSettings,
  getPaymentSettings,
  updatePaymentSettings,
} from "../lib/paymentSettingsService";
import {
  normalizeCustomerWhatsAppPhone,
  buildWhatsAppOrderVerificationMessage,
  buildQualityCheckMessage,
  buildQualityCheckEmailSubject,
  getMailtoUrl,
  parseWhatsAppOrderDirectiveText,
  getWhatsAppUrl,
  StudioWhatsAppTemplateType,
  STUDIO_WHATSAPP_DISPLAY,
} from "../lib/whatsappService";
import {
  releasePrivilegePassRedemption,
  consumePrivilegePassRedemptionAsOwner,
} from "../lib/privilegePassService";
import {
  claimSpecimensForOrder,
  releaseSpecimensForOrder,
} from "../lib/specimenTrackingService";
import {
  claimArtifactOffersForOrder,
  releaseArtifactOffersForOrder,
} from "../lib/artifactOfferService";
import { invalidateUserOrdersCache } from "./UserProfileModal";
import { useAuth } from "../lib/AuthContext";
import { soundManager } from "../lib/soundEffects";

interface OwnerOrdersManagerProps {
  onNotify: (type: "success" | "error", message: string) => void;
  onOrdersCountChange?: (counts: {
    total: number;
    pendingReview: number;
    pendingWa: number;
    newOrders: number;
    dueQualityCheck?: number;
  }) => void;
}

type OrderSubView = "all" | "new" | "pending_review" | "qa_check" | "wa_queue" | "old";
type OrderSortOption = "newest" | "oldest" | "highest_value" | "pending_priority";

const STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: "PENDING",
    badgeClass: "bg-[#ff4500] text-black border-brand-text",
  },
  confirmed: {
    label: "CONFIRMED",
    badgeClass: "bg-black text-white border-brand-text",
  },
  processing: {
    label: "PROCESSING",
    badgeClass: "bg-black text-white border-brand-text",
  },
  shipped: {
    label: "SHIPPED",
    badgeClass: "bg-brand-accent text-white border-brand-text",
  },
  delivered: {
    label: "DELIVERED",
    badgeClass: "bg-black text-white border-brand-text",
  },
  cancelled: {
    label: "CANCELLED",
    badgeClass: "bg-[#ff4500] text-white border-brand-text",
  },
  pending_wa_verification: {
    label: "PENDING (WA)",
    badgeClass: "bg-[#ff4500] text-black border-brand-text",
  },
  wa_verified: {
    label: "WA VERIFIED",
    badgeClass: "bg-[#ff4500] text-black border-brand-text",
  },
};

const PRIMARY_PIPELINE_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
];

const PAYMENT_STATUS_META: Record<
  OrderPaymentStatus,
  { label: string; badgeClass: string }
> = {
  unpaid: {
    label: "UNPAID",
    badgeClass: "bg-white text-black border-black",
  },
  awaiting_confirmation: {
    label: "VERIFY PAYMENT",
    badgeClass: "bg-[#ff4500]/20 text-[#ff4500] border-[#ff4500]",
  },
  paid: {
    label: "PAID",
    badgeClass: "bg-white text-black border-black",
  },
  refunded: {
    label: "REFUNDED",
    badgeClass: "bg-white text-[#ff4500] border-[#ff4500]",
  },
};

const WA_STATUS_META: Record<
  WhatsAppVerificationStatus,
  { label: string; badgeClass: string }
> = {
  unverified: {
    label: "WA: UNVERIFIED",
    badgeClass: "bg-[#ff4500]/20 text-[#ff4500] border-[#ff4500]",
  },
  awaiting_reply: {
    label: "WA: AWAITING REPLY",
    badgeClass: "bg-black/20 text-black border-black",
  },
  verified: {
    label: "WA: VERIFIED",
    badgeClass: "bg-[#ff4500]/20 text-black border-[#000000]",
  },
  flagged: {
    label: "WA: FLAGGED",
    badgeClass: "bg-[#ff4500]/20 text-[#ff4500] border-[#ff4500]",
  },
};

const COURIER_PRESETS = ["TCS", "Leopards", "Trax", "PostEx", "Daewoo FastEx", "Studio Rider"];
const PAYMENT_CHANNELS: OrderPaymentChannel[] = [
  "COD",
  "IBFT",
  "Meezan",
  "Raast",
  "Nayapay",
  "Other",
];

function formatDateTime(ts?: number): string {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

export default function OwnerOrdersManager({
  onNotify,
  onOrdersCountChange,
}: OwnerOrdersManagerProps) {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Filters & view state
  const [subView, setSubView] = useState<OrderSubView>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<OrderSortOption>("newest");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  // Selected order editable fields
  const [paymentStatusInput, setPaymentStatusInput] = useState<OrderPaymentStatus>("unpaid");
  const [waChannel, setWaChannel] = useState<OrderPaymentChannel>("COD");
  const [waPaymentRef, setWaPaymentRef] = useState("");
  const [waNote, setWaNote] = useState("");
  const [waTemplate, setWaTemplate] = useState<StudioWhatsAppTemplateType>("verify_order");
  const [waDraftMessage, setWaDraftMessage] = useState("");
  const [showOptionalWaTools, setShowOptionalWaTools] = useState(false);
  const [courierInput, setCourierInput] = useState("");
  const [trackingInput, setTrackingInput] = useState("");
  const [studioNotesInput, setStudioNotesInput] = useState("");
  const [qaDraftMessage, setQaDraftMessage] = useState("");
  const [qaFeedbackInput, setQaFeedbackInput] = useState("");
  const [showQaQueueBanner, setShowQaQueueBanner] = useState(true);
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  // Copy feedback
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Modals
  const [showWaParserModal, setShowWaParserModal] = useState(false);
  const [waPasteText, setWaPasteText] = useState("");
  const [showManualOrderModal, setShowManualOrderModal] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Manual Order Form State (Studio / Website direct by default; WhatsApp optional)
  const [manualForm, setManualForm] = useState({
    source: "studio_manual" as "studio_manual" | "whatsapp_manual",
    orderNumber: "",
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    country: "Pakistan",
    itemName: "",
    itemMedium: "T-Shirt",
    itemSize: "L",
    itemColor: "",
    itemPrice: 3500,
    itemQty: 1,
    shipping: 500,
    discount: 0,
    paymentChannel: (getCachedPaymentSettings().codPaused !== false ? "IBFT" : "COD") as OrderPaymentChannel,
    paymentStatus: "unpaid" as OrderPaymentStatus,
    paymentReference: "",
    markVerified: true,
    studioNotes: "",
  });

  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(() =>
    getCachedPaymentSettings()
  );
  const [togglingCod, setTogglingCod] = useState(false);
  const isCodPaused = paymentSettings.codPaused !== false;

  const [hasLoadedOrders, setHasLoadedOrders] = useState(false);
  const onOrdersCountChangeRef = useRef(onOrdersCountChange);

  useEffect(() => {
    onOrdersCountChangeRef.current = onOrdersCountChange;
  }, [onOrdersCountChange]);

  useEffect(() => {
    if (!hasLoadedOrders || !onOrdersCountChangeRef.current) return;
    const pendingReview = orders.filter((o) => isOrderPendingAction(o)).length;
    const pendingWa = orders.filter(
      (o) =>
        isWhatsAppOrder(o) &&
        o.status !== "cancelled" &&
        o.status !== "delivered" &&
        (o.status === "pending_wa_verification" ||
          o.whatsappVerification?.status === "unverified" ||
          o.whatsappVerification?.status === "awaiting_reply")
    ).length;
    const newOrders = orders.filter((o) => !isOldOrder(o)).length;
    const dueQualityCheck = orders.filter((o) => isOrderDueForQualityCheck(o)).length;
    onOrdersCountChangeRef.current({
      total: orders.length,
      pendingReview,
      pendingWa,
      newOrders,
      dueQualityCheck,
    });
  }, [orders, hasLoadedOrders]);

  const loadOrders = async (forceServer: boolean = false) => {
    if (forceServer) setSyncing(true);
    else setLoading(true);
    try {
      const list = await fetchAllOrders(forceServer);
      setOrders(list);
      setHasLoadedOrders(true);
      if (list.length > 0 && !selectedOrderId) {
        setSelectedOrderId(list[0].id);
      }
      if (forceServer) {
        soundManager.playSuccess(0.12);
        onNotify("success", `Synced ${list.length} order${list.length === 1 ? "" : "s"} from Firestore.`);
      }
    } catch (err: any) {
      console.error("Failed to load orders:", err);
      onNotify("error", err?.message || "Failed to load orders from Firestore.");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadOrders(false);
    getPaymentSettings(false)
      .then((settings) => {
        setPaymentSettings(settings);
        if (settings.codPaused !== false) {
          setManualForm((prev) =>
            prev.paymentChannel === "COD" ? { ...prev, paymentChannel: "IBFT" } : prev
          );
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleCodPause = async () => {
    setTogglingCod(true);
    soundManager.playClick(0.08);
    try {
      const nextPaused = !isCodPaused;
      const updated = await updatePaymentSettings(
        { codPaused: nextPaused },
        user?.email || "owner"
      );
      setPaymentSettings(updated);
      setManualForm((prev) => ({
        ...prev,
        paymentChannel: nextPaused
          ? prev.paymentChannel === "COD"
            ? "IBFT"
            : prev.paymentChannel
          : prev.paymentChannel,
      }));
      soundManager.playSuccess(0.12);
      onNotify(
        "success",
        nextPaused
          ? "Cash on Delivery (COD) is now PAUSED at checkout."
          : "Cash on Delivery (COD) is now ACTIVE at checkout."
      );
    } catch (err: any) {
      console.error("Failed to update COD status:", err);
      onNotify("error", err?.message || "Failed to update COD checkout status.");
    } finally {
      setTogglingCod(false);
    }
  };

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  // Sync inspector form inputs whenever selectedOrder changes
  useEffect(() => {
    if (!selectedOrder) return;
    setPaymentStatusInput(selectedOrder.paymentStatus || "unpaid");
    setWaChannel(
      selectedOrder.paymentChannel ||
        selectedOrder.whatsappVerification?.paymentChannel ||
        (selectedOrder.paymentMethod === "cod" ? "COD" : "IBFT")
    );
    setWaPaymentRef(
      selectedOrder.paymentReference ||
        selectedOrder.whatsappVerification?.paymentReference ||
        ""
    );
    setWaNote(selectedOrder.whatsappVerification?.note || "");
    setCourierInput(selectedOrder.courierName || "");
    setTrackingInput(selectedOrder.trackingNumber || "");
    setStudioNotesInput(selectedOrder.studioNotes || "");
    setQaDraftMessage(
      selectedOrder.qualityCheckReminder?.messageDraft ||
        buildQualityCheckMessage(selectedOrder, { format: "whatsapp" })
    );
    setQaFeedbackInput(selectedOrder.qualityCheckReminder?.customerFeedback || "");
    setShowOptionalWaTools(isWhatsAppOrder(selectedOrder));

    const defaultTemplate: StudioWhatsAppTemplateType =
      selectedOrder.status === "delivered"
        ? isOrderDueForQualityCheck(selectedOrder)
          ? "quality_check"
          : "delivered"
        : selectedOrder.status === "shipped"
        ? "dispatched"
        : selectedOrder.status === "processing"
        ? "processing"
        : isOrderDueForQualityCheck(selectedOrder)
        ? "quality_check"
        : selectedOrder.status === "confirmed" ||
          selectedOrder.status === "wa_verified" ||
          selectedOrder.whatsappVerification?.status === "verified"
        ? "payment_confirmed"
        : "verify_order";

    setWaTemplate(defaultTemplate);
    setWaDraftMessage(
      buildWhatsAppOrderVerificationMessage(selectedOrder, defaultTemplate, {
        paymentChannel:
          selectedOrder.paymentChannel || selectedOrder.whatsappVerification?.paymentChannel,
        courierName: selectedOrder.courierName,
        trackingNumber: selectedOrder.trackingNumber,
      })
    );
  }, [selectedOrder?.id]);

  // Regenerate draft message when user clicks a preset template button
  const handleSelectTemplate = (tpl: StudioWhatsAppTemplateType) => {
    if (!selectedOrder) return;
    soundManager.playClick(0.06);
    setWaTemplate(tpl);
    setWaDraftMessage(
      buildWhatsAppOrderVerificationMessage(selectedOrder, tpl, {
        paymentChannel: waChannel,
        courierName: courierInput,
        trackingNumber: trackingInput,
        customNote: waNote,
      })
    );
  };

  const mapOrderStatusToWaTemplate = (
    status: OrderStatus
  ): StudioWhatsAppTemplateType | null => {
    if (status === "confirmed" || status === "wa_verified") return "payment_confirmed";
    if (status === "processing") return "processing";
    if (status === "shipped") return "dispatched";
    if (status === "delivered") return "delivered";
    return null;
  };

  // KPI Metrics
  const stats = useMemo(() => {
    const newOrdersList = orders.filter((o) => !isOldOrder(o));
    const oldOrdersList = orders.filter((o) => isOldOrder(o));
    const pendingReviewList = orders.filter((o) => isOrderPendingAction(o));
    const waOrdersList = orders.filter((o) => isWhatsAppOrder(o));
    const confirmedActiveList = orders.filter(
      (o) =>
        o.status === "confirmed" ||
        o.status === "wa_verified" ||
        o.status === "processing" ||
        o.status === "shipped"
    );
    const deliveredList = orders.filter((o) => o.status === "delivered");
    const nonCancelled = orders.filter((o) => o.status !== "cancelled");

    const totalRevenue = nonCancelled.reduce((sum, o) => sum + (o.total || 0), 0);
    const pendingReviewValue = pendingReviewList.reduce((sum, o) => sum + (o.total || 0), 0);
    const totalDiscounts = nonCancelled.reduce((sum, o) => sum + (o.discount || 0), 0);
    const referralOrderCount = nonCancelled.filter((o) => Boolean(o.referralCode)).length;
    const dueQualityCheckList = orders.filter((o) => isOrderDueForQualityCheck(o));
    const twoMonthTotalCount = orders.filter(
      (o) => o.status !== "cancelled" && isOrderTwoMonthsOld(o)
    ).length;

    return {
      total: orders.length,
      newCount: newOrdersList.length,
      oldCount: oldOrdersList.length,
      pendingReviewCount: pendingReviewList.length,
      pendingReviewValue,
      waOrdersCount: waOrdersList.length,
      confirmedActiveCount: confirmedActiveList.length,
      deliveredCount: deliveredList.length,
      totalRevenue,
      totalDiscounts,
      referralOrderCount,
      dueQualityCheckCount: dueQualityCheckList.length,
      twoMonthTotalCount,
    };
  }, [orders]);

  const dueQaOrders = useMemo(() => {
    return orders
      .filter((o) => isOrderDueForQualityCheck(o))
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }, [orders]);

  // Filtered and sorted orders
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = orders.filter((o) => {
      if (subView === "new" && isOldOrder(o)) return false;
      if (subView === "old" && !isOldOrder(o)) return false;
      if (subView === "pending_review" && !isOrderPendingAction(o)) return false;
      if (subView === "qa_check" && (o.status === "cancelled" || !isOrderTwoMonthsOld(o))) {
        return false;
      }
      if (subView === "wa_queue" && !isWhatsAppOrder(o)) return false;

      if (statusFilter !== "all" && o.status !== statusFilter) return false;

      if (!q) return true;
      const refCode = getOrderReferenceCode(o).toLowerCase();
      const fullName = `${o.customerInfo?.firstName || ""} ${o.customerInfo?.lastName || ""}`.toLowerCase();
      const email = (o.customerInfo?.email || "").toLowerCase();
      const phone = (o.customerInfo?.phone || "").toLowerCase();
      const city = (o.customerInfo?.city || "").toLowerCase();
      const tracking = (o.trackingNumber || "").toLowerCase();
      const paymentRef = (o.paymentReference || o.whatsappVerification?.paymentReference || "").toLowerCase();
      const referral = (o.referralCode || "").toLowerCase();
      const passCode = (o.privilegePassCode || "").toLowerCase();
      const itemMatch = (o.items || []).some(
        (it) =>
          (it.name || "").toLowerCase().includes(q) ||
          (it.medium || "").toLowerCase().includes(q)
      );

      return (
        refCode.includes(q) ||
        o.id.toLowerCase().includes(q) ||
        fullName.includes(q) ||
        email.includes(q) ||
        phone.includes(q) ||
        city.includes(q) ||
        tracking.includes(q) ||
        paymentRef.includes(q) ||
        referral.includes(q) ||
        passCode.includes(q) ||
        itemMatch
      );
    });

    const sorted = [...filtered];
    if (sortBy === "oldest") {
      sorted.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    } else if (sortBy === "highest_value") {
      sorted.sort((a, b) => (b.total || 0) - (a.total || 0));
    } else if (sortBy === "pending_priority") {
      const score = (o: Order) => {
        if (o.whatsappVerification?.status === "flagged") return 0;
        if (o.status === "pending" || o.status === "pending_wa_verification") return 1;
        if (o.paymentStatus === "awaiting_confirmation") return 2;
        if (o.status === "confirmed" || o.status === "wa_verified" || o.status === "processing") return 3;
        if (o.status === "shipped") return 4;
        return 5;
      };
      sorted.sort((a, b) => score(a) - score(b) || (b.createdAt || 0) - (a.createdAt || 0));
    } else if (subView === "qa_check" && sortBy === "newest") {
      // In QA Check view, prioritize due orders first, then oldest first
      sorted.sort((a, b) => {
        const aDue = isOrderDueForQualityCheck(a) ? 0 : 1;
        const bDue = isOrderDueForQualityCheck(b) ? 0 : 1;
        if (aDue !== bDue) return aDue - bDue;
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
    } else {
      sorted.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }

    return sorted;
  }, [orders, subView, statusFilter, searchQuery, sortBy]);

  const copyText = (key: string, text: string, label: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    soundManager.playClick(0.06);
    setCopiedField(key);
    onNotify("success", `Copied ${label} to clipboard.`);
    setTimeout(() => setCopiedField(null), 2200);
  };

  const applyLocalOrderPatch = (orderId: string, patch: Partial<Order>) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, ...patch, updatedAt: Date.now() } : o
      )
    );
  };

  const handleStatusChange = async (order: Order, nextStatus: OrderStatus) => {
    setIsSavingOrder(true);
    soundManager.playClick(0.08);
    try {
      const updates: Partial<Order> = {
        status: nextStatus,
        updatedBy: user?.email || "owner",
      };

      if (nextStatus === "confirmed" && !order.confirmedAt) {
        updates.confirmedAt = Date.now();
        updates.confirmedBy = user?.email || "owner";
      }

      // If transitioning to wa_verified, also sync whatsappVerification status
      if (nextStatus === "wa_verified" && order.whatsappVerification?.status !== "verified") {
        updates.whatsappVerification = {
          ...(order.whatsappVerification || { status: "verified" }),
          status: "verified",
          verifiedAt: Date.now(),
          verifiedBy: user?.email || "owner",
          paymentChannel: waChannel,
          paymentReference: waPaymentRef.trim() || undefined,
          note: waNote.trim() || undefined,
        };
      }

      const wasCancelled = order.status === "cancelled";
      const willCancel = nextStatus === "cancelled";
      let passNote = "";

      if (!wasCancelled && willCancel && order.privilegePassCode && !order.privilegePassRedemptionReleased) {
        try {
          await releasePrivilegePassRedemption(order.privilegePassCode);
          updates.privilegePassRedemptionReleased = true;
          passNote = ` (Privilege Pass ${order.privilegePassCode} slot restored)`;
        } catch (passErr) {
          console.warn("Privilege pass release note:", passErr);
        }
      } else if (wasCancelled && !willCancel && order.privilegePassCode && order.privilegePassRedemptionReleased) {
        try {
          await consumePrivilegePassRedemptionAsOwner(order.privilegePassCode);
          updates.privilegePassRedemptionReleased = false;
        } catch (passErr) {
          console.warn("Privilege pass re-consume note:", passErr);
        }
      }

      if (!wasCancelled && willCancel && !order.specimenStockReleased && Array.isArray(order.items) && order.items.length > 0) {
        try {
          await releaseSpecimensForOrder(order.items);
          updates.specimenStockReleased = true;
        } catch (stockErr) {
          console.warn("Specimen stock release note:", stockErr);
        }
      } else if (wasCancelled && !willCancel && order.specimenStockReleased && Array.isArray(order.items) && order.items.length > 0) {
        try {
          await claimSpecimensForOrder(order.items);
          updates.specimenStockReleased = false;
        } catch (stockErr) {
          console.warn("Specimen stock re-claim note:", stockErr);
        }
      }

      if (
        !wasCancelled &&
        willCancel &&
        order.artifactOfferTracked &&
        !order.artifactOfferReleased &&
        Array.isArray(order.artifactOfferClaims) &&
        order.artifactOfferClaims.length > 0
      ) {
        try {
          await releaseArtifactOffersForOrder(order.artifactOfferClaims);
          updates.artifactOfferReleased = true;
        } catch (offerErr) {
          console.warn("Artifact offer quota release note:", offerErr);
        }
      } else if (
        wasCancelled &&
        !willCancel &&
        order.artifactOfferReleased &&
        Array.isArray(order.artifactOfferClaims) &&
        order.artifactOfferClaims.length > 0
      ) {
        try {
          await claimArtifactOffersForOrder(order.artifactOfferClaims, order.id);
          updates.artifactOfferReleased = false;
        } catch (offerErr) {
          console.warn("Artifact offer quota re-claim note:", offerErr);
        }
      }

      await updateOrderRecord(order.id, updates);
      applyLocalOrderPatch(order.id, updates);
      const syncedTpl = mapOrderStatusToWaTemplate(nextStatus);
      if (syncedTpl && selectedOrder?.id === order.id) {
        const updatedOrderView: Order = { ...order, ...updates };
        setWaTemplate(syncedTpl);
        setWaDraftMessage(
          buildWhatsAppOrderVerificationMessage(updatedOrderView, syncedTpl, {
            paymentChannel: waChannel,
            courierName: courierInput,
            trackingNumber: trackingInput,
            customNote: waNote,
          })
        );
      }
      if (order.userId) {
        invalidateUserOrdersCache(order.userId);
      }
      onNotify("success", `Order #${getOrderReferenceCode(order)} moved to ${STATUS_META[nextStatus].label}${passNote}.`);
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to update order status.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleSavePaymentDetails = async (
    order: Order,
    overridePaymentStatus?: OrderPaymentStatus,
    promoteToConfirmed: boolean = false
  ) => {
    setIsSavingOrder(true);
    soundManager.playSuccess(0.12);
    const nextPayStatus = overridePaymentStatus || paymentStatusInput;
    try {
      const trimmedRef = waPaymentRef.trim() || undefined;
      const updates: Partial<Order> = {
        paymentStatus: nextPayStatus,
        paymentChannel: waChannel,
        paymentReference: trimmedRef,
        updatedBy: user?.email || "owner",
      };

      if (promoteToConfirmed && (order.status === "pending" || order.status === "pending_wa_verification")) {
        updates.status = "confirmed";
        updates.confirmedAt = order.confirmedAt || Date.now();
        updates.confirmedBy = user?.email || "owner";
      }

      if (order.whatsappVerification) {
        updates.whatsappVerification = {
          ...order.whatsappVerification,
          paymentChannel: waChannel,
          paymentReference: trimmedRef,
        };
      }

      await updateOrderRecord(order.id, updates);
      applyLocalOrderPatch(order.id, updates);
      setPaymentStatusInput(nextPayStatus);
      onNotify(
        "success",
        promoteToConfirmed
          ? `Order #${getOrderReferenceCode(order)} confirmed & payment updated (${PAYMENT_STATUS_META[nextPayStatus].label}).`
          : `Saved payment status (${PAYMENT_STATUS_META[nextPayStatus].label}) for #${getOrderReferenceCode(order)}.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to save payment details.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleSaveWhatsAppVerification = async (
    order: Order,
    nextWaStatus: WhatsAppVerificationStatus,
    promoteOrderStatus: boolean = false
  ) => {
    setIsSavingOrder(true);
    soundManager.playSuccess(0.12);
    try {
      const nextVerification: WhatsAppVerificationInfo = {
        ...(order.whatsappVerification || { status: nextWaStatus }),
        status: nextWaStatus,
        paymentChannel: waChannel,
        paymentReference: waPaymentRef.trim() || undefined,
        note: waNote.trim() || undefined,
        verifiedAt:
          nextWaStatus === "verified"
            ? order.whatsappVerification?.verifiedAt || Date.now()
            : order.whatsappVerification?.verifiedAt,
        verifiedBy:
          nextWaStatus === "verified" ? user?.email || "owner" : order.whatsappVerification?.verifiedBy,
      };

      const updates: Partial<Order> = {
        whatsappVerification: nextVerification,
        paymentChannel: waChannel,
        paymentReference: waPaymentRef.trim() || undefined,
        updatedBy: user?.email || "owner",
      };

      if (
        promoteOrderStatus &&
        nextWaStatus === "verified" &&
        (order.status === "pending_wa_verification" || order.status === "pending")
      ) {
        updates.status = order.status === "pending_wa_verification" ? "wa_verified" : "confirmed";
        updates.confirmedAt = order.confirmedAt || Date.now();
        updates.confirmedBy = user?.email || "owner";
      }

      await updateOrderRecord(order.id, updates);
      applyLocalOrderPatch(order.id, updates);
      onNotify(
        "success",
        `Order #${getOrderReferenceCode(order)} marked ${WA_STATUS_META[nextWaStatus].label}.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to save WhatsApp verification.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleLogWhatsAppContact = async (order: Order, overrideMessage?: string) => {
    try {
      const currentStatus = order.whatsappVerification?.status || "unverified";
      const nextWaStatus: WhatsAppVerificationStatus =
        currentStatus === "unverified" ? "awaiting_reply" : currentStatus;
      const nextVerification: WhatsAppVerificationInfo = {
        ...(order.whatsappVerification || { status: nextWaStatus }),
        status: nextWaStatus,
        lastContactedAt: Date.now(),
        messageLog: overrideMessage ?? waDraftMessage,
        paymentChannel: waChannel,
        paymentReference: waPaymentRef.trim() || undefined,
        note: waNote.trim() || undefined,
      };
      await updateOrderRecord(order.id, {
        whatsappVerification: nextVerification,
        updatedBy: user?.email || "owner",
      });
      applyLocalOrderPatch(order.id, { whatsappVerification: nextVerification });
    } catch (err) {
      console.warn("Could not log WhatsApp outreach timestamp:", err);
    }
  };

  const buildStatusWhatsAppMessage = (
    order: Order,
    tpl: StudioWhatsAppTemplateType
  ): string =>
    buildWhatsAppOrderVerificationMessage(order, tpl, {
      paymentChannel: waChannel,
      courierName: courierInput || order.courierName,
      trackingNumber: trackingInput || order.trackingNumber,
      customNote: waNote,
    });

  const handleSaveTrackingAndNotes = async (order: Order, alsoMarkShipped: boolean = false) => {
    setIsSavingOrder(true);
    soundManager.playClick(0.08);
    try {
      const updates: Partial<Order> = {
        courierName: courierInput.trim() || undefined,
        trackingNumber: trackingInput.trim() || undefined,
        studioNotes: studioNotesInput.trim() || undefined,
        updatedBy: user?.email || "owner",
      };
      if (alsoMarkShipped) {
        updates.status = "shipped";
      }
      await updateOrderRecord(order.id, updates);
      applyLocalOrderPatch(order.id, updates);
      if (alsoMarkShipped && selectedOrder?.id === order.id) {
        const updatedOrderView: Order = { ...order, ...updates };
        setWaTemplate("dispatched");
        setWaDraftMessage(
          buildWhatsAppOrderVerificationMessage(updatedOrderView, "dispatched", {
            paymentChannel: waChannel,
            courierName: courierInput.trim() || order.courierName,
            trackingNumber: trackingInput.trim() || order.trackingNumber,
            customNote: waNote,
          })
        );
      }
      onNotify(
        "success",
        alsoMarkShipped
          ? `Order #${getOrderReferenceCode(order)} marked SHIPPED with tracking saved.`
          : `Saved dispatch & studio notes for #${getOrderReferenceCode(order)}.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to save dispatch details.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleMarkQualityCheckSent = async (
    order: Order,
    channel: "whatsapp" | "email" | "manual",
    messageText?: string
  ) => {
    setIsSavingOrder(true);
    soundManager.playSuccess(0.12);
    try {
      const draftToStore =
        (messageText ?? (selectedOrder?.id === order.id ? qaDraftMessage : undefined)) ||
        buildQualityCheckMessage(order, {
          format: channel === "email" ? "plain" : "whatsapp",
        });

      const nextQa: QualityCheckReminderInfo = {
        ...(order.qualityCheckReminder || { status: "sent" }),
        status: order.qualityCheckReminder?.status === "responded" ? "responded" : "sent",
        sentAt: Date.now(),
        sentBy: user?.email || "owner",
        channel,
        messageDraft: draftToStore,
      };

      await updateOrderRecord(order.id, {
        qualityCheckReminder: nextQa,
        updatedBy: user?.email || "owner",
      });
      applyLocalOrderPatch(order.id, { qualityCheckReminder: nextQa });
      if (selectedOrder?.id === order.id) {
        setQaDraftMessage(draftToStore);
      }
      onNotify(
        "success",
        `Logged 2-month Quality Assurance check-in (${channel.toUpperCase()}) for #${getOrderReferenceCode(order)}.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to update quality assurance check-in.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleSaveQualityCheckFeedback = async (order: Order) => {
    setIsSavingOrder(true);
    soundManager.playSuccess(0.12);
    try {
      const feedback = qaFeedbackInput.trim();
      const nextQa: QualityCheckReminderInfo = {
        ...(order.qualityCheckReminder || { status: "responded" }),
        status: feedback ? "responded" : order.qualityCheckReminder?.status || "sent",
        customerFeedback: feedback || undefined,
        respondedAt: feedback ? Date.now() : order.qualityCheckReminder?.respondedAt,
        messageDraft: qaDraftMessage || order.qualityCheckReminder?.messageDraft,
      };
      await updateOrderRecord(order.id, {
        qualityCheckReminder: nextQa,
        updatedBy: user?.email || "owner",
      });
      applyLocalOrderPatch(order.id, { qualityCheckReminder: nextQa });
      onNotify(
        "success",
        `Saved fabric & printing quality feedback for #${getOrderReferenceCode(order)}.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to save quality check feedback.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleDismissQualityCheck = async (order: Order, resetToPending: boolean = false) => {
    setIsSavingOrder(true);
    soundManager.playClick(0.08);
    try {
      const nextQa: QualityCheckReminderInfo = resetToPending
        ? {
            status: "pending",
            messageDraft:
              order.qualityCheckReminder?.messageDraft ||
              buildQualityCheckMessage(order, { format: "whatsapp" }),
          }
        : {
            ...(order.qualityCheckReminder || { status: "dismissed" }),
            status: "dismissed",
            dismissedAt: Date.now(),
            dismissedBy: user?.email || "owner",
          };
      await updateOrderRecord(order.id, {
        qualityCheckReminder: nextQa,
        updatedBy: user?.email || "owner",
      });
      applyLocalOrderPatch(order.id, { qualityCheckReminder: nextQa });
      onNotify(
        "success",
        resetToPending
          ? `Reopened 2-month QA reminder for #${getOrderReferenceCode(order)}.`
          : `Dismissed 2-month QA reminder for #${getOrderReferenceCode(order)}.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to update QA reminder status.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleToggleArchive = async (order: Order) => {
    setIsSavingOrder(true);
    soundManager.playClick(0.08);
    const nextArchived = !order.archived;
    try {
      await updateOrderRecord(order.id, {
        archived: nextArchived,
        updatedBy: user?.email || "owner",
      });
      applyLocalOrderPatch(order.id, { archived: nextArchived });
      onNotify(
        "success",
        nextArchived
          ? `Order #${getOrderReferenceCode(order)} moved to Old / Archived.`
          : `Order #${getOrderReferenceCode(order)} restored to Active.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to update archive state.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!orderToDelete) return;
    setIsDeleting(true);
    try {
      let passRestored = false;
      if (
        orderToDelete.privilegePassCode &&
        orderToDelete.status !== "cancelled" &&
        !orderToDelete.privilegePassRedemptionReleased
      ) {
        try {
          await releasePrivilegePassRedemption(orderToDelete.privilegePassCode);
          passRestored = true;
        } catch (passErr) {
          console.warn("Could not restore privilege pass on order delete:", passErr);
        }
      }

      if (
        orderToDelete.status !== "cancelled" &&
        !orderToDelete.specimenStockReleased &&
        Array.isArray(orderToDelete.items) &&
        orderToDelete.items.length > 0
      ) {
        try {
          await releaseSpecimensForOrder(orderToDelete.items);
        } catch (stockErr) {
          console.warn("Could not release specimen stock on order delete:", stockErr);
        }
      }

      if (
        orderToDelete.status !== "cancelled" &&
        orderToDelete.artifactOfferTracked &&
        !orderToDelete.artifactOfferReleased &&
        Array.isArray(orderToDelete.artifactOfferClaims) &&
        orderToDelete.artifactOfferClaims.length > 0
      ) {
        try {
          await releaseArtifactOffersForOrder(orderToDelete.artifactOfferClaims);
        } catch (offerErr) {
          console.warn("Could not release artifact offer quota on order delete:", offerErr);
        }
      }

      await deleteOrderRecord(orderToDelete.id);
      if (orderToDelete.userId) {
        invalidateUserOrdersCache(orderToDelete.userId);
      }
      const remaining = orders.filter((o) => o.id !== orderToDelete.id);
      setOrders(remaining);
      setHasLoadedOrders(true);
      if (selectedOrderId === orderToDelete.id) {
        setSelectedOrderId(remaining[0]?.id || null);
      }
      onNotify(
        "success",
        `Order #${getOrderReferenceCode(orderToDelete)} deleted permanently${
          passRestored ? ` (Privilege Pass ${orderToDelete.privilegePassCode} slot restored)` : ""
        }.`
      );
      setOrderToDelete(null);
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to delete order.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Order Number",
      "Document ID",
      "Source",
      "Created At",
      "Age Group",
      "Status",
      "Payment Method",
      "Payment Status",
      "Payment Channel",
      "Payment Ref",
      "WA Status (Optional)",
      "Customer Name",
      "Phone",
      "Email",
      "Address",
      "City",
      "Country",
      "Items",
      "Subtotal PKR",
      "Discount PKR",
      "Shipping PKR",
      "Total PKR",
      "Privilege Pass",
      "Pass Discount PKR",
      "Referral Code",
      "Courier",
      "Tracking Number",
      "Customer Notes",
      "Studio Notes",
      "QA Check Status",
      "QA Sent At",
      "QA Feedback",
    ];

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "").replace(/"/g, '""');
      return `"${s}"`;
    };

    const rows = filteredOrders.map((o) => {
      const itemsSummary = (o.items || [])
        .map((it) => `${it.name} x${it.quantity}`)
        .join(" | ");
      const qaStatusLabel = o.qualityCheckReminder?.status
        ? o.qualityCheckReminder.status.toUpperCase()
        : isOrderDueForQualityCheck(o)
        ? "DUE (2MO+)"
        : "UNDER 2MO";
      return [
        getOrderReferenceCode(o),
        o.id,
        o.source || "web_checkout",
        formatDateTime(o.createdAt),
        isOldOrder(o) ? "OLD" : "NEW",
        o.status,
        formatPaymentMethodLabel(o.paymentMethod),
        o.paymentStatus || "unpaid",
        o.paymentChannel || o.whatsappVerification?.paymentChannel || "",
        o.paymentReference || o.whatsappVerification?.paymentReference || "",
        o.whatsappVerification?.status || "",
        `${o.customerInfo?.firstName || ""} ${o.customerInfo?.lastName || ""}`.trim(),
        o.customerInfo?.phone || "",
        o.customerInfo?.email || "",
        o.customerInfo?.address || "",
        o.customerInfo?.city || "",
        o.customerInfo?.country || "",
        itemsSummary,
        o.subtotal,
        o.discount,
        o.shipping,
        o.total,
        o.privilegePassCode || "",
        o.privilegePassDiscount ?? 0,
        o.referralCode || "",
        o.courierName || "",
        o.trackingNumber || "",
        o.customerNotes || "",
        o.studioNotes || "",
        qaStatusLabel,
        o.qualityCheckReminder?.sentAt ? formatDateTime(o.qualityCheckReminder.sentAt) : "",
        o.qualityCheckReminder?.customerFeedback || "",
      ]
        .map(escapeCsv)
        .join(",");
    });

    const csv = [headers.map(escapeCsv).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `symbolic-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify("success", `Exported ${filteredOrders.length} orders to CSV.`);
  };

  // Parsed WhatsApp directive preview for modal
  const parsedWaData = useMemo(() => {
    if (!waPasteText.trim()) return null;
    return parseWhatsAppOrderDirectiveText(waPasteText);
  }, [waPasteText]);

  const matchedWaOrder = useMemo(() => {
    if (!parsedWaData) return null;
    if (parsedWaData.orderNumber) {
      const byNum = orders.find(
        (o) =>
          getOrderReferenceCode(o).toUpperCase() === parsedWaData.orderNumber?.toUpperCase() ||
          o.id.toUpperCase() === parsedWaData.orderNumber?.toUpperCase()
      );
      if (byNum) return byNum;
    }
    const cleanPhone = normalizeCustomerWhatsAppPhone(parsedWaData.phone);
    if (cleanPhone) {
      const byPhone = orders.find(
        (o) => normalizeCustomerWhatsAppPhone(o.customerInfo?.phone) === cleanPhone
      );
      if (byPhone) return byPhone;
    }
    if (parsedWaData.email) {
      const byEmail = orders.find(
        (o) => (o.customerInfo?.email || "").toLowerCase() === parsedWaData.email?.toLowerCase()
      );
      if (byEmail) return byEmail;
    }
    return null;
  }, [parsedWaData, orders]);

  const handlePrefillManualFromWa = () => {
    if (!parsedWaData) return;
    const nameParts = (parsedWaData.customerName || "").trim().split(/\s+/);
    const firstItem = parsedWaData.items[0];
    setManualForm((prev) => ({
      ...prev,
      source: "whatsapp_manual",
      orderNumber: parsedWaData.orderNumber || `SYM-${Math.floor(100000 + Math.random() * 900000)}`,
      firstName: nameParts[0] || "",
      lastName: nameParts.slice(1).join(" ") || "",
      phone: parsedWaData.phone || "",
      email: parsedWaData.email || "",
      address: parsedWaData.address || "",
      itemName: firstItem?.name || "Symbolic Artifact",
      itemMedium: firstItem?.medium || "T-Shirt",
      itemQty: firstItem?.quantity || 1,
      itemPrice:
        firstItem && firstItem.valuation > 0
          ? Math.round(firstItem.valuation / (firstItem.quantity || 1))
          : parsedWaData.subtotal || parsedWaData.total || 3500,
      shipping: parsedWaData.shipping ?? 0,
      discount: parsedWaData.discount ?? 0,
      paymentChannel: "IBFT",
      studioNotes: `Imported from WhatsApp message:\n${parsedWaData.rawText.slice(0, 400)}`,
    }));
    setShowWaParserModal(false);
    setShowManualOrderModal(true);
  };

  const handleCreateManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualForm.firstName.trim() || !manualForm.itemName.trim()) {
      onNotify("error", "Customer first name and item name are required.");
      return;
    }
    setIsSavingOrder(true);
    try {
      const subtotal = Number(manualForm.itemPrice) * Number(manualForm.itemQty || 1);
      const shipping = Number(manualForm.shipping || 0);
      const discount = Number(manualForm.discount || 0);
      const total = Math.max(0, subtotal - discount + shipping);
      const orderNo =
        manualForm.orderNumber.trim() || `SYM-${Math.floor(100000 + Math.random() * 900000)}`;
      const isWaSource = manualForm.source === "whatsapp_manual";
      const derivedPaymentMethod = isWaSource
        ? "whatsapp_interaction"
        : manualForm.paymentChannel === "COD"
        ? "cod"
        : "bank_transfer";

      const created = await createOrderRecord({
        orderNumber: orderNo,
        userId: null,
        items: [
          {
            id: `manual-${Date.now()}`,
            productId: `manual-${Date.now()}`,
            name: manualForm.itemName.trim(),
            price: Number(manualForm.itemPrice),
            quantity: Number(manualForm.itemQty || 1),
            image: "/Logo_NoName.webp",
            categoryLabel: manualForm.itemMedium.toUpperCase(),
            medium: manualForm.itemMedium,
            options: {
              ...(manualForm.itemSize ? { Size: manualForm.itemSize } : {}),
              ...(manualForm.itemColor ? { Color: manualForm.itemColor } : {}),
            },
          },
        ],
        subtotal,
        shipping,
        discount,
        total,
        totalSavings: discount,
        isComplimentaryShipping: shipping === 0,
        status: isWaSource
          ? manualForm.markVerified
            ? "wa_verified"
            : "pending_wa_verification"
          : manualForm.markVerified
          ? "confirmed"
          : "pending",
        paymentMethod: derivedPaymentMethod,
        paymentStatus: manualForm.paymentStatus,
        paymentChannel: manualForm.paymentChannel,
        paymentReference: manualForm.paymentReference.trim() || undefined,
        confirmedAt: manualForm.markVerified ? Date.now() : undefined,
        confirmedBy: manualForm.markVerified ? user?.email || "owner" : undefined,
        source: manualForm.source,
        createdAt: Date.now(),
        ...(isWaSource
          ? {
              whatsappVerification: {
                status: manualForm.markVerified ? "verified" : "unverified",
                paymentChannel: manualForm.paymentChannel,
                paymentReference: manualForm.paymentReference.trim() || undefined,
                verifiedAt: manualForm.markVerified ? Date.now() : undefined,
                verifiedBy: manualForm.markVerified ? user?.email || "owner" : undefined,
              },
            }
          : {}),
        studioNotes: manualForm.studioNotes.trim() || undefined,
        customerInfo: {
          firstName: manualForm.firstName.trim(),
          lastName: manualForm.lastName.trim(),
          email: manualForm.email.trim(),
          phone: manualForm.phone.trim(),
          address: manualForm.address.trim(),
          city: manualForm.city.trim(),
          zip: "",
          country: manualForm.country.trim() || "Pakistan",
        },
      });

      setOrders((prev) => [created, ...prev]);
      setHasLoadedOrders(true);
      setSelectedOrderId(created.id);
      setShowManualOrderModal(false);
      setManualForm({
        source: "studio_manual",
        orderNumber: "",
        firstName: "",
        lastName: "",
        phone: "",
        email: "",
        address: "",
        city: "",
        country: "Pakistan",
        itemName: "",
        itemMedium: "T-Shirt",
        itemSize: "L",
        itemColor: "",
        itemPrice: 3500,
        itemQty: 1,
        shipping: 500,
        discount: 0,
        paymentChannel: isCodPaused ? "IBFT" : "COD",
        paymentStatus: "unpaid",
        paymentReference: "",
        markVerified: true,
        studioNotes: "",
      });
      soundManager.playSuccess(0.15);
      onNotify("success", `Saved order #${getOrderReferenceCode(created)} to Firestore.`);
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to log manual order.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const [copiedOrdersJson, setCopiedOrdersJson] = useState(false);

  const handleCopyOrdersJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(filteredOrders, null, 2));
      soundManager.playSuccess(0.12);
      setCopiedOrdersJson(true);
      onNotify("success", `Copied ${filteredOrders.length} order(s) JSON to clipboard.`);
      setTimeout(() => setCopiedOrdersJson(false), 2000);
    } catch {
      onNotify("error", "Could not write orders JSON to clipboard.");
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4 font-mono">
        <RefreshCw size={24} className="animate-spin text-brand-accent" />
        <span className="text-xs font-black uppercase tracking-widest text-brand-text/70">
          LOADING STUDIO ORDER LEDGER...
        </span>
      </div>
    );
  }

  return (
    <div className="w-full px-3 sm:px-6 lg:px-10 xl:px-12 py-6 sm:py-8 space-y-6 font-mono">
      {/* Top Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b-2 border-brand-text pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="text-[9px] font-black uppercase tracking-wider text-brand-accent bg-brand-accent/10 px-2.5 py-0.5 border border-brand-accent/30">
              STUDIO OPERATIONS // FIRESTORE ORDERS
            </span>
            <span className="text-[10px] text-brand-text/60 uppercase">
              PRIMARY: WEBSITE &bull; OPTIONAL WA: {STUDIO_WHATSAPP_DISPLAY}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-brand-text flex items-center gap-2.5">
            <ShoppingBag size={22} className="text-brand-accent" />
            <span>STUDIO ORDER LEDGER</span>
          </h2>
          <p className="text-xs text-brand-text/70 max-w-2xl mt-1 normal-case font-sans">
            Manage website acquisitions stored in Firestore — confirm orders, update payment &amp; fulfillment stages, assign courier tracking, and optionally reach out on WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleCodPause}
            disabled={togglingCod}
            className={`flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#000000] cursor-pointer disabled:opacity-50 ${
              isCodPaused
                ? "bg-[#ff4500] text-black hover:bg-[#ff4500]"
                : "bg-white text-black hover:bg-white"
            }`}
            title={
              isCodPaused
                ? "Cash on Delivery is currently paused at checkout. Click to resume COD."
                : "Cash on Delivery is active at checkout. Click to pause COD."
            }
          >
            <Banknote size={12} />
            <span>
              {togglingCod
                ? "UPDATING COD..."
                : isCodPaused
                ? "COD: PAUSED (RESUME)"
                : "COD: ACTIVE (PAUSE)"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => loadOrders(true)}
            disabled={syncing}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#000000] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={12} className={syncing ? "animate-spin" : ""} />
            <span>{syncing ? "SYNCING..." : "SYNC ORDERS"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.08);
              setShowManualOrderModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-brand-accent text-white hover:brightness-110 text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#000000] cursor-pointer"
          >
            <Plus size={12} />
            <span>LOG ORDER</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.08);
              setShowWaParserModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text/60 bg-brand-surface text-brand-text/80 hover:border-brand-text hover:text-brand-text text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer"
            title="Optional utility: parse an incoming WhatsApp order message"
          >
            <MessageCircle size={12} />
            <span>WA PARSER (OPT)</span>
          </button>

          <button
            type="button"
            onClick={handleCopyOrdersJson}
            disabled={filteredOrders.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#000000] cursor-pointer disabled:opacity-40"
            title="Copy filtered orders JSON to clipboard"
          >
            {copiedOrdersJson ? <Check size={12} className="text-black" /> : <Copy size={12} />}
            <span>{copiedOrdersJson ? "COPIED!" : "COPY JSON"}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-brand-text text-brand-bg hover:bg-black text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#000000] cursor-pointer disabled:opacity-40"
          >
            <Download size={12} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        <div className="p-4 bg-brand-surface border-2 border-brand-text shadow-[3px_3px_0px_#000000]">
          <span className="text-[9px] font-bold uppercase tracking-wider opacity-60 block">
            TOTAL ORDERS
          </span>
          <div className="text-2xl font-black mt-1 text-brand-text">{stats.total}</div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase text-brand-text/70">
            {stats.newCount} NEW // {stats.oldCount} OLD
          </span>
        </div>

        <div className="p-4 bg-[#ff4500]/10 border-2 border-brand-text shadow-[3px_3px_0px_#000000]">
          <span className="text-[9px] font-bold uppercase tracking-wider text-[#ff4500] block">
            PENDING REVIEW
          </span>
          <div className="text-2xl font-black mt-1 text-brand-accent">
            {stats.pendingReviewCount}
          </div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase text-[#ff4500]/80">
            Rs. {stats.pendingReviewValue.toLocaleString()} PKR AWAITING
          </span>
        </div>

        <div className="p-4 bg-black/10 border-2 border-brand-text shadow-[3px_3px_0px_#000000]">
          <span className="text-[9px] font-bold uppercase tracking-wider text-black block">
            CONFIRMED &amp; ACTIVE
          </span>
          <div className="text-2xl font-black mt-1 text-black">
            {stats.confirmedActiveCount}
          </div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase text-black/75">
            IN STUDIO / IN TRANSIT
          </span>
        </div>

        <div className="p-4 bg-brand-surface border-2 border-brand-text shadow-[3px_3px_0px_#000000]">
          <span className="text-[9px] font-bold uppercase tracking-wider opacity-60 block">
            DELIVERED / OLD
          </span>
          <div className="text-2xl font-black mt-1 text-brand-text">
            {stats.deliveredCount}
          </div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase opacity-70">
            {stats.oldCount} IN ARCHIVE LEDGER
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            soundManager.playClick(0.06);
            setSubView("qa_check");
          }}
          className={`p-4 text-left border-2 border-brand-text shadow-[3px_3px_0px_#000000] transition-colors cursor-pointer ${
            stats.dueQualityCheckCount > 0
              ? "bg-[#ff4500]/20 hover:bg-[#ff4500]/30"
              : "bg-brand-surface hover:bg-brand-bg"
          }`}
          title="Filter orders aged 2 months+ for Fabric & Printing Quality Assurance check-ins"
        >
          <span className="text-[9px] font-bold uppercase tracking-wider text-brand-text/80 flex items-center gap-1">
            <ShieldCheck size={11} className="text-brand-accent shrink-0" />
            2MO QUALITY CHECK
          </span>
          <div
            className={`text-2xl font-black mt-1 ${
              stats.dueQualityCheckCount > 0 ? "text-brand-accent" : "text-brand-text"
            }`}
          >
            {stats.dueQualityCheckCount}
          </div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase text-brand-text/75">
            {stats.dueQualityCheckCount > 0
              ? `DUE NOW (${stats.twoMonthTotalCount} 2MO+ TOTAL)`
              : `ALL CAUGHT UP (${stats.twoMonthTotalCount} 2MO+)`}
          </span>
        </button>

        <div className="p-4 bg-brand-surface border-2 border-brand-text shadow-[3px_3px_0px_#000000]">
          <span className="text-[9px] font-bold uppercase tracking-wider opacity-60 block">
            ORDER VOLUME
          </span>
          <div className="text-xl sm:text-2xl font-black mt-1 text-brand-text truncate">
            Rs. {stats.totalRevenue.toLocaleString()}
          </div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase text-brand-accent">
            {stats.referralOrderCount} REFERRAL ORDERS (-Rs. {stats.totalDiscounts.toLocaleString()})
          </span>
        </div>
      </div>

      {/* 2-Month Quality Assurance Reminder Alert Queue */}
      {dueQaOrders.length > 0 && (
        <div className="bg-[#ff4500]/15 border-2 border-brand-text shadow-[4px_4px_0px_#000000]">
          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-brand-text/25">
            <div className="flex items-start sm:items-center gap-2.5">
              <div className="w-8 h-8 bg-brand-accent text-white border-2 border-brand-text flex items-center justify-center shrink-0">
                <ShieldCheck size={16} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-brand-text">
                    2-MONTH QUALITY ASSURANCE REMINDER CHECK ({dueQaOrders.length} ORDER
                    {dueQaOrders.length === 1 ? "" : "S"} DUE)
                  </h3>
                  <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-brand-accent text-white border border-brand-text">
                    60+ DAYS OLD
                  </span>
                </div>
                <p className="text-[11px] text-brand-text/80 normal-case font-sans">
                  These customers placed orders 2+ months ago. Send their personalized check-in asking how the <strong>fabric</strong> and <strong>printing</strong> are holding up.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {subView !== "qa_check" && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.06);
                    setSubView("qa_check");
                  }}
                  className="px-3 py-1.5 bg-brand-text text-brand-bg text-[9.5px] font-black uppercase tracking-wider border border-brand-text hover:bg-brand-accent cursor-pointer"
                >
                  VIEW ALL IN LEDGER
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowQaQueueBanner((prev) => !prev)}
                className="px-2.5 py-1.5 bg-white text-brand-text text-[9.5px] font-black uppercase border border-brand-text hover:bg-brand-surface flex items-center gap-1 cursor-pointer"
              >
                <span>{showQaQueueBanner ? "HIDE QUEUE" : "SHOW QUEUE"}</span>
                {showQaQueueBanner ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            </div>
          </div>

          {showQaQueueBanner && (
            <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {dueQaOrders.slice(0, 6).map((qaOrder) => {
                const qaRef = getOrderReferenceCode(qaOrder);
                const qaName =
                  `${qaOrder.customerInfo?.firstName || ""} ${qaOrder.customerInfo?.lastName || ""}`.trim() ||
                  "Custodian";
                const qaPhone = normalizeCustomerWhatsAppPhone(qaOrder.customerInfo?.phone);
                const qaEmail = (qaOrder.customerInfo?.email || "").trim();
                const qaWaText = buildQualityCheckMessage(qaOrder, { format: "whatsapp" });
                const qaPlainText = buildQualityCheckMessage(qaOrder, { format: "plain" });
                const qaItemsShort = (qaOrder.items || [])
                  .map((it) => `${it.name}${it.medium ? ` (${it.medium})` : ""} ×${it.quantity || 1}`)
                  .join(", ");

                return (
                  <div
                    key={`qa-banner-${qaOrder.id}`}
                    className="bg-brand-bg border-2 border-brand-text p-3 space-y-2.5 shadow-[2px_2px_0px_#000000]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-black text-brand-accent">
                            #{qaRef}
                          </span>
                          <span className="px-1.5 py-0.5 text-[8px] font-black uppercase bg-[#ff4500] text-black border border-brand-text">
                            {formatOrderQualityAgeLabel(qaOrder)}
                          </span>
                        </div>
                        <p className="text-xs font-black uppercase text-brand-text truncate mt-0.5">
                          {qaName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.05);
                          setSelectedOrderId(qaOrder.id);
                        }}
                        className="px-2 py-1 text-[8.5px] font-black uppercase bg-brand-surface border border-brand-text hover:bg-brand-text hover:text-brand-bg shrink-0 cursor-pointer"
                      >
                        INSPECT
                      </button>
                    </div>

                    <p className="text-[10px] text-brand-text/75 line-clamp-2 normal-case font-sans">
                      {qaItemsShort || "Order specimens"}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-brand-text/15">
                      {qaPhone && (
                        <a
                          href={getWhatsAppUrl(qaWaText, qaPhone)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleMarkQualityCheckSent(qaOrder, "whatsapp", qaWaText)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#ff4500] text-black text-[8.5px] font-black uppercase border border-brand-text hover:brightness-95 cursor-pointer"
                        >
                          <MessageCircle size={10} />
                          <span>WHATSAPP QA</span>
                        </a>
                      )}
                      {qaEmail && (
                        <a
                          href={getMailtoUrl(
                            qaEmail,
                            buildQualityCheckEmailSubject(qaOrder),
                            qaPlainText
                          )}
                          onClick={() => handleMarkQualityCheckSent(qaOrder, "email", qaPlainText)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white text-brand-text text-[8.5px] font-black uppercase border border-brand-text hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                        >
                          <Mail size={10} />
                          <span>EMAIL QA</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          copyText(`qa-${qaOrder.id}`, qaWaText, "quality check message");
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-brand-surface text-brand-text text-[8.5px] font-black uppercase border border-brand-text hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                      >
                        {copiedField === `qa-${qaOrder.id}` ? <Check size={10} /> : <Copy size={10} />}
                        <span>{copiedField === `qa-${qaOrder.id}` ? "COPIED" : "COPY"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSavingOrder}
                        onClick={() => handleDismissQualityCheck(qaOrder, false)}
                        className="ml-auto px-2 py-1 text-[8.5px] font-black uppercase text-brand-text/60 hover:text-[#ff4500] cursor-pointer"
                        title="Dismiss 2-month quality check reminder"
                      >
                        DISMISS
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Sub-Views & Search / Filter Toolbar */}
      <div className="bg-brand-surface border-2 border-brand-text p-3 sm:p-4 shadow-[4px_4px_0px_#000000] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Sub-view Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `ALL (${orders.length})` },
                { id: "new", label: `NEW & ACTIVE (${stats.newCount})` },
                { id: "pending_review", label: `PENDING REVIEW (${stats.pendingReviewCount})` },
                {
                  id: "qa_check",
                  label:
                    stats.dueQualityCheckCount > 0
                      ? `2MO QA CHECK (${stats.dueQualityCheckCount} DUE)`
                      : `2MO QA CHECK (${stats.twoMonthTotalCount})`,
                },
                { id: "old", label: `OLD / ARCHIVED (${stats.oldCount})` },
                { id: "wa_queue", label: `WHATSAPP OPT (${stats.waOrdersCount})` },
              ] as Array<{ id: OrderSubView; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundManager.playClick(0.06);
                  setSubView(tab.id);
                }}
                className={`px-3 py-1.5 text-[10px] font-black uppercase tracking-wider border-2 transition-all cursor-pointer ${
                  subView === tab.id
                    ? tab.id === "pending_review" || (tab.id === "qa_check" && stats.dueQualityCheckCount > 0)
                      ? "bg-brand-accent text-white border-brand-text shadow-[2px_2px_0px_#000000]"
                      : "bg-brand-text text-brand-bg border-brand-text shadow-[2px_2px_0px_#000000]"
                    : tab.id === "qa_check" && stats.dueQualityCheckCount > 0
                    ? "bg-[#ff4500]/25 text-brand-text border-brand-text hover:bg-[#ff4500]/40"
                    : tab.id === "wa_queue"
                    ? "bg-brand-bg text-brand-text/60 border-brand-text/40 hover:border-brand-text hover:text-brand-text"
                    : "bg-brand-bg text-brand-text/75 border-brand-text hover:text-brand-text"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Sort & Status */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-brand-bg border-2 border-brand-text px-2.5 py-1.5 text-[10px] font-black uppercase focus:outline-none focus:border-brand-accent cursor-pointer"
              aria-label="Filter by order status"
            >
              <option value="all">STATUS: ALL</option>
              <option value="pending">PENDING</option>
              <option value="confirmed">CONFIRMED</option>
              <option value="processing">PROCESSING</option>
              <option value="shipped">SHIPPED</option>
              <option value="delivered">DELIVERED</option>
              <option value="cancelled">CANCELLED</option>
              <option value="pending_wa_verification">PENDING (WA)</option>
              <option value="wa_verified">WA VERIFIED</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as OrderSortOption)}
              className="bg-brand-bg border-2 border-brand-text px-2.5 py-1.5 text-[10px] font-black uppercase focus:outline-none focus:border-brand-accent cursor-pointer"
              aria-label="Sort orders"
            >
              <option value="newest">SORT: NEWEST FIRST</option>
              <option value="oldest">SORT: OLDEST FIRST</option>
              <option value="pending_priority">SORT: NEEDS ACTION FIRST</option>
              <option value="highest_value">SORT: HIGHEST VALUE</option>
            </select>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text/50"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="SEARCH ORDER # (SYM-...), CUSTOMER NAME, EMAIL, PHONE, CITY, ITEM, PAYMENT REF OR TRACKING #..."
            className="w-full bg-brand-bg border-2 border-brand-text pl-9 pr-9 py-2 text-xs font-bold placeholder:text-brand-text/40 focus:outline-none focus:border-brand-accent"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-brand-text/50 hover:text-brand-text cursor-pointer"
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Master-Detail Orders Workspace */}
      {filteredOrders.length === 0 ? (
        <div className="bg-brand-surface border-2 border-brand-text p-12 text-center shadow-[4px_4px_0px_#000000] space-y-3">
          <ShoppingBag size={32} className="mx-auto text-brand-text/30" />
          <h3 className="text-sm font-black uppercase tracking-wider text-brand-text">
            NO ORDERS MATCH CURRENT FILTER
          </h3>
          <p className="text-xs text-brand-text/60 max-w-md mx-auto normal-case font-sans">
            Try switching filter tabs, clearing your search query, or logging a manual order directly into Firestore.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Order Cards List (Unbounded natural vertical flow) */}
          <div className="lg:col-span-5 space-y-3">
            {filteredOrders.map((order) => {
              const refCode = getOrderReferenceCode(order);
              const isSelected = selectedOrder?.id === order.id;
              const oldFlag = isOldOrder(order);
              const statusMeta = STATUS_META[order.status] || STATUS_META.pending;
              const payMeta = PAYMENT_STATUS_META[order.paymentStatus || "unpaid"];
              const hasWa = isWhatsAppOrder(order);
              const waStatus = order.whatsappVerification?.status;
              const waMeta = waStatus ? WA_STATUS_META[waStatus] : null;
              const fullName =
                `${order.customerInfo?.firstName || ""} ${order.customerInfo?.lastName || ""}`.trim() ||
                "Custodian";
              const totalQty = (order.items || []).reduce(
                (s, it) => s + (it.quantity || 1),
                0
              );
              const isPendingConfirmation =
                order.status === "pending" || order.status === "pending_wa_verification";

              return (
                <div
                  key={order.id}
                  onClick={() => {
                    soundManager.playClick(0.05);
                    setSelectedOrderId(order.id);
                  }}
                  className={`p-4 border-2 border-brand-text transition-all cursor-pointer space-y-2.5 ${
                    isSelected
                      ? "bg-white shadow-[5px_5px_0px_#ff4500] -translate-x-0.5 -translate-y-0.5"
                      : "bg-brand-surface hover:bg-brand-bg shadow-[3px_3px_0px_#000000]"
                  }`}
                >
                  {/* Row 1: Order # + Source + Age tag + Total */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-xs text-brand-accent tracking-wide">
                        #{refCode}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[8px] font-black uppercase border border-brand-text ${
                          oldFlag
                            ? "bg-white text-black"
                            : "bg-brand-text text-brand-bg"
                        }`}
                      >
                        {oldFlag ? "OLD" : "NEW"}
                      </span>
                      {order.source === "whatsapp_manual" ? (
                        <span className="px-1.5 py-0.5 text-[8px] font-black uppercase bg-white text-black border border-black">
                          WA MANUAL
                        </span>
                      ) : order.source === "studio_manual" ? (
                        <span className="px-1.5 py-0.5 text-[8px] font-black uppercase bg-white text-black border border-brand-text/40">
                          STUDIO
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 text-[8px] font-black uppercase bg-brand-bg text-brand-text border border-brand-text/40">
                          WEBSITE
                        </span>
                      )}
                    </div>
                    <span className="font-black text-sm text-brand-text shrink-0">
                      Rs. {(order.total || 0).toLocaleString()}
                    </span>
                  </div>

                  {/* Row 2: Customer + Phone + City */}
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="font-black uppercase text-brand-text truncate">
                        {fullName}
                      </p>
                      <p className="text-[10px] text-brand-text/70 truncate">
                        {order.customerInfo?.phone || "No phone"} &bull;{" "}
                        {order.customerInfo?.city || "City N/A"}
                      </p>
                    </div>
                    <span className="text-[9px] font-bold text-brand-text/60 shrink-0 uppercase">
                      {formatRelativeOrderAge(order.createdAt)}
                    </span>
                  </div>

                  {/* Row 3: Item summary */}
                  <div className="flex items-center gap-2 pt-1 border-t border-brand-text/10">
                    {order.items?.[0]?.image && (
                      <img
                        src={order.items[0].image}
                        alt={order.items[0].name}
                        className="w-8 h-8 object-cover border border-brand-text bg-white shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold uppercase text-brand-text truncate">
                        {order.items?.[0]?.name || "Artifact Order"}
                        {order.items && order.items.length > 1
                          ? ` + ${order.items.length - 1} MORE`
                          : ""}
                      </p>
                      <p className="text-[9px] text-brand-text/60 uppercase">
                        {totalQty} PIECE{totalQty === 1 ? "" : "S"}
                        {order.paymentChannel ? ` • ${order.paymentChannel}` : ""}
                        {order.privilegePassCode ? ` • PASS: ${order.privilegePassCode}` : ""}
                        {order.referralCode ? ` • REF: ${order.referralCode}` : ""}
                        {order.trackingNumber ? ` • TRK: ${order.trackingNumber}` : ""}
                      </p>
                    </div>
                  </div>

                  {/* Row 4: Status & Payment Badges + Quick Confirm */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 text-[8.5px] font-black uppercase border ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[8.5px] font-black uppercase border ${payMeta.badgeClass}`}
                      >
                        {payMeta.label}
                      </span>
                      {hasWa && waMeta && (
                        <span
                          className={`px-2 py-0.5 text-[8.5px] font-black uppercase border ${waMeta.badgeClass}`}
                        >
                          {waMeta.label}
                        </span>
                      )}
                      {isOrderDueForQualityCheck(order) ? (
                        <span className="px-2 py-0.5 text-[8.5px] font-black uppercase border border-brand-text bg-[#ff4500] text-black">
                          2MO QA DUE
                        </span>
                      ) : order.qualityCheckReminder?.status === "responded" ? (
                        <span className="px-2 py-0.5 text-[8.5px] font-black uppercase border border-black bg-white text-black">
                          QA FEEDBACK
                        </span>
                      ) : order.qualityCheckReminder?.status === "sent" ? (
                        <span className="px-2 py-0.5 text-[8.5px] font-black uppercase border border-black bg-white text-black">
                          QA SENT
                        </span>
                      ) : null}
                    </div>

                    {isPendingConfirmation && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedOrderId(order.id);
                          handleStatusChange(order, "confirmed");
                        }}
                        className="px-2 py-0.5 text-[8.5px] font-black uppercase bg-black text-white border border-brand-text hover:bg-brand-text cursor-pointer"
                        title="Confirm this order in Firestore"
                      >
                        ✓ CONFIRM
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Selected Order Dossier & WhatsApp Verification Hub */}
          <div className="lg:col-span-7 lg:sticky lg:top-20">
            {selectedOrder ? (
              <div className="bg-brand-surface border-2 border-brand-text shadow-[6px_6px_0px_#000000] p-5 sm:p-6 space-y-6">
                {/* Dossier Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-brand-text pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg sm:text-xl font-black uppercase text-brand-accent">
                        ORDER #{getOrderReferenceCode(selectedOrder)}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[9px] font-black uppercase border ${
                          STATUS_META[selectedOrder.status]?.badgeClass ||
                          STATUS_META.pending.badgeClass
                        }`}
                      >
                        {STATUS_META[selectedOrder.status]?.label || selectedOrder.status}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[9px] font-black uppercase border ${
                          isOldOrder(selectedOrder)
                            ? "bg-white text-black border-brand-text"
                            : "bg-brand-text text-brand-bg border-brand-text"
                        }`}
                      >
                        {isOldOrder(selectedOrder) ? "OLD / ARCHIVED" : "NEW / ACTIVE"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[10px] text-brand-text/70">
                      <span className="flex items-center gap-1">
                        <Clock size={11} /> CREATED: {formatDateTime(selectedOrder.createdAt)}
                      </span>
                      {selectedOrder.updatedAt && (
                        <span>UPDATED: {formatDateTime(selectedOrder.updatedAt)}</span>
                      )}
                      <span className="text-brand-text/45">DOC: {selectedOrder.id}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSavingOrder}
                      onClick={() => handleToggleArchive(selectedOrder)}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-[9.5px] font-black uppercase border-2 border-brand-text bg-brand-bg hover:bg-brand-text hover:text-brand-bg transition-colors shadow-[2px_2px_0px_#000000] cursor-pointer"
                      title={
                        selectedOrder.archived
                          ? "Restore to New / Active Orders"
                          : "Move to Old / Archived Orders"
                      }
                    >
                      {selectedOrder.archived ? (
                        <>
                          <RotateCcw size={11} /> RESTORE ACTIVE
                        </>
                      ) : (
                        <>
                          <Archive size={11} /> MOVE TO OLD
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setOrderToDelete(selectedOrder)}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-[9.5px] font-black uppercase border-2 border-brand-text bg-white text-[#ff4500] hover:bg-[#ff4500] hover:text-white transition-colors shadow-[2px_2px_0px_#000000] cursor-pointer"
                      title="Delete Order Record"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>

                {/* 1. Fulfillment Pipeline Controls (Website-First) */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-brand-text/70">
                      FULFILLMENT STAGE PIPELINE
                    </span>
                    <span className="text-[9px] font-bold uppercase text-brand-text/55 flex items-center gap-1">
                      <Globe size={10} />
                      {selectedOrder.source === "whatsapp_manual"
                        ? "SOURCE: WHATSAPP MANUAL"
                        : selectedOrder.source === "studio_manual"
                        ? "SOURCE: STUDIO MANUAL"
                        : "SOURCE: WEBSITE CHECKOUT"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-1.5">
                    {PRIMARY_PIPELINE_STATUSES.map((st) => {
                      const active =
                        selectedOrder.status === st ||
                        (st === "pending" && selectedOrder.status === "pending_wa_verification") ||
                        (st === "confirmed" && selectedOrder.status === "wa_verified");
                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={isSavingOrder}
                          onClick={() => handleStatusChange(selectedOrder, st)}
                          className={`px-2 py-2 text-[9px] font-black uppercase border-2 border-brand-text transition-all cursor-pointer text-center ${
                            active
                              ? `${STATUS_META[st].badgeClass} shadow-[2px_2px_0px_#000000]`
                              : "bg-brand-bg text-brand-text/70 hover:text-brand-text hover:bg-white"
                          }`}
                        >
                          {STATUS_META[st].label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick One-Click Status WhatsApp Messages */}
                  <div className="pt-2.5 border-t border-brand-text/15 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[9px] font-black uppercase tracking-wider text-brand-text/65 flex items-center gap-1.5">
                      <MessageCircle size={11} className="text-[#000000]" />
                      WHATSAPP STATUS MESSAGE:
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          {
                            tpl: "payment_confirmed",
                            label: "CONFIRMATION",
                            active:
                              selectedOrder.status === "confirmed" ||
                              selectedOrder.status === "wa_verified",
                          },
                          {
                            tpl: "processing",
                            label: "PROCESSING",
                            active: selectedOrder.status === "processing",
                          },
                          {
                            tpl: "dispatched",
                            label: "DISPATCHED",
                            active: selectedOrder.status === "shipped",
                          },
                          {
                            tpl: "delivered",
                            label: "DELIVERED / THANK YOU",
                            active: selectedOrder.status === "delivered",
                          },
                        ] as Array<{
                          tpl: StudioWhatsAppTemplateType;
                          label: string;
                          active: boolean;
                        }>
                      ).map((item) => {
                        const customerPhoneDigits = normalizeCustomerWhatsAppPhone(
                          selectedOrder.customerInfo?.phone
                        );
                        const statusMsg = buildStatusWhatsAppMessage(selectedOrder, item.tpl);
                        const btnClasses = `inline-flex items-center gap-1 px-2.5 py-1 text-[8.5px] font-black uppercase tracking-wider border border-brand-text transition-colors cursor-pointer ${
                          item.active
                            ? "bg-[#ff4500] text-black shadow-[2px_2px_0px_#000000]"
                            : "bg-brand-bg text-brand-text hover:bg-[#ff4500] hover:text-black"
                        }`;

                        if (customerPhoneDigits) {
                          return (
                            <a
                              key={item.tpl}
                              href={getWhatsAppUrl(statusMsg, customerPhoneDigits)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                soundManager.playClick(0.08);
                                setWaTemplate(item.tpl);
                                setWaDraftMessage(statusMsg);
                                handleLogWhatsAppContact(selectedOrder, statusMsg);
                                onNotify(
                                  "success",
                                  `Opened WhatsApp with ${item.label} message for #${getOrderReferenceCode(selectedOrder)}.`
                                );
                              }}
                              className={btnClasses}
                              title={`Send ${item.label} WhatsApp message`}
                            >
                              <Send size={9.5} />
                              <span>{item.label}</span>
                            </a>
                          );
                        }

                        return (
                          <button
                            key={item.tpl}
                            type="button"
                            onClick={async () => {
                              soundManager.playClick(0.08);
                              setWaTemplate(item.tpl);
                              setWaDraftMessage(statusMsg);
                              await copyText(`wa_${item.tpl}`, statusMsg, `${item.label} WhatsApp message`);
                              onNotify(
                                "success",
                                `No customer phone on file — copied ${item.label} message to clipboard.`
                              );
                            }}
                            className={btnClasses}
                            title={`Copy ${item.label} WhatsApp message`}
                          >
                            <Copy size={9.5} />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setShowOptionalWaTools((v) => !v)}
                        className="px-2 py-1 text-[8.5px] font-black uppercase border border-brand-text/40 text-brand-text/75 hover:border-brand-text hover:text-brand-text cursor-pointer"
                        title="Preview or edit custom WhatsApp draft"
                      >
                        {showOptionalWaTools ? "HIDE DRAFT" : "EDIT DRAFT"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 2. Studio Payment & Settlement Control Panel */}
                <div className="bg-brand-bg border-2 border-brand-text p-4 sm:p-5 space-y-4 shadow-[4px_4px_0px_#000000]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-text/20 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 bg-brand-text text-brand-bg border border-brand-text flex items-center justify-center shrink-0">
                        <Banknote size={15} />
                      </div>
                      <div>
                        <h3 className="text-xs font-black uppercase tracking-wider text-brand-text">
                          STUDIO PAYMENT &amp; ORDER CONFIRMATION
                        </h3>
                        <p className="text-[10px] text-brand-text/65 uppercase">
                          METHOD: <strong className="text-brand-text">{formatPaymentMethodLabel(selectedOrder.paymentMethod)}</strong>
                          {selectedOrder.confirmedAt && (
                            <span className="ml-2 text-black font-bold">
                              &bull; CONFIRMED {formatDateTime(selectedOrder.confirmedAt)}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 text-[9.5px] font-black uppercase border ${
                        PAYMENT_STATUS_META[selectedOrder.paymentStatus || "unpaid"].badgeClass
                      }`}
                    >
                      {PAYMENT_STATUS_META[selectedOrder.paymentStatus || "unpaid"].label}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                        PAYMENT STATUS
                      </label>
                      <select
                        value={paymentStatusInput}
                        onChange={(e) => setPaymentStatusInput(e.target.value as OrderPaymentStatus)}
                        className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-brand-accent"
                      >
                        <option value="unpaid">UNPAID</option>
                        <option value="awaiting_confirmation">AWAITING CONFIRMATION</option>
                        <option value="paid">PAID</option>
                        <option value="refunded">REFUNDED</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                        SETTLEMENT CHANNEL
                      </label>
                      <select
                        value={waChannel}
                        onChange={(e) => setWaChannel(e.target.value as OrderPaymentChannel)}
                        className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-brand-accent"
                      >
                        {PAYMENT_CHANNELS.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                        RECEIPT / TXN REFERENCE
                      </label>
                      <input
                        type="text"
                        value={waPaymentRef}
                        onChange={(e) => setWaPaymentRef(e.target.value)}
                        placeholder="e.g. RAAST-99412 / IBFT ID"
                        className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-brand-accent"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(selectedOrder.status === "pending" ||
                      selectedOrder.status === "pending_wa_verification") && (
                      <button
                        type="button"
                        disabled={isSavingOrder}
                        onClick={() =>
                          handleSavePaymentDetails(selectedOrder, paymentStatusInput, true)
                        }
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-black text-white text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#000000] hover:bg-brand-text cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 size={13} />
                        <span>CONFIRM ORDER</span>
                      </button>
                    )}

                    {selectedOrder.paymentStatus !== "paid" && (
                      <button
                        type="button"
                        disabled={isSavingOrder}
                        onClick={() => handleSavePaymentDetails(selectedOrder, "paid", true)}
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-brand-accent text-white text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#000000] hover:bg-brand-text cursor-pointer disabled:opacity-50"
                      >
                        <Check size={13} />
                        <span>MARK PAID &amp; CONFIRM</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isSavingOrder}
                      onClick={() => handleSavePaymentDetails(selectedOrder)}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-brand-surface text-brand-text text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#000000] hover:bg-brand-text hover:text-brand-bg cursor-pointer disabled:opacity-50"
                    >
                      <Save size={12} />
                      <span>SAVE PAYMENT INFO</span>
                    </button>
                  </div>
                </div>

                {/* 3. Customer Credentials & Shipping Destination */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-brand-bg border-2 border-brand-text p-4 space-y-2">
                    <div className="flex items-center justify-between border-b border-brand-text/20 pb-2">
                      <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                        <UserIcon size={12} className="text-brand-accent" /> POSSESSOR CREDENTIALS
                      </span>
                      {selectedOrder.customerInfo?.phone && (
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              "phone",
                              selectedOrder.customerInfo.phone || "",
                              "customer phone"
                            )
                          }
                          className="text-[9px] font-black uppercase text-brand-accent hover:underline cursor-pointer"
                        >
                          {copiedField === "phone" ? "COPIED" : "COPY PHONE"}
                        </button>
                      )}
                    </div>
                    <p className="text-xs font-black uppercase">
                      {selectedOrder.customerInfo?.firstName}{" "}
                      {selectedOrder.customerInfo?.lastName}
                    </p>
                    <p className="text-[11px] flex items-center gap-1.5 text-brand-text/80 break-all">
                      <Mail size={11} className="shrink-0" />{" "}
                      {selectedOrder.customerInfo?.email || "No email"}
                    </p>
                    <p className="text-[11px] flex items-center gap-1.5 text-brand-text/80">
                      <Phone size={11} className="shrink-0" />{" "}
                      {selectedOrder.customerInfo?.phone || "No phone"}
                    </p>
                    <div className="pt-1 flex flex-wrap gap-1.5 text-[9px] font-bold uppercase text-brand-text/60">
                      <span>ACCOUNT: {selectedOrder.userId ? "REGISTERED" : "GUEST / MANUAL"}</span>
                      {selectedOrder.privilegePassCode && (
                        <span className="text-black bg-white px-1.5 py-0.5 border border-black">
                          PASS: {selectedOrder.privilegePassCode}
                        </span>
                      )}
                      {selectedOrder.referralCode && (
                        <span className="text-brand-accent bg-brand-accent/10 px-1.5 py-0.5 border border-brand-accent/30">
                          REF: {selectedOrder.referralCode}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="bg-brand-bg border-2 border-brand-text p-4 space-y-2">
                    <div className="flex items-center justify-between border-b border-brand-text/20 pb-2">
                      <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                        <MapPin size={12} className="text-brand-accent" /> DISPATCH ADDRESS
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const slip = [
                            `ORDER #${getOrderReferenceCode(selectedOrder)}`,
                            `NAME: ${selectedOrder.customerInfo?.firstName || ""} ${selectedOrder.customerInfo?.lastName || ""}`.trim(),
                            `PHONE: ${selectedOrder.customerInfo?.phone || "N/A"}`,
                            `ADDRESS: ${selectedOrder.customerInfo?.address || ""}, ${selectedOrder.customerInfo?.city || ""} ${selectedOrder.customerInfo?.zip || ""}, ${selectedOrder.customerInfo?.country || ""}`,
                            `ITEMS: ${(selectedOrder.items || []).map((i) => `${i.name} x${i.quantity}`).join(", ")}`,
                            `TOTAL: Rs. ${(selectedOrder.total || 0).toLocaleString()} PKR (${selectedOrder.paymentStatus === "paid" ? "PAID" : selectedOrder.paymentChannel || "COD"})`,
                            ...(selectedOrder.customerNotes ? [`NOTE: ${selectedOrder.customerNotes}`] : []),
                          ].join("\n");
                          copyText("slip", slip, "courier dispatch slip");
                        }}
                        className="text-[9px] font-black uppercase text-brand-accent hover:underline cursor-pointer"
                      >
                        {copiedField === "slip" ? "COPIED SLIP!" : "COPY COURIER SLIP"}
                      </button>
                    </div>
                    <p className="text-[11px] font-bold uppercase leading-relaxed">
                      {selectedOrder.customerInfo?.address || "Address pending confirmation"}
                      <br />
                      {selectedOrder.customerInfo?.city}
                      {selectedOrder.customerInfo?.zip
                        ? ` [${selectedOrder.customerInfo.zip}]`
                        : ""}
                      <br />
                      {selectedOrder.customerInfo?.country || "Pakistan"}
                    </p>
                    {selectedOrder.customerNotes && (
                      <div className="pt-2 border-t border-brand-text/15 text-[10px] text-brand-text/80">
                        <span className="font-black uppercase text-brand-accent block text-[8.5px]">
                          CUSTOMER NOTE:
                        </span>
                        <span className="normal-case font-sans">{selectedOrder.customerNotes}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Itemized Order Artifacts & Financial Matrix */}
                <div className="bg-brand-bg border-2 border-brand-text p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-text/20 pb-2">
                    <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                      <Package size={12} className="text-brand-accent" /> RESERVED ARTIFACTS (
                      {(selectedOrder.items || []).length})
                    </span>
                    <span className="text-[10px] font-black uppercase text-brand-text/60">
                      {formatPaymentMethodLabel(selectedOrder.paymentMethod)}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {(selectedOrder.items || []).map((item, idx) => {
                      const opts = item.options
                        ? Object.entries(item.options).filter(
                            ([, v]) => v && v !== "undefined" && v !== "null"
                          )
                        : [];
                      return (
                        <div
                          key={item.id || idx}
                          className="flex items-start justify-between gap-3 p-2.5 bg-white border border-brand-text/30"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            {item.image && (
                              <img
                                src={item.image}
                                alt={item.name}
                                className="w-12 h-12 object-cover border border-brand-text bg-brand-surface shrink-0"
                              />
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-xs font-black uppercase text-brand-text">
                                {item.name}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] text-brand-text/70 uppercase">
                                {item.medium && (
                                  <span className="bg-brand-surface px-1.5 py-0.5 border border-brand-text/30 font-bold">
                                    {item.medium}
                                  </span>
                                )}
                                <span>QTY: {item.quantity || 1}</span>
                                <span>&bull; UNIT: Rs. {(item.price || 0).toLocaleString()}</span>
                              </div>
                              {opts.length > 0 && (
                                <p className="text-[9.5px] font-bold text-brand-accent uppercase">
                                  {opts.map(([k, v]) => `${k}: ${v}`).join(" • ")}
                                </p>
                              )}
                              {item.isCompleteArtifactSet &&
                                item.includedSpecimens &&
                                item.includedSpecimens.length > 0 && (
                                  <p className="text-[9px] text-brand-text/65 uppercase">
                                    SET INCLUDES:{" "}
                                    {item.includedSpecimens.map((s) => s.medium).join(", ")}
                                  </p>
                                )}
                            </div>
                          </div>
                          <span className="text-xs font-black shrink-0">
                            Rs. {((item.price || 0) * (item.quantity || 1)).toLocaleString()}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Financial Summary */}
                  <div className="pt-3 border-t-2 border-brand-text/20 space-y-1.5 text-xs">
                    <div className="flex justify-between text-brand-text/75">
                      <span>ARTIFACT SUBTOTAL</span>
                      <span className="font-bold">
                        Rs. {(selectedOrder.subtotal || 0).toLocaleString()} PKR
                      </span>
                    </div>
                    {(selectedOrder.artifactOfferDiscount || 0) > 0 && (
                      <div className="flex justify-between text-brand-accent font-bold">
                        <span>
                          ARTIFACT OFFER SAVINGS
                          {selectedOrder.appliedArtifactOffers && selectedOrder.appliedArtifactOffers.length > 0
                            ? ` (${selectedOrder.appliedArtifactOffers.map((o) => `${o.artifactName} -${o.discountPercentage}%`).join(", ")})`
                            : ""}
                        </span>
                        <span className="tabular-nums">
                          -Rs. {(selectedOrder.artifactOfferDiscount || 0).toLocaleString()} PKR
                        </span>
                      </div>
                    )}
                    {selectedOrder.privilegePassCode && (selectedOrder.privilegePassDiscount || 0) > 0 && (
                      <div className="flex justify-between text-black font-bold">
                        <span>
                          PRIVILEGE PASS ({selectedOrder.privilegePassCode}
                          {selectedOrder.privilegePassDiscountType === "percentage" &&
                          selectedOrder.privilegePassDiscountValue
                            ? ` • ${selectedOrder.privilegePassDiscountValue}%`
                            : ""}
                          )
                        </span>
                        <span>-Rs. {(selectedOrder.privilegePassDiscount || 0).toLocaleString()} PKR</span>
                      </div>
                    )}
                    {(() => {
                      const offerDisc = selectedOrder.artifactOfferDiscount || 0;
                      const passDisc = selectedOrder.privilegePassDiscount || 0;
                      const refDisc =
                        typeof selectedOrder.referralDiscount === "number"
                          ? selectedOrder.referralDiscount
                          : Math.max(0, (selectedOrder.discount || 0) - offerDisc - passDisc);
                      if (refDisc <= 0) return null;
                      return (
                        <div className="flex justify-between text-brand-accent font-bold">
                          <span>
                            {selectedOrder.referralCode ? "REFERRAL DISCOUNT" : "CONCESSION DISCOUNT"}{" "}
                            {selectedOrder.referralCode ? `(${selectedOrder.referralCode})` : ""}
                          </span>
                          <span>-Rs. {refDisc.toLocaleString()} PKR</span>
                        </div>
                      );
                    })()}
                    <div className="flex justify-between text-brand-text/75">
                      <span>DISPATCH &amp; LOGISTICS</span>
                      <span className="font-bold">
                        {selectedOrder.shipping === 0
                          ? `COMPLIMENTARY (0 PKR${selectedOrder.privilegePassFreeShipping ? " • PASS" : ""})`
                          : `Rs. ${(selectedOrder.shipping || 0).toLocaleString()} PKR`}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-brand-text text-sm font-black">
                      <span>TOTAL SETTLEMENT</span>
                      <span className="text-brand-accent">
                        Rs. {(selectedOrder.total || 0).toLocaleString()} PKR
                      </span>
                    </div>
                  </div>
                </div>

                {/* 5. Courier Tracking & Internal Studio Notes */}
                <div className="bg-brand-bg border-2 border-brand-text p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-brand-text/20 pb-2">
                    <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                      <Truck size={12} className="text-brand-accent" /> COURIER TRACKING &amp; STUDIO NOTES
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {COURIER_PRESETS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCourierInput(c)}
                        className={`px-2 py-1 text-[9px] font-black uppercase border border-brand-text cursor-pointer ${
                          courierInput === c
                            ? "bg-brand-text text-brand-bg"
                            : "bg-white text-brand-text/75 hover:bg-brand-surface"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                        COURIER SERVICE
                      </label>
                      <input
                        type="text"
                        value={courierInput}
                        onChange={(e) => setCourierInput(e.target.value)}
                        placeholder="e.g. TCS / Leopards / Trax"
                        className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-brand-accent"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                        TRACKING / CN NUMBER
                      </label>
                      <input
                        type="text"
                        value={trackingInput}
                        onChange={(e) => setTrackingInput(e.target.value)}
                        placeholder="e.g. 77291048291"
                        className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-brand-accent"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                      INTERNAL STUDIO NOTES (PRIVATE)
                    </label>
                    <textarea
                      rows={2}
                      value={studioNotesInput}
                      onChange={(e) => setStudioNotesInput(e.target.value)}
                      placeholder="Sizing checks, customer requests, follow-up dates..."
                      className="w-full bg-white border-2 border-brand-text p-2.5 text-xs focus:outline-none focus:border-brand-accent"
                    />
                  </div>

                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={isSavingOrder}
                      onClick={() => handleSaveTrackingAndNotes(selectedOrder, false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-text text-brand-bg text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#000000] hover:bg-black cursor-pointer disabled:opacity-50"
                    >
                      <Save size={12} />
                      <span>SAVE TRACKING &amp; NOTES</span>
                    </button>
                    {selectedOrder.status !== "shipped" &&
                      selectedOrder.status !== "delivered" &&
                      selectedOrder.status !== "cancelled" && (
                        <button
                          type="button"
                          disabled={isSavingOrder}
                          onClick={() => handleSaveTrackingAndNotes(selectedOrder, true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-accent text-white text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#000000] hover:bg-brand-text cursor-pointer disabled:opacity-50"
                        >
                          <Truck size={12} />
                          <span>SAVE &amp; MARK SHIPPED</span>
                        </button>
                      )}
                  </div>
                </div>

                {/* 5B. 2-Month Quality Assurance Check-In (Fabric & Printing) */}
                {selectedOrder.status !== "cancelled" && (() => {
                  const ageDays = getOrderAgeDays(selectedOrder);
                  const isTwoMonths = isOrderTwoMonthsOld(selectedOrder);
                  const isDueQa = isOrderDueForQualityCheck(selectedOrder);
                  const qaStatus = selectedOrder.qualityCheckReminder?.status || "pending";
                  const customerPhoneDigits = normalizeCustomerWhatsAppPhone(
                    selectedOrder.customerInfo?.phone
                  );
                  const customerEmail = (selectedOrder.customerInfo?.email || "").trim();
                  const plainDraftForEmail = qaDraftMessage.replace(/\*/g, "");

                  return (
                    <div
                      className={`border-2 border-brand-text p-4 space-y-3.5 ${
                        isDueQa
                          ? "bg-[#ff4500]/10 shadow-[4px_4px_0px_#ff4500]"
                          : "bg-brand-bg"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-text/20 pb-2.5">
                        <div className="flex items-center gap-2">
                          <div
                            className={`w-7 h-7 border border-brand-text flex items-center justify-center shrink-0 ${
                              isDueQa
                                ? "bg-brand-accent text-white"
                                : "bg-brand-text text-brand-bg"
                            }`}
                          >
                            <ShieldCheck size={15} />
                          </div>
                          <div>
                            <h3 className="text-[10.5px] font-black uppercase tracking-wider text-brand-text">
                              2-MONTH QUALITY ASSURANCE CHECK-IN (FABRIC &amp; PRINTING)
                            </h3>
                            <p className="text-[9.5px] text-brand-text/65 uppercase">
                              ORDER AGE: <strong className="text-brand-text">{ageDays} DAY{ageDays === 1 ? "" : "S"}</strong>
                              {isTwoMonths
                                ? " • ELIGIBLE FOR 2-MONTH CHECK"
                                : ` • ${Math.max(0, 60 - ageDays)} DAY${60 - ageDays === 1 ? "" : "S"} UNTIL 2-MONTH MARK`}
                              {selectedOrder.qualityCheckReminder?.sentAt && (
                                <span className="ml-2 text-black font-bold">
                                  &bull; SENT {formatDateTime(selectedOrder.qualityCheckReminder.sentAt)}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`px-2.5 py-1 text-[9px] font-black uppercase border ${
                            qaStatus === "responded"
                              ? "bg-white text-black border-black"
                              : qaStatus === "sent"
                              ? "bg-white text-black border-black"
                              : qaStatus === "dismissed"
                              ? "bg-white text-black border-black"
                              : isDueQa
                              ? "bg-[#ff4500] text-black border-brand-text"
                              : "bg-brand-surface text-brand-text/70 border-brand-text/40"
                          }`}
                        >
                          {qaStatus === "responded"
                            ? "FEEDBACK LOGGED"
                            : qaStatus === "sent"
                            ? "REMINDER SENT"
                            : qaStatus === "dismissed"
                            ? "DISMISSED"
                            : isDueQa
                            ? "2MO QA DUE"
                            : "SCHEDULED AT 60D"}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-[9px] font-black uppercase text-brand-text/70">
                            PERSONALIZED QUALITY CHECK MESSAGE (NAME + ORDER DETAILS + FABRIC &amp; PRINT)
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.05);
                              setQaDraftMessage(
                                buildQualityCheckMessage(selectedOrder, { format: "whatsapp" })
                              );
                            }}
                            className="text-[9px] font-black uppercase text-brand-accent hover:underline cursor-pointer"
                          >
                            RESET DEFAULT TEMPLATE
                          </button>
                        </div>
                        <textarea
                          rows={7}
                          value={qaDraftMessage}
                          onChange={(e) => setQaDraftMessage(e.target.value)}
                          className="w-full bg-white border-2 border-brand-text p-2.5 text-[11px] leading-relaxed focus:outline-none focus:border-brand-accent font-mono"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {customerPhoneDigits && (
                          <a
                            href={getWhatsAppUrl(qaDraftMessage, customerPhoneDigits)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() =>
                              handleMarkQualityCheckSent(selectedOrder, "whatsapp", qaDraftMessage)
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#ff4500] text-black text-[9.5px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#000000] hover:brightness-95 cursor-pointer"
                          >
                            <Send size={11} />
                            <span>WHATSAPP &amp; MARK SENT</span>
                            <ExternalLink size={10} />
                          </a>
                        )}

                        {customerEmail && (
                          <a
                            href={getMailtoUrl(
                              customerEmail,
                              buildQualityCheckEmailSubject(selectedOrder),
                              plainDraftForEmail
                            )}
                            onClick={() =>
                              handleMarkQualityCheckSent(selectedOrder, "email", plainDraftForEmail)
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-brand-text text-[9.5px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#000000] hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                          >
                            <Mail size={11} />
                            <span>EMAIL &amp; MARK SENT</span>
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => copyText("qa_msg", qaDraftMessage, "quality check message")}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-brand-surface text-brand-text text-[9.5px] font-black uppercase tracking-wider border-2 border-brand-text hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                        >
                          {copiedField === "qa_msg" ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedField === "qa_msg" ? "COPIED!" : "COPY MESSAGE"}</span>
                        </button>

                        {qaStatus !== "sent" && qaStatus !== "responded" && (
                          <button
                            type="button"
                            disabled={isSavingOrder}
                            onClick={() =>
                              handleMarkQualityCheckSent(selectedOrder, "manual", qaDraftMessage)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-brand-text text-brand-bg text-[9.5px] font-black uppercase tracking-wider border-2 border-brand-text hover:bg-brand-accent cursor-pointer disabled:opacity-50"
                          >
                            <ClipboardCheck size={11} />
                            <span>MARK SENT</span>
                          </button>
                        )}

                        {qaStatus !== "dismissed" ? (
                          <button
                            type="button"
                            disabled={isSavingOrder}
                            onClick={() => handleDismissQualityCheck(selectedOrder, false)}
                            className="ml-auto px-2.5 py-2 text-[9px] font-black uppercase text-brand-text/65 hover:text-[#ff4500] cursor-pointer"
                          >
                            DISMISS
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isSavingOrder}
                            onClick={() => handleDismissQualityCheck(selectedOrder, true)}
                            className="ml-auto px-2.5 py-2 text-[9px] font-black uppercase text-brand-accent hover:underline cursor-pointer"
                          >
                            REOPEN QA CHECK
                          </button>
                        )}
                      </div>

                      {/* Customer Fabric & Printing Feedback Log */}
                      <div className="pt-2.5 border-t border-brand-text/15 space-y-1.5">
                        <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                          CUSTOMER FABRIC &amp; PRINTING FEEDBACK LOG
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={qaFeedbackInput}
                            onChange={(e) => setQaFeedbackInput(e.target.value)}
                            placeholder="Record customer response (e.g. Fabric soft after 6 washes, puff print intact)..."
                            className="flex-1 bg-white border-2 border-brand-text px-2.5 py-1.5 text-xs focus:outline-none focus:border-brand-accent"
                          />
                          <button
                            type="button"
                            disabled={isSavingOrder}
                            onClick={() => handleSaveQualityCheckFeedback(selectedOrder)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-brand-text text-brand-bg text-[9.5px] font-black uppercase tracking-wider border-2 border-brand-text hover:bg-brand-accent cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            <Save size={11} />
                            <span>SAVE FEEDBACK</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 6. Collapsible Optional WhatsApp Outreach & Verification */}
                <div className="border-2 border-brand-text/40 bg-brand-bg/70">
                  <button
                    type="button"
                    onClick={() => setShowOptionalWaTools((v) => !v)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-brand-bg transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <MessageCircle size={14} className="text-brand-text/70 shrink-0" />
                      <span className="text-[10px] font-black uppercase tracking-wider text-brand-text/80">
                        OPTIONAL // WHATSAPP MESSAGING &amp; VERIFICATION
                      </span>
                      {selectedOrder.whatsappVerification?.status && (
                        <span
                          className={`px-2 py-0.5 text-[8.5px] font-black uppercase border ${
                            WA_STATUS_META[selectedOrder.whatsappVerification.status].badgeClass
                          }`}
                        >
                          {WA_STATUS_META[selectedOrder.whatsappVerification.status].label}
                        </span>
                      )}
                    </div>
                    {showOptionalWaTools ? (
                      <ChevronUp size={14} className="text-brand-text/60" />
                    ) : (
                      <ChevronDown size={14} className="text-brand-text/60" />
                    )}
                  </button>

                  {showOptionalWaTools && (
                    <div className="px-4 pb-4 pt-3 border-t border-brand-text/20 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-brand-text/70">
                        <span>
                          CUSTOMER PHONE:{" "}
                          <strong className="text-brand-text">
                            {selectedOrder.customerInfo?.phone || "NOT PROVIDED"}
                          </strong>
                        </span>
                        {selectedOrder.whatsappVerification?.lastContactedAt && (
                          <span className="text-black font-bold uppercase">
                            LAST SENT: {formatDateTime(selectedOrder.whatsappVerification.lastContactedAt)}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                          WHATSAPP REMARK (OPTIONAL)
                        </label>
                        <input
                          type="text"
                          value={waNote}
                          onChange={(e) => setWaNote(e.target.value)}
                          placeholder="Optional note about WhatsApp message..."
                          className="w-full bg-white border border-brand-text px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-brand-accent"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isSavingOrder}
                          onClick={() =>
                            handleSaveWhatsAppVerification(selectedOrder, "verified", true)
                          }
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface text-brand-text text-[9.5px] font-black uppercase tracking-wider border border-brand-text hover:bg-[#ff4500] hover:text-black cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 size={12} />
                          <span>MARK WA VERIFIED</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSavingOrder}
                          onClick={() =>
                            handleSaveWhatsAppVerification(selectedOrder, "awaiting_reply", false)
                          }
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-white text-black text-[9.5px] font-black uppercase tracking-wider border border-brand-text/60 hover:bg-white cursor-pointer disabled:opacity-50"
                        >
                          <Clock size={11} />
                          <span>AWAITING REPLY</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSavingOrder}
                          onClick={() =>
                            handleSaveWhatsAppVerification(selectedOrder, "flagged", false)
                          }
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-white text-[#ff4500] text-[9.5px] font-black uppercase tracking-wider border border-brand-text/60 hover:bg-white cursor-pointer disabled:opacity-50"
                        >
                          <Flag size={11} />
                          <span>FLAG / HOLD</span>
                        </button>
                      </div>

                      <div className="pt-2 border-t border-brand-text/15 space-y-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: "verify_order", label: "1. Confirm Request" },
                              { id: "payment_details", label: "2. Payment Info" },
                              { id: "payment_confirmed", label: "3. Confirmation" },
                              { id: "processing", label: "4. Processing" },
                              { id: "dispatched", label: "5. Dispatched" },
                              { id: "delivered", label: "6. Delivered / Thank You" },
                              { id: "follow_up", label: "7. Follow Up" },
                              { id: "quality_check", label: "8. 2Mo Quality Check" },
                            ] as Array<{ id: StudioWhatsAppTemplateType; label: string }>
                          ).map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => handleSelectTemplate(tpl.id)}
                              className={`px-2.5 py-1 text-[9px] font-black uppercase border border-brand-text transition-colors cursor-pointer ${
                                waTemplate === tpl.id
                                  ? "bg-brand-text text-brand-bg"
                                  : "bg-white text-brand-text/80 hover:bg-brand-surface"
                              }`}
                            >
                              {tpl.label}
                            </button>
                          ))}
                        </div>

                        <textarea
                          rows={4}
                          value={waDraftMessage}
                          onChange={(e) => setWaDraftMessage(e.target.value)}
                          className="w-full bg-white border border-brand-text p-2.5 text-[11px] leading-relaxed focus:outline-none focus:border-brand-accent font-mono"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          {normalizeCustomerWhatsAppPhone(selectedOrder.customerInfo?.phone) ? (
                            <a
                              href={getWhatsAppUrl(
                                waDraftMessage,
                                normalizeCustomerWhatsAppPhone(selectedOrder.customerInfo?.phone)
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => handleLogWhatsAppContact(selectedOrder)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-text text-brand-bg text-[9.5px] font-black uppercase tracking-wider border border-brand-text hover:bg-[#ff4500] hover:text-black transition-colors cursor-pointer"
                            >
                              <Send size={11} />
                              <span>
                                OPEN WHATSAPP ({normalizeCustomerWhatsAppPhone(selectedOrder.customerInfo?.phone)})
                              </span>
                              <ExternalLink size={10} />
                            </a>
                          ) : (
                            <span className="text-[10px] font-bold text-[#ff4500] bg-white px-3 py-1.5 border border-[#ff4500]">
                              NO CUSTOMER PHONE ON FILE
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => copyText("wa_msg", waDraftMessage, "message text")}
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white text-brand-text text-[9.5px] font-black uppercase tracking-wider border border-brand-text hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                          >
                            {copiedField === "wa_msg" ? <Check size={11} /> : <Copy size={11} />}
                            <span>{copiedField === "wa_msg" ? "COPIED!" : "COPY MESSAGE"}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-brand-surface border-2 border-brand-text p-12 text-center shadow-[4px_4px_0px_#000000]">
                <p className="text-xs font-black uppercase text-brand-text/60">
                  SELECT AN ORDER FROM THE LEDGER TO INSPECT &amp; VERIFY
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 1: WhatsApp Message Parser & Verifier */}
      {showWaParserModal && (
        <div className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 font-mono overflow-hidden">
          <div className="bg-brand-bg border-2 border-brand-text p-4 sm:p-6 max-w-2xl w-full shadow-[6px_6px_0px_#000000] sm:shadow-[8px_8px_0px_#000000] space-y-4 sm:space-y-5 max-h-[82dvh] sm:max-h-[88dvh] overflow-y-auto overscroll-contain">
            <div className="sticky -top-4 sm:-top-6 -mx-4 sm:-mx-6 px-4 sm:px-6 pt-3 pb-3 bg-brand-bg z-10 flex items-center justify-between border-b-2 border-brand-text">
              <div className="flex items-center gap-2">
                <MessageCircle size={18} className="text-[#000000]" />
                <h3 className="text-sm font-black uppercase tracking-wider">
                  PASTE &amp; VERIFY WHATSAPP ORDER MESSAGE
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowWaParserModal(false)}
                className="p-1 border border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <p className="text-xs text-brand-text/75 normal-case font-sans">
              Paste the WhatsApp order directive or customer reply you received on{" "}
              <strong>{STUDIO_WHATSAPP_DISPLAY}</strong>. We will automatically extract the Order #, phone, items, and total, and match it against Firestore.
            </p>

            <textarea
              rows={7}
              value={waPasteText}
              onChange={(e) => setWaPasteText(e.target.value)}
              placeholder="Paste incoming WhatsApp message here (e.g. *ORDER REGISTRY:* #SYM-123456 ...)"
              className="w-full bg-white border-2 border-brand-text p-3 text-xs font-mono focus:outline-none focus:border-brand-accent"
            />

            {parsedWaData && (
              <div className="bg-brand-surface border-2 border-brand-text p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-text/20 pb-2">
                  <span className="text-[10px] font-black uppercase text-brand-accent">
                    EXTRACTED SIGNAL
                  </span>
                  {matchedWaOrder ? (
                    <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-[#ff4500] text-black border border-brand-text">
                      MATCHED IN FIRESTORE: #{getOrderReferenceCode(matchedWaOrder)}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-white text-black border border-brand-text">
                      NO EXISTING ORDER MATCHED
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-[9px] text-brand-text/60 block">ORDER #</span>
                    <strong>{parsedWaData.orderNumber || "Not detected"}</strong>
                  </div>
                  <div>
                    <span className="text-[9px] text-brand-text/60 block">PARSED TOTAL</span>
                    <strong>
                      {parsedWaData.total !== undefined
                        ? `Rs. ${parsedWaData.total.toLocaleString()} PKR`
                        : "Not detected"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[9px] text-brand-text/60 block">CUSTOMER</span>
                    <strong>{parsedWaData.customerName || "Not detected"}</strong>
                  </div>
                  <div>
                    <span className="text-[9px] text-brand-text/60 block">PHONE</span>
                    <strong>{parsedWaData.phone || "Not detected"}</strong>
                  </div>
                </div>

                {matchedWaOrder ? (
                  <div className="pt-2 border-t border-brand-text/20 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[10px]">
                      DB TOTAL:{" "}
                      <strong>Rs. {(matchedWaOrder.total || 0).toLocaleString()} PKR</strong>
                      {parsedWaData.total !== undefined &&
                        parsedWaData.total !== matchedWaOrder.total && (
                          <span className="ml-2 text-[#ff4500] font-black">
                            (MISMATCH WITH WA TOTAL!)
                          </span>
                        )}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setSelectedOrderId(matchedWaOrder.id);
                        await handleSaveWhatsAppVerification(matchedWaOrder, "verified", true);
                        setShowWaParserModal(false);
                        setWaPasteText("");
                      }}
                      className="px-4 py-2 bg-[#ff4500] text-black text-[10px] font-black uppercase border-2 border-brand-text shadow-[2px_2px_0px_#000000] cursor-pointer"
                    >
                      CONFIRM MATCH &amp; MARK WA VERIFIED
                    </button>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-brand-text/20 flex justify-end">
                    <button
                      type="button"
                      onClick={handlePrefillManualFromWa}
                      className="px-4 py-2 bg-brand-accent text-white text-[10px] font-black uppercase border-2 border-brand-text shadow-[2px_2px_0px_#000000] cursor-pointer"
                    >
                      LOG AS NEW ORDER FROM THIS MSG
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 2: Manual / Direct WhatsApp Order Entry */}
      {showManualOrderModal && (
        <div className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 font-mono overflow-hidden">
          <form
            onSubmit={handleCreateManualOrder}
            className="bg-brand-bg border-2 border-brand-text p-4 sm:p-6 max-w-2xl w-full shadow-[6px_6px_0px_#000000] sm:shadow-[8px_8px_0px_#000000] space-y-3.5 sm:space-y-4 max-h-[82dvh] sm:max-h-[88dvh] overflow-y-auto overscroll-contain"
          >
            <div className="sticky -top-4 sm:-top-6 -mx-4 sm:-mx-6 px-4 sm:px-6 pt-3 pb-3 bg-brand-bg z-10 flex items-center justify-between border-b-2 border-brand-text">
              <div className="flex items-center gap-2">
                <Plus size={18} className="text-brand-accent" />
                <h3 className="text-sm font-black uppercase tracking-wider">
                  LOG MANUAL ORDER TO FIRESTORE
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowManualOrderModal(false)}
                className="p-1 border border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  ORDER SOURCE
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setManualForm({ ...manualForm, source: "studio_manual" })}
                    className={`py-2 px-3 text-[10px] font-black uppercase border-2 border-brand-text cursor-pointer ${
                      manualForm.source === "studio_manual"
                        ? "bg-brand-text text-brand-bg"
                        : "bg-white text-brand-text/70"
                    }`}
                  >
                    STUDIO / DIRECT ORDER
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualForm({ ...manualForm, source: "whatsapp_manual" })}
                    className={`py-2 px-3 text-[10px] font-black uppercase border-2 border-brand-text cursor-pointer ${
                      manualForm.source === "whatsapp_manual"
                        ? "bg-brand-text text-brand-bg"
                        : "bg-white text-brand-text/70"
                    }`}
                  >
                    WHATSAPP (OPTIONAL)
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  ORDER # (AUTO IF BLANK)
                </label>
                <input
                  type="text"
                  value={manualForm.orderNumber}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, orderNumber: e.target.value })
                  }
                  placeholder="SYM-100001"
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  CUSTOMER PHONE *
                </label>
                <input
                  required
                  type="text"
                  value={manualForm.phone}
                  onChange={(e) => setManualForm({ ...manualForm, phone: e.target.value })}
                  placeholder="0300 1234567"
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  FIRST NAME *
                </label>
                <input
                  required
                  type="text"
                  value={manualForm.firstName}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, firstName: e.target.value })
                  }
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  LAST NAME
                </label>
                <input
                  type="text"
                  value={manualForm.lastName}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, lastName: e.target.value })
                  }
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  CITY
                </label>
                <input
                  type="text"
                  value={manualForm.city}
                  onChange={(e) => setManualForm({ ...manualForm, city: e.target.value })}
                  placeholder="Lahore / Karachi / Islamabad"
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  EMAIL (OPTIONAL)
                </label>
                <input
                  type="email"
                  value={manualForm.email}
                  onChange={(e) => setManualForm({ ...manualForm, email: e.target.value })}
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  SHIPPING ADDRESS
                </label>
                <input
                  type="text"
                  value={manualForm.address}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, address: e.target.value })
                  }
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>

              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  ARTIFACT / ITEM NAME *
                </label>
                <input
                  required
                  type="text"
                  value={manualForm.itemName}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, itemName: e.target.value })
                  }
                  placeholder="e.g. SUMUD"
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                    MEDIUM
                  </label>
                  <input
                    type="text"
                    value={manualForm.itemMedium}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, itemMedium: e.target.value })
                    }
                    className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                    SIZE
                  </label>
                  <input
                    type="text"
                    value={manualForm.itemSize}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, itemSize: e.target.value })
                    }
                    className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <div>
                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                    UNIT PRICE (PKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={manualForm.itemPrice}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, itemPrice: Number(e.target.value) })
                    }
                    className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                    QTY
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={manualForm.itemQty}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, itemQty: Number(e.target.value) })
                    }
                    className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                    SHIPPING (PKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={manualForm.shipping}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, shipping: Number(e.target.value) })
                    }
                    className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  PAYMENT CHANNEL
                </label>
                <select
                  value={manualForm.paymentChannel}
                  onChange={(e) =>
                    setManualForm({
                      ...manualForm,
                      paymentChannel: e.target.value as NonNullable<
                        WhatsAppVerificationInfo["paymentChannel"]
                      >,
                    })
                  }
                  className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold"
                >
                  {PAYMENT_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  PAYMENT STATUS
                </label>
                <select
                  value={manualForm.paymentStatus}
                  onChange={(e) =>
                    setManualForm({
                      ...manualForm,
                      paymentStatus: e.target.value as OrderPaymentStatus,
                    })
                  }
                  className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold"
                >
                  <option value="unpaid">UNPAID</option>
                  <option value="awaiting_confirmation">AWAITING CONFIRMATION</option>
                  <option value="paid">PAID</option>
                </select>
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  PAYMENT REF ID (OPTIONAL)
                </label>
                <input
                  type="text"
                  value={manualForm.paymentReference}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, paymentReference: e.target.value })
                  }
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>

              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="manual-wa-verified"
                  type="checkbox"
                  checked={manualForm.markVerified}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, markVerified: e.target.checked })
                  }
                  className="w-4 h-4 accent-brand-accent"
                />
                <label htmlFor="manual-wa-verified" className="text-xs font-black uppercase">
                  {manualForm.source === "whatsapp_manual"
                    ? "MARK IMMEDIATELY AS WHATSAPP VERIFIED"
                    : "MARK IMMEDIATELY AS CONFIRMED"}
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t-2 border-brand-text">
              <button
                type="button"
                onClick={() => setShowManualOrderModal(false)}
                className="px-4 py-2 text-xs font-black uppercase border-2 border-brand-text bg-brand-surface cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="submit"
                disabled={isSavingOrder}
                className="px-5 py-2 text-xs font-black uppercase bg-brand-accent text-white border-2 border-brand-text shadow-[3px_3px_0px_#000000] cursor-pointer disabled:opacity-50"
              >
                {isSavingOrder ? "SAVING..." : "SAVE ORDER TO FIRESTORE"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: Delete Confirmation */}
      {orderToDelete && (
        <div className="fixed inset-0 z-[210] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 font-mono">
          <div className="bg-brand-bg border-2 border-brand-text p-6 max-w-md w-full shadow-[8px_8px_0px_#000000] space-y-5">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-white text-[#ff4500] border-2 border-brand-text shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-black uppercase">DELETE ORDER RECORD</h3>
                <p className="text-xs text-brand-text/80">
                  Permanently remove Order{" "}
                  <strong>#{getOrderReferenceCode(orderToDelete)}</strong> for{" "}
                  <strong>
                    {orderToDelete.customerInfo?.firstName}{" "}
                    {orderToDelete.customerInfo?.lastName}
                  </strong>
                  ?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-3 border-t-2 border-brand-text">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setOrderToDelete(null)}
                className="px-4 py-2 text-xs font-black uppercase border-2 border-brand-text bg-brand-surface cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                className="px-4 py-2 text-xs font-black uppercase bg-[#ff4500] text-white border-2 border-brand-text shadow-[2px_2px_0px_#000000] cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? "DELETING..." : "CONFIRM DELETE"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
