# CLAUDE.md — Claude & Claude Code Instructions (`bitfarmnetwork/DNA`)

Read [`AGENTS.md`](AGENTS.md) first — it is the universal multi-agent operating manual and skill router for this repository.

Before building or changing UI, read [`DESIGN.md`](DESIGN.md) and [`PRODUCT.md`](PRODUCT.md).

## Claude-Specific Capabilities Wired in This Repo

1. **All 24 Shared Skills in `.claude/skills/`**:
   - Every canonical skill in `.agents/skills/` is available directly inside `.claude/skills/` (including `design-taste-frontend`, `frontend-design`, `ui-ux-pro-max`, `impeccable`, `animate`, `choreograph`, `gestures`, `emil-design-eng`, `apple-design`, `break-ui`, `mobile-native`, `learn-taste`, `write-swift`, `animate-expo`, and all sibling skills).
   - Browse the full trigger table in [`skills/CATALOG.md`](skills/CATALOG.md). Always read the matching `SKILL.md` in full before starting UI, motion, or frontend work.
2. **Impeccable Slash Commands, Subagents & Design Hook**:
   - Native Claude subagents are installed in `.claude/agents/`.
   - Shared project design-detector hooks are configured in `.claude/settings.json`.
   - Invoke `/impeccable <command> [target]` (e.g., `/impeccable init`, `/impeccable critique`, `/impeccable audit`, `/impeccable polish`, `/impeccable bolder`, `/impeccable quieter`, `/impeccable harden`, `/impeccable document`) or run `npx impeccable detect <path>` from the CLI.
3. **Shared Multi-Agent Memory**:
   - Check [`shared/handoffs/`](shared/handoffs/), [`shared/specs/`](shared/specs/), [`shared/decisions/`](shared/decisions/), and `design-system/` before starting existing project work in `projects/`, and write back reusable decisions, patterns, or taste rules (`DESIGN.md` via `/learn-taste`) for other models sharing this repo.
