# FALCON-01 Telemetry & Orientation Console (`projects/falcon-console/`)

Standalone operational console delivered under Mission [`FALCON-M001-status-console`](../../missions/FALCON-M001-status-console/MISSION.md).

## Capabilities

- **Missions & Continuity Inspector**: Displays active and completed mission contracts, deliverables, validation commands, and `HANDOVER.md` continuity checkpoints.
- **24-Skill Catalog Explorer**: Live search and suite filter across all canonical skills in `.agents/skills/`.
- **L4 -> L1 Hierarchy & Role Matrix**: Displays specialist agent identities, governance tiers, and default skill packs from `protocol/roles/`.
- **Two-Stage Institutional Memory Monitor**: Separates validated `memory/approved/` entries from quarantined `memory/inbox/` candidates.
- **Worst-Case Stress Mode (`break-ui`)**: Live header toggle (`Stress test: Off / Worst-case`) injecting extreme unbreakable strings, CJK/RTL/emoji titles, and 999,999 counts to verify zero layout breakage.

## Commands

```bash
# Regenerate falcon-snapshot.json & sync inline HTML data from live repo state
node projects/falcon-console/build-snapshot.mjs

# Check snapshot freshness (exits non-zero on drift)
node projects/falcon-console/build-snapshot.mjs --check

# Run automated functional & structural tests
node projects/falcon-console/console.test.mjs

# Run Impeccable 62-rule anti-slop & accessibility scan
npx impeccable detect projects/falcon-console/index.html
```
