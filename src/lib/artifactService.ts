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
  getDocsFromServer,
  getDoc, 
  setDoc,
  updateDoc,
  deleteDoc, 
  arrayUnion,
  arrayRemove,
  query, 
  where 
} from "firebase/firestore";
import { db } from "./firebase";
import { handleFirestoreError, OperationType } from "./firestoreErrors";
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
  source: "code_repository" | "firestore_live" | "in_memory_cache" | "seed_fallback";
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

let lastArtifactsFetchTime = 0;
let lastSpecimensFetchTime = 0;
const ARTIFACTS_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL in-memory cache

// Configurable & extensible specimen mediums
export const CANONICAL_SPECIMEN_MEDIUMS: SpecimenMediumConfig[] = [
  {
    id: "t-shirt",
    name: "T-Shirt",
    category: "wear",
    description: "Heavyweight Boxy Drop-Shoulder combed jersey armor.",
    defaultGarmentTypes: ["Drop Shoulder", "Oversized Fit", "Regular Boxy Cut"],
    defaultSizes: ["S", "M", "L", "XL", "2XL"],
    defaultPrice: 4200
  },
  {
    id: "hoodie",
    name: "Hoodie",
    category: "wear",
    description: "Dense 450 GSM double-faced French Terry pullover with crossover hood.",
    defaultGarmentTypes: ["Heavyweight 450 GSM", "Double-Faced Fleece"],
    defaultSizes: ["S", "M", "L", "XL"],
    defaultPrice: 7500
  },
  {
    id: "full-sleeve",
    name: "Full Sleeve",
    category: "wear",
    description: "320 GSM interlock thermal long-sleeve with rib-knit cuffs.",
    defaultGarmentTypes: ["Boxy Ribbed Cuff", "Relaxed Crewneck"],
    defaultSizes: ["S", "M", "L", "XL"],
    defaultPrice: 5000
  },
  {
    id: "p-cap",
    name: "P-Cap",
    category: "headwear",
    description: "Structured 6-panel brushed cotton twill with tonal embroidery & brass clasp.",
    defaultGarmentTypes: ["Structured 6-Panel", "Unstructured Low-Profile"],
    defaultSizes: ["One Size // Adjustable Brass Clasp"],
    defaultPrice: 2500
  },
  {
    id: "mug",
    name: "Mug",
    category: "vessels",
    description: "380ml dense high-fired artisan stoneware with debossed insignia.",
    defaultGarmentTypes: ["Dense Artisan Stoneware", "Matte Ceramic Studio Cup"],
    defaultSizes: ["380ml / 13oz"],
    defaultPrice: 1800
  },
  {
    id: "tote-bag",
    name: "Tote Bag",
    category: "carry",
    description: "18 oz heavy industrial cotton canvas utility field carrier.",
    defaultGarmentTypes: ["18oz Heavy Cotton Canvas", "Structured Field Carrier"],
    defaultSizes: ["Standard Utility // 42cm x 38cm"],
    defaultPrice: 3200
  }
];

export function getMediumConfig(mediumName: string): SpecimenMediumConfig {
  const normalized = (mediumName || "").toLowerCase().trim().replace(/\s+/g, "-");
  const found = CANONICAL_SPECIMEN_MEDIUMS.find(m => 
    m.id === normalized || 
    m.name.toLowerCase() === (mediumName || "").toLowerCase() ||
    (mediumName || "").toLowerCase().includes(m.name.toLowerCase())
  );
  if (found) return found;

  return {
    id: normalized || "custom-medium",
    name: mediumName || "Custom Medium",
    category: "wear",
    defaultSizes: ["One Size"],
    defaultPrice: 2000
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

// In-memory session state only (never read from or written to localStorage)
let memoryArtifacts: Artifact[] | null = null;
let memorySpecimens: Specimen[] | null = null;
let inFlightArtifactsFetch: Promise<Artifact[]> | null = null;
let inFlightSpecimensFetch: Promise<Specimen[]> | null = null;

function purgeLegacyLocalArtifactCache(): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(ARTIFACTS_CACHE_KEY);
    window.localStorage.removeItem(SPECIMENS_CACHE_KEY);
    window.localStorage.removeItem(`sym_products_${FIRESTORE_DATABASE_ID}`);
    window.localStorage.removeItem("sym_products_cache_v2");
  } catch {}
}

