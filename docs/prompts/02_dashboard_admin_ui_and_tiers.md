# Conversation 2: Dashboard/Admin Navbar, Brand Palette & User Tier Upgrader

> **Recommended Model:** Standard coding model
> **How to use:** Open a **new conversation** in `/home/willismdr/plantplanner` and paste the prompt below.

---

```text
Follow all token-saving and brand palette rules in GEMINI.md (use `grep -n` first; read only 30–60 line windows; never read large JSON files).

TASK (Run 2 — Dashboard/Admin UI & User Subscription Upgrader):
1. Locate the authenticated shell / top navbar template rendering `/dashboard/plants` and `/admin/users` via:
   `grep -rn "My Saved Plants\|Users & Newsletter\|Export Newsletter Subscribers CSV" .`
2. Upgrade the shared top navbar (`/dashboard/*` and `/admin/*`):
   - Ensure the `West Coast Plant Project` logo link points explicitly to `href="/"`.
   - Populate the empty center with responsive links: `Home` (`/`), `Native Explorer` (`/plant-planner.html`), `4-Plant Matrix` (`/nativeplants.html`), `Garden Bed Planner` (`/garden.html`), `Planting Calendar` (`/calendar.html`), `Live Orders` (`/orders.html`), `Articles` (`/articles.html`), plus a quick switcher pill between `My Dashboard` (`/dashboard/plants`) and `Admin Console` (`/admin/users`, visible when `user.role === 'admin'`).
   - Replace the royal blue user avatar (`MW` inside the `Mike` dropdown pill) with deep forest green (`background: #1b4332; color: #ecfdf5; border: 1px solid #2d6a4f;`).
   - Replace the blue `ADMIN` pill badge in `/admin/users` with warm botanical amber (`background: #fef3c7; color: #92400e; border: 1px solid #f59e0b;`).
3. Add Admin User Subscription, Role & Status Upgrader on `/admin/users`:
   - Add a `PLAN` column (`Free`, `Pro / Supporter`, `Lifetime`) alongside `ROLE`, `STATUS`, and `NEWSLETTER`.
   - Replace static `"Current admin"` text / read-only badges with interactive inline controls (or a `"Manage"` drawer/modal) enabled for ALL rows—including the logged-in admin row so the admin can upgrade/test their own tier (while locking self-demotion below `admin`):
     * Plan: `free` (25 saved plants) | `pro` (Unlimited) | `lifetime` (Unlimited + Curator perks)
     * Role: `user` | `curator` | `admin`
     * Status: `active` | `suspended`
     * Newsletter: `Opted In` (`true`) | `Unsubscribed` (`false`)
   - Wire Save to `PATCH /api/admin/users/:id` (or `POST /api/admin/users/update`) to persist in D1/database.
   - Update `/dashboard/plants` so `pro`, `lifetime`, `curator`, and `admin` tiers display `Unlimited saved` instead of `1 / 25 saved (Free)`.
4. Verify with typecheck/build and a quick browser subagent check of `/dashboard/plants` and `/admin/users` (operate the browser yourself—do not ask me to click). Report files changed and verification output.
```
