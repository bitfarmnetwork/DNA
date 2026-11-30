# DNA (`bitfarmnetwork/DNA`)

**DNA** is Bitfarm Network's shared multi-agent, multi-model repository for **agent skills**, **anti-slop frontend & UI/UX craft**, **motion engineering**, and **collaborative project memory**.

Every AI model and coding agent working inside this repository shares the exact same **24 installed skills**, **design rules**, **design systems**, and **shared engineering knowledge** — with zero vendor lock-in and zero multi-megabyte file duplication.

---

## Installed Skill Suites (24 Skills)

Installed from the 6 upstream sources and locked deterministically via [`skills-lock.json`](skills-lock.json):

| # | Installer Command | Installed Skills |
|---|---|---|
| 1 | `npx skills add Leonxlnx/taste-skill@design-taste-frontend` | **`design-taste-frontend`** — `tasteskill` anti-slop website craft (`figma.com` / `x.ai` bar, page-kind dealers, licensed photography, browser finish gate) |
| 2 | `npx skills add emilkowalski/skills` | **`animate`**, **`animate-expo`**, **`animation-performance`**, **`animation-vocabulary`**, **`apple-design`**, **`ask-emil`**, **`ask-sonner`**, **`break-ui`**, **`choreograph`**, **`emil-design-eng`**, **`find-animation-opportunities`**, **`gestures`**, **`improve-animations`**, **`learn-taste`**, **`mobile-native`**, **`pick-ui-library`**, **`prototype`**, **`remove-animations`**, **`review-animations`**, **`write-swift`** |
| 3 | `npx skills add anthropics/skills@frontend-design` | **`frontend-design`** — Studio-grade visual direction, subject-grounded identity, intentional typography, and clear UX writing |
| 4 | `npx impeccable install` | **`impeccable`** — 24 design steering/critique/audit/polish commands + 62-rule deterministic anti-slop CLI detector (`npx impeccable detect`) + harness subagents & hooks |
| 5 | `npx skills add nextlevelbuilder/ui-ux-pro-max-skill@ui-ux-pro-max` | **`ui-ux-pro-max`** — Local searchable UI/UX database (80 styles, 194 palettes, 74 font pairings, 141 UX/WCAG guidelines, 105 icons, 20 GSAP presets, 25 charts, 23 stacks, DTCG/CSS token generator) |
| 6 | `npx skills add emilkowalski/skills@animate` | **`animate`** — Web animation architecture & implementation workflow (explicitly verified & pinned) |

See [`skills/CATALOG.md`](skills/CATALOG.md) for the complete trigger guide and bundled script reference for all 24 skills.

---

## Repository Folder Tree

```text
DNA/
├── AGENTS.md                        # Universal operating manual & skill router for all models
├── CLAUDE.md                        # Anthropic Claude / Claude Code entrypoint
├── GEMINI.md                        # Google Gemini CLI & Antigravity entrypoint
├── PRODUCT.md                       # Shared product context, audience, & platform defaults
├── DESIGN.md                        # Shared design rules & learned taste ledger (/learn-taste)
├── package.json                     # Sync, verification, & detector scripts
├── skills-lock.json                 # SHA-256 content-hashed lockfile for installed skills
├── .gitattributes                   # LF normalization for cross-OS hash & script stability
├── .gitignore                       # Ignores ephemeral runtime caches & platform binaries
│
├── .agents/
│   └── skills/                      # CANONICAL SKILL STORE (single source of truth, 24 skills)
│
├── skills/                          # Top-level human & generic-agent skill directory
│   ├── CATALOG.md                   # Searchable index & trigger table of all 24 skills
│   ├── _template/SKILL.template.md  # Template for authoring new custom team skills
│   └── <24 relative symlinks>       # Direct links to ../.agents/skills/*
│
├── shared/                          # MULTI-AGENT COLLABORATIVE KNOWLEDGE HUB
│   ├── README.md                    # Conflict-free multi-agent collaboration rules
│   ├── context/                     # Stable domain knowledge & repo architecture
│   ├── decisions/                   # Numbered Architecture & Design Decision Records (ADRs)
│   ├── specs/                       # Feature briefs, PRDs, & implementation plans
│   ├── handoffs/                    # Cross-session / cross-branch agent handoff logs
│   ├── patterns/                    # Reusable code, component, & motion recipes
│   └── research/                    # Technical spikes, benchmarks, & UX teardowns
│
├── design-system/                   # Persisted UI/UX Master + Page Override specs & tokens
│   ├── README.md
│   └── dna-default/MASTER.md
│
├── projects/                        # Shared workspace for apps, sites, & deliverables
│   └── README.md
│
├── scripts/
│   ├── sync-skills.mjs              # Bridges .agents/skills/* across 22+ agent folders
│   └── verify-dna.mjs               # Validates skills, frontmatter, lockfile, & symlinks
│
├── .impeccable/                     # Shared Impeccable configuration & surface briefs
│   ├── config.json
│   └── surfaces/
│
└── [Multi-Model / Multi-Harness Native Bridges]
    ├── .claude/                     # Claude Code (skills/, agents/, settings.json)
    ├── .codex/                      # OpenAI Codex (hooks.json + reads .agents/skills/)
    ├── .cursor/                     # Cursor (skills/, rules/dna-shared.mdc, agents/, hooks.json)
    ├── .gemini/ & .agent/           # Gemini CLI & Google Antigravity (skills/, settings.json)
    ├── .github/                     # GitHub Copilot (copilot-instructions.md, skills/, agents/, hooks/)
    ├── .opencode/                   # OpenCode (skills/, commands/impeccable.md)
    ├── .windsurf/ & .windsurfrules  # Windsurf
    ├── .roo/ & .clinerules          # Cline & Roo Code
    ├── .grok/                       # xAI Grok Build (skills/, hooks/)
    ├── .qwen/                       # Qwen Code
    ├── .minimax/                    # MiniMax Code
    ├── .dsh/                        # DeepSeek Harness
    ├── .vibe/                       # Mistral Vibe
    ├── .kiro/ · .trae/ · .openhands/ · .devin/ · .goose/ · .continue/ · .hermes/
    └── .aider.conf.yml & .aider-desk/
```

