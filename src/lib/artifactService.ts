/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * SYMBOLIC MUSLIMS — Artifact & Specimen Architecture Service
 * 
 * CORE SYSTEM ARCHITECTURE:
 * - Artifact: The design, intellectual work, and symbolic concept (e.g. SUMUD).
 * - Specimen: The physical manifestation in a medium (e.g. SUMUD T-Shirt, SUMUD P-Cap).
 * - Artifact Set: The complete bundled collection of specimens for an artifact.
 */

import { 
  Artifact, 
  ArtifactVariant,
  Specimen, 
  ArtifactWithSpecimens, 
  SpecimenMediumConfig, 
  Product,
  ArtifactStatus,
  SpecimenStatus
} from "../types";
import { normalizeArtifactOffer, serializeArtifactOffer } from "./artifactOfferService";
import {
  getCodeArtifacts,
  getCodeSpecimens,
  refreshCodeCatalog,
  hydrateArtifactsRepoSnapshot,
  slugifyFolderName,
  registerArtifactFolder,
  registerSpecimenFolder,
  registerVariantFolder,
  registerImageFilename,
  getArtifactFolderForId,
  getSpecimenFolderForId,
  getVariantFolderForId,
  getOriginalImageFilename,
} from "./codeArtifactLoader";
import { fetchWithOwnerAuth, recordGitHubSyncResult } from "./githubSyncClient";

export const ARTIFACTS_REPO_PATH = "/src/Artifacts";

export interface ArtifactFetchDiagnostic {
  timestamp: number;
  source: "code_repository" | "live_repo_disk" | "in_memory_cache" | "local_storage" | "seed_fallback";
  count: number;
  repositoryPath: string;
  docIds: string[];
  docNames: string[];
  error?: string | null;
  durationMs: number;
  artifacts: Artifact[];
}

let lastArtifactDiagnostic: ArtifactFetchDiagnostic | null = null;
const diagnosticListeners: Set<(diag: ArtifactFetchDiagnostic) => void> = new Set();

export function getLastArtifactDiagnostic(): ArtifactFetchDiagnostic | null {
  return lastArtifactDiagnostic;
}

export function subscribeArtifactDiagnostic(listener: (diag: ArtifactFetchDiagnostic) => void): () => void {
  diagnosticListeners.add(listener);
  if (lastArtifactDiagnostic) {
    listener(lastArtifactDiagnostic);
  }
  return () => {
    diagnosticListeners.delete(listener);
  };
}

