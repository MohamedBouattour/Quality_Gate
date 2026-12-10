import { config } from "../config.js";
import { emitEvent } from "../events.js";

export const openRouterEnabled = () => Boolean(config.openRouterKey);

const IDLE_MS = 120_000; // abort a stream that goes silent
const TOTAL_MS = 900_000;

/**
 * Streaming chat against OpenRouter free reasoning models, trying each configured model in order.
 * Reasoning + content deltas are forwarded to the dashboard live (llm-stream events, same as Ollama).
 * JSON mode is requested first; models that reject it are retried without (callers parse leniently).
 */
export async function chatOpenRouter(
  system: string,
  user: string,
  opts: { signal?: AbortSignal; maxTokens?: number; json?: boolean; effort?: "low" | "medium" | "high"; phase?: "plan" | "run" } = {}
): Promise<{ content: string; model: string }> {
  const phase = opts.phase ?? "plan";
  const note = (message: string) => emitEvent({ type: "log", message, at: new Date().toISOString() });
  let lastErr = "no model configured";

  for (const model of config.openRouterModels) {
    for (const jsonMode of opts.json === false ? [false] : [true, false]) {
      const idle = new AbortController();
      let idleTimer: NodeJS.Timeout | undefined;
      const bump = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => idle.abort(), IDLE_MS);
      };
      let pendT = "";
      let pendC = "";
      let sentChars = 0;
      const flush = async (done = false, tokens?: { p: number | null; c: number | null }) => {
        if (!pendT && !pendC && !done) return;
        const t = pendT, c = pendC;
        pendT = pendC = "";
        await emitEvent({
          type: "llm-stream",
          phase,
          ...(t ? { thinkingDelta: t } : {}),
          ...(c ? { contentDelta: c } : {}),
          ...(done ? { done: true, promptTokens: tokens?.p ?? null, responseTokens: tokens?.c ?? null } : {}),
          at: new Date().toISOString(),
        });
      };
      try {
        await note(`OpenRouter: ${model} — streaming (reasoning ${opts.effort ?? "high"})…`);
        await emitEvent({ type: "llm-stream", phase, reset: true, at: new Date().toISOString() });
        bump();
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${config.openRouterKey}`,
            "x-title": "po-agent",
          },
          body: JSON.stringify({
            model,
            stream: true,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            temperature: 0.2,
            max_tokens: opts.maxTokens ?? 32_000,
            reasoning: { effort: opts.effort ?? "high" },
            ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
          }),
          signal: AbortSignal.any([idle.signal, AbortSignal.timeout(TOTAL_MS), ...(opts.signal ? [opts.signal] : [])]),
        });
        if (!res.ok || !res.body) {
          lastErr = `${model}: HTTP ${res.status} ${(await res.text()).slice(0, 160)}`;
          if (jsonMode && res.status === 400) continue; // retry same model without JSON mode
          break;
        }

        let content = "";
        let usage: { p: number | null; c: number | null } = { p: null, c: null };
        let streamErr = "";
        let finish = "";
        let buf = "";
        let lastFlush = Date.now();
        const decoder = new TextDecoder();
        for await (const chunk of res.body) {
          bump();
          buf += decoder.decode(chunk as Uint8Array, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const raw of lines) {
            const line = raw.trim();
            if (!line.startsWith("data:")) continue; // ": OPENROUTER PROCESSING" keep-alives
            const data = line.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            let j: any;
            try {
              j = JSON.parse(data);
            } catch {
              continue;
            }
            if (j.error) streamErr = String(j.error.message ?? JSON.stringify(j.error)).slice(0, 160);
            if (j.usage) usage = { p: j.usage.prompt_tokens ?? null, c: j.usage.completion_tokens ?? null };
            const ch = j.choices?.[0];
            if (ch?.finish_reason) finish = ch.finish_reason;
            const d = ch?.delta ?? {};
            const r = typeof d.reasoning === "string" ? d.reasoning : "";
            if (r) pendT += r;
            if (typeof d.content === "string" && d.content) {
              content += d.content;
              pendC += d.content;
              sentChars += d.content.length;
            }
          }
          if (Date.now() - lastFlush > 400) {
            lastFlush = Date.now();
            await flush();
          }
        }
        clearTimeout(idleTimer);
        await flush(true, usage);
        if (streamErr) {
          lastErr = `${model}: ${streamErr}`;
          break;
        }
        if (finish === "length") {
          lastErr = `${model}: output truncated at max_tokens (${sentChars} chars)`;
          break;
        }
        if (content.trim()) return { content, model };
        lastErr = `${model}: empty response`;
        break;
      } catch (err) {
        clearTimeout(idleTimer);
        await flush(true).catch(() => {});
        if (opts.signal?.aborted) throw new Error(`OpenRouter aborted`);
        lastErr = `${model}: ${idle.signal.aborted ? `no data for ${IDLE_MS / 1000}s` : (err as Error).message}`;
        break;
      }
    }
    await note(`OpenRouter ${lastErr} — trying next model…`);
  }
  throw new Error(`OpenRouter failed (${lastErr})`);
}
