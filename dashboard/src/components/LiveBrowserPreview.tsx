import { useState } from "react";
import { ChevronUp, Globe, Lock, Maximize2, Monitor, X } from "lucide-react";
import type { LiveFrame, RunnerPhase } from "../api";
import { IconButton, cx } from "../ds";

export default function LiveBrowserPreview({
  frame,
  phase,
  headed,
  appBaseUrl,
  dragHandle,
}: {
  frame: LiveFrame | null;
  phase: RunnerPhase;
  headed: boolean;
  appBaseUrl: string;
  dragHandle?: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const isLive = phase === "running";
  const displayUrl = frame?.pageUrl || appBaseUrl;
  const imgSrc = frame ? `/api/artifacts/${frame.imageFile}?v=${frame.seq}` : null;

  const viewport = (fullScreen: boolean) => (
    <div
      className={cx(
        "relative flex w-full items-center justify-center overflow-hidden bg-canvas",
        fullScreen ? "h-[78vh]" : "aspect-video max-h-[460px]"
      )}
    >
      {imgSrc ? (
        <img
          src={imgSrc}
          alt={`Live browser preview — ${frame?.scenarioId ?? "UAT"}`}
          className="h-full w-full object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-2 px-6 text-center">
          <Monitor className="h-8 w-8 text-fg3/50" />
          <p className="text-sm font-medium text-fg2">
            {isLive ? "Waiting for first browser frame…" : "No active browser preview"}
          </p>
          <p className="max-w-md text-xs text-fg3">
            Click <span className="text-fg2">Run UAT</span> above (or run{" "}
            <code className="text-fg2">po-agent run</code>) to watch the automated browser
            test live here.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <>
      <section className="glass rounded-xl border border-hair bg-panel/70 p-4 backdrop-blur-sm">
        {/* Panel header — icon + title left, scenario step right */}
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            {dragHandle}
            <Globe className="h-4 w-4 shrink-0 text-brand" />
            <h2 className="min-w-0 truncate text-[15px] font-semibold tracking-tight text-fg">
              Live browser preview
            </h2>
            <span
              className={cx(
                "rounded-full border px-2 py-0.5 font-mono text-[10px]",
                isLive ? "border-ok/30 bg-ok/10 text-ok" : "border-hair2 bg-panelhigh/60 text-fg3"
              )}
            >
              {isLive ? "LIVE" : "IDLE"}
            </span>
          </div>
          {frame && (
            <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-fg3">
              <span>{frame.scenarioId} · step {frame.step}</span>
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
                  <Lock className="h-3 w-3 shrink-0 text-ok" />
                  <span className="truncate font-mono text-[11px] text-fg2">{displayUrl}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {imgSrc && (
                    <IconButton label="Expand preview" onClick={() => setExpanded(true)}>
                      <Maximize2 className="h-3.5 w-3.5" />
                    </IconButton>
                  )}
                  <IconButton
                    label={collapsed ? "Show preview" : "Collapse preview"}
                    onClick={() => setCollapsed((v) => !v)}
                  >
                    <ChevronUp className={cx("h-3.5 w-3.5 transition", collapsed && "rotate-180")} />
                  </IconButton>
                </div>
              </div>

              {viewport(false)}
            </div>

            {/* Footer strip — scenario context */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-fg3">
              <div className="flex min-w-0 items-center gap-2">
                {frame ? (
                  <>
                    <span className="shrink-0 font-mono text-brand">{frame.scenarioId}</span>
                    {frame.title && <span className="truncate text-fg2">{frame.title}</span>}
                    {frame.persona && (
                      <span className="shrink-0 font-mono text-[10px] text-fg3">{frame.persona}</span>
                    )}
                  </>
                ) : (
                  <span>Testing browser screen preview</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {headed && <span className="rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-[10px] text-warn">Headed window</span>}
                {frame && <span className="font-mono">{frame.tool} · {new Date(frame.at).toLocaleTimeString()}</span>}
              </div>
            </div>
          </>
        )}
      </section>

      {expanded && imgSrc && (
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
                {frame?.scenarioId} · #{frame?.step} {frame?.tool} · {displayUrl}
              </span>
              <IconButton label="Close expanded preview" onClick={() => setExpanded(false)}>
                <X className="h-4 w-4" />
              </IconButton>
            </div>
            {viewport(true)}
          </div>
        </div>
      )}
    </>
  );
}
