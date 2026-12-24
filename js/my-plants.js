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
    overlay.style.justifyContent = "flex-end";
    overlay.style.padding = "0";
    overlay.innerHTML =
      '<div style="background:#fff;color:#163324;width:min(520px,100vw);border-radius:20px 20px 0 0;padding:1.25rem 1.25rem 1.75rem;max-height:88vh;overflow-y:auto;box-shadow:0 -10px 30px rgba(0,0,0,0.25);">' +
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

  function buildTaskGoogleCalUrl(title, dueAt) {
    var ymd = String(dueAt || new Date().toISOString().slice(0, 10)).replace(/-/g, "");
    var params = new URLSearchParams({
      action: "TEMPLATE",
      text: title + " · plantproject.ca",
      dates: ymd + "/" + ymd,
      details: "Garden care reminder from My Plants on https://www.plantproject.ca/my-plants.html",
    });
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
        var html =
          '<form id="mpTaskForm" style="display:flex;flex-direction:column;gap:0.7rem;">' +
          '<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">' +
          ["Water garden", "Mulch bed", "Prune", "Check for pests", "Fertilize"].map(function (q) {
            return '<button type="button" class="id-shot-chip" data-qtask="' + esc(q) + '">' + esc(q) + '</button>';
          }).join("") +
          '</div>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Task Name<input name="title" required placeholder="e.g., Mulch the front bed" style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;"></label>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;">' +
          '<label style="font-size:0.8125rem;font-weight:700;">Due Date<input name="dueAt" type="date" value="' + today + '" style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;"></label>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Repeat<select name="repeatDays" style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;">' +
          '<option value="0">One-time</option><option value="7">Every week</option><option value="14">Every 2 weeks</option><option value="30">Every month</option>' +
          '</select></label></div>' +
          '<label style="font-size:0.8125rem;font-weight:700;">Garden Spot<select name="spotName" style="width:100%;margin-top:0.25rem;padding:0.55rem;border:1px solid #c5d8cb;border-radius:10px;font:inherit;">' +
          '<option value="">All spots</option>' +
          spots.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join("") +
          '</select></label>' +
          '<label style="display:flex;align-items:center;gap:0.5rem;font-size:0.8125rem;font-weight:700;"><input type="checkbox" name="addCal" checked> Also open Add to Calendar</label>' +
          '<button type="submit" class="id-btn id-btn--primary">Save Care Task</button>' +
          '</form>';
        openSheet("Create Care Task", html, function (ov, close) {
          ov.querySelectorAll("[data-qtask]").forEach(function (b) {
            b.addEventListener("click", function () { ov.querySelector('input[name="title"]').value = b.getAttribute("data-qtask"); });
          });
          ov.querySelector("#mpTaskForm").addEventListener("submit", function (e) {
            e.preventDefault();
            var fd = new FormData(e.target);
            var title = String(fd.get("title") || "").trim();
            var dueAt = String(fd.get("dueAt") || today);
            if (!title) return;
            fetch("/api/my-plants/tasks", {
              method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                title: title,
                dueAt: dueAt,
                repeatDays: Number(fd.get("repeatDays") || 0),
                spotName: fd.get("spotName") || undefined,
              })
            }).then(function () {
              if (fd.get("addCal")) window.open(buildTaskGoogleCalUrl(title, dueAt), "_blank", "noopener");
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
