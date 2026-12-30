/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  getDocs,
  doc,
  updateDoc,
  addDoc,
  deleteDoc,
  query,
  limit,
} from "firebase/firestore";
import { db } from "./firebase";
import {
  Order,
  OrderPaymentChannel,
  OrderPaymentStatus,
  OrderStatus,
  QualityCheckReminderInfo,
  QualityCheckStatus,
  WhatsAppVerificationInfo,
} from "../types";
import { handleFirestoreError, OperationType } from "./firestoreErrors";
import {
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isQuotaError,
} from "./firestoreCircuitBreaker";

const STUDIO_ORDERS_CACHE_KEY = "sym_studio_cached_orders_v1";
const ORDERS_CACHE_TTL_MS = 2 * 60 * 1000;
const NEW_ORDER_THRESHOLD_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const TWO_MONTHS_THRESHOLD_MS = 60 * 24 * 60 * 60 * 1000; // ~2 months (60 days)
const MAX_ORDERS_FETCH = 250;

let memoryOrdersCache: { orders: Order[]; fetchedAt: number } | null = null;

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

export function formatPaymentMethodLabel(method?: string): string {
  switch (method) {
    case "cod":
      return "Cash on Delivery (Website)";
    case "bank_transfer":
      return "Bank Transfer (Website)";
    case "website_order":
      return "Direct Website Order";
    case "whatsapp_interaction":
      return "WhatsApp Concierge (Optional)";
    default:
      return method ? method.replace(/_/g, " ").toUpperCase() : "Direct Website Order";
  }
}

export function isWhatsAppOrder(order: Pick<Order, "source" | "paymentMethod" | "status" | "whatsappVerification">): boolean {
  return (
    order.source === "whatsapp_manual" ||
    order.paymentMethod === "whatsapp_interaction" ||
    order.status === "pending_wa_verification" ||
    order.status === "wa_verified" ||
    Boolean(order.whatsappVerification)
  );
}

export function isOrderPendingAction(order: Order): boolean {
  if (order.status === "cancelled" || order.status === "delivered") return false;
  if (order.status === "pending" || order.status === "pending_wa_verification") return true;
  if (order.paymentStatus === "awaiting_confirmation") return true;
  if (order.whatsappVerification?.status === "flagged") return true;
  return false;
}

