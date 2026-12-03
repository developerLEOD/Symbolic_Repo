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
  collection, 
  doc, 
  getDocs, 
  getDoc, 
  setDoc, 
  deleteDoc, 
  query, 
  where 
} from "firebase/firestore";
import { auth, db } from "./firebase";
import { 
  Artifact, 
  Specimen, 
  ArtifactWithSpecimens, 
  SpecimenMediumConfig, 
  Product,
  ArtifactStatus,
  SpecimenStatus
} from "../types";
import { sanitizeArtifactForFirestore, sanitizeSpecimenForFirestore } from "./imageOptimization";
import { PRESET_SYMBOL_KNOWLEDGE } from "./symbolKnowledge";
import { 
  isFirestoreQuotaExceeded, 
  markFirestoreQuotaExceeded, 
  isQuotaError 
} from "./firestoreCircuitBreaker";
import firebaseConfig from "../../firebase-applet-config.json";
import { getCodeArtifacts, getCodeSpecimens, refreshCodeCatalog } from "./codeArtifactLoader";

export const FIRESTORE_DATABASE_ID = (firebaseConfig as any).firestoreDatabaseId || "ai-studio-thewisdomlounges-09c3c7a7-cb51-4db8-8c7f-e9bf914e0d10";
export const FIRESTORE_PROJECT_ID = firebaseConfig.projectId || "gen-lang-client-0709348781";

