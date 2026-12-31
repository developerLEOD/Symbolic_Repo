import { useEffect, useState } from "react";

let loaderComplete = false;
let comingSoonBlocking = false;
const listeners = new Set<(ready: boolean) => void>();

function notifyListeners(): void {
  const ready = isLoaderAnimationReady();
  listeners.forEach((cb) => cb(ready));
}

export function isLoaderAnimationReady(): boolean {
  return loaderComplete && !comingSoonBlocking;
}

export function markLoaderComplete(ready: boolean = true): void {
  if (loaderComplete === ready) return;
  loaderComplete = ready;
  notifyListeners();
}

/**
 * Temporarily pauses entrance animations while the Coming Soon intro overlay
 * is actively covering the viewport, without ever blocking initial page unlock.
 */
export function setComingSoonBlocking(blocking: boolean): void {
  if (comingSoonBlocking === blocking) return;
  comingSoonBlocking = blocking;
  notifyListeners();
}

/**
 * Returns false while the initial full-screen LoadingScreen or an active
 * ComingSoonIntroOverlay is covering the viewport, then flips to true once
 * both are clear. Never deadlocks if the Coming Soon screen does not run.
 */
export function useLoaderAnimationReady(): boolean {
  const [ready, setReady] = useState<boolean>(() => isLoaderAnimationReady());

  useEffect(() => {
    setReady(isLoaderAnimationReady());
    const handler = (val: boolean) => setReady(val);
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  return ready;
}
