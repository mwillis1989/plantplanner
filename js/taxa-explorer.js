/* =========================================================================
   West Coast Plant Project — BC Taxa Explorer (Fungi, Algae, Liverworts &
   Hornworts, Slime Molds, BC Fauna) backed by Cloudflare D1 (/api/taxa)
   ========================================================================= */
(function () {
  'use strict';

  const GROUP_META = {
    plants: {
      label: 'Plants',
      subtitle:
        'Look up any garden plant, crop, ornamental, or British Columbia native species in one place—with full growing profiles, Coast Salish names, and companion planting notes loaded on demand.',
      searchPlaceholder: 'Search by common name, Latin name, or family (e.g. Salal, Tomato, Acer)…',
      badgeSuffix: 'plants',
    },
    fungi: {
      label: 'Fungi',
      subtitle:
        'Explore British Columbia fungi and mushrooms from E-Flora BC—filter by edibility, morphology, and family, with field traits (cap, gills, pores, spores, odor) loaded on demand.',
      searchPlaceholder: 'Search fungi by common name, Latin name, or family (e.g. Chanterelle, Amanita, Boletus)…',
      badgeSuffix: 'fungi species',
    },
    algae: {
      label: 'Algae',
      subtitle:
        'Browse marine and freshwater algae recorded in British Columbia from E-Flora BC—with bathymetry, habitat notes, and taxonomic descriptions.',
      searchPlaceholder: 'Search algae by name or family (e.g. Kelp, Ulva, Nereocystis)…',
      badgeSuffix: 'algae species',
    },
    bryophytes: {
      label: 'Liverworts & Hornworts',
      subtitle:
        'Explore British Columbia liverworts and hornworts from E-Flora BC—with distinguishing traits, habitat notes, and global distribution.',
      searchPlaceholder: 'Search liverworts & hornworts (e.g. Marchantia, Pellia, Jungermannia)…',
      badgeSuffix: 'liverworts & hornworts',
    },
    slime_molds: {
      label: 'Slime Molds',
      subtitle:
        'Discover British Columbia slime molds (myxomycetes) recorded in E-Flora BC, with alternate names and reference atlas links.',
      searchPlaceholder: 'Search slime molds (e.g. Arcyria, Fuligo, Trichia)…',
      badgeSuffix: 'slime mold species',
    },
    insects: {
      label: 'Insects',
      subtitle:
        'Explore British Columbia insects from E-Fauna BC—filter by order, family, and origin status, with habitat, diet, and ecology notes.',
      searchPlaceholder: 'Search insects by common name, Latin name, or order (e.g. Bumble bee, Monarch, Coleoptera)…',
      badgeSuffix: 'insect species',
    },
    fish: {
      label: 'Fish',
      subtitle:
        'Browse freshwater and marine fish recorded in British Columbia from E-Fauna BC—filter by family, origin status, and conservation list.',
      searchPlaceholder: 'Search fish by common name, Latin name, or family (e.g. Salmon, Trout, Rockfish)…',
      badgeSuffix: 'fish species',
    },
    birds: {
      label: 'Birds',
      subtitle:
        'Explore British Columbia birds from E-Fauna BC—filter by family, origin status, and conservation list, with habitat and ecology notes.',
      searchPlaceholder: 'Search birds by common name, Latin name, or family (e.g. Owl, Eagle, Warbler)…',
      badgeSuffix: 'bird species',
    },
    mammals: {
      label: 'Mammals',
      subtitle:
        'Discover British Columbia mammals, bats, and pinnipeds from E-Fauna BC—filter by subgroup, family, and conservation status.',
      searchPlaceholder: 'Search mammals by common name, Latin name, or family (e.g. Bear, Orca, Bat)…',
      badgeSuffix: 'mammal species',
    },
    herps: {
      label: 'Reptiles & Amphibians',
      subtitle:
        'Browse British Columbia reptiles and amphibians from E-Fauna BC—filter by subgroup, family, and conservation status.',
      searchPlaceholder: 'Search reptiles & amphibians (e.g. Salamander, Garter Snake, Frog)…',
      badgeSuffix: 'reptile & amphibian species',
    },
    spiders_myriapods: {
      label: 'Spiders & Ticks',
      subtitle:
        'Explore British Columbia spiders, ticks, millipedes, and centipedes from E-Fauna BC—filter by subgroup and family.',
      searchPlaceholder: 'Search spiders, ticks & myriapods (e.g. Orb-weaver, Tick, Millipede)…',
      badgeSuffix: 'spider & tick species',
    },
    crustaceans: {
      label: 'Crustaceans',
      subtitle:
        'Browse British Columbia crabs, shrimps, amphipods, barnacles, and other crustaceans from E-Fauna BC.',
      searchPlaceholder: 'Search crustaceans (e.g. Crab, Shrimp, Barnacle, Amphipod)…',
      badgeSuffix: 'crustacean species',
    },
    molluscs: {
      label: 'Molluscs',
      subtitle:
        'Explore British Columbia gastropods, bivalves, land snails, chitons, and cephalopods from E-Fauna BC.',
      searchPlaceholder: 'Search molluscs (e.g. Slug, Clam, Octopus, Chiton)…',
      badgeSuffix: 'mollusc species',
    },
    marine_worms: {
      label: 'Marine Inverts & Worms',
      subtitle:
        'Discover British Columbia polychaete worms, echinoderms, sponges, corals, anemones, and hydroids from E-Fauna BC.',
      searchPlaceholder: 'Search marine inverts & worms (e.g. Sea Star, Anemone, Sponge)…',
      badgeSuffix: 'marine invert & worm species',
    },
    other: {
      label: 'Other',
      subtitle:
        'Browse additional British Columbia wildlife and invertebrate groups recorded in E-Fauna BC.',
      searchPlaceholder: 'Search other BC wildlife by common or Latin name…',
      badgeSuffix: 'other species',
    },
  };

  const FAUNA_GROUPS = [
    'insects',
    'fish',
    'birds',
    'mammals',
    'herps',
    'spiders_myriapods',
    'crustaceans',
    'molluscs',
    'marine_worms',
    'other',
  ];
  const TAXA_GROUPS = ['fungi', 'algae', 'bryophytes', 'slime_molds', ...FAUNA_GROUPS];

  function isFaunaGroup(g) {
    return FAUNA_GROUPS.includes(g);
  }

  const ORDER_LABELS = {
    Coleoptera: 'Beetles (Coleoptera)',
    Lepidoptera: 'Butterflies & Moths (Lepidoptera)',
    Hemiptera: 'True Bugs (Hemiptera)',
    Trichoptera: 'Caddisflies (Trichoptera)',
    Hymenoptera: 'Bees, Wasps & Ants (Hymenoptera)',
    Diptera: 'Flies (Diptera)',
    Ephemeroptera: 'Mayflies (Ephemeroptera)',
    Odonata: 'Dragonflies & Damselflies (Odonata)',
    Neuroptera: 'Lacewings (Neuroptera)',
    Raphidioptera: 'Snakeflies (Raphidioptera)',
    Megaloptera: 'Dobsonflies & Alderflies (Megaloptera)',
    Mecoptera: 'Scorpionflies (Mecoptera)',
    Grylloblattodea: 'Ice Crawlers (Grylloblattodea)',
    Blattodea: 'Cockroaches (Blattodea)',
    Plecoptera: 'Stoneflies (Plecoptera)',
    Dermaptera: 'Earwigs (Dermaptera)',
    Isoptera: 'Termites (Isoptera)',
    Strepsiptera: 'Twisted-Wing Insects (Strepsiptera)',
    Protura: 'Coneheads (Protura)',
    Thysanura: 'Silverfish (Thysanura)',
    Mantodea: 'Mantises (Mantodea)',
    Collembola: 'Springtails (Collembola)',
    Thysanoptera: 'Thrips (Thysanoptera)',
    Phthiraptera: 'Lice (Phthiraptera)',
    Psocoptera: 'Booklice & Barklice (Psocoptera)',
    Archaeognatha: 'Jumping Bristletails (Archaeognatha)',
  };

  function formatOrderLabel(raw) {
    return ORDER_LABELS[raw] || raw;
  }

  // Clean inline SVG taxon silhouettes (no emojis, no AI images)
  const GROUP_ICONS = {
    fungi:
      '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12a7 7 0 0 1 14 0H5z"/><path d="M10 12v5a2 2 0 0 0 4 0v-5"/><path d="M8.5 9.5h.01"/><path d="M14.5 8.5h.01"/><path d="M11.5 7h.01"/></svg>',
    algae:
      '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21c0-4 2-6 0-10s2-6 0-8"/><path d="M15 21c0-3-2-5 0-9s-2-5 0-7"/><path d="M6 15c2 0 3 2 3 4"/><path d="M18 13c-2 0-3 2-3 4"/></svg>',
    bryophytes:
      '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21V9"/><path d="M12 13c-4 0-6-3-6-6 3 0 6 2 6 6z"/><path d="M12 11c4 0 6-3 6-6-3 0-6 2-6 6z"/><path d="M12 17c-3 0-5-2-5-4 2 0 5 1 5 4z"/><path d="M12 17c3 0 5-2 5-4-2 0-5 1-5 4z"/></svg>',
    slime_molds:
      '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="14" r="3"/><circle cx="15" cy="10" r="2.5"/><circle cx="16.5" cy="16.5" r="2"/><path d="M10.5 12.2l2.5-1.2"/><path d="M10.8 15.1l3.8 1"/><path d="M15.6 12.4l.4 2.1"/></svg>',
    fauna:
      '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 14c-2.5 0-4.5 1.8-4.5 3.6 0 1.3 1 2.4 2.3 2.4.8 0 1.5-.3 2.2-.3s1.4.3 2.2.3c1.3 0 2.3-1.1 2.3-2.4C16.5 15.8 14.5 14 12 14z"/><circle cx="7.5" cy="10.5" r="1.7"/><circle cx="10.5" cy="7.5" r="1.7"/><circle cx="13.5" cy="7.5" r="1.7"/><circle cx="16.5" cy="10.5" r="1.7"/></svg>',
  };

  const PHOTO_CACHE_KEY = 'wcpp_taxa_photo_cache_v1';
  const PHOTO_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const MAX_CACHE_ENTRIES = 600;
  const MAX_CONCURRENT_PHOTOS = 4;

  const DETAIL_ORDER = [
    'Summary',
    'Species Description',
    'Description',
    'Introduction',
    'Family Description',
    'Edibility',
    'Cap',
    'Gills',
    'Pores',
    'Stem',
    'Flesh',
    'Veil',
    'Odor',
    'Taste',
    'Spore Deposit',
    'Microscopic',
    'Distinguishing Characteristics',
    'Habit',
    'Bathymetry',
    'Biology / Ecology',
    'Diet / Food',
    'Reproduction / Breeding',
    'Reproduction',
    'Habitat / Range',
    'Habitat',
    'Distribution / Range',
    'World Distribution',
    'Similar Species',
    'Conservation / Threats',
    'Taxonomic Notes',
    'Subtaxa',
    'Atlas URL',
  ];

  const state = {
    activeGroup: 'plants',
    counts: {},
    facetsCache: {},
    plantsBadgeText: '',
    query: '',
    family: '',
    origin: '',
    bcList: '',
    speciesGroup: '',
    faunaCat: '',
    edibility: '',
    morphology: '',
    habitat: '',
    letter: '',
    sort: 'common',
    page: 1,
    total: 0,
    hasMore: false,
    items: [],
    loading: false,
    reqSeq: 0,
    modalLastFocus: null,
    visibility: 'visible',
    incompleteOnly: false,
    selectedIds: new Set(),
    curatorStatus: '',
  };

  function isCuratorMode() {
    return (
      document.body.classList.contains('curator-mode') ||
      Boolean(
        window.WCPPAdmin &&
          typeof window.WCPPAdmin.isLoggedIn === 'function' &&
          window.WCPPAdmin.isLoggedIn(),
      )
    );
  }

  const ICON_EYE_OFF =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  const ICON_EYE =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const ICON_CHECK =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

  let photoCache = loadPhotoCache();
  let photoMemPending = new Map();
  let photoQueue = [];
  let photoActive = 0;
  let photoObserver = null;
  let searchTimer = null;
  let taxaFetchCtrl = null;

  function $(id) {
    return document.getElementById(id);
  }

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatOriginLabel(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    // Brand rule: never show standalone "Native" or "BC Native" in UI labels/badges
    if (/^native$/i.test(s)) return 'Native to BC';
    if (/^exotic$/i.test(s)) return 'Introduced / Exotic';
    return s;
  }

  function formatNumber(n) {
    const num = Number(n) || 0;
    return num.toLocaleString('en-CA');
  }

  function loadPhotoCache() {
    try {
      const raw = localStorage.getItem(PHOTO_CACHE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  let saveCacheTimer = null;
  function scheduleSavePhotoCache() {
    if (saveCacheTimer) return;
    saveCacheTimer = setTimeout(() => {
      saveCacheTimer = null;
      try {
        const entries = Object.entries(photoCache);
        if (entries.length > MAX_CACHE_ENTRIES) {
          entries.sort((a, b) => (b[1]?.t || 0) - (a[1]?.t || 0));
          photoCache = Object.fromEntries(entries.slice(0, MAX_CACHE_ENTRIES));
        }
        localStorage.setItem(PHOTO_CACHE_KEY, JSON.stringify(photoCache));
      } catch {
        // Storage quota full — ignore
      }
    }, 1200);
  }

  function getCachedPhoto(key) {
    const hit = photoCache[key];
    if (!hit || !hit.t) return undefined;
    if (Date.now() - hit.t > PHOTO_CACHE_TTL_MS) {
      delete photoCache[key];
      return undefined;
    }
    return hit.u ? { url: hit.u, source: hit.s || 'iNaturalist', pageUrl: hit.p || '' } : null;
  }

  function setCachedPhoto(key, info) {
    photoCache[key] = info
      ? { u: info.url, s: info.source, p: info.pageUrl || '', t: Date.now() }
      : { u: '', t: Date.now() };
    scheduleSavePhotoCache();
  }

  async function lookupTaxonPhoto(sciName) {
    const clean = String(sciName || '')
      .replace(/\s+(subsp\.|ssp\.|var\.|f\.)\s+.*$/i, '')
      .trim();
    if (!clean) return null;

    const cached = getCachedPhoto(clean);
    if (cached !== undefined) return cached;
    if (photoMemPending.has(clean)) return photoMemPending.get(clean);

    const p = (async () => {
      // 1. iNaturalist taxa endpoint
      try {
        const res = await fetch(
          'https://api.inaturalist.org/v1/taxa?q=' + encodeURIComponent(clean) + '&per_page=3',
        );
        if (res.ok) {
          const data = await res.json();
          const results = (data && data.results) || [];
          const lower = clean.toLowerCase();
          const exact =
            results.find((r) => String(r.name || '').toLowerCase() === lower) ||
            results.find((r) => String(r.name || '').toLowerCase().startsWith(lower.split(' ')[0])) ||
            null;
          if (exact && exact.default_photo && exact.default_photo.medium_url) {
            const info = {
              url: exact.default_photo.medium_url,
              source: 'iNaturalist',
              pageUrl: 'https://www.inaturalist.org/taxa/' + exact.id,
            };
            setCachedPhoto(clean, info);
            return info;
          }
        }
      } catch {
        // Fall through to Wikipedia
      }

      // 2. Wikipedia REST summary fallback
      try {
        const res = await fetch(
          'https://en.wikipedia.org/api/rest_v1/page/summary/' +
            encodeURIComponent(clean.replace(/\s+/g, '_')),
        );
        if (res.ok) {
          const data = await res.json();
          const thumb = data && data.thumbnail && data.thumbnail.source;
          if (thumb) {
            const info = {
              url: thumb,
              source: 'Wikipedia',
              pageUrl: (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) || '',
            };
            setCachedPhoto(clean, info);
            return info;
          }
        }
      } catch {
        // Ignore network errors
      }

      setCachedPhoto(clean, null);
      return null;
    })().finally(() => {
      photoMemPending.delete(clean);
    });

    photoMemPending.set(clean, p);
    return p;
  }

  function pumpPhotoQueue() {
    while (photoActive < MAX_CONCURRENT_PHOTOS && photoQueue.length > 0) {
      const task = photoQueue.shift();
      if (!task || !task.el.isConnected) continue;
      photoActive++;
      lookupTaxonPhoto(task.sci)
        .then((info) => {
          if (info && info.url && task.el.isConnected) {
            applyPhotoToSlot(task.el, info, task.alt);
          }
        })
        .finally(() => {
          photoActive--;
          pumpPhotoQueue();
        });
    }
  }

  function applyPhotoToSlot(slot, info, altText) {
    const img = document.createElement('img');
    img.src = info.url;
    img.alt = altText || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('load', () => {
      if (!slot.isConnected) return;
      slot.classList.add('has-photo');
      slot.setAttribute('data-photo-source', info.source || '');
    });
    img.addEventListener('error', () => {
      img.remove();
    });
    slot.innerHTML = '';
    slot.appendChild(img);
    if (info.source) {
      const credit = document.createElement('span');
      credit.className = 'fe-taxa-photo-credit';
      credit.textContent = info.source;
      slot.appendChild(credit);
    }
  }

  function observePhotoSlots(root) {
    if (!('IntersectionObserver' in window)) return;
    if (!photoObserver) {
      photoObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const slot = entry.target;
            photoObserver.unobserve(slot);
            const sci = slot.getAttribute('data-sci') || '';
            const alt = slot.getAttribute('data-alt') || sci;
            if (!sci) continue;
            const cached = getCachedPhoto(
              sci.replace(/\s+(subsp\.|ssp\.|var\.|f\.)\s+.*$/i, '').trim(),
            );
            if (cached !== undefined) {
              if (cached && cached.url) applyPhotoToSlot(slot, cached, alt);
            } else {
              photoQueue.push({ el: slot, sci, alt });
              pumpPhotoQueue();
            }
          }
        },
        { rootMargin: '160px 0px' },
      );
    }
    const slots = root.querySelectorAll('.fe-taxa-thumb[data-sci]:not(.has-photo)');
    for (const slot of slots) {
      photoObserver.observe(slot);
    }
  }

  function isTrinomialSubspecies(sci) {
    return /^[A-Z][a-z]+\s+[a-z][a-z-]+\s+[a-z][a-z-]+$/.test(String(sci || '').trim());
  }

  function formatSummary(raw) {
    let s = String(raw || '').replace(/([.!?])n([A-Z])/g, '$1 $2');
    // Strip E-Fauna scraping prefix artifacts
    s = s.replace(/^(?:and\s+)?Subspecies\s+Information\s*[:\-–—]?\s*/i, '');
    // Fix minor auto-generated e-fauna summary grammar quirks
    s = s.replace(/\bis a exotic\b/gi, 'is an exotic');
    s = s.replace(/\bis a introduced\b/gi, 'is an introduced');
    s = s.replace(/\bis a native birds\b/gi, 'is a native bird');
    s = s.replace(/\bis a birds\b/gi, 'is a bird');
    s = s.replace(/\bis a echinoderms\b/gi, 'is an echinoderm');
    s = s.replace(/\bis a amphipods\b/gi, 'is an amphipod');
    s = s.replace(/\bis a gastropods\b/gi, 'is a gastropod');
    s = s.replace(/\bis a bivalves\b/gi, 'is a bivalve');
    s = s.replace(/\bis a (native |exotic |introduced )?mammals\b/gi, 'is a $1mammal');
    s = s.replace(/\bis a (native |exotic |introduced )?reptiles\b/gi, 'is a $1reptile');
    s = s.replace(/\bis a (native |exotic |introduced )?amphibians\b/gi, 'is a $1amphibian');
    s = s.replace(/\bis a (native |exotic |introduced )?spiders\b/gi, 'is a $1spider');
    return s;
  }

  const MINOR_WORDS = new Set(['of', 'in', 'and', 'or', 'the', 'a', 'an', 'to', 'for', 'with', 'on', 'at', 'by', 'vs.']);
  const UPPER_TOKENS = new Set(['BC', 'US', 'UK', 'PNW', 'ID', 'NA']);

  function titleCaseText(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    return s
      .split(';')
      .map((seg) => {
        const words = seg.trim().split(/\s+/);
        let inParen = false;
        let pIdx = 0;
        return words
          .map((w, idx) => {
            if (w.includes('(')) {
              inParen = true;
              pIdx = 0;
            }
            if (inParen && pIdx > 0) {
              const prev = words[idx - 1].replace(/^\(+/, '');
              if (/^[A-Za-z]\.$/.test(prev)) {
                if (w.includes(')')) inParen = false;
                pIdx++;
                return w.toLowerCase();
              }
            }
            const m = w.match(/^([^A-Za-z0-9]*)([A-Za-z0-9.'’-]+)([^A-Za-z0-9]*)$/);
            let out = w;
            if (m) {
              const [, lead, core, trail] = m;
              if (UPPER_TOKENS.has(core.toUpperCase())) {
                out = lead + core.toUpperCase() + trail;
              } else if (/^[A-Za-z]\.$/.test(core)) {
                out = lead + core[0].toUpperCase() + '.' + trail;
              } else if (core.includes('-')) {
                out =
                  lead +
                  core
                    .split('-')
                    .map((p, i) =>
                      i > 0 && MINOR_WORDS.has(p.toLowerCase()) ? p.toLowerCase() : p.slice(0, 1).toUpperCase() + p.slice(1),
                    )
                    .join('-') +
                  trail;
              } else if (idx > 0 && !lead.endsWith('(') && MINOR_WORDS.has(core.toLowerCase())) {
                out = lead + core.toLowerCase() + trail;
              } else {
                out = lead + core.slice(0, 1).toUpperCase() + core.slice(1) + trail;
              }
            }
            if (w.includes(')')) inParen = false;
            else if (inParen) pIdx++;
            return out;
          })
          .join(' ');
      })
      .join('; ');
  }

  function splitCleanChips(raw) {
    return String(raw || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('#'))
      .map(titleCaseText);
  }

  function extractShortMeasure(text, maxLen) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    const dim = t.match(/(?:up to\s+)?\d+(?:\.\d+)?(?:\s*[-–x×]\s*\d+(?:\.\d+)?)*\s*(?:cm|mm)(?:\s*(?:wide|thick|tall|long|diam(?:eter)?))?/i);
    if (dim) {
      const val = dim[0].replace(/(\d)(cm|mm)/gi, '$1 $2').replace(/\s*x\s*/gi, ' × ');
      return val.slice(0, 1).toUpperCase() + val.slice(1);
    }
    const first = t.split(/[.;]/)[0].trim();
    return first.length <= maxLen ? first : first.slice(0, maxLen - 1).trimEnd() + '…';
  }

  function extractBruisingNote(details) {
    const combined = [details.Summary, details.Cap, details.Pores, details.Flesh, details.Gills]
      .filter(Boolean)
      .join(' ');
    const m = combined.match(/([a-z-]+)\s+bruising|turns\s+([a-z-]+)\s+when\s+(?:handled|injured|cut|bruised)/i);
    if (!m) return '';
    return titleCaseText((m[1] || m[2] || '').trim());
  }

  function buildQuickSpecs(t, details) {
    const specs = [];
    if (t.taxon_group === 'fungi') {
      if (details.Cap) specs.push({ label: 'Cap', value: extractShortMeasure(details.Cap, 38) });
      if (details.Pores) {
        const pd = String(details.Pores).match(/\d+\s*[-–]\s*\d+\s*per\s*mm/i);
        specs.push({ label: 'Pores', value: pd ? pd[0].replace(/\s+/g, ' ') : extractShortMeasure(details.Pores, 38) });
      } else if (details.Gills) {
        specs.push({ label: 'Gills', value: extractShortMeasure(details.Gills, 38) });
      }
      if (details.Stem) specs.push({ label: 'Stem', value: extractShortMeasure(details.Stem, 38) });
      if (details.Flesh) specs.push({ label: 'Flesh', value: extractShortMeasure(details.Flesh, 38) });
      const bruise = extractBruisingNote(details);
      if (bruise) specs.push({ label: 'Bruising', value: bruise });
      if (details['Spore Deposit']) specs.push({ label: 'Spore Deposit', chips: splitCleanChips(details['Spore Deposit']) });
      if (details.Odor) specs.push({ label: 'Odor', chips: splitCleanChips(details.Odor) });
      if (details.Taste) specs.push({ label: 'Taste', chips: splitCleanChips(details.Taste) });
    } else if (t.taxon_group === 'algae') {
      if (details.Bathymetry) specs.push({ label: 'Bathymetry', value: extractShortMeasure(details.Bathymetry, 48) });
    } else if (t.taxon_group === 'bryophytes') {
      if (details.Habit) specs.push({ label: 'Habit', value: extractShortMeasure(details.Habit, 48) });
      if (details.Reproduction) specs.push({ label: 'Reproduction', value: extractShortMeasure(details.Reproduction, 48) });
    } else if (t.taxon_group === 'fauna') {
      const capChip = (s) => {
        const clean = String(s || '').trim().replace(/(['’])S\b/g, '$1s');
        if (!clean) return '';
        return clean.charAt(0).toUpperCase() + clean.slice(1);
      };
      const dedupeNearHabitat = (arr) => {
        const sorted = uniqSorted(arr);
        const lowerSet = new Set(sorted.map((x) => x.toLowerCase()));
        return sorted.filter((item) => {
          const low = item.toLowerCase();
          if (lowerSet.has(low + 's')) return false;
          for (const other of lowerSet) {
            if (other !== low && other.startsWith(low + ' &')) return false;
          }
          return true;
        });
      };
      const sortedChips = (raw) =>
        splitCleanChips(raw)
          .map(capChip)
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b));
      // Parse measurements & flight period out of E-Fauna BC Description if not already structured
      const rawDesc = String(details.Description || '');
      let bodyLen = details['Body Length'] || '';
      if (!bodyLen && rawDesc) {
        const lm = rawDesc.match(/Length:\s*([^.\n]{2,42})/i);
        if (lm) bodyLen = lm[1].trim();
      }
      let flight = details['Flight Period'] || '';
      if (!flight && rawDesc) {
        const fm = rawDesc.match(/Flight Period[:\s]+([^.\n]{3,55})/i);
        if (fm) flight = fm[1].trim().replace(/^B\.C\.,?\s*/i, '');
      }
      if (t.species_group) specs.push({ label: 'Order / Group', value: titleCaseText(t.species_group) });
      if (t.family) specs.push({ label: 'Family', value: titleCaseText(t.family) });
      if (details.Metamorphosis) specs.push({ label: 'Metamorphosis', value: capChip(details.Metamorphosis) });
      if (details.Wingspan) specs.push({ label: 'Wingspan', value: String(details.Wingspan) });
      if (bodyLen) specs.push({ label: 'Body Length', value: String(bodyLen) });
      if (details['Forewing Length']) specs.push({ label: 'Forewing Length', value: String(details['Forewing Length']) });
      if (details.Antennae) specs.push({ label: 'Antennae', chips: sortedChips(details.Antennae) });
      if (details.Mouthparts) specs.push({ label: 'Mouthparts', chips: sortedChips(details.Mouthparts) });
      if (details.Wings) specs.push({ label: 'Wings', chips: sortedChips(details.Wings) });
      if (details['Larval Stage']) specs.push({ label: 'Larval Stage', chips: sortedChips(details['Larval Stage']) });
      if (flight) specs.push({ label: 'Flight Period', value: capChip(flight) });
      if (details.Voltinism) specs.push({ label: 'Voltinism', value: capChip(details.Voltinism) });
      if (details['Overwintering Stage']) specs.push({ label: 'Overwintering', chips: sortedChips(details['Overwintering Stage']) });
      if (details.Diet || details['Diet / Food']) specs.push({ label: 'Diet', chips: sortedChips(details.Diet || details['Diet / Food']) });
      if (details.Behaviour) specs.push({ label: 'Behaviour', chips: sortedChips(details.Behaviour) });
      if (details.Habitat) specs.push({ label: 'Habitat', chips: sortedChips(details.Habitat) });
      if (details['IUCN Status']) specs.push({ label: 'IUCN Status', value: String(details['IUCN Status']) });
      return specs.slice(0, 16);
    }
    return specs.slice(0, 8);
  }

  function syncUrl() {
    try {
      const url = new URL(window.location.href);
      if (state.activeGroup === 'plants') {
        url.searchParams.delete('group');
        url.searchParams.delete('q');
        url.searchParams.delete('page');
        url.searchParams.delete('fauna_cat');
        url.searchParams.delete('species_group');
      } else {
        url.searchParams.set('group', state.activeGroup);
        url.searchParams.delete('fauna_cat');
        if (state.query) url.searchParams.set('q', state.query);
        else url.searchParams.delete('q');
        if (isFaunaGroup(state.activeGroup) && state.speciesGroup) {
          url.searchParams.set('species_group', state.speciesGroup);
        } else {
          url.searchParams.delete('species_group');
        }
        if (state.page > 1) url.searchParams.set('page', String(state.page));
        else url.searchParams.delete('page');
      }
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch {
      // Ignore history errors
    }
  }

  function updateSwitcherUI() {
    const btns = document.querySelectorAll('#feKingdomSwitcher [data-group]');
    for (const btn of btns) {
      const g = btn.getAttribute('data-group');
      const active = g === state.activeGroup;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    const subEl = document.querySelector('.fe-hero-sub');
    const meta = GROUP_META[state.activeGroup] || GROUP_META.plants;
    if (subEl) subEl.textContent = meta.subtitle;

    const badge = $('feTotalBadge');
    if (badge) {
      if (state.activeGroup === 'plants') {
        if (state.plantsBadgeText) badge.textContent = state.plantsBadgeText;
      } else {
        const cnt = state.counts[state.activeGroup];
        badge.textContent =
          typeof cnt === 'number' && cnt > 0
            ? `${formatNumber(cnt)} ${meta.badgeSuffix}`
            : meta.label;
      }
    }

    const plantsBody = $('fePlantsBody');
    const plantsSearch = $('fePlantSearchRow');
    const taxaView = $('feTaxaView');
    const taxaSearchRow = $('feTaxaSearchRow');
    const taxaSearchInput = $('feTaxaSearchInput');

    const isPlants = state.activeGroup === 'plants';
    if (plantsBody) plantsBody.hidden = !isPlants;
    if (plantsSearch) plantsSearch.hidden = !isPlants;
    if (taxaView) taxaView.hidden = isPlants;
    if (taxaSearchRow) taxaSearchRow.hidden = isPlants;
    if (taxaSearchInput && !isPlants) {
      taxaSearchInput.placeholder = meta.searchPlaceholder;
      taxaSearchInput.setAttribute('aria-label', 'Search ' + meta.label);
    }
  }

  function updateCountsUI() {
    for (const g of TAXA_GROUPS) {
      const el = document.querySelector(`#feKingdomSwitcher [data-group-count="${g}"]`);
      if (el && typeof state.counts[g] === 'number' && state.counts[g] > 0) {
        el.textContent = formatNumber(state.counts[g]);
      }
    }
    if (state.activeGroup !== 'plants') {
      updateSwitcherUI();
    }
  }

  async function fetchCounts() {
    try {
      const res = await fetch('/api/taxa/counts');
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.counts) {
        state.counts = data.counts;
        updateCountsUI();
      }
    } catch {
      // Non-blocking
    }
  }

  function populateSelect(sel, defaultLabel, items, formatFn) {
    if (!sel) return;
    const prev = sel.value;
    let html = `<option value="">${esc(defaultLabel)}</option>`;
    for (const item of items) {
      const val = typeof item === 'string' ? item : item.value;
      const cnt = typeof item === 'string' ? null : item.count;
      const label = formatFn ? formatFn(val) : val;
      const suffix = cnt !== null && cnt !== undefined ? ` (${formatNumber(cnt)})` : '';
      html += `<option value="${esc(val)}">${esc(label + suffix)}</option>`;
    }
    sel.innerHTML = html;
    if (prev && Array.from(sel.options).some((o) => o.value === prev)) {
      sel.value = prev;
    } else {
      sel.value = '';
    }
  }

  async function loadFacets(group) {
    if (state.facetsCache[group]) {
      renderFacets(group, state.facetsCache[group]);
      return;
    }
    try {
      const apiUrl = isFaunaGroup(group)
        ? '/api/taxa/facets?group=fauna&fauna_cat=' + encodeURIComponent(group)
        : '/api/taxa/facets?group=' + encodeURIComponent(group);
      const res = await fetch(apiUrl);
      if (!res.ok) return;
      const data = await res.json();
      state.facetsCache[group] = data;
      if (state.activeGroup === group) renderFacets(group, data);
    } catch {
      // Non-blocking
    }
  }

  function formatTagLabel(raw) {
    return String(raw || '')
      .trim()
      .split(/\s*\/\s*/)
      .map((seg) =>
        seg.replace(/(^|[\s-])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase()),
      )
      .join(' / ');
  }

  function renderOrderBar(group, speciesGroups) {
    const bar = $('feFaunaCatBar');
    if (!bar) return;
    if (!isFaunaGroup(group) || speciesGroups.length <= 1) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    const COLLAPSE_LIMIT = 10;
    const activeIdx = state.speciesGroup
      ? speciesGroups.findIndex((s) => s.value === state.speciesGroup)
      : -1;
    if (activeIdx >= COLLAPSE_LIMIT) state.ordersExpanded = true;

    const showToggle = speciesGroups.length > COLLAPSE_LIMIT;
    const visible =
      showToggle && !state.ordersExpanded
        ? speciesGroups.slice(0, COLLAPSE_LIMIT)
        : speciesGroups;
    const totalCount =
      state.counts[group] ||
      speciesGroups.reduce((acc, s) => acc + (Number(s.count) || 0), 0);
    const meta = GROUP_META[group] || { label: group };

    let html = `<button type="button" class="fe-fauna-cat-btn" data-order="" aria-pressed="${
      !state.speciesGroup ? 'true' : 'false'
    }"><span>All ${esc(meta.label)}</span><span class="fe-fauna-cat-count">${formatNumber(
      totalCount,
    )}</span></button>`;

    html += visible
      .map(
        (s) =>
          `<button type="button" class="fe-fauna-cat-btn" data-order="${esc(
            s.value,
          )}" aria-pressed="${
            state.speciesGroup === s.value ? 'true' : 'false'
          }"><span>${esc(formatOrderLabel(s.value))}</span><span class="fe-fauna-cat-count">${formatNumber(
            s.count,
          )}</span></button>`,
      )
      .join('');

    if (showToggle) {
      const toggleLabel = state.ordersExpanded
        ? 'Show fewer'
        : `Show all (${speciesGroups.length})`;
      html += `<button type="button" class="fe-fauna-cat-btn" data-order-toggle="1" aria-pressed="${
        state.ordersExpanded ? 'true' : 'false'
      }"><span>${esc(toggleLabel)}</span></button>`;
    }

    bar.hidden = false;
    bar.innerHTML = html;
  }

  function renderFacets(group, facets) {
    const famSel = $('feTaxaFamilySelect');
    const originSel = $('feTaxaOriginSelect');
    const bcListSel = $('feTaxaBcListSelect');
    const spGroupSel = $('feTaxaSpeciesGroupSelect');
    const edibSel = $('feTaxaEdibilitySelect');
    const morphSel = $('feTaxaMorphologySelect');
    const habSel = $('feTaxaHabitatSelect');

    populateSelect(famSel, 'All Families', facets.families || []);
    const origins = facets.originStatuses || [];
    if (originSel) {
      originSel.hidden = origins.length === 0;
      populateSelect(originSel, 'All Origin Statuses', origins, formatOriginLabel);
    }
    const bcLists = facets.bcLists || [];
    if (bcListSel) {
      bcListSel.hidden = bcLists.length === 0;
      populateSelect(bcListSel, 'All BC Lists', bcLists);
    }

    const isFauna = isFaunaGroup(group);
    const isFungi = group === 'fungi';
    renderOrderBar(group, isFauna ? facets.speciesGroups || [] : []);
    if (spGroupSel) {
      spGroupSel.hidden = true;
    }
    if (edibSel) {
      edibSel.hidden = !isFungi || !(facets.edibilityTags || []).length;
      if (isFungi) populateSelect(edibSel, 'All Edibility / Toxicity', facets.edibilityTags || []);
    }
    if (morphSel) {
      morphSel.hidden = !isFungi || !(facets.morphologyTags || []).length;
      if (isFungi) populateSelect(morphSel, 'All Morphology Traits', facets.morphologyTags || [], formatTagLabel);
    }
    if (habSel) {
      habSel.hidden = !isFungi || !(facets.habitatTags || []).length;
      if (isFungi) populateSelect(habSel, 'All Habitat & Host', facets.habitatTags || [], formatTagLabel);
    }
  }

  function buildAlphaBar() {
    const bar = $('feTaxaAlphaBar');
    if (!bar || bar.dataset.built) return;
    bar.dataset.built = '1';
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    let html = `<button type="button" class="fe-alpha-btn" data-letter="" aria-pressed="true">All</button>`;
    for (const ch of letters) {
      html += `<button type="button" class="fe-alpha-btn" data-letter="${ch}" aria-pressed="false">${ch}</button>`;
    }
    bar.innerHTML = html;
    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-letter]');
      if (!btn) return;
      const letter = btn.getAttribute('data-letter') || '';
      state.letter = letter;
      for (const b of bar.querySelectorAll('button[data-letter]')) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      }
      fetchTaxa(false);
    });
  }

  function badgeClassForEdibility(tag) {
    const t = String(tag || '').toLowerCase();
    if (t.includes('poison') || t.includes('toxic') || t.includes('deadly')) return 'fe-taxa-badge--danger';
    if (t.includes('caution') || t.includes('conditional')) return 'fe-taxa-badge--warn';
    if (t.includes('edible')) return 'fe-taxa-badge--safe';
    return 'fe-taxa-badge--neutral';
  }

  function renderCard(item) {
    const commonClean = titleCaseText(item.common_name);
    const primary = commonClean || item.scientific_name;
    const secondary = commonClean ? item.scientific_name : '';
    const iconSvg = GROUP_ICONS[item.taxon_group] || GROUP_ICONS.fungi;
    const curatorOn = isCuratorMode();
    const isHidden = Number(item.is_hidden) === 1;
    const isSelected = curatorOn && state.selectedIds.has(Number(item.id));

    const badges = [];
    if (isHidden) {
      badges.push('<span class="fe-taxa-badge fe-taxa-badge--hidden">Hidden</span>');
    }
    if (item.species_group) {
      badges.push(`<span class="fe-taxa-badge fe-taxa-badge--sage">${esc(item.species_group)}</span>`);
    }
    if (isTrinomialSubspecies(item.scientific_name)) {
      badges.push('<span class="fe-taxa-badge fe-taxa-badge--subspecies">Subspecies</span>');
    }
    if (item.edibility_tag && item.edibility_tag.toLowerCase() !== 'unknown') {
      badges.push(
        `<span class="fe-taxa-badge ${badgeClassForEdibility(item.edibility_tag)}">${esc(item.edibility_tag)}</span>`,
      );
    }
    if (item.origin_status && item.origin_status.toLowerCase() !== 'unlisted') {
      const isNative = /^native$/i.test(item.origin_status);
      badges.push(
        `<span class="fe-taxa-badge ${isNative ? 'fe-taxa-badge--safe' : 'fe-taxa-badge--amber'}">${esc(
          formatOriginLabel(item.origin_status),
        )}</span>`,
      );
    }
    if (item.bc_list && item.bc_list.toLowerCase() !== 'unlisted') {
      badges.push(`<span class="fe-taxa-badge fe-taxa-badge--warn">BC List: ${esc(item.bc_list)}</span>`);
    }
    if (item.cosewic && !/^(unlisted|unknown)/i.test(item.cosewic)) {
      badges.push(`<span class="fe-taxa-badge fe-taxa-badge--danger">COSEWIC: ${esc(item.cosewic)}</span>`);
    }

    const curatorControlsHtml = curatorOn
      ? `
        <div class="fe-curator-card-bar">
          <button type="button" class="fe-curator-select-btn${isSelected ? ' is-selected' : ''}" data-curator-select="${esc(item.id)}" aria-pressed="${isSelected ? 'true' : 'false'}" aria-label="Select ${esc(primary)} for bulk action" title="Select for bulk action">
            ${isSelected ? ICON_CHECK : ''}
          </button>
          <button type="button" class="fe-curator-hide-btn${isHidden ? ' is-hidden' : ''}" data-curator-toggle-hide="${esc(item.id)}" data-is-hidden="${isHidden ? '1' : '0'}" aria-pressed="${isHidden ? 'true' : 'false'}" title="${isHidden ? 'Make visible to public' : 'Hide from public'}">
            ${isHidden ? ICON_EYE : ICON_EYE_OFF}
            <span>${isHidden ? 'Show' : 'Hide'}</span>
          </button>
        </div>`
      : '';

    return `
      <article class="fe-card fe-taxa-card${isHidden ? ' is-hidden-taxon' : ''}${isSelected ? ' is-selected-taxon' : ''}" data-taxon-id="${esc(item.id)}" tabindex="0" role="button" aria-label="View details for ${esc(primary)}">
        ${curatorControlsHtml}
        <div class="fe-taxa-thumb" data-sci="${esc(item.scientific_name)}" data-alt="${esc(primary)}">
          <div class="fe-taxa-thumb-ph">${iconSvg}</div>
        </div>
        <div class="fe-taxa-card-body">
          <div class="fe-taxa-card-head">
            <h2 class="fe-card-title">${esc(primary)}</h2>
            ${secondary ? `<p class="fe-card-latin">${esc(secondary)}</p>` : ''}
            ${item.family ? `<p class="fe-taxa-family">${esc(item.family)}</p>` : ''}
          </div>
          ${badges.length ? `<div class="fe-taxa-badges">${badges.join('')}</div>` : ''}
          ${item.summary ? `<p class="fe-taxa-summary">${esc(formatSummary(item.summary))}</p>` : ''}
        </div>
      </article>
    `;
  }

  function renderActiveChips() {
    const el = $('feTaxaActiveChips');
    if (!el) return;
    const chips = [];
    if (state.query) chips.push({ key: 'query', label: `Search: "${state.query}"` });
    if (state.family) chips.push({ key: 'family', label: `Family: ${state.family}` });
    if (state.speciesGroup) chips.push({ key: 'speciesGroup', label: `Group: ${state.speciesGroup}` });
    if (state.edibility) chips.push({ key: 'edibility', label: `Edibility: ${state.edibility}` });
    if (state.morphology) chips.push({ key: 'morphology', label: `Trait: ${formatTagLabel(state.morphology)}` });
    if (state.habitat) chips.push({ key: 'habitat', label: `Habitat: ${formatTagLabel(state.habitat)}` });
    if (state.origin) chips.push({ key: 'origin', label: `Origin: ${formatOriginLabel(state.origin)}` });
    if (state.bcList) chips.push({ key: 'bcList', label: `BC List: ${state.bcList}` });
    if (state.letter) chips.push({ key: 'letter', label: `Letter: ${state.letter}` });

    if (!chips.length) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.innerHTML = chips
      .map(
        (c) =>
          `<button type="button" class="fe-chip-btn" data-clear="${esc(c.key)}">${esc(c.label)} <span aria-hidden="true">&times;</span></button>`,
      )
      .join('');
  }

  function renderPagination(container, currentPage, totalItems, pageSize, onPage) {
    if (!container) return;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    if (totalItems === 0 || totalPages <= 1) {
      container.hidden = true;
      container.innerHTML = '';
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

    const start = (currentPage - 1) * pageSize + 1;
    const end = Math.min(totalItems, currentPage * pageSize);

    let html = `<button type="button" class="fe-page-btn" data-page="${currentPage - 1}" ${
      currentPage <= 1 ? 'disabled' : ''
    } aria-label="Previous page">&lsaquo; Prev</button>`;

    for (let i = 0; i < pages.length; i++) {
      if (i > 0 && pages[i] - pages[i - 1] > 1) {
        html += `<span class="fe-page-ellipsis" aria-hidden="true">&hellip;</span>`;
      }
      const p = pages[i];
      html += `<button type="button" class="fe-page-btn" data-page="${p}" ${
        p === currentPage ? 'aria-current="page"' : ''
      } aria-label="Page ${p}">${p}</button>`;
    }

    html += `<button type="button" class="fe-page-btn" data-page="${currentPage + 1}" ${
      currentPage >= totalPages ? 'disabled' : ''
    } aria-label="Next page">Next &rsaquo;</button>`;
    html += `<div class="fe-page-meta">Page ${formatNumber(currentPage)} of ${formatNumber(
      totalPages,
    )} &middot; Showing ${formatNumber(start)}&ndash;${formatNumber(end)} of ${formatNumber(totalItems)}</div>`;

    container.innerHTML = html;
    container.hidden = false;
    container.onclick = (e) => {
      const btn = e.target.closest('button[data-page]');
      if (!btn || btn.disabled) return;
      const target = Number.parseInt(btn.getAttribute('data-page') || '', 10);
      if (!Number.isFinite(target) || target === currentPage || target < 1 || target > totalPages) return;
      onPage(target);
    };
  }

  async function fetchTaxa(keepPage, scrollTop) {
    if (state.activeGroup === 'plants') return;
    const seq = ++state.reqSeq;
    state.loading = true;
    if (!keepPage) state.page = 1;

    const metaEl = $('feTaxaResultsMeta');
    const grid = $('feTaxaGrid');
    const loadWrap = $('feTaxaLoadMoreWrap');
    const pagEl = $('feTaxaPagination');
    const PAGE_SIZE = 36;

    if (loadWrap) loadWrap.hidden = true;
    if (metaEl) metaEl.textContent = 'Loading ' + GROUP_META[state.activeGroup].label + '…';

    const apiGroup = isFaunaGroup(state.activeGroup) ? 'fauna' : state.activeGroup;
    const params = new URLSearchParams({
      group: apiGroup,
      page: String(state.page),
      limit: String(PAGE_SIZE),
      sort: state.sort,
    });
    if (state.query) params.set('q', state.query);
    if (state.family) params.set('family', state.family);
    if (state.origin) params.set('origin', state.origin);
    if (state.bcList) params.set('bc_list', state.bcList);
    if (state.speciesGroup) params.set('species_group', state.speciesGroup);
    else if (isFaunaGroup(state.activeGroup)) params.set('fauna_cat', state.activeGroup);
    if (state.edibility) params.set('edibility', state.edibility);
    if (state.morphology) params.set('morphology', state.morphology);
    if (state.habitat) params.set('habitat', state.habitat);
    if (state.letter) params.set('letter', state.letter);
    if (isCuratorMode() && state.visibility && state.visibility !== 'visible') {
      params.set('visibility', state.visibility);
    }
    if (isCuratorMode() && state.incompleteOnly) {
      params.set('incomplete', '1');
    }

    renderActiveChips();
    renderCuratorBar();

    try {
      if (taxaFetchCtrl) {
        try { taxaFetchCtrl.abort(); } catch {}
      }
      const ctrl = new AbortController();
      taxaFetchCtrl = ctrl;
      const res = await fetch('/api/taxa?' + params.toString(), { signal: ctrl.signal });
      if (seq !== state.reqSeq) return;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (seq !== state.reqSeq) return;

      const rows = data.items || [];
      state.total = Number(data.total) || 0;
      state.hasMore = Boolean(data.hasMore);
      state.items = rows;

      if (grid) {
        if (!state.items.length) {
          grid.innerHTML = `<div class="fe-taxa-empty"><p>No matching ${esc(
            GROUP_META[state.activeGroup].label.toLowerCase(),
          )} found. Try clearing a filter or broadening your search.</p></div>`;
        } else {
          grid.innerHTML = rows.map(renderCard).join('');
        }
        observePhotoSlots(grid);
      }
      renderCuratorBar();

      if (metaEl) {
        if (state.total === 0) {
          metaEl.textContent = '0 matches';
        } else {
          const start = (state.page - 1) * PAGE_SIZE + 1;
          const end = Math.min(state.total, state.page * PAGE_SIZE);
          const totalPages = Math.max(1, Math.ceil(state.total / PAGE_SIZE));
          metaEl.textContent = `Showing ${formatNumber(start)}–${formatNumber(end)} of ${formatNumber(
            state.total,
          )} ${GROUP_META[state.activeGroup].badgeSuffix} (Page ${formatNumber(state.page)} of ${formatNumber(
            totalPages,
          )})`;
        }
      }

      renderPagination(pagEl, state.page, state.total, PAGE_SIZE, (nextPage) => {
        state.page = nextPage;
        syncUrl();
        fetchTaxa(true, true);
      });

      if (scrollTop && metaEl) {
        metaEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (seq !== state.reqSeq) return;
      if (metaEl) metaEl.textContent = 'Could not load records right now. Please try again.';
      if (pagEl) pagEl.hidden = true;
      if (grid) {
        grid.innerHTML =
          '<div class="fe-taxa-empty"><p>Unable to reach the taxa database. Please refresh or try again shortly.</p></div>';
      }
    } finally {
      if (seq === state.reqSeq) {
        state.loading = false;
      }
    }
  }

  function linkifyUrls(text) {
    const escaped = esc(text);
    return escaped.replace(
      /(https?:\/\/[^\s<"]+)/g,
      (m) =>
        `<a href="${m}" target="_blank" rel="noopener noreferrer" class="fe-taxa-ext-link">${m}</a>`,
    );
  }

  function ensureModal() {
    let modal = $('feTaxaModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'feTaxaModal';
    modal.className = 'fe-taxa-modal-backdrop';
    modal.hidden = true;
    modal.innerHTML = `
      <div class="fe-taxa-modal" role="dialog" aria-modal="true" aria-labelledby="feTaxaModalTitle">
        <div class="fe-taxa-modal-bar">
          <span class="fe-taxa-modal-bar-label" id="feTaxaModalBarLabel">Species Profile</span>
          <button type="button" class="fe-taxa-modal-close" id="feTaxaModalClose" aria-label="Close details">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div id="feTaxaModalBody" class="fe-taxa-modal-body"></div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    modal.querySelector('#feTaxaModalClose').addEventListener('click', closeModal);
    document.addEventListener('keydown', (e) => {
      if (modal.hidden) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = Array.from(
          modal.querySelectorAll(
            'a[href], button:not([disabled]):not([hidden]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed');
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
          e.preventDefault();
          first.focus();
        }
      }
    });
    return modal;
  }

  function closeModal() {
    const modal = $('feTaxaModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    if (state.modalLastFocus && typeof state.modalLastFocus.focus === 'function') {
      state.modalLastFocus.focus();
      state.modalLastFocus = null;
    }
  }

  async function openTaxonModal(id) {
    const modal = ensureModal();
    const body = $('feTaxaModalBody');
    const barLabel = $('feTaxaModalBarLabel');
    state.modalLastFocus = document.activeElement;
    if (barLabel) {
      barLabel.textContent = (GROUP_META[state.activeGroup] && GROUP_META[state.activeGroup].label) || 'Species Profile';
    }
    body.innerHTML = '<div class="fe-taxa-modal-loading">Loading profile…</div>';
    body.scrollTop = 0;
    modal.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const closeBtn = $('feTaxaModalClose');
    if (closeBtn) closeBtn.focus();

    try {
      const res = await fetch('/api/taxa/' + encodeURIComponent(id));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const t = await res.json();
      const commonClean = titleCaseText(t.common_name);
      const title = commonClean || t.scientific_name;
      const gMeta = GROUP_META[t.taxon_group] || { label: t.taxon_group };
      if (barLabel) barLabel.textContent = gMeta.label;
      const iconSvg = GROUP_ICONS[t.taxon_group] || GROUP_ICONS.fungi;

      const pills = [];
      pills.push(`<span class="fe-taxa-badge fe-taxa-badge--forest">${esc(gMeta.label)}</span>`);
      if (t.species_group) pills.push(`<span class="fe-taxa-badge fe-taxa-badge--sage">${esc(t.species_group)}</span>`);
      if (t.family) pills.push(`<span class="fe-taxa-badge fe-taxa-badge--neutral">Family: ${esc(t.family)}</span>`);
      if (t.edibility_tag && t.edibility_tag.toLowerCase() !== 'unknown') {
        pills.push(
          `<span class="fe-taxa-badge ${badgeClassForEdibility(t.edibility_tag)}">${esc(t.edibility_tag)}</span>`,
        );
      }
      if (t.origin_status && t.origin_status.toLowerCase() !== 'unlisted') {
        const isNative = /^native$/i.test(t.origin_status);
        pills.push(
          `<span class="fe-taxa-badge ${isNative ? 'fe-taxa-badge--safe' : 'fe-taxa-badge--amber'}">${esc(
            formatOriginLabel(t.origin_status),
          )}</span>`,
        );
      }
      if (t.provincial_status && t.provincial_status.toLowerCase() !== 'unlisted') {
        pills.push(`<span class="fe-taxa-badge fe-taxa-badge--neutral">Provincial: ${esc(t.provincial_status)}</span>`);
      }
      if (t.bc_list && t.bc_list.toLowerCase() !== 'unlisted') {
        pills.push(`<span class="fe-taxa-badge fe-taxa-badge--warn">BC List: ${esc(t.bc_list)}</span>`);
      }
      if (t.cosewic && !/^(unlisted|unknown)/i.test(t.cosewic)) {
        pills.push(`<span class="fe-taxa-badge fe-taxa-badge--danger">COSEWIC: ${esc(t.cosewic)}</span>`);
      }
      const details = t.details || {};
      if (details['CFIA Status']) {
        pills.push(`<span class="fe-taxa-badge fe-taxa-badge--danger">CFIA: ${esc(details['CFIA Status'])}</span>`);
      }

      const renderedKeys = new Set();
      const sections = [];

      for (const k of DETAIL_ORDER) {
        if (details[k]) {
          renderedKeys.add(k);
          sections.push({ key: k, val: details[k] });
        }
      }
      const INTERNAL_DETAIL_KEYS = new Set([
        'Search Keywords',
        'is_subspecies',
        'parent_slug',
        'parent_scientific_name',
        'parent_common_name',
        'Photo URL',
        'Photo Attribution',
        'Host Plant Links',
        'Host Plants',
        'Visited Plant Links',
        'Visited Plants',
        'Visited Plants Total',
        'Associated Plant Links',
        'Associated Plants',
        'Wikipedia URL',
        'iNaturalist Taxon ID',
        'BugGuide ID',
        'GBIF ID',
        'CFIA Status',
        'PNW Observations',
      ]);
      for (const [k, v] of Object.entries(details)) {
        if (!renderedKeys.has(k) && v && !INTERNAL_DETAIL_KEYS.has(k)) {
          sections.push({ key: k, val: v });
        }
      }

      const isFauna = t.taxon_group === 'fauna';
      const capChip = (s) => {
        const clean = String(s || '').trim().replace(/(['’])S\b/g, '$1s');
        if (!clean) return '';
        return clean.charAt(0).toUpperCase() + clean.slice(1);
      };
      const dedupeNearHabitat = (arr) => {
        const sorted = uniqSorted(arr);
        const lowerSet = new Set(sorted.map((x) => x.toLowerCase()));
        return sorted.filter((item) => {
          const low = item.toLowerCase();
          if (lowerSet.has(low + 's')) return false;
          for (const other of lowerSet) {
            if (other !== low && other.startsWith(low + ' &')) return false;
          }
          return true;
        });
      };
      const uniqSorted = (arr) => {
        const seen = new Map();
        for (const item of arr) {
          const c = capChip(item);
          if (!c) continue;
          const k = c.toLowerCase();
          if (!seen.has(k)) seen.set(k, c);
        }
        return [...seen.values()].sort((a, b) => a.localeCompare(b));
      };
      const extractMatches = (text, defs) => {
        if (!text) return [];
        const out = [];
        for (const [label, re] of defs) {
          if (re.test(text)) out.push(label);
        }
        return out;
      };

      const CHIP_KEYS = new Set([
        'Odor', 'Taste', 'Spore Deposit',
        'Metamorphosis', 'Wingspan', 'Body Length', 'Forewing Length',
        'Antennae', 'Mouthparts', 'Wings', 'Larval Stage',
        'Flight Period', 'Voltinism', 'Overwintering Stage',
        'Habitat', 'Diet', 'Diet / Food', 'Behaviour', 'IUCN Status',
      ]);
      const COLLAPSED_KEYS = new Set(['Microscopic']);
      const morphChips = uniqSorted(splitCleanChips(t.morphology_tags));
      const habChips = uniqSorted(splitCleanChips(t.habitat_tags));
      const quickSpecs = isFauna ? [] : buildQuickSpecs(t, details);

      const hostLinks = Array.isArray(details['Host Plant Links'])
        ? [...details['Host Plant Links']].sort((a, b) =>
            String(a.name || a.latin || '').localeCompare(String(b.name || b.latin || '')),
          )
        : [];
      const visitedLinks = Array.isArray(details['Visited Plant Links'])
        ? [...details['Visited Plant Links']].sort((a, b) =>
            String(a.name || a.latin || '').localeCompare(String(b.name || b.latin || '')),
          )
        : [];
      const associatedLinks = Array.isArray(details['Associated Plant Links'])
        ? [...details['Associated Plant Links']].sort((a, b) =>
            String(a.name || a.latin || '').localeCompare(String(b.name || b.latin || '')),
          )
        : [];
      const visitedTotal = Number(details['Visited Plants Total']) || visitedLinks.length;

      // Build plant-style extensive categorized trait sections for fauna
      let faunaCategoryGroups = [];
      const narrativeSections = [];
      const collapsedSections = [];

      if (isFauna) {
        const rawSummary = String(details['Field Summary'] || '').trim();
        const rawDesc = String(details.Description || '').trim();
        const rawBio = String(details['Biology / Ecology'] || '').trim();
        const allProse = [rawSummary, rawDesc, rawBio].filter(Boolean).join(' ');

        // Split E-Fauna BC Genus/Family/Field Notes out of rawDesc so overview stays crisp & non-redundant
        const refMatch = rawDesc.match(/\b(Genus Description|Family Description|Field Notes)\b/i);
        const leadDesc = refMatch ? rawDesc.slice(0, refMatch.index).trim() : rawDesc;
        const refDescTail = refMatch ? rawDesc.slice(refMatch.index).trim() : '';

        // Combine Field Summary + non-redundant lead Description into one Overview section
        const overviewParts = [];
        if (rawSummary) overviewParts.push(rawSummary);
        if (leadDesc && leadDesc.length > 20) {
          const normSum = rawSummary.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
          const normLead = leadDesc.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
          if (!normSum || (!normSum.includes(normLead.slice(0, 60)) && !normLead.includes(normSum.slice(0, 60)))) {
            if (leadDesc.length <= 420) {
              overviewParts.push(leadDesc);
            } else {
              collapsedSections.push({ key: 'Reference Notes (Description)', val: rawDesc });
            }
          }
        }
        if (overviewParts.length) {
          narrativeSections.push({ key: 'Overview & Field Description', val: overviewParts.join('\n\n') });
        }
        if (refDescTail) {
          collapsedSections.push({ key: 'Reference Notes (Taxonomy & Field Notes)', val: refDescTail });
        }

        // Extract measurements if missing
        let bodyLen = details['Body Length'] || '';
        if (!bodyLen && allProse) {
          const lm = allProse.match(/Length:\s*([^.\n]{2,42})/i);
          if (lm) bodyLen = lm[1].trim();
        }
        let flight = details['Flight Period'] || '';
        if (!flight && allProse) {
          const fm = allProse.match(/Flight Period[:\s]+([^.\n]{3,55})/i);
          if (fm) flight = fm[1].trim().replace(/^B\.C\.,?\s*/i, '');
        }

        const colourTags = uniqSorted(extractMatches(allProse, [
          ['Black', /\bblack\b/i], ['Blue', /\bblue\b/i], ['Brown', /\bbrown\b/i],
          ['Green', /\bgreen\b/i], ['Grey', /\bgr[ae]y\b/i], ['Orange', /\borange\b/i],
          ['Red', /\bred\b|\bcrimson\b/i], ['White', /\bwhite\b/i], ['Yellow', /\byellow\b/i],
          ['Metallic / Iridescent', /\bmetallic\b|\biridescent\b/i],
          ['Banded', /\bbanded\b|\bbands?\b/i], ['Spotted', /\bspotted\b|\bspots?\b/i],
          ['Striped', /\bstriped\b|\bstripes?\b/i], ['Eyespots', /\beyespot/i],
          ['T-Spot', /\bt-spot\b/i], ['Transparent Wings', /\btransparent\s+wings?\b|\bclear\s+wings?\b|\bhyaline\b/i],
          ['Slender Body', /\bslender\b/i], ['Stout Body', /\bstout\b|\brobust\b/i],
          ['Hairy / Pubescent', /\bhairy\b|\bpubescent\b|\bbristl/i],
        ]));
        const seasonTags = uniqSorted([
          ...(flight ? [flight] : []),
          ...extractMatches(allProse, [
            ['Spring', /\bspring\b|\bapril\b|\bmay\b/i],
            ['Summer', /\bsummer\b|\bjune\b|\bjuly\b|\baugust\b/i],
            ['Autumn', /\bautumn\b|\bfall\b|\bseptember\b|\boctober\b/i],
            ['Diurnal', /\bdiurnal\b|\bday-flying\b|\bdaytime\b/i],
            ['Nocturnal', /\bnocturnal\b|\bat night\b/i],
            ['Crepuscular', /\bcrepuscular\b|\bdusk\b|\bdawn\b/i],
          ]),
        ]);
        const habitatTags = dedupeNearHabitat([
          ...splitCleanChips(details.Habitat),
          ...habChips,
          ...extractMatches(allProse, [
            ['Alpine / Subalpine', /\balpine\b|\bsubalpine\b/i],
            ['Coastal', /\bcoastal\b|\bshoreline\b|\bintertidal\b/i],
            ['Conifer Forest', /\bconifer\b|\bspruce\b|\bfir\b|\bpine\b|\bcedar\b/i],
            ['Deadwood / Bark', /\bdeadwood\b|\bunder bark\b|\brotting wood\b/i],
            ['Deciduous Woodland', /\bdeciduous\b|\bwoodland\b|\bforest\b/i],
            ['Garden / Urban', /\bgarden\b|\burban\b|\bpark/i],
            ['Meadow / Grassland', /\bmeadow\b|\bgrassland\b|\bprairie\b|\bfield\b/i],
            ['Peatland / Bog', /\bpeatland\b|\bbog\b|\bfen\b/i],
            ['Pond / Lake', /\bpond\b|\blake\b/i],
            ['Riparian', /\briparian\b|\bwaterline\b|\bshore\b/i],
            ['Soil / Leaf Litter', /\bleaf litter\b|\bsoil\b|\bground-dwelling\b/i],
            ['Stream / River', /\bstream\b|\briver\b|\bcreek\b/i],
            ['Wetland / Marsh', /\bwetland\b|\bmarsh\b|\bswamp\b/i],
          ]),
        ]);
        const dietTags = uniqSorted([
          ...splitCleanChips(details.Diet || details['Diet / Food']),
          ...extractMatches(allProse, [
            ['Aquatic Hunter', /\baquatic\b.*\bhunt|\blarvae.*hunt/i],
            ['Detritivore', /\bdetrit|\bdecompos/i],
            ['Foliage Feeder', /\bfoliage\b|\bleaf-eater\b|\bdefoliator\b/i],
            ['Herbivore', /\bherbivor|\bplant-feed|\bphytophag/i],
            ['Insect Predator', /\bhunt.*insects?\b|\bpredator|\bprey\b/i],
            ['Nectar Feeder', /\bnectar\b|\bflowers?\b/i],
            ['Parasitoid', /\bparasitoid\b|\bparasitic\b/i],
            ['Pollinator', /\bpollinat/i],
            ['Sap Feeder', /\bsap\b|\bphloem\b/i],
            ['Wood Borer', /\bwood-bor|\bbark beetle\b|\bboring\b/i],
          ]),
        ]);
        const behaviourTags = uniqSorted([
          ...splitCleanChips(details.Behaviour),
          ...extractMatches(allProse, [
            ['Attracted to Light', /\battracted to light\b|\blight trap/i],
            ['Camouflage', /\bcamouflag|\bcryptic\b/i],
            ['Egg-Laying / Ovipositor', /\bovipositor\b|\blay eggs?\b|\begg-laying\b/i],
            ['Migratory', /\bmigrat/i],
            ['Mimicry', /\bmimic/i],
            ['Patrolling', /\bpatrol/i],
            ['Social / Colonial', /\bcolonial\b|\bsocial\b|\bhive\b|\bnest\b/i],
            ['Solitary', /\bsolitary\b/i],
            ['Swift Flyer', /\bswift-flying\b|\bfast flyer\b|\bstrong flyer\b/i],
            ['Territorial', /\bterritorial\b/i],
            ['Vertical Perching', /\bvertical position\b|\bperch/i],
          ]),
        ]);

        // Helper to build a clickable pill descriptor { label, kind, val }
        const makePill = (label, kind, val) => ({
          label: capChip(label),
          kind: kind || 'query',
          val: val != null ? String(val) : capChip(label),
        });
        const makePills = (arr, kind) => arr.map((x) => makePill(x, kind, x));

        const taxSubRows = [];
        if (t.species_group) {
          taxSubRows.push({
            key: 'Order / Group',
            pills: [makePill(titleCaseText(t.species_group), 'speciesGroup', t.species_group)],
          });
        }
        if (t.family) {
          taxSubRows.push({
            key: 'Family',
            pills: [makePill(titleCaseText(t.family), 'family', t.family)],
          });
        }

        const sizeSubRows = [];
        if (details.Wingspan) sizeSubRows.push({ key: 'Wingspan', pills: [makePill(details.Wingspan, 'query', details.Wingspan)] });
        if (bodyLen) sizeSubRows.push({ key: 'Body Length', pills: [makePill(bodyLen, 'query', bodyLen)] });
        if (details['Forewing Length']) sizeSubRows.push({ key: 'Forewing', pills: [makePill(details['Forewing Length'], 'query', details['Forewing Length'])] });

        const antChips = uniqSorted(splitCleanChips(details.Antennae));
        const mouthChips = uniqSorted(splitCleanChips(details.Mouthparts));
        const wingChips = uniqSorted(splitCleanChips(details.Wings));
        const anatomySubRows = [];
        if (antChips.length) anatomySubRows.push({ key: 'Antennae', pills: makePills(antChips, 'query') });
        if (mouthChips.length) anatomySubRows.push({ key: 'Mouthparts', pills: makePills(mouthChips, 'query') });
        if (wingChips.length) anatomySubRows.push({ key: 'Wings', pills: makePills(wingChips, 'query') });

        const usedInId = new Set(
          [...colourTags, ...antChips, ...mouthChips, ...wingChips, details.Metamorphosis || ''].map((x) => x.toLowerCase()),
        );
        const extraMorphChips = morphChips.filter((c) => !usedInId.has(c.toLowerCase()));

        const idRows = [
          taxSubRows.length ? { label: 'Taxonomy', subRows: taxSubRows } : null,
          sizeSubRows.length ? { label: 'Size & Measurements', subRows: sizeSubRows } : null,
          colourTags.length ? { label: 'Colour & Markings', pills: makePills(colourTags, 'query') } : null,
          anatomySubRows.length ? { label: 'Anatomy & Appendages', subRows: anatomySubRows } : null,
          extraMorphChips.length ? { label: 'Morphology Traits', pills: makePills(extraMorphChips, 'morphology') } : null,
        ].filter(Boolean);

        const seasonOnly = uniqSorted(extractMatches(allProse, [
          ['Spring', /\bspring\b|\bapril\b|\bmay\b/i],
          ['Summer', /\bsummer\b|\bjune\b|\bjuly\b|\baugust\b/i],
          ['Autumn', /\bautumn\b|\bfall\b|\bseptember\b|\boctober\b/i],
        ]));
        const activityOnly = uniqSorted(extractMatches(allProse, [
          ['Diurnal', /\bdiurnal\b|\bday-flying\b|\bdaytime\b/i],
          ['Nocturnal', /\bnocturnal\b|\bat night\b/i],
          ['Crepuscular', /\bcrepuscular\b|\bdusk\b|\bdawn\b/i],
        ]));
        const flightSubRows = [];
        if (flight) flightSubRows.push({ key: 'Flight Period', pills: [makePill(flight, 'query', flight)] });
        if (seasonOnly.length) flightSubRows.push({ key: 'Active Seasons', pills: makePills(seasonOnly, 'query') });
        if (activityOnly.length) flightSubRows.push({ key: 'Activity Window', pills: makePills(activityOnly, 'query') });

        const voltOverSubRows = [];
        if (details.Voltinism) voltOverSubRows.push({ key: 'Voltinism', pills: [makePill(details.Voltinism, 'query', details.Voltinism)] });
        if (details['Overwintering Stage']) {
          voltOverSubRows.push({
            key: 'Overwintering',
            pills: makePills(uniqSorted(splitCleanChips(details['Overwintering Stage'])), 'query'),
          });
        }

        const lifeRows = [
          details.Metamorphosis ? { label: 'Metamorphosis', pills: [makePill(details.Metamorphosis, 'morphology', capChip(details.Metamorphosis))] } : null,
          details['Larval Stage'] ? { label: 'Larval Stage', pills: makePills(uniqSorted(splitCleanChips(details['Larval Stage'])), 'query') } : null,
          flightSubRows.length ? { label: 'Flight Period & Activity', subRows: flightSubRows } : null,
          voltOverSubRows.length ? { label: 'Voltinism & Overwintering', subRows: voltOverSubRows } : null,
        ].filter(Boolean);

        const habFacetSet = new Set(habChips.map((x) => x.toLowerCase()));
        const habitatPills = habitatTags.map((tag) =>
          makePill(tag, habFacetSet.has(tag.toLowerCase()) ? 'habitat' : 'query', tag),
        );

        const ecoRows = [
          habitatPills.length ? { label: 'Habitat & Microhabitat', pills: habitatPills } : null,
          dietTags.length ? { label: 'Diet & Trophic Role', pills: makePills(dietTags, 'query') } : null,
          behaviourTags.length ? { label: 'Behaviour & Ecology', pills: makePills(behaviourTags, 'query') } : null,
          hostLinks.length ? { label: 'Host Plants', plantLinks: hostLinks, totalCount: hostLinks.length } : null,
          visitedLinks.length
            ? {
                label: 'Visited Plants',
                plantLinks: visitedLinks,
                totalCount: visitedTotal,
                note: visitedTotal > visitedLinks.length ? 'Curated BC native garden plants shown' : '',
              }
            : null,
        ].filter(Boolean);

        const statusSubRows = [];
        if (t.native_status) statusSubRows.push({ key: 'Origin Status', pills: [makePill(t.native_status, 'origin', t.native_status)] });
        if (t.bc_list) statusSubRows.push({ key: 'BC Conservation List', pills: [makePill(t.bc_list, 'bcList', t.bc_list)] });
        if (details['IUCN Status']) statusSubRows.push({ key: 'IUCN Red List', pills: [makePill(details['IUCN Status'], 'query', details['IUCN Status'])] });
        const statusRows = statusSubRows.length ? [{ label: 'Conservation & Origin', subRows: statusSubRows }] : [];

        const ecoShortTitle = hostLinks.length && visitedLinks.length
          ? 'Ecology & Plants'
          : (visitedLinks.length ? 'Ecology & Plants' : (hostLinks.length ? 'Ecology & Hosts' : 'Ecology'));
        const ecoFullTitle = hostLinks.length && visitedLinks.length
          ? 'Ecology, Habitat, Host & Visited Plants'
          : (visitedLinks.length ? 'Ecology, Habitat & Visited Plants' : 'Ecology, Habitat & Host Plants');

        faunaCategoryGroups = [
          idRows.length ? { id: 'feFaunaSecId', shortTitle: 'Identification', title: 'Identification & Morphology', rows: idRows } : null,
          lifeRows.length ? { id: 'feFaunaSecLife', shortTitle: 'Life Cycle', title: 'Life Cycle & Seasonality', rows: lifeRows } : null,
          ecoRows.length ? { id: 'feFaunaSecEco', shortTitle: ecoShortTitle, title: ecoFullTitle, rows: ecoRows } : null,
          statusRows.length ? { id: 'feFaunaSecStatus', shortTitle: 'Status', title: 'Status & Distribution', rows: statusRows } : null,
        ].filter(Boolean);

        for (const s of sections) {
          if (s.key === 'Field Summary' || s.key === 'Description' || CHIP_KEYS.has(s.key)) continue;
          const valStr = String(s.val || '');
          const isGiantEfauna =
            s.key === 'Biology / Ecology' &&
            (valStr.length > 320 || /Genus Description|Family Description|Field Notes/i.test(valStr));
          if (COLLAPSED_KEYS.has(s.key) || isGiantEfauna) {
            collapsedSections.push({
              key: isGiantEfauna ? `Reference Notes (${s.key})` : s.key,
              val: s.val,
            });
          } else {
            narrativeSections.push(s);
          }
        }
      } else {
        if (details['Field Summary']) {
          narrativeSections.push({ key: 'Field Summary', val: details['Field Summary'] });
        }
        for (const s of sections) {
          if (s.key === 'Field Summary' || CHIP_KEYS.has(s.key)) continue;
          if (COLLAPSED_KEYS.has(s.key)) {
            collapsedSections.push({ key: s.key, val: s.val });
          } else {
            narrativeSections.push(s);
          }
        }
      }

      body.innerHTML = `
        <div class="fe-taxa-modal-hero">
          <div class="fe-taxa-modal-photo" id="feTaxaModalPhoto">
            ${details['Photo URL'] ? `<img src="${esc(details['Photo URL'])}" alt="${esc(title)}" loading="lazy">` : `<div class="fe-taxa-thumb-ph">${iconSvg}</div>`}
          </div>
          <div class="fe-taxa-modal-intro">
            <h2 id="feTaxaModalTitle" class="fe-taxa-modal-title">${esc(title)}</h2>
            ${commonClean ? `<p class="fe-taxa-modal-latin">${esc(t.scientific_name)}</p>` : ''}
            <div class="fe-taxa-badges" style="margin-top:10px;">${pills.join('')}</div>
            ${
              details.parent_scientific_name
                ? `<p class="fe-taxa-modal-syn"><strong>Parent species:</strong> ${esc(
                    details.parent_common_name || details.parent_scientific_name,
                  )} <em>(${esc(details.parent_scientific_name)})</em></p>`
                : ''
            }
            ${
              t.synonyms
                ? `<p class="fe-taxa-modal-syn"><strong>Also known as:</strong> ${esc(t.synonyms)}</p>`
                : ''
            }
            <div class="fe-taxa-modal-links">
              <a href="https://www.inaturalist.org/taxa/search?q=${encodeURIComponent(t.scientific_name)}" target="_blank" rel="noopener noreferrer" class="fe-taxa-ext-btn">
                iNaturalist
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
              <a href="https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(t.scientific_name)}" target="_blank" rel="noopener noreferrer" class="fe-taxa-ext-btn">
                Wikipedia
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
              ${
                details['BugGuide ID']
                  ? `<a href="https://bugguide.net/node/view/${encodeURIComponent(details['BugGuide ID'])}" target="_blank" rel="noopener noreferrer" class="fe-taxa-ext-btn">
                      BugGuide
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                    </a>`
                  : ''
              }
            </div>
          </div>
        </div>
        ${
          quickSpecs.length
            ? `<div class="fe-taxa-spec-grid" aria-label="Quick field traits">
                ${quickSpecs
                  .map((sp) =>
                    sp.chips
                      ? `<div class="fe-taxa-spec-item"><span class="fe-taxa-spec-label">${esc(sp.label)}</span><div class="fe-taxa-spec-chips">${sp.chips
                          .map((c) => `<span class="fe-taxa-chip">${esc(c)}</span>`)
                          .join('')}</div></div>`
                      : `<div class="fe-taxa-spec-item"><span class="fe-taxa-spec-label">${esc(sp.label)}</span><span class="fe-taxa-spec-val">${esc(sp.value)}</span></div>`,
                  )
                  .join('')}
              </div>`
            : ''
        }
        ${
          faunaCategoryGroups.length
            ? `<nav class="fe-pill-list" aria-label="Jump to section" style="margin:14px 0 4px;">
                ${narrativeSections.length ? `<a href="#feFaunaSecOverview" class="fe-token-pill" style="text-decoration:none;">Overview</a>` : ''}
                ${faunaCategoryGroups
                  .map(
                    (grp) =>
                      `<a href="#${esc(grp.id)}" class="fe-token-pill" style="text-decoration:none;">${esc(grp.shortTitle)}</a>`,
                  )
                  .join('')}
                ${collapsedSections.length ? `<a href="#feFaunaSecNotes" class="fe-token-pill" style="text-decoration:none;">Reference Notes</a>` : ''}
                ${t.citation ? `<a href="#feFaunaSecSources" class="fe-token-pill" style="text-decoration:none;">Sources</a>` : ''}
              </nav>
              ${
                narrativeSections.length
                  ? `<div id="feFaunaSecOverview">
                      ${narrativeSections
                        .map(
                          (s) => `
                          <section class="fe-profile-section">
                            <div class="fe-sec-head"><h3>${esc(s.key)}</h3></div>
                            <p style="margin:8px 0 0;line-height:1.65;">${linkifyUrls(formatSummary(s.val)).replace(/\n+/g, '<br>')}</p>
                          </section>`,
                        )
                        .join('')}
                    </div>`
                  : ''
              }
              ${faunaCategoryGroups
                .map(
                  (grp) => `
                  <section id="${esc(grp.id)}" class="fe-profile-section">
                    <div class="fe-sec-head"><h3>${esc(grp.title)}</h3></div>
                    <dl class="fe-dl">
                      ${grp.rows
                        .map((row) => {
                          let ddInner = '';
                          if (row.plantLinks) {
                            const CAP = 24;
                            const linksHtml = row.plantLinks
                              .map((hp, idx) => {
                                const href = hp.slug
                                  ? `/plants.html?plant=${encodeURIComponent(hp.slug)}`
                                  : `/plants.html?q=${encodeURIComponent(hp.latin || hp.name)}`;
                                const cleanName = capChip(hp.name);
                                const extraAttr = idx >= CAP ? ' data-extra-plant="1" hidden' : '';
                                return `<a href="${href}" class="fe-token-pill"${extraAttr} style="text-decoration:none;" title="Open ${esc(cleanName)} plant profile">${esc(cleanName)}${hp.latin && hp.latin !== hp.name ? ` <em style="opacity:0.78;font-weight:500;">(${esc(hp.latin)})</em>` : ''}</a>`;
                              })
                              .join('');
                            const toggleBtn =
                              row.plantLinks.length > CAP
                                ? `<button type="button" class="fe-token-pill" data-toggle-plants data-count="${row.plantLinks.length}" aria-expanded="false" style="font-weight:700;">Show all ${row.plantLinks.length} plants</button>`
                                : '';
                            const browseAllLink =
                              row.totalCount > row.plantLinks.length
                                ? `<a href="/plants.html?q=${encodeURIComponent(t.scientific_name)}" class="fe-token-pill" style="text-decoration:none;font-weight:700;">Browse all ${row.totalCount.toLocaleString()} in Plant Explorer →</a>`
                                : '';
                            const noteHtml = row.note
                              ? `<p style="margin:6px 0 0;font-size:var(--fe-text-xs,0.75rem);opacity:0.75;">${esc(row.note)}</p>`
                              : '';
                            ddInner = `<div class="fe-pill-list">${linksHtml}${toggleBtn}${browseAllLink}</div>${noteHtml}`;
                          } else if (row.subRows) {
                            ddInner = `<div class="fe-morph-grid fe-morph-grid-bare">${row.subRows
                              .map(
                                (sr) => `
                                  <div class="fe-morph-row">
                                    <span class="fe-morph-key">${esc(sr.key)}</span>
                                    <div class="fe-morph-pills">${sr.pills
                                      .map(
                                        (p) =>
                                          `<button type="button" class="fe-token-pill" data-filter-kind="${esc(p.kind)}" data-filter-val="${esc(p.val)}" title="Filter BC Fauna by ${esc(p.label)}">${esc(p.label)}</button>`,
                                      )
                                      .join('')}</div>
                                  </div>`,
                              )
                              .join('')}</div>`;
                          } else if (row.pills) {
                            ddInner = `<div class="fe-pill-list">${row.pills
                              .map(
                                (p) =>
                                  `<button type="button" class="fe-token-pill" data-filter-kind="${esc(p.kind)}" data-filter-val="${esc(p.val)}" title="Filter BC Fauna by ${esc(p.label)}">${esc(p.label)}</button>`,
                              )
                              .join('')}</div>`;
                          }
                          return `<div class="fe-dl-row"><dt>${esc(row.label)}</dt><dd><div class="fe-dl-val-wrap">${ddInner}</div></dd></div>`;
                        })
                        .join('')}
                    </dl>
                  </section>`,
                )
                .join('')}`
            : morphChips.length || habChips.length || hostLinks.length || associatedLinks.length
              ? `<div class="fe-taxa-modal-tags">
                  ${
                    morphChips.length
                      ? `<div class="fe-taxa-tag-row"><span class="fe-taxa-tag-label">Morphology:</span><div class="fe-taxa-tag-list">${morphChips
                          .map(
                            (x) =>
                              `<button type="button" class="fe-taxa-chip fe-taxa-chip-btn" data-filter-kind="morphology" data-filter-val="${esc(x)}">${esc(x)}</button>`,
                          )
                          .join('')}</div></div>`
                      : ''
                  }
                  ${
                    habChips.length
                      ? `<div class="fe-taxa-tag-row"><span class="fe-taxa-tag-label">Habitat &amp; Host:</span><div class="fe-taxa-tag-list">${habChips
                          .map(
                            (x) =>
                              `<button type="button" class="fe-taxa-chip fe-taxa-chip-btn" data-filter-kind="habitat" data-filter-val="${esc(x)}">${esc(x)}</button>`,
                          )
                          .join('')}</div></div>`
                      : ''
                  }
                  ${[
                    hostLinks.length ? { label: 'Host Plants', list: hostLinks } : null,
                    associatedLinks.length ? { label: 'Associated Plants', list: associatedLinks } : null,
                  ]
                    .filter(Boolean)
                    .map(({ label, list }) => {
                      const CAP = 24;
                      const pillsHtml = list
                        .map((hp, idx) => {
                          const href = hp.slug
                            ? `/plants.html?plant=${encodeURIComponent(hp.slug)}`
                            : `/plants.html?q=${encodeURIComponent(hp.latin || hp.name)}`;
                          const cleanName = capChip(hp.name);
                          const extraAttr = idx >= CAP ? ' data-extra-plant="1" hidden' : '';
                          return `<a href="${href}" class="fe-token-pill"${extraAttr} style="text-decoration:none;" title="Open ${esc(cleanName)} plant profile">${esc(cleanName)}${hp.latin && hp.latin !== hp.name ? ` <em style="opacity:0.78;font-weight:500;">(${esc(hp.latin)})</em>` : ''}</a>`;
                        })
                        .join('');
                      const toggleBtn =
                        list.length > CAP
                          ? `<button type="button" class="fe-token-pill" data-toggle-plants data-count="${list.length}" aria-expanded="false" style="font-weight:700;">Show all ${list.length} plants</button>`
                          : '';
                      return `<div class="fe-taxa-tag-row"><span class="fe-taxa-tag-label">${esc(label)}:</span><div class="fe-pill-list">${pillsHtml}${toggleBtn}</div></div>`;
                    })
                    .join('')}
                </div>`
              : ''
        }
        <div class="fe-taxa-modal-sections" id="feFaunaSecNotes">
          ${
            !faunaCategoryGroups.length
              ? narrativeSections
                  .map(
                    (s) => `
                    <section class="fe-taxa-detail-sec">
                      <h3>${esc(s.key)}</h3>
                      <p>${linkifyUrls(formatSummary(s.val)).replace(/\n+/g, '<br>')}</p>
                    </section>`,
                  )
                  .join('')
              : ''
          }
          ${collapsedSections
            .map(
              (s) => `
              <details class="fe-taxa-details-acc">
                <summary>
                  <span>${esc(s.key)} Details</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                </summary>
                <div class="fe-taxa-details-acc-body">
                  <p>${linkifyUrls(formatSummary(s.val))
                    .replace(
                      /\s+(Species Information|Immature Stages|Subspecies|Genus Description|Family Description|Field Notes|Biology \/ Ecology|Distribution \/ Range)\b/g,
                      '<br><br><strong>$1</strong> ',
                    )
                    .replace(/\n+/g, '<br>')}</p>
                </div>
              </details>`,
            )
            .join('')}
          ${
            t.citation
              ? `<section id="feFaunaSecSources" class="fe-taxa-detail-sec fe-taxa-citation">
                  <h3>Source &amp; Citation</h3>
                  <p>${linkifyUrls(t.citation)}</p>
                </section>`
              : ''
          }
        </div>
      `;

      body.querySelectorAll('[data-filter-kind]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const kind = btn.getAttribute('data-filter-kind');
          const val = btn.getAttribute('data-filter-val') || '';
          if (!kind || !val) return;
          closeModal();
          const selectMap = {
            family: 'feTaxaFamilySelect',
            speciesGroup: 'feTaxaSpeciesGroupSelect',
            origin: 'feTaxaOriginSelect',
            bcList: 'feTaxaBcListSelect',
            morphology: 'feTaxaMorphologySelect',
            habitat: 'feTaxaHabitatSelect',
            query: 'feTaxaSearchInput',
          };
          if (kind !== 'query' && state.query) {
            state.query = '';
            const si = $('feTaxaSearchInput');
            if (si) si.value = '';
          }
          state[kind] = val;
          const el = $(selectMap[kind]);
          if (el) el.value = val;
          fetchTaxa(false);
        });
      });

      body.querySelectorAll('[data-toggle-plants]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wrap = btn.closest('.fe-pill-list');
          if (!wrap) return;
          const expanded = btn.getAttribute('aria-expanded') === 'true';
          const nextExpanded = !expanded;
          wrap.querySelectorAll('[data-extra-plant="1"]').forEach((el) => {
            el.hidden = !nextExpanded;
          });
          btn.setAttribute('aria-expanded', nextExpanded ? 'true' : 'false');
          const count = btn.getAttribute('data-count') || '';
          btn.textContent = nextExpanded ? 'Show fewer' : `Show all ${count} plants`;
        });
      });

      // Load photo for modal
      const photoBox = $('feTaxaModalPhoto');
      lookupTaxonPhoto(t.scientific_name).then((info) => {
        if (!info || !info.url || !photoBox || !photoBox.isConnected) return;
        const largeUrl = info.url.replace('/medium.', '/large.');
        const img = document.createElement('img');
        img.src = largeUrl;
        img.alt = title;
        img.addEventListener('error', () => {
          if (img.src !== info.url) img.src = info.url;
        });
        photoBox.innerHTML = '';
        photoBox.appendChild(img);
        if (info.source) {
          const credit = document.createElement('a');
          credit.className = 'fe-taxa-photo-credit';
          credit.textContent = info.source;
          if (info.pageUrl) {
            credit.href = info.pageUrl;
            credit.target = '_blank';
            credit.rel = 'noopener noreferrer';
          }
          photoBox.appendChild(credit);
        }
      });
    } catch {
      body.innerHTML =
        '<div class="fe-taxa-modal-loading">Could not load full profile. Please close and try again.</div>';
    }
  }

  function resetFilters(keepSearch) {
    if (!keepSearch) {
      state.query = '';
      const si = $('feTaxaSearchInput');
      if (si) si.value = '';
    }
    state.family = '';
    state.origin = '';
    state.bcList = '';
    state.speciesGroup = '';
    state.faunaCat = '';
    state.edibility = '';
    state.morphology = '';
    state.habitat = '';
    state.letter = '';
    state.sort = 'common';
    state.page = 1;

    for (const id of [
      'feTaxaFamilySelect',
      'feTaxaOriginSelect',
      'feTaxaBcListSelect',
      'feTaxaSpeciesGroupSelect',
      'feTaxaEdibilitySelect',
      'feTaxaMorphologySelect',
      'feTaxaHabitatSelect',
    ]) {
      const el = $(id);
      if (el) el.value = '';
    }
    const sortSel = $('feTaxaSortSelect');
    if (sortSel) sortSel.value = 'common';
    const bar = $('feTaxaAlphaBar');
    if (bar) {
      for (const b of bar.querySelectorAll('button[data-letter]')) {
        b.setAttribute('aria-pressed', b.getAttribute('data-letter') === '' ? 'true' : 'false');
      }
    }
  }

  function switchGroup(group, opts) {
    const target = group === 'plants' || TAXA_GROUPS.includes(group) ? group : 'plants';
    if (state.activeGroup === target && !(opts && opts.force)) return;

    if (state.activeGroup === 'plants') {
      const badge = $('feTotalBadge');
      if (badge && badge.textContent) state.plantsBadgeText = badge.textContent;
    }

    state.activeGroup = target;
    if (target !== 'plants') {
      const keepOnInit = Boolean(opts && opts.skipUrl);
      const savedPage = state.page;
      const savedSpeciesGroup = state.speciesGroup;
      state.ordersExpanded = false;
      resetFilters(Boolean(opts && opts.keepSearch));
      if (keepOnInit && savedPage > 1) state.page = savedPage;
      if (keepOnInit && isFaunaGroup(target) && savedSpeciesGroup) {
        state.speciesGroup = savedSpeciesGroup;
      }
    }
    updateSwitcherUI();
    if (!(opts && opts.skipUrl)) syncUrl();

    if (target !== 'plants') {
      buildAlphaBar();
      loadFacets(target);
      fetchTaxa(Boolean(opts && opts.skipUrl && state.page > 1));
    }
  }

  function bindEvents() {
    const switcher = $('feKingdomSwitcher');
    if (switcher) {
      switcher.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-group]');
        if (!btn) return;
        switchGroup(btn.getAttribute('data-group') || 'plants');
      });
    }

    const searchInput = $('feTaxaSearchInput');
    const searchClear = $('feTaxaSearchClear');
    const syncTaxaClear = () => {
      if (searchClear && searchInput) searchClear.hidden = !searchInput.value.trim();
    };
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        syncTaxaClear();
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          state.query = searchInput.value.trim();
          syncUrl();
          fetchTaxa(false);
        }, 220);
      });
    }
    if (searchClear && searchInput) {
      searchClear.addEventListener('click', () => {
        searchInput.value = '';
        state.query = '';
        state.page = 1;
        syncTaxaClear();
        syncUrl();
        fetchTaxa(false);
        searchInput.focus();
      });
    }

    const mapSelect = (id, key) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('change', () => {
        state[key] = el.value;
        fetchTaxa(false);
      });
    };
    mapSelect('feTaxaFamilySelect', 'family');
    mapSelect('feTaxaOriginSelect', 'origin');
    mapSelect('feTaxaBcListSelect', 'bcList');
    mapSelect('feTaxaSpeciesGroupSelect', 'speciesGroup');
    mapSelect('feTaxaEdibilitySelect', 'edibility');
    mapSelect('feTaxaMorphologySelect', 'morphology');
    mapSelect('feTaxaHabitatSelect', 'habitat');
    mapSelect('feTaxaSortSelect', 'sort');

    const resetBtn = $('feTaxaResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        resetFilters(false);
        syncUrl();
        fetchTaxa(false);
      });
    }

    const chips = $('feTaxaActiveChips');
    if (chips) {
      chips.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-clear]');
        if (!btn) return;
        const k = btn.getAttribute('data-clear');
        if (k === 'query') {
          state.query = '';
          if (searchInput) searchInput.value = '';
        } else if (k === 'letter') {
          state.letter = '';
          const bar = $('feTaxaAlphaBar');
          if (bar) {
            for (const b of bar.querySelectorAll('button[data-letter]')) {
              b.setAttribute('aria-pressed', b.getAttribute('data-letter') === '' ? 'true' : 'false');
            }
          }
        } else if (k && k in state) {
          state[k] = '';
          const idMap = {
            family: 'feTaxaFamilySelect',
            origin: 'feTaxaOriginSelect',
            bcList: 'feTaxaBcListSelect',
            speciesGroup: 'feTaxaSpeciesGroupSelect',
            edibility: 'feTaxaEdibilitySelect',
            morphology: 'feTaxaMorphologySelect',
            habitat: 'feTaxaHabitatSelect',
          };
          const el = $(idMap[k]);
          if (el) el.value = '';
        }
        syncUrl();
        fetchTaxa(false);
      });
    }

    const faunaCatBar = $('feFaunaCatBar');
    if (faunaCatBar) {
      faunaCatBar.addEventListener('click', (e) => {
        const toggleBtn = e.target.closest('button[data-order-toggle]');
        if (toggleBtn) {
          state.ordersExpanded = !state.ordersExpanded;
          const cached = state.facetsCache[state.activeGroup];
          if (cached) renderOrderBar(state.activeGroup, cached.speciesGroups || []);
          return;
        }
        const btn = e.target.closest('button[data-order]');
        if (!btn) return;
        const order = btn.getAttribute('data-order') || '';
        state.speciesGroup = order;
        for (const b of faunaCatBar.querySelectorAll('button[data-order]')) {
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        }
        state.page = 1;
        syncUrl();
        fetchTaxa(false);
      });
    }

    const loadBtn = $('feTaxaLoadMoreBtn');
    if (loadBtn) {
      loadBtn.addEventListener('click', () => {
        if (state.loading || !state.hasMore) return;
        state.page += 1;
        fetchTaxa(true, true);
      });
    }

    const grid = $('feTaxaGrid');
    if (grid) {
      grid.addEventListener('click', (e) => {
        const selectBtn = e.target.closest('[data-curator-select]');
        if (selectBtn) {
          e.preventDefault();
          e.stopPropagation();
          const id = Number(selectBtn.getAttribute('data-curator-select'));
          if (id > 0) toggleSelectId(id);
          return;
        }
        const hideBtn = e.target.closest('[data-curator-toggle-hide]');
        if (hideBtn) {
          e.preventDefault();
          e.stopPropagation();
          const id = Number(hideBtn.getAttribute('data-curator-toggle-hide'));
          const currentlyHidden = hideBtn.getAttribute('data-is-hidden') === '1';
          if (id > 0) updateTaxaVisibility([id], !currentlyHidden);
          return;
        }
        const card = e.target.closest('[data-taxon-id]');
        if (!card) return;
        openTaxonModal(card.getAttribute('data-taxon-id'));
      });
      grid.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest('button')) return;
        const card = e.target.closest('[data-taxon-id]');
        if (!card) return;
        e.preventDefault();
        openTaxonModal(card.getAttribute('data-taxon-id'));
      });
    }

    window.addEventListener('wcpp:curator-changed', () => {
      if (!isCuratorMode()) {
        state.selectedIds.clear();
        const wasNonPublic = state.visibility !== 'visible' || state.incompleteOnly;
        state.visibility = 'visible';
        state.incompleteOnly = false;
        renderCuratorBar();
        if (state.activeGroup !== 'plants') {
          if (wasNonPublic) {
            fetchTaxa(false, false);
          } else {
            rerenderCurrentGrid();
          }
        }
      } else {
        renderCuratorBar();
        if (state.activeGroup !== 'plants') {
          rerenderCurrentGrid();
        }
      }
    });
  }

  function rerenderCurrentGrid() {
    const grid = $('feTaxaGrid');
    if (!grid || !state.items.length) return;
    grid.innerHTML = state.items.map(renderCard).join('');
    observePhotoSlots(grid);
  }

  function toggleSelectId(id) {
    if (state.selectedIds.has(id)) {
      state.selectedIds.delete(id);
    } else {
      state.selectedIds.add(id);
    }
    const grid = $('feTaxaGrid');
    if (grid) {
      const card = grid.querySelector(`[data-taxon-id="${id}"]`);
      const btn = card ? card.querySelector('[data-curator-select]') : null;
      const selected = state.selectedIds.has(id);
      if (card) card.classList.toggle('is-selected-taxon', selected);
      if (btn) {
        btn.classList.toggle('is-selected', selected);
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
        btn.innerHTML = selected ? ICON_CHECK : '';
      }
    }
    renderCuratorBar();
  }

  function ensureCuratorBar() {
    let bar = $('feTaxaCuratorBar');
    if (bar) return bar;
    const grid = $('feTaxaGrid');
    if (!grid || !grid.parentNode) return null;
    bar = document.createElement('div');
    bar.id = 'feTaxaCuratorBar';
    bar.className = 'fe-curator-bar';
    bar.hidden = true;
    grid.parentNode.insertBefore(bar, grid);
    bar.addEventListener('click', (e) => {
      const visBtn = e.target.closest('[data-curator-vis]');
      if (visBtn) {
        const nextVis = visBtn.getAttribute('data-curator-vis') || 'visible';
        if (nextVis !== state.visibility) {
          state.visibility = nextVis;
          state.page = 1;
          state.selectedIds.clear();
          state.curatorStatus = '';
          fetchTaxa(false, false);
        }
        return;
      }
      const actBtn = e.target.closest('[data-curator-action]');
      if (!actBtn) return;
      const action = actBtn.getAttribute('data-curator-action');
      if (action === 'toggle-incomplete') {
        state.incompleteOnly = !state.incompleteOnly;
        state.page = 1;
        state.selectedIds.clear();
        state.curatorStatus = '';
        fetchTaxa(false, false);
        return;
      }
      if (action === 'select-page') {
        const pageIds = state.items.map((it) => Number(it.id)).filter((n) => n > 0);
        const allSelected = pageIds.length > 0 && pageIds.every((id) => state.selectedIds.has(id));
        if (allSelected) {
          pageIds.forEach((id) => state.selectedIds.delete(id));
        } else {
          pageIds.forEach((id) => state.selectedIds.add(id));
        }
        rerenderCurrentGrid();
        renderCuratorBar();
      } else if (action === 'clear') {
        state.selectedIds.clear();
        rerenderCurrentGrid();
        renderCuratorBar();
      } else if (action === 'hide-selected') {
        const ids = Array.from(state.selectedIds);
        if (ids.length) updateTaxaVisibility(ids, true);
      } else if (action === 'show-selected') {
        const ids = Array.from(state.selectedIds);
        if (ids.length) updateTaxaVisibility(ids, false);
      }
    });
    return bar;
  }

  function renderCuratorBar() {
    const bar = ensureCuratorBar();
    if (!bar) return;
    if (!isCuratorMode() || state.activeGroup === 'plants') {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const count = state.selectedIds.size;
    const pageIds = state.items.map((it) => Number(it.id)).filter((n) => n > 0);
    const allPageSelected = pageIds.length > 0 && pageIds.every((id) => state.selectedIds.has(id));
    bar.innerHTML = `
      <div class="fe-curator-bar-group" role="group" aria-label="Filter by public visibility">
        <span class="fe-curator-bar-label">Visibility:</span>
        <button type="button" class="fe-curator-pill${state.visibility === 'visible' ? ' is-active' : ''}" data-curator-vis="visible" aria-pressed="${state.visibility === 'visible' ? 'true' : 'false'}">Visible</button>
        <button type="button" class="fe-curator-pill${state.visibility === 'hidden' ? ' is-active' : ''}" data-curator-vis="hidden" aria-pressed="${state.visibility === 'hidden' ? 'true' : 'false'}">Hidden</button>
        <button type="button" class="fe-curator-pill${state.visibility === 'all' ? ' is-active' : ''}" data-curator-vis="all" aria-pressed="${state.visibility === 'all' ? 'true' : 'false'}">All</button>
        <button type="button" class="fe-curator-pill${state.incompleteOnly ? ' is-active' : ''}" data-curator-action="toggle-incomplete" aria-pressed="${state.incompleteOnly ? 'true' : 'false'}" title="Show only profiles with broken/empty summary or missing family and group">Incomplete Only</button>
      </div>
      <div class="fe-curator-bar-group fe-curator-bar-actions">
        <button type="button" class="fe-curator-action-btn" data-curator-action="select-page">${allPageSelected ? 'Deselect Page' : 'Select Page'}</button>
        ${count > 0 ? `<button type="button" class="fe-curator-action-btn" data-curator-action="clear">Clear (${count})</button>` : ''}
        <button type="button" class="fe-curator-action-btn fe-curator-action-btn--hide" data-curator-action="hide-selected" ${count === 0 ? 'disabled' : ''}>${ICON_EYE_OFF}<span>Hide Selected${count > 0 ? ` (${count})` : ''}</span></button>
        <button type="button" class="fe-curator-action-btn fe-curator-action-btn--show" data-curator-action="show-selected" ${count === 0 ? 'disabled' : ''}>${ICON_EYE}<span>Make Visible${count > 0 ? ` (${count})` : ''}</span></button>
      </div>
      ${state.curatorStatus ? `<div class="fe-curator-bar-status" role="status">${esc(state.curatorStatus)}</div>` : ''}
    `;
  }

  async function updateTaxaVisibility(ids, hidden) {
    state.curatorStatus = hidden
      ? `Hiding ${ids.length} ${ids.length === 1 ? 'profile' : 'profiles'}…`
      : `Making ${ids.length} ${ids.length === 1 ? 'profile' : 'profiles'} visible…`;
    renderCuratorBar();
    try {
      const res = await fetch('/api/taxa/visibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, hidden }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        state.curatorStatus = data.error || 'Could not update visibility.';
        renderCuratorBar();
        return;
      }
      ids.forEach((id) => state.selectedIds.delete(id));
      state.facetsCache = {};
      state.curatorStatus = hidden
        ? `Hidden ${data.updated || ids.length} ${ids.length === 1 ? 'profile' : 'profiles'} from public results.`
        : `Made ${data.updated || ids.length} ${ids.length === 1 ? 'profile' : 'profiles'} visible.`;
      fetchCounts();
      await fetchTaxa(true, false);
    } catch {
      state.curatorStatus = 'Network error while updating visibility.';
      renderCuratorBar();
    }
  }

  function init() {
    if (!$('feKingdomSwitcher') || !$('feTaxaView')) return;
    bindEvents();
    fetchCounts();

    const params = new URLSearchParams(window.location.search);
    const hasPlantDetail = params.has('plant') || params.has('slug');
    let urlGroup = (params.get('group') || '').toLowerCase();
    const urlFaunaCat = (params.get('fauna_cat') || '').trim().toLowerCase();
    if (urlGroup === 'fauna') {
      urlGroup = FAUNA_GROUPS.includes(urlFaunaCat) ? urlFaunaCat : 'insects';
    }
    if (!hasPlantDetail && TAXA_GROUPS.includes(urlGroup)) {
      const q = (params.get('q') || '').trim();
      const urlPage = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1);
      const urlSpGroup = (params.get('species_group') || '').trim();
      state.query = q;
      state.page = urlPage;
      if (isFaunaGroup(urlGroup) && urlSpGroup) state.speciesGroup = urlSpGroup;
      const si = $('feTaxaSearchInput');
      if (si) si.value = q;
      switchGroup(urlGroup, { force: true, skipUrl: true, keepSearch: true });
      const urlTaxon = (params.get('taxon') || '').trim();
      if (urlTaxon) {
        if (/^\d+$/.test(urlTaxon)) {
          openTaxonModal(urlTaxon);
        } else {
          const cleanSlug = urlTaxon.replace(/^(?:fauna|fungi|algae|bryophytes|slime_molds):/i, '').trim();
          const searchQ = cleanSlug.replace(/-/g, ' ');
          fetch('/api/taxa?group=' + encodeURIComponent(urlGroup) + '&q=' + encodeURIComponent(searchQ) + '&limit=10')
            .then(r => r.ok ? r.json() : null)
            .then(data => {
              const items = (data && data.items) || [];
              const hit = items.find(it =>
                String(it.slug || '').toLowerCase() === urlTaxon.toLowerCase() ||
                String(it.slug || '').toLowerCase() === cleanSlug.toLowerCase() ||
                String(it.scientific_name || '').toLowerCase() === searchQ.toLowerCase()
              ) || items[0];
              if (hit && hit.id) openTaxonModal(hit.id);
            })
            .catch(() => {});
        }
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
