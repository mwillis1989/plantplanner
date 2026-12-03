import type { AuthUser } from "../lib/auth";
import { escapeHtml, renderLayout } from "./layout";

export type AdminOverviewMetrics = {
  totalUsers: number;
  activeProSubscriptions: number;
  savedPlantsCount: number;
  gardenBedDesignsCount: number;
  newsletterSubscribersCount: number;
};

export type AdminAuditLogRow = {
  id: string;
  actorEmail: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadataJson: string | null;
  createdAt: string;
};

export type AdminUserRow = {
  id: string;
  email: string;
  name: string | null;
  role: string;
  suspendedAt: string | null;
  newsletterOptIn: boolean;
  newsletterUpdatedAt: string | null;
  createdAt: string;
  lastSignInAt: string | null;
};

export type AdminSubscriptionRow = {
  id: string;
  userEmail: string;
  planId: string;
  status: string;
  interval: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  updatedAt: string;
};

const ADMIN_STYLES = `<style>
  .adm-wrap { max-width: 1120px; margin: 1.5rem auto; padding: 0 1rem; }
  .adm-nav { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
  .adm-tab { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.5rem 0.9rem; border-radius: 999px; border: 1px solid var(--border-soft); background: var(--card-bg); color: var(--text-main); text-decoration: none; font-weight: 700; font-size: 0.88rem; }
  .adm-tab.active { background: var(--hdr-primary); color: #fff; border-color: var(--hdr-primary); }
  .adm-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
  .adm-stat { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 14px; padding: 1.1rem 1.25rem; box-shadow: var(--shadow-card); }
  .adm-stat-label { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); font-weight: 700; }
  .adm-stat-val { font-size: 1.9rem; font-weight: 800; color: var(--hdr-primary); margin-top: 0.25rem; }
  .adm-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 16px; padding: 1.25rem; box-shadow: var(--shadow-card); overflow-x: auto; }
  .adm-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  .adm-table th, .adm-table td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid var(--border-soft); vertical-align: middle; }
  .adm-table th { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); }
  .adm-badge { display: inline-block; padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 800; }
  .adm-badge-green { background: rgba(22, 101, 52, 0.14); color: #166534; }
  .adm-badge-red { background: rgba(185, 28, 28, 0.14); color: #b91c1c; }
  .adm-badge-blue { background: rgba(29, 78, 216, 0.14); color: #1d4ed8; }
  .adm-badge-gray { background: rgba(100, 116, 139, 0.16); color: #475569; }
  html.dark-mode .adm-badge-green { background: rgba(34, 197, 94, 0.2); color: #86efac; }
  html.dark-mode .adm-badge-red { background: rgba(239, 68, 68, 0.2); color: #fca5a5; }
  html.dark-mode .adm-badge-blue { background: rgba(59, 130, 246, 0.2); color: #93c5fd; }
  html.dark-mode .adm-badge-gray { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; }
  .adm-toolbar { display: flex; gap: 0.75rem; flex-wrap: wrap; align-items: center; justify-content: space-between; margin-bottom: 1rem; }
  .adm-search { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; }
  .adm-input, .adm-select { padding: 0.5rem 0.75rem; border-radius: 10px; border: 1px solid var(--border-soft); background: var(--page-bg); color: var(--text-main); font: inherit; font-size: 0.9rem; }
  .adm-btn { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.5rem 0.9rem; border-radius: 10px; border: 1px solid var(--border-soft); background: var(--card-bg); color: var(--text-main); font: inherit; font-size: 0.86rem; font-weight: 700; text-decoration: none; cursor: pointer; }
  .adm-btn-primary { background: var(--hdr-primary); color: #fff; border-color: var(--hdr-primary); }
  .adm-btn-danger { color: #b91c1c; border-color: rgba(185, 28, 28, 0.35); }
</style>`;

