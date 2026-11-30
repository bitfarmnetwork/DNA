# AGENTS.md — Universal Multi-Model Operating Manual (`bitfarmnetwork/DNA`)

Welcome to **DNA**, a shared multi-agent, multi-model repository. Every AI model and coding agent working here — whether Claude, GPT/Codex, Gemini, Grok, Qwen, Kimi, DeepSeek, MiniMax, Mistral, Llama, or a multi-model harness (Claude Code, Codex CLI, Cursor, Windsurf, GitHub Copilot, Gemini CLI, Antigravity, OpenCode, Cline, Roo Code, Kiro, Trae, OpenHands, Devin, Goose, Continue, Aider, Arena.ai Agent Mode) — shares the **same 24 skills**, **design rules**, and **knowledge tree**.

---

## 1. Mandatory Session Boot Sequence

1. **Before building or changing UI, read [`DESIGN.md`](DESIGN.md) and [`PRODUCT.md`](PRODUCT.md).**
2. **Check active project context**:
   - Design tokens / overrides: `design-system/<project-slug>/MASTER.md` (and `pages/<page>.md`)
   - Recent agent work & specs: [`shared/handoffs/`](shared/handoffs/), [`shared/specs/`](shared/specs/), and [`shared/decisions/`](shared/decisions/)
3. **Activate matching skills (Progressive Disclosure)**:
   - Match your current task against the **Skill Routing Matrix** below (or full index in [`skills/CATALOG.md`](skills/CATALOG.md)).
   - **Read `skills/<skill-name>/SKILL.md` in full** *before* designing, writing code, or reviewing. Even if your runtime has no `/skill` or `$skill` slash loader, reading `skills/<skill-name>/SKILL.md` with your file-reading tool gives you 100% of the skill's capabilities.
   - Load sub-files inside `references/` / `reference/` or run helper scripts in `scripts/` **on demand** as instructed by `SKILL.md` (do not bulk-read all 24 skills at once).

---

## 2. Skill Routing Matrix (All 24 Installed Skills)

Canonical files live in `.agents/skills/<name>/SKILL.md` and are symlinked at `skills/<name>/SKILL.md` plus every harness-specific `.<agent>/skills/` folder.

### A. Design Direction, Full-Page Websites & Design Systems

| Task / Trigger | Skill to Read (`skills/<name>/SKILL.md`) | Key Script / Command |
|---|---|---|
| Build, redesign, or restyle a landing, company, SaaS, AI, dev-tool, studio, game, shop, cafe, hotel, or product website | **`design-taste-frontend`** | `node .agents/skills/design-taste-frontend/scripts/start.mjs` · `gate.mjs` |
| Establish distinctive visual identity, typography, structural hierarchy, & plain UX copywriting | **`frontend-design`** | Playbook in `SKILL.md` |
| Search styles, 194 palettes, 74 font pairings, 141 WCAG/UX rules, 23 stacks, or generate `design-system/<slug>/MASTER.md` + CSS/DTCG tokens | **`ui-ux-pro-max`** | `python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<query>" --design-system` |
| Critique, audit, polish, harden, clarify, adapt, distill, typeset, colorize, make bolder/quieter, or scan UI for 62 anti-slop rules | **`impeccable`** | `.agents/skills/impeccable/scripts/impeccable context` · `npx impeccable detect <path>` |

### B. Web Motion, Choreography & Touch Gestures

| Task / Trigger | Skill to Read (`skills/<name>/SKILL.md`) |
|---|---|
| Build a single component animation/transition (purpose, CSS vs WAAPI vs Motion, easing, duration, interruption, exit) | **`animate`** |
| Coordinate multi-element sequences, staggers, hero entrances, view swaps, or sibling reflow | **`choreograph`** |
| Build 1:1 finger-tracking drag, swipe, fling, bottom sheets, snap points, or swipe-to-dismiss | **`gestures`** |
| Fix jank/dropped frames, enforce composite-only properties (`transform`, `opacity`, `clip-path`), GPU layers | **`animation-performance`** |
| Name an unfamiliar motion effect ("what's that bouncy/rubber-band thing called?") | **`animation-vocabulary`** |
| Strict craft review of animation diffs | **`review-animations`** |
| Codebase-wide motion audit & implementation roadmap (read-only) | **`improve-animations`** |
| Propose high-value motion on static UI while rejecting noise (read-only) | **`find-animation-opportunities`** |
| Strip excessive or sluggish animations from keyboard/high-frequency UI | **`remove-animations`** |

### C. Component Engineering, Mobile Web, Native Apps & Feedback Loops

