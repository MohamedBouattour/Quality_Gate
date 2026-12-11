import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Flag,
  Pause,
  Play,
  Radio,
  Search,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { scenarioLogUrl, type LiveEvent } from "../api";
import { Badge, EmptyState, IconButton, Panel, cx } from "../ds";

type FilterKind = "all" | "errors" | "tools" | "scenarios";

interface EventMeta {
  tone: "emerald" | "red" | "violet" | "sky" | "amber" | "neutral";
  label: string;
  isError: boolean;
  category: "tools" | "scenarios" | "other";
  icon: React.ReactNode;
}

function classifyEvent(e: LiveEvent): EventMeta {
  if (e.type === "tool-call") {
    const ok = e.ok !== false;
    return {
      tone: ok ? "emerald" : "red",
      label: e.tool || (ok ? "tool ok" : "tool fail"),
      isError: !ok,
      category: "tools",
      icon: ok ? (
        <CheckCircle2 className="icon-xs text-ok" />
      ) : (
        <AlertCircle className="icon-xs text-bad" />
      ),
    };
  }
  if (e.type === "scenario-start") {
    return {
      tone: "sky",
      label: "scenario start",
      isError: false,
      category: "scenarios",
      icon: <Play className="icon-xs text-info" />,
    };
  }
  if (e.type === "scenario-end") {
    const failed = e.status === "FAILED" || e.status === "BLOCKED";
    return {
      tone: failed ? "red" : "violet",
      label: e.status ? e.status.toLowerCase() : "scenario end",
      isError: failed,
      category: "scenarios",
      icon: <Flag className={cx("icon-xs", failed ? "text-bad" : "text-magic")} />,
    };
  }
  if (e.type === "error" || e.ok === false) {
    return {
      tone: "red",
      label: e.type || "error",
      isError: true,
      category: "other",
      icon: <AlertCircle className="icon-xs text-bad" />,
    };
  }
  return {
    tone: "sky",
    label: e.type,
    isError: false,
    category: "other",
    icon: <Terminal className="icon-xs text-info" />,
  };
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

function eventText(e: LiveEvent): string {
  return e.summary ?? e.message ?? e.title ?? e.status ?? "";
}

export default function LiveFeed({
  events,
  isLive = false,
  onClear,
  dragHandle,
}: {
  events: LiveEvent[];
  isLive?: boolean;
  onClear?: () => void;
  dragHandle?: React.ReactNode;
}) {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [query, setQuery] = useState("");
  const [paused, setPaused] = useState(false);
  const [pausedSnapshot, setPausedSnapshot] = useState<LiveEvent[] | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const sourceEvents = paused && pausedSnapshot ? pausedSnapshot : events;
  const bufferedWhilePaused = paused && pausedSnapshot ? Math.max(0, events.length - pausedSnapshot.length) : 0;

  const togglePause = () => {
    if (paused) {
      setPaused(false);
      setPausedSnapshot(null);
    } else {
      setPaused(true);
      setPausedSnapshot(events);
    }
  };

  const counts = useMemo(() => {
    let errors = 0;
    let tools = 0;
    let scenarios = 0;
    for (const e of sourceEvents) {
      const m = classifyEvent(e);
      if (m.isError) errors++;
      if (m.category === "tools") tools++;
      if (m.category === "scenarios") scenarios++;
    }
    return { all: sourceEvents.length, errors, tools, scenarios };
  }, [sourceEvents]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sourceEvents
      .map((e, idx) => ({ e, idx, meta: classifyEvent(e) }))
      .filter(({ e, meta }) => {
        if (filter === "errors" && !meta.isError) return false;
        if (filter === "tools" && meta.category !== "tools") return false;
        if (filter === "scenarios" && meta.category !== "scenarios") return false;
        if (!q) return true;
        const haystack = [e.type, e.scenarioId, e.tool, e.summary, e.message, e.title, e.status, e.pageUrl]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      })
      .reverse();
  }, [sourceEvents, filter, query]);

  const copyEvent = (key: string, e: LiveEvent) => {
    navigator.clipboard?.writeText(JSON.stringify(e, null, 2)).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const filterTabs: { id: FilterKind; label: string; count: number; alert?: boolean }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "errors", label: "Errors", count: counts.errors, alert: counts.errors > 0 },
    { id: "tools", label: "Tools", count: counts.tools },
    { id: "scenarios", label: "Scenarios", count: counts.scenarios },
  ];

  return (
    <Panel
      title="Live activity"
      icon={
        <Radio
          className={cx(
            "icon-sm",
            isLive && !paused ? "animate-pulse text-ok" : "text-info"
          )}
        />
      }
      headerLeft={dragHandle}
      actions={
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] text-fg3">
            {isLive && !paused ? "auto-scroll · " : ""}
            {sourceEvents.length} event{sourceEvents.length === 1 ? "" : "s"}
          </span>
          {counts.errors > 0 && (
            <Badge tone="red" className="font-mono text-[10px]">
              {counts.errors} err
            </Badge>
          )}
          {events.length > 0 && (
            <IconButton
              label={paused ? "Resume live stream" : "Pause live stream"}
              onClick={togglePause}
              className={cx(paused && "bg-warn/10 text-warn hover:bg-warn/20")}
            >
              {paused ? <Play className="icon-xs" /> : <Pause className="icon-xs" />}
            </IconButton>
          )}
          {onClear && events.length > 0 && (
            <IconButton
              label="Clear activity log"
              onClick={() => {
                setPaused(false);
                setPausedSnapshot(null);
                setExpandedKey(null);
                onClear();
              }}
            >
              <Trash2 className="icon-xs" />
            </IconButton>
          )}
        </div>
      }
      bodyClassName="p-0"
    >
      {/* Filter & search bar */}
      {sourceEvents.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-hair bg-inset/40 px-3 py-2">
          <div className="flex items-center gap-1">
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cx(
                    "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                    active
                      ? tab.alert
                        ? "bg-bad/15 text-bad/80 ring-1 ring-inset ring-bad/40"
                        : "bg-brand/15 text-brand ring-1 ring-inset ring-brand/40"
                      : "text-fg2 hover:bg-panelhigh/80 hover:text-fg"
                  )}
                >
                  {tab.label}
                  <span
                    className={cx(
                      "font-mono text-[10px]",
                      active ? "opacity-90" : tab.alert ? "text-bad" : "text-fg3"
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative ml-auto min-w-[120px] flex-1 sm:max-w-[180px]">
            <Search className="pointer-events-none absolute left-2 top-1/2 icon-2xs -translate-y-1/2 text-fg3" />
            <input
              type="text"
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
              placeholder="Filter events…"
              aria-label="Filter live activity events"
              className="w-full rounded-md border border-hair bg-raised/80 py-1 pl-6 pr-6 text-[11px] text-fg placeholder:text-fg3 focus:border-brand/60 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-fg3 hover:text-fg2"
              >
                <X className="icon-2xs" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Paused banner */}
      {paused && (
        <div className="flex items-center justify-between border-b border-warn/20 bg-warn/10 px-3 py-1.5 text-[11px] text-warn/90">
          <span>
            Stream paused
            {bufferedWhilePaused > 0 ? ` · +${bufferedWhilePaused} new event${bufferedWhilePaused === 1 ? "" : "s"}` : ""}
          </span>
          <button
            type="button"
            onClick={togglePause}
            className="font-medium text-warn underline decoration-amber-400/50 underline-offset-2 hover:text-warn"
          >
            Resume
          </button>
        </div>
      )}

      {/* Event list */}
      <div className="max-h-[420px] divide-y divide-hair overflow-y-auto">
        {filtered.map(({ e, idx, meta }) => {
          const rowKey = `${e.at}-${idx}`;
          const isExpanded = expandedKey === rowKey;
          const text = eventText(e);
          const slow = e.latencyMs != null && e.latencyMs >= 2000;

          return (
            <div
              key={rowKey}
              className={cx(
                "group transition-colors",
                meta.isError
                  ? "bg-bad/10 hover:bg-bad/15"
                  : "hover:bg-panelhigh/40"
              )}
            >
              <button
                type="button"
                onClick={() => setExpandedKey(isExpanded ? null : rowKey)}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left"
              >
                <span className="mt-0.5 shrink-0">{meta.icon}</span>

                <div className="min-w-0 flex-1">
                  {/* Top metadata row */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={meta.tone} className="px-1.5 py-0 font-mono text-[10px] normal-case">
                      {meta.label}
                    </Badge>
                    {e.scenarioId && (
                      <span
                        className={cx(
                          "rounded px-1.5 py-0.5 font-mono text-[10px]",
                          meta.tone === "emerald" && "bg-ok/15 text-ok",
                          meta.tone === "red" && "bg-bad/15 text-bad",
                          meta.tone === "violet" && "bg-magic/15 text-magic",
                          meta.tone === "sky" && "bg-info/15 text-info",
                          meta.tone === "amber" && "bg-warn/15 text-warn",
                          meta.tone === "neutral" && "bg-panelhigh/90 text-fg2"
                        )}
                      >
                        {e.scenarioId}
                      </span>
                    )}
                    {e.step != null && (
                      <span className="font-mono text-[10px] text-fg3">#{e.step}</span>
                    )}
                    {e.latencyMs != null && (
                      <span
                        className={cx(
                          "font-mono text-[10px]",
                          meta.isError
                            ? "text-bad"
                            : slow
                              ? "text-warn"
                              : "text-fg3"
                        )}
                      >
                        {e.latencyMs}ms
                      </span>
                    )}
                    <span className="ml-auto shrink-0 font-mono text-[10px] text-fg3">
                      {formatTime(e.at)}
                    </span>
                  </div>

                  {/* Message preview */}
                  {text && (
                    <p
                      className={cx(
                        "mt-1 text-xs leading-relaxed",
                        !isExpanded && "line-clamp-2",
                        meta.isError ? "text-bad/90" : "text-fg2"
                      )}
                    >
                      {text}
                    </p>
                  )}
                </div>

                <span className="mt-0.5 shrink-0 text-fg3/80 transition-colors group-hover:text-fg2">
                  {isExpanded ? (
                    <ChevronDown className="icon-xs" />
                  ) : (
                    <ChevronRight className="icon-xs" />
                  )}
                </span>
              </button>

              {/* Expanded event details */}
              {isExpanded && (
                <div className="border-t border-hair bg-inset/60 px-3 py-2.5 pl-9 text-[11px]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-fg2">
                    <span>
                      <strong className="font-medium text-fg3">type:</strong>{" "}
                      <code className="font-mono text-fg2">{e.type}</code>
                    </span>
                    {e.persona && (
                      <span>
                        <strong className="font-medium text-fg3">persona:</strong>{" "}
                        <span className="text-fg2">{e.persona}</span>
                      </span>
                    )}
                    {e.severity && e.severity !== "NONE" && (
                      <span>
                        <strong className="font-medium text-fg3">severity:</strong>{" "}
                        <span className="text-bad">{e.severity}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => copyEvent(rowKey, e)}
                      className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-fg2 hover:bg-panelhigh/80 hover:text-fg"
                    >
                      {copiedKey === rowKey ? (
                        <>
                          <Check className="icon-2xs text-ok" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="icon-2xs" />
                          Copy JSON
                        </>
                      )}
                    </button>
                  </div>
                  {e.pageUrl && (
                    <p className="mt-1.5 truncate font-mono text-[10px] text-info/90">
                      {e.pageUrl}
                    </p>
                  )}
                  <EventDetail e={e} />
                </div>
              )}
            </div>
          );
        })}

        {sourceEvents.length === 0 && (
          <div className="p-4">
            <EmptyState
              icon={<Radio className="icon-md" />}
              title="Waiting for agent events…"
              hint={'Click "Run UAT" above or run `po-agent run`.'}
            />
          </div>
        )}

        {sourceEvents.length > 0 && filtered.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
            <p className="text-xs text-fg2">No events match the current filter.</p>
            <button
              type="button"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
              className="rounded-md bg-panelhigh/80 px-2.5 py-1 text-[11px] font-medium text-fg hover:bg-panelhigh"
            >
              Reset filters
            </button>
          </div>
        )}
      </div>
    </Panel>
  );
}

