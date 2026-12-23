/* =========================================================================
   West Coast Plant Project (plantproject.ca)
   Curator Admin Engine, IndexedDB Override Layer & Citation Tool
   ========================================================================= */
(function (global) {
    "use strict";

    if (global.WCPPAdmin) return;

    const DB_NAME = "wcpp_curator_db";
    const DB_VERSION = 1;
    const STORE_NAME = "overrides";
    const LS_PASS_KEY = "wcpp_curator_passhash_v1";
    const SS_AUTH_KEY = "wcpp_curator_unlocked_v1";
    const LS_STAY_KEY = "wcpp_curator_stay_v1";
    const LS_GH_REPO = "wcpp_gh_repo";
    const LS_GH_BRANCH = "wcpp_gh_branch";
    const LS_GH_TOKEN = "wcpp_gh_token";
    const SS_GH_TOKEN = "wcpp_gh_token_session";
    const LS_AUTOSAVE_KEY = "wcpp_curator_autosave_v1";

    // Deterministic string hash that works in non-HTTPS contexts (localhost, file://, https)
    function hashStr(str) {
        let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
        for (let i = 0; i < str.length; i++) {
            const ch = str.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 2654435761);
            h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
    }

    const DEFAULT_HASH = "2dcf4s7k8vc";

    let _db = null;
    let _overrides = {}; // Pending local edits: { [datasetKey]: { patches: {}, added: [], deleted: [], addedColumns: [], fullReplace?: [] } }
    let _serverOverrides = {}; // Live D1-saved edits loaded from /api/curator/overrides
    let _pendingLog = []; // Metadata for consolidated "What's New" entries
    let _autoSaveTimer = null;
    let _savedBadgeTimer = null;
    let _saveState = "idle"; // "idle" | "saving" | "saved" | "error"
    let _modalEl = null;
    let _failedAttempts = 0;
    let _lockoutUntil = 0;

    function isAutoSaveEnabled() {
        try { return localStorage.getItem(LS_AUTOSAVE_KEY) !== "0"; } catch (_) { return true; }
    }

    function setAutoSaveEnabled(enabled) {
        try { localStorage.setItem(LS_AUTOSAVE_KEY, enabled ? "1" : "0"); } catch (_) {}
    }

    function currentPageFile() {
        try {
            const p = (global.location && global.location.pathname) || "";
            const seg = p.split("/").filter(Boolean).pop();
            return seg || "index.html";
        } catch (_) {
            return "plants.html";
        }
    }

    async function loadServerOverrides() {
        try {
            const res = await fetch("/api/curator/overrides", { cache: "no-store" });
            if (!res.ok) return;
            const data = await res.json();
            if (data && data.overrides && typeof data.overrides === "object") {
                _serverOverrides = data.overrides;
            }
        } catch (_) {}
    }

    function mergeBucketInMemory(base, incoming) {
        const b = base || emptyBucket();
        if (Array.isArray(incoming.fullReplace)) {
            return {
                patches: {},
                added: [],
                deleted: [],
                addedColumns: Array.from(new Set([...(b.addedColumns || []), ...(incoming.addedColumns || [])])),
                fullReplace: incoming.fullReplace.slice()
            };
        }
        const out = {
            patches: Object.assign({}, b.patches || {}),
            added: (b.added || []).slice(),
            deleted: Array.from(new Set([...(b.deleted || []), ...(incoming.deleted || [])])),
            addedColumns: Array.from(new Set([...(b.addedColumns || []), ...(incoming.addedColumns || [])])),
            fullReplace: Array.isArray(b.fullReplace) ? b.fullReplace.slice() : null
        };
        Object.entries(incoming.patches || {}).forEach(([k, v]) => {
            out.patches[k] = Object.assign({}, out.patches[k] || {}, v);
        });
        (incoming.added || []).forEach(rec => {
            const key = String(rec.URL_Slug || rec.id || rec.name || "");
            const idx = key ? out.added.findIndex(r => String(r.URL_Slug || r.id || r.name || "") === key) : -1;
            if (idx >= 0) out.added[idx] = Object.assign({}, out.added[idx], rec);
            else out.added.push(rec);
        });
        if (incoming.deleted && incoming.deleted.length) {
            const delSet = new Set(incoming.deleted.map(String));
            out.added = out.added.filter(r => !delSet.has(String(r.URL_Slug || r.id || r.name || "")));
        }
        return out;
    }

    async function clearAllLocalOverrides() {
        _overrides = {};
        if (_db) {
            await new Promise((resolve) => {
                try {
                    const tx = _db.transaction(STORE_NAME, "readwrite");
                    tx.objectStore(STORE_NAME).clear();
                    tx.oncomplete = resolve;
                    tx.onerror = resolve;
                } catch (_) { resolve(); }
            });
        } else {
            try { localStorage.removeItem("wcpp_curator_fallback_v1"); } catch (_) {}
        }
    }

    function recordPendingLog(entry) {
        if (!entry || !entry.datasetKey) return;
        _pendingLog.push(Object.assign({ page: currentPageFile() }, entry));
    }

    function scheduleAutoSave() {
        if (!isAutoSaveEnabled() || !isServerAdmin()) return;
        if (countAllChanges() === 0) return;
        clearTimeout(_autoSaveTimer);
        _autoSaveTimer = setTimeout(() => {
            saveAllPendingToCloud();
        }, 900);
    }

    async function saveAllPendingToCloud() {
        if (_saveState === "saving") return false;
        if (countAllChanges() === 0) return true;
        if (!isServerAdmin()) return false;

        clearTimeout(_autoSaveTimer);
        clearTimeout(_savedBadgeTimer);
        _saveState = "saving";
        renderFloatingDock();

        const snapshotChanges = structuredClone(_overrides);
        const snapshotLog = _pendingLog.slice();

        try {
            const res = await fetch("/api/curator/save", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ changes: snapshotChanges, logEntries: snapshotLog })
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            // Promote saved edits into _serverOverrides so UI stays updated
            Object.entries(snapshotChanges).forEach(([dk, b]) => {
                _serverOverrides[dk] = mergeBucketInMemory(_serverOverrides[dk], b);
            });
            _pendingLog = [];
            await clearAllLocalOverrides();

            _saveState = "saved";
            syncUIState();
            global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { savedToCloud: true, loggedIn: isLoggedIn() } }));

            _savedBadgeTimer = setTimeout(() => {
                if (_saveState === "saved") {
                    _saveState = "idle";
                    renderFloatingDock();
                }
            }, 2400);
            return true;
        } catch (err) {
            console.warn("Curator auto-save failed:", err);
            _saveState = "error";
            renderFloatingDock();
            showAdminToast("⚠ Cloud save failed — click Save Now or verify you are signed in as Admin.");
            return false;
        }
    }

    function getGhToken() {
        return sessionStorage.getItem(SS_GH_TOKEN) || localStorage.getItem(LS_GH_TOKEN) || "";
    }

    function emptyBucket() {
        return { patches: {}, added: [], deleted: [], addedColumns: [] };
    }

    function openDatabase() {
        return new Promise((resolve) => {
            if (!global.indexedDB) {
                try {
                    const fallback = JSON.parse(localStorage.getItem("wcpp_curator_fallback_v1") || "{}");
                    _overrides = fallback && typeof fallback === "object" ? fallback : {};
                } catch (_) { _overrides = {}; }
                resolve(null);
                return;
            }
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = function (e) {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: "datasetKey" });
                }
            };
            req.onsuccess = function (e) {
                _db = e.target.result;
                const tx = _db.transaction(STORE_NAME, "readonly");
                const store = tx.objectStore(STORE_NAME);
                const getAllReq = store.getAll();
                getAllReq.onsuccess = function () {
                    const rows = getAllReq.result || [];
                    rows.forEach(item => {
                        if (item && item.datasetKey) {
                            _overrides[item.datasetKey] = Object.assign(emptyBucket(), item.data || {});
                        }
                    });
                    resolve(_db);
                };
                getAllReq.onerror = function () { resolve(_db); };
            };
            req.onerror = function () { resolve(null); };
        });
    }

    function persistBucket(datasetKey) {
        const payload = _overrides[datasetKey] || emptyBucket();
        return new Promise((resolve) => {
            if (!_db) {
                try {
                    localStorage.setItem("wcpp_curator_fallback_v1", JSON.stringify(_overrides));
                } catch (_) {}
                resolve();
                return;
            }
            const tx = _db.transaction(STORE_NAME, "readwrite");
            tx.objectStore(STORE_NAME).put({ datasetKey, data: payload });
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        });
    }

    function getBucket(datasetKey) {
        if (!_overrides[datasetKey]) _overrides[datasetKey] = emptyBucket();
        return _overrides[datasetKey];
    }

    function getEffectiveBucket(datasetKey) {
        const srv = _serverOverrides[datasetKey];
        const loc = _overrides[datasetKey];
        if (!srv && !loc) return emptyBucket();
        if (!loc) return mergeBucketInMemory(emptyBucket(), srv);
        if (!srv) return mergeBucketInMemory(emptyBucket(), loc);
        return mergeBucketInMemory(srv, loc);
    }

    function isServerAdmin() {
        return Boolean(global.__WCPP_SESSION__ && global.__WCPP_SESSION__.role === "ADMIN");
    }

    function isLoggedIn() {
        try {
            if (localStorage.getItem(LS_STAY_KEY) === "1" || sessionStorage.getItem(SS_AUTH_KEY) === "1") {
                return true;
            }
        } catch (_) {}
        return isServerAdmin();
    }

    function verifyPassphrase(pass) {
        if (isServerAdmin()) return true;
        if (!pass) return false;
        let storedHash = DEFAULT_HASH;
        try {
            storedHash = localStorage.getItem(LS_PASS_KEY) || DEFAULT_HASH;
        } catch (_) {}
        return hashStr(String(pass)) === storedHash;
    }

    function setLoggedIn(active, stay) {
        const nextActive = Boolean(active);
        if (nextActive) {
            try {
                sessionStorage.setItem(SS_AUTH_KEY, "1");
                if (stay) localStorage.setItem(LS_STAY_KEY, "1");
                else localStorage.removeItem(LS_STAY_KEY);
            } catch (_) {}
        } else {
            try {
                sessionStorage.removeItem(SS_AUTH_KEY);
                localStorage.removeItem(LS_STAY_KEY);
                sessionStorage.removeItem(SS_GH_TOKEN);
            } catch (_) {}
        }
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { loggedIn: nextActive } }));
    }

    function countDatasetChanges(datasetKey) {
        const b = _overrides[datasetKey];
        if (!b) return 0;
        let c = Object.keys(b.patches || {}).length + (b.added || []).length + (b.deleted || []).length + (b.addedColumns || []).length;
        if (Array.isArray(b.fullReplace)) c += 1;
        return c;
    }

    function countAllChanges() {
        return Object.keys(_overrides).reduce((sum, k) => sum + countDatasetChanges(k), 0);
    }

    function syncUIState() {
        const active = isLoggedIn();
        const stateKey = active ? "1" : "0";
        if (document.body) {
            document.body.classList.toggle("curator-mode", active);
            document.body.classList.toggle("curator-unlocked", active);
        }
        const headerBtn = document.getElementById("headerCuratorBtn");
        if (headerBtn && headerBtn.dataset.curatorState !== stateKey) {
            headerBtn.dataset.curatorState = stateKey;
            headerBtn.classList.toggle("curator-active", active);
            headerBtn.innerHTML = active
                ? `<span aria-hidden="true">●</span><span class="btn-label-desktop">Curator ON</span>`
                : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg><span class="btn-label-desktop">Curator</span>`;
        }
        const mobileBtn = document.getElementById("mobileCuratorBtn");
        if (mobileBtn && mobileBtn.dataset.curatorState !== stateKey) {
            mobileBtn.dataset.curatorState = stateKey;
            mobileBtn.textContent = active ? "● Curator ON (Settings)" : "Curator Login";
        }
        const ddBtn = document.getElementById("desktopDdCuratorBtn");
        if (ddBtn && ddBtn.dataset.curatorState !== stateKey) {
            ddBtn.dataset.curatorState = stateKey;
            ddBtn.innerHTML = active
                ? `<span>● Curator ON (Settings)</span><span>⚙</span>`
                : `<span>Curator Login</span><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
        }
        renderFloatingDock();
    }

    function renderFloatingDock() {
        if (!document.body) return;
        let dock = document.getElementById("wcppCuratorDock");
        if (!isLoggedIn()) {
            if (dock) dock.remove();
            document.body.classList.remove("curator-dock-collapsed");
            return;
        }
        if (!dock) {
            dock = document.createElement("div");
            dock.id = "wcppCuratorDock";
            dock.className = "curator-floating-bar";
            document.body.appendChild(dock);
        }
        let savedCollapsed = null;
        try { savedCollapsed = sessionStorage.getItem("wcpp_curator_dock_collapsed"); } catch (_) {}
        const isCollapsed = savedCollapsed !== null
            ? savedCollapsed === "1"
            : (typeof window !== "undefined" && window.innerWidth <= 640);
        dock.classList.toggle("is-collapsed", isCollapsed);
        document.body.classList.toggle("curator-dock-collapsed", isCollapsed);

        const changeCount = countAllChanges();
        let statusPillHtml = "";
        if (_saveState === "saving") {
            statusPillHtml = ` <span class="curator-change-count">Saving…</span>`;
        } else if (_saveState === "saved") {
            statusPillHtml = ` <span class="curator-change-count">✓ Saved</span>`;
        } else if (_saveState === "error" && changeCount > 0) {
            statusPillHtml = ` <span class="curator-change-count" style="background:#fef2f2;color:#b91c1c;">${changeCount} unsaved</span>`;
        } else if (changeCount > 0) {
            statusPillHtml = ` <span class="curator-change-count">${changeCount} edit${changeCount === 1 ? "" : "s"}</span>`;
        }
        const saveBtnHtml = (changeCount > 0 && isServerAdmin() && _saveState !== "saving")
            ? `<button type="button" class="curator-btn" id="dockSaveNowBtn">${_saveState === "error" ? "Retry Save" : "Save"}</button>`
            : "";

        const isMenuOpen = dock.classList.contains("is-menu-open");
        const isEditingText = Boolean(window.WCPPSiteEditor && window.WCPPSiteEditor.isTextEditMode && window.WCPPSiteEditor.isTextEditMode());
        const canEditLayout = Boolean(window.WCPPLayoutGrid && typeof window.WCPPLayoutGrid.isSupportedPage === "function" && window.WCPPLayoutGrid.isSupportedPage());
        const isEditingLayout = Boolean(canEditLayout && window.WCPPLayoutGrid.isEditMode && window.WCPPLayoutGrid.isEditMode());
        const isEditingStudio = isEditingLayout || isEditingText;
        dock.innerHTML = `
            <div class="wcpp-curator-menu" id="wcppCuratorMenu" role="menu" ${isMenuOpen ? "" : "hidden"}>
                ${saveBtnHtml ? `<div class="wcpp-cm-row">${saveBtnHtml}</div>` : ""}
                <button type="button" class="wcpp-cm-item ${isEditingStudio ? "is-active" : ""}" id="dockEditStudioBtn" role="menuitem" aria-pressed="${isEditingStudio}">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
                    <span>${isEditingStudio ? "Done Page Studio" : (canEditLayout ? "Edit Page Studio" : "Edit Page Text")}</span>
                </button>
                <button type="button" class="wcpp-cm-item" id="dockPageSettingsBtn" role="menuitem">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                    <span>Page Settings</span>
                </button>
                <button type="button" class="wcpp-cm-item" id="dockLocksBtn" role="menuitem">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    <span>Page Locks</span>
                </button>
                <a href="admin.html" class="wcpp-cm-item" role="menuitem">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
                    <span>Data Studio</span>
                </a>
                <button type="button" class="wcpp-cm-item" id="dockSettingsBtn" role="menuitem">
                    <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="3"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"/></svg>
                    <span>Curator Settings</span>
                </button>
                <div class="wcpp-cm-divider"></div>
                <button type="button" class="wcpp-cm-item is-danger" id="dockLogoutBtn" role="menuitem">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                    <span>Lock Curator</span>
                </button>
            </div>
            <button type="button" class="wcpp-curator-fab" id="dockCollapseBtn" aria-expanded="${isMenuOpen}" aria-haspopup="menu" title="Curator Tools">
                <span class="wcpp-curator-dot" aria-hidden="true"></span>
                <span>Curator</span>${statusPillHtml}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="${isMenuOpen ? "6 9 12 15 18 9" : "18 15 12 9 6 15"}"/></svg>
            </button>
        `;
        const closeMenu = () => {
            dock.classList.remove("is-menu-open");
            const m = dock.querySelector("#wcppCuratorMenu");
            if (m) m.hidden = true;
            const btn = dock.querySelector("#dockCollapseBtn");
            if (btn) btn.setAttribute("aria-expanded", "false");
        };
        const saveNowBtn = dock.querySelector("#dockSaveNowBtn");
        if (saveNowBtn) saveNowBtn.onclick = () => { closeMenu(); saveAllPendingToCloud(); };
        dock.querySelector("#dockEditStudioBtn").onclick = () => {
            closeMenu();
            if (canEditLayout && window.WCPPLayoutGrid && typeof window.WCPPLayoutGrid.toggleEditMode === "function") {
                window.WCPPLayoutGrid.toggleEditMode();
            } else if (window.WCPPSiteEditor && typeof window.WCPPSiteEditor.toggleTextEditMode === "function") {
                window.WCPPSiteEditor.toggleTextEditMode();
            }
        };
        dock.querySelector("#dockPageSettingsBtn").onclick = () => {
            closeMenu();
            if (window.WCPPSiteEditor && typeof window.WCPPSiteEditor.openPageSettings === "function") {
                window.WCPPSiteEditor.openPageSettings();
            }
        };
        dock.querySelector("#dockLocksBtn").onclick = () => {
            closeMenu();
            const expandLockBtn = document.querySelector('.wcpp-admin-lockbar [data-alb="expand"], .wcpp-admin-lockbar [data-alb="collapse"]');
            if (expandLockBtn) expandLockBtn.click();
        };
        dock.querySelector("#dockSettingsBtn").onclick = () => { closeMenu(); openLoginModal(); };
        dock.querySelector("#dockLogoutBtn").onclick = () => { closeMenu(); logout(); };
        dock.querySelector("#dockCollapseBtn").onclick = (ev) => {
            ev.stopPropagation();
            dock.classList.toggle("is-menu-open");
            renderFloatingDock();
        };
        if (!window._wcppCuratorMenuSyncBound) {
            window._wcppCuratorMenuSyncBound = true;
            window.addEventListener("wcpp:text-edit-mode-changed", () => renderFloatingDock());
            document.addEventListener("click", (ev) => {
                if (dock.classList.contains("is-menu-open") && !dock.contains(ev.target)) {
                    closeMenu();
                }
            });
        }
    }

    function logout() {
        setLoggedIn(false, false);
        showAdminToast("Curator Mode locked.");
    }

    function showAdminToast(msg) {
        const existing = document.getElementById("toast");
        if (existing) {
            existing.textContent = msg;
            existing.classList.add("show");
            clearTimeout(existing._tid);
            existing._tid = setTimeout(() => existing.classList.remove("show"), 2600);
            return;
        }
        let el = document.getElementById("wcppAdminToast");
        if (!el) {
            el = document.createElement("div");
            el.id = "wcppAdminToast";
            el.style.cssText = "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#166534;color:#fff;padding:10px 20px;border-radius:999px;font-weight:800;font-size:0.9rem;z-index:3500;box-shadow:0 8px 24px rgba(0,0,0,0.25);";
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.style.display = "block";
        clearTimeout(el._tid);
        el._tid = setTimeout(() => { el.style.display = "none"; }, 2600);
    }

    function escapeHTML(str) {
        return String(str == null ? "" : str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function closeModal() {
        if (_modalEl) {
            _modalEl.remove();
            _modalEl = null;
        }
    }

    function createModalShell(title, bodyHtml, footerHtml, wide = false) {
        closeModal();
        const backdrop = document.createElement("div");
        backdrop.className = "wcpp-modal-backdrop";
        backdrop.innerHTML = `
            <div class="wcpp-modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">
                <div class="wcpp-modal-header">
                    <h2>${title}</h2>
                    <button type="button" class="wcpp-modal-close" aria-label="Close"><svg width='14' height='14' viewBox='0 0 20 20' fill='none' stroke='currentColor' stroke-width='2' aria-hidden='true'><path d='M5 5l10 10M15 5 5 15'/></svg></button>
                </div>
                <div class="wcpp-modal-body">${bodyHtml}</div>
                <div class="wcpp-modal-footer">${footerHtml}</div>
            </div>
        `;
        backdrop.querySelector(".wcpp-modal-close").onclick = closeModal;
        backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });
        document.body.appendChild(backdrop);
        _modalEl = backdrop;
        return backdrop;
    }

    // =====================================================================
    // OVERRIDE MERGING & PERSISTENCE API
    // =====================================================================
    function applyBucketToRecords(b, baseRecords, idField = "URL_Slug") {
        if (!b) return Array.isArray(baseRecords) ? baseRecords.slice() : [];
        const source = Array.isArray(b.fullReplace) ? b.fullReplace : (Array.isArray(baseRecords) ? baseRecords : []);
        const deletedSet = new Set((b.deleted || []).map(String));
        const extraCols = Array.isArray(b.addedColumns) ? b.addedColumns : [];

        const out = [];
        const seenIds = new Set();

        for (let i = 0; i < source.length; i++) {
            const raw = source[i];
            const idVal = String(raw[idField] || raw.id || raw.name || `row-${i}`);
            if (deletedSet.has(idVal)) continue;
            seenIds.add(idVal);

            const rec = Object.assign({}, raw);
            extraCols.forEach(c => { if (!(c in rec)) rec[c] = ""; });
            if (b.patches && b.patches[idVal]) {
                Object.assign(rec, b.patches[idVal]);
            }
            out.push(rec);
        }

        if (Array.isArray(b.added)) {
            b.added.forEach((rawAdded, idx) => {
                const idVal = String(rawAdded[idField] || rawAdded.id || rawAdded.name || `added-${idx}`);
                if (deletedSet.has(idVal) || seenIds.has(idVal)) return;
                const rec = Object.assign({}, rawAdded);
                extraCols.forEach(c => { if (!(c in rec)) rec[c] = ""; });
                if (b.patches && b.patches[idVal]) {
                    Object.assign(rec, b.patches[idVal]);
                }
                out.push(rec);
            });
        }

        return out;
    }

    function applyOverrides(datasetKey, baseRecords, idField = "URL_Slug") {
        const afterServer = _serverOverrides[datasetKey]
            ? applyBucketToRecords(_serverOverrides[datasetKey], baseRecords, idField)
            : (Array.isArray(baseRecords) ? baseRecords : []);
        const localBucket = _overrides[datasetKey];
        if (!localBucket) return afterServer;
        return applyBucketToRecords(localBucket, afterServer, idField);
    }

    async function savePatch(datasetKey, recordId, fieldUpdates) {
        const b = getBucket(datasetKey);
        const key = String(recordId);
        b.patches[key] = Object.assign({}, b.patches[key] || {}, fieldUpdates);
        recordPendingLog({
            datasetKey,
            recordId: key,
            label: key,
            fields: Object.keys(fieldUpdates || {}),
            action: "update"
        });
        await persistBucket(datasetKey);
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        scheduleAutoSave();
    }

    async function savePatchBatch(datasetKey, patchesByRecordId) {
        const entries = Object.entries(patchesByRecordId || {});
        if (!entries.length) return { ok: true, count: 0, cloudSaved: true };
        const b = getBucket(datasetKey);
        const fieldSet = new Set();
        entries.forEach(([recordId, fieldUpdates]) => {
            const key = String(recordId);
            b.patches[key] = Object.assign({}, b.patches[key] || {}, fieldUpdates);
            Object.keys(fieldUpdates || {}).forEach(f => fieldSet.add(f));
        });
        recordPendingLog({
            datasetKey,
            recordId: `bulk:${entries.length}`,
            label: `${entries.length} records`,
            fields: Array.from(fieldSet),
            action: "update"
        });
        await persistBucket(datasetKey);
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        let cloudSaved = false;
        if (isServerAdmin()) {
            cloudSaved = await saveAllPendingToCloud();
        } else {
            scheduleAutoSave();
        }
        return { ok: true, count: entries.length, cloudSaved };
    }

    async function revertPatchField(datasetKey, recordId, colKey) {
        const b = getBucket(datasetKey);
        const key = String(recordId);
        if (b.patches[key]) {
            delete b.patches[key][colKey];
            if (Object.keys(b.patches[key]).length === 0) delete b.patches[key];
            await persistBucket(datasetKey);
            syncUIState();
            global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        }
    }

    async function addRecord(datasetKey, record) {
        const b = getBucket(datasetKey);
        b.added.push(record);
        const recId = String((record && (record.URL_Slug || record.id || record.name)) || "new-entry");
        recordPendingLog({
            datasetKey,
            recordId: recId,
            label: String((record && (record.Common_Name || record.Botanical_Name || recId)) || recId),
            action: "add"
        });
        await persistBucket(datasetKey);
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        scheduleAutoSave();
    }

    async function savePatchBatch(datasetKey, patchesByRecordId) {
        const entries = Object.entries(patchesByRecordId || {});
        if (!entries.length) return { ok: true, count: 0, cloudSaved: true };
        const b = getBucket(datasetKey);
        const fieldSet = new Set();
        entries.forEach(([recordId, fieldUpdates]) => {
            const key = String(recordId);
            b.patches[key] = Object.assign({}, b.patches[key] || {}, fieldUpdates);
            Object.keys(fieldUpdates || {}).forEach(f => fieldSet.add(f));
        });
        recordPendingLog({
            datasetKey,
            recordId: `bulk:${entries.length}`,
            label: `${entries.length} records`,
            fields: Array.from(fieldSet),
            action: "update"
        });
        await persistBucket(datasetKey);
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        let cloudSaved = false;
        if (isServerAdmin()) {
            cloudSaved = await saveAllPendingToCloud();
        } else {
            scheduleAutoSave();
        }
        return { ok: true, count: entries.length, cloudSaved };
    }

    async function deleteRecord(datasetKey, recordId) {
        const b = getBucket(datasetKey);
        const key = String(recordId);
        if (!b.deleted.includes(key)) b.deleted.push(key);
        b.added = (b.added || []).filter(r => String(r.URL_Slug || r.id || r.name || "") !== key);
        recordPendingLog({
            datasetKey,
            recordId: key,
            label: key,
            action: "delete"
        });
        await persistBucket(datasetKey);
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        scheduleAutoSave();
    }

    async function savePatchBatch(datasetKey, patchesByRecordId) {
        const entries = Object.entries(patchesByRecordId || {});
        if (!entries.length) return { ok: true, count: 0, cloudSaved: true };
        const b = getBucket(datasetKey);
        const fieldSet = new Set();
        entries.forEach(([recordId, fieldUpdates]) => {
            const key = String(recordId);
            b.patches[key] = Object.assign({}, b.patches[key] || {}, fieldUpdates);
            Object.keys(fieldUpdates || {}).forEach(f => fieldSet.add(f));
        });
        recordPendingLog({
            datasetKey,
            recordId: `bulk:${entries.length}`,
            label: `${entries.length} records`,
            fields: Array.from(fieldSet),
            action: "update"
        });
        await persistBucket(datasetKey);
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        let cloudSaved = false;
        if (isServerAdmin()) {
            cloudSaved = await saveAllPendingToCloud();
        } else {
            scheduleAutoSave();
        }
        return { ok: true, count: entries.length, cloudSaved };
    }

    async function addColumn(datasetKey, colName) {
        const b = getBucket(datasetKey);
        if (!b.addedColumns.includes(colName)) {
            b.addedColumns.push(colName);
            recordPendingLog({
                datasetKey,
                recordId: colName,
                label: colName,
                action: "column"
            });
            await persistBucket(datasetKey);
            syncUIState();
            global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
            scheduleAutoSave();
        }
    }

    async function setFullReplace(datasetKey, recordsArray) {
        const b = getBucket(datasetKey);
        b.fullReplace = recordsArray;
        b.patches = {};
        b.added = [];
        b.deleted = [];
        recordPendingLog({
            datasetKey,
            recordId: datasetKey,
            label: datasetKey,
            action: "replace"
        });
        await persistBucket(datasetKey);
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        scheduleAutoSave();
    }

    async function savePatchBatch(datasetKey, patchesByRecordId) {
        const entries = Object.entries(patchesByRecordId || {});
        if (!entries.length) return { ok: true, count: 0, cloudSaved: true };
        const b = getBucket(datasetKey);
        const fieldSet = new Set();
        entries.forEach(([recordId, fieldUpdates]) => {
            const key = String(recordId);
            b.patches[key] = Object.assign({}, b.patches[key] || {}, fieldUpdates);
            Object.keys(fieldUpdates || {}).forEach(f => fieldSet.add(f));
        });
        recordPendingLog({
            datasetKey,
            recordId: `bulk:${entries.length}`,
            label: `${entries.length} records`,
            fields: Array.from(fieldSet),
            action: "update"
        });
        await persistBucket(datasetKey);
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
        let cloudSaved = false;
        if (isServerAdmin()) {
            cloudSaved = await saveAllPendingToCloud();
        } else {
            scheduleAutoSave();
        }
        return { ok: true, count: entries.length, cloudSaved };
    }

    async function clearDatasetOverrides(datasetKey) {
        delete _overrides[datasetKey];
        if (_db) {
            await new Promise((resolve) => {
                const tx = _db.transaction(STORE_NAME, "readwrite");
                tx.objectStore(STORE_NAME).delete(datasetKey);
                tx.oncomplete = resolve;
                tx.onerror = resolve;
            });
        } else {
            try { localStorage.setItem("wcpp_curator_fallback_v1", JSON.stringify(_overrides)); } catch (_) {}
        }
        syncUIState();
        global.dispatchEvent(new CustomEvent("wcpp:curator-changed", { detail: { datasetKey, loggedIn: isLoggedIn() } }));
    }

    // =====================================================================
    // CURATOR LOGIN & SETTINGS MODAL
    // =====================================================================
    const EYE_OPEN_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
    const EYE_OFF_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;

    function bindPasswordToggles(modal) {
        if (!modal) return;
        modal.querySelectorAll(".wcpp-pass-toggle[data-target]").forEach(btn => {
            btn.onclick = () => {
                const targetId = btn.getAttribute("data-target");
                const input = modal.querySelector(`#${targetId}`);
                if (!input) return;
                const show = input.type === "password";
                input.type = show ? "text" : "password";
                btn.setAttribute("aria-pressed", show ? "true" : "false");
                btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
                btn.innerHTML = show ? `${EYE_OFF_SVG}<span>Hide</span>` : `${EYE_OPEN_SVG}<span>Show</span>`;
                input.focus();
            };
        });
    }

    const LOCK_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px; flex-shrink:0;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`;
    const UNLOCK_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px; flex-shrink:0;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg>`;
    const TOOLS_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px; flex-shrink:0;"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>`;

    function openLoginModal(onUnlockCallback) {
        const logged = isLoggedIn();
        if (!logged) {
            const modal = createModalShell(
                `${LOCK_SVG} Curator Login`,
                `
                <p class="wcpp-help-text" style="margin:0;">
                    Sign in to unlock inline editing across all plant planners, pest cards, calendars, and resources.
                    Changes save automatically to your browser's local database, and you can export them as JSON or CSV from the Data Studio.
                </p>
                <div class="wcpp-field-group">
                    <label for="curatorPassInput">Curator Passcode</label>
                    <div class="wcpp-pass-wrap">
                        <input type="password" id="curatorPassInput" class="wcpp-input" placeholder="Enter curator passcode..." autofocus />
                        <button type="button" class="wcpp-pass-toggle" data-target="curatorPassInput" aria-pressed="false" aria-label="Show password">${EYE_OPEN_SVG}<span>Show</span></button>
                    </div>
                </div>
                <label style="display:flex; align-items:center; gap:8px; font-size:0.86rem; cursor:pointer;">
                    <input type="checkbox" id="curatorStayCheck" checked />
                    <span>Keep Curator Mode unlocked on this browser</span>
                </label>
                <div id="curatorLoginErr" style="color:#dc2626; font-size:0.84rem; font-weight:800; display:none;"></div>
                `,
                `
                <button type="button" class="wcpp-pill-btn" id="loginCancelBtn">Cancel</button>
                <button type="button" class="wcpp-pill-btn primary" id="loginSubmitBtn" style="display:inline-flex; align-items:center; gap:6px;">${UNLOCK_SVG} Unlock Curator Mode</button>
                `
            );
            bindPasswordToggles(modal);
            modal.querySelector("#loginCancelBtn").onclick = closeModal;
            const doSubmit = () => {
                const err = modal.querySelector("#curatorLoginErr");
                if (Date.now() < _lockoutUntil) {
                    const secs = Math.max(1, Math.ceil((_lockoutUntil - Date.now()) / 1000));
                    err.textContent = `Too many failed attempts. Please wait ${secs}s and try again.`;
                    err.style.display = "block";
                    return;
                }
                const pass = modal.querySelector("#curatorPassInput").value;
                const stay = modal.querySelector("#curatorStayCheck").checked;
                if (verifyPassphrase(pass)) {
                    _failedAttempts = 0;
                    _lockoutUntil = 0;
                    setLoggedIn(true, stay);
                    closeModal();
                    showAdminToast("Curator Mode unlocked!");
                    if (typeof onUnlockCallback === "function") {
                        setTimeout(() => onUnlockCallback(), 60);
                    }
                } else {
                    _failedAttempts += 1;
                    if (_failedAttempts >= 5) {
                        _lockoutUntil = Date.now() + 30000;
                        err.textContent = "Too many failed attempts. Please wait a few seconds and try again.";
                    } else {
                        err.textContent = "Incorrect passcode. Please try again.";
                    }
                    err.style.display = "block";
                }
            };
            modal.querySelector("#loginSubmitBtn").onclick = doSubmit;
            modal.querySelector("#curatorPassInput").addEventListener("keydown", (e) => { if (e.isComposing || e.keyCode === 229) return; if (e.key === "Enter") doSubmit(); });
            return;
        }

        // Logged-in Curator Settings Modal
        const changeCount = countAllChanges();

        const modal = createModalShell(
            `${TOOLS_SVG} Curator Settings`,
            `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:10px 14px; border-radius:12px; background:var(--wcpp-tag-bg);">
                <div>
                    <strong style="color:var(--wcpp-primary);">Status: Active (${changeCount} local override${changeCount === 1 ? "" : "s"})</strong>
                    <div class="wcpp-help-text">Open the full Data Studio to bulk edit, sync Google Sheets, or export datasets.</div>
                </div>
                <a href="admin.html" class="wcpp-pill-btn primary">Open Data Studio →</a>
            </div>
            <div class="wcpp-field-group">
                <label for="cfgNewPass">Change Curator Passcode (leave blank to keep current)</label>
                <div class="wcpp-pass-wrap">
                    <input type="password" id="cfgNewPass" class="wcpp-input" placeholder="Enter new personal passcode..." />
                    <button type="button" class="wcpp-pass-toggle" data-target="cfgNewPass" aria-pressed="false" aria-label="Show password">${EYE_OPEN_SVG}<span>Show</span></button>
                </div>
            </div>
            `,
            `
            <button type="button" class="wcpp-pill-btn danger" id="cfgLogoutBtn" style="display:inline-flex; align-items:center; gap:6px;">${LOCK_SVG} Lock Curator Mode</button>
            <button type="button" class="wcpp-pill-btn" id="cfgCloseBtn">Close</button>
            <button type="button" class="wcpp-pill-btn primary" id="cfgSaveBtn">Save Settings</button>
            `
        );

        bindPasswordToggles(modal);
        modal.querySelector("#cfgLogoutBtn").onclick = () => { closeModal(); logout(); };
        modal.querySelector("#cfgCloseBtn").onclick = closeModal;
        modal.querySelector("#cfgSaveBtn").onclick = () => {
            const newPass = modal.querySelector("#cfgNewPass").value.trim();
            if (newPass) {
                localStorage.setItem(LS_PASS_KEY, hashStr(newPass));
            }
            closeModal();
            showAdminToast("✓ Curator settings saved!");
        };
    }

    // =====================================================================
    // INLINE CELL EDITOR MODAL
    // =====================================================================
    function openCellEditor(opts) {
        const { datasetKey, recordId, recordTitle, colKey, colLabel, currentValue, options, inputType, placeholder, onSave } = opts || {};
        if (!isLoggedIn()) {
            openLoginModal(() => openCellEditor(opts));
            return;
        }
        const b = getBucket(datasetKey);
        const isPatched = Boolean(b.patches[recordId] && colKey in b.patches[recordId]);
        const isSelect = Array.isArray(options) && options.length > 0;
        const isCompactInput = !isSelect && (inputType === "number" || inputType === "text");
        const safeCur = currentValue != null ? String(currentValue) : "";

        const modal = createModalShell(
            `Edit Attribute: ${escapeHTML(colLabel || colKey)}`,
            `
            <div style="font-size:0.86rem; color:var(--wcpp-muted);">
                Editing record: <strong style="color:var(--wcpp-text);">${escapeHTML(recordTitle || recordId)}</strong>
                <span style="opacity:0.75;">(Field key: <code>${escapeHTML(colKey)}</code>)</span>
            </div>
            <div class="wcpp-field-group">
                <label for="cellEditTextarea">Attribute Value</label>
                ${isSelect
                    ? `<select id="cellEditTextarea" class="wcpp-select">${options.map(opt => `<option value="${escapeHTML(opt)}" ${safeCur === String(opt) ? "selected" : ""}>${escapeHTML(opt || "— Unset —")}</option>`).join("")}</select>`
                    : isCompactInput
                        ? `<input type="${inputType === "number" ? "text" : "text"}" inputmode="${inputType === "number" ? "decimal" : "text"}" id="cellEditTextarea" class="wcpp-input" value="${escapeHTML(safeCur)}" placeholder="${escapeHTML(placeholder || "")}" />`
                        : `<textarea id="cellEditTextarea" class="wcpp-textarea" style="min-height:140px;">${escapeHTML(safeCur)}</textarea>`
                }
            </div>
            ${(!isSelect && !isCompactInput) ? `
            <div class="wcpp-field-group" style="margin-top:4px; padding:10px 12px; border:1px solid var(--wcpp-border, #d8e2dc); border-radius:10px; background:var(--wcpp-surface-alt, #f6f9f7);">
                <label for="cellTagInput" style="font-size:0.82rem; font-weight:700; margin-bottom:6px; display:block;">Quick Add Tag</label>
                <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
                    <input type="text" id="cellTagCatInput" list="cellTagCatList" class="wcpp-input" placeholder="Category (optional)" style="flex:1 1 140px; min-width:120px; padding:6px 9px; font-size:0.84rem;" />
                    <datalist id="cellTagCatList"></datalist>
                    <input type="text" id="cellTagInput" class="wcpp-input" placeholder="New tag (e.g. Glossy)" style="flex:2 1 170px; min-width:140px; padding:6px 9px; font-size:0.84rem;" />
                    <button type="button" class="wcpp-pill-btn" id="cellAddTagBtn" style="padding:6px 12px; font-size:0.82rem; white-space:nowrap;">+ Add Tag</button>
                </div>
            </div>
            <p class="wcpp-help-text" style="margin:0;">
                Tip: Use <strong>Quick Add Tag</strong> above to safely append tags without breaking formatting, or edit the text directly (separate multiple items with <code>; </code>).
            </p>
            ` : ""}
            `,
            `
            ${isPatched ? `<button type="button" class="wcpp-pill-btn danger" id="cellRevertBtn">↩ Revert Field</button>` : ""}
            <button type="button" class="wcpp-pill-btn" id="cellCancelBtn">Cancel</button>
            <button type="button" class="wcpp-pill-btn primary" id="cellSaveBtn">Save Change</button>
            `
        );

        modal.querySelector("#cellCancelBtn").onclick = closeModal;
        if (!isSelect) {
            const ta = modal.querySelector("#cellEditTextarea");
            const catInput = modal.querySelector("#cellTagCatInput");
            const catList = modal.querySelector("#cellTagCatList");
            const tagInput = modal.querySelector("#cellTagInput");
            const addBtn = modal.querySelector("#cellAddTagBtn");
            const DEFAULT_FIELD_CATS = {
                Fruit_Seed_Type_Dimensions: ["Fruit Type", "Fruit Colour", "Seed", "Dispersal"],
                Root_Formation: ["Root Type", "Spread", "Depth"],
                Organ_Modifications: ["Stems", "Leaves", "Stipules", "Thorns", "Underground"],
                Allelopathy_Competition_Notes: ["Allelopathy", "Competition", "Spread"],
                Name_Etymology: ["Genus", "Species", "Origin"],
                Leaf_Type_Arrangement: ["Arrangement", "Shape", "Margin", "Texture", "Surface"],
                Stems_Bark_Morphology: ["Bark", "Twigs", "Colour", "Texture"],
                Flower_Inflorescence_Type: ["Inflorescence", "Shape", "Petals", "Colour"],
                Edible_Parts_Flavor: ["Edible Parts", "Flavour", "Preparation", "Harvest"],
                Ethno_Culinary_Food: ["Parts Used", "Preparation", "Storage", "Season"],
                Ethno_Medicinal: ["Parts Used", "Preparation", "Traditional Use"],
                Ethno_Material_Tech: ["Parts Used", "Craft & Use", "Wood & Fibre"],
                Ethno_Ceremonial_Spiritual: ["Tradition", "Parts Used", "Significance"],
                Warnings_Toxicity_Pests: ["Toxicity", "Pets & Livestock", "Lookalikes", "Pests"]
            };
            const refreshCatList = () => {
                if (!catList || !ta) return;
                const val = ta.value || "";
                const kvPart = (val.match(/\s+(?:—|·)\s+([A-Za-z][A-Za-z0-9 &/-]{1,26}:\s*[\s\S]*)$/) || [, val])[1];
                const cats = [];
                kvPart.split(/\s*;\s*/).forEach(seg => {
                    const m = seg.trim().match(/^([A-Za-z][A-Za-z0-9 &/-]{1,26}):\s*\S/);
                    if (m && !cats.includes(m[1].trim())) cats.push(m[1].trim());
                });
                (DEFAULT_FIELD_CATS[colKey] || []).forEach(c => {
                    if (!cats.some(x => x.toLowerCase() === c.toLowerCase())) cats.push(c);
                });
                catList.innerHTML = cats.map(c => `<option value="${escapeHTML(c)}"></option>`).join("");
            };
            refreshCatList();
            const doAddTag = () => {
                const tag = (tagInput.value || "").trim().replace(/^[;,.\s]+|[;,\s]+$/g, "");
                if (!tag) { tagInput.focus(); return; }
                const cat = (catInput.value || "").trim().replace(/:+$/, "");
                const cur = (ta.value || "").trim();
                const isDotTokenList = (s) => s.includes(" · ") && s.split(/\s*·\s*/).every(p => p.trim().length <= 48 && !/[.!?](?:\s|$)/.test(p.trim()));
                const looksLikeProse = (s) => !isDotTokenList(s) && (/[.!?](?:\s|$)/.test(s) || (s.length > 48 && !s.includes(";")));
                let next = cur;
                if (cat) {
                    const escCat = cat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                    const catRe = new RegExp(`((?:^|;\\s*|—\\s*|·\\s*)${escCat}:\\s*)([^;]+)`, "i");
                    const m = cur.match(catRe);
                    if (m) {
                        const existingVals = m[2].split(/\s*,\s*/).map(s => s.trim().toLowerCase());
                        if (!existingVals.includes(tag.toLowerCase())) {
                            next = cur.replace(catRe, `$1${m[2].trim()}, ${tag}`);
                        }
                    } else if (!cur) {
                        next = `${cat}: ${tag}`;
                    } else if (/^(?:[A-Za-z][A-Za-z0-9 &/-]{1,30}:\s*\S)/.test(cur) || /\s+(?:—|·)\s+[A-Za-z][A-Za-z0-9 &/-]{1,30}:\s*\S/.test(cur)) {
                        next = `${cur.replace(/;\s*$/, "")}; ${cat}: ${tag}`;
                    } else {
                        next = `${cur} — ${cat}: ${tag}`;
                    }
                } else {
                    if (!cur) {
                        next = tag;
                    } else if (/\s+—\s+/.test(cur)) {
                        const dashIdx = cur.lastIndexOf(" — ");
                        const head = cur.slice(0, dashIdx);
                        const tail = cur.slice(dashIdx + 3).trim();
                        const existing = tail.split(/\s*[;,]\s*/).map(s => s.trim().toLowerCase());
                        if (!existing.includes(tag.toLowerCase())) {
                            next = `${head} — ${tail.replace(/;\s*$/, "")}; ${tag}`;
                        }
                    } else if (looksLikeProse(cur)) {
                        next = `${cur} — ${tag}`;
                    } else {
                        const existing = cur.split(/\s*[;,·]\s*/).map(s => s.trim().toLowerCase());
                        if (!existing.includes(tag.toLowerCase())) {
                            next = `${cur.replace(/;\s*$/, "")}; ${tag}`;
                        }
                    }
                }
                ta.value = next;
                tagInput.value = "";
                refreshCatList();
                tagInput.focus();
            };
            if (addBtn) addBtn.onclick = doAddTag;
            if (tagInput) tagInput.addEventListener("keydown", (e) => {
                if (e.isComposing || e.keyCode === 229) return;
                if (e.key === "Enter") { e.preventDefault(); doAddTag(); }
            });
        }
        const doSaveCell = async () => {
            const newVal = modal.querySelector("#cellEditTextarea").value;
            const btn = modal.querySelector("#cellSaveBtn");
            if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
            await savePatch(datasetKey, recordId, { [colKey]: newVal });
            let cloudOk = true;
            if (isServerAdmin()) {
                cloudOk = await saveAllPendingToCloud();
            }
            closeModal();
            if (typeof onSave === "function") onSave(newVal);
            showAdminToast(cloudOk ? `✓ Saved "${colLabel || colKey}"` : `Saved "${colLabel || colKey}" locally (cloud sync pending)`);
        };
        modal.querySelector("#cellSaveBtn").onclick = doSaveCell;
        if (isCompactInput) {
            const inp = modal.querySelector("#cellEditTextarea");
            if (inp) {
                inp.focus();
                inp.select();
                inp.addEventListener("keydown", (e) => {
                    if (e.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter") { e.preventDefault(); doSaveCell(); }
                });
            }
        }
        const revertBtn = modal.querySelector("#cellRevertBtn");
        if (revertBtn) {
            revertBtn.onclick = async () => {
                await revertPatchField(datasetKey, recordId, colKey);
                closeModal();
                if (typeof onSave === "function") onSave(null, true);
                showAdminToast(`Reverted local edit for "${colLabel || colKey}"`);
            };
        }
    }

    // =====================================================================
    // FULL RECORD ADD / EDIT MODAL
    // =====================================================================
    function openRecordModal(opts) {
        const { datasetKey, title, fields, initialRecord, isNew = false, idField = "URL_Slug", onSave, onDelete } = opts || {};
        if (!isLoggedIn()) {
            openLoginModal(() => openRecordModal(opts));
            return;
        }
        const rec = Object.assign({}, initialRecord || {});
        const fieldList = fields && fields.length
            ? fields
            : Object.keys(rec).filter(k => !k.startsWith("_")).map(k => ({ key: k, label: k.replace(/_/g, " ") }));

        const fieldsHtml = fieldList.map(f => {
            const val = rec[f.key] != null ? rec[f.key] : "";
            const isLong = String(val).length > 85 || /notes|description|summary|ethno|bibliography|narrative|citations|details/i.test(f.key);
            return `
                <div class="wcpp-field-group rec-modal-field" data-search="${escapeHTML((f.label + " " + f.key).toLowerCase())}">
                    <label for="rf_${escapeHTML(f.key)}">${escapeHTML(f.label)} <small style="opacity:0.6; font-weight:600;">(${escapeHTML(f.key)})</small></label>
                    ${f.type === "select" && Array.isArray(f.options)
                        ? `<select id="rf_${escapeHTML(f.key)}" data-key="${escapeHTML(f.key)}" class="wcpp-select">${f.options.map(opt => `<option value="${escapeHTML(opt)}" ${String(val) === String(opt) ? "selected" : ""}>${escapeHTML(opt)}</option>`).join("")}</select>`
                        : (isLong
                            ? `<textarea id="rf_${escapeHTML(f.key)}" data-key="${escapeHTML(f.key)}" class="wcpp-textarea" placeholder="${escapeHTML(f.placeholder || "")}">${escapeHTML(val)}</textarea>`
                            : `<input type="text" id="rf_${escapeHTML(f.key)}" data-key="${escapeHTML(f.key)}" class="wcpp-input" value="${escapeHTML(val)}" placeholder="${escapeHTML(f.placeholder || "")}" />`
                        )
                    }
                </div>
            `;
        }).join("");

        const modal = createModalShell(
            title || (isNew ? "Add New Record" : "Edit Record"),
            `
            ${fieldList.length > 8 ? `<input type="text" id="recFieldFilterInput" class="wcpp-input" placeholder="Filter attribute fields (e.g. latin, bloom, ph, salish, seed)..." style="position:sticky; top:0; z-index:2;" />` : ""}
            <div id="recFieldsContainer" style="display:flex; flex-direction:column; gap:12px;">${fieldsHtml}</div>
            `,
            `
            ${!isNew && typeof onDelete === "function" ? `<button type="button" class="wcpp-pill-btn danger" id="recDeleteBtn">Delete Record</button>` : ""}
            <button type="button" class="wcpp-pill-btn" id="recCancelBtn">Cancel</button>
            <button type="button" class="wcpp-pill-btn primary" id="recSaveBtn">${isNew ? "Add Record" : "Save All Changes"}</button>
            `,
            true
        );

        const filterInput = modal.querySelector("#recFieldFilterInput");
        if (filterInput) {
            filterInput.addEventListener("input", () => {
                const q = filterInput.value.trim().toLowerCase();
                modal.querySelectorAll(".rec-modal-field").forEach(el => {
                    el.style.display = !q || el.getAttribute("data-search").includes(q) ? "flex" : "none";
                });
            });
        }

        modal.querySelector("#recCancelBtn").onclick = closeModal;

        const delBtn = modal.querySelector("#recDeleteBtn");
        if (delBtn && typeof onDelete === "function") {
            delBtn.onclick = async () => {
                if (!confirm("Remove this entry from the dataset? (You can restore default entries later in Data Studio.)")) return;
                const recId = rec[idField] || rec.id || rec.name || "";
                await deleteRecord(datasetKey, recId);
                closeModal();
                onDelete(recId);
                showAdminToast("Entry removed.");
            };
        }

        modal.querySelector("#recSaveBtn").onclick = async () => {
            const updated = Object.assign({}, rec);
            modal.querySelectorAll("[data-key]").forEach(el => {
                updated[el.getAttribute("data-key")] = el.value;
            });
            if (isNew) {
                if (!updated[idField]) {
                    const seed = updated.Latin_Name || updated.Common_Name_Primary || updated.name || updated.Title || ("custom-" + Date.now());
                    updated[idField] = String(seed).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || ("item-" + Date.now());
                }
                await addRecord(datasetKey, updated);
            } else {
                const recId = updated[idField] || updated.id || updated.name || "";
                await savePatch(datasetKey, recId, updated);
            }
            closeModal();
            if (typeof onSave === "function") onSave(updated, isNew);
            showAdminToast(isNew ? "Added new record!" : "Record updated!");
        };
    }

    // =====================================================================
    // ADD ATTRIBUTE COLUMN MODAL
    // =====================================================================
    function openAddColumnModal({ datasetKey, onAdd }) {
        if (!isLoggedIn()) { openLoginModal(); return; }
        const modal = createModalShell(
            "Add Custom Attribute Column",
            `
            <p class="wcpp-help-text" style="margin:0;">Add a new attribute row/column to this comparison matrix so you can track additional botanical, soil, or research fields.</p>
            <div class="wcpp-field-group">
                <label for="newColNameInput">Attribute / Column Name</label>
                <input type="text" id="newColNameInput" class="wcpp-input" placeholder="e.g. Salt_Spray_Notes or Winter_Hardiness_Trial" autofocus />
            </div>
            `,
            `
            <button type="button" class="wcpp-pill-btn" id="colCancelBtn">Cancel</button>
            <button type="button" class="wcpp-pill-btn primary" id="colAddBtn">Add Attribute</button>
            `
        );
        modal.querySelector("#colCancelBtn").onclick = closeModal;
        modal.querySelector("#colAddBtn").onclick = async () => {
            const raw = modal.querySelector("#newColNameInput").value.trim();
            if (!raw) return;
            const colKey = raw.replace(/\s+/g, "_");
            await addColumn(datasetKey, colKey);
            closeModal();
            if (typeof onAdd === "function") onAdd(colKey);
            showAdminToast(`✓ Added column "${colKey}"`);
        };
    }

    // =====================================================================
    // EXPORT & DIRECT GITHUB PUBLISHING
    // =====================================================================
    function exportJSON(filename, data) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8;" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
    }

    function exportCSV(filename, records, columns) {
        if (!records || !records.length) { showAdminToast("Nothing to export."); return; }
        const cols = columns && columns.length ? columns : Object.keys(records[0]).filter(k => !k.startsWith("_"));
        const esc = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
        let csv = "\uFEFF" + cols.map(esc).join(",") + "\n";
        records.forEach(r => { csv += cols.map(c => esc(r[c] || "")).join(",") + "\n"; });
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
    }

    async function publishToGitHub(filePath, contentString, commitMessage) {
        const repo = localStorage.getItem(LS_GH_REPO) || "mwillis1989/plantplanner";
        const branch = localStorage.getItem(LS_GH_BRANCH) || "main";
        const token = getGhToken();
        if (!token) {
            throw new Error("No GitHub Token configured. Open Curator Settings to save a Personal Access Token, or use Download JSON.");
        }
        const cleanPath = filePath.replace(/^\/+/, "");
        const apiUrl = `https://api.github.com/repos/${repo}/contents/${cleanPath}`;
        const headers = {
            "Accept": "application/vnd.github+json",
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json"
        };

        let sha = null;
        const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
        if (checkRes.ok) {
            const info = await checkRes.json();
            sha = info.sha;
        }

        // UTF-8 safe base64 encoding
        const utf8Bytes = new TextEncoder().encode(contentString);
        let binary = "";
        for (let i = 0; i < utf8Bytes.length; i += 0x8000) {
            binary += String.fromCharCode.apply(null, utf8Bytes.subarray(i, i + 0x8000));
        }
        const b64 = btoa(binary);

        const body = {
            message: commitMessage || `Curator update: ${cleanPath}`,
            content: b64,
            branch
        };
        if (sha) body.sha = sha;

        const putRes = await fetch(apiUrl, { method: "PUT", headers, body: JSON.stringify(body) });
        if (!putRes.ok) {
            const errData = await putRes.json().catch(() => ({}));
            throw new Error(errData.message || `GitHub API error (${putRes.status})`);
        }
        return await putRes.json();
    }

    const SITE_PUBLISH_FILES = [
        "header.html", "sidebar.html", "footer.html",
        "index.html", "orders.html", "articles.html", "nativeplants.html",
        "garden.html", "calendar.html", "calculators.html", "latin.html",
        "bios.html", "support.html", "updates.html", "admin.html", "plant-planner.html",
        "404.html", "robots.txt", "sitemap.xml",
        "plant-planner.css", "plant-planner-search.js",
        "css/site.css", "js/site.js", "js/admin.js",
        "data/article_hashtags.json", "data/articles_base.json", "data/bios_base.json",
        "data/blog_posts.json", "data/calendar_base.json", "data/garden_crops.json",
        "data/latin_base.json", "data/orders_config.json", "data/orders_inventory.json",
        "data/plants_bc_native.json", "data/preorders_base.json", "data/sidebar_spotlight.json",
        "data/site_updates.json",
        "manifest.json", "sw.js", "icon.svg"
    ];

    async function publishAllSiteFilesToGitHub(opts = {}) {
        const onProgress = typeof opts === "function" ? opts : (opts.onProgress || (() => {}));
        const repo = opts.repo || localStorage.getItem(LS_GH_REPO) || "mwillis1989/plantplanner";
        const branch = opts.branch || localStorage.getItem(LS_GH_BRANCH) || "main";
        const token = opts.token || getGhToken();
        if (!token) {
            throw new Error("No GitHub Token configured. Open Curator Settings to enter a Personal Access Token.");
        }

        const loaded = [];
        for (let i = 0; i < SITE_PUBLISH_FILES.length; i++) {
            const path = SITE_PUBLISH_FILES[i];
            onProgress(`Reading local file (${i + 1}/${SITE_PUBLISH_FILES.length}): ${path}`);
            const res = await fetch(`${path}?v=${Date.now()}`, { cache: "no-store" });
            if (!res.ok) {
                throw new Error(`Failed to load ${path} (HTTP ${res.status})`);
            }
            loaded.push({ path, content: await res.text() });
        }

        const headers = {
            "Accept": "application/vnd.github+json",
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json"
        };
        const commitMsg = "Add live inventory & pre-order badges, related articles, global search, and PWA support";

        try {
            onProgress("Fetching current GitHub branch state...");
            const refRes = await fetch(`https://api.github.com/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, { headers });
            if (!refRes.ok) {
                const err = await refRes.json().catch(() => ({}));
                throw new Error(err.message || `GitHub ref error (${refRes.status})`);
            }
            const refData = await refRes.json();
            const latestSha = refData.object.sha;

            const commitRes = await fetch(`https://api.github.com/repos/${repo}/git/commits/${latestSha}`, { headers });
            if (!commitRes.ok) throw new Error(`GitHub commit error (${commitRes.status})`);
            const commitData = await commitRes.json();
            const baseTreeSha = commitData.tree.sha;

            onProgress(`Uploading ${loaded.length} files in one commit...`);
            const treeRes = await fetch(`https://api.github.com/repos/${repo}/git/trees`, {
                method: "POST",
                headers,
                body: JSON.stringify({
                    base_tree: baseTreeSha,
                    tree: loaded.map(f => ({
                        path: f.path,
                        mode: "100644",
                        type: "blob",
                        content: f.content
                    }))
                })
            });
            if (!treeRes.ok) {
                const err = await treeRes.json().catch(() => ({}));
                throw new Error(err.message || `GitHub tree error (${treeRes.status})`);
            }
            const treeData = await treeRes.json();

            const newCommitRes = await fetch(`https://api.github.com/repos/${repo}/git/commits`, {
                method: "POST",
                headers,
                body: JSON.stringify({
                    message: commitMsg,
                    tree: treeData.sha,
                    parents: [latestSha]
                })
            });
            if (!newCommitRes.ok) throw new Error(`GitHub commit create error (${newCommitRes.status})`);
            const newCommitData = await newCommitRes.json();

            const updateRefRes = await fetch(`https://api.github.com/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
                method: "PATCH",
                headers,
                body: JSON.stringify({ sha: newCommitData.sha })
            });
            if (!updateRefRes.ok) throw new Error(`GitHub ref update error (${updateRefRes.status})`);
            return { count: loaded.length, commitSha: newCommitData.sha, mode: "atomic" };
        } catch (treeErr) {
            if (String(treeErr.message || "").includes("401") || String(treeErr.message || "").includes("Bad credentials")) {
                throw treeErr;
            }
            for (let i = 0; i < loaded.length; i++) {
                onProgress(`Uploading (${i + 1}/${loaded.length}): ${loaded[i].path}...`);
                await publishToGitHub(loaded[i].path, loaded[i].content, `${commitMsg} (${loaded[i].path})`);
            }
            return { count: loaded.length, mode: "sequential" };
        }
    }

    // =====================================================================
    // RESEARCHER CITATION GENERATOR (APA, BibTeX, RIS) & SCHEMA.ORG JSON-LD
    // =====================================================================
    function buildCitationStrings() {
        const now = new Date();
        const year = now.getFullYear();
        const isoDate = now.toISOString().slice(0, 10);
        const rawTitle = (document.title || "West Coast Plant Project Resource").replace(/\s*[–—|-]\s*West Coast Plant Project.*$/i, "").trim();
        const url = global.location.href;
        const slugKey = ("wcpp" + year + "_" + rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 18));

        const apa = `West Coast Plant Project. (${year}). ${rawTitle} [Interactive botanical & horticultural dataset]. Retrieved ${isoDate}, from ${url}`;
        const bibtex = `@misc{${slugKey},\n  author = {{West Coast Plant Project}},\n  title = {${rawTitle}},\n  year = {${year}},\n  url = {${url}},\n  note = {Accessed: ${isoDate}; Surrey, British Columbia}\n}`;
        const ris = `TY  - DATA\nAU  - West Coast Plant Project\nPY  - ${year}\nTI  - ${rawTitle}\nPB  - West Coast Plant Project\nUR  - ${url}\nDA  - ${isoDate}\nER  - `;
        return { rawTitle, url, year, isoDate, apa, bibtex, ris };
    }

    function openCitationModal() {
        const c = buildCitationStrings();
        let activeFmt = "apa";

        const modal = createModalShell(
            "📖 Cite This Resource & Dataset",
            `
            <p class="wcpp-help-text" style="margin:0;">
                Ready-to-paste academic citations including your active URL query filters and species selection:
            </p>
            <div class="wcpp-tabs">
                <button type="button" class="wcpp-tab-btn active" data-fmt="apa">APA 7th</button>
                <button type="button" class="wcpp-tab-btn" data-fmt="bibtex">BibTeX</button>
                <button type="button" class="wcpp-tab-btn" data-fmt="ris">RIS (Zotero / EndNote)</button>
            </div>
            <pre class="wcpp-code-box" id="citationOutputBox">${escapeHTML(c.apa)}</pre>
            <div style="font-size:0.8rem; color:var(--wcpp-muted); background:var(--wcpp-bg); border:1px solid var(--wcpp-border); padding:10px 12px; border-radius:10px; line-height:1.45;">
                <strong>Data License &amp; Indigenous Knowledge Notice:</strong> Botanical &amp; agronomic compilations are shared under <strong>CC BY-NC-SA 4.0</strong>. Coast Salish (Hul’qumi’num, Halq̓eméylem, hən̓q̓əmin̓əm̓, SENĆOŦEN) and First Nations plant names represent Traditional Knowledge (TK) held by their respective Indigenous Nations and communities.
            </div>
            `,
            `
            <button type="button" class="wcpp-pill-btn" id="citDownloadRis">⬇ Download .ris</button>
            <button type="button" class="wcpp-pill-btn" id="citDownloadBib">⬇ Download .bib</button>
            <button type="button" class="wcpp-pill-btn primary" id="citCopyBtn">Copy Citation</button>
            `
        );

        const outBox = modal.querySelector("#citationOutputBox");
        modal.querySelectorAll(".wcpp-tab-btn").forEach(btn => {
            btn.onclick = () => {
                activeFmt = btn.getAttribute("data-fmt");
                modal.querySelectorAll(".wcpp-tab-btn").forEach(b => b.classList.toggle("active", b === btn));
                outBox.textContent = c[activeFmt];
            };
        });

        modal.querySelector("#citCopyBtn").onclick = () => {
            navigator.clipboard.writeText(c[activeFmt]).then(() => showAdminToast("✓ Citation copied to clipboard!"));
            if (global.WCPPAnalytics) global.WCPPAnalytics.track("share", { method: "citation_" + activeFmt, content_type: "dataset", item_id: global.location.pathname });
        };
        modal.querySelector("#citDownloadRis").onclick = () => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([c.ris], { type: "application/x-research-info-systems;charset=utf-8" }));
            a.download = "plantproject-citation.ris";
            a.click();
            if (global.WCPPAnalytics) global.WCPPAnalytics.track("file_download", { file_name: "plantproject-citation.ris", file_extension: "ris" });
        };
        modal.querySelector("#citDownloadBib").onclick = () => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([c.bibtex], { type: "application/x-bibtex;charset=utf-8" }));
            a.download = "plantproject-citation.bib";
            a.click();
            if (global.WCPPAnalytics) global.WCPPAnalytics.track("file_download", { file_name: "plantproject-citation.bib", file_extension: "bib" });
        };
    }

    function injectSchemaOrgMetadata() {
        if (!document.head || document.getElementById("wcppSchemaJsonLd")) return;
        const robotsMeta = document.querySelector('meta[name="robots"]');
        if (robotsMeta && /noindex/i.test(robotsMeta.getAttribute("content") || "")) return;
        if (document.querySelector('script[type="application/ld+json"]')) return;

        const descMeta = document.querySelector('meta[name="description"]');
        const canonLink = document.querySelector('link[rel="canonical"]');
        const description = (descMeta && descMeta.getAttribute("content")) || "Open-source West Coast botanical, native plant, and garden planning resource based in Surrey, British Columbia.";
        const canonicalUrl = (canonLink && canonLink.getAttribute("href")) || ("https://www.plantproject.ca" + global.location.pathname);

        const script = document.createElement("script");
        script.type = "application/ld+json";
        script.id = "wcppSchemaJsonLd";
        const schema = {
            "@context": "https://schema.org",
            "@type": "Dataset",
            "name": document.title || "West Coast Plant Project",
            "description": description,
            "url": canonicalUrl,
            "isAccessibleForFree": true,
            "license": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
            "creator": {
                "@type": "Organization",
                "name": "West Coast Plant Project",
                "url": "https://www.plantproject.ca/"
            }
        };
        script.textContent = JSON.stringify(schema);
        document.head.appendChild(script);
    }

    // Initialize immediately (load local IndexedDB + live D1 overrides in parallel)
    const readyPromise = Promise.all([openDatabase(), loadServerOverrides()]).then(() => {
        if (document.readyState === "loading") {
            document.addEventListener("DOMContentLoaded", () => {
                syncUIState();
                injectSchemaOrgMetadata();
                if (countAllChanges() > 0 && isServerAdmin() && isAutoSaveEnabled()) scheduleAutoSave();
            });
        } else {
            syncUIState();
            injectSchemaOrgMetadata();
            if (countAllChanges() > 0 && isServerAdmin() && isAutoSaveEnabled()) scheduleAutoSave();
        }
        global.addEventListener("wcpp:auth-changed", () => {
            syncUIState();
            if (countAllChanges() > 0 && isServerAdmin() && isAutoSaveEnabled()) scheduleAutoSave();
        });
        global.dispatchEvent(new CustomEvent("wcpp:admin-ready"));
        return _overrides;
    });

    global.WCPPAdmin = {
        ready: readyPromise,
        isLoggedIn,
        isServerAdmin,
        logout,
        syncUIState,
        openLoginModal,
        openCellEditor,
        openRecordModal,
        openAddColumnModal,
        openCitationModal,
        applyOverrides,
        getOverrides: getEffectiveBucket,
        getBucket,
        savePatch,
        savePatchBatch,
        revertPatchField,
        addRecord,
        deleteRecord,
        addColumn,
        setFullReplace,
        clearDatasetOverrides,
        saveAllPendingToCloud,
        isAutoSaveEnabled,
        setAutoSaveEnabled,
        countDatasetChanges,
        countAllChanges,
        exportJSON,
        exportCSV,
        publishToGitHub,
        publishAllSiteFilesToGitHub,
        toast: showAdminToast,
        refreshDock: renderFloatingDock,
        escapeHTML
    };
})(window);
