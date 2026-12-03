import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import type { GardenBedApiItem } from "../routes/garden-beds";
import { escapeHtml, renderLayout } from "./layout";

function formatShortDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function renderDashboardBedsPage(options: {
  user: AuthUser;
  entitlements: UserEntitlements;
  items: GardenBedApiItem[];
}): string {
  const { user, entitlements, items } = options;
  const limit = entitlements.entitlements.maxSavedGardenBeds;
  const isUnlimited = !Number.isFinite(limit);
  const canDuplicate = entitlements.entitlements.canDuplicateGardenBeds;
  const usageLabel = isUnlimited
    ? `${items.length} saved · Pro Unlimited`
    : `${items.length} / ${limit} saved (${entitlements.effectivePlanId === "pro" ? "Pro" : "Free"})`;

  const cardsHtml =
    items.length === 0
      ? `<div class="wcpp-empty-state">
           <h3>No saved garden beds yet</h3>
           <p>Open the Garden Bed Designer to lay out your raised beds, companion plantings, and seasonal rotations, then click <strong>Save Design</strong>.</p>
           <div class="wcpp-empty-actions">
             <a class="wcpp-btn-primary" href="/garden.html">Open Garden Bed Designer</a>
           </div>
         </div>`
      : items
          .map((item) => {
            const openUrl = `/garden.html?bedId=${encodeURIComponent(item.id)}`;
            const plantLabel =
              item.plantCount === 1
                ? "1 planting"
                : `${item.plantCount} plantings`;
            const dupBadge = canDuplicate
              ? ""
              : ' <span class="wcpp-pro-chip">PRO</span>';
            return `<article class="wcpp-bed-card" data-id="${escapeHtml(item.id)}" data-name="${escapeHtml(item.name)}">
              <div class="wcpp-bed-card-head">
                <div>
                  <h3 class="wcpp-bed-title">${escapeHtml(item.name)}</h3>
                  <p class="wcpp-bed-meta">${item.width} × ${item.length} ${escapeHtml(item.unit)} · ${escapeHtml(plantLabel)}</p>
                </div>
                <span class="wcpp-bed-date">Edited ${escapeHtml(formatShortDate(item.updatedAt))}</span>
              </div>
              <div class="wcpp-bed-actions">
                <a class="wcpp-btn-primary" href="${openUrl}">Open in Designer</a>
                <button type="button" class="wcpp-btn-secondary" data-action="rename" data-id="${escapeHtml(item.id)}">Rename</button>
                <button type="button" class="wcpp-btn-secondary" data-action="duplicate" data-id="${escapeHtml(item.id)}">Duplicate${dupBadge}</button>
                <button type="button" class="wcpp-btn-danger-ghost" data-action="delete" data-id="${escapeHtml(item.id)}">Delete</button>
              </div>
            </article>`;
          })
          .join("\n");

  const extraHead = `<style>
    .wcpp-dash-wrap { max-width: 1080px; margin: 2rem auto; padding: 0 1.25rem 3rem; width: 100%; }
    .wcpp-dash-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1rem; margin-bottom: 1.5rem; }
    .wcpp-dash-head h1 { margin: 0 0 0.25rem; font-size: 1.75rem; }
    .wcpp-dash-sub { margin: 0; color: var(--text-muted); font-size: 0.95rem; }
    .wcpp-dash-nav { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .wcpp-dash-pill { display: inline-flex; align-items: center; padding: 0.45rem 0.9rem; border-radius: 999px; border: 1px solid var(--border-soft); text-decoration: none; color: var(--text-main); font-weight: 700; font-size: 0.88rem; background: var(--card-bg); }
    .wcpp-dash-pill.active { background: var(--hdr-primary); color: #fff; border-color: var(--hdr-primary); }
    .wcpp-toolbar { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; justify-content: space-between; margin-bottom: 1.25rem; background: var(--card-bg); padding: 0.9rem 1rem; border-radius: 14px; border: 1px solid var(--border-soft); }
    .wcpp-usage-tag { font-size: 0.88rem; font-weight: 700; color: var(--text-muted); }
    .wcpp-beds-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 1rem; }
    .wcpp-bed-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 16px; padding: 1.25rem; box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 1rem; }
    .wcpp-bed-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; }
    .wcpp-bed-title { margin: 0 0 0.25rem; font-size: 1.15rem; }
    .wcpp-bed-meta { margin: 0; color: var(--text-muted); font-size: 0.9rem; font-weight: 600; }
    .wcpp-bed-date { font-size: 0.78rem; color: var(--text-muted); white-space: nowrap; }
    .wcpp-bed-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .wcpp-btn-primary, .wcpp-btn-secondary, .wcpp-btn-danger-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 0.35rem; padding: 0.5rem 0.85rem; border-radius: 10px; font: inherit; font-weight: 700; font-size: 0.85rem; text-decoration: none; cursor: pointer; border: 1px solid transparent; }
    .wcpp-btn-primary { background: var(--hdr-primary); color: #fff; }
    .wcpp-btn-secondary { background: transparent; border-color: var(--border-soft); color: var(--text-main); }
    .wcpp-btn-danger-ghost { background: transparent; color: #b91c1c; border-color: rgba(185, 28, 28, 0.25); margin-left: auto; }
    html.dark-mode .wcpp-btn-danger-ghost { color: #fca5a5; border-color: rgba(252, 165, 165, 0.3); }
    .wcpp-pro-chip { display: inline-block; padding: 0.1rem 0.4rem; border-radius: 999px; font-size: 0.68rem; font-weight: 800; background: #fef3c7; color: #92400e; }
    .wcpp-empty-state { background: var(--card-bg); border: 1px dashed var(--border-soft); border-radius: 16px; padding: 2.5rem 1.5rem; text-align: center; grid-column: 1 / -1; }
    .wcpp-empty-actions { display: flex; gap: 0.75rem; justify-content: center; margin-top: 1rem; }
  </style>`;

  const body = `<main class="wcpp-dash-wrap">
    <div class="wcpp-dash-head">
      <div>
        <h1>My Garden Beds</h1>
        <p class="wcpp-dash-sub">Your cloud-synced raised bed layouts from the Garden Bed Designer.</p>
      </div>
      <nav class="wcpp-dash-nav" aria-label="Workspace navigation">
        <a class="wcpp-dash-pill" href="/dashboard/plants">Saved Plants</a>
        <a class="wcpp-dash-pill active" href="/dashboard/beds">Garden Beds</a>
        <a class="wcpp-dash-pill" href="/settings/billing">Billing</a>
      </nav>
    </div>

    <div class="wcpp-toolbar">
      <span class="wcpp-usage-tag">${escapeHtml(usageLabel)}</span>
      <a class="wcpp-btn-primary" href="/garden.html">+ New Garden Bed</a>
    </div>

    <section class="wcpp-beds-grid" id="wcppBedsGrid">
      ${cardsHtml}
    </section>
  </main>
  <script>
  (function () {
    const grid = document.getElementById("wcppBedsGrid");
    if (!grid) return;

    function showUpgrade(msg) {
      if (window.WCPPCloudSync && typeof window.WCPPCloudSync.showUpgradeModal === "function") {
        window.WCPPCloudSync.showUpgradeModal({
          title: "Plant Project Pro Feature",
          message: msg || "Upgrade to Plant Project Pro to unlock unlimited garden beds and plan duplication.",
          upgradeUrl: "/pricing"
        });
      } else {
        window.location.href = "/pricing";
      }
    }

    grid.addEventListener("click", async function (ev) {
      const btn = ev.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const id = btn.getAttribute("data-id");
      const card = btn.closest(".wcpp-bed-card");
      const currentName = card ? card.getAttribute("data-name") || "" : "";

      if (action === "rename") {
        const nextName = window.prompt("Rename garden bed:", currentName);
        if (!nextName || !nextName.trim() || nextName.trim() === currentName) return;
        btn.disabled = true;
        try {
          const res = await fetch("/api/garden-beds/" + encodeURIComponent(id), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: nextName.trim() })
          });
          if (!res.ok) throw new Error("Rename failed");
          if (card) {
            card.setAttribute("data-name", nextName.trim());
            const titleEl = card.querySelector(".wcpp-bed-title");
            if (titleEl) titleEl.textContent = nextName.trim();
          }
          if (window.WCPPToast) window.WCPPToast.show("Garden bed renamed.", "success");
        } catch (err) {
          if (window.WCPPToast) window.WCPPToast.show("Could not rename garden bed.", "error");
        } finally {
          btn.disabled = false;
        }
      } else if (action === "duplicate") {
        btn.disabled = true;
        try {
          const res = await fetch("/api/garden-beds/" + encodeURIComponent(id) + "/duplicate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({})
          });
          if (res.status === 403 || res.status === 402) {
            const data = await res.json().catch(function () { return {}; });
            showUpgrade(data.error);
            return;
          }
          if (!res.ok) throw new Error("Duplicate failed");
          if (window.WCPPToast) window.WCPPToast.show("Garden bed duplicated.", "success");
          window.location.reload();
        } catch (err) {
          if (window.WCPPToast) window.WCPPToast.show("Could not duplicate garden bed.", "error");
        } finally {
          btn.disabled = false;
        }
      } else if (action === "delete") {
        if (!window.confirm('Delete "' + currentName + '"? This cannot be undone.')) return;
        btn.disabled = true;
        try {
          const res = await fetch("/api/garden-beds/" + encodeURIComponent(id), { method: "DELETE" });
          if (!res.ok) throw new Error("Delete failed");
          if (card) card.remove();
          if (window.WCPPToast) window.WCPPToast.show("Garden bed deleted.", "info");
        } catch (err) {
          btn.disabled = false;
          if (window.WCPPToast) window.WCPPToast.show("Could not delete garden bed.", "error");
        }
      }
    });
  })();
  </script>`;

  return renderLayout({
    title: "My Garden Beds",
    user,
    body,
    extraHead,
  });
}
