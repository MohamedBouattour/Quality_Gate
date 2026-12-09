import { useEffect, useRef, useState } from "react";
import { Brain, ChevronDown, Loader2, Sparkles, Trash2 } from "lucide-react";
import type { RunnerPhase } from "../api";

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
      ? "Planning"
      : stream.scenarioId
        ? `Testing ${stream.scenarioId}${stream.step ? ` #${stream.step}` : ""}`
        : runnerPhase === "running"
          ? "Testing"
          : "Idle";

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/30">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-4 py-2">
        {dragHandle}
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          {isWorking ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
          )}
          Agent Thinking & Output
        </h2>
        <span
          className={`ml-auto rounded px-2 py-0.5 font-mono text-[10px] ${
            isWorking
              ? "bg-indigo-500/15 text-indigo-300"
              : "bg-slate-800 text-slate-400"
          }`}
        >
          {phaseLabel}
        </span>
        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
          {ctxLabel}
        </span>
        {(stream.thinking || stream.content) && (
          <button
            type="button"
            onClick={onClear}
            title="Clear stream preview"
            className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="space-y-3 p-4">
        {!stream.thinking && !stream.content && !isWorking && (
          <p className="text-xs text-slate-500">
            Click <span className="text-slate-300">Plan</span> or{" "}
            <span className="text-slate-300">Run UAT</span> in the toolbar above to watch the LLM&apos;s live thinking and messages stream here.
          </p>
        )}

        {isWorking && !stream.thinking && !stream.content && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
            Evaluating prompt in {ctxLabel}… waiting for first streamed tokens.
          </div>
        )}

        {stream.thinking && (
          <div className="overflow-hidden rounded-lg border border-violet-500/30 bg-slate-950/60">
            <button
              type="button"
              onClick={() => setShowThinking((v) => !v)}
              className="flex w-full items-center justify-between bg-violet-950/25 px-3 py-1.5 text-[11px] font-medium text-violet-300 hover:bg-violet-950/40"
            >
              <span className="flex items-center gap-1.5">
                <Brain className="h-3.5 w-3.5" />
                Thinking ({stream.thinking.length.toLocaleString()} chars)
              </span>
              <ChevronDown className={`h-3.5 w-3.5 transition ${showThinking ? "rotate-180" : ""}`} />
            </button>
            {showThinking && (
              <div ref={thinkingRef} className="max-h-48 overflow-y-auto border-t border-violet-500/20 p-3">
                <p className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-400">
                  {stream.thinking}
                </p>
              </div>
            )}
          </div>
        )}

        {stream.content && (
          <div className="overflow-hidden rounded-lg border border-slate-700 bg-slate-950/70">
            <div className="border-b border-slate-800 bg-slate-900/60 px-3 py-1.5 text-[11px] font-medium text-slate-300">
              Generated Message / Output
            </div>
            <div ref={contentRef} className="max-h-56 overflow-y-auto p-3">
              <p className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-200">
                {stream.content}
              </p>
            </div>
          </div>
        )}

        {!stream.active && (stream.promptTokens != null || stream.responseTokens != null) && (
          <p className="text-[11px] text-emerald-400">
            Completed · prompt {stream.promptTokens ?? "?"} / output {stream.responseTokens ?? "?"} tokens
          </p>
        )}
      </div>
    </section>
  );
}
