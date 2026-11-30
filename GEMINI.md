# GEMINI.md — Google Gemini CLI & Antigravity Instructions (`bitfarmnetwork/DNA`)

Read [`AGENTS.md`](AGENTS.md) first — it is the universal multi-agent operating manual and skill router for this repository.

Before building or changing UI, read [`DESIGN.md`](DESIGN.md) and [`PRODUCT.md`](PRODUCT.md).

## Gemini & Antigravity Integration

- **Skills**: All 24 shared skills are exposed in `.gemini/skills/`, `.agent/skills/`, `.agents/skills/`, and `skills/`. Consult [`skills/CATALOG.md`](skills/CATALOG.md) and read the matching `skills/<name>/SKILL.md` in full before executing UI, frontend, motion, or Swift/Expo tasks.
- **Impeccable Design Suite**: Project hooks are configured in `.gemini/settings.json`. Run `.gemini/skills/impeccable/scripts/impeccable context` at session setup for UI tasks and `npx impeccable detect <path>` to validate UI files against 62 anti-slop and accessibility rules.
- **UI/UX Pro Max Search**: Query local design intelligence via `python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<query>" --design-system`.
- **Shared Collaboration**: Read and contribute cross-agent specs, decisions, patterns, and handoffs under [`shared/`](shared/), design tokens under [`design-system/`](design-system/), and deliverables under [`projects/`](projects/).
