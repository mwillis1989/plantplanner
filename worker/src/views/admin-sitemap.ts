import type { SitemapAuditResult } from "../lib/admin-ops";
import type { AuthUser } from "../lib/auth";
import {
  ADMIN_STYLES,
  adminLayoutPwaOptions,
  renderAdminNav,
  renderAdminPwaHead,
} from "./admin";
import { escapeHtml, renderLayout } from "./layout";

const CAT_COLORS: Record<string, string> = {
  "Plant Profiles": "#1b4332",
  Guides: "#2d6a4f",
  "Core & Tools": "#52b788",
  "Articles & Notes": "#b07d4f",
  Other: "#94a3b8",
};

export function renderAdminSitemapPage(params: {
  user: AuthUser;
  audit: SitemapAuditResult;
  isAdminOrigin?: boolean;
}): string {
  const { user, audit } = params;
  const isAdminOrigin = Boolean(params.isAdminOrigin);
  const issueCount = audit.duplicateCount + audit.nonCanonicalCount + (audit.robotsTxtHasSitemap ? 0 : 1);
  const healthOk = issueCount === 0 && audit.totalUrls > 0;
  const categories = Object.entries(audit.categories).filter(([, count]) => count > 0);

  const categoryPills = categories
    .map(
      ([cat, count]) =>
        `<button type="button" class="nl-pill sm-cat-btn" data-cat="${escapeHtml(cat)}" aria-pressed="false"><span class="sm-dot" style="background:${CAT_COLORS[cat] ?? "#475569"};"></span>${escapeHtml(cat)} (${count})</button>`,
    )
    .join("");

  const distSegments = categories
    .map(([cat, count]) => {
      const pct = audit.totalUrls > 0 ? Math.max(1.5, (count / audit.totalUrls) * 100) : 0;
      return `<button type="button" class="sm-bar-seg" data-cat="${escapeHtml(cat)}" style="width:${pct.toFixed(2)}%;background:${CAT_COLORS[cat] ?? "#475569"};" title="${escapeHtml(cat)}: ${count} URLs (${((count / Math.max(1, audit.totalUrls)) * 100).toFixed(1)}%)"></button>`;
    })
    .join("");

  const childSitemapCards = audit.childSitemaps.length
    ? `<section class="adm-card" style="margin-bottom:1.15rem;" aria-label="Child sitemaps">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.75rem;">
          <div>
            <strong style="font-size:0.95rem;color:var(--hdr-primary);">Sitemap Index Children (${audit.childSitemaps.length})</strong>
            <div style="font-size:0.78rem;color:var(--text-muted);"><code>/sitemap.xml</code> is a Sitemap Index pointing Google to these child sitemaps:</div>
          </div>
          <button type="button" class="nl-pill sm-src-btn active" data-src="ALL" aria-pressed="true">All Sitemaps (${audit.totalUrls})</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:0.75rem;">
          ${audit.childSitemaps
            .map(
              (child) => `<div class="sm-child-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
                  <a href="${escapeHtml(child.loc)}" target="_blank" rel="noopener" style="font-weight:800;color:var(--hdr-primary);text-decoration:none;font-size:0.9rem;"><code>${escapeHtml(child.path)}</code></a>
                  <span class="adm-badge ${child.ok ? "adm-badge-green" : "adm-badge-red"}">${child.ok ? `${child.urlCount} URLs` : "Empty / Missing"}</span>
                </div>
                <div style="font-size:0.78rem;color:var(--text-muted);margin:0.35rem 0 0.6rem;">
                  Lastmod: <code>${escapeHtml(child.lastmod ?? "—")}</code> &middot; ${(child.byteLength / 1024).toFixed(1)} KB
                </div>
                <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                  <button type="button" class="nl-pill sm-src-btn" data-src="${escapeHtml(child.path)}" aria-pressed="false">Filter to ${escapeHtml(child.path.replace(/^\//, ""))}</button>
                </div>
              </div>`,
            )
            .join("")}
        </div>
      </section>`
    : "";

  const rowsHtml = audit.entries
    .map((entry, idx) => {
      const hasStaticIssue = !entry.canonicalOk || entry.duplicate;
      const warnBadges = [
        !entry.canonicalOk ? `<span class="adm-badge adm-badge-red">Non-canonical host</span>` : "",
        entry.duplicate ? `<span class="adm-badge adm-badge-amber">Duplicate URL</span>` : "",
      ]
        .filter(Boolean)
        .join(" ");
      const metaBits = [
        audit.isIndex ? `<span>${escapeHtml(entry.sourceSitemap.replace(/^\//, ""))}</span>` : "",
        entry.changefreq ? `<span>${escapeHtml(entry.changefreq)}</span>` : "",
        entry.priority ? `<span>prio ${escapeHtml(entry.priority)}</span>` : "",
      ]
        .filter(Boolean)
        .join(" &middot; ");
      return `<tr class="sm-row" data-src="${escapeHtml(entry.sourceSitemap)}" data-cat="${escapeHtml(entry.category)}" data-path="${escapeHtml(entry.path.toLowerCase())}" data-loc="${escapeHtml(entry.loc.toLowerCase())}" data-static-issue="${hasStaticIssue ? "1" : "0"}" data-live-state="unchecked">
        <td style="color:var(--text-muted);font-size:0.8rem;">${idx + 1}</td>
        <td>
          <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
            <a href="${escapeHtml(entry.loc)}" target="_blank" rel="noopener" style="color:var(--hdr-primary);font-weight:700;text-decoration:none;word-break:break-all;">${escapeHtml(entry.path)}</a>
          </div>
          ${metaBits ? `<div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.15rem;">${metaBits}</div>` : ""}
          ${warnBadges ? `<div style="margin-top:0.25rem;display:flex;gap:0.3rem;flex-wrap:wrap;">${warnBadges}</div>` : ""}
        </td>
        <td><span class="adm-badge adm-badge-gray"><span class="sm-dot" style="background:${CAT_COLORS[entry.category] ?? "#475569"};"></span>${escapeHtml(entry.category)}</span></td>
        <td><code>${escapeHtml(entry.lastmod ?? "—")}</code></td>
        <td class="sm-status-cell" data-check-path="${escapeHtml(entry.path)}">
          <span class="adm-badge adm-badge-gray">Not checked</span>
        </td>
        <td style="white-space:nowrap;">
          <button type="button" class="sm-icon-btn sm-check-one" data-path="${escapeHtml(entry.path)}" title="Check this route live" aria-label="Check ${escapeHtml(entry.path)}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
          <button type="button" class="sm-icon-btn sm-copy-one" data-loc="${escapeHtml(entry.loc)}" title="Copy full canonical URL" aria-label="Copy ${escapeHtml(entry.loc)}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </button>
        </td>
      </tr>`;
    })
    .join("");

  const scriptJsonPaths = JSON.stringify(audit.entries.map((e) => e.path)).replace(/</g, "\\u003c");
  const scriptJsonEntries = JSON.stringify(
    audit.entries.map((e) => ({
      path: e.path,
      loc: e.loc,
      category: e.category,
      lastmod: e.lastmod ?? "",
      canonicalOk: e.canonicalOk,
      duplicate: e.duplicate,
    })),
  ).replace(/</g, "\\u003c");
  const scriptRawXml = JSON.stringify(audit.rawXml).replace(/</g, "\\u003c");

  const pctLimit = Math.min(100, (audit.totalUrls / 50000) * 100).toFixed(2);
  const kbSize = (audit.byteLength / 1024).toFixed(1);

  return renderLayout({
    title: "Admin Sitemap Inspector",
    user,
    noIndex: true,
    ...adminLayoutPwaOptions(isAdminOrigin),
    extraHead: `${renderAdminPwaHead(isAdminOrigin)}${ADMIN_STYLES}<style>
      .sm-cat-btn { display: inline-flex; align-items: center; gap: 0.35rem; }
      .sm-cat-btn.active, .sm-state-btn.active, .sm-src-btn.active { background: #166534; color: #ffffff; border-color: #166534; }
      .sm-child-card { background: var(--page-bg, #f8faf8); border: 1px solid var(--border-soft); border-radius: 12px; padding: 0.85rem 1rem; }
      .sm-dot { display: inline-block; width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; }
      .sm-explainer { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.75rem; margin-bottom: 1.15rem; }
      .sm-check-card { background: var(--card-bg, #fff); border: 1px solid var(--border-soft); border-radius: 12px; padding: 0.85rem 1rem; display: flex; gap: 0.65rem; align-items: flex-start; min-width: 0; }
      .sm-check-card > div { min-width: 0; }
      .sm-check-icon { width: 28px; height: 28px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 0.1rem; }
      .sm-check-icon.ok { background: #dcfce7; color: #166534; }
      .sm-check-icon.warn { background: #fef3c7; color: #92400e; }
      .sm-check-icon.info { background: #e8f5e9; color: #1b4332; }
      .sm-check-title { font-weight: 800; font-size: 0.86rem; color: var(--text-main); margin: 0 0 0.15rem; }
      .sm-check-desc { font-size: 0.78rem; color: var(--text-muted); margin: 0; line-height: 1.4; overflow-wrap: anywhere; }
      .sm-dist-wrap { margin-bottom: 1.15rem; }
      .sm-dist-bar { display: flex; height: 12px; border-radius: 999px; overflow: hidden; background: var(--border-soft); gap: 2px; }
      .sm-bar-seg { border: 0; padding: 0; cursor: pointer; transition: opacity 0.15s ease, transform 0.15s ease; }
      .sm-bar-seg:hover { opacity: 0.85; }
      .sm-progress-track { height: 6px; border-radius: 999px; background: var(--border-soft); overflow: hidden; margin-top: 0.5rem; display: none; }
      .sm-progress-track.active { display: block; }
      .sm-progress-fill { height: 100%; width: 0%; background: linear-gradient(90deg, #1b4332, #52b788); transition: width 0.2s ease; }
      .sm-raw-wrap { display: none; margin-top: 1rem; }
      .sm-raw-wrap.open { display: block; }
      .sm-raw-pre { max-height: 360px; overflow: auto; padding: 0.9rem; border-radius: 12px; border: 1px solid var(--border-soft); background: var(--page-bg); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; line-height: 1.45; white-space: pre; }
      .sm-progress { font-size: 0.84rem; font-weight: 700; color: var(--hdr-primary); }
      .sm-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--border-soft); background: transparent; color: var(--text-muted); cursor: pointer; transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease; }
      .sm-icon-btn:hover { background: #ecfdf5; color: #166534; border-color: #86efac; }
      .sm-status-meta { display: block; font-size: 0.72rem; color: var(--text-muted); margin-top: 0.15rem; }
      .sm-stat-sub { font-size: 0.76rem; color: var(--text-muted); margin-top: 0.25rem; }
    </style>`,
    body: `<div class="adm-wrap">
      <div class="adm-app-header">
        <div>
          <h1 style="margin:0;font-size:1.65rem;color:var(--hdr-primary);">Sitemap Inspector &amp; Health Audit</h1>
          <p style="margin:0.25rem 0 0 0;color:var(--text-muted);font-size:0.9rem;max-width:720px;">
            Inspects the live <a href="/sitemap.xml" target="_blank" rel="noopener" style="color:var(--hdr-primary);font-weight:700;"><code>/sitemap.xml</code></a> Google crawls, verifies <code>robots.txt</code> discovery, catches non-canonical or duplicate URLs, and pings every route live for 404s.
          </p>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
          <button type="button" class="adm-btn adm-btn-primary" id="sm-run-check">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            Run Live Route Check
          </button>
          <button type="button" class="adm-btn" id="sm-export-csv">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>
            Export CSV
          </button>
          <button type="button" class="adm-btn" id="sm-copy-xml">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            Copy XML
          </button>
          <button type="button" class="adm-btn" id="sm-download-xml">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Download XML
          </button>
          <a class="adm-btn" href="https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3Aplantproject.ca" target="_blank" rel="noopener">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            Search Console
          </a>
        </div>
      </div>

      ${renderAdminNav("sitemap", isAdminOrigin)}

      <section class="sm-explainer" aria-label="Automated sitemap checks">
        <div class="sm-check-card">
          <span class="sm-check-icon ${audit.nonCanonicalCount === 0 ? "ok" : "warn"}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
          </span>
          <div>
            <p class="sm-check-title">Canonical Host</p>
            <p class="sm-check-desc">${audit.nonCanonicalCount === 0 ? "All URLs use <code>https://www.plantproject.ca/</code>." : `${audit.nonCanonicalCount} URL(s) do not start with <code>https://www.plantproject.ca/</code>.`}</p>
          </div>
        </div>
        <div class="sm-check-card">
          <span class="sm-check-icon ${audit.duplicateCount === 0 ? "ok" : "warn"}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </span>
          <div>
            <p class="sm-check-title">Duplicate Check</p>
            <p class="sm-check-desc">${audit.duplicateCount === 0 ? `All ${audit.uniqueUrls} URLs are unique.` : `${audit.duplicateCount} duplicate &lt;loc&gt; entries found.`}</p>
          </div>
        </div>
        <div class="sm-check-card">
          <span class="sm-check-icon ${audit.robotsTxtHasSitemap ? "ok" : "warn"}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </span>
          <div>
            <p class="sm-check-title">robots.txt Discovery</p>
            <p class="sm-check-desc">${audit.robotsTxtHasSitemap ? `Declared in <a href="/robots.txt" target="_blank" rel="noopener" style="color:var(--hdr-primary);font-weight:700;"><code>/robots.txt</code></a>.` : `Missing <code>Sitemap:</code> directive in <code>/robots.txt</code>.`}</p>
          </div>
        </div>
        <div class="sm-check-card">
          <span class="sm-check-icon info">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
          </span>
          <div>
            <p class="sm-check-title">Live Route Ping</p>
            <p class="sm-check-desc">Click <strong>Run Live Route Check</strong> to test every URL against Cloudflare Assets &amp; Worker SSR for 404s.</p>
          </div>
        </div>
      </section>

      <section class="adm-grid" aria-label="Sitemap summary metrics">
        <div class="adm-stat">
          <div class="adm-stat-label">Indexed URLs</div>
          <div class="adm-stat-val">${audit.totalUrls}</div>
          <div class="sm-stat-sub">${pctLimit}% of Google&apos;s 50,000 URL limit</div>
        </div>
        <div class="adm-stat">
          <div class="adm-stat-label">Freshness (Lastmod)</div>
          <div class="adm-stat-val" style="font-size:1.35rem;">${escapeHtml(audit.latestLastmod ?? "—")}</div>
          <div class="sm-stat-sub">${audit.oldestLastmod && audit.oldestLastmod !== audit.latestLastmod ? `Oldest: ${escapeHtml(audit.oldestLastmod)}` : "All URLs share latest date"}${audit.missingLastmodCount > 0 ? ` &middot; ${audit.missingLastmodCount} missing` : ""}</div>
        </div>
        <div class="adm-stat">
          <div class="adm-stat-label">SEO Health</div>
          <div class="adm-stat-val" style="font-size:1.25rem;">${healthOk ? `<span class="adm-badge adm-badge-green">All Clean</span>` : `<span class="adm-badge adm-badge-red">${issueCount} Issue${issueCount === 1 ? "" : "s"}</span>`}</div>
          <div class="sm-stat-sub">${audit.nonCanonicalCount} host &middot; ${audit.duplicateCount} dupe &middot; ${audit.robotsTxtHasSitemap ? "robots OK" : "robots missing"}</div>
        </div>
        <div class="adm-stat">
          <div class="adm-stat-label">XML Payload</div>
          <div class="adm-stat-val" style="font-size:1.35rem;">${kbSize} KB</div>
          <div class="sm-stat-sub">Auto-built on <code>npm run deploy</code></div>
        </div>
      </section>

      ${childSitemapCards}

      <section class="adm-card sm-dist-wrap" aria-label="Category distribution">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.6rem;">
          <strong style="font-size:0.9rem;color:var(--hdr-primary);">Indexed Footprint by Section</strong>
          <span style="font-size:0.8rem;color:var(--text-muted);">Click any bar segment or pill below to filter</span>
        </div>
        <div class="sm-dist-bar">${distSegments}</div>
      </section>

      <section class="adm-card">
        <div class="adm-toolbar">
          <div class="adm-search" style="flex:1;">
            <input type="search" id="sm-filter" class="adm-input" placeholder="Filter URLs (e.g. /plants/, guide-, greenhouse)..." style="min-width:220px;flex:1;max-width:360px;" />
            <button type="button" class="nl-pill sm-cat-btn active" data-cat="ALL" aria-pressed="true">All (${audit.totalUrls})</button>
            ${categoryPills}
          </div>
          <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;">
            <button type="button" class="nl-pill sm-state-btn active" data-state="ALL" aria-pressed="true">Any Status</button>
            <button type="button" class="nl-pill sm-state-btn" data-state="ISSUES" aria-pressed="false">Issues Only</button>
            <button type="button" class="nl-pill sm-state-btn" data-state="OK" aria-pressed="false">200 OK</button>
            <button type="button" class="adm-btn" id="sm-toggle-raw" aria-pressed="false">View Raw XML</button>
          </div>
        </div>

        <div style="margin:0.55rem 0 0.75rem;">
          <span id="sm-check-progress" class="sm-progress" aria-live="polite"></span>
          <div id="sm-progress-track" class="sm-progress-track" aria-hidden="true">
            <div id="sm-progress-fill" class="sm-progress-fill"></div>
          </div>
        </div>

        <div id="sm-raw-wrap" class="sm-raw-wrap">
          <pre class="sm-raw-pre">${escapeHtml(audit.rawXml)}</pre>
        </div>

        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead>
              <tr>
                <th style="width:44px;">#</th>
                <th>Path &amp; Hints</th>
                <th>Section</th>
                <th>Lastmod</th>
                <th>Live Status</th>
                <th style="width:76px;">Actions</th>
              </tr>
            </thead>
            <tbody id="sm-tbody">${rowsHtml}</tbody>
          </table>
        </div>
        <p style="margin:0.9rem 0 0;font-size:0.82rem;color:var(--text-muted);">
          Tip: <code>sitemap.xml</code> is read-only here and regenerates automatically on every deploy via <code>npm run deploy</code> (<code>scripts/generate-sitemap.mjs</code>).
        </p>
      </section>
    </div>
    <script>
      (function () {
        var allPaths = ${scriptJsonPaths};
        var allEntries = ${scriptJsonEntries};
        var rawXml = ${scriptRawXml};
        var activeCat = "ALL";
        var activeSrc = "ALL";
        var activeState = "ALL";
        var filterInput = document.getElementById("sm-filter");
        var catBtns = Array.prototype.slice.call(document.querySelectorAll(".sm-cat-btn"));
        var srcBtns = Array.prototype.slice.call(document.querySelectorAll(".sm-src-btn"));
        var barSegs = Array.prototype.slice.call(document.querySelectorAll(".sm-bar-seg"));
        var stateBtns = Array.prototype.slice.call(document.querySelectorAll(".sm-state-btn"));
        var rows = Array.prototype.slice.call(document.querySelectorAll(".sm-row"));
        var progressEl = document.getElementById("sm-check-progress");
        var progressTrack = document.getElementById("sm-progress-track");
        var progressFill = document.getElementById("sm-progress-fill");

        function setCategory(cat) {
          activeCat = cat || "ALL";
          catBtns.forEach(function (b) {
            var on = (b.getAttribute("data-cat") || "ALL") === activeCat;
            b.classList.toggle("active", on);
            b.setAttribute("aria-pressed", on ? "true" : "false");
          });
          applyFilter();
        }

        function setSource(src) {
          activeSrc = src || "ALL";
          srcBtns.forEach(function (b) {
            var on = (b.getAttribute("data-src") || "ALL") === activeSrc;
            b.classList.toggle("active", on);
            b.setAttribute("aria-pressed", on ? "true" : "false");
          });
          applyFilter();
        }

        function applyFilter() {
          var q = (filterInput && filterInput.value ? filterInput.value : "").trim().toLowerCase();
          var visible = 0;
          rows.forEach(function (tr) {
            var srcOk = activeSrc === "ALL" || tr.getAttribute("data-src") === activeSrc;
            var catOk = activeCat === "ALL" || tr.getAttribute("data-cat") === activeCat;
            var pathVal = tr.getAttribute("data-path") || "";
            var locVal = tr.getAttribute("data-loc") || "";
            var qOk = !q || pathVal.indexOf(q) !== -1 || locVal.indexOf(q) !== -1;
            var liveState = tr.getAttribute("data-live-state") || "unchecked";
            var staticIssue = tr.getAttribute("data-static-issue") === "1";
            var stateOk = true;
            if (activeState === "ISSUES") stateOk = staticIssue || liveState === "err";
            else if (activeState === "OK") stateOk = liveState === "ok";
            var show = srcOk && catOk && qOk && stateOk;
            tr.style.display = show ? "" : "none";
            if (show) visible++;
          });
          if (progressEl && !progressEl.dataset.busy) {
            progressEl.textContent = "Showing " + visible + " of " + rows.length + " URLs";
          }
        }

        if (filterInput) filterInput.addEventListener("input", applyFilter);
        catBtns.forEach(function (btn) {
          btn.addEventListener("click", function () {
            setCategory(btn.getAttribute("data-cat") || "ALL");
          });
        });
        srcBtns.forEach(function (btn) {
          btn.addEventListener("click", function () {
            setSource(btn.getAttribute("data-src") || "ALL");
          });
        });
        barSegs.forEach(function (seg) {
          seg.addEventListener("click", function () {
            var cat = seg.getAttribute("data-cat") || "ALL";
            setCategory(activeCat === cat ? "ALL" : cat);
          });
        });
        stateBtns.forEach(function (btn) {
          btn.addEventListener("click", function () {
            activeState = btn.getAttribute("data-state") || "ALL";
            stateBtns.forEach(function (b) {
              var on = b === btn;
              b.classList.toggle("active", on);
              b.setAttribute("aria-pressed", on ? "true" : "false");
            });
            applyFilter();
          });
        });

        var toggleRawBtn = document.getElementById("sm-toggle-raw");
        var rawWrap = document.getElementById("sm-raw-wrap");
        if (toggleRawBtn && rawWrap) {
          toggleRawBtn.addEventListener("click", function () {
            var open = rawWrap.classList.toggle("open");
            toggleRawBtn.setAttribute("aria-pressed", open ? "true" : "false");
            toggleRawBtn.textContent = open ? "Hide Raw XML" : "View Raw XML";
          });
        }

        var copyBtn = document.getElementById("sm-copy-xml");
        if (copyBtn) {
          copyBtn.addEventListener("click", function () {
            if (!navigator.clipboard) return;
            navigator.clipboard.writeText(rawXml).then(function () {
              var orig = copyBtn.innerHTML;
              copyBtn.textContent = "Copied XML!";
              setTimeout(function () { copyBtn.innerHTML = orig; }, 1600);
            });
          });
        }

        var dlBtn = document.getElementById("sm-download-xml");
        if (dlBtn) {
          dlBtn.addEventListener("click", function () {
            var blob = new Blob([rawXml], { type: "application/xml" });
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.href = url;
            a.download = "sitemap.xml";
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          });
        }

        var csvBtn = document.getElementById("sm-export-csv");
        if (csvBtn) {
          csvBtn.addEventListener("click", function () {
            var lines = ["path,url,section,lastmod,canonical_ok,duplicate"];
            allEntries.forEach(function (e) {
              var row = [e.path, e.loc, e.category, e.lastmod, e.canonicalOk ? "yes" : "no", e.duplicate ? "yes" : "no"]
                .map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; })
                .join(",");
              lines.push(row);
            });
            var blob = new Blob([lines.join("\\n")], { type: "text/csv;charset=utf-8" });
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.href = url;
            a.download = "plantproject-sitemap-audit.csv";
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          });
        }

        function renderStatusCell(cell, item) {
          var cls = item.ok ? "adm-badge-green" : "adm-badge-red";
          var msTxt = typeof item.ms === "number" ? " &middot; " + item.ms + " ms" : "";
          var noteTxt = item.note ? String(item.note) : "";
          cell.innerHTML =
            '<span class="adm-badge ' + cls + '">' + item.status + (item.ok ? " OK" : " ERR") + "</span>" +
            '<span class="sm-status-meta">' + noteTxt + msTxt + "</span>";
          var tr = cell.closest("tr");
          if (tr) tr.setAttribute("data-live-state", item.ok ? "ok" : "err");
        }

        document.querySelectorAll(".sm-copy-one").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var loc = btn.getAttribute("data-loc") || "";
            if (!loc || !navigator.clipboard) return;
            navigator.clipboard.writeText(loc).then(function () {
              btn.style.borderColor = "#166534";
              btn.style.color = "#166534";
              setTimeout(function () {
                btn.style.borderColor = "";
                btn.style.color = "";
              }, 1000);
            });
          });
        });

        document.querySelectorAll(".sm-check-one").forEach(function (btn) {
          btn.addEventListener("click", async function () {
            var path = btn.getAttribute("data-path");
            if (!path) return;
            var tr = btn.closest("tr");
            var cell = tr ? tr.querySelector(".sm-status-cell") : null;
            btn.disabled = true;
            if (cell) cell.innerHTML = '<span class="adm-badge adm-badge-gray">Checking...</span>';
            try {
              var resp = await fetch("/api/admin/sitemap-check", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ paths: [path] })
              });
              var data = await resp.json();
              var item = Array.isArray(data.results) && data.results[0] ? data.results[0] : { status: 500, ok: false, note: "Error" };
              if (cell) renderStatusCell(cell, item);
            } catch (_err) {
              if (cell) renderStatusCell(cell, { status: 500, ok: false, note: "Network error" });
            }
            btn.disabled = false;
            applyFilter();
          });
        });

        var checkBtn = document.getElementById("sm-run-check");
        if (checkBtn) {
          var origCheckHtml = checkBtn.innerHTML;
          checkBtn.addEventListener("click", async function () {
            checkBtn.disabled = true;
            checkBtn.textContent = "Checking 0 / " + allPaths.length + "...";
            if (progressTrack) progressTrack.classList.add("active");
            if (progressFill) progressFill.style.width = "2%";
            if (progressEl) {
              progressEl.dataset.busy = "1";
              progressEl.textContent = "Checking 0 / " + allPaths.length + "...";
              progressEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
            var cellsByPath = {};
            document.querySelectorAll(".sm-status-cell").forEach(function (td) {
              var p = td.getAttribute("data-check-path");
              if (p) {
                if (!cellsByPath[p]) cellsByPath[p] = [];
                cellsByPath[p].push(td);
              }
            });

            var checked = 0;
            var okCount = 0;
            var brokenCount = 0;
            var chunkSize = 35;

            for (var i = 0; i < allPaths.length; i += chunkSize) {
              var chunk = allPaths.slice(i, i + chunkSize);
              try {
                var resp = await fetch("/api/admin/sitemap-check", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ paths: chunk })
                });
                if (!resp.ok) {
                  brokenCount += chunk.length;
                  checked += chunk.length;
                } else {
                  var data = await resp.json();
                  var list = Array.isArray(data.results) ? data.results : [];
                  list.forEach(function (item) {
                    checked++;
                    if (item.ok) okCount++;
                    else brokenCount++;
                    var cells = cellsByPath[item.path] || [];
                    cells.forEach(function (cell) {
                      renderStatusCell(cell, item);
                    });
                  });
                }
              } catch (_err) {
                brokenCount += chunk.length;
                checked += chunk.length;
              }
              var pct = allPaths.length ? Math.round((checked / allPaths.length) * 100) : 100;
              if (progressFill) progressFill.style.width = pct + "%";
              var statusMsg = "Checked " + checked + " / " + allPaths.length + " (" + okCount + " OK, " + brokenCount + " issues)";
              checkBtn.textContent = "Checking " + checked + " / " + allPaths.length + "...";
              if (progressEl) progressEl.textContent = statusMsg;
            }

            if (progressEl) delete progressEl.dataset.busy;
            checkBtn.textContent = "Done: " + okCount + " OK, " + brokenCount + " issues";
            setTimeout(function () {
              checkBtn.innerHTML = origCheckHtml;
              checkBtn.disabled = false;
            }, 3500);
            applyFilter();
          });
        }

        applyFilter();
      })();
    </script>`,
  });
}
