# GitHub Copilot Instructions (`bitfarmnetwork/DNA`)

1. Read and follow [`AGENTS.md`](../AGENTS.md) for the complete multi-agent workflow and 24-skill routing matrix.
2. Before building or changing any UI, read [`DESIGN.md`](../DESIGN.md) and [`PRODUCT.md`](../PRODUCT.md).
3. All 24 shared skills are installed in `.github/skills/` and `.agents/skills/` (indexed in [`skills/CATALOG.md`](../skills/CATALOG.md)). Always open and follow the matching `SKILL.md` before implementing UI, design systems, animations, gestures, or mobile code:
   - Full-page web craft: `design-taste-frontend` + `frontend-design`
   - Searchable UI/UX intelligence & tokens: `ui-ux-pro-max` (`python3 .agents/skills/ui-ux-pro-max/scripts/search.py`)
   - Steering, UX critique, accessibility audit & anti-slop scan: `impeccable` (`npx impeccable detect`)
   - Motion, choreography, gestures & UI engineering: `animate`, `choreograph`, `gestures`, `animation-performance`, `emil-design-eng`, `apple-design`, `pick-ui-library`, `mobile-native`, `break-ui`, `review-animations`, `learn-taste`
4. Share specs, architecture decisions, reusable patterns, and session handoffs in [`shared/`](../shared/) and place deliverables under [`projects/`](../projects/).
