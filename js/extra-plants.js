/**
 * West Coast Plant Project — Lazy-Loaded Extended Catalog & Cultivar/Subspecies Engine (v2)
 *
 * Space-saving split layout in data/extra/:
 *   species_index.json    ~6,688 base species & primary hybrids (~200 KB gz) — loaded first
 *   variant_counts.json   tiny {baseLower: [cultivars, subspecies]} map (~20 KB gz) — lets EVERY
 *                         plant (BC native, garden crop, or extra species) show cultivar/subspecies
 *                         counts immediately without fetching the full variant index
 *   variants_index.json   ~8,406 cultivars & subspecies/varieties (~280 KB gz) — loaded ONLY when
 *                         requested (toggle ON, cultivar picker opened, or variant searched)
 *   sp_<L>.json           per-letter detail records for base species ONLY
 *   var_<L>.json          per-letter delta-compressed detail records for cultivars & subspecies
 *
 * Also integrates seamlessly with window.WCPPInventory so orderable local varieties
 * (e.g. "Tomato — Early Girl (Coastal Slicer)", "Tomato — Sungold Cherry") appear right
 * alongside botanical cultivars & subspecies in every variant switcher.
 *
 * Exposes window.WCPPExtraPlants. Nothing is fetched until explicitly requested.
 */