function broadcastDiagnostic(diag: ArtifactFetchDiagnostic) {
  lastArtifactDiagnostic = diag;
  diagnosticListeners.forEach(fn => {
    try { fn(diag); } catch {}
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifact_diagnostic_updated", { detail: diag }));
  }
}

// Fallback assets
const heroImage = "/Logo_NoName.webp";

export const ARTIFACTS_CACHE_KEY = "symbolic_artifacts_repo_v2";
export const SPECIMENS_CACHE_KEY = "symbolic_specimens_repo_v2";

// Clean up any legacy override storage key once on startup
if (typeof window !== "undefined" && window.localStorage) {
  try {
    localStorage.removeItem("sym_catalog_overrides_v1");
  } catch {}
}

export function getArtifactFolderSlug(art: Partial<Artifact>): string {
  const existing = getArtifactFolderForId(art.id) || getArtifactFolderForId(art.artifactId);
  if (existing) return existing;
  return slugifyFolderName(art.name || art.artifactId || art.id || "artifact", "artifact");
}

export function getSpecimenFolderSlug(spec: Partial<Specimen>): string {
  const existing = getSpecimenFolderForId(spec.id);
  if (existing?.specimenFolder) return existing.specimenFolder;
  return slugifyFolderName(spec.medium || spec.sku || spec.id || "specimen", "specimen");
}

export function getArtifactFolderPath(art: Partial<Artifact>): string {
  return `src/Artifacts/${getArtifactFolderSlug(art)}`;
}

export function getArtifactJsonFilePath(art: Partial<Artifact>): string {
  return `${getArtifactFolderPath(art)}/artifact.json`;
}

export function getSpecimenFolderPath(
  spec: Partial<Specimen>,
  parentArtifact?: Partial<Artifact> | null
): string {
  const existing = getSpecimenFolderForId(spec.id);
  if (existing) {
    return `src/Artifacts/${existing.artifactFolder}/${existing.specimenFolder}`;
  }
  const artFolder = parentArtifact
    ? getArtifactFolderSlug(parentArtifact)
    : getArtifactFolderForId(spec.parentArtifactId) ||
      slugifyFolderName(spec.artifactName || spec.parentArtifactId || "artifact", "artifact");
  const specFolder = getSpecimenFolderSlug(spec);
  return `src/Artifacts/${artFolder}/${specFolder}`;
}

export function getSpecimenJsonFilePath(
  spec: Partial<Specimen>,
  parentArtifact?: Partial<Artifact> | null
): string {
  return `${getSpecimenFolderPath(spec, parentArtifact)}/specimen.json`;
}

function resolveImageRefForJson(img: string | undefined, fallbackFilename: string): string {
  if (!img || img === "/Logo_NoName.webp") return fallbackFilename;
  if (img.startsWith("data:image/")) return fallbackFilename;

  // Prefer exact original filename mapped from /src/Artifacts/
  const original = getOriginalImageFilename(img);
  if (original) return original;

  // Keep external URLs or /uploads/ references untouched
  if (/^https?:\/\//i.test(img) || img.startsWith("/uploads/") || img.startsWith("/assets/hero/")) {
    return img;
  }

  // Vite hashed build asset (/assets/IMG_3150-abc123.png) not in map
  if (img.startsWith("/assets/")) return fallbackFilename;

  // Bare filename already
  return img.split("?")[0];
}

export function getVariantFolderSlug(
  variant: Partial<ArtifactVariant>,
  index: number = 0
): string {
  const existing = variant.id ? getVariantFolderForId(variant.id) : null;
  if (existing?.variantFolder) return existing.variantFolder;
  return slugifyFolderName(
    variant.code || variant.name || variant.id || `var-${index + 1}`,
    `var-${index + 1}`
  );
}

export function getVariantFolderPath(
  art: Partial<Artifact>,
  variant: Partial<ArtifactVariant>,
  index: number = 0
): string {
  const existing = variant.id ? getVariantFolderForId(variant.id) : null;
  const artFolder = existing?.artifactFolder || getArtifactFolderSlug(art);
  const varFolder = existing?.variantFolder || getVariantFolderSlug(variant, index);
  return `src/Artifacts/${artFolder}/variants/${varFolder}`;
}

export function getVariantJsonFilePath(
  art: Partial<Artifact>,
  variant: Partial<ArtifactVariant>,
  index: number = 0
): string {
  return `${getVariantFolderPath(art, variant, index)}/variant.json`;
}

export function buildGitHubVariantJson(
  v: Partial<ArtifactVariant>,
  idx: number = 0
): Record<string, any> {
  const thumbRef =
    typeof v.thumbnail === "string" && v.thumbnail.startsWith("__VAR_UPLOAD__:")
      ? v.thumbnail
      : resolveImageRefForJson(v.thumbnail, "thumbnail.png").replace(/^previews\//i, "");

  const cleanSpecImgs: Record<string, string[]> = {};
  if (v.specimenImages && typeof v.specimenImages === "object") {
    for (const [specId, rawImgs] of Object.entries(v.specimenImages)) {
      if (!specId || !Array.isArray(rawImgs) || rawImgs.length === 0) continue;
      const sSlug = slugifyFolderName(specId, "spec");
      const mapped = rawImgs
        .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
        .map((u, imgIdx) =>
          u.startsWith("__VAR_UPLOAD__:")
            ? u
            : resolveImageRefForJson(u, `previews/${sSlug}-${imgIdx + 1}.png`)
        );
      if (mapped.length > 0) {
        cleanSpecImgs[specId] = mapped;
      }
    }
  }

  return {
    id: v.id || `var_${Date.now()}_${idx + 1}`,
    name: v.name || `Variant ${idx + 1}`,
    ...(v.code ? { code: v.code } : {}),
    thumbnail: thumbRef,
    ...(v.focalLanguage ? { focalLanguage: v.focalLanguage } : {}),
    ...(v.typography ? { typography: v.typography } : {}),
    ...(v.colorway ? { colorway: v.colorway } : {}),
    ...(v.colorHex ? { colorHex: v.colorHex } : {}),
    ...(v.inscription ? { inscription: v.inscription } : {}),
    ...(v.notes ? { notes: v.notes } : {}),
    availabilityRule: v.availabilityRule || "limited_quantity",
    ...(typeof v.limitedQuantity === "number" && v.limitedQuantity >= 0
      ? { limitedQuantity: v.limitedQuantity }
      : {}),
    ...(v.releaseWindowStart ? { releaseWindowStart: v.releaseWindowStart } : {}),
    ...(v.releaseWindowEnd ? { releaseWindowEnd: v.releaseWindowEnd } : {}),
    ...(v.status ? { status: v.status } : {}),
    specimenImages: cleanSpecImgs,
  };
}

export function buildGitHubArtifactJson(
  art: Partial<Artifact>,
  options?: { includeVariants?: boolean }
): Record<string, any> {
  const statusVal: ArtifactStatus =
    art.status || (art.isComingSoon || art.comingSoon ? "coming_soon" : "published");
  const isComing = statusVal === "coming_soon";

  const existingGraphicName =
    art.graphic && art.graphic !== "/Logo_NoName.webp"
      ? getOriginalImageFilename(art.graphic) ||
        (!art.graphic.startsWith("data:image/") && !art.graphic.startsWith("/assets/")
          ? art.graphic.split("?")[0]
          : null)
      : null;

  const serializedVariants =
    options?.includeVariants && Array.isArray(art.variants) && art.variants.length > 0
      ? art.variants.map((v, idx) => buildGitHubVariantJson(v, idx))
      : undefined;

  return {
    id: art.id || `art_${Date.now()}`,
    artifactId: art.artifactId || "SYM-01",
    name: art.name || "UNTITLED ARTIFACT",
    shortDescription: art.shortDescription || "",
    description: art.description || "",
    concept: art.concept || "",
    inscription: art.inscription || "",
    pillar1Represents: art.pillar1Represents || "",
    pillar2WhyChosen: art.pillar2WhyChosen || "",
    pillar3Communicates: art.pillar3Communicates || "",
    pillar4WearerCarries: art.pillar4WearerCarries || "",
    symbolicTagline: art.symbolicTagline || "",
    collectionName: art.collectionName || "Be Symbolic",
    tags: Array.isArray(art.tags) && art.tags.length > 0 ? art.tags : ["Series 01"],
    status: statusVal,
    ...(isComing ? { isComingSoon: true } : {}),
    ...(art.launchDate ? { launchDate: art.launchDate } : {}),
    ...(art.launchAnnouncement ? { launchAnnouncement: art.launchAnnouncement } : {}),
    ...(existingGraphicName ? { previewGraphic: existingGraphicName } : {}),
    order: typeof art.order === "number" ? art.order : 1,
    setDiscountPercentage:
      typeof art.setDiscountPercentage === "number"
        ? art.setDiscountPercentage
        : typeof art.completeSetDiscountPercent === "number"
        ? art.completeSetDiscountPercent
        : 10,
    ...(typeof art.setPriceOverride === "number" && art.setPriceOverride > 0
      ? { setPriceOverride: art.setPriceOverride }
      : {}),
    ...(serializeArtifactOffer(art.offer) ? { offer: serializeArtifactOffer(art.offer) } : {}),
    ...(serializedVariants && serializedVariants.length > 0 ? { variants: serializedVariants } : {}),
  };
}

export function buildGitHubSpecimenJson(spec: Partial<Specimen>): Record<string, any> {
  const rawImages = Array.isArray(spec.images)
    ? spec.images.filter((i) => Boolean(i) && i !== "/Logo_NoName.webp")
    : spec.thumbnailImage && spec.thumbnailImage !== "/Logo_NoName.webp"
    ? [spec.thumbnailImage]
    : [];

  const cleanImages =
    rawImages.length > 0
      ? rawImages.map((img, idx) =>
          resolveImageRefForJson(img, idx === 0 ? "preview.png" : `angle-${idx + 1}.png`)
        )
      : ["preview.png"];

  const previewRef =
    spec.thumbnailImage && spec.thumbnailImage !== "/Logo_NoName.webp"
      ? resolveImageRefForJson(spec.thumbnailImage, cleanImages[0] || "preview.png")
      : cleanImages[0] || "preview.png";

  return {
    id: spec.id || `spec_${Date.now()}`,
    medium: spec.medium || "T-Shirt",
    mediumCategory: spec.mediumCategory || getMediumConfig(spec.medium || "T-Shirt").category,
    type: spec.type || spec.garmentType || "Standard",
    sku: spec.sku || "SYM-01-SPC",
    price: typeof spec.price === "number" ? spec.price : 4200,
    inventory: typeof spec.inventory === "number" ? spec.inventory : 50,
    availability: spec.availability !== false,
    status: spec.status || (spec.availability === false ? "sold_out" : "available"),
    color: spec.color || "Charcoal Black",
    colorHex: spec.colorHex || "#1C1C1C",
    availableColors:
      Array.isArray(spec.availableColors) && spec.availableColors.length > 0
        ? spec.availableColors
        : [{ id: "default", name: spec.color || "Charcoal Black", hex: spec.colorHex || "#1C1C1C" }],
    availableSizes:
      Array.isArray(spec.availableSizes) && spec.availableSizes.length > 0
        ? spec.availableSizes
        : ["S", "M", "L", "XL"],
    ...(Array.isArray(spec.availableFabrics) && spec.availableFabrics.length > 0
      ? { availableFabrics: spec.availableFabrics }
      : {}),
    material: spec.material || "",
    weight: spec.weight || "",
    fabricGsm: spec.fabricGsm || "",
    fit: spec.fit || "",
    printMethod: spec.printMethod || "",
    edition: spec.edition || "050 SPECIMENS // SERIES 01",
    editionDetails: spec.editionDetails || "",
    careInstructions: spec.careInstructions || "",
    finish: spec.finish || "",
    dimensions: spec.dimensions || "",
    capacity: spec.capacity || "",
    ...(spec.variantName ? { variantName: spec.variantName } : {}),
    ...(spec.variantCode ? { variantCode: spec.variantCode } : {}),
    ...(spec.focalLanguage ? { focalLanguage: spec.focalLanguage } : {}),
    ...(spec.typography ? { typography: spec.typography } : {}),
    ...(spec.variantInscription ? { variantInscription: spec.variantInscription } : {}),
    ...(spec.variantNotes ? { variantNotes: spec.variantNotes } : {}),
    ...(spec.availabilityRule ? { availabilityRule: spec.availabilityRule } : {}),
    ...(typeof spec.limitedQuantity === "number" && spec.limitedQuantity >= 0
      ? { limitedQuantity: spec.limitedQuantity }
      : {}),
    ...(spec.releaseWindowStart ? { releaseWindowStart: spec.releaseWindowStart } : {}),
    ...(spec.releaseWindowEnd ? { releaseWindowEnd: spec.releaseWindowEnd } : {}),
    previewImage: previewRef,
    images: cleanImages,
  };
}

let lastRepoSnapshotTime = 0;
let inFlightRepoSnapshotPromise: Promise<{
  source: "live_repo_disk" | "code_repository";
  artifacts: Artifact[];
  specimens: Specimen[];
}> | null = null;

async function loadAuthoritativeRepoCatalog(forceDisk: boolean = false): Promise<{
  source: "live_repo_disk" | "code_repository";
  artifacts: Artifact[];
  specimens: Specimen[];
}> {
  if (!forceDisk && inFlightRepoSnapshotPromise) {
    return inFlightRepoSnapshotPromise;
  }

  const run = async () => {
    if (typeof window !== "undefined") {
      try {
        const resp = await fetch("/api/artifacts-repo", {
          headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
          cache: "no-store",
        });
        const ct = resp.headers.get("content-type") || "";
        if (resp.ok && ct.includes("application/json")) {
          const data = await resp.json();
          if (data?.exists === true && Array.isArray(data.artifacts)) {
            const hydrated = hydrateArtifactsRepoSnapshot(data);
            lastRepoSnapshotTime = Date.now();
            return {
              source: "live_repo_disk" as const,
              artifacts: hydrated.artifacts,
              specimens: hydrated.specimens,
            };
          }
        }
      } catch {}
    }

    const code = refreshCodeCatalog();
    lastRepoSnapshotTime = Date.now();
    return {
      source: "code_repository" as const,
      artifacts: code.artifacts,
      specimens: code.specimens,
    };
  };

  inFlightRepoSnapshotPromise = run().finally(() => {
    inFlightRepoSnapshotPromise = null;
  });

  return inFlightRepoSnapshotPromise;
}

let lastArtifactsFetchTime = 0;
let lastSpecimensFetchTime = 0;
let hasLoadedRemoteArtifacts = false;
let hasLoadedRemoteSpecimens = false;
let inFlightArtifactsPromise: Promise<Artifact[]> | null = null;
let inFlightSpecimensPromise: Promise<Specimen[]> | null = null;
const ARTIFACTS_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL in-memory cache

// Configurable & extensible specimen mediums
export const CANONICAL_SPECIMEN_MEDIUMS: SpecimenMediumConfig[] = [
  {
    id: "t-shirt",
    name: "T-Shirt",
    category: "wear",
    description: "Heavyweight Boxy Drop-Shoulder combed jersey armor.",
    defaultGarmentTypes: ["Drop Shoulder", "Oversized Fit", "Regular Boxy Cut"],
    defaultMaterial: "400 GSM 100% Combed Organic Cotton",
    defaultWeight: "400 GSM Heavyweight",
    defaultFit: "Boxy Drop Shoulder",
    defaultPrintMethod: "High-Density Screen Print",
    defaultCareInstructions: "Machine wash cold inside out // Air dry",
    defaultSizes: ["S", "M", "L", "XL", "2XL"],
    defaultPrice: 4200
  },
  {
    id: "hoodie",
    name: "Hoodie",
    category: "wear",
    description: "Dense 450 GSM double-faced French Terry pullover with crossover hood.",
    defaultGarmentTypes: ["Heavyweight 450 GSM", "Double-Faced Fleece"],
    defaultMaterial: "450 GSM Double-Faced French Terry",
    defaultWeight: "450 GSM Heavyweight Fleece",
    defaultFit: "Structured Boxy Pullover",
    defaultPrintMethod: "Puff & High-Density Screen Matrix",
    defaultCareInstructions: "Cold gentle wash // Hang dry",
    defaultSizes: ["S", "M", "L", "XL"],
    defaultPrice: 7500
  },
  {
    id: "full-sleeve",
    name: "Full Sleeve",
    category: "wear",
    description: "320 GSM interlock thermal long-sleeve with rib-knit cuffs.",
    defaultGarmentTypes: ["Boxy Ribbed Cuff", "Relaxed Crewneck"],
    defaultMaterial: "320 GSM Combed Interlock Cotton",
    defaultWeight: "320 GSM Interlock Thermal",
    defaultFit: "Relaxed Boxy Long Sleeve",
    defaultPrintMethod: "High-Density Screen Print",
    defaultCareInstructions: "Machine wash cold // Dry flat",
    defaultSizes: ["S", "M", "L", "XL"],
    defaultPrice: 5000
  },
  {
    id: "p-cap",
    name: "P-Cap",
    category: "headwear",
    description: "Structured 6-panel brushed cotton twill with tonal embroidery & brass clasp.",
    defaultGarmentTypes: ["Structured 6-Panel", "Unstructured Low-Profile"],
    defaultMaterial: "100% Heavy Brushed Cotton Twill",
    defaultWeight: "280 GSM Structured Crown",
    defaultFit: "Adjustable Brass Tension Clasp",
    defaultPrintMethod: "Direct Satin Stitch Embroidery",
    defaultFinish: "Washed Twill // Matte Brass Clasp",
    defaultCareInstructions: "Spot clean with cold damp cloth",
    defaultSizes: ["One Size // Adjustable Brass Clasp"],
    defaultPrice: 2500
  },
  {
    id: "mug",
    name: "Mug",
    category: "vessels",
    description: "380ml dense high-fired artisan stoneware with debossed insignia.",
    defaultGarmentTypes: ["Dense Artisan Stoneware", "Matte Ceramic Studio Cup"],
    defaultMaterial: "1,280°C High-Fired Dense Stoneware Clay",
    defaultWeight: "420g Heavy Base",
    defaultFit: "Ergonomic Studio Grip",
    defaultPrintMethod: "Kiln-Fired Debossed Glaze Insignia",
    defaultCapacity: "380ml / 13oz",
    defaultFinish: "Matte Basalt Mineral Glaze",
    defaultCareInstructions: "Dishwasher & microwave safe // Hand wash recommended",
    defaultSizes: ["380ml / 13oz"],
    defaultPrice: 1800
  },
  {
    id: "tote-bag",
    name: "Tote Bag",
    category: "carry",
    description: "18 oz heavy industrial cotton canvas utility field carrier.",
    defaultGarmentTypes: ["18oz Heavy Cotton Canvas", "Structured Field Carrier"],
    defaultMaterial: "18oz Heavy Industrial Duck Canvas",
    defaultWeight: "510 GSM Reinforced Weave",
    defaultFit: "Wide-Webbing Shoulder Field Carry",
    defaultPrintMethod: "Industrial Discharge Screen Print",
    defaultDimensions: "42cm x 38cm x 12cm Gusset",
    defaultFinish: "Reinforced Bar-Tack Stitch // Internal Pocket",
    defaultCareInstructions: "Spot clean only // Do not wring",
    defaultSizes: ["Standard Utility // 42cm x 38cm"],
    defaultPrice: 3200
  }
];

export function getMediumConfig(mediumName: string): SpecimenMediumConfig {
  const raw = (mediumName || "").toLowerCase().trim();
  const normalized = raw.replace(/\s+/g, "-");
  const singular = normalized.replace(/s$/, "");
  const found = CANONICAL_SPECIMEN_MEDIUMS.find(m =>
    m.id === normalized ||
    m.id === singular ||
    m.name.toLowerCase() === raw ||
    raw.includes(m.name.toLowerCase()) ||
    (m.id === "p-cap" && (raw === "cap" || raw === "caps" || raw.includes("cap"))) ||
    (m.id === "tote-bag" && (raw === "tote" || raw === "totes" || raw.includes("tote") || raw === "bag" || raw === "bags")) ||
    (m.id === "mug" && (raw.includes("mug") || raw.includes("cup") || raw.includes("vessel")))
  );
  if (found) return found;

  return {
    id: normalized || "custom-medium",
    name: mediumName || "Custom Medium",
    category: raw.includes("cap") || raw.includes("hat") || raw.includes("beanie")
      ? "headwear"
      : raw.includes("tote") || raw.includes("bag") || raw.includes("pouch") || raw.includes("wallet")
      ? "carry"
      : raw.includes("mug") || raw.includes("cup") || raw.includes("bottle") || raw.includes("vessel")
      ? "vessels"
      : "wear",
    defaultSizes: ["One Size"],
    defaultPrice: 2500
  };
}

export interface ArchitectureSpecItem {
  label: string;
  value: string;
}

/**
 * Returns authentic, medium-specific physical architecture specifications
 * for any given specimen (wear, headwear, vessels, carry, etc.).
 */
export function getSpecimenArchitectureSpecs(spec?: Specimen | null): ArchitectureSpecItem[] {
  if (!spec) {
    return [
      { label: "MATERIAL:", value: "400 GSM Combed Organic Cotton" },
      { label: "WEIGHT / GAUGE:", value: "400 GSM" },
      { label: "EDITION / BATCH:", value: "050 SPECIMENS" },
      { label: "FINISH & COLOR:", value: "Charcoal Black" }
    ];
  }

  const mediumLower = (spec.medium || "").toLowerCase();
  const catLower = (spec.mediumCategory || "").toLowerCase();

  // 1. Vessels / Ceramic Stoneware Mugs
  if (catLower === "vessels" || mediumLower.includes("mug") || mediumLower.includes("vessel") || mediumLower.includes("ceramic") || mediumLower.includes("cup")) {
    const materialVal = spec.material || "1,280°C High-Fired Dense Stoneware Clay";
    const capacityVal = spec.capacity 
      ? `${spec.capacity}${spec.weight ? ` // ${spec.weight}` : " (420g Heavy Base)"}`
      : (spec.weight ? `${spec.weight} // 380ml (13oz)` : "380ml / 13oz (420g)");
    const editionVal = spec.edition || "050 SPECIMENS";
    const finishVal = spec.finish || (spec.color ? `${spec.color} Mineral Glaze` : "Matte Basalt Mineral Glaze");

    return [
      { label: "MATERIAL:", value: materialVal },
      { label: "CAPACITY / WEIGHT:", value: capacityVal },
      { label: "EDITION / BATCH:", value: editionVal },
      { label: "GLAZE & FINISH:", value: finishVal }
    ];
  }

  // 2. Headwear / P-Caps / Structured Caps
  if (catLower === "headwear" || mediumLower.includes("cap") || mediumLower.includes("hat") || mediumLower.includes("beanie")) {
    const materialVal = spec.material || "100% Heavy Brushed Cotton Twill";
    const weightVal = spec.weight || "280 GSM Structured 6-Panel Crown";
    const editionVal = spec.edition || "050 SPECIMENS";
    const finishVal = spec.color 
      ? `${spec.color} // Brass Tension Clasp` 
      : "Washed Twill // Matte Brass Clasp";

    return [
      { label: "MATERIAL:", value: materialVal },
      { label: "WEIGHT & STRUCTURE:", value: weightVal },
      { label: "EDITION / BATCH:", value: editionVal },
      { label: "FINISH & CLOSURE:", value: finishVal }
    ];
  }

  // 3. Hoodie / Heavyweight Pullover
  if (mediumLower.includes("hoodie") || mediumLower.includes("sweater") || mediumLower.includes("pullover") || mediumLower.includes("jacket") || mediumLower.includes("fleece")) {
    const materialVal = spec.material || "450 GSM Double-Faced French Terry";
    const weightVal = spec.weight || "450 GSM Heavyweight Fleece";
    const editionVal = spec.edition || "050 SPECIMENS";
    const colorVal = spec.color || "Washed Carbon Black";

    return [
      { label: "MATERIAL:", value: materialVal },
      { label: "WEIGHT / GAUGE:", value: weightVal },
      { label: "EDITION / BATCH:", value: editionVal },
      { label: "FINISH & COLOR:", value: colorVal }
    ];
  }

  // 4. Full Sleeve / Interlock Long Sleeve
  if (mediumLower.includes("sleeve") || mediumLower.includes("thermal") || mediumLower.includes("long sleeve") || mediumLower.includes("full-sleeve")) {
    const materialVal = spec.material || "320 GSM Combed Interlock Cotton";
    const weightVal = spec.weight || "320 GSM Interlock Thermal";
    const editionVal = spec.edition || "050 SPECIMENS";
    const colorVal = spec.color || "Raw Natural Ecru";

    return [
      { label: "MATERIAL:", value: materialVal },
      { label: "WEIGHT / GAUGE:", value: weightVal },
      { label: "EDITION / BATCH:", value: editionVal },
      { label: "FINISH & COLOR:", value: colorVal }
    ];
  }

  // 5. Carry / Tote Bags / Field Carrier
  if (catLower === "carry" || mediumLower.includes("bag") || mediumLower.includes("tote") || mediumLower.includes("carrier")) {
    const materialVal = spec.material || "18oz Heavy Industrial Cotton Canvas";
    const weightVal = spec.weight || "18oz (510 GSM) Reinforced Weave";
    const editionVal = spec.edition || "050 SPECIMENS";
    const finishVal = spec.dimensions 
      ? `${spec.color || "Natural Canvas"} // ${spec.dimensions}` 
      : (spec.color || "Natural Canvas / Raw Black Handles");

    return [
      { label: "MATERIAL:", value: materialVal },
      { label: "DENSITY / WEAVE:", value: weightVal },
      { label: "EDITION / BATCH:", value: editionVal },
      { label: "FINISH & FORMAT:", value: finishVal }
    ];
  }

  // 6. Default / T-Shirt (Drop Shoulder / Heavyweight Wear)
  const materialVal = spec.material || "400 GSM 100% Combed Heavyweight Cotton";
  const weightVal = spec.weight || "400 GSM Archival Jersey";
  const editionVal = spec.edition || "050 SPECIMENS";
  const colorVal = spec.color || "Charcoal Black";

  return [
    { label: "MATERIAL:", value: materialVal },
    { label: "WEIGHT / GAUGE:", value: weightVal },
    { label: "EDITION / BATCH:", value: editionVal },
    { label: "FINISH & COLOR:", value: colorVal }
  ];
}

//// Canonical Pre-curated Flagship Artifacts and Specimens
export const SEED_ARTIFACTS: Artifact[] = [
  {
    id: "art_sumud_01",
    artifactId: "SYM-01",
    name: "SUMUD",
    shortDescription: "Steadfastness, rooted endurance, and unyielding ideological posture under pressure.",
    description: "SUMUD represents unshakeable perseverance. Crafted with pure high-density typography and rooted geometric symmetry, this artifact serves as an emblem of enduring dignity and public witness.",
    concept: "Steadfastness, rooted endurance, and unyielding posture",
    graphic: "/Logo_NoName.webp",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    inscription: "صُمُود",
    pillar1Represents: "Rooted perseverance, patience (Sabr), and unyielding dignity under hardship.",
    pillar2WhyChosen: "Chosen to embody the spirit of Palestinian steadfastness and timeless Islamic resistance.",
    pillar3Communicates: "Communicates a silent, dignified declaration of resilience to the observer.",
    pillar4WearerCarries: "The wearer carries the spiritual weight of steadfastness in daily public witness.",
    symbolicTagline: "A symbol of rooted resilience and steadfast posture.",
    collectionName: "Be Palestine",
    tags: ["Series 01", "Steadfastness", "Heavyweight"],
    status: "published",
    specimenIds: ["spec_sumud_tshirt", "spec_sumud_hoodie", "spec_sumud_pcap", "spec_sumud_mug", "spec_sumud_tote"],
    setDiscountPercentage: 10,
    completeSetDiscountPercent: 10,
    order: 1,
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "art_resisting_02",
    artifactId: "SYM-02",
    name: "STATUS: RESISTING",
    shortDescription: "Ideological resistance, moral sovereignty, and refusal of submission to injustice.",
    description: "STATUS: RESISTING is an archival witness object representing continuous spiritual and physical resistance against oppression and cultural erasure.",
    concept: "Spiritual and physical resistance against oppression",
    graphic: "/Logo_NoName.webp",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    inscription: "مُقَاوِمَة",
    pillar1Represents: "Moral sovereignty, divine justice (Adl), and active resistance against falsehood.",
    pillar2WhyChosen: "Chosen to affirm that true dignity requires active stance and moral refusal.",
    pillar3Communicates: "Communicates uncompromising alignment with truth and justice.",
    pillar4WearerCarries: "The wearer carries the obligation to uphold justice in every sphere.",
    symbolicTagline: "An emblem of unyielding ideological witness.",
    collectionName: "Be Palestine",
    tags: ["Series 01", "Resistance", "Statements"],
    status: "published",
    specimenIds: ["spec_resisting_tshirt", "spec_resisting_hoodie", "spec_resisting_tote"],
    setDiscountPercentage: 10,
    completeSetDiscountPercent: 10,
    order: 2,
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "art_alif_03",
    artifactId: "SYM-03",
    name: "ALIF // THE MONOLITH",
    shortDescription: "Primordial oneness (Tawheed), upright truth, and unbending alignment.",
    description: "ALIF is the foundational vertical axis. Representing absolute oneness (Tawheed) and divine alignment, ALIF stands erect as the first letter and ultimate pillar.",
    concept: "Tawheed (Divine Oneness) and unbending alignment",
    graphic: "/Logo_NoName.webp",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    inscription: "أَلِف",
    pillar1Represents: "Tawheed (Absolute Oneness of God) and vertical moral alignment.",
    pillar2WhyChosen: "Chosen as the origin letter from which all sacred discourse ascends.",
    pillar3Communicates: "Communicates total devotion to the Divine Creator.",
    pillar4WearerCarries: "The wearer carries the vertical compass of truth.",
    symbolicTagline: "The origin letter of unbending divine alignment.",
    collectionName: "Be Symbolic",
    tags: ["Series 01", "Monolith", "Tawheed"],
    status: "published",
    specimenIds: ["spec_alif_tshirt", "spec_alif_pcap", "spec_alif_mug"],
    setDiscountPercentage: 10,
    completeSetDiscountPercent: 10,
    order: 3,
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  }
];

export const SEED_SPECIMENS: Specimen[] = [
  // SUMUD Specimens
  {
    id: "spec_sumud_tshirt",
    parentArtifactId: "art_sumud_01",
    artifactName: "SUMUD",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "صُمُود",
    medium: "T-Shirt",
    mediumCategory: "wear",
    type: "Drop Shoulder",
    garmentType: "Drop Shoulder",
    sku: "SYM-SUM-TSH",
    price: 4200,
    inventory: 50,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Charcoal Black",
    colorHex: "#1C1C1C",
    availableColors: [{ id: "charcoal", name: "Charcoal Black", hex: "#1C1C1C" }],
    availableSizes: ["S", "M", "L", "XL", "2XL"],
    material: "400 GSM Combed Organic Cotton",
    weight: "400 GSM Heavyweight Jersey",
    fit: "Boxy Drop Shoulder",
    printMethod: "High-Density Puff & Screen Print",
    edition: "050 SPECIMENS",
    careInstructions: "Machine wash cold inside out, air dry",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "spec_sumud_hoodie",
    parentArtifactId: "art_sumud_01",
    artifactName: "SUMUD",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "صُمُود",
    medium: "Hoodie",
    mediumCategory: "wear",
    type: "Heavyweight Pullover",
    garmentType: "Double-Faced Fleece",
    sku: "SYM-SUM-HOD",
    price: 7500,
    inventory: 35,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Washed Carbon Black",
    colorHex: "#151515",
    availableColors: [{ id: "carbon", name: "Washed Carbon Black", hex: "#151515" }],
    availableSizes: ["S", "M", "L", "XL"],
    material: "450 GSM Double-Faced French Terry",
    weight: "450 GSM Heavyweight Fleece",
    fit: "Relaxed Boxy Hood",
    printMethod: "Direct Tonal Embroidery & HD Print",
    edition: "050 SPECIMENS",
    careInstructions: "Dry clean or gentle hand wash",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "spec_sumud_pcap",
    parentArtifactId: "art_sumud_01",
    artifactName: "SUMUD",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "صُمُود",
    medium: "P-Cap",
    mediumCategory: "headwear",
    type: "Structured 6-Panel",
    garmentType: "Structured 6-Panel",
    sku: "SYM-SUM-CAP",
    price: 2500,
    inventory: 40,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Matte Black",
    colorHex: "#111111",
    availableColors: [{ id: "black", name: "Matte Black", hex: "#111111" }],
    availableSizes: ["One Size // Adjustable Brass Clasp"],
    material: "100% Heavy Brushed Cotton Twill",
    weight: "280 GSM Structured Crown",
    fit: "Structured 6-Panel Crown",
    printMethod: "Tonal 3D Raised Embroidery",
    edition: "050 SPECIMENS",
    finish: "Washed Twill // Brass Clasp",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "spec_sumud_mug",
    parentArtifactId: "art_sumud_01",
    artifactName: "SUMUD",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "صُمُود",
    medium: "Mug",
    mediumCategory: "vessels",
    type: "Dense Artisan Stoneware",
    garmentType: "Matte Ceramic Studio Cup",
    sku: "SYM-SUM-MUG",
    price: 1800,
    inventory: 30,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Matte Basalt Black",
    colorHex: "#1C1C1C",
    availableColors: [{ id: "basalt", name: "Matte Basalt Black", hex: "#1C1C1C" }],
    availableSizes: ["380ml / 13oz"],
    material: "1,280°C High-Fired Dense Stoneware Clay",
    capacity: "380ml (13oz)",
    weight: "420g Heavy Base",
    finish: "Debossed Insignia // Matte Basalt Glaze",
    edition: "050 SPECIMENS",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "spec_sumud_tote",
    parentArtifactId: "art_sumud_01",
    artifactName: "SUMUD",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "صُمُود",
    medium: "Tote Bag",
    mediumCategory: "carry",
    type: "18oz Heavy Cotton Canvas",
    garmentType: "Structured Field Carrier",
    sku: "SYM-SUM-TOT",
    price: 3200,
    inventory: 25,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Natural Canvas / Black Handles",
    colorHex: "#E5E0D8",
    availableColors: [{ id: "natural", name: "Natural Canvas", hex: "#E5E0D8" }],
    availableSizes: ["Standard Utility // 42cm x 38cm"],
    material: "18oz Heavy Industrial Cotton Canvas",
    dimensions: "42cm x 38cm x 10cm",
    weight: "510 GSM Reinforced Weave",
    edition: "050 SPECIMENS",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },

  // STATUS: RESISTING Specimens
  {
    id: "spec_resisting_tshirt",
    parentArtifactId: "art_resisting_02",
    artifactName: "STATUS: RESISTING",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "مُقَاوِمَة",
    medium: "T-Shirt",
    mediumCategory: "wear",
    type: "Oversized Fit",
    garmentType: "Oversized Fit",
    sku: "SYM-RES-TSH",
    price: 4200,
    inventory: 45,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Raw Black",
    colorHex: "#1A1A1A",
    availableColors: [{ id: "rawblack", name: "Raw Black", hex: "#1A1A1A" }],
    availableSizes: ["S", "M", "L", "XL"],
    material: "400 GSM Combed Cotton",
    weight: "400 GSM",
    fit: "Oversized Fit",
    edition: "050 SPECIMENS",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "spec_resisting_hoodie",
    parentArtifactId: "art_resisting_02",
    artifactName: "STATUS: RESISTING",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "مُقَاوِمَة",
    medium: "Hoodie",
    mediumCategory: "wear",
    type: "Heavyweight 450 GSM",
    garmentType: "Heavyweight 450 GSM",
    sku: "SYM-RES-HOD",
    price: 7500,
    inventory: 30,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Carbon Gray",
    colorHex: "#2C2C2C",
    availableColors: [{ id: "gray", name: "Carbon Gray", hex: "#2C2C2C" }],
    availableSizes: ["S", "M", "L", "XL"],
    material: "450 GSM Double-Faced Fleece",
    weight: "450 GSM",
    edition: "050 SPECIMENS",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "spec_resisting_tote",
    parentArtifactId: "art_resisting_02",
    artifactName: "STATUS: RESISTING",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "مُقَاوِمَة",
    medium: "Tote Bag",
    mediumCategory: "carry",
    type: "18oz Heavy Cotton Canvas",
    garmentType: "Structured Field Carrier",
    sku: "SYM-RES-TOT",
    price: 3200,
    inventory: 20,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Industrial Black",
    colorHex: "#111111",
    availableColors: [{ id: "indblack", name: "Industrial Black", hex: "#111111" }],
    availableSizes: ["Standard Utility"],
    material: "18oz Cotton Canvas",
    edition: "050 SPECIMENS",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },

  // ALIF Specimens
  {
    id: "spec_alif_tshirt",
    parentArtifactId: "art_alif_03",
    artifactName: "ALIF // THE MONOLITH",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "أَلِف",
    medium: "T-Shirt",
    mediumCategory: "wear",
    type: "Regular Boxy Cut",
    garmentType: "Regular Boxy Cut",
    sku: "SYM-ALF-TSH",
    price: 4200,
    inventory: 40,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Off-White Ecru",
    colorHex: "#F2EFE9",
    availableColors: [{ id: "ecru", name: "Off-White Ecru", hex: "#F2EFE9" }],
    availableSizes: ["S", "M", "L", "XL"],
    material: "400 GSM Combed Cotton",
    edition: "050 SPECIMENS",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "spec_alif_pcap",
    parentArtifactId: "art_alif_03",
    artifactName: "ALIF // THE MONOLITH",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "أَلِف",
    medium: "P-Cap",
    mediumCategory: "headwear",
    type: "Structured 6-Panel",
    garmentType: "Structured 6-Panel",
    sku: "SYM-ALF-CAP",
    price: 2500,
    inventory: 30,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Sand Khaki",
    colorHex: "#C2B280",
    availableColors: [{ id: "sand", name: "Sand Khaki", hex: "#C2B280" }],
    availableSizes: ["One Size // Adjustable"],
    material: "100% Brushed Cotton Twill",
    edition: "050 SPECIMENS",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  },
  {
    id: "spec_alif_mug",
    parentArtifactId: "art_alif_03",
    artifactName: "ALIF // THE MONOLITH",
    artifactGraphic: "/Logo_NoName.webp",
    artifactInscription: "أَلِف",
    medium: "Mug",
    mediumCategory: "vessels",
    type: "Dense Artisan Stoneware",
    garmentType: "Matte Ceramic Studio Cup",
    sku: "SYM-ALF-MUG",
    price: 1800,
    inventory: 25,
    availability: true,
    status: "available",
    images: ["/Logo_NoName.webp"],
    thumbnailImage: "/Logo_NoName.webp",
    color: "Natural Mineral Off-White",
    colorHex: "#EAE7DF",
    availableColors: [{ id: "mineral", name: "Natural Mineral Off-White", hex: "#EAE7DF" }],
    availableSizes: ["380ml / 13oz"],
    material: "Artisan Stoneware Clay",
    edition: "050 SPECIMENS",
    createdAt: 1710000000000,
    updatedAt: 1710000000000
  }
];

// Memory Caches
let memoryArtifacts: Artifact[] | null = null;
let memorySpecimens: Specimen[] | null = null;

export function getCachedArtifacts(): Artifact[] {
  if (memoryArtifacts !== null) {
    return memoryArtifacts;
  }
  const codeArts = getCodeArtifacts();
  if (codeArts && codeArts.length > 0) {
    return codeArts;
  }
  return SEED_ARTIFACTS;
}

export function getCachedSpecimens(): Specimen[] {
  if (memorySpecimens !== null) {
    return memorySpecimens;
  }
  const codeSpecs = getCodeSpecimens();
  if (codeSpecs && codeSpecs.length > 0) {
    return codeSpecs;
  }
  return SEED_SPECIMENS;
}

export function saveArtifactsToCache(artifacts: Artifact[]) {
  memoryArtifacts = Array.isArray(artifacts) ? artifacts : [];
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.removeItem("sym_products_cache_v2");
      localStorage.setItem(ARTIFACTS_CACHE_KEY, JSON.stringify(memoryArtifacts));
    } catch {}
  }
}

