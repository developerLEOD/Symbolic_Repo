/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type CategoryTaxonomy = "HEADWEAR" | "VESSELS" | "STATEMENTS" | "OBJECTS" | "WEAR";

export interface Category {
  id: string;
  name: string;
  label: CategoryTaxonomy | string;
  description?: string;
  order: number;
}

export interface GarmentTypeConfig {
  id: string;
  name: string; // e.g. "Regular Fit", "Oversized", "Drop Shoulder", "Heavyweight", "Boxy Fit"
  basePrice: number; // e.g. 4200
  skuPrefix?: string;
  description?: string;
}

export interface ArtifactTypeItem {
  id: string;
  name: string; // e.g. "T-Shirts", "Hoodies", "Full Sleeves", "Bags", "Caps", "Mugs"
  description?: string;
  order: number;
}

export interface Medium {
  id: string;
  name: string; // e.g. "WEAR", "CARRY", "HEADWEAR", "VESSELS"
  description?: string;
  order: number;
  types: ArtifactTypeItem[];
}

// Alias for backward compatibility
export type ArtifactClassification = Medium;

export interface CustomArtifactTag {
  id: string;
  name: string; // e.g. "Heavyweight", "Drop Shoulder", "Oversized", "Series 01"
  description?: string;
  color?: string; // Optional accent badge color
  createdAt?: number;
}

export interface TaxonomyCatalog {
  classifications: Medium[];
  mediums?: Medium[];
  tags: CustomArtifactTag[];
  updatedAt?: number;
  updatedBy?: string;
}

export interface ProductColorConfig {
  id: string;
  name: string; // e.g. "Charcoal Black", "Washed Raw Ecru", "Olive Sand"
  hex: string;  // e.g. "#1C1C1C", "#F4F1EA", "#555A4C"
}

export type ArtifactStatus = "draft" | "coming_soon" | "published" | "active" | "archived";
export type SpecimenStatus = "draft" | "available" | "active" | "sold_out" | "discontinued";

export interface SpecimenMediumConfig {
  id: string; // e.g. "t-shirt", "hoodie", "full-sleeve", "p-cap", "mug", "tote-bag"
  name: string; // e.g. "T-Shirt", "Hoodie", "Full Sleeve", "P-Cap", "Mug", "Tote Bag"
  category: "wear" | "headwear" | "vessels" | "carry";
  description?: string;
  defaultGarmentTypes?: string[];
  defaultType?: string;
  defaultMaterial?: string;
  defaultWeight?: string;
  defaultFit?: string;
  defaultPrintMethod?: string;
  defaultDimensions?: string;
  defaultCapacity?: string;
  defaultCareInstructions?: string;
  defaultFinish?: string;
  defaultSizes?: string[];
  defaultPrice?: number;
}

export type VariantAvailabilityRule = "limited_quantity" | "release_window";

export interface Specimen {
  id: string; // Unique specimen ID e.g. "spec_sumud_tshirt"
  parentArtifactId: string; // Links to parent Artifact
  medium: string; // "T-Shirt" | "Hoodie" | "Full Sleeve" | "P-Cap" | "Mug" | etc.
  mediumCategory?: "wear" | "headwear" | "vessels" | "carry";
  type?: string; // e.g. "Drop Shoulder", "Oversized", "Structured 6-Panel"
  garmentType?: string;
  sku: string;
  price: number;
  inventory: number;
  availability: boolean;
  status: SpecimenStatus;
  images: string[];
  thumbnailImage?: string;

  // Variant identity & differentiation (limited-edition specimens)
  variantName?: string;        // e.g. "Arabic Calligraphic Cut", "English Stencil Edition"
  variantCode?: string;        // e.g. "V-01", "AR-CUT"
  focalLanguage?: string;      // e.g. "Arabic", "English", "Bilingual (AR / EN)"
  typography?: string;         // e.g. "Thuluth Script", "Monospace Stencil"
  variantInscription?: string; // Optional variant-specific inscription
  variantNotes?: string;       // Editorial note describing what differentiates this variant

