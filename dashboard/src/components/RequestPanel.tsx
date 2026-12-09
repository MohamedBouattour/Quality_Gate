import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  FileUp,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import {
  estimateChatInputTokens,
  fetchModelStatus,
  fetchSpecContent,
  streamChat,
  type ChatStreamEvent,
  type ModelStatus,
  type SpecFileInfo,
} from "../api";

const CONTEXT_PRESETS = [4096, 8192, 16384, 32768, 65536, 131072];

function formatCtxLabel(tokens: number): string {
  return tokens >= 1024 && tokens % 1024 === 0 ? `${tokens / 1024}K` : tokens.toLocaleString();
}

export default function RequestPanel({
  specs = [],
  onRefreshSpecs,
}: {
  specs?: SpecFileInfo[];
  onRefreshSpecs?: () => void;
}) {
  const [fileText, setFileText] = useState("");
  const [fileName, setFileName] = useState("");
  const [selectedSpecName, setSelectedSpecName] = useState("");
  const [loadingSpec, setLoadingSpec] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [contextWindow, setContextWindow] = useState(32_768);
  const [busy, setBusy] = useState(false);
  const [think, setThink] = useState(true);
  const [stage, setStage] = useState<"idle" | "evaluating" | "thinking" | "answering" | "done" | "error">("idle");
  const [progress, setProgress] = useState(0); // 0–100, streaming response share
  const [elapsed, setElapsed] = useState(0);
  const [thinkingTokens, setThinkingTokens] = useState(0);
  const [thinkingText, setThinkingText] = useState("");
  const [showThinking, setShowThinking] = useState(true);
  const [responseTokens, setResponseTokens] = useState(0);
  const [response, setResponse] = useState("");
  const [doneReason, setDoneReason] = useState<string | null>(null);
  const [stats, setStats] = useState<{ promptTokens: number | null; responseTokens: number | null; tokensPerSec: number | null } | null>(null);
  const [error, setError] = useState("");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const thinkingBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (showThinking && thinkingBoxRef.current) {
      thinkingBoxRef.current.scrollTop = thinkingBoxRef.current.scrollHeight;
    }
  }, [thinkingText, showThinking]);

  useEffect(() => {
    fetchModelStatus()
      .then((s) => {
        setStatus(s);
        if (typeof s.contextLength === "number" && s.contextLength >= 2048) {
          setContextWindow(s.contextLength);
        }
      })
      .catch(() => {});
  }, []);

  const maxCtx = status?.maxContextLength ?? 131072;
  const contextOptions = Array.from(
    new Set([...CONTEXT_PRESETS.filter((n) => n <= maxCtx), contextWindow])
  ).sort((a, b) => a - b);

  const inputTokens = estimateChatInputTokens(prompt, fileText, fileName);
  const overLimit = inputTokens > contextWindow;
  const nextFittingCtx = contextOptions.find((n) => n >= inputTokens && n > contextWindow);
  const meterPct = Math.min(100, (inputTokens / contextWindow) * 100);
  const meterColor =
    overLimit || meterPct > 80 ? "bg-red-500" : meterPct > 50 ? "bg-amber-400" : "bg-emerald-400";

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    setFileText(text);
    setFileName(f.name);
    setSelectedSpecName("");
  }

  async function onPickSpec(name: string) {
    setSelectedSpecName(name);
    if (!name) {
      setFileText("");
      setFileName("");
      return;
    }
    setLoadingSpec(true);
    setError("");
    try {
      const res = await fetchSpecContent(name);
      setFileText(res.content);
      setFileName(res.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSelectedSpecName("");
    } finally {
      setLoadingSpec(false);
    }
  }

  function clearFile() {
    setFileText("");
    setFileName("");
    setSelectedSpecName("");
  }

  function startTimer() {
    setElapsed(0);
    timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
  }
  function stopTimer() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function send() {
    if (!prompt.trim() || busy) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setBusy(true);
    setStage("evaluating");
    setError("");
    setResponse("");
    setThinkingText("");
    setThinkingTokens(0);
    setShowThinking(true);
    setDoneReason(null);
    setStats(null);
    setResponseTokens(0);
    setProgress(5);
    startTimer();

    const onEvent = (e: ChatStreamEvent) => {
      if (e.type === "start") {
        setStage("evaluating");
        setProgress(5);
      } else if (e.type === "thinking") {
        setStage("thinking");
        setThinkingText((prev) => prev + e.text);
        setThinkingTokens((n) => n + 1);
        setProgress((p) => Math.min(75, Math.max(10, p + 0.5)));
      } else if (e.type === "token") {
        setStage("answering");
        setResponse((prev) => prev + e.text);
        setResponseTokens((n) => n + 1);
        setProgress((p) => Math.min(95, Math.max(75, p + 1)));
      } else if (e.type === "done") {
        setStage("done");
        setDoneReason(e.doneReason ?? null);
        setStats({
          promptTokens: e.promptTokens,
          responseTokens: e.responseTokens,
          tokensPerSec: e.tokensPerSec,
        });
        setProgress(100);
        stopTimer();
      } else if (e.type === "error") {
        setStage("error");
        setError(e.message);
        stopTimer();
      }
    };

    try {
      await streamChat(
        {
          prompt,
          fileText: fileText || undefined,
          fileName: fileName || undefined,
          numCtx: contextWindow,
          think,
        },
        onEvent,
        ac.signal
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setStage("idle");
        setProgress(0);
      } else {
        setStage("error");
        setError(err instanceof Error ? err.message : String(err));
      }
      stopTimer();
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      setBusy(false);
      stopTimer();
    }
  }

  const modelReady = status?.running && status.available;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/30">
      <h2 className="flex items-center gap-2 border-b border-slate-800 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        <Sparkles className="h-3.5 w-3.5 text-indigo-400" /> Send request
        <span className="ml-auto flex items-center gap-1.5 normal-case tracking-normal">
          {status === null ? (
            <span className="text-slate-500">checking Ollama…</span>
          ) : modelReady ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-400 text-[11px]">{status.model} ready</span>
            </>
          ) : (
            <>
              <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
              <span className="text-red-400 text-[11px]">
                {status.running ? "model not pulled" : "Ollama not running"}
              </span>
            </>
          )}
        </span>
      </h2>

      <div className="space-y-3 p-4">
        {/* File input */}
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[11px] text-slate-500">
            <FileUp className="h-3 w-3" /> Spec / input file (optional)
            {loadingSpec && <Loader2 className="h-3 w-3 animate-spin text-indigo-400" />}
          </label>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Select spec file"
              value={selectedSpecName}
              onChange={(e) => onPickSpec(e.target.value)}
              disabled={busy || loadingSpec || specs.length === 0}
              className="w-full rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
            >
              <option value="">
                {specs.length === 0 ? "No files in specs/" : "— Pick from specs/ —"}
              </option>
              {specs.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({Math.max(1, Math.round(s.sizeBytes / 1024))} KB)
                </option>
              ))}
            </select>
            {onRefreshSpecs && (
              <button
                type="button"
                onClick={onRefreshSpecs}
                disabled={busy}
                title="Refresh spec list"
                className="shrink-0 rounded-lg border border-slate-700 bg-slate-800/70 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {fileName ? (
            <div className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-2 text-xs">
              <span className="truncate text-slate-200">
                {fileName} · {(fileText.length / 1024).toFixed(1)} KB
              </span>
              <button onClick={clearFile} className="ml-2 text-slate-500 hover:text-red-400">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <input
              type="file"
              accept=".md,.txt,.json,.csv"
              onChange={onFile}
              className="w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-800/50 text-xs text-slate-400 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:text-white hover:file:bg-indigo-500"
            />
          )}
        </div>

        {/* Prompt */}
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          placeholder="e.g. Review this spec and list the top 3 risks…"
          className="w-full resize-y rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
        />

        {/* Token meter */}
        <div>
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>Input tokens (est.)</span>
            <div className="flex items-center gap-2">
              <span className={overLimit || meterPct > 80 ? "text-red-400" : "text-slate-400"}>
                {inputTokens.toLocaleString()} /
              </span>
              <select
                aria-label="Context window size"
                value={contextWindow}
                onChange={(e) => setContextWindow(Number(e.target.value))}
                disabled={busy}
                className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
              >
                {contextOptions.map((n) => (
                  <option key={n} value={n}>
                    {formatCtxLabel(n)} ({n.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${meterColor}`}
              style={{ width: `${inputTokens > 0 ? Math.max(meterPct, 1.5) : 0}%` }}
            />
          </div>
          {overLimit && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
              <span>
                Est. {inputTokens.toLocaleString()} tokens exceeds {formatCtxLabel(contextWindow)} context.
              </span>
              {nextFittingCtx && (
                <button
                  type="button"
                  onClick={() => setContextWindow(nextFittingCtx)}
                  className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  Increase to {formatCtxLabel(nextFittingCtx)}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Send + Thinking toggle + progress */}
        <div className="flex flex-wrap items-center gap-2">
          {busy ? (
            <button
              type="button"
              onClick={stop}
              className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={send}
              disabled={!prompt.trim() || !modelReady}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
              Send request
            </button>
          )}

          <button
            type="button"
            onClick={() => setThink((v) => !v)}
            disabled={busy}
            title={
              think
                ? "Thinking enabled: model reasons step-by-step before answering (slower)"
                : "Thinking disabled: model answers immediately (faster)"
            }
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              think
                ? "border-violet-500/50 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25"
                : "border-slate-700 bg-slate-800/70 text-slate-400 hover:bg-slate-800"
            }`}
          >
            <Brain className="h-3.5 w-3.5" />
            Thinking: {think ? "On" : "Off"}
          </button>

          {busy && (
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
              {stage === "evaluating"
                ? `Evaluating prompt… · ${elapsed}s`
                : stage === "thinking"
                  ? `Thinking… · ${thinkingTokens} chunks · ${elapsed}s`
                  : `Answering… · ${responseTokens} chunks · ${elapsed}s`}
            </span>
          )}
          {stats && !busy && (
            <span className="text-xs text-emerald-400">
              done in {elapsed}s · {stats.tokensPerSec} tok/s · prompt{" "}
              {stats.promptTokens ?? "?"} / resp {stats.responseTokens ?? "?"} tokens
            </span>
          )}
        </div>

        {/* Progress bar */}
        {(busy || progress > 0) && (
          <div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  busy
                    ? stage === "thinking"
                      ? "bg-violet-500"
                      : "bg-indigo-500"
                    : error
                      ? "bg-red-500"
                      : "bg-emerald-400"
                }`}
                style={{ width: `${Math.max(progress, 3)}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {error
                ? "Request failed"
                : progress >= 100
                  ? "Complete"
                  : stage === "evaluating"
                    ? "Loading model & evaluating prompt…"
                    : stage === "thinking"
                      ? "Streaming thinking tokens…"
                      : busy
                        ? "Streaming answer from local LLM…"
                        : ""}
            </p>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-red-900/50 bg-red-950/40 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}

        {doneReason === "length" && !response && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
            The model hit its output length limit while thinking and produced no final answer. Toggle{" "}
            <span className="font-semibold">Thinking: Off</span> for a direct reply or increase the context window.
          </div>
        )}

        {/* Live thinking stream */}
        {thinkingText && (
          <div className="overflow-hidden rounded-lg border border-violet-500/30 bg-slate-950/60">
            <button
              type="button"
              onClick={() => setShowThinking((v) => !v)}
              className="flex w-full items-center justify-between bg-violet-950/20 px-3 py-1.5 text-[11px] font-medium text-violet-300 hover:bg-violet-950/30"
            >
              <span className="flex items-center gap-1.5">
                <Brain className="h-3.5 w-3.5" />
                Thinking process ({thinkingTokens} chunks)
              </span>
              <ChevronDown className={`h-3.5 w-3.5 transition ${showThinking ? "rotate-180" : ""}`} />
            </button>
            {showThinking && (
              <div ref={thinkingBoxRef} className="max-h-40 overflow-y-auto border-t border-violet-500/20 p-3">
                <p className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-400">
                  {thinkingText}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Streaming response */}
        {response && (
          <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950/60 p-3">
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
              {response}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
