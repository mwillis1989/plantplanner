import type { AuthUser } from "../lib/auth";
import { escapeHtml, renderLayout } from "./layout";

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

export function renderProfilePage(user: AuthUser): string {
  const displayName = escapeHtml(user.name || user.firstName);
  const email = escapeHtml(user.email);
  const initials = escapeHtml(deriveInitials(user.name, user.email));
  const bg = deterministicColor(user.email);
  const joined = escapeHtml(formatDate(user.createdAt));
  const lastSignIn = escapeHtml(formatDate(user.lastSignInAt));

  const avatarMarkup = user.avatarUrl
    ? `<img src="${escapeHtml(user.avatarUrl)}" alt="${displayName}" referrerpolicy="no-referrer" width="84" height="84" style="width:84px;height:84px;border-radius:50%;object-fit:cover;border:3px solid var(--border-soft);display:block;" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
       <div style="display:none;width:84px;height:84px;border-radius:50%;background:${bg};color:#ffffff;font-size:1.75rem;font-weight:800;align-items:center;justify-content:center;" aria-hidden="true">${initials}</div>`
    : `<div style="display:flex;width:84px;height:84px;border-radius:50%;background:${bg};color:#ffffff;font-size:1.75rem;font-weight:800;align-items:center;justify-content:center;" aria-hidden="true">${initials}</div>`;

  const body = `
  <section class="wcpp-card" style="max-width:520px;" aria-labelledby="profileHeading">
    <div style="display:flex;align-items:center;gap:1.1rem;margin-bottom:1.5rem;">
      ${avatarMarkup}
      <div style="min-width:0;">
        <h1 id="profileHeading" style="margin:0 0 0.25rem;font-size:1.4rem;font-weight:800;word-break:break-word;">${displayName}</h1>
        <div style="color:var(--text-muted);font-size:0.92rem;word-break:break-all;">${email}</div>
        <div style="display:inline-flex;align-items:center;gap:0.35rem;margin-top:0.5rem;padding:0.2rem 0.6rem;border-radius:999px;background:rgba(22,101,52,0.12);color:var(--hdr-primary);font-size:0.78rem;font-weight:700;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
          <span>Verified via Google</span>
        </div>
      </div>
    </div>

    <dl style="display:grid;grid-template-columns:1fr 1fr;gap:0.85rem;margin:0 0 1.5rem;padding:1rem;border-radius:12px;border:1px solid var(--border-soft);background:rgba(15,118,110,0.04);">
      <div>
        <dt style="font-size:0.76rem;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);font-weight:700;">Joined</dt>
        <dd style="margin:0.25rem 0 0;font-size:0.9rem;font-weight:700;">${joined}</dd>
      </div>
      <div>
        <dt style="font-size:0.76rem;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);font-weight:700;">Last Sign-In</dt>
        <dd style="margin:0.25rem 0 0;font-size:0.9rem;font-weight:700;">${lastSignIn}</dd>
      </div>
    </dl>

    <div style="display:flex;flex-direction:column;gap:0.65rem;">
      <a href="/auth/google/start?callbackUrl=%2Fprofile" class="wcpp-btn wcpp-btn-secondary">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3h5v5"></path><path d="M8 21H3v-5"></path><path d="M21 3l-7 7"></path><path d="M3 21l7-7"></path></svg>
        <span>Switch Google Account</span>
      </a>
      <form method="POST" action="/auth/logout" data-wcpp-logout-form="1">
        <button type="submit" class="wcpp-btn wcpp-btn-primary" style="background:#b91c1c;border-color:#b91c1c;">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
          <span>Sign Out</span>
        </button>
      </form>
    </div>
  </section>`;

  return renderLayout({
    title: "My Profile",
    user,
    body,
  });
}
