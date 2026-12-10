import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "../config.js";
import { emitEvent } from "../events.js";
import { saveLiveFrame } from "../agent/runner.js";
import { ensureLoggedIn } from "./auth.js";
import { checkPreconditions, continuePlan, diagnoseFailure, generatePlan, type BrainContext } from "./brain.js";
import { executeStep, openSession, type ScenarioSession } from "./driver.js";
import { validatePlan, type Plan, type Step } from "./dsl.js";
import { observePage } from "./observe.js";
import { computeVerdict, type StepResult } from "./verdict.js";
import type { Scenario, ScenarioRun, TraceEntry, UsersFile } from "../types.js";

const now = () => new Date().toISOString();

function scenarioHash(s: Scenario): string {
  return crypto
    .createHash("sha1")
    .update(JSON.stringify([s.title, s.persona, s.preconditions, s.acceptanceCriteria, config.appBaseUrl]))
    .digest("hex")
    .slice(0, 12);
}

const planFile = (id: string) => path.join(config.plansDir, `${id.replace(/[^\w.-]/g, "_")}.json`);

interface CachedPlan {
  scenarioId: string;
  hash: string;
  model: string;
  generatedAt: string;
  steps: Step[];
}

async function loadCachedPlan(s: Scenario): Promise<Plan | null> {
  if (!config.reuseCachedPlans) return null;
  try {
    const c = JSON.parse(await fs.readFile(planFile(s.scenarioId), "utf8")) as CachedPlan;
    if (c.hash !== scenarioHash(s)) return null;
    const v = validatePlan({ steps: c.steps }, s.scenarioId, s.acceptanceCriteria.map((a) => a.acId));
    return v.ok ? v.plan! : null;
  } catch {
    return null;
  }
}

async function savePlan(s: Scenario, steps: Step[]): Promise<void> {
  await fs.mkdir(config.plansDir, { recursive: true });
  const c: CachedPlan = { scenarioId: s.scenarioId, hash: scenarioHash(s), model: config.model, generatedAt: now(), steps };
  await fs.writeFile(planFile(s.scenarioId), JSON.stringify(c, null, 2), "utf8");
}

export interface ScriptedOptions {
  headed?: boolean;
  signal?: AbortSignal;
}

/**
 * Deterministic executor:
 *   login (code) -> discover page map (code) -> LLM emits strict JSON plan (brain)
 *   -> wrapper executes every step (code) -> verdict computed from assertions (code)
 * The LLM never calls tools, never sees raw HTML and never writes the verdict.
 */
