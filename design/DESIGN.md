# PO Agent Dashboard — Design System

Designed with **Stitch** (Google) — lead-designer workflow.
Stitch project: `projects/15604261424790742347`
(URL: https://stitch.withgoogle.com/ — project "PO Agent — Sprint QA Board (Redesign)")

## Artifacts

| File | What it is |
| --- | --- |
| `stitch_variant_a.html` | Generated HTML of Variant A (premium dark cockpit) from Stitch |
| `stitch_variant_a.png` | Screenshot of Variant A |
| `redesign_dark.png` | Implemented dashboard — dark theme (Variant A language) |
| `redesign_light.png` | Implemented dashboard — light theme (Variant B language) |
| `shot.cjs` | Playwright helper that screenshots both themes on :5173 |

Variant B (light enterprise) failed to generate in Stitch (silent API failures after
Variant A), so it was implemented directly as a token swap — see below.

## Direction

- **Variant A — "premium dark cockpit"** (default): near-black navy canvas `#0b0e14`,
  glass panels with hairline borders + inset highlight, ambient corner glows,
  Inter (UI) + JetBrains Mono (IDs/logs), indigo↔violet gradient app mark,
  tinted stat chips, live pill with pinging dot.
- **Variant B — "clean light enterprise"**: light gray canvas `#f4f5f8`, pure white
  cards, soft shadows, restrained indigo accent, same semantic status colors.
  Selectable at runtime via the sun/moon toggle in the header (persisted in
  `localStorage["po.theme"]`).

## Tokens (`dashboard/src/index.css`)

All colors are CSS variables exposed as Tailwind 4 utilities (`bg-panel`,
`text-fg2`, `border-hair`, …) via `@theme inline`; `.theme-light` on `<html>`
swaps every token, so components never use `dark:` variants.

| Token | Dark | Light | Used for |
| --- | --- | --- | --- |
| `--canvas` | `#0b0e14` | `#f4f5f8` | app background |
| `--panel` | `#191c22` | `#ffffff` | cards / panels |
| `--raised` | `#1d2026` | `#fbfcfe` | panel header strips |
| `--panelhigh` | `#272a31` | `#eef0f5` | chips, controls |
| `--inset` | `#0d1017` | `#f8f9fc` | consoles, wells, inputs |
| `--hair` / `--hair2` | white 7% / 14% | slate 9% / 17% | hairline borders |
| `--fg` `--fg2` `--fg3` | `#e1e2eb` `#a2a5b8` `#71748a` | `#171e2e` `#566074` `#8b94a7` | text tiers |
| `--brand` | `#8b8dff` | `#4f46e5` | primary accent |
| `--ok` `--warn` `--orange` `--bad` `--info` `--magic` | mint / amber / orange / red / sky / violet | darker enterprise variants | status semantics |

Use the tokens — never raw `slate-*`/`indigo-*` classes — in new dashboard code.
