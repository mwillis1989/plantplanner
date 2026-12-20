import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import { escapeHtml, renderAccountShell, renderLayout } from "./layout";

export type GreenhouseProjectSummary = {
  id: string;
  name: string;
  shareSlug: string | null;
  isPublic: boolean;
  dimensionsLabel: string;
  structureLabel: string;
  cropCount: number;
  equipmentCount: number;
  updatedAt: number;
};

const STRUCTURE_LABELS: Record<string, string> = {
  gothic: "Gothic Arch",
  quonset: "Quonset / Hoop",
  gable: "Even-Span Gable",
  leanto: "Lean-To",
  geodesic: "Geodesic Dome",
  venlo: "Venlo Glasshouse",
  high_tunnel: "High Tunnel",
};

export function toGreenhouseProjectSummary(row: {
  id: string;
  name: string;
  share_slug: string | null;
  is_public: number;
  state_json?: string | null;
  updated_at: number;
}): GreenhouseProjectSummary {
  let dimensionsLabel = "Custom layout";
  let structureLabel = "Greenhouse";
  let cropCount = 0;
  let equipmentCount = 0;

  if (row.state_json) {
    try {
      const st = JSON.parse(row.state_json) as {
        site?: { widthM?: number; lengthM?: number; structure?: string };
        crops?: unknown[];
        equipment?: unknown[];
      };
      if (st?.site) {
        const w = Number(st.site.widthM);
        const l = Number(st.site.lengthM);
        if (Number.isFinite(w) && Number.isFinite(l) && w > 0 && l > 0) {
          dimensionsLabel = `${w} × ${l} m`;
        }
        if (st.site.structure && typeof st.site.structure === "string") {
          structureLabel =
            STRUCTURE_LABELS[st.site.structure] ||
            st.site.structure.replace(/_/g, " ");
        }
      }
      if (Array.isArray(st?.crops)) cropCount = st.crops.length;
      if (Array.isArray(st?.equipment)) equipmentCount = st.equipment.length;
    } catch {
      // ignore malformed JSON
    }
  }

  return {
    id: row.id,
    name: row.name,
    shareSlug: row.share_slug,
    isPublic: Boolean(row.is_public),
    dimensionsLabel,
    structureLabel,
    cropCount,
    equipmentCount,
    updatedAt: row.updated_at,
  };
}

