import type { ACResult, Defect, Scenario, ScenarioStatus, Severity, Verdict } from "../types.js";

/** Outcome of one executed step (deterministic, no LLM involved). */
export interface StepResult {
  stepId: string;
  op: string;
  kind: "action" | "assert" | "control";
  description: string;
  ok: boolean;
  acId?: string;
  severity?: "MINOR" | "MAJOR" | "CRITICAL";
  expected?: string;
  actual?: string;
  message: string;
  screenshot?: string;
  pageUrl?: string;
  /** Assertion failures: true/undefined = confirmed defect; false = could not confirm the page was in the right state. */
  confirmed?: boolean;
  /** Passed by MEANING, not by exact text: what the page actually shows (verbatim). Reported to the PO as a wording difference. */
  equivalent?: string;
}

export interface VerdictInput {
  scenario: Scenario;
  personaKey: string;
  results: StepResult[];
  /** Set when execution stopped on an action/login failure or repair budget exhaustion. */
  blockedReason?: string;
  consoleErrors: string[];
  serverErrors: string[];
  failureScreenshot?: string;
}

const RANK: Record<Severity, number> = { NONE: 0, MINOR: 1, MAJOR: 2, CRITICAL: 3 };

/**
 * Compute the verdict from recorded assertion results. Rules (stable, testable):
 *  - AC passes iff it has >=1 assertion and all of them passed
 *  - any failed assertion  -> FAILED
 *  - action failure/blocked and no failed assertion -> BLOCKED
 *  - all ACs pass          -> PASSED
 *  - otherwise (ACs without assertions) -> NEEDS_CLARIFICATION
 */
export function computeVerdict(inp: VerdictInput): Verdict {
  const { scenario, results } = inp;
  const asserts = results.filter((r) => r.kind === "assert");

  const acResults: ACResult[] = scenario.acceptanceCriteria.map((ac) => {
    const mine = asserts.filter((r) => r.acId === ac.acId);
    if (!mine.length) {
      return { acId: ac.acId, requirement: ac.requirement, passed: false, expected: ac.requirement, actual: inp.blockedReason ? `Not verified: ${inp.blockedReason}` : "No assertion covered this criterion." };
    }
    const failed = mine.filter((r) => !r.ok);
    return {
      acId: ac.acId,
      requirement: ac.requirement,
      passed: failed.length === 0,
      expected: mine.map((r) => r.expected ?? r.description).join(" ; "),
      actual: failed.length ? failed.map((r) => r.actual ?? r.message).join(" ; ") : mine.map((r) => r.actual ?? "ok").join(" ; "),
      timestampHint: mine[0].stepId,
    };
  });

  const failedAll = asserts.filter((r) => !r.ok);
  const failedAsserts = failedAll.filter((r) => r.confirmed !== false);
  const unconfirmed = failedAll.filter((r) => r.confirmed === false);
  const covered = acResults.filter((a) => a.actual !== "No assertion covered this criterion." && !a.actual.startsWith("Not verified"));
  const allPassed = acResults.every((a) => a.passed);

  let status: ScenarioStatus;
  if (failedAsserts.length) status = "FAILED";
  else if (inp.blockedReason) status = "BLOCKED";
  else if (unconfirmed.length) status = "NEEDS_CLARIFICATION";
  else if (allPassed) status = "PASSED";
  else status = "NEEDS_CLARIFICATION";

  let severity: Severity = "NONE";
  if (status !== "PASSED") severity = status === "BLOCKED" || status === "NEEDS_CLARIFICATION" ? "MAJOR" : "MINOR";
  for (const f of failedAsserts) {
    const sev = (f.severity ?? "MAJOR") as Severity;
    if (RANK[sev] > RANK[severity]) severity = sev;
  }
  if (status === "FAILED" && inp.serverErrors.length) severity = "CRITICAL";

  const executed = results.filter((r) => r.kind !== "control");
  const defects: Defect[] = failedAsserts.map((f) => {
    const idx = executed.indexOf(f);
    return {
      title: `${f.acId}: ${f.description}`.slice(0, 140),
      stepsToReproduce: executed.slice(0, idx + 1).map((r, i) => `${i + 1}. ${r.description}`),
      expected: f.expected ?? f.description,
      actual: f.actual ?? f.message,
      consoleOrNetworkErrors: [...inp.serverErrors, ...inp.consoleErrors].slice(0, 5),
    };
  });

  const passedCount = acResults.filter((a) => a.passed).length;
  const score = acResults.length ? Math.round((passedCount / acResults.length) * 100) : 0;
  const reworded = asserts.filter((r) => r.ok && r.equivalent);
  const wordingNotes = reworded.map(
    (r) => `Wording differs from spec (accepted, same meaning) — ${r.acId}: spec «${(r.expected ?? "").replace(/^page contains "|"$/g, "")}», app shows «${r.equivalent}». Align the spec or the UI copy.`
  );
  const summary =
    status === "PASSED"
      ? `All ${acResults.length} acceptance criteria verified by ${asserts.length} deterministic assertions${reworded.length ? ` (${reworded.length} matched by meaning, wording differs)` : ""}.`
      : status === "FAILED"
        ? `${failedAsserts.length} assertion(s) failed (${passedCount}/${acResults.length} criteria met): ${failedAsserts.slice(0, 2).map((f) => `${f.acId} — ${f.actual ?? f.message}`).join(" | ")}`
        : unconfirmed.length && status === "NEEDS_CLARIFICATION"
          ? `Could not confirm a defect: the agent never reached the state needed to verify ${unconfirmed.map((u) => u.acId).join(", ")} (${unconfirmed[0].actual ?? unconfirmed[0].message}).`
        : status === "BLOCKED"
          ? `Execution blocked: ${inp.blockedReason}. ${covered.length}/${acResults.length} criteria were evaluated.`
          : `${acResults.length - covered.length} criterion(s) had no assertion; the spec or generated plan needs clarification.`;

  return {
    scenarioId: scenario.scenarioId,
    epic: scenario.epic,
    title: scenario.title,
    personaUsed: inp.personaKey,
    status,
    severity,
    specCompatibilityScore: score,
    summary,
    acceptanceCriteriaResults: acResults,
    defects,
    artifacts: {
      videoFile: `${scenario.scenarioId}.webm`,
      failureScreenshot: status === "PASSED" ? undefined : inp.failureScreenshot,
    },
    poRecommendations: [
      ...wordingNotes,
      ...(status === "PASSED"
        ? []
        : status === "BLOCKED"
          ? ["Investigate why the scripted step could not run (selector drift, app down, login). Re-run to regenerate the plan."]
          : status === "NEEDS_CLARIFICATION"
            ? ["Clarify the acceptance criteria so each can be expressed as an observable assertion."]
            : ["Review the failing assertions against the spec; confirm whether it is an app defect or a spec ambiguity."]),
    ],
  };
}
