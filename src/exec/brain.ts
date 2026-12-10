import { chatSafe } from "../llm/ollama.js";
import { emitEvent } from "../events.js";
import { extractJson } from "../llm/extractJson.js";
import { PLAN_JSON_SCHEMA, validatePlan, type Plan, type Step } from "./dsl.js";
import { renderObservation, type PageObservation } from "./observe.js";
import type { Persona, Scenario } from "../types.js";
import type { StepResult } from "./verdict.js";

const SYSTEM = `You are the planning brain of a deterministic UAT test runner. You do NOT operate a browser.
You output ONE JSON object: {"scenarioId": string, "steps": Step[]}. Deterministic code executes the steps.

STEP FORMAT
{"id":"s1","op":<op>,"description":"<human readable>","target":{"by":"role|label|placeholder|text|testid","name":"<copied from PAGE MAP>","role":"<needed when by=role>"},"value":"...","acId":"AC-1","severity":"MINOR|MAJOR|CRITICAL"}
ACTIONS: goto(value=url or path), fill(target,value), click(target), select(target,value), check(target,checked), press(value=key[,target]).
ASSERTIONS (must carry acId): expectVisible(target), expectHidden(target), expectText(value[,target][,match=contains|equals]), expectUrl(url), expectValue(target,value), expectCount(target,count), expectEnabled(target,enabled).
CONTROL: checkpoint — put it LAST when later steps depend on a page you have not seen yet (after navigation); you will then receive the new PAGE MAP.

EXAMPLE (login already done; page map shows textbox "Adresse e-mail", button "Envoyer", alert "Champ requis")
{"scenarioId":"X","steps":[
 {"id":"s1","op":"click","description":"Submit empty form","target":{"by":"role","role":"button","name":"Envoyer"}},
 {"id":"s2","op":"expectText","description":"Required message shown","value":"Champ requis","acId":"AC-1","severity":"MAJOR"},
 {"id":"s3","op":"fill","description":"Enter e-mail","target":{"by":"label","name":"Adresse e-mail"},"value":"a@b.co"}]}
Generic browser-MCP style is also accepted: {"op":"browser_click","element":"Envoyer"}, {"op":"browser_type","element":"Adresse e-mail","text":"a@b.co"}, {"op":"browser_navigate","url":"/x"}, {"op":"browser_press_key","key":"Enter"}.
Copy visible text EXACTLY (accents, apostrophes). Prefer short, distinctive fragments of messages for expectText. Placeholders like JJ/MM/AAAA, DD/MM/YYYY, XXX are formats, not text: assert only the fixed part (e.g. "Demande envoyée le").

RULES
1. Use ONLY element names that appear in the PAGE MAP. Copy them exactly. Never invent selectors, ids or css.
2. Every acceptance criterion needs at least one expect* step carrying its acId. Assert the exact observable text from the criterion.
3. No waits/sleeps: assertions auto-wait. Do not log in (already done). Max 25 steps.
4. expectText: omit target to search the whole page (preferred for error/success messages); if you give a target it must be the MESSAGE element (by=text), never an input. To check a field's content use expectValue.
5. Decide per criterion: (a) ON-ARRIVAL text (what a screen shows when opened) -> assert immediately, no form actions; (b) RESULT of an action ("Demande envoyée", "Enregistré", "le bouton devient", "après validation", success/error after submit) -> FIRST perform the action (choose options, fill required fields with valid data from the PAGE MAP, click the submit button), THEN assert. Never assert a result message without the action that produces it.
6. Validation tests: perform the action that triggers the rule, then expectText/expectVisible on the message.
7. severity: CRITICAL = core flow/security broken, MAJOR = criterion fails, MINOR = copy/cosmetic.
8. Output JSON only.`;

export interface BrainContext {
  scenario: Scenario;
  personaKey: string;
  persona: Persona;
  appBaseUrl: string;
  signal?: AbortSignal;
}

export interface BrainResult {
  plan?: Plan;
  errors: string[];
  llmCalls: number;
}

