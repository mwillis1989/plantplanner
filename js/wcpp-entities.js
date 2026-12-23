(function (global) {
  "use strict";
  if (global.WCPPEntities) return;

  var CACHE = (global.__WCPP_ENTITY_CACHE__ = global.__WCPP_ENTITY_CACHE__ || {});
  var PHOTO_MEM = {};
  var DRAWER_ID = "wcpp-entity-drawer";
  var BACKDROP_ID = "wcpp-entity-backdrop";

  var historyStack = [];
  var lastTriggerEl = null;
  var drawerReady = false;

  // =========================================================================
  // 1. INLINE SVG ICONS (aria-hidden, zero raw emojis)
  // =========================================================================
  var ICONS = {
    bio: '<svg class="wcpp-tok-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4v12M6 8c-2 0-3.5 1.5-3.5 3.5S4 15 6 15h8c2 0 3.5-1.5 3.5-3.5S16 8 14 8"/><path d="M7 6.5a3 3 0 0 1 6 0V8H7V6.5Z"/><path d="M4.5 6 6.5 8M15.5 6 13.5 8M2.5 11.5h2M15.5 11.5h2"/></svg>',
    pest: '<svg class="wcpp-tok-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 2.5 16.5h15L10 3Z"/><path d="M10 8v4M10 14.5h.01"/></svg>',
    plant: '<svg class="wcpp-tok-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16c1-6 5-10 12-11-1 7-5 11-11 11H4Z"/><path d="M4 16 10.5 9.5"/></svg>',
    crop: '<svg class="wcpp-tok-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 17V9"/><path d="M10 11C10 7.5 7 5 3.5 5 3.5 8.5 6 11 10 11Z"/><path d="M10 9c0-3 2.5-5.5 6.5-5.5 0 3.5-2.5 5.5-6.5 5.5Z"/></svg>',
    latin: '<svg class="wcpp-tok-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H16v14H6.5A2.5 2.5 0 0 0 4 18V4.5Z"/><path d="M4 15.5A2.5 2.5 0 0 1 6.5 13H16"/></svg>',
    close: '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg>',
    back: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5"/></svg>',
    bookmark: '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3.5h10v13l-5-3-5 3v-13Z"/></svg>',
    bookmarkFill: '<svg viewBox="0 0 20 20" width="15" height="15" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3.5h10v13l-5-3-5 3v-13Z"/></svg>',
    external: '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v8M16 4 7 13"/><path d="M13 12v4H4V7h4"/></svg>',
    bag: '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h10l1 9.5H4L5 7Z"/><path d="M7.5 7V5.5a2.5 2.5 0 0 1 5 0V7"/></svg>',
    calc: '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="12" height="15" rx="2"/><path d="M7 6.5h6M7 10.5h.01M10 10.5h.01M13 10.5h.01M7 13.5h.01M10 13.5h.01M13 13.5h.01"/></svg>',
    grid: '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>',
    calendar: '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12.5" rx="2"/><path d="M3 8.5h14M7 2.5v3M13 2.5v3"/></svg>',
    search: '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m13.5 13.5 3.5 3.5"/></svg>'
  };

  // =========================================================================
  // 2. HELPERS
  // =========================================================================
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’']/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function slugify(s) {
    return norm(s).replace(/\s+/g, "-");
  }

  function isMeaningful(val) {
    var s = String(val == null ? "" : val).trim();
    return Boolean(s && !/^(coming soon|n\/a|none|unknown|-|—)$/i.test(s));
  }

  function splitList(val) {
    if (Array.isArray(val)) return val.map(function (x) { return String(x || "").trim(); }).filter(isMeaningful);
    if (!isMeaningful(val)) return [];
    return String(val)
      .split(/[;,\n•|]+/)
      .map(function (s) { return s.replace(/\s*\([^)]*\)\s*$/, "").trim(); })
      .filter(function (s) { return s.length > 1 && isMeaningful(s); });
  }

  var POPOUT_SVG = {
    leaf: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
    bug: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/></svg>',
    book: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
    edit: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>'
  };

  var INSECT_FAMILY_COMMON = {
    Papilionidae: "Swallowtails",
    Nymphalidae: "Brush-footed Butterflies",
    Pieridae: "Whites & Sulphurs",
    Lycaenidae: "Blues & Hairstreaks",
    Hesperiidae: "Skippers",
    Noctuidae: "Owlet Moths",
    Geometridae: "Geometer Moths",
    Tortricidae: "Leafroller Moths",
    Oecophoridae: "Concealer Moths",
    Pyralidae: "Snout Moths",
    Gelechiidae: "Twirler Moths",
    Elachistidae: "Grass-miner Moths",
    Coleophoridae: "Casebearer Moths",
    Arctiidae: "Tiger Moths",
    Erebidae: "Tiger & Underwing Moths",
    Pterophoridae: "Plume Moths",
    Sesiidae: "Clearwing Moths",
    Lasiocampidae: "Tent Caterpillars",
    Gracillariidae: "Leaf Blotch Miners",
    Sphingidae: "Hawk & Sphinx Moths",
    Saturniidae: "Giant Silk Moths",
    Notodontidae: "Prominent Moths",
    Yponomeutidae: "Ermine Moths",
    Heliozelidae: "Shield Bearer Moths",
    Crambidae: "Grass Veneer Moths",
    Depressariidae: "Flat-body Moths",
    Apidae: "Bumble & Carpenter Bees",
    Megachilidae: "Mason & Leafcutter Bees",
    Andrenidae: "Mining Bees",
    Halictidae: "Sweat Bees"
  };

  function formatHostSiteNote(rawSite) {
    var t = String(rawSite || "").replace(/^on,\s*/i, "").replace(/,\s*on$/i, "").trim();
    if (!t || /^on$/i.test(t)) return "";
    var low = t.toLowerCase();
    if (low === "in leaves") return "larvae mine inside leaves";
    if (low === "on leaves") return "larvae feed on foliage";
    if (low === "in leaves, on leaves" || low === "on leaves, in leaves") return "larvae mine & feed on foliage";
    if (low === "in stems") return "larvae bore & overwinter in stems";
    if (low === "in roots") return "larvae bore in roots";
    if (low === "in roots/stems" || low === "in stems/roots") return "larvae bore in stems & roots";
    if (low === "on seeds" || low === "in/on seeds, on seeds") return "larvae feed on seeds";
    if (low === "on flowers") return "larvae feed on flowers";
    if (low === "on flowers/fruits") return "larvae feed on flowers & fruits";
    if (low === "on flowers/leaves") return "larvae feed on flowers & foliage";
    if (low === "on flowers/fruits/leaves") return "larvae feed on flowers, fruits & foliage";
    if (low === "in fruits/on leaves" || low === "in fruits/leaves") return "larvae feed in fruits & on foliage";
    if (low === "in rolled leaves" || low === "in tied leaves") return "larvae feed in rolled/tied leaves";
    if (low === "in tied flowers/leaves") return "larvae feed in tied flowers & leaves";
    if (low === "on buds" || low === "in buds/shoots") return "larvae feed on buds & shoots";
    if (low === "in fruits, on seeds") return "larvae feed in fruits & on seeds";
    if (low === "in stems/on leaves, on fruits") return "larvae bore in stems & feed on leaves/fruits";
    if (low === "on umbels") return "larvae feed on flower umbels";
    return "larvae " + t;
  }

  function parseHostInsects(raw) {
    var s = String(raw || "").trim();
    var families = [];
    var famSeen = {};
    var items = [];
    if (!s) return { families: families, items: items };
    function addFam(fam) {
      if (fam && !famSeen[fam]) {
        famSeen[fam] = true;
        families.push(fam);
      }
    }
    s.split(/\s*;\s*/).forEach(function (entry) {
      entry = entry.trim();
      if (!entry) return;
      var pm = entry.match(/^([^(]+?)\s*\((.+)\)\s*$/);
      if (pm) {
        var sp = pm[1].trim();
        var note = pm[2].trim();
        var site = "";
        if (note.indexOf("—") !== -1) {
          var idx = note.lastIndexOf("—");
          var left = note.slice(0, idx).trim();
          var right = note.slice(idx + 1).trim();
          if (/^[A-Z][a-z]+idae$/.test(right)) {
            addFam(right);
            site = formatHostSiteNote(left);
          } else {
            site = formatHostSiteNote(note);
          }
        } else if (/^[A-Z][a-z]+idae$/.test(note)) {
          addFam(note);
        } else {
          site = formatHostSiteNote(note);
        }
        items.push({ sp: sp, site: site });
        return;
      }
      var ci = entry.indexOf(":");
      if (ci > 0) {
        items.push({ sp: entry.slice(0, ci).trim(), site: formatHostSiteNote(entry.slice(ci + 1).trim()) });
        return;
      }
      items.push({ sp: entry, site: "" });
    });
    return { families: families, items: items };
  }

  function renderCollapsibleChips(chipsArray, limit) {
    var arr = (chipsArray || []).filter(Boolean);
    var max = typeof limit === "number" && limit > 0 ? limit : 8;
    if (!arr.length) return "";
    if (arr.length <= max) {
      return '<div class="wcpp-ed-chips">' + arr.join("") + "</div>";
    }
    var head = arr.slice(0, max).join("");
    var tail = arr.slice(max).join("");
    var moreCount = arr.length - max;
    return (
      '<div class="wcpp-ed-chips wcpp-chips-collapsible">' +
        head +
        '<span class="wcpp-more-chips-extra" hidden>' + tail + "</span>" +
        '<button type="button" class="wcpp-more-chips-btn" aria-expanded="false" data-more-count="' + moreCount + '">+ Show ' + moreCount + " more</button>" +
      "</div>"
    );
  }

  function renderHostInsectsBlock(raw, opts) {
    var parsed = typeof raw === "string" ? parseHostInsects(raw) : raw;
    if (!parsed || (!parsed.items.length && !parsed.families.length)) return "";
    var limit = opts && opts.limit ? opts.limit : 8;
    var insectNames = (opts && opts.insectNames) || (CACHE.insectNamesData || {});
    var speciesChips = parsed.items.map(function (it) {
      var common = insectNames[it.sp] || insectNames[it.sp.toLowerCase()] || "";
      var labelHtml = "<i>" + esc(it.sp) + "</i>" + (common ? ' <span class="wcpp-taxon-common">(' + esc(common) + ")</span>" : "");
      var noteHtml = it.site ? ' <span class="wcpp-host-site">· ' + esc(it.site) + "</span>" : "";
      return '<button type="button" class="wcpp-host-pill" data-wcpp-entity="insect" data-wcpp-id="' + esc(it.sp) + '">' + labelHtml + noteHtml + "</button>";
    });
    var html = '<div class="wcpp-host-block" data-wcpp-no-autolink="1">';
    if (speciesChips.length) {
      html += renderCollapsibleChips(speciesChips, limit);
    }
    if (parsed.families.length) {
      var famChips = parsed.families.map(function (fam) {
        var common = INSECT_FAMILY_COMMON[fam] || "";
        var lbl = esc(fam) + (common ? ' <span class="wcpp-taxon-common">(' + esc(common) + ")</span>" : "");
        return '<a class="wcpp-host-fam-pill" href="/plants.html?q=' + encodeURIComponent(fam) + '">' + lbl + "</a>";
      });
      html += '<div class="wcpp-host-fam-row"><span class="wcpp-host-fam-lbl">Host Insect Families:</span>' + renderCollapsibleChips(famChips, 8) + "</div>";
    }
    html += "</div>";
    return html;
  }

  function renderPhScaleHtml(rawVal) {
    if (!isMeaningful(rawVal)) return "";
    var s = String(rawVal).trim();
    var m = s.match(/(\d+(?:\.\d+)?)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)/i);
    var single = !m && s.match(/\bpH\s*(\d+(?:\.\d+)?)\b/i);
    var soilNote = s.replace(/\bpH\s*\d+(?:\.\d+)?(?:\s*(?:[-–—]|to)\s*\d+(?:\.\d+)?)?/ig, "").replace(/^[;,\s·•]+|[;,\s·•]+$/g, "").trim();
    if (m || single) {
      var lo = m ? parseFloat(m[1]) : parseFloat(single[1]);
      var hi = m ? parseFloat(m[2]) : lo;
      if (lo > hi) { var tmp = lo; lo = hi; hi = tmp; }
      var leftPct = Math.max(0, Math.min(100, ((lo - 4.0) / 5.0) * 100));
      var rightPct = Math.max(leftPct + 4, Math.min(100, ((hi - 4.0) / 5.0) * 100));
      var phLabel = lo === hi ? ("pH " + lo.toFixed(1)) : ("pH " + lo.toFixed(1) + "–" + hi.toFixed(1));
      var desc = hi <= 6.5 ? "Acidic" : (lo >= 7.5 ? "Alkaline" : (lo < 6.5 && hi > 7.2 ? "Acidic to Alkaline" : (lo < 6.5 ? "Acidic to Neutral" : (hi > 7.2 ? "Neutral to Alkaline" : "Neutral"))));
      return (
        '<div class="wcpp-ph-wrap">' +
          (soilNote ? '<div class="wcpp-ph-soil-note">' + esc(soilNote) + "</div>" : "") +
          '<div class="wcpp-ph-pill-row"><span class="wcpp-ph-pill">' + esc(phLabel) + " · " + esc(desc) + "</span></div>" +
          '<div class="wcpp-ph-bar" aria-label="' + esc(phLabel) + '">' +
            '<span class="wcpp-ph-bar-fill" style="left:' + leftPct.toFixed(1) + '%;width:' + Math.max(4, rightPct - leftPct).toFixed(1) + '%;"></span>' +
          "</div>" +
          '<div class="wcpp-ph-scale"><span>4.0 Acidic</span><span>7.0 Neutral</span><span>9.0 Alkaline</span></div>' +
        "</div>"
      );
    }
    var words = s.split(/[;,·•]+/).map(function (x) { return x.trim(); }).filter(isMeaningful);
    if (!words.length) return esc(s);
    return '<div class="wcpp-ed-chips">' + words.map(function (w) { return '<span class="wcpp-ph-pill">' + esc(w) + "</span>"; }).join("") + "</div>";
  }

  function fetchJsonOnce(key, path) {
    if (CACHE[key]) return CACHE[key];
    CACHE[key] = fetch(path, { credentials: "same-origin" })
      .then(function (r) {
        if (!r.ok) throw new Error("Failed to load " + path);
        return r.json();
      })
      .catch(function () {
        CACHE[key] = null;
        return null;
      });
    return CACHE[key];
  }

  // =========================================================================
  // 3. LAZY-CACHED DATASET LOADERS & INDICES
  // =========================================================================
  function loadInsectNames() {
    if (CACHE.insectNames) return CACHE.insectNames;
    CACHE.insectNames = fetchJsonOnce("insectNamesRaw", "/data/insect_common_names.json?v=20261220b").then(function (data) {
      return (data && typeof data === "object") ? data : {};
    }).catch(function () { return {}; });
    return CACHE.insectNames;
  }

  function loadInsectProfiles() {
    if (CACHE.insectProfiles) return CACHE.insectProfiles;
    CACHE.insectProfiles = fetchJsonOnce("insectProfilesRaw", "/data/insect_profiles.json?v=20261220m").then(function (data) {
      return (data && typeof data === "object") ? data : {};
    }).catch(function () { return {}; });
    return CACHE.insectProfiles;
  }

  function loadBios() {
    if (CACHE.biosIdx) return CACHE.biosIdx;
    CACHE.biosIdx = fetchJsonOnce("biosRaw", "/data/bios_base.json").then(function (list) {
      var arr = Array.isArray(list) ? list : [];
      var byId = Object.create(null);
      var byKey = Object.create(null);
      arr.forEach(function (item) {
        if (!item) return;
        var id = String(item.id || slugify(item.scientificName || item.metabolite || "")).trim();
        if (id) byId[id.toLowerCase()] = item;
        var keys = [id, item.scientificName, item.metabolite]
          .concat(splitList(item.tradeNames))
          .concat(splitList(item.synonyms));
        keys.forEach(function (k) {
          var nk = norm(k);
          if (nk && !byKey[nk]) byKey[nk] = item;
        });
      });
      return { list: arr, byId: byId, byKey: byKey };
    });
    return CACHE.biosIdx;
  }

  function loadPlants212() {
    if (CACHE.plants212Idx) return CACHE.plants212Idx;
    CACHE.plants212Idx = fetchJsonOnce("plants212Raw", "/data/plants_bc_native.json").then(function (list) {
      var arr = Array.isArray(list) ? list : [];
      var bySlug = Object.create(null);
      var byKey = Object.create(null);
      arr.forEach(function (p) {
        if (!p) return;
        var slug = String(p.URL_Slug || slugify(p.Latin_Name || p.Common_Name_Primary || "")).toLowerCase();
        if (slug) bySlug[slug] = p;
        [slug, p.Latin_Name, p.Common_Name_Primary]
          .concat(splitList(p.Common_Names_Alt))
          .concat(splitList(p.Synonyms_Basionyms))
          .forEach(function (k) {
            var nk = norm(k);
            if (nk && !byKey[nk]) byKey[nk] = p;
          });
      });
      return { list: arr, bySlug: bySlug, byKey: byKey };
    });
    return CACHE.plants212Idx;
  }

  function loadSearchIndex() {
    if (CACHE.searchIdx) return CACHE.searchIdx;
    CACHE.searchIdx = fetchJsonOnce("searchRaw", "/data/plants_search_index.json").then(function (data) {
      var rows = data && Array.isArray(data.rows) ? data.rows : [];
      var byKey = Object.create(null);
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (!Array.isArray(r)) continue;
        var c = norm(r[0]);
        var l = norm(r[1]);
        if (l && !byKey[l]) byKey[l] = r;
        if (c && !byKey[c]) byKey[c] = r;
      }
      return { rows: rows, byKey: byKey };
    });
    return CACHE.searchIdx;
  }

  function loadCrops() {
    if (CACHE.cropsIdx) return CACHE.cropsIdx;
    CACHE.cropsIdx = Promise.all([
      fetchJsonOnce("gardenCropsRaw", "/data/garden_crops.json"),
      fetchJsonOnce("bedCropsRaw", "/data/bed_simulator_crops.json"),
      fetchJsonOnce("calendarRaw", "/data/calendar_base.json")
    ]).then(function (res) {
      var gc = res[0] || { columns: [], rows: [] };
      var bc = res[1] || { crops: [] };
      var cal = Array.isArray(res[2]) ? res[2] : [];
      var cols = Array.isArray(gc.columns) ? gc.columns : [];
      var rows = Array.isArray(gc.rows) ? gc.rows : [];
      var byKey = Object.create(null);
      var bedByKey = Object.create(null);
      var calByKey = Object.create(null);

      (bc.crops || []).forEach(function (c) {
        var nk = norm(c.name);
        if (nk) bedByKey[nk] = c;
        if (c.latin) bedByKey[norm(c.latin)] = c;
      });
      cal.forEach(function (c) {
        var nk = norm(c.name);
        if (nk && !calByKey[nk]) calByKey[nk] = c;
      });

      var list = [];
      rows.forEach(function (row) {
        var obj = {};
        if (Array.isArray(row)) {
          for (var i = 0; i < cols.length && i < row.length; i++) obj[cols[i]] = row[i];
        } else if (row && typeof row === "object") {
          obj = row;
        }
        var common = String(obj["Common Name"] || obj.name || "").trim();
        var latin = String(obj["Latin Name"] || obj.latin || "").trim();
        if (!common && !latin) return;
        list.push(obj);
        if (common) byKey[norm(common)] = obj;
        if (latin) byKey[norm(latin)] = obj;
      });

      return { list: list, byKey: byKey, bedByKey: bedByKey, calByKey: calByKey };
    });
    return CACHE.cropsIdx;
  }

  function loadLatin() {
    if (CACHE.latinIdx) return CACHE.latinIdx;
    CACHE.latinIdx = fetchJsonOnce("latinRaw", "/data/latin_base.json").then(function (list) {
      var arr = Array.isArray(list) ? list : [];
      var byWord = Object.create(null);
      arr.forEach(function (entry) {
        if (!entry || !entry.word) return;
        var w = norm(entry.word);
        if (w && !byWord[w]) byWord[w] = entry;
        // Also index stem without trailing -a/-us/-um/-is for quick epithet matches
        var clean = w.replace(/^-+|-+$/g, "");
        if (clean && !byWord[clean]) byWord[clean] = entry;
      });
      return { list: arr, byWord: byWord };
    });
    return CACHE.latinIdx;
  }

  function loadInventory() {
    if (CACHE.invIdx) return CACHE.invIdx;
    var readyP = (window.WCPPAdmin && window.WCPPAdmin.ready) ? window.WCPPAdmin.ready.catch(function () {}) : Promise.resolve();
    var fromLive = false;
    CACHE.invIdx = readyP.then(function () {
      return fetch("/api/shop/inventory", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; })
        .then(function (live) {
          if (live && Array.isArray(live.items) && live.items.length) { fromLive = true; return live.items; }
          return fetchJsonOnce("invRaw", "/data/orders_inventory.json");
        });
    }).then(function (list) {
      var arr = Array.isArray(list) ? list.slice() : [];
      if (!fromLive && window.WCPPAdmin && typeof window.WCPPAdmin.applyOverrides === "function") {
        arr = window.WCPPAdmin.applyOverrides("orders_catalog", arr, "Plant_ID");
      }
      var byKey = Object.create(null);
      arr.forEach(function (item) {
        if (!item) return;
        var rawName = String(item.Plant_Name || "");
        var baseBeforeDash = rawName.split(/\s*[—–-]\s*/)[0].replace(/\([^)]*\)/g, "").trim();
        var lastWord = baseBeforeDash.split(/\s+/).pop() || "";
        var keys = [rawName, baseBeforeDash, item.Latin_Name, item.Plant_ID];
        if (lastWord.length >= 4 && !/^(plant|rose|fern|tree|bush|herb|seed|bulb|moss|lily|iris)$/i.test(lastWord)) {
          keys.push(lastWord);
        }
        keys.forEach(function (k) {
          var nk = norm(k);
          if (nk && !byKey[nk]) byKey[nk] = item;
        });
      });
      return { list: arr, byKey: byKey };
    });
    return CACHE.invIdx;
  }

  // =========================================================================
  // 4. REAL BOTANICAL PHOTO LOOKUP (Wikimedia Commons / iNaturalist ONLY)
  // =========================================================================
  function fetchRealPhoto(query) {
    var q = String(query || "").trim();
    if (!q) return Promise.resolve("");
    var key = "wcpp_ent_photo_" + norm(q);
    if (PHOTO_MEM[key] !== undefined) return Promise.resolve(PHOTO_MEM[key]);
    try {
      var cached = sessionStorage.getItem(key);
      if (cached !== null) {
        PHOTO_MEM[key] = cached;
        return Promise.resolve(cached);
      }
    } catch (_) {}

    if (typeof window.resolveSharedPlantPhoto === "function") {
      return window.resolveSharedPlantPhoto(q, "", "", "")
        .then(function (res) {
          var url = (res && res.url && /^https?:\/\//i.test(res.url)) ? res.url : "";
          PHOTO_MEM[key] = url;
          try { sessionStorage.setItem(key, url); } catch (_) {}
          return url;
        })
        .catch(function () { return ""; });
    }

    return fetch("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(q.replace(/\s+/g, "_")))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var url = d && d.thumbnail && d.thumbnail.source ? d.thumbnail.source : "";
        if (url) return url;
        return fetch("https://api.inaturalist.org/v1/taxa?q=" + encodeURIComponent(q) + "&per_page=1")
          .then(function (r2) { return r2.ok ? r2.json() : null; })
          .then(function (d2) {
            var t = d2 && d2.results && d2.results[0];
            return (t && t.default_photo && (t.default_photo.medium_url || t.default_photo.url)) || "";
          });
      })
      .catch(function () { return ""; })
      .then(function (url) {
        PHOTO_MEM[key] = url || "";
        try { sessionStorage.setItem(key, PHOTO_MEM[key]); } catch (_) {}
        return PHOTO_MEM[key];
      });
  }

  // =========================================================================
  // 5. RESOLVERS
  // =========================================================================
  var BIO_COMMON_ALIASES = {
    "aphid": "aphidoidea-overview",
    "aphids": "aphidoidea-overview",
    "green peach aphid": "myzus-persicae",
    "bumblebee": "bombus-impatiens",
    "bumblebees": "bombus-impatiens",
    "caterpillar": "lepidoptera-caterpillars",
    "caterpillars": "lepidoptera-caterpillars",
    "root weevil": "otiorhynchus-sulcatus",
    "black vine weevil": "otiorhynchus-sulcatus",
    "weevil": "otiorhynchus-sulcatus",
    "weevils": "otiorhynchus-sulcatus",
    "spider mite": "tetranychus-urticae",
    "spider mites": "tetranychus-urticae",
    "two spotted spider mite": "tetranychus-urticae",
    "thrips": "frankliniella-occidentalis",
    "western flower thrips": "frankliniella-occidentalis",
    "whitefly": "trialeurodes-vaporariorum",
    "whiteflies": "trialeurodes-vaporariorum",
    "greenhouse whitefly": "trialeurodes-vaporariorum",
    "fungus gnat": "bradysia-spp",
    "fungus gnats": "bradysia-spp",
    "mealybug": "planococcus-citri",
    "mealybugs": "planococcus-citri",
    "lacewing": "chrysoperla-carnea",
    "lacewings": "chrysoperla-carnea",
    "green lacewing": "chrysoperla-carnea",
    "ladybug": "hippodamia-convergens",
    "ladybugs": "hippodamia-convergens",
    "ladybeetle": "hippodamia-convergens",
    "ladybird": "hippodamia-convergens",
    "predatory mite": "phytoseiulus-persimilis",
    "predatory mites": "phytoseiulus-persimilis",
    "nematode": "steinernema-feltiae",
    "nematodes": "steinernema-feltiae",
    "hoverfly": "eupeodes-americanus",
    "hoverflies": "eupeodes-americanus",
    "syrphid fly": "eupeodes-americanus",
    "syrphid flies": "eupeodes-americanus",
    "parasitoid wasp": "aphidius-colemani",
    "parasitoid wasps": "aphidius-colemani",
    "damsel bug": "nabis-americoferus",
    "damsel bugs": "nabis-americoferus",
    "brown lacewing": "micromus-variegatus",
    "brown lacewings": "micromus-variegatus",
    "lady beetle": "hippodamia-convergens",
    "lady beetles": "hippodamia-convergens",
    "pirate bug": "orius-insidiosus",
    "minute pirate bug": "orius-insidiosus",
    "rove beetle": "dalotia-coriaria",
    "tachinid fly": "tachinidae-overview",
    "tachinid flies": "tachinidae-overview"
  };

  var INSECT_COMMON_ALIASES = {
    "mason bee": "osmia lignaria",
    "mason bees": "osmia lignaria",
    "orchard mason bee": "osmia lignaria",
    "blue orchard bee": "osmia lignaria",
    "leafcutter bee": "megachile",
    "leafcutter bees": "megachile",
    "sweat bee": "halictus",
    "sweat bees": "halictus",
    "mining bee": "andrena",
    "mining bees": "andrena",
    "native solitary bees": "osmia lignaria",
    "solitary bee": "osmia lignaria",
    "solitary bees": "osmia lignaria",
    "native bee": "andrena",
    "native bees": "andrena",
    "western tiger swallowtail": "papilio rutulus",
    "tiger swallowtail": "papilio rutulus",
    "swallowtail": "papilio rutulus",
    "swallowtails": "papilio rutulus",
    "anise swallowtail": "papilio zelicaon",
    "pale swallowtail": "papilio eurymedon",
    "monarch butterfly": "danaus plexippus",
    "monarch": "danaus plexippus",
    "monarchs": "danaus plexippus",
    "painted lady": "vanessa cardui",
    "red admiral": "vanessa atalanta",
    "mourning cloak": "nymphalis antiopa",
    "lorquin's admiral": "limenitis lorquini",
    "cabbage white": "pieris rapae",
    "echo azure": "celastrina echo",
    "spring azure": "celastrina echo",
    "silvery blue": "glaucopsyche lygdamus",
    "checkerspot": "euphydryas",
    "checkerspots": "euphydryas",
    "fritillary": "speyeria",
    "fritillaries": "speyeria",
    "polyphemus moth": "antheraea polyphemus",
    "white-lined sphinx": "hyles lineata",
    "sphinx moth": "hyles lineata",
    "western tent caterpillar": "malacosoma californica",
    "tent caterpillar": "malacosoma californica",
    "linden looper": "erannis tiliaria",
    "butterflies": "papilio rutulus",
    "butterfly": "papilio rutulus"
  };

  function resolveBio(idx, query) {
    if (!idx) return null;
    var raw = String(query || "").trim();
    if (!raw) return null;
    var lo = raw.toLowerCase();
    if (idx.byId[lo]) return idx.byId[lo];
    var nk = norm(raw);
    if (idx.byKey[nk]) return idx.byKey[nk];
    if (BIO_COMMON_ALIASES[nk] && idx.byId[BIO_COMMON_ALIASES[nk]]) {
      return idx.byId[BIO_COMMON_ALIASES[nk]];
    }
    // Partial scientific/metabolite match
    for (var i = 0; i < idx.list.length; i++) {
      var item = idx.list[i];
      var hay = norm((item.scientificName || "") + " " + (item.metabolite || "") + " " + (item.tradeNames || ""));
      var sn = norm(item.scientificName || "");
      if (hay && (hay.indexOf(nk) !== -1 || (nk.length > 5 && sn.length >= 4 && nk.indexOf(sn) !== -1))) {
        return item;
      }
    }
    return null;
  }

  function buildCultivarCandidates(query) {
    var raw = String(query || "").trim();
    var out = [];
    function add(s) {
      var k = norm(s);
      if (k && out.indexOf(k) === -1) out.push(k);
    }
    add(raw);
    // Normalize hybrid marker "x" / "×" (e.g. "Fragaria x ananassa" <-> "Fragaria ananassa")
    var noHybrid = raw.replace(/\s+[x×]\s+/gi, " ").replace(/['"‘’][^'"‘’]+['"‘’]/g, " ").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    add(noHybrid);
    // Try base binomial (first 2 words) for Latin names with var./subsp./cultivar
    var words = noHybrid.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      add(words[0] + " " + words[1]);
      add(words[0] + " x " + words[1]);
    }
    // Try trailing common name words (e.g. "Albion Everbearing Strawberry" -> "Strawberry", "Lacinato Kale" -> "Kale")
    if (words.length >= 2) add(words.slice(-2).join(" "));
    if (words.length >= 1) add(words[words.length - 1]);
    return out;
  }

  function resolvePlant(p212, sIdx, query) {
    var raw = String(query || "").trim();
    if (!raw) return null;
    var sl = raw.toLowerCase().replace(/^species-/, "").replace(/\.html$/, "");
    var candidates = buildCultivarCandidates(raw);
    if (p212) {
      if (p212.bySlug[sl]) return { source: "212", data: p212.bySlug[sl] };
      for (var c = 0; c < candidates.length; c++) {
        var nk = candidates[c];
        if (p212.byKey[nk]) return { source: "212", data: p212.byKey[nk] };
      }
      // Partial match in 212
      for (var i = 0; i < p212.list.length; i++) {
        var p = p212.list[i];
        var pCom = norm(p.Common_Name_Primary);
        var pLat = norm(String(p.Latin_Name || "").replace(/\s+[x×]\s+/gi, " "));
        if (candidates.indexOf(pCom) !== -1 || candidates.indexOf(pLat) !== -1) {
          return { source: "212", data: p };
        }
      }
    }
    if (sIdx) {
      for (var c2 = 0; c2 < candidates.length; c2++) {
        if (sIdx.byKey[candidates[c2]]) return { source: "index", data: sIdx.byKey[candidates[c2]] };
      }
    }
    return null;
  }

  function resolveCrop(cIdx, query) {
    if (!cIdx) return null;
    var candidates = buildCultivarCandidates(query);
    if (!candidates.length) return null;
    for (var i = 0; i < candidates.length; i++) {
      var nk = candidates[i];
      var crop = cIdx.byKey[nk] || null;
      var bed = cIdx.bedByKey[nk] || null;
      var cal = cIdx.calByKey[nk] || null;
      if (!crop && !bed && !cal) {
        var alt = nk.endsWith("es") ? nk.slice(0, -2) : (nk.endsWith("s") ? nk.slice(0, -1) : nk + "s");
        crop = cIdx.byKey[alt] || null;
        bed = cIdx.bedByKey[alt] || null;
        cal = cIdx.calByKey[alt] || null;
      }
      if (crop || bed || cal) {
        return { crop: crop, bed: bed, cal: cal };
      }
    }
    return null;
  }

  function resolveLatin(lIdx, query) {
    if (!lIdx) return null;
    var nk = norm(query);
    if (!nk) return null;
    if (lIdx.byWord[nk]) return lIdx.byWord[nk];
    // Try stripping common Latin inflection endings
    var stems = [nk.replace(/(ae|is|us|um|ii|a|i|o)$/, ""), nk.slice(0, Math.max(4, nk.length - 2))];
    for (var s = 0; s < stems.length; s++) {
      var st = stems[s];
      if (st.length < 3) continue;
      for (var i = 0; i < lIdx.list.length; i++) {
        var w = norm(lIdx.list[i].word);
        if (w === st || (w.length >= 4 && (nk.indexOf(w) === 0 || w.indexOf(st) === 0))) {
          return lIdx.list[i];
        }
      }
    }
    return null;
  }

  function getStockState(stock) {
    var st = String((stock && stock.Availability_Status) || "").toLowerCase();
    var allowPreRaw = String((stock && stock.Allow_PreOrder) != null ? stock.Allow_PreOrder : "").trim();
    var allowPre = /^(yes|true|1|on)$/i.test(allowPreRaw);
    var isPre = allowPre || (allowPreRaw === "" && st.indexOf("pre") !== -1);
    var qty = parseInt(stock && stock.Available_Qty, 10);
    var isOut = !isPre && ((isNaN(qty) ? 0 : qty) <= 0 || /out\s*of\s*stock|not\s*in\s*stock|sold\s*out|unavailable/i.test(st));
    return { isPre: isPre, isOut: isOut };
  }

  function findStockMatch(inv, name, latin) {
    if (!inv) return null;
    var n1 = norm(name);
    var n2 = norm(latin);
    return (n1 && inv.byKey[n1]) || (n2 && inv.byKey[n2]) || null;
  }

  // =========================================================================
  // 6. TOKEN BUILDER
  // =========================================================================
  function renderToken(type, id, label, opts) {
    opts = opts || {};
    var t = type === "pest" ? "bio" : type;
    var variant = opts.variant || (type === "pest" ? "pest" : t);
    var ico = ICONS[variant] || ICONS[t] || "";
    var cls = "wcpp-token wcpp-token--" + variant + (opts.compact ? " wcpp-token--sm" : "") + (opts.className ? " " + opts.className : "");
    var safeId = esc(id || label);
    var safeLabel = esc(label || id);
    return (
      '<button type="button" class="' + cls + '" ' +
      'data-wcpp-entity="' + esc(t) + '" ' +
      'data-wcpp-id="' + safeId + '" ' +
      'title="Inspect ' + safeLabel + '">' +
      ico + '<span>' + safeLabel + "</span></button>"
    );
  }

  function renderLatinTokens(binomial) {
    var raw = String(binomial || "").trim();
    if (!raw) return "";
    var parts = raw.split(/\s+/);
    return parts.map(function (w) {
      var clean = w.replace(/[^a-zA-Z-]/g, "");
      if (clean.length < 3 || /^(var|subsp|spp|cv|x)$/i.test(clean)) {
        return "<em>" + esc(w) + "</em>";
      }
      return (
        '<button type="button" class="wcpp-token wcpp-token--latin wcpp-token--inline" ' +
        'data-wcpp-entity="latin" data-wcpp-id="' + esc(clean.toLowerCase()) + '" ' +
        'title="Decode Latin epithet: ' + esc(clean) + '"><em>' + esc(w) + "</em></button>"
      );
    }).join(" ");
  }

  function parseVpdLinkFromConditions(condStr) {
    var txt = String(condStr || "");
    var tMatch = txt.match(/(\d{1,2})\s*(?:[-–to]+\s*(\d{1,2}))?\s*°?\s*C/i);
    var rhMatch = txt.match(/(\d{2})\s*(?:[-–to]+\s*(\d{2}))?\s*%\s*(?:RH)?/i);
    var url = "/calculators.html?calc=vpd";
    if (tMatch) {
      var t = tMatch[2] ? Math.round((+tMatch[1] + +tMatch[2]) / 2) : +tMatch[1];
      url += "&temp=" + encodeURIComponent(t);
    }
    if (rhMatch) {
      var rh = rhMatch[2] ? Math.round((+rhMatch[1] + +rhMatch[2]) / 2) : +rhMatch[1];
      url += "&rh=" + encodeURIComponent(rh);
    }
    return url;
  }

  // =========================================================================
  // 7. DRAWER DOM & ACCESSIBILITY (Focus Trap, Escape, Restore Focus)
  // =========================================================================
  function ensureDrawer() {
    if (drawerReady && document.getElementById(DRAWER_ID)) return;
    var backdrop = document.createElement("div");
    backdrop.id = BACKDROP_ID;
    backdrop.className = "wcpp-ed-backdrop";
    backdrop.hidden = true;
    backdrop.addEventListener("click", closeDrawer);

    var drawer = document.createElement("aside");
    drawer.id = DRAWER_ID;
    drawer.className = "wcpp-ed-drawer";
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-modal", "true");
    drawer.setAttribute("aria-labelledby", "wcpp-ed-title");
    drawer.hidden = true;
    drawer.innerHTML =
      '<div class="wcpp-ed-handle" aria-hidden="true"><span></span></div>' +
      '<header class="wcpp-ed-header">' +
        '<div class="wcpp-ed-head-left">' +
          '<button type="button" class="wcpp-ed-back" id="wcpp-ed-back" hidden aria-label="Go back to previous profile">' + ICONS.back + '<span>Back</span></button>' +
          '<span class="wcpp-ed-badge" id="wcpp-ed-badge">Profile</span>' +
        '</div>' +
        '<button type="button" class="wcpp-ed-close" id="wcpp-ed-close" aria-label="Close profile drawer">' + ICONS.close + '</button>' +
      '</header>' +
      '<div class="wcpp-ed-titlebar">' +
        '<h2 id="wcpp-ed-title" class="wcpp-ed-title">Loading…</h2>' +
        '<div id="wcpp-ed-subtitle" class="wcpp-ed-subtitle"></div>' +
      '</div>' +
      '<div id="wcpp-ed-body" class="wcpp-ed-body" tabindex="-1"></div>' +
      '<footer id="wcpp-ed-actions" class="wcpp-ed-actions"></footer>';

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);

    document.getElementById("wcpp-ed-close").addEventListener("click", closeDrawer);
    document.getElementById("wcpp-ed-back").addEventListener("click", goBack);

    document.addEventListener("keydown", function (e) {
      var d = document.getElementById(DRAWER_ID);
      if (!d || d.hidden) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeDrawer();
        return;
      }
      if (e.key === "Tab") {
        var focusables = d.querySelectorAll('a[href], button:not([disabled]):not([hidden]), input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    drawerReady = true;
  }

  function showDrawerShell() {
    ensureDrawer();
    var backdrop = document.getElementById(BACKDROP_ID);
    var drawer = document.getElementById(DRAWER_ID);
    backdrop.hidden = false;
    drawer.hidden = false;
    requestAnimationFrame(function () {
      backdrop.classList.add("is-open");
      drawer.classList.add("is-open");
    });
    document.body.classList.add("wcpp-ed-open");
    var backBtn = document.getElementById("wcpp-ed-back");
    if (backBtn) backBtn.hidden = historyStack.length <= 1;
  }

  function closeDrawer() {
    var backdrop = document.getElementById(BACKDROP_ID);
    var drawer = document.getElementById(DRAWER_ID);
    if (!drawer || drawer.hidden) return;
    backdrop.classList.remove("is-open");
    drawer.classList.remove("is-open");
    document.body.classList.remove("wcpp-ed-open");
    historyStack = [];
    setTimeout(function () {
      if (backdrop && !backdrop.classList.contains("is-open")) backdrop.hidden = true;
      if (drawer && !drawer.classList.contains("is-open")) drawer.hidden = true;
    }, 220);
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      try { lastTriggerEl.focus(); } catch (_) {}
    }
    lastTriggerEl = null;
  }

  function goBack() {
    if (historyStack.length <= 1) return;
    historyStack.pop();
    var prev = historyStack[historyStack.length - 1];
    renderEntity(prev.type, prev.id, true);
  }

  function setHeroPhotoAsync(imgId, query) {
    if (!query) return;
    fetchRealPhoto(query).then(function (url) {
      if (!url) return;
      var el = document.getElementById(imgId);
      if (!el) return;
      el.src = url;
      el.hidden = false;
      var wrap = el.closest(".wcpp-ed-hero");
      if (wrap) wrap.classList.add("has-photo");
    });
  }

  function buildSaveButtonHtml(payload) {
    var saved = Boolean(global.WCPPGardenPlan && global.WCPPGardenPlan.has(payload));
    var safePayload = esc(JSON.stringify(payload));
    return (
      '<button type="button" class="wcpp-ed-btn wcpp-ed-btn--save' + (saved ? " is-saved" : "") + '" ' +
      'data-wcpp-save-plant="' + safePayload + '" aria-pressed="' + (saved ? "true" : "false") + '">' +
      (saved ? ICONS.bookmarkFill : ICONS.bookmark) +
      '<span>' + (saved ? "Saved in My Garden" : "Save to My Garden") + "</span></button>"
    );
  }

  // =========================================================================
  // 8. ENTITY VIEW RENDERERS
  // =========================================================================
  function renderInsectView(query, biosIdx, insectNames, insectProfiles, searchIdx, p212) {
    var raw = String(query || "").trim();
    var low = raw.toLowerCase();
    var baseBinom = low.replace(/\s+(?:spp?\.|subsp\.\s+[a-z-]+|var\.\s+[a-z-]+)$/i, "").trim();
    var genusKey = baseBinom.split(/\s+/)[0] || "";

    var bioEntry = null;
    if (biosIdx) {
      var exactBio = biosIdx.byId[low] || biosIdx.byKey[norm(raw)] || biosIdx.byKey[norm(baseBinom)] || null;
      if (exactBio && !/insecticide|fungicide|herbicide|miticide|chemical|pesticide/i.test(exactBio.category || "")) {
        bioEntry = exactBio;
      }
    }
    var prof = (insectProfiles && (insectProfiles[low] || insectProfiles[baseBinom] || insectProfiles[genusKey])) || null;
    var commonName =
      (bioEntry && bioEntry.metabolite && bioEntry.metabolite !== bioEntry.scientificName ? bioEntry.metabolite : "") ||
      (insectNames && (insectNames[low] || insectNames[baseBinom] || insectNames[genusKey])) ||
      "";

    var title = commonName || raw;
    var groupLabel = (bioEntry && bioEntry.category) || (prof && prof.group) || "Insect Profile";
    var isPest = /pest/i.test(groupLabel);

    var badge = document.getElementById("wcpp-ed-badge");
    badge.textContent = groupLabel;
    badge.className = "wcpp-ed-badge " + (isPest ? "wcpp-ed-badge--pest" : "wcpp-ed-badge--bio");
    document.getElementById("wcpp-ed-title").textContent = title;
    document.getElementById("wcpp-ed-subtitle").innerHTML = "<em>" + esc(raw) + "</em>";

    var sections = [];
    if (prof && prof.img) {
      sections.push(
        '<div class="wcpp-ed-hero has-photo"><img src="' + esc(prof.img) + '" alt="' + esc(title) + '" loading="lazy"></div>' +
        (prof.attr ? '<div style="font-size:0.75rem;color:#5c6b63;margin:-8px 0 12px;text-align:right;">' + esc(prof.attr) + '</div>' : '')
      );
    }

    if (prof) {
      var capVal = function (s) {
        var c = String(s || "").trim();
        return c ? c.charAt(0).toUpperCase() + c.slice(1) : "";
      };
      var joinSorted = function (arr) {
        if (!Array.isArray(arr) || !arr.length) return "";
        return arr.map(capVal).filter(Boolean).sort(function (a, b) { return a.localeCompare(b); }).join(", ");
      };
      var pFacts = [];
      if (prof.order) pFacts.push(["Order", prof.order]);
      if (prof.family) pFacts.push(["Family", prof.family]);
      if (prof.meta && prof.meta.toLowerCase() !== "unknown") pFacts.push(["Metamorphosis", capVal(prof.meta)]);
      if (prof.wingspan) pFacts.push(["Wingspan", prof.wingspan]);
      if (prof.body_len) pFacts.push(["Body Length", prof.body_len]);
      if (prof.forewing) pFacts.push(["Forewing Length", prof.forewing]);
      if (prof.antennae && prof.antennae.length) pFacts.push(["Antennae", joinSorted(prof.antennae)]);
      if (prof.mouthparts && prof.mouthparts.length) pFacts.push(["Mouthparts", joinSorted(prof.mouthparts)]);
      if (prof.wings && prof.wings.length) pFacts.push(["Wings", joinSorted(prof.wings)]);
      if (prof.larva && prof.larva.length) pFacts.push(["Larval Stage", joinSorted(prof.larva)]);
      if (prof.flight) pFacts.push(["Flight Period", capVal(prof.flight)]);
      if (prof.voltinism) pFacts.push(["Voltinism", capVal(prof.voltinism)]);
      if (prof.overwinter && prof.overwinter.length) pFacts.push(["Overwintering", joinSorted(prof.overwinter)]);
      if (prof.habitat && prof.habitat.length) pFacts.push(["Habitat", joinSorted(prof.habitat)]);
      if (prof.diet && prof.diet.length) pFacts.push(["Diet", joinSorted(prof.diet)]);
      if (prof.behaviour && prof.behaviour.length) pFacts.push(["Behaviour", joinSorted(prof.behaviour)]);
      if (prof.iucn) pFacts.push(["IUCN Status", prof.iucn]);
      if (prof.cfia) pFacts.push(["CFIA Status", prof.cfia]);
      if (pFacts.length) {
        sections.push(
          '<dl class="wcpp-ed-facts">' +
          pFacts.map(function (f) { return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join("") +
          "</dl>"
        );
      }
      if (prof.summary && (!bioEntry || !isMeaningful(bioEntry.appearance))) {
        sections.push('<section class="wcpp-ed-sec"><h3>Field Summary</h3><p>' + esc(prof.summary) + "</p></section>");
      }
    }

    // If this insect also has a rich entry in bios_base.json (e.g. Bombus occidentalis), include its bio fields
    if (bioEntry) {
      var facts = [];
      if (isMeaningful(bioEntry.tradeNames)) facts.push(["Trade Names", bioEntry.tradeNames]);
      if (isMeaningful(bioEntry.conditions)) facts.push(["Optimal Conditions", bioEntry.conditions]);
      if (isMeaningful(bioEntry.origin)) facts.push(["Origin", bioEntry.origin]);
      if (facts.length) {
        sections.push(
          '<dl class="wcpp-ed-facts">' +
          facts.map(function (f) { return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join("") +
          "</dl>"
        );
      }
      if (isMeaningful(bioEntry.appearance)) {
        sections.push('<section class="wcpp-ed-sec"><h3>Identification</h3><p>' + esc(bioEntry.appearance) + "</p></section>");
      }
      if (isMeaningful(bioEntry.effects || bioEntry.damage)) {
        sections.push('<section class="wcpp-ed-sec"><h3>Ecological Role & Impact</h3><p>' + esc(bioEntry.effects || bioEntry.damage) + "</p></section>");
      }
      if (isMeaningful(bioEntry.usage || bioEntry.lifeCycle)) {
        sections.push('<section class="wcpp-ed-sec"><h3>Life Cycle & Notes</h3><p>' + esc(bioEntry.usage || bioEntry.lifeCycle) + "</p></section>");
      }
    }

    // Find matching Host & Visited Plants (synced insect_profiles.hosts + visited + p212 + plants_search_index)
    var searchTerm = baseBinom || low;
    var matchedPlants = [];
    var seenSlugs = Object.create(null);
    var hasHosts = !!(prof && Array.isArray(prof.hosts) && prof.hosts.length);
    var hasVisited = !!(prof && Array.isArray(prof.visited) && prof.visited.length);
    var totalMatched = 0;

    function pushUniquePlant(slug, label, latin, isNative) {
      var s = String(slug || "").toLowerCase();
      if (!s || seenSlugs[s]) return false;
      seenSlugs[s] = true;
      totalMatched++;
      if (matchedPlants.length < 120) {
        matchedPlants.push({
          slug: s,
          label: String(label || latin || s).replace(/([a-zA-Z])'S\b/g, "$1's"),
          latin: latin || "",
          native: !!isNative
        });
      }
      return true;
    }

    if (prof && Array.isArray(prof.hosts)) {
      for (var hi = 0; hi < prof.hosts.length; hi++) {
        var hp = prof.hosts[hi];
        if (hp && hp.slug) pushUniquePlant(hp.slug, hp.name || hp.latin || hp.slug, hp.latin || "", false);
      }
    }

    if (prof && Array.isArray(prof.visited)) {
      for (var vi = 0; vi < prof.visited.length; vi++) {
        var vp = prof.visited[vi];
        if (vp && vp.slug) pushUniquePlant(vp.slug, vp.name || vp.latin || vp.slug, vp.latin || "", false);
      }
    }

    if (p212 && Array.isArray(p212.list)) {
      for (var i = 0; i < p212.list.length; i++) {
        var p = p212.list[i];
        var hay = (
          (p.Common_Bee_Visitors || "") + " " +
          (p.Host_Bees_Insects_Damage || "") + " " +
          (p.Host_Butterflies_Scientific || "") + " " +
          (p.Host_Moths_Scientific || "") + " " +
          (p.Specific_Pests || "")
        ).toLowerCase();
        if (hay.indexOf(searchTerm) !== -1) {
          var slug = String(p.URL_Slug || slugify(p.Latin_Name || p.Common_Name_Primary || "")).toLowerCase();
          pushUniquePlant(slug, p.Common_Name_Primary || p.Latin_Name || slug, p.Latin_Name || "", true);
        }
      }
    }

    if (searchIdx && Array.isArray(searchIdx.rows)) {
      var bc212Rows = [];
      var otherRows = [];
      for (var j = 0; j < searchIdx.rows.length; j++) {
        var r = searchIdx.rows[j];
        if (!Array.isArray(r)) continue;
        // Schema: r[0]=common, r[1]=latin, r[2]=family, r[7]=source, r[13]=rich tags/insect text
        var rowHay = String(r[13] || "").toLowerCase();
        if (rowHay.indexOf(searchTerm) !== -1) {
          if (r[7] === "bc212") bc212Rows.push(r);
          else otherRows.push(r);
        }
      }
      var prioritized = bc212Rows.concat(otherRows);
      for (var pi = 0; pi < prioritized.length; pi++) {
        var pr = prioritized[pi];
        var rSlug = slugify(pr[1] || pr[0] || "");
        pushUniquePlant(rSlug, pr[0] || pr[1] || rSlug, pr[1] || "", pr[7] === "bc212");
      }
    }

    if (prof && prof.visited_total && Number(prof.visited_total) > totalMatched) {
      totalMatched = Number(prof.visited_total);
    }

    var plantsHeading = (!hasHosts && hasVisited) ? "Visited Plants" : "Host &amp; Visited Plants";
    var INITIAL_PLANT_CAP = 24;

    if (matchedPlants.length) {
      matchedPlants.sort(function (a, b) {
        return String(a.label || a.latin || "").localeCompare(String(b.label || b.latin || ""));
      });
      var plantPills = matchedPlants.map(function (mp, idx) {
        var display = mp.label + (mp.latin && mp.latin !== mp.label ? " (" + mp.latin + ")" : "");
        var tok = renderToken("plant", mp.slug || mp.latin || mp.label, display, { compact: true });
        return idx >= INITIAL_PLANT_CAP ? tok.replace(/^<a /, '<a data-wcpp-extra-plant="1" hidden ').replace(/^<button /, '<button data-wcpp-extra-plant="1" hidden ') : tok;
      }).join("");
      var toggleHtml = "";
      if (matchedPlants.length > INITIAL_PLANT_CAP) {
        var btnLabel = totalMatched > matchedPlants.length
          ? ("Show all " + matchedPlants.length + " loaded plants")
          : ("Show all " + matchedPlants.length + " plants");
        toggleHtml = '<button type="button" class="wcpp-ed-btn wcpp-ed-btn--secondary" id="wcpp-ed-more-plants" aria-expanded="false" style="margin-top:8px;">' + esc(btnLabel) + '</button>';
      }
      var moreNote = totalMatched > matchedPlants.length
        ? '<p class="wcpp-ed-muted" style="margin-top:8px;">Showing ' + matchedPlants.length + ' of ' + totalMatched.toLocaleString() + ' plants. Use <strong>Filter in Plant Explorer</strong> below to browse all ' + totalMatched.toLocaleString() + '.</p>'
        : '';
      sections.push(
        '<section class="wcpp-ed-sec">' +
        '<h3>' + plantsHeading + ' (' + totalMatched.toLocaleString() + ')</h3>' +
        '<div class="wcpp-ed-chips" id="wcpp-ed-plant-chips">' + plantPills + '</div>' +
        toggleHtml +
        moreNote +
        '</section>'
      );
    } else {
      sections.push(
        '<section class="wcpp-ed-sec"><h3>' + plantsHeading + '</h3>' +
        '<p class="wcpp-ed-muted">Use <strong>Filter in Plant Explorer</strong> below to search all plants referencing <em>' + esc(raw) + '</em>.</p></section>'
      );
    }

    document.getElementById("wcpp-ed-body").innerHTML = sections.join("");

    var morePlantsBtn = document.getElementById("wcpp-ed-more-plants");
    if (morePlantsBtn) {
      var origLabel = morePlantsBtn.textContent;
      morePlantsBtn.addEventListener("click", function () {
        var expanded = morePlantsBtn.getAttribute("aria-expanded") === "true";
        var nextExpanded = !expanded;
        var chipWrap = document.getElementById("wcpp-ed-plant-chips");
        if (chipWrap) {
          chipWrap.querySelectorAll('[data-wcpp-extra-plant="1"]').forEach(function (el) {
            el.hidden = !nextExpanded;
          });
        }
        morePlantsBtn.setAttribute("aria-expanded", nextExpanded ? "true" : "false");
        morePlantsBtn.textContent = nextExpanded ? "Show fewer" : origLabel;
      });
    }

    var inatUrl = (prof && prof.inat_id)
      ? ("https://www.inaturalist.org/taxa/" + encodeURIComponent(String(prof.inat_id)))
      : ("https://www.inaturalist.org/taxa/search?q=" + encodeURIComponent(raw));
    var faunaUrl = (prof && prof.slug)
      ? ("/plants.html?group=fauna&taxon=" + encodeURIComponent(prof.slug))
      : ("/plants.html?group=fauna&q=" + encodeURIComponent(raw));

    var actionsHtml =
      '<a class="wcpp-ed-btn wcpp-ed-btn--primary" href="' + esc(faunaUrl) + '">' +
      ICONS.external + '<span>Open Full BC Fauna Profile</span></a>' +
      '<button type="button" class="wcpp-ed-btn wcpp-ed-btn--secondary" id="wcpp-ed-filter-plants-btn">' +
      ICONS.search + '<span>Filter in Plant Explorer</span></button>' +
      '<a class="wcpp-ed-btn wcpp-ed-btn--secondary" href="' + esc(inatUrl) + '" target="_blank" rel="noopener noreferrer">' +
      ICONS.external + '<span>iNaturalist</span></a>';
    document.getElementById("wcpp-ed-actions").innerHTML = actionsHtml;

    var filterBtn = document.getElementById("wcpp-ed-filter-plants-btn");
    if (filterBtn) {
      filterBtn.addEventListener("click", function () {
        if (typeof global.WCPPFloraFilter === "function") {
          close();
          global.WCPPFloraFilter(raw);
        } else {
          global.location.href = "/plants.html?q=" + encodeURIComponent(raw);
        }
      });
    }
  }

  function renderBioView(entry, biosIdx, p212) {
    var isPest = /pest/i.test(entry.category || "");
    var title = entry.metabolite && entry.metabolite !== entry.scientificName
      ? entry.metabolite
      : (entry.scientificName || entry.id);
    var subHtml = entry.scientificName ? renderLatinTokens(entry.scientificName) : "";

    var badge = document.getElementById("wcpp-ed-badge");
    badge.textContent = entry.category || (isPest ? "Pest Profile" : "Beneficial / Biocontrol");
    badge.className = "wcpp-ed-badge " + (isPest ? "wcpp-ed-badge--pest" : "wcpp-ed-badge--bio");
    document.getElementById("wcpp-ed-title").textContent = title;
    document.getElementById("wcpp-ed-subtitle").innerHTML = subHtml;

    var imgId = "wcpp-ed-img-" + Date.now();
    var sections = [];
    sections.push('<div class="wcpp-ed-hero"><img id="' + imgId + '" alt="' + esc(title) + '" hidden loading="lazy"></div>');

    var facts = [];
    if (isMeaningful(entry.tradeNames)) facts.push(["Trade Names", entry.tradeNames]);
    if (isMeaningful(entry.conditions)) facts.push(["Optimal Conditions", entry.conditions]);
    if (isMeaningful(entry.origin)) facts.push(["Origin", entry.origin]);
    if (facts.length) {
      sections.push(
        '<dl class="wcpp-ed-facts">' +
        facts.map(function (f) { return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join("") +
        "</dl>"
      );
    }

    if (isMeaningful(entry.appearance)) {
      sections.push('<section class="wcpp-ed-sec"><h3>Identification</h3><p>' + esc(entry.appearance) + "</p></section>");
    }
    if (isMeaningful(entry.effects || entry.damage)) {
      sections.push('<section class="wcpp-ed-sec"><h3>' + (isPest ? "Crop Damage & Symptoms" : "Mode of Action & Impact") + '</h3><p>' + esc(entry.effects || entry.damage) + "</p></section>");
    }
    if (isMeaningful(entry.usage || entry.lifeCycle)) {
      sections.push('<section class="wcpp-ed-sec"><h3>' + (isMeaningful(entry.usage) ? "Application & Scouting" : "Life Cycle") + '</h3><p>' + esc(entry.usage || entry.lifeCycle) + "</p></section>");
    }

    // Related Bios (predators / targets)
    var relIds = Array.isArray(entry.relatedIds) ? entry.relatedIds : [];
    var relTokens = [];
    relIds.forEach(function (rid) {
      var match = biosIdx && biosIdx.byId[String(rid).toLowerCase()];
      if (match) {
        var rIsPest = /pest/i.test(match.category || "");
        relTokens.push(renderToken(rIsPest ? "pest" : "bio", match.id, match.scientificName || match.metabolite || match.id, { compact: true }));
      }
    });
    if (!relTokens.length && isMeaningful(entry.targets)) {
      splitList(entry.targets).slice(0, 8).forEach(function (t) {
        var m = resolveBio(biosIdx, t);
        if (m) relTokens.push(renderToken(/pest/i.test(m.category || "") ? "pest" : "bio", m.id, t, { compact: true }));
        else relTokens.push('<span class="wcpp-ed-pill">' + esc(t) + "</span>");
      });
    }
    if (relTokens.length) {
      sections.push('<section class="wcpp-ed-sec"><h3>' + (isPest ? "Beneficial Predators & Controls" : "Target Pests & Related Bios") + '</h3><div class="wcpp-ed-chips">' + relTokens.join("") + "</div></section>");
    }

    // Host crops / native host plants
    var cropTokens = [];
    splitList(entry.crops).slice(0, 10).forEach(function (c) {
      var isNative = p212 && p212.byKey[norm(c)];
      cropTokens.push(renderToken(isNative ? "plant" : "crop", c, c, { compact: true }));
    });
    if (cropTokens.length) {
      sections.push('<section class="wcpp-ed-sec"><h3>Affected Crops & Host Plants</h3><div class="wcpp-ed-chips">' + cropTokens.join("") + "</div></section>");
    }

    document.getElementById("wcpp-ed-body").innerHTML = sections.join("");
    setHeroPhotoAsync(imgId, entry.scientificName || title);

    var calcUrl = parseVpdLinkFromConditions(entry.conditions);
    var fullUrl = "/bios.html?entry=" + encodeURIComponent(entry.id || title);
    document.getElementById("wcpp-ed-actions").innerHTML =
      '<a class="wcpp-ed-btn wcpp-ed-btn--soft" href="' + esc(calcUrl) + '">' + ICONS.calc + '<span>VPD / Climate Calc</span></a>' +
      '<a class="wcpp-ed-btn wcpp-ed-btn--primary" href="' + esc(fullUrl) + '">' + ICONS.external + '<span>Full Biocontrol Profile</span></a>';
  }

  function renderPlantView(res, inv, biosIdx) {
    var is212 = res.source === "212";
    var d = res.data;
    var common = is212 ? (d.Common_Name_Primary || d.Latin_Name) : (d[0] || d[1]);
    var latin = is212 ? (d.Latin_Name || "") : (d[1] || "");
    var slug = is212 ? (d.URL_Slug || slugify(latin || common)) : slugify(latin || common);
    var family = is212 ? d.Family : d[2];
    var light = is212 ? d.Light_Tags : d[4];
    var moisture = is212 ? d.Moisture_Tags : d[10];
    var height = is212 ? d.Height_Display : (d[5] && d[6] ? d[5] + "–" + d[6] + " cm" : "");
    var bloom = is212 ? d.Bloom_Months : d[11];
    var origin = is212 ? (d.Origin_BC || "BC Native") : (d[8] || "BC Flora");
    var summary = is212 ? (d.Summary_Public || d.Description_Botanical || "") : (d[15] || "");

    var badge = document.getElementById("wcpp-ed-badge");
    badge.textContent = /native/i.test(origin) ? "BC Native Plant" : "BC Flora";
    badge.className = "wcpp-ed-badge wcpp-ed-badge--plant";
    document.getElementById("wcpp-ed-title").textContent = common;
    document.getElementById("wcpp-ed-subtitle").innerHTML = renderLatinTokens(latin) + (isMeaningful(family) ? ' <span class="wcpp-ed-fam">· ' + esc(family) + "</span>" : "");

    var stock = findStockMatch(inv, common, latin);
    var imgId = "wcpp-ed-img-" + Date.now();
    var sections = [];
    sections.push('<div class="wcpp-ed-hero"><img id="' + imgId + '" alt="' + esc(common) + '" hidden loading="lazy"></div>');

    if (stock) {
      var stInfo = getStockState(stock);
      var stLabel = stInfo.isPre ? "Pre-Order Open" : (stInfo.isOut ? "Out of Stock" : "In Stock");
      sections.push(
        '<div class="wcpp-ed-stock-banner">' +
          '<span class="wcpp-stock-pill' + (stInfo.isOut ? ' wcpp-order-out' : '') + '">' + ICONS.bag + '<span>' + stLabel + ' · $' + esc(stock.Price_CAD) + ' (' + esc(stock.Pot_Size_Format || "Pot") + ')</span></span>' +
          '<a href="/orders.html?plant=' + encodeURIComponent(stock.Plant_Name || common) + '">View in Plant Shop →</a>' +
        "</div>"
      );
    }

    var facts = [];
    if (isMeaningful(light)) facts.push(["Light", light]);
    if (isMeaningful(moisture)) facts.push(["Moisture", moisture]);
    if (isMeaningful(height)) facts.push(["Mature Height", height]);
    if (isMeaningful(bloom)) facts.push(["Bloom Window", bloom]);
    if (is212 && isMeaningful(d.Hulquminum_Primary)) facts.push(["Hul’q’umi’num’", d.Hulquminum_Primary]);
    if (facts.length) {
      sections.push('<dl class="wcpp-ed-facts">' + facts.map(function (f) { return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join("") + "</dl>");
    }

    if (isMeaningful(summary)) {
      sections.push('<section class="wcpp-ed-sec"><h3>Field Overview</h3><p>' + esc(summary) + "</p></section>");
    }

    if (is212 && (isMeaningful(d.Pollinators) || isMeaningful(d.Common_Bee_Visitors))) {
      var pollTxt = [d.Pollinators, d.Common_Bee_Visitors].filter(isMeaningful).join(" — ");
      sections.push('<section class="wcpp-ed-sec" data-wcpp-autolink="bio"><h3>Pollinators & Ecological Value</h3><p>' + esc(pollTxt) + "</p></section>");
    }

    if (is212 && isMeaningful(d.pH_Range || d.Soil_Texture_Tags)) {
      var soilPhVal = [d.Soil_Texture_Tags, d.pH_Range ? ("pH " + d.pH_Range) : ""].filter(isMeaningful).join("; ");
      if (soilPhVal) {
        sections.push('<section class="wcpp-ed-sec"><h3>Soil &amp; pH</h3>' + renderPhScaleHtml(soilPhVal) + "</section>");
      }
    }

    if (is212 && isMeaningful(d.Host_Bees_Insects_Damage)) {
      sections.push('<section class="wcpp-ed-sec"><h3>' + POPOUT_SVG.bug + ' Host Bees &amp; Insects</h3>' + renderHostInsectsBlock(d.Host_Bees_Insects_Damage, { limit: 8 }) + "</section>");
    }

    if (is212 && isMeaningful(d.Specific_Pests || d.Warnings_Toxicity_Pests)) {
      var pestTokens = [];
      splitList(d.Specific_Pests).forEach(function (pt) {
        var bm = resolveBio(biosIdx, pt);
        if (bm) pestTokens.push(renderToken("pest", bm.id, pt, { compact: true }));
      });
      sections.push(
        '<section class="wcpp-ed-sec"><h3>Pests &amp; Resilience</h3>' +
        (pestTokens.length ? renderCollapsibleChips(pestTokens, 8) : "") +
        '<p>' + esc(d.Warnings_Toxicity_Pests || d.Specific_Pests) + "</p></section>"
      );
    }

    if (is212 && isMeaningful(d.Companion_Plants)) {
      var comps = splitList(d.Companion_Plants).map(function (c) {
        return renderToken("plant", c, c, { compact: true });
      });
      if (comps.length) {
        sections.push('<section class="wcpp-ed-sec"><h3>BC Native Plant Companions &amp; Guild</h3>' + renderCollapsibleChips(comps, 8) + "</section>");
      }
    }

    var bodyEl = document.getElementById("wcpp-ed-body");
    bodyEl.innerHTML = sections.join("");
    autolink(bodyEl);
    setHeroPhotoAsync(imgId, latin || common);

    var savePayload = { slug: slug, commonName: common, latinName: latin, source: "entity-drawer" };
    var fullHref = "/plants.html?plant=" + encodeURIComponent(slug);
    var actions = [
      buildSaveButtonHtml(savePayload),
      '<a class="wcpp-ed-btn wcpp-ed-btn--soft" href="/garden.html?view=designer&amp;plant=' + encodeURIComponent(common) + '">' + ICONS.grid + '<span>Add to Bed</span></a>'
    ];
    if (stock) {
      actions.push('<a class="wcpp-ed-btn wcpp-ed-btn--soft" href="/orders.html?plant=' + encodeURIComponent(stock.Plant_Name || common) + '">' + ICONS.bag + '<span>Plant Shop</span></a>');
    }
    actions.push('<a class="wcpp-ed-btn wcpp-ed-btn--soft curator-only" href="/admin.html?q=' + encodeURIComponent(common) + '">' + POPOUT_SVG.edit + '<span>Curator Studio</span></a>');
    actions.push('<a class="wcpp-ed-btn wcpp-ed-btn--primary" href="' + esc(fullHref) + '">' + ICONS.external + '<span>Full Profile</span></a>');
    document.getElementById("wcpp-ed-actions").innerHTML = actions.join("");
  }

  function renderCropView(bundle, biosIdx, inv) {
    var c = bundle.crop || {};
    var b = bundle.bed || {};
    var cal = bundle.cal || {};
    var name = c["Common Name"] || b.name || cal.name || "Garden Crop";
    var latin = c["Latin Name"] || b.latin || "";
    var family = c["Family"] || b.family || "";

    var badge = document.getElementById("wcpp-ed-badge");
    badge.textContent = b.category ? ("Garden Crop · " + b.category) : "Garden Crop";
    badge.className = "wcpp-ed-badge wcpp-ed-badge--crop";
    document.getElementById("wcpp-ed-title").textContent = name;
    document.getElementById("wcpp-ed-subtitle").innerHTML = renderLatinTokens(latin) + (isMeaningful(family) ? ' <span class="wcpp-ed-fam">· ' + esc(family) + "</span>" : "");

    var stock = findStockMatch(inv, name, latin);
    var imgId = "wcpp-ed-img-" + Date.now();
    var sections = [];
    sections.push('<div class="wcpp-ed-hero"><img id="' + imgId + '" alt="' + esc(name) + '" hidden loading="lazy"></div>');

    if (stock) {
      var stInfo = getStockState(stock);
      var stLabel = stInfo.isPre ? "Pre-Order Open" : (stInfo.isOut ? "Out of Stock" : "In Stock");
      sections.push(
        '<div class="wcpp-ed-stock-banner">' +
          '<span class="wcpp-stock-pill' + (stInfo.isOut ? ' wcpp-order-out' : '') + '">' + ICONS.bag + '<span>' + stLabel + ' · ' + esc(stock.Plant_Name) + ' · $' + esc(stock.Price_CAD) + '</span></span>' +
          '<a href="/orders.html?plant=' + encodeURIComponent(stock.Plant_Name || name) + '">View in Plant Shop →</a>' +
        "</div>"
      );
    }

    var facts = [];
    if (b.inRowCm) facts.push(["Spacing", b.inRowCm + " cm in-row" + (b.betweenRowCm ? " · " + b.betweenRowCm + " cm rows" : "")]);
    if (b.dtmDays) facts.push(["Days to Maturity", b.dtmDays + " days"]);
    if (b.rotationYears) facts.push(["Crop Rotation", "Wait " + b.rotationYears + " yrs before replanting " + (family || "this family") + " in the same bed"]);
    if (cal.startIndoors) facts.push(["BC Start Indoors", cal.startIndoors]);
    if (cal.directSow) facts.push(["BC Direct Sow", cal.directSow]);
    if (cal.transplant) facts.push(["BC Transplant", cal.transplant]);
    if (facts.length) {
      sections.push('<dl class="wcpp-ed-facts">' + facts.map(function (f) { return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join("") + "</dl>");
    }

    if (isMeaningful(c["General Information"])) {
      sections.push('<section class="wcpp-ed-sec"><h3>Growing Notes</h3><p>' + esc(c["General Information"]) + "</p></section>");
    }

    if (isMeaningful(c["Soil Needs / pH"] || c["Soil Needs"] || b.soilPh)) {
      sections.push('<section class="wcpp-ed-sec"><h3>Soil &amp; pH</h3>' + renderPhScaleHtml(c["Soil Needs / pH"] || c["Soil Needs"] || b.soilPh) + "</section>");
    }

    if (isMeaningful(c["Host Bees & Insects (Genus species & Damage)"])) {
      sections.push('<section class="wcpp-ed-sec"><h3>' + POPOUT_SVG.bug + ' Host Bees &amp; Insects</h3>' + renderHostInsectsBlock(c["Host Bees & Insects (Genus species & Damage)"], { limit: 8 }) + "</section>");
    }

    var companions = splitList(c["Companion Plants"]);
    if (companions.length) {
      sections.push(
        '<section class="wcpp-ed-sec"><h3>Companion Plants</h3>' +
        renderCollapsibleChips(companions.map(function (cp) { return renderToken("crop", cp, cp, { compact: true }); }), 8) +
        "</section>"
      );
    }

    // Match bios that list this crop
    var relatedBios = [];
    if (biosIdx && biosIdx.list) {
      var nName = norm(name);
      for (var i = 0; i < biosIdx.list.length; i++) {
        var bio = biosIdx.list[i];
        if (norm(bio.crops || "").indexOf(nName) !== -1) {
          var isPest = /pest/i.test(bio.category || "");
          relatedBios.push(renderToken(isPest ? "pest" : "bio", bio.id, bio.scientificName || bio.metabolite || bio.id, { compact: true }));
        }
      }
    }
    if (relatedBios.length) {
      sections.push('<section class="wcpp-ed-sec"><h3>Associated Pests &amp; Biocontrols</h3>' + renderCollapsibleChips(relatedBios, 8) + "</section>");
    }

    document.getElementById("wcpp-ed-body").innerHTML = sections.join("");
    setHeroPhotoAsync(imgId, latin || name);

    var savePayload = { slug: slugify(latin || name), commonName: name, latinName: latin, source: "entity-drawer-crop" };
    document.getElementById("wcpp-ed-actions").innerHTML =
      buildSaveButtonHtml(savePayload) +
      '<a class="wcpp-ed-btn wcpp-ed-btn--soft" href="/garden.html?view=designer&amp;crop=' + encodeURIComponent(name) + '">' + ICONS.grid + '<span>Add to Bed</span></a>' +
      '<a class="wcpp-ed-btn wcpp-ed-btn--soft" href="/greenhouse.html?addCrop=' + encodeURIComponent(name) + '">' + ICONS.crop + '<span>Greenhouse</span></a>' +
      '<a class="wcpp-ed-btn wcpp-ed-btn--soft curator-only" href="/admin.html?q=' + encodeURIComponent(name) + '">' + POPOUT_SVG.edit + '<span>Curator Studio</span></a>' +
      '<a class="wcpp-ed-btn wcpp-ed-btn--primary" href="/calendar.html?q=' + encodeURIComponent(name) + '">' + ICONS.calendar + '<span>BC Calendar</span></a>';
  }

  function renderLatinView(entry, rawQuery, p212, biosIdx) {
    var word = entry ? entry.word : rawQuery;
    var badge = document.getElementById("wcpp-ed-badge");
    badge.textContent = "Botanical Latin" + (entry && entry.category ? " · " + entry.category : "");
    badge.className = "wcpp-ed-badge wcpp-ed-badge--latin";
    document.getElementById("wcpp-ed-title").textContent = word;
    document.getElementById("wcpp-ed-subtitle").textContent = entry && entry.meaning ? entry.meaning : "Botanical epithet & root lookup";

    var sections = [];
    if (entry) {
      sections.push(
        '<section class="wcpp-ed-sec"><h3>Meaning</h3><p class="wcpp-ed-latin-meaning">' + esc(entry.meaning || "—") + "</p>" +
        (isMeaningful(entry.notes) ? '<p class="wcpp-ed-muted">' + esc(entry.notes) + "</p>" : "") +
        "</section>"
      );
    } else {
      sections.push('<section class="wcpp-ed-sec"><p class="wcpp-ed-muted">No exact root entry found for <em>' + esc(rawQuery) + "</em>. Matching species and biocontrols are shown below.</p></section>");
    }

    var needle = norm(word).replace(/^-+|-+$/g, "");
    var stem = needle.length > 5 ? needle.slice(0, -1) : needle;
    var plantHits = [];
    if (p212 && p212.list && stem.length >= 3) {
      for (var i = 0; i < p212.list.length && plantHits.length < 10; i++) {
        var p = p212.list[i];
        if (norm(p.Latin_Name || "").indexOf(stem) !== -1) {
          plantHits.push(renderToken("plant", p.URL_Slug || p.Common_Name_Primary, p.Common_Name_Primary + " (" + p.Latin_Name + ")", { compact: true }));
        }
      }
    }
    var bioHits = [];
    if (biosIdx && biosIdx.list && stem.length >= 3) {
      for (var j = 0; j < biosIdx.list.length && bioHits.length < 8; j++) {
        var b = biosIdx.list[j];
        if (norm(b.scientificName || "").indexOf(stem) !== -1) {
          var isPest = /pest/i.test(b.category || "");
          bioHits.push(renderToken(isPest ? "pest" : "bio", b.id, b.scientificName || b.id, { compact: true }));
        }
      }
    }

    if (plantHits.length) {
      sections.push('<section class="wcpp-ed-sec"><h3>BC Native Plants Using This Root</h3><div class="wcpp-ed-chips">' + plantHits.join("") + "</div></section>");
    }
    if (bioHits.length) {
      sections.push('<section class="wcpp-ed-sec"><h3>Beneficials & Pests Using This Root</h3><div class="wcpp-ed-chips">' + bioHits.join("") + "</div></section>");
    }

    document.getElementById("wcpp-ed-body").innerHTML = sections.join("");
    document.getElementById("wcpp-ed-actions").innerHTML =
      '<a class="wcpp-ed-btn wcpp-ed-btn--primary" href="/latin.html?q=' + encodeURIComponent(word) + '">' + ICONS.external + '<span>Open Botanical Latin Decoder</span></a>';
  }

  function renderNotFound(type, query) {
    var badge = document.getElementById("wcpp-ed-badge");
    badge.textContent = "Quick Search";
    badge.className = "wcpp-ed-badge";
    document.getElementById("wcpp-ed-title").textContent = String(query || "Item");
    document.getElementById("wcpp-ed-subtitle").textContent = "Not found in quick-view index";
    document.getElementById("wcpp-ed-body").innerHTML =
      '<section class="wcpp-ed-sec"><p class="wcpp-ed-muted">We couldn’t find an exact profile for <strong>' + esc(query) + '</strong>. Open the full directory to browse related entries.</p></section>';
    var dest = type === "bio" ? "/bios.html?q=" : (type === "latin" ? "/latin.html?q=" : (type === "crop" ? "/garden.html?crop=" : "/plants.html?q="));
    document.getElementById("wcpp-ed-actions").innerHTML =
      '<a class="wcpp-ed-btn wcpp-ed-btn--primary" href="' + esc(dest + encodeURIComponent(query || "")) + '">' + ICONS.external + '<span>Search Full Directory</span></a>';
  }

  function renderEntity(type, idOrQuery, isBackNav) {
    var t = type === "pest" ? "bio" : String(type || "plant").toLowerCase();
    var q = String(idOrQuery || "").trim();
    if (!q) return Promise.resolve();

    if (!isBackNav) {
      var top = historyStack[historyStack.length - 1];
      if (!top || top.type !== t || top.id !== q) {
        historyStack.push({ type: t, id: q });
      }
    }

    showDrawerShell();
    document.getElementById("wcpp-ed-title").textContent = q;
    document.getElementById("wcpp-ed-subtitle").textContent = "Loading profile…";
    document.getElementById("wcpp-ed-body").innerHTML = '<div class="wcpp-ed-loading">Loading botanical data…</div>';
    document.getElementById("wcpp-ed-actions").replaceChildren();

    var work;
    if (t === "bio") {
      work = Promise.all([loadBios(), loadPlants212()]).then(function (r) {
        var entry = resolveBio(r[0], q);
        if (entry) renderBioView(entry, r[0], r[1]);
        else renderNotFound("bio", q);
      });
    } else if (t === "plant") {
      work = Promise.all([loadPlants212(), loadInventory(), loadBios()]).then(function (r) {
        var found = resolvePlant(r[0], null, q);
        if (found) {
          renderPlantView(found, r[1], r[2]);
          return;
        }
        return Promise.all([loadSearchIndex(), loadCrops()]).then(function (r2) {
          var foundIdx = resolvePlant(null, r2[0], q);
          if (foundIdx) {
            renderPlantView(foundIdx, r[1], r[2]);
            return;
          }
          var cropFallback = resolveCrop(r2[1], q);
          if (cropFallback) renderCropView(cropFallback, r[2], r[1]);
          else renderNotFound("plant", q);
        });
      });
    } else if (t === "crop") {
      work = Promise.all([loadCrops(), loadBios(), loadPlants212(), loadInventory()]).then(function (r) {
        var bundle = resolveCrop(r[0], q);
        if (bundle) {
          renderCropView(bundle, r[1], r[3]);
          return;
        }
        var plantFallback = resolvePlant(r[2], null, q);
        if (plantFallback) renderPlantView(plantFallback, r[3], r[1]);
        else renderNotFound("crop", q);
      });
    } else if (t === "insect") {
      work = Promise.all([loadBios(), loadInsectNames(), loadInsectProfiles(), loadSearchIndex(), loadPlants212()]).then(function (r) {
        renderInsectView(q, r[0], r[1], r[2], r[3], r[4]);
      });
    } else if (t === "latin") {
      work = Promise.all([loadLatin(), loadPlants212(), loadBios()]).then(function (r) {
        var entry = resolveLatin(r[0], q);
        renderLatinView(entry, q, r[1], r[2]);
      });
    } else {
      work = Promise.resolve().then(function () { renderNotFound(t, q); });
    }

    return work.then(function () {
      var body = document.getElementById("wcpp-ed-body");
      if (body) body.scrollTop = 0;
      var closeBtn = document.getElementById("wcpp-ed-close");
      if (closeBtn) closeBtn.focus();
    });
  }

  function open(type, idOrQuery, triggerEl) {
    if (triggerEl && typeof triggerEl.focus === "function") {
      lastTriggerEl = triggerEl;
    } else if (document.activeElement && document.activeElement !== document.body && !document.activeElement.closest("#" + DRAWER_ID)) {
      lastTriggerEl = document.activeElement;
    }
    return renderEntity(type, idOrQuery, false);
  }

  // =========================================================================
  // 9. SAFE RUNTIME PROSE AUTO-LINKER (Opt-In via data-wcpp-autolink)
  // =========================================================================
  var SKIP_TAGS = { A: 1, BUTTON: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, SVG: 1, OPTION: 1 };
  var AMBIGUOUS = { bug: 1, fly: 1, scale: 1, mite: 1, wasp: 1, bee: 1, moth: 1, beetle: 1, ant: 1, slug: 1, worm: 1, mold: 1, rot: 1, rust: 1, spot: 1, blight: 1, wilt: 1, grass: 1, rose: 1, mint: 1, fern: 1, pine: 1, oak: 1, cedar: 1, moss: 1, sedge: 1, rush: 1 };

  function buildAutolinkTerms(wantBio, wantPlant) {
    var tasks = [
      wantBio ? loadBios() : Promise.resolve(null),
      wantPlant ? loadPlants212() : Promise.resolve(null),
      wantBio ? loadInsectNames() : Promise.resolve(null)
    ];
    return Promise.all(tasks).then(function (res) {
      var map = Object.create(null);
      var phrases = [];
      var insectNames = res[2] || null;
      function addTerm(label, type, id, variant) {
        var clean = String(label || "").trim();
        var lo = clean.toLowerCase();
        if (clean.length < 5 || AMBIGUOUS[lo] || map[lo]) return;
        map[lo] = { type: type, id: id, variant: variant || type };
        phrases.push(clean);
      }

      if (res[0] && res[0].list) {
        // Curated unambiguous common pest/beneficial phrases
        Object.keys(BIO_COMMON_ALIASES).forEach(function (k) {
          var id = BIO_COMMON_ALIASES[k];
          var entry = res[0].byId[id];
          if (!entry) return;
          var isPest = /pest/i.test(entry.category || "");
          addTerm(k, "bio", id, isPest ? "pest" : "bio");
        });
        res[0].list.forEach(function (b) {
          var isPest = /pest/i.test(b.category || "");
          if (b.scientificName && b.scientificName.indexOf(" ") !== -1) {
            addTerm(b.scientificName, "bio", b.id, isPest ? "pest" : "bio");
          }
          if (b.metabolite && b.metabolite.length >= 6 && b.metabolite !== b.scientificName) {
            addTerm(b.metabolite, "bio", b.id, isPest ? "pest" : "bio");
          }
        });
      }

      if (insectNames) {
        Object.keys(INSECT_COMMON_ALIASES).forEach(function (k) {
          var target = INSECT_COMMON_ALIASES[k];
          if (insectNames[target]) {
            addTerm(k, "insect", target, "bio");
          }
        });
      }

      if (res[1] && res[1].list) {
        res[1].list.forEach(function (p) {
          var slug = p.URL_Slug || slugify(p.Latin_Name || p.Common_Name_Primary);
          if (p.Common_Name_Primary && p.Common_Name_Primary.length >= 6) {
            addTerm(p.Common_Name_Primary, "plant", slug, "plant");
          }
          if (p.Latin_Name && p.Latin_Name.indexOf(" ") !== -1) {
            addTerm(p.Latin_Name, "plant", slug, "plant");
          }
        });
      }

      if (!phrases.length && !insectNames) return null;
      phrases.sort(function (a, b) { return b.length - a.length; });
      var escaped = phrases.map(function (p) { return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); });
      var parts = [];
      if (escaped.length) parts.push(escaped.join("|"));
      if (insectNames) parts.push("[A-Z][a-z]{2,}\\s+[a-z]{3,}");
      return { regex: new RegExp("\\b(" + parts.join("|") + ")\\b", "gi"), map: map, insectNames: insectNames };
    });
  }

  function autolinkContainer(container) {
    if (!container || container.dataset.wcppAutolinked === "1") return Promise.resolve();
    var spec = String(container.getAttribute("data-wcpp-autolink") || "bio").toLowerCase();
    var wantBio = spec.indexOf("bio") !== -1;
    var wantPlant = spec.indexOf("plant") !== -1;
    if (!wantBio && !wantPlant) return Promise.resolve();

    container.dataset.wcppAutolinked = "1";
    return buildAutolinkTerms(wantBio, wantPlant).then(function (matcher) {
      if (!matcher) return;
      var seenInContainer = Object.create(null);
      var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode: function (node) {
          if (!node.nodeValue || node.nodeValue.trim().length < 5) return NodeFilter.FILTER_REJECT;
          var p = node.parentNode;
          while (p && p !== container) {
            if (SKIP_TAGS[p.nodeName] || (p.classList && p.classList.contains("wcpp-token")) || (p.hasAttribute && p.hasAttribute("data-no-autolink"))) {
              return NodeFilter.FILTER_REJECT;
            }
            p = p.parentNode;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      var textNodes = [];
      var n;
      while ((n = walker.nextNode())) textNodes.push(n);

      textNodes.forEach(function (tn) {
        var text = tn.nodeValue;
        matcher.regex.lastIndex = 0;
        var m;
        var lastIdx = 0;
        var frag = null;
        while ((m = matcher.regex.exec(text)) !== null) {
          var loKey = m[1].toLowerCase().replace(/\s+/g, " ");
          var hit = matcher.map[loKey];
          if (!hit && matcher.insectNames && matcher.insectNames[loKey]) {
            hit = { type: "insect", id: m[1].replace(/\s+/g, " "), variant: "bio" };
          }
          if (!hit) continue;
          var dedupKey = hit.type + ":" + String(hit.id).toLowerCase();
          if (seenInContainer[dedupKey]) continue;
          seenInContainer[dedupKey] = true;

          if (!frag) frag = document.createDocumentFragment();
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(text.slice(lastIdx, m.index)));

          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "wcpp-inline-link wcpp-inline-link--" + hit.variant;
          btn.setAttribute("data-wcpp-entity", hit.type);
          btn.setAttribute("data-wcpp-id", hit.id);
          btn.setAttribute("title", "Open " + m[1] + " profile");
          btn.textContent = m[1];
          frag.appendChild(btn);

          lastIdx = m.index + m[0].length;
        }
        if (frag) {
          if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
          tn.parentNode.replaceChild(frag, tn);
        }
      });
    });
  }

  function autolink(rootEl) {
    var scope = rootEl && rootEl.querySelectorAll ? rootEl : document;
    var nodes = [];
    if (scope.hasAttribute && scope.hasAttribute("data-wcpp-autolink")) nodes.push(scope);
    scope.querySelectorAll("[data-wcpp-autolink]").forEach(function (el) { nodes.push(el); });
    return Promise.all(nodes.map(autolinkContainer));
  }

  // =========================================================================
  // 10. LIVE PLANT SHOP STOCK BADGE HYDRATOR
  // =========================================================================
  function hydrateStockBadges(rootEl) {
    var scope = rootEl && rootEl.querySelectorAll ? rootEl : document;
    var slots = scope.querySelectorAll("[data-wcpp-stock-for]");
    if (!slots.length) return Promise.resolve();
    return loadInventory().then(function (inv) {
      if (!inv) return;
      slots.forEach(function (slot) {
        var name = slot.getAttribute("data-wcpp-stock-for") || "";
        var latin = slot.getAttribute("data-wcpp-stock-latin") || "";
        var stock = findStockMatch(inv, name, latin);
        if (!stock) {
          slot.hidden = true;
          return;
        }
        var stInfo = getStockState(stock);
        var isPre = stInfo.isPre;
        var isOut = stInfo.isOut;
        var label = isPre ? ("Pre-Order · $" + esc(stock.Price_CAD)) : (isOut ? "Out of Stock" : ("In Stock · $" + esc(stock.Price_CAD)));
        slot.hidden = false;
        slot.innerHTML =
          '<a class="wcpp-stock-pill' + (isOut ? ' wcpp-order-out' : '') + '" href="/orders.html?plant=' + encodeURIComponent(stock.Plant_Name || name) + '">' +
          ICONS.bag + '<span>' + label + "</span></a>";
      });
    });
  }

  // =========================================================================
  // 11. GLOBAL DELEGATED CLICK HANDLERS
  // =========================================================================
  document.addEventListener("click", function (e) {
    var tok = e.target && e.target.closest ? e.target.closest("[data-wcpp-entity]") : null;
    if (tok) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      var etype = tok.getAttribute("data-wcpp-entity");
      var eid = tok.getAttribute("data-wcpp-id") || tok.textContent.trim();
      open(etype, eid, tok);
      return;
    }

    var moreBtn = e.target && e.target.closest ? e.target.closest(".wcpp-more-chips-btn") : null;
    if (moreBtn) {
      e.preventDefault();
      var container = moreBtn.parentElement;
      var extra = container ? container.querySelector(".wcpp-more-chips-extra") : null;
      if (extra) {
        var expanded = moreBtn.getAttribute("aria-expanded") === "true";
        extra.hidden = expanded;
        moreBtn.setAttribute("aria-expanded", expanded ? "false" : "true");
        moreBtn.textContent = expanded ? ("+ Show " + (moreBtn.getAttribute("data-more-count") || "") + " more") : "Show less";
      }
      return;
    }

    var saveBtn = e.target && e.target.closest ? e.target.closest("[data-wcpp-save-plant]") : null;
    if (saveBtn) {
      e.preventDefault();
      try {
        var payload = JSON.parse(saveBtn.getAttribute("data-wcpp-save-plant") || "{}");
        if (global.WCPPGardenPlan && typeof global.WCPPGardenPlan.toggle === "function") {
          var res = global.WCPPGardenPlan.toggle(payload);
          var isSaved = Boolean(res && res.saved);
          saveBtn.classList.toggle("is-saved", isSaved);
          saveBtn.setAttribute("aria-pressed", isSaved ? "true" : "false");
          saveBtn.innerHTML = (isSaved ? ICONS.bookmarkFill : ICONS.bookmark) + "<span>" + (isSaved ? "Saved in My Garden" : "Save to My Garden") + "</span>";
        }
      } catch (_) {}
    }
  });

  function syncSaveButtons(rootEl) {
    if (!global.WCPPGardenPlan) return;
    var scope = rootEl && rootEl.querySelectorAll ? rootEl : document;
    scope.querySelectorAll("[data-wcpp-save-plant]").forEach(function (btn) {
      try {
        var payload = JSON.parse(btn.getAttribute("data-wcpp-save-plant") || "{}");
        var isSaved = Boolean(global.WCPPGardenPlan.has(payload));
        btn.classList.toggle("is-saved", isSaved);
        btn.setAttribute("aria-pressed", isSaved ? "true" : "false");
        btn.innerHTML = (isSaved ? ICONS.bookmarkFill : ICONS.bookmark) + "<span>" + (isSaved ? "Saved in My Garden" : "Save to My Garden") + "</span>";
      } catch (_) {}
    });
  }

  function init() {
    autolink(document);
    hydrateStockBadges(document);
    syncSaveButtons(document);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  global.WCPPEntities = {
    open: open,
    close: closeDrawer,
    back: goBack,
    renderToken: renderToken,
    renderLatinTokens: renderLatinTokens,
    autolink: autolink,
    hydrateStockBadges: hydrateStockBadges,
    syncSaveButtons: syncSaveButtons,
    loadBios: loadBios,
    loadPlants212: loadPlants212,
    loadInventory: loadInventory,
    isMeaningful: isMeaningful,
    parseHostInsects: parseHostInsects,
    renderHostInsectsBlock: renderHostInsectsBlock,
    renderPhScaleHtml: renderPhScaleHtml,
    renderCollapsibleChips: renderCollapsibleChips,
    SVG_ICONS: POPOUT_SVG
  };

  try {
    global.dispatchEvent(new CustomEvent("wcpp:entities-ready"));
  } catch (_) {}
})(window);