export async function runScenarioScripted(scenario: Scenario, users: UsersFile, opts: ScriptedOptions = {}): Promise<ScenarioRun> {
  const t0 = Date.now();
  const personaKey = users.roles[scenario.persona] ? scenario.persona : Object.keys(users.roles)[0];
  const persona = users.roles[personaKey];
  await emitEvent({ type: "scenario-start", scenarioId: scenario.scenarioId, title: scenario.title, persona: personaKey, at: now() });

  const results: StepResult[] = [];
  const trace: TraceEntry[] = [];
  const executedSteps: Step[] = [];
  let seq = 0;
  let llmCalls = 0;
  let repairs = 0;
  let diagnoses = 0;
  const seenCorrections = new Set<string>();
  const failedActions = new Set<string>();
  let checkpoints = 0;
  let planSource: "cache" | "llm" = "llm";
  let blockedReason: string | undefined;
  let session: ScenarioSession | null = null;
  let failureScreenshot: string | undefined;

  const record = async (r: StepResult, latencyMs: number, args: Record<string, unknown>) => {
    seq++;
    results.push(r);
    trace.push({
      step: seq,
      tool: r.op,
      args,
      ok: r.ok,
      latencyMs,
      summary: r.message.slice(0, 120),
      detail: [r.description, r.expected && `expected: ${r.expected}`, r.actual && `actual: ${r.actual}`].filter(Boolean).join(" | ").slice(0, 1500),
      pageUrl: r.pageUrl,
    });
    await emitEvent({ type: "tool-call", scenarioId: scenario.scenarioId, step: seq, tool: r.op, ok: r.ok, latencyMs, summary: `${r.op} → ${r.message}`.slice(0, 160), at: now() });
    if (session && r.kind !== "control") {
      try {
        const buf = await session.page.screenshot({ type: "jpeg", quality: 55 });
        await saveLiveFrame(buf, "jpg", { scenarioId: scenario.scenarioId, title: scenario.title, persona: personaKey, step: seq, tool: r.op, pageUrl: r.pageUrl, at: now() });
      } catch {
        /* preview is best effort */
      }
    }
  };

  try {
    if (scenario.skipReason) throw new BlockedError(`Not executable: ${scenario.skipReason}`);
    session = await openSession(scenario.scenarioId, personaKey, opts.headed ?? !config.headless, true);
    const login = await ensureLoggedIn(session, persona, personaKey);
    await record(
      { stepId: "login", op: "login", kind: "action", description: `Log in as ${personaKey}`, ok: login.ok, message: login.message, pageUrl: session.page.url() },
      0,
      { persona: personaKey }
    );
    if (!login.ok) throw new BlockedError(`Login failed: ${login.message}`);

    const ctx: BrainContext = { scenario, personaKey, persona, appBaseUrl: config.appBaseUrl, signal: opts.signal };
    const acIds = scenario.acceptanceCriteria.map((a) => a.acId);

    // 1) cached plan (pure regression run, zero LLM calls) or fresh LLM plan
    let plan = await loadCachedPlan(scenario);
    if (plan) planSource = "cache";
    else {
      const obs = await observePage(session.page);
      if (config.precheck) {
        const pre = await checkPreconditions(ctx, obs);
        llmCalls++;
        await emitEvent({ type: "log", message: `${scenario.scenarioId}: precondition ${pre ? (pre.met ? "met" : "NOT met") : "check skipped"}${pre ? ` — ${pre.reason}` : ""}`.slice(0, 240), at: now() });
        if (pre && !pre.met) {
          throw new BlockedError(`Precondition not met: ${pre.reason} (page shows: ${pre.evidence.slice(0, 160)}). Fix the test data or the scenario persona.`);
        }
      }
      const gen = await generatePlan(ctx, obs);
      llmCalls += gen.llmCalls;
      if (!gen.plan) throw new BlockedError(`LLM could not produce a valid plan: ${gen.errors.slice(0, 3).join("; ")}`);
      plan = gen.plan;
    }
    if (config.planOnly) {
      await fs.mkdir(config.plansDir, { recursive: true });
      await fs.writeFile(planFile(scenario.scenarioId).replace(/\.json$/, ".draft.json"), JSON.stringify(plan, null, 2), "utf8");
      throw new BlockedError(`PLAN_ONLY mode: plan with ${plan.steps.length} steps saved for review, nothing executed.`);
    }

    // 2) execute; on failed ACTION or checkpoint, re-observe and ask the brain for the rest
    let queue: Step[] = [...plan.steps];
    let guard = 0;
    while (queue.length) {
      if (opts.signal?.aborted) throw new BlockedError("Run stopped by user.");
      if (++guard > 120) throw new BlockedError("Safety cap: too many executed steps.");
      const step = queue.shift()!;

      if (step.op === "checkpoint") {
        await record({ stepId: step.id, op: "checkpoint", kind: "control", description: "Re-observe page", ok: true, message: "checkpoint" }, 0, {});
        if (++checkpoints > 8) throw new BlockedError("Too many checkpoints.");
        const remaining = acIds.filter((id) => !results.some((r) => r.kind === "assert" && r.ok && r.acId === id));
        const next = await continuePlan(ctx, await observePage(session.page), results, remaining);
        llmCalls += next.llmCalls;
        if (!next.plan) throw new BlockedError(`LLM could not continue the plan: ${next.errors.slice(0, 3).join("; ")}`);
        queue = [...next.plan.steps];
        continue;
      }

      const ts = Date.now();
      const r = await executeStep(session.page, step, config.appBaseUrl, scenario.scenarioId);
      await record(r, Date.now() - ts, { op: step.op, target: step.target, value: step.value, url: step.url, acId: step.acId });
      if (r.ok) {
        executedSteps.push(step);
        continue;
      }
      if (r.kind === "assert") {
        // A failed assertion is only a DEFECT if the page was in the right state. Let the brain look at the
        // real page and decide: APP_DEFECT (confirmed) vs NOT_REACHED (re-plan the navigation).
        if (planSource === "cache") {
          r.confirmed = true; // regression replay: a failing assertion is a regression
          executedSteps.push(step);
          continue;
        }
        if (diagnoses >= config.maxDiagnoses) {
          r.confirmed = false;
          continue;
        }
        diagnoses++;
        const d = await diagnoseFailure(ctx, await observePage(session.page), results, { step, result: r });
        llmCalls += d.llmCalls;
        if (!d.diagnosis) {
          r.confirmed = false;
          continue;
        }
        if (d.diagnosis.diagnosis === "PRECONDITION_NOT_MET") {
          // Test data / persona cannot exhibit this state: not an app defect, not the agent's fault.
          r.confirmed = false;
          throw new BlockedError(
            `Precondition not met for ${step.acId}: ${d.diagnosis.reason} (page shows: ${d.diagnosis.evidence.slice(0, 200)}). Fix the test data or the scenario persona.`
          );
        }
        if (d.diagnosis.diagnosis === "APP_DEFECT") {
          r.confirmed = true;
          r.actual = `${r.actual ?? r.message} | page shows: ${d.diagnosis.evidence.slice(0, 300)}`;
          executedSteps.push(step);
          await emitEvent({ type: "log", message: `${scenario.scenarioId}: defect confirmed — ${d.diagnosis.reason}`.slice(0, 220), at: now() });
          continue;
        }
        // Loop guard: the same corrective actions proposed twice means the brain is stuck.
        const sig = d.diagnosis.steps.filter((x) => !x.op.startsWith("expect")).map((x) => `${x.op}:${x.value ?? ""}:${x.target?.name ?? ""}`).join("|");
        if (seenCorrections.has(sig)) {
          r.confirmed = false;
          r.actual = `${r.actual ?? r.message} | repeated correction, state still not reached`;
          continue;
        }
        seenCorrections.add(sig);
        // NOT_REACHED: neutralise the premature failure and execute the corrective steps first.
        r.kind = "control";
        r.ok = true;
        r.acId = undefined;
        r.message = `deferred (state not reached): ${d.diagnosis.reason}`.slice(0, 200);
        await emitEvent({ type: "log", message: `${scenario.scenarioId}: ${r.message}`, at: now() });
        queue = [...d.diagnosis.steps, ...queue];
        continue;
      }

      // failed ACTION: bounded repair with a fresh page map; the same action failing twice = stuck
      const failSig = `${step.op}:${step.target?.name ?? ""}:${step.value ?? ""}`;
      if (failedActions.has(failSig)) throw new BlockedError(`Step "${step.description}" keeps failing: ${r.message}`);
      failedActions.add(failSig);
      if (repairs >= config.maxRepairs) throw new BlockedError(`Step "${step.description}" failed after ${repairs} repair(s): ${r.message}`);
      repairs++;
      const remaining = acIds.filter((id) => !results.some((x) => x.kind === "assert" && x.ok && x.acId === id));
      const fix = await continuePlan(ctx, await observePage(session.page), results, remaining, { step, result: r });
      llmCalls += fix.llmCalls;
      if (!fix.plan) throw new BlockedError(`Repair failed: ${fix.errors.slice(0, 3).join("; ")}`);
      queue = [...fix.plan.steps];
    }
  } catch (err) {
    blockedReason = opts.signal?.aborted
      ? "Run stopped by user."
      : err instanceof BlockedError
        ? err.message
        : `Executor error: ${(err as Error).message}`;
  } finally {
    await session?.close();
  }

  failureScreenshot = results.find((x) => !x.ok && x.kind !== "control" && x.screenshot)?.screenshot;
  const verdict = computeVerdict({
    scenario,
    personaKey,
    results,
    blockedReason,
    consoleErrors: session?.consoleErrors ?? [],
    serverErrors: session?.serverErrors ?? [],
    failureScreenshot,
  });

  if (verdict.status === "PASSED") await fs.rm(path.join(config.artifactsDir, "videos", `${scenario.scenarioId}.webm`), { force: true }).catch(() => {});

  // Cache only PASSED plans: a FAILED plan may be a plan-quality false failure and must not replay forever.
  if (planSource === "llm" && verdict.status === "PASSED" && executedSteps.length) await savePlan(scenario, executedSteps).catch(() => {});

  const run: ScenarioRun = {
    ...verdict,
    trace,
    stepsUsed: seq,
    durationMs: Date.now() - t0,
    execution: { executor: "deterministic", planSource, llmCalls, repairs, checkpoints, diagnoses },
  };
  await emitEvent({ type: "scenario-end", scenarioId: scenario.scenarioId, status: run.status, severity: run.severity, at: now() });
  return run;
}

class BlockedError extends Error {}
