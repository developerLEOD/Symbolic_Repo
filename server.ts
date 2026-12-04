import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Server-side Gemini client (lazily initialized if key is provided)
export const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

import fs from "fs";

// Ensure separate directory for uploaded hero graphics exists
const heroUploadsDir = path.resolve(__dirname, "public", "uploads", "hero");
if (!fs.existsSync(heroUploadsDir)) {
  fs.mkdirSync(heroUploadsDir, { recursive: true });
}

// Serve /uploads statically in all environments
app.use("/uploads", express.static(path.resolve(__dirname, "public", "uploads")));

// Upload Hero Graphic to dedicated directory /public/uploads/hero
app.post("/api/upload-hero-graphic", (req, res) => {
  try {
    const { dataUrl, filename, name } = req.body;
    if (!dataUrl || typeof dataUrl !== "string") {
      return res.status(400).json({ error: "Missing dataUrl" });
    }

    // Extract base64
    const matches = dataUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    let buffer: Buffer;
    let ext = "webp";

    if (matches && matches.length === 3) {
      const mime = matches[1];
      if (mime.includes("png")) ext = "png";
      else if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
      else if (mime.includes("webp")) ext = "webp";
      buffer = Buffer.from(matches[2], "base64");
    } else {
      buffer = Buffer.from(dataUrl, "base64");
    }

    const cleanName = (name || filename || "graphic")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_")
      .slice(0, 32);
    const uniqueFilename = `hero_${Date.now()}_${cleanName}.${ext}`;
    const targetFilePath = path.join(heroUploadsDir, uniqueFilename);

    fs.writeFileSync(targetFilePath, buffer);

    // Sync to dist/uploads/hero if dist exists
    const distHeroDir = path.resolve(__dirname, "dist", "uploads", "hero");
    try {
      if (!fs.existsSync(distHeroDir)) {
        fs.mkdirSync(distHeroDir, { recursive: true });
      }
      fs.writeFileSync(path.join(distHeroDir, uniqueFilename), buffer);
    } catch {}

    const fileUrl = `/uploads/hero/${uniqueFilename}`;
    return res.json({
      success: true,
      url: fileUrl,
      filename: uniqueFilename,
      name: name || cleanName,
    });
  } catch (err: any) {
    console.error("Upload error:", err);
    return res.status(500).json({ error: err?.message || "Upload failed" });
  }
});

// Scan all repository hero graphics (code assets) live from public/assets/hero
app.get("/api/scan-hero-graphics", (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const publicHeroDir = path.resolve(__dirname, "public", "assets", "hero");

    if (fs.existsSync(publicHeroDir)) {
      const graphics: any[] = [];
      const imageRegex = /\.(png|jpe?g|webp|svg)$/i;
      const scanDirectory = (
        dirPath: string,
        relativePrefix: string,
        layer: "mid" | "bg" | "fg" | "backdrop" | "auto",
        categoryPrefix: string
      ) => {
        if (!fs.existsSync(dirPath)) return;
        const entries = fs
          .readdirSync(dirPath, { withFileTypes: true })
          .sort((a, b) =>
            a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
          );
        let counter = 0;
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const subLayer =
              entry.name === "avatar"
                ? "mid"
                : entry.name === "background"
                ? "bg"
                : entry.name === "foreground"
                ? "fg"
                : entry.name === "backdrop"
                ? "backdrop"
                : layer;
            const prefix =
              entry.name === "avatar"
                ? "AV"
                : entry.name === "background"
                ? "BG"
                : entry.name === "foreground"
                ? "FG"
                : entry.name === "backdrop"
                ? "BD"
                : categoryPrefix;
            scanDirectory(
              path.join(dirPath, entry.name),
              `${relativePrefix}/${entry.name}`,
              subLayer,
              prefix
            );
          } else if (imageRegex.test(entry.name)) {
            // Only add files inside a known hero layer subfolder
            if (layer === "auto") continue;

            const ext = path.extname(entry.name);
            const rawName = path.basename(entry.name, ext);
            const cleanName = rawName.replace(/[^a-zA-Z0-9_-]/g, " ").trim() || rawName;
            const serialNum = `SYM-${categoryPrefix}-${String(counter).padStart(2, "0")}`;
            counter++;

            const assetPath = `${relativePrefix}/${entry.name}`;
            const safeSlug = rawName.toLowerCase().replace(/[^a-z0-9]/g, "") || `item${counter}`;

            graphics.push({
              id: `gfx_${categoryPrefix.toLowerCase()}_${counter}_${safeSlug}`,
              serialNumber: serialNum,
              name: cleanName,
              assetPath,
              avatarUrl: assetPath,
              avatarAlt: cleanName,
              layer,
            });
          }
        }
      };

      scanDirectory(publicHeroDir, "/assets/hero", "auto", "HERO");
      return res.json({ success: true, count: graphics.length, graphics });
    }

    // Fallback to pre-built manifest if public/assets/hero directory does not exist
    const manifestPath = path.resolve(__dirname, "public", "assets-manifest.json");
    const distManifestPath = path.resolve(__dirname, "dist", "assets-manifest.json");
    const fallbackPath = fs.existsSync(manifestPath)
      ? manifestPath
      : fs.existsSync(distManifestPath)
      ? distManifestPath
      : null;

    if (fallbackPath) {
      const manifest = fs.readFileSync(fallbackPath, "utf-8");
      return res.setHeader("Content-Type", "application/json").send(manifest);
    }

    return res.json({ success: true, count: 0, graphics: [] });
  } catch (err: any) {
    console.error("Scan graphics error:", err);
    return res.status(500).json({ error: err?.message || "Failed to scan graphics" });
  }
});

