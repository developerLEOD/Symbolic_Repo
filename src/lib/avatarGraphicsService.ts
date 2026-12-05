/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * SYMBOLIC MUSLIMS — Hero Graphics Upload & Asset Service
 * Zero-Firestore asset handler: uploads graphics directly to /public/uploads/hero/
 * and resolves static code repository assets.
 */

import { AvatarGraphic } from "../types";
import { compressDataUrl, processFileToCompressedDataUrl } from "./imageOptimization";
import { getSourceAppIdentifier } from "./heroService";
import { fetchWithOwnerAuth, recordGitHubSyncResult } from "./githubSyncClient";

export const AVATAR_GRAPHICS_COLLECTION = "avatar_graphics";
export const AVATAR_GRAPHICS_CACHE_KEY = "sym_avatar_graphics_catalog_v1";

export const DEFAULT_DATABASE_AVATARS: AvatarGraphic[] = [];

export function getCachedAvatarGraphics(): AvatarGraphic[] {
  return DEFAULT_DATABASE_AVATARS;
}

export function setCachedAvatarGraphics(_graphics: AvatarGraphic[]): void {
  // Handled via GitHub hero-config.json
}

export function subscribeAvatarGraphics(
  onUpdate: (graphics: AvatarGraphic[]) => void
): () => void {
  onUpdate(getCachedAvatarGraphics());
  return () => {};
}

export async function seedDefaultAvatarGraphics(): Promise<void> {
  // Zero-Firestore: Hero graphics are stored in /public/assets/hero and /public/hero-config.json
}

/**
 * Uploads an image file to the dedicated /public/uploads/hero/ directory on the server
 */
export async function uploadHeroGraphicFile(
  imageInput: File | string,
  name?: string
): Promise<{ url: string; name: string }> {
  let compressedDataUrl = "";
  let baseFilename = name || "hero_graphic";

  if (typeof imageInput === "string") {
    if (imageInput.startsWith("data:image/")) {
      compressedDataUrl = await compressDataUrl(imageInput, 1200, 0.85);
    } else {
      return { url: imageInput, name: baseFilename };
    }
  } else if (imageInput instanceof File) {
    baseFilename = imageInput.name.replace(/\.[^/.]+$/, "");
    compressedDataUrl = await processFileToCompressedDataUrl(imageInput, 1200, 0.85);
  }

  try {
    const res = await fetchWithOwnerAuth(
      "/api/upload-hero-graphic",
      {
        method: "POST",
        body: JSON.stringify({
          dataUrl: compressedDataUrl,
          filename: baseFilename,
          name: name || baseFilename,
        }),
      },
      { "Content-Type": "application/json" }
    );
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const data = await res.json();
      if (res.ok && data?.url) {
        if (data.github) {
          recordGitHubSyncResult(data.github, `upload ${data.filename || "hero graphic"}`);
        }
        return { url: data.url, name: data.name || baseFilename };
      }
      if (!res.ok) {
        recordGitHubSyncResult(
          { enabled: true, committed: false, error: data?.error || `Upload failed (HTTP ${res.status})` },
          "upload hero graphic"
        );
      }
    } else if (!res.ok) {
      recordGitHubSyncResult(
        {
          enabled: res.status === 413,
          committed: false,
          error:
            res.status === 413
              ? "Hero graphic exceeds the 4.5MB serverless upload limit. Use a smaller image."
              : `Hero upload failed (HTTP ${res.status}).`,
        },
        "upload hero graphic"
      );
    }
  } catch (err: any) {
    console.warn("Could not save to /api/upload-hero-graphic, falling back to dataUrl:", err);
    recordGitHubSyncResult(
      { enabled: true, committed: false, error: err?.message || "Network error uploading hero graphic." },
      "upload hero graphic"
    );
  }

  return { url: compressedDataUrl, name: baseFilename };
}

export async function addAvatarGraphicToDatabase(params: {
  name: string;
  imageInput: File | string;
  category?: string;
  tags?: string[];
  createdByEmail?: string;
}): Promise<AvatarGraphic> {
  const uploadResult = await uploadHeroGraphicFile(params.imageInput, params.name);
  const finalUrl = uploadResult.url;

  if (!finalUrl) {
    throw new Error("Invalid image format or image data");
  }

  const graphicId = `avg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const sourceApp = getSourceAppIdentifier();

  return {
    id: graphicId,
    name: params.name || uploadResult.name || "Custom Avatar Graphic",
    url: finalUrl,
    category: params.category || "custom",
    tags: params.tags || ["custom"],
    createdAt: Date.now(),
    createdBy: params.createdByEmail || "owner",
    sourceApp,
  };
}

export async function deleteAvatarGraphicFromDatabase(_graphicId: string): Promise<void> {
  // Zero-Firestore: graphics are managed directly in /public/hero-config.json
}