purgeLegacyLocalArtifactCache();

export function getCachedArtifacts(): Artifact[] {
  if (memoryArtifacts !== null && memoryArtifacts.length > 0) return memoryArtifacts;
  const codeArts = getCodeArtifacts();
  if (codeArts && codeArts.length > 0) {
    return codeArts;
  }
  return [];
}

export function getCachedSpecimens(): Specimen[] {
  if (memorySpecimens !== null && memorySpecimens.length > 0) return memorySpecimens;
  const codeSpecs = getCodeSpecimens();
  if (codeSpecs && codeSpecs.length > 0) {
    return codeSpecs;
  }
  return [];
}

export function saveArtifactsToCache(artifacts: Artifact[]) {
  memoryArtifacts = Array.isArray(artifacts) ? artifacts : [];
  purgeLegacyLocalArtifactCache();
}

export function saveSpecimensToCache(specimens: Specimen[]) {
  memorySpecimens = Array.isArray(specimens) ? specimens : [];
  purgeLegacyLocalArtifactCache();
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

export interface ArtifactVisibilityTag {
  label: string;
  badgeClass: string;
}

/**
 * Returns a status badge tag for non-public / pre-launch / studio-only artifacts
 * (e.g., DRAFT, ARCHIVED, COMING SOON, etc.) to display in the top corner for studio owners.
 */
export function getArtifactVisibilityTag(
  entity: Partial<Artifact> | Partial<Product> | null | undefined
): ArtifactVisibilityTag | null {
  if (!entity) return null;
  const st = String((entity as any).status || "").toLowerCase().trim();

  if (st === "draft") {
    return {
      label: "DRAFT",
      badgeClass: "bg-amber-400 text-black border-brand-text",
    };
  }
  if (st === "archived") {
    return {
      label: "ARCHIVED",
      badgeClass: "bg-neutral-900 text-white border-brand-text",
    };
  }
  if (isArtifactComingSoon(entity)) {
    return {
      label: "COMING SOON",
      badgeClass: "bg-[#ff4500] text-white border-brand-text",
    };
  }
  if (st && st !== "published" && st !== "active" && st !== "available") {
    return {
      label: st.toUpperCase().replace(/[_-]+/g, " "),
      badgeClass: "bg-indigo-600 text-white border-brand-text",
    };
  }

  return null;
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

  return `ARTIFACT ${String(seqNum).padStart(3, "0")}`;
}

/**
 * Normalizes an Artifact record
 */
export function normalizeArtifact(rawArt: any): Artifact {
  const art = rawArt && typeof rawArt === "object" ? rawArt : {};
  const rawStatusStr = typeof art.status === "string" ? art.status.toLowerCase().trim() : "";
  const resolvedStatus: ArtifactStatus =
    rawStatusStr === "coming-soon" || rawStatusStr === "coming_soon"
      ? "coming_soon"
      : rawStatusStr === "draft" || rawStatusStr === "archived" || rawStatusStr === "published"
        ? (rawStatusStr as ArtifactStatus)
        : rawStatusStr === "active" || rawStatusStr === "available"
          ? "published"
          : (art.isComingSoon || art.comingSoon ? "coming_soon" : "published");
  const comingSoonFlag = resolvedStatus === "coming_soon";

  return {
    id: art.id || `art_${Date.now()}`,
    artifactId: art.artifactId || art.id || "SYM-ART",
    name: (comingSoonFlag || resolvedStatus === "draft" || resolvedStatus === "archived") && !art.name
      ? ""
      : (art.name || "UNTITLED ARTIFACT"),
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
    collectionName: comingSoonFlag && !art.collectionName ? "" : (art.collectionName || "Be Symbolic"),
    tags: Array.isArray(art.tags) ? art.tags : [],
    releaseInfo: art.releaseInfo || "",
    internalNotes: art.internalNotes || "",
    status: resolvedStatus,
    isComingSoon: comingSoonFlag,
    comingSoon: comingSoonFlag,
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
    images: Array.isArray(spec.images) && spec.images.length > 0 ? spec.images.filter(Boolean) : [],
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

function isPermissionDeniedError(err: any): boolean {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "");
  return code === "permission-denied" || msg.includes("Missing or insufficient permissions");
}

function normalizeMediumKey(medium?: string): string {
  const raw = (medium || "").toLowerCase().trim().replace(/[\s_]+/g, "-");
  if (!raw) return "custom";
  if (raw === "tee" || raw === "tshirt" || raw === "t-shirt" || raw === "t-shirts") return "t-shirt";
  if (raw === "cap" || raw === "caps" || raw === "p-cap" || raw === "p-caps" || raw === "hat") return "p-cap";
  if (raw === "full-sleeve" || raw === "full-sleeves" || raw === "long-sleeve" || raw === "longsleeve") return "full-sleeve";
  if (raw === "hoodie" || raw === "hoodies") return "hoodie";
  if (raw === "tote" || raw === "tote-bag" || raw === "totebag") return "tote-bag";
  if (raw === "mug" || raw === "mugs" || raw === "cup") return "mug";
  return getMediumConfig(medium || "").id;
}

function buildCanonicalParentLookup(artifacts: Artifact[]): (spec: Partial<Specimen>) => string {
  const aliasToCanonicalId = new Map<string, string>();
  artifacts.forEach((art) => {
    const canonicalId = art.id;
    aliasToCanonicalId.set(art.id.toLowerCase(), canonicalId);
    if (art.artifactId) aliasToCanonicalId.set(art.artifactId.toLowerCase(), canonicalId);
    if (art.name) aliasToCanonicalId.set(art.name.trim().toLowerCase(), canonicalId);
    (art.specimenIds || []).forEach((sid) => {
      if (sid) aliasToCanonicalId.set(`spec:${sid.toLowerCase()}`, canonicalId);
    });
  });

  return (spec: Partial<Specimen>): string => {
    if (spec.id && aliasToCanonicalId.has(`spec:${spec.id.toLowerCase()}`)) {
      return aliasToCanonicalId.get(`spec:${spec.id.toLowerCase()}`)!;
    }
    const pId = (spec.parentArtifactId || "").trim().toLowerCase();
    if (pId && aliasToCanonicalId.has(pId)) {
      return aliasToCanonicalId.get(pId)!;
    }
    const aName = (spec.artifactName || "").trim().toLowerCase();
    if (aName && aliasToCanonicalId.has(aName)) {
      return aliasToCanonicalId.get(aName)!;
    }
    return (spec.parentArtifactId || spec.artifactName || "unassigned").trim().toLowerCase();
  };
}

function mergeArtifactRecords(codeArt: Artifact, dbArt: Artifact): Artifact {
  const hasRealDbGraphic = Boolean(dbArt.graphic && dbArt.graphic !== heroImage);
  const hasRealDbThumb = Boolean(dbArt.thumbnailImage && dbArt.thumbnailImage !== heroImage);
  const hasRealDbImages = Array.isArray(dbArt.images) && dbArt.images.some(img => Boolean(img) && img !== heroImage);

  return normalizeArtifact({
    ...codeArt,
    ...dbArt,
    id: codeArt.id,
    graphic: hasRealDbGraphic ? dbArt.graphic : codeArt.graphic,
    thumbnailImage: hasRealDbThumb ? dbArt.thumbnailImage : codeArt.thumbnailImage,
    images: hasRealDbImages ? dbArt.images : codeArt.images,
    specimenIds: Array.from(new Set([...(codeArt.specimenIds || []), ...(dbArt.specimenIds || [])])),
  });
}

function mergeSpecimenRecords(codeSpec: Specimen, dbSpec: Specimen): Specimen {
  const hasRealDbImages = Array.isArray(dbSpec.images) && dbSpec.images.some(img => Boolean(img) && img !== heroImage);

  return normalizeSpecimen({
    ...codeSpec,
    ...dbSpec,
    id: codeSpec.id,
    parentArtifactId: codeSpec.parentArtifactId || dbSpec.parentArtifactId,
    images: hasRealDbImages ? dbSpec.images : codeSpec.images,
  });
}

/**
 * Fetch all Artifacts directly from Firestore Database merged with the GitHub Code Repository (/src/Artifacts/).
 * Never reads from or falls back to local browser cache (localStorage).
 */
export async function fetchArtifacts(forceServer: boolean = false): Promise<Artifact[]> {
  if (!forceServer && inFlightArtifactsFetch) {
    return inFlightArtifactsFetch;
  }

  const runFetch = async (): Promise<Artifact[]> => {
    const startTime = performance.now();
    const now = Date.now();
    purgeLegacyLocalArtifactCache();

    if (forceServer) {
      refreshCodeCatalog();
    }

    // 1. GitHub Code Repository baseline (/src/Artifacts/)
    const codeList = getCodeArtifacts();
    let artifacts = [...codeList];
    let source: ArtifactFetchDiagnostic["source"] = "code_repository";
    let fetchError: string | null = null;

    // 2. Query Firestore Database directly (bypassing local cache via getDocsFromServer)
    if (!isFirestoreQuotaExceeded()) {
      try {
        const snap = await getDocsFromServer(collection(db, "artifacts"));
        const dbArtifacts = snap.docs.map(d => normalizeArtifact({ ...d.data(), id: d.id }));

        if (dbArtifacts.length > 0) {
          const matchedDbIds = new Set<string>();

          const mergedCode = codeList.map(codeArt => {
            const matchingDbDocs = dbArtifacts.filter(dbArt =>
              dbArt.id === codeArt.id ||
              (codeArt.artifactId && dbArt.artifactId && dbArt.artifactId.toUpperCase() === codeArt.artifactId.toUpperCase())
            );
            if (matchingDbDocs.length === 0) return codeArt;
            matchingDbDocs.forEach(d => matchedDbIds.add(d.id));
            // Prefer exact ID match or latest updatedAt DB record
            const bestDbDoc = matchingDbDocs.find(d => d.id === codeArt.id) ||
              [...matchingDbDocs].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
            return mergeArtifactRecords(codeArt, bestDbDoc);
          });

          const dbOnly = dbArtifacts.filter(a => !matchedDbIds.has(a.id));
          artifacts = [...mergedCode, ...dbOnly];
          source = "firestore_live";
        }
      } catch (err: any) {
        if (isPermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.LIST, "artifacts");
        } else if (isQuotaError(err)) {
          markFirestoreQuotaExceeded();
          fetchError = "Firestore daily read quota reached; loaded directly from GitHub repository (/src/Artifacts/).";
          console.warn(fetchError);
        } else {
          fetchError = err?.message || String(err);
          console.warn("Firestore artifacts unavailable; loaded directly from GitHub repository (/src/Artifacts/):", fetchError);
        }
      }
    } else {
      fetchError = "Firestore quota circuit active; loaded directly from GitHub repository (/src/Artifacts/).";
    }

    artifacts.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    saveArtifactsToCache(artifacts);
    lastArtifactsFetchTime = now;

    const durationMs = Math.round(performance.now() - startTime);
    const diag: ArtifactFetchDiagnostic = {
      timestamp: now,
      source,
      count: artifacts.length,
      databaseId: FIRESTORE_DATABASE_ID,
      projectId: FIRESTORE_PROJECT_ID,
      isQuotaExceeded: isFirestoreQuotaExceeded(),
      docIds: artifacts.map(a => a.id),
      docNames: artifacts.map(a => a.name),
      error: fetchError,
      durationMs,
      artifacts
    };
    broadcastDiagnostic(diag);

    console.group(`🏛️ [artifactService] fetchArtifacts() -> ${source.toUpperCase()} (${artifacts.length} artifacts in ${durationMs}ms)`);
    console.log("Sources: Firestore Database + /src/Artifacts/ GitHub Repo (localStorage cache disabled)");
    console.table(artifacts.map(a => ({
      id: a.id,
      artifactId: a.artifactId,
      name: a.name,
      collection: a.collectionName,
      specimens: a.specimenIds?.length || 0,
      status: a.status
    })));
    console.groupEnd();

    return artifacts;
  };

  inFlightArtifactsFetch = runFetch().finally(() => {
    inFlightArtifactsFetch = null;
  });

  return inFlightArtifactsFetch;
}

/**
 * Fetch all Specimens directly from Firestore Database merged with the GitHub Code Repository (/src/Artifacts/).
 * Never reads from or falls back to local browser cache (localStorage).
 */
export async function fetchSpecimens(parentArtifactId?: string, forceServer: boolean = false): Promise<Specimen[]> {
  const runFetch = async (): Promise<Specimen[]> => {
    const now = Date.now();
    purgeLegacyLocalArtifactCache();

    if (forceServer) {
      refreshCodeCatalog();
    }

    // 1. GitHub Code Repository baseline (/src/Artifacts/)
    const allCodeSpecs = getCodeSpecimens();
    if (inFlightArtifactsFetch) {
      await inFlightArtifactsFetch.catch(() => {});
    }
    const knownArtifacts = memoryArtifacts && memoryArtifacts.length > 0 ? memoryArtifacts : getCodeArtifacts();
    const resolveParentKey = buildCanonicalParentLookup(knownArtifacts);
    let allSpecimens = [...allCodeSpecs];

    // 2. Query Firestore Database directly (bypassing local cache via getDocsFromServer)
    if (!isFirestoreQuotaExceeded()) {
      try {
        const snap = await getDocsFromServer(collection(db, "specimens"));
        const dbSpecimens = snap.docs.map(d => normalizeSpecimen({ ...d.data(), id: d.id }));

        if (dbSpecimens.length > 0) {
          const matchedDbIds = new Set<string>();

          const mergedCode = allCodeSpecs.map(codeSpec => {
            const codeParent = resolveParentKey(codeSpec);
            const codeMedium = normalizeMediumKey(codeSpec.medium);
            const codeSku = (codeSpec.sku || "").trim().toUpperCase();

            const matchingDbDocs = dbSpecimens.filter(dbSpec => {
              if (dbSpec.id === codeSpec.id) return true;
              const dbSku = (dbSpec.sku || "").trim().toUpperCase();
              if (codeSku && dbSku && dbSku === codeSku) return true;
              const dbParent = resolveParentKey(dbSpec);
              const dbMedium = normalizeMediumKey(dbSpec.medium);
              return dbParent === codeParent && dbMedium === codeMedium;
            });

            if (matchingDbDocs.length === 0) return codeSpec;
            matchingDbDocs.forEach(d => matchedDbIds.add(d.id));
            const bestDbDoc = matchingDbDocs.find(d => d.id === codeSpec.id) ||
              [...matchingDbDocs].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
            return mergeSpecimenRecords(codeSpec, bestDbDoc);
          });

          // Collect DB-only specimens and deduplicate by canonical (parent + medium) and SKU
          const seenKeys = new Set<string>(
            mergedCode.map(s => `${resolveParentKey(s)}::${normalizeMediumKey(s.medium)}`)
          );
          const seenIds = new Set<string>(mergedCode.map(s => s.id));
          const dbOnly: Specimen[] = [];

          for (const dbSpec of dbSpecimens) {
            if (matchedDbIds.has(dbSpec.id) || seenIds.has(dbSpec.id)) continue;
            const dedupKey = `${resolveParentKey(dbSpec)}::${normalizeMediumKey(dbSpec.medium)}`;
            if (seenKeys.has(dedupKey)) continue;
            seenIds.add(dbSpec.id);
            seenKeys.add(dedupKey);
            dbOnly.push(dbSpec);
          }

          allSpecimens = [...mergedCode, ...dbOnly];
        }
      } catch (err: any) {
        if (isPermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.LIST, "specimens");
        } else if (isQuotaError(err)) {
          markFirestoreQuotaExceeded();
          console.warn("Firestore daily read quota reached during fetchSpecimens; loaded directly from GitHub repository.");
        } else {
          console.warn("Firestore specimens unavailable; loaded directly from GitHub repository:", err?.message || err);
        }
      }
    }

    saveSpecimensToCache(allSpecimens);
    lastSpecimensFetchTime = now;

    if (parentArtifactId) {
      return allSpecimens.filter(s => s.parentArtifactId === parentArtifactId);
    }
    return allSpecimens;
  };

  if (!parentArtifactId && !forceServer && inFlightSpecimensFetch) {
    return inFlightSpecimensFetch;
  }

  const promise = runFetch();
  if (!parentArtifactId) {
    inFlightSpecimensFetch = promise.finally(() => {
      inFlightSpecimensFetch = null;
    });
    return inFlightSpecimensFetch;
  }

  return promise;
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
 * Save an Artifact to Firestore Database and update active in-memory session state
 */
export async function saveArtifact(artifact: Artifact): Promise<Artifact> {
  const { specimens: _omitSpecimens, ...cleanInput } = artifact as any;
  const normalized = normalizeArtifact({ ...cleanInput, updatedAt: Date.now() });

  if (isFirestoreQuotaExceeded()) {
    throw new Error("Firestore daily write quota reached. Please retry after quota reset or push changes directly to /src/Artifacts/ in the GitHub repository.");
  }

  try {
    // Sanitize and compress any large Base64 images to prevent Firestore 1MB document limit overflow
    const sanitized = await sanitizeArtifactForFirestore(normalized);
    const cleaned = cleanUndefined(sanitized);
    await setDoc(doc(db, "artifacts", normalized.id), cleaned, { merge: true });
  } catch (err) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
      throw new Error("Firestore daily write quota reached during artifact save.");
    } else if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `artifacts/${normalized.id}`);
    } else {
      console.error("Error saving artifact to Firestore:", err);
      throw err;
    }
  }

  // Clear any in-flight read and update in-memory session state ONLY after DB write succeeds
  inFlightArtifactsFetch = null;
  const current = getCachedArtifacts();
  const index = current.findIndex(a => a.id === normalized.id);
  const updated = index >= 0 
    ? [...current.slice(0, index), normalized, ...current.slice(index + 1)]
    : [...current, normalized];
  saveArtifactsToCache(updated);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated", { detail: updated }));
  }

  return normalized;
}

