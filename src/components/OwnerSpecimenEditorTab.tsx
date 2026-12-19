import React, { useEffect, useMemo, useRef, useState } from "react";
import { Artifact, Medium, Specimen, SpecimenStatus } from "../types";
import {
  fetchArtifacts,
  fetchSpecimens,
  saveSpecimen,
  deleteSpecimen,
  toggleSpecimenAvailability,
  CANONICAL_SPECIMEN_MEDIUMS,
  SPECIMENS_CACHE_KEY,
  getMediumConfig,
  isArtifactComingSoon,
  buildGitHubSpecimenJson,
  getSpecimenJsonFilePath,
} from "../lib/artifactService";
import { fetchTaxonomyCatalog, DEFAULT_CLASSIFICATIONS } from "../lib/taxonomyService";
import { getSpecimenFabricOptions, isHoodieOrSweatshirtSpecimen } from "../lib/possessionHelper";
import { processFileToCompressedDataUrl } from "../lib/imageOptimization";
import { soundManager } from "../lib/soundEffects";
import { formatGitHubSyncFeedback } from "../lib/githubSyncClient";
import {
  Plus,
  Trash2,
  RefreshCw,
  Layers,
  X,
  Copy,
  Check,
  Package,
  Upload,
  ChevronLeft,
  ChevronRight,
  Star,
  Image as ImageIcon,
  RotateCcw,
  Link as LinkIcon,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Minus,
  Clock,
  Sparkles as VariantIcon,
} from "lucide-react";
import {
  resetSpecimenTrackingCount,
  useSpecimenTrackingMap,
} from "../lib/specimenTrackingService";
import {
  getSpecimenDisplayTitle,
  resolveVariantRule,
} from "../lib/variantAvailability";

export interface SpecimenEditorTarget {
  artifactId?: string;
  specimenId?: string;
  createNew?: boolean;
  nonce?: number;
}

interface OwnerSpecimenEditorTabProps {
  onDataChanged?: () => void;
  targetSelection?: SpecimenEditorTarget | null;
}

type MediumCategoryKey = "wear" | "headwear" | "vessels" | "carry";

const MEDIUM_CATEGORIES: Array<{ id: MediumCategoryKey; label: string }> = [
  { id: "wear", label: "Wear" },
  { id: "headwear", label: "Headwear" },
  { id: "vessels", label: "Vessels" },
  { id: "carry", label: "Carry" },
];

const QUICK_SIZE_PRESETS = [
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "2XL",
  "3XL",
  "One Size",
  "380ml / 13oz",
  "Standard Utility",
];

const QUICK_FABRIC_PRESETS = ["Cotton", "Polyester"];

const QUICK_COLOR_PRESETS = [
  { name: "Charcoal Black", hex: "#1C1C1C" },
  { name: "Washed Carbon", hex: "#151515" },
  { name: "Raw Natural Ecru", hex: "#F2EFE9" },
  { name: "Matte Basalt", hex: "#242424" },
  { name: "Sand Khaki", hex: "#C2B280" },
  { name: "Olive Sand", hex: "#555A4C" },
];

const ANGLE_LABELS = [
  "Front Cover",
  "Profile / Angle 2",
  "Detail / Macro",
  "Specimen Flat",
];

function getAngleLabel(index: number): string {
  return ANGLE_LABELS[index] || `Angle ${String(index + 1).padStart(2, "0")}`;
}

