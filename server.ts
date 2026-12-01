import express from "express";
import fs from "fs";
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

// ============================================================================
// GitHub Repository Artifacts & Specimens Endpoints (/src/Artifacts/)
// Zero Firestore dependency — reads & writes JSON + media directly in repo.
// ============================================================================
const repoArtifactsDir = path.resolve(__dirname, "src", "Artifacts");
const artifactUploadsDir = path.resolve(__dirname, "public", "uploads", "artifacts");

const sanitizeRepoSlug = (val: string, fallback = "item") => {
  const cleaned = String(val || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
};

const persistArtifactImageIfDataUrl = (
  imageInput: string,
  subFolder: string,
  prefix: string
): string => {
  if (!imageInput || typeof imageInput !== "string") return imageInput;
  if (!imageInput.startsWith("data:image/")) return imageInput;

  const matches = imageInput.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) return imageInput;

  const mime = matches[1];
  let ext = "webp";
  if (mime.includes("png")) ext = "png";
  else if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
  else if (mime.includes("svg")) ext = "svg";

  const buffer = Buffer.from(matches[2], "base64");
  const safeSub = sanitizeRepoSlug(subFolder, "general");
  const targetDir = path.join(artifactUploadsDir, safeSub);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const filename = `${sanitizeRepoSlug(prefix, "img")}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
  fs.writeFileSync(path.join(targetDir, filename), buffer);

  // Mirror into dist/uploads/artifacts if dist exists
  try {
    const distDir = path.resolve(__dirname, "dist", "uploads", "artifacts", safeSub);
    if (fs.existsSync(path.resolve(__dirname, "dist"))) {
      fs.mkdirSync(distDir, { recursive: true });
      fs.writeFileSync(path.join(distDir, filename), buffer);
    }
  } catch {}

  return `/uploads/artifacts/${safeSub}/${filename}`;
};

const findArtifactFolderOnDisk = (idOrArtifactId: string): string | null => {
  if (!fs.existsSync(repoArtifactsDir) || !idOrArtifactId) return null;
  const target = idOrArtifactId.toLowerCase();
  const entries = fs.readdirSync(repoArtifactsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const folderPath = path.join(repoArtifactsDir, entry.name);
    const jsonPath = path.join(folderPath, "artifact.json");
    if (entry.name.toLowerCase() === target || `art_${entry.name}`.toLowerCase() === target) {
      return entry.name;
    }
    if (fs.existsSync(jsonPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
        if (
          String(parsed.id || "").toLowerCase() === target ||
          String(parsed.artifactId || "").toLowerCase() === target
        ) {
          return entry.name;
        }
      } catch {}
    }
  }
  return null;
};

app.get("/api/repo-artifacts", (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    if (!fs.existsSync(repoArtifactsDir)) {
      return res.json({ success: false, authoritative: false, artifacts: [], specimens: [] });
    }

    const artifacts: any[] = [];
    const specimens: any[] = [];
    const artFolders = fs.readdirSync(repoArtifactsDir, { withFileTypes: true });

    for (const artEntry of artFolders) {
      if (!artEntry.isDirectory() || artEntry.name.startsWith("_")) continue;
      const artFolder = artEntry.name;
      const artDir = path.join(repoArtifactsDir, artFolder);
      const artJsonPath = path.join(artDir, "artifact.json");
      if (!fs.existsSync(artJsonPath)) continue;

      let artData: any = {};
      try {
        artData = JSON.parse(fs.readFileSync(artJsonPath, "utf-8"));
      } catch {
        continue;
      }

      const artifactId = artData.id || `art_${artFolder.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
      const specimenIds: string[] = Array.isArray(artData.specimenIds) ? [...artData.specimenIds] : [];

      const subEntries = fs.readdirSync(artDir, { withFileTypes: true });
      for (const specEntry of subEntries) {
        if (!specEntry.isDirectory() || specEntry.name.startsWith("_")) continue;
        const specFolder = specEntry.name;
        const specDir = path.join(artDir, specFolder);
        const specFiles = fs.readdirSync(specDir).filter((f) => f.toLowerCase().endsWith(".json"));
        for (const specFile of specFiles) {
          try {
            const specData = JSON.parse(fs.readFileSync(path.join(specDir, specFile), "utf-8"));
            const specId = specData.id || `spec_${artFolder}_${specFolder.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
            if (!specimenIds.includes(specId)) {
              specimenIds.push(specId);
            }
            specimens.push({
              ...specData,
              id: specId,
              parentArtifactId: specData.parentArtifactId || artifactId,
              _repoArtifactFolder: artFolder,
              _repoSpecimenFolder: specFolder,
            });
          } catch {}
        }
      }

      artifacts.push({
        ...artData,
        id: artifactId,
        specimenIds,
        _repoFolder: artFolder,
      });
    }

    return res.json({ success: true, authoritative: true, artifacts, specimens });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Failed to read repo artifacts" });
  }
});

app.post("/api/repo-artifacts/save-artifact", (req, res) => {
  try {
    const incoming = req.body?.artifact || req.body;
    if (!incoming || typeof incoming !== "object") {
      return res.status(400).json({ error: "Missing artifact payload" });
    }

    if (!fs.existsSync(repoArtifactsDir)) {
      fs.mkdirSync(repoArtifactsDir, { recursive: true });
    }

    const existingFolder =
      findArtifactFolderOnDisk(incoming.id) ||
      findArtifactFolderOnDisk(incoming.artifactId);
    const artFolder =
      existingFolder ||
      sanitizeRepoSlug(incoming.name || incoming.artifactId || incoming.id, `artifact-${Date.now()}`);
    const artDir = path.join(repoArtifactsDir, artFolder);
    if (!fs.existsSync(artDir)) {
      fs.mkdirSync(artDir, { recursive: true });
    }

    const artJsonPath = path.join(artDir, "artifact.json");
    let existingJson: any = {};
    if (fs.existsSync(artJsonPath)) {
      try {
        existingJson = JSON.parse(fs.readFileSync(artJsonPath, "utf-8"));
      } catch {}
    }

    const hasIncomingGraphic = typeof incoming.graphic === "string" && incoming.graphic.trim().length > 0;
    const graphicUrl = hasIncomingGraphic
      ? persistArtifactImageIfDataUrl(incoming.graphic.trim(), artFolder, "central_graphic")
      : existingJson.graphic;

    const imagesArr = Array.isArray(incoming.images)
      ? incoming.images
          .filter((img: any) => typeof img === "string" && img.trim().length > 0)
          .map((img: string, idx: number) =>
            persistArtifactImageIfDataUrl(img, artFolder, `graphic_${idx}`)
          )
      : existingJson.images;

    const normalizedImages = (() => {
      const list = Array.isArray(imagesArr) ? [...imagesArr] : [];
      if (hasIncomingGraphic && graphicUrl) {
        if (list.length === 0) return [graphicUrl];
        if (existingJson.graphic && list[0] === existingJson.graphic && graphicUrl !== existingJson.graphic) {
          list[0] = graphicUrl;
        }
      }
      return list.length > 0 ? list : graphicUrl ? [graphicUrl] : existingJson.images || [];
    })();

    const { specimens: _omit, _repoFolder: _omitRepo, ...cleanIncoming } = incoming;
    const mergedJson: any = {
      ...existingJson,
      ...cleanIncoming,
      graphic: graphicUrl || existingJson.graphic || "",
      thumbnailImage: graphicUrl || existingJson.thumbnailImage || "",
      images: normalizedImages,
      updatedAt: Date.now(),
    };

    if (graphicUrl && !graphicUrl.startsWith("/") && !graphicUrl.startsWith("http") && !graphicUrl.startsWith("data:")) {
      mergedJson.previewGraphic = graphicUrl;
    } else if (hasIncomingGraphic) {
      delete mergedJson.previewGraphic;
    }

    fs.writeFileSync(artJsonPath, JSON.stringify(mergedJson, null, 2), "utf-8");
    return res.json({ success: true, folder: artFolder, artifact: { ...mergedJson, _repoFolder: artFolder } });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save artifact to repo" });
  }
});

const handleDeleteArtifactReq = (req: express.Request, res: express.Response) => {
  try {
    const artifactId = String(req.body?.artifactId || req.query?.artifactId || "").trim();
    if (!artifactId) return res.status(400).json({ error: "Missing artifactId" });

    const artFolder = findArtifactFolderOnDisk(artifactId);
    if (artFolder) {
      const artDir = path.join(repoArtifactsDir, artFolder);
      if (fs.existsSync(artDir)) {
        fs.rmSync(artDir, { recursive: true, force: true });
      }
    }
    return res.json({ success: true, deletedFolder: artFolder });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to delete artifact from repo" });
  }
};

app.post("/api/repo-artifacts/delete-artifact", handleDeleteArtifactReq);
app.delete("/api/repo-artifacts/delete-artifact", handleDeleteArtifactReq);

app.post("/api/repo-artifacts/save-specimen", (req, res) => {
  try {
    const incoming = req.body?.specimen || req.body;
    if (!incoming || typeof incoming !== "object") {
      return res.status(400).json({ error: "Missing specimen payload" });
    }

    const parentId = incoming.parentArtifactId || "";
    const artFolder =
      findArtifactFolderOnDisk(parentId) ||
      findArtifactFolderOnDisk(incoming.artifactName || "") ||
      sanitizeRepoSlug(parentId || "unassigned", "unassigned");

    const artDir = path.join(repoArtifactsDir, artFolder);
    if (!fs.existsSync(artDir)) {
      fs.mkdirSync(artDir, { recursive: true });
    }

    // Locate existing specimen folder by specimen.id, sku, or medium slug
    let specFolder: string | null = null;
    const subEntries = fs.readdirSync(artDir, { withFileTypes: true });
    for (const sub of subEntries) {
      if (!sub.isDirectory() || sub.name.startsWith("_")) continue;
      const candidatePath = path.join(artDir, sub.name);
      const jsonFiles = fs.readdirSync(candidatePath).filter((f) => f.toLowerCase().endsWith(".json"));
      for (const jf of jsonFiles) {
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(candidatePath, jf), "utf-8"));
          if (
            (incoming.id && parsed.id === incoming.id) ||
            (incoming.sku && parsed.sku && parsed.sku.toLowerCase() === incoming.sku.toLowerCase())
          ) {
            specFolder = sub.name;
            break;
          }
        } catch {}
      }
      if (specFolder) break;
    }

    if (!specFolder) {
      specFolder = sanitizeRepoSlug(incoming.medium || incoming.id || `specimen-${Date.now()}`);
    }

    const specDir = path.join(artDir, specFolder);
    if (!fs.existsSync(specDir)) {
      fs.mkdirSync(specDir, { recursive: true });
    }

    const existingJsonFiles = fs.readdirSync(specDir).filter((f) => f.toLowerCase().endsWith(".json"));
    const targetJsonFile = existingJsonFiles[0] || "specimen.json";
    const targetJsonPath = path.join(specDir, targetJsonFile);

    let existingSpec: any = {};
    if (fs.existsSync(targetJsonPath)) {
      try {
        existingSpec = JSON.parse(fs.readFileSync(targetJsonPath, "utf-8"));
      } catch {}
    }

    const savedImages = Array.isArray(incoming.images)
      ? incoming.images.map((img: string, idx: number) =>
          persistArtifactImageIfDataUrl(img, `${artFolder}/${specFolder}`, `img_${idx}`)
        )
      : existingSpec.images || [];

    const { _repoArtifactFolder: _o1, _repoSpecimenFolder: _o2, ...cleanSpec } = incoming;
    const mergedSpec = {
      ...existingSpec,
      ...cleanSpec,
      images: savedImages,
      updatedAt: Date.now(),
    };

    fs.writeFileSync(targetJsonPath, JSON.stringify(mergedSpec, null, 2), "utf-8");
    return res.json({
      success: true,
      specimen: {
        ...mergedSpec,
        _repoArtifactFolder: artFolder,
        _repoSpecimenFolder: specFolder,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save specimen to repo" });
  }
});

const handleDeleteSpecimenReq = (req: express.Request, res: express.Response) => {
  try {
    const specimenId = String(req.body?.specimenId || req.query?.specimenId || "").trim();
    if (!specimenId) return res.status(400).json({ error: "Missing specimenId" });

    if (fs.existsSync(repoArtifactsDir)) {
      const artFolders = fs.readdirSync(repoArtifactsDir, { withFileTypes: true });
      for (const artEntry of artFolders) {
        if (!artEntry.isDirectory() || artEntry.name.startsWith("_")) continue;
        const artDir = path.join(repoArtifactsDir, artEntry.name);
        const subEntries = fs.readdirSync(artDir, { withFileTypes: true });
        for (const subEntry of subEntries) {
          if (!subEntry.isDirectory() || subEntry.name.startsWith("_")) continue;
          const specDir = path.join(artDir, subEntry.name);
          const jsonFiles = fs.readdirSync(specDir).filter((f) => f.toLowerCase().endsWith(".json"));
          for (const jf of jsonFiles) {
            try {
              const parsed = JSON.parse(fs.readFileSync(path.join(specDir, jf), "utf-8"));
              if (parsed.id === specimenId) {
                fs.rmSync(specDir, { recursive: true, force: true });
                return res.json({ success: true, deletedSpecimenId: specimenId });
              }
            } catch {}
          }
        }
      }
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to delete specimen from repo" });
  }
};

app.post("/api/repo-artifacts/delete-specimen", handleDeleteSpecimenReq);
app.delete("/api/repo-artifacts/delete-specimen", handleDeleteSpecimenReq);

// Return JSON 404 for unknown /api routes rather than falling through to SPA HTML
app.use("/api", (_req, res) => {
  return res.status(404).json({ error: "API route not found" });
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