  // Variant availability rules & individual specimen release constraints
  availabilityRule?: VariantAvailabilityRule; // "limited_quantity" | "release_window"
  limitedQuantity?: number;    // Edition cap (total pieces allotted for limited_quantity)
  releaseWindowStart?: string; // Optional ISO timestamp for window start
  releaseWindowEnd?: string;   // ISO timestamp deadline for release_window
  
  // Physical & tactile parameters
  color?: string;
  colorHex?: string;
  availableColors?: ProductColorConfig[];
  availableSizes?: string[];
  availableFabrics?: string[];
  material?: string;
  weight?: string;
  fabricGsm?: string;
  fit?: string;
  printMethod?: string;
  edition?: string;
  editionDetails?: string;
  careInstructions?: string;
  finish?: string;
  dimensions?: string;
  capacity?: string;

  // Inherited/cached identity from parent Artifact
  artifactName?: string;
  artifactGraphic?: string;
  artifactInscription?: string;
  
  createdAt?: number;
  updatedAt?: number;
}

export interface SpecimenTrackingRecord {
  specimenId: string;
  parentArtifactId?: string;
  claimedCount: number;
  updatedAt: number;
  lastClaimedAt?: number;
}

export interface ArtifactVariant {
  id: string;
  name: string;
  code?: string;
  thumbnail: string;
  focalLanguage?: string;
  typography?: string;
  colorway?: string;
  colorHex?: string;
  inscription?: string;
  notes?: string;
  availabilityRule: VariantAvailabilityRule;
  limitedQuantity?: number;
  releaseWindowStart?: string;
  releaseWindowEnd?: string;
  status?: SpecimenStatus;
  specimenImages: Record<string, string[]>;
  createdAt?: number;
  updatedAt?: number;
}

export type ArtifactOfferConstraintMode = "duration" | "quantity" | "both";

export type ArtifactOfferCompleteSetMode = "stack_on_set" | "best_of";

export interface ArtifactOfferConfig {
  enabled: boolean;
  offerCycleId?: string;
  title?: string;
  subtitle?: string;
  badgeLabel?: string;
  discountPercentage: number;
  maxDiscountPerUnit?: number | null;
  constraintMode: ArtifactOfferConstraintMode;
  startsAt?: string | null;
  endsAt?: string | null;
  maxSpecimens?: number | null;
  minQuantity?: number;
  maxPerOrder?: number | null;
  eligibleSpecimenIds?: string[];
  applyToCompleteSet?: boolean;
  completeSetMode?: ArtifactOfferCompleteSetMode;
  stackableWithPrivilegePass?: boolean;
  stackableWithReferral?: boolean;
  showCountdown?: boolean;
  showRemainingUnits?: boolean;
}

export interface ArtifactOfferTrackingRecord {
  artifactId: string;
  offerCycleId?: string;
  claimedCount: number;
  updatedAt: number;
  lastOrderId?: string;
}

export interface AppliedArtifactOfferSummary {
  artifactId: string;
  artifactName: string;
  offerCycleId?: string;
  title?: string;
  discountPercentage: number;
  discountedSpecimenUnits: number;
  discountAmount: number;
}

export interface ArtifactOfferOrderClaim {
  artifactId: string;
  offerCycleId?: string;
  units: number;
}

export interface Artifact {
  id: string; // Unique artifact ID
  artifactId: string; // Internal identifier / code (e.g. "SYM-01", "ART-SUMUD")
  name: string; // The design name (e.g. "SUMUD", "STATUS: RESISTING", "ALIF")
  shortDescription: string;
  description: string;
  concept?: string; // Meaning / ideological thesis
  graphic: string; // Central artwork / design graphic
  images: string[]; // Primary artifact visual assets
  thumbnailImage?: string;
  
