# plantproject.ca — Data & UI Conventions

## Token-Efficient Workflow
- Always read `~/plantproject_handoff.md` first for repo layout, test server (`python3 -m http.server 8765 --bind 127.0.0.1`), and Python/Playwright path (`~/env/bin/python`).
- Prefer targeted edits over full-file rewrites, and verify each chunk with a quick Playwright check before moving on.

## Native Status Enum (`data/garden_crops.json`)
- Allowed values for `Native Status`: `Native`, `Non-Native`, `Naturalized`, `Cultivar/Hybrid` (or empty).
- Rendered via `window.WCPPExtra.renderOriginPills(...)` and editable via dropdown in Curator Mode & Data Studio.

## Pests, Natural Predators & Pollinators Markup
- Format entries with both scientific and common names as: `Latin Name **(Common Name)**`
- The UI renders this as a single clickable search token: *Latin Name* (Common Name), searchable by either name.
