/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CartItem, Order, Product, Specimen } from "../types";
import { FinancialValuationResult } from "./financialValuation";

export const STUDIO_WHATSAPP_NUMBER = "923342764183";
export const STUDIO_WHATSAPP_DISPLAY = "+92 334 2764183";
export const STUDIO_WHATSAPP_LOCAL_DISPLAY = "0334 2764183";

export interface OrderCustomerInfo {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  houseNo?: string;
  street: string;
  suburb: string;
  city: string;
  zip?: string;
  country: string;
}

export interface OrderSnapshotData {
  orderNumber: string;
  items: CartItem[];
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  totalSavings: number;
  isComplimentaryShipping: boolean;
  referralCode?: string | null;
  referralDiscountPercentage?: number;
  referralDiscount?: number;
  privilegePassCode?: string | null;
  privilegePassLabel?: string | null;
  privilegePassDiscount?: number;
  privilegePassFreeShipping?: boolean;
  artifactOfferDiscount?: number;
  paymentMethod?: string;
  paymentMethodLabel?: string;
  paymentChannel?: string;
  paymentReference?: string;
  customerNotes?: string;
  customerInfo: OrderCustomerInfo;
}

/**
 * Cleanly format an address string without dangling commas or duplicated "House #" prefixes.
 */
export function formatShippingAddress(info: OrderCustomerInfo): string {
  const parts: string[] = [];

  if (info.houseNo && info.houseNo.trim()) {
    const rawHouse = info.houseNo.trim();
    if (/^(house|apt|apartment|flat|suite|unit)/i.test(rawHouse)) {
      parts.push(rawHouse);
    } else {
      parts.push(`House/Apt: ${rawHouse}`);
    }
  }

  if (info.street && info.street.trim()) parts.push(info.street.trim());
  if (info.suburb && info.suburb.trim()) parts.push(info.suburb.trim());
  if (info.city && info.city.trim()) parts.push(info.city.trim());
  if (info.zip && info.zip.trim()) parts.push(`Postal Code: ${info.zip.trim()}`);
  if (info.country && info.country.trim()) parts.push(info.country.trim());

  return parts.join(", ");
}

/**
 * Formats a clean list of cart items for WhatsApp transmission.
 */
export function formatCartItemsForWhatsApp(items: CartItem[]): string {
  if (!items || items.length === 0) {
    return "• [No items specified in registry]";
  }

  return items.map((item, idx) => {
    const mediumBadge = item.medium ? ` [${item.medium.toUpperCase()}]` : "";
    const isSet = item.isCompleteArtifactSet ? " [COMPLETE ARTIFACT SET // 4 PIECES]" : "";
    
    // Clean formatted options
    const optionStrings: string[] = [];
    if (item.options) {
      Object.entries(item.options).forEach(([k, v]) => {
        if (v && v !== "undefined" && v !== "null") {
          optionStrings.push(`${k}: ${v}`);
        }
      });
    }

    const optionsText = optionStrings.length > 0 ? ` (${optionStrings.join(", ")})` : "";
    const itemTotal = (item.price * item.quantity).toLocaleString();

    let text = `${idx + 1}. *${item.name}*${mediumBadge}${isSet}${optionsText}\n   Qty: ${item.quantity} | Valuation: Rs. ${itemTotal} PKR`;

    // If complete set bundle, optionally detail included pieces
    if (item.isCompleteArtifactSet && item.includedSpecimens && item.includedSpecimens.length > 0) {
      const pieces = item.includedSpecimens.map(s => s.medium).join(", ");
      text += `\n   Includes: ${pieces}`;
    }

    return text;
  }).join("\n\n");
}

/**
 * Builds the official WhatsApp Artifact Acquisition Directive & Inquiry message.
 */
