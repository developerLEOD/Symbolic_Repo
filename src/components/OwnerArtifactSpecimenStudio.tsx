import React, { useState, useEffect } from "react";
import { 
  Artifact, 
  Specimen, 
  ArtifactWithSpecimens, 
  SpecimenMediumConfig, 
  ArtifactStatus, 
  SpecimenStatus,
  ComingSoonCampaignConfig
} from "../types";
import { 
  fetchArtifactsWithSpecimens, 
  saveArtifact, 
  saveSpecimen, 
  deleteArtifact, 
  deleteSpecimen, 
  CANONICAL_SPECIMEN_MEDIUMS,
  CATALOG_OVERRIDES_KEY,
  isArtifactComingSoon
} from "../lib/artifactService";
import { 
  getCachedComingSoonCampaign, 
  fetchComingSoonCampaign, 
  saveComingSoonCampaign 
} from "../lib/comingSoonService";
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
}

export default function OwnerArtifactSpecimenStudio({
  onDataChanged,
  onViewArtifactInStore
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

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteArtifactId, setConfirmDeleteArtifactId] = useState<string | null>(null);
  const [confirmDeleteSpecimenId, setConfirmDeleteSpecimenId] = useState<string | null>(null);
  const [togglingCampaign, setTogglingCampaign] = useState(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [campaign, setCampaign] = useState<ComingSoonCampaignConfig>(() => getCachedComingSoonCampaign());
  const [bannerDraft, setBannerDraft] = useState<string>(() => getCachedComingSoonCampaign().bannerText || "");

  useEffect(() => {
    loadData();
    fetchComingSoonCampaign(true).then((cfg) => {
      setCampaign(cfg);
      setBannerDraft(cfg.bannerText || "");
    });
    const onCampUpdate = (e: Event) => {
      const detail = (e as CustomEvent<ComingSoonCampaignConfig>)?.detail;
      if (detail) {
        setCampaign(detail);
        setBannerDraft(detail.bannerText || "");
      }
    };
    const onArtifactsUpdated = () => {
      loadData();
    };
    const onStorageChange = (e: StorageEvent) => {
      if (e.key === CATALOG_OVERRIDES_KEY) {
        loadData();
      }
    };
    window.addEventListener("sym_campaign_updated", onCampUpdate);
    window.addEventListener("sym_artifacts_updated", onArtifactsUpdated);
    window.addEventListener("storage", onStorageChange);
    return () => {
      window.removeEventListener("sym_campaign_updated", onCampUpdate);
      window.removeEventListener("sym_artifacts_updated", onArtifactsUpdated);
      window.removeEventListener("storage", onStorageChange);
    };
  }, []);

  const showNotification = (type: "success" | "error", message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 3500);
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
      previewImage: "preview.png",
      images: ["preview.png"]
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
      const data = await fetchArtifactsWithSpecimens(forceServer);
      setArtifactsWithSpecs(data);
      if (data.length > 0 && !activeArtifactId) {
        setActiveArtifactId(data[0].id);
      }
      if (forceServer) {
        soundManager.playSuccess(0.12);
        showNotification("success", `SYNCED // ${data.length} ARTIFACTS LOADED FROM CODE REPOSITORY`);
      }
    } catch (err: any) {
      console.error("Failed to load artifacts and specimens:", err);
      showNotification("error", "Failed to load artifacts catalog.");
    } finally {
      setLoading(false);
    }
  };

  const orderedArtifacts = [...artifactsWithSpecs].sort(
    (a, b) => (a.order ?? 999) - (b.order ?? 999) || (a.createdAt ?? 0) - (b.createdAt ?? 0)
  );

  const nextArtifactCandidate =
    orderedArtifacts.find((a) => campaign.targetArtifactId && a.id === campaign.targetArtifactId) ||
    orderedArtifacts.find((a) => isArtifactComingSoon(a)) ||
    orderedArtifacts.find((a) => a.status === "draft") ||
    orderedArtifacts[1] ||
    orderedArtifacts[0] ||
    null;

  const handleToggleGlobalComingSoonCampaign = async () => {
    const nextEnabled = !(campaign.enabled !== false);
    soundManager.playToggle(0.14);
    setTogglingCampaign(true);
    try {
      let resolvedTargetId = campaign.targetArtifactId || nextArtifactCandidate?.id || "";
      const safeBannerDraft = typeof bannerDraft === "string" ? bannerDraft.trim() : "";

      if (nextEnabled && nextArtifactCandidate) {
        resolvedTargetId = nextArtifactCandidate.id;
        if (!isArtifactComingSoon(nextArtifactCandidate)) {
          await saveArtifact({
            ...nextArtifactCandidate,
            status: "coming_soon",
            isComingSoon: true,
            comingSoon: true,
          });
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
        nextEnabled
          ? "COMING SOON DROP MODE ENABLED // RIBBONS & NEXT ARTIFACT TEASER SAVED."
          : "COMING SOON DROP MODE TURNED OFF // SAVED CLEAN ARCHIVE MODE."
      );
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      showNotification("error", "Could not toggle Coming Soon drop mode: " + (err?.message || "Unknown error"));
    } finally {
      setTogglingCampaign(false);
    }
  };

  const handleCreateNewArtifact = () => {
    soundManager.playClick(0.12);
    setEditingArtifact({
      id: `art_${Date.now()}`,
      artifactId: `SYM-${String(artifactsWithSpecs.length + 1).padStart(2, "0")}`,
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
      completeSetDiscountPercent: 10
    });
  };

  const handleToggleComingSoonLaunch = async (artifact: Artifact) => {
    const currentlyComingSoon = isArtifactComingSoon(artifact);
    soundManager.playClick(0.14);
    try {
      await saveArtifact({
        ...artifact,
        status: currentlyComingSoon ? "published" : "coming_soon",
        isComingSoon: !currentlyComingSoon,
        comingSoon: !currentlyComingSoon
      });
      showNotification(
        "success",
        currentlyComingSoon
          ? `LAUNCHED LIVE: "${artifact.name}" IS NOW PUBLISHED.`
          : `PRE-LAUNCH ACTIVE: "${artifact.name}" SET TO COMING SOON.`
      );
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      showNotification("error", "Failed to update launch status: " + (err.message || "Unknown error"));
    }
  };

  const handleSaveArtifact = async () => {
    if (!editingArtifact || !editingArtifact.name) {
      showNotification("error", "Artifact name is required.");
      return;
    }

    setSaving(true);
    soundManager.playClick(0.16);
    try {
      const normalizedStatus: ArtifactStatus = editingArtifact.status || "coming_soon";
      const isComing = normalizedStatus === "coming_soon";
      await saveArtifact({
        ...(editingArtifact as Artifact),
        status: normalizedStatus,
        isComingSoon: isComing,
        comingSoon: isComing
      });
      showNotification("success", `Artifact "${editingArtifact.name}" saved (${isComing ? "COMING SOON" : normalizedStatus.toUpperCase()}).`);
      setEditingArtifact(null);
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Error saving artifact:", err);
      showNotification("error", "Could not save artifact: " + (err.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArtifact = async (artifactId: string) => {
    soundManager.playClick(0.14);
    setDeletingId(artifactId);
    try {
      await deleteArtifact(artifactId);
      setConfirmDeleteArtifactId(null);
      showNotification("success", "Artifact deleted successfully.");
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Error deleting artifact:", err);
      showNotification("error", "Failed to delete artifact: " + (err?.message || "Unknown error"));
    } finally {
      setDeletingId(null);
    }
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
      showNotification("success", `Specimen saved under "${editingSpecimen.parentArtifact.name}".`);
      setEditingSpecimen(null);
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Error saving specimen:", err);
      showNotification("error", "Could not save specimen: " + (err?.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSpecimen = async (specimenId: string) => {
    soundManager.playClick(0.14);
    setDeletingId(specimenId);
    try {
      await deleteSpecimen(specimenId);
      setConfirmDeleteSpecimenId(null);
      showNotification("success", "Specimen deleted.");
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Error deleting specimen:", err);
      showNotification("error", "Failed to delete specimen: " + (err?.message || "Unknown error"));
    } finally {
      setDeletingId(null);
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
        setEditingArtifact(prev => ({ ...prev, graphic: dataUrl }));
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
      {/* Toast Notification */}
      {notification && (
        <div className={`p-4 border-2 font-mono text-xs font-black uppercase flex items-center justify-between ${
          notification.type === "success" 
            ? "bg-green-500/10 border-green-500 text-green-400" 
            : "bg-red-500/10 border-red-500 text-red-400"
        }`}>
          <span>{notification.message}</span>
          <button type="button" onClick={() => setNotification(null)} className="cursor-pointer">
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

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading}
            className="px-4 py-3 bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[3px_3px_0px_#050505] transition-all cursor-pointer flex items-center gap-2 active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50"
            title="Reload repository catalog"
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

      {/* Coming Soon Site-Wide Drop Toggle (Right inside the Artifacts tab) */}
      <div className={`border-2 border-brand-text p-5 shadow-[4px_4px_0px_#050505] transition-colors ${
        campaign.enabled !== false ? "bg-brand-surface" : "bg-brand-bg"
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Clock size={16} className={campaign.enabled !== false ? "text-[#ff4500]" : "text-brand-text/50"} />
              <span className="font-mono text-xs sm:text-sm font-black uppercase tracking-wider text-brand-text">
                COMING SOON // WEBSITE DROP DECORATION TOGGLE
              </span>
              <span className={`px-2 py-0.5 border border-brand-text font-mono text-[10px] font-black uppercase ${
                campaign.enabled !== false ? "bg-[#ff4500] text-white" : "bg-brand-surface text-brand-text/70"
              }`}>
                {campaign.enabled !== false ? "ON // DECORATED" : "OFF // NONE"}
              </span>
            </div>
            <p className="font-mono text-[11px] text-brand-text/75 uppercase">
              {campaign.enabled !== false
                ? `COMING SOON DROP MODE IS ON: NEXT IN LINE (${nextArtifactCandidate?.artifactId || "SYM-02"}) IS SET AS COMING SOON AND THE ENTIRE WEB IS DECORATED WITH SCROLLING RIBBONS.`
                : "WHEN ON, SETS THE NEXT ARTIFACT AS COMING SOON AND DECORATES THE ENTIRE WEB WITH SCROLLING RIBBONS. WHEN OFF, NOTHING HAPPENS LIKE THAT."}
            </p>
          </div>

          <button
            type="button"
            disabled={togglingCampaign}
            onClick={handleToggleGlobalComingSoonCampaign}
            className={`px-5 py-3 border-2 border-brand-text shadow-[3px_3px_0px_#050505] font-mono text-xs font-black uppercase flex items-center gap-3 cursor-pointer transition-all active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-50 shrink-0 ${
              campaign.enabled !== false
                ? "bg-[#ff4500] text-white hover:bg-black"
                : "bg-brand-surface text-brand-text hover:bg-brand-text hover:text-brand-bg"
            }`}
          >
            <span className={`w-9 h-5 border border-brand-text relative inline-flex items-center p-0.5 transition-colors ${
              campaign.enabled !== false ? "bg-black justify-end" : "bg-brand-bg justify-start"
            }`}>
              <span className="w-3.5 h-3.5 bg-white border border-brand-text block" />
            </span>
            <span>
              {togglingCampaign ? "UPDATING..." : campaign.enabled !== false ? "COMING SOON: ON" : "COMING SOON: OFF"}
            </span>
          </button>
        </div>

        <div className="mt-4 pt-3 border-t border-brand-text/20 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <label className="font-mono text-[10px] font-black uppercase text-brand-text/70 shrink-0">
            SCROLLING RIBBON TEXT OVERRIDE:
          </label>
          <input
            type="text"
            value={bannerDraft}
            onChange={(e) => setBannerDraft(e.target.value)}
            placeholder="e.g. ARTIFACT 002 DROPPING SOON // STAY STEADFAST"
            className="flex-1 bg-brand-bg border border-brand-text px-3 py-1.5 font-mono text-xs text-brand-text"
          />
          <button
            type="button"
            onClick={async () => {
              soundManager.playClick(0.12);
              const saved = await saveComingSoonCampaign({
                enabled: campaign.enabled !== false,
                targetArtifactId: nextArtifactCandidate?.id || campaign.targetArtifactId || "",
                bannerText: bannerDraft.trim(),
              });
              setCampaign(saved);
              showNotification("success", "Scrolling ribbon text saved.");
            }}
            className="px-4 py-1.5 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white font-mono text-xs font-black uppercase border border-brand-text cursor-pointer shrink-0"
          >
            SAVE RIBBON TEXT
          </button>
        </div>
      </div>

      {/* Main Artifact List & Specimens Management */}
      <div className="space-y-6">
        {artifactsWithSpecs.map((art) => {
          const isComing = isArtifactComingSoon(art);
          return (
            <div 
              key={art.id} 
              className={`border-2 border-brand-text bg-brand-surface p-6 shadow-[5px_5px_0px_#050505] space-y-6 ${
                isComing ? "border-l-4 border-l-[#ff4500]" : ""
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-brand-text/20 pb-4">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 bg-brand-bg border-2 border-brand-text p-1 shrink-0 flex items-center justify-center">
                    <img 
                      src={art.graphic || "/Logo_NoName.jpg"} 
                      alt={art.name || art.artifactId} 
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-black text-brand-accent">
                        [{art.artifactId || "SYM-01"}]
                      </span>
                      <h3 className="font-mono text-lg font-black uppercase text-brand-text">
                        {art.name || "UNTITLED ARTIFACT"}
                      </h3>
                      <span className={`px-2 py-0.5 border border-brand-text font-mono text-[9px] font-black uppercase ${
                        isComing ? "bg-[#ff4500] text-white" : "bg-emerald-500/20 text-emerald-400 border-emerald-500"
                      }`}>
                        {isComing ? "COMING SOON" : "PUBLISHED"}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-brand-text/70 mt-0.5 line-clamp-1">
                      {art.shortDescription || art.description || "No description provided."}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                  <button
                    type="button"
                    onClick={() => handleToggleComingSoonLaunch(art)}
                    className={`px-3 py-2 border-2 border-brand-text font-mono text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#050505] ${
                      isComing 
                        ? "bg-emerald-600 hover:bg-black text-white" 
                        : "bg-[#ff4500] hover:bg-black text-white"
                    }`}
                  >
                    {isComing ? <Rocket size={13} /> : <Clock size={13} />}
                    <span>{isComing ? "LAUNCH LIVE" : "SET COMING SOON"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.12);
                      const { specimens: _ignoreSpecimens, ...cleanArtifact } = art;
                      setEditingArtifact(cleanArtifact);
                    }}
                    className="px-3 py-2 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text font-mono text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#050505]"
                  >
                    <Edit3 size={13} />
                    <span>EDIT</span>
                  </button>

                  {confirmDeleteArtifactId === art.id ? (
                    <div className="flex items-center gap-1.5 bg-red-950/60 border-2 border-red-500 p-1">
                      <button
                        type="button"
                        disabled={deletingId === art.id}
                        onClick={() => handleDeleteArtifact(art.id)}
                        className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-mono text-[10px] font-black uppercase cursor-pointer disabled:opacity-50"
                      >
                        {deletingId === art.id ? "DELETING..." : "CONFIRM DELETE"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteArtifactId(null)}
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
                        setConfirmDeleteArtifactId(art.id);
                      }}
                      className="p-2 bg-red-950/40 hover:bg-red-900 text-red-300 border-2 border-brand-text cursor-pointer shadow-[2px_2px_0px_#050505]"
                      title="Delete Artifact"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Specimens Subtable */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-black uppercase tracking-wider text-brand-text flex items-center gap-2">
                    <Layers size={13} className="text-brand-accent" />
                    <span>PHYSICAL SPECIMENS ({art.specimens?.length || 0})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.12);
                      const defaultMedium = CANONICAL_SPECIMEN_MEDIUMS[0];
                      setEditingSpecimen({
                        parentArtifact: art,
                        specimen: {
                          id: `spec_${Date.now()}`,
                          parentArtifactId: art.id,
                          medium: defaultMedium.name,
                          mediumCategory: defaultMedium.category,
                          sku: `${art.artifactId || "SYM"}-${defaultMedium.name.slice(0, 3).toUpperCase()}`,
                          price: defaultMedium.defaultPrice || 4200,
                          inventory: 25,
                          availability: true,
                          status: "available",
                          images: [art.graphic || "/Logo_NoName.jpg"]
                        }
                      });
                    }}
                    className="px-3 py-1.5 bg-brand-accent text-white font-mono text-xs font-black uppercase border border-brand-text cursor-pointer flex items-center gap-1.5 shadow-[2px_2px_0px_#050505]"
                  >
                    <Plus size={13} />
                    <span>ADD SPECIMEN</span>
                  </button>
                </div>

                {art.specimens && art.specimens.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {art.specimens.map((spec) => (
                      <div key={spec.id} className="bg-brand-bg border-2 border-brand-text p-3.5 space-y-2 relative">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-black uppercase text-brand-accent">
                            {spec.medium}
                          </span>
                          <span className="font-mono text-[10px] font-bold text-brand-text/70">
                            ${(spec.price / 100).toFixed(2)}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-brand-text/60">
                          SKU: {spec.sku} // QTY: {spec.inventory}
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1 border-t border-brand-text/10">
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.1);
                              setEditingSpecimen({ parentArtifact: art, specimen: spec });
                            }}
                            className="px-2.5 py-1 bg-brand-surface border border-brand-text font-mono text-[10px] font-black uppercase cursor-pointer hover:bg-brand-text hover:text-brand-bg"
                          >
                            EDIT
                          </button>
                          {confirmDeleteSpecimenId === spec.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingId === spec.id}
                                onClick={() => handleDeleteSpecimen(spec.id)}
                                className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white font-mono text-[9px] font-black uppercase cursor-pointer disabled:opacity-50"
                              >
                                {deletingId === spec.id ? "..." : "REMOVE"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSpecimenId(null)}
                                className="px-1.5 py-1 bg-brand-surface border border-brand-text font-mono text-[9px] font-black uppercase cursor-pointer"
                              >
                                NO
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClick(0.1);
                                setConfirmDeleteSpecimenId(spec.id);
                              }}
                              className="p-1 bg-red-950/30 hover:bg-red-900 text-red-300 border border-brand-text cursor-pointer"
                              title="Remove Specimen"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-brand-bg border border-dashed border-brand-text/40 p-4 text-center font-mono text-xs text-brand-text/60 uppercase">
                    No physical specimens added yet. Add a specimen (T-shirt, Hoodie, Cap, Mug) for checkout.
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit Artifact Modal */}
      {editingArtifact && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-brand-bg border-4 border-brand-text w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-[10px_10px_0px_#050505] p-6 space-y-6">
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-4">
              <h3 className="font-mono text-lg font-black uppercase text-brand-text">
                {editingArtifact.id?.startsWith("art_") && !artifactsWithSpecs.some(a => a.id === editingArtifact.id) ? "CREATE ARTIFACT" : "EDIT ARTIFACT"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingArtifact(null)}
                className="p-1.5 bg-brand-surface border border-brand-text cursor-pointer hover:bg-brand-text hover:text-brand-bg"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4 font-mono text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Artifact Code (e.g. SYM-01)
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.artifactId || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, artifactId: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Design Name (e.g. SUMUD)
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.name || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, name: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Lifecycle Stage
                  </label>
                  <select
                    value={editingArtifact.status || "coming_soon"}
                    onChange={(e) => {
                      const st = e.target.value as ArtifactStatus;
                      setEditingArtifact({
                        ...editingArtifact,
                        status: st,
                        isComingSoon: st === "coming_soon",
                        comingSoon: st === "coming_soon"
                      });
                    }}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-mono font-bold"
                  >
                    <option value="coming_soon">COMING SOON</option>
                    <option value="published">PUBLISHED (LIVE)</option>
                    <option value="draft">DRAFT</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Launch Date / Teaser Label
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.launchDate || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, launchDate: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                    placeholder="SERIES 01 // RELEASING SOON"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  Scrolling Ribbon Announcement Copy
                </label>
                <input
                  type="text"
                  value={editingArtifact.launchAnnouncement || ""}
                  onChange={(e) => setEditingArtifact({ ...editingArtifact, launchAnnouncement: e.target.value })}
                  className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                  placeholder="e.g. ARTIFACT 002 DROPPING SOON"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Collection Series
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.collectionName || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, collectionName: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                    placeholder="Be Palestine / Be Symbolic"
                  />
                </div>
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Arabic Inscription / Symbol
                  </label>
                  <input
                    type="text"
                    value={editingArtifact.inscription || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, inscription: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-serif text-base"
                    placeholder="صُمُود"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  Concept / Ideological Thesis
                </label>
                <input
                  type="text"
                  value={editingArtifact.concept || ""}
                  onChange={(e) => setEditingArtifact({ ...editingArtifact, concept: e.target.value })}
                  className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                  placeholder="Steadfastness, rooted endurance, and unyielding posture"
                />
              </div>

              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  Short Description
                </label>
                <textarea
                  value={editingArtifact.shortDescription || ""}
                  onChange={(e) => setEditingArtifact({ ...editingArtifact, shortDescription: e.target.value })}
                  rows={2}
                  className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  Full Editorial Description
                </label>
                <textarea
                  value={editingArtifact.description || ""}
                  onChange={(e) => setEditingArtifact({ ...editingArtifact, description: e.target.value })}
                  rows={3}
                  className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  Central Artwork Graphic Asset
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={editingArtifact.graphic || ""}
                    onChange={(e) => setEditingArtifact({ ...editingArtifact, graphic: e.target.value })}
                    className="flex-1 bg-brand-surface border border-brand-text p-2 font-mono"
                  />
                  <label className="px-3 py-2 bg-brand-text text-brand-bg font-bold cursor-pointer uppercase text-[10px]">
                    UPLOAD
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, "artifact_graphic")} />
                  </label>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t-2 border-brand-text pt-4">
              <button
                type="button"
                onClick={() => editingArtifact && copyArtifactJson(editingArtifact)}
                className="px-3 py-2 border border-brand-accent text-brand-accent hover:bg-brand-accent hover:text-white font-mono text-xs uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <Copy size={13} />
                <span>COPY JSON</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEditingArtifact(null)}
                  className="px-4 py-2 bg-brand-surface border border-brand-text cursor-pointer hover:bg-brand-text hover:text-brand-bg"
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveArtifact}
                  className="px-5 py-2 bg-brand-accent hover:bg-black text-white font-mono font-black uppercase border border-brand-text shadow-[3px_3px_0px_#050505] cursor-pointer"
                >
                  {saving ? "SAVING..." : "SAVE ARTIFACT"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Create Specimen Modal */}
      {editingSpecimen && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-brand-bg border-4 border-brand-text w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-[10px_10px_0px_#050505] p-6 space-y-6">
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-4">
              <h3 className="font-mono text-lg font-black uppercase text-brand-text">
                SPECIMEN // {editingSpecimen.parentArtifact.name || "ARTIFACT"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSpecimen(null)}
                className="p-1.5 bg-brand-surface border border-brand-text cursor-pointer hover:bg-brand-text hover:text-brand-bg"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4 font-mono text-xs">
              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  Specimen Medium
                </label>
                <select
                  value={editingSpecimen.specimen.medium || "T-Shirt"}
                  onChange={(e) => {
                    const medName = e.target.value;
                    const medCfg = CANONICAL_SPECIMEN_MEDIUMS.find(m => m.name === medName) || CANONICAL_SPECIMEN_MEDIUMS[0];
                    setEditingSpecimen({
                      ...editingSpecimen,
                      specimen: {
                        ...editingSpecimen.specimen,
                        medium: medCfg.name,
                        mediumCategory: medCfg.category,
                        price: medCfg.defaultPrice || 4200,
                        availableSizes: medCfg.defaultSizes || ["S", "M", "L", "XL"]
                      }
                    });
                  }}
                  className="w-full bg-brand-surface border border-brand-text p-2 font-mono font-bold"
                >
                  {CANONICAL_SPECIMEN_MEDIUMS.map(m => (
                    <option key={m.id} value={m.name}>{m.name.toUpperCase()} ({m.category.toUpperCase()})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Price (Cents, e.g. 4200 = $42.00)
                  </label>
                  <input
                    type="number"
                    value={editingSpecimen.specimen.price || 4200}
                    onChange={(e) => setEditingSpecimen({
                      ...editingSpecimen,
                      specimen: { ...editingSpecimen.specimen, price: parseInt(e.target.value, 10) || 0 }
                    })}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                    Inventory Quantity
                  </label>
                  <input
                    type="number"
                    value={editingSpecimen.specimen.inventory ?? 25}
                    onChange={(e) => setEditingSpecimen({
                      ...editingSpecimen,
                      specimen: { ...editingSpecimen.specimen, inventory: parseInt(e.target.value, 10) || 0 }
                    })}
                    className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  SKU Code
                </label>
                <input
                  type="text"
                  value={editingSpecimen.specimen.sku || ""}
                  onChange={(e) => setEditingSpecimen({
                    ...editingSpecimen,
                    specimen: { ...editingSpecimen.specimen, sku: e.target.value }
                  })}
                  className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-[10px] text-brand-text/70 uppercase block mb-1">
                  Color / Finish
                </label>
                <input
                  type="text"
                  value={editingSpecimen.specimen.color || ""}
                  onChange={(e) => setEditingSpecimen({
                    ...editingSpecimen,
                    specimen: { ...editingSpecimen.specimen, color: e.target.value }
                  })}
                  className="w-full bg-brand-surface border border-brand-text p-2 font-mono"
                  placeholder="Charcoal Black"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t-2 border-brand-text pt-4">
              <button
                type="button"
                onClick={() => editingSpecimen && copySpecimenJson(editingSpecimen.specimen)}
                className="px-3 py-2 border border-brand-accent text-brand-accent hover:bg-brand-accent hover:text-white font-mono text-xs uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <Copy size={13} />
                <span>COPY SPECIMEN JSON</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEditingSpecimen(null)}
                  className="px-4 py-2 bg-brand-surface border border-brand-text cursor-pointer hover:bg-brand-text hover:text-brand-bg"
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveSpecimen}
                  className="px-5 py-2 bg-brand-accent hover:bg-black text-white font-mono font-black uppercase border border-brand-text shadow-[3px_3px_0px_#050505] cursor-pointer"
                >
                  {saving ? "SAVING..." : "SAVE SPECIMEN"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
