# Conversation 1: Batch Site Fixes & Hygiene (Terminal-Only, Low Cost)

> **Recommended Model:** Fast / Low-cost model
> **How to use:** Open a **new conversation** in `/home/willismdr/plantplanner` and paste the prompt below.

---

```text
Follow all token-saving rules in GEMINI.md (do NOT read large JSON/CSV files into context).

TASK (Run 1 — Batch Site Fixes & Hygiene):
1. Run `python3 apply_all_site_fixes.py` in `/home/willismdr/plantplanner` and inspect its stdout/stderr.
2. Verify via quick terminal `grep` / Python one-liners:
   - `robots.txt` allows `/`, `/js/`, `/css/`, `/data/*.json` and does not block linked internal pages.
   - `sitemap.xml` uses canonical `https://www.plantproject.ca` and excludes utility/auth pages.
   - Public visitors default to Curator Mode LOCKED/HIDDEN in `js/admin.js` / `js/site.js`.
   - `this-week.html` and `calendar.html` default to the current month dynamically.
3. Remove any leftover backup files: `rm -f *.bak data/*.bak js/*.bak`.
4. Run `git status` and report a concise summary of changed files and verification results.
```
