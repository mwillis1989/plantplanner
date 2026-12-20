/**
 * FILE: js/wcpp-site-editor.js
 * Site-Wide Visual & Text Design Studio + Page Settings Modal
 * - Toggle "Edit Page Text" from Curator menu to open the Visual & Text Design Studio:
 *   - Direct click-to-edit text with Floating Mini-Toolbar (B/I/U/S, color, highlight, link, size, rotate, copy/paste style)
 *   - Live On-Canvas Transform Handles (rotate lollipop, scale corner, move/nudge handle)
 *   - Collapsible Right-Side Design Inspector (Typography, Gradient Text, Text Outline/Stroke, Text & Box Shadows, Box/Surface/Glass, Transform & Hover FX, Botanical Presets)
 *   - Live Draft workflow with Undo/Redo (Ctrl+Z / Ctrl+Y), Hold-to-Compare Before/After, Per-Element Reset, Discard, and Save to Live (Ctrl+S)
 * - Public visitors see saved richBlocks & visual styles with zero editor UI overhead.
 */
(function (global) {
    "use strict";

    const BOOT = global.__WCPP_SITE_COPY__ || { path: "/", page: null, nav: {} };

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
    const state = {
        page: BOOT.page ? structuredClone(BOOT.page) : {},
        nav: Object.assign({}, BOOT.nav || {})
    };

    const EDITABLE_SELECTOR =
        "h1, h2, h3, h4, h5, p, .hero-subtitle, .lead, .page-subtitle, .section-subtitle, .badge, .pill, .tag, .btn, button, a, li, figcaption, blockquote, .card-title, .stat-num, .stat-label";

    const STUDIO_UI_SELECTOR =
        "#wcppAdminDock, #wcppSeBanner, #wcppSeModal, #wcppSeMiniBar, #wcppSeInspector, #wcppSeHandles, #wcppLgBanner, #wcppLgModal, .wcpp-lg-sec-bar, .wcpp-lg-blk-bar, .wcpp-lg-toast, .wcpp-admin-lockbar, .curator-modal, .wcpp-se-toast";

    const BRAND_SWATCHES = [
        "#ffffff", "#f4f7f4", "#d8e6dc", "#1a3c2a", "#2d5a42", "#4a7c59",
        "#b45309", "#d97706", "#fef3c7", "#0f172a", "#475569", "#dc2626"
    ];

    const TEXT_GRADIENTS = {
        none: "",
        forest: "linear-gradient(120deg, #1a3c2a 0%, #2d6a4f 50%, #52b788 100%)",
        cedar: "linear-gradient(120deg, #92400e 0%, #d97706 55%, #f59e0b 100%)",
        sage: "linear-gradient(120deg, #d8f3dc 0%, #95d5b2 50%, #ffffff 100%)",
        ocean: "linear-gradient(120deg, #134e4a 0%, #0f766e 50%, #2dd4bf 100%)"
    };

    const STYLE_PRESETS = [
        {
            id: "editorial-serif",
            label: "Editorial Serif",
            style: { fontFamily: "var(--wcpp-serif, 'Fraunces', Georgia, serif)", fontWeight: "700", letterSpacing: -0.5, lineHeight: 1.15 }
        },
        {
            id: "forest-pill",
            label: "Forest Pill",
            style: { backgroundColor: "#1a3c2a", color: "#ffffff", padding: 10, borderRadius: 999, boxShadow: "0 6px 18px rgba(26,60,42,0.22)" }
        },
        {
            id: "glass-card",
            label: "Glass Badge",
            style: { backgroundColor: "rgba(255,255,255,0.18)", backdropBlur: 10, borderWidth: 1, borderStyle: "solid", borderColor: "rgba(255,255,255,0.35)", borderRadius: 14, padding: 12 }
        },
        {
            id: "cedar-highlight",
            label: "Cedar Highlight",
            style: { backgroundColor: "#fef3c7", color: "#92400e", padding: 8, borderRadius: 10, borderWidth: 1, borderStyle: "solid", borderColor: "#f59e0b" }
        },
        {
            id: "crisp-outline",
            label: "Crisp Outline",
            style: { textOutlineMode: "8way", textStrokeWidth: 2, textStrokeColor: "#1a3c2a", color: "#ffffff", fontWeight: "800" }
        },
        {
            id: "soft-lift",
            label: "Soft Lift",
            style: { boxShadow: "0 12px 28px rgba(15, 23, 42, 0.16)", borderRadius: 14, hoverEffect: "lift" }
        },
        {
            id: "sticker-tilt",
            label: "Sticker Tilt",
            style: { rotate: -3, backgroundColor: "#2d5a42", color: "#ffffff", padding: 10, borderRadius: 12, boxShadow: "0 8px 20px rgba(0,0,0,0.22)", hoverEffect: "tilt" }
        },
        {
            id: "hero-glow",
            label: "Hero Glow",
            style: { textShadow: "0 4px 18px rgba(82, 183, 136, 0.55)", fontWeight: "800" }
        }
    ];

    // Runtime Studio State
    let textEditMode = false;
    let selectedEl = null;
    let selectedKey = null;
    let isEditingInline = false;
    let inspectorOpen = true;
    let copiedStyle = null;
    let comparingOriginal = false;

    // Draft & History
    let draft = null; // { blocks, richBlocks, styles, headings, h1, subtitle, nav }
    let undoStack = [];
    let redoStack = [];
    const originalSnapshots = new WeakMap(); // el -> { html, text, cssText, hoverFx }

    // UI Elements
    let miniBarEl = null;
    let inspectorEl = null;
    let handlesEl = null;
    let bannerEl = null;

    function escapeHtml(s) {
        return String(s || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function sanitizeRichHtml(rawHtml) {
        const tpl = document.createElement("template");
        tpl.innerHTML = String(rawHtml || "");
        const allowedTags = new Set(["B", "STRONG", "I", "EM", "U", "S", "DEL", "SPAN", "A", "BR", "MARK"]);
        const allowedStyleProps = new Set([
            "color", "background-color", "font-weight", "font-style", "text-decoration", "font-size"
        ]);

        function cleanNode(node) {
            if (node.nodeType === 3) return;
            if (node.nodeType !== 1) {
                node.remove();
                return;
            }
            const tag = node.tagName;
            if (!allowedTags.has(tag)) {
                const frag = document.createDocumentFragment();
                while (node.firstChild) {
                    const child = node.firstChild;
                    frag.appendChild(child);
                    cleanNode(child);
                }
                node.replaceWith(frag);
                return;
            }
            const attrs = Array.from(node.attributes);
            attrs.forEach(function (attr) {
                const name = attr.name.toLowerCase();
                if (tag === "A" && name === "href") {
                    const val = attr.value.trim();
                    if (!/^(https?:|mailto:|\/|#)/i.test(val)) {
                        node.removeAttribute("href");
                    } else {
                        node.setAttribute("rel", "noopener noreferrer");
                    }
                } else if (name === "style") {
                    const safeParts = [];
                    attr.value.split(";").forEach(function (decl) {
                        const idx = decl.indexOf(":");
                        if (idx === -1) return;
                        const prop = decl.slice(0, idx).trim().toLowerCase();
                        const val = decl.slice(idx + 1).trim();
                        if (allowedStyleProps.has(prop) && val && !/url\(|expression\(|javascript:/i.test(val)) {
                            safeParts.push(prop + ": " + val);
                        }
                    });
                    if (safeParts.length) node.setAttribute("style", safeParts.join("; "));
                    else node.removeAttribute("style");
                } else {
                    node.removeAttribute(attr.name);
                }
            });
            Array.from(node.childNodes).forEach(cleanNode);
        }

        Array.from(tpl.content.childNodes).forEach(cleanNode);
        return tpl.innerHTML.trim();
    }

    function findPrimaryH1() {
        return document.querySelector("main h1, .hero h1, .page-header h1, h1");
    }

    function findSubtitleEl() {
        const h1 = findPrimaryH1();
        if (h1 && h1.nextElementSibling && h1.nextElementSibling.matches("p, .hero-subtitle, .lead, .page-subtitle")) {
            return h1.nextElementSibling;
        }
        return document.querySelector(".hero-subtitle, .page-subtitle, main > header p, .hero p");
    }

    function getNavAnchors() {
        return Array.from(
            document.querySelectorAll(
                "#desktop-nav a[href], #mobile-drawer a[href], .wcpp-nav-desktop a[href], .wcpp-mobile-drawer a[href]"
            )
        ).filter(function (a) {
            const href = a.getAttribute("href") || "";
            return href.startsWith("/") && !href.startsWith("/#");
        });
    }

    function getStableBlockKey(el) {
        if (!el || el.nodeType !== 1) return null;
        if (el.id && /^[A-Za-z][A-Za-z0-9_-]*$/.test(el.id)) {
            return "#" + el.id;
        }
        const parts = [];
        let cur = el;
        let depth = 0;
        while (cur && cur !== document.body && depth < 5) {
            if (cur.id && /^[A-Za-z][A-Za-z0-9_-]*$/.test(cur.id)) {
                parts.unshift("#" + cur.id);
                break;
            }
            const tag = cur.tagName.toLowerCase();
            const parent = cur.parentElement;
            if (!parent) break;
            const sameTag = Array.from(parent.children).filter(function (c) {
                return c.tagName === cur.tagName;
            });
            const idx = sameTag.indexOf(cur) + 1;
            parts.unshift(sameTag.length > 1 ? tag + ":nth-of-type(" + idx + ")" : tag);
            cur = parent;
            depth++;
        }
        return parts.join(" > ");
    }

    function setAnchorTextPreservingSvg(a, text) {
        const hasSvg = a.querySelector("svg");
        if (hasSvg) {
            const textNodes = Array.from(a.childNodes).filter(function (n) {
                return n.nodeType === 3 && n.textContent.trim().length > 0;
            });
            if (textNodes.length > 0) {
                textNodes[textNodes.length - 1].textContent = " " + text;
                return;
            }
        }
        a.textContent = text;
    }

    function captureOriginalSnapshot(el) {
        if (!el || originalSnapshots.has(el)) return;
        originalSnapshots.set(el, {
            html: el.innerHTML,
            text: el.textContent,
            cssText: el.getAttribute("style") || "",
            hoverFx: el.getAttribute("data-wcpp-hover") || ""
        });
    }

    function ensurePublicFxStyles() {
        if (document.getElementById("wcppSePublicFx")) return;
        const style = document.createElement("style");
        style.id = "wcppSePublicFx";
        style.textContent =
            '[data-wcpp-hover]{transition:transform .22s cubic-bezier(.22,1,.36,1),box-shadow .22s ease,filter .22s ease;}' +
            '[data-wcpp-hover="lift"]:hover{transform:var(--wcpp-t-base,none) translateY(-4px) !important;box-shadow:0 14px 28px rgba(15,23,42,.18) !important;}' +
            '[data-wcpp-hover="glow"]:hover{filter:drop-shadow(0 0 14px rgba(82,183,136,.65)) brightness(1.04) !important;}' +
            '[data-wcpp-hover="pop"]:hover{transform:var(--wcpp-t-base,none) scale(1.05) !important;}' +
            '[data-wcpp-hover="tilt"]:hover{transform:var(--wcpp-t-base,none) rotate(2deg) scale(1.02) !important;}' +
            'body:not(.wcpp-text-edit-mode) [data-wcpp-hidden="1"]{display:none !important;}' +
            'body.wcpp-text-edit-mode [data-wcpp-hidden="1"]{opacity:.28 !important;outline:2px dashed #b45309 !important;outline-offset:2px !important;}';
        document.head.appendChild(style);
    }

    function build8WayOutlineShadow(width, color) {
        const w = Math.max(1, Math.min(6, Number(width) || 1));
        const c = color || "#1a3c2a";
        const dirs = [
            [-w, -w], [0, -w], [w, -w],
            [-w, 0],           [w, 0],
            [-w, w],  [0, w],  [w, w]
        ];
        return dirs.map(function (d) {
            return d[0] + "px " + d[1] + "px 0 " + c;
        }).join(", ");
    }

    function applyStyleObjectToEl(el, st) {
        if (!el) return;
        captureOriginalSnapshot(el);
        const snap = originalSnapshots.get(el);
        el.setAttribute("style", snap ? snap.cssText : "");
        el.removeAttribute("data-wcpp-hover");
        el.removeAttribute("data-wcpp-hidden");

        if (!st || typeof st !== "object" || Object.keys(st).length === 0) return;
        ensurePublicFxStyles();

        if (st.fontFamily) el.style.fontFamily = String(st.fontFamily);
        if (st.fontSize) el.style.fontSize = typeof st.fontSize === "number" ? st.fontSize + "px" : String(st.fontSize);
        if (st.fontWeight) el.style.fontWeight = String(st.fontWeight);
        if (st.fontStyle) el.style.fontStyle = String(st.fontStyle);
        if (st.textDecoration) el.style.textDecoration = String(st.textDecoration);
        if (st.textTransform) el.style.textTransform = String(st.textTransform);
        if (st.textAlign) el.style.textAlign = String(st.textAlign);
        if (st.letterSpacing !== undefined && st.letterSpacing !== "") {
            el.style.letterSpacing = typeof st.letterSpacing === "number" ? st.letterSpacing + "px" : String(st.letterSpacing);
        }
        if (st.lineHeight !== undefined && st.lineHeight !== "") {
            el.style.lineHeight = String(st.lineHeight);
        }

        if (st.textGradient && TEXT_GRADIENTS[st.textGradient]) {
            el.style.backgroundImage = TEXT_GRADIENTS[st.textGradient];
            el.style.webkitBackgroundClip = "text";
            el.style.backgroundClip = "text";
            el.style.color = "transparent";
            el.style.webkitTextFillColor = "transparent";
        } else if (st.color) {
            el.style.color = String(st.color);
        }

        // Text outline / stroke + shadow composition
        const shadows = [];
        if (st.textStrokeWidth && Number(st.textStrokeWidth) > 0) {
            const sw = Number(st.textStrokeWidth);
            const sc = st.textStrokeColor || "#1a3c2a";
            if (st.textOutlineMode === "8way") {
                shadows.push(build8WayOutlineShadow(sw, sc));
            } else {
                el.style.webkitTextStroke = sw + "px " + sc;
            }
        }
        if (st.textShadow && st.textShadow !== "none") {
            shadows.push(String(st.textShadow));
        }
        if (shadows.length) {
            el.style.textShadow = shadows.join(", ");
        }

        // Box & Surface
        if (st.backgroundColor) el.style.backgroundColor = String(st.backgroundColor);
        if (st.backdropBlur && Number(st.backdropBlur) > 0) {
            const b = "blur(" + Number(st.backdropBlur) + "px)";
            el.style.backdropFilter = b;
            el.style.webkitBackdropFilter = b;
        }
        if (st.borderWidth && Number(st.borderWidth) > 0) {
            el.style.borderWidth = Number(st.borderWidth) + "px";
            el.style.borderStyle = st.borderStyle || "solid";
            el.style.borderColor = st.borderColor || "#2d5a42";
        }
        if (st.borderRadius !== undefined && st.borderRadius !== "") {
            el.style.borderRadius = typeof st.borderRadius === "number" ? st.borderRadius + "px" : String(st.borderRadius);
        }
        if (st.padding !== undefined && st.padding !== "") {
            el.style.padding = typeof st.padding === "number" ? st.padding + "px" : String(st.padding);
        }
        if (st.boxShadow && st.boxShadow !== "none") {
            el.style.boxShadow = String(st.boxShadow);
        }
        if (st.opacity !== undefined && st.opacity !== "" && Number(st.opacity) < 1) {
            el.style.opacity = String(st.opacity);
        }

        // Transform
        const transforms = [];
        if (st.translateX || st.translateY) {
            transforms.push("translate(" + (Number(st.translateX) || 0) + "px, " + (Number(st.translateY) || 0) + "px)");
        }
        if (st.rotate && Number(st.rotate) !== 0) {
            transforms.push("rotate(" + Number(st.rotate) + "deg)");
        }
        if (st.scale && Number(st.scale) !== 1) {
            transforms.push("scale(" + Number(st.scale) + ")");
        }
        if (st.skewX && Number(st.skewX) !== 0) {
            transforms.push("skewX(" + Number(st.skewX) + "deg)");
        }
        if (transforms.length) {
            const tStr = transforms.join(" ");
            el.style.transform = tStr;
            el.style.setProperty("--wcpp-t-base", tStr);
            if (getComputedStyle(el).display === "inline") {
                el.style.display = "inline-block";
            }
        }

        if (st.hoverEffect && st.hoverEffect !== "none") {
            el.setAttribute("data-wcpp-hover", String(st.hoverEffect));
        }
        if (st.hidden) {
            el.setAttribute("data-wcpp-hidden", "1");
        }
    }

    function applyNavOverrides() {
        const navMap = (draft && draft.nav) ? draft.nav : (state.nav || {});
        getNavAnchors().forEach(function (a) {
            const href = normalizePath(a.getAttribute("href"));
            if (navMap[href]) {
                setAnchorTextPreservingSvg(a, navMap[href]);
            }
        });
    }

    function applyPageOverrides(sourcePage) {
        const p = sourcePage || state.page || {};

        if (p.title) {
            document.title = p.title;
            const ogT = document.querySelector('meta[property="og:title"]');
            if (ogT) ogT.setAttribute("content", p.title);
        }

        if (p.metaDescription) {
            const md = document.querySelector('meta[name="description"]');
            if (md) md.setAttribute("content", p.metaDescription);
            const ogD = document.querySelector('meta[property="og:description"]');
            if (ogD) ogD.setAttribute("content", p.metaDescription);
        }

        const h1 = findPrimaryH1();
        if (h1 && p.h1) {
            captureOriginalSnapshot(h1);
            h1.textContent = p.h1;
        }

        const sub = findSubtitleEl();
        if (sub && p.subtitle) {
            captureOriginalSnapshot(sub);
            sub.textContent = p.subtitle;
        }

        const headings = p.headings || {};
        let h2Idx = 0;
        let h3Idx = 0;
        document.querySelectorAll("h2, h3").forEach(function (el) {
            if (el.closest("#header-container, .wcpp-se-modal, .curator-modal, #wcppAdminDock")) return;
            const key = el.tagName === "H2" ? "h2:" + h2Idx++ : "h3:" + h3Idx++;
            el.dataset.wcppHeadingKey = key;
            if (headings[key]) {
                captureOriginalSnapshot(el);
                el.textContent = headings[key];
            }
        });

        const blocks = p.blocks || {};
        Object.keys(blocks).forEach(function (selector) {
            try {
                const el = document.querySelector(selector);
                if (el && blocks[selector]) {
                    captureOriginalSnapshot(el);
                    if (el.tagName === "A" || el.tagName === "BUTTON") {
                        setAnchorTextPreservingSvg(el, blocks[selector]);
                    } else {
                        el.textContent = blocks[selector];
                    }
                }
            } catch (_) {}
        });

        const richBlocks = p.richBlocks || {};
        Object.keys(richBlocks).forEach(function (selector) {
            try {
                const el = document.querySelector(selector);
                if (el && richBlocks[selector]) {
                    captureOriginalSnapshot(el);
                    el.innerHTML = sanitizeRichHtml(richBlocks[selector]);
                }
            } catch (_) {}
        });

        const styles = p.styles || {};
        Object.keys(styles).forEach(function (selector) {
            try {
                const el = document.querySelector(selector);
                if (el && styles[selector]) {
                    applyStyleObjectToEl(el, styles[selector]);
                }
            } catch (_) {}
        });

        applyNavOverrides();
    }

    function clearHeaderCache() {
        try {
            Object.keys(sessionStorage).forEach(function (k) {
                if (k.includes("header") || k.includes("wcpp_partial")) {
                    sessionStorage.removeItem(k);
                }
            });
        } catch (_) {}
    }

    function showToast(msg, isError) {
        if (global.WCPPAdmin && typeof global.WCPPAdmin.toast === "function") {
            global.WCPPAdmin.toast(msg, isError ? "error" : "success");
            return;
        }
        let el = document.getElementById("wcppSeToast");
        if (!el) {
            el = document.createElement("div");
            el.id = "wcppSeToast";
            el.className = "wcpp-se-toast";
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.classList.toggle("is-error", Boolean(isError));
        el.classList.add("show");
        clearTimeout(el._t);
        el._t = setTimeout(function () {
            el.classList.remove("show");
        }, 3000);
    }

    async function saveSiteCopyPatch(pathKey, patchObj, logSummary) {
        const normKey = normalizePath(pathKey);
        const body = {
            changes: {
                site_copy: {
                    patches: {
                        [normKey]: patchObj
                    }
                }
            },
            logEntries: [
                {
                    dataset: "site_copy",
                    action: "edit",
                    summary: logSummary || "Updated site design for " + normKey
                }
            ]
        };
        const res = await fetch("/api/curator/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(body)
        });
        if (!res.ok) {
            const errData = await res.json().catch(function () { return {}; });
            throw new Error(errData.error || "Save failed (" + res.status + ")");
        }
        clearHeaderCache();
        return res.json();
    }

    async function resetPageOverrides(pathKey) {
        const normKey = normalizePath(pathKey);
        const body = {
            changes: {
                site_copy: {
                    deleted: [normKey]
                }
            },
            logEntries: [
                {
                    dataset: "site_copy",
                    action: "delete",
                    summary: "Reset site copy & design overrides to default for " + normKey
                }
            ]
        };
        const res = await fetch("/api/curator/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(body)
        });
        if (!res.ok) {
            const errData = await res.json().catch(function () { return {}; });
            throw new Error(errData.error || "Reset failed (" + res.status + ")");
        }
        clearHeaderCache();
        return res.json();
    }

    // =========================================================================
    // DRAFT & UNDO/REDO MANAGEMENT
    // =========================================================================

    function initDraft() {
        const p = state.page || {};
        draft = {
            h1: p.h1 || undefined,
            subtitle: p.subtitle || undefined,
            headings: Object.assign({}, p.headings || {}),
            blocks: Object.assign({}, p.blocks || {}),
            richBlocks: Object.assign({}, p.richBlocks || {}),
            styles: structuredClone(p.styles || {}),
            nav: Object.assign({}, state.nav || {})
        };
        undoStack = [];
        redoStack = [];
    }

    function snapshotDraft() {
        return JSON.stringify(draft);
    }

    function pushUndo() {
        if (!draft) return;
        const snap = snapshotDraft();
        if (undoStack.length && undoStack[undoStack.length - 1] === snap) return;
        undoStack.push(snap);
        if (undoStack.length > 60) undoStack.shift();
        redoStack = [];
        updateStudioBarCounts();
    }

    function countUnsavedChanges() {
        if (!draft) return 0;
        const base = {
            h1: state.page.h1 || undefined,
            subtitle: state.page.subtitle || undefined,
            headings: state.page.headings || {},
            blocks: state.page.blocks || {},
            richBlocks: state.page.richBlocks || {},
            styles: state.page.styles || {},
            nav: state.nav || {}
        };
        let count = 0;
        if (draft.h1 !== base.h1) count++;
        if (draft.subtitle !== base.subtitle) count++;
        const keys = new Set([
            ...Object.keys(draft.styles), ...Object.keys(base.styles),
            ...Object.keys(draft.richBlocks), ...Object.keys(base.richBlocks),
            ...Object.keys(draft.blocks), ...Object.keys(base.blocks)
        ]);
        keys.forEach(function (k) {
            if (JSON.stringify(draft.styles[k]) !== JSON.stringify(base.styles[k])) count++;
            if (draft.richBlocks[k] !== base.richBlocks[k]) count++;
            if (draft.blocks[k] !== base.blocks[k]) count++;
        });
        return count;
    }

    function restoreDraftSnapshot(jsonStr) {
        if (!jsonStr) return;
        draft = JSON.parse(jsonStr);
        // Re-apply all styles & richBlocks cleanly
        Object.keys(draft.styles || {}).forEach(function (sel) {
            try {
                const el = document.querySelector(sel);
                if (el) applyStyleObjectToEl(el, draft.styles[sel]);
            } catch (_) {}
        });
        Object.keys(draft.richBlocks || {}).forEach(function (sel) {
            try {
                const el = document.querySelector(sel);
                if (el && draft.richBlocks[sel]) el.innerHTML = sanitizeRichHtml(draft.richBlocks[sel]);
            } catch (_) {}
        });
        if (selectedEl && selectedKey) {
            applyStyleObjectToEl(selectedEl, draft.styles[selectedKey] || {});
            renderInspectorFields();
            positionOverlayUI();
        }
        updateStudioBarCounts();
    }

    function performUndo() {
        if (!undoStack.length) return;
        redoStack.push(snapshotDraft());
        const prev = undoStack.pop();
        restoreDraftSnapshot(prev);
        showToast("Undone");
    }

    function performRedo() {
        if (!redoStack.length) return;
        undoStack.push(snapshotDraft());
        const next = redoStack.pop();
        restoreDraftSnapshot(next);
        showToast("Redone");
    }

    async function saveDraftToLive() {
        if (!draft) return;
        const saveBtn = document.getElementById("wcppSeSaveLiveBtn");
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.textContent = "Saving...";
        }
        try {
            if (selectedEl && isEditingInline) {
                commitInlineRichText(selectedEl);
            }
            const patch = {
                h1: draft.h1 || null,
                subtitle: draft.subtitle || null,
                headings: Object.keys(draft.headings).length ? draft.headings : null,
                blocks: Object.keys(draft.blocks).length ? draft.blocks : null,
                richBlocks: Object.keys(draft.richBlocks).length ? draft.richBlocks : null,
                styles: Object.keys(draft.styles).length ? draft.styles : null
            };
            await saveSiteCopyPatch(CURRENT_PATH, patch, "Updated page design on " + CURRENT_PATH);

            // Save any changed nav labels
            for (const href of Object.keys(draft.nav)) {
                if (draft.nav[href] !== state.nav[href]) {
                    await saveSiteCopyPatch(href, { navLabel: draft.nav[href] || null }, "Renamed nav link " + href);
                }
            }

            state.page = Object.assign({}, state.page, {
                h1: draft.h1,
                subtitle: draft.subtitle,
                headings: Object.assign({}, draft.headings),
                blocks: Object.assign({}, draft.blocks),
                richBlocks: Object.assign({}, draft.richBlocks),
                styles: structuredClone(draft.styles)
            });
            state.nav = Object.assign({}, draft.nav);
            undoStack = [];
            redoStack = [];
            updateStudioBarCounts();
            showToast("Design saved live!");
        } catch (err) {
            showToast(err.message || "Save failed", true);
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = "Save to Live";
            }
        }
    }

    function discardDraft() {
        if (!confirm("Discard all unsaved visual & text edits on this page?")) return;
        global.location.reload();
    }

    // =========================================================================
    // STUDIO CSS (Injected only when Edit Mode is active)
    // =========================================================================

    function injectStudioCss() {
        if (document.getElementById("wcppSeStudioStyles")) return;
        const css = `
        body.wcpp-text-edit-mode { padding-bottom: 76px !important; }
        body.wcpp-text-edit-mode.wcpp-se-inspector-open { padding-right: 316px !important; }
        @media (max-width: 900px) {
            body.wcpp-text-edit-mode.wcpp-se-inspector-open { padding-right: 0 !important; }
        }
        .wcpp-se-selected {
            outline: 2px solid #2d5a42 !important;
            outline-offset: 3px !important;
        }
        /* Bottom Studio Bar */
        #wcppSeBanner.wcpp-se-studio-bar {
            position: fixed; bottom: 14px; left: 50%; transform: translateX(-50%);
            z-index: 100020; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
            background: #142b1e; color: #f0f7f2; padding: 8px 12px; border-radius: 999px;
            box-shadow: 0 12px 32px rgba(10, 24, 16, 0.38); border: 1px solid rgba(149, 213, 178, 0.28);
            font-family: 'Nunito Sans', system-ui, sans-serif; font-size: 13px; max-width: calc(100vw - 24px);
        }
        .wcpp-se-bar-badge {
            background: #b45309; color: #fff; font-weight: 700; font-size: 11px;
            padding: 2px 8px; border-radius: 999px; display: none;
        }
        .wcpp-se-bar-badge.has-changes { display: inline-block; }
        .wcpp-se-bar-btn {
            display: inline-flex; align-items: center; gap: 5px; border: 1px solid rgba(255,255,255,0.2);
            background: rgba(255,255,255,0.08); color: #f0f7f2; padding: 5px 11px; border-radius: 999px;
            font-size: 12.5px; font-weight: 600; cursor: pointer; transition: background .15s ease;
        }
        .wcpp-se-bar-btn:hover { background: rgba(255,255,255,0.18); }
        .wcpp-se-bar-btn.primary { background: #2d6a4f; border-color: #52b788; color: #fff; }
        .wcpp-se-bar-btn.primary:hover { background: #40916c; }
        .wcpp-se-bar-btn.danger { border-color: rgba(248,113,113,0.45); color: #fecaca; }
        .wcpp-se-bar-btn.danger:hover { background: rgba(220,38,38,0.25); }

        /* Floating Mini-Toolbar */
        #wcppSeMiniBar {
            position: fixed; z-index: 100025; display: none; align-items: center; gap: 3px;
            background: #142b1e; color: #fff; padding: 5px 7px; border-radius: 10px;
            box-shadow: 0 10px 26px rgba(10, 24, 16, 0.36); border: 1px solid rgba(149, 213, 178, 0.3);
            font-family: 'Nunito Sans', system-ui, sans-serif; flex-wrap: wrap; max-width: calc(100vw - 20px);
        }
        #wcppSeMiniBar.open { display: flex; }
        .wcpp-se-mb-btn {
            display: inline-flex; align-items: center; justify-content: center; min-width: 28px; height: 28px;
            padding: 0 6px; border: none; background: transparent; color: #e8f5ee; border-radius: 6px;
            font-size: 13px; font-weight: 700; cursor: pointer;
        }
        .wcpp-se-mb-btn:hover { background: rgba(255,255,255,0.16); }
        .wcpp-se-mb-sep { width: 1px; height: 18px; background: rgba(255,255,255,0.18); margin: 0 3px; }
        .wcpp-se-mb-color {
            width: 22px; height: 22px; padding: 0; border: 1px solid rgba(255,255,255,0.35);
            border-radius: 5px; background: transparent; cursor: pointer;
        }

        /* On-Canvas Transform Handles */
        #wcppSeHandles {
            position: fixed; z-index: 100018; pointer-events: none; display: none;
            border: 1.5px dashed #2d6a4f; border-radius: 4px;
        }
        #wcppSeHandles.open { display: block; }
        .wcpp-se-handle {
            position: absolute; pointer-events: auto; width: 22px; height: 22px; border-radius: 999px;
            background: #1a3c2a; color: #fff; border: 2px solid #fff;
            box-shadow: 0 3px 10px rgba(0,0,0,0.28); display: flex; align-items: center; justify-content: center;
            cursor: grab; user-select: none;
        }
        .wcpp-se-handle:active { cursor: grabbing; background: #2d6a4f; }
        .wcpp-se-h-rotate { top: -32px; left: 50%; transform: translateX(-50%); }
        .wcpp-se-h-rotate::after {
            content: ""; position: absolute; top: 20px; left: 50%; width: 1.5px; height: 12px;
            background: #2d6a4f; transform: translateX(-50%); pointer-events: none;
        }
        .wcpp-se-h-scale { bottom: -11px; right: -11px; cursor: nwse-resize; }
        .wcpp-se-h-move { top: -11px; left: -11px; cursor: move; }
        .wcpp-se-h-badge {
            position: absolute; bottom: -24px; left: 50%; transform: translateX(-50%);
            background: #142b1e; color: #d8f3dc; font-size: 10.5px; font-weight: 700;
            padding: 2px 7px; border-radius: 999px; white-space: nowrap; pointer-events: none;
            font-family: 'Nunito Sans', system-ui, sans-serif;
        }

        /* Right-Side Design Inspector */
        #wcppSeInspector {
            position: fixed; top: 0; right: 0; bottom: 0; width: 312px; z-index: 100022;
            background: #f8fbf9; color: #162a1f; border-left: 1px solid #d1e0d7;
            box-shadow: -8px 0 28px rgba(15, 36, 24, 0.14); display: flex; flex-direction: column;
            font-family: 'Nunito Sans', system-ui, sans-serif; font-size: 12.5px;
            transform: translateX(0); transition: transform .2s ease;
        }
        #wcppSeInspector.collapsed { transform: translateX(100%); }
        .wcpp-se-insp-head {
            display: flex; align-items: center; justify-content: space-between; gap: 6px;
            padding: 10px 12px; background: #142b1e; color: #f0f7f2;
        }
        .wcpp-se-insp-title { font-weight: 800; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .wcpp-se-insp-actions { display: flex; gap: 4px; }
        .wcpp-se-insp-iconbtn {
            width: 26px; height: 26px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.2);
            background: rgba(255,255,255,0.08); color: #fff; display: inline-flex; align-items: center; justify-content: center;
            cursor: pointer;
        }
        .wcpp-se-insp-iconbtn:hover { background: rgba(255,255,255,0.2); }
        .wcpp-se-insp-body { flex: 1; overflow-y: auto; padding: 10px 12px 24px; }
        .wcpp-se-insp-empty {
            padding: 28px 14px; text-align: center; color: #4a6355; line-height: 1.5;
        }
        .wcpp-se-sec {
            border: 1px solid #dce8e0; border-radius: 10px; background: #fff; margin-bottom: 10px; overflow: hidden;
        }
        .wcpp-se-sec summary {
            list-style: none; padding: 8px 10px; font-weight: 800; font-size: 11.5px; text-transform: uppercase;
            letter-spacing: 0.04em; color: #1a3c2a; background: #eef5f0; cursor: pointer;
            display: flex; align-items: center; justify-content: space-between;
        }
        .wcpp-se-sec-body { padding: 10px; display: flex; flex-direction: column; gap: 9px; }
        .wcpp-se-row { display: flex; align-items: center; gap: 6px; justify-content: space-between; }
        .wcpp-se-row label { font-weight: 700; color: #2d4739; font-size: 11.5px; min-width: 72px; }
        .wcpp-se-row input[type="range"] { flex: 1; accent-color: #2d6a4f; }
        .wcpp-se-row select, .wcpp-se-row input[type="number"], .wcpp-se-row input[type="text"] {
            border: 1px solid #c5d6cc; border-radius: 6px; padding: 4px 6px; font-size: 12px;
            background: #fff; color: #162a1f; max-width: 140px;
        }
        .wcpp-se-val { font-size: 11px; font-weight: 700; color: #4a6355; min-width: 38px; text-align: right; }
        .wcpp-se-swatches { display: flex; flex-wrap: wrap; gap: 5px; }
        .wcpp-se-swatch {
            width: 20px; height: 20px; border-radius: 5px; border: 1px solid rgba(0,0,0,0.2); cursor: pointer; padding: 0;
        }
        .wcpp-se-chip-grid { display: flex; flex-wrap: wrap; gap: 5px; }
        .wcpp-se-chip {
            border: 1px solid #c5d6cc; background: #f4f8f5; color: #1a3c2a; border-radius: 7px;
            padding: 4px 8px; font-size: 11.5px; font-weight: 700; cursor: pointer;
        }
        .wcpp-se-chip:hover { background: #e1efe6; border-color: #2d6a4f; }
        .wcpp-se-chip.active { background: #1a3c2a; color: #fff; border-color: #1a3c2a; }
        `;
        const style = document.createElement("style");
        style.id = "wcppSeStudioStyles";
        style.textContent = css;
        document.head.appendChild(style);
    }

    // =========================================================================
    // ELEMENT SELECTION & INLINE RICH TEXT
    // =========================================================================

    function findEditableTarget(rawTarget) {
        if (!rawTarget || rawTarget.nodeType !== 1) return null;
        if (rawTarget.closest(STUDIO_UI_SELECTOR)) return null;
        const el = rawTarget.closest(EDITABLE_SELECTOR);
        if (!el) return null;
        if (el.closest(STUDIO_UI_SELECTOR)) return null;
        if (el.classList.contains("gh-brand")) return null;
        return el;
    }

    function getElementStyle(key) {
        if (!draft || !key) return {};
        return draft.styles[key] || {};
    }

    function updateSelectedStyle(patchObj, recordUndo) {
        if (!selectedEl || !selectedKey || !draft) return;
        if (recordUndo !== false) pushUndo();
        const cur = Object.assign({}, draft.styles[selectedKey] || {});
        Object.keys(patchObj).forEach(function (k) {
            const v = patchObj[k];
            if (v === null || v === undefined || v === "" || v === false) {
                delete cur[k];
            } else {
                cur[k] = v;
            }
        });
        if (Object.keys(cur).length) draft.styles[selectedKey] = cur;
        else delete draft.styles[selectedKey];
        applyStyleObjectToEl(selectedEl, cur);
        positionOverlayUI();
        updateStudioBarCounts();
    }

    function isCompositeCardEl(el) {
        if (!el || !el.querySelector) return false;
        return Boolean(el.querySelector("svg, div, section, article, ul, ol, table, button, input, select, form, img"));
    }

    function commitInlineRichText(el) {
        if (!el || !draft || isCompositeCardEl(el)) return;
        const snap = originalSnapshots.get(el);
        if (snap && el.innerHTML === snap.html) return;
        const key = getStableBlockKey(el);
        const cleanHtml = sanitizeRichHtml(el.innerHTML);
        const plainText = (el.textContent || "").trim();
        const hasRichMarkup = /<(b|strong|i|em|u|s|del|span|a|mark)\b/i.test(cleanHtml);

        pushUndo();
        if (el.tagName === "A" && el.closest("#header-container, #desktop-nav, #mobile-drawer")) {
            const href = normalizePath(el.getAttribute("href"));
            draft.nav[href] = plainText;
            return;
        }
        if (hasRichMarkup && key) {
            draft.richBlocks[key] = cleanHtml;
            delete draft.blocks[key];
            return;
        }
        if (el === findPrimaryH1()) {
            draft.h1 = plainText;
        } else if (el === findSubtitleEl()) {
            draft.subtitle = plainText;
        } else if (el.dataset.wcppHeadingKey) {
            draft.headings[el.dataset.wcppHeadingKey] = plainText;
        } else if (key) {
            draft.blocks[key] = plainText;
            delete draft.richBlocks[key];
        }
        updateStudioBarCounts();
    }

    function selectElement(el, focusText) {
        if (selectedEl && selectedEl !== el) {
            if (isEditingInline) {
                commitInlineRichText(selectedEl);
                selectedEl.removeAttribute("contenteditable");
                isEditingInline = false;
            }
            selectedEl.classList.remove("wcpp-se-selected");
        }
        selectedEl = el;
        selectedKey = el ? getStableBlockKey(el) : null;
        if (!el) {
            if (miniBarEl) miniBarEl.classList.remove("open");
            if (handlesEl) handlesEl.classList.remove("open");
            renderInspectorFields();
            return;
        }

        captureOriginalSnapshot(el);
        el.classList.add("wcpp-se-selected");

        if (focusText && !isCompositeCardEl(el)) {
            el.setAttribute("contenteditable", "true");
            isEditingInline = true;
            el.focus();
        }

        renderInspectorFields();
        positionOverlayUI();
    }

    // =========================================================================
    // FLOATING MINI-TOOLBAR & ON-CANVAS TRANSFORM HANDLES
    // =========================================================================

    function buildMiniBar() {
        if (miniBarEl) return miniBarEl;
        const bar = document.createElement("div");
        bar.id = "wcppSeMiniBar";
        bar.innerHTML =
            '<button type="button" class="wcpp-se-mb-btn" data-cmd="bold" title="Bold (Ctrl+B)">B</button>' +
            '<button type="button" class="wcpp-se-mb-btn" data-cmd="italic" title="Italic (Ctrl+I)" style="font-style:italic">I</button>' +
            '<button type="button" class="wcpp-se-mb-btn" data-cmd="underline" title="Underline (Ctrl+U)" style="text-decoration:underline">U</button>' +
            '<button type="button" class="wcpp-se-mb-btn" data-cmd="strikeThrough" title="Strikethrough" style="text-decoration:line-through">S</button>' +
            '<span class="wcpp-se-mb-sep"></span>' +
            '<input type="color" class="wcpp-se-mb-color" id="wcppSeMbFg" title="Selection Text Color" value="#ffffff">' +
            '<input type="color" class="wcpp-se-mb-color" id="wcppSeMbBg" title="Selection Highlight" value="#fef3c7">' +
            '<button type="button" class="wcpp-se-mb-btn" data-act="link" title="Add Link">' +
                '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>' +
            '</button>' +
            '<span class="wcpp-se-mb-sep"></span>' +
            '<button type="button" class="wcpp-se-mb-btn" data-act="size-down" title="Decrease Size">A-</button>' +
            '<button type="button" class="wcpp-se-mb-btn" data-act="size-up" title="Increase Size">A+</button>' +
            '<button type="button" class="wcpp-se-mb-btn" data-act="rot-l" title="Rotate -5°">' +
                '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>' +
            '</button>' +
            '<button type="button" class="wcpp-se-mb-btn" data-act="rot-r" title="Rotate +5°">' +
                '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>' +
            '</button>' +
            '<span class="wcpp-se-mb-sep"></span>' +
            '<button type="button" class="wcpp-se-mb-btn" data-act="copy-style" title="Copy Style">Copy</button>' +
            '<button type="button" class="wcpp-se-mb-btn" data-act="paste-style" title="Paste Style">Paste</button>';

        bar.addEventListener("mousedown", function (e) {
            if (e.target.tagName !== "INPUT") e.preventDefault();
        });

        bar.addEventListener("click", function (e) {
            const btn = e.target.closest("button");
            if (!btn || !selectedEl) return;
            const cmd = btn.getAttribute("data-cmd");
            const act = btn.getAttribute("data-act");
            if (cmd) {
                document.execCommand(cmd, false, null);
                commitInlineRichText(selectedEl);
                return;
            }
            if (act === "link") {
                const url = prompt("Enter link URL (https://... or /path):", "https://");
                if (url) {
                    document.execCommand("createLink", false, url.trim());
                    commitInlineRichText(selectedEl);
                }
            } else if (act === "size-down" || act === "size-up") {
                const curPx = parseFloat(getComputedStyle(selectedEl).fontSize) || 16;
                const next = Math.max(10, Math.min(96, Math.round(curPx + (act === "size-up" ? 2 : -2))));
                updateSelectedStyle({ fontSize: next });
                renderInspectorFields();
            } else if (act === "rot-l" || act === "rot-r") {
                const cur = Number(getElementStyle(selectedKey).rotate || 0);
                updateSelectedStyle({ rotate: cur + (act === "rot-r" ? 5 : -5) });
                renderInspectorFields();
            } else if (act === "copy-style") {
                copiedStyle = structuredClone(getElementStyle(selectedKey));
                showToast("Style copied");
            } else if (act === "paste-style") {
                if (!copiedStyle) {
                    showToast("Copy a style first", true);
                    return;
                }
                updateSelectedStyle(copiedStyle);
                renderInspectorFields();
                showToast("Style pasted");
            }
        });

        bar.querySelector("#wcppSeMbFg").addEventListener("input", function () {
            if (!selectedEl) return;
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed && selectedEl.contains(sel.anchorNode)) {
                document.execCommand("foreColor", false, this.value);
                commitInlineRichText(selectedEl);
            } else {
                updateSelectedStyle({ color: this.value, textGradient: "" });
                renderInspectorFields();
            }
        });

        bar.querySelector("#wcppSeMbBg").addEventListener("input", function () {
            if (!selectedEl) return;
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed && selectedEl.contains(sel.anchorNode)) {
                document.execCommand("hiliteColor", false, this.value);
                commitInlineRichText(selectedEl);
            } else {
                updateSelectedStyle({ backgroundColor: this.value });
                renderInspectorFields();
            }
        });

        document.body.appendChild(bar);
        miniBarEl = bar;
        return bar;
    }

    function buildTransformHandles() {
        if (handlesEl) return handlesEl;
        const box = document.createElement("div");
        box.id = "wcppSeHandles";
        box.innerHTML =
            '<div class="wcpp-se-handle wcpp-se-h-rotate" data-drag="rotate" title="Drag to rotate (Shift snaps 15°, double-click resets)">' +
                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>' +
            '</div>' +
            '<div class="wcpp-se-handle wcpp-se-h-scale" data-drag="scale" title="Drag to scale (double-click resets)">' +
                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>' +
            '</div>' +
            '<div class="wcpp-se-handle wcpp-se-h-move" data-drag="move" title="Drag to nudge position (double-click resets)">' +
                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 9l-3 3 3 3"/><path d="M9 5l3-3 3 3"/><path d="M15 19l-3 3-3-3"/><path d="M19 9l3 3-3 3"/><path d="M2 12h20"/><path d="M12 2v20"/></svg>' +
            '</div>' +
            '<div class="wcpp-se-h-badge" id="wcppSeHandleBadge"></div>';

        box.addEventListener("dblclick", function (e) {
            const h = e.target.closest("[data-drag]");
            if (!h || !selectedEl) return;
            const mode = h.getAttribute("data-drag");
            if (mode === "rotate") updateSelectedStyle({ rotate: 0 });
            if (mode === "scale") updateSelectedStyle({ scale: 1 });
            if (mode === "move") updateSelectedStyle({ translateX: 0, translateY: 0 });
            renderInspectorFields();
        });

        box.addEventListener("pointerdown", function (e) {
            const h = e.target.closest("[data-drag]");
            if (!h || !selectedEl) return;
            e.preventDefault();
            e.stopPropagation();
            const mode = h.getAttribute("data-drag");
            const rect = selectedEl.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            const startX = e.clientX;
            const startY = e.clientY;
            const st = getElementStyle(selectedKey);
            const baseScale = Number(st.scale || 1);
            const baseTx = Number(st.translateX || 0);
            const baseTy = Number(st.translateY || 0);
            const boundaryEl = selectedEl.closest("[data-wcpp-sec-key], section, main");
            const boundaryRect = boundaryEl ? boundaryEl.getBoundingClientRect() : null;
            const origLeft = rect.left - baseTx;
            const origTop = rect.top - baseTy;
            let lastEv = e;
            pushUndo();

            function onMove(ev) {
                lastEv = ev;
                if (mode === "rotate") {
                    let deg = Math.round(Math.atan2(ev.clientY - cy, ev.clientX - cx) * (180 / Math.PI) + 90);
                    if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
                    if (deg > 180) deg -= 360;
                    if (deg < -180) deg += 360;
                    updateSelectedStyle({ rotate: deg }, false);
                } else if (mode === "scale") {
                    const dx = ev.clientX - startX;
                    const nextScale = Math.max(0.5, Math.min(2.4, Math.round((baseScale + dx / 140) * 100) / 100));
                    updateSelectedStyle({ scale: nextScale }, false);
                } else if (mode === "move") {
                    let tx = Math.round(baseTx + (ev.clientX - startX));
                    let ty = Math.round(baseTy + (ev.clientY - startY));
                    if (boundaryRect) {
                        const pad = 4;
                        const minTx = Math.round(boundaryRect.left + pad - origLeft);
                        const maxTx = Math.round(boundaryRect.right - pad - (origLeft + rect.width));
                        const minTy = Math.round(boundaryRect.top + pad - origTop);
                        const maxTy = Math.round(boundaryRect.bottom - pad - (origTop + rect.height));
                        if (minTx <= maxTx) tx = Math.max(minTx, Math.min(maxTx, tx));
                        if (minTy <= maxTy) ty = Math.max(minTy, Math.min(maxTy, ty));
                    }
                    updateSelectedStyle({ translateX: tx, translateY: ty }, false);
                }
                renderInspectorFields();
            }

            function onUp() {
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
                if (mode === "move" && selectedEl && selectedEl.parentElement) {
                    const parent = selectedEl.parentElement;
                    const pDisp = window.getComputedStyle(parent).display || "";
                    const isGridParent = parent.dataset && parent.dataset.wcppBlkKey && (pDisp === "grid" || pDisp === "inline-grid" || pDisp === "flex" || pDisp === "inline-flex");
                    const siblings = isGridParent ? Array.from(parent.children).filter(function (ch) {
                        return ch.nodeType === 1 && !(ch.classList && (ch.classList.contains("wcpp-lg-blk-bar") || ch.classList.contains("wcpp-lg-cols-handle") || ch.classList.contains("wcpp-lg-resize-handle") || ch.classList.contains("wcpp-lg-resize-bottom") || ch.classList.contains("wcpp-lg-resize-corner")));
                    }) : [];
                    if (isGridParent && siblings.length >= 2) {
                        const dy = lastEv.clientY - startY;
                        const dropX = lastEv.clientX;
                        const dropY = lastEv.clientY;
                        // Reset floating translate so cards never overlap or leave holes
                        updateSelectedStyle({ translateX: 0, translateY: 0 }, false);
                        // Check if dropped directly onto a sibling card to reorder
                        let targetSib = null;
                        for (let i = 0; i < siblings.length; i++) {
                            const sib = siblings[i];
                            if (sib === selectedEl) continue;
                            const sr = sib.getBoundingClientRect();
                            if (dropX >= sr.left && dropX <= sr.right && dropY >= sr.top && dropY <= sr.bottom) {
                                targetSib = sib;
                                break;
                            }
                        }
                        if (targetSib) {
                            const selIdx = siblings.indexOf(selectedEl);
                            const tgtIdx = siblings.indexOf(targetSib);
                            if (selIdx < tgtIdx) parent.insertBefore(selectedEl, targetSib.nextSibling);
                            else parent.insertBefore(selectedEl, targetSib);
                        } else if (Math.abs(dy) > Math.max(36, rect.height * 0.4) && window.WCPPLayoutGrid && typeof window.WCPPLayoutGrid.adjustGridColsForBlock === "function") {
                            // Dragging a card down to a new row reduces columns (e.g. 4x2 -> 3x2); dragging up increases columns
                            window.WCPPLayoutGrid.adjustGridColsForBlock(parent, dy > 0 ? -1 : 1);
                        }
                        renderInspectorFields();
                        positionOverlayUI();
                    }
                }
            }

            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onUp);
        });

        document.body.appendChild(box);
        handlesEl = box;
        return box;
    }

    function positionOverlayUI() {
        if (!textEditMode || !selectedEl || !document.body.contains(selectedEl)) {
            if (miniBarEl) miniBarEl.classList.remove("open");
            if (handlesEl) handlesEl.classList.remove("open");
            return;
        }
        const rect = selectedEl.getBoundingClientRect();
        const bar = buildMiniBar();
        const box = buildTransformHandles();

        box.classList.add("open");
        box.style.left = Math.max(2, rect.left - 4) + "px";
        box.style.top = Math.max(2, rect.top - 4) + "px";
        box.style.width = Math.max(24, rect.width + 8) + "px";
        box.style.height = Math.max(20, rect.height + 8) + "px";

        const st = getElementStyle(selectedKey);
        const badge = box.querySelector("#wcppSeHandleBadge");
        if (badge) {
            const parts = [selectedEl.tagName.toLowerCase()];
            if (st.rotate) parts.push(st.rotate + "°");
            if (st.scale && st.scale !== 1) parts.push(st.scale + "x");
            badge.textContent = parts.join(" · ");
        }

        bar.classList.add("open");
        const barW = bar.offsetWidth || 380;
        const barH = bar.offsetHeight || 40;
        let top = rect.top - barH - 42;
        if (top < 8) top = rect.bottom + 28;
        let left = rect.left + rect.width / 2 - barW / 2;
        const maxRight = inspectorOpen && window.innerWidth > 900 ? window.innerWidth - 324 : window.innerWidth - 12;
        left = Math.max(10, Math.min(maxRight - barW, left));
        bar.style.top = top + "px";
        bar.style.left = left + "px";
    }

    // =========================================================================
    // RIGHT-SIDE DESIGN INSPECTOR
    // =========================================================================

    function buildInspector() {
        if (inspectorEl) return inspectorEl;
        const el = document.createElement("aside");
        el.id = "wcppSeInspector";
        el.innerHTML =
            '<div class="wcpp-se-insp-head">' +
                '<span class="wcpp-se-insp-title" id="wcppSeInspTitle">Design Studio</span>' +
                '<div class="wcpp-se-insp-actions">' +
                    '<button type="button" class="wcpp-se-insp-iconbtn" id="wcppSeUndoBtn" title="Undo (Ctrl+Z)">' +
                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>' +
                    '</button>' +
                    '<button type="button" class="wcpp-se-insp-iconbtn" id="wcppSeRedoBtn" title="Redo (Ctrl+Y)">' +
                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/></svg>' +
                    '</button>' +
                    '<button type="button" class="wcpp-se-insp-iconbtn" id="wcppSeResetElBtn" title="Reset Selected Element">' +
                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>' +
                    '</button>' +
                    '<button type="button" class="wcpp-se-insp-iconbtn" id="wcppSeCloseInspBtn" title="Collapse Inspector">' +
                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>' +
                    '</button>' +
                '</div>' +
            '</div>' +
            '<div class="wcpp-se-insp-body" id="wcppSeInspBody"></div>';

        el.querySelector("#wcppSeUndoBtn").addEventListener("click", performUndo);
        el.querySelector("#wcppSeRedoBtn").addEventListener("click", performRedo);
        el.querySelector("#wcppSeResetElBtn").addEventListener("click", function () {
            if (!selectedEl || !selectedKey || !draft) return;
            pushUndo();
            delete draft.styles[selectedKey];
            delete draft.richBlocks[selectedKey];
            delete draft.blocks[selectedKey];
            const snap = originalSnapshots.get(selectedEl);
            if (snap) {
                selectedEl.innerHTML = snap.html;
                selectedEl.setAttribute("style", snap.cssText);
                selectedEl.removeAttribute("data-wcpp-hover");
                selectedEl.removeAttribute("data-wcpp-hidden");
            }
            renderInspectorFields();
            positionOverlayUI();
            updateStudioBarCounts();
            showToast("Element reset to default");
        });
        el.querySelector("#wcppSeCloseInspBtn").addEventListener("click", function () {
            setInspectorOpen(false);
        });

        document.body.appendChild(el);
        inspectorEl = el;
        return el;
    }

    function setInspectorOpen(open) {
        inspectorOpen = Boolean(open);
        document.body.classList.toggle("wcpp-se-inspector-open", textEditMode && inspectorOpen);
        if (inspectorEl) inspectorEl.classList.toggle("collapsed", !inspectorOpen);
        positionOverlayUI();
    }

    function renderInspectorFields() {
        const insp = buildInspector();
        const body = insp.querySelector("#wcppSeInspBody");
        const title = insp.querySelector("#wcppSeInspTitle");
        if (!selectedEl || !selectedKey) {
            title.textContent = "Design Studio";
            body.innerHTML =
                '<div class="wcpp-se-insp-empty">' +
                '<strong>Click any text, heading, button, or badge</strong> on the page to edit its words, colors, size, outline, shadow, rotation, and effects.' +
                '</div>';
            return;
        }

        const st = getElementStyle(selectedKey);
        const cs = getComputedStyle(selectedEl);
        const fontSizeNum = Math.round(Number(st.fontSize) || parseFloat(cs.fontSize) || 16);
        const rotNum = Number(st.rotate || 0);
        const scaleNum = Number(st.scale || 1);
        const txNum = Number(st.translateX || 0);
        const tyNum = Number(st.translateY || 0);
        const skewNum = Number(st.skewX || 0);
        const strokeW = Number(st.textStrokeWidth || 0);
        const blurNum = Number(st.backdropBlur || 0);
        const borderW = Number(st.borderWidth || 0);
        const radiusNum = Number(st.borderRadius || 0);
        const padNum = Number(st.padding || 0);
        const opPct = Math.round((st.opacity !== undefined ? Number(st.opacity) : 1) * 100);

        title.textContent = "Editing <" + selectedEl.tagName.toLowerCase() + ">";

        const swatchHtml = function (prop) {
            return '<div class="wcpp-se-swatches">' +
                BRAND_SWATCHES.map(function (c) {
                    return '<button type="button" class="wcpp-se-swatch" data-swatch-prop="' + prop + '" data-swatch-val="' + c + '" style="background:' + c + '" title="' + c + '"></button>';
                }).join("") +
                '</div>';
        };

        const presetsHtml = STYLE_PRESETS.map(function (pr) {
            return '<button type="button" class="wcpp-se-chip" data-preset="' + pr.id + '">' + escapeHtml(pr.label) + '</button>';
        }).join("");

        body.innerHTML =
            // 1. Presets & Eyedropper
            '<details class="wcpp-se-sec" open>' +
                '<summary>Presets & Style Copy</summary>' +
                '<div class="wcpp-se-sec-body">' +
                    '<div class="wcpp-se-chip-grid">' + presetsHtml + '</div>' +
                '</div>' +
            '</details>' +

            // 2. Typography
            '<details class="wcpp-se-sec" open>' +
                '<summary>Typography & Color</summary>' +
                '<div class="wcpp-se-sec-body">' +
                    '<div class="wcpp-se-row"><label>Font</label>' +
                        '<select data-sprop="fontFamily">' +
                            '<option value="">Default</option>' +
                            '<option value="\'Nunito Sans\', sans-serif"' + (String(st.fontFamily || "").includes("Nunito") ? " selected" : "") + '>Nunito Sans</option>' +
                            '<option value="var(--wcpp-serif, \'Fraunces\', Georgia, serif)"' + (String(st.fontFamily || "").includes("Fraunces") ? " selected" : "") + '>Fraunces Serif</option>' +
                            '<option value="ui-monospace, monospace"' + (String(st.fontFamily || "").includes("monospace") ? " selected" : "") + '>Monospace</option>' +
                        '</select>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Size</label>' +
                        '<input type="range" min="10" max="84" value="' + fontSizeNum + '" data-sprop="fontSize" data-num="1">' +
                        '<span class="wcpp-se-val">' + fontSizeNum + 'px</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Weight</label>' +
                        '<select data-sprop="fontWeight">' +
                            '<option value="">Default</option>' +
                            ["300", "400", "500", "600", "700", "800", "900"].map(function (w) {
                                return '<option value="' + w + '"' + (String(st.fontWeight) === w ? " selected" : "") + '>' + w + '</option>';
                            }).join("") +
                        '</select>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Align</label>' +
                        '<div class="wcpp-se-chip-grid">' +
                            ["left", "center", "right"].map(function (al) {
                                return '<button type="button" class="wcpp-se-chip' + (st.textAlign === al ? " active" : "") + '" data-set-prop="textAlign" data-set-val="' + al + '">' + al[0].toUpperCase() + al.slice(1) + '</button>';
                            }).join("") +
                        '</div>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Case</label>' +
                        '<select data-sprop="textTransform">' +
                            '<option value="">Normal</option>' +
                            '<option value="uppercase"' + (st.textTransform === "uppercase" ? " selected" : "") + '>UPPERCASE</option>' +
                            '<option value="capitalize"' + (st.textTransform === "capitalize" ? " selected" : "") + '>Title Case</option>' +
                            '<option value="lowercase"' + (st.textTransform === "lowercase" ? " selected" : "") + '>lowercase</option>' +
                        '</select>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Tracking</label>' +
                        '<input type="range" min="-2" max="12" step="0.5" value="' + Number(st.letterSpacing || 0) + '" data-sprop="letterSpacing" data-num="1">' +
                        '<span class="wcpp-se-val">' + Number(st.letterSpacing || 0) + 'px</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Text Color</label>' +
                        '<input type="color" value="' + (st.color && st.color.startsWith("#") ? st.color : "#1a3c2a") + '" data-sprop="color">' +
                        '<button type="button" class="wcpp-se-chip" data-set-prop="color" data-set-val="">Clear</button>' +
                    '</div>' +
                    swatchHtml("color") +
                    '<div class="wcpp-se-row"><label>Gradient</label>' +
                        '<select data-sprop="textGradient">' +
                            '<option value="">None</option>' +
                            '<option value="forest"' + (st.textGradient === "forest" ? " selected" : "") + '>Forest Mist</option>' +
                            '<option value="cedar"' + (st.textGradient === "cedar" ? " selected" : "") + '>Cedar Gold</option>' +
                            '<option value="sage"' + (st.textGradient === "sage" ? " selected" : "") + '>Sage Glow</option>' +
                            '<option value="ocean"' + (st.textGradient === "ocean" ? " selected" : "") + '>Ocean Moss</option>' +
                        '</select>' +
                    '</div>' +
                '</div>' +
            '</details>' +

            // 3. Outline & Shadows
            '<details class="wcpp-se-sec" open>' +
                '<summary>Outline & Shadows</summary>' +
                '<div class="wcpp-se-sec-body">' +
                    '<div class="wcpp-se-row"><label>Outline</label>' +
                        '<input type="range" min="0" max="6" step="0.5" value="' + strokeW + '" data-sprop="textStrokeWidth" data-num="1">' +
                        '<span class="wcpp-se-val">' + strokeW + 'px</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Outline Color</label>' +
                        '<input type="color" value="' + (st.textStrokeColor || "#1a3c2a") + '" data-sprop="textStrokeColor">' +
                        '<select data-sprop="textOutlineMode">' +
                            '<option value="8way"' + (st.textOutlineMode !== "stroke" ? " selected" : "") + '>Crisp 8-Way</option>' +
                            '<option value="stroke"' + (st.textOutlineMode === "stroke" ? " selected" : "") + '>Stroke</option>' +
                        '</select>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Text Shadow</label>' +
                        '<div class="wcpp-se-chip-grid">' +
                            '<button type="button" class="wcpp-se-chip" data-set-prop="textShadow" data-set-val="">None</button>' +
                            '<button type="button" class="wcpp-se-chip" data-set-prop="textShadow" data-set-val="0 2px 6px rgba(0,0,0,0.28)">Soft</button>' +
                            '<button type="button" class="wcpp-se-chip" data-set-prop="textShadow" data-set-val="2px 2px 0 rgba(0,0,0,0.45)">Crisp</button>' +
                            '<button type="button" class="wcpp-se-chip" data-set-prop="textShadow" data-set-val="0 4px 16px rgba(82,183,136,0.6)">Glow</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Box Shadow</label>' +
                        '<div class="wcpp-se-chip-grid">' +
                            '<button type="button" class="wcpp-se-chip" data-set-prop="boxShadow" data-set-val="">None</button>' +
                            '<button type="button" class="wcpp-se-chip" data-set-prop="boxShadow" data-set-val="0 6px 18px rgba(15,23,42,0.14)">Soft</button>' +
                            '<button type="button" class="wcpp-se-chip" data-set-prop="boxShadow" data-set-val="0 14px 32px rgba(15,23,42,0.24)">Deep</button>' +
                            '<button type="button" class="wcpp-se-chip" data-set-prop="boxShadow" data-set-val="4px 4px 0 #1a3c2a">Hard</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</details>' +

            // 4. Transform & Motion
            '<details class="wcpp-se-sec" open>' +
                '<summary>Transform & Motion</summary>' +
                '<div class="wcpp-se-sec-body">' +
                    '<div class="wcpp-se-row"><label>Rotate</label>' +
                        '<input type="range" min="-180" max="180" value="' + rotNum + '" data-sprop="rotate" data-num="1">' +
                        '<span class="wcpp-se-val">' + rotNum + '°</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Scale</label>' +
                        '<input type="range" min="0.5" max="2.0" step="0.05" value="' + scaleNum + '" data-sprop="scale" data-num="1">' +
                        '<span class="wcpp-se-val">' + scaleNum + 'x</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Nudge X</label>' +
                        '<input type="range" min="-120" max="120" value="' + txNum + '" data-sprop="translateX" data-num="1">' +
                        '<span class="wcpp-se-val">' + txNum + 'px</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Nudge Y</label>' +
                        '<input type="range" min="-120" max="120" value="' + tyNum + '" data-sprop="translateY" data-num="1">' +
                        '<span class="wcpp-se-val">' + tyNum + 'px</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Skew</label>' +
                        '<input type="range" min="-25" max="25" value="' + skewNum + '" data-sprop="skewX" data-num="1">' +
                        '<span class="wcpp-se-val">' + skewNum + '°</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Hover FX</label>' +
                        '<select data-sprop="hoverEffect">' +
                            '<option value="">None</option>' +
                            '<option value="lift"' + (st.hoverEffect === "lift" ? " selected" : "") + '>Lift Up</option>' +
                            '<option value="glow"' + (st.hoverEffect === "glow" ? " selected" : "") + '>Soft Glow</option>' +
                            '<option value="pop"' + (st.hoverEffect === "pop" ? " selected" : "") + '>Pop Scale</option>' +
                            '<option value="tilt"' + (st.hoverEffect === "tilt" ? " selected" : "") + '>Playful Tilt</option>' +
                        '</select>' +
                    '</div>' +
                '</div>' +
            '</details>' +

            // 5. Box & Surface
            '<details class="wcpp-se-sec">' +
                '<summary>Box, Border & Visibility</summary>' +
                '<div class="wcpp-se-sec-body">' +
                    '<div class="wcpp-se-row"><label>Fill Color</label>' +
                        '<input type="color" value="' + (st.backgroundColor && st.backgroundColor.startsWith("#") ? st.backgroundColor : "#1a3c2a") + '" data-sprop="backgroundColor">' +
                        '<button type="button" class="wcpp-se-chip" data-set-prop="backgroundColor" data-set-val="">Clear</button>' +
                    '</div>' +
                    swatchHtml("backgroundColor") +
                    '<div class="wcpp-se-row"><label>Glass Blur</label>' +
                        '<input type="range" min="0" max="24" value="' + blurNum + '" data-sprop="backdropBlur" data-num="1">' +
                        '<span class="wcpp-se-val">' + blurNum + 'px</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Border</label>' +
                        '<input type="range" min="0" max="8" value="' + borderW + '" data-sprop="borderWidth" data-num="1">' +
                        '<input type="color" value="' + (st.borderColor || "#2d5a42") + '" data-sprop="borderColor">' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Radius</label>' +
                        '<input type="range" min="0" max="48" value="' + radiusNum + '" data-sprop="borderRadius" data-num="1">' +
                        '<span class="wcpp-se-val">' + radiusNum + 'px</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Padding</label>' +
                        '<input type="range" min="0" max="48" value="' + padNum + '" data-sprop="padding" data-num="1">' +
                        '<span class="wcpp-se-val">' + padNum + 'px</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Opacity</label>' +
                        '<input type="range" min="10" max="100" value="' + opPct + '" data-opacity="1">' +
                        '<span class="wcpp-se-val">' + opPct + '%</span>' +
                    '</div>' +
                    '<div class="wcpp-se-row"><label>Visibility</label>' +
                        '<button type="button" class="wcpp-se-chip' + (st.hidden ? " active" : "") + '" id="wcppSeToggleHiddenBtn">' +
                            (st.hidden ? "Hidden (Click to Show)" : "Visible (Click to Hide)") +
                        '</button>' +
                    '</div>' +
                '</div>' +
            '</details>';

        // Wire Inspector events
        body.querySelectorAll("[data-sprop]").forEach(function (inp) {
            const prop = inp.getAttribute("data-sprop");
            const isNum = inp.getAttribute("data-num") === "1";
            inp.addEventListener("input", function () {
                const raw = inp.value;
                const val = isNum ? Number(raw) : raw;
                const patch = { [prop]: val };
                if (prop === "color") patch.textGradient = "";
                if (prop === "textStrokeWidth" && val > 0 && !getElementStyle(selectedKey).textOutlineMode) {
                    patch.textOutlineMode = "8way";
                }
                updateSelectedStyle(patch);
                const valEl = inp.parentElement.querySelector(".wcpp-se-val");
                if (valEl) {
                    const unit = prop === "rotate" || prop === "skewX" ? "°" : prop === "scale" ? "x" : "px";
                    valEl.textContent = raw + unit;
                }
            });
        });

        const opInp = body.querySelector("[data-opacity]");
        if (opInp) {
            opInp.addEventListener("input", function () {
                const pct = Number(opInp.value);
                updateSelectedStyle({ opacity: pct >= 100 ? "" : pct / 100 });
                const valEl = opInp.parentElement.querySelector(".wcpp-se-val");
                if (valEl) valEl.textContent = pct + "%";
            });
        }

        body.querySelectorAll("[data-swatch-prop]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const prop = btn.getAttribute("data-swatch-prop");
                const val = btn.getAttribute("data-swatch-val");
                const patch = { [prop]: val };
                if (prop === "color") patch.textGradient = "";
                updateSelectedStyle(patch);
                renderInspectorFields();
            });
        });

        body.querySelectorAll("[data-set-prop]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const prop = btn.getAttribute("data-set-prop");
                const val = btn.getAttribute("data-set-val");
                updateSelectedStyle({ [prop]: val });
                renderInspectorFields();
            });
        });

        body.querySelectorAll("[data-preset]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const id = btn.getAttribute("data-preset");
                const preset = STYLE_PRESETS.find(function (p) { return p.id === id; });
                if (!preset) return;
                updateSelectedStyle(preset.style);
                renderInspectorFields();
                showToast("Applied " + preset.label);
            });
        });

        const hideBtn = body.querySelector("#wcppSeToggleHiddenBtn");
        if (hideBtn) {
            hideBtn.addEventListener("click", function () {
                updateSelectedStyle({ hidden: !getElementStyle(selectedKey).hidden });
                renderInspectorFields();
            });
        }
    }

    // =========================================================================
    // BOTTOM STUDIO BAR & BEFORE/AFTER PEEK
    // =========================================================================

    function updateStudioBarCounts() {
        const badge = document.getElementById("wcppSeUnsavedBadge");
        if (!badge) return;
        const n = countUnsavedChanges();
        badge.textContent = n + (n === 1 ? " change" : " changes");
        badge.classList.toggle("has-changes", n > 0);
    }

    function setBeforeAfterPeek(peekOriginal) {
        comparingOriginal = Boolean(peekOriginal);
        if (!draft) return;
        const keys = new Set([...Object.keys(draft.styles || {}), ...Object.keys(state.page.styles || {})]);
        keys.forEach(function (sel) {
            try {
                const el = document.querySelector(sel);
                if (!el) return;
                if (comparingOriginal) {
                    applyStyleObjectToEl(el, (state.page.styles && state.page.styles[sel]) || {});
                } else {
                    applyStyleObjectToEl(el, (draft.styles && draft.styles[sel]) || {});
                }
            } catch (_) {}
        });
    }

    function buildStudioBar() {
        if (bannerEl) return bannerEl;
        const bar = document.createElement("div");
        bar.id = "wcppSeBanner";
        bar.className = "wcpp-se-studio-bar";
        bar.innerHTML =
            '<span><strong>Design Studio</strong></span>' +
            '<span class="wcpp-se-bar-badge" id="wcppSeUnsavedBadge">0 changes</span>' +
            '<button type="button" class="wcpp-se-bar-btn" id="wcppSePeekBtn" title="Hold to compare with live page">Hold: Before/After</button>' +
            '<button type="button" class="wcpp-se-bar-btn" id="wcppSeToggleInspBtn">Inspector</button>' +
            '<button type="button" class="wcpp-se-bar-btn danger" id="wcppSeDiscardBtn">Discard</button>' +
            '<button type="button" class="wcpp-se-bar-btn primary" id="wcppSeSaveLiveBtn">Save to Live</button>' +
            '<button type="button" class="wcpp-se-bar-btn" id="wcppSeBannerDone">Done (Esc)</button>';

        const peekBtn = bar.querySelector("#wcppSePeekBtn");
        peekBtn.addEventListener("pointerdown", function () { setBeforeAfterPeek(true); });
        peekBtn.addEventListener("pointerup", function () { setBeforeAfterPeek(false); });
        peekBtn.addEventListener("pointerleave", function () { if (comparingOriginal) setBeforeAfterPeek(false); });

        bar.querySelector("#wcppSeToggleInspBtn").addEventListener("click", function () {
            setInspectorOpen(!inspectorOpen);
        });
        bar.querySelector("#wcppSeDiscardBtn").addEventListener("click", discardDraft);
        bar.querySelector("#wcppSeSaveLiveBtn").addEventListener("click", saveDraftToLive);
        bar.querySelector("#wcppSeBannerDone").addEventListener("click", function () {
            setTextEditMode(false);
        });

        document.body.appendChild(bar);
        bannerEl = bar;
        return bar;
    }

    // =========================================================================
    // EVENT HANDLERS & MODE LIFECYCLE
    // =========================================================================

    function handleEditModeClick(e) {
        if (!textEditMode) return;
        if (e.target.closest(STUDIO_UI_SELECTOR)) return;
        const target = findEditableTarget(e.target);
        if (!target) {
            selectElement(null);
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        selectElement(target, true);
    }

    function handleGlobalKeyDown(e) {
        if (!textEditMode) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            saveDraftToLive();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !isEditingInline) {
            e.preventDefault();
            if (e.shiftKey) performRedo();
            else performUndo();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !isEditingInline) {
            e.preventDefault();
            performRedo();
            return;
        }
        if (e.key === "Escape") {
            if (selectedEl) {
                selectElement(null);
            } else {
                setTextEditMode(false);
            }
        }
    }

    function handleViewportChange() {
        if (textEditMode && selectedEl) positionOverlayUI();
    }

    function setTextEditMode(enabled) {
        textEditMode = Boolean(enabled);
        document.body.classList.toggle("wcpp-text-edit-mode", textEditMode);

        if (textEditMode) {
            injectStudioCss();
            initDraft();
            buildStudioBar();
            buildInspector();
            setInspectorOpen(window.innerWidth > 900);
            renderInspectorFields();
            updateStudioBarCounts();

            document.addEventListener("click", handleEditModeClick, true);
            document.addEventListener("keydown", handleGlobalKeyDown);
            window.addEventListener("scroll", handleViewportChange, true);
            window.addEventListener("resize", handleViewportChange);
        } else {
            if (selectedEl && isEditingInline) commitInlineRichText(selectedEl);
            selectElement(null);
            document.body.classList.remove("wcpp-se-inspector-open");
            document.removeEventListener("click", handleEditModeClick, true);
            document.removeEventListener("keydown", handleGlobalKeyDown);
            window.removeEventListener("scroll", handleViewportChange, true);
            window.removeEventListener("resize", handleViewportChange);
            if (bannerEl) { bannerEl.remove(); bannerEl = null; }
            if (miniBarEl) { miniBarEl.remove(); miniBarEl = null; }
            if (inspectorEl) { inspectorEl.remove(); inspectorEl = null; }
            if (handlesEl) { handlesEl.remove(); handlesEl = null; }
        }

        try {
            global.dispatchEvent(new CustomEvent("wcpp:text-edit-mode-changed", { detail: { enabled: textEditMode } }));
        } catch (_) {}
    }

    function toggleTextEditMode(force) {
        const next = typeof force === "boolean" ? force : !textEditMode;
        setTextEditMode(next);
        return textEditMode;
    }

    // =========================================================================
    // PAGE SETTINGS MODAL (Preserved)
    // =========================================================================

    function closeModal() {
        const existing = document.getElementById("wcppSeModal");
        if (existing) existing.remove();
    }

    function openPageSettingsModal() {
        closeModal();
        const p = state.page || {};
        const h1El = findPrimaryH1();
        const subEl = findSubtitleEl();
        const currentTitle = p.title || document.title || "";
        const currentH1 = p.h1 || (h1El ? h1El.textContent.trim() : "");
        const currentSub = p.subtitle || (subEl ? subEl.textContent.trim() : "");
        const mdEl = document.querySelector('meta[name="description"]');
        const currentMeta = p.metaDescription || (mdEl ? mdEl.getAttribute("content") || "" : "");
        const currentNav = state.nav[CURRENT_PATH] || "";

        const overlay = document.createElement("div");
        overlay.id = "wcppSeModal";
        overlay.className = "wcpp-se-modal-backdrop";
        overlay.innerHTML =
            '<div class="wcpp-se-modal wcpp-se-modal-lg" role="dialog" aria-modal="true" aria-label="Page Settings">' +
                '<div class="wcpp-se-modal-head">' +
                    '<h3>Page Settings — <code>' + escapeHtml(CURRENT_PATH) + '</code></h3>' +
                    '<button type="button" class="wcpp-se-close" aria-label="Close">&times;</button>' +
                '</div>' +
                '<div class="wcpp-se-modal-body">' +
                    '<div class="wcpp-se-sync-box">' +
                        '<label class="wcpp-se-label">Quick Sync Name</label>' +
                        '<div style="display:flex;gap:8px;margin-top:4px">' +
                            '<input type="text" id="wcppSeSyncName" placeholder="e.g. BC Native Plant Field Guide" style="flex:1">' +
                            '<button type="button" class="wcpp-se-btn-sec" id="wcppSeApplySync">Apply to Title, H1 & Nav</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="wcpp-se-field"><label class="wcpp-se-label" for="wcppSeTitle">Browser Tab Title</label><input type="text" id="wcppSeTitle" value="' + escapeHtml(currentTitle) + '"></div>' +
                    '<div class="wcpp-se-field"><label class="wcpp-se-label" for="wcppSeH1">Main H1 Heading</label><input type="text" id="wcppSeH1" value="' + escapeHtml(currentH1) + '"></div>' +
                    '<div class="wcpp-se-field"><label class="wcpp-se-label" for="wcppSeNav">Navigation Link Label</label><input type="text" id="wcppSeNav" value="' + escapeHtml(currentNav) + '" placeholder="Leave blank for default"></div>' +
                    '<div class="wcpp-se-field"><label class="wcpp-se-label" for="wcppSeSub">Page Subtitle</label><textarea id="wcppSeSub" rows="2">' + escapeHtml(currentSub) + '</textarea></div>' +
                    '<div class="wcpp-se-field"><label class="wcpp-se-label" for="wcppSeMeta">Meta Description (SEO)</label><textarea id="wcppSeMeta" rows="2">' + escapeHtml(currentMeta) + '</textarea></div>' +
                '</div>' +
                '<div class="wcpp-se-modal-foot">' +
                    '<button type="button" class="wcpp-se-btn-danger" id="wcppSeResetAll">Reset Page to Default</button>' +
                    '<div style="display:flex;gap:8px">' +
                        '<button type="button" class="wcpp-se-btn-sec" id="wcppSeCancel">Cancel</button>' +
                        '<button type="button" class="wcpp-se-btn-primary" id="wcppSeSaveAll">Save Live</button>' +
                    '</div>' +
                '</div>' +
            '</div>';

        document.body.appendChild(overlay);
        const fTitle = overlay.querySelector("#wcppSeTitle");
        const fH1 = overlay.querySelector("#wcppSeH1");
        const fNav = overlay.querySelector("#wcppSeNav");
        const fSub = overlay.querySelector("#wcppSeSub");
        const fMeta = overlay.querySelector("#wcppSeMeta");

        overlay.querySelector(".wcpp-se-close").addEventListener("click", closeModal);
        overlay.querySelector("#wcppSeCancel").addEventListener("click", closeModal);
        overlay.addEventListener("click", function (e) {
            if (e.target === overlay) closeModal();
        });
        overlay.querySelector("#wcppSeApplySync").addEventListener("click", function () {
            const name = (overlay.querySelector("#wcppSeSyncName").value || "").trim();
            if (!name) return;
            fTitle.value = name + " | West Coast Plant Project";
            fH1.value = name;
            fNav.value = name;
        });
        overlay.querySelector("#wcppSeResetAll").addEventListener("click", async function () {
            if (!confirm("Reset all custom text & design overrides on " + CURRENT_PATH + " back to default?")) return;
            try {
                await resetPageOverrides(CURRENT_PATH);
                showToast("Page reset to default");
                setTimeout(function () { global.location.reload(); }, 450);
            } catch (err) {
                showToast(err.message || "Reset failed", true);
            }
        });
        overlay.querySelector("#wcppSeSaveAll").addEventListener("click", async function () {
            const btn = this;
            btn.disabled = true;
            btn.textContent = "Saving...";
            const patch = {
                title: fTitle.value.trim() || null,
                h1: fH1.value.trim() || null,
                navLabel: fNav.value.trim() || null,
                subtitle: fSub.value.trim() || null,
                metaDescription: fMeta.value.trim() || null
            };
            try {
                await saveSiteCopyPatch(CURRENT_PATH, patch, "Updated Page Settings for " + CURRENT_PATH);
                state.page = Object.assign({}, state.page || {});
                ["title", "h1", "navLabel", "subtitle", "metaDescription"].forEach(function (k) {
                    if (patch[k] === null) delete state.page[k];
                    else state.page[k] = patch[k];
                });
                if (patch.navLabel) state.nav[CURRENT_PATH] = patch.navLabel;
                else delete state.nav[CURRENT_PATH];
                applyPageOverrides();
                closeModal();
                showToast("Page settings saved live!");
            } catch (err) {
                btn.disabled = false;
                btn.textContent = "Save Live";
                showToast(err.message || "Save failed", true);
            }
        });
    }

    function init() {
        applyPageOverrides();
        const hdr = document.getElementById("header-container");
        if (hdr && typeof MutationObserver !== "undefined") {
            const mo = new MutationObserver(function () {
                applyNavOverrides();
            });
            mo.observe(hdr, { childList: true, subtree: true });
        }
        global.addEventListener("wcpp:curator-changed", function () {
            if (!document.body.classList.contains("curator-mode") && textEditMode) {
                setTextEditMode(false);
            }
        });
    }

    global.WCPPSiteEditor = {
        openPageSettings: openPageSettingsModal,
        toggleTextEditMode: toggleTextEditMode,
        setTextEditMode: setTextEditMode,
        isTextEditMode: function () { return textEditMode; },
        saveDraftToLive: saveDraftToLive,
        discardDraft: discardDraft,
        applyAll: applyPageOverrides,
        normalizePath: normalizePath
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})(window);
