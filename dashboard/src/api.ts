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

export interface TraceEntry {
  step: number;
  tool: string;
  ok: boolean;
  latencyMs: number;
  summary: string;
}

export interface ScenarioRun {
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
  trace: TraceEntry[];
  stepsUsed: number;
  durationMs: number;
}

export interface RunReport {
  runId: string | null;
  model: string;
  startedAt: string | null;
  finishedAt?: string;
  scenarios: ScenarioRun[];
}

export interface BacklogScenario {
  scenarioId: string;
  epic: string;
  title: string;
  persona: string;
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
  numCtx?: number;
  think?: boolean;
  humanMode?: boolean;
  startedAt: string | null;
  lastError: string | null;
}

export interface LiveEvent {
  type: string;
  scenarioId?: string;
  title?: string;
  persona?: string;
  tool?: string;
  step?: number;
  ok?: boolean;
  latencyMs?: number;
  summary?: string;
  status?: ScenarioStatus;
  severity?: Severity;
  message?: string;
  pageUrl?: string;
  /** Step detail (tool-call events from the scripted executor). */
  description?: string;
  target?: Record<string, unknown>;
  value?: string;
  acId?: string;
  expected?: string;
  actual?: string;
  screenshot?: string;
  at: string;
}

/** Full per-scenario JSON log written by the executor (artifacts/logs/<scenarioId>.json). */
export function scenarioLogUrl(scenarioId: string): string {
  return `/api/artifacts/logs/${encodeURIComponent(scenarioId.replace(/[^\w.-]/g, "_"))}.json`;
}

export async function fetchReport(): Promise<RunReport> {
  const res = await fetch("/api/report");
  return res.json();
}

export async function fetchStatus(): Promise<RunnerStatus> {
  const res = await fetch("/api/status");
  return res.json();
}

export async function fetchLatestFrame(): Promise<LiveFrame | null> {
  const res = await fetch("/api/live/latest", { cache: "no-store" });
  return res.json();
}

export interface SpecFileInfo {
  name: string;
  sizeBytes: number;
}

export interface SpecListResponse {
  specsDir: string;
  selected: string;
  files: SpecFileInfo[];
}

export interface SpecFileContent {
  name: string;
  content: string;
  sizeBytes: number;
  estimatedTokens: number;
}

export async function fetchSpecs(): Promise<SpecListResponse> {
  const res = await fetch("/api/specs");
  return res.json();
}