  // 4 Pillars of Symbolic Representation & Inscription
  inscription?: string; // Primary symbol / inscription e.g. "صُمُود", "أَلِف"
  pillar1Represents?: string; // Pillar 01: What the symbol represents
  pillar2WhyChosen?: string; // Pillar 02: Why it was chosen
  pillar3Communicates?: string; // Pillar 03: What the artifact communicates
  pillar4WearerCarries?: string; // Pillar 04: What idea the wearer carries
  symbolicTagline?: string;
  
  collectionName: string; // e.g. "Be Palestine", "Be Symbolic"
  tags: string[]; // e.g. ["Series 01", "Steadfast", "Drop Shoulder"]
  releaseInfo?: string; // e.g. "Series 01 // Steadfast Foundation"
  internalNotes?: string;
  status: ArtifactStatus;
  isComingSoon?: boolean;
  comingSoon?: boolean;
  launchDate?: string;
  launchAnnouncement?: string;
  
  specimenIds: string[]; // List of attached specimen IDs
  variants?: ArtifactVariant[]; // Limited-edition artifact variants with own thumbnails & granted specimen images
  
  // Complete Artifact Set Pricing
  setPriceOverride?: number | null; // Optional custom complete artifact set price
  setDiscountPercentage?: number; // Optional discount percentage for acquiring complete set (e.g. 10%)
  completeSetDiscountPercent?: number; // Alias for setDiscountPercentage

  // Artifact-Specific Promotional Offer Mechanism
  offer?: ArtifactOfferConfig;
  
  order?: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface ArtifactWithSpecimens extends Artifact {
  specimens: Specimen[];
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  price: number;
  inventoryQuantity: number;
  inStock?: boolean;
  priceOverride?: number | null;
  garmentType?: string;
  color?: string;
  colorHex?: string;
  size?: string;
  option1Name?: string;
  option1Value?: string;
  option2Name?: string;
  option2Value?: string;
  option3Name?: string;
  option3Value?: string;
}

export interface Product {
  id: string;
  productId?: string; // e.g. "SYM-01"
  name: string;
  description: string;
  price: number;
  categoryId: string;
  category?: string;
  sku: string;
  images: string[];
  thumbnailImage?: string;
  
  // Artifact & Specimen Hierarchy Links
  parentArtifactId?: string;
  specimenIds?: string[];
  graphic?: string;
  isArtifactMaster?: boolean;
  specimens?: Specimen[];
  
  // Multi-axis Variant Architecture Configuration
  garmentTypes?: GarmentTypeConfig[];
  availableColors?: ProductColorConfig[];
  availableSizes?: string[];
  
  // Material & Construction specifications
  material?: string;
  weight?: string; // e.g. "400 GSM"
  fit?: string; // e.g. "BOXY RELAXED CUT", "STRUCTURED 6-PANEL"
  printMethod?: string; // e.g. "DIRECT SCREEN MATRIX", "TONAL EMBROIDERY"
  edition?: string;
  color?: string;
  colorHex?: string;
  capacity?: string;
  dimensions?: string;
  careInstructions?: string;
  finish?: string;
  
  // Meaning & 4 Pillars of Symbolic Representation
  inscription?: string; // Primary symbol / inscription e.g. "أَلِف", "صُمُود"
  pillar1Represents?: string; // Pillar 01: Doctrine / Scriptural Roots - What the symbol represents
  pillar2WhyChosen?: string; // Pillar 02: Intent / Deliberate Selection - Why it was chosen
  pillar3Communicates?: string; // Pillar 03: Transmission / Public Witness - What the artifact communicates
  pillar4WearerCarries?: string; // Pillar 04: Covenant / Inward Burden - What idea the wearer is carrying
  
  // Legacy aliases for full backward compatibility
  statement?: string; // What idea the wearer carries
  representation?: string; // Why the wearer chooses this
  wearingCommunicates?: string; // What wearing this communicates
  statementMeaning?: string; // What the symbol represents
  brandPlacement?: string; // e.g. "Subtle interior neck label; primary surface belongs to wearer"
  provenance?: string;
  
