# DNA Shared Skill Catalog

This catalog indexes all **24 installed skills** in the repository, their upstream sources, helper scripts/datasets, and exact activation triggers.

Every skill is stored canonically in `.agents/skills/<skill-name>/` and bridged via relative symlinks to `skills/<skill-name>/` and all major agent harness directories (`.claude/skills/`, `.cursor/skills/`, `.gemini/skills/`, `.github/skills/`, `.windsurf/skills/`, `.roo/skills/`, `.grok/skills/`, `.qwen/skills/`, `.minimax/skills/`, `.dsh/skills/`, `.vibe/skills/`, `.opencode/skills/`, `.kiro/skills/`, `.trae/skills/`, `.openhands/skills/`, `.devin/skills/`, `.goose/skills/`, `.continue/skills/`, `.hermes/skills/`, `.agent/skills/`).

---

## How Any Model Applies a Skill (Progressive Disclosure)

Whether you run inside a CLI with native `/skill` or `$skill` commands **or** operate as an autonomous file-reading model (Claude, GPT/Codex, Gemini, Grok, Qwen, Kimi, DeepSeek, MiniMax, Llama, Mistral, Arena Agent Mode, etc.):

1. **Match the task** against the tables below (or the routing table in [`AGENTS.md`](../AGENTS.md)).
2. **Read `skills/<skill-name>/SKILL.md` in full** before writing UI, motion, or design code.
3. **Load sub-references only on demand**: Many skills include `references/` (or `reference/`), `data/`, `library/`, or `scripts/`. Read only the specific reference file or run the specific search/checker script requested by `SKILL.md` so your context window stays sharp.
4. **Honor shared repo truth**: Always check [`PRODUCT.md`](../PRODUCT.md), [`DESIGN.md`](../DESIGN.md), and any active `design-system/<project>/MASTER.md` first.

---

## 1. Design Direction, Systems & Full-Page Craft

| Skill | Source | Path | Bundled Tools / Data | When to Read & Apply |
|---|---|---|---|---|
| **`design-taste-frontend`** | `Leonxlnx/taste-skill@design-taste-frontend` | `skills/design-taste-frontend/SKILL.md` | `scripts/start.mjs`, `scripts/moments.mjs`, `scripts/consistency.mjs`, `scripts/gate.mjs`, `assets/`, `library/`, `references/` | Building, redesigning, restyling, polishing, or reviewing a company, landing, product, SaaS, AI, developer-tool, studio, gaming, shop, cafe, hotel, or service website (`figma.com` / `x.ai` craft bar; one section per screen, equal edges, licensed photography, dealt moments, browser gate). |
| **`frontend-design`** | `anthropics/skills@frontend-design` | `skills/frontend-design/SKILL.md` | Studio design & UX writing playbook | Establishing distinctive conceptual aesthetic direction, subject-grounded visual identity, intentional typography scale, structural hierarchy, and plain active-voice UX copywriting that avoids generic AI templates. |
| **`ui-ux-pro-max`** | `nextlevelbuilder/ui-ux-pro-max-skill@ui-ux-pro-max` | `skills/ui-ux-pro-max/SKILL.md` | `scripts/search.py`, `data/` (80 styles, 194 product palettes, 74 font pairings, 141 UX rules, 105 icons, 20 GSAP presets, 25 charts, 23 stacks), `references/` | Searching local UI/UX intelligence, generating & persisting `design-system/<slug>/MASTER.md` + DTCG/CSS tokens, checking WCAG accessibility rules, RTL layouts, chart choices, or stack-specific implementation rules. |
| **`impeccable`** | `npx impeccable install` (`pbakaus/impeccable`) | `skills/impeccable/SKILL.md` | `scripts/impeccable` (`context`, `detect` with 62 deterministic anti-slop rules, `shot`, `hooks`, `foundations`), `reference/` (24 sub-commands) | Steering, critiquing, auditing, polishing, or hardening existing or new UI (`shape`, `init`, `document`, `critique`, `audit`, `polish`, `bolder`, `quieter`, `distill`, `colorize`, `typeset`, `layout`, `animate`, `delight`, `overdrive`, `harden`, `clarify`, `adapt`, `optimize`, `onboard`, `extract`, `live`, `generate`). |

---

## 2. Web Motion, Choreography & Gestures (`emilkowalski/skills`)

