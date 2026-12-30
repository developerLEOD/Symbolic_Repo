import { ComingSoonCampaignConfig } from "../types";
import { fetchWithOwnerAuth, recordGitHubSyncResult } from "./githubSyncClient";

export const COMING_SOON_CACHE_KEY = "sym_coming_soon_campaign";

const DEFAULT_CAMPAIGN: ComingSoonCampaignConfig = {
  enabled: true,
  targetArtifactId: "art_1798659727054",
  bannerText: "",
  updatedAt: 1710000000000,
};

function normalizeCampaign(raw: any): ComingSoonCampaignConfig {
  const data = raw && typeof raw === "object" ? raw : {};
  return {
    enabled: typeof data.enabled === "boolean" ? data.enabled : DEFAULT_CAMPAIGN.enabled,
    targetArtifactId:
      typeof data.targetArtifactId === "string"
        ? data.targetArtifactId
        : DEFAULT_CAMPAIGN.targetArtifactId,
    bannerText: typeof data.bannerText === "string" ? data.bannerText : "",
    updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : DEFAULT_CAMPAIGN.updatedAt,
  };
}

export function buildComingSoonConfigJson(cfg?: Partial<ComingSoonCampaignConfig>): ComingSoonCampaignConfig {
  return normalizeCampaign({
    ...getCodeCampaignConfig(),
    ...(cfg || {}),
    updatedAt: cfg?.updatedAt ?? Date.now(),
  });
}

const CAMPAIGN_TTL_MS = 5 * 60 * 1000;
let memoryCampaignCache: ComingSoonCampaignConfig | null = null;
let lastCampaignFetchTime = 0;
let hasLoadedRemoteCampaign = false;
let inFlightCampaignPromise: Promise<ComingSoonCampaignConfig> | null = null;

export function getCodeCampaignConfig(): ComingSoonCampaignConfig {
  if (memoryCampaignCache) {
    return memoryCampaignCache;
  }
  if (typeof window !== "undefined") {
    try {
      const cached = localStorage.getItem(COMING_SOON_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === "object") {
          const normalized = normalizeCampaign(parsed);
          memoryCampaignCache = normalized;
          return normalized;
        }
      }
    } catch {}
  }
  return DEFAULT_CAMPAIGN;
}

export const getCachedComingSoonCampaign = getCodeCampaignConfig;

function persistCampaignLocal(cfg: ComingSoonCampaignConfig) {
  memoryCampaignCache = cfg;
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.setItem(COMING_SOON_CACHE_KEY, JSON.stringify(cfg));
    } catch {}
  }
}

export async function fetchComingSoonCampaign(forceServer: boolean = false): Promise<ComingSoonCampaignConfig> {
  if (typeof window === "undefined") {
    return DEFAULT_CAMPAIGN;
  }

  const now = Date.now();
  if (
    !forceServer &&
    memoryCampaignCache &&
    hasLoadedRemoteCampaign &&
    now - lastCampaignFetchTime < CAMPAIGN_TTL_MS
  ) {
    return memoryCampaignCache;
  }

  if (!forceServer && inFlightCampaignPromise) {
    return inFlightCampaignPromise;
  }

  const run = async (): Promise<ComingSoonCampaignConfig> => {
    let best = getCodeCampaignConfig();

    // 1. Check live server JSON endpoint (/api/coming-soon-config -> public/coming-soon-config.json)
    let loadedFromApi = false;
    try {
      const resp = await fetch("/api/coming-soon-config", {
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        cache: "no-store",
      });
      const contentType = resp.headers.get("content-type") || "";
      if (resp.ok && contentType.includes("application/json")) {
        const data = await resp.json();
        const parsed = normalizeCampaign(data);
        if (parsed.updatedAt >= best.updatedAt || !localStorage.getItem(COMING_SOON_CACHE_KEY)) {
          best = parsed;
        }
        loadedFromApi = true;
      }
    } catch {}

    // 2. Fallback to static /coming-soon-config.json only when /api/coming-soon-config did not return JSON
    if (!loadedFromApi) {
      try {
        const staticResp = await fetch("/coming-soon-config.json", {
          headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
          cache: "no-store",
        });
        const contentType = staticResp.headers.get("content-type") || "";
        if (staticResp.ok && contentType.includes("application/json")) {
          const data = await staticResp.json();
          const parsed = normalizeCampaign(data);
          if (parsed.updatedAt > best.updatedAt || !localStorage.getItem(COMING_SOON_CACHE_KEY)) {
            best = parsed;
          }
        }
      } catch {}
    }

    lastCampaignFetchTime = Date.now();
    hasLoadedRemoteCampaign = true;
    persistCampaignLocal(best);
    return best;
  };

  if (forceServer) {
    return run();
  }

  inFlightCampaignPromise = run().finally(() => {
    inFlightCampaignPromise = null;
  });
  return inFlightCampaignPromise;
}

export async function saveComingSoonCampaign(
  partial: Partial<ComingSoonCampaignConfig>
): Promise<ComingSoonCampaignConfig> {
  const current = getCodeCampaignConfig();
  const next: ComingSoonCampaignConfig = {
    enabled: typeof partial.enabled === "boolean" ? partial.enabled : current.enabled,
    targetArtifactId:
      typeof partial.targetArtifactId === "string"
        ? partial.targetArtifactId
        : current.targetArtifactId || "",
    bannerText:
      typeof partial.bannerText === "string"
        ? partial.bannerText
        : current.bannerText || "",
    updatedAt: Date.now(),
  };

  lastCampaignFetchTime = Date.now();
  hasLoadedRemoteCampaign = true;
  persistCampaignLocal(next);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_campaign_updated", { detail: next }));
    window.dispatchEvent(new CustomEvent("sym_artifacts_updated"));

    // Persist to disk JSON (+ GitHub auto-commit) via /api/coming-soon-config
    try {
      const resp = await fetchWithOwnerAuth(
        "/api/coming-soon-config",
        {
          method: "POST",
          body: JSON.stringify(next),
        },
        { "Content-Type": "application/json" }
      );
      const ct = resp.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await resp.json();
        if (resp.ok && data?.github) {
          recordGitHubSyncResult(data.github, "save coming-soon-config.json");
        } else if (!resp.ok) {
          recordGitHubSyncResult(
            { enabled: true, committed: false, error: data?.error || `Save failed (HTTP ${resp.status})` },
            "save coming-soon-config.json"
          );
        }
      }
    } catch (err: any) {
      recordGitHubSyncResult(
        { enabled: true, committed: false, error: err?.message || "Network error saving campaign config." },
        "save coming-soon-config.json"
      );
    }
  }

  return next;
}
