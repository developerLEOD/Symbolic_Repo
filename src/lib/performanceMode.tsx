import React, { createContext, useContext, useEffect, useMemo } from "react";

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

interface PerformanceModeContextValue {
  isOptimizedMode: boolean;
  isAutoSlowDetected: boolean;
  reason: OptimizedReason;
  reasonLabel: string;
  manualOverride: PerformanceOverride;
  setManualOverride: (next: PerformanceOverride) => void;
  isSlowLoading: boolean;
  notifyAppReady: () => void;
  enterLiteFromLoader: () => void;
  noticeDismissed: boolean;
  dismissNotice: () => void;
}

const SESSION_OVERRIDE_KEY = "sym_perf_mode_override_v1";
const SESSION_DISMISS_KEY = "sym_perf_notice_dismissed_v1";

const FULL_MOTION_VALUE: PerformanceModeContextValue = {
  isOptimizedMode: false,
  isAutoSlowDetected: false,
  reason: null,
  reasonLabel: "Full studio motion active.",
  manualOverride: "full",
  setManualOverride: () => {},
  isSlowLoading: false,
  notifyAppReady: () => {},
  enterLiteFromLoader: () => {},
  noticeDismissed: true,
  dismissNotice: () => {},
};

const PerformanceModeContext = createContext<PerformanceModeContextValue>(FULL_MOTION_VALUE);

export function PerformanceModeProvider({
  children,
}: {
  children: React.ReactNode;
  isAppLoading?: boolean;
  onForceSkipLoader?: () => void;
}) {
  // Ensure no stale lite-mode class or session flag persists from earlier visits
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.remove("sym-optimized-mode");
    }
    try {
      sessionStorage.removeItem(SESSION_OVERRIDE_KEY);
      sessionStorage.removeItem(SESSION_DISMISS_KEY);
    } catch {}
  }, []);

  const value = useMemo<PerformanceModeContextValue>(() => FULL_MOTION_VALUE, []);

  return (
    <PerformanceModeContext.Provider value={value}>
      {children}
    </PerformanceModeContext.Provider>
  );
}

export function usePerformanceMode(): PerformanceModeContextValue {
  return useContext(PerformanceModeContext);
}
