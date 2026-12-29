/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * SYMBOLIC MUSLIMS — Decoupled JSON Hero Configuration Service
 * 
 * ARCHITECTURAL MANDATE:
 * 1. ZERO FIRESTORE SYNC / ZERO CREDITS LEAKAGE:
 *    There is NO live real-time Firestore synchronization between the Studio Hero
 *    canvas and the Main Storefront Hero section.
 * 2. JSON FILE METADATA AS SOURCE OF TRUTH:
 *    The Studio Hero acts purely as an authoring canvas that calculates and stores
 *    elements' metadata (coordinates, rotations, sizes, animations, layers, texts,
 *    and buttons) into a JSON configuration file (`hero-config.json`).
 * 3. MAIN HERO CONSUMPTION:
 *    The Main Storefront Hero reads this JSON metadata and arranges every graphic
 *    and text object according to the JSON specifications without any Firestore reads.
 */

import type { SyntheticEvent } from "react";
import { CustomHeroConfig, HeroLayerConfig, BackdropConfig, HeroButtonsConfig, GraphicObject } from "../types";
import bundledDefaultConfig from "../data/heroConfig.json";
import { fetchWithOwnerAuth, recordGitHubSyncResult } from "./githubSyncClient";

export interface ScannedHeroGraphic {
  id: string;
  serialNumber: string;
  name: string;
  assetPath: string;
  avatarUrl: string;
  avatarAlt: string;
  layer: "mid" | "bg" | "fg" | "backdrop";
}

export const HERO_STORAGE_KEY = "sym_hero_json_metadata_v1";

export const DEFAULT_BG_LAYER: HeroLayerConfig = {
  id: "bg",
  name: "BACKGROUND LAYER",
  isEnabled: true,
  avatarUrl: "",
  avatarAlt: "SYMBOLIC Background Watermark",
  posX: 50,
  posY: 50,
  size: 380,
  rotation: 0,
  opacity: 0.12,
  transitionDirection: "fade",
  transitionSpeed: "smooth",
  transitionDelay: 0,
  hoverEffect: "none",
  shadow: false,
  border: false,
  graphicObjects: [],
  textObjects: [],
};

export const DEFAULT_MID_LAYER: HeroLayerConfig = {
  id: "mid",
  name: "AVATAR LAYER",
  isEnabled: true,
  avatarUrl: "",
  avatarAlt: "SYMBOLIC Monolithic Avatar Emblem",
  posX: 50,
  posY: 100,
  size: 380,
  rotation: 0,
  opacity: 1.0,
  transitionDirection: "bottom",
  transitionSpeed: "spring",
  transitionDelay: 0.15,
  hoverEffect: "none",
  shadow: false,
  border: false,
  captionTitle: "SYMBOLIC // AVATAR",
  captionSubtitle: "POSSESSION & IDENTITY",
  slideshowEnabled: true,
  slideshowInterval: 4,
  slideshowTransition: "fade",
  stickToBottom: true,
  graphicObjects: [],
  textObjects: [],
};

export const DEFAULT_FG_LAYER: HeroLayerConfig = {
  id: "fg",
  name: "FOREGROUND LAYER",
  isEnabled: false,
  avatarUrl: "",
  avatarAlt: "SYMBOLIC Foreground Accent",
  posX: 50,
  posY: 68,
  size: 110,
  rotation: 0,
  opacity: 1.0,
  transitionDirection: "top",
  transitionSpeed: "snappy",
  transitionDelay: 0.3,
  hoverEffect: "float",
  shadow: false,
  border: false,
  graphicObjects: [],
  textObjects: [],
};

export const DEFAULT_BACKDROP: BackdropConfig = {
  isEnabled: false,
  imageUrl: "",
  opacity: 1.0,
};

export const DEFAULT_HERO_BUTTONS: HeroButtonsConfig = {
  showButtons: true,
  button1Label: "ABOUT THE MARK",
  button1Link: "/about",
  button2Label: "MANIFESTO",
  button2Link: "/manifesto",
  posX: 50,
  posY: 85,
};

export const DEFAULT_HERO_CONFIG: CustomHeroConfig = {
  isEnabled: true,
  activeEditingLayer: "mid",
  avatarUrl: "",
  avatarAlt: "SYMBOLIC Monolithic Emblem",
  posX: 50,
  posY: 50,
  size: 180,
  rotation: 0,
  transitionDirection: "bottom",
  transitionSpeed: "spring",
  transitionDelay: 0.15,
  hoverEffect: "none",
  shadow: false,
  border: false,
  captionTitle: "SYMBOLIC // MONOLITH",
  captionSubtitle: "POSSESSION & IDENTITY",

  bgLayer: DEFAULT_BG_LAYER,
  midLayer: DEFAULT_MID_LAYER,
  fgLayer: DEFAULT_FG_LAYER,

  showCoordinates: false,
  canvasHeight: 700,
  showCanvasBoundingBox: true,
  canvasOverflowVisible: true,
  avatarInScreenBounding: true,
  heroUnderlyingScreen: true,
  sectionScreenOpacity: 0.72,
  backdrop: DEFAULT_BACKDROP,
  heroButtons: DEFAULT_HERO_BUTTONS,
  gridOpacity: 0.12,
};

