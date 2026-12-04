/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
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
} from "lucide-react";
import {
  Order,
  OrderStatus,
  WhatsAppVerificationStatus,
  WhatsAppVerificationInfo,
} from "../types";
import {
  fetchAllOrders,
  updateOrderRecord,
  createOrderRecord,
  deleteOrderRecord,
  isOldOrder,
  getOrderReferenceCode,
  formatRelativeOrderAge,
} from "../lib/orderService";
import {
  normalizeCustomerWhatsAppPhone,
  buildWhatsAppOrderVerificationMessage,
  parseWhatsAppOrderDirectiveText,
  getWhatsAppUrl,
  StudioWhatsAppTemplateType,
  STUDIO_WHATSAPP_DISPLAY,
} from "../lib/whatsappService";
import { useAuth } from "../lib/AuthContext";
import { soundManager } from "../lib/soundEffects";

interface OwnerOrdersManagerProps {
  onNotify: (type: "success" | "error", message: string) => void;
  onOrdersCountChange?: (counts: { total: number; pendingWa: number; newOrders: number }) => void;
}

type OrderSubView = "all" | "new" | "wa_queue" | "old";
type OrderSortOption = "newest" | "oldest" | "highest_value" | "wa_priority";

const STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  pending_wa_verification: {
    label: "PENDING WA VERIFY",
    badgeClass: "bg-amber-500 text-black border-brand-text",
  },
  wa_verified: {
    label: "WA VERIFIED",
    badgeClass: "bg-[#25D366] text-black border-brand-text",
  },
  pending: {
    label: "PENDING",
    badgeClass: "bg-amber-200 text-black border-brand-text",
  },
  processing: {
    label: "PROCESSING",
    badgeClass: "bg-blue-600 text-white border-brand-text",
  },
  shipped: {
    label: "SHIPPED",
    badgeClass: "bg-brand-accent text-white border-brand-text",
  },
  delivered: {
    label: "DELIVERED",
    badgeClass: "bg-emerald-600 text-white border-brand-text",
  },
  cancelled: {
    label: "CANCELLED",
    badgeClass: "bg-red-600 text-white border-brand-text",
  },
};

const WA_STATUS_META: Record<
  WhatsAppVerificationStatus,
  { label: string; badgeClass: string }
> = {
  unverified: {
    label: "WA: UNVERIFIED",
    badgeClass: "bg-amber-500/20 text-amber-900 border-amber-600",
  },
  awaiting_reply: {
    label: "WA: AWAITING REPLY",
    badgeClass: "bg-sky-500/20 text-sky-900 border-sky-600",
  },
  verified: {
    label: "WA: VERIFIED",
    badgeClass: "bg-[#25D366]/20 text-emerald-950 border-[#128C7E]",
  },
  flagged: {
    label: "WA: FLAGGED",
    badgeClass: "bg-red-500/20 text-red-900 border-red-600",
  },
};

