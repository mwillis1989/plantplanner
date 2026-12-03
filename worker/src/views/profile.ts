import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import { escapeHtml, renderAccountShell, renderLayout } from "./layout";

const AVATAR_PALETTE = [
  "#166534",
  "#0f766e",
  "#1d4ed8",
  "#7c3aed",
  "#b45309",
  "#be123c",
];

function deterministicColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length] ?? "#166534";
}

function deriveInitials(name: string | null, email: string): string {
  const source = (name ?? "").trim();
  if (source) {
    const parts = source.split(/\s+/);
    const first = parts[0]?.[0] ?? "";
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
    return (first + last).toUpperCase() || "G";
  }
  return (email[0] ?? "G").toUpperCase();
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function renderProfilePage(
  user: AuthUser,
  entitlements?: UserEntitlements | null,
): string {
  const displayName = escapeHtml(user.name || user.firstName);
  const email = escapeHtml(user.email);
  const initials = escapeHtml(deriveInitials(user.name, user.email));
  const bg = deterministicColor(user.email);
  const joined = escapeHtml(formatDate(user.createdAt));
  const lastSignIn = escapeHtml(formatDate(user.lastSignInAt));
  const isPro = Boolean(entitlements?.isPro);

  const planBadge = isPro
    ? `<a href="/settings/billing" style="display:inline-flex;align-items:center;gap:0.35rem;padding:0.25rem 0.7rem;border-radius:999px;background:rgba(22,101,52,0.14);color:var(--hdr-primary);font-size:0.78rem;font-weight:800;text-decoration:none;border:1px solid rgba(22,101,52,0.28);">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
        <span>Plant Project Pro</span>
      </a>`
    : `<a href="/pricing" style="display:inline-flex;align-items:center;gap:0.35rem;padding:0.25rem 0.7rem;border-radius:999px;background:rgba(15,118,110,0.12);color:var(--hdr-secondary);font-size:0.78rem;font-weight:800;text-decoration:none;border:1px solid rgba(15,118,110,0.24);">
        <span>Free Plan · Upgrade</span>
      </a>`;

  const avatarMarkup = user.avatarUrl
    ? `<img src="${escapeHtml(user.avatarUrl)}" alt="${displayName}" referrerpolicy="no-referrer" width="80" height="80" style="width:80px;height:80px;border-radius:50%;object-fit:cover;border:3px solid var(--border-soft);display:block;flex-shrink:0;" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
       <div style="display:none;width:80px;height:80px;border-radius:50%;background:${bg};color:#ffffff;font-size:1.65rem;font-weight:800;align-items:center;justify-content:center;flex-shrink:0;" aria-hidden="true">${initials}</div>`
    : `<div style="display:flex;width:80px;height:80px;border-radius:50%;background:${bg};color:#ffffff;font-size:1.65rem;font-weight:800;align-items:center;justify-content:center;flex-shrink:0;" aria-hidden="true">${initials}</div>`;

  const content = `
  <section class="wcpp-card" style="max-width:none;padding:1.75rem;" aria-labelledby="profileHeading">
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:1.15rem;margin-bottom:1.5rem;">
      ${avatarMarkup}
      <div style="min-width:0;flex:1;">
        <h1 id="profileHeading" style="margin:0 0 0.25rem;font-size:1.5rem;font-weight:800;word-break:break-word;">${displayName}</h1>
        <div style="color:var(--text-muted);font-size:0.93rem;word-break:break-all;">${email}</div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem;margin-top:0.65rem;">
          <span style="display:inline-flex;align-items:center;gap:0.35rem;padding:0.25rem 0.65rem;border-radius:999px;background:rgba(22,101,52,0.12);color:var(--hdr-primary);font-size:0.78rem;font-weight:700;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
            <span>Verified via Google</span>
          </span>
          ${planBadge}
        </div>
      </div>
    </div>

    <dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.9rem;margin:0 0 1.5rem;padding:1rem 1.15rem;border-radius:12px;border:1px solid var(--border-soft);background:var(--page-bg);">
      <div>
        <dt style="font-size:0.76rem;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);font-weight:700;">Joined</dt>
        <dd style="margin:0.25rem 0 0;font-size:0.92rem;font-weight:700;">${joined}</dd>
      </div>
      <div>
        <dt style="font-size:0.76rem;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);font-weight:700;">Last Sign-In</dt>
        <dd style="margin:0.25rem 0 0;font-size:0.92rem;font-weight:700;">${lastSignIn}</dd>
      </div>
    </dl>

    <div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
      <a href="/auth/google/start?callbackUrl=%2Fprofile" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.65rem 1.1rem;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3h5v5"></path><path d="M8 21H3v-5"></path><path d="M21 3l-7 7"></path><path d="M3 21l7-7"></path></svg>
        <span>Switch Google Account</span>
      </a>
      <form method="POST" action="/auth/logout" data-wcpp-logout-form="1" style="margin:0;">
        <button type="submit" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.65rem 1.15rem;background:#b91c1c;border-color:#b91c1c;">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
          <span>Sign Out</span>
        </button>
      </form>
    </div>
  </section>

  <section class="wcpp-card" style="max-width:none;padding:1.5rem;" aria-labelledby="quickActionsHeading">
    <h2 id="quickActionsHeading" style="margin:0 0 0.85rem;font-size:1.1rem;font-weight:800;">Quick Garden Shortcuts</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:0.75rem;">
      <a href="/garden.html" class="wcpp-btn wcpp-btn-primary" style="justify-content:flex-start;padding:0.8rem 1rem;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
        <span>Open Bed Designer</span>
      </a>
      <a href="/nativeplants.html" class="wcpp-btn wcpp-btn-secondary" style="justify-content:flex-start;padding:0.8rem 1rem;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"></path></svg>
        <span>Browse Native Plants</span>
      </a>
      <a href="/settings" class="wcpp-btn wcpp-btn-secondary" style="justify-content:flex-start;padding:0.8rem 1rem;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
        <span>Edit Display Name</span>
      </a>
    </div>
  </section>`;

  return renderLayout({
    title: "My Profile",
    user,
    body: renderAccountShell({ user, activeNav: "profile", content }),
  });
}