  // Owner-only Medium & Tagging System
  medium?: string; // Primary medium e.g. "T-Shirt", "P-Cap", "Mug", "Hoodie"
  artifactClassification?: string; // Legacy alias for medium e.g. "WEAR", "CARRY", "HEADWEAR", "VESSELS"
  artifactType?: string; // Primary specific artifact type e.g. "T-Shirts", "Hoodies", "Caps", "Mugs"
  artifactTags?: string[]; // Multiple owner-defined tags e.g. ["Heavyweight", "Drop Shoulder", "Series 01"]
  
  // Real inventory and availability
  inventory: number;
  availability: boolean;
  isComingSoon?: boolean;
  comingSoon?: boolean;
  status?: string;
  
  collectionName?: string;
  symbolicTagline?: string;
}

export interface CartItem {
  id: string; // composite id: productId + variantId or artifactId_set
  productId: string;
  variantId?: string;
  variantName?: string;
  variantCode?: string;
  variantGraphic?: string;
  specimenId?: string;
  artifactId?: string;
  isCompleteArtifactSet?: boolean;
  isSetBundle?: boolean;
  includedSpecimens?: Array<{
    specimenId: string;
    medium: string;
    price: number;
    size?: string;
    color?: string;
    fabric?: string;
  }>;
  name: string;
  price: number;
  originalPrice?: number;
  offerTitle?: string;
  quantity: number;
  image: string;
  categoryLabel: string;
  medium?: string;
  options?: { [key: string]: string };
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'pending_wa_verification'
  | 'wa_verified';

export type OrderPaymentStatus =
  | 'unpaid'
  | 'awaiting_confirmation'
  | 'paid'
  | 'refunded';

export type OrderPaymentChannel =
  | 'COD'
  | 'IBFT'
  | 'Meezan'
  | 'Raast'
  | 'Nayapay'
  | 'Other';

export type WhatsAppVerificationStatus =
  | 'unverified'
  | 'awaiting_reply'
  | 'verified'
  | 'flagged';

export interface WhatsAppVerificationInfo {
  status: WhatsAppVerificationStatus;
  verifiedAt?: number;
  verifiedBy?: string;
  lastContactedAt?: number;
  paymentChannel?: OrderPaymentChannel;
  paymentReference?: string;
  messageLog?: string;
  note?: string;
}

export type QualityCheckStatus =
  | 'pending'
  | 'sent'
  | 'responded'
  | 'dismissed';

export interface QualityCheckReminderInfo {
  status: QualityCheckStatus;
  sentAt?: number;
  sentBy?: string;
  channel?: 'whatsapp' | 'email' | 'manual';
  messageDraft?: string;
  customerFeedback?: string;
  respondedAt?: number;
  dismissedAt?: number;
  dismissedBy?: string;
}

export interface Order {
  id: string;
  orderNumber?: string;
  userId?: string | null;
  items: CartItem[];
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  totalSavings?: number;
  isComplimentaryShipping?: boolean;
  status: OrderStatus;
  paymentMethod?: string;
  paymentStatus?: OrderPaymentStatus;
  paymentChannel?: OrderPaymentChannel;
  paymentReference?: string;
  confirmedAt?: number;
  confirmedBy?: string;
  customerNotes?: string;
  createdAt: number;
  updatedAt?: number;
  updatedBy?: string;
  referralCode?: string | null;
  referrerUid?: string | null;
  isReferrerReward?: boolean;
  referralDiscount?: number;
  privilegePassCode?: string | null;
  privilegePassLabel?: string | null;
  privilegePassDiscount?: number;
  privilegePassDiscountType?: PrivilegePassDiscountType | null;
  privilegePassDiscountValue?: number;
  privilegePassFreeShipping?: boolean;
  privilegePassRedemptionReleased?: boolean;
  specimenStockTracked?: boolean;
  specimenStockReleased?: boolean;
  artifactOfferDiscount?: number;
  appliedArtifactOffers?: AppliedArtifactOfferSummary[];
  artifactOfferClaims?: ArtifactOfferOrderClaim[];
  artifactOfferTracked?: boolean;
  artifactOfferReleased?: boolean;
  whatsappVerification?: WhatsAppVerificationInfo;
  qualityCheckReminder?: QualityCheckReminderInfo;
  courierName?: string;
  trackingNumber?: string;
  studioNotes?: string;
  archived?: boolean;
  source?: 'web_checkout' | 'studio_manual' | 'whatsapp_manual';
  customerInfo: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    address: string;
    city: string;
    zip: string;
    country: string;
  };
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  phone?: string;
  address?: string;
  city?: string;
  zip?: string;
  country?: string;
  role?: 'customer' | 'admin';
  referralCode?: string;
  referralsCount?: number;
  referralVisitsCount?: number;
  referredBy?: string;
  createdAt?: number;
  lastLoginAt?: number;
}

export interface ReferralSettings {
  id?: string;
  isEnabled: boolean;
  discountPercentage: number;
  minimumReferrals: number;
  minimumVisits: number;
  referrerRewardPercentage: number;
  minimumOrderAmount: number;
  maxDiscountCap: number;
  referralCodePrefix: string;
  headline?: string;
  description?: string;
  updatedAt?: number;
  updatedBy?: string;
}

export interface ReferralRecord {
  id: string;
  referrerUid?: string;
  referrerCode: string;
  refereeEmail: string;
  orderId: string;
  orderTotal: number;
  discountApplied: number;
  createdAt: number;
}

export interface ReferralVisitRecord {
  id?: string;
  referrerUid?: string;
  referrerCode: string;
  visitorSessionId: string;
  createdAt: number;
}

export type PrivilegePassDiscountType = 'percentage' | 'fixed';

export interface PrivilegePass {
  id: string; // Normalized uppercase pass code (doc ID in privilege_passes)
  code: string; // e.g. "FOUNDING20", "SYM-1948"
  label: string; // e.g. "Founding Custodian Tier"
  description?: string;
  discountType: PrivilegePassDiscountType;
  discountValue: number; // % (1-100) or flat PKR amount
  maxDiscountCap?: number; // Optional max PKR cap for percentage passes (0 = uncapped)
  minimumOrderAmount?: number; // Optional min subtotal in PKR (0 = none)
  freeShipping?: boolean; // Optional complimentary dispatch perk
  isActive: boolean;
  stackableWithReferral?: boolean;
  usageLimit?: number; // Optional max total redemptions (0 = unlimited)
  usageCount: number;
  startsAt?: number | null;
  expiresAt?: number | null;
  lastUsedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  createdBy?: string;
  updatedBy?: string;
}

export type HeroTransitionDirection =
  | "left"
  | "right"
  | "top"
  | "bottom"
  | "tilt-left"
  | "tilt-right"
  | "tilt-top-left"
  | "tilt-top-right"
  | "spin-in"
  | "skew-slide"
  | "flicker"
  | "flicker-slide"
  | "glitch"
  | "flash"
  | "scramble"
  | "scramble-reverse"
  | "scrambled-resolution"
  | "weight-rise"
  | "tracking-collapse"
  | "tracking-expand"
  | "typewriter"
  | "char-rise"
  | "flip-in"
  | "slice-reveal"
  | "blur-in"
  | "wipe-up"
  | "wipe-left"
  | "scale"
  | "slam"
  | "fade";
export type HeroTransitionSpeed = "instant" | "snappy" | "smooth" | "spring" | "dramatic" | "cinematic";
export type HeroTransitionCurve =
  | "auto"
  | "linear"
  | "ease-in"
  | "ease-out"
  | "ease-in-out"
  | "expo-out"
  | "back-out"
  | "custom-bounce"
  | "custom";
export type HeroHoverEffect =
  | "float"
  | "tilt"
  | "pulse"
  | "flicker"
  | "sway"
  | "jitter"
  | "bounce"
  | "spin"
  | "drift"
  | "heartbeat"
  | "scramble-pulse"
  | "scrambled-resolution"
  | "weight-pulse"
  | "tracking-breathe"
  | "none";

export type HeroLayerId = "bg" | "mid" | "fg" | "backdrop";
export type DeviceTarget = "both" | "desktop" | "mobile";

export interface TextObject {
  id: string;
  text: string;
  posX: number;
  posY: number;
  fontSize: number;
  color: string;
  rotation?: number;
  opacity?: number;
  transitionDirection?: HeroTransitionDirection;
  secondaryTransitionDirection?: HeroTransitionDirection;
  transitionSpeed?: HeroTransitionSpeed;
  transitionCurve?: HeroTransitionCurve;
  customBezier?: [number, number, number, number];
  transitionDuration?: number;
  transitionDelay?: number;
  hoverEffect?: HeroHoverEffect;
  disableIdleAnimation?: boolean;
  targetFontWeight?: number;
  textAlign?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: number;
  fontWeight?: string | number;
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
  italic?: boolean;

