(function () {
  var state = { tab: "spots", data: null };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function hydrateShell() {
    [["/header.html", "header-container"], ["/sidebar.html", "sidebar-container"], ["/footer.html", "footer-container"]].forEach(function (pair) {
      var el = document.getElementById(pair[1]);
      if (!el || el.children.length) return;
      fetch(pair[0]).then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
        if (html) el.innerHTML = html;
      }).catch(function () {});
    });
  }

  function openSheet(title, innerHtml, onMount) {
    var old = document.getElementById("mpSheetOverlay");
    if (old) old.remove();
    var overlay = document.createElement("div");
    overlay.id = "mpSheetOverlay";
    overlay.className = "id-viewfinder";
    overlay.style.cssText = "justify-content:flex-end;padding:0;z-index:2200;";
    overlay.innerHTML =
      '<div style="box-sizing:border-box;background:#fff;color:#163324;width:100%;max-width:520px;border-radius:20px 20px 0 0;padding:1.25rem 1.1rem 2rem;max-height:90vh;overflow-y:auto;box-shadow:0 -10px 30px rgba(0,0,0,0.28);">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.85rem;">' +
      '<h3 style="margin:0;font-family:var(--wcpp-serif);font-size:1.15rem;color:#163324;">' + esc(title) + '</h3>' +
      '<button type="button" id="mpSheetClose" class="id-btn id-btn--ghost id-btn--sm" aria-label="Close">✕</button>' +
      '</div>' +
      innerHtml +
      '</div>';
    document.body.appendChild(overlay);
    var close = function () { overlay.remove(); };
    overlay.querySelector("#mpSheetClose").addEventListener("click", close);
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    if (typeof onMount === "function") onMount(overlay, close);
  }

  function buildTaskGoogleCalUrl(opts) {
    var start = String(opts.startDate || new Date().toISOString().slice(0, 10)).replace(/-/g, "");
    var endRaw = String(opts.endDate || opts.startDate || new Date().toISOString().slice(0, 10)).replace(/-/g, "");
    var dates;
    if (opts.allDay) {
      // Google Calendar all-day end date is exclusive (+1 day)
      var d = new Date(endRaw.slice(0, 4) + "-" + endRaw.slice(4, 6) + "-" + endRaw.slice(6, 8) + "T12:00:00Z");
      d.setUTCDate(d.getUTCDate() + 1);
      var endExcl = d.toISOString().slice(0, 10).replace(/-/g, "");
      dates = start + "/" + endExcl;
    } else {
      var st = String(opts.startTime || "09:00").replace(":", "") + "00";
      var et = String(opts.endTime || "09:30").replace(":", "") + "00";
      dates = start + "T" + st + "/" + endRaw + "T" + et;
    }
    var desc = (opts.notes ? opts.notes + "\n\n" : "") +
      (opts.spotName ? "Garden Spot: " + opts.spotName + "\n" : "") +
      "Manage your garden schedule at https://www.plantproject.ca/my-plants.html";
    var params = new URLSearchParams({
      action: "TEMPLATE",
      text: opts.title + " · plantproject.ca",
      dates: dates,
      details: desc,
    });
    if (opts.repeatDays > 0) {
      var rrule = opts.repeatDays === 1 ? "FREQ=DAILY"
        : opts.repeatDays === 7 ? "FREQ=WEEKLY"
        : opts.repeatDays === 14 ? "FREQ=WEEKLY;INTERVAL=2"
        : opts.repeatDays === 30 ? "FREQ=MONTHLY"
        : "FREQ=DAILY;INTERVAL=" + opts.repeatDays;
      params.set("recur", "RRULE:" + rrule);
    }
    return "https://calendar.google.com/calendar/render?" + params.toString();
  }

  function render() {
    var d = state.data;
    if (!d) return;
    var content = document.getElementById("mpContent");
    var summary = document.getElementById("mpSummary");
    var weatherPill = document.getElementById("mpWeatherPill");
    if (summary) {
      summary.textContent = d.plants.length + " plant" + (d.plants.length === 1 ? "" : "s") + " · " + d.spots.length + " spot" + (d.spots.length === 1 ? "" : "s");
    }
    if (weatherPill && d.weather) {
      weatherPill.textContent = d.weather.label + " · " + Math.round(d.weather.tempC) + "°C" + (d.weather.rainMm >= 5 ? " · Rain expected" : "");
    }

    if (state.tab === "spots") {
      if (!d.spots.length) {
        content.innerHTML = '<div class="mp-card"><h3>No plants saved yet</h3><p class="mp-meta">Snap a plant in the Identifier and tap Add to My Garden to start your first spot.</p><a class="id-btn id-btn--primary id-btn--sm" href="/insect-id.html?mode=plant" style="align-self:flex-start;">Identify a Plant</a></div>';
      } else {
        content.innerHTML = '<div class="mp-grid">' + d.spots.map(function (sp) {
          var inSpot = d.plants.filter(function (p) { return p.spotName === sp.name; });
          return '<article class="mp-card">' +
            '<h3>' + esc(sp.name) + '</h3>' +
            '<div class="mp-meta">' + esc(sp.siteType) + ' · ' + esc(sp.light.replace(/_/g, " ")) + ' · ' + sp.plantCount + ' plant' + (sp.plantCount === 1 ? "" : "s") + '</div>' +
            inSpot.map(function (p) {
              return '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;padding-top:0.35rem;border-top:1px solid #eef4ef;">' +
                '<div><strong>' + esc(p.nickname || p.common_name) + '</strong><div class="mp-meta">Water: ' + esc(p.nextWaterDate) + (p.weatherNote ? " · " + esc(p.weatherNote) : "") + '</div></div>' +
                '<button type="button" class="id-btn id-btn--secondary id-btn--sm" data-water-id="' + esc(p.id) + '">Watered ✓</button>' +
                '</div>';
            }).join("") +
            '</article>';
        }).join("") + '</div>';
      }
    } else if (state.tab === "plants") {
      content.innerHTML = '<div class="mp-grid">' + (d.plants.length ? d.plants.map(function (p) {
        var tags = [];
        if (p.care && p.care.isBcNative) tags.push('<span class="id-shop-badge id-shop-badge--in">BC Native Plant</span>');
        if (p.care && p.care.light) tags.push('<span class="id-shop-pot">' + esc(p.care.light) + '</span>');
        if (p.care && p.care.bloom) tags.push('<span class="id-shop-pot">Bloom: ' + esc(p.care.bloom) + '</span>');
        return '<article class="mp-card">' +
          (tags.length ? '<div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center;">' + tags.join("") + '</div>' : '') +
          '<h3><a href="' + esc(p.profileUrl || "/plants.html") + '" style="color:inherit;text-decoration:none;">' + esc(p.nickname || p.common_name) + '</a></h3>' +
          '<div class="mp-meta"><em>' + esc(p.latin_name || "") + '</em> · ' + esc(p.spotName) + (p.planting ? ' · ' + esc(p.planting) : '') + '</div>' +
          '<div class="mp-meta">Next water: <strong>' + esc(p.nextWaterDate) + '</strong>' + (p.weatherNote ? ' (' + esc(p.weatherNote) + ')' : '') + ' · Info ' + p.completeness + '%</div>' +
          '<div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-top:0.45rem;">' +
          '<button type="button" class="id-btn id-btn--primary id-btn--sm" data-water-id="' + esc(p.id) + '">Watered ✓</button>' +
          '<button type="button" class="id-btn id-btn--secondary id-btn--sm" data-edit-id="' + esc(p.id) + '">Edit Info</button>' +
          (p.googleWaterUrl ? '<a class="id-btn id-btn--secondary id-btn--sm" href="' + esc(p.googleWaterUrl) + '" target="_blank" rel="noopener"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>Add to Calendar</a>' : '') +
          '<a class="id-btn id-btn--ghost id-btn--sm" href="' + esc(p.profileUrl || "/plants.html") + '">Profile</a>' +
          '<a class="id-btn id-btn--ghost id-btn--sm" href="/garden.html?q=' + encodeURIComponent(p.latin_name || p.common_name) + '">Bed Designer</a>' +
          '<button type="button" class="id-btn id-btn--ghost id-btn--sm" data-del-id="' + esc(p.id) + '" aria-label="Remove ' + esc(p.common_name) + '">Remove</button>' +
          '</div></article>';
      }).join("") : '<div class="mp-card"><p class="mp-meta">No plants saved yet.</p></div>') + '</div>';
    } else {
      var tasksHtml = (d.customTasks || []).map(function (t) {
        return '<div class="mp-card" style="flex-direction:row;justify-content:space-between;align-items:center;">' +
          '<div><strong>' + esc(t.title) + '</strong><div class="mp-meta">Due ' + esc(t.due_at) + (t.spot_name ? " · " + esc(t.spot_name) : "") + '</div></div>' +
          '<button type="button" class="id-btn id-btn--secondary id-btn--sm" data-done-task="' + esc(t.id) + '">Done ✓</button>' +
          '</div>';
      }).join("");
      var waterTasks = d.plants.map(function (p) {
        return '<div class="mp-card" style="flex-direction:row;justify-content:space-between;align-items:center;">' +
          '<div><strong>Water ' + esc(p.nickname || p.common_name) + '</strong><div class="mp-meta">' + esc(p.nextWaterDate) + ' · ' + esc(p.spotName) + '</div></div>' +
          '<button type="button" class="id-btn id-btn--secondary id-btn--sm" data-water-id="' + esc(p.id) + '">Watered ✓</button>' +
          '</div>';
      }).join("");
      content.innerHTML = '<div style="display:flex;flex-direction:column;gap:0.6rem;">' + (tasksHtml + waterTasks || '<div class="mp-card"><p class="mp-meta">No upcoming tasks.</p></div>') + '</div>';
    }

    // Wire actions
    content.querySelectorAll("[data-water-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        btn.disabled = true;
        fetch("/api/saved-plants/" + encodeURIComponent(btn.getAttribute("data-water-id")) + "/care", {
          method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task: "water" })
        }).then(function () { load(); });
      });
    });
    content.querySelectorAll("[data-done-task]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        btn.disabled = true;
        fetch("/api/my-plants/tasks/" + encodeURIComponent(btn.getAttribute("data-done-task")), {
          method: "PATCH", credentials: "same-origin"
        }).then(function () { load(); });
      });
    });
    content.querySelectorAll("[data-edit-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var pid = btn.getAttribute("data-edit-id");
        var p = d.plants.find(function (x) { return x.id === pid; });
        if (!p) return;
        var spotOpts = ["Front Yard", "Backyard", "Veggie Bed", "Flower Bed", "Patio", "Balcony", "Sunny Window", "Living Room", "My Garden"];
        if (p.spotName && spotOpts.indexOf(p.spotName) === -1) spotOpts.unshift(p.spotName);
        var html =
          '<form id="mpEditForm" style="display:flex;flex-direction:column;gap:0.7rem;">' +
          '<label style="font-size:0.8125rem;font-weight:700;">Garden Spot<select name="siteName" style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;">' +
          spotOpts.map(function (s) { return '<option value="' + esc(s) + '"' + (p.spotName === s ? " selected" : "") + '>' + esc(s) + '</option>'; }).join("") +
          '</select></label>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Light<select name="light" style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;">' +
          '<option value="full_sun"' + (p.light === "full_sun" ? " selected" : "") + '>Full Sun (6+ hours)</option>' +
          '<option value="part_sun"' + (!p.light || p.light === "part_sun" ? " selected" : "") + '>Part Sun / Part Shade</option>' +
          '<option value="shade"' + (p.light === "shade" ? " selected" : "") + '>Shade</option>' +
          '</select></label>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Planted In<select name="planting" style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;">' +
          '<option value="ground"' + (!p.planting || p.planting === "ground" ? " selected" : "") + '>In the Ground</option>' +
          '<option value="pot"' + (p.planting === "pot" ? " selected" : "") + '>In a Pot</option>' +
          '</select></label>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Nickname (optional)<input name="nickname" type="text" value="' + esc(p.nickname || "") + '" placeholder="e.g., Front Fence Fern" style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;"></label>' +
          '<button type="submit" class="id-btn id-btn--primary" style="margin-top:0.3rem;">Save Changes</button>' +
          '</form>';
        openSheet("Edit " + (p.nickname || p.common_name), html, function (ov, close) {
          ov.querySelector("#mpEditForm").addEventListener("submit", function (e) {
            e.preventDefault();
            var fd = new FormData(e.target);
            fetch("/api/saved-plants/" + encodeURIComponent(pid), {
              method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                siteName: fd.get("siteName"),
                light: fd.get("light"),
                planting: fd.get("planting"),
                nickname: fd.get("nickname"),
              })
            }).then(function () { close(); load(); });
          });
        });
      });
    });
    content.querySelectorAll("[data-del-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!confirm("Remove this plant from My Plants?")) return;
        btn.disabled = true;
        fetch("/api/saved-plants/" + encodeURIComponent(btn.getAttribute("data-del-id")), {
          method: "DELETE", credentials: "same-origin"
        }).then(function () { load(); });
      });
    });

    // Recommended in-stock shop plants
    var recSec = document.getElementById("mpRecommended");
    var recGrid = document.getElementById("mpRecGrid");
    if (recSec && recGrid && d.recommendedShop && d.recommendedShop.length) {
      recSec.hidden = false;
      recGrid.innerHTML = d.recommendedShop.map(function (item) {
        return '<div class="id-shop-card id-shop-card--in"><div class="id-shop-card__main">' +
          '<div class="id-shop-card__top"><span class="id-shop-badge id-shop-badge--in">' + esc(item.availableQty) + ' in stock</span>' +
          (item.potSize ? '<span class="id-shop-pot">' + esc(item.potSize) + '</span>' : '') + '</div>' +
          '<div class="id-shop-card__name">' + esc(item.name) + '</div>' +
          '<div class="id-shop-card__price">$' + (item.priceCents / 100).toFixed(2) + ' CAD</div></div>' +
          '<a class="id-btn id-btn--primary id-btn--sm" href="' + esc(item.orderUrl) + '">Add to Order</a></div>';
      }).join("");
    }
  }

  function load() {
    fetch("/api/my-plants", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) {
        if (r.status === 401) {
          document.getElementById("mpAuthGate").hidden = false;
          document.getElementById("mpApp").hidden = true;
          return null;
        }
        return r.json();
      })
      .then(function (j) {
        if (!j || !j.ok) return;
        state.data = j;
        document.getElementById("mpAuthGate").hidden = true;
        document.getElementById("mpApp").hidden = false;
        document.getElementById("mpFab").hidden = false;
        render();
      }).catch(function () {});
  }

  document.addEventListener("DOMContentLoaded", function () {
    hydrateShell();
    document.querySelectorAll("[data-mp-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tab = btn.getAttribute("data-mp-tab");
        document.querySelectorAll("[data-mp-tab]").forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        render();
      });
    });
    var fabToggle = document.getElementById("mpFabToggle");
    var fabMenu = document.getElementById("mpFabMenu");
    if (fabToggle && fabMenu) {
      fabToggle.addEventListener("click", function () {
        var open = fabMenu.hidden;
        fabMenu.hidden = !open;
        fabToggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }
    var newTaskBtn = document.getElementById("mpNewTaskBtn");
    if (newTaskBtn) {
      newTaskBtn.addEventListener("click", function () {
        if (fabMenu) fabMenu.hidden = true;
        var today = new Date().toISOString().slice(0, 10);
        var spots = (state.data && state.data.spots ? state.data.spots.map(function (s) { return s.name; }) : []);
        var inpStyle = "box-sizing:border-box;width:100%;margin-top:0.25rem;padding:0.55rem 0.65rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;background:#fff;";
        var html =
          '<form id="mpTaskForm" style="display:flex;flex-direction:column;gap:0.75rem;">' +
          '<div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center;">' +
          ["Water Garden", "Mulch Bed", "Prune", "Check for Pests", "Fertilize", "Other"].map(function (q) {
            return '<button type="button" class="id-shot-chip" data-qtask="' + esc(q) + '">' + esc(q) + '</button>';
          }).join("") +
          '</div>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Task Title<input name="title" required placeholder="e.g., Mulch Front Bed" style="' + inpStyle + '"></label>' +
          '<label style="display:flex;align-items:center;gap:0.5rem;font-size:0.8125rem;font-weight:700;"><input type="checkbox" name="allDay" id="mpAllDay" checked> All-Day Event</label>' +
          '<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0.6rem;">' +
          '<label style="font-size:0.8125rem;font-weight:700;min-width:0;">Start Date<input name="startDate" type="date" value="' + today + '" style="' + inpStyle + '"></label>' +
          '<label style="font-size:0.8125rem;font-weight:700;min-width:0;">End Date<input name="endDate" type="date" value="' + today + '" style="' + inpStyle + '"></label>' +
          '</div>' +
          '<div id="mpTimeRow" style="display:none;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0.6rem;">' +
          '<label style="font-size:0.8125rem;font-weight:700;min-width:0;">Start Time<input name="startTime" type="time" value="09:00" style="' + inpStyle + '"></label>' +
          '<label style="font-size:0.8125rem;font-weight:700;min-width:0;">End Time<input name="endTime" type="time" value="09:30" style="' + inpStyle + '"></label>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0.6rem;">' +
          '<label style="font-size:0.8125rem;font-weight:700;min-width:0;">Repeat<select name="repeatDays" id="mpRepeatSel" style="' + inpStyle + '">' +
          '<option value="0">Does Not Repeat</option><option value="1">Daily</option><option value="7">Weekly</option><option value="14">Every 2 Weeks</option><option value="30">Monthly</option><option value="custom">Custom…</option>' +
          '</select></label>' +
          '<label style="font-size:0.8125rem;font-weight:700;min-width:0;">Garden Spot<select name="spotName" id="mpSpotSel" style="' + inpStyle + '">' +
          '<option value="">All Spots</option>' +
          spots.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join("") +
          '<option value="__other__">Other…</option>' +
          '</select></label></div>' +
          '<div id="mpCustomRow" style="display:none;gap:0.6rem;">' +
          '<input name="customRepeatDays" id="mpCustomDays" type="number" min="1" max="365" placeholder="Repeat Every N Days" style="' + inpStyle + 'display:none;">' +
          '<input name="customSpot" id="mpCustomSpot" type="text" placeholder="Enter Garden Spot Name" style="' + inpStyle + 'display:none;">' +
          '</div>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Notes (Optional)<input name="notes" type="text" placeholder="Add reminder notes or tools needed…" style="' + inpStyle + '"></label>' +
          '<label style="display:flex;align-items:center;gap:0.5rem;font-size:0.8125rem;font-weight:700;"><input type="checkbox" name="addCal" checked> Open in Google Calendar on Save</label>' +
          '<button type="submit" class="id-btn id-btn--primary" style="width:100%;">Save Care Task</button>' +
          '</form>';
        openSheet("Create Care Task", html, function (ov, close) {
          var titleInp = ov.querySelector('input[name="title"]');
          var allDayCb = ov.querySelector("#mpAllDay");
          var timeRow = ov.querySelector("#mpTimeRow");
          var repSel = ov.querySelector("#mpRepeatSel");
          var spotSel = ov.querySelector("#mpSpotSel");
          var customRow = ov.querySelector("#mpCustomRow");
          var customDays = ov.querySelector("#mpCustomDays");
          var customSpot = ov.querySelector("#mpCustomSpot");
          var syncCustom = function () {
            var showD = repSel.value === "custom";
            var showS = spotSel.value === "__other__";
            customDays.style.display = showD ? "block" : "none";
            customSpot.style.display = showS ? "block" : "none";
            customRow.style.display = (showD || showS) ? "flex" : "none";
          };
          allDayCb.addEventListener("change", function () { timeRow.style.display = allDayCb.checked ? "none" : "grid"; });
          repSel.addEventListener("change", syncCustom);
          spotSel.addEventListener("change", syncCustom);
          ov.querySelectorAll("[data-qtask]").forEach(function (b) {
            b.addEventListener("click", function () {
              var val = b.getAttribute("data-qtask");
              if (val === "Other") { titleInp.value = ""; titleInp.focus(); }
              else { titleInp.value = val; }
            });
          });
          ov.querySelector("#mpTaskForm").addEventListener("submit", function (e) {
            e.preventDefault();
            var fd = new FormData(e.target);
            var title = String(fd.get("title") || "").trim();
            var startDate = String(fd.get("startDate") || today);
            var endDate = String(fd.get("endDate") || startDate);
            var repeatDays = repSel.value === "custom" ? Number(fd.get("customRepeatDays") || 0) : Number(repSel.value || 0);
            var spotName = spotSel.value === "__other__" ? String(fd.get("customSpot") || "").trim() : String(spotSel.value || "");
            if (!title) return;
            fetch("/api/my-plants/tasks", {
              method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                title: title,
                dueAt: startDate,
                repeatDays: repeatDays,
                spotName: spotName || undefined,
              })
            }).then(function () {
              if (fd.get("addCal")) {
                window.open(buildTaskGoogleCalUrl({
                  title: title,
                  startDate: startDate,
                  endDate: endDate,
                  allDay: Boolean(fd.get("allDay")),
                  startTime: fd.get("startTime"),
                  endTime: fd.get("endTime"),
                  repeatDays: repeatDays,
                  spotName: spotName,
                  notes: String(fd.get("notes") || "").trim(),
                }), "_blank", "noopener");
              }
              close();
              state.tab = "upcoming";
              load();
            });
          });
        });
      });
    }
    var setTownBtn = document.getElementById("mpSetTownBtn");
    if (setTownBtn) {
      setTownBtn.addEventListener("click", function () {
        var cur = (state.data && state.data.weather && state.data.weather.label) || "Surrey, BC";
        var html =
          '<form id="mpTownForm" style="display:flex;flex-direction:column;gap:0.7rem;">' +
          '<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">' +
          ["Surrey, BC", "Vancouver, BC", "Burnaby, BC", "Langley, BC", "Victoria, BC"].map(function (c) {
            return '<button type="button" class="id-shot-chip" data-qtown="' + esc(c) + '">' + esc(c) + '</button>';
          }).join("") +
          '</div>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Town or Postal Code<input name="location" value="' + esc(cur) + '" required style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;"></label>' +
          '<button type="submit" class="id-btn id-btn--primary">Save Location</button>' +
          '</form>';
        openSheet("Weather Location", html, function (ov, close) {
          ov.querySelectorAll("[data-qtown]").forEach(function (b) {
            b.addEventListener("click", function () { ov.querySelector('input[name="location"]').value = b.getAttribute("data-qtown"); });
          });
          ov.querySelector("#mpTownForm").addEventListener("submit", function (e) {
            e.preventDefault();
            var loc = String(new FormData(e.target).get("location") || "").trim();
            fetch("/api/my-plants/location", {
              method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ location: loc })
            }).then(function () { close(); load(); });
          });
        });
      });
    }
    load();
  });
})();
