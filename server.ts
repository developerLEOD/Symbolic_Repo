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

import crypto from "crypto";
import fs from "fs";
import {
  getGitHubConfigStatus,
  verifyGitHubAccess,
  commitChangesToGitHub,
  syncWorkspaceToGitHub,
  collectLocalArtifactFolderUpserts,
  type GitHubCommitResult,
  type GitHubFileUpsert,
  type GitHubSyncProgress,
} from "./server/githubSync.ts";
import { requireOwnerAuth, verifyOwnerFromRequest } from "./server/ownerAuth.ts";

interface SyncJobState {
  id: string;
  createdAt: number;
  done: boolean;
  progress: GitHubSyncProgress;
  result?: GitHubCommitResult;
  promise: Promise<GitHubCommitResult>;
}

const syncJobs = new Map<string, SyncJobState>();
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pruneOldSyncJobs() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [id, job] of syncJobs.entries()) {
    if (job.done && job.createdAt < cutoff) {
      syncJobs.delete(id);
    }
  }
}

function tryWriteFile(targetPath: string, data: Buffer | string): boolean {
  try {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (Buffer.isBuffer(data)) {
      fs.writeFileSync(targetPath, data);
    } else {
      fs.writeFileSync(targetPath, data, "utf-8");
    }
    return true;
  } catch {
    return false;
  }
}

function tryRemoveDir(targetDir: string): boolean {
  try {
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// Ensure separate directory for uploaded hero graphics exists (safe on read-only hosts)
const heroUploadsDir = path.resolve(__dirname, "public", "uploads", "hero");
try {
  if (!fs.existsSync(heroUploadsDir)) {
    fs.mkdirSync(heroUploadsDir, { recursive: true });
  }
} catch {}

// Serve /uploads statically in all environments
app.use("/uploads", express.static(path.resolve(__dirname, "public", "uploads")));

// Safe GitHub Auto-Commit status endpoint (NEVER returns GITHUB_TOKEN)
app.get("/api/github-status", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  const wantsVerify = req.query.verify === "1" || req.query.verify === "true";
  const authCheck = await verifyOwnerFromRequest(req);

  if (wantsVerify) {
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ error: authCheck.error });
    }
    const result = await verifyGitHubAccess(__dirname);
    return res.json(result);
  }

  const status = getGitHubConfigStatus();
  if (!authCheck.ok) {
    return res.json({
      configured: status.configured,
      branch: status.branch,
    });
  }
  return res.json(status);
});

// One-click full sync of local Studio workspace files to GitHub in 1 single commit
// Uses async job handoff (HTTP 202) if uploads take longer than 2.5s so proxy timeouts never drop the push.
app.post("/api/github-sync-workspace", requireOwnerAuth, async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const status = getGitHubConfigStatus();
    if (!status.configured) {
      return res.status(400).json({
        success: false,
        error:
          status.configError ||
          `Missing required server env var(s): ${status.missing.join(", ")}`,
        github: {
          enabled: false,
          committed: false,
          branch: status.branch,
          error:
            status.configError ||
            `Missing required server env var(s): ${status.missing.join(", ")}`,
          timestamp: Date.now(),
        },
      });
    }

    pruneOldSyncJobs();

    // Reuse an already-running sync job if the user double-clicks
    let job: SyncJobState | undefined;
    for (const existing of syncJobs.values()) {
      if (!existing.done) {
        job = existing;
        break;
      }
    }

    if (!job) {
      const id = crypto.randomUUID();
      const createdJob: SyncJobState = {
        id,
        createdAt: Date.now(),
        done: false,
        progress: {
          phase: "scanning",
          completed: 0,
          total: 0,
          label: "Starting GitHub sync...",
        },
        promise: Promise.resolve({
          enabled: true,
          committed: false,
          timestamp: Date.now(),
        }),
      };

      createdJob.promise = syncWorkspaceToGitHub(__dirname, (p) => {
        createdJob.progress = p;
      })
        .then((github) => {
          createdJob.result = github;
          createdJob.done = true;
          createdJob.progress = {
            phase: github.committed || github.noChanges ? "done" : "error",
            completed: createdJob.progress.total,
            total: createdJob.progress.total,
            label: github.committed
              ? `Committed ${github.filesChanged ?? 0} change(s)`
              : github.noChanges
              ? "Already up to date"
              : github.error || "Sync failed",
          };
          return github;
        })
        .catch((err: any) => {
          const fallback: GitHubCommitResult = {
            enabled: true,
            committed: false,
            error: err?.message || "Workspace sync failed.",
            timestamp: Date.now(),
          };
          createdJob.result = fallback;
          createdJob.done = true;
          createdJob.progress = {
            phase: "error",
            completed: 0,
            total: 0,
            label: fallback.error || "Sync failed",
          };
          return fallback;
        });

      syncJobs.set(id, createdJob);
      job = createdJob;
    }

    // Fast path: if sync finishes quickly, return final JSON directly
    const raced = await Promise.race([
      job.promise.then((github) => ({ finished: true as const, github })),
      new Promise<{ finished: false }>((resolve) =>
        setTimeout(() => resolve({ finished: false }), 2500)
      ),
    ]);

    if (!raced.finished) {
      return res.status(202).json({
        pending: true,
        jobId: job.id,
        progress: job.progress,
      });
    }

    const github = raced.github;
    if (!github.committed && !github.noChanges) {
      return res.status(502).json({
        pending: false,
        success: false,
        error: github.error || "GitHub workspace sync failed.",
        github,
      });
    }
    return res.json({ pending: false, success: true, github });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Workspace sync failed" });
  }
});

