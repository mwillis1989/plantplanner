import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import type { SavedPlantApiItem } from "../routes/saved-plants";
import { escapeHtml, renderAccountShell, renderLayout } from "./layout";

export function renderDashboardPlantsPage(options: {
  user: AuthUser;
  entitlements: UserEntitlements;
  items: SavedPlantApiItem[];
}): string {
  const { user, entitlements, items } = options;
  const limit = entitlements.entitlements.maxSavedPlants;
  const roleLower = (user.role ?? "USER").toLowerCase();
  const isUnlimited =
    !Number.isFinite(limit) ||
    entitlements.effectivePlanId === "pro" ||
    entitlements.effectivePlanId === "lifetime" ||
    roleLower === "curator" ||
    roleLower === "admin";
  const usageLabel = isUnlimited
    ? `${items.length} saved · Unlimited saved`
    : `${items.length} / ${limit} saved (Free)`;

  const cardsHtml =
    items.length === 0
      ? `<div class="wcpp-empty-state" id="wcppPlantsEmpty">
           <h3>No saved plants yet</h3>
           <p>Explore the Native Plant Guide or Garden Calendar and click <strong>Save</strong> on any plant to build your personal list.</p>
           <div class="wcpp-empty-actions">
             <a class="wcpp-btn-primary" href="/plant-planner.html">Browse BC Native Plants</a>
             <a class="wcpp-btn-secondary" href="/calendar.html">Garden Calendar</a>
           </div>
         </div>`
      : items
          .map((item) => {
            const isNative = item.category === "native";
            const catLabel = isNative ? "Native Plant" : "Garden Crop";
            const catClass = isNative ? "badge-native" : "badge-garden";
            const queryKey = item.plantId || item.commonName;
            const profileUrl = isNative
              ? `/plant-planner.html?q=${encodeURIComponent(queryKey)}`
              : `/garden.html?p1=${encodeURIComponent(item.commonName)}`;
            const matrixUrl = `/plant-planner.html?mode=compare&p1=${encodeURIComponent(queryKey)}`;
            const calendarUrl = `/calendar.html?mygarden=1&q=${encodeURIComponent(item.commonName)}`;
            const biosUrl = `/bios.html?plant=${encodeURIComponent(item.commonName)}`;
            const greenhouseUrl = `/greenhouse.html?addCrop=${encodeURIComponent(item.commonName)}`;
            const designerUrl = `/garden.html?view=designer&plant=${encodeURIComponent(item.commonName)}`;
            const shopUrl = `/orders.html?plant=${encodeURIComponent(item.commonName)}`;
            const speciesUrl = item.plantId ? `/plants.html?plant=${encodeURIComponent(item.plantId)}` : "";
            return `<article class="wcpp-plant-card" data-id="${escapeHtml(item.id)}" data-plant-id="${escapeHtml(item.plantId)}" data-common-name="${escapeHtml(item.commonName)}" data-latin-name="${escapeHtml(item.latinName ?? "")}" data-category="${escapeHtml(item.category)}" data-search="${escapeHtml(`${item.commonName} ${item.latinName ?? ""} ${item.nickname ?? ""} ${item.notes ?? ""}`.toLowerCase())}">
              <div class="wcpp-plant-card-top">
                <div class="wcpp-plant-heading">
                  <span class="wcpp-badge ${catClass}">${catLabel}</span>
                  <h3 class="wcpp-plant-title">
                    <a class="wcpp-plant-title-link" href="${speciesUrl || profileUrl}" data-role="profile-link">
                      <span>${escapeHtml(item.commonName)}</span>
                      <span class="wcpp-plant-title-arrow" aria-hidden="true">↗</span>
                    </a>
                  </h3>
                  ${item.latinName ? `<p class="wcpp-plant-latin">${escapeHtml(item.latinName)}</p>` : ""}
                </div>
                <button type="button" class="wcpp-btn-danger-ghost" data-action="remove" data-id="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.commonName)}">Remove</button>
              </div>
              <div class="wcpp-plant-details" data-role="details" hidden></div>
              <div class="wcpp-plant-quicklinks" aria-label="Plant links">
                <a class="wcpp-quicklink" href="${speciesUrl || profileUrl}" data-role="profile-pill">${isNative ? "Plant Profile" : "Crop Guide"}</a>
                ${isNative ? `<a class="wcpp-quicklink" href="${matrixUrl}" data-role="matrix-pill">Compare</a>` : ""}
                <a class="wcpp-quicklink" href="${designerUrl}">Bed Designer</a>
                <a class="wcpp-quicklink" href="${greenhouseUrl}">Greenhouse</a>
                <a class="wcpp-quicklink" href="${calendarUrl}">Calendar</a>
                <a class="wcpp-quicklink" href="${biosUrl}">Bios</a>
                <a class="wcpp-quicklink" href="${shopUrl}">Plant Shop</a>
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
    .wcpp-plant-heading { min-width: 0; }
    .wcpp-plant-title { margin: 0; font-size: 1.12rem; }
    .wcpp-plant-title-link { display: inline-flex; align-items: baseline; gap: 0.3rem; color: var(--text-main); text-decoration: none; transition: color 0.15s ease; }
    .wcpp-plant-title-link:hover, .wcpp-plant-title-link:focus-visible { color: var(--hdr-primary); text-decoration: underline; text-underline-offset: 3px; }
    .wcpp-plant-title-arrow { font-size: 0.85em; opacity: 0.55; transition: transform 0.15s ease, opacity 0.15s ease; }
    .wcpp-plant-title-link:hover .wcpp-plant-title-arrow { opacity: 1; transform: translate(1px, -1px); }
    .wcpp-plant-latin { margin: 0.15rem 0 0; font-style: italic; color: var(--text-muted); font-size: 0.88rem; }
    .wcpp-plant-details { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.65rem 0.75rem; border-radius: 12px; background: var(--page-bg); border: 1px solid var(--border-soft); }
    .wcpp-plant-details[hidden] { display: none; }
    .wcpp-detail-chips { display: flex; flex-wrap: wrap; gap: 0.35rem; }
    .wcpp-detail-chip { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 600; background: var(--card-bg); border: 1px solid var(--border-soft); color: var(--text-main); line-height: 1.3; }
    .wcpp-plant-summary { margin: 0; font-size: 0.82rem; line-height: 1.45; color: var(--text-muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .wcpp-plant-quicklinks { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .wcpp-quicklink { display: inline-flex; align-items: center; padding: 0.28rem 0.62rem; border-radius: 8px; font-size: 0.78rem; font-weight: 700; text-decoration: none; color: var(--hdr-primary); background: rgba(22, 101, 52, 0.08); border: 1px solid rgba(22, 101, 52, 0.18); transition: background 0.15s ease; }
    .wcpp-quicklink:hover { background: rgba(22, 101, 52, 0.16); }
    html.dark-mode .wcpp-quicklink { color: #86efac; background: rgba(34, 197, 94, 0.12); border-color: rgba(34, 197, 94, 0.25); }
    html.dark-mode .wcpp-quicklink:hover { background: rgba(34, 197, 94, 0.22); }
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

  const content = `<div class="wcpp-dash-wrap" style="margin:0;padding:0;">
    <div class="wcpp-dash-head">
      <div>
        <h1>My Saved Plants</h1>
        <p class="wcpp-dash-sub">Your cloud-synced plant list across Native Plants, Bios, and Garden Calendar.</p>
      </div>
    </div>

    <div class="wcpp-toolbar">
      <input type="search" id="wcppPlantsSearch" class="wcpp-search" placeholder="Search by name, Latin name, nickname, or notes..." aria-label="Search saved plants" />
      <div class="wcpp-filter-group" role="group" aria-label="Filter by category">
        <button type="button" class="wcpp-filter-btn active" data-cat="all" aria-pressed="true">All</button>
        <button type="button" class="wcpp-filter-btn" data-cat="native" aria-pressed="false">BC Native Plants</button>
        <button type="button" class="wcpp-filter-btn" data-cat="garden" aria-pressed="false">Garden</button>
      </div>
      <span class="wcpp-usage-tag" id="wcppPlantsUsage">${escapeHtml(usageLabel)}</span>
    </div>

    <section class="wcpp-plants-grid" id="wcppPlantsGrid" aria-label="Saved plants list">
      ${cardsHtml}
    </section>
  </div>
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
        filterBtns.forEach(function (b) {
          const on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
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

      function norm(s) {
        return String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      }

      function addChip(container, text) {
        if (!text) return;
        const span = document.createElement("span");
        span.className = "wcpp-detail-chip";
        span.textContent = text;
        container.appendChild(span);
      }

      function renderDetails(card, chips, summary) {
        const box = card.querySelector('[data-role="details"]');
        if (!box || (!chips.length && !summary)) return;
        box.textContent = "";
        if (chips.length) {
          const row = document.createElement("div");
          row.className = "wcpp-detail-chips";
          chips.forEach(function (c) { addChip(row, c); });
          box.appendChild(row);
        }
        if (summary) {
          const p = document.createElement("p");
          p.className = "wcpp-plant-summary";
          p.textContent = summary;
          box.appendChild(p);
        }
        box.hidden = false;
      }

      (async function hydratePlantDetails() {
        const cards = Array.from(grid.querySelectorAll(".wcpp-plant-card"));
        if (!cards.length) return;
        const hasNative = cards.some(function (c) { return c.getAttribute("data-category") === "native"; });
        const hasGarden = cards.some(function (c) { return c.getAttribute("data-category") !== "native"; });

        const [nativeData, gardenData] = await Promise.all([
          hasNative ? fetch("/data/plants_bc_native.json").then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }) : Promise.resolve([]),
          hasGarden ? fetch("/data/bed_simulator_crops.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }) : Promise.resolve(null)
        ]);

        const nativeList = Array.isArray(nativeData) ? nativeData : [];
        const cropList = gardenData && Array.isArray(gardenData.crops) ? gardenData.crops : [];

        cards.forEach(function (card) {
          const cat = card.getAttribute("data-category");
          const plantId = (card.getAttribute("data-plant-id") || "").toLowerCase();
          const commonNorm = norm(card.getAttribute("data-common-name"));
          const latinNorm = norm(card.getAttribute("data-latin-name"));

          if (cat === "native" && nativeList.length) {
            const match = nativeList.find(function (p) {
              const slug = String(p.URL_Slug || "").toLowerCase();
              return (
                (plantId && slug === plantId) ||
                (latinNorm && norm(p.Latin_Name) === latinNorm) ||
                (commonNorm && norm(p.Common_Name_Primary) === commonNorm)
              );
            });
            if (match) {
              if (match.URL_Slug) {
                const profileHref = "/plant-planner.html?q=" + encodeURIComponent(match.URL_Slug);
                const matrixHref = "/plant-planner.html?mode=compare&p1=" + encodeURIComponent(match.URL_Slug);
                const titleLink = card.querySelector('[data-role="profile-link"]');
                const profilePill = card.querySelector('[data-role="profile-pill"]');
                const matrixPill = card.querySelector('[data-role="matrix-pill"]');
                if (titleLink) titleLink.setAttribute("href", profileHref);
                if (profilePill) profilePill.setAttribute("href", profileHref);
                if (matrixPill) matrixPill.setAttribute("href", matrixHref);
              }
              const chips = [];
              if (match.Light_Tags) chips.push("Sun: " + String(match.Light_Tags).replace(/;\s*/g, " · "));
              if (match.Moisture_Tags) chips.push("Moisture: " + String(match.Moisture_Tags).replace(/;\s*/g, " · "));
              if (match.Bloom_Months) {
                const months = String(match.Bloom_Months).split(/;\s*/).filter(Boolean);
                chips.push("Bloom: " + (months.length > 2 ? months[0] + "–" + months[months.length - 1] : months.join(" · ")));
              }
              if (match.Height_Display) chips.push("Height: " + match.Height_Display);
              if (match.Canadian_Hardiness_Zone) chips.push(match.Canadian_Hardiness_Zone);
              renderDetails(card, chips, match.Summary_Public || "");
            }
          } else if (cat !== "native" && cropList.length) {
            const match = cropList.find(function (c) {
              return (
                (commonNorm && norm(c.name) === commonNorm) ||
                (latinNorm && norm(c.latin) === latinNorm)
              );
            });
            if (match) {
              const chips = [];
              if (match.category) chips.push("🌱 " + match.category);
              if (match.dtmDays) chips.push("⏱ " + match.dtmDays + "d DTM");
              if (match.method) chips.push(match.method);
              if (match.inRowCm) chips.push("↔ " + match.inRowCm + " cm");
              if (match.frostTolerance) chips.push("❄ " + String(match.frostTolerance).replace(/_/g, " "));
              const parts = [];
              if (match.family) parts.push("Family: " + match.family);
              if (match.nutrientDemand) parts.push(match.nutrientDemand + " feeder");
              if (match.rotationYears) parts.push(match.rotationYears + "-yr rotation");
              renderDetails(card, chips, parts.join(" · "));
            }
          }
        });
      })();
    }
  })();
  </script>`;

  return renderLayout({
    title: "My Saved Plants",
    user,
    body: renderAccountShell({ user, activeNav: "plants", content }),
    extraHead,
  });
}