| Task / Trigger | Skill to Read (`skills/<name>/SKILL.md`) |
|---|---|
| Component interaction polish (press/hover, popover `transform-origin`, tooltip warmup, `clip-path`) | **`emil-design-eng`** |
| Apple HIG fluid physical design, spring physics, translucent materials, optical typography on web | **`apple-design`** |
| Select vetted UI libraries (dialogs, drawers, command menus, OTP, charts, virtualization, DnD) | **`pick-ui-library`** |
| Install, theme, or debug `sonner` React toast notifications | **`ask-sonner`** |
| Make mobile web / PWAs feel native (`100dvh`, sticky hover, tap highlight, safe areas, input zoom) | **`mobile-native`** |
| Stress-test UI with worst-case data (long strings, 0/huge counts, missing fields, RTL/CJK/emoji) | **`break-ui`** |
| Build live multi-variant UI prototypes behind an interactive visual switcher | **`prototype`** |
| React Native & Expo 60/120fps animations (Reanimated UI thread, Gesture Handler, haptics) | **`animate-expo`** |
| Modern Swift & Swift 6 strict concurrency, value types, actors, ARC, Swift Testing | **`write-swift`** |
| Unsure which motion/UI skill flow fits | **`ask-emil`** |
| Turn user design corrections from this session into durable rules in `DESIGN.md` | **`learn-taste`** |

---

## 3. Multi-Skill Synergy Pipeline (How Skills Work Together)

When building a non-trivial frontend or application from scratch, combine skills cleanly in stages rather than treating them as competing rulebooks:

1. **Direction & System**: Read `PRODUCT.md` + `DESIGN.md` -> apply **`frontend-design`** (subject-grounded identity & UX copy) + **`ui-ux-pro-max`** (`--design-system --persist` to lock palette, font pairing, tokens, and WCAG checks).
2. **Structure & Components**:
   - Marketing / company / product / local sites -> follow **`design-taste-frontend`** house rules.
   - Product / app UI -> select primitives via **`pick-ui-library`**, craft details via **`emil-design-eng`** / **`apple-design`**, and mobile ergonomics via **`mobile-native`**.
   - Exploring alternatives -> use **`prototype`**.
3. **Motion**: Implement transitions with **`animate`**, multi-part entrances with **`choreograph`**, touch physics with **`gestures`**, and verify frame budget with **`animation-performance`**.
4. **Verification & Anti-Slop Gate**: Stress-test data via **`break-ui`**, audit motion via **`review-animations`**, and run **`impeccable`** (`npx impeccable detect <target>`) to catch deterministic AI slop and contrast/layout defects before finishing.
5. **Compound Shared Knowledge**: Capture any user taste corrections with **`learn-taste`** into `DESIGN.md`, and record specs/decisions/handoffs in `shared/`.

---

## 4. Shared Repository Tree & Collaboration Protocol

```text
DNA/
├── AGENTS.md / CLAUDE.md / GEMINI.md   # Universal & model-specific entrypoints
├── PRODUCT.md                          # Shared product goals, audience, & platform
├── DESIGN.md                           # Shared visual rules & learned taste ledger
├── skills-lock.json                    # SHA-256 verified skill lockfile
├── .agents/skills/                     # Canonical skill store (24 skills)
├── skills/                             # Top-level skill symlinks + CATALOG.md + _template/
├── design-system/                      # Master + page-override design systems & tokens
├── shared/                             # Multi-agent collective memory:
│   ├── context/                        #   Domain facts & repo architecture
│   ├── decisions/                      #   Numbered ADRs (NNNN-slug.md)
│   ├── specs/                          #   Feature briefs & implementation plans
│   ├── handoffs/                       #   Cross-session / cross-branch agent handoffs
│   ├── patterns/                       #   Reusable code, UI & motion patterns
│   └── research/                       #   Benchmarks, spikes & teardowns
├── projects/                           # Shared workspace for apps, sites & deliverables
└── scripts/                            # sync-skills.mjs & verify-dna.mjs
```

### Rules When Sharing Work Across Agents

- **Write self-contained notes**: Another model on another branch has zero access to your chat transcript. Put specs in `shared/specs/`, architectural choices in `shared/decisions/`, reusable snippets in `shared/patterns/`, and session continuity notes in `shared/handoffs/`.
- **Adding or updating skills**: Install into `.agents/skills/` (or author from `skills/_template/SKILL.template.md`), then run `npm run skills:sync && npm run skills:verify` so all 20+ agent directories stay synchronized without file duplication.
