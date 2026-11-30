# story2cases design system

**Register:** product. The interface is the instrument: a working surface for QA engineers
who open it daily. Familiarity beats surprise. Source of truth: `web/styles.css`.

---

## Direction

**Dark utility.** Dense, border-led, fast. Depth comes from borders and one soft overlay
shadow, not from elevated cards. One accent (a violet orchid, "instrument readout"), used only
for the primary action, selection, ids, and links. State colour carries meaning and nothing
else. The composition is an operator console: story rail, sticky context bar, inline metrics,
a scannable case table with rows that expand in place, and a right-hand inspector drawer for
editing.

---

## Colour

Dark theme only. Neutrals are violet ink (hue 288, chroma ≤ 0.04). Every value is an OKLCH
custom property in `:root`; components reference `var(--token)`.

### Chrome

| Token | OKLCH | Hex | Role |
| --- | --- | --- | --- |
| `--bg` | `oklch(0.165 0.024 288)` | `#0e0d18` | page canvas |
| `--bg-rail` | `oklch(0.19 0.028 288)` | `#131220` | rail, drawer footer |
| `--surface` | `oklch(0.218 0.03 288)` | `#191827` | panels, table, drawer |
| `--surface-2` | `oklch(0.256 0.032 288)` | `#222132` | table head, row hover, chips |
| `--surface-3` | `oklch(0.298 0.035 288)` | `#2c2b3e` | control hover, toast |
| `--line` | `oklch(0.318 0.034 288)` | `#313043` | default divider |
| `--line-strong` | `oklch(0.408 0.04 288)` | `#48475f` | control borders, emphasis |

### Text

| Token | OKLCH | Hex | Role |
| --- | --- | --- | --- |
| `--text` | `oklch(0.955 0.012 288)` | `#efeff8` | primary text |
| `--text-dim` | `oklch(0.845 0.018 288)` | `#cbcbd8` | secondary text, values |
| `--text-muted` | `oklch(0.815 0.026 288)` | `#c1c0d3` | labels, hint, metadata |

### Accent (rare)

| Token | OKLCH | Hex | Role |
| --- | --- | --- | --- |
| `--accent` | `oklch(0.735 0.17 300)` | `#bb8dff` | primary action, selection, ids, links |
| `--accent-strong` | `oklch(0.68 0.185 300)` | `#ab78f8` | accent hover |
| `--accent-ink` | `oklch(0.17 0.06 300)` | `#140725` | text on accent |
| `--accent-soft` | `color-mix(in oklab, var(--accent) 18%, transparent)` | | selection tint |

### State

| Token | OKLCH | Hex | Role |
| --- | --- | --- | --- |
| `--ok` | `oklch(0.78 0.15 168)` | `#29d5a5` | connected, success, covered |
| `--warn` | `oklch(0.825 0.14 82)` | `#f3bc4d` | P1 priority |
| `--danger` | `oklch(0.76 0.165 18)` | `#ff8089` | destructive, P0 priority, errors |

State is never carried by colour alone: priority chips show the P-code, status shows a label.

---

## Typography

Two families only. UI is the system sans; mono is reserved for ids, counts, code, and data.

- `--font-ui`: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
- `--font-mono`: `ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace`

### Scale (ratio 1.25, product-compressed)

| Step | rem | px | Use |
| --- | --- | --- | --- |
| `--step--1` | 0.8125 | 13 | labels, metadata, table cells, buttons |
| `--step-0` | 0.9375 | 15 | body |
| `--step-1` | 1.0625 | 17 | section headings, story title |
| `--step-2` | 1.3125 | 21 | app/section header, metric value |
| `--step-3` | 1.6875 | 27 | start-surface headline |

Weights: 520 (controls, quiet emphasis), 560 (labels), 620 (headings). Line-height 1.25 on
headings, 1.5 on body. Numbers in tables and metrics use `font-variant-numeric: tabular-nums`.

---

## Spacing

Base 4px, on the 1/4/9 rhythm: `--s1 4` · `--s2 8` · `--s3 12` · `--s4 16` · `--s6 24` ·
`--s8 32` · `--s9 36` · `--s12 48`. No off-scale values.

---

## Radius and depth

Radius is chosen per role, not one global value:

| Token | Value | Role |
| --- | --- | --- |
| `--r-chip` | 4px | chips, badges (never pills) |
| `--r-control` | 6px | buttons, inputs, list rows, docs |
| `--r-panel` | 9px | panels, metrics, table, modal |
| `--r-drawer` | 12px | inspector drawer |

Depth is border-led. One elevation only, for overlays:

`--shadow-overlay: 0 12px 32px -16px oklch(0.1 0.02 236 / 0.6)`

---

## Components

**Buttons** (`.btn`) — background `--surface-2`, border `--line-strong`, radius 6px, 13px
text. Variants: `primary` (accent fill, accent-ink text), `ghost` (transparent, dim text),
`danger` (danger text, danger-mixed border), `sm`, `icon`, `block`. States: hover raises the
surface, active translates 1px, disabled drops to 0.45 opacity and drops the transform.

**Inputs** — `--bg` fill, `--line` border, focus turns the border to `--accent` plus the
global focus ring. Labels are separate `label.field > span` elements, never placeholders.

**Focus** — `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }` globally.

**Chips** (`.chip`) — 4px radius, 11px text. `p0`/`p1` carry the priority colour, `ac` is
accent-tinted mono for acceptance-criterion ids, `type` is neutral.

**Metrics** (`.metrics`) — a single bordered strip of flex cells with vertical dividers,
value in `--step-2` mono, label muted. Type breakdown lives in a `.bytype` row of chips under
the strip, so the strip never wraps into an orphan row.

**Table** (`.cases`) — sticky 11px head on `--surface-2`, 13px cells, row hover lifts to
`--surface-2`. Row click reveals an inline `.reveal` panel (numbered steps, expected lines,
preconditions, test data, edit/delete) using `grid-template-rows: 0fr → 1fr`.

**Drawer** (`.drawer`) — right-side inspector, 560px, slide-in on `transform`, `--surface`
with `--shadow-overlay`. Becomes `inert` when closed; Escape closes it and focus returns to
the trigger. Uses `.drawer-scrim` with `pointer-events: none` when shut.

**Modal** (`.modal`) — short forms only (settings, export).

---

## Motion

Short, functional. Tokens: `--dur-fast: 110ms`, `--dur: 170ms`,
`--ease: cubic-bezier(0.2, 0, 0, 1)`. Only `transform`, `opacity`, and
`grid-template-rows` animate. No bounce, no scroll reveals.
`@media (prefers-reduced-motion: reduce)` collapses all durations to 1ms.

---

## Responsive

Grid rail 288px + main. Below 960px the rail becomes a static top block, the metrics and
detail grids collapse to one column, and the context bar wraps. Below 640px form controls
return to 16px to avoid iOS focus zoom.

---

## Anti-references

This design must not become:

- a purple-to-blue gradient surface, glassmorphism, or neon glow
- a wall of nested bordered cards or floating stat cards
- pill-shaped buttons or badges as a house style
- one global border-radius applied by reflex
- a terminal-mono aesthetic (mono is for ids, counts, and data only)
- uppercase eyebrow labels, emoji in copy, exclamation points, em dashes as punctuation
- theatrical shadows to fake depth