/**
 * Delete an Artifact from Firestore Database and optionally cascade delete its child Specimens
 */
export async function deleteArtifact(artifactId: string, cascadeDeleteSpecimens = true): Promise<void> {
  try {
    await deleteDoc(doc(db, "artifacts", artifactId));
    if (cascadeDeleteSpecimens) {
      const childSpecimens = await fetchSpecimens(artifactId);
      for (const spec of childSpecimens) {
        await deleteDoc(doc(db, "specimens", spec.id)).catch(() => {});
        await deleteDoc(doc(db, "artifacts", artifactId, "specimens", spec.id)).catch(() => {});
      }
      
      const allSpecs = getCachedSpecimens();
      const matchedSpecs = allSpecs.filter(s => s.parentArtifactId === artifactId);
      for (const spec of matchedSpecs) {
        await deleteDoc(doc(db, "specimens", spec.id)).catch(() => {});
        await deleteDoc(doc(db, "artifacts", artifactId, "specimens", spec.id)).catch(() => {});
      }
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.DELETE, `artifacts/${artifactId}`);
    } else {
      console.error("Error deleting artifact from Firestore:", err);
      throw err;
    }
  }

  inFlightArtifactsFetch = null;
  inFlightSpecimensFetch = null;
  const currentArts = getCachedArtifacts();
  const updatedArtifacts = currentArts.filter(a => a.id !== artifactId && a.artifactId !== artifactId);
  saveArtifactsToCache(updatedArtifacts);

  if (cascadeDeleteSpecimens) {
    const currentSpecs = getCachedSpecimens();
    const updatedSpecimens = currentSpecs.filter(s => s.parentArtifactId !== artifactId);
    saveSpecimensToCache(updatedSpecimens);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated", { detail: updatedArtifacts }));
  }
}

