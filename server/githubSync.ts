import crypto from "crypto";
import fs from "fs";
import path from "path";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const USER_AGENT = "symbolic-studio-server";
const BLOB_UPLOAD_CONCURRENCY = 5;
const REQUEST_TIMEOUT_MS = 45_000;

const SAFE_OWNER_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const SAFE_REPO_REGEX = /^[a-zA-Z0-9._-]{1,100}$/;
const SAFE_BRANCH_REGEX = /^[a-zA-Z0-9._/-]{1,120}$/;
const ALLOWED_IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|svg|gif|avif)$/i;
const ALLOWED_JSON_EXT_REGEX = /\.json$/i;

export interface GitHubConfigStatus {
  configured: boolean;
  owner: string | null;
  repo: string | null;
  branch: string;
  missing: string[];
  configError?: string;
}

export interface GitHubWorkspaceDiffSummary {
  totalLocal: number;
  inSyncCount: number;
  toUploadCount: number;
  toDeleteCount: number;
  toUpload: string[];
  toDelete: string[];
  truncated?: boolean;
}

export interface GitHubVerifyResult extends GitHubConfigStatus {
  verified: boolean;
  canPush?: boolean;
  defaultBranch?: string;
  headSha?: string;
  repoUrl?: string;
  diff?: GitHubWorkspaceDiffSummary;
  error?: string;
}

export interface GitHubFileUpsert {
  repoPath: string;
  content: Buffer | string;
}

export interface GitHubCommitRequest {
  message: string;
  upserts?: GitHubFileUpsert[];
  deletePaths?: string[];
  deletePrefixes?: string[];
  inspectRemoteTree?: boolean;
}

export interface GitHubSyncProgress {
  phase: "scanning" | "fetching_tree" | "uploading_blobs" | "committing" | "done" | "error";
  completed: number;
  total: number;
  label: string;
}

export interface GitHubCommitResult {
  enabled: boolean;
  committed: boolean;
  noChanges?: boolean;
  sha?: string;
  commitUrl?: string;
  branch?: string;
  filesChanged?: number;
  uploadedFiles?: string[];
  deletedFiles?: string[];
  skippedCount?: number;
  message?: string;
  error?: string;
  timestamp: number;
}

interface ResolvedGitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

interface PreparedUpsert {
  repoPath: string;
  buffer: Buffer;
  blobSha: string;
}

interface RemoteTreeSnapshot {
  latestCommitSha: string;
  baseTreeSha: string;
  blobShaByPath: Map<string, string>;
  truncated: boolean;
}