export function buildWhatsAppOrderDirective(snapshot: OrderSnapshotData): string {
  const currentOrderNo = snapshot.orderNumber || "SYM-" + Math.floor(100000 + Math.random() * 900000);
  const itemsText = formatCartItemsForWhatsApp(snapshot.items);
  const fullAddress = formatShippingAddress(snapshot.customerInfo);
  const possessorName = `${snapshot.customerInfo.firstName || ""} ${snapshot.customerInfo.lastName || ""}`.trim() || "Valued Custodian";

  const discountLines: string[] = [];
  if ((snapshot.artifactOfferDiscount || 0) > 0) {
    discountLines.push(
      `• Artifact Offer Savings: -Rs. ${(snapshot.artifactOfferDiscount || 0).toLocaleString()} PKR`
    );
  }
  if (snapshot.privilegePassCode && (snapshot.privilegePassDiscount || 0) > 0) {
    discountLines.push(
      `• Privilege Pass (${snapshot.privilegePassCode}): -Rs. ${(snapshot.privilegePassDiscount || 0).toLocaleString()} PKR`
    );
  }
  const refDisc =
    typeof snapshot.referralDiscount === "number"
      ? snapshot.referralDiscount
      : snapshot.privilegePassCode || snapshot.artifactOfferDiscount
      ? Math.max(0, snapshot.discount - (snapshot.privilegePassDiscount || 0) - (snapshot.artifactOfferDiscount || 0))
      : snapshot.discount;
  if (refDisc > 0) {
    discountLines.push(
      `• Referral Privilege (${snapshot.referralCode || "STUDIO-CODE"}): -Rs. ${refDisc.toLocaleString()} PKR${snapshot.referralDiscountPercentage ? ` (${snapshot.referralDiscountPercentage}% OFF)` : ""}`
    );
  } else if (discountLines.length === 0 && snapshot.discount > 0) {
    discountLines.push(`• Studio Concession: -Rs. ${snapshot.discount.toLocaleString()} PKR`);
  }
  const discountText = discountLines.length > 0 ? `${discountLines.join("\n")}\n` : "";

  const dispatchText = snapshot.isComplimentaryShipping || snapshot.shipping === 0
    ? `• Archival Courier Dispatch: COMPLIMENTARY (0 PKR${snapshot.privilegePassFreeShipping ? ` — Privilege Pass ${snapshot.privilegePassCode || ""}` : " - Unlocked at Rs. 15,000 threshold"})\n`
    : `• Archival Courier Dispatch: Rs. ${snapshot.shipping.toLocaleString()} PKR (Insured Courier)\n`;

  const savingsText = snapshot.totalSavings > 0
    ? `• Total Privilege Savings: Rs. ${snapshot.totalSavings.toLocaleString()} PKR\n`
    : "";

  const paymentSummary = snapshot.paymentMethodLabel
    ? snapshot.paymentMethodLabel
    : "Website Order (Optional WhatsApp Follow-Up)";

  const paymentRefLine = snapshot.paymentReference
    ? `• Payment Reference: ${snapshot.paymentReference}\n`
    : "";

  const message =
    `*SYMBOLIC // ARTIFACT ORDER SUMMARY (OPTIONAL WHATSAPP REFERENCE)*\n` +
    `----------------------------------------\n` +
    `*ORDER REGISTRY:* #${currentOrderNo}\n` +
    `*STATUS:* Registered on Website — Pending Studio Confirmation\n` +
    `----------------------------------------\n\n` +
    `*POSSESSOR CREDENTIALS:*\n` +
    `• Name: ${possessorName}\n` +
    `• Phone: ${snapshot.customerInfo.phone || "Not provided"}\n` +
    `• Email: ${snapshot.customerInfo.email || "Not provided"}\n` +
    `• Dispatch Address: ${fullAddress || "Saved in website order"}\n\n` +
    `*RESERVED ARTIFACTS:*\n` +
    `${itemsText}\n\n` +
    `*FINANCIAL VALUATION MATRIX:*\n` +
    `• Artifact Subtotal: Rs. ${snapshot.subtotal.toLocaleString()} PKR\n` +
    `${discountText}` +
    `${dispatchText}` +
    `*• TOTAL SETTLEMENT: Rs. ${snapshot.total.toLocaleString()} PKR*\n` +
    `${savingsText}\n` +
    `*SETTLEMENT METHOD:*\n` +
    `• ${paymentSummary}\n` +
    `${paymentRefLine}\n` +
    `_Hello SYMBOLIC Studio, I placed order #${currentOrderNo} on the website and am sharing this summary optionally for reference/questions._`;

  return message;
}

