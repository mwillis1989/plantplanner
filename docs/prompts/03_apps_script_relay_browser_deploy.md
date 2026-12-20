# Conversation 3: Deploy Google Apps Script Relay (Agent-Operated Browser + Wrangler Secret)

> **Recommended Model:** Fast / Low-cost model (browser subagent runs on Flash)
> **How to use:** Open a **new conversation** in `/home/willismdr/plantplanner` and paste the prompt below.

---

```text
Operate the browser yourself (do NOT ask me to manually click through Google Apps Script; only pause if Google login/2FA is required).

TASK (Run 3 — Deploy Unified Google Apps Script Relay & Wire Cloudflare Secret):
1. Generate a secure random `RELAY_SECRET` string (e.g., 32 hex chars) and update `const RELAY_SECRET = '...';` in `/home/willismdr/plantplanner/scripts/google_apps_script_relay.js`.
2. Using the browser subagent:
   - Open the Google Sheet: `https://docs.google.com/spreadsheets/d/12S16fvsWjiFUpMcNTCKxtb3L1iVf_pIdgHeBHiZn-4g/edit`
   - Go to `Extensions -> Apps Script`.
   - Replace `Code.gs` with the full contents of `/home/willismdr/plantplanner/scripts/google_apps_script_relay.js` and save.
   - Click `Deploy -> New deployment -> Web app` (`Execute as: Me (willismdr@gmail.com)`, `Who has access: Anyone`) and authorize if needed.
   - Copy the deployed Web App URL (`https://script.google.com/macros/s/.../exec`).
3. In the terminal:
   - Verify the deployed URL with `curl -s "<WEB_APP_URL>?action=health"` (confirm `ok: true` and `remainingDailyQuota`).
   - Set `GMAIL_RELAY_WEBHOOK_URL` and `RELAY_SECRET` in Cloudflare Workers/Pages via `npx wrangler secret put` (and add them to local `.dev.vars` without committing `.dev.vars`).
4. Report the health-check JSON and confirm the secrets are configured.
```
