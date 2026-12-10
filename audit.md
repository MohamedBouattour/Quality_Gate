# PO Agent — Workflow, Audit & Fix Plan

Scope: `src/` orchestrator (planner → executor → validator → report), Ollama client, Playwright MCP wiring, dashboard run controls.
Evidence: code review plus `artifacts/events.jsonl` (409 LLM turns, 4.8 MB) and `artifacts/run-report.json` (4 scenarios, model `qwen3.5:9b`, run of 2026-12-10).

---

## 1. Current workflow

### 1.1 End-to-end

```mermaid
flowchart LR
  SPEC[specs/*.md] --> PLAN
  USERS[config/users.json] --> PLAN
  subgraph A[Stage A - Planner]
    PLAN[planScenarios: 1 LLM call, whole spec up to 300k chars] --> BL[(backlog.json)]
  end
  BL --> LOOP
  subgraph B[Stage B - per scenario, sequential]
    LOOP[runScenario] --> VAL[Validator LLM pass]
    VAL --> MERGE[mergeValidation: can only downgrade]
  end
  MERGE --> REP[(run-report.json)] --> TIX[(tickets.json)]
  REP --> SSE[Express SSE :8787] --> UI[React dashboard]
  EV[(events.jsonl)] --> SSE
```

### 1.2 Executor loop (`runScenario`) — where the time goes

```mermaid
flowchart TD
  S[Spawn fresh Playwright MCP process] --> M[messages = system prompt + scenario brief]
  M --> T{turn <= MAX_STEPS x 2}
  T -->|yes| C[chat to Ollama, streaming, think = dashboard value ?? env]
  C --> TC{tool calls?}
  TC -->|no| J{valid JSON verdict?}
  J -->|yes| V[verdict]
  J -->|no| N[nudge: 'respond ONLY with JSON'] --> T
  TC -->|yes| X[call each MCP tool + screenshot after EVERY call]
  X --> P[append tool result, full snapshot up to 60k chars]
  P --> CNT{only video tools?}
  CNT -->|yes| FREE[appSteps NOT incremented] --> PR
  CNT -->|no| INC[appSteps++] --> CAP{appSteps >= MAX_STEPS}
  CAP -->|yes| BLK[BLOCKED: step cap]
  CAP -->|no| PR[pruneSnapshots keep last 2] --> T
  T -->|no| BLK
  V --> VAL[Validator: 1 more LLM call, think undefined = model default ON]
  BLK --> VAL
```

### 1.3 Thinking-mode decision (the root of the complaint)

```mermaid
flowchart TD
  ENV[".env LLM_RUN_THINK=false"] --> CFG[config.runThink = false]
  UI["Dashboard 'Thinking: On' default, RunControls.tsx:21"] --> ST["server status.think = true, index.ts:161"]
  ST --> RUN["executeRun({think: true})"]
  RUN --> OPT["runner: opts.think ?? config.runThink"]
  CFG -.->|never reached, opts.think is a boolean| OPT
  OPT --> OL["Ollama body.think = true"]
  OL --> BIG["10k-59k chars of reasoning per turn"]
```

---

## 2. Measured symptoms

| Metric (from artifacts) | Value |
|---|---|
| LLM turns analysed | 409 |
| Turns with > 10k chars of thinking | 26 (6%) |
| Turns with > 20k chars of thinking | 12 (3%) |
| Worst single turn | 59,023 chars (`US-ACC-S1` step 9), zero output |
| Turns that burned >18k chars and produced **no content and no tool call** | at least 7 (`US-DEC-01`, `US-ACC-02`, `US-PRD-01`, `US-VAL-02`, `US-PRI-01`, ...) |
| `US-ACC-02` | 1033 s, 55 tool calls, **32 consecutive `browser_stop_video`** calls |
| `US-REF-01` | 20 `browser_evaluate` calls, 11 failed tool calls |
| Planner turn | 29,920 chars of thinking, then 19k chars of content |

---

## 3. Audit findings

Severity: **P0** = causes the reported symptoms directly, **P1** = large accuracy/time cost, **P2** = hygiene.

### P0-1 — Dashboard overrides the "thinking off" setting
- `RunControls.tsx:21` defaults `think` to `true`; `server/index.ts:161` defaults `status.think = true`; both flow into `executeRun({think})`.
- `runner.ts`: `think: opts.think ?? config.runThink` — a boolean from the UI always wins, so `LLM_RUN_THINK=false` in `.env` is **dead config**. The comment in `.env` ("disabled by default") is false in practice.
- Result: a 9B model reasons for 10–59k chars on every turn, including trivial ones like "fill 2 fields and click submit".

