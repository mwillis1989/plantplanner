/**
 * FILE: js/wcpp-layout-grid.js
 * Squarespace-Style Layout Grid Studio (Hybrid Section + 12-Column Snap Grid)
 * - Public visitors: applies saved page & sidebar layout overrides cleanly with zero editor UI overhead.
 * - Admins/Curators: live on-page drag-and-drop section & block reordering, 12-column snap resizing,
 *   Hide / Hide Mobile / Hide Desktop toggles, Insert New Blocks (Text, Image, CTA, Spacer, Divider,
 *   Plant Spotlight), Custom Sections, and Site-Wide or Per-Page Sidebar widget editing.
 * - Persists into existing D1 `curator_overrides` (`dataset_key = 'site_copy'`) via `/api/curator/save`.
 */
(function (global) {
    "use strict";

    const BOOT = global.__WCPP_SITE_COPY__ || { path: "/", page: null, sidebar: null, nav: {} };

    function normalizePath(raw) {
        const cleaned = String(raw || "/").split("?")[0].split("#")[0].trim();
        if (!cleaned || cleaned === "/" || cleaned === "/index.html" || cleaned === "index.html") {
            return "/";
        }
        const withSlash = cleaned.startsWith("/") ? cleaned : "/" + cleaned;
        return withSlash.length > 1 && withSlash.endsWith("/")
            ? withSlash.slice(0, -1)
            : withSlash;
    }

    const CURRENT_PATH = normalizePath(BOOT.path || global.location.pathname);

    // Exclude interactive app canvases & system/auth routes
    const EXCLUDED_PATHS = new Set([
        "/garden.html",
        "/greenhouse.html",
        "/calculators.html",
        "/plants.html",
        "/orders.html",
        "/admin.html",
        "/flora-index.html",
        "/bios.html",
        "/plant-planner.html",
        "/latin.html",
        "/app.html",
        "/offline.html",
        "/404.html",
        "/login",
        "/signup",
        "/register",
        "/dashboard",
        "/settings",
        "/profile",
        "/onboarding",
        "/unsubscribe",
        "/delete-account"
    ]);

    function isSupportedPage(pathArg) {
        const p = normalizePath(pathArg || CURRENT_PATH);
        if (EXCLUDED_PATHS.has(p)) return false;
        if (p.startsWith("/dashboard/") || p.startsWith("/admin/") || p.startsWith("/settings/") || p.startsWith("/auth/") || p.startsWith("/api/")) {
            return false;
        }
        return true;
    }

    function deepClone(obj) {
        return obj ? structuredClone(obj) : {};
    }

    function isEmptyLayout(l) {
        if (!l || typeof l !== "object") return true;
        const hasOrder = Array.isArray(l.sectionOrder) && l.sectionOrder.length > 0;
        const hasSecs = l.sections && Object.keys(l.sections).length > 0;
        const hasCustom = Array.isArray(l.customSections) && l.customSections.length > 0;
        const hasBlocks = Array.isArray(l.insertedBlocks) && l.insertedBlocks.length > 0;
        const hasImages = l.images && Object.keys(l.images).length > 0;
        const hasSb = l.sidebarOverride && !isEmptyLayout(l.sidebarOverride);
        return !(hasOrder || hasSecs || hasCustom || hasBlocks || hasImages || hasSb);
    }

    function esc(str) {
        return String(str == null ? "" : str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function safeUrl(raw) {
        const s = String(raw || "").trim();
        if (!s) return "";
        if (/^(https?:\/\/|\/|#|mailto:)/i.test(s)) return s;
        return "";
    }

    function uid(prefix) {
        return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    }

    // Inline SVG icons (strictly no raw emojis)
    const SVG = {
        grid: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
        grip: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>',
        eye: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
        eyeOff: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
        mobile: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>',
        desktop: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
        plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
        up: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>',
        down: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
        left: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>',
        right: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>',
        edit: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
        trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
        undo: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>',
        redo: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13"/></svg>',
        save: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>',
        reset: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>',
        close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        sidebar: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>'
    };

    // State
    let livePageLayout = deepClone((BOOT.page && BOOT.page.layout) || {});
    let liveSidebarLayout = deepClone(BOOT.sidebar || {});
    let draftPageLayout = null;
    let draftSidebarLayout = null;
    let sidebarScope = (livePageLayout && livePageLayout.sidebarOverride && !isEmptyLayout(livePageLayout.sidebarOverride))
        ? "page"
        : "global";
    let editMode = false;
    let showGuides = true;
    let showHidden = true;
    let dirty = false;
    let undoStack = [];
    let redoStack = [];
    let plantIndexCache = null;

    // Original DOM indexing flags so keys stay 100% deterministic even after reordering
    let mainIndexed = false;
    let sidebarIndexed = false;

    function isAdmin() {
        try {
            if (global.WCPPAdmin && typeof global.WCPPAdmin.isServerAdmin === "function" && global.WCPPAdmin.isServerAdmin()) {
                return true;
            }
            const sess = global.__WCPP_SESSION__;
            const role = sess && sess.user && String(sess.user.role || "").toUpperCase();
            return role === "ADMIN" || role === "CURATOR";
        } catch {
            return false;
        }
    }

    function activePageLayout() {
        return editMode && draftPageLayout ? draftPageLayout : livePageLayout;
    }

    function activeSidebarLayout() {
        const pl = activePageLayout();
        if (sidebarScope === "page") {
            if (editMode && draftPageLayout) {
                if (!draftPageLayout.sidebarOverride) {
                    draftPageLayout.sidebarOverride = deepClone(liveSidebarLayout || {});
                }
                return draftPageLayout.sidebarOverride;
            }
            return (pl && pl.sidebarOverride) || liveSidebarLayout || {};
        }
        return editMode && draftSidebarLayout ? draftSidebarLayout : liveSidebarLayout;
    }

    function pushUndo() {
        undoStack.push(JSON.stringify({
            page: draftPageLayout,
            sidebar: draftSidebarLayout,
            scope: sidebarScope
        }));
        if (undoStack.length > 40) undoStack.shift();
        redoStack = [];
        dirty = true;
        updateBannerState();
    }

    function performUndo() {
        if (!undoStack.length) return;
        redoStack.push(JSON.stringify({
            page: draftPageLayout,
            sidebar: draftSidebarLayout,
            scope: sidebarScope
        }));
        const prev = JSON.parse(undoStack.pop());
        draftPageLayout = prev.page;
        draftSidebarLayout = prev.sidebar;
        sidebarScope = prev.scope;
        dirty = true;
        applyAll();
        refreshEditorChrome();
        updateBannerState();
    }

    function performRedo() {
        if (!redoStack.length) return;
        undoStack.push(JSON.stringify({
            page: draftPageLayout,
            sidebar: draftSidebarLayout,
            scope: sidebarScope
        }));
        const next = JSON.parse(redoStack.pop());
        draftPageLayout = next.page;
        draftSidebarLayout = next.sidebar;
        sidebarScope = next.scope;
        dirty = true;
        applyAll();
        refreshEditorChrome();
        updateBannerState();
    }

    // =========================================================================
    // STYLES
    // =========================================================================
    function injectBaseStyles() {
        if (document.getElementById("wcpp-lg-base-css")) return;
        const style = document.createElement("style");
        style.id = "wcpp-lg-base-css";
        style.textContent = `
/* Public Layout Grid runtime classes */
body:not(.wcpp-layout-editing) .wcpp-lg-hidden { display: none !important; }
@media (max-width: 768px) {
    body:not(.wcpp-layout-editing) .wcpp-lg-hide-mobile { display: none !important; }
}
@media (min-width: 769px) {
    body:not(.wcpp-layout-editing) .wcpp-lg-hide-desktop { display: none !important; }
}

.wcpp-lg-grid-12 {
    display: grid !important;
    grid-template-columns: repeat(12, minmax(0, 1fr)) !important;
    grid-auto-rows: minmax(56px, auto);
    gap: var(--wcpp-lg-gap, 16px) !important;
    align-items: stretch;
}
.wcpp-lg-grid-12 > .wcpp-lg-sec-bar {
    grid-column: 1 / -1 !important;
    grid-row: 1 !important;
    align-self: start;
    z-index: 30;
}
.wcpp-lg-grid-12 > .wcpp-lg-guides-overlay {
    grid-column: 1 / -1 !important;
}
.wcpp-lg-grid-12 > [data-wcpp-blk-key] {
    min-width: 0;
    grid-column: var(--wcpp-lg-col-start, auto) / span var(--wcpp-lg-span, 6);
    grid-row: var(--wcpp-lg-row-start, auto) / span var(--wcpp-lg-row-span, 1);
    z-index: var(--wcpp-lg-z, 2);
}
@media (max-width: 768px) {
    .wcpp-lg-grid-12 {
        grid-template-columns: minmax(0, 1fr) !important;
        grid-auto-rows: auto !important;
    }
    .wcpp-lg-grid-12 > [data-wcpp-blk-key] {
        grid-column: 1 / -1 !important;
        grid-row: auto !important;
    }
}
.wcpp-lg-custom-cols {
    display: grid !important;
    width: 100% !important;
    box-sizing: border-box !important;
    grid-template-columns: repeat(var(--wcpp-lg-cols, 3), minmax(0, 1fr)) !important;
    grid-auto-rows: 1fr !important;
    align-items: stretch !important;
    justify-items: stretch !important;
}
.wcpp-lg-custom-cols > :not(.wcpp-lg-blk-bar):not(.wcpp-lg-cols-handle):not(.wcpp-lg-resize-handle):not(.wcpp-lg-resize-bottom):not(.wcpp-lg-resize-corner) {
    width: 100% !important;
    height: 100% !important;
    box-sizing: border-box !important;
    min-width: 0 !important;
}
@media (max-width: 720px) {
    .wcpp-lg-custom-cols {
        grid-template-columns: repeat(min(var(--wcpp-lg-cols, 2), 2), minmax(0, 1fr)) !important;
    }
}
@media (max-width: 480px) {
    .wcpp-lg-custom-cols {
        grid-template-columns: minmax(0, 1fr) !important;
        grid-auto-rows: auto !important;
    }
}

.wcpp-lg-custom-section {
    background: var(--surface, #ffffff);
    border: 1px solid var(--border, #d8e6dc);
    border-radius: 18px;
    padding: 20px;
    margin: 20px 0;
}

/* Inserted block public styling */
.wcpp-lg-inserted-block {
    min-width: 0;
    box-sizing: border-box;
}
.wcpp-lg-blk-text {
    background: #ffffff;
    border: 1px solid #d8e6dc;
    border-radius: 14px;
    padding: 16px 18px;
    color: #1e293b;
}
.wcpp-lg-blk-text h3 {
    margin: 0 0 8px;
    font-family: var(--wcpp-serif, 'Fraunces', Georgia, serif);
    font-size: 1.125rem;
    color: #1a3c2a;
}
.wcpp-lg-blk-text p {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.6;
    white-space: pre-wrap;
}
.wcpp-lg-blk-image {
    margin: 0;
    background: #ffffff;
    border: 1px solid #d8e6dc;
    border-radius: 14px;
    overflow: hidden;
}
.wcpp-lg-blk-image img {
    display: block;
    width: 100%;
    height: auto;
    object-fit: cover;
    max-height: 460px;
}
.wcpp-lg-blk-image figcaption {
    padding: 8px 12px;
    font-size: 0.8125rem;
    color: #475569;
    background: #f4f7f4;
}
.wcpp-lg-blk-cta {
    display: flex;
    align-items: center;
    padding: 6px 0;
}
.wcpp-lg-blk-cta a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 18px;
    border-radius: 999px;
    font-weight: 700;
    font-size: 0.875rem;
    text-decoration: none;
    transition: transform 0.14s ease, box-shadow 0.14s ease;
}
.wcpp-lg-blk-cta a.is-primary {
    background: #1a3c2a;
    color: #ffffff;
    box-shadow: 0 4px 12px rgba(26, 60, 42, 0.2);
}
.wcpp-lg-blk-cta a.is-secondary {
    background: #d8e6dc;
    color: #1a3c2a;
}
.wcpp-lg-blk-cta a.is-outline {
    background: #ffffff;
    color: #1a3c2a;
    border: 1.5px solid #2d5a42;
}
.wcpp-lg-blk-cta a:hover { transform: translateY(-1px); }
.wcpp-lg-blk-divider hr {
    border: 0;
    border-top: 1.5px solid #d8e6dc;
    margin: 12px 0;
}
.wcpp-lg-blk-plant {
    display: flex;
    gap: 14px;
    align-items: center;
    background: #ffffff;
    border: 1px solid #d8e6dc;
    border-radius: 14px;
    padding: 12px;
    text-decoration: none;
    color: inherit;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.wcpp-lg-blk-plant:hover {
    border-color: #2d5a42;
    box-shadow: 0 6px 18px rgba(26, 60, 42, 0.1);
}
.wcpp-lg-blk-plant img {
    width: 72px;
    height: 72px;
    border-radius: 10px;
    object-fit: cover;
    flex-shrink: 0;
    background: #f4f7f4;
}
.wcpp-lg-blk-plant-meta { min-width: 0; }
.wcpp-lg-blk-plant-name {
    font-weight: 800;
    font-size: 0.95rem;
    color: #1a3c2a;
    margin: 0 0 2px;
}
.wcpp-lg-blk-plant-bot {
    font-style: italic;
    font-size: 0.8125rem;
    color: #4a7c59;
    margin: 0 0 4px;
}
.wcpp-lg-blk-plant-desc {
    font-size: 0.8125rem;
    color: #475569;
    margin: 0;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}

/* Sidebar inserted blocks adopt sidebar-card feel */
.gh-sidebar-list > .wcpp-lg-inserted-block {
    margin-bottom: 14px;
}
`;
        document.head.appendChild(style);
    }

    function injectEditorStyles() {
        if (document.getElementById("wcpp-lg-editor-css")) return;
        const style = document.createElement("style");
        style.id = "wcpp-lg-editor-css";
        style.textContent = `
body.wcpp-layout-editing {
    padding-top: 58px !important;
}
/* Unified Page Studio: hide duplicate Text Editor banner while Layout Studio banner is active */
body.wcpp-layout-editing #wcppSeBanner {
    display: none !important;
}
body.wcpp-layout-editing:not(.wcpp-lg-show-hidden) .wcpp-lg-hidden {
    display: none !important;
}
body.wcpp-layout-editing.wcpp-lg-show-hidden .wcpp-lg-hidden,
body.wcpp-layout-editing.wcpp-lg-show-hidden .wcpp-lg-hide-mobile,
body.wcpp-layout-editing.wcpp-lg-show-hidden .wcpp-lg-hide-desktop {
    position: relative;
}
body.wcpp-layout-editing.wcpp-lg-show-hidden .wcpp-lg-hidden {
    opacity: 0.42 !important;
    outline: 2px dashed #b45309 !important;
    filter: grayscale(0.45);
}

#wcppLgBanner {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 100020;
    background: #1a3c2a;
    color: #ffffff;
    border-bottom: 2px solid #4a7c59;
    box-shadow: 0 6px 24px rgba(15, 23, 42, 0.25);
    padding: 8px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    font-family: 'Nunito Sans', system-ui, -apple-system, sans-serif;
    font-size: 0.8125rem;
}
.wcpp-lg-b-left, .wcpp-lg-b-mid, .wcpp-lg-b-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
}
.wcpp-lg-title {
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: #d8f3dc;
    margin-right: 4px;
}
.wcpp-lg-path {
    background: rgba(255, 255, 255, 0.14);
    padding: 2px 8px;
    border-radius: 999px;
    font-weight: 700;
    font-size: 0.75rem;
    color: #ffffff;
}
.wcpp-lg-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(255, 255, 255, 0.1);
    color: #ffffff;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    line-height: 1.2;
}
.wcpp-lg-btn:hover { background: rgba(255, 255, 255, 0.2); }
.wcpp-lg-btn[aria-pressed="true"] {
    background: #d8f3dc;
    color: #1a3c2a;
    border-color: #d8f3dc;
}
.wcpp-lg-btn.is-save {
    background: #d97706;
    border-color: #f59e0b;
    color: #ffffff;
}
.wcpp-lg-btn.is-save:hover { background: #b45309; }
.wcpp-lg-btn.is-danger {
    background: rgba(220, 38, 38, 0.22);
    border-color: rgba(248, 113, 113, 0.5);
    color: #fecaca;
}
.wcpp-lg-btn:disabled { opacity: 0.42; cursor: not-allowed; }

/* Section editing chrome */
body.wcpp-layout-editing [data-wcpp-sec-key] {
    position: relative !important;
    outline: 1.5px dashed rgba(45, 90, 66, 0.45);
    outline-offset: 3px;
    transition: outline-color 0.14s ease, box-shadow 0.14s ease;
}
body.wcpp-layout-editing [data-wcpp-sec-key]:hover {
    outline-color: #2d5a42;
    outline-style: solid;
}
body.wcpp-layout-editing [data-wcpp-sec-key].wcpp-lg-drag-over {
    box-shadow: 0 -4px 0 0 #d97706 !important;
}
.wcpp-lg-sec-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    background: #1a3c2a;
    color: #ffffff;
    padding: 5px 10px;
    border-radius: 10px;
    margin-bottom: 10px;
    font-family: 'Nunito Sans', system-ui, sans-serif;
    font-size: 0.75rem;
    box-shadow: 0 3px 10px rgba(26, 60, 42, 0.18);
    user-select: none;
}
.wcpp-lg-sec-bar-left, .wcpp-lg-sec-bar-right {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
}
.wcpp-lg-drag-handle {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: grab;
    padding: 3px 6px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.14);
    font-weight: 800;
}
.wcpp-lg-drag-handle:active { cursor: grabbing; }
.wcpp-lg-chip-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 7px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(255, 255, 255, 0.1);
    color: #ffffff;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
}
.wcpp-lg-chip-btn:hover { background: rgba(255, 255, 255, 0.24); }
.wcpp-lg-chip-btn[aria-pressed="true"] {
    background: #fef3c7;
    color: #92400e;
    border-color: #f59e0b;
}
.wcpp-lg-chip-btn.is-active-green {
    background: #d8f3dc;
    color: #1a3c2a;
    border-color: #d8f3dc;
}
.wcpp-lg-chip-btn.is-del {
    color: #fecaca;
    border-color: rgba(248, 113, 113, 0.45);
}

/* 12-Column Fluid Engine visual guides */
.wcpp-lg-guides-overlay {
    display: none;
    pointer-events: none;
    position: absolute;
    inset: 42px 8px 8px 8px;
    z-index: 1;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: var(--wcpp-lg-gap, 16px);
}
body.wcpp-layout-editing.wcpp-lg-show-guides .wcpp-lg-grid-12 > .wcpp-lg-guides-overlay {
    display: grid;
}
.wcpp-lg-guides-overlay span {
    background: rgba(74, 124, 89, 0.08);
    border: 1px dashed rgba(45, 90, 66, 0.22);
    border-radius: 6px;
}

/* Block editing chrome */
body.wcpp-layout-editing [data-wcpp-blk-key] {
    position: relative !important;
    outline: 1.5px solid rgba(45, 90, 66, 0.28);
    outline-offset: 2px;
    border-radius: 10px;
}
body.wcpp-layout-editing [data-wcpp-blk-key]:hover {
    outline: 2px solid #2d5a42;
    z-index: 4;
}
body.wcpp-layout-editing [data-wcpp-blk-key].wcpp-lg-blk-drag-over {
    outline: 2.5px solid #d97706 !important;
    box-shadow: 0 0 0 3px rgba(217, 119, 6, 0.22);
}
.wcpp-lg-blk-bar {
    position: absolute;
    top: 4px;
    left: 4px;
    right: 4px;
    z-index: 12;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    background: rgba(26, 60, 42, 0.94);
    color: #ffffff;
    padding: 3px 6px;
    border-radius: 7px;
    font-family: 'Nunito Sans', system-ui, sans-serif;
    font-size: 0.7rem;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.12s ease;
}
body.wcpp-layout-editing [data-wcpp-blk-key]:hover > .wcpp-lg-blk-bar,
body.wcpp-layout-editing [data-wcpp-blk-key]:focus-within > .wcpp-lg-blk-bar,
body.wcpp-layout-editing [data-wcpp-blk-key].wcpp-lg-hidden > .wcpp-lg-blk-bar {
    opacity: 1;
    pointer-events: auto;
}
.wcpp-lg-blk-bar-grp {
    display: inline-flex;
    align-items: center;
    gap: 3px;
}
.wcpp-lg-blk-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 22px;
    height: 22px;
    padding: 0 5px;
    border-radius: 5px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(255, 255, 255, 0.12);
    color: #ffffff;
    font-size: 0.7rem;
    font-weight: 700;
    cursor: pointer;
}
.wcpp-lg-blk-btn:hover { background: rgba(255, 255, 255, 0.26); }
.wcpp-lg-blk-btn[aria-pressed="true"] {
    background: #fef3c7;
    color: #92400e;
    border-color: #f59e0b;
}
.wcpp-lg-span-pill {
    font-weight: 800;
    color: #d8f3dc;
    padding: 0 4px;
    font-variant-numeric: tabular-nums;
}

/* Right-edge, Bottom-edge, and Corner drag-to-resize handles on 12-col Fluid Engine blocks */
.wcpp-lg-resize-handle {
    display: none;
    position: absolute;
    top: 28px;
    bottom: 10px;
    right: -5px;
    width: 10px;
    cursor: ew-resize;
    z-index: 14;
    border-radius: 999px;
    background: rgba(45, 90, 66, 0.35);
    border: 1.5px solid #ffffff;
}
.wcpp-lg-resize-bottom {
    display: none;
    position: absolute;
    left: 12px;
    right: 12px;
    bottom: -5px;
    height: 10px;
    cursor: ns-resize;
    z-index: 14;
    border-radius: 999px;
    background: rgba(45, 90, 66, 0.35);
    border: 1.5px solid #ffffff;
}
.wcpp-lg-resize-corner {
    display: none;
    position: absolute;
    right: -6px;
    bottom: -6px;
    width: 14px;
    height: 14px;
    cursor: nwse-resize;
    z-index: 15;
    border-radius: 4px;
    background: #1a3c2a;
    border: 2px solid #ffffff;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.28);
}
body.wcpp-layout-editing .wcpp-lg-grid-12 > [data-wcpp-blk-key]:hover > .wcpp-lg-resize-handle,
body.wcpp-layout-editing .wcpp-lg-grid-12 > [data-wcpp-blk-key]:hover > .wcpp-lg-resize-bottom,
body.wcpp-layout-editing .wcpp-lg-grid-12 > [data-wcpp-blk-key]:hover > .wcpp-lg-resize-corner {
    display: block;
}
.wcpp-lg-resize-handle:hover, .wcpp-lg-resize-handle.is-resizing,
.wcpp-lg-resize-bottom:hover, .wcpp-lg-resize-bottom.is-resizing,
.wcpp-lg-resize-corner:hover, .wcpp-lg-resize-corner.is-resizing {
    display: block !important;
    background: #d97706;
}
body.wcpp-lg-resizing-cols [class*="wcpp-se-"],
body.wcpp-lg-resizing-cols [id*="wcppSe"] {
    pointer-events: none !important;
}
/* Non-destructive Image Move / Resize / Stretch Overlay */
body.wcpp-layout-editing main img {
    pointer-events: auto !important;
    cursor: grab;
    transition: outline 0.12s ease;
}
body.wcpp-layout-editing main img:hover {
    outline: 2px dashed #166534;
    outline-offset: 2px;
}
#wcppLgImgBox {
    position: fixed;
    z-index: 100020;
    border: 2px solid #166534;
    background: rgba(22, 101, 52, 0.08);
    box-sizing: border-box;
    cursor: move;
    user-select: none;
    touch-action: none;
}
#wcppLgImgBox .wcpp-lg-img-bar {
    position: absolute;
    left: 0;
    top: -34px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 6px;
    border-radius: 8px;
    background: #1a3c2a;
    color: #ffffff;
    font: 700 11px/1 "Nunito Sans", system-ui, sans-serif;
    white-space: nowrap;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.25);
    cursor: default;
}
#wcppLgImgBox .wcpp-lg-img-bar button {
    border: 0;
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
    font: inherit;
    padding: 4px 7px;
    border-radius: 5px;
    cursor: pointer;
}
#wcppLgImgBox .wcpp-lg-img-bar button[aria-pressed="true"] {
    background: #22c55e;
    color: #052e16;
}
#wcppLgImgBox .wcpp-lg-img-bar button:hover {
    background: rgba(255, 255, 255, 0.28);
}
#wcppLgImgBox .wcpp-lg-img-h {
    position: absolute;
    background: #1a3c2a;
    border: 2px solid #ffffff;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.3);
}
#wcppLgImgBox .wcpp-lg-img-h.h-e { right: -6px; top: 50%; margin-top: -10px; width: 10px; height: 20px; border-radius: 4px; cursor: ew-resize; }
#wcppLgImgBox .wcpp-lg-img-h.h-s { bottom: -6px; left: 50%; margin-left: -10px; width: 20px; height: 10px; border-radius: 4px; cursor: ns-resize; }
#wcppLgImgBox .wcpp-lg-img-h.h-se { right: -7px; bottom: -7px; width: 14px; height: 14px; border-radius: 4px; cursor: nwse-resize; }
#wcppLgImgBox .wcpp-lg-img-h:hover { background: #d97706; }
.wcpp-lg-cols-handle {
    display: none;
    position: absolute;
    top: 34px;
    bottom: 8px;
    right: -10px;
    width: 16px;
    cursor: ew-resize;
    z-index: 40;
    border-radius: 999px;
    background: rgba(26, 60, 42, 0.82);
    border: 2px solid #ffffff;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.32);
    align-items: center;
    justify-content: center;
}
.wcpp-lg-cols-handle::after {
    content: "";
    width: 3px;
    height: 22px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.9);
}
body.wcpp-layout-editing [data-wcpp-blk-key]:hover > .wcpp-lg-cols-handle,
.wcpp-lg-cols-handle:hover,
.wcpp-lg-cols-handle.is-resizing {
    display: flex !important;
}
.wcpp-lg-cols-handle:hover,
.wcpp-lg-cols-handle.is-resizing {
    background: #d97706;
}
.wcpp-lg-cols-hud {
    position: fixed;
    z-index: 999999;
    pointer-events: none;
    background: #1a3c2a;
    color: #ffffff;
    font: 800 13px/1 'Nunito Sans', system-ui, sans-serif;
    padding: 6px 11px;
    border-radius: 999px;
    border: 1.5px solid rgba(255, 255, 255, 0.85);
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.35);
    white-space: nowrap;
}
.wcpp-lg-dragging-fluid {
    opacity: 0.88 !important;
    outline: 2.5px solid #d97706 !important;
    box-shadow: 0 12px 30px rgba(26, 60, 42, 0.25) !important;
}

/* Modal for inserting / editing blocks */
#wcppLgModal {
    position: fixed;
    inset: 0;
    z-index: 100050;
    background: rgba(15, 23, 42, 0.56);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    font-family: 'Nunito Sans', system-ui, sans-serif;
}
.wcpp-lg-modal-card {
    background: #ffffff;
    color: #0f172a;
    border-radius: 16px;
    border: 1px solid #d8e6dc;
    width: 100%;
    max-width: 520px;
    max-height: 88vh;
    overflow-y: auto;
    box-shadow: 0 20px 50px rgba(15, 23, 42, 0.28);
}
.wcpp-lg-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 18px;
    border-bottom: 1px solid #e2ece5;
    background: #f4f7f4;
    border-radius: 16px 16px 0 0;
}
.wcpp-lg-modal-head h3 {
    margin: 0;
    font-size: 1rem;
    color: #1a3c2a;
    font-weight: 800;
}
.wcpp-lg-modal-body {
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
}
.wcpp-lg-type-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
}
.wcpp-lg-type-btn {
    padding: 10px 8px;
    border-radius: 10px;
    border: 1.5px solid #d8e6dc;
    background: #ffffff;
    color: #1a3c2a;
    font-weight: 700;
    font-size: 0.8125rem;
    cursor: pointer;
    text-align: center;
}
.wcpp-lg-type-btn.is-selected {
    background: #1a3c2a;
    color: #ffffff;
    border-color: #1a3c2a;
}
.wcpp-lg-field label {
    display: block;
    font-size: 0.75rem;
    font-weight: 800;
    color: #334155;
    margin-bottom: 4px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
}
.wcpp-lg-field input,
.wcpp-lg-field textarea,
.wcpp-lg-field select {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1.5px solid #cbd5e1;
    font-size: 0.875rem;
    font-family: inherit;
    color: #0f172a;
    background: #ffffff;
}
.wcpp-lg-plant-results {
    max-height: 170px;
    overflow-y: auto;
    border: 1px solid #d8e6dc;
    border-radius: 8px;
    margin-top: 6px;
}
.wcpp-lg-plant-opt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 7px 10px;
    cursor: pointer;
    border-bottom: 1px solid #f1f5f9;
    font-size: 0.8125rem;
}
.wcpp-lg-plant-opt:hover { background: #f4f7f4; }
.wcpp-lg-modal-foot {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 18px;
    border-top: 1px solid #e2ece5;
}
.wcpp-lg-mbtn {
    padding: 8px 14px;
    border-radius: 8px;
    border: 1.5px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-weight: 700;
    font-size: 0.8125rem;
    cursor: pointer;
}
.wcpp-lg-mbtn.is-primary {
    background: #1a3c2a;
    border-color: #1a3c2a;
    color: #ffffff;
}
.wcpp-lg-toast {
    position: fixed;
    bottom: 84px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 100060;
    background: #1a3c2a;
    color: #ffffff;
    padding: 9px 16px;
    border-radius: 999px;
    font-family: 'Nunito Sans', system-ui, sans-serif;
    font-size: 0.8125rem;
    font-weight: 700;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25);
}
`;
        document.head.appendChild(style);
    }

    function showToast(msg, isErr) {
        const old = document.getElementById("wcppLgToast");
        if (old) old.remove();
        const t = document.createElement("div");
        t.id = "wcppLgToast";
        t.className = "wcpp-lg-toast";
        if (isErr) t.style.background = "#b91c1c";
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(() => { if (t.parentNode) t.remove(); }, 2800);
    }

    // =========================================================================
    // DOM DISCOVERY & DETERMINISTIC KEYS
    // =========================================================================
    function getMainEl() {
        return document.querySelector("main.main-content") || document.querySelector("main");
    }

    function getHeroEl() {
        return document.querySelector(".wcpp-dynamic-hero")
            || document.querySelector(".hero-card, .wcpp-page-banner, .plant-hero-banner");
    }

    function getSidebarListEl() {
        return document.querySelector("#sidebar-container .gh-sidebar-list");
    }

    function isStaticSectionCandidate(el) {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEMPLATE" || tag === "LINK") return false;
        if (el.id === "wcppLgBanner" || el.id === "wcppAdminDock") return false;
        if (el.dataset.wcppCustomSec === "1") return false;
        return true;
    }

    function indexMainSections() {
        const main = getMainEl();
        if (!main) return;
        const hero = getHeroEl();
        if (hero && !hero.dataset.wcppSecKey) {
            hero.dataset.wcppSecKey = "hero";
            hero.dataset.wcppSecLabel = "Hero Banner";
        }
        if (mainIndexed) return;
        let idx = 0;
        Array.from(main.children).forEach((child) => {
            if (!isStaticSectionCandidate(child)) return;
            idx++;
            if (!child.dataset.wcppSecKey) {
                if (child === hero) {
                    child.dataset.wcppSecKey = "hero";
                    child.dataset.wcppSecLabel = "Hero Banner";
                } else if (child.id && /^[a-zA-Z_][a-zA-Z0-9_-]{0,80}$/.test(child.id)) {
                    child.dataset.wcppSecKey = "#" + child.id;
                    child.dataset.wcppSecLabel = deriveSectionLabel(child, "Section " + idx);
                } else {
                    child.dataset.wcppSecKey = "sec:" + idx;
                    child.dataset.wcppSecLabel = deriveSectionLabel(child, "Section " + idx);
                }
            }
            indexBlocksInSection(child);
        });
        if (hero && hero.parentElement !== main) {
            indexBlocksInSection(hero);
        }
        mainIndexed = true;
    }

    function deriveSectionLabel(el, fallback) {
        const h = el.querySelector("h1, h2, h3");
        if (h) {
            const txt = (h.textContent || "").replace(/\s+/g, " ").trim();
            if (txt) return txt.slice(0, 36);
        }
        return fallback;
    }

    function isStaticBlockCandidate(el) {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEMPLATE") return false;
        if (el.classList.contains("wcpp-lg-sec-bar") || el.classList.contains("wcpp-lg-guides-overlay")) return false;
        if (el.dataset.wcppInsertedBlk === "1") return false;
        return true;
    }

    function indexBlocksInSection(secEl) {
        if (!secEl || secEl.dataset.wcppBlocksIndexed === "1") return;
        let idx = 0;
        Array.from(secEl.children).forEach((child) => {
            if (!isStaticBlockCandidate(child)) return;
            idx++;
            if (!child.dataset.wcppBlkKey) {
                child.dataset.wcppBlkKey = "b:" + idx;
            }
        });
        secEl.dataset.wcppBlocksIndexed = "1";
    }

    function indexSidebarCards() {
        const list = getSidebarListEl();
        if (!list) return null;
        if (!list.dataset.wcppSecKey) {
            list.dataset.wcppSecKey = "sidebar";
            list.dataset.wcppSecLabel = "Sidebar";
        }
        if (sidebarIndexed && list.dataset.wcppSidebarIndexed === "1") return list;
        let idx = 0;
        Array.from(list.children).forEach((child) => {
            if (!child.classList.contains("sidebar-card") || child.dataset.wcppInsertedBlk === "1") return;
            idx++;
            if (!child.dataset.wcppBlkKey) {
                child.dataset.wcppBlkKey = "sidebar:" + idx;
            }
        });
        list.dataset.wcppSidebarIndexed = "1";
        sidebarIndexed = true;
        return list;
    }

    // =========================================================================
    // RENDER INSERTED BLOCKS
    // =========================================================================
    function renderInsertedBlockEl(blk) {
        const wrap = document.createElement("div");
        wrap.className = "wcpp-lg-inserted-block";
        wrap.dataset.wcppInsertedBlk = "1";
        wrap.dataset.wcppBlkKey = blk.id;
        wrap.dataset.wcppBlkType = blk.type;
        const d = blk.data || {};

        if (blk.type === "text") {
            const box = document.createElement("div");
            box.className = "wcpp-lg-blk-text";
            if (d.heading) {
                const h = document.createElement("h3");
                h.textContent = String(d.heading);
                box.appendChild(h);
            }
            const p = document.createElement("p");
            p.textContent = String(d.body || "");
            box.appendChild(p);
            wrap.appendChild(box);
        } else if (blk.type === "image") {
            const fig = document.createElement("figure");
            fig.className = "wcpp-lg-blk-image";
            const img = document.createElement("img");
            img.src = safeUrl(d.imageUrl) || "/assets/placeholder-plant.jpg";
            img.alt = String(d.imageAlt || "Botanical photograph");
            img.loading = "lazy";
            fig.appendChild(img);
            if (d.caption) {
                const cap = document.createElement("figcaption");
                cap.textContent = String(d.caption);
                fig.appendChild(cap);
            }
            wrap.appendChild(fig);
        } else if (blk.type === "cta") {
            const box = document.createElement("div");
            box.className = "wcpp-lg-blk-cta";
            const a = document.createElement("a");
            a.href = safeUrl(d.buttonHref) || "/plants.html";
            a.textContent = String(d.buttonLabel || "Explore BC Native Plants");
            const st = d.buttonStyle === "secondary" ? "is-secondary" : d.buttonStyle === "outline" ? "is-outline" : "is-primary";
            a.className = st;
            box.appendChild(a);
            wrap.appendChild(box);
        } else if (blk.type === "spacer") {
            const sp = document.createElement("div");
            const h = Math.max(8, Math.min(240, Number(d.heightPx) || 32));
            sp.style.height = h + "px";
            sp.setAttribute("aria-hidden", "true");
            wrap.appendChild(sp);
        } else if (blk.type === "divider") {
            const dv = document.createElement("div");
            dv.className = "wcpp-lg-blk-divider";
            dv.innerHTML = "<hr>";
            wrap.appendChild(dv);
        } else if (blk.type === "plant") {
            const a = document.createElement("a");
            a.className = "wcpp-lg-blk-plant";
            a.href = d.plantSlug ? ("/plants.html?plant=" + encodeURIComponent(String(d.plantSlug))) : "/plants.html";
            if (d.plantImage) {
                const img = document.createElement("img");
                img.src = safeUrl(d.plantImage);
                img.alt = String(d.plantName || "BC Native Plant");
                img.loading = "lazy";
                a.appendChild(img);
            }
            const meta = document.createElement("div");
            meta.className = "wcpp-lg-blk-plant-meta";
            const nm = document.createElement("div");
            nm.className = "wcpp-lg-blk-plant-name";
            nm.textContent = String(d.plantName || "BC Native Plant");
            meta.appendChild(nm);
            if (d.plantBotanical) {
                const bt = document.createElement("div");
                bt.className = "wcpp-lg-blk-plant-bot";
                bt.textContent = String(d.plantBotanical);
                meta.appendChild(bt);
            }
            if (d.plantSummary) {
                const ds = document.createElement("p");
                ds.className = "wcpp-lg-blk-plant-desc";
                ds.textContent = String(d.plantSummary);
                meta.appendChild(ds);
            }
            a.appendChild(meta);
            wrap.appendChild(a);
        }
        return wrap;
    }

    // =========================================================================
    // APPLY LAYOUT TO LIVE DOM (PUBLIC + EDIT MODE)
    // =========================================================================
    function applyVisibilityClasses(el, cfg) {
        el.classList.toggle("wcpp-lg-hidden", Boolean(cfg && cfg.hidden));
        el.classList.toggle("wcpp-lg-hide-mobile", Boolean(cfg && cfg.hideMobile));
        el.classList.toggle("wcpp-lg-hide-desktop", Boolean(cfg && cfg.hideDesktop));
    }

    function applyPageLayout() {
        if (!isSupportedPage()) return;
        indexMainSections();
        const main = getMainEl();
        if (!main) return;
        const layout = activePageLayout() || {};

        // 1. Sync custom sections in <main>
        const customSecs = Array.isArray(layout.customSections) ? layout.customSections : [];
        const customIds = new Set(customSecs.map((c) => c.id));
        Array.from(main.querySelectorAll('[data-wcpp-custom-sec="1"]')).forEach((el) => {
            if (!customIds.has(el.dataset.wcppSecKey)) el.remove();
        });
        customSecs.forEach((cs) => {
            let secEl = main.querySelector('[data-wcpp-sec-key="' + CSS.escape(cs.id) + '"]');
            if (!secEl) {
                secEl = document.createElement("section");
                secEl.className = "wcpp-lg-custom-section";
                secEl.dataset.wcppCustomSec = "1";
                secEl.dataset.wcppSecKey = cs.id;
                secEl.dataset.wcppSecLabel = cs.title || "Custom Section";
                main.appendChild(secEl);
            } else {
                secEl.dataset.wcppSecLabel = cs.title || "Custom Section";
            }
        });

        // 2. Reorder <main> direct sections
        const order = Array.isArray(layout.sectionOrder) ? layout.sectionOrder : [];
        if (order.length > 0) {
            const byKey = new Map();
            Array.from(main.children).forEach((ch) => {
                if (ch.dataset && ch.dataset.wcppSecKey) byKey.set(ch.dataset.wcppSecKey, ch);
            });
            order.forEach((k) => {
                const el = byKey.get(k);
                if (el && el.parentElement === main) main.appendChild(el);
            });
        }

        // 3. Apply per-section config + inserted blocks + block order/spans
        const allSecs = [];
        const hero = getHeroEl();
        if (hero && hero.dataset.wcppSecKey && hero.parentElement !== main) {
            allSecs.push(hero);
        }
        Array.from(main.children).forEach((ch) => {
            if (ch.dataset && ch.dataset.wcppSecKey) allSecs.push(ch);
        });

        const insertedAll = Array.isArray(layout.insertedBlocks) ? layout.insertedBlocks : [];
        allSecs.forEach((secEl) => {
            const key = secEl.dataset.wcppSecKey;
            const customMeta = customSecs.find((c) => c.id === key);
            const secCfg = Object.assign({}, customMeta || {}, (layout.sections && layout.sections[key]) || {});
            applyVisibilityClasses(secEl, secCfg);

            const gridOn = customMeta ? (secCfg.gridEnabled !== false) : Boolean(secCfg.gridEnabled);
            secEl.classList.toggle("wcpp-lg-grid-12", gridOn);
            if (secCfg.gapPx != null) {
                secEl.style.setProperty("--wcpp-lg-gap", secCfg.gapPx + "px");
            } else {
                secEl.style.removeProperty("--wcpp-lg-gap");
            }

            // Sync inserted blocks for this section
            const secInserted = insertedAll.filter((b) => b.sectionId === key);
            const secInsertedIds = new Set(secInserted.map((b) => b.id));
            Array.from(secEl.querySelectorAll(':scope > [data-wcpp-inserted-blk="1"]')).forEach((el) => {
                if (!secInsertedIds.has(el.dataset.wcppBlkKey)) el.remove();
            });
            secInserted.forEach((blk) => {
                const existing = secEl.querySelector(':scope > [data-wcpp-blk-key="' + CSS.escape(blk.id) + '"]');
                const fresh = renderInsertedBlockEl(blk);
                if (existing) {
                    existing.replaceWith(fresh);
                } else {
                    secEl.appendChild(fresh);
                }
            });

            // Reorder blocks & apply spans + visibility
            const blockOrder = Array.isArray(secCfg.blockOrder) ? secCfg.blockOrder : [];
            if (blockOrder.length > 0) {
                const bMap = new Map();
                Array.from(secEl.children).forEach((ch) => {
                    if (ch.dataset && ch.dataset.wcppBlkKey) bMap.set(ch.dataset.wcppBlkKey, ch);
                });
                blockOrder.forEach((bk) => {
                    const bel = bMap.get(bk);
                    if (bel && bel.parentElement === secEl) secEl.appendChild(bel);
                });
            }

            Array.from(secEl.children).forEach((ch) => {
                if (!ch.dataset || !ch.dataset.wcppBlkKey) return;
                const bk = ch.dataset.wcppBlkKey;
                const insMeta = secInserted.find((b) => b.id === bk);
                const bCfg = Object.assign({}, insMeta || {}, (secCfg.blocks && secCfg.blocks[bk]) || {});
                applyVisibilityClasses(ch, bCfg);
                if (bCfg.gridCols != null && Number(bCfg.gridCols) >= 1) {
                    ch.classList.add("wcpp-lg-custom-cols");
                    ch.style.setProperty("--wcpp-lg-cols", String(Math.max(1, Math.min(8, Math.round(Number(bCfg.gridCols))))));
                } else {
                    ch.classList.remove("wcpp-lg-custom-cols");
                    ch.style.removeProperty("--wcpp-lg-cols");
                }
                if (gridOn) {
                    const sp = Math.max(1, Math.min(12, Number(bCfg.span || (insMeta && insMeta.span) || 6)));
                    ch.style.setProperty("--wcpp-lg-span", String(sp));
                    if (bCfg.colStart != null) {
                        ch.style.setProperty("--wcpp-lg-col-start", String(Math.max(1, Math.min(12, Number(bCfg.colStart)))));
                    } else {
                        ch.style.removeProperty("--wcpp-lg-col-start");
                    }
                    if (bCfg.rowStart != null) {
                        // In edit mode row 1 is occupied by .wcpp-lg-sec-bar, so offset by +1 in edit mode
                        const effRow = editMode ? (Number(bCfg.rowStart) + 1) : Number(bCfg.rowStart);
                        ch.style.setProperty("--wcpp-lg-row-start", String(Math.max(1, effRow)));
                    } else {
                        ch.style.removeProperty("--wcpp-lg-row-start");
                    }
                    const rsp = Math.max(1, Math.min(24, Number(bCfg.rowSpan || (insMeta && insMeta.rowSpan) || 1)));
                    ch.style.setProperty("--wcpp-lg-row-span", String(rsp));
                    if (bCfg.zIndex != null) {
                        ch.style.setProperty("--wcpp-lg-z", String(Math.max(1, Math.min(50, Number(bCfg.zIndex)))));
                    } else {
                        ch.style.removeProperty("--wcpp-lg-z");
                    }
                } else {
                    ch.style.removeProperty("--wcpp-lg-span");
                    ch.style.removeProperty("--wcpp-lg-col-start");
                    ch.style.removeProperty("--wcpp-lg-row-start");
                    ch.style.removeProperty("--wcpp-lg-row-span");
                    ch.style.removeProperty("--wcpp-lg-z");
                }
            });
            if (gridOn && secCfg.rows) {
                secEl.style.minHeight = (Math.max(2, Number(secCfg.rows)) * 68) + "px";
            } else {
                secEl.style.removeProperty("min-height");
            }
        });
        applyImageTransforms(layout);
    }

    // =========================================================================
    // NON-DESTRUCTIVE IMAGE MOVE / RESIZE / STRETCH EDITOR
    // =========================================================================
    let selectedImgEl = null;
    let imgLockRatio = true;

    function indexPageImages() {
        const main = getMainEl();
        if (!main) return [];
        const counts = {};
        const imgs = Array.from(main.querySelectorAll("img"));
        imgs.forEach((img) => {
            const rawSrc = img.getAttribute("src") || "img";
            const base = rawSrc.split("?")[0].split("/").pop() || "img";
            const idx = counts[base] || 0;
            counts[base] = idx + 1;
            img.dataset.wcppImgKey = "img:" + base + "#" + idx;
        });
        return imgs;
    }

    function applyImageTransforms(layoutObj) {
        const imgs = indexPageImages();
        const map = (layoutObj && layoutObj.images) || {};
        imgs.forEach((img) => {
            const key = img.dataset.wcppImgKey;
            const cfg = key && map[key];
            if (!cfg) {
                if (img.dataset.wcppImgStyled === "1") {
                    img.style.removeProperty("width");
                    img.style.removeProperty("height");
                    img.style.removeProperty("max-width");
                    img.style.removeProperty("object-fit");
                    img.style.removeProperty("transform");
                    delete img.dataset.wcppImgStyled;
                }
                return;
            }
            img.dataset.wcppImgStyled = "1";
            if (typeof cfg.w === "number" && cfg.w > 8) {
                img.style.setProperty("width", Math.round(cfg.w) + "px", "important");
                img.style.setProperty("max-width", "none", "important");
            }
            if (typeof cfg.h === "number" && cfg.h > 8) {
                img.style.setProperty("height", Math.round(cfg.h) + "px", "important");
            }
            if (cfg.fit) {
                img.style.objectFit = cfg.fit;
            }
            const dx = Number(cfg.dx) || 0;
            const dy = Number(cfg.dy) || 0;
            if (dx !== 0 || dy !== 0) {
                img.style.transform = "translate(" + Math.round(dx) + "px, " + Math.round(dy) + "px)";
            } else {
                img.style.removeProperty("transform");
            }
        });
        if (selectedImgEl) syncImgBoxRect();
    }

    function syncImgBoxRect() {
        const box = document.getElementById("wcppLgImgBox");
        if (!box || !selectedImgEl || !document.body.contains(selectedImgEl)) return;
        const r = selectedImgEl.getBoundingClientRect();
        box.style.left = r.left + "px";
        box.style.top = r.top + "px";
        box.style.width = Math.max(16, r.width) + "px";
        box.style.height = Math.max(16, r.height) + "px";
    }

    function deselectEditableImage() {
        selectedImgEl = null;
        const box = document.getElementById("wcppLgImgBox");
        if (box) box.remove();
    }

    function selectEditableImage(img) {
        if (!editMode || !img) return;
        if (!img.dataset.wcppImgKey) indexPageImages();
        const key = img.dataset.wcppImgKey;
        if (!key) return;
        selectedImgEl = img;
        let box = document.getElementById("wcppLgImgBox");
        if (!box) {
            box = document.createElement("div");
            box.id = "wcppLgImgBox";
            box.innerHTML =
                '<div class="wcpp-lg-img-bar">' +
                    '<span id="wcppLgImgDims">Image</span>' +
                    '<button type="button" id="wcppLgImgLock" aria-pressed="' + (imgLockRatio ? "true" : "false") + '" title="Toggle proportional resize vs free stretch">' + (imgLockRatio ? "Lock Ratio" : "Free Stretch") + '</button>' +
                    '<button type="button" id="wcppLgImgReset" title="Reset image size & position">Reset</button>' +
                    '<button type="button" id="wcppLgImgDone">Done</button>' +
                '</div>' +
                '<div class="wcpp-lg-img-h h-e" data-mode="e" title="Stretch width"></div>' +
                '<div class="wcpp-lg-img-h h-s" data-mode="s" title="Stretch height"></div>' +
                '<div class="wcpp-lg-img-h h-se" data-mode="se" title="Resize"></div>';
            document.body.appendChild(box);

            box.querySelector("#wcppLgImgLock").addEventListener("click", (ev) => {
                ev.stopPropagation();
                imgLockRatio = !imgLockRatio;
                const b = ev.currentTarget;
                b.setAttribute("aria-pressed", imgLockRatio ? "true" : "false");
                b.textContent = imgLockRatio ? "Lock Ratio" : "Free Stretch";
            });
            box.querySelector("#wcppLgImgReset").addEventListener("click", (ev) => {
                ev.stopPropagation();
                if (!selectedImgEl || !draftPageLayout) return;
                const k = selectedImgEl.dataset.wcppImgKey;
                if (draftPageLayout.images && draftPageLayout.images[k]) {
                    pushUndo();
                    delete draftPageLayout.images[k];
                    dirty = true;
                    applyImageTransforms(draftPageLayout);
                    renderBanner();
                    showToast("Image reset to default.");
                }
            });
            box.querySelector("#wcppLgImgDone").addEventListener("click", (ev) => {
                ev.stopPropagation();
                deselectEditableImage();
            });

            box.addEventListener("pointerdown", (ev) => {
                if (ev.target.closest(".wcpp-lg-img-bar")) return;
                if (!selectedImgEl || !draftPageLayout) return;
                ev.preventDefault();
                ev.stopPropagation();
                const mode = (ev.target.dataset && ev.target.dataset.mode) || "move";
                const k = selectedImgEl.dataset.wcppImgKey;
                if (!draftPageLayout.images) draftPageLayout.images = {};
                const rect = selectedImgEl.getBoundingClientRect();
                const prev = draftPageLayout.images[k] || {};
                const startX = ev.clientX;
                const startY = ev.clientY;
                const startDx = Number(prev.dx) || 0;
                const startDy = Number(prev.dy) || 0;
                const startW = Number(prev.w) || rect.width;
                const startH = Number(prev.h) || rect.height;
                const ratio = startH > 0 ? startW / startH : 1;
                let moved = false;

                function onMove(mv) {
                    const mx = mv.clientX - startX;
                    const my = mv.clientY - startY;
                    if (!moved && Math.abs(mx) < 2 && Math.abs(my) < 2) return;
                    if (!moved) {
                        pushUndo();
                        moved = true;
                    }
                    const next = Object.assign({}, draftPageLayout.images[k] || { dx: startDx, dy: startDy, w: startW, h: startH });
                    if (mode === "move") {
                        next.dx = Math.round(startDx + mx);
                        next.dy = Math.round(startDy + my);
                    } else if (mode === "e") {
                        next.w = Math.max(16, Math.round(startW + mx));
                        if (imgLockRatio) next.h = Math.max(16, Math.round(next.w / ratio));
                        next.fit = imgLockRatio ? "contain" : "fill";
                    } else if (mode === "s") {
                        next.h = Math.max(16, Math.round(startH + my));
                        if (imgLockRatio) next.w = Math.max(16, Math.round(next.h * ratio));
                        next.fit = imgLockRatio ? "contain" : "fill";
                    } else if (mode === "se") {
                        next.w = Math.max(16, Math.round(startW + mx));
                        next.h = imgLockRatio
                            ? Math.max(16, Math.round(next.w / ratio))
                            : Math.max(16, Math.round(startH + my));
                        next.fit = imgLockRatio ? "contain" : "fill";
                    }
                    draftPageLayout.images[k] = next;
                    dirty = true;
                    applyImageTransforms(draftPageLayout);
                    const dims = document.getElementById("wcppLgImgDims");
                    if (dims) dims.textContent = Math.round(next.w || startW) + "×" + Math.round(next.h || startH);
                }

                function onUp() {
                    window.removeEventListener("pointermove", onMove);
                    window.removeEventListener("pointerup", onUp);
                    if (moved) renderBanner();
                }

                window.addEventListener("pointermove", onMove);
                window.addEventListener("pointerup", onUp);
            });
        }
        syncImgBoxRect();
        const r = img.getBoundingClientRect();
        const dims = document.getElementById("wcppLgImgDims");
        if (dims) dims.textContent = Math.round(r.width) + "×" + Math.round(r.height);
    }

    document.addEventListener("click", (e) => {
        if (!editMode) return;
        const img = e.target && e.target.closest && e.target.closest("main img");
        if (img) {
            e.preventDefault();
            e.stopPropagation();
            selectEditableImage(img);
            return;
        }
        if (selectedImgEl && !e.target.closest("#wcppLgImgBox")) {
            deselectEditableImage();
        }
    }, true);

    window.addEventListener("scroll", syncImgBoxRect, { passive: true });
    window.addEventListener("resize", syncImgBoxRect, { passive: true });

    function applySidebarLayout() {
        const list = indexSidebarCards();
        if (!list) return;
        const sbLayout = activeSidebarLayout() || {};
        const secCfg = (sbLayout.sections && sbLayout.sections.sidebar) || {};
        const insertedAll = Array.isArray(sbLayout.insertedBlocks) ? sbLayout.insertedBlocks : [];
        const sbInserted = insertedAll.filter((b) => b.sectionId === "sidebar");
        const sbInsertedIds = new Set(sbInserted.map((b) => b.id));

        Array.from(list.querySelectorAll(':scope > [data-wcpp-inserted-blk="1"]')).forEach((el) => {
            if (!sbInsertedIds.has(el.dataset.wcppBlkKey)) el.remove();
        });
        sbInserted.forEach((blk) => {
            const existing = list.querySelector(':scope > [data-wcpp-blk-key="' + CSS.escape(blk.id) + '"]');
            const fresh = renderInsertedBlockEl(blk);
            if (existing) existing.replaceWith(fresh);
            else list.appendChild(fresh);
        });

        const order = Array.isArray(secCfg.blockOrder) ? secCfg.blockOrder : [];
        if (order.length > 0) {
            const map = new Map();
            Array.from(list.children).forEach((ch) => {
                if (ch.dataset && ch.dataset.wcppBlkKey) map.set(ch.dataset.wcppBlkKey, ch);
            });
            order.forEach((bk) => {
                const el = map.get(bk);
                if (el && el.parentElement === list) list.appendChild(el);
            });
        }

        Array.from(list.children).forEach((ch) => {
            if (!ch.dataset || !ch.dataset.wcppBlkKey) return;
            const bk = ch.dataset.wcppBlkKey;
            const insMeta = sbInserted.find((b) => b.id === bk);
            const bCfg = Object.assign(
                {},
                insMeta || {},
                (sbLayout.sections && sbLayout.sections[bk]) || {},
                (secCfg.blocks && secCfg.blocks[bk]) || {}
            );
            applyVisibilityClasses(ch, bCfg);
        });
    }

    function applyAll() {
        applyPageLayout();
        applySidebarLayout();
    }

    // =========================================================================
    // DRAFT MUTATION HELPERS
    // =========================================================================
    function ensureSectionDraft(layoutObj, secKey) {
        if (!layoutObj.sections) layoutObj.sections = {};
        if (!layoutObj.sections[secKey]) layoutObj.sections[secKey] = {};
        return layoutObj.sections[secKey];
    }

    function ensureBlockDraft(layoutObj, secKey, blkKey) {
        const s = ensureSectionDraft(layoutObj, secKey);
        if (!s.blocks) s.blocks = {};
        if (!s.blocks[blkKey]) s.blocks[blkKey] = {};
        return s.blocks[blkKey];
    }

    function currentMainSectionOrder() {
        const main = getMainEl();
        if (!main) return [];
        return Array.from(main.children)
            .filter((ch) => ch.dataset && ch.dataset.wcppSecKey)
            .map((ch) => ch.dataset.wcppSecKey);
    }

    function currentBlockOrder(secEl) {
        if (!secEl) return [];
        return Array.from(secEl.children)
            .filter((ch) => ch.dataset && ch.dataset.wcppBlkKey)
            .map((ch) => ch.dataset.wcppBlkKey);
    }

    function moveSectionByDelta(secKey, delta) {
        const order = currentMainSectionOrder();
        const i = order.indexOf(secKey);
        if (i < 0) return;
        const j = i + delta;
        if (j < 0 || j >= order.length) return;
        pushUndo();
        const tmp = order[i];
        order[i] = order[j];
        order[j] = tmp;
        draftPageLayout.sectionOrder = order;
        applyAll();
        refreshEditorChrome();
    }

    function reorderSectionBefore(dragKey, targetKey) {
        if (!dragKey || !targetKey || dragKey === targetKey) return;
        const order = currentMainSectionOrder();
        const from = order.indexOf(dragKey);
        const to = order.indexOf(targetKey);
        if (from < 0 || to < 0) return;
        pushUndo();
        order.splice(from, 1);
        const insertAt = order.indexOf(targetKey);
        order.splice(insertAt, 0, dragKey);
        draftPageLayout.sectionOrder = order;
        applyAll();
        refreshEditorChrome();
    }

    function moveBlockByDelta(secEl, secKey, blkKey, delta, isSidebar) {
        const order = currentBlockOrder(secEl);
        const i = order.indexOf(blkKey);
        if (i < 0) return;
        const j = i + delta;
        if (j < 0 || j >= order.length) return;
        pushUndo();
        const tmp = order[i];
        order[i] = order[j];
        order[j] = tmp;
        const targetLayout = isSidebar ? activeSidebarLayout() : draftPageLayout;
        ensureSectionDraft(targetLayout, secKey).blockOrder = order;
        applyAll();
        refreshEditorChrome();
    }

    function reorderBlockBefore(secEl, secKey, dragKey, targetKey, isSidebar) {
        if (!dragKey || !targetKey || dragKey === targetKey) return;
        const order = currentBlockOrder(secEl);
        const from = order.indexOf(dragKey);
        const to = order.indexOf(targetKey);
        if (from < 0 || to < 0) return;
        pushUndo();
        order.splice(from, 1);
        const insertAt = order.indexOf(targetKey);
        order.splice(insertAt, 0, dragKey);
        const targetLayout = isSidebar ? activeSidebarLayout() : draftPageLayout;
        ensureSectionDraft(targetLayout, secKey).blockOrder = order;
        applyAll();
        refreshEditorChrome();
    }

    function setBlockGeometry(secKey, blkKey, patch) {
        pushUndo();
        const b = ensureBlockDraft(draftPageLayout, secKey, blkKey);
        if (patch.colStart !== undefined) b.colStart = Math.max(1, Math.min(12, Math.round(patch.colStart)));
        if (patch.span !== undefined) b.span = Math.max(1, Math.min(12, Math.round(patch.span)));
        if (patch.rowStart !== undefined) b.rowStart = Math.max(1, Math.min(60, Math.round(patch.rowStart)));
        if (patch.rowSpan !== undefined) b.rowSpan = Math.max(1, Math.min(24, Math.round(patch.rowSpan)));
        if (patch.zIndex !== undefined) b.zIndex = Math.max(1, Math.min(50, Math.round(patch.zIndex)));
        if (patch.gridCols === null || patch.gridCols === 0) {
            delete b.gridCols;
        } else if (patch.gridCols !== undefined) {
            b.gridCols = Math.max(1, Math.min(8, Math.round(patch.gridCols)));
        }
        if (Array.isArray(draftPageLayout.insertedBlocks)) {
            const ins = draftPageLayout.insertedBlocks.find((x) => x.id === blkKey);
            if (ins) Object.assign(ins, b);
        }
        applyAll();
        refreshEditorChrome();
    }

    function setBlockSpan(secKey, blkKey, newSpan) {
        setBlockGeometry(secKey, blkKey, { span: newSpan });
    }

    function addSectionRow(secKey) {
        pushUndo();
        const s = ensureSectionDraft(draftPageLayout, secKey);
        s.gridEnabled = true;
        s.rows = Math.min(60, (Number(s.rows) || 4) + 2);
        applyAll();
        refreshEditorChrome();
        showToast("Expanded section to " + s.rows + " rows.");
    }

    function toggleFlag(layoutObj, secKey, blkKey, flagName, isSidebar) {
        pushUndo();
        if (blkKey) {
            const b = ensureBlockDraft(layoutObj, secKey, blkKey);
            b[flagName] = !b[flagName];
            if (!b[flagName]) delete b[flagName];
            // Also mirror sidebar:N visibility onto top-level sections[blkKey] for Worker early-paint CSS
            if (isSidebar && blkKey.startsWith("sidebar:")) {
                const sbSec = ensureSectionDraft(layoutObj, blkKey);
                if (b[flagName]) sbSec[flagName] = true;
                else delete sbSec[flagName];
            }
        } else {
            const s = ensureSectionDraft(layoutObj, secKey);
            s[flagName] = !s[flagName];
            if (!s[flagName]) delete s[flagName];
        }
        applyAll();
        refreshEditorChrome();
    }

    function toggleSectionGrid(secKey) {
        pushUndo();
        const s = ensureSectionDraft(draftPageLayout, secKey);
        const isCustom = Array.isArray(draftPageLayout.customSections)
            && draftPageLayout.customSections.some((c) => c.id === secKey);
        const cur = isCustom ? (s.gridEnabled !== false) : Boolean(s.gridEnabled);
        s.gridEnabled = !cur;
        applyAll();
        refreshEditorChrome();
    }

    function addCustomSection() {
        pushUndo();
        if (!Array.isArray(draftPageLayout.customSections)) draftPageLayout.customSections = [];
        const newId = uid("sec_custom");
        const num = draftPageLayout.customSections.length + 1;
        draftPageLayout.customSections.push({
            id: newId,
            title: "Custom Section " + num,
            gridEnabled: true,
            gapPx: 16
        });
        const order = currentMainSectionOrder();
        order.push(newId);
        draftPageLayout.sectionOrder = order;
        applyAll();
        refreshEditorChrome();
        const el = document.querySelector('[data-wcpp-sec-key="' + CSS.escape(newId) + '"]');
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
        showToast("Added Custom Section — click + Block to add content.");
    }

    function deleteCustomSection(secKey) {
        pushUndo();
        if (Array.isArray(draftPageLayout.customSections)) {
            draftPageLayout.customSections = draftPageLayout.customSections.filter((c) => c.id !== secKey);
        }
        if (Array.isArray(draftPageLayout.sectionOrder)) {
            draftPageLayout.sectionOrder = draftPageLayout.sectionOrder.filter((k) => k !== secKey);
        }
        if (draftPageLayout.sections) delete draftPageLayout.sections[secKey];
        if (Array.isArray(draftPageLayout.insertedBlocks)) {
            draftPageLayout.insertedBlocks = draftPageLayout.insertedBlocks.filter((b) => b.sectionId !== secKey);
        }
        applyAll();
        refreshEditorChrome();
    }

    function deleteInsertedBlock(secKey, blkKey, isSidebar) {
        pushUndo();
        const targetLayout = isSidebar ? activeSidebarLayout() : draftPageLayout;
        if (Array.isArray(targetLayout.insertedBlocks)) {
            targetLayout.insertedBlocks = targetLayout.insertedBlocks.filter((b) => b.id !== blkKey);
        }
        if (targetLayout.sections && targetLayout.sections[secKey]) {
            const s = targetLayout.sections[secKey];
            if (Array.isArray(s.blockOrder)) s.blockOrder = s.blockOrder.filter((k) => k !== blkKey);
            if (s.blocks) delete s.blocks[blkKey];
        }
        applyAll();
        refreshEditorChrome();
    }

    // =========================================================================
    // INSERT / EDIT BLOCK MODAL
    // =========================================================================
    async function loadPlantIndex() {
        if (plantIndexCache) return plantIndexCache;
        try {
            const res = await fetch("/data/plants_search_index.json");
            if (!res.ok) return [];
            const data = await res.json();
            plantIndexCache = Array.isArray(data) ? data : (data.plants || data.items || []);
            return plantIndexCache;
        } catch {
            return [];
        }
    }

    function openBlockModal(secKey, isSidebar, existingBlk) {
        const old = document.getElementById("wcppLgModal");
        if (old) old.remove();

        const isEdit = Boolean(existingBlk);
        let selectedType = isEdit ? existingBlk.type : "text";
        const d = isEdit ? Object.assign({}, existingBlk.data || {}) : {};
        let selectedSpan = isEdit ? (existingBlk.span || 6) : (isSidebar ? 12 : 6);

        const overlay = document.createElement("div");
        overlay.id = "wcppLgModal";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");

        function renderModalInner() {
            const types = [
                { id: "text", label: "Rich Text" },
                { id: "image", label: "Botanical Photo" },
                { id: "cta", label: "CTA Button" },
                { id: "plant", label: "Plant Spotlight" },
                { id: "spacer", label: "Spacer" },
                { id: "divider", label: "Divider" }
            ];

            let fieldsHtml = "";
            if (selectedType === "text") {
                fieldsHtml = `
                    <div class="wcpp-lg-field">
                        <label for="lgBlkHeading">Heading (optional)</label>
                        <input id="lgBlkHeading" type="text" value="${esc(d.heading || "")}" placeholder="e.g. Coastal Planting Tip">
                    </div>
                    <div class="wcpp-lg-field">
                        <label for="lgBlkBody">Body Text</label>
                        <textarea id="lgBlkBody" rows="4" placeholder="Write clear, helpful copy...">${esc(d.body || "")}</textarea>
                    </div>`;
            } else if (selectedType === "image") {
                fieldsHtml = `
                    <div class="wcpp-lg-field">
                        <label for="lgBlkImgUrl">Real Photo URL (Wikimedia / iNaturalist / Site Asset)</label>
                        <input id="lgBlkImgUrl" type="url" value="${esc(d.imageUrl || "")}" placeholder="https://upload.wikimedia.org/...">
                    </div>
                    <div class="wcpp-lg-field">
                        <label for="lgBlkImgAlt">Alt Text (required for accessibility)</label>
                        <input id="lgBlkImgAlt" type="text" value="${esc(d.imageAlt || "")}" placeholder="e.g. Salal blossoms in coastal forest">
                    </div>
                    <div class="wcpp-lg-field">
                        <label for="lgBlkImgCap">Caption (optional)</label>
                        <input id="lgBlkImgCap" type="text" value="${esc(d.caption || "")}" placeholder="Photo credit or location">
                    </div>`;
            } else if (selectedType === "cta") {
                fieldsHtml = `
                    <div class="wcpp-lg-field">
                        <label for="lgBlkCtaLbl">Button Label</label>
                        <input id="lgBlkCtaLbl" type="text" value="${esc(d.buttonLabel || "Explore BC Native Plants")}">
                    </div>
                    <div class="wcpp-lg-field">
                        <label for="lgBlkCtaHref">Destination URL</label>
                        <input id="lgBlkCtaHref" type="text" value="${esc(d.buttonHref || "/plants.html")}" placeholder="/plants.html or https://...">
                    </div>
                    <div class="wcpp-lg-field">
                        <label for="lgBlkCtaStyle">Style</label>
                        <select id="lgBlkCtaStyle">
                            <option value="primary" ${d.buttonStyle !== "secondary" && d.buttonStyle !== "outline" ? "selected" : ""}>Forest Primary</option>
                            <option value="secondary" ${d.buttonStyle === "secondary" ? "selected" : ""}>Sage Secondary</option>
                            <option value="outline" ${d.buttonStyle === "outline" ? "selected" : ""}>Outline</option>
                        </select>
                    </div>`;
            } else if (selectedType === "spacer") {
                fieldsHtml = `
                    <div class="wcpp-lg-field">
                        <label for="lgBlkSpacerH">Height (px)</label>
                        <input id="lgBlkSpacerH" type="number" min="8" max="240" value="${esc(d.heightPx || 32)}">
                    </div>`;
            } else if (selectedType === "divider") {
                fieldsHtml = `<p style="margin:0;font-size:0.8125rem;color:#475569;">Adds a subtle botanical horizontal rule between blocks.</p>`;
            } else if (selectedType === "plant") {
                fieldsHtml = `
                    <div class="wcpp-lg-field">
                        <label for="lgBlkPlantSearch">Search BC Native Plant Directory</label>
                        <input id="lgBlkPlantSearch" type="text" placeholder="Type common or Latin name (e.g. Salal, Mahonia)...">
                        <div class="wcpp-lg-plant-results" id="lgBlkPlantResults">
                            <div style="padding:8px 10px;font-size:0.78rem;color:#64748b;">Type 2+ letters to search live plant dataset...</div>
                        </div>
                    </div>
                    <div class="wcpp-lg-field">
                        <label>Selected Plant</label>
                        <input id="lgBlkPlantChosen" type="text" readonly value="${esc(d.plantName ? (d.plantName + (d.plantBotanical ? " (" + d.plantBotanical + ")" : "")) : "None selected")}">
                    </div>`;
            }

            const spanHtml = isSidebar ? "" : `
                <div class="wcpp-lg-field">
                    <label for="lgBlkSpan">Desktop Grid Width (1–12 Columns)</label>
                    <select id="lgBlkSpan">
                        ${[12, 8, 6, 4, 3].map((n) => `<option value="${n}" ${Number(selectedSpan) === n ? "selected" : ""}>${n} / 12 cols (${Math.round((n / 12) * 100)}%)</option>`).join("")}
                    </select>
                </div>`;

            overlay.innerHTML = `
                <div class="wcpp-lg-modal-card">
                    <div class="wcpp-lg-modal-head">
                        <h3>${isEdit ? "Edit Block" : "Insert New Block"}</h3>
                        <button type="button" class="wcpp-lg-mbtn" id="lgModalClose" aria-label="Close">${SVG.close}</button>
                    </div>
                    <div class="wcpp-lg-modal-body">
                        ${!isEdit ? `<div class="wcpp-lg-type-grid">${types.map((t) => `<button type="button" class="wcpp-lg-type-btn ${selectedType === t.id ? "is-selected" : ""}" data-btype="${t.id}">${t.label}</button>`).join("")}</div>` : ""}
                        ${fieldsHtml}
                        ${spanHtml}
                    </div>
                    <div class="wcpp-lg-modal-foot">
                        <button type="button" class="wcpp-lg-mbtn" id="lgModalCancel">Cancel</button>
                        <button type="button" class="wcpp-lg-mbtn is-primary" id="lgModalSubmit">${isEdit ? "Update Block" : "Insert Block"}</button>
                    </div>
                </div>
            `;

            overlay.querySelector("#lgModalClose").onclick = () => overlay.remove();
            overlay.querySelector("#lgModalCancel").onclick = () => overlay.remove();
            overlay.querySelectorAll("[data-btype]").forEach((btn) => {
                btn.onclick = () => {
                    selectedType = btn.dataset.btype;
                    renderModalInner();
                };
            });

            if (selectedType === "plant") {
                const searchInput = overlay.querySelector("#lgBlkPlantSearch");
                const resultsBox = overlay.querySelector("#lgBlkPlantResults");
                const chosenInput = overlay.querySelector("#lgBlkPlantChosen");
                searchInput.oninput = async () => {
                    const normQ = (s) => String(s || "").toLowerCase().replace(/×/g, "x").replace(/['‘’‚‛"“”„‟`´]/g, "").replace(/\s+/g, " ").trim();
                    const q = normQ(searchInput.value);
                    if (q.length < 2) {
                        resultsBox.innerHTML = '<div style="padding:8px 10px;font-size:0.78rem;color:#64748b;">Type 2+ letters to search live plant dataset...</div>';
                        return;
                    }
                    const list = await loadPlantIndex();
                    const hits = list.filter((p) => {
                        const cn = normQ(p.c || p.Common_Name || p.name || "");
                        const bn = normQ(p.b || p.Botanical_Name || p.botanical || "");
                        return cn.includes(q) || bn.includes(q);
                    }).slice(0, 12);
                    if (!hits.length) {
                        resultsBox.innerHTML = '<div style="padding:8px 10px;font-size:0.78rem;color:#64748b;">No matching plants found.</div>';
                        return;
                    }
                    resultsBox.replaceChildren();
                    hits.forEach((p) => {
                        const cn = p.c || p.Common_Name || p.name || "";
                        const bn = p.b || p.Botanical_Name || p.botanical || "";
                        const slug = p.s || p.URL_Slug || p.slug || "";
                        const img = p.i || p.Image_URL || p.img || "";
                        const desc = p.d || p.Description || "";
                        const row = document.createElement("div");
                        row.className = "wcpp-lg-plant-opt";
                        row.innerHTML = `<span><strong>${esc(cn)}</strong> <em style="color:#4a7c59;">${esc(bn)}</em></span><span style="color:#64748b;">Select</span>`;
                        row.onclick = () => {
                            d.plantSlug = slug;
                            d.plantName = cn;
                            d.plantBotanical = bn;
                            d.plantImage = img;
                            d.plantSummary = desc;
                            chosenInput.value = cn + (bn ? " (" + bn + ")" : "");
                        };
                        resultsBox.appendChild(row);
                    });
                };
            }

            overlay.querySelector("#lgModalSubmit").onclick = () => {
                const newData = {};
                if (selectedType === "text") {
                    newData.heading = (overlay.querySelector("#lgBlkHeading").value || "").trim();
                    newData.body = (overlay.querySelector("#lgBlkBody").value || "").trim();
                    if (!newData.heading && !newData.body) { showToast("Add a heading or body text.", true); return; }
                } else if (selectedType === "image") {
                    const url = safeUrl(overlay.querySelector("#lgBlkImgUrl").value);
                    if (!url) { showToast("Enter a valid https:// or / image URL.", true); return; }
                    newData.imageUrl = url;
                    newData.imageAlt = (overlay.querySelector("#lgBlkImgAlt").value || "").trim() || "Botanical photograph";
                    newData.caption = (overlay.querySelector("#lgBlkImgCap").value || "").trim();
                } else if (selectedType === "cta") {
                    newData.buttonLabel = (overlay.querySelector("#lgBlkCtaLbl").value || "").trim() || "Learn More";
                    newData.buttonHref = safeUrl(overlay.querySelector("#lgBlkCtaHref").value) || "/plants.html";
                    newData.buttonStyle = overlay.querySelector("#lgBlkCtaStyle").value || "primary";
                } else if (selectedType === "spacer") {
                    newData.heightPx = Math.max(8, Math.min(240, Number(overlay.querySelector("#lgBlkSpacerH").value) || 32));
                } else if (selectedType === "plant") {
                    if (!d.plantName) { showToast("Select a plant from the search results.", true); return; }
                    Object.assign(newData, {
                        plantSlug: d.plantSlug || "",
                        plantName: d.plantName || "",
                        plantBotanical: d.plantBotanical || "",
                        plantImage: d.plantImage || "",
                        plantSummary: d.plantSummary || ""
                    });
                }

                const spanEl = overlay.querySelector("#lgBlkSpan");
                const chosenSpan = spanEl ? Number(spanEl.value) : 12;

                pushUndo();
                const targetLayout = isSidebar ? activeSidebarLayout() : draftPageLayout;
                if (!Array.isArray(targetLayout.insertedBlocks)) targetLayout.insertedBlocks = [];

                if (isEdit) {
                    const idx = targetLayout.insertedBlocks.findIndex((b) => b.id === existingBlk.id);
                    if (idx >= 0) {
                        targetLayout.insertedBlocks[idx].data = newData;
                        targetLayout.insertedBlocks[idx].span = chosenSpan;
                    }
                    if (!isSidebar) {
                        ensureBlockDraft(targetLayout, secKey, existingBlk.id).span = chosenSpan;
                    }
                } else {
                    const newBlk = {
                        id: uid("blk"),
                        type: selectedType,
                        sectionId: secKey,
                        span: chosenSpan,
                        data: newData
                    };
                    targetLayout.insertedBlocks.push(newBlk);
                    const secDraft = ensureSectionDraft(targetLayout, secKey);
                    if (!isSidebar && secDraft.gridEnabled === undefined) {
                        secDraft.gridEnabled = true;
                    }
                }

                overlay.remove();
                applyAll();
                refreshEditorChrome();
                showToast(isEdit ? "Block updated." : "Block inserted.");
            };
        }

        renderModalInner();
        overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
        document.body.appendChild(overlay);
    }

    // =========================================================================
    // EDITOR CHROME (BANNER, SECTION BARS, BLOCK BARS, DRAG & RESIZE)
    // =========================================================================
    let dragState = null;

    function clearEditorChrome() {
        document.querySelectorAll(".wcpp-lg-sec-bar, .wcpp-lg-guides-overlay, .wcpp-lg-blk-bar, .wcpp-lg-resize-handle, .wcpp-lg-resize-bottom, .wcpp-lg-resize-corner, .wcpp-lg-cols-handle, .wcpp-lg-cols-hud").forEach((el) => el.remove());
        document.querySelectorAll("[data-wcpp-sec-key], [data-wcpp-blk-key]").forEach((el) => {
            el.removeAttribute("draggable");
            el.classList.remove("wcpp-lg-drag-over", "wcpp-lg-blk-drag-over");
        });
    }

    function refreshEditorChrome() {
        clearEditorChrome();
        if (!editMode) return;

        const main = getMainEl();
        const hero = getHeroEl();
        const layout = draftPageLayout || {};
        const customSecs = Array.isArray(layout.customSections) ? layout.customSections : [];

        // Attach section chrome to Hero + Main sections
        const secs = [];
        if (hero && hero.dataset.wcppSecKey && hero.parentElement !== main) secs.push(hero);
        if (main) {
            Array.from(main.children).forEach((ch) => {
                if (ch.dataset && ch.dataset.wcppSecKey) secs.push(ch);
            });
        }

        secs.forEach((secEl) => {
            const secKey = secEl.dataset.wcppSecKey;
            const isHero = secKey === "hero" && secEl.parentElement !== main;
            const isCustom = customSecs.some((c) => c.id === secKey);
            const secCfg = (layout.sections && layout.sections[secKey]) || {};
            const gridOn = isCustom ? (secCfg.gridEnabled !== false) : Boolean(secCfg.gridEnabled);

            const bar = document.createElement("div");
            bar.className = "wcpp-lg-sec-bar";
            bar.innerHTML = `
                <div class="wcpp-lg-sec-bar-left">
                    <span class="wcpp-lg-drag-handle" title="${isHero ? "Hero Banner" : "Drag section to reorder"}">${SVG.grip}<span>${esc(secEl.dataset.wcppSecLabel || secKey)}</span></span>
                    ${!isHero ? `<button type="button" class="wcpp-lg-chip-btn" data-act="sec-up" title="Move section up">${SVG.up}</button><button type="button" class="wcpp-lg-chip-btn" data-act="sec-down" title="Move section down">${SVG.down}</button>` : ""}
                </div>
                <div class="wcpp-lg-sec-bar-right">
                    <button type="button" class="wcpp-lg-chip-btn ${gridOn ? "is-active-green" : ""}" data-act="sec-grid" aria-pressed="${gridOn}" title="Toggle 12-column Fluid Engine grid">${SVG.grid}<span>12-Col</span></button>
                    ${gridOn ? `<button type="button" class="wcpp-lg-chip-btn" data-act="sec-add-row" title="Add 2 more rows to this section">${SVG.plus}<span>Rows</span></button>` : ""}
                    <button type="button" class="wcpp-lg-chip-btn" data-act="sec-add-blk" title="Insert new block into this section">${SVG.plus}<span>Block</span></button>
                    <button type="button" class="wcpp-lg-chip-btn" data-act="sec-hide" aria-pressed="${Boolean(secCfg.hidden)}" title="Hide section everywhere">${secCfg.hidden ? SVG.eyeOff : SVG.eye}<span>${secCfg.hidden ? "Hidden" : "Hide"}</span></button>
                    <button type="button" class="wcpp-lg-chip-btn" data-act="sec-hide-m" aria-pressed="${Boolean(secCfg.hideMobile)}" title="Hide on mobile screens">${SVG.mobile}</button>
                    <button type="button" class="wcpp-lg-chip-btn" data-act="sec-hide-d" aria-pressed="${Boolean(secCfg.hideDesktop)}" title="Hide on desktop screens">${SVG.desktop}</button>
                    ${isCustom ? `<button type="button" class="wcpp-lg-chip-btn is-del" data-act="sec-del" title="Delete custom section">${SVG.trash}</button>` : ""}
                </div>
            `;

            bar.querySelectorAll("[data-act]").forEach((btn) => {
                btn.onclick = (e) => {
                    e.stopPropagation();
                    const act = btn.dataset.act;
                    if (act === "sec-up") moveSectionByDelta(secKey, -1);
                    else if (act === "sec-down") moveSectionByDelta(secKey, 1);
                    else if (act === "sec-grid") toggleSectionGrid(secKey);
                    else if (act === "sec-add-row") addSectionRow(secKey);
                    else if (act === "sec-add-blk") openBlockModal(secKey, false, null);
                    else if (act === "sec-hide") toggleFlag(draftPageLayout, secKey, null, "hidden", false);
                    else if (act === "sec-hide-m") toggleFlag(draftPageLayout, secKey, null, "hideMobile", false);
                    else if (act === "sec-hide-d") toggleFlag(draftPageLayout, secKey, null, "hideDesktop", false);
                    else if (act === "sec-del") deleteCustomSection(secKey);
                };
            });

            // Section drag-and-drop (for <main> sections)
            if (!isHero) {
                const handle = bar.querySelector(".wcpp-lg-drag-handle");
                handle.onmousedown = () => { secEl.setAttribute("draggable", "true"); };
                handle.onmouseup = () => { secEl.removeAttribute("draggable"); };
                secEl.ondragstart = (e) => {
                    if (dragState && dragState.kind === "block") return;
                    dragState = { kind: "section", key: secKey };
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", "sec:" + secKey);
                };
                secEl.ondragover = (e) => {
                    if (!dragState || dragState.kind !== "section" || dragState.key === secKey) return;
                    e.preventDefault();
                    secEl.classList.add("wcpp-lg-drag-over");
                };
                secEl.ondragleave = () => secEl.classList.remove("wcpp-lg-drag-over");
                secEl.ondrop = (e) => {
                    if (!dragState || dragState.kind !== "section") return;
                    e.preventDefault();
                    secEl.classList.remove("wcpp-lg-drag-over");
                    const fromKey = dragState.key;
                    dragState = null;
                    secEl.removeAttribute("draggable");
                    reorderSectionBefore(fromKey, secKey);
                };
                secEl.ondragend = () => {
                    dragState = null;
                    secEl.removeAttribute("draggable");
                    document.querySelectorAll(".wcpp-lg-drag-over").forEach((x) => x.classList.remove("wcpp-lg-drag-over"));
                };
            }

            secEl.insertBefore(bar, secEl.firstChild);

            // 12-column guide overlay
            if (gridOn) {
                const guides = document.createElement("div");
                guides.className = "wcpp-lg-guides-overlay";
                guides.setAttribute("aria-hidden", "true");
                guides.innerHTML = "<span></span>".repeat(12);
                secEl.insertBefore(guides, bar.nextSibling);
            }

            // Block chrome inside this section
            attachBlockChrome(secEl, secKey, gridOn, false);
        });

        // Sidebar section & widget chrome
        const sbList = getSidebarListEl();
        if (sbList) {
            const sbBar = document.createElement("div");
            sbBar.className = "wcpp-lg-sec-bar";
            sbBar.innerHTML = `
                <div class="wcpp-lg-sec-bar-left">
                    <span class="wcpp-lg-drag-handle" style="cursor:default;">${SVG.sidebar}<span>Sidebar (${sidebarScope === "page" ? "This Page" : "Site-Wide"})</span></span>
                </div>
                <div class="wcpp-lg-sec-bar-right">
                    <button type="button" class="wcpp-lg-chip-btn" data-act="sb-add-blk" title="Insert new widget into Sidebar">${SVG.plus}<span>Block</span></button>
                </div>
            `;
            sbBar.querySelector('[data-act="sb-add-blk"]').onclick = (e) => {
                e.stopPropagation();
                openBlockModal("sidebar", true, null);
            };
            sbList.insertBefore(sbBar, sbList.firstChild);
            attachBlockChrome(sbList, "sidebar", false, true);
        }
    }

    function getGridBlockInfo(blkEl, bCfg) {
        const items = Array.from(blkEl.children).filter((el) => {
            if (el.nodeType !== 1) return false;
            const cl = el.classList;
            return !(
                cl.contains("wcpp-lg-blk-bar") ||
                cl.contains("wcpp-lg-resize-handle") ||
                cl.contains("wcpp-lg-resize-bottom") ||
                cl.contains("wcpp-lg-resize-corner") ||
                cl.contains("wcpp-lg-cols-handle") ||
                cl.contains("wcpp-lg-cols-hud")
            );
        });
        if (items.length < 2) return { isGrid: false };
        const cs = window.getComputedStyle(blkEl);
        const disp = cs.display || "";
        const isGridDisp = disp === "grid" || disp === "inline-grid";
        const isWrapFlex = (disp === "flex" || disp === "inline-flex") && cs.flexWrap !== "nowrap";
        const hasCustom = bCfg && bCfg.gridCols != null && Number(bCfg.gridCols) >= 1;
        if (!isGridDisp && !isWrapFlex && !hasCustom) return { isGrid: false };
        let visualCols = 1;
        if (hasCustom) {
            visualCols = Number(bCfg.gridCols);
        } else if (isGridDisp && cs.gridTemplateColumns && cs.gridTemplateColumns !== "none") {
            const tracks = cs.gridTemplateColumns.trim().split(/\s+/).filter(Boolean);
            visualCols = tracks.length || 1;
        } else {
            const firstTop = items[0].offsetTop;
            visualCols = items.filter((el) => Math.abs(el.offsetTop - firstTop) <= 8).length || 1;
        }
        const maxCols = Math.min(8, items.length);
        visualCols = Math.max(1, Math.min(maxCols, visualCols));
        return {
            isGrid: true,
            count: items.length,
            cols: hasCustom ? Number(bCfg.gridCols) : null,
            visualCols: visualCols,
            maxCols: maxCols
        };
    }

    function attachBlockChrome(secEl, secKey, gridOn, isSidebar) {
        const targetLayout = isSidebar ? activeSidebarLayout() : draftPageLayout;
        const secCfg = (targetLayout && targetLayout.sections && targetLayout.sections[secKey]) || {};
        const insertedList = (targetLayout && Array.isArray(targetLayout.insertedBlocks)) ? targetLayout.insertedBlocks : [];

        Array.from(secEl.children).forEach((blkEl) => {
            if (!blkEl.dataset || !blkEl.dataset.wcppBlkKey) return;
            const blkKey = blkEl.dataset.wcppBlkKey;
            const insObj = insertedList.find((b) => b.id === blkKey) || null;
            const bCfg = Object.assign(
                {},
                insObj || {},
                (isSidebar && targetLayout.sections && targetLayout.sections[blkKey]) || {},
                (secCfg.blocks && secCfg.blocks[blkKey]) || {}
            );
            const curSpan = Number(bCfg.span) || 6;
            const curRowSpan = Number(bCfg.rowSpan) || 1;
            const curZ = Number(bCfg.zIndex) || 2;
            const gridInfo = !isSidebar ? getGridBlockInfo(blkEl, bCfg) : { isGrid: false };
            const curGridCols = gridInfo.isGrid ? (gridInfo.cols || gridInfo.visualCols) : 0;
            const curGridRows = gridInfo.isGrid ? Math.ceil(gridInfo.count / Math.max(1, curGridCols)) : 0;

            const bBar = document.createElement("div");
            bBar.className = "wcpp-lg-blk-bar";
            bBar.innerHTML = `
                <div class="wcpp-lg-blk-bar-grp">
                    <span class="wcpp-lg-blk-btn" data-drag-blk="1" title="${gridOn ? "Drag freely onto any column/row (overlap allowed!)" : "Drag to reorder"}" style="cursor:grab;">${SVG.grip}</span>
                    <button type="button" class="wcpp-lg-blk-btn" data-bact="prev" title="Move earlier">${isSidebar ? SVG.up : SVG.left}</button>
                    <button type="button" class="wcpp-lg-blk-btn" data-bact="next" title="Move later">${isSidebar ? SVG.down : SVG.right}</button>
                    ${gridInfo.isGrid ? `<button type="button" class="wcpp-lg-blk-btn" data-bact="cols-dec" title="Fewer columns (${Math.max(1, curGridCols - 1)} cols)">-</button><button type="button" class="wcpp-lg-span-pill wcpp-lg-cols-pill" data-bact="cols-reset" title="${gridInfo.cols ? "Custom grid — click to reset to Auto" : "Auto grid — use - / + or drag right edge"}" style="border:0;cursor:pointer;background:rgba(255,255,255,0.16);border-radius:4px;padding:1px 6px;color:${gridInfo.cols ? "#fde68a" : "#ffffff"};">${curGridCols}×${curGridRows}</button><button type="button" class="wcpp-lg-blk-btn" data-bact="cols-inc" title="More columns (${Math.min(gridInfo.maxCols, curGridCols + 1)} cols)">+</button>` : ""}
                    ${gridOn ? `<button type="button" class="wcpp-lg-blk-btn" data-bact="span-dec" title="Narrower (-1 col)">-</button><span class="wcpp-lg-span-pill">${curSpan}c×${curRowSpan}r</span><button type="button" class="wcpp-lg-blk-btn" data-bact="span-inc" title="Wider (+1 col)">+</button><button type="button" class="wcpp-lg-blk-btn" data-bact="z-dec" title="Send backward (z-index)">z-</button><span class="wcpp-lg-span-pill" style="color:#fef3c7;">z${curZ}</span><button type="button" class="wcpp-lg-blk-btn" data-bact="z-inc" title="Bring forward (z-index)">z+</button>` : ""}
                </div>
                <div class="wcpp-lg-blk-bar-grp">
                    ${insObj ? `<button type="button" class="wcpp-lg-blk-btn" data-bact="edit" title="Edit block content">${SVG.edit}</button>` : ""}
                    <button type="button" class="wcpp-lg-blk-btn" data-bact="hide" aria-pressed="${Boolean(bCfg.hidden)}" title="Hide block">${bCfg.hidden ? SVG.eyeOff : SVG.eye}</button>
                    <button type="button" class="wcpp-lg-blk-btn" data-bact="hide-m" aria-pressed="${Boolean(bCfg.hideMobile)}" title="Hide on mobile">${SVG.mobile}</button>
                    <button type="button" class="wcpp-lg-blk-btn" data-bact="hide-d" aria-pressed="${Boolean(bCfg.hideDesktop)}" title="Hide on desktop">${SVG.desktop}</button>
                    ${insObj ? `<button type="button" class="wcpp-lg-blk-btn" data-bact="del" title="Delete inserted block" style="color:#fecaca;">${SVG.trash}</button>` : ""}
                </div>
            `;

            bBar.addEventListener("mousedown", (e) => { e.stopPropagation(); }, true);
            bBar.addEventListener("click", (e) => { e.stopPropagation(); }, true);

            bBar.querySelectorAll("[data-bact]").forEach((btn) => {
                btn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const act = btn.dataset.bact;
                    if (act === "prev") moveBlockByDelta(secEl, secKey, blkKey, -1, isSidebar);
                    else if (act === "next") moveBlockByDelta(secEl, secKey, blkKey, 1, isSidebar);
                    else if (act === "span-dec") setBlockSpan(secKey, blkKey, curSpan - 1);
                    else if (act === "span-inc") setBlockSpan(secKey, blkKey, curSpan + 1);
                    else if (act === "cols-dec" && gridInfo.isGrid) setBlockGeometry(secKey, blkKey, { gridCols: Math.max(1, curGridCols - 1) });
                    else if (act === "cols-inc" && gridInfo.isGrid) setBlockGeometry(secKey, blkKey, { gridCols: Math.min(gridInfo.maxCols, curGridCols + 1) });
                    else if (act === "cols-reset" && gridInfo.isGrid && gridInfo.cols) setBlockGeometry(secKey, blkKey, { gridCols: null });
                    else if (act === "z-dec") setBlockGeometry(secKey, blkKey, { zIndex: curZ - 1 });
                    else if (act === "z-inc") setBlockGeometry(secKey, blkKey, { zIndex: curZ + 1 });
                    else if (act === "edit" && insObj) openBlockModal(secKey, isSidebar, insObj);
                    else if (act === "hide") toggleFlag(targetLayout, secKey, blkKey, "hidden", isSidebar);
                    else if (act === "hide-m") toggleFlag(targetLayout, secKey, blkKey, "hideMobile", isSidebar);
                    else if (act === "hide-d") toggleFlag(targetLayout, secKey, blkKey, "hideDesktop", isSidebar);
                    else if (act === "del") deleteInsertedBlock(secKey, blkKey, isSidebar);
                };
            });

            // Fluid Engine free-drag (any col/row, overlap allowed!) on 12-col grid sections;
            // standard HTML5 reorder drag on non-grid sections & sidebar
            const grip = bBar.querySelector('[data-drag-blk="1"]');
            if (gridOn && !isSidebar) {
                grip.onmousedown = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    blkEl.classList.add("wcpp-lg-dragging-fluid");
                    const secRect = secEl.getBoundingClientRect();
                    const colW = Math.max(24, secRect.width / 12);
                    const rowH = 72;
                    const secBarH = 44;
                    let latestCol = Number(bCfg.colStart) || 1;
                    let latestRow = Number(bCfg.rowStart) || 1;
                    const badge = bBar.querySelector(".wcpp-lg-span-pill");

                    const onMove = (mv) => {
                        const relX = Math.max(0, mv.clientX - secRect.left);
                        const relY = Math.max(0, mv.clientY - secRect.top - secBarH);
                        latestCol = Math.max(1, Math.min(13 - curSpan, Math.floor(relX / colW) + 1));
                        latestRow = Math.max(1, Math.min(60, Math.floor(relY / rowH) + 1));
                        blkEl.style.setProperty("--wcpp-lg-col-start", String(latestCol));
                        blkEl.style.setProperty("--wcpp-lg-row-start", String(latestRow + 1));
                        if (badge) badge.textContent = "C" + latestCol + "·R" + latestRow;
                    };
                    const onUp = () => {
                        blkEl.classList.remove("wcpp-lg-dragging-fluid");
                        document.removeEventListener("mousemove", onMove);
                        document.removeEventListener("mouseup", onUp);
                        setBlockGeometry(secKey, blkKey, { colStart: latestCol, rowStart: latestRow });
                    };
                    document.addEventListener("mousemove", onMove);
                    document.addEventListener("mouseup", onUp);
                };
            } else {
                grip.onmousedown = () => { blkEl.setAttribute("draggable", "true"); };
                grip.onmouseup = () => { blkEl.removeAttribute("draggable"); };
                blkEl.ondragstart = (e) => {
                    e.stopPropagation();
                    dragState = { kind: "block", secKey: secKey, key: blkKey, isSidebar: isSidebar };
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", "blk:" + blkKey);
                };
                blkEl.ondragover = (e) => {
                    if (!dragState || dragState.kind !== "block" || dragState.secKey !== secKey || dragState.key === blkKey) return;
                    e.preventDefault();
                    e.stopPropagation();
                    blkEl.classList.add("wcpp-lg-blk-drag-over");
                };
                blkEl.ondragleave = () => blkEl.classList.remove("wcpp-lg-blk-drag-over");
                blkEl.ondrop = (e) => {
                    if (!dragState || dragState.kind !== "block" || dragState.secKey !== secKey) return;
                    e.preventDefault();
                    e.stopPropagation();
                    blkEl.classList.remove("wcpp-lg-blk-drag-over");
                    const fromKey = dragState.key;
                    dragState = null;
                    blkEl.removeAttribute("draggable");
                    reorderBlockBefore(secEl, secKey, fromKey, blkKey, isSidebar);
                };
                blkEl.ondragend = () => {
                    dragState = null;
                    blkEl.removeAttribute("draggable");
                    document.querySelectorAll(".wcpp-lg-blk-drag-over").forEach((x) => x.classList.remove("wcpp-lg-blk-drag-over"));
                };
            }

            blkEl.insertBefore(bBar, blkEl.firstChild);

            // Drag-to-snap grid columns handle for any multi-card grid/flex block (e.g. 4×2 -> 3×2 -> 2×3)
            if (gridInfo.isGrid && !isSidebar) {
                const colsHandle = document.createElement("div");
                colsHandle.className = "wcpp-lg-cols-handle";
                colsHandle.title = "Drag left/right to change grid layout (e.g. 3×2, 2×3, 4×2)";
                colsHandle.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); }, true);
                colsHandle.addEventListener("pointerdown", (e) => { e.stopPropagation(); }, true);
                colsHandle.onmousedown = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    colsHandle.classList.add("is-resizing");
                    document.body.classList.add("wcpp-lg-resizing-cols");
                    const startX = e.clientX;
                    const startCols = curGridCols;
                    let latestCols = startCols;
                    const stepPx = Math.max(48, Math.round(blkEl.getBoundingClientRect().width / Math.max(4, gridInfo.maxCols + 1)));
                    const colsBadge = bBar.querySelector(".wcpp-lg-cols-pill");
                    const hud = document.createElement("div");
                    hud.className = "wcpp-lg-cols-hud";
                    const updateHud = (cx, cy, c) => {
                        const r = Math.ceil(gridInfo.count / Math.max(1, c));
                        hud.textContent = c + " × " + r + " grid";
                        hud.style.left = (cx + 14) + "px";
                        hud.style.top = (cy - 18) + "px";
                        if (colsBadge) colsBadge.textContent = c + "×" + r;
                    };
                    updateHud(e.clientX, e.clientY, latestCols);
                    document.body.appendChild(hud);

                    const onMove = (mv) => {
                        const delta = Math.round((mv.clientX - startX) / stepPx);
                        const nextCols = Math.max(1, Math.min(gridInfo.maxCols, startCols + delta));
                        if (nextCols !== latestCols) {
                            latestCols = nextCols;
                            blkEl.classList.add("wcpp-lg-custom-cols");
                            blkEl.style.setProperty("--wcpp-lg-cols", String(latestCols));
                        }
                        updateHud(mv.clientX, mv.clientY, latestCols);
                    };
                    const onUp = () => {
                        colsHandle.classList.remove("is-resizing");
                        document.body.classList.remove("wcpp-lg-resizing-cols");
                        hud.remove();
                        document.removeEventListener("mousemove", onMove);
                        document.removeEventListener("mouseup", onUp);
                        if (latestCols !== curGridCols || !gridInfo.cols) {
                            setBlockGeometry(secKey, blkKey, { gridCols: latestCols });
                        }
                    };
                    document.addEventListener("mousemove", onMove);
                    document.addEventListener("mouseup", onUp);
                };
                blkEl.appendChild(colsHandle);
            }

            // Right-edge, Bottom-edge & Corner resize handles on 12-col Fluid Engine sections
            if (gridOn && !isSidebar) {
                const startResize = (mode, handleEl) => (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleEl.classList.add("is-resizing");
                    const secRect = secEl.getBoundingClientRect();
                    const colWidth = Math.max(24, secRect.width / 12);
                    const rowHeight = 72;
                    const startX = e.clientX;
                    const startY = e.clientY;
                    let latestSpan = curSpan;
                    let latestRowSpan = curRowSpan;
                    const spanBadge = bBar.querySelector(".wcpp-lg-span-pill");

                    const onMove = (mv) => {
                        if (mode === "x" || mode === "xy") {
                            latestSpan = Math.max(1, Math.min(12, curSpan + Math.round((mv.clientX - startX) / colWidth)));
                            blkEl.style.setProperty("--wcpp-lg-span", String(latestSpan));
                        }
                        if (mode === "y" || mode === "xy") {
                            latestRowSpan = Math.max(1, Math.min(24, curRowSpan + Math.round((mv.clientY - startY) / rowHeight)));
                            blkEl.style.setProperty("--wcpp-lg-row-span", String(latestRowSpan));
                        }
                        if (spanBadge) spanBadge.textContent = latestSpan + "c×" + latestRowSpan + "r";
                    };
                    const onUp = () => {
                        handleEl.classList.remove("is-resizing");
                        document.removeEventListener("mousemove", onMove);
                        document.removeEventListener("mouseup", onUp);
                        if (latestSpan !== curSpan || latestRowSpan !== curRowSpan) {
                            setBlockGeometry(secKey, blkKey, { span: latestSpan, rowSpan: latestRowSpan });
                        }
                    };
                    document.addEventListener("mousemove", onMove);
                    document.addEventListener("mouseup", onUp);
                };

                const rh = document.createElement("div");
                rh.className = "wcpp-lg-resize-handle";
                rh.title = "Drag to resize width (1–12 cols)";
                rh.onmousedown = startResize("x", rh);
                blkEl.appendChild(rh);

                const rb = document.createElement("div");
                rb.className = "wcpp-lg-resize-bottom";
                rb.title = "Drag to resize height (rows)";
                rb.onmousedown = startResize("y", rb);
                blkEl.appendChild(rb);

                const rc = document.createElement("div");
                rc.className = "wcpp-lg-resize-corner";
                rc.title = "Drag corner to resize width & rows";
                rc.onmousedown = startResize("xy", rc);
                blkEl.appendChild(rc);
            }
        });
    }

    // =========================================================================
    // TOP STUDIO BANNER & PERSISTENCE
    // =========================================================================
    function renderBanner() {
        let banner = document.getElementById("wcppLgBanner");
        if (!editMode) {
            if (banner) banner.remove();
            return;
        }
        if (!banner) {
            banner = document.createElement("div");
            banner.id = "wcppLgBanner";
            document.body.appendChild(banner);
        }
        banner.innerHTML = `
            <div class="wcpp-lg-b-left">
                <span class="wcpp-lg-title">${SVG.grid}<span>Page Studio</span></span>
                <span class="wcpp-lg-path">${esc(CURRENT_PATH)}</span>
            </div>
            <div class="wcpp-lg-b-mid">
                <button type="button" class="wcpp-lg-btn" id="lgBtnGuides" aria-pressed="${showGuides}">${SVG.grid}<span>12-Col Guides</span></button>
                <button type="button" class="wcpp-lg-btn" id="lgBtnHidden" aria-pressed="${showHidden}">${SVG.eye}<span>Show Hidden</span></button>
                <button type="button" class="wcpp-lg-btn" id="lgBtnSbScope" aria-pressed="${sidebarScope === "page"}" title="Choose whether Sidebar edits save Site-Wide or only on this page">${SVG.sidebar}<span>Sidebar: ${sidebarScope === "page" ? "This Page" : "Site-Wide"}</span></button>
                <button type="button" class="wcpp-lg-btn" id="lgBtnAddSec">${SVG.plus}<span>Add Section</span></button>
                <button type="button" class="wcpp-lg-btn" id="lgBtnUndo" ${undoStack.length ? "" : "disabled"} title="Undo (Ctrl+Z)">${SVG.undo}</button>
                <button type="button" class="wcpp-lg-btn" id="lgBtnRedo" ${redoStack.length ? "" : "disabled"} title="Redo (Ctrl+Y)">${SVG.redo}</button>
            </div>
            <div class="wcpp-lg-b-right">
                <button type="button" class="wcpp-lg-btn is-danger" id="lgBtnReset" title="Reset this page layout to default HTML">${SVG.reset}<span>Reset</span></button>
                <button type="button" class="wcpp-lg-btn" id="lgBtnDiscard">Discard</button>
                <button type="button" class="wcpp-lg-btn is-save" id="lgBtnSave">${SVG.save}<span>${dirty ? "Save to Live *" : "Save to Live"}</span></button>
                <button type="button" class="wcpp-lg-btn" id="lgBtnClose" title="Exit Layout Grid Studio">${SVG.close}</button>
            </div>
        `;

        banner.querySelector("#lgBtnGuides").onclick = () => {
            showGuides = !showGuides;
            document.body.classList.toggle("wcpp-lg-show-guides", showGuides);
            updateBannerState();
        };
        banner.querySelector("#lgBtnHidden").onclick = () => {
            showHidden = !showHidden;
            document.body.classList.toggle("wcpp-lg-show-hidden", showHidden);
            updateBannerState();
        };
        banner.querySelector("#lgBtnSbScope").onclick = () => {
            pushUndo();
            if (sidebarScope === "global") {
                sidebarScope = "page";
                if (!draftPageLayout.sidebarOverride) {
                    draftPageLayout.sidebarOverride = deepClone(draftSidebarLayout || {});
                }
            } else {
                sidebarScope = "global";
                delete draftPageLayout.sidebarOverride;
            }
            applyAll();
            refreshEditorChrome();
            updateBannerState();
        };
        banner.querySelector("#lgBtnAddSec").onclick = () => addCustomSection();
        banner.querySelector("#lgBtnUndo").onclick = () => performUndo();
        banner.querySelector("#lgBtnRedo").onclick = () => performRedo();
        banner.querySelector("#lgBtnReset").onclick = () => handleResetClick();
        banner.querySelector("#lgBtnDiscard").onclick = () => {
            if (global.WCPPSiteEditor && typeof global.WCPPSiteEditor.discardDraft === "function") {
                global.WCPPSiteEditor.discardDraft();
            }
            toggleEditMode(false);
        };
        banner.querySelector("#lgBtnSave").onclick = () => saveDraftToLive();
        banner.querySelector("#lgBtnClose").onclick = () => toggleEditMode(false);
    }

    function updateBannerState() {
        if (editMode) renderBanner();
    }

    async function saveLayoutPayload(patchesObj, summary) {
        const res = await fetch("/api/curator/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
                changes: { site_copy: { patches: patchesObj } },
                logEntries: [{ dataset: "site_copy", action: "edit", summary: summary }]
            })
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || ("Save failed (" + res.status + ")"));
        }
        return res.json();
    }

    async function saveDraftToLive() {
        const btn = document.getElementById("lgBtnSave");
        if (btn) { btn.disabled = true; btn.textContent = "Saving..."; }
        try {
            const patches = {};
            const cleanPage = isEmptyLayout(draftPageLayout) ? null : Object.assign({ version: 1 }, draftPageLayout);
            patches[CURRENT_PATH] = { layout: cleanPage };

            if (sidebarScope === "global") {
                const cleanSb = isEmptyLayout(draftSidebarLayout) ? null : Object.assign({ version: 1 }, draftSidebarLayout);
                patches["__sidebar__"] = { layout: cleanSb };
            }

            await saveLayoutPayload(patches, "Updated Page Studio layout for " + CURRENT_PATH);

            // Also save any text/style edits from WCPPSiteEditor in the same click!
            if (global.WCPPSiteEditor && typeof global.WCPPSiteEditor.saveDraftToLive === "function") {
                try {
                    await global.WCPPSiteEditor.saveDraftToLive();
                } catch (_) {}
            }

            livePageLayout = deepClone(cleanPage || {});
            if (sidebarScope === "global") {
                liveSidebarLayout = deepClone(draftSidebarLayout || {});
            }
            if (global.__WCPP_SITE_COPY__) {
                if (!global.__WCPP_SITE_COPY__.page) global.__WCPP_SITE_COPY__.page = {};
                global.__WCPP_SITE_COPY__.page.layout = cleanPage || undefined;
                if (sidebarScope === "global") {
                    global.__WCPP_SITE_COPY__.sidebar = isEmptyLayout(liveSidebarLayout) ? null : deepClone(liveSidebarLayout);
                }
            }
            dirty = false;
            updateBannerState();
            showToast("Layout Grid saved to live site.");
        } catch (err) {
            showToast(err.message || "Failed to save layout.", true);
            updateBannerState();
        }
    }

    async function handleResetClick() {
        if (!global.confirm("Reset the Layout Grid for " + CURRENT_PATH + " back to default HTML? (Text & color edits are preserved.)")) {
            return;
        }
        try {
            await saveLayoutPayload({ [CURRENT_PATH]: { layout: null } }, "Reset Layout Grid for " + CURRENT_PATH);
            livePageLayout = {};
            draftPageLayout = {};
            dirty = false;
            showToast("Page layout reset to default — reloading...");
            setTimeout(() => global.location.reload(), 550);
        } catch (err) {
            showToast(err.message || "Reset failed.", true);
        }
    }

    async function resetPageLayoutApi(pathKey) {
        const norm = normalizePath(pathKey);
        return saveLayoutPayload({ [norm]: { layout: null } }, "Reset Layout Grid for " + norm);
    }

    async function resetSidebarLayoutApi() {
        return saveLayoutPayload({ "__sidebar__": { layout: null } }, "Reset Site-Wide Sidebar Layout");
    }

    function toggleEditMode(force) {
        if (!isAdmin()) {
            showToast("Sign in as Admin/Curator to edit layouts.", true);
            return false;
        }
        if (!isSupportedPage()) {
            showToast("Layout Grid is enabled for content & guide pages (interactive apps stay protected).", true);
            return false;
        }
        const next = typeof force === "boolean" ? force : !editMode;
        if (next === editMode) return editMode;

        editMode = next;
        document.body.classList.toggle("wcpp-layout-editing", editMode);
        document.body.classList.toggle("wcpp-lg-show-guides", editMode && showGuides);
        document.body.classList.toggle("wcpp-lg-show-hidden", editMode && showHidden);

        // Unified Page Studio: keep Text & Style Studio synced with Layout Grid!
        if (global.WCPPSiteEditor && typeof global.WCPPSiteEditor.setTextEditMode === "function") {
            global.WCPPSiteEditor.setTextEditMode(editMode);
        }

        if (editMode) {
            injectEditorStyles();
            draftPageLayout = deepClone(livePageLayout || {});
            draftSidebarLayout = deepClone(liveSidebarLayout || {});
            undoStack = [];
            redoStack = [];
            dirty = false;
            renderBanner();
            applyAll();
            refreshEditorChrome();
        } else {
            deselectEditableImage();
            clearEditorChrome();
            renderBanner();
            draftPageLayout = null;
            draftSidebarLayout = null;
            dirty = false;
            applyAll();
        }

        if (global.WCPPAdmin && typeof global.WCPPAdmin.refreshDock === "function") {
            global.WCPPAdmin.refreshDock();
        }
        return editMode;
    }

    // Keyboard shortcuts while editing
    document.addEventListener("keydown", (e) => {
        if (!editMode) return;
        const tag = (e.target && e.target.tagName) || "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            saveDraftToLive();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
            e.preventDefault();
            performUndo();
        } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
            e.preventDefault();
            performRedo();
        } else if (e.key === "Escape") {
            const modal = document.getElementById("wcppLgModal");
            if (modal) modal.remove();
        }
    });

    // =========================================================================
    // BOOTSTRAP & SIDEBAR OBSERVER
    // =========================================================================
    function init() {
        injectBaseStyles();
        applyAll();

        // Watch for async sidebar.html injection
        const sbHost = document.getElementById("sidebar-container");
        if (sbHost) {
            const mo = new MutationObserver(() => {
                if (getSidebarListEl() && !sidebarIndexed) {
                    applySidebarLayout();
                    if (editMode) refreshEditorChrome();
                }
            });
            mo.observe(sbHost, { childList: true, subtree: true });
        }

        // Auto-open if ?editLayout=1 and user is Admin
        try {
            const params = new URLSearchParams(global.location.search);
            if (params.get("editLayout") === "1" && isSupportedPage()) {
                setTimeout(() => {
                    if (isAdmin() && !editMode) toggleEditMode(true);
                }, 350);
            }
        } catch {}
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

    function adjustGridColsForBlock(blkEl, delta) {
        if (!editMode || !blkEl || !blkEl.dataset || !blkEl.dataset.wcppBlkKey) return false;
        const secEl = blkEl.closest("[data-wcpp-sec-key]");
        if (!secEl) return false;
        const secKey = secEl.dataset.wcppSecKey;
        const blkKey = blkEl.dataset.wcppBlkKey;
        const secCfg = (draftPageLayout && draftPageLayout.sections && draftPageLayout.sections[secKey]) || {};
        const bCfg = (secCfg.blocks && secCfg.blocks[blkKey]) || {};
        const info = getGridBlockInfo(blkEl, bCfg);
        if (!info.isGrid) return false;
        const cur = info.cols || info.visualCols;
        const next = Math.max(1, Math.min(info.maxCols, cur + delta));
        if (next === cur && info.cols) return false;
        setBlockGeometry(secKey, blkKey, { gridCols: next });
        const rows = Math.ceil(info.count / Math.max(1, next));
        showToast("Snapped grid to " + next + " × " + rows);
        return true;
    }

    global.WCPPLayoutGrid = {
        isSupportedPage: isSupportedPage,
        isEditMode: function () { return editMode; },
        toggleEditMode: toggleEditMode,
        adjustGridColsForBlock: adjustGridColsForBlock,
        resetPageLayout: resetPageLayoutApi,
        resetSidebarLayout: resetSidebarLayoutApi
    };
})(window);
