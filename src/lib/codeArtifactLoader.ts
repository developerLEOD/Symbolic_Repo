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
 */

import { Artifact, Specimen, ArtifactWithSpecimens, SpecimenStatus } from "../types";
import { getMediumConfig } from "./artifactService";

// Vite eager import of all JSON files in Artifacts/
const jsonModules = import.meta.glob("../Artifacts/**/*.json", { eager: true }) as Record<string, any>;

// Vite eager import of all image assets in Artifacts/
const imageModules = import.meta.glob("../Artifacts/**/*.{png,jpg,jpeg,webp,svg,PNG,JPG,JPEG,WEBP,SVG}", {
  eager: true,
  import: "default",
}) as Record<string, string>;

const FALLBACK_IMAGE = "/Logo_NoName.jpg";

// Folder & original filename registries (so Copy JSON and per-folder saves preserve exact repo paths & filenames)
const artifactFolderById = new Map<string, string>();
const specimenLocationById = new Map<string, { artifactFolder: string; specimenFolder: string }>();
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

export function getOriginalImageFilename(url?: string): string | null {
  if (!url) return null;
  if (imageFilenameByUrl.size === 0) getCodeArtifacts();
  const cleanUrl = url.split("?")[0];
  const direct = imageFilenameByUrl.get(url) || imageFilenameByUrl.get(cleanUrl);
  if (direct) return direct;

  // Handle live server media route: /api/artifacts-media/<artFolder>/<specFolder>/<filename>
  if (cleanUrl.startsWith("/api/artifacts-media/")) {
    const parts = cleanUrl.split("/");
    const last = parts[parts.length - 1];
    if (last) {
      try {
        return decodeURIComponent(last);
      } catch {
        return last;
      }
    }
  }

  // Handle dev Vite direct path: /src/Artifacts/.../<filename>
  if (cleanUrl.includes("/Artifacts/")) {
    const parts = cleanUrl.split("/");
    const last = parts[parts.length - 1];
    if (last) {
      try {
        return decodeURIComponent(last);
      } catch {
        return last;
      }
    }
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

  return {
    id: artifactId,
    artifactId: data.artifactId || `SYM-${artifactFolder.toUpperCase()}`,
    name: artifactName,
    shortDescription: data.shortDescription || `${artifactName} symbolic artifact.`,
    description: data.description || data.shortDescription || "",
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
    collectionName: data.collectionName || "Be Symbolic",
    tags: Array.isArray(data.tags) ? data.tags : ["Series 01"],
    releaseInfo: data.releaseInfo || "Series 01 // Archival Witness",
    internalNotes: data.internalNotes || "",
    status: data.status || (data.isComingSoon || data.comingSoon ? "coming_soon" : "published"),
    isComingSoon: data.status === "coming_soon" || Boolean(data.isComingSoon) || Boolean(data.comingSoon),
    comingSoon: data.status === "coming_soon" || Boolean(data.comingSoon) || Boolean(data.isComingSoon),
    launchDate: data.launchDate || "",
    launchAnnouncement: data.launchAnnouncement || "",
    specimenIds: [],
    setPriceOverride: typeof data.setPriceOverride === "number" ? data.setPriceOverride : null,
    setDiscountPercentage: typeof data.setDiscountPercentage === "number" ? data.setDiscountPercentage : 10,
    completeSetDiscountPercent: typeof data.setDiscountPercentage === "number" ? data.setDiscountPercentage : 10,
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
    type: data.type || data.garmentType || mediumCfg.defaultGarmentTypes?.[0] || "Standard Cut",
    garmentType: data.garmentType || data.type || mediumCfg.defaultGarmentTypes?.[0] || "Standard Cut",
    sku:
      data.sku ||
      `SYM-${artifactFolder.slice(0, 3).toUpperCase()}-${specimenFolder.slice(0, 3).toUpperCase()}`,
    price: typeof data.price === "number" ? data.price : mediumCfg.defaultPrice || 3500,
    inventory: typeof data.inventory === "number" ? data.inventory : 50,
    availability: typeof data.availability === "boolean" ? data.availability : true,
    status: (data.status as SpecimenStatus) || "available",
    images,
    thumbnailImage: resolvedPreview,
    color: data.color || "Charcoal Black",
    colorHex: data.colorHex || "#1C1C1C",
    availableColors: Array.isArray(data.availableColors)
      ? data.availableColors
      : [{ id: "default", name: data.color || "Charcoal Black", hex: data.colorHex || "#1C1C1C" }],
    availableSizes: Array.isArray(data.availableSizes)
      ? data.availableSizes
      : mediumCfg.defaultSizes || ["One Size"],
    material: data.material || "Combed Heavyweight Material",
    weight: data.weight || "Heavyweight",
    fabricGsm: data.fabricGsm || "",
    fit: data.fit || "Standard Silhouette",
    printMethod: data.printMethod || "High-Density Screen Print",
    edition: data.edition || "050 SPECIMENS // SERIES 01",
    editionDetails: data.editionDetails || "Limited Studio Allocation",
    careInstructions: data.careInstructions || "Machine wash cold inside out // Air dry",
    finish: data.finish || "",
    dimensions: data.dimensions || "",
    capacity: data.capacity || "",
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
}): { artifacts: Artifact[]; specimens: Specimen[] } {
  const artifactRecords = new Map<string, ParsedArtifactRecord>();
  const specimenRecords: ParsedSpecimenRecord[] = [];

  for (const item of raw.artifacts || []) {
    if (!item?.folder || !item?.data) continue;
    const dirEntries = (item.imageFiles || []).map((filename) => {
      // Reuse Vite bundled URL if present, otherwise use live /api/artifacts-media route
      const viteMatches = findDirImageEntries(`../Artifacts/${item.folder}`);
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
    if (specimenFolder.toLowerCase() === "artifact") continue;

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