/**
 * Builds a direct Artifact Specimen Inquiry message for a specific product.
 */
export function buildWhatsAppProductInquiry(product: {
  name: string;
  sku?: string;
  productId?: string;
  price: number;
  medium?: string;
  selectedSize?: string;
  selectedColor?: string;
}): string {
  const code = product.productId || product.sku || "SPECIMEN";
  const sizeText = product.selectedSize ? `\n• Preferred Size: ${product.selectedSize}` : "";
  const colorText = product.selectedColor ? `\n• Preferred Color/Finish: ${product.selectedColor}` : "";
  const mediumText = product.medium ? `\n• Classification: ${product.medium}` : "";

  return (
    `*SYMBOLIC // ARTIFACT SPECIMEN INQUIRY*\n` +
    `----------------------------------------\n` +
    `*ARTIFACT:* ${product.name}\n` +
    `*REGISTRY CODE:* #${code}\n` +
    `*VALUATION:* Rs. ${product.price.toLocaleString()} PKR${mediumText}${sizeText}${colorText}\n` +
    `----------------------------------------\n\n` +
    `Hello SYMBOLIC Concierge, I would like to inquire about this physical artifact specimen. Please confirm availability, sizing guidance, and delivery schedule.`
  );
}

/**
 * Builds a WhatsApp inquiry message for the user's active cart.
 */
export function buildWhatsAppCartInquiry(items: CartItem[], valuation: FinancialValuationResult): string {
  const itemsText = formatCartItemsForWhatsApp(items);
  const shippingText = valuation.isComplimentaryShipping 
    ? "Complimentary (0 PKR - Met Rs. 15,000 threshold)"
    : `Rs. ${valuation.shippingFee.toLocaleString()} PKR`;

  return (
    `*SYMBOLIC // ATELIER LEDGER INQUIRY*\n` +
    `----------------------------------------\n` +
    `*PROPOSED SPECIMENS:*\n` +
    `${itemsText}\n\n` +
    `*VALUATION SUMMARY:*\n` +
    `• Subtotal: Rs. ${valuation.subtotal.toLocaleString()} PKR\n` +
    (valuation.artifactOfferDiscountAmount > 0 ? `• Artifact Offer Discount: -Rs. ${valuation.artifactOfferDiscountAmount.toLocaleString()} PKR\n` : "") +
    (valuation.privilegePassDiscountAmount > 0 ? `• Privilege Pass (${valuation.privilegePassCode}): -Rs. ${valuation.privilegePassDiscountAmount.toLocaleString()} PKR\n` : "") +
    (valuation.referralDiscountAmount > 0 ? `• Referral Discount: -Rs. ${valuation.referralDiscountAmount.toLocaleString()} PKR\n` : "") +
    `• Archival Dispatch: ${shippingText}\n` +
    `*• ESTIMATED TOTAL: Rs. ${valuation.total.toLocaleString()} PKR*\n` +
    `----------------------------------------\n\n` +
    `Hello SYMBOLIC Atelier, I am preparing to acquire these specimens from my ledger. Please confirm stock readiness and payment guidance.`
  );
}

/**
 * Normalizes a customer phone number into international WhatsApp digits (without + or spaces).
 * Handles Pakistani local formats like 03XX-XXXXXXX -> 923XXXXXXXXX, +92..., 0092..., etc.
 */
export function normalizeCustomerWhatsAppPhone(phone?: string): string {
  if (!phone) return "";
  let digits = phone.replace(/[^\d+]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+")) {
    digits = digits.slice(1);
  }
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  // Local Pakistani mobile e.g. 03001234567 -> 923001234567
  if (digits.startsWith("03") && digits.length === 11) {
    digits = "92" + digits.slice(1);
  } else if (digits.startsWith("3") && digits.length === 10) {
    digits = "92" + digits;
  }
  return digits.replace(/\D/g, "");
}

