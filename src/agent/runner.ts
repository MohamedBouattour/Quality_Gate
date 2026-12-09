import fs from "node:fs/promises";
import path from "node:path";
import { config, liveDir, videoDir } from "../config.js";
import { chat, type ChatMessage } from "../llm/ollama.js";
import { extractJson } from "../llm/extractJson.js";
import { createPlaywrightMcp, toOpenAiTools, type McpHandle } from "./mcp.js";
import { PO_SYSTEM_PROMPT, buildScenarioBrief } from "./prompt.js";
import { pruneSnapshots } from "./prune.js";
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

async function saveLiveFrame(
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
  meta: Omit<LiveFrame, "imageFile" | "seq">
): Promise<void> {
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
  }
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
  let lastPageUrl: string | undefined;

  try {
    mcp = await createPlaywrightMcp({ headed: opts.headed });
    const openaiTools = toOpenAiTools(mcp.tools);

    const messages: ChatMessage[] = [
      { role: "system", content: PO_SYSTEM_PROMPT },
      {
        role: "user",
        content: buildScenarioBrief(scenario, personaKey, persona, config.maxStepsPerScenario),
      },
    ];

    for (let step = 1; step <= config.maxStepsPerScenario; step++) {
      if (opts.signal?.aborted) {
        verdict = blockedVerdict(scenario, personaKey, "Run stopped by user.");
        break;
      }

      stepsUsed = step;
      const { content, toolCalls } = await chat(messages, openaiTools, {
        phase: "run",
        scenarioId: scenario.scenarioId,
        step,
        think: opts.think,
        signal: opts.signal,
      });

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
        if (opts.signal?.aborted) {
          verdict = blockedVerdict(scenario, personaKey, "Run stopped by user.");
          break;
        }
        const t0 = Date.now();
        let ok = true;
        let resultText = "";
        let rawRes: unknown = null;
        try {
          rawRes = await mcp!.client.callTool({ name: tc.name, arguments: tc.arguments });
          resultText = stringifyToolResult(rawRes);
          if ((rawRes as any)?.isError) ok = false;
        } catch (err) {
          ok = false;
          resultText = `Tool error: ${(err as Error).message}`;
        }
        const maybeUrl = extractPageUrl(resultText) ?? (typeof tc.arguments?.url === "string" ? tc.arguments.url : undefined);
        if (maybeUrl) lastPageUrl = maybeUrl;

        const latencyMs = Date.now() - t0;
        const summary = summarizeResult(resultText);
        trace.push({ step, tool: tc.name, args: tc.arguments, ok, latencyMs, summary });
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

        await captureLivePreview(mcp!, tc.name, rawRes, {
          scenarioId: scenario.scenarioId,
          title: scenario.title,
          persona: personaKey,
          step,
          tool: tc.name,
          pageUrl: lastPageUrl,
          at: new Date().toISOString(),
        });
      }

      if (verdict) break;
      pruneSnapshots(messages, config.snapshotsToKeep);
    }

    if (!verdict) {
      verdict = blockedVerdict(
        scenario,
        personaKey,
        `Step cap (${config.maxStepsPerScenario} interactions) reached without a final verdict; scenario incomplete.`
      );
    }
  } catch (err) {
    verdict = verdict ?? blockedVerdict(scenario, personaKey, `Agent error: ${(err as Error).message}`);
  } finally {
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
