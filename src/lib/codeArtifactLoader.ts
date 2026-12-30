/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * SYMBOLIC MUSLIMS — Code-Based Per-Folder Artifact & Specimen Engine
 * Loads and compiles all Artifacts, Specimens, and Preview Images directly
 * from individual folders inside `/src/Artifacts/` (zero overrides, zero Firestore).
 *
 * Folder layout:
 *   /src/Artifacts/<artifact-folder>/artifact.json
 *   /src/Artifacts/<artifact-folder>/<Thumbnail.jpg | preview.png>
 *   /src/Artifacts/<artifact-folder>/<specimen-folder>/specimen.json
 *   /src/Artifacts/<artifact-folder>/<specimen-folder>/<photo1.png, photo2.png, ...>
 *   /src/Artifacts/<artifact-folder>/variants/<variant-folder>/variant.json
 *   /src/Artifacts/<artifact-folder>/variants/<variant-folder>/thumbnail.<ext>
 *   /src/Artifacts/<artifact-folder>/variants/<variant-folder>/previews/<preview1.webp, ...>
 */

import { Artifact, ArtifactVariant, Specimen, ArtifactWithSpecimens, SpecimenStatus } from "../types";
import { getMediumConfig } from "./artifactService";
import { normalizeArtifactOffer } from "./artifactOfferService";

// Vite eager import of all JSON files in Artifacts/
const jsonModules = import.meta.glob("../Artifacts/**/*.json", { eager: true }) as Record<string, any>;

// Vite eager import of all image assets in Artifacts/
const imageModules = import.meta.glob("../Artifacts/**/*.{png,jpg,jpeg,webp,svg,PNG,JPG,JPEG,WEBP,SVG}", {
  eager: true,
  import: "default",
}) as Record<string, string>;

const FALLBACK_IMAGE = "/Logo_NoName.webp";

// Folder & original filename registries (so Copy JSON and per-folder saves preserve exact repo paths & filenames)
const artifactFolderById = new Map<string, string>();
const specimenLocationById = new Map<string, { artifactFolder: string; specimenFolder: string }>();
const variantLocationById = new Map<string, { artifactFolder: string; variantFolder: string }>();
const imageFilenameByUrl = new Map<string, string>();

