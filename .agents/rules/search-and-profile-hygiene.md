---
trigger: model_decision
description: Plant search index, filter pill, and profile URL hygiene rules for plants.html and scripts/generate-site-stats.mjs.
---

# Search Normalization & Dynamic Profile Hygiene

- **Quote & Hybrid-Sign Search Normalization**: Every client-side and Worker plant search (`/api/plants/search`, `js/flora-explorer.js`, `js/bed-simulator-ui.js`, `js/wcpp-layout-grid.js`, `js/native-hub.js`, etc.) MUST normalize both the indexed haystack and incoming query with:
  ```js
  String(s || '').toLowerCase().replace(/×/g, 'x').replace(/['‘’‚‛"“”„‟`´]/g, '').replace(/\s+/g, ' ').trim()
  ```
  so cultivar names with straight/curly quotes (`'Cerise Queen'` vs `‘Cerise Queen’`) and hybrid signs (`×` vs `x`) always match.
- **Sync `document.title` on Dynamic Views**: Any SPA or query-param detail view (`plants.html?plant=...`, Next/Prev navigation, close-to-directory) MUST update `document.title` on open, render, and close so the browser tab never shows a stale plant or page title.
- **Label Auto-Fetched Fallbacks & Reserve Loading Height**: When falling back to Wikipedia summaries on cultivars lacking `Summary_Public`, render a subtle `(via Wikipedia)` attribution and reserve `min-height: 55vh` on profile loading states so Next/Prev transitions do not collapse page height.
- **Curator Botanical Photo Cycler**: Keep the curator-only `Next Photo` / `Save Photo` controls on plant profiles wired to real **Wikimedia Commons** + **iNaturalist** photos and `WCPPAdmin.savePatchBatch(..., { Image_URL })` (never AI images).
