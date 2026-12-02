import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Artifact, ComingSoonCampaignConfig } from "../types";
import {
  fetchArtifacts,
  fetchComingSoonCampaign,
  formatArtifactSequenceLabel,
  getCachedArtifacts,
  getCachedComingSoonCampaign,
  isArtifactComingSoon,
} from "../lib/artifactService";
import { soundManager } from "../lib/soundEffects";

interface ComingSoonRibbonProps {
  variant?: "hero-top" | "global-top" | "collection-marquee" | "footer-banner";
  onActionClick?: () => void;
  className?: string;
}

export function useComingSoonCampaignState() {
  const [artifacts, setArtifacts] = useState<Artifact[]>(() => getCachedArtifacts());
  const [campaign, setCampaign] = useState<ComingSoonCampaignConfig>(() => getCachedComingSoonCampaign());

  useEffect(() => {
    let active = true;

    const syncAll = (force: boolean = false) => {
      fetchArtifacts(force)
        .then((list) => {
          if (active) setArtifacts(list);
        })
        .catch(() => {});
      fetchComingSoonCampaign(force)
        .then((cfg) => {
          if (active) setCampaign(cfg);
        })
        .catch(() => {});
    };

    syncAll(false);

    const handleArtifactsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Artifact[]>)?.detail;
      if (active && Array.isArray(detail)) {
        setArtifacts(detail);
      } else {
        fetchArtifacts(false).then((list) => active && setArtifacts(list)).catch(() => {});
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

    const handleFocusRefresh = () => syncAll(true);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncAll(true);
      }
    };

    window.addEventListener("sym_artifacts_updated", handleArtifactsUpdated);
    window.addEventListener("sym_campaign_updated", handleCampaignUpdated);
    window.addEventListener("focus", handleFocusRefresh);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener("sym_artifacts_updated", handleArtifactsUpdated);
      window.removeEventListener("sym_campaign_updated", handleCampaignUpdated);
      window.removeEventListener("focus", handleFocusRefresh);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const enabled = campaign.enabled !== false;
  const comingSoonArtifacts = enabled ? artifacts.filter(isArtifactComingSoon) : [];
  const isActive = enabled && comingSoonArtifacts.length > 0;

  return {
    enabled,
    campaign,
    artifacts,
    comingSoonArtifacts,
    isActive,
  };
}

export default function ComingSoonRibbon({
  variant = "hero-top",
  onActionClick,
  className = "",
}: ComingSoonRibbonProps) {
  const { campaign, comingSoonArtifacts, isActive } = useComingSoonCampaignState();

  if (!isActive) return null;

  const isDarkVariant = variant === "collection-marquee" || variant === "footer-banner";
  const positionClass =
    variant === "hero-top"
      ? "absolute top-0 left-0 right-0 z-[55]"
      : variant === "global-top"
      ? "fixed top-0 left-0 right-0 z-[55]"
      : "relative w-full z-20";

  const surfaceClass = isDarkVariant
    ? "bg-[#050505] text-white border-b-2 border-[#ff4500] hover:bg-[#111111]"
    : "bg-white text-black border-b-2 border-brand-text hover:bg-[#f7f7f2]";

  const customBannerText = (campaign.bannerText || "").trim();

  const marqueeChunk = comingSoonArtifacts.map((art, idx) => {
    const seqLabel = formatArtifactSequenceLabel(art, idx);
    const stripLabel = (
      customBannerText ||
      art.launchAnnouncement ||
      art.launchDate ||
      "NEXT ARTIFACT IN LINE"
    ).toUpperCase();

    return (
      <div
        key={art.id}
        className="flex items-center gap-2.5 sm:gap-3 px-4 sm:px-5 leading-none"
      >
        <span className="inline-flex items-center gap-1 px-1.5 py-[1px] bg-[#ff4500] text-white font-mono text-[8px] sm:text-[9px] font-black uppercase tracking-wider leading-none">
          <span>COMING SOON!</span>
        </span>
        <span
          className={`font-mono text-[9px] sm:text-[10px] font-black uppercase tracking-widest leading-none ${
            isDarkVariant ? "text-white" : "text-black"
          }`}
        >
          {seqLabel} // {stripLabel}
        </span>
        <span
          className={`font-mono text-[8.5px] sm:text-[9.5px] font-bold uppercase tracking-wider leading-none ${
            isDarkVariant ? "text-white/70" : "text-black/65"
          }`}
        >
          // UPCOMING RELEASE
        </span>
        <span className="font-mono text-[9px] font-black text-[#ff4500] leading-none" aria-hidden="true">
          ◆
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
    const target = document.getElementById("catalog-section");
    if (target) {
      target.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: variant === "footer-banner" ? 0 : -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      onClick={handlePress}
      aria-label="Upcoming artifact launch announcement ribbon"
      className={`${positionClass} w-full h-6 pointer-events-auto flex items-center overflow-hidden cursor-pointer transition-colors group ${surfaceClass} ${className}`}
    >
      <div className="animate-marquee flex items-center whitespace-nowrap">
        {Array.from({ length: 10 }).map((_, copyIdx) => (
          <div key={copyIdx} className="flex items-center shrink-0">
            {marqueeChunk}
          </div>
        ))}
      </div>
    </motion.button>
  );
}
