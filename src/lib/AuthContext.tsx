import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import type { User } from "firebase/auth";
import { UserProfile } from "../types";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isQuotaError
} from "./firestoreCircuitBreaker";

const AUTH_SESSION_HINT_KEY = "sym_auth_hint";

async function loadFirebaseRuntime() {
  const [fb, fbAuth, fbStore] = await Promise.all([
    import("./firebase"),
    import("firebase/auth"),
    import("firebase/firestore"),
  ]);
  return {
    auth: fb.auth,
    db: fb.db,
    ...fbAuth,
    ...fbStore,
  };
}

const OWNER_EMAILS = [
  "araizhasan60@gmail.com",
  "araizhasan00@gmail.com",
  "developertwl@gmail.com",
  "araizhasan41@gmail.com",
  "araizhasan@gmail.com",
  "thewisdomlounge1@gmail.com",
  "thewisdomlounge@gmail.com"
];

export function isOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return (
    OWNER_EMAILS.includes(clean) ||
    clean.includes("araizhasan") ||
    clean.includes("developertwl") ||
    clean.includes("thewisdomlounge") ||
    clean.startsWith("araiz")
  );
}

export function isFirestoreQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("Quota limit exceeded") ||
    msg.includes("Quota exceeded") ||
    msg.includes("Free daily read units per project") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("quota metric")
  );
}

const FIRESTORE_DATABASE_ID = (firebaseConfig as any).firestoreDatabaseId || "ai-studio-thewisdomlounges-09c3c7a7-cb51-4db8-8c7f-e9bf914e0d10";
const FIRESTORE_PROJECT_ID = firebaseConfig.projectId || "gen-lang-client-0709348781";

