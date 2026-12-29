/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Visual-center alignment math for hero graphics and text objects.
 *
 * Unlike pivot centering (posX = 50%), this measures the actual visible
 * bounding box — accounting for transparent padding inside PNG/WebP images,
 * CSS rotation around center or bottom-center, and rendered text glyphs —
 * so the object sits optically equidistant from the left and right edges of
 * the screen on any viewport width.
 */

import type { CSSProperties } from "react";

export interface NormalizedBounds {
  minX: number; // 0..1 fraction of image natural width
  minY: number; // 0..1 fraction of image natural height
  maxX: number; // 0..1 fraction of image natural width
  maxY: number; // 0..1 fraction of image natural height
}

const FULL_BOUNDS: NormalizedBounds = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
const boundsCache = new Map<string, NormalizedBounds>();

/**
 * Scans an image's alpha channel on an offscreen canvas to find its tight
 * non-transparent content bounding box (normalized to 0..1).
 * Results are cached by src URL. Falls back safely to full bounds on error/CORS.
 */
export function measureImageVisibleBounds(src?: string): Promise<NormalizedBounds> {
  if (!src) return Promise.resolve(FULL_BOUNDS);
  const cached = boundsCache.get(src);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve(FULL_BOUNDS);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";

    img.onload = () => {
      try {
        const nw = img.naturalWidth;
        const nh = img.naturalHeight;
        if (!nw || !nh) {
          resolve(FULL_BOUNDS);
          return;
        }

        // Downsample large assets so scanning stays instantaneous (< 5ms).
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(nw, nh));
        const cw = Math.max(1, Math.round(nw * scale));
        const ch = Math.max(1, Math.round(nh * scale));

        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(FULL_BOUNDS);
          return;
        }

        ctx.drawImage(img, 0, 0, cw, ch);
        const { data } = ctx.getImageData(0, 0, cw, ch);

        const alphaThreshold = 18;
        let minX = cw;
        let minY = ch;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < ch; y++) {
          const rowOffset = y * cw * 4;
          for (let x = 0; x < cw; x++) {
            const alpha = data[rowOffset + x * 4 + 3];
            if (alpha > alphaThreshold) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX < minX || maxY < minY) {
          boundsCache.set(src, FULL_BOUNDS);
          resolve(FULL_BOUNDS);
          return;
        }

        const bounds: NormalizedBounds = {
          minX: minX / cw,
          minY: minY / ch,
          maxX: (maxX + 1) / cw,
          maxY: (maxY + 1) / ch,
        };
        boundsCache.set(src, bounds);
        resolve(bounds);
      } catch {
        // Canvas tainted by CORS or unsupported format: use full DOM box
        resolve(FULL_BOUNDS);
      }
    };

    img.onerror = () => resolve(FULL_BOUNDS);
    img.src = src;
  });
}

/**
 * Given an unrotated image's rendered size (width x height), its tight visible
 * bounds, rotation angle (degrees), and vertical transform origin, computes the
 * horizontal pixel shift to ADD to `translateX(-50%)` so the visible pixels are
 * optically centered relative to the anchor X coordinate.
 */
export function computeRotatedImageShiftPx(
  renderedWidth: number,
  renderedHeight: number,
  bounds: NormalizedBounds,
  rotationDeg: number,
  isStickToBottom: boolean
): number {
  if (renderedWidth <= 0 || renderedHeight <= 0) return 0;

  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const originX = renderedWidth / 2;
  const originY = isStickToBottom ? renderedHeight : renderedHeight / 2;

  const x0 = bounds.minX * renderedWidth - originX;
  const x1 = bounds.maxX * renderedWidth - originX;
  const y0 = bounds.minY * renderedHeight - originY;
  const y1 = bounds.maxY * renderedHeight - originY;

  const cornersX = [
    x0 * cos - y0 * sin,
    x1 * cos - y0 * sin,
    x1 * cos - y1 * sin,
    x0 * cos - y1 * sin,
  ];

  const visualLeft = Math.min(...cornersX);
  const visualRight = Math.max(...cornersX);
  const visualCenterFromOrigin = (visualLeft + visualRight) / 2;

  // Negate to pull the visual center back onto the anchor line (50% of screen).
  return Math.round(-visualCenterFromOrigin * 10) / 10;
}

/**
 * Synchronous visual center measurement using an image's cached alpha bounds
 * when available, or full element bounds otherwise.
 */
export function getCachedImageBounds(src?: string): NormalizedBounds | null {
  if (!src) return null;
  return boundsCache.get(src) || null;
}

/**
 * Computes the adaptive CSS horizontal positioning style for an object.
 * When `visualCenterX` is active, it locks `left: 50%` and compensates with
 * `visualCenterOffsetPx`, keeping the object visually balanced from both edges
 * of the viewport across all screen widths.
 */
export function buildObjectPositionStyle(params: {
  posX: number;
  posY: number;
  rotation: number;
  stickToBottom: boolean;
  bottomOffsetPx: number;
  visualCenterX?: boolean;
  visualCenterOffsetPx?: number;
  zIndex: number;
}): CSSProperties {
  const {
    posX,
    posY,
    rotation,
    stickToBottom,
    bottomOffsetPx,
    visualCenterX,
    visualCenterOffsetPx = 0,
    zIndex,
  } = params;

  const translateX =
    visualCenterX && Math.abs(visualCenterOffsetPx) > 0.2
      ? `calc(-50% + ${visualCenterOffsetPx}px)`
      : "-50%";

  if (stickToBottom) {
    return {
      left: visualCenterX ? "50%" : `${posX}%`,
      bottom: `${bottomOffsetPx}px`,
      top: "auto",
      transform: `translateX(${translateX}) rotate(${rotation}deg)`,
      transformOrigin: "bottom center",
      zIndex,
    };
  }

  const distFromBottomPct = Math.round((100 - posY) * 100) / 100;

  return {
    left: visualCenterX ? "50%" : `${posX}%`,
    bottom: `calc(${distFromBottomPct} * var(--hero-vh, 1dvh))`,
    top: "auto",
    transform: `translate(${translateX}, 50%) rotate(${rotation}deg)`,
    transformOrigin: "center",
    zIndex,
  };
}
