import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../../config.js";
import { ScenarioLog, scenarioLogFile } from "../scenarioLog.js";

describe("ScenarioLog (artifacts/logs/<scenarioId>.json)", () => {
  const prevDir = config.artifactsDir;
  let tmp: string;
  beforeAll(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "po-log-"));
    config.artifactsDir = tmp;
  });
  afterAll(async () => {
    config.artifactsDir = prevDir;
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it("writes steps, brain decisions and the outcome as one JSON document", async () => {
    const log = new ScenarioLog(
      { scenarioId: "VAL13/S1", epic: "Validation", title: "t", persona: "p", preconditions: "none", acceptanceCriteria: [{ acId: "AC-1", requirement: "r" }] },
      "p",
      { runId: "run-1", executor: "deterministic" }
    );
    log.add({ kind: "brain", call: "plan", ok: true, output: [{ op: "click" }] });
    log.add({
      kind: "step", step: 1, stepId: "s1", op: "expectText", stepKind: "assert", description: "message shown", args: { value: "Séance déclarée" },
      ok: false, latencyMs: 8000, message: "text not found on page", expected: 'page contains "Séance déclarée"', actual: "not found", pageText: "Erreur : champ requis",
    });
    log.set({ finishedAt: "2026-12-11T00:00:00.000Z", outcome: { status: "FAILED", severity: "MAJOR", summary: "s", acceptanceCriteriaResults: [], defects: [], consoleErrors: [], serverErrors: [] } });
    await log.flush();

    const file = scenarioLogFile("VAL13/S1");
    expect(path.basename(file)).toBe("VAL13_S1.json");
    const data = JSON.parse(await fs.readFile(file, "utf8"));
    expect(data.runId).toBe("run-1");
    expect(data.entries.map((e: { kind: string }) => e.kind)).toEqual(["brain", "step"]);
    expect(data.entries[1].pageText).toBe("Erreur : champ requis");
    expect(data.entries[1].at).toMatch(/^\d{4}-/);
    expect(data.outcome.status).toBe("FAILED");
  });
});
