import type { Context } from "hono";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  type AppEnv,
  computeFacebookAppSecretProof,
  constantTimeEqual,
  createGoogleClient,
  FACEBOOK_GRAPH_VERSION,
  FACEBOOK_OAUTH_CALLBACK_COOKIE,
  FACEBOOK_OAUTH_STATE_COOKIE,
  generateNewsletterUnsubscribeToken,
  generateOAuthArtifacts,
  generateOAuthNonce,
  generateSessionToken,
  getFacebookCredentials,
  getFacebookRedirectUri,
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
import { getEffectiveFeatures, getGreenhouseAccess } from "../lib/entitlements";
import { sanitizeCallbackUrl } from "../lib/redirect";
import {
  attributeReferralOnSignup,
  generateUniqueReferralCode,
  REFERRAL_COOKIE_NAME,
} from "../lib/referrals";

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
  const storedReferralCode = getCookie(c, REFERRAL_COOKIE_NAME);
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
      const referralCode = await generateUniqueReferralCode(c.env.DB);

      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO users (id, email, name, avatar_url, newsletter_opt_in, newsletter_unsubscribe_token, referral_code, role, created_at, updated_at, last_sign_in_at)
           VALUES (?, ?, ?, ?, 0, ?, ?, 'USER', ?, ?, ?)`,
        ).bind(
          userId,
          profile.email,
          profile.name,
          profile.avatarUrl,
          unsubscribeToken,
          referralCode,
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

      if (storedReferralCode) {
        await attributeReferralOnSignup(c.env.DB, {
          referredUserId: userId,
          referralCode: storedReferralCode,
          nowIso,
          isNewUser: true,
        });
      }
    }

    const secure = isSecureRequest(c.req.url);
    if (storedReferralCode) {
      deleteCookie(c, REFERRAL_COOKIE_NAME, { path: "/", secure });
    }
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
  } catch (err) {
    console.error("[facebook-oauth] callback error:", err);
    return c.redirect("/auth/error?error=OAuthCallback&reason=exception", 302);
  }
});

function getFacebookCookieDomain(requestUrl: string): string | undefined {
  const host = new URL(requestUrl).hostname;
  if (host === "plantproject.ca" || host === "www.plantproject.ca") {
    return ".plantproject.ca";
  }
  return undefined;
}

function setFacebookOAuthTempCookies(
  c: Context<AppEnv>,
  state: string,
  callbackUrl: string,
) {
  const secure = isSecureRequest(c.req.url);
  const domain = getFacebookCookieDomain(c.req.url);
  const opts = {
    httpOnly: true,
    sameSite: "Lax" as const,
    path: "/",
    secure,
    ...(domain ? { domain } : {}),
    maxAge: OAUTH_COOKIE_TTL_SECONDS,
  };
  setCookie(c, FACEBOOK_OAUTH_STATE_COOKIE, state, opts);
  setCookie(c, FACEBOOK_OAUTH_CALLBACK_COOKIE, callbackUrl, opts);
}

function clearFacebookOAuthTempCookies(c: Context<AppEnv>) {
  const secure = isSecureRequest(c.req.url);
  const domain = getFacebookCookieDomain(c.req.url);
  const opts = { path: "/", secure, ...(domain ? { domain } : {}) };
  deleteCookie(c, FACEBOOK_OAUTH_STATE_COOKIE, opts);
  deleteCookie(c, FACEBOOK_OAUTH_CALLBACK_COOKIE, opts);
}

async function initiateFacebookOAuth(
  c: Context<AppEnv>,
  rawCallbackUrl?: string,
  options?: { rerequestEmail?: boolean },
) {
  c.header("Cache-Control", "no-store");
  const { appId, isConfigured } = getFacebookCredentials(c.env);
  if (!isConfigured) {
    return c.redirect("/auth/error?error=Configuration", 302);
  }

  const callbackUrl = sanitizeCallbackUrl(rawCallbackUrl, "/profile");
  const state = generateOAuthNonce();
  const redirectUri = getFacebookRedirectUri(c.req.url);

  const authUrl = new URL(
    `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth`,
  );
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);
  if (options?.rerequestEmail) {
    authUrl.searchParams.set("auth_type", "rerequest");
    authUrl.searchParams.set("scope", "email");
  } else {
    authUrl.searchParams.set("scope", "public_profile,email");
  }

  setFacebookOAuthTempCookies(c, state, callbackUrl);
  return c.redirect(authUrl.toString(), 302);
}

authRoutes.post("/auth/facebook", async (c) => {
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
  return initiateFacebookOAuth(c, rawCallback);
});

authRoutes.get("/auth/facebook/start", async (c) => {
  const rerequestEmail = c.req.query("auth_type") === "rerequest";
  return initiateFacebookOAuth(c, c.req.query("callbackUrl"), {
    rerequestEmail,
  });
});

authRoutes.get("/auth/facebook/callback", async (c) => {
  c.header("Cache-Control", "no-store");

  const oauthError = c.req.query("error");
  if (oauthError) {
    clearFacebookOAuthTempCookies(c);
    return c.redirect(
      `/auth/error?error=${encodeURIComponent(oauthError)}`,
      302,
    );
  }

  const code = c.req.query("code");
  const state = c.req.query("state");
  const storedState = getCookie(c, FACEBOOK_OAUTH_STATE_COOKIE);
  const storedReferralCode = getCookie(c, REFERRAL_COOKIE_NAME);
  const callbackUrl = sanitizeCallbackUrl(
    getCookie(c, FACEBOOK_OAUTH_CALLBACK_COOKIE),
    "/profile",
  );

  clearFacebookOAuthTempCookies(c);

  if (
    !code ||
    !state ||
    !storedState ||
    !constantTimeEqual(state, storedState)
  ) {
    const why = !code
      ? "no_code"
      : !state
        ? "no_state"
        : !storedState
          ? "no_cookie"
          : "state_mismatch";
    return c.redirect(`/auth/error?error=OAuthCallback&reason=${why}`, 302);
  }

  const { appId, appSecret, isConfigured } = getFacebookCredentials(c.env);
  if (!isConfigured) {
    return c.redirect("/auth/error?error=Configuration", 302);
  }

  try {
    const redirectUri = getFacebookRedirectUri(c.req.url);
    const tokenUrl = new URL(
      `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/oauth/access_token`,
    );
    tokenUrl.searchParams.set("client_id", appId);
    tokenUrl.searchParams.set("redirect_uri", redirectUri);
    tokenUrl.searchParams.set("client_secret", appSecret);
    tokenUrl.searchParams.set("code", code);

    const tokenRes = await fetch(tokenUrl.toString(), {
      method: "GET",
      redirect: "manual",
    });
    if (!tokenRes.ok) {
      return c.redirect(
        `/auth/error?error=OAuthCallback&reason=token_http_${tokenRes.status}`,
        302,
      );
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    const accessToken = tokenData.access_token;
    if (!accessToken) {
      return c.redirect("/auth/error?error=OAuthCallback&reason=no_token", 302);
    }

    const debugUrl = new URL("https://graph.facebook.com/debug_token");
    debugUrl.searchParams.set("input_token", accessToken);
    debugUrl.searchParams.set("access_token", `${appId}|${appSecret}`);

    const debugRes = await fetch(debugUrl.toString(), {
      method: "GET",
      redirect: "manual",
    });
    if (!debugRes.ok) {
      return c.redirect(
        `/auth/error?error=OAuthCallback&reason=debug_http_${debugRes.status}`,
        302,
      );
    }
    const debugPayload = (await debugRes.json()) as {
      data?: { is_valid?: boolean; app_id?: string | number };
    };
    if (
      debugPayload.data?.is_valid !== true ||
      String(debugPayload.data?.app_id ?? "") !== appId
    ) {
      return c.redirect(
        "/auth/error?error=OAuthCallback&reason=debug_invalid",
        302,
      );
    }

    const appSecretProof = await computeFacebookAppSecretProof(
      accessToken,
      appSecret,
    );
    const meUrl = new URL(
      `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/me`,
    );
    meUrl.searchParams.set("fields", "id,name,email,picture.type(large)");
    meUrl.searchParams.set("access_token", accessToken);
    meUrl.searchParams.set("appsecret_proof", appSecretProof);

    const meRes = await fetch(meUrl.toString(), {
      method: "GET",
      redirect: "manual",
    });
    if (!meRes.ok) {
      return c.redirect(
        `/auth/error?error=OAuthCallback&reason=me_http_${meRes.status}`,
        302,
      );
    }
    const meData = (await meRes.json()) as {
      id?: string;
      name?: string;
      email?: string;
      picture?: { data?: { url?: string } };
    };
    const facebookId = meData.id?.trim();
    if (!facebookId) {
      return c.redirect("/auth/error?error=OAuthCallback", 302);
    }

    const rawEmail = meData.email?.trim().toLowerCase();
    if (!rawEmail) {
      return c.redirect(
        `/auth/error?error=FacebookEmailRequired&callbackUrl=${encodeURIComponent(callbackUrl)}`,
        302,
      );
    }

    const displayName = meData.name?.trim() || null;
    const avatarUrl = meData.picture?.data?.url?.trim() || null;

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
      .bind("facebook", facebookId)
      .first<{ user_id: string }>();

    if (existingAccount) {
      await c.env.DB.batch([
        c.env.DB.prepare(
          `UPDATE users SET name = COALESCE(?, name), avatar_url = COALESCE(?, avatar_url), updated_at = ?, last_sign_in_at = ? WHERE id = ?`,
        ).bind(
          displayName,
          avatarUrl,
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
        .bind(rawEmail)
        .first<{ id: string }>();

      if (existingEmailUser) {
        const oauthAccountId = crypto.randomUUID();
        await c.env.DB.batch([
          c.env.DB.prepare(
            `INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          ).bind(
            oauthAccountId,
            existingEmailUser.id,
            "facebook",
            facebookId,
            nowIso,
          ),
          c.env.DB.prepare(
            `UPDATE users SET name = COALESCE(name, ?), avatar_url = COALESCE(avatar_url, ?), updated_at = ?, last_sign_in_at = ? WHERE id = ?`,
          ).bind(
            displayName,
            avatarUrl,
            nowIso,
            nowIso,
            existingEmailUser.id,
          ),
          c.env.DB.prepare(
            `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          ).bind(
            sessionId,
            existingEmailUser.id,
            tokenHash,
            expiresAtIso,
            nowIso,
          ),
        ]);
      } else {
        const userId = crypto.randomUUID();
        const oauthAccountId = crypto.randomUUID();
        const unsubscribeToken = generateNewsletterUnsubscribeToken();
        const referralCode = await generateUniqueReferralCode(c.env.DB);

        await c.env.DB.batch([
          c.env.DB.prepare(
            `INSERT INTO users (id, email, name, avatar_url, newsletter_opt_in, newsletter_unsubscribe_token, referral_code, role, created_at, updated_at, last_sign_in_at)
             VALUES (?, ?, ?, ?, 0, ?, ?, 'USER', ?, ?, ?)`,
          ).bind(
            userId,
            rawEmail,
            displayName,
            avatarUrl,
            unsubscribeToken,
            referralCode,
            nowIso,
            nowIso,
            nowIso,
          ),
          c.env.DB.prepare(
            `INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          ).bind(oauthAccountId, userId, "facebook", facebookId, nowIso),
          c.env.DB.prepare(
            `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          ).bind(sessionId, userId, tokenHash, expiresAtIso, nowIso),
        ]);

        if (storedReferralCode) {
          await attributeReferralOnSignup(c.env.DB, {
            referredUserId: userId,
            referralCode: storedReferralCode,
            nowIso,
            isNewUser: true,
          });
        }
      }
    }

    const secure = isSecureRequest(c.req.url);
    if (storedReferralCode) {
      deleteCookie(c, REFERRAL_COOKIE_NAME, { path: "/", secure });
    }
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
  } catch (err) {
    console.error("[facebook-oauth] callback error:", err);
    return c.redirect("/auth/error?error=OAuthCallback&reason=exception", 302);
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

authRoutes.get("/auth/admin-handoff", async (c) => {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "no-referrer");

  const rawTarget = c.req.query("callbackUrl");
  const sanitized = sanitizeCallbackUrl(rawTarget, "/admin");
  const safeTarget = sanitized.startsWith("/admin") ? sanitized : "/admin";

  const user = c.get("user");
  if (!user) {
    const returnTo = `/auth/admin-handoff?callbackUrl=${encodeURIComponent(safeTarget)}`;
    return c.redirect(`/login?callbackUrl=${encodeURIComponent(returnTo)}`, 302);
  }

  if (user.role.toUpperCase() !== "ADMIN" || user.suspendedAt) {
    return c.text("Forbidden — Admin access required", 403);
  }

  const code = generateSessionToken();
  const codeHash = await hashSessionToken(code);
  const nowMs = Date.now();
  const expiresAtMs = nowMs + 60 * 1000;
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = new Date(nowMs - 5 * 60 * 1000).toISOString();

  await c.env.DB.batch([
    c.env.DB.prepare(
      "DELETE FROM admin_settings WHERE key LIKE 'admin_handoff:%' AND updated_at < ?",
    ).bind(cutoffIso),
    c.env.DB.prepare(
      `INSERT INTO admin_settings (key, value_json, updated_at, updated_by)
       VALUES (?, ?, ?, ?)`,
    ).bind(
      `admin_handoff:${codeHash}`,
      JSON.stringify({ userId: user.id, expiresAt: expiresAtMs }),
      nowIso,
      user.email,
    ),
  ]);

  const reqUrl = new URL(c.req.url);
  const targetOrigin =
    reqUrl.hostname === "localhost" || reqUrl.hostname === "127.0.0.1"
      ? reqUrl.origin
      : "https://admin.plantproject.ca";

  const exchangeUrl = `${targetOrigin}/auth/admin-exchange?code=${encodeURIComponent(code)}&callbackUrl=${encodeURIComponent(safeTarget)}`;
  return c.redirect(exchangeUrl, 302);
});

authRoutes.get("/auth/admin-exchange", async (c) => {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "no-referrer");

  const code = c.req.query("code")?.trim() ?? "";
  const rawTarget = c.req.query("callbackUrl");
  const sanitized = sanitizeCallbackUrl(rawTarget, "/admin");
  const safeTarget = sanitized.startsWith("/admin") ? sanitized : "/admin";

  if (code.length < 24) {
    return c.redirect(`/login?callbackUrl=${encodeURIComponent(safeTarget)}`, 302);
  }

  const codeHash = await hashSessionToken(code);
  const key = `admin_handoff:${codeHash}`;
  const row = await c.env.DB.prepare(
    "SELECT value_json FROM admin_settings WHERE key = ? LIMIT 1",
  )
    .bind(key)
    .first<{ value_json: string }>();

  // Consume immediately so code is strictly single-use
  await c.env.DB.prepare("DELETE FROM admin_settings WHERE key = ?")
    .bind(key)
    .run();

  if (!row?.value_json) {
    return c.redirect(`/login?callbackUrl=${encodeURIComponent(safeTarget)}`, 302);
  }

  let parsed: { userId?: string; expiresAt?: number };
  try {
    parsed = JSON.parse(row.value_json);
  } catch {
    return c.redirect(`/login?callbackUrl=${encodeURIComponent(safeTarget)}`, 302);
  }

  if (!parsed.userId || !parsed.expiresAt || Date.now() > parsed.expiresAt) {
    return c.redirect(`/login?callbackUrl=${encodeURIComponent(safeTarget)}`, 302);
  }

  const dbUser = await c.env.DB.prepare(
    "SELECT id, email, role, suspended_at FROM users WHERE id = ? LIMIT 1",
  )
    .bind(parsed.userId)
    .first<{
      id: string;
      email: string;
      role: string;
      suspended_at: string | null;
    }>();

  if (!dbUser || dbUser.role.toUpperCase() !== "ADMIN" || dbUser.suspended_at) {
    return c.text("Forbidden — Admin access required", 403);
  }

  const nowIso = new Date().toISOString();
  const sessionToken = generateSessionToken();
  const tokenHash = await hashSessionToken(sessionToken);
  const sessionId = crypto.randomUUID();
  const expiresAtIso = new Date(
    Date.now() + SESSION_TTL_SECONDS * 1000,
  ).toISOString();

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).bind(sessionId, dbUser.id, tokenHash, expiresAtIso, nowIso),
    c.env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      dbUser.id,
      "admin.app_handoff_signin",
      "session",
      sessionId,
      JSON.stringify({ host: new URL(c.req.url).hostname }),
      nowIso,
    ),
  ]);

  const secure = isSecureRequest(c.req.url);
  setCookie(c, SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    secure,
    maxAge: SESSION_TTL_SECONDS,
  });

  return c.redirect(safeTarget, 302);
});

authRoutes.get("/api/auth/me", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user") ?? null;
  const greenhouseAccess = user ? await getGreenhouseAccess(c.env, user) : null;
  if (!user) return c.json({ user, greenhouseAccess }, 200);
  const features = await getEffectiveFeatures(c.env, user).catch(() => ({} as Record<string, unknown>));
  return c.json({ user, greenhouseAccess, climatePanel: Boolean(features.climatePanel), features }, 200);
});

export { authRoutes };
