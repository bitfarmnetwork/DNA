# Handover: `FALCON-M002-skill-eval-harness`

- **Last Updated**: 2026-11-30
- **Last Agent Role**: `architect`
- **Current Status**: `IN_PROGRESS`

## Current State

Phase 1 scaffolding (`projects/skill-eval-harness/README.md` and starter `prompts.json` schema) is seeded and verified. Phase 2 (`score.mjs` routing evaluator + expanding `prompts.json` to all 24 skills) is queued for the next `fullstack-builder` agent session.

## Verified Deliverables

- `projects/skill-eval-harness/README.md`: Benchmark specification and scoring contract.
- `projects/skill-eval-harness/prompts.json`: Initial 6 golden prompt-to-skill test cases validated as well-formed JSON.

## Decisions & Trade-offs

- Kept Phase 1 dataset pure JSON with `expected_primary_skill` and `acceptable_secondary_skills` fields because multi-skill tasks (e.g., landing page = `design-taste-frontend` + `frontend-design`) legitimately trigger primary + supporting skills.

## Next Agent Instructions

1. Run `node scripts/falcon.mjs orient --mission FALCON-M002-skill-eval-harness` to load full context.
2. Expand `projects/skill-eval-harness/prompts.json` from 6 cases to 24+ cases (at least 1 per canonical skill in `.agents/skills/`).
3. Implement `projects/skill-eval-harness/score.mjs`, add it to `deliverables:` and `validation_commands:` in `missions/FALCON-M002-skill-eval-harness/MISSION.md`, and run `node scripts/falcon.mjs validate --mission FALCON-M002-skill-eval-harness`.
