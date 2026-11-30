import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Artifact,
  ArtifactWithSpecimens,
  Specimen,
  SpecimenStatus,
} from "../types";
import {
  fetchArtifactsWithSpecimens,
  saveSpecimen,
  deleteSpecimen,
  CANONICAL_SPECIMEN_MEDIUMS,
  getMediumConfig,
  formatArtifactSequenceLabel,
  getArtifactVisibilityTag,
  FIRESTORE_DATABASE_ID,
} from "../lib/artifactService";
import { clearFirestoreQuotaExceeded } from "../lib/firestoreCircuitBreaker";
import { processFileToCompressedDataUrl } from "../lib/imageOptimization";
import { soundManager } from "../lib/soundEffects";
import {
  RefreshCw,
  Upload,
  Check,
  X,
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Lock,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Copy,
  Eye,
  Tag,
} from "lucide-react";

interface OwnerSpecimenEditorTabProps {
  initialArtifactId?: string | null;
  onDataChanged?: () => void;
  onNotify?: (type: "success" | "error", message: string) => void;
  onJumpToArtifacts?: () => void;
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
  return raw;
}

const DEFAULT_SIZES_BY_CATEGORY: Record<string, string[]> = {
  wear: ["S", "M", "L", "XL", "2XL"],
  headwear: ["One Size // Adjustable Brass Clasp"],
  vessels: ["380ml / 13oz"],
  carry: ["Standard Utility // 42cm x 38cm"],
  objects: ["One Size"],
};

