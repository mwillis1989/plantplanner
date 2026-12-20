import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import type { GardenBedApiItem } from "../routes/garden-beds";
import type { SavedPlantApiItem } from "../routes/saved-plants";
import type { GreenhouseProjectSummary } from "./dashboard-greenhouses";
import { escapeHtml, renderAccountShell, renderLayout } from "./layout";

function formatLimit(used: number, max: number): string {
  return Number.isFinite(max) ? `${used} / ${max}` : `${used} / Unlimited`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-CA", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function renderDashboardPage(options: {
  user: AuthUser;
  entitlements: UserEntitlements;
  usage: { savedPlants: number; savedGardenBeds: number; savedGreenhouses?: number };
  recentBeds: GardenBedApiItem[];
  recentGreenhouses?: GreenhouseProjectSummary[];
  recentPlants: SavedPlantApiItem[];
}): string {
  const {
    user,
    entitlements,
    usage,
    recentBeds,
    recentGreenhouses = [],
    recentPlants,
  } = options;
  const savedGreenhousesCount = usage.savedGreenhouses ?? recentGreenhouses.length;
  const planHref = entitlements.isPro ? "/settings/billing" : "/pricing";
  const planLabel = entitlements.isPro ? "Pro Plan" : "Free Plan";
  const newsletterLabel = user.newsletterOptIn
    ? "Newsletter: Subscribed"
    : "Newsletter: Not subscribed";

  const bedCards =
    recentBeds.length === 0
      ? `<div style="padding:1.5rem;border:1px dashed var(--border-soft);border-radius:12px;text-align:center;color:var(--text-muted);">
          <p style="margin:0 0 0.75rem;">You haven't saved any garden bed designs yet.</p>
          <a href="/garden.html" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.55rem 1rem;">Create Your First Bed</a>
        </div>`
      : `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:0.9rem;">
          ${recentBeds
            .map(
              (bed) => `
            <a href="/garden.html?bedId=${encodeURIComponent(bed.id)}" style="display:block;text-decoration:none;color:inherit;padding:1rem;border-radius:12px;border:1px solid var(--border-soft);background:var(--page-bg);">
              <div style="font-weight:800;font-size:1rem;margin-bottom:0.25rem;">${escapeHtml(bed.name)}</div>
              <div style="font-size:0.85rem;color:var(--text-muted);margin-bottom:0.4rem;">${bed.width} &times; ${bed.length} ${escapeHtml(bed.unit)}</div>
              <div style="font-size:0.78rem;color:var(--text-muted);">Updated ${escapeHtml(formatDate(bed.updatedAt))}</div>
            </a>`,
            )
            .join("")}
        </div>`;

  const greenhouseCards =
    recentGreenhouses.length === 0
      ? `<div style="padding:1.5rem;border:1px dashed var(--border-soft);border-radius:12px;text-align:center;color:var(--text-muted);">
          <p style="margin:0 0 0.75rem;">You haven't saved any greenhouse designs yet.</p>
          <a href="/greenhouse.html" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.55rem 1rem;">Open Greenhouse Studio</a>
        </div>`
      : `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:0.9rem;">
          ${recentGreenhouses
            .map(
              (gh) => `
            <a href="/greenhouse.html?project=${encodeURIComponent(gh.id)}" style="display:block;text-decoration:none;color:inherit;padding:1rem;border-radius:12px;border:1px solid var(--border-soft);background:var(--page-bg);">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:0.4rem;margin-bottom:0.25rem;">
                <span style="font-weight:800;font-size:1rem;">${escapeHtml(gh.name)}</span>
                ${gh.isPublic && gh.shareSlug ? `<span style="font-size:0.7rem;font-weight:800;padding:0.12rem 0.45rem;border-radius:999px;background:rgba(15,118,110,0.14);color:var(--hdr-secondary);">Shared</span>` : ""}
              </div>
              <div style="font-size:0.85rem;color:var(--text-muted);margin-bottom:0.4rem;">${escapeHtml(gh.dimensionsLabel)} &middot; ${escapeHtml(gh.structureLabel)}</div>
              <div style="font-size:0.78rem;color:var(--text-muted);">Updated ${escapeHtml(formatDate(new Date(gh.updatedAt * 1000).toISOString()))}</div>
            </a>`,
            )
            .join("")}
        </div>`;

  const plantCards =
    recentPlants.length === 0
      ? `<div style="padding:1.5rem;border:1px dashed var(--border-soft);border-radius:12px;text-align:center;color:var(--text-muted);">
          <p style="margin:0 0 0.75rem;">No saved plants yet. Tap the heart on any plant in the catalog.</p>
          <a href="/plant-planner.html" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.55rem 1rem;">Browse Plants</a>
        </div>`
      : `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:0.9rem;">
          ${recentPlants
            .map(
              (plant) => `
            <div style="padding:0.95rem;border-radius:12px;border:1px solid var(--border-soft);background:var(--page-bg);">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;margin-bottom:0.2rem;">
                <span style="font-weight:800;font-size:0.95rem;">${escapeHtml(plant.commonName)}</span>
                <span style="font-size:0.72rem;font-weight:700;padding:0.15rem 0.5rem;border-radius:999px;background:rgba(15,118,110,0.12);color:var(--hdr-secondary);text-transform:capitalize;">${escapeHtml(plant.category)}</span>
              </div>
              ${plant.latinName ? `<div style="font-size:0.82rem;font-style:italic;color:var(--text-muted);">${escapeHtml(plant.latinName)}</div>` : ""}
              ${plant.nickname ? `<div style="font-size:0.8rem;color:var(--text-muted);margin-top:0.35rem;">"${escapeHtml(plant.nickname)}"</div>` : ""}
            </div>`,
            )
            .join("")}
        </div>`;

  const content = `
      <section class="wcpp-card" style="max-width:none;padding:1.5rem;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;">
          <div>
            <h1 style="margin:0;font-size:1.55rem;font-weight:800;">Welcome back, ${escapeHtml(user.firstName)}</h1>
            <p style="margin:0.25rem 0 0;color:var(--text-muted);font-size:0.92rem;">Your West Coast garden workspace and saved collections.</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;">
            <a href="${planHref}" style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.4rem 0.85rem;border-radius:999px;font-size:0.82rem;font-weight:800;text-decoration:none;background:${entitlements.isPro ? "rgba(22,101,52,0.16)" : "rgba(15,118,110,0.12)"};color:${entitlements.isPro ? "var(--hdr-primary)" : "var(--hdr-secondary)"};border:1px solid rgba(22,101,52,0.25);">
              ${planLabel}
            </a>
            <a href="/settings" style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.4rem 0.85rem;border-radius:999px;font-size:0.82rem;font-weight:700;text-decoration:none;background:var(--page-bg);color:var(--text-muted);border:1px solid var(--border-soft);">
              ${newsletterLabel}
            </a>
          </div>
        </div>
      </section>

      <section class="wcpp-card" style="max-width:none;padding:1.5rem;" aria-labelledby="bedsHeading">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:1rem;">
          <div>
            <h2 id="bedsHeading" style="margin:0;font-size:1.2rem;font-weight:800;">Garden Bed Designs</h2>
            <p style="margin:0.2rem 0 0;font-size:0.85rem;color:var(--text-muted);">Usage: <strong>${escapeHtml(formatLimit(usage.savedGardenBeds, entitlements.entitlements.maxSavedGardenBeds))}</strong></p>
          </div>
          <div style="display:flex;gap:0.5rem;align-items:center;">
            <a href="/dashboard/beds" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.5rem 0.9rem;font-size:0.86rem;">View All</a>
            <a href="/garden.html" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.5rem 0.95rem;font-size:0.86rem;">Create New Bed</a>
          </div>
        </div>
        ${bedCards}
      </section>

      <section class="wcpp-card" style="max-width:none;padding:1.5rem;" aria-labelledby="greenhousesHeading">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:1rem;">
          <div>
            <h2 id="greenhousesHeading" style="margin:0;font-size:1.2rem;font-weight:800;">Greenhouse Studio Projects</h2>
            <p style="margin:0.2rem 0 0;font-size:0.85rem;color:var(--text-muted);">Saved: <strong>${savedGreenhousesCount}</strong> &middot; <a href="/profile#myToolsHeading" style="color:var(--hdr-primary);text-decoration:none;font-weight:700;">My Tools &amp; Gear</a></p>
          </div>
          <div style="display:flex;gap:0.5rem;align-items:center;">
            <a href="/dashboard/greenhouses" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.5rem 0.9rem;font-size:0.86rem;">View All</a>
            <a href="/greenhouse.html" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.5rem 0.95rem;font-size:0.86rem;">Open Studio</a>
          </div>
        </div>
        ${greenhouseCards}
      </section>

      <section class="wcpp-card" style="max-width:none;padding:1.5rem;" aria-labelledby="plantsHeading">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:1rem;">
          <div>
            <h2 id="plantsHeading" style="margin:0;font-size:1.2rem;font-weight:800;">Saved Plants</h2>
            <p style="margin:0.2rem 0 0;font-size:0.85rem;color:var(--text-muted);">Usage: <strong>${escapeHtml(formatLimit(usage.savedPlants, entitlements.entitlements.maxSavedPlants))}</strong></p>
          </div>
          <div style="display:flex;gap:0.5rem;align-items:center;">
            <a href="/dashboard/plants" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.5rem 0.9rem;font-size:0.86rem;">View All</a>
            <a href="/plant-planner.html" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.5rem 0.95rem;font-size:0.86rem;">Browse Plants</a>
          </div>
        </div>
        ${plantCards}
      </section>
  `;

  return renderLayout({
    title: "Dashboard",
    user,
    body: renderAccountShell({ user, activeNav: "dashboard", content }),
  });
}
