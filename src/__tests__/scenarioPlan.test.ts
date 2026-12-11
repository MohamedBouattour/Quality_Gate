import { describe, expect, it } from "vitest";
import {
  alternatePersonas,
  applySetupLinks,
  isPreconditionBlock,
  orderScenarios,
  setupBlockReason,
  setupBlockedRun,
  withSetupClosure,
} from "../scenarioPlan.js";
import type { Scenario, ScenarioRun } from "../types.js";

const mk = (id: string, persona = "dgpa", setup?: string[]): Scenario => ({
  scenarioId: id,
  epic: "E",
  title: `title ${id}`,
  persona,
  preconditions: "",
  acceptanceCriteria: [{ acId: "AC-1", requirement: "req" }],
  ...(setup ? { setup } : {}),
});

const run = (id: string, status: ScenarioRun["status"], summary = ""): ScenarioRun =>
  ({ ...setupBlockedRun(mk(id), "x"), status, summary }) as ScenarioRun;

describe("alternatePersonas", () => {
  const roles = ["dgpa", "compte_non_rattache_1", "compte_non_rattache_2", "compte_non_rattache_3", "centre_cl0234", "centre_cl0236"];

  it("falls back inside the unattached-account family only", () => {
    expect(alternatePersonas("compte_non_rattache_1", roles)).toEqual(["compte_non_rattache_2", "compte_non_rattache_3"]);
  });

  it("never swaps centre, unit, CRDA or DGPA accounts (identity is what isolation tests check)", () => {
    expect(alternatePersonas("centre_cl0234", roles)).toEqual([]);
    expect(alternatePersonas("dgpa", roles)).toEqual([]);
  });
});

describe("isPreconditionBlock", () => {
  it("is true only for BLOCKED runs with a precondition reason", () => {
    expect(isPreconditionBlock({ status: "BLOCKED", summary: "Execution blocked: Precondition not met: x" })).toBe(true);
    expect(isPreconditionBlock({ status: "BLOCKED", summary: "Execution blocked: Login failed" })).toBe(false);
    expect(isPreconditionBlock({ status: "FAILED", summary: "Precondition not met" })).toBe(false);
  });
});

describe("orderScenarios", () => {
  it("puts setup scenarios before their dependents and keeps backlog order otherwise", () => {
    const { ordered, dropped } = orderScenarios([mk("ACC05", "dgpa", ["ACC03"]), mk("X"), mk("ACC03", "compte_non_rattache_1")]);
    expect(ordered.map((s) => s.scenarioId)).toEqual(["ACC03", "ACC05", "X"]);
    expect(dropped).toEqual([]);
  });

  it("drops unknown ids, self links and cycle edges instead of hanging", () => {
    const { ordered, dropped } = orderScenarios([mk("A", "dgpa", ["B", "GONE"]), mk("B", "dgpa", ["A", "B"])]);
    expect(ordered.map((s) => s.scenarioId).sort()).toEqual(["A", "B"]);
    expect(dropped.some((d) => d.includes("GONE"))).toBe(true);
    expect(dropped.some((d) => d.includes("itself"))).toBe(true);
    expect(dropped.some((d) => d.includes("cycle"))).toBe(true);
    // every scenario appears exactly once
    expect(ordered).toHaveLength(2);
  });
});

describe("withSetupClosure", () => {
  it("adds setup scenarios transitively when a subset is requested", () => {
    const all = [mk("C", "dgpa", ["B"]), mk("B", "dgpa", ["A"]), mk("A"), mk("Z")];
    expect(withSetupClosure(all, ["C"]).sort()).toEqual(["A", "B", "C"]);
  });
});

describe("setupBlockReason", () => {
  const dep = mk("ACC05", "dgpa", ["ACC03"]);

  it("allows the run when the setup passed in this run", () => {
    expect(setupBlockReason(dep, new Map([["ACC03", run("ACC03", "PASSED")]]))).toBeUndefined();
  });

  it("blocks with the setup id when the setup failed", () => {
    const reason = setupBlockReason(dep, new Map([["ACC03", run("ACC03", "FAILED", "Execution blocked: x")]]));
    expect(reason).toMatch(/setup ACC03 did not pass \(FAILED/);
  });

  it("blocks when the setup did not run in this run", () => {
    expect(setupBlockReason(dep, new Map())).toMatch(/has not run/);
  });
});

describe("applySetupLinks", () => {
  it("fills links only where the scenario declares none", () => {
    const out = applySetupLinks([mk("ACC05"), mk("ACC07", "dgpa", ["ACC03"])], { ACC05: ["ACC03"], ACC07: ["OTHER"] });
    expect(out[0].setup).toEqual(["ACC03"]);
    expect(out[1].setup).toEqual(["ACC03"]);
  });
});
