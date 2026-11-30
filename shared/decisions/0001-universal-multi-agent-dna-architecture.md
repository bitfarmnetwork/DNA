# ADR 0001: Universal Multi-Agent & Multi-Model Skill Sharing Architecture

- **Status**: Accepted
- **Date**: 2026-11-30

## Context

Multiple AI coding agents and models (Claude Code, OpenAI Codex, Google Gemini CLI, Cursor, Windsurf, GitHub Copilot, Grok Build, Qwen Code, Kimi Code CLI, DeepSeek Harness, MiniMax Code, Mistral Vibe, Cline, Roo Code, OpenCode, OpenHands, Kiro, Trae, Devin, Goose, Continue, Aider, and Arena.ai Agent Mode) collaborate inside `bitfarmnetwork/DNA`.

Different harnesses discover skills and instructions from different paths:
- Open `agentskills.io` harnesses read `.agents/skills/<name>/SKILL.md`.
- Harness-specific tools read `.claude/skills/`, `.cursor/skills/`, `.gemini/skills/`, `.github/skills/`, `.windsurf/skills/`, `.roo/skills/`, `.grok/skills/`, `.qwen/skills/`, `.minimax/skills/`, `.dsh/skills/`, `.vibe/skills/`, `.opencode/skills/`, `.kiro/skills/`, `.trae/skills/`, `skills/`, etc.
- General or sandboxed models without a native skill loader rely on root instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.cursor/rules/`, `.github/copilot-instructions.md`, `.windsurfrules`, `.clinerules`).

Meanwhile, rich skills such as `design-taste-frontend` (~40 MB of licensed stand-in photography and scripts) and `ui-ux-pro-max` (~3.8 MB of searchable datasets) cannot be naively duplicated 20 times without bloating the Git repository past 800 MB.

## Decision

1. **Single Canonical Skill Store**: Store canonical skill files in `.agents/skills/<skill-name>/`, tracked deterministically by `skills-lock.json` (SHA-256 content hashes) and LF-normalized via `.gitattributes`.
2. **Zero-Duplication Harness Bridges**: Bridge all canonical skills into `skills/` (human-browsable top-level folder) and 20+ harness-specific dot-directories using relative POSIX symlinks managed by `scripts/sync-skills.mjs` (`npm run skills:sync`), while preserving Impeccable's lightweight harness-compiled folders where native subagents/hooks are wired. Provide `npm run skills:sync:copy` for environments where symlinks are unavailable.
3. **Universal Progressive-Disclosure Entrypoints**: Maintain `AGENTS.md` as the master router and mirror concise entrypoints in `CLAUDE.md`, `GEMINI.md`, `.cursor/rules/dna-shared.mdc`, `.github/copilot-instructions.md`, `.windsurfrules`, `.clinerules`, and `.aider.conf.yml` so *any* model can match a task in `skills/CATALOG.md`, read `skills/<name>/SKILL.md`, and apply it directly.
4. **Shared Memory Tree**: Standardize `PRODUCT.md`, `DESIGN.md`, `design-system/`, `shared/`, and `projects/` so all agents read and contribute to the same structured knowledge base.

## Consequences

- Total repository footprint stays ~60 MB instead of >800 MB while supporting 25+ agent harnesses and all major LLM families.
- Adding or updating a skill requires a single `npm run skills:sync && npm run skills:verify` pass to keep every harness synchronized.
