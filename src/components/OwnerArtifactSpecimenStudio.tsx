import React, { useState, useEffect } from "react";
import { 
  Artifact, 
  Specimen, 
  ArtifactWithSpecimens, 
  SpecimenMediumConfig, 
  ArtifactStatus, 
  SpecimenStatus 
} from "../types";
import { 
  fetchArtifactsWithSpecimens, 
  saveArtifact, 
  saveSpecimen, 
  deleteArtifact, 
  deleteSpecimen, 
  CANONICAL_SPECIMEN_MEDIUMS,
  isArtifactComingSoon,
  getArtifactVisibilityTag,
  getCachedComingSoonCampaign,
  fetchComingSoonCampaign,
  saveComingSoonCampaign,
  getLastRepoWriteInfo
} from "../lib/artifactService";
import { ComingSoonCampaignConfig } from "../types";
import { soundManager } from "../lib/soundEffects";
import { 
  Plus, 
  Trash2, 
  Edit3, 
  ExternalLink, 
  Layers, 
  Save, 
  X, 
  Check, 
  AlertCircle, 
  Image as ImageIcon,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Tag,
  RefreshCw,
  Database,
  Copy,
  FileCode,
  Clock,
  Rocket
} from "lucide-react";
import { processFileToCompressedDataUrl } from "../lib/imageOptimization";
import LiquidCarveButton from "./LiquidCarveButton";

interface OwnerArtifactSpecimenStudioProps {
  onDataChanged?: () => void;
  onViewArtifactInStore?: (artifactId: string) => void;
  onArtifactSaved?: (artifact: Artifact) => void;
  onEditSpecimensInTab?: (artifactId: string) => void;
  initialEditArtifactId?: string | null;
  onInitialEditConsumed?: () => void;
}

