/* West Coast Plant Project — Zero-Flicker Auth Navbar, Toasts & Cross-Tab Sync */
(function () {
  if (window.__WCPP_AUTH_INIT__) return;
  window.__WCPP_AUTH_INIT__ = true;

  var CHANNEL_NAME = "wcpp_auth";
  var bc = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL_NAME) : null;
  var PALETTE = ["#1b4332"];

  var USER_ICON_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>' +
    '<circle cx="12" cy="7" r="4"></circle></svg>';

  var CHEVRON_SVG =
    '<svg class="wcpp-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="6 9 12 15 18 9"></polyline></svg>';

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
      ".wcpp-auth-slot{position:relative;display:inline-flex;align-items:center;min-height:36px;}" +
      ".wcpp-auth-skel{display:inline-block;width:90px;height:36px;border-radius:999px;background:rgba(15,118,110,.14);animation:wcppPulse 1.2s ease-in-out infinite;}" +
      "@keyframes wcppPulse{0%,100%{opacity:.5}50%{opacity:1}}" +
      ".wcpp-signin-link,.wcpp-signin-link:visited{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 15px;border-radius:999px;border:1px solid #0f766e;background:linear-gradient(135deg,#166534 0%,#0f766e 100%);color:#ffffff!important;font-family:inherit;font-weight:800;font-size:.84rem;line-height:1;text-decoration:none!important;white-space:nowrap;box-shadow:0 1px 3px rgba(15,118,110,.22);transition:filter .16s ease,box-shadow .16s ease,transform .12s ease;box-sizing:border-box;}" +
      ".wcpp-signin-link:hover{filter:brightness(1.08);box-shadow:0 4px 10px rgba(15,118,110,.28);transform:translateY(-1px);}" +
      ".wcpp-signin-link:focus-visible{outline:2px solid #0f766e;outline-offset:2px;}" +
      "html.dark-mode .wcpp-signin-link,body.dark-mode .wcpp-signin-link{background:linear-gradient(135deg,#22c55e 0%,#14b8a6 100%);border-color:#2dd4bf;color:#052e16!important;box-shadow:0 1px 4px rgba(34,197,94,.25);}" +
      ".wcpp-user-btn{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 12px 0 5px;border-radius:999px;border:1px solid var(--hdr-border,rgba(148,163,184,.4));background:var(--hdr-surface,var(--hdr-bg,#fff));color:var(--hdr-text,var(--text-main,#1f2937));font-family:inherit;font-size:.84rem;font-weight:700;line-height:1;cursor:pointer;white-space:nowrap;transition:background .16s ease,border-color .16s ease,box-shadow .16s ease;box-sizing:border-box;}" +
      ".wcpp-user-btn:hover{border-color:var(--hdr-secondary,#0f766e);background:var(--hdr-soft-bg,rgba(15,118,110,.08));}" +
      ".wcpp-user-btn:focus-visible{outline:2px solid var(--hdr-secondary,#0f766e);outline-offset:2px;}" +
      ".wcpp-user-btn[aria-expanded='true'] .wcpp-chevron{transform:rotate(180deg);}" +
      ".wcpp-chevron{transition:transform .16s ease;opacity:.7;flex-shrink:0;}" +
      ".wcpp-user-name{max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}" +
      ".wcpp-avatar{width:26px;height:26px;border-radius:50%;object-fit:cover;display:block;flex-shrink:0;border:1px solid rgba(15,118,110,.25);}" +
      ".wcpp-avatar-fb{width:26px;height:26px;border-radius:50%;background:#1b4332;color:#ecfdf5;border:1px solid #2d6a4f;font-size:.72rem;font-weight:800;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;box-sizing:border-box;}" +
      ".wcpp-menu{position:absolute;top:calc(100% + 8px);right:0;min-width:248px;background:var(--card-bg,var(--hdr-bg,#fff));border:1px solid var(--border-soft,rgba(148,163,184,.35));border-radius:14px;box-shadow:0 14px 34px rgba(15,23,42,.18);padding:6px;z-index:2000;display:none;color:var(--text-main,var(--hdr-text,#1f2937));}" +
      ".wcpp-menu[data-open='1']{display:block;}" +
      "html.dark-mode .wcpp-menu,body.dark-mode .wcpp-menu{background:#111827;border-color:#374151;color:#f3f4f6;box-shadow:0 16px 36px rgba(0,0,0,.5);}" +
      ".wcpp-menu-hdr{padding:9px 10px 10px;border-bottom:1px solid var(--border-soft,rgba(148,163,184,.22));margin-bottom:4px;}" +
      ".wcpp-menu-hdr-name{font-weight:800;font-size:.9rem;display:flex;align-items:center;gap:6px;flex-wrap:wrap;}" +
      ".wcpp-menu-hdr-email{font-size:.77rem;color:var(--text-muted,#64748b);word-break:break-all;margin-top:2px;}" +
      ".wcpp-admin-chip{font-size:.66rem;font-weight:800;text-transform:uppercase;letter-spacing:.04em;padding:2px 6px;border-radius:999px;background:rgba(22,101,52,.14);color:#166534;}" +
      "html.dark-mode .wcpp-admin-chip,body.dark-mode .wcpp-admin-chip{background:rgba(34,197,94,.2);color:#86efac;}" +
      ".wcpp-menu-sep{height:1px;background:var(--border-soft,rgba(148,163,184,.22));margin:4px 6px;}" +
      ".wcpp-menu-item{display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border:0;border-radius:9px;background:transparent;color:inherit;font-family:inherit;font-size:.86rem;font-weight:700;text-decoration:none;cursor:pointer;text-align:left;transition:background .12s ease;box-sizing:border-box;}" +
      ".wcpp-menu-item:hover,.wcpp-menu-item:focus-visible{background:rgba(15,118,110,.12);outline:none;}" +
      ".wcpp-menu-item:focus-visible{box-shadow:inset 0 0 0 2px var(--hdr-secondary,#0f766e);}" +
      ".wcpp-menu-item.danger{color:#dc2626;}" +
      "html.dark-mode .wcpp-menu-item.danger,body.dark-mode .wcpp-menu-item.danger{color:#fca5a5;}" +
      ".wcpp-mob-auth-card{display:flex;flex-direction:column;gap:8px;}" +
      ".wcpp-mob-signin{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 14px;border-radius:10px;background:linear-gradient(135deg,#166534 0%,#15803d 100%);color:#ffffff!important;font-weight:800;font-size:.9rem;text-decoration:none;border:1px solid #166534;box-sizing:border-box;}" +
      "html.dark-mode .wcpp-mob-signin,body.dark-mode .wcpp-mob-signin{background:linear-gradient(135deg,#22c55e 0%,#16a34a 100%);border-color:#22c55e;color:#052e16!important;}" +
      ".wcpp-mob-user-row{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 10px;border-radius:10px;border:1px solid var(--hdr-border,rgba(148,163,184,.35));background:var(--hdr-surface,transparent);color:inherit;text-decoration:none;box-sizing:border-box;}" +
      ".wcpp-mob-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;}" +
      ".wcpp-mob-link{display:flex;align-items:center;justify-content:center;min-height:44px;padding:8px 10px;border-radius:10px;border:1px solid var(--hdr-border,rgba(148,163,184,.35));background:transparent;color:inherit;font-family:inherit;font-size:.84rem;font-weight:700;text-decoration:none;cursor:pointer;box-sizing:border-box;}" +
      ".wcpp-mob-link:hover,.wcpp-mob-link:focus-visible{background:rgba(15,118,110,.1);outline:none;}" +
      ".wcpp-mob-link.danger{color:#dc2626;border-color:rgba(220,38,38,.35);width:100%;}" +
      "html.dark-mode .wcpp-mob-link.danger,body.dark-mode .wcpp-mob-link.danger{color:#fca5a5;border-color:rgba(252,165,165,.35);}" +
      "#wcppToastWrap{position:fixed;bottom:18px;right:18px;z-index:9999;display:flex;flex-direction:column;gap:8px;max-width:320px;}" +
      ".wcpp-toast{padding:10px 14px;border-radius:10px;background:#166534;color:#fff;font-size:.88rem;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.22);opacity:0;transform:translateY(8px);transition:opacity .2s,transform .2s;}" +
      ".wcpp-ref-banner{position:fixed;bottom:18px;left:18px;z-index:9998;max-width:360px;width:calc(100vw - 36px);padding:14px 16px;border-radius:14px;background:var(--card-bg,#ffffff);color:var(--text-main,#1f2937);border:1px solid rgba(22,101,52,.32);box-shadow:0 14px 34px rgba(15,23,42,.2);display:flex;flex-direction:column;gap:10px;box-sizing:border-box;}" +
      "html.dark-mode .wcpp-ref-banner,body.dark-mode .wcpp-ref-banner{background:#111827;color:#f3f4f6;border-color:rgba(74,222,128,.35);box-shadow:0 16px 38px rgba(0,0,0,.55);}" +
      ".wcpp-ref-banner-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}" +
      ".wcpp-ref-banner-title{font-weight:800;font-size:.92rem;line-height:1.3;color:#166534;}" +
      "html.dark-mode .wcpp-ref-banner-title,body.dark-mode .wcpp-ref-banner-title{color:#86efac;}" +
      ".wcpp-ref-banner-copy{font-size:.82rem;line-height:1.45;color:var(--text-muted,#4b5563);margin-top:2px;}" +
      ".wcpp-ref-banner-close{border:0;background:transparent;color:inherit;opacity:.65;cursor:pointer;padding:2px 6px;font-size:1.1rem;line-height:1;border-radius:6px;}" +
      ".wcpp-ref-banner-close:hover{opacity:1;background:rgba(148,163,184,.16);}" +
      ".wcpp-ref-banner-cta{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 14px;border-radius:10px;background:linear-gradient(135deg,#166534 0%,#0f766e 100%);color:#ffffff!important;font-weight:800;font-size:.84rem;text-decoration:none!important;}" +
      ".wcpp-ref-banner-cta:hover{filter:brightness(1.07);}" +
      ".wcpp-toast.info{background:#0f766e;}.wcpp-toast.error{background:#b91c1c;}.wcpp-toast.show{opacity:1;transform:translateY(0);}" +
      "@media (max-width:640px){.wcpp-auth-slot{min-height:38px;}.wcpp-auth-skel{width:34px;height:34px;}.wcpp-user-btn{width:38px;height:38px;padding:0;border:none;background:transparent;justify-content:center;border-radius:10px;}.wcpp-user-btn:hover,.wcpp-user-btn:active{background:rgba(22,101,52,.08);border:none;}.wcpp-user-name,.wcpp-chevron{display:none!important;}.wcpp-avatar,.wcpp-avatar-fb{width:30px;height:30px;font-size:.75rem;box-shadow:0 0 0 2px rgba(27,67,50,.15);}.wcpp-signin-link,.wcpp-signin-link:visited{height:32px;padding:0 11px;font-size:.78rem;gap:5px;}.wcpp-menu{right:-42px;max-width:calc(100vw - 24px);}html.dark-mode .wcpp-user-btn:hover,body.dark-mode .wcpp-user-btn:hover{background:rgba(74,222,128,.14);}html.dark-mode .wcpp-avatar-fb,body.dark-mode .wcpp-avatar-fb{box-shadow:0 0 0 2px rgba(74,222,128,.25);}}" +
      "@media (prefers-reduced-motion:reduce){.wcpp-auth-skel{animation:none;}.wcpp-signin-link,.wcpp-user-btn,.wcpp-chevron,.wcpp-menu-item,.wcpp-toast{transition:none;}}";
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
    function handleToastVal(rawVal) {
      if (!rawVal) return;
      var val = decodeURIComponent(rawVal);
      if (val === "welcome" && user) showToast("Welcome, " + user.firstName + "!", "success");
      else if (val === "signed_out") showToast("Signed out successfully", "info");
    }
    if (window.cookieStore && typeof window.cookieStore.get === "function") {
      window.cookieStore.get("wcpp_toast").then(function (c) {
        if (c && c.value) {
          window.cookieStore.delete({ name: "wcpp_toast", path: "/" }).catch(function () {});
          handleToastVal(c.value);
        }
      }).catch(function () {});
    } else {
      var m = document.cookie.match(/(?:^|;\s*)wcpp_toast=([^;]+)/);
      if (m) {
        document.cookie = "wcpp_toast=; Max-Age=0; Path=/; SameSite=Lax";
        handleToastVal(m[1]);
      }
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
      slot.innerHTML =
        '<a class="wcpp-signin-link" href="/login?callbackUrl=' + cb + '" aria-label="Sign in to West Coast Plant Project">' +
        USER_ICON_SVG + "<span>Sign in</span></a>";
      return;
    }

    var isAdmin = user.role === "ADMIN";
    var adminSection = isAdmin
      ? '<div class="wcpp-menu-sep" role="separator"></div>' +
        '<a class="wcpp-menu-item" role="menuitem" href="/admin">Admin Console</a>' +
        '<a class="wcpp-menu-item" role="menuitem" href="/admin/curator">Curator Studio</a>'
      : "";

    slot.innerHTML =
      '<button type="button" class="wcpp-user-btn" id="wcppUserMenuBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="wcppUserMenu">' +
      avatarHtml(user) +
      '<span class="wcpp-user-name">' + esc(user.firstName) + "</span>" +
      CHEVRON_SVG +
      "</button>" +
      '<div class="wcpp-menu" id="wcppUserMenu" role="menu" aria-labelledby="wcppUserMenuBtn" data-open="0">' +
      '<div class="wcpp-menu-hdr">' +
      '<div class="wcpp-menu-hdr-name"><span>' + esc(user.name || user.firstName) + "</span>" +
      (isAdmin ? '<span class="wcpp-admin-chip">Admin</span>' : "") +
      "</div>" +
      '<div class="wcpp-menu-hdr-email">' + esc(user.email) + "</div>" +
      "</div>" +
      '<a class="wcpp-menu-item" role="menuitem" href="/dashboard">Dashboard</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/dashboard/plants">Saved Plants</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/dashboard/beds">Garden Beds</a>' +
      '<div class="wcpp-menu-sep" role="separator"></div>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/profile">My Profile</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/settings">Settings</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/settings/billing">Billing</a>' +
      '<a class="wcpp-menu-item" role="menuitem" href="/settings/billing#referrals">Refer a Friend</a>' +
      adminSection +
      '<div class="wcpp-menu-sep" role="separator"></div>' +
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
    btn.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        if (menu.getAttribute("data-open") !== "1") {
          e.preventDefault();
          setOpen(true);
          if (items()[0]) items()[0].focus();
        }
      }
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
      slot.innerHTML =
        '<a class="wcpp-mob-signin" href="/login?callbackUrl=' + cb + '">' +
        USER_ICON_SVG + "<span>Sign in with Google</span></a>";
      return;
    }
    var isAdmin = user.role === "ADMIN";
    slot.innerHTML =
      '<div class="wcpp-mob-auth-card">' +
      '<a class="wcpp-mob-user-row" href="/dashboard">' +
      avatarHtml(user) +
      '<div style="min-width:0;flex:1;">' +
      '<div style="font-weight:800;font-size:.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(user.name || user.firstName) + "</div>" +
      '<div style="font-size:.75rem;opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(user.email) + "</div>" +
      "</div></a>" +
      '<div class="wcpp-mob-grid">' +
      '<a class="wcpp-mob-link" href="/dashboard">Dashboard</a>' +
      '<a class="wcpp-mob-link" href="/profile">My Profile</a>' +
      '<a class="wcpp-mob-link" href="/dashboard/plants">Saved Plants</a>' +
      '<a class="wcpp-mob-link" href="/dashboard/beds">Garden Beds</a>' +
      '<a class="wcpp-mob-link" href="/settings">Settings</a>' +
      '<a class="wcpp-mob-link" href="/settings/billing">Billing</a>' +
      '<a class="wcpp-mob-link" href="/settings/billing#referrals">Refer a Friend</a>' +
      (isAdmin
        ? '<a class="wcpp-mob-link" href="/admin">Admin Console</a>' +
          '<a class="wcpp-mob-link" href="/admin/curator">Curator Studio</a>'
        : "") +
      "</div>" +
      '<form method="POST" action="/auth/logout" data-wcpp-logout-form="1" style="margin:0;">' +
      '<button type="submit" class="wcpp-mob-link danger">Sign Out</button></form></div>';
    wireLogoutForms(slot);
  }

  function syncCuratorVisibility(user) {
    var isAdmin = Boolean(user && user.role === "ADMIN");
    ["headerCuratorBtn", "desktopDdCuratorBtn", "mobileCuratorBtn"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = isAdmin ? "" : "none";
    });
  }

  var REF_COOKIE = "wcpp_ref";
  var REF_STORAGE_KEY = "wcpp_ref";
  var REF_DISMISS_KEY = "wcpp_ref_banner_dismissed";
  var REF_CODE_RE = /^[A-Za-z0-9_-]{4,32}$/;

  function setRefCookie(code) {
    var secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = REF_COOKIE + "=" + encodeURIComponent(code) + "; Path=/; Max-Age=2592000; SameSite=Lax" + secure;
  }

  function clearRefStorage() {
    try { localStorage.removeItem(REF_STORAGE_KEY); } catch (_) {}
    var secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = REF_COOKIE + "=; Path=/; Max-Age=0; SameSite=Lax" + secure;
    var existing = document.getElementById("wcppRefInviteBanner");
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
  }

  function showRefInviteBanner() {
    if (document.getElementById("wcppRefInviteBanner")) return;
    if (/^\/(login|signup|register|auth\/)/.test(location.pathname)) return;
    try {
      if (sessionStorage.getItem(REF_DISMISS_KEY) === "1") return;
    } catch (_) {}
    var cb = encodeURIComponent(location.pathname + location.search);
    var banner = document.createElement("aside");
    banner.id = "wcppRefInviteBanner";
    banner.className = "wcpp-ref-banner";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-label", "Friend invitation");
    banner.innerHTML =
      '<div class="wcpp-ref-banner-top">' +
      '<div>' +
      '<div class="wcpp-ref-banner-title">You\u2019ve been invited to West Coast Plant Project</div>' +
      '<div class="wcpp-ref-banner-copy">Create your free account to explore BC native plants, plan beds, and save your invite.</div>' +
      '</div>' +
      '<button type="button" class="wcpp-ref-banner-close" aria-label="Dismiss invitation">&times;</button>' +
      '</div>' +
      '<a class="wcpp-ref-banner-cta" href="/signup?callbackUrl=' + cb + '">Create Free Account &rarr;</a>';
    var closeBtn = banner.querySelector(".wcpp-ref-banner-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", function () {
        try { sessionStorage.setItem(REF_DISMISS_KEY, "1"); } catch (_) {}
        if (banner.parentNode) banner.parentNode.removeChild(banner);
      });
    }
    if (document.body) document.body.appendChild(banner);
  }

  function syncReferralCode(user) {
    if (user && user.id) {
      clearRefStorage();
      return;
    }
    try {
      var params = new URLSearchParams(window.location.search);
      var raw = params.get("ref");
      if (raw && REF_CODE_RE.test(raw.trim())) {
        var code = raw.trim().toUpperCase();
        try { localStorage.setItem(REF_STORAGE_KEY, code); } catch (_) {}
        try { sessionStorage.removeItem(REF_DISMISS_KEY); } catch (_) {}
        setRefCookie(code);
        showRefInviteBanner();
        return;
      }
      var stored = localStorage.getItem(REF_STORAGE_KEY);
      if (stored && REF_CODE_RE.test(stored)) {
        if (document.cookie.indexOf(REF_COOKIE + "=") === -1) {
          setRefCookie(stored.toUpperCase());
        }
        showRefInviteBanner();
      }
    } catch (_) {}
  }

  function mount() {
    injectStyles();
    var user = typeof window.__WCPP_SESSION__ === "object" ? window.__WCPP_SESSION__ : null;
    syncReferralCode(user);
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
