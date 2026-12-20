# plantproject.ca — Hero, Mascot & Mobile Masthead Standards

## Mascot Artwork & Motion Hygiene
- **Zero Wiggle / Idle Animations**: Never apply `.pnw-mascot-boil`, wiggle, bounce, or idle animations to mascot SVGs (`animation: none !important;`).
- **No Frosted-Glass Boxes**: Never wrap mascot illustrations in frosted-glass vignette cards, borders, or captions — place them directly on the surface so they integrate naturally.
- **Preserve Character Identity & SVG Scaling**: Never swap one mascot character for another or alter facial features/limbs without asking. Ensure all VTracer SVGs in `assets/mascots/` include an explicit `viewBox="0 0 <w> <h>"` so they scale crisply without clipping, and match dark-background SVGs (`hero_fern_frog.svg`) to dark surfaces rather than auto-recoloring them onto light backgrounds.

## Homepage Hero & Footer Layout (Desktop vs. Mobile)
- **Desktop (`> 820px`)**: Keep the dark forest-green `.hero-card.hero-card-v2` with `hero_fern_frog.svg` standing on the **left** above the metrics bar, and keep `footer_crew_strip.svg` inside `.footer-brand` beneath the Surrey badge and Back to Top button.
- **Mobile (`≤ 820px`)**:
  - Use the full-bleed **Airy PNW Field-Guide Masthead** (`#e7f2ea → #f4f7f4` in light mode; `#102419 → #0a130e` in dark mode), pulled flush under the `58px` navbar (`margin-top: -28px`) with `min-height: calc(100svh - 58px)` so the Quick Quiz stays below the fold.
  - Keep the title balanced **2-and-2** (`West Coast` / `Plant Project`), the subtitle on **2 dynamic lines** (`clamp()`), and the CTA grid strictly **2×2** (`Flora Explorer`, `Shop Plants`, `Bed Designer`, `Greenhouse` — never a 3rd row).
  - Vertically mid-center the text, 2×2 buttons, and live inline stats between the navbar and the bottom `footer_crew_strip.svg` horizon (`margin: auto auto 8px !important` on `.hero-eyebrow` and `margin: 0 auto auto !important` on `.hero-mobile-meta` — verify no later CSS shorthand overrides `margin-top: auto`).
  - Omit `footer_crew_strip.svg` from the mobile footer (`< 900px`) since it serves as the mobile hero horizon.

## Visual Previews & Cloudflare-Direct Workflow
- **Preview Concepts Before Editing**: For significant visual/layout redesigns, render real Chromium side-by-side concept previews for user selection before modifying production HTML/CSS.
- **Cloudflare-Direct (No GitHub)**: The user deploys directly to Cloudflare Workers (`npm run deploy`) rather than GitHub. Never assume `origin/main` reflects live production; check live `sw.js` or `npx wrangler deployments list` if local assets appear out of sync with live.

- **WebP siblings & LCP Hero Delivery**: Large VTracer SVGs (>50 KB) in `assets/mascots/` and local JPG/PNG >200 KB in `assets/blog/` must ship a `.webp` sibling (2× render, q≈80–90) wrapped in `<picture>` with the original as fallback (`og-image` stays PNG). For above-the-fold LCP hero mascots:
  - Add `<link rel="preload" as="image" href="..." fetchpriority="high">` (with matching `media="..."` when desktop and mobile show different hero art) and set `loading="eager" fetchpriority="high" decoding="sync"` on the `<img>`.
  - When desktop and mobile render different hero art, gate each `<picture>` with `<source media="(min-width: 641px)" ...>` / `<source media="(max-width: 640px)" ...>` and a `data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7` fallback so neither viewport downloads the other's hidden `0×0` image.
  - On Crostini (where `cwebp`/`rsvg-convert`/`magick` are absent), rasterize VTracer SVGs to 2× WebP via `/usr/bin/chromium --headless=new` + `<canvas>.toDataURL('image/webp', 0.9)` over CDP (`node --experimental-websocket`).