/**
 * Normalizes hero configuration to ensure all 3 layers (BG, MID, FG) exist
 */
export function normalizeHeroConfig(input?: Partial<CustomHeroConfig>): CustomHeroConfig {
  if (!input) return DEFAULT_HERO_CONFIG;

  const baseMid: HeroLayerConfig = {
    ...DEFAULT_MID_LAYER,
    ...(input.midLayer || {}),
    textObjects: input.midLayer?.textObjects || [],
    graphicObjects: input.midLayer?.graphicObjects || [],
    avatarUrl: input.midLayer?.avatarUrl ?? input.avatarUrl ?? DEFAULT_MID_LAYER.avatarUrl,
    posX: input.midLayer?.posX ?? input.posX ?? DEFAULT_MID_LAYER.posX,
    posY: input.midLayer?.posY ?? input.posY ?? DEFAULT_MID_LAYER.posY,
    size: input.midLayer?.size ?? input.size ?? DEFAULT_MID_LAYER.size,
    rotation: input.midLayer?.rotation ?? input.rotation ?? DEFAULT_MID_LAYER.rotation,
    transitionDirection: input.midLayer?.transitionDirection || input.transitionDirection || DEFAULT_MID_LAYER.transitionDirection,
    transitionSpeed: input.midLayer?.transitionSpeed || input.transitionSpeed || DEFAULT_MID_LAYER.transitionSpeed,
    hoverEffect: input.midLayer?.hoverEffect || input.hoverEffect || DEFAULT_MID_LAYER.hoverEffect,
    shadow: input.midLayer?.shadow ?? input.shadow ?? DEFAULT_MID_LAYER.shadow,
    border: input.midLayer?.border ?? input.border ?? DEFAULT_MID_LAYER.border,
    name: input.midLayer?.name || "AVATAR LAYER",
    captionTitle: input.midLayer?.captionTitle ?? input.captionTitle ?? DEFAULT_MID_LAYER.captionTitle,
    captionSubtitle: input.midLayer?.captionSubtitle ?? input.captionSubtitle ?? DEFAULT_MID_LAYER.captionSubtitle,
    slideshowEnabled: input.midLayer?.slideshowEnabled ?? true,
    slideshowInterval: input.midLayer?.slideshowInterval ?? 4,
    slideshowTransition: input.midLayer?.slideshowTransition || "fade",
    stickToBottom: input.midLayer?.stickToBottom ?? true,
    deviceTarget: input.midLayer?.deviceTarget || "both",
    mobileEnabled: input.midLayer?.mobileEnabled ?? false,
    mobilePosX: input.midLayer?.mobilePosX,
    mobilePosY: input.midLayer?.mobilePosY,
    mobileSize: input.midLayer?.mobileSize,
    mobileRotation: input.midLayer?.mobileRotation,
    mobileStickToBottom: input.midLayer?.mobileStickToBottom,
  };

  const baseBg: HeroLayerConfig = {
    ...DEFAULT_BG_LAYER,
    ...(input.bgLayer || {}),
    textObjects: input.bgLayer?.textObjects || [],
    graphicObjects: input.bgLayer?.graphicObjects || [],
    slideshowEnabled: input.bgLayer?.slideshowEnabled ?? false,
    slideshowInterval: input.bgLayer?.slideshowInterval ?? 4,
    slideshowTransition: input.bgLayer?.slideshowTransition || "fade",
    deviceTarget: input.bgLayer?.deviceTarget || "both",
    mobileEnabled: input.bgLayer?.mobileEnabled ?? false,
    mobilePosX: input.bgLayer?.mobilePosX,
    mobilePosY: input.bgLayer?.mobilePosY,
    mobileSize: input.bgLayer?.mobileSize,
    mobileRotation: input.bgLayer?.mobileRotation,
    mobileStickToBottom: input.bgLayer?.mobileStickToBottom,
  };

  const baseFg: HeroLayerConfig = {
    ...DEFAULT_FG_LAYER,
    ...(input.fgLayer || {}),
    textObjects: input.fgLayer?.textObjects || [],
    graphicObjects: input.fgLayer?.graphicObjects || [],
    slideshowEnabled: input.fgLayer?.slideshowEnabled ?? false,
    slideshowInterval: input.fgLayer?.slideshowInterval ?? 4,
    slideshowTransition: input.fgLayer?.slideshowTransition || "fade",
    deviceTarget: input.fgLayer?.deviceTarget || "both",
    mobileEnabled: input.fgLayer?.mobileEnabled ?? false,
    mobilePosX: input.fgLayer?.mobilePosX,
    mobilePosY: input.fgLayer?.mobilePosY,
    mobileSize: input.fgLayer?.mobileSize,
    mobileRotation: input.fgLayer?.mobileRotation,
    mobileStickToBottom: input.fgLayer?.mobileStickToBottom,
  };

  const baseBackdrop: BackdropConfig = {
    ...DEFAULT_BACKDROP,
    ...(input.backdrop || {}),
  };

  const baseButtons: HeroButtonsConfig = {
    ...DEFAULT_HERO_BUTTONS,
    ...(input.heroButtons || {}),
    deviceTarget: input.heroButtons?.deviceTarget || "both",
    mobileEnabled: input.heroButtons?.mobileEnabled ?? false,
    mobilePosX: input.heroButtons?.mobilePosX,
    mobilePosY: input.heroButtons?.mobilePosY,
  };

  return {
    ...DEFAULT_HERO_CONFIG,
    ...input,
    activeEditingLayer: input.activeEditingLayer || "mid",
    bgLayer: baseBg,
    midLayer: baseMid,
    fgLayer: baseFg,
  backdrop: baseBackdrop,
  heroButtons: baseButtons,
  avatarInScreenBounding: input.avatarInScreenBounding ?? DEFAULT_HERO_CONFIG.avatarInScreenBounding ?? true,
  heroUnderlyingScreen: input.heroUnderlyingScreen ?? true,
  sectionScreenOpacity:
    typeof input.sectionScreenOpacity === "number" && Number.isFinite(input.sectionScreenOpacity)
      ? Math.max(0, Math.min(1, input.sectionScreenOpacity))
      : DEFAULT_HERO_CONFIG.sectionScreenOpacity,
  gridOpacity: input.gridOpacity ?? DEFAULT_HERO_CONFIG.gridOpacity,
};
}

