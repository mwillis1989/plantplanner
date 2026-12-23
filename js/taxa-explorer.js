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

  function isSpeciesComplex(sci) {
    return /\s+(?:group|complex)$/i.test(String(sci || '').trim());
  }

  function formatTaxonDisplayName(sci) {
    return String(sci || '').trim().replace(/\s+group$/i, '');
  }

  function isTrinomialSubspecies(sci) {
    const clean = String(sci || '').trim();
    if (isSpeciesComplex(clean)) return false;
    return /^[A-Z][a-z]+\s+[a-z][a-z-]+\s+[a-z][a-z-]+$/.test(clean);
  }

  function formatSummary(raw) {
    let s = String(raw || '').replace(/([.!?]["'”’]?)\s*n([A-Z])/g, '$1 $2');
    // Strip E-Fauna & MatchMaker/E-Flora scraping prefix artifacts
    s = s.replace(/^(?:and\s+)?Subspecies\s+Information\s*[:\-–—]?\s*/i, '');
    s = s.replace(/\[See\s+[^\]]+\]\s*/gi, '');
    s = s.replace(/^\s*Not\s+available\.?\s*/i, '');
    s = s.replace(/^\s*Section\s+[A-Z][A-Za-z-]+(?:\s+[A-Za-z-]+)?\s*[.:;–—-]?\s*/, '');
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
      .split(/,(?![^()]*\))/)
      .map((s) => s.replace(/^[\s"'“”]+|[\s"'“”;]+$/g, '').trim())
      .filter((s) => {
        if (!s || s.startsWith('#') || s.length > 48) return false;
        if (/\.\s|\b(?:19|20)\d\d\b/.test(s)) return false;
        if (/^(?:and|or|but|although|however|particularly|including|tending)\s+/i.test(s)) return false;
        return true;
      })
      .map((s) => {
        let out = titleCaseText(s).replace(/([A-Za-z])'S\b/g, "$1's");
        const opens = (out.match(/\(/g) || []).length;
        const closes = (out.match(/\)/g) || []).length;
        if (opens > closes) out += ')'.repeat(opens - closes);
        return out;
      });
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
      const spGroups = !isFauna ? facets.speciesGroups || [] : [];
      const spLabels = {
        fungi: 'All Fungal Forms',
        algae: 'All Algal Groups',
        bryophytes: 'All Bryophyte Forms',
        slime_molds: 'All Slime Mold Forms',
      };
      spGroupSel.hidden = isFauna || !spGroups.length;
      if (!isFauna && spGroups.length) {
        populateSelect(spGroupSel, spLabels[group] || 'All Forms', spGroups);
      }
    }
    if (edibSel) {
      edibSel.hidden = !isFungi || !(facets.edibilityTags || []).length;
      if (isFungi) populateSelect(edibSel, 'All Edibility / Toxicity', facets.edibilityTags || []);
    }
    if (morphSel) {
      const mTags = facets.morphologyTags || [];
      morphSel.hidden = !mTags.length;
      if (mTags.length) populateSelect(morphSel, 'All Morphology & Traits', mTags, formatTagLabel);
    }
    if (habSel) {
      const hTags = facets.habitatTags || [];
      habSel.hidden = !hTags.length;
      if (hTags.length) populateSelect(habSel, 'All Habitat & Ecology', hTags, formatTagLabel);
    }
    renderPresetBar(group);
  }

  const DISCOVERY_PRESETS = {
    fungi: [
      { label: 'Edible', key: 'edibility', val: 'Edible' },
      { label: 'Poisonous', key: 'edibility', val: 'Poisonous' },
      { label: 'Gilled Mushrooms', key: 'speciesGroup', val: 'Gilled Mushroom' },
      { label: 'Polypores & Brackets', key: 'speciesGroup', val: 'Polypore / Bracket' },
      { label: 'Crust & Resupinate', key: 'speciesGroup', val: 'Crust / Resupinate' },
      { label: 'Cup & Disc', key: 'speciesGroup', val: 'Cup / Disc' },
      { label: 'Bruises Yellow', key: 'morphology', val: 'Bruises Yellow' },
      { label: 'Bruises Blue', key: 'morphology', val: 'Bruises Blue' },
      { label: 'KOH Yellow', key: 'morphology', val: 'KOH Yellow' },
      { label: 'Mycorrhizal', key: 'habitat', val: 'Mycorrhizal' },
      { label: 'Wood Decomposers', key: 'habitat', val: 'Primary Wood Decomposer' },
      { label: 'Fall Fruiting', key: 'habitat', val: 'Fall' },
    ],
    algae: [
      { label: 'Red Algae', key: 'speciesGroup', val: 'Red Algae (Rhodophyta)' },
      { label: 'Brown Algae & Kelp', key: 'speciesGroup', val: 'Brown Algae & Kelp' },
      { label: 'Green Algae', key: 'speciesGroup', val: 'Green Algae (Chlorophyta)' },
      { label: 'Coralline Algae', key: 'speciesGroup', val: 'Coralline Algae' },
      { label: 'Edible Seaweed', key: 'morphology', val: 'Edible Seaweed' },
      { label: 'Intertidal', key: 'habitat', val: 'Intertidal' },
      { label: 'Subtidal', key: 'habitat', val: 'Subtidal' },
      { label: 'Tidepool', key: 'habitat', val: 'Tidepool' },
    ],
    bryophytes: [
      { label: 'Leafy Liverworts', key: 'speciesGroup', val: 'Leafy Liverwort' },
      { label: 'Thallose Liverworts', key: 'speciesGroup', val: 'Thallose Liverwort' },
      { label: 'Hornworts', key: 'speciesGroup', val: 'Hornwort' },
      { label: 'Rock & Cliff', key: 'habitat', val: 'Rock / Cliff' },
      { label: 'Rotting Wood', key: 'habitat', val: 'Rotting Wood / Logs' },
      { label: 'Bog & Peatland', key: 'habitat', val: 'Bog / Peatland' },
    ],
    slime_molds: [
      { label: 'Calcareous (Physarid)', key: 'speciesGroup', val: 'Calcareous Slime Mold (Physarid)' },
      { label: 'Bright-Spored (Trichioid)', key: 'speciesGroup', val: 'Bright-Spored Slime Mold (Trichioid)' },
      { label: 'Stalked Dark-Spored', key: 'speciesGroup', val: 'Stalked Dark-Spored (Stemonitid)' },
      { label: 'Cushion & Net', key: 'speciesGroup', val: 'Cushion & Net Slime Mold (Liceid)' },
      { label: 'Coral Slime Molds', key: 'speciesGroup', val: 'Coral Slime Mold (Ceratiomyxid)' },
    ],
    fauna: [
      { label: 'Native Pollinators', key: 'habitat', val: 'Native Pollinator' },
      { label: 'Beneficial Predators', key: 'habitat', val: 'Beneficial Garden Predator' },
      { label: 'Parasitoid Biocontrol', key: 'habitat', val: 'Parasitoid Biocontrol' },
      { label: 'Freshwater Bioindicators', key: 'habitat', val: 'Freshwater Bioindicator (EPT)' },
      { label: 'Soil Decomposers', key: 'habitat', val: 'Nutrient Recycler / Decomposer' },
      { label: 'BC Red List', key: 'bcList', val: 'Red' },
      { label: 'BC Blue List', key: 'bcList', val: 'Blue' },
    ],
  };

  function renderPresetBar(group) {
    const bar = $('feTaxaPresetBar');
    if (!bar) return;
    const key = isFaunaGroup(group) ? 'fauna' : group;
    const presets = DISCOVERY_PRESETS[key] || [];
    if (!presets.length) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    bar.hidden = false;
    bar.innerHTML =
      '<span class="fe-preset-label">Quick Filters:</span>' +
      presets
        .map((p, idx) => {
          const active = String(state[p.key] || '').toLowerCase() === p.val.toLowerCase();
          return `<button type="button" class="fe-preset-pill" data-preset-idx="${idx}" aria-pressed="${active ? 'true' : 'false'}">${esc(p.label)}</button>`;
        })
        .join('');
    bar.querySelectorAll('.fe-preset-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-preset-idx'));
        const preset = presets[idx];
        if (!preset) return;
        const isAlreadyActive = String(state[preset.key] || '').toLowerCase() === preset.val.toLowerCase();
        const nextVal = isAlreadyActive ? '' : preset.val;
        state[preset.key] = nextVal;
        const selectMap = {
          edibility: 'feTaxaEdibilitySelect',
          speciesGroup: 'feTaxaSpeciesGroupSelect',
          morphology: 'feTaxaMorphologySelect',
          habitat: 'feTaxaHabitatSelect',
          bcList: 'feTaxaBcListSelect',
        };
        const sel = $(selectMap[preset.key]);
        if (sel) sel.value = nextVal;
        renderPresetBar(state.activeGroup);
        fetchTaxa(false);
      });
    });
  }

  function renderCompareTray() {
    const tray = $('feTaxaCompareTray');
    if (!tray) return;
    if (!state.compareBase) {
      tray.hidden = true;
      tray.innerHTML = '';
      return;
    }
    tray.hidden = false;
    tray.innerHTML = `
      <span><strong>Compare Mode:</strong> <em>${esc(state.compareBase.title)}</em> pinned — open any other species and click <strong>Compare</strong> to view differences side-by-side.</span>
      <button type="button" class="fe-taxa-action-btn" id="feCompareClearBtn">Clear Compare</button>
    `;
    const clr = $('feCompareClearBtn');
    if (clr) {
      clr.addEventListener('click', () => {
        state.compareBase = null;
        renderCompareTray();
      });
    }
  }

  function renderMonthCalendarHtml(title, months, warm) {
    if (!Array.isArray(months) || !months.length) return '';
    const activeSet = new Set(months.map((m) => Number(m)));
    const LABELS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    const FULL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const activeNames = FULL.filter((_, i) => activeSet.has(i + 1));
    const rangeLabel = activeNames.length === 12 ? 'Year-Round' : activeNames.join(' · ');
    return `
      <div class="fe-taxa-cal-card" aria-label="${esc(title)}: ${esc(rangeLabel)}">
        <div class="fe-taxa-cal-head">
          <span>${esc(title)}</span>
          <span style="font-weight:600;text-transform:none;letter-spacing:0;color:#4a6355;">${esc(rangeLabel)}</span>
        </div>
        <div class="fe-taxa-cal-strip">
          ${LABELS.map((lbl, idx) => {
            const on = activeSet.has(idx + 1);
            const cls = on ? (warm ? 'fe-taxa-cal-cell is-active is-active--warm' : 'fe-taxa-cal-cell is-active') : 'fe-taxa-cal-cell';
            return `<span class="${cls}" title="${FULL[idx]}${on ? ' (Active)' : ''}">${lbl}</span>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  async function openCompareModal(idA, idB) {
    const modal = ensureModal();
    const body = $('feTaxaModalBody');
    const barLabel = $('feTaxaModalBarLabel');
    if (barLabel) barLabel.textContent = 'Side-by-Side Comparison';
    body.innerHTML = '<div class="fe-taxa-modal-loading">Loading side-by-side comparison…</div>';
    modal.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    try {
      const [rA, rB] = await Promise.all([
        fetch('/api/taxa/' + encodeURIComponent(idA)),
        fetch('/api/taxa/' + encodeURIComponent(idB)),
      ]);
      if (!rA.ok || !rB.ok) throw new Error('Could not fetch both taxa');
      const [a, b] = await Promise.all([rA.json(), rB.json()]);
      const dA = a.details || {};
      const dB = b.details || {};
      const tgA = dA['Trait Groups'] || {};
      const tgB = dB['Trait Groups'] || {};
      const nameA = titleCaseText(a.common_name) || formatTaxonDisplayName(a.scientific_name);
      const nameB = titleCaseText(b.common_name) || formatTaxonDisplayName(b.scientific_name);
      const fmtList = (arr) => (Array.isArray(arr) && arr.length ? arr.join(', ') : '—');
      const pick = (t, d, tg, key) => {
        if (key === 'Form & Group') return t.species_group || '—';
        if (key === 'Family') return t.family || '—';
        if (key === 'Edibility / Status') return [t.edibility_tag && t.edibility_tag !== 'Unknown' ? t.edibility_tag : '', t.bc_list && t.bc_list !== 'Unlisted' ? 'BC ' + t.bc_list : '', t.origin_status && t.origin_status !== 'Unlisted' ? formatOriginLabel(t.origin_status) : ''].filter(Boolean).join(' · ') || '—';
        if (key === 'ID Confidence') return d['ID Confidence'] || '—';
        if (key === 'Size / Dimensions') return fmtList(tg['Fruiting Size'] || tg['Size & Measurements']);
        if (key === 'Spore Print & Size') return [fmtList(tg['Spore Print']), d['Spore Size'] || ''].filter((x) => x && x !== '—').join(' · ') || '—';
        if (key === 'Colour & Surface') return fmtList([...(tg['Colour & Pigmentation'] || tg['Colour & Markings'] || []), ...(tg['Fruitbody & Surface'] || [])]);
        if (key === 'Cap / Thallus / Form') return fmtList(tg.Cap || tg['Thallus & Form'] || tg['Growth Form'] || tg['Fruiting Structure'] || tg['Anatomy & Appendages']);
        if (key === 'Gills / Underside') return fmtList(tg['Gills & Underside'] || tg['Pores, Tubes & Spines']);
        if (key === 'Stem & Veil') return fmtList(tg['Stem & Veil']);
        if (key === 'Flesh & Bruising') return fmtList(tg['Flesh & Bruising']);
        if (key === 'Odor, Taste & Chemistry') return fmtList([...(tg['Odor & Taste'] || []), ...(tg['Chemical Reactions'] || [])]);
        if (key === 'Ecological Guild & Substrate') return fmtList([...(tg['Ecological Guild'] || []), ...(tg['Trophic Role'] || []), ...(tg.Substrate || tg['Substrate & Ecology'] || tg['Habitat & Microhabitat'] || [])]);
        if (key === 'Season & Habit') return fmtList([...(tg['Fruiting Season'] || tg['Active Season & Flight'] || tg.Seasonality || []), ...(tg['Growth Habit'] || [])]);
        if (key === 'Microscopic') return fmtList(tg.Microscopic);
        if (key === 'BC Ecozones & Range') return fmtList([...(tg['BC Ecozones'] || []), ...(tg['Distribution Regions'] || [])]);
        return '—';
      };

      const ROWS = [
        'Form & Group',
        'Family',
        'Edibility / Status',
        'ID Confidence',
        'Size / Dimensions',
        'Spore Print & Size',
        'Colour & Surface',
        'Cap / Thallus / Form',
        'Gills / Underside',
        'Stem & Veil',
        'Flesh & Bruising',
        'Odor, Taste & Chemistry',
        'Ecological Guild & Substrate',
        'Season & Habit',
        'Microscopic',
        'BC Ecozones & Range',
      ];
      const renderedRows = ROWS.map((lbl) => {
        const vA = pick(a, dA, tgA, lbl);
        const vB = pick(b, dB, tgB, lbl);
        if (vA === '—' && vB === '—') return null;
        return { lbl, vA, vB, isDiff: vA.toLowerCase() !== vB.toLowerCase() };
      }).filter(Boolean);

      body.innerHTML = `
        <div class="fe-compare-wrap">
          <div class="fe-compare-bar">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <button type="button" class="fe-taxa-action-btn" id="feCompareBackA">← ${esc(nameA)}</button>
              <button type="button" class="fe-taxa-action-btn" id="feCompareOpenB">Open ${esc(nameB)}</button>
            </div>
            <button type="button" class="fe-preset-pill" id="feCompareDiffToggle" aria-pressed="false">Show Differences Only</button>
          </div>
          <table class="fe-compare-table">
            <thead>
              <tr>
                <th>Trait</th>
                <th>${esc(nameA)}<div style="font-weight:500;font-style:italic;font-size:0.75rem;color:#4a6355;">${esc(a.scientific_name)}</div></th>
                <th>${esc(nameB)}<div style="font-weight:500;font-style:italic;font-size:0.75rem;color:#4a6355;">${esc(b.scientific_name)}</div></th>
              </tr>
            </thead>
            <tbody>
              ${renderedRows
                .map(
                  (r) => `
                  <tr class="${r.isDiff ? 'is-diff' : 'is-same'}">
                    <th>${esc(r.lbl)}</th>
                    <td data-species="${esc(nameA)}">${esc(r.vA)}</td>
                    <td data-species="${esc(nameB)}">${esc(r.vB)}</td>
                  </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
      body.scrollTop = 0;
      const backA = body.querySelector('#feCompareBackA');
      if (backA) backA.addEventListener('click', () => openTaxonModal(a.id));
      const openB = body.querySelector('#feCompareOpenB');
      if (openB) openB.addEventListener('click', () => openTaxonModal(b.id));
      const diffBtn = body.querySelector('#feCompareDiffToggle');
      if (diffBtn) {
        diffBtn.addEventListener('click', () => {
          const next = diffBtn.getAttribute('aria-pressed') !== 'true';
          diffBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
          body.querySelectorAll('.fe-compare-table tbody tr.is-same').forEach((tr) => {
            tr.hidden = next;
          });
        });
      }
    } catch {
      body.innerHTML = '<div class="fe-taxa-modal-loading">Could not load comparison. Please close and try again.</div>';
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
    const displaySci = formatTaxonDisplayName(item.scientific_name);
    const primary = commonClean || displaySci;
    const secondary = commonClean ? displaySci : '';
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
    if (isSpeciesComplex(item.scientific_name)) {
      badges.push(
        '<span class="fe-taxa-badge fe-taxa-badge--group" title="Species complex: a group of closely related species that are difficult to separate in the field without DNA or microscopy">Species Group</span>',
      );
    } else if (isTrinomialSubspecies(item.scientific_name)) {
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
        if (document.querySelector('.wcpp-ctag-pop')) return;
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
    const body = $('feTaxaModalBody');
    if (body && typeof body._wcppCtagCleanup === 'function') {
      body._wcppCtagCleanup();
      body._wcppCtagCleanup = null;
    }
    modal.hidden = true;
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    if (state.modalLastFocus && typeof state.modalLastFocus.focus === 'function') {
      state.modalLastFocus.focus();
      state.modalLastFocus = null;
    }
  }

  async function openTaxonModal(id, opts) {
    const modal = ensureModal();
    const body = $('feTaxaModalBody');
    const barLabel = $('feTaxaModalBarLabel');
    state.modalLastFocus = document.activeElement;
    if (barLabel) {
      barLabel.textContent = (GROUP_META[state.activeGroup] && GROUP_META[state.activeGroup].label) || 'Species Profile';
    }
    if (!(opts && opts.fresh)) {
      body.innerHTML = '<div class="fe-taxa-modal-loading">Loading profile…</div>';
      body.scrollTop = 0;
    }
    modal.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const closeBtn = $('feTaxaModalClose');
    if (closeBtn && !(opts && opts.fresh)) closeBtn.focus();

    try {
      const fetchUrl =
        opts && opts.fresh
          ? '/api/taxa/' + encodeURIComponent(id) + '?_t=' + Date.now()
          : '/api/taxa/' + encodeURIComponent(id);
      const res = await fetch(fetchUrl, opts && opts.fresh ? { cache: 'no-store' } : undefined);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const t = await res.json();
      const commonClean = titleCaseText(t.common_name);
      const displaySci = formatTaxonDisplayName(t.scientific_name);
      const title = commonClean || displaySci;
      const gMeta =
        GROUP_META[t.taxon_group] ||
        (t.taxon_group === 'fauna' && GROUP_META[state.activeGroup]) || {
          label: t.taxon_group === 'fauna' ? (t.species_group || 'BC Fauna') : titleCaseText(t.taxon_group),
        };
      if (barLabel) barLabel.textContent = (t.taxon_group === 'fauna' && t.species_group) ? t.species_group : gMeta.label;
      const iconSvg = GROUP_ICONS[t.taxon_group] || GROUP_ICONS.fungi;

      const pills = [];
      pills.push(`<span class="fe-taxa-badge fe-taxa-badge--forest">${esc(gMeta.label)}</span>`);
      if (t.species_group) pills.push(`<span class="fe-taxa-badge fe-taxa-badge--sage">${esc(t.species_group)}</span>`);
      if (isSpeciesComplex(t.scientific_name)) {
        pills.push(
          '<span class="fe-taxa-badge fe-taxa-badge--neutral" title="Species complex: a group of closely related species that are difficult to separate in the field without DNA or microscopy">Species Complex</span>',
        );
      }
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
      if (details['Taxonomic Section']) {
        pills.push(`<span class="fe-taxa-badge fe-taxa-badge--neutral">Section: ${esc(details['Taxonomic Section'])}</span>`);
      }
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
        'Taxonomic Section',
        'Taxonomic Rank',
        'Trait Groups',
        'Sub Traits',
        'Diagnostic Features',
        'Active Months',
        'Fruiting Months',
        'Key Features',
        'ID Confidence',
        'Spore Size',
        'Lookalike Species',
        'BC Ecozones',
      ]);
      for (const [k, v] of Object.entries(details)) {
        if (!renderedKeys.has(k) && typeof v === 'string' && v.trim() && !INTERNAL_DETAIL_KEYS.has(k)) {
          sections.push({ key: k, val: v });
        }
      }

      const isFauna = t.taxon_group === 'fauna';
      const isFungi = t.taxon_group === 'fungi';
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
      const quickSpecs = isFauna || isFungi ? [] : buildQuickSpecs(t, details);

      const dedupeLinks = (raw) => {
        if (!Array.isArray(raw)) return [];
        const byKey = new Map();
        for (const item of raw) {
          if (!item) continue;
          const key = String(item.latin || item.name || '').trim().toLowerCase();
          if (!key) continue;
          const prev = byKey.get(key);
          if (!prev || (!prev.slug && item.slug)) {
            byKey.set(key, item);
          }
        }
        return Array.from(byKey.values()).sort((a, b) =>
          String(a.name || a.latin || '').localeCompare(String(b.name || b.latin || '')),
        );
      };
      const hostLinks = dedupeLinks(details['Host Plant Links']);
      const visitedLinks = dedupeLinks(details['Visited Plant Links']);
      const associatedLinks = dedupeLinks(details['Associated Plant Links']);
      const visitedTotal = Number(details['Visited Plants Total']) || visitedLinks.length;

      // Build plant-style extensive categorized trait sections + 2-column visual quick-spec tiles
      let faunaCategoryGroups = [];
      const summarySpecCards = [];
      const narrativeSections = [];
      const collapsedSections = [];

      const SPEC_ICONS = {
        form: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
        size: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
        shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
        spore: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>',
        layers: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
        calendar: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/></svg>',
        flask: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 3h6"/><path d="M10 3v6.5L4.5 19A2 2 0 0 0 6.2 22h11.6a2 2 0 0 0 1.7-3L14 9.5V3"/></svg>',
        water: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>',
        star: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
      };

      const renderSpecTokens = (items, kind, muted) => {
        if (!items || !items.length) return '';
        return `<div class="fe-spec-tokens">${items
          .map((item) => {
            const label = typeof item === 'string' ? capChip(item) : item.label;
            const val = typeof item === 'string' ? item : item.val;
            const k = typeof item === 'string' ? kind : item.kind;
            const cls = muted || (typeof item === 'object' && item.muted) ? 'fe-spec-token fe-spec-token-muted' : 'fe-spec-token';
            if (!k || k === 'static') {
              return `<span class="${cls}" style="cursor:default;">${esc(label)}</span>`;
            }
            return `<button type="button" class="${cls}" data-filter-kind="${esc(k)}" data-filter-val="${esc(val)}" title="Filter ${esc(gMeta.label)} by ${esc(label)}">${esc(label)}</button>`;
          })
          .join('')}</div>`;
      };
      const renderSpecSubrow = (subLabel, innerHtml) =>
        innerHtml ? `<div class="fe-spec-subrow"><span class="fe-spec-sublabel">${esc(subLabel)}</span>${innerHtml}</div>` : '';

      if (isFauna) {
        const rawSummary = String(details['Field Summary'] || '').trim().replace(/([A-Za-z])'S\b/g, "$1's");
        const rawDesc = String(details.Description || '').trim().replace(/([A-Za-z])'S\b/g, "$1's");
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
          ...( /\bspring\b/i.test(allProse) || /\b(?:March|April|May)\b/.test(allProse) ? ['Spring'] : [] ),
          ...( /\bsummer\b/i.test(allProse) || /\b(?:June|July|August)\b/.test(allProse) ? ['Summer'] : [] ),
          ...( /\bautumn\b|\bfall\s+(?:migration|flight|season)\b/i.test(allProse) || /\b(?:September|October)\b/.test(allProse) ? ['Autumn'] : [] ),
          ...extractMatches(allProse, [
            ['Diurnal', /\bdiurnal\b|\bday-flying\b|\bdaytime\b/i],
            ['Nocturnal', /\bnocturnal\b|\bat night\b/i],
            ['Crepuscular', /\bcrepuscular\b|\bdusk\b|\bdawn\b/i],
          ]),
        ]);
        const isVertebrateFauna = /^(Birds|Mammals|Bats|Pinnipeds|Amphibians|Reptiles|Fish)$/i.test(t.species_group || '');
        const cleanFaunaLabel = (s) => {
          const c = capChip(s);
          if (isVertebrateFauna && /^stridulating\s*\/\s*singing$/i.test(c)) return 'Vocal / Singing';
          return c;
        };
        const habitatTags = dedupeNearHabitat([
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
          label: cleanFaunaLabel(label),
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

        const faunaTg = details['Trait Groups'] && typeof details['Trait Groups'] === 'object' ? details['Trait Groups'] : {};
        const faunaSub = details['Sub Traits'] && typeof details['Sub Traits'] === 'object' ? details['Sub Traits'] : {};
        const FAUNA_STD_TG = new Set([
          'Colour & Markings',
          'Size & Measurements',
          'Anatomy & Appendages',
          'Active Season & Flight',
          'Habitat & Microhabitat',
          'Ecological Guild',
          'BC Ecozones',
          'Diet & Trophic Role',
          'Behaviour & Ecology',
          'Distribution Regions',
        ]);
        const mergedColourTags =
          Array.isArray(faunaTg['Colour & Markings']) && faunaTg['Colour & Markings'].length
            ? uniqSorted(faunaTg['Colour & Markings'])
            : colourTags;
        const mergedHabitatTags =
          Array.isArray(faunaTg['Habitat & Microhabitat']) && faunaTg['Habitat & Microhabitat'].length
            ? dedupeNearHabitat(faunaTg['Habitat & Microhabitat'])
            : habitatTags;
        const mergedDietTags =
          Array.isArray(faunaTg['Diet & Trophic Role']) && faunaTg['Diet & Trophic Role'].length
            ? uniqSorted(faunaTg['Diet & Trophic Role'])
            : dietTags;
        const mergedBehavTags =
          Array.isArray(faunaTg['Behaviour & Ecology']) && faunaTg['Behaviour & Ecology'].length
            ? uniqSorted(faunaTg['Behaviour & Ecology'])
            : behaviourTags;

        const faunaSubCardToRows = (cardObj, defaultKind, ctagMap) => {
          if (!cardObj || typeof cardObj !== 'object') return [];
          const out = [];
          for (const [sk, arr] of Object.entries(cardObj)) {
            if (!Array.isArray(arr) || !arr.length) continue;
            const ctagGroup = (ctagMap && ctagMap[sk]) || sk;
            const isStatic = /dimensions|ecozones|active season/i.test(sk);
            const pills = uniqSorted(arr).map((v) =>
              isStatic ? { label: v, static: true } : makePill(v, defaultKind, v),
            );
            if (pills.length) out.push({ key: sk, ctagGroup, pills });
          }
          return out;
        };

        const customFaunaSubRows = [];
        for (const [ck, cv] of Object.entries(faunaTg)) {
          if (FAUNA_STD_TG.has(ck) || !Array.isArray(cv) || !cv.length) continue;
          const cleanVals = uniqSorted(cv);
          if (cleanVals.length) customFaunaSubRows.push({ key: ck, ctagGroup: ck, pills: makePills(cleanVals, 'morphology') });
        }

        const appSubRows = faunaSubCardToRows(faunaSub['Appearance & Body'], 'morphology', {
          Colour: 'Colour & Markings',
          'Markings & Pattern': 'Colour & Markings',
          'Body Form & Covering': 'Anatomy & Appendages',
          Dimensions: 'Size & Measurements',
        });
        const anatSubRows = faunaSubCardToRows(faunaSub['Anatomy & Appendages'], 'morphology', {
          'Wings & Flight': 'Anatomy & Appendages',
          'Mouthparts & Feeding': 'Anatomy & Appendages',
          'Antennae & Sensory': 'Anatomy & Appendages',
          'Legs, Fins & Structures': 'Anatomy & Appendages',
        });

        const idRows = [
          appSubRows.length
            ? { label: 'Appearance & Body', subRows: appSubRows }
            : (sizeSubRows.length ? { label: 'Size & Measurements', subRows: sizeSubRows } : null),
          !appSubRows.length && mergedColourTags.length ? { label: 'Colour & Markings', pills: makePills(mergedColourTags, 'morphology') } : null,
          anatSubRows.length
            ? { label: 'Anatomy & Appendages', subRows: anatSubRows }
            : (anatomySubRows.length ? { label: 'Anatomy & Appendages', subRows: anatomySubRows } : null),
          customFaunaSubRows.length ? { label: 'Curator Trait Sections', subRows: customFaunaSubRows } : null,
        ].filter(Boolean);

        const seasonOnly = uniqSorted([
          ...( /\bspring\b/i.test(allProse) || /\b(?:March|April|May)\b/.test(allProse) ? ['Spring'] : [] ),
          ...( /\bsummer\b/i.test(allProse) || /\b(?:June|July|August)\b/.test(allProse) ? ['Summer'] : [] ),
          ...( /\bautumn\b|\bfall\s+(?:migration|flight|season)\b/i.test(allProse) || /\b(?:September|October)\b/.test(allProse) ? ['Autumn'] : [] ),
        ]);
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

        const lifeSubRows = faunaSubCardToRows(faunaSub['Life Cycle & Activity'], 'morphology', {
          Metamorphosis: 'Anatomy & Appendages',
          'Larval / Immature Stage': 'Anatomy & Appendages',
          'Active Season & Flight': 'Active Season & Flight',
          'Activity Window': 'Active Season & Flight',
          'Voltinism & Overwintering': 'Active Season & Flight',
          Reproduction: 'Behaviour & Ecology',
        });
        const reproProseRaw = String(details['Reproduction / Breeding'] || '').trim();
        const reproProseCard = reproProseRaw && reproProseRaw.length <= 420 ? reproProseRaw : '';
        if (reproProseRaw && reproProseRaw.length > 420) {
          collapsedSections.push({ key: 'Reference Notes (Reproduction / Breeding)', val: reproProseRaw });
        }

        const lifeRows = lifeSubRows.length || reproProseCard
          ? [{ label: 'Life Cycle & Reproduction', prose: reproProseCard, subRows: lifeSubRows.length ? lifeSubRows : undefined }]
          : [
              details.Metamorphosis ? { label: 'Metamorphosis', pills: [makePill(details.Metamorphosis, 'morphology', capChip(details.Metamorphosis))] } : null,
              details['Larval Stage'] ? { label: 'Larval Stage', pills: makePills(uniqSorted(splitCleanChips(details['Larval Stage'])), 'query') } : null,
              flightSubRows.length ? { label: 'Flight Period & Activity', subRows: flightSubRows } : null,
              voltOverSubRows.length ? { label: 'Voltinism & Overwintering', subRows: voltOverSubRows } : null,
            ].filter(Boolean);

        const habFacetSet = new Set(habChips.map((x) => x.toLowerCase()));
        const habitatPills = mergedHabitatTags.map((tag) =>
          makePill(tag, habFacetSet.has(tag.toLowerCase()) ? 'habitat' : 'query', tag),
        );
        const habSubRows = faunaSubCardToRows(faunaSub['Habitat & Microhabitat'], 'habitat', {
          'Ecosystem & Biome': 'Habitat & Microhabitat',
          'Microhabitat & Substrate': 'Habitat & Microhabitat',
          'Marine & Elevation Zone': 'Habitat & Microhabitat',
          'Ecological Guild': 'Ecological Guild',
          'BC Ecozones': 'BC Ecozones',
        });
        const habProseRaw = String(details.Habitat || '').trim();
        const habProseCard = habProseRaw && habProseRaw.length <= 420 ? habProseRaw : '';
        if (habProseRaw && habProseRaw.length > 420) {
          collapsedSections.push({ key: 'Reference Notes (Habitat)', val: habProseRaw });
        }

        const dbSubRows = faunaSubCardToRows(faunaSub['Diet & Behaviour'], 'habitat', {
          'Diet & Food Sources': 'Diet & Trophic Role',
          'Behaviour & Ecology': 'Behaviour & Ecology',
        });
        const dietBehavRaw = [details.Diet || details['Diet / Food'], details.Behaviour].filter(Boolean).join('\n').trim();
        const dietBehavProse = dietBehavRaw && dietBehavRaw.length <= 420 ? dietBehavRaw : '';
        if (dietBehavRaw && dietBehavRaw.length > 420) {
          collapsedSections.push({ key: 'Reference Notes (Diet & Behaviour)', val: dietBehavRaw });
        }

        const ecoRows = [
          habSubRows.length || habProseCard
            ? { label: 'Habitat & Microhabitat', prose: habProseCard, subRows: habSubRows.length ? habSubRows : undefined }
            : (habitatPills.length ? { label: 'Habitat & Microhabitat', pills: habitatPills } : null),
          dbSubRows.length || dietBehavProse
            ? { label: 'Diet, Foraging & Behaviour', prose: dietBehavProse, subRows: dbSubRows.length ? dbSubRows : undefined }
            : null,
          !dbSubRows.length && !dietBehavProse && mergedDietTags.length ? { label: 'Diet & Trophic Role', pills: makePills(mergedDietTags, 'habitat') } : null,
          !dbSubRows.length && !dietBehavProse && mergedBehavTags.length ? { label: 'Behaviour & Ecology', pills: makePills(mergedBehavTags, 'habitat') } : null,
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
        if (t.origin_status && t.origin_status.toLowerCase() !== 'unlisted') {
          statusSubRows.push({ key: 'Origin Status', pills: [makePill(formatOriginLabel(t.origin_status), 'origin', t.origin_status)] });
        }
        if (t.bc_list && t.bc_list.toLowerCase() !== 'unlisted') {
          statusSubRows.push({ key: 'BC Conservation List', pills: [makePill(t.bc_list, 'bcList', t.bc_list)] });
        }
        if (details['IUCN Status']) statusSubRows.push({ key: 'IUCN Red List', pills: [{ label: details['IUCN Status'], static: true }] });
        if (details['CFIA Status']) statusSubRows.push({ key: 'CFIA Status', pills: [{ label: details['CFIA Status'], static: true }] });
        const consProse = String(details['Conservation / Threats'] || '').trim();
        const consProseCard = consProse && consProse.length <= 420 ? consProse : '';
        if (consProse && consProse.length > 420) {
          collapsedSections.push({ key: 'Reference Notes (Conservation / Threats)', val: consProse });
        }
        const statusRows = [];
        if (statusSubRows.length || consProseCard) {
          statusRows.push({ label: 'Conservation & Origin', prose: consProseCard, subRows: statusSubRows.length ? statusSubRows : undefined });
        }
        if (details['Similar Species']) {
          const simStr = String(details['Similar Species']).trim();
          const simBinomials = uniqSorted(
            (simStr.match(/\b[A-Z][a-z]{2,}\s+[a-z]{3,}\b/g) || []).filter(
              (b) => b.toLowerCase() !== String(t.scientific_name || '').toLowerCase(),
            ),
          ).slice(0, 8);
          const simSub = simBinomials.length
            ? [{ key: 'Compare With', ctagGroup: 'Lookalikes', pills: simBinomials.map((v) => ({ label: v, kind: 'taxonLookup', val: v })) }]
            : undefined;
          if (simStr.length <= 420 || simSub) {
            statusRows.push({ label: 'Lookalikes & Similar Species', prose: simStr.length <= 420 ? simStr : '', subRows: simSub });
          }
          if (simStr.length > 420) collapsedSections.push({ key: 'Reference Notes (Similar Species)', val: simStr });
        }
        const distProseRaw = String(details['Distribution / Range'] || '').trim();
        const distProseCard = distProseRaw && distProseRaw.length <= 420 ? distProseRaw : '';
        if (distProseRaw && distProseRaw.length > 420) {
          collapsedSections.push({ key: 'Reference Notes (Distribution / Range)', val: distProseRaw });
        }
        const distRegs = Array.isArray(faunaTg['Distribution Regions']) ? uniqSorted(faunaTg['Distribution Regions']) : [];
        if (distProseCard || distRegs.length) {
          statusRows.push({
            label: 'Distribution & Range',
            prose: distProseCard,
            subRows: distRegs.length ? [{ key: 'Documented Range', ctagGroup: 'Distribution Regions', pills: distRegs.map((v) => ({ label: v, static: true })) }] : undefined,
          });
        }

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

        // Build Plant-Profile 2-column quick-spec summary tiles for Fauna
        if (t.species_group || t.family) {
          const items = [];
          if (t.species_group) items.push({ label: titleCaseText(t.species_group), kind: 'speciesGroup', val: t.species_group });
          if (t.family) items.push({ label: titleCaseText(t.family), kind: 'family', val: t.family, muted: true });
          summarySpecCards.push({ label: 'Group & Family', icon: SPEC_ICONS.form, html: renderSpecTokens(items) });
        }
        if (details.Wingspan || bodyLen || details['Forewing Length']) {
          const rows = [];
          if (details.Wingspan) rows.push(renderSpecSubrow('Wingspan', `<span class="fe-spec-val">${esc(details.Wingspan)}</span>`));
          if (bodyLen) rows.push(renderSpecSubrow('Body Length', `<span class="fe-spec-val">${esc(bodyLen)}</span>`));
          if (details['Forewing Length']) rows.push(renderSpecSubrow('Forewing', `<span class="fe-spec-val">${esc(details['Forewing Length'])}</span>`));
          summarySpecCards.push({ label: 'Size & Measurements', icon: SPEC_ICONS.size, html: rows.join('') });
        }
        if (details.Metamorphosis || details.Voltinism || details['Overwintering Stage']) {
          const rows = [];
          if (details.Metamorphosis) rows.push(renderSpecTokens([details.Metamorphosis], 'morphology'));
          if (details.Voltinism) rows.push(renderSpecSubrow('Voltinism', renderSpecTokens([details.Voltinism], 'query', true)));
          if (details['Overwintering Stage']) rows.push(renderSpecSubrow('Overwintering', renderSpecTokens(splitCleanChips(details['Overwintering Stage']).slice(0, 2), 'query', true)));
          summarySpecCards.push({ label: 'Life Cycle', icon: SPEC_ICONS.spore, html: rows.join('') });
        }
        if (flight || seasonOnly.length || activityOnly.length) {
          const rows = [];
          if (flight) rows.push(renderSpecSubrow('Flight Period', `<span class="fe-spec-val">${esc(flight)}</span>`));
          if (seasonOnly.length) rows.push(renderSpecSubrow('Active Seasons', renderSpecTokens(seasonOnly, 'query')));
          if (activityOnly.length) rows.push(renderSpecSubrow('Activity', renderSpecTokens(activityOnly, 'query', true)));
          summarySpecCards.push({ label: 'Season & Activity', icon: SPEC_ICONS.calendar, html: rows.join('') });
        }
        if (mergedHabitatTags.length) {
          summarySpecCards.push({
            label: 'Habitat & Microhabitat',
            icon: SPEC_ICONS.layers,
            html: renderSpecTokens(mergedHabitatTags.slice(0, 5), 'habitat'),
          });
        }
        if (mergedDietTags.length || mergedBehavTags.length) {
          const rows = [];
          if (mergedDietTags.length) rows.push(renderSpecSubrow('Diet', renderSpecTokens(mergedDietTags.slice(0, 4).map((x) => ({ label: cleanFaunaLabel(x), kind: 'habitat', val: x })) )));
          if (mergedBehavTags.length) rows.push(renderSpecSubrow('Behaviour', renderSpecTokens(mergedBehavTags.slice(0, 3).map((x) => ({ label: cleanFaunaLabel(x), kind: 'habitat', val: x, muted: true })) )));
          summarySpecCards.push({ label: 'Diet & Behaviour', icon: SPEC_ICONS.star, html: rows.join('') });
        }
        if (Array.isArray(faunaTg['Ecological Guild']) && faunaTg['Ecological Guild'].length) {
          summarySpecCards.push({
            label: 'Ecological Guild',
            icon: SPEC_ICONS.layers,
            html: renderSpecTokens(faunaTg['Ecological Guild'].slice(0, 4), 'habitat'),
          });
        }
        if (Array.isArray(details['Key Features']) && details['Key Features'].length) {
          summarySpecCards.push({
            label: 'Key Features',
            icon: SPEC_ICONS.star,
            html: renderSpecTokens(details['Key Features'], 'habitat'),
          });
        }
        if (t.origin_status || t.bc_list || details['IUCN Status']) {
          const items = [];
          if (t.origin_status && t.origin_status.toLowerCase() !== 'unlisted') items.push({ label: formatOriginLabel(t.origin_status), kind: 'origin', val: t.origin_status });
          if (t.bc_list && t.bc_list.toLowerCase() !== 'unlisted') items.push({ label: t.bc_list, kind: 'bcList', val: t.bc_list, muted: true });
          if (details['IUCN Status']) items.push({ label: details['IUCN Status'], kind: 'static', val: details['IUCN Status'], muted: true });
          if (items.length) summarySpecCards.push({ label: 'Status & Origin', icon: SPEC_ICONS.shield, html: renderSpecTokens(items) });
        }

        const FAUNA_CONSUMED_KEYS = new Set([
          'Field Summary',
          'Description',
          'Habitat',
          'Diet',
          'Diet / Food',
          'Behaviour',
          'Reproduction / Breeding',
          'Conservation / Threats',
          'Similar Species',
          'Distribution / Range',
          'CFIA Status',
        ]);
        for (const s of sections) {
          if (FAUNA_CONSUMED_KEYS.has(s.key) || CHIP_KEYS.has(s.key)) continue;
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
      } else if (isFungi) {
        const rawSummary = String(details.Summary || t.summary || '').trim();
        if (rawSummary) {
          narrativeSections.push({ key: 'Overview & Field Description', val: rawSummary });
        }

        const tg = details['Trait Groups'] && typeof details['Trait Groups'] === 'object' ? details['Trait Groups'] : {};
        const sub = details['Sub Traits'] && typeof details['Sub Traits'] === 'object' ? details['Sub Traits'] : {};

        const renderedSubTags = new Set();
        const subCardToRows = (cardObj, defaultKind, ctagMap) => {
          if (!cardObj || typeof cardObj !== 'object') return [];
          const out = [];
          for (const [subKey, arr] of Object.entries(cardObj)) {
            if (!Array.isArray(arr) || !arr.length) continue;
            const isStatic = /size|dimensions|spore size/i.test(subKey);
            const ctagGroup = (ctagMap && ctagMap[subKey]) || subKey;
            const pills = uniqSorted(arr).map((v) => {
              renderedSubTags.add(v.toLowerCase());
              return isStatic
                ? { label: v, static: true }
                : { label: capChip(v), kind: defaultKind, val: v };
            });
            if (pills.length) out.push({ key: subKey, ctagGroup, pills });
          }
          return out;
        };

        // 1. Build Plant-Profile 2-column Visual Summary Spec Cards (matching Plant Profile screenshots!)
        const formVals = Array.isArray(tg['Fruiting Form']) ? tg['Fruiting Form'] : t.species_group ? [t.species_group] : [];
        if (formVals.length) {
          const items = formVals.map((v) => ({ label: capChip(v), kind: 'speciesGroup', val: v }));
          if (isSpeciesComplex(t.scientific_name)) {
            items.push({ label: /\bcomplex$/i.test(t.scientific_name) ? 'Species Complex' : 'Species Group', kind: 'static', val: 'Species Group', muted: true });
          }
          if (details['ID Confidence']) {
            items.push({ label: details['ID Confidence'], kind: 'static', val: details['ID Confidence'], muted: true });
          }
          summarySpecCards.push({ label: 'Fruiting Form & ID', icon: SPEC_ICONS.form, html: renderSpecTokens(items) });
        }

        const edibSummaryItems = [];
        if (t.edibility_tag && t.edibility_tag.toLowerCase() !== 'unknown') {
          edibSummaryItems.push({ label: t.edibility_tag, kind: 'static', val: t.edibility_tag });
        }
        if (Array.isArray(tg['Edibility Notes'])) {
          for (const note of uniqSorted(tg['Edibility Notes']).slice(0, 3)) {
            if (!edibSummaryItems.some((p) => p.label.toLowerCase() === note.toLowerCase())) {
              edibSummaryItems.push({ label: capChip(note), kind: 'static', val: note, muted: true });
            }
          }
        }
        if (edibSummaryItems.length) {
          summarySpecCards.push({ label: 'Edibility & Safety', icon: SPEC_ICONS.shield, html: renderSpecTokens(edibSummaryItems) });
        }

        const sporePrintVals = Array.isArray(tg['Spore Print']) ? uniqSorted(tg['Spore Print']) : [];
        const sporeSizeStr = String(details['Spore Size'] || '').trim();
        if (sporePrintVals.length || sporeSizeStr) {
          const parts = [];
          if (sporePrintVals.length) parts.push(renderSpecTokens(sporePrintVals, 'morphology'));
          if (sporeSizeStr) parts.push(renderSpecSubrow('Spores', `<span class="fe-spec-val">${esc(sporeSizeStr)}</span>`));
          summarySpecCards.push({ label: 'Spore Print & Size', icon: SPEC_ICONS.spore, html: parts.join('') });
        }

        const sizeVals = Array.isArray(tg['Fruiting Size']) ? tg['Fruiting Size'] : [];
        if (sizeVals.length) {
          const capDim = sizeVals.find((x) => /^Cap:/i.test(x));
          const stemDim = sizeVals.find((x) => /^Stem:/i.test(x));
          const tier = sizeVals.find((x) => /^(Minute|Small|Medium|Large)/i.test(x));
          const parts = [];
          if (capDim) parts.push(renderSpecSubrow('Cap', `<span class="fe-spec-val">${esc(capDim.replace(/^Cap:\s*/i, ''))}</span>`));
          if (stemDim) parts.push(renderSpecSubrow('Stem', `<span class="fe-spec-val">${esc(stemDim.replace(/^Stem:\s*/i, ''))}</span>`));
          if (tier) parts.push(renderSpecTokens([tier], 'static', true));
          if (parts.length) summarySpecCards.push({ label: 'Fruiting Size', icon: SPEC_ICONS.size, html: parts.join('') });
        }

        const trophicVals = Array.isArray(tg['Trophic Role']) ? uniqSorted(tg['Trophic Role']) : [];
        const substrateVals = Array.isArray(tg['Substrate']) ? uniqSorted(tg['Substrate']) : [];
        const hostTreeVals = Array.isArray(tg['Host Trees']) ? uniqSorted(tg['Host Trees']) : [];
        const seasonVals = Array.isArray(tg['Fruiting Season']) ? uniqSorted(tg['Fruiting Season']) : [];
        const habitVals = Array.isArray(tg['Growth Habit']) ? uniqSorted(tg['Growth Habit']) : [];
        const rangeVals = Array.isArray(tg['Distribution Regions']) ? uniqSorted(tg['Distribution Regions']) : [];
        const seasonSet = new Set(seasonVals.map((s) => s.toLowerCase()));
        const habitSet = new Set(habitVals.map((s) => s.toLowerCase()));
        const substrateChips = substrateVals.length
          ? substrateVals
          : dedupeNearHabitat(habChips.filter((h) => !seasonSet.has(h.toLowerCase()) && !habitSet.has(h.toLowerCase())));

        if (trophicVals.length || substrateChips.length) {
          const parts = [];
          if (trophicVals.length) parts.push(renderSpecSubrow('Trophic Role', renderSpecTokens(trophicVals.slice(0, 3), 'habitat')));
          if (substrateChips.length) parts.push(renderSpecSubrow('Substrate', renderSpecTokens(substrateChips.slice(0, 4), 'habitat', true)));
          summarySpecCards.push({ label: 'Ecology & Substrate', icon: SPEC_ICONS.layers, html: parts.join('') });
        }

        if (seasonVals.length || habitVals.length) {
          const parts = [];
          if (seasonVals.length) parts.push(renderSpecSubrow('Season', renderSpecTokens(seasonVals, 'habitat')));
          if (habitVals.length) parts.push(renderSpecSubrow('Growth Habit', renderSpecTokens(habitVals.slice(0, 3), 'static', true)));
          summarySpecCards.push({ label: 'Season & Habit', icon: SPEC_ICONS.calendar, html: parts.join('') });
        }

        const chemVals = Array.isArray(tg['Chemical Reactions']) ? uniqSorted(tg['Chemical Reactions']) : [];
        const otVals = Array.isArray(tg['Odor & Taste']) ? uniqSorted(tg['Odor & Taste']).filter((x) => !/^Mild/i.test(x)) : [];
        if (chemVals.length || otVals.length) {
          const parts = [];
          if (otVals.length) parts.push(renderSpecSubrow('Odor & Taste', renderSpecTokens(otVals.slice(0, 3), 'morphology')));
          if (chemVals.length) parts.push(renderSpecSubrow('Reactions', renderSpecTokens(chemVals.slice(0, 3), 'morphology', true)));
          summarySpecCards.push({ label: 'Sensory & Chemistry', icon: SPEC_ICONS.flask, html: parts.join('') });
        }

        const kfVals = Array.isArray(details['Key Features']) ? uniqSorted(details['Key Features']) : [];
        if (kfVals.length) {
          summarySpecCards.push({
            label: 'Key Features',
            icon: SPEC_ICONS.star,
            html: renderSpecTokens(kfVals, 'morphology'),
          });
        }

        // 2. Build Plant-Profile Anatomy Cards (Prose + Nested Sub-Tag Rows inside each card!)
        const idRows = [];
        const capSubRows = subCardToRows(sub.Cap, 'morphology', {
          Shape: 'Cap',
          Surface: 'Cap',
          Margin: 'Cap',
          Colour: 'Colour & Pigmentation',
          Size: 'Fruiting Size',
        });
        const hymProse = [details.Gills, details.Pores].filter(Boolean).join('\n');
        const hymSubRows = subCardToRows(sub.Hymenium, 'morphology', {
          'Underside Type': 'Gills & Underside',
          Attachment: 'Gills & Underside',
          'Spacing / Pore Size': 'Gills & Underside',
          'Edge & Structure': 'Gills & Underside',
          'Underside Colour': 'Gills & Underside',
        });
        const stemProse = [details.Stem, details.Veil ? 'Veil: ' + details.Veil : ''].filter(Boolean).join('\n');
        const stemSubRows = subCardToRows(sub['Stem & Veil'], 'morphology', {
          Position: 'Stem & Veil',
          'Shape & Base': 'Stem & Veil',
          Interior: 'Stem & Veil',
          Surface: 'Stem & Veil',
          'Stem Colour': 'Stem & Veil',
          'Veil & Ring': 'Stem & Veil',
          Dimensions: 'Fruiting Size',
        });
        const fleshSubRows = subCardToRows(sub.Flesh, 'morphology', {
          Texture: 'Flesh & Bruising',
          'Flesh Colour': 'Flesh & Bruising',
          'Bruising & Latex': 'Flesh & Bruising',
        });
        const sensProse = [
          details.Odor ? 'Odor: ' + details.Odor : '',
          details.Taste ? 'Taste: ' + details.Taste : '',
        ]
          .filter(Boolean)
          .join(' · ');
        const sensSubRows = subCardToRows(sub['Sensory & Chem'], 'morphology', {
          Odor: 'Odor & Taste',
          Taste: 'Odor & Taste',
          'Chemical Reagents': 'Chemical Reactions',
        });
        const microProseParts = [];
        if (details['Spore Deposit']) microProseParts.push('Spore Deposit: ' + details['Spore Deposit']);
        if (details.Microscopic && details.Microscopic.length <= 380) microProseParts.push(details.Microscopic);
        const microSubRows = subCardToRows(sub.Microscopic, 'morphology', {
          'Spore Print': 'Spore Print',
          'Spore Size': 'Fruiting Size',
          'Spore Shape': 'Microscopic',
          'Spore Surface & Wall': 'Microscopic',
          "Amyloidity (Melzer's)": 'Chemical Reactions',
          'Basidia & Asci': 'Microscopic',
          Cystidia: 'Microscopic',
          'Hyphae & Cuticle': 'Microscopic',
        });

        // Dedupe & route any genuinely extra standard Trait Group tags (legacy or curator-added)
        // directly into their parent anatomy card, keeping Curator Trait Sections exclusively for custom sections!
        const SUB_TAG_STOP = new Set([
          'stem', 'flesh', 'spore', 'spores', 'odor', 'taste', 'base', 'margin', 'pore', 'pores',
          'gill', 'gills', 'edge', 'shaped', 'like', 'pale', 'dark', 'light', 'with', 'and', 'the',
          'for', 'from', 'very', 'more', 'less', 'ring', 'veil', 'tube', 'tubes', 'color', 'colour', 'colored',
        ]);
        const coreSubTokens = (s) => {
          const out = [];
          const words = String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/);
          for (const w of words) {
            if (!w || SUB_TAG_STOP.has(w)) continue;
            if (w.length >= 4 || w === 'red' || w === 'tan' || w === 'dry' || w === 'wet' || w === 'koh' || w === 'nh4' || w === 'fe') {
              out.push(w);
              if (w.length >= 6) out.push(w.slice(0, 5));
            }
          }
          return out;
        };
        const normSubTag = (s) =>
          String(s || '')
            .toLowerCase()
            .replace(/\b(?:stem|flesh|spores?|odor|taste|base|margin|pores?|gills?|edge|shaped|like)\b/g, '')
            .replace(/[^a-z0-9]+/g, '');
        const renderedSubNorm = new Set(Array.from(renderedSubTags).map(normSubTag));
        const renderedCoreTokens = new Set();
        for (const rt of renderedSubTags) {
          for (const tok of coreSubTokens(rt)) renderedCoreTokens.add(tok);
        }
        const isCoveredByRendered = (v) => {
          const lv = String(v || '').toLowerCase();
          if (renderedSubTags.has(lv)) return true;
          const nv = normSubTag(v);
          if (nv && renderedSubNorm.has(nv)) return true;
          const vtoks = coreSubTokens(v);
          if (vtoks.some((tok) => renderedCoreTokens.has(tok))) return true;
          if (lv.includes('red / orange') && (renderedCoreTokens.has('pink') || renderedCoreTokens.has('red') || renderedCoreTokens.has('orang') || renderedCoreTokens.has('reddi'))) {
            return true;
          }
          return false;
        };
        const routeExtraStdGroup = (targetArr, tgKey, subRowLabel) => {
          const raw = tg[tgKey];
          if (!Array.isArray(raw) || !raw.length) return;
          const extras = uniqSorted(raw).filter((v) => !isCoveredByRendered(v));
          if (!extras.length) return;
          extras.forEach((v) => {
            renderedSubTags.add(v.toLowerCase());
            for (const tok of coreSubTokens(v)) renderedCoreTokens.add(tok);
          });
          targetArr.push({
            key: subRowLabel,
            ctagGroup: tgKey,
            pills: extras.map((v) => ({ label: capChip(v), kind: 'morphology', val: v })),
          });
        };

        routeExtraStdGroup(capSubRows, 'Cap', 'Additional Cap Traits');
        routeExtraStdGroup(hymSubRows, 'Gills & Underside', 'Additional Underside');
        routeExtraStdGroup(hymSubRows, 'Pores, Tubes & Spines', 'Pores, Tubes & Spines');
        routeExtraStdGroup(stemSubRows, 'Stem & Veil', 'Additional Stem & Veil');
        routeExtraStdGroup(fleshSubRows, 'Flesh & Bruising', 'Additional Flesh');
        routeExtraStdGroup(sensSubRows, 'Odor & Taste', 'Additional Sensory');
        routeExtraStdGroup(sensSubRows, 'Chemical Reactions', 'Additional Chemistry');
        routeExtraStdGroup(microSubRows, 'Spore Print', 'Spore Print');
        routeExtraStdGroup(microSubRows, 'Microscopic', 'Additional Microscopic');

        if (details.Cap || capSubRows.length) {
          idRows.push({ label: 'Cap & Fruitbody', prose: details.Cap || '', subRows: capSubRows.length ? capSubRows : undefined });
        }
        if (hymProse || hymSubRows.length) {
          idRows.push({ label: 'Gills, Pores & Underside', prose: hymProse, subRows: hymSubRows.length ? hymSubRows : undefined });
        }
        if (stemProse || stemSubRows.length) {
          idRows.push({ label: 'Stem & Veil', prose: stemProse, subRows: stemSubRows.length ? stemSubRows : undefined });
        }
        if (details.Flesh || fleshSubRows.length) {
          idRows.push({ label: 'Flesh, Latex & Bruising', prose: details.Flesh || '', subRows: fleshSubRows.length ? fleshSubRows : undefined });
        }
        if (sensProse || sensSubRows.length) {
          idRows.push({ label: 'Odor, Taste & Chemistry', prose: sensProse, subRows: sensSubRows.length ? sensSubRows : undefined });
        }
        if (microProseParts.length || microSubRows.length) {
          idRows.push({
            label: 'Spores & Microscopic Anatomy',
            prose: microProseParts.join('\n'),
            subRows: microSubRows.length ? microSubRows : undefined,
          });
        }

        // Render ALL custom Curator/Admin sections (e.g. "Fruit Bodies") under their own heading!
        const FUNGI_STD_TG = new Set([
          'Fruiting Form',
          'Fruiting Size',
          'Colour & Pigmentation',
          'Fruitbody & Surface',
          'Cap',
          'Gills & Underside',
          'Pores, Tubes & Spines',
          'Stem & Veil',
          'Flesh & Bruising',
          'Chemical Reactions',
          'Odor & Taste',
          'Spore Print',
          'Microscopic',
          'Trophic Role',
          'Ecological Guild',
          'BC Ecozones',
          'Substrate',
          'Substrate & Ecology',
          'Habitat & Substrate',
          'Host Trees',
          'Growth Habit',
          'Fruiting Season',
          'Distribution Regions',
          'Edibility Notes',
        ]);
        const customSubRows = [];
        for (const [customKey, customVals] of Object.entries(tg)) {
          if (!Array.isArray(customVals) || FUNGI_STD_TG.has(customKey)) continue;
          const vals = uniqSorted(customVals);
          if (!vals.length) continue;
          customSubRows.push({
            key: customKey,
            ctagGroup: customKey,
            pills: vals.map((v) => ({ label: capChip(v), kind: 'morphology', val: v })),
          });
        }
        // Fallback if Sub Traits absent for any reason
        if (!idRows.length) {
          const fallbackRows = [];
          for (const gKey of ['Fruiting Form', 'Colour & Pigmentation', 'Cap', 'Gills & Underside', 'Stem & Veil', 'Flesh & Bruising', 'Chemical Reactions', 'Odor & Taste', 'Spore Print', 'Microscopic']) {
            const vals = Array.isArray(tg[gKey]) ? uniqSorted(tg[gKey]) : [];
            if (vals.length) {
              fallbackRows.push({
                key: gKey,
                ctagGroup: gKey,
                pills: vals.map((v) => ({ label: capChip(v), kind: gKey === 'Fruiting Form' ? 'speciesGroup' : 'morphology', val: v })),
              });
            }
          }
          if (fallbackRows.length) idRows.push({ label: 'Field Traits', subRows: fallbackRows });
        }
        if (customSubRows.length) {
          idRows.push({ label: 'Curator Trait Sections', subRows: customSubRows });
        }

        // 3. Ecology, Substrate & Season Section (Prose + Sub-Tag Rows!)
        const ecoRows = [];
        const ecoSubRows = [];
        if (trophicVals.length) ecoSubRows.push({ key: 'Trophic Role', ctagGroup: 'Trophic Role', pills: trophicVals.map((v) => ({ label: capChip(v), kind: 'habitat', val: v })) });
        const guildVals = Array.isArray(tg['Ecological Guild']) ? uniqSorted(tg['Ecological Guild']) : [];
        if (guildVals.length) ecoSubRows.push({ key: 'Ecological Guild', ctagGroup: 'Ecological Guild', pills: guildVals.map((v) => ({ label: capChip(v), kind: 'habitat', val: v })) });
        if (substrateChips.length) ecoSubRows.push({ key: 'Substrate', ctagGroup: 'Substrate', pills: substrateChips.map((v) => ({ label: capChip(v), kind: 'habitat', val: v })) });
        const elevVals = sub['Ecology Zone'] && Array.isArray(sub['Ecology Zone']['Elevation & Habitat Zone']) ? sub['Ecology Zone']['Elevation & Habitat Zone'] : [];
        if (elevVals.length) ecoSubRows.push({ key: 'Elevation & Zone', ctagGroup: 'Substrate', pills: elevVals.map((v) => ({ label: capChip(v), kind: 'habitat', val: v })) });
        const ecozoneVals = Array.isArray(tg['BC Ecozones']) ? uniqSorted(tg['BC Ecozones']) : [];
        if (ecozoneVals.length) ecoSubRows.push({ key: 'BC Ecozones', ctagGroup: 'BC Ecozones', pills: ecozoneVals.map((v) => ({ label: capChip(v), static: true })) });
        if (hostTreeVals.length) ecoSubRows.push({ key: 'Host & Associate Trees', ctagGroup: 'Host Trees', pills: hostTreeVals.map((v) => ({ label: capChip(v), kind: 'query', val: v })) });
        if (seasonVals.length) ecoSubRows.push({ key: 'Fruiting Season', ctagGroup: 'Fruiting Season', pills: seasonVals.map((v) => ({ label: capChip(v), kind: 'habitat', val: v })) });
        if (habitVals.length) ecoSubRows.push({ key: 'Growth Habit', ctagGroup: 'Growth Habit', pills: habitVals.map((v) => ({ label: capChip(v), static: true })) });

        if (details['Habitat / Range'] || ecoSubRows.length) {
          ecoRows.push({
            label: 'Habitat, Substrate & Season',
            prose: details['Habitat / Range'] || '',
            subRows: ecoSubRows.length ? ecoSubRows : undefined,
          });
        }
        const BC_HOST_TREE_SLUGS = {
          'douglas-fir': { name: 'Douglas-Fir', latin: 'Pseudotsuga menziesii', slug: 'pseudotsuga-menziesii' },
          'western hemlock': { name: 'Western Hemlock', latin: 'Tsuga heterophylla', slug: 'tsuga-heterophylla' },
          'western redcedar': { name: 'Western Redcedar', latin: 'Thuja plicata', slug: 'thuja-plicata' },
          'sitka spruce': { name: 'Sitka Spruce', latin: 'Picea sitchensis', slug: 'picea-sitchensis' },
          'red alder': { name: 'Red Alder', latin: 'Alnus rubra', slug: 'alnus-rubra' },
          alder: { name: 'Red Alder', latin: 'Alnus rubra', slug: 'alnus-rubra' },
          'bigleaf maple': { name: 'Bigleaf Maple', latin: 'Acer macrophyllum', slug: 'acer-macrophyllum' },
          'garry oak': { name: 'Garry Oak', latin: 'Quercus garryana', slug: 'quercus-garryana' },
          oak: { name: 'Garry Oak', latin: 'Quercus garryana', slug: 'quercus-garryana' },
          arbutus: { name: 'Arbutus', latin: 'Arbutus menziesii', slug: 'arbutus-menziesii' },
          'shore pine': { name: 'Shore Pine', latin: 'Pinus contorta', slug: 'pinus-contorta' },
          'lodgepole pine': { name: 'Lodgepole Pine', latin: 'Pinus contorta', slug: 'pinus-contorta' },
          'ponderosa pine': { name: 'Ponderosa Pine', latin: 'Pinus ponderosa', slug: 'pinus-ponderosa' },
          'grand fir': { name: 'Grand Fir', latin: 'Abies grandis', slug: 'abies-grandis' },
          'subalpine fir': { name: 'Subalpine Fir', latin: 'Abies lasiocarpa', slug: 'abies-lasiocarpa' },
          'paper birch': { name: 'Paper Birch', latin: 'Betula papyrifera', slug: 'betula-papyrifera' },
          birch: { name: 'Paper Birch', latin: 'Betula papyrifera', slug: 'betula-papyrifera' },
          'trembling aspen': { name: 'Trembling Aspen', latin: 'Populus tremuloides', slug: 'populus-tremuloides' },
          'cottonwood & poplar': { name: 'Black Cottonwood', latin: 'Populus trichocarpa', slug: 'populus-trichocarpa' },
        };
        const mergedAssocLinks = dedupeLinks([
          ...associatedLinks,
          ...hostTreeVals.map((ht) => BC_HOST_TREE_SLUGS[String(ht || '').toLowerCase()]).filter(Boolean),
        ]);
        if (mergedAssocLinks.length) {
          ecoRows.push({
            label: 'Associated Plants & Host Trees',
            plantLinks: mergedAssocLinks,
            totalCount: mergedAssocLinks.length,
          });
        }

        // 4. Edibility, Lookalikes & Taxonomy Section
        const statusRows = [];
        if (details.Edibility || edibSummaryItems.length) {
          statusRows.push({
            label: 'Edibility & Safety',
            prose: details.Edibility || '',
            pills: edibSummaryItems.length ? edibSummaryItems.map((x) => ({ label: x.label, static: true })) : undefined,
          });
        }
        const lookalikes = Array.isArray(details['Lookalike Species']) ? uniqSorted(details['Lookalike Species']) : [];
        if (details['Similar Species'] || lookalikes.length) {
          statusRows.push({
            label: 'Lookalikes & Similar Species',
            prose: details['Similar Species'] || '',
            subRows: lookalikes.length
              ? [{ key: 'Compare With', ctagGroup: 'Lookalikes', pills: lookalikes.map((v) => ({ label: v, kind: 'taxonLookup', val: v })) }]
              : undefined,
          });
        }
        const taxSubRows = [];
        if (t.family) taxSubRows.push({ key: 'Family', pills: [{ label: t.family, kind: 'family', val: t.family }] });
        if (isSpeciesComplex(t.scientific_name)) {
          taxSubRows.push({ key: 'Taxonomic Rank', pills: [{ label: /\bcomplex$/i.test(t.scientific_name) ? 'Species Complex' : 'Species Group', static: true }] });
        }
        if (t.origin_status && t.origin_status.toLowerCase() !== 'unlisted') {
          taxSubRows.push({ key: 'Origin', pills: [{ label: formatOriginLabel(t.origin_status), kind: 'origin', val: t.origin_status }] });
        }
        if (rangeVals.length) {
          taxSubRows.push({ key: 'Documented Range', ctagGroup: 'Distribution Regions', pills: rangeVals.map((v) => ({ label: v, static: true })) });
        }
        if (taxSubRows.length) {
          statusRows.push({ label: 'Taxonomy & Distribution', subRows: taxSubRows });
        }

        faunaCategoryGroups = [
          idRows.length ? { id: 'feFungiSecId', shortTitle: 'Identification', title: 'Identification & Morphology', rows: idRows } : null,
          ecoRows.length ? { id: 'feFungiSecEco', shortTitle: 'Ecology & Season', title: 'Ecology, Substrate & Season', rows: ecoRows } : null,
          statusRows.length ? { id: 'feFungiSecStatus', shortTitle: 'Safety & Lookalikes', title: 'Edibility, Lookalikes & Taxonomy', rows: statusRows } : null,
        ].filter(Boolean);

        // Only collapse long Microscopic (> 380 chars) and Taxonomic Section — everything else is already cleanly displayed inside its anatomy card!
        if (details.Microscopic && details.Microscopic.length > 380) {
          collapsedSections.push({ key: 'Full Microscopic Notes', val: details.Microscopic });
        }
        if (details['Taxonomic Section']) {
          collapsedSections.push({ key: 'Taxonomic Section', val: details['Taxonomic Section'] });
        }
      } else {
        // Plant-Profile Parity for Algae, Bryophytes, and Slime Molds (2-column Spec Cards + Prose & Nested Sub-Tag Cards!)
        const leadText = String(
          details['Species Description'] ||
            details.Introduction ||
            details['Field Summary'] ||
            details['Family Description'] ||
            t.summary ||
            '',
        ).trim();
        if (leadText) {
          narrativeSections.push({ key: 'Overview & Field Description', val: leadText });
        }

        const tg = details['Trait Groups'] && typeof details['Trait Groups'] === 'object' ? details['Trait Groups'] : {};
        const sub = details['Sub Traits'] && typeof details['Sub Traits'] === 'object' ? details['Sub Traits'] : {};

        // 1. Top 2-column Visual Summary Spec Cards
        const formKey = t.taxon_group === 'algae' ? 'Algal Group' : t.taxon_group === 'bryophytes' ? 'Bryophyte Form' : 'Slime Mold Group';
        const formVals = Array.isArray(tg[formKey]) ? tg[formKey] : t.species_group ? [t.species_group] : [];
        if (formVals.length) {
          summarySpecCards.push({ label: formKey, icon: SPEC_ICONS.form, html: renderSpecTokens(formVals, 'speciesGroup') });
        }
        const structKey = t.taxon_group === 'algae' ? 'Thallus & Form' : t.taxon_group === 'bryophytes' ? 'Growth Form' : 'Fruiting Structure';
        if (Array.isArray(tg[structKey]) && tg[structKey].length) {
          summarySpecCards.push({ label: structKey, icon: SPEC_ICONS.size, html: renderSpecTokens(tg[structKey].slice(0, 5), 'morphology') });
        }
        if (Array.isArray(tg['Tidal Zone & Depth']) && tg['Tidal Zone & Depth'].length) {
          summarySpecCards.push({ label: 'Tidal Zone & Depth', icon: SPEC_ICONS.water, html: renderSpecTokens(tg['Tidal Zone & Depth'].slice(0, 5), 'habitat') });
        }
        if (Array.isArray(tg['Leaf & Shoot Traits']) && tg['Leaf & Shoot Traits'].length) {
          summarySpecCards.push({ label: 'Leaf & Shoot Traits', icon: SPEC_ICONS.spore, html: renderSpecTokens(tg['Leaf & Shoot Traits'].slice(0, 5), 'morphology') });
        }
        const subEcoKey = tg['Substrate & Ecology'] ? 'Substrate & Ecology' : 'Substrate & Microhabitat';
        if (Array.isArray(tg[subEcoKey]) && tg[subEcoKey].length) {
          summarySpecCards.push({ label: subEcoKey, icon: SPEC_ICONS.layers, html: renderSpecTokens(tg[subEcoKey].slice(0, 5), 'habitat') });
        }
        if (Array.isArray(tg['Colour & Pigmentation']) && tg['Colour & Pigmentation'].length) {
          const parts = [renderSpecTokens(tg['Colour & Pigmentation'].slice(0, 4), 'morphology')];
          if (Array.isArray(tg.Seasonality) && tg.Seasonality.length) {
            parts.push(renderSpecSubrow('Seasonality', renderSpecTokens(tg.Seasonality.slice(0, 3), 'habitat', true)));
          }
          summarySpecCards.push({ label: 'Colour & Cycle', icon: SPEC_ICONS.calendar, html: parts.join('') });
        }
        const kfVals = Array.isArray(details['Key Features']) ? uniqSorted(details['Key Features']) : [];
        if (kfVals.length) {
          summarySpecCards.push({ label: 'Key Features', icon: SPEC_ICONS.star, html: renderSpecTokens(kfVals, 'morphology') });
        }

        // 2. Anatomy & Sub-Tag Cards
        const subObjToRows = (obj, kind, ctagGroupDefault) => {
          if (!obj || typeof obj !== 'object') return [];
          const out = [];
          for (const [k, v] of Object.entries(obj)) {
            if (!Array.isArray(v) || !v.length) continue;
            const isStatic = /size|depth range/i.test(k);
            out.push({
              key: k,
              ctagGroup: ctagGroupDefault || k,
              pills: uniqSorted(v).map((x) => (isStatic ? { label: x, static: true } : { label: capChip(x), kind, val: x })),
            });
          }
          return out;
        };

        const idRows = [];
        if (t.taxon_group === 'algae') {
          const thRows = subObjToRows(sub.Thallus, 'morphology', 'Thallus & Form');
          if (thRows.length || details['Family Description']) {
            idRows.push({
              label: 'Thallus & Structure',
              prose: details['Species Description'] && details['Family Description'] && details['Family Description'] !== leadText ? details['Family Description'] : '',
              subRows: thRows.length ? thRows : undefined,
            });
          }
          const reproRows = subObjToRows(sub['Reproduction & Anatomy'], 'morphology', 'Reproduction');
          if (reproRows.length || details.Reproduction) {
            idRows.push({
              label: 'Reproduction & Cellular Anatomy',
              prose: details.Reproduction || '',
              subRows: reproRows.length ? reproRows : undefined,
            });
          }
          const useRows = subObjToRows(sub['Human Use'], 'morphology', 'Human Use');
          if (useRows.length) idRows.push({ label: 'Human Use & Harvest', subRows: useRows });
        } else if (t.taxon_group === 'bryophytes') {
          const gamRows = subObjToRows(sub.Gametophyte, 'morphology', 'Growth Form');
          if (gamRows.length || details.Habit) {
            idRows.push({ label: 'Gametophyte & Shoots', prose: details.Habit || '', subRows: gamRows.length ? gamRows : undefined });
          }
          const lfRows = subObjToRows(sub['Leaves & Cells'], 'morphology', 'Leaf & Shoot Traits');
          if (lfRows.length || details.Reproduction || details['Distinguishing Characteristics']) {
            idRows.push({
              label: 'Leaves, Cells & Reproduction',
              prose: [details['Distinguishing Characteristics'], details.Reproduction].filter(Boolean).join('\n'),
              subRows: lfRows.length ? lfRows : undefined,
            });
          }
        } else {
          const smRows = subObjToRows(sub.Structure, 'morphology', 'Fruiting Structure');
          if (smRows.length) idRows.push({ label: 'Fruiting Structure', subRows: smRows });
        }

        // Custom Curator sections for Algae/Bryophytes/Slime Molds
        const OTHER_STD_TG = new Set([
          'Algal Group', 'Bryophyte Form', 'Slime Mold Group', 'Thallus & Form', 'Reproduction', 'Growth Form',
          'Fruiting Structure', 'Leaf & Shoot Traits', 'Colour & Pigmentation', 'Human Use',
          'Tidal Zone & Depth', 'Substrate & Ecology', 'Substrate & Microhabitat', 'Seasonality', 'Distribution Regions',
        ]);
        const customOtherRows = [];
        for (const [ck, cv] of Object.entries(tg)) {
          if (OTHER_STD_TG.has(ck) || !Array.isArray(cv) || !cv.length) continue;
          customOtherRows.push({ key: ck, ctagGroup: ck, pills: uniqSorted(cv).map((v) => ({ label: capChip(v), kind: 'morphology', val: v })) });
        }
        if (customOtherRows.length) idRows.push({ label: 'Curator Trait Sections', subRows: customOtherRows });

        const ecoRows = [];
        const ecoSubRows =
          t.taxon_group === 'algae'
            ? subObjToRows(sub['Marine Ecology'], 'habitat', 'Substrate & Ecology')
            : t.taxon_group === 'bryophytes'
              ? subObjToRows(sub.Microhabitat, 'habitat', 'Substrate & Microhabitat')
              : subObjToRows(sub.Ecology, 'habitat', 'Substrate & Ecology');
        const ecoProse = [details['Habitat / Range'] || details.Habitat || '', details.Bathymetry ? 'Bathymetry: ' + details.Bathymetry : ''].filter(Boolean).join('\n');
        if (ecoProse || ecoSubRows.length) {
          ecoRows.push({ label: 'Habitat, Zone & Substrate', prose: ecoProse, subRows: ecoSubRows.length ? ecoSubRows : undefined });
        }
        if (associatedLinks.length) {
          ecoRows.push({ label: 'Associated Plants', plantLinks: associatedLinks, totalCount: associatedLinks.length });
        }

        const statusRows = [];
        if (details['Similar Species']) {
          const simStr = String(details['Similar Species']).trim();
          const simBinomials = uniqSorted(
            (simStr.match(/\b[A-Z][a-z]{2,}\s+[a-z]{3,}\b/g) || []).filter(
              (b) => b.toLowerCase() !== String(t.scientific_name || '').toLowerCase(),
            ),
          ).slice(0, 8);
          statusRows.push({
            label: 'Similar Species',
            prose: simStr,
            subRows: simBinomials.length
              ? [{ key: 'Compare With', ctagGroup: 'Lookalikes', pills: simBinomials.map((v) => ({ label: v, kind: 'taxonLookup', val: v })) }]
              : undefined,
          });
        }
        const taxSub = [];
        if (t.family) taxSub.push({ key: 'Family', pills: [{ label: t.family, kind: 'family', val: t.family }] });
        if (t.origin_status && t.origin_status.toLowerCase() !== 'unlisted') {
          taxSub.push({ key: 'Origin', pills: [{ label: formatOriginLabel(t.origin_status), kind: 'origin', val: t.origin_status }] });
        }
        if (t.bc_list && t.bc_list.toLowerCase() !== 'unlisted') {
          taxSub.push({ key: 'BC Conservation List', pills: [{ label: t.bc_list, kind: 'bcList', val: t.bc_list }] });
        }
        const distVals = Array.isArray(tg['Distribution Regions']) ? uniqSorted(tg['Distribution Regions']) : [];
        if (distVals.length) {
          taxSub.push({ key: 'Documented Range', ctagGroup: 'Distribution Regions', pills: distVals.map((v) => ({ label: v, static: true })) });
        }
        if (taxSub.length || details['World Distribution']) {
          statusRows.push({
            label: 'Taxonomy & Distribution',
            prose: details['World Distribution'] || '',
            subRows: taxSub.length ? taxSub : undefined,
          });
        }

        faunaCategoryGroups = [
          idRows.length ? { id: 'feTaxaSecId', shortTitle: 'Identification', title: 'Identification & Morphology', rows: idRows } : null,
          ecoRows.length ? { id: 'feTaxaSecEco', shortTitle: 'Ecology & Habitat', title: 'Ecology & Habitat', rows: ecoRows } : null,
          statusRows.length ? { id: 'feTaxaSecStatus', shortTitle: 'Taxonomy & Range', title: 'Taxonomy & Distribution', rows: statusRows } : null,
        ].filter(Boolean);

        if (details.Subtaxa) collapsedSections.push({ key: 'Subtaxa', val: details.Subtaxa });
        if (details['Atlas URL']) collapsedSections.push({ key: 'E-Flora BC Atlas', val: details['Atlas URL'] });
      }

      const modalCalendarHtml = isFungi
        ? renderMonthCalendarHtml('Fruiting Calendar', details['Fruiting Months'], true)
        : isFauna
          ? renderMonthCalendarHtml('Flight & Activity Calendar', details['Active Months'], false)
          : (() => {
              const sArr = (details['Trait Groups'] && details['Trait Groups'].Seasonality) || [];
              const mMap = { Spring: [3, 4, 5], Summer: [6, 7, 8], Fall: [9, 10, 11], Winter: [12, 1, 2], Perennial: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };
              const ms = [];
              for (const s of sArr) if (mMap[s]) ms.push(...mMap[s]);
              return ms.length ? renderMonthCalendarHtml('Seasonal Presence', ms, false) : '';
            })();

      const isComparePinned = state.compareBase && state.compareBase.id === t.id;
      const compareBtnLabel = state.compareBase
        ? isComparePinned
          ? 'Pinned for Compare ✓'
          : `Compare vs ${state.compareBase.title.slice(0, 22)}`
        : 'Compare';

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
              isSpeciesComplex(t.scientific_name)
                ? `<p class="fe-taxa-modal-syn" style="opacity:0.82;font-size:var(--fe-text-xs,0.75rem);"><em>Species Group:</em> bundles closely related lookalike species that typically require DNA or microscopy to separate.</p>`
                : ''
            }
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
        <div class="fe-profile-actions-bar">
          <button type="button" class="fe-taxa-action-btn" id="feTaxaPrintBtn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
            <span>Print</span>
          </button>
          <button type="button" class="fe-taxa-action-btn" id="feTaxaCopyLinkBtn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            <span>Copy Link</span>
          </button>
          <button type="button" class="fe-taxa-action-btn" id="feTaxaCompareBtn" aria-pressed="${isComparePinned ? 'true' : 'false'}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
            <span>${esc(compareBtnLabel)}</span>
          </button>
        </div>
        ${
          faunaCategoryGroups.length
            ? `<nav class="fe-jump-nav" aria-label="Jump to profile sections">
                <span class="fe-jump-label">Jump to:</span>
                ${narrativeSections.length ? `<a href="#feFaunaSecOverview" class="fe-jump-pill">Overview</a>` : ''}
                ${faunaCategoryGroups
                  .map(
                    (grp) =>
                      `<a href="#${esc(grp.id)}" class="fe-jump-pill">${esc(grp.shortTitle)}</a>`,
                  )
                  .join('')}
                <a href="#feTaxaRelatedSec" class="fe-jump-pill">Related</a>
                ${collapsedSections.length ? `<a href="#feFaunaSecNotes" class="fe-jump-pill">Reference Notes</a>` : ''}
                ${t.citation ? `<a href="#feFaunaSecSources" class="fe-jump-pill">Sources</a>` : ''}
              </nav>`
            : ''
        }
        ${
          summarySpecCards.length
            ? `<section class="fe-specs-grid" aria-label="Quick field summary">
                ${summarySpecCards
                  .map(
                    (sc) => `
                    <div class="fe-spec-item">
                      <span class="fe-spec-head">${sc.icon}<span>${esc(sc.label)}</span></span>
                      ${sc.html}
                    </div>`,
                  )
                  .join('')}
              </section>`
            : quickSpecs.length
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
        ${modalCalendarHtml}
        ${
          faunaCategoryGroups.length
            ? `${
                narrativeSections.length
                  ? `<div id="feFaunaSecOverview">
                      ${narrativeSections
                        .map(
                          (s) => `
                          <section class="fe-profile-section">
                            <div class="fe-sec-head"><h3>${esc(s.key)}</h3></div>
                            <p data-wcpp-autolink="all" style="margin:8px 0 0;line-height:1.65;">${linkifyUrls(formatSummary(s.val)).replace(/\n+/g, '<br>')}</p>
                          </section>`,
                        )
                        .join('')}
                    </div>`
                  : ''
              }
              ${
                isFungi && Array.isArray(details['Diagnostic Features']) && details['Diagnostic Features'].length
                  ? `<section class="fe-profile-section">
                      <div class="fe-sec-head"><h3>Diagnostic Features</h3></div>
                      <ul style="margin:8px 0 0;padding-left:20px;line-height:1.6;">
                        ${details['Diagnostic Features']
                          .map((feat) => `<li style="margin-bottom:4px;">${esc(feat)}</li>`)
                          .join('')}
                      </ul>
                    </section>`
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
                          const proseHtml = row.prose
                            ? `<p class="fe-structured-prose" data-wcpp-autolink="all">${linkifyUrls(formatSummary(row.prose)).replace(/\n+/g, '<br>')}</p>`
                            : '';
                          let extraHtml = '';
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
                            extraHtml = `<div class="fe-pill-list">${linksHtml}${toggleBtn}${browseAllLink}</div>${noteHtml}`;
                          } else if (row.subRows) {
                            extraHtml = `<div class="fe-morph-grid${proseHtml ? '' : ' fe-morph-grid-bare'}">${row.subRows
                              .map(
                                (sr) => `
                                  <div class="fe-morph-row" data-ctag-group="${esc(sr.ctagGroup || sr.key)}">
                                    <span class="fe-morph-key">${esc(sr.key)}</span>
                                    <div class="fe-morph-pills">${sr.pills
                                      .map((p) =>
                                        p.static
                                          ? `<span class="fe-token-pill fe-token-pill--static" style="cursor:default;pointer-events:none;">${esc(p.label)}</span>`
                                          : `<button type="button" class="fe-token-pill" data-filter-kind="${esc(p.kind)}" data-filter-val="${esc(p.val)}" title="Filter ${esc(gMeta.label)} by ${esc(p.label)}">${esc(p.label)}</button>`,
                                      )
                                      .join('')}</div>
                                  </div>`,
                              )
                              .join('')}</div>`;
                          } else if (row.pills) {
                            extraHtml = `<div class="fe-pill-list"${proseHtml ? ' style="margin-top:8px;padding-top:8px;border-top:1px dashed rgba(45,106,79,0.16);"' : ''}>${row.pills
                              .map((p) =>
                                p.static
                                  ? `<span class="fe-token-pill fe-token-pill--static" style="cursor:default;pointer-events:none;">${esc(p.label)}</span>`
                                  : `<button type="button" class="fe-token-pill" data-filter-kind="${esc(p.kind)}" data-filter-val="${esc(p.val)}" title="Filter ${esc(gMeta.label)} by ${esc(p.label)}">${esc(p.label)}</button>`,
                              )
                              .join('')}</div>`;
                          }
                          const ddInner = proseHtml
                            ? `<div class="fe-structured-block">${proseHtml}${extraHtml}</div>`
                            : extraHtml;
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
          <section id="feTaxaRelatedSec" class="fe-profile-section" hidden>
            <div class="fe-sec-head"><h3>Related &amp; Lookalike Species</h3></div>
            <div class="fe-taxa-rel-grid" id="feTaxaRelatedGrid"></div>
          </section>
        </div>
      `;

      const compareBtn = body.querySelector('#feTaxaCompareBtn');
      if (compareBtn) {
        compareBtn.addEventListener('click', () => {
          if (state.compareBase && state.compareBase.id !== t.id) {
            const baseId = state.compareBase.id;
            state.compareBase = null;
            renderCompareTray();
            openCompareModal(baseId, t.id);
          } else if (state.compareBase && state.compareBase.id === t.id) {
            state.compareBase = null;
            renderCompareTray();
            compareBtn.setAttribute('aria-pressed', 'false');
            const sp = compareBtn.querySelector('span');
            if (sp) sp.textContent = 'Compare';
          } else {
            state.compareBase = { id: t.id, title, group: t.taxon_group };
            renderCompareTray();
            compareBtn.setAttribute('aria-pressed', 'true');
            const sp = compareBtn.querySelector('span');
            if (sp) sp.textContent = 'Pinned for Compare ✓';
          }
        });
      }

      // Async load Related & Lookalike Species cards (with 1-click open + Compare button!)
      fetch('/api/taxa/' + encodeURIComponent(t.id) + '/related')
        .then((r) => (r.ok ? r.json() : null))
        .then((relData) => {
          const sec = body.querySelector('#feTaxaRelatedSec');
          const grid = body.querySelector('#feTaxaRelatedGrid');
          if (!sec || !grid || !sec.isConnected || !relData || !Array.isArray(relData.items) || !relData.items.length) return;
          sec.hidden = false;
          grid.innerHTML = relData.items
            .map((item) => {
              const rCommon = titleCaseText(item.common_name);
              const rTitle = rCommon || formatTaxonDisplayName(item.scientific_name);
              return `
                <div class="fe-taxa-rel-card">
                  <div class="fe-taxa-rel-top">
                    <div>
                      <button type="button" class="fe-taxa-rel-title" data-rel-open="${item.id}">${esc(rTitle)}</button>
                      ${rCommon ? `<div class="fe-taxa-rel-sub">${esc(item.scientific_name)}</div>` : ''}
                    </div>
                    <span class="fe-taxa-badge fe-taxa-badge--sage">${esc(item.relation)}</span>
                  </div>
                  <div class="fe-taxa-rel-actions">
                    <span style="font-size:0.75rem;color:#4a6355;">${esc(item.species_group || item.family || '')}</span>
                    <button type="button" class="fe-preset-pill" data-rel-compare="${item.id}" style="padding:3px 9px;font-size:0.75rem;">Compare</button>
                  </div>
                </div>
              `;
            })
            .join('');
          grid.querySelectorAll('[data-rel-open]').forEach((b) => {
            b.addEventListener('click', () => openTaxonModal(Number(b.getAttribute('data-rel-open'))));
          });
          grid.querySelectorAll('[data-rel-compare]').forEach((b) => {
            b.addEventListener('click', () => openCompareModal(t.id, Number(b.getAttribute('data-rel-compare'))));
          });
        })
        .catch(() => {});

      const printBtn = body.querySelector('#feTaxaPrintBtn');
      if (printBtn) {
        printBtn.addEventListener('click', () => window.print());
      }
      const copyLinkBtn = body.querySelector('#feTaxaCopyLinkBtn');
      if (copyLinkBtn) {
        copyLinkBtn.addEventListener('click', async () => {
          const shareUrl = `${window.location.origin}/plants.html?group=${encodeURIComponent(state.activeGroup || t.taxon_group)}&taxon=${encodeURIComponent(t.id)}`;
          try {
            await navigator.clipboard.writeText(shareUrl);
            const sp = copyLinkBtn.querySelector('span');
            if (sp) {
              sp.textContent = 'Copied ✓';
              setTimeout(() => {
                sp.textContent = 'Copy Link';
              }, 2000);
            }
          } catch {
            window.prompt('Copy link:', shareUrl);
          }
        });
      }

      if (window.WCPPEntities && typeof window.WCPPEntities.autolink === 'function') {
        window.WCPPEntities.autolink(body);
      }

      body.querySelectorAll('[data-filter-kind]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const kind = btn.getAttribute('data-filter-kind');
          const val = btn.getAttribute('data-filter-val') || '';
          if (!kind || !val) return;
          if (kind === 'taxonLookup') {
            try {
              const apiGrp = t.taxon_group || (isFaunaGroup(state.activeGroup) ? 'fauna' : state.activeGroup);
              const res = await fetch(`/api/taxa?group=${encodeURIComponent(apiGrp)}&q=${encodeURIComponent(val)}&limit=5`);
              if (res.ok) {
                const data = await res.json();
                const items = Array.isArray(data.items) ? data.items : [];
                const hit =
                  items.find((it) => String(it.scientific_name || '').toLowerCase() === val.toLowerCase()) ||
                  items.find((it) => String(it.scientific_name || '').toLowerCase().includes(val.toLowerCase())) ||
                  items[0];
                if (hit && hit.id && Number(hit.id) !== Number(t.id)) {
                  openTaxonModal(hit.id);
                  return;
                }
              }
            } catch {}
          }
          closeModal();
          const selectMap = {
            family: 'feTaxaFamilySelect',
            speciesGroup: 'feTaxaSpeciesGroupSelect',
            origin: 'feTaxaOriginSelect',
            bcList: 'feTaxaBcListSelect',
            morphology: 'feTaxaMorphologySelect',
            habitat: 'feTaxaHabitatSelect',
            query: 'feTaxaSearchInput',
            taxonLookup: 'feTaxaSearchInput',
          };
          const targetKey = kind === 'taxonLookup' ? 'query' : kind;
          if (targetKey !== 'query' && state.query) {
            state.query = '';
            const si = $('feTaxaSearchInput');
            if (si) si.value = '';
          }
          state[targetKey] = val;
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

      if (isCuratorMode()) {
        initCuratorTagEditor(body, t, details);
      }
    } catch {
      body.innerHTML =
        '<div class="fe-taxa-modal-loading">Could not load full profile. Please close and try again.</div>';
    }
  }

  function ensureCuratorTagStyles() {
    if (document.getElementById('wcppCuratorTagEditorStyles')) return;
    const st = document.createElement('style');
    st.id = 'wcppCuratorTagEditorStyles';
    st.textContent = `
      .wcpp-ctag-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;margin:10px 0 4px;border-radius:10px;background:rgba(45,106,79,0.09);border:1px dashed rgba(45,106,79,0.38);font-size:0.8125rem;color:#1b4332;}
      .wcpp-ctag-status{font-weight:700;color:#2d6a4f;white-space:nowrap;}
      .wcpp-ctag-pill-wrap{position:relative;display:inline-flex;align-items:center;gap:2px;border-radius:999px;}
      .wcpp-ctag-pill-wrap[draggable="true"]{cursor:grab;}
      .wcpp-ctag-pill-wrap.is-dragging{opacity:0.45;}
      .wcpp-ctag-tools{display:inline-flex;align-items:center;gap:2px;margin-left:2px;opacity:0;transition:opacity 0.14s ease;}
      .wcpp-ctag-pill-wrap:hover .wcpp-ctag-tools,.wcpp-ctag-pill-wrap:focus-within .wcpp-ctag-tools{opacity:1;}
      .wcpp-ctag-icon-btn{border:none;background:rgba(27,67,50,0.12);color:#1b4332;border-radius:999px;width:18px;height:18px;font-size:11px;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}
      .wcpp-ctag-icon-btn:hover{background:#2d6a4f;color:#fff;}
      .wcpp-ctag-icon-btn--del:hover{background:#b91c1c;color:#fff;}
      .wcpp-ctag-drop-active{outline:2px dashed #2d6a4f;outline-offset:3px;background:rgba(45,106,79,0.07);border-radius:8px;}
      .wcpp-ctag-add-btn{border:1px dashed rgba(45,106,79,0.45);background:transparent;color:#2d6a4f;border-radius:999px;padding:2px 8px;font-size:0.75rem;font-weight:700;cursor:pointer;}
      .wcpp-ctag-add-btn:hover{background:rgba(45,106,79,0.1);}
      .wcpp-ctag-pop{position:fixed;z-index:100050;background:#fff;border:1px solid rgba(27,67,50,0.22);box-shadow:0 10px 28px rgba(0,0,0,0.18);border-radius:12px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:440px;font-size:0.8125rem;}
      .wcpp-ctag-pop input,.wcpp-ctag-pop select{border:1px solid rgba(27,67,50,0.25);border-radius:8px;padding:4px 8px;font-size:0.8125rem;color:#1b4332;background:#f8faf8;}
      .wcpp-ctag-pop button.wcpp-ctag-save{background:#2d6a4f;color:#fff;border:none;border-radius:8px;padding:5px 10px;font-weight:700;font-size:0.8125rem;cursor:pointer;}
      .wcpp-ctag-pop button.wcpp-ctag-save:hover{background:#1b4332;}
      .wcpp-ctag-pop button.wcpp-ctag-cancel{background:transparent;border:none;color:#64748b;cursor:pointer;font-size:0.8125rem;padding:4px 6px;}
    `;
    document.head.appendChild(st);
  }

  function initCuratorTagEditor(body, taxon, details) {
    if (typeof body._wcppCtagCleanup === 'function') {
      body._wcppCtagCleanup();
      body._wcppCtagCleanup = null;
    }
    ensureCuratorTagStyles();
    const HABITAT_SECTIONS = new Set([
      'Substrate & Ecology',
      'Habitat & Substrate',
      'Substrate',
      'Substrate & Microhabitat',
      'Habitat & Microhabitat',
      'Tidal Zone & Depth',
      'Trophic Role',
      'Ecological Guild',
      'BC Ecozones',
      'Diet & Trophic Role',
      'Behaviour & Ecology',
      'Host Trees',
      'Fruiting Season',
      'Seasonality',
      'Growth Habit',
      'Distribution Regions',
    ]);
    const NON_MORPH_SECTIONS = new Set([
      ...HABITAT_SECTIONS,
      'Fruiting Form',
      'Fruiting Size',
      'Algal Group',
      'Bryophyte Form',
      'Slime Mold Group',
      'Size & Measurements',
      'Edibility Notes',
    ]);
    const GROUP_SECTIONS = {
      fungi: [
        'Colour & Pigmentation',
        'Fruitbody & Surface',
        'Cap',
        'Gills & Underside',
        'Pores, Tubes & Spines',
        'Stem & Veil',
        'Flesh & Bruising',
        'Chemical Reactions',
        'Odor & Taste',
        'Spore Print',
        'Microscopic',
        'Trophic Role',
        'Substrate',
        'Host Trees',
        'Fruiting Season',
        'Growth Habit',
        'Distribution Regions',
        'Edibility Notes',
      ],
      algae: [
        'Thallus & Form',
        'Reproduction',
        'Colour & Pigmentation',
        'Tidal Zone & Depth',
        'Substrate & Ecology',
        'Seasonality',
        'Human Use',
        'Distribution Regions',
      ],
      bryophytes: [
        'Growth Form',
        'Leaf & Shoot Traits',
        'Colour & Pigmentation',
        'Substrate & Microhabitat',
        'Distribution Regions',
      ],
      slime_molds: [
        'Fruiting Structure',
        'Colour & Pigmentation',
        'Substrate & Ecology',
      ],
      fauna: [
        'Colour & Markings',
        'Anatomy & Appendages',
        'Active Season & Flight',
        'Habitat & Microhabitat',
        'Ecological Guild',
        'BC Ecozones',
        'Diet & Trophic Role',
        'Behaviour & Ecology',
        'Distribution Regions',
      ],
    };
    const DEFAULT_SECTIONS = GROUP_SECTIONS[taxon.taxon_group] || GROUP_SECTIONS.fungi;

    // Build mutable working copy of sections -> tags
    const tg = details['Trait Groups'] && typeof details['Trait Groups'] === 'object'
      ? JSON.parse(JSON.stringify(details['Trait Groups']))
      : {};
    const sectionMap = {};
    for (const [k, v] of Object.entries(tg)) {
      if (Array.isArray(v) && v.length) sectionMap[k] = [...v];
    }

    // Also include Substrate & Ecology from habitat_tags
    const seasonSet = new Set((sectionMap['Fruiting Season'] || []).map((s) => s.toLowerCase()));
    const habitSet = new Set((sectionMap['Growth Habit'] || []).map((s) => s.toLowerCase()));
    const rawHab = splitCleanChips(taxon.habitat_tags);
    const subEco = rawHab.filter((h) => !seasonSet.has(h.toLowerCase()) && !habitSet.has(h.toLowerCase()));
    if (subEco.length && !sectionMap['Substrate & Ecology']) {
      sectionMap['Substrate & Ecology'] = subEco;
    }

    const allSectionNames = () => {
      const names = new Set([...DEFAULT_SECTIONS, ...Object.keys(sectionMap)]);
      return Array.from(names);
    };

    // Add Curator Tag Editor status banner at top of modal body
    const banner = document.createElement('div');
    banner.className = 'wcpp-ctag-banner';
    banner.innerHTML =
      '<span><strong>Tag Editor:</strong> Highlight prose to add a tag, or drag/hover pills to move or remove.</span><span style="display:inline-flex;align-items:center;gap:8px;flex-shrink:0;"><button type="button" class="wcpp-ctag-add-btn" id="wcppCtagNewSecBtn">+ Section</button><span class="wcpp-ctag-status" id="wcppCtagStatus"></span></span>';
    const heroEl = body.querySelector('.fe-taxa-modal-hero');
    if (heroEl && heroEl.nextSibling) {
      body.insertBefore(banner, heroEl.nextSibling);
    } else {
      body.prepend(banner);
    }
    const newSecBtn = banner.querySelector('#wcppCtagNewSecBtn');
    if (newSecBtn) {
      newSecBtn.addEventListener('click', () => {
        const rawSec = window.prompt('New tag section name (e.g. Fruit Bodies, Markings, Spores):');
        if (!rawSec || !rawSec.trim()) return;
        const secName = titleCaseText(rawSec.trim());
        const rawTag = window.prompt(`First tag for "${secName}":`);
        if (rawTag && rawTag.trim()) {
          addTagToSection(secName, rawTag.trim());
        } else {
          if (!sectionMap[secName]) sectionMap[secName] = [];
          syncSectionDOM(secName);
        }
      });
    }

    let statusTimer = null;
    const setStatus = (msg, autoClearMs) => {
      const el = body.querySelector('#wcppCtagStatus');
      if (el) el.textContent = msg;
      if (statusTimer) clearTimeout(statusTimer);
      if (autoClearMs) {
        statusTimer = setTimeout(() => {
          const cur = body.querySelector('#wcppCtagStatus');
          if (cur && cur.textContent === msg) cur.textContent = '';
        }, autoClearMs);
      }
    };

    const rowRegistry = new Map();

    function syncSectionDOM(secName, preferredContainer) {
      let entries = rowRegistry.get(secName) || [];
      if (!entries.length) {
        let grid = body.querySelector('.fe-morph-grid');
        if (!grid) {
          const targetSec =
            body.querySelector('#feFungiSecId, #feFaunaSecId, #feTaxaSecId') ||
            body.querySelector('.fe-profile-section');
          if (targetSec) {
            let dl = targetSec.querySelector('.fe-dl');
            if (!dl) {
              dl = document.createElement('dl');
              dl.className = 'fe-dl';
              targetSec.appendChild(dl);
            }
            const dlRow = document.createElement('div');
            dlRow.className = 'fe-dl-row';
            dlRow.innerHTML =
              '<dt>Field Traits</dt><dd><div class="fe-dl-val-wrap"><div class="fe-morph-grid fe-morph-grid-bare"></div></div></dd>';
            dl.appendChild(dlRow);
            grid = dlRow.querySelector('.fe-morph-grid');
          }
        }
        if (!grid) return;
        const row = document.createElement('div');
        row.className = 'fe-morph-row';
        row.dataset.ctagGroup = secName;
        row.innerHTML = `<span class="fe-morph-key">${esc(secName)}</span><div class="fe-morph-pills"></div>`;
        grid.appendChild(row);
        const pillsEl = row.querySelector('.fe-morph-pills');
        wireRow(row, secName, pillsEl);
        entries = rowRegistry.get(secName) || [];
      }
      if (!entries.length) return;

      const tags = sectionMap[secName] || [];
      const tagSet = new Set(tags.map((t) => t.toLowerCase()));
      const filterKind = HABITAT_SECTIONS.has(secName) ? 'habitat' : 'morphology';

      if (entries.length === 1) {
        // Single row owns this section: render full canonical list
        const { rowEl, pillsContainer } = entries[0];
        const addBtn = pillsContainer.querySelector('.wcpp-ctag-add-btn');
        pillsContainer.querySelectorAll('.wcpp-ctag-pill-wrap, .fe-token-pill').forEach((n) => n.remove());
        for (const val of tags) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'fe-token-pill';
          btn.dataset.filterKind = filterKind;
          btn.dataset.filterVal = val;
          btn.title = `Filter by ${val}`;
          btn.textContent = val;
          const wrap = buildEditablePill(btn, secName, val);
          if (addBtn) pillsContainer.insertBefore(wrap, addBtn);
          else pillsContainer.appendChild(wrap);
        }
        rowEl.style.opacity = !tags.length && rowEl.classList.contains('fe-morph-row') ? '0.55' : '';
      } else {
        // Multiple Plant-Profile sub-rows share this canonical Trait Group (e.g., Cap -> Shape / Surface / Margin):
        // Prune deleted pills across sibling rows and append newly added pills into the target sub-row without clobbering siblings!
        const present = new Set();
        for (const { pillsContainer } of entries) {
          pillsContainer.querySelectorAll('.wcpp-ctag-pill-wrap').forEach((w) => {
            const v = (w.dataset.ctagVal || '').trim().toLowerCase();
            if (!tagSet.has(v)) {
              w.remove();
            } else {
              present.add(v);
            }
          });
        }
        const targetEntry = (preferredContainer && entries.find((e) => e.pillsContainer === preferredContainer)) || entries[0];
        const addBtn = targetEntry.pillsContainer.querySelector('.wcpp-ctag-add-btn');
        for (const val of tags) {
          if (present.has(val.toLowerCase())) continue;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'fe-token-pill';
          btn.dataset.filterKind = filterKind;
          btn.dataset.filterVal = val;
          btn.title = `Filter by ${val}`;
          btn.textContent = val;
          const wrap = buildEditablePill(btn, secName, val);
          if (addBtn) targetEntry.pillsContainer.insertBefore(wrap, addBtn);
          else targetEntry.pillsContainer.appendChild(wrap);
        }
      }
    }

    async function persistTags() {
      setStatus('Saving…');
      const dedupeSort = (arr) => {
        const seen = new Map();
        for (const item of arr || []) {
          const s = String(item || '').trim().replace(/\s+/g, ' ');
          if (!s) continue;
          const k = s.toLowerCase();
          if (!seen.has(k)) seen.set(k, s);
        }
        return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
      };
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      try {
        const nextTraitGroups = {};
        const morphOut = [];
        const habOut = [];

        for (const [sec, list] of Object.entries(sectionMap)) {
          const clean = dedupeSort(list);
          if (!clean.length) continue;
          nextTraitGroups[sec] = clean;
          if (HABITAT_SECTIONS.has(sec)) {
            if (sec !== 'Distribution Regions' && sec !== 'Host Trees' && sec !== 'BC Ecozones') {
              habOut.push(...clean);
            }
          } else if (!NON_MORPH_SECTIONS.has(sec)) {
            morphOut.push(...clean);
          }
        }

        const res = await fetch(`/api/taxa/${encodeURIComponent(taxon.id)}/tags`, {
          method: 'POST',
          credentials: 'same-origin',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            traitGroups: nextTraitGroups,
            morphologyTags: dedupeSort(morphOut),
            habitatTags: dedupeSort(habOut),
          }),
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStatus(data.error || `Save failed (${res.status})`);
          return;
        }
        delete state.facetsCache[state.activeGroup];
        setStatus('Saved ✓', 2500);
      } catch (err) {
        clearTimeout(timeoutId);
        if (err && err.name === 'AbortError') {
          setStatus('Save timed out — please retry');
        } else {
          setStatus('Save error: ' + (err && err.message ? err.message : 'network'));
        }
      }
    }

    function addTagToSection(secName, label, preferredContainer) {
      const clean = titleCaseText(String(label || '').trim().replace(/\s+/g, ' '));
      if (!clean || !secName) return;
      if (!sectionMap[secName]) sectionMap[secName] = [];
      if (!sectionMap[secName].some((x) => x.toLowerCase() === clean.toLowerCase())) {
        sectionMap[secName].push(clean);
      }
      syncSectionDOM(secName, preferredContainer);
      persistTags();
    }

    function removeTagFromSection(secName, label) {
      if (!sectionMap[secName]) return;
      sectionMap[secName] = sectionMap[secName].filter((x) => x.toLowerCase() !== String(label).toLowerCase());
      syncSectionDOM(secName);
      persistTags();
    }

    function moveTag(fromSec, toSec, label, beforeLabel) {
      if (!label || !toSec) return;
      if (sectionMap[fromSec]) {
        sectionMap[fromSec] = sectionMap[fromSec].filter((x) => x.toLowerCase() !== label.toLowerCase());
      }
      if (!sectionMap[toSec]) sectionMap[toSec] = [];
      sectionMap[toSec] = sectionMap[toSec].filter((x) => x.toLowerCase() !== label.toLowerCase());
      if (beforeLabel) {
        const idx = sectionMap[toSec].findIndex((x) => x.toLowerCase() === beforeLabel.toLowerCase());
        if (idx >= 0) {
          sectionMap[toSec].splice(idx, 0, label);
        } else {
          sectionMap[toSec].push(label);
        }
      } else {
        sectionMap[toSec].push(label);
      }
      if (fromSec && fromSec !== toSec) syncSectionDOM(fromSec);
      syncSectionDOM(toSec);
      persistTags();
    }

    // Wire drag-and-drop, hover move/delete controls, and + Tag buttons on every section row
    let dragPayload = null;

    const buildEditablePill = (pill, secName, val) => {
      const wrap = document.createElement('span');
      wrap.className = 'wcpp-ctag-pill-wrap';
      wrap.draggable = true;
      wrap.dataset.ctagSec = secName;
      wrap.dataset.ctagVal = val;

      if (pill.parentNode) {
        pill.parentNode.insertBefore(wrap, pill);
      }
      wrap.appendChild(pill);

      const tools = document.createElement('span');
      tools.className = 'wcpp-ctag-tools';

      const moveBtn = document.createElement('button');
      moveBtn.type = 'button';
      moveBtn.className = 'wcpp-ctag-icon-btn';
      moveBtn.title = 'Move tag to another section';
      moveBtn.setAttribute('aria-label', `Move ${val} to another section`);
      moveBtn.innerHTML =
        '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>';
      moveBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sel = document.createElement('select');
        sel.style.cssText = 'font-size:0.75rem;border-radius:6px;border:1px solid #2d6a4f;padding:1px 4px;';
        sel.innerHTML = `<option value="">Move to…</option>${allSectionNames()
          .filter((s) => s !== secName)
          .map((s) => `<option value="${esc(s)}">${esc(s)}</option>`)
          .join('')}`;
        sel.addEventListener('change', () => {
          if (sel.value) moveTag(secName, sel.value, val);
        });
        sel.addEventListener('blur', () => sel.remove());
        tools.replaceWith(sel);
        sel.focus();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'wcpp-ctag-icon-btn wcpp-ctag-icon-btn--del';
      delBtn.title = 'Remove tag';
      delBtn.setAttribute('aria-label', `Remove ${val}`);
      delBtn.innerHTML =
        '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeTagFromSection(secName, val);
      });

      tools.appendChild(moveBtn);
      tools.appendChild(delBtn);
      wrap.appendChild(tools);

      wrap.addEventListener('dragstart', (e) => {
        dragPayload = { fromSec: secName, val };
        wrap.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', val);
        }
      });
      wrap.addEventListener('dragend', () => {
        wrap.classList.remove('is-dragging');
        body.querySelectorAll('.wcpp-ctag-drop-active').forEach((el) => el.classList.remove('wcpp-ctag-drop-active'));
        dragPayload = null;
      });
      wrap.addEventListener('dragover', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        e.stopPropagation();
        wrap.classList.add('wcpp-ctag-drop-active');
      });
      wrap.addEventListener('dragleave', () => wrap.classList.remove('wcpp-ctag-drop-active'));
      wrap.addEventListener('drop', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        e.stopPropagation();
        wrap.classList.remove('wcpp-ctag-drop-active');
        moveTag(dragPayload.fromSec, secName, dragPayload.val, val);
      });
      return wrap;
    };

    const wireRow = (rowEl, secName, pillsContainer) => {
      if (!rowEl || !pillsContainer || !secName) return;
      rowEl.dataset.ctagSection = secName;
      const regList = rowRegistry.get(secName) || [];
      regList.push({ rowEl, pillsContainer });
      rowRegistry.set(secName, regList);

      // Ensure sectionMap includes the rendered pills
      const existingBtns = Array.from(pillsContainer.querySelectorAll('.fe-token-pill'));
      if (existingBtns.length) {
        if (!sectionMap[secName]) sectionMap[secName] = [];
        for (const b of existingBtns) {
          const v = (b.dataset.filterVal || b.textContent || '').trim();
          if (v && !sectionMap[secName].some((x) => x.toLowerCase() === v.toLowerCase())) {
            sectionMap[secName].push(v);
          }
        }
      }

      for (const pill of existingBtns) {
        const val = (pill.dataset.filterVal || pill.textContent || '').trim();
        if (!val) continue;
        buildEditablePill(pill, secName, val);
      }

      // "+ Tag" quick-add button at the end of each section
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'wcpp-ctag-add-btn';
      addBtn.textContent = '+ Tag';
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = window.prompt(`Add tag to "${secName}":`);
        if (val && val.trim()) addTagToSection(secName, val.trim(), pillsContainer);
      });
      pillsContainer.appendChild(addBtn);

      // Section drop zone
      rowEl.addEventListener('dragover', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        rowEl.classList.add('wcpp-ctag-drop-active');
      });
      rowEl.addEventListener('dragleave', () => rowEl.classList.remove('wcpp-ctag-drop-active'));
      rowEl.addEventListener('drop', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        rowEl.classList.remove('wcpp-ctag-drop-active');
        moveTag(dragPayload.fromSec, secName, dragPayload.val);
      });
    };

    // Wire all .fe-morph-row sub-sections (using data-ctag-group when multiple sub-rows share a canonical Trait Group)
    body.querySelectorAll('.fe-morph-row').forEach((row) => {
      const keyEl = row.querySelector('.fe-morph-key');
      const pillsEl = row.querySelector('.fe-morph-pills');
      if (!keyEl || !pillsEl) return;
      const targetSec = row.dataset.ctagGroup || keyEl.textContent.trim();
      if (targetSec === 'Lookalikes' || targetSec === 'Family' || targetSec === 'Origin' || targetSec === 'Taxonomic Rank' || targetSec === 'BC Conservation List') {
        return;
      }
      wireRow(row, targetSec, pillsEl);
    });

    // Wire .fe-dl-row sections that hold .fe-pill-list (Ecology, Trophic Role, Season, Growth Habit, Host Trees, Distribution, Edibility)
    body.querySelectorAll('.fe-dl-row').forEach((row) => {
      const dt = row.querySelector('dt');
      const pillsEl = row.querySelector('.fe-pill-list');
      if (!dt || !pillsEl) return;
      const label = dt.textContent.trim();
      const mapLabel = {
        'Substrate & Ecology': 'Substrate & Ecology',
        'Substrate & Microhabitat': 'Substrate & Microhabitat',
        'Habitat & Substrate': 'Substrate',
        'Habitat & Microhabitat': 'Habitat & Microhabitat',
        'Habitat & Ecology': 'Substrate & Ecology',
        'Tidal Zone & Depth': 'Tidal Zone & Depth',
        'Trophic Role': 'Trophic Role',
        'Diet & Trophic Role': 'Diet & Trophic Role',
        'Behaviour & Ecology': 'Behaviour & Ecology',
        'Host Trees': 'Host Trees',
        'Host & Associate Trees': 'Host Trees',
        'Fruiting Season': 'Fruiting Season',
        Seasonality: 'Seasonality',
        'Growth Habit': 'Growth Habit',
        'Distribution Regions': 'Distribution Regions',
        'Documented Range': 'Distribution Regions',
        'Edibility & Safety': 'Edibility Notes',
        'Colour & Markings': 'Colour & Markings',
        'Morphology Traits': 'Additional Traits',
      };
      if (mapLabel[label]) {
        wireRow(row, mapLabel[label], pillsEl);
      }
    });

    // Floating Highlight-to-Tag popover
    let popEl = null;
    const onPopKeydown = (e) => {
      if (e.key === 'Escape' && popEl) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closePop();
        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
      }
    };
    const onPopOutsideClick = (e) => {
      if (popEl && !popEl.contains(e.target)) {
        closePop();
      }
    };
    const closePop = () => {
      if (popEl) {
        popEl.remove();
        popEl = null;
      }
      window.removeEventListener('keydown', onPopKeydown, true);
      document.removeEventListener('mousedown', onPopOutsideClick, true);
    };

    const onBodyMouseup = () => {
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) return;
        const txt = sel.toString().trim().replace(/\s+/g, ' ');
        if (!txt || txt.length < 2 || txt.length > 60) return;
        const anchorNode = sel.anchorNode;
        if (!anchorNode || !body.contains(anchorNode)) return;
        // Don't trigger inside existing tag pills or inputs
        const parentEl = anchorNode.nodeType === 1 ? anchorNode : anchorNode.parentElement;
        if (parentEl && parentEl.closest('.wcpp-ctag-pill-wrap, .wcpp-ctag-pop, button, input, select')) return;

        closePop();
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        popEl = document.createElement('div');
        popEl.className = 'wcpp-ctag-pop';
        popEl.style.left = `${Math.max(12, Math.min(window.innerWidth - 380, rect.left))}px`;
        popEl.style.top = `${Math.max(12, rect.top - 54)}px`;

        const suggested = titleCaseText(txt.replace(/^[,.;:()\[\]"']+|[,.;:()\[\]"']+$/g, ''));
        popEl.innerHTML = `
          <input type="text" class="wcpp-ctag-input" value="${esc(suggested)}" aria-label="Tag name" style="width:150px;">
          <select class="wcpp-ctag-sec" aria-label="Target section">
            ${allSectionNames()
              .map((s) => `<option value="${esc(s)}">${esc(s)}</option>`)
              .join('')}
            <option value="__new__">+ New section…</option>
          </select>
          <button type="button" class="wcpp-ctag-save">+ Add Tag</button>
          <button type="button" class="wcpp-ctag-cancel" title="Cancel (Esc)" aria-label="Cancel">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        `;
        document.body.appendChild(popEl);
        window.addEventListener('keydown', onPopKeydown, true);
        setTimeout(() => document.addEventListener('mousedown', onPopOutsideClick, true), 0);

        const inp = popEl.querySelector('.wcpp-ctag-input');
        const secSel = popEl.querySelector('.wcpp-ctag-sec');
        const commitPop = () => {
          let targetSec = secSel.value;
          if (targetSec === '__new__') {
            targetSec = window.prompt('New section name:');
            if (!targetSec || !targetSec.trim()) return;
            targetSec = titleCaseText(targetSec.trim());
          }
          const tagVal = inp.value.trim();
          closePop();
          if (tagVal) addTagToSection(targetSec, tagVal);
        };
        popEl.querySelector('.wcpp-ctag-cancel').addEventListener('click', closePop);
        popEl.querySelector('.wcpp-ctag-save').addEventListener('click', commitPop);
        inp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            commitPop();
          }
        });
      }, 10);
    };
    body.addEventListener('mouseup', onBodyMouseup);

    // Clean up popover and listeners when modal closes or re-renders
    const cleanup = () => {
      closePop();
      body.removeEventListener('mouseup', onBodyMouseup);
      obs.disconnect();
    };
    const obs = new MutationObserver(() => {
      if (!document.body.contains(banner)) {
        cleanup();
      }
    });
    obs.observe(body, { childList: true });
    body._wcppCtagCleanup = cleanup;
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
    renderPresetBar(state.activeGroup);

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
