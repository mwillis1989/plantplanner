import type { AuthUser } from "../lib/auth";
import { renderLayout } from "./layout";
import { ADMIN_STYLES, renderAdminNav } from "./admin";

/** /admin/shop-stock — edit Plant Shop stock stored in D1 (replaces the Google Sheet). */
export function renderAdminShopStockPage(opts: { user: AuthUser; isAdminOrigin?: boolean }): string {
  const styles = `${ADMIN_STYLES}
<style>
  .ss-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 14px; padding: 1.1rem 1.2rem; margin-bottom: 1.1rem; }
  .ss-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
  .ss-table-wrap { overflow-x: auto; }
  .ss-table { width: 100%; border-collapse: collapse; font-size: var(--fe-text-sm, 0.8125rem); }
  .ss-table th, .ss-table td { text-align: left; padding: 0.5rem 0.55rem; border-bottom: 1px solid var(--border-soft); vertical-align: middle; }
  .ss-table th { font-size: var(--fe-text-xs, 0.75rem); text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); }
  .ss-table input[type=number], .ss-table input[type=text] { width: 100%; min-width: 64px; padding: 0.35rem 0.45rem; border: 1px solid #cddbd2; border-radius: 8px; font: inherit; }
  .ss-name { font-weight: 700; color: #1b4332; }
  .ss-sub { color: var(--text-muted); font-size: var(--fe-text-xs, 0.75rem); }
  .ss-pill { display: inline-block; padding: 0.15rem 0.55rem; border-radius: 999px; font-size: var(--fe-text-xs, 0.75rem); font-weight: 700; }
  .ss-pill.in { background: #dcefe3; color: #1b4332; } .ss-pill.low { background: #fff3cd; color: #7a5b00; }
  .ss-pill.out { background: #f8d7da; color: #842029; } .ss-pill.pre { background: #e7e3f6; color: #4b3a8c; }
  .ss-row-dirty td { background: #fbfdf4; }
  .ss-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 0.6rem; align-items: end; }
  .ss-form label { display: flex; flex-direction: column; gap: 0.25rem; font-size: var(--fe-text-xs, 0.75rem); font-weight: 700; color: var(--text-muted); }
  .ss-form input { padding: 0.45rem 0.55rem; border: 1px solid #cddbd2; border-radius: 8px; font: inherit; font-size: var(--fe-text-sm, 0.8125rem); }
  .ss-toast { position: fixed; bottom: 1rem; left: 50%; transform: translateX(-50%); background: #1b4332; color: #fff; padding: 0.6rem 1rem; border-radius: 10px; font-size: var(--fe-text-sm, 0.8125rem); display: none; z-index: 50; }
  @media (max-width: 720px) {
    .ss-table thead { display: none; }
    .ss-table tr { display: block; border: 1px solid var(--border-soft); border-radius: 12px; margin-bottom: 0.75rem; padding: 0.4rem; }
    .ss-table td { display: flex; justify-content: space-between; gap: 0.6rem; border: 0; padding: 0.35rem 0.4rem; }
    .ss-table td::before { content: attr(data-label); font-weight: 700; color: var(--text-muted); font-size: var(--fe-text-xs, 0.75rem); }
  }
</style>`;

  const body = `
<div class="adm-wrap">
  ${renderAdminNav("shopstock", opts.isAdminOrigin)}
  <div class="ss-head">
    <div>
      <h1 style="margin:0 0 0.25rem;font-family:var(--wcpp-serif);color:#1b4332;">Plant Shop Stock</h1>
      <p style="margin:0;color:var(--text-muted);font-size:var(--fe-text-base,0.875rem);" id="ssStatus">Loading live stock…</p>
    </div>
    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
      <a class="adm-btn" href="/orders.html" target="_blank" rel="noopener">View Plant Shop</a>
      <button type="button" class="adm-btn" id="ssReimport">Re-import from Google Sheet</button>
    </div>
  </div>

  <div class="ss-card">
    <div class="ss-table-wrap">
      <table class="ss-table">
        <thead><tr><th>Plant</th><th>Pot Size</th><th>Price (CAD)</th><th>Qty</th><th>Pre-Order</th><th>Shown</th><th>Status</th><th></th></tr></thead>
        <tbody id="ssBody"><tr><td colspan="8" style="text-align:center;color:var(--text-muted);">Loading…</td></tr></tbody>
      </table>
    </div>
  </div>

  <div class="ss-card">
    <h2 style="margin:0 0 0.75rem;font-size:var(--fe-text-md,1rem);color:#1b4332;">Add a Plant</h2>
    <form class="ss-form" id="ssAddForm">
      <label>Plant ID<input name="Plant_ID" required placeholder="LP-OREGONGRAPE-1G" pattern="[A-Za-z0-9_.\\-]{2,80}"></label>
      <label>Plant Name<input name="Plant_Name" required placeholder="Tall Oregon Grape"></label>
      <label>Latin Name<input name="Latin_Name" placeholder="Mahonia aquifolium"></label>
      <label>Pot Size<input name="Pot_Size_Format" placeholder="1-Gallon Pot"></label>
      <label>Price (CAD)<input name="Price_CAD" type="number" min="0" step="0.25" placeholder="12.00"></label>
      <label>Qty<input name="Available_Qty" type="number" min="0" step="1" value="0"></label>
      <label>Category<input name="Category" value="Native Plant"></label>
      <label>Ready Window<input name="Ready_Window" placeholder="Spring–Fall Pickup"></label>
      <button type="submit" class="adm-btn adm-btn-primary">Add Plant</button>
    </form>
  </div>

  <div class="ss-card">
    <h2 style="margin:0 0 0.75rem;font-size:var(--fe-text-md,1rem);color:#1b4332;">Recent Stock Changes</h2>
    <div class="ss-table-wrap"><table class="ss-table"><thead><tr><th>When</th><th>Plant ID</th><th>Change</th><th>Reason</th><th>By</th></tr></thead><tbody id="ssLog"></tbody></table></div>
  </div>
</div>
<div class="ss-toast" id="ssToast" role="status" aria-live="polite"></div>
<script>
(function () {
  var bodyEl = document.getElementById("ssBody");
  var logEl = document.getElementById("ssLog");
  var statusEl = document.getElementById("ssStatus");
  function toast(msg) {
    var t = document.getElementById("ssToast");
    t.textContent = msg; t.style.display = "block";
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.style.display = "none"; }, 2600);
  }
  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }
  function statusPill(item) {
    var q = Number(item.Available_Qty) || 0;
    if (q > 3) return el("span", { class: "ss-pill in" }, q + " in stock");
    if (q > 0) return el("span", { class: "ss-pill low" }, "Low: " + q);
    if (item.Allow_PreOrder === "Yes") return el("span", { class: "ss-pill pre" }, "Pre-Order");
    return el("span", { class: "ss-pill out" }, "Sold Out");
  }
  function cell(label, child) { var td = el("td", { "data-label": label }); td.appendChild(child); return td; }
  function render(items) {
    bodyEl.textContent = "";
    items.forEach(function (item) {
      var tr = el("tr");
      var nameWrap = el("div");
      nameWrap.appendChild(el("div", { class: "ss-name" }, item.Plant_Name));
      nameWrap.appendChild(el("div", { class: "ss-sub" }, (item.Latin_Name || "") + " · " + item.Plant_ID));
      var pot = el("input", { type: "text", value: item.Pot_Size_Format || "", "aria-label": "Pot size for " + item.Plant_Name });
      var price = el("input", { type: "number", min: "0", step: "0.25", value: item.Price_CAD, "aria-label": "Price for " + item.Plant_Name });
      var qty = el("input", { type: "number", min: "0", step: "1", value: item.Available_Qty, "aria-label": "Quantity for " + item.Plant_Name });
      var pre = el("input", { type: "checkbox", "aria-label": "Allow pre-order for " + item.Plant_Name });
      pre.checked = item.Allow_PreOrder === "Yes";
      var shown = el("input", { type: "checkbox", "aria-label": "Show " + item.Plant_Name + " in shop" });
      shown.checked = item.isActive !== false;
      var save = el("button", { type: "button", class: "adm-btn adm-btn-sm adm-btn-primary" }, "Save");
      [pot, price, qty, pre, shown].forEach(function (inp) {
        inp.addEventListener("input", function () { tr.classList.add("ss-row-dirty"); });
        inp.addEventListener("change", function () { tr.classList.add("ss-row-dirty"); });
      });
      save.addEventListener("click", function () {
        save.disabled = true;
        fetch("/api/admin/shop/inventory/" + encodeURIComponent(item.Plant_ID), {
          method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ Pot_Size_Format: pot.value, Price_CAD: price.value, Available_Qty: qty.value,
            Allow_PreOrder: pre.checked ? "Yes" : "No", isActive: shown.checked })
        }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (res) {
            if (!res.ok) throw new Error(res.j.error || "Save failed");
            tr.classList.remove("ss-row-dirty");
            toast(res.j.restocked ? "Saved — back in stock! Waiting customers will be emailed." : "Saved " + item.Plant_Name);
            load();
          }).catch(function (e) { toast(e.message); }).finally(function () { save.disabled = false; });
      });
      tr.appendChild(cell("Plant", nameWrap));
      tr.appendChild(cell("Pot Size", pot));
      tr.appendChild(cell("Price", price));
      tr.appendChild(cell("Qty", qty));
      tr.appendChild(cell("Pre-Order", pre));
      tr.appendChild(cell("Shown", shown));
      tr.appendChild(cell("Status", statusPill(item)));
      tr.appendChild(cell("", save));
      bodyEl.appendChild(tr);
    });
  }
  function renderLog(log) {
    logEl.textContent = "";
    log.forEach(function (row) {
      var tr = el("tr");
      tr.appendChild(el("td", { "data-label": "When" }, String(row.created_at || "").replace("T", " ").slice(0, 16)));
      tr.appendChild(el("td", { "data-label": "Plant ID" }, row.plant_id));
      tr.appendChild(el("td", { "data-label": "Change" }, (row.delta > 0 ? "+" : "") + row.delta));
      tr.appendChild(el("td", { "data-label": "Reason" }, String(row.reason || "").replace(/_/g, " ") + (row.order_id ? " · " + row.order_id : "")));
      tr.appendChild(el("td", { "data-label": "By" }, row.actor || ""));
      logEl.appendChild(tr);
    });
  }
  function load() {
    fetch("/api/admin/shop/inventory", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var items = j.items || [];
        var inStock = items.filter(function (i) { return Number(i.Available_Qty) > 0; }).length;
        statusEl.textContent = items.length + " plants · " + inStock + " in stock · Stock drops automatically when an order is paid.";
        render(items); renderLog(j.log || []);
      }).catch(function () { statusEl.textContent = "Could not load stock."; });
  }
  document.getElementById("ssAddForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var data = {}; new FormData(e.target).forEach(function (v, k) { data[k] = v; });
    fetch("/api/admin/shop/inventory", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) { if (!res.ok) throw new Error(res.j.error || "Could not add plant"); e.target.reset(); toast("Plant added"); load(); })
      .catch(function (err) { toast(err.message); });
  });
  document.getElementById("ssReimport").addEventListener("click", function () {
    if (!confirm("Re-import from the old Google Sheet? This overwrites quantities and prices for matching plants.")) return;
    fetch("/api/admin/shop/inventory/reimport", { method: "POST", credentials: "same-origin" })
      .then(function (r) { return r.json(); })
      .then(function (j) { toast("Imported " + (j.imported || 0) + " plants"); load(); })
      .catch(function () { toast("Re-import failed"); });
  });
  load();
})();
</script>`;

  return renderLayout({
    title: "Plant Shop Stock — WCPP Admin",
    user: opts.user,
    extraHead: styles,
    body,
  });
}
