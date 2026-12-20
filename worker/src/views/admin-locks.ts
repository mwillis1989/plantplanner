import type { AuthUser } from "../lib/auth";
import type { ContentLockRow } from "../lib/locks";
import { ADMIN_STYLES, adminLayoutPwaOptions, renderAdminPwaHead } from "./admin";
import { escapeHtml, renderLayout } from "./layout";

const COMMON_PAGES: Array<{ path: string; label: string }> = [
  { path: "/greenhouse.html", label: "Greenhouse Designer (/greenhouse.html)" },
  { path: "/garden.html", label: "Garden Bed Designer (/garden.html)" },
  { path: "/calculators.html", label: "Grower Calculators (/calculators.html)" },
  { path: "/plant-planner.html", label: "BC Native Plant Field Guide (/plant-planner.html)" },
  { path: "/plants.html", label: "Complete Flora Explorer (/plants.html)" },
  { path: "/bios.html", label: "Beneficials & Biocontrol Guide (/bios.html)" },
  { path: "/calendar.html", label: "Planting Calendar (/calendar.html)" },
  { path: "/articles.html", label: "Field Notes & Research (/articles.html)" },
  { path: "/orders.html", label: "Plant Shop (/orders.html)" },
  { path: "/flora-index.html", label: "Flora Index (/flora-index.html)" },
  { path: "/latin.html", label: "Botanical Latin (/latin.html)" },
  { path: "/this-week.html", label: "This Week in the Garden (/this-week.html)" },
];

