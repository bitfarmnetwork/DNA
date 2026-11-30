# Design System Master — FalconX Commerce (`falcon-ecommerce`)

- **Mission**: `FALCON-COMMERCE-M001`
- **Specialist Author**: `ui-design-engineer`
- **Target Market**: Malaysian parents & educators buying screen-free printable children's PDF activity workbooks (`BM` default + `EN` toggle)
- **Primary Viewport**: Mobile-first (`390px` phone -> `768px` tablet -> `1200px` desktop), designed for one-handed parent browsing over Malaysian 4G/5G mobile data and full mobile merchant operation.

---

## 1. Aesthetic Point of View: "Tactile Malaysian Printshop & Explorer's Field Book"

FalconX Commerce deliberately breaks away from both the cool aerospace slate of `falcon-console` and generic SaaS card-kits:
- **Subject-Grounded Vernacular**: Parents are buying *printable physical-activity books* ("1 Belian = 2 Edisi Lengkap: Warna Penuh + Jimat Dakwat"). Surfaces evoke crisp A4 workbook sheets (`#ffffff`) resting on a soft pandan-leaf paper desk (`#f2f6f3`), bound with deep rainforest-spruce ink (`#132620`) and punctuated in **one deliberate place** by a warm terracotta bookbinder's stamp (`#b44318`) highlighting the dual-edition value.
- **Anti-Slop Guardrails Enforced**:
  - Zero overused LLM default fonts (`Inter`, `Roboto`, `Fraunces`, `Geist`, `Plus Jakarta Sans`, `Space Grotesk` are banned).
  - Zero reflex beige/cream (`#f6f5f0`) or dark-slate-with-cyan-glow surfaces.
  - Zero nested bordered cards inside bordered cards; structural hairline dividers and book-spine edges carry hierarchy cleanly.
  - Zero random single-word italic/gradient highlights in headlines or tracked-out ALL-CAPS eyebrows above every heading.
  - Original custom SVG mascot (**Kapten Falko**, a friendly explorer kite motif) and custom vector book-jacket & worksheet previews — zero watermarked stock or third-party IP.

---

## 2. Typography

- **Display & Book Titles**: `'Bricolage Grotesque'`, `'Trebuchet MS'`, sans-serif (`600`, `700`, `800`) — warm, expressive humanist geometry suited to children's publishing covers while remaining authoritative for parents.
- **Body, Forms & Parent Guidance**: `'Figtree'`, `'Segoe UI'`, sans-serif (`400`, `500`, `600`) — open counters for effortless Bahasa Malaysia & English legibility at `16px` (`1rem`) minimum on mobile inputs (`mobile-native` rule: prevents iOS Safari auto-zoom on focus).
- **Prices, Order IDs, Countdown & Checksums**: `'IBM Plex Mono'`, monospace with `font-variant-numeric: tabular-nums` so `RM` figures, TNG countdown timers, and D1 report columns never jitter.

### Modular Type Scale
| Token | Size | Line Height | Usage |
|---|---|---|---|
| `--fx-text-xs` | `0.75rem` (`12px`) | `1.35` | Badges, edition pills, table column headers (never body prose) |
| `--fx-text-sm` | `0.875rem` (`14px`) | `1.45` | Metadata, helper notes, secondary table cells |
| `--fx-text-base` | `1rem` (`16px`) | `1.6` | Body prose (`<= 68ch`), all `<input>`, `<select>`, `<textarea>` controls |
| `--fx-text-lg` | `1.25rem` (`20px`) | `1.35` | Book card titles, drawer titles, checkout step headings |
| `--fx-text-xl` | `1.625rem` (`26px`) | `1.22` | Section headings (`-0.015em` tracking) |
| `--fx-text-2xl` | `2.25rem` (`36px`) | `1.12` | Campaign hero headline (`clamp(1.85rem, 4vw, 2.75rem)`, `-0.025em` tracking) |

---

## 3. Semantic Color Tokens (WCAG AA/AAA Verified)

| Token | Hex | Contrast & Role |
|---|---|---|
| `--fx-bg` | `#f2f6f3` | Soft botanical sage-paper desk ground (avoids `[cream-palette]` reflex) |
| `--fx-surface` | `#ffffff` | Primary A4 sheet / book card / checkout surface |
| `--fx-surface-muted` | `#e4eee8` | Filter bar tray, inactive edition toggle, subtle table header |
| `--fx-border` | `#c8d8ce` | Structural `1px` dividers and input borders |
| `--fx-border-strong` | `#8fa899` | Active input borders & tactile book-edge outlines (`>= 3:1`) |
| `--fx-ink` | `#132620` | Primary rainforest-spruce ink (`15.4:1` on `--fx-surface`) |
| `--fx-ink-muted` | `#415850` | Secondary descriptions & captions (`7.3:1` on `--fx-surface`) |
| `--fx-primary` | `#0f5c43` | Primary CTA ("Tambah ke Troli", "Teruskan Pembayaran") (`7.9:1` with `#ffffff`) |
| `--fx-primary-hover` | `#0a4532` | Pointer hover/active darkened emerald |
| `--fx-on-primary` | `#ffffff` | High-contrast label on primary buttons |
| `--fx-stamp` | `#b44318` | Terracotta bookbinder stamp ("2 Edisi Lengkap") (`5.8:1` with `#ffffff`) |
| `--fx-gold-soft` / `--fx-gold-ink` | `#fef3c7` / `#78350f` | Age-group & pending-review highlight (`7.9:1`) |
| `--fx-ok-bg` / `--fx-ok-ink` | `#dcfce7` / `#14532d` | Verified `paid` status & active download badge (`8.3:1`) |
| `--fx-danger-bg` / `--fx-danger-ink` | `#fee2e2` / `#7f1d1d` | Validation error, expired/cancelled alert (`8.1:1`) |

---

## 4. Mobile-Native & Accessibility Standards

1. **Touch Targets & Immediate Press Feedback**: Every interactive button, filter chip, edition switcher, cart stepper, and admin action has `min-height: 44px` (`min-width: 44px`), `touch-action: manipulation`, `-webkit-tap-highlight-color: transparent`, and immediate `120ms ease-out` `:active` scale feedback (`transform: scale(0.98)`), while `:hover` styles are gated inside `@media (hover: hover) and (pointer: fine)`.
2. **Viewport & Safe Areas**: Uses `100svh` / `100dvh` (never raw `100vh`) and respects `env(safe-area-inset-bottom)` on mobile sticky cart/admin navigation bars. Never disables pinch-zoom (`user-scalable` unrestricted).
3. **Composite-Only Motion & Reduced Motion**: Only `transform` and `opacity` animate; `@media (prefers-reduced-motion: reduce)` disables non-essential transitions immediately.
4. **Worst-Case Data Resilience (`break-ui`)**: Book grids and admin tables enforce `min-width: 0` on flex/grid children, `overflow-wrap: anywhere` on long WhatsApp links, references, and emails, `tabular-nums` on all `RM` amounts, and explicit empty/error/missing-artwork fallbacks.
