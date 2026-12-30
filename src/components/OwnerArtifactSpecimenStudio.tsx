import React, { useState, useEffect } from "react";
import { 
  Artifact, 
  ArtifactVariant,
  Specimen, 
  ArtifactWithSpecimens, 
  SpecimenMediumConfig, 
  ArtifactStatus, 
  SpecimenStatus,
  VariantAvailabilityRule,
  ComingSoonCampaignConfig,
  ArtifactOfferConfig,
  ArtifactOfferConstraintMode,
  ArtifactOfferCompleteSetMode
} from "../types";
import { 
  fetchArtifactsWithSpecimens, 
  saveArtifact, 
  saveSpecimen, 
  deleteArtifact, 
  deleteSpecimen, 
  CANONICAL_SPECIMEN_MEDIUMS,
  ARTIFACTS_CACHE_KEY,
  isArtifactComingSoon,
  buildGitHubArtifactJson,
  buildGitHubSpecimenJson,
  buildGitHubVariantJson,
  getArtifactJsonFilePath,
  getSpecimenJsonFilePath,
  getVariantJsonFilePath,
  getArtifactFolderPath
} from "../lib/artifactService";
import { 
  getCachedComingSoonCampaign, 
  fetchComingSoonCampaign, 
  saveComingSoonCampaign,
  buildComingSoonConfigJson
} from "../lib/comingSoonService";
import { soundManager } from "../lib/soundEffects";
import { formatGitHubSyncFeedback } from "../lib/githubSyncClient";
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
  Rocket,
  Percent
} from "lucide-react";
import { processFileToCompressedDataUrl } from "../lib/imageOptimization";
import LiquidCarveButton from "./LiquidCarveButton";
import {
  useSpecimenTrackingMap,
  resetArtifactVariantTrackingCount,
} from "../lib/specimenTrackingService";
import {
  getArtifactVariantAvailabilityState,
  useRealtimeNow,
} from "../lib/variantAvailability";
import {
  useArtifactOfferTrackingMap,
  getArtifactOfferState,
  normalizeArtifactOffer,
  calculateOfferUnitSavings,
  resetArtifactOfferTrackingCount,
} from "../lib/artifactOfferService";