function redactSecrets(input: string): string {
  return String(input || "")
    .replace(/github_pat_[A-Za-z0-9_]+/g, "[REDACTED]")
    .replace(/gh[pousr]_[A-Za-z0-9]+/g, "[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
}

function parseOwnerAndRepo(
  rawOwner?: string,
  rawRepo?: string
): { owner: string; repo: string } {
  let owner = (rawOwner || "").trim().replace(/^@/, "");
  let repo = (rawRepo || "").trim();

  const urlMatch = repo.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (urlMatch) {
    if (!owner) owner = urlMatch[1].trim();
    repo = urlMatch[2].trim();
  } else if (repo.includes("/")) {
    const parts = repo.split("/").filter(Boolean);
    if (parts.length >= 2) {
      if (!owner) owner = parts[0].trim();
      repo = parts[1].trim();
    }
  }

  repo = repo.replace(/\.git$/i, "").replace(/\/+$/, "");
  owner = owner.replace(/\/+$/, "");

  return { owner, repo };
}

function resolveGitHubConfig(): {
  config: ResolvedGitHubConfig | null;
  status: GitHubConfigStatus;
} {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const { owner, repo } = parseOwnerAndRepo(
    process.env.GITHUB_OWNER,
    process.env.GITHUB_REPO
  );
  const branch =
    (process.env.GITHUB_BRANCH || "main")
      .trim()
      .replace(/^refs\/heads\//, "") || "main";

  const missing: string[] = [];
  if (!token) missing.push("GITHUB_TOKEN");
  if (!owner) missing.push("GITHUB_OWNER");
  if (!repo) missing.push("GITHUB_REPO");

  if (missing.length > 0) {
    return {
      config: null,
      status: {
        configured: false,
        owner: owner || null,
        repo: repo || null,
        branch,
        missing,
      },
    };
  }

  if (!SAFE_OWNER_REGEX.test(owner)) {
    return {
      config: null,
      status: {
        configured: false,
        owner: null,
        repo: null,
        branch,
        missing: [],
        configError: "Invalid GITHUB_OWNER format.",
      },
    };
  }

  if (!SAFE_REPO_REGEX.test(repo) || repo === "." || repo === "..") {
    return {
      config: null,
      status: {
        configured: false,
        owner,
        repo: null,
        branch,
        missing: [],
        configError: "Invalid GITHUB_REPO format.",
      },
    };
  }

  if (
    !SAFE_BRANCH_REGEX.test(branch) ||
    branch.includes("..") ||
    branch.startsWith("/") ||
    branch.endsWith("/")
  ) {
    return {
      config: null,
      status: {
        configured: false,
        owner,
        repo,
        branch: "main",
        missing: [],
        configError: "Invalid GITHUB_BRANCH format.",
      },
    };
  }

  return {
    config: { token, owner, repo, branch },
    status: {
      configured: true,
      owner,
      repo,
      branch,
      missing: [],
    },
  };
}

export function getGitHubConfigStatus(): GitHubConfigStatus {
  return resolveGitHubConfig().status;
}

function normalizeRepoPath(rawPath: string): string | null {
  if (!rawPath || typeof rawPath !== "string") return null;
  if (rawPath.includes("\0") || rawPath.includes("\\")) return null;
  const normalized = rawPath.replace(/^\/+/, "").trim();
  if (!normalized || normalized.endsWith("/")) return null;
  const segments = normalized.split("/");
  if (segments.some((s) => !s || s === "." || s === "..")) return null;
  return normalized;
}

function isAllowedUpsertPath(repoPath: string): boolean {
  if (repoPath === "public/hero-config.json") return true;
  if (repoPath === "public/coming-soon-config.json") return true;
  if (repoPath.startsWith("public/uploads/hero/")) {
    const rest = repoPath.slice("public/uploads/hero/".length);
    return !rest.includes("/") && ALLOWED_IMAGE_EXT_REGEX.test(rest);
  }
  if (repoPath.startsWith("src/Artifacts/")) {
    const rest = repoPath.slice("src/Artifacts/".length);
    const parts = rest.split("/");
    if (parts.length < 2 || parts.length > 5) return false;
    if (parts.slice(0, -1).some((p) => !p || p.startsWith("_") || p.startsWith("."))) return false;
    const filename = parts[parts.length - 1];
    const isJsonOrImg =
      ALLOWED_JSON_EXT_REGEX.test(filename) || ALLOWED_IMAGE_EXT_REGEX.test(filename);
    if (!isJsonOrImg) return false;

    if (parts.length === 2 || parts.length === 3) return true;
    if (parts.length === 4 && parts[1].toLowerCase() === "variants") return true;
    if (
      parts.length === 5 &&
      parts[1].toLowerCase() === "variants" &&
      parts[3].toLowerCase() === "previews" &&
      ALLOWED_IMAGE_EXT_REGEX.test(filename)
    ) {
      return true;
    }
    return false;
  }
  return false;
}

function isAllowedDeletePath(repoPath: string): boolean {
  if (isAllowedUpsertPath(repoPath)) return true;
  // Also allow cleaning up any leftover files inside a deleted artifact/specimen/variant subfolder
  if (repoPath.startsWith("src/Artifacts/")) {
    if (repoPath.toLowerCase() === "src/artifacts/readme.md") return false;
    const rest = repoPath.slice("src/Artifacts/".length);
    const parts = rest.split("/");
    if (parts.length >= 2 && !parts[0].startsWith("_") && !parts[0].startsWith(".")) {
      return true;
    }
  }
  return false;
}

function isAllowedDeletePrefix(rawPrefix: string): string | null {
  const cleaned = normalizeRepoPath(rawPrefix.replace(/\/+$/, ""));
  if (!cleaned) return null;
  if (!cleaned.startsWith("src/Artifacts/")) return null;
  const rest = cleaned.slice("src/Artifacts/".length);
  const parts = rest.split("/");
  if (parts.some((p) => p.startsWith("_") || p.startsWith("."))) return null;
  if (parts.length === 1 || parts.length === 2) return cleaned;
  if (parts.length === 3 && parts[1].toLowerCase() === "variants") return cleaned;
  return null;
}

function computeGitBlobSha(buffer: Buffer): string {
  const header = Buffer.from(`blob ${buffer.length}\0`, "utf-8");
  return crypto.createHash("sha1").update(header).update(buffer).digest("hex");
}

function encodeBranchRef(branch: string): string {
  return branch
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function githubFetch(
  config: ResolvedGitHubConfig,
  apiPath: string,
  options: RequestInit = {},
  retryTransient: boolean = true
): Promise<{ ok: boolean; status: number; data: any; errorMessage?: string }> {
  const url = `${GITHUB_API_BASE}${apiPath}`;
  const maxAttempts = retryTransient ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${config.token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": GITHUB_API_VERSION,
          "User-Agent": USER_AGENT,
          ...(options.body ? { "Content-Type": "application/json" } : {}),
          ...(options.headers || {}),
        },
      });

      const text = await response.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { raw: text };
      }

      if (!response.ok) {
        const isTransient =
          response.status === 429 ||
          response.status === 500 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504;
        if (isTransient && attempt < maxAttempts) {
          await sleep(600 * attempt);
          continue;
        }

        const apiMsg = data?.message || `GitHub API error (HTTP ${response.status})`;
        let friendly = redactSecrets(apiMsg);
        if (response.status === 401) {
          friendly = "GitHub token rejected (401). Check that GITHUB_TOKEN is valid and not expired.";
        } else if (response.status === 403) {
          friendly = `GitHub access denied (403): ${friendly}. Ensure your fine-grained token has Repository access to ${config.owner}/${config.repo} and Contents: Read and write.`;
        } else if (response.status === 404) {
          friendly = `Repository or branch not found (404): ${config.owner}/${config.repo} (${config.branch}). Verify GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH, and token repo access.`;
        }
        return { ok: false, status: response.status, data, errorMessage: friendly };
      }

      return { ok: true, status: response.status, data };
    } catch (err: any) {
      if (attempt < maxAttempts) {
        await sleep(500 * attempt);
        continue;
      }
      const msg =
        err?.name === "AbortError"
          ? `GitHub API request timed out after ${Math.round(REQUEST_TIMEOUT_MS / 1000)}s.`
          : redactSecrets(err?.message || "Network error calling GitHub API.");
      return { ok: false, status: 0, data: null, errorMessage: msg };
    } finally {
      clearTimeout(timeout);
    }
  }

  return { ok: false, status: 0, data: null, errorMessage: "GitHub API request failed." };
}