export default function OwnerArtifactSpecimenStudio({
  onDataChanged,
  onViewArtifactInStore,
  onArtifactSaved,
  onEditSpecimensInTab,
  initialEditArtifactId,
  onInitialEditConsumed
}: OwnerArtifactSpecimenStudioProps) {
  const [artifactsWithSpecs, setArtifactsWithSpecs] = useState<ArtifactWithSpecimens[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);

  // Edit / Create modal states
  const [editingArtifact, setEditingArtifact] = useState<Partial<Artifact> | null>(null);
  const [editingSpecimen, setEditingSpecimen] = useState<{
    specimen: Partial<Specimen>;
    parentArtifact: Artifact;
  } | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<
    | { type: "artifact"; artifact: Artifact }
    | { type: "specimen"; specimenId: string; label: string }
    | null
  >(null);

  const [saving, setSaving] = useState(false);
  const [togglingCampaign, setTogglingCampaign] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [campaign, setCampaign] = useState<ComingSoonCampaignConfig>(() => getCachedComingSoonCampaign());
  const [bannerDraft, setBannerDraft] = useState<string>(() => getCachedComingSoonCampaign().bannerText || "");

  useEffect(() => {
    loadData();
    const onCampUpdate = (e: Event) => {
      const detail = (e as CustomEvent<ComingSoonCampaignConfig>)?.detail;
      if (detail) {
        setCampaign(detail);
        setBannerDraft(detail.bannerText || "");
      }
    };
    window.addEventListener("sym_campaign_updated", onCampUpdate);
    return () => window.removeEventListener("sym_campaign_updated", onCampUpdate);
  }, []);

  const showNotification = (type: "success" | "error", message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), type === "error" ? 6500 : 5000);
  };

  const getSyncTargetSuffix = () => {
    const info = getLastRepoWriteInfo();
    if (!info) return "";
    if (info.storageTarget.includes("github")) return " // COMMITTED TO GITHUB REPO";
    if (info.storageTarget.includes("git")) return " // COMMITTED TO GIT";
    return " // SAVED ON WORKSPACE DISK ONLY (SET GITHUB_TOKEN, GITHUB_OWNER & GITHUB_REPO SECRETS TO AUTO-PUSH GIT)";
  };

  const copySpecimenJson = (spec: Partial<Specimen>) => {
    const jsonToCopy = {
      id: spec.id || `spec_${Date.now()}`,
      medium: spec.medium || "Hoodie",
      mediumCategory: spec.mediumCategory || "wear",
      type: spec.type || spec.garmentType || "Heavyweight 450 GSM",
      sku: spec.sku || "SYM-01-HOD",
      price: spec.price || 7500,
      inventory: spec.inventory ?? 50,
      availability: spec.availability ?? true,
      status: spec.status || "available",
      color: spec.color || "Charcoal Black",
      colorHex: spec.colorHex || "#1C1C1C",
      availableColors: spec.availableColors || [
        { id: "charcoal", name: spec.color || "Charcoal Black", hex: spec.colorHex || "#1C1C1C" }
      ],
      availableSizes: spec.availableSizes || ["S", "M", "L", "XL"],
      material: spec.material || "Combed Cotton",
      weight: spec.weight || "450 GSM",
      fabricGsm: spec.fabricGsm || "450",
      fit: spec.fit || "Boxy Drop Shoulder",
      printMethod: spec.printMethod || "High-Density Puff & Screen Print",
      edition: spec.edition || "050 SPECIMENS // SERIES 01",
      editionDetails: spec.editionDetails || "Archival Studio Allocation",
      careInstructions: spec.careInstructions || "Machine wash cold inside out // Air dry",
      finish: spec.finish || "",
      dimensions: spec.dimensions || "",
      capacity: spec.capacity || "",
      images: spec.images && spec.images.length > 0 ? spec.images : ["preview.png"]
    };
    try {
      navigator.clipboard.writeText(JSON.stringify(jsonToCopy, null, 2));
      soundManager.playSuccess(0.12);
      showNotification("success", "COPIED SPECIMEN.JSON TO CLIPBOARD // PASTE INTO /src/Artifacts/[artifact]/[specimen]/");
    } catch {
      showNotification("error", "Could not write to clipboard.");
    }
  };

  const copyArtifactJson = (art: Partial<Artifact>) => {
    const jsonToCopy = {
      id: art.id || `art_${Date.now()}`,
      artifactId: art.artifactId || "SYM-01",
      name: art.name || "ARTIFACT",
      shortDescription: art.shortDescription || "",
      description: art.description || "",
      concept: art.concept || "",
      inscription: art.inscription || "",
      pillar1Represents: art.pillar1Represents || "",
      pillar2WhyChosen: art.pillar2WhyChosen || "",
      pillar3Communicates: art.pillar3Communicates || "",
      pillar4WearerCarries: art.pillar4WearerCarries || "",
      symbolicTagline: art.symbolicTagline || "",
      collectionName: art.collectionName || "Be Palestine",
      tags: art.tags || ["Series 01"],
      status: art.status || "coming_soon",
      isComingSoon: art.status === "coming_soon" || Boolean(art.isComingSoon),
      launchDate: art.launchDate || "",
      launchAnnouncement: art.launchAnnouncement || "",
      order: art.order || 1,
      setDiscountPercentage: art.setDiscountPercentage || 10
    };
    try {
      navigator.clipboard.writeText(JSON.stringify(jsonToCopy, null, 2));
      soundManager.playSuccess(0.12);
      showNotification("success", "COPIED ARTIFACT.JSON TO CLIPBOARD // PASTE INTO /src/Artifacts/[artifact]/");
    } catch {
      showNotification("error", "Could not write to clipboard.");
    }
  };

  const loadData = async (forceServer: boolean = false) => {
    setLoading(true);
    if (forceServer) {
      soundManager.playClick(0.12);
    }
    try {
      const [data, camp] = await Promise.all([
        fetchArtifactsWithSpecimens(forceServer),
        fetchComingSoonCampaign(forceServer),
      ]);
      setArtifactsWithSpecs(data);
      setCampaign(camp);
      setBannerDraft(camp.bannerText || "");
      if (data.length > 0 && !activeArtifactId) {
        setActiveArtifactId(data[0].id);
      }
      if (forceServer) {
        soundManager.playSuccess(0.12);
        showNotification("success", `SYNCED // ${data.length} ARTIFACTS LOADED FROM GITHUB REPO (/src/Artifacts/)`);
      }
    } catch (err: any) {
      console.error("Failed to load artifacts and specimens:", err);
      showNotification("error", "Failed to load artifacts catalog.");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEditArtifact = (artifact: ArtifactWithSpecimens) => {
    soundManager.playClick(0.12);
    setModalError(null);
    const { specimens: _omitSpecs, ...cleanArtifact } = artifact as any;
    const rawStatus = String(cleanArtifact.status || "").toLowerCase().trim();
    const normalizedEditStatus: ArtifactStatus =
      rawStatus === "coming-soon" || rawStatus === "coming_soon"
        ? "coming_soon"
        : rawStatus === "draft" || rawStatus === "archived" || rawStatus === "published"
          ? (rawStatus as ArtifactStatus)
          : rawStatus === "active" || rawStatus === "available"
            ? "published"
            : (cleanArtifact.isComingSoon || cleanArtifact.comingSoon ? "coming_soon" : "published");
    setEditingArtifact({
      ...cleanArtifact,
      status: normalizedEditStatus,
      isComingSoon: normalizedEditStatus === "coming_soon",
      comingSoon: normalizedEditStatus === "coming_soon",
    });
  };

  // Auto-open the requested artifact edit modal when launched from storefront "EDIT ARTIFACT" button
  useEffect(() => {
    if (!initialEditArtifactId || artifactsWithSpecs.length === 0) return;
    const key = String(initialEditArtifactId || "").toLowerCase().trim();
    const matched = artifactsWithSpecs.find(
      (a) => a.id.toLowerCase() === key || String(a.artifactId || "").toLowerCase() === key
    );
    if (matched) {
      setActiveArtifactId(matched.id);
      handleOpenEditArtifact(matched);
      onInitialEditConsumed?.();
    }
  }, [initialEditArtifactId, artifactsWithSpecs, onInitialEditConsumed]);

  const handleCreateNewArtifact = () => {
    soundManager.playClick(0.12);
    setModalError(null);
    const nextSeq = getNextSequentialCode();
    setEditingArtifact({
      id: `art_${Date.now()}`,
      artifactId: nextSeq.code,
      name: "",
      shortDescription: "",
      description: "",
      graphic: "/Logo_NoName.jpg",
      images: ["/Logo_NoName.jpg"],
      inscription: "",
      pillar1Represents: "",
      pillar2WhyChosen: "",
      pillar3Communicates: "",
      pillar4WearerCarries: "",
      collectionName: "Be Symbolic",
      tags: ["Series 01"],
      status: "coming_soon",
      isComingSoon: true,
      comingSoon: true,
      launchDate: "SERIES 01 // RELEASING SOON",
      launchAnnouncement: "",
      specimenIds: [],
      order: nextSeq.order,
      completeSetDiscountPercent: 10
    });
  };

  // Determine the next artifact in line based on sequential order
  const orderedArtifacts = [...artifactsWithSpecs].sort(
    (a, b) => (a.order ?? 999) - (b.order ?? 999) || (a.createdAt ?? 0) - (b.createdAt ?? 0)
  );
  const nextArtifactCandidate =
    orderedArtifacts.find((a) => campaign.targetArtifactId && a.id === campaign.targetArtifactId && isArtifactComingSoon(a)) ||
    orderedArtifacts.find((a) => isArtifactComingSoon(a)) ||
    orderedArtifacts.find((a) => a.status === "draft") ||
    null;

  const getNextSequentialCode = () => {
    let maxSeq = 0;
    for (const a of orderedArtifacts) {
      if (typeof a.order === "number" && a.order < 999) maxSeq = Math.max(maxSeq, a.order);
      const m = String(a.artifactId || "").match(/(\d+)/);
      if (m) maxSeq = Math.max(maxSeq, parseInt(m[1], 10));
    }
    const nextNum = maxSeq + 1;
    return {
      order: nextNum,
      code: `SYM-${String(nextNum).padStart(2, "0")}`,
      padded: String(nextNum).padStart(2, "0"),
    };
  };

  const handleToggleGlobalComingSoonCampaign = async () => {
    const nextEnabled = !(campaign.enabled !== false);
    soundManager.playToggle(0.14);
    setTogglingCampaign(true);
    try {
      let resolvedTargetId = campaign.targetArtifactId || "";

      const safeBannerDraft = typeof bannerDraft === "string" ? bannerDraft.trim() : "";

      if (nextEnabled) {
        if (nextArtifactCandidate) {
          const { specimens: _omitSpecs, ...cleanCandidate } = nextArtifactCandidate as any;
          if (!isArtifactComingSoon(nextArtifactCandidate)) {
            await saveArtifact({
              ...(cleanCandidate as Artifact),
              status: "coming_soon",
              isComingSoon: true,
              comingSoon: true,
              launchDate: nextArtifactCandidate.launchDate || "UPCOMING LAUNCH",
            });
          }
          resolvedTargetId = nextArtifactCandidate.id;
        } else {
          // All existing artifacts are published: create the next sequential Coming Soon slot in the repo
          const seq = getNextSequentialCode();
          const created = await saveArtifact({
            id: `art_upcoming_${seq.padded}`,
            artifactId: seq.code,
            name: "",
            shortDescription: "",
            description: "",
            concept: "",
            graphic: "",
            images: [],
            inscription: "",
            collectionName: "",
            tags: [],
            status: "coming_soon",
            isComingSoon: true,
            comingSoon: true,
            launchDate: "UPCOMING LAUNCH",
            launchAnnouncement: safeBannerDraft,
            specimenIds: [],
            setDiscountPercentage: 10,
            order: seq.order,
          } as Artifact);
          resolvedTargetId = created.id;
        }
      }

      const savedCampaign = await saveComingSoonCampaign({
        enabled: nextEnabled,
        targetArtifactId: resolvedTargetId,
        bannerText: safeBannerDraft,
      });
      setCampaign(savedCampaign);
      showNotification(
        "success",
        (nextEnabled
          ? "SITE-WIDE COMING SOON DROP MODE ENABLED // RIBBONS & NEXT ARTIFACT TEASER LIVE."
          : "COMING SOON DROP MODE TURNED OFF // CLEAN ARCHIVE MODE.") + getSyncTargetSuffix()
      );
      await loadData(true);
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      showNotification("error", "Could not toggle Coming Soon drop mode: " + (err?.message || "Unknown error"));
    } finally {
      setTogglingCampaign(false);
    }
  };

  const handleSaveCampaignBanner = async () => {
    soundManager.playClick(0.12);
    setTogglingCampaign(true);
    try {
      const safeBannerDraft = typeof bannerDraft === "string" ? bannerDraft.trim() : "";
      const savedCampaign = await saveComingSoonCampaign({
        enabled: campaign.enabled !== false,
        targetArtifactId: nextArtifactCandidate?.id || campaign.targetArtifactId || "",
        bannerText: safeBannerDraft,
      });
      setCampaign(savedCampaign);
      showNotification("success", "Scrolling ribbon announcement saved" + getSyncTargetSuffix());
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      showNotification("error", "Could not save ribbon text: " + (err?.message || "Unknown error"));
    } finally {
      setTogglingCampaign(false);
    }
  };

  const handleToggleComingSoonLaunch = async (artifact: Artifact) => {
    const currentlyComingSoon = isArtifactComingSoon(artifact);
    soundManager.playClick(0.14);
    try {
      const safeBannerDraft = typeof bannerDraft === "string" ? bannerDraft.trim() : "";
      const { specimens: _omitSpecs, ...cleanArtifact } = artifact as any;
      await saveArtifact({
        ...(cleanArtifact as Artifact),
        status: currentlyComingSoon ? "published" : "coming_soon",
        isComingSoon: !currentlyComingSoon,
        comingSoon: !currentlyComingSoon
      });
      if (!currentlyComingSoon) {
        await saveComingSoonCampaign({
          enabled: true,
          targetArtifactId: artifact.id,
          bannerText: safeBannerDraft,
        });
      }
      showNotification(
        "success",
        (currentlyComingSoon
          ? `LAUNCHED LIVE: "${artifact.name || artifact.artifactId}" IS NOW PUBLISHED.`
          : `PRE-LAUNCH ACTIVE: "${artifact.name || artifact.artifactId}" SET TO COMING SOON.`) + getSyncTargetSuffix()
      );
      await loadData(true);
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      showNotification("error", "Failed to update launch status: " + (err?.message || "Unknown error"));
    }
  };

  const handleSaveArtifact = async () => {
    if (!editingArtifact) return;
    setModalError(null);
    const normalizedStatus: ArtifactStatus = editingArtifact.status || "coming_soon";
    const isComing = normalizedStatus === "coming_soon";
    const safeName = typeof editingArtifact.name === "string" ? editingArtifact.name.trim() : String(editingArtifact.name || "").trim();
    if (normalizedStatus === "published" && !safeName) {
      const msg = "Artifact name is required when Lifecycle Stage is Published.";
      setModalError(msg);
      showNotification("error", msg);
      return;
    }

    setSaving(true);
    soundManager.playClick(0.16);
    try {
      const { specimens: _omitSpecs, ...cleanPayload } = editingArtifact as any;
      const saved = await saveArtifact({
        ...(cleanPayload as Artifact),
        status: normalizedStatus,
        isComingSoon: isComing,
        comingSoon: isComing
      });
      showNotification("success", `Artifact "${saved.name || saved.artifactId || "ARTIFACT"}" saved (${saved.status.toUpperCase()})` + getSyncTargetSuffix());
      setActiveArtifactId(saved.id);
      if (onArtifactSaved) onArtifactSaved(saved);
      setEditingArtifact(null);
      setModalError(null);
      await loadData(true);
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Error saving artifact:", err);
      const errMsg = "Could not save artifact: " + (err?.message || "Unknown error");
      setModalError(errMsg);
      showNotification("error", errMsg);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArtifact = (artifact: Artifact) => {
    soundManager.playClick(0.14);
    setConfirmDeleteTarget({ type: "artifact", artifact });
  };

  const handleCreateNewSpecimen = (parentArtifact: Artifact) => {
    soundManager.playClick(0.12);
    const defaultMedium = CANONICAL_SPECIMEN_MEDIUMS[0];
    setEditingSpecimen({
      parentArtifact,
      specimen: {
        id: `spec_${Date.now()}`,
        parentArtifactId: parentArtifact.id,
        medium: defaultMedium.name,
        mediumCategory: defaultMedium.category,
        sku: `${parentArtifact.artifactId || "SYM"}-${defaultMedium.name.slice(0, 3).toUpperCase()}`,
        price: defaultMedium.defaultPrice || 4200,
        inventory: 25,
        availability: true,
        status: "available",
        images: [],
        garmentType: defaultMedium.defaultGarmentTypes?.[0] || "Heavyweight Boxy",
        availableSizes: defaultMedium.defaultSizes || ["S", "M", "L", "XL"],
        color: "Carbon Black",
        colorHex: "#1C1C1C"
      }
    });
  };

  const handleSaveSpecimen = async () => {
    if (!editingSpecimen || !editingSpecimen.specimen.medium) {
      showNotification("error", "Specimen medium and price are required.");
      return;
    }

    setSaving(true);
    soundManager.playClick(0.16);
    try {
      await saveSpecimen(editingSpecimen.specimen as Specimen);
      showNotification("success", `Specimen saved under "${editingSpecimen.parentArtifact.name}"` + getSyncTargetSuffix());
      setEditingSpecimen(null);
      await loadData(true);
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Error saving specimen:", err);
      showNotification("error", "Could not save specimen: " + (err?.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSpecimen = (specimenId: string, label?: string) => {
    soundManager.playClick(0.14);
    setConfirmDeleteTarget({
      type: "specimen",
      specimenId,
      label: label || specimenId,
    });
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTarget) return;
    setDeletingTarget(true);
    try {
      if (confirmDeleteTarget.type === "artifact") {
        await deleteArtifact(confirmDeleteTarget.artifact.id, true);
        showNotification(
          "success",
          `Artifact "${confirmDeleteTarget.artifact.name || confirmDeleteTarget.artifact.artifactId}" deleted` + getSyncTargetSuffix()
        );
        if (editingArtifact?.id === confirmDeleteTarget.artifact.id) {
          setEditingArtifact(null);
        }
        if (activeArtifactId === confirmDeleteTarget.artifact.id) {
          setActiveArtifactId(null);
        }
      } else {
        await deleteSpecimen(confirmDeleteTarget.specimenId);
        showNotification("success", `Specimen "${confirmDeleteTarget.label}" deleted` + getSyncTargetSuffix());
      }
      setConfirmDeleteTarget(null);
      await loadData(true);
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Delete operation failed:", err);
      showNotification("error", "Delete failed: " + (err?.message || "Unknown error"));
    } finally {
      setDeletingTarget(false);
    }
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "artifact_graphic" | "artifact_image" | "specimen_image"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const dataUrl = await processFileToCompressedDataUrl(file, 1400);
      if (target === "artifact_graphic" && editingArtifact) {
        setEditingArtifact(prev => {
          if (!prev) return prev;
          const restImages = Array.isArray(prev.images) ? prev.images.slice(1) : [];
          return {
            ...prev,
            graphic: dataUrl,
            images: [dataUrl, ...restImages],
          };
        });
      } else if (target === "artifact_image" && editingArtifact) {
        setEditingArtifact(prev => ({ 
          ...prev, 
          images: [...(prev?.images || []), dataUrl] 
        }));
      } else if (target === "specimen_image" && editingSpecimen) {
        setEditingSpecimen(prev => prev ? ({
          ...prev,
          specimen: {
            ...prev.specimen,
            images: [...(prev.specimen.images || []), dataUrl]
          }
        }) : null);
      }
      showNotification("success", "Image asset compressed and staged.");
    } catch (err: any) {
      showNotification("error", "Image upload failed: " + err.message);
    }
  };

  return (
    <div className="space-y-8 select-none">
      {/* Toast Notification (fixed above modals so save feedback is always visible) */}
      {notification && (
        <div className={`fixed top-5 right-5 z-[300] max-w-md p-4 border-2 font-mono text-xs font-black uppercase flex items-center justify-between gap-3 shadow-[4px_4px_0px_#050505] ${
          notification.type === "success" 
            ? "bg-emerald-950 border-emerald-500 text-emerald-300" 
            : "bg-red-950 border-red-500 text-red-200"
        }`}>
          <span>{notification.message}</span>
          <button type="button" onClick={() => setNotification(null)} className="cursor-pointer shrink-0">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-brand-text pb-6">
        <div>
          <span className="font-mono text-xs font-black uppercase text-brand-accent tracking-widest bg-brand-accent/10 px-3 py-1 border border-brand-accent/30 inline-block">
            [ ATELIER ARCHIVE // SPECIMEN ARCHITECTURE ]
          </span>
          <h2 className="text-2xl sm:text-4xl font-mono font-black uppercase tracking-tight text-brand-text mt-2">
            ARTIFACTS &amp; SPECIMENS STUDIO
          </h2>
          <p className="font-mono text-xs text-brand-text/70 uppercase mt-1">
            // ARTIFACT = CONCEPT &amp; INSCRIPTION • SPECIMEN = PHYSICAL TACTILE MEDIUM (T-SHIRT, HOODIE, CAP, MUG)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading}
            className="px-3.5 sm:px-4 py-3 bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-all cursor-pointer flex items-center gap-2 active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50"
            title="Reload artifacts directly from /src/Artifacts/ GitHub repository"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>SYNC REPO</span>
          </button>

          <button
            type="button"
            onClick={handleCreateNewArtifact}
            className="px-5 py-3 bg-brand-accent hover:bg-black text-white font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[4px_4px_0px_#050505] transition-all cursor-pointer flex items-center gap-2"
          >
            <Plus size={16} />
            <span>NEW ARTIFACT</span>
          </button>
        </div>
      </div>

      {/* Site-Wide Next Artifact Coming Soon Toggle Card */}
      <div
        className={`border-2 border-brand-text p-4 sm:p-5 shadow-[4px_4px_0px_#050505] transition-colors ${
          campaign.enabled !== false ? "bg-brand-surface" : "bg-brand-bg"
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Clock size={14} className={campaign.enabled !== false ? "text-[#ff4500]" : "text-brand-text/50"} />
              <span className="font-mono text-xs sm:text-sm font-black uppercase tracking-wider text-brand-text">
                NEXT ARTIFACT COMING SOON // WEBSITE DROP DECORATION
              </span>
              <span
                className={`px-2 py-0.5 border border-brand-text font-mono text-[10px] font-black uppercase ${
                  campaign.enabled !== false
                    ? "bg-[#ff4500] text-white"
                    : "bg-brand-surface text-brand-text/70"
                }`}
              >
                {campaign.enabled !== false ? "ON // ACTIVE SITE-WIDE" : "OFF // CLEAN ARCHIVE"}
              </span>
            </div>
            <p className="font-mono text-[11px] text-brand-text/75 uppercase">
              {campaign.enabled !== false
                ? `NEXT IN LINE (${
                    nextArtifactCandidate
                      ? `${nextArtifactCandidate.artifactId || nextArtifactCandidate.id}${nextArtifactCandidate.name ? ` — ${nextArtifactCandidate.name}` : ""}`
                      : getNextSequentialCode().code
                  }) IS SET AS COMING SOON WITH SCROLLING RIBBONS & SITE DROP DECORATIONS.`
                : "WHEN ON, SETS THE NEXT SEQUENTIAL ARTIFACT AS COMING SOON AND DECORATES THE ENTIRE WEBSITE WITH SCROLLING RIBBONS. CURRENTLY OFF."}
            </p>
          </div>

          <div className="flex items-center gap-3 self-start lg:self-auto shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={campaign.enabled !== false}
              disabled={togglingCampaign}
              onClick={handleToggleGlobalComingSoonCampaign}
              className={`px-4 py-2.5 border-2 border-brand-text shadow-[3px_3px_0px_#050505] font-mono text-xs font-black uppercase flex items-center gap-3 cursor-pointer transition-all active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-50 ${
                campaign.enabled !== false
                  ? "bg-[#ff4500] text-white hover:bg-black"
                  : "bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg"
              }`}
            >
              <span
                className={`w-9 h-5 border border-brand-text relative inline-flex items-center p-0.5 transition-colors ${
                  campaign.enabled !== false ? "bg-black justify-end" : "bg-brand-bg justify-start"
                }`}
              >
                <span className="w-3.5 h-3.5 bg-white border border-brand-text block" />
              </span>
              <span>
                {togglingCampaign
                  ? "UPDATING..."
                  : campaign.enabled !== false
                  ? "COMING SOON: ON"
                  : "COMING SOON: OFF"}
              </span>
            </button>
          </div>
        </div>

        {/* Optional Announcement Text Customizer when enabled or preparing */}
        <div className="mt-4 pt-3 border-t border-brand-text/20 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <label className="font-mono text-[10px] font-black uppercase text-brand-text/70 shrink-0">
            RIBBON COPY OVERRIDE:
          </label>
          <input
            type="text"
            value={bannerDraft}
            onChange={(e) => setBannerDraft(e.target.value)}
            placeholder="e.g. ARTIFACT 002 DROPPING SOON // STAY STEADFAST"
            className="flex-1 bg-brand-bg border border-brand-text px-2.5 py-1.5 font-mono text-xs text-brand-text"
          />
          <button
            type="button"
            disabled={togglingCampaign}
            onClick={handleSaveCampaignBanner}
            className="px-3.5 py-1.5 bg-brand-text text-brand-bg hover:bg-[#ff4500] hover:text-white border border-brand-text font-mono text-[10px] font-black uppercase cursor-pointer transition-colors disabled:opacity-50 shrink-0"
          >
            SAVE RIBBON TEXT
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center font-mono text-xs font-bold text-brand-text/60 animate-pulse">
          // ACCESSING ARCHIVAL ARTIFACT REGISTRY...
        </div>
      ) : artifactsWithSpecs.length === 0 ? (
        <div className="p-12 border-2 border-dashed border-brand-text/30 text-center space-y-4">
          <p className="font-mono text-sm font-bold text-brand-text/60 uppercase">
            No artifacts found in registry.
          </p>
          <button
            type="button"
            onClick={handleCreateNewArtifact}
            className="px-4 py-2 bg-brand-text text-brand-bg font-mono text-xs font-black uppercase"
          >
            Create Initial Artifact
          </button>
        </div>
      ) : (
        /* Artifacts List & Specimen Hierarchy */
        <div className="space-y-6">
          {artifactsWithSpecs.map((artifact) => {
            const isExpanded = activeArtifactId === artifact.id;
            return (
              <div 
                key={artifact.id}
                className="bg-brand-surface border-2 border-brand-text shadow-[4px_4px_0px_#050505] overflow-hidden"
              >
                {/* Artifact Summary Bar */}
                <div 
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-brand-text bg-brand-surface hover:bg-brand-bg/50 transition-colors cursor-pointer"
                  onClick={() => setActiveArtifactId(isExpanded ? null : artifact.id)}
                >
                  <div className="flex items-center gap-4">
                    <button 
                      type="button" 
                      className="p-1 border border-brand-text/40 bg-brand-bg text-brand-text"
                    >
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>

                    <div className="w-12 h-12 bg-black border border-brand-text shrink-0 overflow-hidden flex items-center justify-center">
                      <img 
                        src={artifact.graphic || artifact.images?.[0] || "/Logo_NoName.jpg"} 
                        alt={artifact.name}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-black text-brand-accent uppercase">
                          {artifact.artifactId || "SYM"}
                        </span>
                        <h3 className="font-mono text-lg font-black text-brand-text uppercase">
                          {artifact.name || (isArtifactComingSoon(artifact) ? "COMING SOON CARD (PRE-LAUNCH)" : "UNNAMED ARTIFACT")}
                        </h3>
                        {artifact.inscription && (
                          <span className="font-serif text-sm font-bold text-brand-text/80 px-2 py-0.5 bg-brand-bg border border-brand-text/20">
                            {artifact.inscription}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-brand-text/60 mt-1">
                        <span>COLLECTION: {artifact.collectionName || "UNASSIGNED"}</span>
                        <span>•</span>
                        <span>{artifact.specimens?.length || 0} PHYSICAL SPECIMENS</span>
                        <span>•</span>
                        {(() => {
                          const visTag = getArtifactVisibilityTag(artifact);
                          return visTag ? (
                            <span className={`uppercase px-1.5 py-0.5 border font-black inline-flex items-center gap-1 ${visTag.badgeClass}`}>
                              {isArtifactComingSoon(artifact) && <Clock size={10} />}
                              <span>{visTag.label}</span>
                            </span>
                          ) : (
                            <span className="uppercase text-green-500 font-black">PUBLISHED</span>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 self-end md:self-auto" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => handleToggleComingSoonLaunch(artifact)}
                      className={`px-2.5 py-1.5 border font-mono text-[10px] font-black uppercase transition-colors cursor-pointer flex items-center gap-1.5 ${
                        isArtifactComingSoon(artifact)
                          ? "border-green-600 bg-green-600 text-white hover:bg-green-700"
                          : "border-[#ff4500] text-[#ff4500] hover:bg-[#ff4500] hover:text-white"
                      }`}
                      title={isArtifactComingSoon(artifact) ? "Publish & launch artifact live" : "Move artifact back to Coming Soon announcement"}
                    >
                      {isArtifactComingSoon(artifact) ? <Rocket size={12} /> : <Clock size={12} />}
                      <span>{isArtifactComingSoon(artifact) ? "LAUNCH LIVE" : "SET COMING SOON"}</span>
                    </button>
                    {onViewArtifactInStore && (
                      <button
                        type="button"
                        onClick={() => onViewArtifactInStore(artifact.id)}
                        className="p-2 border border-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
                        title="View Artifact Dossier in Store"
                      >
                        <ExternalLink size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenEditArtifact(artifact)}
                      className="p-2 border border-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
                      title="Edit Artifact Meta & Pillars"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (onEditSpecimensInTab) {
                          soundManager.playClick(0.12);
                          onEditSpecimensInTab(artifact.id);
                        } else {
                          handleCreateNewSpecimen(artifact);
                        }
                      }}
                      className="px-3 py-1.5 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white font-mono text-[10px] font-black uppercase transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Layers size={12} />
                      <span>SPECIMENS TAB</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteArtifact(artifact)}
                      className="p-2 border border-red-500 text-red-500 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
                      title="Delete Artifact"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Expanded Child Specimens Matrix */}
                {isExpanded && (
                  <div className="p-6 bg-brand-bg space-y-4">
                    <div className="flex items-center justify-between border-b border-brand-text/20 pb-2">
                      <span className="font-mono text-xs font-black uppercase tracking-wider text-brand-text">
                        PHYSICAL MANIFESTATIONS ({artifact.specimens?.length || 0} SPECIMENS)
                      </span>
                      <span className="font-mono text-[10px] text-brand-text/60 uppercase">
                        COMPLETE SET ACQUISITION DISCOUNT: {artifact.completeSetDiscountPercent || 10}%
                      </span>
                    </div>

                    {!artifact.specimens || artifact.specimens.length === 0 ? (
                      <div className="p-8 border border-dashed border-brand-text/30 text-center space-y-2">
                        <p className="font-mono text-xs text-brand-text/60 uppercase">
                          No physical specimens attached to this design yet.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleCreateNewSpecimen(artifact)}
                          className="px-3 py-1.5 bg-brand-text text-brand-bg font-mono text-[10px] font-black uppercase cursor-pointer"
                        >
                          Attach First Specimen
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {artifact.specimens.map((spec) => (
                          <div 
                            key={spec.id}
                            className="bg-brand-surface border border-brand-text p-4 space-y-3 relative group"
                          >
                            <div className="flex items-start gap-3">
                              <div className="w-14 h-14 bg-black border border-brand-text shrink-0 overflow-hidden flex items-center justify-center">
                                <img 
                                  src={spec.images?.[0] || "/Logo_NoName.jpg"} 
                                  alt={spec.medium}
                                  className="w-full h-full object-cover"
                                />
                              </div>

                              <div className="flex-1 min-w-0">
                                <span className="font-mono text-[9px] font-black text-brand-accent uppercase block">
                                  {spec.sku}
                                </span>
                                <h4 className="font-mono text-sm font-black text-brand-text uppercase truncate">
                                  {spec.medium}
                                </h4>
                                <div className="font-mono text-xs font-bold text-brand-text mt-0.5">
                                  PKR {spec.price?.toLocaleString()}
                                </div>
                              </div>
                            </div>

                            <div className="font-mono text-[10px] text-brand-text/70 space-y-1 border-t border-brand-text/10 pt-2">
                              <div className="flex justify-between">
                                <span>INVENTORY:</span>
                                <span className="font-bold">{spec.inventory} UNITS</span>
                              </div>
                              <div className="flex justify-between">
                                <span>GARMENT / CUT:</span>
                                <span>{spec.garmentType || "Standard"}</span>
                              </div>
                              {spec.color && (
                                <div className="flex justify-between">
                                  <span>SHADE:</span>
                                  <span>{spec.color}</span>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-brand-text/10">
                              <button
                                type="button"
                                onClick={() => copySpecimenJson(spec)}
                                className="px-2 py-1 border border-brand-text/50 text-[9px] font-mono font-bold uppercase hover:bg-brand-accent hover:text-white hover:border-brand-accent transition-colors cursor-pointer flex items-center gap-1"
                                title="Copy universal specimen.json format"
                              >
                                <Copy size={11} />
                                <span>JSON</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  soundManager.playClick(0.12);
                                  setEditingSpecimen({ parentArtifact: artifact, specimen: spec });
                                }}
                                className="px-2.5 py-1 border border-brand-text text-[9px] font-mono font-bold uppercase hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
                              >
                                Edit Spec
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSpecimen(spec.id, spec.medium)}
                                className="p-1 text-red-500 hover:text-red-700 transition-colors cursor-pointer"
                                title="Remove specimen"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Artifact Edit Modal */}
      {editingArtifact && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto select-text">
          <div className="bg-brand-surface border-2 border-brand-text max-w-2xl w-full p-6 space-y-6 max-h-[90vh] overflow-y-auto shadow-[6px_6px_0px_#050505]">
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-4">
              <h3 className="font-mono text-lg font-black uppercase text-brand-text">
                {editingArtifact.id ? "EDIT ARTIFACT SPECIFICATION" : "CREATE NEW ARTIFACT"}
              </h3>
              <button 
                type="button" 
                onClick={() => setEditingArtifact(null)}
                className="p-1 hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Artifact ID / Code
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.artifactId || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, artifactId: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                    placeholder="e.g. SYM-01"
                  />
                </div>

                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Design Name *
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.name || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, name: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono font-bold"
                    placeholder="e.g. SUMUD"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Primary Symbol Inscription
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.inscription || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, inscription: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-serif font-bold text-sm"
                    placeholder="e.g. صُمُود"
                  />
                </div>

                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Collection Name
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.collectionName || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, collectionName: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                    placeholder="e.g. Be Palestine"
                  />
                </div>
              </div>

              {/* Pre-Launch Announcement & Lifecycle Status */}
              <div className="p-4 bg-brand-bg border border-[#ff4500]/50 space-y-3">
                <span className="font-black text-[#ff4500] uppercase block">
                  // PRE-LAUNCH LIFECYCLE &amp; COMING SOON ANNOUNCEMENT
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                      Lifecycle Stage *
                    </label>
                    <select
                      value={editingArtifact.status || "coming_soon"}
                      onChange={(e) => {
                        const nextStatus = e.target.value as ArtifactStatus;
                        const isComing = nextStatus === "coming_soon";
                        setEditingArtifact({
                          ...editingArtifact,
                          status: nextStatus,
                          isComingSoon: isComing,
                          comingSoon: isComing
                        });
                      }}
                      className="w-full bg-brand-surface border border-brand-text p-2 font-mono font-bold text-xs"
                    >
                      <option value="coming_soon">COMING SOON (Pre-Launch Announcement)</option>
                      <option value="published">PUBLISHED (Live Launch)</option>
                      <option value="draft">DRAFT (Hidden)</option>
                      <option value="archived">ARCHIVED</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                      Launch Timing / Date Label
                    </label>
                    <input
                      type="text"
                      value={editingArtifact.launchDate || ""}
                      onChange={(e) => setEditingArtifact({ ...editingArtifact, launchDate: e.target.value })}
                      className="w-full bg-brand-surface border border-brand-text p-2 font-mono text-xs"
                      placeholder="e.g. SERIES 01 // RELEASING SOON"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Hero Launch Ribbon &amp; Pre-Launch Announcement Copy
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.launchAnnouncement || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, launchAnnouncement: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-mono text-xs"
                    placeholder="e.g. ARTIFACT 002 // UPCOMING ARCHIVAL LAUNCH"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-brand-text/70 uppercase block mb-1">
                  Short Description
                </label>
                <textarea
                  value={editingArtifact.shortDescription || ""}
                  onChange={(e) => setEditingArtifact({ ...editingArtifact, shortDescription: e.target.value })}
                  rows={2}
                  className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                  placeholder="Concise theological/ideological summary..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Curatorial Concept / Thesis
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.concept || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, concept: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                    placeholder="e.g. Steadfastness as quiet refusal..."
                  />
                </div>

                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Symbolic Tagline
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.symbolicTagline || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, symbolicTagline: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                    placeholder="e.g. Unyielding Witness"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-brand-text/70 uppercase block mb-1">
                  Full Editorial Description
                </label>
                <textarea
                  value={editingArtifact.description || ""}
                  onChange={(e) => setEditingArtifact({ ...editingArtifact, description: e.target.value })}
                  rows={3}
                  className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                  placeholder="Extended artifact dossier statement..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Display Order
                  </label>
                  <input
                    type="number"
                    value={editingArtifact.order ?? 1}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, order: Number(e.target.value) })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Set Discount (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={editingArtifact.completeSetDiscountPercent ?? editingArtifact.setDiscountPercentage ?? 10}
                    onChange={(e) => {
                      const pct = Number(e.target.value);
                      setEditingArtifact({
                        ...editingArtifact,
                        completeSetDiscountPercent: pct,
                        setDiscountPercentage: pct
                      });
                    }}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={Array.isArray(editingArtifact.tags) ? editingArtifact.tags.join(", ") : ""}
                    onChange={(e) => setEditingArtifact({
                      ...editingArtifact,
                      tags: e.target.value.split(",").map(t => t.trim()).filter(Boolean)
                    })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                    placeholder="Series 01, Archival"
                  />
                </div>
              </div>

              {/* 4 Pillars of Symbolic Representation */}
              <div className="p-4 bg-brand-bg border border-brand-text/30 space-y-3">
                <span className="font-black text-brand-accent uppercase block">
                  // 4 PILLARS OF SYMBOLIC REPRESENTATION
                </span>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-0.5">
                    Pillar 01: Doctrine / Scriptural Roots (What the symbol represents)
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.pillar1Represents || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, pillar1Represents: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text/40 p-1.5 font-sans text-xs"
                  />
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-0.5">
                    Pillar 02: Intent / Selection (Why it was chosen)
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.pillar2WhyChosen || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, pillar2WhyChosen: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text/40 p-1.5 font-sans text-xs"
                  />
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-0.5">
                    Pillar 03: Public Witness (What wearing communicates)
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.pillar3Communicates || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, pillar3Communicates: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text/40 p-1.5 font-sans text-xs"
                  />
                </div>

                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-0.5">
                    Pillar 04: Inward Burden (What idea the wearer carries)
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.pillar4WearerCarries || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, pillar4WearerCarries: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text/40 p-1.5 font-sans text-xs"
                  />
                </div>
              </div>

              {/* Graphic Asset */}
              <div>
                <label className="font-bold text-brand-text/70 uppercase block mb-1">
                  Central Artwork Graphic Asset
                </label>
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-brand-bg border border-brand-text shrink-0 overflow-hidden flex items-center justify-center">
                    <img
                      src={editingArtifact.graphic || editingArtifact.images?.[0] || "/Logo_NoName.jpg"}
                      alt="Artifact Graphic Preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <input
                    type="text"
                    value={editingArtifact.graphic || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      const restImages = Array.isArray(editingArtifact.images) ? editingArtifact.images.slice(1) : [];
                      setEditingArtifact({
                        ...editingArtifact,
                        graphic: val,
                        images: val ? [val, ...restImages] : restImages,
                      });
                    }}
                    className="flex-1 bg-brand-bg border border-brand-text p-2 font-mono"
                    placeholder="/Logo_NoName.jpg or data URL"
                  />
                  <label className="px-3 py-2 bg-brand-text text-brand-bg font-bold cursor-pointer shrink-0 uppercase text-[10px]">
                    UPLOAD
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e, "artifact_graphic")}
                    />
                  </label>
                </div>
              </div>
            </div>

            {modalError && (
              <div className="p-3 bg-red-500/15 border-2 border-red-500 text-red-400 font-mono text-xs font-bold uppercase flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{modalError}</span>
                </div>
                <button type="button" onClick={() => setModalError(null)} className="cursor-pointer shrink-0">
                  <X size={14} />
                </button>
              </div>
            )}

            <div className="flex items-center justify-between border-t-2 border-brand-text pt-4">
              <button
                type="button"
                onClick={() => editingArtifact && copyArtifactJson(editingArtifact)}
                className="px-3 py-2 border border-brand-accent text-brand-accent hover:bg-brand-accent hover:text-white font-mono text-xs uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Copy universal artifact.json format"
              >
                <Copy size={13} />
                <span>COPY ARTIFACT.JSON</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditingArtifact(null);
                    setModalError(null);
                  }}
                  className="px-4 py-2 border border-brand-text font-mono text-xs uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveArtifact}
                  disabled={saving}
                  className="px-5 py-2 bg-brand-accent text-white font-mono text-xs font-black uppercase border border-brand-text cursor-pointer disabled:opacity-50"
                >
                  {saving ? "SAVING..." : "SAVE ARTIFACT"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Specimen Edit Modal */}
      {editingSpecimen && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-brand-surface border-2 border-brand-text max-w-lg w-full p-6 space-y-6 max-h-[90vh] overflow-y-auto shadow-[6px_6px_0px_#050505]">
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-4">
              <div>
                <span className="font-mono text-[10px] text-brand-accent font-black uppercase">
                  PARENT: {editingSpecimen.parentArtifact.name}
                </span>
                <h3 className="font-mono text-lg font-black uppercase text-brand-text">
                  CONFIGURE PHYSICAL SPECIMEN
                </h3>
              </div>
              <button 
                type="button" 
                onClick={() => setEditingSpecimen(null)}
                className="p-1 hover:bg-brand-text hover:text-brand-bg transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 font-mono text-xs">
              <div>
                <label className="font-bold text-brand-text/70 uppercase block mb-1">
                  Physical Medium *
                </label>
                <select
                  value={editingSpecimen.specimen.medium || ""}
                  onChange={(e) => {
                    const mediumName = e.target.value;
                    const matched = CANONICAL_SPECIMEN_MEDIUMS.find(m => m.name === mediumName);
                    setEditingSpecimen({
                      ...editingSpecimen,
                      specimen: {
                        ...editingSpecimen.specimen,
                        medium: mediumName,
                        mediumCategory: matched?.category || "wear",
                        price: matched?.defaultPrice || editingSpecimen.specimen.price || 4200,
                        garmentType: matched?.defaultGarmentTypes?.[0] || editingSpecimen.specimen.garmentType
                      }
                    });
                  }}
                  className="w-full bg-brand-bg border border-brand-text p-2 font-mono font-bold"
                >
                  {CANONICAL_SPECIMEN_MEDIUMS.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name} ({m.category.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Price (PKR) *
                  </label>
                  <input
                    type="number"
                    value={editingSpecimen.specimen.price || ""}
                    onChange={(e) => setEditingSpecimen({
                      ...editingSpecimen,
                      specimen: { ...editingSpecimen.specimen, price: Number(e.target.value) }
                    })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Inventory Units
                  </label>
                  <input
                    type="number"
                    value={editingSpecimen.specimen.inventory ?? 20}
                    onChange={(e) => setEditingSpecimen({
                      ...editingSpecimen,
                      specimen: { ...editingSpecimen.specimen, inventory: Number(e.target.value) }
                    })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Garment Cut / Silhouette
                  </label>
                  <input
                    type="text"
                    value={editingSpecimen.specimen.garmentType || ""}
                    onChange={(e) => setEditingSpecimen({
                      ...editingSpecimen,
                      specimen: { ...editingSpecimen.specimen, garmentType: e.target.value }
                    })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                    placeholder="e.g. Drop Shoulder"
                  />
                </div>

                <div>
                  <label className="font-bold text-brand-text/70 uppercase block mb-1">
                    Color Shade
                  </label>
                  <input
                    type="text"
                    value={editingSpecimen.specimen.color || ""}
                    onChange={(e) => setEditingSpecimen({
                      ...editingSpecimen,
                      specimen: { ...editingSpecimen.specimen, color: e.target.value }
                    })}
                    className="w-full bg-brand-bg border border-brand-text p-2 font-mono"
                    placeholder="e.g. Carbon Black"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="font-bold text-brand-text/70 uppercase block">
                  Specimen Images (1st Image = Specimen Thumbnail)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={editingSpecimen.specimen.images?.[0] || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      const rest = (editingSpecimen.specimen.images || []).slice(1);
                      setEditingSpecimen({
                        ...editingSpecimen,
                        specimen: {
                          ...editingSpecimen.specimen,
                          images: val ? [val, ...rest] : rest
                        }
                      });
                    }}
                    className="flex-1 bg-brand-bg border border-brand-text p-2 font-mono text-[11px]"
                    placeholder="Primary specimen image URL or upload"
                  />
                  <label className="px-3 py-2 bg-brand-text text-brand-bg font-bold cursor-pointer shrink-0 uppercase text-[10px]">
                    UPLOAD
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e, "specimen_image")}
                    />
                  </label>
                </div>

                {Array.isArray(editingSpecimen.specimen.images) && editingSpecimen.specimen.images.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {editingSpecimen.specimen.images.map((imgUrl, idx) => (
                      <div key={idx} className="relative aspect-square border border-brand-text bg-brand-bg group overflow-hidden">
                        <img
                          src={imgUrl}
                          alt={`Specimen view ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        {idx === 0 && (
                          <span className="absolute top-1 left-1 bg-brand-accent text-white text-[8px] font-black uppercase px-1 py-0.5">
                            1ST // THUMB
                          </span>
                        )}
                        <div className="absolute inset-0 bg-black/75 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-1 transition-opacity p-1">
                          {idx !== 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const list = [...(editingSpecimen.specimen.images || [])];
                                const [picked] = list.splice(idx, 1);
                                list.unshift(picked);
                                setEditingSpecimen({
                                  ...editingSpecimen,
                                  specimen: { ...editingSpecimen.specimen, images: list }
                                });
                              }}
                              className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-white text-black cursor-pointer"
                            >
                              SET 1ST
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const list = (editingSpecimen.specimen.images || []).filter((_, i) => i !== idx);
                              setEditingSpecimen({
                                ...editingSpecimen,
                                specimen: { ...editingSpecimen.specimen, images: list }
                              });
                            }}
                            className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-red-600 text-white cursor-pointer"
                          >
                            REMOVE
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t-2 border-brand-text pt-4">
              <button
                type="button"
                onClick={() => editingSpecimen && copySpecimenJson(editingSpecimen.specimen)}
                className="px-3 py-2 border border-brand-accent text-brand-accent hover:bg-brand-accent hover:text-white font-mono text-xs uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Copy universal specimen.json format"
              >
                <Copy size={13} />
                <span>COPY SPECIMEN.JSON</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEditingSpecimen(null)}
                  className="px-4 py-2 border border-brand-text font-mono text-xs uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveSpecimen}
                  disabled={saving}
                  className="px-5 py-2 bg-brand-accent text-white font-mono text-xs font-black uppercase border border-brand-text cursor-pointer disabled:opacity-50"
                >
                  {saving ? "SAVING..." : "SAVE SPECIMEN"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal (Iframe-safe, avoids blocked window.confirm) */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-[260] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 font-mono select-text">
          <div className="bg-brand-surface border-2 border-brand-text max-w-md w-full p-6 space-y-5 shadow-[6px_6px_0px_#050505]">
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-3">
              <span className="text-xs font-black uppercase text-red-500">
                {confirmDeleteTarget.type === "artifact" ? "CONFIRM ARTIFACT REMOVAL" : "CONFIRM SPECIMEN REMOVAL"}
              </span>
              <button
                type="button"
                onClick={() => !deletingTarget && setConfirmDeleteTarget(null)}
                className="p-1 hover:bg-brand-text hover:text-brand-bg cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-brand-text/85 uppercase leading-relaxed">
              {confirmDeleteTarget.type === "artifact"
                ? `Delete "${confirmDeleteTarget.artifact.name || confirmDeleteTarget.artifact.artifactId}" and all attached physical specimens? This cannot be undone.`
                : `Remove specimen "${confirmDeleteTarget.label}" from the archive?`}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-brand-text/20">
              <button
                type="button"
                disabled={deletingTarget}
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 border border-brand-text text-xs uppercase cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTarget}
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-red-600 text-white border border-brand-text text-xs font-black uppercase cursor-pointer disabled:opacity-50"
              >
                {deletingTarget ? "DELETING..." : "CONFIRM DELETE"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
