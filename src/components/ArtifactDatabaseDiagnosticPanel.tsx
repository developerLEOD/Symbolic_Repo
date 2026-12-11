import React, { useState, useEffect } from "react";
import { 
  RefreshCw, 
  AlertTriangle, 
  ChevronUp, 
  Terminal, 
  Copy,
  Check,
  X,
  Activity,
  GitBranch,
  UploadCloud,
  ExternalLink
} from "lucide-react";
import { 
  fetchArtifacts, 
  getLastArtifactDiagnostic, 
  subscribeArtifactDiagnostic, 
  ArtifactFetchDiagnostic,
  ARTIFACTS_REPO_PATH,
  buildGitHubArtifactJson,
  buildGitHubVariantJson,
  getArtifactJsonFilePath,
  getVariantJsonFilePath
} from "../lib/artifactService";
import {
  fetchGitHubSyncStatus,
  getLastGitHubSyncResult,
  pushWorkspaceToGitHub,
  subscribeGitHubSync,
  type GitHubSyncEvent,
  type GitHubSyncProgress,
  type GitHubSyncStatus,
} from "../lib/githubSyncClient";
import { soundManager } from "../lib/soundEffects";

interface ArtifactDatabaseDiagnosticPanelProps {
  onOpenStudio?: () => void;
}

