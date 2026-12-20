---
trigger: model_decision
description: Modern web platform standards, browser support policy, SRI security, IME safety, LCP/image loading, ARIA semantics, and modern JS APIs for plantproject.ca HTML/CSS/JS edits.
---

# Modern Web Standards (`plantproject.ca`)

## Browser Support Policy
- **Baseline Widely Available** features are safe to use without fallbacks.
- **Newly Available** features are allowed when progressively enhanced or paired with lightweight fallbacks (no heavy polyfills).

## Security & Subresources
- Every versioned third-party CDN `<script>` or `<link rel="stylesheet">` (e.g., `cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `unpkg.com`) MUST include `integrity="sha384-..."`, `crossorigin="anonymous"`, and `referrerpolicy="no-referrer"`.

## Input, Accessibility & Semantics
- **IME-Safe `Enter` Handling**: Every `keydown` listener that intercepts `Enter` on an `<input>` or `<textarea>` MUST guard with `if (e.isComposing || e.keyCode === 229) return;`.
- **Link vs. Toggle ARIA**: Never put `aria-pressed` on `<a href>` navigation links (use `aria-current="page"` for active links, and reserve `aria-pressed` for `<button>` toggles).
- **Accessible Controls & Drawers**: Every `<input>` (including numeric steppers) must have an explicit `<label for>` or `aria-label`. Modal drawers (`#mobile-drawer`) must carry `role="dialog" aria-modal="true"`.

## Image & LCP Hygiene
- Above-the-fold hero images (including mobile heroes like `.hero-mobile-crew-img`) MUST NOT use `loading="lazy"` or `fetchpriority="low"` — use `fetchpriority="high" decoding="async"`.
- Below-the-fold images (including footer mascots like `/assets/mascots/footer_crew_strip.svg`) MUST use `loading="lazy" decoding="async"` and explicit `width` and `height` attributes to prevent CLS.

## Modern JavaScript & Color-Scheme
- Prefer `el.replaceChildren()` over `el.innerHTML = ""` when clearing DOM nodes.
- Prefer `structuredClone(obj)` over `JSON.parse(JSON.stringify(obj))` for plain-data deep clones.
- Prefer `AbortSignal.timeout(ms)` over manual `AbortController` + `setTimeout` scaffolding, and `Object.groupBy()` / `toSorted()` / `toReversed()` over manual loops or mutating copies.
- Keep `document.documentElement.style.colorScheme` and `<meta name="color-scheme">` synced whenever light/dark mode changes, and declare `color-scheme: light dark;` on stylesheets with `@media (prefers-color-scheme: dark)`.

## Running `modern-web-guidance` Locally
- `modern-web-guidance` requires **Node >= 22** (workspace default is Node 20). Run it via:
  `export NVM_DIR="$HOME/.config/nvm" && [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && nvm use 22 && npx -y modern-web-guidance@latest ...`
