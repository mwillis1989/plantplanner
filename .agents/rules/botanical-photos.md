---
trigger: model_decision
description: Guardrails for botanical photo resolution, cultivar/subspecies lookups, and lazy-loaded plant card thumbnails on plantproject.ca.
---

# Botanical Photo Resolution (plantproject.ca)

- **Use the Shared Resolver**: Always route plant photo lookups through `window.resolveSharedPlantPhoto(sciName, commonName, explicitUrl, fallbackSvg)` in `js/site.js`. Never write standalone Wikipedia/iNaturalist fetchers that slice scientific names to 2 words (`split(/\s+/).slice(0, 2)`) or strip quoted cultivar names (`'...'`) / infraspecific ranks (`ssp.`, `subsp.`, `var.`, `f.`).
- **Full Taxonomic Cache Keys**: Cache resolved photos by full taxonomic identity (`Genus species [subsp./var./f.] ['Cultivar']`), never by the 2-word base species alone.
- **Tiered Lookup & Clear Fallback Badges**: Check explicit dataset/curator URLs first, then cultivar/subspecies-specific Wikipedia, Wikimedia Commons (requiring genus + cultivar/epithet tokens in filenames), and iNaturalist (verifying infraspecific rank/epithet). When falling back to the parent species photo, always badge it clearly as `Base Species · <Source>` (`isBaseFallback: true`).
- **Modal & List Card Hydration**: Read the full scientific name text from `#modalLatinAuth` (not just the first `<em>` tag), and use `IntersectionObserver` (`rootMargin: '200px 0px'`) to lazy-load real photos over SVG placeholders on list cards.
