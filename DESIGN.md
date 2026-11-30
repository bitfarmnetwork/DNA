# Shared Design Rules & Learned Taste (`DESIGN.md`)

Before building, restyling, or reviewing any UI, read this file alongside [`PRODUCT.md`](PRODUCT.md) and any project-specific `design-system/<project-slug>/MASTER.md`.

When a human corrects a design choice during a session, run the [`learn-taste`](skills/learn-taste/SKILL.md) workflow (or `/impeccable document`) to record the concrete rule and its `Why:` under the matching section below so every future model and agent inherits it.

---

## Surfaces

- **Ground visual direction in the subject matter before choosing layout or chrome.**
  Why: SaaS developer tools, financial dashboards, consumer apps, and local places require distinct visual vernaculars; applying one generic card-grid template reads as AI-generated slop.
  <!-- seed: frontend-design + design-taste-frontend + impeccable -->
- **Never nest bordered cards inside bordered cards or stack decorative side-tab accent borders.**
  Why: Nested card chrome wastes viewport space, creates visual clutter, and is a primary deterministic anti-pattern flagged by `npx impeccable detect`.

## Color

- **Define semantic CSS custom properties / design tokens (`--color-bg`, `--color-surface`, `--color-text`, `--color-accent`, etc.) rather than scattering raw hex values across components.**
  Why: Tokenized palettes keep light/dark surfaces coherent and allow `ui-ux-pro-max` and `impeccable` checks to validate contrast systematically.
- **Maintain WCAG AA contrast minimums (`>= 4.5:1` for body copy, `>= 3:1` for large type and interactive boundaries) and avoid pure `#000000` on `#ffffff` or muddy gray text on tinted backgrounds.**
  Why: Legibility across displays and ambient lighting conditions is non-negotiable.
- **Avoid default purple/violet-to-cyan AI gradients and unmotivated neon glow shadows.**
  Why: Unprompted neon/violet gradients are the single strongest hallmark of generic LLM-generated UI.

## Typography

- **Choose typefaces deliberately for the brief (1 family or 2 clearly distinct families) with an explicit modular scale and `<= 75ch` reading measure.**
  Why: Defaulting to unstyled system/Inter stacks with flat hierarchy strips the interface of identity and scannability.
- **Never italicize or gradient-highlight a random single word inside a hero headline, and do not place ALL-CAPS eyebrow labels above every heading.**
  Why: Both patterns are overused generated-page clichés unless specifically justified by editorial structure.

## Spacing & layout

- **Keep left and right content edges aligned on a consistent container grid, and design mobile-first (`390px` -> `768px` -> `1024px` -> `1440px`) with zero horizontal overflow.**
  Why: Misaligned outer rails and broken narrow viewports immediately break perceived quality.
- **For marketing and company websites, give each section clear breathing room (one primary idea per viewport screen; hero stands alone on the initial viewport).**
  Why: Cramped multi-section pileups dilute hierarchy (`design-taste-frontend` house rules).

## Motion

- **Animate only composite-friendly properties (`transform`, `opacity`, `clip-path`) unless layout reflow is explicitly handled with FLIP/Motion layout projection, and always honor `prefers-reduced-motion: reduce`.**
  Why: Animating `width`, `height`, `top`, or `left` triggers main-thread layout thrashing and dropped frames (`animation-performance`).
- **Keep micro-interactions fast (`120ms–240ms` with `ease-out` / physical springs), interruptible mid-flight, and anchored to the trigger's `transform-origin`; never add motion to high-frequency keyboard actions.**
  Why: Motion must clarify spatial cause-and-effect without slowing down repeat users (`animate`, `emil-design-eng`, `remove-animations`).

## Interaction

- **Ensure every interactive target meets `>= 44x44px` on touch devices, preserves visible `:focus-visible` rings, guards `:hover` styles behind `@media (hover: hover) and (pointer: fine)`, and handles loading, empty, error, and worst-case data states.**
  Why: Interfaces must work reliably with keyboard, mouse, and real mobile touch (`mobile-native`, `break-ui`, `ui-ux-pro-max`).

## Copy

- **Write in plain, specific, active-voice user language with sentence case by default; button labels name the exact outcome ("Save changes", not "Submit"), and action nouns stay consistent from button to confirmation toast.**
  Why: Clear interface signposting helps users navigate without marketing fluff or internal engineering jargon (`frontend-design`, `impeccable` `clarify`).