function brief(ctx: BrainContext): string {
  const { scenario: s } = ctx;
  return `SCENARIO ${s.scenarioId}: ${s.title}
Epic: ${s.epic}
Persona: ${ctx.personaKey}${ctx.persona.email ? " (already logged in)" : " (anonymous, not logged in)"}${ctx.persona.description ? ` — ${String(ctx.persona.description)}` : ""}
Preconditions: ${s.preconditions}
App base URL: ${ctx.appBaseUrl}
ACCEPTANCE CRITERIA:
${s.acceptanceCriteria.map((a) => `- ${a.acId}: ${a.requirement}`).join("\n")}`;
}

async function ask(userMsg: string, ctx: BrainContext, requireAcs: string[] = []): Promise<BrainResult> {
  const validAcIds = ctx.scenario.acceptanceCriteria.map((a) => a.acId);
  let errors: string[] = [];
  let calls = 0;
  let extra = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    calls++;
    const { content } = await chatSafe(
      [
        { role: "system", content: SYSTEM },
        { role: "user", content: userMsg + extra },
      ],
      [],
      { phase: "run", scenarioId: ctx.scenario.scenarioId, step: 0, think: false, format: PLAN_JSON_SCHEMA, numPredict: 3000, signal: ctx.signal }
    );
    let raw: unknown;
    try {
      raw = extractJson(content);
    } catch {
      errors = ["Output was not valid JSON."];
      extra = `\n\nYour previous output was not valid JSON. Output ONLY the JSON object.`;
      continue;
    }
    const v = validatePlan(raw, ctx.scenario.scenarioId, validAcIds);
    if (v.ok && v.plan) {
      // Coverage gate: every required AC must be proven by at least one assertion.
      const covered = new Set(v.plan.steps.filter((s) => s.acId).map((s) => s.acId));
      const missing = requireAcs.filter((id) => !covered.has(id));
      if (!missing.length || attempt === 2) return { plan: v.plan, errors: [], llmCalls: calls };
      v.errors = [`No expect* step covers ${missing.join(", ")}. Every acceptance criterion needs at least one assertion with its acId.`];
    } else if (v.ok) v.errors = ["empty plan"];
    errors = v.errors;
    await emitEvent({ type: "log", message: `Plan rejected (${ctx.scenario.scenarioId}, attempt ${attempt + 1}): ${v.errors.slice(0, 3).join("; ")}`, at: new Date().toISOString() });
    extra = `\n\nYour previous plan was REJECTED by the validator:\n- ${v.errors.slice(0, 8).join("\n- ")}\nFix these and output the full JSON again.`;
  }
  return { errors, llmCalls: calls };
}

/** Initial plan from the scenario + the first deterministic page map. */
export function generatePlan(ctx: BrainContext, obs: PageObservation): Promise<BrainResult> {
  return ask(`${brief(ctx)}\n\nPAGE MAP (current page, deterministic):\n${renderObservation(obs)}\n\nProduce the plan JSON.`, ctx, ctx.scenario.acceptanceCriteria.map((a) => a.acId));
}

/** Continue after a checkpoint, or repair after a failed step, using a fresh page map. */
export function continuePlan(
  ctx: BrainContext,
  obs: PageObservation,
  done: StepResult[],
  remainingAcIds: string[],
  failure?: { step: Step; result: StepResult }
): Promise<BrainResult> {
  const history = done
    .filter((r) => r.kind !== "control")
    .slice(-12)
    .map((r) => `${r.ok ? "OK  " : "FAIL"} ${r.op}: ${r.description}${r.ok ? "" : ` -> ${r.message}`}`)
    .join("\n");
  const why = failure
    ? `\nThe step "${failure.step.description}" (${failure.step.op}) FAILED: ${failure.result.message}. Re-plan from the current page: emit the corrected remaining steps only (do not repeat steps that already succeeded).`
    : `\nContinue from the current page: emit only the remaining steps.`;
  return ask(
    `${brief(ctx)}\n\nPROGRESS SO FAR:\n${history || "(none)"}${why}\nACs still needing an assertion: ${remainingAcIds.join(", ") || "none (re-assert failed ones)"}\n\nPAGE MAP (current page, deterministic):\n${renderObservation(obs)}\n\nProduce the JSON plan for the remaining steps.`,
    ctx
  );
}


