import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import type { RunReport, Scenario } from "./types.js";

const reportFile = () => path.join(config.artifactsDir, "run-report.json");
const backlogFile = () => path.join(config.artifactsDir, "backlog.json");

export async function loadReport(): Promise<RunReport | null> {
  try {
    return JSON.parse(await fs.readFile(reportFile(), "utf8")) as RunReport;
  } catch {
    return null;
  }
}

export async function saveReport(report: RunReport): Promise<void> {
  await fs.mkdir(config.artifactsDir, { recursive: true });
  await fs.writeFile(reportFile(), JSON.stringify(report, null, 2), "utf8");
}

export async function saveBacklog(scenarios: Scenario[]): Promise<void> {
  await fs.mkdir(config.artifactsDir, { recursive: true });
  await fs.writeFile(backlogFile(), JSON.stringify({ scenarios }, null, 2), "utf8");
}

export async function loadBacklog(): Promise<Scenario[]> {
  try {
    const data = JSON.parse(await fs.readFile(backlogFile(), "utf8"));
    return Array.isArray(data?.scenarios) ? data.scenarios : [];
  } catch {
    return [];
  }
}

export function upsertScenario(report: RunReport, run: RunReport["scenarios"][number]): void {
  const idx = report.scenarios.findIndex((s) => s.scenarioId === run.scenarioId);
  if (idx >= 0) report.scenarios[idx] = run;
  else report.scenarios.push(run);
}