export function renderAdminLocksPage(params: {
  user: AuthUser;
  locks: ContentLockRow[];
  adminNavHtml: string;
  isAdminOrigin?: boolean;
}): string {
  const { user, locks, adminNavHtml } = params;
  const isAdminOrigin = Boolean(params.isAdminOrigin);

  const pageOptions = COMMON_PAGES.map(
    (p) => `<option value="${escapeHtml(p.path)}">${escapeHtml(p.label)}</option>`,
  ).join("");

  const rowsHtml =
    locks.length === 0
      ? `<tr id="locks-empty-row"><td colspan="6" style="text-align:center;color:var(--text-muted);padding:1.5rem;">No content locks yet. Add one above or use the on-page Admin Lock Bar while browsing the site.</td></tr>`
      : locks
          .map((lock) => {
            const isEnabled = Boolean(lock.enabled);
            const scopeBadge =
              lock.scope === "page"
                ? `<span class="lck-badge lck-badge-page">Whole Page</span>`
                : `<span class="lck-badge lck-badge-el">Element</span>`;
            const targetDetail =
              lock.scope === "element"
                ? `<div class="lck-selector"><code>${escapeHtml(lock.selector)}</code></div>`
                : "";
            const openHref =
              lock.path === "*" ? "/" : escapeHtml(lock.path);
            return `<tr data-lock-id="${escapeHtml(lock.id)}">
              <td>
                <button type="button" class="lck-switch${isEnabled ? " on" : ""}" data-action="toggle" aria-pressed="${isEnabled ? "true" : "false"}" title="Toggle lock on/off">
                  <span class="lck-switch-knob"></span>
                  <span class="lck-switch-label">${isEnabled ? "Locked" : "Off"}</span>
                </button>
              </td>
              <td>${scopeBadge}</td>
              <td>
                <a class="lck-path-link" href="${openHref}" target="_blank" rel="noopener">${escapeHtml(lock.path)}</a>
                ${targetDetail}
              </td>
              <td>
                <select class="lck-mode-select" data-action="mode" aria-label="Display mode">
                  <option value="overlay"${lock.display_mode === "overlay" ? " selected" : ""}>Overlay / Lock Screen</option>
                  <option value="hide"${lock.display_mode === "hide" ? " selected" : ""}>Hide Completely</option>
                </select>
              </td>
              <td>
                <input type="text" class="lck-input" data-field="label" value="${escapeHtml(lock.label)}" placeholder="Optional title" />
                <input type="text" class="lck-input lck-input-sub" data-field="message" value="${escapeHtml(lock.message)}" placeholder="Optional custom message" />
              </td>
              <td class="lck-actions-cell">
                <button type="button" class="lck-btn lck-btn-save" data-action="save">Save</button>
                <button type="button" class="lck-btn lck-btn-del" data-action="delete">Delete</button>
              </td>
            </tr>`;
          })
          .join("");

  const extraCss = `
    .adm-nav { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.5rem; border-bottom: 1px solid var(--border-soft); padding-bottom: 0.75rem; }
    .adm-tab { padding: 0.5rem 0.9rem; border-radius: 8px; text-decoration: none; color: var(--text-muted); font-weight: 600; font-size: 0.9rem; }
    .adm-tab:hover { background: var(--surface-alt); color: var(--text-main); }
    .adm-tab.active { background: #175226; color: #ffffff; }
    .lck-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 12px; padding: 1.25rem; margin-bottom: 1.25rem; }
    .lck-card h2 { margin: 0 0 0.35rem; font-size: 1.15rem; color: var(--text-main); }
    .lck-sub { margin: 0 0 1rem; font-size: 0.9rem; color: var(--text-muted); }
    .lck-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.75rem; align-items: end; }
    .lck-field label { display: block; font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--hdr-secondary); margin-bottom: 0.3rem; }
    .lck-field input, .lck-field select { width: 100%; padding: 0.55rem 0.65rem; border: 1px solid var(--border-soft); border-radius: 8px; font-size: 0.9rem; background: var(--card-bg); color: var(--text-main); box-sizing: border-box; }
    .lck-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.35rem; padding: 0.5rem 0.9rem; border-radius: 8px; border: 1px solid transparent; font-weight: 600; font-size: 0.85rem; cursor: pointer; }
    .lck-btn-primary { background: #175226; color: #fff; }
    .lck-btn-primary:hover { background: #1b4332; }
    .lck-btn-save { background: rgba(22, 101, 52, 0.14); color: var(--hdr-primary); border-color: rgba(22, 101, 52, 0.3); }
    .lck-btn-save:hover { background: rgba(22, 101, 52, 0.24); }
    .lck-btn-del { background: rgba(185, 28, 28, 0.1); color: #dc2626; border-color: rgba(220, 38, 38, 0.3); }
    .lck-btn-del:hover { background: rgba(185, 28, 28, 0.18); }
    .lck-table-wrap { overflow-x: auto; }
    .lck-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    .lck-table th, .lck-table td { text-align: left; padding: 0.7rem 0.6rem; border-bottom: 1px solid var(--border-soft); vertical-align: top; }
    .lck-table th { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
    .lck-badge { display: inline-block; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .lck-badge-page { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
    .lck-badge-el { background: rgba(22, 101, 52, 0.14); color: var(--hdr-primary); border: 1px solid rgba(22, 101, 52, 0.3); }
    .lck-path-link { font-weight: 600; color: var(--hdr-primary); text-decoration: none; }
    .lck-path-link:hover { text-decoration: underline; }
    .lck-selector { margin-top: 0.25rem; font-size: 0.78rem; color: var(--text-muted); word-break: break-all; }
    .lck-input { width: 100%; min-width: 170px; padding: 0.35rem 0.5rem; border: 1px solid var(--border-soft); border-radius: 6px; font-size: 0.84rem; background: var(--card-bg); color: var(--text-main); box-sizing: border-box; }
    .lck-input-sub { margin-top: 0.3rem; font-size: 0.8rem; }
    .lck-mode-select { padding: 0.4rem 0.5rem; border: 1px solid var(--border-soft); border-radius: 6px; font-size: 0.84rem; background: var(--card-bg); color: var(--text-main); }
    .lck-actions-cell { white-space: nowrap; display: flex; gap: 0.35rem; }
    .lck-switch { display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.3rem 0.65rem; border-radius: 999px; border: 1px solid var(--border-soft); background: var(--page-bg); color: var(--text-muted); font-weight: 700; font-size: 0.78rem; cursor: pointer; }
    .lck-switch.on { background: #175226; border-color: #175226; color: #ffffff; }
    .lck-switch-knob { width: 10px; height: 10px; border-radius: 999px; background: currentColor; }
    .lck-status { margin-top: 0.65rem; font-size: 0.86rem; font-weight: 600; min-height: 1.2em; }
    .lck-status.ok { color: var(--hdr-primary); }
    .lck-status.err { color: #dc2626; }
    html.dark-mode .lck-badge-page, body.dark-mode .lck-badge-page { background: rgba(217, 119, 6, 0.22); color: #fcd34d; border-color: rgba(252, 211, 77, 0.35); }
    html.dark-mode .lck-btn-del, body.dark-mode .lck-btn-del { color: #fca5a5; }
  `;

  const body = `
    <div style="width:100%;max-width:1180px;margin:0 auto;padding:1.25rem 1rem 3rem;">
      <header style="margin-bottom:1rem;">
        <h1 style="margin:0 0 0.25rem;color:#1b4332;font-size:1.65rem;">Access Locks</h1>
        <p style="margin:0;color:var(--text-muted);font-size:0.95rem;">Lock any page or page section for non-subscribers. Pro, Lifetime, Admin, and Curator accounts bypass locks automatically.</p>
      </header>
      ${adminNavHtml}

      <section class="lck-card" aria-labelledby="add-lock-heading">
        <h2 id="add-lock-heading">Add or Update a Lock</h2>
        <p class="lck-sub">Tip: You can also lock pages or click-to-pick elements directly while browsing the site using the floating <strong>Admin Lock Bar</strong>.</p>
        <form id="lck-create-form" class="lck-form-grid">
          <div class="lck-field">
            <label for="lck-scope">Scope</label>
            <select id="lck-scope" name="scope">
              <option value="page">Whole Page</option>
              <option value="element">Page Element (CSS Selector)</option>
            </select>
          </div>
          <div class="lck-field">
            <label for="lck-path-preset">Quick Page Picker</label>
            <select id="lck-path-preset">
              <option value="">Choose a page...</option>
              ${pageOptions}
              <option value="*">All Pages (* — element locks only)</option>
            </select>
          </div>
          <div class="lck-field">
            <label for="lck-path">Page Path</label>
            <input id="lck-path" name="path" type="text" placeholder="/greenhouse.html" required />
          </div>
          <div class="lck-field" id="lck-selector-wrap" style="display:none;">
            <label for="lck-selector">CSS Selector</label>
            <input id="lck-selector" name="selector" type="text" placeholder="#solar-panel or .pro-section" />
          </div>
          <div class="lck-field">
            <label for="lck-mode">When Locked</label>
            <select id="lck-mode" name="displayMode">
              <option value="overlay">Overlay / Lock Screen</option>
              <option value="hide">Hide Completely</option>
            </select>
          </div>
          <div class="lck-field">
            <label for="lck-label">Title (Optional)</label>
            <input id="lck-label" name="label" type="text" placeholder="Subscriber-Only Tool" />
          </div>
          <div class="lck-field">
            <label for="lck-message">Message (Optional)</label>
            <input id="lck-message" name="message" type="text" placeholder="Upgrade to Pro to unlock..." />
          </div>
          <div class="lck-field">
            <button type="submit" class="lck-btn lck-btn-primary" style="width:100%;">Save Lock</button>
          </div>
        </form>
        <div id="lck-create-status" class="lck-status" role="status" aria-live="polite"></div>
      </section>

      <section class="lck-card" aria-labelledby="active-locks-heading">
        <h2 id="active-locks-heading">Configured Locks (${locks.length})</h2>
        <div class="lck-table-wrap">
          <table class="lck-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Scope</th>
                <th>Target</th>
                <th>Display</th>
                <th>Title &amp; Message</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="lck-table-body">
              ${rowsHtml}
            </tbody>
          </table>
        </div>
        <div id="lck-table-status" class="lck-status" role="status" aria-live="polite"></div>
      </section>
    </div>

    <script>
      (function () {
        var scopeEl = document.getElementById('lck-scope');
        var selectorWrap = document.getElementById('lck-selector-wrap');
        var presetEl = document.getElementById('lck-path-preset');
        var pathEl = document.getElementById('lck-path');
        var createForm = document.getElementById('lck-create-form');
        var createStatus = document.getElementById('lck-create-status');
        var tableBody = document.getElementById('lck-table-body');
        var tableStatus = document.getElementById('lck-table-status');

        function setStatus(el, msg, isErr) {
          if (!el) return;
          el.textContent = msg;
          el.className = 'lck-status ' + (isErr ? 'err' : 'ok');
        }

        if (scopeEl && selectorWrap) {
          scopeEl.addEventListener('change', function () {
            selectorWrap.style.display = scopeEl.value === 'element' ? '' : 'none';
          });
        }

        if (presetEl && pathEl) {
          presetEl.addEventListener('change', function () {
            if (presetEl.value) pathEl.value = presetEl.value;
          });
        }

        if (createForm) {
          createForm.addEventListener('submit', async function (e) {
            e.preventDefault();
            var payload = {
              scope: scopeEl.value,
              path: pathEl.value.trim(),
              selector: (document.getElementById('lck-selector').value || '').trim(),
              displayMode: document.getElementById('lck-mode').value,
              label: (document.getElementById('lck-label').value || '').trim(),
              message: (document.getElementById('lck-message').value || '').trim(),
              enabled: true
            };
            try {
              var res = await fetch('/api/admin/locks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
              });
              var data = await res.json();
              if (!res.ok) {
                setStatus(createStatus, data.error || 'Could not save lock.', true);
                return;
              }
              setStatus(createStatus, 'Lock saved! Reloading list...', false);
              window.location.reload();
            } catch (err) {
              setStatus(createStatus, 'Network error saving lock.', true);
            }
          });
        }

        if (tableBody) {
          tableBody.addEventListener('click', async function (e) {
            var btn = e.target.closest('button[data-action]');
            if (!btn) return;
            var row = btn.closest('tr[data-lock-id]');
            if (!row) return;
            var id = row.getAttribute('data-lock-id');
            var action = btn.getAttribute('data-action');

            if (action === 'toggle') {
              var nextEnabled = btn.getAttribute('aria-pressed') !== 'true';
              try {
                var res = await fetch('/api/admin/locks/' + encodeURIComponent(id), {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ enabled: nextEnabled })
                });
                if (!res.ok) throw new Error('Failed');
                btn.setAttribute('aria-pressed', nextEnabled ? 'true' : 'false');
                btn.classList.toggle('on', nextEnabled);
                var lbl = btn.querySelector('.lck-switch-label');
                if (lbl) lbl.textContent = nextEnabled ? 'Locked' : 'Off';
                setStatus(tableStatus, nextEnabled ? 'Lock enabled.' : 'Lock turned off.', false);
              } catch (err) {
                setStatus(tableStatus, 'Failed to toggle lock.', true);
              }
            } else if (action === 'save') {
              var modeSel = row.querySelector('select[data-action="mode"]');
              var labelIn = row.querySelector('input[data-field="label"]');
              var msgIn = row.querySelector('input[data-field="message"]');
              try {
                var res2 = await fetch('/api/admin/locks/' + encodeURIComponent(id), {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    displayMode: modeSel ? modeSel.value : 'overlay',
                    label: labelIn ? labelIn.value : '',
                    message: msgIn ? msgIn.value : ''
                  })
                });
                if (!res2.ok) throw new Error('Failed');
                setStatus(tableStatus, 'Lock updated.', false);
              } catch (err) {
                setStatus(tableStatus, 'Failed to update lock.', true);
              }
            } else if (action === 'delete') {
              try {
                var res3 = await fetch('/api/admin/locks/' + encodeURIComponent(id), {
                  method: 'DELETE'
                });
                if (!res3.ok) throw new Error('Failed');
                row.remove();
                setStatus(tableStatus, 'Lock deleted.', false);
              } catch (err) {
                setStatus(tableStatus, 'Failed to delete lock.', true);
              }
            }
          });
        }
      })();
    </script>
  `;

  return renderLayout({
    title: "Admin Access Locks",
    description: "Manage subscriber content locks across West Coast Plant Project.",
    user,
    activeNav: "admin",
    body,
    ...adminLayoutPwaOptions(isAdminOrigin),
    extraHead: `${renderAdminPwaHead(isAdminOrigin)}${ADMIN_STYLES}`,
    extraCss,
    noIndex: true,
  });
}
