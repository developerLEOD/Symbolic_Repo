async function getFirebaseAuthInstance() {
  const existing = (globalThis as { __sym_firebase_auth__?: { currentUser?: any } })?.__sym_firebase_auth__;
  if (existing) return existing;
  const { auth } = await import("./firebase");
  return auth;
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

export interface GitHubSyncStatus {
  configured: boolean;
  owner?: string | null;
  repo?: string | null;
  branch: string;
  runtimeMode?: "serverless" | "local";
  missing?: string[];
  configError?: string;
  verified?: boolean;
  canPush?: boolean;
  defaultBranch?: string;
  headSha?: string;
  repoUrl?: string;
  diff?: GitHubWorkspaceDiffSummary;
  error?: string;
}

export interface GitHubSyncProgress {
  phase: "scanning" | "fetching_tree" | "uploading_blobs" | "committing" | "done" | "error";
  completed: number;
  total: number;
  label: string;
}

export interface GitHubSyncEvent {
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
  action?: string;
}

let lastSyncEvent: GitHubSyncEvent | null = null;
const syncListeners = new Set<(ev: GitHubSyncEvent) => void>();

export function getLastGitHubSyncResult(): GitHubSyncEvent | null {
  return lastSyncEvent;
}

export function subscribeGitHubSync(listener: (ev: GitHubSyncEvent) => void): () => void {
  syncListeners.add(listener);
  if (lastSyncEvent) listener(lastSyncEvent);
  return () => {
    syncListeners.delete(listener);
  };
}

export function recordGitHubSyncResult(raw: any, action?: string): void {
  if (!raw || typeof raw !== "object") return;
  const event: GitHubSyncEvent = {
    enabled: Boolean(raw.enabled),
    committed: Boolean(raw.committed),
    noChanges: Boolean(raw.noChanges),
    sha: typeof raw.sha === "string" ? raw.sha : undefined,
    commitUrl:
      typeof raw.commitUrl === "string" && raw.commitUrl.startsWith("https://github.com/")
        ? raw.commitUrl
        : undefined,
    branch: typeof raw.branch === "string" ? raw.branch : undefined,
    filesChanged: typeof raw.filesChanged === "number" ? raw.filesChanged : undefined,
    uploadedFiles: Array.isArray(raw.uploadedFiles) ? raw.uploadedFiles : undefined,
    deletedFiles: Array.isArray(raw.deletedFiles) ? raw.deletedFiles : undefined,
    skippedCount: typeof raw.skippedCount === "number" ? raw.skippedCount : undefined,
    message: typeof raw.message === "string" ? raw.message : undefined,
    error: typeof raw.error === "string" ? raw.error : undefined,
    timestamp: typeof raw.timestamp === "number" ? raw.timestamp : Date.now(),
    action,
  };
  lastSyncEvent = event;
  syncListeners.forEach((fn) => {
    try {
      fn(event);
    } catch {}
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sym_github_sync_updated", { detail: event }));
  }
}

export async function getOwnerAuthHeaders(
  extra: Record<string, string> = {},
  forceRefresh: boolean = false
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  try {
    const auth = await getFirebaseAuthInstance();
    const user = auth?.currentUser;
    if (user) {
      const token = await user.getIdToken(forceRefresh);
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {}
  return headers;
}

/**
 * Wrapper around fetch that attaches the Firebase owner ID token and retries
 * once with a freshly refreshed token if the server responds with HTTP 401.
 */
export async function fetchWithOwnerAuth(
  url: string,
  init: RequestInit = {},
  extraHeaders: Record<string, string> = {}
): Promise<Response> {
  const headers = await getOwnerAuthHeaders(extraHeaders, false);
  const first = await fetch(url, { ...init, headers });
  if (first.status === 401) {
    const auth = await getFirebaseAuthInstance();
    if (auth?.currentUser) {
      const refreshedHeaders = await getOwnerAuthHeaders(extraHeaders, true);
      return fetch(url, { ...init, headers: refreshedHeaders });
    }
  }
  return first;
}

export async function fetchGitHubSyncStatus(verify: boolean = false): Promise<GitHubSyncStatus> {
  try {
    const url = verify ? "/api/github-status?verify=1" : "/api/github-status";
    const resp = await fetchWithOwnerAuth(
      url,
      { cache: "no-store" },
      { "Cache-Control": "no-cache", Pragma: "no-cache" }
    );
    const ct = resp.headers.get("content-type") || "";
    if (!ct.includes("application/json")) {
      return {
        configured: false,
        branch: "main",
        verified: false,
        error:
          resp.status >= 500
            ? `Server API error (HTTP ${resp.status}). Check your Vercel Function logs and environment variables.`
            : "Server API unavailable (static host mode). Deploy the /api/index.ts function + vercel.json rewrite, or use COPY JSON.",
      };
    }
    const data = await resp.json();
    if (!resp.ok) {
      return {
        configured: false,
        branch: "main",
        verified: false,
        error: data?.error || `Status check failed (HTTP ${resp.status})`,
      };
    }
    return data as GitHubSyncStatus;
  } catch (err: any) {
    return {
      configured: false,
      branch: "main",
      verified: false,
      error: err?.message || "Network error checking /api/github-status.",
    };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function pushWorkspaceToGitHub(
  onProgress?: (progress: GitHubSyncProgress) => void
): Promise<GitHubSyncEvent> {
  try {
    onProgress?.({
      phase: "scanning",
      completed: 0,
      total: 0,
      label: "Starting GitHub sync...",
    });

    const resp = await fetchWithOwnerAuth(
      "/api/github-sync-workspace",
      {
        method: "POST",
        body: JSON.stringify({}),
      },
      { "Content-Type": "application/json" }
    );

    const ct = resp.headers.get("content-type") || "";
    if (!ct.includes("application/json")) {
      const ev: GitHubSyncEvent = {
        enabled: false,
        committed: false,
        error: "Server API unavailable in static mode.",
        timestamp: Date.now(),
        action: "sync-workspace",
      };
      recordGitHubSyncResult(ev, "sync-workspace");
      return ev;
    }

    const data = await resp.json();

    // Background job handoff (HTTP 202) — poll until complete so proxies never time out
    if ((resp.status === 202 || data?.pending) && typeof data?.jobId === "string") {
      const jobId = data.jobId;
      if (data.progress) onProgress?.(data.progress);

      let consecutiveErrors = 0;
      const startedAt = Date.now();
      const maxWaitMs = 5 * 60 * 1000;

      while (Date.now() - startedAt < maxWaitMs) {
        await delay(1100);
        try {
          const pollResp = await fetchWithOwnerAuth(
            `/api/github-sync-workspace/status?jobId=${encodeURIComponent(jobId)}`,
            { cache: "no-store" },
            { "Cache-Control": "no-cache" }
          );
          const pollCt = pollResp.headers.get("content-type") || "";
          if (!pollCt.includes("application/json")) {
            throw new Error(`Unexpected response while polling sync status (HTTP ${pollResp.status}).`);
          }
          const pollData = await pollResp.json();
          consecutiveErrors = 0;

          if (!pollResp.ok) {
            const ev: GitHubSyncEvent = {
              enabled: true,
              committed: false,
              error: pollData?.error || `Sync status error (HTTP ${pollResp.status})`,
              timestamp: Date.now(),
              action: "sync-workspace",
            };
            recordGitHubSyncResult(ev, "sync-workspace");
            return ev;
          }

          if (pollData.progress) onProgress?.(pollData.progress);

          if (!pollData.pending) {
            const payload = pollData.github || {
              enabled: true,
              committed: Boolean(pollData.success),
              error: pollData.error,
              timestamp: Date.now(),
            };
            recordGitHubSyncResult(payload, "sync-workspace");
            return getLastGitHubSyncResult()!;
          }
        } catch (pollErr: any) {
          consecutiveErrors++;
          if (consecutiveErrors >= 4) {
            const ev: GitHubSyncEvent = {
              enabled: true,
              committed: false,
              error:
                pollErr?.message ||
                "Lost connection while syncing. Click Verify GitHub to check if the commit finished.",
              timestamp: Date.now(),
              action: "sync-workspace",
            };
            recordGitHubSyncResult(ev, "sync-workspace");
            return ev;
          }
        }
      }

      const timeoutEv: GitHubSyncEvent = {
        enabled: true,
        committed: false,
        error: "Sync is still running on the server. Click Verify GitHub shortly to check status.",
        timestamp: Date.now(),
        action: "sync-workspace",
      };
      recordGitHubSyncResult(timeoutEv, "sync-workspace");
      return timeoutEv;
    }

    const payload = data?.github || {
      enabled: resp.status !== 400,
      committed: Boolean(data?.success),
      error: data?.error || `Workspace sync failed (HTTP ${resp.status})`,
      timestamp: Date.now(),
    };
    recordGitHubSyncResult(payload, "sync-workspace");
    return getLastGitHubSyncResult()!;
  } catch (err: any) {
    const ev: GitHubSyncEvent = {
      enabled: true,
      committed: false,
      error:
        err?.message === "Failed to fetch"
          ? "Could not reach the app server (it may be restarting or busy). Wait a moment and click Push All to GitHub again."
          : err?.message || "Network error while connecting to server sync route.",
      timestamp: Date.now(),
      action: "sync-workspace",
    };
    recordGitHubSyncResult(ev, "sync-workspace");
    return ev;
  }
}

/**
 * Formats a concise human-readable suffix describing the latest GitHub commit outcome
 * for in-Studio save notifications.
 */
export function formatGitHubSyncFeedback(
  beforeTimestamp: number
): { ok: boolean; text: string } | null {
  const ev = getLastGitHubSyncResult();
  if (!ev || ev.timestamp < beforeTimestamp) return null;
  if (ev.committed) {
    const shortSha = ev.sha ? ev.sha.slice(0, 7) : "OK";
    const count = ev.filesChanged ?? 1;
    return {
      ok: true,
      text: `Pushed to GitHub (${shortSha} · ${count} file${count === 1 ? "" : "s"})`,
    };
  }
  if (ev.noChanges) {
    return { ok: true, text: "GitHub already up to date" };
  }
  if (!ev.enabled) {
    return { ok: true, text: "Saved locally (GitHub env vars not set)" };
  }
  return {
    ok: false,
    text: `Saved locally, NOT pushed to GitHub: ${ev.error || "Unknown error"}`,
  };
}