/**
 * Resolves a hero text object's configured color so neutral near-black or near-white
 * ink colors automatically adapt to the active light/dark theme via var(--color-ink),
 * while preserving intentional chromatic brand colors (e.g. Avant Orange #ff4500).
 */
export function resolveThemeAdaptiveTextColor(rawColor?: string): string {
  if (!rawColor || typeof rawColor !== "string") return "var(--color-ink)";
  const trimmed = rawColor.trim().toLowerCase();
  if (!trimmed || trimmed === "inherit" || trimmed === "currentcolor" || trimmed === "var(--color-ink)") {
    return "var(--color-ink)";
  }

  let hex = trimmed.startsWith("#") ? trimmed.slice(1) : "";
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }

  if (/^[0-9a-f]{6}$/.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

    // Neutral/achromatic very dark (e.g. #000000, #050505, #111111) or very light (#ffffff, #f4f4f2)
    if (chroma <= 24 && (luminance <= 0.16 || luminance >= 0.86)) {
      return "var(--color-ink)";
    }
  }

  if (trimmed === "black" || trimmed === "white") {
    return "var(--color-ink)";
  }

  return rawColor;
}

/**
 * Applies screen opacity and grid opacity CSS custom properties immediately to :root
 */
export function applySurfaceScreenVars(config?: Partial<CustomHeroConfig>): void {
  if (typeof document === "undefined" || !config) return;
  const root = document.documentElement;
  if (config.gridOpacity !== undefined && Number.isFinite(config.gridOpacity)) {
    root.style.setProperty("--grid-opacity", String(config.gridOpacity));
  }
  if (typeof config.sectionScreenOpacity === "number" && Number.isFinite(config.sectionScreenOpacity)) {
    const clamped = Math.max(0, Math.min(1, config.sectionScreenOpacity));
    root.style.setProperty("--section-screen-opacity", String(clamped));
  }
}

function upgradeLegacyHeroAssetExtension(url?: string): string | undefined {
  if (!url || typeof url !== "string") return url;
  if (url === "/Logo_NoName.jpg") return "/Logo_NoName.webp";
  return url;
}

/**
 * Runtime image fallback: if a /assets/hero/ asset fails to load with its configured extension,
 * try an alternate extension (.png <-> .webp / .jpg) once before giving up.
 */
export function handleHeroAssetImageError(e: SyntheticEvent<HTMLImageElement>): void {
  const img = e.currentTarget;
  const src = img.getAttribute("src") || "";
  if (!src || !src.includes("/assets/hero/")) return;

  const attempt = Number(img.dataset.heroExtAttempt || "0");
  const cleanSrc = src.split("?")[0];
  const query = src.includes("?") ? src.slice(src.indexOf("?")) : "";

  if (attempt === 0) {
    if (/\.(png|jpe?g)$/i.test(cleanSrc)) {
      img.dataset.heroExtAttempt = "1";
      img.src = cleanSrc.replace(/\.(png|jpe?g)$/i, ".webp") + query;
      return;
    }
    if (/\.webp$/i.test(cleanSrc)) {
      img.dataset.heroExtAttempt = "1";
      img.src = cleanSrc.replace(/\.webp$/i, ".png") + query;
      return;
    }
  } else if (attempt === 1) {
    if (/\.png$/i.test(cleanSrc)) {
      img.dataset.heroExtAttempt = "2";
      img.src = cleanSrc.replace(/\.png$/i, ".jpg") + query;
      return;
    }
  }
}