  // Responsive device visibility & custom mobile transforms
  deviceTarget?: DeviceTarget; // "both" | "desktop" | "mobile"
  mobileEnabled?: boolean; // When true, separate mobile transforms are used on mobile screens
  mobilePosX?: number;
  mobilePosY?: number;
  mobileFontSize?: number;
  mobileRotation?: number;
  mobileLineHeight?: number;
  mobileLetterSpacing?: number;
  mobileStickToBottom?: boolean;
  stickToBottom?: boolean;
  stickToBottomOffset?: number;
  mobileStickToBottomOffset?: number;
  visualCenterX?: boolean;
  visualCenterOffsetPx?: number;
  mobileVisualCenterX?: boolean;
  mobileVisualCenterOffsetPx?: number;
}

export interface GraphicObject {
  id: string;
  serialNumber?: string; // e.g. "SYM-BG-001", "SYM-AV-042"
  assetPath?: string;    // e.g. "/assets/hero/background/my_graphic.webp"
  avatarUrl: string;
  avatarAlt?: string;
  posX: number;
  posY: number;
  size: number;
  rotation?: number;
  opacity?: number;
  transitionDirection?: HeroTransitionDirection;
  secondaryTransitionDirection?: HeroTransitionDirection;
  transitionSpeed?: HeroTransitionSpeed;
  transitionCurve?: HeroTransitionCurve;
  customBezier?: [number, number, number, number];
  transitionDuration?: number;
  transitionDelay?: number;
  hoverEffect?: HeroHoverEffect;
  disableIdleAnimation?: boolean;
  shadow?: boolean;
  border?: boolean;
  captionTitle?: string;
  captionSubtitle?: string;

