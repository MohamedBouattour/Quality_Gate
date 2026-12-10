import fs from "node:fs/promises";
import path from "node:path";
import { config, matchedAppUrl } from "./config.js";
import { assertModelAvailable } from "./llm/ollama.js";
import { planScenarios } from "./spec/planner.js";
import { runScenario } from "./agent/runner.js";
import { runScenarioScripted } from "./exec/runScripted.js";
import { closeBrowser } from "./exec/driver.js";
import {
  buildTicketsFromReport,
  loadBacklogMeta,
  loadReport,
  loadTickets,
  saveReport,
  saveTickets,
  upsertScenario,
} from "./report.js";
import { emitEvent } from "./events.js";
import { fmtMs, log, readSpec } from "./util.js";
import { discoverApp, loadDiscovery, renderDiscovery } from "./discover/discover.js";
import { simplifySpec } from "./spec/simplify.js";
import { writeSummary } from "./summary.js";
import type { RunReport, Scenario, UsersFile } from "./types.js";

export async function loadUsers(): Promise<UsersFile> {
  const raw = JSON.parse(await fs.readFile(config.usersFile, "utf8"));
  if (!raw?.roles || Object.keys(raw.roles).length === 0) {
    throw new Error(`config/users.json must contain a non-empty "roles" object.`);
  }
  return raw as UsersFile;
}

export async function executeDiscover(opts: { headed?: boolean; signal?: AbortSignal; personas?: string[] } = {}) {
  const [users, spec] = await Promise.all([loadUsers(), readSpec()]);
  const matchedUrl = matchedAppUrl(config.specFile);
  if (matchedUrl) config.appBaseUrl = matchedUrl;
  await assertModelAvailable();
  return discoverApp(users, { ...opts, spec: simplifySpec(spec).text });
}

/**
 * Autonomous PO pipeline: browse & describe (local LLM) → reason scenarios (OpenRouter) →
 * run NRT on every scenario → final report (local LLM).
 */
export async function executeAuto(
  opts: { headed?: boolean; think?: boolean; signal?: AbortSignal; skipDiscovery?: boolean; onPhase?: (p: "planning" | "running") => void } = {}
): Promise<RunReport> {
  opts.onPhase?.("planning");
  const note = (message: string) => emitEvent({ type: "log", message, at: new Date().toISOString() });
  await note("Auto: 1/4 browse & describe every account (local LLM)…");
  if (!opts.skipDiscovery) await executeDiscover({ headed: opts.headed, signal: opts.signal });
  if (opts.signal?.aborted) throw new DOMException("aborted", "AbortError");
  await note("Auto: 2/4 reasoning scenarios from spec + discovery (OpenRouter)…");
  await executePlan({ think: opts.think, signal: opts.signal });
  if (opts.signal?.aborted) throw new DOMException("aborted", "AbortError");
  await note("Auto: 3/4 running NRT on every scenario…");
  opts.onPhase?.("running");
  const report = await executeRun({ headed: opts.headed, think: opts.think, signal: opts.signal, skipSummary: true });
  await note("Auto: 4/4 writing the final report (local LLM)…");
  await writeSummary(report, opts.signal);
  return report;
}

/** Derived state tied to the previous backlog (cached plans are keyed by scenarioId → must not leak into a new backlog). */
export async function clearDerivedArtifacts(): Promise<void> {
  const d = config.artifactsDir;
  const rm = (p: string) => fs.rm(path.join(d, p), { recursive: true, force: true }).catch(() => {});
  await Promise.all(["plans", "run-report.json", "tickets.json", "report.md", "live", "screenshots", "videos"].map(rm));
  await emitEvent({ type: "log", message: "Cleared previous plans, run report, tickets and recordings (fresh backlog).", at: new Date().toISOString() });
}

export async function executePlan(opts: { think?: boolean; signal?: AbortSignal } = {}): Promise<Scenario[]> {
  const [users, spec] = await Promise.all([loadUsers(), readSpec()]);
  const matchedUrl = matchedAppUrl(config.specFile);
  if (matchedUrl) config.appBaseUrl = matchedUrl;
  await assertModelAvailable();
  log(`Planning scenarios from ${path.basename(config.specFile)} with ${config.model}…`);
  await emitEvent({
    type: "log",
    message: `Planner: generating scenarios from ${path.basename(config.specFile)} with ${config.model} (ctx=${config.numCtx})…`,
    at: new Date().toISOString(),
  });
  const disc = await loadDiscovery();
  const scenarios = await planScenarios(spec, users, { ...opts, onValid: clearDerivedArtifacts, discovery: disc ? renderDiscovery(disc) : undefined });
  await emitEvent({
    type: "log",
    message: `Planner: saved ${scenarios.length} scenarios to backlog.json`,
    at: new Date().toISOString(),
  });
  log(`\nBacklog saved: artifacts/backlog.json (${scenarios.length} scenarios)`);
  for (const s of scenarios) {
    log(`  ${s.scenarioId}  [${s.persona}]  ${s.title}  (${s.acceptanceCriteria.length} ACs)`);
  }
  return scenarios;
}

