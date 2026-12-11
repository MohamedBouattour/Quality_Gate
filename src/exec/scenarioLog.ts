import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import type { Scenario } from "../types.js";

export const logsDir = () => path.join(config.artifactsDir, "logs");
export const scenarioLogFile = (scenarioId: string) => path.join(logsDir(), `${scenarioId.replace(/[^\w.-]/g, "_")}.json`);

/** One line of the scenario log: an executed step, a brain (LLM) decision or a free-form note. */
export type ScenarioLogEntry =
  | {
      kind: "step";
      at: string;
      step: number;
      stepId: string;
      op: string;
      stepKind: "action" | "assert" | "control";
      description: string;
      args: Record<string, unknown>;
      ok: boolean;
      latencyMs: number;
      message: string;
      acId?: string;
      expected?: string;
      actual?: string;
      confirmed?: boolean;
      pageUrl?: string;
      screenshot?: string;
      /** Visible page text when the step failed: shows what was really on screen. */
      pageText?: string;
    }
  | { kind: "brain"; at: string; call: "precondition" | "plan" | "continue" | "repair" | "diagnosis"; ok: boolean; output: unknown; errors?: string[] }
  | { kind: "note"; at: string; level: "info" | "warn" | "error"; message: string };

type NewEntry = ScenarioLogEntry extends infer E ? (E extends { at: string } ? Omit<E, "at"> : never) : never;

export interface ScenarioLogFileData {
  scenarioId: string;
  title: string;
  epic: string;
  persona: string;
  preconditions?: string;
  acceptanceCriteria: Scenario["acceptanceCriteria"];
  runId?: string;
  appBaseUrl: string;
  model: string;
  executor: string;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  planSource?: "cache" | "llm";
  /** The plan as first produced (cached or LLM) before any repair. */
  initialPlan?: unknown[];
  entries: ScenarioLogEntry[];
  outcome?: {
    status: string;
    severity: string;
    summary: string;
    blockedReason?: string;
    acceptanceCriteriaResults: unknown[];
    defects: unknown[];
    consoleErrors: string[];
    serverErrors: string[];
    execution?: unknown;
  };
}

/**
 * Complete, machine-readable log of one scenario execution, written to artifacts/logs/<scenarioId>.json.
 * Rewritten after every entry (serialised), so it can be read while the scenario is still running.
 */
export class ScenarioLog {
  readonly file: string;
  private data: ScenarioLogFileData;
  private chain: Promise<void> = Promise.resolve();

  constructor(scenario: Scenario, personaKey: string, extra: { runId?: string; executor: string }) {
    this.file = scenarioLogFile(scenario.scenarioId);
    this.data = {
      scenarioId: scenario.scenarioId,
      title: scenario.title,
      epic: scenario.epic,
      persona: personaKey,
      preconditions: scenario.preconditions,
      acceptanceCriteria: scenario.acceptanceCriteria,
      runId: extra.runId,
      appBaseUrl: config.appBaseUrl,
      model: config.model,
      executor: extra.executor,
      startedAt: new Date().toISOString(),
      entries: [],
    };
    void this.flush();
  }

  add(entry: NewEntry): void {
    this.data.entries.push({ at: new Date().toISOString(), ...entry } as ScenarioLogEntry);
    void this.flush();
  }

  set(patch: Partial<ScenarioLogFileData>): void {
    Object.assign(this.data, patch);
    void this.flush();
  }

  /** Serialised best-effort write; await it to make sure the file is complete. */
  flush(): Promise<void> {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.chain = this.chain
      .then(async () => {
        await fs.mkdir(logsDir(), { recursive: true });
        await fs.writeFile(this.file, snapshot, "utf8");
      })
      .catch(() => {});
    return this.chain;
  }
}
