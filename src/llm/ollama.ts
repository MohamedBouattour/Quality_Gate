import { config } from "../config.js";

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

function safeParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Chat completion against Ollama's OpenAI-compatible endpoint (/v1).
 * Non-streaming; supports OpenAI-style tool calling.
 */
export async function chat(messages: ChatMessage[], tools?: unknown[]): Promise<ChatResponse> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: false,
    temperature: 0.2,
  };
  if (tools?.length) body.tools = tools;

  const res = await fetch(`${config.ollamaBaseUrl}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(config.llmTimeoutMs),
  });

  if (!res.ok) {
    throw new Error(`Ollama HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
  }

  const data = (await res.json()) as any;
  const msg = data.choices?.[0]?.message ?? {};

  const toolCalls: ToolCall[] = (msg.tool_calls ?? []).map((tc: any, i: number) => {
    const fn = tc.function ?? {};
    const args = typeof fn.arguments === "string" ? safeParse(fn.arguments) : (fn.arguments ?? {});
    return { id: tc.id ?? `call_${i}`, name: fn.name, arguments: args };
  });

  const content = typeof msg.content === "string" ? msg.content : "";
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
