---
id: 2026-11-30-svg-border-inset-impeccable-dom-audit
title: Render React SSR HTML snapshots for offline impeccable DOM checks and draw SVG borders on inner rect elements
domain: ui
status: INBOX
source_mission: FALCON-COMMERCE-M001
date: 2026-11-30
evidence_path: projects/falcon-ecommerce/src/components/BookArtwork.tsx
evidence_command: npx --yes impeccable detect projects/falcon-ecommerce/index.html projects/falcon-ecommerce/src/styles/falconx-commerce.css projects/falcon-ecommerce/src/components/BookArtwork.tsx
---

## Rule / Pattern

1. In sandbox environments without a local Chromium binary, render key React views via `react-dom/server`'s `renderToStaticMarkup` with compiled CSS inlined into temporary `.html` snapshots and pass them to `npx impeccable detect` so full parsed-DOM rules (`tiny-text`, `low-contrast`, `cramped-padding`, `nested-cards`) execute instead of regex-only TSX scanning.
2. On illustrated `<svg>` cards/sheets containing `<text>` nodes, draw visible card outlines using an inset `<rect x="2" y="2" ... stroke="..." />` inside the SVG viewBox rather than placing CSS `border` + `background-color` directly on the outer `<svg>` tag.

## Why

- Regex-only scanning on `.tsx` files skips element-level geometry and contrast rules in `impeccable detect`.
- Putting CSS `border` and `background-color` directly on an `<svg>` containing `<text>` triggers `[cramped-padding]` because `<svg>` has `0px` CSS padding around child text nodes.

## Verification Evidence

- Caught and resolved `[cramped-padding]` on `SampleEditionWorksheetPreview` in `projects/falcon-ecommerce/src/components/BookArtwork.tsx`, achieving `0` anti-patterns across full parsed-HTML and source scans.
