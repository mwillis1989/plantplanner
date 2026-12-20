---
trigger: always_on
---

# Deploy Safety — Never Deploy Stale / Older Builds

- **Deploy Only From `/home/willismdr/plantplanner`**: Never run `npm run deploy` or `wrangler deploy` from a git worktree, a `branch`/`share` subagent workspace, or any fresh checkout of `HEAD`. Subagents must never deploy to production; only the main agent in `/home/willismdr/plantplanner` may deploy.
- **Pre-Deploy Freshness Check**: Before running `npm run deploy`, confirm `pwd` is `/home/willismdr/plantplanner` and that core live files exist (`plants.html`, `js/flora-explorer.js`, `greenhouse.html`). Never deploy if `plants.html` or `js/flora-explorer.js` is missing.
- **Keep `git` Commits Current**: When deploying major features, remind the user if `HEAD` is far behind the working tree so isolated workspaces or Git-based builds cannot accidentally roll production back.
