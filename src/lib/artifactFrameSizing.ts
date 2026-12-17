import { useCallback, useEffect, useState } from "react";

export type ArtifactOrientation = "vertical" | "horizontal" | "square";

export interface ImageDimensions {
  width: number;
  height: number;
  ratio: number;
  orientation: ArtifactOrientation;
}

export interface ComputedFrameSize {
  width: number;
  height: number;
  orientation: ArtifactOrientation;
  aspectRatio: string;
}

export const DEFAULT_ARTIFACT_DIMENSIONS: ImageDimensions = {
  width: 3,
  height: 4,
  ratio: 0.75,
  orientation: "vertical",
};

const VERTICAL_THRESHOLD = 0.92;
const HORIZONTAL_THRESHOLD = 1.08;

export function classifyOrientation(ratio: number): ArtifactOrientation {
  if (!Number.isFinite(ratio) || ratio <= 0) return "vertical";
  if (ratio < VERTICAL_THRESHOLD) return "vertical";
  if (ratio > HORIZONTAL_THRESHOLD) return "horizontal";
  return "square";
}

export function createImageDimensions(width: number, height: number): ImageDimensions {
  if (!width || !height || width <= 0 || height <= 0) {
    return DEFAULT_ARTIFACT_DIMENSIONS;
  }
  const ratio = width / height;
  return {
    width,
    height,
    ratio,
    orientation: classifyOrientation(ratio),
  };
}

// Module-level cache so resolved natural dimensions persist across view switches & re-renders
const dimensionCache = new Map<string, ImageDimensions>();
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function getCachedImageDimensions(url?: string | null): ImageDimensions | undefined {
  if (!url) return undefined;
  return dimensionCache.get(url);
}

export function recordImageDimensions(
  url: string | undefined | null,
  naturalWidth: number,
  naturalHeight: number
): boolean {
  if (!url || !naturalWidth || !naturalHeight || naturalWidth <= 0 || naturalHeight <= 0) {
    return false;
  }
  const existing = dimensionCache.get(url);
  if (existing && existing.width === naturalWidth && existing.height === naturalHeight) {
    return false;
  }
  dimensionCache.set(url, createImageDimensions(naturalWidth, naturalHeight));
  notifyListeners();
  return true;
}

/**
 * Preloads natural image dimensions for a list of URLs and returns a getter + direct onLoad handler.
 * Cached dimensions resolve synchronously with zero layout flash across re-renders.
 */
export function useImageDimensions(urls: Array<string | undefined | null>) {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setVersion((v) => v + 1);
    listeners.add(handleUpdate);
    return () => {
      listeners.delete(handleUpdate);
    };
  }, []);

  const urlKey = urls.filter(Boolean).join("|");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const unique = Array.from(new Set(urls.filter((u): u is string => Boolean(u))));
    const pending: HTMLImageElement[] = [];

    unique.forEach((url) => {
      if (dimensionCache.has(url)) return;
      const img = new window.Image();
      img.referrerPolicy = "no-referrer";
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          recordImageDimensions(url, img.naturalWidth, img.naturalHeight);
        }
      };
      img.src = url;
      if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
        recordImageDimensions(url, img.naturalWidth, img.naturalHeight);
      } else {
        pending.push(img);
      }
    });

    return () => {
      pending.forEach((img) => {
        img.onload = null;
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey]);

  const getDimensions = useCallback((url?: string | null): ImageDimensions => {
    return getCachedImageDimensions(url) || DEFAULT_ARTIFACT_DIMENSIONS;
  }, []);

  const hasDimensions = useCallback((url?: string | null): boolean => {
    return Boolean(url && dimensionCache.has(url));
  }, []);

  const handleImageLoad = useCallback(
    (url: string | undefined | null) => (e: React.SyntheticEvent<HTMLImageElement>) => {
      const target = e.currentTarget;
      if (target.naturalWidth > 0 && target.naturalHeight > 0) {
        recordImageDimensions(url, target.naturalWidth, target.naturalHeight);
      }
    },
    []
  );

  return { getDimensions, hasDimensions, handleImageLoad, resolvedCount: dimensionCache.size };
}

/**
 * Computes one optimal visual size per orientation (vertical, horizontal, square)
 * while strictly preserving the image's exact natural aspect ratio so the frame
 * boundary wraps flush around the artwork with zero white banners and zero cropping.
 *
 * Vertical and horizontal tiers are calibrated to equal perceived visual area (~1:1)
 * so portrait artifacts no longer dwarf landscape artifacts side-by-side.
 */