async function fetchRemoteTreeSnapshot(
  config: ResolvedGitHubConfig,
  includeRecursiveTree: boolean
): Promise<{ snapshot?: RemoteTreeSnapshot; error?: string }> {
  const repoBase = `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const branchRef = encodeBranchRef(config.branch);

  const refRes = await githubFetch(config, `${repoBase}/git/ref/heads/${branchRef}`);
  if (!refRes.ok) {
    return { error: refRes.errorMessage };
  }
  const latestCommitSha: string = refRes.data?.object?.sha;
  if (!latestCommitSha) {
    return { error: "Could not resolve latest branch commit SHA." };
  }

  const commitRes = await githubFetch(
    config,
    `${repoBase}/git/commits/${encodeURIComponent(latestCommitSha)}`
  );
  if (!commitRes.ok) {
    return { error: commitRes.errorMessage };
  }
  const baseTreeSha: string = commitRes.data?.tree?.sha;
  if (!baseTreeSha) {
    return { error: "Could not resolve base tree SHA." };
  }

  const blobShaByPath = new Map<string, string>();
  let truncated = false;

  if (includeRecursiveTree) {
    const treeRes = await githubFetch(
      config,
      `${repoBase}/git/trees/${encodeURIComponent(baseTreeSha)}?recursive=1`
    );
    if (!treeRes.ok) {
      return { error: treeRes.errorMessage };
    }
    truncated = Boolean(treeRes.data?.truncated);
    const items: any[] = Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [];
    for (const item of items) {
      if (item?.type === "blob" && typeof item.path === "string" && typeof item.sha === "string") {
        blobShaByPath.set(item.path, item.sha);
      }
    }
  }

  return {
    snapshot: {
      latestCommitSha,
      baseTreeSha,
      blobShaByPath,
      truncated,
    },
  };
}

const WORKSPACE_IGNORE_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".git",
  ".aistudio",
  ".vercel",
  ".firebase",
  ".next",
  ".turbo",
]);

const WORKSPACE_IGNORE_REL_PREFIXES = ["public/assets/aistudio"];
const WORKSPACE_IGNORE_FILES = new Set([".DS_Store", "Thumbs.db"]);
const MAX_WORKSPACE_BLOB_BYTES = 25 * 1024 * 1024;

function shouldIgnoreWorkspaceEntry(relPath: string, name: string, isDir: boolean): boolean {
  if (isDir) {
    if (WORKSPACE_IGNORE_DIRS.has(name)) return true;
    return WORKSPACE_IGNORE_REL_PREFIXES.some(
      (prefix) => relPath === prefix || relPath.startsWith(`${prefix}/`)
    );
  }
  if (WORKSPACE_IGNORE_FILES.has(name)) return true;
  if (name.endsWith(".log")) return true;
  if (name.startsWith(".env") && name !== ".env.example") return true;
  return false;
}

function collectLocalWorkspaceFiles(workspaceRoot: string): {
  hasArtifactsDir: boolean;
  upserts: PreparedUpsert[];
  localArtifactPaths: Set<string>;
  localArtifactFolders: Set<string>;
  localSpecimenFolders: Set<string>;
  localVariantFolders: Set<string>;
} {
  const root = path.resolve(workspaceRoot);
  const upserts: PreparedUpsert[] = [];
  const seenRepoPaths = new Set<string>();
  const localArtifactPaths = new Set<string>();
  const localArtifactFolders = new Set<string>();
  const localSpecimenFolders = new Set<string>();
  const localVariantFolders = new Set<string>();

  const pushFile = (fullPath: string, repoPath: string, isArtifactFile = false) => {
    if (seenRepoPaths.has(repoPath)) return;
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile() || stat.size > MAX_WORKSPACE_BLOB_BYTES) return;
      const buffer = fs.readFileSync(fullPath);
      upserts.push({ repoPath, buffer, blobSha: computeGitBlobSha(buffer) });
      seenRepoPaths.add(repoPath);
      if (isArtifactFile) {
        localArtifactPaths.add(repoPath);
      }
    } catch {}
  };

  const artifactsRoot = path.resolve(root, "src", "Artifacts");
  const hasArtifactsDir = fs.existsSync(artifactsRoot);
  if (hasArtifactsDir) {
    const readmePath = path.resolve(artifactsRoot, "README.md");
    if (fs.existsSync(readmePath)) {
      pushFile(readmePath, "src/Artifacts/README.md");
    }

    const artEntries = fs.readdirSync(artifactsRoot, { withFileTypes: true });
    for (const artEntry of artEntries) {
      if (!artEntry.isDirectory() || artEntry.name.startsWith("_") || artEntry.name.startsWith(".")) {
        continue;
      }
      const artDir = path.resolve(artifactsRoot, artEntry.name);
      if (!artDir.startsWith(artifactsRoot + path.sep)) continue;
      localArtifactFolders.add(artEntry.name);

      const artFiles = fs.readdirSync(artDir, { withFileTypes: true });
      for (const item of artFiles) {
        if (item.name.startsWith(".") || item.name.startsWith("_")) continue;
        if (item.isFile()) {
          if (!ALLOWED_JSON_EXT_REGEX.test(item.name) && !ALLOWED_IMAGE_EXT_REGEX.test(item.name)) {
            continue;
          }
          const repoPath = `src/Artifacts/${artEntry.name}/${item.name}`;
          if (isAllowedUpsertPath(repoPath)) {
            const full = path.resolve(artDir, item.name);
            if (!full.startsWith(artDir + path.sep)) continue;
            pushFile(full, repoPath, true);
          }
        } else if (item.isDirectory() && item.name.toLowerCase() === "variants") {
          const variantsRootDir = path.resolve(artDir, item.name);
          if (!variantsRootDir.startsWith(artDir + path.sep)) continue;
          const varSubEntries = fs.readdirSync(variantsRootDir, { withFileTypes: true });
          for (const varEntry of varSubEntries) {
            if (!varEntry.isDirectory() || varEntry.name.startsWith(".") || varEntry.name.startsWith("_")) {
              continue;
            }
            const varDir = path.resolve(variantsRootDir, varEntry.name);
            if (!varDir.startsWith(variantsRootDir + path.sep)) continue;
            localVariantFolders.add(`${artEntry.name}/${varEntry.name}`);

            const varFiles = fs.readdirSync(varDir, { withFileTypes: true });
            for (const vf of varFiles) {
              if (vf.name.startsWith(".") || vf.name.startsWith("_")) continue;
              if (vf.isFile()) {
                if (!ALLOWED_JSON_EXT_REGEX.test(vf.name) && !ALLOWED_IMAGE_EXT_REGEX.test(vf.name)) {
                  continue;
                }
                const repoPath = `src/Artifacts/${artEntry.name}/${item.name}/${varEntry.name}/${vf.name}`;
                if (isAllowedUpsertPath(repoPath)) {
                  const full = path.resolve(varDir, vf.name);
                  if (!full.startsWith(varDir + path.sep)) continue;
                  pushFile(full, repoPath, true);
                }
              } else if (vf.isDirectory() && vf.name.toLowerCase() === "previews") {
                const previewsDir = path.resolve(varDir, vf.name);
                if (!previewsDir.startsWith(varDir + path.sep)) continue;
                for (const pf of fs.readdirSync(previewsDir, { withFileTypes: true })) {
                  if (!pf.isFile() || pf.name.startsWith(".") || pf.name.startsWith("_")) continue;
                  if (!ALLOWED_IMAGE_EXT_REGEX.test(pf.name)) continue;
                  const repoPath = `src/Artifacts/${artEntry.name}/${item.name}/${varEntry.name}/${vf.name}/${pf.name}`;
                  if (isAllowedUpsertPath(repoPath)) {
                    const full = path.resolve(previewsDir, pf.name);
                    if (!full.startsWith(previewsDir + path.sep)) continue;
                    pushFile(full, repoPath, true);
                  }
                }
              }
            }
          }
        } else if (item.isDirectory()) {
          const specDir = path.resolve(artDir, item.name);
          if (!specDir.startsWith(artDir + path.sep)) continue;
          localSpecimenFolders.add(`${artEntry.name}/${item.name}`);

          const specFiles = fs.readdirSync(specDir, { withFileTypes: true });
          for (const sf of specFiles) {
            if (!sf.isFile() || sf.name.startsWith(".") || sf.name.startsWith("_")) continue;
            if (!ALLOWED_JSON_EXT_REGEX.test(sf.name) && !ALLOWED_IMAGE_EXT_REGEX.test(sf.name)) {
              continue;
            }
            const repoPath = `src/Artifacts/${artEntry.name}/${item.name}/${sf.name}`;
            if (isAllowedUpsertPath(repoPath)) {
              const full = path.resolve(specDir, sf.name);
              if (!full.startsWith(specDir + path.sep)) continue;
              pushFile(full, repoPath, true);
            }
          }
        }
      }
    }
  }

  // Walk the rest of the workspace (source code, server, api, scripts, public assets, configs)
  const walkProject = (dirPath: string, relDir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (relPath === "src/Artifacts") continue; // Handled above with artifact/variant rules
        if (shouldIgnoreWorkspaceEntry(relPath, entry.name, true)) continue;
        const nextDir = path.resolve(dirPath, entry.name);
        if (!nextDir.startsWith(root + path.sep)) continue;
        walkProject(nextDir, relPath);
      } else if (entry.isFile()) {
        if (shouldIgnoreWorkspaceEntry(relPath, entry.name, false)) continue;
        const full = path.resolve(dirPath, entry.name);
        if (!full.startsWith(root + path.sep)) continue;
        pushFile(full, relPath, false);
      }
    }
  };

  walkProject(root, "");

  return {
    hasArtifactsDir,
    upserts,
    localArtifactPaths,
    localArtifactFolders,
    localSpecimenFolders,
    localVariantFolders,
  };
}

function computeWorkspaceDeletes(
  blobShaByPath: Map<string, string>,
  localArtifactPaths: Set<string>,
  localArtifactFolders: Set<string>,
  localSpecimenFolders: Set<string>,
  localVariantFolders: Set<string>
): string[] {
  const deletePaths: string[] = [];
  for (const remotePath of blobShaByPath.keys()) {
    if (!remotePath.startsWith("src/Artifacts/")) continue;
    if (remotePath.toLowerCase() === "src/artifacts/readme.md") continue;
    const rest = remotePath.slice("src/Artifacts/".length);
    const parts = rest.split("/");
    if (parts.length < 2) continue;
    const artFolder = parts[0];
    if (artFolder.startsWith("_") || artFolder.startsWith(".")) continue;

    // Entire artifact folder was removed locally -> delete everything inside it on GitHub
    if (!localArtifactFolders.has(artFolder)) {
      if (isAllowedDeletePath(remotePath)) deletePaths.push(remotePath);
      continue;
    }

    // Dedicated variant subfolder was removed locally -> delete everything inside it on GitHub
    if (parts.length >= 4 && parts[1].toLowerCase() === "variants") {
      const varKey = `${artFolder}/${parts[2]}`;
      if (!parts[2].startsWith("_") && !parts[2].startsWith(".") && !localVariantFolders.has(varKey)) {
        if (isAllowedDeletePath(remotePath)) deletePaths.push(remotePath);
        continue;
      }
    }

    // Entire specimen subfolder was removed locally -> delete everything inside it on GitHub
    if (parts.length >= 3 && parts[1].toLowerCase() !== "variants") {
      const specKey = `${artFolder}/${parts[1]}`;
      if (!parts[1].startsWith("_") && !parts[1].startsWith(".") && !localSpecimenFolders.has(specKey)) {
        if (isAllowedDeletePath(remotePath)) deletePaths.push(remotePath);
        continue;
      }
    }

    // Individual JSON/image file deleted locally inside an existing folder
    if (isAllowedUpsertPath(remotePath) && !localArtifactPaths.has(remotePath)) {
      deletePaths.push(remotePath);
    }
  }
  return deletePaths;
}

/**
 * Helper used by individual artifact/specimen save routes so existing local images
 * in the folder are also automatically verified & healed onto GitHub if missing,
 * without re-uploading any blob whose SHA-1 already matches GitHub.
 */
export function collectLocalArtifactFolderUpserts(
  artifactsRoot: string,
  artifactFolder: string,
  includeSpecimenFolder?: string
): GitHubFileUpsert[] {
  const results: GitHubFileUpsert[] = [];
  const seen = new Set<string>();
  const root = path.resolve(artifactsRoot);

  const addFile = (fullPath: string, repoPath: string) => {
    if (seen.has(repoPath) || !isAllowedUpsertPath(repoPath)) return;
    const resolved = path.resolve(fullPath);
    if (!resolved.startsWith(root + path.sep)) return;
    if (!fs.existsSync(resolved)) return;
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) return;
      results.push({ repoPath, content: fs.readFileSync(resolved) });
      seen.add(repoPath);
    } catch {}
  };

  const artDir = path.resolve(root, artifactFolder);
  if (artDir.startsWith(root + path.sep) && fs.existsSync(artDir)) {
    try {
      for (const entry of fs.readdirSync(artDir, { withFileTypes: true })) {
        if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
        if (entry.isFile()) {
          if (!ALLOWED_JSON_EXT_REGEX.test(entry.name) && !ALLOWED_IMAGE_EXT_REGEX.test(entry.name)) {
            continue;
          }
          addFile(path.join(artDir, entry.name), `src/Artifacts/${artifactFolder}/${entry.name}`);
        } else if (!includeSpecimenFolder && entry.isDirectory() && entry.name.toLowerCase() === "variants") {
          const variantsDir = path.join(artDir, entry.name);
          for (const varEntry of fs.readdirSync(variantsDir, { withFileTypes: true })) {
            if (!varEntry.isDirectory() || varEntry.name.startsWith(".") || varEntry.name.startsWith("_")) {
              continue;
            }
            const varDir = path.join(variantsDir, varEntry.name);
            for (const vf of fs.readdirSync(varDir, { withFileTypes: true })) {
              if (vf.name.startsWith(".") || vf.name.startsWith("_")) continue;
              if (vf.isFile()) {
                if (!ALLOWED_JSON_EXT_REGEX.test(vf.name) && !ALLOWED_IMAGE_EXT_REGEX.test(vf.name)) {
                  continue;
                }
                addFile(
                  path.join(varDir, vf.name),
                  `src/Artifacts/${artifactFolder}/${entry.name}/${varEntry.name}/${vf.name}`
                );
              } else if (vf.isDirectory() && vf.name.toLowerCase() === "previews") {
                const previewsDir = path.join(varDir, vf.name);
                for (const pf of fs.readdirSync(previewsDir, { withFileTypes: true })) {
                  if (!pf.isFile() || pf.name.startsWith(".") || pf.name.startsWith("_")) continue;
                  if (!ALLOWED_IMAGE_EXT_REGEX.test(pf.name)) continue;
                  addFile(
                    path.join(previewsDir, pf.name),
                    `src/Artifacts/${artifactFolder}/${entry.name}/${varEntry.name}/${vf.name}/${pf.name}`
                  );
                }
              }
            }
          }
        }
      }
    } catch {}
  }

  if (includeSpecimenFolder) {
    const specDir = path.resolve(root, artifactFolder, includeSpecimenFolder);
    if (specDir.startsWith(root + path.sep) && fs.existsSync(specDir)) {
      try {
        for (const entry of fs.readdirSync(specDir, { withFileTypes: true })) {
          if (!entry.isFile() || entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
          if (!ALLOWED_JSON_EXT_REGEX.test(entry.name) && !ALLOWED_IMAGE_EXT_REGEX.test(entry.name)) {
            continue;
          }
          addFile(
            path.join(specDir, entry.name),
            `src/Artifacts/${artifactFolder}/${includeSpecimenFolder}/${entry.name}`
          );
        }
      } catch {}
    }
  }

  return results;
}

export async function verifyGitHubAccess(workspaceRoot?: string): Promise<GitHubVerifyResult> {
  const { config, status } = resolveGitHubConfig();
  if (!config) {
    return {
      ...status,
      verified: false,
      error:
        status.configError ||
        `Missing required server env var(s): ${status.missing.join(", ")}`,
    };
  }

  const repoPath = `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const repoRes = await githubFetch(config, repoPath);
  if (!repoRes.ok) {
    return {
      ...status,
      verified: false,
      error: repoRes.errorMessage,
    };
  }

  const defaultBranch = repoRes.data?.default_branch || "main";
  const repoUrl = `https://github.com/${config.owner}/${config.repo}`;

  // Fetch branch ref + recursive tree (for pending diff check)
  const treeResult = await fetchRemoteTreeSnapshot(config, Boolean(workspaceRoot));
  if (treeResult.error || !treeResult.snapshot) {
    return {
      ...status,
      verified: false,
      defaultBranch,
      repoUrl,
      error: treeResult.error?.includes("(404)")
        ? `Branch "${config.branch}" not found on ${config.owner}/${config.repo}. Default branch is "${defaultBranch}".`
        : treeResult.error,
    };
  }

  let diff: GitHubWorkspaceDiffSummary | undefined;
  if (workspaceRoot) {
    const local = collectLocalWorkspaceFiles(workspaceRoot);
    if (local.hasArtifactsDir || local.upserts.length > 0) {
      const toUpload: string[] = [];
      let inSyncCount = 0;
      for (const item of local.upserts) {
        const remoteSha = treeResult.snapshot.blobShaByPath.get(item.repoPath);
        if (remoteSha && remoteSha === item.blobSha) {
          inSyncCount++;
        } else {
          toUpload.push(item.repoPath);
        }
      }
      const toDelete = local.hasArtifactsDir
        ? computeWorkspaceDeletes(
            treeResult.snapshot.blobShaByPath,
            local.localArtifactPaths,
            local.localArtifactFolders,
            local.localSpecimenFolders,
            local.localVariantFolders
          )
        : [];
      diff = {
        totalLocal: local.upserts.length,
        inSyncCount,
        toUploadCount: toUpload.length,
        toDeleteCount: toDelete.length,
        toUpload: toUpload.slice(0, 100),
        toDelete: toDelete.slice(0, 100),
        truncated: treeResult.snapshot.truncated,
      };
    }
  }

  // Real write-permission probe (creates a harmless unreferenced 1-byte blob; never touches any branch or commit)
  const writeProbe = await githubFetch(
    config,
    `${repoPath}/git/blobs`,
    {
      method: "POST",
      body: JSON.stringify({ content: "IA==", encoding: "base64" }),
    },
    false
  );

  if (!writeProbe.ok) {
    return {
      ...status,
      verified: false,
      canPush: false,
      defaultBranch,
      headSha: treeResult.snapshot.latestCommitSha,
      repoUrl,
      diff,
      error:
        writeProbe.status === 403
          ? `Read-only token (403): token can read ${config.owner}/${config.repo}, but cannot push. On GitHub, edit your fine-grained token → Repository access: Only select repositories (${config.repo}) → Permissions → Contents: Read and write → Save.`
          : writeProbe.errorMessage,
    };
  }

  return {
    ...status,
    verified: true,
    canPush: true,
    defaultBranch,
    headSha: treeResult.snapshot.latestCommitSha,
    repoUrl,
    diff,
  };
}

