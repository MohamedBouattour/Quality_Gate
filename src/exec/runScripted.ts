import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "../config.js";
import { emitEvent } from "../events.js";
import { saveLiveFrame } from "../agent/runner.js";
import { ensureLoggedIn } from "./auth.js";
import { checkPreconditions, continuePlan, diagnoseFailure, generatePlan, groundedQuote, type BrainContext } from "./brain.js";
import { executeStep, openSession, type ScenarioSession } from "./driver.js";
import { validatePlan, type Plan, type Step } from "./dsl.js";
import { observePage } from "./observe.js";
import { computeVerdict, type StepResult } from "./verdict.js";
import { ScenarioLog } from "./scenarioLog.js";
import { loadReport } from "../report.js";
import type { Scenario, ScenarioRun, TraceEntry, UsersFile } from "../types.js";

const now = () => new Date().toISOString();

/** Interval between background preview captures in the scripted executor. */
const PREVIEW_PUMP_INTERVAL_MS = 2500;

/**
 * Background pump for the scripted executor: captures a Playwright screenshot
 * every few seconds so the dashboard preview stays live between executed steps
 * and during LLM plan/repair turns (which can run for many seconds with no
 * frame otherwise). Best-effort: errors are swallowed and it never throws.
 */
function startPreviewPump(
  session: ScenarioSession,
  scenario: Scenario,
  personaKey: string,
  signal?: AbortSignal,
  getStep?: () => number
): () => void {
  let stopped = false;
  let pumping = false;
  const timer = setInterval(() => {
    if (stopped || pumping || signal?.aborted) return;
    pumping = true;
    void (async () => {
      try {
        const buf = await session.page.screenshot({ type: "jpeg", quality: 80 });
        await saveLiveFrame(buf, "jpg", {
          scenarioId: scenario.scenarioId,
          title: scenario.title,
          persona: personaKey,
          step: getStep?.() ?? 0,
          tool: "browser_take_screenshot",
          pageUrl: session.page.url(),
          at: now(),
        });
      } catch {
        /* preview is best effort */
      } finally {
        pumping = false;
      }
    })();
  }, PREVIEW_PUMP_INTERVAL_MS);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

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
  /** Recorded in the scenario's JSON log (artifacts/logs/<scenarioId>.json). */
  runId?: string;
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
  const runId = opts.runId ?? (await loadReport().catch(() => null))?.runId ?? undefined;
  const slog = new ScenarioLog(scenario, personaKey, { runId, executor: "deterministic" });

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
  let stopPreviewPump: (() => void) | null = null;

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
    // On failure keep what was really on screen: "text not found" is only debuggable with the page text.
    const pageText =
      !r.ok && session ? ((await session.page.locator("body").innerText({ timeout: 2000 }).catch(() => "")) || "").replace(/\n{3,}/g, "\n\n").slice(0, 6000) : undefined;
    slog.add({
      kind: "step",
      step: seq,
      stepId: r.stepId,
      op: r.op,
      stepKind: r.kind,
      description: r.description,
      args,
      ok: r.ok,
      latencyMs,
      message: r.message,
      acId: r.acId,
      expected: r.expected,
      actual: r.actual,
      confirmed: r.confirmed,
      pageUrl: r.pageUrl,
      screenshot: r.screenshot,
      pageText,
    });
    await emitEvent({
      type: "tool-call",
      scenarioId: scenario.scenarioId,
      step: seq,
      tool: r.op,
      ok: r.ok,
      latencyMs,
      summary: `${r.op} → ${r.message}`.slice(0, 160),
      description: r.description,
      target: args.target as Record<string, unknown> | undefined,
      value: typeof args.value === "string" ? args.value : undefined,
      acId: r.acId,
      expected: r.expected,
      actual: r.actual?.slice(0, 1000),
      pageUrl: r.pageUrl,
      screenshot: r.screenshot,
      at: now(),
    });
    if (session && r.kind !== "control") {
      try {
        const buf = await session.page.screenshot({ type: "jpeg", quality: 80 });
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

    // Live preview pump: refresh the dashboard preview every few seconds (direct
    // Playwright screenshot), so it stays live between executed steps and during
    // LLM plan/repair turns. Stopped with the session in the finally block.
    stopPreviewPump = startPreviewPump(session, scenario, personaKey, opts.signal, () => seq);

    const ctx: BrainContext = { scenario, personaKey, persona, appBaseUrl: config.appBaseUrl, signal: opts.signal };
    const acIds = scenario.acceptanceCriteria.map((a) => a.acId);
    // An AC is settled once it passed (exactly or by meaning) or a defect was confirmed on it:
    // never ask the brain to assert it again (it would rewrite the expected text to whatever is shown).
    const openAcs = () =>
      acIds.filter((id) => !results.some((r) => r.kind === "assert" && r.acId === id && (r.ok || r.confirmed === true)));

    // 1) cached plan (pure regression run, zero LLM calls) or fresh LLM plan
    let plan = await loadCachedPlan(scenario);
    if (plan) planSource = "cache";
    else {
      const obs = await observePage(session.page);
      if (config.precheck) {
        const pre = await checkPreconditions(ctx, obs);
        llmCalls++;
        slog.add({ kind: "brain", call: "precondition", ok: Boolean(pre), output: pre });
        await emitEvent({ type: "log", message: `${scenario.scenarioId}: precondition ${pre ? (pre.met ? "met" : "NOT met") : "check skipped"}${pre ? ` — ${pre.reason}` : ""}`.slice(0, 240), at: now() });
        if (pre && !pre.met) {
          throw new BlockedError(`Precondition not met: ${pre.reason} (page shows: ${pre.evidence.slice(0, 160)}). Fix the test data or the scenario persona.`);
        }
      }
      const gen = await generatePlan(ctx, obs);
      llmCalls += gen.llmCalls;
      slog.add({ kind: "brain", call: "plan", ok: Boolean(gen.plan), output: gen.plan?.steps ?? null, errors: gen.errors });
      if (!gen.plan) throw new BlockedError(`LLM could not produce a valid plan: ${gen.errors.slice(0, 3).join("; ")}`);
      plan = gen.plan;
    }
    slog.set({ planSource, initialPlan: plan.steps });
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
        const remaining = openAcs();
        if (!remaining.length) {
          queue = []; // every criterion is settled: nothing left to plan, skip the LLM call
          continue;
        }
        const next = await continuePlan(ctx, await observePage(session.page), results, remaining);
        llmCalls += next.llmCalls;
        slog.add({ kind: "brain", call: "continue", ok: Boolean(next.plan), output: next.plan?.steps ?? null, errors: next.errors });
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
        slog.add({ kind: "brain", call: "diagnosis", ok: Boolean(d.diagnosis), output: { failedStep: step, ...(d.diagnosis ?? {}) } });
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
        if (d.diagnosis.diagnosis === "EQUIVALENT") {
          // Judged by meaning: accept ONLY if the quoted page text really is on the page (anti-hallucination).
          const body = await session.page.locator("body").innerText({ timeout: 2000 }).catch(() => "");
          const quote = groundedQuote(d.diagnosis.evidence, body);
          if (quote) {
            r.ok = true;
            r.confirmed = undefined;
            r.equivalent = quote;
            r.actual = `≈ "${quote}" (same meaning, different wording)`;
            r.message = `matched by meaning: ${d.diagnosis.reason}`.slice(0, 200);
            const tr = trace[trace.length - 1];
            if (tr) Object.assign(tr, { ok: true, summary: r.message.slice(0, 120) });
            // Replays assert what the app really shows, so a cached plan stays green until the copy changes again.
            executedSteps.push(step.op === "expectText" ? { ...step, value: quote } : step);
            slog.add({ kind: "note", level: "info", message: `${step.acId}: accepted by meaning — spec "${step.value ?? ""}" vs app "${quote}"` });
            await emitEvent({ type: "log", message: `${scenario.scenarioId}: ${step.acId} accepted by meaning — app shows "${quote}"`.slice(0, 240), at: now() });
            continue;
          }
          // Quote not on the page: the "same meaning" claim is unproven -> right screen, text absent = defect.
          d.diagnosis.diagnosis = "APP_DEFECT";
          d.diagnosis.reason = `${d.diagnosis.reason} (claimed same meaning, but the quoted text is not on the page)`;
        }
        if (d.diagnosis.diagnosis === "BAD_CHECK" && !d.diagnosis.steps.length) {
          // The check itself was wrong and no replacement was given: not an app defect.
          r.confirmed = false;
          r.actual = `${r.actual ?? r.message} | check did not test the criterion: ${d.diagnosis.reason}`.slice(0, 600);
          continue;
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
        // NOT_REACHED / BAD_CHECK: neutralise the failure and execute the corrective steps first.
        r.kind = "control";
        r.ok = true;
        r.acId = undefined;
        r.message = (
          d.diagnosis.diagnosis === "BAD_CHECK" ? `check replaced (did not test the criterion): ${d.diagnosis.reason}` : `deferred (state not reached): ${d.diagnosis.reason}`
        ).slice(0, 200);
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
      const remaining = openAcs();
      const fix = await continuePlan(ctx, await observePage(session.page), results, remaining, { step, result: r });
      llmCalls += fix.llmCalls;
      slog.add({ kind: "brain", call: "repair", ok: Boolean(fix.plan), output: { failedStep: step, steps: fix.plan?.steps ?? null }, errors: fix.errors });
      if (!fix.plan) throw new BlockedError(`Repair failed: ${fix.errors.slice(0, 3).join("; ")}`);
      queue = [...fix.plan.steps];
    }
  } catch (err) {
    blockedReason = opts.signal?.aborted
      ? "Run stopped by user."
      : err instanceof BlockedError
        ? err.message
        : `Executor error: ${(err as Error).message}`;
    slog.add({ kind: "note", level: err instanceof BlockedError || opts.signal?.aborted ? "warn" : "error", message: blockedReason });
  } finally {
    stopPreviewPump?.();
    stopPreviewPump = null;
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
  slog.set({
    finishedAt: now(),
    durationMs: run.durationMs,
    outcome: {
      status: run.status,
      severity: run.severity,
      summary: run.summary,
      blockedReason,
      acceptanceCriteriaResults: run.acceptanceCriteriaResults,
      defects: run.defects,
      consoleErrors: session?.consoleErrors ?? [],
      serverErrors: session?.serverErrors ?? [],
      execution: run.execution,
    },
  });
  await slog.flush();
  await emitEvent({ type: "scenario-end", scenarioId: scenario.scenarioId, status: run.status, severity: run.severity, at: now() });
  return run;
}

class BlockedError extends Error {}
