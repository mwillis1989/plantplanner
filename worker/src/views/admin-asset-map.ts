import type { AuthUser } from "../lib/auth";
import { ASSET_MAP_PATH } from "../lib/asset-map-gate";
import { ADMIN_STYLES, adminLayoutPwaOptions, renderAdminNav, renderAdminPwaHead } from "./admin";
import { escapeHtml, renderLayout } from "./layout";

const LOCK_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;

const AMAP_STYLES = `<style>
  .am-wrap { max-width: 1440px; margin: 0 auto; padding: 0.75rem 1rem 1.5rem; }
  .am-gate { max-width: 440px; margin: 3rem auto; padding: 1.75rem; border: 1px solid var(--border-soft); border-radius: 16px; background: var(--card-bg, #fff); text-align: center; }
  .am-gate h1 { font-family: var(--wcpp-serif, Fraunces, serif); font-size: 1.125rem; margin: 0.5rem 0; color: var(--hdr-primary, #166534); }
  .am-gate p { font-size: 0.875rem; color: var(--text-muted); }
  .am-gate input { width: 100%; padding: 0.7rem 0.8rem; border-radius: 10px; border: 1px solid var(--border-soft); font-size: 1rem; margin: 0.75rem 0; box-sizing: border-box; }
  .am-err { color: #9b2c2c; font-weight: 700; font-size: 0.8125rem; }
  .am-head { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; justify-content: space-between; margin: 0.5rem 0 0.75rem; }
  .am-head h1 { font-family: var(--wcpp-serif, Fraunces, serif); font-size: clamp(1.6rem, 2.8vw, 2.15rem); margin: 0; color: var(--hdr-primary, #166534); }
  .am-stats { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .am-stat { font-size: 0.8125rem; padding: 0.22rem 0.65rem; border-radius: 999px; background: #e8f3ec; color: #1b4332; font-weight: 700; border: 1px solid transparent; }
  button.am-stat { cursor: pointer; transition: background 0.12s, border-color 0.12s; }
  button.am-stat:hover { background: #d4eadc; border-color: #2d6a4f; }
  button.am-stat[aria-pressed=true] { background: #166534; color: #fff; border-color: #166534; }
  .am-toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin: 0.75rem 0; }
  .am-hubs { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; margin: 0 0 0.75rem; }
  .am-hub { font-size: 0.75rem; font-weight: 700; padding: 0.25rem 0.6rem; border-radius: 999px; border: 1px solid #cfe3d6; background: #fff; color: #1b4332; cursor: pointer; }
  .am-hub:hover, .am-hub.active { background: #e8f3ec; border-color: #166534; }
  .am-hub.back { background: #1b4332; color: #fff; border-color: #1b4332; }
  .am-hub.back:disabled { opacity: 0.4; cursor: default; }
  .am-toolbar input[type=search] { flex: 1 1 220px; padding: 0.5rem 0.75rem; border-radius: 10px; border: 1px solid var(--border-soft); font-size: 0.875rem; }
  .am-tab { font-size: 0.8125rem; font-weight: 700; padding: 0.45rem 0.85rem; border-radius: 999px; border: 1px solid #b7d3c0; background: #fff; color: #1b4332; cursor: pointer; }
  .am-tab[aria-pressed=true] { background: #166534; color: #fff; border-color: #166534; }
  .am-grid { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 0.9rem; align-items: start; }
  @media (max-width: 980px) { .am-grid { grid-template-columns: 1fr; } }
  .am-canvas-wrap { position: relative; border: 1px solid var(--border-soft); border-radius: 16px; background: radial-gradient(circle at 1px 1px, #dce8e0 1px, transparent 0) 0 0 / 22px 22px, #f8fbf9; height: 72vh; min-height: 520px; overflow: hidden; user-select: none; }
  .am-canvas-wrap.is-fs { position: fixed; inset: 0; z-index: 9999; height: 100vh; min-height: 100vh; border-radius: 0; border: 0; }
  .am-canvas-wrap.flags-mode { height: auto; min-height: 420px; overflow: auto; background: var(--card-bg, #fff); padding: 1rem; user-select: text; }
  .am-svg { width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
  .am-svg.dragging { cursor: grabbing; }
  .am-controls { position: absolute; right: 12px; top: 12px; display: flex; gap: 0.35rem; z-index: 5; background: rgba(255,255,255,0.94); backdrop-filter: blur(6px); padding: 0.3rem; border-radius: 12px; border: 1px solid #cfe3d6; box-shadow: 0 4px 12px rgba(22,101,52,0.08); }
  .am-ctrl { font-size: 0.8125rem; font-weight: 700; min-width: 32px; height: 32px; padding: 0 0.55rem; border-radius: 8px; border: 1px solid #d9e8de; background: #fff; color: #1b4332; cursor: pointer; }
  .am-ctrl:hover { background: #e8f3ec; border-color: #166534; }
  .am-hint { position: absolute; left: 12px; bottom: 12px; font-size: 0.75rem; color: #52796f; background: rgba(255,255,255,0.88); padding: 0.25rem 0.6rem; border-radius: 999px; border: 1px solid #d9e8de; pointer-events: none; }
  .am-edge { fill: none; stroke-width: 2; stroke-linecap: round; opacity: 0.65; }
  .am-node-g { cursor: pointer; }
  .am-node-box { rx: 12; ry: 12; stroke-width: 1.6; filter: drop-shadow(0 2px 4px rgba(22,67,50,0.08)); transition: stroke-width 0.12s; }
  .am-node-g:hover .am-node-box { stroke-width: 2.4; }
  .am-node-g.sel .am-node-box { stroke: #166534 !important; stroke-width: 2.8; }
  .am-node-txt { font-family: "Nunito Sans", system-ui, sans-serif; font-size: 13px; font-weight: 700; pointer-events: none; }
  .am-node-sub { font-family: "Nunito Sans", system-ui, sans-serif; font-size: 11px; font-weight: 600; opacity: 0.78; pointer-events: none; }
  .am-exp-btn { cursor: pointer; }
  .am-exp-circle { stroke-width: 1.5; }
  .am-exp-txt { font-family: "Nunito Sans", system-ui, sans-serif; font-size: 11px; font-weight: 800; pointer-events: none; text-anchor: middle; dominant-baseline: central; }
  .am-side { border: 1px solid var(--border-soft); border-radius: 16px; background: var(--card-bg, #fff); padding: 1rem; position: sticky; top: 84px; max-height: calc(100vh - 100px); overflow: auto; }
  .am-side h2 { font-family: var(--wcpp-serif, Fraunces, serif); font-size: 1.125rem; margin: 0 0 0.25rem; word-break: break-all; color: #1b4332; }
  .am-side h3 { font-size: 0.8125rem; text-transform: uppercase; letter-spacing: 0.04em; color: #52796f; margin: 1rem 0 0.35rem; }
  .am-side p, .am-side li { font-size: 0.875rem; }
  .am-side ul { padding-left: 1rem; margin: 0; }
  .am-meta { color: var(--text-muted); font-size: 0.75rem; }
  .am-badge { font-size: 0.75rem; font-weight: 700; padding: 0.05rem 0.45rem; border-radius: 999px; border: 1px solid transparent; white-space: nowrap; }
  .b-code { background: #e8f3ec; color: #1b4332; } .b-git { background: #eef2ff; color: #3730a3; } .b-likely { background: #fff7e6; color: #8a5a00; } .b-scan { background: #f1f5f2; color: #52796f; }
  .b-high { background: #fde8e8; color: #9b2c2c; } .b-medium { background: #fff7e6; color: #8a5a00; } .b-low { background: #f1f5f2; color: #52796f; }
  .b-pub { background: #fff7e6; color: #8a5a00; } .b-priv { background: #e8f3ec; color: #1b4332; }
  .am-link { color: #166534; font-weight: 700; cursor: pointer; background: none; border: 0; padding: 0; font-size: 0.875rem; text-align: left; word-break: break-all; }
  .am-flag-row td { font-size: 0.8125rem; vertical-align: top; padding: 0.45rem; border-bottom: 1px solid var(--border-soft); }
  .am-flags { width: 100%; border-collapse: collapse; }
  .am-flags th { font-size: 0.75rem; text-align: left; text-transform: uppercase; color: #52796f; padding: 0.45rem; }
  .am-donuts { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.25rem; }
  .am-dcard { border: 1px solid var(--border-soft); border-radius: 14px; padding: 1rem; background: #fbfdfb; }
  .am-dcard h3 { font-family: var(--wcpp-serif, Fraunces, serif); font-size: 1rem; color: #1b4332; margin: 0 0 0.75rem; }
  .am-dflex { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
  .am-dleg { flex: 1 1 180px; list-style: none; margin: 0; padding: 0; }
  .am-dleg li { display: flex; align-items: center; gap: 0.45rem; font-size: 0.8125rem; padding: 0.22rem 0; border-bottom: 1px dashed #e6efe9; }
  .am-dleg li:last-child { border-bottom: 0; }
  .am-dsw { width: 10px; height: 10px; border-radius: 3px; flex: 0 0 10px; }
  .am-dpct { margin-left: auto; font-weight: 800; color: #1b4332; white-space: nowrap; }
</style>`;

export function renderAssetMapGatePage(params: { user: AuthUser; isAdminOrigin?: boolean; error?: string; configured: boolean; lockedOut?: boolean }): string {
  const isAdminOrigin = Boolean(params.isAdminOrigin);
  const body = params.configured
    ? `<form class="am-gate" method="post" action="${ASSET_MAP_PATH}/unlock" autocomplete="off">
        <div style="color:#166534;">${LOCK_SVG}</div>
        <h1>Asset Map is locked</h1>
        <p>This page shows the whole site's file and data layout. Enter the asset-map passphrase to unlock it for 30 minutes.</p>
        ${params.error ? `<p class="am-err" role="alert">${escapeHtml(params.error)}</p>` : ""}
        <label for="am-pass" class="sr-only" style="position:absolute;left:-9999px;">Passphrase</label>
        <div style="position:relative;display:flex;align-items:center;margin-bottom:0.85rem;">
          <input id="am-pass" name="passphrase" type="password" required autofocus ${params.lockedOut ? "disabled" : ""} placeholder="Passphrase" style="width:100%;margin-bottom:0;padding-right:4.8rem;" />
          <button type="button" id="am-pass-toggle" aria-pressed="false" aria-label="Show passphrase" ${params.lockedOut ? "disabled" : ""} style="position:absolute;right:0.45rem;display:inline-flex;align-items:center;gap:0.25rem;padding:0.28rem 0.55rem;border:1px solid var(--border-soft);border-radius:8px;background:var(--card-bg,#fff);color:var(--text-muted);font-size:0.78rem;font-weight:700;cursor:pointer;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            <span id="am-pass-toggle-lbl">Show</span>
          </button>
        </div>
        <button type="submit" class="adm-btn adm-btn-primary" ${params.lockedOut ? "disabled" : ""}>Unlock</button>
        <script>(function(){var i=document.getElementById("am-pass"),b=document.getElementById("am-pass-toggle"),l=document.getElementById("am-pass-toggle-lbl");if(!i||!b)return;b.addEventListener("click",function(){var show=i.type==="password";i.type=show?"text":"password";b.setAttribute("aria-pressed",show?"true":"false");b.setAttribute("aria-label",show?"Hide passphrase":"Show passphrase");if(l)l.textContent=show?"Hide":"Show";i.focus();});})();</script>
      </form>`
    : `<div class="am-gate"><div style="color:#9b2c2c;">${LOCK_SVG}</div><h1>Asset Map is not configured</h1>
        <p>Set the <code>ASSET_MAP_PASSPHRASE</code> Wrangler secret to enable this page. Until then it stays locked.</p></div>`;
  return renderLayout({
    title: "Asset Map (Locked)",
    user: params.user,
    noIndex: true,
    ...adminLayoutPwaOptions(isAdminOrigin),
    extraHead: `${renderAdminPwaHead(isAdminOrigin)}${ADMIN_STYLES}${AMAP_STYLES}`,
    body: `<div class="adm-wrap">${renderAdminNav("assetmap", isAdminOrigin)}${body}</div>`,
  });
}

