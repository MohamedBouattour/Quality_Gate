import type { Scenario, ScenarioRun } from "./types.js";

/**
 * Accounts that are interchangeable: same role, different account (e.g. "un compte par test parallèle").
 * A scenario can fall back to another member of its family when its account state is wrong.
 * Centre / unit / CRDA accounts are deliberately NOT here: which centre the user belongs to is what
 * isolation scenarios test, so swapping them would silently change what the scenario checks.
 */
const INTERCHANGEABLE_FAMILIES: RegExp[] = [/^compte_non_rattache_\d+$/];

/** Other persona keys a scenario may retry with when its precondition is not met. */
export function alternatePersonas(persona: string, roleKeys: string[]): string[] {
  const family = INTERCHANGEABLE_FAMILIES.find((re) => re.test(persona));
  if (!family) return [];
  return roleKeys.filter((k) => k !== persona && family.test(k));
}

/** True when a run was blocked because the account/data state does not match the scenario. */
export function isPreconditionBlock(run: Pick<ScenarioRun, "status" | "summary">): boolean {
  return run.status === "BLOCKED" && /Precondition not met/.test(run.summary);
}

/**
 * Order scenarios so every setup scenario runs before the scenarios that depend on it.
 * Stable: keeps the backlog order where no dependency applies. Unknown setup IDs, self-links and
 * cycle edges are dropped (and reported) so a bad link cannot hang the run.
 */
export function orderScenarios(scenarios: Scenario[]): { ordered: Scenario[]; dropped: string[] } {
  const byId = new Map(scenarios.map((s) => [s.scenarioId, s]));
  const dropped: string[] = [];
  const deps = new Map<string, string[]>();
  for (const s of scenarios) {
    const kept: string[] = [];
    for (const id of s.setup ?? []) {
      if (id === s.scenarioId) dropped.push(`${s.scenarioId} → itself`);
      else if (!byId.has(id)) dropped.push(`${s.scenarioId} → ${id} (not in run)`);
      else kept.push(id);
    }
    deps.set(s.scenarioId, kept);
  }

  const state = new Map<string, "visiting" | "done">();
  const ordered: Scenario[] = [];
  const visit = (id: string) => {
    if (state.get(id) === "done") return;
    state.set(id, "visiting");
    for (const dep of deps.get(id) ?? []) {
      if (state.get(dep) === "visiting") {
        dropped.push(`${id} → ${dep} (cycle)`);
        continue;
      }
      visit(dep);
    }
    state.set(id, "done");
    ordered.push(byId.get(id)!);
  };
  for (const s of scenarios) visit(s.scenarioId);
  return { ordered, dropped };
}

/** IDs to run when the user asks for a subset: the subset plus, transitively, everything it needs as setup. */
export function withSetupClosure(all: Scenario[], ids: string[]): string[] {
  const byId = new Map(all.map((s) => [s.scenarioId, s]));
  const out = new Set<string>();
  const stack = [...ids];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id) || !byId.has(id)) continue;
    out.add(id);
    for (const dep of byId.get(id)!.setup ?? []) stack.push(dep);
  }
  return [...out];
}

/** Why a scenario must not run yet, given the runs already produced in this run; undefined if it may run. */
export function setupBlockReason(s: Scenario, latest: Map<string, ScenarioRun>): string | undefined {
  for (const id of s.setup ?? []) {
    const r = latest.get(id);
    if (!r) return `setup ${id} has not run in this run`;
    if (r.status !== "PASSED") return `setup ${id} did not pass (${r.status}: ${r.summary.slice(0, 140)})`;
  }
  return undefined;
}

/** Fill in setup links from an external map for scenarios that do not already declare their own. */
export function applySetupLinks(scenarios: Scenario[], links: Record<string, string[]>): Scenario[] {
  return scenarios.map((s) => (s.setup?.length || !links[s.scenarioId]?.length ? s : { ...s, setup: links[s.scenarioId] }));
}

/** A run record for a scenario that was not executed because its setup failed. */
export function setupBlockedRun(s: Scenario, reason: string): ScenarioRun {
  return {
    scenarioId: s.scenarioId,
    epic: s.epic,
    title: s.title,
    personaUsed: s.persona,
    status: "BLOCKED",
    severity: "MAJOR",
    specCompatibilityScore: 0,
    summary: `Execution blocked: ${reason}. 0/${s.acceptanceCriteria.length} criteria were evaluated.`,
    acceptanceCriteriaResults: s.acceptanceCriteria.map((a) => ({
      acId: a.acId,
      requirement: a.requirement,
      passed: false,
      expected: a.requirement,
      actual: "Not executed: setup did not pass.",
    })),
    defects: [],
    artifacts: {},
    poRecommendations: ["Fix the setup scenario it depends on, then re-run this one."],
    trace: [],
    stepsUsed: 0,
    durationMs: 0,
  };
}