| Skill | Source | Path | When to Read & Apply |
|---|---|---|---|
| **`animate`** | `emilkowalski/skills@animate` | `skills/animate/SKILL.md` | Designing and implementing a web animation from scratch in the right decision order: whether to animate, purpose, CSS vs WAAPI vs Motion, composite properties, easing curve, duration, interruption handling, and exit transition. |
| **`choreograph`** | `emilkowalski/skills` | `skills/choreograph/SKILL.md` | Coordinating multiple elements moving together: staggered lists, hero entrances, view swaps inside containers, multi-step flows, layout reflow when siblings leave, and shared-element morphs. |
| **`gestures`** | `emilkowalski/skills` | `skills/gestures/SKILL.md` | Building 1:1 finger-tracking, interruptible drag, swipe, fling, drawer/sheet snap points, swipe-to-dismiss toasts/cards, pull-to-refresh, or hold-to-confirm interactions. |
| **`animation-performance`** | `emilkowalski/skills` | `skills/animation-performance/SKILL.md` | Keeping animations within the 60/120fps frame budget, choosing composite-only properties (`transform`, `opacity`, `clip-path`), diagnosing jank/dropped frames, and managing GPU layers & `will-change`. |
| **`animation-vocabulary`** | `emilkowalski/skills` | `skills/animation-vocabulary/SKILL.md` | Reverse-lookup motion glossary turning informal descriptions ("bouncy popover entrance", "iOS rubber-band scroll") into exact motion-design terminology. |
| **`review-animations`** | `emilkowalski/skills` | `skills/review-animations/SKILL.md` | Reviewing animation and motion diffs against a strict craft bar (press/hover timing, transform-origin, interruption, reduced-motion, easing choices). |
| **`improve-animations`** | `emilkowalski/skills` | `skills/improve-animations/SKILL.md` | Auditing all motion across an existing codebase (read-only) and producing prioritized, self-contained implementation plans for agents to execute. |
| **`find-animation-opportunities`** | `emilkowalski/skills` | `skills/find-animation-opportunities/SKILL.md` | Surveying static UI (read-only) to identify high-value places that should animate with exact curves/durations while rejecting gratuitous motion. |
| **`remove-animations`** | `emilkowalski/skills` | `skills/remove-animations/SKILL.md` | Subtracting unnecessary or sluggish motion from keyboard actions, high-frequency tools, dense data views, and decorative clutter. |

---

## 3. UI Engineering, Component Polish, Mobile & Stress Testing (`emilkowalski/skills`)

| Skill | Source | Path | When to Read & Apply |
|---|---|---|---|
| **`emil-design-eng`** | `emilkowalski/skills` | `skills/emil-design-eng/SKILL.md` | Applying Emil Kowalski's design-engineering craft to UI components: press/hover states, popover `transform-origin`, tooltip delay warmup, transitions vs keyframes, `clip-path` techniques, and subtle details. |
| **`apple-design`** | `emilkowalski/skills` | `skills/apple-design/SKILL.md` | Translating Apple Human Interface Guidelines & physical fluid motion to the web: spring physics, momentum, translucent depth/materials, optical typography, tracking/leading, and spatial consistency. |
| **`pick-ui-library`** | `emilkowalski/skills` | `skills/pick-ui-library/SKILL.md` | Choosing vetted frontend libraries rather than hand-rolling fragile primitives (dialogs, popovers, drawers, toasts, command menus, OTP inputs, number animations, charts, virtualization, drag-and-drop, state). |
| **`ask-sonner`** | `emilkowalski/skills` | `skills/ask-sonner/SKILL.md` | Installing, styling, theming, positioning, or troubleshooting `sonner` React toasts (promise/loading states, updates, z-index behind modals, Tailwind/dark-mode integration). |
| **`mobile-native`** | `emilkowalski/skills` | `skills/mobile-native/SKILL.md` | Making web apps feel genuinely native on mobile browsers/PWAs: fixing sticky `:hover`, tap highlight flashes, `100dvh`, input auto-zoom, safe-area insets, scroll chaining, and carousel touch axes. |
| **`break-ui`** | `emilkowalski/skills` | `skills/break-ui/SKILL.md` | Stress-testing a component or screen with worst-case data (extreme names, unbreakable URLs/emails, missing fields, 0 vs 999,999 items, RTL/CJK/emoji) behind a live toggle and fixing every layout break. |
| **`prototype`** | `emilkowalski/skills` | `skills/prototype/SKILL.md` | Building multiple genuinely distinct live UI variations behind an interactive switcher so humans or agents can compare and promote the winning direction. |

---

## 4. Native Mobile (`iOS / Swift` & `React Native / Expo`)

| Skill | Source | Path | When to Read & Apply |
|---|---|---|---|
| **`animate-expo`** | `emilkowalski/skills` | `skills/animate-expo/SKILL.md` | Building 60/120fps native animations and gestures in React Native & Expo using Reanimated UI-thread worklets, Gesture Handler, Expo Router transitions, and `expo-haptics`. |
| **`write-swift`** | `emilkowalski/skills` | `skills/write-swift/SKILL.md` | Writing, reviewing, or migrating modern Swift & Swift 6 code: value-type modeling, strict data-race concurrency (`@concurrent`, actors, task groups), `some` vs `any`, ARC performance, Swift Testing, and macros. |

---

## 5. Routing & Continuous Taste Sharing

| Skill | Source | Path | When to Read & Apply |
|---|---|---|---|
| **`ask-emil`** | `emilkowalski/skills` | `skills/ask-emil/SKILL.md` | Meta-router across the `emilkowalski/skills` suite when deciding which build, critique, or upkeep flow fits a UI/motion problem. |
| **`learn-taste`** | `emilkowalski/skills` | `skills/learn-taste/SKILL.md` | Extracting a session's user design corrections, silent edits, and preferences into durable, concrete rules (with `Why:` rationale) inside [`DESIGN.md`](../DESIGN.md) or automated lint checks so every future agent inherits them. |

---

## Adding New Shared Skills to This Repo

1. Create `.agents/skills/<your-skill-name>/` (use lowercase `kebab-case`) and copy `skills/_template/SKILL.template.md` to `.agents/skills/<your-skill-name>/SKILL.md`.
2. Fill out `.agents/skills/<your-skill-name>/SKILL.md` with clear YAML frontmatter (`name`, `description`) and actionable instructions.
3. Run `npm run skills:sync` (`node scripts/sync-skills.mjs`) to automatically expose the new skill across `skills/` and all 20+ agent harness directories.
4. Add a row to `skills/CATALOG.md` and `AGENTS.md`, then run `npm run skills:verify` to confirm integrity.
