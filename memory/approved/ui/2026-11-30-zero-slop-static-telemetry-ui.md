---
id: 2026-11-30-zero-slop-static-telemetry-ui
title: "Avoid Plus Jakarta Sans / Geist / cream-beige reflexes; pair Archivo + IBM Plex Mono with hairline rows"
domain: ui
status: approved
approved_by: qa-validator
source_mission: FALCON-M001-status-console
date: 2026-11-30
evidence_path: projects/falcon-console/index.html
evidence_command: "npx --yes impeccable detect projects/falcon-console/index.html"
---

# Avoid Plus Jakarta Sans / Geist / cream-beige reflexes; pair Archivo + IBM Plex Mono with hairline rows

## Rule / Pattern

On technical and operational consoles, avoid overused AI default typefaces (Inter, Roboto, Fraunces, Geist, Plus Jakarta Sans, Space Grotesk) and reflex cream/beige (#f6f5f0) surfaces; use distinctive domain-matched faces (e.g. Archivo + IBM Plex Mono tabular-nums), cool mineral-slate grounds (#eef2f5), hairline structural rows instead of nested cards, and an embedded JSON snapshot synchronized via build-snapshot.mjs --check.

## Why

Impeccable's 62-rule detector flags [overused-font] and [cream-palette] because modern LLMs converge on those exact defaults; pairing domain-authentic typography and palette with synchronized inline JSON yields 0 anti-slop findings and offline file:// compatibility.

## Verification Evidence

Verified via `projects/falcon-console/index.html` and `npx --yes impeccable detect projects/falcon-console/index.html`.