(function (global) {
    'use strict';

    const BASE = 'data/extra/';
    const DATA_VER = '20261129b';
    const LABELS = {
        native: 'Native Plant',
        introduced: 'Introduced in BC',
        extra: 'Non-Native Plant',
        cultivar: 'Cultivar',
        subspecies: 'Subspecies / Var.',
        orderable: 'Local Start'
    };

    let speciesPromise = null;
    let countsPromise = null;
    let variantsPromise = null;

    let speciesList = [];
    let variantsList = [];
    let variantCountsMap = null;          // base_lower -> [cultivarCount, sspCount]
    let variantsByBase = null;            // base_lower -> [variantStub, ...]

    const bySlug = new Map();
    const spShardPromises = new Map();    // letter -> Promise<{slug: rec}>
    const varShardPromises = new Map();   // letter -> Promise<{_p, d}>

    function norm(s) {
        return String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9]/g, '')
            .toLowerCase();
    }

    function normWords(s) {
        return String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9\s'-]/g, ' ')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
    }

    function baseKey(s) {
        return norm(String(s || '').split('(')[0]);
    }

    function parseBaseSpecies(latinName) {
        if (!latinName) return '';
        let s = String(latinName).trim();
        s = s.replace(/\s*['‘’].+['‘’].*$/, '').trim();
        s = s.replace(/\s+\b(subsp\.|ssp\.|var\.|f\.|forma)\s+.*$/i, '').trim();
        s = s.replace(/\s+x\s+/gi, ' × ');
        return s.replace(/\s+/g, ' ').trim();
    }

    function escHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function fetchJson(url) {
        const sep = url.indexOf('?') === -1 ? '?' : '&';
        return fetch(url + sep + 'v=' + DATA_VER).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url);
            return r.json();
        });
    }

    function buildStub(cols, row, defaultKind) {
        const o = {};
        for (let i = 0; i < cols.length; i++) {
            if (row[i] !== null && row[i] !== undefined) o[cols[i]] = row[i];
        }
        o._extra = true;
        o._detailLoaded = false;
        o._kind = o._kind || defaultKind || 'species';
        o._base = o._base || parseBaseSpecies(o.Latin_Name);
        o._lepCount = 0;
        o._companionSlugSet = new Set();
        const hay = [o.Common_Name_Primary, o.Latin_Name, o._vname, o.Plant_Type_Tags].filter(Boolean).join(' ');
        o._omniSearch = hay + ' ' + normWords(hay) + ' ' + norm(hay);
        bySlug.set(o.URL_Slug, o);
        return o;
    }

    /** Load tiny variant_counts.json (~20 KB gz) so any plant can immediately show variant counts. */
    function loadVariantCounts() {
        if (!countsPromise) {
            countsPromise = fetchJson(BASE + 'variant_counts.json').then(function (data) {
                variantCountsMap = data || {};
                return variantCountsMap;
            }).catch(function (err) {
                countsPromise = null;
                throw err;
            });
        }
        return countsPromise;
    }

    /** Load species_index.json (~200 KB gz) + variant_counts.json. Fast initial search layer. */
    function loadSpeciesIndex() {
        if (!speciesPromise) {
            speciesPromise = Promise.all([
                fetchJson(BASE + 'species_index.json'),
                loadVariantCounts().catch(function () { return {}; })
            ]).then(function (res) {
                const data = res[0];
                const cols = data.columns;
                speciesList = data.rows.map(function (row) {
                    return buildStub(cols, row, 'species');
                });
                speciesNameMap = null;
                return speciesList;
            }).catch(function (err) {
                speciesPromise = null;
                throw err;
            });
        }
        return speciesPromise;
    }

    /** Load variants_index.json (~280 KB gz) on demand (cultivars + subspecies/varieties). */
    function loadVariantsIndex() {
        if (!variantsPromise) {
            variantsPromise = fetchJson(BASE + 'variants_index.json').then(function (data) {
                const cols = data.columns;
                variantsByBase = new Map();
                variantsList = data.rows.map(function (row) {
                    const o = buildStub(cols, row, 'cultivar');
                    const bk = (o._base || '').toLowerCase();
                    if (bk) {
                        if (!variantsByBase.has(bk)) variantsByBase.set(bk, []);
                        variantsByBase.get(bk).push(o);
                    }
                    return o;
                });
                // Sort each species' variants: subspecies/varieties first, then cultivars A-Z
                variantsByBase.forEach(function (list) {
                    list.sort(function (a, b) {
                        if (a._kind !== b._kind) return a._kind === 'subspecies' ? -1 : 1;
                        return String(a._vname || a.Latin_Name).localeCompare(String(b._vname || b.Latin_Name));
                    });
                });
                variantNameMap = null;
                return variantsList;
            }).catch(function (err) {
                variantsPromise = null;
                throw err;
            });
        }
        return variantsPromise;
    }

    /** Backward-compatible loader: loads species index, and optionally variants index. */
    function loadIndex(opts) {
        const wantVariants = opts && (opts.includeCultivars || opts.includeSubspecies || opts.includeVariants);
        if (wantVariants) {
            return Promise.all([loadSpeciesIndex(), loadVariantsIndex()]).then(function () {
                return speciesList.concat(variantsList);
            });
        }
        return loadSpeciesIndex();
    }

    function loadSpeciesShard(letter) {
        if (!spShardPromises.has(letter)) {
            spShardPromises.set(letter, fetchJson(BASE + 'sp_' + letter + '.json').catch(function (err) {
                spShardPromises.delete(letter);
                throw err;
            }));
        }
        return spShardPromises.get(letter);
    }

    function loadVariantShard(letter) {
        if (!varShardPromises.has(letter)) {
            varShardPromises.set(letter, fetchJson(BASE + 'var_' + letter + '.json').catch(function (err) {
                varShardPromises.delete(letter);
                throw err;
            }));
        }
        return varShardPromises.get(letter);
    }

    function hydrateVariantRecord(shardData, slug) {
        const d = shardData && shardData.d ? shardData.d : shardData;
        const diff = d && d[slug];
        if (!diff) return null;
        if (!diff._b) return diff;
        const parent = (shardData._p && shardData._p[diff._b]) || {};
        const full = Object.assign({}, parent);
        if (Array.isArray(diff._x)) {
            diff._x.forEach(function (k) { delete full[k]; });
        }
        Object.keys(diff).forEach(function (k) {
            if (k !== '_b' && k !== '_x') full[k] = diff[k];
        });
        return full;
    }

    /** Fetch full details for one extra plant (species OR cultivar/subspecies) and hydrate into its stub. */
    function loadDetail(slugOrPlant) {
        const p = typeof slugOrPlant === 'string' ? bySlug.get(slugOrPlant) : slugOrPlant;
        if (!p || !p._extra) return Promise.resolve(p || null);
        if (p._detailLoaded) return Promise.resolve(p);
        const isVar = p._kind && p._kind !== 'species';
        const loader = isVar ? loadVariantShard(p._shard) : loadSpeciesShard(p._shard);
        return loader.then(function (shard) {
            const rec = isVar ? hydrateVariantRecord(shard, p.URL_Slug) : (shard && shard[p.URL_Slug]);
            if (rec) {
                Object.assign(p, rec);
                // Mirror combined safety into Warnings_Toxicity_Pests (stored once to save space)
                if (p.Pet_Child_Livestock_Safety && !p.Warnings_Toxicity_Pests) {
                    p.Warnings_Toxicity_Pests = p.Pet_Child_Livestock_Safety;
                }
            }
            p._detailLoaded = true;
            return p;
        });
    }

    /** Instant cultivar/subspecies counts for ANY Latin name (works for native & crop species too!). */
    function getVariantCounts(latinName, commonName) {
        const base = parseBaseSpecies(latinName).toLowerCase();
        const pair = (variantCountsMap && base) ? variantCountsMap[base] : null;
        let cultivars = pair ? (pair[0] || 0) : 0;
        let subspecies = pair ? (pair[1] || 0) : 0;
        // Also check genus-level cultivar groups (e.g. Tulipa, Dahlia, Iris) when latinName is genus-only
        let orderable = 0;
        if (global.WCPPInventory && typeof global.WCPPInventory.getOrderableVariants === 'function' && global.WCPPInventory.isLoaded()) {
            const ord = global.WCPPInventory.getOrderableVariants({ latinName: latinName, commonName: commonName });
            orderable = ord.length;
        }
        return { cultivars: cultivars, subspecies: subspecies, orderable: orderable, total: cultivars + subspecies + orderable };
    }

    /** Async: fetch all extra cultivars & subspecies for a given base species (or genus). */
    function getVariantsForBase(latinName) {
        const base = parseBaseSpecies(latinName).toLowerCase();
        if (!base) return Promise.resolve([]);
        return loadVariantsIndex().then(function () {
            return (variantsByBase && variantsByBase.get(base)) ? variantsByBase.get(base).slice() : [];
        });
    }

    /** Return loaded extra stubs filtered by inclusion flags. */
    function getLoaded(opts) {
        const o = opts || {};
        const incSp = o.includeSpecies !== false;
        const incCult = Boolean(o.includeCultivars);
        const incSsp = Boolean(o.includeSubspecies);
        let out = incSp ? speciesList.slice() : [];
        if ((incCult || incSsp) && variantsList.length) {
            for (let i = 0; i < variantsList.length; i++) {
                const v = variantsList[i];
                if ((v._kind === 'cultivar' && incCult) || (v._kind === 'subspecies' && incSsp)) {
                    out.push(v);
                }
            }
        }
        return out;
    }

    /** Fast ranked search across loaded extra plants. */
    function search(query, opts) {
        const o = opts || {};
        const q = normWords(query);
        if (!q || q.length < 2) return [];
        const terms = q.split(' ').filter(Boolean);
        const limit = o.limit || 40;
        const pool = getLoaded(o);
        const exact = [], starts = [], contains = [];
        for (let i = 0; i < pool.length; i++) {
            const p = pool[i];
            const hay = p._omniSearch;
            let ok = true;
            for (let t = 0; t < terms.length; t++) {
                if (hay.indexOf(terms[t]) === -1) { ok = false; break; }
            }
            if (!ok) continue;
            const cn = normWords(p.Common_Name_Primary);
            const ln = normWords(p.Latin_Name);
            if (cn === q || ln === q) exact.push(p);
            else if (cn.indexOf(q) === 0 || ln.indexOf(q) === 0) starts.push(p);
            else contains.push(p);
            if (exact.length + starts.length >= limit * 2 && contains.length >= limit) break;
        }
        return exact.concat(starts, contains).slice(0, limit);
    }

    // ---- Exact-name companion lookup (species first, then variants if loaded) ----
    let speciesNameMap = null;
    let variantNameMap = null;

    function ensureSpeciesNameMap() {
        if (!speciesNameMap && speciesList.length) {
            speciesNameMap = new Map();
            speciesList.slice().sort(function (a, b) { return a.Latin_Name.length - b.Latin_Name.length; })
                .forEach(function (p) {
                    [p.Latin_Name, p.Common_Name_Primary].forEach(function (n) {
                        const k = baseKey(n);
                        if (k.length > 3 && !speciesNameMap.has(k)) speciesNameMap.set(k, p.URL_Slug);
                    });
                });
        }
        return speciesNameMap;
    }

    function ensureVariantNameMap() {
        if (!variantNameMap && variantsList.length) {
            variantNameMap = new Map();
            variantsList.slice().sort(function (a, b) { return a.Latin_Name.length - b.Latin_Name.length; })
                .forEach(function (p) {
                    [p.Latin_Name, p.Common_Name_Primary].forEach(function (n) {
                        const k = baseKey(n);
                        if (k.length > 3 && !variantNameMap.has(k)) variantNameMap.set(k, p.URL_Slug);
                    });
                });
        }
        return variantNameMap;
    }

    function findSlugByName(name) {
        if (!name) return null;
        if (bySlug.has(name)) return name;
        const k = baseKey(name);
        if (!k || k.length < 3) return null;
        const sm = ensureSpeciesNameMap();
        if (sm && sm.has(k)) return sm.get(k);
        const vm = ensureVariantNameMap();
        if (vm && vm.has(k)) return vm.get(k);
        return null;
    }

    /** Async resolver for URLs or companion clicks that might point to a not-yet-loaded variant. */
    function resolveSlugAsync(slugOrName) {
        if (!slugOrName) return Promise.resolve(null);
        return loadSpeciesIndex().then(function () {
            const hit = findSlugByName(slugOrName);
            if (hit) return hit;
            return loadVariantsIndex().then(function () {
                return findSlugByName(slugOrName);
            });
        });
    }

    /** Detect if a user's search string explicitly hints at a cultivar or subspecies. */
    function queryLooksLikeVariant(q) {
        if (!q) return false;
        return /['‘’]|\b(var\.|ssp\.|subsp\.|f\.|cultivar|subspecies|variety)\b/i.test(String(q));
    }

    /** Render consistent origin + taxon pills (Native Plant / Introduced in BC / Non-Native Plant + Cultivar / Subspecies). */
    function renderOriginPills(p, opts) {
        const showNative = !opts || opts.showNative !== false;
        const pills = [];
        if (p && p._extra) {
            const title = p._nativeBase
                ? (p._kind === 'subspecies'
                    ? ' title="Subspecies/variety of BC native species ' + escHtml(p._base || '') + '; check regional range"'
                    : ' title="Cultivar of BC native species ' + escHtml(p._base || '') + '"')
                : '';
            pills.push('<span class="origin-pill origin-extra"' + title + '>' + LABELS.extra + '</span>');
            if (p._kind === 'cultivar') {
                pills.push('<span class="origin-pill origin-cultivar">' + LABELS.cultivar + '</span>');
            } else if (p._kind === 'subspecies') {
                pills.push('<span class="origin-pill origin-subspecies">' + LABELS.subspecies + '</span>');
            }
        } else if (showNative) {
            const obc = String((p && (p.Native_Status || p.Origin_BC || p.Origin_Status_BC)) || '').trim().toLowerCase();
            if (obc === 'naturalized') {
                pills.push('<span class="origin-pill origin-naturalized" title="Naturalized in BC">Naturalized</span>');
            } else if (obc === 'cultivar/hybrid' || obc === 'hybrid') {
                pills.push('<span class="origin-pill origin-hybrid" title="Cultivar or hybrid plant">Cultivar / Hybrid</span>');
            } else if (obc === 'non-native') {
                pills.push('<span class="origin-pill origin-introduced" title="Non-native species">' + LABELS.extra + '</span>');
            } else if (obc && obc !== 'native') {
                pills.push('<span class="origin-pill origin-introduced" title="Documented in BC flora as an introduced (non-native) species">' + LABELS.introduced + '</span>');
            } else {
                pills.push('<span class="origin-pill origin-native">' + LABELS.native + '</span>');
            }
            if (p && p.Present_Subtaxa_BC && p.Present_Subtaxa_BC !== p.Latin_Name) {
                pills.push('<span class="origin-pill origin-subspecies">' + LABELS.subspecies + '</span>');
            }
        }
        return pills.join(' ');
    }

    /** Map a hydrated extra plant into garden.html's row array schema (matching headerRow). */
    function toGardenRowArray(p, headerRow) {
        const row = new Array(headerRow.length).fill('');
        const colIdx = {};
        headerRow.forEach(function (h, i) {
            const k = String(h || '').trim();
            if (k && !(k in colIdx)) colIdx[k] = i;
        });
        const set = function (col, val) {
            const i = colIdx[col];
            if (i !== undefined && val != null && String(val).trim() !== '') row[i] = String(val).trim();
        };
        const dispCommon = p._vname
            ? (p.Common_Name_Primary ? (p.Common_Name_Primary + ' ' + p._vname) : p.Latin_Name)
            : (p.Common_Name_Primary || p.Latin_Name);
        set('Latin Name', p.Latin_Name);
        set('Common Name', dispCommon);
        set('Family', p.Family);
        set('Lifecycle', [p.Plant_Type_Tags, p.Foliage_Persistence, p.Supplemental_Dormancy].filter(Boolean).join(' • '));
        set('General Information', p.Summary_Public || p.Description_Botanical);
        set('Origin', p.Supplemental_Native_Region
            ? ('Non-Native in BC • Recorded Native Region(s): ' + p.Supplemental_Native_Region)
            : (p._nativeBase
                ? (p._kind === 'subspecies'
                    ? ('Subspecies/Var. of BC Native ' + p._base + ' (check regional range)')
                    : ('Cultivar of BC Native ' + p._base))
                : 'Non-Native Plant (Extended Catalog)'));
        const seenTok = new Set(), uses = [];
        [p.Garden_Use_Tags, p.Key_Features_Tags, p.Supplemental_Characteristics, p.Supplemental_Garden_Styles].forEach(function (src) {
            String(src || '').split(/[;,]/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (tok) {
                const k = tok.toLowerCase(); if (!seenTok.has(k)) { seenTok.add(k); uses.push(tok); }
            });
        });
        set('Characteristics / Uses', uses.join('; '));
        set('Pollinators Attracted', p.Pollinators || p.Supplemental_Attracts);
        set('Toxicity & Pet Safety', p.Pet_Child_Livestock_Safety ? String(p.Pet_Child_Livestock_Safety).replace(/\s*\|\s*/g, '; ') : '');
        set('Deer Resistance', p.Deer_Resistant);
        set('Height', p.Height_Display || p.Supplemental_Size);
        set('Spread', p.Supplemental_Spread);
        set('Spacing', p.Supplemental_Spacing);
        set('Maintenance', p.Maintenance_Level || p.Supplemental_Ease_of_care);
        set('Hardiness Zone (Canada)', p.Canadian_Hardiness_Zone);
        set('Light', p.Light_Tags ? String(p.Light_Tags).replace(/;\s*/g, ', ') : '');
        set('Drought Tolerance', p.Drought_Tolerance);
        set('Water Needs', p.Moisture_Tags);
        set('Suitable Soil', p.Soil_Texture_Tags ? String(p.Soil_Texture_Tags).replace(/;\s*/g, ', ') : '');
        set('Drainage', p.Supplemental_Soil_Drainage);
        set('pH', p.pH_Range);
        set('Flower Colour (Corolla)', p.Flower_Colour_Tags);
        set('Flower Bloom Time', p.Bloom_Months ? String(p.Bloom_Months).replace(/;\s*/g, ', ') : '');
        set('Propagation Methods and Time', p.Propagation_Methods_Cultivars);
        set('Season of Interest', p.Season_of_Interest);
        set('Landscaping Ideas', [p.Garden_Use_Tags, p.Supplemental_Garden_Styles].filter(Boolean).join('; '));
        row._extraSlug = p.URL_Slug;
        row._extraPlant = p;
        return row;
    }

    global.WCPPExtraPlants = {
        LABELS: LABELS,
        parseBaseSpecies: parseBaseSpecies,
        queryLooksLikeVariant: queryLooksLikeVariant,
        loadVariantCounts: loadVariantCounts,
        loadSpeciesIndex: loadSpeciesIndex,
        loadVariantsIndex: loadVariantsIndex,
        loadIndex: loadIndex,
        loadDetail: loadDetail,
        getVariantCounts: getVariantCounts,
        getVariantsForBase: getVariantsForBase,
        getLoaded: getLoaded,
        search: search,
        findSlugByName: findSlugByName,
        resolveSlugAsync: resolveSlugAsync,
        renderOriginPills: renderOriginPills,
        toGardenRowArray: toGardenRowArray,
        get: function (slug) { return bySlug.get(slug) || null; },
        isExtra: function (slug) { return bySlug.has(slug); },
        isIndexLoaded: function () { return speciesList.length > 0; },
        isSpeciesLoaded: function () { return speciesList.length > 0; },
        isVariantsLoaded: function () { return variantsList.length > 0; },
        isCountsLoaded: function () { return variantCountsMap !== null; },
        allSpecies: function () { return speciesList; },
        allVariants: function () { return variantsList; },
        all: function () { return speciesList.concat(variantsList); }
    };
})(window);
