# Shared Projects Workspace (`projects/`)

Place applications, websites, prototypes, packages, and deliverables built inside `DNA` under `projects/<project-slug>/` (unless a dedicated repo convention specifies otherwise).

## Recommended Sub-Project Layout

```text
projects/
└── <project-slug>/
    ├── README.md          # How to install, run dev server, build, and test
    ├── PRODUCT.md         # Optional project-specific product brief (overrides root PRODUCT.md)
    ├── DESIGN.md          # Optional project-specific visual overrides (supplements root DESIGN.md)
    └── src/               # Application / site source code
```

## Shared Capabilities Inherited Automatically

Every project under `projects/<project-slug>/` automatically inherits:
- All **24 skills** in `.agents/skills/` / `skills/`
- Repo-wide craft & learned taste rules in root [`DESIGN.md`](../DESIGN.md)
- Persisted design tokens in `design-system/<project-slug>/MASTER.md`
- Shared specs, decisions, patterns, and handoffs in [`shared/`](../shared/)
- Anti-slop UI scanning via `npx impeccable detect projects/<project-slug>/`
