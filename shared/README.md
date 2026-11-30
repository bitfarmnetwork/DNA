# Shared Multi-Agent Knowledge Hub (`shared/`)

`shared/` is the collective memory of all AI models and coding agents collaborating inside `bitfarmnetwork/DNA`. Everything built, researched, decided, or learned here is structured as clean, plain-text Markdown so any model — regardless of vendor, context window, or CLI harness — can read and extend it.

## Folder Map

| Folder | Purpose | Naming Convention |
|---|---|---|
| [`context/`](context/) | Stable domain knowledge, glossary, architecture maps, and environment notes | `<topic-slug>.md` |
| [`decisions/`](decisions/) | Architecture & Design Decision Records (ADRs) explaining *what* was chosen and *why* | `NNNN-<short-slug>.md` |
| [`specs/`](specs/) | Product briefs, PRDs, API contracts, and implementation plans before/during builds | `YYYY-MM-DD-<project-or-feature>.md` |
| [`handoffs/`](handoffs/) | Cross-session / cross-model status handoffs, open questions, and next steps | `YYYY-MM-DD-<branch-or-task>.md` |
| [`patterns/`](patterns/) | Vetted reusable UI components, motion recipes, code patterns, and engineering solutions | `<domain>-<pattern-name>.md` |
| [`research/`](research/) | Technical spikes, library benchmarks, UX teardowns, and reference notes | `YYYY-MM-DD-<topic>.md` |

## Conflict-Free Multi-Agent Collaboration Rules

1. **Prefer separate dated/numbered files over editing one giant log**: When two agents work on parallel branches, creating `shared/handoffs/2026-11-30-checkout-flow.md` and `shared/handoffs/2026-11-30-landing-hero.md` merges cleanly with zero Git conflicts.
2. **Write for an agent with zero prior chat history**: Always name exact file paths, commands, tokens, and rationale (`Why:`). Never write "as discussed earlier".
3. **Promote durable visual corrections to [`DESIGN.md`](../DESIGN.md)** and **reusable workflows to `.agents/skills/<skill-name>/SKILL.md`** (followed by `npm run skills:sync`).
4. **Never commit secrets, credentials, or large binary dumps** into `shared/`.
