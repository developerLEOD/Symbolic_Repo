import express from "express";
import fs from "fs";
import path from "path";

export interface RepoBackendOptions {
  rootDir?: string;
  onRepoMutated?: (relPaths: string[]) => void;
}

export function isReadOnlyFsError(err: any): boolean {
  const code = String(err?.code || "").toUpperCase();
  if (code === "EROFS" || code === "EACCES" || code === "EPERM") return true;
  if (code === "ENOENT" && Boolean(process.env.VERCEL)) return true;
  return false;
}

export async function persistRepoFiles(
  rootDir: string,
  files: Array<{ relPath: string; buffer: Buffer }>,
  _commitMsg?: string
): Promise<{ storageTarget: string }> {
  if (process.env.VERCEL) {
    const e: any = new Error(
      "This live site is a read-only build. Save JSON changes from your development workspace, then redeploy."
    );
    e.statusCode = 503;
    throw e;
  }

  for (const file of files) {
    const absPath = path.resolve(rootDir, file.relPath);
    if (!absPath.startsWith(path.resolve(rootDir) + path.sep)) {
      throw new Error("Invalid repository file path");
    }
    try {
      const dir = path.dirname(absPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(absPath, file.buffer);
    } catch (err) {
      if (isReadOnlyFsError(err)) {
        const e: any = new Error(
          "This live site is a read-only build. Save JSON changes from your development workspace, then redeploy."
        );
        e.statusCode = 503;
        throw e;
      }
      throw err;
    }
  }

  return { storageTarget: "disk" };
}

const sanitizeRepoSlug = (val: unknown, fallback = "item") => {
  const cleaned = String(val ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
};

const isSafeRepoRelativePath = (rel: string, allowedPrefixes: string[]): string | null => {
  if (!rel || typeof rel !== "string") return null;
  const clean = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.includes("..") || clean.includes("\0")) return null;
  if (!allowedPrefixes.some((p) => clean.startsWith(p))) return null;
  return clean;
};

export function createRepoArtifactsRouter(options: RepoBackendOptions = {}): express.Router {
  let rootDir = options.rootDir || process.cwd();
  if (rootDir.includes("var/task")) {
    const idx = rootDir.indexOf("var/task");
    // If running under Vercel serverless /var/task, anchor to current working directory or clean path
    rootDir = rootDir.slice(idx + 8).replace(/^\/+/, "") || process.cwd();
  }
  const repoArtifactsDir = path.resolve(rootDir, "src", "Artifacts");
  const repoCampaignPath = path.resolve(repoArtifactsDir, "site-campaign.json");
  const artifactUploadsDir = path.resolve(rootDir, "public", "uploads", "artifacts");

  const router = express.Router();

  const defaultCampaign = {
    enabled: true,
    targetArtifactId: "art_sumud_02",
    bannerText: "",
    updatedAt: 1710000000000,
  };

  const normalizeCampaignObj = (parsed: any, fallback = defaultCampaign) => ({
    enabled: typeof parsed?.enabled === "boolean" ? parsed.enabled : fallback.enabled,
    targetArtifactId: typeof parsed?.targetArtifactId === "string" ? parsed.targetArtifactId : "",
    bannerText: typeof parsed?.bannerText === "string" ? parsed.bannerText : "",
    updatedAt: typeof parsed?.updatedAt === "number" ? parsed.updatedAt : fallback.updatedAt,
  });

  const readCampaignFromDisk = () => {
    try {
      if (!fs.existsSync(repoCampaignPath)) return defaultCampaign;
      const parsed = JSON.parse(fs.readFileSync(repoCampaignPath, "utf-8"));
      return normalizeCampaignObj(parsed, defaultCampaign);
    } catch {
      return defaultCampaign;
    }
  };

  const findArtifactFolderOnDisk = (idOrArtifactId: string): string | null => {
    if (!fs.existsSync(repoArtifactsDir) || !idOrArtifactId) return null;
    const target = String(idOrArtifactId).toLowerCase();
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

  const stageImageIfDataUrl = (
    imageInput: string,
    subFolder: string,
    prefix: string,
    stagedWrites: Array<{ relPath: string; buffer: Buffer }>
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
    const safeSub = subFolder
      .split("/")
      .map((s) => sanitizeRepoSlug(s, "general"))
      .join("/");
    const filename = `${sanitizeRepoSlug(prefix, "img")}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const relPath = `public/uploads/artifacts/${safeSub}/${filename}`;
    stagedWrites.push({ relPath, buffer });

    if (!process.env.VERCEL) {
      try {
        const distDir = path.resolve(rootDir, "dist", "uploads", "artifacts", safeSub);
        if (fs.existsSync(path.resolve(rootDir, "dist"))) {
          fs.mkdirSync(distDir, { recursive: true });
          fs.writeFileSync(path.join(distDir, filename), buffer);
        }
      } catch (err) {
        if (!isReadOnlyFsError(err)) throw err;
      }
    }

    return `/uploads/artifacts/${safeSub}/${filename}`;
  };

  // GET /api/repo-artifacts/asset?p=public/uploads/artifacts/...
  router.get("/asset", (req, res) => {
    try {
      const cleanRel = isSafeRepoRelativePath(String(req.query?.p || ""), [
        "public/uploads/artifacts/",
        "public/uploads/hero/",
        "src/Artifacts/",
      ]);
      if (!cleanRel) {
        return res.status(400).json({ error: "Invalid asset path" });
      }

      const ext = path.extname(cleanRel).toLowerCase();
      const mimeMap: Record<string, string> = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
        ".gif": "image/gif",
      };
      const contentType = mimeMap[ext] || "application/octet-stream";

      const absLocal = path.resolve(rootDir, cleanRel);
      if (!absLocal.startsWith(path.resolve(rootDir) + path.sep) || !fs.existsSync(absLocal)) {
        return res.status(404).json({ error: "Asset not found" });
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=60");
      return res.send(fs.readFileSync(absLocal));
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load asset" });
    }
  });

  // GET /api/repo-artifacts/health
  router.get("/health", (_req, res) => {
    return res.json({
      ok: true,
      readOnly: Boolean(process.env.VERCEL),
      diskArtifactsPresent: fs.existsSync(repoArtifactsDir),
    });
  });

  // GET /api/repo-artifacts
  router.get("/", (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");

      if (!fs.existsSync(repoArtifactsDir)) {
        return res.json({
          success: false,
          authoritative: false,
          artifacts: [],
          specimens: [],
          campaign: readCampaignFromDisk(),
        });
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
        const existingOrderIds: string[] = Array.isArray(artData.specimenIds) ? artData.specimenIds : [];
        const foundSpecIds: string[] = [];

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
              if (!foundSpecIds.includes(specId)) {
                foundSpecIds.push(specId);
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

        const specimenIds = [
          ...existingOrderIds.filter((id) => foundSpecIds.includes(id)),
          ...foundSpecIds.filter((id) => !existingOrderIds.includes(id)),
        ];

        artifacts.push({
          ...artData,
          id: artifactId,
          specimenIds,
          _repoFolder: artFolder,
        });
      }

      return res.json({
        success: true,
        authoritative: true,
        source: "disk",
        artifacts,
        specimens,
        campaign: readCampaignFromDisk(),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: String(err?.message || "Failed to read artifact JSON files") });
    }
  });

  // POST /api/repo-artifacts/save-artifact
  router.post("/save-artifact", async (req, res) => {
    try {
      const incoming = req.body?.artifact || req.body;
      if (!incoming || typeof incoming !== "object") {
        return res.status(400).json({ error: "Missing artifact payload" });
      }

      const hasIncomingId = typeof incoming.id === "string" && incoming.id.trim().length > 0;
      const existingFolder = hasIncomingId
        ? findArtifactFolderOnDisk(incoming.id)
        : findArtifactFolderOnDisk(incoming.artifactId);
      let existingJson: any = {};

      if (existingFolder) {
        const artJsonPath = path.join(repoArtifactsDir, existingFolder, "artifact.json");
        if (fs.existsSync(artJsonPath)) {
          try {
            existingJson = JSON.parse(fs.readFileSync(artJsonPath, "utf-8"));
          } catch {}
        }
      }

      let artFolder =
        existingFolder ||
        sanitizeRepoSlug(incoming.name || incoming.artifactId || incoming.id, `artifact-${Date.now()}`);
      if (!existingFolder && fs.existsSync(path.join(repoArtifactsDir, artFolder, "artifact.json"))) {
        artFolder = `${artFolder}-${Date.now().toString(36).slice(-4)}`;
      }

      const stagedWrites: Array<{ relPath: string; buffer: Buffer }> = [];
      const hasIncomingGraphic = typeof incoming.graphic === "string" && incoming.graphic.trim().length > 0;
      const graphicUrl = hasIncomingGraphic
        ? stageImageIfDataUrl(incoming.graphic.trim(), artFolder, "central_graphic", stagedWrites)
        : existingJson.graphic;

      const imagesArr = Array.isArray(incoming.images)
        ? incoming.images
            .filter((img: any) => typeof img === "string" && img.trim().length > 0)
            .map((img: string, idx: number) =>
              stageImageIfDataUrl(img, artFolder, `graphic_${idx}`, stagedWrites)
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
      const { _repoFolder: _omitExistingRepo, ...cleanExisting } = existingJson || {};
      const mergedJson: any = {
        ...cleanExisting,
        ...cleanIncoming,
        graphic: graphicUrl || cleanExisting.graphic || "",
        thumbnailImage: graphicUrl || cleanExisting.thumbnailImage || "",
        images: normalizedImages,
        updatedAt: Date.now(),
      };

      if (graphicUrl && !graphicUrl.startsWith("/") && !graphicUrl.startsWith("http") && !graphicUrl.startsWith("data:")) {
        mergedJson.previewGraphic = graphicUrl;
      } else if (hasIncomingGraphic) {
        delete mergedJson.previewGraphic;
      }

      const jsonStr = JSON.stringify(mergedJson, null, 2) + "\n";
      const repoRelJson = `src/Artifacts/${artFolder}/artifact.json`;
      stagedWrites.unshift({ relPath: repoRelJson, buffer: Buffer.from(jsonStr, "utf-8") });

      const { storageTarget } = await persistRepoFiles(rootDir, stagedWrites);
      options.onRepoMutated?.(stagedWrites.map((w) => w.relPath));

      return res.json({
        success: true,
        folder: artFolder,
        storageTarget,
        artifact: {
          ...mergedJson,
          _repoFolder: artFolder,
        },
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: String(err?.message || "Failed to save artifact JSON") });
    }
  });

  // POST|DELETE /api/repo-artifacts/delete-artifact
  const handleDeleteArtifactReq = async (req: express.Request, res: express.Response) => {
    try {
      const artifactId = String(req.body?.artifactId || req.query?.artifactId || "").trim();
      if (!artifactId) return res.status(400).json({ error: "Missing artifactId" });

      if (process.env.VERCEL || !fs.existsSync(repoArtifactsDir)) {
        return res.status(503).json({
          error: "This live site is a read-only build. Delete artifact JSON changes from your development workspace, then redeploy.",
        });
      }

      const artFolder = findArtifactFolderOnDisk(artifactId);
      const affectedRelPaths: string[] = [];

      if (artFolder) {
        try {
          const artDir = path.join(repoArtifactsDir, artFolder);
          if (fs.existsSync(artDir)) {
            fs.rmSync(artDir, { recursive: true, force: true });
            affectedRelPaths.push(`src/Artifacts/${artFolder}`);
          }
          const uploadDir = path.join(artifactUploadsDir, sanitizeRepoSlug(artFolder, "general"));
          if (fs.existsSync(uploadDir)) {
            fs.rmSync(uploadDir, { recursive: true, force: true });
            affectedRelPaths.push(`public/uploads/artifacts/${sanitizeRepoSlug(artFolder, "general")}`);
          }
        } catch (err) {
          if (isReadOnlyFsError(err)) {
            return res.status(503).json({
              error: "This live site is a read-only build. Delete artifact JSON changes from your development workspace, then redeploy.",
            });
          }
          throw err;
        }
      }

      options.onRepoMutated?.(affectedRelPaths);

      return res.json({
        success: true,
        deletedFolder: artFolder,
        storageTarget: "disk",
      });
    } catch (err: any) {
      return res.status(500).json({ error: String(err?.message || "Failed to delete artifact JSON") });
    }
  };
  router.post("/delete-artifact", handleDeleteArtifactReq);
  router.delete("/delete-artifact", handleDeleteArtifactReq);

  // POST /api/repo-artifacts/save-specimen
  router.post("/save-specimen", async (req, res) => {
    try {
      const incoming = req.body?.specimen || req.body;
      if (!incoming || typeof incoming !== "object") {
        return res.status(400).json({ error: "Missing specimen payload" });
      }

      const parentId = String(incoming.parentArtifactId || "");
      let artFolder =
        findArtifactFolderOnDisk(parentId) ||
        findArtifactFolderOnDisk(String(incoming.artifactName || ""));

      if (!artFolder) {
        artFolder = sanitizeRepoSlug(parentId || "unassigned", "unassigned");
      }

      const artDir = path.join(repoArtifactsDir, artFolder);
      let specFolder: string | null = null;
      let existingSpec: any = {};

      if (fs.existsSync(artDir)) {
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
                (incoming.sku && parsed.sku && String(parsed.sku).toLowerCase() === String(incoming.sku).toLowerCase())
              ) {
                specFolder = sub.name;
                existingSpec = parsed;
                break;
              }
            } catch {}
          }
          if (specFolder) break;
        }
      }

      if (!specFolder) {
        specFolder = sanitizeRepoSlug(incoming.medium || incoming.id || `specimen-${Date.now()}`);
      }

      const specDir = path.join(artDir, specFolder);
      const existingJsonFiles = fs.existsSync(specDir)
        ? fs.readdirSync(specDir).filter((f) => f.toLowerCase().endsWith(".json"))
        : [];
      const targetJsonFile = existingJsonFiles[0] || "specimen.json";
      const targetJsonPath = path.join(specDir, targetJsonFile);

      if (Object.keys(existingSpec).length === 0 && fs.existsSync(targetJsonPath)) {
        try {
          existingSpec = JSON.parse(fs.readFileSync(targetJsonPath, "utf-8"));
        } catch {}
      }

      const stagedWrites: Array<{ relPath: string; buffer: Buffer }> = [];
      const savedImages = Array.isArray(incoming.images)
        ? incoming.images.map((img: string, idx: number) =>
            stageImageIfDataUrl(img, `${artFolder}/${specFolder}`, `img_${idx}`, stagedWrites)
          )
        : existingSpec.images || [];

      const { _repoArtifactFolder: _o1, _repoSpecimenFolder: _o2, ...cleanSpec } = incoming;
      const { _repoArtifactFolder: _eo1, _repoSpecimenFolder: _eo2, ...cleanExistingSpec } = existingSpec || {};
      const mergedSpec = {
        ...cleanExistingSpec,
        ...cleanSpec,
        images: savedImages,
        updatedAt: Date.now(),
      };

      const jsonStr = JSON.stringify(mergedSpec, null, 2) + "\n";
      stagedWrites.unshift({
        relPath: `src/Artifacts/${artFolder}/${specFolder}/${targetJsonFile}`,
        buffer: Buffer.from(jsonStr, "utf-8"),
      });

      if (mergedSpec.id) {
        const parentArtJsonPath = path.join(artDir, "artifact.json");
        if (fs.existsSync(parentArtJsonPath)) {
          try {
            const parentJson = JSON.parse(fs.readFileSync(parentArtJsonPath, "utf-8"));
            if (parentJson && typeof parentJson === "object") {
              const ids = Array.isArray(parentJson.specimenIds) ? parentJson.specimenIds : [];
              if (!ids.includes(mergedSpec.id)) {
                parentJson.specimenIds = [...ids, mergedSpec.id];
                stagedWrites.push({
                  relPath: `src/Artifacts/${artFolder}/artifact.json`,
                  buffer: Buffer.from(JSON.stringify(parentJson, null, 2) + "\n", "utf-8"),
                });
              }
            }
          } catch {}
        }
      }

      const { storageTarget } = await persistRepoFiles(rootDir, stagedWrites);
      options.onRepoMutated?.(stagedWrites.map((w) => w.relPath));

      return res.json({
        success: true,
        storageTarget,
        specimen: {
          ...mergedSpec,
          _repoArtifactFolder: artFolder,
          _repoSpecimenFolder: specFolder,
        },
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: String(err?.message || "Failed to save specimen JSON") });
    }
  });

  // POST|DELETE /api/repo-artifacts/delete-specimen
  const handleDeleteSpecimenReq = async (req: express.Request, res: express.Response) => {
    try {
      const specimenId = String(req.body?.specimenId || req.query?.specimenId || "").trim();
      if (!specimenId) return res.status(400).json({ error: "Missing specimenId" });

      if (process.env.VERCEL || !fs.existsSync(repoArtifactsDir)) {
        return res.status(503).json({
          error: "This live site is a read-only build. Delete specimen JSON changes from your development workspace, then redeploy.",
        });
      }

      let deletedSpecFolder: string | null = null;
      const affectedRelPaths: string[] = [];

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
                deletedSpecFolder = subEntry.name;

                let updatedParentJsonStr: string | null = null;
                const parentArtJsonPath = path.join(artDir, "artifact.json");
                if (fs.existsSync(parentArtJsonPath)) {
                  try {
                    const parentJson = JSON.parse(fs.readFileSync(parentArtJsonPath, "utf-8"));
                    if (Array.isArray(parentJson.specimenIds) && parentJson.specimenIds.includes(specimenId)) {
                      parentJson.specimenIds = parentJson.specimenIds.filter((id: string) => id !== specimenId);
                      updatedParentJsonStr = JSON.stringify(parentJson, null, 2) + "\n";
                    }
                  } catch {}
                }

                try {
                  fs.rmSync(specDir, { recursive: true, force: true });
                  affectedRelPaths.push(`src/Artifacts/${artEntry.name}/${subEntry.name}`);
                  if (updatedParentJsonStr !== null) {
                    fs.writeFileSync(parentArtJsonPath, updatedParentJsonStr, "utf-8");
                    affectedRelPaths.push(`src/Artifacts/${artEntry.name}/artifact.json`);
                  }
                } catch (err) {
                  if (isReadOnlyFsError(err)) {
                    return res.status(503).json({
                      error: "This live site is a read-only build. Delete specimen JSON changes from your development workspace, then redeploy.",
                    });
                  }
                  throw err;
                }
                break;
              }
            } catch {}
          }
          if (deletedSpecFolder) break;
        }
        if (deletedSpecFolder) break;
      }

      options.onRepoMutated?.(affectedRelPaths);

      return res.json({
        success: true,
        deletedSpecimenId: specimenId,
        storageTarget: "disk",
      });
    } catch (err: any) {
      return res.status(500).json({ error: String(err?.message || "Failed to delete specimen JSON") });
    }
  };
  router.post("/delete-specimen", handleDeleteSpecimenReq);
  router.delete("/delete-specimen", handleDeleteSpecimenReq);

  // POST /api/repo-artifacts/campaign
  router.post("/campaign", async (req, res) => {
    try {
      const body = req.body?.campaign || req.body;
      if (!body || typeof body !== "object") {
        return res.status(400).json({ error: "Missing campaign payload" });
      }

      const existing = readCampaignFromDisk();
      const nextCampaign = {
        enabled: typeof body.enabled === "boolean" ? body.enabled : existing.enabled,
        targetArtifactId:
          typeof body.targetArtifactId === "string" ? body.targetArtifactId : existing.targetArtifactId,
        bannerText: typeof body.bannerText === "string" ? body.bannerText : existing.bannerText,
        updatedAt: Date.now(),
      };
      const jsonStr = JSON.stringify(nextCampaign, null, 2) + "\n";

      const { storageTarget } = await persistRepoFiles(rootDir, [
        { relPath: "src/Artifacts/site-campaign.json", buffer: Buffer.from(jsonStr, "utf-8") },
      ]);
      options.onRepoMutated?.(["src/Artifacts/site-campaign.json"]);

      return res.json({
        success: true,
        campaign: nextCampaign,
        storageTarget,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: String(err?.message || "Failed to save site campaign JSON") });
    }
  });

  return router;
}
