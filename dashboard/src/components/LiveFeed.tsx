import { Radio } from "lucide-react";
import type { LiveEvent } from "../api";

export default function LiveFeed({ events }: { events: LiveEvent[] }) {
  const visible = events.slice(-10).reverse();

  return (
    <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/30">
      <h2 className="flex items-center gap-2 border-b border-slate-800 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        <Radio className="h-3.5 w-3.5 animate-pulse text-sky-400" /> Live activity (SSE)
      </h2>
      <div className="max-h-48 space-y-1 overflow-y-auto p-3 font-mono text-[11px]">
        {visible.map((e, i) => (
          <div key={i} className="flex gap-2">
            <span className="shrink-0 text-slate-600">
              {new Date(e.at).toLocaleTimeString()}
            </span>
            <span
              className={
                e.type === "tool-call"
                  ? e.ok
                    ? "text-emerald-400"
                    : "text-red-400"
                  : e.type === "scenario-end"
                    ? "text-violet-300"
                    : "text-sky-300"
              }
            >
              [{e.type}]
            </span>
            <span className="truncate text-slate-300">
              {e.scenarioId ? `${e.scenarioId} ` : ""}
              {e.summary ?? e.message ?? e.status ?? e.title ?? ""}
              {e.type === "tool-call" && e.latencyMs != null ? ` (${e.latencyMs}ms)` : ""}
            </span>
          </div>
        ))}
        {visible.length === 0 && (
          <p className="text-slate-600">Waiting for agent events… click "Run UAT" above or run `po-agent run`.</p>
        )}
      </div>
    </section>
  );
}
