# Design Systems (`design-system/`)

This directory stores persisted, machine- and agent-readable design systems following the **Master + Page Overrides** pattern used by [`ui-ux-pro-max`](../skills/ui-ux-pro-max/SKILL.md) and shared across all agents.

## Directory Convention

```text
design-system/
├── README.md
├── dna-default/                 # Baseline neutral reference tokens & conventions
│   ├── MASTER.md
│   └── pages/
└── <project-slug>/              # Per-project design system generated or curated by agents
    ├── MASTER.md                # Global source of truth (palette, type scale, spacing, anti-patterns)
    ├── tokens.json              # Optional W3C DTCG tokens (`--tokens dtcg`)
    ├── tokens.css               # Optional CSS custom properties (`--tokens css`)
    └── pages/
        └── <page-name>.md       # Page-specific overrides (dashboard, pricing, onboarding, etc.)
```

## Generating or Updating a Project Design System

Run the local `ui-ux-pro-max` intelligence engine from the repository root:

```bash
python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<product_type> <industry> <keywords>" \
  --design-system --persist --tokens css \
  -p "<Project Name>" --output-dir "."
```

## Retrieval Order for All Agents

1. Read root [`DESIGN.md`](../DESIGN.md) for repo-wide craft and learned taste rules.
2. Read `design-system/<project-slug>/MASTER.md` for the active project's palette, typography, and component tokens.
3. Check `design-system/<project-slug>/pages/<page-name>.md` — if present, its rules override `MASTER.md` for that specific route/surface.
