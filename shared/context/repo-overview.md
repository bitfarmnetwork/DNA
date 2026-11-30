# Repository Overview & Shared Context (`bitfarmnetwork/DNA`)

## Purpose

`DNA` serves as a unified multi-agent workspace and shared skill repository. Agents operating in this repo share:

1. **24 Canonical Skills** in `.agents/skills/` (bridged to `skills/` and 20+ agent harness folders via relative symlinks).
2. **Design & Product Truth** in `PRODUCT.md`, `DESIGN.md`, `.impeccable/`, and `design-system/`.
3. **Shared Engineering & Product Knowledge** in `shared/` (`context/`, `decisions/`, `specs/`, `handoffs/`, `patterns/`, `research/`).
4. **Deliverables & Applications** in `projects/<project-slug>/`.

## Installed Skill Suites

| Installer / Source | Installed Skills |
|---|---|
| `Leonxlnx/taste-skill@design-taste-frontend` | `design-taste-frontend` |
| `emilkowalski/skills` + `@animate` | `animate`, `animate-expo`, `animation-performance`, `animation-vocabulary`, `apple-design`, `ask-emil`, `ask-sonner`, `break-ui`, `choreograph`, `emil-design-eng`, `find-animation-opportunities`, `gestures`, `improve-animations`, `learn-taste`, `mobile-native`, `pick-ui-library`, `prototype`, `remove-animations`, `review-animations`, `write-swift` |
| `anthropics/skills@frontend-design` | `frontend-design` |
| `npx impeccable install` | `impeccable` (24 slash/`$` sub-commands + 62-rule `impeccable detect` CLI + harness hooks & subagents) |
| `nextlevelbuilder/ui-ux-pro-max-skill@ui-ux-pro-max` | `ui-ux-pro-max` (local Python search across styles, palettes, typography, UX rules, icons, GSAP presets, charts, and stacks) |

## Useful Commands

- **Verify all skills, symlinks, and shared structure**: `npm run skills:verify`
- **Sync/repair skill links across all agent harnesses**: `npm run skills:sync`
- **Copy mode fallback (Windows without symlink privileges)**: `npm run skills:sync:copy`
- **Query UI/UX Pro Max design intelligence**:
  ```bash
  python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain ux
  ```
- **Run Impeccable deterministic anti-slop scan on UI code**:
  ```bash
  npx impeccable detect projects/
  ```