export async function executeRun(
  opts: { headed?: boolean; think?: boolean; signal?: AbortSignal; scenarioIds?: string[]; skipSummary?: boolean } = {}
): Promise<RunReport> {
  const users = await loadUsers();
  {
    const matchedUrl = matchedAppUrl(config.specFile);
    if (matchedUrl) config.appBaseUrl = matchedUrl;
  }
  await assertModelAvailable();

  const currentSpecName = path.basename(config.specFile);
  const meta = await loadBacklogMeta();
  let scenarios = meta.scenarios;
  if (!scenarios.length || (meta.specFile && meta.specFile !== currentSpecName)) {
    log(
      !scenarios.length
        ? "No backlog found — running Stage A (planner) first…\n"
        : `Spec changed to ${currentSpecName} — re-running Stage A (planner)…\n`
    );
    await emitEvent({
      type: "log",
      message: `Planner: generating scenarios from ${currentSpecName} with ${config.model} (ctx=${config.numCtx})…`,
      at: new Date().toISOString(),
    });
    scenarios = await planScenarios(await readSpec(), users, {
      think: opts.think,
      signal: opts.signal,
    });
    await emitEvent({
      type: "log",
      message: `Planner: saved ${scenarios.length} scenarios to backlog.json`,
      at: new Date().toISOString(),
    });
  }

  if (opts.scenarioIds?.length) {
    const wanted = new Set(opts.scenarioIds);
    scenarios = scenarios.filter((s) => wanted.has(s.scenarioId));
    if (!scenarios.length) throw new Error("None of the selected scenarios exist in the backlog.");
  }

  const startedAt = new Date().toISOString();
  const report: RunReport = {
    runId: `run-${Date.now()}`,
    model: config.model,
    startedAt,
    scenarios: [],
  };
  if (opts.scenarioIds?.length) {
    // partial run: keep previous results of scenarios that were not re-run
    const prev = await loadReport();
    const rerun = new Set(scenarios.map((s) => s.scenarioId));
    report.scenarios = (prev?.scenarios ?? []).filter((s) => !rerun.has(s.scenarioId));
  }
  await saveReport(report);
  await emitEvent({
    type: "run-start",
    runId: report.runId,
    model: config.model,
    total: scenarios.length,
    at: startedAt,
  });

  log(`Run ${report.runId}: ${scenarios.length} scenarios, model=${config.model}, ctx=${config.numCtx}, maxSteps=${config.maxStepsPerScenario}\n`);

  for (let i = 0; i < scenarios.length; i++) {
    if (opts.signal?.aborted) break;
    const s = scenarios[i];
    log(`▶ [${i + 1}/${scenarios.length}] ${s.scenarioId} — ${s.title} (persona: ${s.persona})`);
    const run =
      config.executor === "agent"
        ? await runScenario(s, users, { headed: opts.headed, think: opts.think, signal: opts.signal })
        : await runScenarioScripted(s, users, { headed: opts.headed, signal: opts.signal });
    upsertScenario(report, run);
    await saveReport(report);

    const updatedTickets = buildTicketsFromReport(report, await loadTickets());
    await saveTickets(updatedTickets);

    log(`  ⇒ ${run.status} (severity: ${run.severity}) in ${fmtMs(run.durationMs)}, ${run.stepsUsed} steps`);
    if (run.defects.length) for (const d of run.defects) log(`     ✗ defect: ${d.title}`);
    log("");
    if (opts.signal?.aborted) break;
  }

  await closeBrowser();
  report.finishedAt = new Date().toISOString();
  await saveReport(report);

  const finalTickets = buildTicketsFromReport(report, await loadTickets());
  await saveTickets(finalTickets);

  await emitEvent({
    type: "log",
    message: `Created/updated ${finalTickets.length} tickets on the project board.`,
    at: new Date().toISOString(),
  });
  await emitEvent({ type: "run-end", runId: report.runId, at: report.finishedAt });

  if (!opts.scenarioIds?.length && !opts.skipSummary) await writeSummary(report, opts.signal).catch(() => {});
  const passed = report.scenarios.filter((s) => s.status === "PASSED").length;
  const failed = report.scenarios.filter((s) => s.status === "FAILED").length;
  const blocked = report.scenarios.filter((s) => s.status === "BLOCKED" || s.status === "NEEDS_CLARIFICATION").length;
  log(`Done. PASSED=${passed} FAILED=${failed} BLOCKED=${blocked} → artifacts/run-report.json`);

  return report;
}