---

## Universal Model Compatibility

How any model or agent reads and applies skills in this repository:

| Model / Agent Family | Native Skill Discovery Path | Automatic Root Instruction Entrypoint |
|---|---|---|
| **Claude / Claude Code** | `.claude/skills/*` | `CLAUDE.md` -> `AGENTS.md` |
| **OpenAI GPT / Codex CLI** | `.agents/skills/*` | `AGENTS.md` |
| **Google Gemini CLI / Antigravity** | `.gemini/skills/*`, `.agent/skills/*`, `.agents/skills/*` | `GEMINI.md` -> `AGENTS.md` |
| **Cursor** (Claude, GPT, Gemini, Grok, Composer) | `.cursor/skills/*`, `.agents/skills/*` | `.cursor/rules/dna-shared.mdc` + `AGENTS.md` |
| **GitHub Copilot** (VS Code & Cloud Agent) | `.github/skills/*`, `.agents/skills/*` | `.github/copilot-instructions.md` + `AGENTS.md` |
| **Windsurf** | `.windsurf/skills/*` | `.windsurfrules` + `AGENTS.md` |
| **Cline / Roo Code** | `.agents/skills/*`, `.roo/skills/*` | `.clinerules` + `AGENTS.md` |
| **Grok / Qwen / Kimi / DeepSeek / MiniMax / Mistral** | `.grok/skills/*`, `.qwen/skills/*`, `.agents/skills/*`, `.dsh/skills/*`, `.minimax/skills/*`, `.vibe/skills/*` | `AGENTS.md` |
| **OpenCode / OpenHands / Kiro / Trae / Devin / Goose / Continue / Hermes** | Respective `.<agent>/skills/*` or `.agents/skills/*` | `AGENTS.md` |
| **Arena.ai Agent Mode / Aider / Custom API Models** | `skills/<name>/SKILL.md` (via file read) | `AGENTS.md` (and `.aider.conf.yml`) |

---

## Common Commands

```bash
# Verify all 24 skills, lockfile, symlinks, and shared knowledge tree
npm run skills:verify

# Sync / repair relative symlinks across all 22+ agent harness directories
npm run skills:sync

# Fallback copy mode (for Windows checkouts without symlink privileges)
npm run skills:sync:copy

# List installed skills via the skills CLI
npm run skills:list

# Query local UI/UX Pro Max design intelligence & generate a project design system
python3 .agents/skills/ui-ux-pro-max/scripts/search.py "fintech analytics dashboard" --design-system

# Scan UI source files or a live URL for 62 deterministic anti-slop & accessibility rules
npx impeccable detect projects/
```

## Sharing New Skills & Knowledge

- **Create a new shared skill**: Copy `skills/_template/SKILL.template.md` to `.agents/skills/<my-skill>/SKILL.md`, customize it, and run `npm run skills:sync && npm run skills:verify`.
- **Share visual taste rules**: Add concrete rules with `Why:` explanations to [`DESIGN.md`](DESIGN.md) (or run `/learn-taste` at the end of a UI session).
- **Share specs, ADRs, patterns, and session handoffs**: Add self-contained Markdown files under [`shared/`](shared/) so every future agent and model builds on your work.