// Poll live status of an in-flight workspace sync job
app.get("/api/github-sync-workspace/status", requireOwnerAuth, (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  const jobId = String(req.query.jobId || "").trim();
  if (!UUID_REGEX.test(jobId)) {
    return res.status(400).json({ error: "Invalid jobId." });
  }
  const job = syncJobs.get(jobId);
  if (!job) {
    return res.status(404).json({ error: "Sync job not found or expired." });
  }
  if (!job.done) {
    return res.json({
      pending: true,
      jobId: job.id,
      progress: job.progress,
    });
  }
  const github = job.result!;
  const ok = Boolean(github.committed || github.noChanges);
  return res.json({
    pending: false,
    success: ok,
    error: ok ? undefined : github.error || "GitHub workspace sync failed.",
    progress: job.progress,
    github,
  });
});

// Upload Hero Graphic to dedicated directory /public/uploads/hero (+ auto-commit to GitHub)
app.post("/api/upload-hero-graphic", requireOwnerAuth, async (req, res) => {
  try {
    const { dataUrl, filename, name } = req.body || {};
    if (!dataUrl || typeof dataUrl !== "string") {
      return res.status(400).json({ error: "Missing dataUrl" });
    }

    // Strict allowlisted raster image data URL parsing
    const matches = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!matches || matches.length !== 3) {
      return res.status(400).json({ error: "Invalid image format. Allowed: PNG, JPEG, WEBP." });
    }

    const mime = matches[1].toLowerCase();
    let ext = "webp";
    if (mime.includes("png")) ext = "png";
    else if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
    else if (mime.includes("webp")) ext = "webp";

    const buffer = Buffer.from(matches[2], "base64");
    if (buffer.length === 0 || buffer.length > 20 * 1024 * 1024) {
      return res.status(400).json({ error: "Image payload empty or exceeds 20MB limit." });
    }

    const cleanName =
      String(name || filename || "graphic")
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 32) || "graphic";
    const uniqueFilename = `hero_${Date.now()}_${cleanName}.${ext}`;
    const targetFilePath = path.resolve(heroUploadsDir, uniqueFilename);
    if (!targetFilePath.startsWith(heroUploadsDir + path.sep)) {
      return res.status(400).json({ error: "Invalid upload filename." });
    }

    const diskWritten = tryWriteFile(targetFilePath, buffer);

    // Sync to dist/uploads/hero if dist exists
    const distHeroDir = path.resolve(__dirname, "dist", "uploads", "hero");
    const distTargetPath = path.resolve(distHeroDir, uniqueFilename);
    if (distTargetPath.startsWith(distHeroDir + path.sep)) {
      tryWriteFile(distTargetPath, buffer);
    }

    const github = await commitChangesToGitHub({
      message: `chore(hero): upload graphic ${uniqueFilename}`,
      upserts: [
        {
          repoPath: `public/uploads/hero/${uniqueFilename}`,
          content: buffer,
        },
      ],
    });

    const fileUrl = `/uploads/hero/${uniqueFilename}`;
    return res.json({
      success: true,
      url: fileUrl,
      filename: uniqueFilename,
      name: name || cleanName,
      diskWritten,
      github,
    });
  } catch (err: any) {
    console.error("Upload error:", err?.message || err);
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

app.post("/api/hero-config", requireOwnerAuth, async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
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

    const jsonString = JSON.stringify(payloadWithTimestamp, null, 2) + "\n";

    // Save to public/hero-config.json (safe on read-only hosts)
    const diskWritten = tryWriteFile(publicPath, jsonString);

    // In production or if dist exists, sync to dist
    const distPath = path.resolve(__dirname, "dist", "hero-config.json");
    if (fs.existsSync(path.dirname(distPath))) {
      tryWriteFile(distPath, jsonString);
    }

    // Skip GitHub commit on rapid 400ms debounced drag auto-saves (?commit=0)
    // so dragging sliders doesn't flood GitHub or stall the commit queue.
    const skipCommit = req.query.commit === "0" || req.query.commit === "false";
    const github = skipCommit
      ? undefined
      : await commitChangesToGitHub({
          message: "chore(hero): update public/hero-config.json",
          upserts: [
            {
              repoPath: "public/hero-config.json",
              content: jsonString,
            },
          ],
          inspectRemoteTree: true,
        });

    res.setHeader("Cache-Control", "no-store");
    return res.json({
      success: true,
      config: payloadWithTimestamp,
      diskWritten,
      ...(github ? { github } : { draftSavedLocally: true }),
    });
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

app.post("/api/coming-soon-config", requireOwnerAuth, async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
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

    const jsonString = JSON.stringify(payloadWithTimestamp, null, 2) + "\n";
    const diskWritten = tryWriteFile(publicPath, jsonString);

    const distPath = path.resolve(__dirname, "dist", "coming-soon-config.json");
    if (fs.existsSync(path.dirname(distPath))) {
      tryWriteFile(distPath, jsonString);
    }

    const github = await commitChangesToGitHub({
      message: "chore(studio): update public/coming-soon-config.json",
      upserts: [
        {
          repoPath: "public/coming-soon-config.json",
          content: jsonString,
        },
      ],
    });

    res.setHeader("Cache-Control", "no-store");
    return res.json({ success: true, config: payloadWithTimestamp, diskWritten, github });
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
app.post("/api/artifacts-repo/artifact", requireOwnerAuth, async (req, res) => {
  try {
    const { folder, artifactJson, graphicDataUrl, graphicFilename } = req.body || {};
    if (!artifactJson || typeof artifactJson !== "object" || Array.isArray(artifactJson)) {
      return res.status(400).json({ error: "Missing artifactJson payload" });
    }

    const existingFolder = findExistingArtifactFolderById(artifactJson.id);
    const targetFolder =
      existingFolder ||
      sanitizeFolderSlug(folder || artifactJson.name || artifactJson.id, `artifact-${Date.now()}`);

    const targetDir = resolveSafeArtifactPath(targetFolder);
    if (!targetDir) {
      return res.status(400).json({ error: "Invalid artifact folder name" });
    }

    const payloadToWrite: Record<string, any> = { ...artifactJson };
    const upserts: GitHubFileUpsert[] = [];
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
          tryWriteFile(imgTarget, decoded.buffer);
          upserts.push({
            repoPath: `src/Artifacts/${targetFolder}/${savedGraphicFilename}`,
            content: decoded.buffer,
          });
          payloadToWrite.previewGraphic = savedGraphicFilename;
          graphicUrl = `/api/artifacts-media/${encodeURIComponent(targetFolder)}/${encodeURIComponent(savedGraphicFilename)}?t=${Date.now()}`;
        }
      }
    }

    const jsonTarget = resolveSafeArtifactPath(targetFolder, "artifact.json");
    if (!jsonTarget) {
      return res.status(400).json({ error: "Invalid artifact.json path" });
    }
    const jsonString = JSON.stringify(payloadToWrite, null, 2) + "\n";
    const diskWritten = tryWriteFile(jsonTarget, jsonString);

    // Include any existing local image files in this artifact folder so missing
    // thumbnails self-heal onto GitHub (unchanged blobs are skipped via SHA-1).
    const folderUpserts = collectLocalArtifactFolderUpserts(artifactsRootDir, targetFolder);
    const mergedUpserts: GitHubFileUpsert[] = [
      ...folderUpserts,
      ...upserts,
      {
        repoPath: `src/Artifacts/${targetFolder}/artifact.json`,
        content: jsonString,
      },
    ];

    const label = String(payloadToWrite.name || targetFolder).slice(0, 48);
    const github = await commitChangesToGitHub({
      message: `chore(artifacts): save ${label} (${targetFolder})`,
      upserts: mergedUpserts,
      inspectRemoteTree: true,
    });

    res.setHeader("Cache-Control", "no-store");
    return res.json({
      success: true,
      folder: targetFolder,
      jsonPath: `src/Artifacts/${targetFolder}/artifact.json`,
      savedGraphicFilename,
      graphicUrl,
      diskWritten,
      github,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save artifact.json" });
  }
});

// Delete an Artifact folder from /src/Artifacts/<folder>/ (+ GitHub branch)
app.delete("/api/artifacts-repo/artifact", requireOwnerAuth, async (req, res) => {
  try {
    const { id, folder } = req.body || {};
    const existingFolder = findExistingArtifactFolderById(id);
    const targetFolder = existingFolder || (folder ? sanitizeFolderSlug(folder, "") : "");
    if (!targetFolder) {
      return res.status(404).json({ error: "Artifact folder not found" });
    }
    const targetDir = resolveSafeArtifactPath(targetFolder);
    if (!targetDir) {
      return res.status(400).json({ error: "Invalid artifact folder name" });
    }

    const existedOnDisk = fs.existsSync(targetDir);
    const diskDeleted = existedOnDisk ? tryRemoveDir(targetDir) : false;

    const github = await commitChangesToGitHub({
      message: `chore(artifacts): delete artifact ${targetFolder}`,
      deletePrefixes: [`src/Artifacts/${targetFolder}`],
    });

    if (!existedOnDisk && !github.committed && !github.noChanges && !github.enabled) {
      return res.status(404).json({ error: "Artifact folder does not exist" });
    }

    return res.json({
      success: true,
      deletedFolder: targetFolder,
      diskDeleted,
      github,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to delete artifact folder" });
  }
});

// Save a single Specimen directly to /src/Artifacts/<artifact>/<specimen>/specimen.json (+ uploaded images)
app.post("/api/artifacts-repo/specimen", requireOwnerAuth, async (req, res) => {
  try {
    const { artifactId, artifactFolder, specimenFolder, specimenJson, imagesPayload } = req.body || {};
    if (!specimenJson || typeof specimenJson !== "object" || Array.isArray(specimenJson)) {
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

    const payloadToWrite: Record<string, any> = { ...specimenJson };
    const upserts: GitHubFileUpsert[] = [];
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
            tryWriteFile(imgPath, decoded.buffer);
            upserts.push({
              repoPath: `src/Artifacts/${resolvedArtFolder}/${resolvedSpecFolder}/${fname}`,
              content: decoded.buffer,
            });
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
    const jsonString = JSON.stringify(payloadToWrite, null, 2) + "\n";
    const diskWritten = tryWriteFile(jsonTarget, jsonString);

    // Also include existing local images in the specimen folder AND parent artifact's
    // artifact.json + cover image so nothing is ever left stranded locally
    // (unchanged files are skipped automatically via Git blob SHA-1).
    const folderUpserts = collectLocalArtifactFolderUpserts(
      artifactsRootDir,
      resolvedArtFolder,
      resolvedSpecFolder
    );
    const mergedUpserts: GitHubFileUpsert[] = [
      ...folderUpserts,
      ...upserts,
      {
        repoPath: `src/Artifacts/${resolvedArtFolder}/${resolvedSpecFolder}/specimen.json`,
        content: jsonString,
      },
    ];

    const github = await commitChangesToGitHub({
      message: `chore(specimens): save ${resolvedArtFolder}/${resolvedSpecFolder}`,
      upserts: mergedUpserts,
      inspectRemoteTree: true,
    });

    res.setHeader("Cache-Control", "no-store");
    return res.json({
      success: true,
      artifactFolder: resolvedArtFolder,
      specimenFolder: resolvedSpecFolder,
      jsonPath: `src/Artifacts/${resolvedArtFolder}/${resolvedSpecFolder}/specimen.json`,
      images: finalImageNames,
      imageUrls: savedUrls,
      diskWritten,
      github,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save specimen.json" });
  }
});

// Delete a Specimen folder from /src/Artifacts/<artifact>/<specimen>/ (+ GitHub branch)
app.delete("/api/artifacts-repo/specimen", requireOwnerAuth, async (req, res) => {
  try {
    const { id, artifactFolder, specimenFolder } = req.body || {};
    const existingLoc = findExistingSpecimenLocationById(id);
    const artF = existingLoc?.artifactFolder || (artifactFolder ? sanitizeFolderSlug(artifactFolder, "") : "");
    const specF = existingLoc?.specimenFolder || (specimenFolder ? sanitizeFolderSlug(specimenFolder, "") : "");
    if (!artF || !specF) {
      return res.status(404).json({ error: "Specimen folder not found" });
    }
    const targetDir = resolveSafeArtifactPath(artF, specF);
    if (!targetDir) {
      return res.status(400).json({ error: "Invalid specimen folder path" });
    }

    const existedOnDisk = fs.existsSync(targetDir);
    const diskDeleted = existedOnDisk ? tryRemoveDir(targetDir) : false;

    const github = await commitChangesToGitHub({
      message: `chore(specimens): delete ${artF}/${specF}`,
      deletePrefixes: [`src/Artifacts/${artF}/${specF}`],
    });

    if (!existedOnDisk && !github.committed && !github.noChanges && !github.enabled) {
      return res.status(404).json({ error: "Specimen folder does not exist" });
    }

    return res.json({
      success: true,
      deletedPath: `src/Artifacts/${artF}/${specF}`,
      diskDeleted,
      github,
    });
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
