import { Bug, Camera, CircleDot, Clapperboard, User } from "lucide-react";
import type { BacklogScenario, ScenarioRun, Severity, ScenarioStatus } from "../api";

const SEVERITY_STYLES: Record<Severity, string> = {
  CRITICAL: "bg-red-500/15 text-red-300 border-red-500/40",
  MAJOR: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  MINOR: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  NONE: "bg-slate-700/40 text-slate-400 border-slate-600/40",
};

function AcBar({ run }: { run: ScenarioRun }) {
  const total = run.acceptanceCriteriaResults.length || 1;
  const done = run.acceptanceCriteriaResults.filter((a) => a.passed).length;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[10px] text-slate-400">
        <span>AC progress</span>
        <span>
          {done}/{total}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all"
          style={{ width: `${(done / total) * 100}%` }}
        />
      </div>
    </div>
  );
}

function ScenarioCard({
  run,
  onSelect,
  running,
}: {
  run: ScenarioRun;
  onSelect: () => void;
  running?: boolean;
}) {
  return (
    <button
      onClick={onSelect}
      className="w-full rounded-lg border border-slate-800 bg-slate-900 p-3 text-left transition hover:border-indigo-500/60 hover:bg-slate-900/80"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[10px] font-mono text-slate-500">{run.scenarioId}</span>
        {run.artifacts?.videoFile && run.status !== "PASSED" && (
          <span className="flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] text-red-300">
            <Clapperboard className="h-3 w-3" /> video
          </span>
        )}
      </div>
      <p className="mt-1 text-sm font-medium leading-snug text-slate-100">{run.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="flex items-center gap-1 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-300">
          <User className="h-3 w-3" /> {run.personaUsed}
        </span>
        <span className={`rounded border px-1.5 py-0.5 text-[10px] ${SEVERITY_STYLES[run.severity]}`}>
          {run.severity}
        </span>
        {run.defects.length > 0 && (
          <span className="flex items-center gap-1 text-[10px] text-red-400">
            <Bug className="h-3 w-3" /> {run.defects.length}
          </span>
        )}
        {running && (
          <span className="flex items-center gap-1 text-[10px] text-sky-300">
            <CircleDot className="h-3 w-3 animate-pulse" /> running
          </span>
        )}
      </div>
      <div className="mt-2">
        <AcBar run={run} />
      </div>
    </button>
  );
}

function QueuedCard({ scenario, running }: { scenario: BacklogScenario; running: boolean }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3">
      <span className="text-[10px] font-mono text-slate-500">{scenario.scenarioId}</span>
      <p className="mt-1 text-sm text-slate-300">{scenario.title}</p>
      <div className="mt-2 flex items-center gap-2">
        <span className="rounded bg-slate-700/40 px-1.5 py-0.5 text-[10px] text-slate-300">
          {scenario.persona}
        </span>
        {running && (
          <span className="flex items-center gap-1 text-[10px] text-sky-300">
            <CircleDot className="h-3 w-3 animate-pulse" /> running
          </span>
        )}
      </div>
    </div>
  );
}

export default function Board({
  scenarios,
  backlog,
  runningIds,
  onSelect,
}: {
  scenarios: ScenarioRun[];
  backlog: BacklogScenario[];
  runningIds: Set<string>;
  onSelect: (s: ScenarioRun) => void;
}) {
  const done = new Set(scenarios.map((s) => s.scenarioId));
  const queued = backlog.filter((b) => !done.has(b.scenarioId));

  const failed = scenarios
    .filter((s) => s.status === "FAILED")
    .sort(
      (a, b) =>
        sevRank(b.severity) - sevRank(a.severity)
    );
  const blocked = scenarios.filter(
    (s) => s.status === "BLOCKED" || s.status === "NEEDS_CLARIFICATION"
  );
  const accepted = scenarios.filter((s) => s.status === "PASSED");

  const columns: Array<{ title: string; accent: string; body: React.ReactNode }> = [
    {
      title: `In Testing / Queued (${queued.length})`,
      accent: "border-t-sky-500",
      body: queued.map((q) => <QueuedCard key={q.scenarioId} scenario={q} running={runningIds.has(q.scenarioId)} />),
    },
    {
      title: `Failed — Needs Dev Fix (${failed.length})`,
      accent: "border-t-red-500",
      body: failed.map((s) => (
        <ScenarioCard key={s.scenarioId} run={s} onSelect={() => onSelect(s)} />
      )),
    },
    {
      title: `Blocked / Spec Ambiguous (${blocked.length})`,
      accent: "border-t-amber-500",
      body: blocked.map((s) => (
        <ScenarioCard key={s.scenarioId} run={s} onSelect={() => onSelect(s)} />
      )),
    },
    {
      title: `PO Accepted (${accepted.length})`,
      accent: "border-t-emerald-500",
      body: accepted.map((s) => (
        <ScenarioCard key={s.scenarioId} run={s} onSelect={() => onSelect(s)} />
      )),
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      {columns.map((c) => (
        <section
          key={c.title}
          className={`rounded-xl border border-slate-800 border-t-4 ${c.accent} bg-slate-900/30 p-3`}
        >
          <h2 className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            {c.title}
          </h2>
          <div className="space-y-3">
            {c.body}
            {Array.isArray(c.body) && c.body.length === 0 && (
              <p className="px-1 py-4 text-xs text-slate-600">Empty</p>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function sevRank(sev: Severity | ScenarioStatus): number {
  switch (sev) {
    case "CRITICAL":
      return 4;
    case "MAJOR":
      return 3;
    case "MINOR":
      return 2;
    default:
      return 1;
  }
}
