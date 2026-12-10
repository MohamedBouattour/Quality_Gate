import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Cpu,
  ListTodo,
  PlayCircle,
  ShieldAlert,
} from "lucide-react";
import Board from "./components/Board";
import ScenarioDrawer from "./components/ScenarioDrawer";
import LiveFeed from "./components/LiveFeed";
import ChatWithPo from "./components/ChatWithPo";
import LiveBrowserPreview from "./components/LiveBrowserPreview";
import RunControls from "./components/RunControls";
import AgentStreamPanel, { type LlmStreamState } from "./components/AgentStreamPanel";
import { Badge, Stat, StatusDot, cx, DragHandle, DROP_TARGET_RING, useDragReorder, usePersistedState } from "./ds";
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
const DEFAULT_LAYOUT = ["preview", "stream", "feed", "board"] as const;
const PANEL_SPAN: Record<string, string> = {
  preview: "lg:col-span-2 xl:col-span-6",
  stream: "lg:col-span-1 xl:col-span-3",
  feed: "lg:col-span-1 xl:col-span-3",
  board: "col-span-full",
};
const PANEL_LABEL: Record<string, string> = {
  preview: "Live browser preview",
  board: "QA board",
  stream: "Agent thinking & output",
  feed: "Live activity",
};

const IDLE_STREAM: LlmStreamState = {
  phase: null,
  thinking: "",
  content: "",
  active: false,
  promptTokens: null,
  responseTokens: null,
};

export default function App() {
  const [report, setReport] = useState<RunReport | null>(null);
  const [backlog, setBacklog] = useState<BacklogScenario[]>([]);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [status, setStatus] = useState<RunnerStatus | null>(null);
  const [frame, setFrame] = useState<LiveFrame | null>(null);
  const [specs, setSpecs] = useState<SpecFileInfo[]>([]);
  const [selectedSpec, setSelectedSpec] = useState("");
  const [selected, setSelected] = useState<ScenarioRun | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [llmStream, setLlmStream] = useState<LlmStreamState>(IDLE_STREAM);

  // Draggable dashboard layout, persisted across reloads.
  const [layout, setLayout] = usePersistedState<string[]>("po.layout.v3", [...DEFAULT_LAYOUT]);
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
  const phasePill = {
    idle: { tone: "neutral" as const, label: "Idle" },
    planning: { tone: "sky" as const, label: "Planning" },
    running: { tone: "emerald" as const, label: "Running UAT" },
  }[phase];

  const panels: Record<string, React.ReactNode> = {
    preview: (
      <LiveBrowserPreview
        frame={frame}
        phase={phase}
        headed={status?.headed ?? false}
        appBaseUrl={status?.appBaseUrl ?? "http://localhost:3000"}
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
  };

  return (
    <div className="min-h-screen">
      {/* ------------------------------------------------------------ */}
      {/* Header                                                       */}
      {/* ------------------------------------------------------------ */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/80 backdrop-blur">
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl border border-indigo-500/40 bg-indigo-500/15">
              <Activity className="h-5 w-5 text-indigo-400" />
            </span>
            <div>
              <h1 className="flex items-center gap-2 text-lg font-semibold leading-tight text-slate-100">
                PO Agent — Sprint QA Board
              </h1>
              <p className="text-xs text-slate-400">
                Run {report?.runId ?? "—"} · started{" "}
                {report?.startedAt ? new Date(report.startedAt).toLocaleTimeString() : "—"}
              </p>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Stat
              icon={<Cpu className="h-3.5 w-3.5 text-sky-300" />}
              label="Model"
              value={report?.model ?? status?.model ?? "—"}
              tone="sky"
              className="max-w-[220px]"
            />
            <Stat
              icon={<CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />}
              label="Pass rate"
              value={`${passRate}%`}
              tone="emerald"
            />
            <Stat
              icon={<Clock className="h-3.5 w-3.5 text-violet-300" />}
              label="Spec compat (avg)"
              value={`${avgScore}`}
              tone="violet"
            />
            <Stat
              icon={<ShieldAlert className="h-3.5 w-3.5 text-red-300" />}
              label="Critical blockers"
              value={`${criticals}`}
              tone={criticals > 0 ? "red" : "neutral"}
            />
            <Badge tone={phasePill.tone} className="gap-1.5 px-2.5 py-1 text-[11px]">
              <StatusDot active={phase !== "idle"} />
              {phasePill.label}
            </Badge>
          </div>
        </div>
      </header>

      <RunControls
        status={status}
        specs={specs}
        selectedSpec={selectedSpec}
        onSelectSpec={handleSelectSpec}
        onRefreshSpecs={refreshSpecs}
      />

      {/* ------------------------------------------------------------ */}
      {/* Draggable panel grid                                         */}
      {/* ------------------------------------------------------------ */}
      <main className="w-full px-4 py-5 sm:px-6">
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

        <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-600">
          <ListTodo className="h-3 w-3" />
          Drag panel grips to rearrange — layout is saved locally.
          <PlayCircle className="ml-2 h-3 w-3" />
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
