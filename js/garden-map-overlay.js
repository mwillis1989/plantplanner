(function (global) {
    "use strict";

    let _configPromise = null;
    let _mapsScriptPromise = null;
    let _mapInstance = null;
    let _mapHostEl = null;
    let _syncingFromSvg = false;

    const EARTH_CIRC_M_PER_PX_Z0 = 156543.03392;

    function metersPerPixelAt(latDeg, zoom) {
        const latRad = (Number(latDeg) * Math.PI) / 180;
        return (EARTH_CIRC_M_PER_PX_Z0 * Math.cos(latRad)) / Math.pow(2, Number(zoom));
    }

    function zoomForCssPxPerM(latDeg, cssPxPerM) {
        const latRad = (Number(latDeg) * Math.PI) / 180;
        const safePxPerM = Math.max(0.05, Number(cssPxPerM) || 1);
        const z = Math.log2(EARTH_CIRC_M_PER_PX_Z0 * Math.cos(latRad) * safePxPerM);
        return Math.max(14, Math.min(21.5, z));
    }

    function offsetLatLonByMeters(latDeg, lonDeg, dxEastM, dySouthM) {
        const latRad = (latDeg * Math.PI) / 180;
        const dLat = -dySouthM / 111320;
        const dLon = dxEastM / (111320 * Math.max(0.01, Math.cos(latRad)));
        return {
            lat: +(latDeg + dLat).toFixed(7),
            lon: +(lonDeg + dLon).toFixed(7)
        };
    }

    function fetchMapConfig() {
        if (_configPromise) return _configPromise;
        _configPromise = fetch("/api/maps/config", { credentials: "same-origin" })
            .then(function (resp) {
                if (!resp.ok) throw new Error("Config HTTP " + resp.status);
                return resp.json();
            })
            .then(function (data) {
                return {
                    enabled: Boolean(data && data.enabled && data.browserKey),
                    browserKey: (data && data.browserKey) || ""
                };
            })
            .catch(function () {
                return { enabled: false, browserKey: "" };
            });
        return _configPromise;
    }

    function ensureGoogleMapsLoaded() {
        if (global.google && global.google.maps && global.google.maps.Map) {
            return Promise.resolve(global.google.maps);
        }
        if (_mapsScriptPromise) return _mapsScriptPromise;
        _mapsScriptPromise = fetchMapConfig().then(function (cfg) {
            if (!cfg.enabled || !cfg.browserKey) {
                _mapsScriptPromise = null;
                const err = new Error("Google Maps browser key is not configured yet.");
                err.code = "MAPS_KEY_MISSING";
                throw err;
            }
            return new Promise(function (resolve, reject) {
                const existing = document.querySelector("script[data-wcpp-gmaps]");
                if (existing) {
                    existing.addEventListener("load", function () {
                        if (global.google && global.google.maps) resolve(global.google.maps);
                        else reject(new Error("Google Maps failed to initialize."));
                    });
                    existing.addEventListener("error", function () {
                        reject(new Error("Google Maps script failed to load."));
                    });
                    return;
                }
                const script = document.createElement("script");
                script.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(cfg.browserKey) + "&v=weekly";
                script.async = true;
                script.defer = true;
                script.setAttribute("data-wcpp-gmaps", "1");
                script.onload = function () {
                    if (global.google && global.google.maps) {
                        resolve(global.google.maps);
                    } else {
                        _mapsScriptPromise = null;
                        reject(new Error("Google Maps loaded without google.maps."));
                    }
                };
                script.onerror = function () {
                    _mapsScriptPromise = null;
                    reject(new Error("Failed to load Google Maps JS API."));
                };
                document.head.appendChild(script);
            });
        });
        return _mapsScriptPromise;
    }

    function mountOrSyncMap(hostEl, opts) {
        if (!hostEl) return Promise.resolve(null);
        return ensureGoogleMapsLoaded().then(function (gmaps) {
            const lat = Number(opts.lat);
            const lon = Number(opts.lon);
            const panXM = Number(opts.panXM || 0);
            const panYM = Number(opts.panYM || 0);
            const mapTypeId = opts.mapType === "hybrid" ? "hybrid" : "satellite";
            const cssPxPerM = Number(opts.cssPxPerM || 15);
            const targetZoom = zoomForCssPxPerM(lat, cssPxPerM);
            const center = offsetLatLonByMeters(lat, lon, panXM, panYM);

            const satCleanStyles = mapTypeId === "satellite"
                ? [
                    { featureType: "poi", stylers: [{ visibility: "off" }] },
                    { featureType: "transit", stylers: [{ visibility: "off" }] }
                ]
                : [];
            if (!_mapInstance || _mapHostEl !== hostEl) {
                if (_mapInstance && _mapHostEl && _mapHostEl !== hostEl) {
                    // Move existing Google Map DOM subtree into the new host instead of re-creating the map
                    try {
                        while (_mapHostEl.firstChild) {
                            hostEl.appendChild(_mapHostEl.firstChild);
                        }
                        _mapHostEl = hostEl;
                        if (gmaps.event && typeof gmaps.event.trigger === "function") {
                            gmaps.event.trigger(_mapInstance, "resize");
                        }
                    } catch (_reattachErr) {
                        _mapInstance = null;
                    }
                }
                if (!_mapInstance) {
                _mapHostEl = hostEl;
                _mapInstance = new gmaps.Map(hostEl, {
                    center: { lat: center.lat, lng: center.lon },
                    zoom: targetZoom,
                    mapTypeId: mapTypeId,
                    styles: satCleanStyles,
                    disableDefaultUI: true,
                    tilt: 0,
                    rotateControl: false,
                    gestureHandling: opts.alignMode ? "greedy" : "none",
                    draggable: Boolean(opts.alignMode),
                    scrollwheel: Boolean(opts.alignMode),
                    disableDoubleClickZoom: !opts.alignMode,
                    keyboardShortcuts: false
                });
                _mapInstance.addListener("center_changed", function () {
                    if (_syncingFromSvg || typeof opts.onAlignChange !== "function") return;
                    const c = _mapInstance.getCenter();
                    if (!c) return;
                    opts.onAlignChange({
                        lat: +c.lat().toFixed(6),
                        lon: +c.lng().toFixed(6),
                        zoom: _mapInstance.getZoom()
                    });
                });
                _mapInstance.addListener("zoom_changed", function () {
                    if (_syncingFromSvg || typeof opts.onAlignChange !== "function") return;
                    const c = _mapInstance.getCenter();
                    if (!c) return;
                    opts.onAlignChange({
                        lat: +c.lat().toFixed(6),
                        lon: +c.lng().toFixed(6),
                        zoom: _mapInstance.getZoom()
                    });
                });
                }
            } else {
                _syncingFromSvg = true;
                try {
                    _mapInstance.setOptions({
                        mapTypeId: mapTypeId,
                        styles: satCleanStyles,
                        gestureHandling: opts.alignMode ? "greedy" : "none",
                        draggable: Boolean(opts.alignMode),
                        scrollwheel: Boolean(opts.alignMode),
                        disableDoubleClickZoom: !opts.alignMode
                    });
                    if (!opts.alignMode) {
                        _mapInstance.setCenter({ lat: center.lat, lng: center.lon });
                        if (Math.abs((_mapInstance.getZoom() || 0) - targetZoom) > 0.02) {
                            _mapInstance.setZoom(targetZoom);
                        }
                    }
                } finally {
                    _syncingFromSvg = false;
                }
            }
            return _mapInstance;
        });
    }

    function destroyMap() {
        _mapInstance = null;
        _mapHostEl = null;
    }

    function azimuthToCardinal(deg) {
        const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
        const norm = ((deg % 360) + 360) % 360;
        return dirs[Math.round(norm / 45) % 8];
    }

    function computeSlopeFromSamples(samples) {
        // samples: [{ xEastM, yNorthM, elevM }]
        // Center is index 0, corners are 1..4 (NW, NE, SE, SW)
        if (!Array.isArray(samples) || samples.length < 5) return null;
        const centerElevM = samples[0].elevM;
        const nw = samples[1];
        const ne = samples[2];
        const se = samples[3];
        const sw = samples[4];

        const spanX = Math.max(1, ne.xEastM - nw.xEastM);
        const spanY = Math.max(1, nw.yNorthM - sw.yNorthM);

        // Average east-west and north-south gradients (dz/dx, dz/dy)
        const dzDx = (((ne.elevM - nw.elevM) + (se.elevM - sw.elevM)) / 2) / spanX;
        const dzDy = (((nw.elevM - sw.elevM) + (ne.elevM - se.elevM)) / 2) / spanY;

        const slopeRatio = Math.hypot(dzDx, dzDy);
        const slopePct = +(slopeRatio * 100).toFixed(1);

        // Downhill direction vector is (-dzDx, -dzDy) in (East, North)
        // Compass azimuth: 0° = North, 90° = East, 180° = South, 270° = West
        const downEast = -dzDx;
        const downNorth = -dzDy;
        const rawAz = (Math.atan2(downEast, downNorth) * 180) / Math.PI;
        const drainageAzimuthDeg = Math.round(((rawAz % 360) + 360) % 360);
        const drainageCardinal = azimuthToCardinal(drainageAzimuthDeg);

        let gradeLabel = "Flat";
        if (slopePct >= 10) gradeLabel = "Steep";
        else if (slopePct >= 5) gradeLabel = "Moderate";
        else if (slopePct >= 2) gradeLabel = "Gentle";

        return {
            centerElevationM: +centerElevM.toFixed(1),
            slopePct: slopePct,
            gradeLabel: gradeLabel,
            drainageAzimuthDeg: drainageAzimuthDeg,
            drainageCardinal: drainageCardinal
        };
    }

    function fetchElevationAndSlope(latDeg, lonDeg, spanXM, spanYM) {
        const halfX = Math.max(15, Number(spanXM || 30) / 2);
        const halfY = Math.max(15, Number(spanYM || 30) / 2);

        const pCenter = { lat: latDeg, lon: lonDeg };
        const pNW = offsetLatLonByMeters(latDeg, lonDeg, -halfX, -halfY);
        const pNE = offsetLatLonByMeters(latDeg, lonDeg, halfX, -halfY);
        const pSE = offsetLatLonByMeters(latDeg, lonDeg, halfX, halfY);
        const pSW = offsetLatLonByMeters(latDeg, lonDeg, -halfX, halfY);

        const points = [pCenter, pNW, pNE, pSE, pSW];
        return fetch("/api/maps/elevation", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ points: points })
        })
            .then(function (resp) {
                return resp.json().then(function (data) {
                    if (!resp.ok || !data || !data.ok) {
                        throw new Error((data && data.error) || "Elevation lookup failed.");
                    }
                    return data;
                });
            })
            .then(function (data) {
                const elevs = data.elevations || [];
                const samples = [
                    { xEastM: 0, yNorthM: 0, elevM: elevs[0] },
                    { xEastM: -halfX, yNorthM: halfY, elevM: elevs[1] },
                    { xEastM: halfX, yNorthM: halfY, elevM: elevs[2] },
                    { xEastM: halfX, yNorthM: -halfY, elevM: elevs[3] },
                    { xEastM: -halfX, yNorthM: -halfY, elevM: elevs[4] }
                ];
                const summary = computeSlopeFromSamples(samples);
                return Object.assign({}, summary, {
                    lat: latDeg,
                    lon: lonDeg,
                    provider: data.provider || "open-meteo",
                    cached: Boolean(data.cached)
                });
            });
    }

    global.WCPPGardenMapOverlay = {
        metersPerPixelAt: metersPerPixelAt,
        zoomForCssPxPerM: zoomForCssPxPerM,
        offsetLatLonByMeters: offsetLatLonByMeters,
        fetchMapConfig: fetchMapConfig,
        ensureGoogleMapsLoaded: ensureGoogleMapsLoaded,
        mountOrSyncMap: mountOrSyncMap,
        destroyMap: destroyMap,
        getMapInstance: function () { return _mapInstance; },
        computeSlopeFromSamples: computeSlopeFromSamples,
        fetchElevationAndSlope: fetchElevationAndSlope
    };
})(window);