export function normalizeOrderRecord(raw: any, idFallback: string = ""): Order {
  const safeItems = Array.isArray(raw?.items)
    ? raw.items.map((item: any, idx: number) => ({
        id: String(item?.id || `item-${idx}`),
        productId: String(item?.productId || ""),
        variantId: item?.variantId ? String(item.variantId) : undefined,
        specimenId: item?.specimenId ? String(item.specimenId) : undefined,
        artifactId: item?.artifactId ? String(item.artifactId) : undefined,
        isCompleteArtifactSet: Boolean(item?.isCompleteArtifactSet),
        isSetBundle: Boolean(item?.isSetBundle),
        includedSpecimens: Array.isArray(item?.includedSpecimens) ? item.includedSpecimens : undefined,
        name: String(item?.name || "SPECIMEN ARTIFACT"),
        price: typeof item?.price === "number" && !isNaN(item.price) ? item.price : 0,
        quantity: typeof item?.quantity === "number" && !isNaN(item.quantity) && item.quantity > 0 ? item.quantity : 1,
        image: item?.image || item?.thumbnail || "",
        categoryLabel: String(item?.categoryLabel || "ARTIFACT"),
        medium: item?.medium ? String(item.medium) : undefined,
        options: item?.options && typeof item.options === "object" ? item.options : undefined,
      }))
    : [];

  const subtotal =
    typeof raw?.subtotal === "number" && !isNaN(raw.subtotal)
      ? raw.subtotal
      : safeItems.reduce((acc, it) => acc + it.price * it.quantity, 0);
  const shipping = typeof raw?.shipping === "number" && !isNaN(raw.shipping) ? raw.shipping : 0;
  const discount = typeof raw?.discount === "number" && !isNaN(raw.discount) ? raw.discount : 0;
  const total =
    typeof raw?.total === "number" && !isNaN(raw.total)
      ? raw.total
      : Math.max(0, subtotal - discount + shipping);

  const rawStatus = String(raw?.status || "pending") as OrderStatus;
  const paymentMethod = raw?.paymentMethod ? String(raw.paymentMethod) : "cod";
  const source: Order["source"] =
    raw?.source === "whatsapp_manual"
      ? "whatsapp_manual"
      : raw?.source === "studio_manual"
      ? "studio_manual"
      : "web_checkout";

  const waRaw = raw?.whatsappVerification;
  let whatsappVerification: WhatsAppVerificationInfo | undefined = undefined;
  if (waRaw && typeof waRaw === "object") {
    whatsappVerification = {
      status:
        waRaw.status ||
        (rawStatus === "wa_verified" ||
        rawStatus === "confirmed" ||
        rawStatus === "processing" ||
        rawStatus === "shipped" ||
        rawStatus === "delivered"
          ? "verified"
          : "unverified"),
      verifiedAt: waRaw.verifiedAt ? parseTimestampToMs(waRaw.verifiedAt) : undefined,
      verifiedBy: waRaw.verifiedBy ? String(waRaw.verifiedBy) : undefined,
      lastContactedAt: waRaw.lastContactedAt ? parseTimestampToMs(waRaw.lastContactedAt) : undefined,
      paymentChannel: waRaw.paymentChannel || undefined,
      paymentReference: waRaw.paymentReference ? String(waRaw.paymentReference) : undefined,
      messageLog: waRaw.messageLog ? String(waRaw.messageLog) : undefined,
      note: waRaw.note ? String(waRaw.note) : undefined,
    };
  } else if (rawStatus === "pending_wa_verification") {
    whatsappVerification = { status: "unverified" };
  } else if (rawStatus === "wa_verified") {
    whatsappVerification = { status: "verified" };
  }

  const qaRaw = raw?.qualityCheckReminder;
  const validQaStatuses: QualityCheckStatus[] = ["pending", "sent", "responded", "dismissed"];
  let qualityCheckReminder: QualityCheckReminderInfo | undefined = undefined;
  if (qaRaw && typeof qaRaw === "object") {
    const qaStatus: QualityCheckStatus = validQaStatuses.includes(qaRaw.status)
      ? qaRaw.status
      : "pending";
    qualityCheckReminder = {
      status: qaStatus,
      sentAt: qaRaw.sentAt ? parseTimestampToMs(qaRaw.sentAt) : undefined,
      sentBy: qaRaw.sentBy ? String(qaRaw.sentBy) : undefined,
      channel:
        qaRaw.channel === "whatsapp" || qaRaw.channel === "email" || qaRaw.channel === "manual"
          ? qaRaw.channel
          : undefined,
      messageDraft: qaRaw.messageDraft ? String(qaRaw.messageDraft) : undefined,
      customerFeedback: qaRaw.customerFeedback ? String(qaRaw.customerFeedback) : undefined,
      respondedAt: qaRaw.respondedAt ? parseTimestampToMs(qaRaw.respondedAt) : undefined,
      dismissedAt: qaRaw.dismissedAt ? parseTimestampToMs(qaRaw.dismissedAt) : undefined,
      dismissedBy: qaRaw.dismissedBy ? String(qaRaw.dismissedBy) : undefined,
    };
  }

  const paymentChannel: OrderPaymentChannel | undefined =
    raw?.paymentChannel ||
    whatsappVerification?.paymentChannel ||
    (paymentMethod === "cod" ? "COD" : undefined);

  const paymentReference = raw?.paymentReference
    ? String(raw.paymentReference)
    : whatsappVerification?.paymentReference || undefined;

  const validPaymentStatuses: OrderPaymentStatus[] = [
    "unpaid",
    "awaiting_confirmation",
    "paid",
    "refunded",
  ];
  const paymentStatus: OrderPaymentStatus = validPaymentStatuses.includes(raw?.paymentStatus)
    ? raw.paymentStatus
    : rawStatus === "delivered" || rawStatus === "wa_verified"
    ? "paid"
    : paymentReference
    ? "awaiting_confirmation"
    : "unpaid";

  return {
    id: String(raw?.id || idFallback || `ORD-${Date.now()}`),
    orderNumber: raw?.orderNumber ? String(raw.orderNumber) : undefined,
    userId: raw?.userId ? String(raw.userId) : null,
    items: safeItems,
    subtotal,
    shipping,
    discount,
    total,
    totalSavings: typeof raw?.totalSavings === "number" ? raw.totalSavings : discount,
    isComplimentaryShipping: Boolean(raw?.isComplimentaryShipping || shipping === 0),
    status: rawStatus,
    paymentMethod,
    paymentStatus,
    paymentChannel,
    paymentReference,
    confirmedAt: raw?.confirmedAt ? parseTimestampToMs(raw.confirmedAt) : undefined,
    confirmedBy: raw?.confirmedBy ? String(raw.confirmedBy) : undefined,
    customerNotes: raw?.customerNotes ? String(raw.customerNotes) : undefined,
    createdAt: parseTimestampToMs(raw?.createdAt),
    updatedAt: raw?.updatedAt ? parseTimestampToMs(raw.updatedAt) : undefined,
    updatedBy: raw?.updatedBy ? String(raw.updatedBy) : undefined,
    referralCode: raw?.referralCode ? String(raw.referralCode) : null,
    referrerUid: raw?.referrerUid ? String(raw.referrerUid) : null,
    isReferrerReward: Boolean(raw?.isReferrerReward),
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
    privilegePassDiscountType:
      raw?.privilegePassDiscountType === "percentage" || raw?.privilegePassDiscountType === "fixed"
        ? raw.privilegePassDiscountType
        : null,
    privilegePassDiscountValue:
      typeof raw?.privilegePassDiscountValue === "number" && !isNaN(raw.privilegePassDiscountValue)
        ? raw.privilegePassDiscountValue
        : undefined,
    privilegePassFreeShipping: Boolean(raw?.privilegePassFreeShipping),
    privilegePassRedemptionReleased: Boolean(raw?.privilegePassRedemptionReleased),
    artifactOfferDiscount:
      typeof raw?.artifactOfferDiscount === "number" && !isNaN(raw.artifactOfferDiscount)
        ? raw.artifactOfferDiscount
        : undefined,
    appliedArtifactOffers: Array.isArray(raw?.appliedArtifactOffers) ? raw.appliedArtifactOffers : undefined,
    artifactOfferClaims: Array.isArray(raw?.artifactOfferClaims) ? raw.artifactOfferClaims : undefined,
    artifactOfferTracked: Boolean(raw?.artifactOfferTracked),
    artifactOfferReleased: Boolean(raw?.artifactOfferReleased),
    whatsappVerification,
    qualityCheckReminder,
    courierName: raw?.courierName ? String(raw.courierName) : undefined,
    trackingNumber: raw?.trackingNumber ? String(raw.trackingNumber) : undefined,
    studioNotes: raw?.studioNotes ? String(raw.studioNotes) : undefined,
    archived: Boolean(raw?.archived),
    source,
    customerInfo: {
      firstName: String(raw?.customerInfo?.firstName || raw?.firstName || "CUSTODIAN"),
      lastName: String(raw?.customerInfo?.lastName || raw?.lastName || ""),
      email: String(raw?.customerInfo?.email || raw?.email || ""),
      phone: raw?.customerInfo?.phone || raw?.phone || "",
      address: String(raw?.customerInfo?.address || raw?.address || ""),
      city: String(raw?.customerInfo?.city || raw?.city || ""),
      zip: String(raw?.customerInfo?.zip || raw?.zip || ""),
      country: String(raw?.customerInfo?.country || raw?.country || "Pakistan"),
    },
  };
}

