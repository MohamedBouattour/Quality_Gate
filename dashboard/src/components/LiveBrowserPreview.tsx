import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronUp, Globe, Lock, Maximize2, Monitor, X, XCircle } from "lucide-react";
import type { LiveEvent, LiveFrame, RunnerPhase, ScenarioStatus } from "../api";
import { Badge, IconButton, StatusDot, cx } from "../ds";

/** Re-render once a second while a run is active, so "frame Xs ago" and step ages stay fresh.
 *  Returns a `now` timestamp captured inside the effect (never during render — Date.now() is impure). */
function useNow(active: boolean): number {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now ?? 0;
}

const FINISHED_TONE: Record<ScenarioStatus, "emerald" | "red" | "amber" | "sky"> = {
  PASSED: "emerald",
  FAILED: "red",
  BLOCKED: "amber",
  NEEDS_CLARIFICATION: "sky",
};

export default function LiveBrowserPreview({
  frame,
  phase,
  headed,
  appBaseUrl,
  lastEvent,
  lastScenarioEnd,
  lastError,
  runStartedAt,
  dragHandle,
}: {
  frame: LiveFrame | null;
  phase: RunnerPhase;
  headed: boolean;
  appBaseUrl: string;
  /** Latest runner activity (scenario-start / tool-call / scenario-end / run-*), from the SSE stream. */
  lastEvent: LiveEvent | null;
  /** Latest scenario-end event, to show the final verdict of the active scenario. */
  lastScenarioEnd: LiveEvent | null;
  /** Runner-level error (from /api/status). */
  lastError: string | null;
  /** ISO timestamp of the current run, used to detect frames left over from a previous run. */
  runStartedAt: string | null;
  dragHandle?: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Real-time video (MJPEG of the Chrome screencast) while a run is active; static frames stay the fallback.
  const [streaming, setStreaming] = useState(false);
  const now = useNow(phase !== "idle");

  const isPlanning = phase === "planning";
  const isRunning = phase === "running";
  const isIdle = phase === "idle";

  // --- Real status derivation -------------------------------------------------
  // A frame captured before the current run started is a leftover snapshot from a
  // previous run, not live output — label it as such instead of presenting it as LIVE.
  const frameAt = frame ? Date.parse(frame.at) : 0;
  const runStartedMs = runStartedAt ? Date.parse(runStartedAt) : 0;
  const frameStale = Boolean(
    frame && !isIdle && runStartedMs && frameAt < runStartedMs - 1500
  );
  const frameAgeSec = frameAt && now ? Math.max(0, Math.round((now - frameAt) / 1000)) : 0;

  // Prefer the live event stream (step ok/fail, summaries, scenario verdicts);
  // fall back to the frame fields after a page reload, when events aren't replayed.
  const stepEvent = lastEvent?.type === "tool-call" ? lastEvent : null;
  const startEvent = lastEvent?.type === "scenario-start" ? lastEvent : null;
  const scenarioId = lastEvent?.scenarioId ?? frame?.scenarioId ?? null;
  const title = startEvent?.title ?? frame?.title;
  const persona = lastEvent?.persona ?? frame?.persona;
  const step = stepEvent?.step ?? frame?.step;
  const tool = stepEvent?.tool ?? frame?.tool;
  const finishedEvent =
    lastEvent?.type === "scenario-end"
      ? lastEvent
      : scenarioId && lastScenarioEnd?.scenarioId === scenarioId
        ? lastScenarioEnd
        : null;

  const pill = lastError && isIdle
    ? { label: "ERROR", cls: "border-bad/40 bg-bad/10 text-bad", pulse: false }
    : isPlanning
      ? { label: "PLANNING", cls: "border-warn/40 bg-warn/10 text-warn", pulse: true }
      : isRunning && frameStale
        ? { label: "LAST RUN", cls: "border-warn/40 bg-warn/10 text-warn", pulse: false }
        : isRunning && !frame
          ? { label: "STARTING", cls: "border-warn/40 bg-warn/10 text-warn", pulse: true }
          : isRunning
            ? { label: streaming ? "LIVE VIDEO" : "LIVE", cls: "border-ok/30 bg-ok/10 text-ok", pulse: true }
            : { label: "IDLE", cls: "border-hair2 bg-panelhigh/60 text-fg3", pulse: false };

  // One-line summary of what the runner is actually doing right now.
  const activity = (() => {
    switch (lastEvent?.type) {
      case "scenario-start":
        return `Scenario ${lastEvent.scenarioId} started${lastEvent.title ? ` — ${lastEvent.title}` : ""}`;
      case "tool-call":
        return `Step ${lastEvent.step} · ${lastEvent.tool} — ${lastEvent.summary}`;
      case "scenario-end":
        return `Scenario ${lastEvent.scenarioId} finished: ${lastEvent.status}`;
      case "run-start":
        return "Run started — waiting for the first scenario";
      case "run-end":
        return "Run finished";
      case "frame":
        return null;
      default:
        return null;
    }
  })();

  const displayUrl = stepEvent?.pageUrl ?? frame?.pageUrl ?? appBaseUrl;
  const imgSrc = frame ? `/api/artifacts/${frame.imageFile}?v=${frame.seq}` : null;
  // New URL per run so the browser opens a fresh stream connection.
  const streamSrc = isRunning ? `/api/live/stream?run=${encodeURIComponent(runStartedAt ?? "")}` : null;
  // A new run opens a new stream: forget the previous connection state until its first frame arrives.
  const [streamFor, setStreamFor] = useState(streamSrc);
  if (streamSrc !== streamFor) {
    setStreamFor(streamSrc);
    setStreaming(false);
  }
  const showVideo = Boolean(streamSrc && streaming);

  const viewport = (fullScreen: boolean) => (
    <div
      className={cx(
        "relative flex w-full items-center justify-center overflow-hidden bg-canvas",
        fullScreen ? "h-[78vh]" : "aspect-video max-h-[460px]"
      )}
    >
      {streamSrc && (
        <img
          key={streamSrc}
          src={streamSrc}
          alt={`Live browser video — ${scenarioId ?? "UAT"}`}
          onLoad={() => setStreaming(true)}
          onError={() => setStreaming(false)}
          className={cx("absolute inset-0 h-full w-full object-contain", !showVideo && "invisible")}
        />
      )}
      {showVideo ? null : imgSrc ? (
        <img
          src={imgSrc}
          alt={
            frameStale
              ? `Previous run snapshot — ${frame?.scenarioId ?? "UAT"}`
              : `Live browser preview — ${frame?.scenarioId ?? "UAT"}`
          }
          className="h-full w-full object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-2 px-6 text-center">
          <Monitor className="h-8 w-8 text-fg3/50" />
          <p className="text-sm font-medium text-fg2">
            {isPlanning
              ? "Planning scenarios — the browser session starts with the first UAT scenario"
              : isRunning
                ? "Runner is starting — waiting for the first browser frame…"
                : "No active browser preview"}
          </p>
          <p className="max-w-md text-xs text-fg3">
            {isPlanning || isRunning ? (
              "The agent is working — live frames appear here as soon as the browser session starts."
            ) : (
              <>
                Click <span className="text-fg2">Run UAT</span> above (or run{" "}
                <code className="text-fg2">po-agent run</code>) to watch the automated browser
                test live here.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );

  return (
    <>
      <section className="glass rounded-xl border border-hair bg-panel/70 p-4 backdrop-blur-sm">
        {/* Panel header — icon + title left, real runner status right */}
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            {dragHandle}
            <Globe className="icon-sm shrink-0 text-brand" />
            <h2 className="min-w-0 truncate text-[15px] font-semibold tracking-tight text-fg">
              Live browser preview
            </h2>
            <span
              aria-live="polite"
              className={cx(
                "rounded-full border px-2 py-0.5 font-mono text-[11px]",
                pill.cls
              )}
            >
              {pill.pulse && (
                <span className="relative mr-1 inline-flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
                </span>
              )}
              {pill.label}
            </span>
          </div>
          {scenarioId && (
            <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-fg3">
              <span>{scenarioId}</span>
              {step != null && <span>· step {step}</span>}
              {isRunning && !frameStale && frame && <span>· frame {frameAgeSec}s ago</span>}
            </div>
          )}
        </div>

        {!collapsed && (
          <>
            {/* Browser chrome frame */}
            <div className="flex flex-col overflow-hidden rounded-lg border border-hair2/70 bg-inset">
              {/* Browser top bar */}
              <div className="flex items-center gap-3 border-b border-hair bg-raised/80 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-bad/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-warn/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-ok/80" />
                </div>
                {/* Centered URL pill */}
                <div className="mx-auto flex w-full max-w-md min-w-0 items-center gap-2 rounded-md border border-hair bg-inset px-3 py-1">
                  <Lock className="icon-2xs shrink-0 text-ok" />
                  <span className="truncate font-mono text-[11px] text-fg2">{displayUrl}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {(imgSrc || showVideo) && (
                    <IconButton label="Expand preview" onClick={() => setExpanded(true)}>
                      <Maximize2 className="icon-xs" />
                    </IconButton>
                  )}
                  <IconButton
                    label={collapsed ? "Show preview" : "Collapse preview"}
                    onClick={() => setCollapsed((v) => !v)}
                  >
                    <ChevronUp className={cx("icon-xs transition", collapsed && "rotate-180")} />
                  </IconButton>
                </div>
              </div>

              {viewport(false)}
            </div>

            {/* Live status strip — what the runner is doing right now, not just the screenshot */}
            <div
              role="status"
              aria-live="polite"
              className="mt-2 flex items-center gap-2 rounded-md border border-hair bg-inset/60 px-2.5 py-1.5 text-[11px]"
            >
              <StatusDot active={isRunning || isPlanning} />
              <p className={cx("min-w-0 flex-1 truncate", activity ? "text-fg2" : "text-fg3")}>
                {activity ?? (isRunning || isPlanning ? "Waiting for runner activity…" : "No runner activity")}
              </p>
              {stepEvent && stepEvent.ok != null && (
                <Badge tone={stepEvent.ok ? "emerald" : "red"}>
                  {stepEvent.ok ? <CheckCircle2 className="icon-2xs" /> : <XCircle className="icon-2xs" />}
                  {stepEvent.ok ? "OK" : "FAILED"}
                </Badge>
              )}
              {stepEvent && stepEvent.latencyMs != null && (
                <span className="shrink-0 font-mono text-[11px] text-fg3">{stepEvent.latencyMs}ms</span>
              )}
              {finishedEvent && (
                <Badge tone={FINISHED_TONE[finishedEvent.status ?? "BLOCKED"]}>
                  {finishedEvent.status}
                </Badge>
              )}
            </div>

            {/* Footer strip — scenario context */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-fg3">
              <div className="flex min-w-0 items-center gap-2">
                {scenarioId ? (
                  <>
                    <span className="shrink-0 font-mono text-brand">{scenarioId}</span>
                    {title && <span className="truncate text-fg2">{title}</span>}
                    {persona && (
                      <span className="shrink-0 font-mono text-[11px] text-fg3">{persona}</span>
                    )}
                  </>
                ) : (
                  <span>Testing browser screen preview</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {headed && <span className="rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-[11px] text-warn">Headed window</span>}
                {frame && (
                  <span className="flex items-center gap-2 font-mono">
                    {frameStale && <Badge tone="amber">previous run</Badge>}
                    {frame.tool && <span>{frame.tool}</span>}
                    <span>{new Date(frame.at).toLocaleTimeString()}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Runner-level error — always surfaced, not just in the activity feed */}
            {lastError && (
              <div className="mt-2 flex items-start gap-2 rounded-md border border-bad/30 bg-bad/10 px-2.5 py-1.5 text-[11px] text-bad">
                <AlertTriangle className="mt-0.5 icon-xs shrink-0" />
                <span className="min-w-0 break-words">{lastError}</span>
              </div>
            )}
          </>
        )}
      </section>

      {expanded && (imgSrc || showVideo) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-6xl overflow-hidden rounded-xl border border-hair2 bg-canvas"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-hair bg-raised px-4 py-2 text-xs text-fg2">
              <span className="truncate font-mono">
                {scenarioId} · #{step} {tool} · {displayUrl}
                {frameStale && " (previous run)"}
              </span>
              <IconButton label="Close expanded preview" onClick={() => setExpanded(false)}>
                <X className="icon-sm" />
              </IconButton>
            </div>
            {viewport(true)}
          </div>
        </div>
      )}
    </>
  );
}