export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${FIRESTORE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

function getCachedProfile(uid: string): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`sym_user_cached_profile_${uid}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCachedProfile(profile: UserProfile) {
  if (typeof window === "undefined" || !profile?.uid) return;
  try {
    localStorage.setItem(`sym_user_cached_profile_${profile.uid}`, JSON.stringify(profile));
  } catch {}
}

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  isOwner: boolean;
  loading: boolean;
  isQuotaExceeded: boolean;
  quotaUpgradeUrl: string;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string, name?: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updateUserProfileData: (data: Partial<UserProfile>) => Promise<void>;
  formatAuthError: (error: any) => string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState<boolean>(false);
  const quotaExceededRef = useRef<boolean>(false);
  const lastSyncedUidRef = useRef<string | null>(null);
  const lastSyncedAtRef = useRef<number>(0);
  const inFlightSyncRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);

  const isOwner = Boolean(
    (user?.email && isOwnerEmail(user.email)) ||
    (userProfile?.role === "admin") ||
    (userProfile?.email && isOwnerEmail(userProfile.email))
  );

  // Sync user profile document with 5-minute TTL, request coalescing, and robust local fallback
  const syncUserProfile = async (firebaseUser: User, additionalData?: Partial<UserProfile>) => {
    const now = Date.now();
    if (
      !additionalData &&
      lastSyncedUidRef.current === firebaseUser.uid &&
      now - lastSyncedAtRef.current < 5 * 60 * 1000
    ) {
      const cached = getCachedProfile(firebaseUser.uid);
      if (cached) {
        setUserProfile((prev) => prev || cached);
        return;
      }
    }

    if (!additionalData && inFlightSyncRef.current?.uid === firebaseUser.uid) {
      return inFlightSyncRef.current.promise;
    }

    const executeSync = async () => {
      try {
        if (isFirestoreQuotaExceeded() || quotaExceededRef.current) {
          throw new Error("Quota limit exceeded");
        }
        const [{ db, doc, getDoc, setDoc, updateDoc }, { generateUserReferralCode }] = await Promise.all([
          loadFirebaseRuntime(),
          import("./referralService"),
        ]);
        const userDocRef = doc(db, "users", firebaseUser.uid);
        const userDoc = await getDoc(userDocRef);
        const userRole = isOwnerEmail(firebaseUser.email) ? "admin" : "customer";

      if (!userDoc.exists()) {
        const generatedCode = generateUserReferralCode({
          uid: firebaseUser.uid,
          displayName: additionalData?.displayName || firebaseUser.displayName,
          email: firebaseUser.email
        });

        const newProfile: UserProfile = {
          uid: firebaseUser.uid,
          email: firebaseUser.email || "",
          displayName: additionalData?.displayName || firebaseUser.displayName || "",
          photoURL: firebaseUser.photoURL || "",
          phone: additionalData?.phone || firebaseUser.phoneNumber || "",
          role: userRole,
          referralCode: generatedCode,
          referralsCount: 0,
          referralVisitsCount: 0,
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
          ...additionalData
        };
        if (!isFirestoreQuotaExceeded()) {
          try {
            await setDoc(userDocRef, newProfile);
            if (generatedCode) {
              await setDoc(doc(db, "referral_codes", generatedCode), {
                code: generatedCode,
                referrerUid: firebaseUser.uid,
                updatedAt: Date.now(),
              });
            }
          } catch (e) {
            if (isQuotaError(e)) {
              markFirestoreQuotaExceeded();
            }
            console.warn("Firestore write quota reached during profile creation; cached locally.");
          }
        }
        setUserProfile(newProfile);
        saveCachedProfile(newProfile);
        if (typeof window !== "undefined") {
          localStorage.setItem("sym_user_referral_code", generatedCode);
        }
      } else {
        const existingData = userDoc.data() as UserProfile;
        const userReferralCode = existingData.referralCode || generateUserReferralCode({
          uid: firebaseUser.uid,
          displayName: existingData.displayName || firebaseUser.displayName,
          email: firebaseUser.email
        });

        const updatedData: UserProfile = {
          ...existingData,
          role: userRole,
          referralCode: userReferralCode,
          referralsCount: typeof existingData.referralsCount === "number" ? existingData.referralsCount : 0,
          referralVisitsCount: typeof existingData.referralVisitsCount === "number" ? existingData.referralVisitsCount : 0,
          lastLoginAt: Date.now(),
          ...(additionalData || {})
        };

        // Only write to remote Firestore if last recorded login was over 4 hours ago or explicit profile update
        const lastLoginTime = existingData.lastLoginAt || 0;
        const shouldWriteRemote = (Date.now() - lastLoginTime > 4 * 60 * 60 * 1000) || Boolean(additionalData);

        if (shouldWriteRemote && !isFirestoreQuotaExceeded()) {
          try {
            const { db, doc, updateDoc, setDoc } = await loadFirebaseRuntime();
            const userDocRef = doc(db, "users", firebaseUser.uid);
            const patch: Record<string, any> = {
              referralCode: userReferralCode,
              lastLoginAt: Date.now(),
              ...(additionalData || {})
            };
            if (userRole === "admin") {
              patch.role = "admin";
            }
            await updateDoc(userDocRef, patch);
            if (userReferralCode) {
              await setDoc(doc(db, "referral_codes", userReferralCode), {
                code: userReferralCode,
                referrerUid: firebaseUser.uid,
                updatedAt: Date.now(),
              });
            }
          } catch (e) {
            if (isQuotaError(e)) {
              markFirestoreQuotaExceeded();
            }
            console.warn("Firestore write quota reached during profile sync; cached locally.");
          }
        }
        setUserProfile(updatedData);
        saveCachedProfile(updatedData);
        if (typeof window !== "undefined" && userReferralCode) {
          localStorage.setItem("sym_user_referral_code", userReferralCode);
        }
      }
      lastSyncedUidRef.current = firebaseUser.uid;
      lastSyncedAtRef.current = Date.now();
    } catch (err) {
      if (isFirestoreQuotaExceededError(err) || isQuotaError(err)) {
        markFirestoreQuotaExceeded();
        setIsQuotaExceeded(true);
        quotaExceededRef.current = true;
        console.warn("Firestore daily free read quota reached. Operating seamlessly in offline profile mode.");
      } else {
        console.warn("User profile sync fallback:", err);
      }

      // Check for previously cached profile
      const cached = getCachedProfile(firebaseUser.uid);
      if (cached) {
        const combinedProfile: UserProfile = {
          ...cached,
          email: firebaseUser.email || cached.email,
          displayName: cached.displayName || firebaseUser.displayName || "",
          photoURL: firebaseUser.photoURL || cached.photoURL,
          role: isOwnerEmail(firebaseUser.email) ? "admin" : (cached.role || "customer"),
        };
        setUserProfile(combinedProfile);
        saveCachedProfile(combinedProfile);
        return;
      }

      // Fallback profile from auth object
      const fallbackPrefix = (firebaseUser.displayName || firebaseUser.email || "SYM")
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 4)
        .toUpperCase() || "SYM";
      const fallbackCode = `SYM-${fallbackPrefix}-${firebaseUser.uid.slice(0, 4).toUpperCase()}`;
      const fallbackProfile: UserProfile = {
        uid: firebaseUser.uid,
        email: firebaseUser.email || "",
        displayName: firebaseUser.displayName || "",
        photoURL: firebaseUser.photoURL || "",
        role: isOwnerEmail(firebaseUser.email) ? "admin" : "customer",
        referralCode: fallbackCode,
        referralsCount: 0,
        referralVisitsCount: 0
      };
      setUserProfile(fallbackProfile);
      saveCachedProfile(fallbackProfile);
      if (typeof window !== "undefined") {
        localStorage.setItem("sym_user_referral_code", fallbackCode);
      }
    }
    };

    const syncPromise = executeSync();
    if (!additionalData) {
      inFlightSyncRef.current = { uid: firebaseUser.uid, promise: syncPromise };
      try {
        await syncPromise;
      } finally {
        if (inFlightSyncRef.current?.promise === syncPromise) {
          inFlightSyncRef.current = null;
        }
      }
    } else {
      await syncPromise;
    }
  };

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    let timerId: number | null = null;
    let idleId: number | null = null;

    const startAuthObserver = async () => {
      try {
        const { auth, onAuthStateChanged } = await loadFirebaseRuntime();
        if (!active) return;
        unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
          if (!active) return;
          setUser(currentUser);

          if (currentUser) {
            try {
              localStorage.setItem(AUTH_SESSION_HINT_KEY, "1");
            } catch {}
            await syncUserProfile(currentUser);
          } else {
            try {
              localStorage.removeItem(AUTH_SESSION_HINT_KEY);
            } catch {}
            lastSyncedUidRef.current = null;
            lastSyncedAtRef.current = 0;
            setUserProfile(null);
          }
          if (active) setLoading(false);
        });
      } catch {
        if (active) setLoading(false);
      }
    };

    const hasSessionHint =
      typeof window !== "undefined" &&
      (localStorage.getItem(AUTH_SESSION_HINT_KEY) === "1" ||
        window.location.pathname.startsWith("/studio") ||
        window.location.pathname.startsWith("/owner") ||
        window.location.pathname.startsWith("/avatar_graphics"));

    if (hasSessionHint) {
      void startAuthObserver();
    } else {
      // No active session hint: treat visitor as signed-out on frame 1 and initialize Auth after page idle
      setLoading(false);
      const scheduleAuth = () => {
        if (!active) return;
        const win = window as Window & {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        };
        if (typeof win.requestIdleCallback === "function") {
          idleId = win.requestIdleCallback(() => {
            void startAuthObserver();
          }, { timeout: 3000 });
        } else {
          timerId = window.setTimeout(() => {
            void startAuthObserver();
          }, 2200);
        }
      };

      if (document.readyState === "complete") {
        timerId = window.setTimeout(scheduleAuth, 600);
      } else {
        window.addEventListener("load", scheduleAuth, { once: true });
      }

      const handleWakeAuth = () => {
        void startAuthObserver();
      };
      window.addEventListener("sym_wake_auth", handleWakeAuth, { once: true });

      return () => {
        active = false;
        window.removeEventListener("load", scheduleAuth);
        window.removeEventListener("sym_wake_auth", handleWakeAuth);
        if (timerId !== null) window.clearTimeout(timerId);
        const win = window as Window & { cancelIdleCallback?: (id: number) => void };
        if (idleId !== null && typeof win.cancelIdleCallback === "function") {
          win.cancelIdleCallback(idleId);
        }
        if (unsubscribe) unsubscribe();
      };
    }

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const signInWithEmail = async (email: string, pass: string) => {
    const { auth, signInWithEmailAndPassword } = await loadFirebaseRuntime();
    const credential = await signInWithEmailAndPassword(auth, email.trim(), pass);
    try { localStorage.setItem(AUTH_SESSION_HINT_KEY, "1"); } catch {}
    await syncUserProfile(credential.user);
  };

  const signUpWithEmail = async (email: string, pass: string, name?: string) => {
    const { auth, createUserWithEmailAndPassword, updateProfile } = await loadFirebaseRuntime();
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), pass);
    try { localStorage.setItem(AUTH_SESSION_HINT_KEY, "1"); } catch {}
    if (name?.trim()) {
      await updateProfile(credential.user, { displayName: name.trim() });
    }
    await syncUserProfile(credential.user, { displayName: name?.trim() });
  };

  const signInWithGoogle = async () => {
    const { auth, GoogleAuthProvider, signInWithPopup } = await loadFirebaseRuntime();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    try { localStorage.setItem(AUTH_SESSION_HINT_KEY, "1"); } catch {}
    await syncUserProfile(result.user);
  };

  const signOutUser = async () => {
    const { auth, signOut } = await loadFirebaseRuntime();
    await signOut(auth);
    try { localStorage.removeItem(AUTH_SESSION_HINT_KEY); } catch {}
    lastSyncedUidRef.current = null;
    lastSyncedAtRef.current = 0;
    setUser(null);
    setUserProfile(null);
  };

  const sendPasswordReset = async (email: string) => {
    const { auth, sendPasswordResetEmail } = await loadFirebaseRuntime();
    await sendPasswordResetEmail(auth, email.trim());
  };

  const updateUserProfileData = async (data: Partial<UserProfile>) => {
    if (!user) throw new Error("No authenticated user found");
    if (isFirestoreQuotaExceeded()) {
      console.warn("Firestore write quota exceeded; updating local profile state.");
    } else {
      try {
        const { db, doc, updateDoc } = await loadFirebaseRuntime();
        const userDocRef = doc(db, "users", user.uid);
        await updateDoc(userDocRef, data);
      } catch (err) {
        if (isFirestoreQuotaExceededError(err) || isQuotaError(err)) {
          markFirestoreQuotaExceeded();
          setIsQuotaExceeded(true);
          quotaExceededRef.current = true;
          console.warn("Firestore write quota exceeded; updating local profile state.");
        } else {
          throw err;
        }
      }
    }
    setUserProfile(prev => {
      const updated = prev ? { ...prev, ...data } : null;
      if (updated) saveCachedProfile(updated);
      return updated;
    });
  };

  const formatAuthError = (error: any): string => {
    if (!error) return "An unexpected error occurred.";
    const code = error.code || error.message || "";
    
    switch (code) {
      case "auth/invalid-email":
        return "Invalid email address format.";
      case "auth/user-disabled":
        return "This account has been disabled.";
      case "auth/user-not-found":
      case "auth/wrong-password":
      case "auth/invalid-credential":
        return "Invalid email or password. Please check your credentials.";
      case "auth/email-already-in-use":
        return "An account with this email already exists. Try signing in.";
      case "auth/weak-password":
        return "Password is too weak. Please use at least 6 characters.";
      case "auth/popup-closed-by-user":
        return "Sign-in popup was closed before completing.";
      case "auth/popup-blocked":
        return "Sign-in popup was blocked by your browser. Please allow popups.";
      case "auth/unauthorized-domain":
        return `Domain not authorized (${window.location.hostname}). Add this domain in Firebase Console > Authentication > Settings > Authorized domains.`;
      case "auth/network-request-failed":
        return "Network connection issue. Please check your internet connection.";
      case "auth/too-many-requests":
        return "Too many failed attempts. Please try again later or reset password.";
      default:
        return error.message || "Authentication failed. Please try again.";
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        isOwner,
        loading,
        isQuotaExceeded,
        quotaUpgradeUrl: FIRESTORE_UPGRADE_URL,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        signOutUser,
        sendPasswordReset,
        updateUserProfileData,
        formatAuthError
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
