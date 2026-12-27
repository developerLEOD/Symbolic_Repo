import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from "react";

export type PerformanceOverride = "auto" | "optimized" | "full";

export type OptimizedReason =
  | "manual"
  | "reduced-motion"
  | "slow-network"
  | "save-data"
  | "slow-load"
  | "slow-device"
  | "frame-budget"
  | null;

interface NetworkInformationLike extends EventTarget {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

interface PerformanceModeContextValue {
  /** True when the storefront should run in lightweight, low-motion mode */
  isOptimizedMode: boolean;
  /** True when automatic slow-web / low-capability signals detected */
  isAutoSlowDetected: boolean;
  /** Reason optimization was activated */
  reason: OptimizedReason;
  /** Human-readable explanation for UI notices */
  reasonLabel: string;
  /** User preference override persisted in sessionStorage */
  manualOverride: PerformanceOverride;
  setManualOverride: (next: PerformanceOverride) => void;
  /** True when initial loading has lasted beyond slow-load threshold */
  isSlowLoading: boolean;
  /** Notify provider when initial boot finished so load-time threshold can be evaluated */
  notifyAppReady: () => void;
  /** Allow visitor to jump straight into Lite Display if initial loading is stalling */
  enterLiteFromLoader: () => void;
  /** Controls visibility of the dismissible inline notice */
  noticeDismissed: boolean;
  dismissNotice: () => void;
}

const SESSION_OVERRIDE_KEY = "sym_perf_mode_override_v1";
const SESSION_DISMISS_KEY = "sym_perf_notice_dismissed_v1";
const SLOW_LOAD_THRESHOLD_MS = 2000;

function readConnection(): NetworkInformationLike | null {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

function evaluateNetworkSlow(conn: NetworkInformationLike | null): {
  isSlow: boolean;
  reason: OptimizedReason;
} {
  if (!conn) return { isSlow: false, reason: null };
  if (conn.saveData) {
    return { isSlow: true, reason: "save-data" };
  }
  const eff = (conn.effectiveType || "").toLowerCase();
  if (eff === "slow-2g" || eff === "2g" || eff === "3g") {
    return { isSlow: true, reason: "slow-network" };
  }
  if (typeof conn.downlink === "number" && conn.downlink > 0 && conn.downlink < 1.5) {
    return { isSlow: true, reason: "slow-network" };
  }
  if (typeof conn.rtt === "number" && conn.rtt >= 450) {
    return { isSlow: true, reason: "slow-network" };
  }
  return { isSlow: false, reason: null };
}

function evaluateDeviceConstrained(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0 && nav.deviceMemory <= 2) {
    return true;
  }
  if (typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2) {
    return true;
  }
  return false;
}

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const PerformanceModeContext = createContext<PerformanceModeContextValue | null>(null);

export function PerformanceModeProvider({
  children,
  isAppLoading = false,
  onForceSkipLoader,
}: {
  children: React.ReactNode;
  isAppLoading?: boolean;
  onForceSkipLoader?: () => void;
}) {
  const bootStartRef = useRef<number>(typeof performance !== "undefined" ? performance.now() : Date.now());

  const [manualOverride, setManualOverrideState] = useState<PerformanceOverride>(() => {
    if (typeof sessionStorage === "undefined") return "auto";
    try {
      const saved = sessionStorage.getItem(SESSION_OVERRIDE_KEY);
      if (saved === "optimized" || saved === "full" || saved === "auto") return saved;
    } catch {}
    return "auto";
  });

  const [noticeDismissed, setNoticeDismissed] = useState<boolean>(() => {
    if (typeof sessionStorage === "undefined") return false;
    try {
      return sessionStorage.getItem(SESSION_DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => readReducedMotion());
  const [networkState, setNetworkState] = useState<{ isSlow: boolean; reason: OptimizedReason }>(() =>
    evaluateNetworkSlow(readConnection())
  );
  const [isConstrainedDevice] = useState<boolean>(() => evaluateDeviceConstrained());
  const [isSlowLoading, setIsSlowLoading] = useState<boolean>(false);
  const [slowLoadDetected, setSlowLoadDetected] = useState<boolean>(false);
  const [frameDropDetected, setFrameDropDetected] = useState<boolean>(false);

  const setManualOverride = useCallback((next: PerformanceOverride) => {
    setManualOverrideState(next);
    if (next !== "optimized") {
      setNoticeDismissed(false);
    }
    try {
      sessionStorage.setItem(SESSION_OVERRIDE_KEY, next);
      if (next !== "optimized") {
        sessionStorage.removeItem(SESSION_DISMISS_KEY);
      }
    } catch {}
  }, []);

  const dismissNotice = useCallback(() => {
    setNoticeDismissed(true);
    try {
      sessionStorage.setItem(SESSION_DISMISS_KEY, "1");
    } catch {}
  }, []);

  // Track reduced-motion accessibility setting dynamically
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  // Track Network Information API changes (e.g., throttling or switching to slow 3G)
  useEffect(() => {
    const conn = readConnection();
    if (!conn) return;
    const handleConnChange = () => {
      setNetworkState(evaluateNetworkSlow(conn));
    };
    conn.addEventListener?.("change", handleConnChange);
    return () => {
      conn.removeEventListener?.("change", handleConnChange);
    };
  }, []);

  // Detect slow initial loading if boot takes > 2s
  useEffect(() => {
    if (!isAppLoading) {
      setIsSlowLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setIsSlowLoading(true);
      setSlowLoadDetected(true);
    }, SLOW_LOAD_THRESHOLD_MS);
    return () => window.clearTimeout(timer);
  }, [isAppLoading]);

  const notifyAppReady = useCallback(() => {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const elapsed = now - bootStartRef.current;
    if (elapsed >= SLOW_LOAD_THRESHOLD_MS) {
      setSlowLoadDetected(true);
    }
    setIsSlowLoading(false);
  }, []);

  const enterLiteFromLoader = useCallback(() => {
    setSlowLoadDetected(true);
    setManualOverride("optimized");
    setIsSlowLoading(false);
    if (onForceSkipLoader) {
      onForceSkipLoader();
    }
  }, [onForceSkipLoader, setManualOverride]);

  // Lightweight runtime frame-budget monitor (only during first ~6 seconds after ready in auto mode)
  useEffect(() => {
    if (isAppLoading || manualOverride !== "auto" || frameDropDetected || prefersReducedMotion) {
      return;
    }

    let rafId = 0;
    let lastTs = 0;
    let consecutiveHeavyFrames = 0;
    let active = true;
    const monitorEnd = performance.now() + 6000;

    const tick = (ts: number) => {
      if (!active) return;
      if (lastTs > 0) {
        const delta = ts - lastTs;
        // Ignore tab-hidden / backgrounded frames (> 1000ms)
        if (delta > 85 && delta < 1000) {
          consecutiveHeavyFrames += 1;
          if (consecutiveHeavyFrames >= 5) {
            setFrameDropDetected(true);
            return;
          }
        } else if (delta <= 42) {
          consecutiveHeavyFrames = Math.max(0, consecutiveHeavyFrames - 1);
        }
      }
      lastTs = ts;
      if (ts < monitorEnd) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const startTimer = window.setTimeout(() => {
      if (active && document.visibilityState === "visible") {
        rafId = requestAnimationFrame(tick);
      }
    }, 600);

    return () => {
      active = false;
      window.clearTimeout(startTimer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isAppLoading, manualOverride, frameDropDetected, prefersReducedMotion]);

  const autoReason: OptimizedReason = useMemo(() => {
    if (prefersReducedMotion) return "reduced-motion";
    if (networkState.isSlow) return networkState.reason;
    if (slowLoadDetected) return "slow-load";
    if (isConstrainedDevice) return "slow-device";
    if (frameDropDetected) return "frame-budget";
    return null;
  }, [prefersReducedMotion, networkState, slowLoadDetected, isConstrainedDevice, frameDropDetected]);

  const isAutoSlowDetected = autoReason !== null;

  const isOptimizedMode = useMemo(() => {
    if (manualOverride === "optimized") return true;
    if (manualOverride === "full") return false;
    return isAutoSlowDetected;
  }, [manualOverride, isAutoSlowDetected]);

  const reason: OptimizedReason = useMemo(() => {
    if (manualOverride === "optimized") return isAutoSlowDetected ? autoReason : "manual";
    if (manualOverride === "full") return null;
    return autoReason;
  }, [manualOverride, isAutoSlowDetected, autoReason]);

  const reasonLabel = useMemo(() => {
    switch (reason) {
      case "save-data":
        return "Data Saver active — optimized display enabled for fast browsing.";
      case "slow-network":
        return "Slow network detected — optimized display enabled for fast loading.";
      case "slow-load":
        return "Slow connection load detected — lightweight view enabled.";
      case "slow-device":
        return "Lightweight display active for smooth device responsiveness.";
      case "frame-budget":
        return "Heavy motion paused automatically to keep scrolling smooth.";
      case "reduced-motion":
        return "Reduced motion preference active.";
      case "manual":
        return "Optimized Lite Display active — ambient animations paused.";
      default:
        return "Full studio motion active.";
    }
  }, [reason]);

  // Reflect optimized state on root <html> for zero-JS CSS degradation rules
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("sym-optimized-mode", isOptimizedMode);
    return () => {
      document.documentElement.classList.remove("sym-optimized-mode");
    };
  }, [isOptimizedMode]);

  const value = useMemo<PerformanceModeContextValue>(
    () => ({
      isOptimizedMode,
      isAutoSlowDetected,
      reason,
      reasonLabel,
      manualOverride,
      setManualOverride,
      isSlowLoading,
      notifyAppReady,
      enterLiteFromLoader,
      noticeDismissed,
      dismissNotice,
    }),
    [
      isOptimizedMode,
      isAutoSlowDetected,
      reason,
      reasonLabel,
      manualOverride,
      setManualOverride,
      isSlowLoading,
      notifyAppReady,
      enterLiteFromLoader,
      noticeDismissed,
      dismissNotice,
    ]
  );

  return (
    <PerformanceModeContext.Provider value={value}>
      {children}
    </PerformanceModeContext.Provider>
  );
}

const DEFAULT_FALLBACK: PerformanceModeContextValue = {
  isOptimizedMode: false,
  isAutoSlowDetected: false,
  reason: null,
  reasonLabel: "Full studio motion active.",
  manualOverride: "auto",
  setManualOverride: () => {},
  isSlowLoading: false,
  notifyAppReady: () => {},
  enterLiteFromLoader: () => {},
  noticeDismissed: false,
  dismissNotice: () => {},
};

export function usePerformanceMode(): PerformanceModeContextValue {
  const ctx = useContext(PerformanceModeContext);
  return ctx || DEFAULT_FALLBACK;
}
