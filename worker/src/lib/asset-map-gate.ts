// Second-factor gate for /admin/asset-map.
// Layer 1: requireAdminPage (signed-in ADMIN session).
// Layer 2: ASSET_MAP_PASSPHRASE Wrangler secret -> short-lived HMAC cookie bound to the admin's user id.
// Fails closed: if the secret is not configured, the map can never be unlocked.
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "./auth";

export const ASSET_MAP_PATH = "/admin/asset-map";
const COOKIE = "wcpp_amap";
const TTL_SECONDS = 30 * 60;
export const MAX_FAILS = 5;
const FAIL_WINDOW_MIN = 15;

const enc = new TextEncoder();

async function hmacHex(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function signingKey(c: Context<AppEnv>): string | null {
  const pass = c.env.ASSET_MAP_PASSPHRASE?.trim();
  if (!pass) return null;
  // Rotating either secret invalidates every outstanding unlock cookie.
  return `amap:${pass}:${c.env.AUTH_SECRET ?? ""}`;
}

export function assetMapConfigured(c: Context<AppEnv>): boolean {
  return Boolean(c.env.ASSET_MAP_PASSPHRASE?.trim());
}

export async function hasAssetMapUnlock(c: Context<AppEnv>, userId: string): Promise<boolean> {
  const key = signingKey(c);
  const raw = getCookie(c, COOKIE);
  if (!key || !raw) return false;
  const [exp, sig] = raw.split(".");
  const expNum = Number(exp);
  if (!exp || !sig || !Number.isFinite(expNum) || expNum * 1000 < Date.now()) return false;
  const expected = await hmacHex(key, `${userId}.${exp}`);
  return safeEqual(sig, expected);
}

export async function verifyAssetMapPassphrase(c: Context<AppEnv>, attempt: string): Promise<boolean> {
  const pass = c.env.ASSET_MAP_PASSPHRASE?.trim();
  if (!pass) return false;
  // Compare HMAC digests (fixed length) so timing does not leak the passphrase length/prefix.
  const salt = c.env.AUTH_SECRET ?? "amap";
  const [a, b] = await Promise.all([hmacHex(salt, attempt.trim()), hmacHex(salt, pass)]);
  return safeEqual(a, b);
}

export async function grantAssetMapUnlock(c: Context<AppEnv>, userId: string): Promise<void> {
  const key = signingKey(c);
  if (!key) return;
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const sig = await hmacHex(key, `${userId}.${exp}`);
  setCookie(c, COOKIE, `${exp}.${sig}`, {
    path: ASSET_MAP_PATH,
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    maxAge: TTL_SECONDS,
  });
}

export function revokeAssetMapUnlock(c: Context<AppEnv>): void {
  deleteCookie(c, COOKIE, { path: ASSET_MAP_PATH, secure: true });
}

export async function recentAssetMapFails(c: Context<AppEnv>, userId: string): Promise<number> {
  try {
    const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60_000).toISOString();
    const row = await c.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM audit_logs WHERE actor_user_id = ? AND action = 'asset_map.unlock_fail' AND created_at >= ?",
    )
      .bind(userId, since)
      .first<{ n: number }>();
    return Number(row?.n ?? 0);
  } catch {
    return 0;
  }
}

export async function logAssetMapEvent(c: Context<AppEnv>, userId: string, action: "asset_map.unlock_ok" | "asset_map.unlock_fail"): Promise<void> {
  try {
    const ip = c.req.header("CF-Connecting-IP") ?? "";
    await c.env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, ?, 'page', ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), userId, action, ASSET_MAP_PATH, JSON.stringify({ ip }), new Date().toISOString())
      .run();
  } catch {
    /* audit is best-effort */
  }
}

export function sameOriginPost(c: Context<AppEnv>): boolean {
  const origin = c.req.header("Origin");
  if (origin && origin !== "null") {
    try {
      return new URL(origin).host === new URL(c.req.url).host;
    } catch {
      return false;
    }
  }
  return c.req.header("Sec-Fetch-Site") === "same-origin";
}

export const ASSET_MAP_FAIL_WINDOW_MIN = FAIL_WINDOW_MIN;
