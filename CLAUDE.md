# CLAUDE.md — Claude & Claude Code Entrypoint (`FALCON-01` / `DNA`)

1. Read [`AGENTS.md`](AGENTS.md) first — it is the universal L0 entry point for this repository.
2. Run `node scripts/falcon.mjs orient` at session start to load your active role (`protocol/roles/`), mission (`missions/`), governance bounds (`protocol/GOVERNANCE.md`), relevant institutional memories (`memory/INDEX.md`), and handover state.
3. Before building or modifying UI, read [`DESIGN.md`](DESIGN.md) and [`PRODUCT.md`](PRODUCT.md), then load matching skills from `.claude/skills/<name>/SKILL.md` (all 24 skills bridged; see [`skills/CATALOG.md`](skills/CATALOG.md)).
4. Native Claude subagents (`.claude/agents/`) and Impeccable post-edit/stop hooks (`.claude/settings.json`) are pre-wired. Validate work with `node scripts/falcon.mjs validate --mission <ID>` before finishing.
