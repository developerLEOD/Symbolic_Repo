import express from "express";
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export interface RepoBackendOptions {
  rootDir?: string;
  onRepoMutated?: (relPaths: string[]) => void;
}

export interface GitHubSyncConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

export function isReadOnlyFsError(err: any): boolean {
  const code = String(err?.code || "").toUpperCase();
  if (code === "EROFS" || code === "EACCES" || code === "EPERM") return true;
  if (code === "ENOENT" && Boolean(process.env.VERCEL)) return true;
  return false;
}

export function getGitHubSyncConfig(): GitHubSyncConfig | null {
  const token = String(process.env.GITHUB_TOKEN || "").trim();
  const rawRepo = String(process.env.GITHUB_REPO || "").trim();
  let owner = String(process.env.GITHUB_OWNER || "").trim();
  let repo = rawRepo;
  if (!owner && rawRepo.includes("/")) {
    const parts = rawRepo.split("/");
    owner = (parts[0] || "").trim();
    repo = (parts[1] || "").trim();
  }
  const branch = String(process.env.GITHUB_BRANCH || "main").trim() || "main";
  if (!token || !owner || !repo) return null;
  return { token, owner, repo, branch };
}

function githubHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "symbolic-muslims-studio",
    "Cache-Control": "no-cache",
    ...(extra || {}),
  };
}