// Hero JSON Metadata Endpoints (Zero-Firestore, fully decoupled)
app.get("/api/hero-config", (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const publicPath = path.resolve(__dirname, "public", "hero-config.json");
    const distPath = path.resolve(__dirname, "dist", "hero-config.json");
    const filePath = fs.existsSync(publicPath) ? publicPath : (fs.existsSync(distPath) ? distPath : null);

    if (filePath && fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, "utf-8");
      return res.setHeader("Content-Type", "application/json").send(content);
    }
    return res.status(404).json({ error: "hero-config.json not found" });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to read hero config" });
  }
});

app.post("/api/hero-config", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ error: "Invalid hero config payload" });
    }

    const publicPath = path.resolve(__dirname, "public", "hero-config.json");
    let existing: any = {};
    if (fs.existsSync(publicPath)) {
      try {
        existing = JSON.parse(fs.readFileSync(publicPath, "utf-8"));
      } catch {}
    }

    const payloadWithTimestamp = {
      ...existing,
      ...payload,
      updatedAt: Date.now(),
    };

    const jsonString = JSON.stringify(payloadWithTimestamp, null, 2);

    // Save to public/hero-config.json
    fs.writeFileSync(publicPath, jsonString, "utf-8");

    // In production or if dist exists, sync to dist
    const distPath = path.resolve(__dirname, "dist", "hero-config.json");
    try {
      if (fs.existsSync(path.dirname(distPath))) {
        fs.writeFileSync(distPath, jsonString, "utf-8");
      }
    } catch {}

    res.setHeader("Cache-Control", "no-store");
    return res.json({ success: true, config: payloadWithTimestamp });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save hero config" });
  }
});

