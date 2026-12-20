---
trigger: model_decision
description: Botanical photo resolution and Wikimedia/iNaturalist fallback rules for plant cards and profiles.
---

# Site-Wide Plant, Cultivar & Subspecies Photo Resolution

- **Single Shared Resolver (`window.resolveSharedPlantPhoto`)**: Every surface that displays plant photos — Plant Shop (`orders.html`), Plant Planner list cards & modals (`plant-planner.html`, `plant-planner-search.js`), Flora Explorer (`plants.html`, `js/flora-explorer.js`), Garden Bed Designer & Simulator (`garden.html`, `js/bed-simulator-ui.js`), Entity Popups (`js/wcpp-entities.js`), and Sidebar (`sidebar.html`) — must delegate to `window.resolveSharedPlantPhoto` in `js/site.js`. Never add duplicate or ad-hoc Wikipedia/iNaturalist/Commons photo fetchers elsewhere.
- **Preserve Full Taxonomic Identity (No 2-Word Slicing)**: Never strip cultivar epithets (`'Cape Blanco'`, `'Red Raver'`) or infraspecific ranks (`ssp.`, `subsp.`, `var.`, `f.`) before lookup or caching. Always key the photo cache (`wcpp_photo_cache_v2`+) by the full normalized taxon (`baseLatin` + infraspecific epithet + cultivar), not the 2-word binomial alone.
- **Tiered Lookup Order**: Resolve photos in strict order: (1) explicit dataset/curator `Image_URL` / `Photo_URL`, (2) cultivar-specific Wikipedia summary & Wikimedia Commons file search, (3) subspecies/variety-specific Wikipedia, iNaturalist (verifying infraspecific rank/epithet match), & Wikimedia Commons, (4) base species fallback, (5) Botanical/Herbarium SVG card.
- **Transparent Base-Species Fallback Badge**: Whenever a cultivar or subspecies has no dedicated photo and falls back to the parent species photo, always surface a clear badge (`Base Species · Wikimedia Commons` or `Base Species · iNaturalist`) so visitors never mistake a parent-species photo for the specific cultivar/subspecies.
- **Lazy-Loaded List Card Photos**: On list/catalog views (`plant-planner.html`, `orders.html`), keep the Botanical/Herbarium SVG as the instant zero-CLS placeholder and lazily swap in the resolved photo via `IntersectionObserver`.
