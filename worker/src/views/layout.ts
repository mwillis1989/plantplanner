import type { AuthUser } from "../lib/auth";
import type { GreenhouseAccess } from "../lib/entitlements";

export const AUTH_ASSET_VERSION = "20261214a";

export type AccountNavKey =
  | "dashboard"
  | "plants"
  | "beds"
  | "greenhouses"
  | "profile"
  | "settings"
  | "billing"
  | "admin";

export type ClientSession = {
  firstName: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  role: "ADMIN" | "USER";
  greenhouseAccess?: GreenhouseAccess | null;
};

export function toClientSession(
  user: AuthUser | null,
  greenhouseAccess?: GreenhouseAccess | null,
): ClientSession | null {
  if (!user) return null;
  const session: ClientSession = {
    firstName: user.firstName,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    role: user.role === "ADMIN" ? "ADMIN" : "USER",
  };
  if (greenhouseAccess !== undefined) {
    session.greenhouseAccess = greenhouseAccess;
  }
  return session;
}

export function serializeSessionForClient(
  user: AuthUser | null,
  greenhouseAccess?: GreenhouseAccess | null,
): string {
  return JSON.stringify(toClientSession(user, greenhouseAccess))
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderLayout(options: {
  title: string;
  user: AuthUser | null;
  body: string;
  extraHead?: string;
  extraCss?: string;
  description?: string;
  activeNav?: string;
  noIndex?: boolean;
  canonicalUrl?: string;
  ogType?: string;
  jsonLd?: Record<string, unknown>;
  enableAnalytics?: boolean;
  greenhouseAccess?: GreenhouseAccess | null;
  manifestHref?: string;
  iconHref?: string;
  appleTouchIconHref?: string;
  themeColor?: string;
}): string {
  const sessionJson = serializeSessionForClient(
    options.user,
    options.greenhouseAccess,
  );
  const title = escapeHtml(options.title);
  const csp = options.enableAnalytics
    ? "default-src 'self'; img-src 'self' data: https://lh3.googleusercontent.com https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://*.googletagmanager.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com; connect-src 'self' https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com;"
    : "default-src 'self'; img-src 'self' data: https://lh3.googleusercontent.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; connect-src 'self';";
  const analyticsHead = options.enableAnalytics
    ? `<link rel="preconnect" href="https://www.googletagmanager.com" crossorigin />
  <link rel="dns-prefetch" href="https://www.google-analytics.com" />
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent', 'default', {ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied', functionality_storage: 'granted', security_storage: 'granted', wait_for_update: 500, region: ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "GB", "CH"]});
    gtag('consent', 'default', {ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted', region: ['CA-QC']});
    gtag('consent', 'default', {ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted', functionality_storage: 'granted', security_storage: 'granted'});
    gtag('set', 'ads_data_redaction', true);
  </script>
  <script>
    (function(){
      var loaded = false;
      function loadThirdParty() {
        if (loaded) return;
        loaded = true;
        var gtm = document.createElement('script');
        gtm.async = true;
        gtm.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-NRCV68K6';
        window.dataLayer.push({'gtm.start': new Date().getTime(), event: 'gtm.js'});
        document.head.appendChild(gtm);
      }
      ['pointerdown','keydown','scroll'].forEach(function(ev){
        window.addEventListener(ev, loadThirdParty, { once: true, passive: true });
      });
      window.addEventListener('load', function(){
        if ('requestIdleCallback' in window) requestIdleCallback(loadThirdParty, { timeout: 2500 });
        else setTimeout(loadThirdParty, 2000);
      }, { once: true });
    })();
  </script>`
    : "";
  const analyticsBody = options.enableAnalytics
    ? `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-NRCV68K6" height="0" width="0" style="display:none;visibility:hidden" title="Google Tag Manager"></iframe></noscript>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  ${analyticsHead}
  <title>${title} — West Coast Plant Project</title>
  ${options.description ? `<meta name="description" content="${escapeHtml(options.description)}" />` : ""}
  ${options.noIndex ? `<meta name="robots" content="noindex, nofollow" />` : `<meta name="robots" content="index, follow, max-image-preview:large" />`}
  ${options.canonicalUrl ? `<link rel="canonical" href="${escapeHtml(options.canonicalUrl)}" />
  <meta property="og:site_name" content="West Coast Plant Project" />
  <meta property="og:locale" content="en_CA" />
  <meta property="og:type" content="${escapeHtml(options.ogType ?? "website")}" />
  <meta property="og:title" content="${title} — West Coast Plant Project" />
  ${options.description ? `<meta property="og:description" content="${escapeHtml(options.description)}" />` : ""}
  <meta property="og:url" content="${escapeHtml(options.canonicalUrl)}" />
  <meta property="og:image" content="https://www.plantproject.ca/og-image-v2.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${title} — West Coast Plant Project" />
  ${options.description ? `<meta name="twitter:description" content="${escapeHtml(options.description)}" />` : ""}
  <meta name="twitter:image" content="https://www.plantproject.ca/og-image-v2.png" />` : ""}
  ${options.jsonLd ? `<script type="application/ld+json">${JSON.stringify(options.jsonLd).replace(/</g, "\\u003c")}</script>` : ""}
  ${options.iconHref ? `<link rel="icon" type="image/svg+xml" href="${escapeHtml(options.iconHref)}" />` : `<link rel="icon" href="/favicon.ico" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />`}
  <link rel="apple-touch-icon" href="${escapeHtml(options.appleTouchIconHref ?? "/apple-touch-icon.png")}" />
  ${options.manifestHref === "" ? "" : `<link rel="manifest" href="${escapeHtml(options.manifestHref ?? "/manifest.json?v=20261220j")}" />`}
  <meta name="theme-color" content="${escapeHtml(options.themeColor ?? "#166534")}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;600;700;800&display=swap" onload="this.onload=null;this.rel='stylesheet'" />
  <noscript><link href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;600;700;800&display=swap" rel="stylesheet" /></noscript>
  <script>
    try {
      if (localStorage.getItem("theme") === "dark") {
        document.documentElement.classList.add("dark-mode");
      }
    } catch (e) {}
    window.__WCPP_SESSION__ = ${sessionJson};
  </script>
  <script src="/js/wcpp-auth.js?v=${AUTH_ASSET_VERSION}" defer></script>
  <script src="/js/wcpp-cloud-sync.js?v=${AUTH_ASSET_VERSION}" defer></script>
  ${options.user ? `<script>
    (function () {
      try {
        var p = (location.pathname || "").toLowerCase();
        if (window.__wcppClimateLoader || /^\/(login|signup|register)(\.html)?\/?$/.test(p) || /^\/admin(\/|$)/.test(p)) return;
        window.__wcppClimateLoader = true;
        var inject = function () {
          if (document.getElementById("wcppClimateCss")) return;
          var l = document.createElement("link"); l.id = "wcppClimateCss"; l.rel = "stylesheet"; l.href = "/css/wcpp-climate.css?v=${AUTH_ASSET_VERSION}"; document.head.appendChild(l);
          var s = document.createElement("script"); s.src = "/js/wcpp-climate.js?v=${AUTH_ASSET_VERSION}"; s.defer = true; document.head.appendChild(s);
        };
        var cached = null;
        try { cached = JSON.parse(sessionStorage.getItem("wcpp_climate_ok") || "null"); } catch (e) {}
        if (cached && Date.now() - cached.t < 600000) { if (cached.ok) inject(); return; }
        fetch("/api/auth/me", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
          var ok = !!(d && d.user && d.climatePanel);
          try { sessionStorage.setItem("wcpp_climate_ok", JSON.stringify({ ok: ok, t: Date.now() })); } catch (e) {}
          if (ok) inject();
        }).catch(function () {});
      } catch (e) {}
    })();
  </script>` : ""}
  <style id="wcpp-critical-shell">
    .wcpp-signin-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 34px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid var(--border-soft);
      background: var(--hdr-surface);
      color: var(--text-main);
      font-size: 0.8125rem;
      font-weight: 700;
      text-decoration: none;
      white-space: nowrap;
    }
    :root {
      --hdr-bg: #ffffff;
      --hdr-surface: #f8fafc;
      --hdr-primary: #166534;
      --hdr-secondary: #0f766e;
      --page-bg: #f6f8f5;
      --card-bg: #ffffff;
      --text-main: #1f2937;
      --text-muted: #4b5563;
      --border-soft: #e5e7eb;
      --shadow-card: 0 10px 30px rgba(15, 23, 42, 0.08);
    }
    html.dark-mode, body.dark-mode {
      --hdr-bg: #111827;
      --hdr-surface: #1e293b;
      --hdr-primary: #22c55e;
      --hdr-secondary: #2dd4bf;
      --page-bg: #0b1120;
      --card-bg: #111827;
      --text-main: #f3f4f6;
      --text-muted: #9ca3af;
      --border-soft: #1f2937;
      --shadow-card: 0 12px 32px rgba(0, 0, 0, 0.45);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: "Nunito Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--page-bg);
      color: var(--text-main);
      display: flex;
      flex-direction: column;
    }
    .wcpp-ssr-header {
      background: var(--hdr-bg);
      border-bottom: 1px solid var(--border-soft);
      position: sticky;
      top: 0;
      z-index: 40;
    }
    .wcpp-ssr-header-inner {
      max-width: 1480px;
      margin: 0 auto;
      height: 56px;
      padding: 0 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: nowrap;
      position: relative;
    }
    .wcpp-brand {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      text-decoration: none;
      color: var(--text-main);
      font-weight: 800;
      font-size: 0.96rem;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .wcpp-brand-badge {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      background: linear-gradient(135deg, #1b4332, #2d6a4f);
      color: #ecfdf5;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 8px rgba(27, 67, 50, 0.22);
      flex-shrink: 0;
    }
    .wcpp-brand-text {
      display: inline-flex;
      align-items: baseline;
      gap: 0.28em;
      min-width: 0;
    }
    .wcpp-ssr-nav-bar {
      background: var(--hdr-surface);
      border-top: 1px solid var(--border-soft);
    }
    .wcpp-ssr-nav {
      max-width: 1480px;
      margin: 0 auto;
      height: 43px;
      padding: 0 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: nowrap;
    }
    .wcpp-ssr-nav-links {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: nowrap;
      min-width: 0;
    }
    .wcpp-ssr-nav-link {
      display: inline-flex;
      align-items: center;
      height: 32px;
      padding: 0 11px;
      border-radius: 8px;
      text-decoration: none;
      color: var(--text-main);
      font-size: 0.88rem;
      font-weight: 700;
      white-space: nowrap;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .wcpp-ssr-menu-btn {
      display: none;
      background: transparent;
      border: 1px solid var(--border-soft);
      color: var(--text-main);
      border-radius: 8px;
      width: 36px;
      height: 36px;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .wcpp-ssr-nav-link:hover {
      background: rgba(27, 67, 50, 0.1);
      color: #1b4332;
    }
    html.dark-mode .wcpp-ssr-nav-link:hover,
    body.dark-mode .wcpp-ssr-nav-link:hover {
      background: rgba(45, 106, 79, 0.25);
      color: #d8f3dc;
    }
    .wcpp-ssr-dd {
      position: relative;
      display: inline-flex;
      align-items: center;
    }
    .wcpp-ssr-dd-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 32px;
      padding: 0 11px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text-main);
      font-family: inherit;
      font-size: 0.88rem;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .wcpp-ssr-dd-btn:hover,
    .wcpp-ssr-dd.open .wcpp-ssr-dd-btn {
      background: rgba(27, 67, 50, 0.1);
      color: #1b4332;
    }
    html.dark-mode .wcpp-ssr-dd-btn:hover,
    body.dark-mode .wcpp-ssr-dd-btn:hover,
    html.dark-mode .wcpp-ssr-dd.open .wcpp-ssr-dd-btn,
    body.dark-mode .wcpp-ssr-dd.open .wcpp-ssr-dd-btn {
      background: rgba(45, 106, 79, 0.25);
      color: #d8f3dc;
    }
    .wcpp-ssr-dd-chevron {
      width: 14px;
      height: 14px;
      transition: transform 0.15s ease;
    }
    .wcpp-ssr-dd:hover .wcpp-ssr-dd-chevron,
    .wcpp-ssr-dd.open .wcpp-ssr-dd-chevron {
      transform: rotate(180deg);
    }
    .wcpp-ssr-dd-menu {
      display: none;
      position: absolute;
      top: calc(100% + 4px);
      left: 0;
      min-width: 245px;
      padding: 6px;
      border-radius: 12px;
      background: var(--card-bg);
      border: 1px solid var(--border-soft);
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
      z-index: 60;
      flex-direction: column;
      gap: 2px;
    }
    .wcpp-ssr-dd::after {
      content: "";
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      height: 8px;
    }
    .wcpp-ssr-dd:hover .wcpp-ssr-dd-menu,
    .wcpp-ssr-dd:focus-within .wcpp-ssr-dd-menu,
    .wcpp-ssr-dd.open .wcpp-ssr-dd-menu {
      display: flex;
    }
    .wcpp-ssr-dd-menu a {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 10px;
      border-radius: 8px;
      text-decoration: none;
      color: var(--text-main);
      font-size: 0.84rem;
      font-weight: 700;
      white-space: nowrap;
      transition: background 0.14s ease, color 0.14s ease;
    }
    .wcpp-ssr-dd-menu a:hover {
      background: rgba(27, 67, 50, 0.09);
      color: var(--hdr-primary);
    }
    html.dark-mode .wcpp-ssr-dd-menu a:hover,
    body.dark-mode .wcpp-ssr-dd-menu a:hover {
      background: rgba(45, 106, 79, 0.25);
      color: #d8f3dc;
    }
    .wcpp-ssr-switcher {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      padding: 0.18rem;
      border-radius: 999px;
      background: rgba(27, 67, 50, 0.08);
      border: 1px solid rgba(45, 106, 79, 0.28);
      margin-left: auto;
      flex-shrink: 0;
    }
    .wcpp-ssr-switcher a {
      padding: 0.26rem 0.65rem;
      border-radius: 999px;
      text-decoration: none;
      font-size: 0.78rem;
      font-weight: 700;
      color: #1b4332;
      white-space: nowrap;
    }
    .wcpp-ssr-switcher a:hover {
      background: rgba(27, 67, 50, 0.14);
    }
    .wcpp-ssr-switcher a.wcpp-sw-admin {
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #f59e0b;
    }
    html.dark-mode .wcpp-ssr-switcher,
    body.dark-mode .wcpp-ssr-switcher {
      background: rgba(45, 106, 79, 0.2);
      border-color: rgba(116, 198, 157, 0.3);
    }
    html.dark-mode .wcpp-ssr-switcher a,
    body.dark-mode .wcpp-ssr-switcher a {
      color: #d8f3dc;
    }
    html.dark-mode .wcpp-ssr-switcher a.wcpp-sw-admin,
    body.dark-mode .wcpp-ssr-switcher a.wcpp-sw-admin {
      background: rgba(245, 158, 11, 0.2);
      color: #fcd34d;
      border-color: rgba(245, 158, 11, 0.5);
    }
    .wcpp-header-actions {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      flex-shrink: 0;
    }
    .wcpp-theme-btn {
      background: transparent;
      border: 1px solid var(--border-soft);
      color: var(--text-main);
      border-radius: 8px;
      width: 36px;
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .wcpp-main {
      flex: 1;
      width: 100%;
      max-width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-start;
      padding: 1.5rem 1.25rem 3rem;
    }
    .wcpp-card {
      width: 100%;
      max-width: 440px;
      background: var(--card-bg);
      border: 1px solid var(--border-soft);
      border-radius: 16px;
      padding: 2rem;
      box-shadow: var(--shadow-card);
    }
    .wcpp-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.6rem;
      width: 100%;
      padding: 0.75rem 1rem;
      border-radius: 10px;
      font-family: inherit;
      font-size: 0.95rem;
      font-weight: 700;
      cursor: pointer;
      text-decoration: none;
      border: 1px solid var(--border-soft);
      transition: background 0.15s ease, transform 0.1s ease, opacity 0.15s ease;
    }
    .wcpp-btn:disabled { opacity: 0.7; cursor: wait; }
    .wcpp-btn-primary {
      background: #166534;
      color: #ffffff;
      border-color: #166534;
    }
    .wcpp-btn-primary:hover { background: #14532d; }
    .wcpp-btn-secondary {
      background: transparent;
      color: var(--text-main);
    }
    .wcpp-btn-secondary:hover { background: rgba(15, 118, 110, 0.08); }
    .wcpp-banner {
      padding: 0.75rem 0.9rem;
      border-radius: 10px;
      font-size: 0.88rem;
      margin-bottom: 1rem;
      line-height: 1.45;
    }
    .wcpp-banner-info {
      background: rgba(15, 118, 110, 0.1);
      border: 1px solid rgba(15, 118, 110, 0.25);
      color: var(--text-main);
    }
    .wcpp-banner-warn {
      background: rgba(217, 119, 6, 0.12);
      border: 1px solid rgba(217, 119, 6, 0.35);
      color: var(--text-main);
    }
    a:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible {
      outline: 2px solid var(--hdr-secondary);
      outline-offset: 2px;
    }
    .wcpp-account-shell {
      width: 100%;
      max-width: 1120px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 230px minmax(0, 1fr);
      gap: 1.5rem;
      align-items: start;
    }
    .wcpp-account-sidebar {
      position: sticky;
      top: 116px;
      background: var(--card-bg);
      border: 1px solid var(--border-soft);
      border-radius: 16px;
      padding: 0.75rem;
      box-shadow: var(--shadow-card);
    }
    .wcpp-account-nav {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .wcpp-account-nav-link {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      padding: 0.65rem 0.8rem;
      border-radius: 10px;
      color: var(--text-muted);
      text-decoration: none;
      font-size: 0.9rem;
      font-weight: 700;
      transition: background 0.15s ease, color 0.15s ease;
      white-space: nowrap;
    }
    .wcpp-account-nav-link:hover {
      background: rgba(15, 118, 110, 0.08);
      color: var(--text-main);
    }
    .wcpp-account-nav-link[aria-current="page"] {
      background: rgba(22, 101, 52, 0.12);
      color: var(--hdr-primary);
      font-weight: 800;
    }
    html.dark-mode .wcpp-account-nav-link[aria-current="page"],
    body.dark-mode .wcpp-account-nav-link[aria-current="page"] {
      background: rgba(34, 197, 94, 0.16);
      color: #86efac;
    }
    .wcpp-account-nav-sep {
      height: 1px;
      background: var(--border-soft);
      margin: 0.4rem 0.5rem;
    }
    .wcpp-account-content {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }
    .wcpp-account-page-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.85rem;
    }
    .wcpp-account-page-head h1 {
      margin: 0;
      font-size: 1.55rem;
      font-weight: 800;
    }
    .wcpp-account-page-sub {
      margin: 0.25rem 0 0;
      color: var(--text-muted);
      font-size: 0.92rem;
    }
    @media (max-width: 1079px) {
      .wcpp-ssr-menu-btn {
        display: inline-flex;
      }
      .wcpp-ssr-nav-bar {
        display: none;
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        background: var(--hdr-bg);
        border-top: 1px solid var(--border-soft);
        border-bottom: 1px solid var(--border-soft);
        box-shadow: var(--shadow-card);
        z-index: 50;
      }
      .wcpp-ssr-nav-bar.open {
        display: block;
      }
      .wcpp-ssr-nav {
        height: auto;
        padding: 0.75rem 1rem;
        flex-direction: column;
        align-items: stretch;
        gap: 0.35rem;
      }
      .wcpp-ssr-nav-links {
        flex-direction: column;
        align-items: stretch;
        gap: 0.2rem;
      }
      .wcpp-ssr-nav-link {
        height: auto;
        padding: 0.5rem 0.75rem;
        font-size: 0.9rem;
      }
      .wcpp-ssr-dd {
        flex-direction: column;
        align-items: stretch;
      }
      .wcpp-ssr-dd::after {
        display: none;
      }
      .wcpp-ssr-dd-btn {
        height: auto;
        padding: 0.5rem 0.75rem;
        font-size: 0.9rem;
        justify-content: space-between;
        width: 100%;
      }
      .wcpp-ssr-dd-menu {
        position: static;
        box-shadow: none;
        border: none;
        background: transparent;
        padding: 0.15rem 0 0.35rem 0.85rem;
        min-width: 0;
      }
      .wcpp-ssr-dd:hover .wcpp-ssr-dd-menu,
      .wcpp-ssr-dd:focus-within .wcpp-ssr-dd-menu {
        display: none;
      }
      .wcpp-ssr-dd.open .wcpp-ssr-dd-menu {
        display: flex;
      }
      .wcpp-ssr-switcher {
        margin-left: 0;
        margin-top: 0.35rem;
        justify-content: center;
      }
    }
    @media (max-width: 860px) {
      .wcpp-ssr-header-inner {
        padding: 0.55rem 0.75rem;
        gap: 0.4rem;
      }
      .wcpp-brand {
        font-size: 0.86rem;
        min-width: 0;
        overflow: hidden;
      }
      .wcpp-brand span:last-child {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .wcpp-main {
        padding: 1rem 0.75rem 2.5rem;
        align-items: stretch;
      }
      .wcpp-account-shell {
        grid-template-columns: 1fr;
        gap: 1rem;
      }
      .wcpp-account-sidebar {
        position: static;
        padding: 0.5rem;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
      .wcpp-account-nav {
        flex-direction: row;
        gap: 0.35rem;
      }
      .wcpp-account-nav-sep {
        width: 1px;
        height: auto;
        margin: 0.25rem 0.2rem;
      }
      .wcpp-account-nav-link {
        min-height: 40px;
        padding: 0.5rem 0.8rem;
        font-size: 0.85rem;
      }
    }
    @media (max-width: 640px) {
      .wcpp-ssr-header-inner {
        height: 58px;
        padding: 0 12px;
        gap: 8px;
      }
      .wcpp-brand {
        gap: 9px;
        overflow: visible;
      }
      .wcpp-brand-badge {
        width: 34px;
        height: 34px;
        border-radius: 9px;
      }
      .wcpp-brand-text {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 1px;
        line-height: 1.06;
        min-width: 0;
      }
      .wcpp-brand-line1 {
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.015em;
        opacity: 0.78;
        white-space: nowrap;
      }
      .wcpp-brand-line2 {
        font-size: 0.96rem;
        font-weight: 800;
        letter-spacing: -0.015em;
        white-space: nowrap;
      }
      .wcpp-header-actions {
        gap: 4px;
      }
      .wcpp-theme-btn {
        order: 1;
        width: 38px;
        height: 38px;
        border: none;
        background: transparent;
        border-radius: 10px;
      }
      #wcppAuthNavSlot {
        order: 2;
      }
      .wcpp-ssr-menu-btn {
        order: 3;
        width: 38px;
        height: 38px;
        border: none;
        background: transparent;
        border-radius: 10px;
      }
      .wcpp-ssr-menu-btn svg {
        width: 21px;
        height: 21px;
      }
      .wcpp-ssr-menu-btn:hover,
      .wcpp-theme-btn:hover {
        background: rgba(22, 101, 52, 0.08);
        color: var(--hdr-primary);
      }
      html.dark-mode .wcpp-ssr-menu-btn:hover,
      body.dark-mode .wcpp-ssr-menu-btn:hover,
      html.dark-mode .wcpp-theme-btn:hover,
      body.dark-mode .wcpp-theme-btn:hover {
        background: rgba(74, 222, 128, 0.14);
        color: var(--hdr-primary);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .wcpp-btn, .wcpp-account-nav-link {
        transition: none;
      }
    }
  </style>
  ${options.extraHead ?? ""}
  ${options.extraCss ? `<style>${options.extraCss}</style>` : ""}
</head>
<body>
${analyticsBody}
  <a class="skip-link" href="#main-content" style="position:fixed;top:-100px;left:12px;z-index:100001;background:#14532d;color:#fff;padding:10px 16px;border-radius:8px;font-weight:700;text-decoration:none;" onfocus="this.style.top='12px'" onblur="this.style.top='-100px'">Skip to main content</a>
  <script>
    if (document.documentElement.classList.contains("dark-mode")) {
      document.body.classList.add("dark-mode");
    }
  </script>
  <header class="wcpp-ssr-header">
    <div class="wcpp-ssr-header-inner">
      <a href="/" class="wcpp-brand" aria-label="West Coast Plant Project — Home">
        <span class="wcpp-brand-badge" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"></path></svg>
        </span>
        <span class="wcpp-brand-text">
          <span class="wcpp-brand-line1">West Coast</span>
          <span class="wcpp-brand-line2">Plant Project</span>
        </span>
      </a>
      <div class="wcpp-header-actions">
        <button type="button" class="wcpp-ssr-menu-btn" id="wcppSsrMenuBtn" aria-label="Toggle Navigation Menu" aria-expanded="false" title="Menu">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
        </button>
        <div id="wcppAuthNavSlot" class="wcpp-auth-slot"><a class="header-util-btn wcpp-signin-link" href="/login" aria-label="Sign in to West Coast Plant Project"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg><span>Sign in</span></a></div>
        <button type="button" class="wcpp-theme-btn" id="wcppSsrThemeBtn" aria-label="Toggle Dark Mode" aria-pressed="false" title="Toggle Dark Mode">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
        </button>
      </div>
    </div>
    <div class="wcpp-ssr-nav-bar" id="wcppSsrNavBar">
      <nav class="wcpp-ssr-nav" aria-label="Primary navigation">
        <div class="wcpp-ssr-nav-links">
          <a class="wcpp-ssr-nav-link" href="/">Home</a>
          <div class="wcpp-ssr-dd">
            <button type="button" class="wcpp-ssr-dd-btn" aria-haspopup="true" aria-expanded="false">
              <span>Field Notes</span>
              <svg class="wcpp-ssr-dd-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>
            <div class="wcpp-ssr-dd-menu">
              <a href="/updates.html"><span>What&rsquo;s New</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/articles.html"><span>Articles</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/this-week.html"><span>This Week in the Garden</span><span aria-hidden="true">&rarr;</span></a>
            </div>
          </div>
          <div class="wcpp-ssr-dd">
            <button type="button" class="wcpp-ssr-dd-btn" aria-haspopup="true" aria-expanded="false">
              <span>Guides &amp; Tools</span>
              <svg class="wcpp-ssr-dd-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>
            <div class="wcpp-ssr-dd-menu">
              <a href="/plant-planner.html"><span>BC Native Plant Field Guide</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/garden.html?view=designer"><span>Garden Bed Designer</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/greenhouse.html"><span>Greenhouse Designer</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/garden.html?view=compare"><span>Companion &amp; Crop Planner</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/calendar.html"><span>BC Planting Calendar</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/bios.html"><span>Beneficials &amp; Biocontrol Guide</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/calculators.html"><span>Grower Calculators</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/insect-id.html"><span>Insect &amp; Plant Identifier</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/my-plants.html"><span>My Plants &amp; Care Schedule</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/latin.html"><span>Botanical Latin Decoder</span><span aria-hidden="true">&rarr;</span></a>
            </div>
          </div>
          <a class="wcpp-ssr-nav-link" href="/plants.html">Flora Explorer</a>
          <a class="wcpp-ssr-nav-link" href="/orders.html">Plant Shop</a>
          <div class="wcpp-ssr-dd">
            <button type="button" class="wcpp-ssr-dd-btn" aria-haspopup="true" aria-expanded="false">
              <span>Community &amp; About</span>
              <svg class="wcpp-ssr-dd-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>
            <div class="wcpp-ssr-dd-menu">
              <a href="/seed-library.html"><span>Surrey Seed &amp; Book Library</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/contact"><span>Contact Us</span><span aria-hidden="true">&rarr;</span></a>
              <a href="/admin.html" rel="nofollow"><span>Curator Data Studio</span><span aria-hidden="true">&rarr;</span></a>
            </div>
          </div>
        </div>
        ${
          options.user && options.user.role.toLowerCase() === "admin"
            ? `<span class="wcpp-ssr-switcher" role="group" aria-label="Workspace switcher"><a href="/dashboard/plants">My Dashboard</a><a class="wcpp-sw-admin" href="/admin/users">Admin Console</a></span>`
            : options.user
              ? `<span class="wcpp-ssr-switcher" role="group" aria-label="Workspace switcher"><a href="/dashboard/plants">My Dashboard</a></span>`
              : ""
        }
      </nav>
    </div>
  </header>
  <main class="wcpp-main" id="main-content" tabindex="-1">
    ${options.body}
  </main>
  <script>
    (function () {
      var menuBtn = document.getElementById("wcppSsrMenuBtn");
      var navBarEl = document.getElementById("wcppSsrNavBar");
      var navEl = document.querySelector(".wcpp-ssr-nav");
      if (menuBtn && navBarEl) {
        menuBtn.addEventListener("click", function () {
          var isOpen = navBarEl.classList.toggle("open");
          if (navEl) navEl.classList.toggle("open", isOpen);
          menuBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
        });
      }
      var ddBtns = document.querySelectorAll(".wcpp-ssr-dd-btn");
      ddBtns.forEach(function (ddBtn) {
        ddBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          var parent = ddBtn.closest(".wcpp-ssr-dd");
          if (!parent) return;
          var willOpen = !parent.classList.contains("open");
          document.querySelectorAll(".wcpp-ssr-dd.open").forEach(function (el) {
            el.classList.remove("open");
            var b = el.querySelector(".wcpp-ssr-dd-btn");
            if (b) b.setAttribute("aria-expanded", "false");
          });
          parent.classList.toggle("open", willOpen);
          ddBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
        });
      });
      document.addEventListener("click", function () {
        document.querySelectorAll(".wcpp-ssr-dd.open").forEach(function (el) {
          el.classList.remove("open");
          var b = el.querySelector(".wcpp-ssr-dd-btn");
          if (b) b.setAttribute("aria-expanded", "false");
        });
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          document.querySelectorAll(".wcpp-ssr-dd.open").forEach(function (el) {
            el.classList.remove("open");
            var b = el.querySelector(".wcpp-ssr-dd-btn");
            if (b) b.setAttribute("aria-expanded", "false");
          });
          if (navBarEl && navBarEl.classList.contains("open")) {
            navBarEl.classList.remove("open");
            if (navEl) navEl.classList.remove("open");
            if (menuBtn) {
              menuBtn.setAttribute("aria-expanded", "false");
              menuBtn.focus();
            }
          }
        }
      });
      var btn = document.getElementById("wcppSsrThemeBtn");
      if (!btn) return;
      var SUN_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';
      var MOON_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
      function syncSsrThemeBtn(dark) {
        btn.setAttribute("aria-pressed", dark ? "true" : "false");
        btn.setAttribute("aria-label", dark ? "Switch to Light Mode" : "Switch to Dark Mode");
        btn.setAttribute("title", dark ? "Switch to Light Mode" : "Switch to Dark Mode");
        btn.innerHTML = dark ? SUN_SVG : MOON_SVG;
      }
      syncSsrThemeBtn(document.body.classList.contains("dark-mode"));
      btn.addEventListener("click", function () {
        var dark = !document.body.classList.contains("dark-mode");
        document.documentElement.classList.toggle("dark-mode", dark);
        document.body.classList.toggle("dark-mode", dark);
        syncSsrThemeBtn(dark);
        try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {}
      });
    })();
  </script>
</body>
</html>`;
}

