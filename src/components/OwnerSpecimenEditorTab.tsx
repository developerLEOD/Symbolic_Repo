import React, { useEffect, useState } from "react";
import { Artifact, Specimen, SpecimenStatus } from "../types";
import {
  fetchArtifacts,
  fetchSpecimens,
  saveSpecimen,
  deleteSpecimen,
  toggleSpecimenAvailability,
  CANONICAL_SPECIMEN_MEDIUMS,
  CATALOG_OVERRIDES_KEY,
  isArtifactComingSoon,
} from "../lib/artifactService";
import { processFileToCompressedDataUrl } from "../lib/imageOptimization";
import { soundManager } from "../lib/soundEffects";
import {
  Plus,
  Edit3,
  Trash2,
  RefreshCw,
  Layers,
  X,
  Copy,
  Check,
  Package,
  Upload,
} from "lucide-react";

interface OwnerSpecimenEditorTabProps {
  onDataChanged?: () => void;
}

export default function OwnerSpecimenEditorTab({
  onDataChanged,
}: OwnerSpecimenEditorTabProps) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [specimens, setSpecimens] = useState<Specimen[]>([]);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteSpecimenId, setConfirmDeleteSpecimenId] = useState<string | null>(null);
  const [editingSpecimen, setEditingSpecimen] = useState<Partial<Specimen> | null>(null);
  const [sizesText, setSizesText] = useState<string>("S, M, L, XL");
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const showNotification = (type: "success" | "error", message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 3500);
  };

  const loadData = async (forceServer: boolean = false) => {
    setLoading(true);
    if (forceServer) soundManager.playClick(0.12);
    try {
      const [arts, specs] = await Promise.all([
        fetchArtifacts(forceServer),
        fetchSpecimens(undefined, forceServer),
      ]);
      const sortedArts = [...arts].sort(
        (a, b) => (a.order ?? 999) - (b.order ?? 999) || (a.createdAt ?? 0) - (b.createdAt ?? 0)
      );
      setArtifacts(sortedArts);
      setSpecimens(specs);
      setSelectedArtifactId((prev) => {
        if (prev && sortedArts.some((a) => a.id === prev)) return prev;
        return sortedArts[0]?.id || "";
      });
      if (forceServer) {
        soundManager.playSuccess(0.12);
        showNotification("success", `SYNCED // ${sortedArts.length} ARTIFACTS & ${specs.length} SPECIMENS`);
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
      loadData();
    };
    const onStorageChange = (e: StorageEvent) => {
      if (e.key === CATALOG_OVERRIDES_KEY) {
        loadData();
      }
    };
    window.addEventListener("sym_artifacts_updated", onArtifactsUpdated);
    window.addEventListener("storage", onStorageChange);
    return () => {
      window.removeEventListener("sym_artifacts_updated", onArtifactsUpdated);
      window.removeEventListener("storage", onStorageChange);
    };
  }, []);

  const selectedArtifact = artifacts.find((a) => a.id === selectedArtifactId) || artifacts[0] || null;

  const getSpecimensForArtifact = (art: Artifact | null): Specimen[] => {
    if (!art) return [];
    return specimens.filter(
      (s) =>
        s.parentArtifactId === art.id ||
        s.parentArtifactId === art.artifactId ||
        art.specimenIds?.includes(s.id)
    );
  };

  const activeArtifactSpecimens = getSpecimensForArtifact(selectedArtifact);

  const openAddSpecimenModal = () => {
    if (!selectedArtifact) {
      showNotification("error", "Create or select an artifact first.");
      return;
    }
    soundManager.playClick(0.12);
    const defaultMedium = CANONICAL_SPECIMEN_MEDIUMS[0];
    const defaultSizes = defaultMedium.defaultSizes || ["S", "M", "L", "XL"];
    setSizesText(defaultSizes.join(", "));
    setEditingSpecimen({
      id: `spec_${Date.now()}`,
      parentArtifactId: selectedArtifact.id,
      artifactName: selectedArtifact.name,
      artifactGraphic: selectedArtifact.graphic,
      artifactInscription: selectedArtifact.inscription,
      medium: defaultMedium.name,
      mediumCategory: defaultMedium.category,
      type: defaultMedium.defaultGarmentTypes?.[0] || "Drop Shoulder",
      garmentType: defaultMedium.defaultGarmentTypes?.[0] || "Drop Shoulder",
      sku: `${selectedArtifact.artifactId || "SYM"}-${defaultMedium.name.slice(0, 3).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`,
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
      images: [selectedArtifact.graphic || "/Logo_NoName.jpg"],
      thumbnailImage: selectedArtifact.graphic || "/Logo_NoName.jpg",
    });
  };

  const openEditSpecimenModal = (spec: Specimen) => {
    soundManager.playClick(0.12);
    setSizesText((spec.availableSizes || []).join(", "));
    setEditingSpecimen({ ...spec });
  };

  const handleSaveSpecimen = async () => {
    if (!editingSpecimen || !editingSpecimen.medium?.trim()) {
      showNotification("error", "Specimen medium is required.");
      return;
    }
    if (!selectedArtifact) {
      showNotification("error", "No parent artifact selected.");
      return;
    }

    setSaving(true);
    soundManager.playClick(0.16);
    try {
      const parsedSizes = sizesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const resolvedStatus: SpecimenStatus =
        (editingSpecimen.status as SpecimenStatus) ||
        (editingSpecimen.availability === false ? "sold_out" : "available");

      const payload: Specimen = {
        ...(editingSpecimen as Specimen),
        parentArtifactId: editingSpecimen.parentArtifactId || selectedArtifact.id,
        artifactName: selectedArtifact.name,
        artifactGraphic: selectedArtifact.graphic,
        artifactInscription: selectedArtifact.inscription,
        availableSizes: parsedSizes.length > 0 ? parsedSizes : ["One Size"],
        availability: resolvedStatus !== "sold_out" && resolvedStatus !== "discontinued" && editingSpecimen.availability !== false,
        status: resolvedStatus,
        availableColors: [
          {
            id: (editingSpecimen.color || "default").toLowerCase().replace(/[^a-z0-9]/g, "-"),
            name: editingSpecimen.color || "Charcoal Black",
            hex: editingSpecimen.colorHex || "#1C1C1C",
          },
        ],
      };

      await saveSpecimen(payload);
      showNotification("success", `Specimen "${payload.medium}" saved under ${selectedArtifact.name}.`);
      setEditingSpecimen(null);
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Failed saving specimen:", err);
      showNotification("error", "Could not save specimen: " + (err?.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveSpecimen = async (specimenId: string) => {
    soundManager.playClick(0.14);
    setDeletingId(specimenId);
    try {
      await deleteSpecimen(specimenId);
      setConfirmDeleteSpecimenId(null);
      showNotification("success", "Specimen removed from artifact.");
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Failed deleting specimen:", err);
      showNotification("error", "Could not remove specimen: " + (err?.message || "Unknown error"));
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleAvailability = async (spec: Specimen) => {
    soundManager.playToggle(0.12);
    try {
      await toggleSpecimenAvailability(spec.id, !(spec.availability !== false && spec.status !== "sold_out"));
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      showNotification("error", "Could not update availability.");
    }
  };

  const handleSpecimenImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingSpecimen) return;
    try {
      const dataUrl = await processFileToCompressedDataUrl(file, 1400);
      setEditingSpecimen((prev) =>
        prev
          ? {
              ...prev,
              thumbnailImage: dataUrl,
              images: [dataUrl, ...(prev.images || []).filter((img) => img !== dataUrl)],
            }
          : null
      );
      showNotification("success", "Specimen preview image staged.");
    } catch (err: any) {
      showNotification("error", "Image upload failed: " + (err?.message || "Unknown error"));
    }
  };

  const copySpecimenJson = (spec: Partial<Specimen>) => {
    try {
      navigator.clipboard.writeText(JSON.stringify(spec, null, 2));
      soundManager.playSuccess(0.12);
      showNotification("success", "Specimen JSON copied to clipboard.");
    } catch {
      showNotification("error", "Clipboard write failed.");
    }
  };

  return (
    <div className="space-y-8 select-none">
      {notification && (
        <div
          className={`p-4 border-2 font-mono text-xs font-black uppercase flex items-center justify-between ${
            notification.type === "success"
              ? "bg-green-500/10 border-green-500 text-green-400"
              : "bg-red-500/10 border-red-500 text-red-400"
          }`}
        >
          <span>{notification.message}</span>
          <button type="button" onClick={() => setNotification(null)} className="cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-brand-text pb-6">
        <div>
          <span className="font-mono text-xs font-black uppercase text-brand-accent tracking-widest bg-brand-accent/10 px-3 py-1 border border-brand-accent/30 inline-block">
            [ SPECIMEN ARCHITECTURE // PER-ARTIFACT CONTROL ]
          </span>
          <h2 className="text-2xl sm:text-4xl font-mono font-black uppercase tracking-tight text-brand-text mt-2">
            SPECIMENS MANAGER
          </h2>
          <p className="font-mono text-xs text-brand-text/70 uppercase mt-1">
            // SELECT AN ARTIFACT BELOW TO VIEW, EDIT, ADD OR REMOVE ITS ACTIVE SPECIMENS
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading}
            className="px-4 py-3 bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>SYNC REPO</span>
          </button>

          <button
            type="button"
            disabled={!selectedArtifact}
            onClick={openAddSpecimenModal}
            className="px-5 py-3 bg-brand-accent hover:bg-black text-white font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[4px_4px_0px_#050505] transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
          >
            <Plus size={16} />
            <span>ADD SPECIMEN</span>
          </button>
        </div>
      </div>

      {/* Artifact Selector Dropdown Bar */}
      <div className="border-2 border-brand-text bg-brand-surface p-5 shadow-[5px_5px_0px_#050505] space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex-1 space-y-2">
            <label
              htmlFor="specimen-artifact-select"
              className="font-mono text-[11px] font-black uppercase tracking-wider text-brand-text flex items-center gap-2"
            >
              <Layers size={14} className="text-brand-accent" />
              <span>SELECT ARTIFACT ({artifacts.length} CURRENT ARTIFACTS)</span>
            </label>
            <select
              id="specimen-artifact-select"
              value={selectedArtifact?.id || ""}
              onChange={(e) => {
                soundManager.playClick(0.1);
                setConfirmDeleteSpecimenId(null);
                setSelectedArtifactId(e.target.value);
              }}
              className="w-full bg-brand-bg border-2 border-brand-text px-4 py-3 font-mono text-sm font-black uppercase text-brand-text shadow-[3px_3px_0px_#050505] cursor-pointer focus:outline-none focus:border-brand-accent"
            >
              {artifacts.length === 0 ? (
                <option value="">NO ARTIFACTS AVAILABLE</option>
              ) : (
                artifacts.map((art) => {
                  const count = getSpecimensForArtifact(art).length;
                  const stageTag = isArtifactComingSoon(art)
                    ? "COMING SOON"
                    : art.status === "draft"
                    ? "DRAFT"
                    : "PUBLISHED";
                  return (
                    <option key={art.id} value={art.id}>
                      [{art.artifactId || "SYM"}] {art.name || "UNTITLED"} — {count} SPECIMEN{count === 1 ? "" : "S"} ({stageTag})
                    </option>
                  );
                })
              )}
            </select>
          </div>

          {selectedArtifact && (
            <div className="flex items-center gap-4 bg-brand-bg border-2 border-brand-text px-4 py-2.5 shrink-0">
              <div className="w-11 h-11 bg-white border border-brand-text p-1 flex items-center justify-center shrink-0">
                <img
                  src={selectedArtifact.graphic || "/Logo_NoName.jpg"}
                  alt={selectedArtifact.name}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="font-mono">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-brand-accent">
                    {selectedArtifact.artifactId}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 text-[9px] font-black uppercase border border-brand-text ${
                      isArtifactComingSoon(selectedArtifact)
                        ? "bg-[#ff4500] text-white"
                        : "bg-emerald-500/20 text-emerald-400 border-emerald-500"
                    }`}
                  >
                    {isArtifactComingSoon(selectedArtifact) ? "COMING SOON" : "LIVE"}
                  </span>
                </div>
                <div className="text-sm font-black uppercase text-brand-text">
                  {selectedArtifact.name}
                </div>
                <div className="text-[10px] text-brand-text/65 uppercase">
                  {activeArtifactSpecimens.length} ACTIVE SPECIMEN{activeArtifactSpecimens.length === 1 ? "" : "S"}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active Specimens Grid */}
      {selectedArtifact ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-xs sm:text-sm font-black uppercase tracking-wider text-brand-text flex items-center gap-2">
              <Package size={15} className="text-brand-accent" />
              <span>
                ACTIVE SPECIMENS FOR {selectedArtifact.name} ({activeArtifactSpecimens.length})
              </span>
            </h3>
            <button
              type="button"
              onClick={openAddSpecimenModal}
              className="px-3.5 py-2 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[2px_2px_0px_#050505] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus size={14} />
              <span>+ ADD SPECIMEN</span>
            </button>
          </div>

          {activeArtifactSpecimens.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {activeArtifactSpecimens.map((spec) => {
                const isAvailable = spec.availability !== false && spec.status !== "sold_out" && spec.status !== "discontinued";
                const previewImg =
                  spec.thumbnailImage || spec.images?.[0] || selectedArtifact.graphic || "/Logo_NoName.jpg";

                return (
                  <div
                    key={spec.id}
                    className="border-2 border-brand-text bg-brand-surface p-4 shadow-[4px_4px_0px_#050505] flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      {/* Card Header */}
                      <div className="flex items-start gap-3.5">
                        <div className="w-20 h-20 bg-white border-2 border-brand-text p-1 shrink-0 flex items-center justify-center">
                          <img
                            src={previewImg}
                            alt={`${selectedArtifact.name} ${spec.medium}`}
                            className="w-full h-full object-contain"
                          />
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-black uppercase text-brand-accent truncate">
                              {spec.medium}
                            </span>
                            <span className="font-mono text-sm font-black text-brand-text shrink-0">
                              ${(spec.price / 100).toFixed(2)}
                            </span>
                          </div>

                          <div className="font-mono text-[10px] font-bold uppercase text-brand-text/75 truncate">
                            {spec.type || spec.garmentType || "Standard Cut"} // SKU: {spec.sku}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleToggleAvailability(spec)}
                              className={`px-2 py-0.5 border border-brand-text font-mono text-[9px] font-black uppercase cursor-pointer ${
                                isAvailable
                                  ? "bg-emerald-500/20 text-emerald-400 border-emerald-500"
                                  : "bg-red-500/20 text-red-400 border-red-500"
                              }`}
                              title="Click to toggle specimen availability"
                            >
                              {isAvailable ? "ACTIVE // IN STOCK" : "SOLD OUT / PAUSED"}
                            </button>
                            <span className="px-2 py-0.5 bg-brand-bg border border-brand-text/40 font-mono text-[9px] font-bold uppercase text-brand-text">
                              QTY: {spec.inventory ?? 0}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Spec Meta */}
                      <div className="bg-brand-bg border border-brand-text/30 p-2.5 space-y-1.5 font-mono text-[10px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-brand-text/60 uppercase">FINISH / COLOR:</span>
                          <span className="flex items-center gap-1.5 font-bold text-brand-text">
                            <span
                              className="w-2.5 h-2.5 border border-brand-text inline-block"
                              style={{ backgroundColor: spec.colorHex || "#1C1C1C" }}
                            />
                            {spec.color || "Charcoal Black"}
                          </span>
                        </div>
                        {spec.material && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-brand-text/60 uppercase shrink-0">MATERIAL:</span>
                            <span className="font-bold text-brand-text truncate">{spec.material}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-brand-text/60 uppercase shrink-0">SIZES:</span>
                          <span className="font-bold text-brand-text truncate">
                            {(spec.availableSizes || []).join(", ") || "One Size"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-brand-text/20">
                      <button
                        type="button"
                        onClick={() => openEditSpecimenModal(spec)}
                        className="flex-1 py-2 px-3 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text font-mono text-xs font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#050505]"
                      >
                        <Edit3 size={13} />
                        <span>EDIT SPECIMEN</span>
                      </button>

                      {confirmDeleteSpecimenId === spec.id ? (
                        <div className="flex items-center gap-1.5 bg-red-950/60 border-2 border-red-500 p-1">
                          <button
                            type="button"
                            disabled={deletingId === spec.id}
                            onClick={() => handleRemoveSpecimen(spec.id)}
                            className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-mono text-[10px] font-black uppercase cursor-pointer disabled:opacity-50"
                          >
                            {deletingId === spec.id ? "..." : "CONFIRM"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSpecimenId(null)}
                            className="px-2 py-1 bg-brand-surface text-brand-text border border-brand-text font-mono text-[10px] font-black uppercase cursor-pointer"
                          >
                            CANCEL
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick(0.1);
                            setConfirmDeleteSpecimenId(spec.id);
                          }}
                          className="py-2 px-3 bg-red-950/40 hover:bg-red-900 text-red-300 border-2 border-brand-text font-mono text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#050505]"
                          title="Remove Specimen"
                        >
                          <Trash2 size={13} />
                          <span>REMOVE</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="border-2 border-dashed border-brand-text/40 bg-brand-surface p-10 text-center space-y-3">
              <p className="font-mono text-xs font-black uppercase text-brand-text/70">
                NO ACTIVE SPECIMENS ATTACHED TO {selectedArtifact.name}.
              </p>
              <button
                type="button"
                onClick={openAddSpecimenModal}
                className="px-5 py-2.5 bg-brand-accent text-white font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[3px_3px_0px_#050505] inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus size={14} />
                <span>ADD FIRST SPECIMEN</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="border-2 border-dashed border-brand-text/40 bg-brand-surface p-10 text-center font-mono text-xs uppercase text-brand-text/70">
          No artifacts exist yet. Create an artifact in the Artifacts tab first.
        </div>
      )}

      {/* Specimen Add / Edit Modal */}
      {editingSpecimen && selectedArtifact && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-brand-bg border-4 border-brand-text w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-[10px_10px_0px_#050505] p-6 space-y-5">
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-4">
              <div>
                <span className="font-mono text-[10px] font-black uppercase text-brand-accent">
                  [{selectedArtifact.artifactId}] {selectedArtifact.name}
                </span>
                <h3 className="font-mono text-lg font-black uppercase text-brand-text">
                  {specimens.some((s) => s.id === editingSpecimen.id) ? "EDIT SPECIMEN" : "ADD NEW SPECIMEN"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSpecimen(null)}
                className="p-1.5 bg-brand-surface border border-brand-text cursor-pointer hover:bg-brand-text hover:text-brand-bg"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Specimen Medium
                  </label>
                  <select
                    value={editingSpecimen.medium || "T-Shirt"}
                    onChange={(e) => {
                      const medName = e.target.value;
                      const medCfg =
                        CANONICAL_SPECIMEN_MEDIUMS.find((m) => m.name === medName) ||
                        CANONICAL_SPECIMEN_MEDIUMS[0];
                      const nextSizes = medCfg.defaultSizes || ["S", "M", "L", "XL"];
                      setSizesText(nextSizes.join(", "));
                      setEditingSpecimen({
                        ...editingSpecimen,
                        medium: medCfg.name,
                        mediumCategory: medCfg.category,
                        type: medCfg.defaultGarmentTypes?.[0] || editingSpecimen.type,
                        garmentType: medCfg.defaultGarmentTypes?.[0] || editingSpecimen.garmentType,
                        price: editingSpecimen.price || medCfg.defaultPrice || 4200,
                        availableSizes: nextSizes,
                      });
                    }}
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono font-bold"
                  >
                    {CANONICAL_SPECIMEN_MEDIUMS.map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.name.toUpperCase()} ({m.category.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Cut / Type
                  </label>
                  <input
                    type="text"
                    value={editingSpecimen.type || editingSpecimen.garmentType || ""}
                    onChange={(e) =>
                      setEditingSpecimen({
                        ...editingSpecimen,
                        type: e.target.value,
                        garmentType: e.target.value,
                      })
                    }
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono"
                    placeholder="Drop Shoulder / Heavyweight 450 GSM"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Price (Cents)
                  </label>
                  <input
                    type="number"
                    value={editingSpecimen.price ?? 4200}
                    onChange={(e) =>
                      setEditingSpecimen({
                        ...editingSpecimen,
                        price: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono"
                  />
                  <span className="text-[10px] text-brand-accent font-bold">
                    ${((editingSpecimen.price || 0) / 100).toFixed(2)}
                  </span>
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Inventory Qty
                  </label>
                  <input
                    type="number"
                    value={editingSpecimen.inventory ?? 25}
                    onChange={(e) =>
                      setEditingSpecimen({
                        ...editingSpecimen,
                        inventory: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono"
                  />
                </div>

                <div className="col-span-2">
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Availability Status
                  </label>
                  <select
                    value={editingSpecimen.status || "available"}
                    onChange={(e) => {
                      const st = e.target.value as SpecimenStatus;
                      setEditingSpecimen({
                        ...editingSpecimen,
                        status: st,
                        availability: st !== "sold_out" && st !== "discontinued",
                      });
                    }}
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono font-bold"
                  >
                    <option value="available">AVAILABLE (ACTIVE)</option>
                    <option value="sold_out">SOLD OUT</option>
                    <option value="draft">DRAFT (HIDDEN)</option>
                    <option value="discontinued">DISCONTINUED</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    SKU Code
                  </label>
                  <input
                    type="text"
                    value={editingSpecimen.sku || ""}
                    onChange={(e) => setEditingSpecimen({ ...editingSpecimen, sku: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono uppercase"
                  />
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Color / Finish &amp; Hex
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={editingSpecimen.colorHex || "#1C1C1C"}
                      onChange={(e) => setEditingSpecimen({ ...editingSpecimen, colorHex: e.target.value })}
                      className="w-10 h-10 bg-brand-surface border border-brand-text p-0.5 cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={editingSpecimen.color || ""}
                      onChange={(e) => setEditingSpecimen({ ...editingSpecimen, color: e.target.value })}
                      className="flex-1 bg-brand-surface border border-brand-text p-2.5 font-mono"
                      placeholder="Charcoal Black"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Sizes (Comma Separated)
                  </label>
                  <input
                    type="text"
                    value={sizesText}
                    onChange={(e) => setSizesText(e.target.value)}
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono"
                    placeholder="S, M, L, XL"
                  />
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Edition Label
                  </label>
                  <input
                    type="text"
                    value={editingSpecimen.edition || ""}
                    onChange={(e) => setEditingSpecimen({ ...editingSpecimen, edition: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono"
                    placeholder="050 SPECIMENS // SERIES 01"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Material Specification
                  </label>
                  <input
                    type="text"
                    value={editingSpecimen.material || ""}
                    onChange={(e) => setEditingSpecimen({ ...editingSpecimen, material: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono"
                    placeholder="400 GSM 100% Combed Organic Cotton"
                  />
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Weight / Gauge
                  </label>
                  <input
                    type="text"
                    value={editingSpecimen.weight || ""}
                    onChange={(e) => setEditingSpecimen({ ...editingSpecimen, weight: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2.5 font-mono"
                    placeholder="400 GSM Archival Jersey"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  Specimen Preview Image URL / Upload
                </label>
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-white border border-brand-text p-1 shrink-0 flex items-center justify-center">
                    <img
                      src={editingSpecimen.thumbnailImage || editingSpecimen.images?.[0] || "/Logo_NoName.jpg"}
                      alt="Preview"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <input
                    type="text"
                    value={editingSpecimen.thumbnailImage || editingSpecimen.images?.[0] || ""}
                    onChange={(e) =>
                      setEditingSpecimen({
                        ...editingSpecimen,
                        thumbnailImage: e.target.value,
                        images: [e.target.value, ...(editingSpecimen.images || []).slice(1)],
                      })
                    }
                    className="flex-1 bg-brand-surface border border-brand-text p-2.5 font-mono"
                    placeholder="/Logo_NoName.jpg"
                  />
                  <label className="px-3.5 py-2.5 bg-brand-text text-brand-bg font-bold cursor-pointer uppercase text-[10px] flex items-center gap-1.5 shrink-0">
                    <Upload size={12} />
                    <span>UPLOAD</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleSpecimenImageUpload} />
                  </label>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t-2 border-brand-text pt-4">
              <button
                type="button"
                onClick={() => copySpecimenJson(editingSpecimen)}
                className="px-3 py-2 border border-brand-accent text-brand-accent hover:bg-brand-accent hover:text-white font-mono text-xs uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <Copy size={13} />
                <span>COPY JSON</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEditingSpecimen(null)}
                  className="px-4 py-2 bg-brand-surface border border-brand-text font-mono text-xs font-black uppercase cursor-pointer hover:bg-brand-text hover:text-brand-bg"
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveSpecimen}
                  className="px-5 py-2 bg-brand-accent hover:bg-black text-white font-mono text-xs font-black uppercase border border-brand-text shadow-[3px_3px_0px_#050505] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>{saving ? "SAVING..." : "SAVE SPECIMEN"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
