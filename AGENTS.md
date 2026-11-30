# AGENTS.md — Universal AI Agent Entry Point (`FALCON-01` / `DNA`)

Welcome, Agent. This repository implements the **FALCON-01 Universal AI Agent Orientation System**. It is 100% model-agnostic and platform-independent — designed so any agent (Claude, GPT/Codex, Gemini, Grok, Qwen, Kimi, DeepSeek, MiniMax, Mistral, Llama) on any harness can orient, execute, validate, and hand off work **without requiring the human operator to repeat instructions**.

---

## 1. Mandatory Cold-Start Orientation (`L0 -> L1 -> L2`)

Run **one command** at session start (or follow [`protocol/BOOTSTRAP.md`](protocol/BOOTSTRAP.md) in read-only environments):

```bash
node scripts/falcon.mjs orient
# Or target a specific mission / role:
node scripts/falcon.mjs orient --mission <MISSION-ID> --role <role-slug>
```

This resolves all **10 Readiness Dimensions** with minimal token consumption:
1. **Identity & Role** -> [`protocol/roles/<role>.md`](protocol/roles/) (`architect`, `fullstack-builder`, `ui-design-engineer`, `qa-validator`, `knowledge-curator`)
2. **Hierarchy & Approval** -> [`protocol/ORG.md`](protocol/ORG.md) (`L4` Human Principal -> `L3` Architect -> `L2` Specialist -> `L1` QA/Curator Gate)
3. **Inherited Knowledge** -> [`DNA.md`](DNA.md) (7 Axioms) · [`PRODUCT.md`](PRODUCT.md) · [`DESIGN.md`](DESIGN.md) · [`memory/INDEX.md`](memory/INDEX.md)
4. **Skills (24 Installed)** -> [`skills/CATALOG.md`](skills/CATALOG.md) -> read matching `skills/<name>/SKILL.md` in full **before** coding
5. **Active Mission** -> [`missions/REGISTRY.json`](missions/REGISTRY.json) -> `missions/<ID>/MISSION.md`
6. **Governance & Scope** -> [`protocol/GOVERNANCE.md`](protocol/GOVERNANCE.md) (honor `allowed_paths`; never weaken `protected_paths` or commit secrets)
7. **Workspace** -> Ship real products in `projects/<slug>/`; design systems in `design-system/<slug>/`; candidate learnings in `memory/inbox/`
8. **Validation Gate** -> [`protocol/VALIDATION.md`](protocol/VALIDATION.md) -> `node scripts/falcon.mjs validate --mission <ID>`
9. **Knowledge Harvesting** -> [`protocol/HARVEST.md`](protocol/HARVEST.md) -> quarantine in `memory/inbox/` first; promote only with verified evidence
10. **Zero-Chat Continuity** -> `missions/<ID>/HANDOVER.md` (assume the next agent runs on a different model with zero chat history)

---

## 2. Fast Skill Routing Matrix (Progressive Disclosure — Read Only What Matches)

Before building or changing UI, **always read [`DESIGN.md`](DESIGN.md) and [`PRODUCT.md`](PRODUCT.md)**, then open the matching `skills/<name>/SKILL.md`:

| Task Domain | Primary Skills (`skills/<name>/SKILL.md`) | Key Executable / Check |
|---|---|---|
| **Websites & Landing Pages** | `design-taste-frontend`, `frontend-design`, `ui-ux-pro-max` | `node .agents/skills/design-taste-frontend/scripts/start.mjs` |
| **Design Systems, Palettes & WCAG** | `ui-ux-pro-max`, `frontend-design` | `python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<q>" --design-system` |
| **UI Steering, Critique & Anti-Slop** | `impeccable` (24 sub-commands) | `npx impeccable detect <path>` (must exit `0`) |
| **Web Animation & Choreography** | `animate`, `choreograph`, `animation-performance`, `review-animations`, `improve-animations`, `find-animation-opportunities`, `remove-animations`, `animation-vocabulary` | Composite-only (`transform`, `opacity`, `clip-path`) + `prefers-reduced-motion` |
| **Touch Gestures & Mobile Web** | `gestures`, `mobile-native`, `apple-design` | 1:1 finger tracking, `@media (hover: hover)`, `>=44px` targets |
| **Component Polish, Libraries & Stress** | `emil-design-eng`, `pick-ui-library`, `ask-sonner`, `break-ui`, `prototype` | Worst-case data toggle (`break-ui`) |
| **Native iOS / React Native** | `write-swift`, `animate-expo` | Swift 6 strict concurrency / Reanimated UI thread |
| **Taste & Routing Meta-Skills** | `learn-taste` (-> `DESIGN.md`), `ask-emil` | Capture user design corrections before ending session |

---

## 3. Non-Negotiable Execution Rules

- **Products Over Progress Reports**: Never mark a mission `COMPLETED` without shipping functional files on disk and passing `node scripts/falcon.mjs validate --mission <ID>`.
- **Quarantine Unverified Discoveries**: Write new technical findings to `memory/inbox/` (`node scripts/falcon.mjs harvest:new`), never directly to `memory/approved/` without passing `harvest:promote` validation.
- **Portable Initialization**: Stamp this entire orientation system into any new repository via `node scripts/falcon.mjs init <target-dir> --link-skills`.
