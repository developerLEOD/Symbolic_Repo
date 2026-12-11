/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PrivilegePassDiscountType, ReferralSettings } from "../types";

export const COMPLIMENTARY_SHIPPING_THRESHOLD = 15000;
export const STANDARD_SHIPPING_FEE = 300;

export interface FinancialValuationItem {
  price: number | string;
  quantity: number | string;
}

export interface AppliedReferralState {
  code: string;
  discountPercentage: number;
  discountAmount?: number;
  message?: string;
  referrerUid?: string;
  referrerEmail?: string;
  isReferrerReward?: boolean;
}

export interface AppliedPrivilegePassState {
  code: string;
  label: string;
  discountType: PrivilegePassDiscountType;
  discountValue: number;
  maxDiscountCap?: number;
  minimumOrderAmount?: number;
  freeShipping?: boolean;
  stackableWithReferral?: boolean;
  description?: string;
}

export interface FinancialValuationParams {
  items: FinancialValuationItem[];
  appliedReferral?: AppliedReferralState | null;
  referralSettings?: ReferralSettings | null;
  appliedPrivilegePass?: AppliedPrivilegePassState | null;
}

export interface FinancialValuationResult {
  // Subtotal / Specimens Valuation
  subtotal: number;
  totalQuantity: number;

  // Referral Calculations
  hasReferral: boolean;
  referralCode?: string;
  referralDiscountPercentage: number;
  isReferrerReward: boolean;
  isReferralEligible: boolean;
  referralIneligibleReason?: string;
  rawReferralDiscount: number;
  isDiscountCapped: boolean;
  discountCap: number;
  referralDiscountAmount: number;

  // Privilege Pass Calculations
  hasPrivilegePass: boolean;
  privilegePassCode?: string;
  privilegePassLabel?: string;
  privilegePassDiscountType?: PrivilegePassDiscountType;
  privilegePassDiscountValue: number;
  isPrivilegePassEligible: boolean;
  privilegePassIneligibleReason?: string;
  rawPrivilegePassDiscount: number;
  isPrivilegePassCapped: boolean;
  privilegePassDiscountCap: number;
  privilegePassDiscountAmount: number;
  privilegePassFreeShipping: boolean;

  // Combined Total Discount (Referral + Privilege Pass, safely clamped to subtotal)
  discountAmount: number;

  // Transit Dispatch Calculations
  isComplimentaryShipping: boolean;
  shippingThreshold: number;
  amountNeededForComplimentaryShipping: number;
  shippingFee: number;

  // Total Settlement
  total: number;

  // Total Customer Savings
  shippingSavings: number;
  totalSavings: number;
}

/**
 * Single source of truth for financial valuation across Cart, Checkout, and Analytics.
 */