  // Responsive device visibility & custom mobile transforms
  deviceTarget?: DeviceTarget; // "both" | "desktop" | "mobile"
  mobileEnabled?: boolean; // When true, separate mobile transforms are used on mobile screens
  mobilePosX?: number;
  mobilePosY?: number;
  mobileSize?: number;
  mobileRotation?: number;
  mobileStickToBottom?: boolean;
  stickToBottom?: boolean;
  stickToBottomOffset?: number;
  mobileStickToBottomOffset?: number;
  visualCenterX?: boolean;
  visualCenterOffsetPx?: number;
  mobileVisualCenterX?: boolean;
  mobileVisualCenterOffsetPx?: number;
}

export interface HeroLayerConfig {
  id: HeroLayerId;
  name: string;
  isEnabled: boolean;
  serialNumber?: string;
  assetPath?: string;
  avatarUrl: string;
  avatarAlt?: string;
  posX: number;
  posY: number;
  size: number;
  rotation: number;
  opacity: number; // 0 to 1
  transitionDirection: HeroTransitionDirection;
  secondaryTransitionDirection?: HeroTransitionDirection;
  transitionSpeed: HeroTransitionSpeed;
  transitionCurve?: HeroTransitionCurve;
  customBezier?: [number, number, number, number];
  transitionDuration?: number;
  transitionDelay?: number;
  hoverEffect: HeroHoverEffect;
  shadow: boolean;
  border: boolean;
  disableIdleAnimation?: boolean;
  captionTitle?: string;
  captionSubtitle?: string;
  textObjects?: TextObject[];
  graphicObjects?: GraphicObject[];

