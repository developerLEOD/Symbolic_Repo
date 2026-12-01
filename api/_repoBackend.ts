import express from "express";
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export interface RepoBackendOptions {
  rootDir?: string;
}

function isReadOnlyFsError(err: any): boolean {
  const code = String(err?.code || "").toUpperCase();
  return code === "EROFS" || code === "EACCES" || code === "EPERM";
}

function getGitHubSyncConfig(): {
  token: string;
  owner: string;
  repo: string;
  branch: string;
} | null {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const rawRepo = (process.env.GITHUB_REPO || "").trim();
  let owner = (process.env.GITHUB_OWNER || "").trim();
  let repo = rawRepo;
  if (!owner && rawRepo.includes("/")) {
    const parts = rawRepo.split("/");
    owner = parts[0]?.trim() || "";
    repo = parts[1]?.trim() || "";
  }
  const branch = (process.env.GITHUB_BRANCH || "main").trim();
  if (!token || !owner || !repo) return null;
  return { token, owner, repo, branch };
}

async function githubApiRequest(
  cfg: { token: string; owner: string; repo: string; branch: string },
  repoRelativePath: string,
  method: "GET" | "PUT" | "DELETE",
  body?: Record<string, any>
): Promise<{ status: number; data: any }> {
  const encodedPath = repoRelativePath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const baseUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}`;
  const url = method === "GET" ? `${baseUrl}?ref=${encodeURIComponent(cfg.branch)}` : baseUrl;

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "symbolic-muslims-studio",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function upsertFileToGitHub(repoRelativePath: string, contentBuffer: Buffer, commitMessage: string): Promise<boolean> {
  const cfg = getGitHubSyncConfig();
  if (!cfg) return false;
  const cleanRel = repoRelativePath.replace(/^\/+/, "");
  const existing = await githubApiRequest(cfg, cleanRel, "GET");
  const existingSha = existing.status === 200 && existing.data?.sha ? existing.data.sha : undefined;

  const putRes = await githubApiRequest(cfg, cleanRel, "PUT", {
    message: commitMessage,
    content: contentBuffer.toString("base64"),
    branch: cfg.branch,
    ...(existingSha ? { sha: existingSha } : {}),
  });
  if (putRes.status < 200 || putRes.status >= 300) {
    throw new Error(putRes.data?.message || `GitHub commit failed (${putRes.status}) for ${cleanRel}`);
  }
  return true;
}

async function deleteDirectoryFromGitHub(repoRelativeDir: string, commitMessage: string): Promise<boolean> {
  const cfg = getGitHubSyncConfig();
  if (!cfg) return false;
  const cleanDir = repoRelativeDir.replace(/^\/+|\/+$/g, "");
  const listing = await githubApiRequest(cfg, cleanDir, "GET");
  if (listing.status === 404) return true;
  if (listing.status < 200 || listing.status >= 300) {
    throw new Error(listing.data?.message || `GitHub listing failed (${listing.status}) for ${cleanDir}`);
  }
  const items = Array.isArray(listing.data) ? listing.data : [listing.data];
  for (const item of items) {
    if (!item || !item.path) continue;
    if (item.type === "dir") {
      await deleteDirectoryFromGitHub(item.path, commitMessage);
    } else if (item.sha) {
      const delRes = await githubApiRequest(cfg, item.path, "DELETE", {
        message: commitMessage,
        sha: item.sha,
        branch: cfg.branch,
      });
      if (delRes.status < 200 || delRes.status >= 300) {
        throw new Error(delRes.data?.message || `GitHub delete failed (${delRes.status}) for ${item.path}`);
      }
    }
  }
  return true;
}

async function fetchGitHubFileJson(
  cfg: { token: string; owner: string; repo: string; branch: string },
  repoRelativePath: string
): Promise<any | null> {
  const cleanRel = repoRelativePath.replace(/^\/+/, "");
  const res = await githubApiRequest(cfg, cleanRel, "GET");
  if (res.status !== 200 || !res.data?.content) return null;
  try {
    const raw = Buffer.from(String(res.data.content), "base64").toString("utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function commitLocalGitPathsIfRepo(rootDir: string, relativePaths: string[], commitMessage: string): Promise<boolean> {
  if (!fs.existsSync(path.join(rootDir, ".git"))) return false;
  try {
    await execFileAsync("git", ["add", "-A", "--", ...relativePaths], { cwd: rootDir });
    const { stdout: diffOut } = await execFileAsync("git", ["diff", "--cached", "--name-only"], { cwd: rootDir });
    if (!diffOut.trim()) return false;
    await execFileAsync("git", ["commit", "-m", commitMessage], { cwd: rootDir });
    return true;
  } catch (err) {
    console.warn("Local git commit skipped:", (err as any)?.message || err);
    return false;
  }
}

const sanitizeRepoSlug = (val: string, fallback = "item") => {
  const cleaned = String(val || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
};

export function createRepoArtifactsRouter(options: RepoBackendOptions = {}): express.Router {
  const rootDir = options.rootDir || process.cwd();
  const repoArtifactsDir = path.resolve(rootDir, "src", "Artifacts");
  const repoCampaignPath = path.resolve(repoArtifactsDir, "site-campaign.json");
  const artifactUploadsDir = path.resolve(rootDir, "public", "uploads", "artifacts");

  const router = express.Router();

  const readCampaignFromDisk = () => {
    const defaults = {
      enabled: true,
      targetArtifactId: "art_sumud_02",
      bannerText: "",
      updatedAt: 1710000000000,
    };
    try {
      if (!fs.existsSync(repoCampaignPath)) return defaults;
      const parsed = JSON.parse(fs.readFileSync(repoCampaignPath, "utf-8"));
      return {
        enabled: typeof parsed?.enabled === "boolean" ? parsed.enabled : defaults.enabled,
        targetArtifactId: typeof parsed?.targetArtifactId === "string" ? parsed.targetArtifactId : "",
        bannerText: typeof parsed?.bannerText === "string" ? parsed.bannerText : "",
        updatedAt: typeof parsed?.updatedAt === "number" ? parsed.updatedAt : defaults.updatedAt,
      };
    } catch {
      return defaults;
    }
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

    // Best-effort write to disk and dist when filesystem is writable
    try {
      const targetDir = path.join(artifactUploadsDir, safeSub);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      fs.writeFileSync(path.join(targetDir, filename), buffer);

      const distDir = path.resolve(rootDir, "dist", "uploads", "artifacts", safeSub);
      if (fs.existsSync(path.resolve(rootDir, "dist"))) {
        fs.mkdirSync(distDir, { recursive: true });
        fs.writeFileSync(path.join(distDir, filename), buffer);
      }
    } catch (err) {
      if (!isReadOnlyFsError(err)) throw err;
    }

    return `/uploads/artifacts/${safeSub}/${filename}`;
  };

  const commitFilesToDiskAndGitHub = async (
    files: Array<{ relPath: string; buffer: Buffer }>,
    commitMsg: string
  ): Promise<{ storageTarget: string }> => {
    let diskWritten = false;
    let diskReadOnly = false;
    for (const file of files) {
      try {
        const absPath = path.resolve(rootDir, file.relPath);
        const dir = path.dirname(absPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(absPath, file.buffer);
        diskWritten = true;
      } catch (err) {
        if (isReadOnlyFsError(err)) {
          diskReadOnly = true;
        } else {
          throw err;
        }
      }
    }

    let githubSynced = false;
    for (const file of files) {
      const synced = await upsertFileToGitHub(file.relPath, file.buffer, commitMsg);
      if (synced) githubSynced = true;
    }

    if (diskReadOnly && !githubSynced) {
      const e: any = new Error(
        "Read-only deployment detected without GitHub credentials. Set GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO env vars or run via the live Development Server."
      );
      e.statusCode = 503;
      throw e;
    }

    const localGitCommitted = diskWritten
      ? await commitLocalGitPathsIfRepo(
          rootDir,
          files.map((f) => f.relPath),
          commitMsg
        )
      : false;

    const storageTarget =
      githubSynced && diskWritten
        ? "disk+github"
        : githubSynced
        ? "github"
        : localGitCommitted
        ? "disk+git"
        : "disk";

    return { storageTarget };
  };

  // GET /api/repo-artifacts
  router.get("/", async (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      const ghCfg = getGitHubSyncConfig();

      if (!fs.existsSync(repoArtifactsDir)) {
        const remoteCamp = ghCfg ? await fetchGitHubFileJson(ghCfg, "src/Artifacts/site-campaign.json") : null;
        return res.json({
          success: false,
          authoritative: false,
          artifacts: [],
          specimens: [],
          campaign: remoteCamp || readCampaignFromDisk(),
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

      // On read-only hosts (e.g. Vercel) with GitHub configured, prefer live campaign config from GitHub if newer
      let campaign = readCampaignFromDisk();
      if (process.env.VERCEL && ghCfg) {
        const remoteCamp = await fetchGitHubFileJson(ghCfg, "src/Artifacts/site-campaign.json");
        if (remoteCamp && typeof remoteCamp === "object") {
          campaign = {
            enabled: typeof remoteCamp.enabled === "boolean" ? remoteCamp.enabled : campaign.enabled,
            targetArtifactId: typeof remoteCamp.targetArtifactId === "string" ? remoteCamp.targetArtifactId : campaign.targetArtifactId,
            bannerText: typeof remoteCamp.bannerText === "string" ? remoteCamp.bannerText : campaign.bannerText,
            updatedAt: typeof remoteCamp.updatedAt === "number" ? remoteCamp.updatedAt : campaign.updatedAt,
          };
        }
      }

      return res.json({
        success: true,
        authoritative: true,
        artifacts,
        specimens,
        campaign,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Failed to read repo artifacts" });
    }
  });

  // POST /api/repo-artifacts/save-artifact
  router.post("/save-artifact", async (req, res) => {
    try {
      const incoming = req.body?.artifact || req.body;
      if (!incoming || typeof incoming !== "object") {
        return res.status(400).json({ error: "Missing artifact payload" });
      }

      const existingFolder =
        findArtifactFolderOnDisk(incoming.id) ||
        findArtifactFolderOnDisk(incoming.artifactId);
      const artFolder =
        existingFolder ||
        sanitizeRepoSlug(incoming.name || incoming.artifactId || incoming.id, `artifact-${Date.now()}`);
      const artJsonPath = path.join(repoArtifactsDir, artFolder, "artifact.json");

      let existingJson: any = {};
      if (fs.existsSync(artJsonPath)) {
        try {
          existingJson = JSON.parse(fs.readFileSync(artJsonPath, "utf-8"));
        } catch {}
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

      const jsonStr = JSON.stringify(mergedJson, null, 2);
      const repoRelJson = `src/Artifacts/${artFolder}/artifact.json`;
      stagedWrites.unshift({ relPath: repoRelJson, buffer: Buffer.from(jsonStr, "utf-8") });

      const commitMsg = `chore(artifacts): save ${mergedJson.name || mergedJson.artifactId || artFolder}`;
      const { storageTarget } = await commitFilesToDiskAndGitHub(stagedWrites, commitMsg);

      return res.json({
        success: true,
        folder: artFolder,
        storageTarget,
        artifact: { ...mergedJson, _repoFolder: artFolder },
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: err?.message || "Failed to save artifact to repo" });
    }
  });

  // POST|DELETE /api/repo-artifacts/delete-artifact
  const handleDeleteArtifactReq = async (req: express.Request, res: express.Response) => {
    try {
      const artifactId = String(req.body?.artifactId || req.query?.artifactId || "").trim();
      if (!artifactId) return res.status(400).json({ error: "Missing artifactId" });

      const artFolder = findArtifactFolderOnDisk(artifactId);
      const affectedRelPaths: string[] = [];
      let diskReadOnly = false;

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
            diskReadOnly = true;
          } else {
            throw err;
          }
        }
      }

      const commitMsg = `chore(artifacts): delete ${artFolder || artifactId}`;
      let githubSynced = false;
      if (artFolder) {
        githubSynced = await deleteDirectoryFromGitHub(`src/Artifacts/${artFolder}`, commitMsg);
        await deleteDirectoryFromGitHub(`public/uploads/artifacts/${sanitizeRepoSlug(artFolder, "general")}`, commitMsg);
      }

      if (diskReadOnly && !githubSynced) {
        return res.status(503).json({
          error:
            "Read-only deployment detected without GitHub credentials. Set GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO env vars or delete via the live Development Server.",
        });
      }

      const localGitCommitted =
        !diskReadOnly && affectedRelPaths.length > 0
          ? await commitLocalGitPathsIfRepo(rootDir, affectedRelPaths, commitMsg)
          : false;

      return res.json({
        success: true,
        deletedFolder: artFolder,
        storageTarget:
          githubSynced && !diskReadOnly
            ? "disk+github"
            : githubSynced
            ? "github"
            : localGitCommitted
            ? "disk+git"
            : "disk",
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to delete artifact from repo" });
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

      const parentId = incoming.parentArtifactId || "";
      const artFolder =
        findArtifactFolderOnDisk(parentId) ||
        findArtifactFolderOnDisk(incoming.artifactName || "") ||
        sanitizeRepoSlug(parentId || "unassigned", "unassigned");

      const artDir = path.join(repoArtifactsDir, artFolder);
      let specFolder: string | null = null;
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
                (incoming.sku && parsed.sku && parsed.sku.toLowerCase() === incoming.sku.toLowerCase())
              ) {
                specFolder = sub.name;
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

      let existingSpec: any = {};
      if (fs.existsSync(targetJsonPath)) {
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
      const mergedSpec = {
        ...existingSpec,
        ...cleanSpec,
        images: savedImages,
        updatedAt: Date.now(),
      };

      const jsonStr = JSON.stringify(mergedSpec, null, 2);
      stagedWrites.unshift({
        relPath: `src/Artifacts/${artFolder}/${specFolder}/${targetJsonFile}`,
        buffer: Buffer.from(jsonStr, "utf-8"),
      });

      const parentArtJsonPath = path.join(artDir, "artifact.json");
      if (mergedSpec.id && fs.existsSync(parentArtJsonPath)) {
        try {
          const parentJson = JSON.parse(fs.readFileSync(parentArtJsonPath, "utf-8"));
          const ids = Array.isArray(parentJson.specimenIds) ? parentJson.specimenIds : [];
          if (!ids.includes(mergedSpec.id)) {
            parentJson.specimenIds = [...ids, mergedSpec.id];
            stagedWrites.push({
              relPath: `src/Artifacts/${artFolder}/artifact.json`,
              buffer: Buffer.from(JSON.stringify(parentJson, null, 2), "utf-8"),
            });
          }
        } catch {}
      }

      const commitMsg = `chore(specimens): save ${mergedSpec.medium || specFolder} under ${artFolder}`;
      const { storageTarget } = await commitFilesToDiskAndGitHub(stagedWrites, commitMsg);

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
      return res.status(err?.statusCode || 500).json({ error: err?.message || "Failed to save specimen to repo" });
    }
  });

  // POST|DELETE /api/repo-artifacts/delete-specimen
  const handleDeleteSpecimenReq = async (req: express.Request, res: express.Response) => {
    try {
      const specimenId = String(req.body?.specimenId || req.query?.specimenId || "").trim();
      if (!specimenId) return res.status(400).json({ error: "Missing specimenId" });

      let deletedArtFolder: string | null = null;
      let deletedSpecFolder: string | null = null;
      let updatedParentJsonStr: string | null = null;
      let diskReadOnly = false;
      const affectedRelPaths: string[] = [];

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
                  deletedArtFolder = artEntry.name;
                  deletedSpecFolder = subEntry.name;

                  const parentArtJsonPath = path.join(artDir, "artifact.json");
                  if (fs.existsSync(parentArtJsonPath)) {
                    try {
                      const parentJson = JSON.parse(fs.readFileSync(parentArtJsonPath, "utf-8"));
                      if (Array.isArray(parentJson.specimenIds) && parentJson.specimenIds.includes(specimenId)) {
                        parentJson.specimenIds = parentJson.specimenIds.filter((id: string) => id !== specimenId);
                        updatedParentJsonStr = JSON.stringify(parentJson, null, 2);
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
                      diskReadOnly = true;
                    } else {
                      throw err;
                    }
                  }
                  break;
                }
              } catch {}
            }
            if (deletedSpecFolder) break;
          }
          if (deletedSpecFolder) break;
        }
      }

      const commitMsg = `chore(specimens): delete ${specimenId}`;
      let githubSynced = false;
      if (deletedArtFolder && deletedSpecFolder) {
        githubSynced = await deleteDirectoryFromGitHub(`src/Artifacts/${deletedArtFolder}/${deletedSpecFolder}`, commitMsg);
        if (updatedParentJsonStr !== null) {
          const parentArtRel = `src/Artifacts/${deletedArtFolder}/artifact.json`;
          await upsertFileToGitHub(parentArtRel, Buffer.from(updatedParentJsonStr, "utf-8"), commitMsg);
        }
      }

      if (diskReadOnly && !githubSynced) {
        return res.status(503).json({
          error:
            "Read-only deployment detected without GitHub credentials. Set GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO env vars or delete via the live Development Server.",
        });
      }

      const localGitCommitted =
        !diskReadOnly && affectedRelPaths.length > 0
          ? await commitLocalGitPathsIfRepo(rootDir, affectedRelPaths, commitMsg)
          : false;

      return res.json({
        success: true,
        deletedSpecimenId: specimenId,
        storageTarget:
          githubSynced && !diskReadOnly
            ? "disk+github"
            : githubSynced
            ? "github"
            : localGitCommitted
            ? "disk+git"
            : "disk",
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to delete specimen from repo" });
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
      const commitMsg = `chore(campaign): ${nextCampaign.enabled ? "enable" : "disable"} site-wide coming soon drop mode`;

      const { storageTarget } = await commitFilesToDiskAndGitHub(
        [{ relPath: "src/Artifacts/site-campaign.json", buffer: Buffer.from(jsonStr, "utf-8") }],
        commitMsg
      );

      return res.json({
        success: true,
        campaign: nextCampaign,
        storageTarget,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: err?.message || "Failed to save site campaign to repo" });
    }
  });

  return router;
}