// Coming Soon Drop Campaign JSON Metadata Endpoints
app.get("/api/coming-soon-config", (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const publicPath = path.resolve(__dirname, "public", "coming-soon-config.json");
    const distPath = path.resolve(__dirname, "dist", "coming-soon-config.json");
    const filePath = fs.existsSync(publicPath) ? publicPath : (fs.existsSync(distPath) ? distPath : null);

    if (filePath && fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, "utf-8");
      return res.setHeader("Content-Type", "application/json").send(content);
    }
    return res.json({
      enabled: true,
      targetArtifactId: "art_sumud_02",
      bannerText: "",
      updatedAt: Date.now(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to read coming soon config" });
  }
});

app.post("/api/coming-soon-config", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ error: "Invalid coming soon config payload" });
    }

    const publicPath = path.resolve(__dirname, "public", "coming-soon-config.json");
    let existing: any = {};
    if (fs.existsSync(publicPath)) {
      try {
        existing = JSON.parse(fs.readFileSync(publicPath, "utf-8"));
      } catch {}
    }

    const payloadWithTimestamp = {
      enabled: typeof payload.enabled === "boolean" ? payload.enabled : (existing.enabled ?? true),
      targetArtifactId: typeof payload.targetArtifactId === "string" ? payload.targetArtifactId : (existing.targetArtifactId || "art_sumud_02"),
      bannerText: typeof payload.bannerText === "string" ? payload.bannerText : (existing.bannerText || ""),
      updatedAt: Date.now(),
    };

    const jsonString = JSON.stringify(payloadWithTimestamp, null, 2);
    fs.writeFileSync(publicPath, jsonString, "utf-8");

    const distPath = path.resolve(__dirname, "dist", "coming-soon-config.json");
    try {
      if (fs.existsSync(path.dirname(distPath))) {
        fs.writeFileSync(distPath, jsonString, "utf-8");
      }
    } catch {}

    res.setHeader("Cache-Control", "no-store");
    return res.json({ success: true, config: payloadWithTimestamp });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save coming soon config" });
  }
});

// Direct Per-Folder Artifacts & Specimens Repository Endpoints (/src/Artifacts)
// Zero override files, zero Firestore — every artifact & specimen owns its own folder + JSON + images.
const artifactsRootDir = path.resolve(__dirname, "src", "Artifacts");
const ARTIFACT_IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|svg)$/i;

function sanitizeFolderSlug(raw: string, fallback: string): string {
  const cleaned = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

function sanitizeImageFilename(raw: string, fallbackBase: string, ext: string): string {
  const baseOnly = path.basename(String(raw || ""), path.extname(String(raw || "")));
  const cleaned = baseOnly
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return `${cleaned || fallbackBase}.${ext}`;
}

function resolveSafeArtifactPath(...segments: string[]): string | null {
  const root = path.resolve(artifactsRootDir);
  const target = path.resolve(root, ...segments);
  if (target.startsWith(root + path.sep)) {
    return target;
  }
  return null;
}

function decodeImageDataUrl(dataUrl: string): { buffer: Buffer; ext: string } | null {
  const match = String(dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  let ext = "png";
  if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
  else if (mime.includes("webp")) ext = "webp";
  else if (mime.includes("svg")) ext = "svg";
  return { buffer: Buffer.from(match[2], "base64"), ext };
}

function findExistingArtifactFolderById(targetId?: string): string | null {
  if (!targetId || !fs.existsSync(artifactsRootDir)) return null;
  const entries = fs.readdirSync(artifactsRootDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const jsonPath = path.join(artifactsRootDir, entry.name, "artifact.json");
    if (!fs.existsSync(jsonPath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
      if (parsed?.id === targetId || parsed?.artifactId === targetId) {
        return entry.name;
      }
    } catch {}
  }
  return null;
}

function findExistingSpecimenLocationById(
  targetId?: string
): { artifactFolder: string; specimenFolder: string; jsonFile: string } | null {
  if (!targetId || !fs.existsSync(artifactsRootDir)) return null;
  const artEntries = fs.readdirSync(artifactsRootDir, { withFileTypes: true });
  for (const artEntry of artEntries) {
    if (!artEntry.isDirectory() || artEntry.name.startsWith("_")) continue;
    const artDir = path.join(artifactsRootDir, artEntry.name);
    const specEntries = fs.readdirSync(artDir, { withFileTypes: true });
    for (const specEntry of specEntries) {
      if (!specEntry.isDirectory() || specEntry.name.startsWith("_")) continue;
      const specDir = path.join(artDir, specEntry.name);
      const files = fs.readdirSync(specDir);
      const jsonFile =
        files.find((f) => f.toLowerCase() === "specimen.json") ||
        files.find((f) => f.toLowerCase().endsWith(".json"));
      if (!jsonFile) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(specDir, jsonFile), "utf-8"));
        if (parsed?.id === targetId) {
          return { artifactFolder: artEntry.name, specimenFolder: specEntry.name, jsonFile };
        }
      } catch {}
    }
  }
  return null;
}

