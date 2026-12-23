/* West Coast Plant Project — Greenhouse Designer Simulator
 * 6-tab BC commercial greenhouse workspace with Pro/Preview gating,
 * Google Maps + Solar Shade integration, 2D SVG floorplan, DLI lighting,
 * VPD/HD/DIF/CO2 climate, A+B fertigation & water temp, and IPM + Crop Log.
 */
(function () {
  "use strict";

  var STORAGE_KEY = "wcpp_greenhouse_designer_v1";
  var LOG_STORAGE_KEY = "wcpp_greenhouse_croplog_v1";
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  // Monthly baseline outdoor DLI (mol/m2/day) for BC Lower Mainland (~49°N)
  var BC_OUTDOOR_DLI = [6.5, 11.0, 18.5, 27.0, 35.5, 40.5, 42.0, 36.0, 26.5, 15.0, 7.5, 5.5];

  var DEFICIENCY_DATA = {
    mobile: [
      { nutrient: "Nitrogen (N)", symptom: "Uniform yellowing (chlorosis) starting on oldest lower leaves; stunted growth." },
      { nutrient: "Phosphorus (P)", symptom: "Dark green to purplish/bronze lower leaves; slow root and shoot development (worsened by cold water <12 °C)." },
      { nutrient: "Potassium (K)", symptom: "Marginal scorching/necrosis on older leaf edges; weak stems and poor fruit quality." },
      { nutrient: "Magnesium (Mg)", symptom: "Interveinal chlorosis on older leaves while veins remain green; common when K or Ca is excessive." }
    ],
    immobile: [
      { nutrient: "Calcium (Ca)", symptom: "Blossom-end rot, tipburn, and distorted new growing points; triggered by low transpiration (high RH / low VPD)." },
      { nutrient: "Iron (Fe)", symptom: "Sharp interveinal chlorosis on newest upper leaves; often caused by high root-zone pH (>6.5) or cold/wet media." },
      { nutrient: "Boron (B)", symptom: "Brittle stems, hollow pith, death of apical growing point, and poor pollen set." },
      { nutrient: "Sulfur (S) / Manganese (Mn)", symptom: "General yellowing or speckling on young leaves; check Tank B sulphates and pH." }
    ]
  };

  var DEFAULT_STATE = {
    units: "metric",
    cropId: "tomato",
    site: {
      structureId: "gothic-arch",
      bays: 1,
      widthM: 9.1,
      lengthM: 30.5,
      gutterHeightM: 2.1,
      ridgeHeightM: 4.9,
      rotationDeg: 90,
      glazingId: "double-poly",
      framingPresetId: "standard",
      framingLossPct: 13,
      lat: 49.1913,
      lon: -122.8490,
      month: 6,
      day: 15,
      hour: 13,
      sunView: "daily"
    },
    benches: {
      typeId: "rolling-ebb-flow",
      widthM: 1.8,
      lengthM: 26.0,
      aisleM: 0.6,
      count: 4,
      containerMode: "trays",
      presetId: "tray-1020",
      unitWidthCm: 27.9,
      unitLengthCm: 54.6,
      spacingMode: "p2p",
      gapCm: 0
    },
    lighting: {
      typeId: "led-hort",
      watts: 650,
      count: 24,
      efficacy: 2.8,
      hours: 14,
      dimPct: 100,
      rateKwh: 0.115
    },
    climate: {
      airTempC: 22.0,
      rhPct: 70,
      leafOffsetC: -1.0,
      co2Ppm: 900,
      dayTempC: 22.0,
      nightTempC: 18.0,
      dayHours: 14,
      dipDropC: 2.0
    },
    fertigation: {
      presetId: "floriculture-200l",
      tankAL: 200,
      tankBL: 200,
      acidL: 100,
      mixL: 1000,
      injectorType: "dosatron",
      ratio: 100,
      waterTempC: 19.0,
      dripEc: 2.2,
      drainEc: 2.8,
      dripPh: 5.8,
      drainPh: 6.2,
      overdrainPct: 25,
      alkalinityPpm: 65,
      defMode: "mobile",
      saltUnit: "g",
      tankARows: [],
      tankBRows: []
    }
  };

  var state = null;
  var cropLog = [];
  var mapActive = false;
  var solarActive = false;
  var solarDailyHoursOverride = null;

  // Canvas-First Studio State
  var selectedBenchId = null;
  var selectedEquipId = null;
  var selectedBioSpot = null; // { kind: "pest" | "pred", benchId: string }
  var activeHeatmap = "none";
  var sunPlayTimer = null;
  var snapEnabled = true;
  var gridSnapMode = "standard"; // "standard" (0.25m) | "fine" (0.05m) | "off"
  var alignSnapEnabled = true;
  var showMeasurements = true;
  var activeAlignGuide = null;
  var canvasLocked = false;
  var dynamicBioPredators = [];
  var dynamicBioPests = [];

  var EQUIP_DEFAULTS = {
    toplight: { label: "Toplight LED", color: "#f59e0b", watts: 650, efficacy: 2.9, heightM: 2.2, beamDeg: 120, dimPct: 100, spectrum: "Full Broad" },
    interplant: { label: "Interplant LED Bar", color: "#d946ef", lengthM: 8.0, wattsPerM: 45, efficacy: 3.1, dualSided: true, canopyHeightM: 1.1, dimPct: 100, spectrum: "Red/Blue 80/20" },
    haf: { label: "HAF Fan", color: "#0284c7", cfm: 1800, throwM: 12, diameterIn: 16 },
    exhaust: { label: "Exhaust Fan", color: "#0369a1", cfm: 10500, throwM: 18 },
    roofvent: { label: "Roof Ridge Vent", color: "#0ea5e9", lengthM: 6.0, widthM: 1.2, openingPct: 50, ventType: "Rack & Pinion Ridge" },
    rollup: { label: "Sidewall Roll-Up", color: "#06b6d4", lengthM: 10.0, widthM: 1.5, openingPct: 60, ventType: "Motorized Roll-Up" },
    louver: { label: "Intake Louver", color: "#38bdf8", widthM: 1.2, heightM: 1.2, openingPct: 75, ventType: "Motorized Shutters" },
    wetpad: { label: "Evaporative Wet Pad", color: "#14b8a6", lengthM: 6.0, heightM: 1.5, thicknessIn: 6, ventType: "CELdek 6-in Pad" },
    heater: { label: "Unit Heater", color: "#ea580c", kw: 30, throwM: 14 },
    drip: { label: "Drip Header", color: "#0d9488", zones: 4, flowLph: 2.0 },
    door: { label: "Entry Door", color: "#64748b", widthM: 1.8 },
    worktable: { label: "Potting Table", color: "#78716c", lengthM: 2.4, widthM: 1.0 },
    sensor: { label: "Live Sensor Pin", color: "#15803d", deviceName: "" }
  };

  // Bio-IPM Simulator State
  var bioTool = null; // e.g. "pest:mites" or "pred:persimilis"
  var bioWeek = 0;
  var bioTimer = null;
  var bioHistory = [];

  var BIO_PESTS = {
    mites: { name: "Spider Mites", growth: 1.55, spread: 0.14, matchedPred: "persimilis" },
    thrips: { name: "Thrips", growth: 1.42, spread: 0.18, matchedPred: "swirskii" },
    aphids: { name: "Aphids", growth: 1.65, spread: 0.16, matchedPred: "aphidius" },
    whitefly: { name: "Whitefly", growth: 1.38, spread: 0.15, matchedPred: "encarsia" },
    gnats: { name: "Fungus Gnats", growth: 1.35, spread: 0.12, matchedPred: "stratiolaelaps" }
  };

  var BIO_PREDATORS = {
    persimilis: { name: "P. persimilis", target: "mites", ratePerM2: 15, killPower: 1.85, minT: 15, maxT: 29, minRh: 60 },
    swirskii: { name: "A. swirskii", target: "thrips", ratePerM2: 50, killPower: 1.55, minT: 18, maxT: 32, minRh: 55 },
    aphidius: { name: "A. colemani", target: "aphids", ratePerM2: 4, killPower: 1.75, minT: 16, maxT: 28, minRh: 50 },
    encarsia: { name: "E. formosa", target: "whitefly", ratePerM2: 6, killPower: 1.6, minT: 19, maxT: 28, minRh: 50 },
    stratiolaelaps: { name: "S. scimitus", target: "gnats", ratePerM2: 100, killPower: 1.5, minT: 14, maxT: 28, minRh: 55 }
  };

  var BIO_BIOLOGICAL_CATEGORIES = {
    "Beneficial Insects & Mites": true,
    "Biocontrol": true,
    "Biocontrol, Beneficial Insects & Mites": true,
    "Entomopathogenic Fungi": true
  };

  var comboRegistry = {};

  function closeAllCombos(exceptId) {
    Object.keys(comboRegistry).forEach(function (id) {
      if (id !== exceptId && comboRegistry[id] && comboRegistry[id].close) {
        comboRegistry[id].close();
      }
    });
  }

  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest(".ghd-combo")) {
      closeAllCombos(null);
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeAllCombos(null);
  });

  function ensureSearchableCombo(selectEl, opts) {
    if (!selectEl) return null;
    var id = selectEl.id || ("combo-" + Math.random().toString(36).slice(2, 8));
    if (comboRegistry[id]) return comboRegistry[id];

    opts = opts || {};
    selectEl.style.display = "none";

    var wrap = document.createElement("div");
    wrap.className = "ghd-combo" + (opts.fullWidth ? " ghd-combo-full" : "");
    wrap.setAttribute("data-combo-for", id);

    var trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "ghd-combo-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = '<span class="ghd-combo-trigger-text"><span class="ghd-combo-label">Select...</span></span>' +
      '<svg class="ghd-combo-caret" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';

    var menu = document.createElement("div");
    menu.className = "ghd-combo-menu";
    menu.hidden = true;
    menu.innerHTML = '<div class="ghd-combo-search-wrap"><input type="search" class="ghd-combo-search" placeholder="' +
      escapeHtml(opts.placeholder || "Search...") + '" aria-label="' + escapeHtml(opts.placeholder || "Search options") + '"></div>' +
      '<div class="ghd-combo-list" role="listbox"></div>';

    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    selectEl.parentNode.insertBefore(wrap, selectEl.nextSibling);

    var searchInput = menu.querySelector(".ghd-combo-search");
    var listEl = menu.querySelector(".ghd-combo-list");
    var triggerTextEl = trigger.querySelector(".ghd-combo-trigger-text");
    var currentItems = [];

    function renderTrigger() {
      var val = selectEl.value;
      var found = currentItems.find(function (it) { return it.value === val; }) || currentItems[0];
      if (!found) {
        triggerTextEl.innerHTML = '<span class="ghd-combo-label">Select...</span>';
        return;
      }
      var badgeHtml = found.badge ? ('<span class="ghd-combo-badge ghd-badge-' + found.badgeTone + '">' + escapeHtml(found.badge) + '</span>') : "";
      triggerTextEl.innerHTML = '<span class="ghd-combo-label">' + escapeHtml(found.label) + '</span>' + badgeHtml;
    }

    function renderList(filterText) {
      var q = String(filterText || "").trim().toLowerCase();
      var groups = [];
      var groupMap = {};
      currentItems.forEach(function (it) {
        var hay = (it.label + " " + (it.sub || "") + " " + (it.badge || "") + " " + (it.searchText || "")).toLowerCase();
        if (q && hay.indexOf(q) === -1) return;
        var g = it.group || "Options";
        if (!groupMap[g]) {
          groupMap[g] = [];
          groups.push(g);
        }
        groupMap[g].push(it);
      });

      if (!groups.length) {
        listEl.innerHTML = '<div class="ghd-combo-empty">No matching options</div>';
        return;
      }

      var curVal = selectEl.value;
      var html = "";
      groups.forEach(function (gName) {
        html += '<div class="ghd-combo-group">' + escapeHtml(gName) + ' (' + groupMap[gName].length + ')</div>';
        groupMap[gName].forEach(function (it) {
          var isSel = it.value === curVal;
          var badgeHtml = it.badge ? ('<span class="ghd-combo-badge ghd-badge-' + it.badgeTone + '">' + escapeHtml(it.badge) + '</span>') : "";
          var subHtml = it.sub ? ('<span class="ghd-combo-opt-sub">' + escapeHtml(it.sub) + '</span>') : "";
          html += '<button type="button" class="ghd-combo-option" role="option" data-val="' + escapeHtml(it.value) + '" aria-selected="' + (isSel ? "true" : "false") + '">' +
            '<span class="ghd-combo-opt-main"><span class="ghd-combo-opt-title">' + escapeHtml(it.label) + '</span>' + subHtml + '</span>' +
            badgeHtml +
            '</button>';
        });
      });
      listEl.innerHTML = html;
    }

    function open() {
      closeAllCombos(id);
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      searchInput.value = "";
      renderList("");
      setTimeout(function () { searchInput.focus(); }, 10);
    }

    function close() {
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    }

    trigger.addEventListener("click", function (e) {
      e.stopPropagation();
      if (menu.hidden) open();
      else close();
    });

    searchInput.addEventListener("input", function () {
      renderList(searchInput.value);
    });

    listEl.addEventListener("click", function (e) {
      var optBtn = e.target.closest ? e.target.closest(".ghd-combo-option") : null;
      if (!optBtn) return;
      var nextVal = optBtn.getAttribute("data-val");
      selectEl.value = nextVal;
      renderTrigger();
      close();
      selectEl.dispatchEvent(new Event("change", { bubbles: true }));
    });

    var api = {
      setItems: function (items) {
        currentItems = items || [];
        selectEl.innerHTML = currentItems.map(function (it) {
          return '<option value="' + escapeHtml(it.value) + '">' + escapeHtml(it.label) + '</option>';
        }).join("");
        renderTrigger();
      },
      sync: function () {
        renderTrigger();
      },
      close: close
    };

    comboRegistry[id] = api;
    return api;
  }

  function getActiveCropKeywords() {
    var words = [];
    if (state && state.benches && Array.isArray(state.benches.items)) {
      state.benches.items.forEach(function (b) {
        if (b && b.cropId) words.push(String(b.cropId).toLowerCase());
        if (b && b.cropName) words.push(String(b.cropName).toLowerCase());
      });
    }
    if (state && state.crop && state.crop.id) words.push(String(state.crop.id).toLowerCase());
    if (state && state.crop && state.crop.name) words.push(String(state.crop.name).toLowerCase());
    var expanded = [];
    words.forEach(function (w) {
      expanded.push(w);
      w.split(/[^a-z0-9]+/).forEach(function (tok) {
        if (tok.length >= 4) expanded.push(tok.replace(/es$/, "").replace(/s$/, ""));
      });
    });
    return expanded.filter(function (v, i, a) { return v && a.indexOf(v) === i; });
  }

  function scorePestFit(pest, cropKeywords, climate) {
    var cropsStr = String(pest.crops || "").toLowerCase();
    var condStr = String(pest.conditions || "").toLowerCase();
    var cropMatch = false;
    if (cropsStr && cropKeywords.length) {
      cropMatch = cropKeywords.some(function (kw) { return cropsStr.indexOf(kw) !== -1; });
    } else if (pest.isCore) {
      cropMatch = true;
    }

    var t = (climate && typeof climate.airTempC === "number") ? climate.airTempC : 22;
    var rh = (climate && typeof climate.rhPct === "number") ? climate.rhPct : 70;
    var climateMatch = 0; // -1 poor, 0 neutral, +1 favorable
    if (condStr) {
      if ((condStr.indexOf("dry") !== -1 || condStr.indexOf("low humidity") !== -1) && rh <= 68 && t >= 20) climateMatch = 1;
      else if ((condStr.indexOf("humid") !== -1 || condStr.indexOf("moist") !== -1 || condStr.indexOf("wet") !== -1) && rh >= 70) climateMatch = 1;
      else if (condStr.indexOf("warm") !== -1 && t >= 20) climateMatch = 1;
      else if (condStr.indexOf("cool") !== -1 && t <= 19) climateMatch = 1;
      else if ((condStr.indexOf("dry") !== -1 && rh >= 82) || (condStr.indexOf("warm") !== -1 && t < 14)) climateMatch = -1;
    }

    if (cropMatch && climateMatch >= 0) {
      return { rank: 0, group: "Very Likely (Crop + Climate)", badge: "Very Likely", tone: "green" };
    }
    if (cropMatch || climateMatch > 0) {
      return { rank: 1, group: "Likely", badge: "Likely", tone: "amber" };
    }
    return { rank: 2, group: "Not Likely", badge: "Not Likely", tone: "red" };
  }

  function scoreBioFit(bio, climate) {
    var t = (climate && typeof climate.airTempC === "number") ? climate.airTempC : 22;
    var rh = (climate && typeof climate.rhPct === "number") ? climate.rhPct : 70;
    var minT = bio.minT || 15;
    var maxT = bio.maxT || 30;
    var minRh = bio.minRh || 50;
    var issues = 0;
    if (t < minT || t > maxT) issues++;
    if (rh < minRh) issues++;
    if (issues === 0) return { rank: 0, badge: "Optimal", tone: "green" };
    if (issues === 1) return { rank: 1, badge: "Moderate", tone: "amber" };
    return { rank: 2, badge: "Poor Fit", tone: "red" };
  }

  function populateBioIpmSelects(biosRows) {
    var pestSel = $("bioPestSelect");
    var predSel = $("bioPredSelect");
    if (!pestSel || !predSel) return;

    // 1. Build clean Biological-only predators (exclude chemicals & raw lab strains)
    var preds = Object.keys(BIO_PREDATORS).map(function (k) {
      var p = BIO_PREDATORS[k];
      return {
        id: k,
        name: p.name,
        sub: "Core BC Biocontrol",
        targets: p.target,
        relatedIds: [],
        category: "Core BC Biocontrol",
        minT: p.minT,
        maxT: p.maxT,
        minRh: p.minRh
      };
    });

    // 2. Build clean Pests strictly from Greenhouse Pests + 5 core BC pests
    var pests = [
      { id: "mites", name: "Spider Mites", sub: "Tetranychus urticae", crops: "tomato, cucumber, pepper, strawberry, rose, ornamentals", conditions: "warm dry", relatedIds: ["persimilis", "phytoseiulus-persimilis", "neoseiulus-californicus"], isCore: true },
      { id: "thrips", name: "Thrips", sub: "Frankliniella occidentalis", crops: "pepper, cucumber, tomato, chrysanthemum, gerbera, ornamentals", conditions: "warm", relatedIds: ["swirskii", "amblyseius-swirskii", "neoseiulus-cucumeris", "orius-insidiosus"], isCore: true },
      { id: "aphids", name: "Aphids", sub: "Myzus persicae / Aphis gossypii", crops: "pepper, cucumber, tomato, lettuce, herbs, ornamentals", conditions: "warm mild", relatedIds: ["aphidius", "aphidius-colemani", "aphidius-ervi", "chrysoperla-carnea"], isCore: true },
      { id: "whitefly", name: "Whitefly", sub: "Trialeurodes vaporariorum", crops: "tomato, cucumber, poinsettia, gerbera, ornamentals", conditions: "warm", relatedIds: ["encarsia", "encarsia-formosa", "eretmocerus-eremicus", "swirskii"], isCore: true },
      { id: "gnats", name: "Fungus Gnats", sub: "Bradysia spp.", crops: "propagation, plugs, poinsettia, herbs, lettuce, ornamentals", conditions: "humid moist wet", relatedIds: ["stratiolaelaps", "stratiolaelaps-scimitus", "steinernema-feltiae", "dalotia-coriaria"], isCore: true }
    ];
    var seenPestNames = { "two-spotted spider mite": true, "western flower thrips": true, "greenhouse whitefly": true };
    var seenPredNames = {};

    if (Array.isArray(biosRows) && biosRows.length) {
      biosRows.forEach(function (row) {
        var cat = String(row.category || "").trim();
        if (cat === "Greenhouse Pests") {
          var pName = String(row.metabolite || row.scientificName || "").trim();
          if (!pName || seenPestNames[pName.toLowerCase()]) return;
          seenPestNames[pName.toLowerCase()] = true;
          pests.push({
            id: row.id || ("pest-" + pests.length),
            name: pName,
            sub: String(row.scientificName || "").trim(),
            crops: String(row.crops || ""),
            conditions: String(row.conditions || ""),
            relatedIds: Array.isArray(row.relatedIds) ? row.relatedIds : [],
            isCore: false
          });
        } else if (BIO_BIOLOGICAL_CATEGORIES[cat]) {
          var sci = String(row.scientificName || row.metabolite || "").trim();
          if (!sci || seenPredNames[sci.toLowerCase()]) return;
          seenPredNames[sci.toLowerCase()] = true;
          var trade = row.tradeNames ? String(row.tradeNames).split(",")[0].trim() : "";
          var cond = String(row.conditions || "").toLowerCase();
          var minRh = cond.indexOf("70%") !== -1 ? 65 : (cond.indexOf("60%") !== -1 ? 58 : 50);
          preds.push({
            id: row.id || ("bio-" + preds.length),
            name: sci,
            sub: trade || cat,
            targets: String(row.targets || "").toLowerCase(),
            relatedIds: Array.isArray(row.relatedIds) ? row.relatedIds : [],
            category: cat,
            minT: 15,
            maxT: 30,
            minRh: minRh
          });
        }
      });
    }

    dynamicBioPredators = preds;
    dynamicBioPests = pests;

    refreshBioPestSelect();
    refreshBioPredSelect(pestSel.value || "mites");
  }

  function refreshBioPestSelect() {
    var pestSel = $("bioPestSelect");
    if (!pestSel || !dynamicBioPests.length) return;
    var prevPest = pestSel.value || "mites";
    var cropKeywords = getActiveCropKeywords();
    var climate = (state && state.climate) ? state.climate : { airTempC: 22, rhPct: 70 };

    var scored = dynamicBioPests.map(function (p) {
      var fit = scorePestFit(p, cropKeywords, climate);
      return {
        value: p.id,
        label: p.name,
        sub: p.sub || "",
        group: fit.group,
        rank: fit.rank,
        badge: fit.badge,
        badgeTone: fit.tone,
        searchText: (p.crops || "") + " " + (p.sub || "")
      };
    });

    // Sort by likelihood tier, then alphabetically
    scored.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.label.localeCompare(b.label);
    });

    var combo = ensureSearchableCombo(pestSel, { placeholder: "Search pests (e.g. spider mite, thrips)..." });
    if (combo) {
      combo.setItems(scored);
      if (scored.some(function (x) { return x.value === prevPest; })) pestSel.value = prevPest;
      else if (scored[0]) pestSel.value = scored[0].value;
      combo.sync();
    }
  }

  function refreshBioPredSelect(pestId) {
    var predSel = $("bioPredSelect");
    if (!predSel || !dynamicBioPredators.length) return;
    var prevPred = predSel.value;
    var pestObj = dynamicBioPests.find(function (p) { return p.id === pestId; });
    var needle = pestObj ? pestObj.name.toLowerCase().split(" ")[0] : String(pestId || "").toLowerCase();
    var pestRelated = (pestObj && Array.isArray(pestObj.relatedIds)) ? pestObj.relatedIds : [];
    var climate = (state && state.climate) ? state.climate : { airTempC: 22, rhPct: 70 };

    var items = dynamicBioPredators.map(function (pr) {
      var isMatched = (pestRelated.indexOf(pr.id) !== -1) ||
        (Array.isArray(pr.relatedIds) && pr.relatedIds.indexOf(pestId) !== -1) ||
        (needle && pr.targets && pr.targets.indexOf(needle) !== -1);
      var fit = scoreBioFit(pr, climate);
      return {
        value: pr.id,
        label: pr.name,
        sub: pr.sub || "",
        group: isMatched ? ("Matched for " + (pestObj ? pestObj.name : pestId)) : "Other Biocontrols",
        matchRank: isMatched ? 0 : 1,
        fitRank: fit.rank,
        badge: fit.badge,
        badgeTone: fit.tone,
        searchText: (pr.sub || "") + " " + (pr.targets || "")
      };
    });

    // Sort matched first, then climate fit, then alphabetically
    items.sort(function (a, b) {
      if (a.matchRank !== b.matchRank) return a.matchRank - b.matchRank;
      if (a.fitRank !== b.fitRank) return a.fitRank - b.fitRank;
      return a.label.localeCompare(b.label);
    });

    var combo = ensureSearchableCombo(predSel, { placeholder: "Search biocontrols (e.g. persimilis, swirskii)..." });
    if (combo) {
      combo.setItems(items);
      if (prevPred && items.some(function (x) { return x.value === prevPred; })) predSel.value = prevPred;
      else if (items[0]) predSel.value = items[0].value;
      combo.sync();
    }
  }

  function ensureBioIpm() {
    if (!state) return { pests: {}, preds: {} };
    if (!state.bioIpm) state.bioIpm = { pests: {}, preds: {} };
    if (!state.bioIpm.pests) state.bioIpm.pests = {};
    if (!state.bioIpm.preds) state.bioIpm.preds = {};
    return state.bioIpm;
  }

  function evalPredatorClimateFit(predKey) {
    var p = BIO_PREDATORS[predKey];
    if (!p || !state || !state.climate) return { factor: 1, note: "Optimal" };
    var t = state.climate.airTempC || 22;
    var rh = state.climate.rhPct || 70;
    var issues = [];
    var f = 1.0;
    if (t < p.minT) { f *= 0.55; issues.push("Too cool (<" + p.minT + "°C)"); }
    if (t > p.maxT) { f *= 0.5; issues.push("Too hot (>" + p.maxT + "°C)"); }
    if (rh < p.minRh) { f *= 0.6; issues.push("Low RH (<" + p.minRh + "%)"); }
    return { factor: f, note: issues.length ? issues.join(", ") : "Optimal climate" };
  }

  function stepBioSimWeek() {
    var bio = ensureBioIpm();
    var items = ensureBenchItems();
    if (!Object.keys(bio.pests).length && !Object.keys(bio.preds).length) {
      showToast("Click a bench with a Pest or Predator tool first.");
      return;
    }
    bioWeek = Math.min(8, bioWeek + 1);
    var nextPests = deepClone(bio.pests);
    var nextPreds = deepClone(bio.preds);
    var totalPest = 0;
    var totalPred = 0;

    items.forEach(function (b, idx) {
      var pEntry = bio.pests[b.id];
      var bEntry = bio.preds[b.id];
      if (pEntry && pEntry.level > 0) {
        var pMeta = BIO_PESTS[pEntry.type] || BIO_PESTS.mites;
        var level = pEntry.level * pMeta.growth;
        if (bEntry && bEntry.level > 0) {
          var prMeta = BIO_PREDATORS[bEntry.type];
          var matched = prMeta && prMeta.target === pEntry.type;
          var fit = evalPredatorClimateFit(bEntry.type);
          var power = (matched ? (prMeta.killPower || 1.6) : 0.35) * fit.factor;
          level = Math.max(0, level - bEntry.level * power);
          nextPreds[b.id].level = Math.max(0.2, +(bEntry.level * (matched ? 1.12 * fit.factor : 0.75)).toFixed(2));
        }
        nextPests[b.id].level = Math.min(10, +level.toFixed(2));
        if (nextPests[b.id].level < 0.15) delete nextPests[b.id];
        // Adjacent bench spread if uncontrolled
        if (level > 1.8 && items[idx + 1] && !nextPests[items[idx + 1].id]) {
          nextPests[items[idx + 1].id] = { type: pEntry.type, level: +(level * pMeta.spread).toFixed(2) };
        }
      }
      if (nextPests[b.id]) totalPest += nextPests[b.id].level;
      if (nextPreds[b.id]) totalPred += nextPreds[b.id].level;
    });

    bio.pests = nextPests;
    bio.preds = nextPreds;
    bioHistory.push({ week: bioWeek, pest: +totalPest.toFixed(1), pred: +totalPred.toFixed(1) });
    if (bioWeek >= 8 && bioTimer) {
      clearInterval(bioTimer);
      bioTimer = null;
      var playBtn = $("bioPlayBtn");
      if (playBtn) { playBtn.setAttribute("aria-pressed", "false"); playBtn.textContent = "Play 8w"; }
    }
    recalculateAll();
  }

  function autoDeployBeneficials() {
    var bio = ensureBioIpm();
    var items = ensureBenchItems();
    var deployed = 0;
    items.forEach(function (b) {
      var pEntry = bio.pests[b.id];
      if (pEntry && pEntry.level > 0) {
        var pMeta = BIO_PESTS[pEntry.type];
        if (pMeta) {
          bio.preds[b.id] = { type: pMeta.matchedPred, level: Math.max(1.5, +(pEntry.level * 1.15).toFixed(1)) };
          deployed++;
        }
      }
    });
    if (!deployed) {
      showToast("Drop at least one Pest Hotspot on a bench first.");
      return;
    }
    recalculateAll();
    showToast("Auto-deployed matched beneficials on " + deployed + " bench(es).");
  }

  function renderBioIpmLayer(ox, oy, scale, items) {
    var bio = ensureBioIpm();
    var out = [];
    var pe = bioTool ? "none" : "all";
    items.forEach(function (b) {
      var r = getBenchRect(b);
      var defX = r.x + r.w / 2;
      var defY = r.y + r.h / 2;
      var pEntry = bio.pests[b.id];
      var bEntry = bio.preds[b.id];
      if (bEntry && bEntry.level > 0) {
        var bx = ox + (typeof bEntry.xM === "number" ? bEntry.xM : defX) * scale;
        var by = oy + (typeof bEntry.yM === "number" ? bEntry.yM : defY) * scale;
        var br = Math.min(40, 12 + bEntry.level * 4.5);
        var bSel = selectedBioSpot && selectedBioSpot.kind === "pred" && selectedBioSpot.benchId === b.id;
        out.push(
          '<g class="ghd-bio-spot" data-bio-kind="pred" data-bench-id="' + escapeHtml(b.id) + '" pointer-events="' + pe + '">' +
          (bSel ? '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="' + (br + 4).toFixed(1) + '" fill="none" stroke="#059669" stroke-width="2" stroke-dasharray="3 2"/>' : '') +
          '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="' + br.toFixed(1) + '" fill="#10b981" fill-opacity="0.22" stroke="#059669" stroke-width="' + (bSel ? '2.4' : '1.6') + '" stroke-dasharray="4 3"/>' +
          '</g>'
        );
      }
      if (pEntry && pEntry.level > 0) {
        var px = ox + (typeof pEntry.xM === "number" ? pEntry.xM : defX) * scale;
        var py = oy + (typeof pEntry.yM === "number" ? pEntry.yM : defY) * scale;
        var pr = Math.min(36, 10 + pEntry.level * 4.5);
        var pSel = selectedBioSpot && selectedBioSpot.kind === "pest" && selectedBioSpot.benchId === b.id;
        out.push(
          '<g class="ghd-bio-spot" data-bio-kind="pest" data-bench-id="' + escapeHtml(b.id) + '" pointer-events="' + pe + '">' +
          (pSel ? '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (pr + 4).toFixed(1) + '" fill="none" stroke="#b91c1c" stroke-width="2" stroke-dasharray="3 2"/>' : '') +
          '<circle class="ghd-bio-pulse" cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + pr.toFixed(1) + '" fill="#dc2626" fill-opacity="0.3" stroke="#dc2626" stroke-width="' + (pSel ? '2.5' : '1.8') + '"/>' +
          '</g>'
        );
      }
    });
    return out.join("");
  }

  function renderBioIpmSummary() {
    var el = $("ghdBioIpmSummary");
    if (!el) return;
    var bio = ensureBioIpm();
    var pestKeys = Object.keys(bio.pests);
    var predKeys = Object.keys(bio.preds);
    if (!pestKeys.length && !predKeys.length && !bioHistory.length) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    var totalPest = pestKeys.reduce(function (s, k) { return s + (bio.pests[k].level || 0); }, 0);
    var totalPred = predKeys.reduce(function (s, k) { return s + (bio.preds[k].level || 0); }, 0);
    var climateNotes = [];
    predKeys.forEach(function (k) {
      var fit = evalPredatorClimateFit(bio.preds[k].type);
      if (fit.factor < 0.85 && climateNotes.indexOf(fit.note) === -1) climateNotes.push(fit.note);
    });
    var verdictCls = "is-ok", verdictTxt = "Controlled";
    if (climateNotes.length) { verdictCls = "is-warn"; verdictTxt = "Climate Mismatch: " + climateNotes[0]; }
    else if (totalPest > totalPred * 1.1 && totalPest > 0.5) { verdictCls = "is-danger"; verdictTxt = "Under-Dosed (Outbreak Risk)"; }

    var spark = "";
    if (bioHistory.length > 1) {
      var maxV = Math.max(5, bioHistory.reduce(function (m, h) { return Math.max(m, h.pest, h.pred); }, 0));
      var w = 110, h = 24;
      var pPts = bioHistory.map(function (pt, idx) {
        return ((idx / (bioHistory.length - 1)) * w).toFixed(1) + "," + (h - (pt.pest / maxV) * (h - 4) - 2).toFixed(1);
      }).join(" ");
      var bPts = bioHistory.map(function (pt, idx) {
        return ((idx / (bioHistory.length - 1)) * w).toFixed(1) + "," + (h - (pt.pred / maxV) * (h - 4) - 2).toFixed(1);
      }).join(" ");
      spark = '<svg width="110" height="24" viewBox="0 0 110 24" aria-label="Pest vs predator curve"><polyline fill="none" stroke="#dc2626" stroke-width="1.8" points="' + pPts + '"/><polyline fill="none" stroke="#059669" stroke-width="1.8" points="' + bPts + '"/></svg>';
    }

    el.innerHTML =
      '<div><strong>Week ' + bioWeek + '/8</strong> · Pest Load: <strong style="color:#dc2626">' + totalPest.toFixed(1) + '</strong> · Beneficials: <strong style="color:#059669">' + totalPred.toFixed(1) + '</strong></div>' +
      '<div style="display:flex;align-items:center;gap:8px;">' + spark + '<span class="ghd-bio-verdict ' + verdictCls + '">' + escapeHtml(verdictTxt) + '</span></div>';
  }

  function ensureEquipment() {
    if (!state) return [];
    if (!Array.isArray(state.equipment)) state.equipment = [];
    return state.equipment;
  }

  function addEquipmentItem(type) {
    var def = EQUIP_DEFAULTS[type];
    if (!def) return;
    pushUndoSnapshot();
    var list = ensureEquipment();
    var count = list.filter(function (x) { return x.type === type; }).length + 1;
    var id = "eq-" + type + "-" + Date.now().toString(36).slice(-4);
    var item = Object.assign({
      id: id,
      type: type,
      xM: snapVal(state.site.lengthM * 0.5),
      yM: snapVal(state.site.widthM * state.site.bays * 0.5),
      rotationDeg: 0
    }, deepClone(def));
    item.label = def.label + " " + count;
    list.push(item);
    selectedBenchId = null;
    selectedEquipId = id;
    recalculateAll();
    showToast("Placed " + item.label);
  }

  function autoGridToplightLeds() {
    var def = EQUIP_DEFAULTS.toplight;
    if (!def) return;
    pushUndoSnapshot();
    var siteM = computeSiteMetrics();
    var crop = getActiveCrop();
    var l = state.lighting || {};
    var hours = Math.max(4, Number(l.hours) || 14);
    var watts = Number(l.watts) || def.watts || 650;
    var eff = Number(l.efficacy) || def.efficacy || 2.9;
    var dim = Math.max(10, Number(l.dimPct) || 100) / 100;
    var targetDli = (crop && crop.targetDliMin) ? crop.targetDliMin : 18;
    // Size for winter/supplemental deficit; guarantee at least a starter grid even in June
    var deficitDli = Math.max(4, targetDli - siteM.insideSolarDli);
    var neededPpfd = (deficitDli * 1e6) / (hours * 3600);
    var fixturePpf = Math.max(100, watts * eff * dim);
    var neededCount = Math.max(2, Math.min(48, Math.ceil((neededPpfd * siteM.footprintM2) / fixturePpf)));

    var aspect = siteM.lengthM / Math.max(1, siteM.totalWidthM);
    var rows = Math.max(1, Math.min(6, Math.round(Math.sqrt(neededCount / Math.max(0.3, aspect)))));
    var cols = Math.max(1, Math.min(12, Math.ceil(neededCount / rows)));
    var total = rows * cols;

    var list = ensureEquipment().filter(function (x) { return x && x.type !== "toplight"; });
    var idx = 1;
    var stamp = Date.now().toString(36).slice(-4);
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var item = Object.assign({
          id: "eq-toplight-" + stamp + "-" + idx,
          type: "toplight",
          xM: snapVal(((c + 0.5) / cols) * siteM.lengthM),
          yM: snapVal(((r + 0.5) / rows) * siteM.totalWidthM),
          rotationDeg: 0
        }, deepClone(def));
        item.watts = watts;
        item.efficacy = eff;
        item.dimPct = Math.round(dim * 100);
        item.label = "Toplight LED " + idx;
        list.push(item);
        idx++;
      }
    }
    state.equipment = list;
    selectedBenchId = null;
    selectedEquipId = list[list.length - 1] ? list[list.length - 1].id : null;
    recalculateAll();
    showToast("Auto-gridded " + total + " Toplight LEDs (" + rows + "×" + cols + ") for " + (crop ? crop.name.split(" ")[0] : "crop") + " (" + targetDli + " DLI target).");
  }

  function autoPlaceInterplantLeds() {
    var def = EQUIP_DEFAULTS.interplant;
    if (!def) return;
    var siteM = computeSiteMetrics();
    var benches = ensureBenchItems(siteM);
    if (!benches.length) {
      showToast("Add or Auto-Fit benches first so Interplant LEDs can align with rows.");
      return;
    }
    pushUndoSnapshot();
    var list = ensureEquipment().filter(function (x) { return x && x.type !== "interplant"; });
    var stamp = Date.now().toString(36).slice(-4);
    var idx = 1;
    benches.forEach(function (b) {
      var r = getBenchRect(b);
      var horizontal = r.w >= r.h;
      var barLen = Math.max(2, Math.min(20, +(horizontal ? r.w * 0.88 : r.h * 0.88).toFixed(1)));
      var item = Object.assign({
        id: "eq-interplant-" + stamp + "-" + idx,
        type: "interplant",
        xM: snapVal(r.x + r.w / 2),
        yM: snapVal(r.y + r.h / 2),
        rotationDeg: horizontal ? 0 : 90
      }, deepClone(def));
      item.lengthM = barLen;
      item.label = "Interplant LED " + idx;
      list.push(item);
      idx++;
    });
    state.equipment = list;
    selectedBenchId = null;
    selectedEquipId = list[list.length - 1] ? list[list.length - 1].id : null;
    recalculateAll();
    showToast("Aligned " + (idx - 1) + " Interplant LED bar(s) along bench rows (Ctrl+Z to undo).");
  }

  function autoPlaceHafLoop() {
    var def = EQUIP_DEFAULTS.haf;
    if (!def) return;
    pushUndoSnapshot();
    var siteM = computeSiteMetrics();
    var bays = Math.max(1, Number(state.site.bays) || 1);
    var perRow = Math.max(2, Math.min(6, Math.round(siteM.lengthM / 11)));
    var list = ensureEquipment().filter(function (x) { return x && x.type !== "haf"; });
    var stamp = Date.now().toString(36).slice(-4);
    var idx = 1;
    var bayW = siteM.totalWidthM / bays;
    for (var b = 0; b < bays; b++) {
      var yTop = b * bayW + bayW * 0.25;
      var yBot = b * bayW + bayW * 0.75;
      for (var c = 0; c < perRow; c++) {
        var xM = snapVal(((c + 0.5) / perRow) * siteM.lengthM);
        var topFan = Object.assign({
          id: "eq-haf-" + stamp + "-" + idx,
          type: "haf",
          xM: xM,
          yM: snapVal(yTop),
          rotationDeg: 0
        }, deepClone(def));
        topFan.label = "HAF Fan " + idx;
        list.push(topFan);
        idx++;

        var botFan = Object.assign({
          id: "eq-haf-" + stamp + "-" + idx,
          type: "haf",
          xM: xM,
          yM: snapVal(yBot),
          rotationDeg: 180
        }, deepClone(def));
        botFan.label = "HAF Fan " + idx;
        list.push(botFan);
        idx++;
      }
    }
    state.equipment = list;
    selectedBenchId = null;
    selectedEquipId = list[list.length - 1] ? list[list.length - 1].id : null;
    recalculateAll();
    showToast("Placed " + (idx - 1) + " HAF fans in opposing racetrack airflow loop (Ctrl+Z to undo).");
  }

  function autoPlaceVentAndPad() {
    var exDef = EQUIP_DEFAULTS.exhaust;
    var padDef = EQUIP_DEFAULTS.wetpad;
    if (!exDef || !padDef) return;
    pushUndoSnapshot();
    var siteM = computeSiteMetrics();
    var targetCfm = siteM.volumeM3 * 35.3147; // 1.0 air change per minute
    var fanCount = Math.max(1, Math.min(8, Math.ceil(targetCfm / (exDef.cfm || 10500))));
    var padCount = Math.max(1, Math.min(4, Number(state.site.bays) || 1));
    var list = ensureEquipment().filter(function (x) { return x && x.type !== "exhaust" && x.type !== "wetpad"; });
    var stamp = Date.now().toString(36).slice(-4);
    for (var i = 0; i < fanCount; i++) {
      var fan = Object.assign({
        id: "eq-exhaust-" + stamp + "-" + (i + 1),
        type: "exhaust",
        xM: snapVal(Math.max(0.5, siteM.lengthM - 0.5)),
        yM: snapVal(((i + 0.5) / fanCount) * siteM.totalWidthM),
        rotationDeg: 180
      }, deepClone(exDef));
      fan.label = "Exhaust Fan " + (i + 1);
      list.push(fan);
    }
    var padLen = Math.max(2, Math.min(siteM.totalWidthM / padCount * 0.78, 12));
    for (var p = 0; p < padCount; p++) {
      var pad = Object.assign({
        id: "eq-wetpad-" + stamp + "-" + (p + 1),
        type: "wetpad",
        xM: snapVal(0.5),
        yM: snapVal(((p + 0.5) / padCount) * siteM.totalWidthM),
        rotationDeg: 90
      }, deepClone(padDef));
      pad.lengthM = +padLen.toFixed(1);
      pad.label = "Wet Pad " + (p + 1);
      list.push(pad);
    }
    state.equipment = list;
    selectedBenchId = null;
    selectedEquipId = list[list.length - 1] ? list[list.length - 1].id : null;
    recalculateAll();
    showToast("Placed " + fanCount + " Exhaust Fan(s) + " + padCount + " Wet Pad(s) for " + Math.round(targetCfm).toLocaleString() + " CFM cooling.");
  }

  function autoPlaceDripHeader() {
    var def = EQUIP_DEFAULTS.drip;
    if (!def) return;
    pushUndoSnapshot();
    var siteM = computeSiteMetrics();
    var benches = ensureBenchItems(siteM);
    var zones = Math.max(1, Math.min(16, benches.length || 4));
    var list = ensureEquipment().filter(function (x) { return x && x.type !== "drip"; });
    var item = Object.assign({
      id: "eq-drip-" + Date.now().toString(36).slice(-4),
      type: "drip",
      xM: snapVal(0.8),
      yM: snapVal(siteM.totalWidthM * 0.5),
      rotationDeg: 0
    }, deepClone(def));
    item.zones = zones;
    item.label = "Drip Manifold (" + zones + "z)";
    list.push(item);
    state.equipment = list;
    selectedBenchId = null;
    selectedEquipId = item.id;
    recalculateAll();
    showToast("Placed " + zones + "-zone Drip Irrigation Manifold (Ctrl+Z to undo).");
  }

  function autoOutfitFullGreenhouse() {
    pushUndoSnapshot();
    var savedUndo = undoStack.slice();
    // Run each auto-layout helper without cluttering the undo stack
    var origPush = pushUndoSnapshot;
    var noop = function () {};
    autoGridToplightLeds();
    autoPlaceHafLoop();
    autoPlaceVentAndPad();
    autoPlaceDripHeader();
    undoStack = savedUndo;
    updateUndoRedoButtons();
    var eq = ensureEquipment();
    showToast("Auto-outfitted full greenhouse with " + eq.length + " mechanical, LED & drip items (Ctrl+Z to undo).");
  }

  function ppfdColor(val) {
    if (val <= 20) return "rgba(30, 58, 138, 0.14)";
    if (val <= 150) return "rgba(14, 165, 233, 0.34)";
    if (val <= 350) return "rgba(34, 197, 94, 0.42)";
    if (val <= 600) return "rgba(234, 179, 8, 0.48)";
    if (val <= 900) return "rgba(249, 115, 22, 0.55)";
    return "rgba(220, 38, 38, 0.62)";
  }

  function computeShadowContext(siteM, benchItems) {
    var hr = state.site.hour || 13;
    var mo = state.site.month || 6;
    var dy = state.site.day || 15;
    var pos = computeSolarPosition(state.site.lat || 49.1913, mo, dy, hr);
    var elev = pos.altDeg;
    var azDeg = pos.azDeg;
    var rot = state.site.rotationDeg || 0;
    var relShadowRad = ((azDeg + 180 - (rot - 90)) * Math.PI) / 180;
    var shadowLenM = elev > 2 ? Math.min(8, (state.site.gutterHeightM || 2.1) / Math.tan((elev * Math.PI) / 180) * 0.45) : 0;
    var sdxM = Math.sin(relShadowRad) * shadowLenM;
    var sdyM = -Math.cos(relShadowRad) * shadowLenM;
    var rects = (benchItems || []).map(function (b) {
      var r = getBenchRect(b);
      return { x: r.x + sdxM, y: r.y + sdyM, w: r.w, h: r.h };
    });
    return { hr: hr, mo: mo, dy: dy, elev: elev, azDeg: azDeg, rot: rot, shadowLenM: shadowLenM, sdxM: sdxM, sdyM: sdyM, rects: rects };
  }

  function samplePointLight(cx, cy, siteM, lights, mode, shadowCtx) {
    var ledPpfd = 0;
    for (var k = 0; k < lights.length; k++) {
      var lt = lights[k];
      var dim = (lt.dimPct != null ? lt.dimPct : 100) / 100;
      if (lt.type === "toplight") {
        var ppf = (lt.watts || 650) * (lt.efficacy || 2.8) * dim;
        var h = Math.max(0.6, lt.heightM || 2.2);
        var halfRad = ((lt.beamDeg || 120) * Math.PI) / 360;
        var spread = Math.max(1.2, h * Math.tan(halfRad));
        var d2 = (cx - lt.xM) * (cx - lt.xM) + (cy - lt.yM) * (cy - lt.yM);
        var falloff = Math.exp(-d2 / (2 * (spread * 0.65) * (spread * 0.65)));
        ledPpfd += (ppf / (Math.PI * spread * spread)) * 2.1 * falloff;
      } else if (lt.type === "interplant") {
        var len = lt.lengthM || 8;
        var rot = (lt.rotationDeg || 0) % 180 !== 0;
        var ppfPerM = (lt.wattsPerM || 45) * (lt.efficacy || 3.1) * dim;
        var dx = rot ? Math.abs(cx - lt.xM) : Math.max(0, Math.abs(cx - lt.xM) - len / 2);
        var dy = rot ? Math.max(0, Math.abs(cy - lt.yM) - len / 2) : Math.abs(cy - lt.yM);
        var dist = Math.sqrt(dx * dx + dy * dy);
        var reach = lt.dualSided === false ? 1.4 : 2.2;
        ledPpfd += (ppfPerM * 1.15) * Math.exp(-(dist * dist) / (2 * reach * reach));
      }
    }
    var solarPpfd = 0;
    var inShade = false;
    if (mode === "total") {
      var baseSolar = siteM ? (siteM.instantPpfdIn || 0) : 0;
      if (baseSolar > 0 && shadowCtx && shadowCtx.elev > 0.5) {
        for (var s = 0; s < shadowCtx.rects.length; s++) {
          var sr = shadowCtx.rects[s];
          if (cx >= sr.x && cx <= sr.x + sr.w && cy >= sr.y && cy <= sr.y + sr.h) {
            inShade = true;
            break;
          }
        }
        // Diffuse sky light still reaches shaded zones (~38% of direct+diffuse inside PAR)
        solarPpfd = inShade ? baseSolar * 0.38 : baseSolar;
      }
    }
    return { solar: solarPpfd, led: ledPpfd, total: solarPpfd + ledPpfd, inShade: inShade };
  }

  function renderHeatmapLayer(siteM, ox, oy, scale, benchItems) {
    var legendEl = $("ghdHeatmapLegend");
    if (activeHeatmap === "none") {
      if (legendEl) legendEl.textContent = "";
      return "";
    }
    var eq = ensureEquipment();
    var out = [];

    if (activeHeatmap === "ppfd" || activeHeatmap === "interplant" || activeHeatmap === "total") {
      var lights = eq.filter(function (x) {
        return activeHeatmap === "interplant" ? x.type === "interplant" : (x.type === "toplight" || x.type === "interplant");
      });
      var shadowCtx = activeHeatmap === "total" ? computeShadowContext(siteM, benchItems) : null;
      var cols = 20;
      var rows = Math.max(8, Math.round(cols * (siteM.totalWidthM / siteM.lengthM)));
      var cellW = siteM.lengthM / cols;
      var cellH = siteM.totalWidthM / rows;
      var minP = Infinity, maxP = 0, sumP = 0, n = 0;

      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var cx = (c + 0.5) * cellW;
          var cy = (r + 0.5) * cellH;
          var pt = samplePointLight(cx, cy, siteM, lights, activeHeatmap, shadowCtx);
          var ppfd = pt.total;
          if (ppfd < minP) minP = ppfd;
          if (ppfd > maxP) maxP = ppfd;
          sumP += ppfd;
          n++;
          out.push('<rect x="' + (ox + c * cellW * scale).toFixed(1) + '" y="' + (oy + r * cellH * scale).toFixed(1) + '" width="' + (cellW * scale + 0.5).toFixed(1) + '" height="' + (cellH * scale + 0.5).toFixed(1) + '" fill="' + ppfdColor(ppfd) + '" pointer-events="none"/>');
        }
      }
      var avgP = n ? sumP / n : 0;
      var unif = avgP > 0 ? (minP / avgP) : 0;
      if (legendEl) {
        if (activeHeatmap === "total") {
          legendEl.textContent = "Avg " + Math.round(avgP) + " · Max " + Math.round(maxP) + " µmol/m²/s (Sun " + (siteM.instantPpfdIn || 0) + " + " + lights.length + " LEDs) · Hover floorplan to probe";
        } else {
          legendEl.textContent = lights.length
            ? ("PPFD avg " + Math.round(avgP) + " · max " + Math.round(maxP) + " µmol/m²/s · Unif " + (unif * 100).toFixed(0) + "% · Hover to probe")
            : ("Place " + (activeHeatmap === "interplant" ? "Interplant LED" : "Toplight / Interplant LED") + " fixtures to map PPFD");
        }
      }
    } else if (activeHeatmap === "airflow") {
      var fans = eq.filter(function (x) { return x.type === "haf" || x.type === "exhaust" || x.type === "heater"; });
      var totalHafCfm = 0;
      var hafCount = 0;
      fans.forEach(function (f) {
        var fx = ox + f.xM * scale;
        var fy = oy + f.yM * scale;
        var throwPx = (f.throwM || 12) * scale;
        var spreadPx = Math.max(18, throwPx * 0.38);
        var ang = f.rotationDeg || 0;
        var col = f.type === "heater" ? "rgba(234, 88, 12, 0.22)" : "rgba(14, 165, 233, 0.22)";
        var stroke = f.type === "heater" ? "#ea580c" : "#0284c7";
        out.push(
          '<g transform="rotate(' + ang + ' ' + fx.toFixed(1) + ' ' + fy.toFixed(1) + ')" pointer-events="none">' +
            '<path d="M ' + fx.toFixed(1) + ' ' + fy.toFixed(1) + ' L ' + (fx + throwPx).toFixed(1) + ' ' + (fy - spreadPx).toFixed(1) + ' L ' + (fx + throwPx).toFixed(1) + ' ' + (fy + spreadPx).toFixed(1) + ' Z" fill="' + col + '" stroke="' + stroke + '" stroke-opacity="0.45" stroke-dasharray="4 3"/>' +
            '<path d="M ' + (fx + throwPx * 0.36).toFixed(1) + ' ' + (fy - 5).toFixed(1) + ' L ' + (fx + throwPx * 0.44).toFixed(1) + ' ' + fy.toFixed(1) + ' L ' + (fx + throwPx * 0.36).toFixed(1) + ' ' + (fy + 5).toFixed(1) + ' M ' + (fx + throwPx * 0.66).toFixed(1) + ' ' + (fy - 6).toFixed(1) + ' L ' + (fx + throwPx * 0.74).toFixed(1) + ' ' + fy.toFixed(1) + ' L ' + (fx + throwPx * 0.66).toFixed(1) + ' ' + (fy + 6).toFixed(1) + '" fill="none" stroke="' + stroke + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.7"/>' +
          '</g>'
        );
        if (f.type === "haf") {
          hafCount++;
          totalHafCfm += Number(f.cfm || 1200);
        }
      });
      if (legendEl) {
        if (!fans.length) {
          legendEl.textContent = "Place HAF, Exhaust, or Heater (or click Auto-HAF Loop) to view plumes";
        } else if (hafCount > 0) {
          var floorFt2 = siteM.footprintM2 * 10.7639;
          var cfmPerFt2 = floorFt2 > 0 ? (totalHafCfm / floorFt2) : 0;
          // Target HAF rule of thumb: ~2 CFM per sq ft floor area (~0.3–0.6 m/s mixing)
          var rating = cfmPerFt2 < 1.2 ? "Low mixing (add HAF)" : (cfmPerFt2 <= 3.5 ? "Optimal Botrytis control" : "High velocity");
          legendEl.textContent = hafCount + " HAF (" + cfmPerFt2.toFixed(1) + " CFM/ft² · " + rating + ")" + (fans.length > hafCount ? (" + " + (fans.length - hafCount) + " other") : "");
        } else {
          legendEl.textContent = fans.length + " exhaust/heat plume(s) active";
        }
      }
    } else if (activeHeatmap === "solar") {
      var hr = state.site.hour || 13;
      var mo = state.site.month || 6;
      var dy = state.site.day || 15;
      var pos = computeSolarPosition(state.site.lat || 49.1913, mo, dy, hr);
      var elev = pos.altDeg;
      var azDeg = pos.azDeg;
      var rot = state.site.rotationDeg || 0;
      // Floorplan ridge runs left-to-right (90° = E-W ridge -> North is top/up).
      // Shadow casts opposite the sun (azDeg + 180°), rotated into floorplan coordinates.
      var relShadowRad = ((azDeg + 180 - (rot - 90)) * Math.PI) / 180;
      var shadowLenM = elev > 2 ? Math.min(8, (state.site.gutterHeightM || 2.1) / Math.tan((elev * Math.PI) / 180) * 0.45) : 0;
      var sdx = Math.sin(relShadowRad) * shadowLenM * scale;
      var sdy = -Math.cos(relShadowRad) * shadowLenM * scale;
      if (elev > 0.5) {
        benchItems.forEach(function (b) {
          var r = getBenchRect(b);
          out.push('<rect x="' + (ox + r.x * scale + sdx).toFixed(1) + '" y="' + (oy + r.y * scale + sdy).toFixed(1) + '" width="' + (r.w * scale).toFixed(1) + '" height="' + (r.h * scale).toFixed(1) + '" rx="3" fill="#0f172a" fill-opacity="0.22" pointer-events="none"/>');
        });
      } else {
        out.push('<rect x="' + ox.toFixed(1) + '" y="' + oy.toFixed(1) + '" width="' + houseW.toFixed(1) + '" height="' + houseH.toFixed(1) + '" rx="4" fill="#0f172a" fill-opacity="0.28" pointer-events="none"/>');
      }
      // Mini rotated North compass indicator in top-right corner of floorplan
      var nCx = ox + houseW - 22;
      var nCy = oy + 22;
      var nRot = -(rot - 90);
      out.push(
        '<g transform="translate(' + nCx.toFixed(1) + ',' + nCy.toFixed(1) + ')" pointer-events="none">' +
          '<circle cx="0" cy="0" r="14" fill="rgba(255,255,255,0.86)" stroke="#1b4332" stroke-width="1.2"/>' +
          '<g transform="rotate(' + nRot.toFixed(1) + ')">' +
            '<polygon points="0,-10 3.5,2 0,0 -3.5,2" fill="#dc2626"/>' +
            '<polygon points="0,10 3.5,2 0,0 -3.5,2" fill="#64748b"/>' +
          '</g>' +
          '<text x="0" y="-16" text-anchor="middle" font-size="8" font-weight="800" fill="#1b4332">N</text>' +
        '</g>'
      );
      var dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
      var dirLbl = dirs[Math.round(azDeg / 45) % 8];
      if (legendEl) {
        legendEl.textContent = elev > 0.5
          ? ("Sun " + elev.toFixed(0) + "° " + dirLbl + " · Shadow " + fmtLen(shadowLenM) + " (" + MONTHS[(mo - 1) % 12].slice(0, 3) + " " + dy + ", " + String(hr).padStart(2, "0") + ":00)")
          : ("Sun below horizon (" + MONTHS[(mo - 1) % 12].slice(0, 3) + " " + dy + ", " + String(hr).padStart(2, "0") + ":00)");
      }
    }
    return out.join("");
  }

  var lightGlowOpacity = 0.8;

  function renderEquipmentLayer(ox, oy, scale) {
    var eq = ensureEquipment();
    var out = [
      '<defs>' +
        '<radialGradient id="ghdToplightGlow" cx="50%" cy="50%" r="50%">' +
          '<stop offset="0%" stop-color="#fef08a" stop-opacity="0.95"/>' +
          '<stop offset="45%" stop-color="#fbbf24" stop-opacity="0.55"/>' +
          '<stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>' +
        '</radialGradient>' +
        '<linearGradient id="ghdInterplantGlowV" x1="0%" y1="0%" x2="0%" y2="100%">' +
          '<stop offset="0%" stop-color="#f0abfc" stop-opacity="0"/>' +
          '<stop offset="30%" stop-color="#e879f9" stop-opacity="0.55"/>' +
          '<stop offset="50%" stop-color="#fdf4ff" stop-opacity="0.9"/>' +
          '<stop offset="70%" stop-color="#e879f9" stop-opacity="0.55"/>' +
          '<stop offset="100%" stop-color="#f0abfc" stop-opacity="0"/>' +
        '</linearGradient>' +
      '</defs>'
    ];
    // Draw live teal irrigation zone lines when a Drip Header is selected
    var selDrip = eq.find(function (e) { return e && e.id === selectedEquipId && e.type === "drip"; });
    if (selDrip) {
      var dx0 = ox + selDrip.xM * scale;
      var dy0 = oy + selDrip.yM * scale;
      var dBenches = ensureBenchItems();
      dBenches.forEach(function (b, bi) {
        var r = getBenchRect(b);
        var bx = ox + (r.x + r.w * 0.15) * scale;
        var by = oy + (r.y + r.h * 0.5) * scale;
        var bxEnd = ox + (r.x + r.w * 0.92) * scale;
        out.push(
          '<path d="M ' + dx0.toFixed(1) + ' ' + dy0.toFixed(1) + ' L ' + bx.toFixed(1) + ' ' + by.toFixed(1) + ' L ' + bxEnd.toFixed(1) + ' ' + by.toFixed(1) + '" fill="none" stroke="#0d9488" stroke-width="1.8" stroke-dasharray="5 3" stroke-opacity="0.78" pointer-events="none"/>' +
          '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="3" fill="#0d9488" pointer-events="none"/>'
        );
      });
    }
    for (var i = 0; i < eq.length; i++) {
      var item = eq[i];
      var x = ox + item.xM * scale;
      var y = oy + item.yM * scale;
      var isSel = item.id === selectedEquipId;
      var stroke = isSel ? "#f59e0b" : "#0f172a";
      var sw = isSel ? "2.4" : "1.2";
      var dimFactor = (item.dimPct != null ? item.dimPct : 100) / 100;
      var glowAlpha = Math.max(0, Math.min(1, lightGlowOpacity * dimFactor));
      out.push('<g class="ghd-equip-group" data-equip-id="' + escapeHtml(item.id) + '" transform="translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') rotate(' + (item.rotationDeg || 0) + ')">');
      if (item.type === "interplant") {
        var barPx = Math.max(24, (item.lengthM || 8) * scale);
        var haloH = item.dualSided === false ? 26 : 42;
        var haloY = item.dualSided === false ? -haloH + 5 : -haloH / 2;
        if (glowAlpha > 0.02) {
          out.push('<rect x="' + (-barPx / 2 - 8).toFixed(1) + '" y="' + haloY.toFixed(1) + '" width="' + (barPx + 16).toFixed(1) + '" height="' + haloH.toFixed(1) + '" rx="12" fill="url(#ghdInterplantGlowV)" opacity="' + glowAlpha.toFixed(2) + '" pointer-events="none"/>');
        }
        out.push('<rect x="' + (-barPx / 2).toFixed(1) + '" y="-5.5" width="' + barPx.toFixed(1) + '" height="11" rx="5" fill="#e879f9" fill-opacity="0.98" stroke="' + (isSel ? "#fef08a" : "#701a75") + '" stroke-width="' + (isSel ? "2.4" : "1.4") + '"/>');
        out.push('<line x1="' + (-barPx / 2 + 4).toFixed(1) + '" y1="0" x2="' + (barPx / 2 - 4).toFixed(1) + '" y2="0" stroke="#ffffff" stroke-width="2.2" stroke-dasharray="4 3" pointer-events="none"/>');
      } else if (item.type === "toplight") {
        var beamRad = ((item.beamDeg || 120) * Math.PI) / 360;
        var glowR = Math.max(28, Math.min(76, (item.heightM || 2.2) * Math.tan(beamRad) * scale * 0.45));
        if (glowAlpha > 0.02) {
          out.push('<circle cx="0" cy="0" r="' + glowR.toFixed(1) + '" fill="url(#ghdToplightGlow)" opacity="' + glowAlpha.toFixed(2) + '" pointer-events="none"/>');
          out.push('<circle cx="0" cy="0" r="' + (glowR * 0.62).toFixed(1) + '" fill="none" stroke="#fef08a" stroke-opacity="' + (glowAlpha * 0.55).toFixed(2) + '" stroke-width="1.2" stroke-dasharray="4 3" pointer-events="none"/>');
        }
        out.push('<rect x="-14" y="-8" width="28" height="16" rx="4" fill="#fbbf24" fill-opacity="0.98" stroke="' + (isSel ? "#ffffff" : "#78350f") + '" stroke-width="' + (isSel ? "2.4" : "1.4") + '"/>');
        out.push('<rect x="-10" y="-4" width="20" height="8" rx="2" fill="#fef9c3" pointer-events="none"/>');
        out.push('<circle cx="-5" cy="0" r="1.8" fill="#f59e0b" pointer-events="none"/>');
        out.push('<circle cx="0" cy="0" r="1.8" fill="#f59e0b" pointer-events="none"/>');
        out.push('<circle cx="5" cy="0" r="1.8" fill="#f59e0b" pointer-events="none"/>');
      } else if (item.type === "worktable") {
        var tw = Math.max(18, (item.lengthM || 2.4) * scale);
        var th = Math.max(12, (item.widthM || 1.0) * scale);
        out.push('<rect x="' + (-tw / 2).toFixed(1) + '" y="' + (-th / 2).toFixed(1) + '" width="' + tw.toFixed(1) + '" height="' + th.toFixed(1) + '" rx="2" fill="#78716c" fill-opacity="0.85" stroke="' + stroke + '" stroke-width="' + sw + '"/>');
      } else if (item.type === "sensor") {
        var liveR = (typeof getLatestReadingForDevice === "function") ? getLatestReadingForDevice(item.deviceName || item.label) : null;
        var dispName = (typeof getSensorDisplayName === "function") ? getSensorDisplayName(item.deviceName || item.label) : (item.deviceName || item.label || "Sensor");
        var badgeTxt = liveR && (liveR.tempC != null || liveR.rhPct != null)
          ? (liveR.tempC != null ? Number(liveR.tempC).toFixed(1) + "°C" : "") + (liveR.rhPct != null ? " · " + Math.round(Number(liveR.rhPct)) + "%" : "")
          : dispName;
        var tVal = liveR && liveR.tempC != null ? Number(liveR.tempC) : null;
        var haloCol = tVal == null ? "#64748b" : (tVal < 14 ? "#0284c7" : (tVal > 30 ? "#dc2626" : (tVal > 26 ? "#d97706" : "#15803d")));
        var pinFill = liveR ? haloCol : "#475569";
        if (typeof sensorHeatmapEnabled !== "undefined" && sensorHeatmapEnabled && liveR) {
          var haloR = Math.max(26, Math.min(68, 2.2 * scale));
          out.push('<circle cx="0" cy="0" r="' + haloR.toFixed(1) + '" fill="' + haloCol + '" fill-opacity="0.16" stroke="' + haloCol + '" stroke-opacity="0.35" stroke-dasharray="3 3" pointer-events="none"/>');
        }
        out.push('<rect x="-36" y="-12" width="72" height="24" rx="12" fill="' + pinFill + '" fill-opacity="0.95" stroke="' + stroke + '" stroke-width="' + sw + '"/>');
        out.push('<text x="0" y="3.5" text-anchor="middle" font-size="8.5" font-weight="700" fill="#ffffff" pointer-events="none">' + escapeHtml(badgeTxt.slice(0, 15)) + '</text>');
      } else {
        var col = (EQUIP_DEFAULTS[item.type] && EQUIP_DEFAULTS[item.type].color) || "#0284c7";
        out.push('<circle cx="0" cy="0" r="10" fill="' + col + '" fill-opacity="0.9" stroke="' + stroke + '" stroke-width="' + sw + '"/>');
        out.push('<path d="M -3 -4 L 5 0 L -3 4 Z" fill="#ffffff" pointer-events="none"/>');
      }
      out.push("</g>");
    }
    return out.join("");
  }
  var snapStepM = 0.25;
  var canvasZoom = 1;
  var canvasPanX = 0;
  var canvasPanY = 0;
  var undoStack = [];
  var redoStack = [];
  var activePresetId = null;
  var lastLayoutMeta = null;
  var dragCtx = null;

  var STUDIO_PRESETS = [
    {
      id: "hobby-poly",
      name: "Backyard Poly (3 × 4.9 m)",
      site: { structureId: "hoop-house", bays: 1, widthM: 3.0, lengthM: 4.9, gutterHeightM: 1.5, ridgeHeightM: 2.6, glazingId: "double-poly", rotationDeg: 90 },
      benches: { typeId: "fixed", widthM: 0.9, lengthM: 4.0, aisleM: 0.7, count: 2 },
      cropId: "tomato"
    },
    {
      id: "surrey-prop",
      name: "Surrey Propagation (9.1 × 30.5 m)",
      site: { structureId: "gothic-arch", bays: 1, widthM: 9.1, lengthM: 30.5, gutterHeightM: 2.1, ridgeHeightM: 4.9, glazingId: "double-poly", rotationDeg: 90 },
      benches: { typeId: "rolling", widthM: 1.8, lengthM: 26.0, aisleM: 0.6, count: 4 },
      cropId: "bedding"
    },
    {
      id: "rolling-nursery",
      name: "Rolling-Bench Nursery (12 × 36 m)",
      site: { structureId: "gutter-connect", bays: 2, widthM: 6.0, lengthM: 36.0, gutterHeightM: 3.0, ridgeHeightM: 5.5, glazingId: "twinwall-pc-8mm", rotationDeg: 90 },
      benches: { typeId: "rolling", widthM: 1.8, lengthM: 32.0, aisleM: 0.6, count: 5 },
      cropId: "herbs"
    },
    {
      id: "venlo-tomato",
      name: "Venlo High-Wire (16 × 40 m)",
      site: { structureId: "venlo-glass", bays: 2, widthM: 8.0, lengthM: 40.0, gutterHeightM: 5.0, ridgeHeightM: 6.4, glazingId: "glass-venlo", rotationDeg: 0 },
      benches: { typeId: "gutter-trough", widthM: 1.2, lengthM: 36.0, aisleM: 0.8, count: 7 },
      cropId: "tomato"
    },
    {
      id: "cold-frame",
      name: "Cold Frame Tunnel (4.3 × 14.6 m)",
      site: { structureId: "hoop-house", bays: 1, widthM: 4.3, lengthM: 14.6, gutterHeightM: 1.6, ridgeHeightM: 3.0, glazingId: "single-poly", rotationDeg: 90 },
      benches: { typeId: "fixed", widthM: 1.2, lengthM: 13.0, aisleM: 0.8, count: 2 },
      cropId: "greens"
    }
  ];

  function snapVal(v, bypass) {
    if (bypass || !snapEnabled || gridSnapMode === "off") return +Number(v).toFixed(2);
    var step = gridSnapMode === "fine" ? 0.05 : snapStepM;
    return +(Math.round(v / step) * step).toFixed(2);
  }

  function syncMountedEquipmentForBench(bench) {
    if (!bench || !bench.id) return;
    var eqList = ensureEquipment();
    for (var i = 0; i < eqList.length; i++) {
      var eq = eqList[i];
      if (eq && eq.parentBenchId === bench.id) {
        var rx = Number.isFinite(Number(eq.relXM)) ? Number(eq.relXM) : (Number(bench.lengthM || 2) / 2);
        var ry = Number.isFinite(Number(eq.relYM)) ? Number(eq.relYM) : (Number(bench.widthM || 1.2) / 2);
        eq.xM = +(Number(bench.xM || 0) + rx).toFixed(2);
        eq.yM = +(Number(bench.yM || 0) + ry).toFixed(2);
      }
    }
  }

  function pushUndoSnapshot() {
    if (!state) return;
    undoStack.push(deepClone(state));
    if (undoStack.length > 40) undoStack.shift();
    redoStack = [];
    updateUndoRedoButtons();
  }

  function updateUndoRedoButtons() {
    var u = $("studioUndoBtn");
    var r = $("studioRedoBtn");
    if (u) u.disabled = undoStack.length === 0;
    if (r) r.disabled = redoStack.length === 0;
  }

  function undoStudio() {
    if (!undoStack.length) return;
    redoStack.push(deepClone(state));
    state = undoStack.pop();
    selectedBenchId = null;
    syncInputsFromState();
    recalculateAll();
    updateUndoRedoButtons();
    showToast("Undid last change.");
  }

  function redoStudio() {
    if (!redoStack.length) return;
    undoStack.push(deepClone(state));
    state = redoStack.pop();
    selectedBenchId = null;
    syncInputsFromState();
    recalculateAll();
    updateUndoRedoButtons();
    showToast("Redid change.");
  }

  function generateBenchItemsFromGrid(siteM) {
    var b = state.benches;
    var totalW = siteM ? siteM.totalWidthM : (state.site.widthM * state.site.bays);
    var houseL = siteM ? siteM.lengthM : state.site.lengthM;
    var bw = Math.min(houseL - 0.6, Math.max(0.6, b.lengthM));
    var bh = Math.max(0.5, b.widthM);
    var aisle = Math.max(0.3, b.aisleM);
    var count = Math.max(1, Math.min(80, Math.round(b.count || 1)));
    var totalStackH = count * bh + Math.max(0, count - 1) * aisle;
    var startY = Math.max(0.3, (totalW - totalStackH) / 2);
    var startX = Math.max(0.3, (houseL - bw) / 2);
    var items = [];
    for (var i = 0; i < count; i++) {
      var y = +(startY + i * (bh + aisle)).toFixed(2);
      if (y + bh > totalW + 0.5 && i > 0) break;
      items.push({
        id: "bench-" + (i + 1),
        label: "Bench " + (i + 1),
        xM: +startX.toFixed(2),
        yM: y,
        lengthM: +bw.toFixed(2),
        widthM: +bh.toFixed(2),
        rotationDeg: 0
      });
    }
    b.items = items;
    b.count = items.length;
    return items;
  }

  function ensureBenchItems(siteM) {
    if (!state || !state.benches) return [];
    if (!Array.isArray(state.benches.items) || state.benches.items.length === 0) {
      return generateBenchItemsFromGrid(siteM);
    }
    return state.benches.items;
  }

  function getBenchRect(item) {
    var rotated = (item.rotationDeg || 0) % 180 !== 0;
    return {
      x: item.xM,
      y: item.yM,
      w: rotated ? item.widthM : item.lengthM,
      h: rotated ? item.lengthM : item.widthM
    };
  }

  var STAGE_COLORS = {
    Propagation: "#0d9488",
    Vegetative: "#2d6a4f",
    Flowering: "#d97706",
    Finishing: "#7c3aed"
  };

  function getAllCropOptions() {
    var d = getData();
    var base = (d.crops || []).map(function (c) { return { id: c.id, name: c.name }; });
    var extra = (typeof liveCrops !== "undefined" && Array.isArray(liveCrops))
      ? liveCrops.slice(0, 60).map(function (c) { return { id: c.id, name: c.name }; })
      : [];
    return base.concat(extra);
  }

  function getBenchCropName(item) {
    var cid = item.cropId || state.cropId || "tomato";
    var all = getAllCropOptions();
    var found = all.find(function (c) { return c.id === cid; });
    return found ? found.name.split(" (")[0] : cid;
  }

  function renderCropSummaryBar(items) {
    var bar = $("ghdCropSummaryBar");
    if (!bar) return;
    var groups = {};
    items.forEach(function (it) {
      var cname = getBenchCropName(it);
      var stage = it.stage || "Vegetative";
      var key = cname + " · " + stage;
      if (!groups[key]) groups[key] = { label: key, units: 0, benches: 0, color: STAGE_COLORS[stage] || "#2d6a4f" };
      groups[key].units += computeUnitsForBench(it);
      groups[key].benches += 1;
    });
    bar.innerHTML = Object.keys(groups).map(function (k) {
      var g = groups[k];
      return '<span class="ghd-crop-pill"><span class="ghd-crop-pill-dot" style="background:' + g.color + '"></span>' + escapeHtml(g.label) + ': <strong>' + g.units.toLocaleString() + '</strong> (' + g.benches + 'b)</span>';
    }).join("");
  }

  function computeUnitsForBench(item) {
    var b = state.benches;
    var effW = (b.unitWidthCm + b.gapCm) / 100;
    var effL = (b.unitLengthCm + b.gapCm) / 100;
    var across = effW > 0 ? Math.floor(item.widthM / effW) : 0;
    var along = effL > 0 ? Math.floor(item.lengthM / effL) : 0;
    return Math.max(0, across * along);
  }

  function analyzeBenchLayout(items, siteM) {
    var collidingIds = {};
    var outOfBoundsIds = {};
    var minGap = Infinity;
    for (var i = 0; i < items.length; i++) {
      var a = getBenchRect(items[i]);
      if (a.x < -0.02 || a.y < -0.02 || a.x + a.w > siteM.lengthM + 0.02 || a.y + a.h > siteM.totalWidthM + 0.02) {
        outOfBoundsIds[items[i].id] = true;
      }
      for (var j = i + 1; j < items.length; j++) {
        var c = getBenchRect(items[j]);
        var dx = Math.max(0, Math.max(a.x - (c.x + c.w), c.x - (a.x + a.w)));
        var dy = Math.max(0, Math.max(a.y - (c.y + c.h), c.y - (a.y + a.h)));
        if (dx === 0 && dy === 0) {
          collidingIds[items[i].id] = true;
          collidingIds[items[j].id] = true;
          minGap = 0;
        } else {
          var gap = Math.max(dx, dy);
          if (gap < minGap) minGap = gap;
        }
      }
    }
    return {
      collidingIds: collidingIds,
      outOfBoundsIds: outOfBoundsIds,
      collisionCount: Object.keys(collidingIds).length,
      oobCount: Object.keys(outOfBoundsIds).length,
      minAisleM: isFinite(minGap) ? minGap : null
    };
  }

  function $(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    var el = $("ghdToast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.hidden = true; }, 3000);
  }

  function deepClone(obj) {
    return structuredClone(obj);
  }

  function getData() {
    return window.WCPP_GREENHOUSE_DATA || {
      structures: [], glazing: [], framingPresets: [], benches: [],
      containers: { trays: [], pots: [] }, crops: [], lighting: [],
      fertigationPresets: [], waterTempGuide: [], ipmMatrix: []
    };
  }

  function getAccess() {
    var s = window.__WCPP_SESSION__ || null;
    var user = s ? (s.user || (s.email || s.role ? s : null)) : null;
    if (!user) {
      return { signedIn: false, allowed: false, mode: "signed_out" };
    }
    var role = String(user.role || "").toUpperCase();
    var ga = s.greenhouseAccess || user.greenhouseAccess || null;
    if (role === "ADMIN" || (ga && ga.allowed && ga.mode === "pro")) {
      return { signedIn: true, allowed: true, mode: "pro" };
    }
    if (ga && ga.allowed && ga.mode === "preview") {
      return {
        signedIn: true,
        allowed: true,
        mode: "preview",
        daysRemaining: typeof ga.daysRemaining === "number" ? ga.daysRemaining : 5,
        expiresAt: ga.expiresAt || null
      };
    }
    if (ga && ga.mode === "preview_expired") {
      return { signedIn: true, allowed: false, mode: "preview_expired", expiresAt: ga.expiresAt || null };
    }
    return { signedIn: true, allowed: false, mode: "preview_available" };
  }

  function renderAccessGate() {
    var access = getAccess();
    var badgeArea = $("ghdAccessBadgeArea");
    var gateShell = $("ghdGateShell");
    var workspace = $("ghdWorkspace");
    var gateHeading = $("ghdGateHeading");
    var gateMessage = $("ghdGateMessage");
    var gateActions = $("ghdGateActions");

    if (!badgeArea || !gateShell || !workspace) return;

    if (access.allowed || isSharedView) {
      gateShell.hidden = true;
      workspace.hidden = false;
      if (isSharedView) {
        badgeArea.innerHTML = '<span class="ghd-pill ghd-pill-amber">Shared Read-Only View</span>';
      } else if (access.mode === "preview") {
        var d = access.daysRemaining;
        badgeArea.innerHTML =
          '<span class="ghd-pill ghd-pill-amber">Preview: ' + d + " " + (d === 1 ? "day" : "days") + " left</span>" +
          '<a class="ghd-pill ghd-pill-link" href="/settings/billing">Upgrade to Pro</a>';
      } else {
        badgeArea.innerHTML = '<span class="ghd-pill ghd-pill-pro">Pro Workspace Active</span>';
      }
      return;
    }

    workspace.hidden = true;
    gateShell.hidden = false;
    badgeArea.replaceChildren();

    if (access.mode === "signed_out") {
      gateHeading.textContent = "Unlock the Greenhouse Designer";
      gateMessage.textContent = "Sign in to start your 5-day free preview of the full 6-tab commercial BC greenhouse simulator, or upgrade directly to Pro.";
      gateActions.innerHTML =
        '<a class="ghd-btn ghd-btn-primary" href="/login?next=%2Fgreenhouse.html">Sign In to Start 5-Day Free Preview</a>' +
        '<a class="ghd-btn" href="/settings/billing">Upgrade to Pro</a>';
    } else if (access.mode === "preview_available") {
      gateHeading.textContent = "Your 5-Day Free Preview is Ready";
      gateMessage.textContent = "Explore all 6 commercial greenhouse simulators—site solar shade, 2D bench floorplans, supplemental DLI, VPD/DIF climate, A+B fertigation, and IPM—free for 5 days.";
      gateActions.innerHTML =
        '<button type="button" id="ghdStartPreviewBtn" class="ghd-btn ghd-btn-primary">Start 5-Day Free Preview</button>' +
        '<a class="ghd-btn" href="/settings/billing">Upgrade to Pro</a>';
      var btn = $("ghdStartPreviewBtn");
      if (btn) {
        btn.addEventListener("click", handleStartPreview);
      }
    } else {
      gateHeading.textContent = "Your 5-Day Preview Has Ended";
      gateMessage.textContent = "Upgrade to West Coast Plant Project Pro to keep designing greenhouses, saving floorplans, and exporting fertigation & crop logs.";
      gateActions.innerHTML =
        '<a class="ghd-btn ghd-btn-primary" href="/settings/billing">Upgrade to Pro</a>';
    }
  }

  function handleStartPreview() {
    var btn = $("ghdStartPreviewBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Activating Preview...";
    }
    fetch("/api/greenhouse/start-preview", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" }
    })
      .then(function (resp) {
        if (!resp.ok) throw new Error("Could not start preview (" + resp.status + ")");
        return resp.json();
      })
      .then(function (data) {
        if (!window.__WCPP_SESSION__) window.__WCPP_SESSION__ = {};
        if (data && data.greenhouseAccess) {
          window.__WCPP_SESSION__.greenhouseAccess = data.greenhouseAccess;
        } else {
          window.__WCPP_SESSION__.greenhouseAccess = { allowed: true, mode: "preview", daysRemaining: 5 };
        }
        renderAccessGate();
        recalculateAll();
        showToast("5-day free preview activated!");
      })
      .catch(function (err) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Start 5-Day Free Preview";
        }
        showToast(err.message || "Unable to start preview right now.");
      });
  }

  function loadState() {
    var d = getData();
    var base = deepClone(DEFAULT_STATE);
    var firstPreset = d.fertigationPresets[0];
    if (firstPreset) {
      base.fertigation.presetId = firstPreset.id;
      base.fertigation.tankARows = deepClone(firstPreset.tankA || []);
      base.fertigation.tankBRows = deepClone(firstPreset.tankB || []);
    }
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          state = {
            units: parsed.units || base.units,
            cropId: parsed.cropId || base.cropId,
            site: Object.assign({}, base.site, parsed.site || {}),
            benches: Object.assign({}, base.benches, parsed.benches || {}),
            lighting: Object.assign({}, base.lighting, parsed.lighting || {}),
            climate: Object.assign({}, base.climate, parsed.climate || {}),
            fertigation: Object.assign({}, base.fertigation, parsed.fertigation || {})
          };
          if (!Array.isArray(state.fertigation.tankARows) || !state.fertigation.tankARows.length) {
            state.fertigation.tankARows = base.fertigation.tankARows;
          }
          if (!Array.isArray(state.fertigation.tankBRows) || !state.fertigation.tankBRows.length) {
            state.fertigation.tankBRows = base.fertigation.tankBRows;
          }
        }
      }
    } catch (e) { /* ignore */ }
    if (!state) state = base;

    try {
      var logRaw = localStorage.getItem(LOG_STORAGE_KEY);
      if (logRaw) {
        var lp = JSON.parse(logRaw);
        if (Array.isArray(lp)) cropLog = lp;
      }
    } catch (e) { /* ignore */ }
  }

  function saveState(silent) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(cropLog));
      if (!silent) showToast("Greenhouse plan saved locally.");
    } catch (e) {
      if (!silent) showToast("Could not save to localStorage.");
    }
  }

  function fmtLen(meters) {
    if (state.units === "imperial") return (meters * 3.28084).toFixed(1) + " ft";
    return Number(meters).toFixed(1) + " m";
  }

  function fmtArea(m2) {
    if (state.units === "imperial") return Math.round(m2 * 10.7639).toLocaleString() + " ft²";
    return Math.round(m2).toLocaleString() + " m²";
  }

  function fmtVol(m3) {
    if (state.units === "imperial") return Math.round(m3 * 35.3147).toLocaleString() + " ft³";
    return Math.round(m3).toLocaleString() + " m³";
  }

  var liveCrops = [];
  var liveNativeCrops = [];
  var customSearchCrops = [];
  var liveBios = [];
  var linkedGardenBlock = null;
  var cloudProjects = [];
  var activeProjectId = "";
  var isSharedView = false;

  function buildLiveCropProfile(row) {
    var latin = String(row[0] || "").trim();
    var common = String(row[1] || "").trim();
    var family = String(row[2] || "").trim();
    var tempRaw = String(row[35] || "").toLowerCase();
    var phRaw = String(row[44] || "").trim();
    var feedRaw = String(row[45] || "").toLowerCase();
    var bioRaw = String(row[74] || "").trim();
    var slug = (common || latin || "crop").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    var isWarm = /warm|heat|hot|2[4-9]|30/.test(tempRaw) || /solanaceae|cucurbitaceae/i.test(family);
    var isCool = /cool|cold|frost|1[0-7]/.test(tempRaw) || /brassicaceae|apiaceae|asteraceae/i.test(family);
    var isHeavy = /heavy|high/.test(feedRaw) || /solanaceae|cucurbitaceae/i.test(family);
    return {
      id: "live:" + slug,
      name: common ? (common + (latin ? " (" + latin + ")" : "")) : latin,
      commonName: common || latin,
      latin: latin,
      family: family,
      isLiveDb: true,
      targetDliMin: isWarm ? 18 : (isCool ? 12 : 14),
      targetDliMax: isWarm ? 26 : (isCool ? 18 : 22),
      tempDayC: isWarm ? 23 : (isCool ? 18 : 20),
      tempNightC: isWarm ? 17 : (isCool ? 13 : 15),
      co2TargetPpm: isHeavy ? 850 : 650,
      co2MaxPpm: 1100,
      ecTarget: isHeavy ? 2.2 : 1.5,
      phRange: phRaw || "5.8–6.4",
      biocontrolText: bioRaw,
      excludeBees: /cucumber|cucumis sativus/i.test(common + " " + latin),
      pollinationNote: family ? ("Family: " + family + ". Monitor vent screening and blossom set weekly.") : ""
    };
  }

  function buildNativeCropProfile(item) {
    var common = String((item && (item.Common_Name_Primary || item.Common_Name)) || "").trim();
    var latin = String((item && (item.Latin_Name || item.Scientific_Name)) || "").trim();
    var family = String((item && item.Family) || "").trim();
    var light = String((item && item.Light_Tags) || "").toLowerCase();
    var phRaw = String((item && item.pH_Range) || "").trim();
    var sowNote = String((item && item.Sowing_Protocol_Time) || "").trim();
    var slug = (common || latin || "native").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    var isFullSun = /full sun/.test(light) && !/full shade/.test(light);
    var isShade = /full shade|deep shade/.test(light) && !/full sun/.test(light);
    return {
      id: "native:" + slug,
      name: common ? (common + (latin ? " (" + latin + ")" : "")) : latin,
      commonName: common || latin,
      latin: latin,
      family: family,
      isLiveDb: true,
      isNative: true,
      targetDliMin: isFullSun ? 14 : (isShade ? 6 : 10),
      targetDliMax: isFullSun ? 22 : (isShade ? 12 : 16),
      tempDayC: 18,
      tempNightC: 10,
      co2TargetPpm: 500,
      co2MaxPpm: 800,
      ecTarget: 0.8,
      phRange: phRaw || "5.5–6.5",
      biocontrolText: "",
      excludeBees: false,
      pollinationNote: sowNote || (family ? ("BC Native (" + family + "). Unheated or cool-house propagation recommended.") : "BC Native nursery propagation.")
    };
  }

  function getActiveCrop() {
    var d = getData();
    var found = d.crops.find(function (c) { return c.id === state.cropId; });
    if (found) return found;
    if (liveCrops.length) {
      var liveFound = liveCrops.find(function (c) { return c.id === state.cropId; });
      if (liveFound) return liveFound;
    }
    if (liveNativeCrops.length) {
      var natFound = liveNativeCrops.find(function (c) { return c.id === state.cropId; });
      if (natFound) return natFound;
    }
    if (customSearchCrops.length) {
      var custFound = customSearchCrops.find(function (c) { return c.id === state.cropId; });
      if (custFound) return custFound;
    }
    return d.crops[0] || {
      id: "tomato", name: "Greenhouse Tomato", targetDliMin: 20, targetDliMax: 30,
      co2TargetPpm: 900, co2MaxPpm: 1200, excludeBees: false, pollinationNote: ""
    };
  }

  function populateCropSelect() {
    var d = getData();
    var cropSel = $("ghdCropSelect");
    if (!cropSel) return;
    var presetOpts = d.crops.map(function (c) {
      return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + "</option>";
    }).join("");
    var groups = '<optgroup label="Commercial BC Greenhouse Presets">' + presetOpts + "</optgroup>";
    if (liveCrops.length) {
      var liveOpts = liveCrops.map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + "</option>";
      }).join("");
      groups += '<optgroup label="All Garden Crops (' + liveCrops.length + ')">' + liveOpts + "</optgroup>";
    }
    if (liveNativeCrops.length) {
      var natOpts = liveNativeCrops.map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + "</option>";
      }).join("");
      groups += '<optgroup label="BC Native Plants — Nursery &amp; Propagation (' + liveNativeCrops.length + ')">' + natOpts + "</optgroup>";
    }
    if (customSearchCrops.length) {
      var custOpts = customSearchCrops.map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + "</option>";
      }).join("");
      groups += '<optgroup label="Added from 20,000+ Flora Catalog">' + custOpts + "</optgroup>";
    }
    cropSel.innerHTML = groups;
    if (state && state.cropId) {
      cropSel.value = state.cropId;
    }
  }

  function bindCatalogSearch() {
    var input = $("ghdCatalogSearch");
    var box = $("ghdCatalogSearchResults");
    if (!input || !box || input.dataset.bound) return;
    input.dataset.bound = "1";
    var timer = null;
    var lastResults = [];

    function hideBox() {
      box.hidden = true;
      box.replaceChildren();
    }

    input.addEventListener("input", function () {
      var q = String(input.value || "").trim();
      if (timer) clearTimeout(timer);
      if (q.length < 2) {
        hideBox();
        return;
      }
      timer = setTimeout(function () {
        fetch("/api/plants/search?q=" + encodeURIComponent(q) + "&limit=15")
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (!data || !Array.isArray(data.results) || !data.results.length) {
              box.innerHTML = '<div style="padding:8px 10px; font-size:0.78rem; color:#64748b;">No matching plants found</div>';
              box.hidden = false;
              return;
            }
            lastResults = data.results;
            box.innerHTML = lastResults.map(function (item, idx) {
              var sub = item.latinName && item.latinName !== item.commonName ? item.latinName : item.plantType;
              return '<button type="button" data-idx="' + idx + '" style="display:block; width:100%; text-align:left; padding:7px 10px; border:0; border-bottom:1px solid #f1f5f9; background:#fff; cursor:pointer; font-size:0.8rem;">' +
                '<div style="font-weight:700; color:#0f172a;">' + escapeHtml(item.commonName) + "</div>" +
                '<div style="font-size:0.72rem; color:#64748b;">' + escapeHtml(sub) + " · " + escapeHtml(item.plantType) + "</div>" +
              "</button>";
            }).join("");
            box.hidden = false;
          })
          .catch(function () { hideBox(); });
      }, 200);
    });

    box.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-idx]");
      if (!btn) return;
      var item = lastResults[Number(btn.getAttribute("data-idx"))];
      if (!item) return;
      var slug = (item.commonName || item.latinName || "plant").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      var id = "flora:" + slug;
      if (!customSearchCrops.some(function (c) { return c.id === id; })) {
        customSearchCrops.push({
          id: id,
          name: item.commonName + (item.latinName && item.latinName !== item.commonName ? " (" + item.latinName + ")" : ""),
          commonName: item.commonName,
          latin: item.latinName || "",
          family: item.family || "Flora",
          isLiveDb: true,
          targetDliMin: item.targetDliMin || 10,
          targetDliMax: item.targetDliMax || 18,
          tempDayC: item.tempDayC || 18,
          tempNightC: item.tempNightC || 11,
          co2TargetPpm: 550,
          co2MaxPpm: 900,
          ecTarget: 1.0,
          phRange: "5.8–6.8",
          biocontrolText: "",
          excludeBees: false,
          pollinationNote: item.plantType + " · Light: " + (item.lightTags || "Full/Partial Sun") + "."
        });
      }
      state.cropId = id;
      populateCropSelect();
      input.value = "";
      hideBox();
      recalculateAll();
    });

    document.addEventListener("click", function (e) {
      if (!e.target.closest(".ghd-catalog-search")) hideBox();
    });
  }

  function loadLiveDatasets() {
    bindCatalogSearch();
    Promise.all([
      fetch("/data/garden_crops.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch("/data/bios_base.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch("/data/plants_bc_native.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (res) {
      var gc = res[0];
      var bios = res[1];
      var natives = res[2];
      var changed = false;
      if (gc && Array.isArray(gc.rows)) {
        var seen = {};
        liveCrops = gc.rows.map(buildLiveCropProfile).filter(function (c) {
          if (!c.commonName || seen[c.id]) return false;
          seen[c.id] = true;
          return true;
        }).sort(function (a, b) {
          return a.commonName.localeCompare(b.commonName);
        });
        changed = true;
      }
      if (Array.isArray(natives)) {
        var seenNat = {};
        liveNativeCrops = natives.map(buildNativeCropProfile).filter(function (c) {
          if (!c.commonName || seenNat[c.id]) return false;
          seenNat[c.id] = true;
          return true;
        }).sort(function (a, b) {
          return a.commonName.localeCompare(b.commonName);
        });
        changed = true;
      }
      if (changed) {
        populateCropSelect();
      }
      if (Array.isArray(bios)) {
        liveBios = bios;
        populateBioIpmSelects(liveBios);
      }
      recalculateAll();
    });
  }

  function applyGardenBridge() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      var blockId = params.get("blockId");
      var raw = localStorage.getItem("wcpp_gh_bridge_v1");
      if (!raw) return;
      var payload = JSON.parse(raw);
      if (!payload || !payload.blockId) return;
      if (blockId && payload.blockId !== blockId) return;
      linkedGardenBlock = payload;
      if (payload.widthM && isFinite(payload.widthM)) state.site.widthM = Math.max(3, +Number(payload.widthM).toFixed(1));
      if (payload.lengthM && isFinite(payload.lengthM)) state.site.lengthM = Math.max(3, +Number(payload.lengthM).toFixed(1));
      if (isFinite(payload.angleDeg)) state.site.rotationDeg = Math.round(Number(payload.angleDeg)) % 360;
      if (isFinite(payload.lat) && isFinite(payload.lon)) {
        state.site.lat = Number(payload.lat);
        state.site.lon = Number(payload.lon);
      }
      var bar = $("ghdGardenBridgeBar");
      var txt = $("ghdGardenBridgeText");
      if (bar && txt) {
        txt.innerHTML =
          "<strong>Linked to Garden Bed Designer:</strong> " +
          escapeHtml(payload.name || "Greenhouse") +
          " (" + state.site.widthM + " m × " + state.site.lengthM + " m" +
          (payload.cityLabel ? " · " + escapeHtml(payload.cityLabel) : "") + ")";
        bar.hidden = false;
      }
    } catch (_) {}
  }

  function populateSelects() {
    var d = getData();
    populateCropSelect();
    var structSel = $("siteStructure");
    if (structSel) {
      structSel.innerHTML = d.structures.map(function (s) {
        return '<option value="' + escapeHtml(s.id) + '">' + escapeHtml(s.name) + "</option>";
      }).join("");
    }
    var glazSel = $("siteGlazing");
    if (glazSel) {
      glazSel.innerHTML = d.glazing.map(function (g) {
        return '<option value="' + escapeHtml(g.id) + '">' + escapeHtml(g.name) + " (" + escapeHtml(g.parLabel) + " PAR)</option>";
      }).join("");
    }
    var framSel = $("siteFramingPreset");
    if (framSel) {
      framSel.innerHTML = d.framingPresets.map(function (f) {
        return '<option value="' + escapeHtml(f.id) + '">' + escapeHtml(f.name) + " (" + Math.round(f.shadeLoss * 100) + "% loss)</option>";
      }).join("");
    }
    var benchSel = $("benchType");
    if (benchSel) {
      benchSel.innerHTML = d.benches.map(function (b) {
        return '<option value="' + escapeHtml(b.id) + '">' + escapeHtml(b.name) + "</option>";
      }).join("");
    }
    var lightSel = $("lightType");
    if (lightSel) {
      lightSel.innerHTML = d.lighting.map(function (l) {
        var suffix = l.efficacyUmolJ != null ? " (" + l.efficacyUmolJ + " µmol/J)" : " (User-defined)";
        return '<option value="' + escapeHtml(l.id) + '">' + escapeHtml(l.name) + suffix + "</option>";
      }).join("");
    }
    var fertSel = $("fertPresetSelect");
    if (fertSel) {
      refreshFertPresetSelect();
    }
    populateContainerPresets();
  }

  function refreshFertPresetSelect() {
    var d = getData();
    var fertSel = $("fertPresetSelect");
    if (!fertSel || !d || !Array.isArray(d.fertigationPresets)) return;
    var cropKeywords = getActiveCropKeywords();
    var prevVal = (state && state.fertigation && state.fertigation.presetId) || fertSel.value || (d.fertigationPresets[0] && d.fertigationPresets[0].id);

    var items = d.fertigationPresets.map(function (p) {
      var cropIds = Array.isArray(p.cropIds) ? p.cropIds : [];
      var isMatch = cropKeywords.some(function (kw) {
        return cropIds.some(function (cid) { return String(cid).toLowerCase().indexOf(kw) !== -1 || kw.indexOf(String(cid).toLowerCase()) !== -1; });
      });
      return {
        value: p.id,
        label: p.name,
        sub: "EC " + (p.targetEc || "—") + " · pH " + (p.targetPh || "—"),
        group: isMatch ? "Recommended for Active Crop" : "All Greenhouse Recipes",
        rank: isMatch ? 0 : 1,
        badge: isMatch ? "Best Match" : "",
        badgeTone: "green",
        searchText: cropIds.join(" ") + " " + (p.notes || "")
      };
    });

    items.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.label.localeCompare(b.label);
    });

    var combo = ensureSearchableCombo(fertSel, { placeholder: "Search fertigation recipes (e.g. tomato, lettuce, herbs)...", fullWidth: true });
    if (combo) {
      combo.setItems(items);
      if (prevVal && items.some(function (x) { return x.value === prevVal; })) fertSel.value = prevVal;
      else if (items[0]) fertSel.value = items[0].value;
      combo.sync();
    }
  }

  function populateContainerPresets() {
    var d = getData();
    var sel = $("contPreset");
    if (!sel) return;
    var list = state.benches.containerMode === "pots" ? (d.containers.pots || []) : (d.containers.trays || []);
    sel.innerHTML = list.map(function (item) {
      return '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.name) + "</option>";
    }).join("");
    if (!list.some(function (x) { return x.id === state.benches.presetId; }) && list[0]) {
      state.benches.presetId = list[0].id;
    }
    sel.value = state.benches.presetId;
  }

  function syncInputsFromState() {
    $("ghdCropSelect").value = state.cropId;
    $("ghdUnitMetric").setAttribute("aria-pressed", state.units === "metric" ? "true" : "false");
    $("ghdUnitImperial").setAttribute("aria-pressed", state.units === "imperial" ? "true" : "false");
    document.querySelectorAll('[data-unit="len"]').forEach(function (el) {
      el.textContent = state.units === "imperial" ? "ft" : "m";
    });

    // Site
    $("siteStructure").value = state.site.structureId;
    $("siteBays").value = state.site.bays;
    $("siteWidth").value = state.site.widthM;
    $("siteLength").value = state.site.lengthM;
    $("siteGutterH").value = state.site.gutterHeightM;
    $("siteRidgeH").value = state.site.ridgeHeightM;
    $("siteRotation").value = state.site.rotationDeg;
    $("siteGlazing").value = state.site.glazingId;
    $("siteFramingPreset").value = state.site.framingPresetId;
    $("siteFramingLoss").value = state.site.framingLossPct;
    $("siteCoordsDisplay").value = state.site.lat.toFixed(4) + ", " + state.site.lon.toFixed(4);
    $("siteMonth").value = state.site.month;
    if ($("siteDay")) $("siteDay").value = state.site.day || 15;
    $("siteHour").value = state.site.hour;

    // Benches
    var legacyBenchMap = { rolling: "rolling-ebb-flow", fixed: "fixed-wire-mesh", "gutter-trough": "high-wire-gutter" };
    if (legacyBenchMap[state.benches.typeId]) state.benches.typeId = legacyBenchMap[state.benches.typeId];
    $("benchType").value = state.benches.typeId;
    $("benchWidth").value = state.benches.widthM;
    $("benchLength").value = state.benches.lengthM;
    $("benchAisle").value = state.benches.aisleM;
    $("benchCount").value = state.benches.count;
    $("contModeTrays").setAttribute("aria-pressed", state.benches.containerMode === "trays" ? "true" : "false");
    $("contModePots").setAttribute("aria-pressed", state.benches.containerMode === "pots" ? "true" : "false");
    populateContainerPresets();
    $("contWidthCm").value = state.benches.unitWidthCm;
    $("contLengthCm").value = state.benches.unitLengthCm;
    $("contSpaceP2P").setAttribute("aria-pressed", state.benches.spacingMode === "p2p" ? "true" : "false");
    $("contSpaceFinish").setAttribute("aria-pressed", state.benches.spacingMode === "finish" ? "true" : "false");
    $("contGapCm").value = state.benches.gapCm;

    // Lighting
    $("lightType").value = state.lighting.typeId;
    $("lightWatts").value = state.lighting.watts;
    $("lightCount").value = state.lighting.count;
    $("lightEfficacy").value = state.lighting.efficacy;
    $("lightHours").value = state.lighting.hours;
    $("lightDim").value = state.lighting.dimPct;
    $("lightRate").value = state.lighting.rateKwh;

    // Climate
    $("climAirTemp").value = state.climate.airTempC;
    $("climRh").value = state.climate.rhPct;
    $("climLeafOffset").value = state.climate.leafOffsetC;
    $("climCo2").value = state.climate.co2Ppm;
    $("climDayTemp").value = state.climate.dayTempC;
    $("climNightTemp").value = state.climate.nightTempC;
    $("climDayHours").value = state.climate.dayHours;
    $("climDipDrop").value = state.climate.dipDropC;

    // Fertigation
    $("fertPresetSelect").value = state.fertigation.presetId;
    $("fertTankAL").value = state.fertigation.tankAL;
    $("fertTankBL").value = state.fertigation.tankBL;
    $("fertAcidL").value = state.fertigation.acidL;
    $("fertMixL").value = state.fertigation.mixL;
    $("fertInjectorType").value = state.fertigation.injectorType;
    var r = state.fertigation.ratio;
    $("fertRatioPreset").value = (r === 50 || r === 100 || r === 200) ? String(r) : "custom";
    $("fertRatioCustom").value = r;
    $("fertWaterTemp").value = state.fertigation.waterTempC;
    $("fertDripEc").value = state.fertigation.dripEc;
    $("fertDrainEc").value = state.fertigation.drainEc;
    $("fertDripPh").value = state.fertigation.dripPh;
    $("fertDrainPh").value = state.fertigation.drainPh;
    $("fertOverdrain").value = state.fertigation.overdrainPct;
    $("fertAlkalinity").value = state.fertigation.alkalinityPpm;
    $("defOldLeaves").setAttribute("aria-pressed", state.fertigation.defMode === "mobile" ? "true" : "false");
    $("defNewLeaves").setAttribute("aria-pressed", state.fertigation.defMode === "immobile" ? "true" : "false");

    renderSaltRows();
  }

  // ---- CALCULATIONS ----
  function computeSolarPosition(latDeg, month, day, hour) {
    var m = Math.max(1, Math.min(12, Number(month) || 6));
    var d = Math.max(1, Math.min(31, Number(day) || 15));
    var h = Number(hour);
    if (!isFinite(h)) h = 13;
    var monthStarts = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    var dayOfYear = monthStarts[m - 1] + d;
    var decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
    var hourAngle = (h - 13) * 15;
    var latRad = ((Number(latDeg) || 49.1913) * Math.PI) / 180;
    var declRad = (decl * Math.PI) / 180;
    var haRad = (hourAngle * Math.PI) / 180;
    var sinAlt = Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(haRad);
    var altDeg = Math.max(0, (Math.asin(Math.max(-1, Math.min(1, sinAlt))) * 180) / Math.PI);
    var cosAlt = Math.cos((altDeg * Math.PI) / 180);
    var cosLat = Math.cos(latRad);
    var sinAz = (cosAlt > 0.001) ? (-Math.cos(declRad) * Math.sin(haRad)) / cosAlt : 0;
    var cosAz = (cosAlt > 0.001 && cosLat > 0.001) ? (Math.sin(declRad) - Math.sin(latRad) * sinAlt) / (cosLat * cosAlt) : -1;
    var azDeg = ((Math.atan2(sinAz, cosAz) * 180) / Math.PI + 360) % 360;
    return { altDeg: altDeg, azDeg: azDeg, dayOfYear: dayOfYear };
  }

  function computeSiteMetrics() {
    var d = getData();
    var s = state.site;
    var totalWidthM = Math.max(2, s.widthM * s.bays);
    var lengthM = Math.max(3, s.lengthM);
    var footprintM2 = totalWidthM * lengthM;
    var avgHeightM = (s.gutterHeightM + s.ridgeHeightM) / 2;
    var volumeM3 = footprintM2 * avgHeightM;

    var resolvedGlazingId = s.glazingId === "polycarbonate" || s.glazingId === "twinwall-pc" ? "twinwall-pc-8mm" : (s.glazingId === "tempered-glass" ? "glass-venlo" : s.glazingId);
    var glazing = d.glazing.find(function (g) { return g.id === resolvedGlazingId; }) || d.glazing[0];
    var structure = d.structures.find(function (st) { return st.id === s.structureId; }) || d.structures[0];

    var glazingPar = glazing ? glazing.parMid : 0.78;
    var framingFactor = 1 - (s.framingLossPct / 100);
    // Orientation modifier at ~49°N: E-W (90°) gains ~6% winter sun in single-span
    var angleFromEW = Math.abs(90 - s.rotationDeg);
    var isWinter = s.month <= 2 || s.month >= 11;
    var orientFactor = isWinter && s.bays === 1 ? (1 + (0.06 * (1 - angleFromEW / 90))) : 1.0;

    var effectiveParPct = Math.min(95, Math.max(20, glazingPar * framingFactor * orientFactor * 100));
    var baseOutdoorDli = BC_OUTDOOR_DLI[s.month - 1] || 20;
    if (solarDailyHoursOverride !== null) {
      baseOutdoorDli = Math.max(3, solarDailyHoursOverride * 4.2);
    }
    var insideSolarDli = baseOutdoorDli * (effectiveParPct / 100);

    // Accurate solar altitude & azimuth for BC latitude, date, and hour
    var sol = computeSolarPosition(s.lat, s.month, s.day || 15, s.hour);
    var solarAltDeg = sol.altDeg;
    var solarAzDeg = sol.azDeg;
    var instantPpfdOut = solarAltDeg > 0 ? Math.round(1850 * Math.sin((solarAltDeg * Math.PI) / 180)) : 0;
    var instantPpfdIn = Math.round(instantPpfdOut * (effectiveParPct / 100));

    return {
      totalWidthM: totalWidthM,
      lengthM: lengthM,
      footprintM2: footprintM2,
      volumeM3: volumeM3,
      glazing: glazing,
      structure: structure,
      effectiveParPct: effectiveParPct,
      outdoorDli: baseOutdoorDli,
      insideSolarDli: insideSolarDli,
      solarAltDeg: solarAltDeg,
      solarAzDeg: solarAzDeg,
      instantPpfdIn: instantPpfdIn
    };
  }

  function computeBenchMetrics(siteM) {
    var d = getData();
    var b = state.benches;
    var items = ensureBenchItems(siteM);
    var totalBenchArea = 0;
    var totalUnits = 0;
    for (var i = 0; i < items.length; i++) {
      totalBenchArea += items[i].widthM * items[i].lengthM;
      totalUnits += computeUnitsForBench(items[i]);
    }
    var efficiencyPct = siteM.footprintM2 > 0 ? Math.min(98, (totalBenchArea / siteM.footprintM2) * 100) : 0;
    var unitsPerBench = items.length > 0 ? Math.round(totalUnits / items.length) : 0;

    var cellsPerUnit = 1;
    if (b.containerMode === "trays") {
      var tray = (d.containers.trays || []).find(function (t) { return t.id === b.presetId; });
      if (tray && tray.cells) cellsPerUnit = tray.cells;
    }
    var totalPlants = totalUnits * cellsPerUnit;

    return {
      totalBenchArea: totalBenchArea,
      efficiencyPct: efficiencyPct,
      unitsPerBench: unitsPerBench,
      totalUnits: totalUnits,
      cellsPerUnit: cellsPerUnit,
      totalPlants: totalPlants,
      benchCount: items.length
    };
  }

  function computeLightingMetrics(siteM) {
    var l = state.lighting;
    var eqList = (state.equipment && Array.isArray(state.equipment)) ? state.equipment : [];
    var canvasLights = eqList.filter(function (eq) {
      return eq && (eq.type === "toplight" || eq.type === "interplant");
    });
    var totalPpf = 0;
    var totalActiveWatts = 0;
    if (canvasLights.length > 0) {
      for (var i = 0; i < canvasLights.length; i++) {
        var f = canvasLights[i];
        var fWatts = (typeof f.watts === "number" ? f.watts : 650) * ((typeof f.dimPct === "number" ? f.dimPct : 100) / 100);
        var fEff = typeof f.efficacy === "number" ? f.efficacy : 2.9;
        totalActiveWatts += fWatts;
        totalPpf += fWatts * fEff;
      }
    } else {
      var activeWatts = l.watts * (l.dimPct / 100);
      totalActiveWatts = activeWatts * l.count;
      totalPpf = totalActiveWatts * l.efficacy; // umol/s
    }
    var ppfd = siteM.footprintM2 > 0 ? totalPpf / siteM.footprintM2 : 0;
    var addedDli = (ppfd * l.hours * 3600) / 1e6;
    var totalDli = siteM.insideSolarDli + addedDli;
    var dailyKwh = (totalActiveWatts * l.hours) / 1000;
    var dailyCost = dailyKwh * l.rateKwh;
    return {
      ppfd: ppfd,
      addedDli: addedDli,
      totalDli: totalDli,
      dailyKwh: dailyKwh,
      dailyCost: dailyCost,
      totalPpf: totalPpf,
      totalActiveWatts: totalActiveWatts,
      totalKw: totalActiveWatts / 1000,
      fromCanvasLights: canvasLights.length
    };
  }

  function computeClimateMetrics() {
    var c = state.climate || {};
    var airTempC = Number.isFinite(Number(c.airTempC)) ? Number(c.airTempC) : 22.0;
    var rhPct = Number.isFinite(Number(c.rhPct)) ? Number(c.rhPct) : 65;
    var leafOffsetC = Number.isFinite(Number(c.leafOffsetC)) ? Number(c.leafOffsetC) : -1.0;
    var dayTempC = Number.isFinite(Number(c.dayTempC)) ? Number(c.dayTempC) : airTempC;
    var nightTempC = Number.isFinite(Number(c.nightTempC)) ? Number(c.nightTempC) : (airTempC - 4);
    var dayHours = Number.isFinite(Number(c.dayHours)) ? Number(c.dayHours) : 14;
    var dipDropC = Number.isFinite(Number(c.dipDropC)) ? Number(c.dipDropC) : 0;

    var svpAir = 0.6108 * Math.exp((17.27 * airTempC) / (airTempC + 237.3));
    var avpAir = svpAir * (rhPct / 100);
    var leafTemp = airTempC + leafOffsetC;
    var svpLeaf = 0.6108 * Math.exp((17.27 * leafTemp) / (leafTemp + 237.3));
    var vpdLeaf = Math.max(0, svpLeaf - avpAir);
    // Humidity Deficit (g/m3)
    var absSat = (216.7 * (svpAir * 10)) / (airTempC + 273.15);
    var hd = Math.max(0, absSat * (1 - rhPct / 100));

    var nightHours = Math.max(0, 24 - dayHours);
    var dipHours = dipDropC > 0 ? Math.min(2, nightHours) : 0;
    var regularNightH = nightHours - dipHours;
    var mean24h = ((dayTempC * dayHours) + (nightTempC * regularNightH) + ((nightTempC - dipDropC) * dipHours)) / 24;
    var dif = dayTempC - nightTempC;
    // Magnus Dew Point (°C) & condensation margin vs. leaf temp
    var rhClamped = Math.max(1, Math.min(100, rhPct || 65));
    var gamma = Math.log(rhClamped / 100) + (17.27 * airTempC) / (airTempC + 237.3);
    var dewPointC = (237.3 * gamma) / (17.27 - gamma);
    var dewMarginC = leafTemp - dewPointC;

    return { vpd: vpdLeaf, hd: hd, mean24h: mean24h, dif: dif, dewPointC: dewPointC, dewMarginC: dewMarginC };
  }

  // ---- RENDERERS ----
  function renderSiteCompassSvg(siteM) {
    var svg = $("ghdSiteCompassSvg");
    if (!svg) return;
    var s = state.site;
    var rot = s.rotationDeg;
    var cx = 180, cy = 105;

    function sunPos(azDeg, altDeg) {
      var azRad = (azDeg * Math.PI) / 180;
      // Outer horizon ring = 80px, zenith (90° alt) = 28px from center so sun stays clear of house
      var r = 28 + (1 - Math.min(90, Math.max(0, altDeg)) / 90) * 52;
      return { x: cx + Math.sin(azRad) * r, y: cy - Math.cos(azRad) * r };
    }

    // Build daily sun-path arc for the selected date & latitude
    var arcPts = [];
    for (var h = 5; h <= 21; h += 0.5) {
      var p = computeSolarPosition(s.lat, s.month, s.day || 15, h);
      if (p.altDeg > 0.5) {
        var pt = sunPos(p.azDeg, p.altDeg);
        arcPts.push(pt.x.toFixed(1) + "," + pt.y.toFixed(1));
      }
    }

    var azDeg = typeof siteM.solarAzDeg === "number" ? siteM.solarAzDeg : 180;
    var dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    var dirLabel = dirs[Math.round(azDeg / 45) % 8];
    var sp = sunPos(azDeg, siteM.solarAltDeg);
    var sunUp = siteM.solarAltDeg > 0.5;
    var labelY = sp.y > 164 ? (sp.y - 14) : (sp.y + 20);
    var labelX = Math.max(52, Math.min(308, sp.x));

    svg.innerHTML =
      '<rect x="0" y="0" width="360" height="210" rx="8" fill="none"/>' +
      '<text x="180" y="16" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">N (0°)</text>' +
      '<text x="180" y="203" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">S (180°)</text>' +
      '<text x="20" y="108" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">W</text>' +
      '<text x="340" y="108" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">E</text>' +
      '<circle cx="180" cy="105" r="76" fill="none" stroke="currentColor" stroke-opacity="0.18" stroke-dasharray="4 4"/>' +
      (arcPts.length > 1
        ? '<polyline points="' + arcPts.join(" ") + '" fill="none" stroke="#d97706" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="4 3"/>'
        : "") +
      (sunUp
        ? '<line x1="' + sp.x.toFixed(1) + '" y1="' + sp.y.toFixed(1) + '" x2="180" y2="105" stroke="#d97706" stroke-opacity="0.35" stroke-width="1.5" stroke-dasharray="3 3"/>'
        : "") +
      '<g transform="translate(180,105) rotate(' + rot + ')">' +
      '  <rect x="-18" y="-36" width="36" height="72" rx="4" fill="#2d6a4f" fill-opacity="0.28" stroke="#1b4332" stroke-width="2"/>' +
      '  <line x1="0" y1="-36" x2="0" y2="36" stroke="#1b4332" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '</g>' +
      '<circle cx="' + sp.x.toFixed(1) + '" cy="' + sp.y.toFixed(1) + '" r="9" fill="' + (sunUp ? "#d97706" : "#94a3b8") + '"/>' +
      '<text x="' + labelX.toFixed(1) + '" y="' + labelY.toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + (sunUp ? "#b45309" : "#64748b") + '">' +
        (sunUp ? ("Sun " + Math.round(siteM.solarAltDeg) + "° · " + dirLabel + " (" + Math.round(azDeg) + "°)") : "Below horizon") +
      '</text>';
  }

  function renderSolarChartSvg(siteM, lightM) {
    var svg = $("ghdSolarChartSvg");
    if (!svg) return;
    var s = state.site;
    var view = s.sunView === "monthly" ? "monthly" : "daily";
    var titleEl = $("ghdSolarChartTitle");
    var metaEl = $("ghdSolarChartMeta");
    var padL = 28, padR = 8, padT = 12, padB = 22;
    var w = 360 - padL - padR;
    var h = 112 - padT - padB;
    var out = [];

    if (view === "daily") {
      var hours = [];
      var maxPpfd = 200;
      var sunriseH = null, sunsetH = null;
      for (var hr = 5; hr <= 21; hr++) {
        var pos = computeSolarPosition(s.lat, s.month, s.day || 15, hr);
        var ppfdIn = pos.altDeg > 0 ? Math.round(1850 * Math.sin((pos.altDeg * Math.PI) / 180) * (siteM.effectiveParPct / 100)) : 0;
        if (pos.altDeg > 0.5) {
          if (sunriseH === null) sunriseH = hr;
          sunsetH = hr;
        }
        if (ppfdIn > maxPpfd) maxPpfd = ppfdIn;
        hours.push({ hr: hr, alt: pos.altDeg, ppfd: ppfdIn });
      }
      if (titleEl) titleEl.textContent = "Daily Inside PPFD · " + MONTHS[s.month - 1].slice(0, 3) + " " + (s.day || 15);
      if (metaEl) metaEl.textContent = (sunriseH !== null ? (String(sunriseH).padStart(2, "0") + ":00–" + String(sunsetH).padStart(2, "0") + ":00 · ") : "") + "Solar DLI " + siteM.insideSolarDli.toFixed(1) + " mol/m²/d";

      var bw = w / hours.length;
      out.push('<line x1="' + padL + '" y1="' + (padT + h) + '" x2="' + (360 - padR) + '" y2="' + (padT + h) + '" stroke="currentColor" stroke-opacity="0.2"/>');
      out.push('<text x="' + (padL - 4) + '" y="' + (padT + 8) + '" text-anchor="end" font-size="8" fill="currentColor" fill-opacity="0.6">' + maxPpfd + '</text>');
      out.push('<text x="' + (padL - 4) + '" y="' + (padT + h) + '" text-anchor="end" font-size="8" fill="currentColor" fill-opacity="0.6">0</text>');
      hours.forEach(function (pt, idx) {
        var bh = Math.max(2, (pt.ppfd / maxPpfd) * h);
        var x = padL + idx * bw + 1.5;
        var y = padT + h - bh;
        var active = pt.hr === s.hour;
        var fill = active ? "#d97706" : (pt.ppfd > 0 ? "#f59e0b" : "#94a3b8");
        var op = active ? "0.95" : (pt.ppfd > 0 ? "0.45" : "0.22");
        out.push('<rect data-jump-hour="' + pt.hr + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(4, bw - 3).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2" fill="' + fill + '" fill-opacity="' + op + '"><title>' + String(pt.hr).padStart(2, "0") + ':00 — ' + pt.ppfd + ' µmol/m²/s (' + Math.round(pt.alt) + '° elev)</title></rect>');
        if (pt.hr % 3 === 0 || pt.hr === 5 || pt.hr === 21) {
          out.push('<text x="' + (x + (bw - 3) / 2).toFixed(1) + '" y="' + (padT + h + 13) + '" text-anchor="middle" font-size="8" font-weight="' + (active ? "700" : "400") + '" fill="currentColor" fill-opacity="' + (active ? "1" : "0.65") + '">' + pt.hr + 'h</text>');
        }
      });
    } else {
      var crop = getActiveCrop();
      var targetMin = crop ? crop.targetDliMin : 14;
      var added = lightM ? lightM.addedDli : 0;
      var months = [];
      var maxDli = Math.max(25, targetMin + 4);
      for (var m = 1; m <= 12; m++) {
        var outDli = BC_OUTDOOR_DLI[m - 1] || 20;
        var inDli = outDli * (siteM.effectiveParPct / 100);
        var totDli = inDli + added;
        if (totDli > maxDli) maxDli = totDli;
        months.push({ m: m, inDli: inDli, totDli: totDli });
      }
      if (titleEl) titleEl.textContent = "Monthly Inside Solar + Light DLI (mol/m²/d)";
      if (metaEl) metaEl.textContent = "Target: " + targetMin + "+ (" + (crop ? crop.name.split(" ")[0] : "Crop") + ")";

      var mbw = w / 12;
      out.push('<line x1="' + padL + '" y1="' + (padT + h) + '" x2="' + (360 - padR) + '" y2="' + (padT + h) + '" stroke="currentColor" stroke-opacity="0.2"/>');
      out.push('<text x="' + (padL - 4) + '" y="' + (padT + 8) + '" text-anchor="end" font-size="8" fill="currentColor" fill-opacity="0.6">' + Math.round(maxDli) + '</text>');
      out.push('<text x="' + (padL - 4) + '" y="' + (padT + h) + '" text-anchor="end" font-size="8" fill="currentColor" fill-opacity="0.6">0</text>');
      months.forEach(function (pt, idx) {
        var x = padL + idx * mbw + 2;
        var barW = Math.max(6, mbw - 4);
        var totH = Math.max(2, (pt.totDli / maxDli) * h);
        var solH = Math.max(2, (pt.inDli / maxDli) * h);
        var active = pt.m === s.month;
        if (added > 0.1) {
          out.push('<rect data-jump-month="' + pt.m + '" x="' + x.toFixed(1) + '" y="' + (padT + h - totH).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + totH.toFixed(1) + '" rx="2" fill="#2d6a4f" fill-opacity="' + (active ? "0.75" : "0.32") + '"><title>' + MONTHS[pt.m - 1] + ': Solar ' + pt.inDli.toFixed(1) + ' + Light ' + added.toFixed(1) + ' = ' + pt.totDli.toFixed(1) + ' mol/m²/d</title></rect>');
        }
        out.push('<rect data-jump-month="' + pt.m + '" x="' + x.toFixed(1) + '" y="' + (padT + h - solH).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + solH.toFixed(1) + '" rx="2" fill="' + (active ? "#d97706" : "#f59e0b") + '" fill-opacity="' + (active ? "0.95" : "0.55") + '"><title>' + MONTHS[pt.m - 1] + ': Solar ' + pt.inDli.toFixed(1) + ' mol/m²/d</title></rect>');
        out.push('<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (padT + h + 13) + '" text-anchor="middle" font-size="8" font-weight="' + (active ? "700" : "400") + '" fill="currentColor" fill-opacity="' + (active ? "1" : "0.65") + '">' + MONTHS[pt.m - 1].slice(0, 1) + '</text>');
      });
      var ty = padT + h - (targetMin / maxDli) * h;
      out.push('<line x1="' + padL + '" y1="' + ty.toFixed(1) + '" x2="' + (360 - padR) + '" y2="' + ty.toFixed(1) + '" stroke="#16a34a" stroke-width="1.2" stroke-dasharray="3 2"/>');
    }
    svg.innerHTML = out.join("");
  }

  function renderFloorplanSvg(siteM, benchM) {
    var svg = $("ghdFloorplanSvg");
    if (!svg) return;
    var items = ensureBenchItems(siteM);
    var analysis = analyzeBenchLayout(items, siteM);

    var pad = 38;
    var viewW = 640;
    var viewH = 420;
    var availW = viewW - pad * 2;
    var availH = viewH - pad * 2;
    var scale = Math.min(availW / siteM.lengthM, availH / siteM.totalWidthM);
    var houseW = siteM.lengthM * scale;
    var houseH = siteM.totalWidthM * scale;
    var ox = (viewW - houseW) / 2;
    var oy = (viewH - houseH) / 2;

    lastLayoutMeta = {
      ox: ox,
      oy: oy,
      scale: scale,
      viewW: viewW,
      viewH: viewH,
      siteM: siteM
    };

    var zw = viewW / canvasZoom;
    var zh = viewH / canvasZoom;
    var vx = (viewW - zw) / 2 - canvasPanX;
    var vy = (viewH - zh) / 2 - canvasPanY;
    svg.setAttribute("viewBox", vx.toFixed(1) + " " + vy.toFixed(1) + " " + zw.toFixed(1) + " " + zh.toFixed(1));

    var parts = [];
    // Background hit target for deselect / pan
    parts.push('<rect data-canvas-bg="1" x="' + (vx - 400).toFixed(1) + '" y="' + (vy - 400).toFixed(1) + '" width="' + (zw + 800).toFixed(1) + '" height="' + (zh + 800).toFixed(1) + '" fill="transparent"/>');

    // House footprint
    parts.push('<rect data-canvas-bg="1" x="' + ox.toFixed(1) + '" y="' + oy.toFixed(1) + '" width="' + houseW.toFixed(1) + '" height="' + houseH.toFixed(1) + '" rx="4" fill="#d8f3dc" fill-opacity="0.22" stroke="#1b4332" stroke-width="2.2"/>');

    // Interior 1m / 2m grid lines
    var gridStepM = siteM.lengthM > 25 ? 2 : 1;
    for (var gxM = gridStepM; gxM < siteM.lengthM; gxM += gridStepM) {
      var gx = ox + gxM * scale;
      parts.push('<line x1="' + gx.toFixed(1) + '" y1="' + oy.toFixed(1) + '" x2="' + gx.toFixed(1) + '" y2="' + (oy + houseH).toFixed(1) + '" stroke="#2d6a4f" stroke-opacity="0.14" stroke-width="0.7" pointer-events="none"/>');
    }
    for (var gyM = gridStepM; gyM < siteM.totalWidthM; gyM += gridStepM) {
      var gy = oy + gyM * scale;
      parts.push('<line x1="' + ox.toFixed(1) + '" y1="' + gy.toFixed(1) + '" x2="' + (ox + houseW).toFixed(1) + '" y2="' + gy.toFixed(1) + '" stroke="#2d6a4f" stroke-opacity="0.14" stroke-width="0.7" pointer-events="none"/>');
    }

    // Bay gutter lines
    if (state.site.bays > 1) {
      var bayH = houseH / state.site.bays;
      for (var bi = 1; bi < state.site.bays; bi++) {
        var bgy = oy + bi * bayH;
        parts.push('<line x1="' + ox.toFixed(1) + '" y1="' + bgy.toFixed(1) + '" x2="' + (ox + houseW).toFixed(1) + '" y2="' + bgy.toFixed(1) + '" stroke="#2d6a4f" stroke-width="1.2" stroke-dasharray="5 4" pointer-events="none"/>');
      }
    }

    // Physics heatmap layer (under benches/equipment)
    parts.push(renderHeatmapLayer(siteM, ox, oy, scale, items));

    // Render interactive benches
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var r = getBenchRect(item);
      var bx = ox + r.x * scale;
      var by = oy + r.y * scale;
      var bw = Math.max(6, r.w * scale);
      var bh = Math.max(6, r.h * scale);
      var isSel = item.id === selectedBenchId;
      var isErr = !!(analysis.collidingIds[item.id] || analysis.outOfBoundsIds[item.id]);
      var stageColor = STAGE_COLORS[item.stage || "Vegetative"] || "#2d6a4f";
      var fillCol = isErr ? "#dc2626" : (isSel ? "#1b4332" : stageColor);
      var strokeCol = isErr ? "#991b1b" : (isSel ? "#f59e0b" : "#1b4332");
      var strokeW = isSel ? "2.4" : (isErr ? "2" : "1.1");
      var units = computeUnitsForBench(item);
      var shortCrop = getBenchCropName(item);
      var shortStage = (item.stage || "Veg").slice(0, 4);

      parts.push('<g class="ghd-bench-group" data-bench-id="' + escapeHtml(item.id) + '">');
      parts.push(
        '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="' + fillCol + '" fill-opacity="' + (isSel ? "0.9" : "0.78") + '" stroke="' + strokeCol + '" stroke-width="' + strokeW + '"/>'
      );
      if (bh >= 15 && bw >= 36) {
        var lblTxt = bw >= 115 ? (item.label + " · " + shortCrop + " · " + shortStage + " (" + units + ")") : (item.label + " (" + units + ")");
        parts.push(
          '<text x="' + (bx + bw / 2).toFixed(1) + '" y="' + (by + bh / 2 + 3.5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="600" fill="#ffffff" pointer-events="none">' + escapeHtml(lblTxt) + "</text>"
        );
      }
      if (showMeasurements) {
        var dimLbl = fmtLen(r.w) + " \u00d7 " + fmtLen(r.h);
        parts.push(
          '<text class="ghd-dim-label" x="' + (bx + bw / 2).toFixed(1) + '" y="' + (by + bh + 11).toFixed(1) + '" text-anchor="middle" font-size="9.5" font-weight="700" pointer-events="none">' + escapeHtml(dimLbl) + "</text>"
        );
        if (isSel) {
          var coordLbl = "X " + fmtLen(r.x) + " \u00b7 Y " + fmtLen(r.y);
          parts.push(
            '<text class="ghd-coord-label" x="' + (bx + bw / 2).toFixed(1) + '" y="' + (by - 5).toFixed(1) + '" text-anchor="middle" font-size="9.5" font-weight="800" pointer-events="none">' + escapeHtml(coordLbl) + "</text>"
          );
        }
      }
      if (isSel) {
        // Resize handles: East, South, South-East
        parts.push('<rect class="ghd-bench-handle" data-bench-id="' + escapeHtml(item.id) + '" data-handle="e" x="' + (bx + bw - 4).toFixed(1) + '" y="' + (by + bh / 2 - 4).toFixed(1) + '" width="8" height="8" rx="1.5"/>');
        parts.push('<rect class="ghd-bench-handle" data-bench-id="' + escapeHtml(item.id) + '" data-handle="s" x="' + (bx + bw / 2 - 4).toFixed(1) + '" y="' + (by + bh - 4).toFixed(1) + '" width="8" height="8" rx="1.5"/>');
        parts.push('<rect class="ghd-bench-handle" data-bench-id="' + escapeHtml(item.id) + '" data-handle="se" x="' + (bx + bw - 4.5).toFixed(1) + '" y="' + (by + bh - 4.5).toFixed(1) + '" width="9" height="9" rx="1.5"/>');
      }
      parts.push("</g>");
    }

    // Render interactive equipment & Bio-IPM overlays
    parts.push(renderEquipmentLayer(ox, oy, scale));
    parts.push(renderBioIpmLayer(ox, oy, scale, items));

    if (showMeasurements && selectedEquipId) {
      var selEqForDim = ensureEquipment().find(function (e) { return e && e.id === selectedEquipId; });
      if (selEqForDim) {
        var eqPx = ox + Number(selEqForDim.xM || 0) * scale;
        var eqPy = oy + Number(selEqForDim.yM || 0) * scale;
        var eqCoordTxt = "X " + fmtLen(selEqForDim.xM || 0) + " \u00b7 Y " + fmtLen(selEqForDim.yM || 0) + (selEqForDim.parentBenchId ? " \u00b7 Mounted" : "");
        parts.push('<text class="ghd-coord-label" x="' + eqPx.toFixed(1) + '" y="' + (eqPy - 16).toFixed(1) + '" text-anchor="middle" font-size="9.5" font-weight="800" pointer-events="none">' + escapeHtml(eqCoordTxt) + "</text>");
      }
    }
    if (activeAlignGuide) {
      if (activeAlignGuide.xM !== null && activeAlignGuide.xM !== undefined) {
        var gx = ox + activeAlignGuide.xM * scale;
        parts.push('<line class="ghd-align-guide" x1="' + gx.toFixed(1) + '" y1="' + oy.toFixed(1) + '" x2="' + gx.toFixed(1) + '" y2="' + (oy + ghH).toFixed(1) + '" pointer-events="none"/>');
      }
      if (activeAlignGuide.yM !== null && activeAlignGuide.yM !== undefined) {
        var gy = oy + activeAlignGuide.yM * scale;
        parts.push('<line class="ghd-align-guide" x1="' + ox.toFixed(1) + '" y1="' + gy.toFixed(1) + '" x2="' + (ox + ghW).toFixed(1) + '" y2="' + gy.toFixed(1) + '" pointer-events="none"/>');
      }
    }

    // Dimension labels
    parts.push('<text x="' + (viewW / 2) + '" y="' + (oy - 12).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor" pointer-events="none">Length: ' + escapeHtml(fmtLen(siteM.lengthM)) + "</text>");
    parts.push('<text x="' + (ox - 14).toFixed(1) + '" y="' + (viewH / 2) + '" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor" transform="rotate(-90 ' + (ox - 14).toFixed(1) + " " + (viewH / 2) + ')" pointer-events="none">Width: ' + escapeHtml(fmtLen(siteM.totalWidthM)) + "</text>");
    svg.innerHTML = parts.join("");

    // Update canvas status & zoom badge
    var zoomBtn = $("studioZoomResetBtn");
    if (zoomBtn) zoomBtn.textContent = Math.round(canvasZoom * 100) + "%";
    var statusEl = $("ghdCanvasStatus");
    if (statusEl) {
      if (analysis.collisionCount > 0 || analysis.oobCount > 0) {
        statusEl.textContent = "Layout alert: " +
          (analysis.collisionCount > 0 ? analysis.collisionCount + " overlapping bench(es). " : "") +
          (analysis.oobCount > 0 ? analysis.oobCount + " bench(es) outside walls." : "");
        statusEl.style.color = "var(--ghd-danger-text)";
      } else {
        var aisleTxt = analysis.minAisleM !== null ? ("Min aisle clearance: " + fmtLen(analysis.minAisleM) + " · ") : "";
        statusEl.textContent = aisleTxt + items.length + " benches placed · Click to select, drag to move or resize.";
        statusEl.style.color = "";
      }
    }
    var utilEl = $("ghdUtilBadge");
    if (utilEl) {
      var utilPct = benchM && typeof benchM.efficiencyPct === "number"
        ? Math.min(100, Math.round(benchM.efficiencyPct))
        : Math.min(100, Math.round((items.reduce(function (sum, b) {
            return sum + Math.max(0, Number(b.lengthM || 0) * Number(b.widthM || 0));
          }, 0) / Math.max(0.1, Number(siteM.lengthM || 1) * Number(siteM.totalWidthM || 1))) * 100));
      var utilLabel = utilPct > 75 ? "Tight" : (utilPct >= 55 ? "Optimal" : "Spacious");
      utilEl.textContent = "Bench Area: " + utilPct + "% (" + utilLabel + ")";
      utilEl.style.background = utilPct > 75 ? "rgba(180,83,9,0.14)" : (utilPct >= 55 ? "rgba(21,128,61,0.14)" : "");
      utilEl.style.color = utilPct > 75 ? "#92400e" : (utilPct >= 55 ? "#166534" : "");
    }

    renderCropSummaryBar(items);
    renderBioIpmSummary();
    var mobBar = $("ghdMobileActionBar");
    if (mobBar) {
      mobBar.hidden = !(selectedBenchId || selectedEquipId);
      var mobLockBtn = $("mobLockBtn");
      if (mobLockBtn) {
        var selObj = selectedEquipId
          ? ensureEquipment().find(function (x) { return x.id === selectedEquipId; })
          : (selectedBenchId ? ensureBenchItems().find(function (x) { return x.id === selectedBenchId; }) : null);
        var isLocked = !!(selObj && selObj.locked);
        mobLockBtn.setAttribute("aria-pressed", isLocked ? "true" : "false");
        mobLockBtn.textContent = isLocked ? "Unlock" : "Lock";
      }
    }
    renderInspector(siteM, benchM);
    renderSelectionBar(siteM);
  }

  function renderSelectionBar(siteM) {
    var bar = $("ghdSelectionBar");
    if (!bar) return;
    var benches = ensureBenchItems();
    var eqList = ensureEquipment();
    var selEq = selectedEquipId ? eqList.find(function (x) { return x && x.id === selectedEquipId; }) : null;
    var selB = (!selEq && selectedBenchId) ? benches.find(function (x) { return x && x.id === selectedBenchId; }) : null;
    if (!selEq && !selB) {
      bar.className = "ghd-sel-bar is-empty";
      bar.innerHTML = '<span class="ghd-sel-hint">Click any bench or equipment on the floorplan for exact X/Y coordinates, alignment &amp; bench mounting</span>';
      return;
    }
    var isImp = state && state.units === "imperial";
    var uLbl = isImp ? "ft" : "m";
    var toDisp = function (m) { return isImp ? +(Number(m || 0) * 3.28084).toFixed(2) : +Number(m || 0).toFixed(2); };
    var fromDisp = function (v) { return isImp ? +(Number(v || 0) / 3.28084).toFixed(3) : +Number(v || 0).toFixed(3); };
    var maxX = Math.max(2, siteM ? siteM.lengthM : state.site.lengthM);
    var maxY = Math.max(2, siteM ? siteM.totalWidthM : state.site.widthM * state.site.bays);

    var title = selEq ? (selEq.label || selEq.type || "Equipment") : (selB.label || "Bench");
    var xVal = toDisp(selEq ? selEq.xM : selB.xM);
    var yVal = toDisp(selEq ? selEq.yM : selB.yM);

    var mountHtml = "";
    if (selEq) {
      var opts = '<option value="">Free on Floorplan</option>' + benches.map(function (b) {
        return '<option value="' + escapeHtml(b.id) + '"' + (selEq.parentBenchId === b.id ? " selected" : "") + '>Mount: ' + escapeHtml(b.label || b.id) + "</option>";
      }).join("");
      mountHtml =
        '<select id="ghdSelMountSelect" class="ghd-sel-select" aria-label="Mount equipment on bench">' + opts + "</select>" +
        (selEq.parentBenchId ? '<button type="button" class="ghd-btn ghd-btn-sm" id="ghdSelDetachBtn">Detach</button>' : "");
    }

    bar.className = "ghd-sel-bar is-active" + (selEq ? " is-equip" : "");
    bar.innerHTML =
      '<strong class="ghd-sel-name">' + escapeHtml(title) + "</strong>" +
      '<label class="ghd-sel-coord"><span>X</span><input type="number" step="0.05" id="ghdSelCoordX" value="' + xVal + '" aria-label="X coordinate (' + uLbl + ')"><span>' + uLbl + "</span></label>" +
      '<label class="ghd-sel-coord"><span>Y</span><input type="number" step="0.05" id="ghdSelCoordY" value="' + yVal + '" aria-label="Y coordinate (' + uLbl + ')"><span>' + uLbl + "</span></label>" +
      '<div class="ghd-sel-align" role="group" aria-label="Align selected item">' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghd-align="left" title="Align Left">L</button>' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghd-align="center-x" title="Center Horizontally">C</button>' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghd-align="right" title="Align Right">R</button>' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghd-align="top" title="Align Top">T</button>' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghd-align="center-y" title="Center Vertically">M</button>' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghd-align="bottom" title="Align Bottom">B</button>' +
      "</div>" +
      mountHtml;

    var xInp = $("ghdSelCoordX");
    var yInp = $("ghdSelCoordY");
    var applyCoords = function () {
      var nx = fromDisp(xInp ? xInp.value : xVal);
      var ny = fromDisp(yInp ? yInp.value : yVal);
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
      pushUndoSnapshot();
      if (selEq) {
        selEq.xM = Math.max(0.1, Math.min(maxX - 0.1, +nx.toFixed(2)));
        selEq.yM = Math.max(0.1, Math.min(maxY - 0.1, +ny.toFixed(2)));
        if (selEq.parentBenchId) {
          var pb = benches.find(function (b) { return b.id === selEq.parentBenchId; });
          if (pb) {
            selEq.relXM = +(selEq.xM - Number(pb.xM || 0)).toFixed(2);
            selEq.relYM = +(selEq.yM - Number(pb.yM || 0)).toFixed(2);
          }
        }
      } else if (selB) {
        selB.xM = Math.max(0, Math.min(maxX - Number(selB.lengthM || 1), +nx.toFixed(2)));
        selB.yM = Math.max(0, Math.min(maxY - Number(selB.widthM || 1), +ny.toFixed(2)));
        syncMountedEquipmentForBench(selB);
      }
      recalculateAll();
    };
    if (xInp) xInp.addEventListener("change", applyCoords);
    if (yInp) yInp.addEventListener("change", applyCoords);

    bar.querySelectorAll("[data-ghd-align]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var mode = btn.getAttribute("data-ghd-align");
        pushUndoSnapshot();
        if (selEq) {
          var pb = selEq.parentBenchId ? benches.find(function (b) { return b.id === selEq.parentBenchId; }) : null;
          var r = pb ? getBenchRect(pb) : { x: 0, y: 0, w: maxX, h: maxY };
          if (mode === "left") selEq.xM = +(r.x + 0.25).toFixed(2);
          else if (mode === "right") selEq.xM = +(r.x + r.w - 0.25).toFixed(2);
          else if (mode === "center-x") selEq.xM = +(r.x + r.w / 2).toFixed(2);
          else if (mode === "top") selEq.yM = +(r.y + 0.25).toFixed(2);
          else if (mode === "bottom") selEq.yM = +(r.y + r.h - 0.25).toFixed(2);
          else if (mode === "center-y") selEq.yM = +(r.y + r.h / 2).toFixed(2);
          if (pb) {
            selEq.relXM = +(selEq.xM - Number(pb.xM || 0)).toFixed(2);
            selEq.relYM = +(selEq.yM - Number(pb.yM || 0)).toFixed(2);
          }
        } else if (selB) {
          var br = getBenchRect(selB);
          if (mode === "left") selB.xM = 0;
          else if (mode === "right") selB.xM = +Math.max(0, maxX - br.w).toFixed(2);
          else if (mode === "center-x") selB.xM = +Math.max(0, (maxX - br.w) / 2).toFixed(2);
          else if (mode === "top") selB.yM = 0;
          else if (mode === "bottom") selB.yM = +Math.max(0, maxY - br.h).toFixed(2);
          else if (mode === "center-y") selB.yM = +Math.max(0, (maxY - br.h) / 2).toFixed(2);
          syncMountedEquipmentForBench(selB);
        }
        recalculateAll();
      });
    });

    var mountSel = $("ghdSelMountSelect");
    if (mountSel && selEq) {
      mountSel.addEventListener("change", function () {
        var bid = mountSel.value || "";
        pushUndoSnapshot();
        if (!bid) {
          delete selEq.parentBenchId;
          delete selEq.relXM;
          delete selEq.relYM;
          showToast("Equipment detached from bench.");
        } else {
          var pb = benches.find(function (b) { return b.id === bid; });
          if (pb) {
            var r = getBenchRect(pb);
            selEq.parentBenchId = pb.id;
            selEq.relXM = +(r.w / 2).toFixed(2);
            selEq.relYM = +(r.h / 2).toFixed(2);
            selEq.xM = +(r.x + selEq.relXM).toFixed(2);
            selEq.yM = +(r.y + selEq.relYM).toFixed(2);
            showToast("Mounted on " + (pb.label || "bench") + " (moves together).");
          }
        }
        recalculateAll();
      });
    }
    var detachBtn = $("ghdSelDetachBtn");
    if (detachBtn && selEq) {
      detachBtn.addEventListener("click", function () {
        pushUndoSnapshot();
        delete selEq.parentBenchId;
        delete selEq.relXM;
        delete selEq.relYM;
        showToast("Equipment detached from bench.");
        recalculateAll();
      });
    }
  }

  function renderPresetBar() {
    var host = $("ghdPresetChips");
    if (!host) return;
    host.innerHTML = STUDIO_PRESETS.map(function (p) {
      var cls = "ghd-preset-chip" + (activePresetId === p.id ? " is-active" : "");
      return '<button type="button" class="' + cls + '" data-preset-id="' + p.id + '" aria-pressed="' + (activePresetId === p.id ? "true" : "false") + '">' + escapeHtml(p.name) + "</button>";
    }).join("");
  }

  function applyStudioPreset(presetId) {
    var preset = STUDIO_PRESETS.find(function (p) { return p.id === presetId; });
    if (!preset) return;
    pushUndoSnapshot();
    activePresetId = preset.id;
    Object.assign(state.site, preset.site);
    Object.assign(state.benches, preset.benches);
    state.benches.items = [];
    if (preset.cropId) state.cropId = preset.cropId;
    selectedBenchId = null;
    canvasZoom = 1;
    canvasPanX = 0;
    canvasPanY = 0;
    syncInputsFromState();
    recalculateAll();
    renderPresetBar();
    showToast("Loaded template: " + preset.name);
  }

  function renderInspector(siteM, benchM) {
    var titleEl = $("ghdInspectorTitle");
    var badgeEl = $("ghdInspectorBadge");
    var bodyEl = $("ghdInspectorBody");
    if (!bodyEl) return;
    var items = ensureBenchItems(siteM);
    var eqList = ensureEquipment();
    var selEq = selectedEquipId ? eqList.find(function (x) { return x.id === selectedEquipId; }) : null;
    var sel = (!selEq && selectedBenchId) ? items.find(function (x) { return x.id === selectedBenchId; }) : null;

    if (selEq) {
      if (titleEl) titleEl.textContent = selEq.label;
      if (badgeEl) badgeEl.textContent = (selEq.locked ? "LOCKED · " : "") + selEq.type.toUpperCase();
      var specFields = "";
      var statTxt = "Pos: <strong>" + selEq.xM + "m, " + selEq.yM + "m</strong> · Rot: <strong>" + (selEq.rotationDeg || 0) + "°</strong>";
      if (selEq.type === "toplight") {
        var ppf = Math.round((selEq.watts || 650) * (selEq.efficacy || 2.9) * ((selEq.dimPct != null ? selEq.dimPct : 100) / 100));
        statTxt = "Output: <strong>" + ppf + " µmol/s</strong> · " + (selEq.spectrum || "Full Broad");
        specFields =
          '<div class="ghd-form-grid">' +
            '<label class="ghd-field"><span>Watts (W)</span><input type="number" class="ghd-input" data-eq-field="watts" min="20" max="2000" step="10" value="' + (selEq.watts || 650) + '"/></label>' +
            '<label class="ghd-field"><span>Efficacy (µmol/J)</span><input type="number" class="ghd-input" data-eq-field="efficacy" min="1" max="4.5" step="0.1" value="' + (selEq.efficacy || 2.9) + '"/></label>' +
            '<label class="ghd-field"><span>Height (m)</span><input type="number" class="ghd-input" data-eq-field="heightM" min="0.5" max="8" step="0.1" value="' + (selEq.heightM || 2.2) + '"/></label>' +
            '<label class="ghd-field"><span>Beam (°)</span><input type="number" class="ghd-input" data-eq-field="beamDeg" min="40" max="160" step="5" value="' + (selEq.beamDeg || 120) + '"/></label>' +
            '<label class="ghd-field"><span>Dim (%)</span><input type="number" class="ghd-input" data-eq-field="dimPct" min="0" max="100" step="5" value="' + (selEq.dimPct != null ? selEq.dimPct : 100) + '"/></label>' +
          '</div>';
      } else if (selEq.type === "interplant") {
        var totalW = Math.round((selEq.lengthM || 8) * (selEq.wattsPerM || 45));
        var totalPpf = Math.round(totalW * (selEq.efficacy || 3.1) * ((selEq.dimPct != null ? selEq.dimPct : 100) / 100));
        statTxt = "Interplant: <strong>" + totalW + " W</strong> · <strong>" + totalPpf + " µmol/s</strong> (" + (selEq.dualSided === false ? "1-Sided" : "Dual-Sided") + ")";
        specFields =
          '<div class="ghd-form-grid">' +
            '<label class="ghd-field"><span>Bar Length (m)</span><input type="number" class="ghd-input" data-eq-field="lengthM" min="1" max="60" step="0.5" value="' + (selEq.lengthM || 8) + '"/></label>' +
            '<label class="ghd-field"><span>Watts / m</span><input type="number" class="ghd-input" data-eq-field="wattsPerM" min="10" max="150" step="5" value="' + (selEq.wattsPerM || 45) + '"/></label>' +
            '<label class="ghd-field"><span>Efficacy (µmol/J)</span><input type="number" class="ghd-input" data-eq-field="efficacy" min="1.5" max="4.5" step="0.1" value="' + (selEq.efficacy || 3.1) + '"/></label>' +
            '<label class="ghd-field"><span>Canopy H (m)</span><input type="number" class="ghd-input" data-eq-field="canopyHeightM" min="0.2" max="4" step="0.1" value="' + (selEq.canopyHeightM || 1.1) + '"/></label>' +
            '<label class="ghd-field"><span>Dim (%)</span><input type="number" class="ghd-input" data-eq-field="dimPct" min="0" max="100" step="5" value="' + (selEq.dimPct != null ? selEq.dimPct : 100) + '"/></label>' +
            '<label class="ghd-field"><span>Output</span><button type="button" id="inspEqDualBtn" class="ghd-btn ghd-btn-sm" aria-pressed="' + (selEq.dualSided === false ? "false" : "true") + '">' + (selEq.dualSided === false ? "Single-Sided" : "Dual-Sided") + '</button></label>' +
          '</div>';
      } else if (selEq.type === "haf" || selEq.type === "exhaust") {
        specFields =
          '<div class="ghd-form-grid">' +
            '<label class="ghd-field"><span>Airflow (CFM)</span><input type="number" class="ghd-input" data-eq-field="cfm" min="200" max="40000" step="100" value="' + (selEq.cfm || 1800) + '"/></label>' +
            '<label class="ghd-field"><span>Throw (m)</span><input type="number" class="ghd-input" data-eq-field="throwM" min="2" max="40" step="1" value="' + (selEq.throwM || 12) + '"/></label>' +
          '</div>';
      } else if (selEq.type === "heater") {
        specFields =
          '<div class="ghd-form-grid">' +
            '<label class="ghd-field"><span>Output (kW)</span><input type="number" class="ghd-input" data-eq-field="kw" min="2" max="300" step="2" value="' + (selEq.kw || 30) + '"/></label>' +
            '<label class="ghd-field"><span>Throw (m)</span><input type="number" class="ghd-input" data-eq-field="throwM" min="3" max="40" step="1" value="' + (selEq.throwM || 14) + '"/></label>' +
          '</div>';
      }
      bodyEl.innerHTML =
        '<div class="ghd-inspector-stat">' + statTxt + '</div>' +
        '<label class="ghd-field"><span>Label</span><input type="text" id="inspEqLabel" class="ghd-input" value="' + escapeHtml(selEq.label) + '" maxlength="32"/></label>' +
        specFields +
        '<div class="ghd-inspector-actions">' +
          '<button type="button" id="inspEqRotBtn" class="ghd-btn ghd-btn-sm">Rotate 90°</button>' +
          '<button type="button" id="inspEqDupBtn" class="ghd-btn ghd-btn-sm">Duplicate</button>' +
          '<button type="button" id="inspEqDelBtn" class="ghd-btn ghd-btn-sm ghd-btn-ghost">Delete</button>' +
        '</div>' +
        '<button type="button" id="inspEqLockBtn" class="ghd-btn ghd-btn-sm" aria-pressed="' + (selEq.locked ? "true" : "false") + '">' + (selEq.locked ? "Unlock Position" : "Lock Position") + '</button>' +
        '<button type="button" id="inspEqApplyAllBtn" class="ghd-btn ghd-btn-sm" style="margin-top:2px;">Apply Specs to All ' + escapeHtml(selEq.type.toUpperCase()) + '</button>' +
        '<button type="button" id="inspEqBackBtn" class="ghd-btn ghd-btn-sm ghd-btn-ghost">← Back to Quick Setup</button>';
      bindInspectorEquipEvents(selEq);
      return;
    }

    if (sel) {
      if (titleEl) titleEl.textContent = sel.label;
      if (badgeEl) badgeEl.textContent = sel.stage || "Vegetative";
      var units = computeUnitsForBench(sel);
      var areaM2 = sel.lengthM * sel.widthM;
      var curCrop = sel.cropId || state.cropId || "tomato";
      var curStage = sel.stage || "Vegetative";
      var cropOptsHtml = getAllCropOptions().map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '"' + (c.id === curCrop ? " selected" : "") + '>' + escapeHtml(c.name) + '</option>';
      }).join("");
      var stages = ["Propagation", "Vegetative", "Flowering", "Finishing"];
      bodyEl.innerHTML =
        '<div class="ghd-inspector-stat">' +
          '<strong>' + units.toLocaleString() + ' containers</strong> (' + fmtArea(areaM2) + ') · <strong>' + escapeHtml(getBenchCropName(sel)) + '</strong>' +
        '</div>' +
        '<label class="ghd-field"><span>Bench Label</span><input type="text" id="inspBenchLabel" class="ghd-input" value="' + escapeHtml(sel.label) + '" maxlength="32"/></label>' +
        '<label class="ghd-field"><span>Assigned Crop</span><select id="inspBenchCrop" class="ghd-select">' + cropOptsHtml + '</select></label>' +
        '<div class="ghd-stepper-row"><span class="ghd-stepper-label">Stage</span>' +
          '<div class="ghd-seg-group">' +
            stages.map(function (st) {
              return '<button type="button" class="ghd-seg-btn" data-set-stage="' + st + '" aria-pressed="' + (curStage === st ? "true" : "false") + '">' + st.slice(0, 4) + '</button>';
            }).join("") +
          '</div>' +
        '</div>' +
        '<div class="ghd-form-grid">' +
          '<label class="ghd-field"><span>Length (m)</span><input type="number" id="inspBenchL" class="ghd-input" min="0.5" max="150" step="0.25" value="' + sel.lengthM + '"/></label>' +
          '<label class="ghd-field"><span>Width (m)</span><input type="number" id="inspBenchW" class="ghd-input" min="0.4" max="20" step="0.1" value="' + sel.widthM + '"/></label>' +
          '<label class="ghd-field"><span>Pos X (m)</span><input type="number" id="inspBenchX" class="ghd-input" step="0.25" value="' + sel.xM + '"/></label>' +
          '<label class="ghd-field"><span>Pos Y (m)</span><input type="number" id="inspBenchY" class="ghd-input" step="0.25" value="' + sel.yM + '"/></label>' +
        '</div>' +
        '<div class="ghd-inspector-actions">' +
          '<button type="button" id="inspBenchLockBtn" class="ghd-btn ghd-btn-sm" aria-pressed="' + (sel.locked ? "true" : "false") + '">' + (sel.locked ? "Unlock Table" : "Lock Table") + '</button>' +
          '<button type="button" id="inspRotateBtn" class="ghd-btn ghd-btn-sm">Rotate 90°</button>' +
          '<button type="button" id="inspDupBtn" class="ghd-btn ghd-btn-sm">Duplicate</button>' +
          '<button type="button" id="inspDelBtn" class="ghd-btn ghd-btn-sm ghd-btn-ghost">Delete</button>' +
        '</div>' +
        '<button type="button" id="inspApplyCropAllBtn" class="ghd-btn ghd-btn-sm">Apply Crop &amp; Stage to All Benches</button>' +
        '<button type="button" id="inspDeselectBtn" class="ghd-btn ghd-btn-sm ghd-btn-ghost">← Back to Quick Setup</button>';
      bindInspectorBenchEvents(sel);
    } else {
      if (titleEl) titleEl.textContent = "Quick Setup";
      if (badgeEl) badgeEl.textContent = fmtArea(siteM.footprintM2);
      var isPcGlazing = state.site.glazingId === "polycarbonate" || state.site.glazingId === "twinwall-pc" || state.site.glazingId.indexOf("-pc") !== -1;
      var activePcId = (state.site.glazingId === "polycarbonate" || state.site.glazingId === "twinwall-pc") ? "twinwall-pc-8mm" : state.site.glazingId;
      var glazingPills = [
        { id: "double-poly", label: "2× Poly", active: state.site.glazingId === "double-poly" },
        { id: isPcGlazing ? activePcId : "twinwall-pc-8mm", label: "Polycarb", active: isPcGlazing },
        { id: "glass-venlo", label: "Glass", active: state.site.glazingId === "glass-venlo" || state.site.glazingId === "tempered-glass" }
      ];
      var pcThicknessPills = [
        { id: "twinwall-pc-4mm", label: "4mm" },
        { id: "twinwall-pc-6mm", label: "6mm" },
        { id: "twinwall-pc-8mm", label: "8mm" },
        { id: "twinwall-pc-10mm", label: "10mm" },
        { id: "triplewall-pc-16mm", label: "16mm" }
      ];
      var benchPills = [
        { id: "rolling-ebb-flow", label: "Rolling" },
        { id: "fixed-wire-mesh", label: "Fixed" },
        { id: "high-wire-gutter", label: "Gutter" }
      ];
      bodyEl.innerHTML =
        '<div class="ghd-inspector-stat">' +
          '<strong>' + items.length + ' benches</strong> · <strong>' + benchM.efficiencyPct.toFixed(0) + '%</strong> floor · <strong>' + benchM.totalUnits.toLocaleString() + '</strong> units' +
        '</div>' +
        '<div class="ghd-stepper-row"><span class="ghd-stepper-label">Bays</span>' +
          '<div class="ghd-seg-group">' +
            [1, 2, 3, 4].map(function (n) {
              return '<button type="button" class="ghd-seg-btn" data-set-bays="' + n + '" aria-pressed="' + (state.site.bays === n ? "true" : "false") + '">' + n + '</button>';
            }).join("") +
          '</div>' +
        '</div>' +
        '<div class="ghd-stepper-row"><span class="ghd-stepper-label">Bay Width (m)</span>' +
          '<div class="ghd-stepper"><button type="button" data-step="widthM" data-delta="-0.5" aria-label="Decrease width">−</button><input type="number" id="inspWidthM" aria-label="Greenhouse width in meters" min="2" max="50" step="0.1" value="' + state.site.widthM + '"/><button type="button" data-step="widthM" data-delta="0.5" aria-label="Increase width">+</button></div>' +
        '</div>' +
        '<div class="ghd-stepper-row"><span class="ghd-stepper-label">Length (m)</span>' +
          '<div class="ghd-stepper"><button type="button" data-step="lengthM" data-delta="-1" aria-label="Decrease length">−</button><input type="number" id="inspLengthM" aria-label="Greenhouse length in meters" min="3" max="150" step="0.5" value="' + state.site.lengthM + '"/><button type="button" data-step="lengthM" data-delta="1" aria-label="Increase length">+</button></div>' +
        '</div>' +
        '<div class="ghd-stepper-row"><span class="ghd-stepper-label">Aisle (m)</span>' +
          '<div class="ghd-stepper"><button type="button" data-step="aisleM" data-delta="-0.1" aria-label="Decrease aisle width">−</button><input type="number" id="inspAisleM" aria-label="Aisle width in meters" min="0.4" max="3" step="0.1" value="' + state.benches.aisleM + '"/><button type="button" data-step="aisleM" data-delta="0.1" aria-label="Increase aisle width">+</button></div>' +
        '</div>' +
        '<div class="ghd-stepper-row"><span class="ghd-stepper-label">Glazing</span>' +
          '<div class="ghd-seg-group">' +
            glazingPills.map(function (g) {
              return '<button type="button" class="ghd-seg-btn" data-set-glazing="' + g.id + '" aria-pressed="' + (g.active ? "true" : "false") + '">' + g.label + '</button>';
            }).join("") +
          '</div>' +
        '</div>' +
        (isPcGlazing ?
          '<div class="ghd-stepper-row"><span class="ghd-stepper-label">PC Gauge</span>' +
            '<div class="ghd-seg-group">' +
              pcThicknessPills.map(function (p) {
                return '<button type="button" class="ghd-seg-btn" data-set-glazing="' + p.id + '" aria-pressed="' + (activePcId === p.id ? "true" : "false") + '">' + p.label + '</button>';
              }).join("") +
            '</div>' +
          '</div>' : '') +
        '<div class="ghd-stepper-row"><span class="ghd-stepper-label">Benches</span>' +
          '<div class="ghd-seg-group">' +
            benchPills.map(function (bp) {
              return '<button type="button" class="ghd-seg-btn" data-set-btype="' + bp.id + '" aria-pressed="' + (state.benches.typeId === bp.id ? "true" : "false") + '">' + bp.label + '</button>';
            }).join("") +
          '</div>' +
        '</div>';
      bindInspectorStructureEvents();
    }
  }

  function renderLiveGauges(siteM, benchM, lightM, climM) {
    var crop = getActiveCrop();
    // VPD gauge (0..2.5 kPa)
    var vpd = (climM && Number.isFinite(climM.vpd)) ? climM.vpd : 0;
    var vpdPct = Math.max(4, Math.min(100, (vpd / 2.2) * 100));
    var vpdStatus = (vpd >= 0.6 && vpd <= 1.3) ? "" : ((vpd >= 0.4 && vpd <= 1.6) ? "is-warn" : "is-danger");
    var vpdBar = $("gaugeVpdBar");
    var vpdDot = $("gaugeVpdDot");
    var vpdVal = $("gaugeVpdVal");
    if (vpdBar) { vpdBar.style.width = vpdPct.toFixed(0) + "%"; vpdBar.className = "ghd-gauge-fill " + vpdStatus; }
    if (vpdDot) vpdDot.className = "ghd-status-dot " + vpdStatus;
    if (vpdVal) vpdVal.textContent = vpd.toFixed(2) + " kPa";

    // DLI gauge vs crop target
    var dli = lightM ? lightM.totalDli : 0;
    var dliTarget = (crop && crop.dliTarget) ? crop.dliTarget : 18;
    var dliPct = Math.max(4, Math.min(100, (dli / dliTarget) * 100));
    var dliStatus = dli >= dliTarget * 0.9 ? "" : (dli >= dliTarget * 0.65 ? "is-warn" : "is-danger");
    var dliBar = $("gaugeDliBar");
    var dliDot = $("gaugeDliDot");
    var dliVal = $("gaugeDliVal");
    if (dliBar) { dliBar.style.width = dliPct.toFixed(0) + "%"; dliBar.className = "ghd-gauge-fill " + dliStatus; }
    if (dliDot) dliDot.className = "ghd-status-dot " + dliStatus;
    if (dliVal) dliVal.textContent = dli.toFixed(1) + "/" + dliTarget;

    // EC gauge (0..5.0 mS/cm) & drain salt-buildup health
    var f = state.fertigation || {};
    var dripEc = Number(f.dripEc || 0);
    var drainEc = Number(f.drainEc || 0);
    var ecDelta = drainEc - dripEc;
    var ecPct = Math.max(4, Math.min(100, (dripEc / 4.5) * 100));
    var ecStatus = (ecDelta > 1.2 || (f.overdrainPct || 0) < 12) ? "is-danger" : ((ecDelta > 0.8 || (f.overdrainPct || 0) < 18) ? "is-warn" : "");
    var ecBar = $("gaugeEcBar");
    var ecDot = $("gaugeEcDot");
    var ecVal = $("gaugeEcVal");
    if (ecBar) { ecBar.style.width = ecPct.toFixed(0) + "%"; ecBar.className = "ghd-gauge-fill " + ecStatus; }
    if (ecDot) ecDot.className = "ghd-status-dot " + ecStatus;
    if (ecVal) ecVal.textContent = dripEc.toFixed(1) + " mS";

    // Floor efficiency gauge
    var eff = benchM ? benchM.efficiencyPct : 0;
    var effBar = $("gaugeEffBar");
    var effVal = $("gaugeEffVal");
    if (effBar) effBar.style.width = Math.max(4, Math.min(100, eff)).toFixed(0) + "%";
    if (effVal) effVal.textContent = eff.toFixed(0) + "%";
  }

  function bindInspectorEquipEvents(selEq) {
    var body = $("ghdInspectorBody");
    var lbl = $("inspEqLabel");
    if (lbl) lbl.addEventListener("input", function () { selEq.label = this.value || selEq.type; recalculateAll(); });
    if (body) {
      body.querySelectorAll("[data-eq-field]").forEach(function (inp) {
        inp.addEventListener("change", function () {
          pushUndoSnapshot();
          var f = this.getAttribute("data-eq-field");
          selEq[f] = Number(this.value) || 0;
          recalculateAll();
        });
      });
    }
    var dualBtn = $("inspEqDualBtn");
    if (dualBtn) dualBtn.addEventListener("click", function () {
      pushUndoSnapshot();
      selEq.dualSided = (selEq.dualSided === false);
      recalculateAll();
    });
    var rotBtn = $("inspEqRotBtn");
    if (rotBtn) rotBtn.addEventListener("click", function () {
      pushUndoSnapshot();
      selEq.rotationDeg = ((selEq.rotationDeg || 0) + 90) % 360;
      recalculateAll();
    });
    var dupBtn = $("inspEqDupBtn");
    if (dupBtn) dupBtn.addEventListener("click", function () {
      pushUndoSnapshot();
      var copy = deepClone(selEq);
      copy.id = "eq-" + selEq.type + "-" + Date.now().toString(36).slice(-4);
      copy.label = selEq.label + " Copy";
      copy.xM = snapVal(selEq.xM + 1.0);
      copy.yM = snapVal(selEq.yM + 1.0);
      ensureEquipment().push(copy);
      selectedEquipId = copy.id;
      recalculateAll();
    });
    var delBtn = $("inspEqDelBtn");
    if (delBtn) delBtn.addEventListener("click", function () {
      pushUndoSnapshot();
      var list = ensureEquipment();
      var idx = list.findIndex(function (x) { return x.id === selEq.id; });
      if (idx !== -1) list.splice(idx, 1);
      selectedEquipId = null;
      recalculateAll();
    });
    var lockEqBtn = $("inspEqLockBtn");
    if (lockEqBtn) lockEqBtn.addEventListener("click", function () {
      selEq.locked = !selEq.locked;
      recalculateAll();
      showToast(selEq.locked ? "Locked " + selEq.label + " in place." : "Unlocked " + selEq.label + ".");
    });
    var applyBtn = $("inspEqApplyAllBtn");
    if (applyBtn) applyBtn.addEventListener("click", function () {
      pushUndoSnapshot();
      var skip = { id: 1, label: 1, xM: 1, yM: 1, rotationDeg: 1, type: 1 };
      ensureEquipment().forEach(function (other) {
        if (other.type === selEq.type && other.id !== selEq.id) {
          Object.keys(selEq).forEach(function (k) {
            if (!skip[k]) other[k] = selEq[k];
          });
        }
      });
      recalculateAll();
      showToast("Applied specs to all " + selEq.type + " units.");
    });
    var backBtn = $("inspEqBackBtn");
    if (backBtn) backBtn.addEventListener("click", function () { selectedEquipId = null; recalculateAll(); });
  }

  function bindInspectorBenchEvents(sel) {
    var body = $("ghdInspectorBody");
    var lbl = $("inspBenchLabel");
    if (lbl) lbl.addEventListener("input", function () { sel.label = this.value || "Bench"; recalculateAll(); });
    var cropSel = $("inspBenchCrop");
    if (cropSel) cropSel.addEventListener("change", function () { pushUndoSnapshot(); sel.cropId = this.value; recalculateAll(); });
    if (body) {
      body.querySelectorAll("[data-set-stage]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          pushUndoSnapshot();
          sel.stage = this.getAttribute("data-set-stage");
          recalculateAll();
        });
      });
    }
    var applyAll = $("inspApplyCropAllBtn");
    if (applyAll) applyAll.addEventListener("click", function () {
      pushUndoSnapshot();
      ensureBenchItems().forEach(function (b) {
        b.cropId = sel.cropId || state.cropId;
        b.stage = sel.stage || "Vegetative";
      });
      recalculateAll();
      showToast("Applied crop & stage to all benches.");
    });
    var inL = $("inspBenchL");
    if (inL) inL.addEventListener("change", function () { pushUndoSnapshot(); sel.lengthM = Math.max(0.5, Number(this.value) || 1); recalculateAll(); });
    var inW = $("inspBenchW");
    if (inW) inW.addEventListener("change", function () { pushUndoSnapshot(); sel.widthM = Math.max(0.4, Number(this.value) || 0.6); recalculateAll(); });
    var inX = $("inspBenchX");
    if (inX) inX.addEventListener("change", function () { pushUndoSnapshot(); sel.xM = Number(this.value) || 0; recalculateAll(); });
    var inY = $("inspBenchY");
    if (inY) inY.addEventListener("change", function () { pushUndoSnapshot(); sel.yM = Number(this.value) || 0; recalculateAll(); });
    var lockBenchBtn = $("inspBenchLockBtn");
    if (lockBenchBtn) lockBenchBtn.addEventListener("click", function () {
      sel.locked = !sel.locked;
      recalculateAll();
      showToast(sel.locked ? ("Locked " + sel.label + " in place.") : ("Unlocked " + sel.label + "."));
    });
    var rotBtn = $("inspRotateBtn");
    if (rotBtn) rotBtn.addEventListener("click", function () { rotateSelectedBench(); });
    var dupBtn = $("inspDupBtn");
    if (dupBtn) dupBtn.addEventListener("click", function () { duplicateSelectedBench(); });
    var delBtn = $("inspDelBtn");
    if (delBtn) delBtn.addEventListener("click", function () { deleteSelectedBench(); });
    var backBtn = $("inspDeselectBtn");
    if (backBtn) backBtn.addEventListener("click", function () { selectedBenchId = null; recalculateAll(); });
  }

  function bindInspectorStructureEvents() {
    var body = $("ghdInspectorBody");
    if (!body) return;
    body.querySelectorAll("[data-set-bays]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        pushUndoSnapshot();
        state.site.bays = Number(this.getAttribute("data-set-bays")) || 1;
        syncInputsFromState();
        recalculateAll();
      });
    });
    body.querySelectorAll("[data-set-glazing]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        pushUndoSnapshot();
        state.site.glazingId = this.getAttribute("data-set-glazing");
        syncInputsFromState();
        recalculateAll();
      });
    });
    body.querySelectorAll("[data-set-btype]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        pushUndoSnapshot();
        state.benches.typeId = this.getAttribute("data-set-btype");
        syncInputsFromState();
        recalculateAll();
      });
    });
    body.querySelectorAll("[data-step]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        pushUndoSnapshot();
        var key = this.getAttribute("data-step");
        var delta = Number(this.getAttribute("data-delta")) || 0;
        if (key === "widthM") state.site.widthM = Math.max(2, +(state.site.widthM + delta).toFixed(1));
        if (key === "lengthM") state.site.lengthM = Math.max(3, +(state.site.lengthM + delta).toFixed(1));
        if (key === "aisleM") state.benches.aisleM = Math.max(0.4, +(state.benches.aisleM + delta).toFixed(1));
        syncInputsFromState();
        recalculateAll();
      });
    });
    var wEl = $("inspWidthM");
    if (wEl) wEl.addEventListener("change", function () {
      pushUndoSnapshot();
      state.site.widthM = Math.max(2, Number(this.value) || 3);
      syncInputsFromState();
      recalculateAll();
    });
    var lEl = $("inspLengthM");
    if (lEl) lEl.addEventListener("change", function () {
      pushUndoSnapshot();
      state.site.lengthM = Math.max(3, Number(this.value) || 5);
      syncInputsFromState();
      recalculateAll();
    });
    var aEl = $("inspAisleM");
    if (aEl) aEl.addEventListener("change", function () {
      pushUndoSnapshot();
      state.benches.aisleM = Math.max(0.4, Number(this.value) || 0.6);
      syncInputsFromState();
      recalculateAll();
    });
  }

  function addNewBench() {
    pushUndoSnapshot();
    var items = ensureBenchItems();
    var nextNum = items.length + 1;
    var id = "bench-" + Date.now().toString(36).slice(-4) + "-" + nextNum;
    var w = Math.min(state.benches.widthM || 1.8, Math.max(0.6, state.site.widthM * state.site.bays - 0.6));
    var l = Math.min(state.benches.lengthM || 6, Math.max(1, state.site.lengthM - 1));
    var newItem = {
      id: id,
      label: "Bench " + nextNum,
      xM: snapVal(0.5 + (items.length % 4) * 0.4),
      yM: snapVal(0.5 + (items.length % 4) * 0.4),
      lengthM: +l.toFixed(2),
      widthM: +w.toFixed(2),
      rotationDeg: 0
    };
    items.push(newItem);
    state.benches.count = items.length;
    selectedBenchId = id;
    syncInputsFromState();
    recalculateAll();
    showToast("Added " + newItem.label);
  }

  function rotateSelectedBench() {
    if (!selectedBenchId) return;
    var items = ensureBenchItems();
    var sel = items.find(function (x) { return x.id === selectedBenchId; });
    if (!sel) return;
    pushUndoSnapshot();
    sel.rotationDeg = ((sel.rotationDeg || 0) + 90) % 180;
    recalculateAll();
  }

  function duplicateSelectedBench() {
    if (!selectedBenchId) return;
    var items = ensureBenchItems();
    var sel = items.find(function (x) { return x.id === selectedBenchId; });
    if (!sel) return;
    pushUndoSnapshot();
    var copy = deepClone(sel);
    copy.id = "bench-" + Date.now().toString(36).slice(-4);
    copy.label = sel.label + " Copy";
    copy.xM = snapVal(sel.xM + 0.5);
    copy.yM = snapVal(sel.yM + 0.5);
    items.push(copy);
    state.benches.count = items.length;
    selectedBenchId = copy.id;
    syncInputsFromState();
    recalculateAll();
    showToast("Duplicated bench.");
  }

  function deleteSelectedBench() {
    if (!selectedBenchId) return;
    var items = ensureBenchItems();
    var idx = items.findIndex(function (x) { return x.id === selectedBenchId; });
    if (idx === -1) return;
    pushUndoSnapshot();
    items.splice(idx, 1);
    state.benches.count = items.length;
    selectedBenchId = null;
    syncInputsFromState();
    recalculateAll();
    showToast("Removed bench.");
  }

  function clientToSvgPoint(svg, clientX, clientY) {
    var pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    var ctm = svg.getScreenCTM();
    return ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 };
  }

  function bindStudioEvents() {
    renderPresetBar();

    var presetHost = $("ghdPresetChips");
    if (presetHost) {
      presetHost.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-preset-id]");
        if (btn) applyStudioPreset(btn.getAttribute("data-preset-id"));
      });
    }

    var addBtn = $("studioAddBenchBtn");
    if (addBtn) addBtn.addEventListener("click", addNewBench);

    var autoFitBtn = $("studioAutoFitBtn");
    if (autoFitBtn) {
      autoFitBtn.addEventListener("click", function () {
        pushUndoSnapshot();
        var totalW = state.site.widthM * state.site.bays;
        var step = state.benches.widthM + state.benches.aisleM;
        state.benches.count = Math.max(1, Math.floor((totalW - 0.6) / step));
        state.benches.lengthM = Math.max(2, +(state.site.lengthM - 2.5).toFixed(1));
        state.benches.items = [];
        selectedBenchId = null;
        syncInputsFromState();
        recalculateAll();
        showToast("Auto-fitted " + state.benches.count + " benches.");
      });
    }

    var snapBtn = $("studioSnapBtn");
    if (snapBtn) {
      snapBtn.addEventListener("click", function () {
        gridSnapMode = gridSnapMode === "standard" ? "fine" : (gridSnapMode === "fine" ? "off" : "standard");
        snapEnabled = gridSnapMode !== "off";
        snapBtn.setAttribute("aria-pressed", snapEnabled ? "true" : "false");
        var span = snapBtn.querySelector("span");
        if (span) span.textContent = gridSnapMode === "standard" ? "Grid: 0.25m" : (gridSnapMode === "fine" ? "Grid: 0.05m" : "Grid: Off");
        showToast(gridSnapMode === "standard" ? "Grid snap: 0.25 m." : (gridSnapMode === "fine" ? "Grid snap: Fine (0.05 m)." : "Grid snap disabled."));
      });
    }

    var alignBtn = $("studioAlignSnapBtn");
    if (alignBtn) {
      alignBtn.addEventListener("click", function () {
        alignSnapEnabled = !alignSnapEnabled;
        alignBtn.setAttribute("aria-pressed", alignSnapEnabled ? "true" : "false");
        showToast(alignSnapEnabled ? "Smart Align enabled (hold Alt to bypass)." : "Smart Align disabled.");
      });
    }

    var measBtn = $("studioMeasureToggleBtn");
    if (measBtn) {
      measBtn.addEventListener("click", function () {
        showMeasurements = !showMeasurements;
        measBtn.setAttribute("aria-pressed", showMeasurements ? "true" : "false");
        recalculateAll();
      });
    }

    var undoBtn = $("studioUndoBtn");
    if (undoBtn) undoBtn.addEventListener("click", undoStudio);
    var redoBtn = $("studioRedoBtn");
    if (redoBtn) redoBtn.addEventListener("click", redoStudio);

    var zoomInBtn = $("studioZoomInBtn");
    if (zoomInBtn) zoomInBtn.addEventListener("click", function () { canvasZoom = Math.min(3, +(canvasZoom + 0.25).toFixed(2)); recalculateAll(); });
    var zoomOutBtn = $("studioZoomOutBtn");
    if (zoomOutBtn) zoomOutBtn.addEventListener("click", function () { canvasZoom = Math.max(0.6, +(canvasZoom - 0.25).toFixed(2)); recalculateAll(); });
    var zoomResetBtn = $("studioZoomResetBtn");
    if (zoomResetBtn) zoomResetBtn.addEventListener("click", function () { canvasZoom = 1; canvasPanX = 0; canvasPanY = 0; recalculateAll(); });

    // Print Blueprint button
    var printBtn = $("ghdPrintBlueprintBtn");
    if (printBtn) printBtn.addEventListener("click", function () { window.print(); });

    // Mobile Floating Quick-Action Bar
    var mobLock = $("mobLockBtn");
    if (mobLock) mobLock.addEventListener("click", function () {
      if (selectedEquipId) {
        var eq = ensureEquipment().find(function (x) { return x.id === selectedEquipId; });
        if (eq) {
          eq.locked = !eq.locked;
          recalculateAll();
          showToast(eq.locked ? ("Locked " + eq.label + " in place.") : ("Unlocked " + eq.label + "."));
        }
      } else if (selectedBenchId) {
        var b = ensureBenchItems().find(function (x) { return x.id === selectedBenchId; });
        if (b) {
          b.locked = !b.locked;
          recalculateAll();
          showToast(b.locked ? ("Locked " + b.label + " in place.") : ("Unlocked " + b.label + "."));
        }
      }
    });
    var mobRot = $("mobRotBtn");
    if (mobRot) mobRot.addEventListener("click", function () {
      if (selectedEquipId) {
        var eq = ensureEquipment().find(function (x) { return x.id === selectedEquipId; });
        if (eq) { pushUndoSnapshot(); eq.rotationDeg = ((eq.rotationDeg || 0) + 90) % 360; recalculateAll(); }
      } else { rotateSelectedBench(); }
    });
    var mobDup = $("mobDupBtn");
    if (mobDup) mobDup.addEventListener("click", function () {
      if (selectedEquipId) {
        var eq = ensureEquipment().find(function (x) { return x.id === selectedEquipId; });
        if (eq) {
          pushUndoSnapshot();
          var cp = deepClone(eq);
          cp.id = "eq-" + eq.type + "-" + Date.now().toString(36).slice(-4);
          cp.xM = snapVal(eq.xM + 1); cp.yM = snapVal(eq.yM + 1);
          ensureEquipment().push(cp); selectedEquipId = cp.id; recalculateAll();
        }
      } else { duplicateSelectedBench(); }
    });
    var mobDel = $("mobDelBtn");
    if (mobDel) mobDel.addEventListener("click", function () {
      if (selectedEquipId) {
        pushUndoSnapshot();
        var list = ensureEquipment();
        var idx = list.findIndex(function (x) { return x.id === selectedEquipId; });
        if (idx !== -1) list.splice(idx, 1);
        selectedEquipId = null; recalculateAll();
      } else { deleteSelectedBench(); }
    });
    var mobDone = $("mobDoneBtn");
    if (mobDone) mobDone.addEventListener("click", function () {
      selectedBenchId = null; selectedEquipId = null; recalculateAll();
    });

    // Two-finger pinch-to-zoom on touch screens
    var svgPinch = $("ghdFloorplanSvg");
    if (svgPinch) {
      var pinchStartDist = 0;
      var pinchStartZoom = 1;
      svgPinch.addEventListener("touchstart", function (e) {
        if (e.touches && e.touches.length === 2) {
          var dx = e.touches[0].clientX - e.touches[1].clientX;
          var dy = e.touches[0].clientY - e.touches[1].clientY;
          pinchStartDist = Math.hypot(dx, dy);
          pinchStartZoom = canvasZoom;
        }
      }, { passive: true });
      svgPinch.addEventListener("touchmove", function (e) {
        if (e.touches && e.touches.length === 2 && pinchStartDist > 10) {
          var dx = e.touches[0].clientX - e.touches[1].clientX;
          var dy = e.touches[0].clientY - e.touches[1].clientY;
          var dist = Math.hypot(dx, dy);
          canvasZoom = Math.max(0.6, Math.min(3, +(pinchStartZoom * (dist / pinchStartDist)).toFixed(2)));
          recalculateAll();
        }
      }, { passive: true });
    }

    // Lock Map Position toggle
    var lockBtn = $("studioLockBtn");
    if (lockBtn) {
      lockBtn.addEventListener("click", function () {
        canvasLocked = !canvasLocked;
        lockBtn.setAttribute("aria-pressed", canvasLocked ? "true" : "false");
        showToast(canvasLocked ? "Map locked — click selects without dragging." : "Map unlocked — drag to move/resize.");
      });
    }

    // Bio-IPM Dynamic Simulator Bar
    populateBioIpmSelects(typeof liveBios !== "undefined" ? liveBios : []);
    var pestSel = $("bioPestSelect");
    var predSel = $("bioPredSelect");
    var dropPestBtn = $("bioDropPestBtn");
    var dropPredBtn = $("bioDropPredBtn");
    var bioToolBanner = $("ghdBioToolBanner");
    var bioToolText = $("ghdBioToolText");
    var bioToolDoneBtn = $("ghdBioToolDoneBtn");
    var canvasStageEl = $("ghdCanvasStage");

    function syncBioToolUi() {
      var isPest = !!(bioTool && bioTool.indexOf("pest:") === 0);
      var isPred = !!(bioTool && bioTool.indexOf("pred:") === 0);
      if (dropPestBtn) dropPestBtn.setAttribute("aria-pressed", isPest ? "true" : "false");
      if (dropPredBtn) dropPredBtn.setAttribute("aria-pressed", isPred ? "true" : "false");
      if (bioToolBanner) {
        bioToolBanner.hidden = !bioTool;
        bioToolBanner.classList.toggle("is-pred", isPred);
      }
      if (bioToolText && bioTool) {
        bioToolText.textContent = isPest
          ? "Drop Pest active — click any bench to place hotspot."
          : "Release Bio active — click any bench to release beneficials.";
      }
      if (canvasStageEl) {
        canvasStageEl.classList.toggle("is-bio-drop-active", !!bioTool);
        canvasStageEl.classList.toggle("is-pred", isPred);
      }
    }

    function clearBioTool() {
      if (!bioTool) return;
      bioTool = null;
      syncBioToolUi();
    }

    if (bioToolDoneBtn) {
      bioToolDoneBtn.addEventListener("click", clearBioTool);
    }

    if (pestSel) {
      pestSel.addEventListener("change", function () {
        refreshBioPredSelect(this.value);
        if (bioTool && bioTool.indexOf("pest:") === 0) {
          bioTool = "pest:" + this.value;
          syncBioToolUi();
        }
      });
    }
    if (predSel) {
      predSel.addEventListener("change", function () {
        if (bioTool && bioTool.indexOf("pred:") === 0) {
          bioTool = "pred:" + this.value;
          syncBioToolUi();
        }
      });
    }
    if (dropPestBtn) {
      dropPestBtn.addEventListener("click", function () {
        var val = (pestSel && pestSel.value) || "mites";
        var target = "pest:" + val;
        bioTool = (bioTool === target) ? null : target;
        syncBioToolUi();
        if (bioTool) showToast("Click any bench to drop pest hotspot (Esc to exit).");
      });
    }
    if (dropPredBtn) {
      dropPredBtn.addEventListener("click", function () {
        var val = (predSel && predSel.value) || "persimilis";
        var target = "pred:" + val;
        bioTool = (bioTool === target) ? null : target;
        syncBioToolUi();
        if (bioTool) showToast("Click any bench to release biocontrol (Esc to exit).");
      });
    }
    var bioAutoBtn = $("bioAutoDeployBtn");
    if (bioAutoBtn) bioAutoBtn.addEventListener("click", autoDeployBeneficials);
    var bioStepBtn = $("bioStepBtn");
    if (bioStepBtn) bioStepBtn.addEventListener("click", stepBioSimWeek);
    var bioPlayBtn = $("bioPlayBtn");
    if (bioPlayBtn) {
      bioPlayBtn.addEventListener("click", function () {
        if (bioTimer) {
          clearInterval(bioTimer);
          bioTimer = null;
          bioPlayBtn.setAttribute("aria-pressed", "false");
          bioPlayBtn.textContent = "Play 8w";
          return;
        }
        if (bioWeek >= 8) bioWeek = 0;
        bioPlayBtn.setAttribute("aria-pressed", "true");
        bioPlayBtn.textContent = "Pause";
        stepBioSimWeek();
        bioTimer = setInterval(stepBioSimWeek, 900);
      });
    }
    var bioResetBtn = $("bioResetBtn");
    if (bioResetBtn) {
      bioResetBtn.addEventListener("click", function () {
        if (bioTimer) { clearInterval(bioTimer); bioTimer = null; }
        if (bioPlayBtn) { bioPlayBtn.setAttribute("aria-pressed", "false"); bioPlayBtn.textContent = "Play 8w"; }
        state.bioIpm = { pests: {}, preds: {} };
        bioWeek = 0;
        bioHistory = [];
        clearBioTool();
        recalculateAll();
        showToast("Cleared Bio-IPM simulation.");
      });
    }

    // Equipment Palette Bar
    var equipBar = $("ghdEquipBar");
    if (equipBar) {
      equipBar.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-add-equip]");
        if (btn) {
          clearBioTool();
          addEquipmentItem(btn.getAttribute("data-add-equip"));
          return;
        }
        if (e.target.closest("#autoGridLedBtn")) {
          clearBioTool();
          autoGridToplightLeds();
          return;
        }
        if (e.target.closest("#autoInterplantBtn")) {
          clearBioTool();
          autoPlaceInterplantLeds();
          return;
        }
        if (e.target.closest("#autoHafLoopBtn")) {
          clearBioTool();
          autoPlaceHafLoop();
          return;
        }
        if (e.target.closest("#autoVentPadBtn")) {
          clearBioTool();
          autoPlaceVentAndPad();
          return;
        }
        if (e.target.closest("#autoDripBtn")) {
          clearBioTool();
          autoPlaceDripHeader();
          return;
        }
        if (e.target.closest("#autoFullOutfitBtn")) {
          clearBioTool();
          autoOutfitFullGreenhouse();
          return;
        }
        if (e.target.closest("#clearAllEquipBtn")) {
          clearBioTool();
          if (!ensureEquipment().length) {
            showToast("No equipment on canvas to clear.");
            return;
          }
          pushUndoSnapshot();
          state.equipment = [];
          selectedEquipId = null;
          recalculateAll();
          showToast("Cleared all canvas equipment (Ctrl+Z to undo).");
        }
      });
    }
    var lightGlowSlider = $("ghdLightGlowSlider");
    if (lightGlowSlider) {
      lightGlowSlider.addEventListener("input", function () {
        var pct = Math.max(15, Math.min(100, parseInt(lightGlowSlider.value, 10) || 80));
        lightGlowOpacity = pct / 100;
        var valEl = $("ghdLightGlowVal");
        if (valEl) valEl.textContent = pct + "%";
        recalculateAll();
      });
    }

    // Heatmap Layer Toggle Bar
    var heatmapBar = $("ghdHeatmapBar");
    if (heatmapBar) {
      heatmapBar.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-heatmap]");
        if (!btn) return;
        activeHeatmap = btn.getAttribute("data-heatmap") || "none";
        heatmapBar.querySelectorAll("[data-heatmap]").forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        var probeEl = $("ghdLightProbe");
        if (probeEl && activeHeatmap !== "ppfd" && activeHeatmap !== "interplant" && activeHeatmap !== "total") {
          probeEl.hidden = true;
        }
        recalculateAll();
      });
    }

    // Live Floorplan PPFD / Solar Light Probe on hover
    var floorSvgEl = $("ghdFloorplanSvg");
    var probeEl = $("ghdLightProbe");
    if (floorSvgEl && probeEl) {
      floorSvgEl.addEventListener("pointermove", function (e) {
        if (activeHeatmap !== "ppfd" && activeHeatmap !== "interplant" && activeHeatmap !== "total") {
          probeEl.hidden = true;
          return;
        }
        if (!lastLayoutMeta || !lastLayoutMeta.scale) return;
        var rect = floorSvgEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var svgX = ((e.clientX - rect.left) / rect.width) * 640;
        var svgY = ((e.clientY - rect.top) / rect.height) * 420;
        var xM = (svgX - lastLayoutMeta.ox) / lastLayoutMeta.scale;
        var yM = (svgY - lastLayoutMeta.oy) / lastLayoutMeta.scale;
        var siteM = computeSiteMetrics();
        if (xM < 0 || yM < 0 || xM > siteM.lengthM || yM > siteM.totalWidthM) {
          probeEl.hidden = true;
          return;
        }
        var eq = ensureEquipment();
        var lights = eq.filter(function (x) {
          return activeHeatmap === "interplant" ? x.type === "interplant" : (x.type === "toplight" || x.type === "interplant");
        });
        var shadowCtx = activeHeatmap === "total" ? computeShadowContext(siteM, ensureBenchItems(siteM)) : null;
        var pt = samplePointLight(xM, yM, siteM, lights, activeHeatmap, shadowCtx);
        var estDli = siteM.insideSolarDli * (pt.inShade ? 0.55 : 1) + (pt.led * (state.lighting.hours || 14) * 3600) / 1e6;
        if (activeHeatmap === "total") {
          probeEl.textContent = "(" + xM.toFixed(1) + "m, " + yM.toFixed(1) + "m) · Sun " + Math.round(pt.solar) + (pt.inShade ? " (shade)" : "") + " + LED " + Math.round(pt.led) + " = " + Math.round(pt.total) + " µmol/m²/s · ~" + estDli.toFixed(1) + " DLI";
        } else {
          probeEl.textContent = "(" + xM.toFixed(1) + "m, " + yM.toFixed(1) + "m) · LED " + Math.round(pt.led) + " µmol/m²/s · +" + ((pt.led * (state.lighting.hours || 14) * 3600) / 1e6).toFixed(1) + " DLI";
        }
        probeEl.hidden = false;
      });
      floorSvgEl.addEventListener("pointerleave", function () {
        probeEl.hidden = true;
      });
    }

    // Studio Mode Dock
    var modeDock = $("ghdModeDock");
    if (modeDock) {
      var modeToTab = {
        layout: "benches",
        equipment: "lighting",
        heatmaps: "site",
        crops: "benches",
        bioipm: "ipm"
      };
      modeDock.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-mode]");
        if (!btn) return;
        var mode = btn.getAttribute("data-mode");
        var drawerPanels = $("ghdDrawerPanels");
        var drawerToggle = $("ghdDrawerToggleBtn");
        var drawerLabel = $("ghdDrawerToggleLabel");
        if (mode === "engineering") {
          if (drawerPanels) {
            var show = drawerPanels.hidden;
            drawerPanels.hidden = !show;
            btn.setAttribute("aria-pressed", show ? "true" : "false");
            if (drawerToggle) drawerToggle.setAttribute("aria-pressed", show ? "true" : "false");
            if (drawerLabel) drawerLabel.textContent = show ? "Hide Drawer" : "Show Drawer";
            if (show) {
              drawerPanels.scrollIntoView({ behavior: "smooth", block: "nearest" });
              showToast("Calculators drawer opened below.");
            }
          }
          return;
        }
        if (mode !== "bioipm") clearBioTool();
        modeDock.querySelectorAll("[data-mode]").forEach(function (b) {
          if (b.getAttribute("data-mode") !== "engineering") {
            b.setAttribute("aria-pressed", b === btn ? "true" : "false");
          }
        });
        // Context-only subtoolbars (cut mobile clutter)
        var canvasToolbar = $("ghdCanvasToolbar");
        if (canvasToolbar) canvasToolbar.setAttribute("data-mode", mode);
        var eqBarEl = $("ghdEquipBar");
        var hmBarEl = $("ghdHeatmapBar");
        var bioBarEl = $("ghdBioIpmBar");
        if (eqBarEl) eqBarEl.hidden = (mode !== "equipment");
        if (hmBarEl) hmBarEl.hidden = (mode !== "heatmaps");
        if (bioBarEl) bioBarEl.hidden = (mode !== "bioipm");
        if (mode === "bioipm") {
          refreshBioPestSelect();
          var pestSelNow = $("bioPestSelect");
          refreshBioPredSelect(pestSelNow ? pestSelNow.value : "mites");
        }
        refreshFertPresetSelect();
        var targetTab = modeToTab[mode];
        if (targetTab) {
          var tabEl = $("tab-" + targetTab);
          if (tabEl) tabEl.click();
        }
      });
    }

    // Interactive Quick Guide & Live DLI / VPD Formula Modal
    var infoModal = $("ghdInfoModal");
    var infoTitle = $("ghdInfoModalTitle");
    var infoBody = $("ghdInfoModalBody");
    var infoTabs = $("ghdInfoModalTabs");
    var infoClose = $("ghdInfoModalClose");
    var guideBtn = $("ghdGuideBtn");
    var gaugeVpdBtn = $("gaugeVpd");
    var gaugeDliBtn = $("gaugeDli");
    var gaugeEcBtn = $("gaugeEc");
    var gaugeEffBtn = $("gaugeEff");
    var activeInfoTab = "modes";

    function renderInfoModalTab(tabKey) {
      if (!infoBody) return;
      activeInfoTab = tabKey || "modes";
      if (infoTabs) {
        infoTabs.querySelectorAll("[data-guide-tab]").forEach(function (b) {
          b.setAttribute("aria-pressed", b.getAttribute("data-guide-tab") === tabKey ? "true" : "false");
        });
      }
      var siteM = computeSiteMetrics();
      var lightM = computeLightingMetrics(siteM);
      var climM = computeClimateMetrics();
      var crop = getActiveCrop();
      var dliTarget = (crop && crop.dliTarget) ? crop.dliTarget : 18;

      if (tabKey === "footprint") {
        if (infoTitle) infoTitle.textContent = "How Footprint & Volume Are Calculated (Live)";
        var st = state.site;
        infoBody.innerHTML =
          '<p><strong>Footprint</strong> is total span width × length. <strong>Volume</strong> is footprint × average of gutter and ridge heights.</p>' +
          '<div class="ghd-formula-box">' +
            '<div class="ghd-formula-row"><span>Total Width (' + st.widthM + ' m × ' + st.bays + ' bay' + (st.bays > 1 ? "s" : "") + ')</span><strong>' + siteM.totalWidthM.toFixed(1) + ' m</strong></div>' +
            '<div class="ghd-formula-row"><span>Length</span><strong>' + siteM.lengthM.toFixed(1) + ' m</strong></div>' +
            '<div class="ghd-formula-row"><span>Footprint (Width × Length)</span><strong>' + fmtArea(siteM.footprintM2) + '</strong></div>' +
            '<div class="ghd-formula-row"><span>Average Height ((' + st.gutterHeightM + ' + ' + st.ridgeHeightM + ') ÷ 2)</span><strong>' + ((st.gutterHeightM + st.ridgeHeightM) / 2).toFixed(2) + ' m</strong></div>' +
            '<div class="ghd-formula-row"><span>Volume (Footprint × Avg Height)</span><strong>' + fmtVol(siteM.volumeM3) + '</strong></div>' +
          '</div>';
      } else if (tabKey === "bench") {
        if (infoTitle) infoTitle.textContent = "How Bench Efficiency & Capacity Are Calculated (Live)";
        var benchM2 = computeBenchMetrics(siteM);
        infoBody.innerHTML =
          '<p><strong>Bench Efficiency</strong> is the share of the floor covered by productive bench area. Capacity counts the pots or trays that fit on each bench.</p>' +
          '<div class="ghd-formula-box">' +
            '<div class="ghd-formula-row"><span>Benches</span><strong>' + benchM2.benchCount + '</strong></div>' +
            '<div class="ghd-formula-row"><span>Productive Bench Area (Σ width × length)</span><strong>' + fmtArea(benchM2.totalBenchArea) + '</strong></div>' +
            '<div class="ghd-formula-row"><span>Greenhouse Footprint</span><strong>' + fmtArea(siteM.footprintM2) + '</strong></div>' +
            '<div class="ghd-formula-row"><span>Efficiency (Bench Area ÷ Footprint, max 98%)</span><strong>' + benchM2.efficiencyPct.toFixed(1) + '%</strong></div>' +
            '<div class="ghd-formula-row"><span>Total Units (pots / trays)</span><strong>' + benchM2.totalUnits.toLocaleString() + '</strong></div>' +
            '<div class="ghd-formula-row"><span>Cells per Unit</span><strong>' + benchM2.cellsPerUnit + '</strong></div>' +
            '<div class="ghd-formula-row"><span>Total Plants (Units × Cells)</span><strong>' + benchM2.totalPlants.toLocaleString() + '</strong></div>' +
          '</div>';
      } else if (tabKey === "dli") {
        if (infoTitle) infoTitle.textContent = "How DLI Is Calculated (Live)";
        var srcLabel = lightM.fromCanvasLights > 0
          ? ("From " + lightM.fromCanvasLights + " canvas light" + (lightM.fromCanvasLights > 1 ? "s" : ""))
          : ("From Tab 3 (" + state.lighting.count + " × " + state.lighting.watts + " W)");
        infoBody.innerHTML =
          '<p><strong>Daily Light Integral (DLI)</strong> is the total moles of photosynthetically active photons (PAR) per square meter per day (<code>mol/m²/d</code>).</p>' +
          '<div class="ghd-formula-box">' +
            '<div class="ghd-formula-row"><span>Outdoor BC Solar DLI (Month ' + state.site.month + ')</span><strong>' + siteM.outdoorDli.toFixed(1) + ' mol/m²/d</strong></div>' +
            '<div class="ghd-formula-row"><span>Effective Glazing PAR Transmission</span><strong>' + siteM.effectiveParPct.toFixed(0) + '%</strong></div>' +
            '<div class="ghd-formula-row"><span>Inside Solar DLI (Outdoor × PAR %)</span><strong>' + siteM.insideSolarDli.toFixed(1) + ' mol/m²/d</strong></div>' +
            '<div class="ghd-formula-row"><span>Supplemental PPF (' + srcLabel + ')</span><strong>' + Math.round(lightM.totalPpf || 0) + ' µmol/s</strong></div>' +
            '<div class="ghd-formula-row"><span>Avg Supplemental PPFD (PPF ÷ ' + siteM.footprintM2.toFixed(0) + ' m²)</span><strong>' + lightM.ppfd.toFixed(0) + ' µmol/m²/s</strong></div>' +
            '<div class="ghd-formula-row"><span>Added Light DLI (PPFD × ' + state.lighting.hours + ' h × 3600 ÷ 10⁶)</span><strong>+' + lightM.addedDli.toFixed(1) + ' mol/m²/d</strong></div>' +
            '<div class="ghd-formula-row"><span>Total Inside DLI (Target: ' + dliTarget + ')</span><strong>' + lightM.totalDli.toFixed(1) + ' mol/m²/d</strong></div>' +
          '</div>' +
          '<p class="ghd-muted">Tip: Placing <strong>Toplight LED</strong> or <strong>Interplant LED</strong> fixtures on the canvas automatically drives supplemental DLI. Adjust photoperiod hours in <strong>Calculators → 3. Lighting &amp; DLI</strong>.</p>';
      } else if (tabKey === "vpd") {
        if (infoTitle) infoTitle.textContent = "How Leaf VPD Is Calculated (Live)";
        var c = state.climate;
        var leafT = c.airTempC + c.leafOffsetC;
        var svpAir = 0.6108 * Math.exp((17.27 * c.airTempC) / (c.airTempC + 237.3));
        var avpAir = svpAir * (c.rhPct / 100);
        var svpLeaf = 0.6108 * Math.exp((17.27 * leafT) / (leafT + 237.3));
        infoBody.innerHTML =
          '<p><strong>Leaf Vapor Pressure Deficit (VPD)</strong> measures the drying pull between saturated air inside the leaf stomata and the greenhouse air, using the Tetens equation.</p>' +
          '<div class="ghd-formula-box">' +
            '<div class="ghd-formula-row"><span>Air Temperature / Relative Humidity</span><strong>' + c.airTempC.toFixed(1) + ' °C · ' + c.rhPct + '% RH</strong></div>' +
            '<div class="ghd-formula-row"><span>Leaf Temperature (Air + ' + c.leafOffsetC.toFixed(1) + ' °C offset)</span><strong>' + leafT.toFixed(1) + ' °C</strong></div>' +
            '<div class="ghd-formula-row"><span>Leaf Saturation Pressure (SVP<sub>leaf</sub>)</span><strong>' + svpLeaf.toFixed(2) + ' kPa</strong></div>' +
            '<div class="ghd-formula-row"><span>Air Actual Vapor Pressure (AVP<sub>air</sub>)</span><strong>' + avpAir.toFixed(2) + ' kPa</strong></div>' +
            '<div class="ghd-formula-row"><span>Leaf VPD (SVP<sub>leaf</sub> − AVP<sub>air</sub>)</span><strong>' + climM.vpd.toFixed(2) + ' kPa</strong></div>' +
            '<div class="ghd-formula-row"><span>Dew Point (Condensation Margin: ' + (climM.dewMarginC >= 0 ? "+" : "") + climM.dewMarginC.toFixed(1) + ' °C)</span><strong>' + climM.dewPointC.toFixed(1) + ' °C' + (climM.dewMarginC < 1.5 ? ' · Botrytis Risk' : '') + '</strong></div>' +
          '</div>' +
          '<ul>' +
            '<li><strong>&lt; 0.4 kPa (Too Low):</strong> Slow transpiration, Botrytis &amp; calcium tipburn risk.</li>' +
            '<li><strong>0.6–1.3 kPa (Optimal):</strong> Healthy nutrient uptake and stomatal conductance.</li>' +
            '<li><strong>&gt; 1.4 kPa (Too High):</strong> Water stress, stomata close, higher spider mite/thrips pressure.</li>' +
          '</ul>' +
          '<p class="ghd-muted">Adjust Air Temp, RH, and Leaf Offset in <strong>Calculators → 4. Climate, VPD &amp; CO₂</strong>.</p>';
      } else if (tabKey === "ec") {
        if (infoTitle) infoTitle.textContent = "How EC & Drain Balance Are Calculated (Live)";
        var ft = state.fertigation;
        var ecDelta = ft.drainEc - ft.dripEc;
        var acidMl = Math.max(0, Math.round((ft.alkalinityPpm - 50) * 1.4));
        var dData = getData();
        var activePreset = (dData.fertigationPresets || []).find(function (p) { return p.id === ft.presetId; });
        infoBody.innerHTML =
          '<p><strong>Electrical Conductivity (EC)</strong> tracks root-zone salt concentration (<code>mS/cm</code>). Comparing drain EC against dripper EC catches salt buildup early.</p>' +
          '<div class="ghd-formula-box">' +
            '<div class="ghd-formula-row"><span>Dripper Feed EC' + (activePreset ? (' (Target: ' + escapeHtml(activePreset.targetEc) + ')') : '') + '</span><strong>' + ft.dripEc.toFixed(1) + ' mS/cm</strong></div>' +
            '<div class="ghd-formula-row"><span>Slab / Runoff Drain EC</span><strong>' + ft.drainEc.toFixed(1) + ' mS/cm</strong></div>' +
            '<div class="ghd-formula-row"><span>Drain EC Delta (Drain − Dripper; target ≤ +1.0)</span><strong>' + (ecDelta >= 0 ? "+" : "") + ecDelta.toFixed(1) + ' mS/cm</strong></div>' +
            '<div class="ghd-formula-row"><span>Overdrain Volume (target 20–30%)</span><strong>' + ft.overdrainPct + '%</strong></div>' +
            '<div class="ghd-formula-row"><span>Irrigation Water Temp (optimal 18–21.5 °C)</span><strong>' + ft.waterTempC.toFixed(1) + ' °C</strong></div>' +
            '<div class="ghd-formula-row"><span>Raw Alkalinity (' + ft.alkalinityPpm + ' ppm CaCO₃) → 38% Nitric Acid</span><strong>~' + acidMl + ' mL / 1,000 L</strong></div>' +
          '</div>' +
          '<p class="ghd-muted">Adjust Dripper EC, Drain EC, Overdrain %, and Alkalinity in <strong>Calculators → 5. Fertigation &amp; EC</strong>.</p>';
      } else if (tabKey === "spec") {
        if (infoTitle) infoTitle.textContent = "Greenhouse Engineering Spec Sheet & BOM";
        var benchM3 = computeBenchMetrics(siteM);
        var eqList = ensureEquipment();
        var bomMap = {};
        eqList.forEach(function (eq) {
          var k = eq.type || "other";
          if (!bomMap[k]) bomMap[k] = { label: (EQUIP_DEFAULTS[k] && EQUIP_DEFAULTS[k].label) || k, count: 0, watts: 0 };
          bomMap[k].count++;
          if (eq.watts) bomMap[k].watts += Number(eq.watts) * ((eq.dimPct != null ? eq.dimPct : 100) / 100);
        });
        var bomRows = Object.keys(bomMap).map(function (k) {
          var r = bomMap[k];
          return '<div class="ghd-formula-row"><span>' + escapeHtml(r.label) + (r.watts > 0 ? (' (' + Math.round(r.watts).toLocaleString() + ' W)') : '') + '</span><strong>× ' + r.count + '</strong></div>';
        }).join("") || '<div class="ghd-formula-row"><span>Canvas Equipment</span><strong>None placed yet</strong></div>';

        var rotDeg = state.site.rotationDeg || 0;
        var orientStr = (rotDeg >= 65 && rotDeg <= 115) ? "E–W Ridge" : (rotDeg <= 25 || rotDeg >= 155) ? "N–S Ridge" : (rotDeg + "° Diagonal");
        var ft = state.fertigation || {};
        var mdLines = [
          "# Greenhouse Engineering Spec Sheet",
          "Generated by West Coast Plant Project (plantproject.ca/greenhouse.html)",
          "",
          "## Structure & Solar",
          "- Structure: " + (siteM.structure ? siteM.structure.name : state.site.structureId) + " (" + state.site.bays + " bay" + (state.site.bays > 1 ? "s" : "") + ")",
          "- Dimensions: " + siteM.totalWidthM.toFixed(1) + " m × " + siteM.lengthM.toFixed(1) + " m (" + fmtArea(siteM.footprintM2) + ", " + fmtVol(siteM.volumeM3) + ")",
          "- Orientation: " + rotDeg + "° (" + orientStr + ") · Glazing: " + (siteM.glazing ? siteM.glazing.name : state.site.glazingId) + " (" + siteM.effectiveParPct.toFixed(0) + "% PAR)",
          "- Solar DLI (" + MONTHS[state.site.month - 1] + "): " + siteM.insideSolarDli.toFixed(1) + " mol/m²/d · Total DLI: " + lightM.totalDli.toFixed(1) + " mol/m²/d",
          "",
          "## Benches & Capacity",
          "- Benches: " + benchM3.benchCount + " (" + benchM3.efficiencyPct.toFixed(1) + "% floor efficiency, " + fmtArea(benchM3.totalBenchArea) + ")",
          "- Capacity: " + benchM3.totalUnits.toLocaleString() + " units / " + benchM3.totalPlants.toLocaleString() + " plants",
          "- Primary Crop: " + (crop ? crop.name : state.cropId),
          "",
          "## Climate & Fertigation",
          "- Air: " + state.climate.airTempC.toFixed(1) + " °C · RH: " + state.climate.rhPct + "% · Leaf VPD: " + climM.vpd.toFixed(2) + " kPa · Dew Point: " + climM.dewPointC.toFixed(1) + " °C · 24h Mean: " + climM.mean24h.toFixed(1) + " °C",
          "- Lighting Power: " + (lightM.totalKw || 0).toFixed(2) + " kW (" + lightM.dailyKwh.toFixed(1) + " kWh/day, $" + lightM.dailyCost.toFixed(2) + "/day · ~$" + (lightM.dailyCost * 30).toFixed(0) + "/mo)",
          "- Fertigation: Drip EC " + (ft.dripEc || 0).toFixed(1) + " mS/cm · Drain EC " + (ft.drainEc || 0).toFixed(1) + " mS/cm · Overdrain " + (ft.overdrainPct || 0) + "% · Water " + (ft.waterTempC || 0).toFixed(1) + " °C",
          "",
          "## Equipment BOM"
        ].concat(Object.keys(bomMap).length ? Object.keys(bomMap).map(function (k) {
          var r = bomMap[k];
          return "- " + r.label + ": " + r.count + (r.watts > 0 ? (" (" + Math.round(r.watts) + " W)") : "");
        }) : ["- No canvas equipment placed"]);
        window._ghdLastSpecMd = mdLines.join("\n");

        var checks = [
          { name: "Floor Efficiency (≥60%)", ok: benchM3.efficiencyPct >= 60, val: benchM3.efficiencyPct.toFixed(0) + "%" },
          { name: "Total DLI vs Crop Target", ok: lightM.totalDli >= (crop ? crop.targetDliMin : 14), val: lightM.totalDli.toFixed(1) + " mol/m²/d" },
          { name: "Leaf VPD & Dew Margin", ok: climM.vpd >= 0.45 && climM.vpd <= 1.35 && climM.dewMarginC >= 1.5, val: climM.vpd.toFixed(2) + " kPa · +" + climM.dewMarginC.toFixed(1) + "°" },
          { name: "Airflow / Cooling Hardware", ok: eqList.some(function (x) { return x.type === "haf" || x.type === "exhaust"; }), val: eqList.filter(function (x) { return x.type === "haf" || x.type === "exhaust"; }).length + " unit(s)" },
          { name: "Drain EC & Overdrain", ok: (ft.drainEc - ft.dripEc) <= 1.0 && (ft.overdrainPct || 0) >= 15, val: "Δ" + ((ft.drainEc || 0) - (ft.dripEc || 0)).toFixed(1) + " · " + (ft.overdrainPct || 0) + "%" }
        ];
        var score = checks.reduce(function (s, c) { return s + (c.ok ? 20 : 0); }, 0);
        var scoreColor = score >= 80 ? "#15803d" : (score >= 60 ? "#d97706" : "#dc2626");
        var checkRows = checks.map(function (c) {
          return '<div class="ghd-formula-row"><span>' + escapeHtml(c.name) + '</span><strong style="color:' + (c.ok ? "#15803d" : "#d97706") + '">' + (c.ok ? "Pass" : "Tune") + ' (' + escapeHtml(c.val) + ')</strong></div>';
        }).join("");

        infoBody.innerHTML =
          '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
            '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
              '<button type="button" id="ghdCopySpecMdBtn" class="ghd-btn ghd-btn-sm ghd-btn-primary">Copy Markdown Spec</button>' +
              '<button type="button" id="ghdDownloadSvgBtn" class="ghd-btn ghd-btn-sm">Download SVG Blueprint</button>' +
            '</div>' +
            '<span style="font-size:0.8rem;font-weight:800;color:' + scoreColor + ';">CEA Readiness: ' + score + '/100</span>' +
          '</div>' +
          '<div class="ghd-formula-box">' + checkRows + '</div>' +
          '<p style="margin:10px 0 4px;font-weight:700;font-size:0.82rem;">Engineering Summary</p>' +
          '<div class="ghd-formula-box">' +
            '<div class="ghd-formula-row"><span>Structure &amp; Glazing</span><strong>' + escapeHtml((siteM.structure ? siteM.structure.name : state.site.structureId) + " · " + (siteM.glazing ? siteM.glazing.name : "")) + '</strong></div>' +
            '<div class="ghd-formula-row"><span>Footprint &amp; Volume</span><strong>' + fmtArea(siteM.footprintM2) + ' · ' + fmtVol(siteM.volumeM3) + '</strong></div>' +
            '<div class="ghd-formula-row"><span>Orientation &amp; PAR</span><strong>' + rotDeg + '° (' + orientStr + ') · ' + siteM.effectiveParPct.toFixed(0) + '%</strong></div>' +
            '<div class="ghd-formula-row"><span>Benches &amp; Capacity</span><strong>' + benchM3.benchCount + ' benches (' + benchM3.efficiencyPct.toFixed(0) + '%) · ' + benchM3.totalPlants.toLocaleString() + ' plants</strong></div>' +
            '<div class="ghd-formula-row"><span>Light &amp; Power</span><strong>' + lightM.totalDli.toFixed(1) + ' DLI · ' + (lightM.totalKw || 0).toFixed(2) + ' kW ($' + lightM.dailyCost.toFixed(2) + '/d)</strong></div>' +
            '<div class="ghd-formula-row"><span>Climate &amp; Fertigation</span><strong>' + climM.vpd.toFixed(2) + ' kPa VPD · ' + (ft.dripEc || 0).toFixed(1) + ' mS/cm EC</strong></div>' +
          '</div>' +
          '<p style="margin:10px 0 4px;font-weight:700;font-size:0.82rem;">Canvas Equipment Bill of Materials</p>' +
          '<div class="ghd-formula-box">' + bomRows + '</div>';
      } else if (tabKey === "bioipm") {
        if (infoTitle) infoTitle.textContent = "Bio-IPM Simulator Guide";
        infoBody.innerHTML =
          '<ul>' +
            '<li><strong>Drop Pest / Release Bio:</strong> Click <code>+ Drop Pest</code> or <code>+ Release Bio</code>, then click any bench to place hotspots or beneficial predators.</li>' +
            '<li><strong>Exit Drop Mode:</strong> Click <strong>Done (Esc)</strong> in the banner, press <code>Esc</code>, click empty canvas space, or switch to another mode (like <strong>Equipment</strong>).</li>' +
            '<li><strong>Auto-Deploy:</strong> Automatically recommends and places BC biocontrol rates matched to your active pest pressure.</li>' +
            '<li><strong>Play 8w / +1w:</strong> Simulates week-by-week pest vs. predator population dynamics under your current VPD &amp; climate.</li>' +
          '</ul>';
      } else {
        if (infoTitle) infoTitle.textContent = "Greenhouse Studio Quick Guide";
        infoBody.innerHTML =
          '<ul>' +
            '<li><strong>Layout:</strong> Add, move, resize, or auto-fit benches and set tray/pot capacity. Use <strong>Lock</strong> to tap/select without dragging.</li>' +
            '<li><strong>Equipment:</strong> Add Toplight/Interplant LEDs, HAF fans, vents, heaters, and drip headers. Click any item to edit its specs in the right panel.</li>' +
            '<li><strong>Heatmaps:</strong> Visualize PPFD light coverage, airflow plumes, and solar shadows right on the floorplan.</li>' +
            '<li><strong>Crops:</strong> Assign crops and growth stages per bench to track plant counts and DLI targets.</li>' +
            '<li><strong>Bio-IPM:</strong> Test pest outbreaks and beneficial predator releases over an 8-week cycle.</li>' +
            '<li><strong>Calculators (formerly Engineering):</strong> Opens or hides the 6 detailed engineering tabs below the canvas (Site &amp; Solar, Benches, Lighting &amp; DLI, Climate &amp; VPD, Fertigation, IPM).</li>' +
          '</ul>' +
          '<p class="ghd-muted">Tip: Click the live <strong>VPD</strong> or <strong>DLI</strong> pills in the top bar anytime to inspect the exact live math.</p>';
      }
    }

    function openInfoModal(tabKey) {
      if (!infoModal) return;
      renderInfoModalTab(tabKey || "modes");
      infoModal.hidden = false;
    }

    function closeInfoModal() {
      if (infoModal) infoModal.hidden = true;
    }

    if (guideBtn) guideBtn.addEventListener("click", function () { openInfoModal("modes"); });
    if ($("ghdSpecSheetBtn")) $("ghdSpecSheetBtn").addEventListener("click", function () { openInfoModal("spec"); });
    if (infoBody) {
      infoBody.addEventListener("click", function (e) {
        if (e.target.closest("#ghdCopySpecMdBtn")) {
          var txt = window._ghdLastSpecMd || "";
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).then(function () { showToast("Spec sheet copied to clipboard."); }).catch(function () { showToast("Copy failed."); });
          } else {
            showToast("Clipboard unavailable.");
          }
          return;
        }
        if (e.target.closest("#ghdDownloadSvgBtn")) {
          var svgEl = $("ghdFloorplanSvg");
          if (!svgEl) return;
          var clone = svgEl.cloneNode(true);
          clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
          var blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + clone.outerHTML], { type: "image/svg+xml;charset=utf-8" });
          var a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "greenhouse-blueprint.svg";
          a.click();
          URL.revokeObjectURL(a.href);
          showToast("Downloaded greenhouse-blueprint.svg");
        }
      });
    }
    if (gaugeVpdBtn) gaugeVpdBtn.addEventListener("click", function () { openInfoModal("vpd"); });
    if (gaugeDliBtn) gaugeDliBtn.addEventListener("click", function () { openInfoModal("dli"); });
    if (gaugeEcBtn) gaugeEcBtn.addEventListener("click", function () { openInfoModal("ec"); });
    if (gaugeEffBtn) gaugeEffBtn.addEventListener("click", function () { openInfoModal("bench"); });
    window._ghdRefreshOpenModal = function () {
      if (infoModal && !infoModal.hidden) renderInfoModalTab(activeInfoTab);
    };
    if (infoClose) infoClose.addEventListener("click", closeInfoModal);
    if (infoModal) {
      infoModal.addEventListener("click", function (e) {
        if (e.target === infoModal) closeInfoModal();
      });
    }
    document.querySelectorAll(".ghd-kpi-card[data-kpi-tab]").forEach(function (card) {
      card.addEventListener("click", function () { openInfoModal(card.getAttribute("data-kpi-tab")); });
    });
    if (infoTabs) {
      infoTabs.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-guide-tab]");
        if (btn) renderInfoModalTab(btn.getAttribute("data-guide-tab"));
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (infoModal && !infoModal.hidden) {
          closeInfoModal();
        } else if (bioTool) {
          clearBioTool();
        }
      }
    });

    // Collapsible Engineering Drawer toggle
    var drawerToggle = $("ghdDrawerToggleBtn");
    var drawerPanels = $("ghdDrawerPanels");
    var drawerLabel = $("ghdDrawerToggleLabel");
    if (drawerToggle && drawerPanels) {
      drawerToggle.addEventListener("click", function () {
        var isHidden = drawerPanels.hidden;
        drawerPanels.hidden = !isHidden;
        drawerToggle.setAttribute("aria-pressed", isHidden ? "true" : "false");
        if (drawerLabel) drawerLabel.textContent = isHidden ? "Hide Drawer" : "Show Drawer";
      });
      // Clicking any tab auto-expands the drawer if collapsed
      document.querySelectorAll(".ghd-tab").forEach(function (tab) {
        tab.addEventListener("click", function () {
          if (drawerPanels.hidden) {
            drawerPanels.hidden = false;
            drawerToggle.setAttribute("aria-pressed", "true");
            if (drawerLabel) drawerLabel.textContent = "Hide Drawer";
          }
        });
      });
    }

    // SVG Interactive Pointer Drag / Resize / Pan + Wheel Zoom
    var svg = $("ghdFloorplanSvg");
    var stage = $("ghdCanvasStage");
    if (svg) {
      svg.addEventListener("pointerdown", function (e) {
        if (!lastLayoutMeta) return;
        var handleEl = e.target.closest("[data-handle]");
        var bioEl = !bioTool ? e.target.closest("[data-bio-kind]") : null;
        var equipEl = e.target.closest("[data-equip-id]");
        var benchEl = e.target.closest("[data-bench-id]");
        var pt = clientToSvgPoint(svg, e.clientX, e.clientY);

        if (bioEl) {
          var bioKind = bioEl.getAttribute("data-bio-kind");
          var bioBenchId = bioEl.getAttribute("data-bench-id");
          var bioMap = ensureBioIpm()[bioKind === "pest" ? "pests" : "preds"];
          var bioEntry = bioMap && bioMap[bioBenchId];
          var bioBench = ensureBenchItems().find(function (x) { return x.id === bioBenchId; });
          if (!bioEntry || !bioBench) return;
          selectedBenchId = null;
          selectedEquipId = null;
          selectedBioSpot = { kind: bioKind, benchId: bioBenchId };
          if (!canvasLocked) {
            var br = getBenchRect(bioBench);
            var origBX = typeof bioEntry.xM === "number" ? bioEntry.xM : (br.x + br.w / 2);
            var origBY = typeof bioEntry.yM === "number" ? bioEntry.yM : (br.y + br.h / 2);
            dragCtx = { mode: "moveBio", kind: bioKind, benchId: bioBenchId, entry: bioEntry, startSvg: pt, origX: origBX, origY: origBY, moved: false };
            svg.setPointerCapture(e.pointerId);
          }
          recalculateAll();
          e.preventDefault();
        } else if (equipEl) {
          var eqId = equipEl.getAttribute("data-equip-id");
          var itemE = ensureEquipment().find(function (x) { return x.id === eqId; });
          if (!itemE) return;
          selectedBenchId = null;
          selectedBioSpot = null;
          selectedEquipId = eqId;
          if (!canvasLocked && !itemE.locked) {
            dragCtx = { mode: "move", item: itemE, startSvg: pt, origX: itemE.xM, origY: itemE.yM, moved: false };
            svg.setPointerCapture(e.pointerId);
          }
          recalculateAll();
          e.preventDefault();
        } else if (handleEl) {
          if (canvasLocked) return;
          var hId = handleEl.getAttribute("data-bench-id");
          var handle = handleEl.getAttribute("data-handle");
          var itemH = ensureBenchItems().find(function (x) { return x.id === hId; });
          if (!itemH || itemH.locked) return;
          selectedBenchId = hId;
          pushUndoSnapshot();
          dragCtx = { mode: "resize", handle: handle, item: itemH, startSvg: pt, origL: itemH.lengthM, origW: itemH.widthM };
          svg.setPointerCapture(e.pointerId);
          e.preventDefault();
        } else if (benchEl) {
          var bId = benchEl.getAttribute("data-bench-id");
          if (bioTool) {
            var bio = ensureBioIpm();
            var partsTool = bioTool.split(":");
            var dropXM = +((pt.x - lastLayoutMeta.ox) / (lastLayoutMeta.scale || 1)).toFixed(2);
            var dropYM = +((pt.y - lastLayoutMeta.oy) / (lastLayoutMeta.scale || 1)).toFixed(2);
            if (partsTool[0] === "pest") {
              var curP = bio.pests[bId];
              bio.pests[bId] = { type: partsTool[1], level: curP && curP.type === partsTool[1] ? Math.min(5, curP.level + 1) : 1.5, xM: dropXM, yM: dropYM };
              selectedBioSpot = { kind: "pest", benchId: bId };
            } else if (partsTool[0] === "pred") {
              var curB = bio.preds[bId];
              bio.preds[bId] = { type: partsTool[1], level: curB && curB.type === partsTool[1] ? Math.min(5, curB.level + 1) : 1.5, xM: dropXM, yM: dropYM };
              selectedBioSpot = { kind: "pred", benchId: bId };
            }
            recalculateAll();
            e.preventDefault();
            return;
          }
          var itemB = ensureBenchItems().find(function (x) { return x.id === bId; });
          if (!itemB) return;
          selectedEquipId = null;
          selectedBioSpot = null;
          selectedBenchId = bId;
          if (!canvasLocked && !itemB.locked) {
            dragCtx = { mode: "move", item: itemB, startSvg: pt, origX: itemB.xM, origY: itemB.yM, moved: false };
            svg.setPointerCapture(e.pointerId);
          }
          recalculateAll();
          e.preventDefault();
        } else {
          clearBioTool();
          selectedBenchId = null;
          selectedEquipId = null;
          selectedBioSpot = null;
          dragCtx = { mode: "pan", startClientX: e.clientX, startClientY: e.clientY, origPanX: canvasPanX, origPanY: canvasPanY };
          if (stage) stage.classList.add("is-panning");
          svg.setPointerCapture(e.pointerId);
          recalculateAll();
        }
      });

      svg.addEventListener("pointermove", function (e) {
        if (!dragCtx || !lastLayoutMeta) return;
        var scale = lastLayoutMeta.scale || 1;
        if (dragCtx.mode === "pan") {
          var dxPx = (e.clientX - dragCtx.startClientX) / canvasZoom;
          var dyPx = (e.clientY - dragCtx.startClientY) / canvasZoom;
          canvasPanX = dragCtx.origPanX + dxPx;
          canvasPanY = dragCtx.origPanY + dyPx;
          recalculateAll();
          return;
        }
        var pt = clientToSvgPoint(svg, e.clientX, e.clientY);
        var dxM = (pt.x - dragCtx.startSvg.x) / scale;
        var dyM = (pt.y - dragCtx.startSvg.y) / scale;

        if (dragCtx.mode === "moveBio") {
          if (!dragCtx.moved && (Math.abs(dxM) > 0.04 || Math.abs(dyM) > 0.04)) {
            pushUndoSnapshot();
            dragCtx.moved = true;
          }
          var maxX = lastLayoutMeta.siteM ? lastLayoutMeta.siteM.lengthM : 30;
          var maxY = lastLayoutMeta.siteM ? lastLayoutMeta.siteM.widthM : 15;
          dragCtx.entry.xM = +Math.max(0.1, Math.min(maxX - 0.1, dragCtx.origX + dxM)).toFixed(2);
          dragCtx.entry.yM = +Math.max(0.1, Math.min(maxY - 0.1, dragCtx.origY + dyM)).toFixed(2);
          recalculateAll();
        } else if (dragCtx.mode === "move") {
          if (!dragCtx.moved && (Math.abs(dxM) > 0.05 || Math.abs(dyM) > 0.05)) {
            pushUndoSnapshot();
            dragCtx.moved = true;
          }
          var rawX = dragCtx.origX + dxM;
          var rawY = dragCtx.origY + dyM;
          var bypass = !!e.altKey;
          var gx = null, gy = null;
          var newX = snapVal(rawX, bypass);
          var newY = snapVal(rawY, bypass);
          if (!bypass && alignSnapEnabled) {
            var others = ensureBenchItems().filter(function (b) { return b.id !== dragCtx.item.id; });
            var curR = getBenchRect(dragCtx.item);
            var tol = 0.2;
            for (var oi = 0; oi < others.length; oi++) {
              var or = getBenchRect(others[oi]);
              if (gx === null) {
                if (Math.abs(rawX - or.x) <= tol) { newX = or.x; gx = or.x; }
                else if (Math.abs((rawX + curR.w) - (or.x + or.w)) <= tol) { newX = +(or.x + or.w - curR.w).toFixed(2); gx = or.x + or.w; }
                else if (Math.abs((rawX + curR.w / 2) - (or.x + or.w / 2)) <= tol) { newX = +(or.x + or.w / 2 - curR.w / 2).toFixed(2); gx = or.x + or.w / 2; }
              }
              if (gy === null) {
                if (Math.abs(rawY - or.y) <= tol) { newY = or.y; gy = or.y; }
                else if (Math.abs((rawY + curR.h) - (or.y + or.h)) <= tol) { newY = +(or.y + or.h - curR.h).toFixed(2); gy = or.y + or.h; }
                else if (Math.abs((rawY + curR.h / 2) - (or.y + or.h / 2)) <= tol) { newY = +(or.y + or.h / 2 - curR.h / 2).toFixed(2); gy = or.y + or.h / 2; }
              }
            }
          }
          activeAlignGuide = (gx !== null || gy !== null) ? { xM: gx, yM: gy } : null;
          dragCtx.item.xM = newX;
          dragCtx.item.yM = newY;
          syncMountedEquipmentForBench(dragCtx.item);
          recalculateAll();
        } else if (dragCtx.mode === "resize") {
          var rot = (dragCtx.item.rotationDeg || 0) % 180 !== 0;
          if (dragCtx.handle === "e" || dragCtx.handle === "se") {
            if (rot) dragCtx.item.widthM = Math.max(0.5, snapVal(dragCtx.origW + dxM));
            else dragCtx.item.lengthM = Math.max(0.6, snapVal(dragCtx.origL + dxM));
          }
          if (dragCtx.handle === "s" || dragCtx.handle === "se") {
            if (rot) dragCtx.item.lengthM = Math.max(0.6, snapVal(dragCtx.origL + dyM));
            else dragCtx.item.widthM = Math.max(0.5, snapVal(dragCtx.origW + dyM));
          }
          recalculateAll();
        }
      });

      var endDrag = function () {
        if (dragCtx && dragCtx.mode === "moveBio" && dragCtx.moved) {
          var bio = ensureBioIpm();
          var mapKey = dragCtx.kind === "pest" ? "pests" : "preds";
          var map = bio[mapKey];
          var items = ensureBenchItems();
          var ex = dragCtx.entry.xM, ey = dragCtx.entry.yM;
          var targetBench = items.find(function (b) {
            var r = getBenchRect(b);
            return ex >= r.x && ex <= r.x + r.w && ey >= r.y && ey <= r.y + r.h;
          });
          if (targetBench && targetBench.id !== dragCtx.benchId && map[dragCtx.benchId]) {
            map[targetBench.id] = dragCtx.entry;
            delete map[dragCtx.benchId];
            selectedBioSpot = { kind: dragCtx.kind, benchId: targetBench.id };
            recalculateAll();
          }
        }
        if (stage) stage.classList.remove("is-panning");
        if (activeAlignGuide) {
          activeAlignGuide = null;
          recalculateAll();
        }
        dragCtx = null;
      };
      svg.addEventListener("pointerup", endDrag);
      svg.addEventListener("pointercancel", endDrag);

      svg.addEventListener("wheel", function (e) {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        var delta = e.deltaY < 0 ? 0.15 : -0.15;
        canvasZoom = Math.max(0.6, Math.min(3, +(canvasZoom + delta).toFixed(2)));
        recalculateAll();
      }, { passive: false });
    }

    // Keyboard shortcuts (when not typing in form fields)
    document.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redoStudio();
        else undoStudio();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redoStudio();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedBioSpot) {
          e.preventDefault();
          pushUndoSnapshot();
          var bioDel = ensureBioIpm();
          var delMap = bioDel[selectedBioSpot.kind === "pest" ? "pests" : "preds"];
          if (delMap && delMap[selectedBioSpot.benchId]) {
            delete delMap[selectedBioSpot.benchId];
          }
          selectedBioSpot = null;
          recalculateAll();
        } else if (selectedEquipId) {
          e.preventDefault();
          pushUndoSnapshot();
          state.equipment = ensureEquipment().filter(function (x) { return x.id !== selectedEquipId; });
          selectedEquipId = null;
          recalculateAll();
          showToast("Deleted equipment item.");
        } else if (selectedBenchId) {
          e.preventDefault();
          deleteSelectedBench();
        }
      } else if (e.key.toLowerCase() === "r" && !e.ctrlKey && !e.metaKey) {
        if (selectedEquipId) {
          e.preventDefault();
          var eqR = ensureEquipment().find(function (x) { return x.id === selectedEquipId; });
          if (eqR) {
            pushUndoSnapshot();
            eqR.rotationDeg = ((eqR.rotationDeg || 0) + 45) % 360;
            recalculateAll();
          }
        } else if (selectedBenchId) {
          e.preventDefault();
          rotateSelectedBench();
        }
      } else if (e.key.toLowerCase() === "d" && !e.ctrlKey && !e.metaKey) {
        if (selectedEquipId) {
          e.preventDefault();
          var eqD = ensureEquipment().find(function (x) { return x.id === selectedEquipId; });
          if (eqD) {
            pushUndoSnapshot();
            var copy = deepClone(eqD);
            copy.id = "eq-" + copy.type + "-" + Date.now().toString(36).slice(-4);
            copy.xM = snapVal(Math.min(state.site.lengthM - 0.5, (copy.xM || 1) + 0.75));
            copy.yM = snapVal(Math.min(state.site.widthM * state.site.bays - 0.5, (copy.yM || 1) + 0.75));
            copy.label = (copy.label || copy.type) + " copy";
            ensureEquipment().push(copy);
            selectedEquipId = copy.id;
            recalculateAll();
          }
        } else if (selectedBenchId) {
          e.preventDefault();
          duplicateSelectedBench();
        }
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (!studioLocked && (selectedEquipId || selectedBenchId)) {
          var stepM = e.shiftKey ? 0.5 : 0.05;
          var dx = e.key === "ArrowLeft" ? -stepM : (e.key === "ArrowRight" ? stepM : 0);
          var dy = e.key === "ArrowUp" ? -stepM : (e.key === "ArrowDown" ? stepM : 0);
          var maxX = Math.max(2, state.site.lengthM);
          var maxY = Math.max(2, state.site.widthM * state.site.bays);
          if (selectedEquipId) {
            var eqN = ensureEquipment().find(function (x) { return x.id === selectedEquipId; });
            if (eqN && !eqN.locked) {
              e.preventDefault();
              eqN.xM = Math.max(0.25, Math.min(maxX - 0.25, +(eqN.xM + dx).toFixed(2)));
              eqN.yM = Math.max(0.25, Math.min(maxY - 0.25, +(eqN.yM + dy).toFixed(2)));
              recalculateAll();
            }
          } else if (selectedBenchId) {
            var bN = ensureBenchItems().find(function (x) { return x.id === selectedBenchId; });
            if (bN && !bN.locked) {
              e.preventDefault();
              bN.xM = Math.max(0, Math.min(maxX - bN.lengthM, +(bN.xM + dx).toFixed(2)));
              bN.yM = Math.max(0, Math.min(maxY - bN.widthM, +(bN.yM + dy).toFixed(2)));
              syncMountedEquipmentForBench(bN);
              recalculateAll();
            }
          }
        }
      } else if (e.key === "Escape") {
        if (selectedBenchId || selectedEquipId) {
          selectedBenchId = null;
          selectedEquipId = null;
          recalculateAll();
        }
      }
    });
  }

  var SALT_UNIT_FACTORS = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };
  var SALT_UNIT_META = {
    g: { step: "50", decimals: 0, label: "Grams (g)" },
    kg: { step: "0.05", decimals: 2, label: "Kilograms (kg)" },
    oz: { step: "1", decimals: 1, label: "Ounces (oz)" },
    lb: { step: "0.1", decimals: 2, label: "Pounds (lb)" },
    "g/L": { step: "0.5", decimals: 2, label: "Stock concentration (g/L)" },
    ppm: { step: "1", decimals: 1, label: "Final diluted feed (ppm / mg/L)" }
  };

  function getSaltUnit() {
    var u = state && state.fertigation && state.fertigation.saltUnit;
    return SALT_UNIT_META[u] ? u : "g";
  }

  function getTankLiters(tankKey) {
    var f = (state && state.fertigation) || {};
    var liters = tankKey === "B" ? Number(f.tankBL) : Number(f.tankAL);
    return liters > 0 ? liters : 200;
  }

  function getInjectorRatio() {
    var r = state && state.fertigation ? Number(state.fertigation.ratio) : 100;
    return r > 0 ? r : 100;
  }

  function gramsToSaltUnit(grams, unit, tankKey) {
    var g = Number(grams) || 0;
    var val;
    if (unit === "g/L") {
      val = g / getTankLiters(tankKey);
    } else if (unit === "ppm") {
      val = (g * 1000) / (getTankLiters(tankKey) * getInjectorRatio());
    } else {
      val = g / (SALT_UNIT_FACTORS[unit] || 1);
    }
    var dec = (SALT_UNIT_META[unit] || SALT_UNIT_META.g).decimals;
    return dec === 0 ? Math.round(val) : Number(val.toFixed(dec));
  }

  function saltUnitToGrams(val, unit, tankKey) {
    var v = Number(val) || 0;
    if (unit === "g/L") {
      return v * getTankLiters(tankKey);
    }
    if (unit === "ppm") {
      return (v * getTankLiters(tankKey) * getInjectorRatio()) / 1000;
    }
    return v * (SALT_UNIT_FACTORS[unit] || 1);
  }

  function syncSaltUnitButtons() {
    var unit = getSaltUnit();
    var group = $("fertSaltUnitGroup");
    if (!group) return;
    group.querySelectorAll("[data-salt-unit]").forEach(function (btn) {
      var active = btn.getAttribute("data-salt-unit") === unit;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function renderSaltRows() {
    syncSaltUnitButtons();
    renderOneTankRows("fertTankARows", state.fertigation.tankARows, "A");
    renderOneTankRows("fertTankBRows", state.fertigation.tankBRows, "B");
  }

  function renderOneTankRows(containerId, rows, tankKey) {
    var el = $(containerId);
    if (!el) return;
    var unit = getSaltUnit();
    var meta = SALT_UNIT_META[unit] || SALT_UNIT_META.g;
    el.innerHTML = rows.map(function (row, idx) {
      var displayVal = gramsToSaltUnit(row.amountG || 0, unit, tankKey);
      return (
        '<div class="ghd-salt-row">' +
        '  <input type="text" class="ghd-input" value="' + escapeHtml(row.name) + '" data-tank="' + tankKey + '" data-idx="' + idx + '" data-field="name" aria-label="Salt name" />' +
        '  <div class="ghd-salt-amt-wrap">' +
        '    <input type="number" class="ghd-input" value="' + displayVal + '" min="0" step="' + meta.step + '" data-tank="' + tankKey + '" data-idx="' + idx + '" data-field="amountG" aria-label="' + meta.label + '" />' +
        '    <span class="ghd-salt-unit-tag" aria-hidden="true">' + unit + "</span>" +
        "  </div>" +
        '  <button type="button" class="ghd-btn ghd-btn-sm" data-remove-tank="' + tankKey + '" data-idx="' + idx + '" aria-label="Remove salt">&times;</button>' +
        "</div>"
      );
    }).join("");
  }

  function formatBioChip(raw) {
    // Format: "Latin Name **(Common Name)**"
    var match = String(raw).match(/^([^*]+?)\s*\*\*\(([^)]+)\)\*\*/);
    var latin = match ? match[1].trim() : raw;
    var common = match ? match[2].trim() : "";
    return '<button type="button" class="ghd-bio-chip wcpp-token wcpp-token--bio wcpp-token--sm" data-wcpp-entity="bio" data-wcpp-id="' + escapeHtml(latin) + '"><em>' + escapeHtml(latin) + "</em>" + (common ? " <strong>(" + escapeHtml(common) + ")</strong>" : "") + "</button>";
  }

  function renderIpmAndLog(siteM, climM) {
    var d = getData();
    var crop = getActiveCrop();

    // Climate-triggered alerts
    var alerts = [];
    if (climM.vpd < 0.45 || state.climate.rhPct >= 85) {
      alerts.push({ cls: "is-danger", title: "Botrytis & Fungal Disease Risk", body: "Low VPD (" + climM.vpd.toFixed(2) + " kPa) / High RH (" + state.climate.rhPct + "%) promotes Botrytis cinerea and downy mildew. Increase minimum pipe heat and horizontal airflow (HAF)." });
    }
    if (climM.vpd > 1.4 || (state.climate.airTempC >= 26 && state.climate.rhPct <= 55)) {
      alerts.push({ cls: "is-amber", title: "Spider Mite & Thrips Pressure", body: "Warm, dry canopy (VPD " + climM.vpd.toFixed(2) + " kPa, " + state.climate.airTempC + " °C) accelerates Two-Spotted Spider Mites and Western Flower Thrips. Release Phytoseiulus persimilis / Amblyseius swirskii early." });
    }
    if (state.fertigation.waterTempC >= 22) {
      alerts.push({ cls: "is-danger", title: "Warm Root-Zone Pythium & Fungus Gnat Risk", body: "Irrigation water at " + state.fertigation.waterTempC.toFixed(1) + " °C reduces dissolved O₂ and favours Pythium root rot and Fungus Gnats. Shade tanks and apply Stratiolaelaps scimitus." });
    }
    if (!alerts.length) {
      alerts.push({ cls: "", title: "Climate Within Balanced IPM Range", body: "Current VPD (" + climM.vpd.toFixed(2) + " kPa), RH (" + state.climate.rhPct + "%), and irrigation water (" + state.fertigation.waterTempC.toFixed(1) + " °C) are well-balanced. Maintain weekly yellow/blue sticky-card scouting." });
    }
    var ipmAlertsEl = $("ipmClimateAlerts");
    ipmAlertsEl.innerHTML = alerts.map(function (a) {
      return '<div class="ghd-callout ' + a.cls + '" data-wcpp-autolink="bio"><strong>' + escapeHtml(a.title) + ":</strong> " + escapeHtml(a.body) + "</div>";
    }).join("");

    // Bumblebee pollination & UV-A glazing check
    var beeEl = $("ipmBeeCallout");
    if (crop.excludeBees) {
      beeEl.className = "ghd-callout is-danger";
      beeEl.innerHTML = "<strong>Exclude Bumblebees (" + escapeHtml(crop.name) + "):</strong> Parthenocarpic greenhouse cucumbers set fruit without pollination. Bee visits cause swollen, seeded, misshapen fruit—screen vents to exclude pollinators.";
    } else if (siteM.glazing && siteM.glazing.uvaBumblebeeOk === false) {
      beeEl.className = "ghd-callout is-amber";
      beeEl.innerHTML = "<strong>UV-A Glazing Warning:</strong> " + escapeHtml(siteM.glazing.name) + " blocks UV-A spectrum needed by <em>Bombus impatiens</em> for navigation. Consider UV-transmitting glazing or hive placement near clear roof panels.";
    } else {
      beeEl.className = "ghd-callout";
      beeEl.innerHTML = "<strong>Bumblebee Compatible:</strong> " + escapeHtml(siteM.glazing ? siteM.glazing.name : "Current glazing") + " supports bumblebee orientation. " + escapeHtml(crop.pollinationNote || "Monitor buzz-pollination bruising on open blossoms weekly.");
    }
    if (window.WCPPEntities && typeof window.WCPPEntities.autolink === "function") {
      window.WCPPEntities.autolink(ipmAlertsEl);
      beeEl.setAttribute("data-wcpp-autolink", "bio");
      delete beeEl.dataset.wcppAutolinked;
      window.WCPPEntities.autolink(beeEl);
    }

    // Live Biocontrol Matches from bios_base.json
    var liveBiosEl = $("ipmLiveBiosWrap");
    if (liveBiosEl) {
      if (!liveBios.length) {
        liveBiosEl.innerHTML = '<span class="ghd-muted">Loading live biocontrol database…</span>';
      } else {
        var cropKey = String(crop.commonName || crop.name || "").toLowerCase().split("(")[0].trim();
        var cropWord = cropKey.split(/\s+/)[0] || cropKey;
        var bioTextLower = String(crop.biocontrolText || "").toLowerCase();
        var matches = liveBios.filter(function (b) {
          var sci = String(b.scientificName || "").toLowerCase();
          var cropsStr = Array.isArray(b.crops) ? b.crops.join(" ").toLowerCase() : String(b.crops || "").toLowerCase();
          if (bioTextLower && sci && bioTextLower.indexOf(sci) !== -1) return true;
          if (cropKey && cropsStr.indexOf(cropKey) !== -1) return true;
          if (cropWord && cropWord.length >= 4 && cropsStr.indexOf(cropWord) !== -1) return true;
          return false;
        }).slice(0, 8);
        if (!matches.length) {
          matches = liveBios.filter(function (b) {
            return /persimilis|swirskii|formosa|colemani|scimitus|cucumeris/i.test(String(b.scientificName || ""));
          }).slice(0, 6);
        }
        liveBiosEl.innerHTML = matches.map(function (b) {
          var sci = b.scientificName || b.id || "Biocontrol Agent";
          var isPest = /pest/i.test(b.category || "");
          var cat = b.category ? " · " + b.category : "";
          return '<button type="button" class="ghd-bio-chip wcpp-token wcpp-token--' + (isPest ? "pest" : "bio") + ' wcpp-token--sm" data-wcpp-entity="bio" data-wcpp-id="' + escapeHtml(b.id || sci) + '">' +
            "<em>" + escapeHtml(sci) + "</em>" + escapeHtml(cat) + "</button>";
        }).join("");
      }
    }

    // IPM matrix
    $("ipmMatrixList").innerHTML = (d.ipmMatrix || []).map(function (item) {
      return (
        '<article class="ghd-ipm-card">' +
        '  <h3><button type="button" class="wcpp-token wcpp-token--pest" data-wcpp-entity="bio" data-wcpp-id="' + escapeHtml(item.pest) + '">' + escapeHtml(item.pest) + "</button></h3>" +
        '  <div class="ghd-bio-chips">' + (item.beneficials || []).map(formatBioChip).join("") + "</div>" +
        '  <p class="ghd-ipm-meta"><strong>Sticky Cards:</strong> ' + escapeHtml(item.stickyCardThreshold) + "</p>" +
        '  <p class="ghd-ipm-meta"><strong>Climate Trigger:</strong> ' + escapeHtml(item.climateTrigger) + "</p>" +
        "</article>"
      );
    }).join("");

    // Crop Measurement Notebook & Spreadsheet
    renderNotebookSummary();
    var tbody = $("ghdCropLogBody");
    if (!cropLog.length) {
      tbody.innerHTML = '<tr><td colspan="12" class="ghd-muted">No measurements logged yet. Click <strong>+ Log Measurement</strong>, <strong>Import CSV</strong>, or <button type="button" id="logLoadSampleBtn" class="ghd-btn ghd-btn-sm" style="margin-left:4px;">Load 4-Week Sample</button></td></tr>';
    } else {
      tbody.innerHTML = cropLog.map(function (row, i) {
        var vpdVal = row.vpd !== undefined ? row.vpd : (row.climate || "");
        var ecVal = row.ec !== undefined ? row.ec : (row.fert || "");
        var phVal = row.ph !== undefined ? row.ph : "";
        return (
          "<tr>" +
          "<td><strong>W" + escapeHtml(row.week) + "</strong></td>" +
          '<td><input type="date" class="ghd-sheet-inp ghd-sheet-date" value="' + escapeHtml(row.date || "") + '" data-log-idx="' + i + '" data-log-field="date" aria-label="Date" /></td>' +
          '<td><input type="text" class="ghd-sheet-inp" value="' + escapeHtml(row.crop || "") + '" data-log-idx="' + i + '" data-log-field="crop" aria-label="Crop or bench" /></td>' +
          '<td><input type="number" step="0.5" class="ghd-sheet-inp ghd-sheet-num" value="' + escapeHtml(row.heightCm != null ? row.heightCm : "") + '" placeholder="—" data-log-idx="' + i + '" data-log-field="heightCm" aria-label="Height cm" /></td>' +
          '<td><input type="number" step="0.5" class="ghd-sheet-inp ghd-sheet-num" value="' + escapeHtml(row.stemMm != null ? row.stemMm : "") + '" placeholder="—" data-log-idx="' + i + '" data-log-field="stemMm" aria-label="Stem diameter mm" /></td>' +
          '<td><input type="number" step="1" class="ghd-sheet-inp ghd-sheet-num" value="' + escapeHtml(row.trussCount != null ? row.trussCount : "") + '" placeholder="—" data-log-idx="' + i + '" data-log-field="trussCount" aria-label="Truss or leaf count" /></td>' +
          '<td><input type="text" class="ghd-sheet-inp ghd-sheet-num" value="' + escapeHtml(vpdVal) + '" data-log-idx="' + i + '" data-log-field="vpd" aria-label="VPD kPa" /></td>' +
          '<td><input type="text" class="ghd-sheet-inp" value="' + escapeHtml(ecVal) + '" data-log-idx="' + i + '" data-log-field="ec" aria-label="EC" /></td>' +
          '<td><input type="number" step="0.1" class="ghd-sheet-inp ghd-sheet-num" value="' + escapeHtml(phVal) + '" placeholder="—" data-log-idx="' + i + '" data-log-field="ph" aria-label="pH" /></td>' +
          '<td><input type="number" step="0.1" class="ghd-sheet-inp ghd-sheet-num" value="' + escapeHtml(row.yieldKg != null ? row.yieldKg : "") + '" placeholder="—" data-log-idx="' + i + '" data-log-field="yieldKg" aria-label="Yield kg" /></td>' +
          '<td><input type="text" class="ghd-sheet-inp ghd-sheet-notes" value="' + escapeHtml(row.notes || "") + '" data-log-idx="' + i + '" data-log-field="notes" aria-label="Notes and IPM" /></td>' +
          '<td><button type="button" class="ghd-btn ghd-btn-sm" data-log-del="' + i + '" aria-label="Delete row"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></td>' +
          "</tr>"
        );
      }).join("");
    }
  }

  function renderNotebookSummary() {
    var sumEl = $("ghdNotebookSummary");
    if (!sumEl) return;
    if (!cropLog.length) {
      sumEl.hidden = true;
      return;
    }
    sumEl.hidden = false;
    var heights = cropLog.map(function (r) { return parseFloat(r.heightCm); }).filter(function (n) { return isFinite(n) && n > 0; });
    var totalYield = cropLog.reduce(function (s, r) { var y = parseFloat(r.yieldKg); return s + (isFinite(y) ? y : 0); }, 0);
    var growthStr = "—";
    if (heights.length >= 2) {
      var avgGrow = (heights[heights.length - 1] - heights[0]) / (heights.length - 1);
      growthStr = (avgGrow >= 0 ? "+" : "") + avgGrow.toFixed(1) + " cm/wk";
    } else if (heights.length === 1) {
      growthStr = heights[0].toFixed(1) + " cm";
    }
    var spark = "";
    if (heights.length >= 2) {
      var minH = Math.min.apply(null, heights);
      var maxH = Math.max.apply(null, heights);
      var span = Math.max(1, maxH - minH);
      var w = 110, h = 24;
      var pts = heights.map(function (v, idx) {
        return ((idx / (heights.length - 1)) * w).toFixed(1) + "," + (h - ((v - minH) / span) * (h - 4) - 2).toFixed(1);
      }).join(" ");
      spark = '<svg width="110" height="24" viewBox="0 0 110 24" aria-label="Crop height growth trend"><polyline fill="none" stroke="#16a34a" stroke-width="2" points="' + pts + '"/></svg>';
    }
    var stems = cropLog.map(function (r) { return parseFloat(r.stemMm); }).filter(function (n) { return isFinite(n) && n > 0; });
    var balanceHtml = "";
    if (stems.length) {
      var lastStem = stems[stems.length - 1];
      var balLabel = lastStem < 9 ? "Generative (Thin)" : (lastStem <= 12 ? "Balanced" : "Vegetative (Bullish)");
      var balColor = lastStem < 9 ? "#d97706" : (lastStem <= 12 ? "#15803d" : "#2d6a4f");
      balanceHtml = ' · Head Balance: <strong style="color:' + balColor + '">' + balLabel + ' (' + lastStem.toFixed(1) + ' mm)</strong>';
    }
    sumEl.innerHTML =
      '<div><strong>' + cropLog.length + '</strong> entr' + (cropLog.length === 1 ? 'y' : 'ies') +
      ' · Growth: <strong>' + growthStr + '</strong>' +
      ' · Total Yield: <strong>' + totalYield.toFixed(1) + ' kg</strong>' + balanceHtml + '</div>' +
      '<div style="display:flex;align-items:center;gap:8px;">' + spark + '<span class="ghd-muted">Auto-saved locally · Click Upload to Profile to sync</span></div>';
  }

  function recalculateAll() {
    var d = getData();
    var crop = getActiveCrop();
    var siteM = computeSiteMetrics();
    var benchM = computeBenchMetrics(siteM);
    var lightM = computeLightingMetrics(siteM);
    var climM = computeClimateMetrics();

    // Top KPI Strip
    $("kpiFootprint").textContent = fmtArea(siteM.footprintM2);
    $("kpiVolume").textContent = "Volume: " + fmtVol(siteM.volumeM3);
    $("kpiInsidePar").textContent = siteM.effectiveParPct.toFixed(0) + "% PAR";
    $("kpiSolarDli").textContent = "Solar DLI: " + siteM.insideSolarDli.toFixed(1) + " mol/m²/d";
    $("kpiBenchEff").textContent = benchM.efficiencyPct.toFixed(0) + "% Eff.";
    $("kpiCapacity").textContent = benchM.totalUnits.toLocaleString() + " units (" + benchM.totalPlants.toLocaleString() + " plants)";
    $("kpiTotalDli").textContent = lightM.totalDli.toFixed(1) + " mol/m²/d";
    $("kpiDliTarget").textContent = "Target: " + crop.targetDliMin + "–" + crop.targetDliMax + " (" + crop.name.split(" ")[0] + ")";
    $("kpiVpd").textContent = climM.vpd.toFixed(2) + " kPa VPD";
    $("kpiWaterTemp").textContent = "Water: " + state.fertigation.waterTempC.toFixed(1) + " °C";
    var dliCard = $("kpiTotalDli") && $("kpiTotalDli").closest(".ghd-kpi-card");
    if (dliCard) {
      dliCard.classList.remove("is-ok", "is-warn", "is-danger");
      dliCard.classList.add(lightM.totalDli >= crop.targetDliMin ? "is-ok" : (lightM.totalDli >= crop.targetDliMin * 0.7 ? "is-warn" : "is-danger"));
    }
    var vpdCard = $("kpiVpd") && $("kpiVpd").closest(".ghd-kpi-card");
    if (vpdCard) {
      vpdCard.classList.remove("is-ok", "is-warn", "is-danger");
      vpdCard.classList.add((climM.vpd >= 0.6 && climM.vpd <= 1.3) ? "is-ok" : ((climM.vpd >= 0.4 && climM.vpd <= 1.6) ? "is-warn" : "is-danger"));
    }

    // Tab 1 Site labels & callouts
    var rot = state.site.rotationDeg;
    var orientLabel = (rot >= 65 && rot <= 115) ? "E–W Ridge" : (rot <= 25 || rot >= 155) ? "N–S Ridge" : "Diagonal";
    $("siteRotationLabel").textContent = rot + "° (" + orientLabel + ")";
    $("siteFramingLossLabel").textContent = state.site.framingLossPct + "%";
    $("siteMonthLabel").textContent = MONTHS[state.site.month - 1];
    if ($("siteDayLabel")) $("siteDayLabel").textContent = String(state.site.day || 15);
    $("siteHourLabel").textContent = String(state.site.hour).padStart(2, "0") + ":00";
    var isDailyView = state.site.sunView !== "monthly";
    if ($("siteDayField")) $("siteDayField").hidden = !isDailyView;
    document.querySelectorAll("[data-sun-view]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-sun-view") === (isDailyView ? "daily" : "monthly") ? "true" : "false");
    });
    var inlineSolar = $("ghdSolarInlineBar");
    if (inlineSolar) {
      inlineSolar.hidden = (activeHeatmap !== "solar" && activeHeatmap !== "total");
      var inRange = $("ghdSolarInlineRange");
      var inVal = $("ghdSolarInlineVal");
      if (inRange) {
        inRange.min = isDailyView ? "5" : "1";
        inRange.max = isDailyView ? "21" : "12";
        inRange.value = String(isDailyView ? state.site.hour : state.site.month);
      }
      if (inVal) {
        inVal.textContent = isDailyView ? (String(state.site.hour).padStart(2, "0") + ":00") : MONTHS[state.site.month - 1].slice(0, 3);
      }
    }
    var sitePlayBtn = $("siteSunPlayBtn");
    if (sitePlayBtn && !sunPlayTimer) {
      var spSpan = sitePlayBtn.querySelector("span");
      if (spSpan) spSpan.textContent = isDailyView ? "Play Day" : "Play Year";
    }

    var orientEl = $("siteOrientationCallout");
    if (state.site.bays > 1 && orientLabel === "E–W Ridge") {
      orientEl.className = "ghd-callout is-amber";
      orientEl.innerHTML = "<strong>BC Multi-Span Orientation Tip (~49°N):</strong> Gutter-connected ranges (" + state.site.bays + " bays) perform best oriented <strong>N–S (0° or 180°)</strong> so gutter shadows sweep evenly across crops instead of lingering on one row.";
    } else if (state.site.bays === 1 && orientLabel === "N–S Ridge") {
      orientEl.className = "ghd-callout is-amber";
      orientEl.innerHTML = "<strong>BC Single-Span Orientation Tip (~49°N):</strong> Standalone houses above 49°N capture more low-angle winter sun when oriented <strong>E–W (90°)</strong>.";
    } else {
      orientEl.className = "ghd-callout";
      orientEl.innerHTML = "<strong>Orientation Match:</strong> " + escapeHtml(siteM.structure ? siteM.structure.bcOrientationTip : "Well-aligned for coastal BC solar angles.");
    }

    $("siteStructureNotes").innerHTML =
      "<strong>Snow &amp; Wind:</strong> " + escapeHtml(siteM.structure ? siteM.structure.snowWindNote : "") +
      "<br><strong>Glazing:</strong> " + escapeHtml(siteM.glazing ? (siteM.glazing.name + " — IR: " + siteM.glazing.irRetention + "; Lifespan: " + siteM.glazing.lifespanYears) : "");

    $("siteSolarStats").innerHTML =
      '<div class="ghd-stat-box"><span>Effective Inside PAR</span><strong>' + siteM.effectiveParPct.toFixed(1) + '%</strong></div>' +
      '<div class="ghd-stat-box"><span>Estimated Inside DLI</span><strong>' + siteM.insideSolarDli.toFixed(1) + ' mol/m²/d</strong></div>' +
      '<div class="ghd-stat-box"><span>Instant Inside PPFD</span><strong>' + siteM.instantPpfdIn + ' µmol/m²/s</strong></div>' +
      '<div class="ghd-stat-box"><span>Solar Elevation</span><strong>' + siteM.solarAltDeg.toFixed(1) + '°</strong></div>';

    renderSiteCompassSvg(siteM);
    renderSolarChartSvg(siteM, lightM);

    // Tab 2 Benches
    $("floorplanBadge").textContent = benchM.efficiencyPct.toFixed(1) + "% Bench Efficiency";
    $("benchCapacityStats").innerHTML =
      '<div class="ghd-stat-box"><span>Productive Bench Area</span><strong>' + fmtArea(benchM.totalBenchArea) + '</strong></div>' +
      '<div class="ghd-stat-box"><span>Units per Bench</span><strong>' + benchM.unitsPerBench.toLocaleString() + '</strong></div>' +
      '<div class="ghd-stat-box"><span>Total House Units</span><strong>' + benchM.totalUnits.toLocaleString() + '</strong></div>' +
      '<div class="ghd-stat-box"><span>Total Plants / Cells</span><strong>' + benchM.totalPlants.toLocaleString() + '</strong></div>';
    var yEl = $("benchYieldStats");
    if (yEl) {
      var cn = String((crop && crop.name) || "").toLowerCase();
      // Conservative BC greenhouse yield & wholesale/direct farmgate CAD benchmarks
      var kgPerM2 = 18, cadPerKg = 4.5, cyclesPerYr = 1;
      if (/cucumber/.test(cn)) { kgPerM2 = 42; cadPerKg = 3.6; cyclesPerYr = 2; }
      else if (/tomato/.test(cn)) { kgPerM2 = 48; cadPerKg = 4.2; cyclesPerYr = 1; }
      else if (/pepper/.test(cn)) { kgPerM2 = 26; cadPerKg = 5.0; cyclesPerYr = 1; }
      else if (/lettuce|greens|spinach|micro/.test(cn)) { kgPerM2 = 6.5; cadPerKg = 11.0; cyclesPerYr = 8; }
      else if (/basil|herb|cilantro|mint/.test(cn)) { kgPerM2 = 5.0; cadPerKg = 16.0; cyclesPerYr = 6; }
      else if (/strawberr/.test(cn)) { kgPerM2 = 12; cadPerKg = 9.5; cyclesPerYr = 1; }
      else if (/ornamental|bedding|poinsettia|native|plug|nursery/.test(cn)) { kgPerM2 = 0; }
      if (kgPerM2 > 0) {
        var annualKg = benchM.totalBenchArea * kgPerM2 * cyclesPerYr;
        var annualRev = annualKg * cadPerKg;
        var revPerM2 = benchM.totalBenchArea > 0 ? (annualRev / benchM.totalBenchArea) : 0;
        yEl.innerHTML =
          '<div class="ghd-stat-box"><span>Est. Annual Yield (' + cyclesPerYr + ' cycle' + (cyclesPerYr > 1 ? 's' : '') + ')</span><strong>' + Math.round(annualKg).toLocaleString() + ' kg (' + Math.round(annualKg * 2.2046).toLocaleString() + ' lb)</strong></div>' +
          '<div class="ghd-stat-box"><span>Benchmark Rate (BC)</span><strong>$' + cadPerKg.toFixed(2) + ' CAD / kg</strong></div>' +
          '<div class="ghd-stat-box"><span>Est. Gross Farmgate</span><strong>$' + Math.round(annualRev).toLocaleString() + ' / yr</strong></div>' +
          '<div class="ghd-stat-box"><span>Gross Revenue / m²</span><strong>$' + Math.round(revPerM2).toLocaleString() + ' / m²</strong></div>';
      } else {
        var unitPrice = state.benches.containerMode === "trays" ? 18 : 6.5;
        var turnRev = benchM.totalUnits * unitPrice;
        yEl.innerHTML =
          '<div class="ghd-stat-box"><span>Sellable Units / Turn</span><strong>' + benchM.totalUnits.toLocaleString() + ' units</strong></div>' +
          '<div class="ghd-stat-box"><span>Benchmark Wholesale</span><strong>$' + unitPrice.toFixed(2) + ' CAD / unit</strong></div>' +
          '<div class="ghd-stat-box"><span>Est. Gross per Turn</span><strong>$' + Math.round(turnRev).toLocaleString() + ' CAD</strong></div>' +
          '<div class="ghd-stat-box"><span>Gross / m² per Turn</span><strong>$' + Math.round(benchM.totalBenchArea > 0 ? turnRev / benchM.totalBenchArea : 0).toLocaleString() + ' / m²</strong></div>';
      }
    }
    var activeBench = d.benches.find(function (x) { return x.id === state.benches.typeId; });
    $("benchNotes").textContent = activeBench ? activeBench.notes : "";
    renderFloorplanSvg(siteM, benchM);
    renderLiveGauges(siteM, benchM, lightM, climM);

    // Tab 3 Lighting
    $("lightDimLabel").textContent = state.lighting.dimPct + "%";
    $("lightTotalDliLabel").textContent = lightM.totalDli.toFixed(1) + " mol/m²/d";
    $("lightCropTargetLabel").textContent = crop.targetDliMin + "–" + crop.targetDliMax + " mol/m²/d";
    var maxScale = Math.max(crop.targetDliMax * 1.25, lightM.totalDli, 10);
    $("dliBarSolar").style.width = Math.min(100, (siteM.insideSolarDli / maxScale) * 100).toFixed(1) + "%";
    $("dliBarSupp").style.width = Math.min(100, (lightM.addedDli / maxScale) * 100).toFixed(1) + "%";

    $("lightResultStats").innerHTML =
      '<div class="ghd-stat-box"><span>Supplemental PPFD</span><strong>' + Math.round(lightM.ppfd) + ' µmol/m²/s</strong></div>' +
      '<div class="ghd-stat-box"><span>Added Light DLI</span><strong>+' + lightM.addedDli.toFixed(1) + ' mol/m²/d</strong></div>' +
      '<div class="ghd-stat-box"><span>Daily Energy</span><strong>' + lightM.dailyKwh.toFixed(1) + ' kWh/d</strong></div>' +
      '<div class="ghd-stat-box"><span>Est. BC Hydro Cost</span><strong>$' + lightM.dailyCost.toFixed(2) + '/day</strong></div>';

    var lightEl = $("lightAdviceCallout");
    if (lightM.totalDli < crop.targetDliMin) {
      lightEl.className = "ghd-callout is-amber";
      lightEl.innerHTML = "<strong>Below Target DLI:</strong> Short by " + (crop.targetDliMin - lightM.totalDli).toFixed(1) + " mol/m²/d for " + escapeHtml(crop.name) + ". Increase fixture count, photoperiod, or dimming %.";
    } else if (lightM.totalDli > crop.targetDliMax) {
      lightEl.className = "ghd-callout";
      lightEl.innerHTML = "<strong>Above Target DLI:</strong> You can dim fixtures or shorten photoperiod to save approximately $" + (lightM.dailyCost * 0.25).toFixed(2) + "/day in BC Hydro charges.";
    } else {
      lightEl.className = "ghd-callout";
      lightEl.innerHTML = "<strong>On Target:</strong> Combined solar + supplemental DLI hits the optimal " + crop.targetDliMin + "–" + crop.targetDliMax + " mol/m²/d window for " + escapeHtml(crop.name) + ".";
    }
    var activeLight = d.lighting.find(function (x) { return x.id === state.lighting.typeId; });
    $("lightTechNotes").textContent = activeLight
      ? (activeLight.id === "custom" ? activeLight.bestUse : (activeLight.bestUse + " (R:FR " + activeLight.rFrRatio + ", Lifespan " + activeLight.lifespan + ")"))
      : "";

    // Tab 4 Climate
    $("climVpdStats").innerHTML =
      '<div class="ghd-stat-box"><span>Leaf VPD</span><strong>' + climM.vpd.toFixed(2) + ' kPa</strong></div>' +
      '<div class="ghd-stat-box"><span>Dew Point</span><strong>' + climM.dewPointC.toFixed(1) + ' °C (' + (climM.dewMarginC >= 0 ? "+" : "") + climM.dewMarginC.toFixed(1) + '° margin)</strong></div>' +
      '<div class="ghd-stat-box"><span>Humidity Deficit</span><strong>' + climM.hd.toFixed(1) + ' g/m³</strong></div>' +
      '<div class="ghd-stat-box"><span>Crop CO₂ Target</span><strong>' + (crop.co2TargetPpm || 900) + ' ppm</strong></div>';

    var vpdEl = $("climVpdCallout");
    if (climM.vpd < 0.4) {
      vpdEl.className = "ghd-callout is-danger";
      vpdEl.innerHTML = "<strong>Low VPD (&lt;0.4 kPa):</strong> Transpiration stalled—high risk of Botrytis and calcium tipburn. Dehumidify with heat + vent purge.";
    } else if (climM.vpd > 1.35) {
      vpdEl.className = "ghd-callout is-amber";
      vpdEl.innerHTML = "<strong>High VPD (&gt;1.35 kPa):</strong> Excessive water loss may close stomata and slow photosynthesis. Use fogging/misting or shade screen.";
    } else {
      vpdEl.className = "ghd-callout";
      vpdEl.innerHTML = "<strong>Optimal Transpiration Zone (0.4–1.35 kPa):</strong> Active nutrient uptake and healthy stomatal conductance.";
    }
    renderVpdMatrix();

    var vpdCalcLink = $("ghdOpenVpdCalcLink");
    if (vpdCalcLink) {
      var cName = (crop && (crop.commonName || crop.name)) || "";
      vpdCalcLink.href = "/calculators.html?calc=vpd&temp=" + encodeURIComponent(state.climate.airTempC) + "&rh=" + encodeURIComponent(state.climate.rhPct) + (cName ? "&crop=" + encodeURIComponent(cName) : "");
    }

    var co2El = $("climCo2Callout");
    var co2StatsEl = $("climCo2Stats");
    if (co2StatsEl) {
      var co2Ppm = Number(state.climate.co2Ppm || 420);
      var deltaPpm = Math.max(0, co2Ppm - 420);
      // 1 ppm CO2 ≈ 1.83 mg/m³; 0.5 ACH infiltration + crop photosynthetic uptake during dayHours
      var infilKgHr = (deltaPpm * 1.83e-6) * siteM.volumeM3 * 0.5;
      var uptakeKgHr = deltaPpm > 0 ? (benchM.totalBenchArea * 0.0022 * Math.min(1.5, lightM.totalDli / 18)) : 0;
      var injKgHr = deltaPpm > 0 ? (infilKgHr + uptakeKgHr) : 0;
      var ventLockout = state.climate.airTempC >= 26 && deltaPpm > 0;
      var dayHrs = Math.max(4, Number(state.climate.dayHours || 12));
      var dailyKg = ventLockout ? 0 : (injKgHr * dayHrs);
      var dailyCo2Cost = dailyKg * 0.85; // ~$0.85/kg bulk liquid CO2 in BC
      var yieldLiftPct = (deltaPpm > 0 && !ventLockout)
        ? Math.min(25, Math.round((deltaPpm / 600) * 20 * Math.min(1.1, lightM.totalDli / 16)))
        : 0;
      co2StatsEl.innerHTML =
        '<div class="ghd-stat-box"><span>CO₂ Injection Rate</span><strong>' + (ventLockout ? 'Paused (Vents Open)' : (injKgHr.toFixed(2) + ' kg/hr')) + '</strong></div>' +
        '<div class="ghd-stat-box"><span>Daily CO₂ Use</span><strong>' + dailyKg.toFixed(1) + ' kg/day</strong></div>' +
        '<div class="ghd-stat-box"><span>Est. CO₂ Cost (BC)</span><strong>$' + dailyCo2Cost.toFixed(2) + '/day</strong></div>' +
        '<div class="ghd-stat-box"><span>Est. Yield Lift</span><strong>+' + yieldLiftPct + '%</strong></div>';
    }
    var ventStatsEl = $("climVentStats");
    if (ventStatsEl) {
      var targetCfm = siteM.volumeM3 * 35.3147; // 1.0 air change/min summer target
      var eqAll = ensureEquipment();
      var placedCfm = eqAll.filter(function (x) { return x && x.type === "exhaust"; }).reduce(function (s, x) { return s + Number(x.cfm || 10500); }, 0);
      var fansNeeded = Math.max(1, Math.ceil(targetCfm / 10500));
      // 6-inch CELdek pad ≈ 350 fpm face velocity
      var padAreaFt2 = targetCfm / 350;
      var padAreaM2 = padAreaFt2 * 0.092903;
      var natVentM2 = siteM.footprintM2 * 0.18; // 18% passive roof/sidewall opening
      ventStatsEl.innerHTML =
        '<div class="ghd-stat-box"><span>Target Exhaust (1 ACH/min)</span><strong>' + Math.round(targetCfm).toLocaleString() + ' CFM (' + fansNeeded + ' × 36" fans)</strong></div>' +
        '<div class="ghd-stat-box"><span>Canvas Exhaust Placed</span><strong>' + (placedCfm > 0 ? (Math.round(placedCfm).toLocaleString() + ' CFM (' + Math.round((placedCfm / Math.max(1, targetCfm)) * 100) + '%)') : '0 CFM (click Auto-Vent & Pad)') + '</strong></div>' +
        '<div class="ghd-stat-box"><span>6" Wet Pad Area</span><strong>' + padAreaM2.toFixed(1) + ' m² (' + Math.round(padAreaFt2) + ' ft²)</strong></div>' +
        '<div class="ghd-stat-box"><span>Passive Vent Area (18%)</span><strong>' + fmtArea(natVentM2) + '</strong></div>';
    }
    var co2 = state.climate.co2Ppm;
    if (co2 >= 2000) {
      co2El.className = "ghd-callout is-danger";
      co2El.innerHTML = "<strong>CO₂ Toxicity &amp; Worker Safety Guardrail:</strong> " + co2 + " ppm exceeds crop phytotoxicity thresholds and approaches occupational exposure limits. Reduce to ≤" + (crop.co2MaxPpm || 1200) + " ppm and interlock with roof vents.";
    } else if (co2 > (crop.co2MaxPpm || 1200)) {
      co2El.className = "ghd-callout is-amber";
      co2El.innerHTML = "<strong>Above Crop Max CO₂:</strong> " + co2 + " ppm exceeds recommended ceiling (" + (crop.co2MaxPpm || 1200) + " ppm) for " + escapeHtml(crop.name) + ".";
    } else {
      co2El.className = "ghd-callout";
      co2El.innerHTML = "<strong>CO₂ Enrichment Safe:</strong> Target " + co2 + " ppm during lit hours with vents &lt;10% open; ambient outdoor air is ~420 ppm.";
    }

    $("climDifStats").innerHTML =
      '<div class="ghd-stat-box"><span>24h Mean Temp</span><strong>' + climM.mean24h.toFixed(1) + ' °C</strong></div>' +
      '<div class="ghd-stat-box"><span>DIF (Day − Night)</span><strong>' + (climM.dif >= 0 ? "+" : "") + climM.dif.toFixed(1) + ' °C</strong></div>' +
      '<div class="ghd-stat-box"><span>Pre-Dawn DIP</span><strong>−' + state.climate.dipDropC.toFixed(1) + ' °C (2h)</strong></div>';

    var difEl = $("climDifCallout");
    difEl.className = "ghd-callout";
    difEl.innerHTML = climM.dif > 3
      ? "<strong>Positive DIF (+" + climM.dif.toFixed(1) + " °C):</strong> Encourages stem elongation. Use a 2–4 °C pre-dawn DIP for compact floriculture crops."
      : "<strong>Zero / Negative DIF (" + climM.dif.toFixed(1) + " °C):</strong> Promotes compact internodes and sturdy stems without chemical PGRs.";

    // Tab 5 Fertigation
    var wt = state.fertigation.waterTempC;
    $("fertWaterTempLabel").textContent = wt.toFixed(1) + " °C";
    var wtEl = $("fertWaterTempCallout");
    var wtGuide = d.waterTempGuide || [];
    var wtMatch = wt < 10 ? wtGuide[0] : wt < 18 ? wtGuide[1] : wt <= 21.5 ? wtGuide[2] : wtGuide[3];
    if (wtMatch) {
      wtEl.className = "ghd-callout" + (wtMatch.status === "danger" ? " is-danger" : wtMatch.status === "caution" ? " is-amber" : "");
      wtEl.innerHTML = "<strong>Water Temp (" + escapeHtml(wtMatch.rangeC) + " — " + escapeHtml(wtMatch.label) + "):</strong> " + escapeHtml(wtMatch.detail);
    }

    var ecDiff = state.fertigation.drainEc - state.fertigation.dripEc;
    var acidMlPer1000L = Math.max(0, Math.round((state.fertigation.alkalinityPpm - 50) * 1.4));
    var drainEl = $("fertDrainCallout");
    drainEl.className = "ghd-callout" + (ecDiff > 1.0 || state.fertigation.overdrainPct < 15 ? " is-amber" : "");
    drainEl.innerHTML =
      "<strong>Drain Diagnostics:</strong> Drain EC is " + (ecDiff >= 0 ? "+" : "") + ecDiff.toFixed(1) + " mS/cm vs. dripper (" + state.fertigation.overdrainPct + "% overdrain; target 20–30%). " +
      "Raw alkalinity " + state.fertigation.alkalinityPpm + " ppm CaCO₃ → est. ~" + acidMlPer1000L + " mL 38% nitric acid per 1,000 L to neutralize bicarbonates.";

    // Radiation-triggered daily irrigation & water budget (BC greenhouse rule: ~1 shot / 2.2 DLI)
    var wbEl = $("fertWaterBudgetStats");
    if (wbEl) {
      var shotsPerDay = Math.max(2, Math.round(lightM.totalDli / 2.2));
      var mlPerUnitShot = state.benches.containerMode === "trays" ? 240 : 110;
      var overdrainMult = 1 + (Math.max(0, state.fertigation.overdrainPct || 0) / 100);
      var dailyL = (benchM.totalUnits * shotsPerDay * mlPerUnitShot * overdrainMult) / 1000;
      var runoffL = dailyL - (dailyL / overdrainMult);
      // 1,000 L stock tank at 1:100 injection ratio delivers 100,000 L of diluted feed
      var tankDays = dailyL > 0 ? (100000 / dailyL) : 0;
      wbEl.innerHTML =
        '<div class="ghd-stat-box"><span>Radiation Shots / Day</span><strong>' + shotsPerDay + ' shots (~' + mlPerUnitShot + ' mL/unit)</strong></div>' +
        '<div class="ghd-stat-box"><span>Daily Feed Demand</span><strong>' + Math.round(dailyL).toLocaleString() + ' L/d (' + Math.round(dailyL * 0.26417).toLocaleString() + ' gal)</strong></div>' +
        '<div class="ghd-stat-box"><span>Est. Drain Runoff</span><strong>' + Math.round(runoffL).toLocaleString() + ' L/d (' + state.fertigation.overdrainPct + '%)</strong></div>' +
        '<div class="ghd-stat-box"><span>1,000 L Stock Tank (1:100)</span><strong>' + (tankDays >= 1 ? (tankDays.toFixed(1) + ' days') : '< 1 day') + '</strong></div>';
    }

    var activePreset = d.fertigationPresets.find(function (p) { return p.id === state.fertigation.presetId; });
    $("fertPresetNotes").textContent = activePreset ? (activePreset.notes + " Target EC: " + activePreset.targetEc + " | Target pH: " + activePreset.targetPh) : "";

    var defList = DEFICIENCY_DATA[state.fertigation.defMode] || DEFICIENCY_DATA.mobile;
    $("fertDeficiencyList").innerHTML = defList.map(function (item) {
      return '<div class="ghd-def-item"><strong>' + escapeHtml(item.nutrient) + "</strong>" + escapeHtml(item.symptom) + "</div>";
    }).join("");

    // Tab 6 IPM & Crop Log
    renderIpmAndLog(siteM, climM);
    renderSeasonalDliChart(siteM, lightM);
    renderHeatingEstimator(siteM);
    renderElectricalPlanner(lightM);
    renderAnnualOpex(siteM, lightM);
    if (typeof window._ghdRefreshOpenModal === "function") window._ghdRefreshOpenModal();
  }

  function renderVpdMatrix() {
    var wrap = $("climVpdMatrixWrap");
    if (!wrap) return;
    var c = state.climate;
    var offset = Number(c.leafOffsetC || 0);
    var temps = [16, 18, 20, 22, 24, 26, 28, 30];
    var rhs = [45, 55, 65, 70, 75, 80, 85];
    var nearestT = temps.reduce(function (best, t) { return Math.abs(t - c.airTempC) < Math.abs(best - c.airTempC) ? t : best; }, temps[0]);
    var nearestRh = rhs.reduce(function (best, r) { return Math.abs(r - c.rhPct) < Math.abs(best - c.rhPct) ? r : best; }, rhs[0]);

    var html = '<table class="ghd-vpd-table"><thead><tr><th>°C \\ RH</th>' +
      rhs.map(function (r) { return "<th>" + r + "%</th>"; }).join("") +
      "</tr></thead><tbody>";
    temps.forEach(function (t) {
      html += "<tr><th>" + t + "°</th>";
      rhs.forEach(function (r) {
        var svpAir = 0.6108 * Math.exp((17.27 * t) / (t + 237.3));
        var avpAir = svpAir * (r / 100);
        var lt = t + offset;
        var svpLeaf = 0.6108 * Math.exp((17.27 * lt) / (lt + 237.3));
        var v = Math.max(0, svpLeaf - avpAir);
        var bg = "#bbf7d0", fg = "#14532d";
        if (v < 0.4) { bg = "#bfdbfe"; fg = "#1e3a8a"; }
        else if (v < 0.6) { bg = "#d9f99d"; fg = "#365314"; }
        else if (v <= 1.3) { bg = "#bbf7d0"; fg = "#14532d"; }
        else if (v <= 1.6) { bg = "#fde68a"; fg = "#78350f"; }
        else { bg = "#fecaca"; fg = "#7f1d1d"; }
        var isAct = (t === nearestT && r === nearestRh);
        html += '<td><button type="button" class="ghd-vpd-cell' + (isAct ? " is-active" : "") + '" data-vpd-t="' + t + '" data-vpd-rh="' + r + '" style="background:' + bg + ';color:' + fg + '" title="Set ' + t + '°C and ' + r + '% RH (' + v.toFixed(2) + ' kPa)">' + v.toFixed(2) + "</button></td>";
      });
      html += "</tr>";
    });
    html += "</tbody></table>";
    wrap.innerHTML = html;
  }

  function renderSeasonalDliChart(siteM, lightM) {
    var wrap = $("lightSeasonalDliWrap");
    if (!wrap) return;
    var crop = getActiveCrop();
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    // Representative South Coastal BC (49°N) outdoor horizontal solar DLI (mol/m²/d)
    var outdoorDli = [5.2, 9.8, 17.5, 27.0, 36.5, 42.0, 44.5, 37.5, 25.5, 13.8, 6.2, 4.4];
    var trans = Math.max(0.25, Math.min(0.95, (siteM.effectiveParPct || 65) / 100));
    var suppDli = Number((lightM && lightM.addedDli) || 0);
    var targetMin = Number(crop.targetDliMin || 15);
    var targetMax = Number(crop.targetDliMax || 25);
    var maxY = Math.max(40, targetMax + 6, Math.ceil(Math.max.apply(null, outdoorDli) * trans + suppDli + 2));

    var W = 680, H = 220, padL = 38, padR = 14, padT = 16, padB = 30;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var barW = (plotW / 12) * 0.62;
    var yOf = function (v) { return padT + plotH - (Math.min(v, maxY) / maxY) * plotH; };

    var deficitMonths = 0;
    var barsSvg = months.map(function (m, i) {
      var sol = +(outdoorDli[i] * trans).toFixed(1);
      var tot = +(sol + suppDli).toFixed(1);
      if (tot < targetMin) deficitMonths++;
      var x = padL + i * (plotW / 12) + ((plotW / 12) - barW) / 2;
      var ySol = yOf(sol);
      var hSol = padT + plotH - ySol;
      var yTot = yOf(tot);
      var hSupp = Math.max(0, ySol - yTot);
      return (
        '<rect x="' + x.toFixed(1) + '" y="' + ySol.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + hSol.toFixed(1) + '" rx="3" fill="#2d6a4f" opacity="0.88"><title>' + m + ": Solar " + sol + " + Supp " + suppDli.toFixed(1) + " = " + tot + " mol/m²/d</title></rect>" +
        (hSupp > 0.5 ? '<rect x="' + x.toFixed(1) + '" y="' + yTot.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + hSupp.toFixed(1) + '" rx="2" fill="#d97706" opacity="0.88"><title>' + m + " Supplemental: +" + suppDli.toFixed(1) + " mol/m²/d</title></rect>" : "") +
        '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10.5" fill="currentColor" opacity="0.8">' + m + "</text>"
      );
    }).join("");

    var yTMin = yOf(targetMin);
    var yTMax = yOf(targetMax);
    var gridTicks = [0, 10, 20, 30, 40].filter(function (t) { return t <= maxY; }).map(function (t) {
      var y = yOf(t);
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="currentColor" stroke-opacity="0.12" />' +
        '<text x="' + (padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="currentColor" opacity="0.65">' + t + "</text>";
    }).join("");

    wrap.innerHTML =
      '<svg viewBox="0 0 ' + W + " " + H + '" style="width:100%;max-width:760px;height:auto;display:block;" role="img" aria-label="12-month South Coastal BC inside DLI chart">' +
      gridTicks +
      '<rect x="' + padL + '" y="' + yTMax.toFixed(1) + '" width="' + plotW + '" height="' + Math.max(2, yTMin - yTMax).toFixed(1) + '" fill="#16a34a" opacity="0.10" />' +
      '<line x1="' + padL + '" y1="' + yTMin.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yTMin.toFixed(1) + '" stroke="#15803d" stroke-width="1.5" stroke-dasharray="5,4" />' +
      barsSvg +
      "</svg>";

    var sumEl = $("lightSeasonalSummary");
    if (sumEl) {
      sumEl.textContent = "Target " + targetMin + "–" + targetMax + " mol/m²/d · " +
        (deficitMonths === 0 ? "Target met all 12 months" : deficitMonths + " winter/shoulder months below minimum target");
    }
  }

  function renderHeatingEstimator(siteM) {
    var statsEl = $("heatResultStats");
    var advEl = $("heatAdviceCallout");
    if (!statsEl || !advEl) return;
    var outEl = $("heatOutdoorC");
    var curtEl = $("heatCurtain");
    var fuelEl = $("heatFuel");
    var outdoorC = outEl ? Number(outEl.value) : -5;
    if (!isFinite(outdoorC)) outdoorC = -5;
    var curtainFactor = curtEl ? Number(curtEl.value) : 0.65;
    if (!isFinite(curtainFactor)) curtainFactor = 0.65;
    var fuel = fuelEl ? fuelEl.value : "ng";

    var nightC = Number(state.climate.nightTempC || 16);
    var deltaT = Math.max(0, nightC - outdoorC);
    var w = Number(state.site.widthM || 10) * Number(state.site.bays || 1);
    var l = Number(state.site.lengthM || 20);
    var gh = Number(state.site.gutterHeightM || 3.5);
    var rh = Number(state.site.ridgeHeightM || 5.0);
    var roofSlope = Math.sqrt(Math.pow((Number(state.site.widthM || 10) / 2), 2) + Math.pow(Math.max(0.5, rh - gh), 2));
    var roofArea = roofSlope * 2 * l * Number(state.site.bays || 1);
    var wallArea = 2 * (w + l) * gh + Number(state.site.bays || 1) * Number(state.site.widthM || 10) * Math.max(0.5, rh - gh);
    var surfaceArea = roofArea + wallArea;
    var volM3 = Number(siteM.volumeM3 || (w * l * ((gh + rh) / 2)));

    // Glazing U-value (W/m²·K)
    var gId = String(state.site.glazingId || "").toLowerCase();
    var uVal = (siteM.glazing && typeof siteM.glazing.uValue === "number") ? siteM.glazing.uValue : 4.0;
    if (!(siteM.glazing && typeof siteM.glazing.uValue === "number")) {
      if (gId.indexOf("single-glass") !== -1) uVal = 6.2;
      else if (gId.indexOf("double-poly") !== -1) uVal = 3.8;
      else if (gId.indexOf("polycarb") !== -1 || gId.indexOf("twinwall") !== -1) uVal = 3.3;
      else if (gId.indexOf("acrylic") !== -1) uVal = 3.0;
    }

    var condW = surfaceArea * uVal * deltaT * curtainFactor;
    var infilW = 0.33 * 0.75 * volM3 * deltaT; // 0.75 ACH
    var peakKw = (condW + infilW) / 1000;
    var peakBtuHr = peakKw * 3412.14;
    var recBtuHr = peakBtuHr * 1.15;

    // 12-hour cold night average at 65% of peak ΔT
    var nightKwh = peakKw * 12 * 0.65;
    var nightCost = 0;
    if (fuel === "ng") {
      // 1 kWh = 0.0036 GJ; 85% boiler eff; FortisBC ~$11.50/GJ
      nightCost = (nightKwh * 0.0036 / 0.85) * 11.5;
    } else if (fuel === "hp") {
      nightCost = (nightKwh / 2.8) * 0.14;
    } else {
      nightCost = nightKwh * 0.14;
    }

    statsEl.innerHTML =
      '<div class="ghd-stat-box"><span>Peak Heating Load</span><strong>' + Math.round(peakBtuHr).toLocaleString() + " BTU/hr (" + peakKw.toFixed(1) + " kW)</strong></div>" +
      '<div class="ghd-stat-box"><span>Recommended Heater (+15%)</span><strong>' + Math.round(recBtuHr).toLocaleString() + " BTU/hr</strong></div>" +
      '<div class="ghd-stat-box"><span>Est. Cold-Night Fuel Cost</span><strong>$' + nightCost.toFixed(2) + " / night</strong></div>" +
      '<div class="ghd-stat-box"><span>Envelope Surface / U-Value</span><strong>' + Math.round(surfaceArea) + " m² · U=" + uVal.toFixed(1) + " W/m²K</strong></div>";

    advEl.className = "ghd-callout" + (curtainFactor >= 0.99 ? " is-amber" : "");
    advEl.innerHTML =
      "<strong>Thermal Efficiency Tip:</strong> At ΔT = " + deltaT.toFixed(1) + " °C (" + nightC + " °C inside vs. " + outdoorC + " °C outside), " +
      (curtainFactor >= 0.99
        ? "adding a single nocturnal thermal screen cuts peak boiler load and winter fuel bills by ~35%."
        : "your thermal curtain saves ~" + Math.round((1 - curtainFactor) * 100) + "% on conductive roof/wall heat loss overnight.");
  }

  function renderElectricalPlanner(lightM) {
    var statsEl = $("elecResultStats");
    var advEl = $("elecAdviceCallout");
    if (!statsEl || !advEl) return;

    var eqList = ensureEquipment();
    var canvasFans = eqList.filter(function (x) { return x && (x.type === "haf" || x.type === "exhaust"); }).length;
    var fansQty = Math.max(canvasFans, Number(($("elecFansQty") && $("elecFansQty").value) || 0));
    var matsW = Math.max(0, Number(($("elecHeatMatsW") && $("elecHeatMatsW").value) || 0));
    var pumpsW = Math.max(0, Number(($("elecPumpsW") && $("elecPumpsW").value) || 0));
    var humidW = Math.max(0, Number(($("elecHumidW") && $("elecHumidW").value) || 0));
    var heater240W = Math.max(0, Number(($("elecHeater240W") && $("elecHeater240W").value) || 0));
    var altHumid = Boolean($("elecAltHumid") && $("elecAltHumid").checked);

    var lightW = Math.max(0, Number((lightM && lightM.totalActiveWatts) || (lightM && lightM.totalKw ? lightM.totalKw * 1000 : 0)));
    var controlsW = 25;
    var fansW = fansQty * 35;

    // 120V loads: fans + mats + pumps + controls + (humidifier if not alternating or if heater is 0) + lights if < 1500W
    var lightsOn240 = lightW >= 1500;
    var load120W = fansW + matsW + pumpsW + controlsW + (lightsOn240 ? 0 : lightW) + (altHumid && heater240W > 0 ? 0 : humidW);
    var load240W = heater240W + (lightsOn240 ? lightW : 0);

    var amps120 = load120W / 120;
    var amps240 = load240W / 240;
    // CEC 80% continuous-duty rule: 15A breaker = 12A continuous; 20A breaker = 16A continuous
    var circuits15A120 = Math.max(1, Math.ceil(amps120 / 12));
    var circuits20A240 = load240W > 0 ? Math.ceil(amps240 / 16) : 0;
    var totalPeakW = Math.max(load120W + load240W, fansW + matsW + pumpsW + controlsW + lightW + humidW);
    var minSubpanelA = Math.max(30, Math.ceil((totalPeakW / 240) / 0.8 / 10) * 10);

    statsEl.innerHTML =
      '<div class="ghd-stat-box"><span>120 V Continuous Load</span><strong>' + Math.round(load120W).toLocaleString() + " W (" + amps120.toFixed(1) + " A)</strong></div>" +
      '<div class="ghd-stat-box"><span>240 V Dedicated Load</span><strong>' + Math.round(load240W).toLocaleString() + " W (" + amps240.toFixed(1) + " A)</strong></div>" +
      '<div class="ghd-stat-box"><span>Recommended Circuits (80% Rule)</span><strong>' + circuits15A120 + " × 15A (120V)" + (circuits20A240 ? " + " + circuits20A240 + " × 20A (240V)" : "") + "</strong></div>" +
      '<div class="ghd-stat-box"><span>Suggested Sub-Panel Feed</span><strong>' + minSubpanelA + " A @ 240 V</strong></div>";

    advEl.className = "ghd-callout";
    advEl.innerHTML =
      "<strong>Wet-Location &amp; CEC Note:</strong> Greenhouse receptacles require <strong>GFCI protection</strong> and weatherproof in-use covers. " +
      (lightsOn240
        ? "Your supplemental lighting (" + (lightW / 1000).toFixed(1) + " kW) is allocated to 240 V to halve amperage draw."
        : "Keep pumps and heat mats on separate GFCI circuits from fans/controls so a single trip never halts ventilation.");
  }

  function renderAnnualOpex(siteM, lightM) {
    var el = $("annualOpexStats");
    if (!el) return;
    // Supplemental lighting: ~180 low-light BC days/year (Oct–Mar)
    var annualLightCost = (lightM ? lightM.dailyCost : 0) * 180;
    // Heating: ~160 heating nights/year in South Coastal BC at ~55% of design cold-night cost
    var outEl = $("heatOutdoorC");
    var curtEl = $("heatCurtain");
    var fuelEl = $("heatFuel");
    var outdoorC = outEl ? (Number(outEl.value) || -5) : -5;
    var curtainFactor = curtEl ? (Number(curtEl.value) || 0.65) : 0.65;
    var fuel = fuelEl ? fuelEl.value : "ng";
    var deltaT = Math.max(0, Number(state.climate.nightTempC || 16) - outdoorC);
    var w = siteM.totalWidthM, l = siteM.lengthM;
    var gh = Number(state.site.gutterHeightM || 3.5), rh = Number(state.site.ridgeHeightM || 5.0);
    var roofSlope = Math.sqrt(Math.pow(Number(state.site.widthM || 10) / 2, 2) + Math.pow(Math.max(0.5, rh - gh), 2));
    var surf = roofSlope * 2 * l * Number(state.site.bays || 1) + 2 * (w + l) * gh;
    var peakKw = (surf * 3.8 * deltaT * curtainFactor + 0.33 * 0.75 * siteM.volumeM3 * deltaT) / 1000;
    var nightKwh = peakKw * 12 * 0.65;
    var coldNightCost = fuel === "ng" ? (nightKwh * 0.0036 / 0.85) * 11.5 : (fuel === "hp" ? (nightKwh / 2.8) * 0.14 : nightKwh * 0.14);
    var annualHeatCost = coldNightCost * 160 * 0.55;
    // CO2 enrichment: ~180 closed-vent days/year
    var deltaPpm = Math.max(0, Number(state.climate.co2Ppm || 420) - 420);
    var annualCo2Cost = deltaPpm > 0 ? ((deltaPpm * 1.83e-6 * siteM.volumeM3 * 0.5 * Number(state.climate.dayHours || 12)) * 0.85 * 180) : 0;
    var totalAnnual = annualLightCost + annualHeatCost + annualCo2Cost;
    var perM2 = siteM.footprintM2 > 0 ? (totalAnnual / siteM.footprintM2) : 0;
    el.innerHTML =
      '<div class="ghd-stat-box"><span>Lighting (180 d/yr)</span><strong>$' + Math.round(annualLightCost).toLocaleString() + '/yr</strong></div>' +
      '<div class="ghd-stat-box"><span>Heating (160 nts/yr)</span><strong>$' + Math.round(annualHeatCost).toLocaleString() + '/yr</strong></div>' +
      '<div class="ghd-stat-box"><span>CO₂ Enrichment</span><strong>$' + Math.round(annualCo2Cost).toLocaleString() + '/yr</strong></div>' +
      '<div class="ghd-stat-box"><span>Total Energy Intensity</span><strong>$' + Math.round(totalAnnual).toLocaleString() + '/yr ($' + perM2.toFixed(0) + '/m²)</strong></div>';
  }

  // ---- MAP & SOLAR OVERLAY ----
  function toggleSatelliteMap() {
    var btn = $("siteLoadMapBtn");
    var host = $("ghdGoogleMapHost");
    var fallback = $("ghdMapFallback");
    var status = $("siteMapStatus");

    if (mapActive) {
      mapActive = false;
      btn.setAttribute("aria-pressed", "false");
      host.hidden = true;
      fallback.hidden = false;
      status.textContent = "Satellite map hidden. Showing BC 49°N solar orientation model.";
      return;
    }

    if (!window.WCPPGardenMapOverlay) {
      status.textContent = "Map overlay module unavailable.";
      return;
    }

    status.textContent = "Loading satellite map...";
    window.WCPPGardenMapOverlay.fetchMapConfig()
      .then(function (cfg) {
        if (!cfg || !cfg.enabled || !cfg.browserKey) {
          throw new Error("Satellite imagery requires a configured Google Maps key on plantproject.ca.");
        }
        return window.WCPPGardenMapOverlay.ensureGoogleMapsLoaded(cfg.browserKey);
      })
      .then(function () {
        host.hidden = false;
        fallback.hidden = true;
        window.WCPPGardenMapOverlay.mountOrSyncMap(host, {
          lat: state.site.lat,
          lon: state.site.lon,
          zoom: 19
        });
        mapActive = true;
        btn.setAttribute("aria-pressed", "true");
        status.textContent = "Satellite map active at " + state.site.lat.toFixed(4) + ", " + state.site.lon.toFixed(4) + ".";
      })
      .catch(function (err) {
        host.hidden = true;
        fallback.hidden = false;
        btn.setAttribute("aria-pressed", "false");
        status.textContent = err.message || "Satellite map unavailable offline; using BC 49°N solar model.";
      });
  }

  function toggleSolarShadeLayer() {
    var btn = $("siteLoadSolarBtn");
    var status = $("siteMapStatus");
    var access = getAccess();
    if (!access.allowed) {
      status.textContent = "Upgrade or start your 5-day preview to load Solar Shade layers.";
      return;
    }
    if (solarActive) {
      solarActive = false;
      solarDailyHoursOverride = null;
      btn.setAttribute("aria-pressed", "false");
      if (window.WCPPGardenSolarOverlay) window.WCPPGardenSolarOverlay.clearGroundOverlay();
      status.textContent = "Solar Shade layer cleared.";
      recalculateAll();
      return;
    }
    if (!window.WCPPGardenSolarOverlay) {
      status.textContent = "Solar overlay module unavailable.";
      return;
    }
    status.textContent = "Requesting /api/solar/data-layers...";
    window.WCPPGardenSolarOverlay.loadSolarSession(state.site.lat, state.site.lon, 50)
      .then(function () {
        solarActive = true;
        btn.setAttribute("aria-pressed", "true");
        var pt = window.WCPPGardenSolarOverlay.inspectPoint(state.site.lat, state.site.lon, state.site.month, state.site.hour);
        if (pt && typeof pt.dailySunHours === "number") {
          solarDailyHoursOverride = pt.dailySunHours;
        }
        status.textContent = "Solar Shade data loaded for " + state.site.lat.toFixed(4) + ", " + state.site.lon.toFixed(4) + ".";
        recalculateAll();
      })
      .catch(function () {
        btn.setAttribute("aria-pressed", "false");
        status.textContent = "Solar API unavailable for this location; using BC 49°N clear-sky solar model.";
      });
  }

  // ---- EVENTS ----
  function bindEvents() {
    // 4-Zone Workspace Navigation (Design · Climate & Sensors · Grow · Plan & Costs)
    var ZONE_PANELS = {
      design: ["panel-benches"],
      climate: ["panel-climate"],
      grow: ["panel-ipm", "panel-fertigation"],
      plan: ["panel-site", "panel-lighting"]
    };
    var LEGACY_TAB_TO_ZONE = {
      site: "plan",
      lighting: "plan",
      benches: "design",
      climate: "climate",
      sensors: "climate",
      fertigation: "grow",
      ipm: "grow"
    };
    function showZone(zoneId, opts) {
      var z = ZONE_PANELS[zoneId] ? zoneId : (LEGACY_TAB_TO_ZONE[zoneId] || "climate");
      var panels = ZONE_PANELS[z];
      document.querySelectorAll(".ghd-tab").forEach(function (t) {
        var on = t.getAttribute("data-zone") === z;
        t.setAttribute("aria-selected", on ? "true" : "false");
      });
      document.querySelectorAll("#ghdDockSlim [data-zone-jump]").forEach(function (b) {
        b.classList.toggle("is-active", b.getAttribute("data-zone-jump") === z);
      });
      document.querySelectorAll(".ghd-panel").forEach(function (p) {
        p.hidden = panels.indexOf(p.id) === -1;
      });
      try { localStorage.setItem("ghd_active_zone", z); } catch (e) {}
      if (opts && opts.scroll) {
        var bar = $("ghdZoneBar");
        if (bar) bar.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
    document.querySelectorAll(".ghd-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        showZone(tab.getAttribute("data-zone") || tab.getAttribute("data-tab"));
      });
    });

    // Live Sensors 3 sub-tabs (Devices · Trends & Alerts · Connect & Automation)
    function showMonTab(tabId) {
      var target = (tabId === "trends" || tabId === "connect") ? tabId : "devices";
      document.querySelectorAll(".ghd-mon-subtab").forEach(function (b) {
        var on = b.getAttribute("data-mon-tab") === target;
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      document.querySelectorAll(".ghd-mon-pane").forEach(function (p) {
        p.hidden = p.id !== "monPane-" + target;
      });
    }
    document.querySelectorAll(".ghd-mon-subtab").forEach(function (btn) {
      btn.addEventListener("click", function () { showMonTab(btn.getAttribute("data-mon-tab")); });
    });

    // Sticky Studio Dock: shrink to slim zone nav when canvas scrolls off-screen
    (function initStudioDock() {
      var dock = $("ghdDock");
      var grid = $("ghdStudioGrid");
      if (dock && grid && "IntersectionObserver" in window) {
        var io = new IntersectionObserver(function (entries) {
          var vis = entries[0] && entries[0].isIntersecting;
          dock.classList.toggle("is-slim", !vis && grid.getBoundingClientRect().bottom < 120);
        }, { threshold: 0, rootMargin: "-110px 0px 0px 0px" });
        io.observe(grid);
      }
      document.querySelectorAll("#ghdDockSlim [data-zone-jump]").forEach(function (b) {
        b.addEventListener("click", function () { showZone(b.getAttribute("data-zone-jump"), { scroll: true }); });
      });
      var jumpTop = document.querySelector("#ghdDockSlim [data-jump-top]");
      if (jumpTop && grid) {
        jumpTop.addEventListener("click", function () { grid.scrollIntoView({ behavior: "smooth", block: "start" }); });
      }
      // Close any open .ghd-menu dropdown on item click, outside click, or Escape
      document.addEventListener("click", function (e) {
        var openMenus = document.querySelectorAll("details.ghd-menu[open]");
        openMenus.forEach(function (m) {
          if (!m.contains(e.target) || e.target.closest(".ghd-menu-item, .ghd-preset-chip")) {
            m.open = false;
          }
        });
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          document.querySelectorAll("details.ghd-menu[open]").forEach(function (m) { m.open = false; });
        }
      });
    })();

    // Collapsible secondary cards inside workspace zones (calm defaults, remembered in localStorage)
    (function initCollapsibleCards() {
      var saved = {};
      try { saved = JSON.parse(localStorage.getItem("wcpp_gh_cards_v1") || "{}") || {}; } catch (e) {}
      document.querySelectorAll("#ghdDrawerPanels .ghd-panel").forEach(function (panel) {
        var cards = Array.prototype.slice.call(panel.querySelectorAll(":scope > .ghd-card, :scope > .ghd-grid-2 > .ghd-card"));
        cards.forEach(function (card, idx) {
          if (card.id === "ghdSensorsCard") return;
          var h2 = card.querySelector(":scope > h2, :scope > .ghd-card-head > h2");
          if (!h2 || card.dataset.ghdCollapsible) return;
          card.dataset.ghdCollapsible = "1";
          var key = panel.id + ":" + idx;
          var isOpen = saved[key] !== undefined ? !!saved[key] : idx === 0;
          var body = document.createElement("div");
          body.className = "ghd-card-body";
          var headerEl = h2.parentElement && h2.parentElement.classList.contains("ghd-card-head") ? h2.parentElement : h2;
          while (headerEl.nextSibling) body.appendChild(headerEl.nextSibling);
          card.appendChild(body);
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "ghd-card-toggle";
          btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
          btn.setAttribute("aria-label", "Toggle " + h2.textContent.trim());
          btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
          headerEl.classList.add("ghd-card-collapsible-head");
          headerEl.appendChild(btn);
          card.classList.toggle("is-collapsed", !isOpen);
          body.hidden = !isOpen;
          function toggleCard() {
            var next = body.hidden;
            body.hidden = !next;
            card.classList.toggle("is-collapsed", !next);
            btn.setAttribute("aria-expanded", next ? "true" : "false");
            saved[key] = next;
            try { localStorage.setItem("wcpp_gh_cards_v1", JSON.stringify(saved)); } catch (err) {}
          }
          headerEl.addEventListener("click", function (ev) {
            if (ev.target.closest("button, a, input, select") && ev.target !== btn && !btn.contains(ev.target)) return;
            toggleCard();
          });
        });
      });
    })();

    // Initial zone from URL hash (#sensors, #zone-*, #tab-*) or saved preference
    (function initInitialZone() {
      var hash = (window.location.hash || "").replace(/^#/, "").toLowerCase();
      var savedZone = null;
      try { savedZone = localStorage.getItem("ghd_active_zone"); } catch (e) {}
      if (hash === "sensors") {
        showZone("climate", { scroll: true });
        showMonTab("devices");
      } else if (hash.indexOf("zone-") === 0) {
        showZone(hash.slice(5), { scroll: true });
      } else if (hash.indexOf("tab-") === 0) {
        showZone(hash.slice(4), { scroll: true });
      } else {
        showZone(savedZone || "climate");
      }
    })();

    // Climate tab sub-navigation (Live Monitor / VPD & CO2 / Temperature & Heating / Power & Costs)
    (function initClimateSubnav() {
      var subtabs = Array.prototype.slice.call(document.querySelectorAll(".ghd-clim-subtab"));
      if (!subtabs.length) return;
      function showClimView(view, focus) {
        var found = subtabs.some(function (t) { return t.getAttribute("data-clim-view") === view; });
        if (!found) view = "monitor";
        subtabs.forEach(function (t) {
          var on = t.getAttribute("data-clim-view") === view;
          t.setAttribute("aria-selected", on ? "true" : "false");
          t.tabIndex = on ? 0 : -1;
          if (on && focus) t.focus();
        });
        document.querySelectorAll(".ghd-clim-view").forEach(function (v) {
          v.hidden = v.id !== "climView-" + view;
        });
        try { localStorage.setItem("ghd_clim_view", view); } catch (e) {}
      }
      subtabs.forEach(function (t, i) {
        t.addEventListener("click", function () { showClimView(t.getAttribute("data-clim-view")); });
        t.addEventListener("keydown", function (e) {
          var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          var next = subtabs[(i + d + subtabs.length) % subtabs.length];
          showClimView(next.getAttribute("data-clim-view"), true);
        });
      });
      var savedView = null;
      try { savedView = localStorage.getItem("ghd_clim_view"); } catch (e) {}
      showClimView(savedView || "monitor");

      // "More" overflow menu: close on item click, outside click, or Escape
      var moreMenu = $("sensorMoreMenu");
      if (moreMenu) {
        moreMenu.addEventListener("click", function (e) {
          if (e.target.closest(".ghd-menu-item")) moreMenu.open = false;
        });
        document.addEventListener("click", function (e) {
          if (moreMenu.open && !moreMenu.contains(e.target)) moreMenu.open = false;
        });
        document.addEventListener("keydown", function (e) {
          if (e.key === "Escape" && moreMenu.open) moreMenu.open = false;
        });
      }
    })();

    // Global toolbar
    $("ghdCropSelect").addEventListener("change", function (e) {
      state.cropId = e.target.value;
      var crop = getActiveCrop();
      if (crop.tempDayC) state.climate.dayTempC = crop.tempDayC;
      if (crop.tempNightC) state.climate.nightTempC = crop.tempNightC;
      if (crop.co2TargetPpm) state.climate.co2Ppm = crop.co2TargetPpm;
      syncInputsFromState();
      recalculateAll();
      saveState(true);
    });

    $("ghdUnitMetric").addEventListener("click", function () {
      state.units = "metric";
      syncInputsFromState();
      recalculateAll();
    });
    $("ghdUnitImperial").addEventListener("click", function () {
      state.units = "imperial";
      syncInputsFromState();
      recalculateAll();
    });

    $("ghdSaveBtn").addEventListener("click", function () { saveState(false); });
    ["heatOutdoorC", "heatCurtain", "heatFuel", "elecFansQty", "elecHeatMatsW", "elecPumpsW", "elecHumidW", "elecHeater240W", "elecAltHumid"].forEach(function (hid) {
      var el = $(hid);
      if (el) {
        el.addEventListener("input", function () { recalculateAll(); });
        el.addEventListener("change", function () { recalculateAll(); });
      }
    });
    var projSel = $("ghdProjectSelect");
    if (projSel) {
      projSel.addEventListener("change", function (e) {
        var pid = e.target.value;
        activeProjectId = pid;
        var delBtn = $("ghdCloudDeleteBtn");
        if (delBtn) delBtn.hidden = !pid;
        if (!pid) {
          if ($("ghdProjectName")) $("ghdProjectName").value = "";
          return;
        }
        fetch("/api/greenhouse/projects/" + encodeURIComponent(pid), { credentials: "same-origin" })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (!data || !data.project || !data.project.state) return;
            state = Object.assign({}, defaultState(), data.project.state);
            if (Array.isArray(state.cropNotebook)) {
              cropLog = state.cropNotebook;
              saveState(true);
            }
            if ($("ghdProjectName")) $("ghdProjectName").value = data.project.name || "";
            syncInputsFromState();
            recalculateAll();
            showToast("Loaded \"" + (data.project.name || "Project") + "\" from cloud.");
          })
          .catch(function () {});
      });
    }
    var cloudSaveBtn = $("ghdCloudSaveBtn");
    if (cloudSaveBtn) {
      cloudSaveBtn.addEventListener("click", function () { saveProjectToCloud(false); });
    }
    var shareBtn = $("ghdShareBtn");
    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        saveProjectToCloud(true).then(function (proj) {
          if (!proj || !proj.shareSlug) return;
          var url = "https://www.plantproject.ca/greenhouse.html?share=" + encodeURIComponent(proj.shareSlug);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(function () {
              showToast("Copied share link: " + url);
            }).catch(function () {
              showToast("Share link: " + url);
            });
          } else {
            showToast("Share link: " + url);
          }
        });
      });
    }
    var cloudDelBtn = $("ghdCloudDeleteBtn");
    if (cloudDelBtn) {
      cloudDelBtn.addEventListener("click", function () {
        if (!activeProjectId) return;
        var pid = activeProjectId;
        fetch("/api/greenhouse/projects/" + encodeURIComponent(pid), {
          method: "DELETE",
          credentials: "same-origin"
        })
          .then(function (r) {
            if (!r.ok) return;
            cloudProjects = cloudProjects.filter(function (p) { return p.id !== pid; });
            activeProjectId = "";
            if ($("ghdProjectName")) $("ghdProjectName").value = "";
            renderCloudProjectSelect();
            showToast("Deleted cloud project.");
          })
          .catch(function () {});
      });
    }
    var copySharedBtn = $("ghdCopySharedBtn");
    if (copySharedBtn) {
      copySharedBtn.addEventListener("click", function () {
        isSharedView = false;
        activeProjectId = "";
        try {
          var cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete("share");
          window.history.replaceState({}, "", cleanUrl.pathname + (cleanUrl.search || "") + (cleanUrl.hash || ""));
        } catch (e) {}
        saveState(true);
        if ($("ghdSharedBanner")) $("ghdSharedBanner").hidden = true;
        renderAccessGate();
        loadCloudProjects();
        var saveCloudBtn = $("ghdSaveCloudBtn");
        if (saveCloudBtn && !saveCloudBtn.disabled && window.WCPPAuth && window.WCPPAuth.user) {
          saveCloudBtn.click();
        }
        showToast("Copied shared design into your workspace!");
      });
    }
    var syncBackBtn = $("ghdSyncBackBtn");
    if (syncBackBtn) {
      syncBackBtn.addEventListener("click", function () {
        if (!linkedGardenBlock) return;
        try {
          var activeCrop = getActiveCrop();
          localStorage.setItem("wcpp_gh_bridge_return_v1", JSON.stringify({
            blockId: linkedGardenBlock.blockId,
            widthM: state.site.widthM,
            lengthM: state.site.lengthM,
            rotationDeg: state.site.rotationDeg,
            cropName: activeCrop ? (activeCrop.commonName || activeCrop.name) : "",
            updatedAt: Date.now()
          }));
          showToast("Synced " + state.site.widthM + " m × " + state.site.lengthM + " m back to " + (linkedGardenBlock.name || "Garden Bed Designer") + ".");
        } catch (_) {}
      });
    }
    $("ghdResetBtn").addEventListener("click", function () {
      localStorage.removeItem(STORAGE_KEY);
      state = null;
      loadState();
      syncInputsFromState();
      recalculateAll();
      showToast("Reset to default BC greenhouse profile.");
    });

    $("ghdExportJsonBtn").addEventListener("click", function () {
      var blob = new Blob([JSON.stringify({ state: state, cropLog: cropLog }, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "greenhouse-plan.json";
      a.click();
      URL.revokeObjectURL(a.href);
    });

    $("ghdImportJsonInput").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(String(reader.result || "{}"));
          if (parsed.state) state = parsed.state;
          if (Array.isArray(parsed.cropLog)) cropLog = parsed.cropLog;
          syncInputsFromState();
          recalculateAll();
          saveState(true);
          showToast("Greenhouse plan loaded from JSON.");
        } catch (err) {
          showToast("Invalid JSON file.");
        }
      };
      reader.readAsText(file);
    });

    // Tab 1 Site
    $("siteStructure").addEventListener("change", function (e) {
      var d = getData();
      var st = d.structures.find(function (x) { return x.id === e.target.value; });
      state.site.structureId = e.target.value;
      if (st) {
        state.site.widthM = st.defaultWidthM;
        state.site.lengthM = st.defaultLengthM;
        state.site.gutterHeightM = st.gutterHeightM;
        state.site.ridgeHeightM = st.ridgeHeightM;
        state.site.framingLossPct = Math.round(st.framingShadeLoss * 100);
      }
      syncInputsFromState();
      recalculateAll();
    });

    $("siteFramingPreset").addEventListener("change", function (e) {
      var d = getData();
      var fp = d.framingPresets.find(function (x) { return x.id === e.target.value; });
      state.site.framingPresetId = e.target.value;
      if (fp) state.site.framingLossPct = Math.round(fp.shadeLoss * 100);
      syncInputsFromState();
      recalculateAll();
    });

    [
      ["siteBays", "bays", true], ["siteWidth", "widthM", false], ["siteLength", "lengthM", false],
      ["siteGutterH", "gutterHeightM", false], ["siteRidgeH", "ridgeHeightM", false],
      ["siteRotation", "rotationDeg", true], ["siteFramingLoss", "framingLossPct", true],
      ["siteMonth", "month", true], ["siteDay", "day", true], ["siteHour", "hour", true]
    ].forEach(function (pair) {
      var el = $(pair[0]);
      if (!el) return;
      el.addEventListener("input", function (e) {
        stopSunPlay();
        var v = pair[2] ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
        if (!isNaN(v)) state.site[pair[1]] = v;
        recalculateAll();
      });
    });

    // Daily / Monthly Solar View toggles, Play/Pause animation, Today, & Chart Clicks
    function stopSunPlay() {
      if (sunPlayTimer) {
        clearInterval(sunPlayTimer);
        sunPlayTimer = null;
      }
      var isDaily = state.site.sunView !== "monthly";
      ["siteSunPlayBtn", "ghdSolarInlinePlay"].forEach(function (id) {
        var b = $(id);
        if (!b) return;
        b.setAttribute("aria-pressed", "false");
        var sp = b.querySelector("span");
        if (sp) sp.textContent = id === "siteSunPlayBtn" ? (isDaily ? "Play Day" : "Play Year") : "Play";
      });
    }
    function toggleSunPlay() {
      if (sunPlayTimer) {
        stopSunPlay();
        return;
      }
      ["siteSunPlayBtn", "ghdSolarInlinePlay"].forEach(function (id) {
        var b = $(id);
        if (!b) return;
        b.setAttribute("aria-pressed", "true");
        var sp = b.querySelector("span");
        if (sp) sp.textContent = "Pause";
      });
      sunPlayTimer = setInterval(function () {
        if (state.site.sunView === "monthly") {
          state.site.month = (state.site.month % 12) + 1;
        } else {
          state.site.hour = state.site.hour >= 21 ? 5 : (state.site.hour + 1);
        }
        syncInputsFromState();
        recalculateAll();
      }, 550);
    }

    document.querySelectorAll("[data-sun-view]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        stopSunPlay();
        state.site.sunView = btn.getAttribute("data-sun-view") === "monthly" ? "monthly" : "daily";
        recalculateAll();
      });
    });
    if ($("siteSunPlayBtn")) $("siteSunPlayBtn").addEventListener("click", toggleSunPlay);
    if ($("ghdSolarInlinePlay")) $("ghdSolarInlinePlay").addEventListener("click", toggleSunPlay);
    if ($("siteSunTodayBtn")) {
      $("siteSunTodayBtn").addEventListener("click", function () {
        stopSunPlay();
        var now = new Date();
        state.site.month = now.getMonth() + 1;
        state.site.day = now.getDate();
        state.site.hour = Math.max(5, Math.min(21, now.getHours()));
        state.site.sunView = "daily";
        syncInputsFromState();
        recalculateAll();
      });
    }
    document.querySelectorAll("[data-sun-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        stopSunPlay();
        var parts = String(btn.getAttribute("data-sun-preset") || "6-21").split("-");
        state.site.month = parseInt(parts[0], 10) || 6;
        state.site.day = parseInt(parts[1], 10) || 21;
        state.site.hour = 13;
        state.site.sunView = "daily";
        syncInputsFromState();
        recalculateAll();
      });
    });
    if ($("ghdSolarInlineRange")) {
      $("ghdSolarInlineRange").addEventListener("input", function (e) {
        stopSunPlay();
        var v = parseInt(e.target.value, 10);
        if (isNaN(v)) return;
        if (state.site.sunView === "monthly") state.site.month = v;
        else state.site.hour = v;
        syncInputsFromState();
        recalculateAll();
      });
    }
    if ($("ghdSolarChartSvg")) {
      $("ghdSolarChartSvg").addEventListener("click", function (e) {
        var hEl = e.target.closest("[data-jump-hour]");
        if (hEl) {
          stopSunPlay();
          state.site.hour = parseInt(hEl.getAttribute("data-jump-hour"), 10) || 13;
          syncInputsFromState();
          recalculateAll();
          return;
        }
        var mEl = e.target.closest("[data-jump-month]");
        if (mEl) {
          stopSunPlay();
          state.site.month = parseInt(mEl.getAttribute("data-jump-month"), 10) || 6;
          syncInputsFromState();
          recalculateAll();
        }
      });
    }

    $("siteGlazing").addEventListener("change", function (e) {
      state.site.glazingId = e.target.value;
      recalculateAll();
    });

    $("siteCityPreset").addEventListener("change", function (e) {
      var parts = String(e.target.value).split(",");
      state.site.lat = parseFloat(parts[0]) || 49.1913;
      state.site.lon = parseFloat(parts[1]) || -122.8490;
      $("siteCoordsDisplay").value = state.site.lat.toFixed(4) + ", " + state.site.lon.toFixed(4);
      recalculateAll();
    });

    $("siteGpsBtn").addEventListener("click", function () {
      var status = $("siteMapStatus");
      if (!navigator.geolocation) {
        status.textContent = "Geolocation not supported; using BC city preset.";
        return;
      }
      status.textContent = "Requesting GPS coordinates...";
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          state.site.lat = pos.coords.latitude;
          state.site.lon = pos.coords.longitude;
          $("siteCoordsDisplay").value = state.site.lat.toFixed(4) + ", " + state.site.lon.toFixed(4);
          status.textContent = "GPS locked at " + state.site.lat.toFixed(4) + ", " + state.site.lon.toFixed(4) + ".";
          recalculateAll();
        },
        function () {
          status.textContent = "GPS unavailable; using selected BC city preset.";
        },
        { timeout: 6000 }
      );
    });

    $("siteLoadMapBtn").addEventListener("click", toggleSatelliteMap);
    $("siteLoadSolarBtn").addEventListener("click", toggleSolarShadeLayer);

    // Tab 2 Benches
    $("benchType").addEventListener("change", function (e) {
      var d = getData();
      var b = d.benches.find(function (x) { return x.id === e.target.value; });
      state.benches.typeId = e.target.value;
      if (b) {
        state.benches.widthM = b.defaultWidthM;
        state.benches.aisleM = b.defaultAisleM;
      }
      syncInputsFromState();
      recalculateAll();
    });

    [
      ["benchWidth", "widthM", false], ["benchLength", "lengthM", false],
      ["benchAisle", "aisleM", false], ["benchCount", "count", true],
      ["contWidthCm", "unitWidthCm", false], ["contLengthCm", "unitLengthCm", false],
      ["contGapCm", "gapCm", false]
    ].forEach(function (pair) {
      $(pair[0]).addEventListener("input", function (e) {
        var v = pair[2] ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
        if (!isNaN(v)) state.benches[pair[1]] = v;
        recalculateAll();
      });
    });

    $("benchAutoFitBtn").addEventListener("click", function () {
      pushUndoSnapshot();
      var totalW = state.site.widthM * state.site.bays;
      var step = state.benches.widthM + state.benches.aisleM;
      state.benches.count = Math.max(1, Math.floor((totalW - 0.6) / step));
      state.benches.lengthM = Math.max(2, +(state.site.lengthM - 2.5).toFixed(1));
      state.benches.items = [];
      selectedBenchId = null;
      syncInputsFromState();
      recalculateAll();
    });

    $("contModeTrays").addEventListener("click", function () {
      state.benches.containerMode = "trays";
      var first = (getData().containers.trays || [])[0];
      if (first) {
        state.benches.presetId = first.id;
        state.benches.unitWidthCm = first.widthCm;
        state.benches.unitLengthCm = first.lengthCm;
        state.benches.gapCm = 0;
      }
      syncInputsFromState();
      recalculateAll();
    });

    $("contModePots").addEventListener("click", function () {
      state.benches.containerMode = "pots";
      var first = (getData().containers.pots || [])[0];
      if (first) {
        state.benches.presetId = first.id;
        state.benches.unitWidthCm = first.diameterOrWidthCm;
        state.benches.unitLengthCm = first.lengthCm;
        state.benches.gapCm = state.benches.spacingMode === "finish" ? Math.max(0, first.finishSpacingCm - first.diameterOrWidthCm) : 0;
      }
      syncInputsFromState();
      recalculateAll();
    });

    $("contPreset").addEventListener("change", function (e) {
      state.benches.presetId = e.target.value;
      var d = getData();
      if (state.benches.containerMode === "trays") {
        var t = (d.containers.trays || []).find(function (x) { return x.id === e.target.value; });
        if (t) {
          state.benches.unitWidthCm = t.widthCm;
          state.benches.unitLengthCm = t.lengthCm;
        }
      } else {
        var p = (d.containers.pots || []).find(function (x) { return x.id === e.target.value; });
        if (p) {
          state.benches.unitWidthCm = p.diameterOrWidthCm;
          state.benches.unitLengthCm = p.lengthCm;
          state.benches.gapCm = state.benches.spacingMode === "finish" ? Math.max(0, p.finishSpacingCm - p.diameterOrWidthCm) : 0;
        }
      }
      syncInputsFromState();
      recalculateAll();
    });

    $("contSpaceP2P").addEventListener("click", function () {
      state.benches.spacingMode = "p2p";
      state.benches.gapCm = 0;
      syncInputsFromState();
      recalculateAll();
    });
    $("contSpaceFinish").addEventListener("click", function () {
      state.benches.spacingMode = "finish";
      var p = (getData().containers.pots || []).find(function (x) { return x.id === state.benches.presetId; });
      state.benches.gapCm = p ? Math.max(2, +(p.finishSpacingCm - p.diameterOrWidthCm).toFixed(1)) : 5;
      syncInputsFromState();
      recalculateAll();
    });

    // Tab 3 Lighting
    $("lightType").addEventListener("change", function (e) {
      var l = getData().lighting.find(function (x) { return x.id === e.target.value; });
      state.lighting.typeId = e.target.value;
      if (l && l.id !== "custom") {
        if (l.defaultWatts != null) state.lighting.watts = l.defaultWatts;
        if (l.efficacyUmolJ != null) state.lighting.efficacy = l.efficacyUmolJ;
      }
      syncInputsFromState();
      recalculateAll();
    });
    [
      ["lightWatts", "watts", false], ["lightCount", "count", true], ["lightEfficacy", "efficacy", false],
      ["lightHours", "hours", false], ["lightDim", "dimPct", true], ["lightRate", "rateKwh", false]
    ].forEach(function (pair) {
      $(pair[0]).addEventListener("input", function (e) {
        var v = pair[2] ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
        if (!isNaN(v)) {
          state.lighting[pair[1]] = v;
          if ((pair[1] === "watts" || pair[1] === "efficacy") && state.lighting.typeId !== "custom") {
            state.lighting.typeId = "custom";
            $("lightType").value = "custom";
          }
        }
        recalculateAll();
      });
    });

    // Tab 4 Climate
    [
      ["climAirTemp", "airTempC"], ["climRh", "rhPct"], ["climLeafOffset", "leafOffsetC"],
      ["climCo2", "co2Ppm"], ["climDayTemp", "dayTempC"], ["climNightTemp", "nightTempC"],
      ["climDayHours", "dayHours"], ["climDipDrop", "dipDropC"]
    ].forEach(function (pair) {
      $(pair[0]).addEventListener("input", function (e) {
        var v = parseFloat(e.target.value);
        if (!isNaN(v)) state.climate[pair[1]] = v;
        recalculateAll();
      });
    });

    if ($("climVpdMatrixWrap")) {
      $("climVpdMatrixWrap").addEventListener("click", function (e) {
        var btn = e.target.closest("[data-vpd-t]");
        if (!btn) return;
        state.climate.airTempC = parseFloat(btn.getAttribute("data-vpd-t")) || 22;
        state.climate.rhPct = parseInt(btn.getAttribute("data-vpd-rh"), 10) || 65;
        syncInputsFromState();
        recalculateAll();
        showToast("Set climate to " + state.climate.airTempC + " °C · " + state.climate.rhPct + "% RH.");
      });
    }
    var stagePresets = {
      seedling: { airTempC: 23, rhPct: 78, co2Ppm: 600, label: "Seedling / Prop" },
      veg: { airTempC: 22, rhPct: 68, co2Ppm: 850, label: "Vegetative" },
      flower: { airTempC: 21, rhPct: 62, co2Ppm: 950, label: "Flowering / Fruit" }
    };
    document.querySelectorAll("[data-clim-stage]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = stagePresets[btn.getAttribute("data-clim-stage")];
        if (!p) return;
        state.climate.airTempC = p.airTempC;
        state.climate.rhPct = p.rhPct;
        state.climate.co2Ppm = p.co2Ppm;
        syncInputsFromState();
        recalculateAll();
        showToast("Applied " + p.label + " climate (" + p.airTempC + " °C · " + p.rhPct + "% RH · " + p.co2Ppm + " ppm CO₂).");
      });
    });

    // Tab 5 Fertigation
    $("fertPresetSelect").addEventListener("change", function (e) {
      var p = getData().fertigationPresets.find(function (x) { return x.id === e.target.value; });
      state.fertigation.presetId = e.target.value;
      if (p) {
        state.fertigation.tankAL = p.baseTankL || 200;
        state.fertigation.tankBL = p.baseTankL || 200;
        state.fertigation.ratio = p.defaultInjectorRatio || 100;
        state.fertigation.tankARows = deepClone(p.tankA || []);
        state.fertigation.tankBRows = deepClone(p.tankB || []);
      }
      syncInputsFromState();
      recalculateAll();
    });

    $("fertRatioPreset").addEventListener("change", function (e) {
      if (e.target.value !== "custom") {
        state.fertigation.ratio = parseInt(e.target.value, 10);
        $("fertRatioCustom").value = state.fertigation.ratio;
        recalculateAll();
      }
    });
    $("fertRatioCustom").addEventListener("input", function (e) {
      var v = parseInt(e.target.value, 10);
      if (!isNaN(v) && v >= 1) {
        state.fertigation.ratio = v;
        recalculateAll();
      }
    });

    var fertVolUnit = "L";
    var FERT_UNIT_FACTORS = { L: 1, USgal: 3.78541, ImpGal: 4.54609 };
    var FERT_UNIT_LABELS = { L: "L", USgal: "US Gal", ImpGal: "Imp Gal" };
    var FERT_TANK_FIELDS = [["fertTankAL", "tankAL"], ["fertTankBL", "tankBL"], ["fertAcidL", "acidL"], ["fertMixL", "mixL"]];

    function syncFertTankInputsForUnit() {
      var factor = FERT_UNIT_FACTORS[fertVolUnit] || 1;
      var lbl = FERT_UNIT_LABELS[fertVolUnit] || "L";
      document.querySelectorAll(".fert-unit-lbl").forEach(function (el) { el.textContent = lbl; });
      FERT_TANK_FIELDS.forEach(function (pair) {
        var inp = $(pair[0]);
        if (inp && typeof state.fertigation[pair[1]] === "number") {
          var disp = state.fertigation[pair[1]] / factor;
          inp.value = fertVolUnit === "L" ? Math.round(disp) : +disp.toFixed(1);
        }
      });
    }

    var fertUnitSeg = $("fertVolUnitSeg");
    if (fertUnitSeg) {
      fertUnitSeg.addEventListener("click", function (e) {
        var btn = e.target.closest ? e.target.closest("[data-fert-unit]") : null;
        if (!btn) return;
        fertVolUnit = btn.getAttribute("data-fert-unit") || "L";
        fertUnitSeg.querySelectorAll("[data-fert-unit]").forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        syncFertTankInputsForUnit();
      });
    }

    var injSelEl = $("fertInjectorType");
    if (injSelEl) {
      injSelEl.addEventListener("change", function () {
        if (injSelEl.value === "bucket") {
          state.fertigation.ratio = 1;
          var rp = $("fertRatioPreset");
          var rc = $("fertRatioCustom");
          if (rp) rp.value = "1";
          if (rc) rc.value = "1";
          recalculateAll();
        }
      });
    }

    FERT_TANK_FIELDS.forEach(function (pair) {
      $(pair[0]).addEventListener("input", function (e) {
        var v = parseFloat(e.target.value);
        if (!isNaN(v)) {
          var factor = FERT_UNIT_FACTORS[fertVolUnit] || 1;
          state.fertigation[pair[1]] = +(v * factor).toFixed(2);
        }
        recalculateAll();
      });
    });

    function updateFertConverter() {
      var valEl = $("fertConvVal");
      var fromEl = $("fertConvFrom");
      var volOut = $("fertConvVolOut");
      var ecEl = $("fertConvEc");
      var ecOut = $("fertConvEcOut");
      if (valEl && fromEl && volOut) {
        var raw = parseFloat(valEl.value) || 0;
        var unit = fromEl.value || "L";
        var litres = unit === "mL" ? raw / 1000 : (unit === "USgal" ? raw * 3.78541 : (unit === "ImpGal" ? raw * 4.54609 : raw));
        var usGal = litres / 3.78541;
        var impGal = litres / 4.54609;
        var mL = litres * 1000;
        volOut.textContent = litres.toFixed(litres < 10 ? 2 : 1) + " L · " + usGal.toFixed(2) + " US Gal · " + impGal.toFixed(2) + " Imp Gal · " + Math.round(mL).toLocaleString() + " mL";
      }
      if (ecEl && ecOut) {
        var ec = parseFloat(ecEl.value) || 0;
        ecOut.textContent = Math.round(ec * 500).toLocaleString() + " ppm (500) · " + Math.round(ec * 700).toLocaleString() + " ppm (700)";
      }
    }
    ["fertConvVal", "fertConvFrom", "fertConvEc"].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener("input", updateFertConverter);
        el.addEventListener("change", updateFertConverter);
      }
    });
    updateFertConverter();

    [
      ["fertWaterTemp", "waterTempC"], ["fertDripEc", "dripEc"], ["fertDrainEc", "drainEc"],
      ["fertDripPh", "dripPh"], ["fertDrainPh", "drainPh"], ["fertOverdrain", "overdrainPct"],
      ["fertAlkalinity", "alkalinityPpm"]
    ].forEach(function (pair) {
      $(pair[0]).addEventListener("input", function (e) {
        var v = parseFloat(e.target.value);
        if (!isNaN(v)) state.fertigation[pair[1]] = v;
        recalculateAll();
      });
    });

    $("fertAddARow").addEventListener("click", function () {
      state.fertigation.tankARows.push({ name: "Custom Salt", amountG: 500, unit: "g" });
      renderSaltRows();
    });
    $("fertAddBRow").addEventListener("click", function () {
      state.fertigation.tankBRows.push({ name: "Custom Salt", amountG: 500, unit: "g" });
      renderSaltRows();
    });

    var saltUnitGroup = $("fertSaltUnitGroup");
    if (saltUnitGroup) {
      saltUnitGroup.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-salt-unit]");
        if (!btn) return;
        var nextUnit = btn.getAttribute("data-salt-unit");
        if (!SALT_UNIT_META[nextUnit]) return;
        state.fertigation.saltUnit = nextUnit;
        renderSaltRows();
      });
    }

    ["fertTankARows", "fertTankBRows"].forEach(function (id) {
      $(id).addEventListener("input", function (e) {
        var t = e.target;
        var tank = t.getAttribute("data-tank");
        var idx = parseInt(t.getAttribute("data-idx"), 10);
        var field = t.getAttribute("data-field");
        var arr = tank === "A" ? state.fertigation.tankARows : state.fertigation.tankBRows;
        if (arr[idx]) {
          arr[idx][field] = field === "amountG" ? saltUnitToGrams(parseFloat(t.value) || 0, getSaltUnit(), tank) : t.value;
        }
      });
      $(id).addEventListener("click", function (e) {
        var tank = e.target.getAttribute("data-remove-tank");
        if (!tank) return;
        var idx = parseInt(e.target.getAttribute("data-idx"), 10);
        var arr = tank === "A" ? state.fertigation.tankARows : state.fertigation.tankBRows;
        arr.splice(idx, 1);
        renderSaltRows();
      });
    });

    $("defOldLeaves").addEventListener("click", function () {
      state.fertigation.defMode = "mobile";
      syncInputsFromState();
      recalculateAll();
    });
    $("defNewLeaves").addEventListener("click", function () {
      state.fertigation.defMode = "immobile";
      syncInputsFromState();
      recalculateAll();
    });

    if ($("applyCropAllBenchesBtn")) {
      $("applyCropAllBenchesBtn").addEventListener("click", function () {
        var items = ensureBenchItems();
        if (!items.length) return;
        pushUndoSnapshot();
        var crop = getActiveCrop();
        items.forEach(function (b) {
          b.cropId = state.cropId;
          b.cropName = crop ? crop.name : state.cropId;
        });
        recalculateAll();
        showToast("Assigned " + (crop ? crop.name : state.cropId) + " to all " + items.length + " benches (Ctrl+Z to undo).");
      });
    }

    // Quick-jump to Crop Measurement Notebook
    if ($("ghdOpenNotebookBtn")) {
      $("ghdOpenNotebookBtn").addEventListener("click", function () {
        var drawerPanels = $("ghdDrawerPanels");
        if (drawerPanels && drawerPanels.hidden) {
          var engBtn = $("ghdModeEngBtn");
          if (engBtn) engBtn.click();
        }
        var ipmTab = $("tab-ipm");
        if (ipmTab) ipmTab.click();
        var card = $("ghdCropNotebookCard");
        if (card) setTimeout(function () { card.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60);
      });
    }

    // Tab 6 Crop Measurement Notebook & Spreadsheet
    $("logAddRowBtn").addEventListener("click", function () {
      var crop = getActiveCrop();
      var climM = computeClimateMetrics();
      var prevRow = cropLog.length ? cropLog[cropLog.length - 1] : null;
      cropLog.push({
        week: cropLog.length + 1,
        date: new Date().toISOString().slice(0, 10),
        crop: (prevRow && prevRow.crop) ? prevRow.crop : crop.name,
        heightCm: "",
        stemMm: "",
        trussCount: "",
        vpd: climM.vpd.toFixed(2),
        ec: state.fertigation.dripEc + "→" + state.fertigation.drainEc,
        ph: String(state.fertigation.dripPh),
        yieldKg: "",
        notes: ""
      });
      state.cropNotebook = cropLog;
      saveState(true);
      recalculateAll();
    });

    if ($("logClearBtn")) {
      $("logClearBtn").addEventListener("click", function () {
        if (!cropLog.length) return;
        if (!window.confirm("Clear all " + cropLog.length + " rows from the Crop Measurement Notebook?")) return;
        cropLog = [];
        state.cropNotebook = cropLog;
        saveState(true);
        recalculateAll();
        showToast("Cleared Crop Measurement Notebook.");
      });
    }

    $("ghdCropLogBody").addEventListener("input", function (e) {
      var idx = e.target.getAttribute("data-log-idx");
      var field = e.target.getAttribute("data-log-field");
      if (idx !== null && field && cropLog[idx]) {
        cropLog[idx][field] = e.target.value;
        state.cropNotebook = cropLog;
        saveState(true);
        renderNotebookSummary();
      }
    });
    $("ghdCropLogBody").addEventListener("click", function (e) {
      if (e.target.closest("#logLoadSampleBtn")) {
        var crop = getActiveCrop();
        var today = new Date();
        var fmtD = function (daysAgo) {
          var d = new Date(today.getTime() - daysAgo * 86400000);
          return d.toISOString().slice(0, 10);
        };
        cropLog = [
          { week: 1, date: fmtD(21), crop: crop.name, heightCm: "42", stemMm: "9.4", trussCount: "2", vpd: "0.82", ec: "2.2→2.6", ph: "5.8", yieldKg: "0", notes: "Transplant settled; sticky cards clean." },
          { week: 2, date: fmtD(14), crop: crop.name, heightCm: "68", stemMm: "10.2", trussCount: "3", vpd: "0.91", ec: "2.4→2.9", ph: "5.8", yieldKg: "0", notes: "Released Amblyseius swirskii sachets." },
          { week: 3, date: fmtD(7), crop: crop.name, heightCm: "96", stemMm: "10.8", trussCount: "4", vpd: "0.96", ec: "2.5→3.1", ph: "5.7", yieldKg: "18.5", notes: "First truss set; balanced head growth." },
          { week: 4, date: fmtD(0), crop: crop.name, heightCm: "124", stemMm: "10.5", trussCount: "5", vpd: "0.94", ec: "2.6→3.2", ph: "5.8", yieldKg: "44.0", notes: "Picking ramped up; zero Botrytis." }
        ];
        state.cropNotebook = cropLog;
        saveState(true);
        recalculateAll();
        showToast("Loaded 4-week sample crop measurements.");
        return;
      }
      var delBtn = e.target.closest("[data-log-del]");
      if (delBtn) {
        var idx = parseInt(delBtn.getAttribute("data-log-del"), 10);
        if (!isNaN(idx)) {
          cropLog.splice(idx, 1);
          state.cropNotebook = cropLog;
          saveState(true);
          recalculateAll();
        }
      }
    });

    if ($("logUploadProfileBtn")) {
      $("logUploadProfileBtn").addEventListener("click", function () {
        if (!window.__WCPP_SESSION__ || !window.__WCPP_SESSION__.user) {
          showToast("Sign in to upload your Crop Measurement Notebook to your Profile.");
          return;
        }
        state.cropNotebook = cropLog;
        saveState(true);
        saveProjectToCloud(false).then(function (proj) {
          if (proj) showToast("Uploaded " + cropLog.length + " crop measurement(s) to Profile (\"" + proj.name + "\").");
        });
      });
    }

    if ($("logImportCsvInput")) {
      $("logImportCsvInput").addEventListener("change", function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var text = String(reader.result || "").replace(/\r\n/g, "\n").trim();
          var lines = text.split("\n").filter(Boolean);
          if (lines.length < 2) { showToast("CSV has no data rows."); return; }
          function parseCsvLine(line) {
            var res = [], cur = "", inQ = false;
            for (var i = 0; i < line.length; i++) {
              var ch = line[i];
              if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
              else if (ch === '"') { inQ = !inQ; }
              else if (ch === "," && !inQ) { res.push(cur.trim()); cur = ""; }
              else { cur += ch; }
            }
            res.push(cur.trim());
            return res;
          }
          var added = 0;
          for (var r = 1; r < lines.length; r++) {
            var cols = parseCsvLine(lines[r]);
            if (!cols.length || !cols.some(Boolean)) continue;
            var wk = parseInt(String(cols[0] || "").replace(/[^0-9]/g, ""), 10) || (cropLog.length + 1);
            if (cols.length >= 10) {
              cropLog.push({
                week: wk, date: cols[1] || "", crop: cols[2] || "",
                heightCm: cols[3] || "", stemMm: cols[4] || "", trussCount: cols[5] || "",
                vpd: cols[6] || "", ec: cols[7] || "", ph: cols[8] || "",
                yieldKg: cols[9] || "", notes: cols[10] || ""
              });
            } else {
              cropLog.push({
                week: wk, date: cols[1] || "", crop: cols[2] || "",
                heightCm: "", stemMm: "", trussCount: "",
                vpd: cols[3] || "", ec: cols[4] || "", ph: "", yieldKg: "",
                notes: cols[5] || ""
              });
            }
            added++;
          }
          state.cropNotebook = cropLog;
          saveState(true);
          recalculateAll();
          showToast("Imported " + added + " measurement row(s) from CSV.");
          e.target.value = "";
        };
        reader.readAsText(file);
      });
    }

    $("logExportMdBtn").addEventListener("click", function () {
      var lines = ["# Crop Measurement Notebook", "", "| Wk | Date | Crop / Bench | Height (cm) | Stem Ø (mm) | Truss/Leaf | VPD (kPa) | EC | pH | Yield (kg) | Notes |", "|---|---|---|---|---|---|---|---|---|---|---|"];
      cropLog.forEach(function (r) {
        lines.push("| W" + r.week + " | " + (r.date || "") + " | " + (r.crop || "") + " | " + (r.heightCm || "") + " | " + (r.stemMm || "") + " | " + (r.trussCount || "") + " | " + (r.vpd !== undefined ? r.vpd : (r.climate || "")) + " | " + (r.ec !== undefined ? r.ec : (r.fert || "")) + " | " + (r.ph || "") + " | " + (r.yieldKg || "") + " | " + (r.notes || "") + " |");
      });
      downloadText("greenhouse-crop-notebook.md", lines.join("\n"), "text/markdown");
    });

    $("logExportCsvBtn").addEventListener("click", function () {
      var lines = ["Week,Date,Crop,Height_cm,Stem_mm,Truss_Leaf,VPD_kPa,EC_mS,pH,Yield_kg,Notes"];
      cropLog.forEach(function (r) {
        lines.push([
          r.week, r.date, r.crop, r.heightCm, r.stemMm, r.trussCount,
          r.vpd !== undefined ? r.vpd : (r.climate || ""),
          r.ec !== undefined ? r.ec : (r.fert || ""),
          r.ph, r.yieldKg, r.notes
        ].map(function (v) {
          return '"' + String(v != null ? v : "").replace(/"/g, '""') + '"';
        }).join(","));
      });
      downloadText("greenhouse-crop-notebook.csv", lines.join("\n"), "text/csv");
    });
  }

  function downloadText(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function renderCloudProjectSelect() {
    var sel = $("ghdProjectSelect");
    var delBtn = $("ghdCloudDeleteBtn");
    if (!sel) return;
    var opts = '<option value="">+ New Greenhouse Project</option>' + cloudProjects.map(function (p) {
      return '<option value="' + escapeHtml(p.id) + '">' + escapeHtml(p.name) + (p.isPublic ? " (Shared)" : "") + "</option>";
    }).join("");
    sel.innerHTML = opts;
    sel.value = activeProjectId || "";
    if (delBtn) delBtn.hidden = !activeProjectId;
  }

  function loadCloudProjects() {
    var access = getAccess();
    var bar = $("ghdCloudBar");
    if (!access.allowed || isSharedView) {
      if (bar) bar.hidden = true;
      return;
    }
    if (bar) bar.hidden = false;
    fetch("/api/greenhouse/projects", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && Array.isArray(data.projects)) {
          cloudProjects = data.projects;
          renderCloudProjectSelect();
        }
      })
      .catch(function () {});
  }

  function saveProjectToCloud(makePublic) {
    var nameInput = $("ghdProjectName");
    var name = (nameInput && nameInput.value.trim()) || "BC Greenhouse Design";
    state.cropNotebook = cropLog;
    return fetch("/api/greenhouse/projects", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: activeProjectId || undefined,
        name: name,
        state: state,
        isPublic: Boolean(makePublic)
      })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok || !res.data || !res.data.project) {
          showToast((res.data && res.data.error) || "Could not save project to cloud.");
          return null;
        }
        var proj = res.data.project;
        activeProjectId = proj.id;
        if (nameInput) nameInput.value = proj.name;
        var idx = cloudProjects.findIndex(function (p) { return p.id === proj.id; });
        if (idx >= 0) cloudProjects[idx] = proj;
        else cloudProjects.unshift(proj);
        renderCloudProjectSelect();
        showToast(makePublic ? "Saved & share link ready!" : "Saved \"" + proj.name + "\" to cloud.");
        return proj;
      })
      .catch(function () {
        showToast("Network error saving project to cloud.");
        return null;
      });
  }

  function checkSharedLink() {
    var params = new URLSearchParams(window.location.search || "");
    var slug = params.get("share");
    if (!slug) return;
    fetch("/api/greenhouse/shared/" + encodeURIComponent(slug))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data.project || !data.project.state) return;
        isSharedView = true;
        state = Object.assign({}, defaultState(), data.project.state);
        renderAccessGate();
        syncInputsFromState();
        recalculateAll();
        var banner = $("ghdSharedBanner");
        var txt = $("ghdSharedBannerText");
        if (banner && txt) {
          txt.innerHTML = "<strong>Shared Greenhouse Design:</strong> " + escapeHtml(data.project.name || "Untitled");
          banner.hidden = false;
        }
        var cloudBar = $("ghdCloudBar");
        if (cloudBar) cloudBar.hidden = true;
      })
      .catch(function () {});
  }

  function checkProfileToolPlacement() {
    try {
      var params = new URLSearchParams(window.location.search);
      var toolId = params.get("placeTool");
      if (!toolId) return;
      var raw = localStorage.getItem("wcpp_user_tools_v1");
      var list = raw ? JSON.parse(raw) : [];
      var tool = Array.isArray(list) ? list.find(function (t) { return t.id === toolId; }) : null;
      if (!tool || !tool.ghType || tool.ghType === "none" || !EQUIP_DEFAULTS[tool.ghType]) return;
      var eqBtn = document.querySelector('#ghdModeDock [data-mode="equipment"]');
      if (eqBtn) eqBtn.click();
      addEquipmentItem(tool.ghType);
      var placed = ensureEquipment().find(function (x) { return x.id === selectedEquipId; });
      if (placed) {
        placed.label = tool.name;
        if (tool.customSpecs) {
          if (tool.customSpecs.watts && !isNaN(Number(tool.customSpecs.watts))) placed.watts = Number(tool.customSpecs.watts);
          if (tool.customSpecs.efficacy && !isNaN(Number(tool.customSpecs.efficacy))) placed.efficacy = Number(tool.customSpecs.efficacy);
        }
        recalculateAll();
        showToast("Placed \"" + tool.name + "\" from My Tools & Gear!");
      }
      var cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("placeTool");
      window.history.replaceState({}, "", cleanUrl.pathname + (cleanUrl.search || "") + (cleanUrl.hash || ""));
    } catch (e) {}
  }

  function checkDashboardDeepLinks() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      var projectId = params.get("project");
      if (projectId) {
        fetch("/api/greenhouse/projects/" + encodeURIComponent(projectId), { credentials: "same-origin" })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (!data || !data.project || !data.project.state) return;
            activeProjectId = data.project.id;
            state = Object.assign({}, defaultState(), data.project.state);
            if (Array.isArray(state.cropNotebook)) {
              cropLog = state.cropNotebook;
              saveState(true);
            }
            var sel = $("ghdProjectSelect");
            if (sel) sel.value = data.project.id;
            var nameIn = $("ghdProjectName");
            if (nameIn && data.project.name) nameIn.value = data.project.name;
            syncInputsFromState();
            recalculateAll();
            showToast("Loaded \"" + (data.project.name || "Untitled") + "\" from My Greenhouses.");
            var cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete("project");
            window.history.replaceState({}, "", cleanUrl.pathname + (cleanUrl.search || "") + (cleanUrl.hash || ""));
          })
          .catch(function () {});
      }

      var addCrop = params.get("addCrop") || params.get("plant");
      if (addCrop) {
        var cropBtn = document.querySelector('#ghdModeDock [data-mode="crops"]');
        if (cropBtn) cropBtn.click();
        var cropSel = $("ghdCropSelect") || $("cropSelect");
        if (cropSel && cropSel.options) {
          var needle = addCrop.toLowerCase();
          for (var i = 0; i < cropSel.options.length; i++) {
            var opt = cropSel.options[i];
            if ((opt.textContent || "").toLowerCase().indexOf(needle) !== -1 || (opt.value || "").toLowerCase().indexOf(needle) !== -1) {
              cropSel.value = opt.value;
              cropSel.dispatchEvent(new Event("change", { bubbles: true }));
              break;
            }
          }
        }
        showToast("Opened Greenhouse Studio for \"" + addCrop + "\".");
        var cleanCropUrl = new URL(window.location.href);
        cleanCropUrl.searchParams.delete("addCrop");
        cleanCropUrl.searchParams.delete("plant");
        window.history.replaceState({}, "", cleanCropUrl.pathname + (cleanCropUrl.search || "") + (cleanCropUrl.hash || ""));
      }
    } catch (e) {}
  }

  // -------------------------------------------------------------------------
  // Live Sensors, Govee Cloud API, Govee CSV & Universal Webhook Hub
  // -------------------------------------------------------------------------
  var sensorReadings = [];
  var sensorCsvHistory = [];
  var sensorWebhookUrl = "";
  var sensorAutoApply = false;
  var sensorAutoLog = false;
  var sensorLastAutoLogMs = 0;
  var sensorNotifyEnabled = false;
  var sensorChimeEnabled = false;
  var sensorHeatmapEnabled = true;
  var sensorLastNotifyKey = "";
  var sensorAliases = (function () {
    try { return JSON.parse(localStorage.getItem("wcpp_gh_sensor_aliases") || "{}") || {}; } catch (e) { return {}; }
  })();

  function getSensorDisplayName(rawName) {
    var key = String(rawName || "Sensor").trim();
    return (sensorAliases && sensorAliases[key]) ? sensorAliases[key] : key;
  }

  function playSensorAlertChime() {
    if (!sensorChimeEnabled) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      var now = ctx.currentTime;
      [660, 880].forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.16);
        gain.gain.setValueAtTime(0.08, now + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.2);
      });
      setTimeout(function () { try { ctx.close(); } catch (e) {} }, 600);
    } catch (e) {}
  }

  function calcPlugDutyCycle(deviceName) {
    var rows = sensorReadings.filter(function (r) {
      return (r.deviceName || "") === deviceName && r.powerState;
    });
    if (rows.length < 2) return null;
    var onCount = rows.filter(function (r) { return String(r.powerState).toLowerCase() === "on"; }).length;
    var pct = Math.round((onCount / rows.length) * 100);
    var estKwh = (pct / 100) * 1.5 * 24; // assumes 1.5 kW typical heater/pump load
    var estCost = estKwh * 0.11; // BC Hydro Step 1 ~$0.11/kWh
    return { pct: pct, kwh: estKwh, cost: estCost };
  }

  function renderSensorZoneSpread(list) {
    var bar = $("sensorZoneSpread");
    if (!bar) return;
    var byDev = {};
    (list || []).forEach(function (r) {
      var k = r.deviceName || "Sensor";
      if (!byDev[k] && (r.tempC != null || r.rhPct != null)) byDev[k] = r;
    });
    var devs = Object.keys(byDev).map(function (k) { return byDev[k]; });
    var withT = devs.filter(function (r) { return r.tempC != null; });
    var withRh = devs.filter(function (r) { return r.rhPct != null; });
    if (withT.length < 2 && withRh.length < 2) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    var parts = ['<strong>Zone Spread (all ' + devs.length + ' sensors):</strong>'];
    if (withT.length >= 2) {
      withT.sort(function (a, b) { return Number(b.tempC) - Number(a.tempC); });
      var warm = withT[0], cool = withT[withT.length - 1];
      var spread = Number(warm.tempC) - Number(cool.tempC);
      parts.push('<span>Warmest: <strong>' + escapeHtml(getSensorDisplayName(warm.deviceName)) + '</strong> (' + Number(warm.tempC).toFixed(1) + '°C)</span>');
      parts.push('<span>Coolest: <strong>' + escapeHtml(getSensorDisplayName(cool.deviceName)) + '</strong> (' + Number(cool.tempC).toFixed(1) + '°C)</span>');
      parts.push('<span class="ghd-badge">Δ ' + spread.toFixed(1) + '°C</span>');
    }
    if (withRh.length >= 2) {
      withRh.sort(function (a, b) { return Number(b.rhPct) - Number(a.rhPct); });
      var hum = withRh[0], dry = withRh[withRh.length - 1];
      parts.push('<span>RH: ' + Math.round(Number(dry.rhPct)) + '%–' + Math.round(Number(hum.rhPct)) + '%</span>');
    }
    var spikes = detectSensorAnomalies(list);
    if (spikes.length) {
      parts.push('<span class="ghd-badge" style="background:rgba(180,83,9,0.14);color:#92400e;" title="' + escapeHtml(spikes.join("; ")) + '">Spike: ' + escapeHtml(spikes[0]) + '</span>');
    }
    bar.innerHTML = parts.join("");
  }

  function detectSensorAnomalies(list) {
    var byDev = Object.groupBy(list || [], function (r) {
      return getSensorDisplayName(r.deviceName);
    });
    var alerts = [];
    Object.keys(byDev).forEach(function (name) {
      var arr = byDev[name];
      if (arr.length < 2) return;
      for (var i = 0; i < arr.length - 1; i++) {
        var cur = arr[i], prev = arr[i + 1];
        if (cur.tempC != null && prev.tempC != null) {
          var dt = Math.abs(Number(cur.tempC) - Number(prev.tempC));
          if (dt >= 4.0) { alerts.push(name + " Δ" + dt.toFixed(1) + "°C"); break; }
        }
        if (cur.rhPct != null && prev.rhPct != null) {
          var drh = Math.abs(Number(cur.rhPct) - Number(prev.rhPct));
          if (drh >= 15) { alerts.push(name + " Δ" + Math.round(drh) + "% RH"); break; }
        }
      }
    });
    return alerts;
  }

  function renderSensorDewPointBar(list) {
    var bar = $("sensorDewPointBar");
    if (!bar) return;
    var latest = (list || []).find(function (r) { return r.tempC != null && r.rhPct != null; });
    if (!latest) {
      bar.hidden = true;
      return;
    }
    var t = Number(latest.tempC);
    var rh = Number(latest.rhPct);
    var dp = calcDewPointC(t, rh);
    if (dp == null || isNaN(dp)) {
      bar.hidden = true;
      return;
    }
    var margin = t - dp;
    var statusTxt = margin < 2.0 ? "Condensation Risk" : (margin < 4.0 ? "Watch Margin" : "Dry Foliage Safe");
    var bg = margin < 2.0 ? "rgba(185,28,28,0.14)" : (margin < 4.0 ? "rgba(180,83,9,0.14)" : "rgba(21,128,61,0.14)");
    var fg = margin < 2.0 ? "#991b1b" : (margin < 4.0 ? "#92400e" : "#166534");
    bar.hidden = false;
    bar.innerHTML =
      '<strong>Dew Point Margin (' + escapeHtml(getSensorDisplayName(latest.deviceName)) + '):</strong>' +
      '<span>Air ' + t.toFixed(1) + ' °C</span>' +
      '<span>Dew Point <strong>' + dp.toFixed(1) + ' °C</strong></span>' +
      '<span>Margin <strong>+' + margin.toFixed(1) + ' °C</strong></span>' +
      '<span class="ghd-badge" style="background:' + bg + ';color:' + fg + ';">' + statusTxt + '</span>';
  }

  function buildSensorClimateReport() {
    var list = getFilteredSensorReadings();
    var temps = [], rhs = [], vpds = [];
    list.forEach(function (r) {
      if (r.tempC != null) temps.push(Number(r.tempC));
      if (r.rhPct != null) rhs.push(Number(r.rhPct));
      var v = calcSensorVpd(r.tempC, r.rhPct);
      if (v != null) vpds.push(v);
    });
    var avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
    var lines = [
      "Greenhouse Climate Report (" + new Date().toLocaleString() + ")",
      "Readings: " + list.length
    ];
    if (temps.length) {
      lines.push("Temp: Avg " + avg(temps).toFixed(1) + "°C (Min " + Math.min.apply(null, temps).toFixed(1) + "°C / Max " + Math.max.apply(null, temps).toFixed(1) + "°C)");
    }
    if (rhs.length) {
      lines.push("RH: Avg " + Math.round(avg(rhs)) + "% (Min " + Math.round(Math.min.apply(null, rhs)) + "% / Max " + Math.round(Math.max.apply(null, rhs)) + "%)");
    }
    if (vpds.length) {
      lines.push("VPD: Avg " + avg(vpds).toFixed(2) + " kPa");
    }
    var seen = {};
    lines.push("", "Latest by Device:");
    list.forEach(function (r) {
      var k = r.deviceName || "Sensor";
      if (seen[k]) return;
      seen[k] = true;
      var v = calcSensorVpd(r.tempC, r.rhPct);
      lines.push("- " + getSensorDisplayName(k) + " [" + (r.source || "webhook") + "]: " +
        (r.tempC != null ? Number(r.tempC).toFixed(1) + "°C" : "—") + ", " +
        (r.rhPct != null ? Math.round(Number(r.rhPct)) + "% RH" : "—") +
        (v != null ? ", VPD " + v.toFixed(2) + " kPa" : "") +
        (r.powerState ? ", Power " + String(r.powerState).toUpperCase() : ""));
    });
    return lines.join("\n");
  }
  var sensorPollTimer = null;
  var sensorFilter = "all";
  var sensorSearchQuery = "";
  var sensorTrendPts = [];
  var sensorThresholds = (function () {
    try {
      var saved = JSON.parse(localStorage.getItem("wcpp_gh_sensor_thresholds") || "{}");
      return {
        frostC: Number.isFinite(Number(saved.frostC)) ? Number(saved.frostC) : 4,
        heatC: Number.isFinite(Number(saved.heatC)) ? Number(saved.heatC) : 32,
        rhMax: Number.isFinite(Number(saved.rhMax)) ? Number(saved.rhMax) : 85
      };
    } catch (e) { return { frostC: 4, heatC: 32, rhMax: 85 }; }
  })();
  var sensorRulesEnabled = false;
  var sensorRules = (function () {
    try {
      var arr = JSON.parse(localStorage.getItem("wcpp_gh_sensor_rules") || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  })();

  function getLatestReadingForDevice(deviceName) {
    if (!sensorReadings.length) return null;
    var needle = String(deviceName || "").toLowerCase().trim();
    if (needle) {
      var exact = sensorReadings.find(function (r) {
        return String(r.deviceName || "").toLowerCase().trim() === needle;
      });
      if (exact) return exact;
    }
    return sensorReadings.find(function (r) { return r.tempC != null || r.rhPct != null; }) || null;
  }

  var hiddenSensorDevices = {};
  var showHiddenSensors = false;
  try {
    var _hRaw = localStorage.getItem("wcpp_gh_hidden_sensors");
    if (_hRaw) hiddenSensorDevices = JSON.parse(_hRaw) || {};
  } catch (e) {}

  function isSensorHidden(deviceName) {
    return !!hiddenSensorDevices[String(deviceName || "Sensor").trim()];
  }

  function getFilteredSensorReadings() {
    var out = sensorReadings;
    if (!showHiddenSensors) {
      out = out.filter(function (r) { return !isSensorHidden(r.deviceName); });
    }
    if (sensorFilter && sensorFilter !== "all") {
      if (sensorFilter.indexOf("src:") === 0) {
        var src = sensorFilter.slice(4);
        out = out.filter(function (r) { return (r.source || "webhook") === src; });
      } else if (sensorFilter.indexOf("dev:") === 0) {
        var dev = sensorFilter.slice(4);
        out = out.filter(function (r) { return (r.deviceName || "Sensor") === dev; });
      }
    }
    if (sensorSearchQuery) {
      var q = sensorSearchQuery.toLowerCase();
      out = out.filter(function (r) {
        var hay = (getSensorDisplayName(r.deviceName) + " " + (r.deviceName || "") + " " + (r.deviceModel || "") + " " + (r.source || "")).toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    }
    var winSel = $("sensorWindowSelect");
    var winSec = winSel ? Number(winSel.value || 0) : 0;
    if (winSec > 0) {
      var cutoff = Math.floor(Date.now() / 1000) - winSec;
      out = out.filter(function (r) { return !r.recordedAt || Number(r.recordedAt) >= cutoff; });
    }
    return out;
  }

  function formatSensorAgeBadge(tsSec) {
    if (!tsSec) return "";
    var diffSec = Math.max(0, Math.floor(Date.now() / 1000) - Number(tsSec));
    if (diffSec < 90) return '<span style="color:#15803d;font-weight:600;">just now</span>';
    var mins = Math.floor(diffSec / 60);
    if (mins < 30) return '<span style="color:#15803d;">' + mins + 'm ago</span>';
    if (mins < 120) return '<span style="color:#b45309;font-weight:600;">Stale (' + mins + 'm)</span>';
    var hrs = Math.floor(mins / 60);
    return '<span style="color:#b91c1c;font-weight:600;">Offline (' + hrs + 'h)</span>';
  }

  function formatSetpointDelta(r) {
    var targetT = Number(state.climate && state.climate.dayTempC);
    var targetRh = Number(state.climate && state.climate.rhPct);
    var parts = [];
    if (r.tempC != null && Number.isFinite(targetT)) {
      var dt = Number(r.tempC) - targetT;
      if (Math.abs(dt) >= 0.5) {
        var col = Math.abs(dt) > 3 ? "#b45309" : "var(--gh-muted)";
        parts.push('<span style="color:' + col + ';">' + (dt > 0 ? "+" : "") + dt.toFixed(1) + "°C</span>");
      }
    }
    if (r.rhPct != null && Number.isFinite(targetRh)) {
      var dr = Math.round(Number(r.rhPct) - targetRh);
      if (Math.abs(dr) >= 3) {
        var rcol = Math.abs(dr) > 12 ? "#b45309" : "var(--gh-muted)";
        parts.push('<span style="color:' + rcol + ';">' + (dr > 0 ? "+" : "") + dr + "% RH</span>");
      }
    }
    if (!parts.length && (r.tempC != null || r.rhPct != null)) {
      return '<div style="font-size:0.68rem;color:#15803d;font-weight:600;">On Target</div>';
    }
    return parts.length ? '<div style="font-size:0.68rem;">Δ ' + parts.join(" · ") + "</div>" : "";
  }

  function renderSensorSummary(list) {
    var strip = $("sensorSummaryStrip");
    if (!strip) return;
    var temps = [], rhs = [], vpds = [];
    (list || []).forEach(function (r) {
      if (r.tempC != null && !isNaN(r.tempC)) temps.push(Number(r.tempC));
      if (r.rhPct != null && !isNaN(r.rhPct)) rhs.push(Number(r.rhPct));
      var v = calcSensorVpd(r.tempC, r.rhPct);
      if (v != null && !isNaN(v)) vpds.push(v);
    });
    if (!temps.length && !rhs.length) {
      strip.hidden = true;
      return;
    }
    strip.hidden = false;
    function stats(arr, dec, unit) {
      if (!arr.length) return "—";
      var mn = Math.min.apply(null, arr), mx = Math.max.apply(null, arr);
      var av = arr.reduce(function (a, b) { return a + b; }, 0) / arr.length;
      return '<strong>' + av.toFixed(dec) + unit + '</strong><div style="font-size:0.68rem;color:var(--gh-muted);">Min ' + mn.toFixed(dec) + ' · Max ' + mx.toFixed(dec) + '</div>';
    }
    var dayTemps = [], nightTemps = [];
    (list || []).forEach(function (r) {
      if (r.tempC == null || isNaN(r.tempC) || !r.recordedAt) return;
      var hr = new Date(Number(r.recordedAt) * 1000).getHours();
      if (hr >= 7 && hr < 19) dayTemps.push(Number(r.tempC));
      else nightTemps.push(Number(r.tempC));
    });
    var avgT = temps.length ? temps.reduce(function (a, b) { return a + b; }, 0) / temps.length : null;
    var gdd10 = avgT != null ? Math.max(0, avgT - 10) : null;
    var difVal = (dayTemps.length && nightTemps.length)
      ? (dayTemps.reduce(function (a, b) { return a + b; }, 0) / dayTemps.length) - (nightTemps.reduce(function (a, b) { return a + b; }, 0) / nightTemps.length)
      : null;
    var cardStyle = "padding:7px 10px;border:1px solid var(--gh-border);border-radius:8px;background:var(--gh-surface-2);font-size:0.78rem;";
    strip.innerHTML =
      '<div style="' + cardStyle + '"><div style="font-size:0.68rem;color:var(--gh-muted);">Avg Temp</div>' + stats(temps, 1, " °C") + '</div>' +
      '<div style="' + cardStyle + '"><div style="font-size:0.68rem;color:var(--gh-muted);">Avg RH</div>' + stats(rhs, 0, "%") + '</div>' +
      '<div style="' + cardStyle + '"><div style="font-size:0.68rem;color:var(--gh-muted);">Avg VPD</div>' + stats(vpds, 2, " kPa") + '</div>' +
      '<div style="' + cardStyle + '"><div style="font-size:0.68rem;color:var(--gh-muted);">Live DIF / GDD₁₀</div><strong>' + (difVal != null ? (difVal >= 0 ? "+" : "") + difVal.toFixed(1) + "°C" : "—") + '</strong><div style="font-size:0.68rem;color:var(--gh-muted);">GDD₁₀ ' + (gdd10 != null ? gdd10.toFixed(1) : "—") + ' · ' + list.length + ' pts</div></div>';
  }

  function renderSensorFilterOptions() {
    var sel = $("sensorFilterSelect");
    var hiddenBtn = $("sensorShowHiddenBtn");
    var hiddenCount = 0;
    var seenHidden = {};
    var sources = {}, devices = {}, visibleReadings = 0;
    sensorReadings.forEach(function (r) {
      var dName = String(r.deviceName || "Sensor").trim();
      var hid = isSensorHidden(dName);
      if (hid) {
        if (!seenHidden[dName]) { seenHidden[dName] = true; hiddenCount++; }
        if (!showHiddenSensors) return;
      }
      visibleReadings++;
      sources[r.source || "webhook"] = true;
      devices[dName] = true;
    });
    if (hiddenBtn) {
      hiddenBtn.hidden = hiddenCount === 0 && !showHiddenSensors;
      hiddenBtn.setAttribute("aria-pressed", showHiddenSensors ? "true" : "false");
      hiddenBtn.textContent = showHiddenSensors ? ("Showing Hidden (" + hiddenCount + ")") : ("Hidden (" + hiddenCount + ")");
    }
    if (!sel) return;
    var html = '<option value="all">All Devices &amp; Sources (' + visibleReadings + ')</option>';
    Object.keys(sources).sort().forEach(function (s) {
      html += '<option value="src:' + escapeHtml(s) + '">Source: ' + escapeHtml(s) + '</option>';
    });
    Object.keys(devices).sort().forEach(function (d) {
      html += '<option value="dev:' + escapeHtml(d) + '">Device: ' + escapeHtml(d) + '</option>';
    });
    sel.innerHTML = html;
    sel.value = sensorFilter;
    if (sel.value !== sensorFilter) { sensorFilter = "all"; sel.value = "all"; }
  }

  function renderSensorRules() {
    var host = $("sensorRulesList");
    var badge = $("sensorRulesCountBadge");
    if (badge) badge.textContent = sensorRules.length + (sensorRules.length === 1 ? " rule" : " rules") + (sensorRulesEnabled ? " · Active" : "");
    if (!host) return;
    if (!sensorRules.length) {
      host.innerHTML = "No automation rules yet. Add a rule and turn on Auto-Poll + Rules Engine.";
      return;
    }
    host.innerHTML = sensorRules.map(function (rule, idx) {
      var metricLbl = rule.metric === "tempC" ? "Temp (°C)" : (rule.metric === "rhPct" ? "RH (%)" : "VPD (kPa)");
      var opLbl = rule.op === "lt" ? "<" : ">";
      var actLbl = rule.action === "on" ? "Turn ON" : "Turn OFF";
      var lastTxt = rule.lastFiredAt ? " · Fired " + formatSensorTime(Math.floor(rule.lastFiredAt / 1000)) : "";
      return (
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px;border:1px solid var(--gh-border);border-radius:6px;background:var(--gh-surface);">' +
        '<span>If <strong>' + metricLbl + ' ' + opLbl + ' ' + rule.value + '</strong> → <strong>' + actLbl + '</strong> ' + escapeHtml(rule.target) + '<span style="color:var(--gh-muted);">' + escapeHtml(lastTxt) + '</span></span>' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-rule-del="' + idx + '" aria-label="Delete rule">×</button>' +
        '</div>'
      );
    }).join("");
  }

  function evaluateSensorRules(latest) {
    if (!sensorRulesEnabled || !latest || !sensorRules.length) return;
    var now = Date.now();
    var vpd = calcSensorVpd(latest.tempC, latest.rhPct);
    var changed = false;
    sensorRules.forEach(function (rule) {
      if (rule.lastFiredAt && (now - rule.lastFiredAt) < 300000) return; // 5 min cooldown
      var val = rule.metric === "tempC" ? latest.tempC : (rule.metric === "rhPct" ? latest.rhPct : vpd);
      if (val == null || isNaN(val)) return;
      var triggered = rule.op === "lt" ? (Number(val) < Number(rule.value)) : (Number(val) > Number(rule.value));
      if (!triggered) return;
      rule.lastFiredAt = now;
      changed = true;
      fetch("/api/greenhouse/sensors/govee/control", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceName: rule.target, on: rule.action === "on" })
      }).then(function (r) {
        if (r.ok) showToast("Rule triggered: " + (rule.action === "on" ? "Turned ON " : "Turned OFF ") + rule.target);
      }).catch(function () {});
    });
    if (changed) {
      try { localStorage.setItem("wcpp_gh_sensor_rules", JSON.stringify(sensorRules)); } catch (e) {}
      renderSensorRules();
    }
  }

  function maybeAutoLogSensorReading(latest) {
    if (!sensorAutoLog || !latest) return;
    var now = Date.now();
    if (now - sensorLastAutoLogMs < 900000) return; // 15 min throttle
    sensorLastAutoLogMs = now;
    var vpd = calcSensorVpd(latest.tempC, latest.rhPct);
    var crop = getActiveCrop();
    cropLog.unshift({
      date: new Date().toISOString().slice(0, 10),
      crop: crop ? crop.name : "Greenhouse",
      heightCm: "", stemMm: "", trussLeaf: "",
      vpd: vpd != null ? vpd.toFixed(2) : "",
      ec: latest.ecMs != null ? String(latest.ecMs) : "",
      ph: latest.ph != null ? String(latest.ph) : "",
      yieldKg: "",
      notes: "[Auto] " + (latest.deviceName || "Sensor") + ": " +
        (latest.tempC != null ? Number(latest.tempC).toFixed(1) + "°C " : "") +
        (latest.rhPct != null ? Math.round(Number(latest.rhPct)) + "% RH" : "")
    });
    saveCropLog();
    renderCropLog();
  }

  function calcSensorVpd(tempC, rhPct) {
    if (tempC == null || rhPct == null || isNaN(tempC) || isNaN(rhPct)) return null;
    var svp = 0.6108 * Math.exp((17.27 * tempC) / (tempC + 237.3));
    return Math.max(0, svp * (1 - rhPct / 100));
  }

  function calcDewPointC(tempC, rhPct) {
    if (tempC == null || rhPct == null || rhPct <= 0) return null;
    var a = 17.27, b = 237.3;
    var gamma = Math.log(rhPct / 100) + (a * tempC) / (b + tempC);
    return (b * gamma) / (a - gamma);
  }

  function applySensorReadingToClimate(r, silent) {
    if (!r) return;
    if (r.tempC != null) state.climate.dayTempC = Math.round(Number(r.tempC) * 2) / 2;
    if (r.rhPct != null) state.climate.rhPct = Math.round(Number(r.rhPct));
    if (r.co2Ppm != null) state.climate.co2Ppm = Math.round(Number(r.co2Ppm));
    syncInputsFromState();
    recalculateAll();
    if (!silent) showToast("Applied live reading from " + (r.deviceName || "sensor") + " to Climate gauges!");
  }

  function renderSensorAlert() {
    var banner = $("sensorAlertBanner");
    if (!banner) return;
    var latest = sensorReadings.find(function (r) { return !isSensorHidden(r.deviceName) && (r.tempC != null || r.rhPct != null); });
    if (!latest) {
      banner.hidden = true;
      return;
    }
    var t = latest.tempC != null ? Number(latest.tempC) : null;
    var rh = latest.rhPct != null ? Number(latest.rhPct) : null;
    var vpd = calcSensorVpd(t, rh);
    var dp = calcDewPointC(t, rh);
    var crop = getActiveCrop();
    var vpdMin = (crop && crop.vpdMin) || 0.7;
    var vpdMax = (crop && crop.vpdMax) || 1.3;
    var alerts = [];

    var frostC = sensorThresholds.frostC;
    var heatC = sensorThresholds.heatC;
    var rhMax = sensorThresholds.rhMax;

    if (t != null && t <= frostC) alerts.push("Frost / Cold Stress (" + t.toFixed(1) + " °C ≤ " + frostC + " °C) — kick on heater or thermal curtain.");
    else if (t != null && t >= heatC) alerts.push("High Heat (" + t.toFixed(1) + " °C ≥ " + heatC + " °C) — open roof vents / increase wet pad cooling.");
    if (rh != null && rh >= rhMax) alerts.push("High Botrytis Risk (" + Math.round(rh) + "% RH ≥ " + rhMax + "%) — increase HAF airflow & dehumidify.");
    else if (t != null && dp != null && (t - dp) < 2.0) alerts.push("Condensation Risk (Dew point " + dp.toFixed(1) + " °C is within 2 °C of air temp).");
    if (vpd != null && (vpd < vpdMin || vpd > vpdMax)) {
      alerts.push("Live VPD " + vpd.toFixed(2) + " kPa is outside " + (crop ? crop.name : "target") + " band (" + vpdMin.toFixed(1) + "–" + vpdMax.toFixed(1) + " kPa).");
    }

    banner.hidden = false;
    if (alerts.length) {
      banner.style.borderLeftColor = "#b45309";
      var fixType = (t != null && t <= frostC) ? "frost" : ((t != null && t >= heatC) ? "heat" : ((rh != null && rh >= rhMax) ? "rh" : "vpd"));
      banner.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
        '<span><strong>Live Sensor Alert (' + escapeHtml(getSensorDisplayName(latest.deviceName)) + '):</strong> ' + escapeHtml(alerts.join(" ")) + '</span>' +
        '<button type="button" class="ghd-btn ghd-btn-sm ghd-btn-primary" data-sensor-autofix="' + fixType + '">Apply Climate Fix</button>' +
        '</div>';
      var notifyKey = (latest.deviceName || "") + "|" + alerts[0];
      if (notifyKey !== sensorLastNotifyKey) {
        sensorLastNotifyKey = notifyKey;
        playSensorAlertChime();
        if (sensorNotifyEnabled && typeof Notification !== "undefined" && Notification.permission === "granted") {
          try { new Notification("Greenhouse Sensor Alert", { body: getSensorDisplayName(latest.deviceName) + ": " + alerts[0] }); } catch (e) {}
        }
      }
    } else {
      banner.style.borderLeftColor = "#15803d";
      banner.innerHTML =
        "<strong>Live Climate Optimal (" + escapeHtml(latest.deviceName || "Sensor") + "):</strong> " +
        (t != null ? t.toFixed(1) + " °C · " : "") +
        (rh != null ? Math.round(rh) + "% RH · " : "") +
        (vpd != null ? "VPD " + vpd.toFixed(2) + " kPa" : "");
    }
  }

  function renderSensorTrend() {
    var wrap = $("sensorTrendWrap");
    var svg = $("sensorTrendSvg");
    if (!wrap || !svg) return;
    var filtered = getFilteredSensorReadings();
    var pts = sensorCsvHistory.length >= 2 && sensorFilter === "all"
      ? sensorCsvHistory
      : filtered
          .filter(function (r) { return r.tempC != null || r.rhPct != null; })
          .slice(0, 30)
          .reverse()
          .map(function (r) {
            return { t: r.tempC, rh: r.rhPct, vpd: calcSensorVpd(r.tempC, r.rhPct), device: r.deviceName || "Sensor", time: formatSensorTime(r.recordedAt) };
          });
    sensorTrendPts = pts;

    if (pts.length < 2) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;

    var W = 600, H = 110, padL = 32, padR = 12, padT = 10, padB = 18;
    var innerW = W - padL - padR;
    var innerH = H - padT - padB;

    function buildPath(vals, minV, maxV) {
      var span = Math.max(0.1, maxV - minV);
      var d = "";
      for (var i = 0; i < vals.length; i++) {
        if (vals[i] == null || isNaN(vals[i])) continue;
        var x = padL + (i / (vals.length - 1)) * innerW;
        var y = padT + innerH - ((vals[i] - minV) / span) * innerH;
        d += (d ? " L " : "M ") + x.toFixed(1) + " " + y.toFixed(1);
      }
      return d;
    }

    var tVals = pts.map(function (p) { return p.t; });
    var rhVals = pts.map(function (p) { return p.rh; });
    var vpdVals = pts.map(function (p) { return p.vpd; });
    var validT = tVals.filter(function (v) { return v != null && !isNaN(v); });
    var tMin = validT.length ? Math.floor(Math.min.apply(null, validT) - 2) : 10;
    var tMax = validT.length ? Math.ceil(Math.max.apply(null, validT) + 2) : 30;

    var tPath = buildPath(tVals, tMin, tMax);
    var rhPath = buildPath(rhVals, 0, 100);
    var vpdPath = buildPath(vpdVals, 0, 2.5);

    svg.innerHTML =
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + (W - padR) + '" y2="' + padT + '" stroke="var(--gh-border)" stroke-dasharray="3 3" />' +
      '<line x1="' + padL + '" y1="' + (padT + innerH) + '" x2="' + (W - padR) + '" y2="' + (padT + innerH) + '" stroke="var(--gh-border)" />' +
      '<text x="2" y="' + (padT + 8) + '" font-size="9" fill="var(--gh-muted)">' + tMax + '°C</text>' +
      '<text x="2" y="' + (padT + innerH) + '" font-size="9" fill="var(--gh-muted)">' + tMin + '°C</text>' +
      '<text x="' + (W - padR) + '" y="' + (H - 3) + '" text-anchor="end" font-size="9" fill="var(--gh-muted)">' + pts.length + ' samples (oldest → newest)</text>' +
      (rhPath ? '<path d="' + rhPath + '" fill="none" stroke="#0284c7" stroke-width="1.8" opacity="0.85" />' : "") +
      (tPath ? '<path d="' + tPath + '" fill="none" stroke="#d97706" stroke-width="2.1" />' : "") +
      (vpdPath ? '<path d="' + vpdPath + '" fill="none" stroke="#15803d" stroke-width="1.8" stroke-dasharray="4 2" />' : "") +
      '<line id="sensorTrendCursor" x1="-10" y1="' + padT + '" x2="-10" y2="' + (padT + innerH) + '" stroke="var(--gh-ink)" stroke-width="1" stroke-dasharray="2 2" opacity="0" />';
  }

  function formatSensorTime(tsSec) {
    if (!tsSec) return "—";
    try {
      var d = new Date(tsSec * 1000);
      return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      return "—";
    }
  }

  function renderSensorSnippet() {
    var sel = $("sensorSnippetSelect");
    var pre = $("sensorSnippetCode");
    if (!sel || !pre) return;
    var url = sensorWebhookUrl || "https://www.plantproject.ca/api/greenhouse/telemetry?token=YOUR_TOKEN";
    var mode = sel.value;
    if (mode === "ifttt") {
      pre.textContent =
        "IFTTT Webhook Action (Method: POST, Content-Type: application/json)\n" +
        "URL: " + url + "\n" +
        'Body: {"source":"dewenwils","device":"Pool Pump Timer","state":"on","tempC":22.4,"rh":68}';
    } else if (mode === "ha") {
      pre.textContent =
        "# Home Assistant configuration.yaml (Dreo / Tuya / Govee / Alexa)\n" +
        "rest_command:\n" +
        "  wcpp_greenhouse:\n" +
        '    url: "' + url + '"\n' +
        "    method: POST\n" +
        '    content_type: "application/json"\n' +
        "    payload: '{\"source\":\"home_assistant\",\"device\":\"{{ device }}\",\"tempC\":{{ temp }},\"rh\":{{ rh }},\"state\":\"{{ state }}\"}'";
    } else {
      pre.textContent =
        "curl -X POST '" + url + "' \\\n" +
        "  -H 'Content-Type: application/json' \\\n" +
        "  -d '{\"source\":\"govee\",\"device\":\"Bench 1 Sensor\",\"tempC\":23.2,\"rh\":66,\"co2\":820}'";
    }
  }

  // ─── Device Groups, sort, °C/°F and CO₂ ranges (groups = ADMIN / Pro / Lifetime) ───
  var GHC_MAX_GROUPS = 10;
  var GHC_DEFAULT_RANGES = { tempMin: 4, tempMax: 32, rhMax: 85, co2Min: 400, co2Max: 1500 };
  var ghc = {
    tried: false, paid: false, groups: [], devices: {},
    prefs: { unit: (function () { try { return localStorage.getItem("wcpp_gh_unit") === "F" ? "F" : "C"; } catch (e) { return "C"; } })(), sort: "custom" },
    openRanges: null
  };
  var GHC_SVG = {
    refresh: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
    grip: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
    chev: '<svg aria-hidden="true" class="ghc-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    edit: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>',
    range: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4v10.5a4 4 0 11-4 0V4a2 2 0 014 0z"/></svg>',
    del: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
    plus: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
  };
  function ghcKey(name) { return String(name || "Sensor").trim(); }
  function ghcApi(method, path, body) {
    return fetch(path, {
      method: method, credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); });
  }
  function ghcFmtTemp(c) {
    if (c == null || !Number.isFinite(Number(c))) return "—";
    var n = Number(c);
    return ghc.prefs.unit === "F" ? (n * 9 / 5 + 32).toFixed(1) + " °F" : n.toFixed(1) + " °C";
  }
  function ghcDevice(key) {
    if (!ghc.devices[key]) ghc.devices[key] = { deviceKey: key, groupId: null, alias: null, hidden: false, sortIndex: 0, firstSeenAt: 0 };
    return ghc.devices[key];
  }
  function ghcRangesFor(groupId) {
    var g = ghc.groups.find(function (x) { return x.id === groupId; });
    var base = Object.assign({}, GHC_DEFAULT_RANGES, ghc.prefs.defaultRanges || {});
    return Object.assign(base, (g && g.ranges) || {});
  }
  function ghcOor(r, rg) {
    var out = {};
    var vpd = calcSensorVpd(r.tempC, r.rhPct);
    function chk(k, v) {
      if (v == null || !Number.isFinite(Number(v))) return;
      v = Number(v);
      if ((rg[k + "Min"] != null && v < rg[k + "Min"]) || (rg[k + "Max"] != null && v > rg[k + "Max"])) out[k] = true;
    }
    chk("temp", r.tempC); chk("rh", r.rhPct); chk("co2", r.co2Ppm); chk("vpd", vpd);
    return out;
  }
  function ghcNatural(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }); }
  function ghcSortGroups(list) {
    var s = ghc.prefs.sort, out = list.slice();
    if (s === "az" || s === "num") out.sort(function (a, b) { return ghcNatural(a.name, b.name); });
    else if (s === "za") out.sort(function (a, b) { return ghcNatural(b.name, a.name); });
    else if (s === "new") out.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    else if (s === "old") out.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    return out;
  }
  function ghcSortRows(rows) {
    var s = ghc.prefs.sort;
    function nm(r) { return getSensorDisplayName(r.deviceName); }
    function d(r) { return ghc.devices[ghcKey(r.deviceName)] || {}; }
    return rows.slice().sort(function (a, b) {
      if (s === "az") return nm(a).localeCompare(nm(b));
      if (s === "za") return nm(b).localeCompare(nm(a));
      if (s === "num") return ghcNatural(nm(a), nm(b));
      if (s === "new") return (d(b).firstSeenAt || 0) - (d(a).firstSeenAt || 0);
      if (s === "old") return (d(a).firstSeenAt || 0) - (d(b).firstSeenAt || 0);
      return (d(a).sortIndex || 0) - (d(b).sortIndex || 0);
    });
  }
  function ghcLoad() {
    if (ghc.tried) return;
    ghc.tried = true;
    ghcApi("GET", "/api/greenhouse/climate").then(function (res) {
      if (!res.ok || !res.data || !res.data.ok) { ghc.paid = false; renderSensorFeed(); return; }
      var d = res.data;
      ghc.paid = true;
      ghc.groups = Array.isArray(d.groups) ? d.groups : [];
      if (Number.isFinite(Number(d.maxGroups))) GHC_MAX_GROUPS = Math.max(0, Number(d.maxGroups));
      ghc.prefs = Object.assign({}, ghc.prefs, d.prefs || {});
      try { localStorage.setItem("wcpp_gh_unit", ghc.prefs.unit); } catch (e) {}
      ghc.devices = {};
      var anyServerPrefs = false;
      (d.devices || []).forEach(function (x) {
        ghc.devices[x.deviceKey] = x;
        if (x.alias) { sensorAliases[x.deviceKey] = x.alias; anyServerPrefs = true; }
        if (x.hidden) { hiddenSensorDevices[x.deviceKey] = true; anyServerPrefs = true; }
        if (x.groupId) anyServerPrefs = true;
      });
      var hasLocal = Object.keys(sensorAliases).length || Object.keys(hiddenSensorDevices).length;
      if (!anyServerPrefs && hasLocal) {
        ghcApi("POST", "/api/greenhouse/climate/import", { aliases: sensorAliases, hidden: hiddenSensorDevices, thresholds: sensorThresholds });
      }
      renderSensorFeed();
    }).catch(function () { renderSensorFeed(); });
  }
  var ghcSaveTimer = null;
  function ghcSaveGroups() {
    if (!ghc.paid) return;
    ghcApi("PUT", "/api/greenhouse/climate/groups", { groups: ghc.groups }).then(function (res) {
      if (res.ok && res.data && Array.isArray(res.data.groups)) {
        // Map any server-issued ids back onto devices
        var old = ghc.groups;
        ghc.groups = res.data.groups;
        old.forEach(function (g, i) {
          var nid = ghc.groups[i] && ghc.groups[i].id;
          if (nid && nid !== g.id) Object.keys(ghc.devices).forEach(function (k) { if (ghc.devices[k].groupId === g.id) ghc.devices[k].groupId = nid; });
        });
        renderSensorFeed();
      } else if (res.data && res.data.error) showToast(res.data.error);
    });
  }
  function ghcSaveDevices(keys) {
    if (!ghc.paid) return;
    clearTimeout(ghcSaveTimer);
    var list = (keys || Object.keys(ghc.devices)).map(function (k) {
      var d = ghcDevice(k);
      return { deviceKey: k, groupId: d.groupId, alias: sensorAliases[k] || null, hidden: !!hiddenSensorDevices[k], sortIndex: d.sortIndex || 0 };
    });
    ghcSaveTimer = setTimeout(function () { ghcApi("PUT", "/api/greenhouse/climate/devices", { devices: list }); }, 300);
  }
  function ghcSavePrefs() {
    try { localStorage.setItem("wcpp_gh_unit", ghc.prefs.unit); } catch (e) {}
    if (ghc.paid) ghcApi("PUT", "/api/greenhouse/climate/prefs", { prefs: { unit: ghc.prefs.unit, sort: ghc.prefs.sort } });
    try { if (window.BroadcastChannel) new BroadcastChannel("wcpp-climate").postMessage({ type: "prefs" }); } catch (e) {}
  }
  function ghcRenderToolbar(table) {
    var bar = $("ghcToolbar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "ghcToolbar";
      bar.className = "ghc-toolbar";
      var wrap = table.closest(".ghd-table-wrap") || table;
      wrap.parentNode.insertBefore(bar, wrap);
      bar.addEventListener("click", function (e) {
        var u = e.target.closest("[data-ghc-unit]");
        if (u) { ghc.prefs.unit = u.getAttribute("data-ghc-unit"); ghcSavePrefs(); renderSensorFeed(); return; }
        if (e.target.closest("[data-ghc-newgroup]")) {
          if (ghc.groups.length >= GHC_MAX_GROUPS) { showToast(GHC_MAX_GROUPS ? "Your plan allows up to " + GHC_MAX_GROUPS + " groups." : "Device groups aren't included in your plan."); return; }
          var name = window.prompt("New group name (e.g. Greenhouse, House):", "");
          if (!name || !name.trim()) return;
          ghc.groups.push({ id: "", name: name.trim().slice(0, 40), collapsed: false, ranges: {}, createdAt: Math.floor(Date.now() / 1000) });
          ghcSaveGroups();
        }
      });
      bar.addEventListener("change", function (e) {
        if (e.target.id === "ghcSortSel") { ghc.prefs.sort = e.target.value; ghcSavePrefs(); renderSensorFeed(); }
      });
    }
    var u = ghc.prefs.unit;
    var html = '<div class="ghc-seg" role="group" aria-label="Temperature unit">' +
      '<button type="button" data-ghc-unit="C" aria-pressed="' + (u === "C") + '">°C</button>' +
      '<button type="button" data-ghc-unit="F" aria-pressed="' + (u === "F") + '">°F</button></div>';
    if (ghc.paid) {
      var s = ghc.prefs.sort;
      var opts = [["custom", "Custom"], ["az", "A → Z"], ["za", "Z → A"], ["num", "Number"], ["new", "Newest"], ["old", "Oldest"]];
      html += '<label class="ghc-sort">Sort <select id="ghcSortSel">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === s ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghc-newgroup' + (ghc.groups.length >= GHC_MAX_GROUPS ? " disabled" : "") + ">" + GHC_SVG.plus + " New Group</button>" +
        '<span class="ghc-count">' + ghc.groups.length + " / " + GHC_MAX_GROUPS + " groups</span>";
    }
    bar.innerHTML = html;
  }
  function ghcGroupHeader(g, rows, colspan) {
    var rg = ghcRangesFor(g ? g.id : null);
    var alerts = rows.reduce(function (n, r) { return n + (Object.keys(ghcOor(r, rg)).length ? 1 : 0); }, 0);
    var gid = g ? g.id : "";
    var name = g ? g.name : "Ungrouped";
    var rangeTxt = ghcFmtTemp(rg.tempMin) + "–" + ghcFmtTemp(rg.tempMax) + " · RH ≤ " + (rg.rhMax != null ? rg.rhMax : "—") + "% · CO₂ " + (rg.co2Min != null ? rg.co2Min : "—") + "–" + (rg.co2Max != null ? rg.co2Max : "—") + " ppm";
    var h = '<tr class="ghc-group-head' + (alerts ? " is-alert" : "") + '" data-ghc-drop="' + gid + '"><td colspan="' + colspan + '">' +
      '<button type="button" class="ghc-collapse" data-ghc-toggle="' + gid + '" aria-expanded="' + !(g && g.collapsed) + '">' + GHC_SVG.chev + '<span class="ghc-dot" aria-hidden="true"></span><strong>' + escapeHtml(name) + '</strong> <span class="ghc-muted">(' + rows.length + ")</span></button>" +
      (rows.length ? '<button type="button" class="ghd-btn ghd-btn-sm ghc-refresh" data-ghc-refresh="' + escapeHtml(JSON.stringify(rows.map(function (r) { return ghcKey(r.deviceName); }))) + '" aria-label="Refresh ' + escapeHtml(name) + ' devices only" title="Ping only the devices in this group">' + GHC_SVG.refresh + "</button>" : "") +
      (g ? '<span class="ghc-muted ghc-range-txt">' + escapeHtml(rangeTxt) + "</span>" +
        '<span class="ghc-head-actions"><button type="button" class="ghd-btn ghd-btn-sm" data-ghc-rename="' + gid + '" aria-label="Rename group">' + GHC_SVG.edit + '</button>' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghc-ranges="' + gid + '" aria-label="Edit group ranges">' + GHC_SVG.range + ' Ranges</button>' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghc-delete="' + gid + '" aria-label="Delete group">' + GHC_SVG.del + "</button></span>" : "") +
      "</td></tr>";
    if (g && ghc.openRanges === gid) {
      var f = [["tempMin", "Temp min °C"], ["tempMax", "Temp max °C"], ["rhMin", "RH min %"], ["rhMax", "RH max %"], ["co2Min", "CO₂ min"], ["co2Max", "CO₂ max"], ["vpdMin", "VPD min"], ["vpdMax", "VPD max"]];
      h += '<tr class="ghc-ranges-row"><td colspan="' + colspan + '"><div class="ghc-ranges" data-ghc-rform="' + gid + '">' +
        f.map(function (x) { var v = (g.ranges || {})[x[0]]; return '<label>' + x[1] + '<input type="number" step="any" data-k="' + x[0] + '" value="' + (v != null ? v : "") + '" placeholder="' + (rg[x[0]] != null ? rg[x[0]] : "") + '"></label>'; }).join("") +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-ghc-rsave="' + gid + '">Save ranges</button></div></td></tr>';
    }
    return h;
  }
  function ghcRefreshDevices(keys, btn) {
    keys = (keys || []).filter(Boolean);
    if (!keys.length) return;
    if (btn) btn.disabled = true;
    fetch("/api/greenhouse/sensors/govee/sync", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ devices: keys }) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok) { showToast((res.data && res.data.error) || "Could not refresh."); return; }
        if (Array.isArray(res.data.readings)) sensorReadings = res.data.readings;
        renderSensorFeed();
        showToast("Refreshed " + (res.data.syncedCount || 0) + " of " + keys.length + " device(s).");
        if (window.WCPPClimatePanel && window.WCPPClimatePanel.reload) window.WCPPClimatePanel.reload();
      })
      .catch(function () { showToast("Network error contacting Govee."); })
      .finally(function () { if (btn) btn.disabled = false; });
  }
  function ghcHandleTableClick(e) {
    if (e.target.closest("[data-ghc-clearfilter]")) {
      sensorFilter = "all"; sensorSearchQuery = "";
      var fs = $("sensorFilterSelect"); if (fs) fs.value = "all";
      var si = $("sensorSearchInput"); if (si) si.value = "";
      renderSensorFeed();
      return true;
    }
    var rf = e.target.closest("[data-ghc-refresh],[data-ghc-refresh-dev]");
    if (rf) {
      var ks = [];
      if (rf.hasAttribute("data-ghc-refresh-dev")) ks = [rf.getAttribute("data-ghc-refresh-dev")];
      else { try { ks = JSON.parse(rf.getAttribute("data-ghc-refresh") || "[]"); } catch (err) { ks = []; } }
      ghcRefreshDevices(ks, rf);
      return true;
    }
    var t = e.target.closest("[data-ghc-toggle]");
    if (t) {
      var g = ghc.groups.find(function (x) { return x.id === t.getAttribute("data-ghc-toggle"); });
      if (g) { g.collapsed = !g.collapsed; ghcSaveGroups(); renderSensorFeed(); }
      return true;
    }
    var rn = e.target.closest("[data-ghc-rename]");
    if (rn) {
      var g2 = ghc.groups.find(function (x) { return x.id === rn.getAttribute("data-ghc-rename"); });
      if (!g2) return true;
      var nm = window.prompt("Rename group:", g2.name);
      if (nm && nm.trim()) { g2.name = nm.trim().slice(0, 40); ghcSaveGroups(); }
      return true;
    }
    var rgb = e.target.closest("[data-ghc-ranges]");
    if (rgb) { var id = rgb.getAttribute("data-ghc-ranges"); ghc.openRanges = ghc.openRanges === id ? null : id; renderSensorFeed(); return true; }
    var rs = e.target.closest("[data-ghc-rsave]");
    if (rs) {
      var gid = rs.getAttribute("data-ghc-rsave");
      var g3 = ghc.groups.find(function (x) { return x.id === gid; });
      var form = rs.closest("[data-ghc-rform]");
      if (g3 && form) {
        var rr = {};
        form.querySelectorAll("input[data-k]").forEach(function (inp) { if (inp.value !== "" && Number.isFinite(Number(inp.value))) rr[inp.getAttribute("data-k")] = Number(inp.value); });
        g3.ranges = rr; ghc.openRanges = null; ghcSaveGroups(); showToast("Saved ranges for " + g3.name + ".");
      }
      return true;
    }
    var dl = e.target.closest("[data-ghc-delete]");
    if (dl) {
      var did = dl.getAttribute("data-ghc-delete");
      var g4 = ghc.groups.find(function (x) { return x.id === did; });
      if (!g4 || !window.confirm("Delete group \"" + g4.name + "\"? Its devices move to Ungrouped.")) return true;
      ghc.groups = ghc.groups.filter(function (x) { return x.id !== did; });
      Object.keys(ghc.devices).forEach(function (k) { if (ghc.devices[k].groupId === did) ghc.devices[k].groupId = null; });
      ghcSaveGroups();
      return true;
    }
    return false;
  }
  function ghcMoveDevice(key, groupId, beforeKey) {
    var d = ghcDevice(key);
    d.groupId = groupId || null;
    if (beforeKey && beforeKey !== key) {
      var members = Object.keys(ghc.devices).filter(function (k) { return (ghc.devices[k].groupId || null) === d.groupId && k !== key; })
        .sort(function (a, b) { return (ghc.devices[a].sortIndex || 0) - (ghc.devices[b].sortIndex || 0); });
      var at = members.indexOf(beforeKey);
      members.splice(at < 0 ? members.length : at, 0, key);
      members.forEach(function (k, i) { ghc.devices[k].sortIndex = i; });
      if (ghc.prefs.sort !== "custom") { ghc.prefs.sort = "custom"; ghcSavePrefs(); }
      ghcSaveDevices(members);
    } else {
      ghcSaveDevices([key]);
    }
    renderSensorFeed();
  }
  function ghcBindTable(table) {
    if (table.dataset.ghcBound) return;
    table.dataset.ghcBound = "1";
    var dragKey = null;
    table.addEventListener("change", function (e) {
      var sel = e.target.closest("[data-ghc-move]");
      if (sel) ghcMoveDevice(sel.getAttribute("data-ghc-move"), sel.value || null);
    });
    table.addEventListener("dragstart", function (e) {
      var tr = e.target.closest && e.target.closest("tr[data-ghc-key]");
      if (!tr) return;
      dragKey = tr.getAttribute("data-ghc-key");
      tr.classList.add("is-dragging");
      try { e.dataTransfer.setData("text/plain", dragKey); e.dataTransfer.effectAllowed = "move"; } catch (err) {}
    });
    table.addEventListener("dragend", function () {
      dragKey = null;
      table.querySelectorAll(".is-dragging,.is-drop").forEach(function (x) { x.classList.remove("is-dragging", "is-drop"); });
    });
    table.addEventListener("dragover", function (e) {
      if (!dragKey) return;
      var tgt = e.target.closest("tr[data-ghc-drop], tr[data-ghc-key]");
      if (!tgt) return;
      e.preventDefault();
      table.querySelectorAll(".is-drop").forEach(function (x) { x.classList.remove("is-drop"); });
      tgt.classList.add("is-drop");
    });
    table.addEventListener("drop", function (e) {
      if (!dragKey) return;
      var tgt = e.target.closest("tr[data-ghc-drop], tr[data-ghc-key]");
      if (!tgt) return;
      e.preventDefault();
      var key = dragKey; dragKey = null;
      if (tgt.hasAttribute("data-ghc-drop")) ghcMoveDevice(key, tgt.getAttribute("data-ghc-drop") || null);
      else ghcMoveDevice(key, tgt.getAttribute("data-ghc-group") || null, tgt.getAttribute("data-ghc-key"));
    });
  }

  function renderSensorFeed() {
    var tbody = $("sensorFeedBody");
    if (!tbody) return;
    var dot = $("sensorLiveDot");
    var clk = $("sensorLiveClock");
    var setupDet = $("sensorSetupDetails");
    if (dot && clk) {
      if (sensorReadings.length) {
        dot.classList.add("is-live");
        clk.textContent = "Live · " + new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      } else {
        dot.classList.remove("is-live");
        clk.textContent = "Idle";
      }
    }
    if (setupDet && sensorReadings.length && !setupDet.dataset.userToggled) {
      setupDet.open = false;
    }
    renderSensorFilterOptions();
    var filtered = getFilteredSensorReadings();
    renderSensorAlert();
    renderSensorSummary(filtered);
    renderSensorZoneSpread(filtered);
    renderSensorDewPointBar(filtered);
    renderSensorTrend();
    if (ensureEquipment().some(function (x) { return x.type === "sensor"; })) {
      recalculateAll();
    }
    var latest = filtered.find(function (r) { return r.tempC != null || r.rhPct != null; });
    if (latest) {
      evaluateSensorRules(latest);
      maybeAutoLogSensorReading(latest);
    }
    var table = tbody.closest("table");
    if (table) {
      ghcRenderToolbar(table);
      ghcBindTable(table);
      Array.prototype.slice.call(table.querySelectorAll("tbody.ghc-group")).forEach(function (b) { b.remove(); });
    }
    ghcLoad();
    var COLS = 9;
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="' + COLS + '" style="text-align:center;color:var(--gh-muted);padding:12px;">No sensor readings match this filter. Sync Govee, import a Govee CSV, or POST to your webhook.</td></tr>';
      return;
    }
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    function rowHtml(r) {
      var idx = sensorReadings.indexOf(r);
      var key = ghcKey(r.deviceName);
      var dev = ghc.devices[key] || {};
      var gid = ghc.paid ? (dev.groupId || "") : "";
      var oor = ghcOor(r, ghcRangesFor(gid || null));
      var vpd = calcSensorVpd(r.tempC, r.rhPct);
      var extras = [];
      if (r.powerState) {
        var duty = calcPlugDutyCycle(r.deviceName || "");
        extras.push("Power: " + String(r.powerState).toUpperCase() + (duty ? " (" + duty.pct + "% · ~$" + duty.cost.toFixed(2) + "/d)" : ""));
      }
      if (r.parPpfd != null) extras.push(Math.round(r.parPpfd) + " PPFD");
      if (r.ecMs != null) extras.push("EC " + r.ecMs);
      if (r.ph != null) extras.push("pH " + r.ph);
      var goveeSwitchBtn = "";
      if (r.source === "govee" && r.powerState) {
        var nextOn = String(r.powerState).toLowerCase() !== "on";
        goveeSwitchBtn = '<button type="button" class="ghd-btn ghd-btn-sm" data-govee-toggle="' + idx + '" data-next-on="' + (nextOn ? "1" : "0") + '" title="Toggle Govee smart plug / appliance">' + (nextOn ? "Turn ON" : "Turn OFF") + "</button> ";
      }
      var moveSel = "";
      if (ghc.paid && ghc.groups.length) {
        moveSel = '<select class="ghc-move' + (touch ? " is-touch" : "") + '" data-ghc-move="' + escapeHtml(key) + '" aria-label="Move to group"><option value="">Move to… (Ungrouped)</option>' +
          ghc.groups.map(function (g) { return '<option value="' + g.id + '"' + (g.id === gid ? " selected" : "") + ">" + escapeHtml(g.name) + "</option>"; }).join("") + "</select> ";
      }
      var dragAttr = ghc.paid ? ' draggable="' + (!touch) + '" data-ghc-key="' + escapeHtml(key) + '" data-ghc-group="' + gid + '"' : "";
      return (
        "<tr" + dragAttr + ">" +
        "<td>" + (ghc.paid && !touch ? '<span class="ghc-grip" title="Drag onto a group">' + GHC_SVG.grip + "</span>" : "") + "<strong>" + escapeHtml(getSensorDisplayName(r.deviceName)) + "</strong>" + (r.deviceModel ? '<div style="font-size:0.75rem;color:var(--gh-muted);">' + escapeHtml(r.deviceModel) + "</div>" : "") + formatSetpointDelta(r) + "</td>" +
        '<td><span class="ghd-badge">' + escapeHtml(r.source || "webhook") + "</span></td>" +
        '<td class="' + (oor.temp ? "ghc-oor" : "") + '">' + ghcFmtTemp(r.tempC) + "</td>" +
        '<td class="' + (oor.rh ? "ghc-oor" : "") + '">' + (r.rhPct != null ? Math.round(Number(r.rhPct)) + "%" : "—") + "</td>" +
        '<td class="' + (oor.vpd ? "ghc-oor" : "") + '">' + (vpd != null ? vpd.toFixed(2) + " kPa" : "—") + "</td>" +
        '<td class="' + (oor.co2 ? "ghc-oor" : "") + '">' + (r.co2Ppm != null ? Math.round(Number(r.co2Ppm)) + " ppm" : "—") + "</td>" +
        "<td>" + (extras.length ? escapeHtml(extras.join(" · ")) : "—") + "</td>" +
        '<td style="white-space:nowrap;">' + escapeHtml(formatSensorTime(r.recordedAt)) + '<div style="font-size:0.75rem;">' + formatSensorAgeBadge(r.recordedAt) + "</div></td>" +
        '<td style="white-space:nowrap;">' +
        moveSel + goveeSwitchBtn +
        (r.source === "govee" ? '<button type="button" class="ghd-btn ghd-btn-sm ghc-refresh" data-ghc-refresh-dev="' + escapeHtml(ghcKey(r.deviceName)) + '" aria-label="Refresh this device only" title="Ping only this device">' + GHC_SVG.refresh + "</button> " : "") +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-sensor-pin="' + idx + '" title="Pin live sensor badge onto Floorplan map">Pin</button> ' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-sensor-rename="' + idx + '" title="Give this sensor a friendly zone name">Rename</button> ' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-sensor-hide="' + idx + '" title="Hide or show this device in greenhouse telemetry">' + (isSensorHidden(r.deviceName) ? "Unhide" : "Hide") + '</button> ' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-sensor-apply="' + idx + '" title="Apply Temp/RH to Greenhouse Climate">Apply</button> ' +
        '<button type="button" class="ghd-btn ghd-btn-sm" data-sensor-log="' + idx + '" title="Log reading to Crop Measurement Notebook">Log</button>' +
        "</td>" +
        "</tr>"
      );
    }
    if (!ghc.paid || !ghc.groups.length) {
      tbody.innerHTML = ghcSortRows(filtered).map(rowHtml).join("");
      return;
    }
    // Grouped view shows one row per device (its latest reading) so moved devices never appear twice.
    var latestByKey = {};
    filtered.forEach(function (r) {
      var k = ghcKey(r.deviceName);
      var cur = latestByKey[k];
      if (!cur || Number(r.recordedAt || 0) > Number(cur.recordedAt || 0)) latestByKey[k] = r;
    });
    var buckets = {};
    Object.keys(latestByKey).forEach(function (k) {
      var r = latestByKey[k];
      var gid = (ghc.devices[k] || {}).groupId || "";
      if (gid && !ghc.groups.some(function (g) { return g.id === gid; })) gid = "";
      (buckets[gid] = buckets[gid] || []).push(r);
    });
    ghcSortGroups(ghc.groups).forEach(function (g) {
      var rows = ghcSortRows(buckets[g.id] || []);
      var b = document.createElement("tbody");
      b.className = "ghc-group" + (g.collapsed ? " is-collapsed" : "");
      b.setAttribute("data-ghc-gid", g.id);
      b.innerHTML = ghcGroupHeader(g, rows, COLS) + (g.collapsed ? "" : (rows.length ? rows.map(rowHtml).join("") : '<tr class="ghc-empty"><td colspan="' + COLS + '">Drag devices here' + (touch ? " or use “Move to…”" : "") + ".</td></tr>"));
      tbody.parentNode.insertBefore(b, tbody);
    });
    var un = ghcSortRows(buckets[""] || []);
    var filterOn = (sensorFilter && sensorFilter !== "all") || sensorSearchQuery;
    var notice = filterOn ? '<tr class="ghc-filter-note"><td colspan="' + COLS + '">Filtered view: showing only ' +
      escapeHtml(sensorSearchQuery ? "“" + sensorSearchQuery + "”" : getSensorDisplayName(String(sensorFilter).replace(/^(dev|src):/, ""))) +
      '. Other devices are still in their groups. <button type="button" class="ghd-btn ghd-btn-sm" data-ghc-clearfilter>Show all devices</button></td></tr>' : "";
    tbody.innerHTML = ghcGroupHeader(null, un, COLS) + un.map(rowHtml).join("");
    if (notice) {
      var first = tbody.parentNode.querySelector("tbody.ghc-group") || tbody;
      first.insertAdjacentHTML("afterbegin", notice);
    }
  }

  function loadSensorsConfig() {
    var statusEl = $("sensorGoveeStatus");
    var badgeEl = $("sensorGoveeBadge");
    var clearKeyBtn = $("sensorGoveeClearBtn");
    var urlInput = $("sensorWebhookUrl");

    fetch("/api/greenhouse/sensors/config", { credentials: "same-origin" })
      .then(function (r) {
        if (r.status === 401) {
          if (statusEl) statusEl.innerHTML = 'Sign in to enable live Govee Wi-Fi sync &amp; your personal webhook, or use <strong>Import Govee CSV</strong> now.';
          renderSensorSnippet();
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        if (!data) return;
        if (data.authenticated === false) {
          if (statusEl) statusEl.innerHTML = 'Sign in to enable live Govee Wi-Fi sync &amp; your personal webhook, or use <strong>Import Govee CSV</strong> now.';
          renderSensorSnippet();
          return;
        }
        if (!data.ok) return;
        sensorWebhookUrl = data.webhookUrl || "";
        if (urlInput) urlInput.value = sensorWebhookUrl;
        if (badgeEl) {
          badgeEl.textContent = data.hasGoveeKey ? "Linked (" + (data.goveeKeyHint || "••••") + ")" : "Not linked";
        }
        if (clearKeyBtn) clearKeyBtn.hidden = !data.hasGoveeKey;
        if (statusEl) {
          statusEl.textContent = data.hasGoveeKey
            ? "Govee API key saved securely on server. Click Sync Govee to pull live Wi-Fi readings."
            : "Paste your Govee API key (Govee Home app → Settings → Apply for API Key) or import a Govee CSV.";
        }
        sensorReadings = Array.isArray(data.readings) ? data.readings : [];
        renderSensorFeed();
        renderSensorSnippet();
        if (sensorAutoApply) {
          var newest = sensorReadings.find(function (r) { return r.tempC != null || r.rhPct != null; });
          if (newest) applySensorReadingToClimate(newest, true);
        }
      })
      .catch(function () {
        renderSensorSnippet();
      });
  }

  function parseGoveeCsv(text, filename) {
    var lines = String(text || "").split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
    if (lines.length < 2) return null;
    var header = lines[0].toLowerCase();
    var cols = lines[0].split(",").map(function (c) { return c.replace(/^"|"$/g, "").trim().toLowerCase(); });
    var isF = header.indexOf("fahrenheit") !== -1 || header.indexOf("°f") !== -1 || header.indexOf("(f)") !== -1;
    var tempIdx = cols.findIndex(function (c) { return c.indexOf("temp") !== -1; });
    var rhIdx = cols.findIndex(function (c) { return c.indexOf("humid") !== -1 || c === "rh" || c === "rh%"; });
    var timeIdx = cols.findIndex(function (c) { return c.indexOf("time") !== -1 || c.indexOf("date") !== -1; });
    if (tempIdx === -1 && rhIdx === -1) return null;

    var temps = [];
    var rhs = [];
    var series = [];
    var latestTemp = null;
    var latestRh = null;
    var latestTs = Math.floor(Date.now() / 1000);

    for (var i = 1; i < lines.length; i++) {
      var parts = lines[i].split(",").map(function (p) { return p.replace(/^"|"$/g, "").trim(); });
      if (parts.length < 2) continue;
      var t = tempIdx >= 0 ? parseFloat(parts[tempIdx]) : NaN;
      var h = rhIdx >= 0 ? parseFloat(parts[rhIdx]) : NaN;
      var ptT = null, ptRh = null;
      if (!isNaN(t)) {
        if (isF || t > 50) t = ((t - 32) * 5) / 9;
        temps.push(t);
        latestTemp = t;
        ptT = t;
      }
      if (!isNaN(h) && h >= 0 && h <= 100) {
        rhs.push(h);
        latestRh = h;
        ptRh = h;
      }
      if (ptT != null || ptRh != null) {
        series.push({ t: ptT, rh: ptRh, vpd: calcSensorVpd(ptT, ptRh) });
      }
      if (timeIdx >= 0 && parts[timeIdx]) {
        var parsedDate = Date.parse(parts[timeIdx].replace(" ", "T"));
        if (!isNaN(parsedDate)) latestTs = Math.floor(parsedDate / 1000);
      }
    }
    if (!temps.length && !rhs.length) return null;
    // Downsample CSV series to <= 48 points for crisp trend plotting
    if (series.length > 48) {
      var sampled = [];
      var step = (series.length - 1) / 47;
      for (var s = 0; s < 48; s++) sampled.push(series[Math.round(s * step)]);
      sensorCsvHistory = sampled;
    } else {
      sensorCsvHistory = series;
    }
    var avgT = temps.length ? temps.reduce(function (a, b) { return a + b; }, 0) / temps.length : null;
    var avgRh = rhs.length ? rhs.reduce(function (a, b) { return a + b; }, 0) / rhs.length : null;
    var label = (filename || "Govee CSV").replace(/\.csv$/i, "").slice(0, 48);
    return {
      source: "govee_csv",
      deviceName: label,
      deviceModel: temps.length + " rows (avg " + (avgT != null ? avgT.toFixed(1) + "°C" : "—") + " / " + (avgRh != null ? Math.round(avgRh) + "%" : "—") + ")",
      tempC: latestTemp != null ? Math.round(latestTemp * 10) / 10 : null,
      rhPct: latestRh != null ? Math.round(latestRh * 10) / 10 : null,
      recordedAt: latestTs
    };
  }

  function initSensorsHub() {
    if (!$("ghdSensorsCard")) return;
    renderSensorSnippet();
    loadSensorsConfig();

    var saveKeyBtn = $("sensorGoveeSaveBtn");
    if (saveKeyBtn) {
      saveKeyBtn.addEventListener("click", function () {
        var inp = $("sensorGoveeKeyInput");
        var key = inp ? inp.value.trim() : "";
        if (!key) { showToast("Paste your Govee API key first."); return; }
        fetch("/api/greenhouse/sensors/config", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ goveeApiKey: key })
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
          .then(function (res) {
            if (!res.ok) { showToast((res.data && res.data.error) || "Sign in to save your Govee API key."); return; }
            if (inp) inp.value = "";
            showToast("Govee API key saved.");
            loadSensorsConfig();
          })
          .catch(function () { showToast("Network error saving Govee key."); });
      });
    }

    var clearKeyBtn = $("sensorGoveeClearBtn");
    if (clearKeyBtn) {
      clearKeyBtn.addEventListener("click", function () {
        fetch("/api/greenhouse/sensors/config", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ goveeApiKey: null })
        })
          .then(function (r) { if (r.ok) { showToast("Govee API key removed."); loadSensorsConfig(); } })
          .catch(function () {});
      });
    }

    var syncBtn = $("sensorGoveeSyncBtn");
    if (syncBtn) {
      syncBtn.addEventListener("click", function () {
        syncBtn.disabled = true;
        var orig = syncBtn.textContent;
        syncBtn.textContent = "Syncing…";
        fetch("/api/greenhouse/sensors/govee/sync", { method: "POST", credentials: "same-origin" })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
          .then(function (res) {
            if (!res.ok) {
              showToast((res.data && res.data.error) || "Could not sync Govee devices.");
              return;
            }
            sensorReadings = Array.isArray(res.data.readings) ? res.data.readings : sensorReadings;
            renderSensorFeed();
            showToast("Synced " + (res.data.syncedCount || 0) + " Govee device(s).");
          })
          .catch(function () { showToast("Network error contacting Govee sync."); })
          .finally(function () {
            syncBtn.disabled = false;
            syncBtn.textContent = orig;
          });
      });
    }

    var refreshBtn = $("sensorRefreshBtn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", function () {
        loadSensorsConfig();
        showToast("Sensor feed refreshed.");
      });
    }

    var clearFeedBtn = $("sensorClearBtn");
    if (clearFeedBtn) {
      clearFeedBtn.addEventListener("click", function () {
        sensorReadings = [];
        renderSensorFeed();
        fetch("/api/greenhouse/telemetry", { method: "DELETE", credentials: "same-origin" }).catch(function () {});
        showToast("Sensor feed cleared.");
      });
    }

    var rotateBtn = $("sensorWebhookRotateBtn");
    if (rotateBtn) {
      rotateBtn.addEventListener("click", function () {
        fetch("/api/greenhouse/sensors/config", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rotateWebhookToken: true })
        })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (!data || !data.webhookUrl) { showToast("Sign in to rotate webhook token."); return; }
            sensorWebhookUrl = data.webhookUrl;
            var urlInput = $("sensorWebhookUrl");
            if (urlInput) urlInput.value = sensorWebhookUrl;
            renderSensorSnippet();
            showToast("Generated new webhook URL.");
          })
          .catch(function () {});
      });
    }

    var copyUrlBtn = $("sensorWebhookCopyBtn");
    if (copyUrlBtn) {
      copyUrlBtn.addEventListener("click", function () {
        if (!sensorWebhookUrl) { showToast("Sign in to generate your webhook URL."); return; }
        if (navigator.clipboard) navigator.clipboard.writeText(sensorWebhookUrl).then(function () { showToast("Webhook URL copied!"); });
      });
    }

    var snipSel = $("sensorSnippetSelect");
    if (snipSel) snipSel.addEventListener("change", renderSensorSnippet);

    var copySnipBtn = $("sensorSnippetCopyBtn");
    if (copySnipBtn) {
      copySnipBtn.addEventListener("click", function () {
        var pre = $("sensorSnippetCode");
        if (pre && navigator.clipboard) {
          navigator.clipboard.writeText(pre.textContent || "").then(function () { showToast("Setup snippet copied!"); });
        }
      });
    }

    var csvBtn = $("sensorCsvBtn");
    var csvInput = $("sensorCsvInput");
    if (csvBtn && csvInput) {
      csvBtn.addEventListener("click", function () { csvInput.click(); });
      csvInput.addEventListener("change", function () {
        var file = csvInput.files && csvInput.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var parsed = parseGoveeCsv(reader.result, file.name);
          if (!parsed) { showToast("Could not find Temp/Humidity columns in CSV."); return; }
          sensorReadings.unshift(parsed);
          renderSensorFeed();
          showToast("Imported " + file.name + " — click Apply or Log on the row!");
        };
        reader.readAsText(file);
        csvInput.value = "";
      });
    }

    var feedBody = $("sensorFeedBody");
    if (feedBody) {
      (feedBody.closest("table") || feedBody).addEventListener("click", function (e) {
        if (ghcHandleTableClick(e)) return;
        var toggleBtn = e.target && e.target.closest ? e.target.closest("[data-govee-toggle]") : null;
        if (toggleBtn) {
          var dev = sensorReadings[Number(toggleBtn.getAttribute("data-govee-toggle"))];
          if (!dev) return;
          var nextOn = toggleBtn.getAttribute("data-next-on") === "1";
          toggleBtn.disabled = true;
          fetch("/api/greenhouse/sensors/govee/control", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sku: dev.deviceModel || "", deviceName: dev.deviceName || "", on: nextOn })
          })
            .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
            .then(function (res) {
              if (!res.ok) { showToast((res.data && res.data.error) || "Could not toggle Govee device."); return; }
              if (Array.isArray(res.data.readings)) sensorReadings = res.data.readings;
              renderSensorFeed();
              showToast((dev.deviceName || "Govee device") + " turned " + (nextOn ? "ON" : "OFF") + ".");
            })
            .catch(function () { showToast("Network error toggling Govee device."); })
            .finally(function () { toggleBtn.disabled = false; });
          return;
        }
        var pinBtn = e.target && e.target.closest ? e.target.closest("[data-sensor-pin]") : null;
        if (pinBtn) {
          var pr = sensorReadings[Number(pinBtn.getAttribute("data-sensor-pin"))];
          if (!pr) return;
          pushUndoSnapshot();
          var eqList = ensureEquipment();
          var pinId = "eq-sensor-" + Date.now().toString(36).slice(-4);
          eqList.push({
            id: pinId,
            type: "sensor",
            label: getSensorDisplayName(pr.deviceName || "Live Sensor"),
            deviceName: pr.deviceName || "Sensor",
            color: "#15803d",
            xM: snapVal(state.site.lengthM * 0.5),
            yM: snapVal(state.site.widthM * state.site.bays * 0.5),
            rotationDeg: 0
          });
          selectedBenchId = null;
          selectedEquipId = pinId;
          recalculateAll();
          var fpTab = $("tab-floorplan");
          if (fpTab) fpTab.click();
          showToast("Pinned " + (pr.deviceName || "Sensor") + " onto the Floorplan — drag it to its exact zone!");
          return;
        }
        var renameBtn = e.target && e.target.closest ? e.target.closest("[data-sensor-rename]") : null;
        if (renameBtn) {
          var rr = sensorReadings[Number(renameBtn.getAttribute("data-sensor-rename"))];
          if (!rr) return;
          var rawKey = String(rr.deviceName || "Sensor").trim();
          var nextName = window.prompt("Friendly zone name for \"" + rawKey + "\":", getSensorDisplayName(rawKey));
          if (nextName === null) return;
          nextName = nextName.trim();
          if (nextName) sensorAliases[rawKey] = nextName;
          else delete sensorAliases[rawKey];
          try { localStorage.setItem("wcpp_gh_sensor_aliases", JSON.stringify(sensorAliases)); } catch (e) {}
          ghcSaveDevices([rawKey]);
          renderSensorFeed();
          showToast(nextName ? "Renamed to \"" + nextName + "\"." : "Reset device name.");
          return;
        }
        var hideBtn = e.target && e.target.closest ? e.target.closest("[data-sensor-hide]") : null;
        if (hideBtn) {
          var hr = sensorReadings[Number(hideBtn.getAttribute("data-sensor-hide"))];
          if (!hr) return;
          var hKey = String(hr.deviceName || "Sensor").trim();
          if (hiddenSensorDevices[hKey]) {
            delete hiddenSensorDevices[hKey];
            showToast("Unhid \"" + getSensorDisplayName(hKey) + "\" in greenhouse telemetry.");
          } else {
            hiddenSensorDevices[hKey] = true;
            showToast("Hid \"" + getSensorDisplayName(hKey) + "\" from greenhouse telemetry.");
          }
          try { localStorage.setItem("wcpp_gh_hidden_sensors", JSON.stringify(hiddenSensorDevices)); } catch (err) {}
          ghcSaveDevices([hKey]);
          renderSensorFeed();
          return;
        }
        var applyBtn = e.target && e.target.closest ? e.target.closest("[data-sensor-apply]") : null;
        if (applyBtn) {
          var r = sensorReadings[Number(applyBtn.getAttribute("data-sensor-apply"))];
          applySensorReadingToClimate(r, false);
          return;
        }
        var logBtn = e.target && e.target.closest ? e.target.closest("[data-sensor-log]") : null;
        if (logBtn) {
          var row = sensorReadings[Number(logBtn.getAttribute("data-sensor-log"))];
          if (!row) return;
          var vpd = calcSensorVpd(row.tempC, row.rhPct);
          var today = new Date().toISOString().slice(0, 10);
          var crop = getActiveCrop();
          cropLog.unshift({
            date: today,
            crop: crop ? crop.name : "Greenhouse",
            heightCm: "",
            stemMm: "",
            trussLeaf: "",
            vpd: vpd != null ? vpd.toFixed(2) : "",
            ec: row.ecMs != null ? String(row.ecMs) : "",
            ph: row.ph != null ? String(row.ph) : "",
            yieldKg: "",
            notes: (row.deviceName || "Sensor") + " (" + (row.source || "sync") + "): " +
              (row.tempC != null ? Number(row.tempC).toFixed(1) + "°C " : "") +
              (row.rhPct != null ? Math.round(Number(row.rhPct)) + "% RH" : "") +
              (row.powerState ? " [" + row.powerState.toUpperCase() + "]" : "")
          });
          state.cropNotebook = cropLog;
          saveState(true);
          recalculateAll();
          showToast("Logged sensor reading to Crop Measurement Notebook!");
        }
      });
    }

    var pollSel = $("sensorAutoPollSelect");
    if (pollSel) {
      pollSel.addEventListener("change", function () {
        if (sensorPollTimer) { clearInterval(sensorPollTimer); sensorPollTimer = null; }
        var secs = Number(pollSel.value) || 0;
        if (secs > 0) {
          sensorPollTimer = setInterval(function () { loadSensorsConfig(); }, secs * 1000);
          showToast("Auto-polling sensor feed every " + (secs / 60) + " min.");
        } else {
          showToast("Sensor auto-polling paused.");
        }
      });
    }

    var autoApplyBtn = $("sensorAutoApplyBtn");
    if (autoApplyBtn) {
      autoApplyBtn.addEventListener("click", function () {
        sensorAutoApply = !sensorAutoApply;
        autoApplyBtn.setAttribute("aria-pressed", sensorAutoApply ? "true" : "false");
        autoApplyBtn.textContent = sensorAutoApply ? "Auto-Apply: On" : "Auto-Apply: Off";
        if (sensorAutoApply) {
          var newest = sensorReadings.find(function (r) { return r.tempC != null || r.rhPct != null; });
          if (newest) applySensorReadingToClimate(newest, true);
        }
        showToast(sensorAutoApply ? "Auto-Apply ON: newest sensor readings will drive Climate gauges." : "Auto-Apply OFF.");
      });
    }

    var testWebhookBtn = $("sensorTestWebhookBtn");
    if (testWebhookBtn) {
      testWebhookBtn.addEventListener("click", function () {
        if (!sensorWebhookUrl) { showToast("Sign in first to test your personal webhook."); return; }
        testWebhookBtn.disabled = true;
        var simT = Math.round((20 + Math.random() * 5) * 10) / 10;
        var simRh = Math.round(58 + Math.random() * 16);
        fetch(sensorWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source: "dewenwils",
            device: "DEWENWILS Smart Box (Test)",
            tempC: simT,
            rh: simRh,
            state: "on"
          })
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
          .then(function (res) {
            if (!res.ok) { showToast((res.data && res.data.error) || "Webhook test failed."); return; }
            sensorCsvHistory = [];
            loadSensorsConfig();
            showToast("Webhook verified! Logged " + simT + "°C / " + simRh + "% RH.");
          })
          .catch(function () { showToast("Network error testing webhook."); })
          .finally(function () { testWebhookBtn.disabled = false; });
      });
    }

    var exportCsvBtn = $("sensorExportCsvBtn");
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener("click", function () {
        if (!sensorReadings.length) { showToast("No sensor readings to export."); return; }
        var rows = [["Recorded_ISO", "Device", "Model", "Source", "Temp_C", "RH_Pct", "VPD_kPa", "CO2_ppm", "PPFD", "EC_mS", "pH", "Power"]];
        sensorReadings.forEach(function (r) {
          var vpd = calcSensorVpd(r.tempC, r.rhPct);
          rows.push([
            r.recordedAt ? new Date(r.recordedAt * 1000).toISOString() : "",
            r.deviceName || "",
            r.deviceModel || "",
            r.source || "",
            r.tempC != null ? r.tempC : "",
            r.rhPct != null ? r.rhPct : "",
            vpd != null ? vpd.toFixed(2) : "",
            r.co2Ppm != null ? r.co2Ppm : "",
            r.parPpfd != null ? r.parPpfd : "",
            r.ecMs != null ? r.ecMs : "",
            r.ph != null ? r.ph : "",
            r.powerState || ""
          ]);
        });
        var csv = rows.map(function (cols) {
          return cols.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(",");
        }).join("\n");
        var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "wcpp-greenhouse-sensors-" + new Date().toISOString().slice(0, 10) + ".csv";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        showToast("Exported " + sensorReadings.length + " sensor readings to CSV.");
      });
    }

    var autoLogBtn = $("sensorAutoLogBtn");
    if (autoLogBtn) {
      autoLogBtn.addEventListener("click", function () {
        sensorAutoLog = !sensorAutoLog;
        autoLogBtn.setAttribute("aria-pressed", sensorAutoLog ? "true" : "false");
        autoLogBtn.textContent = sensorAutoLog ? "Auto-Log: On" : "Auto-Log: Off";
        showToast(sensorAutoLog ? "Auto-Log enabled (logs every 15 min on new readings)." : "Auto-Log turned off.");
      });
    }

    var notifyBtn = $("sensorNotifyBtn");
    if (notifyBtn) {
      notifyBtn.addEventListener("click", function () {
        if (!sensorNotifyEnabled && typeof Notification !== "undefined" && Notification.permission === "default") {
          Notification.requestPermission().then(function (perm) {
            sensorNotifyEnabled = perm === "granted";
            notifyBtn.setAttribute("aria-pressed", sensorNotifyEnabled ? "true" : "false");
            notifyBtn.textContent = sensorNotifyEnabled ? "Alerts: On" : "Alerts: Off";
            showToast(sensorNotifyEnabled ? "Browser threshold alerts enabled." : "Notification permission not granted.");
          });
          return;
        }
        sensorNotifyEnabled = !sensorNotifyEnabled;
        notifyBtn.setAttribute("aria-pressed", sensorNotifyEnabled ? "true" : "false");
        notifyBtn.textContent = sensorNotifyEnabled ? "Alerts: On" : "Alerts: Off";
        showToast(sensorNotifyEnabled ? "Browser threshold alerts enabled." : "Browser alerts turned off.");
      });
    }

    var frostIn = $("sensorFrostInput");
    var heatIn = $("sensorHeatInput");
    var rhIn = $("sensorRhInput");
    if (frostIn) frostIn.value = sensorThresholds.frostC;
    if (heatIn) heatIn.value = sensorThresholds.heatC;
    if (rhIn) rhIn.value = sensorThresholds.rhMax;
    function saveThresholds() {
      if (frostIn && Number.isFinite(Number(frostIn.value))) sensorThresholds.frostC = Number(frostIn.value);
      if (heatIn && Number.isFinite(Number(heatIn.value))) sensorThresholds.heatC = Number(heatIn.value);
      if (rhIn && Number.isFinite(Number(rhIn.value))) sensorThresholds.rhMax = Number(rhIn.value);
      try { localStorage.setItem("wcpp_gh_sensor_thresholds", JSON.stringify(sensorThresholds)); } catch (e) {}
      renderSensorAlert();
    }
    if (frostIn) frostIn.addEventListener("change", saveThresholds);
    if (heatIn) heatIn.addEventListener("change", saveThresholds);
    if (rhIn) rhIn.addEventListener("change", saveThresholds);

    var filterSel = $("sensorFilterSelect");
    if (filterSel) {
      filterSel.addEventListener("change", function () {
        sensorFilter = filterSel.value || "all";
        renderSensorFeed();
      });
    }
    var showHiddenBtn = $("sensorShowHiddenBtn");
    if (showHiddenBtn) {
      showHiddenBtn.addEventListener("click", function () {
        showHiddenSensors = !showHiddenSensors;
        renderSensorFeed();
      });
    }

    var trendSvg = $("sensorTrendSvg");
    if (trendSvg) {
      function scrubTrend(clientX) {
        if (!sensorTrendPts.length) return;
        var rect = trendSvg.getBoundingClientRect();
        if (!rect.width) return;
        var relX = ((clientX - rect.left) / rect.width) * 600;
        var frac = Math.max(0, Math.min(1, (relX - 32) / (600 - 44)));
        var idx = Math.round(frac * (sensorTrendPts.length - 1));
        var pt = sensorTrendPts[idx];
        var tip = $("sensorTrendTooltip");
        var cur = $("sensorTrendCursor");
        if (cur) {
          var cx = 32 + (idx / Math.max(1, sensorTrendPts.length - 1)) * (600 - 44);
          cur.setAttribute("x1", cx.toFixed(1));
          cur.setAttribute("x2", cx.toFixed(1));
          cur.setAttribute("opacity", "0.75");
        }
        if (tip && pt) {
          tip.textContent =
            (pt.device ? pt.device + " · " : "") +
            (pt.t != null ? Number(pt.t).toFixed(1) + "°C" : "—") + " · " +
            (pt.rh != null ? Math.round(Number(pt.rh)) + "% RH" : "—") + " · " +
            (pt.vpd != null ? Number(pt.vpd).toFixed(2) + " kPa" : "—") +
            (pt.time ? " (" + pt.time + ")" : "");
        }
      }
      trendSvg.addEventListener("pointermove", function (e) { scrubTrend(e.clientX); });
      trendSvg.addEventListener("mousemove", function (e) { scrubTrend(e.clientX); });
      trendSvg.addEventListener("touchmove", function (e) {
        if (e.touches && e.touches[0]) scrubTrend(e.touches[0].clientX);
      }, { passive: true });
      trendSvg.addEventListener("pointerleave", function () {
        var cur = $("sensorTrendCursor");
        if (cur) cur.setAttribute("opacity", "0");
      });
    }

    var rulesToggle = $("sensorRulesToggleBtn");
    var ruleAddBtn = $("ruleAddBtn");
    var rulesList = $("sensorRulesList");
    renderSensorRules();
    if (rulesToggle) {
      rulesToggle.addEventListener("click", function () {
        sensorRulesEnabled = !sensorRulesEnabled;
        rulesToggle.setAttribute("aria-pressed", sensorRulesEnabled ? "true" : "false");
        rulesToggle.textContent = sensorRulesEnabled ? "Rules Engine: On" : "Rules Engine: Off";
        showToast(sensorRulesEnabled ? "Automation Rules Engine active." : "Automation Rules Engine paused.");
      });
    }
    if (ruleAddBtn) {
      ruleAddBtn.addEventListener("click", function () {
        var target = ($("ruleTargetInput") && $("ruleTargetInput").value || "").trim();
        var val = Number($("ruleValInput") && $("ruleValInput").value);
        if (!target || !Number.isFinite(val)) { showToast("Enter a threshold value and Govee device name."); return; }
        sensorRules.push({
          metric: $("ruleMetricSelect").value,
          op: $("ruleOpSelect").value,
          value: val,
          action: $("ruleActionSelect").value,
          target: target,
          lastFiredAt: 0
        });
        try { localStorage.setItem("wcpp_gh_sensor_rules", JSON.stringify(sensorRules)); } catch (e) {}
        $("ruleTargetInput").value = "";
        renderSensorRules();
        showToast("Added automation rule for " + target + ".");
      });
    }
    if (rulesList) {
      rulesList.addEventListener("click", function (e) {
        var del = e.target && e.target.closest ? e.target.closest("[data-rule-del]") : null;
        if (!del) return;
        sensorRules.splice(Number(del.getAttribute("data-rule-del")), 1);
        try { localStorage.setItem("wcpp_gh_sensor_rules", JSON.stringify(sensorRules)); } catch (e) {}
        renderSensorRules();
      });
    }

    var chimeBtn = $("sensorChimeBtn");
    if (chimeBtn) {
      chimeBtn.addEventListener("click", function () {
        sensorChimeEnabled = !sensorChimeEnabled;
        chimeBtn.setAttribute("aria-pressed", sensorChimeEnabled ? "true" : "false");
        chimeBtn.textContent = sensorChimeEnabled ? "Chime: On" : "Chime: Off";
        if (sensorChimeEnabled) playSensorAlertChime();
      });
    }

    var heatmapBtn = $("sensorHeatmapBtn");
    if (heatmapBtn) {
      heatmapBtn.addEventListener("click", function () {
        sensorHeatmapEnabled = !sensorHeatmapEnabled;
        heatmapBtn.setAttribute("aria-pressed", sensorHeatmapEnabled ? "true" : "false");
        heatmapBtn.textContent = sensorHeatmapEnabled ? "Map Halos: On" : "Map Halos: Off";
        recalculateAll();
      });
    }

    var copyReportBtn = $("sensorCopyReportBtn");
    if (copyReportBtn) {
      copyReportBtn.addEventListener("click", function () {
        if (!sensorReadings.length) { showToast("No sensor readings to copy."); return; }
        var report = buildSensorClimateReport();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(report).then(function () {
            showToast("Copied daily greenhouse climate report!");
          });
        }
      });
    }

    var rulesWrap = $("sensorRulesWrap");
    if (rulesWrap) {
      rulesWrap.addEventListener("click", function (e) {
        var pBtn = e.target && e.target.closest ? e.target.closest("[data-rule-preset]") : null;
        if (!pBtn) return;
        var kind = pBtn.getAttribute("data-rule-preset");
        var presets = {
          frost: { metric: "tempC", op: "lt", value: 5, action: "on", target: "Heater Plug" },
          botrytis: { metric: "rhPct", op: "gt", value: 82, action: "on", target: "Exhaust Fan" },
          heat: { metric: "tempC", op: "gt", value: 29, action: "on", target: "Cooling Fan" },
          vpd: { metric: "vpd", op: "gt", value: 1.4, action: "on", target: "Humidifier" }
        };
        var p = presets[kind];
        if (!p) return;
        sensorRules.push(Object.assign({ lastFiredAt: 0 }, p));
        try { localStorage.setItem("wcpp_gh_sensor_rules", JSON.stringify(sensorRules)); } catch (e) {}
        renderSensorRules();
        showToast("Added preset rule for " + p.target + ".");
      });
    }

    var searchIn = $("sensorSearchInput");
    if (searchIn) {
      searchIn.addEventListener("input", function () {
        sensorSearchQuery = (searchIn.value || "").trim();
        renderSensorFeed();
      });
    }

    var setupDet = $("sensorSetupDetails");
    if (setupDet) {
      setupDet.addEventListener("toggle", function () {
        setupDet.dataset.userToggled = "1";
      });
    }

    var demoBtn = $("sensorDemoBtn");
    if (demoBtn) {
      demoBtn.addEventListener("click", function () {
        var nowSec = Math.floor(Date.now() / 1000);
        var demo = [
          { deviceName: "North Tomato Bench", deviceModel: "Govee H5179", source: "govee", tempC: 23.4, rhPct: 66, co2Ppm: 840, recordedAt: nowSec - 90 },
          { deviceName: "South Prop Table", deviceModel: "Govee H5075", source: "govee", tempC: 25.1, rhPct: 74, recordedAt: nowSec - 180 },
          { deviceName: "Ridge Exhaust Sensor", deviceModel: "Dreo Air", source: "home_assistant", tempC: 27.2, rhPct: 58, recordedAt: nowSec - 300 },
          { deviceName: "Heater Smart Plug", deviceModel: "DEWENWILS WiFi Box", source: "dewenwils", tempC: 18.8, rhPct: 71, powerState: "off", recordedAt: nowSec - 420 },
          { deviceName: "North Tomato Bench", deviceModel: "Govee H5179", source: "govee", tempC: 21.8, rhPct: 69, recordedAt: nowSec - 3600 },
          { deviceName: "Heater Smart Plug", deviceModel: "DEWENWILS WiFi Box", source: "dewenwils", tempC: 15.2, rhPct: 78, powerState: "on", recordedAt: nowSec - 7200 },
          { deviceName: "North Tomato Bench", deviceModel: "Govee H5179", source: "govee", tempC: 16.4, rhPct: 77, recordedAt: nowSec - 14400 },
          { deviceName: "South Prop Table", deviceModel: "Govee H5075", source: "govee", tempC: 17.9, rhPct: 80, recordedAt: nowSec - 21600 }
        ];
        sensorReadings = demo.concat(sensorReadings);
        renderSensorFeed();
        showToast("Loaded 4 demo BC greenhouse sensors — try Hover Scrub, Pin, or Copy Report!");
      });
    }

    // Wave 5: Window slicer, Unpin Map, Clipboard Print, Auto-Fix, Seasonal Presets, Quick SVG, Shortcuts Modal
    var winSel = $("sensorWindowSelect");
    if (winSel) winSel.addEventListener("change", function () { renderSensorFeed(); });

    var clearPinsBtn = $("sensorClearPinsBtn");
    if (clearPinsBtn) {
      clearPinsBtn.addEventListener("click", function () {
        var eq = ensureEquipment();
        var before = eq.length;
        state.equipment = eq.filter(function (x) { return x.type !== "sensor"; });
        var removed = before - state.equipment.length;
        if (removed > 0) {
          saveState();
          recalculateAll();
          showToast("Unpinned " + removed + " sensor badge" + (removed === 1 ? "" : "s") + " from floorplan.");
        } else {
          showToast("No pinned sensor badges on floorplan.");
        }
      });
    }

    var clipBtn = $("sensorPrintClipboardBtn");
    if (clipBtn) {
      clipBtn.addEventListener("click", function () {
        var report = buildSensorClimateReport();
        var w = window.open("", "_blank", "width=760,height=680");
        if (!w) { showToast("Popup blocked — allow popups to print clipboard sheet."); return; }
        var html = '<!doctype html><html><head><title>Greenhouse Daily Clipboard</title><style>body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111;line-height:1.5}h1{font-size:18px;margin:0 0 8px;border-bottom:2px solid #2d5a3c;padding-bottom:6px}pre{background:#f8fafc;border:1px solid #cbd5e1;padding:14px;border-radius:8px;white-space:pre-wrap;font-size:13px}.meta{font-size:12px;color:#475569;margin-bottom:12px}</style></head><body><h1>West Coast Plant Project — Greenhouse Daily Clipboard</h1><div class="meta">Printed ' + new Date().toLocaleString() + ' · Active Crop: ' + escapeHtml((getActiveCrop() || {}).name || "Custom") + '</div><pre>' + escapeHtml(report) + '</pre><script>window.print();<\/script></body></html>';
        w.document.open();
        w.document.write(html);
        w.document.close();
      });
    }

    var alertBanner = $("sensorAlertBanner");
    if (alertBanner) {
      alertBanner.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("[data-sensor-autofix]") : null;
        if (!btn) return;
        var fix = btn.getAttribute("data-sensor-autofix");
        if (fix === "frost") {
          state.climate.nightTempC = Math.max(12, Number(state.climate.nightTempC || 12));
          state.climate.airTempC = Math.max(18, Number(state.climate.airTempC || 18));
        } else if (fix === "heat") {
          state.climate.dayTempC = Math.min(26, Number(state.climate.dayTempC || 26));
          state.climate.airTempC = Math.min(24, Number(state.climate.airTempC || 24));
        } else if (fix === "rh") {
          state.climate.rhPct = 65;
        } else {
          var crop = getActiveCrop();
          if (crop) {
            state.climate.airTempC = crop.tempDayC || 22;
            state.climate.rhPct = 68;
          }
        }
        syncInputsFromState();
        saveState();
        recalculateAll();
        showToast("Applied recommended Studio climate adjustment (" + fix + ").");
      });
    }

    var seasonSel = $("ghdSeasonPresetSelect");
    if (seasonSel) {
      var SEASON_PRESETS = {
        winter_prop: { label: "Winter Propagator", air: 22, day: 23, night: 19, rh: 75, co2: 650, frost: 8, heat: 30, rhMax: 88 },
        spring_seed: { label: "Spring Seedlings", air: 20, day: 21, night: 15, rh: 68, co2: 800, frost: 5, heat: 30, rhMax: 85 },
        summer_fruit: { label: "Summer Tomato/Pepper", air: 25, day: 26, night: 18, rh: 65, co2: 950, frost: 8, heat: 33, rhMax: 82 },
        cool_overwinter: { label: "Cool Overwinter", air: 8, day: 10, night: 4, rh: 60, co2: 450, frost: 2, heat: 22, rhMax: 80 },
        bc_native_harden: { label: "BC Native Plant Hardening", air: 15, day: 16, night: 9, rh: 62, co2: 450, frost: 1, heat: 26, rhMax: 85 }
      };
      seasonSel.addEventListener("change", function () {
        var p = SEASON_PRESETS[seasonSel.value];
        if (!p) return;
        state.climate.airTempC = p.air;
        state.climate.dayTempC = p.day;
        state.climate.nightTempC = p.night;
        state.climate.rhPct = p.rh;
        state.climate.co2Ppm = p.co2;
        sensorThresholds.frostC = p.frost;
        sensorThresholds.heatC = p.heat;
        sensorThresholds.rhMax = p.rhMax;
        if ($("sensorFrostInput")) $("sensorFrostInput").value = p.frost;
        if ($("sensorHeatInput")) $("sensorHeatInput").value = p.heat;
        if ($("sensorRhInput")) $("sensorRhInput").value = p.rhMax;
        try { localStorage.setItem("wcpp_sensor_thresholds_v1", JSON.stringify(sensorThresholds)); } catch (e) {}
        syncInputsFromState();
        saveState();
        recalculateAll();
        renderSensorAlert();
        showToast("Applied " + p.label + " preset (" + p.air + "°C · " + p.rh + "% RH).");
        seasonSel.value = "";
      });
    }

    var svgBtn = $("ghdQuickSvgBtn");
    if (svgBtn) {
      svgBtn.addEventListener("click", function () {
        var svg = $("ghdFloorplanSvg");
        if (!svg) return;
        var clone = svg.cloneNode(true);
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        var blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + clone.outerHTML], { type: "image/svg+xml;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "greenhouse-floorplan.svg";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        showToast("Downloaded greenhouse-floorplan.svg");
      });
    }

    var scModal = $("ghdShortcutsModal");
    var scBtn = $("ghdShortcutsBtn");
    var scClose = $("ghdShortcutsCloseBtn");
    function toggleShortcutsModal(force) {
      if (!scModal) return;
      var nextOpen = typeof force === "boolean" ? force : scModal.hidden;
      scModal.hidden = !nextOpen;
    }
    if (scBtn) scBtn.addEventListener("click", function () { toggleShortcutsModal(); });
    if (scClose) scClose.addEventListener("click", function () { toggleShortcutsModal(false); });
    if (scModal) {
      scModal.addEventListener("click", function (ev) {
        if (ev.target === scModal) toggleShortcutsModal(false);
      });
    }
    document.addEventListener("keydown", function (ev) {
      var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (ev.key === "?") {
        ev.preventDefault();
        toggleShortcutsModal();
      } else if (ev.key === "Escape" && scModal && !scModal.hidden) {
        toggleShortcutsModal(false);
      } else if ((ev.key === "l" || ev.key === "L") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        var lockBtn = $("studioLockBtn");
        if (lockBtn) { ev.preventDefault(); lockBtn.click(); }
      }
    });
  }

  function init() {
    loadState();
    applyGardenBridge();
    populateSelects();
    syncInputsFromState();
    bindEvents();
    bindStudioEvents();
    renderAccessGate();
    recalculateAll();
    loadLiveDatasets();
    loadCloudProjects();
    initSensorsHub();
    checkSharedLink();
    checkProfileToolPlacement();
    checkDashboardDeepLinks();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
