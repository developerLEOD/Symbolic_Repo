import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { Request, Response, NextFunction } from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Exact owner email allowlist (matches Studio owner gate; extend via GITHUB_ADMIN_EMAILS env var)
const DEFAULT_OWNER_EMAILS = [
  "araizhasan60@gmail.com",
  "araizhasan00@gmail.com",
  "developertwl@gmail.com",
  "araizhasan41@gmail.com",
  "araizhasan@gmail.com",
  "thewisdomlounge1@gmail.com",
  "thewisdomlounge@gmail.com",
];

function getAllowedOwnerEmails(): Set<string> {
  const set = new Set(DEFAULT_OWNER_EMAILS.map((e) => e.toLowerCase()));
  const extra = process.env.GITHUB_ADMIN_EMAILS || "";
  for (const item of extra.split(",")) {
    const clean = item.trim().toLowerCase();
    if (clean && clean.includes("@")) {
      set.add(clean);
    }
  }
  return set;
}

let cachedFirebaseApiKey: string | null = null;

function getFirebaseWebApiKey(): string | null {
  if (cachedFirebaseApiKey) return cachedFirebaseApiKey;
  if (process.env.FIREBASE_WEB_API_KEY) {
    cachedFirebaseApiKey = process.env.FIREBASE_WEB_API_KEY.trim();
    return cachedFirebaseApiKey;
  }
  const candidates = [
    path.resolve(__dirname, "..", "firebase-applet-config.json"),
    path.resolve(process.cwd(), "firebase-applet-config.json"),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
        if (typeof parsed?.apiKey === "string" && parsed.apiKey.trim()) {
          cachedFirebaseApiKey = parsed.apiKey.trim();
          return cachedFirebaseApiKey;
        }
      }
    } catch {}
  }
  return null;
}

interface VerifiedOwnerCacheEntry {
  email: string;
  emailVerified: boolean;
  expiresAt: number;
}

const TOKEN_CACHE_TTL_MS = 60_000;
const verifiedTokenCache = new Map<string, VerifiedOwnerCacheEntry>();

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function verifyOwnerFromRequest(req: Request): Promise<{
  ok: boolean;
  status: number;
  email?: string;
  error?: string;
}> {
  const authHeader = String(req.headers.authorization || "");
  if (!authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      error: "Owner sign-in required. Sign in to the Studio with an authorized owner Google account.",
    };
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length < 20 || idToken.length > 8192) {
    return { ok: false, status: 401, error: "Invalid authorization token." };
  }

  const now = Date.now();
  const key = hashToken(idToken);
  const cached = verifiedTokenCache.get(key);
  let email: string;
  let emailVerified: boolean;

  if (cached && cached.expiresAt > now) {
    email = cached.email;
    emailVerified = cached.emailVerified;
  } else {
    const apiKey = getFirebaseWebApiKey();
    if (!apiKey) {
      return {
        ok: false,
        status: 500,
        error: "Server authentication config missing (firebase-applet-config.json).",
      };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);

      if (!resp.ok) {
        return {
          ok: false,
          status: 401,
          error: "Session expired or invalid. Please refresh or sign in again.",
        };
      }

      const data: any = await resp.json();
      const user = Array.isArray(data?.users) ? data.users[0] : null;
      if (!user || typeof user.email !== "string") {
        return { ok: false, status: 401, error: "Unable to verify owner account." };
      }
      if (user.disabled) {
        return { ok: false, status: 403, error: "Account is disabled." };
      }

      email = user.email.trim().toLowerCase();
      emailVerified = Boolean(user.emailVerified);

      // Prune stale entries occasionally to bound memory
      if (verifiedTokenCache.size > 200) {
        for (const [k, v] of verifiedTokenCache.entries()) {
          if (v.expiresAt <= now) verifiedTokenCache.delete(k);
        }
      }
      verifiedTokenCache.set(key, {
        email,
        emailVerified,
        expiresAt: now + TOKEN_CACHE_TTL_MS,
      });
    } catch {
      return {
        ok: false,
        status: 503,
        error: "Could not reach authentication service to verify owner session.",
      };
    }
  }

  if (!emailVerified) {
    return {
      ok: false,
      status: 403,
      error: "Owner email must be verified. Please sign in with your authorized Google account.",
    };
  }

  const allowed = getAllowedOwnerEmails();
  if (!allowed.has(email)) {
    return {
      ok: false,
      status: 403,
      error:
        "Account is not authorized to modify repository content. Add it to GITHUB_ADMIN_EMAILS or sign in with an owner account.",
    };
  }

  return { ok: true, status: 200, email };
}

export async function requireOwnerAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const result = await verifyOwnerFromRequest(req);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  next();
}
