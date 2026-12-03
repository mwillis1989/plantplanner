/* =========================================================================
   West Coast Plant Project (plantproject.ca) — Cloud Workspace Sync
   - Bridges WCPPGardenPlan (Saved Plants) to /api/saved-plants
   - Bridges Bed Simulator (wcpp_bed_sim_plans_v2) to /api/garden-beds
   - Guest Rescue: pending_saved_plant & pending_bed_draft across /login
   - Upgrade Modal for 402 LIMIT_REACHED and 403 PRO_REQUIRED
   ========================================================================= */
(function (global) {
    "use strict";

    const PENDING_PLANT_KEY = "pending_saved_plant";
    const PENDING_BED_DRAFT_KEY = "pending_bed_draft";
    const BED_CLOUD_MAP_KEY = "wcpp_bed_cloud_id_map_v1";

    function isSignedIn() {
        return Boolean(global.__WCPP_SESSION__ && global.__WCPP_SESSION__.email);
    }

    function showToast(msg, type) {
        if (global.WCPPToast && typeof global.WCPPToast.show === "function") {
            global.WCPPToast.show(msg, type || "info");
        }
    }

    function showUpgradeModal(opts) {
        const title = (opts && opts.title) || "Upgrade to Plant Project Pro";
        const message =
            (opts && opts.message) ||
            "You have reached your Free plan limit. Upgrade to Plant Project Pro for unlimited saved plants, unlimited garden beds, plan duplication, and exports.";
        const existing = document.getElementById("wcppUpgradeModalBackdrop");
        if (existing) existing.remove();

        const backdrop = document.createElement("div");
        backdrop.id = "wcppUpgradeModalBackdrop";
        backdrop.setAttribute("role", "dialog");
        backdrop.setAttribute("aria-modal", "true");
        backdrop.style.cssText =
            "position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,0.58);display:flex;align-items:center;justify-content:center;padding:1rem;";

        const card = document.createElement("div");
        card.style.cssText =
            "background:var(--card-bg,#ffffff);color:var(--text-main,#1f2937);max-width:440px;width:100%;border-radius:16px;padding:1.5rem;box-shadow:0 20px 50px rgba(0,0,0,0.28);font-family:inherit;";

        const h = document.createElement("h3");
        h.textContent = title;
        h.style.cssText = "margin:0 0 0.5rem;font-size:1.25rem;font-weight:800;";

        const p = document.createElement("p");
        p.textContent = message;
        p.style.cssText =
            "margin:0 0 1.25rem;font-size:0.95rem;line-height:1.5;color:var(--text-muted,#4b5563);";

        const actions = document.createElement("div");
        actions.style.cssText =
            "display:flex;gap:0.65rem;justify-content:flex-end;flex-wrap:wrap;";

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.textContent = "Not now";
        closeBtn.style.cssText =
            "padding:0.55rem 1rem;border-radius:10px;border:1px solid var(--border-soft,#d1d5db);background:transparent;color:inherit;font-weight:700;cursor:pointer;";
        closeBtn.addEventListener("click", function () {
            backdrop.remove();
        });

        const upgradeLink = document.createElement("a");
        upgradeLink.href = (opts && opts.upgradeUrl) || "/pricing";
        upgradeLink.textContent = "View Pro Plans";
        upgradeLink.style.cssText =
            "padding:0.55rem 1.1rem;border-radius:10px;background:#166534;color:#ffffff;text-decoration:none;font-weight:700;";

        actions.appendChild(closeBtn);
        actions.appendChild(upgradeLink);
        card.appendChild(h);
        card.appendChild(p);
        card.appendChild(actions);
        backdrop.appendChild(card);

        backdrop.addEventListener("click", function (ev) {
            if (ev.target === backdrop) backdrop.remove();
        });
        document.body.appendChild(backdrop);
    }

    // -------------------------------------------------------------------------
    // Saved Plants Bridge
    // -------------------------------------------------------------------------
    function buildPlantPayload(item) {
        const plantId =
            item.slug ||
            (global.WCPPGardenPlan && typeof global.WCPPGardenPlan.normKey === "function"
                ? global.WCPPGardenPlan.normKey(item.commonName || item.latinName || item.id || "")
                : String(item.commonName || item.id || "")
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "-"));
        return {
            plantId: plantId,
            commonName: item.commonName || item.latinName || plantId,
            latinName: item.latinName || null,
            category: item.category === "native" ? "native" : "garden"
        };
    }

    async function syncSavePlantToCloud(item, revertFn) {
        const payload = buildPlantPayload(item);
        try {
            const res = await fetch("/api/saved-plants", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            if (res.status === 402) {
                const data = await res.json().catch(function () {
                    return {};
                });
                if (typeof revertFn === "function") revertFn();
                showUpgradeModal({
                    title: "Saved Plants Limit Reached",
                    message:
                        data.error ||
                        "You have reached your Free plan limit of 25 saved plants. Upgrade to Plant Project Pro for unlimited saved plants.",
                    upgradeUrl: data.upgradeUrl || "/pricing"
                });
                return { ok: false, status: 402 };
            }
            if (!res.ok) {
                if (typeof revertFn === "function") revertFn();
                showToast("Could not sync saved plant. Please try again.", "error");
                return { ok: false, status: res.status };
            }
            return { ok: true, status: res.status };
        } catch (_) {
            return { ok: false, status: 0 };
        }
    }

    async function syncRemovePlantFromCloud(item, revertFn) {
        const payload = buildPlantPayload(item);
        try {
            const res = await fetch(
                "/api/saved-plants/" + encodeURIComponent(payload.plantId),
                { method: "DELETE" }
            );
            if (!res.ok && res.status !== 404) {
                if (typeof revertFn === "function") revertFn();
                showToast("Could not remove saved plant.", "error");
                return { ok: false, status: res.status };
            }
            return { ok: true, status: res.status };
        } catch (_) {
            return { ok: false, status: 0 };
        }
    }

    function handlePlantToggle(item, willSave, revertFn) {
        if (!item) return { intercepted: false };

        if (!isSignedIn()) {
            if (willSave) {
                try {
                    global.localStorage.setItem(
                        PENDING_PLANT_KEY,
                        JSON.stringify(buildPlantPayload(item))
                    );
                } catch (_) {}
                const target =
                    global.location.pathname +
                    global.location.search +
                    global.location.hash;
                global.location.href =
                    "/login?callbackUrl=" + encodeURIComponent(target);
                return { intercepted: true };
            }
            return { intercepted: false };
        }

        if (willSave) {
            showToast("Saved to your plants", "success");
            syncSavePlantToCloud(item, revertFn);
        } else {
            showToast("Removed from saved plants", "info");
            syncRemovePlantFromCloud(item, revertFn);
        }
        return { intercepted: false };
    }

    // -------------------------------------------------------------------------
    // Garden Bed Designer Cloud Bridge & Save-Status Badge
    // -------------------------------------------------------------------------
    function readBedCloudMap() {
        try {
            const raw = global.localStorage.getItem(BED_CLOUD_MAP_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (_) {
            return {};
        }
    }

    function writeBedCloudMap(map) {
        try {
            global.localStorage.setItem(BED_CLOUD_MAP_KEY, JSON.stringify(map || {}));
        } catch (_) {}
    }

    function setSaveStatusBadge(statusText) {
        let badge = document.getElementById("wcppCloudSaveStatus");
        if (!badge) {
            const host =
                document.querySelector(".wcpp-bs-toolbar-right") ||
                document.querySelector(".wcpp-bs-header-actions") ||
                document.querySelector(".wcpp-bs-topbar");
            if (!host) return;
            badge = document.createElement("span");
            badge.id = "wcppCloudSaveStatus";
            badge.style.cssText =
                "display:inline-flex;align-items:center;padding:0.25rem 0.65rem;border-radius:999px;font-size:0.78rem;font-weight:700;background:rgba(22,101,52,0.12);color:#166534;margin-left:0.5rem;";
            host.appendChild(badge);
        }
        badge.textContent = statusText;
    }

    function extractBedDimensions(state) {
        const bed = (state && state.bed) || {};
        const width = Number(bed.widthFt || bed.width || 4) || 4;
        const length = Number(bed.lengthFt || bed.length || 8) || 8;
        const unit = bed.unit === "m" || bed.unit === "in" ? bed.unit : "ft";
        return { width: width, length: length, unit: unit };
    }

    async function syncBedSave(planId, name, serializableState) {
        if (!planId || !serializableState) return;
        const dims = extractBedDimensions(serializableState);
        const payload = {
            name: name || serializableState.planName || "Untitled Garden Bed",
            width: dims.width,
            length: dims.length,
            unit: dims.unit,
            layoutData: serializableState
        };

        if (!isSignedIn()) {
            try {
                global.localStorage.setItem(
                    PENDING_BED_DRAFT_KEY,
                    JSON.stringify({ localPlanId: planId, payload: payload })
                );
            } catch (_) {}
            setSaveStatusBadge("Saved locally (Sign in to sync)");
            return;
        }

        setSaveStatusBadge("Saving...");
        const map = readBedCloudMap();
        const cloudId = map[planId] || null;

        try {
            const url = cloudId
                ? "/api/garden-beds/" + encodeURIComponent(cloudId)
                : "/api/garden-beds";
            const method = cloudId ? "PATCH" : "POST";
            const res = await fetch(url, {
                method: method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            if (res.status === 402) {
                const data = await res.json().catch(function () {
                    return {};
                });
                setSaveStatusBadge("Unsaved changes");
                showUpgradeModal({
                    title: "Garden Bed Limit Reached",
                    message:
                        data.error ||
                        "You have reached your Free plan limit of 2 saved garden beds. Upgrade to Plant Project Pro for unlimited garden bed designs.",
                    upgradeUrl: data.upgradeUrl || "/pricing"
                });
                return;
            }
            if (!res.ok) {
                setSaveStatusBadge("Unsaved changes");
                return;
            }
            const data = await res.json();
            if (data && data.item && data.item.id) {
                map[planId] = data.item.id;
                writeBedCloudMap(map);
            }
            setSaveStatusBadge("Saved");
        } catch (_) {
            setSaveStatusBadge("Unsaved changes");
        }
    }

    async function syncBedRename(planId, newName) {
        if (!isSignedIn() || !planId || !newName) return;
        const map = readBedCloudMap();
        const cloudId = map[planId];
        if (!cloudId) return;
        try {
            await fetch("/api/garden-beds/" + encodeURIComponent(cloudId), {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: newName })
            });
        } catch (_) {}
    }

    async function syncBedDelete(planId) {
        if (!isSignedIn() || !planId) return;
        const map = readBedCloudMap();
        const cloudId = map[planId];
        if (!cloudId) return;
        delete map[planId];
        writeBedCloudMap(map);
        try {
            await fetch("/api/garden-beds/" + encodeURIComponent(cloudId), {
                method: "DELETE"
            });
        } catch (_) {}
    }

    async function gateExport(onAllowed) {
        if (!isSignedIn()) {
            showUpgradeModal({
                title: "Pro Export Feature",
                message:
                    "Sign in and upgrade to Plant Project Pro to export garden schedules and layouts (CSV, JSON, ICS, SVG).",
                upgradeUrl: "/pricing"
            });
            return;
        }
        try {
            const res = await fetch("/api/garden-beds/current/export-check", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({})
            });
            if (res.status === 403 || res.status === 402) {
                const data = await res.json().catch(function () {
                    return {};
                });
                showUpgradeModal({
                    title: "Pro Export Feature",
                    message:
                        data.error ||
                        "Exporting garden plans is a Plant Project Pro feature.",
                    upgradeUrl: data.upgradeUrl || "/pricing"
                });
                return;
            }
            if (res.ok && typeof onAllowed === "function") {
                onAllowed();
            }
        } catch (_) {
            if (typeof onAllowed === "function") onAllowed();
        }
    }

    async function gateDuplicate(planId, onAllowed) {
        if (!isSignedIn()) {
            showUpgradeModal({
                title: "Pro Duplication Feature",
                message:
                    "Sign in and upgrade to Plant Project Pro to duplicate garden bed designs.",
                upgradeUrl: "/pricing"
            });
            return;
        }
        const map = readBedCloudMap();
        const cloudId = map[planId];
        if (!cloudId) {
            // Check entitlement via export-check or duplicate endpoint
            try {
                const res = await fetch(
                    "/api/garden-beds/" + encodeURIComponent(planId || "draft") + "/duplicate",
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({})
                    }
                );
                if (res.status === 403 || res.status === 402) {
                    const data = await res.json().catch(function () {
                        return {};
                    });
                    showUpgradeModal({
                        title: "Pro Duplication Feature",
                        message:
                            data.error ||
                            "Duplicating garden bed designs is a Plant Project Pro feature.",
                        upgradeUrl: data.upgradeUrl || "/pricing"
                    });
                    return;
                }
            } catch (_) {}
            if (typeof onAllowed === "function") onAllowed();
            return;
        }

        try {
            const res = await fetch(
                "/api/garden-beds/" + encodeURIComponent(cloudId) + "/duplicate",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({})
                }
            );
            if (res.status === 403 || res.status === 402) {
                const data = await res.json().catch(function () {
                    return {};
                });
                showUpgradeModal({
                    title: "Pro Duplication Feature",
                    message:
                        data.error ||
                        "Duplicating garden bed designs is a Plant Project Pro feature.",
                    upgradeUrl: data.upgradeUrl || "/pricing"
                });
                return;
            }
            if (res.ok && typeof onAllowed === "function") {
                onAllowed();
            }
        } catch (_) {
            if (typeof onAllowed === "function") onAllowed();
        }
    }

    function redirectGuestToSaveDraft(localPlanId, state) {
        if (state) {
            const dims = extractBedDimensions(state);
            try {
                global.localStorage.setItem(
                    PENDING_BED_DRAFT_KEY,
                    JSON.stringify({
                        localPlanId: localPlanId || state.planId || "draft",
                        payload: {
                            name: state.planName || "My Garden Bed",
                            width: dims.width,
                            length: dims.length,
                            unit: dims.unit,
                            layoutData: state
                        }
                    })
                );
            } catch (_) {}
        }
        global.location.href =
            "/login?callbackUrl=" + encodeURIComponent("/garden.html?importDraft=1");
    }

    async function hydrateWorkspaceOnLoad() {
        if (!isSignedIn()) return;

        // 1. Rescue pending_saved_plant
        try {
            const pendingRaw = global.localStorage.getItem(PENDING_PLANT_KEY);
            if (pendingRaw) {
                global.localStorage.removeItem(PENDING_PLANT_KEY);
                const pending = JSON.parse(pendingRaw);
                if (pending && pending.commonName) {
                    const res = await syncSavePlantToCloud(pending);
                    if (res.ok) {
                        if (global.WCPPGardenPlan && typeof global.WCPPGardenPlan.add === "function") {
                            global.WCPPGardenPlan.add(pending);
                        }
                        showToast("Saved to your plants", "success");
                    }
                }
            }
        } catch (_) {}

        // 2. Rescue pending_bed_draft when returning to /garden.html?importDraft=1
        try {
            const params = new URLSearchParams(global.location.search);
            const draftRaw = global.localStorage.getItem(PENDING_BED_DRAFT_KEY);
            if (draftRaw && (params.get("importDraft") === "1" || global.location.pathname.indexOf("garden") !== -1)) {
                global.localStorage.removeItem(PENDING_BED_DRAFT_KEY);
                const draft = JSON.parse(draftRaw);
                if (draft && draft.payload) {
                    const res = await fetch("/api/garden-beds", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(draft.payload)
                    });
                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.item && data.item.id && draft.localPlanId) {
                            const map = readBedCloudMap();
                            map[draft.localPlanId] = data.item.id;
                            writeBedCloudMap(map);
                        }
                        setSaveStatusBadge("Saved");
                        showToast("Garden bed draft saved to your account.", "success");
                    } else if (res.status === 402) {
                        const data = await res.json().catch(function () {
                            return {};
                        });
                        showUpgradeModal({
                            title: "Garden Bed Limit Reached",
                            message: data.error,
                            upgradeUrl: data.upgradeUrl || "/pricing"
                        });
                    }
                }
            }
        } catch (_) {}

        // 3. Hydrate local WCPPGardenPlan from cloud
        try {
            const res = await fetch("/api/saved-plants", { cache: "no-store" });
            if (res.ok) {
                const data = await res.json();
                if (data && Array.isArray(data.items) && global.WCPPGardenPlan && typeof global.WCPPGardenPlan.add === "function") {
                    data.items.forEach(function (it) {
                        if (!global.WCPPGardenPlan.has(it)) {
                            global.WCPPGardenPlan.add({
                                commonName: it.commonName,
                                latinName: it.latinName || "",
                                category: it.category || "garden",
                                slug: it.plantId
                            });
                        }
                    });
                    if (typeof global.WCPPGardenPlan.syncDOM === "function") {
                        global.WCPPGardenPlan.syncDOM();
                    }
                }
            }
        } catch (_) {}
    }

    global.WCPPCloudSync = {
        isSignedIn: isSignedIn,
        showUpgradeModal: showUpgradeModal,
        handlePlantToggle: handlePlantToggle,
        syncBedSave: syncBedSave,
        syncBedRename: syncBedRename,
        syncBedDelete: syncBedDelete,
        gateExport: gateExport,
        gateDuplicate: gateDuplicate,
        redirectGuestToSaveDraft: redirectGuestToSaveDraft,
        setSaveStatusBadge: setSaveStatusBadge,
        hydrateWorkspace: hydrateWorkspaceOnLoad
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", hydrateWorkspaceOnLoad);
    } else {
        hydrateWorkspaceOnLoad();
    }
})(window);
