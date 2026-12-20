---
trigger: model_decision
description: Interactive studio and simulator UI standards for garden.html and greenhouse.html (mode docks, position locking, dynamic datasets, modal tool auto-reset, explainable live gauges).
---

# Interactive Studio & Simulator Standards (`garden.html`, `greenhouse.html`)

- **Zero-Fluff, Button-First UI**: Minimize explanatory paragraphs in interactive tools. Favor compact Mode Docks, tactile `- / +` steppers, segmented pill toggles, and live status gauges.
- **Context-Only Subtoolbars (Mobile Hygiene)**: Never stack multiple mode toolbars above a canvas simultaneously. Show only the active Mode Dock's subtoolbar, and hide desktop keyboard shortcut hints on `@media (max-width: 768px), (pointer: coarse)`.
- **Position Locking on Interactive Maps**: Always provide a global **Lock** toggle (`aria-pressed`) plus per-item lock support so tapping/clicking selects items for inspection or simulation without accidentally dragging them on touch screens.
- **Dynamic Dataset Integration**: Populate crop, pest, and biocontrol selectors dynamically from live site datasets (`/data/garden_crops.json`, `/data/bios_base.json`) with core BC fallbacks — never hardcode small static lists when a live dataset exists.
- **Low-Token Modular Execution**: For large multi-feature upgrades, break work into small, self-contained numbered prompts that each run `node --check` and `npm run deploy`.
- **Modal Tool Auto-Reset**: Any canvas paint/drop/placement tool (e.g., `+ Drop Pest`, `+ Release Bio`) must display a visible active-tool banner with a `Done (Esc)` button and automatically reset on mode switch, `Escape`, empty-canvas click, or simulator reset.
- **Explainable Live Gauges**: Scientific KPI pills (DLI, VPD, EC, etc.) in interactive studios must be clickable to open a live step-by-step formula breakdown modal, and canvas-placed hardware (e.g., LEDs) should automatically drive those live calculations when present.
