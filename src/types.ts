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
  /** Test-data management: when set, the scenario is reported BLOCKED with this reason without running. */
  skipReason?: string;
  /**
   * Scenario IDs that must PASS earlier in the same run because they create the state this scenario needs
   * (e.g. ACC05 needs the access request that ACC03 submits). Dependents are blocked when a setup did not pass.
   */
  setup?: string[];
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
  /** Longer result excerpt kept for the validator sub-agent (not shown in the live feed). */
  detail?: string;
  pageUrl?: string;
}

/** One step as reviewed by the validator sub-agent. */
export interface StepValidation {
  step: number;
  tool: string;
  verdict: "OK" | "ISSUE" | "FAILED" | "INSUFFICIENT_EVIDENCE";
  note: string;
}

/** Output of the validator sub-agent: an independent review of every logged step. */
export interface ValidationReport {
  steps: StepValidation[];
  loginVerified?: boolean;
  evidenceGaps: string[];
  missedDefects: Array<{ title: string; severity: Severity; evidence: string }>;
  agree: boolean;
  revisedStatus?: ScenarioStatus;
  revisedSeverity?: Severity;
  rationale: string;
}

export interface ScenarioRun extends Verdict {
  trace: TraceEntry[];
  stepsUsed: number;
  durationMs: number;
  validation?: ValidationReport;
  /** How this run was produced (deterministic executor stats). */
  execution?: {
    executor: "deterministic" | "agent";
    planSource: "cache" | "llm";
    llmCalls: number;
    repairs: number;
    checkpoints: number;
    diagnoses?: number;
  };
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

export type TicketStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type TicketType = "BUG" | "BLOCKER" | "CLARIFICATION" | "TASK";

export interface Ticket {
  id: string;
  runId: string;
  scenarioId: string;
  epic: string;
  title: string;
  type: TicketType;
  severity: Severity;
  status: TicketStatus;
  persona: string;
  expected: string;
  actual: string;
  stepsToReproduce: string[];
  consoleOrNetworkErrors?: string[];
  videoFile?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LlmStreamEvent {
  type: "llm-stream";
  phase: "plan" | "run";
  scenarioId?: string;
  step?: number;
  reset?: boolean;
  done?: boolean;
  thinkingDelta?: string;
  contentDelta?: string;
  promptTokens?: number | null;
  responseTokens?: number | null;
  at: string;
}

export interface RunnerStatus {
  phase: RunnerPhase;
  headed: boolean;
  appBaseUrl: string;
  specFile: string;
  model: string;
  numCtx: number;
  think: boolean;
  /** Training-video mode: visible cursor, human-paced typing and step captions. */
  humanMode?: boolean;
  startedAt: string | null;
  lastError: string | null;
}

export type AgentEvent =
  | { type: "scenario-start"; scenarioId: string; title: string; persona: string; at: string }
  | {
      type: "tool-call";
      scenarioId: string;
      step: number;
      tool: string;
      ok: boolean;
      latencyMs: number;
      summary: string;
      at: string;
      /** Optional step detail (scripted executor), shown in the dashboard feed and its "Copy JSON". */
      description?: string;
      target?: Record<string, unknown>;
      value?: string;
      acId?: string;
      expected?: string;
      actual?: string;
      pageUrl?: string;
      screenshot?: string;
    }
  | ({ type: "frame" } & LiveFrame)
  | LlmStreamEvent
  | { type: "scenario-end"; scenarioId: string; status: ScenarioStatus; severity: Severity; at: string }
  | { type: "run-start"; runId: string; model: string; total: number; at: string }
  | { type: "run-end"; runId: string; at: string }
  | { type: "log"; message: string; at: string };
