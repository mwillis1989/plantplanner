/* =========================================================================
   WCPP Admin App (admin.plantproject.ca) — Zero-Cache Security Service Worker
   - Dedicated exclusively to admin.plantproject.ca
   - Never caches HTML, API responses, cookies, inventory, or user records
   - Satisfies PWA installability while enforcing live network-only responses
   ========================================================================= */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.mode !== "navigate") return;

  event.respondWith(
    fetch(req).catch(
      () =>
        new Response(
          '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — WCPP Admin App</title><style>body{font-family:system-ui,sans-serif;background:#f6f8f5;color:#1f2937;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:1.5rem}.box{background:#fff;border:1px solid #d1d5db;border-radius:16px;padding:1.5rem 2rem;max-width:420px;text-align:center}h1{margin:0 0 .5rem;font-size:1.3rem;color:#14532d}p{margin:0 0 1rem;color:#4b5563;font-size:.92rem}button{background:#14532d;color:#fff;border:0;padding:.6rem 1.2rem;border-radius:10px;font-weight:700;cursor:pointer}</style></head><body><div class="box"><h1>WCPP Admin App Offline</h1><p>Admin operations require a live connection to plantproject.ca.</p><button onclick="location.reload()">Retry</button></div></body></html>',
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