export function calculateFinancialValuation({
  items,
  appliedReferral,
  referralSettings,
  appliedPrivilegePass,
}: FinancialValuationParams): FinancialValuationResult {
  // 1. Calculate safe subtotal & total quantity
  let subtotal = 0;
  let totalQuantity = 0;

  if (Array.isArray(items)) {
    for (const item of items) {
      const price = Math.max(0, Number(item?.price) || 0);
      const qty = Math.max(1, Math.floor(Number(item?.quantity) || 1));
      subtotal += price * qty;
      totalQuantity += qty;
    }
  }

  // 2. Privilege Pass Calculations
  const hasPrivilegePass = Boolean(appliedPrivilegePass && appliedPrivilegePass.code);
  const privilegePassCode = appliedPrivilegePass?.code;
  const privilegePassLabel = appliedPrivilegePass?.label;
  const privilegePassDiscountType = appliedPrivilegePass?.discountType;
  const privilegePassDiscountValue = Math.max(0, Number(appliedPrivilegePass?.discountValue) || 0);
  const privilegePassDiscountCap = Math.max(0, Number(appliedPrivilegePass?.maxDiscountCap) || 0);
  const passMinOrder = Math.max(0, Number(appliedPrivilegePass?.minimumOrderAmount) || 0);

  let isPrivilegePassEligible = false;
  let privilegePassIneligibleReason: string | undefined;
  let rawPrivilegePassDiscount = 0;
  let isPrivilegePassCapped = false;
  let privilegePassDiscountAmount = 0;
  let privilegePassFreeShipping = false;

  if (hasPrivilegePass && appliedPrivilegePass) {
    if (passMinOrder > 0 && subtotal < passMinOrder) {
      isPrivilegePassEligible = false;
      privilegePassIneligibleReason = `Requires minimum order subtotal of Rs. ${passMinOrder.toLocaleString()} PKR (Current: Rs. ${subtotal.toLocaleString()} PKR).`;
    } else if (subtotal > 0) {
      isPrivilegePassEligible = true;
      privilegePassFreeShipping = Boolean(appliedPrivilegePass.freeShipping);

      if (appliedPrivilegePass.discountType === "percentage") {
        const clampedPct = Math.min(100, privilegePassDiscountValue);
        rawPrivilegePassDiscount = Math.round((subtotal * clampedPct) / 100);
        if (privilegePassDiscountCap > 0 && rawPrivilegePassDiscount > privilegePassDiscountCap) {
          isPrivilegePassCapped = true;
          privilegePassDiscountAmount = privilegePassDiscountCap;
        } else {
          privilegePassDiscountAmount = rawPrivilegePassDiscount;
        }
      } else {
        rawPrivilegePassDiscount = Math.round(privilegePassDiscountValue);
        privilegePassDiscountAmount = Math.min(subtotal, rawPrivilegePassDiscount);
      }
    }
  }

  // 3. Referral Program Calculations
  const hasReferral = Boolean(appliedReferral && appliedReferral.code);
  const isEnabled = referralSettings ? referralSettings.isEnabled !== false : true;
  const referralCode = appliedReferral?.code;
  const referralDiscountPercentage = Math.max(0, Number(appliedReferral?.discountPercentage) || 0);
  const isReferrerReward = Boolean(appliedReferral?.isReferrerReward);

  let isReferralEligible = false;
  let referralIneligibleReason: string | undefined;
  let rawReferralDiscount = 0;
  let isDiscountCapped = false;
  const discountCap = referralSettings ? Math.max(0, Number(referralSettings.maxDiscountCap) || 0) : 0;
  let referralDiscountAmount = 0;

  if (hasReferral) {
    if (hasPrivilegePass && appliedPrivilegePass && !appliedPrivilegePass.stackableWithReferral) {
      isReferralEligible = false;
      referralIneligibleReason = `Paused while Privilege Pass ${appliedPrivilegePass.code} is active (non-stackable).`;
    } else if (!isEnabled) {
      isReferralEligible = false;
      referralIneligibleReason = "The referral program is currently deactivated.";
    } else {
      const minOrderAmount = referralSettings ? Math.max(0, Number(referralSettings.minimumOrderAmount) || 0) : 0;

      if (minOrderAmount > 0 && subtotal < minOrderAmount) {
        isReferralEligible = false;
        referralIneligibleReason = `Requires minimum order subtotal of Rs. ${minOrderAmount.toLocaleString()} PKR (Current: Rs. ${subtotal.toLocaleString()} PKR).`;
      } else if (subtotal > 0 && referralDiscountPercentage > 0) {
        isReferralEligible = true;
        rawReferralDiscount = Math.round((subtotal * referralDiscountPercentage) / 100);

        if (discountCap > 0 && rawReferralDiscount > discountCap) {
          isDiscountCapped = true;
          referralDiscountAmount = discountCap;
        } else {
          isDiscountCapped = false;
          referralDiscountAmount = rawReferralDiscount;
        }
      }
    }
  }

  // Clamp combined discounts so total discount never exceeds subtotal
  if (privilegePassDiscountAmount + referralDiscountAmount > subtotal) {
    referralDiscountAmount = Math.max(0, subtotal - privilegePassDiscountAmount);
  }
  const discountAmount = Math.min(subtotal, privilegePassDiscountAmount + referralDiscountAmount);

  // 4. Shipping & Archival Dispatch
  const meetsShippingThreshold = subtotal >= COMPLIMENTARY_SHIPPING_THRESHOLD;
  const isComplimentaryShipping = meetsShippingThreshold || (privilegePassFreeShipping && subtotal > 0);
  const amountNeededForComplimentaryShipping = isComplimentaryShipping
    ? 0
    : Math.max(0, COMPLIMENTARY_SHIPPING_THRESHOLD - subtotal);
  const shippingFee = subtotal > 0 ? (isComplimentaryShipping ? 0 : STANDARD_SHIPPING_FEE) : 0;
  const shippingSavings = isComplimentaryShipping && subtotal > 0 ? STANDARD_SHIPPING_FEE : 0;

  // 5. Total Settlement
  const total = Math.max(0, subtotal - discountAmount + shippingFee);
  const totalSavings = discountAmount + shippingSavings;

  return {
    subtotal,
    totalQuantity,
    hasReferral,
    referralCode,
    referralDiscountPercentage,
    isReferrerReward,
    isReferralEligible,
    referralIneligibleReason,
    rawReferralDiscount,
    isDiscountCapped,
    discountCap,
    referralDiscountAmount,
    hasPrivilegePass,
    privilegePassCode,
    privilegePassLabel,
    privilegePassDiscountType,
    privilegePassDiscountValue,
    isPrivilegePassEligible,
    privilegePassIneligibleReason,
    rawPrivilegePassDiscount,
    isPrivilegePassCapped,
    privilegePassDiscountCap,
    privilegePassDiscountAmount,
    privilegePassFreeShipping,
    discountAmount,
    isComplimentaryShipping,
    shippingThreshold: COMPLIMENTARY_SHIPPING_THRESHOLD,
    amountNeededForComplimentaryShipping,
    shippingFee,
    total,
    shippingSavings,
    totalSavings,
  };
}
