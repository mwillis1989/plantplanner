---
trigger: model_decision
description: Flora Explorer profile tags, bloom/growing calendar, and Quick Specs layout rules for plants.html and js/flora-explorer.js.
---

# Flora Profile Tag Editing & Seasonal Bloom Calendar (`plants.html`, `js/flora-explorer.js`, `js/admin.js`)

- **Universal Prose + Tag Separation (`openCellEditor` & `renderFieldList`)**: When Quick Add Tag appends either a categorized (`Category: Tag`) or uncategorized (`Tag`) item to a prose field, separate the prose from the trailing tag block with ` — ` (never bare `; ` on prose, and never ` · ` as a morphology delimiter). In `renderFieldList`, split patched values on ` — ` so prose renders above and both `Key: Value` capsules and loose tags render as clickable `.fe-token-pill` buttons below.
- **Morphology Key Safety & Mobile Wrapping (`buildMorphologyHtml`, `plants.html`)**: Never treat a long or punctuated string before `:` as a `.fe-morph-key` — require concise keys (`<= 32` chars, no `.!?()`) and push non-matching segments to prose or loose pills. Keep `.fe-morph-key` set to `white-space: normal; overflow-wrap: anywhere;` so custom categories never cause horizontal overflow on mobile.
- **No Duplicate Metric Prefixes**: Strip any leading `pH\s*:?\s*` from `pH_Range` before prepending `'pH '` in `renderSoilSpec`.
- **Corner-to-Corner Multi-Colour Seasonal Bloom Calendar**: Render active bloom months with a diagonal `135deg` split (foliage tint in the upper-left half + soft botanical flower colour(s) in the lower-right half, multi-striped when 2–3 flower colours exist), tint non-bloom growing months by foliage persistence (all 12 months for evergreen, `Apr`–`Oct` for deciduous), preserve dark readable month text, and include the compact **Foliage / Bloom** legend below `.fe-bloom-strip`.