// Serialize outbound GitHub commits so rapid Studio saves never race on HEAD SHA
let commitQueue: Promise<any> = Promise.resolve();

function enqueueCommit<T>(task: () => Promise<T>): Promise<T> {
  const next = commitQueue.then(task, task);
  commitQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runWorker = async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  };

  const count = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: count }, () => runWorker()));
  return results;
}

async function executeSingleCommitAttempt(
  config: ResolvedGitHubConfig,
  message: string,
  upserts: PreparedUpsert[],
  deletePaths: string[],
  deletePrefixes: string[],
  options: {
    inspectRemoteTree?: boolean;
    preloadedSnapshot?: RemoteTreeSnapshot;
    onProgress?: (p: GitHubSyncProgress) => void;
  } = {}
): Promise<{ result: GitHubCommitResult; retryableConflict?: boolean }> {
  const repoBase = `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const branchRef = encodeBranchRef(config.branch);

  const shouldInspectTree =
    options.inspectRemoteTree !== false ||
    deletePrefixes.length > 0 ||
    deletePaths.length > 0 ||
    upserts.length > 1;

  let snapshot = options.preloadedSnapshot;
  if (!snapshot) {
    options.onProgress?.({
      phase: "fetching_tree",
      completed: 0,
      total: upserts.length,
      label: `Checking ${config.owner}/${config.repo} (${config.branch})...`,
    });
    const fetched = await fetchRemoteTreeSnapshot(config, shouldInspectTree);
    if (fetched.error || !fetched.snapshot) {
      return {
        result: {
          enabled: true,
          committed: false,
          branch: config.branch,
          error: fetched.error || "Failed to read GitHub branch state.",
          timestamp: Date.now(),
        },
      };
    }
    snapshot = fetched.snapshot;
  }

  const { latestCommitSha, baseTreeSha, blobShaByPath } = snapshot;

  // Deduplicate upserts (last write wins)
  const dedupedMap = new Map<string, PreparedUpsert>();
  for (const u of upserts) {
    dedupedMap.set(u.repoPath, u);
  }
  const dedupedUpserts = Array.from(dedupedMap.values());
  const upsertPathSet = new Set(dedupedUpserts.map((u) => u.repoPath));

  // Filter out files whose Git blob SHA-1 already matches GitHub
  const changedUpserts: PreparedUpsert[] = [];
  let skippedCount = 0;
  for (const item of dedupedUpserts) {
    const existingRemoteSha = blobShaByPath.get(item.repoPath);
    if (existingRemoteSha && existingRemoteSha === item.blobSha) {
      skippedCount++;
      continue;
    }
    changedUpserts.push(item);
  }

  // Gather deletions
  const pathsToDelete = new Set<string>();
  for (const p of deletePaths) {
    if (!upsertPathSet.has(p) && blobShaByPath.has(p)) {
      pathsToDelete.add(p);
    }
  }
  for (const prefix of deletePrefixes) {
    const prefixSlash = `${prefix}/`;
    for (const remotePath of blobShaByPath.keys()) {
      if (remotePath.startsWith(prefixSlash) && !upsertPathSet.has(remotePath)) {
        pathsToDelete.add(remotePath);
      }
    }
  }

  if (changedUpserts.length === 0 && pathsToDelete.size === 0) {
    return {
      result: {
        enabled: true,
        committed: false,
        noChanges: true,
        branch: config.branch,
        filesChanged: 0,
        uploadedFiles: [],
        deletedFiles: [],
        skippedCount,
        message: `GitHub is already up to date (${skippedCount} file${skippedCount === 1 ? "" : "s"} in sync).`,
        timestamp: Date.now(),
      },
    };
  }

  // Upload changed blobs in parallel batches
  let uploadedDone = 0;
  options.onProgress?.({
    phase: "uploading_blobs",
    completed: 0,
    total: changedUpserts.length,
    label:
      changedUpserts.length > 0
        ? `Uploading 0/${changedUpserts.length} changed file(s)...`
        : `Removing ${pathsToDelete.size} deleted file(s)...`,
  });

  let firstUploadError: string | null = null;
  const uploadedEntries = await runWithConcurrency(
    changedUpserts,
    BLOB_UPLOAD_CONCURRENCY,
    async (item) => {
      if (firstUploadError) return null;
      const blobRes = await githubFetch(config, `${repoBase}/git/blobs`, {
        method: "POST",
        body: JSON.stringify({
          content: item.buffer.toString("base64"),
          encoding: "base64",
        }),
      });
      if (!blobRes.ok || !blobRes.data?.sha) {
        if (!firstUploadError) {
          firstUploadError =
            blobRes.errorMessage || `Failed to upload blob for ${item.repoPath}`;
        }
        return null;
      }
      uploadedDone++;
      options.onProgress?.({
        phase: "uploading_blobs",
        completed: uploadedDone,
        total: changedUpserts.length,
        label: `Uploaded ${uploadedDone}/${changedUpserts.length} file(s)...`,
      });
      return {
        path: item.repoPath,
        mode: "100644" as const,
        type: "blob" as const,
        sha: String(blobRes.data.sha),
      };
    }
  );

  if (firstUploadError) {
    return {
      result: {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: firstUploadError,
        timestamp: Date.now(),
      },
    };
  }

  const treeEntries: Array<{
    path: string;
    mode: "100644";
    type: "blob";
    sha: string | null;
  }> = [];

  const uploadedFiles: string[] = [];
  for (const entry of uploadedEntries) {
    if (entry) {
      treeEntries.push(entry);
      uploadedFiles.push(entry.path);
    }
  }

  const deletedFiles: string[] = [];
  for (const delPath of pathsToDelete) {
    treeEntries.push({
      path: delPath,
      mode: "100644",
      type: "blob",
      sha: null,
    });
    deletedFiles.push(delPath);
  }

  options.onProgress?.({
    phase: "committing",
    completed: changedUpserts.length,
    total: changedUpserts.length,
    label: `Creating commit for ${treeEntries.length} change(s)...`,
  });

  // Create new tree
  const newTreeRes = await githubFetch(config, `${repoBase}/git/trees`, {
    method: "POST",
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeEntries,
    }),
  });
  if (!newTreeRes.ok || !newTreeRes.data?.sha) {
    return {
      result: {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: newTreeRes.errorMessage || "Failed to create GitHub tree.",
        timestamp: Date.now(),
      },
    };
  }

  const newTreeSha: string = newTreeRes.data.sha;
  if (newTreeSha === baseTreeSha) {
    return {
      result: {
        enabled: true,
        committed: false,
        noChanges: true,
        branch: config.branch,
        filesChanged: 0,
        uploadedFiles: [],
        deletedFiles: [],
        skippedCount,
        message: "GitHub is already up to date.",
        timestamp: Date.now(),
      },
    };
  }

  // Create commit
  const safeMessage = String(message || "chore(studio): update content")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 160);

  const newCommitRes = await githubFetch(config, `${repoBase}/git/commits`, {
    method: "POST",
    body: JSON.stringify({
      message: safeMessage,
      tree: newTreeSha,
      parents: [latestCommitSha],
    }),
  });
  if (!newCommitRes.ok || !newCommitRes.data?.sha) {
    return {
      result: {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: newCommitRes.errorMessage || "Failed to create GitHub commit.",
        timestamp: Date.now(),
      },
    };
  }
  const newCommitSha: string = newCommitRes.data.sha;

  // Fast-forward branch ref
  const patchRefRes = await githubFetch(
    config,
    `${repoBase}/git/refs/heads/${branchRef}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        sha: newCommitSha,
        force: false,
      }),
    },
    false
  );

  if (!patchRefRes.ok) {
    if (patchRefRes.status === 422) {
      return {
        retryableConflict: true,
        result: {
          enabled: true,
          committed: false,
          branch: config.branch,
          error: "Branch was updated remotely during commit. Please retry.",
          timestamp: Date.now(),
        },
      };
    }
    return {
      result: {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: patchRefRes.errorMessage || "Failed to update branch ref.",
        timestamp: Date.now(),
      },
    };
  }

  return {
    result: {
      enabled: true,
      committed: true,
      sha: newCommitSha,
      commitUrl: `https://github.com/${config.owner}/${config.repo}/commit/${newCommitSha}`,
      branch: config.branch,
      filesChanged: treeEntries.length,
      uploadedFiles: uploadedFiles.slice(0, 50),
      deletedFiles: deletedFiles.slice(0, 50),
      skippedCount,
      message: safeMessage,
      timestamp: Date.now(),
    },
  };
}

