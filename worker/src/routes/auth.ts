import type { Context } from "hono";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  type AppEnv,
  createGoogleClient,
  generateNewsletterUnsubscribeToken,
  generateOAuthArtifacts,
  generateSessionToken,
  getGoogleCredentials,
  hashSessionToken,
  isSecureRequest,
  OAUTH_CALLBACK_COOKIE,
  OAUTH_COOKIE_TTL_SECONDS,
  OAUTH_NONCE_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  TOAST_COOKIE_NAME,
  TOAST_COOKIE_TTL_SECONDS,
  verifyGoogleIdToken,
} from "../lib/auth";
import { sanitizeCallbackUrl } from "../lib/redirect";

const authRoutes = new Hono<AppEnv>();

function setOAuthTempCookies(
  c: Context<AppEnv>,
  artifacts: { state: string; codeVerifier: string; nonce: string },
  callbackUrl: string,
) {
  const secure = isSecureRequest(c.req.url);
  const opts = {
    httpOnly: true,
    sameSite: "Lax" as const,
    path: "/",
    secure,
    maxAge: OAUTH_COOKIE_TTL_SECONDS,
  };
  setCookie(c, OAUTH_STATE_COOKIE, artifacts.state, opts);
  setCookie(c, OAUTH_VERIFIER_COOKIE, artifacts.codeVerifier, opts);
  setCookie(c, OAUTH_NONCE_COOKIE, artifacts.nonce, opts);
  setCookie(c, OAUTH_CALLBACK_COOKIE, callbackUrl, opts);
}

function clearOAuthTempCookies(c: Context<AppEnv>) {
  const secure = isSecureRequest(c.req.url);
  const opts = { path: "/", secure };
  deleteCookie(c, OAUTH_STATE_COOKIE, opts);
  deleteCookie(c, OAUTH_VERIFIER_COOKIE, opts);
  deleteCookie(c, OAUTH_NONCE_COOKIE, opts);
  deleteCookie(c, OAUTH_CALLBACK_COOKIE, opts);
}

async function initiateGoogleOAuth(
  c: Context<AppEnv>,
  rawCallbackUrl?: string,
) {
  const callbackUrl = sanitizeCallbackUrl(rawCallbackUrl, "/profile");
  const artifacts = generateOAuthArtifacts();
  const google = createGoogleClient(c.env, c.req.url);

  const authUrl = google.createAuthorizationURL(
    artifacts.state,
    artifacts.codeVerifier,
    ["openid", "email", "profile"],
  );
  authUrl.searchParams.set("prompt", "select_account");
  authUrl.searchParams.set("nonce", artifacts.nonce);

  setOAuthTempCookies(c, artifacts, callbackUrl);
  c.header("Cache-Control", "no-store");
  return c.redirect(authUrl.toString(), 302);
}

authRoutes.post("/auth/google", async (c) => {
  let rawCallback = c.req.query("callbackUrl");
  if (!rawCallback) {
    const contentType = c.req.header("content-type") ?? "";
    if (
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data")
    ) {
      const body = await c.req.parseBody();
      if (typeof body.callbackUrl === "string") {
        rawCallback = body.callbackUrl;
      }
    }
  }
  return initiateGoogleOAuth(c, rawCallback);
});

authRoutes.get("/auth/google/start", async (c) => {
  return initiateGoogleOAuth(c, c.req.query("callbackUrl"));
});