/** Step detail for tool-call events: what was targeted, what was expected and what the page really showed. */
function EventDetail({ e }: { e: LiveEvent }) {
  const rows: Array<[string, string]> = [];
  if (e.description) rows.push(["step", e.description]);
  if (e.target) rows.push(["target", JSON.stringify(e.target)]);
  if (e.value !== undefined) rows.push(["value", e.value]);
  if (e.acId) rows.push(["criterion", e.acId]);
  if (e.expected) rows.push(["expected", e.expected]);
  if (e.actual) rows.push(["actual", e.actual]);
  return (
    <div className="mt-2 space-y-1">
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-medium text-fg3">{k}</dt>
              <dd className={cx("whitespace-pre-wrap break-words font-mono text-[10px]", k === "actual" && e.ok === false ? "text-bad" : "text-fg2")}>
                {v}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-wrap gap-3 pt-1 text-[10px]">
        {e.screenshot && (
          <a className="text-info hover:underline" href={`/api/artifacts/screenshots/${encodeURIComponent(e.screenshot)}`} target="_blank" rel="noreferrer">
            Failure screenshot
          </a>
        )}
        {e.scenarioId && (
          <a className="text-info hover:underline" href={scenarioLogUrl(e.scenarioId)} target="_blank" rel="noreferrer">
            Full JSON log ({e.scenarioId})
          </a>
        )}
      </div>
    </div>
  );
}
