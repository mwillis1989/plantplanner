import type { AuthUser } from "../lib/auth";

export const AUTH_ASSET_VERSION = "20261203a";

export type AccountNavKey =
  | "dashboard"
  | "plants"
  | "beds"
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
};

export function toClientSession(user: AuthUser | null): ClientSession | null {
  if (!user) return null;
  return {
    firstName: user.firstName,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    role: user.role === "ADMIN" ? "ADMIN" : "USER",
  };
}

export function serializeSessionForClient(user: AuthUser | null): string {
  return JSON.stringify(toClientSession(user))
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
}): string {
  const sessionJson = serializeSessionForClient(options.user);
  const title = escapeHtml(options.title);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: https://lh3.googleusercontent.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; connect-src 'self';" />
  <title>${title} — West Coast Plant Project</title>
  <link rel="icon" href="/favicon.ico" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;600;700;800&display=swap" rel="stylesheet" />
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
  <style>
    :root {
      --hdr-bg: #ffffff;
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
      max-width: 1120px;
      margin: 0 auto;
      padding: 0.75rem 1.25rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }
    .wcpp-brand {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      text-decoration: none;
      color: var(--text-main);
      font-weight: 800;
      font-size: 1.05rem;
    }
    .wcpp-brand-badge {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      background: linear-gradient(135deg, #166534, #0f766e);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .wcpp-header-actions {
      display: flex;
      align-items: center;
      gap: 0.6rem;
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
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2.5rem 1rem;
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
      top: 76px;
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
    @media (max-width: 860px) {
      .wcpp-main {
        padding: 1.25rem 0.85rem 2.5rem;
        align-items: flex-start;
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
    @media (prefers-reduced-motion: reduce) {
      .wcpp-btn, .wcpp-account-nav-link {
        transition: none;
      }
    }
  </style>
  ${options.extraHead ?? ""}
</head>
<body>
  <script>
    if (document.documentElement.classList.contains("dark-mode")) {
      document.body.classList.add("dark-mode");
    }
  </script>
  <header class="wcpp-ssr-header">
    <div class="wcpp-ssr-header-inner">
      <a href="/" class="wcpp-brand">
        <span class="wcpp-brand-badge" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"></path></svg>
        </span>
        <span>West Coast Plant Project</span>
      </a>
      <div class="wcpp-header-actions">
        <div id="wcppAuthNavSlot" class="wcpp-auth-slot"><span class="wcpp-auth-skel" aria-hidden="true"></span></div>
        <button type="button" class="wcpp-theme-btn" id="wcppSsrThemeBtn" aria-label="Toggle Dark Mode" title="Toggle Dark Mode">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
        </button>
      </div>
    </div>
  </header>
  <main class="wcpp-main">
    ${options.body}
  </main>
  <script>
    (function () {
      var btn = document.getElementById("wcppSsrThemeBtn");
      if (!btn) return;
      btn.addEventListener("click", function () {
        var dark = !document.body.classList.contains("dark-mode");
        document.documentElement.classList.toggle("dark-mode", dark);
        document.body.classList.toggle("dark-mode", dark);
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
