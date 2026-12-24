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
          (p.googleWaterUrl ? '<a class="id-btn id-btn--secondary id-btn--sm" href="' + esc(p.googleWaterUrl) + '" target="_blank" rel="noopener">Google Cal</a>' : '') +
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
        var spot = prompt("Garden spot (e.g., Front Yard, Backyard, Patio, Sunny Window):", p.spotName || "Backyard");
        if (spot == null) return;
        var light = prompt("Light (full_sun, part_sun, or shade):", p.light || "part_sun");
        if (light == null) return;
        var planting = prompt("Planted in pot or ground?", p.planting || "ground");
        if (planting == null) return;
        fetch("/api/saved-plants/" + encodeURIComponent(pid), {
          method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ siteName: spot.trim(), light: light.trim(), planting: planting.trim() })
        }).then(function () { load(); });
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
        var title = prompt("What care task would you like to add? (e.g., Mulch the front bed)");
        if (!title || !title.trim()) return;
        fetch("/api/my-plants/tasks", {
          method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: title.trim() })
        }).then(function () { state.tab = "upcoming"; load(); });
      });
    }
    var setTownBtn = document.getElementById("mpSetTownBtn");
    if (setTownBtn) {
      setTownBtn.addEventListener("click", function () {
        var loc = prompt("Enter your town or postal code (default: Surrey, BC):", (state.data && state.data.weather && state.data.weather.label) || "Surrey, BC");
        if (loc == null) return;
        fetch("/api/my-plants/location", {
          method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ location: loc.trim() })
        }).then(function () { load(); });
      });
    }
    load();
  });
})();
