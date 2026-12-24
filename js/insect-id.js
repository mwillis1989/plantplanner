/**
 * Insect & Plant Identification UI controller for /insect-id.html
 * Handles mode switching (insect | plant), camera/gallery/drag-drop capture,
 * compression, offline IndexedDB queue, Curiosity Discovery Card rendering,
 * and Pro Field Log history with subject filtering.
 */
(function () {
  "use strict";

  const UPLOAD_TIMEOUT_MS = 25000;

  const state = {
    mode: "insect", // "insect" | "plant"
    historyFilter: "all", // "all" | "insect" | "plant"
    user: null,
    quota: null,
    isSyncingQueue: false,
    activePreviewUrl: null,
    history: [],
    isOfflineHistory: false,
  };

  const els = {};

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function titleCase(str) {
    return String(str || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleDateString("en-CA", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return "";
    }
  }

  const SHOT_GUIDES = {
    plant: [
      { id: "whole", label: "Whole Plant", tip: "Fit the whole plant inside the frame in natural light." },
      { id: "leaf", label: "Leaf Close-Up", tip: "Fill the frame with one leaf, top side facing up." },
      { id: "flower", label: "Flower", tip: "Hold steady and get the flower face-on with petals in focus." },
    ],
    insect: [
      { id: "top", label: "Top View", tip: "Show the wings and back pattern clearly." },
      { id: "side", label: "Side View", tip: "Show the legs, body shape, and head profile." },
    ],
  };

  function renderShotGuides() {
    const wrap = document.getElementById("idShotGuides");
    const tipEl = document.getElementById("idShotTip");
    if (!wrap) return;
    const guides = SHOT_GUIDES[state.mode] || SHOT_GUIDES.insect;
    if (!state.shotGuide || !guides.some((g) => g.id === state.shotGuide)) {
      state.shotGuide = guides[0].id;
    }
    wrap.innerHTML = guides
      .map(
        (g) =>
          `<button type="button" class="id-shot-chip" data-shot-guide="${g.id}" aria-pressed="${state.shotGuide === g.id ? "true" : "false"}">${g.label}</button>`,
      )
      .join("");
    const active = guides.find((g) => g.id === state.shotGuide) || guides[0];
    if (tipEl) tipEl.textContent = active.tip;
    wrap.querySelectorAll("[data-shot-guide]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.shotGuide = btn.getAttribute("data-shot-guide");
        renderShotGuides();
      });
    });
  }

  function setMode(nextMode) {
    state.mode = nextMode === "plant" ? "plant" : "insect";
    if (els.modeInsectBtn) {
      els.modeInsectBtn.setAttribute("aria-pressed", state.mode === "insect" ? "true" : "false");
    }
    if (els.modePlantBtn) {
      els.modePlantBtn.setAttribute("aria-pressed", state.mode === "plant" ? "true" : "false");
    }
    if (els.captureHeading) {
      els.captureHeading.textContent =
        state.mode === "plant"
          ? "Capture or Upload a Plant Photo"
          : "Capture or Upload an Insect Photo";
    }
    if (els.cameraBtnLabel) {
      els.cameraBtnLabel.textContent =
        state.mode === "plant" ? "Take Plant Photo" : "Take Bug Photo";
    }
    renderShotGuides();
  }

  function updateNetworkBanner() {
    if (!els.offlineBanner) return;
    els.offlineBanner.hidden = navigator.onLine;
  }

  function setStatus(msg, tone) {
    if (!els.statusBox) return;
    if (!msg) {
      els.statusBox.hidden = true;
      els.statusBox.textContent = "";
      return;
    }
    els.statusBox.hidden = false;
    els.statusBox.className = "id-status id-status--" + (tone || "info");
    els.statusBox.textContent = msg;
  }

  function renderQuotaPill() {
    if (!els.quotaPill || !state.quota) return;
    const q = state.quota;
    const tierLabel = q.isPro ? "Pro" : "Free";
    els.quotaPill.hidden = false;
    els.quotaPill.innerHTML =
      `<strong>${escapeHtml(tierLabel)}:</strong>&nbsp;${q.remaining} / ${q.limit} scans left today`;
  }

  function renderSafetyBanner(safety, subjectType) {
    const level = safety?.risk_level || "harmless";
    const isPlant = subjectType === "plant";
    let label = isPlant ? "Safe to Observe" : "Harmless to Observe";
    let cls = "id-safety--harmless";
    if (level === "caution_bite_or_sting") {
      label = isPlant
        ? "Caution — Thorns or Skin Irritant"
        : "Caution — May Bite or Sting";
      cls = "id-safety--caution";
    } else if (level === "medically_significant") {
      label = isPlant
        ? "Toxic if Ingested — Do Not Eat"
        : "Medically Significant — Observe From a Distance";
      cls = "id-safety--danger";
    }
    return `
      <div class="id-safety ${cls}">
        <div class="id-safety__title">${escapeHtml(label)}</div>
        <p class="id-safety__summary">${escapeHtml(safety?.summary || "")}</p>
      </div>
    `;
  }

  function renderDiscoveryCard(payload, previewUrl) {
    if (!els.resultSection) return;
    const result = payload.result;
    if (!result) return;

    const subjectType = payload.subjectType || state.mode || "insect";
    const isPlant = subjectType === "plant";
    els.resultSection.hidden = false;

    if (!result.is_arthropod) {
      els.resultSection.innerHTML = `
        <article class="id-card id-card--rejected">
          <div class="id-card__body">
            <span class="id-pill id-pill--muted">${isPlant ? "No Plant Detected" : "Not an Insect or Arthropod"}</span>
            <h2>${isPlant ? "No Plant Specimen Detected" : "No Arthropod Detected"}</h2>
            <p>${escapeHtml(result.rejection_reason || "Try centering the subject in frame with good lighting and sharp focus.")}</p>
          </div>
        </article>
      `;
      return;
    }

    const idInfo = result.identification || {};
    const card = result.curiosity_card || {};
    const imgSrc = previewUrl || payload.photoUrl || "";
    const funFacts = Array.isArray(card.fun_facts) ? card.fun_facts : [];
    const lookAlikes = Array.isArray(card.look_alikes) ? card.look_alikes : [];

    els.resultSection.innerHTML = `
      <article class="id-card">
        ${imgSrc ? `<div class="id-card__media"><img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(idInfo.common_name || "Identified specimen")}" loading="lazy"></div>` : ""}
        <div class="id-card__body">
          <div class="id-card__badges">
            <span class="id-pill">${isPlant ? "Plant" : "Insect"}</span>
            <span class="id-pill id-pill--role">${escapeHtml(titleCase(card.ecological_role || subjectType))}</span>
            <span class="id-pill id-pill--conf">Confidence: ${escapeHtml(titleCase(result.confidence_level || "medium"))}</span>
            <span class="id-pill id-pill--rank">Rank: ${escapeHtml(titleCase(idInfo.taxon_rank || "species"))}</span>
          </div>

          <h2 class="id-card__title">${escapeHtml(idInfo.common_name || "Unknown Specimen")}</h2>
          <p class="id-card__sci"><em>${escapeHtml(idInfo.scientific_name || "")}</em></p>
          <p class="id-card__hook">${escapeHtml(card.one_line_hook || "")}</p>

          <dl class="id-meta-grid">
            <div><dt>${isPlant ? "Growth Form" : "Order"}</dt><dd>${escapeHtml(idInfo.order || "—")}</dd></div>
            <div><dt>Family</dt><dd>${escapeHtml(idInfo.family || "—")}</dd></div>
            ${payload.locationLabel ? `<div><dt>Location</dt><dd>${escapeHtml(payload.locationLabel)}</dd></div>` : ""}
          </dl>

          ${renderSafetyBanner(result.safety, subjectType)}

          <div class="id-section">
            <h3>${isPlant ? "Habitat & Growing Conditions" : "Habitat & Diet"}</h3>
            <p>${escapeHtml(card.habitat_and_diet || "")}</p>
          </div>

          ${
            funFacts.length
              ? `<div class="id-section">
                  <h3>Surprising Field Facts</h3>
                  <ul class="id-list">${funFacts.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>
                </div>`
              : ""
          }

          ${
            lookAlikes.length
              ? `<div class="id-section">
                  <h3>Common Look-Alikes</h3>
                  <div class="id-chips">${lookAlikes.map((l) => `<span class="id-pill id-pill--muted">${escapeHtml(l)}</span>`).join("")}</div>
                </div>`
              : ""
          }

          ${
            Array.isArray(payload.badges) && payload.badges.length
              ? `<div class="id-badges-strip">${payload.badges.map((b) => `<span class="id-badge-pill">${escapeHtml(b)}</span>`).join("")}</div>`
              : ""
          }

          <div class="id-card__actions">
            <button type="button" class="id-btn id-btn--secondary" id="idShareCardBtn">Share Card</button>
            <button type="button" class="id-btn id-btn--secondary" id="idAskGrowerBtn">Ask a Local Grower</button>
            <a class="id-btn id-btn--secondary" href="/my-plants.html">My Plants</a>
            ${
              payload.id && state.quota?.canSaveHistory
                ? `<button type="button" class="id-btn id-btn--secondary" id="idPublicToggleBtn" aria-pressed="false" data-sighting-id="${escapeHtml(payload.id)}">Share Public Link</button>`
                : ""
            }
            ${
              payload.matchedTaxaUrl
                ? `<a class="id-btn id-btn--secondary" href="${escapeHtml(payload.matchedTaxaUrl)}">Explore in BC Flora &amp; Fauna</a>`
                : ""
            }
            ${
              !state.quota?.canSaveHistory
                ? `<a class="id-btn id-btn--ghost" href="/pricing">Try Pro Free for 7 Days</a>`
                : `<span class="id-saved-note">Saved to your Pro Field Log</span>`
            }
          </div>
          ${
            window.WCPPCareProfile
              ? isPlant
                ? window.WCPPCareProfile.renderPlantCareProfile(payload)
                : window.WCPPCareProfile.renderShopSection(payload.shopMatches, "insect")
              : ""
          }
        </div>
      </article>
    `;

    // Wire Ask a Local Grower
    const askBtn = els.resultSection.querySelector("#idAskGrowerBtn");
    if (askBtn) {
      askBtn.addEventListener("click", async () => {
        const q = prompt("Ask our local BC grower a question about " + (idInfo.common_name || "this find") + ":");
        if (!q || !q.trim()) return;
        askBtn.disabled = true;
        askBtn.textContent = "Sending…";
        try {
          const r = await fetch("/api/identify/ask", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question: q.trim(),
              commonName: idInfo.common_name,
              scientificName: idInfo.scientific_name,
              sightingId: payload.id || undefined,
            }),
          });
          const j = await r.json();
          alert(j.message || j.error || "Sent!");
        } catch (_) {
          alert("Could not send question right now.");
        }
        askBtn.disabled = false;
        askBtn.textContent = "Ask a Local Grower";
      });
    }

    // Wire share card PNG
    const shareBtn = els.resultSection.querySelector("#idShareCardBtn");
    if (shareBtn && window.WCPPPhotoCheck) {
      shareBtn.addEventListener("click", async () => {
        shareBtn.disabled = true;
        shareBtn.textContent = "Building card…";
        try {
          const blob = await window.WCPPPhotoCheck.buildShareCardBlob({
            photoUrl: previewUrl || payload.photoUrl,
            commonName: idInfo.common_name,
            scientificName: idInfo.scientific_name,
            hook: card.one_line_hook,
            badge: isPlant ? "BC Plant Discovery" : "BC Insect Discovery",
          });
          if (blob) {
            const file = new File([blob], "plantproject-discovery.png", { type: "image/png" });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
              await navigator.share({ files: [file], title: idInfo.common_name || "Field Discovery", text: "Spotted with plantproject.ca" });
            } else {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "plantproject-discovery.png";
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            }
          }
        } catch (_) {}
        shareBtn.disabled = false;
        shareBtn.textContent = "Share Card";
      });
    }

    // Wire Pro public sighting link toggle
    const pubBtn = els.resultSection.querySelector("#idPublicToggleBtn");
    if (pubBtn) {
      pubBtn.addEventListener("click", async () => {
        const nextPub = pubBtn.getAttribute("aria-pressed") !== "true";
        pubBtn.disabled = true;
        try {
          const r = await fetch(`/api/identify/${encodeURIComponent(pubBtn.getAttribute("data-sighting-id"))}/share`, {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isPublic: nextPub }),
          });
          const j = await r.json();
          if (r.ok && j.ok) {
            pubBtn.setAttribute("aria-pressed", j.isPublic ? "true" : "false");
            if (j.isPublic && j.shareUrl) {
              pubBtn.textContent = "Public Link Copied ✓";
              navigator.clipboard?.writeText(j.shareUrl).catch(() => {});
            } else {
              pubBtn.textContent = "Share Public Link";
            }
          }
        } catch (_) {}
        pubBtn.disabled = false;
      });
    }

    // Wire care profile & shop actions
    if (window.WCPPCareProfile) {
      window.WCPPCareProfile.wireCareActions(els.resultSection, {
        onAddToGarden: (plantInfo) => {
          if (window.WCPPAddGarden && typeof window.WCPPAddGarden.open === "function") {
            window.WCPPAddGarden.open(plantInfo);
          } else {
            fetch("/api/saved-plants", {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                plantId: plantInfo.plantId || plantInfo.latinName || plantInfo.commonName,
                commonName: plantInfo.commonName,
                latinName: plantInfo.latinName,
                category: "native",
              }),
            })
              .then(() => {
                const btn = els.resultSection.querySelector("#idAddToGardenBtn");
                if (btn) btn.textContent = "In Your Garden ✓";
              })
              .catch(() => {});
          }
        },
      });
    }
  }

  async function renderPendingQueue() {
    if (!els.pendingSection || !window.WCPPIdentifyOfflineDB) return;
    const items = await window.WCPPIdentifyOfflineDB.listPendingScans().catch(() => []);
    if (!items.length) {
      els.pendingSection.hidden = true;
      els.pendingSection.innerHTML = "";
      return;
    }

    els.pendingSection.hidden = false;
    els.pendingSection.innerHTML = `
      <div class="id-pending-header">
        <h3>Offline Queue <span class="id-pill id-pill--pending">Pending Sync (${items.length})</span></h3>
        <button type="button" class="id-btn id-btn--secondary id-btn--sm" id="retryQueueBtn" ${!navigator.onLine || state.isSyncingQueue ? "disabled" : ""}>
          ${state.isSyncingQueue ? "Syncing..." : "Sync Now"}
        </button>
      </div>
      <div class="id-pending-list">
        ${items
          .map(
            (item) => `
          <div class="id-pending-item">
            <div>
              <strong>${escapeHtml(item.locationLabel || (item.subjectType === "plant" ? "Outdoor Plant Photo" : "Outdoor Bug Photo"))}</strong>
              <span class="id-pending-meta">${escapeHtml(titleCase(item.subjectType || "insect"))} · ${escapeHtml(formatDate(item.createdAt))} · ${escapeHtml(item.status === "failed" ? item.error || "Sync failed" : "Waiting for connection")}</span>
            </div>
            <button type="button" class="id-btn id-btn--ghost id-btn--sm" data-remove-pending="${escapeHtml(item.id)}">Remove</button>
          </div>
        `
          )
          .join("")}
      </div>
    `;

    const retryBtn = $("retryQueueBtn");
    if (retryBtn) {
      retryBtn.addEventListener("click", () => syncPendingQueue());
    }
    els.pendingSection.querySelectorAll("[data-remove-pending]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await window.WCPPIdentifyOfflineDB.removePendingScan(btn.getAttribute("data-remove-pending"));
        renderPendingQueue();
      });
    });
  }

  async function uploadCompressedScan(blob, mimeType, locationLabel, subjectType) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
    try {
      const subject = subjectType === "plant" ? "plant" : "insect";
      const form = new FormData();
      const ext = mimeType === "image/webp" ? "webp" : "jpg";
      form.append("image", blob, subject + "." + ext);
      if (locationLabel) form.append("locationLabel", locationLabel);

      const res = await fetch("/api/identify/" + subject, {
        method: "POST",
        body: form,
        credentials: "same-origin",
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || "Identification failed (" + res.status + ").");
        err.status = res.status;
        err.code = data.code;
        err.quota = data.quota;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleFileSelected(file) {
    if (!file) return;
    if (!state.user) {
      setStatus("Please sign in first to identify insects or plants.", "warn");
      return;
    }

    const subjectType = state.mode;
    const locationLabel = (els.locationInput?.value || "").trim();
    setStatus("Preparing your photo...", "info");

    // Non-blocking light & sharpness check
    const qWarn = document.getElementById("idQualityWarn");
    if (qWarn) { qWarn.hidden = true; qWarn.textContent = ""; }
    if (window.WCPPPhotoCheck && typeof window.WCPPPhotoCheck.checkPhotoQuality === "function") {
      const q = await window.WCPPPhotoCheck.checkPhotoQuality(file);
      if (q && !q.ok && q.warnings.length && qWarn) {
        qWarn.textContent = q.warnings.join(" ");
        qWarn.hidden = false;
      }
    }

    let compressed;
    try {
      compressed = await window.WCPPIdentifyCompressor.compressImageForIdentify(file, {
        maxDimension: 1280,
        quality: 0.82,
      });
    } catch (err) {
      setStatus(err.message || "Could not process that image.", "error");
      return;
    }

    if (state.activePreviewUrl) {
      URL.revokeObjectURL(state.activePreviewUrl);
    }
    state.activePreviewUrl = URL.createObjectURL(compressed.blob);

    if (!navigator.onLine) {
      await window.WCPPIdentifyOfflineDB.enqueuePendingScan({
        subjectType,
        blob: compressed.blob,
        mimeType: compressed.mimeType,
        locationLabel,
      });
      setStatus("You're offline — photo saved locally with a Pending Sync badge and will upload automatically when service returns.", "warn");
      await renderPendingQueue();
      return;
    }

    const vf = document.getElementById("idViewfinder");
    const vfImg = document.getElementById("idViewfinderImg");
    const vfSteps = Array.from(document.querySelectorAll("[data-vf-step]"));
    let vfTimers = [];
    const openViewfinder = () => {
      if (!vf) return;
      if (vfImg) vfImg.src = state.activePreviewUrl;
      vfSteps.forEach((li, i) => { li.className = i === 0 ? "is-active" : ""; });
      vf.hidden = false;
      vfTimers = [
        setTimeout(() => { if (vfSteps[0]) vfSteps[0].className = "is-done"; if (vfSteps[1]) vfSteps[1].className = "is-active"; }, 900),
        setTimeout(() => { if (vfSteps[1]) vfSteps[1].className = "is-done"; if (vfSteps[2]) vfSteps[2].className = "is-active"; }, 2200),
      ];
    };
    const closeViewfinder = () => {
      vfTimers.forEach(clearTimeout);
      vfTimers = [];
      if (vf) vf.hidden = true;
    };

    openViewfinder();
    try {
      const data = await uploadCompressedScan(
        compressed.blob,
        compressed.mimeType,
        locationLabel,
        subjectType
      );
      closeViewfinder();
      if (data.quota) {
        state.quota = data.quota;
        renderQuotaPill();
      }
      setStatus("", "info");
      renderDiscoveryCard(data, state.activePreviewUrl);
      await window.WCPPIdentifyOfflineDB.cacheResult({
        id: data.id || "local-" + Date.now(),
        subjectType: data.subjectType || subjectType,
        photoUrl: data.photoUrl,
        locationLabel: data.locationLabel,
        matchedTaxaUrl: data.matchedTaxaUrl,
        result: data.result,
      }).catch(() => {});

      if (state.quota?.canSaveHistory) {
        loadHistory();
      }
    } catch (err) {
      closeViewfinder();
      if (err.quota) {
        state.quota = err.quota;
        renderQuotaPill();
      }
      if (err.name === "AbortError" || err instanceof TypeError || !navigator.onLine) {
        await window.WCPPIdentifyOfflineDB.enqueuePendingScan({
          subjectType,
          blob: compressed.blob,
          mimeType: compressed.mimeType,
          locationLabel,
        });
        setStatus("Connection timed out — saved to your Offline Queue for automatic sync.", "warn");
        await renderPendingQueue();
        return;
      }
      setStatus(err.message || "Could not identify this photo.", "error");
    }
  }

  async function syncPendingQueue() {
    if (state.isSyncingQueue || !navigator.onLine || !state.user) return;
    const items = await window.WCPPIdentifyOfflineDB.listPendingScans().catch(() => []);
    if (!items.length) return;

    state.isSyncingQueue = true;
    await renderPendingQueue();

    let syncedCount = 0;
    for (const item of items) {
      if (!navigator.onLine) break;
      try {
        await window.WCPPIdentifyOfflineDB.updatePendingScan(item.id, { status: "syncing" });
        const data = await uploadCompressedScan(
          item.blob,
          item.mimeType,
          item.locationLabel,
          item.subjectType || "insect"
        );
        await window.WCPPIdentifyOfflineDB.removePendingScan(item.id);
        await window.WCPPIdentifyOfflineDB.cacheResult({
          id: data.id || "synced-" + Date.now(),
          subjectType: data.subjectType || item.subjectType || "insect",
          photoUrl: data.photoUrl,
          locationLabel: data.locationLabel,
          matchedTaxaUrl: data.matchedTaxaUrl,
          result: data.result,
        }).catch(() => {});
        if (data.quota) {
          state.quota = data.quota;
          renderQuotaPill();
        }
        renderDiscoveryCard(data, data.photoUrl || URL.createObjectURL(item.blob));
        syncedCount++;
      } catch (err) {
        if (err.status === 429 || err.status === 401) {
          await window.WCPPIdentifyOfflineDB.updatePendingScan(item.id, {
            status: "failed",
            error: err.message,
          });
          break;
        }
        await window.WCPPIdentifyOfflineDB.updatePendingScan(item.id, {
          status: "failed",
          error: err.message || "Retry later",
        });
      }
    }

    state.isSyncingQueue = false;
    await renderPendingQueue();
    if (syncedCount > 0) {
      setStatus(`Synced ${syncedCount} queued ${syncedCount === 1 ? "scan" : "scans"} from your offline queue.`, "success");
      if (state.quota?.canSaveHistory) loadHistory();
    }
  }

  function renderHistoryGrid(items, isOfflineFallback) {
    if (!els.historyGrid) return;
    const totalsEl = document.getElementById("idHistoryTotals");
    if (totalsEl) {
      if (items.length) {
        const insects = items.filter((i) => (i.subjectType || "insect") === "insect").length;
        const plants = items.filter((i) => i.subjectType === "plant").length;
        totalsEl.textContent = `${insects} insect${insects === 1 ? "" : "s"} · ${plants} plant${plants === 1 ? "" : "s"} found`;
        totalsEl.hidden = false;
      } else {
        totalsEl.hidden = true;
      }
    }
    const filtered =
      state.historyFilter === "all"
        ? items
        : items.filter((i) => (i.subjectType || "insect") === state.historyFilter);

    if (!filtered.length) {
      els.historyGrid.innerHTML = `<p class="id-empty">No saved sightings yet${state.historyFilter !== "all" ? " in this category" : ""}. Snap your first photo above to start your Field Log.</p>`;
      return;
    }

    els.historyGrid.innerHTML = filtered
      .map((item) => {
        const taxon = item.result?.identification || {};
        const subj = item.subjectType === "plant" ? "Plant" : "Insect";
        return `
          <article class="id-history-card" data-history-id="${escapeHtml(item.id)}">
            ${
              item.photoUrl
                ? `<img class="id-history-card__img" src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(taxon.common_name || "Field sighting")}" loading="lazy">`
                : `<div class="id-history-card__img id-history-card__img--placeholder">Saved Offline</div>`
            }
            <div class="id-history-card__body">
              <div class="id-history-card__top">
                <strong>${escapeHtml(taxon.common_name || "Unknown")}</strong>
                <span class="id-pill id-pill--role">${escapeHtml(subj)}</span>
              </div>
              <p class="id-history-card__sci"><em>${escapeHtml(taxon.scientific_name || "")}</em></p>
              <p class="id-history-card__meta">${escapeHtml(formatDate(item.createdAt))}${item.locationLabel ? " · " + escapeHtml(item.locationLabel) : ""}</p>
              <div class="id-history-card__actions">
                <button type="button" class="id-btn id-btn--secondary id-btn--sm" data-view-history="${escapeHtml(item.id)}">View Card</button>
                ${
                  !isOfflineFallback
                    ? `<button type="button" class="id-btn id-btn--ghost id-btn--sm" data-delete-history="${escapeHtml(item.id)}">Delete</button>`
                    : ""
                }
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    els.historyGrid.querySelectorAll("[data-view-history]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-view-history");
        const found = items.find((i) => i.id === id);
        if (found) {
          renderDiscoveryCard(found, found.photoUrl);
          els.resultSection?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    els.historyGrid.querySelectorAll("[data-delete-history]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-delete-history");
        if (!confirm("Remove this sighting from your Field Log?")) return;
        const res = await fetch("/api/identify/" + encodeURIComponent(id), {
          method: "DELETE",
          credentials: "same-origin",
        });
        if (res.ok) {
          await window.WCPPIdentifyOfflineDB.removeCachedResult(id).catch(() => {});
          loadHistory();
        }
      });
    });
  }

  async function loadHistory() {
    if (!els.historySection) return;
    if (!state.quota?.canSaveHistory) {
      els.historySection.hidden = false;
      if (els.historyUpsell) els.historyUpsell.hidden = false;
      if (els.historyGrid) els.historyGrid.innerHTML = "";
      return;
    }

    els.historySection.hidden = false;
    if (els.historyUpsell) els.historyUpsell.hidden = true;

    if (!navigator.onLine) {
      const cached = await window.WCPPIdentifyOfflineDB.listCachedResults().catch(() => []);
      state.history = cached;
      state.isOfflineHistory = true;
      renderHistoryGrid(cached, true);
      return;
    }

    try {
      const res = await fetch("/api/identify/history?limit=40", {
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error("Failed to load history");
      const data = await res.json();
      state.history = data.items || [];
      state.isOfflineHistory = false;
      renderHistoryGrid(state.history, false);
      for (const item of state.history.slice(0, 20)) {
        window.WCPPIdentifyOfflineDB.cacheResult(item).catch(() => {});
      }
    } catch {
      const cached = await window.WCPPIdentifyOfflineDB.listCachedResults().catch(() => []);
      state.history = cached;
      state.isOfflineHistory = true;
      renderHistoryGrid(cached, true);
    }
  }

  async function initSessionAndQuota() {
    try {
      const res = await fetch("/api/identify/quota", { credentials: "same-origin" });
      if (res.status === 401) {
        state.user = null;
        if (els.authGate) els.authGate.hidden = false;
        if (els.capturePanel) els.capturePanel.hidden = true;
        return;
      }
      if (res.ok) {
        const data = await res.json();
        state.user = { signedIn: true };
        state.quota = data.quota;
        if (els.authGate) els.authGate.hidden = true;
        if (els.capturePanel) els.capturePanel.hidden = false;
        renderQuotaPill();
        await renderPendingQueue();
        await loadHistory();
        if (navigator.onLine) syncPendingQueue();
      }
    } catch {
      const cached = await window.WCPPIdentifyOfflineDB.listCachedResults().catch(() => []);
      if (cached.length) {
        state.user = { signedIn: true };
        state.history = cached;
        state.isOfflineHistory = true;
        if (els.authGate) els.authGate.hidden = true;
        if (els.capturePanel) els.capturePanel.hidden = false;
        renderHistoryGrid(cached, true);
      }
      await renderPendingQueue();
    }
  }

  function init() {
    els.modeInsectBtn = $("modeInsectBtn");
    els.modePlantBtn = $("modePlantBtn");
    els.captureHeading = $("idCaptureHeading");
    els.cameraBtnLabel = $("idCameraBtnLabel");
    els.dropzone = $("idDropzone");
    els.offlineBanner = $("idOfflineBanner");
    els.authGate = $("idAuthGate");
    els.capturePanel = $("idCapturePanel");
    els.quotaPill = $("idQuotaPill");
    els.cameraInput = $("idCameraInput");
    els.galleryInput = $("idGalleryInput");
    els.locationInput = $("idLocationInput");
    els.statusBox = $("idStatusBox");
    els.pendingSection = $("idPendingSection");
    els.resultSection = $("idResultSection");
    els.historySection = $("idHistorySection");
    els.historyUpsell = $("idHistoryUpsell");
    els.historyGrid = $("idHistoryGrid");

    const params = new URLSearchParams(window.location.search);
    setMode(params.get("mode") === "plant" ? "plant" : "insect");

    if (els.modeInsectBtn) els.modeInsectBtn.addEventListener("click", () => setMode("insect"));
    if (els.modePlantBtn) els.modePlantBtn.addEventListener("click", () => setMode("plant"));

    document.querySelectorAll("[data-history-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.historyFilter = btn.getAttribute("data-history-filter") || "all";
        document.querySelectorAll("[data-history-filter]").forEach((b) => {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        renderHistoryGrid(state.history, state.isOfflineHistory);
      });
    });

    if (els.dropzone) {
      els.dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        els.dropzone.classList.add("is-dragover");
      });
      els.dropzone.addEventListener("dragleave", () => {
        els.dropzone.classList.remove("is-dragover");
      });
      els.dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        els.dropzone.classList.remove("is-dragover");
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handleFileSelected(file);
      });
    }

    updateNetworkBanner();
    window.addEventListener("online", () => {
      updateNetworkBanner();
      syncPendingQueue();
    });
    window.addEventListener("offline", updateNetworkBanner);

    if (els.cameraInput) {
      els.cameraInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        handleFileSelected(file);
      });
    }
    if (els.galleryInput) {
      els.galleryInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        handleFileSelected(file);
      });
    }

    initSessionAndQuota();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