export const STUDIO_ORDERS_UPDATED_EVENT = "sym_studio_orders_updated";

function dispatchOrdersUpdatedEvent() {
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(STUDIO_ORDERS_UPDATED_EVENT));
    } catch {}
  }
}

export function countPendingOrders(orders: Order[]): number {
  return orders.filter((o) => !o.archived && isOrderPendingAction(o)).length;
}

export function invalidateOrdersCache() {
  memoryOrdersCache = null;
  dispatchOrdersUpdatedEvent();
}

function saveOrdersCache(orders: Order[]) {
  memoryOrdersCache = { orders, fetchedAt: Date.now() };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STUDIO_ORDERS_CACHE_KEY, JSON.stringify(orders));
    } catch {}
  }
  dispatchOrdersUpdatedEvent();
}

function loadOrdersCache(): Order[] {
  if (memoryOrdersCache) return memoryOrdersCache.orders;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(STUDIO_ORDERS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((item, idx) => normalizeOrderRecord(item, `cached-${idx}`));
        }
      }
    } catch {}
  }
  return [];
}

/**
 * Classifies whether an order belongs to the "Old / Historical" ledger vs "New / Active".
 */
export function isOldOrder(order: Order): boolean {
  if (order.archived) return true;
  if (order.status === "delivered" || order.status === "cancelled") return true;
  const ageMs = Date.now() - (order.createdAt || Date.now());
  return ageMs > NEW_ORDER_THRESHOLD_MS;
}