// Serve live image files inside /src/Artifacts so newly saved Studio images render immediately
app.use(
  "/api/artifacts-media",
  (req, res, next) => {
    if (!ARTIFACT_IMAGE_EXT_REGEX.test(req.path)) {
      return res.status(403).end();
    }
    res.setHeader("Cache-Control", "no-cache");
    next();
  },
  express.static(artifactsRootDir)
);

// Live-scan every /src/Artifacts/<artifact>/artifact.json and its specimen folders
app.get("/api/artifacts-repo", (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    if (!fs.existsSync(artifactsRootDir)) {
      return res.json({ exists: false, artifacts: [], specimens: [] });
    }

    const artifacts: Array<{ folder: string; data: any; imageFiles: string[] }> = [];
    const specimens: Array<{
      artifactFolder: string;
      specimenFolder: string;
      data: any;
      imageFiles: string[];
    }> = [];

    const artEntries = fs
      .readdirSync(artifactsRootDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));

    for (const artEntry of artEntries) {
      if (!artEntry.isDirectory() || artEntry.name.startsWith("_")) continue;
      const artDir = path.join(artifactsRootDir, artEntry.name);
      const artJsonPath = path.join(artDir, "artifact.json");
      if (!fs.existsSync(artJsonPath)) continue;

      try {
        const data = JSON.parse(fs.readFileSync(artJsonPath, "utf-8"));
        const dirFiles = fs.readdirSync(artDir, { withFileTypes: true });
        const imageFiles = dirFiles
          .filter((f) => f.isFile() && ARTIFACT_IMAGE_EXT_REGEX.test(f.name))
          .map((f) => f.name)
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
        artifacts.push({ folder: artEntry.name, data, imageFiles });

        for (const sub of dirFiles) {
          if (!sub.isDirectory() || sub.name.startsWith("_")) continue;
          const specDir = path.join(artDir, sub.name);
          const specFiles = fs.readdirSync(specDir, { withFileTypes: true });
          const jsonFile =
            specFiles.find((f) => f.isFile() && f.name.toLowerCase() === "specimen.json") ||
            specFiles.find((f) => f.isFile() && f.name.toLowerCase().endsWith(".json"));
          if (!jsonFile) continue;

          try {
            const specData = JSON.parse(fs.readFileSync(path.join(specDir, jsonFile.name), "utf-8"));
            const specImageFiles = specFiles
              .filter((f) => f.isFile() && ARTIFACT_IMAGE_EXT_REGEX.test(f.name))
              .map((f) => f.name)
              .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
            specimens.push({
              artifactFolder: artEntry.name,
              specimenFolder: sub.name,
              data: specData,
              imageFiles: specImageFiles,
            });
          } catch {}
        }
      } catch {}
    }

    return res.json({ exists: true, artifacts, specimens });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to read /src/Artifacts" });
  }
});