export interface ArtifactFetchDiagnostic {
  timestamp: number;
  source: "code_repository" | "firestore_live" | "in_memory_cache" | "local_storage" | "seed_fallback";
  count: number;
  databaseId: string;
  projectId: string;
  isQuotaExceeded: boolean;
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
const heroImage = "/Logo_NoName.jpg";

export const ARTIFACTS_CACHE_KEY = `symbolic_artifacts_${FIRESTORE_DATABASE_ID}`;
export const SPECIMENS_CACHE_KEY = `symbolic_specimens_${FIRESTORE_DATABASE_ID}`;
export const CATALOG_OVERRIDES_KEY = "sym_catalog_overrides_v1";

interface CatalogOverridesState {
  artifactOverrides: Record<string, Artifact>;
  deletedArtifactIds: string[];
  specimenOverrides: Record<string, Specimen>;
  deletedSpecimenIds: string[];
  updatedAt: number;
}

const EMPTY_OVERRIDES: CatalogOverridesState = {
  artifactOverrides: {},
  deletedArtifactIds: [],
  specimenOverrides: {},
  deletedSpecimenIds: [],
  updatedAt: 0,
};

let memoryOverridesCache: CatalogOverridesState | null = null;

function readLocalOverrides(): CatalogOverridesState {
  if (memoryOverridesCache) {
    return memoryOverridesCache;
  }
  if (typeof window === "undefined" || !window.localStorage) return { ...EMPTY_OVERRIDES };
  try {
    const raw = localStorage.getItem(CATALOG_OVERRIDES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const loaded: CatalogOverridesState = {
        artifactOverrides: parsed.artifactOverrides && typeof parsed.artifactOverrides === "object" ? parsed.artifactOverrides : {},
        deletedArtifactIds: Array.isArray(parsed.deletedArtifactIds) ? parsed.deletedArtifactIds : [],
        specimenOverrides: parsed.specimenOverrides && typeof parsed.specimenOverrides === "object" ? parsed.specimenOverrides : {},
        deletedSpecimenIds: Array.isArray(parsed.deletedSpecimenIds) ? parsed.deletedSpecimenIds : [],
        updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
      };
      memoryOverridesCache = loaded;
      return loaded;
    }
  } catch {}
  return { ...EMPTY_OVERRIDES };
}

function writeLocalOverrides(state: CatalogOverridesState) {
  memoryOverridesCache = state;
  if (typeof window === "undefined" || !window.localStorage) return;
  const serialized = JSON.stringify(state);
  try {
    localStorage.setItem(CATALOG_OVERRIDES_KEY, serialized);
  } catch {
    try {
      // Clear large legacy/redundant caches first so authoritative overrides fit
      localStorage.removeItem("sym_products_cache_v2");
      localStorage.removeItem(SPECIMENS_CACHE_KEY);
      localStorage.removeItem(ARTIFACTS_CACHE_KEY);
      localStorage.setItem(CATALOG_OVERRIDES_KEY, serialized);
    } catch {}
  }
}

function stripOversizedDataImagesForSummaryDoc(state: CatalogOverridesState): CatalogOverridesState {
  const cleanRecord = <T extends Record<string, any>>(rec: T): T => {
    const copy: any = { ...rec };
    if (typeof copy.graphic === "string" && copy.graphic.startsWith("data:image/")) {
      delete copy.graphic;
    }
    if (typeof copy.thumbnailImage === "string" && copy.thumbnailImage.startsWith("data:image/")) {
      delete copy.thumbnailImage;
    }
    if (Array.isArray(copy.images)) {
      copy.images = copy.images.filter((img: any) => typeof img === "string" && !img.startsWith("data:image/"));
    }
    copy.__omittedDataImages = true;
    return copy;
  };

  const artifactOverrides: Record<string, Artifact> = {};
  Object.entries(state.artifactOverrides || {}).forEach(([k, v]) => {
    artifactOverrides[k] = cleanRecord(v);
  });

  const specimenOverrides: Record<string, Specimen> = {};
  Object.entries(state.specimenOverrides || {}).forEach(([k, v]) => {
    specimenOverrides[k] = cleanRecord(v);
  });

  return {
    ...state,
    artifactOverrides,
    specimenOverrides,
  };
}

let lastOverridesFetchTime = 0;
let hasLoadedRemoteOverrides = false;
let inFlightOverridesPromise: Promise<CatalogOverridesState> | null = null;

async function fetchCatalogOverrides(forceRemote: boolean = false): Promise<CatalogOverridesState> {
  let best = readLocalOverrides();
  if (typeof window === "undefined") return best;

  const now = Date.now();
  if (!forceRemote && hasLoadedRemoteOverrides && now - lastOverridesFetchTime < ARTIFACTS_TTL_MS) {
    return best;
  }

  if (!forceRemote && inFlightOverridesPromise) {
    return inFlightOverridesPromise;
  }

  const run = async (): Promise<CatalogOverridesState> => {
    let currentBest = readLocalOverrides();

    const tryJsonFetch = async (url: string) => {
      try {
        const resp = await fetch(url, {
          headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
          cache: "no-store",
        });
        const ct = resp.headers.get("content-type") || "";
        if (resp.ok && ct.includes("application/json")) {
          const data = await resp.json();
          const incomingTs = typeof data?.updatedAt === "number" ? data.updatedAt : 0;
          if (data && typeof data === "object" && incomingTs > currentBest.updatedAt) {
            currentBest = {
              artifactOverrides: data.artifactOverrides && typeof data.artifactOverrides === "object" ? data.artifactOverrides : {},
              deletedArtifactIds: Array.isArray(data.deletedArtifactIds) ? data.deletedArtifactIds : [],
              specimenOverrides: data.specimenOverrides && typeof data.specimenOverrides === "object" ? data.specimenOverrides : {},
              deletedSpecimenIds: Array.isArray(data.deletedSpecimenIds) ? data.deletedSpecimenIds : [],
              updatedAt: incomingTs,
            };
          }
        }
      } catch {}
    };

    await tryJsonFetch("/api/artifacts-overrides");
    if (currentBest.updatedAt === 0) {
      await tryJsonFetch("/artifacts-overrides.json");
    }

    if (!isFirestoreQuotaExceeded()) {
      try {
        const snap = await getDoc(doc(db, "settings", "catalog_overrides"));
        if (snap.exists()) {
          const remote = snap.data() as any;
          const remoteTs = typeof remote.updatedAt === "number" ? remote.updatedAt : Date.now();
          if (remoteTs > currentBest.updatedAt) {
            const mergedArtifacts = { ...currentBest.artifactOverrides };
            Object.entries(remote.artifactOverrides || {}).forEach(([k, v]: [string, any]) => {
              if (!v) return;
              const prev = mergedArtifacts[k];
              if (v.__omittedDataImages && prev) {
                mergedArtifacts[k] = {
                  ...prev,
                  ...v,
                  graphic: v.graphic || prev.graphic,
                  thumbnailImage: v.thumbnailImage || prev.thumbnailImage,
                  images: Array.isArray(v.images) && v.images.length > 0 ? v.images : prev.images,
                };
              } else {
                mergedArtifacts[k] = v;
              }
            });

            const mergedSpecimens = { ...currentBest.specimenOverrides };
            Object.entries(remote.specimenOverrides || {}).forEach(([k, v]: [string, any]) => {
              if (!v) return;
              const prev = mergedSpecimens[k];
              if (v.__omittedDataImages && prev) {
                mergedSpecimens[k] = {
                  ...prev,
                  ...v,
                  thumbnailImage: v.thumbnailImage || prev.thumbnailImage,
                  images: Array.isArray(v.images) && v.images.length > 0 ? v.images : prev.images,
                };
              } else {
                mergedSpecimens[k] = v;
              }
            });

            currentBest = {
              artifactOverrides: mergedArtifacts,
              deletedArtifactIds: Array.isArray(remote.deletedArtifactIds) ? remote.deletedArtifactIds : currentBest.deletedArtifactIds,
              specimenOverrides: mergedSpecimens,
              deletedSpecimenIds: Array.isArray(remote.deletedSpecimenIds) ? remote.deletedSpecimenIds : currentBest.deletedSpecimenIds,
              updatedAt: remoteTs,
            };
          }
        }
      } catch (err) {
        if (isQuotaError(err)) markFirestoreQuotaExceeded();
      }
    }

    writeLocalOverrides(currentBest);
    lastOverridesFetchTime = Date.now();
    hasLoadedRemoteOverrides = true;
    return currentBest;
  };

  inFlightOverridesPromise = run().finally(() => {
    inFlightOverridesPromise = null;
  });

  return inFlightOverridesPromise;
}

async function saveCatalogOverrides(
  updater: (prev: CatalogOverridesState) => CatalogOverridesState,
  syncDeletionTombstonesToFirestore: boolean = false
): Promise<CatalogOverridesState> {
  const prev = readLocalOverrides();
  const next = updater({
    artifactOverrides: { ...prev.artifactOverrides },
    deletedArtifactIds: [...prev.deletedArtifactIds],
    specimenOverrides: { ...prev.specimenOverrides },
    deletedSpecimenIds: [...prev.deletedSpecimenIds],
    updatedAt: prev.updatedAt,
  });
  next.updatedAt = Date.now();
  writeLocalOverrides(next);
  lastOverridesFetchTime = next.updatedAt;
  hasLoadedRemoteOverrides = true;

  if (typeof window !== "undefined") {
    try {
      await fetch("/api/artifacts-overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
    } catch {}
  }

  // Only sync lightweight deletion tombstones to settings/catalog_overrides so deletes propagate cross-browser
  // without duplicating full image-heavy documents that already live in /artifacts/{id} and /specimens/{id}.
  if (syncDeletionTombstonesToFirestore && !isFirestoreQuotaExceeded() && auth.currentUser) {
    try {
      await setDoc(
        doc(db, "settings", "catalog_overrides"),
        {
          deletedArtifactIds: next.deletedArtifactIds,
          deletedSpecimenIds: next.deletedSpecimenIds,
          updatedAt: next.updatedAt,
        },
        { merge: true }
      );
    } catch (err) {
      if (isQuotaError(err)) markFirestoreQuotaExceeded();
    }
  }

  return next;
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
    graphic: "/Logo_NoName.jpg",
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    graphic: "/Logo_NoName.jpg",
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    graphic: "/Logo_NoName.jpg",
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
    artifactGraphic: "/Logo_NoName.jpg",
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
    images: ["/Logo_NoName.jpg"],
    thumbnailImage: "/Logo_NoName.jpg",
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
  const deletedSet = new Set(readLocalOverrides().deletedArtifactIds);
  if (memoryArtifacts !== null) {
    return memoryArtifacts.filter((a) => !deletedSet.has(a.id));
  }
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const saved = localStorage.getItem(ARTIFACTS_CACHE_KEY);
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter((a: Artifact) => !deletedSet.has(a.id));
          memoryArtifacts = filtered;
          return filtered;
        }
      }
    } catch {}
  }
  const codeArts = getCodeArtifacts().filter((a) => !deletedSet.has(a.id));
  if (codeArts && codeArts.length > 0) {
    return codeArts;
  }
  return SEED_ARTIFACTS.filter((a) => !deletedSet.has(a.id));
}

