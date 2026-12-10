# plan.md — Fixes for the "everything BLOCKED / element not found" round

Evidence: Sprint QA Board run (15 scenarios). Typical errors: `element not found: text "Identité non disponible."`, `click comptes "button"`, `text "CL0105"`, `Too many checkpoints`, plans rejected by the validator.

## Root causes → fixes

| # | Symptom | Root cause | Fix | File(s) |
|---|---|---|---|---|
| 1 | `element not found: text "…"` although text is on screen | Playwright `getByText` is accent/apostrophe/NBSP/punctuation sensitive; model truncates or re-types text; name/role swapped (`comptes "button"`) | **Snap resolver** (last-resort candidate): normalise (NFD, strip accents, lower, unify quotes/NBSP, strip punctuation) and find the smallest visible element containing the needle; interactive-only for click/fill. Page-level normalised text check for `expectVisible/expectText` | `exec/driver.ts` |
| 2 | Plans rejected (`needs target`, wrong `acId`) | Small model drifts from the DSL | Accept **generic browser-MCP syntax** (`browser_click{element}`, `browser_type{element,text}`, `browser_navigate{url}`, `browser_press_key{key}`, `browser_select_option`, `browser_snapshot`, `browser_wait_for{text}`) as aliases; fuzzy `acId`; quoted-name recovery | `exec/dsl.ts` |
| 3 | Model ignores format | Prompt had no examples; only 2 attempts | Few-shot examples in system prompt, error list fed back, **3 attempts** with schema validation | `exec/brain.ts` |
| 4 | Must run all 15 to test one | No scenario selection | **Run NRT** button: hover opens checklist (select all / none / per scenario), `POST /api/run {scenarioIds}`, `executeRun` filters | `RunControls.tsx`, `api.ts`, `server/index.ts`, `workflow.ts` |
| 5 | Storyboard (planner) quality/speed on 9B | Local small model | **OpenRouter free models** for step 1 (spec → scenarios) with local Ollama fallback; JSON validation + retry loop in planner | `llm/openrouter.ts`, `spec/planner.ts`, `config.ts` |
| 6 | "Too many checkpoints" | limit 4 | limit 8 | `exec/runScripted.ts` |

## Tasks
- [x] plan.md
- [x] Snap resolver + normalised text assertions
- [x] MCP-syntax aliases, few-shot prompt, 3 attempts
- [x] Scenario selection API + UI, button renamed **Run NRT**
- [x] OpenRouter planner (needs `OPEN_ROUTER_API_KEY` in `.env`) + fallback + planner JSON retry
- [ ] Re-run on trace-lait with ONE scenario (user) and review `artifacts/plans/*.json`
- [ ] Gap-fill call for ACs the model skips; per-epic planner chunking
- [ ] Rotate credentials in `config/users.json`

## Privacy note
With `OPEN_ROUTER_API_KEY` set, the **spec text and persona descriptions (not passwords)** are sent to OpenRouter for the planner step. Free models may log prompts. Unset the key to stay fully local.

## Round 3 — "expectText → text not found" on US-ACC-01 / US-ACC-02 blocked

Findings from `run-report.json`:
- **Wrong persona**: US-ACC-01 tests the *not-logged-in* access screen ("Identité non disponible."), but the storyboard gave it `compte_non_rattache_1` (logged in). The text can never appear there.
- **Blind assertions**: the model asserted spec texts before reaching the state that shows them (e.g. banner "Demande envoyée…" before submitting the request); a missing text was reported as an app defect.
- **US-ACC-02**: plan rejected — `goto` emitted with `path`/no value.

| Fix | Where | Status |
|---|---|---|
| Diagnosis gate: on a failed assertion the brain sees the real page (map + 1800 chars visible text) and returns `APP_DEFECT` (evidence quoted) or `NOT_REACHED` (+ corrective steps ending with the assertion again). Max `MAX_DIAGNOSES`=4/scenario | `brain.ts`, `runScripted.ts` | Done |
| Unconfirmed failures → `NEEDS_CLARIFICATION`, never FAILED; cached-plan replays stay strict (regression) | `verdict.ts` | Done |
| `goto` accepts `path/href/url/uri`, defaults to `/` | `dsl.ts` | Done |
| Planner rule: persona must match the precondition state (anonymous for the access screen) | `planner.ts` | Done — **re-run Plan to regenerate the backlog** |
| Per-AC persona override / scenario-level "needs login: no" flag | — | Todo |
| Live check of the diagnosis loop on trace-lait | user | Todo |