// Save a single Artifact directly to /src/Artifacts/<folder>/artifact.json (+ graphic image if uploaded)
app.post("/api/artifacts-repo/artifact", (req, res) => {
  try {
    const { folder, artifactJson, graphicDataUrl, graphicFilename } = req.body || {};
    if (!artifactJson || typeof artifactJson !== "object") {
      return res.status(400).json({ error: "Missing artifactJson payload" });
    }

    if (!fs.existsSync(artifactsRootDir)) {
      fs.mkdirSync(artifactsRootDir, { recursive: true });
    }

    const existingFolder = findExistingArtifactFolderById(artifactJson.id);
    const targetFolder =
      existingFolder ||
      sanitizeFolderSlug(folder || artifactJson.name || artifactJson.id, `artifact-${Date.now()}`);

    const targetDir = resolveSafeArtifactPath(targetFolder);
    if (!targetDir) {
      return res.status(400).json({ error: "Invalid artifact folder name" });
    }
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const payloadToWrite: Record<string, any> = { ...artifactJson };
    let savedGraphicFilename: string | null = null;
    let graphicUrl: string | null = null;

    if (typeof graphicDataUrl === "string" && graphicDataUrl.startsWith("data:image/")) {
      const decoded = decodeImageDataUrl(graphicDataUrl);
      if (decoded) {
        savedGraphicFilename = sanitizeImageFilename(
          graphicFilename || "Thumbnail",
          "Thumbnail",
          decoded.ext
        );
        const imgTarget = resolveSafeArtifactPath(targetFolder, savedGraphicFilename);
        if (imgTarget) {
          fs.writeFileSync(imgTarget, decoded.buffer);
          payloadToWrite.previewGraphic = savedGraphicFilename;
          graphicUrl = `/api/artifacts-media/${encodeURIComponent(targetFolder)}/${encodeURIComponent(savedGraphicFilename)}?t=${Date.now()}`;
        }
      }
    }

    const jsonTarget = resolveSafeArtifactPath(targetFolder, "artifact.json");
    if (!jsonTarget) {
      return res.status(400).json({ error: "Invalid artifact.json path" });
    }
    fs.writeFileSync(jsonTarget, JSON.stringify(payloadToWrite, null, 2) + "\n", "utf-8");

    res.setHeader("Cache-Control", "no-store");
    return res.json({
      success: true,
      folder: targetFolder,
      jsonPath: `src/Artifacts/${targetFolder}/artifact.json`,
      savedGraphicFilename,
      graphicUrl,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save artifact.json" });
  }
});

// Delete an Artifact folder from /src/Artifacts/<folder>/
app.delete("/api/artifacts-repo/artifact", (req, res) => {
  try {
    const { id, folder } = req.body || {};
    const existingFolder = findExistingArtifactFolderById(id);
    const targetFolder = existingFolder || (folder ? sanitizeFolderSlug(folder, "") : "");
    if (!targetFolder) {
      return res.status(404).json({ error: "Artifact folder not found" });
    }
    const targetDir = resolveSafeArtifactPath(targetFolder);
    if (!targetDir || !fs.existsSync(targetDir)) {
      return res.status(404).json({ error: "Artifact folder does not exist" });
    }
    fs.rmSync(targetDir, { recursive: true, force: true });
    return res.json({ success: true, deletedFolder: targetFolder });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to delete artifact folder" });
  }
});

// Save a single Specimen directly to /src/Artifacts/<artifact>/<specimen>/specimen.json (+ uploaded images)
app.post("/api/artifacts-repo/specimen", (req, res) => {
  try {
    const { artifactId, artifactFolder, specimenFolder, specimenJson, imagesPayload } = req.body || {};
    if (!specimenJson || typeof specimenJson !== "object") {
      return res.status(400).json({ error: "Missing specimenJson payload" });
    }

    const existingLoc = findExistingSpecimenLocationById(specimenJson.id);
    const resolvedArtFolder =
      findExistingArtifactFolderById(artifactId) ||
      existingLoc?.artifactFolder ||
      sanitizeFolderSlug(artifactFolder || artifactId, `artifact-${Date.now()}`);

    const resolvedSpecFolder =
      (existingLoc && existingLoc.artifactFolder === resolvedArtFolder ? existingLoc.specimenFolder : null) ||
      sanitizeFolderSlug(specimenFolder || specimenJson.medium || specimenJson.id, `specimen-${Date.now()}`);

    const targetDir = resolveSafeArtifactPath(resolvedArtFolder, resolvedSpecFolder);
    if (!targetDir) {
      return res.status(400).json({ error: "Invalid specimen folder path" });
    }
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const payloadToWrite: Record<string, any> = { ...specimenJson };
    const finalImageNames: string[] = [];
    const savedUrls: string[] = [];
    const usedNames = new Set<string>();

    if (Array.isArray(imagesPayload) && imagesPayload.length > 0) {
      imagesPayload.forEach((entry: any, idx: number) => {
        const ref = typeof entry === "string" ? entry : entry?.ref;
        const hintName = typeof entry === "object" ? entry?.filename : undefined;
        if (!ref || typeof ref !== "string") return;

        if (ref.startsWith("data:image/")) {
          const decoded = decodeImageDataUrl(ref);
          if (!decoded) return;
          const fallbackBase = idx === 0 ? "preview" : `angle-${idx + 1}`;
          let fname = sanitizeImageFilename(hintName || fallbackBase, fallbackBase, decoded.ext);
          if (usedNames.has(fname.toLowerCase())) {
            fname = sanitizeImageFilename(`${fallbackBase}_${Date.now()}_${idx}`, fallbackBase, decoded.ext);
          }
          const imgPath = resolveSafeArtifactPath(resolvedArtFolder, resolvedSpecFolder, fname);
          if (imgPath) {
            fs.writeFileSync(imgPath, decoded.buffer);
            usedNames.add(fname.toLowerCase());
            finalImageNames.push(fname);
            savedUrls.push(
              `/api/artifacts-media/${encodeURIComponent(resolvedArtFolder)}/${encodeURIComponent(resolvedSpecFolder)}/${encodeURIComponent(fname)}?t=${Date.now()}`
            );
          }
        } else {
          // Existing filename in folder or external URL
          const cleanRef = ref.trim();
          if (!cleanRef || cleanRef === "/Logo_NoName.jpg") return;
          if (/^https?:\/\//i.test(cleanRef) || cleanRef.startsWith("/uploads/") || cleanRef.startsWith("/assets/hero/")) {
            finalImageNames.push(cleanRef);
            savedUrls.push(cleanRef);
          } else {
            const fname = path.basename(cleanRef.split("?")[0]);
            if (fname && !usedNames.has(fname.toLowerCase())) {
              usedNames.add(fname.toLowerCase());
              finalImageNames.push(fname);
              savedUrls.push(
                `/api/artifacts-media/${encodeURIComponent(resolvedArtFolder)}/${encodeURIComponent(resolvedSpecFolder)}/${encodeURIComponent(fname)}`
              );
            }
          }
        }
      });
    }

    if (finalImageNames.length > 0) {
      payloadToWrite.previewImage = finalImageNames[0];
      payloadToWrite.images = finalImageNames;
    }

    const jsonTarget = resolveSafeArtifactPath(resolvedArtFolder, resolvedSpecFolder, "specimen.json");
    if (!jsonTarget) {
      return res.status(400).json({ error: "Invalid specimen.json path" });
    }
    fs.writeFileSync(jsonTarget, JSON.stringify(payloadToWrite, null, 2) + "\n", "utf-8");

    res.setHeader("Cache-Control", "no-store");
    return res.json({
      success: true,
      artifactFolder: resolvedArtFolder,
      specimenFolder: resolvedSpecFolder,
      jsonPath: `src/Artifacts/${resolvedArtFolder}/${resolvedSpecFolder}/specimen.json`,
      images: finalImageNames,
      imageUrls: savedUrls,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save specimen.json" });
  }
});

// Delete a Specimen folder from /src/Artifacts/<artifact>/<specimen>/
app.delete("/api/artifacts-repo/specimen", (req, res) => {
  try {
    const { id, artifactFolder, specimenFolder } = req.body || {};
    const existingLoc = findExistingSpecimenLocationById(id);
    const artF = existingLoc?.artifactFolder || (artifactFolder ? sanitizeFolderSlug(artifactFolder, "") : "");
    const specF = existingLoc?.specimenFolder || (specimenFolder ? sanitizeFolderSlug(specimenFolder, "") : "");
    if (!artF || !specF) {
      return res.status(404).json({ error: "Specimen folder not found" });
    }
    const targetDir = resolveSafeArtifactPath(artF, specF);
    if (!targetDir || !fs.existsSync(targetDir)) {
      return res.status(404).json({ error: "Specimen folder does not exist" });
    }
    fs.rmSync(targetDir, { recursive: true, force: true });
    return res.json({ success: true, deletedPath: `src/Artifacts/${artF}/${specF}` });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to delete specimen folder" });
  }
});

// Vite Middleware integration for development
if (process.env.NODE_ENV !== "production") {
  const { createServer: createViteServer } = await import("vite");
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(path.resolve(__dirname, "dist")));
  app.get("*", (_req, res) => {
    res.sendFile(path.resolve(__dirname, "dist", "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