function renderAdminNav(
  active: "overview" | "users" | "subscriptions",
): string {
  return `<nav class="adm-nav" aria-label="Admin navigation">
    <a class="adm-tab${active === "overview" ? " active" : ""}" href="/admin">Overview</a>
    <a class="adm-tab${active === "users" ? " active" : ""}" href="/admin/users">Users &amp; Newsletter</a>
    <a class="adm-tab${active === "subscriptions" ? " active" : ""}" href="/admin/subscriptions">Subscriptions</a>
    <a class="adm-tab" href="/admin/curator">Curator Data Studio &rarr;</a>
  </nav>`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return escapeHtml(iso);
  return d.toISOString().slice(0, 10);
}

export function renderAdminOverviewPage(params: {
  user: AuthUser;
  metrics: AdminOverviewMetrics;
  auditLogs: AdminAuditLogRow[];
}): string {
  const { user, metrics, auditLogs } = params;
  const logRows =
    auditLogs.length === 0
      ? `<tr><td colspan="4" style="color:var(--text-muted);text-align:center;padding:1.25rem;">No audit log entries yet.</td></tr>`
      : auditLogs
          .map(
            (log) => `<tr>
          <td><code>${escapeHtml(log.action)}</code></td>
          <td>${escapeHtml(log.actorEmail ?? "CLI / System")}</td>
          <td>${escapeHtml(log.targetType ?? "—")} ${log.targetId ? `<code>${escapeHtml(log.targetId.slice(0, 12))}</code>` : ""}</td>
          <td>${fmtDate(log.createdAt)}</td>
        </tr>`,
          )
          .join("");

  return renderLayout({
    title: "Admin Console",
    user,
    extraHead: ADMIN_STYLES,
    body: `<div class="adm-wrap">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;margin-bottom:1rem;">
        <div>
          <h1 style="margin:0;font-size:1.65rem;color:var(--hdr-primary);">Admin Console</h1>
          <p style="margin:0.2rem 0 0 0;color:var(--text-muted);font-size:0.9rem;">Server-enforced RBAC operations &amp; live D1 metrics.</p>
        </div>
        <a class="adm-btn adm-btn-primary" href="/admin/curator">Open Curator Data Studio</a>
      </div>
      ${renderAdminNav("overview")}
      <section class="adm-grid" aria-label="Key metrics">
        <div class="adm-stat"><div class="adm-stat-label">Total Users</div><div class="adm-stat-val">${metrics.totalUsers}</div></div>
        <div class="adm-stat"><div class="adm-stat-label">Active Pro Subs</div><div class="adm-stat-val">${metrics.activeProSubscriptions}</div></div>
        <div class="adm-stat"><div class="adm-stat-label">Saved Plants</div><div class="adm-stat-val">${metrics.savedPlantsCount}</div></div>
        <div class="adm-stat"><div class="adm-stat-label">Bed Designs</div><div class="adm-stat-val">${metrics.gardenBedDesignsCount}</div></div>
        <div class="adm-stat"><div class="adm-stat-label">Newsletter Opt-In</div><div class="adm-stat-val">${metrics.newsletterSubscribersCount}</div></div>
      </section>
      <section class="adm-card">
        <h2 style="margin:0 0 0.85rem 0;font-size:1.15rem;">Recent Audit Logs</h2>
        <table class="adm-table">
          <thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Date</th></tr></thead>
          <tbody>${logRows}</tbody>
        </table>
      </section>
    </div>`,
  });
}

