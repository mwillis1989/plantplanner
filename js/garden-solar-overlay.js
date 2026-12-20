(function (global) {
    "use strict";

    let _vendorPromise = null;
    let _groundOverlay = null;
    let _activeLayerState = null;

    function loadVendorBundle() {
        if (global.WCPPGeoTiff && global.WCPPGeoTiff.fromArrayBuffer) {
            return Promise.resolve(global.WCPPGeoTiff);
        }
        if (_vendorPromise) return _vendorPromise;
        _vendorPromise = new Promise(function (resolve, reject) {
            const script = document.createElement("script");
            script.src = "js/vendor/geotiff-proj4.js?v=1";
            script.async = true;
            script.onload = function () {
                if (global.WCPPGeoTiff && global.WCPPGeoTiff.fromArrayBuffer) {
                    resolve(global.WCPPGeoTiff);
                } else {
                    _vendorPromise = null;
                    reject(new Error("GeoTIFF decoder bundle failed to initialize."));
                }
            };
            script.onerror = function () {
                _vendorPromise = null;
                reject(new Error("Failed to load GeoTIFF decoder bundle."));
            };
            document.head.appendChild(script);
        });
        return _vendorPromise;
    }

    function getProjDefForEpsg(epsgCode) {
        const code = Number(epsgCode);
        if (code === 4326) return "EPSG:4326";
        if (code === 3857) return "EPSG:3857";
        // WGS 84 / UTM North (32601..32660)
        if (code >= 32601 && code <= 32660) {
            const zone = code - 32600;
            return "+proj=utm +zone=" + zone + " +datum=WGS84 +units=m +no_defs";
        }
        // WGS 84 / UTM South (32701..32760)
        if (code >= 32701 && code <= 32760) {
            const zone = code - 32700;
            return "+proj=utm +zone=" + zone + " +south +datum=WGS84 +units=m +no_defs";
        }
        return null;
    }

    function geoBboxToWgs84(bbox, geoKeys, proj4Fn) {
        // bbox: [minX, minY, maxX, maxY]
        const epsg = (geoKeys && (geoKeys.ProjectedCSTypeGeoKey || geoKeys.GeographicTypeGeoKey)) || 4326;
        if (Number(epsg) === 4326 || !proj4Fn) {
            return {
                west: bbox[0],
                south: bbox[1],
                east: bbox[2],
                north: bbox[3]
            };
        }
        const def = getProjDefForEpsg(epsg);
        if (!def) {
            return {
                west: bbox[0],
                south: bbox[1],
                east: bbox[2],
                north: bbox[3]
            };
        }
        const sw = proj4Fn(def, "EPSG:4326", [bbox[0], bbox[1]]);
        const ne = proj4Fn(def, "EPSG:4326", [bbox[2], bbox[3]]);
        return {
            west: Math.min(sw[0], ne[0]),
            south: Math.min(sw[1], ne[1]),
            east: Math.max(sw[0], ne[0]),
            north: Math.max(sw[1], ne[1])
        };
    }

    // Perceptual color ramp: deep indigo/purple (heavy shade) -> blue -> cyan -> yellow -> orange -> red (full sun)
    function fluxToRgba(val) {
        if (!Number.isFinite(val) || val <= -9000 || val < 0) {
            return [0, 0, 0, 0];
        }
        const t = Math.max(0, Math.min(1, (val - 200) / 1300));
        const stops = [
            [0.0, [49, 10, 92]],
            [0.25, [37, 99, 235]],
            [0.5, [14, 165, 233]],
            [0.72, [250, 204, 21]],
            [0.88, [249, 115, 22]],
            [1.0, [220, 38, 38]]
        ];
        for (let i = 0; i < stops.length - 1; i++) {
            const s0 = stops[i];
            const s1 = stops[i + 1];
            if (t >= s0[0] && t <= s1[0]) {
                const f = (t - s0[0]) / Math.max(0.0001, s1[0] - s0[0]);
                return [
                    Math.round(s0[1][0] + (s1[1][0] - s0[1][0]) * f),
                    Math.round(s0[1][1] + (s1[1][1] - s0[1][1]) * f),
                    Math.round(s0[1][2] + (s1[1][2] - s0[1][2]) * f),
                    215
                ];
            }
        }
        return [220, 38, 38, 215];
    }

    function decodeGeoTiffFromProxy(url) {
        return loadVendorBundle().then(function (vendor) {
            return fetch(url, { credentials: "same-origin" })
                .then(function (resp) {
                    if (!resp.ok) {
                        return resp.json().catch(function () { return {}; }).then(function (j) {
                            const err = new Error((j && j.error) || ("GeoTIFF HTTP " + resp.status));
                            err.status = resp.status;
                            err.code = j && j.code;
                            throw err;
                        });
                    }
                    return resp.arrayBuffer();
                })
                .then(function (buf) {
                    return vendor.fromArrayBuffer(buf);
                })
                .then(function (tiff) {
                    return tiff.getImage();
                })
                .then(function (image) {
                    return image.readRasters().then(function (rasters) {
                        const width = image.getWidth();
                        const height = image.getHeight();
                        const bbox = image.getBoundingBox();
                        const geoKeys = image.getGeoKeys ? image.getGeoKeys() : {};
                        const bounds = geoBboxToWgs84(bbox, geoKeys, vendor.proj4);
                        return { width: width, height: height, rasters: rasters, bounds: bounds };
                    });
                });
        });
    }

    function renderAnnualFluxDataUrl(annual) {
        const canvas = document.createElement("canvas");
        canvas.width = annual.width;
        canvas.height = annual.height;
        const ctx = canvas.getContext("2d");
        const imgData = ctx.createImageData(annual.width, annual.height);
        const band = annual.rasters[0];
        const data = imgData.data;
        for (let i = 0; i < band.length; i++) {
            const rgba = fluxToRgba(band[i]);
            const o = i * 4;
            data[o] = rgba[0];
            data[o + 1] = rgba[1];
            data[o + 2] = rgba[2];
            data[o + 3] = rgba[3];
        }
        ctx.putImageData(imgData, 0, 0);
        return canvas.toDataURL("image/png");
    }

    function renderHourlyShadeDataUrl(hourly, dayOfMonth, hour0to23) {
        const canvas = document.createElement("canvas");
        canvas.width = hourly.width;
        canvas.height = hourly.height;
        const ctx = canvas.getContext("2d");
        const imgData = ctx.createImageData(hourly.width, hourly.height);
        const bandIdx = Math.max(0, Math.min(hourly.rasters.length - 1, Math.round(hour0to23)));
        const band = hourly.rasters[bandIdx];
        const bitShift = Math.max(0, Math.min(30, Math.round(dayOfMonth) - 1));
        const data = imgData.data;
        for (let i = 0; i < band.length; i++) {
            const val = band[i];
            const isSunlit = ((val >>> bitShift) & 1) === 1;
            const o = i * 4;
            if (isSunlit) {
                data[o] = 250;
                data[o + 1] = 204;
                data[o + 2] = 21;
                data[o + 3] = 150;
            } else {
                data[o] = 30;
                data[o + 1] = 41;
                data[o + 2] = 59;
                data[o + 3] = 195;
            }
        }
        ctx.putImageData(imgData, 0, 0);
        return canvas.toDataURL("image/png");
    }

    function fetchSolarDataLayers(lat, lon, radiusMeters) {
        const r = Math.max(25, Math.min(100, Number(radiusMeters) || 50));
        const url = "/api/solar/data-layers?lat=" + encodeURIComponent(lat) +
            "&lon=" + encodeURIComponent(lon) +
            "&radiusMeters=" + encodeURIComponent(r);
        return fetch(url, { credentials: "same-origin" })
            .then(function (resp) {
                return resp.json().catch(function () { return {}; }).then(function (data) {
                    if (!resp.ok || !data || !data.ok) {
                        const err = new Error((data && data.error) || ("Solar API HTTP " + resp.status));
                        err.status = resp.status;
                        err.code = data && data.code;
                        throw err;
                    }
                    return data;
                });
            });
    }

    function loadSolarSession(lat, lon, radiusMeters, month1to12) {
        return fetchSolarDataLayers(lat, lon, radiusMeters).then(function (meta) {
            const monthIdx = Math.max(0, Math.min(11, (Number(month1to12) || 6) - 1));
            const annualP = meta.annualFluxUrl ? decodeGeoTiffFromProxy(meta.annualFluxUrl) : Promise.resolve(null);
            const hourlyUrl = Array.isArray(meta.hourlyShadeUrls) ? meta.hourlyShadeUrls[monthIdx] : null;
            const hourlyP = hourlyUrl ? decodeGeoTiffFromProxy(hourlyUrl) : Promise.resolve(null);
            return Promise.all([annualP, hourlyP]).then(function (pair) {
                const hourlyByMonth = {};
                if (pair[1]) hourlyByMonth[monthIdx] = pair[1];
                _activeLayerState = {
                    lat: lat,
                    lon: lon,
                    radiusMeters: meta.radiusMeters || radiusMeters,
                    meta: meta,
                    annual: pair[0],
                    hourlyByMonth: hourlyByMonth
                };
                return _activeLayerState;
            });
        });
    }

    function ensureMonthHourlyLoaded(month1to12) {
        if (!_activeLayerState || !_activeLayerState.meta) return Promise.resolve(null);
        const monthIdx = Math.max(0, Math.min(11, (Number(month1to12) || 6) - 1));
        if (_activeLayerState.hourlyByMonth[monthIdx]) {
            return Promise.resolve(_activeLayerState.hourlyByMonth[monthIdx]);
        }
        const urls = _activeLayerState.meta.hourlyShadeUrls || [];
        const url = urls[monthIdx];
        if (!url) return Promise.resolve(null);
        return decodeGeoTiffFromProxy(url).then(function (decoded) {
            _activeLayerState.hourlyByMonth[monthIdx] = decoded;
            return decoded;
        });
    }

    function syncGroundOverlay(mapInstance, opts) {
        if (!mapInstance || !global.google || !global.google.maps || !_activeLayerState) return;
        const mode = opts.mode === "hourly" ? "hourly" : "annual";
        const opacity = Math.max(0, Math.min(1, Number(opts.opacity != null ? opts.opacity : 0.72)));
        let dataUrl = null;
        let bounds = null;

        if (mode === "annual" && _activeLayerState.annual) {
            dataUrl = renderAnnualFluxDataUrl(_activeLayerState.annual);
            bounds = _activeLayerState.annual.bounds;
        } else if (mode === "hourly") {
            const monthIdx = Math.max(0, Math.min(11, (Number(opts.month) || 6) - 1));
            const hourly = _activeLayerState.hourlyByMonth[monthIdx];
            if (hourly) {
                dataUrl = renderHourlyShadeDataUrl(hourly, Number(opts.day) || 21, Number(opts.hour) || 13);
                bounds = hourly.bounds;
            }
        }
        if (!dataUrl || !bounds) return;

        if (_groundOverlay) {
            _groundOverlay.setMap(null);
            _groundOverlay = null;
        }
        _groundOverlay = new global.google.maps.GroundOverlay(dataUrl, bounds, {
            opacity: opacity,
            clickable: false
        });
        _groundOverlay.setMap(mapInstance);
    }

    function clearGroundOverlay() {
        if (_groundOverlay) {
            _groundOverlay.setMap(null);
            _groundOverlay = null;
        }
    }

    function inspectPoint(lat, lon, month1to12, dayOfMonth) {
        if (!_activeLayerState) return null;
        const annual = _activeLayerState.annual;
        const monthIdx = Math.max(0, Math.min(11, (Number(month1to12) || 6) - 1));
        const hourly = _activeLayerState.hourlyByMonth[monthIdx];
        const ref = annual || hourly;
        if (!ref || !ref.bounds) return null;

        const b = ref.bounds;
        if (lat < b.south || lat > b.north || lon < b.west || lon > b.east) return null;

        const u = (lon - b.west) / Math.max(1e-9, b.east - b.west);
        const v = (b.north - lat) / Math.max(1e-9, b.north - b.south);

        let annualFluxKwh = null;
        if (annual) {
            const px = Math.max(0, Math.min(annual.width - 1, Math.floor(u * annual.width)));
            const py = Math.max(0, Math.min(annual.height - 1, Math.floor(v * annual.height)));
            const raw = annual.rasters[0][py * annual.width + px];
            if (Number.isFinite(raw) && raw > -9000) {
                annualFluxKwh = Math.round(raw);
            }
        }

        let dailySunHours = null;
        if (hourly && hourly.rasters.length >= 24) {
            const px = Math.max(0, Math.min(hourly.width - 1, Math.floor(u * hourly.width)));
            const py = Math.max(0, Math.min(hourly.height - 1, Math.floor(v * hourly.height)));
            const idx = py * hourly.width + px;
            const bitShift = Math.max(0, Math.min(30, Math.round(dayOfMonth || 21) - 1));
            let hrs = 0;
            for (let h = 0; h < 24; h++) {
                if (((hourly.rasters[h][idx] >>> bitShift) & 1) === 1) hrs++;
            }
            dailySunHours = hrs;
        }

        let category = "Part Sun / Shade";
        if (dailySunHours !== null) {
            if (dailySunHours >= 6) category = "Full Sun (6+ hrs)";
            else if (dailySunHours >= 3) category = "Part Sun / Shade (3\u20136 hrs)";
            else category = "Full Shade (<3 hrs)";
        } else if (annualFluxKwh !== null) {
            if (annualFluxKwh >= 1000) category = "Full Sun";
            else if (annualFluxKwh >= 600) category = "Part Sun / Shade";
            else category = "Full Shade";
        }

        return {
            lat: lat,
            lon: lon,
            annualFluxKwh: annualFluxKwh,
            dailySunHours: dailySunHours,
            category: category
        };
    }

    global.WCPPGardenSolarOverlay = {
        loadSolarSession: loadSolarSession,
        ensureMonthHourlyLoaded: ensureMonthHourlyLoaded,
        syncGroundOverlay: syncGroundOverlay,
        clearGroundOverlay: clearGroundOverlay,
        inspectPoint: inspectPoint,
        getActiveState: function () { return _activeLayerState; }
    };
})(window);