/**
 * Returns full days elapsed since an order was placed.
 */
export function getOrderAgeDays(order: Pick<Order, "createdAt">, nowMs: number = Date.now()): number {
  const diffMs = Math.max(0, nowMs - (order.createdAt || nowMs));
  return Math.floor(diffMs / (24 * 60 * 60 * 1000));
}

/**
 * Returns true if the order is at least two months (~60 days) old.
 */
export function isOrderTwoMonthsOld(
  order: Pick<Order, "createdAt">,
  nowMs: number = Date.now()
): boolean {
  const diffMs = Math.max(0, nowMs - (order.createdAt || nowMs));
  return diffMs >= TWO_MONTHS_THRESHOLD_MS;
}

/**
 * Returns true when an order is 2+ months old, not cancelled, and has not yet had its
 * quality assurance check-in sent, responded to, or dismissed.
 */
export function isOrderDueForQualityCheck(
  order: Pick<Order, "createdAt" | "status" | "qualityCheckReminder">,
  nowMs: number = Date.now()
): boolean {
  if (order.status === "cancelled") return false;
  if (!isOrderTwoMonthsOld(order, nowMs)) return false;
  const qaStatus = order.qualityCheckReminder?.status;
  return qaStatus !== "sent" && qaStatus !== "responded" && qaStatus !== "dismissed";
}

export function formatOrderQualityAgeLabel(
  order: Pick<Order, "createdAt">,
  nowMs: number = Date.now()
): string {
  const days = getOrderAgeDays(order, nowMs);
  if (days < 30) return `${days}D OLD`;
  const months = Math.floor(days / 30);
  return `${months}MO+ (${days}D)`;
}

export function getOrderReferenceCode(order: Order): string {
  return order.orderNumber || order.id.slice(0, 10).toUpperCase();
}

export function formatRelativeOrderAge(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "JUST NOW";
  if (mins < 60) return `${mins}M AGO`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}H AGO`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}D AGO`;
  const months = Math.floor(days / 30);
  return `${months}MO AGO`;
}

/**
 * Fetches all orders for Studio management from Firestore with local cache & quota resilience.
 */