export function saveSpecimensToCache(specimens: Specimen[]) {
  memorySpecimens = Array.isArray(specimens) ? specimens : [];
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.removeItem("sym_products_cache_v2");
      localStorage.setItem(SPECIMENS_CACHE_KEY, JSON.stringify(memorySpecimens));
    } catch {}
  }
}



/**
 * Determines whether an Artifact (or projected entity) is in the pre-launch Coming Soon stage
 */
export function isArtifactComingSoon(entity: Partial<Artifact> | Partial<Product> | null | undefined): boolean {
  if (!entity) return false;
  const anyEnt = entity as any;
  const st = String(anyEnt.status || "").toLowerCase();
  return st === "coming_soon" || st === "coming-soon" || Boolean(anyEnt.isComingSoon) || Boolean(anyEnt.comingSoon);
}

/**
 * Formats the zero-padded sequence label for an artifact cover (e.g. "Artifact 001", "Artifact 002")
 */
export function formatArtifactSequenceLabel(
  artifact: Partial<Artifact> | Partial<Product> | null | undefined,
  fallbackIndex: number = 0
): string {
  const anyArt = artifact as any;
  let seqNum = fallbackIndex + 1;

  if (typeof anyArt?.order === "number" && anyArt.order > 0 && anyArt.order < 999) {
    seqNum = anyArt.order;
  } else {
    const codeStr = String(anyArt?.artifactId || anyArt?.productId || "");
    const digitMatch = codeStr.match(/(\d+)/);
    if (digitMatch) {
      const parsed = parseInt(digitMatch[1], 10);
      if (!Number.isNaN(parsed) && parsed > 0) {
        seqNum = parsed;
      }
    }
  }

  return `Artifact ${String(seqNum).padStart(3, "0")}`;
}