  // Slideshow configuration for cycling through specimens / avatar graphics
  slideshowEnabled?: boolean;
  slideshowInterval?: number; // duration in seconds per slide (default e.g. 4s)
  slideshowTransition?: "fade" | "slide-horizontal" | "slide-vertical" | "zoom";
  slideshowMode?: "all-graphics" | "secondary-only";
  stickToBottom?: boolean; // When true, sticks graphic's bottom directly to stage bottom (like backdrop)
  stickToBottomOffset?: number;

  // Responsive device visibility & custom mobile transforms for layer's primary graphic
  deviceTarget?: DeviceTarget; // "both" | "desktop" | "mobile"
  mobileEnabled?: boolean; // When true, separate mobile transforms are used on mobile screens
  mobilePosX?: number;
  mobilePosY?: number;
  mobileSize?: number;
  mobileRotation?: number;
  mobileStickToBottom?: boolean;
  mobileStickToBottomOffset?: number;
  visualCenterX?: boolean;
  visualCenterOffsetPx?: number;
  mobileVisualCenterX?: boolean;
  mobileVisualCenterOffsetPx?: number;
}

export interface AvatarGraphic {
  id: string;
  name: string;
  url: string;
  category?: string;
  tags?: string[];
  createdAt: number;
  createdBy?: string;
  sourceApp?: string;
}

export interface BackdropConfig {
  isEnabled: boolean;
  imageUrl: string;
  opacity: number;
}

export interface HeroButtonsConfig {
  showButtons?: boolean;
  button1Label?: string;
  button1Link?: string;
  button2Label?: string;
  button2Link?: string;
  posX?: number;
  posY?: number;
  deviceTarget?: DeviceTarget;
  mobileEnabled?: boolean;
  mobilePosX?: number;
  mobilePosY?: number;
}

export interface CustomHeroConfig {
  id?: string;
  isEnabled: boolean;
  // Legacy single-layer fields
  avatarUrl: string;
  avatarAlt?: string;
  posX: number;
  posY: number;
  size: number;
  rotation: number;
  transitionDirection: HeroTransitionDirection;
  transitionSpeed: HeroTransitionSpeed;
  transitionDelay?: number;
  hoverEffect: HeroHoverEffect;
  shadow: boolean;
  border: boolean;
  captionTitle?: string;
  captionSubtitle?: string;

  // Multi-Layer System: Background, Middle, Foreground
  activeEditingLayer?: HeroLayerId;
  bgLayer?: HeroLayerConfig;
  midLayer?: HeroLayerConfig;
  fgLayer?: HeroLayerConfig;
  backdrop?: BackdropConfig;
  heroButtons?: HeroButtonsConfig;

  showCoordinates?: boolean;
  canvasHeight?: number;
  showCanvasBoundingBox?: boolean;
  canvasOverflowVisible?: boolean;
  avatarInScreenBounding?: boolean;
  heroUnderlyingScreen?: boolean;
  sectionScreenOpacity?: number;
  gridOpacity?: number;
  updatedAt?: number;
  updatedBy?: string;
  version?: number;
  sourceApp?: string;
}

export interface ComingSoonCampaignConfig {
  enabled: boolean;
  targetArtifactId?: string;
  bannerText?: string;
  updatedAt: number;
}

export interface PaymentSettings {
  id?: string;
  codPaused: boolean;
  codPauseReason?: string;
  updatedAt?: number;
  updatedBy?: string;
}