export type StudioWhatsAppTemplateType =
  | "verify_order"
  | "payment_details"
  | "payment_confirmed"
  | "processing"
  | "dispatched"
  | "delivered"
  | "follow_up"
  | "quality_check";

/**
 * Formats an order's line items into a clear, readable breakdown for customer messages.
 */
export function formatOrderDetailLinesForCustomer(order: Order): string {
  const items = order.items || [];
  if (items.length === 0) {
    return "• SYMBOLIC Physical Artifact";
  }

  return items
    .map((item, idx) => {
      const mediumTag = item.medium ? ` [${item.medium}]` : "";
      const opts = item.options
        ? Object.entries(item.options)
            .filter(([, v]) => v && v !== "undefined" && v !== "null")
            .map(([k, v]) => `${k}: ${v}`)
            .join(", ")
        : "";
      const optsText = opts ? ` (${opts})` : "";
      const qty = item.quantity || 1;
      let line = `${idx + 1}. ${item.name}${mediumTag}${optsText} × ${qty}`;
      if (item.isCompleteArtifactSet && item.includedSpecimens && item.includedSpecimens.length > 0) {
        const pieces = item.includedSpecimens.map((s) => s.medium).join(", ");
        line += ` — Includes: ${pieces}`;
      }
      return line;
    })
    .join("\n");
}

/**
 * Builds the 2-Month Quality Assurance Check-In message personalized with customer name,
 * itemized order details, and specific questions about fabric comfort/durability and print quality.
 */
