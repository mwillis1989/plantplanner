/* West Coast Plant Project — Zero-Flicker Auth Navbar, Toasts & Cross-Tab Sync */
(function () {
  if (window.__WCPP_AUTH_INIT__) return;
  window.__WCPP_AUTH_INIT__ = true;

  var CHANNEL_NAME = "wcpp_auth";
  var bc = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL_NAME) : null;
  var PALETTE = ["#166534", "#0f766e", "#1d4ed8", "#7c3aed", "#b45309", "#be123c"];

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function colorFor(seed) {
    var h = 0;
    for (var i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  function initials(u) {
    var src = (u.name || u.firstName || u.email || "G").trim().split(/\s+/);
    return ((src[0] ? src[0][0] : "G") + (src.length > 1 ? src[src.length - 1][0] : "")).toUpperCase();
  }

  function injectStyles() {
    if (document.getElementById("wcpp-auth-styles")) return;
    var st = document.createElement("style");
    st.id = "wcpp-auth-styles";
    st.textContent =
      ".wcpp-auth-slot{position:relative;display:inline-flex;align-items:center;min-width:86px;min-height:34px;}" +
      ".wcpp-auth-skel{display:inline-block;width:86px;height:32px;border-radius:999px;background:rgba(15,118,110,.14);animation:wcppPulse 1.2s ease-in-out infinite;}" +
      "@keyframes wcppPulse{0%,100%{opacity:.5}50%{opacity:1}}" +
      ".wcpp-signin-link{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:var(--hdr-primary,#166534);color:#fff!important;font-weight:700;font-size:.84rem;text-decoration:none;white-space:nowrap;}" +
      ".wcpp-signin-link:hover{filter:brightness(1.08);}" +
      ".wcpp-user-btn{display:inline-flex;align-items:center;gap:7px;padding:3px 10px 3px 4px;border-radius:999px;border:1px solid rgba(15,118,110,.25);background:var(--hdr-bg,#fff);color:inherit;font:inherit;font-size:.84rem;font-weight:700;cursor:pointer;}" +
      ".wcpp-avatar{width:28px;height:28px;border-radius:50%;object-fit:cover;display:block;}" +
      ".wcpp-avatar-fb{width:28px;height:28px;border-radius:50%;color:#fff;font-size:.74rem;font-weight:800;display:inline-flex;align-items:center;justify-content:center;}" +
      ".wcpp-menu{position:absolute;top:calc(100% + 8px);right:0;min-width:230px;background:var(--hdr-bg,#fff);border:1px solid rgba(148,163,184,.35);border-radius:12px;box-shadow:0 12px 28px rgba(0,0,0,.16);padding:6px;z-index:2000;display:none;}" +
      ".wcpp-menu[data-open='1']{display:block;}" +
      "body.dark-mode .wcpp-menu{background:#111827;border-color:#374151;color:#f3f4f6;}" +
      ".wcpp-menu-hdr{padding:8px 10px;border-bottom:1px solid rgba(148,163,184,.25);margin-bottom:4px;}" +
      ".wcpp-menu-item{display:flex;align-items:center;width:100%;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:.88rem;font-weight:700;text-decoration:none;cursor:pointer;text-align:left;}" +
      ".wcpp-menu-item:hover,.wcpp-menu-item:focus{background:rgba(15,118,110,.12);outline:none;}" +
      ".wcpp-menu-item.danger{color:#dc2626;}" +
      "#wcppToastWrap{position:fixed;bottom:18px;right:18px;z-index:9999;display:flex;flex-direction:column;gap:8px;max-width:320px;}" +
      ".wcpp-toast{padding:10px 14px;border-radius:10px;background:#166534;color:#fff;font-size:.88rem;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.22);opacity:0;transform:translateY(8px);transition:opacity .2s,transform .2s;}" +
      ".wcpp-toast.info{background:#0f766e;}.wcpp-toast.error{background:#b91c1c;}.wcpp-toast.show{opacity:1;transform:translateY(0);}";
    document.head.appendChild(st);
  }

  function showToast(msg, type) {
    if (!msg) return;
    injectStyles();
    var wrap = document.getElementById("wcppToastWrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "wcppToastWrap";
      wrap.setAttribute("aria-live", "polite");
      document.body.appendChild(wrap);
    }
    var el = document.createElement("div");
    el.className = "wcpp-toast " + (type || "success");
    el.textContent = msg;
    wrap.appendChild(el);
    requestAnimationFrame(function () { el.classList.add("show"); });
    setTimeout(function () {
      el.classList.remove("show");
      setTimeout(function () { el.remove(); }, 250);
    }, 3800);
  }
  window.WCPPToast = { show: showToast };

  function consumeToastCookie(user) {
    var m = document.cookie.match(/(?:^|;\s*)wcpp_toast=([^;]+)/);
    if (m) {
      document.cookie = "wcpp_toast=; Max-Age=0; Path=/; SameSite=Lax";
      var val = decodeURIComponent(m[1]);
      if (val === "welcome" && user) showToast("Welcome, " + user.firstName + "!", "success");
      else if (val === "signed_out") showToast("Signed out successfully", "info");
    }
    try {
      var params = new URLSearchParams(location.search);
      if (params.get("deleted") === "1") {
        showToast("Your account has been permanently deleted.", "info");
        params.delete("deleted");
        var clean = location.pathname + (params.toString() ? "?" + params.toString() : "") + location.hash;
        if (history && typeof history.replaceState === "function") history.replaceState(null, "", clean);
      }
    } catch (e) {}
  }

  function avatarHtml(u) {
    var bg = colorFor(u.email || u.firstName || "u");
    var init = esc(initials(u));
    if (u.avatarUrl) {
      return '<img class="wcpp-avatar" src="' + esc(u.avatarUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'inline-flex\';">' +
        '<span class="wcpp-avatar-fb" style="display:none;background:' + bg + ';">' + init + "</span>";
    }
    return '<span class="wcpp-avatar-fb" style="background:' + bg + ';">' + init + "</span>";
  }

  function wireLogoutForms(root) {
    (root || document).querySelectorAll("form[data-wcpp-logout-form]").forEach(function (f) {
      if (f.__wcppWired) return;
      f.__wcppWired = true;
      f.addEventListener("submit", function () {
        if (bc) bc.postMessage({ type: "AUTH_STATE_CHANGED" });
      });
    });
  }

  function renderDesktop(slot, user) {
    if (!slot) return;
    var cb = encodeURIComponent(location.pathname + location.search);
    if (!user) {
      slot.innerHTML = '<a class="wcpp-signin-link" href="/login?callbackUrl=' + cb + '">Sign in</a>';
      return;
    }
    slot.innerHTML =
      '<button type="button" class="wcpp-user-btn" id="wcppUserMenuBtn" aria-haspopup="menu" aria-expanded="false">' +
      avatarHtml(user) + "<span>" + esc(user.firstName) + "</span></button>" +
      '<div class="wcpp-menu" id="wcppUserMenu" role="menu" data-open="0">' +
      '<div class="wcpp-menu-hdr"><div style="font-weight:800;font-size:.9rem;">' + esc(user.name || user.firstName) + '</div>' +
      '<div style="font-size:.78rem;opacity:.75;word-break:break-all;">' + esc(user.email) + "</div></div>" +
      '<a class="wcpp-menu-item" role="menuitem" href="/dashboard">Dashboard</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/profile">My Profile</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/settings">Settings</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/settings/billing">Billing</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/pricing">Pricing</a>' +
      (user.role === "ADMIN" ? '<a class="wcpp-menu-item" role="menuitem" href="/admin">Admin Console</a>' : "") +
      '<a class="wcpp-menu-item" role="menuitem" href="/auth/google/start?callbackUrl=' + cb + '">Switch Google Account</a>' +
      '<form method="POST" action="/auth/logout" data-wcpp-logout-form="1" style="margin:0;">' +
      '<button type="submit" class="wcpp-menu-item danger" role="menuitem">Sign Out</button></form></div>';

    var btn = slot.querySelector("#wcppUserMenuBtn");
    var menu = slot.querySelector("#wcppUserMenu");
    var items = function () { return Array.prototype.slice.call(menu.querySelectorAll('[role="menuitem"]')); };
    function setOpen(open) {
      menu.setAttribute("data-open", open ? "1" : "0");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var next = menu.getAttribute("data-open") !== "1";
      setOpen(next);
      if (next && items()[0]) items()[0].focus();
    });
    menu.addEventListener("keydown", function (e) {
      var list = items();
      var idx = list.indexOf(document.activeElement);
      if (e.key === "Escape") { setOpen(false); btn.focus(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); list[(idx + 1) % list.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); list[(idx - 1 + list.length) % list.length].focus(); }
      else if (e.key === "Home") { e.preventDefault(); list[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); list[list.length - 1].focus(); }
    });
    document.addEventListener("click", function (e) { if (!slot.contains(e.target)) setOpen(false); });
    wireLogoutForms(slot);
  }

  function renderMobile(slot, user) {
    if (!slot) return;
    var cb = encodeURIComponent(location.pathname + location.search);
    if (!user) {
      slot.innerHTML = '<a class="header-util-btn" style="display:flex;justify-content:center;text-decoration:none;background:var(--hdr-primary,#166534);color:#fff;border-color:transparent;" href="/login?callbackUrl=' + cb + '">Sign in with Google</a>';
      return;
    }
    slot.innerHTML =
      '<div style="display:flex;flex-direction:column;gap:6px;">' +
      '<a class="header-util-btn" style="display:flex;align-items:center;gap:8px;text-decoration:none;" href="/dashboard">' + avatarHtml(user) + '<span>' + esc(user.name || user.firstName) + " (Dashboard)</span></a>" +
      '<div style="display:flex;gap:6px;">' +
      '<a class="header-util-btn" style="flex:1;display:flex;justify-content:center;text-decoration:none;" href="/settings">Settings</a>' +
      '<a class="header-util-btn" style="flex:1;display:flex;justify-content:center;text-decoration:none;" href="/settings/billing">Billing</a></div>' +
      '<form method="POST" action="/auth/logout" data-wcpp-logout-form="1" style="margin:0;"><button type="submit" class="header-util-btn" style="width:100%;color:#dc2626;">Sign Out</button></form></div>';
    wireLogoutForms(slot);
  }

  function syncCuratorVisibility(user) {
    var isAdmin = Boolean(user && user.role === "ADMIN");
    ["headerCuratorBtn", "desktopDdCuratorBtn", "mobileCuratorBtn"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = isAdmin ? "" : "none";
    });
  }

  function mount() {
    injectStyles();
    var user = typeof window.__WCPP_SESSION__ === "object" ? window.__WCPP_SESSION__ : null;
    var dSlot = document.getElementById("wcppAuthNavSlot");
    if (dSlot) {
      dSlot.setAttribute("data-wcpp-mounted", "1");
      renderDesktop(dSlot, user);
    }
    renderMobile(document.getElementById("wcppMobileAuthSlot"), user);
    syncCuratorVisibility(user);
    wireLogoutForms(document);
    consumeToastCookie(user);
  }

  if (bc) {
    bc.addEventListener("message", function (e) {
      if (e && e.data && e.data.type === "AUTH_STATE_CHANGED") location.reload();
    });
  }

  window.WCPPAuth = { mount: mount };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();

  var obs = new MutationObserver(function () {
    var d = document.getElementById("wcppAuthNavSlot");
    if (d && d.getAttribute("data-wcpp-mounted") !== "1") mount();
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
})();