/**
 * Save a Specimen to Firestore Database and link it to its parent Artifact
 */
export async function saveSpecimen(specimen: Specimen): Promise<Specimen> {
  const normalized = normalizeSpecimen({ ...specimen, updatedAt: Date.now() });

  if (isFirestoreQuotaExceeded()) {
    throw new Error("Firestore daily write quota reached during specimen save.");
  } else {
    try {
      const sanitized = await sanitizeSpecimenForFirestore(normalized);
      const cleaned = cleanUndefined(sanitized);

      await setDoc(doc(db, "specimens", normalized.id), cleaned, { merge: true });
      
      // Also save under nested subcollection /artifacts/{artifactId}/specimens/{specimenId}
      if (normalized.parentArtifactId) {
        await setDoc(
          doc(db, "artifacts", normalized.parentArtifactId, "specimens", normalized.id),
          cleaned,
          { merge: true }
        ).catch(() => {});
      }
    } catch (err) {
      if (isQuotaError(err)) {
        markFirestoreQuotaExceeded();
        throw new Error("Firestore daily write quota reached during specimen save.");
      } else if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.WRITE, `specimens/${normalized.id}`);
      } else {
        console.error("Error saving specimen to Firestore:", err);
        throw err;
      }
    }
  }

  inFlightSpecimensFetch = null;
  const currentSpecimens = getCachedSpecimens();
  const specIndex = currentSpecimens.findIndex(s => s.id === normalized.id);
  const updatedSpecimens = specIndex >= 0
    ? [...currentSpecimens.slice(0, specIndex), normalized, ...currentSpecimens.slice(specIndex + 1)]
    : [...currentSpecimens, normalized];
  saveSpecimensToCache(updatedSpecimens);

  // Link new specimen ID to parent Artifact's specimenIds array WITHOUT altering any main Artifact settings
  if (normalized.parentArtifactId) {
    const currentArtifacts = getCachedArtifacts();
    const parent = currentArtifacts.find(a => a.id === normalized.parentArtifactId);
    if (parent && !parent.specimenIds.includes(normalized.id)) {
      const updatedParent: Artifact = {
        ...parent,
        specimenIds: [...parent.specimenIds, normalized.id],
      };
      saveArtifactsToCache(
        currentArtifacts.map(a => a.id === parent.id ? updatedParent : a)
      );
      if (!isFirestoreQuotaExceeded()) {
        try {
          await updateDoc(doc(db, "artifacts", normalized.parentArtifactId), {
            specimenIds: arrayUnion(normalized.id)
          });
        } catch (err: any) {
          if (isPermissionDeniedError(err)) {
            handleFirestoreError(err, OperationType.UPDATE, `artifacts/${normalized.parentArtifactId}`);
          }
          // Safe no-op if parent exists only in /src/Artifacts GitHub code repo
        }
      }
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated"));
  }

  return normalized;
}

