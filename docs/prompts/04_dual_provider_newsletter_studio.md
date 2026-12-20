# Conversation 4: Dual-Provider Newsletter Composer Studio & Live Browser QA

> **Recommended Model:** Standard coding model
> **How to use:** Open a **new conversation** in `/home/willismdr/plantplanner` and paste the prompt below.

---

```text
Follow all token-saving and brand palette rules in GEMINI.md (use `grep -n` first; read only 30–60 line windows; operate the browser yourself for QA).

TASK (Run 4 — Dual-Provider Newsletter Composer Studio on `/admin/users`):
1. Add recipient selection to the `/admin/users` table:
   - Checkbox column to the left of `USER` + header master checkbox (`Select All / Deselect All` currently visible rows).
   - Quick-select pill buttons above the table: `Select All Opted-In`, `Select Pro/Paid`, `Select Free Tier`, `Deselect All`, plus a live badge showing `X recipients selected`.
2. Build the **Newsletter Composer Studio** card on `/admin/users`:
   - Header fields: `Subject Line`, `Preheader / Preview Text`, `Reply-To` (default `willismdr@gmail.com`), `Delivery Provider` selector (`Auto: Resend -> Gmail Relay Fallback` | `Resend API (@plantproject.ca)` | `Google Apps Script Gmail Relay (willismdr@gmail.com)`), plus a collapsible `Delivery Config` bar to save/override `Google Apps Script Relay URL` in `localStorage` / backend settings.
   - Template Preset Loader: *"This Week in the Surrey Garden"*, *"New Live Plants & Seasonal Pre-Orders"*, *"Royal Heights Seed & Book Library Update"*.
   - Rich Text Formatting Toolbar & Editor: Bold, Italic, Underline, H2, H3, Bullet List, Numbered List, Insert Link, Insert Callout / Plant Spotlight Card, Personalization token buttons (`{{first_name}}`, `{{name}}`), and a `Visual Editor <-> HTML Source` toggle.
   - Actions: `Preview Branded Email`, `Send Test to Myself (willismdr@gmail.com)`, and `Send Newsletter to Selected Users (X)` wired to `POST /api/admin/newsletter/send` with confirmation dialog and per-recipient status log.
3. Implement backend `POST /api/admin/newsletter/send`:
   - Wraps HTML in the West Coast Plant Project branded email template (forest green `#1b4332` header, footer links, per-recipient 1-click unsubscribe link) and personalizes `{{first_name}}` / `{{name}}`.
   - Primary (`resend` or `auto` when `env.RESEND_API_KEY` is set): sends via `https://api.resend.com/emails` (or `/emails/batch`) from `West Coast Plant Project <newsletter@plantproject.ca>` with `reply_to: "willismdr@gmail.com"`.
   - Fallback / Direct (`gmail_relay` or automatic fallback on Resend error/missing key): posts `{ action: "send_newsletter", secret: env.RELAY_SECRET, subject, preheader, html, replyTo, recipients }` to `env.GMAIL_RELAY_WEBHOOK_URL` (or admin-supplied `relayUrl`).
4. Verify:
   - Run typecheck/build.
   - Operate the browser subagent to open `/admin/users`, test quick-select pills, load a preset template, open `Preview Branded Email`, and confirm zero console errors.
```