const COURIER_PRESETS = ["TCS", "Leopards", "Trax", "PostEx", "Daewoo FastEx", "Studio Rider"];
const PAYMENT_CHANNELS: Array<NonNullable<WhatsAppVerificationInfo["paymentChannel"]>> = [
  "IBFT",
  "Meezan",
  "Raast",
  "Nayapay",
  "COD",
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
  const [waChannel, setWaChannel] = useState<NonNullable<WhatsAppVerificationInfo["paymentChannel"]>>("IBFT");
  const [waPaymentRef, setWaPaymentRef] = useState("");
  const [waNote, setWaNote] = useState("");
  const [waTemplate, setWaTemplate] = useState<StudioWhatsAppTemplateType>("verify_order");
  const [waDraftMessage, setWaDraftMessage] = useState("");
  const [courierInput, setCourierInput] = useState("");
  const [trackingInput, setTrackingInput] = useState("");
  const [studioNotesInput, setStudioNotesInput] = useState("");
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  // Copy feedback
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Modals
  const [showWaParserModal, setShowWaParserModal] = useState(false);
  const [waPasteText, setWaPasteText] = useState("");
  const [showManualOrderModal, setShowManualOrderModal] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Manual WhatsApp Order Form State
  const [manualForm, setManualForm] = useState({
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
    paymentChannel: "IBFT" as NonNullable<WhatsAppVerificationInfo["paymentChannel"]>,
    paymentReference: "",
    markVerified: true,
    studioNotes: "",
  });

  const emitCounts = (list: Order[]) => {
    if (!onOrdersCountChange) return;
    const pendingWa = list.filter(
      (o) =>
        o.status === "pending_wa_verification" ||
        o.whatsappVerification?.status === "unverified" ||
        o.whatsappVerification?.status === "awaiting_reply"
    ).length;
    const newOrders = list.filter((o) => !isOldOrder(o)).length;
    onOrdersCountChange({
      total: list.length,
      pendingWa,
      newOrders,
    });
  };

  const loadOrders = async (forceServer: boolean = false) => {
    if (forceServer) setSyncing(true);
    else setLoading(true);
    try {
      const list = await fetchAllOrders(forceServer);
      setOrders(list);
      emitCounts(list);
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
  }, []);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  // Sync inspector form inputs whenever selectedOrder changes
  useEffect(() => {
    if (!selectedOrder) return;
    setWaChannel(selectedOrder.whatsappVerification?.paymentChannel || "IBFT");
    setWaPaymentRef(selectedOrder.whatsappVerification?.paymentReference || "");
    setWaNote(selectedOrder.whatsappVerification?.note || "");
    setCourierInput(selectedOrder.courierName || "");
    setTrackingInput(selectedOrder.trackingNumber || "");
    setStudioNotesInput(selectedOrder.studioNotes || "");

    const defaultTemplate: StudioWhatsAppTemplateType =
      selectedOrder.status === "shipped"
        ? "dispatched"
        : selectedOrder.whatsappVerification?.status === "verified"
        ? "payment_confirmed"
        : "verify_order";

    setWaTemplate(defaultTemplate);
    setWaDraftMessage(
      buildWhatsAppOrderVerificationMessage(selectedOrder, defaultTemplate, {
        paymentChannel: selectedOrder.whatsappVerification?.paymentChannel,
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

  // KPI Metrics
  const stats = useMemo(() => {
    const newOrdersList = orders.filter((o) => !isOldOrder(o));
    const oldOrdersList = orders.filter((o) => isOldOrder(o));
    const pendingWaList = orders.filter(
      (o) =>
        o.status !== "cancelled" &&
        (o.status === "pending_wa_verification" ||
          o.whatsappVerification?.status === "unverified" ||
          o.whatsappVerification?.status === "awaiting_reply")
    );
    const verifiedActiveList = orders.filter(
      (o) =>
        o.status === "wa_verified" ||
        o.status === "processing" ||
        o.status === "shipped"
    );
    const deliveredList = orders.filter((o) => o.status === "delivered");
    const nonCancelled = orders.filter((o) => o.status !== "cancelled");

    const totalRevenue = nonCancelled.reduce((sum, o) => sum + (o.total || 0), 0);
    const pendingWaValue = pendingWaList.reduce((sum, o) => sum + (o.total || 0), 0);
    const totalDiscounts = nonCancelled.reduce((sum, o) => sum + (o.discount || 0), 0);
    const referralOrderCount = nonCancelled.filter((o) => Boolean(o.referralCode)).length;

    return {
      total: orders.length,
      newCount: newOrdersList.length,
      oldCount: oldOrdersList.length,
      pendingWaCount: pendingWaList.length,
      pendingWaValue,
      verifiedActiveCount: verifiedActiveList.length,
      deliveredCount: deliveredList.length,
      totalRevenue,
      totalDiscounts,
      referralOrderCount,
    };
  }, [orders]);

  // Filtered and sorted orders
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = orders.filter((o) => {
      if (subView === "new" && isOldOrder(o)) return false;
      if (subView === "old" && !isOldOrder(o)) return false;
      if (
        subView === "wa_queue" &&
        !(
          o.status !== "cancelled" &&
          (o.status === "pending_wa_verification" ||
            o.whatsappVerification?.status === "unverified" ||
            o.whatsappVerification?.status === "awaiting_reply" ||
            o.whatsappVerification?.status === "flagged")
        )
      ) {
        return false;
      }

      if (statusFilter !== "all" && o.status !== statusFilter) return false;

      if (!q) return true;
      const refCode = getOrderReferenceCode(o).toLowerCase();
      const fullName = `${o.customerInfo?.firstName || ""} ${o.customerInfo?.lastName || ""}`.toLowerCase();
      const email = (o.customerInfo?.email || "").toLowerCase();
      const phone = (o.customerInfo?.phone || "").toLowerCase();
      const city = (o.customerInfo?.city || "").toLowerCase();
      const tracking = (o.trackingNumber || "").toLowerCase();
      const referral = (o.referralCode || "").toLowerCase();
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
        referral.includes(q) ||
        itemMatch
      );
    });

    const sorted = [...filtered];
    if (sortBy === "oldest") {
      sorted.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    } else if (sortBy === "highest_value") {
      sorted.sort((a, b) => (b.total || 0) - (a.total || 0));
    } else if (sortBy === "wa_priority") {
      const score = (o: Order) => {
        if (o.whatsappVerification?.status === "flagged") return 0;
        if (o.status === "pending_wa_verification" || o.whatsappVerification?.status === "unverified") return 1;
        if (o.whatsappVerification?.status === "awaiting_reply") return 2;
        if (o.status === "wa_verified" || o.status === "processing") return 3;
        return 4;
      };
      sorted.sort((a, b) => score(a) - score(b) || (b.createdAt || 0) - (a.createdAt || 0));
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
    setOrders((prev) => {
      const next = prev.map((o) =>
        o.id === orderId ? { ...o, ...patch, updatedAt: Date.now() } : o
      );
      emitCounts(next);
      return next;
    });
  };

  const handleStatusChange = async (order: Order, nextStatus: OrderStatus) => {
    setIsSavingOrder(true);
    soundManager.playClick(0.08);
    try {
      const updates: Partial<Order> = {
        status: nextStatus,
        updatedBy: user?.email || "owner",
      };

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

      await updateOrderRecord(order.id, updates);
      applyLocalOrderPatch(order.id, updates);
      onNotify("success", `Order #${getOrderReferenceCode(order)} moved to ${STATUS_META[nextStatus].label}.`);
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to update order status.");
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
        updatedBy: user?.email || "owner",
      };

      if (
        promoteOrderStatus &&
        nextWaStatus === "verified" &&
        (order.status === "pending_wa_verification" || order.status === "pending")
      ) {
        updates.status = "wa_verified";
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

  const handleLogWhatsAppContact = async (order: Order) => {
    try {
      const currentStatus = order.whatsappVerification?.status || "unverified";
      const nextWaStatus: WhatsAppVerificationStatus =
        currentStatus === "unverified" ? "awaiting_reply" : currentStatus;
      const nextVerification: WhatsAppVerificationInfo = {
        ...(order.whatsappVerification || { status: nextWaStatus }),
        status: nextWaStatus,
        lastContactedAt: Date.now(),
        messageLog: waDraftMessage,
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

  const handleSaveTrackingAndNotes = async (order: Order) => {
    setIsSavingOrder(true);
    soundManager.playClick(0.08);
    try {
      const updates: Partial<Order> = {
        courierName: courierInput.trim() || undefined,
        trackingNumber: trackingInput.trim() || undefined,
        studioNotes: studioNotesInput.trim() || undefined,
        updatedBy: user?.email || "owner",
      };
      await updateOrderRecord(order.id, updates);
      applyLocalOrderPatch(order.id, updates);
      onNotify("success", `Saved dispatch & studio notes for #${getOrderReferenceCode(order)}.`);
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to save dispatch details.");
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
      await deleteOrderRecord(orderToDelete.id);
      const remaining = orders.filter((o) => o.id !== orderToDelete.id);
      setOrders(remaining);
      emitCounts(remaining);
      if (selectedOrderId === orderToDelete.id) {
        setSelectedOrderId(remaining[0]?.id || null);
      }
      onNotify("success", `Order #${getOrderReferenceCode(orderToDelete)} deleted permanently.`);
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
      "Created At",
      "Age Group",
      "Status",
      "WA Verification",
      "Payment Channel",
      "Payment Ref",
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
      "Referral Code",
      "Courier",
      "Tracking Number",
      "Notes",
    ];

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "").replace(/"/g, '""');
      return `"${s}"`;
    };

    const rows = filteredOrders.map((o) => {
      const itemsSummary = (o.items || [])
        .map((it) => `${it.name} x${it.quantity}`)
        .join(" | ");
      return [
        getOrderReferenceCode(o),
        o.id,
        formatDateTime(o.createdAt),
        isOldOrder(o) ? "OLD" : "NEW",
        o.status,
        o.whatsappVerification?.status || "unverified",
        o.whatsappVerification?.paymentChannel || "",
        o.whatsappVerification?.paymentReference || "",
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
        o.referralCode || "",
        o.courierName || "",
        o.trackingNumber || "",
        o.studioNotes || "",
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
      studioNotes: `Imported from WhatsApp directive:\n${parsedWaData.rawText.slice(0, 400)}`,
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
            image: "/Logo_NoName.jpg",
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
        status: manualForm.markVerified ? "wa_verified" : "pending_wa_verification",
        paymentMethod: "whatsapp_interaction",
        source: "whatsapp_manual",
        createdAt: Date.now(),
        whatsappVerification: {
          status: manualForm.markVerified ? "verified" : "unverified",
          paymentChannel: manualForm.paymentChannel,
          paymentReference: manualForm.paymentReference.trim() || undefined,
          verifiedAt: manualForm.markVerified ? Date.now() : undefined,
          verifiedBy: manualForm.markVerified ? user?.email || "owner" : undefined,
        },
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

      const nextList = [created, ...orders];
      setOrders(nextList);
      emitCounts(nextList);
      setSelectedOrderId(created.id);
      setShowManualOrderModal(false);
      setManualForm({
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
        paymentChannel: "IBFT",
        paymentReference: "",
        markVerified: true,
        studioNotes: "",
      });
      soundManager.playSuccess(0.15);
      onNotify("success", `Logged WhatsApp order #${getOrderReferenceCode(created)} to Firestore.`);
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
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-[9px] font-black uppercase tracking-wider text-brand-accent bg-brand-accent/10 px-2.5 py-0.5 border border-brand-accent/30">
              STUDIO OPERATIONS // ORDERS
            </span>
            <span className="text-[10px] text-brand-text/60 uppercase">
              WHATSAPP LINE: {STUDIO_WHATSAPP_DISPLAY}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-brand-text flex items-center gap-2.5">
            <ShoppingBag size={22} className="text-brand-accent" />
            <span>ORDER LEDGER &amp; WHATSAPP VERIFICATION</span>
          </h2>
          <p className="text-xs text-brand-text/70 max-w-2xl mt-1 normal-case font-sans">
            Track new and historical orders, verify incoming WhatsApp order directives and IBFT/Raast transfers, dispatch tracking slips, and log direct WhatsApp acquisitions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadOrders(true)}
            disabled={syncing}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#050505] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={12} className={syncing ? "animate-spin" : ""} />
            <span>{syncing ? "SYNCING..." : "SYNC ORDERS"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.08);
              setShowWaParserModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-[#25D366] text-black hover:brightness-105 text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#050505] cursor-pointer"
          >
            <MessageCircle size={12} />
            <span>VERIFY WA MSG</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick(0.08);
              setShowManualOrderModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-brand-accent text-white hover:brightness-110 text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#050505] cursor-pointer"
          >
            <Plus size={12} />
            <span>LOG WA ORDER</span>
          </button>

          <button
            type="button"
            onClick={handleCopyOrdersJson}
            disabled={filteredOrders.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#050505] cursor-pointer disabled:opacity-40"
            title="Copy filtered orders JSON to clipboard"
          >
            {copiedOrdersJson ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
            <span>{copiedOrdersJson ? "COPIED!" : "COPY JSON"}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 border-2 border-brand-text bg-brand-text text-brand-bg hover:bg-neutral-800 text-[10px] font-black uppercase tracking-wider transition-all shadow-[2px_2px_0px_#050505] cursor-pointer disabled:opacity-40"
          >
            <Download size={12} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
        <div className="p-4 bg-brand-surface border-2 border-brand-text shadow-[3px_3px_0px_#050505]">
          <span className="text-[9px] font-bold uppercase tracking-wider opacity-60 block">
            TOTAL ORDERS
          </span>
          <div className="text-2xl font-black mt-1 text-brand-text">{stats.total}</div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase text-brand-text/70">
            {stats.newCount} NEW // {stats.oldCount} OLD
          </span>
        </div>

        <div className="p-4 bg-amber-500/10 border-2 border-brand-text shadow-[3px_3px_0px_#050505]">
          <span className="text-[9px] font-bold uppercase tracking-wider text-amber-900 block">
            PENDING WA VERIFY
          </span>
          <div className="text-2xl font-black mt-1 text-brand-accent">
            {stats.pendingWaCount}
          </div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase text-amber-900/80">
            Rs. {stats.pendingWaValue.toLocaleString()} PKR AT STAKE
          </span>
        </div>

        <div className="p-4 bg-[#25D366]/10 border-2 border-brand-text shadow-[3px_3px_0px_#050505]">
          <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-900 block">
            VERIFIED &amp; ACTIVE
          </span>
          <div className="text-2xl font-black mt-1 text-emerald-800">
            {stats.verifiedActiveCount}
          </div>
          <span className="text-[9px] font-bold mt-0.5 block uppercase text-emerald-900/75">
            CONFIRMED / IN TRANSIT
          </span>
        </div>

        <div className="p-4 bg-brand-surface border-2 border-brand-text shadow-[3px_3px_0px_#050505]">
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

        <div className="col-span-2 md:col-span-1 p-4 bg-brand-surface border-2 border-brand-text shadow-[3px_3px_0px_#050505]">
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

      {/* Sub-Views & Search / Filter Toolbar */}
      <div className="bg-brand-surface border-2 border-brand-text p-3 sm:p-4 shadow-[4px_4px_0px_#050505] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Sub-view Tabs: ALL / NEW / WA QUEUE / OLD */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `ALL (${orders.length})` },
                { id: "new", label: `NEW & ACTIVE (${stats.newCount})` },
                { id: "wa_queue", label: `WA VERIFICATION (${stats.pendingWaCount})` },
                { id: "old", label: `OLD / ARCHIVED (${stats.oldCount})` },
              ] as Array<{ id: OrderSubView; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundManager.playClick(0.06);
                  setSubView(tab.id);
                }}
                className={`px-3 py-1.5 text-[10px] font-black uppercase tracking-wider border-2 border-brand-text transition-all cursor-pointer ${
                  subView === tab.id
                    ? tab.id === "wa_queue"
                      ? "bg-[#25D366] text-black shadow-[2px_2px_0px_#050505]"
                      : "bg-brand-text text-brand-bg shadow-[2px_2px_0px_#050505]"
                    : "bg-brand-bg text-brand-text/75 hover:text-brand-text"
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
              <option value="pending_wa_verification">PENDING WA VERIFY</option>
              <option value="wa_verified">WA VERIFIED</option>
              <option value="pending">PENDING</option>
              <option value="processing">PROCESSING</option>
              <option value="shipped">SHIPPED</option>
              <option value="delivered">DELIVERED</option>
              <option value="cancelled">CANCELLED</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as OrderSortOption)}
              className="bg-brand-bg border-2 border-brand-text px-2.5 py-1.5 text-[10px] font-black uppercase focus:outline-none focus:border-brand-accent cursor-pointer"
              aria-label="Sort orders"
            >
              <option value="newest">SORT: NEWEST FIRST</option>
              <option value="oldest">SORT: OLDEST FIRST</option>
              <option value="wa_priority">SORT: WA VERIFY PRIORITY</option>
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
            placeholder="SEARCH ORDER # (SYM-...), CUSTOMER NAME, WHATSAPP PHONE, CITY, ITEM, REFERRAL OR TRACKING #..."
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
        <div className="bg-brand-surface border-2 border-brand-text p-12 text-center shadow-[4px_4px_0px_#050505] space-y-3">
          <ShoppingBag size={32} className="mx-auto text-brand-text/30" />
          <h3 className="text-sm font-black uppercase tracking-wider text-brand-text">
            NO ORDERS MATCH CURRENT FILTER
          </h3>
          <p className="text-xs text-brand-text/60 max-w-md mx-auto normal-case font-sans">
            Try switching between New / Old / WhatsApp Queue tabs, clearing your search query, or logging a direct WhatsApp order.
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
              const waStatus = order.whatsappVerification?.status || "unverified";
              const waMeta = WA_STATUS_META[waStatus] || WA_STATUS_META.unverified;
              const fullName =
                `${order.customerInfo?.firstName || ""} ${order.customerInfo?.lastName || ""}`.trim() ||
                "Custodian";
              const totalQty = (order.items || []).reduce(
                (s, it) => s + (it.quantity || 1),
                0
              );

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
                      : "bg-brand-surface hover:bg-brand-bg shadow-[3px_3px_0px_#050505]"
                  }`}
                >
                  {/* Row 1: Order # + Age tag + Total */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-xs text-brand-accent tracking-wide">
                        #{refCode}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[8px] font-black uppercase border border-brand-text ${
                          oldFlag
                            ? "bg-zinc-200 text-zinc-700"
                            : "bg-brand-text text-brand-bg"
                        }`}
                      >
                        {oldFlag ? "OLD" : "NEW"}
                      </span>
                      {order.source === "whatsapp_manual" && (
                        <span className="px-1.5 py-0.5 text-[8px] font-black uppercase bg-[#25D366]/20 text-emerald-950 border border-[#128C7E]">
                          MANUAL WA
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
                        {order.referralCode ? ` • REF: ${order.referralCode}` : ""}
                        {order.trackingNumber ? ` • TRK: ${order.trackingNumber}` : ""}
                      </p>
                    </div>
                  </div>

                  {/* Row 4: Status & WA Verification Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 text-[8.5px] font-black uppercase border ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[8.5px] font-black uppercase border ${waMeta.badgeClass}`}
                      >
                        {waMeta.label}
                      </span>
                    </div>

                    {waStatus !== "verified" && order.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedOrderId(order.id);
                          handleSaveWhatsAppVerification(order, "verified", true);
                        }}
                        className="px-2 py-0.5 text-[8.5px] font-black uppercase bg-[#25D366] text-black border border-brand-text hover:brightness-105 cursor-pointer"
                        title="Quick mark WhatsApp Verified"
                      >
                        ✓ VERIFY WA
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
              <div className="bg-brand-surface border-2 border-brand-text shadow-[6px_6px_0px_#050505] p-5 sm:p-6 space-y-6">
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
                            ? "bg-zinc-200 text-zinc-800 border-brand-text"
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
                      className="flex items-center gap-1 px-2.5 py-1.5 text-[9.5px] font-black uppercase border-2 border-brand-text bg-brand-bg hover:bg-brand-text hover:text-brand-bg transition-colors shadow-[2px_2px_0px_#050505] cursor-pointer"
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
                      className="flex items-center gap-1 px-2.5 py-1.5 text-[9.5px] font-black uppercase border-2 border-brand-text bg-red-50 text-red-700 hover:bg-red-600 hover:text-white transition-colors shadow-[2px_2px_0px_#050505] cursor-pointer"
                      title="Delete Order Record"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>

                {/* 1. Fulfillment Pipeline Controls */}
                <div className="space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-brand-text/70 block">
                    FULFILLMENT STAGE PIPELINE
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-1.5">
                    {(
                      [
                        "pending_wa_verification",
                        "wa_verified",
                        "pending",
                        "processing",
                        "shipped",
                        "delivered",
                        "cancelled",
                      ] as OrderStatus[]
                    ).map((st) => {
                      const active = selectedOrder.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={isSavingOrder}
                          onClick={() => handleStatusChange(selectedOrder, st)}
                          className={`px-2 py-2 text-[9px] font-black uppercase border-2 border-brand-text transition-all cursor-pointer text-center ${
                            active
                              ? `${STATUS_META[st].badgeClass} shadow-[2px_2px_0px_#050505]`
                              : "bg-brand-bg text-brand-text/70 hover:text-brand-text hover:bg-white"
                          }`}
                        >
                          {STATUS_META[st].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. WhatsApp Verification & Concierge Messaging Hub */}
                <div className="bg-brand-bg border-2 border-brand-text p-4 sm:p-5 space-y-4 shadow-[4px_4px_0px_#050505]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-text/20 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 bg-[#25D366] text-black border border-brand-text flex items-center justify-center shrink-0">
                        <MessageCircle size={15} />
                      </div>
                      <div>
                        <h3 className="text-xs font-black uppercase tracking-wider text-brand-text">
                          WHATSAPP ORDER VERIFICATION &amp; MESSAGING
                        </h3>
                        <p className="text-[10px] text-brand-text/65">
                          CUSTOMER WA:{" "}
                          <strong className="text-brand-text">
                            {selectedOrder.customerInfo?.phone || "NOT PROVIDED"}
                          </strong>
                          {selectedOrder.whatsappVerification?.verifiedAt && (
                            <span className="ml-2 text-emerald-700 font-bold">
                              • VERIFIED {formatDateTime(selectedOrder.whatsappVerification.verifiedAt)}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 text-[9.5px] font-black uppercase border ${
                        WA_STATUS_META[
                          selectedOrder.whatsappVerification?.status || "unverified"
                        ].badgeClass
                      }`}
                    >
                      {
                        WA_STATUS_META[
                          selectedOrder.whatsappVerification?.status || "unverified"
                        ].label
                      }
                    </span>
                  </div>

                  {/* Verification Payment Channel + Ref ID + Note */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                        PAYMENT CHANNEL
                      </label>
                      <select
                        value={waChannel}
                        onChange={(e) =>
                          setWaChannel(
                            e.target.value as NonNullable<
                              WhatsAppVerificationInfo["paymentChannel"]
                            >
                          )
                        }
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

                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-brand-text/70 block">
                        VERIFICATION REMARK
                      </label>
                      <input
                        type="text"
                        value={waNote}
                        onChange={(e) => setWaNote(e.target.value)}
                        placeholder="Confirmed size/address on WA"
                        className="w-full bg-white border-2 border-brand-text px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-brand-accent"
                      />
                    </div>
                  </div>

                  {/* Verification Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isSavingOrder}
                      onClick={() =>
                        handleSaveWhatsAppVerification(selectedOrder, "verified", true)
                      }
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-[#25D366] text-black text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] hover:brightness-105 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 size={13} />
                      <span>MARK WHATSAPP VERIFIED</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingOrder}
                      onClick={() =>
                        handleSaveWhatsAppVerification(selectedOrder, "awaiting_reply", false)
                      }
                      className="flex items-center gap-1.5 px-3 py-2 bg-sky-100 text-sky-900 text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] hover:bg-sky-200 cursor-pointer disabled:opacity-50"
                    >
                      <Clock size={12} />
                      <span>AWAITING REPLY</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingOrder}
                      onClick={() =>
                        handleSaveWhatsAppVerification(selectedOrder, "flagged", false)
                      }
                      className="flex items-center gap-1.5 px-3 py-2 bg-red-50 text-red-800 text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] hover:bg-red-100 cursor-pointer disabled:opacity-50"
                    >
                      <Flag size={12} />
                      <span>FLAG / HOLD</span>
                    </button>
                  </div>

                  {/* WhatsApp Template Message Composer */}
                  <div className="pt-3 border-t border-brand-text/20 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[9.5px] font-black uppercase tracking-wider text-brand-text/75">
                        WHATSAPP MESSAGE TEMPLATE COMPOSER
                      </span>
                      {selectedOrder.whatsappVerification?.lastContactedAt && (
                        <span className="text-[9px] font-bold text-emerald-700 uppercase">
                          LAST SENT: {formatDateTime(selectedOrder.whatsappVerification.lastContactedAt)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "verify_order", label: "1. Verify Order" },
                          { id: "payment_details", label: "2. Payment Details" },
                          { id: "payment_confirmed", label: "3. Confirm Verified" },
                          { id: "dispatched", label: "4. Dispatch Notice" },
                          { id: "follow_up", label: "5. Follow Up" },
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
                      rows={5}
                      value={waDraftMessage}
                      onChange={(e) => setWaDraftMessage(e.target.value)}
                      className="w-full bg-white border-2 border-brand-text p-3 text-[11px] leading-relaxed focus:outline-none focus:border-brand-accent font-mono"
                    />

                    <div className="flex flex-wrap items-center gap-2.5">
                      {normalizeCustomerWhatsAppPhone(selectedOrder.customerInfo?.phone) ? (
                        <a
                          href={getWhatsAppUrl(
                            waDraftMessage,
                            normalizeCustomerWhatsAppPhone(selectedOrder.customerInfo?.phone)
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleLogWhatsAppContact(selectedOrder)}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-[#25D366] text-black text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[3px_3px_0px_#050505] hover:brightness-105 cursor-pointer"
                        >
                          <Send size={12} />
                          <span>
                            SEND TO CUSTOMER WA (
                            {normalizeCustomerWhatsAppPhone(selectedOrder.customerInfo?.phone)})
                          </span>
                          <ExternalLink size={11} />
                        </a>
                      ) : (
                        <span className="text-[10px] font-bold text-red-700 bg-red-50 px-3 py-1.5 border border-red-400">
                          NO CUSTOMER PHONE ON FILE — COPY MESSAGE BELOW
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          copyText("wa_msg", waDraftMessage, "WhatsApp verification message")
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-brand-text text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                      >
                        {copiedField === "wa_msg" ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedField === "wa_msg" ? "COPIED!" : "COPY MESSAGE"}</span>
                      </button>
                    </div>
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
                            `TOTAL: Rs. ${(selectedOrder.total || 0).toLocaleString()} PKR (${selectedOrder.whatsappVerification?.status === "verified" ? "WA VERIFIED" : "VERIFY ON WA"})`,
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
                  </div>
                </div>

                {/* 4. Itemized Order Artifacts & Financial Matrix */}
                <div className="bg-brand-bg border-2 border-brand-text p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-brand-text/20 pb-2">
                    <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                      <Package size={12} className="text-brand-accent" /> RESERVED ARTIFACTS (
                      {(selectedOrder.items || []).length})
                    </span>
                    <span className="text-[10px] font-black uppercase text-brand-text/60">
                      METHOD: {selectedOrder.paymentMethod || "whatsapp_interaction"}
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
                    {(selectedOrder.discount || 0) > 0 && (
                      <div className="flex justify-between text-brand-accent font-bold">
                        <span>
                          REFERRAL DISCOUNT{" "}
                          {selectedOrder.referralCode ? `(${selectedOrder.referralCode})` : ""}
                        </span>
                        <span>-Rs. {selectedOrder.discount.toLocaleString()} PKR</span>
                      </div>
                    )}
                    <div className="flex justify-between text-brand-text/75">
                      <span>DISPATCH &amp; LOGISTICS</span>
                      <span className="font-bold">
                        {selectedOrder.shipping === 0
                          ? "COMPLIMENTARY (0 PKR)"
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

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSavingOrder}
                      onClick={() => handleSaveTrackingAndNotes(selectedOrder)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-text text-brand-bg text-[10px] font-black uppercase tracking-wider border-2 border-brand-text shadow-[2px_2px_0px_#050505] hover:bg-brand-accent cursor-pointer disabled:opacity-50"
                    >
                      <Save size={12} />
                      <span>SAVE TRACKING &amp; NOTES</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-brand-surface border-2 border-brand-text p-12 text-center shadow-[4px_4px_0px_#050505]">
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
        <div className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 font-mono">
          <div className="bg-brand-bg border-2 border-brand-text p-6 max-w-2xl w-full shadow-[8px_8px_0px_#050505] space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-3">
              <div className="flex items-center gap-2">
                <MessageCircle size={18} className="text-[#128C7E]" />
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
                    <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-[#25D366] text-black border border-brand-text">
                      MATCHED IN FIRESTORE: #{getOrderReferenceCode(matchedWaOrder)}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-amber-200 text-black border border-brand-text">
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
                          <span className="ml-2 text-red-600 font-black">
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
                      className="px-4 py-2 bg-[#25D366] text-black text-[10px] font-black uppercase border-2 border-brand-text shadow-[2px_2px_0px_#050505] cursor-pointer"
                    >
                      CONFIRM MATCH &amp; MARK WA VERIFIED
                    </button>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-brand-text/20 flex justify-end">
                    <button
                      type="button"
                      onClick={handlePrefillManualFromWa}
                      className="px-4 py-2 bg-brand-accent text-white text-[10px] font-black uppercase border-2 border-brand-text shadow-[2px_2px_0px_#050505] cursor-pointer"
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
        <div className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 font-mono">
          <form
            onSubmit={handleCreateManualOrder}
            className="bg-brand-bg border-2 border-brand-text p-6 max-w-2xl w-full shadow-[8px_8px_0px_#050505] space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-3">
              <div className="flex items-center gap-2">
                <Plus size={18} className="text-brand-accent" />
                <h3 className="text-sm font-black uppercase tracking-wider">
                  LOG DIRECT WHATSAPP ORDER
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
                  placeholder="SYM-WA-001"
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                  WHATSAPP PHONE *
                </label>
                <input
                  required
                  type="text"
                  value={manualForm.phone}
                  onChange={(e) => setManualForm({ ...manualForm, phone: e.target.value })}
                  placeholder="0334 2764183"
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
                  PAYMENT REF ID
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
                  className="w-4 h-4 accent-[#25D366]"
                />
                <label htmlFor="manual-wa-verified" className="text-xs font-black uppercase">
                  MARK IMMEDIATELY AS WHATSAPP VERIFIED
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
                className="px-5 py-2 text-xs font-black uppercase bg-brand-accent text-white border-2 border-brand-text shadow-[3px_3px_0px_#050505] cursor-pointer disabled:opacity-50"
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
          <div className="bg-brand-bg border-2 border-brand-text p-6 max-w-md w-full shadow-[8px_8px_0px_#050505] space-y-5">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-red-100 text-red-600 border-2 border-brand-text shrink-0">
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
                className="px-4 py-2 text-xs font-black uppercase bg-red-600 text-white border-2 border-brand-text shadow-[2px_2px_0px_#050505] cursor-pointer disabled:opacity-50"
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
