export const LEGAL_LAST_UPDATED = "December 26, 2026";

export interface BusinessDetails {
  brandName: string;
  secondaryBrandName: string;
  parentInitiative: string;
  cityCountry: string;
  currency: string;
  whatsappDisplay: string;
  whatsappDigits: string;
  whatsappUrl: string;
  instagramHandle: string;
  instagramUrl: string;
  // Owner-required formal fields (kept transparent until updated by business owner)
  legalEntityName: string;
  registeredAddress: string;
  supportEmail: string;
  registrationNumber: string;
}

export const BUSINESS_DETAILS: BusinessDetails = {
  brandName: "SYMBOLIC",
  secondaryBrandName: "SYMBOLIC MUSLIMS",
  parentInitiative: "LEOD (Let's Establish Our Deen)",
  cityCountry: "Islamabad, Islamabad Capital Territory, Pakistan",
  currency: "PKR (Pakistani Rupee)",
  whatsappDisplay: "+92 334 2764183",
  whatsappDigits: "923342764183",
  whatsappUrl: "https://wa.me/923342764183",
  instagramHandle: "@symbolic_muslims",
  instagramUrl: "https://www.instagram.com/symbolic_muslims",
  legalEntityName: "[LEGAL ENTITY OR SOLE PROPRIETOR NAME — OWNER TO COMPLETE]",
  registeredAddress: "[FULL BUSINESS & RETURN STREET ADDRESS, ISLAMABAD, PAKISTAN — OWNER TO COMPLETE]",
  supportEmail: "symbolicmuslims@gmail.com",
  registrationNumber: "[SECP / NTN TAX REGISTRATION NUMBER IF APPLICABLE — OWNER TO COMPLETE]",
};

export interface ThirdPartyServiceEntry {
  service: string;
  purpose: string;
  dataShared: string;
  location: string;
}

export const THIRD_PARTY_SERVICES: ThirdPartyServiceEntry[] = [
  {
    service: "Google Firebase Authentication",
    purpose: "Optional passwordless customer sign-in via Google OAuth 2.0 and owner session verification.",
    dataShared: "Account email address, Google display name, profile photo URL, and authentication token.",
    location: "Google Cloud / Firebase Authentication",
  },
  {
    service: "Google Cloud Firestore",
    purpose: "Storing product catalog configuration, customer orders, optional saved profile delivery details, privilege pass validation, and refund requests.",
    dataShared: "Order items, checkout contact details you submit, account profile fields, and refund request records.",
    location: "Google Cloud Firestore",
  },
  {
    service: "WhatsApp (wa.me External Link)",
    purpose: "Optional customer-initiated messaging for order verification, payment reference confirmation, or refund inquiries.",
    dataShared: "Only the message details you choose to send when clicking a WhatsApp link.",
    location: "Meta / WhatsApp (only if you initiate a chat)",
  },
];

export const APPLICABLE_LAWS = [
  {
    title: "Islamabad Capital Territory Consumer Protection Act, 1995 (and Provincial Consumer Protection Acts)",
    summary:
      "Applies to goods sold to consumers in Pakistan, requiring accurate product descriptions, transparent PKR pricing, honoring stated return/defect remedies, and prohibiting false or unverified material claims.",
  },
  {
    title: "Electronic Transactions Ordinance (ETO), 2002 (Pakistan)",
    summary:
      "Provides legal recognition for electronic orders, checkout confirmations, consent checkboxes, and digital transaction records created on this storefront.",
  },
  {
    title: "Prevention of Electronic Crimes Act (PECA), 2016 (Pakistan)",
    summary:
      "Governs unauthorized access, misuse of personal data, and protection of customer account records stored electronically.",
  },
  {
    title: "State Bank of Pakistan (SBP) Digital & Merchant Payment Standards",
    summary:
      "Requires clear pre-purchase disclosure of Cash on Delivery (COD) and manual bank transfer channels (IBFT / Raast / Nayapay), total payable PKR amounts, and shipping fees prior to order placement.",
  },
  {
    title: "International Privacy & E-Commerce Alignment (GDPR / UK GDPR / CCPA Principles)",
    summary:
      "If accessed from outside Pakistan, non-essential referral attribution storage is gated behind your explicit consent, data collection is minimized to what is needed to fulfill your order, and you may request access, correction, or deletion of your records.",
  },
];

export const IMAGE_COPYRIGHT_NOTICE =
  "All original artwork, typographic compositions, calligraphy layouts, product mockups, and editorial photography displayed on SYMBOLIC are claimed as original studio works or commissioned assets created for SYMBOLIC / LEOD, unless explicitly licensed. Owner must maintain internal license/assignment proof for all third-party photography, avatar illustrations, and garment blanks before commercial distribution.";
