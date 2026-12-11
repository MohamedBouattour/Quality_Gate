# PO Agent — Workflow, Audit, Fixes (v2: deterministic executor)

Status: **fix plan implemented.** `tsc` clean, 14 unit/e2e tests pass, live smoke run verified with the real model (qwen3.5:9b).

## 1. Before → After

```mermaid
flowchart LR
  subgraph BEFORE[Before: LLM drives the browser]
    A1[LLM thinks 10-59k chars] --> A2[tool call via Playwright MCP] --> A3[snapshot ≤60k chars back into context] --> A4[extra screenshot] --> A1
    A1 --> A5[LLM writes verdict] --> A6[2nd LLM validates] --> A7[merge]
  end
  subgraph AFTER[After: LLM = brain, code = hands]
    B1[code: isolated context + login] --> B2[code: page map ≤60 elements] --> B3[LLM: strict JSON plan, think off, schema-constrained]
    B3 --> B4[code: validate / normalise / AC coverage gate]
    B4 --> B5[code: Playwright wrapper executes steps]
    B5 -->|action failed ≤2x| B6[code: re-observe] --> B3
    B5 --> B7[code: verdict from assertions]
    B4 --> B8[(plans/ID.json cache)] -.->|rerun: 0 LLM calls| B5
  end
```

| | Before | After |
|---|---|---|
| Who clicks | LLM via MCP tool calls | Deterministic wrapper |
| LLM calls / scenario | 15–55 turns + validator | 1–2 (0 on cached rerun) |
| Verdict | LLM-written, LLM-validated | Computed from assertion results |
| Thinking | UI forced ON, uncapped | OFF by default, hard cap + `num_predict` |
| Video | LLM must call start/stop (32× loop seen) | Context `recordVideo`, LLM never sees it |
| Context | 22–33k tokens, `num_ctx` 131072 | ~700-token prompt (fixture; real pages larger), `num_ctx` 32768 |
| Rerun | Full cost again | Replay saved plan, no LLM |

## 2. Audit findings and status

| # | Sev | Finding | Fix | Status |
|---|---|---|---|---|
| 1 | P0 | UI `think=true` overrode `.env` thinking-off | Server default from `config.runThink`; planner/validator `think:false` default | Done |
| 2 | P0 | Thinking cap conditional; no `num_predict`; only executor retried | Cap unconditional; `num_predict`; `chatSafe()` retries `think:false` in every path | Done |
| 3 | P0 | 32× `browser_stop_video` loop; video tools free | Repeat guard + video cap (legacy); video owned by code (new) | Done |
| 4 | P0 | Screenshot per call, 33k-token prompts, 128K ctx | New engine: no MCP, ~700-token prompt (fixture; real pages larger); `num_ctx` 32768; `keep_alive` | Done |
| 5 | P1 | Generic ceremony prompt, widget-type guessing | Plan DSL + role inference + locator fallback chain (`fill` prefers label/placeholder) | Done |
| 6 | P1 | Validator saw 1.5k chars, downgraded on filename | Verdict computed from recorded assertions; validator unused in default mode | Done |
| 7 | P1 | Planner: giant call, thinking on | `think` off, `format:"json"`, bounded output | Partial — not yet chunked per epic |
| 8 | P1 | `npx @latest` per scenario | `playwright` is a dependency (^1.65.2, not exact-pinned; legacy MCP path still `@latest`), one shared browser, context per scenario | Done |
| 9 | P2 | Credentials committed | `config/users.local.json` preferred + git-ignored | **You must rotate the passwords and purge history** (not done: would rewrite history) |
| 10 | P2 | No tests for `src/` | `src/exec/__tests__` (14 tests incl. e2e on local fixture) | Done |

## 3. New architecture

| Module | Role | LLM? |
|---|---|---|
| `exec/dsl.ts` | Strict step schema (`PLAN_JSON_SCHEMA` → Ollama `format`) + `validatePlan` (reject unknown ops, infer roles, drop bad `expectText` targets, require `acId`) | no |
| `exec/observe.ts` | Page map: role / name / flags, alerts, headings | no |
| `exec/brain.ts` | Plan / re-plan prompts, 1 retry with validator errors, AC coverage gate | **yes (only place)** |
| `exec/driver.ts` | Context-per-scenario, locator chain, `executeStep`, video, console/5xx capture | no |
| `exec/auth.ts` | Generic login + cached `storageState` per persona | no |
| `exec/verdict.ts` | `computeVerdict` (pure function) | no |
| `exec/runScripted.ts` | Orchestration, plan cache, dashboard events (same contract) | no |

DSL: actions `goto fill click select check press`; assertions `expectVisible expectHidden expectText expectNoText expectUrl expectValue expectCount expectEnabled` (each carries `acId` + severity); control `checkpoint`.

## 4. Measured (live smoke, local form fixture, real model)

| Run | Result | LLM calls | Wall time |
|---|---|---|---|
| Cold, model load | — | 2 | 268 s (model load dominated) |
| Warm, fresh plan | PASSED, 3/3 AC | 1 | 27 s |
| Cached plan | PASSED, 3/3 AC | **0** | **1.9 s** |
| Previous agent (real app, login, multi-page) | FAILED/BLOCKED | 14–55 turns | 190–1033 s |

**Not like-for-like:** the new numbers are a 3-field local fixture with no login; the old numbers are real-app scenarios. Expect larger prompts (60-element maps) and longer runs on real pages.

## 5. Known limits (honest list)

- The 9B model sometimes omits an AC in the plan even after one corrective retry → verdict `NEEDS_CLARIFICATION` (not a false pass). Not cached. Next step: a "gap-fill" call for missing ACs only, or a larger model for planning.
- Plan quality was the main failure source in testing: the model asserted text on an input (false FAIL). Mitigated deterministically (target dropped → page-level text check, plus fallback in the driver), but expect more such cases on real apps — review `artifacts/plans/*.json` after the first run.
- Not yet run against the real trace-lait app (needs your credentials/network); login is a generic heuristic and may need a per-app recipe.
- Planner (spec → scenarios) is still a single call; chunk per epic for large specs.
- Parallel scenario execution is possible (context-per-scenario) but not enabled: one local GPU serialises LLM calls; only worthwhile for cached replays.
- Dashboard toggle still shows one "Thinking" switch; it no longer affects the deterministic executor.
- Run tests from PowerShell/cmd, not Git Bash (drive-letter case breaks vitest on Windows).

- Only PASSED plans are cached (a FAILED plan could be a plan-quality false failure). Still review `artifacts/plans/*.json` before trusting them.
- **False passes are possible**: with no validator, a weak assertion (e.g. `expectVisible` on the submit button) can pass an AC. Next: gate that quoted text in an AC must appear in an assertion `value`.
- Repair and checkpoint paths are implemented but have no test and no live exercise.
- `.env` `OLLAMA_NUM_CTX` was lowered to 32768 in this workspace; other machines must do the same.

## 6. Next steps

1. Run `po-agent run` on trace-lait, review generated `artifacts/plans/`, commit the good ones.
2. Rotate credentials in `config/users.json`; move to `users.local.json`.
3. Add gap-fill call + per-epic planner chunking.
4. Add `expectNoConsoleErrors` / network assertions and a per-app login recipe if the heuristic fails.
