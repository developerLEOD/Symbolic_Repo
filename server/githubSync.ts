import crypto from "crypto";
import fs from "fs";
import path from "path";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const USER_AGENT = "symbolic-studio-server";

const SAFE_OWNER_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const SAFE_REPO_REGEX = /^[a-zA-Z0-9._-]{1,100}$/;
const SAFE_BRANCH_REGEX = /^[a-zA-Z0-9._/-]{1,120}$/;
const ALLOWED_IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|svg)$/i;
const ALLOWED_JSON_EXT_REGEX = /\.json$/i;

export interface GitHubConfigStatus {
  configured: boolean;
  owner: string | null;
  repo: string | null;
  branch: string;
  missing: string[];
  configError?: string;
}

export interface GitHubVerifyResult extends GitHubConfigStatus {
  verified: boolean;
  canPush?: boolean;
  defaultBranch?: string;
  headSha?: string;
  repoUrl?: string;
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
}

export interface GitHubCommitResult {
  enabled: boolean;
  committed: boolean;
  noChanges?: boolean;
  sha?: string;
  commitUrl?: string;
  branch?: string;
  filesChanged?: number;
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

  // Support pasting a full GitHub URL into GITHUB_REPO (e.g. https://github.com/owner/repo.git)
  const urlMatch = repo.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (urlMatch) {
    if (!owner) owner = urlMatch[1].trim();
    repo = urlMatch[2].trim();
  } else if (repo.includes("/")) {
    // Support owner/repo shorthand inside GITHUB_REPO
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
  const branch = (process.env.GITHUB_BRANCH || "main")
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
    if (parts.length < 2 || parts.length > 3) return false;
    const filename = parts[parts.length - 1];
    return ALLOWED_JSON_EXT_REGEX.test(filename) || ALLOWED_IMAGE_EXT_REGEX.test(filename);
  }
  return false;
}

