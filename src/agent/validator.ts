import { chatSafe as chat } from "../llm/ollama.js";
import { extractJson } from "../llm/extractJson.js";
import { emitEvent } from "../events.js";
import type { Scenario, TraceEntry, ValidationReport } from "../types.js";

const MAX_DETAIL_CHARS = 1_500;

const VALIDATOR_SYSTEM = `You are an independent UAT Step Validator (sub-agent). An executor agent just attempted one test scenario against a live web application. You receive ONLY its logged process: every tool call, its arguments, the outcome and a result excerpt. You have no browser access — you judge from the log alone.

Your job:
1. Step-by-step review: for each logged step, decide whether the intended action actually achieved what the log shows. Verdicts:
   - OK — result excerpt clearly shows the action succeeded.
   - FAILED — the log shows the action errored, was refused, or produced the opposite of the intent.
   - ISSUE — the action "succeeded" but the result contradicts the scenario's expectation.
   - INSUFFICIENT_EVIDENCE — the excerpt is too thin to prove success or failure (e.g. claim without observed text).
2. Login check: if credentials were provided, confirm from the log that the app showed a logged-in workspace for the right role (menus/role badge), not just "no error".
3. Evidence audit per acceptance criterion: does the log contain OBSERVED text/state proving or disproving each AC? Never accept claims.
4. Audit the executor's final verdict: if a FAILED/ISSUE/INSUFFICIENT_EVIDENCE step invalidates a PASSED verdict, say so.

Be strict but fair: absence of evidence is not failure if the step was informational (snapshot, console check). Do not invent requirements beyond the ACs.

Instrumentation setup tools (browser_start_video, browser_video_show_actions, browser_video_chapter) that errored before any page was open are recording noise, not test actions: mark them OK with a short note and never use them as grounds to fail a step or revise the verdict.

Tooling vs scenario failures:
- Errors on recording/preview tools (\`browser_video_show_actions\`, \`browser_take_screenshot\`, \`browser_console_messages\`) or transient "No open pages available" right after startup are infrastructure noise. If the test flow continued normally, mark the step OK and mention the error in the note — never FAILED.
- Only mark FAILED when the error actually blocked the scenario's own intent (navigation failed, form could not be submitted, AC could not be observed).

Respond ONLY with a valid JSON object, no markdown fences:
{
  "steps": [
    { "step": 1, "tool": "browser_click", "verdict": "OK | FAILED | ISSUE | INSUFFICIENT_EVIDENCE", "note": "one short sentence grounded in the log" }
  ],
  "loginVerified": true | false | null,
  "evidenceGaps": ["AC-x: what is claimed but not evidenced"],
  "missedDefects": [{ "title": "...", "severity": "MINOR | MAJOR | CRITICAL", "evidence": "quote from the log" }],
  "agree": true | false,
  "revisedStatus": "PASSED | FAILED | BLOCKED | NEEDS_CLARIFICATION",
  "revisedSeverity": "NONE | MINOR | MAJOR | CRITICAL",
  "rationale": "2-3 sentences"
}
Only set revisedStatus/revisedSeverity when you disagree; otherwise omit them.`;

function renderStep(step: TraceEntry): string {
  const args = JSON.stringify(step.args ?? {});
  const argLine = args.length > 300 ? args.slice(0, 300) + "…" : args;
  const detail = (step.detail ?? step.summary ?? "").slice(0, MAX_DETAIL_CHARS);
  return [
    `Step ${step.step} — ${step.tool} (${step.ok ? "ok" : "ERROR"}, ${step.latencyMs}ms)`,
    `  args: ${argLine}`,
    ...(step.pageUrl ? [`  page: ${step.pageUrl}`] : []),
    `  result: ${detail || "(no result captured)"}`,
  ].join("\n");
}

export async function validateScenarioRun(
  scenario: Scenario,
  personaKey: string,
  trace: TraceEntry[],
  opts: { think?: boolean; signal?: AbortSignal } = {}
): Promise<ValidationReport | undefined> {
  if (!trace.length) return undefined;

  await emitEvent({
    type: "log",
    message: `Validator: reviewing ${trace.length} logged steps for ${scenario.scenarioId}…`,
    at: new Date().toISOString(),
  });

  const userMessage = `SCENARIO ${scenario.scenarioId} — ${scenario.title} (persona: ${personaKey})
Preconditions: ${scenario.preconditions}

ACCEPTANCE CRITERIA:
${scenario.acceptanceCriteria.map((a) => `- ${a.acId}: ${a.requirement}`).join("\n")}

LOGGED PROCESS (every step the executor performed, in order):
${trace.map(renderStep).join("\n\n")}

Review every step and return the validation JSON now.`;

  const { content } = await chat(
    [
      { role: "system", content: VALIDATOR_SYSTEM },
      { role: "user", content: userMessage },
    ],
    [],
    { phase: "run", scenarioId: scenario.scenarioId, step: trace.length + 1, think: opts.think ?? false, signal: opts.signal, format: "json" }
  );

  let raw: any;
  try {
    raw = extractJson(content);
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== "object") return undefined;

  const allowed = new Set(["OK", "ISSUE", "FAILED", "INSUFFICIENT_EVIDENCE"]);
  const steps = (Array.isArray(raw.steps) ? raw.steps : [])
    .map((s: any) => ({
      step: Number(s?.step) || 0,
      tool: String(s?.tool ?? ""),
      verdict: allowed.has(String(s?.verdict)) ? String(s.verdict) : "INSUFFICIENT_EVIDENCE",
      note: String(s?.note ?? ""),
    }))
    .filter((s: any) => s.step > 0);

  const report: ValidationReport = {
    steps,
    loginVerified: typeof raw.loginVerified === "boolean" ? raw.loginVerified : undefined,
    evidenceGaps: Array.isArray(raw.evidenceGaps) ? raw.evidenceGaps.map(String) : [],
    missedDefects: (Array.isArray(raw.missedDefects) ? raw.missedDefects : []).map((d: any) => ({
      title: String(d?.title ?? "Unnamed"),
      severity: ["MINOR", "MAJOR", "CRITICAL"].includes(String(d?.severity)) ? String(d.severity) : "MAJOR",
      evidence: String(d?.evidence ?? ""),
    })),
    agree: raw.agree !== false,
    rationale: String(raw.rationale ?? ""),
  };
  if (["PASSED", "FAILED", "BLOCKED", "NEEDS_CLARIFICATION"].includes(String(raw.revisedStatus))) {
    report.revisedStatus = raw.revisedStatus;
  }
  if (["NONE", "MINOR", "MAJOR", "CRITICAL"].includes(String(raw.revisedSeverity))) {
    report.revisedSeverity = raw.revisedSeverity;
  }
  return report;
}