/**
 * Normalizes an Artifact record
 */
export function normalizeArtifact(rawArt: any): Artifact {
  const art = rawArt && typeof rawArt === "object" ? rawArt : {};
  const statusVal = (art.status as ArtifactStatus) || (art.isComingSoon || art.comingSoon ? "coming_soon" : "published");
  const comingSoonFlag = statusVal === "coming_soon" || String(statusVal) === "coming-soon" || Boolean(art.isComingSoon) || Boolean(art.comingSoon);

  const normalizedVariants: ArtifactVariant[] | undefined =
    Array.isArray(art.variants) && art.variants.length > 0
      ? art.variants
          .filter((v: any) => v && typeof v === "object")
          .map((v: any, idx: number): ArtifactVariant => {
            const specImgs: Record<string, string[]> = {};
            if (v.specimenImages && typeof v.specimenImages === "object" && !Array.isArray(v.specimenImages)) {
              for (const [specId, arr] of Object.entries(v.specimenImages)) {
                if (!specId || !Array.isArray(arr)) continue;
                const cleanArr = arr.filter((u): u is string => typeof u === "string" && u.trim().length > 0);
                if (cleanArr.length > 0) specImgs[specId] = cleanArr;
              }
            }
            const rule =
              v.availabilityRule === "release_window" || v.availabilityRule === "limited_quantity"
                ? v.availabilityRule
                : v.releaseWindowEnd
                  ? "release_window"
                  : "limited_quantity";
            return {
              id: String(v.id || `var_${Date.now()}_${idx + 1}`),
              name: String(v.name || `Variant ${idx + 1}`),
              code: typeof v.code === "string" ? v.code : "",
              thumbnail: typeof v.thumbnail === "string" && v.thumbnail.trim() ? v.thumbnail : (art.graphic || heroImage),
              focalLanguage: typeof v.focalLanguage === "string" ? v.focalLanguage : "",
              typography: typeof v.typography === "string" ? v.typography : "",
              colorway: typeof v.colorway === "string" ? v.colorway : "",
              colorHex: typeof v.colorHex === "string" ? v.colorHex : "",
              inscription: typeof v.inscription === "string" ? v.inscription : "",
              notes: typeof v.notes === "string" ? v.notes : "",
              availabilityRule: rule,
              limitedQuantity:
                typeof v.limitedQuantity === "number" && v.limitedQuantity >= 0
                  ? v.limitedQuantity
                  : undefined,
              releaseWindowStart: typeof v.releaseWindowStart === "string" ? v.releaseWindowStart : "",
              releaseWindowEnd: typeof v.releaseWindowEnd === "string" ? v.releaseWindowEnd : "",
              status: (v.status as SpecimenStatus) || "available",
              specimenImages: specImgs,
              createdAt: typeof v.createdAt === "number" ? v.createdAt : undefined,
              updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : undefined,
            };
          })
      : undefined;

  return {
    id: art.id || `art_${Date.now()}`,
    artifactId: art.artifactId || art.id || "SYM-ART",
    name: art.name || "UNTITLED ARTIFACT",
    shortDescription: art.shortDescription || "",
    description: art.description || "",
    concept: art.concept || art.thesis || art.statement || "",
    graphic: art.graphic || art.images?.[0] || heroImage,
    images: Array.isArray(art.images) && art.images.length > 0 ? art.images : [art.graphic || heroImage],
    thumbnailImage: art.thumbnailImage || art.graphic || art.images?.[0] || heroImage,
    inscription: art.inscription || art.symbol || "",
    pillar1Represents: art.pillar1Represents || art.statementMeaning || "",
    pillar2WhyChosen: art.pillar2WhyChosen || art.representation || "",
    pillar3Communicates: art.pillar3Communicates || art.wearingCommunicates || "",
    pillar4WearerCarries: art.pillar4WearerCarries || art.statement || "",
    symbolicTagline: art.symbolicTagline || "",
    collectionName: art.collectionName || "",
    tags: Array.isArray(art.tags) ? art.tags : [],
    releaseInfo: art.releaseInfo || "",
    internalNotes: art.internalNotes || "",
    status: comingSoonFlag && statusVal !== "published" && statusVal !== "active" ? "coming_soon" : statusVal,
    isComingSoon: comingSoonFlag && statusVal !== "published" && statusVal !== "active",
    comingSoon: comingSoonFlag && statusVal !== "published" && statusVal !== "active",
    launchDate: art.launchDate || "",
    launchAnnouncement: art.launchAnnouncement || "",
    specimenIds: Array.isArray(art.specimenIds) ? art.specimenIds : [],
    ...(normalizedVariants && normalizedVariants.length > 0 ? { variants: normalizedVariants } : {}),
    setPriceOverride: typeof art.setPriceOverride === "number" ? art.setPriceOverride : null,
    setDiscountPercentage: typeof art.setDiscountPercentage === "number" ? art.setDiscountPercentage : 0,
    completeSetDiscountPercent: typeof art.completeSetDiscountPercent === "number" ? art.completeSetDiscountPercent : (typeof art.setDiscountPercentage === "number" ? art.setDiscountPercentage : 0),
    ...(normalizeArtifactOffer(art.offer) ? { offer: normalizeArtifactOffer(art.offer) } : {}),
    order: typeof art.order === "number" ? art.order : 999,
    createdAt: art.createdAt || Date.now(),
    updatedAt: art.updatedAt || Date.now()
  };
}