export default function OwnerSpecimenEditorTab({
  initialArtifactId,
  onDataChanged,
  onNotify,
  onJumpToArtifacts,
}: OwnerSpecimenEditorTabProps) {
  const [artifactsWithSpecs, setArtifactsWithSpecs] = useState<ArtifactWithSpecimens[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Selection State: Step 1 (Artifact) -> Step 2 (Specimen Kind/Medium)
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>(initialArtifactId || "");
  const [selectedMediumKey, setSelectedMediumKey] = useState<string>(CANONICAL_SPECIMEN_MEDIUMS[0].name);
  const [customMediumName, setCustomMediumName] = useState<string>("");
  const [isCustomMediumMode, setIsCustomMediumMode] = useState<boolean>(false);

  // Form state strictly for the Specimen record (never modifies parent Artifact settings)
  const [specForm, setSpecForm] = useState<Partial<Specimen>>({});
  const [existingSpecimenId, setExistingSpecimenId] = useState<string | null>(null);
  const [customImageUrl, setCustomImageUrl] = useState<string>("");
  const [newSizeInput, setNewSizeInput] = useState<string>("");
  const [newColorName, setNewColorName] = useState<string>("");
  const [newColorHex, setNewColorHex] = useState<string>("#1C1C1C");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (type: "success" | "error", message: string) => {
    if (onNotify) {
      onNotify(type, message);
    }
  };

  const loadArtifactsRegistry = async (forceServer: boolean = true) => {
    setLoading(true);
    if (forceServer) {
      clearFirestoreQuotaExceeded();
    }
    try {
      const data = await fetchArtifactsWithSpecimens(forceServer);
      setArtifactsWithSpecs(data);

      setSelectedArtifactId((prev) => {
        if (initialArtifactId && data.some((a) => a.id === initialArtifactId)) {
          return initialArtifactId;
        }
        if (prev && data.some((a) => a.id === prev)) {
          return prev;
        }
        return data[0]?.id || "";
      });
    } catch (err: any) {
      console.error("Failed to load artifacts for specimen editor:", err);
      notify("error", "Failed to load current artifacts registry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadArtifactsRegistry(true);
  }, []);

  useEffect(() => {
    if (initialArtifactId && artifactsWithSpecs.some((a) => a.id === initialArtifactId)) {
      setSelectedArtifactId(initialArtifactId);
    }
  }, [initialArtifactId, artifactsWithSpecs]);

  // Keep synchronized when artifacts are created/edited in the Artifacts tab
  useEffect(() => {
    const handleUpdated = () => {
      loadArtifactsRegistry(false);
    };
    window.addEventListener("sym_artifacts_updated", handleUpdated);
    return () => window.removeEventListener("sym_artifacts_updated", handleUpdated);
  }, []);

  const selectedArtifact = useMemo(
    () => artifactsWithSpecs.find((a) => a.id === selectedArtifactId) || null,
    [artifactsWithSpecs, selectedArtifactId]
  );

  // Build list of available specimen medium kinds (Canonical 6 + any custom ones on this artifact)
  const specimenKindOptions = useMemo(() => {
    const canonicalNames = CANONICAL_SPECIMEN_MEDIUMS.map((m) => m.name);
    const extraCustom: string[] = [];
    if (selectedArtifact?.specimens) {
      selectedArtifact.specimens.forEach((s) => {
        const sKey = normalizeMediumKey(s.medium);
        const alreadyCanonical = canonicalNames.some((c) => normalizeMediumKey(c) === sKey);
        if (!alreadyCanonical && s.medium && !extraCustom.some((e) => normalizeMediumKey(e) === sKey)) {
          extraCustom.push(s.medium);
        }
      });
    }
    return [...canonicalNames, ...extraCustom];
  }, [selectedArtifact]);

  // Check if selected medium already exists on selected artifact, and load it (or prepare fresh defaults)
  useEffect(() => {
    if (!selectedArtifact) {
      setExistingSpecimenId(null);
      setSpecForm({});
      return;
    }

    const activeMediumLabel = isCustomMediumMode
      ? customMediumName.trim() || "Custom Specimen"
      : selectedMediumKey;
    const targetKey = normalizeMediumKey(activeMediumLabel);

    const matched = (selectedArtifact.specimens || []).find(
      (s) => normalizeMediumKey(s.medium) === targetKey
    );

    if (matched) {
      setExistingSpecimenId(matched.id);
      setConfirmDeleteOpen(false);
      setSpecForm({
        ...matched,
        parentArtifactId: selectedArtifact.id,
        images: Array.isArray(matched.images) ? [...matched.images] : [],
        availableSizes: Array.isArray(matched.availableSizes) ? [...matched.availableSizes] : [],
        availableColors: Array.isArray(matched.availableColors) ? [...matched.availableColors] : [],
      });
    } else {
      setExistingSpecimenId(null);
      setConfirmDeleteOpen(false);
      const medConfig = getMediumConfig(activeMediumLabel);
      const medShortCode = activeMediumLabel
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 3)
        .toUpperCase() || "SPC";
      setSpecForm({
        id: `spec_${selectedArtifact.id}_${targetKey}_${Date.now().toString().slice(-4)}`,
        parentArtifactId: selectedArtifact.id,
        medium: activeMediumLabel,
        mediumCategory: medConfig.category,
        type: medConfig.defaultGarmentTypes?.[0] || "Heavyweight Archival",
        garmentType: medConfig.defaultGarmentTypes?.[0] || "Heavyweight Archival",
        sku: `${selectedArtifact.artifactId || "SYM"}-${medShortCode}`,
        price: medConfig.defaultPrice || 4200,
        inventory: 25,
        availability: true,
        status: "available",
        images: [],
        color: "Carbon Black",
        colorHex: "#1C1C1C",
        availableColors: [{ id: "carbon", name: "Carbon Black", hex: "#1C1C1C" }],
        availableSizes: medConfig.defaultSizes || DEFAULT_SIZES_BY_CATEGORY[medConfig.category] || ["S", "M", "L", "XL"],
        material: "",
        weight: "",
        fabricGsm: "",
        fit: "",
        printMethod: "High-Density Screen Print",
        edition: "050 SPECIMENS // SERIES 01",
        editionDetails: "Archival Studio Allocation",
        careInstructions: "Machine wash cold inside out // Air dry",
        finish: "",
        dimensions: "",
        capacity: "",
      });
    }
  }, [selectedArtifact, selectedMediumKey, isCustomMediumMode, customMediumName]);

  const handleUploadSpecimenImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const imageFiles = (Array.from(files) as File[]).filter((f) => f.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      notify("error", "Please select valid image files (PNG, JPG, WEBP).");
      return;
    }

    try {
      const compressedList: string[] = [];
      for (const file of imageFiles) {
        const dataUrl = await processFileToCompressedDataUrl(file, 1400, 0.88);
        compressedList.push(dataUrl);
      }
      setSpecForm((prev) => ({
        ...prev,
        images: [...(prev.images || []), ...compressedList],
      }));
      soundManager.playSuccess(0.1);
      notify("success", `${compressedList.length} showcase image(s) staged.`);
    } catch (err: any) {
      notify("error", "Failed to process image: " + (err?.message || "Unknown error"));
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleAddImageUrl = () => {
    const url = customImageUrl.trim();
    if (!url) return;
    setSpecForm((prev) => ({
      ...prev,
      images: [...(prev.images || []), url],
    }));
    setCustomImageUrl("");
    soundManager.playClick(0.08);
  };

  const handleMoveImage = (index: number, direction: -1 | 1) => {
    setSpecForm((prev) => {
      const list = [...(prev.images || [])];
      const targetIdx = index + direction;
      if (targetIdx < 0 || targetIdx >= list.length) return prev;
      const [item] = list.splice(index, 1);
      list.splice(targetIdx, 0, item);
      return { ...prev, images: list };
    });
  };

  const handleSetPrimaryThumb = (index: number) => {
    setSpecForm((prev) => {
      const list = [...(prev.images || [])];
      if (index <= 0 || index >= list.length) return prev;
      const [picked] = list.splice(index, 1);
      list.unshift(picked);
      return { ...prev, images: list };
    });
    soundManager.playToggle(0.06);
  };

  const handleRemoveImage = (index: number) => {
    setSpecForm((prev) => ({
      ...prev,
      images: (prev.images || []).filter((_, i) => i !== index),
    }));
  };

  const handleToggleSize = (sizeLabel: string) => {
    setSpecForm((prev) => {
      const current = prev.availableSizes || [];
      const exists = current.includes(sizeLabel);
      return {
        ...prev,
        availableSizes: exists ? current.filter((s) => s !== sizeLabel) : [...current, sizeLabel],
      };
    });
  };

  const handleAddCustomSize = () => {
    const trimmed = newSizeInput.trim();
    if (!trimmed) return;
    setSpecForm((prev) => {
      const current = prev.availableSizes || [];
      if (current.includes(trimmed)) return prev;
      return { ...prev, availableSizes: [...current, trimmed] };
    });
    setNewSizeInput("");
  };

  const handleAddColorway = () => {
    const nameTrim = newColorName.trim();
    if (!nameTrim) return;
    const hex = newColorHex.trim() || "#1C1C1C";
    setSpecForm((prev) => {
      const current = prev.availableColors || [];
      const id = nameTrim.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      if (current.some((c) => c.name.toLowerCase() === nameTrim.toLowerCase())) return prev;
      return {
        ...prev,
        availableColors: [...current, { id, name: nameTrim, hex }],
      };
    });
    setNewColorName("");
  };

  const handleRemoveColorway = (idx: number) => {
    setSpecForm((prev) => ({
      ...prev,
      availableColors: (prev.availableColors || []).filter((_, i) => i !== idx),
    }));
  };

  const handleSaveSpecimenOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedArtifact) {
      notify("error", "Please select a parent Artifact first.");
      return;
    }

    const mediumValue = (
      isCustomMediumMode ? customMediumName.trim() : selectedMediumKey
    ).trim();

    if (!mediumValue) {
      notify("error", "Specimen medium kind is required.");
      return;
    }

    if (typeof specForm.price !== "number" || specForm.price <= 0) {
      notify("error", "Please specify a valid specimen price (PKR).");
      return;
    }

    setSaving(true);
    soundManager.playClick(0.15);
    clearFirestoreQuotaExceeded();

    try {
      const specimenPayload: Specimen = {
        ...(specForm as Specimen),
        id: existingSpecimenId || specForm.id || `spec_${selectedArtifact.id}_${Date.now()}`,
        parentArtifactId: selectedArtifact.id,
        artifactName: selectedArtifact.name || "",
        artifactGraphic: selectedArtifact.graphic || "",
        artifactInscription: selectedArtifact.inscription || "",
        medium: mediumValue,
        mediumCategory: specForm.mediumCategory || getMediumConfig(mediumValue).category,
        type: specForm.garmentType || specForm.type || "Standard",
        garmentType: specForm.garmentType || specForm.type || "Standard",
        sku: (specForm.sku || `${selectedArtifact.artifactId || "SYM"}-${mediumValue.slice(0, 3).toUpperCase()}`).trim(),
        price: Number(specForm.price),
        inventory: Number(specForm.inventory ?? 0),
        availability: specForm.status === "sold_out" || specForm.status === "discontinued" ? false : (specForm.availability ?? true),
        status: (specForm.status || "available") as SpecimenStatus,
        images: Array.isArray(specForm.images) ? specForm.images.filter(Boolean) : [],
      };

      const saved = await saveSpecimen(specimenPayload);
      setExistingSpecimenId(saved.id);
      if (isCustomMediumMode) {
        setSelectedMediumKey(saved.medium);
        setIsCustomMediumMode(false);
        setCustomMediumName("");
      }

      await loadArtifactsRegistry(true);
      if (onDataChanged) onDataChanged();
      soundManager.playSuccess(0.14);
      notify(
        "success",
        `${existingSpecimenId ? "UPDATED" : "CREATED"} ${saved.medium.toUpperCase()} SPECIMEN UNDER ${selectedArtifact.artifactId || selectedArtifact.name} (MAIN ARTIFACT UNCHANGED)`
      );
    } catch (err: any) {
      console.error("Failed to save specimen:", err);
      notify("error", "Failed to save specimen: " + (err?.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCurrentSpecimen = async () => {
    if (!existingSpecimenId || !selectedArtifact) return;
    setDeleting(true);
    soundManager.playClick(0.14);
    try {
      await deleteSpecimen(existingSpecimenId);
      setConfirmDeleteOpen(false);
      await loadArtifactsRegistry(true);
      if (onDataChanged) onDataChanged();
      soundManager.playSuccess(0.1);
      notify("success", `Removed specimen from ${selectedArtifact.artifactId || selectedArtifact.name}. Parent Artifact unchanged.`);
    } catch (err: any) {
      notify("error", "Failed to delete specimen: " + (err?.message || "Unknown error"));
    } finally {
      setDeleting(false);
    }
  };

  const handleCopySpecimenJson = () => {
    const jsonPayload = {
      id: existingSpecimenId || specForm.id || `spec_${Date.now()}`,
      parentArtifactId: selectedArtifact?.id || "",
      medium: specForm.medium || selectedMediumKey,
      mediumCategory: specForm.mediumCategory || "wear",
      type: specForm.garmentType || specForm.type || "Standard",
      sku: specForm.sku || "",
      price: specForm.price || 4200,
      inventory: specForm.inventory ?? 25,
      availability: specForm.availability ?? true,
      status: specForm.status || "available",
      color: specForm.color || "Carbon Black",
      colorHex: specForm.colorHex || "#1C1C1C",
      availableColors: specForm.availableColors || [],
      availableSizes: specForm.availableSizes || [],
      material: specForm.material || "",
      weight: specForm.weight || "",
      fabricGsm: specForm.fabricGsm || "",
      fit: specForm.fit || "",
      printMethod: specForm.printMethod || "",
      edition: specForm.edition || "",
      editionDetails: specForm.editionDetails || "",
      careInstructions: specForm.careInstructions || "",
      finish: specForm.finish || "",
      dimensions: specForm.dimensions || "",
      capacity: specForm.capacity || "",
      images: specForm.images || [],
    };
    try {
      navigator.clipboard.writeText(JSON.stringify(jsonPayload, null, 2));
      soundManager.playSuccess(0.1);
      notify("success", "Copied specimen.json to clipboard.");
    } catch {
      notify("error", "Clipboard permission unavailable.");
    }
  };

  const activeMediumConfig = getMediumConfig(isCustomMediumMode ? customMediumName : selectedMediumKey);
  const showcaseImages = specForm.images || [];
  const primaryThumb = showcaseImages[0] || "";
  const visibilityTag = selectedArtifact ? getArtifactVisibilityTag(selectedArtifact) : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 space-y-6 font-mono select-none">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-brand-text pb-5">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-brand-accent bg-brand-accent/10 px-2.5 py-1 border border-brand-accent/30 inline-flex items-center gap-1.5">
            <Layers size={11} />
            <span>ISOLATED SPECIMEN EDITOR // PARENT ARTIFACT SETTINGS PROTECTED</span>
          </span>
          <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-brand-text mt-2">
            ARTIFACT SPECIMENS &amp; SHOWCASE STUDIO
          </h2>
          <p className="text-xs text-brand-text/70 mt-1 uppercase">
            // SELECT AN ARTIFACT → PICK SPECIMEN KIND → EDIT SHOWCASE IMAGES &amp; SPECS (MAIN ARTIFACT UNCHANGED)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onJumpToArtifacts && (
            <button
              type="button"
              onClick={onJumpToArtifacts}
              className="px-3.5 py-2.5 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-xs font-black uppercase transition-all shadow-[2px_2px_0px_#050505] cursor-pointer"
            >
              ← ALL ARTIFACTS
            </button>
          )}
          <button
            type="button"
            onClick={() => loadArtifactsRegistry(true)}
            disabled={loading}
            title={`Force live sync from Firestore database ${FIRESTORE_DATABASE_ID} + GitHub Repo`}
            className="px-4 py-2.5 border-2 border-brand-text bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white text-xs font-black uppercase transition-all shadow-[3px_3px_0px_#050505] flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            <span>{loading ? "SYNCING..." : "SYNC ARTIFACTS"}</span>
          </button>
        </div>
      </div>

      {/* Step 1 & Step 2 Selector Panel */}
      <div className="border-2 border-brand-text bg-brand-surface p-5 sm:p-6 shadow-[4px_4px_0px_#050505] space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* STEP 1: Parent Artifact Dropdown */}
          <div className="lg:col-span-6 space-y-2">
            <label className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-brand-accent">
              <span>STEP 01 // SELECT ARTIFACT ({artifactsWithSpecs.length} CURRENT)</span>
              <span className="text-brand-text/60">LIVE DB + REPO</span>
            </label>
            <select
              value={selectedArtifactId}
              onChange={(e) => {
                soundManager.playClick(0.08);
                setSelectedArtifactId(e.target.value);
              }}
              disabled={loading || artifactsWithSpecs.length === 0}
              className="w-full px-3.5 py-3 bg-brand-bg border-2 border-brand-text text-xs sm:text-sm font-mono font-black uppercase tracking-wide focus:outline-none focus:ring-2 focus:ring-brand-accent cursor-pointer"
            >
              {artifactsWithSpecs.length === 0 ? (
                <option value="">NO ARTIFACTS IN REGISTRY YET</option>
              ) : (
                artifactsWithSpecs.map((art, idx) => {
                  const labelCode = art.artifactId || formatArtifactSequenceLabel(art, idx);
                  const displayName = art.name || formatArtifactSequenceLabel(art, idx);
                  const statusLabel = (art.status || "published").toUpperCase().replace(/_/g, " ");
                  const specCount = art.specimens?.length || 0;
                  return (
                    <option key={art.id} value={art.id}>
                      {labelCode} — {displayName} [{statusLabel}] ({specCount} SPECIMENS)
                    </option>
                  );
                })
              )}
            </select>

            {/* Locked Parent Artifact Info Strip */}
            {selectedArtifact && (
              <div className="p-3 bg-brand-bg border-2 border-brand-text/40 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 border border-brand-text bg-black shrink-0 overflow-hidden">
                    <img
                      src={selectedArtifact.graphic || selectedArtifact.images?.[0] || "/Logo_NoName.jpg"}
                      alt={selectedArtifact.name || "Artifact"}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-black text-brand-accent">
                        {selectedArtifact.artifactId}
                      </span>
                      {visibilityTag ? (
                        <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 border ${visibilityTag.badgeClass}`}>
                          {visibilityTag.label}
                        </span>
                      ) : (
                        <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-emerald-600 text-white border border-brand-text">
                          PUBLISHED
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-black uppercase text-brand-text truncate">
                      {selectedArtifact.name || formatArtifactSequenceLabel(selectedArtifact, 0)}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 bg-brand-surface border border-brand-text/40 text-[9px] font-black uppercase text-brand-text/70">
                  <Lock size={10} className="text-brand-accent" />
                  <span>LOCKED</span>
                </span>
              </div>
            )}
          </div>

          {/* STEP 2: Choose Specimen Kind */}
          <div className="lg:col-span-6 space-y-2">
            <label className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-brand-accent">
              <span>STEP 02 // CHOOSE SPECIMEN KIND TO CHECK &amp; EDIT</span>
              <span className="text-brand-text/60">
                {selectedArtifact?.specimens?.length || 0} ATTACHED
              </span>
            </label>

            <select
              value={isCustomMediumMode ? "__custom__" : selectedMediumKey}
              onChange={(e) => {
                soundManager.playClick(0.08);
                if (e.target.value === "__custom__") {
                  setIsCustomMediumMode(true);
                } else {
                  setIsCustomMediumMode(false);
                  setSelectedMediumKey(e.target.value);
                }
              }}
              disabled={!selectedArtifact}
              className="w-full px-3.5 py-3 bg-brand-bg border-2 border-brand-text text-xs sm:text-sm font-mono font-black uppercase tracking-wide focus:outline-none focus:ring-2 focus:ring-brand-accent cursor-pointer"
            >
              {specimenKindOptions.map((medName) => {
                const exists = (selectedArtifact?.specimens || []).some(
                  (s) => normalizeMediumKey(s.medium) === normalizeMediumKey(medName)
                );
                return (
                  <option key={medName} value={medName}>
                    {medName.toUpperCase()} — {exists ? "✓ EXISTING SPECIMEN (EDIT)" : "+ NOT CREATED YET (CREATE)"}
                  </option>
                );
              })}
              <option value="__custom__">+ CUSTOM SPECIMEN KIND...</option>
            </select>

            {isCustomMediumMode && (
              <input
                type="text"
                value={customMediumName}
                onChange={(e) => setCustomMediumName(e.target.value)}
                placeholder="Enter custom specimen kind (e.g. Oversized Sweatshirt)"
                className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-accent text-xs font-mono font-bold uppercase focus:outline-none"
              />
            )}

            {/* Quick Kind Status Pills */}
            {selectedArtifact && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {specimenKindOptions.map((medName) => {
                  const matchedSpec = (selectedArtifact.specimens || []).find(
                    (s) => normalizeMediumKey(s.medium) === normalizeMediumKey(medName)
                  );
                  const isActive =
                    !isCustomMediumMode &&
                    normalizeMediumKey(selectedMediumKey) === normalizeMediumKey(medName);
                  return (
                    <button
                      key={medName}
                      type="button"
                      onClick={() => {
                        soundManager.playToggle(0.06);
                        setIsCustomMediumMode(false);
                        setSelectedMediumKey(medName);
                      }}
                      className={`px-2.5 py-1.5 text-[9.5px] font-black uppercase border-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                        isActive
                          ? "bg-brand-text text-brand-bg border-brand-text shadow-[2px_2px_0px_#ff4500]"
                          : matchedSpec
                            ? "bg-emerald-500/10 border-emerald-600/60 text-brand-text hover:border-brand-text"
                            : "bg-brand-bg border-brand-text/30 text-brand-text/65 hover:border-brand-text"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 ${
                          matchedSpec ? "bg-emerald-500" : "bg-brand-text/30"
                        }`}
                      />
                      <span>{medName}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Auto-Detection Status Banner */}
        {selectedArtifact && (
          <div
            className={`p-3.5 border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
              existingSpecimenId
                ? "bg-emerald-500/10 border-emerald-600 text-brand-text"
                : "bg-brand-accent/10 border-brand-accent text-brand-text"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {existingSpecimenId ? (
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              ) : (
                <Plus size={16} className="text-brand-accent shrink-0" />
              )}
              <div>
                <span className="font-black uppercase">
                  {existingSpecimenId
                    ? `EXISTING SPECIMEN FOUND // EDITING "${(specForm.medium || selectedMediumKey).toUpperCase()}" (${specForm.sku || "NO SKU"})`
                    : `NEW SPECIMEN SLOT // NO "${(isCustomMediumMode ? customMediumName || "CUSTOM" : selectedMediumKey).toUpperCase()}" UNDER ${selectedArtifact.artifactId} YET`}
                </span>
                <p className="text-[10px] text-brand-text/70 uppercase mt-0.5">
                  Saving updates ONLY this Specimen record. Main Artifact name, central graphic, lifecycle stage &amp; pillars remain untouched.
                </p>
              </div>
            </div>

            {existingSpecimenId && (
              <div className="flex items-center gap-2 shrink-0">
                {!confirmDeleteOpen ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="px-2.5 py-1.5 border border-red-600 text-red-600 hover:bg-red-600 hover:text-white text-[10px] font-black uppercase transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Trash2 size={11} />
                    <span>REMOVE SPECIMEN</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 bg-red-600 text-white px-2.5 py-1 border border-brand-text">
                    <span className="text-[9px] font-black uppercase">DELETE?</span>
                    <button
                      type="button"
                      onClick={handleDeleteCurrentSpecimen}
                      disabled={deleting}
                      className="px-2 py-0.5 bg-black text-white text-[9px] font-black uppercase cursor-pointer"
                    >
                      {deleting ? "..." : "YES"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="px-2 py-0.5 bg-white text-black text-[9px] font-black uppercase cursor-pointer"
                    >
                      NO
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Editor + Showcase Preview */}
      {selectedArtifact ? (
        <form onSubmit={handleSaveSpecimenOnly} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT COLUMN: Specimen Showcase Images & Specimen Options */}
          <div className="lg:col-span-7 space-y-6">
            {/* Showcase Images Section */}
            <div className="border-2 border-brand-text bg-brand-surface p-5 sm:p-6 shadow-[4px_4px_0px_#050505] space-y-4">
              <div className="border-b-2 border-brand-text pb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-brand-text">
                    1. SPECIMEN SHOWCASE IMAGES
                  </h3>
                  <p className="text-[10px] text-brand-text/65 uppercase mt-0.5">
                    1ST IMAGE = SPECIMEN THUMBNAIL • IMAGES 2+ = MULTI-ANGLE SHOWCASE GALLERY
                  </p>
                </div>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-brand-bg border border-brand-text">
                  {showcaseImages.length} IMAGE{showcaseImages.length === 1 ? "" : "S"}
                </span>
              </div>

              {/* Upload Dropzone */}
              <div className="p-4 border-2 border-dashed border-brand-text bg-brand-bg text-center space-y-2.5">
                <ImageIcon size={24} className="mx-auto text-brand-text/45" />
                <p className="text-[10px] font-bold uppercase text-brand-text/75">
                  UPLOAD SPECIMEN ANGLES / MOCKUPS (PNG, JPG, WEBP)
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleUploadSpecimenImages}
                  className="hidden"
                  id="specimen-tab-file-upload"
                />
                <label
                  htmlFor="specimen-tab-file-upload"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white text-[10px] font-black uppercase border-2 border-brand-text shadow-[2px_2px_0px_#050505] cursor-pointer transition-colors"
                >
                  <Upload size={12} />
                  <span>UPLOAD SHOWCASE IMAGES</span>
                </label>
              </div>

              {/* Add External URL */}
              <div className="flex gap-2">
                <input
                  type="url"
                  value={customImageUrl}
                  onChange={(e) => setCustomImageUrl(e.target.value)}
                  placeholder="OR PASTE IMAGE URL (HTTPS://...)"
                  className="flex-1 px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono focus:outline-none focus:ring-1 focus:ring-brand-accent"
                />
                <button
                  type="button"
                  onClick={handleAddImageUrl}
                  className="px-4 py-2 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-[10px] font-black uppercase cursor-pointer transition-colors"
                >
                  + ADD URL
                </button>
              </div>

              {/* Showcase Images Grid */}
              {showcaseImages.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                  {showcaseImages.map((imgUrl, idx) => (
                    <div
                      key={`${idx}-${imgUrl.slice(0, 24)}`}
                      className={`border-2 bg-brand-bg flex flex-col justify-between overflow-hidden ${
                        idx === 0 ? "border-brand-accent ring-1 ring-brand-accent" : "border-brand-text"
                      }`}
                    >
                      <div className="relative aspect-square bg-black/5 overflow-hidden flex items-center justify-center">
                        <img
                          src={imgUrl}
                          alt={`Showcase angle ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain p-1"
                        />
                        <span
                          className={`absolute top-1 left-1 text-[8px] font-black uppercase px-1.5 py-0.5 border border-brand-text ${
                            idx === 0
                              ? "bg-brand-accent text-white"
                              : "bg-brand-surface text-brand-text"
                          }`}
                        >
                          {idx === 0 ? "1ST // THUMB" : `SHOWCASE 0${idx + 1}`}
                        </span>
                      </div>

                      <div className="p-1.5 border-t border-brand-text/20 bg-brand-surface flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveImage(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 border border-brand-text/40 disabled:opacity-30 hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                            title="Move left"
                          >
                            <ArrowLeft size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveImage(idx, 1)}
                            disabled={idx === showcaseImages.length - 1}
                            className="p-1 border border-brand-text/40 disabled:opacity-30 hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                            title="Move right"
                          >
                            <ArrowRight size={10} />
                          </button>
                        </div>

                        {idx !== 0 && (
                          <button
                            type="button"
                            onClick={() => handleSetPrimaryThumb(idx)}
                            className="px-1.5 py-0.5 bg-brand-bg border border-brand-text text-[8px] font-black uppercase hover:bg-brand-accent hover:text-white cursor-pointer"
                          >
                            SET 1ST
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleRemoveImage(idx)}
                          className="px-1.5 py-0.5 bg-red-600 text-white text-[8px] font-black uppercase cursor-pointer hover:bg-red-700"
                        >
                          DEL
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 border border-dashed border-brand-text/30 text-center text-[10px] font-bold uppercase text-brand-text/55">
                  NO SHOWCASE IMAGES ADDED FOR THIS SPECIMEN YET.
                </div>
              )}
            </div>

            {/* Commerce & Spec Options */}
            <div className="border-2 border-brand-text bg-brand-surface p-5 sm:p-6 shadow-[4px_4px_0px_#050505] space-y-4">
              <div className="border-b-2 border-brand-text pb-3 flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-brand-text">
                  2. SPECIMEN PRICING, SKU &amp; STOCK
                </h3>
                <span className="text-[9px] text-brand-text/60 uppercase">SPECIMEN ONLY</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    SKU CODE *
                  </label>
                  <input
                    type="text"
                    value={specForm.sku || ""}
                    onChange={(e) => setSpecForm({ ...specForm, sku: e.target.value })}
                    required
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono font-bold uppercase"
                    placeholder="SYM-01-TSH"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    PRICE (PKR) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={specForm.price ?? ""}
                    onChange={(e) => setSpecForm({ ...specForm, price: Number(e.target.value) })}
                    required
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    INVENTORY UNITS
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={specForm.inventory ?? 0}
                    onChange={(e) => setSpecForm({ ...specForm, inventory: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    SPECIMEN STATUS (DOES NOT AFFECT ARTIFACT)
                  </label>
                  <select
                    value={specForm.status || "available"}
                    onChange={(e) => {
                      const nextSt = e.target.value as SpecimenStatus;
                      setSpecForm({
                        ...specForm,
                        status: nextSt,
                        availability: nextSt === "available",
                      });
                    }}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono font-bold uppercase"
                  >
                    <option value="available">AVAILABLE (IN STOCK)</option>
                    <option value="sold_out">SOLD OUT / ALLOTTED</option>
                    <option value="draft">DRAFT SPECIMEN</option>
                    <option value="discontinued">DISCONTINUED</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    MEDIUM CATEGORY
                  </label>
                  <select
                    value={specForm.mediumCategory || activeMediumConfig.category || "wear"}
                    onChange={(e) => setSpecForm({ ...specForm, mediumCategory: e.target.value as Specimen["mediumCategory"] })}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono font-bold uppercase"
                  >
                    <option value="wear">WEAR (APPAREL)</option>
                    <option value="headwear">HEADWEAR (CAPS)</option>
                    <option value="vessels">VESSELS (MUGS)</option>
                    <option value="carry">CARRY (TOTES)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Physical Architecture, Colors & Sizes */}
            <div className="border-2 border-brand-text bg-brand-surface p-5 sm:p-6 shadow-[4px_4px_0px_#050505] space-y-4">
              <div className="border-b-2 border-brand-text pb-3 flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-brand-text">
                  3. PHYSICAL ARCHITECTURE, COLORS &amp; SIZES
                </h3>
                <span className="text-[9px] text-brand-text/60 uppercase">TACTILE SPEC</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    CUT / TYPE / SILHOUETTE
                  </label>
                  <input
                    type="text"
                    value={specForm.garmentType || specForm.type || ""}
                    onChange={(e) =>
                      setSpecForm({ ...specForm, garmentType: e.target.value, type: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono"
                    placeholder="e.g. Drop Shoulder / Structured 6-Panel"
                  />
                  {activeMediumConfig.defaultGarmentTypes && activeMediumConfig.defaultGarmentTypes.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {activeMediumConfig.defaultGarmentTypes.map((gt) => (
                        <button
                          key={gt}
                          type="button"
                          onClick={() => setSpecForm({ ...specForm, garmentType: gt, type: gt })}
                          className="text-[8.5px] px-1.5 py-0.5 border border-brand-text/40 bg-brand-bg hover:bg-brand-text hover:text-brand-bg cursor-pointer uppercase"
                        >
                          {gt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    FIT PROFILE
                  </label>
                  <input
                    type="text"
                    value={specForm.fit || ""}
                    onChange={(e) => setSpecForm({ ...specForm, fit: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono"
                    placeholder="e.g. Boxy Oversized Fit"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    MATERIAL
                  </label>
                  <input
                    type="text"
                    value={specForm.material || ""}
                    onChange={(e) => setSpecForm({ ...specForm, material: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono"
                    placeholder="e.g. 400 GSM Cotton"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    WEIGHT / GSM
                  </label>
                  <input
                    type="text"
                    value={specForm.weight || ""}
                    onChange={(e) => setSpecForm({ ...specForm, weight: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono"
                    placeholder="e.g. 400 GSM"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    PRINT / APPLICATION METHOD
                  </label>
                  <input
                    type="text"
                    value={specForm.printMethod || ""}
                    onChange={(e) => setSpecForm({ ...specForm, printMethod: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono"
                    placeholder="e.g. HD Puff Print"
                  />
                </div>
              </div>

              {/* Primary Colorway + Multi-Colorways */}
              <div className="p-3.5 bg-brand-bg border border-brand-text/40 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                      PRIMARY SHADE / COLOR
                    </label>
                    <input
                      type="text"
                      value={specForm.color || ""}
                      onChange={(e) => setSpecForm({ ...specForm, color: e.target.value })}
                      className="w-full px-3 py-1.5 bg-brand-surface border border-brand-text text-xs font-mono"
                      placeholder="Carbon Black"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                      COLOR HEX
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={specForm.colorHex || "#1C1C1C"}
                        onChange={(e) => setSpecForm({ ...specForm, colorHex: e.target.value })}
                        className="w-10 h-8 border border-brand-text cursor-pointer bg-transparent"
                      />
                      <input
                        type="text"
                        value={specForm.colorHex || "#1C1C1C"}
                        onChange={(e) => setSpecForm({ ...specForm, colorHex: e.target.value })}
                        className="flex-1 px-2.5 py-1.5 bg-brand-surface border border-brand-text text-xs font-mono uppercase"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[9.5px] font-black uppercase text-brand-text/75">
                    AVAILABLE COLORWAYS ({(specForm.availableColors || []).length})
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(specForm.availableColors || []).map((col, idx) => (
                      <span
                        key={`${col.name}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2 py-1 bg-brand-surface border border-brand-text text-[9px] font-black uppercase"
                      >
                        <span
                          className="w-2.5 h-2.5 border border-brand-text"
                          style={{ backgroundColor: col.hex || "#1C1C1C" }}
                        />
                        <span>{col.name}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveColorway(idx)}
                          className="text-red-600 hover:text-red-800 cursor-pointer ml-1"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1.5 pt-1">
                    <input
                      type="color"
                      value={newColorHex}
                      onChange={(e) => setNewColorHex(e.target.value)}
                      className="w-9 h-8 border border-brand-text cursor-pointer bg-transparent"
                    />
                    <input
                      type="text"
                      value={newColorName}
                      onChange={(e) => setNewColorName(e.target.value)}
                      placeholder="Add color (e.g. Raw Ecru)"
                      className="flex-1 px-2.5 py-1 bg-brand-surface border border-brand-text text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleAddColorway}
                      className="px-3 py-1 bg-brand-text text-brand-bg text-[9px] font-black uppercase cursor-pointer"
                    >
                      + COLOR
                    </button>
                  </div>
                </div>
              </div>

              {/* Sizes */}
              <div className="space-y-2">
                <label className="block text-[10px] font-black uppercase text-brand-accent">
                  AVAILABLE SIZES / DIMENSIONS
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(
                    new Set([
                      ...(activeMediumConfig.defaultSizes || ["S", "M", "L", "XL", "2XL"]),
                      ...(specForm.availableSizes || []),
                    ])
                  ).map((sz) => {
                    const active = (specForm.availableSizes || []).includes(sz);
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleToggleSize(sz)}
                        className={`px-2.5 py-1 text-[10px] font-black uppercase border-2 cursor-pointer transition-colors ${
                          active
                            ? "bg-brand-text text-brand-bg border-brand-text"
                            : "bg-brand-bg text-brand-text/60 border-brand-text/30 hover:border-brand-text"
                        }`}
                      >
                        {active ? `✓ ${sz}` : sz}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newSizeInput}
                    onChange={(e) => setNewSizeInput(e.target.value)}
                    placeholder="Custom size or dimension (e.g. 3XL or 400ml)"
                    className="flex-1 px-3 py-1.5 bg-brand-bg border border-brand-text text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSize}
                    className="px-3 py-1.5 bg-brand-surface border border-brand-text text-[9.5px] font-black uppercase hover:bg-brand-text hover:text-brand-bg cursor-pointer"
                  >
                    + ADD SIZE
                  </button>
                </div>
              </div>

              {/* Edition & Extended Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    EDITION LABEL
                  </label>
                  <input
                    type="text"
                    value={specForm.edition || ""}
                    onChange={(e) => setSpecForm({ ...specForm, edition: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono"
                    placeholder="050 SPECIMENS // SERIES 01"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-accent mb-1">
                    CARE INSTRUCTIONS
                  </label>
                  <input
                    type="text"
                    value={specForm.careInstructions || ""}
                    onChange={(e) => setSpecForm({ ...specForm, careInstructions: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border-2 border-brand-text text-xs font-mono"
                    placeholder="Machine wash cold inside out"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-text/70 mb-1">
                    FINISH (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    value={specForm.finish || ""}
                    onChange={(e) => setSpecForm({ ...specForm, finish: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border border-brand-text text-xs font-mono"
                    placeholder="Matte / Brass"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-text/70 mb-1">
                    DIMENSIONS (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    value={specForm.dimensions || ""}
                    onChange={(e) => setSpecForm({ ...specForm, dimensions: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border border-brand-text text-xs font-mono"
                    placeholder="42cm x 38cm"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-brand-text/70 mb-1">
                    CAPACITY (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    value={specForm.capacity || ""}
                    onChange={(e) => setSpecForm({ ...specForm, capacity: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-bg border border-brand-text text-xs font-mono"
                    placeholder="380ml"
                  />
                </div>
              </div>
            </div>

            {/* Bottom Submit Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleCopySpecimenJson}
                className="px-3.5 py-2.5 border-2 border-brand-text bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <Copy size={13} />
                <span>COPY SPECIMEN.JSON</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="px-6 py-3 bg-brand-accent hover:bg-black text-white text-xs font-black uppercase tracking-wider border-2 border-brand-text shadow-[4px_4px_0px_#050505] flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {saving ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>SAVING SPECIMEN...</span>
                  </>
                ) : (
                  <>
                    <Check size={14} />
                    <span>
                      {existingSpecimenId
                        ? `SAVE ${(specForm.medium || selectedMediumKey).toUpperCase()} CHANGES`
                        : `ATTACH ${(specForm.medium || selectedMediumKey).toUpperCase()} TO ${selectedArtifact.artifactId || "ARTIFACT"}`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* RIGHT COLUMN: Live Specimen & Showcase Preview */}
          <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-6">
            <div className="border-2 border-brand-text bg-brand-surface p-5 shadow-[4px_4px_0px_#050505] space-y-4">
              <div className="flex items-center justify-between border-b-2 border-brand-text pb-2.5">
                <div className="flex items-center gap-2">
                  <Eye size={14} className="text-brand-accent" />
                  <span className="text-[10px] font-black uppercase text-brand-accent">
                    SPECIMEN LIVE PREVIEW
                  </span>
                </div>
                <span className="text-[9px] font-bold uppercase text-brand-text/60">
                  UNDER {selectedArtifact.artifactId}
                </span>
              </div>

              {/* Thumbnail Card Preview */}
              <div className="border-2 border-brand-text bg-brand-bg p-3 space-y-3 shadow-[4px_4px_0px_#050505]">
                <div className="flex items-center justify-between text-[9px] font-black uppercase border-b border-brand-text/30 pb-1.5">
                  <span className="text-brand-accent">{specForm.sku || "SPEC-SKU"}</span>
                  <span>{(specForm.medium || selectedMediumKey).toUpperCase()}</span>
                </div>

                <div className="aspect-square bg-brand-surface border border-brand-text flex items-center justify-center overflow-hidden relative">
                  {primaryThumb ? (
                    <img
                      src={primaryThumb}
                      alt={specForm.medium || "Specimen thumbnail"}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-2"
                    />
                  ) : (
                    <div className="text-center p-4 space-y-1 text-brand-text/45">
                      <ImageIcon size={28} className="mx-auto" />
                      <p className="text-[9px] font-black uppercase">NO SPECIMEN IMAGE UPLOADED</p>
                    </div>
                  )}
                  <span className="absolute top-2 left-2 bg-brand-text text-brand-bg text-[8px] font-black px-1.5 py-0.5 uppercase">
                    {(specForm.status || "available").toUpperCase()}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2 pt-1">
                  <div>
                    <p className="text-[9px] font-bold uppercase text-brand-text/60">
                      {selectedArtifact.name || formatArtifactSequenceLabel(selectedArtifact, 0)}
                    </p>
                    <h4 className="text-base font-black uppercase text-brand-text">
                      {(specForm.medium || selectedMediumKey).toUpperCase()}
                    </h4>
                  </div>
                  <span className="text-sm font-black text-brand-accent">
                    PKR {Number(specForm.price || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Showcase Angles Strip */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[9.5px] font-black uppercase text-brand-text/75">
                  <span>SHOWCASE STRIP ({showcaseImages.length} ANGLES)</span>
                  <span className="text-brand-accent">
                    {specForm.inventory ?? 0} UNITS IN STOCK
                  </span>
                </div>
                {showcaseImages.length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {showcaseImages.map((imgUrl, i) => (
                      <div
                        key={i}
                        className={`aspect-square border bg-brand-bg overflow-hidden flex items-center justify-center ${
                          i === 0 ? "border-brand-accent border-2" : "border-brand-text/50"
                        }`}
                      >
                        <img
                          src={imgUrl}
                          alt={`Angle ${i + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain p-0.5"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Existing Specimens Summary under Selected Artifact */}
              <div className="pt-3 border-t-2 border-brand-text/20 space-y-2">
                <div className="flex items-center justify-between text-[9.5px] font-black uppercase text-brand-text/75">
                  <span className="flex items-center gap-1">
                    <Tag size={10} className="text-brand-accent" />
                    <span>OTHER SPECIMENS ON {selectedArtifact.artifactId}:</span>
                  </span>
                  <span>{selectedArtifact.specimens?.length || 0}</span>
                </div>
                {(selectedArtifact.specimens || []).length === 0 ? (
                  <p className="text-[9.5px] text-brand-text/55 uppercase">
                    None saved under this artifact yet.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {selectedArtifact.specimens.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setIsCustomMediumMode(false);
                          setSelectedMediumKey(s.medium);
                        }}
                        className={`w-full px-2.5 py-1.5 border text-left text-[9.5px] font-bold uppercase flex items-center justify-between cursor-pointer transition-colors ${
                          existingSpecimenId === s.id
                            ? "bg-brand-text text-brand-bg border-brand-text"
                            : "bg-brand-bg border-brand-text/30 hover:border-brand-text"
                        }`}
                      >
                        <span>
                          {s.medium} ({s.images?.length || 0} IMG)
                        </span>
                        <span>PKR {s.price?.toLocaleString()}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </form>
      ) : (
        <div className="p-12 border-2 border-dashed border-brand-text/30 bg-brand-surface text-center space-y-3">
          <AlertCircle size={28} className="mx-auto text-brand-text/40" />
          <p className="text-xs font-black uppercase text-brand-text">
            NO ARTIFACTS AVAILABLE TO EDIT SPECIMENS UNDER.
          </p>
          {onJumpToArtifacts && (
            <button
              type="button"
              onClick={onJumpToArtifacts}
              className="px-4 py-2 bg-brand-accent text-white text-xs font-black uppercase border-2 border-brand-text cursor-pointer"
            >
              CREATE ARTIFACT IN STUDIO TAB FIRST
            </button>
          )}
        </div>
      )}
    </div>
  );
}