export async function fetchAllOrders(forceServer: boolean = false): Promise<Order[]> {
  if (
    !forceServer &&
    memoryOrdersCache &&
    Date.now() - memoryOrdersCache.fetchedAt < ORDERS_CACHE_TTL_MS
  ) {
    return memoryOrdersCache.orders;
  }

  if (isFirestoreQuotaExceeded()) {
    return loadOrdersCache();
  }

  const ordersPath = "orders";
  try {
    const snap = await getDocs(query(collection(db, ordersPath), limit(MAX_ORDERS_FETCH)));
    const list = snap.docs
      .map((docSnap) => normalizeOrderRecord({ id: docSnap.id, ...docSnap.data() }, docSnap.id))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    saveOrdersCache(list);
    return list;
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return loadOrdersCache();
    }
    const msg = err?.message || "";
    if (msg.includes("Missing or insufficient permissions")) {
      handleFirestoreError(err, OperationType.LIST, ordersPath);
    }
    console.warn("Failed to fetch orders from Firestore, using cache:", err);
    return loadOrdersCache();
  }
}

function stripUndefinedDeep<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (obj && typeof obj === "object") {
    const result: Record<string, unknown> = {};
    Object.entries(obj as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        result[k] = stripUndefinedDeep(v);
      }
    });
    return result as T;
  }
  return obj;
}

/**
 * Updates order fields (status, WhatsApp verification, tracking, studio notes, archive flag).
 */
export async function updateOrderRecord(
  orderId: string,
  updates: Partial<Order>
): Promise<Order | null> {
  const path = `orders/${orderId}`;
  const cleanUpdates = stripUndefinedDeep({
    ...updates,
    updatedAt: Date.now(),
  });

  // Optimistically update local cache
  const current = loadOrdersCache();
  let updatedOrder: Order | null = null;
  const nextCache = current.map((o) => {
    if (o.id === orderId) {
      updatedOrder = normalizeOrderRecord({ ...o, ...cleanUpdates }, orderId);
      return updatedOrder;
    }
    return o;
  });
  if (updatedOrder) {
    saveOrdersCache(nextCache);
  }

  if (isFirestoreQuotaExceeded()) {
    return updatedOrder;
  }

  try {
    await updateDoc(doc(db, "orders", orderId), cleanUpdates as Record<string, any>);
    return updatedOrder;
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return updatedOrder;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
    return updatedOrder;
  }
}

/**
 * Creates a manual or WhatsApp-originated order directly in Firestore.
 */
export async function createOrderRecord(
  payload: Omit<Order, "id">
): Promise<Order> {
  const path = "orders";
  const cleanPayload = stripUndefinedDeep({
    ...payload,
    createdAt: payload.createdAt || Date.now(),
    updatedAt: Date.now(),
  });

  if (isFirestoreQuotaExceeded()) {
    const localOrder = normalizeOrderRecord({ id: `local-${Date.now()}`, ...cleanPayload });
    const current = loadOrdersCache();
    saveOrdersCache([localOrder, ...current]);
    return localOrder;
  }

  try {
    const docRef = await addDoc(collection(db, path), cleanPayload as Record<string, any>);
    const created = normalizeOrderRecord({ id: docRef.id, ...cleanPayload }, docRef.id);
    const current = loadOrdersCache();
    saveOrdersCache([created, ...current]);
    return created;
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      const localOrder = normalizeOrderRecord({ id: `local-${Date.now()}`, ...cleanPayload });
      const current = loadOrdersCache();
      saveOrdersCache([localOrder, ...current]);
      return localOrder;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

/**
 * Deletes an order record from Firestore and cache.
 */
export async function deleteOrderRecord(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  const current = loadOrdersCache();
  saveOrdersCache(current.filter((o) => o.id !== orderId));

  if (isFirestoreQuotaExceeded()) return;

  try {
    await deleteDoc(doc(db, "orders", orderId));
  } catch (err: any) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