/**
 * Normalizes a Specimen record
 */
export function normalizeSpecimen(rawSpec: any): Specimen {
  const spec = rawSpec && typeof rawSpec === "object" ? rawSpec : {};
  const medConfig = getMediumConfig(spec.medium || "T-Shirt");
  return {
    id: spec.id || `spec_${Date.now()}_${Math.floor(Math.random()*1000)}`,
    parentArtifactId: spec.parentArtifactId || "",
    artifactName: spec.artifactName || "",
    artifactGraphic: spec.artifactGraphic || "",
    artifactInscription: spec.artifactInscription || "",
    medium: spec.medium || medConfig.name,
    mediumCategory: spec.mediumCategory || medConfig.category,
    type: spec.type || spec.garmentType || "",
    garmentType: spec.garmentType || spec.type || "",
    sku: spec.sku || `SYM-${Date.now()}`,
    price: typeof spec.price === "number" ? spec.price : 0,
    inventory: typeof spec.inventory === "number" ? spec.inventory : 0,
    availability: spec.availability !== false,
    status: (spec.status as SpecimenStatus) || (spec.inventory <= 0 ? "sold_out" : "available"),
    images: Array.isArray(spec.images) && spec.images.length > 0 ? spec.images : [heroImage],
    thumbnailImage: spec.thumbnailImage || spec.images?.[0] || heroImage,
    color: spec.color || "",
    colorHex: spec.colorHex || "",
    availableColors: Array.isArray(spec.availableColors) ? spec.availableColors : [],
    availableSizes: Array.isArray(spec.availableSizes) ? spec.availableSizes : [],
    ...(Array.isArray(spec.availableFabrics) && spec.availableFabrics.length > 0
      ? { availableFabrics: spec.availableFabrics }
      : {}),
    material: spec.material || "",
    weight: spec.weight || "",
    fabricGsm: spec.fabricGsm || "",
    fit: spec.fit || "",
    printMethod: spec.printMethod || "",
    edition: spec.edition || "",
    editionDetails: spec.editionDetails || "",
    careInstructions: spec.careInstructions || "",
    finish: spec.finish || "",
    dimensions: spec.dimensions || "",
    capacity: spec.capacity || "",
    variantName: spec.variantName || "",
    variantCode: spec.variantCode || "",
    focalLanguage: spec.focalLanguage || "",
    typography: spec.typography || "",
    variantInscription: spec.variantInscription || "",
    variantNotes: spec.variantNotes || "",
    availabilityRule:
      spec.availabilityRule === "release_window" || spec.availabilityRule === "limited_quantity"
        ? spec.availabilityRule
        : spec.releaseWindowEnd
          ? "release_window"
          : "limited_quantity",
    limitedQuantity:
      typeof spec.limitedQuantity === "number" && spec.limitedQuantity >= 0
        ? spec.limitedQuantity
        : undefined,
    releaseWindowStart: spec.releaseWindowStart || "",
    releaseWindowEnd: spec.releaseWindowEnd || "",
    createdAt: spec.createdAt || Date.now(),
    updatedAt: spec.updatedAt || Date.now()
  };
}

/**
 * Fetch all Artifacts directly from individual `/src/Artifacts/<folder>/artifact.json` files.
 * Zero override files, zero Firestore.
 */
export async function fetchArtifacts(forceServer: boolean = false): Promise<Artifact[]> {
  const startTime = performance.now();
  const now = Date.now();

  if (
    !forceServer &&
    memoryArtifacts !== null &&
    hasLoadedRemoteArtifacts &&
    now - lastArtifactsFetchTime < ARTIFACTS_TTL_MS
  ) {
    return memoryArtifacts;
  }

  if (!forceServer && inFlightArtifactsPromise) {
    return inFlightArtifactsPromise;
  }

  const run = async (): Promise<Artifact[]> => {
    const repo = await loadAuthoritativeRepoCatalog(forceServer);
    const artifacts = [...repo.artifacts].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

    saveArtifactsToCache(artifacts);
    saveSpecimensToCache(repo.specimens);
    lastArtifactsFetchTime = Date.now();
    lastSpecimensFetchTime = lastArtifactsFetchTime;
    hasLoadedRemoteArtifacts = true;
    hasLoadedRemoteSpecimens = true;

    const durationMs = Math.round(performance.now() - startTime);
    const diag: ArtifactFetchDiagnostic = {
      timestamp: lastArtifactsFetchTime,
      source: repo.source,
      count: artifacts.length,
      repositoryPath: ARTIFACTS_REPO_PATH,
      docIds: artifacts.map((a) => a.id),
      docNames: artifacts.map((a) => a.name),
      durationMs,
      artifacts,
    };
    broadcastDiagnostic(diag);

    return artifacts;
  };

  if (forceServer) {
    return run();
  }

  inFlightArtifactsPromise = run().finally(() => {
    inFlightArtifactsPromise = null;
  });

  return inFlightArtifactsPromise;
}

/**
 * Fetch all Specimens directly from individual `/src/Artifacts/<artifact>/<specimen>/specimen.json` files.
 * Zero override files, zero Firestore.
 */
export async function fetchSpecimens(parentArtifactId?: string, forceServer: boolean = false): Promise<Specimen[]> {
  const now = Date.now();

  if (
    !forceServer &&
    memorySpecimens !== null &&
    hasLoadedRemoteSpecimens &&
    now - lastSpecimensFetchTime < ARTIFACTS_TTL_MS
  ) {
    return parentArtifactId
      ? memorySpecimens.filter((s) => s.parentArtifactId === parentArtifactId)
      : memorySpecimens;
  }

  const resolveAll = async (): Promise<Specimen[]> => {
    if (!forceServer && inFlightSpecimensPromise) {
      return inFlightSpecimensPromise;
    }

    const run = async (): Promise<Specimen[]> => {
      const repo = await loadAuthoritativeRepoCatalog(forceServer);
      saveArtifactsToCache(repo.artifacts);
      saveSpecimensToCache(repo.specimens);
      lastArtifactsFetchTime = Date.now();
      lastSpecimensFetchTime = lastArtifactsFetchTime;
      hasLoadedRemoteArtifacts = true;
      hasLoadedRemoteSpecimens = true;
      return repo.specimens;
    };

    if (forceServer) {
      return run();
    }

    inFlightSpecimensPromise = run().finally(() => {
      inFlightSpecimensPromise = null;
    });
    return inFlightSpecimensPromise;
  };

  const specimens = await resolveAll();
  return parentArtifactId
    ? specimens.filter((s) => s.parentArtifactId === parentArtifactId)
    : specimens;
}

