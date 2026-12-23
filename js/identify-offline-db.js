/**
 * IndexedDB offline queue & discovery card cache for Insect (and future Plant) Identification.
 * Stores:
 *  - pending_scans: compressed image blobs queued while offline or on network timeout
 *  - cached_results: viewed discovery cards & recent Pro Field Log entries for offline browsing
 */
(function (global) {
  "use strict";

  const DB_NAME = "wcpp_identify_v1";
  const DB_VERSION = 1;
  const STORE_PENDING = "pending_scans";
  const STORE_CACHE = "cached_results";
  const MAX_CACHED_RESULTS = 40;

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in global)) {
        reject(new Error("IndexedDB is not supported in this browser."));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PENDING)) {
          const pending = db.createObjectStore(STORE_PENDING, { keyPath: "id" });
          pending.createIndex("createdAt", "createdAt", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          const cache = db.createObjectStore(STORE_CACHE, { keyPath: "id" });
          cache.createIndex("cachedAt", "cachedAt", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB."));
    });
    return dbPromise;
  }

  function runTx(storeName, mode, fn) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          const req = fn(store);
          if (req && typeof req.onsuccess !== "undefined") {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          } else {
            tx.oncomplete = () => resolve(undefined);
            tx.onerror = () => reject(tx.error);
          }
        })
    );
  }

  async function enqueuePendingScan(entry) {
    const record = {
      id: entry.id || "pending-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
      subjectType: entry.subjectType || "insect",
      blob: entry.blob,
      mimeType: entry.mimeType || "image/webp",
      locationLabel: entry.locationLabel || "",
      status: "pending",
      error: null,
      createdAt: new Date().toISOString(),
    };
    await runTx(STORE_PENDING, "readwrite", (store) => store.put(record));
    return record;
  }

  async function listPendingScans() {
    const items = await runTx(STORE_PENDING, "readonly", (store) => store.getAll());
    return (items || []).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  }

  async function updatePendingScan(id, patch) {
    const existing = await runTx(STORE_PENDING, "readonly", (store) => store.get(id));
    if (!existing) return null;
    const updated = Object.assign({}, existing, patch);
    await runTx(STORE_PENDING, "readwrite", (store) => store.put(updated));
    return updated;
  }

  async function removePendingScan(id) {
    await runTx(STORE_PENDING, "readwrite", (store) => store.delete(id));
  }

  async function cacheResult(entry) {
    const record = {
      id: entry.id || "local-" + Date.now(),
      subjectType: entry.subjectType || "insect",
      photoUrl: entry.photoUrl || null,
      locationLabel: entry.locationLabel || null,
      matchedTaxaUrl: entry.matchedTaxaUrl || null,
      result: entry.result,
      createdAt: entry.createdAt || new Date().toISOString(),
      cachedAt: new Date().toISOString(),
    };
    await runTx(STORE_CACHE, "readwrite", (store) => store.put(record));

    // Trim oldest entries beyond MAX_CACHED_RESULTS
    const all = await listCachedResults();
    if (all.length > MAX_CACHED_RESULTS) {
      const toDrop = all.slice(MAX_CACHED_RESULTS);
      for (const item of toDrop) {
        await runTx(STORE_CACHE, "readwrite", (store) => store.delete(item.id));
      }
    }
    return record;
  }

  async function listCachedResults() {
    const items = await runTx(STORE_CACHE, "readonly", (store) => store.getAll());
    return (items || []).sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
  }

  async function removeCachedResult(id) {
    await runTx(STORE_CACHE, "readwrite", (store) => store.delete(id));
  }

  global.WCPPIdentifyOfflineDB = {
    enqueuePendingScan,
    listPendingScans,
    updatePendingScan,
    removePendingScan,
    cacheResult,
    listCachedResults,
    removeCachedResult,
  };
})(window);
