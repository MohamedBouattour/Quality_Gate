import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  FileUp,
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
import {
  Alert,
  Badge,
  Button,
  IconButton,
  Input,
  Panel,
  ProgressBar,
  Select,
  Spinner,
  Textarea,
} from "../ds";

const CONTEXT_PRESETS = [4096, 8192, 16384, 32768, 65536, 131072];

function formatCtxLabel(tokens: number): string {
  return tokens >= 1024 && tokens % 1024 === 0 ? `${tokens / 1024}K` : tokens.toLocaleString();
}

export default function RequestPanel({
  specs = [],
  onRefreshSpecs,
  dragHandle,
}: {
  specs?: SpecFileInfo[];
  onRefreshSpecs?: () => void;
  dragHandle?: React.ReactNode;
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
  const meterTone = overLimit || meterPct > 80 ? "red" : meterPct > 50 ? "amber" : "emerald";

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

  const modelStatus = status === null ? (
    <span className="text-slate-500">checking Ollama…</span>
  ) : modelReady ? (
    <Badge tone="emerald">
      <CheckCircle2 className="h-3 w-3" /> {status.model} ready
    </Badge>
  ) : (
    <Badge tone="red">
      <AlertTriangle className="h-3 w-3" />
      {status.running ? "model not pulled" : "Ollama not running"}
    </Badge>
  );

  return (
    <Panel
      title="Send request"
      icon={<Sparkles className="h-3.5 w-3.5 text-indigo-400" />}
      headerLeft={dragHandle}
      actions={modelStatus}
      className="mb-6"
    >
      <div className="space-y-3">
        {/* File input */}
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[11px] text-slate-500">
            <FileUp className="h-3 w-3" /> Spec / input file (optional)
            {loadingSpec && <Spinner className="h-3 w-3 text-indigo-400" />}
          </label>
          <div className="flex items-center gap-1.5">
            <Select
              aria-label="Select spec file"
              value={selectedSpecName}
              onChange={(e) => onPickSpec(e.target.value)}
              disabled={busy || loadingSpec || specs.length === 0}
              className="w-full bg-slate-800/70"
            >
              <option value="">
                {specs.length === 0 ? "No files in specs/" : "— Pick from specs/ —"}
              </option>
              {specs.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({Math.max(1, Math.round(s.sizeBytes / 1024))} KB)
                </option>
              ))}
            </Select>
            {onRefreshSpecs && (
              <IconButton label="Refresh spec list" onClick={onRefreshSpecs} disabled={busy}>
                <RefreshCw className="h-3.5 w-3.5" />
              </IconButton>
            )}
          </div>
          {fileName ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-2 text-xs">
              <span className="truncate text-slate-200">
                {fileName} · {(fileText.length / 1024).toFixed(1)} KB
              </span>
              <IconButton label="Remove file" onClick={clearFile} className="size-6 border-transparent bg-transparent hover:bg-slate-700">
                <X className="h-3.5 w-3.5" />
              </IconButton>
            </div>
          ) : (
            <Input
              type="file"
              accept=".md,.txt,.json,.csv"
              onChange={onFile}
              className="w-full cursor-pointer bg-slate-800/50 text-xs text-slate-400 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:text-white hover:file:bg-indigo-500"
            />
          )}
        </div>

        {/* Prompt */}
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          placeholder="e.g. Review this spec and list the top 3 risks…"
          className="w-full resize-y bg-slate-800/50 text-sm"
        />

        {/* Token meter */}
        <div>
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>Input tokens (est.)</span>
            <div className="flex items-center gap-2">
              <span className={overLimit || meterPct > 80 ? "text-red-400" : "text-slate-400"}>
                {inputTokens.toLocaleString()} /
              </span>
              <Select
                aria-label="Context window size"
                value={contextWindow}
                onChange={(e) => setContextWindow(Number(e.target.value))}
                disabled={busy}
                className="rounded border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px]"
              >
                {contextOptions.map((n) => (
                  <option key={n} value={n}>
                    {formatCtxLabel(n)} ({n.toLocaleString()})
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <ProgressBar
            value={inputTokens > 0 ? Math.max(meterPct, 1.5) : 0}
            tone={meterTone}
            height="h-2"
          />
          {overLimit && (
            <Alert tone="warning" className="mt-2 flex-wrap items-center justify-between gap-2">
              <span>
                Est. {inputTokens.toLocaleString()} tokens exceeds {formatCtxLabel(contextWindow)} context.
              </span>
              {nextFittingCtx && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setContextWindow(nextFittingCtx)}
                  className="border-amber-500/40 bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  Increase to {formatCtxLabel(nextFittingCtx)}
                </Button>
              )}
            </Alert>
          )}
        </div>

        {/* Send + Thinking toggle + progress */}
        <div className="flex flex-wrap items-center gap-2">
          {busy ? (
            <Button type="button" variant="danger" size="md" onClick={stop}>
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </Button>
          ) : (
            <Button type="button" size="md" onClick={send} disabled={!prompt.trim() || !modelReady}>
              <Send className="h-4 w-4" />
              Send request
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => setThink((v) => !v)}
            disabled={busy}
            title={
              think
                ? "Thinking enabled: model reasons step-by-step before answering (slower)"
                : "Thinking disabled: model answers immediately (faster)"
            }
            className={
              think
                ? "border-violet-500/50 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25"
                : "bg-slate-800/70 text-slate-400 hover:bg-slate-800"
            }
          >
            <Brain className="h-3.5 w-3.5" />
            Thinking: {think ? "On" : "Off"}
          </Button>

          {busy && (
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              <Spinner className="h-3.5 w-3.5 text-indigo-400" />
              {stage === "evaluating"
                ? `Evaluating prompt… · ${elapsed}s`
                : stage === "thinking"
                  ? `Thinking… · ${thinkingTokens} chunks · ${elapsed}s`
                  : `Answering… · ${responseTokens} chunks · ${elapsed}s`}
            </span>
          )}
          {stats && !busy && (
            <Badge tone="emerald" className="text-[11px]">
              done in {elapsed}s · {stats.tokensPerSec} tok/s · prompt{" "}
              {stats.promptTokens ?? "?"} / resp {stats.responseTokens ?? "?"} tokens
            </Badge>
          )}
        </div>

        {/* Progress bar */}
        {(busy || progress > 0) && (
          <div>
            <ProgressBar
              value={Math.max(progress, 3)}
              tone={busy ? (stage === "thinking" ? "violet" : "indigo") : error ? "red" : "emerald"}
            />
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

        {error && <Alert tone="error">{error}</Alert>}

        {doneReason === "length" && !response && (
          <Alert tone="warning">
            The model hit its output length limit while thinking and produced no final answer. Toggle{" "}
            <span className="font-semibold">Thinking: Off</span> for a direct reply or increase the
            context window.
          </Alert>
        )}

        {/* Live thinking stream */}
        {thinkingText && (
          <div className="overflow-hidden rounded-lg border border-violet-500/30 bg-slate-950/60">
            <button
              type="button"
              onClick={() => setShowThinking((v) => !v)}
              className="flex w-full items-center justify-between bg-violet-950/20 px-3 py-1.5 text-[11px] font-medium text-violet-300 transition hover:bg-violet-950/30"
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
    </Panel>
  );
}
