(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let activeTab = 'guide'; // 'guide' | 'matchmaker' | 'compare'
  let quizData = null;
  let quizStarted = false;
  const quizTouched = new Set();

  function getPlanner() {
    return window.bcPlantPlanner || null;
  }

  function setCompareBadge() {
    const planner = getPlanner();
    const count = planner && planner.state && planner.state.comparedSlugs ? planner.state.comparedSlugs.size : 0;
    const badge = $('#hubCompareCount');
    if (badge) {
      badge.textContent = count ? String(count) : '';
      badge.hidden = !count;
    }
  }

  function renderComparePicker() {
    const wrap = $('#hubComparePicker');
    const planner = getPlanner();
    if (!wrap || !planner || !planner.state) return;

    const all = planner.state.all || [];
    const slugs = Array.from(planner.state.comparedSlugs || []);
    const bySlug = new Map(all.map((p) => [p.URL_Slug, p]));

    const chips = slugs.map((slug) => {
      const p = bySlug.get(slug);
      const label = p ? (p.Common_Name || p.Latin_Name || slug) : slug;
      return `<span class="hub-cmp-chip"><span>${esc(label)}</span><button type="button" data-remove-slug="${esc(slug)}" aria-label="Remove ${esc(label)}">&times;</button></span>`;
    }).join('');

    const dl = $('#hubCompareDatalist');
    if (dl && !dl.dataset.populated && all.length) {
      dl.innerHTML = all.slice(0, 500).map((p) => {
        const name = p.Common_Name || p.Latin_Name || '';
        const lat = p.Latin_Name ? ` (${p.Latin_Name})` : '';
        return `<option value="${esc(name + lat)}" data-slug="${esc(p.URL_Slug)}"></option>`;
      }).join('');
      dl.dataset.populated = '1';
    }

    const chipBox = $('#hubCompareChips');
    if (chipBox) {
      chipBox.innerHTML = chips || '<span class="hub-cmp-empty">No species pinned yet — showing top matches below, or add up to 4 species to compare side-by-side.</span>';
    }
    setCompareBadge();
  }

  function resolvePlantSlug(query) {
    const planner = getPlanner();
    if (!planner || !planner.state || !planner.state.all) return null;
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    const all = planner.state.all;
    const normQ = (s) => String(s || '').toLowerCase().replace(/×/g, 'x').replace(/['‘’‚‛"“”„‟`´]/g, '').replace(/\s+/g, ' ').trim();
    const qn = normQ(q);
    // Exact slug match
    let hit = all.find((p) => (p.URL_Slug || '').toLowerCase() === q);
    if (hit) return hit.URL_Slug;
    // Exact "Common (Latin)" match from datalist
    hit = all.find((p) => {
      const c = normQ(p.Common_Name);
      const l = normQ(p.Latin_Name);
      return qn === c || qn === l || qn === `${c} (${l})`;
    });
    if (hit) return hit.URL_Slug;
    // Partial match
    hit = all.find((p) => normQ(p.Common_Name).includes(qn) || normQ(p.Latin_Name).includes(qn));
    return hit ? hit.URL_Slug : null;
  }

  function applyLegacyCompareParams() {
    const params = new URLSearchParams(window.location.search || '');
    const keys = ['p1', 'p2', 'p3', 'p4'];
    const raw = keys.map((k) => params.get(k)).filter(Boolean);
    if (!raw.length) return false;
    const planner = getPlanner();
    if (!planner || !planner.state) return false;
    let added = 0;
    raw.forEach((val) => {
      const slug = resolvePlantSlug(val);
      if (slug) {
        planner.state.comparedSlugs.add(slug);
        added++;
      }
    });
    return added > 0;
  }

  function setHubTab(tab, opts) {
    const options = opts || {};
    if (tab !== 'guide' && tab !== 'matchmaker' && tab !== 'compare') tab = 'guide';
    activeTab = tab;

    $$('.hub-tab-btn').forEach((btn) => {
      const isAct = btn.dataset.hubTab === tab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    });

    const shell = $('.planner-shell');
    const qzPanel = $('#hubMatchmakerPanel');
    const cmpPicker = $('#hubComparePicker');
    const viewCardsBtn = $('#viewCardsBtn');
    const viewTableBtn = $('#viewTableBtn');

    if (tab === 'matchmaker') {
      if (shell) shell.hidden = true;
      if (qzPanel) qzPanel.hidden = false;
      if (cmpPicker) cmpPicker.hidden = true;
    } else {
      if (shell) shell.hidden = false;
      if (qzPanel) qzPanel.hidden = true;
      if (cmpPicker) cmpPicker.hidden = tab !== 'compare';

      const planner = getPlanner();
      if (planner && planner.state) {
        const targetView = tab === 'compare' ? 'table' : 'cards';
        if (planner.state.viewMode !== targetView) {
          planner.state.viewMode = targetView;
          if (viewCardsBtn) viewCardsBtn.classList.toggle('active', targetView === 'cards');
          if (viewTableBtn) viewTableBtn.classList.toggle('active', targetView === 'table');
          planner.applyFiltersAndRender();
        }
      }
      if (tab === 'compare') renderComparePicker();
    }

    if (!options.skipUrl) {
      const url = new URL(window.location.href);
      if (tab === 'guide') url.searchParams.delete('mode');
      else url.searchParams.set('mode', tab);
      window.history.replaceState(null, '', url.toString());
    }
  }

  /* ---------------- Matchmaker Quiz ---------------- */
  const LABEL = {
    'Full Sun': 'Full sun',
    'Part Shade': 'Part shade',
    'Full Shade': 'Full shade',
    Dry: 'Dry soil',
    Moist: 'Moist soil',
    Wet: 'Wet soil',
    ground: 'Groundcover',
    small: 'Small bed',
    medium: 'Shrub border',
    large: 'Big yard',
  };

  function loadQuizData() {
    return quizData ? Promise.resolve(quizData) : fetch('data/quiz_plants.json').then((r) => r.json()).then((d) => (quizData = d));
  }

  function qzVal(name) {
    const el = $(`#qzForm input[name="${name}"]:checked`);
    return el ? el.value : '';
  }

  function qzGoals() {
    return $$('#qzForm input[name="goal"]:checked').map((i) => i.value);
  }

  function fitsSize(h, s) {
    return s === 'ground' ? h <= 40 : s === 'small' ? h <= 120 : s === 'medium' ? h > 60 && h <= 400 : h > 300;
  }

  function updateQuizProgress() {
    $$('#qzForm .qz-step').forEach((s) => s.classList.toggle('done', quizTouched.has(s.dataset.step)));
    const bar = $('#qzProg');
    const lbl = $('#qzProgLabel');
    if (bar) bar.style.width = `${(quizTouched.size / 4) * 100}%`;
    if (lbl) lbl.textContent = quizTouched.size >= 4 ? 'Ready' : `Step ${quizTouched.size} of 4`;
  }

  function scorePlant(p, a) {
    let sc = 0;
    let max = 12;
    const why = [];
    if (p.li.includes(a.sun)) { sc += 4; why.push(a.sun); } else sc -= 6;
    if (p.mo.includes(a.moist)) { sc += 4; why.push(`${a.moist} soil`); } else sc -= 4;
    if (fitsSize(p.h, a.size)) { sc += 3; why.push(p.hd || 'Right size'); } else sc -= 2;
    a.goals.forEach((g) => {
      max += g === 'Butterfly / Moth Host' ? 5 : 3;
      if (g === 'Evergreen') {
        if (/evergreen/i.test(p.ev)) { sc += 3; why.push('Evergreen'); }
      } else if (p.k.includes(g)) {
        sc += g === 'Butterfly / Moth Host' ? 2 + Math.min(3, Math.floor(p.lep / 40)) : 3;
        why.push(g === 'Butterfly / Moth Host' && p.lep ? `Hosts ${p.lep} butterflies & moths` : g);
      }
    });
    if (p.inv) { sc += 1; why.push('Available locally'); }
    return { sc, why, pct: Math.max(8, Math.min(99, Math.round((sc / max) * 100))) };
  }

  function renderQuizResults(a) {
    const ranked = quizData.map((p) => Object.assign({ p }, scorePlant(p, a))).sort((x, y) => y.sc - x.sc).slice(0, 9);
    const medal = ['#1 Match', '#2 Match', '#3 Match'];
    const sumEl = $('#qzSum');
    const resEl = $('#qzResults');
    const cardEl = $('#qzResultsCard');
    const titleEl = $('#qzResultsTitle');

    if (sumEl) {
      sumEl.innerHTML = [a.sun, a.moist, a.size].map((k) => `<span>${esc(LABEL[k] || k)}</span>`).join('')
        + a.goals.map((g) => `<span>✓ ${esc(g)}</span>`).join('');
    }
    if (resEl) {
      const planner = getPlanner();
      const compared = planner && planner.state ? planner.state.comparedSlugs : new Set();
      resEl.innerHTML = ranked.map(({ p, why, pct }, i) => {
        const save = window.WCPPGardenPlan ? window.WCPPGardenPlan.renderButton({ commonName: p.c, latinName: p.l, slug: p.s, category: 'native' }, { compact: true }) : '';
        const order = p.inv ? `<a class="x-btn" href="orders.html#${esc(p.inv.id)}">${esc(p.inv.st)} · $${esc(p.inv.p)}</a>` : '';
        const isCmp = compared.has(p.s);
        const latHtml = window.WCPPEntities && typeof window.WCPPEntities.renderLatinTokens === 'function'
          ? window.WCPPEntities.renderLatinTokens(p.l)
          : esc(p.l);
        return `<article class="qz-res" style="animation-delay:${i * 60}ms">
          <div class="top"><div><h3><a href="/plants.html?plant=${encodeURIComponent(p.s)}" data-qz-slug="${esc(p.s)}">${esc(p.c)}</a></h3><div class="lat">${latHtml} · ${esc(p.t)}</div></div><span class="badge" aria-hidden="true">${medal[i] || `#${i + 1}`}</span></div>
          <div class="qz-meter"><span>${pct}% match</span><span class="track"><i style="width:${pct}%"></i></span></div>
          <div class="why">${why.slice(0, 5).map((w) => `<span>✓ ${esc(w)}</span>`).join('')}</div>
          <p data-wcpp-autolink="bio">${esc(p.sum)}</p>
          <div class="acts">
            <a class="x-btn primary" href="/plants.html?plant=${encodeURIComponent(p.s)}" data-qz-slug="${esc(p.s)}">Full profile →</a>
            <button type="button" class="x-btn qz-cmp-btn" data-qz-compare="${esc(p.s)}">${isCmp ? 'Comparing' : '+ Compare'}</button>
            <a class="x-btn" href="garden.html?view=designer&amp;plant=${encodeURIComponent(p.c || p.l || '')}">Bed Designer →</a>
            <span data-wcpp-stock-for="${esc(p.c)}" data-wcpp-stock-latin="${esc(p.l)}" hidden></span>
            ${save}${order}
          </div>
        </article>`;
      }).join('');
      if (window.WCPPEntities) {
        window.WCPPEntities.autolink(resEl);
        window.WCPPEntities.hydrateStockBadges(resEl);
      }
    }
    if (cardEl) cardEl.hidden = false;
    if (titleEl) titleEl.textContent = `Your Top ${ranked.length} BC Native Plant Matches`;
    if (window.WCPPAnalytics) {
      window.WCPPAnalytics.track('quiz_complete', {
        content_type: 'plant_quiz',
        field_value: [a.sun, a.moist, a.size].concat(a.goals).join(' | ').slice(0, 100),
        items: ranked.slice(0, 6).map((r) => ({ item_id: r.p.s, item_name: r.p.c })),
      });
    }
  }

  function runQuiz(scroll) {
    const status = $('#qzStatus');
    if (status) status.textContent = 'Matching 212 BC native plants…';
    loadQuizData()
      .then(() => {
        const a = { sun: qzVal('sun'), moist: qzVal('moist'), size: qzVal('size'), goals: qzGoals() };
        renderQuizResults(a);
        if (status) status.textContent = '';
        const url = new URL(window.location.href);
        url.searchParams.set('mode', 'matchmaker');
        url.searchParams.set('sun', a.sun);
        url.searchParams.set('moist', a.moist);
        url.searchParams.set('size', a.size);
        url.searchParams.set('goals', a.goals.join(','));
        window.history.replaceState(null, '', url.toString());
        if (scroll && $('#qzResultsCard')) {
          $('#qzResultsCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      })
      .catch(() => {
        if (status) status.textContent = "Couldn't load plant data. Please retry.";
      });
  }

  function bindHubEvents() {
    $$('.hub-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => setHubTab(btn.dataset.hubTab));
    });

    const heroCmp = $('#cardToMatrixLink');
    if (heroCmp) {
      heroCmp.addEventListener('click', (ev) => {
        ev.preventDefault();
        setHubTab('compare');
      });
    }

    const viewCardsBtn = $('#viewCardsBtn');
    const viewTableBtn = $('#viewTableBtn');
    if (viewCardsBtn) viewCardsBtn.addEventListener('click', () => setHubTab('guide'));
    if (viewTableBtn) viewTableBtn.addEventListener('click', () => setHubTab('compare'));

    // Compare picker add/remove
    const addBtn = $('#hubCompareAddBtn');
    const input = $('#hubCompareInput');
    function addFromInput() {
      const planner = getPlanner();
      if (!planner || !input) return;
      const slug = resolvePlantSlug(input.value);
      if (!slug) return;
      planner.state.comparedSlugs.add(slug);
      input.value = '';
      planner.applyFiltersAndRender();
      renderComparePicker();
    }
    if (addBtn) addBtn.addEventListener('click', addFromInput);
    if (input) {
      input.addEventListener('keydown', (ev) => {
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.key === 'Enter') {
          ev.preventDefault();
          addFromInput();
        }
      });
    }

    const clearCmpBtn = $('#hubCompareClearBtn');
    if (clearCmpBtn) {
      clearCmpBtn.addEventListener('click', () => {
        const planner = getPlanner();
        if (!planner) return;
        planner.state.comparedSlugs.clear();
        planner.applyFiltersAndRender();
        renderComparePicker();
      });
    }

    document.addEventListener('click', (ev) => {
      const rem = ev.target.closest && ev.target.closest('[data-remove-slug]');
      if (rem) {
        const planner = getPlanner();
        if (planner) {
          planner.state.comparedSlugs.delete(rem.dataset.removeSlug);
          planner.applyFiltersAndRender();
          renderComparePicker();
        }
        return;
      }
      const qzCmp = ev.target.closest && ev.target.closest('[data-qz-compare]');
      if (qzCmp) {
        const slug = qzCmp.dataset.qzCompare;
        const planner = getPlanner();
        if (planner && slug) {
          if (planner.state.comparedSlugs.has(slug)) {
            planner.state.comparedSlugs.delete(slug);
            qzCmp.textContent = '+ Compare';
          } else {
            planner.state.comparedSlugs.add(slug);
            qzCmp.textContent = '✓ Comparing';
          }
          planner.applyFiltersAndRender();
          setCompareBadge();
        }
        return;
      }
      if (ev.target.closest && ev.target.closest('.compare-toggle-btn')) {
        setTimeout(() => {
          setCompareBadge();
          if (activeTab === 'compare') renderComparePicker();
        }, 20);
      }
    });

    // Quiz events
    const form = $('#qzForm');
    if (form) {
      form.addEventListener('change', (ev) => {
        const st = ev.target.closest('.qz-step');
        if (st) quizTouched.add(st.dataset.step);
        updateQuizProgress();
        if (!quizStarted && window.WCPPAnalytics) {
          quizStarted = true;
          window.WCPPAnalytics.track('quiz_start', { content_type: 'plant_quiz' });
        }
      });
    }
    const goBtn = $('#qzGo');
    if (goBtn) {
      goBtn.addEventListener('click', () => {
        ['sun', 'moist', 'size', 'goal'].forEach((s) => quizTouched.add(s));
        updateQuizProgress();
        runQuiz(true);
      });
    }
    const retakeBtn = $('#qzRetake');
    if (retakeBtn) {
      retakeBtn.addEventListener('click', () => {
        if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    const shareBtn = $('#qzShare');
    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        if (navigator.clipboard) navigator.clipboard.writeText(window.location.href);
        shareBtn.textContent = '✓ Link copied!';
        if (window.WCPPAnalytics) window.WCPPAnalytics.track('share', { method: 'copy_link', content_type: 'plant_quiz' });
      });
    }
    const qzToGuide = $('#qzExploreAllBtn');
    if (qzToGuide) {
      qzToGuide.addEventListener('click', () => setHubTab('guide'));
    }
    const qzToCompare = $('#qzOpenCompareBtn');
    if (qzToCompare) {
      qzToCompare.addEventListener('click', () => setHubTab('compare'));
    }
  }

  function initHub() {
    bindHubEvents();
    const qp = new URLSearchParams(window.location.search || '');
    const mode = (qp.get('mode') || '').toLowerCase();

    // Wait briefly for window.bcPlantPlanner to finish bootstrapping
    let tries = 0;
    function waitPlanner() {
      const planner = getPlanner();
      if (!planner && tries < 40) {
        tries++;
        setTimeout(waitPlanner, 100);
        return;
      }

      const hasLegacyCompare = applyLegacyCompareParams();
      if (hasLegacyCompare && planner) {
        planner.applyFiltersAndRender();
      }

      if (mode === 'matchmaker' || qp.get('sun')) {
        if (qp.get('sun')) {
          const setR = (n, v) => {
            const i = $(`#qzForm input[name="${n}"][value="${v}"]`);
            if (i) i.checked = true;
          };
          setR('sun', qp.get('sun'));
          setR('moist', qp.get('moist'));
          setR('size', qp.get('size'));
          const gList = (qp.get('goals') || '').split(',');
          $$('#qzForm input[name="goal"]').forEach((i) => { i.checked = gList.includes(i.value); });
          ['sun', 'moist', 'size', 'goal'].forEach((s) => quizTouched.add(s));
          updateQuizProgress();
          runQuiz(false);
        } else {
          updateQuizProgress();
        }
        setHubTab('matchmaker', { skipUrl: true });
      } else if (mode === 'compare' || hasLegacyCompare) {
        setHubTab('compare', { skipUrl: true });
      } else {
        updateQuizProgress();
        setCompareBadge();
      }
    }
    waitPlanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHub);
  } else {
    initHub();
  }
})();
