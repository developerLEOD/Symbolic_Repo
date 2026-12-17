import { getApp, getApps, initializeApp } from "firebase/app";
import {
  type Firestore,
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  isFirestoreQuotaExceeded,
  isQuotaError,
  markFirestoreQuotaExceeded,
} from "./firestoreCircuitBreaker";

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || "(default)";

function createFirestoreInstance(): Firestore {
  if (typeof window === "undefined") {
    return getFirestore(app, databaseId);
  }
  try {
    // Auto-detect long-polling only when proxies/firewalls block WebChannel streaming,
    // avoiding 20s hanging Listen/channel requests on healthy browsers.
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      },
      databaseId
    );
  } catch {
    // Firestore was already initialized for this app/database (e.g. module reload)
    return getFirestore(app, databaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
if (typeof globalThis !== "undefined") {
  (globalThis as { __sym_firebase_auth__?: typeof auth }).__sym_firebase_auth__ = auth;
}

let connectionTestInFlight: Promise<void> | null = null;
let onlineRetryRegistered = false;

function scheduleOnlineRetry() {
  if (typeof window === "undefined" || onlineRetryRegistered) return;
  onlineRetryRegistered = true;
  window.addEventListener(
    "online",
    () => {
      onlineRetryRegistered = false;
      enableNetwork(db).catch(() => {});
      void testConnection();
    },
    { once: true }
  );
}

function hasPlaceholderConfig(): boolean {
  const projectId = firebaseConfig?.projectId || "";
  const apiKey = firebaseConfig?.apiKey || "";
  return !projectId || !apiKey || projectId === "remixed-project-id";
}

async function verifyFirestoreConfigViaRest(): Promise<"valid" | "invalid-config" | "network-error"> {
  if (hasPlaceholderConfig()) return "invalid-config";
  if (typeof fetch === "undefined") return "network-error";
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), 5000) : null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/test/connection?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const res = await fetch(url, {
      method: "GET",
      signal: controller?.signal,
    });
    if (res.ok || res.status === 403) {
      return "valid";
    }
    if (res.status === 404) {
      const body = await res.text().catch(() => "");
      if (body.includes("Database") && body.includes("does not exist")) {
        return "invalid-config";
      }
      // Document not found confirms project, API key, database ID, and rules are reachable
      return "valid";
    }
    if (res.status === 400) {
      return "invalid-config";
    }
    return "network-error";
  } catch {
    return "network-error";
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

// Connection health check path per Firebase Skill mandate
export async function testConnection(): Promise<void> {
  if (typeof window === "undefined") return;
  if (isFirestoreQuotaExceeded()) return;
  if (hasPlaceholderConfig()) {
    console.error("Please check your Firebase configuration.");
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    scheduleOnlineRetry();
    return;
  }
  if (connectionTestInFlight) return connectionTestInFlight;

  connectionTestInFlight = (async () => {
    try {
      await getDocFromServer(doc(db, "test", "connection"));
    } catch (error) {
      if (isQuotaError(error)) {
        markFirestoreQuotaExceeded();
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("the client is offline") || (error as { code?: string })?.code === "unavailable") {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          scheduleOnlineRetry();
          return;
        }
        const status = await verifyFirestoreConfigViaRest();
        if (status === "invalid-config") {
          console.error("Please check your Firebase configuration.");
        } else if (status === "valid") {
          // Database config is valid; re-enable network for subsequent reads after transient stream timeout
          await enableNetwork(db).catch(() => {});
        } else {
          console.warn("Firestore backend is temporarily unreachable; operating in offline cache mode until connectivity resumes.");
          scheduleOnlineRetry();
        }
      }
    } finally {
      connectionTestInFlight = null;
    }
  })();

  return connectionTestInFlight;
}

if (typeof window !== "undefined") {
  const scheduleConnectionCheck = () => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === "function") {
      win.requestIdleCallback(() => {
        void testConnection();
      }, { timeout: 3000 });
    } else {
      window.setTimeout(() => {
        void testConnection();
      }, 2200);
    }
  };

  if (document.readyState === "complete") {
    window.setTimeout(scheduleConnectionCheck, 500);
  } else {
    window.addEventListener("load", scheduleConnectionCheck, { once: true });
  }
}



