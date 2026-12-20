(function () {
  "use strict";

  var payload = window.__WCPP_LOCKS__;
  if (!payload || typeof payload !== "object") return;

  var PREVIEW_KEY = "wcpp_admin_lock_preview_free";
  var COLLAPSE_KEY = "wcpp_admin_lock_bar_collapsed";
  var isAdmin = Boolean(payload.isAdmin);
  var canBypass = Boolean(payload.canBypass);
  var currentPath = payload.path || window.location.pathname || "/";
  var locks = Array.isArray(payload.locks) ? payload.locks.slice() : [];
  var sessionUser =
    window.__WCPP_SESSION__ && typeof window.__WCPP_SESSION__ === "object"
      ? window.__WCPP_SESSION__
      : null;

  var SVG_LOCK =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
  var SVG_UNLOCK =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg>';
  var SVG_CROSSHAIR =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><line x1="22" y1="12" x2="18" y2="12"></line><line x1="6" y1="12" x2="2" y2="12"></line><line x1="12" y1="6" x2="12" y2="2"></line><line x1="12" y1="22" x2="12" y2="18"></line></svg>';
  var SVG_EYE =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  var SVG_SLIDERS =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line></svg>';

  function isPreviewingFree() {
    if (!isAdmin) return false;
    try {
      return sessionStorage.getItem(PREVIEW_KEY) === "1";
    } catch {
      return false;
    }
  }

  function setPreviewingFree(val) {
    try {
      if (val) sessionStorage.setItem(PREVIEW_KEY, "1");
      else sessionStorage.removeItem(PREVIEW_KEY);
    } catch {}
  }

  function shouldEnforceLocks() {
    if (isAdmin) return isPreviewingFree();
    return !canBypass;
  }

  function injectStyles() {
    if (document.getElementById("wcpp-locks-style")) return;
    var style = document.createElement("style");
    style.id = "wcpp-locks-style";
    style.textContent = [
      ".wcpp-lock-hidden { display: none !important; }",
      ".wcpp-lock-host { position: relative !important; min-height: 110px; overflow: hidden; border-radius: 10px; }",
      ".wcpp-lock-host > :not(.wcpp-lock-overlay) { filter: blur(5px) !important; pointer-events: none !important; user-select: none !important; opacity: 0.45 !important; }",
      ".wcpp-lock-overlay { position: absolute; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(244, 249, 245, 0.78); backdrop-filter: blur(3px); }",
      ".wcpp-lock-overlay-card { max-width: 380px; width: 100%; background: #ffffff; border: 1px solid #b7e4c7; border-radius: 14px; padding: 1.15rem 1.25rem; text-align: center; box-shadow: 0 8px 24px rgba(23, 82, 38, 0.14); font-family: system-ui, -apple-system, sans-serif; color: #1b4332; }",
      ".wcpp-lock-overlay-icon { width: 38px; height: 38px; margin: 0 auto 0.5rem; border-radius: 999px; background: #d8f3dc; color: #175226; display: inline-flex; align-items: center; justify-content: center; }",
      ".wcpp-lock-overlay-title { margin: 0 0 0.35rem; font-size: 1rem; font-weight: 700; color: #1b4332; }",
      ".wcpp-lock-overlay-msg { margin: 0 0 0.85rem; font-size: 0.86rem; line-height: 1.45; color: #374151; }",
      ".wcpp-lock-overlay-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; }",
      ".wcpp-lock-cta { display: inline-flex; align-items: center; justify-content: center; padding: 0.48rem 0.95rem; border-radius: 8px; font-size: 0.84rem; font-weight: 600; text-decoration: none; }",
      ".wcpp-lock-cta-primary { background: #175226; color: #ffffff !important; }",
      ".wcpp-lock-cta-primary:hover { background: #1b4332; }",
      ".wcpp-lock-cta-secondary { background: #f8faf8; color: #1b4332 !important; border: 1px solid #cbd5e1; }",
      ".wcpp-lock-page-preview { position: fixed; inset: 0; z-index: 2147482000; background: rgba(244, 249, 245, 0.96); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 1.5rem; }",
      ".wcpp-admin-lockbar { position: fixed; right: 14px; bottom: calc(max(14px, env(safe-area-inset-bottom)) + 52px); z-index: 2147483000; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 6px 10px; background: #1b4332; color: #ecfdf5; border: 1px solid #2d6a4f; border-radius: 999px; box-shadow: 0 8px 22px rgba(0,0,0,0.22); font-family: system-ui, -apple-system, sans-serif; font-size: 12.5px; max-width: calc(100vw - 28px); }",
      ".wcpp-admin-lockbar.collapsed { padding: 6px 10px; }",
      "@media (max-width: 640px) { .wcpp-admin-lockbar:not(.collapsed) { border-radius: 18px; } }",
      ".wcpp-alb-btn { display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.08); color: #ecfdf5; font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: none; white-space: nowrap; }",
      ".wcpp-alb-btn:hover { background: rgba(255,255,255,0.18); }",
      ".wcpp-alb-btn[aria-pressed='true'] { background: #fef3c7; color: #92400e; border-color: #f59e0b; }",
      ".wcpp-alb-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: #d8f3dc; color: #175226; font-size: 11px; font-weight: 700; }",
      ".wcpp-alb-picker-outline { outline: 2.5px dashed #f59e0b !important; outline-offset: 2px !important; cursor: crosshair !important; }",
      ".wcpp-alb-popover { position: fixed; right: 14px; bottom: calc(max(14px, env(safe-area-inset-bottom)) + 106px); z-index: 2147483001; width: 320px; max-width: calc(100vw - 28px); background: #ffffff; color: #1b4332; border: 1px solid #b7e4c7; border-radius: 14px; padding: 14px; box-shadow: 0 16px 40px rgba(0,0,0,0.24); font-family: system-ui, -apple-system, sans-serif; }",
      ".wcpp-alb-popover h3 { margin: 0 0 6px; font-size: 14px; color: #1b4332; }",
      ".wcpp-alb-popover code { display: block; font-size: 11.5px; background: #f1f5f9; padding: 5px 7px; border-radius: 6px; margin-bottom: 8px; word-break: break-all; color: #334155; }",
      ".wcpp-alb-popover input, .wcpp-alb-popover select { width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 7px; font-size: 12.5px; margin-bottom: 8px; }",
      ".wcpp-alb-pop-actions { display: flex; gap: 6px; flex-wrap: wrap; }",
      ".wcpp-alb-pop-btn { flex: 1; padding: 6px 10px; border-radius: 7px; border: 1px solid #175226; background: #175226; color: #fff; font-weight: 600; font-size: 12px; cursor: pointer; }",
      ".wcpp-alb-pop-btn.sec { background: #f8faf8; color: #1b4332; border-color: #cbd5e1; }",
      ".wcpp-alb-pop-btn.danger { background: #fff5f5; color: #b91c1c; border-color: #fecaca; }",
    ].join("\n");
    document.head.appendChild(style);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clearAppliedLocks() {
    var overlays = document.querySelectorAll(".wcpp-lock-overlay");
    for (var i = 0; i < overlays.length; i++) overlays[i].remove();
    var hosts = document.querySelectorAll(".wcpp-lock-host");
    for (var j = 0; j < hosts.length; j++) {
      hosts[j].classList.remove("wcpp-lock-host");
      hosts[j].removeAttribute("data-wcpp-lock-applied");
    }
    var hidden = document.querySelectorAll(".wcpp-lock-hidden");
    for (var k = 0; k < hidden.length; k++) {
      hidden[k].classList.remove("wcpp-lock-hidden");
      hidden[k].removeAttribute("data-wcpp-lock-applied");
    }
    var preview = document.getElementById("wcpp-lock-page-preview");
    if (preview) preview.remove();
  }

  function applyLocks() {
    clearAppliedLocks();
    if (!shouldEnforceLocks()) return;

    var activeLocks = locks.filter(function (l) {
      return Boolean(l.enabled);
    });
    if (activeLocks.length === 0) return;

    // Admin preview for whole-page lock
    var pageLock = activeLocks.find(function (l) {
      return l.scope === "page" && l.path === currentPath;
    });
    if (pageLock && isAdmin && isPreviewingFree()) {
      var prev = document.createElement("div");
      prev.id = "wcpp-lock-page-preview";
      prev.className = "wcpp-lock-page-preview";
      prev.innerHTML =
        '<div class="wcpp-lock-overlay-card" style="max-width:460px;padding:1.75rem;">' +
        '<div class="wcpp-lock-overlay-icon">' + SVG_LOCK + "</div>" +
        '<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#2d6a4f;margin-bottom:4px;">Previewing as Non-Subscriber</div>' +
        '<h2 class="wcpp-lock-overlay-title" style="font-size:1.3rem;">' +
        escapeHtml(pageLock.label || "Subscriber-Only Tool & Guide") +
        "</h2>" +
        '<p class="wcpp-lock-overlay-msg">' +
        escapeHtml(
          pageLock.message ||
            "This page is currently locked for non-subscribers. Pro & Lifetime members have full access.",
        ) +
        "</p>" +
        '<div class="wcpp-lock-overlay-actions">' +
        '<a class="wcpp-lock-cta wcpp-lock-cta-primary" href="/pricing">Upgrade to Pro</a>' +
        "</div></div>";
      document.body.appendChild(prev);
      return;
    }

    var loginHref = "/login?callbackUrl=" + encodeURIComponent(currentPath);
    for (var i = 0; i < activeLocks.length; i++) {
      var lock = activeLocks[i];
      if (lock.scope !== "element" || !lock.selector) continue;
      var nodes;
      try {
        nodes = document.querySelectorAll(lock.selector);
      } catch {
        continue;
      }
      for (var n = 0; n < nodes.length; n++) {
        var el = nodes[n];
        if (el.closest(".wcpp-admin-lockbar, .wcpp-alb-popover")) continue;
        if (lock.displayMode === "hide") {
          el.classList.add("wcpp-lock-hidden");
          el.setAttribute("data-wcpp-lock-applied", lock.id);
        } else {
          el.classList.add("wcpp-lock-host");
          el.setAttribute("data-wcpp-lock-applied", lock.id);
          var overlay = document.createElement("div");
          overlay.className = "wcpp-lock-overlay";
          overlay.setAttribute("role", "region");
          overlay.setAttribute("aria-label", lock.label || "Subscriber-only section");
          overlay.innerHTML =
            '<div class="wcpp-lock-overlay-card">' +
            '<div class="wcpp-lock-overlay-icon">' + SVG_LOCK + "</div>" +
            '<p class="wcpp-lock-overlay-title">' +
            escapeHtml(lock.label || "Subscribers Only") +
            "</p>" +
            '<p class="wcpp-lock-overlay-msg">' +
            escapeHtml(
              lock.message ||
                "Upgrade to West Coast Plant Project Pro to unlock this section.",
            ) +
            "</p>" +
            '<div class="wcpp-lock-overlay-actions">' +
            '<a class="wcpp-lock-cta wcpp-lock-cta-primary" href="/pricing">Upgrade to Pro</a>' +
            (sessionUser
              ? ""
              : '<a class="wcpp-lock-cta wcpp-lock-cta-secondary" href="' +
                escapeHtml(loginHref) +
                '">Sign In</a>') +
            "</div></div>";
          el.appendChild(overlay);
        }
      }
    }
  }

  function buildSelector(el) {
    if (!el || el === document.body || el === document.documentElement) return "";
    if (el.id && /^[a-zA-Z][\w-]*$/.test(el.id)) {
      return "#" + el.id;
    }
    var parts = [];
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && cur !== document.body && depth < 4) {
      var tag = cur.tagName.toLowerCase();
      if (cur.id && /^[a-zA-Z][\w-]*$/.test(cur.id)) {
        parts.unshift("#" + cur.id);
        break;
      }
      var cls = "";
      if (cur.classList && cur.classList.length) {
        var usable = [];
        for (var i = 0; i < cur.classList.length; i++) {
          var c = cur.classList[i];
          if (
            c.indexOf("wcpp-alb-") === 0 ||
            c.indexOf("wcpp-lock-") === 0 ||
            c.length > 40
          ) {
            continue;
          }
          if (/^[a-zA-Z_-][\w-]*$/.test(c)) usable.push(c);
          if (usable.length === 2) break;
        }
        if (usable.length) cls = "." + usable.join(".");
      }
      var part = tag + cls;
      if (cur.parentElement) {
        var siblings = cur.parentElement.children;
        var same = 0;
        var idx = 0;
        for (var s = 0; s < siblings.length; s++) {
          if (siblings[s].tagName === cur.tagName) {
            same++;
            if (siblings[s] === cur) idx = same;
          }
        }
        if (same > 1 && !cls) {
          part += ":nth-of-type(" + idx + ")";
        }
      }
      parts.unshift(part);
      cur = cur.parentElement;
      depth++;
    }
    return parts.join(" > ");
  }

  function initAdminLockBar() {
    if (!isAdmin) return;
    if (document.getElementById("wcpp-admin-lockbar")) return;

    var pickerActive = false;
    var hoveredEl = null;
    var popoverEl = null;
    var collapsed = false;
    try {
      collapsed = localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {}

    var bar = document.createElement("div");
    bar.id = "wcpp-admin-lockbar";
    bar.className = "wcpp-admin-lockbar" + (collapsed ? " collapsed" : "");
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Admin Content Lock Controls");
    document.body.appendChild(bar);

    function getPageLock() {
      return locks.find(function (l) {
        return l.scope === "page" && l.path === currentPath;
      });
    }

    function countActiveLocks() {
      return locks.filter(function (l) {
        return Boolean(l.enabled);
      }).length;
    }

    function closePopover() {
      if (popoverEl) {
        popoverEl.remove();
        popoverEl = null;
      }
    }

    function stopPicker() {
      pickerActive = false;
      if (hoveredEl) {
        hoveredEl.classList.remove("wcpp-alb-picker-outline");
        hoveredEl = null;
      }
      document.removeEventListener("mouseover", onPickerOver, true);
      document.removeEventListener("click", onPickerClick, true);
      document.removeEventListener("keydown", onPickerKey, true);
      renderBar();
    }

    function onPickerOver(e) {
      if (!pickerActive) return;
      var target = e.target;
      if (!target || target.closest(".wcpp-admin-lockbar, .wcpp-alb-popover")) return;
      if (hoveredEl && hoveredEl !== target) {
        hoveredEl.classList.remove("wcpp-alb-picker-outline");
      }
      hoveredEl = target;
      hoveredEl.classList.add("wcpp-alb-picker-outline");
    }

    function onPickerKey(e) {
      if (e.key === "Escape") {
        stopPicker();
        closePopover();
      }
    }

    function onPickerClick(e) {
      if (!pickerActive) return;
      var target = e.target;
      if (!target || target.closest(".wcpp-admin-lockbar, .wcpp-alb-popover")) return;
      e.preventDefault();
      e.stopPropagation();
      var selector = buildSelector(target);
      stopPicker();
      if (selector) {
        openElementPopover(selector);
      }
    }

    function openElementPopover(selector) {
      closePopover();
      var existing = locks.find(function (l) {
        return l.scope === "element" && l.path === currentPath && l.selector === selector;
      });

      popoverEl = document.createElement("div");
      popoverEl.className = "wcpp-alb-popover";
      popoverEl.innerHTML =
        "<h3>" +
        (existing ? "Edit Element Lock" : "Lock Selected Element") +
        "</h3>" +
        "<code>" +
        escapeHtml(selector) +
        "</code>" +
        '<input type="text" id="wcpp-alb-pop-label" placeholder="Optional title (e.g. Pro Calculator)" value="' +
        escapeHtml(existing ? existing.label : "") +
        '" />' +
        '<select id="wcpp-alb-pop-mode">' +
        '<option value="overlay"' +
        (!existing || existing.displayMode === "overlay" ? " selected" : "") +
        ">Overlay (Blur + Upgrade CTA)</option>" +
        '<option value="hide"' +
        (existing && existing.displayMode === "hide" ? " selected" : "") +
        ">Hide Completely</option>" +
        "</select>" +
        '<div class="wcpp-alb-pop-actions">' +
        '<button type="button" class="wcpp-alb-pop-btn" id="wcpp-alb-pop-save">' +
        (existing && existing.enabled ? "Update Lock" : "Lock Element") +
        "</button>" +
        (existing
          ? '<button type="button" class="wcpp-alb-pop-btn danger" id="wcpp-alb-pop-del">Remove</button>'
          : "") +
        '<button type="button" class="wcpp-alb-pop-btn sec" id="wcpp-alb-pop-cancel">Cancel</button>' +
        "</div>";
      document.body.appendChild(popoverEl);

      document.getElementById("wcpp-alb-pop-cancel").onclick = closePopover;
      document.getElementById("wcpp-alb-pop-save").onclick = async function () {
        var labelVal = document.getElementById("wcpp-alb-pop-label").value.trim();
        var modeVal = document.getElementById("wcpp-alb-pop-mode").value;
        try {
          var res = await fetch("/api/admin/locks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              scope: "element",
              path: currentPath,
              selector: selector,
              label: labelVal,
              displayMode: modeVal,
              enabled: true,
            }),
          });
          var data = await res.json();
          if (res.ok && data.lock) {
            upsertLocalLock(data.lock);
            closePopover();
            renderBar();
            applyLocks();
          }
        } catch {}
      };
      var delBtn = document.getElementById("wcpp-alb-pop-del");
      if (delBtn && existing) {
        delBtn.onclick = async function () {
          try {
            var res = await fetch(
              "/api/admin/locks/" + encodeURIComponent(existing.id),
              { method: "DELETE" },
            );
            if (res.ok) {
              locks = locks.filter(function (l) {
                return l.id !== existing.id;
              });
              closePopover();
              renderBar();
              applyLocks();
            }
          } catch {}
        };
      }
    }

    function upsertLocalLock(row) {
      var mapped = {
        id: row.id,
        scope: row.scope,
        path: row.path,
        selector: row.selector || "",
        label: row.label || "",
        message: row.message || "",
        displayMode: row.display_mode === "hide" ? "hide" : "overlay",
        enabled: Boolean(row.enabled),
      };
      var idx = locks.findIndex(function (l) {
        return l.id === mapped.id;
      });
      if (idx >= 0) locks[idx] = mapped;
      else locks.push(mapped);
    }

    function renderBar() {
      var pageLock = getPageLock();
      var pageLocked = Boolean(pageLock && pageLock.enabled);
      var previewOn = isPreviewingFree();
      var activeCount = countActiveLocks();

      if (collapsed) {
        bar.className = "wcpp-admin-lockbar collapsed";
        bar.innerHTML =
          '<button type="button" class="wcpp-alb-btn" data-alb="expand" aria-pressed="false" title="Expand Admin Lock Controls">' +
          (pageLocked ? SVG_LOCK : SVG_UNLOCK) +
          '<span>Locks</span><span class="wcpp-alb-badge">' +
          activeCount +
          "</span></button>";
        return;
      }

      bar.className = "wcpp-admin-lockbar";
      bar.innerHTML =
        '<button type="button" class="wcpp-alb-btn" data-alb="toggle-page" aria-pressed="' +
        (pageLocked ? "true" : "false") +
        '" title="Toggle whole-page lock for non-subscribers">' +
        (pageLocked ? SVG_LOCK : SVG_UNLOCK) +
        "<span>" +
        (pageLocked ? "Page Locked" : "Lock Page") +
        "</span></button>" +
        '<button type="button" class="wcpp-alb-btn" data-alb="pick" aria-pressed="' +
        (pickerActive ? "true" : "false") +
        '" title="Click any section or button on this page to lock it">' +
        SVG_CROSSHAIR +
        "<span>" +
        (pickerActive ? "Picking..." : "Pick Element") +
        "</span></button>" +
        '<button type="button" class="wcpp-alb-btn" data-alb="preview" aria-pressed="' +
        (previewOn ? "true" : "false") +
        '" title="Preview this page as a non-subscriber">' +
        SVG_EYE +
        "<span>" +
        (previewOn ? "Exit Preview" : "Preview Free") +
        "</span></button>" +
        '<a class="wcpp-alb-btn" href="/admin/locks" title="Manage all locks in Admin Console">' +
        SVG_SLIDERS +
        '<span>All</span><span class="wcpp-alb-badge">' +
        activeCount +
        "</span></a>" +
        '<button type="button" class="wcpp-alb-btn" data-alb="collapse" aria-label="Minimize lock bar" title="Minimize">&times;</button>';
    }

    bar.addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-alb]");
      if (!btn) return;
      var action = btn.getAttribute("data-alb");

      if (action === "collapse") {
        collapsed = true;
        try {
          localStorage.setItem(COLLAPSE_KEY, "1");
        } catch {}
        stopPicker();
        closePopover();
        renderBar();
        return;
      }
      if (action === "expand") {
        collapsed = false;
        try {
          localStorage.removeItem(COLLAPSE_KEY);
        } catch {}
        try {
          window.dispatchEvent(new CustomEvent("wcpp:floating-bar-open", { detail: { source: "locks" } }));
        } catch {}
        renderBar();
        return;
      }
      if (action === "preview") {
        setPreviewingFree(!isPreviewingFree());
        renderBar();
        applyLocks();
        return;
      }
      if (action === "pick") {
        if (pickerActive) {
          stopPicker();
        } else {
          closePopover();
          pickerActive = true;
          document.addEventListener("mouseover", onPickerOver, true);
          document.addEventListener("click", onPickerClick, true);
          document.addEventListener("keydown", onPickerKey, true);
          renderBar();
        }
        return;
      }
      if (action === "toggle-page") {
        var existing = getPageLock();
        try {
          if (existing) {
            var nextEnabled = !existing.enabled;
            var res = await fetch(
              "/api/admin/locks/" + encodeURIComponent(existing.id),
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ enabled: nextEnabled }),
              },
            );
            var data = await res.json();
            if (res.ok && data.lock) {
              upsertLocalLock(data.lock);
              renderBar();
              applyLocks();
            }
          } else {
            var res2 = await fetch("/api/admin/locks", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                scope: "page",
                path: currentPath,
                displayMode: "overlay",
                enabled: true,
              }),
            });
            var data2 = await res2.json();
            if (res2.ok && data2.lock) {
              upsertLocalLock(data2.lock);
              renderBar();
              applyLocks();
            }
          }
        } catch {}
      }
    });

    window.addEventListener("wcpp:floating-bar-open", function (ev) {
      if (window.innerWidth > 640) return;
      if (ev && ev.detail && ev.detail.source === "locks") return;
      if (!collapsed) {
        collapsed = true;
        try {
          localStorage.setItem(COLLAPSE_KEY, "1");
        } catch {}
        stopPicker();
        closePopover();
        renderBar();
      }
    });

    renderBar();
  }

  function boot() {
    injectStyles();
    applyLocks();
    initAdminLockBar();

    if (shouldEnforceLocks()) {
      var timer = null;
      var obs = new MutationObserver(function () {
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          applyLocks();
        }, 120);
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