export function slugifyFolderName(raw: string, fallback = "item"): string {
  const cleaned = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

export function registerArtifactFolder(id: string, folder: string): void {
  if (id && folder) artifactFolderById.set(id, folder);
}

export function registerSpecimenFolder(id: string, artifactFolder: string, specimenFolder: string): void {
  if (id && artifactFolder && specimenFolder) {
    specimenLocationById.set(id, { artifactFolder, specimenFolder });
  }
}

export function registerVariantFolder(id: string, artifactFolder: string, variantFolder: string): void {
  if (id && artifactFolder && variantFolder) {
    variantLocationById.set(id, { artifactFolder, variantFolder });
  }
}

export function registerImageFilename(url: string, filename: string): void {
  if (!url || !filename) return;
  imageFilenameByUrl.set(url, filename);
  const withoutQuery = url.split("?")[0];
  if (withoutQuery) imageFilenameByUrl.set(withoutQuery, filename);
}

export function getArtifactFolderForId(id?: string): string | null {
  if (!id) return null;
  if (artifactFolderById.size === 0) getCodeArtifacts();
  return artifactFolderById.get(id) || null;
}

export function getSpecimenFolderForId(
  id?: string
): { artifactFolder: string; specimenFolder: string } | null {
  if (!id) return null;
  if (specimenLocationById.size === 0) getCodeSpecimens();
  return specimenLocationById.get(id) || null;
}

export function getVariantFolderForId(
  id?: string
): { artifactFolder: string; variantFolder: string } | null {
  if (!id) return null;
  if (variantLocationById.size === 0) getCodeArtifacts();
  return variantLocationById.get(id) || null;
}

function decodeSeg(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

export function getOriginalImageFilename(url?: string): string | null {
  if (!url) return null;
  if (imageFilenameByUrl.size === 0) getCodeArtifacts();
  const cleanUrl = url.split("?")[0];
  const direct = imageFilenameByUrl.get(url) || imageFilenameByUrl.get(cleanUrl);
  if (direct) return direct;

  // Handle live server media route: /api/artifacts-media/<artFolder>/[variants/<varFolder>/previews/]<filename>
  if (cleanUrl.startsWith("/api/artifacts-media/")) {
    const parts = cleanUrl.split("/").filter(Boolean);
    // ["api", "artifacts-media", artFolder, "variants", varFolder, ...rest]
    if (parts.length >= 6 && parts[3].toLowerCase() === "variants") {
      const rest = parts.slice(5).map(decodeSeg).filter(Boolean);
      if (rest.length > 0) return rest.join("/");
    }
    const last = parts[parts.length - 1];
    if (last) return decodeSeg(last);
  }

  // Handle dev Vite direct path: /src/Artifacts/<artFolder>/variants/<varFolder>/[previews/]<filename>
  if (cleanUrl.includes("/Artifacts/")) {
    const afterArtifacts = cleanUrl.split("/Artifacts/")[1] || "";
    const parts = afterArtifacts.split("/").filter(Boolean);
    if (parts.length >= 4 && parts[1].toLowerCase() === "variants") {
      const rest = parts.slice(3).map(decodeSeg).filter(Boolean);
      if (rest.length > 0) return rest.join("/");
    }
    const last = parts[parts.length - 1];
    if (last) return decodeSeg(last);
  }

  return null;
}

interface ParsedArtifactRecord {
  folder: string;
  artifact: Artifact;
}

interface ParsedSpecimenRecord {
  artifactFolder: string;
  specimenFolder: string;
  specimen: Specimen;
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, "/");
}

function stripExt(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

function matchFilenameInList(files: string[], preferred?: string): string | null {
  if (!preferred || files.length === 0) return null;
  const prefLower = preferred.trim().toLowerCase();
  // Exact match
  const exact = files.find((f) => f.toLowerCase() === prefLower);
  if (exact) return exact;
  // Basename match (supports "IMG_3151" matching "IMG_3151.png")
  const prefBase = stripExt(prefLower);
  const byBase = files.find((f) => stripExt(f.toLowerCase()) === prefBase);
  return byBase || null;
}

function findDirImageEntries(dirPath: string): Array<{ filename: string; url: string }> {
  const normDir = normalizePath(dirPath).replace(/\/$/, "").toLowerCase();
  const matches: Array<{ filename: string; url: string }> = [];

  for (const [key, url] of Object.entries(imageModules)) {
    const normKey = normalizePath(key);
    const slashIdx = normKey.lastIndexOf("/");
    const parentDir = normKey.substring(0, slashIdx).toLowerCase();
    if (parentDir === normDir && url) {
      const filename = normKey.substring(slashIdx + 1);
      registerImageFilename(url, filename);
      matches.push({ filename, url });
    }
  }

  matches.sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: "base" }));
  return matches;
}

function findVariantDirImageEntries(
  artifactFolder: string,
  variantFolder: string
): Array<{ filename: string; url: string }> {
  const normBase = normalizePath(`../Artifacts/${artifactFolder}/variants/${variantFolder}`)
    .replace(/\/$/, "")
    .toLowerCase();
  const normPreviews = `${normBase}/previews`;
  const matches: Array<{ filename: string; url: string }> = [];

  for (const [key, url] of Object.entries(imageModules)) {
    if (!url) continue;
    const normKey = normalizePath(key);
    const slashIdx = normKey.lastIndexOf("/");
    const parentDir = normKey.substring(0, slashIdx).toLowerCase();
    const bareName = normKey.substring(slashIdx + 1);
    if (parentDir === normBase) {
      registerImageFilename(url, bareName);
      matches.push({ filename: bareName, url });
    } else if (parentDir === normPreviews) {
      const rel = `previews/${bareName}`;
      registerImageFilename(url, rel);
      matches.push({ filename: rel, url });
    }
  }

  matches.sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: "base" }));
  return matches;
}