// ---------------------------------------------------------------------------
// Diagnosis: a failed assertion is NOT automatically an app defect. The brain
// looks at the real page (map + visible text) and decides.
// ---------------------------------------------------------------------------
const DIAG_SYSTEM = `You are a skeptical Product Owner reviewing a FAILED check in a UAT run. You see the real current page (page map + visible text).
Answer TWO factual questions first, then give the diagnosis. JSON only:
{"preconditionMet":true|false,"onRightScreen":true|false,"diagnosis":"APP_DEFECT"|"NOT_REACHED"|"PRECONDITION_NOT_MET","reason":"<1 sentence>","evidence":"<verbatim text from VISIBLE TEXT/PAGE MAP>","steps":[Step...]}
- preconditionMet: does the account/data state shown on the page match the scenario PRECONDITIONS exactly? (e.g. precondition "account with no known identity" vs page "COMPTE NON RATTACHÉ, Nouveau Compte 2" = a known user -> false; precondition "unattached account" vs page shows "CENTRE DE COLLECTE · CL0320" -> false)
- onRightScreen: is this the screen/state where the criterion's text should be visible?
Code derives: preconditionMet=false -> PRECONDITION_NOT_MET; onRightScreen=false -> NOT_REACHED (give steps); both true -> APP_DEFECT.

- NOT_REACHED: the page is not in the state the criterion needs (wrong screen, login page, menu not opened, form not submitted, data not selected, modal closed). Provide "steps" that navigate/act to reach the state (use only names from the PAGE MAP, same step format as the planner, MCP-style also accepted) and END with the expect* step again (same acId) — you may adjust its value to a shorter exact fragment. Never repeat steps that already succeeded.
- APP_DEFECT: the page IS the right screen/state for the criterion, and the expected text/element is genuinely absent or different. "evidence" must quote what is displayed instead. "steps" = [].
- PRECONDITION_NOT_MET: the persona/test data can NEVER show this state, whatever you click (e.g. the scenario needs an unattached account but the page shows the account already attached to a centre; it needs "no known identity" but the account is a known user). "evidence" must quote what proves it. "steps" = [].
When unsure whether the state was reached, choose NOT_REACHED. Output JSON only.

STEP FORMAT: {"id","op","description","target":{"by","name","role"},"value","acId","severity"}; ops: goto fill click select check press expectVisible expectHidden expectText expectUrl expectValue expectCount expectEnabled checkpoint.`;

export interface Diagnosis {
  diagnosis: "APP_DEFECT" | "NOT_REACHED" | "PRECONDITION_NOT_MET";
  reason: string;
  evidence: string;
  steps: Step[];
}

export const DIAG_JSON_SCHEMA = {
  type: "object",
  properties: {
    preconditionMet: { type: "boolean" },
    onRightScreen: { type: "boolean" },
    diagnosis: { type: "string", enum: ["APP_DEFECT", "NOT_REACHED", "PRECONDITION_NOT_MET"] },
    reason: { type: "string" },
    evidence: { type: "string" },
    steps: PLAN_JSON_SCHEMA.properties.steps,
  },
  required: ["preconditionMet", "onRightScreen", "diagnosis", "reason", "evidence", "steps"],
} as const;

/** Pure, testable: validate untrusted diagnosis JSON. */
export function parseDiagnosis(raw: any, scenarioId: string, acIds: string[]): { ok: true; value: Diagnosis } | { ok: false; errors: string[] } {
  if (!raw || typeof raw !== "object") return { ok: false, errors: ["not an object"] };
  // Deterministic derivation from the two factual answers (they override the free-form label).
  let d = String(raw.diagnosis ?? "").toUpperCase();
  if (raw.preconditionMet === false) d = "PRECONDITION_NOT_MET";
  else if (raw.onRightScreen === false) d = "NOT_REACHED";
  else if (raw.preconditionMet === true && raw.onRightScreen === true) d = "APP_DEFECT";
  if (d !== "APP_DEFECT" && d !== "NOT_REACHED" && d !== "PRECONDITION_NOT_MET")
    return { ok: false, errors: ['diagnosis must be "APP_DEFECT", "NOT_REACHED" or "PRECONDITION_NOT_MET"'] };
  const base = { reason: String(raw.reason ?? ""), evidence: String(raw.evidence ?? "") };
  if (d === "APP_DEFECT" || d === "PRECONDITION_NOT_MET") return { ok: true, value: { diagnosis: d, ...base, steps: [] } };
  const v = validatePlan({ steps: raw.steps }, scenarioId, acIds);
  if (!v.ok || !v.plan) return { ok: false, errors: v.errors };
  return { ok: true, value: { diagnosis: d, ...base, steps: v.plan.steps } };
}