function normalizeHeroConfigUrls(cfg: CustomHeroConfig): CustomHeroConfig {
  const upgradeLayer = (layer?: HeroLayerConfig): HeroLayerConfig | undefined => {
    if (!layer) return layer;
    return {
      ...layer,
      avatarUrl: upgradeLegacyHeroAssetExtension(layer.avatarUrl) ?? layer.avatarUrl,
      graphicObjects: (layer.graphicObjects || []).map((g) => ({
        ...g,
        avatarUrl: upgradeLegacyHeroAssetExtension(g.avatarUrl) ?? g.avatarUrl,
        assetPath: upgradeLegacyHeroAssetExtension(g.assetPath) ?? g.assetPath,
      })),
    };
  };

  return {
    ...cfg,
    avatarUrl: upgradeLegacyHeroAssetExtension(cfg.avatarUrl) ?? cfg.avatarUrl,
    bgLayer: upgradeLayer(cfg.bgLayer),
    midLayer: upgradeLayer(cfg.midLayer),
    fgLayer: upgradeLayer(cfg.fgLayer),
    backdrop: cfg.backdrop
      ? {
          ...cfg.backdrop,
          imageUrl: upgradeLegacyHeroAssetExtension(cfg.backdrop.imageUrl) ?? cfg.backdrop.imageUrl,
        }
      : cfg.backdrop,
  };
}

/**
 * Calculates adaptive vertical stage height so the stage lower edge neatly frames the lowest graphic
 */
export function calculateAdaptiveStageHeight(config: CustomHeroConfig, isMobile: boolean = false): number {
  const baseCanvasHeight = config.canvasHeight || 700;
  
  const mainLayer = config.midLayer || {
    posX: config.posX ?? 50,
    posY: config.posY ?? 50,
    size: config.size ?? 220,
    captionTitle: config.captionTitle,
    captionSubtitle: config.captionSubtitle,
    isEnabled: config.isEnabled,
    avatarUrl: config.avatarUrl,
    rotation: config.rotation ?? 0,
    shadow: config.shadow ?? false,
    border: config.border ?? false,
  };

  interface SizableItem {
    posX?: number;
    posY?: number;
    size?: number;
    rotation?: number;
    shadow?: boolean;
    border?: boolean;
    captionTitle?: string;
    captionSubtitle?: string;
    deviceTarget?: "both" | "desktop" | "mobile";
    mobileEnabled?: boolean;
    mobilePosX?: number;
    mobilePosY?: number;
    mobileSize?: number;
    mobileRotation?: number;
  }
  const activeItems: SizableItem[] = [];

  const addLayerGraphics = (layer?: HeroLayerConfig) => {
    if (!layer || !layer.isEnabled) return;
    if (layer.avatarUrl) {
      activeItems.push(layer);
    }
    if (layer.graphicObjects && layer.graphicObjects.length > 0) {
      layer.graphicObjects.forEach(g => {
        if (g.avatarUrl) activeItems.push(g);
      });
    }
  };

  if (mainLayer.isEnabled) {
    addLayerGraphics(mainLayer as HeroLayerConfig);
  }
  addLayerGraphics(config.fgLayer);
  addLayerGraphics(config.bgLayer);

  if (activeItems.length === 0) {
    return baseCanvasHeight;
  }

  let maxLowestPixelY = 0;

  for (const item of activeItems) {
    const target = item.deviceTarget || "both";
    if (target === "desktop" && isMobile) continue;
    if (target === "mobile" && !isMobile) continue;

    const useMobile = isMobile && item.mobileEnabled;
    const itemPosY = useMobile ? (item.mobilePosY ?? item.posY ?? 50) : (item.posY ?? 50);
    const itemSize = useMobile ? (item.mobileSize ?? item.size ?? 220) : (item.size ?? 220);
    const itemRotation = useMobile ? (item.mobileRotation ?? item.rotation ?? 0) : (item.rotation ?? 0);

    const posYRatio = itemPosY / 100;
    const centerY = posYRatio * baseCanvasHeight;
    const halfSize = itemSize / 2;

    const rad = (Math.abs(itemRotation) * Math.PI) / 180;
    const rotationExtra = (itemSize * Math.sin(rad)) / 2;

    let captionHeight = 0;
    if (item.captionTitle || item.captionSubtitle) {
      captionHeight += 16;
      if (item.captionTitle) captionHeight += 26;
      if (item.captionSubtitle) captionHeight += 20;
    }

    let frameExtra = 0;
    if (item.shadow) frameExtra += 12;
    if (item.border) frameExtra += 8;

    const itemLowestPixelY = centerY + halfSize + rotationExtra + captionHeight + frameExtra;

    if (itemLowestPixelY > maxLowestPixelY) {
      maxLowestPixelY = itemLowestPixelY;
    }
  }

  const adaptedHeight = Math.ceil(maxLowestPixelY);
  return Math.max(isMobile ? 280 : 360, adaptedHeight);
}

/**
 * Detects current app environment (Google AI Studio vs Vercel Webapp)
 */