/**
 * Fetch a single Artifact together with all its child Specimens
 */
export async function fetchArtifactWithSpecimens(artifactId: string): Promise<ArtifactWithSpecimens | null> {
  const artifacts = await fetchArtifacts();
  const allSpecimens = await fetchSpecimens();

  const artifact = artifacts.find((a) => a.id === artifactId || a.artifactId === artifactId);
  if (!artifact) return null;

  const childSpecimens = allSpecimens.filter(
    (s) =>
      s.parentArtifactId === artifact.id ||
      s.parentArtifactId === artifact.artifactId ||
      artifact.specimenIds?.includes(s.id)
  );

  return {
    ...artifact,
    specimens: childSpecimens,
  };
}

/**
 * Save a single Artifact directly to `/src/Artifacts/<folder>/artifact.json` (+ its uploaded graphic image).
 */
export async function saveArtifact(artifact: Artifact, suppressEvent: boolean = false): Promise<Artifact> {
  const rawCopy: any = { ...artifact };
  delete rawCopy.specimens;
  const normalized = normalizeArtifact({ ...rawCopy, updatedAt: Date.now() });
  const folder = getArtifactFolderSlug(normalized);

  const prevCached = getCachedArtifacts().find((a) => a.id === normalized.id);
  const prevVariantFolders = (prevCached?.variants || []).map((v, i) => getVariantFolderSlug(v, i));

  // Extract inline base64 variant uploads into dedicated variant folder uploads
  const variantMediaUploads: Array<{
    key: string;
    variantId: string;
    variantFolder: string;
    kind: "thumbnail" | "specimen";
    dataUrl: string;
    filenameHint: string;
  }> = [];
  const uploadDataUrlByKey: Record<string, string> = {};
  const folderByVariantId: Record<string, string> = {};
  const usedVarFolders = new Set<string>();
  let preparedArtifact = normalized;

  if (Array.isArray(normalized.variants) && normalized.variants.length > 0) {
    const stamp = Date.now().toString().slice(-5);
    const tokenizedVariants = normalized.variants.map((v, vIdx) => {
      const baseSlug = getVariantFolderSlug(v, vIdx);
      let varFolderSlug = baseSlug;
      let dedup = 2;
      while (usedVarFolders.has(varFolderSlug)) {
        varFolderSlug = `${baseSlug}-${dedup++}`;
      }
      usedVarFolders.add(varFolderSlug);
      folderByVariantId[v.id] = varFolderSlug;

      let nextThumb = v.thumbnail;
      if (typeof nextThumb === "string" && nextThumb.startsWith("data:image/")) {
        const key = `${varFolderSlug}_thumb_${stamp}`;
        variantMediaUploads.push({
          key,
          variantId: v.id,
          variantFolder: varFolderSlug,
          kind: "thumbnail",
          dataUrl: nextThumb,
          filenameHint: "thumbnail",
        });
        uploadDataUrlByKey[key] = nextThumb;
        nextThumb = `__VAR_UPLOAD__:${key}`;
      }

      const nextSpecImgs: Record<string, string[]> = {};
      for (const [specId, arr] of Object.entries(v.specimenImages || {})) {
        if (!Array.isArray(arr) || arr.length === 0) continue;
        const sSlug = slugifyFolderName(specId, "spec");
        nextSpecImgs[specId] = arr.map((img, imgIdx) => {
          if (typeof img === "string" && img.startsWith("data:image/")) {
            const key = `${varFolderSlug}_${sSlug}_${imgIdx + 1}_${stamp}`;
            variantMediaUploads.push({
              key,
              variantId: v.id,
              variantFolder: varFolderSlug,
              kind: "specimen",
              dataUrl: img,
              filenameHint: `${sSlug}-${imgIdx + 1}-${stamp}`,
            });
            uploadDataUrlByKey[key] = img;
            return `__VAR_UPLOAD__:${key}`;
          }
          return img;
        });
      }

      return {
        ...v,
        thumbnail: nextThumb,
        specimenImages: nextSpecImgs,
      };
    });
    preparedArtifact = { ...normalized, variants: tokenizedVariants };
  }

  const variantsPayload = (preparedArtifact.variants || []).map((v, idx) => ({
    folder: folderByVariantId[v.id] || getVariantFolderSlug(v, idx),
    variantJson: buildGitHubVariantJson(v, idx),
  }));
  const removedVariantFolders = prevVariantFolders.filter((rf) => !usedVarFolders.has(rf));

  const artifactJson = buildGitHubArtifactJson(preparedArtifact);
  const graphicDataUrl =
    typeof normalized.graphic === "string" && normalized.graphic.startsWith("data:image/")
      ? normalized.graphic
      : undefined;

  let resolvedGraphic = normalized.graphic;
  let resolvedFolder = folder;
  let resolvedVariantMediaUrls: Record<string, string> = {};
  let resolvedVariantMediaFilenames: Record<string, string> = {};

  if (typeof window !== "undefined") {
    try {
      const resp = await fetchWithOwnerAuth(
        "/api/artifacts-repo/artifact",
        {
          method: "POST",
          body: JSON.stringify({
            folder,
            artifactJson,
            graphicDataUrl,
            variantsPayload,
            ...(removedVariantFolders.length > 0 ? { removedVariantFolders } : {}),
            ...(variantMediaUploads.length > 0 ? { variantMediaUploads } : {}),
          }),
        },
        { "Content-Type": "application/json" }
      );
      const ct = resp.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await resp.json();
        if (resp.ok) {
          if (data?.folder) resolvedFolder = data.folder;
          if (data?.savedGraphicFilename) {
            if (data?.graphicUrl) {
              resolvedGraphic = data.graphicUrl;
            }
            if (resolvedGraphic) {
              registerImageFilename(resolvedGraphic, data.savedGraphicFilename);
            }
          }
          if (data?.variantMediaUrls && typeof data.variantMediaUrls === "object") {
            resolvedVariantMediaUrls = data.variantMediaUrls;
          }
          if (data?.variantMediaFilenames && typeof data.variantMediaFilenames === "object") {
            resolvedVariantMediaFilenames = data.variantMediaFilenames;
          }
          for (const [k, url] of Object.entries(resolvedVariantMediaUrls)) {
            if (url && resolvedVariantMediaFilenames[k]) {
              registerImageFilename(url, resolvedVariantMediaFilenames[k]);
            }
          }
          if (data?.github) recordGitHubSyncResult(data.github, `save artifact (${resolvedFolder})`);
        } else {
          recordGitHubSyncResult(
            { enabled: true, committed: false, error: data?.error || `Save failed (HTTP ${resp.status})` },
            `save artifact (${folder})`
          );
        }
      } else {
        const errMsg =
          resp.status === 413
            ? "Image upload exceeds the 4.5MB serverless request limit. Use a smaller image file."
            : `Server API unavailable (HTTP ${resp.status}).`;
        recordGitHubSyncResult(
          { enabled: resp.status === 413, committed: false, error: errMsg },
          `save artifact (${folder})`
        );
      }
    } catch (err: any) {
      recordGitHubSyncResult(
        { enabled: true, committed: false, error: err?.message || "Network error saving artifact." },
        `save artifact (${folder})`
      );
    }
  }

  registerArtifactFolder(normalized.id, resolvedFolder);
  (preparedArtifact.variants || []).forEach((v, idx) => {
    const varFolder = folderByVariantId[v.id] || getVariantFolderSlug(v, idx);
    registerVariantFolder(v.id, resolvedFolder, varFolder);
  });

  // Hydrate variant uploaded tokens back to live server media URLs (or inline dataUrl fallback when serverless)
  const hydratedVariants = preparedArtifact.variants?.map((v) => {
    const hydrateVal = (val: string): string => {
      if (val.startsWith("__VAR_UPLOAD__:")) {
        const key = val.slice("__VAR_UPLOAD__:".length);
        return resolvedVariantMediaUrls[key] || uploadDataUrlByKey[key] || val;
      }
      return val;
    };
    const nextSpecImgs: Record<string, string[]> = {};
    for (const [specId, arr] of Object.entries(v.specimenImages || {})) {
      nextSpecImgs[specId] = arr.map(hydrateVal);
    }
    return {
      ...v,
      thumbnail: hydrateVal(v.thumbnail),
      specimenImages: nextSpecImgs,
    };
  });

  const finalArtifact: Artifact = {
    ...normalized,
    ...(hydratedVariants && hydratedVariants.length > 0 ? { variants: hydratedVariants } : { variants: undefined }),
    graphic: resolvedGraphic,
    thumbnailImage: resolvedGraphic,
    images:
      normalized.images?.length && resolvedGraphic !== normalized.graphic
        ? [resolvedGraphic, ...normalized.images.slice(1)]
        : normalized.images,
  };

  const current = getCachedArtifacts();
  const index = current.findIndex((a) => a.id === finalArtifact.id);
  const updated =
    index >= 0
      ? [...current.slice(0, index), finalArtifact, ...current.slice(index + 1)]
      : [...current, finalArtifact];
  saveArtifactsToCache(updated);
  lastArtifactsFetchTime = Date.now();
  hasLoadedRemoteArtifacts = true;

  if (!suppressEvent && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated", { detail: updated }));
  }

  return finalArtifact;
}

/**
 * Delete an Artifact folder `/src/Artifacts/<folder>/` (which also removes its child specimen folders).
 */
export async function deleteArtifact(artifactId: string, cascadeDeleteSpecimens = true): Promise<void> {
  const currentArts = getCachedArtifacts();
  const targetArt = currentArts.find((a) => a.id === artifactId || a.artifactId === artifactId);
  const uniqueIdToDelete = targetArt?.id || artifactId;
  const folder = targetArt ? getArtifactFolderSlug(targetArt) : getArtifactFolderForId(uniqueIdToDelete);

  if (typeof window !== "undefined") {
    try {
      const resp = await fetchWithOwnerAuth(
        "/api/artifacts-repo/artifact",
        {
          method: "DELETE",
          body: JSON.stringify({ id: uniqueIdToDelete, folder }),
        },
        { "Content-Type": "application/json" }
      );
      const ct = resp.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await resp.json();
        if (resp.ok && data?.github) {
          recordGitHubSyncResult(data.github, `delete artifact (${data.deletedFolder || folder || uniqueIdToDelete})`);
        } else if (!resp.ok) {
          recordGitHubSyncResult(
            { enabled: true, committed: false, error: data?.error || `Delete failed (HTTP ${resp.status})` },
            `delete artifact`
          );
        }
      }
    } catch (err: any) {
      recordGitHubSyncResult(
        { enabled: true, committed: false, error: err?.message || "Network error deleting artifact." },
        `delete artifact`
      );
    }
  }

  const updatedArtifacts = currentArts.filter((a) => a.id !== uniqueIdToDelete);
  saveArtifactsToCache(updatedArtifacts);
  lastArtifactsFetchTime = Date.now();
  hasLoadedRemoteArtifacts = true;

  if (cascadeDeleteSpecimens) {
    const allSpecs = getCachedSpecimens();
    const updatedSpecimens = allSpecs.filter(
      (s) =>
        s.parentArtifactId !== uniqueIdToDelete &&
        s.parentArtifactId !== targetArt?.artifactId &&
        !targetArt?.specimenIds?.includes(s.id)
    );
    saveSpecimensToCache(updatedSpecimens);
    lastSpecimensFetchTime = Date.now();
    hasLoadedRemoteSpecimens = true;
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated", { detail: updatedArtifacts }));
  }
}