function toLocalDateTimeInput(iso?: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalDateTimeInput(localVal: string): string {
  if (!localVal) return "";
  const ms = Date.parse(localVal);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
}

interface OwnerArtifactSpecimenStudioProps {
  onDataChanged?: () => void;
  onViewArtifactInStore?: (artifactId: string) => void;
  onOpenSpecimenEditor?: (artifactId: string, specimenId?: string, createNew?: boolean) => void;
}

export default function OwnerArtifactSpecimenStudio({
  onDataChanged,
  onViewArtifactInStore,
  onOpenSpecimenEditor
}: OwnerArtifactSpecimenStudioProps) {
  const [artifactsWithSpecs, setArtifactsWithSpecs] = useState<ArtifactWithSpecimens[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);

  // Edit / Create artifact modal state
  const [editingArtifact, setEditingArtifact] = useState<Partial<Artifact> | null>(null);
  const [expandedVariantId, setExpandedVariantId] = useState<string | null>(null);
  const [specimenGrantUrlDrafts, setSpecimenGrantUrlDrafts] = useState<Record<string, string>>({});
  const [resettingVariantId, setResettingVariantId] = useState<string | null>(null);
  const [resettingOfferArtifactId, setResettingOfferArtifactId] = useState<string | null>(null);

  const trackingMap = useSpecimenTrackingMap();
  const offerTrackingMap = useArtifactOfferTrackingMap();
  const studioNowMs = useRealtimeNow(
    Boolean(editingArtifact?.variants?.length) ||
      Boolean(editingArtifact?.offer?.enabled) ||
      artifactsWithSpecs.some(
        (a) => Boolean(a.variants?.length) || Boolean(a.offer?.enabled)
      )
  );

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
      if (e.key === ARTIFACTS_CACHE_KEY) {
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

  const copySpecimenJson = async (spec: Partial<Specimen>, parentArt?: Partial<Artifact>) => {
    const jsonToCopy = buildGitHubSpecimenJson(spec);
    const targetPath = getSpecimenJsonFilePath(spec, parentArt);
    try {
      await navigator.clipboard.writeText(JSON.stringify(jsonToCopy, null, 2));
      soundManager.playSuccess(0.12);
      showNotification("success", `COPIED // PASTE INTO ${targetPath}`);
    } catch {
      showNotification("error", "Could not write specimen JSON to clipboard.");
    }
  };

  const copyArtifactJson = async (art: Partial<Artifact>) => {
    const jsonToCopy = buildGitHubArtifactJson(art);
    const targetPath = getArtifactJsonFilePath(art);
    try {
      await navigator.clipboard.writeText(JSON.stringify(jsonToCopy, null, 2));
      soundManager.playSuccess(0.12);
      showNotification("success", `COPIED // PASTE INTO ${targetPath}`);
    } catch {
      showNotification("error", "Could not write artifact JSON to clipboard.");
    }
  };

  const copyVariantJson = async (
    art: Partial<Artifact>,
    variant: Partial<ArtifactVariant>,
    idx: number
  ) => {
    const jsonToCopy = buildGitHubVariantJson(variant, idx);
    const targetPath = getVariantJsonFilePath(art, variant, idx);
    try {
      await navigator.clipboard.writeText(JSON.stringify(jsonToCopy, null, 2));
      soundManager.playSuccess(0.12);
      showNotification("success", `COPIED // PASTE INTO ${targetPath}`);
    } catch {
      showNotification("error", "Could not write variant JSON to clipboard.");
    }
  };

  const copyComingSoonJson = async () => {
    const cfg = buildComingSoonConfigJson({
      ...campaign,
      targetArtifactId: nextArtifactCandidate?.id || campaign.targetArtifactId || "",
      bannerText: typeof bannerDraft === "string" ? bannerDraft.trim() : "",
    });
    try {
      await navigator.clipboard.writeText(JSON.stringify(cfg, null, 2));
      soundManager.playSuccess(0.12);
      showNotification("success", "COPIED COMING-SOON-CONFIG.JSON // PASTE INTO /public/coming-soon-config.json");
    } catch {
      showNotification("error", "Could not write coming soon JSON to clipboard.");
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
    orderedArtifacts.find((a) => isArtifactComingSoon(a)) ||
    orderedArtifacts.find((a) => a.status === "draft") ||
    orderedArtifacts.find(
      (a) => campaign.targetArtifactId && a.id === campaign.targetArtifactId && a.status !== "published"
    ) ||
    orderedArtifacts.find((a) => a.status !== "published") ||
    orderedArtifacts[orderedArtifacts.length - 1] ||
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
      graphic: "/Logo_NoName.webp",
      images: ["/Logo_NoName.webp"],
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
      const startedAt = Date.now();
      await saveArtifact({
        ...artifact,
        status: currentlyComingSoon ? "published" : "coming_soon",
        isComingSoon: !currentlyComingSoon,
        comingSoon: !currentlyComingSoon
      });
      const gh = formatGitHubSyncFeedback(startedAt);
      const baseMsg = currentlyComingSoon
        ? `LAUNCHED LIVE: "${artifact.name}" IS NOW PUBLISHED.`
        : `PRE-LAUNCH ACTIVE: "${artifact.name}" SET TO COMING SOON.`;
      showNotification(
        gh && !gh.ok ? "error" : "success",
        gh ? `${baseMsg} // ${gh.text}` : baseMsg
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
      const startedAt = Date.now();
      const normalizedStatus: ArtifactStatus = editingArtifact.status || "coming_soon";
      const isComing = normalizedStatus === "coming_soon";
      await saveArtifact({
        ...(editingArtifact as Artifact),
        status: normalizedStatus,
        isComingSoon: isComing,
        comingSoon: isComing
      });
      const gh = formatGitHubSyncFeedback(startedAt);
      const baseMsg = `Artifact "${editingArtifact.name}" saved (${isComing ? "COMING SOON" : normalizedStatus.toUpperCase()}).`;
      showNotification(
        gh && !gh.ok ? "error" : "success",
        gh ? `${baseMsg} // ${gh.text}` : baseMsg
      );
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
      const startedAt = Date.now();
      await deleteArtifact(artifactId);
      setConfirmDeleteArtifactId(null);
      const gh = formatGitHubSyncFeedback(startedAt);
      showNotification(
        gh && !gh.ok ? "error" : "success",
        gh ? `Artifact deleted. // ${gh.text}` : "Artifact deleted successfully."
      );
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      console.error("Error deleting artifact:", err);
      showNotification("error", "Failed to delete artifact: " + (err?.message || "Unknown error"));
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteSpecimen = async (specimenId: string) => {
    soundManager.playClick(0.14);
    setDeletingId(specimenId);
    try {
      const startedAt = Date.now();
      await deleteSpecimen(specimenId);
      setConfirmDeleteSpecimenId(null);
      const gh = formatGitHubSyncFeedback(startedAt);
      showNotification(
        gh && !gh.ok ? "error" : "success",
        gh ? `Specimen deleted. // ${gh.text}` : "Specimen deleted."
      );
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
    target: "artifact_graphic" | "artifact_image"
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
      }
      showNotification("success", "Image asset compressed and staged.");
    } catch (err: any) {
      showNotification("error", "Image upload failed: " + err.message);
    }
  };

  // Artifact Variant Studio CRUD helpers
  const updateEditingVariant = (variantId: string, updater: (v: ArtifactVariant) => ArtifactVariant) => {
    setEditingArtifact((prev) => {
      if (!prev) return prev;
      const list = Array.isArray(prev.variants) ? prev.variants : [];
      return {
        ...prev,
        variants: list.map((v) => (v.id === variantId ? { ...updater(v), updatedAt: Date.now() } : v)),
      };
    });
  };

  const handleAddVariantToEditing = () => {
    if (!editingArtifact) return;
    soundManager.playClick(0.12);
    const existing = Array.isArray(editingArtifact.variants) ? editingArtifact.variants : [];
    const nextNum = String(existing.length + 1).padStart(2, "0");
    const newVar: ArtifactVariant = {
      id: `var_${Date.now()}`,
      name: `Edition ${nextNum}`,
      code: `VAR-${nextNum}`,
      thumbnail: editingArtifact.graphic || "/Logo_NoName.webp",
      focalLanguage: "",
      typography: "",
      colorway: "",
      colorHex: "#111111",
      inscription: editingArtifact.inscription || "",
      notes: "",
      availabilityRule: "limited_quantity",
      limitedQuantity: 25,
      status: "active",
      specimenImages: {},
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setEditingArtifact({
      ...editingArtifact,
      variants: [...existing, newVar],
    });
    setExpandedVariantId(newVar.id);
  };

  const handleDeleteVariantFromEditing = (variantId: string) => {
    soundManager.playClick(0.1);
    setEditingArtifact((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        variants: (prev.variants || []).filter((v) => v.id !== variantId),
      };
    });
    if (expandedVariantId === variantId) {
      setExpandedVariantId(null);
    }
  };

  const handleVariantThumbnailUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    variantId: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await processFileToCompressedDataUrl(file, 1400);
      updateEditingVariant(variantId, (v) => ({ ...v, thumbnail: dataUrl }));
      showNotification("success", "Variant thumbnail compressed and staged.");
    } catch (err: any) {
      showNotification("error", "Variant thumbnail upload failed: " + err.message);
    } finally {
      e.target.value = "";
    }
  };

  const handleGrantSpecimenVariantUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    variantId: string,
    specimenId: string
  ) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const dataUrl = await processFileToCompressedDataUrl(file, 1400);
        uploadedUrls.push(dataUrl);
      }
      updateEditingVariant(variantId, (v) => {
        const currentMap = v.specimenImages || {};
        const prevList = currentMap[specimenId] || [];
        return {
          ...v,
          specimenImages: {
            ...currentMap,
            [specimenId]: [...prevList, ...uploadedUrls],
          },
        };
      });
      showNotification("success", `Granted ${uploadedUrls.length} variant image(s) to specimen.`);
    } catch (err: any) {
      showNotification("error", "Variant specimen upload failed: " + err.message);
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-8 select-none">
      {/* Toast Notification */}
      {notification && (
        <div className={`p-4 border-2 font-mono text-xs font-black uppercase flex items-center justify-between ${
          notification.type === "success" 
            ? "bg-black/10 border-black text-[#ff4500]" 
            : "bg-[#ff4500]/10 border-[#ff4500] text-[#ff4500]"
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
          <h2 className="text-2xl sm:text-4xl font-mono font-black uppercase tracking-tight text-brand-text">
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
            className="px-4 py-3 bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[3px_3px_0px_#000000] transition-all cursor-pointer flex items-center gap-2 active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50"
            title="Reload repository catalog"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>SYNC REPO</span>
          </button>

          <button
            type="button"
            onClick={handleCreateNewArtifact}
            className="px-5 py-3 bg-brand-accent hover:bg-black text-white font-mono text-xs font-black uppercase border-2 border-brand-text shadow-[4px_4px_0px_#000000] transition-all cursor-pointer flex items-center gap-2"
          >
            <Plus size={16} />
            <span>NEW ARTIFACT</span>
          </button>
        </div>
      </div>

      {/* Coming Soon Site-Wide Drop Toggle (Right inside the Artifacts tab) */}
      <div className={`border-2 border-brand-text p-5 shadow-[4px_4px_0px_#000000] transition-colors ${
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
                ? `COMING SOON DROP MODE IS ON: NEXT IN LINE (${nextArtifactCandidate?.artifactId || "SYM-03"}) IS SET AS COMING SOON AND THE ENTIRE WEB IS DECORATED WITH SCROLLING RIBBONS.`
                : "WHEN ON, SETS THE NEXT ARTIFACT AS COMING SOON AND DECORATES THE ENTIRE WEB WITH SCROLLING RIBBONS. WHEN OFF, NOTHING HAPPENS LIKE THAT."}
            </p>
          </div>

          <button
            type="button"
            disabled={togglingCampaign}
            onClick={handleToggleGlobalComingSoonCampaign}
            className={`px-5 py-3 border-2 border-brand-text shadow-[3px_3px_0px_#000000] font-mono text-xs font-black uppercase flex items-center gap-3 cursor-pointer transition-all active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-50 shrink-0 ${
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
            placeholder="e.g. ARTIFACT 003 DROPPING SOON // STAY STEADFAST"
            className="flex-1 bg-brand-bg border border-brand-text px-3 py-1.5 font-mono text-xs text-brand-text"
          />
          <button
            type="button"
            onClick={copyComingSoonJson}
            className="px-3.5 py-1.5 bg-brand-bg text-brand-text hover:bg-brand-text hover:text-brand-bg font-mono text-xs font-black uppercase border border-brand-text cursor-pointer shrink-0 flex items-center justify-center gap-1.5"
            title="Copy /public/coming-soon-config.json for GitHub"
          >
            <Copy size={12} />
            <span>COPY JSON</span>
          </button>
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
              showNotification("success", "Scrolling ribbon text saved to coming-soon-config.json.");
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
              className={`border-2 border-brand-text bg-brand-surface p-6 shadow-[5px_5px_0px_#000000] space-y-6 ${
                isComing ? "border-l-4 border-l-[#ff4500]" : ""
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-brand-text/20 pb-4">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 bg-brand-bg border-2 border-brand-text p-1 shrink-0 flex items-center justify-center">
                    <img 
                      src={art.graphic || "/Logo_NoName.webp"} 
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
                        isComing ? "bg-[#ff4500] text-white" : "bg-black/20 text-[#ff4500] border-black"
                      }`}>
                        {isComing ? "COMING SOON" : "PUBLISHED"}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-brand-text/70 mt-0.5 line-clamp-1">
                      {art.shortDescription || art.description || "No description provided."}
                    </p>
                    <p className="font-mono text-[10px] text-brand-text/50 mt-0.5">
                      {getArtifactFolderPath(art)}/artifact.json
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                  <button
                    type="button"
                    onClick={() => handleToggleComingSoonLaunch(art)}
                    className={`px-3 py-2 border-2 border-brand-text font-mono text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#000000] ${
                      isComing 
                        ? "bg-black hover:bg-black text-white" 
                        : "bg-[#ff4500] hover:bg-black text-white"
                    }`}
                  >
                    {isComing ? <Rocket size={13} /> : <Clock size={13} />}
                    <span>{isComing ? "LAUNCH LIVE" : "SET COMING SOON"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => copyArtifactJson(art)}
                    className="px-3 py-2 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text font-mono text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#000000]"
                    title={`Copy ${getArtifactJsonFilePath(art)}`}
                  >
                    <Copy size={13} />
                    <span>COPY JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick(0.12);
                      const { specimens: _ignoreSpecimens, ...cleanArtifact } = art;
                      setEditingArtifact(cleanArtifact);
                      setExpandedVariantId(cleanArtifact.variants?.[0]?.id || null);
                    }}
                    className="px-3 py-2 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border-2 border-brand-text font-mono text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#000000]"
                  >
                    <Edit3 size={13} />
                    <span>EDIT / VARIANTS</span>
                  </button>

                  {confirmDeleteArtifactId === art.id ? (
                    <div className="flex items-center gap-1.5 bg-[#ff4500]/60 border-2 border-[#ff4500] p-1">
                      <button
                        type="button"
                        disabled={deletingId === art.id}
                        onClick={() => handleDeleteArtifact(art.id)}
                        className="px-2.5 py-1 bg-[#ff4500] hover:bg-[#ff4500] text-white font-mono text-[10px] font-black uppercase cursor-pointer disabled:opacity-50"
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
                      className="p-2 bg-[#ff4500]/40 hover:bg-[#ff4500] text-[#ff4500] border-2 border-brand-text cursor-pointer shadow-[2px_2px_0px_#000000]"
                      title="Delete Artifact"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Active / Configured Artifact Offer Summary Bar */}
              {(() => {
                const offerState = getArtifactOfferState(art, offerTrackingMap, studioNowMs);
                if (!offerState.hasOffer && !art.offer?.discountPercentage) return null;
                return (
                  <div className={`border-2 p-3 flex flex-wrap items-center justify-between gap-3 ${
                    offerState.isActive
                      ? "border-[#ff4500] bg-[#ff4500]/10"
                      : "border-brand-text/40 bg-brand-bg"
                  }`}>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                      <span className={`px-2 py-0.5 font-black uppercase border border-brand-text ${
                        offerState.isActive
                          ? "bg-[#ff4500] text-white"
                          : offerState.status === "scheduled"
                          ? "bg-brand-text text-brand-bg"
                          : "bg-brand-surface text-brand-text/75"
                      }`}>
                        {offerState.isActive
                          ? `OFFER LIVE · ${offerState.discountPercentage}% OFF`
                          : offerState.status === "scheduled"
                          ? `SCHEDULED · ${offerState.discountPercentage}% OFF`
                          : offerState.status === "disabled"
                          ? `OFFER PAUSED · ${art.offer?.discountPercentage}% OFF`
                          : offerState.status === "sold_out"
                          ? "OFFER QUOTA FILLED"
                          : "OFFER EXPIRED"}
                      </span>
                      {offerState.offer?.title && (
                        <span className="font-black uppercase text-brand-text">
                          {offerState.offer.title}
                        </span>
                      )}
                      {offerState.maxSpecimens !== null && (
                        <span className="font-bold uppercase text-brand-text/80 tabular-nums">
                          // {offerState.claimedCount}/{offerState.maxSpecimens} SPECIMENS CLAIMED
                        </span>
                      )}
                      {offerState.countdownLabel && (
                        <span className="font-bold uppercase text-[#ff4500] tabular-nums">
                          // {offerState.status === "scheduled" ? "STARTS" : "ENDS"} IN {offerState.countdownLabel}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.1);
                        const { specimens: _ignoreSpecimens, ...cleanArtifact } = art;
                        setEditingArtifact(cleanArtifact);
                        setExpandedVariantId(cleanArtifact.variants?.[0]?.id || null);
                      }}
                      className="px-2.5 py-1 bg-brand-surface hover:bg-brand-text hover:text-brand-bg border border-brand-text font-mono text-[10px] font-black uppercase cursor-pointer"
                    >
                      CONFIGURE OFFER
                    </button>
                  </div>
                );
              })()}

              {/* Limited Edition Variants Summary Strip (Only shown if artifact already has variants) */}
              {art.variants && art.variants.length > 0 && (
                <div className="space-y-2.5 border-b-2 border-brand-text/20 pb-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-black uppercase tracking-wider text-brand-accent flex items-center gap-2">
                      <Layers size={13} />
                      <span>LIMITED EDITION VARIANTS ({art.variants.length})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const { specimens: _ignoreSpecimens, ...cleanArtifact } = art;
                        setEditingArtifact(cleanArtifact);
                        setExpandedVariantId(art.variants?.[0]?.id || null);
                      }}
                      className="font-mono text-[10px] font-black uppercase text-brand-text hover:text-brand-accent underline cursor-pointer"
                    >
                      MANAGE VARIANTS
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {art.variants.map((v) => {
                      const vAvail = getArtifactVariantAvailabilityState(v, trackingMap, studioNowMs);
                      const grantedCount = (art.specimens || []).filter(
                        (s) => (v.specimenImages?.[s.id] || []).length > 0
                      ).length;
                      return (
                        <div key={v.id} className="bg-brand-bg border-2 border-brand-text p-2.5 flex items-center gap-3">
                          <img
                            src={v.thumbnail || art.graphic || "/Logo_NoName.webp"}
                            alt={v.name}
                            className="w-11 h-11 object-cover border border-brand-text shrink-0"
                          />
                          <div className="min-w-0 flex-1 font-mono">
                            <div className="flex items-center gap-1.5">
                              {v.colorHex && (
                                <span
                                  className="w-2.5 h-2.5 border border-brand-text shrink-0"
                                  style={{ backgroundColor: v.colorHex }}
                                />
                              )}
                              <span className="text-[11px] font-black uppercase text-brand-text truncate">
                                {v.name}
                              </span>
                            </div>
                            <div className="text-[9px] font-bold uppercase text-brand-accent tabular-nums truncate">
                              {v.code} · {vAvail.badgeText}
                            </div>
                            <div className="text-[8.5px] font-bold uppercase text-brand-text/60">
                              {grantedCount}/{(art.specimens || []).length} SPECIMENS GRANTED
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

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
                      if (onOpenSpecimenEditor) {
                        onOpenSpecimenEditor(art.id, undefined, true);
                      }
                    }}
                    className="px-3 py-1.5 bg-brand-accent text-white font-mono text-xs font-black uppercase border border-brand-text cursor-pointer flex items-center gap-1.5 shadow-[2px_2px_0px_#000000]"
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
                          <span className="font-mono text-[10px] font-bold text-brand-text/70 tabular-nums">
                            PKR {(spec.price || 0).toLocaleString()}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-brand-text/60">
                          SKU: {spec.sku} // QTY: {spec.inventory}
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1 border-t border-brand-text/10">
                          <button
                            type="button"
                            onClick={() => copySpecimenJson(spec, art)}
                            className="px-2 py-1 bg-brand-surface border border-brand-text font-mono text-[10px] font-black uppercase cursor-pointer hover:bg-brand-text hover:text-brand-bg flex items-center gap-1"
                            title={`Copy ${getSpecimenJsonFilePath(spec, art)}`}
                          >
                            <Copy size={10} />
                            <span>JSON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClick(0.1);
                              if (onOpenSpecimenEditor) {
                                onOpenSpecimenEditor(art.id, spec.id, false);
                              }
                            }}
                            className="px-2.5 py-1 bg-brand-surface border border-brand-text font-mono text-[10px] font-black uppercase cursor-pointer hover:bg-brand-text hover:text-brand-bg"
                          >
                            EDIT IN TAB
                          </button>
                          {confirmDeleteSpecimenId === spec.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingId === spec.id}
                                onClick={() => handleDeleteSpecimen(spec.id)}
                                className="px-2 py-1 bg-[#ff4500] hover:bg-[#ff4500] text-white font-mono text-[9px] font-black uppercase cursor-pointer disabled:opacity-50"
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
                              className="p-1 bg-[#ff4500]/30 hover:bg-[#ff4500] text-[#ff4500] border border-brand-text cursor-pointer"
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
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-hidden">
          <div className="bg-brand-bg border-4 border-brand-text w-full max-w-2xl max-h-[82dvh] sm:max-h-[88dvh] overflow-y-auto overscroll-contain shadow-[6px_6px_0px_#000000] sm:shadow-[10px_10px_0px_#000000] p-4 sm:p-6 space-y-4 sm:space-y-6">
            <div className="sticky -top-4 sm:-top-6 -mx-4 sm:-mx-6 px-4 sm:px-6 pt-3 pb-3 bg-brand-bg z-10 flex items-center justify-between border-b-2 border-brand-text">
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

              {/* ── ARTIFACT-SPECIFIC PROMOTIONAL OFFER ENGINE ── */}
              {(() => {
                const currentOffer: ArtifactOfferConfig = normalizeArtifactOffer(editingArtifact.offer) || {
                  enabled: false,
                  offerCycleId: `wave-${Date.now().toString(36)}`,
                  title: "LIMITED LAUNCH PRIVILEGE",
                  subtitle: "",
                  badgeLabel: "LIMITED OFFER",
                  discountPercentage: 15,
                  maxDiscountPerUnit: null,
                  constraintMode: "both",
                  startsAt: null,
                  endsAt: null,
                  maxSpecimens: 25,
                  minQuantity: 1,
                  maxPerOrder: null,
                  eligibleSpecimenIds: [],
                  applyToCompleteSet: true,
                  completeSetMode: "stack_on_set",
                  stackableWithPrivilegePass: true,
                  stackableWithReferral: true,
                  showCountdown: true,
                  showRemainingUnits: true,
                };
                const patchOffer = (patch: Partial<ArtifactOfferConfig>) => {
                  setEditingArtifact((prev) => {
                    if (!prev) return prev;
                    const base = normalizeArtifactOffer(prev.offer) || currentOffer;
                    return {
                      ...prev,
                      offer: {
                        ...base,
                        offerCycleId: base.offerCycleId || `wave-${Date.now().toString(36)}`,
                        ...patch,
                      },
                    };
                  });
                };

                const childSpecsForArt =
                  artifactsWithSpecs.find((a) => a.id === editingArtifact.id)?.specimens || [];
                const previewArtifact: Artifact = {
                  ...(editingArtifact as Artifact),
                  id: editingArtifact.id || "preview_art",
                  artifactId: editingArtifact.artifactId || "SYM-XX",
                  name: editingArtifact.name || "ARTIFACT",
                  shortDescription: editingArtifact.shortDescription || "",
                  description: editingArtifact.description || "",
                  graphic: editingArtifact.graphic || "/Logo_NoName.webp",
                  images: editingArtifact.images || [],
                  collectionName: editingArtifact.collectionName || "Be Symbolic",
                  tags: editingArtifact.tags || [],
                  status: editingArtifact.status || "published",
                  specimenIds: editingArtifact.specimenIds || [],
                  offer: currentOffer,
                };
                const liveOfferState = getArtifactOfferState(previewArtifact, offerTrackingMap, studioNowMs);
                const selectedIds = currentOffer.eligibleSpecimenIds || [];
                const isSpecificSpecimensMode = selectedIds.length > 0;

                return (
                  <div className="border-t-2 border-brand-text pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-surface border-2 border-brand-text p-3">
                      <div>
                        <span className="font-black text-xs uppercase text-brand-accent flex items-center gap-1.5">
                          <Percent size={13} />
                          <span>ARTIFACT OFFER &amp; QUOTA ENGINE</span>
                        </span>
                        <p className="text-[10px] text-brand-text/70 mt-0.5 normal-case">
                          Run an artifact-wide discount bound by time duration, limited specimen sales quota, or both.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playToggle(0.08);
                          patchOffer({ enabled: !currentOffer.enabled });
                        }}
                        className={`px-3 py-1.5 border-2 border-brand-text font-mono text-[10px] font-black uppercase cursor-pointer shadow-[2px_2px_0px_#000000] transition-colors ${
                          currentOffer.enabled
                            ? "bg-[#ff4500] text-white"
                            : "bg-brand-bg text-brand-text hover:bg-brand-text hover:text-brand-bg"
                        }`}
                      >
                        {currentOffer.enabled ? "OFFER ENABLED" : "OFFER DISABLED"}
                      </button>
                    </div>

                    {currentOffer.enabled && (
                      <div className="border-2 border-brand-text bg-brand-surface p-3.5 space-y-4">
                        {/* Status Telemetry */}
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-brand-bg border border-brand-text text-[10px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 font-black uppercase border border-brand-text ${
                                liveOfferState.isActive
                                  ? "bg-[#ff4500] text-white"
                                  : liveOfferState.status === "scheduled"
                                  ? "bg-brand-text text-brand-bg"
                                  : "bg-brand-surface text-brand-text"
                              }`}
                            >
                              {liveOfferState.status.toUpperCase()}
                            </span>
                            <span className="font-bold text-brand-text/80 tabular-nums">
                              {liveOfferState.statusSummary || "READY TO LAUNCH"}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[9px] text-brand-text/60 uppercase tabular-nums">
                              CLAIMED: {liveOfferState.claimedCount}
                              {liveOfferState.maxSpecimens ? ` / ${liveOfferState.maxSpecimens}` : ""}
                            </span>
                            {editingArtifact.id && (
                              <>
                                {liveOfferState.claimedCount > 0 && (
                                  <button
                                    type="button"
                                    disabled={resettingOfferArtifactId === editingArtifact.id}
                                    onClick={async () => {
                                      setResettingOfferArtifactId(editingArtifact.id!);
                                      await resetArtifactOfferTrackingCount(
                                        editingArtifact.id!,
                                        currentOffer.offerCycleId,
                                        0
                                      );
                                      setResettingOfferArtifactId(null);
                                      showNotification("success", "Offer claimed count reset to 0.");
                                    }}
                                    className="px-2 py-0.5 bg-brand-surface hover:bg-brand-text hover:text-brand-bg border border-brand-text text-[9px] font-black uppercase cursor-pointer"
                                  >
                                    {resettingOfferArtifactId === editingArtifact.id ? "..." : "RESET (0)"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextWaveId = `wave-${Date.now().toString(36)}`;
                                    patchOffer({ offerCycleId: nextWaveId });
                                    await resetArtifactOfferTrackingCount(editingArtifact.id!, nextWaveId, 0);
                                    showNotification("success", `Started new offer wave (${nextWaveId}) with 0 claims.`);
                                  }}
                                  className="px-2 py-0.5 bg-brand-bg hover:bg-[#ff4500] hover:text-white border border-brand-text text-[9px] font-black uppercase cursor-pointer"
                                  title="Starts a clean quota wave so historical orders do not consume this offer cap"
                                >
                                  NEW WAVE
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Discount & Labels */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="text-[9.5px] font-black uppercase text-brand-text/75 block mb-1">
                              Discount Percentage (%)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={90}
                              value={currentOffer.discountPercentage || ""}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                patchOffer({
                                  discountPercentage: Number.isFinite(v)
                                    ? Math.max(0, Math.min(90, Math.round(v)))
                                    : 0,
                                });
                              }}
                              className="w-full bg-brand-bg border border-brand-text p-2 font-mono font-black text-sm tabular-nums text-[#ff4500]"
                            />
                          </div>
                          <div>
                            <label className="text-[9.5px] font-black uppercase text-brand-text/75 block mb-1">
                              Max PKR Cap / Unit (Optional)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={currentOffer.maxDiscountPerUnit ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                patchOffer({
                                  maxDiscountPerUnit: val === "" ? null : Math.max(0, Math.round(Number(val))),
                                });
                              }}
                              placeholder="No Cap"
                              className="w-full bg-brand-bg border border-brand-text p-2 font-mono text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="text-[9.5px] font-black uppercase text-brand-text/75 block mb-1">
                              Card Badge Label
                            </label>
                            <input
                              type="text"
                              value={currentOffer.badgeLabel || ""}
                              onChange={(e) => patchOffer({ badgeLabel: e.target.value })}
                              placeholder="FIRST WAVE"
                              className="w-full bg-brand-bg border border-brand-text p-2 font-mono text-xs uppercase"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[9.5px] font-black uppercase text-brand-text/75 block mb-1">
                              Offer Headline (Detail &amp; Cart)
                            </label>
                            <input
                              type="text"
                              value={currentOffer.title || ""}
                              onChange={(e) => patchOffer({ title: e.target.value })}
                              placeholder="e.g. LAUNCH ARCHIVE PRIVILEGE"
                              className="w-full bg-brand-bg border border-brand-text p-2 font-mono text-xs uppercase"
                            />
                          </div>
                          <div>
                            <label className="text-[9.5px] font-black uppercase text-brand-text/75 block mb-1">
                              Subtitle / Terms Note (Optional)
                            </label>
                            <input
                              type="text"
                              value={currentOffer.subtitle || ""}
                              onChange={(e) => patchOffer({ subtitle: e.target.value })}
                              placeholder="First 25 specimens across all sizes & fabrics"
                              className="w-full bg-brand-bg border border-brand-text p-2 font-mono text-xs"
                            />
                          </div>
                        </div>

                        {/* Constraint Mode Selector */}
                        <div className="space-y-2">
                          <label className="text-[9.5px] font-black uppercase text-brand-text/75 block">
                            Offer Termination Constraint
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {([
                              {
                                id: "duration",
                                label: "DURATION ONLY",
                                desc: "Active until end timer expires",
                              },
                              {
                                id: "quantity",
                                label: "SPECIMEN QUOTA",
                                desc: "Active until N specimens sold",
                              },
                              {
                                id: "both",
                                label: "DURATION + QUOTA",
                                desc: "Ends when timer OR quota finishes",
                              },
                            ] as Array<{ id: ArtifactOfferConstraintMode; label: string; desc: string }>).map(
                              (m) => {
                                const selected = currentOffer.constraintMode === m.id;
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => patchOffer({ constraintMode: m.id })}
                                    className={`p-2 text-left border-2 cursor-pointer transition-colors ${
                                      selected
                                        ? "border-[#ff4500] bg-brand-text text-brand-bg"
                                        : "border-brand-text/40 bg-brand-bg text-brand-text hover:border-brand-text"
                                    }`}
                                  >
                                    <div className="font-black text-[10px] uppercase">{m.label}</div>
                                    <div
                                      className={`text-[9px] mt-0.5 ${
                                        selected ? "text-brand-bg/75" : "text-brand-text/65"
                                      }`}
                                    >
                                      {m.desc}
                                    </div>
                                  </button>
                                );
                              }
                            )}
                          </div>
                        </div>

                        {/* Duration Controls */}
                        {(currentOffer.constraintMode === "duration" ||
                          currentOffer.constraintMode === "both") && (
                          <div className="p-2.5 bg-brand-bg border border-brand-text space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[9.5px] font-black uppercase text-brand-text">
                                ACTIVE TIME WINDOW
                              </span>
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[9px] text-brand-text/60 mr-1 uppercase">Presets:</span>
                                {[
                                  { label: "+24H", hours: 24 },
                                  { label: "+48H", hours: 48 },
                                  { label: "+72H", hours: 72 },
                                  { label: "+7D", hours: 168 },
                                  { label: "+14D", hours: 336 },
                                ].map((preset) => (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => {
                                      const now = Date.now();
                                      patchOffer({
                                        startsAt: currentOffer.startsAt || new Date(now).toISOString(),
                                        endsAt: new Date(now + preset.hours * 3600000).toISOString(),
                                      });
                                    }}
                                    className="px-2 py-0.5 bg-brand-surface hover:bg-[#ff4500] hover:text-white border border-brand-text text-[9px] font-black cursor-pointer"
                                  >
                                    {preset.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="text-[9px] font-bold uppercase text-brand-text/70 block mb-1">
                                  Starts At (Optional — blank = immediate)
                                </label>
                                <input
                                  type="datetime-local"
                                  value={toLocalDateTimeInput(currentOffer.startsAt || "")}
                                  onChange={(e) =>
                                    patchOffer({ startsAt: fromLocalDateTimeInput(e.target.value) || null })
                                  }
                                  className="w-full bg-brand-surface border border-brand-text p-1.5 text-[11px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9px] font-bold uppercase text-brand-text/70 block mb-1">
                                  Ends At (Offer Deadline)
                                </label>
                                <input
                                  type="datetime-local"
                                  value={toLocalDateTimeInput(currentOffer.endsAt || "")}
                                  onChange={(e) =>
                                    patchOffer({ endsAt: fromLocalDateTimeInput(e.target.value) || null })
                                  }
                                  className="w-full bg-brand-surface border border-brand-text p-1.5 text-[11px]"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Specimen Cap & Order Caps */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {(currentOffer.constraintMode === "quantity" ||
                            currentOffer.constraintMode === "both") && (
                            <div>
                              <label className="text-[9px] font-black uppercase text-brand-text/75 block mb-1">
                                Max Specimens Under Offer
                              </label>
                              <input
                                type="number"
                                min={1}
                                value={currentOffer.maxSpecimens ?? ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  patchOffer({
                                    maxSpecimens: val === "" ? null : Math.max(1, Math.round(Number(val))),
                                  });
                                }}
                                placeholder="25"
                                className="w-full bg-brand-bg border border-brand-text p-2 text-xs font-black tabular-nums"
                              />
                            </div>
                          )}
                          <div>
                            <label className="text-[9px] font-black uppercase text-brand-text/75 block mb-1">
                              Min Cart Qty To Unlock
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={currentOffer.minQuantity ?? 1}
                              onChange={(e) =>
                                patchOffer({
                                  minQuantity: Math.max(1, Math.round(Number(e.target.value) || 1)),
                                })
                              }
                              className="w-full bg-brand-bg border border-brand-text p-2 text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-black uppercase text-brand-text/75 block mb-1">
                              Max Discounted Units / Order
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={currentOffer.maxPerOrder ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                patchOffer({
                                  maxPerOrder: val === "" ? null : Math.max(1, Math.round(Number(val))),
                                });
                              }}
                              placeholder="Unlimited"
                              className="w-full bg-brand-bg border border-brand-text p-2 text-xs tabular-nums"
                            />
                          </div>
                        </div>

                        {/* Specimen Eligibility & Live Pricing Preview */}
                        {childSpecsForArt.length > 0 && (
                          <div className="p-2.5 bg-brand-bg border border-brand-text space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[9.5px] font-black uppercase text-brand-text">
                                SPECIMEN ELIGIBILITY &amp; PRICE PREVIEW
                              </span>
                              <div className="inline-flex border border-brand-text">
                                <button
                                  type="button"
                                  onClick={() => patchOffer({ eligibleSpecimenIds: [] })}
                                  className={`px-2 py-0.5 text-[9px] font-black uppercase cursor-pointer ${
                                    !isSpecificSpecimensMode
                                      ? "bg-brand-text text-brand-bg"
                                      : "bg-brand-surface text-brand-text"
                                  }`}
                                >
                                  ALL SPECIMENS
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchOffer({
                                      eligibleSpecimenIds:
                                        selectedIds.length > 0
                                          ? selectedIds
                                          : childSpecsForArt.map((s) => s.id),
                                    })
                                  }
                                  className={`px-2 py-0.5 text-[9px] font-black uppercase cursor-pointer ${
                                    isSpecificSpecimensMode
                                      ? "bg-[#ff4500] text-white"
                                      : "bg-brand-surface text-brand-text"
                                  }`}
                                >
                                  SELECTED ONLY
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {childSpecsForArt.map((spec) => {
                                const included =
                                  !isSpecificSpecimensMode || selectedIds.includes(spec.id);
                                const unitSave = included
                                  ? calculateOfferUnitSavings(spec.price || 0, {
                                      ...currentOffer,
                                      enabled: true,
                                    })
                                  : 0;
                                const netPrice = Math.max(0, (spec.price || 0) - unitSave);
                                return (
                                  <button
                                    key={`offer-spec-${spec.id}`}
                                    type="button"
                                    onClick={() => {
                                      if (!isSpecificSpecimensMode) {
                                        patchOffer({
                                          eligibleSpecimenIds: childSpecsForArt
                                            .filter((s) => s.id !== spec.id)
                                            .map((s) => s.id),
                                        });
                                      } else {
                                        const next = included
                                          ? selectedIds.filter((id) => id !== spec.id)
                                          : [...selectedIds, spec.id];
                                        patchOffer({ eligibleSpecimenIds: next });
                                      }
                                    }}
                                    className={`p-2 border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                      included
                                        ? "border-brand-text bg-brand-surface"
                                        : "border-brand-text/25 bg-brand-bg opacity-55"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className={`w-3.5 h-3.5 border border-brand-text flex items-center justify-center shrink-0 ${
                                          included ? "bg-[#ff4500] text-white" : "bg-brand-bg"
                                        }`}
                                      >
                                        {included && <Check size={9} />}
                                      </span>
                                      <span className="font-bold text-[10px] uppercase truncate">
                                        {spec.medium}
                                      </span>
                                    </div>
                                    <div className="text-[10px] tabular-nums shrink-0">
                                      {unitSave > 0 ? (
                                        <>
                                          <span className="line-through text-brand-text/50 mr-1.5">
                                            {(spec.price || 0).toLocaleString()}
                                          </span>
                                          <span className="font-black text-[#ff4500]">
                                            PKR {netPrice.toLocaleString()}
                                          </span>
                                        </>
                                      ) : (
                                        <span className="text-brand-text/60">
                                          PKR {(spec.price || 0).toLocaleString()}
                                        </span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Complete Set, Stacking & Display Toggles */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                          <label className="flex items-center justify-between gap-2 p-2 bg-brand-bg border border-brand-text cursor-pointer">
                            <span className="font-bold uppercase">Apply to Complete Set Bundle</span>
                            <input
                              type="checkbox"
                              checked={currentOffer.applyToCompleteSet !== false}
                              onChange={(e) => patchOffer({ applyToCompleteSet: e.target.checked })}
                              className="w-4 h-4 accent-[#ff4500]"
                            />
                          </label>

                          {currentOffer.applyToCompleteSet !== false && (
                            <div className="flex items-center justify-between gap-2 p-2 bg-brand-bg border border-brand-text">
                              <span className="font-bold uppercase">Complete Set Mode</span>
                              <select
                                value={currentOffer.completeSetMode || "stack_on_set"}
                                onChange={(e) =>
                                  patchOffer({
                                    completeSetMode: e.target.value as ArtifactOfferCompleteSetMode,
                                  })
                                }
                                className="bg-brand-surface border border-brand-text px-1.5 py-0.5 text-[9.5px] font-bold uppercase"
                              >
                                <option value="stack_on_set">Stack on Set Price</option>
                                <option value="best_of">Best Discount Only</option>
                              </select>
                            </div>
                          )}

                          <label className="flex items-center justify-between gap-2 p-2 bg-brand-bg border border-brand-text cursor-pointer">
                            <span className="font-bold uppercase">Stackable w/ Privilege Pass</span>
                            <input
                              type="checkbox"
                              checked={currentOffer.stackableWithPrivilegePass !== false}
                              onChange={(e) =>
                                patchOffer({ stackableWithPrivilegePass: e.target.checked })
                              }
                              className="w-4 h-4 accent-[#ff4500]"
                            />
                          </label>

                          <label className="flex items-center justify-between gap-2 p-2 bg-brand-bg border border-brand-text cursor-pointer">
                            <span className="font-bold uppercase">Stackable w/ Referral Code</span>
                            <input
                              type="checkbox"
                              checked={currentOffer.stackableWithReferral !== false}
                              onChange={(e) => patchOffer({ stackableWithReferral: e.target.checked })}
                              className="w-4 h-4 accent-[#ff4500]"
                            />
                          </label>

                          <label className="flex items-center justify-between gap-2 p-2 bg-brand-bg border border-brand-text cursor-pointer">
                            <span className="font-bold uppercase">Show Live Countdown</span>
                            <input
                              type="checkbox"
                              checked={currentOffer.showCountdown !== false}
                              onChange={(e) => patchOffer({ showCountdown: e.target.checked })}
                              className="w-4 h-4 accent-[#ff4500]"
                            />
                          </label>

                          <label className="flex items-center justify-between gap-2 p-2 bg-brand-bg border border-brand-text cursor-pointer">
                            <span className="font-bold uppercase">Show Remaining Specimen Cap</span>
                            <input
                              type="checkbox"
                              checked={currentOffer.showRemainingUnits !== false}
                              onChange={(e) => patchOffer({ showRemainingUnits: e.target.checked })}
                              className="w-4 h-4 accent-[#ff4500]"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* ── LIMITED EDITION ARTIFACT VARIANTS MANAGER ── */}
              <div className="border-t-2 border-brand-text pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-black text-xs uppercase text-brand-accent flex items-center gap-1.5">
                      <Layers size={13} />
                      <span>LIMITED EDITION VARIANTS ({editingArtifact.variants?.length || 0})</span>
                    </span>
                    <p className="text-[10px] text-brand-text/65 mt-0.5 normal-case">
                      Variants stack behind the main artifact thumbnail. Grant variant images to specific specimens to include them in variant previews.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddVariantToEditing}
                    className="px-3 py-1.5 bg-brand-accent hover:bg-black text-white font-black uppercase text-[10px] border border-brand-text shadow-[2px_2px_0px_#000000] cursor-pointer shrink-0 flex items-center gap-1"
                  >
                    <Plus size={12} />
                    <span>ADD VARIANT</span>
                  </button>
                </div>

                {(!editingArtifact.variants || editingArtifact.variants.length === 0) ? (
                  <div className="bg-brand-surface border border-dashed border-brand-text/40 p-3 text-center text-[10px] text-brand-text/60 uppercase">
                    No variants configured — main artifact displays alone with zero variant stack.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {editingArtifact.variants.map((variant, vIdx) => {
                      const isOpen = expandedVariantId === variant.id;
                      const vAvail = getArtifactVariantAvailabilityState(variant, trackingMap, studioNowMs);
                      const childSpecsForArt =
                        artifactsWithSpecs.find((a) => a.id === editingArtifact.id)?.specimens || [];

                      return (
                        <div key={variant.id} className="border-2 border-brand-text bg-brand-surface">
                          {/* Collapsible Variant Header */}
                          <div
                            onClick={() => setExpandedVariantId(isOpen ? null : variant.id)}
                            className="p-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-brand-bg transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={variant.thumbnail || editingArtifact.graphic || "/Logo_NoName.webp"}
                                alt={variant.name}
                                className="w-9 h-9 object-cover border border-brand-text shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-black text-[11px] uppercase text-brand-text truncate">
                                    {variant.name || `Variant ${vIdx + 1}`}
                                  </span>
                                  <span className="text-[9px] font-black text-brand-accent">
                                    [{variant.code || `VAR-0${vIdx + 1}`}]
                                  </span>
                                </div>
                                <div className="text-[9px] text-brand-text/65 uppercase tabular-nums">
                                  {vAvail.headlineText}
                                </div>
                                <div className="text-[8px] font-mono text-brand-text/45 truncate">
                                  {getVariantJsonFilePath(editingArtifact, variant, vIdx)}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyVariantJson(editingArtifact, variant, vIdx);
                                }}
                                className="p-1.5 text-brand-text hover:bg-brand-bg border border-brand-text/30 cursor-pointer"
                                title="Copy variant.json"
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteVariantFromEditing(variant.id);
                                }}
                                className="p-1.5 text-[#ff4500] hover:bg-[#ff4500]/30 border border-brand-text/30 cursor-pointer"
                                title="Delete Variant"
                              >
                                <Trash2 size={12} />
                              </button>
                              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </div>
                          </div>

                          {/* Expanded Variant Form */}
                          {isOpen && (
                            <div className="p-3 border-t border-brand-text/30 bg-brand-bg space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                    Variant Name
                                  </label>
                                  <input
                                    type="text"
                                    value={variant.name}
                                    onChange={(e) =>
                                      updateEditingVariant(variant.id, (v) => ({ ...v, name: e.target.value }))
                                    }
                                    placeholder="e.g. Arabic Crimson Edition"
                                    className="w-full bg-brand-surface border border-brand-text p-1.5 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                    Variant Code
                                  </label>
                                  <input
                                    type="text"
                                    value={variant.code || ""}
                                    onChange={(e) =>
                                      updateEditingVariant(variant.id, (v) => ({ ...v, code: e.target.value }))
                                    }
                                    placeholder="VAR-01"
                                    className="w-full bg-brand-surface border border-brand-text p-1.5 text-xs uppercase"
                                  />
                                </div>
                              </div>

                              {/* Variant Artifact Thumbnail */}
                              <div>
                                <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                  Variant Artifact Thumbnail (Comes Over Main on Click)
                                </label>
                                <div className="flex items-center gap-2">
                                  <img
                                    src={variant.thumbnail || editingArtifact.graphic || "/Logo_NoName.webp"}
                                    alt="Variant thumb"
                                    className="w-10 h-10 object-cover border border-brand-text shrink-0"
                                  />
                                  <input
                                    type="text"
                                    value={variant.thumbnail || ""}
                                    onChange={(e) =>
                                      updateEditingVariant(variant.id, (v) => ({ ...v, thumbnail: e.target.value }))
                                    }
                                    placeholder="URL or upload thumbnail"
                                    className="flex-1 bg-brand-surface border border-brand-text p-1.5 text-[11px]"
                                  />
                                  <label className="px-2.5 py-1.5 bg-brand-text text-brand-bg font-bold cursor-pointer uppercase text-[9.5px] shrink-0">
                                    UPLOAD
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) => handleVariantThumbnailUpload(e, variant.id)}
                                    />
                                  </label>
                                </div>
                              </div>

                              {/* Differentiation Fields */}
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <div>
                                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                    Focal Language
                                  </label>
                                  <input
                                    type="text"
                                    value={variant.focalLanguage || ""}
                                    onChange={(e) =>
                                      updateEditingVariant(variant.id, (v) => ({
                                        ...v,
                                        focalLanguage: e.target.value,
                                      }))
                                    }
                                    placeholder="Arabic / Urdu"
                                    className="w-full bg-brand-surface border border-brand-text p-1.5 text-[11px]"
                                  />
                                </div>
                                <div>
                                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                    Typography
                                  </label>
                                  <input
                                    type="text"
                                    value={variant.typography || ""}
                                    onChange={(e) =>
                                      updateEditingVariant(variant.id, (v) => ({
                                        ...v,
                                        typography: e.target.value,
                                      }))
                                    }
                                    placeholder="Thuluth Script"
                                    className="w-full bg-brand-surface border border-brand-text p-1.5 text-[11px]"
                                  />
                                </div>
                                <div>
                                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                    Colorway
                                  </label>
                                  <input
                                    type="text"
                                    value={variant.colorway || ""}
                                    onChange={(e) =>
                                      updateEditingVariant(variant.id, (v) => ({
                                        ...v,
                                        colorway: e.target.value,
                                      }))
                                    }
                                    placeholder="Oxblood / Gold"
                                    className="w-full bg-brand-surface border border-brand-text p-1.5 text-[11px]"
                                  />
                                </div>
                                <div>
                                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                    Swatch Hex
                                  </label>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="color"
                                      value={variant.colorHex || "#111111"}
                                      onChange={(e) =>
                                        updateEditingVariant(variant.id, (v) => ({
                                          ...v,
                                          colorHex: e.target.value,
                                        }))
                                      }
                                      className="w-7 h-7 border border-brand-text bg-brand-surface cursor-pointer shrink-0"
                                    />
                                    <input
                                      type="text"
                                      value={variant.colorHex || "#111111"}
                                      onChange={(e) =>
                                        updateEditingVariant(variant.id, (v) => ({
                                          ...v,
                                          colorHex: e.target.value,
                                        }))
                                      }
                                      className="w-full bg-brand-surface border border-brand-text p-1.5 text-[10px]"
                                    />
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                    Variant Inscription
                                  </label>
                                  <input
                                    type="text"
                                    value={variant.inscription || ""}
                                    onChange={(e) =>
                                      updateEditingVariant(variant.id, (v) => ({
                                        ...v,
                                        inscription: e.target.value,
                                      }))
                                    }
                                    className="w-full bg-brand-surface border border-brand-text p-1.5 font-serif text-sm"
                                  />
                                </div>
                                <div>
                                  <label className="text-[9px] font-black uppercase text-brand-text/70 block mb-1">
                                    Design Distinction Notes
                                  </label>
                                  <input
                                    type="text"
                                    value={variant.notes || ""}
                                    onChange={(e) =>
                                      updateEditingVariant(variant.id, (v) => ({
                                        ...v,
                                        notes: e.target.value,
                                      }))
                                    }
                                    placeholder="Metallic ink + woven neck label"
                                    className="w-full bg-brand-surface border border-brand-text p-1.5 text-[11px]"
                                  />
                                </div>
                              </div>

                              {/* Availability Rule & Live Tracking */}
                              <div className="border border-brand-text/30 bg-brand-surface p-2.5 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[9.5px] font-black uppercase text-brand-text">
                                    AVAILABILITY RULE &amp; TRACKING
                                  </span>
                                  <div className="inline-flex border border-brand-text">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateEditingVariant(variant.id, (v) => ({
                                          ...v,
                                          availabilityRule: "limited_quantity",
                                        }))
                                      }
                                      className={`px-2 py-0.5 text-[9px] font-black uppercase cursor-pointer ${
                                        (variant.availabilityRule || "limited_quantity") === "limited_quantity"
                                          ? "bg-brand-text text-brand-bg"
                                          : "bg-brand-bg text-brand-text"
                                      }`}
                                    >
                                      LIMITED PIECES
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateEditingVariant(variant.id, (v) => ({
                                          ...v,
                                          availabilityRule: "release_window",
                                        }))
                                      }
                                      className={`px-2 py-0.5 text-[9px] font-black uppercase cursor-pointer ${
                                        variant.availabilityRule === "release_window"
                                          ? "bg-brand-accent text-white"
                                          : "bg-brand-bg text-brand-text"
                                      }`}
                                    >
                                      RELEASE WINDOW
                                    </button>
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <div>
                                    <label className="text-[8.5px] font-bold uppercase text-brand-text/65 block mb-0.5">
                                      Piece Cap (Limited Qty)
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      value={variant.limitedQuantity ?? ""}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        updateEditingVariant(variant.id, (v) => ({
                                          ...v,
                                          limitedQuantity: val === "" ? undefined : Math.max(0, Number(val)),
                                        }));
                                      }}
                                      placeholder="25"
                                      className="w-full bg-brand-bg border border-brand-text p-1.5 text-xs tabular-nums"
                                    />
                                  </div>

                                  {variant.availabilityRule === "release_window" && (
                                    <>
                                      <div>
                                        <label className="text-[8.5px] font-bold uppercase text-brand-text/65 block mb-0.5">
                                          Window Opens (Optional)
                                        </label>
                                        <input
                                          type="datetime-local"
                                          value={toLocalDateTimeInput(variant.releaseWindowStart)}
                                          onChange={(e) =>
                                            updateEditingVariant(variant.id, (v) => ({
                                              ...v,
                                              releaseWindowStart: fromLocalDateTimeInput(e.target.value),
                                            }))
                                          }
                                          className="w-full bg-brand-bg border border-brand-text p-1 text-[10px]"
                                        />
                                      </div>
                                      <div>
                                        <label className="text-[8.5px] font-bold uppercase text-brand-text/65 block mb-0.5">
                                          Release Deadline (Ends At)
                                        </label>
                                        <input
                                          type="datetime-local"
                                          value={toLocalDateTimeInput(variant.releaseWindowEnd)}
                                          onChange={(e) =>
                                            updateEditingVariant(variant.id, (v) => ({
                                              ...v,
                                              releaseWindowEnd: fromLocalDateTimeInput(e.target.value),
                                            }))
                                          }
                                          className="w-full bg-brand-bg border border-brand-text p-1 text-[10px]"
                                        />
                                      </div>
                                    </>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[9px] font-bold uppercase">
                                  <span className="text-brand-text/75 tabular-nums">
                                    TRACKED: {vAvail.claimedCount} CLAIMED // {vAvail.headlineText}
                                  </span>
                                  {vAvail.claimedCount > 0 && editingArtifact.id && (
                                    <button
                                      type="button"
                                      disabled={resettingVariantId === variant.id}
                                      onClick={async () => {
                                        setResettingVariantId(variant.id);
                                        await resetArtifactVariantTrackingCount(
                                          variant.id,
                                          editingArtifact.id!,
                                          0
                                        );
                                        setResettingVariantId(null);
                                        showNotification("success", `Reset claimed counter for ${variant.name}.`);
                                      }}
                                      className="px-2 py-0.5 bg-brand-bg hover:bg-brand-text hover:text-brand-bg border border-brand-text text-[8.5px] font-black cursor-pointer disabled:opacity-50"
                                    >
                                      {resettingVariantId === variant.id ? "RESETTING..." : "RESET CLAIMS (0)"}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Grant Variant Images Per Physical Specimen */}
                              <div className="border border-brand-text/30 bg-brand-surface p-2.5 space-y-2">
                                <div className="text-[9.5px] font-black uppercase text-brand-text">
                                  GRANT VARIANT IMAGES PER SPECIMEN
                                </div>
                                {childSpecsForArt.length === 0 ? (
                                  <p className="text-[9px] text-brand-text/60 uppercase">
                                    Save this artifact first and add physical specimens (Hoodie, Tee, etc.) to grant variant specimen imagery.
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    {childSpecsForArt.map((spec) => {
                                      const grantedImgs = variant.specimenImages?.[spec.id] || [];
                                      const draftKey = `${variant.id}_${spec.id}`;
                                      return (
                                        <div
                                          key={`grant-${variant.id}-${spec.id}`}
                                          className="border border-brand-text/25 bg-brand-bg p-2 space-y-1.5"
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-[10px] font-black uppercase text-brand-text">
                                              {spec.medium} <span className="text-brand-text/50">({spec.sku})</span>
                                            </span>
                                            <span
                                              className={`text-[8px] font-black uppercase px-1.5 py-0.5 border ${
                                                grantedImgs.length > 0
                                                  ? "bg-black/15 text-black border-black"
                                                  : "bg-brand-surface text-brand-text/55 border-brand-text/30"
                                              }`}
                                            >
                                              {grantedImgs.length > 0
                                                ? `GRANTED (${grantedImgs.length}) · SHOWN`
                                                : "NOT GRANTED · HIDDEN IN VARIANT"}
                                            </span>
                                          </div>

                                          {grantedImgs.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5">
                                              {grantedImgs.map((imgUrl, imgIdx) => (
                                                <div
                                                  key={`${spec.id}-gimg-${imgIdx}`}
                                                  className="relative w-12 h-12 border border-brand-text bg-brand-surface overflow-hidden group/gimg"
                                                >
                                                  <img
                                                    src={imgUrl}
                                                    alt={`${spec.medium} variant`}
                                                    className="w-full h-full object-contain"
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      updateEditingVariant(variant.id, (v) => {
                                                        const prevMap = v.specimenImages || {};
                                                        const nextArr = (prevMap[spec.id] || []).filter(
                                                          (_, i) => i !== imgIdx
                                                        );
                                                        const nextMap = { ...prevMap };
                                                        if (nextArr.length > 0) {
                                                          nextMap[spec.id] = nextArr;
                                                        } else {
                                                          delete nextMap[spec.id];
                                                        }
                                                        return { ...v, specimenImages: nextMap };
                                                      })
                                                    }
                                                    className="absolute top-0 right-0 bg-[#ff4500] text-white p-0.5 cursor-pointer"
                                                    title="Remove granted image"
                                                  >
                                                    <X size={9} />
                                                  </button>
                                                </div>
                                              ))}
                                            </div>
                                          )}

                                          <div className="flex items-center gap-1.5">
                                            <input
                                              type="text"
                                              value={specimenGrantUrlDrafts[draftKey] || ""}
                                              onChange={(e) =>
                                                setSpecimenGrantUrlDrafts((prev) => ({
                                                  ...prev,
                                                  [draftKey]: e.target.value,
                                                }))
                                              }
                                              placeholder="Paste variant specimen image URL..."
                                              className="flex-1 bg-brand-surface border border-brand-text px-2 py-1 text-[10px]"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const url = (specimenGrantUrlDrafts[draftKey] || "").trim();
                                                if (!url) return;
                                                updateEditingVariant(variant.id, (v) => ({
                                                  ...v,
                                                  specimenImages: {
                                                    ...(v.specimenImages || {}),
                                                    [spec.id]: [...((v.specimenImages || {})[spec.id] || []), url],
                                                  },
                                                }));
                                                setSpecimenGrantUrlDrafts((prev) => ({ ...prev, [draftKey]: "" }));
                                              }}
                                              className="px-2 py-1 bg-brand-surface hover:bg-brand-text hover:text-brand-bg border border-brand-text text-[9px] font-black uppercase cursor-pointer"
                                            >
                                              ADD URL
                                            </button>
                                            <label className="px-2 py-1 bg-brand-text text-brand-bg font-bold cursor-pointer uppercase text-[9px] shrink-0">
                                              UPLOAD
                                              <input
                                                type="file"
                                                accept="image/*"
                                                multiple
                                                className="hidden"
                                                onChange={(e) =>
                                                  handleGrantSpecimenVariantUpload(e, variant.id, spec.id)
                                                }
                                              />
                                            </label>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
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
                  className="px-5 py-2 bg-brand-accent hover:bg-black text-white font-mono font-black uppercase border border-brand-text shadow-[3px_3px_0px_#000000] cursor-pointer"
                >
                  {saving ? "SAVING..." : "SAVE ARTIFACT"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
