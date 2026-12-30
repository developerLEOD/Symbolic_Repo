import { useEffect, useState } from "react";

let loaderComplete = false;
const listeners = new Set<(ready: boolean) => void>();

export function isLoaderAnimationReady(): boolean {
  return loaderComplete;
}

export function markLoaderComplete(ready: boolean = true): void {
  if (loaderComplete === ready) return;
  loaderComplete = ready;
  listeners.forEach((cb) => cb(ready));
}

/**
 * Returns false while the initial full-screen LoadingScreen is still visible,
 * then flips to true as soon as the loading screen finishes revealing the page.
 * Once completed, remains true for all subsequent client-side navigation.
 */
export function useLoaderAnimationReady(): boolean {
  const [ready, setReady] = useState<boolean>(() => loaderComplete);

  useEffect(() => {
    setReady(loaderComplete);
    const handler = (val: boolean) => setReady(val);
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  return ready;
}