authRoutes.get("/auth/google/callback", async (c) => {
  c.header("Cache-Control", "no-store");

  const oauthError = c.req.query("error");
  if (oauthError) {
    clearOAuthTempCookies(c);
    return c.redirect(
      `/auth/error?error=${encodeURIComponent(oauthError)}`,
      302,
    );
  }

  const code = c.req.query("code");
  const state = c.req.query("state");
  const storedState = getCookie(c, OAUTH_STATE_COOKIE);
  const codeVerifier = getCookie(c, OAUTH_VERIFIER_COOKIE);
  const storedNonce = getCookie(c, OAUTH_NONCE_COOKIE);
  const callbackUrl = sanitizeCallbackUrl(
    getCookie(c, OAUTH_CALLBACK_COOKIE),
    "/profile",
  );

  clearOAuthTempCookies(c);

  if (
    !code ||
    !state ||
    !storedState ||
    !codeVerifier ||
    !storedNonce ||
    state !== storedState
  ) {
    return c.redirect("/auth/error?error=OAuthCallback", 302);
  }

  try {
    const google = createGoogleClient(c.env, c.req.url);
    const tokens = await google.validateAuthorizationCode(code, codeVerifier);
    const idToken = tokens.idToken();
    const { clientId } = getGoogleCredentials(c.env);
    const profile = await verifyGoogleIdToken(idToken, clientId, storedNonce);

    if (!profile.emailVerified) {
      return c.redirect("/auth/error?error=Verification", 302);
    }

    const nowIso = new Date().toISOString();
    const expiresAtIso = new Date(
      Date.now() + SESSION_TTL_SECONDS * 1000,
    ).toISOString();
    const sessionToken = generateSessionToken();
    const tokenHash = await hashSessionToken(sessionToken);
    const sessionId = crypto.randomUUID();

    const existingAccount = await c.env.DB.prepare(
      `SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_account_id = ? LIMIT 1`,
    )
      .bind("google", profile.sub)
      .first<{ user_id: string }>();

    if (existingAccount) {
      await c.env.DB.batch([
        c.env.DB.prepare(
          `UPDATE users SET name = ?, avatar_url = ?, updated_at = ?, last_sign_in_at = ? WHERE id = ?`,
        ).bind(
          profile.name,
          profile.avatarUrl,
          nowIso,
          nowIso,
          existingAccount.user_id,
        ),
        c.env.DB.prepare(
          `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
        ).bind(
          sessionId,
          existingAccount.user_id,
          tokenHash,
          expiresAtIso,
          nowIso,
        ),
      ]);
    } else {
      const existingEmailUser = await c.env.DB.prepare(
        `SELECT id FROM users WHERE email = ? LIMIT 1`,
      )
        .bind(profile.email)
        .first<{ id: string }>();

      if (existingEmailUser) {
        return c.redirect("/auth/error?error=OAuthAccountNotLinked", 302);
      }

      const userId = crypto.randomUUID();
      const oauthAccountId = crypto.randomUUID();
      const unsubscribeToken = generateNewsletterUnsubscribeToken();

      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO users (id, email, name, avatar_url, newsletter_opt_in, newsletter_unsubscribe_token, role, created_at, updated_at, last_sign_in_at)
           VALUES (?, ?, ?, ?, 0, ?, 'USER', ?, ?, ?)`,
        ).bind(
          userId,
          profile.email,
          profile.name,
          profile.avatarUrl,
          unsubscribeToken,
          nowIso,
          nowIso,
          nowIso,
        ),
        c.env.DB.prepare(
          `INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).bind(oauthAccountId, userId, "google", profile.sub, nowIso),
        c.env.DB.prepare(
          `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).bind(sessionId, userId, tokenHash, expiresAtIso, nowIso),
      ]);
    }

    const secure = isSecureRequest(c.req.url);
    setCookie(c, SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      secure,
      maxAge: SESSION_TTL_SECONDS,
    });
    setCookie(c, TOAST_COOKIE_NAME, "welcome", {
      httpOnly: false,
      sameSite: "Lax",
      path: "/",
      secure,
      maxAge: TOAST_COOKIE_TTL_SECONDS,
    });

    return c.redirect(callbackUrl, 302);
  } catch {
    return c.redirect("/auth/error?error=OAuthCallback", 302);
  }
});

authRoutes.post("/auth/logout", async (c) => {
  c.header("Cache-Control", "no-store");

  const sessionId = c.get("sessionId");
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);

  if (sessionId) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?")
      .bind(sessionId)
      .run();
  } else if (rawToken) {
    const tokenHash = await hashSessionToken(rawToken);
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(tokenHash)
      .run();
  }

  const secure = isSecureRequest(c.req.url);
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/", secure });
  setCookie(c, TOAST_COOKIE_NAME, "signed_out", {
    httpOnly: false,
    sameSite: "Lax",
    path: "/",
    secure,
    maxAge: TOAST_COOKIE_TTL_SECONDS,
  });

  const accept = c.req.header("accept") ?? "";
  if (accept.includes("application/json")) {
    return c.json({ ok: true }, 200);
  }
  return c.redirect("/", 302);
});

authRoutes.get("/api/auth/me", (c) => {
  c.header("Cache-Control", "no-store");
  return c.json({ user: c.get("user") ?? null }, 200);
});

export { authRoutes };