export function renderAdminUsersPage(params: {
  user: AuthUser;
  users: AdminUserRow[];
  query: string;
  newsletterFilter: string;
}): string {
  const { user, users, query, newsletterFilter } = params;
  const rows =
    users.length === 0
      ? `<tr><td colspan="6" style="color:var(--text-muted);text-align:center;padding:1.25rem;">No matching users found.</td></tr>`
      : users
          .map((u) => {
            const isSelf = u.id === user.id;
            const roleBadge =
              u.role === "ADMIN"
                ? `<span class="adm-badge adm-badge-blue">ADMIN</span>`
                : `<span class="adm-badge adm-badge-gray">USER</span>`;
            const statusBadge = u.suspendedAt
              ? `<span class="adm-badge adm-badge-red">Suspended</span>`
              : `<span class="adm-badge adm-badge-green">Active</span>`;
            const nlBadge = u.newsletterOptIn
              ? `<span class="adm-badge adm-badge-green">Opted In</span>`
              : `<span class="adm-badge adm-badge-gray">Opted Out</span>`;
            const actionCell = isSelf
              ? `<span style="color:var(--text-muted);font-size:0.82rem;">Current admin</span>`
              : u.suspendedAt
                ? `<form method="POST" action="/admin/users/${encodeURIComponent(u.id)}/unsuspend" style="margin:0;"><button type="submit" class="adm-btn">Unsuspend</button></form>`
                : `<form method="POST" action="/admin/users/${encodeURIComponent(u.id)}/suspend" style="margin:0;"><button type="submit" class="adm-btn adm-btn-danger">Suspend</button></form>`;

            return `<tr>
              <td><div style="font-weight:700;">${escapeHtml(u.name ?? "—")}</div><div style="font-size:0.82rem;color:var(--text-muted);">${escapeHtml(u.email)}</div></td>
              <td>${roleBadge}</td>
              <td>${statusBadge}</td>
              <td>${nlBadge}</td>
              <td>${fmtDate(u.createdAt)}</td>
              <td>${actionCell}</td>
            </tr>`;
          })
          .join("");

  return renderLayout({
    title: "Admin Users",
    user,
    extraHead: ADMIN_STYLES,
    body: `<div class="adm-wrap">
      <h1 style="margin:0 0 0.75rem 0;font-size:1.65rem;color:var(--hdr-primary);">Users &amp; Newsletter</h1>
      ${renderAdminNav("users")}
      <section class="adm-card">
        <div class="adm-toolbar">
          <form method="GET" action="/admin/users" class="adm-search">
            <input class="adm-input" type="search" name="q" value="${escapeHtml(query)}" placeholder="Search email or name..." aria-label="Search users" />
            <select class="adm-select" name="newsletter" aria-label="Newsletter filter">
              <option value=""${newsletterFilter !== "opted_in" ? " selected" : ""}>All users</option>
              <option value="opted_in"${newsletterFilter === "opted_in" ? " selected" : ""}>Newsletter Opted-In</option>
            </select>
            <button type="submit" class="adm-btn adm-btn-primary">Filter</button>
          </form>
          <a class="adm-btn" href="/api/admin/newsletter/export.csv">Export Newsletter Subscribers CSV</a>
        </div>
        <table class="adm-table">
          <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Newsletter</th><th>Joined</th><th>Action</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>
    </div>`,
  });
}

export function renderAdminSubscriptionsPage(params: {
  user: AuthUser;
  subscriptions: AdminSubscriptionRow[];
}): string {
  const { user, subscriptions } = params;
  const rows =
    subscriptions.length === 0
      ? `<tr><td colspan="6" style="color:var(--text-muted);text-align:center;padding:1.25rem;">No subscriptions recorded yet.</td></tr>`
      : subscriptions
          .map((s) => {
            const statusClass =
              s.status === "active" || s.status === "trialing"
                ? "adm-badge-green"
                : s.status === "past_due"
                  ? "adm-badge-red"
                  : "adm-badge-gray";
            return `<tr>
              <td>${escapeHtml(s.userEmail)}</td>
              <td><strong>${escapeHtml(s.planId.toUpperCase())}</strong></td>
              <td><span class="adm-badge ${statusClass}">${escapeHtml(s.status)}</span></td>
              <td>${escapeHtml(s.interval ?? "—")}</td>
              <td>${s.cancelAtPeriodEnd ? "Yes" : "No"}</td>
              <td>${fmtDate(s.currentPeriodEnd)}</td>
            </tr>`;
          })
          .join("");

  return renderLayout({
    title: "Admin Subscriptions",
    user,
    extraHead: ADMIN_STYLES,
    body: `<div class="adm-wrap">
      <h1 style="margin:0 0 0.75rem 0;font-size:1.65rem;color:var(--hdr-primary);">Subscriptions</h1>
      ${renderAdminNav("subscriptions")}
      <section class="adm-card">
        <table class="adm-table">
          <thead><tr><th>User</th><th>Plan</th><th>Status</th><th>Interval</th><th>Cancel at Period End</th><th>Period End</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>
    </div>`,
  });
}
