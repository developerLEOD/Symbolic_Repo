import express from "express";
import fs from "fs";
import path from "path";
import {
  createRepoArtifactsRouter,
  getGitHubSyncConfig,
  fetchGitHubFileJson,
  persistRepoFiles,
} from "./_repoBackend.js";

export function createVercelApiApp(): express.Express {
  const rootDir = process.cwd();
  const app = express();
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  // Normalize /api/index prefix if Vercel forwards rewritten destination path
  app.use((req, _res, next) => {
    if (req.url === "/api/index") {
      req.url = "/api";
    } else if (req.url.startsWith("/api/index/")) {
      req.url = `/api${req.url.slice("/api/index".length)}`;
    }
    next();
  });

  app.get(["/api/health", "/health"], (_req, res) => {
    return res.json({
      ok: true,
      vercel: Boolean(process.env.VERCEL),
      githubConfigured: Boolean(getGitHubSyncConfig()),
    });
  });

  const repoRouter = createRepoArtifactsRouter({ rootDir });

  // Mount repository artifacts/specimens/campaign router
  app.use("/api/repo-artifacts", repoRouter);
  app.use("/repo-artifacts", repoRouter);

  // Hero Config GET (prefers live GitHub file on Vercel when configured)
  app.get(["/api/hero-config", "/hero-config"], async (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      const ghCfg = getGitHubSyncConfig();
      if (process.env.VERCEL && ghCfg) {
        const remoteCfg = await fetchGitHubFileJson(ghCfg, "public/hero-config.json");
        if (remoteCfg && typeof remoteCfg === "object") {
          return res.json(remoteCfg);
        }
      }
      const publicPath = path.resolve(rootDir, "public", "hero-config.json");
      const distPath = path.resolve(rootDir, "dist", "hero-config.json");
      const filePath = fs.existsSync(publicPath) ? publicPath : fs.existsSync(distPath) ? distPath : null;
      if (filePath) {
        return res.setHeader("Content-Type", "application/json").send(fs.readFileSync(filePath, "utf-8"));
      }
      return res.status(404).json({ error: "hero-config.json not found" });
    } catch (err: any) {
      return res.status(500).json({ error: String(err?.message || "Failed to read hero config") });
    }
  });

  // Hero Config POST (persists to public/hero-config.json and commits to GitHub when configured)
  app.post(["/api/hero-config", "/hero-config"], async (req, res) => {
    try {
      const payload = req.body;
      if (!payload || typeof payload !== "object") {
        return res.status(400).json({ error: "Invalid hero config payload" });
      }
      const ghCfg = getGitHubSyncConfig();
      let existing: any = {};
      if (process.env.VERCEL && ghCfg) {
        existing = (await fetchGitHubFileJson(ghCfg, "public/hero-config.json")) || {};
      }
      const publicPath = path.resolve(rootDir, "public", "hero-config.json");
      if (Object.keys(existing).length === 0 && fs.existsSync(publicPath)) {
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

      const { storageTarget, githubConfigured } = await persistRepoFiles(
        rootDir,
        [{ relPath: "public/hero-config.json", buffer: Buffer.from(jsonString, "utf-8") }],
        "chore(hero): update hero-config.json"
      );

      res.setHeader("Cache-Control", "no-store");
      return res.json({ success: true, config: payloadWithTimestamp, storageTarget, githubConfigured });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: String(err?.message || "Failed to save hero config") });
    }
  });

  // Scan hero graphics manifest fallback on serverless
  app.get(["/api/scan-hero-graphics", "/scan-hero-graphics"], (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const manifestPath = path.resolve(rootDir, "public", "assets-manifest.json");
      const distManifestPath = path.resolve(rootDir, "dist", "assets-manifest.json");
      const fallbackPath = fs.existsSync(manifestPath)
        ? manifestPath
        : fs.existsSync(distManifestPath)
        ? distManifestPath
        : null;
      if (fallbackPath) {
        return res.setHeader("Content-Type", "application/json").send(fs.readFileSync(fallbackPath, "utf-8"));
      }
      return res.json({ success: true, count: 0, graphics: [] });
    } catch (err: any) {
      return res.status(500).json({ error: String(err?.message || "Failed to scan graphics") });
    }
  });

  // Upload hero graphic with GitHub persistence
  app.post(["/api/upload-hero-graphic", "/upload-hero-graphic"], async (req, res) => {
    try {
      const { dataUrl, filename, name } = req.body || {};
      if (!dataUrl || typeof dataUrl !== "string") {
        return res.status(400).json({ error: "Missing dataUrl" });
      }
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
      const cleanName = String(name || filename || "graphic")
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "_")
        .slice(0, 32);
      const uniqueFilename = `hero_${Date.now()}_${cleanName}.${ext}`;
      const relPath = `public/uploads/hero/${uniqueFilename}`;

      const { storageTarget, githubConfigured } = await persistRepoFiles(
        rootDir,
        [{ relPath, buffer }],
        `chore(hero): upload ${uniqueFilename}`
      );

      const url = process.env.VERCEL
        ? `/api/repo-artifacts/asset?p=${encodeURIComponent(relPath)}`
        : `/uploads/hero/${uniqueFilename}`;

      return res.json({
        success: true,
        url,
        filename: uniqueFilename,
        name: name || cleanName,
        storageTarget,
        githubConfigured,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: String(err?.message || "Hero graphic upload failed") });
    }
  });

  app.use((_req, res) => {
    return res.status(404).json({ error: "API route not found" });
  });

  return app;
}