export async function commitChangesToGitHub(
  req: GitHubCommitRequest
): Promise<GitHubCommitResult> {
  const { config, status } = resolveGitHubConfig();
  if (!config) {
    return {
      enabled: false,
      committed: false,
      branch: status.branch,
      error: status.configError,
      message: status.configError
        ? status.configError
        : "Saved locally. Configure GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO to auto-commit.",
      timestamp: Date.now(),
    };
  }

  const validatedUpserts: PreparedUpsert[] = [];
  for (const item of req.upserts || []) {
    const cleanPath = normalizeRepoPath(item.repoPath);
    if (!cleanPath || !isAllowedUpsertPath(cleanPath)) {
      return {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: `Blocked disallowed repository path: ${item.repoPath}`,
        timestamp: Date.now(),
      };
    }
    const buffer = Buffer.isBuffer(item.content)
      ? item.content
      : Buffer.from(String(item.content), "utf-8");
    validatedUpserts.push({
      repoPath: cleanPath,
      buffer,
      blobSha: computeGitBlobSha(buffer),
    });
  }

  const validatedDeletePaths: string[] = [];
  for (const p of req.deletePaths || []) {
    const cleanPath = normalizeRepoPath(p);
    if (!cleanPath || !isAllowedDeletePath(cleanPath)) {
      return {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: `Blocked disallowed delete path: ${p}`,
        timestamp: Date.now(),
      };
    }
    validatedDeletePaths.push(cleanPath);
  }

  const validatedDeletePrefixes: string[] = [];
  for (const prefix of req.deletePrefixes || []) {
    const cleanPrefix = isAllowedDeletePrefix(prefix);
    if (!cleanPrefix) {
      return {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: `Blocked disallowed delete prefix: ${prefix}`,
        timestamp: Date.now(),
      };
    }
    validatedDeletePrefixes.push(cleanPrefix);
  }

  return enqueueCommit(async () => {
    const first = await executeSingleCommitAttempt(
      config,
      req.message,
      validatedUpserts,
      validatedDeletePaths,
      validatedDeletePrefixes,
      { inspectRemoteTree: req.inspectRemoteTree }
    );
    if (first.retryableConflict) {
      const retry = await executeSingleCommitAttempt(
        config,
        req.message,
        validatedUpserts,
        validatedDeletePaths,
        validatedDeletePrefixes,
        { inspectRemoteTree: req.inspectRemoteTree }
      );
      return retry.result;
    }
    return first.result;
  });
}

