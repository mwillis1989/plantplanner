import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import type { SavedPlantApiItem } from "../routes/saved-plants";
import { escapeHtml, renderLayout } from "./layout";

export function renderDashboardPlantsPage(options: {
  user: AuthUser;
  entitlements: UserEntitlements;
  items: SavedPlantApiItem[];
}): string {
  const { user, entitlements, items } = options;
  const limit = entitlements.entitlements.maxSavedPlants;
  const isUnlimited = !Number.isFinite(limit);
  const usageLabel = isUnlimited
    ? `${items.length} saved · Pro Unlimited`
    : `${items.length} / ${limit} saved (${entitlements.effectivePlanId === "pro" ? "Pro" : "Free"})`;

  const cardsHtml =
    items.length === 0
      ? `<div class="wcpp-empty-state" id="wcppPlantsEmpty">
           <h3>No saved plants yet</h3>
           <p>Explore the Native Plant Guide or Garden Calendar and click <strong>Save</strong> on any plant to build your personal list.</p>
           <div class="wcpp-empty-actions">
             <a class="wcpp-btn-primary" href="/nativeplants.html">Browse Native Plants</a>
             <a class="wcpp-btn-secondary" href="/calendar.html">Garden Calendar</a>
           </div>
         </div>`
      : items
          .map((item) => {
            const catLabel =
              item.category === "native" ? "Native Plant" : "Garden Crop";
            const catClass =
              item.category === "native" ? "badge-native" : "badge-garden";
            const designerUrl = `/garden.html?addPlant=${encodeURIComponent(item.commonName)}`;
            return `<article class="wcpp-plant-card" data-id="${escapeHtml(item.id)}" data-category="${escapeHtml(item.category)}" data-search="${escapeHtml(`${item.commonName} ${item.latinName ?? ""} ${item.nickname ?? ""} ${item.notes ?? ""}`.toLowerCase())}">
              <div class="wcpp-plant-card-top">
                <div>
                  <span class="wcpp-badge ${catClass}">${catLabel}</span>
                  <h3 class="wcpp-plant-title">${escapeHtml(item.commonName)}</h3>
                  ${item.latinName ? `<p class="wcpp-plant-latin">${escapeHtml(item.latinName)}</p>` : ""}
                </div>
                <button type="button" class="wcpp-btn-danger-ghost" data-action="remove" data-id="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.commonName)}">Remove</button>
              </div>
              <form class="wcpp-plant-edit-form" data-id="${escapeHtml(item.id)}">
                <label class="wcpp-field">
                  <span>Nickname</span>
                  <input type="text" name="nickname" maxlength="120" value="${escapeHtml(item.nickname ?? "")}" placeholder="e.g. Back fence patch" />
                </label>
                <label class="wcpp-field">
                  <span>Personal Notes</span>
                  <textarea name="notes" rows="2" maxlength="2000" placeholder="Soil, sun exposure, bloom observations...">${escapeHtml(item.notes ?? "")}</textarea>
                </label>
                <div class="wcpp-plant-card-actions">
                  <button type="submit" class="wcpp-btn-secondary">Save Notes</button>
                  <a class="wcpp-btn-primary" href="${designerUrl}">Open in Garden Bed Designer</a>
                </div>
              </form>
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
    .wcpp-search { flex: 1 1 240px; padding: 0.55rem 0.85rem; border-radius: 10px; border: 1px solid var(--border-soft); background: var(--page-bg); color: var(--text-main); font: inherit; }
    .wcpp-filter-group { display: flex; gap: 0.4rem; flex-wrap: wrap; }
    .wcpp-filter-btn { padding: 0.45rem 0.8rem; border-radius: 999px; border: 1px solid var(--border-soft); background: transparent; color: var(--text-main); font: inherit; font-weight: 700; font-size: 0.84rem; cursor: pointer; }
    .wcpp-filter-btn.active { background: var(--hdr-primary); color: #fff; border-color: var(--hdr-primary); }
    .wcpp-usage-tag { font-size: 0.84rem; font-weight: 700; color: var(--text-muted); }
    .wcpp-plants-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 1rem; }
    .wcpp-plant-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 16px; padding: 1.15rem; box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 0.85rem; }
    .wcpp-plant-card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; }
    .wcpp-badge { display: inline-block; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 0.35rem; }
    .badge-native { background: rgba(22, 101, 52, 0.14); color: #166534; }
    .badge-garden { background: rgba(15, 118, 110, 0.14); color: #0f766e; }
    html.dark-mode .badge-native { background: rgba(34, 197, 94, 0.2); color: #86efac; }
    html.dark-mode .badge-garden { background: rgba(45, 212, 191, 0.2); color: #99f6e4; }
    .wcpp-plant-title { margin: 0; font-size: 1.12rem; }
    .wcpp-plant-latin { margin: 0.15rem 0 0; font-style: italic; color: var(--text-muted); font-size: 0.88rem; }
    .wcpp-field { display: flex; flex-direction: column; gap: 0.25rem; margin-bottom: 0.6rem; font-size: 0.82rem; font-weight: 700; color: var(--text-muted); }
    .wcpp-field input, .wcpp-field textarea { width: 100%; padding: 0.5rem 0.65rem; border-radius: 9px; border: 1px solid var(--border-soft); background: var(--page-bg); color: var(--text-main); font: inherit; font-weight: 400; resize: vertical; }
    .wcpp-plant-card-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: space-between; align-items: center; margin-top: 0.35rem; }
    .wcpp-btn-primary, .wcpp-btn-secondary, .wcpp-btn-danger-ghost { display: inline-flex; align-items: center; justify-content: center; padding: 0.5rem 0.85rem; border-radius: 10px; font: inherit; font-weight: 700; font-size: 0.85rem; text-decoration: none; cursor: pointer; border: 1px solid transparent; }
    .wcpp-btn-primary { background: var(--hdr-primary); color: #fff; }
    .wcpp-btn-secondary { background: transparent; border-color: var(--border-soft); color: var(--text-main); }
    .wcpp-btn-danger-ghost { background: transparent; color: #b91c1c; border-color: rgba(185, 28, 28, 0.25); padding: 0.35rem 0.65rem; font-size: 0.8rem; }
    html.dark-mode .wcpp-btn-danger-ghost { color: #fca5a5; border-color: rgba(252, 165, 165, 0.3); }
    .wcpp-empty-state { background: var(--card-bg); border: 1px dashed var(--border-soft); border-radius: 16px; padding: 2.5rem 1.5rem; text-align: center; grid-column: 1 / -1; }
    .wcpp-empty-actions { display: flex; gap: 0.75rem; justify-content: center; margin-top: 1rem; flex-wrap: wrap; }
  </style>`;

  const body = `<main class="wcpp-dash-wrap">
    <div class="wcpp-dash-head">
      <div>
        <h1>My Saved Plants</h1>
        <p class="wcpp-dash-sub">Your cloud-synced plant list across Native Plants, Bios, and Garden Calendar.</p>
      </div>
      <nav class="wcpp-dash-nav" aria-label="Workspace navigation">
        <a class="wcpp-dash-pill active" href="/dashboard/plants">Saved Plants</a>
        <a class="wcpp-dash-pill" href="/dashboard/beds">Garden Beds</a>
        <a class="wcpp-dash-pill" href="/settings/billing">Billing</a>
      </nav>
    </div>

    <div class="wcpp-toolbar">
      <input type="search" id="wcppPlantsSearch" class="wcpp-search" placeholder="Search by name, Latin name, nickname, or notes..." aria-label="Search saved plants" />
      <div class="wcpp-filter-group" role="group" aria-label="Filter by category">
        <button type="button" class="wcpp-filter-btn active" data-cat="all">All</button>
        <button type="button" class="wcpp-filter-btn" data-cat="native">Native</button>
        <button type="button" class="wcpp-filter-btn" data-cat="garden">Garden</button>
      </div>
      <span class="wcpp-usage-tag" id="wcppPlantsUsage">${escapeHtml(usageLabel)}</span>
    </div>

    <section class="wcpp-plants-grid" id="wcppPlantsGrid">
      ${cardsHtml}
    </section>
  </main>
  <script>
  (function () {
    const searchInput = document.getElementById("wcppPlantsSearch");
    const grid = document.getElementById("wcppPlantsGrid");
    const filterBtns = Array.from(document.querySelectorAll(".wcpp-filter-btn"));
    let activeCat = "all";

    function applyFilter() {
      const q = (searchInput ? searchInput.value : "").trim().toLowerCase();
      const cards = grid ? Array.from(grid.querySelectorAll(".wcpp-plant-card")) : [];
      cards.forEach(function (card) {
        const cat = card.getAttribute("data-category") || "garden";
        const hay = card.getAttribute("data-search") || "";
        const catOk = activeCat === "all" || cat === activeCat;
        const qOk = !q || hay.indexOf(q) !== -1;
        card.style.display = catOk && qOk ? "" : "none";
      });
    }

    if (searchInput) searchInput.addEventListener("input", applyFilter);
    filterBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeCat = btn.getAttribute("data-cat") || "all";
        filterBtns.forEach(function (b) { b.classList.toggle("active", b === btn); });
        applyFilter();
      });
    });

    if (grid) {
      grid.addEventListener("submit", async function (ev) {
        const form = ev.target.closest(".wcpp-plant-edit-form");
        if (!form) return;
        ev.preventDefault();
        const id = form.getAttribute("data-id");
        const btn = form.querySelector('button[type="submit"]');
        const nickname = (form.elements.nickname && form.elements.nickname.value) || "";
        const notes = (form.elements.notes && form.elements.notes.value) || "";
        if (btn) { btn.disabled = true; btn.textContent = "Saving..."; }
        try {
          const res = await fetch("/api/saved-plants/" + encodeURIComponent(id), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nickname: nickname, notes: notes })
          });
          if (!res.ok) throw new Error("Save failed");
          if (window.WCPPToast) window.WCPPToast.show("Plant notes saved.", "success");
        } catch (err) {
          if (window.WCPPToast) window.WCPPToast.show("Could not save notes. Please try again.", "error");
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = "Save Notes"; }
        }
      });

      grid.addEventListener("click", async function (ev) {
        const btn = ev.target.closest('button[data-action="remove"]');
        if (!btn) return;
        const id = btn.getAttribute("data-id");
        const card = btn.closest(".wcpp-plant-card");
        btn.disabled = true;
        try {
          const res = await fetch("/api/saved-plants/" + encodeURIComponent(id), { method: "DELETE" });
          if (!res.ok) throw new Error("Delete failed");
          if (card) card.remove();
          if (window.WCPPToast) window.WCPPToast.show("Removed from saved plants.", "info");
        } catch (err) {
          btn.disabled = false;
          if (window.WCPPToast) window.WCPPToast.show("Could not remove plant.", "error");
        }
      });
    }
  })();
  </script>`;

  return renderLayout({
    title: "My Saved Plants",
    user,
    body,
    extraHead,
  });
}
