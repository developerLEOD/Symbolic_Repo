import React, { useEffect, useState } from "react";
import { Artifact, ComingSoonCampaignConfig } from "../types";
import {
  ARTIFACTS_CACHE_KEY,
  fetchArtifacts,
  formatArtifactSequenceLabel,
  getCachedArtifacts,
  isArtifactComingSoon,
} from "../lib/artifactService";
import {
  COMING_SOON_CACHE_KEY,
  fetchComingSoonCampaign,
  getCachedComingSoonCampaign,
} from "../lib/comingSoonService";
import { soundManager } from "../lib/soundEffects";
import { usePerformanceMode } from "../lib/performanceMode";

interface ComingSoonRibbonProps {
  variant?: "hero-top" | "hero-bottom" | "global-top" | "collection-marquee" | "footer-banner";
  onActionClick?: () => void;
  className?: string;
}

export function useComingSoonCampaignState() {
  const [artifacts, setArtifacts] = useState<Artifact[]>(() => getCachedArtifacts());
  const [campaign, setCampaign] = useState<ComingSoonCampaignConfig>(() => getCachedComingSoonCampaign());
  const [isSynced, setIsSynced] = useState(false);

  useEffect(() => {
    let active = true;

    const syncAll = () => {
      fetchArtifacts(false)
        .then((list) => {
          if (active) setArtifacts(list);
        })
        .catch(() => {});
      fetchComingSoonCampaign(false)
        .then((cfg) => {
          if (active) setCampaign(cfg);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setIsSynced(true);
        });
    };

    syncAll();

    const handleArtifactsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Artifact[]>)?.detail;
      if (active && Array.isArray(detail)) {
        setArtifacts(detail);
      } else if (active) {
        setArtifacts(getCachedArtifacts());
      }
      if (active) setCampaign(getCachedComingSoonCampaign());
    };

    const handleCampaignUpdated = (e: Event) => {
      const detail = (e as CustomEvent<ComingSoonCampaignConfig>)?.detail;
      if (active && detail && typeof detail === "object") {
        setCampaign(detail);
      } else if (active) {
        setCampaign(getCachedComingSoonCampaign());
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (!active) return;
      if (e.key === COMING_SOON_CACHE_KEY && e.newValue) {
        try {
          setCampaign(JSON.parse(e.newValue));
        } catch {
          setCampaign(getCachedComingSoonCampaign());
        }
      } else if (e.key === ARTIFACTS_CACHE_KEY) {
        setArtifacts(getCachedArtifacts());
      }
    };

    window.addEventListener("sym_artifacts_updated", handleArtifactsUpdated);
    window.addEventListener("sym_campaign_updated", handleCampaignUpdated);
    window.addEventListener("storage", handleStorage);
    return () => {
      active = false;
      window.removeEventListener("sym_artifacts_updated", handleArtifactsUpdated);
      window.removeEventListener("sym_campaign_updated", handleCampaignUpdated);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const enabled = campaign.enabled !== false;

  const flaggedComingSoon = enabled ? artifacts.filter(isArtifactComingSoon) : [];
  const targetCandidate =
    enabled && campaign.targetArtifactId
      ? artifacts.find(
          (a) =>
            (a.id === campaign.targetArtifactId || a.artifactId === campaign.targetArtifactId) &&
            a.status !== "published"
        )
      : undefined;
  const fallbackLatest =
    enabled && artifacts.length > 0
      ? artifacts.find((a) => a.status === "draft") ||
        artifacts.find((a) => a.status !== "published") ||
        artifacts[artifacts.length - 1]
      : undefined;

  const comingSoonArtifacts: Artifact[] = enabled
    ? flaggedComingSoon.length > 0
      ? flaggedComingSoon
      : targetCandidate
      ? [targetCandidate]
      : fallbackLatest
      ? [fallbackLatest]
      : []
    : [];

  const isActive = enabled;

  return {
    enabled,
    campaign,
    artifacts,
    comingSoonArtifacts,
    isActive,
    isSynced,
  };
}

export default function ComingSoonRibbon({
  variant = "hero-top",
  onActionClick,
  className = "",
}: ComingSoonRibbonProps) {
  const { isOptimizedMode } = usePerformanceMode();
  const { campaign, artifacts, comingSoonArtifacts, isActive } = useComingSoonCampaignState();

  if (!isActive) return null;

  const isDarkVariant = variant === "collection-marquee" || variant === "footer-banner";
  const positionClass =
    variant === "hero-top"
      ? "absolute top-0 left-0 right-0 z-[55]"
      : variant === "hero-bottom"
      ? "absolute bottom-0 left-0 right-0 z-[45]"
      : variant === "global-top"
      ? "fixed top-0 left-0 right-0 z-[55]"
      : "relative w-full z-20";

  const surfaceClass =
    variant === "footer-banner"
      ? "bg-brand-text text-brand-bg border-t-2 border-brand-accent-ink border-b-0 hover:opacity-90"
      : isDarkVariant
      ? "bg-brand-text text-brand-bg border-y-2 border-brand-accent-ink hover:opacity-90"
      : variant === "hero-bottom"
      ? "bg-brand-text text-brand-bg border-t-2 border-brand-text hover:opacity-90"
      : "bg-brand-surface-elevated text-brand-text border-b border-brand-text hover:bg-brand-surface";

  const customBannerText = (campaign.bannerText || "").trim();

  const itemsToDisplay: Artifact[] =
    comingSoonArtifacts.length > 0
      ? comingSoonArtifacts
      : [
          {
            id: campaign.targetArtifactId || "next_artifact",
            artifactId: "SYM-NEXT",
            name: "NEXT ARTIFACT IN LINE",
            description: "",
            graphic: "/Logo_NoName.webp",
            images: ["/Logo_NoName.webp"],
            collectionName: "Be Symbolic",
            status: "coming_soon",
            specimenIds: [],
          } as Artifact,
        ];

  const marqueeChunk = itemsToDisplay.map((art, idx) => {
    const actualIdx = Math.max(0, artifacts.findIndex((a) => a.id === art.id));
    const seqLabel = formatArtifactSequenceLabel(art, actualIdx >= 0 ? actualIdx : idx);
    const bannerBelongsToOtherTarget =
      Boolean(campaign.targetArtifactId) &&
      campaign.targetArtifactId !== art.id &&
      campaign.targetArtifactId !== art.artifactId;
    const effectiveCustomBanner = bannerBelongsToOtherTarget ? "" : customBannerText;
    const stripLabel = (
      effectiveCustomBanner ||
      art.launchAnnouncement ||
      art.launchDate ||
      art.name ||
      "NEXT ARTIFACT IN LINE"
    ).toUpperCase();

    return (
      <div
        key={`${art.id}_${idx}`}
        className="flex items-center gap-3 px-5 leading-none"
      >
        <span className="inline-flex items-center px-1.5 py-0.5 bg-brand-accent-ink text-white font-mono text-[10px] font-semibold uppercase tracking-[0.1em] leading-none">
          Upcoming
        </span>
        <span
          className={`font-sans text-[11px] font-semibold uppercase tracking-[0.08em] leading-none ${
            isDarkVariant || variant === "hero-bottom" ? "text-brand-bg" : "text-brand-text"
          }`}
        >
          {seqLabel} &middot; {stripLabel}
        </span>
        <span className="text-[10px] text-brand-accent leading-none" aria-hidden="true">
          &bull;
        </span>
      </div>
    );
  });

  const handlePress = () => {
    soundManager.playClick(0.12);
    if (onActionClick) {
      onActionClick();
      return;
    }
    import("../lib/smoothScroll")
      .then((m) => m.smoothScrollToElement("catalog-section"))
      .catch(() => {
        document.getElementById("catalog-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
  };

  return (
    <button
      type="button"
      onClick={handlePress}
      aria-label="Upcoming artifact launch announcement ribbon"
      className={`${positionClass} w-full h-7 pointer-events-auto flex items-center ${isOptimizedMode ? "justify-center" : ""} overflow-hidden cursor-pointer transition-colors group ${surfaceClass} ${className}`}
    >
      {isOptimizedMode ? (
        <div className="flex items-center justify-center whitespace-nowrap overflow-hidden">
          <div className="flex items-center shrink-0">{marqueeChunk}</div>
        </div>
      ) : (
        <div className="animate-marquee flex items-center whitespace-nowrap">
          {Array.from({ length: 6 }).map((_, copyIdx) => (
            <div key={copyIdx} className="flex items-center shrink-0">
              {marqueeChunk}
            </div>
          ))}
        </div>
      )}
    </button>
  );
}
