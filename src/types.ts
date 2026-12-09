export interface AcceptanceCriterion {
  acId: string;
  requirement: string;
}

export interface Scenario {
  scenarioId: string;
  epic: string;
  title: string;
  persona: string;
  preconditions: string;
  acceptanceCriteria: AcceptanceCriterion[];
}

export interface Persona {
  email: string;
  password: string;
  [key: string]: unknown;
}

export interface UsersFile {
  roles: Record<string, Persona>;
}

export type ScenarioStatus = "PASSED" | "FAILED" | "BLOCKED" | "NEEDS_CLARIFICATION";
export type Severity = "NONE" | "MINOR" | "MAJOR" | "CRITICAL";

export interface ACResult {
  acId: string;
  requirement: string;
  passed: boolean;
  expected: string;
  actual: string;
  timestampHint?: string;
}

export interface Defect {
  title: string;
  stepsToReproduce: string[];
  expected: string;
  actual: string;
  consoleOrNetworkErrors?: string[];
}

export interface Verdict {
  scenarioId: string;
  epic: string;
  title: string;
  personaUsed: string;
  status: ScenarioStatus;
  severity: Severity;
  specCompatibilityScore: number;
  summary: string;
  acceptanceCriteriaResults: ACResult[];
  defects: Defect[];
  artifacts: { videoFile?: string; failureScreenshot?: string };
  poRecommendations: string[];
}

export interface TraceEntry {
  step: number;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  latencyMs: number;
  summary: string;
}

export interface ScenarioRun extends Verdict {
  trace: TraceEntry[];
  stepsUsed: number;
  durationMs: number;
}

export interface RunReport {
  runId: string;
  model: string;
  startedAt: string;
  finishedAt?: string;
  scenarios: ScenarioRun[];
}

export interface LiveFrame {
  scenarioId: string;
  title?: string;
  persona?: string;
  step: number;
  tool: string;
  pageUrl?: string;
  imageFile: string;
  seq: number;
  at: string;
}

export type RunnerPhase = "idle" | "planning" | "running";

export interface RunnerStatus {
  phase: RunnerPhase;
  headed: boolean;
  appBaseUrl: string;
  specFile: string;
  model: string;
  startedAt: string | null;
  lastError: string | null;
}

export type AgentEvent =
  | { type: "scenario-start"; scenarioId: string; title: string; persona: string; at: string }
  | { type: "tool-call"; scenarioId: string; step: number; tool: string; ok: boolean; latencyMs: number; summary: string; at: string }
  | ({ type: "frame" } & LiveFrame)
  | { type: "scenario-end"; scenarioId: string; status: ScenarioStatus; severity: Severity; at: string }
  | { type: "run-start"; runId: string; model: string; total: number; at: string }
  | { type: "run-end"; runId: string; at: string }
  | { type: "log"; message: string; at: string };
