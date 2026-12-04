import { auth } from "./firebase";

export interface GitHubSyncStatus {
  configured: boolean;
  owner?: string | null;
  repo?: string | null;
  branch: string;
  missing?: string[];
  configError?: string;
  verified?: boolean;
  canPush?: boolean;
  defaultBranch?: string;
  headSha?: string;
  repoUrl?: string;
  error?: string;
}

export interface GitHubSyncEvent {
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
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  try {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {}
  return headers;
}

export async function fetchGitHubSyncStatus(verify: boolean = false): Promise<GitHubSyncStatus> {
  const headers = await getOwnerAuthHeaders({
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
  });
  const url = verify ? "/api/github-status?verify=1" : "/api/github-status";
  const resp = await fetch(url, { headers, cache: "no-store" });
  const ct = resp.headers.get("content-type") || "";
  if (!ct.includes("application/json")) {
    return {
      configured: false,
      branch: "main",
      verified: false,
      error: "Server API unavailable (static host mode). Use COPY JSON or deploy server.ts.",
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
}

export async function pushWorkspaceToGitHub(): Promise<GitHubSyncEvent> {
  const headers = await getOwnerAuthHeaders({
    "Content-Type": "application/json",
  });
  const resp = await fetch("/api/github-sync-workspace", {
    method: "POST",
    headers,
    body: JSON.stringify({}),
  });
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
  const payload = data?.github || {
    enabled: false,
    committed: false,
    error: data?.error || `Workspace sync failed (HTTP ${resp.status})`,
    timestamp: Date.now(),
  };
  recordGitHubSyncResult(payload, "sync-workspace");
  return getLastGitHubSyncResult()!;
}