/**
 * Save a single Specimen directly to `/src/Artifacts/<artifact>/<specimen>/specimen.json`
 * (+ saves any newly uploaded photos straight into that folder).
 */
export async function saveSpecimen(specimen: Specimen): Promise<Specimen> {
  const normalized = normalizeSpecimen({ ...specimen, updatedAt: Date.now() });
  const currentArtifacts = getCachedArtifacts();
  const parent = currentArtifacts.find(
    (a) => a.id === normalized.parentArtifactId || a.artifactId === normalized.parentArtifactId
  );

  const existingLoc = getSpecimenFolderForId(normalized.id);
  const artifactFolder =
    (parent ? getArtifactFolderSlug(parent) : null) ||
    existingLoc?.artifactFolder ||
    getArtifactFolderForId(normalized.parentArtifactId) ||
    slugifyFolderName(normalized.artifactName || normalized.parentArtifactId || "artifact", "artifact");
  const specimenFolder =
    (existingLoc && existingLoc.artifactFolder === artifactFolder ? existingLoc.specimenFolder : null) ||
    slugifyFolderName(normalized.medium || normalized.sku || normalized.id, "specimen");

  const specimenJson = buildGitHubSpecimenJson(normalized);

  const imagesPayload = (normalized.images || [])
    .filter((img) => Boolean(img) && img !== "/Logo_NoName.webp")
    .map((img, idx) => {
      if (img.startsWith("data:image/")) {
        return { ref: img, filename: idx === 0 ? "preview" : `angle-${idx + 1}` };
      }
      const original = getOriginalImageFilename(img);
      return { ref: original || img };
    });

  let finalImages = normalized.images;
  let resolvedArtFolder = artifactFolder;
  let resolvedSpecFolder = specimenFolder;

  if (typeof window !== "undefined") {
    try {
      const resp = await fetchWithOwnerAuth(
        "/api/artifacts-repo/specimen",
        {
          method: "POST",
          body: JSON.stringify({
            artifactId: parent?.id || normalized.parentArtifactId,
            artifactFolder,
            specimenFolder,
            specimenJson,
            imagesPayload,
          }),
        },
        { "Content-Type": "application/json" }
      );
      const ct = resp.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await resp.json();
        if (resp.ok) {
          if (data?.artifactFolder) resolvedArtFolder = data.artifactFolder;
          if (data?.specimenFolder) resolvedSpecFolder = data.specimenFolder;
          if (Array.isArray(data?.imageUrls) && data.imageUrls.length > 0) {
            finalImages = data.imageUrls;
            if (Array.isArray(data.images)) {
              data.imageUrls.forEach((url: string, i: number) => {
                if (data.images[i]) registerImageFilename(url, data.images[i]);
              });
            }
          }
          if (data?.github) {
            recordGitHubSyncResult(data.github, `save specimen (${resolvedArtFolder}/${resolvedSpecFolder})`);
          }
        } else {
          recordGitHubSyncResult(
            { enabled: true, committed: false, error: data?.error || `Save failed (HTTP ${resp.status})` },
            `save specimen`
          );
        }
      } else {
        const errMsg =
          resp.status === 413
            ? "Upload exceeds the 4.5MB serverless request limit. Save fewer or smaller images at once."
            : `Server API unavailable (HTTP ${resp.status}).`;
        recordGitHubSyncResult(
          { enabled: resp.status === 413, committed: false, error: errMsg },
          `save specimen`
        );
      }
    } catch (err: any) {
      recordGitHubSyncResult(
        { enabled: true, committed: false, error: err?.message || "Network error saving specimen." },
        `save specimen`
      );
    }
  }

  registerSpecimenFolder(normalized.id, resolvedArtFolder, resolvedSpecFolder);

  const finalSpecimen: Specimen = {
    ...normalized,
    images: finalImages.length > 0 ? finalImages : normalized.images,
    thumbnailImage: finalImages[0] || normalized.thumbnailImage,
  };

  const currentSpecimens = getCachedSpecimens();
  const specIndex = currentSpecimens.findIndex((s) => s.id === finalSpecimen.id);
  const updatedSpecimens =
    specIndex >= 0
      ? [...currentSpecimens.slice(0, specIndex), finalSpecimen, ...currentSpecimens.slice(specIndex + 1)]
      : [...currentSpecimens, finalSpecimen];
  saveSpecimensToCache(updatedSpecimens);
  lastSpecimensFetchTime = Date.now();
  hasLoadedRemoteSpecimens = true;

  // Update parent specimenIds in memory (artifact.json auto-discovers child folders on load)
  if (parent && !parent.specimenIds.includes(finalSpecimen.id)) {
    const updatedArts = currentArtifacts.map((a) =>
      a.id === parent.id ? { ...a, specimenIds: [...a.specimenIds, finalSpecimen.id] } : a
    );
    saveArtifactsToCache(updatedArts);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated"));
  }

  return finalSpecimen;
}

/**
 * Delete a Specimen folder `/src/Artifacts/<artifact>/<specimen>/`
 */
export async function deleteSpecimen(specimenId: string): Promise<void> {
  const spec = getCachedSpecimens().find((s) => s.id === specimenId);
  const loc = getSpecimenFolderForId(specimenId);
  const parentArt = spec
    ? getCachedArtifacts().find(
        (a) => a.id === spec.parentArtifactId || a.artifactId === spec.parentArtifactId
      )
    : undefined;
  const fallbackArtFolder =
    loc?.artifactFolder ||
    (parentArt ? getArtifactFolderSlug(parentArt) : undefined) ||
    (spec?.parentArtifactId ? getArtifactFolderForId(spec.parentArtifactId) : undefined);
  const fallbackSpecFolder =
    loc?.specimenFolder ||
    (spec ? slugifyFolderName(spec.medium || spec.sku || spec.id, "") : undefined);

  if (typeof window !== "undefined") {
    try {
      const resp = await fetchWithOwnerAuth(
        "/api/artifacts-repo/specimen",
        {
          method: "DELETE",
          body: JSON.stringify({
            id: specimenId,
            artifactFolder: fallbackArtFolder,
            specimenFolder: fallbackSpecFolder,
          }),
        },
        { "Content-Type": "application/json" }
      );
      const ct = resp.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await resp.json();
        if (resp.ok && data?.github) {
          recordGitHubSyncResult(data.github, `delete specimen (${data.deletedPath || specimenId})`);
        } else if (!resp.ok) {
          recordGitHubSyncResult(
            { enabled: true, committed: false, error: data?.error || `Delete failed (HTTP ${resp.status})` },
            `delete specimen`
          );
        }
      }
    } catch (err: any) {
      recordGitHubSyncResult(
        { enabled: true, committed: false, error: err?.message || "Network error deleting specimen." },
        `delete specimen`
      );
    }
  }

  const updatedSpecimens = getCachedSpecimens().filter((s) => s.id !== specimenId);
  saveSpecimensToCache(updatedSpecimens);
  lastSpecimensFetchTime = Date.now();
  hasLoadedRemoteSpecimens = true;

  if (spec?.parentArtifactId) {
    const currentArtifacts = getCachedArtifacts();
    const updatedArts = currentArtifacts.map((a) =>
      a.id === spec.parentArtifactId
        ? { ...a, specimenIds: a.specimenIds.filter((id) => id !== specimenId) }
        : a
    );
    saveArtifactsToCache(updatedArts);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated"));
  }
}

/**
 * Toggle Specimen availability (e.g. quick in-stock / sold out toggle)
 */
export async function toggleSpecimenAvailability(specimenId: string, availability: boolean): Promise<void> {
  const spec = getCachedSpecimens().find(s => s.id === specimenId);
  if (!spec) return;

  const updated: Specimen = {
    ...spec,
    availability,
    status: availability ? "available" : "sold_out",
    updatedAt: Date.now()
  };
  await saveSpecimen(updated);
}

/**
 * Calculates complete Artifact Set acquisition pricing:
 * 1. Sums the individual prices of available specimens
 * 2. Applies artifact.setPriceOverride if defined
 * 3. Or applies artifact.setDiscountPercentage (e.g. 10%)
 */
export function calculateArtifactSetPrice(artifact?: Artifact | null, specimens: Specimen[] = []) {
  if (!artifact) {
    return {
      individualTotal: 0,
      setPrice: 0,
      savings: 0,
      hasDiscount: false,
      discountPercent: 0,
      specimenCount: 0,
      availableSpecimens: []
    };
  }

  const safeSpecimens = Array.isArray(specimens) ? specimens : [];
  const availableSpecimens = safeSpecimens.filter(s => s && s.availability !== false && s.status !== "sold_out");
  const individualTotal = availableSpecimens.reduce((sum, s) => sum + (Number(s.price) || 0), 0);

  let setPrice = individualTotal;
  let savings = 0;
  let hasDiscount = false;
  let discountPercent = 0;

  const setPriceOverride = artifact.setPriceOverride;
  const setDiscountPercentage = artifact.setDiscountPercentage ?? artifact.completeSetDiscountPercent;

  if (typeof setPriceOverride === "number" && setPriceOverride > 0) {
    setPrice = setPriceOverride;
    savings = Math.max(0, individualTotal - setPrice);
    hasDiscount = savings > 0;
    discountPercent = individualTotal > 0 ? Math.round((savings / individualTotal) * 100) : 0;
  } else if (typeof setDiscountPercentage === "number" && setDiscountPercentage > 0) {
    discountPercent = setDiscountPercentage;
    savings = Math.round((individualTotal * discountPercent) / 100);
    setPrice = Math.max(0, individualTotal - savings);
    hasDiscount = savings > 0;
  }

  return {
    individualTotal,
    setPrice,
    savings,
    hasDiscount,
    discountPercent,
    specimenCount: availableSpecimens.length,
    availableSpecimens
  };
}

/**
 * Projects a Specimen + its parent Artifact into a backward-compatible Product model
 * so existing legacy views, routes, and checkout continue working without breaking.
 */