function isAllowedDeletePrefix(rawPrefix: string): string | null {
  const cleaned = normalizeRepoPath(rawPrefix.replace(/\/+$/, ""));
  if (!cleaned) return null;
  if (!cleaned.startsWith("src/Artifacts/")) return null;
  const rest = cleaned.slice("src/Artifacts/".length);
  const parts = rest.split("/");
  // Must target a specific artifact folder or specimen subfolder (never src/Artifacts itself)
  if (parts.length < 1 || parts.length > 2) return null;
  if (parts.some((p) => p.startsWith("_") || p.startsWith("."))) return null;
  return cleaned;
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

async function githubFetch(
  config: ResolvedGitHubConfig,
  apiPath: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: any; errorMessage?: string }> {
  const url = `${GITHUB_API_BASE}${apiPath}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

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
      const apiMsg = data?.message || `GitHub API error (HTTP ${response.status})`;
      let friendly = redactSecrets(apiMsg);
      if (response.status === 401) {
        friendly = "GitHub token rejected (401). Check that GITHUB_TOKEN is valid and not expired.";
      } else if (response.status === 403) {
        friendly = `GitHub access denied (403): ${friendly}. Ensure fine-grained token has Contents: Read and write.`;
      } else if (response.status === 404) {
        friendly = `Repository or branch not found (404): ${config.owner}/${config.repo} (${config.branch}). Verify GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH, and token repo access.`;
      }
      return { ok: false, status: response.status, data, errorMessage: friendly };
    }

    return { ok: true, status: response.status, data };
  } catch (err: any) {
    const msg =
      err?.name === "AbortError"
        ? "GitHub API request timed out after 30s."
        : redactSecrets(err?.message || "Network error calling GitHub API.");
    return { ok: false, status: 0, data: null, errorMessage: msg };
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyGitHubAccess(): Promise<GitHubVerifyResult> {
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

  const canPush = Boolean(repoRes.data?.permissions?.push ?? true);
  const defaultBranch = repoRes.data?.default_branch || "main";
  const repoUrl = `https://github.com/${config.owner}/${config.repo}`;

  const refRes = await githubFetch(
    config,
    `${repoPath}/git/ref/heads/${encodeBranchRef(config.branch)}`
  );
  if (!refRes.ok) {
    return {
      ...status,
      verified: false,
      canPush,
      defaultBranch,
      repoUrl,
      error:
        refRes.status === 404
          ? `Branch "${config.branch}" not found on ${config.owner}/${config.repo}. Default branch is "${defaultBranch}".`
          : refRes.errorMessage,
    };
  }

  if (repoRes.data?.permissions && repoRes.data.permissions.push === false) {
    return {
      ...status,
      verified: false,
      canPush: false,
      defaultBranch,
      headSha: refRes.data?.object?.sha,
      repoUrl,
      error: "Token has read-only access. Grant Contents: Read and write permission.",
    };
  }

  return {
    ...status,
    verified: true,
    canPush,
    defaultBranch,
    headSha: refRes.data?.object?.sha,
    repoUrl,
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

async function executeSingleCommitAttempt(
  config: ResolvedGitHubConfig,
  message: string,
  upserts: Array<{ repoPath: string; buffer: Buffer; blobSha: string }>,
  deletePaths: string[],
  deletePrefixes: string[]
): Promise<{ result: GitHubCommitResult; retryableConflict?: boolean }> {
  const repoBase = `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const branchRef = encodeBranchRef(config.branch);

  // 1. Get latest commit SHA on branch
  const refRes = await githubFetch(config, `${repoBase}/git/ref/heads/${branchRef}`);
  if (!refRes.ok) {
    return {
      result: {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: refRes.errorMessage,
        timestamp: Date.now(),
      },
    };
  }
  const latestCommitSha: string = refRes.data?.object?.sha;
  if (!latestCommitSha) {
    return {
      result: {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: "Could not resolve latest branch commit SHA.",
        timestamp: Date.now(),
      },
    };
  }

  // 2. Get base tree SHA
  const commitRes = await githubFetch(
    config,
    `${repoBase}/git/commits/${encodeURIComponent(latestCommitSha)}`
  );
  if (!commitRes.ok) {
    return {
      result: {
        enabled: true,
        committed: false,
        branch: config.branch,
        error: commitRes.errorMessage,
        timestamp: Date.now(),
      },
    };
  }
  const baseTreeSha: string = commitRes.data?.tree?.sha;

  // 3. Optionally fetch recursive tree when deleting or doing multi-file diffing
  const remoteBlobShaByPath = new Map<string, string>();
  const shouldInspectTree =
    deletePrefixes.length > 0 || deletePaths.length > 0 || upserts.length > 3;

  if (shouldInspectTree) {
    const treeRes = await githubFetch(
      config,
      `${repoBase}/git/trees/${encodeURIComponent(baseTreeSha)}?recursive=1`
    );
    if (!treeRes.ok) {
      return {
        result: {
          enabled: true,
          committed: false,
          branch: config.branch,
          error: treeRes.errorMessage,
          timestamp: Date.now(),
        },
      };
    }
    const items: any[] = Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [];
    for (const item of items) {
      if (item?.type === "blob" && typeof item.path === "string" && typeof item.sha === "string") {
        remoteBlobShaByPath.set(item.path, item.sha);
      }
    }
  }

  const upsertPathSet = new Set(upserts.map((u) => u.repoPath));
  const treeEntries: Array<{
    path: string;
    mode: "100644";
    type: "blob";
    sha: string | null;
  }> = [];

  // 4. Create blobs only for new or changed files
  for (const item of upserts) {
    const existingRemoteSha = remoteBlobShaByPath.get(item.repoPath);
    if (existingRemoteSha && existingRemoteSha === item.blobSha) {
      continue;
    }

    const blobRes = await githubFetch(config, `${repoBase}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({
        content: item.buffer.toString("base64"),
        encoding: "base64",
      }),
    });
    if (!blobRes.ok || !blobRes.data?.sha) {
      return {
        result: {
          enabled: true,
          committed: false,
          branch: config.branch,
          error: blobRes.errorMessage || `Failed to upload blob for ${item.repoPath}`,
          timestamp: Date.now(),
        },
      };
    }

    treeEntries.push({
      path: item.repoPath,
      mode: "100644",
      type: "blob",
      sha: blobRes.data.sha,
    });
  }

  // 5. Gather deletions (folder prefixes & explicit paths)
  const pathsToDelete = new Set<string>();
  for (const p of deletePaths) {
    if (!upsertPathSet.has(p) && remoteBlobShaByPath.has(p)) {
      pathsToDelete.add(p);
    }
  }
  for (const prefix of deletePrefixes) {
    const prefixSlash = `${prefix}/`;
    for (const remotePath of remoteBlobShaByPath.keys()) {
      if (remotePath.startsWith(prefixSlash) && !upsertPathSet.has(remotePath)) {
        pathsToDelete.add(remotePath);
      }
    }
  }
  for (const delPath of pathsToDelete) {
    treeEntries.push({
      path: delPath,
      mode: "100644",
      type: "blob",
      sha: null,
    });
  }

  if (treeEntries.length === 0) {
    return {
      result: {
        enabled: true,
        committed: false,
        noChanges: true,
        branch: config.branch,
        filesChanged: 0,
        message: "GitHub is already up to date.",
        timestamp: Date.now(),
      },
    };
  }

  // 6. Create new tree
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
        message: "GitHub is already up to date.",
        timestamp: Date.now(),
      },
    };
  }

  // 7. Create commit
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

  // 8. Fast-forward branch ref
  const patchRefRes = await githubFetch(config, `${repoBase}/git/refs/heads/${branchRef}`, {
    method: "PATCH",
    body: JSON.stringify({
      sha: newCommitSha,
      force: false,
    }),
  });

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

  // Strictly validate and normalize every path before touching GitHub
  const validatedUpserts: Array<{ repoPath: string; buffer: Buffer; blobSha: string }> = [];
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
    if (!cleanPath || !isAllowedUpsertPath(cleanPath)) {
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
      validatedDeletePrefixes
    );
    if (first.retryableConflict) {
      const retry = await executeSingleCommitAttempt(
        config,
        req.message,
        validatedUpserts,
        validatedDeletePaths,
        validatedDeletePrefixes
      );
      return retry.result;
    }
    return first.result;
  });
}

