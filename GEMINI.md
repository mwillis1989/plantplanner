# West Coast Plant Project (`plantproject.ca`) — Repo Notes

Global rules live in `~/.gemini/GEMINI.md`. Repo-specific details:

- **Deploy & Build**: Always use `npm run deploy` (`npm run stats && npm run sitemap && wrangler deploy`). Check Worker changes with `npm run typecheck` and `npm test`.
- **Search Console & `robots.txt` Hygiene**: Keep `/`, `/js/`, `/css/`, and `/data/*.json` crawlable in `robots.txt`. Keep utility/auth pages (`admin.html`, `/admin/*`, `/dashboard/*`, `header.html`, `footer.html`, `sidebar.html`) out of search results with `<meta name="robots" content="noindex, nofollow">`, `rel="nofollow"` on `/admin.html` links, and exclude them from `sitemap.xml`.
- **Headless Chromium CDP in Node**: Pass `node --experimental-websocket` (or use `ws` / Python) when running local CDP QA scripts.
- **Content Locks**: `#wcpp-admin-lockbar` (`worker/src/lib/locks.ts` / `js/wcpp-locks.js`) must only render when `window.__WCPP_LOCKS__.isAdmin === true`.
- **Dynamic Dates**: `this-week.html` and `calendar.html` must default to the current month dynamically.
