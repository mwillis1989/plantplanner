import type { AuthUser } from "../lib/auth";
import { ADMIN_STYLES, adminLayoutPwaOptions, renderAdminNav, renderAdminPwaHead } from "./admin";
import { renderLayout } from "./layout";

export function renderAdminPlanFeaturesPage(params: { user: AuthUser; isAdminOrigin?: boolean }): string {
  const isAdminOrigin = Boolean(params.isAdminOrigin);
  return renderLayout({
    title: "Admin Plan Features",
    user: params.user,
    noIndex: true,
    ...adminLayoutPwaOptions(isAdminOrigin),
    extraHead: `${renderAdminPwaHead(isAdminOrigin)}${ADMIN_STYLES}<style>
      .pf-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; border: 1px solid var(--border-soft); border-radius: 12px; }
      .pf-table { width: 100%; min-width: 640px; border-collapse: collapse; font-size: 0.875rem; }
      .pf-table th, .pf-table td { padding: 0.6rem 0.75rem; border-bottom: 1px solid var(--border-soft); text-align: left; vertical-align: middle; }
      .pf-table thead th { position: sticky; top: 0; background: #f3f7f1; color: #1f4d2b; font-size: 0.8125rem; text-transform: uppercase; letter-spacing: 0.04em; }
      .pf-table th.pf-tier, .pf-table td.pf-cell { text-align: center; min-width: 140px; }
      .pf-group td { background: #e8f0e4; color: #1f4d2b; font-weight: 800; font-size: 0.8125rem; text-transform: uppercase; letter-spacing: 0.05em; }
      .pf-label { font-weight: 700; color: #1f3a28; }
      .pf-desc { color: var(--text-muted); font-size: 0.8125rem; margin-top: 0.15rem; }
      .pf-note { color: #8a5a2b; font-size: 0.75rem; margin-top: 0.15rem; }
      .pf-cellwrap { display: inline-flex; align-items: center; gap: 0.35rem; }
      .pf-switch { width: 44px; height: 24px; border-radius: 999px; border: 1px solid #9bb59a; background: #d9e2d6; position: relative; cursor: pointer; padding: 0; }
      .pf-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,0.2); transition: left 0.15s; }
      .pf-switch[aria-pressed="true"] { background: #2f6b3a; border-color: #2f6b3a; }
      .pf-switch[aria-pressed="true"]::after { left: 22px; }
      .pf-step { display: inline-flex; align-items: center; border: 1px solid #b9c9b5; border-radius: 8px; overflow: hidden; }
      .pf-step button { border: 0; background: #eef3eb; width: 28px; height: 30px; cursor: pointer; font-size: 1rem; color: #1f4d2b; }
      .pf-step input { width: 64px; border: 0; text-align: center; font-size: 0.875rem; height: 30px; }
      .pf-select { border: 1px solid #b9c9b5; border-radius: 8px; height: 30px; font-size: 0.875rem; padding: 0 0.4rem; }
      .pf-unl { font-size: 0.75rem; color: var(--text-muted); display: inline-flex; align-items: center; gap: 0.2rem; }
      .pf-dot { width: 8px; height: 8px; border-radius: 50%; background: transparent; flex: none; }
      .pf-dot.mod { background: #a8642a; }
      .pf-dot.dirty { background: #2f6b3a; }
      .pf-reset { border: 0; background: none; cursor: pointer; color: #7a6a55; padding: 2px; visibility: hidden; }
      .pf-reset.show { visibility: visible; }
      .pf-savebar { position: sticky; bottom: 0; display: flex; gap: 0.6rem; align-items: center; justify-content: flex-end; padding: 0.75rem; background: #fffdf8; border-top: 1px solid var(--border-soft); margin-top: 0.75rem; border-radius: 12px; }
      .pf-savebar .pf-count { margin-right: auto; font-size: 0.875rem; color: #1f3a28; }
      .pf-legend { display: flex; gap: 1rem; flex-wrap: wrap; font-size: 0.8125rem; color: var(--text-muted); margin-bottom: 0.6rem; }
      .pf-legend span { display: inline-flex; align-items: center; gap: 0.3rem; }
    </style>`,
    body: `<div class="adm-wrap">
      <div class="adm-app-header">
        <div>
          <h1 style="margin:0;font-size:1.65rem;color:var(--hdr-primary);">Plan Features</h1>
          <p style="margin:0.2rem 0 0 0;color:var(--text-muted);font-size:0.875rem;">Choose what each plan includes. Changes apply within a minute, no deploy needed. Admins always get everything.</p>
        </div>
      </div>
      ${renderAdminNav("features", isAdminOrigin)}
      <section class="adm-card">
        <div class="pf-legend"><span><i class="pf-dot mod"></i>Changed from default</span><span><i class="pf-dot dirty"></i>Unsaved edit</span></div>
        <div class="pf-scroll"><table class="pf-table" id="pf-table"><thead id="pf-head"></thead><tbody id="pf-body"><tr><td>Loading…</td></tr></tbody></table></div>
        <div class="pf-savebar">
          <span class="pf-count" id="pf-count" aria-live="polite">No unsaved changes</span>
          <button type="button" class="adm-btn" id="pf-discard" disabled>Discard</button>
          <button type="button" class="adm-btn adm-btn-primary" id="pf-save" disabled>Save changes</button>
        </div>
      </section>
    </div>
    <script>
    (function () {
      var state = { features: [], tiers: [], groups: [], overrides: {}, edits: {} };
      var RESET_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>';
      function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
      function ck(t, k) { return t + '|' + k; }
      function defOf(f, t) { return f.defaults[t] !== undefined ? f.defaults[t] : f.defaults.free; }
      function saved(f, t) { var o = state.overrides[t] && state.overrides[t][f.key]; return o !== undefined ? o : defOf(f, t); }
      function current(f, t) { var e = state.edits[ck(t, f.key)]; return e !== undefined ? e : saved(f, t); }
      function control(f, t) {
        var v = current(f, t), id = 'pf-' + t + '-' + f.key;
        if (f.type === 'bool') return '<button type="button" class="pf-switch" data-t="' + t + '" data-k="' + f.key + '" aria-pressed="' + (v ? 'true' : 'false') + '" aria-label="' + esc(f.label) + ' for ' + t + '"></button>';
        if (f.type === 'enum') return '<select class="pf-select" data-t="' + t + '" data-k="' + f.key + '" aria-label="' + esc(f.label) + ' for ' + t + '">' + f.allowed.map(function (a) { return '<option value="' + a + '"' + (a === v ? ' selected' : '') + '>' + a + (f.unit ? ' ' + f.unit : '') + '</option>'; }).join('') + '</select>';
        var unl = v === -1;
        var h = '<span class="pf-step"><button type="button" data-step="-1" data-t="' + t + '" data-k="' + f.key + '" aria-label="Decrease"' + (unl ? ' disabled' : '') + '>&minus;</button><input id="' + id + '" type="number" inputmode="numeric" data-t="' + t + '" data-k="' + f.key + '" value="' + (unl ? '' : v) + '"' + (unl ? ' disabled placeholder="&infin;"' : '') + ' min="' + (f.min || 0) + '" max="' + (f.max || '') + '" aria-label="' + esc(f.label) + ' for ' + t + '"><button type="button" data-step="1" data-t="' + t + '" data-k="' + f.key + '" aria-label="Increase"' + (unl ? ' disabled' : '') + '>+</button></span>';
        if (f.allowUnlimited) h += ' <label class="pf-unl"><input type="checkbox" data-unl="1" data-t="' + t + '" data-k="' + f.key + '"' + (unl ? ' checked' : '') + '>No limit</label>';
        return h;
      }
      function render() {
        document.getElementById('pf-head').innerHTML = '<tr><th>Feature</th>' + state.tiers.map(function (t) { return '<th class="pf-tier">' + esc(t.name) + '</th>'; }).join('') + '</tr>';
        var rows = '';
        state.groups.forEach(function (g) {
          var fs = state.features.filter(function (f) { return f.group === g; });
          if (!fs.length) return;
          rows += '<tr class="pf-group"><td colspan="' + (state.tiers.length + 1) + '">' + esc(g) + '</td></tr>';
          fs.forEach(function (f) {
            rows += '<tr><td><div class="pf-label">' + esc(f.label) + (f.unit && f.type !== 'enum' ? ' <span class="pf-desc">(' + esc(f.unit) + ')</span>' : '') + '</div><div class="pf-desc">' + esc(f.description) + '</div>' + (f.note ? '<div class="pf-note">' + esc(f.note) + '</div>' : '') + '</td>';
            state.tiers.forEach(function (t) {
              var isMod = state.overrides[t.id] && state.overrides[t.id][f.key] !== undefined && state.overrides[t.id][f.key] !== defOf(f, t.id);
              var dirty = state.edits[ck(t.id, f.key)] !== undefined;
              rows += '<td class="pf-cell"><span class="pf-cellwrap"><i class="pf-dot' + (dirty ? ' dirty' : isMod ? ' mod' : '') + '" title="' + (dirty ? 'Unsaved edit' : isMod ? 'Changed from default (' + defOf(f, t.id) + ')' : '') + '"></i>' + control(f, t.id) + '<button type="button" class="pf-reset' + (isMod || dirty ? ' show' : '') + '" data-reset="1" data-t="' + t.id + '" data-k="' + f.key + '" title="Reset to default" aria-label="Reset ' + esc(f.label) + ' for ' + t.id + ' to default">' + RESET_SVG + '</button></span></td>';
            });
            rows += '</tr>';
          });
        });
        document.getElementById('pf-body').innerHTML = rows;
        var n = Object.keys(state.edits).length;
        document.getElementById('pf-count').textContent = n ? n + ' unsaved change' + (n === 1 ? '' : 's') : 'No unsaved changes';
        document.getElementById('pf-save').disabled = !n;
        document.getElementById('pf-discard').disabled = !n;
      }
      function feat(k) { return state.features.find(function (f) { return f.key === k; }); }
      function setEdit(t, k, v) { var f = feat(k); if (v === saved(f, t)) delete state.edits[ck(t, k)]; else state.edits[ck(t, k)] = v; render(); }
      function clampNum(f, n) { if (!isFinite(n)) n = f.min || 0; if (f.min !== undefined) n = Math.max(f.min, n); if (f.max !== undefined) n = Math.min(f.max, n); return Math.round(n); }
      function load() {
        return fetch('/api/admin/plan-features', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
          if (!d || !d.features) throw new Error((d && d.error) || 'Load failed');
          state.features = d.features; state.tiers = d.tiers; state.groups = d.groups; state.overrides = d.overrides || {}; state.edits = {};
          render();
        }).catch(function (e) { document.getElementById('pf-body').innerHTML = '<tr><td>' + esc(e.message) + '</td></tr>'; });
      }
      var body = document.getElementById('pf-body');
      body.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        var t = b.dataset.t, k = b.dataset.k, f = feat(k); if (!f) return;
        if (b.classList.contains('pf-switch')) return setEdit(t, k, !current(f, t));
        if (b.dataset.step) return setEdit(t, k, clampNum(f, Number(current(f, t)) + Number(b.dataset.step)));
        if (b.dataset.reset) {
          if (state.edits[ck(t, k)] !== undefined && !(state.overrides[t] && state.overrides[t][k] !== undefined)) { delete state.edits[ck(t, k)]; return render(); }
          if (!confirm('Reset ' + f.label + ' for ' + t + ' to its default?')) return;
          fetch('/api/admin/plan-features/reset', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId: t, key: k }) }).then(function (r) { return r.json(); }).then(load);
        }
      });
      body.addEventListener('change', function (e) {
        var el = e.target, t = el.dataset.t, k = el.dataset.k, f = feat(k); if (!f) return;
        if (el.dataset.unl) return setEdit(t, k, el.checked ? -1 : clampNum(f, Number(defOf(f, t)) === -1 ? 100 : Number(defOf(f, t))));
        if (el.tagName === 'SELECT') return setEdit(t, k, Number(el.value));
        if (el.type === 'number') return setEdit(t, k, clampNum(f, Number(el.value)));
      });
      document.getElementById('pf-discard').addEventListener('click', function () { state.edits = {}; render(); });
      document.getElementById('pf-save').addEventListener('click', function () {
        var changes = Object.keys(state.edits).map(function (c) { var p = c.split('|'); return { planId: p[0], key: p[1], value: state.edits[c] }; });
        var btn = this; btn.disabled = true; btn.textContent = 'Saving…';
        fetch('/api/admin/plan-features', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changes: changes }) })
          .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Save failed'); return d; }); })
          .then(function () { btn.textContent = 'Save changes'; return load(); })
          .catch(function (e) { btn.textContent = 'Save changes'; btn.disabled = false; alert(e.message); });
      });
      window.addEventListener('beforeunload', function (e) { if (Object.keys(state.edits).length) { e.preventDefault(); e.returnValue = ''; } });
      load();
    })();
    </script>`,
  });
}
