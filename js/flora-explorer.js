(function () {
  'use strict';

  const PAGE_SIZE = 48;
  const DATA_VER = '20261222d';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const FAV_KEY = 'botanicalFavorites';
  const CURATOR_DATASET = 'flora_plants';
  let activeProfileCtx = null;
  let profileRequestSeq = 0;

  function getFloraPatch(slug) {
    if (!window.WCPPAdmin) return {};
    const getter = typeof WCPPAdmin.getOverrides === 'function' ? WCPPAdmin.getOverrides : WCPPAdmin.getBucket;
    if (typeof getter !== 'function') return {};
    const b = getter(CURATOR_DATASET);
    return (b && b.patches && b.patches[slug]) ? b.patches[slug] : {};
  }

  function syncPlantSummaryFromPatch(plant, patch) {
    if (!plant || !patch) return;
    if ('Common_Name_Primary' in patch && isPopulated(patch.Common_Name_Primary)) plant.common = String(patch.Common_Name_Primary).trim();
    if ('Latin_Name' in patch && isPopulated(patch.Latin_Name)) plant.latin = String(patch.Latin_Name).trim();
    if ('Family' in patch) plant.family = String(patch.Family || '').trim();
    if ('Light_Tags' in patch) plant.light = String(patch.Light_Tags || '').trim();
    if ('Moisture_Tags' in patch) plant.moisture = String(patch.Moisture_Tags || '').trim();
    if ('Plant_Type_Tags' in patch) plant.type = String(patch.Plant_Type_Tags || '').trim();
    if ('Canadian_Hardiness_Zone' in patch) plant.zone = String(patch.Canadian_Hardiness_Zone || '').trim();
    if ('Bloom_Months' in patch) plant.bloom = String(patch.Bloom_Months || '').trim();
  }

  let allPlants = [];
  let filteredPlants = [];
  let currentPage = 1;
  let renderedCount = 0;
  let plantBySlug = new Map();
  let plantByLatin = new Map();
  let slugAliases = {};
  let cropColumns = [];
  let shardCache = new Map();
  let wikiCache = new Map();

  let state = {
    query: '',
    scope: 'all', // 'all' | 'bc'
    family: '',
    cultivar: '', // '' | 'hide' | 'only'
    type: '',
    light: '',
    moisture: '',
    soil: '',
    maint: '',
    drought: '',
    color: '',
    lifecycle: '',
    growth: '',
    salinity: '',
    drainage: '',
    deer: '',
    propagation: '',
    site: '',
    ph: '',
    foliage: '',
    feature: '',
    zone: '',
    origin: '',
    cdc: '',
    height: '',
    favOnly: false,
    bloomMonths: new Set(),
    letter: '',
    alphaMode: 'common', // 'common' | 'latin'
    sort: 'relevance'
  };

  const els = {};
  function $(id) { return document.getElementById(id); }

  function esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function makeSlug(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/×/g, 'x')
      .replace(/['’"`]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function normLatin(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/×/g, 'x')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normSearchText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/×/g, 'x')
      .replace(/['‘’‚‛"“”„‟`´]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isPopulated(val) {
    if (val == null) return false;
    const s = String(val).trim();
    if (!s) return false;
    const low = s.toLowerCase();
    return low !== 'coming soon' && low !== 'n/a' && low !== 'none' && low !== 'null' && low !== 'undefined' && low !== '-';
  }

  function firstLetter(str) {
    const m = String(str || '').toUpperCase().match(/[A-Z]/);
    return m ? m[0] : 'A';
  }

  // Favourites synced with plantproject.ca's botanicalFavorites
  function getFavorites() {
    try {
      const arr = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function isFavorite(plant) {
    const favs = getFavorites();
    return favs.includes(plant.slug) || favs.includes(plant.latin) || favs.includes(plant.common);
  }

  function toggleFavorite(plant) {
    let favs = getFavorites();
    const exists = isFavorite(plant);
    if (exists) {
      favs = favs.filter(x => x !== plant.slug && x !== plant.latin && x !== plant.common);
    } else {
      favs.push(plant.slug);
    }
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(favs));
      window.dispatchEvent(new CustomEvent('wcpp-favorites-changed', { detail: { favs } }));
    } catch {}
    return !exists;
  }

  function zoneMatches(zoneStr, targetZone) {
    if (!zoneStr) return false;
    const z = Number(targetZone);
    const nums = String(zoneStr).match(/\d+/g);
    if (!nums || !nums.length) return false;
    if (nums.length === 1) return Number(nums[0]) === z;
    const min = Number(nums[0]);
    const max = Number(nums[nums.length - 1]);
    return z >= Math.min(min, max) && z <= Math.max(min, max);
  }

  async function fetchJson(url, opts) {
    const res = await fetch(url, opts);
    if (!res.ok) throw new Error('Failed to load ' + url + ' (' + res.status + ')');
    return res.json();
  }

  async function loadShard(prefix, letter) {
    const key = prefix + '_' + letter;
    if (shardCache.has(key)) return shardCache.get(key);
    try {
      const data = await fetchJson('./data/extra/' + key + '.json?v=' + DATA_VER);
      if (shardCache.size >= 10) shardCache.delete(shardCache.keys().next().value);
      shardCache.set(key, data);
      return data;
    } catch {
      shardCache.set(key, null);
      return null;
    }
  }

  async function fetchWikiSummary(latinName) {
    const rawLatin = String(latinName || '').trim();
    const clean = rawLatin.replace(/['’][^'’]+['’]/g, '').replace(/×/g, '').replace(/\s+/g, ' ').trim();
    if (!rawLatin) return null;
    if (wikiCache.has(rawLatin)) return wikiCache.get(rawLatin);

    let sharedPhoto = null;
    if (typeof window.resolveSharedPlantPhoto === 'function') {
      try {
        const res = await window.resolveSharedPlantPhoto(rawLatin, '', '', '');
        if (res && res.url && /^https?:\/\//i.test(res.url)) sharedPhoto = res;
      } catch {}
    }

    const candidates = [clean];
    const parts = clean.split(' ');
    if (parts.length > 2) candidates.push(parts.slice(0, 2).join(' '));
    if (parts.length > 1) candidates.push(parts[0]);

    for (const q of candidates) {
      if (!q) continue;
      try {
        const res = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(q.replace(/ /g, '_')));
        if (!res.ok) continue;
        const data = await res.json();
        if (data && data.type !== 'disambiguation' && (data.thumbnail || data.extract)) {
          const out = {
            thumb: (sharedPhoto && sharedPhoto.url) || (data.thumbnail ? data.thumbnail.source : ''),
            photoSource: (sharedPhoto && sharedPhoto.source) || 'Wikimedia / Wikipedia',
            isBaseFallback: Boolean(sharedPhoto && sharedPhoto.isBaseFallback),
            extract: data.extract || '',
            pageUrl: (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) || ''
          };
          wikiCache.set(rawLatin, out);
          return out;
        }
      } catch {}
    }
    if (sharedPhoto && sharedPhoto.url) {
      const out = {
        thumb: sharedPhoto.url,
        photoSource: sharedPhoto.source || 'Wikimedia Commons',
        isBaseFallback: Boolean(sharedPhoto.isBaseFallback),
        extract: '',
        pageUrl: ''
      };
      wikiCache.set(rawLatin, out);
      return out;
    }
    wikiCache.set(rawLatin, null);
    return null;
  }

  let _detailDatasetsPromise = null;
  let _p212MapCache = null;
  let _cropMapCache = null;
  let _insectCommonMap = {};
  let _plantFungiLinksMap = {};

  async function ensureDetailDatasets(plant) {
    if (!_detailDatasetsPromise) {
      _detailDatasetsPromise = Promise.all([
        fetchJson('./data/plants_bc_native.json?v=' + DATA_VER).catch(() => []),
        fetchJson('./data/garden_crops.json?v=' + DATA_VER).catch(() => ({ columns: [], rows: [] })),
        fetchJson('./data/insect_common_names.json?v=' + DATA_VER).catch(() => ({})),
        fetchJson('./data/plant_fungi_links.json?v=' + DATA_VER).catch(() => ({}))
      ]).then(([plants212, cropsData, insectNames, fungiLinks]) => {
        _insectCommonMap = (insectNames && typeof insectNames === 'object') ? insectNames : {};
        _plantFungiLinksMap = (fungiLinks && typeof fungiLinks === 'object') ? fungiLinks : {};
        cropColumns = Array.isArray(cropsData.columns) ? cropsData.columns : [];
        _p212MapCache = new Map();
        const p212Arr = Array.isArray(plants212) ? plants212 : Object.values(plants212 || {});
        for (const rec of p212Arr) {
          if (!rec || !rec.Latin_Name) continue;
          _p212MapCache.set(normLatin(rec.Latin_Name), rec);
        }
        _cropMapCache = new Map();
        const latinCol = cropColumns.indexOf('Latin Name');
        const rows = Array.isArray(cropsData.rows) ? cropsData.rows : [];
        for (const r of rows) {
          if (!Array.isArray(r)) continue;
          const lat = (r[latinCol >= 0 ? latinCol : 0] || '').trim();
          if (!lat) continue;
          _cropMapCache.set(normLatin(lat), r);
        }
        // Enrich plant.searchText with crop-level Garden Uses, IPM, Disease & Biopesticide tags so profile token clicks always find matches
        const enrichCols = ['Garden Styles', 'Characteristics / Uses', 'Pollinators Attracted', 'Natural Predators Attracted', 'Pest Deterred', 'Pest Repelled', 'Pest Attracted / Trapped', 'Disease Susceptibility', 'Biopesticide Produced Chemical', 'Host Bees & Insects (Genus species & Damage)']
          .map(col => cropColumns.indexOf(col)).filter(i => i >= 0);
        const p212EnrichFields = [
          'Pollinators', 'Common_Bee_Visitors', 'Lepidoptera_Host_Genera',
          'Host_Butterflies_Common', 'Host_Butterflies_Scientific',
          'Host_Moths_Common', 'Host_Moths_Scientific',
          'Birds_Interactions', 'Mammals_Browse_Wildlife',
          'Host_Bees_Insects_Damage', 'Pest_Susceptibility', 'Specific_Pests', 'BEC_Zones'
        ];
        if (allPlants.length) {
          for (let i = 0; i < allPlants.length; i++) {
            const p = allPlants[i];
            const nLat = normLatin(p.latin || p.common);
            if (enrichCols.length) {
              const cr = _cropMapCache.get(nLat);
              if (cr) {
                const extra = normSearchText(enrichCols.map(ci => cr[ci] || '').filter(Boolean).join(' '));
                if (extra && !p.searchText.includes(extra.slice(0, 24))) {
                  p.searchText += ' ' + extra;
                }
              }
            }
            const nr = _p212MapCache.get(nLat);
            if (nr) {
              const extra212 = normSearchText(p212EnrichFields.map(f => nr[f] || '').filter(Boolean).join(' '));
              if (extra212 && !p.searchText.includes(extra212.slice(0, 24))) {
                p.searchText += ' ' + extra212;
              }
            }
          }
          if (state.query && els.profileView && els.profileView.hidden) {
            applyFilters();
          }
        }
      });
    }
    await _detailDatasetsPromise;
    if (plant) {
      const nLat = normLatin(plant.latin || plant.common);
      if (!plant.nativeRec && _p212MapCache && _p212MapCache.has(nLat)) {
        plant.nativeRec = _p212MapCache.get(nLat);
        if (plant.nativeRec && plant.nativeRec.URL_Slug) plant.hasSpeciesPage = true;
      }
      if (!plant.cropRow && _cropMapCache && _cropMapCache.has(nLat)) {
        plant.cropRow = _cropMapCache.get(nLat);
      }
    }
  }

  async function initData() {
    setStatus('Loading 20,000+ plants…');
    try {
      const [searchIdx, aliasMap] = await Promise.all([
        fetchJson('./data/plants_search_index.json?v=' + DATA_VER, { cache: 'no-cache' }),
        fetchJson('./data/plant_slug_aliases.json?v=' + DATA_VER).catch(() => ({})),
        (window.WCPPAdmin && window.WCPPAdmin.ready) ? window.WCPPAdmin.ready.catch(() => {}) : Promise.resolve()
      ]);
      slugAliases = (aliasMap && typeof aliasMap === 'object' && !Array.isArray(aliasMap)) ? aliasMap : {};

      const unified = [];
      const seenLatin = new Set();

      const idxRows = Array.isArray(searchIdx.rows) ? searchIdx.rows : [];
      for (let i = 0; i < idxRows.length; i++) {
        if (i > 0 && (i & 2047) === 0) {
          await new Promise(r => setTimeout(r, 0));
        }
        const r = idxRows[i];
        const common = (r[0] || '').trim();
        const latin = (r[1] || '').trim();
        if (!latin && !common) continue;
        const family = (r[2] || '').trim();
        const type = (r[3] || '').trim();
        const light = (r[4] || '').trim();
        const spreadCm = r[5] || null;
        const heightCm = r[6] || null;
        const minH = null;
        const maxH = heightCm;
        const src = r[7] || 'sp';
        const originBC = (r[8] || '').trim();
        const cdcStatus = (r[9] || '').trim();
        const moisture = (r[10] || '').trim();
        const bloom = (r[11] || '').trim();
        const zone = (r[12] || '').trim();
        const features = (r[13] || '').trim();
        const soil = (r[14] || '').trim();
        const maint = (r[15] || '').trim();
        const drought = (r[16] || '').trim();
        const flowerColor = (r[17] || '').trim();
        const lifecycle = (r[18] || '').trim();
        const growthRate = (r[19] || '').trim();
        const salinity = (r[20] || '').trim();
        const drainage = (r[21] || '').trim();
        const deer = (r[22] || '').trim();
        const propagation = (r[23] || '').trim();
        const site = (r[24] || '').trim();
        const ph = (r[25] || '').trim();

        const nLat = normLatin(latin || common);
        seenLatin.add(nLat);

        const slug = makeSlug(latin || common);
        const isBCNative = originBC.toLowerCase() === 'native';
        const isCultivar = src === 'var' || /['’]/.test(latin);

        const item = {
          slug,
          common: common || latin,
          latin: latin || common,
          family,
          type,
          light,
          moisture,
          bloom,
          zone,
          features,
          soil,
          maint,
          drought,
          flowerColor,
          lifecycle,
          growthRate,
          salinity,
          drainage,
          deer,
          propagation,
          site,
          ph,
          spreadCm,
          heightCm,
          minH,
          maxH,
          src,
          isCultivar,
          originBC,
          cdcStatus,
          isBCNative,
          hasSpeciesPage: src === 'bc212',
          nativeRec: null,
          cropRow: null,
          searchText: normSearchText(common + ' ' + latin + ' ' + family + ' ' + type + ' ' + light + ' ' + moisture + ' ' + soil + ' ' + maint + ' ' + zone + ' ' + bloom + ' ' + originBC + ' ' + cdcStatus + ' ' + features)
        };

        unified.push(item);
        if (!plantBySlug.has(slug)) plantBySlug.set(slug, item);
        if (!plantByLatin.has(nLat)) plantByLatin.set(nLat, item);
      }

      allPlants = unified;

      const bcCount = allPlants.filter(p => p.isBCNative).length;
      if (els.totalBadge) els.totalBadge.textContent = allPlants.length.toLocaleString() + ' plants';
      if (els.bcCountBadge) els.bcCountBadge.textContent = bcCount.toLocaleString();
      if (els.allCountBadge) els.allCountBadge.textContent = allPlants.length.toLocaleString();

      readStateFromUrl();
      applyFilters();

      const params = new URLSearchParams(window.location.search);
      const initialSlug = params.get('plant') || params.get('id');
      if (initialSlug) {
        openProfileBySlug(initialSlug, false);
      } else {
        ensureDetailDatasets(null).catch(() => {});
      }
    } catch (err) {
      console.error('Flora Explorer init error:', err);
      setStatus('Unable to load the plant index. Please refresh the page.');
    }
  }

  function setSelectBestMatch(selectEl, val) {
    if (!selectEl) return;
    if (!val) { selectEl.value = ''; return; }
    const low = String(val).trim().toLowerCase();
    for (let i = 0; i < selectEl.options.length; i++) {
      const optVal = selectEl.options[i].value;
      if (optVal && optVal.toLowerCase() === low) {
        selectEl.value = optVal;
        return;
      }
    }
    for (let i = 0; i < selectEl.options.length; i++) {
      const optVal = selectEl.options[i].value;
      if (optVal && (low.includes(optVal.toLowerCase()) || optVal.toLowerCase().includes(low))) {
        selectEl.value = optVal;
        return;
      }
    }
    selectEl.value = '';
  }

  function normalizeZoneParam(val) {
    if (!val) return '';
    const m = String(val).match(/[1-9]/);
    return m ? m[0] : '';
  }

  function syncControlsFromState() {
    if (els.searchInput) els.searchInput.value = state.query;
    setSelectBestMatch(els.cultivarSelect, state.cultivar);
    setSelectBestMatch(els.typeSelect, state.type);
    setSelectBestMatch(els.lightSelect, state.light);
    setSelectBestMatch(els.moistureSelect, state.moisture);
    setSelectBestMatch(els.soilSelect, state.soil);
    setSelectBestMatch(els.maintSelect, state.maint);
    setSelectBestMatch(els.foliageSelect, state.foliage);
    setSelectBestMatch(els.featureSelect, state.feature);
    setSelectBestMatch(els.zoneSelect, state.zone);
    setSelectBestMatch(els.originSelect, state.origin);
    setSelectBestMatch(els.cdcSelect, state.cdc);
    setSelectBestMatch(els.heightSelect, state.height);
    if (els.sortSelect) els.sortSelect.value = state.sort || 'relevance';
    if (els.favOnlyBtn) els.favOnlyBtn.setAttribute('aria-pressed', state.favOnly ? 'true' : 'false');
    updateScopeUI();
    updateAlphaModeUI();
    updateAlphaUI();
    updateBloomUI();
  }

  function readStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const originParam = (params.get('origin') || '').trim().toLowerCase();
    const scopeParam = (params.get('scope') || '').trim().toLowerCase();
    const isNative = originParam === 'native' || scopeParam === 'bc';

    state.query = (params.get('q') || '').trim();
    state.origin = isNative ? 'native' : (originParam === 'introduced' ? 'introduced' : '');
    state.scope = isNative ? 'bc' : 'all';
    state.family = (params.get('family') || '').trim();
    state.cultivar = (params.get('cultivar') || '').trim();
    state.type = (params.get('habit') || params.get('type') || '').trim();
    state.light = (params.get('sun') || params.get('light') || '').trim();
    state.moisture = (params.get('water') || params.get('moisture') || '').trim();
    state.soil = (params.get('soil') || '').trim();
    state.maint = (params.get('maint') || '').trim();
    state.drought = (params.get('drought') || '').trim();
    state.color = (params.get('color') || '').trim();
    state.lifecycle = (params.get('lifecycle') || '').trim();
    state.growth = (params.get('growth') || '').trim();
    state.salinity = (params.get('salinity') || '').trim();
    state.drainage = (params.get('drainage') || '').trim();
    state.deer = (params.get('deer') || '').trim();
    state.propagation = (params.get('propagation') || '').trim();
    state.site = (params.get('site') || '').trim();
    state.ph = (params.get('ph') || '').trim();
    state.foliage = (params.get('foliage') || '').trim();
    state.feature = (params.get('tag') || params.get('feature') || '').trim();
    state.zone = normalizeZoneParam(params.get('zone') || '');
    state.cdc = (params.get('cdc') || '').trim();
    state.height = (params.get('height') || '').trim();
    state.letter = (params.get('letter') || '').trim().toUpperCase().slice(0, 1);
    state.sort = (params.get('sort') || 'relevance').trim() || 'relevance';

    syncControlsFromState();
  }

  function syncUrlFromState(pushHistory) {
    const url = new URL(window.location.href);
    const keepPlant = (els.profileView && !els.profileView.hidden) ? url.searchParams.get('plant') : null;
    const p = new URLSearchParams();
    if (keepPlant) p.set('plant', keepPlant);
    if (state.query) p.set('q', state.query);
    if (state.origin) p.set('origin', state.origin);
    else if (state.scope === 'bc') p.set('origin', 'native');
    if (state.family) p.set('family', state.family);
    if (state.type) p.set('habit', state.type);
    if (state.light) p.set('sun', state.light);
    if (state.moisture) p.set('water', state.moisture);
    if (state.soil) p.set('soil', state.soil);
    if (state.maint) p.set('maint', state.maint);
    if (state.drought) p.set('drought', state.drought);
    if (state.color) p.set('color', state.color);
    if (state.lifecycle) p.set('lifecycle', state.lifecycle);
    if (state.growth) p.set('growth', state.growth);
    if (state.salinity) p.set('salinity', state.salinity);
    if (state.drainage) p.set('drainage', state.drainage);
    if (state.deer) p.set('deer', state.deer);
    if (state.propagation) p.set('propagation', state.propagation);
    if (state.site) p.set('site', state.site);
    if (state.ph) p.set('ph', state.ph);
    if (state.foliage) p.set('foliage', state.foliage);
    if (state.feature) p.set('tag', state.feature);
    if (state.zone) p.set('zone', state.zone);
    if (state.cdc) p.set('cdc', state.cdc);
    if (state.height) p.set('height', state.height);
    if (state.cultivar) p.set('cultivar', state.cultivar);
    if (state.letter) p.set('letter', state.letter);
    if (state.sort && state.sort !== 'relevance') p.set('sort', state.sort);

    const qs = p.toString();
    const nextUrl = url.pathname + (qs ? '?' + qs : '') + url.hash;
    if (pushHistory) window.history.pushState({}, '', nextUrl);
    else window.history.replaceState({}, '', nextUrl);
  }

  function renderActiveChips() {
    if (!els.activeChips) return;
    const chips = [];
    if (state.origin === 'native' || state.scope === 'bc') chips.push({ key: 'origin', label: 'Origin: BC Native Plants' });
    else if (state.origin === 'introduced') chips.push({ key: 'origin', label: 'Origin: Introduced in BC' });
    if (state.family) chips.push({ key: 'family', label: 'Family: ' + state.family });
    if (state.type) chips.push({ key: 'habit', label: 'Habit: ' + state.type });
    if (state.light) chips.push({ key: 'sun', label: 'Sun: ' + state.light });
    if (state.moisture) chips.push({ key: 'water', label: 'Water: ' + state.moisture });
    if (state.zone) chips.push({ key: 'zone', label: 'Zone: ' + state.zone });
    if (state.feature) chips.push({ key: 'tag', label: 'Tag: ' + state.feature });
    if (state.soil) chips.push({ key: 'soil', label: 'Soil: ' + state.soil });
    if (state.maint) chips.push({ key: 'maint', label: 'Maintenance: ' + state.maint });
    if (state.drought) chips.push({ key: 'drought', label: 'Drought Tolerance: ' + state.drought });
    if (state.color) chips.push({ key: 'color', label: 'Flower Colour: ' + state.color });
    if (state.lifecycle) chips.push({ key: 'lifecycle', label: 'Lifecycle: ' + state.lifecycle });
    if (state.growth) chips.push({ key: 'growth', label: 'Growth Rate: ' + state.growth });
    if (state.salinity) chips.push({ key: 'salinity', label: 'Salinity Tolerance: ' + state.salinity });
    if (state.drainage) chips.push({ key: 'drainage', label: 'Drainage: ' + state.drainage });
    if (state.deer) chips.push({ key: 'deer', label: 'Deer Resistance: ' + state.deer });
    if (state.propagation) chips.push({ key: 'propagation', label: 'Propagation: ' + state.propagation });
    if (state.site) chips.push({ key: 'site', label: 'Site Suitability: ' + state.site });
    if (state.ph) chips.push({ key: 'ph', label: 'Soil pH: ' + state.ph + ' (overlapping range)' });
    if (state.foliage) chips.push({ key: 'foliage', label: 'Foliage: ' + state.foliage });
    if (state.cdc) chips.push({ key: 'cdc', label: 'BC CDC: ' + state.cdc });
    if (state.cultivar) chips.push({ key: 'cultivar', label: 'Cultivars: ' + state.cultivar });
    if (state.height) {
      const hMap = { groundcover: 'Groundcover (<30 cm)', low: 'Low (30–90 cm)', medium: 'Medium (90–180 cm)', tall: 'Tall (>180 cm)' };
      chips.push({ key: 'height', label: 'Height: ' + (hMap[state.height] || state.height) });
    }
    if (state.bloomMonths && state.bloomMonths.size) {
      state.bloomMonths.forEach(m => chips.push({ key: 'bloom:' + m, label: 'Bloom: ' + m }));
    }

    if (!chips.length) {
      els.activeChips.hidden = true;
      els.activeChips.replaceChildren();
      return;
    }
    els.activeChips.hidden = false;
    els.activeChips.innerHTML = chips.map(c =>
      '<button type="button" class="fe-active-chip" data-clear-key="' + esc(c.key) + '" title="Remove ' + esc(c.label) + ' filter">' +
        '<span>' + esc(c.label) + '</span><span aria-hidden="true">&times;</span>' +
      '</button>'
    ).join('');
  }

  function applyTraitFilter(key, val) {
    const cleanVal = String(val || '').trim();
    state = {
      query: '', scope: 'all', family: '', cultivar: '', type: '', light: '', moisture: '',
      soil: '', maint: '', drought: '', color: '', lifecycle: '', growth: '', salinity: '', drainage: '', deer: '', propagation: '', site: '', ph: '',
      foliage: '', feature: '', zone: '', origin: '',
      cdc: '', height: '', favOnly: false, bloomMonths: new Set(),
      letter: '', alphaMode: 'common', sort: 'relevance'
    };

    if (key === 'origin') {
      const low = cleanVal.toLowerCase();
      if (low === 'native') { state.origin = 'native'; state.scope = 'bc'; }
      else if (low === 'introduced') { state.origin = 'introduced'; }
    } else if (key === 'family') {
      state.family = cleanVal;
    } else if (key === 'habit' || key === 'type') {
      state.type = cleanVal;
    } else if (key === 'sun' || key === 'light') {
      state.light = cleanVal;
    } else if (key === 'water' || key === 'moisture') {
      state.moisture = cleanVal;
    } else if (key === 'zone') {
      state.zone = normalizeZoneParam(cleanVal);
    } else if (key === 'tag' || key === 'feature') {
      state.feature = cleanVal;
    } else if (key === 'soil') {
      state.soil = cleanVal;
    } else if (key === 'maint') {
      state.maint = cleanVal;
    } else if (key === 'drought') {
      state.drought = cleanVal;
    } else if (key === 'color') {
      state.color = cleanVal;
    } else if (key === 'lifecycle') {
      state.lifecycle = cleanVal;
    } else if (key === 'growth') {
      state.growth = cleanVal;
    } else if (key === 'salinity') {
      state.salinity = cleanVal;
    } else if (key === 'drainage') {
      state.drainage = cleanVal;
    } else if (key === 'deer') {
      state.deer = cleanVal;
    } else if (key === 'propagation') {
      state.propagation = cleanVal;
    } else if (key === 'site') {
      state.site = cleanVal;
    } else if (key === 'ph') {
      state.ph = cleanVal;
    } else if (key === 'cdc') {
      state.cdc = cleanVal;
    } else if (key === 'cultivar') {
      state.cultivar = cleanVal;
    } else if (key === 'bloom') {
      const mMatch = MONTHS.find(m => m.toLowerCase() === cleanVal.toLowerCase() || cleanVal.toLowerCase().startsWith(m.toLowerCase()));
      if (mMatch) state.bloomMonths.add(mMatch);
      else state.query = cleanVal;
    } else if (key === 'foliage') {
      state.foliage = cleanVal;
    } else if (key === 'height') {
      state.height = cleanVal.toLowerCase();
    } else {
      state.query = cleanVal;
    }

    syncControlsFromState();
    if (els.profileView) els.profileView.hidden = true;
    if (els.browseView) els.browseView.hidden = false;
    syncUrlFromState(true);
    applyFilters();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setStatus(msg) {
    if (els.resultsMeta) els.resultsMeta.textContent = msg;
  }

  function syncMoreFiltersUI() {
    const clearBtn = $('feSearchClear');
    if (clearBtn && els.searchInput) {
      clearBtn.hidden = !els.searchInput.value.trim();
    }
    const moreBtn = $('feMoreFiltersBtn');
    if (moreBtn) {
      const ids = ['feCultivarSelect', 'feSoilSelect', 'feMaintSelect', 'feFoliageSelect', 'feFeatureSelect', 'feZoneSelect', 'feCdcSelect', 'feHeightSelect'];
      let active = 0;
      for (const id of ids) {
        const el = $(id);
        if (el && el.value) active++;
      }
      moreBtn.textContent = active > 0 ? 'More Filters (' + active + ')' : 'More Filters';
    }
  }

  function applyFilters() {
    syncMoreFiltersUI();
    const q = normSearchText(state.query);
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const familyFilter = state.family.toLowerCase();
    const typeFilter = state.type.toLowerCase();
    const lightFilter = state.light.toLowerCase();
    const moistFilter = state.moisture.toLowerCase();
    const soilFilter = state.soil.toLowerCase();
    const maintFilter = state.maint.toLowerCase();
    const droughtFilter = state.drought.toLowerCase();
    const colorFilter = state.color.toLowerCase();
    const lifecycleFilter = state.lifecycle.toLowerCase();
    const growthFilter = state.growth.toLowerCase();
    const salinityFilter = state.salinity.toLowerCase();
    const drainageFilter = state.drainage.toLowerCase();
    const deerFilter = state.deer.toLowerCase();
    const propagationFilter = state.propagation.toLowerCase();
    const siteFilter = state.site.toLowerCase();
    const phFilter = state.ph.trim();
    function parsePhRange(str) {
      const s = String(str || '');
      const nums = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(n => n >= 3 && n <= 10);
      if (nums.length >= 2) return [Math.min(...nums), Math.max(...nums)];
      if (nums.length === 1) return [nums[0] - 0.5, nums[0] + 0.5];
      if (/very\s*acid|strongly\s*acid/i.test(s)) return [4.0, 5.5];
      if (/acid/i.test(s)) return [4.5, 6.5];
      if (/neutral/i.test(s)) return [6.5, 7.5];
      if (/alkalin|basic|calcareous/i.test(s)) return [7.2, 8.5];
      return null;
    }
    const phQueryRange = phFilter ? parsePhRange(phFilter) : null;
    const phFilterLow = phFilter.toLowerCase();
    const foliageFilter = state.foliage.toLowerCase();
    const featureFilter = state.feature.toLowerCase();
    const zoneFilter = state.zone;
    const originFilter = state.origin.toLowerCase();
    const cdcFilter = state.cdc.toLowerCase();
    const heightFilter = state.height;
    const letterFilter = state.letter.toUpperCase();
    const bloomArr = Array.from(state.bloomMonths);
    const favs = state.favOnly ? getFavorites() : null;

    const out = [];
    for (let i = 0; i < allPlants.length; i++) {
      const p = allPlants[i];
      if (state.scope === 'bc' && !p.isBCNative) continue;
      if (state.cultivar === 'hide' && p.isCultivar) continue;
      if (state.cultivar === 'only' && !p.isCultivar) continue;
      if (favs && !(favs.includes(p.slug) || favs.includes(p.latin) || favs.includes(p.common))) continue;
      if (letterFilter) {
        const targetField = state.alphaMode === 'latin' ? p.latin : p.common;
        if (firstLetter(targetField) !== letterFilter) continue;
      }
      if (familyFilter && !(p.family || '').toLowerCase().includes(familyFilter)) continue;
      if (typeFilter && !p.type.toLowerCase().includes(typeFilter)) continue;
      if (lightFilter && !p.light.toLowerCase().includes(lightFilter)) continue;
      if (moistFilter && !p.moisture.toLowerCase().includes(moistFilter)) continue;
      if (soilFilter && !p.soil.toLowerCase().includes(soilFilter)) continue;
      if (maintFilter && !p.maint.toLowerCase().includes(maintFilter)) continue;
      if (droughtFilter && !(p.drought || '').toLowerCase().includes(droughtFilter)) continue;
      if (colorFilter && !(p.flowerColor || '').toLowerCase().includes(colorFilter)) continue;
      if (lifecycleFilter && !(p.lifecycle || '').toLowerCase().includes(lifecycleFilter)) continue;
      if (growthFilter && !(p.growthRate || '').toLowerCase().includes(growthFilter)) continue;
      if (salinityFilter && !(p.salinity || '').toLowerCase().includes(salinityFilter)) continue;
      if (drainageFilter && !(p.drainage || '').toLowerCase().includes(drainageFilter)) continue;
      if (deerFilter) {
        const dv = (p.deer || '').toLowerCase();
        if (!dv) continue;
        if (deerFilter === 'no' || deerFilter === 'yes') {
          if (!new RegExp('\\b' + deerFilter + '\\b').test(dv)) continue;
        } else if (!dv.includes(deerFilter)) {
          continue;
        }
      }
      if (propagationFilter && !(p.propagation || '').toLowerCase().includes(propagationFilter)) continue;
      if (siteFilter && !(p.site || '').toLowerCase().includes(siteFilter)) continue;
      if (phFilter) {
        const pPh = (p.ph || '').trim();
        if (!pPh) continue;
        if (phQueryRange) {
          const pr = parsePhRange(pPh);
          if (pr) {
            if (pr[0] > phQueryRange[1] || pr[1] < phQueryRange[0]) continue;
          } else if (!pPh.toLowerCase().includes(phFilterLow)) {
            continue;
          }
        } else if (!pPh.toLowerCase().includes(phFilterLow)) {
          continue;
        }
      }
      if (foliageFilter && !p.features.toLowerCase().includes(foliageFilter)) continue;
      if (featureFilter && !p.features.toLowerCase().includes(featureFilter) && !p.searchText.includes(featureFilter)) continue;
      if (zoneFilter && !zoneMatches(p.zone, zoneFilter)) continue;
      if (originFilter) {
        const o = (p.originBC || '').toLowerCase();
        if (originFilter === 'native' && o !== 'native') continue;
        if (originFilter === 'introduced' && o !== 'introduced') continue;
      }
      if (cdcFilter && !(p.cdcStatus || '').toLowerCase().includes(cdcFilter)) continue;
      if (heightFilter) {
        const h = Number(p.maxH || 0);
        if (!h) continue;
        if (heightFilter === 'groundcover' && h >= 30) continue;
        if (heightFilter === 'low' && (h < 30 || h > 90)) continue;
        if (heightFilter === 'medium' && (h <= 90 || h > 180)) continue;
        if (heightFilter === 'tall' && h <= 180) continue;
      }
      if (bloomArr.length) {
        const bLow = (p.bloom || '').toLowerCase();
        let anyMonth = bLow.includes('year-round') || bLow.includes('year round');
        if (!anyMonth) {
          for (let m = 0; m < bloomArr.length; m++) {
            if (bLow.includes(bloomArr[m].toLowerCase())) {
              anyMonth = true;
              break;
            }
          }
        }
        if (!anyMonth) continue;
      }
      if (tokens.length) {
        let match = true;
        for (let t = 0; t < tokens.length; t++) {
          if (!p.searchText.includes(tokens[t])) {
            match = false;
            break;
          }
        }
        if (!match) continue;
      }
      out.push(p);
    }

    if (state.sort === 'common') {
      out.sort((a, b) => a.common.localeCompare(b.common));
    } else if (state.sort === 'latin') {
      out.sort((a, b) => a.latin.localeCompare(b.latin));
    } else if (state.sort === 'height-asc') {
      out.sort((a, b) => (a.maxH || 999999) - (b.maxH || 999999) || a.common.localeCompare(b.common));
    } else if (state.sort === 'height-desc') {
      out.sort((a, b) => (b.maxH || 0) - (a.maxH || 0) || a.common.localeCompare(b.common));
    } else if (q) {
      out.sort((a, b) => {
        const aC = a.common.toLowerCase();
        const bC = b.common.toLowerCase();
        const aL = a.latin.toLowerCase();
        const bL = b.latin.toLowerCase();
        const aScore = (aC === q || aL === q ? 100 : 0) + (aC.startsWith(q) || aL.startsWith(q) ? 50 : 0) + (a.hasSpeciesPage ? 30 : 0) + (a.cropRow ? 30 : 0);
        const bScore = (bC === q || bL === q ? 100 : 0) + (bC.startsWith(q) || bL.startsWith(q) ? 50 : 0) + (b.hasSpeciesPage ? 30 : 0) + (b.cropRow ? 30 : 0);
        if (bScore !== aScore) return bScore - aScore;
        return a.common.localeCompare(b.common);
      });
    } else if (letterFilter && state.alphaMode === 'latin') {
      out.sort((a, b) => a.latin.localeCompare(b.latin));
    } else if (letterFilter && state.alphaMode === 'common') {
      out.sort((a, b) => a.common.localeCompare(b.common));
    } else {
      out.sort((a, b) => {
        const aRich = (a.hasSpeciesPage ? 2 : 0) + (a.cropRow ? 1 : 0);
        const bRich = (b.hasSpeciesPage ? 2 : 0) + (b.cropRow ? 1 : 0);
        if (bRich !== aRich) return bRich - aRich;
        return a.common.localeCompare(b.common);
      });
    }

    filteredPlants = out;
    currentPage = 1;
    renderedCount = 0;
    if (els.totalBadge) {
      els.totalBadge.textContent = filteredPlants.length.toLocaleString() + (filteredPlants.length === 1 ? ' plant' : ' plants');
    }
    if (els.grid) els.grid.replaceChildren();
    renderActiveChips();
    renderNextBatch();
  }

  function renderPlantsPagination(total) {
    const pagEl = $('fePlantsPagination');
    if (!pagEl) return;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (total === 0 || totalPages <= 1) {
      pagEl.hidden = true;
      pagEl.innerHTML = '';
      return;
    }
    const pages = [];
    const add = (p) => {
      if (p >= 1 && p <= totalPages && !pages.includes(p)) pages.push(p);
    };
    add(1);
    add(currentPage - 1);
    add(currentPage);
    add(currentPage + 1);
    add(totalPages);
    pages.sort((a, b) => a - b);

    const start = (currentPage - 1) * PAGE_SIZE + 1;
    const end = Math.min(total, currentPage * PAGE_SIZE);
    let html = '<button type="button" class="fe-page-btn" data-page="' + (currentPage - 1) + '"' + (currentPage <= 1 ? ' disabled' : '') + ' aria-label="Previous page">&lsaquo; Prev</button>';
    for (let i = 0; i < pages.length; i++) {
      if (i > 0 && pages[i] - pages[i - 1] > 1) {
        html += '<span class="fe-page-ellipsis" aria-hidden="true">&hellip;</span>';
      }
      const p = pages[i];
      html += '<button type="button" class="fe-page-btn" data-page="' + p + '"' + (p === currentPage ? ' aria-current="page"' : '') + ' aria-label="Page ' + p + '">' + p + '</button>';
    }
    html += '<button type="button" class="fe-page-btn" data-page="' + (currentPage + 1) + '"' + (currentPage >= totalPages ? ' disabled' : '') + ' aria-label="Next page">Next &rsaquo;</button>';
    html += '<div class="fe-page-meta">Page ' + currentPage.toLocaleString() + ' of ' + totalPages.toLocaleString() + ' &middot; Showing ' + start.toLocaleString() + '&ndash;' + end.toLocaleString() + ' of ' + total.toLocaleString() + '</div>';
    pagEl.innerHTML = html;
    pagEl.hidden = false;
    pagEl.onclick = (e) => {
      const btn = e.target.closest('button[data-page]');
      if (!btn || btn.disabled) return;
      const target = Number.parseInt(btn.getAttribute('data-page') || '', 10);
      if (!Number.isFinite(target) || target === currentPage || target < 1 || target > totalPages) return;
      currentPage = target;
      renderNextBatch(true);
    };
  }

  function renderNextBatch(scrollToTop) {
    if (!els.grid) return;
    const total = filteredPlants.length;
    if (total === 0) {
      els.grid.innerHTML =
        '<div class="fe-empty">' +
          '<p>No plants matched your current search and filters.</p>' +
          '<button type="button" class="fe-btn-secondary" id="feClearEmptyBtn">Reset all filters</button>' +
        '</div>';
      const clearBtn = $('feClearEmptyBtn');
      if (clearBtn) clearBtn.addEventListener('click', resetFilters);
      if (els.loadMoreWrap) els.loadMoreWrap.hidden = true;
      const pagEl = $('fePlantsPagination');
      if (pagEl) pagEl.hidden = true;
      setStatus('0 plants found');
      return;
    }

    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const slice = filteredPlants.slice(startIdx, startIdx + PAGE_SIZE);
    els.grid.replaceChildren();
    const frag = document.createDocumentFragment();
    const pendingPhotoSlots = [];

    for (let i = 0; i < slice.length; i++) {
      const p = slice[i];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'fe-card fe-plant-card';
      card.setAttribute('data-slug', p.slug);

      const badges = [];
      if (p.isBCNative) badges.push('<span class="fe-badge fe-badge-bc">BC Native Plant</span>');
      if (p.type) {
        const shortType = p.type.split(';')[0].trim();
        if (shortType) badges.push('<span class="fe-badge fe-badge-type">' + esc(shortType) + '</span>');
      }
      if (p.light) {
        const shortLight = p.light.split(';')[0].trim();
        if (shortLight) badges.push('<span class="fe-badge fe-badge-light">' + esc(shortLight) + '</span>');
      }
      if (isFavorite(p)) {
        badges.push('<span class="fe-badge fe-badge-saved">Saved</span>');
      }

      const leafPlaceholder =
        '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/>' +
        '<path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>' +
        '</svg>';

      card.innerHTML =
        '<div class="fe-plant-thumb" data-latin="' + esc(p.latin || '') + '" data-alt="' + esc(p.common || p.latin || '') + '">' +
          '<div class="fe-taxa-thumb-ph">' + leafPlaceholder + '</div>' +
        '</div>' +
        '<div class="fe-plant-card-body">' +
          '<div class="fe-card-top">' +
            '<div class="fe-card-common">' + esc(p.common) + '</div>' +
            '<div class="fe-card-latin">' + esc(p.latin) + '</div>' +
            (p.family ? '<div class="fe-card-family">' + esc(p.family) + '</div>' : '') +
          '</div>' +
          '<div class="fe-card-badges">' + badges.join('') + '</div>' +
        '</div>';

      const slot = card.querySelector('.fe-plant-thumb');
      if (slot && p.latin) pendingPhotoSlots.push(slot);

      card.addEventListener('click', () => {
        openProfile(p, true);
      });
      frag.appendChild(card);
    }

    els.grid.appendChild(frag);
    for (let i = cardPhotoQueue.length - 1; i >= 0; i--) {
      if (!cardPhotoQueue[i].el || !cardPhotoQueue[i].el.isConnected) cardPhotoQueue.splice(i, 1);
    }
    if (pendingPhotoSlots.length) observePlantCardPhotos(pendingPhotoSlots);
    renderedCount = startIdx + slice.length;

    const startHuman = startIdx + 1;
    setStatus('Showing ' + startHuman.toLocaleString() + '–' + renderedCount.toLocaleString() + ' of ' + total.toLocaleString() + ' plants (Page ' + currentPage.toLocaleString() + ' of ' + totalPages.toLocaleString() + ')');

    if (els.loadMoreWrap) els.loadMoreWrap.hidden = true;
    renderPlantsPagination(total);
    if (scrollToTop && els.resultsMeta) {
      els.resultsMeta.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // === Lazy card photos (shared repo photo -> iNaturalist -> Wikipedia) ===
  const CARD_PHOTO_CACHE_KEY = 'wcpp_plant_card_photo_v1';
  const CARD_PHOTO_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const MAX_CARD_PHOTO_CACHE = 800;
  const MAX_CARD_PHOTO_CONCURRENT = 4;
  let cardPhotoCache = (() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(CARD_PHOTO_CACHE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch { return {}; }
  })();
  let cardPhotoSaveTimer = null;
  const cardPhotoPending = new Map();
  const cardPhotoQueue = [];
  let cardPhotoActive = 0;
  let cardPhotoObserver = null;

  function scheduleSaveCardPhotoCache() {
    if (cardPhotoSaveTimer) return;
    cardPhotoSaveTimer = setTimeout(() => {
      cardPhotoSaveTimer = null;
      try {
        const entries = Object.entries(cardPhotoCache);
        if (entries.length > MAX_CARD_PHOTO_CACHE) {
          entries.sort((a, b) => ((b[1] && b[1].t) || 0) - ((a[1] && a[1].t) || 0));
          cardPhotoCache = Object.fromEntries(entries.slice(0, MAX_CARD_PHOTO_CACHE));
        }
        localStorage.setItem(CARD_PHOTO_CACHE_KEY, JSON.stringify(cardPhotoCache));
      } catch {}
    }, 1200);
  }

  function cleanLatinForPhoto(raw) {
    return String(raw || '')
      .replace(/['‘’][^'‘’]+['‘’]/g, '')
      .replace(/\s+(subsp\.|ssp\.|var\.|f\.|cv\.)\s+.*$/i, '')
      .replace(/×/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getCachedCardPhoto(key) {
    const hit = cardPhotoCache[key];
    if (!hit || !hit.t) return undefined;
    if (Date.now() - hit.t > CARD_PHOTO_TTL_MS) {
      delete cardPhotoCache[key];
      return undefined;
    }
    return hit.u ? { url: hit.u, source: hit.s || 'iNaturalist' } : null;
  }

  function setCachedCardPhoto(key, info) {
    cardPhotoCache[key] = info
      ? { u: info.url, s: info.source || 'iNaturalist', t: Date.now() }
      : { u: '', t: Date.now() };
    scheduleSaveCardPhotoCache();
  }

  async function lookupPlantCardPhoto(rawLatin) {
    const clean = cleanLatinForPhoto(rawLatin);
    if (!clean) return null;
    const cached = getCachedCardPhoto(clean);
    if (cached !== undefined) return cached;
    if (cardPhotoPending.has(clean)) return cardPhotoPending.get(clean);

    const p = (async () => {
      // 1. Existing shared plant photo cache (if available)
      if (typeof window.resolveSharedPlantPhoto === 'function') {
        try {
          const shared = await window.resolveSharedPlantPhoto(rawLatin, '', '', '');
          if (shared && shared.url && /^https?:\/\//i.test(shared.url)) {
            const info = { url: shared.url, source: shared.source || 'Wikimedia' };
            setCachedCardPhoto(clean, info);
            return info;
          }
        } catch {}
      }

      // 2. iNaturalist taxa endpoint
      try {
        const res = await fetch('https://api.inaturalist.org/v1/taxa?q=' + encodeURIComponent(clean) + '&per_page=3');
        if (res.ok) {
          const data = await res.json();
          const results = (data && data.results) || [];
          const lower = clean.toLowerCase();
          const genus = lower.split(' ')[0];
          const match =
            results.find((r) => String(r.name || '').toLowerCase() === lower) ||
            results.find((r) => String(r.name || '').toLowerCase().startsWith(genus)) ||
            null;
          if (match && match.default_photo && match.default_photo.medium_url) {
            const info = { url: match.default_photo.medium_url, source: 'iNaturalist' };
            setCachedCardPhoto(clean, info);
            return info;
          }
        }
      } catch {}

      // 3. Wikipedia REST summary fallback
      try {
        const res = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(clean.replace(/\s+/g, '_')));
        if (res.ok) {
          const data = await res.json();
          if (data && data.type !== 'disambiguation' && data.thumbnail && data.thumbnail.source) {
            const info = { url: data.thumbnail.source, source: 'Wikipedia' };
            setCachedCardPhoto(clean, info);
            return info;
          }
        }
      } catch {}

      setCachedCardPhoto(clean, null);
      return null;
    })().finally(() => {
      cardPhotoPending.delete(clean);
    });

    cardPhotoPending.set(clean, p);
    return p;
  }

  function applyPlantCardPhoto(slot, info, altText) {
    const img = document.createElement('img');
    img.src = info.url;
    img.alt = altText || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('load', () => {
      if (!slot.isConnected) return;
      slot.classList.add('has-photo');
    });
    img.addEventListener('error', () => { img.remove(); });
    slot.innerHTML = '';
    slot.appendChild(img);
    if (info.source) {
      const credit = document.createElement('span');
      credit.className = 'fe-taxa-photo-credit';
      credit.textContent = info.source;
      slot.appendChild(credit);
    }
  }

  function pumpCardPhotoQueue() {
    while (cardPhotoActive < MAX_CARD_PHOTO_CONCURRENT && cardPhotoQueue.length > 0) {
      const item = cardPhotoQueue.shift();
      if (!item || !item.el.isConnected) continue;
      cardPhotoActive++;
      lookupPlantCardPhoto(item.latin)
        .then((info) => {
          if (info && info.url && item.el.isConnected) {
            applyPlantCardPhoto(item.el, info, item.alt);
          }
        })
        .finally(() => {
          cardPhotoActive--;
          pumpCardPhotoQueue();
        });
    }
  }

  function observePlantCardPhotos(slots) {
    if (!('IntersectionObserver' in window)) return;
    if (!cardPhotoObserver) {
      cardPhotoObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const slot = entry.target;
          cardPhotoObserver.unobserve(slot);
          const latin = slot.getAttribute('data-latin') || '';
          const alt = slot.getAttribute('data-alt') || latin;
          if (!latin) continue;
          const cached = getCachedCardPhoto(cleanLatinForPhoto(latin));
          if (cached !== undefined) {
            if (cached && cached.url) applyPlantCardPhoto(slot, cached, alt);
          } else {
            cardPhotoQueue.push({ el: slot, latin, alt });
            pumpCardPhotoQueue();
          }
        }
      }, { rootMargin: '180px 0px' });
    }
    for (const s of slots) {
      if (!s.classList.contains('has-photo')) cardPhotoObserver.observe(s);
    }
  }

  function resetFilters() {
    state = {
      query: '', scope: 'all', family: '', cultivar: '', type: '', light: '', moisture: '',
      soil: '', maint: '', drought: '', color: '', lifecycle: '', growth: '', salinity: '', drainage: '', deer: '', propagation: '', site: '', ph: '',
      foliage: '', feature: '', zone: '', origin: '',
      cdc: '', height: '', favOnly: false, bloomMonths: new Set(),
      letter: '', alphaMode: 'common', sort: 'relevance'
    };
    syncControlsFromState();
    syncUrlFromState(false);
    applyFilters();
  }

  function updateScopeUI() {
    if (els.scopeAllBtn) els.scopeAllBtn.setAttribute('aria-pressed', state.scope === 'all' ? 'true' : 'false');
    if (els.scopeBcBtn) els.scopeBcBtn.setAttribute('aria-pressed', state.scope === 'bc' ? 'true' : 'false');
  }

  function updateAlphaModeUI() {
    if (els.alphaCommonBtn) els.alphaCommonBtn.setAttribute('aria-pressed', state.alphaMode === 'common' ? 'true' : 'false');
    if (els.alphaLatinBtn) els.alphaLatinBtn.setAttribute('aria-pressed', state.alphaMode === 'latin' ? 'true' : 'false');
  }

  function updateAlphaUI() {
    if (!els.alphaBar) return;
    els.alphaBar.querySelectorAll('button[data-letter]').forEach(b => {
      b.setAttribute('aria-pressed', b.getAttribute('data-letter') === state.letter ? 'true' : 'false');
    });
  }

  function updateBloomUI() {
    if (!els.bloomBar) return;
    els.bloomBar.querySelectorAll('button[data-month]').forEach(b => {
      b.setAttribute('aria-pressed', state.bloomMonths.has(b.getAttribute('data-month')) ? 'true' : 'false');
    });
  }

  async function fetchFullDetails(plant) {
    let extra = null;
    const letter = firstLetter(plant.latin || plant.common);

    if (plant.src === 'sp' || plant.src === 'bc') {
      const shard = await loadShard('sp', letter);
      if (shard) {
        extra = shard[plant.slug] || null;
        if (!extra) {
          const target = normLatin(plant.latin);
          for (const k in shard) {
            if (normLatin(shard[k].Latin_Name || k.replace(/-/g, ' ')) === target) {
              extra = shard[k];
              break;
            }
          }
        }
      }
    } else if (plant.src === 'var') {
      const shard = await loadShard('var', letter);
      if (shard && shard.d) {
        let rec = shard.d[plant.slug] || shard.d[makeSlug(plant.latin)] || null;
        if (rec) {
          const parent = (rec._p && shard._p && shard._p[rec._p]) ? shard._p[rec._p] : {};
          extra = Object.assign({}, parent, rec);
        }
      }
    }

    let crop = null;
    if (plant.cropRow && cropColumns.length) {
      crop = {};
      for (let i = 0; i < cropColumns.length; i++) {
        const colName = String(cropColumns[i] || '').trim();
        if (colName && isPopulated(plant.cropRow[i])) {
          crop[colName] = String(plant.cropRow[i]).trim();
        }
      }
    }

    return { native: plant.nativeRec || null, extra, crop };
  }

  function resolvePlantBySlug(slug) {
    if (!slug) return null;
    const direct = plantBySlug.get(slug) || plantBySlug.get(makeSlug(slug));
    if (direct) return { plant: direct, redirected: false };
    const aliased = slugAliases[slug] || slugAliases[makeSlug(slug)];
    if (aliased) {
      const target = plantBySlug.get(aliased) || plantBySlug.get(makeSlug(aliased));
      if (target) return { plant: target, redirected: true };
    }
    return null;
  }

  function openProfileBySlug(slug, pushHistory) {
    const res = resolvePlantBySlug(slug);
    if (!res) return;
    if (res.redirected && !pushHistory) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('plant', res.plant.slug);
        window.history.replaceState({ slug: res.plant.slug }, '', url.toString());
      } catch {}
    }
    openProfile(res.plant, pushHistory);
  }

  async function openProfile(plant, pushHistory) {
    const mySeq = ++profileRequestSeq;
    if (pushHistory) {
      const url = new URL(window.location.href);
      url.searchParams.set('plant', plant.slug);
      window.history.pushState({ slug: plant.slug }, '', url.toString());
    }

    if (els.browseView) els.browseView.hidden = true;
    document.title = (plant.common || plant.latin || 'Plant Profile') + (plant.latin && plant.latin !== plant.common ? ' (' + plant.latin + ')' : '') + ' | Flora Explorer — West Coast Plant Project';
    if (els.profileView) {
      els.profileView.hidden = false;
      els.profileView.innerHTML =
        '<div class="fe-profile-loading" style="min-height:55vh;">' +
          '<button type="button" class="fe-back-btn" id="feLoadingBackBtn">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>' +
            '<span>Back to Flora Explorer</span>' +
          '</button>' +
          '<p>Loading full botanical profile for <strong>' + esc(plant.common) + '</strong>…</p>' +
        '</div>';
      const lb = $('feLoadingBackBtn');
      if (lb) lb.addEventListener('click', closeProfile);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });

    await ensureDetailDatasets(plant);
    if (mySeq !== profileRequestSeq) return;
    const [details, wiki] = await Promise.all([
      fetchFullDetails(plant),
      fetchWikiSummary(plant.latin)
    ]);
    if (mySeq !== profileRequestSeq) return;
    renderProfile(plant, details, wiki);
  }

  function cleanupProfileObserver() {
    if (window._feProfileObserver && typeof window._feProfileObserver.disconnect === 'function') {
      try { window._feProfileObserver.disconnect(); } catch (e) {}
      window._feProfileObserver = null;
    }
  }

  function closeProfile() {
    ++profileRequestSeq;
    cleanupProfileObserver();
    document.title = 'Flora Explorer | West Coast Plant Project';
    const url = new URL(window.location.href);
    url.searchParams.delete('plant');
    window.history.pushState({}, '', url.toString());
    if (els.profileView) {
      els.profileView.hidden = true;
      els.profileView.replaceChildren();
    }
    activeProfileCtx = null;
    if (els.browseView) els.browseView.hidden = false;
  }

  function pickFirst() {
    for (let i = 0; i < arguments.length; i++) {
      if (isPopulated(arguments[i])) return String(arguments[i]).trim();
    }
    return '';
  }

  function joinUnique(vals, sep) {
    const seen = new Set();
    const out = [];
    for (const v of vals) {
      if (!isPopulated(v)) continue;
      const s = String(v).trim();
      const key = s.toLowerCase();
      if (!seen.has(key)) { seen.add(key); out.push(s); }
    }
    return out.join(sep || ' · ');
  }

  function formatSemicolonList(raw) {
    if (!isPopulated(raw)) return '';
    const seen = new Set();
    const out = [];
    String(raw).split(/\s*;\s*/).forEach(part => {
      const s = part.trim().replace(/^[•·\-–—]+\s*/, '').replace(/\s+/g, ' ');
      if (!s) return;
      const k = s.toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push(s); }
    });
    return out.join(', ');
  }

  function formatBloomDisplay(raw) {
    if (!isPopulated(raw)) return '';
    const s = String(raw).trim();
    const monthHits = new Set();
    const re = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/gi;
    let m;
    while ((m = re.exec(s)) !== null) {
      const idx = MONTHS.findIndex(mm => mm.toLowerCase() === m[1].toLowerCase());
      if (idx >= 0) monthHits.add(idx);
    }
    if (monthHits.size === 12) return 'Year-round';
    // Only collapse to month ranges when the string is purely a month list (no extra prose like "Late spring")
    const stripped = s.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/gi, '').replace(/[;,.\-–—\s/]+/g, '');
    if (monthHits.size > 0 && stripped.length === 0) {
      const sorted = Array.from(monthHits).sort((a, b) => a - b);
      const runs = [];
      let start = sorted[0], prev = sorted[0];
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] === prev + 1) {
          prev = sorted[i];
        } else {
          runs.push([start, prev]);
          start = prev = sorted[i];
        }
      }
      runs.push([start, prev]);
      // Merge Dec->Jan wraparound if present (e.g. Nov-Feb)
      if (runs.length > 1 && runs[0][0] === 0 && runs[runs.length - 1][1] === 11) {
        const last = runs.pop();
        runs[0] = [last[0], runs[0][1]];
      }
      return runs.map(([a, b]) => (a === b ? MONTHS[a] : MONTHS[a] + '–' + MONTHS[b])).join(', ');
    }
    return formatSemicolonList(s);
  }

  function dedupeSentences(raw) {
    if (!isPopulated(raw)) return '';
    const chunks = String(raw).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/);
    const seen = new Set();
    const out = [];
    for (const ch of chunks) {
      const t = ch.trim();
      if (!t) continue;
      const norm = t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!norm) continue;
      let dup = false;
      for (const prev of seen) {
        if (prev === norm || (norm.length > 30 && (prev.includes(norm) || norm.includes(prev)))) {
          dup = true;
          break;
        }
      }
      if (!dup) {
        seen.add(norm);
        out.push(t);
      }
    }
    return out.join(' ');
  }

  function isCleanChipText(tok) {
    if (!tok) return false;
    if (tok.length > 52) return false;
    if (/^[a-z]/.test(tok)) return false;
    if (/\b(is maintained|are the|limiting factors|between winter|in \d+\/\d+|without |this stand|situated at|tree species which|the study area)\b/i.test(tok)) return false;
    if (/^["'“]/.test(tok)) return false;
    const opens = (tok.match(/\(/g) || []).length;
    const closes = (tok.match(/\)/g) || []).length;
    if (opens !== closes) return false;
    return true;
  }

  function linkifyText(str) {
    return esc(str).replace(/(https?:\/\/[^\s<,;]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1 &nearr;</a>');
  }

  function getPlantNote(slug) {
    try { return localStorage.getItem('wcpp_fe_note_' + slug) || ''; } catch { return ''; }
  }

  function setPlantNote(slug, text) {
    try {
      if (text.trim()) localStorage.setItem('wcpp_fe_note_' + slug, text);
      else localStorage.removeItem('wcpp_fe_note_' + slug);
    } catch {}
  }

  function renderProfile(plant, details, wiki) {
    if (!els.profileView) return;
    activeProfileCtx = { plant, details, wiki };
    const { native, extra, crop } = details || {};
    const patch = getFloraPatch(plant.slug);
    const hasPatch = Object.keys(patch).length > 0;
    const n = Object.assign({}, native || {}, patch);
    const x = extra || {};
    const c = crop || {};

    const common = pickFirst(n.Common_Name_Primary, x.Common_Name_Primary, c['Common Name'], plant.common);
    const latin = pickFirst(n.Latin_Name, c['Latin Name'], plant.latin);
    const genus = (latin || '').split(/\s+/)[0] || '';
    const family = pickFirst(n.Family, x.Family, c['Family'], plant.family);
    const authority = pickFirst(n.Taxonomic_Authority);
    const pronunciation = pickFirst(n.Pronunciation);
    const synonyms = pickFirst(n.Synonyms_Basionyms);
    const cultivar = pickFirst(x.Cultivar, x.Subspecies_Variety);
    const altNames = formatSemicolonList(joinUnique([n.Common_Names_Alt, x.Common_Names_Alt], '; '));

    const light = pickFirst(n.Light_Tags, x.Light_Tags, c['Light'], plant.light);
    const moisture = pickFirst(n.Moisture_Tags, x.Moisture_Tags, c['Water Needs'], plant.moisture);
    const plantType = pickFirst(n.Plant_Type_Tags, x.Plant_Type_Tags, plant.type);
    const hardiness = pickFirst(n.Canadian_Hardiness_Zone, x.Canadian_Hardiness_Zone, c['Hardiness Zone (Canada)'], plant.zone);
    function normalizeRangeDisplay(raw) {
      const s = String(raw || '').trim();
      if (!s) return '';
      return s.replace(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)/g, (m, a, b) => {
        const na = parseFloat(a);
        const nb = parseFloat(b);
        return (!isNaN(na) && !isNaN(nb) && na > nb) ? (b + '–' + a) : (a + '–' + b);
      });
    }

    function formatCmValue(cm) {
      const num = Number(cm);
      if (!num || isNaN(num) || num <= 0) return '';
      if (num >= 200) return (num / 100).toFixed(num % 100 === 0 ? 0 : 1) + ' m';
      return Math.round(num) + ' cm';
    }

    const height = normalizeRangeDisplay(pickFirst(
      n.Height_Display, x.Height_Display, c['Height'],
      (n.Height_Min_cm || n.Height_Max_cm) ? [n.Height_Min_cm, n.Height_Max_cm].filter(isPopulated).join('–') + ' cm' : '',
      plant.heightCm ? formatCmValue(plant.heightCm) : ''
    ));
    const spread = normalizeRangeDisplay(pickFirst(
      n.Spread_Display, x.Supplemental_Spread, c['Spread'],
      (n.Spread_Min_cm || n.Spread_Max_cm) ? [n.Spread_Min_cm, n.Spread_Max_cm].filter(isPopulated).join('–') + ' cm' : '',
      plant.spreadCm ? formatCmValue(plant.spreadCm) : ''
    ));
    const bloom = pickFirst(n.Bloom_Months, x.Bloom_Months, c['Flower Bloom Time'], plant.bloom);
    const flowerColour = pickFirst(n.Flower_Colour_Tags, x.Flower_Colour_Tags, c['Flower Colour (Corolla)']);
    const lifecycle = pickFirst(n.Lifecycle, c['Lifecycle']);
    const safety = pickFirst(n.Pet_Child_Livestock_Safety, x.Pet_Child_Livestock_Safety, c['Toxicity & Pet Safety']);
    const edibility = pickFirst(n.Edibility_Status);
    const deerRes = pickFirst(n.Deer_Resistant, x.Deer_Resistant, c['Deer Resistance']);
    const cdcStatus = pickFirst(n.BC_CDC_Status, plant.cdcStatus);
    const soilQuick = pickFirst(n.Soil_Texture_Tags, x.Soil_Texture_Tags, c['Suitable Soil'], plant.soil);
    const phQuick = pickFirst(n.pH_Range, x.pH_Range, c['pH']);
    const maintQuick = pickFirst(n.Maintenance_Level, x.Maintenance_Level, c['Maintenance'], x.Supplemental_Ease_of_care, plant.maint);

    const curatedSummary = pickFirst(n.Summary_Public, x.Summary_Public, c['General Information']);
    const wikiSummaryText = wiki && wiki.extract ? String(wiki.extract).replace(/\.(Description|Taxonomy|Distribution|Ecology)\s*$/i, '.') : '';
    const leadSummary = curatedSummary || wikiSummaryText;
    const leadIsWiki = !curatedSummary && !!wikiSummaryText;

    const salishPrimary = [
      { key: 'Hulquminum_Primary', label: "Hul'q'umi'num'", val: n.Hulquminum_Primary },
      { key: 'Halqemeylem_Primary', label: "Halq'eméylem", val: n.Halqemeylem_Primary },
      { key: 'SENCOTEN_Primary', label: 'SENĆOŦEN', val: n.SENCOTEN_Primary },
      { key: 'Hulquminum_Downriver_Primary', label: 'Downriver', val: n.Hulquminum_Downriver_Primary }
    ].filter(s => isPopulated(s.val));

    const salishExtra = [
      { key: 'Salishan_Alternates_Dialects', label: 'Alternates & Dialects', val: n.Salishan_Alternates_Dialects },
      { key: 'Indigenous_Part_Morphemes', label: 'Part Morphemes', val: n.Indigenous_Part_Morphemes },
      { key: 'Other_First_Nations_Names', label: 'Other First Nations', val: n.Other_First_Nations_Names },
      { key: 'Salishan_Linguistic_Notes', label: 'Linguistic Notes', val: n.Salishan_Linguistic_Notes }
    ].filter(s => isPopulated(s.val));

    // Real botanical photo (dataset or Wikimedia Commons via Wikipedia REST API)
    const photoUrl = pickFirst(n.Image_URL, n.Photo_URL, x.Image_URL, wiki && wiki.thumb);
    const photoCreditLabel = (wiki && wiki.photoSource) ? wiki.photoSource : 'Wikimedia / Wikipedia';
    const photoCredit = (!n.Image_URL && !n.Photo_URL && !x.Image_URL && wiki && wiki.thumb)
      ? (wiki.pageUrl
          ? '<a class="fe-photo-credit" href="' + esc(wiki.pageUrl) + '" target="_blank" rel="noopener noreferrer">Photo: ' + esc(photoCreditLabel) + ' &nearr;</a>'
          : '<span class="fe-photo-credit">Photo: ' + esc(photoCreditLabel) + '</span>')
      : '';

    const ICON = {
      sun: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>',
      water: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>',
      zone: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"></path></svg>',
      size: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M21 3L3 21M21 3h-6M21 3v6M3 21h6M3 21v-6"></path></svg>',
      leaf: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"></path></svg>',
      flower: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M12 2a3 3 0 0 1 3 3c0 1.66-3 4-3 4s-3-2.34-3-4a3 3 0 0 1 3-3zm0 20a3 3 0 0 1-3-3c0-1.66 3-4 3-4s3 2.34 3 4a3 3 0 0 1-3 3zM2 12a3 3 0 0 1 3-3c1.66 0 4 3 4 3s-2.34 3-4 3a3 3 0 0 1-3-3zm20 0a3 3 0 0 1-3 3c-1.66 0-4-3-4-3s2.34-3 4-3a3 3 0 0 1 3 3z"></path></svg>',
      soil: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M2 20h20M4 16h16M7 12h10M10 8h4"></path></svg>',
      shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
      garden: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22v-7"></path><path d="M7 15c-2.5 0-4.5-2-4.5-4.5S4.5 6 7 6c.4 0 .8.05 1.2.15A5 5 0 0 1 17 8a4 4 0 0 1 1 7.87"></path><path d="M8 22h8"></path></svg>',
      star: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>'
    };

    function renderSpecTokens(rawVal, filterKey) {
      const parts = splitTokens(rawVal);
      if (!parts.length) return esc(rawVal);
      return '<div class="fe-spec-tokens">' + parts.map(tok => {
        const clean = filterKey === 'zone' ? normalizeZoneParam(tok) : tok.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
        if (!clean) return '<span>' + esc(tok) + '</span>';
        return '<button type="button" class="fe-spec-token" data-filter-key="' + esc(filterKey) + '" data-filter-val="' + esc(clean) + '" title="Filter Flora Explorer by ' + esc(tok) + '">' + esc(tok) + '</button>';
      }).join('') + '</div>';
    }

    function renderZoneSpec(rawVal) {
      if (!isPopulated(rawVal)) return '';
      const s = String(rawVal).trim();
      // Split e.g. "Zone 3: (-40 to -34 °C)" or "Zone 4a–8b (Coastal to Submontane)"
      const m = s.match(/^(.*?)\s*:?\s*\(([^)]+)\)\s*$/);
      if (m && m[1].trim()) {
        const mainPart = m[1].trim().replace(/:$/, '').trim();
        const subPart = m[2].trim().replace(/(\d)\s*°C/g, '$1\u00A0°C');
        const zoneParam = normalizeZoneParam(mainPart);
        const btn = zoneParam
          ? '<div class="fe-spec-tokens"><button type="button" class="fe-spec-token" data-filter-key="zone" data-filter-val="' + esc(zoneParam) + '" title="Filter Flora Explorer by ' + esc(mainPart) + '">' + esc(mainPart) + '</button></div>'
          : '<span class="fe-spec-val">' + esc(mainPart) + '</span>';
        return btn + '<span class="fe-spec-sub">' + esc(subPart) + '</span>';
      }
      return renderSpecTokens(s, 'zone');
    }

    const bloomFormatted = formatBloomDisplay(bloom);
    const flowerColourFormatted = formatSemicolonList(flowerColour);
    const phFormatted = formatSemicolonList(phQuick);

    function getFlowerColourStyle(colour) {
      const c = String(colour || '').toLowerCase();
      if (/yellow|gold|lemon|chartreuse/.test(c)) return 'background:#fef9c3;border-color:#fde047;color:#713f12;';
      if (/orange|apricot|peach|salmon|coral/.test(c)) return 'background:#ffedd5;border-color:#fdba74;color:#7c2d12;';
      if (/red|crimson|scarlet|burgundy|maroon/.test(c)) return 'background:#fee2e2;border-color:#fca5a5;color:#7f1d1d;';
      if (/pink|rose|magenta|fuchsia/.test(c)) return 'background:#fce7f3;border-color:#f9a8d4;color:#831843;';
      if (/purple|violet|lavender|lilac|mauve|indigo/.test(c)) return 'background:#f3e8ff;border-color:#d8b4fe;color:#581c87;';
      if (/blue|azure|cerulean|sky/.test(c)) return 'background:#e0f2fe;border-color:#7dd3fc;color:#0c4a6e;';
      if (/green|lime/.test(c)) return 'background:#dcfce7;border-color:#86efac;color:#14532d;';
      if (/white|cream|ivory|silver/.test(c)) return 'background:#ffffff;border-color:#cbd5e1;color:#334155;';
      if (/brown|bronze|copper|tan/.test(c)) return 'background:#fef3c7;border-color:#d97706;color:#78350f;';
      return '';
    }

    function renderBloomSpec(rawBloom, rawColour) {
      const rows = [];
      if (isPopulated(rawBloom)) {
        const bLow = String(rawBloom).toLowerCase();
        const matchedMonths = MONTHS.filter(m => bLow.includes(m.toLowerCase()));
        if (matchedMonths.length) {
          const monthBtns = matchedMonths.slice(0, 6).map(m =>
            '<button type="button" class="fe-spec-token" data-filter-key="bloom" data-filter-val="' + esc(m) + '" title="Filter Flora Explorer to ' + esc(m) + ' bloomers">' + esc(m) + '</button>'
          );
          if (matchedMonths.length > 6) {
            monthBtns.push('<span class="fe-spec-sub">+' + (matchedMonths.length - 6) + '</span>');
          }
          rows.push('<div class="fe-spec-subrow"><span class="fe-spec-sublabel">Bloom</span><div class="fe-spec-tokens">' + monthBtns.join('') + '</div></div>');
        } else if (isPopulated(bloomFormatted)) {
          rows.push('<div class="fe-spec-subrow"><span class="fe-spec-sublabel">Bloom</span><span class="fe-spec-val">' + esc(bloomFormatted) + '</span></div>');
        }
      }
      if (isPopulated(rawColour)) {
        const colours = String(rawColour).split(/[;,·/]+/).map(s => s.trim()).filter(Boolean).slice(0, 5);
        const colBtns = colours.filter(col => col.length <= 28).map(col => {
          const st = getFlowerColourStyle(col);
          return '<button type="button" class="fe-spec-token fe-colour-token" ' + (st ? 'style="' + st + '" ' : '') + 'data-filter-key="color" data-filter-val="' + esc(col) + '" title="Filter Flora Explorer to ' + esc(col) + ' flowers">' + esc(col) + '</button>';
        });
        if (colBtns.length) {
          rows.push('<div class="fe-spec-subrow"><span class="fe-spec-sublabel">Flower Colour</span><div class="fe-spec-tokens">' + colBtns.join('') + '</div></div>');
        }
      }
      return rows.length ? '<div class="fe-bloom-spec-stack">' + rows.join('') + '</div>' : '';
    }

    function renderPlantTypeSpec(rawType, rawLifecycle) {
      const blocks = [];
      if (isPopulated(rawType)) blocks.push(renderSpecTokens(rawType, 'habit'));
      if (isPopulated(rawLifecycle)) {
        const lcParts = String(rawLifecycle).split(/[;,·/]+/).map(s => s.trim()).filter(Boolean).slice(0, 3);
        if (lcParts.length) {
          blocks.push('<div class="fe-spec-tokens">' + lcParts.map(lc =>
            '<button type="button" class="fe-spec-token fe-spec-token-muted" data-filter-key="lifecycle" data-filter-val="' + esc(lc) + '" title="Filter Flora Explorer to ' + esc(lc) + ' plants">' + esc(lc) + '</button>'
          ).join('') + '</div>');
        }
      }
      return blocks.join('');
    }

    function describePhRange(rawPh) {
      const s = String(rawPh || '');
      const nums = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(n => n >= 3 && n <= 10);
      if (!nums.length) return '';
      const lo = Math.min(...nums);
      const hi = Math.max(...nums);
      const band = (v) => v < 5.5 ? 'Strongly acidic' : v < 6.5 ? 'Acidic' : v <= 7.3 ? 'Neutral' : 'Alkaline';
      const bLo = band(lo);
      const bHi = band(hi);
      return bLo === bHi ? bLo : bLo + '–' + bHi;
    }

    const drainageQuick = pickFirst(n.Soil_Drainage, x.Supplemental_Soil_Drainage, c['Drainage'], plant.drainage);

    const soilSubEdit = (key, label, val) =>
      '<button type="button" class="fe-inline-edit-btn fe-inline-edit-sm curator-only" data-edit-key="' + esc(key) + '" data-edit-label="' + esc(label) + '" data-edit-val="' + esc(val || '') + '" title="Edit ' + esc(label) + '" aria-label="Edit ' + esc(label) + '"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg></button>';
    function renderSoilSpec(rawSoil, rawDrainage, rawPh) {
      const rows = [];
      if (isPopulated(rawSoil)) {
        rows.push('<div class="fe-spec-subrow"><span class="fe-spec-sublabel">Texture ' + soilSubEdit('Soil_Texture_Tags', 'Soil Texture', rawSoil) + '</span>' + renderSpecTokens(rawSoil, 'soil') + '</div>');
      }
      if (isPopulated(rawDrainage)) {
        rows.push('<div class="fe-spec-subrow"><span class="fe-spec-sublabel">Drainage ' + soilSubEdit('Soil_Drainage', 'Soil Drainage', rawDrainage) + '</span>' + renderSpecTokens(rawDrainage, 'drainage') + '</div>');
      }
      if (isPopulated(rawPh)) {
        const phDesc = describePhRange(rawPh);
        const phNums = (String(rawPh).match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(v => v >= 3 && v <= 10);
        let phBarHtml = '';
        if (phNums.length) {
          const lo = Math.max(4, Math.min(9, Math.min(...phNums)));
          const hi = Math.max(4, Math.min(9, Math.max(...phNums)));
          const leftPct = ((lo - 4) / 5) * 100;
          const widthPct = Math.max(6, ((hi - lo) / 5) * 100);
          phBarHtml =
            '<div class="fe-ph-meter" aria-label="Soil pH range ' + esc(rawPh) + ' on a 4.0 to 9.0 scale">' +
              '<div class="fe-ph-track-wrap">' +
                '<div class="fe-ph-track"></div>' +
                '<div class="fe-ph-range" style="left:' + leftPct.toFixed(1) + '%;width:' + Math.min(100 - leftPct, widthPct).toFixed(1) + '%;" title="pH ' + esc(rawPh) + '"></div>' +
              '</div>' +
              '<div class="fe-ph-scale"><span>4.0 Acidic</span><span>7.0 Neutral</span><span>9.0 Alkaline</span></div>' +
            '</div>';
        }
        rows.push(
          '<div class="fe-spec-subrow"><span class="fe-spec-sublabel">Soil pH ' + soilSubEdit('pH_Range', 'Soil pH', phQuick) + '</span>' +
            (phNums.length
              ? '<div class="fe-spec-tokens">' +
                  '<button type="button" class="fe-spec-token fe-spec-token-muted" data-filter-key="ph" data-filter-val="' + esc(String(rawPh).replace(/^\s*pH\s*:?\s*/i, '')) + '" title="Filter Flora Explorer to plants whose pH range overlaps ' + esc(String(rawPh).replace(/^\s*pH\s*:?\s*/i, '')) + '">pH ' + esc(String(rawPh).replace(/^\s*pH\s*:?\s*/i, '')) + (phDesc ? ' · ' + esc(phDesc) : '') + '</button>' +
                '</div>'
              : renderSpecTokens(String(rawPh).replace(/^\s*pH\s*:?\s*/i, '').replace(/\s*,\s*/g, '; '), 'ph')) +
            phBarHtml +
          '</div>'
        );
      }
      return rows.length ? '<div class="fe-bloom-spec-stack">' + rows.join('') + '</div>' : '';
    }

    function renderSizeSpec(hStr, wStr, hCm) {
      const lines = [];
      if (isPopulated(hStr)) lines.push('<div class="fe-size-line"><span class="fe-size-k">Height</span><span class="fe-size-v">' + esc(hStr) + '</span></div>');
      if (isPopulated(wStr)) lines.push('<div class="fe-size-line"><span class="fe-size-k">Spread</span><span class="fe-size-v">' + esc(wStr) + '</span></div>');
      const numH = Number(hCm) || 0;
      let tier = null;
      if (numH > 0) {
        if (numH < 30) tier = { val: 'groundcover', label: 'Groundcover (<30 cm)' };
        else if (numH <= 90) tier = { val: 'low', label: 'Low (30–90 cm)' };
        else if (numH <= 180) tier = { val: 'medium', label: 'Medium (90–180 cm)' };
        else tier = { val: 'tall', label: 'Tall (>180 cm)' };
      }
      const tierBtn = tier
        ? '<div class="fe-spec-tokens" style="margin-top:4px;"><button type="button" class="fe-spec-token" data-filter-key="height" data-filter-val="' + tier.val + '" title="Filter Flora Explorer to ' + tier.label + ' height plants">' + tier.label + '</button></div>'
        : '';
      return '<div class="fe-size-spec">' + lines.join('') + tierBtn + '</div>';
    }

    const specs = [
      { key: 'Light_Tags', editVal: light, label: 'Sun / Light', val: light, html: isPopulated(light) ? renderSpecTokens(light, 'sun') : '', icon: ICON.sun },
      { key: 'Moisture_Tags', editVal: moisture, label: 'Moisture / Water', val: moisture, html: isPopulated(moisture) ? renderSpecTokens(moisture, 'water') : '', icon: ICON.water },
      { key: 'Canadian_Hardiness_Zone', editVal: hardiness, label: 'Hardiness Zone', val: hardiness, html: isPopulated(hardiness) ? renderZoneSpec(hardiness) : '', icon: ICON.zone },
      { key: 'Height_Display', editVal: height, label: 'Mature Size', val: joinUnique([height ? 'H: ' + height : '', spread ? 'W: ' + spread : ''], ' · '), html: (isPopulated(height) || isPopulated(spread)) ? renderSizeSpec(height, spread, plant.heightCm || n.Height_Max_cm) : '', icon: ICON.size },
      { key: 'Plant_Type_Tags', editVal: plantType, label: 'Plant Type', val: joinUnique([plantType, lifecycle], ' · '), html: (isPopulated(plantType) || isPopulated(lifecycle)) ? renderPlantTypeSpec(plantType, lifecycle) : '', icon: ICON.leaf },
      { key: 'Soil_Texture_Tags', editVal: soilQuick, label: 'Soil & pH', val: joinUnique([soilQuick, drainageQuick, phFormatted ? 'pH ' + phFormatted : ''], ' · '), html: (isPopulated(soilQuick) || isPopulated(drainageQuick) || isPopulated(phFormatted)) ? renderSoilSpec(soilQuick, drainageQuick, phFormatted) : '', icon: ICON.soil },
      { key: 'Maintenance_Level', editVal: maintQuick, label: 'Maintenance', val: maintQuick || (deerRes ? 'Deer: ' + deerRes : ''), html: isPopulated(maintQuick) ? renderSpecTokens(maintQuick, 'maint') : '', icon: ICON.shield }
    ].filter(s => isPopulated(s.val));

    // Visual 12-month bloom & season calendar (active months are clickable filter tokens)
    let calendarHtml = '';
    let flowerColourRowHtml = '';
    if (isPopulated(flowerColour)) {
      const colours = String(flowerColour).split(/[;,·/]+/).map(s => s.trim()).filter(Boolean).slice(0, 6);
      const colBtns = colours.filter(col => col.length <= 28).map(col => {
        const st = getFlowerColourStyle(col);
        return '<button type="button" class="fe-spec-token fe-colour-token" ' + (st ? 'style="' + st + '" ' : '') + 'data-filter-key="color" data-filter-val="' + esc(col) + '" title="Filter Flora Explorer to ' + esc(col) + ' flowers">' + esc(col) + '</button>';
      });
      if (colBtns.length) {
        flowerColourRowHtml =
          '<div class="fe-calendar-colours" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--fe-border);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<span class="fe-spec-sublabel" style="margin:0;">Flower Colour</span>' +
              '<div class="fe-spec-tokens">' + colBtns.join('') + '</div>' +
            '</div>' +
            '<button type="button" class="fe-inline-edit-btn fe-inline-edit-sm curator-only" data-edit-key="Flower_Colour_Tags" data-edit-label="Flower Colour" data-edit-val="' + esc(flowerColour || '') + '" title="Edit Flower Colour"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg></button>' +
          '</div>';
      }
    }
    const hasCalMeta = isPopulated(c['Sowing Time']) || isPopulated(c['Planting Time']) || isPopulated(c['Fruit Harvest Time']) || isPopulated(x.Season_of_Interest) || isPopulated(c['Season of Interest']);
    if (isPopulated(bloom) || flowerColourRowHtml || hasCalMeta) {
      const bLow = (bloom || '').toLowerCase();
      const isAllYear = bLow.includes('year-round') || bLow.includes('year round');
      const getBloomTintHex = (col) => {
        const s = String(col || '').toLowerCase();
        if (s.includes('white') || s.includes('ivory')) return '#f8f6ee';
        if (s.includes('cream')) return '#f9f3db';
        if (s.includes('gold')) return '#fde38a';
        if (s.includes('yellow')) return '#fef0a6';
        if (s.includes('orange') || s.includes('apricot') || s.includes('coral')) return '#fed7aa';
        if (s.includes('scarlet') || s.includes('crimson') || s.includes('red')) return '#fecaca';
        if (s.includes('magenta') || s.includes('fuchsia')) return '#f5c2e7';
        if (s.includes('pink') || s.includes('rose')) return '#fbcfe8';
        if (s.includes('lavender') || s.includes('lilac')) return '#e9e2ff';
        if (s.includes('purple') || s.includes('violet') || s.includes('mauve')) return '#e4d4fa';
        if (s.includes('blue')) return '#cfe4fb';
        if (s.includes('brown') || s.includes('bronze')) return '#e6d5c3';
        if (s.includes('green')) return '#d2ead8';
        return '#d8f1df';
      };
      const persistLow = (joinUnique([n.Foliage_Persistence, x.Foliage_Persistence], ' ') || '').toLowerCase();
      const isEvergreen = persistLow.includes('evergreen') && !persistLow.includes('deciduous');
      const foliageColLow = (joinUnique([n.Foliage_Colour, x.Foliage_Colour, c['Foliage Colour']], ' ') || '').toLowerCase();
      const foliageBg = foliageColLow.includes('blue') || foliageColLow.includes('glaucous') || foliageColLow.includes('silver')
        ? '#d3eae8'
        : (foliageColLow.includes('purple') || foliageColLow.includes('bronze') || foliageColLow.includes('burgundy'))
          ? '#e4d7e2'
          : (foliageColLow.includes('yellow') || foliageColLow.includes('chartreuse') || foliageColLow.includes('gold'))
            ? '#e4f0c7'
            : (isEvergreen ? '#cde6d4' : '#dcf0e0');
      const parsedFlowerCols = isPopulated(flowerColour)
        ? String(flowerColour).split(/[;,·/]+/).map(s => s.trim()).filter(s => s && s.length <= 28).slice(0, 3)
        : [];
      const flowerHexes = parsedFlowerCols.length ? parsedFlowerCols.map(getBloomTintHex) : ['#c7ebd2'];
      const buildFlowerHalfStops = (hexes, startPct) => {
        const span = 100 - startPct;
        const step = span / hexes.length;
        return hexes.map((hex, i) => {
          const a = (startPct + i * step).toFixed(1) + '%';
          const b = (startPct + (i + 1) * step).toFixed(1) + '%';
          return hex + ' ' + a + ' ' + b;
        }).join(', ');
      };
      const bloomGrad = 'linear-gradient(135deg, ' + foliageBg + ' 0% 48%, ' + buildFlowerHalfStops(flowerHexes, 50) + ')';
      const flowerSwatchGrad = flowerHexes.length === 1
        ? flowerHexes[0]
        : 'linear-gradient(135deg, ' + buildFlowerHalfStops(flowerHexes, 0) + ')';
      const growingMonths = new Set(isEvergreen ? MONTHS : ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']);
      calendarHtml =
        '<section class="fe-calendar-card">' +
          '<div class="fe-calendar-head">' +
            '<h2 class="fe-calendar-title">Seasonal Bloom &amp; Growing Calendar</h2>' +
            '<div style="display:flex;align-items:center;gap:6px;">' +
              (isPopulated(bloom) ? '<span class="fe-calendar-hint">Tap a bloom month to filter</span>' : '') +
              '<button type="button" class="fe-inline-edit-btn fe-inline-edit-sm curator-only" data-edit-key="Bloom_Months" data-edit-label="Bloom Months" data-edit-val="' + esc(bloom || '') + '" title="Edit Bloom Months"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg></button>' +
            '</div>' +
          '</div>' +
          (isPopulated(bloom) ? (
            '<div class="fe-bloom-strip" role="group" aria-label="Bloom months">' +
              MONTHS.map(m => {
                const isActive = isAllYear || bLow.includes(m.toLowerCase());
                if (isActive) {
                  return '<button type="button" class="fe-bloom-cell active" style="background:' + bloomGrad + ';" data-filter-key="bloom" data-filter-val="' + esc(m) + '" title="Filter Flora Explorer to ' + esc(m) + ' bloomers">' + m + '</button>';
                }
                if (growingMonths.has(m)) {
                  return '<span class="fe-bloom-cell is-foliage" style="background:' + foliageBg + ';" aria-hidden="true">' + m + '</span>';
                }
                return '<span class="fe-bloom-cell" aria-hidden="true">' + m + '</span>';
              }).join('') +
            '</div>' +
            '<div class="fe-bloom-legend" aria-hidden="true">' +
              '<span class="fe-bloom-legend-item"><span class="fe-bloom-swatch" style="background:' + foliageBg + ';"></span>' + (isEvergreen ? 'Evergreen foliage' : 'Foliage') + '</span>' +
              '<span class="fe-bloom-legend-item"><span class="fe-bloom-swatch" style="background:' + bloomGrad + ';"></span>Bloom' + (parsedFlowerCols.length ? ' (' + esc(parsedFlowerCols.join(' / ')) + ')' : '') + '</span>' +
            '</div>'
          ) : '') +
          flowerColourRowHtml +
          (hasCalMeta ? (
            '<div class="fe-calendar-meta">' +
              (isPopulated(c['Sowing Time']) ? '<span><strong>Sow:</strong> ' + esc(c['Sowing Time']) + '</span>' : '') +
              (isPopulated(c['Planting Time']) ? '<span><strong>Plant:</strong> ' + esc(c['Planting Time']) + '</span>' : '') +
              (isPopulated(c['Fruit Harvest Time']) ? '<span><strong>Harvest:</strong> ' + esc(c['Fruit Harvest Time']) + '</span>' : '') +
              (isPopulated(pickFirst(x.Season_of_Interest, c['Season of Interest'])) ? '<span><strong>Season of Interest:</strong> ' + esc(pickFirst(x.Season_of_Interest, c['Season of Interest'])) + '</span>' : '') +
            '</div>'
          ) : '') +
        '</section>';
    }

    // Garden Uses & Styles + Key Features stacked in the summary aside directly under the Seasonal Calendar
    const gardenUsesVal = isPopulated(patch.Garden_Use_Tags)
      ? patch.Garden_Use_Tags
      : joinUnique([n.Garden_Use_Tags, x.Garden_Use_Tags, x.Supplemental_Garden_Styles, c['Garden Styles'], c['Characteristics / Uses']], '; ');
    const keyFeaturesVal = isPopulated(patch.Key_Features_Tags)
      ? patch.Key_Features_Tags
      : joinUnique([n.Key_Features_Tags, x.Key_Features_Tags], '; ');
    const summaryAsideCards = [
      { key: 'Garden_Use_Tags', editVal: gardenUsesVal, label: 'Garden Uses & Styles', val: gardenUsesVal, html: isPopulated(gardenUsesVal) ? renderSpecTokens(gardenUsesVal, 'tag') : '', icon: ICON.garden },
      { key: 'Key_Features_Tags', editVal: keyFeaturesVal, label: 'Key Features', val: keyFeaturesVal, html: isPopulated(keyFeaturesVal) ? renderSpecTokens(keyFeaturesVal, 'tag') : '', icon: ICON.star }
    ].filter(s => isPopulated(s.val));

    // Section 1: Botanical Identification & Morphology
    const renderMorphGrid = (groups, bare) => {
      if (!groups || !groups.length) return '';
      const rowsHtml = groups.map(g => {
        const pills = g.vals.map(v => {
          if (g.filterKey) {
            return '<button type="button" class="fe-token-pill" data-filter-key="' + esc(g.filterKey) + '" data-filter-val="' + esc(v) + '" title="Filter Flora Explorer to ' + esc(v) + '">' + esc(v) + '</button>';
          }
          const q = /^[\d\s\-–]+$/.test(v) ? (g.key + ': ' + v) : v;
          return '<button type="button" class="fe-token-pill" data-filter-q="' + esc(q) + '" title="Find plants matching ' + esc(g.key + ': ' + v) + '">' + esc(v) + '</button>';
        }).join('');
        return '<div class="fe-morph-row"><span class="fe-morph-key">' + esc(g.key) + '</span><div class="fe-morph-pills">' + pills + '</div></div>';
      }).join('');
      return '<div class="fe-morph-grid' + (bare ? ' fe-morph-grid-bare' : '') + '">' + rowsHtml + '</div>';
    };
    const splitMorphVals = (str) => String(str || '').split(/,(?![^()]*\))/).map(s => s.trim()).filter(Boolean);
    const buildMorphologyHtml = (proseParts, detailsStr) => {
      const rawDetails = String(detailsStr || '').trim();
      if (!rawDetails) return undefined;
      const extraProse = [];
      const looseTags = [];
      const groups = [];
      rawDetails.split(/\s*;\s*/).forEach(seg => {
        const cleanSeg = seg.trim();
        if (!cleanSeg) return;
        const m = cleanSeg.match(/^([A-Za-z][A-Za-z0-9 &/'-]{0,31}):\s*(.+)$/);
        if (m && !/[.!?()]/.test(m[1])) {
          const key = m[1].trim();
          const vals = splitMorphVals(m[2]);
          if (vals.length) { groups.push({ key, vals }); return; }
        }
        if (cleanSeg.length <= 48 && !/[.!?]\s+\S/.test(cleanSeg) && !/[.!?]$/.test(cleanSeg)) {
          looseTags.push(cleanSeg);
        } else {
          extraProse.push(cleanSeg);
        }
      });
      if (!groups.length && !looseTags.length) return undefined;
      const prose = joinUnique([].concat(proseParts || [], extraProse), ' — ');
      const looseHtml = looseTags.length
        ? '<div class="fe-pill-list" style="margin-top:' + (groups.length || prose ? '8px' : '0') + ';">' +
            looseTags.map(tok => '<button type="button" class="fe-token-pill" data-filter-q="' + esc(tok) + '" title="Find plants matching ' + esc(tok) + '">' + esc(tok) + '</button>').join('') +
          '</div>'
        : '';
      return '<div class="fe-structured-block">' +
        (prose ? '<p class="fe-structured-prose">' + esc(prose) + '</p>' : '') +
        (groups.length ? renderMorphGrid(groups, !prose) : '') +
        looseHtml +
      '</div>';
    };

    const foliageGroups = [];
    const crownPills = [];
    const pushFoliageGroup = (key, rawVal, filterKey) => {
      const vals = [];
      const seen = new Set();
      String(rawVal || '').split(/\s*;\s*/).forEach(seg => {
        splitMorphVals(seg).forEach(v => {
          const clean = v.trim();
          if (!isPopulated(clean)) return;
          const k = clean.toLowerCase();
          if (seen.has(k)) return;
          seen.add(k);
          vals.push(clean);
        });
      });
      if (vals.length) foliageGroups.push({ key, vals, filterKey: filterKey || '' });
    };
    const foliageNotes = [];
    const rawPersistence = joinUnique([n.Foliage_Persistence, x.Foliage_Persistence], '; ');
    if (isPopulated(rawPersistence)) {
      const pTags = [];
      String(rawPersistence).split(/\s*;\s*/).forEach(seg => {
        const clean = seg.trim();
        if (!clean) return;
        if (clean.length <= 32 && !/[.!?]/.test(clean)) {
          pTags.push(clean);
        } else {
          foliageNotes.push(clean);
        }
      });
      if (pTags.length) pushFoliageGroup('Persistence', pTags.join('; '), 'foliage');
    }
    if (isPopulated(n.Foliage_Texture)) {
      String(n.Foliage_Texture).split(/\s*;\s*/).forEach(part => {
        const clean = part.trim();
        if (!clean) return;
        if (/^Habit:\s*/i.test(clean)) {
          crownPills.push(clean.replace(/^Habit:\s*/i, 'Branching: '));
        } else if (/^Form:\s*/i.test(clean)) {
          crownPills.push(clean.replace(/^Form:\s*/i, 'Silhouette: '));
        } else {
          const m = clean.match(/^([^:]+):\s*(.+)$/);
          if (m) {
            pushFoliageGroup(m[1].trim(), m[2].trim());
          } else {
            pushFoliageGroup('Texture', clean);
          }
        }
      });
    }
    if (isPopulated(n.Summer_Foliage_Colour)) {
      pushFoliageGroup('Summer Colour', n.Summer_Foliage_Colour);
    }
    if (isPopulated(n.Fall_Foliage_Colour)) {
      pushFoliageGroup('Fall Colour', n.Fall_Foliage_Colour);
    }
    if (isPopulated(n.Fall_Winter_Interest)) {
      const fwi = String(n.Fall_Winter_Interest).trim();
      if (fwi.length <= 35 && !/[.!?]/.test(fwi)) {
        pushFoliageGroup('Seasonal Interest', fwi);
      } else {
        foliageNotes.push(fwi);
      }
    }
    const foliageNote = joinUnique(foliageNotes, ' ');
    const foliageVal = joinUnique([n.Foliage_Persistence, x.Foliage_Persistence, n.Summer_Foliage_Colour ? 'Summer: ' + n.Summer_Foliage_Colour : '', n.Fall_Foliage_Colour ? 'Fall: ' + n.Fall_Foliage_Colour : '', n.Fall_Winter_Interest], '; ');
    const foliageHtml = (foliageGroups.length || foliageNote)
      ? '<div class="fe-structured-block">' +
          renderMorphGrid(foliageGroups, true) +
          (foliageNote ? '<p class="fe-structured-sub">' + esc(foliageNote) + '</p>' : '') +
        '</div>'
      : '';

    const cleanGrowthForm = (() => {
      let raw = String(n.Growth_Form || '').replace(/\s*\([A-Z][a-z]+aceae\)\s*$/i, '').trim();
      const layer = String(n.Canopy_Layer || '').trim();
      if (!raw) return '';
      if (layer) {
        const re = new RegExp('^(Perennial|Annual|Biennial|Deciduous|Evergreen|Semi-Evergreen|Semi-Deciduous)\\s+' + layer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
        const m = raw.match(re);
        if (m) raw = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
      }
      if (isPopulated(rawPersistence) && /^(Deciduous|Evergreen|Semi-Evergreen|Semi-Deciduous)$/i.test(raw)) {
        const persistLower = rawPersistence.toLowerCase();
        if (persistLower.includes(raw.toLowerCase())) return '';
      }
      return raw;
    })();
    const canopyVal = joinUnique([n.Canopy_Layer, cleanGrowthForm], ' · ');
    const crownVal = crownPills.join(' · ');
    const crownHtml = buildMorphologyHtml([], crownPills.join('; ')) || '';
    const botDesc = ('Description_Botanical' in patch) ? patch.Description_Botanical : pickFirst(n.Description_Botanical, n.Ecological_Notes, n.Description);
    const keyIdVal = ('Key_ID_Features' in patch) ? patch.Key_ID_Features : pickFirst(n.Key_ID_Features, x.Supplemental_Characteristics);
    const traitSourceText = [botDesc, keyIdVal].filter(Boolean).join(' ');

    const extractByDefs = (text, defs) => {
      if (!text) return [];
      const out = [];
      for (const [label, re] of defs) {
        if (re.test(text) && !out.includes(label)) out.push(label);
      }
      return out;
    };
    const mergeUnique = (...lists) => {
      const out = [];
      for (const list of lists) {
        for (const item of list) {
          if (item && !out.includes(item)) out.push(item);
        }
      }
      return out;
    };

    const mergeStructuredDetails = (existingStr, inferredParts) => {
      const base = isPopulated(existingStr) ? String(existingStr).trim() : '';
      if (!inferredParts || !inferredParts.length) return base;
      if (!base) return inferredParts.join('; ');
      const groups = [];
      const keyMap = new Map();
      const aliasToCanon = {
        'leaf shape': 'shape',
        'margin': 'margins',
        'texture': 'surfaces',
        'bark & stems': 'bark morphology'
      };
      const valCanon = (v) => {
        const l = String(v || '').trim().toLowerCase();
        if (l === 'ovate' || l === 'obovate' || l === 'egg-shaped') return 'egg-shaped';
        if (l === 'entire' || l === 'smooth-edged') return 'smooth-edged';
        if (l === 'serrate' || l === 'serrulate' || l === 'dentate' || l === 'crenate' || l === 'toothed') return 'toothed';
        if (l === 'glabrous' || l === 'smooth') return 'smooth';
        if (l === 'tomentose' || l === 'pubescent' || l === 'hairy') return 'hairy';
        return l;
      };
      const addPart = (part, isInferred) => {
        const m = String(part || '').trim().match(/^([^:]+):\s*(.+)$/);
        if (!m) return;
        const rawKey = m[1].trim();
        const kLow = rawKey.toLowerCase();
        const canonKey = aliasToCanon[kLow] || kLow;
        let grp = keyMap.get(canonKey) || keyMap.get(kLow);
        if (!grp) {
          grp = { key: rawKey, vals: [], seen: new Set() };
          groups.push(grp);
          keyMap.set(canonKey, grp);
          keyMap.set(kLow, grp);
        }
        m[2].split(/\s*,\s*/).forEach(v => {
          const clean = v.trim();
          if (!clean) return;
          const vc = isInferred ? valCanon(clean) : clean.toLowerCase();
          if (grp.seen.has(vc) || grp.seen.has(clean.toLowerCase())) return;
          grp.vals.push(clean);
          grp.seen.add(clean.toLowerCase());
          grp.seen.add(valCanon(clean));
        });
      };
      base.split(/\s*;\s*/).forEach(p => addPart(p, false));
      inferredParts.forEach(p => addPart(p, true));
      return groups.filter(g => g.vals.length).map(g => g.key + ': ' + g.vals.join(', ')).join('; ');
    };

    const inferredLeafParts = [];
    const leafOwnText = String(n.Leaf_Type_Arrangement || '').trim();
    const leafTraitText = [leafOwnText, traitSourceText].filter(Boolean).join(' ');
    if (leafTraitText) {
      const shapes = mergeUnique(
        extractByDefs(leafOwnText, [
          ['Lance-shaped', /\blance[-–]?(?:shaped|egg[-–]?shaped)\b|\blanceolate\b/i],
          ['Egg-shaped', /\begg[-–]?shaped\b|\bovate\b|\bobovate\b|\boval\b/i],
          ['Rounded', /\brounded\b|\borbicular\b/i],
          ['Oblong', /\boblong\b/i],
          ['Cylindric', /\bcylindric(?:al)?\b/i],
          ['Linear', /\blinear\b/i],
          ['Elliptic', /\belliptic(?:al)?\b/i],
          ['Heart-shaped', /\bheart[-–]?shaped\b|\bcordate\b/i],
          ['Kidney-shaped', /\bkidney[-–]?shaped\b|\breniform\b/i],
          ['Arrow-shaped', /\barrow[-–]?shaped\b|\bsagittate\b|\bhastate\b/i],
          ['Palmate', /\bpalmate(?:ly)?\b/i],
          ['Pinnate', /\bpinnate(?:ly)?\b/i],
          ['Bipinnate', /\b(?:bi[-–]?pinnate|2[-–]?pinnate|twice[-–]?pinnate)\b/i],
          ['Tripinnate', /\b(?:tri[-–]?pinnate|3[-–]?pinnate|thrice[-–]?\s*pinnate)\b/i],
          ['Trifoliate', /\btrifoliate\b|\bthree[-–]?leaflet|\b3[-–]?leaflet/i],
          ['Spoon-shaped', /\bspoon[-–]?shaped\b|\bspatulate\b/i],
          ['Wedge-shaped', /\bwedge[-–]?shaped\b|\bcuneate\b/i],
          ['Needle-like', /\bneedle[-–]?like\b|\bneedles?\b/i],
          ['Scale-like', /\bscale[-–]?like\b/i],
          ['Sword-shaped', /\bsword[-–]?shaped\b/i],
          ['Fern-like', /\bfern[-–]?like\b|\bfronds?\b/i],
          ['Lobed', /(?<!un)\blobed\b/i],
          ['Compound', /\bcompound\b/i]
        ]),
        extractByDefs(traitSourceText, [
          ['Lance-shaped', /\blance[-–]?(?:shaped|egg[-–]?shaped)\b|\blanceolate\b/i],
          ['Egg-shaped', /\begg[-–]?shaped\b|\bovate\b|\bobovate\b|\boval\s+lea/i],
          ['Rounded', /\b(?:rounded|orbicular)\s+lea/i],
          ['Oblong', /\boblong\s+lea/i],
          ['Cylindric', /\bcylindric(?:al)?\s+lea/i],
          ['Linear', /\blinear\s+lea/i],
          ['Elliptic', /\belliptic(?:al)?\s+lea|\b(?:narrowly|broadly)\s+elliptic(?:al)?\b/i],
          ['Heart-shaped', /\bheart[-–]?shaped\s+lea|\bcordate\b/i],
          ['Kidney-shaped', /\bkidney[-–]?shaped\b|\breniform\b/i],
          ['Arrow-shaped', /\barrow[-–]?shaped\b|\bsagittate\b|\bhastate\b/i],
          ['Palmate', /\bpalmate(?:ly)?\b/i],
          ['Pinnate', /\bpinnate(?:ly)?\b/i],
          ['Bipinnate', /\b(?:bi[-–]?pinnate|2[-–]?pinnate|twice[-–]?pinnate)\b/i],
          ['Tripinnate', /\b(?:tri[-–]?pinnate|3[-–]?pinnate|thrice[-–]?\s*pinnate)\b/i],
          ['Trifoliate', /\btrifoliate\b|\bthree[-–]?leaflet|\b3[-–]?leaflet/i],
          ['Spoon-shaped', /\bspoon[-–]?shaped\b|\bspatulate\b/i],
          ['Wedge-shaped', /\bwedge[-–]?shaped\b|\bcuneate\b/i],
          ['Needle-like', /\bneedle[-–]?like\b|\bneedles?\b/i],
          ['Scale-like', /\bscale[-–]?like\b/i],
          ['Sword-shaped', /\bsword[-–]?shaped\b/i],
          ['Fern-like', /\bfern[-–]?like\b|\bfronds?\b/i],
          ['Lobed', /(?<!un)\blobed\s+lea/i],
          ['Compound', /\bcompound\s+lea/i]
        ])
      );
      const arr = mergeUnique(
        extractByDefs(leafOwnText, [
          ['Whorled', /\bwhorls?\b|\bwhorled\b/i],
          ['Opposite', /\bopposite\b/i],
          ['Alternate', /\balternate\b/i],
          ['Basal rosette', /\bbasal\s+(?:rosette|leaves|tuft)\b/i],
          ['Clasping', /\bclasping\b/i],
          ['Short-stalked', /\bshort[-–]?stalked\b/i],
          ['Unstalked', /\bunstalked\b|\bsessile\b/i],
          ['Wing-margined', /\bwing[-–]?margined\b/i],
          ['Sheathing', /\bsheath(?:s|ing)?\b/i],
          ['3-veined', /\b3\s+major\s+veins\b|\b3[-–]?veined\b/i]
        ]),
        extractByDefs(traitSourceText, [
          ['Whorled', /\bwhorled\s+lea|\bleaves?\s+whorled\b|\bin\s+whorls\b/i],
          ['Opposite', /\bopposite\s+lea|\bleaves?\s+opposite\b/i],
          ['Alternate', /\balternate\s+lea|\bleaves?\s+alternate\b/i],
          ['Basal rosette', /\bbasal\s+(?:rosette|leaves|tuft)\b/i],
          ['Clasping', /\bclasping\s+lea/i],
          ['Short-stalked', /\bshort[-–]?stalked\s+lea/i],
          ['Unstalked', /\b(?:unstalked|sessile)\s+lea/i],
          ['Wing-margined', /\bwing[-–]?margined\b/i],
          ['Sheathing', /\bsheath(?:s|ing)?\b/i],
          ['3-veined', /\b3\s+major\s+veins\b|\b3[-–]?veined\b/i]
        ])
      );
      const margins = mergeUnique(
        extractByDefs(leafOwnText, [
          ['Toothed', /(?<!not\s)\b(?:toothed|serrated?|dentate|crenate|scalloped)\b/i],
          ['Smooth-edged', /\bentire\b|\bsmooth[-–]?edged\b/i],
          ['Spiny', /\b(?:spiny|prickly|spined)\b/i],
          ['Wavy', /\bwavy\b|\bundulate\b/i]
        ]),
        extractByDefs(traitSourceText, [
          ['Toothed', /(?<!not\s)\b(?:toothed|serrated?|dentate|crenate|scalloped)\s+(?:lea|margin)|\bmargins?\b[^;.]{0,45}\b(?:toothed|serrated?|dentate|crenate|scalloped)\b/i],
          ['Smooth-edged', /\bentire\s+margin|\bmargins?\s+entire\b|\bsmooth[-–]?edged\b/i],
          ['Spiny', /\b(?:spiny|prickly|spined)\s+lea/i],
          ['Wavy', /\b(?:wavy|undulate)\s+(?:lea|margin)/i]
        ])
      );
      const tex = mergeUnique(
        extractByDefs(leafOwnText, [
          ['Smooth', /\bsmooth\b|\bglabrous\b|\bhairless\b/i],
          ['Hairy', /\b(?:hairy|fuzzy|pubescent|woolly|downy|villous|hirsute)\b/i],
          ['Rough', /\bsand[-–]?papery\b|\bscabrous\b|\brough\b/i],
          ['Glandular', /\bglandular[-–]?dotted\b|\bglandular\b/i],
          ['Glossy', /\b(?:glossy|shiny|lustrous)\b/i],
          ['Waxy', /\b(?:waxy|glaucous)\b/i],
          ['Leathery', /\bleathery\b|\bcoriaceous\b/i],
          ['Aromatic', /(?<!not\s(?:very\s)?)\b(?:aromatic|fragrant|resinous)\b/i],
          ['Succulent', /\b(?:fleshy|succulent)\b/i]
        ]),
        extractByDefs(traitSourceText, [
          ['Smooth', /\b(?:smooth|glabrous|hairless)\s+lea/i],
          ['Hairy', /\b(?:hairy|fuzzy|pubescent|woolly|downy|villous|hirsute)\s+lea/i],
          ['Rough', /\b(?:sand[-–]?papery|scabrous|rough)\s+lea/i],
          ['Glandular', /\bglandular[-–]?dotted\b|\bglandular\s+lea/i],
          ['Glossy', /\b(?:glossy|shiny|lustrous)\s+lea/i],
          ['Waxy', /\b(?:waxy|glaucous)\s+lea/i],
          ['Leathery', /\b(?:leathery|coriaceous)\s+lea/i],
          ['Aromatic', /(?<!not\s(?:very\s)?)\b(?:aromatic|fragrant|resinous)\s+lea/i],
          ['Succulent', /\b(?:fleshy|succulent)\s+lea/i]
        ])
      );
      const fernTraits = extractByDefs(leafTraitText, [
        ['Fiddleheads', /\bfiddleheads?\b/i],
        ['Spore-bearing', /\bsori\b|\bspores?\b/i],
        ['Papery scales', /\bpapery\s+scales?\b/i],
        ['Grooved rachis', /\bgrooved\s+rachis\b/i],
        ['Vase-like', /\bvase[-–]?like\b/i]
      ]);
      if (shapes.length) inferredLeafParts.push('Leaf Shape: ' + shapes.join(', '));
      if (arr.length) inferredLeafParts.push('Arrangement: ' + arr.join(', '));
      if (margins.length) inferredLeafParts.push('Margin: ' + margins.join(', '));
      if (tex.length) inferredLeafParts.push('Texture: ' + tex.join(', '));
      if (fernTraits.length) inferredLeafParts.push('Fern Traits: ' + fernTraits.join(', '));
    }
    const effectiveLeafDetails = mergeStructuredDetails(n.Leaf_Morphology_Details, inferredLeafParts);

    const inferredFlowerParts = [];
    const flowerOwnText = String(n.Flower_Inflorescence_Type || '').trim();
    const flowerTraitText = [flowerOwnText, traitSourceText].filter(Boolean).join(' ');
    if (flowerTraitText) {
      const infl = mergeUnique(
        extractByDefs(flowerOwnText, [
          ['Solitary', /\bsolitary\b|\bsingle\s+(?:nodding\s+)?flower/i],
          ['Nodding', /\bnodding\b|\bdrooping\b/i],
          ['Long-stalked', /(?<!un)\blong[-–]?stalked\b/i],
          ['Terminal clusters', /\bterminal\s+clusters?\b/i],
          ['Axillary', /\baxillary\b/i],
          ['Bell-shaped', /\bbell[-–]?shaped\b|\bcampanulate\b/i],
          ['Top-shaped', /\btop[-–]?shaped\b|\bturbinate\b/i],
          ['Tubular', /\btrumpet[-–]?shaped\b|\btubular\b/i],
          ['Star-shaped', /\bstar[-–]?shaped\b/i],
          ['Cup-shaped', /\bcup[-–]?shaped\b/i],
          ['Urn-shaped', /\burn[-–]?shaped\b|\burceolate\b/i],
          ['Spikes', /\bspikes?\b|\bspike[-–]?like\b/i],
          ['Umbels', /\bumbels?\b/i],
          ['Racemes', /\bracemes?\b/i],
          ['Panicles', /\bpanicles?\b/i],
          ['Corymbs', /\bcorymbs?\b/i],
          ['Cymes', /\bcymes?\b|\bcymose\b/i],
          ['Catkins', /\bcatkins?\b/i],
          ['Flower heads', /\bflower\s+heads?\b|\bheads?\b/i],
          ['Cylindric', /\bcylindric(?:al)?\b/i],
          ['Daisy-like', /\bdaisy[-–]?like\b|\bray\s+florets?\b|\bdisk\s+florets?\b|\bcomposite\s+heads?\b/i],
          ['Spurred', /\bspurred\b|\bnectar\s+spurs?\b/i],
          ['Two-lipped', /\btwo[-–]?lipped\b|\bbilabiate\b/i],
          ['Pea-like', /\bpea[-–]?like\b|\bpapilionaceous\b/i]
        ]),
        extractByDefs(traitSourceText, [
          ['Solitary', /\bsolitary\s+flower|\bsingle\s+(?:nodding\s+)?flower/i],
          ['Nodding', /\bnodding\s+flower|\bdrooping\s+flower/i],
          ['Long-stalked', /(?<!un)\blong[-–]?stalked\s+flower/i],
          ['Terminal clusters', /\bterminal\s+clusters?\b/i],
          ['Axillary', /\baxillary\s+flower/i],
          ['Bell-shaped', /\bbell[-–]?shaped\b|\bcampanulate\b/i],
          ['Top-shaped', /\btop[-–]?shaped\b|\bturbinate\b/i],
          ['Tubular', /\btrumpet[-–]?shaped\b|\btubular\s+flower/i],
          ['Star-shaped', /\bstar[-–]?shaped\b/i],
          ['Cup-shaped', /\bcup[-–]?shaped\b/i],
          ['Urn-shaped', /\burn[-–]?shaped\b|\burceolate\b/i],
          ['Spikes', /\bflower\s+spikes?\b|\bspike[-–]?like\b/i],
          ['Umbels', /\bumbels?\b/i],
          ['Racemes', /\bracemes?\b/i],
          ['Panicles', /\bpanicles?\b/i],
          ['Corymbs', /\bcorymbs?\b/i],
          ['Cymes', /\bcymes?\b|\bcymose\b/i],
          ['Catkins', /\bcatkins?\b/i],
          ['Flower heads', /\bflower\s+heads?\b/i],
          ['Cylindric', /\bcylindric(?:al)?\b/i],
          ['Daisy-like', /\bdaisy[-–]?like\b|\bray\s+florets?\b|\bdisk\s+florets?\b|\bcomposite\s+heads?\b/i],
          ['Spurred', /\bspurred\b|\bnectar\s+spurs?\b/i],
          ['Two-lipped', /\btwo[-–]?lipped\b|\bbilabiate\b/i],
          ['Pea-like', /\bpea[-–]?like\b|\bpapilionaceous\b/i]
        ])
      );
      const fFeats = extractByDefs(flowerTraitText, [
        ['Mottled', /\bmottled\b|\bcheckered\b|\bspotted\b/i],
        ['Nectar gland', /\bnectar\s+gland/i],
        ['Showy bracts', /\bshowy\s+bracts?\b/i],
        ['Numerous stamens', /\bstamens\s+(?:\w+,?\s+)?numerous\b|\bnumerous\s+stamens\b/i]
      ]);
      const fCountSrc = flowerTraitText;
      const tepalM = fCountSrc.match(/\b(\d+(?:[-–]\d+)?)\s+(?:similar,?\s+)?(?:distinct\s+)?tepals?\b/i);
      const petalM = fCountSrc.match(/\b(\d+(?:[-–]\d+)?)\s+(?:distinct\s+)?petals?\b/i);
      const sepalM = fCountSrc.match(/\b(\d+(?:[-–]\d+)?)\s+(?:distinct\s+)?sepals?\b/i);
      const stamenM = fCountSrc.match(/\bstamens?\s+(\d+(?:[-–]\d+)?)\b|\b(\d+(?:[-–]\d+)?)\s+stamens?\b/i);
      const pistilM = fCountSrc.match(/\bpistils?\s+(\d+(?:[-–]\d+)?)\b|\b(\d+(?:[-–]\d+)?)\s+pistils?\b/i);
      const lobedM = fCountSrc.match(/\b(\d+)[-–]?lobed\b/i);
      const chamberM = fCountSrc.match(/\b(\d+)[-–]?chambered\b/i);
      if (lobedM && !fFeats.includes(lobedM[1] + '-lobed')) fFeats.push(lobedM[1] + '-lobed');
      if (chamberM && !fFeats.includes(chamberM[1] + '-chambered')) fFeats.push(chamberM[1] + '-chambered');
      if (infl.length) inferredFlowerParts.push('Flower Form: ' + infl.join(', '));
      if (fFeats.length) inferredFlowerParts.push('Features: ' + fFeats.join(', '));
      if (tepalM) inferredFlowerParts.push('Tepals: ' + tepalM[1].replace('-', '–'));
      if (petalM) inferredFlowerParts.push('Petals: ' + petalM[1].replace('-', '–'));
      if (sepalM) inferredFlowerParts.push('Sepals: ' + sepalM[1].replace('-', '–'));
      if (stamenM) inferredFlowerParts.push('Stamens: ' + (stamenM[1] || stamenM[2]).replace('-', '–'));
      if (pistilM) inferredFlowerParts.push('Pistils: ' + (pistilM[1] || pistilM[2]).replace('-', '–'));
    }
    const effectiveFlowerDetails = mergeStructuredDetails(n.Flower_Anatomy_Details, inferredFlowerParts);

    const isRedundantMeasurement = (baseText, dimText) => {
      if (!isPopulated(baseText) || !isPopulated(dimText)) return false;
      const baseNums = String(baseText).match(/\d+(?:\.\d+)?/g) || [];
      const dimNums = String(dimText).match(/\d+(?:\.\d+)?/g) || [];
      if (!dimNums.length) return false;
      return dimNums.every(num => baseNums.includes(num));
    };
    const dedupedLeafDims = isRedundantMeasurement(n.Leaf_Type_Arrangement, n.Leaf_Dimensions_cm_mm) ? '' : n.Leaf_Dimensions_cm_mm;
    const dedupedFlowerDims = isRedundantMeasurement(n.Flower_Inflorescence_Type, n.Flower_Measurements_mm_cm) ? '' : n.Flower_Measurements_mm_cm;

    const rawStems = String(n.Stems_Bark_Morphology || '').trim();
    const dedupedStems = (rawStems && botDesc && botDesc.toLowerCase().includes(rawStems.toLowerCase())) ? '' : rawStems;

    const inferredStemParts = [];
    const stemTraitText = [rawStems, botDesc, keyIdVal].filter(Boolean).join(' ');
    if (stemTraitText) {
      const barkTraits = extractByDefs(stemTraitText, [
        ['Flaking', /\b(?:flaking|peeling|shredding)\b/i],
        ['Furrowed', /\b(?:furrowed|fissured)\b/i],
        ['Smooth bark', /\bsmooth\s+bark\b|\bbark\s+(?:is\s+)?smooth\b/i],
        ['Thorny', /(?<!without\s)(?<!no\s)\b(?:thorny|thorns?|prickles?|prickly)\b/i],
        ['Square stems', /\bsquare\s+stems?\b|\b4[-–]?angled\s+stems?\b/i],
        ['Hollow stems', /\bhollow\s+stems?\b/i]
      ]);
      const habitTraits = extractByDefs(stemTraitText, [
        ['Upright', /\b(?:upright|erect)\b/i],
        ['Spreading', /\bspreading\b/i],
        ['Loosely branched', /\bloosely\s+branched\b/i],
        ['Arching', /\barching\b/i],
        ['Trailing', /\btrailing\b/i],
        ['Floppy', /\bfloppy\b/i],
        ['Clumping', /\b(?:clump(?:ing|s)?|tufts?|tufted)\b/i],
        ['Rhizomatous', /(?<!not\s(?:along\s+a\s+)?)(?<!without\s)\brhizom(?:atous|es?)\b/i]
      ]);
      const winterTraits = extractByDefs(stemTraitText, [
        ['Persistent fruit', /\bpersist(?:s|ent)?\s+in\s+winter\b/i],
        ['Heart-shaped leaf scar', /\bheart[-–]?shaped\s+leaf\s+scars?\b/i]
      ]);
      if (barkTraits.length) inferredStemParts.push('Bark & Stems: ' + barkTraits.join(', '));
      if (habitTraits.length) inferredStemParts.push('Habit: ' + habitTraits.join(', '));
      if (winterTraits.length) inferredStemParts.push('Winter ID: ' + winterTraits.join(', '));
    }
    const effectiveStemDetails = mergeStructuredDetails(n.Bark_Twig_ID, inferredStemParts);

    const inferredFruitParts = [];
    const fruitOwnText = String(n.Fruit_Seed_Type_Dimensions || '').trim();
    const fruitExplicitDefs = [
      ['Berry', /\bberr(?:y|ies)\b/i],
      ['Drupe', /\bdrupes?\b/i],
      ['Capsule', /\bcapsules?\b/i],
      ['Achene', /\bachenes?\b/i],
      ['Pod', /\bpods?\b|\blegumes?\b/i],
      ['Nut', /\bnuts?\b|\bnutlets?\b|\bacorns?\b/i],
      ['Cone', /\bcones?\b/i],
      ['Winged', /\bsamaras?\b/i],
      ['Follicle', /\bfollicles?\b/i],
      ['Pome', /\bpomes?\b/i],
      ['Perigynia', /\bperigyni(?:a|um)\b/i]
    ];
    const fruitTypes = mergeUnique(
      fruitOwnText ? extractByDefs(fruitOwnText, [
        ...fruitExplicitDefs,
        ['Winged', /\bwinged\b/i],
        ['Plumed', /\bpappus\b|\bplumed\b/i],
        ['Beaked', /\bbeak(?:s|ed)?\b/i],
        ['Fleshy', /\bfleshy\b/i],
        ['Erect', /\berect\b/i],
        ['Angled', /\b(?:\d+[-–]?)?angled\b/i],
        ['Flattened seeds', /\bflattened\s+seeds?\b/i]
      ]) : [],
      keyIdVal ? extractByDefs(keyIdVal, fruitExplicitDefs) : []
    );
    if (fruitTypes.length) inferredFruitParts.push('Fruit Type: ' + fruitTypes.join(', '));
    const effectiveFruitDetails = inferredFruitParts.join('; ');

    const idRows = [
      { label: 'Botanical Description', val: botDesc },
      { label: 'Key ID Features', val: keyIdVal, tokens: !isPopulated(n.Key_ID_Features) && isPopulated(x.Supplemental_Characteristics), splitWinterId: true },
      { label: 'Canopy Layer & Growth Form', val: canopyVal, smartTokens: true },
      { label: 'Crown Shape & Branching', val: crownVal, html: crownHtml || undefined },
      { label: 'Growth Rate & Lifespan', val: joinUnique([n.Growth_Rate, n.Maturity_Timeline_Lifespan], ' · '), smartTokens: true, filterKey: 'growth' },
      { label: 'Foliage & Seasonal Colour', val: foliageVal, html: foliageHtml },
      { label: 'Leaf Morphology', val: joinUnique([n.Leaf_Type_Arrangement, dedupedLeafDims, effectiveLeafDetails], ' — '), html: buildMorphologyHtml([n.Leaf_Type_Arrangement, dedupedLeafDims], effectiveLeafDetails) },
      { label: 'Stems, Bark & Twigs', val: joinUnique([dedupedStems, effectiveStemDetails], ' — '), html: buildMorphologyHtml([dedupedStems], effectiveStemDetails) },
      { label: 'Flower Anatomy & Size', val: joinUnique([n.Flower_Inflorescence_Type, dedupedFlowerDims, c['Flower Size'], effectiveFlowerDetails], ' — '), html: buildMorphologyHtml([n.Flower_Inflorescence_Type, dedupedFlowerDims, c['Flower Size']], effectiveFlowerDetails) },
      { label: 'Scent Profile', val: pickFirst(n.Scent_Profile, x.Scent_Profile), smartTokens: true },
      { label: 'Fruit & Seed', val: joinUnique([n.Fruit_Seed_Type_Dimensions, c['Fruit Colour'] ? 'Fruit colour: ' + c['Fruit Colour'] : '', effectiveFruitDetails], ' — '), html: buildMorphologyHtml([n.Fruit_Seed_Type_Dimensions, c['Fruit Colour'] ? 'Fruit colour: ' + c['Fruit Colour'] : ''], effectiveFruitDetails) },
      { label: 'Root Formation & Spread', val: joinUnique([n.Root_Formation, c['Root Formation'], n.Spread_Behavior], ' · '), smartTokens: true },
      { label: 'Organ Modifications', val: n.Organ_Modifications, smartTokens: true },
      { label: 'Allelopathy & Competition', val: n.Allelopathy_Competition_Notes },
      { label: 'Name Etymology', val: pickFirst(n.Name_Etymology, c['Name Meaning']) }
    ].filter(r => isPopulated(r.val));

    // Section 2: Growing Conditions, Soil & Nutrients
    const growingRows = [
      { label: 'Sun & Indoor Light', val: joinUnique([light, n.Indoor_Light_Level ? 'Indoor: ' + n.Indoor_Light_Level : ''], '; '), tokens: true, filterKey: 'sun' },
      { label: 'Temperature Needs', val: pickFirst(n.Optimal_Temp, c['Best Temperature Needs']) },
      { label: 'Water & Summer Irrigation', val: joinUnique([formatSemicolonList(moisture), n.Moisture_Notes, n.Summer_Watering], ' · '), leadTokens: formatSemicolonList(moisture), noteVal: joinUnique([n.Moisture_Notes, n.Summer_Watering], ' · '), smartTokens: true, filterKey: 'water' },
      { label: 'Drought Tolerance', val: pickFirst(n.Drought_Tolerance, x.Drought_Tolerance, c['Drought Tolerance']), tokens: true, filterKey: 'drought' },
      { label: 'Soil Texture & Preferences', val: joinUnique([soilQuick, n.Soil_Preferences_Narrative], '; '), leadTokens: soilQuick, noteVal: n.Soil_Preferences_Narrative, tokens: !isPopulated(n.Soil_Preferences_Narrative), filterKey: 'soil' },
      { label: 'Soil Drainage', val: pickFirst(x.Supplemental_Soil_Drainage, c['Drainage']), tokens: true, filterKey: 'drainage' },
      ...(isPopulated(n.USDA_Texture_Class) ? [{
        label: 'Soil & Container Media',
        val: joinUnique([
          n.USDA_Texture_Class + ' (' + n.Ideal_Sand_Pct + '% Sand / ' + n.Ideal_Silt_Pct + '% Silt / ' + n.Ideal_Clay_Pct + '% Clay)',
          n.Container_Media_Mix
        ], ' · '),
        html: (() => {
          const sand = Math.max(0, Number(n.Ideal_Sand_Pct) || 0);
          const silt = Math.max(0, Number(n.Ideal_Silt_Pct) || 0);
          const clay = Math.max(0, Number(n.Ideal_Clay_Pct) || 0);
          const tier = String(n.Soil_Media_Evidence_Tier || '');
          const isT1 = /^Tier 1/i.test(tier);
          const isT2 = /^Tier 2/i.test(tier);
          const tierCls = isT1 ? 'fe-media-tier-pill--t1' : (isT2 ? 'fe-media-tier-pill--t2' : 'fe-media-tier-pill--t3');
          const tierLabel = isT1 ? 'Published Ratio' : (isT2 ? 'Published Protocol' : 'Guild Standard');
          const srcLabel = String(n.Soil_Media_Protocol_Source || 'Primary Source');
          const srcUrl = String(n.Soil_Media_Protocol_URL || '').trim();
          const mixText = isT1 && isPopulated(n.Published_Media_Ratio_Pct)
            ? '<strong>Published ratio:</strong> ' + esc(n.Published_Media_Ratio_Pct) + (isPopulated(n.Container_Guild) ? ' <span style="color:#4b5c52;">(' + esc(n.Container_Guild) + ')</span>' : '')
            : '<strong>Container guild (' + esc(n.Container_Guild || 'Standard PNW Mix') + '):</strong> ' + esc(n.Container_Media_Mix || '');
          const quoteHtml = isPopulated(n.Soil_Media_Protocol_Quote)
            ? '<p class="fe-soil-media-quote">"' + esc(String(n.Soil_Media_Protocol_Quote).slice(0, 260)) + (String(n.Soil_Media_Protocol_Quote).length > 260 ? '…' : '') + '"</p>'
            : '';
          const citeLinks = [];
          if (/^https?:\/\//i.test(srcUrl)) {
            citeLinks.push('<a href="' + esc(srcUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(srcLabel) + '</a>');
          }
          citeLinks.push('<a href="https://www.nrcs.usda.gov/resources/education-and-teaching-materials/soil-texture-calculator" target="_blank" rel="noopener noreferrer">USDA NRCS Soil Texture Triangle</a>');
          return '<div class="fe-soil-media-card">' +
            '<div class="fe-soil-media-head"><strong>In-ground target: ' + esc(n.USDA_Texture_Class) + '</strong><span class="fe-media-tier-pill ' + tierCls + '">' + esc(tierLabel) + '</span></div>' +
            '<div class="fe-texture-bar" role="img" aria-label="In-ground soil texture: ' + sand + '% sand, ' + silt + '% silt, ' + clay + '% clay">' +
              '<div class="fe-texture-seg--sand" style="width:' + sand + '%"></div>' +
              '<div class="fe-texture-seg--silt" style="width:' + silt + '%"></div>' +
              '<div class="fe-texture-seg--clay" style="width:' + clay + '%"></div>' +
            '</div>' +
            '<div class="fe-texture-legend">' +
              '<span><i class="fe-texture-swatch fe-texture-seg--sand" aria-hidden="true"></i>Sand ' + sand + '%</span>' +
              '<span><i class="fe-texture-swatch fe-texture-seg--silt" aria-hidden="true"></i>Silt ' + silt + '%</span>' +
              '<span><i class="fe-texture-swatch fe-texture-seg--clay" aria-hidden="true"></i>Clay ' + clay + '%</span>' +
            '</div>' +
            '<div class="fe-soil-media-mix">' + mixText + '</div>' +
            quoteHtml +
            '<div class="fe-soil-media-cites">' + citeLinks.join('') + '</div>' +
          '</div>';
        })()
      }] : []),
      { label: 'Soil pH & CaCO₃', val: joinUnique([phFormatted, n.CaCO3_Tolerance ? 'CaCO₃: ' + n.CaCO3_Tolerance : '', c['CaCO3 Tolerance'] ? 'CaCO₃: ' + c['CaCO3 Tolerance'] : ''], ' · '), smartTokens: true },
      { label: 'Coastal / Salinity Tolerance', val: pickFirst(n.Salinity_Coastal_Tolerance, x.Salinity_Coastal_Tolerance), tokens: true, filterKey: 'salinity' },
      { label: 'Mycorrhizal Association', val: n.Mycorrhizal_Association },
      { label: 'Nutrient Profile (N-P-K-Ca)', val: joinUnique([
        c['Nutrient Feeding Type'] ? 'Feeding: ' + c['Nutrient Feeding Type'] : '',
        c['Nitrogen'] ? 'N: ' + c['Nitrogen'] : '',
        c['Phosphorus'] ? 'P: ' + c['Phosphorus'] : '',
        c['Potassium'] ? 'K: ' + c['Potassium'] : '',
        c['Calcium'] ? 'Ca: ' + c['Calcium'] : '',
        c['Nitrogen Concentration (Legumes)'] ? 'Legume N: ' + c['Nitrogen Concentration (Legumes)'] : ''
      ], ' · ') },
      { label: 'Climate & Hardiness Zones', val: joinUnique([
        hardiness ? 'Canada: ' + hardiness : '',
        x.Supplemental_Heat_Zones ? 'Heat: ' + x.Supplemental_Heat_Zones : '',
        x.Supplemental_Climate_Zones ? 'Climate: ' + x.Supplemental_Climate_Zones : '',
        x.Supplemental_Sunset_zones ? 'Sunset: ' + x.Supplemental_Sunset_zones : ''
      ], '; '), tokens: true },
      { label: 'Spacing & Size Notes', val: joinUnique([x.Supplemental_Spacing, c['Spacing'], x.Supplemental_Size], ' · ') },
      { label: 'Maintenance & Ease of Care', val: joinUnique([n.Maintenance_Level, x.Maintenance_Level, c['Maintenance'], x.Supplemental_Ease_of_care], '; '), smartTokens: true, filterKey: 'maint' },
      { label: 'Tolerances', val: x.Supplemental_Tolerances, tokens: true },
      { label: 'Deer Resistance', val: deerRes, smartTokens: true, filterKey: 'deer' },
      {
        label: 'Site Suitability',
        val: joinUnique([
          n.Container_Suitability ? 'Containers: ' + n.Container_Suitability : '',
          pickFirst(n.Erosion_Slope_Control, x.Erosion_Slope_Control) ? 'Slope/Erosion: ' + pickFirst(n.Erosion_Slope_Control, x.Erosion_Slope_Control) : '',
          n.Foot_Traffic_Lawn_Use ? 'Foot Traffic: ' + n.Foot_Traffic_Lawn_Use : '',
          c['Cover Crop Use'] ? 'Cover Crop: ' + c['Cover Crop Use'] : ''
        ], ' · '),
        html: (() => {
          const containerVal = String(n.Container_Suitability || '').trim();
          const erosionVal = String(pickFirst(n.Erosion_Slope_Control, x.Erosion_Slope_Control) || '').trim();
          const footVal = String(n.Foot_Traffic_Lawn_Use || '').trim();
          const coverVal = String(c['Cover Crop Use'] || '').trim();
          const pills = [];
          const notes = [];
          const addPill = (label, filterVal) => {
            const v = filterVal || label;
            pills.push('<button type="button" class="fe-token-pill" data-filter-key="site" data-filter-val="' + esc(v) + '" title="Filter Flora Explorer by ' + esc(label) + '">' + esc(label) + '</button>');
          };
          if (containerVal) {
            addPill('Container-friendly');
            if (!/^container[-\s]?friendly\.?$/i.test(containerVal)) {
              notes.push('<strong>Containers:</strong> ' + esc(containerVal));
            }
          }
          if (erosionVal) {
            addPill('Slope & Bank Stabilization');
            const extraErosion = erosionVal.replace(/^slope\s*&\s*bank\s*stabilization\.?\s*/i, '').trim();
            if (extraErosion) {
              notes.push('<strong>Slope &amp; Erosion:</strong> ' + esc(extraErosion));
            }
          }
          if (footVal) {
            if (/tolerates\s+light|turf\s+alternative/i.test(footVal)) {
              addPill('Light Foot Traffic');
              addPill('Turf Alternative');
            } else if (/not\s+suited\s+for\s+heavy\s+foot\s+traffic/i.test(footVal)) {
              addPill('Low Foot Traffic');
              addPill('Beds, Meadows & Borders');
            }
            notes.push('<strong>Foot Traffic:</strong> ' + esc(footVal));
          }
          if (coverVal) {
            addPill('Cover Crop');
            if (!/^yes\.?$/i.test(coverVal)) {
              notes.push('<strong>Cover Crop:</strong> ' + esc(coverVal));
            }
          }
          if (!pills.length && !notes.length) return '';
          const blocks = [];
          if (pills.length) blocks.push('<div class="fe-pill-list">' + pills.join('') + '</div>');
          if (notes.length) blocks.push('<p class="fe-structured-sub">' + notes.join(' &middot; ') + '</p>');
          return '<div class="fe-structured-block">' + blocks.join('') + '</div>';
        })()
      }
    ].filter(r => isPopulated(r.val));

    // Structured renderers for Natural Habitat, Plant Communities, and Successional/Fire Ecology
    function buildHabitatHtml(narrative, habitatTags, siteType) {
      const blocks = [];
      const cleanProse = dedupeSentences(narrative);
      if (cleanProse) {
        blocks.push('<p class="fe-structured-prose">' + esc(cleanProse) + '</p>');
      }
      const tagRaw = joinUnique([habitatTags, siteType], '; ');
      if (tagRaw) {
        const seen = new Set();
        const chips = [];
        tagRaw.split(/\s*;\s*/).forEach(t => {
          const s = t.trim().replace(/\.$/, '');
          if (!s) return;
          const k = s.toLowerCase();
          if (seen.has(k)) return;
          seen.add(k);
          chips.push('<button type="button" class="fe-token-pill" data-filter-q="' + esc(s) + '" title="Find plants matching ' + esc(s) + '">' + esc(s) + '</button>');
        });
        if (chips.length) {
          blocks.push('<div class="fe-pill-list">' + chips.join('') + '</div>');
        }
      }
      return blocks.length ? '<div class="fe-structured-block">' + blocks.join('') + '</div>' : '';
    }

    function buildCommunitiesHtml(rawVals) {
      const combined = joinUnique(rawVals, '; ');
      if (!combined) return '';
      const chips = [];
      const notes = [];
      const seen = new Set();
      combined.split(/\s*;\s*/).forEach(part => {
        const trimmed = part.trim();
        if (!trimmed) return;
        const cleanChip = trimmed.replace(/\.$/, '').trim();
        const key = cleanChip.toLowerCase();
        if (!key || seen.has(key)) return;
        seen.add(key);
        if (isCleanChipText(cleanChip)) {
          const q = cleanChip.replace(/\s*\([^)]*\)\s*/g, ' ').trim() || cleanChip;
          chips.push('<button type="button" class="fe-token-pill" data-filter-q="' + esc(q) + '" title="Find plants matching ' + esc(q) + '">' + esc(cleanChip) + '</button>');
        } else {
          notes.push(trimmed);
        }
      });
      const blocks = [];
      if (chips.length) blocks.push('<div class="fe-pill-list">' + chips.join('') + '</div>');
      if (notes.length) blocks.push('<p class="fe-structured-sub">' + esc(dedupeSentences(notes.join(' '))) + '</p>');
      return blocks.length ? '<div class="fe-structured-block">' + blocks.join('') + '</div>' : '';
    }

    function buildSuccessionFireHtml(succRole, fireEco) {
      const sClean = dedupeSentences(succRole);
      const fClean = dedupeSentences(fireEco);
      if (!sClean && !fClean) return '';
      const sNorm = sClean.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const fNorm = fClean.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const blocks = [];
      if (sClean && fClean) {
        if (sNorm === fNorm || (fNorm.length > 25 && sNorm.includes(fNorm))) {
          blocks.push('<p class="fe-structured-prose">' + esc(sClean) + '</p>');
        } else if (sNorm.length > 25 && fNorm.includes(sNorm)) {
          blocks.push('<p class="fe-structured-prose">' + esc(fClean) + '</p>');
        } else {
          blocks.push('<p class="fe-structured-sub"><strong>Successional Role:</strong> ' + esc(sClean) + '</p>');
          blocks.push('<p class="fe-structured-sub"><strong>Fire Ecology:</strong> ' + esc(fClean) + '</p>');
        }
      } else if (sClean) {
        blocks.push('<p class="fe-structured-prose">' + esc(sClean) + '</p>');
      } else {
        blocks.push('<p class="fe-structured-sub"><strong>Fire Ecology:</strong> ' + esc(fClean) + '</p>');
      }
      return '<div class="fe-structured-block">' + blocks.join('') + '</div>';
    }

    const habitatVal = joinUnique([n.Natural_Habitat_Narrative, n.Habitat_Tags, x.Supplemental_Site_type], ' — ');
    const communitiesVal = joinUnique([n.Plant_Guild_Associations, x.Supplemental_Plant_communities, x.Supplemental_Simplified_plant_communities], '; ');
    const succFireVal = joinUnique([n.Successional_Role, n.Fire_Ecology], ' · ');

    // Section 3: Habitat, Range & BC Ecology
    const ecologyRows = [
      { label: 'Origin / Native Range', val: joinUnique([n.Origin_BC, plant.originBC, c['Origin'], x.Supplemental_Native_Region], '; '), tokens: true, filterKey: 'origin' },
      { label: 'BC Conservation Status', val: cdcStatus, tokens: true, filterKey: 'cdc' },
      { label: 'BC Regional Range', val: n.BC_Regional_Range, tokens: true },
      { label: 'Biogeoclimatic Zone', val: n.Biogeoclimatic_Zone, tokens: true },
      { label: 'Elevation Belts', val: n.Elevation_Belts_Range, tokens: true },
      { label: 'Natural Habitat', val: habitatVal, html: buildHabitatHtml(n.Natural_Habitat_Narrative, n.Habitat_Tags, x.Supplemental_Site_type) },
      { label: 'Plant Communities & Guilds', val: communitiesVal, html: buildCommunitiesHtml([n.Plant_Guild_Associations, x.Supplemental_Plant_communities, x.Supplemental_Simplified_plant_communities]) },
      { label: 'Successional Role & Fire Ecology', val: succFireVal, html: buildSuccessionFireHtml(n.Successional_Role, n.Fire_Ecology) },
      { label: 'Special Ecological Niche', val: n.Special_Ecological_Niche },
      { label: 'Present Subtaxa in BC', val: n.Present_Subtaxa_BC },
      { label: 'Saanich Study Data', val: n.Saanich_Study_Data }
    ].filter(r => isPopulated(r.val) || isPopulated(r.html));

    const TAXON_COMMON_BY_LATIN = {
      // Beneficial Predators & Parasitoids
      'adalia bipunctata': 'Two-spotted Ladybird',
      'aphelinus abdominalis': 'Aphid Parasitoid Wasp',
      'aphidius colemani': 'Aphid Parasitoid Wasp',
      'aphidius ervi': 'Large Aphid Parasitoid',
      'aphidius matricariae': 'Green Peach Aphid Parasitoid',
      'aphidoletes aphidimyza': 'Aphid Predatory Midge',
      'chrysoperla carnea': 'Common Green Lacewing',
      'chrysoperla rufilabris': 'Green Lacewing',
      'coleomegilla maculata': 'Pink Spotted Lady Beetle',
      'dicyphus hesperus': 'Mirid Predatory Bug',
      'feltiella acarisuga': 'Spider Mite Gall Midge',
      'macrolophus pygmaeus': 'Predatory Mirid Bug',
      'mesoseiulus longipes': 'Predatory Mite',
      'phytoseiulus persimilis': 'Spider Mite Predator Mite',
      'neoseiulus californicus': 'Californicus Predatory Mite',
      'amblyseius swirskii': 'Swirskii Predatory Mite',
      'amblyseius cucumeris': 'Thrips Predatory Mite',
      'delphastus catalinae': 'Whitefly Predator Beetle',
      'encarsia formosa': 'Whitefly Parasitoid Wasp',
      'eretmocerus eremicus': 'Whitefly Parasitoid Wasp',
      'eretmocerus mundus': 'Sweetpotato Whitefly Parasitoid',
      'cotesia marginiventris': 'Caterpillar Parasitoid Wasp',
      'nabis americoferus': 'Common Damsel Bug',
      'podisus maculiventris': 'Spined Soldier Bug',
      'trichogramma brassicae': 'Egg Parasitoid Wasp',
      'trichogramma pretiosum': 'Egg Parasitoid Wasp',
      'dacnusa sibirica': 'Leafminer Parasitoid Wasp',
      'diglyphus isaea': 'Leafminer Parasitoid Wasp',
      'nesidiocoris tenuis': 'Predatory Mirid Bug',
      'orius insidiosus': 'Minute Pirate Bug',
      'cryptolaemus montrouzieri': 'Mealybug Destroyer',
      'hippodamia convergens': 'Convergent Lady Beetle',
      'steinernema feltiae': 'Beneficial Nematode',
      'heterorhabditis bacteriophora': 'Beneficial Nematode',
      // Pests (Latin -> Common)
      'agrotis ipsilon': 'Black Cutworm',
      'phthorimaea operculella': 'Potato Tuber Moth',
      'leucinodes orbonalis': 'Eggplant Fruit & Shoot Borer',
      'herpetogramma bipunctalis': 'Southern Beet Webworm',
      'rhectocraspeda periusalis': 'Eggplant Webworm',
      'symmetrischema striatella': 'Solanaceous Fruit Borer',
      'symmetrischema tangolias': 'Andean Potato Tuber Moth',
      'keiferia lycopersicella': 'Tomato Pinworm',
      'manduca sexta': 'Tobacco Hornworm',
      'manduca quinquemaculata': 'Tomato Hornworm',
      'manduca quinquemaculatus': 'Tomato Hornworm',
      'rhamphura altisierrae': 'Solanaceous Scythridid Moth',
      'lineodes integra': 'Eggplant Leafroller',
      'helicoverpa zea': 'Corn Earworm / Tomato Fruitworm',
      'leptinotarsa decemlineata': 'Colorado Potato Beetle'
    };

    const TAXON_LATIN_BY_COMMON = {
      // Pests (Common -> Latin)
      'aphid': ['Aphidoidea', 'Aphid'],
      'aphids': ['Aphidoidea', 'Aphids'],
      'spider mite': ['Tetranychidae', 'Spider Mite'],
      'spider mites': ['Tetranychidae', 'Spider Mites'],
      'whitefly': ['Aleyrodidae', 'Whitefly'],
      'whiteflies': ['Aleyrodidae', 'Whiteflies'],
      'caterpillar': ['Lepidoptera', 'Caterpillar'],
      'caterpillars': ['Lepidoptera', 'Caterpillars'],
      'thrips': ['Thysanoptera', 'Thrips'],
      'leafminer': ['Agromyzidae', 'Leafminer'],
      'leafminers': ['Agromyzidae', 'Leafminers'],
      'mealybug': ['Pseudococcidae', 'Mealybug'],
      'mealybugs': ['Pseudococcidae', 'Mealybugs'],
      'scale insect': ['Coccoidea', 'Scale Insect'],
      'scale': ['Coccoidea', 'Scale Insect'],
      'asparagus beetle': ['Crioceris asparagi', 'Asparagus Beetle'],
      'cabbage maggot': ['Delia radicum', 'Cabbage Maggot'],
      'flea beetle': ['Alticini', 'Flea Beetle'],
      'tomato hornworm': ['Manduca quinquemaculata', 'Tomato Hornworm'],
      'tomato hornworms': ['Manduca quinquemaculata', 'Tomato Hornworm'],
      'colorado potato beetle': ['Leptinotarsa decemlineata', 'Colorado Potato Beetle'],
      'slug': ['Gastropoda', 'Slug'],
      'slugs': ['Gastropoda', 'Slugs'],
      'fungus gnat': ['Sciaridae', 'Fungus Gnat'],
      'fungus gnats': ['Sciaridae', 'Fungus Gnats'],
      'root-knot nematode': ['Meloidogyne spp.', 'Root-knot Nematode'],
      // Diseases (Common -> Latin)
      'black spot': ['Diplocarpon rosae', 'Black Spot'],
      'early blight': ['Alternaria solani', 'Early Blight'],
      'late blight': ['Phytophthora infestans', 'Late Blight'],
      'powdery mildew': ['Erysiphales', 'Powdery Mildew'],
      'downy mildew': ['Peronosporaceae', 'Downy Mildew'],
      'gray mold': ['Botrytis cinerea', 'Gray Mold'],
      'grey mould': ['Botrytis cinerea', 'Gray Mold'],
      'botrytis': ['Botrytis cinerea', 'Gray Mold'],
      'fusarium wilt': ['Fusarium oxysporum', 'Fusarium Wilt'],
      'verticillium wilt': ['Verticillium dahliae', 'Verticillium Wilt'],
      'clubroot': ['Plasmodiophora brassicae', 'Clubroot'],
      'rust': ['Pucciniales', 'Rust'],
      'septoria leaf spot': ['Septoria lycopersici', 'Septoria Leaf Spot'],
      'anthracnose': ['Colletotrichum spp.', 'Anthracnose'],
      'damping-off': ['Pythium / Rhizoctonia spp.', 'Damping-off'],
      'root rot': ['Phytophthora / Pythium spp.', 'Root Rot'],
      'blossom end rot': ['Physiological (Ca deficiency)', 'Blossom End Rot']
    };

    function formatTaxonHtml(rawName) {
      const clean = cleanDisplayTypos(rawName).trim();
      if (!clean) return '';
      const low = clean.toLowerCase();
      const baseBinom = low.replace(/\s+(?:spp?\.|subsp\.\s+[a-z-]+|var\.\s+[a-z-]+)$/i, '').trim();
      const genusKey = baseBinom.split(/\s+/)[0] || '';
      const isLatinLike = /^[A-Z][a-z]+\s+[a-z][a-z-]+(?:\s+(?:spp?\.|subsp\.\s+[a-z-]+|var\.\s+[a-z-]+))?$/.test(clean)
        || /^[A-Z][a-z]+\s+spp?\.?$/.test(clean);
      const knownCommon =
        TAXON_COMMON_BY_LATIN[low] ||
        (_insectCommonMap && _insectCommonMap[low]) ||
        (baseBinom && _insectCommonMap && _insectCommonMap[baseBinom]) ||
        (isLatinLike && genusKey && _insectCommonMap && _insectCommonMap[genusKey]) ||
        '';
      if (knownCommon) {
        return '<em>' + esc(clean) + '</em> <span class="fe-taxon-common">(' + esc(knownCommon) + ')</span>';
      }
      if (TAXON_LATIN_BY_COMMON[low]) {
        const pair = TAXON_LATIN_BY_COMMON[low];
        return '<em>' + esc(pair[0]) + '</em> <span class="fe-taxon-common">(' + esc(pair[1]) + ')</span>';
      }
      // Handle "Flea Beetle on Cole Crops" -> standardize leading pest name + keep trailing context
      const onMatch = clean.match(/^(.+?)\s+(on\s+.+)$/i);
      if (onMatch && TAXON_LATIN_BY_COMMON[onMatch[1].trim().toLowerCase()]) {
        const pair = TAXON_LATIN_BY_COMMON[onMatch[1].trim().toLowerCase()];
        return '<em>' + esc(pair[0]) + '</em> <span class="fe-taxon-common">(' + esc(pair[1]) + ' ' + esc(onMatch[2].trim()) + ')</span>';
      }
      // Standardize any Latin binomial (Genus species) into italics consistently across all pages
      if (/^[A-Z][a-z]+\s+[a-z][a-z-]+(?:\s+(?:spp?\.|subsp\.\s+[a-z]+|var\.\s+[a-z]+))?$/.test(clean)) {
        return '<em>' + esc(clean) + '</em>';
      }
      return esc(clean);
    }

    function renderPairedLepidopteraList(commonRaw, sciRaw) {
      const commons = splitTokens(commonRaw || '');
      const scis = splitTokens(sciRaw || '');
      if (!commons.length && !scis.length) return '';
      const items = [];
      const maxPaired = Math.min(commons.length, scis.length);
      for (let i = 0; i < maxPaired; i++) {
        items.push({ sci: scis[i], common: commons[i] });
      }
      for (let i = maxPaired; i < scis.length; i++) {
        items.push({ sci: scis[i], common: '' });
      }
      for (let i = maxPaired; i < commons.length; i++) {
        items.push({ sci: '', common: commons[i] });
      }
      return '<div class="fe-pill-list" data-wcpp-no-autolink="1">' + items.map(it => {
        if (it.sci && it.common) {
          return '<button type="button" class="fe-token-pill" data-insect-latin="' + esc(it.sci) + '" data-filter-q="' + esc(it.sci) + '" title="View insect profile &amp; host plants for ' + esc(it.sci) + '"><em>' + esc(it.sci) + '</em> <span class="fe-taxon-common">(' + esc(it.common) + ')</span></button>';
        }
        const label = it.sci || it.common;
        return '<button type="button" class="fe-token-pill" data-insect-latin="' + esc(label) + '" data-filter-q="' + esc(label) + '" title="View insect profile &amp; host plants for ' + esc(label) + '">' + formatTaxonHtml(label) + '</button>';
      }).join('') + '</div>';
    }

    function renderWildlifeBrowseHtml(raw) {
      const s = String(raw || '').replace(/\/\.\s*$/, '.').trim();
      if (!s) return '';
      // If formatted as "Animal 1, Animal 2, Animal 3. Ecological note..." split leading list into clickable tokens
      const dotIdx = s.indexOf('.');
      const lead = dotIdx > 0 ? s.slice(0, dotIdx).trim() : s;
      const rest = dotIdx > 0 ? s.slice(dotIdx + 1).trim() : '';
      const parts = lead.split(/\s*[,;]\s*/).map(x => x.trim()).filter(Boolean);
      if (parts.length >= 2 && parts.every(p => p.length <= 36)) {
        const pills = '<div class="fe-pill-list">' + parts.map(p =>
          '<button type="button" class="fe-token-pill" data-filter-q="' + esc(p) + '" title="Find plants used by ' + esc(p) + '">' + esc(p) + '</button>'
        ).join('') + '</div>';
        return '<div class="fe-structured-block">' + pills + (rest ? '<p class="fe-structured-prose" style="margin-top:6px;">' + esc(rest) + '</p>' : '') + '</div>';
      }
      return '<p class="fe-structured-prose">' + esc(s) + '</p>';
    }

    function cleanDisplayTypos(s) {
      return String(s || '')
        .replace(/\bTomato ornworm\b/gi, 'Tomato Hornworm')
        .replace(/\bBorderop\b/gi, 'Border crop')
        .replace(/\bFlea Beatle\b/gi, 'Flea Beetle')
        .replace(/\bCole Cropa\b/gi, 'Cole Crops');
    }

    function renderPestSiteList(raw) {
      const s = cleanDisplayTypos(raw).trim();
      if (!s) return '';
      const entries = s.split(/\s*;\s*/).map(x => x.trim()).filter(Boolean);
      if (!entries.length) return '';
      return '<div class="fe-pest-list" data-wcpp-no-autolink="1">' + entries.map(entry => {
        const idx = entry.indexOf(':');
        if (idx > 0) {
          const sp = entry.slice(0, idx).trim();
          const site = entry.slice(idx + 1).trim();
          return '<div class="fe-pest-chip">' +
            '<button type="button" class="fe-token-pill fe-pest-sp-btn" data-filter-q="' + esc(sp) + '" title="Find plants associated with ' + esc(sp) + '">' + formatTaxonHtml(sp) + '</button>' +
            (site ? '<span class="fe-pest-site">' + esc(site) + '</span>' : '') +
          '</div>';
        }
        return '<button type="button" class="fe-token-pill" data-filter-q="' + esc(entry) + '" title="Find plants matching ' + esc(entry) + '">' + formatTaxonHtml(entry) + '</button>';
      }).join('') + '</div>';
    }

    const BEE_GROUP_MAP = [
      { re: /\bBumblebees\b/i, family: 'Apidae', familyLabel: 'Apidae (Bumble Bees)', species: [
        { latin: 'Bombus occidentalis', common: 'Western Bumble Bee' },
        { latin: 'Bombus vosnesenskii', common: 'Yellow-faced Bumble Bee' },
        { latin: 'Bombus mixtus', common: 'Fuzzy-horned Bumble Bee' }
      ]},
      { re: /\bMason\s*&\s*Orchard\s*Bees\b/i, family: 'Megachilidae', familyLabel: 'Megachilidae (Mason & Orchard Bees)', species: [
        { latin: 'Osmia lignaria', common: 'Blue Orchard Bee' },
        { latin: 'Osmia spp.', common: 'Mason Bees' }
      ]},
      { re: /\bLeafcutter\s*&\s*Resin\s*Bees\b/i, family: 'Megachilidae', familyLabel: 'Megachilidae (Leafcutter & Resin Bees)', species: [
        { latin: 'Megachile spp.', common: 'Leafcutter & Resin Bees' }
      ]},
      { re: /\bMining\s*&\s*Digger\s*Bees\b/i, family: 'Andrenidae', familyLabel: 'Andrenidae (Mining Bees)', extraFamilies: [{ family: 'Colletidae', familyLabel: 'Colletidae (Cellophane Bees)' }], species: [
        { latin: 'Andrena spp.', common: 'Mining Bees' },
        { latin: 'Colletes spp.', common: 'Cellophane Bees' }
      ]},
      { re: /\bSweat\s*Bees\b/i, family: 'Halictidae', familyLabel: 'Halictidae (Sweat Bees)', species: [
        { latin: 'Halictus spp.', common: 'Furrow Sweat Bees' },
        { latin: 'Lasioglossum spp.', common: 'Sweat Bees' }
      ]},
      { re: /\bLong-horned\s*&\s*Sunflower\s*Bees\b/i, family: 'Apidae', familyLabel: 'Apidae (Long-horned Bees)', species: [
        { latin: 'Melissodes spp.', common: 'Long-horned Bees' }
      ]},
      { re: /\bSmall\s*Carpenter\s*Bees\b/i, family: 'Apidae', familyLabel: 'Apidae (Small Carpenter Bees)', species: [
        { latin: 'Ceratina spp.', common: 'Small Carpenter Bees' }
      ]},
      { re: /\bGeneralist\s*BC\s*Native\s*Bees\b/i, family: 'Apidae', familyLabel: 'Apidae (Bumble Bees)', extraFamilies: [{ family: 'Andrenidae', familyLabel: 'Andrenidae (Mining Bees)' }, { family: 'Halictidae', familyLabel: 'Halictidae (Sweat Bees)' }], species: [
        { latin: 'Bombus spp.', common: 'Bumble Bees' },
        { latin: 'Andrena spp.', common: 'Mining Bees' },
        { latin: 'Halictus spp.', common: 'Sweat Bees' }
      ]}
    ];

    function parseBeeVisitors(raw) {
      const s = cleanDisplayTypos(raw).trim();
      const families = [];
      const famSeen = new Set();
      const species = [];
      const spSeen = new Set();
      const notes = [];
      if (!s) return { families, species, notes };

      if (/^Wind-/i.test(s)) {
        notes.push(s);
        return { families, species, notes };
      }

      const addFam = (fam, label) => {
        if (!famSeen.has(fam)) {
          famSeen.add(fam);
          families.push({ family: fam, label });
        }
      };
      const addSp = (latin, common) => {
        const key = latin.toLowerCase();
        if (!spSeen.has(key)) {
          spSeen.add(key);
          species.push({ latin, common });
        }
      };

      const parts = s.split(/\s*;\s*/).map(x => x.trim()).filter(Boolean);
      parts.forEach(part => {
        const matched = BEE_GROUP_MAP.find(g => g.re.test(part));
        if (matched) {
          addFam(matched.family, matched.familyLabel);
          if (matched.extraFamilies) matched.extraFamilies.forEach(ef => addFam(ef.family, ef.familyLabel));
          matched.species.forEach(sp => addSp(sp.latin, sp.common));
        } else {
          notes.push(part);
        }
      });
      return { families, species, notes };
    }

    function renderBeeFamiliesHtml(parsed) {
      if (!parsed || !parsed.families.length) return '';
      return '<div class="fe-pill-list" data-wcpp-no-autolink="1">' + parsed.families.map(f =>
        '<button type="button" class="fe-token-pill" data-filter-q="' + esc(f.family) + '" title="Find plants visited by ' + esc(f.label) + '">' + esc(f.label) + '</button>'
      ).join('') + '</div>';
    }

    function renderBeeVisitorsHtml(parsed) {
      if (!parsed || (!parsed.species.length && !parsed.notes.length)) return '';
      let out = '';
      if (parsed.species.length) {
        out += '<div class="fe-pill-list" data-wcpp-no-autolink="1">' + parsed.species.map(sp => {
          const q = sp.latin.replace(/\s+spp\.?$/i, '').trim();
          const labelHtml = '<em>' + esc(sp.latin) + '</em>' + (sp.common ? ' <span class="fe-taxon-common">(' + esc(sp.common) + ')</span>' : '');
          return '<button type="button" class="fe-token-pill" data-insect-latin="' + esc(sp.latin) + '" data-filter-q="' + esc(q) + '" title="View bee profile &amp; visited plants for ' + esc(sp.latin) + '">' + labelHtml + '</button>';
        }).join('') + '</div>';
      }
      if (parsed.notes.length) {
        out += '<div class="fe-host-context">' + parsed.notes.map(esc).join('; ') + '</div>';
      }
      return out;
    }

    const INSECT_FAMILY_COMMON = {
      Papilionidae: 'Swallowtails',
      Nymphalidae: 'Brush-footed Butterflies',
      Pieridae: 'Whites & Sulphurs',
      Lycaenidae: 'Blues & Hairstreaks',
      Hesperiidae: 'Skippers',
      Noctuidae: 'Owlet Moths',
      Geometridae: 'Geometer Moths',
      Tortricidae: 'Leafroller Moths',
      Oecophoridae: 'Concealer Moths',
      Pyralidae: 'Snout Moths',
      Gelechiidae: 'Twirler Moths',
      Elachistidae: 'Grass-miner Moths',
      Coleophoridae: 'Casebearer Moths',
      Arctiidae: 'Tiger Moths',
      Erebidae: 'Tiger & Underwing Moths',
      Pterophoridae: 'Plume Moths',
      Sesiidae: 'Clearwing Moths',
      Lasiocampidae: 'Tent Caterpillars',
      Gracillariidae: 'Leaf Blotch Miners',
      Sphingidae: 'Hawk & Sphinx Moths',
      Saturniidae: 'Giant Silk Moths',
      Notodontidae: 'Prominent Moths',
      Yponomeutidae: 'Ermine Moths',
      Heliozelidae: 'Shield Bearer Moths',
      Crambidae: 'Grass Veneer Moths',
      Depressariidae: 'Flat-body Moths',
      Apidae: 'Bumble & Carpenter Bees',
      Megachilidae: 'Mason & Leafcutter Bees',
      Andrenidae: 'Mining Bees',
      Halictidae: 'Sweat Bees'
    };

    function formatHostSiteNote(rawSite) {
      const t = String(rawSite || '').replace(/^on,\s*/i, '').trim();
      if (!t || /^on$/i.test(t)) return '';
      const low = t.toLowerCase();
      if (low === 'in leaves') return 'larvae mine inside leaves';
      if (low === 'on leaves') return 'larvae feed on foliage';
      if (low === 'in leaves, on leaves' || low === 'on leaves, in leaves') return 'larvae mine & feed on foliage';
      if (low === 'in stems') return 'larvae bore & overwinter in stems';
      if (low === 'in roots') return 'larvae bore in roots';
      if (low === 'in roots/stems' || low === 'in stems/roots') return 'larvae bore in stems & roots';
      if (low === 'on seeds' || low === 'in/on seeds, on seeds') return 'larvae feed on seeds';
      if (low === 'on flowers') return 'larvae feed on flowers';
      if (low === 'on flowers/fruits') return 'larvae feed on flowers & fruits';
      if (low === 'on flowers/leaves') return 'larvae feed on flowers & foliage';
      if (low === 'on flowers/fruits/leaves') return 'larvae feed on flowers, fruits & foliage';
      if (low === 'in fruits/on leaves') return 'larvae feed in fruits & on foliage';
      if (low === 'in rolled leaves') return 'larvae feed in rolled leaves';
      if (low === 'on umbels') return 'larvae feed on flower umbels';
      return 'larvae ' + t;
    }

    function parseHostInsects(raw) {
      const s = cleanDisplayTypos(raw).trim();
      const families = [];
      const famSeen = new Set();
      const items = [];
      if (!s) return { families, items };
      const addFam = (fam) => {
        if (fam && !famSeen.has(fam)) {
          famSeen.add(fam);
          families.push(fam);
        }
      };
      s.split(/\s*;\s*/).map(x => x.trim()).filter(Boolean).forEach(entry => {
        const pm = entry.match(/^([^(]+?)\s*\((.+)\)\s*$/);
        if (pm) {
          const sp = pm[1].trim();
          const note = pm[2].trim();
          let site = '';
          if (note.includes('—')) {
            const idx = note.lastIndexOf('—');
            const left = note.slice(0, idx).trim();
            const right = note.slice(idx + 1).trim();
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
          items.push({ sp, site });
          return;
        }
        const ci = entry.indexOf(':');
        if (ci > 0) {
          items.push({ sp: entry.slice(0, ci).trim(), site: formatHostSiteNote(entry.slice(ci + 1).trim()) });
          return;
        }
        items.push({ sp: entry, site: '' });
      });
      return { families, items };
    }

    function renderHostInsectFamiliesHtml(parsed) {
      if (!parsed || !parsed.families.length) return '';
      return '<div class="fe-pill-list" data-wcpp-no-autolink="1">' + parsed.families.map(fam => {
        const common = INSECT_FAMILY_COMMON[fam] || '';
        const label = common ? esc(fam) + ' <span class="fe-taxon-common">(' + esc(common) + ')</span>' : esc(fam);
        return '<button type="button" class="fe-token-pill" data-filter-q="' + esc(fam) + '" title="Find host plants for ' + esc(fam) + '">' + label + '</button>';
      }).join('') + '</div>';
    }

    function renderHostInsectsList(raw) {
      const parsed = typeof raw === 'string' ? parseHostInsects(raw) : raw;
      if (!parsed || !parsed.items.length) return '';
      const contextHtml = '<div class="fe-host-context">Larval host plant — caterpillars &amp; insect larvae feed on the foliage, flowers, stems, or seeds below. Leaving standing stems and leaf litter over winter protects overwintering eggs, larvae &amp; pupae.</div>';
      const chipsHtml = parsed.items.map(item => {
        if (item.site) {
          return '<div class="fe-pest-chip">' +
            '<button type="button" class="fe-token-pill fe-pest-sp-btn" data-insect-latin="' + esc(item.sp) + '" data-filter-q="' + esc(item.sp) + '" title="View insect profile &amp; host plants for ' + esc(item.sp) + '">' + formatTaxonHtml(item.sp) + '</button>' +
            '<span class="fe-pest-site">' + esc(item.site) + '</span>' +
          '</div>';
        }
        return '<button type="button" class="fe-token-pill" data-insect-latin="' + esc(item.sp) + '" data-filter-q="' + esc(item.sp) + '" title="View insect profile &amp; host plants for ' + esc(item.sp) + '">' + formatTaxonHtml(item.sp) + '</button>';
      }).join('');
      return contextHtml + '<div class="fe-pest-list" data-wcpp-no-autolink="1">' + chipsHtml + '</div>';
    }

    function renderPestDeterredList(raw) {
      const s = cleanDisplayTypos(raw).trim();
      if (!s) return '';
      const parts = splitTokens(s);
      if (!parts.length) return '';
      const icShield = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';
      return '<div class="fe-pill-list" data-wcpp-no-autolink="1">' + parts.map(p =>
        '<button type="button" class="fe-deter-pill" data-filter-q="' + esc(p.replace(/\s+on\s+.+$/i, '').trim()) + '" title="Find plants that deter ' + esc(p) + '">' + icShield + '<span>' + formatTaxonHtml(p) + '</span></button>'
      ).join('') + '</div>';
    }

    function renderBiopesticideCard(raw) {
      const s = cleanDisplayTypos(raw).trim();
      if (!s) return '';
      const icFlask = '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"/><path d="M10 3v6.5L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9.5V3"/></svg>';
      const m = s.match(/^([^(]+?)\s*\((.+)\)\s*$/);
      if (m) {
        const chems = m[1].split(/\s*(?:,|;|\band\b)\s*/i).map(c => c.trim()).filter(Boolean);
        const effect = m[2].trim();
        return '<div class="fe-chem-card">' +
          '<div class="fe-chem-pills">' +
            chems.map(ch => '<button type="button" class="fe-chem-pill" data-filter-q="' + esc(ch) + '" title="Find plants producing ' + esc(ch) + '">' + icFlask + '<span>' + esc(ch) + '</span></button>').join('') +
          '</div>' +
          '<div class="fe-chem-effect">' + esc(effect) + '</div>' +
        '</div>';
      }
      return '<div class="fe-chem-card"><button type="button" class="fe-chem-pill" data-filter-q="' + esc(s) + '" title="Find plants producing ' + esc(s) + '">' + icFlask + '<span>' + esc(s) + '</span></button></div>';
    }

    function renderDiseaseList(raw) {
      const s = cleanDisplayTypos(raw).trim();
      if (!s) return '';
      const parts = splitTokens(s);
      if (!parts.length) return '';
      const icAlert = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
      return '<div class="fe-disease-list" data-wcpp-no-autolink="1">' + parts.map(entry => {
        const m = entry.match(/^([^(]+?)\s*\((.+)\)\s*$/);
        const name = (m ? m[1] : entry).trim();
        const note = m ? m[2].trim() : '';
        return '<div class="fe-disease-card">' +
          '<button type="button" class="fe-disease-badge" data-filter-q="' + esc(name) + '" title="Find plants associated with ' + esc(name) + '">' + icAlert + '<span>' + formatTaxonHtml(name) + '</span></button>' +
          (note ? '<span class="fe-disease-note">' + esc(note) + '</span>' : '') +
        '</div>';
      }).join('') + '</div>';
    }

    function renderBiocontrolByPest(raw) {
      const s = String(raw || '').trim();
      if (!s) return '';
      const groups = [];
      const re = /([^;()]+?)\s*\(([^)]+)\)/g;
      let m;
      while ((m = re.exec(s)) !== null) {
        const pest = m[1].replace(/^[;,\s]+/, '').trim();
        const bios = m[2].split(/[;,]+/).map(b => b.trim()).filter(Boolean);
        if (pest && bios.length) groups.push({ pest, bios });
      }
      if (!groups.length) return esc(s);
      const icBug = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636-2.87L13.637 3.59a1.914 1.914 0 0 0-3.274 0z"/><path d="M12 17h.01"/></svg>';
      const icLeafBio = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>';
      return '<div class="fe-bio-groups" data-wcpp-no-autolink="1">' + groups.map(g =>
        '<div class="fe-bio-group">' +
          '<a class="fe-bio-pest-badge" href="/bios.html?q=' + encodeURIComponent(g.pest) + '" title="View biocontrols for ' + esc(g.pest) + ' in Beneficials &amp; Biocontrol Guide">' + icBug + '<span>' + formatTaxonHtml(g.pest) + '</span></a>' +
          '<div class="fe-bio-pills">' +
            g.bios.map(b =>
              '<a class="fe-bio-pill" href="/bios.html?q=' + encodeURIComponent(b) + '" title="View ' + esc(b) + ' in Beneficials &amp; Biocontrol Guide">' + icLeafBio + '<span>' + formatTaxonHtml(b) + '</span></a>'
            ).join('') +
          '</div>' +
        '</div>'
      ).join('') + '</div>';
    }

    // Section 4: Wildlife, Pollinators & Host Plant Data
    const parsedBees = isPopulated(n.Common_Bee_Visitors) ? parseBeeVisitors(n.Common_Bee_Visitors) : null;
    const hostInsectsRaw = pickFirst(n.Host_Bees_Insects_Damage, c['Host Bees & Insects (Genus species & Damage)']);
    const parsedHostInsects = isPopulated(hostInsectsRaw) ? parseHostInsects(hostInsectsRaw) : null;
    const fungiLinks = (_plantFungiLinksMap && plant && plant.slug && Array.isArray(_plantFungiLinksMap[plant.slug]))
      ? _plantFungiLinksMap[plant.slug]
      : [];
    const renderFungiLinksHtml = (list) => {
      if (!list.length) return '';
      const CAP = 24;
      const pills = list.map((item, idx) => {
        const grp = item.group === 'algae' ? 'algae' : 'fungi';
        const href = '/plants.html?group=' + encodeURIComponent(grp) + '&taxon=' + encodeURIComponent(item.slug);
        const label = item.name
          ? esc(item.name) + ' (<em>' + esc(item.sci) + '</em>)'
          : '<em>' + esc(item.sci) + '</em>';
        const extra = idx >= CAP ? ' hidden data-extra-fungi="1"' : '';
        return '<a class="fe-token-pill" href="' + esc(href) + '"' + extra + '>' + label + '</a>';
      }).join('');
      const toggle = list.length > CAP
        ? '<button type="button" class="fe-token-pill fe-more-toggle" data-toggle-fungi-links aria-expanded="false">Show all ' + list.length + ' species</button>'
        : '';
      return '<div class="fe-pill-list">' + pills + toggle + '</div>';
    };
    const wildlifeRows = [
      { label: 'Pollinators Attracted', val: joinUnique([n.Pollinators, x.Supplemental_Attracts, x.Pollinators, c['Pollinators Attracted']], '; '), tokens: true, filterKey: 'tag' },
      { label: 'Common Bee Families', val: parsedBees && parsedBees.families.length ? parsedBees.families.map(f => f.label).join('; ') : '', html: parsedBees ? renderBeeFamiliesHtml(parsedBees) : '' },
      { label: 'Common Bee Visitors', val: n.Common_Bee_Visitors, html: parsedBees ? renderBeeVisitorsHtml(parsedBees) : '' },
      { label: 'Lepidoptera Host Count', val: isPopulated(n.Total_Lepidoptera_Host_Count) ? n.Total_Lepidoptera_Host_Count + ' butterfly & moth species' : '' },
      { label: 'Lepidoptera Host Genera', val: n.Lepidoptera_Host_Genera, tokens: true, filterKey: 'tag' },
      { label: 'Host Butterflies', val: joinUnique([n.Host_Butterflies_Common, n.Host_Butterflies_Scientific], '; '), html: (isPopulated(n.Host_Butterflies_Common) || isPopulated(n.Host_Butterflies_Scientific)) ? renderPairedLepidopteraList(n.Host_Butterflies_Common, n.Host_Butterflies_Scientific) : '' },
      { label: 'Host Moths', val: joinUnique([n.Host_Moths_Common, n.Host_Moths_Scientific], '; '), html: (isPopulated(n.Host_Moths_Common) || isPopulated(n.Host_Moths_Scientific)) ? renderPairedLepidopteraList(n.Host_Moths_Common, n.Host_Moths_Scientific) : '' },
      { label: 'Bird Interactions', val: String(pickFirst(n.Birds_Interactions, x.Birds_Interactions) || '').replace(/\/\.\s*$/, '.') },
      { label: 'Mammals & Wildlife Browse', val: n.Mammals_Browse_Wildlife, html: isPopulated(n.Mammals_Browse_Wildlife) ? renderWildlifeBrowseHtml(n.Mammals_Browse_Wildlife) : '' },
      { label: 'Natural Predators Attracted', val: c['Natural Predators Attracted'], tokens: true, filterKey: 'tag' },
      { label: 'Host Insect Families', val: parsedHostInsects && parsedHostInsects.families.length ? parsedHostInsects.families.join('; ') : '', html: parsedHostInsects ? renderHostInsectFamiliesHtml(parsedHostInsects) : '' },
      { label: 'Host Bees & Insects', val: hostInsectsRaw, html: parsedHostInsects ? renderHostInsectsList(parsedHostInsects) : '' },
      { label: 'Associated BC Fungi & Algae', val: fungiLinks.length ? fungiLinks.map(e => e.name || e.sci).join('; ') : '', html: fungiLinks.length ? renderFungiLinksHtml(fungiLinks) : '' }
    ].filter(r => isPopulated(r.val) || isPopulated(r.html));

    // Section 5: Companion Planting & Garden IPM
    const companionRows = [
      { label: 'Companion Plants', val: joinUnique([n.Companion_Plants, c['Companion Plants']], ', '), linkable: true },
      { label: 'Improves Growth / Flavour', val: c['Companion Plants to Improve Growth/Vigor and/or Flavour'], linkable: true },
      { label: 'Improves Yield', val: c['Companion Plants to Improve Yield'], linkable: true },
      { label: 'Improves Soil', val: c['Companion Plants to Improve Soil'], linkable: true },
      { label: 'Provides / Improves Shade', val: c['Companion Plants to Improve Shade'], linkable: true },
      { label: 'Repels / Deters Pests', val: c['Companion Plants to Repel/Deter Harmful Insects'], linkable: true },
      { label: 'Traps Harmful Insects', val: c['Companion Plants to Trap Harmful Insects'], linkable: true },
      { label: 'Attracts Beneficial Predators', val: c['Companion Plants to Attract Beneficial Natural Predators'], linkable: true },
      { label: 'Increases Pollination', val: c['Companion Plants to Increase Pollination'], linkable: true },
      { label: 'Container Companions', val: c['Companion Plants in Containers'], linkable: true },
      { label: 'Worst Companions (Avoid)', val: c['Worst Companion Plants'], linkable: true, warn: true },
      { label: 'Pests Deterred / Repelled', val: joinUnique([c['Pest Deterred'], c['Pest Repelled']], '; '), html: isPopulated(joinUnique([c['Pest Deterred'], c['Pest Repelled']], '; ')) ? renderPestDeterredList(joinUnique([c['Pest Deterred'], c['Pest Repelled']], '; ')) : '' },
      { label: 'Pests Attracted / Trapped', val: c['Pest Attracted / Trapped'], html: isPopulated(c['Pest Attracted / Trapped']) ? renderPestSiteList(c['Pest Attracted / Trapped']) : '' },
      { label: 'Biopesticide Chemical', val: c['Biopesticide Produced Chemical'], html: isPopulated(c['Biopesticide Produced Chemical']) ? renderBiopesticideCard(c['Biopesticide Produced Chemical']) : '' },
      { label: 'Pest Susceptibility', val: joinUnique([n.Pest_Susceptibility, n.Specific_Pests], ' · '), smartTokens: true },
      { label: 'Disease Susceptibility', val: c['Disease Susceptibility'], html: isPopulated(c['Disease Susceptibility']) ? renderDiseaseList(c['Disease Susceptibility']) : '' },
      { label: 'Biocontrol Options by Pest', val: c['Biocontrol Options by Pest'], html: isPopulated(c['Biocontrol Options by Pest']) ? renderBiocontrolByPest(c['Biocontrol Options by Pest']) : '' }
    ].filter(r => isPopulated(r.val) || isPopulated(r.html));

    // Section 6: Propagation, Seeding & Management
    const propagationRows = [
      { label: 'Propagation Methods', val: pickFirst(n.Propagation_Methods_Cultivars, x.Propagation_Methods_Cultivars, c['Propagation Methods and Time']), smartTokens: true, filterKey: 'propagation' },
      { label: 'Seed Collection & Harvest', val: pickFirst(n.Seed_Collection_Harvest, c['Seed Collection']) },
      { label: 'Stratification & Dormancy', val: pickFirst(n.Stratification_Dormancy, x.Supplemental_Dormancy) },
      { label: 'Sowing Protocol', val: pickFirst(n.Sowing_Protocol_Time, c['Sowing Information']) },
      { label: 'Seeding Specs', val: joinUnique([
        c['Seeding Depth (mm)'] ? 'Depth: ' + c['Seeding Depth (mm)'] + ' mm' : '',
        c['Days to Emergence @ 20°C'] ? 'Emergence (20°C): ' + c['Days to Emergence @ 20°C'] + ' days' : '',
        pickFirst(n.Seeds_Per_Gram, c['seeds/gram']) ? pickFirst(n.Seeds_Per_Gram, c['seeds/gram']) + ' seeds/g' : '',
        pickFirst(n.Seeds_Per_m2, c['seeds/m2']) ? pickFirst(n.Seeds_Per_m2, c['seeds/m2']) + ' seeds/m²' : '',
        pickFirst(n.Coverage_m2_Per_Gram, c['m2/gram']) ? pickFirst(n.Coverage_m2_Per_Gram, c['m2/gram']) + ' m²/g' : ''
      ], ' · ') },
      { label: 'Pruning & Thinning', val: joinUnique([n.Pruning_Management, c['Pruning Needs'], c['Thinning/Repotting Needs']], ' · ') },
      { label: 'Management & Termination', val: joinUnique([c['Management Information'], c['Termination Information (Legumes)']], ' · ') },
      { label: 'Nursery Availability', val: joinUnique([n.Nursery_Stock_Format, n.Nursery_Availability], '; '), leadTokens: n.Nursery_Stock_Format, noteVal: n.Nursery_Availability }
    ].filter(r => isPopulated(r.val));

    // Section 7: Edibility, Ethnobotany, Safety & Garden Design
    const usesRows = [
      { label: 'Edibility & Flavour', val: joinUnique([n.Edibility_Status, n.Edible_Parts_Flavor], ' — ') },
      { label: 'Nutritional Profile', val: c['Nutrients'] },
      { label: 'Ethnobotany — Culinary', val: n.Ethno_Culinary_Food },
      { label: 'Ethnobotany — Medicinal', val: pickFirst(n.Ethno_Medicinal, c['Traditional Medicine Uses (Consult a Doctor)']) },
      { label: 'Ethnobotany — Material & Tech', val: n.Ethno_Material_Tech },
      { label: 'Ethnobotany — Ceremonial', val: n.Ethno_Ceremonial_Spiritual },
      { label: 'Safety & Toxicity', val: joinUnique([safety, n.Warnings_Toxicity_Pests], ' — ') },
      { label: 'Landscaping Ideas', val: c['Landscaping Ideas'] }
    ].filter(r => isPopulated(r.val));

    // Section 8: References & External Resources
    const icExt = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
    const extLinks = [];
    if (isPopulated(n.EFlora_BC_URL)) extLinks.push('<a class="fe-ext-pill" href="' + esc(n.EFlora_BC_URL) + '" target="_blank" rel="noopener noreferrer"><span>E-Flora BC</span>' + icExt + '</a>');
    if (isPopulated(n.Burke_Herbarium_URL)) extLinks.push('<a class="fe-ext-pill" href="' + esc(n.Burke_Herbarium_URL) + '" target="_blank" rel="noopener noreferrer"><span>Burke Herbarium</span>' + icExt + '</a>');
    if (wiki && wiki.pageUrl) extLinks.push('<a class="fe-ext-pill" href="' + esc(wiki.pageUrl) + '" target="_blank" rel="noopener noreferrer"><span>Wikipedia</span>' + icExt + '</a>');
    if (latin) extLinks.push('<a class="fe-ext-pill" href="https://www.inaturalist.org/taxa/search?q=' + encodeURIComponent(latin) + '" target="_blank" rel="noopener noreferrer"><span>iNaturalist Observations</span>' + icExt + '</a>');

    const refRows = [
      { label: 'Botanical Databases', html: extLinks.length ? '<div class="fe-pill-list">' + extLinks.join('') + '</div>' : '' },
      { label: 'USDA / External IDs', val: joinUnique([n.USDA_Symbol ? 'USDA: ' + n.USDA_Symbol : '', n.External_Database_IDs], ' · ') },
      { label: 'Nursery Product Links', val: n.Nursery_Product_URLs, linkify: true },
      { label: 'Other References', val: joinUnique([n.Other_Reference_URLs, n.Bibliography_Citations, c['References']], ' · '), linkify: true }
    ].filter(r => isPopulated(r.val) || isPopulated(r.html));

    // Related Plants & Cultivars (same genus first, then same family)
    const related = [];
    const seenRel = new Set([plant.slug]);
    if (genus && genus.length > 2) {
      const gLow = genus.toLowerCase();
      for (let i = 0; i < allPlants.length && related.length < 8; i++) {
        const p = allPlants[i];
        if (!seenRel.has(p.slug) && p.latin && p.latin.toLowerCase().startsWith(gLow + ' ')) {
          seenRel.add(p.slug);
          related.push(p);
        }
      }
    }
    if (related.length < 6 && family) {
      const fLow = family.toLowerCase();
      for (let i = 0; i < allPlants.length && related.length < 8; i++) {
        const p = allPlants[i];
        if (!seenRel.has(p.slug) && p.family && p.family.toLowerCase() === fLow) {
          seenRel.add(p.slug);
          related.push(p);
        }
      }
    }

    // Prev / Next in current filtered list
    const curIdx = filteredPlants.findIndex(p => p.slug === plant.slug);
    const prevPlant = curIdx > 0 ? filteredPlants[curIdx - 1] : null;
    const nextPlant = (curIdx >= 0 && curIdx < filteredPlants.length - 1) ? filteredPlants[curIdx + 1] : null;

    const icPencil = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
    const icUndo = '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>';
    const icTools = '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>';

    const ROW_LABEL_TO_KEY = {
      'Botanical Description': 'Description_Botanical',
      'Key ID Features': 'Key_ID_Features',
      'Canopy Layer & Growth Form': 'Growth_Form',
      'Crown Shape & Branching': 'Foliage_Texture',
      'Growth Rate & Lifespan': 'Growth_Rate',
      'Foliage & Seasonal Colour': 'Foliage_Persistence',
      'Leaf Morphology': 'Leaf_Morphology_Details',
      'Stems, Bark & Twigs': 'Stems_Bark_Morphology',
      'Flower Anatomy & Size': 'Flower_Anatomy_Details',
      'Scent Profile': 'Scent_Profile',
      'Fruit & Seed': 'Fruit_Seed_Type_Dimensions',
      'Root Formation & Spread': 'Root_Formation',
      'Organ Modifications': 'Organ_Modifications',
      'Allelopathy & Competition': 'Allelopathy_Competition_Notes',
      'Name Etymology': 'Name_Etymology',
      'Sun & Indoor Light': 'Light_Tags',
      'Temperature Needs': 'Optimal_Temp',
      'Water & Summer Irrigation': 'Moisture_Notes',
      'Drought Tolerance': 'Drought_Tolerance',
      'Soil Texture & Preferences': 'Soil_Preferences_Narrative',
      'Soil Drainage': 'Soil_Drainage',
      'Soil pH & CaCO₃': 'pH_Range',
      'Coastal / Salinity Tolerance': 'Salinity_Coastal_Tolerance',
      'Mycorrhizal Association': 'Mycorrhizal_Association',
      'Climate & Hardiness Zones': 'Canadian_Hardiness_Zone',
      'Maintenance & Ease of Care': 'Maintenance_Level',
      'Deer Resistance': 'Deer_Resistant',
      'Origin / Native Range': 'Origin_BC',
      'BC Conservation Status': 'BC_CDC_Status',
      'BC Regional Range': 'BC_Regional_Range',
      'Biogeoclimatic Zone': 'Biogeoclimatic_Zone',
      'Elevation Belts': 'Elevation_Belts_Range',
      'Natural Habitat': 'Natural_Habitat_Narrative',
      'Plant Communities & Guilds': 'Plant_Guild_Associations',
      'Successional Role & Fire Ecology': 'Fire_Ecology',
      'Special Ecological Niche': 'Special_Ecological_Niche',
      'Present Subtaxa in BC': 'Present_Subtaxa_BC',
      'Pollinators Attracted': 'Pollinators',
      'Common Bee Visitors': 'Common_Bee_Visitors',
      'Lepidoptera Host Genera': 'Lepidoptera_Host_Genera',
      'Host Butterflies': 'Host_Butterflies_Common',
      'Host Moths': 'Host_Moths_Common',
      'Bird Interactions': 'Birds_Interactions',
      'Mammals & Wildlife Browse': 'Mammals_Browse_Wildlife',
      'Host Bees & Insects': 'Host_Bees_Insects_Damage',
      'Companion Plants': 'Companion_Plants',
      'Pest Susceptibility': 'Pest_Susceptibility',
      'Propagation Methods': 'Propagation_Methods_Cultivars',
      'Seed Collection & Harvest': 'Seed_Collection_Harvest',
      'Stratification & Dormancy': 'Stratification_Dormancy',
      'Sowing Protocol': 'Sowing_Protocol_Time',
      'Pruning & Thinning': 'Pruning_Management',
      'Nursery Availability': 'Nursery_Availability',
      'Edibility & Flavour': 'Edible_Parts_Flavor',
      'Ethnobotany — Culinary': 'Ethno_Culinary_Food',
      'Ethnobotany — Medicinal': 'Ethno_Medicinal',
      'Ethnobotany — Material & Tech': 'Ethno_Material_Tech',
      'Ethnobotany — Ceremonial': 'Ethno_Ceremonial_Spiritual',
      'Safety & Toxicity': 'Warnings_Toxicity_Pests',
      'Garden Uses & Styles': 'Garden_Use_Tags',
      'Key Features': 'Key_Features_Tags',
      'Nursery Product Links': 'Nursery_Product_URLs',
      'Other References': 'Other_Reference_URLs',
      'Nutrient Profile (N-P-K-Ca)': 'Nutrient_Profile_NPK',
      'Spacing & Size Notes': 'Supplemental_Spacing',
      'Tolerances': 'Supplemental_Tolerances',
      'Site Suitability': 'Site_Suitability_Notes',
      'Saanich Study Data': 'Saanich_Study_Data',
      'Lepidoptera Host Count': 'Total_Lepidoptera_Host_Count',
      'Natural Predators Attracted': 'Natural_Predators_Attracted',
      'Improves Growth / Flavour': 'Companion_Improves_Growth_Flavour',
      'Improves Yield': 'Companion_Improves_Yield',
      'Improves Soil': 'Companion_Improves_Soil',
      'Provides / Improves Shade': 'Companion_Improves_Shade',
      'Repels / Deters Pests': 'Companion_Repels_Pests',
      'Traps Harmful Insects': 'Companion_Traps_Insects',
      'Attracts Beneficial Predators': 'Companion_Attracts_Predators',
      'Increases Pollination': 'Companion_Increases_Pollination',
      'Container Companions': 'Companion_Containers',
      'Worst Companions (Avoid)': 'Worst_Companion_Plants',
      'Pests Deterred / Repelled': 'Pests_Deterred_Repelled',
      'Pests Attracted / Trapped': 'Pests_Attracted_Trapped',
      'Biopesticide Chemical': 'Biopesticide_Chemical',
      'Disease Susceptibility': 'Disease_Susceptibility',
      'Biocontrol Options by Pest': 'Biocontrol_Options_By_Pest',
      'Seeding Specs': 'Seeding_Specs',
      'Management & Termination': 'Management_Termination_Notes',
      'Nutritional Profile': 'Nutritional_Profile',
      'Landscaping Ideas': 'Landscaping_Ideas',
      'Botanical Databases': 'Botanical_Database_URLs',
      'USDA / External IDs': 'External_Database_IDs'
    };

    function splitTokens(str) {
      const out = [];
      let cur = '';
      let depth = 0;
      const s = String(str || '');
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === '(') depth++;
        else if (ch === ')' && depth > 0) depth--;
        if (depth === 0 && (ch === ';' || ch === '·' || (ch === ',' && !/\d/.test(s[i - 1] || '')))) {
          if (cur.trim()) out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) out.push(cur.trim());
      return out;
    }

    function renderFieldList(rows) {
      return '<dl class="fe-dl">' + rows.map(r => {
        const editKey = r.key || ROW_LABEL_TO_KEY[r.label] || '';
        const isPatched = !!(editKey && (editKey in patch));
        const effectiveVal = isPatched ? patch[editKey] : r.val;
        let valHtml = (!isPatched && r.html) ? r.html : (r.linkify ? linkifyText(effectiveVal) : esc(effectiveVal));
        if (r.splitWinterId && isPopulated(effectiveVal)) {
          const rawStr = String(effectiveVal);
          const winterMatch = rawStr.match(/\bWinter\s*ID\s*:\s*/i);
          if (winterMatch) {
            const mainPart = rawStr.slice(0, winterMatch.index).trim();
            const winterPart = rawStr.slice(winterMatch.index + winterMatch[0].length).trim();
            if (winterPart) {
              const icFrost = '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="2" x2="12" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/><line x1="19.07" y1="4.93" x2="4.93" y2="19.07"/></svg>';
              valHtml = (mainPart ? '<div class="fe-key-id-main">' + esc(mainPart) + '</div>' : '')
                + '<div class="fe-winter-id-sub">'
                +   '<div class="fe-winter-id-label">' + icFrost + '<span>Winter ID</span></div>'
                +   '<div class="fe-winter-id-text">' + esc(winterPart) + '</div>'
                + '</div>';
            }
          }
        }
        if (r.linkable && isPopulated(effectiveVal)) {
          const parts = splitTokens(cleanDisplayTypos(effectiveVal));
          const hasNotes = parts.some(p => /\([^)]+\)/.test(p));
          valHtml = '<div class="' + (hasNotes ? 'fe-companion-list' : 'fe-pill-list') + '">' + parts.map(rawName => {
            const m = rawName.match(/^([^(]+?)\s*\((.+)\)\s*$/);
            const baseName = (m ? m[1] : rawName).trim();
            const note = m ? m[2].trim() : '';
            const lookupName = baseName.replace(/^['"]([^'"]+)['"]\s*/, '').trim() || baseName;
            const hit = plantBySlug.get(makeSlug(baseName))
              || plantBySlug.get(makeSlug(lookupName))
              || allPlants.find(p => p.common.toLowerCase() === baseName.toLowerCase() || p.common.toLowerCase() === lookupName.toLowerCase());
            const pillHtml = hit
              ? '<button type="button" class="fe-link-pill' + (r.warn ? ' fe-link-pill-warn' : '') + '" data-jump="' + esc(hit.slug) + '">' + esc(baseName) + '</button>'
              : '<button type="button" class="fe-token-pill' + (r.warn ? ' fe-link-pill-warn' : '') + '" data-filter-q="' + esc(lookupName) + '" title="Find plants matching ' + esc(lookupName) + '">' + esc(baseName) + '</button>';
            if (note) {
              return '<div class="fe-companion-item">' + pillHtml + '<span class="fe-companion-reason">' + esc(note) + '</span></div>';
            }
            return pillHtml;
          }).join('') + '</div>';
        } else if (!isPatched && isPopulated(r.leadTokens)) {
          const parts = splitTokens(r.leadTokens);
          if (parts.length > 0) {
            const pillsHtml = '<div class="fe-pill-list">' + parts.map(tok => {
              const q = tok.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/^[A-Za-z0-9₃]+:\s*/, '').trim() || tok;
              if (r.filterKey) {
                return '<button type="button" class="fe-token-pill" data-filter-key="' + esc(r.filterKey) + '" data-filter-val="' + esc(q) + '" title="Filter Flora Explorer by ' + esc(q) + '">' + esc(tok) + '</button>';
              }
              return '<button type="button" class="fe-token-pill" data-filter-q="' + esc(q) + '" title="Find plants matching ' + esc(q) + '">' + esc(tok) + '</button>';
            }).join('') + '</div>';
            valHtml = pillsHtml + (isPopulated(r.noteVal) ? '<div style="margin-top:6px;">' + esc(r.noteVal) + '</div>' : '');
          }
        } else if ((r.tokens || r.smartTokens || isPatched) && isPopulated(effectiveVal)) {
          const rawPatched = String(effectiveVal).trim();
          const kvSplitMatch = (isPatched && !r.splitWinterId)
            ? rawPatched.match(/^([\s\S]*?)\s+(?:—|·)\s+([A-Za-z][A-Za-z0-9 &/'-]{0,31}:\s*\S[\s\S]*)$/)
            : null;
          const dashTagSplit = (isPatched && !r.splitWinterId && !kvSplitMatch)
            ? rawPatched.match(/^([\s\S]*?)\s+—\s+([^—]+)$/)
            : null;
          const dashTagsValid = dashTagSplit && dashTagSplit[2].split(/\s*;\s*/).every(t => t.trim().length > 0 && t.trim().length <= 48 && !/[.!?]\s+\S/.test(t.trim()) && !/[.!?]$/.test(t.trim()));
          const hasKvCapsules = (isPatched && !r.splitWinterId) && (
            Boolean(kvSplitMatch) ||
            Boolean(dashTagsValid) ||
            /(?:^|;\s*)[A-Za-z][A-Za-z0-9 &/'-]{0,31}:\s*\S/.test(rawPatched)
          );
          if (hasKvCapsules) {
            const prosePart = kvSplitMatch ? kvSplitMatch[1].trim() : (dashTagsValid ? dashTagSplit[1].trim() : '');
            const detailsPart = kvSplitMatch ? kvSplitMatch[2].trim() : (dashTagsValid ? dashTagSplit[2].trim() : rawPatched);
            const proseTokens = (prosePart && (r.smartTokens || r.tokens)) ? splitTokens(prosePart) : [];
            const proseIsTokenList = proseTokens.length > 0 && proseTokens.length <= 12 && proseTokens.every(tok => tok.length <= 48 && !/[.!?]\s+\S/.test(tok) && !/[.!?]$/.test(tok));
            if (proseIsTokenList) {
              const headPills = '<div class="fe-pill-list" style="margin-bottom:8px;">' + proseTokens.map(tok => {
                const q = tok.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/^[A-Za-z0-9₃]+:\s*/, '').trim() || tok;
                if (r.filterKey) {
                  return '<button type="button" class="fe-token-pill" data-filter-key="' + esc(r.filterKey) + '" data-filter-val="' + esc(q) + '" title="Filter Flora Explorer by ' + esc(q) + '">' + esc(tok) + '</button>';
                }
                return '<button type="button" class="fe-token-pill" data-filter-q="' + esc(q) + '" title="Find plants matching ' + esc(q) + '">' + esc(tok) + '</button>';
              }).join('') + '</div>';
              const morphBuilt = buildMorphologyHtml([], detailsPart);
              if (morphBuilt) valHtml = '<div class="fe-structured-block">' + headPills + morphBuilt + '</div>';
            } else {
              const morphBuilt = buildMorphologyHtml(prosePart ? [prosePart] : [], detailsPart);
              if (morphBuilt) valHtml = morphBuilt;
            }
          } else if (r.tokens || r.smartTokens || (isPatched && (r.html || r.leadTokens || rawPatched.includes(';')))) {
            const parts = splitTokens(effectiveVal);
            const pillParts = [];
            const noteParts = [];
            parts.forEach(tok => {
              if (tok.length <= 48 && !/[.!?]\s+\S/.test(tok) && !/[.!?]$/.test(tok)) {
                pillParts.push(tok);
              } else {
                noteParts.push(tok);
              }
            });
            const useAllTokens = parts.length > 0 && (!r.smartTokens || (parts.length <= 12 && parts.every(tok => tok.length <= 48 && !/[.!?]\s+\S/.test(tok))));
            const renderPills = (list) => '<div class="fe-pill-list">' + list.map(tok => {
              const q = tok.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/^[A-Za-z0-9₃]+:\s*/, '').trim() || tok;
              if (r.filterKey === 'origin') {
                const low = q.toLowerCase();
                if (low === 'native' || low === 'introduced') {
                  return '<button type="button" class="fe-token-pill" data-filter-key="origin" data-filter-val="' + esc(low) + '" title="Filter Flora Explorer by ' + esc(tok) + '">' + esc(tok) + '</button>';
                }
              }
              if (r.filterKey === 'tag' && r.label === 'Deer Resistance') {
                return '<button type="button" class="fe-token-pill" data-filter-key="tag" data-filter-val="Deer Resistant" title="Filter Flora Explorer to Deer Resistant plants">' + esc(tok) + '</button>';
              }
              if (r.filterKey) {
                return '<button type="button" class="fe-token-pill" data-filter-key="' + esc(r.filterKey) + '" data-filter-val="' + esc(q) + '" title="Filter Flora Explorer by ' + esc(q) + '">' + esc(tok) + '</button>';
              }
              return '<button type="button" class="fe-token-pill" data-filter-q="' + esc(q) + '" title="Find plants matching ' + esc(q) + '">' + esc(tok) + '</button>';
            }).join('') + '</div>';
            if (isPatched && (r.html || r.leadTokens || rawPatched.includes(';')) && pillParts.length > 0) {
              valHtml = renderPills(pillParts) + (noteParts.length ? '<div style="margin-top:6px;">' + esc(noteParts.join(' · ')) + '</div>' : '');
            } else if (useAllTokens) {
              valHtml = renderPills(parts);
            }
          }
        }
        const editBtn = editKey
          ? '<button type="button" class="fe-inline-edit-btn curator-only" data-edit-key="' + esc(editKey) + '" data-edit-label="' + esc(r.label) + '" data-edit-val="' + esc(effectiveVal || '') + '" title="Edit ' + esc(r.label) + '">' + icPencil + '</button>'
          : '';
        return '<div class="fe-dl-row"><dt>' + esc(r.label) + '</dt><dd><div class="fe-dl-val-wrap"><div>' + valHtml + '</div>' + editBtn + '</div></dd></div>';
      }).join('') + '</dl>';
    }

    const sections = [
      { id: 'fe-sec-id', title: 'Botanical Identification & Morphology', rows: idRows },
      { id: 'fe-sec-growing', title: 'Growing Conditions, Soil & Nutrients', rows: growingRows },
      { id: 'fe-sec-ecology', title: 'Habitat, Range & BC Ecology', rows: ecologyRows },
      { id: 'fe-sec-wildlife', title: 'Wildlife, Pollinators & Host Plant Data', rows: wildlifeRows },
      { id: 'fe-sec-companion', title: 'Companion Planting & Garden IPM', rows: companionRows },
      { id: 'fe-sec-prop', title: 'Propagation, Seeding & Management', rows: propagationRows },
      { id: 'fe-sec-uses', title: 'Edibility, Ethnobotany, Safety & Garden Design', rows: usesRows },
      { id: 'fe-sec-refs', title: 'References & External Databases', rows: refRows }
    ].filter(s => s.rows.length > 0);

    const hasSalish = salishPrimary.length > 0 || salishExtra.length > 0;
    const jumpPills = [];
    if (hasSalish) jumpPills.push('<a class="fe-jump-pill" href="#fe-sec-salish">Coast Salish</a>');
    sections.forEach(s => jumpPills.push('<a class="fe-jump-pill" href="#' + s.id + '">' + esc(s.title.split('&')[0].split(',')[0].trim()) + '</a>'));
    jumpPills.push('<a class="fe-jump-pill" href="#fe-sec-notes">Field Notes</a>');
    if (related.length) jumpPills.push('<a class="fe-jump-pill" href="#fe-sec-related">Related Plants</a>');

    const badges = [];
    if (plant.isBCNative) badges.push('<button type="button" class="fe-badge fe-badge-bc fe-badge-lg fe-badge-btn" data-filter-key="origin" data-filter-val="native" title="Filter Flora Explorer to BC Native Plants">BC Native Plant</button>');
    else if ((plant.originBC || '').toLowerCase() === 'introduced') badges.push('<button type="button" class="fe-badge fe-badge-deer fe-badge-btn" data-filter-key="origin" data-filter-val="introduced" title="Filter Flora Explorer to Introduced species">Introduced in BC</button>');
    if (plant.cropRow) badges.push('<button type="button" class="fe-badge fe-badge-crop fe-badge-btn" data-filter-key="habit" data-filter-val="Vegetable" title="Filter Flora Explorer to Vegetables & Herbs">Garden Crop</button>');
    if (cultivar) badges.push('<button type="button" class="fe-badge fe-badge-cultivar fe-badge-btn" data-filter-key="cultivar" data-filter-val="only" title="Filter Flora Explorer to Cultivars">Cultivar</button>');
    if (cdcStatus) badges.push('<button type="button" class="fe-badge fe-badge-cdc fe-badge-btn" data-filter-key="cdc" data-filter-val="' + esc(cdcStatus.split(/\s+/)[0]) + '" title="Filter by BC CDC status">BC CDC: ' + esc(cdcStatus) + '</button>');
    if (edibility && !/^(no|none|n\/a)$/i.test(edibility) && !/non-?edible|not edible|poison/i.test(edibility)) {
      const edLabel = /^yes$/i.test(edibility) ? 'Edible' : (edibility.length > 26 ? 'Edible' : edibility);
      badges.push('<button type="button" class="fe-badge fe-badge-edible fe-badge-btn" data-filter-key="tag" data-filter-val="Edible" title="Filter Flora Explorer to Edible plants">' + esc(edLabel) + '</button>');
    }
    if (safety && /toxic|poison/i.test(safety) && !/non-?toxic/i.test(safety)) badges.push('<span class="fe-badge fe-badge-warn">Toxicity Caution</span>');
    if (deerRes && /yes|high|resistant/i.test(deerRes)) badges.push('<button type="button" class="fe-badge fe-badge-deer fe-badge-btn" data-filter-key="tag" data-filter-val="Deer Resistant" title="Filter Flora Explorer to Deer Resistant plants">Deer Resistant</button>');

    const favNow = isFavorite(plant);
    const icBook = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>';
    const icGrid = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>';
    const icSunhouse = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M12 20v-7"/></svg>';
    const icBookmark = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';
    const icCompare = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>';
    const icPrint = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>';
    const icLink = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
    const icChevron = '<svg class="fe-sec-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

    const primaryActions = [
      '<a class="fe-btn-primary" href="/garden.html?view=designer&plant=' + encodeURIComponent(plant.common || plant.slug) + '">' + icGrid + '<span>Add to Garden Bed</span></a>',
      '<a class="fe-btn-secondary" href="/greenhouse.html?addCrop=' + encodeURIComponent(plant.common || plant.slug) + '">' + icSunhouse + '<span>Add to Greenhouse</span></a>',
      '<button type="button" class="fe-btn-secondary wcpp-ed-btn--save" data-wcpp-save-plant="' + esc(JSON.stringify({ slug: plant.slug, commonName: plant.common, latinName: plant.latin, source: "flora-explorer" })) + '" aria-pressed="false">' + icBookmark + '<span>Save to My Garden</span></button>',
      '<span data-wcpp-stock-for="' + esc(plant.common || '') + '" data-wcpp-stock-latin="' + esc(plant.latin || '') + '" hidden></span>'
    ];

    const utilActions = [
      '<button type="button" class="fe-util-btn fe-fav-toggle" id="feProfileFavBtn" aria-pressed="' + (favNow ? 'true' : 'false') + '">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="' + (favNow ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>' +
        '<span>' + (favNow ? 'Favourited' : 'Favourite') + '</span>' +
      '</button>'
    ];
    if (plant.cropRow || plant.src === 'sp' || plant.src === 'var') {
      const compareTarget = pickFirst(c['English'], c['Common Name'], plant.common, plant.latin, plant.slug);
      utilActions.push('<a class="fe-util-btn" href="/garden.html?view=compare&p1=' + encodeURIComponent(compareTarget) + '">' + icCompare + '<span>Compare</span></a>');
    }
    utilActions.push(
      '<button type="button" class="fe-util-btn" id="fePrintBtn">' + icPrint + '<span>Print</span></button>',
      '<button type="button" class="fe-util-btn" id="feCopyLinkBtn">' + icLink + '<span>Copy Link</span></button>'
    );

    const isMobileViewport = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
    const hasSummaryAside = Boolean(calendarHtml || summaryAsideCards.length);
    const hasSummaryPair = specs.length > 0 && hasSummaryAside;

    const savedNote = getPlantNote(plant.slug);

    const curatorBarHtml =
      '<div class="curator-toolbar-strip curator-only" id="feProfileCuratorBar" style="margin-bottom:14px;">' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="curator-btn primary" id="feCuratorEditFullBtn" style="display:inline-flex;align-items:center;gap:6px;">' + icPencil + '<span>Edit Plant Profile</span></button>' +
          (hasPatch ? '<button type="button" class="curator-btn danger" id="feCuratorRevertBtn" style="display:inline-flex;align-items:center;gap:6px;">' + icUndo + '<span>Revert Local Edits</span></button>' : '') +
          '<a href="admin.html" class="curator-btn" style="text-decoration:none;display:inline-flex;align-items:center;gap:6px;" rel="nofollow">' + icTools + '<span>Open Data Studio</span></a>' +
          (hasPatch ? '<span style="font-size:0.78rem;font-weight:700;color:#15803d;">Edited locally</span>' : '') +
        '</div>' +
      '</div>';

    const inlineBtn = (key, label, val, sm) =>
      '<button type="button" class="fe-inline-edit-btn' + (sm ? ' fe-inline-edit-sm' : '') + ' curator-only" data-edit-key="' + esc(key) + '" data-edit-label="' + esc(label) + '" data-edit-val="' + esc(val || '') + '" title="Edit ' + esc(label) + '">' + icPencil + '</button>';

    document.title = common + (latin && latin !== common ? ' (' + latin + ')' : '') + ' | Flora Explorer — West Coast Plant Project';

    const missingHeroChips = [];
    if (!pronunciation) missingHeroChips.push('<button type="button" class="fe-sec-edit-btn curator-only" data-edit-key="Pronunciation" data-edit-label="Pronunciation" data-edit-val="">+ Pronunciation</button>');
    if (!altNames) missingHeroChips.push('<button type="button" class="fe-sec-edit-btn curator-only" data-edit-key="Common_Names_Alt" data-edit-label="Alternate Common Names" data-edit-val="">+ Alt Names</button>');
    if (!synonyms) missingHeroChips.push('<button type="button" class="fe-sec-edit-btn curator-only" data-edit-key="Synonyms_Basionyms" data-edit-label="Synonyms / Basionyms" data-edit-val="">+ Synonyms</button>');
    if (!leadSummary) missingHeroChips.push('<button type="button" class="fe-sec-edit-btn curator-only" data-edit-key="Summary_Public" data-edit-label="Lead Summary" data-edit-val="">+ Lead Summary</button>');
    if (!photoUrl) missingHeroChips.push('<button type="button" class="fe-sec-edit-btn curator-only" data-edit-key="Image_URL" data-edit-label="Photo URL" data-edit-val="">+ Photo URL</button>');
    if (!hasSalish) missingHeroChips.push('<button type="button" class="fe-sec-edit-btn curator-only" data-edit-section="fe-sec-salish">+ Coast Salish Names</button>');

    els.profileView.innerHTML =
      '<div class="fe-profile-topbar">' +
        '<button type="button" class="fe-back-btn" id="feBackBtn">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>' +
          '<span>Back to Flora Explorer</span>' +
        '</button>' +
        '<div class="fe-profile-nav-group">' +
          (prevPlant ? '<button type="button" class="fe-prev-next-btn" data-jump="' + esc(prevPlant.slug) + '">&larr; ' + esc(prevPlant.common) + '</button>' : '') +
          (nextPlant ? '<button type="button" class="fe-prev-next-btn" data-jump="' + esc(nextPlant.slug) + '">' + esc(nextPlant.common) + ' &rarr;</button>' : '') +
        '</div>' +
      '</div>' +

      curatorBarHtml +

      '<article class="fe-profile-card">' +
        '<header class="fe-profile-hero">' +
          '<div class="fe-profile-titles">' +
            '<nav class="fe-breadcrumbs" aria-label="Breadcrumb">' +
              '<button type="button" class="fe-crumb-btn" id="feCrumbHome">Flora Explorer</button>' +
              (family ? '<span>/</span><button type="button" class="fe-crumb-btn" data-filter-key="family" data-filter-val="' + esc(family) + '">' + esc(family) + '</button>' : '') +
              (genus ? '<span>/</span><button type="button" class="fe-crumb-btn" data-filter-q="' + esc(genus) + '"><em>' + esc(genus) + '</em></button>' : '') +
            '</nav>' +
            (badges.length ? '<div class="fe-profile-badges">' + badges.join('') + '</div>' : '') +
            '<h1>' + esc(common) + inlineBtn('Common_Name_Primary', 'Common Name', common, true) + '</h1>' +
            '<p class="fe-profile-latin">' + esc(latin) + inlineBtn('Latin_Name', 'Latin Name', latin, true) +
              (authority ? ' <span class="fe-profile-authority">' + esc(authority) + '</span>' + inlineBtn('Taxonomic_Authority', 'Taxonomic Authority', authority, true) : '') +
              (family ? ' <button type="button" class="fe-profile-family fe-inline-trait-btn" data-filter-key="family" data-filter-val="' + esc(family) + '" title="Filter Flora Explorer by family ' + esc(family) + '">· ' + esc(family) + '</button>' + inlineBtn('Family', 'Family', family, true) : '') +
            '</p>' +
            (pronunciation ? '<p class="fe-profile-pron"><strong>Pronunciation:</strong> ' + esc(pronunciation) + inlineBtn('Pronunciation', 'Pronunciation', pronunciation, true) + '</p>' : '') +
            (altNames ? '<p class="fe-profile-alt"><strong>Also known as:</strong> ' + esc(altNames) + inlineBtn('Common_Names_Alt', 'Alternate Common Names', altNames, true) + '</p>' : '') +
            (synonyms ? '<p class="fe-profile-alt"><strong>Synonyms:</strong> <em>' + esc(synonyms) + '</em>' + inlineBtn('Synonyms_Basionyms', 'Synonyms / Basionyms', synonyms, true) + '</p>' : '') +
            (leadSummary ? '<p class="fe-profile-lead">' + esc(leadSummary) + (leadIsWiki ? ' <span style="font-size:0.75rem;color:#6b7280;font-weight:600;white-space:nowrap;">(via Wikipedia)</span>' : '') + inlineBtn('Summary_Public', 'Lead Summary', leadSummary, true) + '</p>' : '') +
            (missingHeroChips.length ? '<div class="fe-hero-quick-add curator-only">' + missingHeroChips.join('') + '</div>' : '') +
          '</div>' +
          (photoUrl ? (
            '<div class="fe-profile-photo">' +
              '<button type="button" class="fe-profile-photo-btn" id="fePhotoZoomBtn" aria-label="Enlarge botanical photo">' +
                '<img id="feHeroPhotoImg" src="' + esc(photoUrl) + '" alt="' + esc(common) + ' (' + esc(latin) + ')" width="480" height="360" loading="eager" fetchpriority="high" decoding="async" />' +
              '</button>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:4px;flex-wrap:wrap;">' +
                '<span id="feHeroPhotoCredit">' + (photoCredit || '') + '</span>' +
                '<div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">' +
                  '<button type="button" class="fe-sec-edit-btn curator-only" id="fePhotoCycleBtn" title="Cycle Wikimedia Commons &amp; iNaturalist photos"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg><span>Next Photo</span></button>' +
                  '<button type="button" class="fe-sec-edit-btn curator-only" id="fePhotoSaveBtn" hidden style="background:#166534;color:#fff;border-color:#166534;"><span>Save Photo</span></button>' +
                  '<button type="button" class="fe-sec-edit-btn curator-only" data-edit-key="Image_URL" data-edit-label="Photo URL" data-edit-val="' + esc(photoUrl) + '">' + icPencil + '<span>Edit Photo</span></button>' +
                '</div>' +
              '</div>' +
            '</div>'
          ) : '') +
        '</header>' +

        '<div class="fe-profile-body">' +
          '<div class="fe-profile-actions-bar">' +
            '<div class="fe-actions-primary">' + primaryActions.join('') + '</div>' +
            '<div class="fe-actions-util">' + utilActions.join('') + '</div>' +
          '</div>' +
          '<nav class="fe-jump-nav" id="feJumpNav" aria-label="Jump to profile sections"><span class="fe-jump-label">Jump to:</span>' + jumpPills.join('') + '</nav>' +

          (hasSalish ? (
            '<section class="fe-salish-box" id="fe-sec-salish">' +
              '<div class="fe-sec-head">' +
                '<h2>Indigenous Coast Salish &amp; First Nations Names</h2>' +
                '<button type="button" class="fe-sec-edit-btn curator-only" data-edit-section="fe-sec-salish">' + icPencil + '<span>Edit Section</span></button>' +
              '</div>' +
              (salishPrimary.length ? (
                '<div class="fe-salish-grid">' +
                  salishPrimary.map(s => '<div class="fe-salish-row"><div><span class="fe-salish-lang">' + esc(s.label) + '</span><span class="fe-salish-val">' + esc(s.val) + '</span></div>' + inlineBtn(s.key, s.label, s.val, true) + '</div>').join('') +
                '</div>'
              ) : '') +
              (salishExtra.length ? (
                '<div class="fe-salish-extra">' +
                  salishExtra.map(s => '<div class="fe-salish-row"><div><strong>' + esc(s.label) + ':</strong> ' + esc(s.val) + '</div>' + inlineBtn(s.key, s.label, s.val, true) + '</div>').join('') +
                '</div>'
              ) : '') +
            '</section>'
          ) : '') +

          ((specs.length || hasSummaryAside) ? (
            '<div class="fe-summary-band' + (hasSummaryPair ? ' has-pair' : '') + '">' +
              (specs.length ? (
                '<section class="fe-specs-grid">' +
                  specs.map(s =>
                    '<div class="fe-spec-item">' +
                      '<span class="fe-spec-head">' + s.icon + '<span>' + esc(s.label) + '</span>' + (s.key ? inlineBtn(s.key, s.label, s.editVal, true) : '') + '</span>' +
                      (s.html ? s.html : '<span class="fe-spec-val">' + esc(s.val) + '</span>') +
                    '</div>'
                  ).join('') +
                '</section>'
              ) : '') +
              (hasSummaryAside ? (
                '<div class="fe-summary-aside">' +
                  calendarHtml +
                  summaryAsideCards.map(s =>
                    '<div class="fe-spec-item">' +
                      '<span class="fe-spec-head">' + s.icon + '<span>' + esc(s.label) + '</span>' + (s.key ? inlineBtn(s.key, s.label, s.editVal, true) : '') + '</span>' +
                      (s.html ? s.html : '<span class="fe-spec-val">' + esc(s.val) + '</span>') +
                    '</div>'
                  ).join('') +
                '</div>'
              ) : '') +
            '</div>'
          ) : '') +

          sections.map((s) =>
            '<section class="fe-profile-section" id="' + s.id + '">' +
              '<div class="fe-sec-head">' +
                '<h2>' + esc(s.title) + '</h2>' +
                '<button type="button" class="fe-sec-edit-btn curator-only" data-edit-section="' + esc(s.id) + '">' + icPencil + '<span>Edit Section</span></button>' +
              '</div>' +
              renderFieldList(s.rows) +
            '</section>'
          ).join('') +

          '<section class="fe-profile-section" id="fe-sec-npn-protocols" hidden data-npn-slug="' + esc(plant.slug) + '">' +
            '<div class="fe-sec-head">' +
              '<h2>Native Plant Network (NPN) Propagation Protocols</h2>' +
            '</div>' +
            '<div id="feNpnProtocolsBody"></div>' +
          '</section>' +

          '<section class="fe-profile-section" id="fe-sec-notes">' +
            '<h2>Personal Field Notes</h2>' +
            '<div class="fe-notes-box">' +
              '<textarea id="fePlantNoteInput" aria-label="Personal field notes for ' + esc(common) + '" placeholder="Record your own observations, bloom dates, soil notes, or nursery sources for ' + esc(common) + '…">' + esc(savedNote) + '</textarea>' +
              '<div class="fe-notes-status" id="feNoteStatus">' + (savedNote ? 'Saved locally in this browser.' : 'Notes save automatically to this browser.') + '</div>' +
            '</div>' +
          '</section>' +

          (related.length ? (
            '<section class="fe-profile-section" id="fe-sec-related">' +
              '<h2>Related Plants &amp; Cultivars</h2>' +
              '<div class="fe-related-grid">' +
                related.map(r =>
                  '<button type="button" class="fe-related-card" data-jump="' + esc(r.slug) + '">' +
                    '<span class="fe-related-common">' + esc(r.common) + '</span>' +
                    '<span class="fe-related-latin">' + esc(r.latin) + '</span>' +
                  '</button>'
                ).join('') +
              '</div>' +
            '</section>'
          ) : '') +
        '</div>' +
      '</article>';

    const backBtn = $('feBackBtn');
    if (backBtn) backBtn.addEventListener('click', closeProfile);
    const crumbHome = $('feCrumbHome');
    if (crumbHome) crumbHome.addEventListener('click', closeProfile);

    // Load linked Native Plant Network (NPN) propagation protocols from D1
    (function loadNpnProtocols(slug) {
      if (!slug) return;
      fetch('/api/propagation/by-plant/' + encodeURIComponent(slug))
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) {
          if (!data || !Array.isArray(data.items) || !data.items.length) return;
          const sec = $('fe-sec-npn-protocols');
          const body = $('feNpnProtocolsBody');
          if (!sec || !body || sec.getAttribute('data-npn-slug') !== slug) return;

          const skipKeys = new Set([
            'Family Scientific Name', 'Family Common Name',
            'Scientific Name', 'Common Name', 'Propagation Method',
            'ProductType', 'Product Type', 'Stock Type'
          ]);

          const html = '<p class="fe-notes-status" style="margin-bottom:12px;">Showing ' +
            data.items.length + ' nursery propagation protocol' + (data.items.length === 1 ? '' : 's') +
            ' from the USDA Native Plant Network (PNW protocols listed first).</p>' +
            data.items.map(function (item, idx) {
              const titleParts = [
                item.propagation_method || 'Protocol',
                item.product_type,
                item.state_province,
                item.year
              ].filter(Boolean);
              const fields = item.fields && typeof item.fields === 'object' ? item.fields : {};
              const rowsHtml = Object.keys(fields)
                .filter(function (k) { return !skipKeys.has(k) && fields[k]; })
                .map(function (k) {
                  return '<div class="fe-dl-row"><dt>' + esc(k) + '</dt><dd>' + esc(fields[k]) + '</dd></div>';
                }).join('');

              return '<details class="fe-npn-card"' + (idx === 0 && data.items.length === 1 ? ' open' : '') +
                ' style="border:1px solid var(--border-color,#d5ddd5);border-radius:10px;padding:10px 14px;margin-bottom:10px;background:var(--surface-subtle,rgba(255,255,255,0.5));">' +
                '<summary style="cursor:pointer;font-weight:700;font-size:0.9375rem;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">' +
                  '<span>' + esc(titleParts.join(' · ')) + '</span>' +
                  (item.stock_type ? '<span class="fe-token-pill" style="font-weight:500;">' + esc(item.stock_type) + '</span>' : '') +
                '</summary>' +
                '<div style="margin-top:10px;">' +
                  (rowsHtml ? '<dl class="fe-dl">' + rowsHtml + '</dl>' : '') +
                  (item.citation ? '<p style="font-size:0.8125rem;opacity:0.85;margin-top:10px;"><strong>Citation:</strong> ' + esc(item.citation) + '</p>' : '') +
                  (item.source_url ? '<p style="font-size:0.8125rem;margin-top:6px;"><a href="' + esc(item.source_url) + '" target="_blank" rel="noopener noreferrer" class="wcpp-inline-link">View original NPN protocol ↗</a></p>' : '') +
                '</div>' +
              '</details>';
            }).join('');

          body.innerHTML = html;
          sec.hidden = false;
        })
        .catch(function () {});
    })(plant.slug);

    // Collapsible sections (especially tidy on mobile) + Expand/Collapse All + Jump-pill auto-open
    const allCollapsibleSecs = Array.from(els.profileView.querySelectorAll('.fe-profile-section:has(.fe-sec-toggle)'));
    const toggleAllBtn = $('feToggleAllSecsBtn');

    function setSectionOpen(secEl, open) {
      if (!secEl) return;
      secEl.classList.toggle('is-collapsed', !open);
      const btn = secEl.querySelector('.fe-sec-toggle');
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    function syncExpandAllLabel() {
      if (!toggleAllBtn || !allCollapsibleSecs.length) return;
      const anyClosed = allCollapsibleSecs.some(sec => sec.classList.contains('is-collapsed'));
      toggleAllBtn.textContent = anyClosed ? 'Expand all' : 'Collapse all';
      toggleAllBtn.setAttribute('aria-pressed', anyClosed ? 'false' : 'true');
    }

    els.profileView.querySelectorAll('.fe-sec-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const sec = btn.closest('.fe-profile-section');
        if (!sec) return;
        const willOpen = sec.classList.contains('is-collapsed');
        setSectionOpen(sec, willOpen);
        syncExpandAllLabel();
      });
    });

    if (toggleAllBtn) {
      syncExpandAllLabel();
      toggleAllBtn.addEventListener('click', () => {
        const anyClosed = allCollapsibleSecs.some(sec => sec.classList.contains('is-collapsed'));
        allCollapsibleSecs.forEach(sec => setSectionOpen(sec, anyClosed));
        syncExpandAllLabel();
      });
    }

    // Jump nav click auto-opens collapsed target + IntersectionObserver scroll-spy
    const jumpNavEl = $('feJumpNav');
    const jumpLinkEls = jumpNavEl ? Array.from(jumpNavEl.querySelectorAll('.fe-jump-pill')) : [];
    jumpLinkEls.forEach(link => {
      link.addEventListener('click', () => {
        const href = link.getAttribute('href') || '';
        if (href.startsWith('#')) {
          const targetSec = document.getElementById(href.slice(1));
          if (targetSec && targetSec.classList.contains('is-collapsed')) {
            setSectionOpen(targetSec, true);
            syncExpandAllLabel();
          }
          jumpLinkEls.forEach(l => l.classList.toggle('is-active', l === link));
        }
      });
    });

    cleanupProfileObserver();
    if ('IntersectionObserver' in window && jumpLinkEls.length) {
      const linkById = new Map();
      jumpLinkEls.forEach(l => {
        const href = l.getAttribute('href') || '';
        if (href.startsWith('#')) linkById.set(href.slice(1), l);
      });
      const observedEls = Array.from(linkById.keys()).map(id => document.getElementById(id)).filter(Boolean);
      if (observedEls.length) {
        const obs = new IntersectionObserver(entries => {
          const visible = entries.filter(en => en.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible.length) {
            const activeLink = linkById.get(visible[0].target.id);
            if (activeLink) {
              jumpLinkEls.forEach(l => l.classList.toggle('is-active', l === activeLink));
            }
          }
        }, { rootMargin: '-110px 0px -65% 0px', threshold: 0.01 });
        observedEls.forEach(el => obs.observe(el));
        window._feProfileObserver = obs;
      }
    }

    els.profileView.querySelectorAll('button[data-filter-key]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-filter-key') || '';
        const val = btn.getAttribute('data-filter-val') || '';
        if (key && val) applyTraitFilter(key, val);
      });
    });

    window.WCPPFloraFilter = function (q) {
      applyTraitFilter('q', q || '');
    };

    els.profileView.querySelectorAll('button[data-filter-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        const insectLatin = btn.getAttribute('data-insect-latin') || '';
        if (insectLatin && window.WCPPEntities && typeof window.WCPPEntities.open === 'function') {
          window.WCPPEntities.open('insect', insectLatin, btn);
          return;
        }
        const q = btn.getAttribute('data-filter-q') || '';
        applyTraitFilter('q', q);
      });
    });

    const favBtn = $('feProfileFavBtn');
    if (favBtn) {
      favBtn.addEventListener('click', () => {
        const nowSaved = toggleFavorite(plant);
        favBtn.setAttribute('aria-pressed', nowSaved ? 'true' : 'false');
        const svg = favBtn.querySelector('svg');
        if (svg) svg.setAttribute('fill', nowSaved ? 'currentColor' : 'none');
        const span = favBtn.querySelector('span');
        if (span) span.textContent = nowSaved ? 'Favourited' : 'Favourite';
      });
    }

    const printBtn = $('fePrintBtn');
    if (printBtn) printBtn.addEventListener('click', () => window.print());

    const copyBtn = $('feCopyLinkBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const labelSpan = copyBtn.querySelector('span');
        navigator.clipboard.writeText(window.location.href).then(() => {
          if (labelSpan) labelSpan.textContent = 'Copied!';
          else copyBtn.textContent = 'Copied!';
          setTimeout(() => {
            if (labelSpan) labelSpan.textContent = 'Copy Link';
            else copyBtn.textContent = 'Copy Link';
          }, 1800);
        }).catch(() => {});
      });
    }
    if (window.WCPPEntities && els.profileView) {
      els.profileView.setAttribute('data-wcpp-autolink', 'bio');
      delete els.profileView.dataset.wcppAutolinked;
      window.WCPPEntities.autolink(els.profileView);
      window.WCPPEntities.hydrateStockBadges(els.profileView);
      window.WCPPEntities.syncSaveButtons(els.profileView);
    }

    const zoomBtn = $('fePhotoZoomBtn');
    const heroImg = $('feHeroPhotoImg');
    if (zoomBtn && photoUrl) {
      zoomBtn.addEventListener('click', () => {
        const activeSrc = (heroImg && heroImg.getAttribute('src')) || photoUrl;
        const lb = document.createElement('div');
        lb.className = 'fe-lightbox';
        lb.innerHTML = '<img src="' + esc(activeSrc) + '" alt="' + esc(common) + '" decoding="async" />';
        lb.addEventListener('click', () => lb.remove());
        document.body.appendChild(lb);
      });
    }

    // Curator photo cycler (fetches real botanical photos from Wikimedia Commons + iNaturalist)
    const cycleBtn = $('fePhotoCycleBtn');
    const savePhotoBtn = $('fePhotoSaveBtn');
    const creditEl = $('feHeroPhotoCredit');
    if (cycleBtn && heroImg) {
      let photoPool = null;
      let photoIdx = 0;
      const fetchCommonsPhotos = async (query) => {
        if (!query) return [];
        try {
          const url = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json&origin=*&gsrsearch=' + encodeURIComponent(query);
          const res = await fetch(url);
          if (!res.ok) return [];
          const data = await res.json();
          const pages = Object.values((data && data.query && data.query.pages) || {});
          const out = [];
          for (const pg of pages) {
            const title = String(pg.title || '');
            if (/map|range|distribution|diagram|icon|logo|flag|herbarium|sheet|drawing|illustration/i.test(title)) continue;
            const ii = pg.imageinfo && pg.imageinfo[0];
            if (!ii || !/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
            const src = ii.thumburl || ii.url;
            if (src) out.push({ url: src, source: 'Wikimedia Commons', pageUrl: ii.descriptionurl || '' });
          }
          return out;
        } catch { return []; }
      };
      const fetchInatPhotos = async (query) => {
        if (!query) return [];
        try {
          const res = await fetch('https://api.inaturalist.org/v1/taxa?q=' + encodeURIComponent(query) + '&per_page=3');
          if (!res.ok) return [];
          const data = await res.json();
          const out = [];
          for (const t of (data && data.results) || []) {
            if (t.default_photo && t.default_photo.medium_url) {
              out.push({ url: t.default_photo.medium_url.replace('/medium.', '/large.'), source: 'iNaturalist', pageUrl: 'https://www.inaturalist.org/taxa/' + t.id });
            }
          }
          return out;
        } catch { return []; }
      };
      cycleBtn.addEventListener('click', async () => {
        const span = cycleBtn.querySelector('span');
        if (!photoPool) {
          cycleBtn.disabled = true;
          if (span) span.textContent = 'Searching…';
          const cleanLatin = String(latin || '').replace(/['‘’][^'‘’]+['‘’]/g, '').replace(/×/g, '').replace(/\s+/g, ' ').trim();
          const [c1, c2, inat] = await Promise.all([
            fetchCommonsPhotos(latin),
            cleanLatin && cleanLatin !== latin ? fetchCommonsPhotos(cleanLatin) : Promise.resolve([]),
            fetchInatPhotos(cleanLatin || latin)
          ]);
          const seen = new Set([photoUrl]);
          const merged = [{ url: photoUrl, source: 'Current', pageUrl: '' }];
          for (const item of [...c1, ...inat, ...c2]) {
            if (item.url && !seen.has(item.url)) {
              seen.add(item.url);
              merged.push(item);
            }
          }
          photoPool = merged;
          cycleBtn.disabled = false;
        }
        if (photoPool.length <= 1) {
          if (span) span.textContent = 'No others found';
          return;
        }
        photoIdx = (photoIdx + 1) % photoPool.length;
        const pick = photoPool[photoIdx];
        heroImg.src = pick.url;
        if (span) span.textContent = 'Next (' + (photoIdx + 1) + '/' + photoPool.length + ')';
        if (creditEl) {
          creditEl.innerHTML = pick.pageUrl
            ? '<a class="fe-photo-credit" href="' + esc(pick.pageUrl) + '" target="_blank" rel="noopener">Photo: ' + esc(pick.source) + ' ↗</a>'
            : '<span class="fe-photo-credit">Photo: ' + esc(pick.source) + '</span>';
        }
        if (savePhotoBtn) {
          savePhotoBtn.hidden = (pick.url === photoUrl);
          savePhotoBtn.dataset.pendingUrl = pick.url;
        }
      });
      if (savePhotoBtn) {
        savePhotoBtn.addEventListener('click', async () => {
          const newUrl = savePhotoBtn.dataset.pendingUrl;
          if (!newUrl || !window.WCPPAdmin || typeof window.WCPPAdmin.savePatchBatch !== 'function') return;
          savePhotoBtn.disabled = true;
          const span = savePhotoBtn.querySelector('span');
          if (span) span.textContent = 'Saving…';
          try {
            await window.WCPPAdmin.savePatchBatch(CURATOR_DATASET, { [plant.slug]: { Image_URL: newUrl } });
            syncPlantSummaryFromPatch(plant, getFloraPatch(plant.slug));
            if (span) span.textContent = 'Saved ✓';
            setTimeout(() => { savePhotoBtn.hidden = true; savePhotoBtn.disabled = false; if (span) span.textContent = 'Save Photo'; }, 1200);
          } catch {
            savePhotoBtn.disabled = false;
            if (span) span.textContent = 'Save failed';
          }
        });
      }
    }

    const noteInput = $('fePlantNoteInput');
    const noteStatus = $('feNoteStatus');
    if (noteInput) {
      let timer = null;
      noteInput.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          setPlantNote(plant.slug, noteInput.value);
          if (noteStatus) noteStatus.textContent = 'Saved locally at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }, 300);
      });
    }

    els.profileView.querySelectorAll('button[data-jump]').forEach(btn => {
      btn.addEventListener('click', () => openProfileBySlug(btn.getAttribute('data-jump'), true));
    });

    els.profileView.querySelectorAll('[data-toggle-fungi-links]').forEach(btn => {
      btn.addEventListener('click', () => {
        const listEl = btn.closest('.fe-pill-list');
        if (!listEl) return;
        const extras = listEl.querySelectorAll('[data-extra-fungi="1"]');
        const expanded = btn.getAttribute('aria-expanded') === 'true';
        extras.forEach(el => { el.hidden = expanded; });
        btn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        btn.textContent = expanded ? ('Show all ' + (24 + extras.length) + ' species') : 'Show fewer';
      });
    });

    // Admin / Curator full-profile editor
    const editFullBtn = $('feCuratorEditFullBtn');
    if (editFullBtn && window.WCPPAdmin) {
      editFullBtn.addEventListener('click', () => {
        const initialRec = {
          URL_Slug: plant.slug,
          Common_Name_Primary: common,
          Latin_Name: latin,
          Family: family,
          Taxonomic_Authority: authority,
          Pronunciation: pronunciation,
          Common_Names_Alt: altNames,
          Synonyms_Basionyms: synonyms,
          Image_URL: photoUrl,
          Summary_Public: leadSummary,
          Plant_Type_Tags: plantType,
          Lifecycle: lifecycle,
          Light_Tags: light,
          Moisture_Tags: moisture,
          Canadian_Hardiness_Zone: hardiness,
          Height_Display: height,
          Spread_Display: spread,
          Bloom_Months: bloom,
          Flower_Colour_Tags: flowerColour,
          Soil_Texture_Tags: soilQuick,
          pH_Range: phQuick,
          Soil_Drainage: drainageQuick,
          Maintenance_Level: maintQuick,
          Deer_Resistant: deerRes,
          Drought_Tolerance: pickFirst(n.Drought_Tolerance, x.Drought_Tolerance, c['Drought Tolerance']),
          Pet_Child_Livestock_Safety: safety,
          Edibility_Status: edibility,
          BC_CDC_Status: cdcStatus,
          Origin_BC: pickFirst(n.Origin_BC, plant.originBC, c['Origin']),
          Description_Botanical: pickFirst(n.Description_Botanical, n.Ecological_Notes, n.Description),
          Key_ID_Features: pickFirst(n.Key_ID_Features, x.Supplemental_Characteristics),
          Pollinators: pickFirst(n.Pollinators, x.Supplemental_Attracts, x.Pollinators, c['Pollinators Attracted']),
          Companion_Plants: pickFirst(n.Companion_Plants, c['Companion Plants']),
          Propagation_Methods_Cultivars: pickFirst(n.Propagation_Methods_Cultivars, x.Propagation_Methods_Cultivars, c['Propagation Methods and Time']),
          Garden_Use_Tags: pickFirst(n.Garden_Use_Tags, x.Garden_Use_Tags),
          Hulquminum_Primary: n.Hulquminum_Primary || '',
          Halqemeylem_Primary: n.Halqemeylem_Primary || '',
          SENCOTEN_Primary: n.SENCOTEN_Primary || '',
          Hulquminum_Downriver_Primary: n.Hulquminum_Downriver_Primary || '',
          Other_First_Nations_Names: n.Other_First_Nations_Names || ''
        };
        const fieldDefs = [
          { key: 'Common_Name_Primary', label: 'Common Name' },
          { key: 'Latin_Name', label: 'Latin Name' },
          { key: 'Family', label: 'Family' },
          { key: 'Taxonomic_Authority', label: 'Taxonomic Authority' },
          { key: 'Pronunciation', label: 'Pronunciation' },
          { key: 'Common_Names_Alt', label: 'Alternate Common Names' },
          { key: 'Synonyms_Basionyms', label: 'Synonyms / Basionyms' },
          { key: 'Image_URL', label: 'Photo URL (Wikimedia / iNaturalist / Nursery)' },
          { key: 'Summary_Public', label: 'Lead Summary' },
          { key: 'Plant_Type_Tags', label: 'Plant Type' },
          { key: 'Lifecycle', label: 'Lifecycle' },
          { key: 'Light_Tags', label: 'Sun / Light' },
          { key: 'Moisture_Tags', label: 'Moisture / Water' },
          { key: 'Canadian_Hardiness_Zone', label: 'Hardiness Zone' },
          { key: 'Height_Display', label: 'Height' },
          { key: 'Spread_Display', label: 'Spread' },
          { key: 'Bloom_Months', label: 'Bloom Months' },
          { key: 'Flower_Colour_Tags', label: 'Flower Colour' },
          { key: 'Soil_Texture_Tags', label: 'Soil Texture' },
          { key: 'pH_Range', label: 'Soil pH' },
          { key: 'Soil_Drainage', label: 'Soil Drainage' },
          { key: 'Maintenance_Level', label: 'Maintenance Level' },
          { key: 'Deer_Resistant', label: 'Deer Resistance' },
          { key: 'Drought_Tolerance', label: 'Drought Tolerance' },
          { key: 'Pet_Child_Livestock_Safety', label: 'Safety (Pet / Child / Livestock)' },
          { key: 'Edibility_Status', label: 'Edibility Status' },
          { key: 'BC_CDC_Status', label: 'BC Conservation Status' },
          { key: 'Origin_BC', label: 'Origin / Native Range' },
          { key: 'Description_Botanical', label: 'Botanical Description' },
          { key: 'Key_ID_Features', label: 'Key ID Features' },
          { key: 'Pollinators', label: 'Pollinators Attracted' },
          { key: 'Companion_Plants', label: 'Companion Plants' },
          { key: 'Propagation_Methods_Cultivars', label: 'Propagation Methods' },
          { key: 'Garden_Use_Tags', label: 'Garden Uses & Styles' },
          { key: 'Hulquminum_Primary', label: "Hul'q'umi'num' Name" },
          { key: 'Halqemeylem_Primary', label: "Halq'eméylem Name" },
          { key: 'SENCOTEN_Primary', label: 'SENĆOŦEN Name' },
          { key: 'Hulquminum_Downriver_Primary', label: 'Downriver Name' },
          { key: 'Other_First_Nations_Names', label: 'Other First Nations Names' }
        ];
        WCPPAdmin.openRecordModal({
          datasetKey: CURATOR_DATASET,
          title: 'Edit Plant Profile: ' + common,
          fields: fieldDefs,
          initialRecord: initialRec,
          isNew: false,
          idField: 'URL_Slug',
          onSave: (updated) => {
            syncPlantSummaryFromPatch(plant, updated);
            renderProfile(plant, details, wiki);
          }
        });
      });
    }

    // Admin / Curator revert all local edits for this plant
    const revertBtn = $('feCuratorRevertBtn');
    if (revertBtn && window.WCPPAdmin) {
      revertBtn.addEventListener('click', async () => {
        if (!confirm('Revert all local curator edits for "' + common + '"?')) return;
        const keys = Object.keys(getFloraPatch(plant.slug));
        for (const k of keys) {
          await WCPPAdmin.revertPatchField(CURATOR_DATASET, plant.slug, k);
        }
        renderProfile(plant, details, wiki);
        if (typeof WCPPAdmin.toast === 'function') {
          WCPPAdmin.toast('Reverted local edits for "' + common + '"');
        }
      });
    }

    // Inline per-field curator edit buttons
    els.profileView.querySelectorAll('button[data-edit-key]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!window.WCPPAdmin) return;
        const colKey = btn.getAttribute('data-edit-key');
        const colLabel = btn.getAttribute('data-edit-label') || colKey;
        const currentValue = (colKey in patch) ? patch[colKey] : (btn.getAttribute('data-edit-val') || n[colKey] || '');
        WCPPAdmin.openCellEditor({
          datasetKey: CURATOR_DATASET,
          recordId: plant.slug,
          recordTitle: common,
          colKey,
          colLabel,
          currentValue,
          onSave: () => {
            syncPlantSummaryFromPatch(plant, getFloraPatch(plant.slug));
            renderProfile(plant, details, wiki);
          }
        });
      });
    });

    // Per-section curator editor (lets curator edit both populated and currently-empty fields in any section)
    const SECTION_EDITOR_DEFS = {
      'fe-sec-salish': {
        title: 'Coast Salish & First Nations Names',
        fields: [
          { key: 'Hulquminum_Primary', label: "Hul'q'umi'num'" },
          { key: 'Halqemeylem_Primary', label: "Halq'eméylem" },
          { key: 'SENCOTEN_Primary', label: 'SENĆOŦEN' },
          { key: 'Hulquminum_Downriver_Primary', label: 'Downriver' },
          { key: 'Salishan_Alternates_Dialects', label: 'Alternates & Dialects' },
          { key: 'Indigenous_Part_Morphemes', label: 'Part Morphemes' },
          { key: 'Other_First_Nations_Names', label: 'Other First Nations' },
          { key: 'Salishan_Linguistic_Notes', label: 'Linguistic Notes' }
        ]
      }
    };
    sections.forEach(s => {
      const seenKeys = new Set();
      const fields = [];
      s.rows.forEach(r => {
        const k = r.key || ROW_LABEL_TO_KEY[r.label] || '';
        if (k && !seenKeys.has(k)) {
          seenKeys.add(k);
          fields.push({ key: k, label: r.label, val: (k in patch) ? patch[k] : (r.val || n[k] || '') });
        }
      });
      SECTION_EDITOR_DEFS[s.id] = { title: s.title, fields };
    });

    els.profileView.querySelectorAll('button[data-edit-section]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!window.WCPPAdmin) return;
        const secId = btn.getAttribute('data-edit-section');
        const def = SECTION_EDITOR_DEFS[secId];
        if (!def || !def.fields.length) return;
        const initialRec = { URL_Slug: plant.slug };
        def.fields.forEach(f => {
          initialRec[f.key] = (f.key in patch) ? patch[f.key] : (f.val !== undefined ? f.val : (n[f.key] || ''));
        });
        WCPPAdmin.openRecordModal({
          datasetKey: CURATOR_DATASET,
          title: def.title + ' — ' + common,
          fields: def.fields.map(f => ({ key: f.key, label: f.label })),
          initialRecord: initialRec,
          isNew: false,
          idField: 'URL_Slug',
          onSave: (updated) => {
            syncPlantSummaryFromPatch(plant, updated);
            renderProfile(plant, details, wiki);
          }
        });
      });
    });

    if (window.WCPPAdmin && typeof WCPPAdmin.syncUIState === 'function') {
      WCPPAdmin.syncUIState();
    }
  }

  function bindUI() {
    els.browseView = $('feBrowseView');
    els.profileView = $('feProfileView');
    els.searchInput = $('feSearchInput');
    els.scopeAllBtn = $('feScopeAll');
    els.scopeBcBtn = $('feScopeBc');
    els.allCountBadge = $('feAllCount');
    els.bcCountBadge = $('feBcCount');
    els.totalBadge = $('feTotalBadge');
    els.cultivarSelect = $('feCultivarSelect');
    els.typeSelect = $('feTypeSelect');
    els.lightSelect = $('feLightSelect');
    els.moistureSelect = $('feMoistureSelect');
    els.soilSelect = $('feSoilSelect');
    els.maintSelect = $('feMaintSelect');
    els.foliageSelect = $('feFoliageSelect');
    els.featureSelect = $('feFeatureSelect');
    els.zoneSelect = $('feZoneSelect');
    els.originSelect = $('feOriginSelect');
    els.cdcSelect = $('feCdcSelect');
    els.heightSelect = $('feHeightSelect');
    els.sortSelect = $('feSortSelect');
    els.favOnlyBtn = $('feFavOnlyBtn');
    els.bloomBar = $('feBloomBar');
    els.alphaCommonBtn = $('feAlphaCommon');
    els.alphaLatinBtn = $('feAlphaLatin');
    els.alphaBar = $('feAlphaBar');
    els.resultsMeta = $('feResultsMeta');
    els.grid = $('feGrid');
    els.loadMoreWrap = $('feLoadMoreWrap');
    els.loadMoreBtn = $('feLoadMoreBtn');
    els.resetBtn = $('feResetBtn');
    els.activeChips = $('feActiveChips');

    if (els.activeChips) {
      els.activeChips.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-clear-key]');
        if (!btn) return;
        const key = btn.getAttribute('data-clear-key');
        if (key === 'origin') { state.origin = ''; state.scope = 'all'; }
        else if (key === 'family') state.family = '';
        else if (key === 'habit') state.type = '';
        else if (key === 'sun') state.light = '';
        else if (key === 'water') state.moisture = '';
        else if (key === 'zone') state.zone = '';
        else if (key === 'tag') state.feature = '';
        else if (key === 'soil') state.soil = '';
        else if (key === 'maint') state.maint = '';
        else if (key === 'drought') state.drought = '';
        else if (key === 'color') state.color = '';
        else if (key === 'lifecycle') state.lifecycle = '';
        else if (key === 'growth') state.growth = '';
        else if (key === 'salinity') state.salinity = '';
        else if (key === 'drainage') state.drainage = '';
        else if (key === 'deer') state.deer = '';
        else if (key === 'propagation') state.propagation = '';
        else if (key === 'site') state.site = '';
        else if (key === 'ph') state.ph = '';
        else if (key === 'foliage') state.foliage = '';
        else if (key === 'cdc') state.cdc = '';
        else if (key === 'cultivar') state.cultivar = '';
        else if (key === 'height') state.height = '';
        else if (key && key.startsWith('bloom:')) state.bloomMonths.delete(key.slice(6));
        syncControlsFromState();
        syncUrlFromState(false);
        applyFilters();
      });
    }

    let timer = null;
    if (els.searchInput) {
      els.searchInput.addEventListener('input', () => {
        syncMoreFiltersUI();
        clearTimeout(timer);
        timer = setTimeout(() => {
          state.query = els.searchInput.value;
          syncUrlFromState(false);
          applyFilters();
        }, 120);
      });
    }
    const searchClearBtn = $('feSearchClear');
    if (searchClearBtn && els.searchInput) {
      searchClearBtn.addEventListener('click', () => {
        els.searchInput.value = '';
        state.query = '';
        syncUrlFromState(false);
        applyFilters();
        els.searchInput.focus();
      });
    }
    const moreFiltersBtn = $('feMoreFiltersBtn');
    const moreFiltersPanel = $('feMoreFiltersPanel');
    if (moreFiltersBtn && moreFiltersPanel) {
      moreFiltersBtn.addEventListener('click', () => {
        const nextHidden = !moreFiltersPanel.hidden;
        moreFiltersPanel.hidden = nextHidden;
        moreFiltersBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
      });
    }

    if (els.scopeAllBtn) els.scopeAllBtn.addEventListener('click', () => {
      state.scope = 'all';
      if (state.origin === 'native') {
        state.origin = '';
        if (els.originSelect) els.originSelect.value = '';
      }
      updateScopeUI();
      syncUrlFromState(false);
      applyFilters();
    });
    if (els.scopeBcBtn) els.scopeBcBtn.addEventListener('click', () => {
      state.scope = 'bc';
      state.origin = 'native';
      if (els.originSelect) els.originSelect.value = 'native';
      updateScopeUI();
      syncUrlFromState(false);
      applyFilters();
    });

    const selectBindings = [
      ['cultivarSelect', 'cultivar'],
      ['typeSelect', 'type'],
      ['lightSelect', 'light'],
      ['moistureSelect', 'moisture'],
      ['soilSelect', 'soil'],
      ['maintSelect', 'maint'],
      ['foliageSelect', 'foliage'],
      ['featureSelect', 'feature'],
      ['zoneSelect', 'zone'],
      ['originSelect', 'origin'],
      ['cdcSelect', 'cdc'],
      ['heightSelect', 'height'],
      ['sortSelect', 'sort']
    ];
    selectBindings.forEach(([elKey, stateKey]) => {
      if (els[elKey]) {
        els[elKey].addEventListener('change', () => {
          state[stateKey] = els[elKey].value;
          if (stateKey === 'origin') {
            state.scope = state.origin === 'native' ? 'bc' : 'all';
            updateScopeUI();
          }
          syncUrlFromState(false);
          applyFilters();
        });
      }
    });

    if (els.favOnlyBtn) {
      els.favOnlyBtn.addEventListener('click', () => {
        state.favOnly = !state.favOnly;
        els.favOnlyBtn.setAttribute('aria-pressed', state.favOnly ? 'true' : 'false');
        applyFilters();
      });
    }

    if (els.alphaCommonBtn) els.alphaCommonBtn.addEventListener('click', () => { state.alphaMode = 'common'; updateAlphaModeUI(); applyFilters(); });
    if (els.alphaLatinBtn) els.alphaLatinBtn.addEventListener('click', () => { state.alphaMode = 'latin'; updateAlphaModeUI(); applyFilters(); });
    if (els.resetBtn) els.resetBtn.addEventListener('click', resetFilters);
    if (els.loadMoreBtn) els.loadMoreBtn.addEventListener('click', renderNextBatch);

    // Multi-select Bloom Months bar
    if (els.bloomBar) {
      els.bloomBar.innerHTML = '<span class="fe-bloom-label">Bloom Months:</span>' +
        MONTHS.map(m => '<button type="button" class="fe-month-btn" data-month="' + m + '" aria-pressed="false">' + m + '</button>').join('');
      els.bloomBar.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-month]');
        if (!btn) return;
        const m = btn.getAttribute('data-month');
        if (state.bloomMonths.has(m)) state.bloomMonths.delete(m);
        else state.bloomMonths.add(m);
        updateBloomUI();
        applyFilters();
      });
    }

    // A-Z bar
    if (els.alphaBar) {
      const letters = [''].concat('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
      els.alphaBar.innerHTML = letters.map(l =>
        '<button type="button" class="fe-alpha-btn" data-letter="' + l + '" aria-pressed="' + (l === '' ? 'true' : 'false') + '">' + (l || 'All') + '</button>'
      ).join('');
      els.alphaBar.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-letter]');
        if (!btn) return;
        state.letter = btn.getAttribute('data-letter');
        updateAlphaUI();
        applyFilters();
      });
    }

    let lastPopSlug = new URLSearchParams(window.location.search).get('plant') || new URLSearchParams(window.location.search).get('id') || '';
    window.addEventListener('popstate', () => {
      const params = new URLSearchParams(window.location.search);
      const slug = params.get('plant') || params.get('id') || '';
      if (slug && slug === lastPopSlug && els.profileView && !els.profileView.hidden) {
        return;
      }
      lastPopSlug = slug;
      if (slug) openProfileBySlug(slug, false);
      else {
        ++profileRequestSeq;
        cleanupProfileObserver();
        if (els.profileView) {
          els.profileView.hidden = true;
          els.profileView.replaceChildren();
        }
        activeProfileCtx = null;
        if (els.browseView) els.browseView.hidden = false;
        readStateFromUrl();
        applyFilters();
      }
    });

    window.addEventListener('wcpp:curator-changed', () => {
      if (activeProfileCtx && els.profileView && !els.profileView.hidden) {
        syncPlantSummaryFromPatch(activeProfileCtx.plant, getFloraPatch(activeProfileCtx.plant.slug));
        renderProfile(activeProfileCtx.plant, activeProfileCtx.details, activeProfileCtx.wiki);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindUI();
    initData();
  });
})();