function formatPkr(amount: number | undefined): string {
  const safe = typeof amount === "number" && !Number.isNaN(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `PKR ${safe.toLocaleString()}`;
}

function pkrToInputString(amount: number | undefined): string {
  const safe = typeof amount === "number" && !Number.isNaN(amount) ? Math.max(0, Math.round(amount)) : 0;
  return String(safe);
}

function parsePkrInput(raw: string): number {
  const cleaned = raw.replace(/[^0-9]/g, "");
  if (!cleaned) return 0;
  const parsed = parseInt(cleaned, 10);
  return Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
}

function normalizeCategoryKey(raw?: string): MediumCategoryKey {
  const lower = (raw || "wear").toLowerCase();
  if (lower.includes("head")) return "headwear";
  if (lower.includes("vessel") || lower.includes("mug") || lower.includes("ceramic")) return "vessels";
  if (lower.includes("carry") || lower.includes("bag") || lower.includes("tote")) return "carry";
  return "wear";
}

function buildNewSpecimenDraft(artifact: Artifact): Partial<Specimen> {
  const defaultMedium = CANONICAL_SPECIMEN_MEDIUMS[0];
  const defaultSizes = defaultMedium.defaultSizes || ["S", "M", "L", "XL"];
  const fallbackImg = artifact.graphic || "/Logo_NoName.webp";
  return {
    id: `spec_${Date.now()}`,
    parentArtifactId: artifact.id,
    artifactName: artifact.name,
    artifactGraphic: artifact.graphic,
    artifactInscription: artifact.inscription,
    medium: defaultMedium.name,
    mediumCategory: defaultMedium.category,
    type: defaultMedium.defaultGarmentTypes?.[0] || "Drop Shoulder",
    garmentType: defaultMedium.defaultGarmentTypes?.[0] || "Drop Shoulder",
    sku: `${artifact.artifactId || "SYM"}-${defaultMedium.name.slice(0, 3).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`,
    price: defaultMedium.defaultPrice || 4200,
    inventory: 25,
    availability: true,
    status: "available",
    color: "Charcoal Black",
    colorHex: "#1C1C1C",
    availableSizes: defaultSizes,
    material: defaultMedium.defaultMaterial || "400 GSM 100% Combed Organic Cotton",
    weight: "400 GSM Heavyweight",
    fit: "Boxy Drop Shoulder",
    printMethod: "High-Density Screen Print",
    edition: "050 SPECIMENS // SERIES 01",
    careInstructions: "Machine wash cold inside out // Air dry",
    finish: "",
    dimensions: "",
    capacity: "",
    images: [fallbackImg],
    thumbnailImage: fallbackImg,
    availabilityRule: "limited_quantity",
    limitedQuantity: 25,
  };
}

function isoToDatetimeLocalValue(iso?: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function datetimeLocalValueToIso(val: string): string {
  if (!val || !val.trim()) return "";
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString();
}

export default function OwnerSpecimenEditorTab({
  onDataChanged,
  targetSelection,
}: OwnerSpecimenEditorTabProps) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [specimens, setSpecimens] = useState<Specimen[]>([]);
  const [taxonomyMediums, setTaxonomyMediums] = useState<Medium[]>(DEFAULT_CLASSIFICATIONS);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>("");
  const trackingMap = useSpecimenTrackingMap();
  const [resettingClaims, setResettingClaims] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Active inline editor state (no dialogue box!)
  const [selectedSpecimenId, setSelectedSpecimenId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [draft, setDraft] = useState<Partial<Specimen> | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>("");
  const [pricePkrText, setPricePkrText] = useState<string>("4200");
  const [customSizeInput, setCustomSizeInput] = useState<string>("");
  const [customFabricInput, setCustomFabricInput] = useState<string>("");
  const [showCustomMediumInput, setShowCustomMediumInput] = useState<boolean>(false);
  const [imageUrlInput, setImageUrlInput] = useState<string>("");
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [focusedImageIdx, setFocusedImageIdx] = useState<number>(0);

  const [pendingSwitch, setPendingSwitch] = useState<
    | { type: "select"; specimen: Specimen; artifactId?: string }
    | { type: "create"; artifact: Artifact }
    | { type: "artifact"; artifact: Artifact }
    | null
  >(null);

  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const multiFileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedSpecimenIdRef = useRef<string | null>(null);
  const selectedArtifactIdRef = useRef<string>("");
  const isCreatingNewRef = useRef<boolean>(false);
  const isDirtyRef = useRef<boolean>(false);
  const isSavingRef = useRef<boolean>(false);
  const lastHandledTargetNonceRef = useRef<number | undefined>(undefined);

  selectedSpecimenIdRef.current = selectedSpecimenId;
  selectedArtifactIdRef.current = selectedArtifactId;
  isCreatingNewRef.current = isCreatingNew;

  const showNotification = (type: "success" | "error", message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  const getArtifactForSpecimen = (
    spec: Partial<Specimen> | null,
    artsList: Artifact[] = artifacts
  ): Artifact | undefined => {
    if (!spec) return undefined;
    return artsList.find(
      (a) =>
        a.id === spec.parentArtifactId ||
        a.artifactId === spec.parentArtifactId ||
        a.specimenIds?.includes(spec.id || "")
    );
  };

  const getSpecimensForArtifact = (
    art: Artifact | null | undefined,
    specsList: Specimen[] = specimens
  ): Specimen[] => {
    if (!art) return [];
    return specsList.filter(
      (s) =>
        s.parentArtifactId === art.id ||
        s.parentArtifactId === art.artifactId ||
        art.specimenIds?.includes(s.id)
    );
  };

  const openSpecimenInEditor = (spec: Specimen, artsList: Artifact[] = artifacts) => {
    const normalizedImages =
      Array.isArray(spec.images) && spec.images.length > 0
        ? spec.images.filter(Boolean)
        : [spec.thumbnailImage || "/Logo_NoName.webp"].filter(Boolean);
    const resolvedCategory = normalizeCategoryKey(
      spec.mediumCategory || getMediumConfig(spec.medium).category
    );
    const nextDraft: Partial<Specimen> = {
      ...spec,
      mediumCategory: resolvedCategory,
      images: normalizedImages,
      thumbnailImage: spec.thumbnailImage || normalizedImages[0] || "/Logo_NoName.webp",
      availableSizes: Array.isArray(spec.availableSizes) ? [...spec.availableSizes] : [],
      availableFabrics: Array.isArray(spec.availableFabrics)
        ? [...spec.availableFabrics]
        : getSpecimenFabricOptions(spec),
    };
    const parentArt = getArtifactForSpecimen(spec, artsList);
    if (parentArt) {
      setSelectedArtifactId(parentArt.id);
    }
    setSelectedSpecimenId(spec.id);
    setIsCreatingNew(false);
    setShowCustomMediumInput(false);
    setDraft(nextDraft);
    setSavedSnapshot(JSON.stringify(nextDraft));
    setPricePkrText(pkrToInputString(nextDraft.price));
    setFocusedImageIdx(0);
    setConfirmDeleteId(null);
    setPendingSwitch(null);
  };

  const openNewSpecimenInEditor = (artifact: Artifact) => {
    const nextDraft = buildNewSpecimenDraft(artifact);
    setSelectedArtifactId(artifact.id);
    setSelectedSpecimenId(null);
    setIsCreatingNew(true);
    setShowCustomMediumInput(false);
    setDraft(nextDraft);
    setSavedSnapshot("");
    setPricePkrText(pkrToInputString(nextDraft.price));
    setFocusedImageIdx(0);
    setConfirmDeleteId(null);
    setPendingSwitch(null);
  };

  const loadData = async (
    forceServer: boolean = false,
    selectIdOverride?: string,
    preserveActiveIfDirty: boolean = false
  ) => {
    setLoading(true);
    if (forceServer) soundManager.playClick(0.12);
    try {
      const [arts, specs, taxCatalog] = await Promise.all([
        fetchArtifacts(forceServer),
        fetchSpecimens(undefined, forceServer),
        fetchTaxonomyCatalog().catch(() => null),
      ]);
      const sortedArts = [...arts].sort(
        (a, b) => (a.order ?? 999) - (b.order ?? 999) || (a.createdAt ?? 0) - (b.createdAt ?? 0)
      );
      setArtifacts(sortedArts);
      setSpecimens(specs);
      if (taxCatalog?.classifications?.length) {
        setTaxonomyMediums(taxCatalog.classifications);
      }

      if (preserveActiveIfDirty && isDirtyRef.current && !selectIdOverride) {
        return;
      }

      const targetSpecId = selectIdOverride || selectedSpecimenIdRef.current;
      if (targetSpecId) {
        const found = specs.find((s) => s.id === targetSpecId);
        if (found) {
          openSpecimenInEditor(found, sortedArts);
          return;
        }
      }

      const currentArt =
        sortedArts.find((a) => a.id === selectedArtifactIdRef.current) || sortedArts[0];
      if (currentArt) {
        setSelectedArtifactId(currentArt.id);
        const artSpecs = getSpecimensForArtifact(currentArt, specs);
        if (!isCreatingNewRef.current) {
          if (artSpecs.length > 0) {
            openSpecimenInEditor(artSpecs[0], sortedArts);
          } else if (specs.length > 0) {
            openSpecimenInEditor(specs[0], sortedArts);
          } else {
            openNewSpecimenInEditor(currentArt);
          }
        }
      }

      if (forceServer) {
        soundManager.playSuccess(0.12);
        showNotification("success", `Synced ${sortedArts.length} artifacts and ${specs.length} specimens.`);
      }
    } catch (err: any) {
      console.error("Failed to load specimens catalog:", err);
      showNotification("error", "Could not load artifacts and specimens.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onArtifactsUpdated = () => {
      if (isSavingRef.current) return;
      loadData(false, undefined, true);
    };
    const onStorageChange = (e: StorageEvent) => {
      if (isSavingRef.current) return;
      if (e.key === SPECIMENS_CACHE_KEY) {
        loadData(false, undefined, true);
      }
    };
    window.addEventListener("sym_artifacts_updated", onArtifactsUpdated);
    window.addEventListener("storage", onStorageChange);
    return () => {
      window.removeEventListener("sym_artifacts_updated", onArtifactsUpdated);
      window.removeEventListener("storage", onStorageChange);
    };
  }, []);

  // Respond to navigation from Artifacts Studio (fires once per targetSelection nonce)
  useEffect(() => {
    if (!targetSelection || loading || isSavingRef.current) return;
    if (
      targetSelection.nonce !== undefined &&
      lastHandledTargetNonceRef.current === targetSelection.nonce
    ) {
      return;
    }
    lastHandledTargetNonceRef.current = targetSelection.nonce;

    if (targetSelection.artifactId) {
      setSelectedArtifactId(targetSelection.artifactId);
    }
    if (targetSelection.createNew) {
      const targetArt =
        artifacts.find((a) => a.id === targetSelection.artifactId) || artifacts[0];
      if (targetArt) {
        openNewSpecimenInEditor(targetArt);
      }
    } else if (targetSelection.specimenId) {
      const targetSpec = specimens.find((s) => s.id === targetSelection.specimenId);
      if (targetSpec) {
        openSpecimenInEditor(targetSpec, artifacts);
      }
    }
  }, [targetSelection?.nonce, loading]);

  const isDirty = useMemo(() => {
    if (!draft) return false;
    if (isCreatingNew) return true;
    return JSON.stringify(draft) !== savedSnapshot;
  }, [draft, savedSnapshot, isCreatingNew]);

  isDirtyRef.current = isDirty;

  const selectedArtifact = useMemo(
    () => artifacts.find((a) => a.id === selectedArtifactId) || artifacts[0] || null,
    [artifacts, selectedArtifactId]
  );

  const artifactSpecimens = useMemo(
    () => getSpecimensForArtifact(selectedArtifact, specimens),
    [selectedArtifact, specimens]
  );

  // Build available mediums grouped by the 4 canonical categories (merging CANONICAL_SPECIMEN_MEDIUMS + TaxonomyCatalog)
  const mediumsByCategory = useMemo(() => {
    const map: Record<MediumCategoryKey, string[]> = {
      wear: [],
      headwear: [],
      vessels: [],
      carry: [],
    };

    CANONICAL_SPECIMEN_MEDIUMS.forEach((m) => {
      const cat = normalizeCategoryKey(m.category);
      if (!map[cat].some((x) => x.toLowerCase() === m.name.toLowerCase())) {
        map[cat].push(m.name);
      }
    });

    taxonomyMediums.forEach((tm) => {
      const cat = normalizeCategoryKey(tm.name);
      (tm.types || []).forEach((t) => {
        // Normalize plural taxonomy names slightly only if exact singular canonical isn't already listed
        const singularGuess = t.name.endsWith("s") && !t.name.endsWith("ss") ? t.name.slice(0, -1) : t.name;
        const alreadyHas = map[cat].some(
          (x) =>
            x.toLowerCase() === t.name.toLowerCase() ||
            x.toLowerCase() === singularGuess.toLowerCase() ||
            (x.toLowerCase().includes("cap") && t.name.toLowerCase() === "caps") ||
            (x.toLowerCase().includes("tote") && t.name.toLowerCase() === "totes")
        );
        if (!alreadyHas) {
          map[cat].push(singularGuess);
        }
      });
    });

    return map;
  }, [taxonomyMediums]);

  const handleRequestSelectArtifact = (art: Artifact) => {
    soundManager.playClick(0.08);
    if (art.id === selectedArtifact?.id) return;
    if (isDirty && !isCreatingNew) {
      setPendingSwitch({ type: "artifact", artifact: art });
      return;
    }
    setSelectedArtifactId(art.id);
    const artSpecs = getSpecimensForArtifact(art, specimens);
    if (artSpecs.length > 0) {
      openSpecimenInEditor(artSpecs[0], artifacts);
    } else {
      openNewSpecimenInEditor(art);
    }
  };

  const handleRequestSelectSpecimen = (spec: Specimen) => {
    soundManager.playClick(0.08);
    if (spec.id === selectedSpecimenId && !isCreatingNew) return;
    if (isDirty && !isCreatingNew) {
      setPendingSwitch({ type: "select", specimen: spec });
      return;
    }
    openSpecimenInEditor(spec, artifacts);
  };

  const handleRequestCreateNew = (preferredArtifact?: Artifact) => {
    soundManager.playClick(0.12);
    const targetArt = preferredArtifact || selectedArtifact || artifacts[0];
    if (!targetArt) {
      showNotification("error", "Create an Artifact first before adding a specimen.");
      return;
    }
    if (isDirty && !isCreatingNew) {
      setPendingSwitch({ type: "create", artifact: targetArt });
      return;
    }
    openNewSpecimenInEditor(targetArt);
  };

  const activeParentArtifact = useMemo(() => {
    return getArtifactForSpecimen(draft, artifacts) || selectedArtifact || artifacts[0] || null;
  }, [draft, artifacts, selectedArtifact]);

  const handleSaveSpecimen = async (): Promise<boolean> => {
    if (!draft || !draft.medium?.trim()) {
      showNotification("error", "Please select or enter a specimen medium.");
      return false;
    }
    const parentArt =
      artifacts.find((a) => a.id === draft.parentArtifactId) || activeParentArtifact;
    if (!parentArt) {
      showNotification("error", "Select an artifact for this specimen.");
      return false;
    }

    isSavingRef.current = true;
    setSaving(true);
    soundManager.playClick(0.16);
    try {
      const resolvedStatus: SpecimenStatus =
        (draft.status as SpecimenStatus) ||
        (draft.availability === false ? "sold_out" : "available");

      const cleanedImages = (draft.images || []).filter(Boolean);
      const fallbackImage = parentArt.graphic || "/Logo_NoName.webp";
      const finalImages = cleanedImages.length > 0 ? cleanedImages : [fallbackImage];
      const finalThumbnail =
        draft.thumbnailImage && finalImages.includes(draft.thumbnailImage)
          ? draft.thumbnailImage
          : finalImages[0];

      const parsedSizes = (draft.availableSizes || []).map((s) => s.trim()).filter(Boolean);
      const parsedFabrics = (draft.availableFabrics || []).map((f) => f.trim()).filter(Boolean);

      const payload: Specimen = {
        ...(draft as Specimen),
        id: draft.id || `spec_${Date.now()}`,
        parentArtifactId: parentArt.id,
        artifactName: parentArt.name,
        artifactGraphic: parentArt.graphic,
        artifactInscription: parentArt.inscription,
        images: finalImages,
        thumbnailImage: finalThumbnail,
        availableSizes: parsedSizes.length > 0 ? parsedSizes : ["One Size"],
        availableFabrics: parsedFabrics.length > 0 ? parsedFabrics : undefined,
        availability:
          resolvedStatus !== "sold_out" &&
          resolvedStatus !== "discontinued" &&
          draft.availability !== false,
        status: resolvedStatus,
        availableColors: [
          {
            id: (draft.color || "default").toLowerCase().replace(/[^a-z0-9]/g, "-"),
            name: draft.color || "Charcoal Black",
            hex: draft.colorHex || "#1C1C1C",
          },
        ],
      };

      const startedAt = Date.now();
      const saved = await saveSpecimen(payload);
      const gh = formatGitHubSyncFeedback(startedAt);
      if (!gh || gh.ok) soundManager.playSuccess(0.14);
      openSpecimenInEditor(saved, artifacts);
      const baseMsg = `Saved ${saved.medium} (${saved.images.length} image${saved.images.length === 1 ? "" : "s"}) under ${parentArt.name}.`;
      showNotification(
        gh && !gh.ok ? "error" : "success",
        gh ? `${baseMsg} // ${gh.text}` : baseMsg
      );
      await loadData(false, saved.id);
      if (onDataChanged) onDataChanged();
      return true;
    } catch (err: any) {
      console.error("Failed saving specimen:", err);
      showNotification("error", "Could not save specimen: " + (err?.message || "Unknown error"));
      return false;
    } finally {
      isSavingRef.current = false;
      setSaving(false);
    }
  };

  const handleDuplicateCurrent = (asVariant: boolean = false) => {
    if (!draft || !activeParentArtifact) return;
    soundManager.playClick(0.12);
    const clone: Partial<Specimen> = {
      ...draft,
      id: `spec_${Date.now()}`,
      sku: `${draft.sku || "SYM-SPEC"}-${asVariant ? "VAR" : "COPY"}`,
      variantName: asVariant
        ? draft.variantName
          ? `${draft.variantName} II`
          : "Variant Edition"
        : draft.variantName,
      variantCode: asVariant ? "" : draft.variantCode,
      status: asVariant ? "available" : "draft",
      availability: true,
    };
    setSelectedSpecimenId(null);
    setIsCreatingNew(true);
    setDraft(clone);
    setSavedSnapshot("");
    setPricePkrText(pkrToInputString(clone.price));
    showNotification(
      "success",
      asVariant
        ? "Created a new variant draft retaining the parent artifact & medium. Customize language, typography, colorway, or availability rule and save."
        : "Duplicated specimen into a new draft. Adjust medium or details and save."
    );
  };

  const handleResetTrackedClaims = async (specId: string, parentArtId?: string) => {
    setResettingClaims(true);
    soundManager.playClick(0.1);
    try {
      await resetSpecimenTrackingCount(specId, parentArtId, 0);
      soundManager.playSuccess(0.12);
      showNotification("success", "Reset live tracked claimed count to 0 for this specimen.");
    } catch (err: any) {
      showNotification("error", err?.message || "Failed to reset tracked claims.");
    } finally {
      setResettingClaims(false);
    }
  };

  const handleRemoveSpecimen = async (specimenId: string) => {
    soundManager.playClick(0.14);
    setDeletingId(specimenId);
    try {
      const startedAt = Date.now();
      await deleteSpecimen(specimenId);
      setConfirmDeleteId(null);
      const gh = formatGitHubSyncFeedback(startedAt);
      showNotification(
        gh && !gh.ok ? "error" : "success",
        gh ? `Specimen deleted. // ${gh.text}` : "Specimen deleted."
      );
      const remaining = specimens.filter((s) => s.id !== specimenId);
      const nextForArt = remaining.find((s) => s.parentArtifactId === selectedArtifact?.id);
      if (nextForArt) {
        openSpecimenInEditor(nextForArt, artifacts);
      } else if (remaining.length > 0) {
        openSpecimenInEditor(remaining[0], artifacts);
      } else {
        setSelectedSpecimenId(null);
        setDraft(null);
      }
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Failed deleting specimen:", err);
      showNotification("error", "Could not remove specimen: " + (err?.message || "Unknown error"));
    } finally {
      setDeletingId(null);
    }
  };

  // Multi-image upload handler (supports file picker AND drag-and-drop)
  const processUploadedFiles = async (fileList: FileList | File[]) => {
    if (!draft) return;
    const validFiles = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (validFiles.length === 0) {
      showNotification("error", "Please select valid image files (PNG, JPG, WebP).");
      return;
    }

    setUploadingCount(validFiles.length);
    soundManager.playClick(0.1);
    try {
      const compressedUrls: string[] = [];
      for (const file of validFiles) {
        const dataUrl = await processFileToCompressedDataUrl(file, 1400, 0.85);
        compressedUrls.push(dataUrl);
      }

      setDraft((prev) => {
        if (!prev) return null;
        const existing = (prev.images || []).filter(Boolean);
        const base =
          existing.length === 1 && existing[0] === "/Logo_NoName.webp" ? [] : existing;
        const merged = Array.from(new Set([...base, ...compressedUrls]));
        const nextThumb =
          !prev.thumbnailImage || prev.thumbnailImage === "/Logo_NoName.webp"
            ? merged[0]
            : prev.thumbnailImage;
        return {
          ...prev,
          images: merged,
          thumbnailImage: nextThumb,
        };
      });

      soundManager.playSuccess(0.12);
      showNotification(
        "success",
        `Added ${compressedUrls.length} image${compressedUrls.length === 1 ? "" : "s"} to specimen gallery.`
      );
    } catch (err: any) {
      showNotification("error", "Image upload failed: " + (err?.message || "Unknown error"));
    } finally {
      setUploadingCount(0);
      if (multiFileInputRef.current) {
        multiFileInputRef.current.value = "";
      }
    }
  };

  const handleAddImageUrls = () => {
    if (!draft || !imageUrlInput.trim()) return;
    const urls = imageUrlInput
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length === 0) return;

    soundManager.playClick(0.1);
    setDraft((prev) => {
      if (!prev) return null;
      const existing = (prev.images || []).filter(Boolean);
      const base =
        existing.length === 1 && existing[0] === "/Logo_NoName.webp" ? [] : existing;
      const merged = Array.from(new Set([...base, ...urls]));
      return {
        ...prev,
        images: merged,
        thumbnailImage:
          !prev.thumbnailImage || prev.thumbnailImage === "/Logo_NoName.webp"
            ? merged[0]
            : prev.thumbnailImage,
      };
    });
    setImageUrlInput("");
    showNotification("success", `Added ${urls.length} image URL${urls.length === 1 ? "" : "s"}.`);
  };

  const handleUseParentGraphic = () => {
    if (!draft || !activeParentArtifact?.graphic) return;
    const gfx = activeParentArtifact.graphic;
    soundManager.playClick(0.1);
    setDraft((prev) => {
      if (!prev) return null;
      const existing = (prev.images || []).filter(Boolean);
      if (existing.includes(gfx)) return prev;
      return {
        ...prev,
        images: [...existing, gfx],
      };
    });
    showNotification("success", "Added parent artifact graphic to gallery.");
  };

  const handleSetCoverImage = (idx: number) => {
    if (!draft?.images) return;
    soundManager.playClick(0.1);
    const list = [...draft.images];
    const [picked] = list.splice(idx, 1);
    if (!picked) return;
    const reordered = [picked, ...list];
    setDraft({
      ...draft,
      images: reordered,
      thumbnailImage: picked,
    });
    setFocusedImageIdx(0);
  };

  const handleSetThumbnailImage = (imgUrl: string) => {
    if (!draft) return;
    soundManager.playClick(0.08);
    setDraft({ ...draft, thumbnailImage: imgUrl });
  };

  const handleMoveImage = (idx: number, direction: -1 | 1) => {
    if (!draft?.images) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= draft.images.length) return;
    soundManager.playClick(0.08);
    const list = [...draft.images];
    const temp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = temp;
    setDraft({ ...draft, images: list });
    setFocusedImageIdx(targetIdx);
  };

  const handleRemoveImageAt = (idx: number) => {
    if (!draft?.images) return;
    soundManager.playClick(0.1);
    const removedUrl = draft.images[idx];
    const remaining = draft.images.filter((_, i) => i !== idx);
    const nextThumb =
      draft.thumbnailImage === removedUrl ? remaining[0] || "" : draft.thumbnailImage;
    setDraft({
      ...draft,
      images: remaining,
      thumbnailImage: nextThumb,
    });
    setFocusedImageIdx((prev) => Math.max(0, Math.min(prev, remaining.length - 1)));
  };

  const handleSelectCategory = (catKey: MediumCategoryKey) => {
    if (!draft) return;
    soundManager.playClick(0.08);
    const categoryMediums = mediumsByCategory[catKey] || [];
    const currentStillFits = categoryMediums.some(
      (m) => m.toLowerCase() === (draft.medium || "").toLowerCase()
    );
    if (currentStillFits) {
      setDraft({ ...draft, mediumCategory: catKey });
      return;
    }
    const nextMed = categoryMediums[0] || draft.medium || "T-Shirt";
    handleSelectMedium(nextMed, catKey, isCreatingNew);
  };

  const handleSelectMedium = (
    mediumName: string,
    explicitCategory?: MediumCategoryKey,
    applyDefaults: boolean = false
  ) => {
    if (!draft) return;
    const medCfg = getMediumConfig(mediumName);
    const resolvedCategory = explicitCategory || normalizeCategoryKey(medCfg.category);

    if (applyDefaults) {
      const nextSizes = medCfg.defaultSizes || ["One Size"];
      const nextCut = medCfg.defaultGarmentTypes?.[0] || draft.type || "Standard";
      const nextPrice = medCfg.defaultPrice || draft.price || 2500;
      const artCode = (activeParentArtifact?.artifactId || "SYM")
        .replace(/[^A-Z0-9-]/gi, "")
        .toUpperCase();
      const medCode = (mediumName || "SPC")
        .replace(/[^A-Z0-9]/gi, "")
        .slice(0, 3)
        .toUpperCase() || "SPC";
      const suffixMatch = (draft.sku || "").match(/-(\d{2,4})$/);
      const suffix = suffixMatch ? suffixMatch[1] : String(Math.floor(10 + Math.random() * 89));
      const nextSku = isCreatingNew ? `${artCode}-${medCode}-${suffix}` : draft.sku;

      setPricePkrText(pkrToInputString(nextPrice));
      setDraft({
        ...draft,
        medium: mediumName,
        mediumCategory: resolvedCategory,
        type: nextCut,
        garmentType: nextCut,
        sku: nextSku,
        price: nextPrice,
        availableSizes: nextSizes,
        availableFabrics:
          isHoodieOrSweatshirtSpecimen({ medium: mediumName, type: nextCut, garmentType: nextCut }) &&
          (!draft.availableFabrics || draft.availableFabrics.length === 0)
            ? ["Cotton", "Polyester"]
            : draft.availableFabrics,
        material: medCfg.defaultMaterial ?? draft.material,
        weight: medCfg.defaultWeight ?? draft.weight,
        fit: medCfg.defaultFit ?? draft.fit,
        printMethod: medCfg.defaultPrintMethod ?? draft.printMethod,
        finish: medCfg.defaultFinish ?? "",
        dimensions: medCfg.defaultDimensions ?? "",
        capacity: medCfg.defaultCapacity ?? "",
        careInstructions: medCfg.defaultCareInstructions ?? draft.careInstructions,
      });
    } else {
      setDraft({
        ...draft,
        medium: mediumName,
        mediumCategory: resolvedCategory,
      });
    }
  };

  const toggleSizeOption = (sizeLabel: string) => {
    if (!draft) return;
    soundManager.playClick(0.08);
    const current = draft.availableSizes || [];
    const exists = current.includes(sizeLabel);
    const next = exists
      ? current.filter((s) => s !== sizeLabel)
      : [...current, sizeLabel];
    setDraft({ ...draft, availableSizes: next });
  };

  const handleAddCustomSize = () => {
    if (!draft || !customSizeInput.trim()) return;
    const parts = customSizeInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    soundManager.playClick(0.08);
    const current = draft.availableSizes || [];
    const merged = Array.from(new Set([...current, ...parts]));
    setDraft({ ...draft, availableSizes: merged });
    setCustomSizeInput("");
  };

  const toggleFabricOption = (fabricLabel: string) => {
    if (!draft) return;
    soundManager.playClick(0.08);
    const current = draft.availableFabrics || [];
    const exists = current.includes(fabricLabel);
    const next = exists
      ? current.filter((f) => f !== fabricLabel)
      : [...current, fabricLabel];
    setDraft({ ...draft, availableFabrics: next });
  };

  const handleAddCustomFabric = () => {
    if (!draft || !customFabricInput.trim()) return;
    const parts = customFabricInput
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    soundManager.playClick(0.08);
    const current = draft.availableFabrics || [];
    const merged = Array.from(new Set([...current, ...parts]));
    setDraft({ ...draft, availableFabrics: merged });
    setCustomFabricInput("");
  };

  const copySpecimenJson = async (spec: Partial<Specimen>) => {
    try {
      const cleanJson = buildGitHubSpecimenJson(spec);
      const targetPath = getSpecimenJsonFilePath(spec, activeParentArtifact);
      await navigator.clipboard.writeText(JSON.stringify(cleanJson, null, 2));
      soundManager.playSuccess(0.12);
      showNotification("success", `Copied specimen JSON — paste into ${targetPath}`);
    } catch {
      showNotification("error", "Clipboard write failed.");
    }
  };

  const currentImages = (draft?.images || []).filter(Boolean);
  const safeFocusedIdx = Math.min(focusedImageIdx, Math.max(0, currentImages.length - 1));
  const activeCategoryKey = normalizeCategoryKey(draft?.mediumCategory);
  const activeCategoryMediums = mediumsByCategory[activeCategoryKey] || [];
  const activeMediumCfg = getMediumConfig(draft?.medium || "T-Shirt");

  return (
    <div className="space-y-6 select-none">
      {/* Inline Notification */}
      {notification && (
        <div
          className={`p-3.5 border-2 font-mono text-xs font-bold flex items-center justify-between gap-3 ${
            notification.type === "success"
              ? "bg-emerald-50 border-emerald-700 text-emerald-900"
              : "bg-red-50 border-red-700 text-red-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === "success" ? (
              <CheckCircle2 size={16} className="shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle size={16} className="shrink-0 text-red-700" />
            )}
            <span>{notification.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="p-1 cursor-pointer hover:opacity-70"
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-brand-text pb-5">
        <div>
          <h2 className="text-2xl sm:text-3xl font-mono font-black uppercase tracking-tight text-brand-text">
            Specimens Editor
          </h2>
          <p className="text-xs sm:text-sm text-brand-text/75 mt-1">
            Pick an artifact and specimen below to edit details, sizing, and multi-angle photography directly inside this tab.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {specimens.length > 0 && (
            <select
              aria-label="Quick jump to any specimen"
              value={!isCreatingNew && selectedSpecimenId ? selectedSpecimenId : ""}
              onChange={(e) => {
                const spec = specimens.find((s) => s.id === e.target.value);
                if (spec) handleRequestSelectSpecimen(spec);
              }}
              className="bg-brand-surface border-2 border-brand-text px-3 py-2 text-xs font-bold text-brand-text cursor-pointer max-w-[260px]"
            >
              <option value="" disabled>
                Jump to specimen...
              </option>
              {artifacts.map((art) => {
                const artSpecs = getSpecimensForArtifact(art, specimens);
                if (artSpecs.length === 0) return null;
                return (
                  <optgroup key={art.id} label={`${art.artifactId} — ${art.name}`}>
                    {artSpecs.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.medium} · {formatPkr(sp.price)} ({sp.sku})
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          )}

          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading}
            className="px-4 py-2 bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text font-mono text-xs font-bold uppercase border-2 border-brand-text shadow-[2px_2px_0px_#050505] transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            disabled={artifacts.length === 0}
            onClick={() => handleRequestCreateNew()}
            className="px-4 py-2 bg-brand-accent hover:bg-brand-text text-white font-mono text-xs font-bold uppercase border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus size={15} />
            <span>New Specimen</span>
          </button>
        </div>
      </div>

      {/* TOP 2-STEP SELECTION BAR (Full Width, No Cramped Sidebar) */}
      <div className="border-2 border-brand-text bg-brand-surface p-4 sm:p-5 shadow-[4px_4px_0px_#050505] space-y-5">
        {/* Step 1: Select Artifact */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="uppercase tracking-wider text-brand-text flex items-center gap-1.5">
              <Layers size={14} className="text-brand-accent" />
              1. Artifact
            </span>
            <span className="text-brand-text/65 tabular-nums">
              {artifacts.length} artifact{artifacts.length === 1 ? "" : "s"}
            </span>
          </div>

          {artifacts.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {artifacts.map((art) => {
                const count = getSpecimensForArtifact(art, specimens).length;
                const active = selectedArtifact?.id === art.id;
                const comingSoon = isArtifactComingSoon(art);
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => handleRequestSelectArtifact(art)}
                    className={`p-2.5 border-2 border-brand-text text-left cursor-pointer transition-colors flex items-center gap-3 ${
                      active
                        ? "bg-brand-text text-brand-bg shadow-[3px_3px_0px_#ff4500]"
                        : "bg-brand-bg text-brand-text hover:bg-white"
                    }`}
                  >
                    <div className="w-10 h-10 bg-white border border-brand-text/40 p-0.5 shrink-0 flex items-center justify-center">
                      <img
                        src={art.graphic || "/Logo_NoName.webp"}
                        alt={art.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-black uppercase truncate">{art.name}</div>
                      <div
                        className={`text-[11px] tabular-nums truncate ${
                          active ? "text-brand-bg/75" : "text-brand-text/65"
                        }`}
                      >
                        {art.artifactId} · {count} specimen{count === 1 ? "" : "s"}
                        {comingSoon ? " · Soon" : ""}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-4 border border-dashed border-brand-text/40 bg-brand-bg text-xs text-brand-text/70">
              No artifacts available yet. Create an artifact in the Artifacts tab first.
            </div>
          )}
        </div>

        {/* Step 2: Select Specimen of Active Artifact */}
        {selectedArtifact && (
          <div className="space-y-2.5 pt-4 border-t border-brand-text/20">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="uppercase tracking-wider text-brand-text flex items-center gap-1.5">
                <Package size={14} className="text-brand-accent" />
                2. Specimen ({selectedArtifact.name})
              </span>
              <span className="text-brand-text/65 tabular-nums">
                {artifactSpecimens.length} active
              </span>
            </div>

            <div className="flex flex-wrap items-stretch gap-2.5">
              {artifactSpecimens.map((spec) => {
                const isSelected = !isCreatingNew && selectedSpecimenId === spec.id;
                const isAvailable =
                  spec.availability !== false &&
                  spec.status !== "sold_out" &&
                  spec.status !== "discontinued";
                const thumb =
                  spec.thumbnailImage ||
                  spec.images?.[0] ||
                  selectedArtifact.graphic ||
                  "/Logo_NoName.webp";
                const imgCount = spec.images?.filter(Boolean).length || 1;

                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => handleRequestSelectSpecimen(spec)}
                    className={`px-3 py-2 border-2 border-brand-text text-left cursor-pointer transition-colors flex items-center gap-2.5 min-w-[190px] ${
                      isSelected
                        ? "bg-brand-text text-brand-bg shadow-[3px_3px_0px_#ff4500]"
                        : "bg-brand-bg text-brand-text hover:bg-white"
                    }`}
                  >
                    <div className="relative w-10 h-10 bg-white border border-brand-text/40 p-0.5 shrink-0 flex items-center justify-center">
                      <img
                        src={thumb}
                        alt={spec.medium}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                      {imgCount > 1 && (
                        <span className="absolute -bottom-1 -right-1 px-1 bg-brand-accent text-white text-[9px] font-bold tabular-nums border border-brand-text">
                          {imgCount}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="text-xs font-black uppercase truncate">
                        {getSpecimenDisplayTitle(spec)}
                      </div>
                      <div
                        className={`text-[11px] tabular-nums ${
                          isSelected ? "text-brand-bg/80" : "text-brand-text/70"
                        }`}
                      >
                        {formatPkr(spec.price)} ·{" "}
                        {spec.status === "draft"
                          ? "Draft"
                          : isAvailable
                          ? "Available"
                          : "Sold Out"}
                      </div>
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => handleRequestCreateNew(selectedArtifact)}
                className={`px-4 py-2 border-2 border-dashed border-brand-text cursor-pointer transition-colors flex items-center gap-2 text-xs font-black uppercase whitespace-nowrap ${
                  isCreatingNew
                    ? "bg-brand-accent text-white border-solid"
                    : "bg-brand-bg text-brand-text hover:bg-brand-accent hover:text-white hover:border-solid"
                }`}
              >
                <Plus size={15} />
                <span>Add Specimen</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* FULL-WIDTH INLINE SPECIMEN EDITOR (NO DIALOGUE BOX) */}
      <section className="border-2 border-brand-text bg-brand-surface shadow-[5px_5px_0px_#050505]">
        {draft ? (
          <div>
            {/* Unsaved Switch Guard Banner */}
            {pendingSwitch && (
              <div className="p-4 bg-amber-50 border-b-2 border-brand-text flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs font-bold text-amber-950">
                  You have unsaved changes on{" "}
                  <span className="underline">{draft.medium || "this specimen"}</span>. Save before switching?
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const target = pendingSwitch;
                      const ok = await handleSaveSpecimen();
                      if (ok) {
                        if (target.type === "select") openSpecimenInEditor(target.specimen, artifacts);
                        else if (target.type === "create") openNewSpecimenInEditor(target.artifact);
                        else {
                          setSelectedArtifactId(target.artifact.id);
                          const artSpecs = getSpecimensForArtifact(target.artifact, specimens);
                          if (artSpecs.length > 0) openSpecimenInEditor(artSpecs[0], artifacts);
                          else openNewSpecimenInEditor(target.artifact);
                        }
                      }
                    }}
                    className="px-3 py-1.5 bg-brand-accent text-white border border-brand-text text-xs font-bold cursor-pointer"
                  >
                    Save &amp; Switch
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = pendingSwitch;
                      if (target.type === "select") openSpecimenInEditor(target.specimen, artifacts);
                      else if (target.type === "create") openNewSpecimenInEditor(target.artifact);
                      else {
                        setSelectedArtifactId(target.artifact.id);
                        const artSpecs = getSpecimensForArtifact(target.artifact, specimens);
                        if (artSpecs.length > 0) openSpecimenInEditor(artSpecs[0], artifacts);
                        else openNewSpecimenInEditor(target.artifact);
                      }
                    }}
                    className="px-3 py-1.5 bg-brand-bg border border-brand-text text-xs font-bold cursor-pointer"
                  >
                    Discard &amp; Switch
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingSwitch(null)}
                    className="px-3 py-1.5 border border-brand-text/40 text-xs font-bold cursor-pointer"
                  >
                    Stay
                  </button>
                </div>
              </div>
            )}

            {/* Editor Top Action Bar */}
            <div className="p-5 sm:p-6 border-b-2 border-brand-text bg-brand-bg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-14 h-14 bg-white border-2 border-brand-text p-1 shrink-0 flex items-center justify-center">
                  <img
                    src={
                      currentImages[0] ||
                      draft.thumbnailImage ||
                      activeParentArtifact?.graphic ||
                      "/Logo_NoName.webp"
                    }
                    alt={draft.medium || "Specimen"}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-brand-text/70">
                    <span className="font-bold text-brand-accent uppercase">
                      {isCreatingNew ? "New Specimen" : "Editing Specimen"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeParentArtifact?.name || "Unassigned Artifact"}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{draft.sku}</span>
                    {isDirty && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-amber-700">Unsaved changes</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-lg sm:text-xl font-black uppercase text-brand-text truncate">
                    {draft.medium || "Untitled Medium"} —{" "}
                    <span className="tabular-nums">
                      {formatPkr(draft.price)}
                    </span>
                  </h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copySpecimenJson(draft)}
                  className="px-3 py-2 bg-brand-surface hover:bg-brand-text hover:text-brand-bg border border-brand-text text-xs font-bold uppercase cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  title={`Copy ${getSpecimenJsonFilePath(draft, activeParentArtifact)}`}
                >
                  <Copy size={13} />
                  <span>Copy JSON</span>
                </button>

                {!isCreatingNew && draft.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDuplicateCurrent(true)}
                      className="px-3 py-2 bg-brand-surface hover:bg-brand-accent hover:text-white border border-brand-text text-xs font-bold uppercase cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                      title="Create a new limited variant under the same artifact and medium"
                    >
                      <VariantIcon size={13} />
                      <span>+ Variant</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDuplicateCurrent(false)}
                      className="px-3 py-2 bg-brand-surface hover:bg-brand-text hover:text-brand-bg border border-brand-text text-xs font-bold uppercase cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Copy size={13} />
                      <span>Duplicate</span>
                    </button>

                    {confirmDeleteId === draft.id ? (
                      <div className="flex items-center gap-1.5 bg-red-50 border border-red-600 p-1">
                        <button
                          type="button"
                          disabled={deletingId === draft.id}
                          onClick={() => handleRemoveSpecimen(draft.id!)}
                          className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase cursor-pointer disabled:opacity-50"
                        >
                          {deletingId === draft.id ? "Deleting..." : "Confirm Delete"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 bg-white border border-brand-text text-xs font-bold uppercase cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.1);
                          setConfirmDeleteId(draft.id!);
                        }}
                        className="px-3 py-2 bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-brand-text text-xs font-bold uppercase cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Trash2 size={13} />
                        <span>Remove</span>
                      </button>
                    )}
                  </>
                )}

                {isDirty && !isCreatingNew && (
                  <button
                    type="button"
                    onClick={() => {
                      const saved = specimens.find((s) => s.id === selectedSpecimenId);
                      if (saved) openSpecimenInEditor(saved, artifacts);
                    }}
                    className="px-3 py-2 bg-brand-surface hover:bg-brand-bg border border-brand-text text-xs font-bold uppercase cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw size={13} />
                    <span>Discard</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveSpecimen}
                  className="px-5 py-2 bg-brand-accent hover:bg-brand-text text-white border-2 border-brand-text shadow-[2px_2px_0px_#050505] text-xs font-black uppercase cursor-pointer flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>
                    {saving
                      ? "Saving..."
                      : isCreatingNew
                      ? "Create Specimen"
                      : "Save Changes"}
                  </span>
                </button>
              </div>
            </div>

            {/* Full-Width 2-Column Editor Body: Left = Multi-Image Gallery, Right = Medium & Specifications */}
            <div className="p-5 sm:p-6 grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
              {/* LEFT COLUMN: MULTIPLE IMAGES GALLERY & UPLOADER */}
              <div className="xl:col-span-5 space-y-4">
                <div className="flex items-center justify-between border-b border-brand-text/20 pb-2">
                  <div>
                    <h4 className="text-sm font-black uppercase tracking-wide text-brand-text">
                      Images ({currentImages.length})
                    </h4>
                    <p className="text-xs text-brand-text/70">
                      Upload multiple angles at once. Image #1 is the primary cover.
                    </p>
                  </div>
                </div>

                {/* Multi-File Drag & Drop Zone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                    if (e.dataTransfer.files?.length) {
                      processUploadedFiles(e.dataTransfer.files);
                    }
                  }}
                  className={`border-2 border-dashed p-4 text-center transition-colors space-y-3 ${
                    isDragOver
                      ? "border-brand-accent bg-brand-accent/10"
                      : "border-brand-text/50 bg-brand-bg hover:border-brand-text"
                  }`}
                >
                  <input
                    ref={multiFileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    id="specimen-multi-upload"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        processUploadedFiles(e.target.files);
                      }
                    }}
                  />
                  <div className="space-y-1">
                    <Upload size={20} className="mx-auto text-brand-accent" />
                    <div className="text-xs font-black uppercase text-brand-text">
                      {uploadingCount > 0
                        ? `Optimizing ${uploadingCount} image${uploadingCount === 1 ? "" : "s"}...`
                        : "Drop multiple images here"}
                    </div>
                    <div className="text-[11px] text-brand-text/65">
                      PNG, JPG, or WebP · Multi-select supported
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <label
                      htmlFor="specimen-multi-upload"
                      className="px-4 py-2 bg-brand-text text-brand-bg hover:bg-brand-accent text-xs font-bold uppercase border border-brand-text cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ImageIcon size={14} />
                      <span>Choose Images</span>
                    </label>
                    {activeParentArtifact?.graphic && (
                      <button
                        type="button"
                        onClick={handleUseParentGraphic}
                        className="px-3 py-2 bg-brand-surface hover:bg-brand-text hover:text-brand-bg border border-brand-text text-xs font-bold uppercase cursor-pointer whitespace-nowrap"
                      >
                        + Parent Artwork
                      </button>
                    )}
                  </div>
                </div>

                {/* Add URL(s) */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <LinkIcon
                      size={13}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text/50 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={imageUrlInput}
                      onChange={(e) => setImageUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddImageUrls();
                        }
                      }}
                      placeholder="Paste image URL(s)..."
                      className="w-full bg-brand-bg border border-brand-text pl-8 pr-3 py-2 text-xs text-brand-text focus:outline-none focus:border-brand-accent"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddImageUrls}
                    disabled={!imageUrlInput.trim()}
                    className="px-3.5 py-2 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border border-brand-text text-xs font-bold uppercase cursor-pointer whitespace-nowrap disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>

                {/* Interactive Multi-Angle Image Grid */}
                {currentImages.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3">
                    {currentImages.map((imgUrl, idx) => {
                      const isCover = idx === 0;
                      const isThumb = draft.thumbnailImage === imgUrl;
                      const isFocused = idx === safeFocusedIdx;

                      return (
                        <div
                          key={`${imgUrl.slice(0, 32)}_${idx}`}
                          className={`border-2 bg-brand-bg flex flex-col justify-between transition-colors ${
                            isFocused ? "border-brand-accent" : "border-brand-text"
                          }`}
                        >
                          <div className="px-2 py-1 border-b border-brand-text/20 flex items-center justify-between gap-1 text-[10px] font-bold">
                            <span className="truncate">
                              {String(idx + 1).padStart(2, "0")} · {getAngleLabel(idx)}
                            </span>
                            {(isCover || isThumb) && (
                              <span className="text-[9px] uppercase shrink-0 text-brand-accent">
                                {isCover && isThumb ? "Cover·Thumb" : isCover ? "Cover" : "Thumb"}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => setFocusedImageIdx(idx)}
                            className="aspect-[4/3] w-full bg-white p-1.5 flex items-center justify-center overflow-hidden cursor-pointer"
                          >
                            <img
                              src={imgUrl}
                              alt={`${draft.medium || "Specimen"} ${getAngleLabel(idx)}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </button>

                          <div className="p-1.5 border-t border-brand-text/20 bg-brand-surface flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveImage(idx, -1)}
                                title="Move left"
                                className="p-1 bg-brand-bg border border-brand-text/60 hover:border-brand-text disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronLeft size={11} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === currentImages.length - 1}
                                onClick={() => handleMoveImage(idx, 1)}
                                title="Move right"
                                className="p-1 bg-brand-bg border border-brand-text/60 hover:border-brand-text disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronRight size={11} />
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              {!isCover && (
                                <button
                                  type="button"
                                  onClick={() => handleSetCoverImage(idx)}
                                  className="px-1.5 py-0.5 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border border-brand-text text-[9px] font-bold uppercase cursor-pointer"
                                  title="Make primary cover"
                                >
                                  Cover
                                </button>
                              )}
                              {!isThumb && (
                                <button
                                  type="button"
                                  onClick={() => handleSetThumbnailImage(imgUrl)}
                                  className="px-1.5 py-0.5 bg-brand-bg hover:bg-brand-accent hover:text-white border border-brand-text text-[9px] font-bold uppercase cursor-pointer"
                                  title="Set as thumbnail"
                                >
                                  <Star size={10} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoveImageAt(idx)}
                                className="p-1 bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-brand-text cursor-pointer"
                                title="Remove image"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border border-dashed border-brand-text/40 bg-brand-bg p-6 text-center text-xs text-brand-text/65">
                    No images attached yet. Upload files or add URLs above.
                  </div>
                )}
              </div>

              {/* RIGHT COLUMN: HIERARCHICAL MEDIUM SELECTION & SPECIMEN DETAILS */}
              <div className="xl:col-span-7 space-y-6">
                {/* A. CLEAN HIERARCHICAL MEDIUM SELECTOR (Category -> Medium) */}
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-brand-text/20 pb-2">
                    <h4 className="text-sm font-black uppercase tracking-wide text-brand-text">
                      Medium &amp; Cut
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.1);
                        handleSelectMedium(draft.medium || "T-Shirt", activeCategoryKey, true);
                        showNotification(
                          "success",
                          `Applied default cut, sizes, and material for ${draft.medium}.`
                        );
                      }}
                      className="text-xs font-bold text-brand-accent hover:underline cursor-pointer flex items-center gap-1 self-start sm:self-auto"
                    >
                      <Sparkles size={13} />
                      <span>Sync defaults for {draft.medium || "medium"}</span>
                    </button>
                  </div>

                  {/* Step 1: Category */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-brand-text/75 block">
                      Category
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {MEDIUM_CATEGORIES.map((cat) => {
                        const active = activeCategoryKey === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => handleSelectCategory(cat.id)}
                            className={`py-2 px-3 border-2 border-brand-text text-xs font-black uppercase cursor-pointer transition-colors ${
                              active
                                ? "bg-brand-text text-brand-bg shadow-[2px_2px_0px_#ff4500]"
                                : "bg-brand-bg text-brand-text hover:bg-white"
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Medium inside Selected Category */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-brand-text/75 block">
                      Medium ({MEDIUM_CATEGORIES.find((c) => c.id === activeCategoryKey)?.label})
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {activeCategoryMediums.map((medName) => {
                        const active =
                          !showCustomMediumInput &&
                          (draft.medium || "").toLowerCase() === medName.toLowerCase();
                        return (
                          <button
                            key={medName}
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.08);
                              setShowCustomMediumInput(false);
                              handleSelectMedium(medName, activeCategoryKey, isCreatingNew);
                            }}
                            className={`px-3.5 py-2 border-2 border-brand-text text-xs font-bold uppercase cursor-pointer transition-colors flex items-center gap-1.5 ${
                              active
                                ? "bg-brand-text text-brand-bg"
                                : "bg-brand-bg text-brand-text hover:bg-white"
                            }`}
                          >
                            {active && <Check size={12} />}
                            <span>{medName}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.08);
                          setShowCustomMediumInput((prev) => !prev);
                        }}
                        className={`px-3 py-2 border-2 border-dashed border-brand-text text-xs font-bold uppercase cursor-pointer ${
                          showCustomMediumInput
                            ? "bg-brand-accent text-white border-solid"
                            : "bg-brand-bg text-brand-text hover:bg-white"
                        }`}
                      >
                        + Custom Medium
                      </button>
                    </div>

                    {showCustomMediumInput && (
                      <input
                        type="text"
                        value={draft.medium || ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            medium: e.target.value,
                            mediumCategory: activeCategoryKey,
                          })
                        }
                        placeholder="Enter custom medium name (e.g. Work Jacket)..."
                        className="w-full mt-2 bg-brand-bg border border-brand-text px-3 py-2 text-xs font-bold text-brand-text"
                      />
                    )}
                  </div>

                  {/* Cut / Variant Type + SKU */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-brand-text/75 block">
                        Cut / Silhouette Type
                      </label>
                      <input
                        type="text"
                        value={draft.type || draft.garmentType || ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            type: e.target.value,
                            garmentType: e.target.value,
                          })
                        }
                        placeholder="Drop Shoulder / Heavyweight 450 GSM"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                      {activeMediumCfg.defaultGarmentTypes &&
                        activeMediumCfg.defaultGarmentTypes.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {activeMediumCfg.defaultGarmentTypes.map((presetCut) => (
                              <button
                                key={presetCut}
                                type="button"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    type: presetCut,
                                    garmentType: presetCut,
                                  })
                                }
                                className={`px-2 py-0.5 border text-[10px] font-bold cursor-pointer ${
                                  (draft.type || "") === presetCut
                                    ? "bg-brand-text text-brand-bg border-brand-text"
                                    : "bg-brand-bg text-brand-text/75 border-brand-text/30 hover:border-brand-text"
                                }`}
                              >
                                {presetCut}
                              </button>
                            ))}
                          </div>
                        )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-bold text-brand-text/75">
                          SKU Code
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const artCode = (activeParentArtifact?.artifactId || "SYM")
                              .replace(/[^A-Z0-9-]/gi, "")
                              .toUpperCase();
                            const medCode = (draft.medium || "SPC").slice(0, 3).toUpperCase();
                            const rand = Math.floor(10 + Math.random() * 89);
                            setDraft({ ...draft, sku: `${artCode}-${medCode}-${rand}` });
                          }}
                          className="text-[11px] font-bold text-brand-accent hover:underline cursor-pointer"
                        >
                          Generate SKU
                        </button>
                      </div>
                      <input
                        type="text"
                        value={draft.sku || ""}
                        onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs font-mono uppercase tabular-nums text-brand-text"
                      />
                    </div>
                  </div>
                </div>

                {/* B. PRICING, INVENTORY, AVAILABILITY RULE & REAL-TIME TRACKING */}
                <div className="space-y-4 pt-4 border-t border-brand-text/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-black uppercase tracking-wide text-brand-text">
                      Pricing &amp; Availability Rule
                    </h4>
                    {!isCreatingNew && draft.id && (
                      <div className="flex items-center gap-2 text-[11px] font-mono">
                        <span className="px-2 py-0.5 bg-brand-bg border border-brand-text/40 font-bold tabular-nums">
                          Tracked Claimed: {trackingMap[draft.id]?.claimedCount ?? 0}
                        </span>
                        {(trackingMap[draft.id]?.claimedCount ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={resettingClaims}
                            onClick={() => handleResetTrackedClaims(draft.id!, activeParentArtifact?.id)}
                            className="px-2 py-0.5 bg-brand-bg hover:bg-brand-accent hover:text-white border border-brand-text text-[10px] font-bold uppercase cursor-pointer disabled:opacity-50"
                          >
                            {resettingClaims ? "Resetting..." : "Reset Claims"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Rule Mode Selector */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          id: "limited_quantity",
                          title: "Strictly Limited Quantity",
                          desc: "Tracks remaining piece count individually (e.g. X of Y remaining).",
                        },
                        {
                          id: "release_window",
                          title: "Timed Release Window",
                          desc: "Displays live countdown & closes acquisition at deadline.",
                        },
                      ] as const
                    ).map((opt) => {
                      const active = resolveVariantRule(draft) === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              availabilityRule: opt.id,
                            })
                          }
                          className={`p-3 border-2 border-brand-text text-left cursor-pointer transition-colors ${
                            active
                              ? "bg-brand-text text-brand-bg shadow-[2px_2px_0px_#ff4500]"
                              : "bg-brand-bg text-brand-text hover:bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-black uppercase">
                            <span>{opt.title}</span>
                            {opt.id === "release_window" && <Clock size={13} className="shrink-0" />}
                          </div>
                          <p
                            className={`text-[10px] mt-1 ${
                              active ? "text-brand-bg/80" : "text-brand-text/65"
                            }`}
                          >
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Price (PKR)
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-brand-text/65 pointer-events-none">
                          PKR
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={pricePkrText}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9]/g, "");
                            setPricePkrText(digits);
                            setDraft({ ...draft, price: parsePkrInput(digits) });
                          }}
                          onBlur={() => {
                            setPricePkrText(pkrToInputString(draft.price));
                          }}
                          className="w-full bg-brand-bg border border-brand-text pl-11 pr-3 py-2 text-sm font-black tabular-nums text-brand-text"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Inventory Qty
                      </label>
                      <div className="flex items-center border border-brand-text bg-brand-bg">
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              inventory: Math.max(0, (draft.inventory ?? 0) - 1),
                            })
                          }
                          className="px-2.5 py-2 hover:bg-brand-surface border-r border-brand-text cursor-pointer"
                          aria-label="Decrease inventory"
                        >
                          <Minus size={13} />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={draft.inventory ?? 0}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              inventory: Math.max(0, parseInt(e.target.value, 10) || 0),
                            })
                          }
                          className="w-full text-center bg-transparent py-2 text-sm font-black tabular-nums text-brand-text focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              inventory: (draft.inventory ?? 0) + 1,
                            })
                          }
                          className="px-2.5 py-2 hover:bg-brand-surface border-l border-brand-text cursor-pointer"
                          aria-label="Increase inventory"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Status
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: "available", label: "Available" },
                            { id: "sold_out", label: "Sold Out" },
                            { id: "draft", label: "Draft" },
                            { id: "discontinued", label: "Archived" },
                          ] as const
                        ).map((st) => {
                          const active = (draft.status || "available") === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  status: st.id,
                                  availability: st.id !== "sold_out" && st.id !== "discontinued",
                                })
                              }
                              className={`py-2 px-2 border border-brand-text text-xs font-bold uppercase cursor-pointer transition-colors whitespace-nowrap ${
                                active
                                  ? st.id === "available"
                                    ? "bg-emerald-700 text-white"
                                    : st.id === "sold_out"
                                    ? "bg-red-700 text-white"
                                    : "bg-brand-text text-brand-bg"
                                  : "bg-brand-bg text-brand-text hover:bg-brand-surface"
                              }`}
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Rule-Specific Configuration */}
                  {resolveVariantRule(draft) === "release_window" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-brand-bg border border-brand-text/40 p-3.5">
                      <div>
                        <label className="text-xs font-bold text-brand-text/75 block mb-1">
                          Release Window Start (Optional)
                        </label>
                        <input
                          type="datetime-local"
                          value={isoToDatetimeLocalValue(draft.releaseWindowStart)}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              releaseWindowStart: datetimeLocalValueToIso(e.target.value),
                            })
                          }
                          className="w-full bg-brand-surface border border-brand-text px-3 py-2 text-xs text-brand-text"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-brand-text/75 block mb-1">
                          Release Window Deadline (Ends At)
                        </label>
                        <input
                          type="datetime-local"
                          value={isoToDatetimeLocalValue(draft.releaseWindowEnd)}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              releaseWindowEnd: datetimeLocalValueToIso(e.target.value),
                            })
                          }
                          className="w-full bg-brand-surface border border-brand-text px-3 py-2 text-xs text-brand-text"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-brand-bg border border-brand-text/40 p-3.5">
                      <div>
                        <label className="text-xs font-bold text-brand-text/75 block mb-1">
                          Edition Cap / Limited Quantity (Pieces)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draft.limitedQuantity ?? draft.inventory ?? 0}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              limitedQuantity: Math.max(0, parseInt(e.target.value, 10) || 0),
                            })
                          }
                          className="w-full bg-brand-surface border border-brand-text px-3 py-2 text-xs font-black tabular-nums text-brand-text"
                        />
                      </div>
                      <div className="flex items-end">
                        <p className="text-[11px] text-brand-text/65 leading-snug">
                          Live storefront subtracts tracked customer claims from Inventory Qty and compares against this total run size.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* B2. VARIANT DIFFERENTIATION (Focal Language, Typography, Inscription, Variant Code) */}
                <div className="space-y-4 pt-4 border-t border-brand-text/20">
                  <div>
                    <h4 className="text-sm font-black uppercase tracking-wide text-brand-text">
                      Variant Differentiation
                    </h4>
                    <p className="text-[11px] text-brand-text/65">
                      Optional fields distinguishing limited-edition variants of the same artifact while retaining core identity.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Variant Title (e.g. Arabic Kufic Edition)
                      </label>
                      <input
                        type="text"
                        value={draft.variantName || ""}
                        onChange={(e) => setDraft({ ...draft, variantName: e.target.value })}
                        placeholder="Urdu Script Edition / Oxide Wash"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Variant Code (e.g. V-01, AR-02)
                      </label>
                      <input
                        type="text"
                        value={draft.variantCode || ""}
                        onChange={(e) => setDraft({ ...draft, variantCode: e.target.value })}
                        placeholder="V-01"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs font-mono uppercase text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Focal Language
                      </label>
                      <input
                        type="text"
                        value={draft.focalLanguage || ""}
                        onChange={(e) => setDraft({ ...draft, focalLanguage: e.target.value })}
                        placeholder="Arabic / Urdu / English-Latin"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Typography / Script Style
                      </label>
                      <input
                        type="text"
                        value={draft.typography || ""}
                        onChange={(e) => setDraft({ ...draft, typography: e.target.value })}
                        placeholder="Square Kufic / Nastaliq / Archival Grotesque"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Variant Inscription (Optional)
                      </label>
                      <input
                        type="text"
                        value={draft.variantInscription || ""}
                        onChange={(e) => setDraft({ ...draft, variantInscription: e.target.value })}
                        placeholder="مقاومة / Custom script..."
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Design Distinction Note
                      </label>
                      <input
                        type="text"
                        value={draft.variantNotes || ""}
                        onChange={(e) => setDraft({ ...draft, variantNotes: e.target.value })}
                        placeholder="Tonal back inscription, woven neck script..."
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>
                  </div>
                </div>

                {/* C. SIZING & COLORWAY */}
                <div className="space-y-4 pt-4 border-t border-brand-text/20">
                  <h4 className="text-sm font-black uppercase tracking-wide text-brand-text">
                    Sizing &amp; Colorway
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-brand-text/75">
                          Available Sizes
                        </label>
                        <span className="text-[11px] tabular-nums text-brand-text/60">
                          {(draft.availableSizes || []).length} selected
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {Array.from(
                          new Set([...QUICK_SIZE_PRESETS, ...(draft.availableSizes || [])])
                        ).map((sz) => {
                          const selected = (draft.availableSizes || []).includes(sz);
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => toggleSizeOption(sz)}
                              className={`px-2.5 py-1.5 border border-brand-text text-xs font-bold cursor-pointer transition-colors ${
                                selected
                                  ? "bg-brand-text text-brand-bg"
                                  : "bg-brand-bg text-brand-text/75 hover:text-brand-text"
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customSizeInput}
                          onChange={(e) => setCustomSizeInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddCustomSize();
                            }
                          }}
                          placeholder="Add custom size..."
                          className="flex-1 bg-brand-bg border border-brand-text px-3 py-1.5 text-xs text-brand-text"
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomSize}
                          disabled={!customSizeInput.trim()}
                          className="px-3 py-1.5 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border border-brand-text text-xs font-bold uppercase cursor-pointer disabled:opacity-40"
                        >
                          Add
                        </button>
                      </div>

                      <div className="pt-3 border-t border-brand-text/15 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-brand-text/75">
                            Fabric Options
                          </label>
                          <span className="text-[11px] tabular-nums text-brand-text/60">
                            {(draft.availableFabrics || []).length} selected
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {Array.from(
                            new Set([...QUICK_FABRIC_PRESETS, ...(draft.availableFabrics || [])])
                          ).map((fab) => {
                            const selected = (draft.availableFabrics || []).includes(fab);
                            return (
                              <button
                                key={fab}
                                type="button"
                                onClick={() => toggleFabricOption(fab)}
                                className={`px-2.5 py-1.5 border border-brand-text text-xs font-bold cursor-pointer transition-colors ${
                                  selected
                                    ? "bg-brand-text text-brand-bg"
                                    : "bg-brand-bg text-brand-text/75 hover:text-brand-text"
                                }`}
                              >
                                {fab}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customFabricInput}
                            onChange={(e) => setCustomFabricInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddCustomFabric();
                              }
                            }}
                            placeholder="Add custom fabric..."
                            className="flex-1 bg-brand-bg border border-brand-text px-3 py-1.5 text-xs text-brand-text"
                          />
                          <button
                            type="button"
                            onClick={handleAddCustomFabric}
                            disabled={!customFabricInput.trim()}
                            className="px-3 py-1.5 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border border-brand-text text-xs font-bold uppercase cursor-pointer disabled:opacity-40"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <label className="text-xs font-bold text-brand-text/75 block">
                        Colorway &amp; Hex Swatch
                      </label>

                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draft.colorHex || "#1C1C1C"}
                          onChange={(e) => setDraft({ ...draft, colorHex: e.target.value })}
                          className="w-11 h-9 bg-brand-bg border border-brand-text p-0.5 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={draft.color || ""}
                          onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                          placeholder="Charcoal Black"
                          className="flex-1 bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_COLOR_PRESETS.map((preset) => {
                          const active =
                            (draft.color || "").toLowerCase() === preset.name.toLowerCase();
                          return (
                            <button
                              key={preset.name}
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  color: preset.name,
                                  colorHex: preset.hex,
                                })
                              }
                              className={`px-2 py-1 border border-brand-text text-[11px] font-bold cursor-pointer flex items-center gap-1.5 ${
                                active
                                  ? "bg-brand-text text-brand-bg"
                                  : "bg-brand-bg text-brand-text hover:bg-brand-surface"
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 border border-brand-text/60 inline-block shrink-0"
                                style={{ backgroundColor: preset.hex }}
                              />
                              <span>{preset.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* D. MATERIAL & PHYSICAL SPECIFICATIONS */}
                <div className="space-y-4 pt-4 border-t border-brand-text/20">
                  <h4 className="text-sm font-black uppercase tracking-wide text-brand-text">
                    Material &amp; Physical Specifications
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Material Specification
                      </label>
                      <input
                        type="text"
                        value={draft.material || ""}
                        onChange={(e) => setDraft({ ...draft, material: e.target.value })}
                        placeholder="400 GSM 100% Combed Organic Cotton"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Weight / Gauge
                      </label>
                      <input
                        type="text"
                        value={draft.weight || ""}
                        onChange={(e) => setDraft({ ...draft, weight: e.target.value })}
                        placeholder="400 GSM Archival Jersey"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Fit / Silhouette
                      </label>
                      <input
                        type="text"
                        value={draft.fit || ""}
                        onChange={(e) => setDraft({ ...draft, fit: e.target.value })}
                        placeholder="Boxy Drop Shoulder"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Print / Craft Method
                      </label>
                      <input
                        type="text"
                        value={draft.printMethod || ""}
                        onChange={(e) => setDraft({ ...draft, printMethod: e.target.value })}
                        placeholder="High-Density Screen Print"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Edition / Batch Label
                      </label>
                      <input
                        type="text"
                        value={draft.edition || ""}
                        onChange={(e) => setDraft({ ...draft, edition: e.target.value })}
                        placeholder="050 SPECIMENS // SERIES 01"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Finish / Glaze (Optional)
                      </label>
                      <input
                        type="text"
                        value={draft.finish || ""}
                        onChange={(e) => setDraft({ ...draft, finish: e.target.value })}
                        placeholder="Matte Basalt Glaze / Brass Clasp"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Dimensions (Optional)
                      </label>
                      <input
                        type="text"
                        value={draft.dimensions || ""}
                        onChange={(e) => setDraft({ ...draft, dimensions: e.target.value })}
                        placeholder="42cm x 38cm x 10cm"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-brand-text/75 block mb-1">
                        Capacity (Optional — Vessels)
                      </label>
                      <input
                        type="text"
                        value={draft.capacity || ""}
                        onChange={(e) => setDraft({ ...draft, capacity: e.target.value })}
                        placeholder="380ml (13oz)"
                        className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-brand-text/75 block mb-1">
                      Care Instructions
                    </label>
                    <input
                      type="text"
                      value={draft.careInstructions || ""}
                      onChange={(e) => setDraft({ ...draft, careInstructions: e.target.value })}
                      placeholder="Machine wash cold inside out // Air dry"
                      className="w-full bg-brand-bg border border-brand-text px-3 py-2 text-xs text-brand-text"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Action Footer */}
            <div className="p-4 sm:p-5 border-t-2 border-brand-text bg-brand-bg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-brand-text/75">
                <button
                  type="button"
                  onClick={() => copySpecimenJson(draft)}
                  className="px-3 py-1.5 border border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy size={12} />
                  <span>Copy JSON</span>
                </button>
                <span className="tabular-nums">
                  {activeParentArtifact?.name} · {draft.medium} · {formatPkr(draft.price)} ·{" "}
                  {currentImages.length} image
                  {currentImages.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="flex items-center gap-2.5 self-end sm:self-auto">
                {isCreatingNew && artifactSpecimens.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openSpecimenInEditor(artifactSpecimens[0], artifacts)}
                    className="px-4 py-2 bg-brand-surface border border-brand-text text-xs font-bold uppercase cursor-pointer hover:bg-brand-text hover:text-brand-bg"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveSpecimen}
                  className="px-5 py-2.5 bg-brand-accent hover:bg-brand-text text-white font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[3px_3px_0px_#050505] cursor-pointer flex items-center gap-2 disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>
                    {saving
                      ? "Saving..."
                      : isCreatingNew
                      ? "Create Specimen"
                      : "Save Specimen"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-12 text-center space-y-4">
            <p className="text-sm font-bold text-brand-text/75">
              {artifacts.length === 0
                ? "No artifacts exist yet. Create an artifact in the Artifacts tab first."
                : "Select a specimen above or create a new specimen."}
            </p>
            {artifacts.length > 0 && (
              <button
                type="button"
                onClick={() => handleRequestCreateNew(artifacts[0])}
                className="px-5 py-2.5 bg-brand-accent text-white font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[3px_3px_0px_#050505] inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus size={14} />
                <span>Create First Specimen</span>
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