export async function fetchSpecContent(name: string): Promise<SpecFileContent> {
  const res = await fetch(`/api/specs/${encodeURIComponent(name)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

export async function selectSpec(
  name: string
): Promise<{ selected?: string; specFile?: string; error?: string }> {
  const res = await fetch("/api/spec", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  return res.json();
}

export async function triggerPlan(body?: {
  specFile?: string;
  think?: boolean;
}): Promise<{ started?: boolean; error?: string }> {
  const res = await fetch("/api/plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  return res.json();
}

export async function triggerAuto(body?: { headed?: boolean; skipDiscovery?: boolean; humanMode?: boolean }): Promise<{ started?: boolean; error?: string }> {
  const res = await fetch("/api/auto", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  return res.json();
}

export async function triggerRun(body: {
  headed?: boolean;
  appBaseUrl?: string;
  specFile?: string;
  think?: boolean;
  scenarioIds?: string[];
  humanMode?: boolean;
}): Promise<{ started?: boolean; error?: string }> {
  const res = await fetch("/api/run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function fetchTickets(): Promise<Ticket[]> {
  const res = await fetch("/api/tickets");
  const data = await res.json();
  return Array.isArray(data?.tickets) ? data.tickets : [];
}

export async function updateTicketStatus(
  id: string,
  status: TicketStatus
): Promise<Ticket> {
  const res = await fetch(`/api/tickets/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

export async function stopRun(): Promise<{ stopping: boolean }> {
  const res = await fetch("/api/stop", { method: "POST" });
  return res.json();
}

export interface ModelStatus {
  running: boolean;
  model: string;
  available: boolean;
  sizeBytes: number | null;
  installed: string[];
  contextLength?: number;
  loadedContextLength?: number | null;
  maxContextLength?: number | null;
}

export async function fetchModelStatus(): Promise<ModelStatus> {
  const res = await fetch("/api/model");
  return res.json();
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type ChatStreamEvent =
  | { type: "start"; model: string; numCtx?: number; stage?: string }
  | { type: "thinking"; text: string }
  | { type: "token"; text: string }
  | {
      type: "done";
      promptTokens: number | null;
      responseTokens: number | null;
      elapsedSec: number;
      tokensPerSec: number | null;
      doneReason?: string | null;
    }
  | { type: "error"; message: string };

/** POST a conversation to the local LLM and stream NDJSON progress events. */
export async function streamChat(
  body: { messages?: ChatMessage[]; prompt?: string; fileText?: string; fileName?: string; numCtx?: number; think?: boolean },
  onEvent: (e: ChatStreamEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    onEvent({ type: "error", message: `HTTP ${res.status}` });
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        onEvent(JSON.parse(line) as ChatStreamEvent);
      } catch {
        /* skip malformed line */
      }
    }
  }
}

export const CHAT_SYSTEM_PROMPT =
  "You are the PO Agent assistant. Answer concisely. If a spec file is provided, treat it as the product under review.";

const TOKEN_RE = /[\u3000-\u9fff\uac00-\ud7af]|[\p{L}]+|[0-9]+|\n|[^\s\p{L}0-9]/gu;
const ASCII_WORD_RE = /^[A-Za-z]+$/;
const textEncoder = new TextEncoder();

/** Conservative BPE-aware token estimator tuned for multilingual, Markdown, and numeric specs. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let tokens = 0;
  for (const match of text.matchAll(TOKEN_RE)) {
    const tok = match[0];
    const code = tok.charCodeAt(0);
    if (code >= 0x3000) {
      tokens += 1.5;
    } else if (tok === "\n") {
      tokens += 0.6;
    } else if (ASCII_WORD_RE.test(tok)) {
      tokens += tok.length <= 4 ? 1 : Math.ceil(tok.length / 3.8);
    } else if (/^\p{L}+$/u.test(tok)) {
      tokens += Math.max(1, Math.ceil(tok.length / 2.6));
    } else if (/^[0-9]+$/.test(tok)) {
      tokens += Math.ceil(tok.length / 2);
    } else {
      tokens += 0.85;
    }
  }
  const byteFloor = textEncoder.encode(text).length / 3.1;
  return Math.ceil(Math.max(tokens, byteFloor));
}

/** Estimate total prompt tokens sent to /api/chat (system prompt + file wrapper + user prompt + framing). */
export function estimateChatInputTokens(
  prompt: string,
  fileText?: string,
  fileName?: string
): number {
  if (!prompt && !fileText) return 0;
  const userContent = fileText
    ? `File "${fileName ?? "input.txt"}" (${estimateTokens(fileText)} tokens est.):\n\n${fileText}\n\n---\n\nRequest: ${prompt}`
    : prompt;
  return estimateTokens(CHAT_SYSTEM_PROMPT) + estimateTokens(userContent) + 32;
}

export async function fetchBacklog(): Promise<BacklogScenario[]> {
  const res = await fetch("/api/backlog");
  const data = await res.json();
  return data?.scenarios ?? [];
}

export function subscribeEvents(
  onReport: (r: RunReport) => void,
  onLog: (e: LiveEvent) => void,
  opts?: {
    onBacklog?: (scenarios: BacklogScenario[]) => void;
    onStatus?: (s: RunnerStatus) => void;
    onFrame?: (f: LiveFrame) => void;
    onTickets?: (tickets: Ticket[]) => void;
    onLlm?: (ev: LlmStreamEvent) => void;
  }
): () => void {
  const es = new EventSource("/api/events");
  es.addEventListener("report", (e) => onReport(JSON.parse((e as MessageEvent).data)));
  es.addEventListener("log", (e) => onLog(JSON.parse((e as MessageEvent).data)));
  es.addEventListener("backlog", (e) => {
    const data = JSON.parse((e as MessageEvent).data);
    opts?.onBacklog?.(data?.scenarios ?? []);
  });
  es.addEventListener("status", (e) => opts?.onStatus?.(JSON.parse((e as MessageEvent).data)));
  es.addEventListener("frame", (e) => opts?.onFrame?.(JSON.parse((e as MessageEvent).data)));
  es.addEventListener("tickets", (e) => {
    const data = JSON.parse((e as MessageEvent).data);
    opts?.onTickets?.(Array.isArray(data?.tickets) ? data.tickets : []);
  });
  es.addEventListener("llm", (e) => opts?.onLlm?.(JSON.parse((e as MessageEvent).data)));
  return () => es.close();
}

export function artifactUrl(file: string): string {
  return `/api/artifacts/videos/${file}`;
}
