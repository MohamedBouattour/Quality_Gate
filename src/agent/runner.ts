import fs from "node:fs/promises";
import path from "node:path";
import { config, liveDir, videoDir } from "../config.js";
import { chatSafe, type ChatMessage } from "../llm/ollama.js";
import { extractJson } from "../llm/extractJson.js";
import { createPlaywrightMcp, toOpenAiTools, type McpHandle } from "./mcp.js";
import { PO_SYSTEM_PROMPT, buildScenarioBrief } from "./prompt.js";
import { pruneSnapshots } from "./prune.js";
import { validateScenarioRun } from "./validator.js";
import { emitEvent } from "../events.js";
import type {
  Defect,
  LiveFrame,
  Scenario,
  ScenarioRun,
  ScenarioStatus,
  Severity,
  TraceEntry,
  UsersFile,
  ValidationReport,
  Verdict,
} from "../types.js";

const STATUSES: ScenarioStatus[] = ["PASSED", "FAILED", "BLOCKED", "NEEDS_CLARIFICATION"];
const SEVERITIES: Severity[] = ["NONE", "MINOR", "MAJOR", "CRITICAL"];
const MAX_TOOL_RESULT_CHARS = 60_000;
const SKIP_PREVIEW_TOOLS = new Set([
  "browser_close",
  "browser_stop_video",
  "browser_start_video",
  "browser_video_show_actions",
  "browser_video_chapter",
  "browser_console_messages",
  "browser_network_requests",
]);

/** How often the background frame pump captures a preview frame while a scenario
 *  runs. Keeps the dashboard preview live between tool calls / during long LLM turns. */
const LIVE_PUMP_INTERVAL_MS = 2500;

/** Simple boolean mutex shared by the background pump and the per-tool-call
 *  capture, so only one screenshot request hits the MCP client at a time. */
interface CaptureLock {
  busy: boolean;
}

/** Video-recording instrumentation. These never touch the app and must not
 *  count against the scenario interaction cap (they are mandatory setup steps). */
const VIDEO_ONLY_TOOLS = new Set([
  "browser_start_video",
  "browser_stop_video",
  "browser_video_show_actions",
  "browser_video_chapter",
]);

/** Field types accepted by Playwright MCP browser_fill_form. */
const FILL_FORM_TYPES = new Set(["textbox", "checkbox", "radio", "combobox", "slider"]);

/** Coerce model mistakes in tool arguments instead of failing the step
 *  (e.g. browser_fill_form fields[1].type "spinbutton" is not a valid option). */
function sanitizeToolArgs(name: string, args: Record<string, unknown>): Record<string, unknown> {
  if (name === "browser_fill_form" && Array.isArray(args?.fields)) {
    const fields = (args.fields as Array<Record<string, unknown>>).map((f) => ({
      ...f,
      type: typeof f?.type === "string" && FILL_FORM_TYPES.has(f.type) ? f.type : "textbox",
    }));
    return { ...args, fields };
  }
  return args;
}

/**
 * The model often guesses an element's widget type wrong when filling forms
 * ("Not a checkbox or radio button", "Element is not a <select> element").
 * One retry with the offending field coerced to "textbox" salvages most of
 * these steps; the model still adapts on its own when even that fails.
 */
async function retryFillFormAsTextbox(
  mcp: McpHandle,
  args: Record<string, unknown>,
  errorText: string
): Promise<{ result: unknown; changed: string[] } | null> {
  if (!Array.isArray(args?.fields)) return null;
  const fields = args.fields as Array<Record<string, unknown>>;
  const ref = errorText.match(/aria-ref=([\w-]+)/)?.[1];
  const changed: string[] = [];
  const coerced = fields.map((f) => {
    if (f?.type === "textbox") return f;
    const isTarget = ref ? [f?.name, f?.target, f?.ref].includes(ref) : true;
    if (isTarget) {
      changed.push(String(f?.name ?? "?"));
      return { ...f, type: "textbox" };
    }
    return f;
  });
  if (!changed.length) return null;
  const result = await mcp.client.callTool({ name: "browser_fill_form", arguments: { ...args, fields: coerced } });
  return { result, changed };
}

