import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import type { RunReport, Scenario, Ticket, TicketType } from "./types.js";

const reportFile = () => path.join(config.artifactsDir, "run-report.json");
const backlogFile = () => path.join(config.artifactsDir, "backlog.json");
const ticketsFile = () => path.join(config.artifactsDir, "tickets.json");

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

export async function saveBacklog(scenarios: Scenario[], specFile?: string): Promise<void> {
  await fs.mkdir(config.artifactsDir, { recursive: true });
  const payload = specFile ? { specFile, scenarios } : { scenarios };
  await fs.writeFile(backlogFile(), JSON.stringify(payload, null, 2), "utf8");
}

export async function loadBacklogMeta(): Promise<{ specFile?: string; scenarios: Scenario[] }> {
  try {
    const data = JSON.parse(await fs.readFile(backlogFile(), "utf8"));
    return {
      specFile: typeof data?.specFile === "string" ? data.specFile : undefined,
      scenarios: Array.isArray(data?.scenarios) ? data.scenarios : [],
    };
  } catch {
    return { scenarios: [] };
  }
}

export async function loadBacklog(): Promise<Scenario[]> {
  const meta = await loadBacklogMeta();
  return meta.scenarios;
}

export function upsertScenario(report: RunReport, run: RunReport["scenarios"][number]): void {
  const idx = report.scenarios.findIndex((s) => s.scenarioId === run.scenarioId);
  if (idx >= 0) report.scenarios[idx] = run;
  else report.scenarios.push(run);
}

export async function loadTickets(): Promise<Ticket[]> {
  try {
    const data = JSON.parse(await fs.readFile(ticketsFile(), "utf8"));
    return Array.isArray(data?.tickets) ? (data.tickets as Ticket[]) : [];
  } catch {
    return [];
  }
}

export async function saveTickets(tickets: Ticket[]): Promise<void> {
  await fs.mkdir(config.artifactsDir, { recursive: true });
  await fs.writeFile(ticketsFile(), JSON.stringify({ tickets }, null, 2), "utf8");
}

function nextTicketId(seq: number): string {
  return `TKT-${String(seq).padStart(3, "0")}`;
}

/**
 * Sync project board tickets from a RunReport:
 * - Creates/updates BUG, BLOCKER, and CLARIFICATION tickets for failed/blocked scenarios.
 * - Preserves manual status of matching existing tickets (scenarioId + title).
 * - Marks previously open tickets for a scenario DONE when that scenario now passes.
 */
export function buildTicketsFromReport(report: RunReport, existing: Ticket[]): Ticket[] {
  const now = new Date().toISOString();
  const byKey = new Map<string, Ticket>();
  let maxSeq = 0;

  for (const t of existing) {
    byKey.set(`${t.scenarioId}::${t.title}`, t);
    const m = /^TKT-(\d+)$/.exec(t.id);
    if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
  }

  const passedIds = new Set(
    report.scenarios.filter((s) => s.status === "PASSED").map((s) => s.scenarioId)
  );
  const generatedKeys = new Set<string>();
  const result: Ticket[] = [];

  const upsertTicket = (draft: {
    scenarioId: string;
    epic: string;
    title: string;
    type: TicketType;
    severity: Ticket["severity"];
    persona: string;
    expected: string;
    actual: string;
    stepsToReproduce: string[];
    consoleOrNetworkErrors?: string[];
    videoFile?: string;
  }) => {
    const key = `${draft.scenarioId}::${draft.title}`;
    generatedKeys.add(key);
    const prev = byKey.get(key);
    result.push({
      id: prev?.id ?? nextTicketId(++maxSeq),
      runId: report.runId,
      scenarioId: draft.scenarioId,
      epic: draft.epic,
      title: draft.title,
      type: draft.type,
      severity: draft.severity,
      status: prev ? prev.status : "TODO",
      persona: draft.persona,
      expected: draft.expected,
      actual: draft.actual,
      stepsToReproduce: draft.stepsToReproduce,
      consoleOrNetworkErrors: draft.consoleOrNetworkErrors,
      videoFile: draft.videoFile,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    });
  };

  for (const s of report.scenarios) {
    const videoFile = s.status !== "PASSED" ? s.artifacts?.videoFile : undefined;
    if (s.status === "FAILED") {
      if (s.defects.length > 0) {
        for (const d of s.defects) {
          upsertTicket({
            scenarioId: s.scenarioId,
            epic: s.epic,
            title: d.title,
            type: "BUG",
            severity: s.severity === "NONE" ? "MAJOR" : s.severity,
            persona: s.personaUsed,
            expected: d.expected,
            actual: d.actual,
            stepsToReproduce: d.stepsToReproduce,
            consoleOrNetworkErrors: d.consoleOrNetworkErrors,
            videoFile,
          });
        }
      } else {
        upsertTicket({
          scenarioId: s.scenarioId,
          epic: s.epic,
          title: `${s.scenarioId}: ${s.title} failed`,
          type: "BUG",
          severity: s.severity === "NONE" ? "MAJOR" : s.severity,
          persona: s.personaUsed,
          expected: "All acceptance criteria pass",
          actual: s.summary,
          stepsToReproduce: [],
          videoFile,
        });
      }
    } else if (s.status === "BLOCKED" || s.status === "NEEDS_CLARIFICATION") {
      upsertTicket({
        scenarioId: s.scenarioId,
        epic: s.epic,
        title: `${s.scenarioId}: ${s.title}`,
        type: s.status === "BLOCKED" ? "BLOCKER" : "CLARIFICATION",
        severity: s.severity === "NONE" ? "MAJOR" : s.severity,
        persona: s.personaUsed,
        expected: "Scenario completes verification",
        actual: s.summary,
        stepsToReproduce: [],
        videoFile,
      });
    }
  }

  for (const prev of existing) {
    const key = `${prev.scenarioId}::${prev.title}`;
    if (generatedKeys.has(key)) continue;
    if (passedIds.has(prev.scenarioId) && prev.status !== "DONE") {
      result.push({ ...prev, status: "DONE", updatedAt: now });
    } else {
      result.push(prev);
    }
  }

  return result;
}