function formatUnixDate(unixSec: number): string {
  if (!Number.isFinite(unixSec) || unixSec <= 0) return "—";
  return new Date(unixSec * 1000).toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function renderDashboardGreenhousesPage(options: {
  user: AuthUser;
  entitlements: UserEntitlements;
  items: GreenhouseProjectSummary[];
}): string {
  const { user, entitlements, items } = options;
  const planTag = entitlements.isPro ? "Pro Unlimited" : "Cloud Synced";
  const usageLabel = `${items.length} saved · ${planTag}`;

  const cardsHtml =
    items.length === 0
      ? `<div class="wcpp-empty-state">
           <h3>No saved greenhouse projects yet</h3>
           <p>Open the Greenhouse Studio to design your structure, place equipment and crops, and run climate or biocontrol simulations, then click <strong>Save</strong>.</p>
           <div class="wcpp-empty-actions">
             <a class="wcpp-btn-primary" href="/greenhouse.html">Open Greenhouse Studio</a>
             <a class="wcpp-btn-secondary" href="/profile#myToolsHeading">Manage My Tools &amp; Gear</a>
           </div>
         </div>`
      : items
          .map((item) => {
            const openUrl = `/greenhouse.html?project=${encodeURIComponent(item.id)}`;
            const metaParts = [
              item.dimensionsLabel,
              item.structureLabel,
              item.cropCount === 1 ? "1 crop" : `${item.cropCount} crops`,
              item.equipmentCount === 1
                ? "1 equipment"
                : `${item.equipmentCount} equipment`,
            ];
            const shareBadge =
              item.isPublic && item.shareSlug
                ? `<span class="wcpp-share-chip">Public Link</span>`
                : "";
            const shareBtnLabel =
              item.isPublic && item.shareSlug
                ? "Copy Share Link"
                : "Enable Share Link";
            return `<article class="wcpp-gh-card" data-id="${escapeHtml(item.id)}" data-name="${escapeHtml(item.name)}" data-public="${item.isPublic ? "1" : "0"}" data-slug="${escapeHtml(item.shareSlug ?? "")}">
              <div class="wcpp-gh-card-head">
                <div>
                  <div class="wcpp-gh-title-row">
                    <h3 class="wcpp-gh-title">${escapeHtml(item.name)}</h3>
                    ${shareBadge}
                  </div>
                  <p class="wcpp-gh-meta">${escapeHtml(metaParts.join(" · "))}</p>
                </div>
                <span class="wcpp-gh-date">Edited ${escapeHtml(formatUnixDate(item.updatedAt))}</span>
              </div>
              <div class="wcpp-gh-actions">
                <a class="wcpp-btn-primary" href="${openUrl}">Open in Studio</a>
                <button type="button" class="wcpp-btn-secondary" data-action="share" data-id="${escapeHtml(item.id)}">${shareBtnLabel}</button>
                <button type="button" class="wcpp-btn-secondary" data-action="rename" data-id="${escapeHtml(item.id)}">Rename</button>
                <button type="button" class="wcpp-btn-danger-ghost" data-action="delete" data-id="${escapeHtml(item.id)}">Delete</button>
              </div>
            </article>`;
          })
          .join("\n");

  const extraHead = `<style>
    .wcpp-dash-wrap { max-width: 1080px; margin: 0 auto; width: 100%; }
    .wcpp-dash-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1rem; margin-bottom: 1.5rem; }
    .wcpp-dash-head h1 { margin: 0 0 0.25rem; font-size: 1.75rem; }
    .wcpp-dash-sub { margin: 0; color: var(--text-muted); font-size: 0.95rem; }
    .wcpp-toolbar { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; justify-content: space-between; margin-bottom: 1.25rem; background: var(--card-bg); padding: 0.9rem 1rem; border-radius: 14px; border: 1px solid var(--border-soft); }
    .wcpp-toolbar-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .wcpp-usage-tag { font-size: 0.88rem; font-weight: 700; color: var(--text-muted); }
    .wcpp-gh-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 1rem; }
    .wcpp-gh-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 16px; padding: 1.25rem; box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 1rem; }
    .wcpp-gh-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; }
    .wcpp-gh-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; margin-bottom: 0.25rem; }
    .wcpp-gh-title { margin: 0; font-size: 1.15rem; }
    .wcpp-gh-meta { margin: 0; color: var(--text-muted); font-size: 0.88rem; font-weight: 600; }
    .wcpp-gh-date { font-size: 0.78rem; color: var(--text-muted); white-space: nowrap; }
    .wcpp-gh-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .wcpp-share-chip { display: inline-block; padding: 0.14rem 0.5rem; border-radius: 999px; font-size: 0.7rem; font-weight: 800; background: rgba(15, 118, 110, 0.14); color: var(--hdr-secondary); }
    .wcpp-btn-primary, .wcpp-btn-secondary, .wcpp-btn-danger-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 0.35rem; padding: 0.5rem 0.85rem; border-radius: 10px; font: inherit; font-weight: 700; font-size: 0.85rem; text-decoration: none; cursor: pointer; border: 1px solid transparent; }
    .wcpp-btn-primary { background: var(--hdr-primary); color: #fff; }
    .wcpp-btn-secondary { background: transparent; border-color: var(--border-soft); color: var(--text-main); }
    .wcpp-btn-danger-ghost { background: transparent; color: #b91c1c; border-color: rgba(185, 28, 28, 0.25); margin-left: auto; }
    html.dark-mode .wcpp-btn-danger-ghost { color: #fca5a5; border-color: rgba(252, 165, 165, 0.3); }
    .wcpp-empty-state { background: var(--card-bg); border: 1px dashed var(--border-soft); border-radius: 16px; padding: 2.5rem 1.5rem; text-align: center; grid-column: 1 / -1; }
    .wcpp-empty-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; justify-content: center; margin-top: 1rem; }
  </style>`;

  const content = `<div class="wcpp-dash-wrap">
    <div class="wcpp-dash-head">
      <div>
        <h1>My Greenhouses</h1>
        <p class="wcpp-dash-sub">Your cloud-synced greenhouse designs, equipment layouts, and shareable plans from Greenhouse Studio.</p>
      </div>
    </div>

    <div class="wcpp-toolbar">
      <span class="wcpp-usage-tag">${escapeHtml(usageLabel)}</span>
      <div class="wcpp-toolbar-actions">
        <a class="wcpp-btn-secondary" href="/profile#myToolsHeading">My Tools &amp; Gear</a>
        <a class="wcpp-btn-primary" href="/greenhouse.html">+ New Greenhouse</a>
      </div>
    </div>

    <section class="wcpp-gh-grid" id="wcppGhGrid" aria-label="Saved greenhouse projects list">
      ${cardsHtml}
    </section>
  </div>
  <script>
  (function () {
    const grid = document.getElementById("wcppGhGrid");
    if (!grid) return;

    function copyText(text, btn) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          const prev = btn.textContent;
          btn.textContent = "Copied Link!";
          setTimeout(function () { btn.textContent = prev; }, 1800);
        }).catch(function () {
          window.prompt("Copy share link:", text);
        });
      } else {
        window.prompt("Copy share link:", text);
      }
    }

    grid.addEventListener("click", async function (event) {
      const btn = event.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const card = btn.closest(".wcpp-gh-card");
      if (!id || !card) return;

      if (action === "share") {
        const isPublic = card.dataset.public === "1";
        const slug = card.dataset.slug || "";
        if (isPublic && slug) {
          copyText(window.location.origin + "/greenhouse.html?share=" + encodeURIComponent(slug), btn);
          return;
        }
        btn.disabled = true;
        try {
          const res = await fetch("/api/greenhouse/projects/" + encodeURIComponent(id), {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isPublic: true }),
          });
          const data = await res.json().catch(function () { return {}; });
          if (res.ok && data.project && data.project.shareSlug) {
            card.dataset.public = "1";
            card.dataset.slug = data.project.shareSlug;
            btn.textContent = "Copy Share Link";
            copyText(window.location.origin + "/greenhouse.html?share=" + encodeURIComponent(data.project.shareSlug), btn);
          } else {
            alert(data.error || "Could not enable share link.");
          }
        } finally {
          btn.disabled = false;
        }
        return;
      }

      if (action === "rename") {
        const currentName = card.dataset.name || "";
        const nextName = window.prompt("Rename greenhouse project:", currentName);
        if (!nextName || nextName.trim() === "" || nextName.trim() === currentName) return;
        btn.disabled = true;
        try {
          const res = await fetch("/api/greenhouse/projects/" + encodeURIComponent(id), {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: nextName.trim() }),
          });
          if (res.ok) {
            window.location.reload();
          } else {
            const data = await res.json().catch(function () { return {}; });
            alert(data.error || "Could not rename greenhouse project.");
          }
        } finally {
          btn.disabled = false;
        }
        return;
      }

      if (action === "delete") {
        const name = card.dataset.name || "this greenhouse project";
        if (!window.confirm('Delete "' + name + '"? This cannot be undone.')) return;
        btn.disabled = true;
        try {
          const res = await fetch("/api/greenhouse/projects/" + encodeURIComponent(id), {
            method: "DELETE",
            credentials: "same-origin",
          });
          if (res.ok) {
            card.remove();
            if (!grid.querySelector(".wcpp-gh-card")) {
              window.location.reload();
            }
          } else {
            const data = await res.json().catch(function () { return {}; });
            alert(data.error || "Could not delete greenhouse project.");
          }
        } finally {
          btn.disabled = false;
        }
      }
    });
  })();
  </script>`;

  return renderLayout({
    title: "My Greenhouses",
    user,
    extraHead,
    body: renderAccountShell({
      user,
      activeNav: "greenhouses",
      content,
    }),
  });
}
