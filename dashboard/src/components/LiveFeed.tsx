import { Radio } from "lucide-react";
import type { LiveEvent } from "../api";
import { Badge, EmptyState, Panel, cx } from "../ds";

const EVENT_TONES: Record<string, { tone: "emerald" | "red" | "violet" | "sky"; label: string }> = {
  "tool-call-ok": { tone: "emerald", label: "tool ok" },
  "tool-call-fail": { tone: "red", label: "tool fail" },
  "scenario-end": { tone: "violet", label: "scenario end" },
};

function eventBadge(e: LiveEvent) {
  if (e.type === "tool-call") {
    return EVENT_TONES[e.ok ? "tool-call-ok" : "tool-call-fail"];
  }
  return EVENT_TONES[e.type] ?? { tone: "sky" as const, label: e.type };
}

export default function LiveFeed({
  events,
  dragHandle,
}: {
  events: LiveEvent[];
  dragHandle?: React.ReactNode;
}) {
  const visible = events.slice(-14).reverse();

  return (
    <Panel
      title="Live activity (SSE)"
      icon={<Radio className="h-3.5 w-3.5 animate-pulse text-sky-400" />}
      headerLeft={dragHandle}
      actions={<Badge tone={events.length ? "sky" : "neutral"}>{events.length} events</Badge>}
      bodyClassName="p-0"
    >
      <div className="max-h-56 space-y-1 overflow-y-auto p-3 font-mono text-[11px]">
        {visible.map((e, i) => {
          const meta = eventBadge(e);
          return (
            <div key={i} className="flex gap-2">
              <span className="shrink-0 text-slate-600">
                {new Date(e.at).toLocaleTimeString()}
              </span>
              <Badge tone={meta.tone} className="shrink-0 normal-case">
                {meta.label}
              </Badge>
              <span className={cx("truncate text-slate-300", meta.tone === "red" && "text-red-300")}>
                {e.scenarioId ? `${e.scenarioId} ` : ""}
                {e.summary ?? e.message ?? e.status ?? e.title ?? ""}
                {e.type === "tool-call" && e.latencyMs != null ? ` (${e.latencyMs}ms)` : ""}
              </span>
            </div>
          );
        })}
        {visible.length === 0 && (
          <EmptyState
            icon={<Radio className="h-5 w-5" />}
            title="Waiting for agent events…"
            hint={'Click "Run UAT" above or run `po-agent run`.'}
          />
        )}
      </div>
    </Panel>
  );
}
