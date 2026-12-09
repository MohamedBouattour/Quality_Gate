import {
  Bug,
  CheckCircle2,
  CircleDot,
  Clapperboard,
  KanbanSquare,
  ShieldAlert,
  User,
  XCircle,
} from "lucide-react";
import type { BacklogScenario, ScenarioRun, Severity, ScenarioStatus } from "../api";
import {
  Badge,
  DragHandle,
  DROP_TARGET_RING,
  EmptyState,
  ProgressBar,
  cx,
  useDragReorder,
  usePersistedState,
  type BadgeTone,
  type DragReorderApi,
} from "../ds";

/* ------------------------------------------------------------------ */
/* Mapping tables (severity / status → tone + icon)                    */
/* ------------------------------------------------------------------ */

const SEVERITY_TONE: Record<Severity, BadgeTone> = {
  CRITICAL: "red",
  MAJOR: "orange",
  MINOR: "amber",
  NONE: "neutral",
};

const STATUS_META: Record<ScenarioStatus, { tone: BadgeTone; icon: React.ReactNode }> = {
  PASSED: { tone: "emerald", icon: <CheckCircle2 className="h-3 w-3" /> },
  FAILED: { tone: "red", icon: <XCircle className="h-3 w-3" /> },
  BLOCKED: { tone: "amber", icon: <ShieldAlert className="h-3 w-3" /> },
  NEEDS_CLARIFICATION: { tone: "amber", icon: <ShieldAlert className="h-3 w-3" /> },
};

/* ------------------------------------------------------------------ */
/* Cards                                                               */
/* ------------------------------------------------------------------ */

function AcBar({ run }: { run: ScenarioRun }) {
  const results = run.acceptanceCriteriaResults;
  const total = results.length || 1;
  const done = results.filter((a) => a.passed).length;
  const pct = (done / total) * 100;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[10px] text-slate-400">
        <span>AC progress</span>
        <span className="font-mono">{done}/{results.length || 0}</span>
      </div>
      <ProgressBar
        value={pct}
        tone={pct === 100 && results.length > 0 ? "emerald" : pct > 50 ? "indigo" : "amber"}
        height="h-1.5"
      />
    </div>
  );
}

