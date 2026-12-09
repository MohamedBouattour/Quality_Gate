import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Clock,
  Cpu,
  ShieldAlert,
} from "lucide-react";
import Board from "./components/Board";
import ScenarioDrawer from "./components/ScenarioDrawer";
import LiveFeed from "./components/LiveFeed";
import RequestPanel from "./components/RequestPanel";
import LiveBrowserPreview from "./components/LiveBrowserPreview";
import RunControls from "./components/RunControls";
import {
  fetchBacklog,
  fetchLatestFrame,
  fetchReport,
  fetchSpecs,
  fetchStatus,
  selectSpec,
  subscribeEvents,
  type BacklogScenario,
  type LiveEvent,
  type LiveFrame,
  type RunReport,
  type RunnerStatus,
  type ScenarioRun,
  type SpecFileInfo,
} from "./api";

export default function App() {
  const [report, setReport] = useState<RunReport | null>(null);
  const [backlog, setBacklog] = useState<BacklogScenario[]>([]);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [status, setStatus] = useState<RunnerStatus | null>(null);
  const [frame, setFrame] = useState<LiveFrame | null>(null);
  const [specs, setSpecs] = useState<SpecFileInfo[]>([]);
  const [selectedSpec, setSelectedSpec] = useState("");
  const [selected, setSelected] = useState<ScenarioRun | null>(null);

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

  return (
    <div className="min-h-screen bg-slate-950">
      <header className="border-b border-slate-800 bg-slate-900/60 px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold">
              <Activity className="h-5 w-5 text-indigo-400" />
              PO Agent — Sprint QA Board
            </h1>
            <p className="text-xs text-slate-400">
              Run {report?.runId ?? "—"} · started {report?.startedAt ? new Date(report.startedAt).toLocaleTimeString() : "—"}
            </p>
          </div>
          <Stat icon={<Cpu className="h-4 w-4 text-sky-400" />} label="Model" value={report?.model ?? status?.model ?? "—"} />
          <Stat icon={<CheckCircle2 className="h-4 w-4 text-emerald-400" />} label="Pass rate" value={`${passRate}%`} />
          <Stat icon={<Clock className="h-4 w-4 text-violet-400" />} label="Spec compat (avg)" value={`${avgScore}`} />
          <Stat
            icon={<ShieldAlert className="h-4 w-4 text-red-400" />}
            label="Critical blockers"
            value={`${criticals}`}
            danger={criticals > 0}
          />
        </div>
      </header>

      <RunControls
        status={status}
        specs={specs}
        selectedSpec={selectedSpec}
        onSelectSpec={handleSelectSpec}
        onRefreshSpecs={refreshSpecs}
      />

      <main className="mx-auto max-w-7xl px-6 py-6">
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <LiveBrowserPreview
              frame={frame}
              phase={status?.phase ?? "idle"}
              headed={status?.headed ?? false}
              appBaseUrl={status?.appBaseUrl ?? "http://localhost:3000"}
            />
            <Board
              scenarios={scenarios}
              backlog={backlog}
              runningIds={running}
              onSelect={setSelected}
            />
          </div>
          <div className="space-y-6">
            <RequestPanel specs={specs} onRefreshSpecs={refreshSpecs} />
            <LiveFeed events={events} />
          </div>
        </div>
      </main>

      <ScenarioDrawer
        scenario={selected}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      {icon}
      <div>
        <p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
        <p className={`text-sm font-semibold ${danger ? "text-red-400" : "text-slate-100"}`}>{value}</p>
      </div>
    </div>
  );
}

export { AlertOctagon };