async function githubApiRequest(
  cfg: GitHubSyncConfig,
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
    headers: githubHeaders(cfg.token, body ? { "Content-Type": "application/json" } : undefined),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function upsertFileToGitHub(
  repoRelativePath: string,
  contentBuffer: Buffer,
  commitMessage: string
): Promise<boolean> {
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

export async function fetchGitHubFileBuffer(
  cfg: GitHubSyncConfig,
  repoRelativePath: string
): Promise<Buffer | null> {
  const cleanRel = repoRelativePath.replace(/^\/+/, "");
  const res = await githubApiRequest(cfg, cleanRel, "GET");
  if (res.status !== 200) return null;
  if (res.data?.content) {
    return Buffer.from(String(res.data.content), "base64");
  }
  if (res.data?.sha) {
    const blobUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/git/blobs/${encodeURIComponent(res.data.sha)}`;
    const blobRes = await fetch(blobUrl, { headers: githubHeaders(cfg.token) });
    if (!blobRes.ok) return null;
    const blobData = await blobRes.json().catch(() => null);
    if (blobData?.content) {
      return Buffer.from(String(blobData.content), "base64");
    }
  }
  return null;
}

export async function fetchGitHubFileJson(
  cfg: GitHubSyncConfig,
  repoRelativePath: string
): Promise<any | null> {
  const buf = await fetchGitHubFileBuffer(cfg, repoRelativePath);
  if (!buf) return null;
  try {
    return JSON.parse(buf.toString("utf-8"));
  } catch {
    return null;
  }
}

async function fetchGitHubBlobJson(cfg: GitHubSyncConfig, sha: string): Promise<any | null> {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/git/blobs/${encodeURIComponent(sha)}`;
  const res = await fetch(url, { headers: githubHeaders(cfg.token) });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data?.content) return null;
  try {
    const raw = Buffer.from(String(data.content), "base64").toString("utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

interface GitTreeItem {
  path: string;
  type: "blob" | "tree";
  sha: string;
}

async function fetchGitHubRepoTree(cfg: GitHubSyncConfig): Promise<GitTreeItem[] | null> {
  try {
    const branchUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/branches/${encodeURIComponent(cfg.branch)}`;
    const branchRes = await fetch(branchUrl, { headers: githubHeaders(cfg.token) });
    let treeRef = cfg.branch;
    if (branchRes.ok) {
      const branchData = await branchRes.json().catch(() => null);
      if (branchData?.commit?.sha) {
        treeRef = branchData.commit.sha;
      }
    }

    const treeUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/git/trees/${encodeURIComponent(treeRef)}?recursive=1`;
    const treeRes = await fetch(treeUrl, { headers: githubHeaders(cfg.token) });
    if (!treeRes.ok) return null;
    const treeData = await treeRes.json().catch(() => null);
    if (!Array.isArray(treeData?.tree)) return null;
    return treeData.tree as GitTreeItem[];
  } catch {
    return null;
  }
}

export async function commitLocalGitPathsIfRepo(
  rootDir: string,
  relativePaths: string[],
  commitMessage: string
): Promise<boolean> {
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

export async function persistRepoFiles(
  rootDir: string,
  files: Array<{ relPath: string; buffer: Buffer }>,
  commitMsg: string
): Promise<{ storageTarget: string; githubConfigured: boolean }> {
  const ghCfg = getGitHubSyncConfig();
  let diskWritten = false;
  let diskReadOnly = Boolean(process.env.VERCEL);

  for (const file of files) {
    const absPath = path.resolve(rootDir, file.relPath);
    if (!absPath.startsWith(path.resolve(rootDir) + path.sep)) {
      throw new Error("Invalid repository file path");
    }
    if (diskReadOnly) continue;
    try {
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
  if (ghCfg) {
    for (const file of files) {
      const synced = await upsertFileToGitHub(file.relPath, file.buffer, commitMsg);
      if (synced) githubSynced = true;
    }
  }

  if (diskReadOnly && !githubSynced) {
    const e: any = new Error(
      "Read-only deployment detected without GitHub credentials. Set GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO env vars or save via the live Development Server."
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

  return { storageTarget, githubConfigured: Boolean(ghCfg) };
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

const rewriteRemoteUploadRef = (urlOrRef: any, useRemoteProxy: boolean): any => {
  if (!useRemoteProxy || typeof urlOrRef !== "string") return urlOrRef;
  if (urlOrRef.startsWith("/uploads/artifacts/")) {
    const repoPath = `public${urlOrRef}`;
    return `/api/repo-artifacts/asset?p=${encodeURIComponent(repoPath)}`;
  }
  return urlOrRef;
};

export function createRepoArtifactsRouter(options: RepoBackendOptions = {}): express.Router {
  const rootDir = options.rootDir || process.cwd();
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

  const readCatalogFromGitHub = async (cfg: GitHubSyncConfig) => {
    const tree = await fetchGitHubRepoTree(cfg);
    if (!tree) return null;

    const artJsonMap = new Map<string, GitTreeItem>();
    const specJsonList: Array<{ artFolder: string; specFolder: string; item: GitTreeItem }> = [];
    let campaignItem: GitTreeItem | null = null;

    for (const item of tree) {
      if (item.type !== "blob") continue;
      if (item.path === "src/Artifacts/site-campaign.json") {
        campaignItem = item;
        continue;
      }
      const artMatch = item.path.match(/^src\/Artifacts\/([^/]+)\/artifact\.json$/i);
      if (artMatch) {
        const folder = artMatch[1];
        if (!folder.startsWith("_")) {
          artJsonMap.set(folder, item);
        }
        continue;
      }
      const specMatch = item.path.match(/^src\/Artifacts\/([^/]+)\/([^/]+)\/[^/]+\.json$/i);
      if (specMatch) {
        const [, artFolder, specFolder] = specMatch;
        if (!artFolder.startsWith("_") && !specFolder.startsWith("_") && specFolder.toLowerCase() !== "artifact") {
          specJsonList.push({ artFolder, specFolder, item });
        }
      }
    }

    const useRemoteProxy = Boolean(process.env.VERCEL);
    const artifacts: any[] = [];
    const specimens: any[] = [];
    const specIdsByFolder = new Map<string, string[]>();

    const parsedSpecimens = await Promise.all(
      specJsonList.map(async ({ artFolder, specFolder, item }) => {
        const specData = await fetchGitHubBlobJson(cfg, item.sha);
        return { artFolder, specFolder, specData };
      })
    );

    const parsedArtifacts = await Promise.all(
      Array.from(artJsonMap.entries()).map(async ([artFolder, item]) => {
        const artData = await fetchGitHubBlobJson(cfg, item.sha);
        return { artFolder, artData };
      })
    );

    const artIdByFolder = new Map<string, string>();
    for (const { artFolder, artData } of parsedArtifacts) {
      if (!artData || typeof artData !== "object") continue;
      const artifactId = artData.id || `art_${artFolder.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
      artIdByFolder.set(artFolder, artifactId);
    }

    for (const { artFolder, specFolder, specData } of parsedSpecimens) {
      if (!specData || typeof specData !== "object") continue;
      const parentArtifactId = specData.parentArtifactId || artIdByFolder.get(artFolder) || `art_${artFolder}`;
      const specId = specData.id || `spec_${artFolder}_${specFolder.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
      const list = specIdsByFolder.get(artFolder) || [];
      if (!list.includes(specId)) list.push(specId);
      specIdsByFolder.set(artFolder, list);

      const images = Array.isArray(specData.images)
        ? specData.images.map((img: any) => rewriteRemoteUploadRef(img, useRemoteProxy))
        : specData.images;

      specimens.push({
        ...specData,
        id: specId,
        parentArtifactId,
        images,
        _repoArtifactFolder: artFolder,
        _repoSpecimenFolder: specFolder,
      });
    }

    for (const { artFolder, artData } of parsedArtifacts) {
      if (!artData || typeof artData !== "object") continue;
      const artifactId = artIdByFolder.get(artFolder)!;
      const existingOrderIds: string[] = Array.isArray(artData.specimenIds) ? artData.specimenIds : [];
      const foundSpecIds = specIdsByFolder.get(artFolder) || [];
      const specimenIds = [
        ...existingOrderIds.filter((id) => foundSpecIds.includes(id)),
        ...foundSpecIds.filter((id) => !existingOrderIds.includes(id)),
      ];

      artifacts.push({
        ...artData,
        id: artifactId,
        graphic: rewriteRemoteUploadRef(artData.graphic, useRemoteProxy),
        thumbnailImage: rewriteRemoteUploadRef(artData.thumbnailImage, useRemoteProxy),
        images: Array.isArray(artData.images)
          ? artData.images.map((img: any) => rewriteRemoteUploadRef(img, useRemoteProxy))
          : artData.images,
        specimenIds,
        _repoFolder: artFolder,
      });
    }

    let campaign = readCampaignFromDisk();
    if (campaignItem) {
      const remoteCamp = await fetchGitHubBlobJson(cfg, campaignItem.sha);
      if (remoteCamp && typeof remoteCamp === "object") {
        campaign = normalizeCampaignObj(remoteCamp, campaign);
      }
    }

    return { artifacts, specimens, campaign };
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

  const findArtifactInGitHub = async (
    cfg: GitHubSyncConfig,
    idOrArtifactId: string
  ): Promise<{ folder: string; json: any } | null> => {
    if (!idOrArtifactId) return null;
    const catalog = await readCatalogFromGitHub(cfg);
    if (!catalog) return null;
    const target = String(idOrArtifactId).toLowerCase();
    for (const art of catalog.artifacts) {
      const folder = art._repoFolder;
      if (!folder) continue;
      if (
        folder.toLowerCase() === target ||
        `art_${folder}`.toLowerCase() === target ||
        String(art.id || "").toLowerCase() === target ||
        String(art.artifactId || "").toLowerCase() === target
      ) {
        return { folder, json: art };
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
    if (!process.env.VERCEL) {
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
    }

    return `/uploads/artifacts/${safeSub}/${filename}`;
  };

  // GET /api/repo-artifacts/asset?p=public/uploads/artifacts/...
  router.get("/asset", async (req, res) => {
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
      let buf: Buffer | null = null;
      if (absLocal.startsWith(path.resolve(rootDir) + path.sep) && fs.existsSync(absLocal)) {
        buf = fs.readFileSync(absLocal);
      } else {
        const ghCfg = getGitHubSyncConfig();
        if (ghCfg) {
          buf = await fetchGitHubFileBuffer(ghCfg, cleanRel);
        }
      }

      if (!buf) {
        return res.status(404).json({ error: "Asset not found" });
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=60");
      return res.send(buf);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load asset" });
    }
  });

  // GET /api/repo-artifacts/health
  router.get("/health", (_req, res) => {
    const ghCfg = getGitHubSyncConfig();
    return res.json({
      ok: true,
      vercel: Boolean(process.env.VERCEL),
      githubConfigured: Boolean(ghCfg),
      diskArtifactsPresent: fs.existsSync(repoArtifactsDir),
    });
  });

  // GET /api/repo-artifacts
  router.get("/", async (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      const ghCfg = getGitHubSyncConfig();

      // On read-only hosts (e.g. Vercel) with GitHub configured, or if local directory is absent,
      // read live repository catalog directly from GitHub so changes appear immediately without rebuild delay.
      if (ghCfg && (process.env.VERCEL || !fs.existsSync(repoArtifactsDir))) {
        const remote = await readCatalogFromGitHub(ghCfg);
        if (remote) {
          return res.json({
            success: true,
            authoritative: true,
            source: "github",
            githubConfigured: true,
            artifacts: remote.artifacts,
            specimens: remote.specimens,
            campaign: remote.campaign,
          });
        }
      }

      if (!fs.existsSync(repoArtifactsDir)) {
        const remoteCamp = ghCfg ? await fetchGitHubFileJson(ghCfg, "src/Artifacts/site-campaign.json") : null;
        return res.json({
          success: false,
          authoritative: false,
          githubConfigured: Boolean(ghCfg),
          artifacts: [],
          specimens: [],
          campaign: remoteCamp ? normalizeCampaignObj(remoteCamp) : readCampaignFromDisk(),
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

      let campaign = readCampaignFromDisk();
      if (process.env.VERCEL && ghCfg) {
        const remoteCamp = await fetchGitHubFileJson(ghCfg, "src/Artifacts/site-campaign.json");
        if (remoteCamp && typeof remoteCamp === "object") {
          campaign = normalizeCampaignObj(remoteCamp, campaign);
        }
      }

      return res.json({
        success: true,
        authoritative: true,
        source: "disk",
        githubConfigured: Boolean(ghCfg),
        artifacts,
        specimens,
        campaign,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: String(err?.message || "Failed to read repo artifacts") });
    }
  });

  // POST /api/repo-artifacts/save-artifact
  router.post("/save-artifact", async (req, res) => {
    try {
      const ghCfg = getGitHubSyncConfig();
      const incoming = req.body?.artifact || req.body;
      if (!incoming || typeof incoming !== "object") {
        return res.status(400).json({ error: "Missing artifact payload" });
      }

      const hasIncomingId = typeof incoming.id === "string" && incoming.id.trim().length > 0;
      let existingFolder = hasIncomingId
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

      if (ghCfg && (process.env.VERCEL || !existingFolder)) {
        const remoteMatch = hasIncomingId
          ? await findArtifactInGitHub(ghCfg, incoming.id)
          : await findArtifactInGitHub(ghCfg, incoming.artifactId);
        if (remoteMatch) {
          if (!existingFolder) existingFolder = remoteMatch.folder;
          if (process.env.VERCEL || Object.keys(existingJson).length === 0) {
            existingJson = remoteMatch.json || existingJson;
          }
        } else if (process.env.VERCEL && existingFolder) {
          const remoteJson = await fetchGitHubFileJson(ghCfg, `src/Artifacts/${existingFolder}/artifact.json`);
          if (remoteJson && typeof remoteJson === "object") {
            existingJson = remoteJson;
          }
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

      const jsonStr = JSON.stringify(mergedJson, null, 2);
      const repoRelJson = `src/Artifacts/${artFolder}/artifact.json`;
      stagedWrites.unshift({ relPath: repoRelJson, buffer: Buffer.from(jsonStr, "utf-8") });

      const commitMsg = `chore(artifacts): save ${mergedJson.name || mergedJson.artifactId || artFolder}`;
      const { storageTarget, githubConfigured } = await persistRepoFiles(rootDir, stagedWrites, commitMsg);
      options.onRepoMutated?.(stagedWrites.map((w) => w.relPath));

      const useRemoteProxy = Boolean(process.env.VERCEL);
      const responseArtifact = {
        ...mergedJson,
        graphic: rewriteRemoteUploadRef(mergedJson.graphic, useRemoteProxy),
        thumbnailImage: rewriteRemoteUploadRef(mergedJson.thumbnailImage, useRemoteProxy),
        images: Array.isArray(mergedJson.images)
          ? mergedJson.images.map((img: any) => rewriteRemoteUploadRef(img, useRemoteProxy))
          : mergedJson.images,
        _repoFolder: artFolder,
      };

      return res.json({
        success: true,
        folder: artFolder,
        storageTarget,
        githubConfigured,
        artifact: responseArtifact,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: String(err?.message || "Failed to save artifact to repo") });
    }
  });

  // POST|DELETE /api/repo-artifacts/delete-artifact
  const handleDeleteArtifactReq = async (req: express.Request, res: express.Response) => {
    try {
      const ghCfg = getGitHubSyncConfig();
      const artifactId = String(req.body?.artifactId || req.query?.artifactId || "").trim();
      if (!artifactId) return res.status(400).json({ error: "Missing artifactId" });

      let artFolder = findArtifactFolderOnDisk(artifactId);
      if (!artFolder && ghCfg) {
        const remoteMatch = await findArtifactInGitHub(ghCfg, artifactId);
        if (remoteMatch) artFolder = remoteMatch.folder;
      }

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
      if (artFolder && ghCfg) {
        githubSynced = await deleteDirectoryFromGitHub(`src/Artifacts/${artFolder}`, commitMsg);
        await deleteDirectoryFromGitHub(`public/uploads/artifacts/${sanitizeRepoSlug(artFolder, "general")}`, commitMsg);
      }

      if ((diskReadOnly || (process.env.VERCEL && !ghCfg) || (!fs.existsSync(repoArtifactsDir) && !ghCfg)) && !githubSynced) {
        return res.status(503).json({
          error:
            "Read-only deployment detected without GitHub credentials. Set GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO env vars or delete via the live Development Server.",
        });
      }

      const localGitCommitted =
        !diskReadOnly && affectedRelPaths.length > 0
          ? await commitLocalGitPathsIfRepo(rootDir, affectedRelPaths, commitMsg)
          : false;
      options.onRepoMutated?.(affectedRelPaths);

      return res.json({
        success: true,
        deletedFolder: artFolder,
        githubConfigured: Boolean(ghCfg),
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
      return res.status(500).json({ error: String(err?.message || "Failed to delete artifact from repo") });
    }
  };
  router.post("/delete-artifact", handleDeleteArtifactReq);
  router.delete("/delete-artifact", handleDeleteArtifactReq);

  // POST /api/repo-artifacts/save-specimen
  router.post("/save-specimen", async (req, res) => {
    try {
      const ghCfg = getGitHubSyncConfig();
      const incoming = req.body?.specimen || req.body;
      if (!incoming || typeof incoming !== "object") {
        return res.status(400).json({ error: "Missing specimen payload" });
      }

      const parentId = String(incoming.parentArtifactId || "");
      let artFolder =
        findArtifactFolderOnDisk(parentId) ||
        findArtifactFolderOnDisk(String(incoming.artifactName || ""));

      let remoteCatalog: Awaited<ReturnType<typeof readCatalogFromGitHub>> | null = null;
      if (ghCfg && (process.env.VERCEL || !artFolder)) {
        remoteCatalog = await readCatalogFromGitHub(ghCfg);
        if (!artFolder && remoteCatalog) {
          const targetLower = parentId.toLowerCase();
          const nameLower = String(incoming.artifactName || "").toLowerCase();
          const matchedArt = remoteCatalog.artifacts.find(
            (a) =>
              a._repoFolder?.toLowerCase() === targetLower ||
              String(a.id || "").toLowerCase() === targetLower ||
              String(a.artifactId || "").toLowerCase() === targetLower ||
              (nameLower && String(a.name || "").toLowerCase() === nameLower)
          );
          if (matchedArt?._repoFolder) artFolder = matchedArt._repoFolder;
        }
      }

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

      if (ghCfg && (!specFolder || process.env.VERCEL)) {
        const catalog = remoteCatalog || (await readCatalogFromGitHub(ghCfg));
        if (catalog) {
          const matchedRemoteSpec = catalog.specimens.find(
            (s) =>
              (s._repoArtifactFolder === artFolder || !specFolder) &&
              ((incoming.id && s.id === incoming.id) ||
                (incoming.sku && s.sku && String(s.sku).toLowerCase() === String(incoming.sku).toLowerCase()))
          );
          if (matchedRemoteSpec) {
            if (!specFolder) specFolder = matchedRemoteSpec._repoSpecimenFolder || null;
            if (process.env.VERCEL || Object.keys(existingSpec).length === 0) {
              existingSpec = matchedRemoteSpec;
            }
          }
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

      const jsonStr = JSON.stringify(mergedSpec, null, 2);
      stagedWrites.unshift({
        relPath: `src/Artifacts/${artFolder}/${specFolder}/${targetJsonFile}`,
        buffer: Buffer.from(jsonStr, "utf-8"),
      });

      // Link specimen id onto parent artifact.json (from GitHub or disk)
      if (mergedSpec.id) {
        let parentJson: any = null;
        if (process.env.VERCEL && ghCfg) {
          parentJson = await fetchGitHubFileJson(ghCfg, `src/Artifacts/${artFolder}/artifact.json`);
        }
        const parentArtJsonPath = path.join(artDir, "artifact.json");
        if (!parentJson && fs.existsSync(parentArtJsonPath)) {
          try {
            parentJson = JSON.parse(fs.readFileSync(parentArtJsonPath, "utf-8"));
          } catch {}
        }
        if (parentJson && typeof parentJson === "object") {
          const ids = Array.isArray(parentJson.specimenIds) ? parentJson.specimenIds : [];
          if (!ids.includes(mergedSpec.id)) {
            parentJson.specimenIds = [...ids, mergedSpec.id];
            stagedWrites.push({
              relPath: `src/Artifacts/${artFolder}/artifact.json`,
              buffer: Buffer.from(JSON.stringify(parentJson, null, 2), "utf-8"),
            });
          }
        }
      }

      const commitMsg = `chore(specimens): save ${mergedSpec.medium || specFolder} under ${artFolder}`;
      const { storageTarget, githubConfigured } = await persistRepoFiles(rootDir, stagedWrites, commitMsg);
      options.onRepoMutated?.(stagedWrites.map((w) => w.relPath));

      const useRemoteProxy = Boolean(process.env.VERCEL);
      return res.json({
        success: true,
        storageTarget,
        githubConfigured,
        specimen: {
          ...mergedSpec,
          images: Array.isArray(mergedSpec.images)
            ? mergedSpec.images.map((img: any) => rewriteRemoteUploadRef(img, useRemoteProxy))
            : mergedSpec.images,
          _repoArtifactFolder: artFolder,
          _repoSpecimenFolder: specFolder,
        },
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: String(err?.message || "Failed to save specimen to repo") });
    }
  });

  // POST|DELETE /api/repo-artifacts/delete-specimen
  const handleDeleteSpecimenReq = async (req: express.Request, res: express.Response) => {
    try {
      const ghCfg = getGitHubSyncConfig();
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

      if (ghCfg && !deletedSpecFolder) {
        const remoteCatalog = await readCatalogFromGitHub(ghCfg);
        const match = remoteCatalog?.specimens.find((s) => s.id === specimenId);
        if (match?._repoArtifactFolder && match?._repoSpecimenFolder) {
          deletedArtFolder = match._repoArtifactFolder;
          deletedSpecFolder = match._repoSpecimenFolder;
          const parentJson = await fetchGitHubFileJson(ghCfg, `src/Artifacts/${deletedArtFolder}/artifact.json`);
          if (parentJson && Array.isArray(parentJson.specimenIds) && parentJson.specimenIds.includes(specimenId)) {
            parentJson.specimenIds = parentJson.specimenIds.filter((id: string) => id !== specimenId);
            updatedParentJsonStr = JSON.stringify(parentJson, null, 2);
          }
        }
      }

      const commitMsg = `chore(specimens): delete ${specimenId}`;
      let githubSynced = false;
      if (deletedArtFolder && deletedSpecFolder && ghCfg) {
        githubSynced = await deleteDirectoryFromGitHub(`src/Artifacts/${deletedArtFolder}/${deletedSpecFolder}`, commitMsg);
        if (updatedParentJsonStr !== null) {
          const parentArtRel = `src/Artifacts/${deletedArtFolder}/artifact.json`;
          await upsertFileToGitHub(parentArtRel, Buffer.from(updatedParentJsonStr, "utf-8"), commitMsg);
        }
      }

      if ((diskReadOnly || (process.env.VERCEL && !ghCfg) || (!fs.existsSync(repoArtifactsDir) && !ghCfg)) && !githubSynced) {
        return res.status(503).json({
          error:
            "Read-only deployment detected without GitHub credentials. Set GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO env vars or delete via the live Development Server.",
        });
      }

      const localGitCommitted =
        !diskReadOnly && affectedRelPaths.length > 0
          ? await commitLocalGitPathsIfRepo(rootDir, affectedRelPaths, commitMsg)
          : false;
      options.onRepoMutated?.(affectedRelPaths);

      return res.json({
        success: true,
        deletedSpecimenId: specimenId,
        githubConfigured: Boolean(ghCfg),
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
      return res.status(500).json({ error: String(err?.message || "Failed to delete specimen from repo") });
    }
  };
  router.post("/delete-specimen", handleDeleteSpecimenReq);
  router.delete("/delete-specimen", handleDeleteSpecimenReq);

  // POST /api/repo-artifacts/campaign
  router.post("/campaign", async (req, res) => {
    try {
      const ghCfg = getGitHubSyncConfig();
      const body = req.body?.campaign || req.body;
      if (!body || typeof body !== "object") {
        return res.status(400).json({ error: "Missing campaign payload" });
      }

      let existing = readCampaignFromDisk();
      if (process.env.VERCEL && ghCfg) {
        const remoteExisting = await fetchGitHubFileJson(ghCfg, "src/Artifacts/site-campaign.json");
        if (remoteExisting && typeof remoteExisting === "object") {
          existing = normalizeCampaignObj(remoteExisting, existing);
        }
      }

      const nextCampaign = {
        enabled: typeof body.enabled === "boolean" ? body.enabled : existing.enabled,
        targetArtifactId:
          typeof body.targetArtifactId === "string" ? body.targetArtifactId : existing.targetArtifactId,
        bannerText: typeof body.bannerText === "string" ? body.bannerText : existing.bannerText,
        updatedAt: Date.now(),
      };
      const jsonStr = JSON.stringify(nextCampaign, null, 2) + "\n";
      const commitMsg = `chore(campaign): ${nextCampaign.enabled ? "enable" : "disable"} site-wide coming soon drop mode`;

      const { storageTarget, githubConfigured } = await persistRepoFiles(
        rootDir,
        [{ relPath: "src/Artifacts/site-campaign.json", buffer: Buffer.from(jsonStr, "utf-8") }],
        commitMsg
      );
      options.onRepoMutated?.(["src/Artifacts/site-campaign.json"]);

      return res.json({
        success: true,
        campaign: nextCampaign,
        storageTarget,
        githubConfigured,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: String(err?.message || "Failed to save site campaign to repo") });
    }
  });

  return router;
}
