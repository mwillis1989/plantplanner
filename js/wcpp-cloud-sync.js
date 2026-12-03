/* =========================================================================
   West Coast Plant Project (plantproject.ca) — Cloud Workspace Sync
   - Bridges WCPPGardenPlan (Saved Plants) to /api/saved-plants
   - Guest Rescue: pending_saved_plant across /login?callbackUrl=...
   - Upgrade Modal for 402 LIMIT_REACHED and 403 PRO_REQUIRED
   ========================================================================= */
(function (global) {
    "use strict";

    const PENDING_PLANT_KEY = "pending_saved_plant";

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

    async function hydrateSavedPlantsOnLoad() {
        if (!isSignedIn()) return;

        // 1. Rescue any pending_saved_plant stashed before login redirect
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

        // 2. Hydrate local WCPPGardenPlan from cloud so hearts stay accurate across devices
        try {
            const res = await fetch("/api/saved-plants", { cache: "no-store" });
            if (!res.ok) return;
            const data = await res.json();
            if (!data || !Array.isArray(data.items)) return;
            if (global.WCPPGardenPlan && typeof global.WCPPGardenPlan.add === "function") {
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
        } catch (_) {}
    }

    global.WCPPCloudSync = {
        isSignedIn: isSignedIn,
        showUpgradeModal: showUpgradeModal,
        handlePlantToggle: handlePlantToggle,
        hydrateSavedPlants: hydrateSavedPlantsOnLoad
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", hydrateSavedPlantsOnLoad);
    } else {
        hydrateSavedPlantsOnLoad();
    }
})(window);