/**
 * Collects the current local workspace state of:
 *  - src/Artifacts/<artifact>/ (artifact.json, images, specimen subfolders)
 *  - public/hero-config.json
 *  - public/coming-soon-config.json
 *  - public/uploads/hero/* (images)
 * and syncs it to GitHub in ONE commit (removing deleted artifact/specimen blobs inside src/Artifacts/
 * while preserving src/Artifacts/README.md and everything outside those managed paths).
 */
export async function syncWorkspaceToGitHub(workspaceRoot: string): Promise<GitHubCommitResult> {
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

  const upserts: GitHubFileUpsert[] = [];
  const localArtifactPaths = new Set<string>();

  // 1. Collect src/Artifacts/*
  const artifactsRoot = path.resolve(workspaceRoot, "src", "Artifacts");
  if (fs.existsSync(artifactsRoot)) {
    const artEntries = fs.readdirSync(artifactsRoot, { withFileTypes: true });
    for (const artEntry of artEntries) {
      if (!artEntry.isDirectory() || artEntry.name.startsWith("_") || artEntry.name.startsWith(".")) {
        continue;
      }
      const artDir = path.join(artifactsRoot, artEntry.name);
      const artFiles = fs.readdirSync(artDir, { withFileTypes: true });
      for (const item of artFiles) {
        if (item.name.startsWith(".") || item.name.startsWith("_")) continue;
        if (item.isFile()) {
          if (!ALLOWED_JSON_EXT_REGEX.test(item.name) && !ALLOWED_IMAGE_EXT_REGEX.test(item.name)) {
            continue;
          }
          const repoPath = `src/Artifacts/${artEntry.name}/${item.name}`;
          if (isAllowedUpsertPath(repoPath)) {
            upserts.push({ repoPath, content: fs.readFileSync(path.join(artDir, item.name)) });
            localArtifactPaths.add(repoPath);
          }
        } else if (item.isDirectory()) {
          const specDir = path.join(artDir, item.name);
          const specFiles = fs.readdirSync(specDir, { withFileTypes: true });
          for (const sf of specFiles) {
            if (!sf.isFile() || sf.name.startsWith(".") || sf.name.startsWith("_")) continue;
            if (!ALLOWED_JSON_EXT_REGEX.test(sf.name) && !ALLOWED_IMAGE_EXT_REGEX.test(sf.name)) {
              continue;
            }
            const repoPath = `src/Artifacts/${artEntry.name}/${item.name}/${sf.name}`;
            if (isAllowedUpsertPath(repoPath)) {
              upserts.push({ repoPath, content: fs.readFileSync(path.join(specDir, sf.name)) });
              localArtifactPaths.add(repoPath);
            }
          }
        }
      }
    }
  }

  // 2. Collect public/hero-config.json & public/coming-soon-config.json
  for (const cfgFile of ["hero-config.json", "coming-soon-config.json"]) {
    const fullPath = path.resolve(workspaceRoot, "public", cfgFile);
    if (fs.existsSync(fullPath)) {
      upserts.push({
        repoPath: `public/${cfgFile}`,
        content: fs.readFileSync(fullPath),
      });
    }
  }

  // 3. Collect public/uploads/hero/* images
  const heroUploadsDir = path.resolve(workspaceRoot, "public", "uploads", "hero");
  if (fs.existsSync(heroUploadsDir)) {
    const uploadEntries = fs.readdirSync(heroUploadsDir, { withFileTypes: true });
    for (const entry of uploadEntries) {
      if (!entry.isFile() || entry.name.startsWith(".")) continue;
      if (!ALLOWED_IMAGE_EXT_REGEX.test(entry.name)) continue;
      const repoPath = `public/uploads/hero/${entry.name}`;
      if (isAllowedUpsertPath(repoPath)) {
        upserts.push({
          repoPath,
          content: fs.readFileSync(path.join(heroUploadsDir, entry.name)),
        });
      }
    }
  }

  // 4. Identify any removed artifact/specimen blobs inside src/Artifacts/ on GitHub
  const repoBase = `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const refRes = await githubFetch(config, `${repoBase}/git/ref/heads/${encodeBranchRef(config.branch)}`);
  if (!refRes.ok) {
    return {
      enabled: true,
      committed: false,
      branch: config.branch,
      error: refRes.errorMessage,
      timestamp: Date.now(),
    };
  }
  const latestCommitSha: string = refRes.data?.object?.sha;
  const commitRes = await githubFetch(
    config,
    `${repoBase}/git/commits/${encodeURIComponent(latestCommitSha)}`
  );
  if (!commitRes.ok) {
    return {
      enabled: true,
      committed: false,
      branch: config.branch,
      error: commitRes.errorMessage,
      timestamp: Date.now(),
    };
  }
  const baseTreeSha: string = commitRes.data?.tree?.sha;
  const treeRes = await githubFetch(
    config,
    `${repoBase}/git/trees/${encodeURIComponent(baseTreeSha)}?recursive=1`
  );
  if (!treeRes.ok) {
    return {
      enabled: true,
      committed: false,
      branch: config.branch,
      error: treeRes.errorMessage,
      timestamp: Date.now(),
    };
  }

  const deletePaths: string[] = [];
  const items: any[] = Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [];
  for (const item of items) {
    if (item?.type !== "blob" || typeof item.path !== "string") continue;
    if (!item.path.startsWith("src/Artifacts/")) continue;
    if (item.path.toLowerCase() === "src/artifacts/readme.md") continue;
    if (!isAllowedUpsertPath(item.path)) continue;
    if (!localArtifactPaths.has(item.path)) {
      deletePaths.push(item.path);
    }
  }

  return commitChangesToGitHub({
    message: "chore(studio): sync workspace artifacts, specimens, and hero config",
    upserts,
    deletePaths,
  });
}
