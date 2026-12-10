import { config } from "../config.js";
import { emitEvent } from "../events.js";

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

export interface ChatResponse {
  content: string;
  toolCalls: ToolCall[];
}

export interface ChatOptions {
  signal?: AbortSignal;
  think?: boolean;
  phase?: "plan" | "run";
  scenarioId?: string;
  step?: number;
  /** JSON schema (or "json") forwarded as Ollama `format` => grammar-constrained output. */
  format?: unknown;
  /** Hard server-side bound on generated tokens (thinking + answer). */
  numPredict?: number;
  /** Per-call override of the thinking char cap. */
  thinkingCharCap?: number;
}

function safeParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function toOllamaMessages(messages: ChatMessage[]): Array<Record<string, unknown>> {
  return messages.map((m) => {
    if (m.role === "assistant" && m.tool_calls?.length) {
      return {
        role: "assistant",
        content: m.content,
        tool_calls: m.tool_calls.map((tc) => ({
          id: tc.id,
          type: "function",
          function: {
            name: tc.function.name,
            arguments:
              typeof tc.function.arguments === "string"
                ? safeParse(tc.function.arguments)
                : tc.function.arguments ?? {},
          },
        })),
      };
    }
    if (m.role === "tool") {
      return {
        role: "tool",
        content: m.content,
        ...(m.name ? { tool_name: m.name } : {}),
      };
    }
    return { role: m.role, content: m.content };
  });
}

/**
 * Chat completion against Ollama's native /api/chat endpoint with explicit num_ctx,
 * streaming thinking/content tokens to events.jsonl, and tool-calling support.
 */
export async function chat(
  messages: ChatMessage[],
  tools?: unknown[],
  opts: ChatOptions = {}
): Promise<ChatResponse> {
  const phase = opts.phase ?? "run";
  const body: Record<string, unknown> = {
    model: config.model,
    messages: toOllamaMessages(messages),
    stream: true,
    options: {
      num_ctx: config.numCtx,
      temperature: 0.2,
      num_predict: opts.numPredict ?? (opts.think ? config.numPredictThink : config.numPredict),
    },
    keep_alive: "30m",
  };
  if (opts.format) body.format = opts.format;
  if (tools?.length) body.tools = tools;
  if (typeof opts.think === "boolean") body.think = opts.think;

  await emitEvent({
    type: "llm-stream",
    phase,
    scenarioId: opts.scenarioId,
    step: opts.step,
    reset: true,
    at: new Date().toISOString(),
  });

  const controller = new AbortController();
  const timeoutSignal = AbortSignal.timeout(config.llmTimeoutMs);
  const signal = AbortSignal.any(
    [controller.signal, timeoutSignal, ...(opts.signal ? [opts.signal] : [])]
  );

  const res = await fetch(`${config.ollamaBaseUrl}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    throw new Error(`Ollama HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
  }
  if (!res.body) {
    throw new Error("Ollama returned an empty response body.");
  }

  let content = "";
  const toolCalls: ToolCall[] = [];
  let pendingThinking = "";
  let pendingContent = "";
  let lastFlushAt = Date.now();
  let promptTokens: number | null = null;
  let responseTokens: number | null = null;
  let doneSeen = false;
  let totalThinking = 0;

  const flush = async (isDone = false) => {
    if (!pendingThinking && !pendingContent && !isDone) return;
    const thinkingDelta = pendingThinking || undefined;
    const contentDelta = pendingContent || undefined;
    pendingThinking = "";
    pendingContent = "";
    lastFlushAt = Date.now();
    await emitEvent({
      type: "llm-stream",
      phase,
      scenarioId: opts.scenarioId,
      step: opts.step,
      ...(thinkingDelta ? { thinkingDelta } : {}),
      ...(contentDelta ? { contentDelta } : {}),
      ...(isDone ? { done: true, promptTokens, responseTokens } : {}),
      at: new Date().toISOString(),
    });
  };

  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk as Uint8Array, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.trim()) continue;
      let parsed: any;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue;
      }

      if (typeof parsed.error === "string" && parsed.error) {
        throw new Error(`Ollama error: ${parsed.error}`);
      }

      const msg = parsed.message ?? {};
      if (typeof msg.thinking === "string" && msg.thinking) {
        pendingThinking += msg.thinking;
        totalThinking += msg.thinking.length;
        // Small models (e.g. qwen3.5:9b) can loop forever in thinking mode, emitting
        // tens of thousands of chars without a single tool call or verdict.
        // Fail fast instead of burning the full LLM_TIMEOUT_MS per step.
        // Enforced unconditionally: reasoning past the cap is wasted wall time even if
        // content or a tool call eventually follows.
        const cap = opts.thinkingCharCap ?? config.thinkingCharCap;
        if (totalThinking > cap) {
          await flush(false);
          controller.abort();
          throw new Error(
            `Model stuck in a thinking loop: ${totalThinking} chars of thinking with no output ` +
              `(cap ${cap}). Raise LLM_THINKING_CHAR_CAP or disable thinking.`
          );
        }
      }
      if (typeof msg.content === "string" && msg.content) {
        content += msg.content;
        pendingContent += msg.content;
      }
      if (Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
          const fn = tc?.function ?? {};
          const args =
            typeof fn.arguments === "string" ? safeParse(fn.arguments) : (fn.arguments ?? {});
          toolCalls.push({
            id: tc?.id ?? `call_${toolCalls.length}`,
            name: String(fn.name ?? ""),
            arguments: args,
          });
        }
      }

      if (parsed.done) {
        doneSeen = true;
        promptTokens = typeof parsed.prompt_eval_count === "number" ? parsed.prompt_eval_count : null;
        responseTokens = typeof parsed.eval_count === "number" ? parsed.eval_count : null;
        await flush(true);
      } else if (Date.now() - lastFlushAt >= 200) {
        await flush(false);
      }
    }
  }

  if (!doneSeen) {
    await flush(true);
  }

  return { content, toolCalls };
}

/** Verify Ollama is up and the configured model is available. Throws with a helpful message otherwise. */
export async function assertModelAvailable(): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${config.ollamaBaseUrl}/api/tags`, { signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new Error(
      `Cannot reach Ollama at ${config.ollamaBaseUrl}. Is it running? Start it with: ollama serve`
    );
  }
  if (!res.ok) throw new Error(`Ollama responded with HTTP ${res.status}.`);
  const data = (await res.json()) as { models?: Array<{ name: string }> };
  const names = (data.models ?? []).map((m) => m.name);
  const wanted = config.model;
  if (!names.some((n) => n === wanted || n.split(":")[0] === wanted.split(":")[0])) {
    throw new Error(
      `Model "${wanted}" not found in Ollama (available: ${names.join(", ") || "none"}).\n` +
        `Install it with: ollama pull ${wanted}`
    );
  }
}


/**
 * chat() with the standard degradation policy: if the model falls into a thinking
 * loop, retry once with thinking disabled instead of failing the caller.
 */
export async function chatSafe(
  messages: ChatMessage[],
  tools?: unknown[],
  opts: ChatOptions = {}
): Promise<ChatResponse> {
  try {
    return await chat(messages, tools, opts);
  } catch (err) {
    if (!/thinking loop/i.test((err as Error).message) || opts.think === false) throw err;
    await emitEvent({
      type: "log",
      message: `LLM thinking loop (${opts.scenarioId ?? opts.phase ?? "call"}) — retrying without thinking…`,
      at: new Date().toISOString(),
    });
    return chat(messages, tools, { ...opts, think: false });
  }
}
