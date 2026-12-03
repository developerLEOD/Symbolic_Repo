import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { ComingSoonCampaignConfig } from "../types";
import {
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isQuotaError,
} from "./firestoreCircuitBreaker";

export const COMING_SOON_CACHE_KEY = "sym_coming_soon_campaign";

const DEFAULT_CAMPAIGN: ComingSoonCampaignConfig = {
  enabled: true,
  targetArtifactId: "art_sumud_02",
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
      }
    } catch {}

    // 2. Fallback to static /coming-soon-config.json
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

    // 3. Cross-browser sync via Firestore settings/coming_soon if newer (once per TTL window or forced)
    if (!isFirestoreQuotaExceeded()) {
      try {
        const snap = await getDoc(doc(db, "settings", "coming_soon"));
        if (snap.exists()) {
          const remote = normalizeCampaign(snap.data());
          if (remote.updatedAt > best.updatedAt) {
            best = remote;
          }
        }
        hasLoadedRemoteCampaign = true;
      } catch (err) {
        if (isQuotaError(err)) {
          markFirestoreQuotaExceeded();
        }
      }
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

    // Persist to disk JSON via /api/coming-soon-config (public/coming-soon-config.json)
    try {
      await fetch("/api/coming-soon-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
    } catch {}
  }

  // Persist to Firestore settings/coming_soon for cross-device / production domain sync
  if (!isFirestoreQuotaExceeded() && auth.currentUser) {
    try {
      await setDoc(doc(db, "settings", "coming_soon"), next, { merge: true });
    } catch (err) {
      if (isQuotaError(err)) {
        markFirestoreQuotaExceeded();
      }
    }
  }

  return next;
}