let frameSeq = 0;

function extractImageFromResult(res: unknown): { data: string; mimeType: string } | null {
  const r = res as { content?: Array<{ type?: string; data?: string; mimeType?: string }> };
  for (const part of r?.content ?? []) {
    if (part?.type === "image" && typeof part.data === "string" && part.data.length > 0) {
      return { data: part.data, mimeType: part.mimeType ?? "image/jpeg" };
    }
  }
  return null;
}

function extractPageUrl(text: string): string | undefined {
  const match = text.match(/Page URL:\s*(\S+)/i);
  return match?.[1];
}

function extractSavedImagePath(res: unknown): string | undefined {
  const text = stringifyToolResult(res);
  const match = text.match(/([^\s"'`<>]+\.(?:png|jpe?g))/i);
  return match?.[1];
}

export async function saveLiveFrame(
  buf: Buffer,
  ext: "jpg" | "png",
  meta: Omit<LiveFrame, "imageFile" | "seq">
): Promise<void> {
  await fs.mkdir(liveDir, { recursive: true });
  const filename = `latest.${ext}`;
  const imgTarget = path.join(liveDir, filename);
  const imgTmp = path.join(liveDir, `${filename}.tmp`);
  await fs.writeFile(imgTmp, buf);
  await fs.rename(imgTmp, imgTarget);

  const frame: LiveFrame = {
    ...meta,
    imageFile: `live/${filename}`,
    seq: ++frameSeq,
  };
  const metaTarget = path.join(liveDir, "latest.json");
  const metaTmp = path.join(liveDir, "latest.json.tmp");
  await fs.writeFile(metaTmp, JSON.stringify(frame), "utf8");
  await fs.rename(metaTmp, metaTarget);

  await emitEvent({ type: "frame", ...frame });
}

async function captureLivePreview(
  mcp: McpHandle,
  toolName: string,
  toolResult: unknown,
  meta: Omit<LiveFrame, "imageFile" | "seq">,
  lock?: CaptureLock
): Promise<void> {
  const acquired = lock !== undefined && !lock.busy;
  if (lock && !acquired) return; // someone else holds the capture lock
  if (lock) lock.busy = true;
  try {
    const inline = extractImageFromResult(toolResult);
    if (inline) {
      const ext: "jpg" | "png" = inline.mimeType.toLowerCase().includes("png") ? "png" : "jpg";
      await saveLiveFrame(Buffer.from(inline.data, "base64"), ext, meta);
      return;
    }

    if (SKIP_PREVIEW_TOOLS.has(toolName)) return;
    if (!mcp.tools.some((t) => t.name === "browser_take_screenshot")) return;

    let shotRes: unknown;
    try {
      shotRes = await mcp.client.callTool({ name: "browser_take_screenshot", arguments: { type: "jpeg" } });
      if ((shotRes as any)?.isError) {
        shotRes = await mcp.client.callTool({ name: "browser_take_screenshot", arguments: {} });
      }
    } catch {
      shotRes = await mcp.client.callTool({ name: "browser_take_screenshot", arguments: {} });
    }

    const shotInline = extractImageFromResult(shotRes);
    if (shotInline) {
      const ext: "jpg" | "png" = shotInline.mimeType.toLowerCase().includes("png") ? "png" : "jpg";
      await saveLiveFrame(Buffer.from(shotInline.data, "base64"), ext, meta);
      return;
    }

    const savedPath = extractSavedImagePath(shotRes);
    if (savedPath) {
      const candidates = path.isAbsolute(savedPath)
        ? [savedPath]
        : [path.join(videoDir, savedPath), path.resolve(savedPath)];
      for (const candidate of candidates) {
        try {
          const buf = await fs.readFile(candidate);
          const ext: "jpg" | "png" = candidate.toLowerCase().endsWith(".png") ? "png" : "jpg";
          await saveLiveFrame(buf, ext, meta);
          return;
        } catch {
          /* try next candidate */
        }
      }
    }
  } catch {
    /* live preview is best-effort and must never interrupt a scenario */
  } finally {
    if (lock && acquired) lock.busy = false;
  }
}

/**
 * Background frame pump — keeps the live preview genuinely live.
 *
 * The per-tool-call capture only fires after each tool finishes, so during long
 * LLM turns the dashboard preview sits frozen on a stale snapshot. This pump
 * grabs a fresh browser screenshot every LIVE_PUMP_INTERVAL_MS while the
 * scenario is executing, skipped whenever a capture/tool call holds the lock.
 * Best-effort by design: every error is swallowed and it never blocks the loop.
 */
function startLiveFramePump(
  mcp: McpHandle,
  meta: Omit<LiveFrame, "imageFile" | "seq">,
  opts: { signal?: AbortSignal; lock: CaptureLock }
): () => void {
  let stopped = false;
  const timer = setInterval(() => {
    if (stopped || opts.lock.busy || opts.signal?.aborted) return;
    opts.lock.busy = true;
    void (async () => {
      try {
        let shotRes: unknown;
        try {
          shotRes = await mcp.client.callTool({ name: "browser_take_screenshot", arguments: { type: "jpeg" } });
          if ((shotRes as any)?.isError) {
            shotRes = await mcp.client.callTool({ name: "browser_take_screenshot", arguments: {} });
          }
        } catch {
          shotRes = await mcp.client.callTool({ name: "browser_take_screenshot", arguments: {} });
        }
        const inline = extractImageFromResult(shotRes);
        if (inline) {
          const ext: "jpg" | "png" = inline.mimeType.toLowerCase().includes("png") ? "png" : "jpg";
          await saveLiveFrame(Buffer.from(inline.data, "base64"), ext, {
            ...meta,
            at: new Date().toISOString(),
          });
        }
      } catch {
        /* best-effort */
      } finally {
        opts.lock.busy = false;
      }
    })();
  }, LIVE_PUMP_INTERVAL_MS);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

function stringifyToolResult(result: unknown): string {
  const r = result as { content?: Array<{ type: string; text?: string }> };
  const parts = r?.content ?? [];
  const texts: string[] = [];
  for (const part of parts) {
    if (part?.type === "text" && typeof part.text === "string") texts.push(part.text);
    else if (part?.type === "image") texts.push("[screenshot image returned]");
  }
  const joined = texts.join("\n") || JSON.stringify(result ?? {});
  return joined.length > MAX_TOOL_RESULT_CHARS ? joined.slice(0, MAX_TOOL_RESULT_CHARS) + "…[truncated]" : joined;
}

function summarizeResult(text: string): string {
  const first = text.split("\n").find((l) => l.trim().length > 0) ?? "";
  return first.trim().slice(0, 120);
}

function normalizeVerdict(raw: any, scenario: Scenario, personaKey: string): Verdict {
  const status: ScenarioStatus = STATUSES.includes(raw?.status) ? raw.status : "NEEDS_CLARIFICATION";
  const severity: Severity = SEVERITIES.includes(raw?.severity)
    ? raw.severity
    : status === "PASSED"
      ? "NONE"
      : "MAJOR";

  const acResults = Array.isArray(raw?.acceptanceCriteriaResults) && raw.acceptanceCriteriaResults.length
    ? raw.acceptanceCriteriaResults.map((a: any) => ({
        acId: String(a?.acId ?? "AC-?"),
        requirement: String(a?.requirement ?? ""),
        passed: Boolean(a?.passed),
        expected: String(a?.expected ?? ""),
        actual: String(a?.actual ?? ""),
        timestampHint: a?.timestampHint ? String(a.timestampHint) : undefined,
      }))
    : scenario.acceptanceCriteria.map((a) => ({
        acId: a.acId,
        requirement: a.requirement,
        passed: false,
        expected: a.requirement,
        actual: "Not verified before step cap was reached.",
      }));

  const defects: Defect[] = (Array.isArray(raw?.defects) ? raw.defects : []).map((d: any) => ({
    title: String(d?.title ?? "Unnamed defect"),
    stepsToReproduce: Array.isArray(d?.stepsToReproduce) ? d.stepsToReproduce.map(String) : [],
    expected: String(d?.expected ?? ""),
    actual: String(d?.actual ?? ""),
    consoleOrNetworkErrors: Array.isArray(d?.consoleOrNetworkErrors)
      ? d.consoleOrNetworkErrors.map(String)
      : undefined,
  }));

  const score = Number.isFinite(Number(raw?.specCompatibilityScore))
    ? Math.min(100, Math.max(0, Math.round(Number(raw.specCompatibilityScore))))
    : 0;

  return {
    scenarioId: scenario.scenarioId,
    epic: String(raw?.epic ?? scenario.epic),
    title: String(raw?.title ?? scenario.title),
    personaUsed: String(raw?.personaUsed ?? personaKey),
    status,
    severity,
    specCompatibilityScore: score,
    summary: String(raw?.summary ?? "No summary provided by the agent."),
    acceptanceCriteriaResults: acResults,
    defects,
    artifacts: {
      videoFile: raw?.artifacts?.videoFile ? String(raw.artifacts.videoFile) : `${scenario.scenarioId}.webm`,
      failureScreenshot: raw?.artifacts?.failureScreenshot ? String(raw.artifacts.failureScreenshot) : undefined,
    },
    poRecommendations: Array.isArray(raw?.poRecommendations) ? raw.poRecommendations.map(String) : [],
  };
}

function blockedVerdict(scenario: Scenario, personaKey: string, reason: string): Verdict {
  return normalizeVerdict(
    {
      status: "BLOCKED",
      severity: "MAJOR",
      summary: reason,
      specCompatibilityScore: 0,
      acceptanceCriteriaResults: [],
      defects: [],
      poRecommendations: ["Investigate why the agent could not complete this scenario (app down? selector never found?)."],
    },
    scenario,
    personaKey
  );
}

const STATUS_RANK: Record<ScenarioStatus, number> = {
  PASSED: 0,
  NEEDS_CLARIFICATION: 1,
  BLOCKED: 2,
  FAILED: 3,
};

/**
 * Merge the validator sub-agent's independent review into the executor's verdict.
 * The validator can only make a verdict *worse* (never silently upgrade a failure),
 * based on concrete findings in the logged process: failed/contradicted steps,
 * missing evidence, or a login that was never actually verified.
 */
function mergeValidation(
  verdict: Verdict,
  validation: ValidationReport
): Verdict & { validation: ValidationReport } {
  const hardFailures = validation.steps.filter(
    (s) =>
      (s.verdict === "FAILED" || s.verdict === "ISSUE") &&
      // Video-recording setup that errored before any page was open is
      // instrumentation noise, not a test failure — never revise on it.
      !VIDEO_ONLY_TOOLS.has(s.tool)
  );
  const blockingDefects = validation.missedDefects.filter((d) => d.severity !== "MINOR");
  const loginContradicted = validation.loginVerified === false && verdict.status === "PASSED";
  const shouldRevise =
    !validation.agree ||
    hardFailures.length > 0 ||
    blockingDefects.length > 0 ||
    loginContradicted ||
    (verdict.status === "PASSED" && validation.evidenceGaps.length > 0);

  if (!shouldRevise) return { ...verdict, validation };

  let status = validation.revisedStatus;
  if (!status) {
    if (verdict.status === "PASSED") status = "FAILED";
    else if (STATUS_RANK[validation.revisedStatus ?? "NEEDS_CLARIFICATION"] > STATUS_RANK[verdict.status]) {
      status = validation.revisedStatus;
    }
  }
  status = status ?? verdict.status;

  const severityRank: Record<Severity, number> = { NONE: 0, MINOR: 1, MAJOR: 2, CRITICAL: 3 };
  let severity = validation.revisedSeverity ?? verdict.severity;
  for (const d of blockingDefects) {
    if (severityRank[d.severity] > severityRank[severity]) severity = d.severity;
  }
  if (status === "PASSED" && severityRank[severity] > 0) status = "FAILED";

  const notes: string[] = [];
  if (loginContradicted) notes.push("Login was not verified as successful in the logged process.");
  if (hardFailures.length) {
    notes.push(
      `Validator flagged step(s) ${hardFailures.map((s) => `#${s.step} (${s.tool})`).join(", ")}: ` +
        hardFailures.slice(0, 2).map((s) => s.note).join(" ")
    );
  }
  if (blockingDefects.length) {
    notes.push(`Missed defects: ${blockingDefects.map((d) => d.title).join("; ")}`);
  }
  if (verdict.status === "PASSED" && validation.evidenceGaps.length) {
    notes.push(`Evidence gaps: ${validation.evidenceGaps.slice(0, 3).join("; ")}`);
  }

  const merged: Verdict = {
    ...verdict,
    status,
    severity,
    summary: `${verdict.summary} [Validator] ${validation.rationale} ${notes.join(" ")}`.trim(),
  };
  if (status !== verdict.status && status === "FAILED" && verdict.status === "PASSED") {
    merged.defects = [
      ...verdict.defects,
      ...blockingDefects.map((d) => ({
        title: `[Validator] ${d.title}`,
        stepsToReproduce: [],
        expected: "Scenario should pass with verifiable evidence.",
        actual: d.evidence,
      })),
    ];
  }
  return { ...merged, validation };
}

/** Delete the recorded video when the scenario passed (artifact cleanup per plan). */
async function cleanupVideoIfPassed(scenarioId: string, status: ScenarioStatus): Promise<void> {
  if (status !== "PASSED") return;
  try {
    const files = await fs.readdir(videoDir);
    for (const f of files) {
      if (f.startsWith(scenarioId) && /\.(webm|mp4)$/i.test(f)) {
        await fs.rm(path.join(videoDir, f), { force: true });
      }
    }
  } catch {
    /* video dir may not exist */
  }
}

function tryParseVerdict(content: string, scenario: Scenario, personaKey: string): Verdict | null {
  try {
    const raw = extractJson(content);
    if (!raw || typeof raw !== "object" || !raw.status) return null;
    return normalizeVerdict(raw, scenario, personaKey);
  } catch {
    return null;
  }
}

export interface RunScenarioOptions {
  keepVideoOnPass?: boolean;
  headed?: boolean;
  think?: boolean;
  signal?: AbortSignal;
}

/**
 * Stage B — isolated execution loop for a single scenario:
 * fresh browser (new MCP process), video recording, snapshot pruning, hard step cap.
 */
export async function runScenario(
  scenario: Scenario,
  users: UsersFile,
  opts: RunScenarioOptions = {}
): Promise<ScenarioRun> {
  const startedAt = Date.now();
  const personaKey = users.roles[scenario.persona] ? scenario.persona : Object.keys(users.roles)[0];
  const persona = users.roles[personaKey];
  const trace: TraceEntry[] = [];

  emitEvent({ type: "scenario-start", scenarioId: scenario.scenarioId, title: scenario.title, persona: personaKey, at: new Date().toISOString() });

  let mcp: McpHandle | null = null;
  let verdict: Verdict | null = null;
  let stepsUsed = 0;
  let appSteps = 0;
  let lastPageUrl: string | undefined;
  let lastSig = "";
  let repeatCount = 0;
  let videoCalls = 0;
  let forceVerdict = false;
  let stopLiveFramePump: (() => void) | null = null;
  const captureLock: CaptureLock = { busy: false };

  try {
    mcp = await createPlaywrightMcp({ headed: opts.headed });
    const openaiTools = toOpenAiTools(mcp.tools);

    // Continuous preview frames: the pump refreshes the dashboard preview every
    // few seconds (especially during long LLM turns), pausing while an action
    // or a per-tool capture holds the lock.
    const pumpMeta: Omit<LiveFrame, "imageFile" | "seq"> = {
      scenarioId: scenario.scenarioId,
      title: scenario.title,
      persona: personaKey,
      step: 0,
      tool: "browser_take_screenshot",
      pageUrl: undefined,
      at: new Date().toISOString(),
    };
    stopLiveFramePump = startLiveFramePump(mcp, pumpMeta, { signal: opts.signal, lock: captureLock });

    const messages: ChatMessage[] = [
      { role: "system", content: PO_SYSTEM_PROMPT },
      {
        role: "user",
        content: buildScenarioBrief(scenario, personaKey, persona, config.maxStepsPerScenario),
      },
    ];

    for (let step = 1; step <= config.maxStepsPerScenario * 2; step++) {
      if (opts.signal?.aborted) {
        verdict = blockedVerdict(scenario, personaKey, "Run stopped by user.");
        break;
      }

      stepsUsed = step;
      const chatOpts = {
        phase: "run" as const,
        scenarioId: scenario.scenarioId,
        step,
        think: opts.think ?? config.runThink,
        signal: opts.signal,
      };
      const chatResult = await chatSafe(messages, openaiTools, chatOpts);
      const { content, toolCalls } = chatResult;

      if (toolCalls.length === 0) {
        const parsed = tryParseVerdict(content, scenario, personaKey);
        if (parsed) {
          verdict = parsed;
          break;
        }
        // Model produced prose instead of tools/verdict: nudge it back on script.
        messages.push({ role: "assistant", content });
        messages.push({
          role: "user",
          content:
            "Respond ONLY with the final JSON verdict object now (no prose, no markdown fences). " +
            "If you have not finished verifying, continue with tool calls instead.",
        });
        continue;
      }

      messages.push({
        role: "assistant",
        content: content || "",
        tool_calls: toolCalls.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
        })),
      });

      for (const tc of toolCalls) {
        // Repeat guard: identical consecutive calls (e.g. 32x browser_stop_video) are
        // answered synthetically; after 3 the verdict is forced.
        const sig = tc.name + JSON.stringify(tc.arguments);
        repeatCount = sig === lastSig ? repeatCount + 1 : 1;
        lastSig = sig;
        if (VIDEO_ONLY_TOOLS.has(tc.name) && ++videoCalls > 8) repeatCount = Math.max(repeatCount, 3);
        if (repeatCount >= 2) {
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            name: tc.name,
            content: "Already done. Do not repeat this call — output the final JSON verdict now.",
          });
          if (repeatCount >= 3) forceVerdict = true;
          continue;
        }
        if (opts.signal?.aborted) {
          verdict = blockedVerdict(scenario, personaKey, "Run stopped by user.");
          break;
        }
        const t0 = Date.now();
        // Pause the preview pump while this action runs, so it never screenshots
        // mid-navigation and never races the scenario's own MCP traffic.
        captureLock.busy = true;
        let ok = true;
        let resultText = "";
        let rawRes: unknown = null;
        try {
          rawRes = await mcp!.client.callTool({ name: tc.name, arguments: sanitizeToolArgs(tc.name, tc.arguments) });
          resultText = stringifyToolResult(rawRes);
          if ((rawRes as any)?.isError) ok = false;
        } catch (err) {
          ok = false;
          resultText = `Tool error: ${(err as Error).message}`;
        }
        // Salvage browser_fill_form steps when the model mislabeled a widget type.
        if (!ok && tc.name === "browser_fill_form") {
          try {
            const retry = await retryFillFormAsTextbox(mcp!, tc.arguments, resultText);
            if (retry) {
              rawRes = retry.result;
              resultText = stringifyToolResult(rawRes);
              ok = !(rawRes as any)?.isError;
              resultText += `\n[auto-retry with ${retry.changed.join(", ")} coerced to textbox: ${ok ? "succeeded" : "still failed"}]`;
            }
          } catch {
            /* keep the original error result */
          }
        }
        const maybeUrl = extractPageUrl(resultText) ?? (typeof tc.arguments?.url === "string" ? tc.arguments.url : undefined);
        if (maybeUrl) lastPageUrl = maybeUrl;
        // Keep the pump's frame metadata current before it resumes.
        pumpMeta.step = step;
        pumpMeta.pageUrl = lastPageUrl;
        pumpMeta.at = new Date().toISOString();

        const latencyMs = Date.now() - t0;
        const summary = summarizeResult(resultText);
        trace.push({
          step,
          tool: tc.name,
          args: tc.arguments,
          ok,
          latencyMs,
          summary,
          detail: resultText.slice(0, 1_500),
          pageUrl: lastPageUrl,
        });
        emitEvent({
          type: "tool-call",
          scenarioId: scenario.scenarioId,
          step,
          tool: tc.name,
          ok,
          latencyMs,
          summary: `${tc.name} → ${summary}`,
          at: new Date().toISOString(),
        });
        messages.push({ role: "tool", tool_call_id: tc.id, name: tc.name, content: resultText });

        // Action finished: hand the capture lock over to the per-tool preview
        // capture, which releases it when done (the pump resumes after that).
        captureLock.busy = false;
        await captureLivePreview(mcp!, tc.name, rawRes, {
          scenarioId: scenario.scenarioId,
          title: scenario.title,
          persona: personaKey,
          step,
          tool: tc.name,
          pageUrl: lastPageUrl,
          at: new Date().toISOString(),
        }, captureLock);
      }

      if (verdict) break;
      if (forceVerdict) {
        messages.push({ role: "user", content: "Stop calling tools. Respond ONLY with the final JSON verdict object now." });
        forceVerdict = false;
        repeatCount = 0;
      }
      // Video instrumentation (start/show/chapter/stop) is mandatory setup mandated
      // by the system prompt — it never interacts with the app, so it does not
      // consume the scenario's interaction budget.
      if (toolCalls.some((tc) => !VIDEO_ONLY_TOOLS.has(tc.name))) appSteps++;
      if (appSteps >= config.maxStepsPerScenario) break;
      pruneSnapshots(messages, config.snapshotsToKeep);
    }

    // The browser session is idle from here on (validator pass, verdict merge) —
    // stop pumping frames so the preview shows the scenario's final state.
    stopLiveFramePump?.();
    stopLiveFramePump = null;

    if (!verdict) {
      verdict = blockedVerdict(
        scenario,
        personaKey,
        `Step cap (${config.maxStepsPerScenario} app interactions, ${stepsUsed} agent turns) reached without a final verdict; scenario incomplete.`
      );
    }

    // Validator sub-agent: an independent LLM pass re-checks every logged step
    // (screen-agnostic — it reviews the recorded evidence, not the UI).
    if (config.validateSteps) {
      try {
        const validation = await validateScenarioRun(scenario, personaKey, trace, {
          think: opts.think,
          signal: opts.signal,
        });
        if (validation) {
          verdict = mergeValidation(verdict, validation);
          emitEvent({
            type: "log",
            message: `Validator ${scenario.scenarioId}: ${validation.agree ? "agrees" : "revised"} — ${validation.rationale.slice(0, 160)}`,
            at: new Date().toISOString(),
          });
        }
      } catch (err) {
        emitEvent({
          type: "log",
          message: `Validator ${scenario.scenarioId}: skipped (${(err as Error).message.slice(0, 120)})`,
          at: new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    verdict = verdict ?? blockedVerdict(scenario, personaKey, `Agent error: ${(err as Error).message}`);
  } finally {
    stopLiveFramePump?.();
    stopLiveFramePump = null;
    await mcp?.close();
  }

  if (!opts.keepVideoOnPass) {
    await cleanupVideoIfPassed(scenario.scenarioId, verdict!.status);
  }

  const run: ScenarioRun = {
    ...verdict!,
    trace,
    stepsUsed,
    durationMs: Date.now() - startedAt,
  };

  emitEvent({
    type: "scenario-end",
    scenarioId: scenario.scenarioId,
    status: run.status,
    severity: run.severity,
    at: new Date().toISOString(),
  });

  return run;
}