### P0-2 — Thinking cap is only enforced as a fallback, and is checked wrongly
- `ollama.ts`: the cap throws only when `!content && toolCalls.length === 0`. Models that emit a little content early (or a tool call after 40k chars) are never cut.
- Cap is a **character** count (`LLM_THINKING_CHAR_CAP=8000`) but the same file shows turns reaching 59k, i.e. the guard either isn't hit (old run before the `.env` change) or content arrived first. No cap exists on the validator or planner path: those have no retry-without-thinking, so the error just skips the validator (`Validator ... skipped`).
- `think: opts.think` (undefined) for the **validator and planner** means Ollama's default, which for qwen3.x is thinking **ON**. `.env` says "the validator still thinks", so this is by design, but it is uncapped in time, and the planner turn burned ~30k chars.
- `num_predict` is never set, so nothing bounds output tokens at the server. Only an after-the-fact char check exists.

### P0-3 — Free-pass video tools allow infinite loops
- `VIDEO_ONLY_TOOLS` never increments `appSteps`. The prompt says "Always call `browser_stop_video` before the final JSON", and when the verdict is not yet produced the model repeats it.
- `US-ACC-02`: 32 identical `browser_stop_video` calls (turns 20–52), each costing a full LLM round-trip plus a screenshot attempt. The only ceiling is `MAX_STEPS * 2 = 60` turns.
- No repeated-identical-call detection exists anywhere.

