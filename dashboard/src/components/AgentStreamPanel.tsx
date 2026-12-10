import { useEffect, useRef, useState } from "react";
import { Brain, ChevronDown, Loader2, Sparkles, Terminal, Trash2 } from "lucide-react";
import type { RunnerPhase } from "../api";
import { cx } from "../ds";

export interface LlmStreamState {
  phase: "plan" | "run" | null;
  scenarioId?: string;
  step?: number;
  thinking: string;
  content: string;
  active: boolean;
  promptTokens: number | null;
  responseTokens: number | null;
}

export default function AgentStreamPanel({
  stream,
  runnerPhase,
  numCtx,
  onClear,
  dragHandle,
}: {
  stream: LlmStreamState;
  runnerPhase: RunnerPhase;
  numCtx?: number;
  onClear: () => void;
  dragHandle?: React.ReactNode;
}) {
  const [showThinking, setShowThinking] = useState(true);
  const thinkingRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (showThinking && thinkingRef.current) {
      thinkingRef.current.scrollTop = thinkingRef.current.scrollHeight;
    }
  }, [stream.thinking, showThinking]);

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [stream.content]);

  const ctxLabel = numCtx ? `${Math.round(numCtx / 1024)}K ctx` : "128K ctx";
  const isWorking = stream.active || runnerPhase !== "idle";

  const phaseLabel =
    stream.phase === "plan" || runnerPhase === "planning"
      ? "PLAN"
      : stream.scenarioId
        ? "EXECUTE"
        : runnerPhase === "running"
          ? "EXECUTE"
          : "IDLE";

  const phaseChip = isWorking
    ? stream.phase === "plan" || runnerPhase === "planning"
      ? "border-magic/40 bg-magic/15 text-magic"
      : "border-brand/40 bg-brand/15 text-brand"
    : "border-hair2 bg-panelhigh/70 text-fg3";

  return (
    <section className="glass rounded-xl border border-hair bg-panel/70 p-4 backdrop-blur-sm">
      {/* Panel header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {dragHandle}
          <Terminal className="h-4 w-4 shrink-0 text-magic" />
          <h2 className="min-w-0 truncate text-[15px] font-semibold tracking-tight text-fg">
            Agent thinking &amp; output
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className={cx("rounded border px-1.5 py-0.5 font-mono text-[10px]", phaseChip)}>
            {phaseLabel}
          </span>
          {(stream.thinking || stream.content) && (
            <button
              type="button"
              onClick={onClear}
              title="Clear stream preview"
              aria-label="Clear stream preview"
              className="rounded p-1 text-fg3 hover:bg-panelhigh hover:text-fg"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Streaming console — fixed tall body so the panel matches the
          Live browser preview widget that precedes it in the grid. */}
      <div className="flex h-[460px] flex-col gap-3">
        {!stream.thinking && !stream.content && !isWorking && (
          <p className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-hair bg-inset p-3 text-center font-mono text-[11px] leading-relaxed text-fg3">
            Click <span className="text-fg2">Plan</span> or{" "}
            <span className="text-fg2">Run UAT</span> in the toolbar above to watch the
            LLM&apos;s live thinking and messages stream here.
          </p>
        )}

        {isWorking && !stream.thinking && !stream.content && (
          <div className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-hair bg-inset px-3 py-2.5 font-mono text-[11px] text-fg2">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
            Evaluating prompt in {ctxLabel}… waiting for first streamed tokens.
          </div>
        )}

        {stream.thinking && (
          <div className="max-h-60 shrink-0 overflow-hidden rounded-lg border border-magic/30 bg-inset">
            <button
              type="button"
              onClick={() => setShowThinking((v) => !v)}
              className="flex w-full items-center justify-between bg-magic/10 px-3 py-1.5 text-[11px] font-medium text-magic hover:bg-magic/15"
            >
              <span className="flex items-center gap-1.5">
                <Brain className="h-3.5 w-3.5" />
                Thinking ({stream.thinking.length.toLocaleString()} chars)
              </span>
              <ChevronDown className={`h-3.5 w-3.5 transition ${showThinking ? "rotate-180" : ""}`} />
            </button>
            {showThinking && (
              <div ref={thinkingRef} className="max-h-48 overflow-y-auto border-t border-magic/20 p-3">
                <p className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-fg2">
                  {stream.thinking}
                </p>
              </div>
            )}
          </div>
        )}

        {stream.content && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-hair2/70 bg-inset">
            <div className="flex items-center justify-between border-b border-hair bg-raised/70 px-3 py-1.5 text-[11px] font-medium text-fg2">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-brand" />
                Generated output
              </span>
              <span className="font-mono text-[10px] text-fg3">{ctxLabel}</span>
            </div>
            <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto p-3">
              <p className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-fg">
                {stream.content}
              </p>
            </div>
          </div>
        )}

        {!stream.active && (stream.promptTokens != null || stream.responseTokens != null) && (
          <p className="font-mono text-[11px] text-ok">
            ✓ Completed · prompt {stream.promptTokens ?? "?"} / output {stream.responseTokens ?? "?"} tokens
          </p>
        )}
      </div>

      {/* Token counters footer — Stitch style */}
      <div className="mt-3 flex items-center justify-between border-t border-hair pt-2 font-mono text-[11px] text-fg3">
        <span>stream: {isWorking ? "active" : "idle"}</span>
        <span>
          {[
            stream.promptTokens != null ? `${stream.promptTokens} prompt tok` : null,
            stream.responseTokens != null ? `${stream.responseTokens} out tok` : null,
          ]
            .filter(Boolean)
            .join(" · ") || ctxLabel}
        </span>
      </div>
    </section>
  );
}