/**
 * Syncs local workspace files (source code, server, api, assets, src/Artifacts, and studio configs)
 * to GitHub in ONE commit, skipping unchanged files via Git blob SHA-1 comparison.
 * Removes any deleted artifact/specimen/variant folders & files inside src/Artifacts/
 * while preserving src/Artifacts/README.md and external GitHub repository files (e.g. .github/, README.md).
 */
export async function syncWorkspaceToGitHub(
  workspaceRoot: string,
  onProgress?: (p: GitHubSyncProgress) => void
): Promise<GitHubCommitResult> {
  const { config, status } = resolveGitHubConfig();
  if (!config) {
    return {
      enabled: false,
      committed: false,
      branch: status.branch,
      error:
        status.configError ||
        `Missing required server env var(s): ${status.missing.join(", ")}`,
      timestamp: Date.now(),
    };
  }

  return enqueueCommit(async () => {
    onProgress?.({
      phase: "scanning",
      completed: 0,
      total: 0,
      label: "Scanning workspace code, artifacts, variants, and configs...",
    });

    const local = collectLocalWorkspaceFiles(workspaceRoot);
    if (!local.hasArtifactsDir && local.upserts.length === 0) {
      return {
        enabled: true,
        committed: false,
        branch: config.branch,
        error:
          "Bulk workspace push is only available when running with a local src/Artifacts directory. On live serverless hosting (Vercel), each Studio save/delete commits directly to GitHub automatically.",
        timestamp: Date.now(),
      };
    }

    const runAttempt = async (): Promise<{
      result: GitHubCommitResult;
      retryableConflict?: boolean;
    }> => {
      onProgress?.({
        phase: "fetching_tree",
        completed: 0,
        total: local.upserts.length,
        label: `Comparing ${local.upserts.length} local file(s) with GitHub (${config.branch})...`,
      });

      const fetched = await fetchRemoteTreeSnapshot(config, true);
      if (fetched.error || !fetched.snapshot) {
        return {
          result: {
            enabled: true,
            committed: false,
            branch: config.branch,
            error: fetched.error || "Failed to fetch GitHub tree.",
            timestamp: Date.now(),
          },
        };
      }

      const deletePaths = local.hasArtifactsDir
        ? computeWorkspaceDeletes(
            fetched.snapshot.blobShaByPath,
            local.localArtifactPaths,
            local.localArtifactFolders,
            local.localSpecimenFolders,
            local.localVariantFolders
          )
        : [];

      return executeSingleCommitAttempt(
        config,
        "chore(studio): sync workspace code, artifacts, variants, and configs",
        local.upserts,
        deletePaths,
        [],
        {
          inspectRemoteTree: true,
          preloadedSnapshot: fetched.snapshot,
          onProgress,
        }
      );
    };

    const first = await runAttempt();
    if (first.retryableConflict) {
      const retry = await runAttempt();
      return retry.result;
    }
    return first.result;
  });
}
