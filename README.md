# PO Agent — Autonomous Product Owner / UAT Verification

A local-first agent that validates a live web app against a product spec, using:

- **Local LLM** via Ollama (OpenAI-compatible `/v1` endpoint) — reasoning + strict JSON verdicts
- **@playwright/mcp** (stdio) — accessibility snapshots, clicks, native WebM video with action callouts & chapter cards (`--caps=devtools`)
- **Node/TS orchestrator** — scenario isolation, context pruning, hard step caps, artifact cleanup
- **React Agile board (Vite + Tailwind)** — Kanban of results, video player, AC diff table, bug tickets, live SSE feed

```
specs/*.md + config/users.json
        │
        ▼  Stage A (planner)          artifacts/backlog.json
        ▼  Stage B (isolated loops)   artifacts/run-report.json + artifacts/videos/*.webm
        ▼
Express artifact server (Range + SSE, :8787) ──► React Agile board (:5173)
```

## 1. Prerequisites

1. **Ollama** installed and running, with the model pulled:
   ```powershell
   ollama pull qwen3.5:9b
   ```
2. Node 20+ and npm.
3. Playwright browser (downloaded automatically by the MCP server on first run; warm it up manually if needed):
   ```powershell
   npx playwright install chromium
   ```

## 2. Recommended Ollama runtime flags (RTX 3060 12GB)

Set before starting `ollama serve` so a 32K context stays fully on the GPU:

```powershell
$env:OLLAMA_FLASH_ATTENTION = "1"
$env:OLLAMA_KV_CACHE_TYPE   = "q8_0"
$env:OLLAMA_NUM_PARALLEL    = "1"
ollama serve
```

## 3. Install & CLI Setup

```powershell
npm install
npm --prefix dashboard install
copy .env.example .env   # then edit OLLAMA_MODEL / APP_BASE_URL if needed
npm run build            # compiles dist/index.js and dashboard/dist/
npm link                 # installs global `po-agent` CLI command
```

## 4. Inputs

- `specs/*.md` — your product spec (a sample is in `specs/sample-spec.md`; point `SPEC_FILE` at yours)
- `config/users.json` — test personas (staging creds only, never production)

## 5. Run

Once linked, run `po-agent` from any terminal to start the unified server and open the web dashboard immediately:

```powershell
po-agent                 # start server + open http://localhost:8787 in a browser tab
po-agent --port 9000     # listen on a specific port and open the browser tab
po-agent --no-open       # start server + dashboard without opening a browser tab
po-agent plan            # Stage A: spec + personas -> scenarios backlog
po-agent run             # Stage B: one isolated agent loop per scenario (streams live preview)
po-agent run --headed    # Stage B with a visible Chromium desktop window (+ live preview)
po-agent serve           # start server without opening a browser tab
```

Development scripts (from this repo):

```powershell
npm run plan      # Stage A: spec + personas -> scenarios backlog
npm run run       # Stage B: one isolated agent loop per scenario
npm run serve     # artifact server + SSE feed on :8787
npm run dashboard # React board on http://localhost:5173 (proxies /api to :8787)
```

## 6. How it works

- **Scenario isolation** — a fresh Playwright MCP process per scenario: User A's session never leaks into User B's test.
- **Context pruning** — only the last 2 `browser_snapshot` outputs stay in history; older accessibility trees become `[snapshot omitted to save context]` (assistant reasoning and tool params are kept). Tune with `SNAPSHOTS_TO_KEEP`.
- **Step cap** — `MAX_STEPS` (default 18) tool calls per scenario, after which the scenario is marked `BLOCKED`.
- **Artifact cleanup** — on a `PASSED` verdict the scenario's `.webm` is deleted; failures keep their recording.
- **Verdict contract** — the PO system prompt (`src/agent/prompt.ts`) forces a strict JSON report: status, severity, per-AC expected/actual, defects, artifacts.

## 7. Output artifacts

| File | Purpose |
| --- | --- |
| `artifacts/backlog.json` | Planned scenarios (Stage A) |
| `artifacts/run-report.json` | Full PO verdicts + tool trace per scenario |
| `artifacts/videos/*.webm` | Playwright recordings (kept only for non-passed scenarios) |
| `artifacts/events.jsonl` | Live event stream, tailed by the server into SSE |

## 8. Dashboard

- **Run controls & live browser preview:** Edit the target app URL, toggle **Headless** vs **Headed window** (or set `HEADLESS=false` in `.env`), trigger **Plan** / **Run UAT** / **Stop** directly from the UI, and watch live browser frames stream into the embedded browser-chrome viewport.
- **Columns:** In Testing / Queued → Failed (sorted CRITICAL → MINOR) → Blocked / Spec Ambiguous → PO Accepted
- **Sprint health header:** pass rate, avg spec-compat score, critical blockers, model name
- **Inspection drawer:** HTML5 video with 0.5x–2x playback, failure screenshot toggle, AC expected-vs-actual diff table, copy-as-Markdown bug tickets, LLM tool-trace accordion