export function getCachedSpecimens(): Specimen[] {
  const deletedSet = new Set(readLocalOverrides().deletedSpecimenIds);
  if (memorySpecimens !== null) {
    return memorySpecimens.filter((s) => !deletedSet.has(s.id));
  }
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const saved = localStorage.getItem(SPECIMENS_CACHE_KEY);
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter((s: Specimen) => !deletedSet.has(s.id));
          memorySpecimens = filtered;
          return filtered;
        }
      }
    } catch {}
  }
  const codeSpecs = getCodeSpecimens().filter((s) => !deletedSet.has(s.id));
  if (codeSpecs && codeSpecs.length > 0) {
    return codeSpecs;
  }
  return SEED_SPECIMENS.filter((s) => !deletedSet.has(s.id));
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
 * Clean undefined values before writing to Firestore
 */
function cleanUndefined(obj: any): any {
  if (Array.isArray(obj)) {
    return obj.map(cleanUndefined);
  }
  if (obj !== null && typeof obj === "object") {
    return Object.entries(obj).reduce((acc: any, [key, value]) => {
      if (value !== undefined) {
        acc[key] = cleanUndefined(value);
      }
      return acc;
    }, {});
  }
  return obj;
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

  return {
    id: art.id || `art_${Date.now()}`,
    artifactId: art.artifactId || art.id || "SYM-ART",
    name: art.name || "UNTITLED ARTIFACT",
    shortDescription: art.shortDescription || art.description?.slice(0, 120) || "",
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
    collectionName: art.collectionName || "Be Symbolic",
    tags: Array.isArray(art.tags) ? art.tags : [],
    releaseInfo: art.releaseInfo || "",
    internalNotes: art.internalNotes || "",
    status: comingSoonFlag && statusVal !== "published" && statusVal !== "active" ? "coming_soon" : statusVal,
    isComingSoon: comingSoonFlag && statusVal !== "published" && statusVal !== "active",
    comingSoon: comingSoonFlag && statusVal !== "published" && statusVal !== "active",
    launchDate: art.launchDate || "",
    launchAnnouncement: art.launchAnnouncement || "",
    specimenIds: Array.isArray(art.specimenIds) ? art.specimenIds : [],
    setPriceOverride: typeof art.setPriceOverride === "number" ? art.setPriceOverride : null,
    setDiscountPercentage: typeof art.setDiscountPercentage === "number" ? art.setDiscountPercentage : 10,
    completeSetDiscountPercent: typeof art.completeSetDiscountPercent === "number" ? art.completeSetDiscountPercent : (typeof art.setDiscountPercentage === "number" ? art.setDiscountPercentage : 10),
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
    type: spec.type || spec.garmentType || medConfig.defaultGarmentTypes?.[0] || "Standard",
    garmentType: spec.garmentType || spec.type || medConfig.defaultGarmentTypes?.[0] || "Standard",
    sku: spec.sku || `SYM-${Date.now()}`,
    price: typeof spec.price === "number" ? spec.price : (medConfig.defaultPrice || 2500),
    inventory: typeof spec.inventory === "number" ? spec.inventory : 50,
    availability: spec.availability !== false,
    status: (spec.status as SpecimenStatus) || (spec.inventory <= 0 ? "sold_out" : "available"),
    images: Array.isArray(spec.images) && spec.images.length > 0 ? spec.images : [heroImage],
    thumbnailImage: spec.thumbnailImage || spec.images?.[0] || heroImage,
    color: spec.color || "Standard Finish",
    colorHex: spec.colorHex || "#1C1C1C",
    availableColors: spec.availableColors || [],
    availableSizes: spec.availableSizes || medConfig.defaultSizes || ["S", "M", "L", "XL"],
    material: spec.material || "",
    weight: spec.weight || "",
    fit: spec.fit || "",
    printMethod: spec.printMethod || "",
    edition: spec.edition || "050 SPECIMENS",
    careInstructions: spec.careInstructions || "",
    finish: spec.finish || "",
    dimensions: spec.dimensions || "",
    capacity: spec.capacity || "",
    createdAt: spec.createdAt || Date.now(),
    updatedAt: spec.updatedAt || Date.now()
  };
}

