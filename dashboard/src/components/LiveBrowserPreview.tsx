import { useState } from "react";
import { ChevronDown, ChevronUp, Globe, Maximize2, Monitor, X } from "lucide-react";
import type { LiveFrame, RunnerPhase } from "../api";

export default function LiveBrowserPreview({
  frame,
  phase,
  headed,
  appBaseUrl,
}: {
  frame: LiveFrame | null;
  phase: RunnerPhase;
  headed: boolean;
  appBaseUrl: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const isLive = phase === "running";
  const displayUrl = frame?.pageUrl || appBaseUrl;
  const imgSrc = frame ? `/api/artifacts/${frame.imageFile}?v=${frame.seq}` : null;

  const viewport = (fullScreen: boolean) => (
    <div
      className={`relative flex w-full items-center justify-center overflow-hidden bg-slate-950 ${
        fullScreen ? "h-[78vh]" : "aspect-video max-h-[420px]"
      }`}
    >
      {imgSrc ? (
        <img
          src={imgSrc}
          alt={`Live browser preview — ${frame?.scenarioId ?? "UAT"}`}
          className="h-full w-full object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-2 px-6 text-center">
          <Monitor className="h-8 w-8 text-slate-700" />
          <p className="text-sm font-medium text-slate-400">
            {isLive
              ? "Waiting for first browser frame…"
              : "No active browser preview"}
          </p>
          <p className="max-w-md text-xs text-slate-600">
            Click <span className="text-slate-400">Run UAT</span> above (or run{" "}
            <code className="text-slate-400">po-agent run</code>) to watch the automated browser test live here.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <>
      <section className="mb-6 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/40">
        {/* Browser window chrome */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-900/80 px-3 py-2">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
          </div>

          <span
            className={`flex items-center gap-1.5 rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
              isLive
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-slate-800 text-slate-400"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isLive ? "animate-pulse bg-emerald-400" : "bg-slate-500"
              }`}
            />
            {isLive ? "LIVE" : "IDLE"}
          </span>

          {/* Address bar */}
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-slate-800 bg-slate-950/80 px-2.5 py-1 text-xs text-slate-300">
            <Globe className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="truncate font-mono text-[11px]">{displayUrl}</span>
          </div>

          {frame && (
            <span className="hidden rounded border border-slate-700 bg-slate-800/70 px-2 py-0.5 font-mono text-[11px] text-sky-300 sm:inline">
              #{frame.step} · {frame.tool}
            </span>
          )}

          <div className="flex items-center gap-1">
            {imgSrc && (
              <button
                onClick={() => setExpanded(true)}
                title="Expand preview"
                className="rounded border border-slate-700 p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? "Show preview" : "Collapse preview"}
              className="rounded border border-slate-700 p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
            >
              {collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {!collapsed && (
          <>
            {viewport(false)}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/60 px-3 py-1.5 text-[11px] text-slate-400">
              <div className="flex items-center gap-2">
                {frame ? (
                  <>
                    <span className="font-mono text-indigo-300">{frame.scenarioId}</span>
                    {frame.title && <span className="truncate text-slate-300">{frame.title}</span>}
                    {frame.persona && (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {frame.persona}
                      </span>
                    )}
                  </>
                ) : (
                  <span>Testing browser screen preview</span>
                )}
              </div>
              <div className="flex items-center gap-3 text-slate-500">
                {headed && (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                    Headed desktop window active
                  </span>
                )}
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
            className="w-full max-w-6xl overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2 text-xs text-slate-300">
              <span className="font-mono">
                {frame?.scenarioId} · #{frame?.step} {frame?.tool} · {displayUrl}
              </span>
              <button
                onClick={() => setExpanded(false)}
                className="rounded border border-slate-700 p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {viewport(true)}
          </div>
        </div>
      )}
    </>
  );
}
