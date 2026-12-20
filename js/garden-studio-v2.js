/* West Coast Plant Project — Garden Bed Designer & Companion Planner Studio v2
 * Powers the Studio v2 view switcher, live KPI gauge strip, and explainable KPI modals
 * without mutating core bed-simulator monolith internals.
 */
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isCompareView() {
    return window.location.search.indexOf("view=compare") !== -1;
  }

  function readLiveGardenStats() {
    // Gather live stats from Bed Simulator DOM/state and Companion Planner DOM
    var bedWidthFt = 8;
    var bedLengthFt = 4;
    var placedCount = 0;
    var companionGood = 0;
    var companionBad = 0;
    var selectedCrops = [];

    // 1. Check Bed Simulator state if exposed or persisted
    try {
      var simState = (window.WCPPBedSimulatorUI && window.WCPPBedSimulatorUI.getState)
        ? window.WCPPBedSimulatorUI.getState()
        : null;
      if (simState) {
        if (Number.isFinite(Number(simState.widthFt))) bedWidthFt = Number(simState.widthFt);
        if (Number.isFinite(Number(simState.lengthFt))) bedLengthFt = Number(simState.lengthFt);
        if (Array.isArray(simState.plants)) placedCount = simState.plants.length;
      }
    } catch (_) {}

    // 2. Fallback: read bed dimension inputs or SVG plant nodes if present
    var wInput = document.querySelector('#bedWidthInput, input[data-bed-dim="width"], input[name="bedWidth"]');
    var lInput = document.querySelector('#bedLengthInput, input[data-bed-dim="length"], input[name="bedLength"]');
    if (wInput && Number.isFinite(parseFloat(wInput.value)) && parseFloat(wInput.value) > 0) {
      bedWidthFt = parseFloat(wInput.value);
    }
    if (lInput && Number.isFinite(parseFloat(lInput.value)) && parseFloat(lInput.value) > 0) {
      bedLengthFt = parseFloat(lInput.value);
    }

    if (!placedCount) {
      var placedNodes = document.querySelectorAll('.bed-plant-token, .bs-plant-node, [data-bed-plant-id]');
      if (placedNodes.length) placedCount = placedNodes.length;
    }

    // 3. Read selected crops in Companion Planner dropdowns
    document.querySelectorAll('select.plant-select').forEach(function (sel) {
      if (sel.value && sel.selectedOptions && sel.selectedOptions[0]) {
        selectedCrops.push(sel.selectedOptions[0].textContent.trim());
      }
    });

    // 4. Count companion badges if rendered in DOM
    companionGood = document.querySelectorAll('.companion-good, .bs-synergy-good, [data-companion="good"]').length;
    companionBad = document.querySelectorAll('.companion-bad, .bs-synergy-bad, [data-companion="bad"]').length;

    var areaSqFt = Math.max(1, Math.round(bedWidthFt * bedLengthFt * 10) / 10);
    var areaSqM = Math.round(areaSqFt * 0.092903 * 10) / 10;
    var totalPlants = placedCount || selectedCrops.length;
    var density = areaSqFt > 0 ? (totalPlants / areaSqFt) : 0;

    var companionScore = 100;
    if (companionGood + companionBad > 0) {
      companionScore = Math.round((companionGood / (companionGood + companionBad)) * 100);
    } else if (totalPlants === 0) {
      companionScore = null;
    }

    return {
      bedWidthFt: bedWidthFt,
      bedLengthFt: bedLengthFt,
      areaSqFt: areaSqFt,
      areaSqM: areaSqM,
      placedCount: placedCount,
      selectedCrops: selectedCrops,
      totalPlants: totalPlants,
      density: density,
      companionGood: companionGood,
      companionBad: companionBad,
      companionScore: companionScore
    };
  }

  function updateKpiStrip() {
    var s = readLiveGardenStats();
    var areaVal = $("wcppKpiAreaVal");
    var plantsVal = $("wcppKpiPlantsVal");
    var compVal = $("wcppKpiCompVal");
    var compDot = $("wcppKpiCompDot");
    var sunVal = $("wcppKpiSunVal");

    if (areaVal) areaVal.textContent = s.areaSqFt + " ft² (" + s.areaSqM + " m²)";
    if (plantsVal) {
      plantsVal.textContent = s.placedCount > 0
        ? (s.placedCount + " placed")
        : (s.selectedCrops.length > 0 ? (s.selectedCrops.length + " compared") : "0 plants");
    }
    if (compVal) {
      if (s.companionScore === null) {
        compVal.textContent = "Ready";
        if (compDot) compDot.className = "wcpp-kpi-dot";
      } else {
        compVal.textContent = s.companionScore + "% (" + s.companionGood + "✓ / " + s.companionBad + "!)";
        if (compDot) {
          compDot.className = "wcpp-kpi-dot " + (s.companionScore >= 80 ? "" : (s.companionScore >= 55 ? "is-warn" : "is-danger"));
        }
      }
    }
    if (sunVal) {
      var activeFilters = [];
      document.querySelectorAll('#filterBar .chip[aria-pressed="true"]').forEach(function (c) {
        activeFilters.push(c.textContent.trim());
      });
      sunVal.textContent = activeFilters.length ? activeFilters.slice(0, 2).join(" · ") : "Full Sun / Coastal BC";
    }
  }

  function openKpiModal(kind) {
    var backdrop = $("wcppGardenKpiModalBackdrop");
    var title = $("wcppGardenKpiModalTitle");
    var body = $("wcppGardenKpiModalBody");
    if (!backdrop || !title || !body) return;

    var s = readLiveGardenStats();
    if (kind === "area") {
      title.textContent = "Bed Area & Planting Density (Live)";
      body.innerHTML =
        '<div class="wcpp-formula-row"><span>Bed Dimensions</span><strong>' + s.bedWidthFt + ' ft × ' + s.bedLengthFt + ' ft</strong></div>' +
        '<div class="wcpp-formula-row"><span>Total Surface Area</span><strong>' + s.areaSqFt + ' ft² (' + s.areaSqM + ' m²)</strong></div>' +
        '<div class="wcpp-formula-row"><span>Current Planting Density</span><strong>' + s.density.toFixed(2) + ' plants / ft²</strong></div>' +
        '<p class="wcpp-kpi-note">Intensive raised-bed spacing typically targets <strong>0.5–1.5 plants/ft²</strong> for fruiting crops and up to <strong>4–9 plants/ft²</strong> for greens and roots. Adjust bed dimensions in the Bed Designer toolbar to recalculate live.</p>';
    } else if (kind === "plants") {
      title.textContent = "Active Crops & Bed Inventory (Live)";
      var cropList = s.selectedCrops.length
        ? s.selectedCrops.map(escapeHtml).join(", ")
        : "No crops selected in the Companion Planner yet.";
      body.innerHTML =
        '<div class="wcpp-formula-row"><span>Plants Placed in Bed</span><strong>' + s.placedCount + '</strong></div>' +
        '<div class="wcpp-formula-row"><span>Crops in Companion Matrix</span><strong>' + s.selectedCrops.length + '</strong></div>' +
        '<div class="wcpp-formula-row"><span>Selected Varieties</span><strong>' + cropList + '</strong></div>' +
        '<p class="wcpp-kpi-note">Use <strong>Garden Bed Designer</strong> to arrange plants spatially or switch to <strong>Companion &amp; Crop Planner</strong> to compare soil pH, spacing, pests, and beneficial insects side by side.</p>';
    } else if (kind === "companions") {
      title.textContent = "Companion Compatibility Score (Live)";
      body.innerHTML =
        '<div class="wcpp-formula-row"><span>Beneficial Pairings</span><strong>' + s.companionGood + '</strong></div>' +
        '<div class="wcpp-formula-row"><span>Antagonist / Conflict Pairs</span><strong>' + s.companionBad + '</strong></div>' +
        '<div class="wcpp-formula-row"><span>Compatibility Score</span><strong>' + (s.companionScore === null ? "Add 2+ crops to score" : (s.companionScore + "%")) + '</strong></div>' +
        '<p class="wcpp-kpi-note">Compatibility checks allelopathy, shared pest pressure, nutrient competition, and pollinator/predator attraction. Aim for <strong>≥ 80%</strong> with zero antagonist pairs in the same bed.</p>';
    } else {
      title.textContent = "Sun, Water & BC Climate Fit (Live)";
      body.innerHTML =
        '<div class="wcpp-formula-row"><span>Target Zone</span><strong>Coastal &amp; South Coast BC (Zones 7b–9a)</strong></div>' +
        '<div class="wcpp-formula-row"><span>Sun &amp; Moisture Grouping</span><strong>Group high-water crops on drip zones</strong></div>' +
        '<div class="wcpp-formula-row"><span>Recommended Orientation</span><strong>Tall crops on North edge of bed</strong></div>' +
        '<p class="wcpp-kpi-note">Placing tall or trellised crops (tomatoes, pole beans, corn) along the north side prevents shading lower-growing lettuce, herbs, and root crops across the BC growing season.</p>';
    }

    backdrop.classList.add("is-open");
    var closeBtn = $("wcppGardenKpiModalClose");
    if (closeBtn) closeBtn.focus();
  }

  function closeKpiModal() {
    var backdrop = $("wcppGardenKpiModalBackdrop");
    if (backdrop) backdrop.classList.remove("is-open");
  }

  function initStudioV2() {
    var designerBtn = $("wcppViewDesignerBtn");
    var compareBtn = $("wcppViewCompareBtn");
    var compareMode = isCompareView();

    if (designerBtn) designerBtn.setAttribute("aria-pressed", compareMode ? "false" : "true");
    if (compareBtn) compareBtn.setAttribute("aria-pressed", compareMode ? "true" : "false");

    document.querySelectorAll("[data-wcpp-kpi]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openKpiModal(btn.getAttribute("data-wcpp-kpi"));
      });
    });

    var closeBtn = $("wcppGardenKpiModalClose");
    var backdrop = $("wcppGardenKpiModalBackdrop");
    if (closeBtn) closeBtn.addEventListener("click", closeKpiModal);
    if (backdrop) {
      backdrop.addEventListener("click", function (e) {
        if (e.target === backdrop) closeKpiModal();
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeKpiModal();
    });

    updateKpiStrip();
    // Refresh KPIs on user interaction and periodically when bed simulator updates
    document.addEventListener("change", function () { setTimeout(updateKpiStrip, 120); });
    document.addEventListener("click", function () { setTimeout(updateKpiStrip, 200); });
    setInterval(updateKpiStrip, 2500);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initStudioV2);
  } else {
    initStudioV2();
  }
})();