export default function ArtifactDatabaseDiagnosticPanel({ onOpenStudio }: ArtifactDatabaseDiagnosticPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [diagnostic, setDiagnostic] = useState<ArtifactFetchDiagnostic | null>(() => getLastArtifactDiagnostic());
  const [isVerifying, setIsVerifying] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [copiedJsonFeedback, setCopiedJsonFeedback] = useState(false);
  const [ghStatus, setGhStatus] = useState<GitHubSyncStatus | null>(null);
  const [isCheckingGh, setIsCheckingGh] = useState(false);
  const [isPushingGh, setIsPushingGh] = useState(false);
  const [syncProgress, setSyncProgress] = useState<GitHubSyncProgress | null>(null);
  const [lastSync, setLastSync] = useState<GitHubSyncEvent | null>(() => getLastGitHubSyncResult());
  const [showToast, setShowToast] = useState(false);

  useEffect(() => {
    const unsub = subscribeArtifactDiagnostic((diag) => {
      setDiagnostic(diag);
    });

    const handleCustomEvent = (e: any) => {
      if (e.detail) {
        setDiagnostic(e.detail);
      }
    };
    window.addEventListener("sym_artifact_diagnostic_updated", handleCustomEvent);

    let toastTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubSync = subscribeGitHubSync((ev) => {
      setLastSync(ev);
      if (ev.committed || ev.error) {
        setShowToast(true);
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => setShowToast(false), 6000);
      }
    });

    fetchGitHubSyncStatus(false)
      .then((s) => setGhStatus(s))
      .catch(() => {});

    return () => {
      unsub();
      unsubSync();
      if (toastTimer) clearTimeout(toastTimer);
      window.removeEventListener("sym_artifact_diagnostic_updated", handleCustomEvent);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchGitHubSyncStatus(false)
        .then((s) => setGhStatus(s))
        .catch(() => {});
    }
  }, [isOpen]);

  const handleVerifyGitHub = async () => {
    setIsCheckingGh(true);
    soundManager.playClick(0.1);
    try {
      const result = await fetchGitHubSyncStatus(true);
      setGhStatus(result);
    } catch {
      setGhStatus({
        configured: false,
        branch: "main",
        verified: false,
        error: "Could not reach /api/github-status.",
      });
    } finally {
      setIsCheckingGh(false);
    }
  };

  const handlePushAllToGitHub = async () => {
    setIsPushingGh(true);
    setSyncProgress({
      phase: "scanning",
      completed: 0,
      total: 0,
      label: "Starting GitHub sync...",
    });
    soundManager.playClick(0.12);
    try {
      const ev = await pushWorkspaceToGitHub((p) => {
        setSyncProgress(p);
      });
      setLastSync(ev);
      if (ev.committed || ev.noChanges) {
        // Refresh diff summary so user sees 0 pending right away
        fetchGitHubSyncStatus(true)
          .then((s) => setGhStatus(s))
          .catch(() => {});
      }
    } finally {
      setIsPushingGh(false);
      setSyncProgress(null);
    }
  };

  const handleRunLiveTest = async () => {
    setIsVerifying(true);
    soundManager.playClick(0.12);
    try {
      console.group("📡 [MANUAL DIAGNOSTIC] Reloading Code Repository & GitHub JSON fetchArtifacts(true)...");
      const startTime = performance.now();
      const freshArtifacts = await fetchArtifacts(true);
      const elapsed = Math.round(performance.now() - startTime);
      console.log(`✅ Retrieved ${freshArtifacts.length} artifacts in ${elapsed}ms:`, freshArtifacts);
      console.table(freshArtifacts.map(a => ({
        id: a.id,
        code: a.artifactId,
        name: a.name,
        collection: a.collectionName,
        specimens: a.specimenIds?.length || 0,
        status: a.status
      })));
      console.groupEnd();
    } catch (err) {
      console.error("❌ Diagnostic query error:", err);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleDumpToConsole = () => {
    soundManager.playClick(0.08);
    const current = diagnostic?.artifacts || [];
    console.group("🏛️ [SYMBOLIC DIAGNOSTIC DUMP] Current Artifacts in Code Repository & JSON");
    console.log("Code Repo Path:", ARTIFACTS_REPO_PATH);
    console.log("Diagnostic Summary:", diagnostic);
    console.table(current.map(a => ({
      id: a.id,
      artifactId: a.artifactId,
      name: a.name,
      jsonPath: getArtifactJsonFilePath(a),
      collection: a.collectionName,
      specimensCount: a.specimenIds?.length || 0,
      status: a.status
    })));
    console.log("Raw Artifacts Array:", current);
    console.groupEnd();

    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 2500);
  };

  const handleCopyRepoManifestJson = async () => {
    soundManager.playClick(0.08);
    const current = diagnostic?.artifacts || [];
    const byFolder: Record<string, any> = {};
    current.forEach((art) => {
      byFolder[getArtifactJsonFilePath(art)] = buildGitHubArtifactJson(art);
      (art.variants || []).forEach((variant, idx) => {
        byFolder[getVariantJsonFilePath(art, variant, idx)] = buildGitHubVariantJson(variant, idx);
      });
    });
    try {
      await navigator.clipboard.writeText(JSON.stringify(byFolder, null, 2));
      setCopiedJsonFeedback(true);
      setTimeout(() => setCopiedJsonFeedback(false), 2500);
    } catch {}
  };

  const artifactCount = diagnostic?.count ?? diagnostic?.artifacts?.length ?? 0;
  const sourceLabel = diagnostic?.source === "live_repo_disk"
    ? "LIVE DISK (/src/Artifacts/*)"
    : diagnostic?.source === "code_repository"
    ? "BUNDLED REPO (/src/Artifacts/*)"
    : diagnostic?.source === "in_memory_cache" 
    ? "IN-MEMORY CACHE (TTL)" 
    : diagnostic?.source === "local_storage" 
    ? "LOCAL STORAGE CACHE" 
    : "CANONICAL SEED FALLBACK";

  return (
    <div className="fixed bottom-3 left-3 z-[130] font-mono select-none">
      {/* Live GitHub commit feedback toast when panel is collapsed */}
      {!isOpen && showToast && lastSync && (
        <div
          className={`mb-2 max-w-[340px] border-2 px-3 py-2 text-[9.5px] shadow-[3px_3px_0px_#050505] flex items-start justify-between gap-2 ${
            lastSync.committed
              ? "bg-emerald-50 border-emerald-700 text-emerald-950"
              : "bg-amber-50 border-amber-700 text-amber-950"
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="font-black uppercase tracking-wider">
              {lastSync.committed
                ? `COMMITTED TO GITHUB (${lastSync.sha?.slice(0, 7) || "OK"})`
                : "GITHUB SYNC NOTICE"}
            </div>
            <div className="truncate opacity-85">
              {lastSync.committed
                ? `${lastSync.action || lastSync.message || "Saved"} · ${lastSync.filesChanged ?? 1} file(s)`
                : lastSync.error || lastSync.message}
            </div>
            {lastSync.commitUrl && lastSync.commitUrl.startsWith("https://github.com/") && (
              <a
                href={lastSync.commitUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline font-bold uppercase text-[8.5px]"
              >
                VIEW COMMIT <ExternalLink size={9} />
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowToast(false)}
            className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer shrink-0"
            aria-label="Dismiss sync notice"
          >
            <X size={11} />
          </button>
        </div>
      )}

      {/* Floating Mini Badge Indicator */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            soundManager.playClick(0.08);
            setIsOpen(true);
          }}
          className="flex items-center gap-2 px-3 py-1.5 bg-brand-surface/95 backdrop-blur-md border-2 border-brand-text shadow-[3px_3px_0px_#050505] hover:bg-brand-text hover:text-brand-bg transition-all cursor-pointer text-left group"
          title="Open Code Repository & GitHub JSON Diagnostic Panel"
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${artifactCount > 0 ? "bg-emerald-500 animate-pulse" : "bg-red-500 animate-ping"}`} />
          <div className="flex flex-col leading-none">
            <span className="text-[9.5px] font-black uppercase tracking-wider">
              REPO DIAGNOSTIC // {artifactCount} ARTIFACTS
            </span>
            <span className="text-[7.5px] opacity-70 uppercase tracking-widest -mt-0.5">
              {ghStatus?.configured ? `GITHUB AUTO-COMMIT // ${ghStatus.branch}` : "LOCAL DISK // SET GITHUB ENV"}
            </span>
          </div>
          <ChevronUp size={12} className="text-brand-accent group-hover:text-brand-bg shrink-0 ml-1" />
        </button>
      )}

      {/* Expanded Diagnostic Panel Modal / Drawer */}
      {isOpen && (
        <div className="w-[94vw] sm:w-[540px] max-w-[94vw] max-h-[85vh] bg-brand-bg border-3 border-brand-text shadow-[8px_8px_0px_#050505] flex flex-col overflow-hidden text-brand-text">
          {/* Header */}
          <div className="bg-brand-text text-brand-bg px-3.5 py-2.5 flex items-center justify-between border-b-2 border-brand-text shrink-0">
            <div className="flex items-center gap-2">
              <Activity size={14} className="text-brand-accent" />
              <span className="text-xs font-black uppercase tracking-widest text-brand-bg">
                CODE REPO &amp; GITHUB JSON DIAGNOSTIC
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                soundManager.playClick(0.06);
                setIsOpen(false);
              }}
              className="p-1 hover:bg-brand-accent hover:text-white transition-colors cursor-pointer text-brand-bg"
              title="Close Diagnostic Panel"
            >
              <X size={14} />
            </button>
          </div>

          {/* Body Content */}
          <div className="p-3.5 sm:p-4 space-y-3.5 overflow-y-auto text-[11px] leading-relaxed">
            {/* Repository Coordinates */}
            <div className="bg-brand-surface border border-brand-text p-2.5 space-y-1.5 shadow-[2px_2px_0px_#050505]">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-wider text-brand-text/60">
                  GITHUB CODE REPOSITORY ENGINE
                </span>
                <span className="text-[8.5px] font-black uppercase px-2 py-0.5 border bg-emerald-100 text-emerald-900 border-emerald-600">
                  ZERO-FIRESTORE // ACTIVE
                </span>
              </div>
              <div className="text-[10px] font-mono break-all font-bold">
                <strong className="text-brand-text/60">ARTIFACTS DIR: </strong>
                <span className="text-brand-accent">{ARTIFACTS_REPO_PATH}</span>
              </div>
              <div className="text-[9.5px] font-mono text-brand-text/75 break-all">
                <strong className="text-brand-text/60">MODE: </strong>
                <span>PER-FOLDER artifact.json / specimen.json (NO OVERRIDES)</span>
              </div>
            </div>

            {/* GitHub API Auto-Commit Status & One-Click Sync */}
            <div className="bg-brand-surface border border-brand-text p-2.5 space-y-2 shadow-[2px_2px_0px_#050505]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9px] font-black uppercase tracking-wider text-brand-text/70 flex items-center gap-1.5">
                  <GitBranch size={11} className="text-brand-accent" />
                  GITHUB API AUTO-COMMIT
                </span>
                <span
                  className={`text-[8px] font-black uppercase px-2 py-0.5 border ${
                    ghStatus?.verified
                      ? "bg-emerald-100 text-emerald-900 border-emerald-600"
                      : ghStatus?.configured
                      ? "bg-sky-100 text-sky-900 border-sky-600"
                      : "bg-amber-100 text-amber-900 border-amber-600"
                  }`}
                >
                  {ghStatus?.verified
                    ? "VERIFIED // READY"
                    : ghStatus?.configured
                    ? "CONFIGURED"
                    : "NOT CONFIGURED"}
                </span>
              </div>

              {ghStatus?.configured ? (
                <div className="text-[9.5px] font-mono space-y-0.5 break-all">
                  <div>
                    <strong className="text-brand-text/60">TARGET: </strong>
                    <span className="font-bold">
                      {ghStatus.owner && ghStatus.repo
                        ? `${ghStatus.owner}/${ghStatus.repo}`
                        : "Configured on server"}{" "}
                      ({ghStatus.branch})
                    </span>
                  </div>
                  <div className="text-[8.5px] text-brand-text/65">
                    {ghStatus.runtimeMode === "serverless" ? (
                      <>
                        Live serverless mode: every Studio save or delete commits directly to GitHub
                        and triggers a site redeploy (~30–60s).
                      </>
                    ) : (
                      <>
                        Syncs all workspace code (<code>src/</code>, <code>server/</code>,{" "}
                        <code>api/</code>), <code>src/Artifacts/*</code>,{" "}
                        <code>hero-config.json</code>, <code>coming-soon-config.json</code> &amp;
                        assets.
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-[9px] font-mono text-brand-text/80 space-y-1">
                  <p>
                    {ghStatus?.runtimeMode === "serverless"
                      ? "Add server environment variables in Vercel Project Settings → Environment Variables and redeploy"
                      : "Saving writes locally only until server env vars are set"}
                    {ghStatus?.missing && ghStatus.missing.length > 0
                      ? `: ${ghStatus.missing.join(", ")}`
                      : " (GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH)"}
                    .
                  </p>
                </div>
              )}

              {ghStatus?.diff && (
                <div className="bg-brand-bg border border-brand-text/40 px-2 py-1.5 text-[8.5px] space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 font-black uppercase">
                    <span>
                      PENDING DIFF:{" "}
                      {ghStatus.diff.toUploadCount === 0 && ghStatus.diff.toDeleteCount === 0 ? (
                        <span className="text-emerald-700">100% IN SYNC</span>
                      ) : (
                        <span className="text-brand-accent">
                          +{ghStatus.diff.toUploadCount} TO UPLOAD
                          {ghStatus.diff.toDeleteCount > 0
                            ? ` · -${ghStatus.diff.toDeleteCount} TO DELETE`
                            : ""}
                        </span>
                      )}
                    </span>
                    <span className="text-brand-text/60">
                      {ghStatus.diff.inSyncCount}/{ghStatus.diff.totalLocal} MATCHED
                    </span>
                  </div>
                  {(ghStatus.diff.toUpload.length > 0 || ghStatus.diff.toDelete.length > 0) && (
                    <div className="max-h-24 overflow-y-auto space-y-0.5 border-t border-brand-text/15 pt-1 text-[8px] font-mono">
                      {ghStatus.diff.toUpload.map((p) => (
                        <div key={`up-${p}`} className="text-emerald-800 truncate" title={p}>
                          + {p}
                        </div>
                      ))}
                      {ghStatus.diff.toDelete.map((p) => (
                        <div key={`del-${p}`} className="text-red-700 truncate" title={p}>
                          - {p}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {isPushingGh && syncProgress && (
                <div className="bg-sky-50 border border-sky-600 px-2 py-1.5 text-[9px] text-sky-950 font-bold flex items-center justify-between gap-2">
                  <span className="truncate">{syncProgress.label}</span>
                  {syncProgress.total > 0 && (
                    <span className="shrink-0 font-black">
                      {Math.min(100, Math.round((syncProgress.completed / syncProgress.total) * 100))}%
                    </span>
                  )}
                </div>
              )}

              {(ghStatus?.error || ghStatus?.configError) && (
                <div className="bg-amber-50 border border-amber-600 px-2 py-1 text-[9px] text-amber-950 font-bold break-words">
                  {ghStatus.error || ghStatus.configError}
                </div>
              )}

              {lastSync && (
                <div
                  className={`border px-2 py-1.5 text-[9px] space-y-0.5 ${
                    lastSync.committed
                      ? "bg-emerald-50 border-emerald-600 text-emerald-950"
                      : lastSync.noChanges
                      ? "bg-brand-bg border-brand-text/40 text-brand-text/80"
                      : "bg-amber-50 border-amber-600 text-amber-950"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-black uppercase text-[8.5px]">
                    <span>
                      {lastSync.committed
                        ? `LAST COMMIT: ${lastSync.sha?.slice(0, 7) || "OK"} (${lastSync.filesChanged ?? 1} CHANGE${(lastSync.filesChanged ?? 1) === 1 ? "" : "S"})`
                        : lastSync.noChanges
                        ? "LAST SYNC: ALREADY UP TO DATE"
                        : lastSync.enabled
                        ? "LAST SYNC: FAILED"
                        : "LAST SAVE: LOCAL DISK ONLY"}
                    </span>
                    {lastSync.commitUrl && lastSync.commitUrl.startsWith("https://github.com/") && (
                      <a
                        href={lastSync.commitUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 underline hover:text-brand-accent"
                      >
                        OPEN <ExternalLink size={9} />
                      </a>
                    )}
                  </div>
                  {(lastSync.error || lastSync.message) && (
                    <div className="break-words opacity-90">{lastSync.error || lastSync.message}</div>
                  )}
                  {lastSync.committed &&
                    ((lastSync.uploadedFiles && lastSync.uploadedFiles.length > 0) ||
                      (lastSync.deletedFiles && lastSync.deletedFiles.length > 0)) && (
                      <div className="text-[8px] opacity-80 pt-0.5">
                        {lastSync.uploadedFiles?.length
                          ? `+${lastSync.uploadedFiles.length} uploaded`
                          : ""}
                        {lastSync.uploadedFiles?.length && lastSync.deletedFiles?.length
                          ? " · "
                          : ""}
                        {lastSync.deletedFiles?.length
                          ? `-${lastSync.deletedFiles.length} deleted`
                          : ""}
                        {typeof lastSync.skippedCount === "number" && lastSync.skippedCount > 0
                          ? ` · ${lastSync.skippedCount} unchanged`
                          : ""}
                      </div>
                    )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  disabled={isCheckingGh || isPushingGh}
                  onClick={handleVerifyGitHub}
                  className="px-2.5 py-1 bg-brand-bg hover:bg-brand-text hover:text-brand-bg text-brand-text font-black uppercase text-[8.5px] border border-brand-text shadow-[2px_2px_0px_#050505] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                  title={
                    ghStatus?.runtimeMode === "serverless"
                      ? "Verify server GITHUB_TOKEN write permission against GitHub"
                      : "Verify server GITHUB_TOKEN write permission and check pending file diff"
                  }
                >
                  <RefreshCw size={10} className={isCheckingGh ? "animate-spin" : ""} />
                  <span>
                    {isCheckingGh
                      ? "CHECKING..."
                      : ghStatus?.runtimeMode === "serverless"
                      ? "VERIFY GITHUB"
                      : "VERIFY & CHECK DIFF"}
                  </span>
                </button>

                {ghStatus?.runtimeMode !== "serverless" && (
                  <button
                    type="button"
                    disabled={isPushingGh || !ghStatus?.configured}
                    onClick={handlePushAllToGitHub}
                    className="px-2.5 py-1 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white font-black uppercase text-[8.5px] border border-brand-text shadow-[2px_2px_0px_#050505] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Push all changed workspace source code, /src/Artifacts, variants, and configs to GitHub in one commit"
                  >
                    <UploadCloud size={10} className={isPushingGh ? "animate-pulse" : ""} />
                    <span>
                      {isPushingGh
                        ? syncProgress && syncProgress.total > 0
                          ? `PUSHING (${syncProgress.completed}/${syncProgress.total})...`
                          : "PUSHING..."
                        : "PUSH ALL TO GITHUB"}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Fetch Status & Metrics */}
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div className="bg-brand-surface border border-brand-text p-2 space-y-1">
                <span className="text-[8.5px] font-black uppercase text-brand-text/60 block">
                  DATA SOURCE
                </span>
                <span className="font-black text-brand-text uppercase block truncate" title={sourceLabel}>
                  {sourceLabel}
                </span>
              </div>
              <div className="bg-brand-surface border border-brand-text p-2 space-y-1">
                <span className="text-[8.5px] font-black uppercase text-brand-text/60 block">
                  PARSE LATENCY
                </span>
                <span className="font-black text-brand-text uppercase block">
                  {diagnostic?.durationMs !== undefined ? `${diagnostic.durationMs}ms` : "CACHED"}
                </span>
              </div>
            </div>

            {/* Error Message Notice if any */}
            {diagnostic?.error && (
              <div className="bg-amber-50 border-2 border-amber-600 p-2.5 text-[10px] text-amber-900 font-bold space-y-1">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle size={12} className="text-amber-700 shrink-0" />
                  <span className="font-black uppercase tracking-wider">DIAGNOSTIC NOTICE:</span>
                </div>
                <p className="font-mono">{diagnostic.error}</p>
              </div>
            )}

            {/* Retrieved Artifacts Table */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-wider text-brand-text/70">
                <span>LOADED ARTIFACTS ({artifactCount})</span>
                <span>STATUS</span>
              </div>

              {artifactCount === 0 ? (
                <div className="p-4 border border-dashed border-brand-text/40 text-center font-mono text-[10px] text-brand-text/60 uppercase">
                  No artifacts currently loaded. Click &quot;Reload Repo&quot; below.
                </div>
              ) : (
                <div className="border border-brand-text bg-brand-surface max-h-44 overflow-y-auto divide-y divide-brand-text/20">
                  {(diagnostic?.artifacts || []).map((art, idx) => (
                    <div key={art.id || idx} className="p-2 flex items-center justify-between text-[10px]">
                      <div className="flex items-center gap-2 min-w-0 pr-2">
                        <span className="font-black text-brand-accent shrink-0">
                          {art.artifactId || `SYM-${String(idx + 1).padStart(2, "0")}`}
                        </span>
                        <span className="font-black uppercase truncate text-brand-text">
                          {art.name}
                        </span>
                        {art.inscription && (
                          <span className="font-serif text-[11px] text-brand-text/75 shrink-0 hidden sm:inline">
                            {art.inscription}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[9px]">
                        <span className="text-brand-text/60">
                          {art.specimenIds?.length || 0} specs
                        </span>
                        <span className="px-1.5 py-0.2 bg-brand-text text-brand-bg font-black uppercase text-[8px]">
                          {art.status || "LIVE"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Actions */}
            <div className="pt-2 border-t border-brand-text/20 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isVerifying}
                  onClick={handleRunLiveTest}
                  className="px-3 py-1.5 bg-brand-accent text-white hover:bg-black font-black uppercase text-[9.5px] border border-brand-text shadow-[2px_2px_0px_#050505] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  title="Re-scan individual folders in /src/Artifacts"
                >
                  <RefreshCw size={11} className={isVerifying ? "animate-spin" : ""} />
                  <span>{isVerifying ? "RELOADING REPO..." : "RELOAD REPO"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyRepoManifestJson}
                  className="px-2.5 py-1.5 bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text font-black uppercase text-[9.5px] border border-brand-text shadow-[2px_2px_0px_#050505] flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Copy per-folder artifact.json summary keyed by repo path"
                >
                  {copiedJsonFeedback ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                  <span>{copiedJsonFeedback ? "COPIED JSON!" : "COPY JSON"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDumpToConsole}
                  className="px-2.5 py-1.5 bg-brand-surface hover:bg-brand-text hover:text-brand-bg text-brand-text font-black uppercase text-[9.5px] border border-brand-text shadow-[2px_2px_0px_#050505] flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Dumps console.table of artifacts to DevTools console"
                >
                  <Terminal size={11} />
                  <span>{copyFeedback ? "DUMPED!" : "DEVTOOLS DUMP"}</span>
                </button>
              </div>

              {onOpenStudio && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenStudio();
                  }}
                  className="px-2.5 py-1.5 bg-brand-bg hover:bg-brand-text hover:text-brand-bg text-brand-text font-black uppercase text-[9px] border border-brand-text transition-colors cursor-pointer"
                >
                  STUDIO ARCHIVE →
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
