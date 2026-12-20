import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import { escapeHtml, renderAccountShell, renderLayout } from "./layout";

const AVATAR_PALETTE = [
  "#166534",
  "#0f766e",
  "#1b4332",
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

  <section class="wcpp-card" style="max-width:none;padding:1.25rem 1.5rem;margin-bottom:1.25rem;background:linear-gradient(135deg,rgba(22,101,52,0.09) 0%,rgba(15,118,110,0.07) 100%);border-color:rgba(22,101,52,0.28);" aria-label="Refer a friend">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
      <div style="display:flex;align-items:center;gap:0.8rem;min-width:0;">
        <span style="width:38px;height:38px;border-radius:11px;background:#1b4332;color:#ecfdf5;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;" aria-hidden="true">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 12 20 22 4 22 4 12"></polyline><rect x="2" y="7" width="20" height="5"></rect><line x1="12" y1="22" x2="12" y2="7"></line><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"></path><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"></path></svg>
        </span>
        <div>
          <h2 style="margin:0;font-size:1.05rem;font-weight:800;line-height:1.25;">Refer a Friend — Earn $3 CAD Credit</h2>
          <p style="margin:0.2rem 0 0;font-size:0.84rem;color:var(--text-muted);line-height:1.45;">Share your personal invite link. Stack 2 paid referrals for a free month of Plant Project Pro, or bank credits toward annual renewal.</p>
        </div>
      </div>
      <a href="/settings/billing#referrals" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.6rem 1.1rem;font-size:0.86rem;white-space:nowrap;">Get Your Referral Link &rarr;</a>
    </div>
  </section>

  <section class="wcpp-card" style="max-width:none;padding:1.5rem;margin-bottom:1.25rem;" aria-labelledby="myToolsHeading">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;margin-bottom:1rem;">
      <div>
        <h2 id="myToolsHeading" style="margin:0;font-size:1.15rem;font-weight:800;letter-spacing:-0.01em;">My Tools &amp; Gear</h2>
        <p style="margin:0.2rem 0 0;font-size:0.84rem;color:var(--text-muted);">Organize your greenhouse hardware &amp; garden tools with custom specs — synced directly with your planners.</p>
      </div>
      <span id="wcppToolsCount" style="font-size:0.78rem;font-weight:700;padding:0.25rem 0.7rem;border-radius:999px;background:rgba(22,101,52,0.14);color:var(--hdr-primary);border:1px solid rgba(22,101,52,0.28);">0 items</span>
    </div>

    <form id="wcppToolForm" style="display:flex;flex-direction:column;gap:0.75rem;margin-bottom:1.1rem;padding:1rem;border-radius:14px;border:1px solid var(--border-soft);background:var(--page-bg);">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:0.65rem;">
        <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.75rem;font-weight:700;color:var(--text-muted);">
          <span>1. Category</span>
          <select id="wcppToolCat" style="padding:0.55rem 0.75rem;border:1px solid var(--border-soft);border-radius:9px;font-size:0.86rem;background:var(--card-bg);color:var(--text-main);">
            <option value="lighting">Lighting</option>
            <option value="heating">Heating &amp; Propagation</option>
            <option value="ventilation">Ventilation &amp; Cooling</option>
            <option value="irrigation">Irrigation &amp; Fertigation</option>
            <option value="trays">Propagation Trays &amp; Plugs</option>
            <option value="pots">Pots &amp; Containers</option>
            <option value="benches">Benches &amp; Structures</option>
            <option value="handtools">Hand Tools &amp; Soil Gear</option>
            <option value="sensors">Monitoring &amp; Sensors</option>
          </select>
        </label>
        <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.75rem;font-weight:700;color:var(--text-muted);">
          <span>2. Equipment / Tool Type</span>
          <select id="wcppToolSub" style="padding:0.55rem 0.75rem;border:1px solid var(--border-soft);border-radius:9px;font-size:0.86rem;background:var(--card-bg);color:var(--text-main);"></select>
        </label>
        <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.75rem;font-weight:700;color:var(--text-muted);">
          <span>3. Custom Name / Model</span>
          <input type="text" id="wcppToolName" required placeholder="e.g. Spider Farmer SE7000" style="padding:0.55rem 0.75rem;border:1px solid var(--border-soft);border-radius:9px;font-size:0.86rem;background:var(--card-bg);color:var(--text-main);" />
        </label>
      </div>

      <div id="wcppToolSpecsRow" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:0.65rem;align-items:end;"></div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;padding-top:0.25rem;border-top:1px solid var(--border-soft);">
        <label style="display:inline-flex;align-items:center;gap:0.45rem;font-size:0.8rem;font-weight:600;color:var(--text-muted);">
          <span>Qty</span>
          <input type="number" id="wcppToolQty" min="1" max="999" value="1" style="width:68px;padding:0.45rem 0.6rem;border:1px solid var(--border-soft);border-radius:8px;font-size:0.85rem;background:var(--card-bg);color:var(--text-main);" />
        </label>
        <button type="submit" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.55rem 1.15rem;font-size:0.86rem;">+ Save to My Gear</button>
      </div>
    </form>

    <div id="wcppToolsFilterBar" style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.85rem;"></div>
    <div id="wcppToolsList" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:0.75rem;"></div>
  </section>

  <script>
    (function () {
      var KEY = "wcpp_user_tools_v1";
      var CATALOG = {
        lighting: {
          label: "Lighting",
          types: [
            { id: "toplight", label: "Toplight LED Fixture", ghType: "toplight", scope: "greenhouse" },
            { id: "interplant", label: "Interplant / Canopy LED Bar", ghType: "interplant", scope: "greenhouse" },
            { id: "clone-light", label: "Propagation / T5 / Clone Light", ghType: "toplight", scope: "greenhouse" },
            { id: "hps-cmh", label: "HPS / CMH Fixture", ghType: "toplight", scope: "greenhouse" },
            { id: "custom-light", label: "Custom Lighting...", ghType: "toplight", scope: "greenhouse" }
          ],
          fields: [
            { key: "watts", label: "Power (W)", type: "number", placeholder: "650" },
            { key: "efficacy", label: "Efficacy (µmol/J)", type: "number", placeholder: "2.9", step: "0.1" },
            { key: "notes", label: "Spectrum / Notes", type: "text", placeholder: "Full spectrum, dimmable" }
          ]
        },
        heating: {
          label: "Heating & Propagation",
          types: [
            { id: "unit-heater", label: "Unit Heater (Gas / Electric)", ghType: "heater", scope: "greenhouse" },
            { id: "heat-mat", label: "Propagation Heat Mat", ghType: "none", scope: "both" },
            { id: "thermostat", label: "Thermostat / Temp Controller", ghType: "none", scope: "greenhouse" },
            { id: "custom-heat", label: "Custom Heating...", ghType: "none", scope: "both" }
          ],
          fields: [
            { key: "kw", label: "Output (kW or W)", type: "text", placeholder: "30 kW / 105 W" },
            { key: "notes", label: "Coverage / Notes", type: "text", placeholder: "20x48 in, digital probe" }
          ]
        },
        ventilation: {
          label: "Ventilation & Cooling",
          types: [
            { id: "haf", label: "HAF Circulation Fan", ghType: "haf", scope: "greenhouse" },
            { id: "exhaust", label: "Exhaust Fan", ghType: "exhaust", scope: "greenhouse" },
            { id: "roofvent", label: "Roof Ridge Vent", ghType: "roofvent", scope: "greenhouse" },
            { id: "rollup", label: "Sidewall Roll-Up Vent", ghType: "rollup", scope: "greenhouse" },
            { id: "louver", label: "Motorized Intake Louver", ghType: "louver", scope: "greenhouse" },
            { id: "wetpad", label: "Evaporative Wet Pad", ghType: "wetpad", scope: "greenhouse" },
            { id: "custom-vent", label: "Custom Vent / Fan...", ghType: "none", scope: "greenhouse" }
          ],
          fields: [
            { key: "cfm", label: "Airflow (CFM) / Size", type: "text", placeholder: "1800 CFM or 6 m" },
            { key: "notes", label: "Control / Notes", type: "text", placeholder: "Variable speed, motorized" }
          ]
        },
        irrigation: {
          label: "Irrigation & Fertigation",
          types: [
            { id: "drip", label: "Drip Header / Manifold", ghType: "drip", scope: "both" },
            { id: "injector", label: "Fertigation Injector (Dosatron / Venturi)", ghType: "none", scope: "greenhouse" },
            { id: "bucket", label: "Mixing Bucket / Gravity Barrel", ghType: "none", scope: "both" },
            { id: "hose", label: "Watering Wand / Hose / Sprinkler", ghType: "none", scope: "garden" },
            { id: "custom-irrig", label: "Custom Irrigation...", ghType: "none", scope: "both" }
          ],
          fields: [
            { key: "flow", label: "Flow / Capacity", type: "text", placeholder: "2 L/h or 200 L" },
            { key: "notes", label: "Ratio / Notes", type: "text", placeholder: "1:100, 4 zones" }
          ]
        },
        trays: {
          label: "Propagation Trays & Plugs",
          types: [
            { id: "1020-flat", label: "1020 Open Flat (Solid / Mesh)", ghType: "none", scope: "both" },
            { id: "plug-50", label: "50-Cell Plug Tray", ghType: "none", scope: "both" },
            { id: "plug-72", label: "72-Cell Plug Tray", ghType: "none", scope: "both" },
            { id: "plug-128", label: "128-Cell Plug Tray", ghType: "none", scope: "both" },
            { id: "plug-288", label: "288-Cell Plug Tray", ghType: "none", scope: "greenhouse" },
            { id: "dome", label: "Humidity Dome / Propagation Lid", ghType: "none", scope: "both" },
            { id: "plugs-media", label: "Rockwool / Ellepot / Peat Plugs", ghType: "none", scope: "both" },
            { id: "custom-tray", label: "Custom Tray / Insert...", ghType: "none", scope: "both" }
          ],
          fields: [
            { key: "cells", label: "Cell Count / Depth", type: "text", placeholder: "72-cell, 2.25 in deep" },
            { key: "footprint", label: "Tray Footprint", type: "text", placeholder: "10x20 in (28x54 cm)" },
            { key: "notes", label: "Brand / Notes", type: "text", placeholder: "Heavy-duty reusable" }
          ]
        },
        pots: {
          label: "Pots & Containers",
          types: [
            { id: "pot-4in", label: "4-in Square / Round Nursery Pot", ghType: "none", scope: "both" },
            { id: "pot-6in", label: "6-in Azalea / Standard Pot", ghType: "none", scope: "both" },
            { id: "pot-1gal", label: "1 Gallon Trade Pot", ghType: "none", scope: "both" },
            { id: "pot-3-5gal", label: "3–5 Gallon Nursery Container", ghType: "none", scope: "both" },
            { id: "grow-bag", label: "Fabric Grow Bag / Air-Pot", ghType: "none", scope: "both" },
            { id: "hanging-basket", label: "Hanging Basket (10 / 12 / 14-in)", ghType: "none", scope: "greenhouse" },
            { id: "slab-block", label: "Coco / Rockwool Slab or Block", ghType: "none", scope: "greenhouse" },
            { id: "custom-pot", label: "Custom Pot / Container...", ghType: "none", scope: "both" }
          ],
          fields: [
            { key: "size", label: "Diameter / Volume", type: "text", placeholder: "6 in / 1.8 L" },
            { key: "material", label: "Shape / Material", type: "text", placeholder: "Square thermoform, fabric" },
            { key: "notes", label: "Notes", type: "text", placeholder: "Fits 18 per 1020 flat" }
          ]
        },
        benches: {
          label: "Benches & Structures",
          types: [
            { id: "rolling-bench", label: "Rolling Ebb-and-Flow Bench", ghType: "none", scope: "greenhouse" },
            { id: "fixed-bench", label: "Fixed Expanded-Metal Bench", ghType: "none", scope: "greenhouse" },
            { id: "gutter", label: "Gutter / Hydroponic Channel", ghType: "none", scope: "greenhouse" },
            { id: "worktable", label: "Potting / Worktable", ghType: "worktable", scope: "greenhouse" },
            { id: "coldframe", label: "Cold Frame / Cloche / Low Tunnel", ghType: "none", scope: "garden" },
            { id: "raised-bed", label: "Raised Garden Bed", ghType: "none", scope: "garden" },
            { id: "custom-struct", label: "Custom Bench / Structure...", ghType: "none", scope: "both" }
          ],
          fields: [
            { key: "size", label: "Dimensions (L × W)", type: "text", placeholder: "2.4 m x 1.2 m" },
            { key: "notes", label: "Material / Notes", type: "text", placeholder: "Galvanized aluminum, cedar" }
          ]
        },
        handtools: {
          label: "Hand Tools & Soil Gear",
          types: [
            { id: "shovel", label: "Shovel / Spade / Broadfork", ghType: "none", scope: "garden" },
            { id: "pruners", label: "Pruners / Shears / Trowel", ghType: "none", scope: "both" },
            { id: "cart", label: "Wheelbarrow / Soil Cart", ghType: "none", scope: "garden" },
            { id: "custom-hand", label: "Custom Hand Tool...", ghType: "none", scope: "garden" }
          ],
          fields: [
            { key: "brand", label: "Brand / Material", type: "text", placeholder: "Felco #2, steel" },
            { key: "notes", label: "Notes", type: "text", placeholder: "For bed prep & pruning" }
          ]
        },
        sensors: {
          label: "Monitoring & Sensors",
          types: [
            { id: "vpd", label: "VPD / Temp / RH Sensor", ghType: "none", scope: "greenhouse" },
            { id: "ecph", label: "EC / pH Meter", ghType: "none", scope: "both" },
            { id: "par", label: "PAR / PPFD Light Meter", ghType: "none", scope: "greenhouse" },
            { id: "custom-sensor", label: "Custom Sensor...", ghType: "none", scope: "both" }
          ],
          fields: [
            { key: "brand", label: "Brand / Model", type: "text", placeholder: "Bluelab, Apogee, Pulse" },
            { key: "notes", label: "Notes", type: "text", placeholder: "Wi-Fi alerts" }
          ]
        }
      };

      var activeFilter = "all";
      function loadTools() {
        try {
          var raw = localStorage.getItem(KEY);
          var arr = raw ? JSON.parse(raw) : [];
          return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
      }
      function saveTools(arr) {
        try { localStorage.setItem(KEY, JSON.stringify(arr)); } catch (e) {}
      }
      function esc(s) {
        return String(s || "").replace(/[&<>"']/g, function (c) {
          return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
        });
      }

      function renderSubAndFields() {
        var catKey = (document.getElementById("wcppToolCat") || {}).value || "lighting";
        var cat = CATALOG[catKey] || CATALOG.lighting;
        var subEl = document.getElementById("wcppToolSub");
        if (subEl) {
          subEl.innerHTML = cat.types.map(function (t) {
            return '<option value="' + esc(t.id) + '">' + esc(t.label) + '</option>';
          }).join("");
        }
        var row = document.getElementById("wcppToolSpecsRow");
        if (row) {
          row.innerHTML = cat.fields.map(function (f) {
            return '<label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.75rem;font-weight:700;color:var(--text-muted);">' +
              '<span>' + esc(f.label) + '</span>' +
              '<input type="' + esc(f.type || "text") + '"' + (f.step ? ' step="' + esc(f.step) + '"' : '') + ' data-spec-key="' + esc(f.key) + '" placeholder="' + esc(f.placeholder || "") + '" style="padding:0.5rem 0.7rem;border:1px solid var(--border-soft);border-radius:8px;font-size:0.84rem;background:var(--card-bg);color:var(--text-main);" />' +
            '</label>';
          }).join("");
        }
      }

      function render() {
        var all = loadTools();
        var countEl = document.getElementById("wcppToolsCount");
        if (countEl) countEl.textContent = all.length + (all.length === 1 ? " item" : " items");

        var filterBar = document.getElementById("wcppToolsFilterBar");
        if (filterBar) {
          var cats = [{ k: "all", l: "All (" + all.length + ")" }];
          Object.keys(CATALOG).forEach(function (k) {
            var n = all.filter(function (t) { return (t.catKey || "") === k; }).length;
            if (n > 0) cats.push({ k: k, l: CATALOG[k].label + " (" + n + ")" });
          });
          filterBar.innerHTML = cats.length > 1 ? cats.map(function (c) {
            var on = activeFilter === c.k;
            return '<button type="button" data-filter-cat="' + esc(c.k) + '" aria-pressed="' + (on ? 'true' : 'false') + '" style="padding:4px 10px;border-radius:999px;font-size:0.75rem;font-weight:700;cursor:pointer;border:1px solid ' + (on ? '#166534' : 'var(--border-soft)') + ';background:' + (on ? '#166534' : 'var(--card-bg)') + ';color:' + (on ? '#fff' : 'var(--text-muted)') + ';">' + esc(c.l) + '</button>';
          }).join("") : "";
        }

        var list = activeFilter === "all" ? all : all.filter(function (t) { return (t.catKey || "") === activeFilter; });
        var wrap = document.getElementById("wcppToolsList");
        if (!wrap) return;
        if (!list.length) {
          wrap.innerHTML = '<div style="grid-column:1/-1;padding:1.1rem;text-align:center;font-size:0.86rem;color:var(--text-muted);border:1px dashed var(--border-soft);border-radius:12px;">No gear saved here yet. Pick a category &amp; equipment type above to add your first item.</div>';
          return;
        }
        wrap.innerHTML = list.map(function (t) {
          var scope = t.scope || "both";
          var canPlaceGh = !!(t.ghType && t.ghType !== "none");
          var links = "";
          if (canPlaceGh) {
            links += '<a href="/greenhouse.html?placeTool=' + encodeURIComponent(t.id) + '" style="font-size:0.75rem;font-weight:700;padding:4px 9px;border-radius:7px;background:#166534;color:#fff;text-decoration:none;">Place in Greenhouse</a>';
          } else if (scope === "greenhouse" || scope === "both") {
            links += '<a href="/greenhouse.html" style="font-size:0.75rem;font-weight:700;padding:4px 9px;border-radius:7px;background:rgba(22,101,52,0.14);color:var(--hdr-primary);text-decoration:none;border:1px solid rgba(22,101,52,0.28);">Greenhouse</a>';
          }
          if (scope === "garden" || scope === "both") {
            links += '<a href="/garden.html?tool=' + encodeURIComponent(t.id) + '" style="font-size:0.75rem;font-weight:700;padding:4px 9px;border-radius:7px;background:var(--page-bg);color:var(--text-main);text-decoration:none;border:1px solid var(--border-soft);">Garden Planner</a>';
          }
          return '<div style="padding:0.9rem;border-radius:12px;border:1px solid var(--border-soft);background:var(--card-bg);display:flex;flex-direction:column;gap:0.5rem;">' +
            '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:0.5rem;">' +
              '<div><div style="font-weight:800;font-size:0.92rem;color:var(--text-main);">' + esc(t.name) + (t.qty > 1 ? ' <span style="color:var(--text-muted);font-weight:600;">×' + t.qty + '</span>' : '') + '</div>' +
              '<div style="font-size:0.74rem;color:var(--hdr-primary);font-weight:700;margin-top:2px;">' + esc(t.typeLabel || t.category) + '</div></div>' +
              '<button type="button" data-del-tool="' + esc(t.id) + '" aria-label="Remove tool" style="border:0;background:transparent;color:#ef4444;cursor:pointer;font-size:0.76rem;font-weight:700;padding:2px 6px;">Remove</button>' +
            '</div>' +
            (t.specs ? '<div style="font-size:0.78rem;color:var(--text-muted);background:var(--page-bg);padding:5px 8px;border-radius:7px;">' + esc(t.specs) + '</div>' : '') +
            '<div style="display:flex;gap:0.45rem;flex-wrap:wrap;margin-top:auto;padding-top:0.2rem;">' + links + '</div>' +
          '</div>';
        }).join("");
      }

      var catSel = document.getElementById("wcppToolCat");
      if (catSel) catSel.addEventListener("change", renderSubAndFields);
      renderSubAndFields();

      var form = document.getElementById("wcppToolForm");
      if (form) {
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var catKey = (document.getElementById("wcppToolCat") || {}).value || "lighting";
          var subVal = (document.getElementById("wcppToolSub") || {}).value || "";
          var nameEl = document.getElementById("wcppToolName");
          var qtyEl = document.getElementById("wcppToolQty");
          var name = (nameEl && nameEl.value || "").trim();
          if (!name) return;
          var cat = CATALOG[catKey] || CATALOG.lighting;
          var typeObj = cat.types.find(function (t) { return t.id === subVal; }) || cat.types[0];
          var specParts = [];
          var customSpecs = {};
          form.querySelectorAll("[data-spec-key]").forEach(function (inp) {
            var k = inp.getAttribute("data-spec-key");
            var v = String(inp.value || "").trim();
            if (v) {
              customSpecs[k] = v;
              specParts.push(k === "watts" ? (v + "W") : (k === "efficacy" ? (v + " µmol/J") : v));
            }
          });
          var list = loadTools();
          list.unshift({
            id: "tool-" + Date.now().toString(36),
            name: name,
            catKey: catKey,
            category: cat.label,
            typeLabel: typeObj.label,
            scope: typeObj.scope,
            ghType: typeObj.ghType,
            specs: specParts.join(" · "),
            customSpecs: customSpecs,
            qty: Math.max(1, parseInt(qtyEl && qtyEl.value, 10) || 1)
          });
          saveTools(list);
          if (nameEl) nameEl.value = "";
          if (qtyEl) qtyEl.value = "1";
          renderSubAndFields();
          render();
        });
      }
      var filterBarEl = document.getElementById("wcppToolsFilterBar");
      if (filterBarEl) {
        filterBarEl.addEventListener("click", function (e) {
          var btn = e.target.closest ? e.target.closest("[data-filter-cat]") : null;
          if (!btn) return;
          activeFilter = btn.getAttribute("data-filter-cat") || "all";
          render();
        });
      }
      var listWrap = document.getElementById("wcppToolsList");
      if (listWrap) {
        listWrap.addEventListener("click", function (e) {
          var btn = e.target.closest ? e.target.closest("[data-del-tool]") : null;
          if (!btn) return;
          var id = btn.getAttribute("data-del-tool");
          saveTools(loadTools().filter(function (t) { return t.id !== id; }));
          render();
        });
      }
      render();
    })();
  </script>

  <section class="wcpp-card" style="max-width:none;padding:1.5rem;margin-bottom:1.25rem;" aria-labelledby="myLiveSensorsHeading">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.85rem;">
      <div>
        <h2 id="myLiveSensorsHeading" style="margin:0;font-size:1.15rem;font-weight:800;letter-spacing:-0.01em;">Live Greenhouse Sensors</h2>
        <p style="margin:0.2rem 0 0;font-size:0.84rem;color:var(--text-muted);">Latest climate telemetry from your Govee Wi-Fi sensors, DEWENWILS, Dreo, or Home Assistant webhook.</p>
      </div>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
        <button type="button" id="wcppProfileGoveeSyncBtn" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.5rem 0.9rem;font-size:0.84rem;">Sync Govee</button>
        <a href="/greenhouse.html#panel-climate" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.5rem 0.9rem;font-size:0.84rem;">Sensors Hub</a>
      </div>
    </div>
    <div id="wcppProfileSensorsList" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:0.65rem;font-size:0.86rem;color:var(--text-muted);">Loading live sensors…</div>
  </section>
  <script>
    (function () {
      var host = document.getElementById("wcppProfileSensorsList");
      var syncBtn = document.getElementById("wcppProfileGoveeSyncBtn");
      if (!host) return;
      function esc(s) {
        return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      }
      function vpd(t, rh) {
        if (t == null || rh == null) return null;
        return Math.max(0, 0.6108 * Math.exp((17.27 * t) / (t + 237.3)) * (1 - rh / 100));
      }
      function render(readings) {
        if (!Array.isArray(readings) || !readings.length) {
          host.innerHTML = '<div style="grid-column:1/-1;">No sensor readings yet. Link Govee or your webhook in Greenhouse Studio.</div>';
          return;
        }
        var seen = {};
        var latestByDev = [];
        readings.forEach(function (r) {
          var key = r.deviceName || "Sensor";
          if (!seen[key]) { seen[key] = true; latestByDev.push(r); }
        });
        host.innerHTML = latestByDev.slice(0, 6).map(function (r) {
          var v = vpd(r.tempC, r.rhPct);
          var mins = r.recordedAt ? Math.max(0, Math.floor((Date.now() / 1000 - r.recordedAt) / 60)) : null;
          var age = mins == null ? "" : (mins < 2 ? "just now" : (mins < 60 ? mins + "m ago" : Math.floor(mins / 60) + "h ago"));
          return '<div style="padding:0.75rem 0.9rem;border:1px solid var(--border);border-radius:10px;background:var(--surface-2);">' +
            '<div style="display:flex;justify-content:space-between;gap:6px;align-items:center;margin-bottom:4px;">' +
              '<strong style="color:var(--text);">' + esc(r.deviceName || "Sensor") + '</strong>' +
              '<span style="font-size:0.72rem;color:var(--text-muted);">' + esc(age) + '</span>' +
            '</div>' +
            '<div style="font-size:1.05rem;font-weight:700;color:var(--text);">' +
              (r.tempC != null ? Number(r.tempC).toFixed(1) + ' °C' : '—') + ' · ' +
              (r.rhPct != null ? Math.round(Number(r.rhPct)) + '% RH' : '—') +
            '</div>' +
            '<div style="font-size:0.76rem;color:var(--text-muted);margin-top:2px;">' +
              (v != null ? 'VPD ' + v.toFixed(2) + ' kPa · ' : '') + esc(r.source || "webhook") +
              (r.powerState ? ' · Power ' + esc(String(r.powerState).toUpperCase()) : '') +
            '</div>' +
          '</div>';
        }).join("");
      }
      function load() {
        fetch("/api/greenhouse/sensors/config", { credentials: "same-origin" })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) { render(d && d.readings ? d.readings : []); })
          .catch(function () { host.innerHTML = '<div style="grid-column:1/-1;">Could not load live sensors.</div>'; });
      }
      if (syncBtn) {
        syncBtn.addEventListener("click", function () {
          syncBtn.disabled = true;
          syncBtn.textContent = "Syncing…";
          fetch("/api/greenhouse/sensors/govee/sync", { method: "POST", credentials: "same-origin" })
            .then(function (r) { return r.json(); })
            .then(function (d) {
              if (d && Array.isArray(d.readings)) render(d.readings);
              else load();
            })
            .catch(function () {})
            .finally(function () { syncBtn.disabled = false; syncBtn.textContent = "Sync Govee"; });
        });
      }
      load();
    })();
  </script>

  <section class="wcpp-card" style="max-width:none;padding:1.5rem;margin-bottom:1.25rem;" aria-labelledby="myNotebooksHeading">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.85rem;">
      <div>
        <h2 id="myNotebooksHeading" style="margin:0;font-size:1.15rem;font-weight:800;letter-spacing:-0.01em;">My Greenhouse Designs &amp; Crop Notebooks</h2>
        <p style="margin:0.2rem 0 0;font-size:0.84rem;color:var(--text-muted);">Cloud-synced greenhouse floorplans and crop measurement spreadsheets uploaded from the Greenhouse Studio.</p>
      </div>
      <a href="/greenhouse.html" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.5rem 0.9rem;font-size:0.84rem;">Open Studio</a>
    </div>
    <div id="wcppGhNotebooksList" style="display:flex;flex-direction:column;gap:0.6rem;font-size:0.88rem;color:var(--text-muted);">Loading saved greenhouses…</div>
  </section>
  <script>
    (function () {
      var host = document.getElementById("wcppGhNotebooksList");
      if (!host) return;
      function esc(s) {
        return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      }
      function downloadCsv(name, rows) {
        var hdr = "Week,Date,Crop,Height_cm,Stem_mm,Truss_Leaf,VPD_kPa,EC_mS,pH,Yield_kg,Notes";
        var lines = [hdr];
        rows.forEach(function (r) {
          lines.push([
            r.week, r.date, r.crop, r.heightCm, r.stemMm, r.trussCount,
            r.vpd !== undefined ? r.vpd : (r.climate || ""),
            r.ec !== undefined ? r.ec : (r.fert || ""),
            r.ph, r.yieldKg, r.notes
          ].map(function (v) {
            return '"' + String(v != null ? v : "").replace(/"/g, '""') + '"';
          }).join(","));
        });
        var blob = new Blob([lines.join("\\n")], { type: "text/csv;charset=utf-8" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = (String(name || "greenhouse").toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-crop-notebook.csv");
        a.click();
        URL.revokeObjectURL(a.href);
      }
      fetch("/api/greenhouse/projects", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          var list = (data && Array.isArray(data.projects)) ? data.projects : [];
          if (!list.length) {
            host.innerHTML = '<span>No cloud greenhouse designs yet. Open <a href="/greenhouse.html" style="color:var(--brand-primary);font-weight:700;">Greenhouse Studio</a> and click <strong>Upload to Profile</strong> in the Crop Measurement Notebook.</span>';
            return;
          }
          host.innerHTML = list.map(function (p) {
            var dt = p.updatedAt ? String(p.updatedAt).slice(0, 10) : "";
            return '<div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;padding:0.75rem 0.9rem;border-radius:12px;border:1px solid var(--border-soft);background:var(--surface-soft,rgba(22,101,52,0.04));">' +
              '<div><strong style="color:var(--text-main);">' + esc(p.name || "Untitled Greenhouse") + '</strong>' +
              (dt ? '<div style="font-size:0.76rem;color:var(--text-muted);">Updated ' + esc(dt) + '</div>' : '') + '</div>' +
              '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;">' +
                '<a href="/greenhouse.html?project=' + encodeURIComponent(p.id) + '" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.42rem 0.78rem;font-size:0.8rem;">Open Design</a>' +
                '<button type="button" class="wcpp-btn wcpp-btn-secondary" data-dl-notebook="' + esc(p.id) + '" data-dl-name="' + esc(p.name || "greenhouse") + '" style="width:auto;padding:0.42rem 0.78rem;font-size:0.8rem;">Download Notebook CSV</button>' +
              '</div></div>';
          }).join("");
        })
        .catch(function () { host.textContent = "Could not load saved greenhouses right now."; });
      host.addEventListener("click", function (e) {
        var btn = e.target.closest ? e.target.closest("[data-dl-notebook]") : null;
        if (!btn) return;
        var pid = btn.getAttribute("data-dl-notebook");
        var pname = btn.getAttribute("data-dl-name") || "greenhouse";
        btn.disabled = true;
        fetch("/api/greenhouse/projects/" + encodeURIComponent(pid), { credentials: "same-origin" })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            var rows = (data && data.project && data.project.state && Array.isArray(data.project.state.cropNotebook)) ? data.project.state.cropNotebook : [];
            if (!rows.length) {
              btn.textContent = "No rows yet";
              setTimeout(function () { btn.textContent = "Download Notebook CSV"; btn.disabled = false; }, 1600);
              return;
            }
            downloadCsv(pname, rows);
            btn.disabled = false;
          })
          .catch(function () { btn.disabled = false; });
      });
    })();
  </script>

  <section class="wcpp-card" style="max-width:none;padding:1.5rem;" aria-labelledby="quickActionsHeading">
    <h2 id="quickActionsHeading" style="margin:0 0 0.85rem;font-size:1.1rem;font-weight:800;">Quick Garden Shortcuts</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:0.75rem;">
      <a href="/garden.html" class="wcpp-btn wcpp-btn-primary" style="justify-content:flex-start;padding:0.8rem 1rem;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
        <span>Open Bed Designer</span>
      </a>
      <a href="/greenhouse.html" class="wcpp-btn wcpp-btn-primary" style="justify-content:flex-start;padding:0.8rem 1rem;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/></svg>
        <span>Open Greenhouse Studio</span>
      </a>
      <a href="/plant-planner.html" class="wcpp-btn wcpp-btn-secondary" style="justify-content:flex-start;padding:0.8rem 1rem;">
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