/**
 * Fetch all Artifacts directly from the Code Repository (/src/Artifacts)
 * Loads instant code-defined artifacts and merges any local storage customisations.
 * Pass forceServer = true to re-parse the code catalog.
 */
export async function fetchArtifacts(forceServer: boolean = false): Promise<Artifact[]> {
  const startTime = performance.now();
  const now = Date.now();

  if (!forceServer && memoryArtifacts !== null && hasLoadedRemoteArtifacts && now - lastArtifactsFetchTime < ARTIFACTS_TTL_MS) {
    return memoryArtifacts;
  }

  if (!forceServer && inFlightArtifactsPromise) {
    return inFlightArtifactsPromise;
  }

  const run = async (): Promise<Artifact[]> => {
    if (forceServer) {
      refreshCodeCatalog();
    }

    // 1. Primary source: Code repository (/src/Artifacts/)
    const codeList = getCodeArtifacts();
    const overrides = await fetchCatalogOverrides(forceServer);
    const deletedSet = new Set(overrides.deletedArtifactIds);

    const overrideMap = new Map<string, Artifact>();

    // Helper to merge candidate artifact records by newest updatedAt while preserving valid images
    const mergeCandidate = (candidate: any) => {
      if (!candidate || !candidate.id) return;
      if (deletedSet.has(candidate.id)) return;
      const prev = overrideMap.get(candidate.id);
      const prevTs = prev?.updatedAt || 0;
      const nextTs = candidate.updatedAt || 0;
      if (!prev) {
        overrideMap.set(candidate.id, candidate);
        return;
      }
      if (nextTs >= prevTs) {
        const hasNextImages = Array.isArray(candidate.images) && candidate.images.some((i: string) => i && i !== heroImage);
        overrideMap.set(candidate.id, {
          ...prev,
          ...candidate,
          graphic: candidate.graphic || prev.graphic,
          thumbnailImage: candidate.thumbnailImage || prev.thumbnailImage,
          images: hasNextImages ? candidate.images : prev.images,
        });
      } else if (!prev.images?.length && Array.isArray(candidate.images) && candidate.images.length > 0) {
        overrideMap.set(candidate.id, {
          ...prev,
          graphic: prev.graphic || candidate.graphic,
          thumbnailImage: prev.thumbnailImage || candidate.thumbnailImage,
          images: candidate.images,
        });
      }
    };

    // Seed from in-memory / localStorage cache
    if (memoryArtifacts && memoryArtifacts.length > 0) {
      memoryArtifacts.forEach(mergeCandidate);
    }
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        const saved = localStorage.getItem(ARTIFACTS_CACHE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) parsed.forEach(mergeCandidate);
        }
      } catch {}
    }

    // Query Firestore artifacts collection once per TTL window (or when forced)
    if (!isFirestoreQuotaExceeded()) {
      try {
        const snap = await getDocs(collection(db, "artifacts"));
        snap.forEach((docSnap) => {
          mergeCandidate({ id: docSnap.id, ...docSnap.data() });
        });
        hasLoadedRemoteArtifacts = true;
      } catch (err) {
        if (isQuotaError(err)) markFirestoreQuotaExceeded();
      }
    }

    // Merge catalog_overrides JSON / memory overrides
    Object.values(overrides.artifactOverrides || {}).forEach(mergeCandidate);

    const codeIds = new Set(codeList.map((a) => a.id));
    const mergedCode = codeList
      .filter((c) => !deletedSet.has(c.id))
      .map((c) => {
        const ov = overrideMap.get(c.id);
        if (!ov) return c;
        return normalizeArtifact({
          ...c,
          ...ov,
          graphic: ov.graphic || c.graphic,
          images: ov.images?.length ? ov.images : c.images,
        });
      });

    const extraAdded: Artifact[] = [];
    overrideMap.forEach((ov, id) => {
      if (!codeIds.has(id) && !deletedSet.has(id)) {
        extraAdded.push(normalizeArtifact(ov));
      }
    });

    const artifacts = [...mergedCode, ...extraAdded];
    artifacts.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    saveArtifactsToCache(artifacts);
    lastArtifactsFetchTime = Date.now();
    hasLoadedRemoteArtifacts = true;

    const durationMs = Math.round(performance.now() - startTime);
    const diag: ArtifactFetchDiagnostic = {
      timestamp: lastArtifactsFetchTime,
      source: "code_repository",
      count: artifacts.length,
      databaseId: FIRESTORE_DATABASE_ID,
      projectId: FIRESTORE_PROJECT_ID,
      isQuotaExceeded: isFirestoreQuotaExceeded(),
      docIds: artifacts.map(a => a.id),
      docNames: artifacts.map(a => a.name),
      durationMs,
      artifacts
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
 * Fetch all Specimens directly from the Code Repository (/src/Artifacts),
 * Firestore (`specimens` collection), local overrides, and localStorage/memory caches.
 */
export async function fetchSpecimens(parentArtifactId?: string, forceServer: boolean = false): Promise<Specimen[]> {
  const now = Date.now();

  if (!forceServer && memorySpecimens !== null && hasLoadedRemoteSpecimens && now - lastSpecimensFetchTime < ARTIFACTS_TTL_MS) {
    return parentArtifactId
      ? memorySpecimens.filter((s) => s.parentArtifactId === parentArtifactId)
      : memorySpecimens;
  }

  const resolveAll = async (): Promise<Specimen[]> => {
    if (!forceServer && inFlightSpecimensPromise) {
      return inFlightSpecimensPromise;
    }

    const run = async (): Promise<Specimen[]> => {
      if (forceServer) {
        refreshCodeCatalog();
      }

      const allCodeSpecs = getCodeSpecimens();
      const overrides = await fetchCatalogOverrides(forceServer);
      const deletedSet = new Set(overrides.deletedSpecimenIds);
      const deletedArts = new Set(overrides.deletedArtifactIds);

      const overrideMap = new Map<string, Specimen>();

      const mergeSpecimenCandidate = (candidate: any) => {
        if (!candidate || !candidate.id) return;
        if (deletedSet.has(candidate.id) || deletedArts.has(candidate.parentArtifactId)) return;
        const prev = overrideMap.get(candidate.id);
        const prevTs = prev?.updatedAt || 0;
        const nextTs = candidate.updatedAt || 0;
        if (!prev) {
          overrideMap.set(candidate.id, candidate);
          return;
        }
        if (nextTs >= prevTs) {
          const hasNextImages = Array.isArray(candidate.images) && candidate.images.some((i: string) => i && i !== heroImage);
          overrideMap.set(candidate.id, {
            ...prev,
            ...candidate,
            thumbnailImage: candidate.thumbnailImage || prev.thumbnailImage,
            images: hasNextImages ? candidate.images : prev.images,
          });
        } else if ((!prev.images || prev.images.length === 0) && Array.isArray(candidate.images) && candidate.images.length > 0) {
          overrideMap.set(candidate.id, {
            ...prev,
            thumbnailImage: prev.thumbnailImage || candidate.thumbnailImage,
            images: candidate.images,
          });
        }
      };

      if (memorySpecimens && memorySpecimens.length > 0) {
        memorySpecimens.forEach(mergeSpecimenCandidate);
      }
      if (typeof window !== "undefined" && window.localStorage) {
        try {
          const saved = localStorage.getItem(SPECIMENS_CACHE_KEY);
          if (saved) {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed)) parsed.forEach(mergeSpecimenCandidate);
          }
        } catch {}
      }

      // Query Firestore specimens collection once per TTL window (or when forced)
      if (!isFirestoreQuotaExceeded()) {
        try {
          const snap = await getDocs(collection(db, "specimens"));
          snap.forEach((docSnap) => {
            mergeSpecimenCandidate({ id: docSnap.id, ...docSnap.data() });
          });
          hasLoadedRemoteSpecimens = true;
        } catch (err) {
          if (isQuotaError(err)) markFirestoreQuotaExceeded();
        }
      }

      Object.values(overrides.specimenOverrides || {}).forEach(mergeSpecimenCandidate);

      const codeIds = new Set(allCodeSpecs.map((s) => s.id));
      const mergedCode = allCodeSpecs
        .filter((c) => !deletedSet.has(c.id) && !deletedArts.has(c.parentArtifactId))
        .map((c) => {
          const ov = overrideMap.get(c.id);
          if (!ov) return c;
          return normalizeSpecimen({
            ...c,
            ...ov,
            images: ov.images?.length ? ov.images : c.images,
          });
        });

      const extraAdded: Specimen[] = [];
      overrideMap.forEach((ov, id) => {
        if (!codeIds.has(id) && !deletedSet.has(id) && !deletedArts.has(ov.parentArtifactId)) {
          extraAdded.push(normalizeSpecimen(ov));
        }
      });

      const allSpecimens = [...mergedCode, ...extraAdded];
      saveSpecimensToCache(allSpecimens);
      lastSpecimensFetchTime = Date.now();
      hasLoadedRemoteSpecimens = true;
      return allSpecimens;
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

  const artifact = artifacts.find(a => a.id === artifactId || a.artifactId === artifactId);
  if (!artifact) return null;

  const childSpecimens = allSpecimens.filter(s => 
    s.parentArtifactId === artifact.id || 
    s.parentArtifactId === artifact.artifactId ||
    artifact.specimenIds?.includes(s.id)
  );

  return {
    ...artifact,
    specimens: childSpecimens
  };
}

/**
 * Save an Artifact to Firestore and update cache
 */
export async function saveArtifact(artifact: Artifact, suppressEvent: boolean = false): Promise<Artifact> {
  const rawCopy: any = { ...artifact };
  delete rawCopy.specimens;
  const normalized = normalizeArtifact({ ...rawCopy, updatedAt: Date.now() });
  const sanitized = await sanitizeArtifactForFirestore(normalized);

  await saveCatalogOverrides((prev) => ({
    ...prev,
    deletedArtifactIds: prev.deletedArtifactIds.filter(
      (id) => id !== sanitized.id
    ),
    artifactOverrides: {
      ...prev.artifactOverrides,
      [sanitized.id]: sanitized,
    },
  }));

  // Update in-memory and local storage immediately for responsive UI
  const current = getCachedArtifacts();
  const index = current.findIndex(a => a.id === sanitized.id);
  const updated = index >= 0
    ? [...current.slice(0, index), sanitized, ...current.slice(index + 1)]
    : [...current, sanitized];
  saveArtifactsToCache(updated);
  lastArtifactsFetchTime = Date.now();
  hasLoadedRemoteArtifacts = true;

  // If quota is exceeded, skip remote Firestore write
  if (!isFirestoreQuotaExceeded() && auth.currentUser) {
    try {
      const cleaned = cleanUndefined(sanitized);
      await setDoc(doc(db, "artifacts", sanitized.id), cleaned, { merge: true });
    } catch (err) {
      if (isQuotaError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn("Firestore artifact write skipped/fallback:", err);
      }
    }
  }

  if (!suppressEvent && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated", { detail: updated }));
  }

  return sanitized;
}

/**
 * Delete an Artifact and optionally cascade delete its child Specimens
 */
export async function deleteArtifact(artifactId: string, cascadeDeleteSpecimens = true): Promise<void> {
  const currentArts = getCachedArtifacts();
  const targetArt = currentArts.find((a) => a.id === artifactId || a.artifactId === artifactId);
  const uniqueIdToDelete = targetArt?.id || artifactId;
  const idsToDelete = [uniqueIdToDelete];

  const allSpecs = getCachedSpecimens();
  const childSpecIds = cascadeDeleteSpecimens
    ? allSpecs
        .filter((s) => s.parentArtifactId === uniqueIdToDelete || s.parentArtifactId === targetArt?.artifactId || targetArt?.specimenIds?.includes(s.id))
        .map((s) => s.id)
    : [];

  await saveCatalogOverrides((prev) => {
    const nextArtOverrides = { ...prev.artifactOverrides };
    idsToDelete.forEach((id) => delete nextArtOverrides[id]);
    const nextSpecOverrides = { ...prev.specimenOverrides };
    childSpecIds.forEach((sid) => delete nextSpecOverrides[sid]);
    return {
      ...prev,
      artifactOverrides: nextArtOverrides,
      deletedArtifactIds: Array.from(new Set([...prev.deletedArtifactIds, ...idsToDelete])),
      specimenOverrides: nextSpecOverrides,
      deletedSpecimenIds: Array.from(new Set([...prev.deletedSpecimenIds, ...childSpecIds])),
    };
  }, true);

  const updatedArtifacts = currentArts.filter((a) => !idsToDelete.includes(a.id));
  saveArtifactsToCache(updatedArtifacts);
  lastArtifactsFetchTime = Date.now();
  hasLoadedRemoteArtifacts = true;

  if (cascadeDeleteSpecimens) {
    const updatedSpecimens = allSpecs.filter((s) => !childSpecIds.includes(s.id) && !idsToDelete.includes(s.parentArtifactId));
    saveSpecimensToCache(updatedSpecimens);
    lastSpecimensFetchTime = Date.now();
    hasLoadedRemoteSpecimens = true;
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated", { detail: updatedArtifacts }));
  }

  if (auth.currentUser && !isFirestoreQuotaExceeded()) {
    try {
      await deleteDoc(doc(db, "artifacts", uniqueIdToDelete));
      for (const sid of childSpecIds) {
        await deleteDoc(doc(db, "specimens", sid)).catch(() => {});
      }
    } catch (err) {
      if (isQuotaError(err)) markFirestoreQuotaExceeded();
    }
  }
}

/**
 * Save a Specimen to overrides JSON, local cache, and Firestore
 */
export async function saveSpecimen(specimen: Specimen): Promise<Specimen> {
  const normalized = normalizeSpecimen({ ...specimen, updatedAt: Date.now() });
  const sanitized = await sanitizeSpecimenForFirestore(normalized);

  await saveCatalogOverrides((prev) => ({
    ...prev,
    deletedSpecimenIds: prev.deletedSpecimenIds.filter((id) => id !== sanitized.id),
    specimenOverrides: {
      ...prev.specimenOverrides,
      [sanitized.id]: sanitized,
    },
  }));

  // Update specimen cache immediately for responsive UI
  const currentSpecimens = getCachedSpecimens();
  const specIndex = currentSpecimens.findIndex(s => s.id === sanitized.id);
  const updatedSpecimens = specIndex >= 0
    ? [...currentSpecimens.slice(0, specIndex), sanitized, ...currentSpecimens.slice(specIndex + 1)]
    : [...currentSpecimens, sanitized];
  saveSpecimensToCache(updatedSpecimens);
  lastSpecimensFetchTime = Date.now();
  hasLoadedRemoteSpecimens = true;

  // Update parent Artifact's specimenIds list if not present (suppress duplicate event)
  if (sanitized.parentArtifactId) {
    const currentArtifacts = getCachedArtifacts();
    const parent = currentArtifacts.find(a => a.id === sanitized.parentArtifactId || a.artifactId === sanitized.parentArtifactId);
    if (parent && !parent.specimenIds.includes(sanitized.id)) {
      const updatedParent: Artifact = {
        ...parent,
        specimenIds: [...parent.specimenIds, sanitized.id],
        updatedAt: Date.now()
      };
      await saveArtifact(updatedParent, true);
    }
  }

  if (!isFirestoreQuotaExceeded() && auth.currentUser) {
    try {
      const cleaned = cleanUndefined(sanitized);
      await setDoc(doc(db, "specimens", sanitized.id), cleaned, { merge: true });
    } catch (err) {
      if (isQuotaError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn("Firestore specimen write skipped/fallback:", err);
      }
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated"));
  }

  return sanitized;
}

/**
 * Delete a Specimen from overrides JSON, local cache, and Firestore
 */
export async function deleteSpecimen(specimenId: string): Promise<void> {
  const spec = getCachedSpecimens().find(s => s.id === specimenId);

  await saveCatalogOverrides((prev) => {
    const nextSpecOverrides = { ...prev.specimenOverrides };
    delete nextSpecOverrides[specimenId];
    return {
      ...prev,
      specimenOverrides: nextSpecOverrides,
      deletedSpecimenIds: Array.from(new Set([...prev.deletedSpecimenIds, specimenId])),
    };
  }, true);

  const updatedSpecimens = getCachedSpecimens().filter(s => s.id !== specimenId);
  saveSpecimensToCache(updatedSpecimens);
  lastSpecimensFetchTime = Date.now();
  hasLoadedRemoteSpecimens = true;

  // Remove from parent artifact's specimenIds
  if (spec?.parentArtifactId) {
    const currentArtifacts = getCachedArtifacts();
    const parent = currentArtifacts.find(a => a.id === spec.parentArtifactId);
    if (parent && parent.specimenIds.includes(specimenId)) {
      const updatedParent: Artifact = {
        ...parent,
        specimenIds: parent.specimenIds.filter(id => id !== specimenId),
        updatedAt: Date.now()
      };
      await saveArtifact(updatedParent);
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated"));
  }

  if (auth.currentUser && !isFirestoreQuotaExceeded()) {
    try {
      await deleteDoc(doc(db, "specimens", specimenId));
    } catch (err) {
      if (isQuotaError(err)) markFirestoreQuotaExceeded();
    }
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
 * Automatic Migration & Initialization:
 * 1. Checks if Firestore has artifacts.
 * 2. If empty, seeds the canonical artifacts & specimens (including SUMUD, STATUS: RESISTING, etc.).
 * 3. Scans any legacy products and converts them into artifacts & specimens.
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
    : [specimen.thumbnailImage || parentArtifact?.graphic || "/Logo_NoName.jpg"];

  const thumbnailImage = specimen.thumbnailImage || images[0] || parentArtifact?.graphic || "/Logo_NoName.jpg";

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
    graphic: parentArtifact?.graphic || specimen.artifactGraphic || "/Logo_NoName.jpg",
    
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
    : [artifact.graphic || "/Logo_NoName.jpg"];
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