export async function diagnoseFailure(
  ctx: BrainContext,
  obs: PageObservation,
  done: StepResult[],
  failed: { step: Step; result: StepResult }
): Promise<{ diagnosis?: Diagnosis; errors: string[]; llmCalls: number }> {
  const acIds = ctx.scenario.acceptanceCriteria.map((a) => a.acId);
  const history = done
    .filter((r) => r.kind !== "control")
    .slice(-10)
    .map((r) => `${r.ok ? "OK  " : "FAIL"} ${r.op}: ${r.description}`)
    .join("\n");
  const user = `${brief(ctx)}

STEPS SO FAR:
${history || "(none)"}

FAILED CHECK: ${failed.step.op} — ${failed.step.description}
expected: ${failed.result.expected ?? failed.step.value ?? ""}
observed: ${failed.result.actual ?? failed.result.message}

CURRENT PAGE (deterministic):
${renderObservation(obs, true)}

Diagnose now.`;
  let errors: string[] = [];
  let calls = 0;
  let extra = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    calls++;
    const { content } = await chatSafe(
      [
        { role: "system", content: DIAG_SYSTEM },
        { role: "user", content: user + extra },
      ],
      [],
      { phase: "run", scenarioId: ctx.scenario.scenarioId, step: 0, think: false, format: DIAG_JSON_SCHEMA, numPredict: 2500, signal: ctx.signal }
    );
    try {
      const p = parseDiagnosis(extractJson(content), ctx.scenario.scenarioId, acIds);
      if (p.ok) return { diagnosis: p.value, errors: [], llmCalls: calls };
      errors = p.errors;
    } catch {
      errors = ["not valid JSON"];
    }
    extra = `\n\nYour previous answer was rejected: ${errors.slice(0, 4).join("; ")}. Output corrected JSON only.`;
  }
  return { errors, llmCalls: calls };
}


// ---------------------------------------------------------------------------
// Precondition gate (one small call after login): can this test even start?
// ---------------------------------------------------------------------------
const PRE_SYSTEM = `You check whether a UAT test can even start. Compare the scenario PRECONDITIONS with what the page shows about the CURRENT ACCOUNT and its state. Answer JSON only: {"met": true|false, "evidence": "<verbatim page text about the account/state>", "reason": "<1 sentence>"}. "met" is true only if the page clearly shows the precondition state. A different account state (attached vs unattached, wrong role, wrong centre) => false. Being on a different page/menu is NOT a reason for false (navigation is allowed).`;

export async function checkPreconditions(ctx: BrainContext, obs: PageObservation): Promise<{ met: boolean; evidence: string; reason: string } | null> {
  const page = `URL: ${obs.url}\nTITLE: ${obs.title}\nHEADINGS: ${obs.headings.join(" | ")}\nTEXT: ${obs.textSnippet.slice(0, 900)}`;
  try {
    const { content } = await chatSafe(
      [
        { role: "system", content: PRE_SYSTEM },
        { role: "user", content: `PERSONA: ${ctx.personaKey}${ctx.persona.description ? ` — ${String(ctx.persona.description)}` : ""}\nPRECONDITIONS: ${ctx.scenario.preconditions}\nPAGE:\n${page}` },
      ],
      [],
      {
        phase: "run",
        scenarioId: ctx.scenario.scenarioId,
        step: 0,
        think: false,
        numPredict: 400,
        signal: ctx.signal,
        format: { type: "object", properties: { met: { type: "boolean" }, evidence: { type: "string" }, reason: { type: "string" } }, required: ["met", "evidence", "reason"] },
      }
    );
    const raw = extractJson(content);
    if (typeof raw?.met !== "boolean") return null;
    return { met: raw.met, evidence: String(raw.evidence ?? ""), reason: String(raw.reason ?? "") };
  } catch {
    return null; // the gate is advisory: never block on its own failure
  }
}
