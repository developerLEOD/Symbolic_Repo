import crypto from "crypto";
import fs from "fs";
import path from "path";
import express, { type Express } from "express";
import {
  getGitHubConfigStatus,
  verifyGitHubAccess,
  commitChangesToGitHub,
  syncWorkspaceToGitHub,
  collectLocalArtifactFolderUpserts,
  type GitHubCommitResult,
  type GitHubFileUpsert,
  type GitHubSyncProgress,
} from "./githubSync.js";
import { requireOwnerAuth, verifyOwnerFromRequest } from "./ownerAuth.js";

export interface CreateApiAppOptions {
  workspaceRoot: string;
  serverless?: boolean;
}

interface SyncJobState {
  id: string;
  createdAt: number;
  done: boolean;
  progress: GitHubSyncProgress;
  result?: GitHubCommitResult;
  promise: Promise<GitHubCommitResult>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARTIFACT_IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|svg|gif|avif)$/i;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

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

function decodeImageDataUrl(dataUrl: string): { buffer: Buffer; ext: string } | null {
  const match = String(dataUrl || "").match(
    /^data:(image\/(?:png|jpeg|jpg|webp|gif|avif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) return null;
  const mime = match[1].toLowerCase();
  let ext = "png";
  if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
  else if (mime.includes("webp")) ext = "webp";
  else if (mime.includes("gif")) ext = "gif";
  else if (mime.includes("avif")) ext = "avif";
  else if (mime.includes("svg")) ext = "svg";
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null;
  return { buffer, ext };
}

export function createApiApp(options: CreateApiAppOptions): Express {
  const workspaceRoot = path.resolve(options.workspaceRoot);
  const isServerless = Boolean(
    options.serverless ??
      (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY)
  );
  const runtimeMode: "serverless" | "local" = isServerless ? "serverless" : "local";

  const app = express();
  app.disable("x-powered-by");

  const jsonParser = express.json({ limit: "50mb" });
  const urlencodedParser = express.urlencoded({ extended: true, limit: "50mb" });
  app.use((req, res, next) => {
    if (req.body !== undefined) return next();
    return jsonParser(req, res, next);
  });
  app.use((req, res, next) => {
    if (req.body !== undefined) return next();
    return urlencodedParser(req, res, next);
  });

  const syncJobs = new Map<string, SyncJobState>();
  const pruneOldSyncJobs = () => {
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [id, job] of syncJobs.entries()) {
      if (job.done && job.createdAt < cutoff) {
        syncJobs.delete(id);
      }
    }
  };

  // Ensure separate directory for uploaded hero graphics exists on writable hosts
  const heroUploadsDir = path.resolve(workspaceRoot, "public", "uploads", "hero");
  if (!isServerless) {
    try {
      if (!fs.existsSync(heroUploadsDir)) {
        fs.mkdirSync(heroUploadsDir, { recursive: true });
      }
    } catch {}
    app.use("/uploads", express.static(path.resolve(workspaceRoot, "public", "uploads")));
  }

  const artifactsRootDir = path.resolve(workspaceRoot, "src", "Artifacts");

  const resolveSafeArtifactPath = (...segments: string[]): string | null => {
    const root = path.resolve(artifactsRootDir);
    const target = path.resolve(root, ...segments);
    if (target.startsWith(root + path.sep)) {
      return target;
    }
    return null;
  };

  const findExistingArtifactFolderById = (targetId?: string): string | null => {
    if (isServerless || !targetId || !fs.existsSync(artifactsRootDir)) return null;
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
  };

  const findExistingSpecimenLocationById = (
    targetId?: string
  ): { artifactFolder: string; specimenFolder: string; jsonFile: string } | null => {
    if (isServerless || !targetId || !fs.existsSync(artifactsRootDir)) return null;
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
  };

  // Safe GitHub Auto-Commit status endpoint (NEVER returns GITHUB_TOKEN)
  app.get("/api/github-status", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const wantsVerify = req.query.verify === "1" || req.query.verify === "true";
    const authCheck = await verifyOwnerFromRequest(req);

    if (wantsVerify) {
      if (!authCheck.ok) {
        return res.status(authCheck.status).json({ error: authCheck.error });
      }
      // On serverless hosts (Vercel), skip local filesystem diffing so missing
      // bundled src/Artifacts never shows false deletions.
      const result = await verifyGitHubAccess(isServerless ? undefined : workspaceRoot);
      return res.json({ ...result, runtimeMode });
    }

    const status = getGitHubConfigStatus();
    if (!authCheck.ok) {
      return res.json({
        configured: status.configured,
        branch: status.branch,
        runtimeMode,
      });
    }
    return res.json({ ...status, runtimeMode });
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

      if (isServerless) {
        return res.json({
          pending: false,
          success: true,
          github: {
            enabled: true,
            committed: false,
            noChanges: true,
            branch: status.branch,
            message:
              "Live serverless mode: every Studio save or delete already commits directly to GitHub and triggers a Vercel redeploy (~30–60s). No local workspace files need bulk syncing.",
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

        createdJob.promise = syncWorkspaceToGitHub(workspaceRoot, (p) => {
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
      if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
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

      let diskWritten = false;
      if (!isServerless) {
        diskWritten = tryWriteFile(targetFilePath, buffer);
        const distHeroDir = path.resolve(workspaceRoot, "dist", "uploads", "hero");
        const distTargetPath = path.resolve(distHeroDir, uniqueFilename);
        if (distTargetPath.startsWith(distHeroDir + path.sep)) {
          tryWriteFile(distTargetPath, buffer);
        }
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

      const publicHeroDir = path.resolve(workspaceRoot, "public", "assets", "hero");

      if (!isServerless && fs.existsSync(publicHeroDir)) {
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

      const manifestPath = path.resolve(workspaceRoot, "public", "assets-manifest.json");
      const distManifestPath = path.resolve(workspaceRoot, "dist", "assets-manifest.json");
      const fallbackPath = fs.existsSync(manifestPath)
        ? manifestPath
        : fs.existsSync(distManifestPath)
        ? distManifestPath
        : null;

      if (fallbackPath) {
        const manifest = fs.readFileSync(fallbackPath, "utf-8");
        return res.setHeader("Content-Type", "application/json").send(manifest);
      }

      // Let the client cleanly fall back to static /assets-manifest.json on CDN hosts like Vercel
      return res.status(404).json({ error: "assets-manifest.json served statically" });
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

      if (!isServerless) {
        const publicPath = path.resolve(workspaceRoot, "public", "hero-config.json");
        const distPath = path.resolve(workspaceRoot, "dist", "hero-config.json");
        const filePath = fs.existsSync(publicPath)
          ? publicPath
          : fs.existsSync(distPath)
          ? distPath
          : null;

        if (filePath && fs.existsSync(filePath)) {
          const content = fs.readFileSync(filePath, "utf-8");
          return res.setHeader("Content-Type", "application/json").send(content);
        }
      }
      // On serverless/CDN hosts, returning 404 lets client load static /hero-config.json from CDN
      return res.status(404).json({ error: "hero-config.json served statically" });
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

      const publicPath = path.resolve(workspaceRoot, "public", "hero-config.json");
      let existing: any = {};
      if (!isServerless && fs.existsSync(publicPath)) {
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

      let diskWritten = false;
      if (!isServerless) {
        diskWritten = tryWriteFile(publicPath, jsonString);
        const distPath = path.resolve(workspaceRoot, "dist", "hero-config.json");
        if (fs.existsSync(path.dirname(distPath))) {
          tryWriteFile(distPath, jsonString);
        }
      }

      // Skip GitHub commit on rapid 400ms debounced drag auto-saves (?commit=0)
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

      if (!isServerless) {
        const publicPath = path.resolve(workspaceRoot, "public", "coming-soon-config.json");
        const distPath = path.resolve(workspaceRoot, "dist", "coming-soon-config.json");
        const filePath = fs.existsSync(publicPath)
          ? publicPath
          : fs.existsSync(distPath)
          ? distPath
          : null;

        if (filePath && fs.existsSync(filePath)) {
          const content = fs.readFileSync(filePath, "utf-8");
          return res.setHeader("Content-Type", "application/json").send(content);
        }
      }
      // Return 404 when not on local disk so client uses static /coming-soon-config.json
      // instead of overwriting with a hardcoded Date.now() default.
      return res.status(404).json({ error: "coming-soon-config.json served statically" });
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

      const publicPath = path.resolve(workspaceRoot, "public", "coming-soon-config.json");
      let existing: any = {};
      if (!isServerless && fs.existsSync(publicPath)) {
        try {
          existing = JSON.parse(fs.readFileSync(publicPath, "utf-8"));
        } catch {}
      }

      const payloadWithTimestamp = {
        enabled: typeof payload.enabled === "boolean" ? payload.enabled : (existing.enabled ?? true),
        targetArtifactId:
          typeof payload.targetArtifactId === "string"
            ? payload.targetArtifactId
            : existing.targetArtifactId || "",
        bannerText:
          typeof payload.bannerText === "string" ? payload.bannerText : existing.bannerText || "",
        updatedAt: Date.now(),
      };

      const jsonString = JSON.stringify(payloadWithTimestamp, null, 2) + "\n";

      let diskWritten = false;
      if (!isServerless) {
        diskWritten = tryWriteFile(publicPath, jsonString);
        const distPath = path.resolve(workspaceRoot, "dist", "coming-soon-config.json");
        if (fs.existsSync(path.dirname(distPath))) {
          tryWriteFile(distPath, jsonString);
        }
      }

      const github = await commitChangesToGitHub({
        message: "chore(studio): update public/coming-soon-config.json",
        upserts: [
          {
            repoPath: "public/coming-soon-config.json",
            content: jsonString,
          },
        ],
        inspectRemoteTree: true,
      });

      res.setHeader("Cache-Control", "no-store");
      return res.json({ success: true, config: payloadWithTimestamp, diskWritten, github });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to save coming soon config" });
    }
  });

  // Serve live image files inside /src/Artifacts on writable local hosts
  app.use(
    "/api/artifacts-media",
    (req, res, next) => {
      if (isServerless) {
        return res.status(404).json({ error: "Artifacts media is bundled statically on serverless hosts." });
      }
      if (!ARTIFACT_IMAGE_EXT_REGEX.test(req.path)) {
        return res.status(403).end();
      }
      res.setHeader("Cache-Control", "no-cache");
      next();
    },
    express.static(artifactsRootDir)
  );

  // Live-scan every /src/Artifacts/<artifact>/artifact.json, its specimen folders, and dedicated variants/<variant>/ folders
  app.get("/api/artifacts-repo", (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");

      if (isServerless || !fs.existsSync(artifactsRootDir)) {
        return res.json({ exists: false, artifacts: [], specimens: [], variants: [] });
      }

      const artifacts: Array<{ folder: string; data: any; imageFiles: string[] }> = [];
      const specimens: Array<{
        artifactFolder: string;
        specimenFolder: string;
        data: any;
        imageFiles: string[];
      }> = [];
      const variants: Array<{
        artifactFolder: string;
        variantFolder: string;
        data: any;
        imageFiles: string[];
      }> = [];

      const artEntries = fs
        .readdirSync(artifactsRootDir, { withFileTypes: true })
        .sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
        );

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

            // Dedicated Variants folder: /src/Artifacts/<art>/variants/<varFolder>/
            if (sub.name.toLowerCase() === "variants") {
              const variantsRoot = path.join(artDir, sub.name);
              const varEntries = fs
                .readdirSync(variantsRoot, { withFileTypes: true })
                .sort((a, b) =>
                  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
                );

              for (const varSub of varEntries) {
                if (!varSub.isDirectory() || varSub.name.startsWith("_") || varSub.name.startsWith(".")) {
                  continue;
                }
                const varDir = path.join(variantsRoot, varSub.name);
                const varFiles = fs.readdirSync(varDir, { withFileTypes: true });
                const varJsonFile =
                  varFiles.find((f) => f.isFile() && f.name.toLowerCase() === "variant.json") ||
                  varFiles.find((f) => f.isFile() && f.name.toLowerCase().endsWith(".json"));
                if (!varJsonFile) continue;

                try {
                  const varData = JSON.parse(
                    fs.readFileSync(path.join(varDir, varJsonFile.name), "utf-8")
                  );
                  const varImageFiles: string[] = varFiles
                    .filter((f) => f.isFile() && ARTIFACT_IMAGE_EXT_REGEX.test(f.name))
                    .map((f) => f.name);

                  const previewsDir = path.join(varDir, "previews");
                  if (fs.existsSync(previewsDir) && fs.statSync(previewsDir).isDirectory()) {
                    const prevFiles = fs.readdirSync(previewsDir, { withFileTypes: true });
                    for (const pf of prevFiles) {
                      if (pf.isFile() && ARTIFACT_IMAGE_EXT_REGEX.test(pf.name)) {
                        varImageFiles.push(`previews/${pf.name}`);
                      }
                    }
                  }

                  varImageFiles.sort((a, b) =>
                    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
                  );

                  variants.push({
                    artifactFolder: artEntry.name,
                    variantFolder: varSub.name,
                    data: varData,
                    imageFiles: varImageFiles,
                  });
                } catch {}
              }
              continue;
            }

            // Specimen subfolder: /src/Artifacts/<art>/<specimen>/
            const specDir = path.join(artDir, sub.name);
            const specFiles = fs.readdirSync(specDir, { withFileTypes: true });
            const jsonFile =
              specFiles.find((f) => f.isFile() && f.name.toLowerCase() === "specimen.json") ||
              specFiles.find((f) => f.isFile() && f.name.toLowerCase().endsWith(".json"));
            if (!jsonFile) continue;

            try {
              const specData = JSON.parse(
                fs.readFileSync(path.join(specDir, jsonFile.name), "utf-8")
              );
              const specImageFiles = specFiles
                .filter((f) => f.isFile() && ARTIFACT_IMAGE_EXT_REGEX.test(f.name))
                .map((f) => f.name)
                .sort((a, b) =>
                  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
                );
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

      return res.json({ exists: true, artifacts, specimens, variants });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to read /src/Artifacts" });
    }
  });

  // Save a single Artifact directly to /src/Artifacts/<folder>/artifact.json (+ dedicated variants/<variant>/ subfolders)
  app.post("/api/artifacts-repo/artifact", requireOwnerAuth, async (req, res) => {
    try {
      const {
        folder,
        artifactJson,
        graphicDataUrl,
        graphicFilename,
        variantsPayload,
        removedVariantFolders,
        variantMediaUploads,
      } = req.body || {};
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

      // Keep artifact.json clean without inline variants array (stored inside variants/<variantFolder>/variant.json)
      const payloadToWrite: Record<string, any> = { ...artifactJson };
      delete payloadToWrite.variants;

      const upserts: GitHubFileUpsert[] = [];
      const deletePrefixes: string[] = [];
      let savedGraphicFilename: string | null = null;
      let graphicUrl: string | null = null;
      const variantMediaFilenames: Record<string, string> = {};
      const variantMediaUrls: Record<string, string> = {};
      const savedVariantFolders: string[] = [];
      const nowStamp = Date.now();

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
            const imgWritten = !isServerless && tryWriteFile(imgTarget, decoded.buffer);
            upserts.push({
              repoPath: `src/Artifacts/${targetFolder}/${savedGraphicFilename}`,
              content: decoded.buffer,
            });
            payloadToWrite.previewGraphic = savedGraphicFilename;
            if (imgWritten) {
              graphicUrl = `/api/artifacts-media/${encodeURIComponent(targetFolder)}/${encodeURIComponent(savedGraphicFilename)}?t=${nowStamp}`;
            }
          }
        }
      }

      // Process uploaded Variant thumbnails (variants/<varFolder>/thumbnail.<ext>) & previews (variants/<varFolder>/previews/<file>)
      if (Array.isArray(variantMediaUploads)) {
        for (let i = 0; i < variantMediaUploads.length; i++) {
          const item = variantMediaUploads[i];
          if (!item || typeof item.key !== "string" || typeof item.dataUrl !== "string") continue;
          if (!item.dataUrl.startsWith("data:image/")) continue;
          const decoded = decodeImageDataUrl(item.dataUrl);
          if (!decoded) continue;

          const varFolderSlug = sanitizeFolderSlug(
            item.variantFolder || item.variantId || `var-${i + 1}`,
            `var-${i + 1}`
          );
          const isPreview = item.kind === "specimen";
          const fname = sanitizeImageFilename(
            item.filenameHint || (isPreview ? `preview-${i + 1}` : "thumbnail"),
            isPreview ? `preview-${i + 1}` : "thumbnail",
            decoded.ext
          );

          const relPathInsideVariant = isPreview ? `previews/${fname}` : fname;
          const assetTarget = isPreview
            ? resolveSafeArtifactPath(targetFolder, "variants", varFolderSlug, "previews", fname)
            : resolveSafeArtifactPath(targetFolder, "variants", varFolderSlug, fname);
          if (!assetTarget) continue;

          const assetWritten = !isServerless && tryWriteFile(assetTarget, decoded.buffer);
          upserts.push({
            repoPath: `src/Artifacts/${targetFolder}/variants/${varFolderSlug}/${relPathInsideVariant}`,
            content: decoded.buffer,
          });
          variantMediaFilenames[item.key] = relPathInsideVariant;
          if (assetWritten) {
            const mediaSegs = relPathInsideVariant
              .split("/")
              .map((s) => encodeURIComponent(s))
              .join("/");
            variantMediaUrls[item.key] = `/api/artifacts-media/${encodeURIComponent(targetFolder)}/variants/${encodeURIComponent(varFolderSlug)}/${mediaSegs}?t=${nowStamp}`;
          }
        }
      }

      // Write dedicated variant.json inside /src/Artifacts/<targetFolder>/variants/<varFolder>/
      const activeVariantFolderSet = new Set<string>();
      if (Array.isArray(variantsPayload)) {
        const resolveToken = (val: unknown): unknown => {
          if (typeof val === "string" && val.startsWith("__VAR_UPLOAD__:")) {
            const key = val.slice("__VAR_UPLOAD__:".length);
            return variantMediaFilenames[key] || val;
          }
          return val;
        };

        for (let idx = 0; idx < variantsPayload.length; idx++) {
          const entry = variantsPayload[idx];
          const vRaw = entry?.variantJson || entry;
          if (!vRaw || typeof vRaw !== "object") continue;

          const varFolderSlug = sanitizeFolderSlug(
            entry?.folder || vRaw.code || vRaw.name || vRaw.id || `var-${idx + 1}`,
            `var-${idx + 1}`
          );
          activeVariantFolderSet.add(varFolderSlug);
          savedVariantFolders.push(varFolderSlug);

          const nextV: Record<string, any> = { ...vRaw };
          nextV.thumbnail = resolveToken(nextV.thumbnail);
          if (nextV.specimenImages && typeof nextV.specimenImages === "object") {
            const nextSpecImgs: Record<string, string[]> = {};
            for (const [specId, arr] of Object.entries(nextV.specimenImages)) {
              if (!Array.isArray(arr)) continue;
              const cleaned = arr
                .map((img) => resolveToken(img))
                .filter((img): img is string => typeof img === "string" && img.length > 0);
              if (cleaned.length > 0) {
                nextSpecImgs[specId] = cleaned;
              }
            }
            nextV.specimenImages = nextSpecImgs;
          }

          const varJsonTarget = resolveSafeArtifactPath(
            targetFolder,
            "variants",
            varFolderSlug,
            "variant.json"
          );
          if (!varJsonTarget) continue;

          const varJsonString = JSON.stringify(nextV, null, 2) + "\n";
          if (!isServerless) {
            tryWriteFile(varJsonTarget, varJsonString);
          }
          upserts.push({
            repoPath: `src/Artifacts/${targetFolder}/variants/${varFolderSlug}/variant.json`,
            content: varJsonString,
          });
        }
      }

      // Clean up any stale or removed variant folders on local disk & GitHub
      const staleFolderSet = new Set<string>();
      if (Array.isArray(removedVariantFolders)) {
        for (const rf of removedVariantFolders) {
          const cleanRf = sanitizeFolderSlug(rf, "");
          if (cleanRf && !activeVariantFolderSet.has(cleanRf)) {
            staleFolderSet.add(cleanRf);
          }
        }
      }

      if (!isServerless) {
        const localVariantsDir = resolveSafeArtifactPath(targetFolder, "variants");
        if (localVariantsDir && fs.existsSync(localVariantsDir)) {
          try {
            for (const sub of fs.readdirSync(localVariantsDir, { withFileTypes: true })) {
              if (!sub.isDirectory() || sub.name.startsWith("_") || sub.name.startsWith(".")) continue;
              if (!activeVariantFolderSet.has(sub.name)) {
                staleFolderSet.add(sub.name);
              }
            }
          } catch {}
        }
      }

      for (const staleVar of staleFolderSet) {
        const staleDir = resolveSafeArtifactPath(targetFolder, "variants", staleVar);
        if (staleDir && !isServerless && fs.existsSync(staleDir)) {
          tryRemoveDir(staleDir);
        }
        deletePrefixes.push(`src/Artifacts/${targetFolder}/variants/${staleVar}`);
      }

      const jsonTarget = resolveSafeArtifactPath(targetFolder, "artifact.json");
      if (!jsonTarget) {
        return res.status(400).json({ error: "Invalid artifact.json path" });
      }
      const jsonString = JSON.stringify(payloadToWrite, null, 2) + "\n";
      const diskWritten = !isServerless && tryWriteFile(jsonTarget, jsonString);

      const folderUpserts = isServerless
        ? []
        : collectLocalArtifactFolderUpserts(artifactsRootDir, targetFolder);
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
        ...(deletePrefixes.length > 0 ? { deletePrefixes } : {}),
        inspectRemoteTree: true,
      });

      res.setHeader("Cache-Control", "no-store");
      return res.json({
        success: true,
        folder: targetFolder,
        jsonPath: `src/Artifacts/${targetFolder}/artifact.json`,
        savedGraphicFilename,
        graphicUrl,
        savedVariantFolders,
        variantMediaFilenames,
        variantMediaUrls,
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

      const existedOnDisk = !isServerless && fs.existsSync(targetDir);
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
      const { artifactId, artifactFolder, specimenFolder, specimenJson, imagesPayload } =
        req.body || {};
      if (!specimenJson || typeof specimenJson !== "object" || Array.isArray(specimenJson)) {
        return res.status(400).json({ error: "Missing specimenJson payload" });
      }

      const existingLoc = findExistingSpecimenLocationById(specimenJson.id);
      const resolvedArtFolder =
        findExistingArtifactFolderById(artifactId) ||
        existingLoc?.artifactFolder ||
        sanitizeFolderSlug(artifactFolder || artifactId, `artifact-${Date.now()}`);

      const resolvedSpecFolder =
        (existingLoc && existingLoc.artifactFolder === resolvedArtFolder
          ? existingLoc.specimenFolder
          : null) ||
        sanitizeFolderSlug(
          specimenFolder || specimenJson.medium || specimenJson.id,
          `specimen-${Date.now()}`
        );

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
              fname = sanitizeImageFilename(
                `${fallbackBase}_${Date.now()}_${idx}`,
                fallbackBase,
                decoded.ext
              );
            }
            const imgPath = resolveSafeArtifactPath(resolvedArtFolder, resolvedSpecFolder, fname);
            if (imgPath) {
              const imgWritten = !isServerless && tryWriteFile(imgPath, decoded.buffer);
              upserts.push({
                repoPath: `src/Artifacts/${resolvedArtFolder}/${resolvedSpecFolder}/${fname}`,
                content: decoded.buffer,
              });
              usedNames.add(fname.toLowerCase());
              finalImageNames.push(fname);
              if (imgWritten) {
                savedUrls.push(
                  `/api/artifacts-media/${encodeURIComponent(resolvedArtFolder)}/${encodeURIComponent(resolvedSpecFolder)}/${encodeURIComponent(fname)}?t=${Date.now()}`
                );
              }
            }
          } else {
            const cleanRef = ref.trim();
            if (!cleanRef || cleanRef === "/Logo_NoName.jpg") return;
            if (
              /^https?:\/\//i.test(cleanRef) ||
              cleanRef.startsWith("/uploads/") ||
              cleanRef.startsWith("/assets/hero/")
            ) {
              finalImageNames.push(cleanRef);
              if (!isServerless) savedUrls.push(cleanRef);
            } else {
              const fname = path.basename(cleanRef.split("?")[0]);
              if (fname && !usedNames.has(fname.toLowerCase())) {
                usedNames.add(fname.toLowerCase());
                finalImageNames.push(fname);
                if (!isServerless) {
                  savedUrls.push(
                    `/api/artifacts-media/${encodeURIComponent(resolvedArtFolder)}/${encodeURIComponent(resolvedSpecFolder)}/${encodeURIComponent(fname)}`
                  );
                }
              }
            }
          }
        });
      }

      if (finalImageNames.length > 0) {
        payloadToWrite.previewImage = finalImageNames[0];
        payloadToWrite.images = finalImageNames;
      }

      const jsonTarget = resolveSafeArtifactPath(
        resolvedArtFolder,
        resolvedSpecFolder,
        "specimen.json"
      );
      if (!jsonTarget) {
        return res.status(400).json({ error: "Invalid specimen.json path" });
      }
      const jsonString = JSON.stringify(payloadToWrite, null, 2) + "\n";
      const diskWritten = !isServerless && tryWriteFile(jsonTarget, jsonString);

      const folderUpserts = isServerless
        ? []
        : collectLocalArtifactFolderUpserts(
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
        // On serverless hosts, omit /api/artifacts-media URLs so client keeps working bundled/dataURL previews until redeploy
        imageUrls: isServerless ? [] : savedUrls,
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
      const artF =
        existingLoc?.artifactFolder || (artifactFolder ? sanitizeFolderSlug(artifactFolder, "") : "");
      const specF =
        existingLoc?.specimenFolder || (specimenFolder ? sanitizeFolderSlug(specimenFolder, "") : "");
      if (!artF || !specF) {
        return res.status(404).json({ error: "Specimen folder not found" });
      }
      const targetDir = resolveSafeArtifactPath(artF, specF);
      if (!targetDir) {
        return res.status(400).json({ error: "Invalid specimen folder path" });
      }

      const existedOnDisk = !isServerless && fs.existsSync(targetDir);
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

  // Agent Discoverability endpoints (never fall back to SPA HTML)
  app.get("/llms.txt", (_req, res, next) => {
    const publicPath = path.resolve(workspaceRoot, "public", "llms.txt");
    const distPath = path.resolve(workspaceRoot, "dist", "llms.txt");
    const targetPath = fs.existsSync(publicPath)
      ? publicPath
      : fs.existsSync(distPath)
      ? distPath
      : null;
    if (!targetPath) return next();
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(fs.readFileSync(targetPath, "utf-8"));
  });

  app.get("/.well-known/ard.json", (_req, res, next) => {
    const publicPath = path.resolve(workspaceRoot, "public", ".well-known", "ard.json");
    const distPath = path.resolve(workspaceRoot, "dist", ".well-known", "ard.json");
    const targetPath = fs.existsSync(publicPath)
      ? publicPath
      : fs.existsSync(distPath)
      ? distPath
      : null;
    if (!targetPath) return next();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(fs.readFileSync(targetPath, "utf-8"));
  });

  // Ensure unknown /api/* paths always return JSON instead of HTML
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  return app;
}