function buildVariantModel(
  artifactFolder: string,
  variantFolder: string | null,
  v: any,
  idx: number,
  dirEntries: Array<{ filename: string; url: string }>,
  fallbackImg: string
): ArtifactVariant {
  const filenames = dirEntries.map((e) => e.filename);
  const urlByName = new Map(dirEntries.map((e) => [e.filename.toLowerCase(), e.url]));

  const resolveVariantRef = (ref?: string): string | null => {
    if (!ref) return null;
    const cleaned = ref.trim().replace(/^\.\//, "");
    const exact = matchFilenameInList(filenames, cleaned);
    if (exact) return urlByName.get(exact.toLowerCase()) || null;
    // Also support matching bare filenames inside previews/ or previews/<name> stored flat
    if (!cleaned.includes("/")) {
      const inPreviews = matchFilenameInList(filenames, `previews/${cleaned}`);
      if (inPreviews) return urlByName.get(inPreviews.toLowerCase()) || null;
    } else if (cleaned.toLowerCase().startsWith("previews/")) {
      const bare = cleaned.slice("previews/".length);
      const flat = matchFilenameInList(filenames, bare);
      if (flat) return urlByName.get(flat.toLowerCase()) || null;
    }
    return null;
  };

  const variantId = String(
    v?.id || (variantFolder ? `var_${artifactFolder}_${variantFolder}` : `var_${artifactFolder}_${idx + 1}`)
  );
  if (variantFolder) {
    registerVariantFolder(variantId, artifactFolder, variantFolder);
  }

  const rawThumb = typeof v?.thumbnail === "string" ? v.thumbnail.trim() : "";
  const resolvedThumb =
    (rawThumb ? resolveVariantRef(rawThumb) || rawThumb : null) ||
    resolveVariantRef("thumbnail.webp") ||
    resolveVariantRef("thumbnail.png") ||
    resolveVariantRef("thumbnail.jpg") ||
    dirEntries.find((e) => !e.filename.toLowerCase().startsWith("previews/"))?.url ||
    fallbackImg;

  const specimenImages: Record<string, string[]> = {};
  if (v?.specimenImages && typeof v.specimenImages === "object" && !Array.isArray(v.specimenImages)) {
    for (const [specId, rawImgs] of Object.entries(v.specimenImages)) {
      if (!specId || !Array.isArray(rawImgs)) continue;
      const cleanList = rawImgs
        .filter((img): img is string => typeof img === "string" && img.trim().length > 0)
        .map((img) => resolveVariantRef(img) || img.trim());
      if (cleanList.length > 0) {
        specimenImages[specId] = cleanList;
      }
    }
  }

  const rule =
    v?.availabilityRule === "release_window" || v?.availabilityRule === "limited_quantity"
      ? v.availabilityRule
      : v?.releaseWindowEnd
        ? "release_window"
        : "limited_quantity";

  return {
    id: variantId,
    name: String(v?.name || (variantFolder ? variantFolder.toUpperCase() : `Variant ${idx + 1}`)),
    code: typeof v?.code === "string" ? v.code : "",
    thumbnail: resolvedThumb,
    focalLanguage: typeof v?.focalLanguage === "string" ? v.focalLanguage : "",
    typography: typeof v?.typography === "string" ? v.typography : "",
    colorway: typeof v?.colorway === "string" ? v.colorway : "",
    colorHex: typeof v?.colorHex === "string" ? v.colorHex : "",
    inscription: typeof v?.inscription === "string" ? v.inscription : "",
    notes: typeof v?.notes === "string" ? v.notes : "",
    availabilityRule: rule,
    limitedQuantity:
      typeof v?.limitedQuantity === "number" && v.limitedQuantity >= 0
        ? v.limitedQuantity
        : undefined,
    releaseWindowStart: typeof v?.releaseWindowStart === "string" ? v.releaseWindowStart : "",
    releaseWindowEnd: typeof v?.releaseWindowEnd === "string" ? v.releaseWindowEnd : "",
    status: (v?.status as SpecimenStatus) || "available",
    specimenImages,
    createdAt: typeof v?.createdAt === "number" ? v.createdAt : undefined,
    updatedAt: typeof v?.updatedAt === "number" ? v.updatedAt : undefined,
  };
}

function buildArtifactModel(
  artifactFolder: string,
  data: any,
  dirEntries: Array<{ filename: string; url: string }>
): Artifact {
  const filenames = dirEntries.map((e) => e.filename);
  const urlByName = new Map(dirEntries.map((e) => [e.filename.toLowerCase(), e.url]));

  const resolveLocal = (ref?: string): string | null => {
    const matched = matchFilenameInList(filenames, ref);
    return matched ? urlByName.get(matched.toLowerCase()) || null : null;
  };

  const folderImg =
    resolveLocal(data.previewGraphic) ||
    resolveLocal("Thumbnail.jpg") ||
    resolveLocal("preview.png") ||
    dirEntries[0]?.url ||
    FALLBACK_IMAGE;

  const artifactId = data.id || `art_${artifactFolder.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const artifactName = data.name || artifactFolder.toUpperCase().replace(/[-_]/g, " ");

  registerArtifactFolder(artifactId, artifactFolder);

  const resolvedImages =
    Array.isArray(data.images) && data.images.length > 0
      ? data.images.map((img: string) => resolveLocal(img) || img)
      : [folderImg];

  const resolvedVariants: ArtifactVariant[] | undefined =
    Array.isArray(data.variants) && data.variants.length > 0
      ? data.variants
          .filter((v: any) => v && typeof v === "object")
          .map((v: any, idx: number): ArtifactVariant =>
            buildVariantModel(artifactFolder, null, v, idx, dirEntries, folderImg)
          )
      : undefined;

  return {
    id: artifactId,
    artifactId: data.artifactId || `SYM-${artifactFolder.toUpperCase()}`,
    name: artifactName,
    shortDescription: data.shortDescription || "",
    description: data.description || "",
    concept: data.concept || "",
    graphic: folderImg,
    images: resolvedImages,
    thumbnailImage: folderImg,
    inscription: data.inscription || "",
    pillar1Represents: data.pillar1Represents || "",
    pillar2WhyChosen: data.pillar2WhyChosen || "",
    pillar3Communicates: data.pillar3Communicates || "",
    pillar4WearerCarries: data.pillar4WearerCarries || "",
    symbolicTagline: data.symbolicTagline || "",
    collectionName: data.collectionName || "",
    tags: Array.isArray(data.tags) ? data.tags : [],
    releaseInfo: data.releaseInfo || "",
    internalNotes: data.internalNotes || "",
    status: data.status || (data.isComingSoon || data.comingSoon ? "coming_soon" : "published"),
    isComingSoon: data.status === "coming_soon" || Boolean(data.isComingSoon) || Boolean(data.comingSoon),
    comingSoon: data.status === "coming_soon" || Boolean(data.comingSoon) || Boolean(data.isComingSoon),
    launchDate: data.launchDate || "",
    launchAnnouncement: data.launchAnnouncement || "",
    specimenIds: [],
    ...(resolvedVariants && resolvedVariants.length > 0 ? { variants: resolvedVariants } : {}),
    setPriceOverride: typeof data.setPriceOverride === "number" ? data.setPriceOverride : null,
    setDiscountPercentage: typeof data.setDiscountPercentage === "number" ? data.setDiscountPercentage : 10,
    completeSetDiscountPercent: typeof data.setDiscountPercentage === "number" ? data.setDiscountPercentage : 10,
    ...(normalizeArtifactOffer(data.offer) ? { offer: normalizeArtifactOffer(data.offer) } : {}),
    order: typeof data.order === "number" ? data.order : 10,
    createdAt: data.createdAt || 1710000000000,
    updatedAt: data.updatedAt || 1710000000000,
  };
}

function buildSpecimenModel(
  artifactFolder: string,
  specimenFolder: string,
  data: any,
  dirEntries: Array<{ filename: string; url: string }>,
  parentRecord?: ParsedArtifactRecord
): Specimen {
  const filenames = dirEntries.map((e) => e.filename);
  const urlByName = new Map(dirEntries.map((e) => [e.filename.toLowerCase(), e.url]));

  const resolveLocal = (ref?: string): string | null => {
    const matched = matchFilenameInList(filenames, ref);
    return matched ? urlByName.get(matched.toLowerCase()) || null : null;
  };

  const parentArtifactId = parentRecord ? parentRecord.artifact.id : `art_${artifactFolder}`;
  const parentArtifactName = parentRecord ? parentRecord.artifact.name : artifactFolder.toUpperCase();
  const parentGraphic = parentRecord ? parentRecord.artifact.graphic : FALLBACK_IMAGE;
  const parentInscription = parentRecord ? parentRecord.artifact.inscription : "";

  const resolvedPreview =
    resolveLocal(data.previewImage) ||
    resolveLocal("preview.png") ||
    dirEntries[0]?.url ||
    parentGraphic;

  const images: string[] = [];
  // Respect explicit order in specimen.json first
  if (Array.isArray(data.images) && data.images.length > 0) {
    data.images.forEach((img: string) => {
      if (!img || typeof img !== "string") return;
      const found = resolveLocal(img);
      if (found && !images.includes(found)) {
        images.push(found);
      } else if ((img.startsWith("http") || img.startsWith("/")) && !images.includes(img)) {
        images.push(img);
      }
    });
  }
  // Append any extra images present inside the specimen folder
  dirEntries.forEach((entry) => {
    if (!images.includes(entry.url)) {
      images.push(entry.url);
    }
  });
  if (images.length === 0) {
    images.push(resolvedPreview);
  }
  const prevIdx = images.indexOf(resolvedPreview);
  if (prevIdx > 0) {
    images.splice(prevIdx, 1);
    images.unshift(resolvedPreview);
  } else if (prevIdx === -1 && resolvedPreview) {
    images.unshift(resolvedPreview);
  }

  const mediumName =
    data.medium ||
    specimenFolder
      .split(/[-_]/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  const mediumCfg = getMediumConfig(mediumName);
  const mediumCategory = data.mediumCategory || mediumCfg.category;
  const specimenId = data.id || `spec_${artifactFolder}_${specimenFolder.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

  registerSpecimenFolder(specimenId, artifactFolder, specimenFolder);

  return {
    id: specimenId,
    parentArtifactId,
    artifactName: parentArtifactName,
    artifactGraphic: parentGraphic,
    artifactInscription: parentInscription,
    medium: mediumName,
    mediumCategory,
    type: data.type || data.garmentType || "",
    garmentType: data.garmentType || data.type || "",
    sku:
      data.sku ||
      `SYM-${artifactFolder.slice(0, 3).toUpperCase()}-${specimenFolder.slice(0, 3).toUpperCase()}`,
    price: typeof data.price === "number" ? data.price : 0,
    inventory: typeof data.inventory === "number" ? data.inventory : 0,
    availability: typeof data.availability === "boolean" ? data.availability : true,
    status: (data.status as SpecimenStatus) || "available",
    images,
    thumbnailImage: resolvedPreview,
    color: data.color || "",
    colorHex: data.colorHex || "",
    availableColors: Array.isArray(data.availableColors)
      ? data.availableColors
      : data.color
        ? [{ id: "default", name: data.color, hex: data.colorHex || "#1C1C1C" }]
        : [],
    availableSizes: Array.isArray(data.availableSizes) ? data.availableSizes : [],
    availableFabrics: Array.isArray(data.availableFabrics) ? data.availableFabrics : undefined,
    material: data.material || "",
    weight: data.weight || "",
    fabricGsm: data.fabricGsm || "",
    fit: data.fit || "",
    printMethod: data.printMethod || "",
    edition: data.edition || "",
    editionDetails: data.editionDetails || "",
    careInstructions: data.careInstructions || "",
    finish: data.finish || "",
    dimensions: data.dimensions || "",
    capacity: data.capacity || "",
    variantName: data.variantName || "",
    variantCode: data.variantCode || "",
    focalLanguage: data.focalLanguage || "",
    typography: data.typography || "",
    variantInscription: data.variantInscription || "",
    variantNotes: data.variantNotes || "",
    availabilityRule:
      data.availabilityRule === "release_window" || data.availabilityRule === "limited_quantity"
        ? data.availabilityRule
        : data.releaseWindowEnd
          ? "release_window"
          : "limited_quantity",
    limitedQuantity:
      typeof data.limitedQuantity === "number" && data.limitedQuantity >= 0
        ? data.limitedQuantity
        : undefined,
    releaseWindowStart: data.releaseWindowStart || "",
    releaseWindowEnd: data.releaseWindowEnd || "",
    createdAt: data.createdAt || 1710000000000,
    updatedAt: data.updatedAt || 1710000000000,
  };
}

/**
 * Hydrates a live snapshot returned by GET /api/artifacts-repo (direct disk scan of /src/Artifacts)
 */
export function hydrateArtifactsRepoSnapshot(raw: {
  artifacts: Array<{ folder: string; data: any; imageFiles: string[] }>;
  specimens: Array<{
    artifactFolder: string;
    specimenFolder: string;
    data: any;
    imageFiles: string[];
  }>;
  variants?: Array<{
    artifactFolder: string;
    variantFolder: string;
    data: any;
    imageFiles: string[];
  }>;
}): { artifacts: Artifact[]; specimens: Specimen[] } {
  const artifactRecords = new Map<string, ParsedArtifactRecord>();
  const specimenRecords: ParsedSpecimenRecord[] = [];

  for (const item of raw.artifacts || []) {
    if (!item?.folder || !item?.data) continue;
    const viteMatches = findDirImageEntries(`../Artifacts/${item.folder}`);
    const dirEntries = (item.imageFiles || []).map((filename) => {
      const bundled = viteMatches.find((e) => e.filename.toLowerCase() === filename.toLowerCase());
      const url =
        bundled?.url ||
        `/api/artifacts-media/${encodeURIComponent(item.folder)}/${encodeURIComponent(filename)}`;
      registerImageFilename(url, filename);
      return { filename, url };
    });

    const artifact = buildArtifactModel(item.folder, item.data, dirEntries);
    artifactRecords.set(item.folder, { folder: item.folder, artifact });
  }

  for (const item of raw.specimens || []) {
    if (!item?.artifactFolder || !item?.specimenFolder || !item?.data) continue;
    const parentRecord = artifactRecords.get(item.artifactFolder);
    const viteMatches = findDirImageEntries(`../Artifacts/${item.artifactFolder}/${item.specimenFolder}`);
    const dirEntries = (item.imageFiles || []).map((filename) => {
      const bundled = viteMatches.find((e) => e.filename.toLowerCase() === filename.toLowerCase());
      const url =
        bundled?.url ||
        `/api/artifacts-media/${encodeURIComponent(item.artifactFolder)}/${encodeURIComponent(item.specimenFolder)}/${encodeURIComponent(filename)}`;
      registerImageFilename(url, filename);
      return { filename, url };
    });

    const specimen = buildSpecimenModel(
      item.artifactFolder,
      item.specimenFolder,
      item.data,
      dirEntries,
      parentRecord
    );
    specimenRecords.push({
      artifactFolder: item.artifactFolder,
      specimenFolder: item.specimenFolder,
      specimen,
    });

    if (parentRecord && !parentRecord.artifact.specimenIds.includes(specimen.id)) {
      parentRecord.artifact.specimenIds.push(specimen.id);
    }
  }

  // Hydrate dedicated /src/Artifacts/<art>/variants/<var>/variant.json folders
  const folderVariantsByArt = new Map<string, ArtifactVariant[]>();
  (raw.variants || []).forEach((item, idx) => {
    if (!item?.artifactFolder || !item?.variantFolder || !item?.data) return;
    const parentRecord = artifactRecords.get(item.artifactFolder);
    const viteMatches = findVariantDirImageEntries(item.artifactFolder, item.variantFolder);
    const dirEntries = (item.imageFiles || []).map((relPath) => {
      const bundled = viteMatches.find((e) => e.filename.toLowerCase() === relPath.toLowerCase());
      const encodedRel = relPath
        .split("/")
        .map((seg) => encodeURIComponent(seg))
        .join("/");
      const url =
        bundled?.url ||
        `/api/artifacts-media/${encodeURIComponent(item.artifactFolder)}/variants/${encodeURIComponent(item.variantFolder)}/${encodedRel}`;
      registerImageFilename(url, relPath);
      return { filename: relPath, url };
    });

    const parsedVariant = buildVariantModel(
      item.artifactFolder,
      item.variantFolder,
      item.data,
      idx,
      dirEntries,
      parentRecord?.artifact.graphic || FALLBACK_IMAGE
    );
    const list = folderVariantsByArt.get(item.artifactFolder) || [];
    list.push(parsedVariant);
    folderVariantsByArt.set(item.artifactFolder, list);
  });

  for (const [artFolder, folderVars] of folderVariantsByArt.entries()) {
    const parentRecord = artifactRecords.get(artFolder);
    if (!parentRecord || folderVars.length === 0) continue;
    const existingInline = parentRecord.artifact.variants || [];
    const folderIds = new Set(folderVars.map((v) => v.id));
    const merged = [
      ...folderVars,
      ...existingInline.filter((v) => !folderIds.has(v.id)),
    ];
    parentRecord.artifact.variants = merged;
  }

  const artifacts = Array.from(artifactRecords.values())
    .map((r) => r.artifact)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  return { artifacts, specimens: specimenRecords.map((r) => r.specimen) };
}

/**
 * Parses all artifacts and specimens bundled via Vite from `/src/Artifacts`
 */
function parseArtifactsDirectory(): { artifacts: Artifact[]; specimens: Specimen[] } {
  const artifactRecords: Map<string, ParsedArtifactRecord> = new Map();
  const specimenRecords: ParsedSpecimenRecord[] = [];

  // 1. First pass: Locate all artifact.json files
  for (const [rawPath, mod] of Object.entries(jsonModules)) {
    const p = normalizePath(rawPath);
    const match = p.match(/\.\.\/Artifacts\/([^/]+)\/artifact\.json$/i);
    if (!match) continue;

    const artifactFolder = match[1];
    if (artifactFolder.startsWith("_")) continue;

    const data = mod && mod.default ? mod.default : mod;
    if (!data || typeof data !== "object") continue;

    const dirEntries = findDirImageEntries(`../Artifacts/${artifactFolder}`);
    const artifact = buildArtifactModel(artifactFolder, data, dirEntries);
    artifactRecords.set(artifactFolder, { folder: artifactFolder, artifact });
  }

  // 2. Second pass: Locate all specimen JSON files
  for (const [rawPath, mod] of Object.entries(jsonModules)) {
    const p = normalizePath(rawPath);
    const match = p.match(/\.\.\/Artifacts\/([^/]+)\/([^/]+)\/([^/]+)\.json$/i);
    if (!match) continue;

    const [, artifactFolder, specimenFolder] = match;
    if (artifactFolder.startsWith("_") || specimenFolder.startsWith("_")) continue;
    if (specimenFolder.toLowerCase() === "artifact" || specimenFolder.toLowerCase() === "variants") continue;

    const data = mod && mod.default ? mod.default : mod;
    if (!data || typeof data !== "object") continue;

    const parentRecord = artifactRecords.get(artifactFolder);
    const dirEntries = findDirImageEntries(`../Artifacts/${artifactFolder}/${specimenFolder}`);
    const specimen = buildSpecimenModel(artifactFolder, specimenFolder, data, dirEntries, parentRecord);
    specimenRecords.push({ artifactFolder, specimenFolder, specimen });

    if (parentRecord && !parentRecord.artifact.specimenIds.includes(specimen.id)) {
      parentRecord.artifact.specimenIds.push(specimen.id);
    }
  }

  // 3. Third pass: Locate dedicated variant.json folders inside /src/Artifacts/<art>/variants/<var>/
  const variantModulesByKey = new Map<
    string,
    { artifactFolder: string; variantFolder: string; filename: string; data: any }
  >();
  for (const [rawPath, mod] of Object.entries(jsonModules)) {
    const p = normalizePath(rawPath);
    const match = p.match(/\.\.\/Artifacts\/([^/]+)\/variants\/([^/]+)\/([^/]+)\.json$/i);
    if (!match) continue;

    const [, artifactFolder, variantFolder, baseJson] = match;
    if (artifactFolder.startsWith("_") || variantFolder.startsWith("_") || baseJson.startsWith("_")) {
      continue;
    }

    const data = mod && mod.default ? mod.default : mod;
    if (!data || typeof data !== "object") continue;

    const mapKey = `${artifactFolder}::${variantFolder}`;
    const existing = variantModulesByKey.get(mapKey);
    // Prefer variant.json over any other fallback *.json inside the variant folder
    if (!existing || baseJson.toLowerCase() === "variant") {
      variantModulesByKey.set(mapKey, {
        artifactFolder,
        variantFolder,
        filename: `${baseJson}.json`,
        data,
      });
    }
  }

  const folderVariantsByArt = new Map<string, ArtifactVariant[]>();
  const sortedVariantEntries = Array.from(variantModulesByKey.values()).sort((a, b) =>
    `${a.artifactFolder}/${a.variantFolder}`.localeCompare(
      `${b.artifactFolder}/${b.variantFolder}`,
      undefined,
      { numeric: true, sensitivity: "base" }
    )
  );

  sortedVariantEntries.forEach((entry, idx) => {
    const parentRecord = artifactRecords.get(entry.artifactFolder);
    const dirEntries = findVariantDirImageEntries(entry.artifactFolder, entry.variantFolder);
    const parsedVariant = buildVariantModel(
      entry.artifactFolder,
      entry.variantFolder,
      entry.data,
      idx,
      dirEntries,
      parentRecord?.artifact.graphic || FALLBACK_IMAGE
    );
    const list = folderVariantsByArt.get(entry.artifactFolder) || [];
    list.push(parsedVariant);
    folderVariantsByArt.set(entry.artifactFolder, list);
  });

  for (const [artFolder, folderVars] of folderVariantsByArt.entries()) {
    const parentRecord = artifactRecords.get(artFolder);
    if (!parentRecord || folderVars.length === 0) continue;
    const existingInline = parentRecord.artifact.variants || [];
    const folderIds = new Set(folderVars.map((v) => v.id));
    parentRecord.artifact.variants = [
      ...folderVars,
      ...existingInline.filter((v) => !folderIds.has(v.id)),
    ];
  }

  const artifacts = Array.from(artifactRecords.values())
    .map((r) => r.artifact)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  const specimens = specimenRecords.map((r) => r.specimen);
  return { artifacts, specimens };
}

let cachedCodeCatalog: { artifacts: Artifact[]; specimens: Specimen[] } | null = null;

export function getCodeArtifacts(): Artifact[] {
  if (!cachedCodeCatalog) {
    cachedCodeCatalog = parseArtifactsDirectory();
  }
  return cachedCodeCatalog.artifacts;
}

export function getCodeSpecimens(parentArtifactId?: string): Specimen[] {
  if (!cachedCodeCatalog) {
    cachedCodeCatalog = parseArtifactsDirectory();
  }
  if (!parentArtifactId) {
    return cachedCodeCatalog.specimens;
  }
  return cachedCodeCatalog.specimens.filter((s) => s.parentArtifactId === parentArtifactId);
}

export function getCodeArtifactsWithSpecimens(): ArtifactWithSpecimens[] {
  const artifacts = getCodeArtifacts();
  const allSpecimens = getCodeSpecimens();
  return artifacts.map((art) => ({
    ...art,
    specimens: allSpecimens.filter((s) => s.parentArtifactId === art.id),
  }));
}

export function refreshCodeCatalog(): { artifacts: Artifact[]; specimens: Specimen[] } {
  cachedCodeCatalog = parseArtifactsDirectory();
  console.log(
    `🏛️ [CODE ARTIFACTS ENGINE] Loaded ${cachedCodeCatalog.artifacts.length} artifacts and ${cachedCodeCatalog.specimens.length} specimens directly from /src/Artifacts/`
  );
  return cachedCodeCatalog;
}

export function preloadCodeArtifactMedia(): void {
  if (typeof window === "undefined") return;

  const run = () => {
    try {
      const { artifacts, specimens } = parseArtifactsDirectory();
      const urlsToPreload: string[] = [];

      artifacts.forEach((a) => {
        if (a.graphic && !urlsToPreload.includes(a.graphic)) urlsToPreload.push(a.graphic);
        if (a.thumbnailImage && !urlsToPreload.includes(a.thumbnailImage)) urlsToPreload.push(a.thumbnailImage);
        if (Array.isArray(a.variants)) {
          a.variants.forEach((v) => {
            if (v.thumbnail && !urlsToPreload.includes(v.thumbnail)) urlsToPreload.push(v.thumbnail);
            Object.values(v.specimenImages || {}).forEach((arr) => {
              (arr || []).forEach((u) => {
                if (u && !urlsToPreload.includes(u)) urlsToPreload.push(u);
              });
            });
          });
        }
      });

      specimens.forEach((s) => {
        const firstImg = s.images?.[0] || s.thumbnailImage;
        if (firstImg && !urlsToPreload.includes(firstImg)) urlsToPreload.push(firstImg);
      });

      urlsToPreload.forEach((url, i) => {
        setTimeout(() => {
          const img = new Image();
          img.src = url;
        }, i * 50);
      });
    } catch {}
  };

  if ("requestIdleCallback" in window) {
    (window as any).requestIdleCallback(run, { timeout: 2500 });
  } else {
    setTimeout(run, 600);
  }
}
