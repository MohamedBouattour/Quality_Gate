import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import { assertModelAvailable } from "./llm/ollama.js";
import { planScenarios } from "./spec/planner.js";
import { runScenario } from "./agent/runner.js";
import { loadBacklog, saveReport, upsertScenario } from "./report.js";
import { emitEvent } from "./events.js";
import { fmtMs, log, readSpec } from "./util.js";
import type { RunReport, Scenario, UsersFile } from "./types.js";

export async function loadUsers(): Promise<UsersFile> {
  const raw = JSON.parse(await fs.readFile(config.usersFile, "utf8"));
  if (!raw?.roles || Object.keys(raw.roles).length === 0) {
    throw new Error(`config/users.json must contain a non-empty "roles" object.`);
  }
  return raw as UsersFile;
}

export async function executePlan(): Promise<Scenario[]> {
  const [users, spec] = await Promise.all([loadUsers(), readSpec()]);
  await assertModelAvailable();
  log(`Planning scenarios from ${path.basename(config.specFile)} with ${config.model}…`);
  await emitEvent({
    type: "log",
    message: `Planner: generating scenarios from ${path.basename(config.specFile)} with ${config.model}…`,
    at: new Date().toISOString(),
  });
  const scenarios = await planScenarios(spec, users);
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

export async function executeRun(opts: { headed?: boolean; signal?: AbortSignal } = {}): Promise<RunReport> {
  const users = await loadUsers();
  await assertModelAvailable();

  let scenarios = await loadBacklog();
  if (!scenarios.length) {
    log("No backlog found — running Stage A (planner) first…\n");
    scenarios = await planScenarios(await readSpec(), users);
  }

  const startedAt = new Date().toISOString();
  const report: RunReport = {
    runId: `run-${Date.now()}`,
    model: config.model,
    startedAt,
    scenarios: [],
  };
  await saveReport(report);
  await emitEvent({
    type: "run-start",
    runId: report.runId,
    model: config.model,
    total: scenarios.length,
    at: startedAt,
  });

  log(`Run ${report.runId}: ${scenarios.length} scenarios, model=${config.model}, maxSteps=${config.maxStepsPerScenario}\n`);

  for (let i = 0; i < scenarios.length; i++) {
    if (opts.signal?.aborted) break;
    const s = scenarios[i];
    log(`▶ [${i + 1}/${scenarios.length}] ${s.scenarioId} — ${s.title} (persona: ${s.persona})`);
    const run = await runScenario(s, users, { headed: opts.headed, signal: opts.signal });
    upsertScenario(report, run);
    await saveReport(report);
    log(`  ⇒ ${run.status} (severity: ${run.severity}) in ${fmtMs(run.durationMs)}, ${run.stepsUsed} steps`);
    if (run.defects.length) for (const d of run.defects) log(`     ✗ defect: ${d.title}`);
    log("");
    if (opts.signal?.aborted) break;
  }

  report.finishedAt = new Date().toISOString();
  await saveReport(report);
  await emitEvent({ type: "run-end", runId: report.runId, at: report.finishedAt });

  const passed = report.scenarios.filter((s) => s.status === "PASSED").length;
  const failed = report.scenarios.filter((s) => s.status === "FAILED").length;
  const blocked = report.scenarios.filter((s) => s.status === "BLOCKED" || s.status === "NEEDS_CLARIFICATION").length;
  log(`Done. PASSED=${passed} FAILED=${failed} BLOCKED=${blocked} → artifacts/run-report.json`);

  return report;
}
