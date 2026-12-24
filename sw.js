/* =========================================================================
   West Coast Plant Project (plantproject.ca) — High-Speed Offline Service Worker
   - Bypasses HTML document navigations (network-only) so Worker-injected
     session state & redirects never break or serve stale HTML
   - Preserves ?v= versioned cache keys so deploys never collide with stale versions
   - Network-First (no-cache) with offline fallback for site.js & Bed Designer assets
   - Instant (<2ms) Stale-While-Revalidate for HTML partials, site.css & data JSONs
   - Zero DOM/iframe rewriting — 100% of sidebar widgets & data remain untouched
   ========================================================================= */
const CACHE_NAME = "wcpp-cache-v20261223f";
const PRECACHE_URLS = [
    "./offline.html",
    "./header.html",
    "./sidebar.html",
    "./footer.html",
    "./css/site.css?v=20261220i",
    "./js/site.js",
    "./js/wcpp-entities.js",
    "./js/admin.js",
    "./manifest.json",
    "./favicon.ico",
    "./icon.svg"
];

const SHELL_PATH_RE = /\/(header\.html|sidebar\.html|footer\.html|css\/site\.css|js\/site\.js|js\/wcpp-entities\.js|js\/insect-id\.js|js\/identify-[a-z-]+\.js|js\/my-plants\.js|js\/admin\.js|manifest\.json|favicon\.ico|icon\.svg)$/i;
const NETWORK_FIRST_RE = /\/(plants\.html|data\/plants_search_index\.json|data\/site_stats\.json|css\/site\.css|css\/greenhouse-designer\.css|js\/site\.js|js\/wcpp-entities\.js|js\/insect-id\.js|js\/identify-[a-z-]+\.js|js\/my-plants\.js|js\/wcpp-auth\.js|js\/wcpp-cloud-sync\.js|js\/wcpp-play-billing\.js|js\/extra-plants\.js|js\/flora-explorer\.js|js\/taxa-explorer\.js|js\/native-hub\.js|js\/greenhouse-data\.js|js\/greenhouse-designer\.js|plant-planner-search\.js|plant-planner\.css|css\/bed-simulator\.css|js\/bed-simulator-core\.js|js\/bed-simulator-ui\.js|js\/bed-simulator-studio-modals\.js|js\/bed-simulator-v6\.js)$/i;
const DATA_JSON_RE = /\/data\/(bios_base|bed_simulator_crops|calendar_base|garden_crops|plants_bc_native)\.json$/i;

function canonicalCacheRequest(url, req) {
    if (url.searchParams.has("v")) {
        return new Request(url.origin + url.pathname + url.search, { method: "GET" });
    }
    if (SHELL_PATH_RE.test(url.pathname) || DATA_JSON_RE.test(url.pathname) || /\.json$/i.test(url.pathname) || /\/plants\.html$/i.test(url.pathname)) {
        return new Request(url.origin + url.pathname, { method: "GET" });
    }
    return req;
}

function shouldCacheResponse(url, res) {
    if (!res || !res.ok || res.status !== 200) return false;
    const cacheControl = res.headers.get("Cache-Control") || "";
    if (/no-store/i.test(cacheControl)) return false;
    if (res.headers.has("Set-Cookie")) return false;
    // Skip caching >8MB master/search-index JSONs and lazy extended-catalog shards in SW CacheStorage
    if (/plants_(master|search_index)\.json/i.test(url.pathname)) return false;
    if (/\/data\/extra\//i.test(url.pathname)) return false;
    return true;
}

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            Promise.allSettled(
                PRECACHE_URLS.map(async (rawUrl) => {
                    const resolved = new URL(rawUrl, self.location.origin + "/");
                    const res = await fetch(resolved.href, { cache: "no-cache" });
                    if (shouldCacheResponse(resolved, res)) {
                        const keyReq = canonicalCacheRequest(resolved, new Request(resolved.href));
                        await cache.put(keyReq, res);
                    }
                })
            )
        ).catch(() => {})
    );
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (/^\/(api|auth|login|signup|register|profile|dashboard|settings|pricing|admin|unsubscribe|my-plants|sighting|\.well-known)(\/|$)/i.test(url.pathname)) return;
    if (/\/(sitemap\.xml|robots\.txt)$/i.test(url.pathname)) return;

    // Network-only for HTML document navigations (never cache SSR HTML), with branded offline fallback
    if (req.mode === "navigate") {
        event.respondWith(
            fetch(req).catch(() =>
                caches.match(new Request(self.location.origin + "/offline.html")).then(
                    (hit) => hit || Response.error()
                )
            )
        );
        return;
    }

    const forceFresh = req.cache === "reload" || req.cache === "no-store" || url.searchParams.has("bust");
    const isNetworkFirst = NETWORK_FIRST_RE.test(url.pathname);
    const cacheKey = canonicalCacheRequest(url, req);

    // Network-First (with offline cache fallback) for site.js, Bed Designer bundle & explicit reloads
    if (forceFresh || isNetworkFirst) {
        event.respondWith(
            fetch(req, { cache: "no-cache" })
                .then((res) => {
                    if (shouldCacheResponse(url, res)) {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((c) => c.put(cacheKey, copy)).catch(() => {});
                    }
                    return res;
                })
                .catch(() => caches.match(cacheKey).then((hit) => hit || Response.error()))
        );
        return;
    }

    // Fast Stale-While-Revalidate for HTML partials, site.css, data JSONs & icons
    event.respondWith(
        caches.open(CACHE_NAME).then((cache) =>
            cache.match(cacheKey).then((cached) => {
                const networkFetch = fetch(req, { cache: "no-cache" })
                    .then((res) => {
                        if (shouldCacheResponse(url, res)) {
                            cache.put(cacheKey, res.clone()).catch(() => {});
                        }
                        return res;
                    })
                    .catch(() => {
                        if (cached) return cached;
                        return Response.error();
                    });

                return cached || networkFetch;
            })
        )
    );
});