/**
 * Delete a Specimen from Firestore without altering parent Artifact settings
 */
export async function deleteSpecimen(specimenId: string): Promise<void> {
  const spec = getCachedSpecimens().find(s => s.id === specimenId);
  try {
    await deleteDoc(doc(db, "specimens", specimenId));
    if (spec?.parentArtifactId) {
      await deleteDoc(doc(db, "artifacts", spec.parentArtifactId, "specimens", specimenId)).catch(() => {});
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.DELETE, `specimens/${specimenId}`);
    } else {
      console.error("Error deleting specimen from Firestore:", err);
      throw err;
    }
  }

  inFlightSpecimensFetch = null;
  const updatedSpecimens = getCachedSpecimens().filter(s => s.id !== specimenId);
  saveSpecimensToCache(updatedSpecimens);

  // Unlink specimenId from parent artifact's specimenIds array without altering other Artifact settings
  if (spec?.parentArtifactId) {
    const currentArtifacts = getCachedArtifacts();
    const parent = currentArtifacts.find(a => a.id === spec.parentArtifactId);
    if (parent && parent.specimenIds.includes(specimenId)) {
      const updatedParent: Artifact = {
        ...parent,
        specimenIds: parent.specimenIds.filter(id => id !== specimenId),
      };
      saveArtifactsToCache(
        currentArtifacts.map(a => a.id === parent.id ? updatedParent : a)
      );
      if (!isFirestoreQuotaExceeded()) {
        try {
          await updateDoc(doc(db, "artifacts", spec.parentArtifactId), {
            specimenIds: arrayRemove(specimenId)
          });
        } catch (err: any) {
          if (isPermissionDeniedError(err)) {
            handleFirestoreError(err, OperationType.UPDATE, `artifacts/${spec.parentArtifactId}`);
          }
        }
      }
    }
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
    images: specimen.images?.length > 0 ? specimen.images : [heroImage],
    thumbnailImage: specimen.images?.[0] || heroImage,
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
    availability: !comingSoon && artifact.status !== "draft" && artifact.status !== "archived" && specimens.some(s => s.availability),
    isComingSoon: comingSoon,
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
  const all = await fetchSpecimens();
  return all.filter(s => 
    s.parentArtifactId === artifactId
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
    : [parentArtifact?.graphic || "/Logo_NoName.jpg"];

  const thumbnailImage = specimen.images?.[0] || parentArtifact?.graphic || "/Logo_NoName.jpg";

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
    availability: specimen.availability !== false && specimen.status !== "sold_out" && parentArtifact?.status !== "draft" && parentArtifact?.status !== "archived" && !isArtifactComingSoon(parentArtifact),
    isComingSoon: isArtifactComingSoon(parentArtifact),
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
    availability: artifact.status !== "draft" && artifact.status !== "archived" && !comingSoon,
    isComingSoon: comingSoon,
    comingSoon,
    status: comingSoon ? "coming-soon" : (artifact.status === "draft" || artifact.status === "archived" ? artifact.status : "published"),
    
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