function RunningPill() {
  return (
    <span className="flex items-center gap-1 text-[10px] text-sky-300">
      <CircleDot className="h-3 w-3 animate-pulse" /> running
    </span>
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
  const status = STATUS_META[run.status];
  return (
    <button
      onClick={onSelect}
      className={cx(
        "w-full rounded-lg border border-slate-800 bg-slate-900 p-3 text-left transition",
        "hover:-translate-y-px hover:border-indigo-500/60 hover:bg-slate-900/80 hover:shadow-md hover:shadow-indigo-950/30",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/80"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="truncate font-mono text-[10px] text-slate-500">{run.scenarioId}</span>
        {run.artifacts?.videoFile && run.status !== "PASSED" && (
          <Badge tone="red">
            <Clapperboard className="h-3 w-3" /> video
          </Badge>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-sm font-medium leading-snug text-slate-100">{run.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge tone="brand">
          <User className="h-3 w-3" /> {run.personaUsed}
        </Badge>
        <Badge tone={SEVERITY_TONE[run.severity]}>{run.severity}</Badge>
        <Badge tone={status.tone}>
          {status.icon} {run.status}
        </Badge>
        {run.defects.length > 0 && (
          <span className="flex items-center gap-1 text-[10px] text-red-400">
            <Bug className="h-3 w-3" /> {run.defects.length}
          </span>
        )}
        {running && <RunningPill />}
      </div>
      <div className="mt-2">
        <AcBar run={run} />
      </div>
    </button>
  );
}

function QueuedCard({
  scenario,
  running,
}: {
  scenario: BacklogScenario;
  running: boolean;
}) {
  return (
    <div
      className={cx(
        "rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-3 transition hover:border-slate-700",
        running && "border-sky-500/40"
      )}
    >
      <span className="font-mono text-[10px] text-slate-500">{scenario.scenarioId}</span>
      <p className="mt-1 text-sm leading-snug text-slate-300">{scenario.title}</p>
      <div className="mt-2 flex items-center gap-2">
        <Badge tone="neutral">{scenario.persona}</Badge>
        {running && <RunningPill />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Board — columns are drag-reorderable (persisted)                    */
/* ------------------------------------------------------------------ */

type ColumnId = "queued" | "failed" | "blocked" | "accepted";

const COLUMN_IDS: ColumnId[] = ["queued", "failed", "blocked", "accepted"];

const COLUMN_META: Record<ColumnId, { title: string; accent: string; icon: React.ReactNode }> = {
  queued: { title: "In Testing / Queued", accent: "border-t-sky-500", icon: <CircleDot className="h-3.5 w-3.5" /> },
  failed: { title: "Failed — Needs Dev Fix", accent: "border-t-red-500", icon: <XCircle className="h-3.5 w-3.5" /> },
  blocked: { title: "Blocked / Spec Ambiguous", accent: "border-t-amber-500", icon: <ShieldAlert className="h-3.5 w-3.5" /> },
  accepted: { title: "PO Accepted", accent: "border-t-emerald-500", icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
};

function Column({
  id,
  count,
  accent,
  icon,
  title,
  handleProps,
  dnd,
  children,
}: {
  id: ColumnId;
  count: number;
  accent: string;
  icon: React.ReactNode;
  title: string;
  handleProps: DragReorderApi["handleProps"];
  dnd: DragReorderApi;
  children: React.ReactNode;
}) {
  const items = Array.isArray(children) ? children : [children];
  const isEmpty = items.length === 0 || (items.length === 1 && items[0] == null);

  return (
    <section
      {...dnd.itemProps(id)}
      className={cx(
        "flex min-h-32 flex-col rounded-xl border border-slate-800 border-t-4 bg-slate-900/30 p-3 shadow-lg shadow-slate-950/20",
        accent,
        dnd.isDragging(id) && "opacity-40",
        dnd.isOver(id) && DROP_TARGET_RING
      )}
    >
      <header className="mb-3 flex items-center gap-1.5 px-1">
        <DragHandle handleProps={handleProps(id)} label={`Move "${title}" column`} />
        <span className="text-slate-500">{icon}</span>
        <h2 className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wider text-slate-400">
          {title}
        </h2>
        <Badge tone="plain">{count}</Badge>
      </header>
      <div className="flex flex-1 flex-col gap-3">
        {children}
        {isEmpty && (
          <EmptyState
            icon={<KanbanSquare className="h-5 w-5" />}
            title="Nothing here yet"
            hint="Scenarios appear as the agent works through the backlog."
          />
        )}
      </div>
    </section>
  );
}

export default function Board({
  scenarios,
  backlog,
  runningIds,
  onSelect,
  handleProps,
}: {
  scenarios: ScenarioRun[];
  backlog: BacklogScenario[];
  runningIds: Set<string>;
  onSelect: (s: ScenarioRun) => void;
  handleProps?: DragReorderApi["handleProps"];
}) {
  // Column order is user-draggable and persisted.
  const [order, setOrder] = usePersistedState<ColumnId[]>("po.board.columns.v1", COLUMN_IDS);
  const dnd = useDragReorder(order, setOrder);

  const done = new Set(scenarios.map((s) => s.scenarioId));
  const queued = backlog.filter((b) => !done.has(b.scenarioId));

  const failed = scenarios
    .filter((s) => s.status === "FAILED")
    .sort((a, b) => sevRank(b.severity) - sevRank(a.severity));
  const blocked = scenarios.filter(
    (s) => s.status === "BLOCKED" || s.status === "NEEDS_CLARIFICATION"
  );
  const accepted = scenarios.filter((s) => s.status === "PASSED");

  const bodies: Record<ColumnId, React.ReactNode> = {
    queued: queued.map((q) => (
      <QueuedCard key={q.scenarioId} scenario={q} running={runningIds.has(q.scenarioId)} />
    )),
    failed: failed.map((s) => <ScenarioCard key={s.scenarioId} run={s} onSelect={() => onSelect(s)} />),
    blocked: blocked.map((s) => <ScenarioCard key={s.scenarioId} run={s} onSelect={() => onSelect(s)} />),
    accepted: accepted.map((s) => <ScenarioCard key={s.scenarioId} run={s} onSelect={() => onSelect(s)} />),
  };

  const counts: Record<ColumnId, number> = {
    queued: queued.length,
    failed: failed.length,
    blocked: blocked.length,
    accepted: accepted.length,
  };

  return (
    <section className="mt-6">
      <header className="mb-3 flex items-center gap-2 px-1">
        {handleProps && (
          <DragHandle handleProps={handleProps("board")} label="Move QA board panel" />
        )}
        <KanbanSquare className="h-4 w-4 text-indigo-400" />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Sprint QA Board
        </h2>
        <Badge tone="plain">{scenarios.length + queued.length} scenarios</Badge>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {order.map((id) => {
          const meta = COLUMN_META[id];
          return (
            <Column
              key={id}
              id={id}
              count={counts[id]}
              accent={meta.accent}
              icon={meta.icon}
              title={meta.title}
              handleProps={dnd.handleProps}
              dnd={dnd}
            >
              {bodies[id]}
            </Column>
          );
        })}
      </div>
    </section>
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