const ACCOUNT_NAV_ICONS: Record<AccountNavKey, string> = {
  dashboard: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1"></rect><rect x="14" y="3" width="7" height="5" rx="1"></rect><rect x="14" y="12" width="7" height="9" rx="1"></rect><rect x="3" y="16" width="7" height="5" rx="1"></rect></svg>`,
  plants: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"></path></svg>`,
  beds: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>`,
  greenhouses: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20h18"></path><path d="M5 20V10l7-6 7 6v10"></path><path d="M9 20v-6h6v6"></path><path d="M12 4v10"></path></svg>`,
  profile: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>`,
  settings: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`,
  billing: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>`,
  admin: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`,
};

export function renderAccountShell(options: {
  user: AuthUser;
  activeNav: AccountNavKey;
  content: string;
}): string {
  const { user, activeNav, content } = options;
  const workspaceLinks: Array<{
    key: AccountNavKey;
    href: string;
    label: string;
  }> = [
    { key: "dashboard", href: "/dashboard", label: "Overview" },
    { key: "plants", href: "/dashboard/plants", label: "Saved Plants" },
    { key: "beds", href: "/dashboard/beds", label: "Garden Beds" },
    { key: "greenhouses", href: "/dashboard/greenhouses", label: "Greenhouses" },
  ];
  const accountLinks: Array<{
    key: AccountNavKey;
    href: string;
    label: string;
  }> = [
    { key: "profile", href: "/profile", label: "Profile" },
    { key: "settings", href: "/settings", label: "Settings" },
    { key: "billing", href: "/settings/billing", label: "Billing" },
  ];

  const renderLink = (item: {
    key: AccountNavKey;
    href: string;
    label: string;
  }) => {
    const current = item.key === activeNav ? ' aria-current="page"' : "";
    return `<a class="wcpp-account-nav-link" href="${item.href}"${current}>${ACCOUNT_NAV_ICONS[item.key]}<span>${escapeHtml(item.label)}</span></a>`;
  };

  const adminNav =
    user.role === "ADMIN"
      ? `<div class="wcpp-account-nav-sep" role="separator"></div>${renderLink({
          key: "admin",
          href: "/admin",
          label: "Admin Console",
        })}`
      : "";

  return `<div class="wcpp-account-shell">
    <aside class="wcpp-account-sidebar" aria-label="Account navigation">
      <nav class="wcpp-account-nav" aria-label="Account sections">
        ${workspaceLinks.map(renderLink).join("\n        ")}
        <div class="wcpp-account-nav-sep" role="separator"></div>
        ${accountLinks.map(renderLink).join("\n        ")}
        ${adminNav}
      </nav>
    </aside>
    <div class="wcpp-account-content">
      ${content}
    </div>
  </div>`;
}