export function projectSpecimenToProduct(specimen: Specimen, parentArtifact?: Artifact | null): Product {
  const medConfig = getMediumConfig(specimen.medium);
  return {
    id: specimen.id,
    productId: specimen.sku,
    name: parentArtifact ? `${parentArtifact.name} — ${specimen.medium}` : (specimen.artifactName ? `${specimen.artifactName} — ${specimen.medium}` : specimen.medium),
    description: parentArtifact?.description || "",
    price: specimen.price,
    categoryId: specimen.mediumCategory || medConfig.category,
    sku: specimen.sku,
    images: specimen.images?.length > 0 ? specimen.images : (parentArtifact?.images || [heroImage]),
    thumbnailImage: specimen.thumbnailImage || specimen.images?.[0] || parentArtifact?.thumbnailImage || heroImage,
    parentArtifactId: specimen.parentArtifactId,
    medium: specimen.medium,
    artifactType: specimen.medium,
    artifactClassification: specimen.mediumCategory || medConfig.category,
    artifactTags: parentArtifact?.tags || [],
    inventory: specimen.inventory,
    availability: specimen.availability,
    status: specimen.status,
    collectionName: parentArtifact?.collectionName || "Be Symbolic",
    symbolicTagline: parentArtifact?.symbolicTagline || "",
    inscription: parentArtifact?.inscription || specimen.artifactInscription || "",
    pillar1Represents: parentArtifact?.pillar1Represents || "",
    pillar2WhyChosen: parentArtifact?.pillar2WhyChosen || "",
    pillar3Communicates: parentArtifact?.pillar3Communicates || "",
    pillar4WearerCarries: parentArtifact?.pillar4WearerCarries || "",
    color: specimen.color,
    availableColors: specimen.availableColors,
    availableSizes: specimen.availableSizes,
    material: specimen.material,
    weight: specimen.weight,
    fit: specimen.fit,
    printMethod: specimen.printMethod,
    edition: specimen.edition || "050 SPECIMENS",
    careInstructions: specimen.careInstructions,
    finish: specimen.finish,
    dimensions: specimen.dimensions,
    capacity: specimen.capacity
  };
}

/**
 * Projects an Artifact (with all its child specimens) into a flagship Product model
 */
export function projectArtifactToProduct(artifact: Artifact, specimens: Specimen[]): Product {
  const minPrice = specimens.length > 0 
    ? Math.min(...specimens.map(s => s.price))
    : 4200;
  const comingSoon = isArtifactComingSoon(artifact);

  return {
    id: artifact.id,
    productId: artifact.artifactId,
    name: artifact.name,
    description: artifact.description,
    price: minPrice,
    categoryId: "wear",
    sku: artifact.artifactId,
    images: artifact.images.length > 0 ? artifact.images : [heroImage],
    thumbnailImage: artifact.thumbnailImage || artifact.images[0] || heroImage,
    isArtifactMaster: true,
    specimenIds: artifact.specimenIds,
    specimens: specimens,
    graphic: artifact.graphic,
    collectionName: artifact.collectionName,
    symbolicTagline: artifact.symbolicTagline,
    inscription: artifact.inscription,
    pillar1Represents: artifact.pillar1Represents,
    pillar2WhyChosen: artifact.pillar2WhyChosen,
    pillar3Communicates: artifact.pillar3Communicates,
    pillar4WearerCarries: artifact.pillar4WearerCarries,
    inventory: comingSoon ? 0 : specimens.reduce((sum, s) => sum + s.inventory, 0),
    availability: !comingSoon && artifact.status !== "draft" && specimens.some(s => s.availability),
    isComingSoon: comingSoon || artifact.status === "draft",
    comingSoon,
    status: comingSoon ? "coming-soon" : (artifact.status === "published" ? "available" : artifact.status),
    artifactTags: artifact.tags
  };
}

/**
 * Initialize Artifacts & Specimens strictly from the /src/Artifacts code repository.
 */
export async function initializeAndMigrateArtifacts(): Promise<{
  artifacts: Artifact[];
  specimens: Specimen[];
}> {
  const artifacts = getCodeArtifacts();
  const specimens = getCodeSpecimens();
  saveArtifactsToCache(artifacts);
  saveSpecimensToCache(specimens);
  return { artifacts, specimens };
}


/**
 * Fetch a single Artifact by ID
 */
export async function fetchArtifactById(artifactId: string): Promise<Artifact | null> {
  const all = await fetchArtifacts();
  return all.find(a => a.id === artifactId || a.artifactId === artifactId) || null;
}

/**
 * Fetch specimens belonging to a parent artifact
 */
export async function fetchSpecimensByArtifactId(artifactId: string): Promise<Specimen[]> {
  const [artifacts, all] = await Promise.all([fetchArtifacts(), fetchSpecimens()]);
  const art = artifacts.find(a => a.id === artifactId || a.artifactId === artifactId);
  return all.filter(s =>
    s.parentArtifactId === artifactId ||
    (art ? (s.parentArtifactId === art.id || s.parentArtifactId === art.artifactId || art.specimenIds?.includes(s.id)) : false)
  );
}

/**
 * Fetch all artifacts paired with their specimens
 */
export async function fetchArtifactsWithSpecimens(forceServer: boolean = false): Promise<ArtifactWithSpecimens[]> {
  const artifacts = await fetchArtifacts(forceServer);
  const specimens = await fetchSpecimens(undefined, forceServer);
  
  return artifacts.map(art => ({
    ...art,
    specimens: specimens.filter(s => 
      s.parentArtifactId === art.id || 
      s.parentArtifactId === art.artifactId ||
      art.specimenIds?.includes(s.id)
    )
  }));
}

/**
 * Delete artifact and cascade delete its specimens
 */
export async function deleteArtifactCascade(artifactId: string): Promise<void> {
  return deleteArtifact(artifactId, true);
}

/**
 * Delete specimen and clean up references
 */
export async function deleteSpecimenCascade(specimenId: string, parentArtifactId?: string): Promise<void> {
  return deleteSpecimen(specimenId);
}

/**
 * Converts a Specimen + its parent Artifact into a canonical Product representation for storefront rendering
 */
export function specimenToProduct(specimen: Specimen, parentArtifact?: Artifact): Product {
  const medConfig = getMediumConfig(specimen.medium);
  const categoryId = specimen.mediumCategory || medConfig.category || "wear";
  
  const artifactName = parentArtifact?.name || specimen.artifactName || "ARCHIVAL SPECIMEN";
  const name = `${artifactName} — ${specimen.medium}`;
  
  const images = (Array.isArray(specimen.images) && specimen.images.length > 0)
    ? specimen.images
    : [specimen.thumbnailImage || parentArtifact?.graphic || "/Logo_NoName.webp"];

  const thumbnailImage = specimen.thumbnailImage || images[0] || parentArtifact?.graphic || "/Logo_NoName.webp";

  return {
    id: specimen.id,
    productId: parentArtifact?.artifactId || specimen.sku || `SPEC-${specimen.id.slice(-4)}`,
    name,
    description: parentArtifact?.description || parentArtifact?.shortDescription || `${specimen.medium} formulated for ${artifactName}.`,
    price: typeof specimen.price === "number" ? specimen.price : 2500,
    categoryId,
    sku: specimen.sku,
    images,
    thumbnailImage,
    parentArtifactId: specimen.parentArtifactId || parentArtifact?.id,
    graphic: parentArtifact?.graphic || specimen.artifactGraphic || "/Logo_NoName.webp",
    
    material: specimen.material || medConfig.defaultMaterial || "ARCHIVAL COTTON",
    weight: specimen.weight || "",
    fit: specimen.fit || specimen.type || "STANDARD ATELIER FIT",
    printMethod: specimen.printMethod || "DIRECT HIGH-DENSITY PRINT",
    edition: specimen.edition || "050 SPECIMENS",
    color: specimen.color || "Standard Finish",
    colorHex: specimen.colorHex || "#1C1C1C",
    availableColors: specimen.availableColors || [],
    availableSizes: specimen.availableSizes || medConfig.defaultSizes || ["S", "M", "L", "XL"],
    capacity: specimen.capacity,
    dimensions: specimen.dimensions,
    careInstructions: specimen.careInstructions,
    finish: specimen.finish,
    
    inscription: parentArtifact?.inscription || specimen.artifactInscription,
    pillar1Represents: parentArtifact?.pillar1Represents,
    pillar2WhyChosen: parentArtifact?.pillar2WhyChosen,
    pillar3Communicates: parentArtifact?.pillar3Communicates,
    pillar4WearerCarries: parentArtifact?.pillar4WearerCarries,
    
    statement: parentArtifact?.pillar4WearerCarries,
    representation: parentArtifact?.pillar2WhyChosen,
    wearingCommunicates: parentArtifact?.pillar3Communicates,
    statementMeaning: parentArtifact?.pillar1Represents,
    
    medium: specimen.medium,
    artifactType: specimen.type || specimen.garmentType || "Standard",
    artifactTags: parentArtifact?.tags || [],
    
    inventory: typeof specimen.inventory === "number" ? specimen.inventory : 50,
    availability: specimen.availability !== false && specimen.status !== "sold_out" && parentArtifact?.status !== "draft" && !isArtifactComingSoon(parentArtifact),
    isComingSoon: specimen.status === "draft" || parentArtifact?.status === "draft" || isArtifactComingSoon(parentArtifact),
    status: isArtifactComingSoon(parentArtifact) ? "coming-soon" : specimen.status,
    
    collectionName: parentArtifact?.collectionName || "Be Symbolic",
    symbolicTagline: parentArtifact?.symbolicTagline || parentArtifact?.pillar3Communicates || parentArtifact?.shortDescription
  };
}

/**
 * Converts standalone Artifacts without specimens into Product representations for preview
 */
export function artifactToProduct(artifact: Artifact): Product {
  const images = (Array.isArray(artifact.images) && artifact.images.length > 0)
    ? artifact.images
    : [artifact.graphic || "/Logo_NoName.webp"];
  const comingSoon = isArtifactComingSoon(artifact);

  return {
    id: artifact.id,
    productId: artifact.artifactId,
    name: artifact.name,
    description: artifact.description || artifact.shortDescription,
    price: artifact.setPriceOverride || 0,
    categoryId: "wear",
    sku: artifact.artifactId,
    images,
    thumbnailImage: artifact.thumbnailImage || artifact.graphic || images[0],
    parentArtifactId: artifact.id,
    graphic: artifact.graphic,
    
    material: "COMPLETE ARCHIVE SET",
    edition: "SERIES 01",
    color: "Multi-Medium Archive",
    
    inscription: artifact.inscription,
    pillar1Represents: artifact.pillar1Represents,
    pillar2WhyChosen: artifact.pillar2WhyChosen,
    pillar3Communicates: artifact.pillar3Communicates,
    pillar4WearerCarries: artifact.pillar4WearerCarries,
    
    statement: artifact.pillar4WearerCarries,
    representation: artifact.pillar2WhyChosen,
    wearingCommunicates: artifact.pillar3Communicates,
    statementMeaning: artifact.pillar1Represents,
    
    artifactTags: artifact.tags || [],
    inventory: comingSoon ? 0 : 10,
    availability: artifact.status !== "draft" && !comingSoon,
    isComingSoon: artifact.status === "draft" || comingSoon,
    comingSoon,
    status: comingSoon ? "coming-soon" : (artifact.status === "draft" ? "draft" : "published"),
    
    collectionName: artifact.collectionName || "Be Symbolic",
    symbolicTagline: artifact.symbolicTagline || artifact.pillar3Communicates || artifact.shortDescription
  };
}

/**
 * Convert all artifacts with their specimens to Product list
 */
export function convertArtifactsAndSpecimensToProducts(artifacts: Artifact[], specimens: Specimen[]): Product[] {
  const products: Product[] = [];
  
  for (const artifact of artifacts) {
    const childSpecimens = specimens.filter(s => s.parentArtifactId === artifact.id || artifact.specimenIds?.includes(s.id));
    if (childSpecimens.length > 0) {
      for (const spec of childSpecimens) {
        products.push(specimenToProduct(spec, artifact));
      }
    } else {
      products.push(artifactToProduct(artifact));
    }
  }
  
  return products;
}

