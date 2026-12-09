import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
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
  const [progress, setProgress] = useState(0); // 0–100, streaming response share
  const [elapsed, setElapsed] = useState(0);
  const [responseTokens, setResponseTokens] = useState(0);
  const [response, setResponse] = useState("");
  const [stats, setStats] = useState<{ promptTokens: number | null; responseTokens: number | null; tokensPerSec: number | null } | null>(null);
  const [error, setError] = useState("");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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

  async function send() {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError("");
    setResponse("");
    setStats(null);
    setResponseTokens(0);
    setProgress(0);
    startTimer();

    const onEvent = (e: ChatStreamEvent) => {
      if (e.type === "start") {
        setProgress(5);
      } else if (e.type === "token") {
        setResponse((prev) => prev + e.text);
        setResponseTokens((n) => n + 1);
        setProgress((p) => Math.min(95, p + 1));
      } else if (e.type === "done") {
        setStats({
          promptTokens: e.promptTokens,
          responseTokens: e.responseTokens,
          tokensPerSec: e.tokensPerSec,
        });
        setProgress(100);
        stopTimer();
      } else if (e.type === "error") {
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
        },
        onEvent
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      stopTimer();
    } finally {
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

        {/* Send + progress */}
        <div className="flex items-center gap-3">
          <button
            onClick={send}
            disabled={busy || !prompt.trim() || !modelReady}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {busy ? "Running…" : "Send request"}
          </button>
          {busy && (
            <span className="text-xs text-slate-400">
              {elapsed}s · {responseTokens} tokens generated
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
                  busy ? "bg-indigo-500" : error ? "bg-red-500" : "bg-emerald-400"
                }`}
                style={{ width: `${Math.max(progress, 3)}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {error
                ? "Request failed"
                : progress >= 100
                  ? "Complete"
                  : busy
                    ? "Streaming from local LLM…"
                    : ""}
            </p>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-red-900/50 bg-red-950/40 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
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