export function renderAssetMapPage(params: { user: AuthUser; isAdminOrigin?: boolean; data: unknown }): string {
  const isAdminOrigin = Boolean(params.isAdminOrigin);
  const json = JSON.stringify(params.data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return renderLayout({
    title: "Asset Map & Data Family Tree",
    user: params.user,
    noIndex: true,
    ...adminLayoutPwaOptions(isAdminOrigin),
    extraHead: `${renderAdminPwaHead(isAdminOrigin)}${ADMIN_STYLES}${AMAP_STYLES}`,
    body: `<div class="adm-wrap">
      ${renderAdminNav("assetmap", isAdminOrigin)}
      <div class="am-wrap">
        <div class="am-head">
          <h1>Asset Map &amp; Data Family Tree</h1>
          <form method="post" action="${ASSET_MAP_PATH}/lock"><button type="submit" class="adm-btn">${LOCK_SVG} Lock now</button></form>
        </div>
        <div class="am-stats" id="am-stats"></div>
        <div class="am-toolbar">
          <button type="button" class="am-tab" data-view="web" aria-pressed="true">Spider Web</button>
          <button type="button" class="am-tab" data-view="chord" aria-pressed="false">Connections Circle</button>
          <button type="button" class="am-tab" data-view="radar" aria-pressed="false">Category Radar</button>
          <button type="button" class="am-tab" data-view="family" aria-pressed="false">Data Family Tree</button>
          <button type="button" class="am-tab" data-view="map" aria-pressed="false">All Assets Map</button>
          <button type="button" class="am-tab" data-view="usage" aria-pressed="false">Most Used (%)</button>
          <button type="button" class="am-tab" data-view="flags" aria-pressed="false">Cleanup Candidates</button>
          <input type="search" id="am-q" placeholder="Filter nodes, tables, sources..." aria-label="Search assets" />
        </div>
        <div class="am-hubs" id="am-hubs"></div>
        <div class="am-grid">
          <div class="am-canvas-wrap" id="am-main"></div>
          <aside class="am-side" id="am-side" aria-live="polite"><p style="color:var(--text-muted);font-size:0.875rem;">Click any node on the mind map to inspect where it came from and where it goes. Click the <strong>+ / &minus;</strong> badge on a branch to expand or collapse it.</p></aside>
        </div>
      </div>
    </div>
    <script type="application/json" id="am-data">${json}</script>
    <script>
    (function () {
      var D = JSON.parse(document.getElementById("am-data").textContent);
      var N = {}; D.nodes.forEach(function (n) { N[n.id] = n; });
      var CAT_COLOR = { "plant-data": "#2d6a4f", datasets: "#40916c", d1: "#7f5539", pages: "#1b4332", js: "#9a7300", css: "#6a4c93", worker: "#264653", images: "#c8553d", seo: "#2a9d8f", build: "#52796f", external: "#9c6644", app: "#457b9d", docs: "#6c757d", stale: "#9b2c2c" };
      var main = document.getElementById("am-main"), side = document.getElementById("am-side"), q = document.getElementById("am-q");
      var view = "web", selected = "data/plants_master.json", navHist = [];
      if (!N[selected] && D.nodes.length) selected = D.nodes[0].id;
      var HUBS = [
        ["data/plants_master.json", "Master Plants"],
        ["data/plants_bc_native.json", "212 BC Natives"],
        ["data/bios_base.json", "Biocontrols"],
        ["data/garden_crops.json", "Garden Crops"],
        ["data/orders_inventory.json", "Plant Shop"],
        ["d1:curator_overrides", "Curator D1"],
        ["d1:users", "Users & Auth"],
        ["d1:subscriptions", "Subscriptions"],
        ["js/site.js", "Site JS"],
        ["css/site.css", "Site CSS"]
      ];
      function renderHubs() {
        var el = document.getElementById("am-hubs");
        if (!el) return;
        var h = '<button type="button" class="am-hub back" data-back="1"' + (navHist.length ? "" : " disabled") + '>&larr; Back</button><span class="am-meta" style="margin:0 0.15rem;">Jump to:</span>';
        HUBS.forEach(function (pair) {
          if (!N[pair[0]]) return;
          h += '<button type="button" class="am-hub' + (selected === pair[0] ? " active" : "") + '" data-hub="' + esc(pair[0]) + '">' + esc(pair[1]) + "</button>";
        });
        el.innerHTML = h;
      }
      function focusAsset(id, pushHist) {
        if (!id || !N[id]) return;
        if (pushHist && selected && selected !== id) navHist.push(selected);
        if (navHist.length > 30) navHist.shift();
        selected = id;
        showNode(id);
        renderHubs();
      }
      var expanded = { "__root__": true, "__family__": true };
      var webOpen = {}, growWeb = true, pinned = {}, pinIdx = 0;
      var PIN_PAL = ["#166534", "#b45309", "#6a4c93", "#0f766e", "#c8553d", "#3730a3", "#4d7c0f", "#9a3412"];
      function pinNode(id) { pinned[id] = PIN_PAL[pinIdx++ % PIN_PAL.length]; }
      var cam = { x: 40, y: 40, k: 1, rot: 0 };
      function rotSelectHtml(cur) {
        var norm = ((cur % 360) + 360) % 360;
        var opts = [0, 45, 90, 135, 180, 225, 270, 315];
        if (opts.indexOf(norm) === -1) opts.push(norm);
        opts.sort(function (a, b) { return a - b; });
        return '<select class="am-ctrl" data-rot-sel="1" aria-label="Set rotation angle" title="Set rotation angle">' +
          opts.map(function (d) { return '<option value="' + d + '"' + (d === norm ? " selected" : "") + ">" + d + "\u00b0</option>"; }).join("") + "</select>";
      }
      function syncRotSelect(val) {
        var norm = ((val % 360) + 360) % 360;
        var sel = main.querySelector("[data-rot-sel]");
        if (!sel) return;
        if (!sel.querySelector('option[value="' + norm + '"]')) {
          var o = document.createElement("option"); o.value = String(norm); o.textContent = norm + "\u00b0"; sel.appendChild(o);
        }
        sel.value = String(norm);
      }
      function toggleFs() {
        var on = main.classList.toggle("is-fs");
        main.querySelectorAll('[data-act="fs"],[data-cact="fs"]').forEach(function (b) { b.textContent = on ? "\u2715 Exit" : "\u26f6 Full"; });
      }
      document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && main.classList.contains("is-fs")) toggleFs(); });

      function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); }
      function kb(b) { if (!b) return ""; if (b < 1024) return b + " B"; if (b < 1048576) return (b / 1024).toFixed(1) + " KB"; return (b / 1048576).toFixed(1) + " MB"; }
      function trunc(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "\u2026" : s; }
      function lineageOut(id) { return D.edges.filter(function (e) { return e.from === id && e.kind !== "consumes" && e.to !== id; }); }
      function lineageIn(id) { return D.edges.filter(function (e) { return e.to === id && e.kind !== "consumes" && e.from !== id; }); }
      function usedBy(id) { return D.edges.filter(function (e) { return e.from === id && e.kind === "consumes"; }); }
      function uses(id) { return D.edges.filter(function (e) { return e.to === id && e.kind === "consumes"; }); }
      function matches(n, term) { return !term || (n.id + " " + n.label + " " + (n.note || "")).toLowerCase().indexOf(term) !== -1; }

      var t = D.totals, statView = null;
      document.getElementById("am-stats").innerHTML = [
        '<button type="button" class="am-stat" data-stat="files" aria-pressed="false">' + t.files + " files</button>",
        '<button type="button" class="am-stat" data-stat="d1" aria-pressed="false">' + t.d1Tables + " D1 tables</button>",
        '<button type="button" class="am-stat" data-stat="links" aria-pressed="false">' + t.edges + " links</button>",
        '<button type="button" class="am-stat" data-stat="public" aria-pressed="false">' + t.publicFiles + " public</button>",
        '<button type="button" class="am-stat" data-stat="untracked" aria-pressed="false">' + t.untracked + " untracked</button>",
        '<button type="button" class="am-stat" data-stat="flags" aria-pressed="false">' + t.flags + " flags</button>",
        '<span class="am-stat">Scanned ' + esc(D.generatedAt.slice(0, 16).replace("T", " ")) + "</span>"
      ].join("");

      function makeRelBranches(nodeId, prefix) {
        var groups = [];
        var parents = lineageIn(nodeId);
        var kids = lineageOut(nodeId);
        var consumers = usedBy(nodeId);
        if (parents.length) {
          groups.push({
            key: prefix + ":in", label: "Came from", sub: parents.length + " parent" + (parents.length === 1 ? "" : "s"),
            color: "#9c6644", kind: "cat",
            children: parents.map(function (e, i) {
              var p = N[e.from];
              return { key: prefix + ":in:" + i, nodeId: e.from, label: p ? p.label : e.from, sub: e.kind + (e.via ? " \u00b7 " + String(e.via).split("/").pop() : ""), color: p ? (CAT_COLOR[p.cat] || "#9c6644") : "#9c6644", kind: "leaf", children: [] };
            })
          });
        }
        if (kids.length) {
          groups.push({
            key: prefix + ":out", label: "Fed into", sub: kids.length + " derived",
            color: "#2d6a4f", kind: "cat",
            children: kids.map(function (e, i) {
              var c = N[e.to];
              return { key: prefix + ":out:" + i, nodeId: e.to, label: c ? c.label : e.to, sub: e.kind + (e.via ? " \u00b7 " + String(e.via).split("/").pop() : ""), color: c ? (CAT_COLOR[c.cat] || "#2d6a4f") : "#2d6a4f", kind: "leaf", children: [] };
            })
          });
        }
        if (consumers.length) {
          groups.push({
            key: prefix + ":use", label: "Used by", sub: consumers.length + " consumer" + (consumers.length === 1 ? "" : "s"),
            color: "#264653", kind: "cat",
            children: consumers.slice(0, 35).map(function (e, i) {
              var u = N[e.to];
              return { key: prefix + ":use:" + i, nodeId: e.to, label: u ? u.label : e.to, sub: u ? u.cat : "", color: u ? (CAT_COLOR[u.cat] || "#264653") : "#264653", kind: "leaf", children: [] };
            })
          });
        }
        return groups;
      }

      function buildSiteTree(term) {
        var cats = [];
        D.categories.forEach(function (cat) {
          var list = D.nodes.filter(function (n) { return n.cat === cat.id && matches(n, term); });
          if (!list.length) return;
          list.sort(function (a, b) { return (b.usedBy || 0) - (a.usedBy || 0) || a.id.localeCompare(b.id); });
          var catKey = "cat:" + cat.id;
          if (term) expanded[catKey] = true;
          cats.push({
            key: catKey, label: cat.label, sub: list.length + (cat.bytes ? " \u00b7 " + kb(cat.bytes) : ""),
            color: CAT_COLOR[cat.id] || "#52796f", kind: "cat",
            children: list.map(function (n) {
              var sub = [];
              if (n.usedBy) sub.push("used by " + n.usedBy);
              if (n.size) sub.push(kb(n.size));
              var nKey = "node:" + n.id;
              return { key: nKey, nodeId: n.id, label: n.label, sub: sub.join(" \u00b7 "), color: CAT_COLOR[cat.id] || "#52796f", kind: "leaf", children: makeRelBranches(n.id, nKey) };
            })
          });
        });
        return { key: "__root__", label: "plantproject.ca", sub: t.files + " files \u00b7 " + t.d1Tables + " D1 tables", color: "#166534", kind: "root", children: cats };
      }

      function buildFamilyTree(term) {
        var lin = D.edges.filter(function (e) { return e.kind !== "consumes" && e.from !== e.to; });
        var hasParent = {}; lin.forEach(function (e) { hasParent[e.to] = true; });
        var roots = []; lin.forEach(function (e) { if (!hasParent[e.from] && roots.indexOf(e.from) === -1) roots.push(e.from); });
        roots.sort(function (a, b) { return (N[a] && N[a].cat === "external" ? 0 : 1) - (N[b] && N[b].cat === "external" ? 0 : 1) || a.localeCompare(b); });
        function makeSub(id, path, edgeInfo, depth) {
          var n = N[id]; if (!n) return null;
          var key = "fam:" + path + ">" + id;
          var kids = [];
          if (depth < 5) {
            lineageOut(id).forEach(function (e) {
              if (path.indexOf(">" + e.to + ">") !== -1) return;
              var child = makeSub(e.to, path + ">" + id + ">", e.kind + (e.evidence ? " (" + e.evidence + ")" : ""), depth + 1);
              if (child) kids.push(child);
            });
          }
          var consumers = usedBy(id);
          if (consumers.length && depth > 0) {
            kids.push({
              key: key + ":use", label: "Used by", sub: consumers.length + " consumer" + (consumers.length === 1 ? "" : "s"),
              color: "#264653", kind: "cat",
              children: consumers.slice(0, 30).map(function (e, i) {
                var u = N[e.to];
                return { key: key + ":use:" + i, nodeId: e.to, label: u ? u.label : e.to, sub: u ? u.cat : "", color: u ? (CAT_COLOR[u.cat] || "#264653") : "#264653", kind: "leaf", children: [] };
              })
            });
          }
          if (term && !matches(n, term) && !kids.length) return null;
          if (term && kids.length) expanded[key] = true;
          return { key: key, nodeId: n.id, label: n.label, sub: edgeInfo || (n.cat === "external" ? "external source" : ""), color: CAT_COLOR[n.cat] || "#2d6a4f", kind: depth === 0 ? "cat" : "leaf", children: kids };
        }
        var rootKids = [];
        roots.forEach(function (r) { var tNode = makeSub(r, "", "", 0); if (tNode) rootKids.push(tNode); });
        return { key: "__family__", label: "Data Family Tree", sub: rootKids.length + " origin sources", color: "#166534", kind: "root", children: rootKids };
      }

      function layoutTree(root) {
        var GAP_X = 64, GAP_Y = 12, NODE_H = 44;
        var flatNodes = [], flatEdges = [];
        function measureW(node) {
          var len = Math.max(trunc(node.label, 34).length, trunc(node.sub, 34).length * 0.82);
          return Math.max(150, Math.min(285, Math.round(len * 7.8 + 44)));
        }
        function subHeight(node) {
          node.w = measureW(node); node.h = node.sub ? NODE_H : 34;
          var kids = expanded[node.key] ? node.children : [];
          if (!kids.length) { node.sh = node.h; return node.sh; }
          var sum = 0;
          kids.forEach(function (c, i) { sum += subHeight(c) + (i ? GAP_Y : 0); });
          node.sh = Math.max(node.h, sum);
          return node.sh;
        }
        function place(node, x, topY) {
          node.x = x;
          node.y = topY + (node.sh - node.h) / 2;
          flatNodes.push(node);
          var kids = expanded[node.key] ? node.children : [];
          if (!kids.length) return;
          var total = 0;
          kids.forEach(function (c, i) { total += c.sh + (i ? GAP_Y : 0); });
          var cy = topY + (node.sh - total) / 2;
          kids.forEach(function (c) {
            place(c, x + node.w + GAP_X, cy);
            flatEdges.push({ from: node, to: c });
            cy += c.sh + GAP_Y;
          });
        }
        subHeight(root);
        place(root, 20, 20);
        return { nodes: flatNodes, edges: flatEdges, width: Math.max.apply(null, flatNodes.map(function (n) { return n.x + n.w + 40; })), height: root.sh + 40 };
      }

      function applyTransform(vp) {
        if (!vp) return;
        var rect = main.getBoundingClientRect();
        var cx = (rect.width || 600) / 2, cy = (rect.height || 400) / 2;
        var r = cam.rot ? " rotate(" + cam.rot + " " + cx.toFixed(0) + " " + cy.toFixed(0) + ")" : "";
        vp.setAttribute("transform", r + " translate(" + cam.x + "," + cam.y + ") scale(" + cam.k + ")");
      }

      function fitView(lay, vp) {
        var rect = main.getBoundingClientRect();
        var pad = 44;
        var vw = Math.max(300, rect.width - pad), vh = Math.max(300, rect.height - pad);
        var k = Math.min(1, vw / lay.width, vh / lay.height);
        k = Math.max(0.24, Math.min(1.0, k));
        cam.k = k;
        cam.x = (rect.width - lay.width * k) / 2;
        cam.y = Math.max(20, (rect.height - lay.height * k) / 2);
        applyTransform(vp);
      }

      function renderCanvas(autoFit) {
        main.classList.remove("flags-mode");
        var term = q.value.trim().toLowerCase();
        var root = view === "map" ? buildSiteTree(term) : buildFamilyTree(term);
        var lay = layoutTree(root);

        var edgesSvg = lay.edges.map(function (e) {
          var x1 = e.from.x + e.from.w, y1 = e.from.y + e.from.h / 2;
          var x2 = e.to.x, y2 = e.to.y + e.to.h / 2;
          var mx = (x1 + x2) / 2;
          return '<path class="am-edge" stroke="' + esc(e.to.color) + '" d="M' + x1 + "," + y1 + " C" + mx + "," + y1 + " " + mx + "," + y2 + " " + x2 + "," + y2 + '"/>';
        }).join("");

        var nodesSvg = lay.nodes.map(function (n) {
          var isRoot = n.kind === "root", isCat = n.kind === "cat";
          var fill = isRoot ? "#166534" : isCat ? "#eef6f1" : "#ffffff";
          var stroke = isRoot ? "#166534" : n.color;
          var txtColor = isRoot ? "#ffffff" : "#1b2e22";
          var selCls = (n.nodeId && selected === n.nodeId) ? " sel" : "";
          var hasKids = n.children && n.children.length > 0;
          var isOpen = !!expanded[n.key];
          var badge = hasKids ? '<g class="am-exp-btn" data-exp="' + esc(n.key) + '"><circle class="am-exp-circle" cx="' + (n.w) + '" cy="' + (n.h / 2) + '" r="11" fill="' + (isOpen ? "#ffffff" : n.color) + '" stroke="' + esc(n.color) + '"/><text class="am-exp-txt" x="' + (n.w) + '" y="' + (n.h / 2) + '" fill="' + (isOpen ? n.color : "#ffffff") + '">' + (isOpen ? "\u2212" : "+" + (n.children.length > 9 ? "" : n.children.length)) + "</text></g>" : "";
          var accent = isRoot ? "" : '<rect x="0" y="0" width="6" height="' + n.h + '" rx="3" fill="' + esc(n.color) + '"/>';
          var ty = n.sub ? 18 : (n.h / 2 + 4);
          return '<g class="am-node-g' + selCls + '" transform="translate(' + n.x + "," + n.y + ')" data-key="' + esc(n.key) + '"' + (n.nodeId ? ' data-id="' + esc(n.nodeId) + '"' : "") + ">" +
            '<rect class="am-node-box" width="' + n.w + '" height="' + n.h + '" fill="' + fill + '" stroke="' + esc(stroke) + '"/>' +
            accent +
            '<text class="am-node-txt" x="14" y="' + ty + '" fill="' + txtColor + '">' + esc(trunc(n.label, 32)) + "</text>" +
            (n.sub ? '<text class="am-node-sub" x="14" y="34" fill="' + txtColor + '">' + esc(trunc(n.sub, 34)) + "</text>" : "") +
            badge + "</g>";
        }).join("");

        main.innerHTML =
          '<svg class="am-svg" id="am-svg" aria-hidden="true"><g id="am-vp">' + edgesSvg + nodesSvg + "</g></svg>" +
          '<div class="am-hint">Drag to pan &middot; Scroll to zoom &middot; Click + / &minus; to expand</div>' +
          '<div class="am-controls">' +
            '<button type="button" class="am-ctrl" data-act="grow" aria-pressed="' + String(growWeb) + '" style="' + (growWeb ? "background:#166534;color:#fff;border-color:#166534;" : "") + '" title="When on, clicking a node expands it onto this canvas instead of replacing it">Grow Web</button>' +
            '<button type="button" class="am-ctrl" data-act="zi" title="Zoom in">+</button>' +
            '<button type="button" class="am-ctrl" data-act="zo" title="Zoom out">&minus;</button>' +
            '<button type="button" class="am-ctrl" data-act="rl" title="Rotate left">&#8634;</button>' +
            rotSelectHtml(cam.rot) +
            '<button type="button" class="am-ctrl" data-act="rr" title="Rotate right">&#8635;</button>' +
            '<button type="button" class="am-ctrl" data-act="fit" title="Fit to screen">Fit</button>' +
            '<button type="button" class="am-ctrl" data-act="reset" title="Reset view &amp; filter">Reset</button>' +
            '<button type="button" class="am-ctrl" data-act="expall" title="Expand all branches">Expand all</button>' +
            '<button type="button" class="am-ctrl" data-act="col" title="Collapse all">Collapse</button>' +
            '<button type="button" class="am-ctrl" data-act="fs" title="Toggle fullscreen">' + (main.classList.contains("is-fs") ? "\u2715 Exit" : "\u26f6 Full") + "</button>" +
          "</div>";

        var svg = document.getElementById("am-svg"), vp = document.getElementById("am-vp");
        if (autoFit) fitView(lay, vp); else applyTransform(vp);

        var drag = null;
        svg.addEventListener("pointerdown", function (ev) {
          if (ev.target.closest(".am-exp-btn") || ev.target.closest(".am-node-g")) return;
          drag = { sx: ev.clientX, sy: ev.clientY, cx: cam.x, cy: cam.y };
          svg.classList.add("dragging");
          svg.setPointerCapture(ev.pointerId);
        });
        svg.addEventListener("pointermove", function (ev) {
          if (!drag) return;
          var dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy;
          var rad = -(cam.rot || 0) * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
          cam.x = drag.cx + (dx * cs - dy * sn);
          cam.y = drag.cy + (dx * sn + dy * cs);
          applyTransform(vp);
        });
        svg.addEventListener("pointerup", function () { drag = null; svg.classList.remove("dragging"); });
        svg.addEventListener("wheel", function (ev) {
          ev.preventDefault();
          var r = svg.getBoundingClientRect();
          var mx = ev.clientX - r.left, my = ev.clientY - r.top;
          var f = ev.deltaY < 0 ? 1.12 : 0.89;
          var nk = Math.max(0.22, Math.min(2.2, cam.k * f));
          cam.x = mx - (mx - cam.x) * (nk / cam.k);
          cam.y = my - (my - cam.y) * (nk / cam.k);
          cam.k = nk;
          applyTransform(vp);
        }, { passive: false });

        main.querySelector(".am-controls").addEventListener("click", function (ev) {
          var b = ev.target.closest("[data-act]"); if (!b) return;
          var a = b.getAttribute("data-act");
          if (a === "zi") { cam.k = Math.min(2.2, cam.k * 1.2); applyTransform(vp); }
          else if (a === "zo") { cam.k = Math.max(0.22, cam.k / 1.2); applyTransform(vp); }
          else if (a === "rl") { cam.rot = ((cam.rot - 15) % 360 + 360) % 360; applyTransform(vp); syncRotSelect(cam.rot); }
          else if (a === "rr") { cam.rot = (cam.rot + 15) % 360; applyTransform(vp); syncRotSelect(cam.rot); }
          else if (a === "fs") { toggleFs(); }
          else if (a === "fit") { fitView(lay, vp); }
          else if (a === "reset") { q.value = ""; cam.rot = 0; syncRotSelect(0); expanded = { "__root__": true, "__family__": true }; renderCanvas(true); }
          else if (a === "expall") {
            var maxDepth = view === "family" ? 5 : 1;
            (function walk(nd, dp) {
              if (nd.children && nd.children.length && dp <= maxDepth) {
                expanded[nd.key] = true;
                nd.children.forEach(function (ch) { walk(ch, dp + 1); });
              }
            })(root, 0);
            renderCanvas(true);
          }
          else if (a === "col") { expanded = { "__root__": true, "__family__": true }; renderCanvas(true); }
        });
        var rotSel = main.querySelector("[data-rot-sel]");
        if (rotSel) rotSel.addEventListener("change", function () { cam.rot = Number(rotSel.value) || 0; applyTransform(vp); });
      }

      function renderFlags() {
        main.classList.add("flags-mode");
        var term = q.value.trim().toLowerCase();
        var order = { high: 0, medium: 1, low: 2 };
        var list = D.flags.slice().sort(function (a, b) { return (order[a.severity] || 3) - (order[b.severity] || 3); }).filter(function (f) { return !term || (f.asset + " " + f.note + " " + f.kind).toLowerCase().indexOf(term) !== -1; });
        var html = '<p style="font-size:0.875rem;color:var(--text-muted);margin-top:0;">Nothing here has been deleted. Each row is a candidate to review.</p><table class="am-flags"><thead><tr><th>Severity</th><th>Type</th><th>Asset</th><th>Why</th></tr></thead><tbody>';
        list.forEach(function (f) {
          var first = String(f.asset).split(", ")[0];
          var a = N[first] ? '<button type="button" class="am-link" data-id="' + esc(first) + '">' + esc(f.asset) + "</button>" : esc(f.asset);
          html += '<tr class="am-flag-row"><td><span class="am-badge b-' + esc(f.severity) + '">' + esc(f.severity) + "</span></td><td>" + esc(f.kind) + (f.auto ? ' <span class="am-badge b-scan">auto</span>' : "") + "</td><td>" + a + "</td><td>" + esc(f.note) + "</td></tr>";
        });
        main.innerHTML = html + "</tbody></table>";
      }

      function edgeList(list, key, empty) {
        if (!list.length) return '<p style="color:var(--text-muted);">' + empty + "</p>";
        return "<ul>" + list.slice(0, 60).map(function (e) {
          var other = N[e[key]];
          var label = other ? other.label : e[key];
          return '<li><button type="button" class="am-link" data-id="' + esc(e[key]) + '" title="' + esc(e[key]) + '">' + esc(label) + "</button> " + (e.kind !== "consumes" ? '<span class="am-meta">' + esc(e.kind) + "</span> " : "") + '<span class="am-badge b-' + esc(e.evidence) + '">' + esc(e.evidence) + "</span>" + (e.via ? '<div class="am-meta">via ' + esc(e.via) + "</div>" : "") + (e.note ? '<div style="font-size:0.8125rem;color:var(--text-muted);">' + esc(e.note) + "</div>" : "") + "</li>";
        }).join("") + (list.length > 60 ? "<li>+" + (list.length - 60) + " more</li>" : "") + "</ul>";
      }

      function showNode(id) {
        var n = N[id]; if (!n) return;
        selected = id;
        var flags = D.flags.filter(function (f) { return String(f.asset).split(", ").indexOf(id) !== -1; });
        var cat = D.categories.filter(function (c) { return c.id === n.cat; })[0];
        var h = "<h2>" + esc(n.label) + '</h2><div class="am-meta" style="word-break:break-all;">' + esc(n.id) + "</div>";
        h += '<div style="display:flex;flex-wrap:wrap;gap:0.3rem;margin-top:0.5rem;">';
        h += '<span class="am-badge b-scan">' + esc(cat ? cat.label : n.cat) + "</span>";
        if (n.size) h += '<span class="am-badge b-scan">' + kb(n.size) + "</span>";
        if (n.cat !== "external" && n.cat !== "d1") h += n.public ? '<span class="am-badge b-pub">Publicly served</span>' : '<span class="am-badge b-priv">Not served</span>';
        if (n.git) h += '<span class="am-badge ' + (n.git === "committed" ? "b-code" : n.git === "remote" ? "b-git" : "b-likely") + '">git: ' + esc(n.git) + "</span>";
        h += "</div>";
        if (n.note) h += "<p>" + esc(n.note) + "</p>";
        if (flags.length) h += "<h3>Cleanup flags</h3><ul>" + flags.map(function (f) { return '<li><span class="am-badge b-' + esc(f.severity) + '">' + esc(f.kind) + "</span> " + esc(f.note) + "</li>"; }).join("") + "</ul>";
        h += "<h3>Came from (parents)</h3>" + edgeList(lineageIn(id), "from", "No recorded origin.");
        h += "<h3>Fed into (children)</h3>" + edgeList(lineageOut(id), "to", "Nothing derived from it.");
        h += "<h3>Used by (" + usedBy(id).length + ")</h3>" + edgeList(usedBy(id), "to", "No consumers found.");
        h += "<h3>Uses (" + uses(id).length + ")</h3>" + edgeList(uses(id), "from", "No outgoing references.");
        side.innerHTML = h;
        side.scrollTop = 0;
        main.querySelectorAll(".am-node-g.sel").forEach(function (el) { el.classList.remove("sel"); });
        main.querySelectorAll(".am-node-g").forEach(function (el) { if (el.getAttribute("data-id") === id) el.classList.add("sel"); });
      }

      function renderSpiderWeb(autoFit) {
        main.classList.remove("flags-mode");
        var focusId = selected && N[selected] ? selected : "data/plants_master.json";
        var center = N[focusId]; if (!center) return;
        var term = q.value.trim().toLowerCase();
        if (term) {
          var hit = D.nodes.filter(function (n) { return matches(n, term); })[0];
          if (hit) { focusId = hit.id; center = hit; selected = hit.id; }
        }

        // Build columns: in Grow Web mode, keep all opened nodes and expand from each clicked node
        if (!growWeb || !Object.keys(webOpen).length) { webOpen = {}; webOpen[focusId] = 0; }
        else if (webOpen[focusId] === undefined) { webOpen[focusId] = 0; }
        var cols = {}, seen = {}, links = [], linkSeen = {};
        function ensureCol(k) { var ks = String(k); if (!cols[ks]) cols[ks] = []; return ks; }
        function addCol(colNum, id, sub, isC) {
          var n = N[id];
          if (!seen[id]) {
            seen[id] = colNum;
            var ks = ensureCol(colNum);
            cols[ks].push({ id: id, label: n ? n.label : id, sub: sub || (n ? n.cat : ""), color: n ? (CAT_COLOR[n.cat] || "#52796f") : "#52796f", isCenter: !!isC });
          } else if (isC) {
            var ks2 = String(seen[id]);
            (cols[ks2] || []).forEach(function (it) { if (it.id === id) it.isCenter = true; });
          }
        }
        function addLink(from, to, color, label) {
          var k = from + ">" + to;
          if (linkSeen[k]) return;
          linkSeen[k] = true;
          links.push({ from: from, to: to, color: color, label: label });
        }
        Object.keys(webOpen).forEach(function (nid) {
          var c0 = webOpen[nid];
          addCol(c0, nid, N[nid] ? N[nid].cat : "", nid === focusId);
          lineageIn(nid).forEach(function (e) {
            addCol(c0 - 1, e.from, e.kind + (e.via ? " \u00b7 " + String(e.via).split("/").pop() : ""));
            addLink(e.from, nid, "#9c6644", e.kind);
            if (!growWeb) {
              lineageIn(e.from).slice(0, 6).forEach(function (g) {
                addCol(c0 - 2, g.from, g.kind);
                addLink(g.from, e.from, "#b08968", g.kind);
              });
            }
          });
          uses(nid).slice(0, 12).forEach(function (e) {
            addCol(c0 - 1, e.from, "input");
            addLink(e.from, nid, "#52796f", "uses");
          });
          lineageOut(nid).forEach(function (e) {
            addCol(c0 + 1, e.to, e.kind + (e.via ? " \u00b7 " + String(e.via).split("/").pop() : ""));
            addLink(nid, e.to, "#2d6a4f", e.kind);
            if (!growWeb) {
              lineageOut(e.to).slice(0, 6).forEach(function (d) {
                addCol(c0 + 2, d.to, d.kind);
                addLink(e.to, d.to, "#40916c", d.kind);
              });
              usedBy(e.to).slice(0, 6).forEach(function (u) {
                addCol(c0 + 2, u.to, "used by");
                addLink(e.to, u.to, "#264653", "used by");
              });
            }
          });
          usedBy(nid).slice(0, 16).forEach(function (e) {
            addCol(c0 + 1, e.to, "used by");
            addLink(nid, e.to, "#264653", "used by");
          });
        });
        var colOrder = Object.keys(cols).map(Number).sort(function (a, b) { return a - b; }).map(String).filter(function (k) { return cols[k].length > 0; });
        var COL_W = 240, GAP_X = 90, GAP_Y = 14, NODE_H = 44;
        var maxH = 0;
        colOrder.forEach(function (k) {
          var h = cols[k].length * (NODE_H + GAP_Y);
          if (h > maxH) maxH = h;
        });
        maxH = Math.max(maxH, 260);

        var pos = {};
        var flatNodes = [];
        colOrder.forEach(function (k, ci) {
          var list = cols[k];
          var totalH = list.length * NODE_H + (list.length - 1) * GAP_Y;
          var startY = 40 + (maxH - totalH) / 2;
          var x = 30 + ci * (COL_W + GAP_X);
          list.forEach(function (item, i) {
            item.x = x; item.y = startY + i * (NODE_H + GAP_Y); item.w = COL_W; item.h = NODE_H;
            pos[item.id] = item;
            flatNodes.push(item);
          });
        });

        var defs = '<defs><marker id="am-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#52796f"/></marker></defs>';
        var hasPin = Object.keys(pinned).some(function (k) { return pinned[k]; });
        var LINE_STYLE = {
          merged: { c: "#b45309", d: "" },
          enriched: { c: "#b45309", d: "" },
          generated: { c: "#166534", d: "10 4" },
          copied: { c: "#2d6a4f", d: "10 4" },
          stores: { c: "#7f5539", d: "6 3" },
          uses: { c: "#0f766e", d: "3 4" },
          "used by": { c: "#6a4c93", d: "8 3 2 3" }
        };
        var edgesSvg = links.map(function (l) {
          var a = pos[l.from], b = pos[l.to];
          if (!a || !b) return "";
          var x1 = a.x + a.w, y1 = a.y + a.h / 2;
          var x2 = b.x - 3, y2 = b.y + b.h / 2;
          var mx = (x1 + x2) / 2;
          var st = LINE_STYLE[l.label] || { c: l.color || "#52796f", d: "" };
          var pinCol = pinned[l.from] || pinned[l.to] || "";
          var lit = !!pinCol;
          var sw = lit ? "3.2" : (hasPin ? "1.3" : "2");
          var op = lit ? "0.98" : (hasPin ? "0.18" : "0.72");
          var dash = st.d ? ' stroke-dasharray="' + st.d + '"' : "";
          return '<path class="am-edge" stroke="' + esc(lit ? pinCol : st.c) + '"' + dash + ' style="stroke-width:' + sw + ";opacity:" + op + '" marker-end="url(#am-arr)" d="M' + x1 + "," + y1 + " C" + mx + "," + y1 + " " + mx + "," + y2 + " " + x2 + "," + y2 + '"><title>' + esc(l.label) + "</title></path>";
        }).join("");

        var colHeaders = { "-2": "Origins (2 hops back)", "-1": "Came from (Parents)", "0": "Focused Asset", "1": "Fed into & Used by", "2": "Downstream" };
        var hdrSvg = colOrder.map(function (k, ci) {
          var x = 30 + ci * (COL_W + GAP_X);
          return '<text x="' + x + '" y="22" style="font-family:Nunito Sans,sans-serif;font-size:11px;font-weight:800;fill:#52796f;text-transform:uppercase;letter-spacing:0.04em;">' + esc(colHeaders[k] || "") + "</text>";
        }).join("");

        var nodesSvg = flatNodes.map(function (n) {
          var pCol = pinned[n.id] || "";
          var isC = !!pCol;
          var fill = isC ? pCol : "#ffffff";
          var stroke = isC ? pCol : n.color;
          var txt = isC ? "#ffffff" : "#1b2e22";
          var accent = isC ? "" : '<rect x="0" y="0" width="6" height="' + n.h + '" rx="3" fill="' + esc(n.color) + '"/>';
          return '<g class="am-node-g' + (isC ? " sel" : "") + '" transform="translate(' + n.x + "," + n.y + ')" data-id="' + esc(n.id) + '" data-web="1" data-col="' + esc(seen[n.id]) + '">' +
            '<rect class="am-node-box" width="' + n.w + '" height="' + n.h + '" fill="' + fill + '" stroke="' + esc(stroke) + '"/>' +
            accent +
            '<text class="am-node-txt" x="14" y="18" fill="' + txt + '">' + esc(trunc(n.label, 28)) + "</text>" +
            '<text class="am-node-sub" x="14" y="34" fill="' + txt + '">' + esc(trunc(n.sub, 30)) + "</text></g>";
        }).join("");

        var lay = { width: 60 + colOrder.length * (COL_W + GAP_X) - GAP_X, height: maxH + 80 };
        main.innerHTML =
          '<svg class="am-svg" id="am-svg" aria-hidden="true">' + defs + '<g id="am-vp">' + hdrSvg + edgesSvg + nodesSvg + "</g></svg>" +
          '<div class="am-hint"><span style="color:#b45309;font-weight:800;">&#9473; Merged</span> &middot; <span style="color:#166534;font-weight:800;">&#9477; Generated</span> &middot; <span style="color:#0f766e;font-weight:800;">&#8943; Input</span> &middot; <span style="color:#6a4c93;font-weight:800;">&#9476;&#183; Used by</span></div>' +
          '<div class="am-controls">' +
            '<button type="button" class="am-ctrl" data-act="grow" aria-pressed="' + String(growWeb) + '" style="' + (growWeb ? "background:#166534;color:#fff;border-color:#166534;" : "") + '" title="When on, clicking a node expands it onto this canvas instead of replacing it">Grow Web</button>' +
            '<button type="button" class="am-ctrl" data-act="zi" title="Zoom in">+</button>' +
            '<button type="button" class="am-ctrl" data-act="zo" title="Zoom out">&minus;</button>' +
            '<button type="button" class="am-ctrl" data-act="rl" title="Rotate left">&#8634;</button>' +
            rotSelectHtml(cam.rot) +
            '<button type="button" class="am-ctrl" data-act="rr" title="Rotate right">&#8635;</button>' +
            '<button type="button" class="am-ctrl" data-act="fit" title="Fit to screen">Fit</button>' +
            '<button type="button" class="am-ctrl" data-act="reset" title="Reset to default asset &amp; zoom">Reset</button>' +
            '<button type="button" class="am-ctrl" data-act="fs" title="Toggle fullscreen">' + (main.classList.contains("is-fs") ? "\u2715 Exit" : "\u26f6 Full") + "</button>" +
          "</div>";

        var svg = document.getElementById("am-svg"), vp = document.getElementById("am-vp");
        if (autoFit) fitView(lay, vp); else applyTransform(vp);
        var drag = null;
        svg.addEventListener("pointerdown", function (ev) {
          if (ev.target.closest(".am-node-g")) return;
          drag = { sx: ev.clientX, sy: ev.clientY, cx: cam.x, cy: cam.y };
          svg.classList.add("dragging"); svg.setPointerCapture(ev.pointerId);
        });
        svg.addEventListener("pointermove", function (ev) {
          if (!drag) return;
          var dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy;
          var rad = -(cam.rot || 0) * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
          cam.x = drag.cx + (dx * cs - dy * sn); cam.y = drag.cy + (dx * sn + dy * cs); applyTransform(vp);
        });
        svg.addEventListener("pointerup", function () { drag = null; svg.classList.remove("dragging"); });
        svg.addEventListener("wheel", function (ev) {
          ev.preventDefault();
          var r = svg.getBoundingClientRect();
          var mx = ev.clientX - r.left, my = ev.clientY - r.top;
          var f = ev.deltaY < 0 ? 1.12 : 0.89;
          var nk = Math.max(0.22, Math.min(2.2, cam.k * f));
          cam.x = mx - (mx - cam.x) * (nk / cam.k); cam.y = my - (my - cam.y) * (nk / cam.k); cam.k = nk;
          applyTransform(vp);
        }, { passive: false });
        main.querySelector(".am-controls").addEventListener("click", function (ev) {
          var b = ev.target.closest("[data-act]"); if (!b) return;
          var a = b.getAttribute("data-act");
          if (a === "grow") { growWeb = !growWeb; if (!growWeb) { webOpen = {}; } renderSpiderWeb(true); }
          else if (a === "zi") { cam.k = Math.min(2.2, cam.k * 1.2); applyTransform(vp); }
          else if (a === "zo") { cam.k = Math.max(0.22, cam.k / 1.2); applyTransform(vp); }
          else if (a === "rl") { cam.rot = ((cam.rot - 15) % 360 + 360) % 360; applyTransform(vp); syncRotSelect(cam.rot); }
          else if (a === "rr") { cam.rot = (cam.rot + 15) % 360; applyTransform(vp); syncRotSelect(cam.rot); }
          else if (a === "fs") { toggleFs(); }
          else if (a === "fit") { fitView(lay, vp); }
          else if (a === "reset") { q.value = ""; cam.rot = 0; webOpen = {}; pinned = {}; pinIdx = 0; selected = N["data/plants_master.json"] ? "data/plants_master.json" : (D.nodes[0] && D.nodes[0].id); if (selected) { pinNode(selected); showNode(selected); } renderSpiderWeb(true); }
        });
        var wRotSel = main.querySelector("[data-rot-sel]");
        if (wRotSel) wRotSel.addEventListener("change", function () { cam.rot = Number(wRotSel.value) || 0; applyTransform(vp); });
      }

      function renderStatList() {
        main.classList.add("flags-mode");
        var term = q.value.trim().toLowerCase();
        if (statView === "links") {
          var elist = D.edges.filter(function (e) { return !term || (e.from + " " + e.to + " " + e.kind + " " + (e.via || "")).toLowerCase().indexOf(term) !== -1; });
          var h = '<p style="font-size:0.875rem;color:var(--text-muted);margin-top:0;">Showing ' + Math.min(elist.length, 250) + " of " + elist.length + ' links. Click any asset to open it in the Spider Web.</p><table class="am-flags"><thead><tr><th>From</th><th>Relation</th><th>To</th><th>Evidence</th></tr></thead><tbody>';
          elist.slice(0, 250).forEach(function (e) {
            h += '<tr class="am-flag-row"><td><button type="button" class="am-link" data-jump="' + esc(e.from) + '">' + esc(e.from) + "</button></td><td>" + esc(e.kind) + '</td><td><button type="button" class="am-link" data-jump="' + esc(e.to) + '">' + esc(e.to) + '</button></td><td><span class="am-badge b-' + esc(e.evidence) + '">' + esc(e.evidence) + "</span></td></tr>";
          });
          main.innerHTML = h + "</tbody></table>";
          return;
        }
        var nlist = D.nodes.filter(function (n) {
          if (!matches(n, term)) return false;
          if (statView === "d1") return n.id.indexOf("d1:") === 0 && n.id !== "d1:*";
          if (statView === "public") return !!n.public && n.size > 0;
          if (statView === "untracked") return n.git === "untracked";
          return n.cat !== "external" && n.id.indexOf("d1:") !== 0 && n.git !== "deleted";
        }).sort(function (a, b) { return (b.usedBy || 0) - (a.usedBy || 0) || (b.size || 0) - (a.size || 0); });
        var titles = { files: "All files on disk", d1: "D1 database tables", public: "Publicly served files", untracked: "Untracked files (not committed to git)" };
        var html = '<p style="font-size:0.875rem;color:var(--text-muted);margin-top:0;"><strong>' + esc(titles[statView] || statView) + "</strong> (" + nlist.length + '). Click any item to open it in the Spider Web.</p><table class="am-flags"><thead><tr><th>Asset</th><th>Category</th><th>Size</th><th>Status</th><th>Used by</th></tr></thead><tbody>';
        nlist.forEach(function (n) {
          html += '<tr class="am-flag-row"><td><button type="button" class="am-link" data-jump="' + esc(n.id) + '">' + esc(n.id) + "</button></td><td>" + esc(n.cat) + "</td><td>" + (n.size ? kb(n.size) : "&mdash;") + '</td><td><span class="am-badge ' + (n.public ? "b-pub" : "b-priv") + '">' + (n.public ? "public" : "private") + "</span>" + (n.git ? ' <span class="am-badge b-scan">' + esc(n.git) + "</span>" : "") + "</td><td>" + (n.usedBy || 0) + "</td></tr>";
        });
        main.innerHTML = html + "</tbody></table>";
      }

      function makeDonut(items, total, centerLabel) {
        var r = 68, cx = 86, cy = 86, C = 2 * Math.PI * r, off = 0;
        var rings = items.map(function (it) {
          var frac = total ? it.val / total : 0;
          var len = frac * C;
          var seg = '<circle r="' + r + '" cx="' + cx + '" cy="' + cy + '" fill="none" stroke="' + esc(it.color) + '" stroke-width="24" stroke-dasharray="' + len.toFixed(2) + " " + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 ' + cx + " " + cy + ')"' + (it.id ? ' style="cursor:pointer" data-jump="' + esc(it.id) + '"' : "") + '><title>' + esc(it.label) + ": " + (frac * 100).toFixed(1) + "% (" + it.val + ")</title></circle>";
          off += len;
          return seg;
        }).join("");
        var svg = '<svg width="172" height="172" viewBox="0 0 172 172" aria-label="' + esc(centerLabel) + '">' + rings +
          '<text x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" style="font-family:Nunito Sans,sans-serif;font-size:20px;font-weight:800;fill:#1b4332;">' + total + "</text>" +
          '<text x="' + cx + '" y="' + (cy + 14) + '" text-anchor="middle" style="font-family:Nunito Sans,sans-serif;font-size:11px;font-weight:700;fill:#52796f;">' + esc(centerLabel) + "</text></svg>";
        var leg = '<ul class="am-dleg">' + items.map(function (it) {
          var pct = total ? ((it.val / total) * 100).toFixed(1) : "0.0";
          var lbl = it.id ? '<button type="button" class="am-link" style="font-size:0.8125rem;" data-jump="' + esc(it.id) + '">' + esc(it.label) + "</button>" : "<span>" + esc(it.label) + "</span>";
          return '<li><span class="am-dsw" style="background:' + esc(it.color) + '"></span>' + lbl + '<span class="am-dpct">' + pct + '% <span class="am-meta">(' + it.val + ")</span></span></li>";
        }).join("") + "</ul>";
        return '<div class="am-dflex">' + svg + leg + "</div>";
      }

      var usageScope = "data";
      function renderUsage() {
        main.classList.add("flags-mode");
        var pal = ["#166534", "#2d6a4f", "#40916c", "#52b788", "#2a9d8f", "#264653", "#7f5539", "#9c6644", "#c8553d", "#9a7300", "#8d99ae"];
        var isData = usageScope === "data";
        var inMap = {}, outMap = {};
        D.edges.forEach(function (e) {
          if (e.from === e.to) return;
          outMap[e.from] = (outMap[e.from] || 0) + 1;
          inMap[e.to] = (inMap[e.to] || 0) + 1;
        });
        var pool = D.nodes.filter(function (n) {
          if (isData) return n.cat === "plant-data" || n.cat === "datasets" || n.cat === "d1";
          return (n.usedBy || 0) > 0;
        });
        var ranked = pool.slice().sort(function (a, b) {
          var ao = outMap[a.id] || a.usedBy || 0, bo = outMap[b.id] || b.usedBy || 0;
          if (bo !== ao) return bo - ao;
          return (inMap[b.id] || 0) - (inMap[a.id] || 0);
        });
        var totalRefs = ranked.reduce(function (s, n) { return s + (outMap[n.id] || n.usedBy || 0); }, 0);
        var top10 = ranked.slice(0, 10).map(function (n, i) { return { id: n.id, label: n.label, val: outMap[n.id] || n.usedBy || 0, color: pal[i % pal.length] }; });
        var rest = ranked.slice(10).reduce(function (s, n) { return s + (outMap[n.id] || n.usedBy || 0); }, 0);
        if (rest > 0) top10.push({ label: "Other (" + (ranked.length - 10) + " assets)", val: rest, color: "#cbd5cf" });

        var catMap = {};
        ranked.forEach(function (n) { catMap[n.cat] = (catMap[n.cat] || 0) + (outMap[n.id] || n.usedBy || 0); });
        var catItems = Object.keys(catMap).map(function (k) {
          var c = D.categories.filter(function (x) { return x.id === k; })[0];
          return { label: c ? c.label : k, val: catMap[k], color: CAT_COLOR[k] || "#52796f" };
        }).sort(function (a, b) { return b.val - a.val; });

        var scopeBar =
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.85rem;">' +
            '<div style="display:flex;gap:0.4rem;flex-wrap:wrap;">' +
              '<button type="button" class="am-hub' + (isData ? " active" : "") + '" data-usage-scope="data" aria-pressed="' + (isData ? "true" : "false") + '">Data &amp; D1 Vitality (Recommended)</button>' +
              '<button type="button" class="am-hub' + (!isData ? " active" : "") + '" data-usage-scope="all" aria-pressed="' + (!isData ? "true" : "false") + '">All Site Assets</button>' +
            "</div>" +
            '<span class="am-meta">Ranked by downstream consumers (Used By) &amp; upstream inputs (Fed From). Click any row to open in Spider Web.</span>' +
          "</div>";

        var tableRows = ranked.slice(0, 40).map(function (n, idx) {
          var outs = outMap[n.id] || n.usedBy || 0;
          var ins = inMap[n.id] || 0;
          var role = n.cat === "d1" ? "Live D1 Table" : outs >= 15 ? "Core Source" : outs >= 5 ? "Active Dataset" : outs > 0 ? "Supporting" : "Unused / Archive";
          var roleCls = outs >= 15 || n.cat === "d1" ? "adm-badge-green" : outs >= 5 ? "adm-badge-gray" : "adm-badge-amber";
          var why = n.note || (n.cat === "d1" ? "Cloudflare D1 database table" : n.public ? "Publicly served asset" : "Internal / build asset");
          return '<tr>' +
            '<td class="am-meta">' + (idx + 1) + "</td>" +
            '<td><button type="button" class="am-link" data-jump="' + esc(n.id) + '">' + esc(n.label) + '</button><div class="am-meta" style="font-size:0.75rem;"><code>' + esc(n.id) + "</code></div></td>" +
            '<td><span class="adm-badge ' + roleCls + '">' + esc(role) + "</span></td>" +
            '<td style="font-weight:800;color:#166534;">' + outs + "</td>" +
            '<td>' + ins + "</td>" +
            '<td style="white-space:nowrap;">' + esc(kb(n.size) || "—") + "</td>" +
            '<td style="font-size:0.8125rem;color:var(--text-muted);">' + esc(trunc(why, 90)) + "</td>" +
          "</tr>";
        }).join("");

        main.innerHTML =
          scopeBar +
          '<div class="am-donuts">' +
            '<div class="am-dcard"><h3>' + (isData ? "Top 10 Most Vital Data &amp; D1 Assets (%)" : "Top 10 Most Used Assets (%)") + "</h3>" + makeDonut(top10, totalRefs, "consumers") + "</div>" +
            '<div class="am-dcard"><h3>Usage by Category (%)</h3>' + makeDonut(catItems, totalRefs, "consumers") + "</div>" +
          "</div>" +
          '<div style="margin-top:1.1rem;overflow-x:auto;"><table class="am-flags"><thead><tr><th>#</th><th>Asset &amp; Location</th><th>Role</th><th>Used By</th><th>Inputs</th><th>Size</th><th>Why it&apos;s here</th></tr></thead><tbody>' + tableRows + "</tbody></table></div>";
      }

      function getChordStats() {
        var catIds = D.categories.map(function (c) { return c.id; }).filter(function (id) { return id !== "docs" && id !== "app" && id !== "stale"; });
        var catLbl = {}; D.categories.forEach(function (c) { catLbl[c.id] = c.label; });
        var pairCnt = {}, catTotal = {};
        catIds.forEach(function (id) { catTotal[id] = 0; });
        D.edges.forEach(function (e) {
          var a = N[e.from], b = N[e.to];
          if (!a || !b) return;
          var ca = a.cat, cb = b.cat;
          if (catIds.indexOf(ca) === -1 || catIds.indexOf(cb) === -1 || ca === cb) return;
          var k = ca < cb ? ca + "|" + cb : cb + "|" + ca;
          pairCnt[k] = (pairCnt[k] || 0) + 1;
          catTotal[ca] += 1; catTotal[cb] += 1;
        });
        var activeCats = catIds.filter(function (id) { return catTotal[id] > 0; });
        return { activeCats: activeCats, catLbl: catLbl, pairCnt: pairCnt, catTotal: catTotal };
      }

      function bindSvgPanZoom(svg, vp, vbSize, onPick) {
        var c = { x: 0, y: 0, k: 1, rot: 0 }, d = null, moved = false;
        function apply() {
          if (!vp) return;
          var mid = vbSize / 2;
          var r = c.rot ? " rotate(" + c.rot + " " + mid + " " + mid + ")" : "";
          vp.setAttribute("transform", r + " translate(" + c.x + "," + c.y + ") scale(" + c.k + ")");
        }
        svg.addEventListener("pointerdown", function (ev) {
          d = { sx: ev.clientX, sy: ev.clientY, cx: c.x, cy: c.y, target: ev.target };
          moved = false;
          svg.classList.add("dragging");
          svg.setPointerCapture(ev.pointerId);
        });
        svg.addEventListener("pointermove", function (ev) {
          if (!d) return;
          var dx = ev.clientX - d.sx, dy = ev.clientY - d.sy;
          if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
          var r = svg.getBoundingClientRect(), sc = vbSize / (Math.min(r.width, r.height) || vbSize);
          var rad = -(c.rot || 0) * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
          c.x = d.cx + (dx * cs - dy * sn) * sc; c.y = d.cy + (dx * sn + dy * cs) * sc;
          apply();
        });
        svg.addEventListener("pointerup", function () {
          var tgt = d && !moved ? d.target : null;
          d = null; svg.classList.remove("dragging");
          if (tgt && onPick) onPick(tgt);
        });
        svg.addEventListener("wheel", function (ev) {
          ev.preventDefault();
          var f = ev.deltaY < 0 ? 1.15 : 0.87;
          var nk = Math.max(0.55, Math.min(4.5, c.k * f));
          var mid = vbSize / 2;
          c.x = mid - (mid - c.x) * (nk / c.k);
          c.y = mid - (mid - c.y) * (nk / c.k);
          c.k = nk; apply();
        }, { passive: false });
        main.querySelectorAll("[data-cact]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var a = btn.getAttribute("data-cact"), mid = vbSize / 2;
            if (a === "zi") { var nk = Math.min(4.5, c.k * 1.25); c.x = mid - (mid - c.x) * (nk / c.k); c.y = mid - (mid - c.y) * (nk / c.k); c.k = nk; }
            else if (a === "zo") { var nk2 = Math.max(0.55, c.k / 1.25); c.x = mid - (mid - c.x) * (nk2 / c.k); c.y = mid - (mid - c.y) * (nk2 / c.k); c.k = nk2; }
            else if (a === "rl") { c.rot = ((c.rot - 15) % 360 + 360) % 360; syncRotSelect(c.rot); }
            else if (a === "rr") { c.rot = (c.rot + 15) % 360; syncRotSelect(c.rot); }
            else if (a === "fs") { toggleFs(); return; }
            else { c = { x: 0, y: 0, k: 1, rot: 0 }; syncRotSelect(0); }
            apply();
          });
        });
        var cRotSel = main.querySelector("[data-rot-sel]");
        if (cRotSel) cRotSel.addEventListener("change", function () { c.rot = Number(cRotSel.value) || 0; apply(); });
      }

      function showCategoryInSide(cid, catLbl) {
        var list = D.nodes.filter(function (n) { return n.cat === cid; }).sort(function (a, b) { return (b.usedBy || 0) - (a.usedBy || 0); });
        side.innerHTML = "<h2>" + esc(catLbl[cid] || cid) + '</h2><p class="am-meta">' + list.length + ' assets &middot; Click any to follow into Spider Web</p><ul>' +
          list.slice(0, 70).map(function (n) { return '<li><button type="button" class="am-link" data-follow="' + esc(n.id) + '">' + esc(n.label) + '</button> <span class="am-meta">(' + (n.usedBy || 0) + " refs)</span></li>"; }).join("") + "</ul>";
      }

      function renderChord() {
        main.classList.remove("flags-mode");
        var st = getChordStats(), activeCats = st.activeCats, catLbl = st.catLbl, pairCnt = st.pairCnt, catTotal = st.catTotal;
        var grand = activeCats.reduce(function (s, id) { return s + catTotal[id]; }, 0) || 1;
        var gap = 0.045, avail = Math.PI * 2 - activeCats.length * gap;
        var ang = -Math.PI / 2, arcs = {};
        activeCats.forEach(function (id) {
          var span = Math.max(0.08, (catTotal[id] / grand) * avail);
          arcs[id] = { id: id, start: ang, end: ang + span, cur: ang, color: CAT_COLOR[id] || "#2d6a4f", total: catTotal[id] };
          ang += span + gap;
        });
        var cx = 320, cy = 320, R = 225, Ri = 204;
        function pt(r, a) { return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
        function arcPath(r1, r2, a0, a1) {
          var p0 = pt(r2, a0), p1 = pt(r2, a1), p2 = pt(r1, a1), p3 = pt(r1, a0);
          var lg = (a1 - a0) > Math.PI ? 1 : 0;
          return "M" + p0[0].toFixed(1) + "," + p0[1].toFixed(1) + " A" + r2 + "," + r2 + " 0 " + lg + ",1 " + p1[0].toFixed(1) + "," + p1[1].toFixed(1) +
            " L" + p2[0].toFixed(1) + "," + p2[1].toFixed(1) + " A" + r1 + "," + r1 + " 0 " + lg + ",0 " + p3[0].toFixed(1) + "," + p3[1].toFixed(1) + " Z";
        }
        var ribbons = Object.keys(pairCnt).sort(function (a, b) { return pairCnt[b] - pairCnt[a]; }).map(function (k) {
          var parts = k.split("|"), ca = arcs[parts[0]], cb = arcs[parts[1]], w = pairCnt[k];
          if (!ca || !cb) return "";
          var da = (w / ca.total) * (ca.end - ca.start), db = (w / cb.total) * (cb.end - cb.start);
          var a0 = ca.cur, a1 = ca.cur + da; ca.cur = a1;
          var b0 = cb.cur, b1 = cb.cur + db; cb.cur = b1;
          var p0 = pt(Ri, a0), p1 = pt(Ri, a1), q0 = pt(Ri, b0), q1 = pt(Ri, b1);
          var d = "M" + p0[0].toFixed(1) + "," + p0[1].toFixed(1) + " A" + Ri + "," + Ri + " 0 0,1 " + p1[0].toFixed(1) + "," + p1[1].toFixed(1) +
            " Q" + cx + "," + cy + " " + q0[0].toFixed(1) + "," + q0[1].toFixed(1) + " A" + Ri + "," + Ri + " 0 0,1 " + q1[0].toFixed(1) + "," + q1[1].toFixed(1) +
            " Q" + cx + "," + cy + " " + p0[0].toFixed(1) + "," + p0[1].toFixed(1) + " Z";
          return '<path class="am-rib" data-pair="' + esc(k) + '" d="' + d + '" fill="' + esc(ca.color) + '" fill-opacity="0.32" stroke="' + esc(ca.color) + '" stroke-opacity="0.5" stroke-width="0.7" style="cursor:pointer"><title>' + esc(catLbl[parts[0]] + " \u2194 " + catLbl[parts[1]] + ": " + w + " links") + "</title></path>";
        }).join("");
        var arcSvg = activeCats.map(function (id) {
          var a = arcs[id], mid = (a.start + a.end) / 2, lp = pt(R + 16, mid), deg = (mid * 180 / Math.PI), flip = deg > 90 || deg < -90, rot = flip ? deg + 180 : deg;
          return '<g class="am-arc-g" data-cat="' + esc(id) + '" style="cursor:pointer">' +
            '<path d="' + arcPath(Ri, R, a.start, a.end) + '" fill="' + esc(a.color) + '"><title>' + esc(catLbl[id] + ": " + a.total + " cross-category links") + "</title></path>" +
            '<text x="' + lp[0].toFixed(1) + '" y="' + lp[1].toFixed(1) + '" text-anchor="' + (flip ? "end" : "start") + '" dominant-baseline="central" transform="rotate(' + rot.toFixed(1) + " " + lp[0].toFixed(1) + " " + lp[1].toFixed(1) + ')" style="font-family:Nunito Sans,sans-serif;font-size:12px;font-weight:800;fill:#1b2e22;">' + esc(catLbl[id].split(" (")[0]) + "</text></g>";
        }).join("");

        main.innerHTML =
          '<svg class="am-svg" id="am-chord-svg" viewBox="0 0 640 640" aria-hidden="true"><g id="am-chord-vp">' + ribbons + arcSvg + "</g></svg>" +
          '<div class="am-hint">Drag anywhere to pan &middot; Scroll to zoom &middot; Hover or click any arc/ribbon</div>' +
          '<div class="am-controls"><button type="button" class="am-ctrl" data-cact="zi" title="Zoom in">+</button><button type="button" class="am-ctrl" data-cact="zo" title="Zoom out">&minus;</button><button type="button" class="am-ctrl" data-cact="rl" title="Rotate left">&#8634;</button>' + rotSelectHtml(0) + '<button type="button" class="am-ctrl" data-cact="rr" title="Rotate right">&#8635;</button><button type="button" class="am-ctrl" data-cact="fit" title="Reset view">Fit</button><button type="button" class="am-ctrl" data-cact="fs" title="Toggle fullscreen">' + (main.classList.contains("is-fs") ? "\u2715 Exit" : "\u26f6 Full") + "</button></div>";

        bindSvgPanZoom(document.getElementById("am-chord-svg"), document.getElementById("am-chord-vp"), 640, function (tgt) {
          var ag = tgt.closest(".am-arc-g");
          if (ag) { showCategoryInSide(ag.getAttribute("data-cat"), catLbl); return; }
          var rb = tgt.closest(".am-rib");
          if (rb) {
            var p = rb.getAttribute("data-pair").split("|");
            var hits = D.edges.filter(function (e) {
              var a = N[e.from], b = N[e.to];
              return a && b && ((a.cat === p[0] && b.cat === p[1]) || (a.cat === p[1] && b.cat === p[0]));
            });
            side.innerHTML = "<h2>" + esc(catLbl[p[0]] + " \u2194 " + catLbl[p[1]]) + '</h2><p class="am-meta">' + hits.length + ' links &middot; Click any asset to follow</p><ul>' +
              hits.slice(0, 70).map(function (e) {
                var a = N[e.from], b = N[e.to];
                return '<li><button type="button" class="am-link" data-follow="' + esc(e.from) + '">' + esc(a ? a.label : e.from) + '</button> &rarr; <button type="button" class="am-link" data-follow="' + esc(e.to) + '">' + esc(b ? b.label : e.to) + "</button></li>";
              }).join("") + "</ul>";
          }
        });
        main.querySelectorAll(".am-arc-g").forEach(function (g) {
          g.addEventListener("mouseenter", function () {
            var cid = g.getAttribute("data-cat");
            main.querySelectorAll(".am-rib").forEach(function (r) {
              var p = r.getAttribute("data-pair").split("|");
              var hit = p[0] === cid || p[1] === cid;
              r.setAttribute("fill-opacity", hit ? "0.88" : "0.03");
              r.setAttribute("stroke-opacity", hit ? "1" : "0.04");
              r.setAttribute("stroke-width", hit ? "2.4" : "0.3");
            });
          });
          g.addEventListener("mouseleave", function () {
            main.querySelectorAll(".am-rib").forEach(function (r) {
              r.setAttribute("fill-opacity", "0.32");
              r.setAttribute("stroke-opacity", "0.5");
              r.setAttribute("stroke-width", "0.7");
            });
          });
        });
        main.querySelectorAll(".am-rib").forEach(function (r) {
          r.addEventListener("mouseenter", function () {
            main.querySelectorAll(".am-rib").forEach(function (o) {
              var hit = o === r;
              o.setAttribute("fill-opacity", hit ? "0.9" : "0.05");
              o.setAttribute("stroke-opacity", hit ? "1" : "0.06");
              o.setAttribute("stroke-width", hit ? "2.6" : "0.3");
            });
          });
          r.addEventListener("mouseleave", function () {
            main.querySelectorAll(".am-rib").forEach(function (o) {
              o.setAttribute("fill-opacity", "0.32");
              o.setAttribute("stroke-opacity", "0.5");
              o.setAttribute("stroke-width", "0.7");
            });
          });
        });
      }

      function renderRadar() {
        main.classList.remove("flags-mode");
        var st = getChordStats(), activeCats = st.activeCats, catLbl = st.catLbl, catTotal = st.catTotal;
        var rcx = 320, rcy = 320, rR = 215;
        var maxFiles = Math.max.apply(null, activeCats.map(function (id) { var c = D.categories.filter(function (x) { return x.id === id; })[0]; return c ? c.count : 1; })) || 1;
        var maxLinks = Math.max.apply(null, activeCats.map(function (id) { return catTotal[id]; })) || 1;
        var rings = [0.25, 0.5, 0.75, 1].map(function (f) {
          var pts = activeCats.map(function (_, i) {
            var a = -Math.PI / 2 + (i / activeCats.length) * Math.PI * 2;
            return (rcx + rR * f * Math.cos(a)).toFixed(1) + "," + (rcy + rR * f * Math.sin(a)).toFixed(1);
          }).join(" ");
          return '<polygon points="' + pts + '" fill="none" stroke="#d4e3da" stroke-width="1.2"/>';
        }).join("");
        function radarPoly(fn, stroke, fill, seriesLabel) {
          var pts = [], dots = [];
          activeCats.forEach(function (id, i) {
            var a = -Math.PI / 2 + (i / activeCats.length) * Math.PI * 2;
            var raw = fn(id);
            var v = Math.max(0.08, raw.frac);
            var x = (rcx + rR * v * Math.cos(a)).toFixed(1), y = (rcy + rR * v * Math.sin(a)).toFixed(1);
            pts.push(x + "," + y);
            dots.push('<circle class="am-rdot" data-cat="' + esc(id) + '" cx="' + x + '" cy="' + y + '" r="8.5" fill="' + stroke + '" stroke="#fff" stroke-width="2" style="cursor:pointer"><title>' + esc(catLbl[id] + " \u2014 " + seriesLabel + ": " + raw.val) + "</title></circle>");
          });
          return { poly: '<polygon points="' + pts.join(" ") + '" fill="' + fill + '" fill-opacity="0.22" stroke="' + stroke + '" stroke-width="2.5" pointer-events="none"/>', dots: dots.join("") };
        }
        var spokes = activeCats.map(function (id, i) {
          var a = -Math.PI / 2 + (i / activeCats.length) * Math.PI * 2;
          var x2 = rcx + rR * Math.cos(a), y2 = rcy + rR * Math.sin(a);
          var lx = rcx + (rR + 30) * Math.cos(a), ly = rcy + (rR + 30) * Math.sin(a);
          return '<g class="am-rdot" data-cat="' + esc(id) + '" style="cursor:pointer">' +
            '<line x1="' + rcx + '" y1="' + rcy + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="transparent" stroke-width="18"/>' +
            '<line x1="' + rcx + '" y1="' + rcy + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="#cfe3d6" stroke-width="1.3"/>' +
            '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="middle" dominant-baseline="central" style="font-family:Nunito Sans,sans-serif;font-size:12px;font-weight:800;fill:#1b4332;">' + esc(catLbl[id].split(" (")[0]) + "</text></g>";
        }).join("");
        var pf = radarPoly(function (id) { var c = D.categories.filter(function (x) { return x.id === id; })[0]; var v = c ? c.count : 0; return { val: v, frac: v / maxFiles }; }, "#2d6a4f", "#52b788", "Files");
        var pl = radarPoly(function (id) { var v = catTotal[id] || 0; return { val: v, frac: v / maxLinks }; }, "#c8553d", "#e76f51", "Cross-Category Links");

        main.innerHTML =
          '<svg class="am-svg" id="am-radar-svg" viewBox="0 0 640 640" aria-hidden="true"><g id="am-radar-vp">' + rings + pf.poly + pl.poly + spokes + pf.dots + pl.dots + "</g></svg>" +
          '<div class="am-hint"><span style="color:#2d6a4f;font-weight:800;">&#9632; Files</span> &nbsp; <span style="color:#c8553d;font-weight:800;">&#9632; Links</span> &middot; Drag to pan &middot; Click any spoke, label, or dot</div>' +
          '<div class="am-controls"><button type="button" class="am-ctrl" data-cact="zi" title="Zoom in">+</button><button type="button" class="am-ctrl" data-cact="zo" title="Zoom out">&minus;</button><button type="button" class="am-ctrl" data-cact="rl" title="Rotate left">&#8634;</button>' + rotSelectHtml(0) + '<button type="button" class="am-ctrl" data-cact="rr" title="Rotate right">&#8635;</button><button type="button" class="am-ctrl" data-cact="fit" title="Reset view">Fit</button><button type="button" class="am-ctrl" data-cact="fs" title="Toggle fullscreen">' + (main.classList.contains("is-fs") ? "\u2715 Exit" : "\u26f6 Full") + "</button></div>";

        bindSvgPanZoom(document.getElementById("am-radar-svg"), document.getElementById("am-radar-vp"), 640, function (tgt) {
          var d = tgt.closest(".am-rdot");
          if (d) showCategoryInSide(d.getAttribute("data-cat"), catLbl);
        });
      }

      function render(autoFit) {
        if (statView) renderStatList();
        else if (view === "chord") renderChord();
        else if (view === "radar") renderRadar();
        else if (view === "usage") renderUsage();
        else if (view === "flags") renderFlags();
        else if (view === "web") renderSpiderWeb(autoFit);
        else renderCanvas(autoFit);
      }

      document.addEventListener("click", function (ev) {
        var us = ev.target.closest("[data-usage-scope]");
        if (us && main.contains(us)) {
          usageScope = us.getAttribute("data-usage-scope") || "data";
          renderUsage();
          return;
        }
        var exp = ev.target.closest("[data-exp]");
        if (exp && main.contains(exp)) {
          var k = exp.getAttribute("data-exp");
          expanded[k] = !expanded[k];
          renderCanvas(false);
          return;
        }
        var g = ev.target.closest(".am-node-g");
        if (g && main.contains(g)) {
          var id = g.getAttribute("data-id");
          var gk = g.getAttribute("data-key");
          if (id) {
            if (g.getAttribute("data-web")) {
              if (growWeb) {
                if (pinned[id]) {
                  delete pinned[id];
                  if (Object.keys(webOpen).length > 1) delete webOpen[id];
                }
                else { pinNode(id); if (webOpen[id] === undefined) webOpen[id] = Number(g.getAttribute("data-col")) || 0; }
              } else {
                pinned = {}; pinIdx = 0; pinNode(id);
              }
            }
            focusAsset(id, true);
            if (g.getAttribute("data-web")) renderSpiderWeb(!growWeb);
          } else if (gk) { expanded[gk] = !expanded[gk]; renderCanvas(false); }
          return;
        }
        var b = ev.target.closest("[data-id]");
        if (b && (main.contains(b) || side.contains(b))) {
          focusAsset(b.getAttribute("data-id"), true);
          if (view === "web") renderSpiderWeb(true);
          return;
        }
        var hb = ev.target.closest("[data-hub]");
        if (hb) {
          statView = null; view = "web"; q.value = ""; webOpen = {}; pinned = {}; pinIdx = 0; pinNode(hb.getAttribute("data-hub"));
          document.querySelectorAll("button.am-stat").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
          document.querySelectorAll(".am-tab").forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-view") === "web")); });
          focusAsset(hb.getAttribute("data-hub"), true);
          render(true);
          return;
        }
        var flw = ev.target.closest("[data-follow]");
        if (flw) {
          var fid = flw.getAttribute("data-follow");
          navHist.push("__view__:" + view);
          statView = null; view = "web";
          document.querySelectorAll("button.am-stat").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
          document.querySelectorAll(".am-tab").forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-view") === "web")); });
          focusAsset(fid, false);
          render(true);
          return;
        }
        var bk = ev.target.closest("[data-back]");
        if (bk && navHist.length) {
          var prev = navHist.pop();
          statView = null;
          document.querySelectorAll("button.am-stat").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
          if (prev.indexOf("__view__:") === 0) {
            view = prev.slice(9);
            document.querySelectorAll(".am-tab").forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-view") === view)); });
            renderHubs(); render(true);
          } else {
            view = "web";
            document.querySelectorAll(".am-tab").forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-view") === "web")); });
            focusAsset(prev, false);
            render(true);
          }
          return;
        }
        var st = ev.target.closest("[data-stat]");
        if (st) {
          var sKey = st.getAttribute("data-stat");
          if (sKey === "flags") {
            statView = null; view = "flags";
            document.querySelectorAll(".am-tab").forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-view") === "flags")); });
            document.querySelectorAll("button.am-stat").forEach(function (x) { x.setAttribute("aria-pressed", String(x === st)); });
            render(true);
            return;
          }
          statView = (statView === sKey) ? null : sKey;
          document.querySelectorAll("button.am-stat").forEach(function (x) { x.setAttribute("aria-pressed", String(statView === x.getAttribute("data-stat"))); });
          render(true);
          return;
        }
        var jmp = ev.target.closest("[data-jump]");
        if (jmp && main.contains(jmp)) {
          var jid = jmp.getAttribute("data-jump");
          statView = null; view = "web"; selected = jid;
          document.querySelectorAll("button.am-stat").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
          document.querySelectorAll(".am-tab").forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-view") === "web")); });
          showNode(jid); render(true);
          return;
        }
        var tab = ev.target.closest(".am-tab");
        if (tab) {
          statView = null;
          view = tab.getAttribute("data-view");
          document.querySelectorAll("button.am-stat").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
          document.querySelectorAll(".am-tab").forEach(function (x) { x.setAttribute("aria-pressed", String(x === tab)); });
          render(true);
        }
      });

      var timer; q.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(function () { render(true); }, 180); });
      if (selected) pinNode(selected);
      renderHubs();
      render(true);
      if (selected) showNode(selected);
    })();
    </script>`,
  });
}
