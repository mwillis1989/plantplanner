/* Floating Climate Zone panel — plantproject.ca (ADMIN / Pro / Lifetime only).
 * Loaded lazily by js/site.js and worker/src/views/layout.ts after /api/auth/me reports climatePanel.
 */
(function (global) {
  "use strict";
  if (global.WCPPClimatePanel) return;
  var doc = global.document;
  var path = (global.location.pathname || "").toLowerCase();
  if (/^\/(login|signup|register)(\.html)?\/?$/.test(path) || /^\/admin(\/|$)/.test(path)) return;
  if (/[?&]print=1/.test(global.location.search || "")) return;


  var LOCK_KEY = "wcpp_climate_sync_at";
  var DEFAULTS = { tempMin: 4, tempMax: 32, rhMax: 85, co2Min: 400, co2Max: 1500 };
  var state = { data: null, open: false, expanded: {}, prefs: { unit: "C", sort: "custom", chime: false, snoozeUntil: 0 }, lastAlertCount: 0, loading: false };
  var bc = null;
  try { if (global.BroadcastChannel) bc = new BroadcastChannel("wcpp-climate"); } catch (e) {}

  var SVG = {
    therm: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4v10.5a4 4 0 11-4 0V4a2 2 0 014 0z"/></svg>',
    refresh: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 11-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
    bell: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/></svg>',
    snooze: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3L2 6M22 6l-3-3"/></svg>',
    close: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    chev: '<svg aria-hidden="true" class="wcc-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>'
  };

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function api(method, url, body) {
    return fetch(url, { method: method, credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); });
  }
  function fmtT(c) {
    if (c == null || !isFinite(c)) return "—";
    return state.prefs.unit === "F" ? Math.round(c * 9 / 5 + 32) + "°F" : Number(c).toFixed(1) + "°C";
  }
  function vpd(t, rh) {
    if (t == null || rh == null) return null;
    var svp = 0.6108 * Math.exp((17.27 * t) / (t + 237.3));
    return Math.max(0, svp * (1 - rh / 100));
  }
  function avg(list) { var v = list.filter(function (x) { return x != null && isFinite(x); }); return v.length ? v.reduce(function (a, b) { return a + Number(b); }, 0) / v.length : null; }
  function oor(r, rg) {
    var bad = [];
    function chk(k, v, label) {
      if (v == null || !isFinite(v)) return;
      if (rg[k + "Min"] != null && v < rg[k + "Min"]) bad.push(label + " low");
      else if (rg[k + "Max"] != null && v > rg[k + "Max"]) bad.push(label + " high");
    }
    chk("temp", r.tempC, "Temp"); chk("rh", r.rhPct, "RH"); chk("co2", r.co2Ppm, "CO₂"); chk("vpd", vpd(r.tempC, r.rhPct), "VPD");
    return bad;
  }

  function buildModel() {
    var d = state.data;
    if (!d) return { groups: [], alerts: 0 };
    var devPrefs = {};
    (d.devices || []).forEach(function (x) { devPrefs[x.deviceKey] = x; });
    var base = Object.assign({}, DEFAULTS, (d.prefs && d.prefs.defaultRanges) || {});
    var groups = (d.groups || []).map(function (g) { return { id: g.id, name: g.name, ranges: Object.assign({}, base, g.ranges || {}), createdAt: g.createdAt, devices: [] }; });
    var byId = {};
    groups.forEach(function (g) { byId[g.id] = g; });
    var ungrouped = { id: "", name: "Ungrouped", ranges: base, devices: [] };
    (d.latest || []).forEach(function (r) {
      var key = String(r.deviceName || "Sensor").trim();
      var p = devPrefs[key] || {};
      if (p.hidden) return;
      if (r.tempC == null && r.rhPct == null && r.co2Ppm == null) return;
      var g = (p.groupId && byId[p.groupId]) || ungrouped;
      g.devices.push({ key: key, name: p.alias || key, tempC: r.tempC, rhPct: r.rhPct, co2Ppm: r.co2Ppm, recordedAt: r.recordedAt, sortIndex: p.sortIndex || 0, firstSeenAt: p.firstSeenAt || 0 });
    });
    if (ungrouped.devices.length) groups.push(ungrouped);
    var s = state.prefs.sort;
    function nat(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }); }
    var total = 0;
    groups.forEach(function (g) {
      g.devices.sort(function (a, b) {
        if (s === "az" || s === "num") return nat(a.name, b.name);
        if (s === "za") return nat(b.name, a.name);
        if (s === "new") return b.firstSeenAt - a.firstSeenAt;
        if (s === "old") return a.firstSeenAt - b.firstSeenAt;
        return a.sortIndex - b.sortIndex;
      });
      g.devices.forEach(function (dv) { dv.bad = oor(dv, g.ranges); });
      g.alertDevices = g.devices.filter(function (dv) { return dv.bad.length; });
      g.tempC = avg(g.devices.map(function (x) { return x.tempC; }));
      g.rhPct = avg(g.devices.map(function (x) { return x.rhPct; }));
      g.co2Ppm = avg(g.devices.map(function (x) { return x.co2Ppm; }));
      g.vpd = vpd(g.tempC, g.rhPct);
      g.worst = g.alertDevices.length ? g.alertDevices[0].bad[0] : "";
      total += g.alertDevices.length;
    });
    var named = groups.filter(function (g) { return g.id; });
    if (s === "az" || s === "num") named.sort(function (a, b) { return nat(a.name, b.name); });
    else if (s === "za") named.sort(function (a, b) { return nat(b.name, a.name); });
    else if (s === "new") named.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    else if (s === "old") named.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    groups = named.concat(groups.filter(function (g) { return !g.id; }));
    return { groups: groups, alerts: total };
  }

  var root = null;
  function ensureRoot() {
    if (root) return root;
    root = doc.createElement("div");
    root.id = "wcppClimate";
    root.className = "wcc-root";
    var pos = state.prefs.pill;
    if (pos && isFinite(pos.x) && isFinite(pos.y)) applyPos(pos.x, pos.y);
    doc.body.appendChild(root);
    root.addEventListener("click", onClick);
    root.addEventListener("change", function (e) {
      var sel = e.target.closest("[data-wcc-auto]");
      var srv = e.target.closest("[data-wcc-server]");
      if (srv) { state.prefs.serverMin = Number(srv.value); savePrefs({ serverMin: state.prefs.serverMin }); return; }
      if (!sel) return;
      state.prefs.autoMin = Number(sel.value);
      savePrefs({ autoMin: state.prefs.autoMin });
    });
    bindDrag();
    return root;
  }
  function applyPos(x, y) {
    if (!root) return;
    var maxX = Math.max(0, global.innerWidth - 80), maxY = Math.max(0, global.innerHeight - 50);
    root.style.left = Math.min(maxX, Math.max(0, x)) + "px";
    root.style.bottom = Math.min(maxY, Math.max(0, y)) + "px";
  }
  function bindDrag() {
    var start = null, moved = false;
    root.addEventListener("pointerdown", function (e) {
      var pill = e.target.closest(".wcc-pill");
      if (!pill || state.open) return;
      var rect = root.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, left: rect.left, bottom: global.innerHeight - rect.bottom };
      moved = false;
      try { pill.setPointerCapture(e.pointerId); } catch (err) {}
    });
    root.addEventListener("pointermove", function (e) {
      if (!start) return;
      var dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      moved = true;
      applyPos(start.left + dx, start.bottom - dy);
    });
    root.addEventListener("pointerup", function () {
      if (!start) return;
      start = null;
      if (moved) {
        root.dataset.justDragged = "1";
        setTimeout(function () { delete root.dataset.justDragged; }, 50);
        var pos = { x: parseInt(root.style.left, 10) || 0, y: parseInt(root.style.bottom, 10) || 0 };
        state.prefs.pill = pos;
        savePrefs({ pill: pos });
      }
    });
  }

  function render() {
    var m = buildModel();
    state.model = m;
    ensureRoot();
    var snoozed = (state.prefs.snoozeUntil || 0) * 1000 > Date.now();
    var alerting = m.alerts > 0 && !snoozed;
    root.classList.toggle("is-alert", alerting);
    root.classList.toggle("is-open", state.open);
    if (alerting && m.alerts > state.lastAlertCount) chime();
    state.lastAlertCount = m.alerts;
    var worst = m.groups.filter(function (g) { return g.alertDevices && g.alertDevices.length; })[0] || m.groups[0];
    var pillTxt = worst ? fmtT(worst.tempC) : "Climate";
    var html = '<button type="button" class="wcc-pill" aria-expanded="' + state.open + '" aria-controls="wccPanel" data-wcc="toggle" title="Climate Zone' + (snoozed ? " (alerts snoozed)" : "") + '">' +
      SVG.therm + '<span class="wcc-pill-txt">' + esc(pillTxt) + "</span>" +
      (m.alerts ? '<span class="wcc-badge" aria-label="' + m.alerts + ' alerts">' + m.alerts + "</span>" : "") + "</button>";
    if (state.open) {
      var u = state.prefs.unit;
      html += '<div class="wcc-panel" id="wccPanel" role="dialog" aria-label="Climate Zone">' +
        '<div class="wcc-head"><strong>Climate Zone</strong>' +
        '<div class="wcc-seg" role="group" aria-label="Temperature unit"><button type="button" data-wcc-unit="C" aria-pressed="' + (u === "C") + '">°C</button><button type="button" data-wcc-unit="F" aria-pressed="' + (u === "F") + '">°F</button></div>' +
        '<button type="button" class="wcc-icon" data-wcc="close" aria-label="Close">' + SVG.close + "</button></div>";
      if (!m.groups.length) {
        html += '<p class="wcc-empty">No live readings yet. Connect your sensors in the Greenhouse Designer.</p>';
      } else {
        html += '<div class="wcc-rows">' + m.groups.map(function (g) {
          var gk = g.id || "_un";
          var open = !!state.expanded[gk];
          var bad = g.alertDevices.length > 0;
          return '<div class="wcc-group' + (bad ? " is-bad" : "") + '"><div class="wcc-ghead">' +
            '<button type="button" class="wcc-grow" data-wcc-expand="' + esc(gk) + '" aria-expanded="' + open + '">' + SVG.chev +
            '<span class="wcc-gname">' + esc(g.name) + '<small>' + (bad ? esc(g.worst) + (g.alertDevices.length > 1 ? " +" + (g.alertDevices.length - 1) : "") : g.devices.length + " device" + (g.devices.length === 1 ? "" : "s")) + "</small></span>" +
            '<span class="wcc-vals"><span>' + fmtT(g.tempC) + "</span><span>" + (g.rhPct != null ? Math.round(g.rhPct) + "%" : "—") + "</span><span>" + (g.co2Ppm != null ? Math.round(g.co2Ppm) + " ppm" : "—") + "</span><span>" + (g.vpd != null ? g.vpd.toFixed(2) + " kPa" : "—") + "</span></span></button>" +
            '<button type="button" class="wcc-icon wcc-rf" data-wcc-rf-group="' + esc(gk) + '" aria-label="Refresh ' + esc(g.name) + '" title="Refresh this group only"' + (state.loading ? " disabled" : "") + ">" + SVG.refresh + "</button></div>" +
            (open ? '<ul class="wcc-devs">' + g.devices.map(function (dv) {
              var b = dv.bad.join(" ");
              return '<li class="' + (dv.bad.length ? "is-bad" : "") + '"><span>' + esc(dv.name) + '</span><span class="wcc-vals">' +
                '<span class="' + (/Temp/.test(b) ? "wcc-flash" : "") + '">' + fmtT(dv.tempC) + "</span>" +
                '<span class="' + (/RH/.test(b) ? "wcc-flash" : "") + '">' + (dv.rhPct != null ? Math.round(dv.rhPct) + "%" : "—") + "</span>" +
                '<span class="' + (/CO₂/.test(b) ? "wcc-flash" : "") + '">' + (dv.co2Ppm != null ? Math.round(dv.co2Ppm) + " ppm" : "—") + "</span>" +
                '<span class="' + (/VPD/.test(b) ? "wcc-flash" : "") + '">' + (vpd(dv.tempC, dv.rhPct) != null ? vpd(dv.tempC, dv.rhPct).toFixed(2) + " kPa" : "—") + "</span></span>" +
                '<button type="button" class="wcc-icon wcc-rf" data-wcc-rf-dev="' + esc(dv.key) + '" aria-label="Refresh ' + esc(dv.name) + '" title="Refresh this device only"' + (state.loading ? " disabled" : "") + ">" + SVG.refresh + "</button></li>";
            }).join("") + "</ul>" : "") + "</div>";
        }).join("") + "</div>";
      }
      var last = state.data && state.data.serverTime ? new Date(state.data.serverTime * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "—";
      var am = autoMin();
      var lim = (state.data && state.data.limits) || {};
      var bgMin = [15, 30, 60].indexOf(Number(lim.backgroundMinInterval)) >= 0 ? Number(lim.backgroundMinInterval) : 15;
      html += '<div class="wcc-foot">' +
        '<button type="button" class="wcc-btn" data-wcc="refresh"' + (state.loading ? " disabled" : "") + ">" + SVG.refresh + " Refresh all</button>" +
        '<label class="wcc-auto">Auto <select data-wcc-auto aria-label="Auto-refresh interval">' +
          [[0, "Off"], [5, "5 min"], [15, "15 min"], [30, "30 min"], [60, "1 hr"]].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === am ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") +
        "</select></label>" +
        (lim.backgroundSync === false ? "" : '<label class="wcc-auto">Background <select data-wcc-server aria-label="Background server sync interval">' +
          [[0, "Off"], [15, "15 min"], [30, "30 min"], [60, "1 hr"]].filter(function (o) { return o[0] === 0 || o[0] >= bgMin; }).map(function (o) { var sv = [0, 15, 30, 60].indexOf(Number(state.prefs.serverMin)) >= 0 ? Number(state.prefs.serverMin) : 30; if (sv && sv < bgMin) sv = bgMin; return '<option value="' + o[0] + '"' + (o[0] === sv ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") +
        "</select></label>") +
        '<button type="button" class="wcc-btn" data-wcc="snooze" aria-pressed="' + snoozed + '">' + SVG.snooze + (snoozed ? " Snoozed" : " Snooze 1h") + "</button>" +
        '<button type="button" class="wcc-btn" data-wcc="chime" aria-pressed="' + !!state.prefs.chime + '">' + SVG.bell + " Chime</button>" +
        '<span class="wcc-time">Updated ' + esc(last) + "</span>" +
        '<a class="wcc-link" href="/greenhouse.html#sensors">Open Greenhouse Designer →</a>' +
        '<p class="wcc-fine">Auto refreshes while this page is open. Background syncs your Wi-Fi Govee devices on our server even when no page is open, so readings keep coming in while you’re away. Govee only updates some sensors every few minutes, so syncing more often may show the same values. Bluetooth-only sensors need a Govee Wi-Fi gateway.</p></div></div>';
    }
    root.innerHTML = html;
  }

  var audioCtx = null;
  function chime() {
    if (!state.prefs.chime) return;
    try {
      audioCtx = audioCtx || new (global.AudioContext || global.webkitAudioContext)();
      var t = audioCtx.currentTime;
      [880, 660].forEach(function (f, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.frequency.value = f; o.type = "sine";
        g.gain.setValueAtTime(0.0001, t + i * 0.22);
        g.gain.exponentialRampToValueAtTime(0.15, t + i * 0.22 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.2);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t + i * 0.22); o.stop(t + i * 0.22 + 0.21);
      });
    } catch (e) {}
  }

  function savePrefs(patch) {
    api("PUT", "/api/greenhouse/climate/prefs", { prefs: patch }).then(function (r) {
      if (r.ok && r.data && r.data.prefs) state.prefs = Object.assign(state.prefs, r.data.prefs);
      if (bc) try { bc.postMessage({ type: "prefs" }); } catch (e) {}
    });
  }

  function onClick(e) {
    if (root.dataset.justDragged) return;
    var b = e.target.closest("[data-wcc],[data-wcc-unit],[data-wcc-expand],[data-wcc-rf-dev],[data-wcc-rf-group]");
    if (!b) return;
    var act = b.getAttribute("data-wcc");
    if (b.hasAttribute("data-wcc-unit")) {
      state.prefs.unit = b.getAttribute("data-wcc-unit");
      try { localStorage.setItem("wcpp_gh_unit", state.prefs.unit); } catch (err) {}
      savePrefs({ unit: state.prefs.unit }); render(); return;
    }
    if (b.hasAttribute("data-wcc-expand")) { var k = b.getAttribute("data-wcc-expand"); state.expanded[k] = !state.expanded[k]; render(); return; }
    if (act === "toggle") { state.open = !state.open; render(); if (state.open) load(); return; }
    if (act === "close") { state.open = false; render(); return; }
    if (act === "refresh") { sync(true); return; }
    if (b.hasAttribute("data-wcc-rf-dev")) { syncDevices([b.getAttribute("data-wcc-rf-dev")]); return; }
    if (b.hasAttribute("data-wcc-rf-group")) {
      var gid = b.getAttribute("data-wcc-rf-group");
      var grp = (state.model && state.model.groups || []).filter(function (x) { return (x.id || "_un") === gid; })[0];
      if (grp) syncDevices(grp.devices.map(function (d) { return d.key; }));
      return;
    }
    if (act === "snooze") {
      var snoozed = (state.prefs.snoozeUntil || 0) * 1000 > Date.now();
      state.prefs.snoozeUntil = snoozed ? 0 : Math.floor(Date.now() / 1000) + 3600;
      savePrefs({ snoozeUntil: state.prefs.snoozeUntil }); render(); return;
    }
    if (act === "chime") {
      state.prefs.chime = !state.prefs.chime;
      if (state.prefs.chime) { var keep = state.prefs.chime; chime(); state.prefs.chime = keep; }
      savePrefs({ chime: state.prefs.chime }); render();
    }
  }

  function load() {
    return api("GET", "/api/greenhouse/climate").then(function (r) {
      if (!r.ok || !r.data || !r.data.ok) {
        if (r.status === 401 || r.status === 403) { try { sessionStorage.setItem("wcpp_climate_ok", JSON.stringify({ ok: false, t: Date.now() })); } catch (e) {} if (root) root.remove(); stop(); }
        return;
      }
      state.data = r.data;
      state.prefs = Object.assign(state.prefs, r.data.prefs || {});
      if (root && state.prefs.pill) applyPos(state.prefs.pill.x, state.prefs.pill.y);
      render();
    }).catch(function () {});
  }

  // Auto-sync interval (user-chosen: Off / 5 / 15 / 30 / 60 min) shared across tabs (localStorage lock + BroadcastChannel).
  function autoMin() { var v = Number(state.prefs.autoMin); return [0, 5, 15, 30, 60].indexOf(v) >= 0 ? v : 15; }
  function sync(force) {
    var now = Date.now(), last = 0, ms = autoMin() * 60000;
    try { last = Number(localStorage.getItem(LOCK_KEY) || 0); } catch (e) {}
    if (!force && (ms === 0 || now - last < ms)) return load();
    try { localStorage.setItem(LOCK_KEY, String(now)); } catch (e) {}
    state.loading = true; if (state.open) render();
    return api("POST", "/api/greenhouse/sensors/govee/sync", {}).catch(function () {}).then(function () {
      state.loading = false;
      return load();
    }).then(function () { if (bc) try { bc.postMessage({ type: "updated" }); } catch (e) {} });
  }
  // Targeted refresh: only ping the listed devices (saves Govee API quota).
  function syncDevices(keys) {
    keys = (keys || []).filter(Boolean);
    if (!keys.length) return;
    state.loading = true; if (state.open) render();
    return api("POST", "/api/greenhouse/sensors/govee/sync", { devices: keys }).catch(function () {}).then(function () {
      state.loading = false;
      return load();
    }).then(function () { if (bc) try { bc.postMessage({ type: "updated" }); } catch (e) {} });
  }

  var timer = null;
  function stop() { if (timer) clearInterval(timer); timer = null; }
  if (bc) bc.onmessage = function (ev) { if (ev && ev.data && (ev.data.type === "updated" || ev.data.type === "prefs")) load(); };
  global.addEventListener("storage", function (e) { if (e.key === LOCK_KEY) setTimeout(load, 4000); });
  doc.addEventListener("visibilitychange", function () { if (doc.visibilityState === "visible") sync(false); });

  function start() {
    try { if (localStorage.getItem("wcpp_gh_unit") === "F") state.prefs.unit = "F"; } catch (e) {}
    load().then(function () { sync(false); });
    // Tick every minute; sync() itself decides whether the chosen interval has elapsed.
    timer = setInterval(function () { if (doc.visibilityState !== "hidden") sync(false); }, 60000);
  }
  global.WCPPClimatePanel = { refresh: function () { return sync(true); }, refreshDevices: syncDevices, reload: load };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else start();
})(window);
