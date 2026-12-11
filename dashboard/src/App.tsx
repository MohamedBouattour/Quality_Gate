import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Cpu,
  ListTodo,
  Moon,
  PlayCircle,
  ShieldAlert,
  Sun,
} from "lucide-react";
import Board from "./components/Board";
import type { ScenarioProgress } from "./ticketUtils";
import ScenarioDrawer from "./components/ScenarioDrawer";
import LiveFeed from "./components/LiveFeed";
import ChatWithPo from "./components/ChatWithPo";
import LiveBrowserPreview from "./components/LiveBrowserPreview";
import RunControls from "./components/RunControls";
import AgentStreamPanel, { type LlmStreamState } from "./components/AgentStreamPanel";
import Health from "./components/Health";
import { IconButton, Stat, cx, DragHandle, DROP_TARGET_RING, useDragReorder, usePersistedState } from "./ds";
import {
  fetchBacklog,
  fetchLatestFrame,
  fetchReport,
  fetchSpecs,
  fetchStatus,
  fetchTickets,
  selectSpec,
  subscribeEvents,
  type BacklogScenario,
  type LiveEvent,
  type LiveFrame,
  type RunReport,
  type RunnerStatus,
  type ScenarioRun,
  type SpecFileInfo,
  type Ticket,
} from "./api";

/** Panel registry: stable ids + grid span (xl grid is 3 columns wide).
 *  The "Chat with PO" widget is intentionally NOT a panel: it is optional,
 *  non-configurable, and floats above the dashboard only after a full workflow. */
const DEFAULT_LAYOUT = ["preview", "stream", "feed", "health", "board"] as const;
const PANEL_SPAN: Record<string, string> = {
  preview: "lg:col-span-2 xl:col-span-8",
  stream: "lg:col-span-1 xl:col-span-4",
  feed: "lg:col-span-2 xl:col-span-8",
  health: "lg:col-span-1 xl:col-span-4",
  board: "col-span-full",
};
const PANEL_LABEL: Record<string, string> = {
  preview: "Live browser preview",
  board: "QA board",
  stream: "Agent thinking & output",
  feed: "Live activity",
  health: "Sprint health",
};

const IDLE_STREAM: LlmStreamState = {
  phase: null,
  thinking: "",
  content: "",
  active: false,
  promptTokens: null,
  responseTokens: null,
};

