---
id: FALCON-M002-skill-eval-harness
title: Build Automated Skill Routing & Trigger Accuracy Benchmark
status: IN_PROGRESS
assigned_role: fullstack-builder
supervisor: architect
approver: L4-Human-Principal
governance_tier: T2
domains:
  - tooling
  - architecture
skills:
  - ask-emil
  - ui-ux-pro-max
  - impeccable
allowed_paths:
  - projects/skill-eval-harness/
  - missions/FALCON-M002-skill-eval-harness/
  - memory/inbox/
deliverables:
  - projects/skill-eval-harness/README.md
  - projects/skill-eval-harness/prompts.json
validation_commands:
  - node scripts/verify-dna.mjs
---

# Mission `FALCON-M002`: Automated Skill Routing & Trigger Benchmark

## 1. Objective & Success Definition

Create a lightweight benchmark dataset and runner under `projects/skill-eval-harness/` that tests whether unfamiliar prompts (e.g., *"the drawer jumps when I let go"*, *"build a bakery site"*, *"audit contrast and spacing"*) deterministically map to the right skill(s) among the 24 installed skills.

## 2. Requirements & Constraints

1. Define at least 24 representative user prompts in `projects/skill-eval-harness/prompts.json` covering every installed skill in `.agents/skills/`.
2. Add a zero-dependency scorer script (`projects/skill-eval-harness/score.mjs` in Phase 2) that evaluates keyword/intent routing precision and exits `0` when coverage is `100%`.

## 3. Acceptance Criteria

- [x] Phase 1: Seed initial benchmark prompt schema (`projects/skill-eval-harness/prompts.json` & `README.md`).
- [ ] Phase 2: Implement `projects/skill-eval-harness/score.mjs` and add it to `deliverables` + `validation_commands` before marking `COMPLETED`.
