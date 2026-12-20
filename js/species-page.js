(function () {
  'use strict';

  const root = document.getElementById('sp-root');
  if (!root) return;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;');
  }

  function clean(val) {
    if (val == null) return '';
    const s = String(val).trim();
    if (!s || s === 'N/A' || s === 'n/a' || s === 'None' || s === 'Unknown' || s === '-') return '';
    return s;
  }

  function slugify(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  const IC_LEAF = '<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16c1-6 5-11 12-12-1 7-6 11-12 12Z"/><path d="M4 16l5-5"/></svg>';
  const IC_BOOKMARK = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 3.5h10v13l-5-3-5 3v-13Z"/></svg>';
  const IC_GUIDE = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4.5h4.5a2.5 2.5 0 0 1 2.5 2.5v9a2 2 0 0 0-2-2H4v-9.5Z"/><path d="M16 4.5h-4.5A2.5 2.5 0 0 0 9 7v9a2 2 0 0 1 2-2h5v-9.5Z"/></svg>';
  const IC_COMPARE = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15V9M10 15V5M16 15v-7"/></svg>';
  const IC_BUTTERFLY = '<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 6v9"/><path d="M10 9c-2-4-6.5-4.5-6.5-1.5 0 2 2.5 3 4 3-2 .5-3.5 2-2.5 3.8 1 1.6 3.8.5 5-2.3"/><path d="M10 9c2-4 6.5-4.5 6.5-1.5 0 2-2.5 3-4 3 2 .5 3.5 2 2.5 3.8-1 1.6-3.8.5-5-2.3"/></svg>';

  function renderLatinTokens(latin) {
    const parts = clean(latin).split(/\s+/).filter(Boolean);
    if (!parts.length) return '';
    return parts.map(function (word, idx) {
      if (idx < 2 && /^[A-Za-z-]+$/.test(word)) {
        const id = word.toLowerCase();
        return '<button type="button" class="wcpp-token wcpp-token--latin wcpp-token--inline" data-wcpp-entity="latin" data-wcpp-id="' + esc(id) + '" title="Decode Latin: ' + esc(word) + '"><em>' + esc(word) + '</em></button>';
      }
      return '<em>' + esc(word) + '</em>';
    }).join(' ');
  }

  function renderSubsections(items) {
    return items
      .filter(function (it) { return clean(it[1]); })
      .map(function (it) { return '<h3>' + esc(it[0]) + '</h3><p>' + esc(clean(it[1])) + '</p>'; })
      .join('');
  }

  function renderSection(id, title, bodyHtml, extraAttrs, extraClass) {
    if (!bodyHtml) return '';
    return '<section class="sp-card' + (extraClass ? ' ' + extraClass : '') + '" id="' + esc(id) + '"' + (extraAttrs ? ' ' + extraAttrs : '') + '><h2>' + esc(title) + '</h2>' + bodyHtml + '</section>';
  }

  function speciesHref(slug, staticSlugs) {
    if (staticSlugs.has(slug)) return 'species-' + encodeURIComponent(slug) + '.html';
    return 'species.html?plant=' + encodeURIComponent(slug);
  }

  function renderNotFound(slug) {
    document.title = 'Species Not Found | West Coast Plant Project';
    root.innerHTML =
      '<nav class="sp-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> &rsaquo; <a href="plants.html">BC Flora Explorer</a> &rsaquo; Not Found</nav>' +
      '<section class="sp-card">' +
        '<h2>Species profile not found</h2>' +
        '<p>We couldn\'t find a BC plant matching <strong>' + esc(slug || '(none)') + '</strong>.</p>' +
        '<div class="sp-actions" style="margin-top:14px;">' +
          '<a class="sp-btn primary" href="plants.html' + (slug ? '?q=' + encodeURIComponent(slug.replace(/-/g, ' ')) : '') + '">Search BC Flora Explorer</a>' +
          '<a class="sp-btn" href="flora-index.html">Browse BC Flora Index</a>' +
        '</div>' +
      '</section>';
  }

  async function init() {
    const params = new URLSearchParams(window.location.search);
    const rawSlug = clean(params.get('plant') || params.get('slug') || params.get('id'));
    if (!rawSlug) {
      renderNotFound('');
      return;
    }

    try {
      const [masterRes, aliasesRes, staticRes] = await Promise.all([
        fetch('data/plants_master.json?v=20261206a'),
        fetch('data/plant_slug_aliases.json?v=20261206a').catch(function () { return null; }),
        fetch('data/plants_bc_native.json?v=20261206a').catch(function () { return null; })
      ]);

      if (!masterRes.ok) throw new Error('Failed to load plant database');
      const master = await masterRes.json();
      const aliases = aliasesRes && aliasesRes.ok ? await aliasesRes.json() : {};
      const staticList = staticRes && staticRes.ok ? await staticRes.json() : [];

      const staticSlugs = new Set();
      if (Array.isArray(staticList)) {
        staticList.forEach(function (item) {
          if (item && item.URL_Slug) staticSlugs.add(String(item.URL_Slug).toLowerCase());
          else if (item && item.slug) staticSlugs.add(String(item.slug).toLowerCase());
        });
      }

      const cols = master.columns || [];
      const rows = master.rows || [];
      const colIdx = {};
      cols.forEach(function (c, i) { colIdx[c] = i; });

      function get(row, name) {
        const idx = colIdx[name];
        return idx === undefined ? '' : clean(row[idx]);
      }

      const norm = slugify(rawSlug);
      const aliased = aliases[rawSlug] || aliases[norm] || norm;

      const slugCol = colIdx.URL_Slug;
      const latinCol = colIdx.Latin_Name;
      const commonCol = colIdx.Common_Name_Primary;

      let matchIdx = -1;
      for (let i = 0; i < rows.length; i++) {
        const s = String(rows[i][slugCol] || '').toLowerCase();
        if (s === aliased || s === norm || s === rawSlug.toLowerCase()) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx === -1) {
        for (let i = 0; i < rows.length; i++) {
          if (slugify(rows[i][latinCol]) === norm || slugify(rows[i][commonCol]) === norm) {
            matchIdx = i;
            break;
          }
        }
      }

      if (matchIdx === -1) {
        renderNotFound(rawSlug);
        return;
      }

      const row = rows[matchIdx];
      const slug = get(row, 'URL_Slug') || norm;
      const common = get(row, 'Common_Name_Primary') || get(row, 'Latin_Name') || slug;
      const latin = get(row, 'Latin_Name');
      const authority = get(row, 'Taxonomic_Authority');
      const family = get(row, 'Family');
      const origin = get(row, 'Origin_BC');
      const cdc = get(row, 'BC_CDC_Status');
      const plantType = get(row, 'Plant_Type_Tags');
      const canopy = get(row, 'Canopy_Layer');
      const hardiness = get(row, 'Canadian_Hardiness_Zone');
      const lepCount = get(row, 'Total_Lepidoptera_Host_Count');
      const summary = get(row, 'Summary_Public');
      const botanical = get(row, 'Description_Botanical');

      // Update document metadata
      const pageTitle = common + (latin ? ' (' + latin + ')' : '') + (/^native$/i.test(origin || 'Native') ? ' – BC Native Plant Profile' : ' – Plant Profile') + ' | West Coast Plant Project';
      document.title = pageTitle;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc && (summary || botanical)) {
        metaDesc.setAttribute('content', (common + (latin ? ' (' + latin + '): ' : ': ') + (summary || botanical)).slice(0, 160));
      }
      const canon = document.getElementById('sp-canonical');
      if (canon) {
        canon.setAttribute('href', 'https://www.plantproject.ca/' + speciesHref(slug, staticSlugs));
      }

      // Badges
      const badges = [];
      if (origin) {
        const originLabel = /^native$/i.test(origin) ? 'BC Native Plant' : origin;
        badges.push('<span class="sp-badge">' + IC_LEAF + '<span>' + esc(originLabel) + '</span></span>');
      }
      if (cdc) {
        const cdcClass = /red/i.test(cdc) ? ' sp-badge--red' : (/blue/i.test(cdc) ? ' sp-badge--blue' : '');
        badges.push('<span class="sp-badge' + cdcClass + '">BC CDC: ' + esc(cdc) + '</span>');
      }
      if (plantType) {
        badges.push('<span class="sp-badge">' + esc(plantType.split(';')[0].trim()) + '</span>');
      }
      if (hardiness) {
        badges.push('<span class="sp-badge">' + esc(/zone/i.test(hardiness) ? hardiness : 'Zone ' + hardiness) + '</span>');
      }
      if (lepCount && Number(lepCount) > 0) {
        badges.push('<span class="sp-badge">' + IC_BUTTERFLY + '<span>' + esc(lepCount) + ' Lepidoptera hosts</span></span>');
      }

      // E-Flora URL
      const efloraUrl = get(row, 'EFlora_BC_URL') || (latin ? 'https://linnet.geog.ubc.ca/Atlas/Atlas.aspx?sciname=' + encodeURIComponent(latin).replace(/%20/g, '+') : '');
      const burkeUrl = get(row, 'Burke_Herbarium_URL') || (latin ? 'https://burkeherbarium.org/imagecollection/taxon.php?Taxon=' + encodeURIComponent(latin) : '');
      const pfafUrl = latin ? 'https://pfaf.org/user/Plant.aspx?LatinName=' + encodeURIComponent(latin).replace(/%20/g, '+') : '';

      const savePayload = JSON.stringify({
        slug: slug,
        commonName: common,
        latinName: latin,
        source: 'species-page'
      });

      const actionsHtml =
        '<div class="sp-actions">' +
          '<button type="button" class="sp-btn wcpp-ed-btn--save" data-wcpp-save-plant="' + esc(savePayload) + '" aria-pressed="false">' + IC_BOOKMARK + '<span>Save to My Garden</span></button>' +
          '<a class="sp-btn" href="/garden.html?view=designer&amp;plant=' + encodeURIComponent(common) + '">Add to Garden Bed</a>' +
          '<span data-wcpp-stock-for="' + esc(common) + '" data-wcpp-stock-latin="' + esc(latin) + '" hidden></span>' +
          '<a class="sp-btn primary" href="plant-planner.html?q=' + encodeURIComponent(slug) + '">' + IC_GUIDE + '<span>Open in BC Native Plant Field Guide</span></a>' +
          '<a class="sp-btn" href="plant-planner.html?mode=compare&amp;p1=' + encodeURIComponent(slug) + '">' + IC_COMPARE + '<span>Compare BC Native Plants</span></a>' +
          (efloraUrl ? '<a class="sp-btn" href="' + esc(efloraUrl) + '" target="_blank" rel="noopener noreferrer">E-Flora BC &nearr;</a>' : '') +
        '</div>';

      // Overview
      const overviewBody = renderSubsections([
        ['Summary', summary],
        ['Botanical Description', botanical],
        ['Key Identification Features', get(row, 'Key_ID_Features')],
        ['Stems & Bark', get(row, 'Stems_Bark_Morphology') || get(row, 'Bark_Twig_ID')],
        ['Leaves', [get(row, 'Leaf_Type_Arrangement'), get(row, 'Leaf_Morphology_Details'), get(row, 'Leaf_Dimensions_cm_mm')].filter(Boolean).join(' ')],
        ['Flowers', [get(row, 'Flower_Inflorescence_Type'), get(row, 'Flower_Anatomy_Details'), get(row, 'Flower_Measurements_mm_cm')].filter(Boolean).join(' ')],
        ['Fruit & Seed', get(row, 'Fruit_Seed_Type_Dimensions')],
        ['Pronunciation', get(row, 'Pronunciation')],
        ['Name Etymology', get(row, 'Name_Etymology')],
        ['Synonyms', get(row, 'Synonyms_Basionyms')],
        ['BC Subtaxa', get(row, 'Present_Subtaxa_BC')]
      ]);

      // Quick Growing Facts table
      const sizeStr = get(row, 'Height_Display') ||
        (get(row, 'Height_Min_cm') && get(row, 'Height_Max_cm') ? get(row, 'Height_Min_cm') + '–' + get(row, 'Height_Max_cm') + ' cm' : '');
      const typeLayer = [plantType, canopy].filter(Boolean).join(' · ');
      const lifeGrowth = [get(row, 'Lifecycle'), get(row, 'Growth_Form')].filter(Boolean).join(' · ');

      const factRows = [
        ['Common Names', get(row, 'Common_Names_Alt')],
        ['Family', family],
        ['Origin (BC)', origin],
        ['Plant Type / Layer', typeLayer],
        ['Lifecycle / Growth Form', lifeGrowth],
        ['Mature Size', sizeStr],
        ['Light', get(row, 'Light_Tags')],
        ['Moisture', get(row, 'Moisture_Tags')],
        ['Soil', get(row, 'Soil_Texture_Tags')],
        ['pH Range', get(row, 'pH_Range')],
        ['Drought Tolerance', get(row, 'Drought_Tolerance')],
        ['Summer Watering', get(row, 'Summer_Watering')],
        ['Hardiness Zone (Canada)', hardiness],
        ['Bloom Months', get(row, 'Bloom_Months')],
        ['Flower Colour', get(row, 'Flower_Colour_Tags')],
        ['Scent Profile', get(row, 'Scent_Profile')],
        ['Foliage', get(row, 'Foliage_Persistence')],
        ['Fall / Winter Interest', get(row, 'Fall_Winter_Interest')],
        ['Deer Resistant', get(row, 'Deer_Resistant')],
        ['Maintenance', get(row, 'Maintenance_Level')],
        ['Nursery Availability', get(row, 'Nursery_Availability')],
        ['Nursery Formats', get(row, 'Nursery_Stock_Format')],
        ['BC Conservation (CDC)', cdc]
      ].filter(function (r) { return clean(r[1]); });

      const quickFactsHtml = factRows.length
        ? '<table class="sp-facts"><tbody>' + factRows.map(function (r) {
            return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>';
          }).join('') + '</tbody></table>'
        : '';

      // Habitat & BC Range
      const habitatBody = renderSubsections([
        ['Natural Habitat', get(row, 'Natural_Habitat_Narrative')],
        ['Habitat Types', get(row, 'Habitat_Tags')],
        ['Biogeoclimatic Zones', get(row, 'Biogeoclimatic_Zone')],
        ['BC Regional Range', get(row, 'BC_Regional_Range')],
        ['Elevation', get(row, 'Elevation_Belts_Range')],
        ['Successional Role', get(row, 'Successional_Role')],
        ['Fire Ecology', get(row, 'Fire_Ecology')],
        ['Special Ecological Niche', get(row, 'Special_Ecological_Niche')]
      ]);

      // Garden Design & Growing
      const gardenBody = renderSubsections([
        ['Garden Uses', get(row, 'Garden_Use_Tags')],
        ['Key Features', get(row, 'Key_Features_Tags')],
        ['Soil Preferences', get(row, 'Soil_Preferences_Narrative')],
        ['Moisture Notes', get(row, 'Moisture_Notes')],
        ['Spread Behaviour', get(row, 'Spread_Behavior')],
        ['Root Formation', get(row, 'Root_Formation')],
        ['Mycorrhizal Association', get(row, 'Mycorrhizal_Association')],
        ['Competition / Allelopathy', get(row, 'Allelopathy_Competition_Notes')],
        ['Salinity / Coastal Tolerance', get(row, 'Salinity_Coastal_Tolerance')],
        ['Erosion & Slope Control', get(row, 'Erosion_Slope_Control')],
        ['Container Suitability', get(row, 'Container_Suitability')],
        ['Pruning & Management', get(row, 'Pruning_Management')]
      ]);

      // Pollinators & Wildlife
      const wildlifeBody = renderSubsections([
        ['Pollinators', get(row, 'Pollinators')],
        ['Common Bee Visitors', get(row, 'Common_Bee_Visitors')],
        ['Lepidoptera Host Genera', get(row, 'Lepidoptera_Host_Genera')],
        ['Host Butterflies', get(row, 'Host_Butterflies_Common')],
        ['Host Moths', get(row, 'Host_Moths_Common')],
        ['Birds', get(row, 'Birds_Interactions')],
        ['Mammals & Wildlife', get(row, 'Mammals_Browse_Wildlife')]
      ]);

      // Ethnobotany & Indigenous Names
      const ethnoBody = renderSubsections([
        ['Hul\'q\'umi\'num\'', get(row, 'Hulquminum_Primary')],
        ['Halq\'eméylem', get(row, 'Halqemeylem_Primary')],
        ['Downriver hən̓q̓əmin̓əm̓', get(row, 'Hulquminum_Downriver_Primary')],
        ['SENĆOŦEN', get(row, 'SENCOTEN_Primary')],
        ['Other Salishan Dialects', get(row, 'Salishan_Alternates_Dialects')],
        ['Other First Nations Names', get(row, 'Other_First_Nations_Names')],
        ['Linguistic Notes', get(row, 'Salishan_Linguistic_Notes')],
        ['Edible Parts & Flavour', get(row, 'Edible_Parts_Flavor')],
        ['Culinary & Food', get(row, 'Ethno_Culinary_Food')],
        ['Medicinal (Historical)', get(row, 'Ethno_Medicinal')],
        ['Material & Technology', get(row, 'Ethno_Material_Tech')],
        ['Ceremonial & Spiritual', get(row, 'Ethno_Ceremonial_Spiritual')]
      ]);

      // Safety
      const safetyBody = renderSubsections([
        ['Edibility', get(row, 'Edibility_Status')],
        ['Pets, Children & Livestock', get(row, 'Pet_Child_Livestock_Safety')],
        ['Warnings, Toxicity & Pests', get(row, 'Warnings_Toxicity_Pests')]
      ]);

      // Propagation & Seeds
      const propBody = renderSubsections([
        ['Propagation Methods', get(row, 'Propagation_Methods_Cultivars')],
        ['Seed Collection & Harvest', get(row, 'Seed_Collection_Harvest')],
        ['Stratification & Dormancy', get(row, 'Stratification_Dormancy')],
        ['Sowing Protocol', get(row, 'Sowing_Protocol_Time')],
        ['Seeds per Gram', get(row, 'Seeds_Per_Gram')],
        ['Seeding Rate (seeds/m²)', get(row, 'Seeds_Per_m2')]
      ]);

      // Build name -> slug lookup for companion linking
      const byName = new Map();
      for (let i = 0; i < rows.length; i++) {
        const s = String(rows[i][slugCol] || '').toLowerCase();
        const c = String(rows[i][commonCol] || '').toLowerCase();
        const l = String(rows[i][latinCol] || '').toLowerCase();
        if (c && !byName.has(c)) byName.set(c, s);
        if (l && !byName.has(l)) byName.set(l, s);
      }

      // Companion Plants
      const compStr = get(row, 'Companion_Plants');
      let compHtml = '';
      if (compStr) {
        const pills = compStr.split(/[;,]/).map(function (s) { return s.trim(); }).filter(Boolean).map(function (name) {
          const targetSlug = byName.get(name.toLowerCase());
          if (targetSlug) {
            return '<a href="' + speciesHref(targetSlug, staticSlugs) + '">' + esc(name) + '</a>';
          }
          return '<span>' + esc(name) + '</span>';
        });
        if (pills.length) compHtml = '<div class="sp-pills">' + pills.join('') + '</div>';
      }

      // Related family species (up to 10)
      let relatedHtml = '';
      if (family) {
        const familyCol = colIdx.Family;
        const originCol = colIdx.Origin_BC;
        const famMatches = [];
        for (let i = 0; i < rows.length; i++) {
          if (i === matchIdx) continue;
          if (String(rows[i][familyCol] || '').toLowerCase() === family.toLowerCase()) {
            const s = String(rows[i][slugCol] || '').toLowerCase();
            const isStatic = staticSlugs.has(s) ? 2 : 0;
            const isNat = /^native$/i.test(String(rows[i][originCol] || '')) ? 1 : 0;
            famMatches.push({
              slug: s,
              common: clean(rows[i][commonCol]) || clean(rows[i][latinCol]),
              latin: clean(rows[i][latinCol]),
              score: isStatic + isNat
            });
          }
        }
        famMatches.sort(function (a, b) { return b.score - a.score || a.common.localeCompare(b.common); });
        const topFam = famMatches.slice(0, 10);
        if (topFam.length) {
          relatedHtml = '<div class="sp-pills">' + topFam.map(function (m) {
            return '<a href="' + speciesHref(m.slug, staticSlugs) + '">' + esc(m.common) + (m.latin ? ' (<em>' + esc(m.latin) + '</em>)' : '') + '</a>';
          }).join('') + '</div>';
        }
      }

      // You Might Also Like (6 similar species sharing light/moisture/type, preferring static pages)
      const lightTags = get(row, 'Light_Tags').toLowerCase();
      const moistTags = get(row, 'Moisture_Tags').toLowerCase();
      const lightCol = colIdx.Light_Tags;
      const moistCol = colIdx.Moisture_Tags;
      const typeCol = colIdx.Plant_Type_Tags;
      const simCandidates = [];
      for (let i = 0; i < rows.length; i++) {
        if (i === matchIdx) continue;
        const s = String(rows[i][slugCol] || '').toLowerCase();
        if (!staticSlugs.has(s)) continue;
        let sc = 0;
        const rl = String(rows[i][lightCol] || '').toLowerCase();
        const rm = String(rows[i][moistCol] || '').toLowerCase();
        if (lightTags && rl && (rl.includes(lightTags.split(',')[0].trim()) || lightTags.includes(rl.split(',')[0].trim()))) sc += 2;
        if (moistTags && rm && (rm.includes(moistTags.split(',')[0].trim()) || moistTags.includes(rm.split(',')[0].trim()))) sc += 2;
        if (sc > 0) {
          simCandidates.push({
            slug: s,
            common: clean(rows[i][commonCol]) || clean(rows[i][latinCol]),
            latin: clean(rows[i][latinCol]),
            meta: [clean(rows[i][typeCol]).split(';')[0].trim(), clean(rows[i][lightCol])].filter(Boolean).join(' · '),
            score: sc
          });
        }
      }
      simCandidates.sort(function (a, b) { return b.score - a.score; });
      const topSim = simCandidates.slice(0, 6);

      const prevRow = matchIdx > 0 ? rows[matchIdx - 1] : null;
      const nextRow = matchIdx < rows.length - 1 ? rows[matchIdx + 1] : null;

      const simHtml =
        '<p class="sp-note">Grows in similar sun &amp; soil, and fills out a layered native garden.</p>' +
        (topSim.length
          ? '<div class="sp-sim-grid">' + topSim.map(function (m) {
              return '<a class="sp-sim" href="' + speciesHref(m.slug, staticSlugs) + '"><strong>' + esc(m.common) + '</strong><em>' + esc(m.latin) + '</em><span>' + esc(m.meta) + '</span></a>';
            }).join('') + '</div>'
          : '') +
        '<div class="sp-nav">' +
          (prevRow ? '<a class="sp-btn" href="' + speciesHref(String(prevRow[slugCol] || '').toLowerCase(), staticSlugs) + '" rel="prev">&larr; ' + esc(clean(prevRow[commonCol]) || clean(prevRow[latinCol])) + '</a>' : '') +
          '<a class="sp-btn primary" href="plant-quiz.html">What should I plant? Take the quiz</a>' +
          '<a class="sp-btn" href="this-week.html">This week in the garden</a>' +
          (nextRow ? '<a class="sp-btn" href="' + speciesHref(String(nextRow[slugCol] || '').toLowerCase(), staticSlugs) + '" rel="next">' + esc(clean(nextRow[commonCol]) || clean(nextRow[latinCol])) + ' &rarr;</a>' : '') +
        '</div>';

      // References
      const refUrls = [];
      if (efloraUrl) refUrls.push(efloraUrl);
      if (burkeUrl) refUrls.push(burkeUrl);
      refUrls.push('https://plants.sc.egov.usda.gov');
      if (pfafUrl) refUrls.push(pfafUrl);
      const otherRefs = get(row, 'Other_Reference_URLs');
      if (otherRefs) {
        otherRefs.split(/[\s;,]+/).forEach(function (u) {
          if (/^https?:\/\//i.test(u) && refUrls.indexOf(u) === -1) refUrls.push(u);
        });
      }
      const biblio = get(row, 'Bibliography_Citations') ||
        'USDA NRCS PLANTS Database (2024); Plants For A Future (PFAF) Species Database; Klinkenberg, B. (Ed.) E-Flora BC: Electronic Atlas of the Flora of British Columbia; BC Ministry of Forests Biogeoclimatic Ecosystem Classification (BEC) Field Guide';

      const refsHtml =
        '<ul>' + refUrls.map(function (u) {
          return '<li><a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(u) + '</a></li>';
        }).join('') + '</ul>' +
        '<p class="sp-note">' + esc(biblio) + '</p>';

      // Assemble full page
      root.innerHTML =
        '<nav class="sp-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> &rsaquo; <a href="plants.html">BC Flora Explorer</a> &rsaquo; ' + esc(common) + '</nav>' +
        '<section class="sp-hero">' +
          '<h1>' + esc(common) + '</h1>' +
          '<p class="sp-latin">' + renderLatinTokens(latin) + (authority ? ' ' + esc(authority) : '') + (family ? ' &middot; ' + esc(family) : '') + '</p>' +
          (badges.length ? '<div class="sp-badges">' + badges.join('') + '</div>' : '') +
        '</section>' +
        actionsHtml +
        renderSection('overview', 'Overview', overviewBody) +
        renderSection('quick-facts', 'Quick Growing Facts', quickFactsHtml) +
        renderSection('habitat', 'Habitat & BC Range', habitatBody) +
        renderSection('garden', 'Garden Design & Growing', gardenBody) +
        renderSection('wildlife', 'Pollinators & Wildlife', wildlifeBody, 'data-wcpp-autolink="bio"') +
        renderSection('ethnobotany', 'Ethnobotany (Historical Records)', ethnoBody) +
        renderSection('safety', 'Safety', safetyBody, 'data-wcpp-autolink="bio"') +
        renderSection('propagation', 'Propagation & Seeds', propBody) +
        renderSection('companions', 'Companion Plants', compHtml) +
        renderSection('related', 'More ' + family + ' Species in BC', relatedHtml) +
        renderSection('you-might-like', 'You Might Also Like', simHtml) +
        renderSection('references', 'References', refsHtml, '', 'sp-refs') +
        '<p class="sp-note">Coast Salish &amp; First Nations plant names and ethnobotanical records reflect Traditional Knowledge (TK) belonging to their respective Nations. Ethnobotanical uses are historical records, not medical or foraging advice. Data licensed CC BY-NC-SA 4.0.</p>';

      if (window.WCPPAnalytics) {
        window.WCPPAnalytics.track('view_item', {
          items: [{ item_id: slug, item_name: common, item_category: 'BC Native Plant', item_variant: latin }],
          content_type: 'species_profile_page'
        });
      }
    } catch (err) {
      root.innerHTML =
        '<section class="sp-card">' +
          '<h2>Unable to load species profile</h2>' +
          '<p>Please try refreshing the page or browse the <a href="plants.html">BC Flora Explorer</a>.</p>' +
        '</section>';
    }
  }

  init();
})();