export function buildQualityCheckMessage(
  order: Order,
  options?: {
    format?: "whatsapp" | "plain";
    customNote?: string;
    nowMs?: number;
  }
): string {
  const isPlain = options?.format === "plain";
  const b = (text: string) => (isPlain ? text : `*${text}*`);
  const refNo = order.orderNumber || order.id.slice(0, 10).toUpperCase();
  const fullName =
    `${order.customerInfo?.firstName || ""} ${order.customerInfo?.lastName || ""}`.trim() ||
    "Valued Custodian";
  const orderDateText = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "earlier this season";

  const nowMs = options?.nowMs ?? Date.now();
  const ageDays = Math.max(0, Math.floor((nowMs - (order.createdAt || nowMs)) / (24 * 60 * 60 * 1000)));
  const agePhrase =
    ageDays >= 60
      ? `${Math.floor(ageDays / 30)} month${Math.floor(ageDays / 30) === 1 ? "" : "s"}`
      : "a little while";

  const itemsSummary = formatOrderDetailLinesForCustomer(order);
  const totalText = `Rs. ${(order.total || 0).toLocaleString()} PKR`;
  const customSuffix = options?.customNote?.trim()
    ? `\n\n${b("STUDIO NOTE:")}\n${options.customNote.trim()}`
    : "";

  return (
    `${b("SYMBOLIC // 2-MONTH QUALITY ASSURANCE CHECK-IN")}\n` +
    `----------------------------------------\n` +
    `Assalamu Alaikum ${b(fullName)},\n\n` +
    `It has been ${agePhrase} since you placed Order ${b(`#${refNo}`)} (${orderDateText} • ${totalText}), and we wanted to check in personally on your piece${(order.items?.length || 0) > 1 ? "s" : ""}.\n\n` +
    `${b(`ORDER DETAILS (#${refNo}):`)}\n` +
    `${itemsSummary}\n\n` +
    `At SYMBOLIC, long-term craftsmanship matters to us just as much as day one. Whenever you have a moment, could you let us know:\n` +
    `• How is the ${b("fabric")} doing? (comfort, weight, softness, stitching, and fit after wear)\n` +
    `• How is the ${b("printing")} holding up? (crispness, ink/detail durability, and look after washing)\n\n` +
    `Your honest feedback helps us protect our quality standards and refine every upcoming release. Thank you for wearing & carrying SYMBOLIC!${customSuffix}`
  );
}

export function buildQualityCheckEmailSubject(order: Order): string {
  const refNo = order.orderNumber || order.id.slice(0, 10).toUpperCase();
  const firstName = (order.customerInfo?.firstName || "").trim();
  const namePrefix = firstName ? `${firstName}, quick ` : "Quick ";
  return `${namePrefix}2-Month Quality Check-In on Your SYMBOLIC Order #${refNo}`;
}

export function getMailtoUrl(email: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Generates Studio-to-Customer WhatsApp verification & fulfillment messages.
 */
export function buildWhatsAppOrderVerificationMessage(
  order: Order,
  templateType: StudioWhatsAppTemplateType,
  context?: {
    paymentChannel?: string;
    courierName?: string;
    trackingNumber?: string;
    customNote?: string;
  }
): string {
  if (templateType === "quality_check") {
    return buildQualityCheckMessage(order, {
      format: "whatsapp",
      customNote: context?.customNote,
    });
  }

  const refNo = order.orderNumber || order.id.slice(0, 10).toUpperCase();
  const fullName = `${order.customerInfo?.firstName || ""} ${order.customerInfo?.lastName || ""}`.trim() || "Custodian";
  const addressParts = [
    order.customerInfo?.address,
    order.customerInfo?.city,
    order.customerInfo?.zip,
    order.customerInfo?.country,
  ]
    .filter((v) => v && String(v).trim().length > 0)
    .join(", ");

  const itemsSummary = (order.items || [])
    .map((item, idx) => {
      const opts = item.options
        ? Object.entries(item.options)
            .filter(([, v]) => v && v !== "undefined" && v !== "null")
            .map(([k, v]) => `${k}: ${v}`)
            .join(", ")
        : "";
      return `${idx + 1}. ${item.name}${opts ? ` (${opts})` : ""} × ${item.quantity || 1}`;
    })
    .join("\n");

  const totalText = `Rs. ${(order.total || 0).toLocaleString()} PKR`;
  const customSuffix = context?.customNote?.trim() ? `\n\n*STUDIO NOTE:*\n${context.customNote.trim()}` : "";

  if (templateType === "verify_order") {
    return (
      `*SYMBOLIC // ORDER VERIFICATION REQUEST*\n` +
      `----------------------------------------\n` +
      `Assalamu Alaikum *${fullName}*,\n` +
      `We received your artifact acquisition request *#${refNo}*.\n\n` +
      `*ORDER DETAILS:*\n` +
      `${itemsSummary || "• Reserved Specimens"}\n\n` +
      `*TOTAL VALUATION:* ${totalText}\n` +
      `*DISPATCH ADDRESS:* ${addressParts || "To be confirmed"}\n\n` +
      `Please reply *"CONFIRMED"* to verify your items, sizes, and delivery coordinates so we can proceed with allocation & settlement.${customSuffix}`
    );
  }

  if (templateType === "payment_details") {
    const channelLabel = context?.paymentChannel || order.whatsappVerification?.paymentChannel || "Direct IBFT / Raast / Nayapay";
    return (
      `*SYMBOLIC // SETTLEMENT CLEARANCE INSTRUCTIONS*\n` +
      `----------------------------------------\n` +
      `Assalamu Alaikum *${fullName}*,\n` +
      `Your artifacts for Order *#${refNo}* are reserved and ready for settlement.\n\n` +
      `*AMOUNT DUE:* ${totalText}\n` +
      `*PREFERRED CHANNEL:* ${channelLabel}\n\n` +
      `Please share a screenshot or transaction reference ID here once transferred so our studio can mark your order *WHATSAPP VERIFIED* and move it to preparation.${customSuffix}`
    );
  }

  if (templateType === "payment_confirmed") {
    const refId = order.whatsappVerification?.paymentReference
      ? `\n*PAYMENT REF:* ${order.whatsappVerification.paymentReference}`
      : "";
    return (
      `*SYMBOLIC // ORDER VERIFIED & CONFIRMED*\n` +
      `----------------------------------------\n` +
      `Assalamu Alaikum *${fullName}*,\n` +
      `Your Order *#${refNo}* (${totalText}) has been *VERIFIED VIA WHATSAPP*.${refId}\n\n` +
      `Our studio team is now preparing your physical artifacts under archival standards. We will notify you with your courier tracking details once dispatched.${customSuffix}`
    );
  }

  if (templateType === "processing") {
    return (
      `*SYMBOLIC // ORDER IN PROCESSING*\n` +
      `----------------------------------------\n` +
      `Assalamu Alaikum *${fullName}*,\n` +
      `Your Order *#${refNo}* (${totalText}) is now actively *IN PROCESSING* at the SYMBOLIC studio.\n\n` +
      `*ARTIFACTS IN PREPARATION:*\n` +
      `${itemsSummary || "• Reserved Specimens"}\n\n` +
      `Our atelier team is inspecting, finishing, and packing your pieces under archival standards. We will share your courier tracking details right as your parcel is dispatched to ${addressParts || order.customerInfo?.city || "your address"}.${customSuffix}`
    );
  }

  if (templateType === "dispatched") {
    const courier = context?.courierName || order.courierName || "Express Courier";
    const tracking = context?.trackingNumber || order.trackingNumber || "Pending Tracking Code";
    return (
      `*SYMBOLIC // ARTIFACT DISPATCH NOTIFICATION*\n` +
      `----------------------------------------\n` +
      `Assalamu Alaikum *${fullName}*,\n` +
      `Your Order *#${refNo}* has been *DISPATCHED*!\n\n` +
      `*ITEMS DISPATCHED:*\n` +
      `${itemsSummary || "• SYMBOLIC Physical Artifact"}\n\n` +
      `*COURIER:* ${courier}\n` +
      `*TRACKING NUMBER:* ${tracking}\n` +
      `*DESTINATION:* ${addressParts || order.customerInfo?.city || "Your address"}\n\n` +
      `Thank you for carrying SYMBOLIC. We will confirm once delivered.${customSuffix}`
    );
  }

  if (templateType === "delivered") {
    return (
      `*SYMBOLIC // ORDER DELIVERED — THANK YOU*\n` +
      `----------------------------------------\n` +
      `Assalamu Alaikum *${fullName}*,\n` +
      `Your Order *#${refNo}* (${totalText}) has been *DELIVERED*!\n\n` +
      `*DELIVERED ARTIFACTS:*\n` +
      `${itemsSummary || "• SYMBOLIC Physical Artifact"}\n\n` +
      `Thank you sincerely for choosing SYMBOLIC and carrying our work. Every specimen is crafted to endure with meaning — if you ever need sizing assistance, garment care tips, or support, simply reply to us here.\n\n` +
      `JazakAllahu Khayran for being part of the archive.${customSuffix}`
    );
  }

  return (
    `*SYMBOLIC // STUDIO CONCIERGE FOLLOW-UP*\n` +
    `----------------------------------------\n` +
    `Assalamu Alaikum *${fullName}*,\n` +
    `Following up regarding your Order *#${refNo}* (${totalText}). Please let us know if you need any assistance or confirmation on WhatsApp.${customSuffix}`
  );
}

export interface ParsedWhatsAppOrderMessage {
  orderNumber?: string;
  customerName?: string;
  phone?: string;
  email?: string;
  address?: string;
  total?: number;
  subtotal?: number;
  shipping?: number;
  discount?: number;
  referralCode?: string;
  items: Array<{
    name: string;
    medium?: string;
    optionsText?: string;
    quantity: number;
    valuation: number;
  }>;
  rawText: string;
}

/**
 * Parses an incoming WhatsApp order directive or verification message pasted by the studio owner.
 */
export function parseWhatsAppOrderDirectiveText(rawText: string): ParsedWhatsAppOrderMessage {
  const text = rawText || "";
  const orderMatch =
    text.match(/ORDER REGISTRY:\*?\s*#?([A-Z0-9-]+)/i) ||
    text.match(/#(SYM-[A-Z0-9-]+|ORD-[A-Z0-9-]+)/i) ||
    text.match(/\b(SYM-\d{4,8})\b/i);

  const nameMatch = text.match(/Name:\s*(.+)/i);
  const phoneMatch = text.match(/(?:Contact\s*\/\s*WhatsApp|WhatsApp|Phone|Line):\s*([^\n\r]+)/i);
  const emailMatch = text.match(/Email:\s*([^\s\n\r]+)/i);
  const addressMatch = text.match(/Dispatch Address:\s*(.+)/i);

  const parseAmount = (regex: RegExp): number | undefined => {
    const m = text.match(regex);
    if (!m || !m[1]) return undefined;
    const numeric = Number(m[1].replace(/,/g, ""));
    return isNaN(numeric) ? undefined : numeric;
  };

  const total = parseAmount(/TOTAL SETTLEMENT:\s*Rs\.?\s*([\d,]+)/i) ?? parseAmount(/TOTAL:\s*Rs\.?\s*([\d,]+)/i);
  const subtotal = parseAmount(/Artifact Subtotal:\s*Rs\.?\s*([\d,]+)/i);
  const discount = parseAmount(/Referral Privilege[^:]*:\s*-?Rs\.?\s*([\d,]+)/i);
  const shipping = parseAmount(/Archival Courier Dispatch:\s*Rs\.?\s*([\d,]+)/i);
  const referralMatch = text.match(/Referral Privilege\s*\(([^)]+)\)/i);

  // Extract items block like: 1. *SUMUD* [T-SHIRT] (Size: L)\n Qty: 1 | Valuation: Rs. 3,500 PKR
  const items: ParsedWhatsAppOrderMessage["items"] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const itemHeader = line.match(/^\d+\.\s*\*?([^*\[\n]+?)\*?(?:\s*\[([^\]]+)\])?(?:\s*\(([^)]+)\))?$/);
    if (itemHeader) {
      const nextLine = (lines[i + 1] || "").trim();
      const qtyMatch = nextLine.match(/Qty:\s*(\d+)/i);
      const valMatch = nextLine.match(/Valuation:\s*Rs\.?\s*([\d,]+)/i);
      items.push({
        name: itemHeader[1].trim(),
        medium: itemHeader[2]?.trim(),
        optionsText: itemHeader[3]?.trim(),
        quantity: qtyMatch ? Number(qtyMatch[1]) : 1,
        valuation: valMatch ? Number(valMatch[1].replace(/,/g, "")) : 0,
      });
    }
  }

  return {
    orderNumber: orderMatch?.[1]?.trim().toUpperCase(),
    customerName: nameMatch?.[1]?.trim(),
    phone: phoneMatch?.[1]?.trim(),
    email: emailMatch?.[1]?.trim(),
    address: addressMatch?.[1]?.trim(),
    total,
    subtotal,
    shipping,
    discount,
    referralCode: referralMatch?.[1]?.trim(),
    items,
    rawText: text,
  };
}

/**
 * Generates an accessible, reliable WhatsApp Web and Mobile deep-link URL.
 */
export function getWhatsAppUrl(message: string, phone: string = STUDIO_WHATSAPP_NUMBER): string {
  const encoded = encodeURIComponent(message);
  return `https://api.whatsapp.com/send?phone=${phone}&text=${encoded}`;
}

/**
 * Opens WhatsApp in a new tab/window, with graceful fallback.
 */
export function openWhatsAppChat(message: string, phone: string = STUDIO_WHATSAPP_NUMBER): Window | null {
  const cleanPhone = normalizeCustomerWhatsAppPhone(phone) || STUDIO_WHATSAPP_NUMBER;
  const url = getWhatsAppUrl(message, cleanPhone);
  try {
    return window.open(url, "_blank", "noopener,noreferrer");
  } catch (err) {
    console.warn("Failed to open WhatsApp window automatically:", err);
    return null;
  }
}
