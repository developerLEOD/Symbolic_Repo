import { Artifact, CartItem, Product, Specimen } from "../types";
import { isArtifactComingSoon } from "./artifactService";
import {
  getArtifactVariantAvailabilityState,
  getGrantedSpecimensForVariant,
  getVariantAvailabilityState,
  SpecimenTrackingMap,
} from "./variantAvailability";

export function getSpecimenDisplayTitle(spec: Specimen): string {
  return spec.variantName ? `${spec.medium} — ${spec.variantName}` : spec.medium;
}

export interface ResolveSpecimenCartResult {
  cartItem: CartItem | null;
  blockedReason?: "coming_soon" | "upcoming" | "expired" | "sold_out" | "no_specimen";
}

export function isHoodieOrSweatshirtSpecimen(
  spec?: Pick<Specimen, "medium" | "type" | "garmentType"> | null
): boolean {
  if (!spec) return false;
  const text = `${spec.medium || ""} ${spec.type || ""} ${spec.garmentType || ""}`.toLowerCase();
  return (
    text.includes("hoodie") ||
    text.includes("sweatshirt") ||
    text.includes("pullover") ||
    text.includes("crewneck") ||
    text.includes("fleece")
  );
}

export function getSpecimenFabricOptions(
  spec?: Pick<Specimen, "availableFabrics" | "medium" | "type" | "garmentType"> | null
): string[] {
  if (!spec) return [];
  if (Array.isArray(spec.availableFabrics)) {
    const cleaned = spec.availableFabrics.map((f) => String(f || "").trim()).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }
  if (isHoodieOrSweatshirtSpecimen(spec)) {
    return ["Cotton", "Polyester"];
  }
  return [];
}

