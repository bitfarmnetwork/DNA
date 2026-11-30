# GitHub Copilot Instructions (`FALCON-01` / `DNA`)

1. Follow [`AGENTS.md`](../AGENTS.md) and run `node scripts/falcon.mjs orient` at session start to load role identity, hierarchy (`protocol/ORG.md`), governance (`protocol/GOVERNANCE.md`), active mission (`missions/`), and approved memory (`memory/INDEX.md`).
2. Before building or modifying UI, read [`DESIGN.md`](../DESIGN.md) and [`PRODUCT.md`](../PRODUCT.md), and read the matching skill in `.github/skills/<name>/SKILL.md` (indexed in [`skills/CATALOG.md`](../skills/CATALOG.md)).
3. Prioritize shipped, tested products in `projects/` over progress summaries. Validate with `node scripts/falcon.mjs validate --mission <ID>`, file candidate learnings in `memory/inbox/`, and update `missions/<ID>/HANDOVER.md`.