export function getSourceAppIdentifier(): "google_ai_studio" | "vercel_webapp" | "web" {
  if (typeof window === "undefined") return "web";
  const host = window.location.hostname || "";
  if (host.includes("ais-dev") || host.includes("ais-pre") || host.includes("google") || host.includes("run.app")) {
    return "google_ai_studio";
  }
  if (host.includes("vercel") || host.includes("vercel.app")) {
    return "vercel_webapp";
  }
  return "web";
}

const HERO_CONFIG_TTL_MS = 5 * 60 * 1000;
let memoryHeroCache: CustomHeroConfig | null = null;
let lastHeroFetchTime = 0;
let inFlightHeroPromise: Promise<CustomHeroConfig> | null = null;

/**
 * Retrieves cached or bundled default hero configuration synchronously
 */
export function getCachedHeroConfig(): CustomHeroConfig {
  if (memoryHeroCache) return memoryHeroCache;
  return normalizeHeroConfigUrls(normalizeHeroConfig(bundledDefaultConfig as unknown as Partial<CustomHeroConfig>));
}

/**
 * Updates in-memory hero configuration cache
 */
export function setCachedHeroConfig(config: CustomHeroConfig): void {
  memoryHeroCache = normalizeHeroConfigUrls(config);
  lastHeroFetchTime = Date.now();
}

/**
 * Asynchronously loads hero configuration from the canonical JSON metadata file (/api/hero-config or /hero-config.json)
 * with single-flight coalescing so concurrent callers share one HTTP fetch.
 */
export async function getHeroConfig(forceServer: boolean = false): Promise<CustomHeroConfig> {
  if (typeof window === "undefined") {
    return getCachedHeroConfig();
  }

  const now = Date.now();
  if (!forceServer && memoryHeroCache && now - lastHeroFetchTime < HERO_CONFIG_TTL_MS) {
    return memoryHeroCache;
  }

  if (!forceServer && inFlightHeroPromise) {
    return inFlightHeroPromise;
  }

  const run = async (): Promise<CustomHeroConfig> => {
    // 1. Load strictly from canonical JSON file on disk (/api/hero-config)
    try {
      const response = await fetch("/api/hero-config", {
        headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" },
        cache: "no-store",
      });
      const contentType = response.headers.get("content-type") || "";
      if (response.ok && contentType.includes("application/json")) {
        const data = await response.json();
        if (data && (data.midLayer || data.bgLayer || data.canvasHeight)) {
          const normalized = normalizeHeroConfigUrls(normalizeHeroConfig(data));
          setCachedHeroConfig(normalized);
          return normalized;
        }
      }
    } catch {}

    // 2. Fallback to static public /hero-config.json only if /api/hero-config did not serve JSON
    try {
      const staticResp = await fetch("/hero-config.json", {
        headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" },
        cache: "no-store",
      });
      const contentType = staticResp.headers.get("content-type") || "";
      if (staticResp.ok && contentType.includes("application/json")) {
        const data = await staticResp.json();
        if (data && (data.midLayer || data.bgLayer)) {
          const normalized = normalizeHeroConfigUrls(normalizeHeroConfig(data));
          setCachedHeroConfig(normalized);
          return normalized;
        }
      }
    } catch {}

    return getCachedHeroConfig();
  };

  if (forceServer) {
    return run();
  }

  inFlightHeroPromise = run().finally(() => {
    inFlightHeroPromise = null;
  });
  return inFlightHeroPromise;
}

/**
 * Dedicated JSON File Saver:
 * Persists layout metadata strictly into the single JSON file on disk via /api/hero-config.
 * Zero database writes.
 */
export async function saveHeroConfig(
  updates: Partial<CustomHeroConfig>,
  updatedByEmail?: string,
  immediate: boolean = true
): Promise<CustomHeroConfig> {
  const current = getCachedHeroConfig();
  const sourceApp = getSourceAppIdentifier();

  const payload: CustomHeroConfig = normalizeHeroConfigUrls(
    normalizeHeroConfig({
      ...current,
      ...updates,
      updatedAt: Date.now(),
      updatedBy: updatedByEmail || "owner",
      sourceApp,
    })
  );

  setCachedHeroConfig(payload);

  if (typeof window !== "undefined") {
    // 1. Dispatch window event for instant in-memory update across Main Hero & Studio
    window.dispatchEvent(new CustomEvent("sym_hero_config_updated", { detail: payload }));

    // 2. Persist strictly into public/hero-config.json (+ GitHub auto-commit on explicit save)
    try {
      const endpoint = immediate ? "/api/hero-config" : "/api/hero-config?commit=0";
      const resp = await fetchWithOwnerAuth(
        endpoint,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        { "Content-Type": "application/json" }
      );
      const ct = resp.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await resp.json();
        if (resp.ok && data?.github) {
          recordGitHubSyncResult(data.github, "save hero-config.json");
        } else if (!resp.ok && immediate) {
          recordGitHubSyncResult(
            { enabled: true, committed: false, error: data?.error || `Hero save failed (HTTP ${resp.status})` },
            "save hero-config.json"
          );
        }
      }
    } catch (err: any) {
      console.warn("Could not save to /api/hero-config:", err);
      if (immediate) {
        recordGitHubSyncResult(
          { enabled: true, committed: false, error: err?.message || "Network error saving hero config." },
          "save hero-config.json"
        );
      }
    }
  }

  return payload;
}

