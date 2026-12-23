import { Google, generateCodeVerifier, generateState } from "arctic";
import { createRemoteJWKSet, jwtVerify } from "jose";

export const UNCONFIGURED_GOOGLE_CLIENT_ID = "UNCONFIGURED_GOOGLE_CLIENT_ID";
export const UNCONFIGURED_GOOGLE_CLIENT_SECRET =
  "UNCONFIGURED_GOOGLE_CLIENT_SECRET";
export const UNCONFIGURED_FACEBOOK_APP_ID = "UNCONFIGURED_FACEBOOK_APP_ID";
export const UNCONFIGURED_FACEBOOK_APP_SECRET =
  "UNCONFIGURED_FACEBOOK_APP_SECRET";
export const FACEBOOK_GRAPH_VERSION = "v27.0";

export const SESSION_COOKIE_NAME = "wcpp_session";
export const OAUTH_STATE_COOKIE = "wcpp_oauth_state";
export const OAUTH_VERIFIER_COOKIE = "wcpp_oauth_verifier";
export const OAUTH_NONCE_COOKIE = "wcpp_oauth_nonce";
export const OAUTH_CALLBACK_COOKIE = "wcpp_oauth_callback";
export const FACEBOOK_OAUTH_STATE_COOKIE = "wcpp_fb_oauth_state";
export const FACEBOOK_OAUTH_CALLBACK_COOKIE = "wcpp_fb_oauth_callback";
export const TOAST_COOKIE_NAME = "wcpp_toast";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const OAUTH_COOKIE_TTL_SECONDS = 60 * 10; // 10 minutes
export const TOAST_COOKIE_TTL_SECONDS = 60 * 2; // 2 minutes

export const GOOGLE_JWKS_URL = new URL(
  "https://www.googleapis.com/oauth2/v3/certs",
);

export type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  firstName: string;
  avatarUrl: string | null;
  newsletterOptIn: boolean;
  newsletterUpdatedAt: string | null;
  onboardingCompletedAt: string | null;
  role: string;
  suspendedAt: string | null;
  lastSignInAt: string | null;
  createdAt: string;
};

export type AuthBindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  ENVIRONMENT?: string;
  AUTH_SECRET?: string;
  ASSET_MAP_PASSPHRASE?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  FACEBOOK_APP_ID?: string;
  FACEBOOK_APP_SECRET?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_PUBLISHABLE_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_PRO_MONTHLY?: string;
  STRIPE_PRICE_PRO_YEARLY?: string;
  REFERRAL_CREDIT_CENTS?: string;
  REFERRAL_CREDIT_CURRENCY?: string;
  PLAY_PACKAGE_NAME?: string;
  PLAY_PRODUCT_PRO_MONTHLY?: string;
  PLAY_PRODUCT_PRO_YEARLY?: string;
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON?: string;
  GOOGLE_PLAY_WEBHOOK_SECRET?: string;
  RESEND_API_KEY?: string;
  GMAIL_RELAY_WEBHOOK_URL?: string;
  RELAY_SECRET?: string;
  GOOGLE_MAPS_BROWSER_KEY?: string;
  GOOGLE_MAPS_SERVER_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  OFFLINE_BUNDLE_URL?: string;
  OFFLINE_BUNDLE_TOKEN?: string;
  IDENTIFICATION_PHOTOS?: R2Bucket;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  AI_GATEWAY_URL?: string;
  NOTION_TOKEN?: string;
  NOTION_DEMAND_DB_ID?: string;
};

export type AuthVariables = {
  user: AuthUser | null;
  sessionId: string | null;
};

export type AppEnv = {
  Bindings: AuthBindings;
  Variables: AuthVariables;
};

export type VerifiedGoogleProfile = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
};

let cachedGoogleJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getGoogleJwks() {
  if (!cachedGoogleJwks) {
    cachedGoogleJwks = createRemoteJWKSet(GOOGLE_JWKS_URL);
  }
  return cachedGoogleJwks;
}

export function resetGoogleJwksCacheForTests() {
  cachedGoogleJwks = null;
}

export function getGoogleCredentials(env: AuthBindings): {
  clientId: string;
  clientSecret: string;
} {
  const clientId =
    env.GOOGLE_CLIENT_ID?.trim() || UNCONFIGURED_GOOGLE_CLIENT_ID;
  const clientSecret =
    env.GOOGLE_CLIENT_SECRET?.trim() || UNCONFIGURED_GOOGLE_CLIENT_SECRET;
  return { clientId, clientSecret };
}

export function getGoogleRedirectUri(requestUrl: string): string {
  const url = new URL(requestUrl);
  return `${url.origin}/auth/google/callback`;
}

export function getFacebookCredentials(env: AuthBindings): {
  appId: string;
  appSecret: string;
  isConfigured: boolean;
} {
  const appId = env.FACEBOOK_APP_ID?.trim() || UNCONFIGURED_FACEBOOK_APP_ID;
  const appSecret =
    env.FACEBOOK_APP_SECRET?.trim() || UNCONFIGURED_FACEBOOK_APP_SECRET;
  const isConfigured =
    !appId.startsWith("UNCONFIGURED_") &&
    !appSecret.startsWith("UNCONFIGURED_");
  return { appId, appSecret, isConfigured };
}

export function getFacebookRedirectUri(requestUrl: string): string {
  const url = new URL(requestUrl);
  if (
    url.hostname === "plantproject.ca" ||
    url.hostname === "www.plantproject.ca"
  ) {
    return "https://www.plantproject.ca/auth/facebook/callback";
  }
  return `${url.origin}/auth/facebook/callback`;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export async function computeFacebookAppSecretProof(
  accessToken: string,
  appSecret: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(accessToken),
  );
  return bytesToHex(new Uint8Array(signature));
}

export function createGoogleClient(
  env: AuthBindings,
  requestUrl: string,
): Google {
  const { clientId, clientSecret } = getGoogleCredentials(env);
  const redirectUri = getGoogleRedirectUri(requestUrl);
  return new Google(clientId, clientSecret, redirectUri);
}

export function isSecureRequest(requestUrl: string): boolean {
  return new URL(requestUrl).protocol === "https:";
}

export function deriveFirstName(name: string | null, email: string): string {
  const trimmed = name?.trim();
  if (trimmed) {
    return trimmed.split(/\s+/)[0] ?? trimmed;
  }
  return email.split("@")[0] ?? "Gardener";
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function generateNewsletterUnsubscribeToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateOAuthNonce(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function generateOAuthArtifacts(): {
  state: string;
  codeVerifier: string;
  nonce: string;
} {
  return {
    state: generateState(),
    codeVerifier: generateCodeVerifier(),
    nonce: generateOAuthNonce(),
  };
}

export async function hashSessionToken(token: string): Promise<string> {
  const encoded = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string,
  expectedNonce: string,
): Promise<VerifiedGoogleProfile> {
  const { payload } = await jwtVerify(idToken, getGoogleJwks(), {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: expectedClientId,
  });

  if (typeof payload.nonce !== "string" || payload.nonce !== expectedNonce) {
    throw new Error("Invalid OIDC nonce");
  }

  if (typeof payload.sub !== "string" || payload.sub.length === 0) {
    throw new Error("Missing sub claim");
  }

  if (typeof payload.email !== "string" || payload.email.length === 0) {
    throw new Error("Missing email claim");
  }

  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === "string" ? payload.name : null,
    avatarUrl: typeof payload.picture === "string" ? payload.picture : null,
  };
}
