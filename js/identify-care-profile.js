/**
 * Renders Planta-inspired Plant Care Profile, In-Our-Shop cards, Calendar reminders,
 * and Share/Garden actions inside the Identifier result card.
 */
(function (global) {
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatCad(cents) {
    return "$" + (Number(cents || 0) / 100).toFixed(2) + " CAD";
  }

  /** Render "Grow this at home" / "Invite it to your garden" shop cards. */
  function renderShopSection(shopMatches, subjectType) {
    if (!shopMatches) return "";
    var inStock = Array.isArray(shopMatches.inStock) ? shopMatches.inStock : [];
    var comingSoon = Array.isArray(shopMatches.comingSoon) ? shopMatches.comingSoon : [];
    if (!inStock.length && !comingSoon.length) return "";

    var heading =
      subjectType === "plant"
        ? shopMatches.matchType === "genus"
          ? "Close Relatives in Our Plant Shop"
          : "Grow This at Home"
        : shopMatches.matchType === "host"
          ? "Invite It to Your Garden (Host Plants)"
          : "Invite Pollinators & Garden Allies";

    var cards = inStock
      .map(function (item) {
        return (
          '<div class="id-shop-card id-shop-card--in">' +
          '<div class="id-shop-card__main">' +
          '<div class="id-shop-card__top">' +
          '<span class="id-shop-badge id-shop-badge--in">' + esc(item.availableQty) + " in stock</span>" +
          (item.potSize ? '<span class="id-shop-pot">' + esc(item.potSize) + "</span>" : "") +
          "</div>" +
          '<div class="id-shop-card__name">' + esc(item.name) + "</div>" +
          (item.latinName ? '<div class="id-shop-card__latin">' + esc(item.latinName) + "</div>" : "") +
          '<div class="id-shop-card__price">' + formatCad(item.priceCents) + "</div>" +
          "</div>" +
          '<a class="id-btn id-btn--primary id-btn--sm" href="' + esc(item.orderUrl) + '">Add to Order</a>' +
          "</div>"
        );
      })
      .join("");

    var soonCards = comingSoon
      .map(function (item) {
        return (
          '<div class="id-shop-card id-shop-card--soon">' +
          '<div class="id-shop-card__main">' +
          '<div class="id-shop-card__top">' +
          '<span class="id-shop-badge id-shop-badge--soon">' +
          (item.allowPreorder ? "Pre-Order Open" : "Back in season soon") +
          "</span>" +
          (item.potSize ? '<span class="id-shop-pot">' + esc(item.potSize) + "</span>" : "") +
          "</div>" +
          '<div class="id-shop-card__name">' + esc(item.name) + "</div>" +
          (item.latinName ? '<div class="id-shop-card__latin">' + esc(item.latinName) + "</div>" : "") +
          "</div>" +
          (item.allowPreorder
            ? '<a class="id-btn id-btn--secondary id-btn--sm" href="' + esc(item.orderUrl) + '">Pre-Order</a>'
            : '<button type="button" class="id-btn id-btn--secondary id-btn--sm" data-notify-plant="' +
              esc(item.plantId) +
              '" data-notify-name="' +
              esc(item.name) +
              '">Notify me</button>') +
          "</div>"
        );
      })
      .join("");

    return (
      '<section class="id-care-section" id="id-sec-shop">' +
      '<h3 class="id-care-heading">' + esc(heading) + "</h3>" +
      '<div class="id-shop-grid">' + cards + soonCards + "</div>" +
      "</section>"
    );
  }

  /** Render Google Calendar links + .ics download + Pro weekly email toggle. */
  function renderCalendarSection(calendar, scientificName, commonName, plantSlug, isPro) {
    if (!Array.isArray(calendar) || !calendar.length) return "";
    var links = calendar
      .map(function (ev) {
        return (
          '<a class="id-cal-row" href="' +
          esc(ev.googleUrl) +
          '" target="_blank" rel="noopener">' +
          '<span class="id-cal-row__title">' + esc(ev.title.replace(" · plantproject.ca", "")) + "</span>" +
          '<span class="id-cal-row__cta"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px;" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>Add to Calendar →</span>' +
          "</a>"
        );
      })
      .join("");

    var icsUrl =
      "/api/identify/calendar.ics?latin=" +
      encodeURIComponent(scientificName || "") +
      "&name=" +
      encodeURIComponent(commonName || "");

    var proToggle = isPro
      ? '<button type="button" class="id-btn id-btn--secondary id-btn--sm" id="idReminderToggle" aria-pressed="false" ' +
        'data-latin="' + esc(scientificName || "") + '" data-name="' + esc(commonName || "") + '" data-slug="' + esc(plantSlug || "") + '">' +
        "Email me weekly care reminders</button>"
      : '<a class="id-btn id-btn--secondary id-btn--sm" href="/pricing">Try Pro free for 7 days for weekly care emails</a>';

    return (
      '<section class="id-care-section" id="id-sec-calendar">' +
      '<h3 class="id-care-heading">Care Reminders</h3>' +
      '<p class="id-care-sub">One tap adds reminders to Google Calendar, or download the full season for iPhone &amp; Outlook.</p>' +
      '<div class="id-cal-list">' + links + "</div>" +
      '<div class="id-cal-actions">' +
      '<a class="id-btn id-btn--secondary id-btn--sm" href="' + esc(icsUrl) + '" download>Download full season (.ics)</a>' +
      proToggle +
      "</div>" +
      "</section>"
    );
  }

  /** Render Jan-Dec month bar for bloom/planting months. */
  function renderMonthStrip(bloomText) {
    if (!bloomText) return "";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var lower = bloomText.toLowerCase();
    var pills = months
      .map(function (m) {
        var active = lower.indexOf(m.toLowerCase()) !== -1;
        return '<span class="id-month-dot' + (active ? " is-active" : "") + '">' + m + "</span>";
      })
      .join("");
    return '<div class="id-month-strip" aria-label="Bloom months: ' + esc(bloomText) + '">' + pills + "</div>";
  }

  /** Render the full tabbed care profile for plant scans. */
  function renderPlantCareProfile(data) {
    var care = data.care || {};
    var sci = data.result && data.result.identification ? data.result.identification.scientific_name : "";
    var common = data.result && data.result.identification ? data.result.identification.common_name : "";
    var hasToxic = care.toxicity && !/^none|non-toxic/i.test(care.toxicity);

    var quickTiles =
      '<div class="id-quick-tiles">' +
      '<div class="id-quick-tile"><span class="id-quick-tile__lbl">Care Level</span><strong>' + esc(care.maintenance || "Moderate") + "</strong></div>" +
      '<div class="id-quick-tile"><span class="id-quick-tile__lbl">Sun</span><strong>' + esc(care.light || "Part Sun") + "</strong></div>" +
      '<div class="id-quick-tile"><span class="id-quick-tile__lbl">Water</span><strong>' + esc(care.moisture || "Medium") + "</strong></div>" +
      '<div class="id-quick-tile' + (hasToxic ? " id-quick-tile--warn" : "") + '"><span class="id-quick-tile__lbl">Pet &amp; Kid Safety</span><strong>' +
      (hasToxic ? "Use Caution" : "Generally Safe") +
      "</strong></div>" +
      "</div>";

    var tabs =
      '<nav class="id-care-tabs" aria-label="Plant care sections">' +
      '<a href="#id-sec-water" class="id-care-tab">Water</a>' +
      '<a href="#id-sec-light" class="id-care-tab">Light &amp; Soil</a>' +
      '<a href="#id-sec-safety" class="id-care-tab">Safety</a>' +
      (care.bloom || care.sowing ? '<a href="#id-sec-season" class="id-care-tab">Seasons</a>' : "") +
      (data.propagation && data.propagation.length ? '<a href="#id-sec-prop" class="id-care-tab">Propagation</a>' : "") +
      (care.visitors && care.visitors.length ? '<a href="#id-sec-visitors" class="id-care-tab">Pests &amp; Visitors</a>' : "") +
      '<a href="#id-sec-calendar" class="id-care-tab">Reminders</a>' +
      '<a href="#id-sec-shop" class="id-care-tab">In Our Shop</a>' +
      "</nav>";

    var sections = "";

    // Water
    sections +=
      '<section class="id-care-section" id="id-sec-water">' +
      '<h3 class="id-care-heading">Water</h3>' +
      '<p class="id-care-text">' + esc(care.watering || care.moistureNotes || "Water deeply when the top inch of soil feels dry, especially during its first summer.") + "</p>" +
      '<a class="id-care-link" href="/guide-drought-tolerant.html">Watering &amp; Drought-Tolerant Guide →</a>' +
      "</section>";

    // Light & Soil
    sections +=
      '<section class="id-care-section" id="id-sec-light">' +
      '<h3 class="id-care-heading">Light &amp; Soil</h3>' +
      '<dl class="fe-dl">' +
      (care.light ? '<div class="fe-dl-row"><dt>Preferred Light</dt><dd>' + esc(care.light) + "</dd></div>" : "") +
      (care.soil ? '<div class="fe-dl-row"><dt>Soil Texture</dt><dd>' + esc(care.soil) + "</dd></div>" : "") +
      (care.soilNotes ? '<div class="fe-dl-row"><dt>Soil Notes</dt><dd>' + esc(care.soilNotes) + "</dd></div>" : "") +
      (care.height ? '<div class="fe-dl-row"><dt>Mature Size</dt><dd>' + esc(care.height) + "</dd></div>" : "") +
      (care.zone ? '<div class="fe-dl-row"><dt>Hardiness Zone</dt><dd>' + esc(care.zone) + "</dd></div>" : "") +
      "</dl>" +
      '<a class="id-care-link" href="/guide-shade-plants.html">Shade &amp; Sun Planting Guide →</a>' +
      "</section>";

    // Pet & Kid Safety
    sections +=
      '<section class="id-care-section' + (hasToxic ? " id-care-section--warn" : "") + '" id="id-sec-safety">' +
      '<h3 class="id-care-heading">Pet &amp; Kid Safety</h3>' +
      '<p class="id-care-text">' + esc(care.toxicity || (data.result && data.result.safety ? data.result.safety.summary : "No known severe toxicity recorded in our database. Always verify with a local reference before ingesting any wild plant.")) + "</p>" +
      (care.edibility ? '<p class="id-care-sub"><strong>Edibility:</strong> ' + esc(care.edibility) + "</p>" : "") +
      "</section>";

    // Bloom & Planting Months
    if (care.bloom || care.sowing || care.pruning) {
      sections +=
        '<section class="id-care-section" id="id-sec-season">' +
        '<h3 class="id-care-heading">Bloom &amp; Planting Months</h3>' +
        (care.bloom ? '<p class="id-care-sub"><strong>Bloom:</strong> ' + esc(care.bloom) + "</p>" + renderMonthStrip(care.bloom) : "") +
        (care.sowing ? '<p class="id-care-sub"><strong>Planting / Sowing:</strong> ' + esc(care.sowing) + "</p>" : "") +
        (care.pruning ? '<p class="id-care-sub"><strong>Pruning:</strong> ' + esc(care.pruning) + "</p>" : "") +
        "</section>";
    }

    // Propagation
    if (data.propagation && data.propagation.length) {
      sections +=
        '<section class="id-care-section" id="id-sec-prop">' +
        '<h3 class="id-care-heading">Propagation</h3>' +
        data.propagation
          .map(function (p) {
            return '<p class="id-care-text"><strong>' + esc(p.method) + ":</strong> " + esc(p.notes) + "</p>";
          })
          .join("") +
        "</section>";
    }

    // Pests & Visitors
    if ((care.visitors && care.visitors.length) || care.pollinators) {
      var visitorPills = (care.visitors || [])
        .map(function (v) {
          return (
            '<a class="fe-token-pill" href="/plants.html?tab=insects&q=' +
            encodeURIComponent(v.latin) +
            '">' +
            esc(v.latin) +
            (v.group ? " (" + esc(v.group) + ")" : "") +
            "</a>"
          );
        })
        .join("");
      sections +=
        '<section class="id-care-section" id="id-sec-visitors">' +
        '<h3 class="id-care-heading">Pollinators &amp; Insect Visitors</h3>' +
        (care.pollinators ? '<p class="id-care-text">' + esc(care.pollinators) + "</p>" : "") +
        (visitorPills ? '<div class="fe-pill-list">' + visitorPills + "</div>" : "") +
        '<a class="id-care-link" href="/guide-pollinators.html">BC Pollinator Guide →</a>' +
        "</section>";
    }

    sections += renderCalendarSection(data.calendar, sci, common, care.slug, data.quota && data.quota.isPro);
    sections += renderShopSection(data.shopMatches, "plant");

    // Sticky bottom action bar + Report mistake
    var bottomBar =
      '<div class="id-care-report">' +
      '<span>Something look off?</span> ' +
      '<a href="/contact?topic=id-report&species=' + encodeURIComponent(sci || common) + '">Tap to report</a>' +
      "</div>" +
      '<div class="id-sticky-bar">' +
      '<button type="button" class="id-btn id-btn--primary" id="idAddToGardenBtn" ' +
      'data-plant-id="' + esc(care.slug || sci) + '" data-common="' + esc(common) + '" data-latin="' + esc(sci) + '">' +
      "Add to My Garden</button>" +
      '<button type="button" class="id-btn id-btn--secondary id-heart-btn" id="idQuickSaveHeart" aria-pressed="false" aria-label="Quick save to My Plants">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>' +
      "</button>" +
      "</div>";

    return (
      '<div class="id-care-profile">' +
      (care.isBcNative ? '<span class="id-native-badge">BC Native Plant</span>' : "") +
      quickTiles +
      tabs +
      sections +
      bottomBar +
      "</div>"
    );
  }

  /** Attach click handlers for Notify-me, Reminder toggle, and Quick-Save heart inside a container. */
  function wireCareActions(container, opts) {
    if (!container) return;
    // Notify-me buttons
    container.querySelectorAll("[data-notify-plant]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var plantId = btn.getAttribute("data-notify-plant");
        var plantName = btn.getAttribute("data-notify-name") || "this plant";
        btn.disabled = true;
        btn.textContent = "Adding…";
        fetch("/api/shop/notify", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plantId: plantId }),
        })
          .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (res) {
            if (!res.ok) throw new Error(res.j.error || "Could not sign up.");
            btn.textContent = "On the list ✓";
          })
          .catch(function (err) {
            btn.disabled = false;
            btn.textContent = "Notify me";
            alert(err.message || "Could not sign up for " + plantName);
          });
      });
    });

    // Pro weekly care reminder toggle
    var remBtn = container.querySelector("#idReminderToggle");
    if (remBtn) {
      remBtn.addEventListener("click", function () {
        var nextActive = remBtn.getAttribute("aria-pressed") !== "true";
        remBtn.disabled = true;
        fetch("/api/identify/reminders", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scientificName: remBtn.getAttribute("data-latin"),
            commonName: remBtn.getAttribute("data-name"),
            plantSlug: remBtn.getAttribute("data-slug"),
            active: nextActive,
          }),
        })
          .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (res) {
            if (!res.ok) throw new Error(res.j.error || "Could not update reminder.");
            remBtn.setAttribute("aria-pressed", nextActive ? "true" : "false");
            remBtn.textContent = nextActive ? "Weekly care emails: On ✓" : "Email me weekly care reminders";
          })
          .catch(function (err) { alert(err.message); })
          .finally(function () { remBtn.disabled = false; });
      });
    }

    // Quick-save heart (saves immediately to saved_plants)
    var heartBtn = container.querySelector("#idQuickSaveHeart");
    if (heartBtn) {
      heartBtn.addEventListener("click", function () {
        var addBtn = container.querySelector("#idAddToGardenBtn");
        var plantId = addBtn ? addBtn.getAttribute("data-plant-id") : "";
        var common = addBtn ? addBtn.getAttribute("data-common") : "";
        var latin = addBtn ? addBtn.getAttribute("data-latin") : "";
        heartBtn.disabled = true;
        fetch("/api/saved-plants", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plantId: plantId || latin || common, commonName: common, latinName: latin, category: "native" }),
        })
          .then(function (r) { return r.json(); })
          .then(function () {
            heartBtn.setAttribute("aria-pressed", "true");
            heartBtn.classList.add("is-saved");
          })
          .catch(function () { heartBtn.disabled = false; });
      });
    }

    // Add to My Garden setup sheet hook
    var gardenBtn = container.querySelector("#idAddToGardenBtn");
    if (gardenBtn && typeof opts?.onAddToGarden === "function") {
      gardenBtn.addEventListener("click", function () {
        opts.onAddToGarden({
          plantId: gardenBtn.getAttribute("data-plant-id"),
          commonName: gardenBtn.getAttribute("data-common"),
          latinName: gardenBtn.getAttribute("data-latin"),
        });
      });
    }
  }

  global.WCPPCareProfile = {
    renderShopSection: renderShopSection,
    renderCalendarSection: renderCalendarSection,
    renderPlantCareProfile: renderPlantCareProfile,
    wireCareActions: wireCareActions,
  };
})(window);
