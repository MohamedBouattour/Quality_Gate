import { config } from "../config.js";
import { emitEvent } from "../events.js";

export const openRouterEnabled = () => Boolean(config.openRouterKey);

interface OrResponse {
  choices?: Array<{ message?: { content?: string | null; reasoning?: string | null } }>;
}

/**
 * Chat against OpenRouter free reasoning models, trying each configured model in order.
 * JSON mode is requested first; models that reject it are retried without (the caller parses leniently).
 */
export async function chatOpenRouter(
  system: string,
  user: string,
  opts: { signal?: AbortSignal; maxTokens?: number; json?: boolean; effort?: "low" | "medium" | "high" } = {}
): Promise<{ content: string; model: string }> {
  let lastErr = "no model configured";
  for (const model of config.openRouterModels) {
    for (const jsonMode of opts.json === false ? [false] : [true, false]) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${config.openRouterKey}`,
            "x-title": "po-agent",
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            temperature: 0.2,
            max_tokens: opts.maxTokens ?? 16_000,
            reasoning: { effort: opts.effort ?? "high" },
            ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
          }),
          signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(600_000)]) : AbortSignal.timeout(600_000),
        });
        if (!res.ok) {
          const body = (await res.text()).slice(0, 160);
          lastErr = `${model}: HTTP ${res.status} ${body}`;
          // 400 on JSON mode -> retry same model without it; anything else -> next model
          if (jsonMode && res.status === 400) continue;
          break;
        }
        const data = (await res.json()) as OrResponse;
        const content = data.choices?.[0]?.message?.content;
        if (content && content.trim()) return { content, model };
        lastErr = `${model}: empty response`;
        break;
      } catch (err) {
        lastErr = `${model}: ${(err as Error).message}`;
        if (opts.signal?.aborted) throw new Error(`OpenRouter aborted (${lastErr})`);
        break;
      }
    }
    await emitEvent({ type: "log", message: `OpenRouter ${lastErr} — trying next model…`, at: new Date().toISOString() });
  }
  throw new Error(`OpenRouter failed (${lastErr})`);
}
