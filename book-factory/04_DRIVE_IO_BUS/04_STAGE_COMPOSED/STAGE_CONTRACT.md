# 04_STAGE_COMPOSED — Composed Bundle Output (Bus Stage)

| Field | Value |
|---|---|
| Producer | AGENT_03 (DESIGNER) — sole writer |
| Consumer | AGENT_04 (RENDERER); baseline source for AGENT_06 |
| Completion signal | `{job_id}.compose.complete.json` sentinel (written last) |

## Contract
- **Artifacts**: `{job_id}/` bundle (`book.html`, `paged.css`, `editions/full-colour.css`, `editions/ink-saving.css`, `assets/…`) + `{job_id}.composed-manifest.json`
- **Integrity**: `composed_hash = sha256(sorted "path:sha256" lines)` recorded in the manifest; consumers verify against the sentinel list before rendering.
- **Atomicity**: bundle files promoted via `.partial` → rename; sentinel last; poll ≥ 30 s.
- **Self-containment**: zero external network references — fonts, figures, and character art are bundle-local.