/** Read the theme applied by the inline script in index.html. */
function initialTheme(): "dark" | "light" {
  try {
    return localStorage.getItem("po.theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export default function App() {
  const [report, setReport] = useState<RunReport | null>(null);
  const [backlog, setBacklog] = useState<BacklogScenario[]>([]);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [progress, setProgress] = useState<Record<string, ScenarioProgress>>({});
  const [status, setStatus] = useState<RunnerStatus | null>(null);
  const [frame, setFrame] = useState<LiveFrame | null>(null);
  const [specs, setSpecs] = useState<SpecFileInfo[]>([]);
  const [selectedSpec, setSelectedSpec] = useState("");
  const [selected, setSelected] = useState<ScenarioRun | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [llmStream, setLlmStream] = useState<LlmStreamState>(IDLE_STREAM);
  const [theme, setTheme] = useState<"dark" | "light">(initialTheme);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("theme-light", next === "light");
      try {
        localStorage.setItem("po.theme", next);
      } catch {
        /* private mode */
      }
      return next;
    });
  }, []);

  // Draggable dashboard layout, persisted across reloads.
  const [layout, setLayout] = usePersistedState<string[]>("po.layout.v4", [...DEFAULT_LAYOUT]);
  const layoutDnd = useDragReorder(
    layout.filter((id) => id in PANEL_SPAN), // guard against stale persisted ids
    (next) => setLayout(next)
  );

  const refreshSpecs = useCallback(() => {
    fetchSpecs()
      .then((res) => {
        setSpecs(res.files ?? []);
        if (res.selected) setSelectedSpec(res.selected);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchReport().then(setReport).catch(() => {});
    fetchBacklog().then(setBacklog).catch(() => {});
    fetchStatus().then(setStatus).catch(() => {});
    fetchLatestFrame().then((f) => { if (f) setFrame(f); }).catch(() => {});
    fetchTickets().then(setTickets).catch(() => {});
    refreshSpecs();

    const unsub = subscribeEvents(
      (r) => setReport(r),
      (e) => {
        if (e.type === "frame") return;
        if (e.type === "run-start") setProgress({});
        else if (e.scenarioId && (e.type === "scenario-start" || e.type === "tool-call" || e.type === "scenario-end")) {
          const id = e.scenarioId;
          const at = Date.parse(e.at) || Date.now();
          setProgress((prev) => {
            const cur = prev[id] ?? { startedAt: at, step: 0 };
            if (e.type === "scenario-start") return { ...prev, [id]: { startedAt: at, step: 0 } };
            if (e.type === "tool-call") return { ...prev, [id]: { ...cur, step: e.step ?? cur.step, tool: e.tool, ok: e.ok } };
            return { ...prev, [id]: { ...cur, done: true } };
          });
        }
        setEvents((prev) => {
          const next = [...prev, e];
          return next.length > 120 ? next.slice(-120) : next;
        });
      },
      {
        onBacklog: setBacklog,
        onStatus: (s) => {
          setStatus(s);
          const name = s.specFile?.split(/[/\\]/).pop();
          if (name) setSelectedSpec(name);
        },
        onFrame: setFrame,
        onTickets: setTickets,
        onLlm: (ev) =>
          setLlmStream((prev) => {
            if (ev.reset) {
              return {
                phase: ev.phase,
                scenarioId: ev.scenarioId,
                step: ev.step,
                thinking: "",
                content: "",
                active: true,
                promptTokens: null,
                responseTokens: null,
              };
            }
            if (ev.done) {
              return {
                ...prev,
                phase: ev.phase,
                scenarioId: ev.scenarioId ?? prev.scenarioId,
                step: ev.step ?? prev.step,
                active: false,
                promptTokens: ev.promptTokens ?? prev.promptTokens,
                responseTokens: ev.responseTokens ?? prev.responseTokens,
              };
            }
            return {
              phase: ev.phase,
              scenarioId: ev.scenarioId ?? prev.scenarioId,
              step: ev.step ?? prev.step,
              thinking: prev.thinking + (ev.thinkingDelta ?? ""),
              content: prev.content + (ev.contentDelta ?? ""),
              active: true,
              promptTokens: prev.promptTokens,
              responseTokens: prev.responseTokens,
            };
          }),
      }
    );
    return unsub;
  }, [refreshSpecs]);

  const handleSelectSpec = useCallback(async (name: string) => {
    setSelectedSpec(name);
    const res = await selectSpec(name);
    if (res.selected) setSelectedSpec(res.selected);
  }, []);

  const scenarios = report?.scenarios ?? [];
  const running = new Set<string>(
    events.filter((e) => e.type === "scenario-start" && e.scenarioId).map((e) => e.scenarioId as string)
  );
  for (const s of scenarios) running.delete(s.scenarioId);

  const total = scenarios.length;
  const passed = scenarios.filter((s) => s.status === "PASSED").length;
  const passRate = total ? Math.round((passed / total) * 100) : 0;
  const avgScore = total
    ? Math.round(scenarios.reduce((a, s) => a + s.specCompatibilityScore, 0) / total)
    : 0;
  const criticals = scenarios.filter((s) => s.severity === "CRITICAL").length;

  const phase = status?.phase ?? "idle";
  // Full workflow = a UAT run that finished with at least one processed scenario.
  const workflowComplete = Boolean(report?.finishedAt) && (report?.scenarios.length ?? 0) > 0;
  const live = phase !== "idle";
  const phaseLabel = { idle: "Idle", planning: "Planning", running: "Running UAT" }[phase];

  // Latest runner activity for the live preview panel — real status, not just the
  // last frame snapshot. Frame events are excluded (the preview already gets them
  // via the dedicated `frame` channel). Falls back to frame fields in the panel
  // after a page reload, when events aren't replayed.
  const ACTIVITY_TYPES = new Set(["scenario-start", "tool-call", "scenario-end", "run-start", "run-end"]);
  const lastEvent = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      if (ACTIVITY_TYPES.has(events[i].type)) return events[i];
    }
    return null;
  }, [events]);
  const lastScenarioEnd = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i].type === "scenario-end") return events[i];
    }
    return null;
  }, [events]);

  const panels: Record<string, React.ReactNode> = {
    preview: (
      <LiveBrowserPreview
        frame={frame}
        phase={phase}
        headed={status?.headed ?? false}
        appBaseUrl={status?.appBaseUrl ?? "http://localhost:3000"}
        lastEvent={lastEvent}
        lastScenarioEnd={lastScenarioEnd}
        lastError={status?.lastError ?? null}
        runStartedAt={status?.startedAt ?? null}
        dragHandle={<DragHandle handleProps={layoutDnd.handleProps("preview")} label={`Move ${PANEL_LABEL.preview}`} />}
      />
    ),
    board: (
      <Board
        scenarios={scenarios}
        backlog={backlog}
        runningIds={running}
        onSelect={setSelected}
        handleProps={layoutDnd.handleProps}
        tickets={tickets}
        onTicketsChange={setTickets}
        drawerOpen={Boolean(selected)}
        progress={progress}
        runnerPhase={phase}
        headed={status?.headed}
        humanMode={status?.humanMode}
      />
    ),
    stream: (
      <AgentStreamPanel
        stream={llmStream}
        runnerPhase={phase}
        numCtx={status?.numCtx}
        onClear={() => setLlmStream({ ...IDLE_STREAM })}
        dragHandle={<DragHandle handleProps={layoutDnd.handleProps("stream")} label={`Move ${PANEL_LABEL.stream}`} />}
      />
    ),
    feed: (
      <LiveFeed
        events={events}
        isLive={phase !== "idle"}
        onClear={() => setEvents([])}
        dragHandle={<DragHandle handleProps={layoutDnd.handleProps("feed")} label={`Move ${PANEL_LABEL.feed}`} />}
      />
    ),
    health: (
      <Health
        scenarios={scenarios}
        passRate={passRate}
        dragHandle={<DragHandle handleProps={layoutDnd.handleProps("health")} label={`Move ${PANEL_LABEL.health}`} />}
      />
    ),
  };

  return (
    <div className="min-h-screen">
      {/* ------------------------------------------------------------ */}
      {/* Header — slim glass cockpit bar (Stitch design)              */}
      {/* ------------------------------------------------------------ */}
      <header className="sticky top-0 z-30 border-b border-hair bg-raised/80 backdrop-blur-md">
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-grada to-gradb shadow-md shadow-black/30">
              <Activity className="icon-md text-white" strokeWidth={2.4} />
            </span>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <h1 className="text-[15px] font-bold tracking-tight text-fg">
                  PO-Agent QA
                </h1>
                <span
                  className={cx(
                    "flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium",
                    live ? "border-ok/40 bg-ok/10 text-ok" : "border-hair2 bg-panelhigh/60 text-fg3"
                  )}
                >
                  {live && (
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ok" />
                    </span>
                  )}
                  {phaseLabel}
                </span>
              </div>
              <p className="mt-0.5 font-mono text-[12px] text-fg3">
                Sprint QA Board · run {report?.runId ?? "—"} · started{" "}
                {report?.startedAt ? new Date(report.startedAt).toLocaleTimeString() : "—"}
              </p>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Stat
              className="hidden md:flex"
              icon={<Cpu className="icon-xs" />}
              label="Model"
              value={report?.model ?? status?.model ?? "—"}
              tone="neutral"
            />
            <Stat
              icon={<CheckCircle2 className="icon-xs" />}
              label="Pass rate"
              value={`${passRate}%`}
              tone="emerald"
            />
            <Stat
              icon={<Clock className="icon-xs" />}
              label="Spec compat"
              value={`${avgScore}`}
              tone="violet"
            />
            <Stat
              icon={<ShieldAlert className="icon-xs" />}
              label="Critical blockers"
              value={`${criticals}`}
              tone={criticals > 0 ? "red" : "neutral"}
            />

            <div className="mx-1 hidden h-5 w-px bg-hair2 sm:block" />
            <IconButton
              label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun className="icon-xs" /> : <Moon className="icon-xs" />}
            </IconButton>
          </div>
        </div>
      </header>

      <RunControls
        status={status}
        specs={specs}
        selectedSpec={selectedSpec}
        onSelectSpec={handleSelectSpec}
        onRefreshSpecs={refreshSpecs}
        backlog={backlog}
      />

      {/* ------------------------------------------------------------ */}
      {/* Draggable panel grid                                         */}
      {/* ------------------------------------------------------------ */}
      <main className="mx-auto w-full max-w-[100rem] px-4 py-5 sm:px-6">
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2 xl:grid-cols-12 xl:grid-flow-row-dense">
          {layout.map((id) => (
            <div
              key={id}
              {...layoutDnd.itemProps(id)}
              className={cx(
                "min-w-0",
                PANEL_SPAN[id] ?? "",
                layoutDnd.isDragging(id) && "opacity-40",
                layoutDnd.isOver(id) && DROP_TARGET_RING
              )}
            >
              {panels[id]}
            </div>
          ))}
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-fg3">
          <ListTodo className="icon-2xs" />
          Drag panel grips to rearrange — layout is saved locally.
          <PlayCircle className="ml-2 icon-2xs" />
          Drag board column grips to reorder stages.
        </p>
      </main>

      <ScenarioDrawer
        scenario={selected}
        tickets={selected ? tickets.filter((t) => t.scenarioId === selected.scenarioId) : []}
        onTicketUpdated={(updated) =>
          setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
        }
        onClose={() => setSelected(null)}
      />

      {/* Floating "Chat with PO" widget — optional, non-configurable, shown only
          after a full workflow (Plan → Run UAT) has been processed. */}
      {workflowComplete && <ChatWithPo />}
    </div>
  );
}