/**
 * Resets hero configuration back to default clean values and writes to JSON
 */
export async function resetHeroConfig(updatedByEmail?: string): Promise<CustomHeroConfig> {
  return saveHeroConfig(DEFAULT_HERO_CONFIG, updatedByEmail, true);
}

/**
 * Backwards compatibility helper for Hero component:
 * Loads the JSON configuration once on mount. NO real-time Firestore listeners or credit leakage!
 */
export function subscribeHeroConfig(
  onUpdate: (config: CustomHeroConfig) => void
): () => void {
  // Load initial from cache/bundled JSON immediately
  onUpdate(getCachedHeroConfig());

  // Fetch updated JSON metadata from file asynchronously once
  getHeroConfig().then((loaded) => {
    onUpdate(loaded);
  }).catch(() => {});

  // Clean no-op unsubscriber (no Firestore listener running)
  return () => {};
}

/**
 * Downloads the current hero JSON configuration to the user's computer
 */
export function downloadHeroConfigJson(config?: CustomHeroConfig): void {
  if (typeof window === "undefined") return;
  const targetConfig = config || getCachedHeroConfig();
  const jsonString = JSON.stringify(targetConfig, null, 2);
  const blob = new Blob([jsonString], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `hero-config-${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Scans all hero graphics strictly from code folders (/public/assets/hero/*)
 * via /api/scan-hero-graphics with /assets-manifest.json fallback (zero Firestore).
 */
export async function scanCodeHeroGraphics(): Promise<ScannedHeroGraphic[]> {
  // 1. Live server directory scan (dev & Node server)
  try {
    const res = await fetch("/api/scan-hero-graphics", {
      headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" },
      cache: "no-store",
    });
    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("application/json")) {
      const data = await res.json();
      if (data.success && Array.isArray(data.graphics)) {
        return data.graphics;
      }
    }
  } catch (err) {
    console.warn("Could not fetch /api/scan-hero-graphics:", err);
  }

  // 2. Static manifest fallback (Vercel / static hosting)
  try {
    const manifestRes = await fetch("/assets-manifest.json", {
      headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" },
      cache: "no-store",
    });
    const contentType = manifestRes.headers.get("content-type") || "";
    if (manifestRes.ok && contentType.includes("application/json")) {
      const data = await manifestRes.json();
      if (data.success && Array.isArray(data.graphics)) {
        return data.graphics;
      }
    }
  } catch (err) {
    console.warn("Could not fetch /assets-manifest.json:", err);
  }

  return [];
}

function buildGraphicObjectFromScan(
  item: ScannedHeroGraphic,
  targetLayer: "bg" | "fg" | "mid",
  index: number
): GraphicObject {
  const targetUrl = item.avatarUrl || item.assetPath;
  const gridX = 25 + ((index % 4) * 16);
  const gridY = 30 + (Math.floor(index / 4) * 18);
  const cleanLabel = item.name || item.avatarAlt || `Graphic ${index + 1}`;

  if (targetLayer === "bg") {
    return {
      id: item.id || `gfx_bg_${Date.now()}_${index}`,
      serialNumber: item.serialNumber || `SYM-BG-${String(index).padStart(2, "0")}`,
      assetPath: item.assetPath || targetUrl,
      avatarUrl: targetUrl,
      avatarAlt: cleanLabel,
      posX: Math.min(85, Math.max(15, gridX)),
      posY: Math.min(85, Math.max(20, gridY)),
      size: 320,
      rotation: 0,
      opacity: 0.25,
      transitionDirection: "fade",
      transitionSpeed: "smooth",
      transitionDelay: 0.1 + index * 0.05,
      hoverEffect: "none",
      disableIdleAnimation: false,
      shadow: false,
      border: false,
    };
  }

  if (targetLayer === "fg") {
    return {
      id: item.id || `gfx_fg_${Date.now()}_${index}`,
      serialNumber: item.serialNumber || `SYM-FG-${String(index).padStart(2, "0")}`,
      assetPath: item.assetPath || targetUrl,
      avatarUrl: targetUrl,
      avatarAlt: cleanLabel,
      posX: Math.min(85, Math.max(15, gridX)),
      posY: Math.min(85, Math.max(20, gridY)),
      size: 140,
      rotation: 0,
      opacity: 1,
      transitionDirection: "top",
      transitionSpeed: "snappy",
      transitionDelay: 0.1 + index * 0.05,
      hoverEffect: "none",
      disableIdleAnimation: false,
      shadow: false,
      border: false,
    };
  }

  // mid / avatar layer
  return {
    id: item.id || `gfx_mid_${Date.now()}_${index}`,
    serialNumber: item.serialNumber || `SYM-AV-${String(index).padStart(2, "0")}`,
    assetPath: item.assetPath || targetUrl,
    avatarUrl: targetUrl,
    avatarAlt: cleanLabel,
    posX: 35,
    posY: 5,
    size: 460,
    rotation: 0,
    opacity: 1,
    transitionDirection: "bottom",
    transitionSpeed: "spring",
    transitionDelay: 0.15,
    hoverEffect: "none",
    disableIdleAnimation: false,
    shadow: false,
    border: false,
    stickToBottom: true,
    deviceTarget: "both",
  };
}

function pruneStaleCodeGraphics(
  existing: GraphicObject[],
  validLayerUrls: Set<string>
): GraphicObject[] {
  if (validLayerUrls.size === 0) return existing;
  return existing.filter((g) => {
    const url = g.avatarUrl || g.assetPath || "";
    // Preserve uploaded/custom assets outside /assets/hero/, prune deleted /assets/hero/ files
    if (!url.startsWith("/assets/hero/")) return true;
    return validLayerUrls.has(url);
  });
}

/**
 * Scans all graphics/images in the repository code folders (/public/assets/hero/...)
 * and populates them into the hero layers (midLayer, bgLayer, fgLayer, backdrop) with unique serial numbers
 * so they can be visually positioned in Studio Hero and exported to JSON.
 */
export async function summonRepoGraphics(
  currentConfig: CustomHeroConfig
): Promise<{ config: CustomHeroConfig; count: number }> {
  const scannedItems = await scanCodeHeroGraphics();

  const validBgUrls = new Set(scannedItems.filter((i) => i.layer === "bg").map((i) => i.avatarUrl || i.assetPath));
  const validFgUrls = new Set(scannedItems.filter((i) => i.layer === "fg").map((i) => i.avatarUrl || i.assetPath));
  const validMidUrls = new Set(scannedItems.filter((i) => (i.layer || "mid") === "mid").map((i) => i.avatarUrl || i.assetPath));

  const nextMidGraphics: GraphicObject[] = pruneStaleCodeGraphics(
    [...(currentConfig.midLayer?.graphicObjects || [])],
    validMidUrls
  );
  const nextBgGraphics: GraphicObject[] = pruneStaleCodeGraphics(
    [...(currentConfig.bgLayer?.graphicObjects || [])],
    validBgUrls
  );
  const nextFgGraphics: GraphicObject[] = pruneStaleCodeGraphics(
    [...(currentConfig.fgLayer?.graphicObjects || [])],
    validFgUrls
  );
  let nextBackdrop: BackdropConfig = { ...(currentConfig.backdrop || DEFAULT_BACKDROP) };

  let summonedCount = 0;

  scannedItems.forEach((item) => {
    const targetUrl = item.avatarUrl || item.assetPath;
    const targetLayer = item.layer || "mid";

    if (targetLayer === "backdrop") {
      nextBackdrop = {
        isEnabled: true,
        imageUrl: targetUrl,
        opacity: nextBackdrop.opacity ?? 1,
      };
      summonedCount++;
    } else if (targetLayer === "bg") {
      const existsInBg = nextBgGraphics.some((g) => g.avatarUrl === targetUrl || g.assetPath === targetUrl);
      if (!existsInBg) {
        nextBgGraphics.push(buildGraphicObjectFromScan(item, "bg", nextBgGraphics.length));
      }
      summonedCount++;
    } else if (targetLayer === "fg") {
      const existsInFg = nextFgGraphics.some((g) => g.avatarUrl === targetUrl || g.assetPath === targetUrl);
      if (!existsInFg) {
        nextFgGraphics.push(buildGraphicObjectFromScan(item, "fg", nextFgGraphics.length));
      }
      summonedCount++;
    } else {
      // mid / avatar layer
      const existsInMid = nextMidGraphics.some((g) => g.avatarUrl === targetUrl || g.assetPath === targetUrl);
      const isMainAvatar = currentConfig.midLayer?.avatarUrl === targetUrl;
      if (!existsInMid && !isMainAvatar) {
        nextMidGraphics.push(buildGraphicObjectFromScan(item, "mid", nextMidGraphics.length));
      }
      summonedCount++;
    }
  });

  const nextConfig: CustomHeroConfig = {
    ...currentConfig,
    backdrop: nextBackdrop,
    midLayer: {
      ...currentConfig.midLayer,
      isEnabled: true,
      graphicObjects: nextMidGraphics,
      slideshowEnabled: nextMidGraphics.length > 0 ? true : currentConfig.midLayer?.slideshowEnabled,
    },
    bgLayer: {
      ...currentConfig.bgLayer,
      isEnabled: nextBgGraphics.length > 0 ? true : (currentConfig.bgLayer?.isEnabled ?? false),
      graphicObjects: nextBgGraphics,
    },
    fgLayer: {
      ...currentConfig.fgLayer,
      isEnabled: nextFgGraphics.length > 0 ? true : (currentConfig.fgLayer?.isEnabled ?? false),
      graphicObjects: nextFgGraphics,
    },
  };

  await saveHeroConfig(nextConfig);
  return { config: nextConfig, count: summonedCount };
}

/**
 * Summons graphics for a single specified layer step-by-step strictly from code
 */
export async function summonSingleLayerGraphics(
  currentConfig: CustomHeroConfig,
  targetLayerId: "backdrop" | "bg" | "mid" | "fg"
): Promise<{ config: CustomHeroConfig; count: number; layerLabel: string }> {
  const scannedItems = await scanCodeHeroGraphics();

  const layerItems = scannedItems.filter((item) => (item.layer || "mid") === targetLayerId);
  const validLayerUrls = new Set(layerItems.map((i) => i.avatarUrl || i.assetPath));
  const layerLabel =
    targetLayerId === "backdrop"
      ? "BACKDROP"
      : targetLayerId === "bg"
      ? "BACKGROUND"
      : targetLayerId === "fg"
      ? "FOREGROUND"
      : "AVATAR";

  const nextConfig = { ...currentConfig };
  const summonedCount = layerItems.length;

  if (targetLayerId === "backdrop") {
    let nextBackdrop = { ...(currentConfig.backdrop || DEFAULT_BACKDROP) };
    layerItems.forEach((item) => {
      const targetUrl = item.avatarUrl || item.assetPath;
      nextBackdrop = {
        isEnabled: true,
        imageUrl: targetUrl,
        opacity: nextBackdrop.opacity ?? 1,
      };
    });
    nextConfig.backdrop = nextBackdrop;
  } else if (targetLayerId === "bg") {
    const nextBgGraphics = pruneStaleCodeGraphics(
      [...(currentConfig.bgLayer?.graphicObjects || [])],
      validLayerUrls
    );
    layerItems.forEach((item) => {
      const targetUrl = item.avatarUrl || item.assetPath;
      const exists = nextBgGraphics.some((g) => g.avatarUrl === targetUrl || g.assetPath === targetUrl);
      if (!exists) {
        nextBgGraphics.push(buildGraphicObjectFromScan(item, "bg", nextBgGraphics.length));
      }
    });
    nextConfig.bgLayer = {
      ...currentConfig.bgLayer,
      isEnabled: nextBgGraphics.length > 0 ? true : (currentConfig.bgLayer?.isEnabled ?? false),
      graphicObjects: nextBgGraphics,
    };
  } else if (targetLayerId === "fg") {
    const nextFgGraphics = pruneStaleCodeGraphics(
      [...(currentConfig.fgLayer?.graphicObjects || [])],
      validLayerUrls
    );
    layerItems.forEach((item) => {
      const targetUrl = item.avatarUrl || item.assetPath;
      const exists = nextFgGraphics.some((g) => g.avatarUrl === targetUrl || g.assetPath === targetUrl);
      if (!exists) {
        nextFgGraphics.push(buildGraphicObjectFromScan(item, "fg", nextFgGraphics.length));
      }
    });
    nextConfig.fgLayer = {
      ...currentConfig.fgLayer,
      isEnabled: nextFgGraphics.length > 0 ? true : (currentConfig.fgLayer?.isEnabled ?? false),
      graphicObjects: nextFgGraphics,
    };
  } else {
    // mid / avatar
    const nextMidGraphics = pruneStaleCodeGraphics(
      [...(currentConfig.midLayer?.graphicObjects || [])],
      validLayerUrls
    );
    layerItems.forEach((item) => {
      const targetUrl = item.avatarUrl || item.assetPath;
      const exists = nextMidGraphics.some((g) => g.avatarUrl === targetUrl || g.assetPath === targetUrl);
      const isMain = currentConfig.midLayer?.avatarUrl === targetUrl;
      if (!exists && !isMain) {
        nextMidGraphics.push(buildGraphicObjectFromScan(item, "mid", nextMidGraphics.length));
      }
    });
    nextConfig.midLayer = {
      ...currentConfig.midLayer,
      isEnabled: true,
      graphicObjects: nextMidGraphics,
      slideshowEnabled: nextMidGraphics.length > 0 ? true : currentConfig.midLayer?.slideshowEnabled,
    };
  }

  await saveHeroConfig(nextConfig);
  return { config: nextConfig, count: summonedCount, layerLabel };
}

/**
 * Summons all layers one-by-one step by step in order:
 * Step 1: Backdrop -> Step 2: Background -> Step 3: Avatar (Mid) -> Step 4: Foreground
 */
export async function summonRepoGraphicsStepByStep(
  currentConfig: CustomHeroConfig,
  onStepProgress?: (stepName: string, layerCount: number) => void
): Promise<{ config: CustomHeroConfig; totalCount: number; summary: Record<string, number> }> {
  const steps: ("backdrop" | "bg" | "mid" | "fg")[] = ["backdrop", "bg", "mid", "fg"];
  let workingConfig = { ...currentConfig };
  let totalCount = 0;
  const summary: Record<string, number> = {};

  for (const layerId of steps) {
    const res = await summonSingleLayerGraphics(workingConfig, layerId);
    workingConfig = res.config;
    totalCount += res.count;
    summary[res.layerLabel] = res.count;
    if (onStepProgress) {
      onStepProgress(res.layerLabel, res.count);
    }
  }

  return { config: workingConfig, totalCount, summary };
}
