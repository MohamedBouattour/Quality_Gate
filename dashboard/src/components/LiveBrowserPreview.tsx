import { useState } from "react";
import { ChevronDown, ChevronUp, Globe, Maximize2, Monitor, X } from "lucide-react";
import type { LiveFrame, RunnerPhase } from "../api";
import { Badge, IconButton, StatusDot, cx } from "../ds";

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
        "relative flex w-full items-center justify-center overflow-hidden bg-inset",
        fullScreen ? "h-[78vh]" : "aspect-video max-h-[420px]"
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
          <Monitor className="h-8 w-8 text-fg3/60" />
          <p className="text-sm font-medium text-fg2">
            {isLive ? "Waiting for first browser frame…" : "No active browser preview"}
          </p>
          <p className="max-w-md text-xs text-fg3/80">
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
      <section className="overflow-hidden rounded-xl border border-hair bg-panel/50 shadow-lg shadow-black/25">
        {/* Browser window chrome */}
        <div className="flex flex-wrap items-center gap-3 border-b border-hair bg-raised/80 px-3 py-2">
          <div className="flex items-center gap-1.5">
            {dragHandle}
            <span className="h-2.5 w-2.5 rounded-full bg-bad/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-warn/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-ok/70" />
          </div>

          <span
            className={cx(
              "flex items-center gap-1.5 rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
              isLive ? "bg-ok/10 text-ok" : "bg-panelhigh/80 text-fg2"
            )}
          >
            <StatusDot active={isLive} />
            {isLive ? "LIVE" : "IDLE"}
          </span>

          {/* Address bar */}
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-hair bg-inset/80 px-2.5 py-1 text-xs text-fg2">
            <Globe className="h-3.5 w-3.5 shrink-0 text-fg3" />
            <span className="truncate font-mono text-[11px]">{displayUrl}</span>
          </div>

          {frame && (
            <Badge tone="sky" className="hidden font-mono text-[11px] sm:inline-flex">
              #{frame.step} · {frame.tool}
            </Badge>
          )}

          <div className="flex items-center gap-1">
            {imgSrc && (
              <IconButton label="Expand preview" onClick={() => setExpanded(true)}>
                <Maximize2 className="h-3.5 w-3.5" />
              </IconButton>
            )}
            <IconButton
              label={collapsed ? "Show preview" : "Collapse preview"}
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </IconButton>
          </div>
        </div>

        {!collapsed && (
          <>
            {viewport(false)}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hair bg-raised/60 px-3 py-1.5 text-[11px] text-fg2">
              <div className="flex min-w-0 items-center gap-2">
                {frame ? (
                  <>
                    <span className="shrink-0 font-mono text-brand">{frame.scenarioId}</span>
                    {frame.title && <span className="truncate text-fg2">{frame.title}</span>}
                    {frame.persona && <Badge tone="plain">{frame.persona}</Badge>}
                  </>
                ) : (
                  <span>Testing browser screen preview</span>
                )}
              </div>
              <div className="flex items-center gap-3 text-fg3">
                {headed && <Badge tone="amber">Headed desktop window active</Badge>}
                {frame && <span>Updated {new Date(frame.at).toLocaleTimeString()}</span>}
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
            className="w-full max-w-6xl overflow-hidden rounded-xl border border-hair2 bg-inset"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-hair bg-panelhigh/70 px-4 py-2 text-xs text-fg2">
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
