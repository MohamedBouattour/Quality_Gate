# PO Agent Dashboard — Design System

Designed with **Stitch** (Google) — lead-designer workflow.
Stitch project: `15604261424790742347`
"PO Agent — Sprint QA Board (Redesign)"

## Stitch screens (fetched 2026-12-10, HTML + PNG in this folder)

| Screen ID | File | Theme |
| --- | --- | --- |
| `16cdf8915ac74d46bcdb0c9a22f6134d` | `stitch_dark.html` / `.png` | Premium dark cockpit |
| `e2a4da209ccb4dee84968c5b6c7afff1` | `stitch_light_1.html` / `.png` | Light (design-matched) |
| `36a3f568a8634ee2bb58570aa4366f76` | `stitch_light_2.html` / `.png` | Light variant |
| `7557984aae9f48f8b24090744991ef38` | `stitch_light_enterprise.html` / `.png` | Light enterprise |

The implemented dashboard (`design_dark.png` / `design_light.png` screenshots of the
live app) ports the Stitch designs into React + Tailwind v4. The dark theme follows
`stitch_dark`, the light theme follows `stitch_light_1` (tinted Failed/Blocked/Accepted
column containers, white cards).

## Design language (from the Stitch screens)

- Inter (UI) + JetBrains Mono (IDs, logs, tokens)
- Slim glass header: gradient app mark, mono subtitle, single-line tinted stat
  **pills** (label + mono value), phase pill with pinging dot
- Glass command bar: spec select, Headless/Headed segmented toggle, gradient
  indigo→violet **Run UAT**, outline Plan / Stop, backlog chip
- 12-col grid: Live browser preview (8) + Agent console (4); Live activity (8) +
  **Pass-rate donut / severity legend rail (4)** (`Health.tsx`)
- Kanban "Sprint QA Scenarios": tinted column containers (light theme) with colored
  dot + tinted count chip; cards = mono colored SCN id + severity chip, title,
  status badges, AC progress, footer `spec% · persona avatar`
- Panels: glass cards with inset highlight, 15px sentence-case titles (no uppercase)

## Tokens (`dashboard/src/index.css`)

All colors are CSS variables exposed as Tailwind 4 utilities (`bg-panel`,
`text-fg2`, `border-hair`, …) via `@theme inline`; `.theme-light` on `<html>`
swaps every token, so components never use `dark:` variants.

| Token | Dark | Light | Used for |
| --- | --- | --- | --- |
| `--canvas` | `#0b0e14` | `#f4f5f8` | app background, consoles |
| `--panel` | `#1d2026` | `#ffffff` | glass panels |
| `--raised` | `#191c22` | `#ffffff` | strips, kanban cards |
| `--panelhigh` | `#272a31` | `#eef0f5` | chips, controls |
| `--inset` | `#0b0e14` | `#f8f9fc` | consoles, wells, inputs |
| `--hair` / `--hair2` | white 7% / 14% | slate 9% / 17% | hairline borders |
| `--fg` `--fg2` `--fg3` | `#e1e2eb` `#a2a5b8` `#71748a` | `#171e2e` `#566074` `#8b94a7` | text tiers |
| `--brand` | `#b9baff` | `#4f46e5` | primary accent |
| `--grada` → `--gradb` | `#8083ff` → `#a259f7` | `#4f46e5` → `#7c3aed` | Run UAT / app mark |
| `--ok` `--warn` `--orange` `--bad` `--info` `--magic` | mint / amber / orange / red / sky / violet | enterprise variants | status semantics |

Kanban column tints: `.col-tint` (+ `.col-failed` / `.col-blocked` / `.col-ok`)
are neutral glass in dark, tinted in light (CSS-only, in `index.css`).

Use the tokens — never raw `slate-*`/`indigo-*` classes — in new dashboard code.
`shot.cjs` screenshots both themes on :5173 (requires dev server + artifact server).