### P0-4 — Per-turn overhead multiplies the thinking cost
- After **every** tool call, `captureLivePreview` fires an extra `browser_take_screenshot` (up to 2 attempts). That is an additional MCP round-trip per step purely for the dashboard preview.
- Full accessibility snapshots (up to 60,000 chars) are appended each time; only the last 2 are kept, but `isSnapshot` requires `length >= 4000` and a name containing `snapshot` or a YAML-ish header. Results of `browser_evaluate`, `browser_find` or `browser_fill_form` (which embed a page snapshot in Playwright MCP's response) can slip through and stay in context, so prompt size reached 22–33k tokens (e.g. `US-EXP-01` 32,770).
- Larger prompt = slower prompt eval and more thinking per turn, which compounds P0-1.

### P1-1 — Form-validation scenarios are over-served by the generic prompt
- The system prompt demands: video start, video chapter per AC, evidence from snapshot, console check, screenshot on bug, stop video, then JSON. For a form with 3 validation rules that is ~15 tool calls of ceremony; the model deliberates on each (is `show_actions` before navigate? what is the `filename`? which widget type?).
- The brief mandates video ordering in prose; failure of these produces `No open pages available` errors the model then reasons about at length.
- `sanitizeToolArgs` / `retryFillFormAsTextbox` patch symptoms of the model not knowing field types. The model never sees the accessibility roles up front because snapshots are pruned.

### P1-2 — Executor and validator can disagree in costly ways
- `mergeValidation` revises to FAILED on **any** FAILED/ISSUE step, any non-minor missed defect, or any evidence gap on a PASSED verdict. `US-ACC-02`: executor said "success", validator downgraded because the saved file was named `...-fail.png` (a filename heuristic, not evidence).
- The validator sees only 1,500 chars per step (`MAX_DETAIL_CHARS`) while the executor saw up to 60k, so "evidence gap" findings are often artefacts of truncation, not real gaps.
- The validator reads a trace, not the screenshots, so it cannot verify UI text — only whether the executor *quoted* it.

### P1-3 — Context and budget accounting is inconsistent
- `MAX_STEPS` is documented as "browser interactions", but a turn with several tool calls counts as one; hard cap is `MAX_STEPS * 2` turns. `.env.example` says 18, `.env` says 30, brief tells the model the number.
- `num_ctx=131072` on a 12 GB GPU. The README recommends 32K. A 128K KV cache forces slower, partly CPU-offloaded inference regardless of prompt size; this likely explains multi-minute turns.
- Executor is sequential (one scenario at a time) with a fresh `npx @playwright/mcp@latest` process per scenario: `@latest` makes each start do a network version check and makes runs non-reproducible.

### P1-4 — Planner is a single giant call
- Whole spec (up to 300k chars, `trace-lait.md` is 2,887 lines) is sent in one request with thinking default-on. Output JSON of 19k chars follows 30k chars of thinking. No retry, no chunking by epic, no per-scenario cap of ACs.

### P2 — Hygiene / security
- **Credentials committed**: `config/users.json` is tracked in git and contains real-looking passwords for several roles. Rotate them and move to untracked config or env.
- `.env.example` and `.env` have drifted (`MAX_STEPS`, `LLM_THINKING_CHAR_CAP`), and `.env.example` still contains `OPEN_ROUTER_API_KEY=`, unused.
- `events.jsonl` is 4.8 MB, appended token-by-token (every 200 ms flush) with no rotation; the dashboard SSE replays from it.
- Untracked `debug-snap-before.txt` is stray; `init repo.md.bak` is committed.
- `think` is a single global boolean for planner, executor and validator; they need different policies.
- No unit tests for runner/ollama/validator logic (dashboard has tests; `src/` has none).

---

## 4. Fix plan

Ordered by effort-to-impact. Target: median turn < 15 s, thinking < 2k chars on form scenarios, no scenario > 5 min.

### Phase 1 — Stop the bleeding (≈ 1 hour, config + small code)
1. **Make `.env` authoritative.** Replace the `status.think = true` default with `config.runThink`; change the dashboard toggle to three explicit modes: *Executor think* (default off), *Validator think* (default on, capped), *Planner think* (default on, capped). Remove `opts.think ?? config.runThink` so a UI value cannot silently override unless the user flips it.
2. **Hard server-side output bound.** Send `options.num_predict` (e.g. 1,500 when thinking off, 4,000 when on) on every `/api/chat`. Enforce the thinking char cap **unconditionally** (not only when `!content && !toolCalls`), at ~3,000 chars for executor, 8,000 for validator/planner. On cap: abort, retry once with `think:false`, in all three call sites (currently only the executor retries).
3. **Per-tool repeat guard.** In `runScenario`, track consecutive identical `(tool,args)`; after 2 repeats return a synthetic tool result "already done — produce the final JSON now" and, after 3, force the verdict step. Count **video tools toward a separate cap** (e.g. max 6 total) instead of free.
4. **Lower `OLLAMA_NUM_CTX` to 32768** (README's own guidance); add `keep_alive`.

### Phase 2 — Cut per-turn cost (≈ half a day)
5. **Move video bookkeeping out of the LLM.** The orchestrator calls `browser_start_video` before the loop and `browser_stop_video` after it; remove those tools (and `browser_video_show_actions`) from the tool list given to the model. Keep `browser_video_chapter` optional or have the orchestrator emit chapters from AC progress. This removes the stop_video loop class and ~6 turns/scenario.
6. **Decouple the live preview.** Take the screenshot only on `navigate`, `click`, `fill_form`, `press_key`, throttled to ≥ 2 s, fire-and-forget (no `await` in the step path).
7. **Prune by size, not name.** In `prune.ts`, stub *any* tool result > 4k chars older than the last 2 (skip only error text), and truncate fresh results to ~12k chars instead of 60k. Optionally strip the `### Page` snapshot section from `browser_fill_form`/`browser_click` results.
8. **Pin the MCP version** (`@playwright/mcp@<x.y.z>`) and install once; spawn the process directly with `node` instead of `npx` on every scenario.

### Phase 3 — Improve accuracy and the prompt (≈ 1 day)
9. **Scenario-type prompt profiles.** Classify each scenario at planning time (`validation`, `navigation`, `permission`, `crud`) and give the executor a short recipe: for form validation, "snapshot once, submit empty, snapshot, quote error text, fill invalid, quote error, done". Drop the mandatory video/chapter ceremony from the prompt entirely (see 5).
10. **Cache the form map.** After the first snapshot, extract a compact list of `role / name / ref` for interactive elements (≤ 40 lines) and keep that in the prompt instead of the full tree. This removes most of the "which widget is this" deliberation and the `fill_form` type retries.
11. **Make the validator evidence-aware.** Pass the *full* text of the last two snapshots and the final screenshot caption/OCR (or the already-extracted AC quotes), raise `MAX_DETAIL_CHARS`, and drop the filename-based heuristics. Require the executor's JSON to include a verbatim `evidence` quote per AC so the validator checks substring presence deterministically; only fall back to the LLM validator when a quote is missing.
12. **Chunk the planner by epic/section**, one call per epic with a strict per-scenario AC cap, thinking off, JSON-schema `format` in the Ollama request for guaranteed-parseable output.

### Phase 4 — Observability and hygiene (≈ half a day)
13. Log per-turn `thinkingChars`, `promptTokens`, `latencyMs`, and tool name to `run-report.json` trace entries, and show a "slow turn" badge in the dashboard.
14. Rotate `events.jsonl` per run; stop writing `thinkingDelta` to disk (stream only to SSE, store counts).
15. Rotate the credentials in `config/users.json`, remove them from git history, load from untracked `users.local.json`; sync `.env.example`; delete stray files.
16. Add unit tests for `pruneSnapshots`, the repeat guard, the thinking cap, `mergeValidation`, and `normalizeVerdict`.

### Success metrics
| Metric | Today | Target |
|---|---|---|
| Turns > 10k thinking chars | 6% | 0% (cap enforced) |
| Form-validation scenario wall time | 190–1030 s | < 180 s |
| Identical consecutive tool calls | up to 32 | max 2 |
| Prompt tokens at turn 20 | 22–33k | < 12k |
| Validator-only downgrades with no log evidence | observed | 0 |

---

## 5. Caveats
- Numbers above come from the logs currently in `artifacts/`, which include runs made before the latest uncommitted edits to `runner.ts`, `config.ts` and `validator.ts` (`git status` shows them modified). Re-run after Phase 1 to get a clean baseline.
- I did not run the agent; findings are from code and recorded logs. The exact reason for each 20k+ turn (UI toggle vs. validator/planner default thinking) should be confirmed by logging `body.think` per request (Phase 4, item 13).