export function resolveDirectSpecimenCartItem({
  artifact,
  specimens,
  specimenId,
  variantId,
  selectedSize,
  selectedColorId,
  selectedFabric,
  quantity = 1,
  trackingMap = {},
  isOwner = false,
}: {
  artifact: Artifact;
  specimens: Specimen[];
  specimenId?: string;
  variantId?: string;
  selectedSize?: string;
  selectedColorId?: string;
  selectedFabric?: string;
  quantity?: number;
  trackingMap?: SpecimenTrackingMap;
  isOwner?: boolean;
}): ResolveSpecimenCartResult {
  if (isArtifactComingSoon(artifact) && !isOwner) {
    return { cartItem: null, blockedReason: "coming_soon" };
  }

  const rawChildSpecimens = specimens.filter(
    (s) =>
      s.parentArtifactId === artifact.id ||
      s.parentArtifactId === artifact.artifactId ||
      artifact.specimenIds?.includes(s.id)
  );

  const activeVariant =
    variantId && Array.isArray(artifact.variants)
      ? artifact.variants.find((v) => v.id === variantId) || null
      : null;

  const grantedEntries = getGrantedSpecimensForVariant(activeVariant, rawChildSpecimens);
  const childSpecimens: Specimen[] = grantedEntries.map(({ specimen, images }) => ({
    ...specimen,
    images,
    thumbnailImage: images[0] || specimen.thumbnailImage,
  }));

  if (childSpecimens.length === 0) {
    return { cartItem: null, blockedReason: "no_specimen" };
  }

  // Pick requested specimen or first purchasable specimen
  let targetSpecimen: Specimen | null = null;
  if (specimenId && specimenId !== "central_artwork") {
    targetSpecimen = childSpecimens.find((s) => s.id === specimenId) || null;
  }
  if (!targetSpecimen) {
    targetSpecimen =
      childSpecimens.find((s) => getVariantAvailabilityState(s, trackingMap).isPurchasable) ||
      childSpecimens[0];
  }

  if (!targetSpecimen) {
    return { cartItem: null, blockedReason: "no_specimen" };
  }

  const specAvail = getVariantAvailabilityState(targetSpecimen, trackingMap);
  const varAvail = activeVariant
    ? getArtifactVariantAvailabilityState(activeVariant, trackingMap)
    : null;

  if (!specAvail.isPurchasable || (varAvail && !varAvail.isPurchasable)) {
    const blockedReason =
      specAvail.isUpcoming || varAvail?.isUpcoming
        ? "upcoming"
        : specAvail.isExpired || varAvail?.isExpired
        ? "expired"
        : "sold_out";
    return { cartItem: null, blockedReason };
  }

  const resolvedSize =
    (selectedSize && selectedSize.trim()) ||
    targetSpecimen.availableSizes?.[0] ||
    "Standard";

  const colorObj =
    selectedColorId && targetSpecimen.availableColors?.length
      ? targetSpecimen.availableColors.find((c) => c.id === selectedColorId)
      : targetSpecimen.availableColors?.[0];

  const resolvedColor =
    colorObj?.name || targetSpecimen.color || "Standard";

  const fabricOptions = getSpecimenFabricOptions(targetSpecimen);
  const resolvedFabric =
    (selectedFabric && selectedFabric.trim()) ||
    fabricOptions[0] ||
    "";

  const displayImage =
    targetSpecimen.images?.[0] ||
    targetSpecimen.thumbnailImage ||
    activeVariant?.thumbnail ||
    artifact.images?.[0] ||
    artifact.graphic ||
    "/Logo_NoName.webp";

  const options: { [key: string]: string } = {};
  if (activeVariant) options["Variant"] = activeVariant.name;
  if (activeVariant?.focalLanguage || targetSpecimen.focalLanguage) {
    options["Language"] = activeVariant?.focalLanguage || targetSpecimen.focalLanguage!;
  }
  if (resolvedSize) options["Size"] = resolvedSize;
  if (resolvedColor) options["Color"] = resolvedColor;
  if (resolvedFabric) options["Fabric"] = resolvedFabric;
  if (targetSpecimen.type) options["Type"] = targetSpecimen.type;

  const variantLabel = activeVariant ? ` (${activeVariant.name})` : "";
  const fabricIdPart = resolvedFabric ? `_${resolvedFabric}` : "";

  const cartItem: CartItem = {
    id: `${targetSpecimen.id}_${activeVariant?.id || "main"}_${resolvedSize}_${resolvedColor}${fabricIdPart}`.replace(
      /\s+/g,
      "_"
    ),
    productId: targetSpecimen.id,
    specimenId: targetSpecimen.id,
    artifactId: artifact.id,
    variantId: activeVariant?.id,
    variantName: activeVariant?.name,
    variantCode: activeVariant?.code,
    variantGraphic: activeVariant?.thumbnail,
    name: `${artifact.name}${variantLabel} — ${getSpecimenDisplayTitle(targetSpecimen)}`,
    price: targetSpecimen.price,
    quantity: Math.max(1, quantity),
    image: displayImage,
    categoryLabel: targetSpecimen.mediumCategory?.toUpperCase() || "SPECIMEN",
    medium: getSpecimenDisplayTitle(targetSpecimen),
    options,
  };

  return { cartItem };
}

export function resolveLegacyProductCartItem({
  product,
  selectedSize,
  selectedOptions,
  quantity = 1,
  image,
  isOwner = false,
}: {
  product: Product;
  selectedSize?: string;
  selectedOptions?: { [key: string]: string };
  quantity?: number;
  image?: string;
  isOwner?: boolean;
}): ResolveSpecimenCartResult {
  if (isArtifactComingSoon(product) && !isOwner) {
    return { cartItem: null, blockedReason: "coming_soon" };
  }
  if (
    product.availability === false ||
    product.status === "sold_out" ||
    product.status === "discontinued"
  ) {
    return { cartItem: null, blockedReason: "sold_out" };
  }

  const resolvedSize =
    selectedSize ||
    selectedOptions?.Size ||
    product.availableSizes?.[0] ||
    "Standard";

  const options: { [key: string]: string } = { ...(selectedOptions || {}) };
  if (resolvedSize && !options.Size) {
    options.Size = resolvedSize;
  }

  const cartItem: CartItem = {
    id: `${product.id}_${resolvedSize}`.replace(/\s+/g, "_"),
    productId: product.id,
    name: product.name,
    price: product.price,
    quantity: Math.max(1, quantity),
    image: image || product.graphic || product.images?.[0] || "/Logo_NoName.webp",
    categoryLabel:
      product.medium?.toUpperCase() ||
      product.categoryId?.toUpperCase() ||
      product.category?.toUpperCase() ||
      "ARTIFACT",
    options,
  };

  return { cartItem };
}