export function getExhibitionFrameSize(
  dims: ImageDimensions,
  viewportWidth: number
): ComputedFrameSize {
  const { width: natW, height: natH, ratio, orientation } = dims;
  const aspectRatio = `${natW} / ${natH}`;

  // Mobile (< 768px)
  if (viewportWidth < 768) {
    const safeMaxW = Math.max(200, viewportWidth - 48);
    const targetHorizontalW = Math.min(344, Math.round(viewportWidth * 0.86), safeMaxW);
    const targetVerticalH = Math.min(308, Math.round(viewportWidth * 0.77));
    const targetSquareH = Math.min(264, Math.round(viewportWidth * 0.66));

    let w: number;
    let h: number;

    if (orientation === "vertical") {
      h = targetVerticalH;
      w = h * ratio;
      const maxVertW = Math.min(268, safeMaxW);
      if (w > maxVertW) {
        w = maxVertW;
        h = w / ratio;
      }
    } else if (orientation === "horizontal") {
      w = targetHorizontalW;
      h = w / ratio;
      const maxHorizH = 240;
      if (h > maxHorizH) {
        h = maxHorizH;
        w = h * ratio;
      }
    } else {
      h = targetSquareH;
      w = h * ratio;
    }

    if (w > safeMaxW) {
      w = safeMaxW;
      h = w / ratio;
    }

    return {
      width: Math.round(w),
      height: Math.round(h),
      orientation,
      aspectRatio,
    };
  }

  // Desktop tiers calibrated for ~1:1 perceived area between vertical & horizontal
  const tier =
    viewportWidth >= 1280
      ? {
          verticalH: 472,
          minVerticalW: 270,
          maxVerticalW: 405,
          horizontalW: 534,
          minHorizontalH: 235,
          maxHorizontalH: 365,
          squareH: 412,
        }
      : viewportWidth >= 1024
        ? {
            verticalH: 432,
            minVerticalW: 248,
            maxVerticalW: 370,
            horizontalW: 488,
            minHorizontalH: 215,
            maxHorizontalH: 332,
            squareH: 376,
          }
        : {
            verticalH: 384,
            minVerticalW: 222,
            maxVerticalW: 330,
            horizontalW: 434,
            minHorizontalH: 192,
            maxHorizontalH: 296,
            squareH: 335,
          };

  let w: number;
  let h: number;

  if (orientation === "vertical") {
    h = tier.verticalH;
    w = h * ratio;
    if (w > tier.maxVerticalW) {
      w = tier.maxVerticalW;
      h = w / ratio;
    } else if (w < tier.minVerticalW) {
      w = tier.minVerticalW;
      h = w / ratio;
      const softMaxH = tier.verticalH * 1.14;
      if (h > softMaxH) {
        h = softMaxH;
        w = h * ratio;
      }
    }
  } else if (orientation === "horizontal") {
    w = tier.horizontalW;
    h = w / ratio;
    if (h > tier.maxHorizontalH) {
      h = tier.maxHorizontalH;
      w = h * ratio;
    } else if (h < tier.minHorizontalH) {
      h = tier.minHorizontalH;
      w = h * ratio;
      const softMaxW = tier.horizontalW * 1.14;
      if (w > softMaxW) {
        w = softMaxW;
        h = w / ratio;
      }
    }
  } else {
    h = tier.squareH;
    w = h * ratio;
  }

  return {
    width: Math.round(w),
    height: Math.round(h),
    orientation,
    aspectRatio,
  };
}

/**
 * Returns a responsive inline style for the bordered artwork frame inside grid cards
 * so the border hugs the exact natural aspect ratio with zero white banners and
 * balances perceived size between vertical, horizontal, and square artworks.
 */
export function getGridCardFrameStyle(dims: ImageDimensions): {
  width: string;
  aspectRatio: string;
} {
  const { width, height, ratio, orientation } = dims;
  const targetHeightPx =
    orientation === "vertical" ? 268 : orientation === "horizontal" ? 216 : 236;

  return {
    width: `min(100%, ${Math.round(targetHeightPx * ratio)}px)`,
    aspectRatio: `${width} / ${height}`,
  };
}

/**
 * Computes orientation-balanced, equal-perceived-area dimensions for compact
 * horizontal mini-stack specimen & variant previews (mobile rails and grid cards).
 * Strictly preserves natural aspect ratios so frames wrap flush around artwork
 * without letterbox padding, while keeping horizontal previews compact relative to vertical ones.
 */
export function getMiniStackFrameSize(
  dims: ImageDimensions,
  density: "mobile" | "card" = "mobile"
): ComputedFrameSize {
  const { width: natW, height: natH, ratio, orientation } = dims;
  const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 0.75;
  const aspectRatio = `${natW} / ${natH}`;

  const config =
    density === "card"
      ? {
          verticalArea: 3600,
          squareArea: 3350,
          horizontalArea: 3000,
          maxW: 82,
          maxH: 74,
          minSide: 38,
        }
      : {
          verticalArea: 10200,
          squareArea: 9400,
          horizontalArea: 8600,
          maxW: 132,
          maxH: 120,
          minSide: 56,
        };

  const targetArea =
    orientation === "vertical"
      ? config.verticalArea
      : orientation === "horizontal"
        ? config.horizontalArea
        : config.squareArea;

  let h = Math.sqrt(targetArea / safeRatio);
  let w = h * safeRatio;

  if (w > config.maxW) {
    w = config.maxW;
    h = w / safeRatio;
  }
  if (h > config.maxH) {
    h = config.maxH;
    w = h * safeRatio;
  }
  if (Math.min(w, h) < config.minSide) {
    const bump = config.minSide / Math.min(w, h);
    w *= bump;
    h *= bump;
  }

  return {
    width: Math.round(w),
    height: Math.round(h),
    orientation,
    aspectRatio,
  };
}

