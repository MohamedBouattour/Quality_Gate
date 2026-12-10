import { useEffect, useMemo, useState } from "react";
import {
  Bug,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Clapperboard,
  Copy,
  KanbanSquare,
  Maximize2,
  Minimize2,
  Search,
  ShieldAlert,
  Ticket as TicketIcon,
  User,
  X,
  XCircle,
} from "lucide-react";
import {
  updateTicketStatus,
  type BacklogScenario,
  type ScenarioRun,
  type ScenarioStatus,
  type Severity,
  type Ticket,
  type TicketStatus,
} from "../api";
import {
  Alert,
  Badge,
  DragHandle,
  DROP_TARGET_RING,
  EmptyState,
  IconButton,
  ProgressBar,
  Select,
  cx,
  useDragReorder,
  usePersistedState,
  type BadgeTone,
  type DragReorderApi,
} from "../ds";
import { formatTicketMarkdown, TICKET_STATUS_META, TICKET_TYPE_TONE } from "../ticketUtils";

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

function cardAccentBorder(run: ScenarioRun): string {
  if (run.status === "PASSED") return "border-l-emerald-500/70";
  if (run.status === "FAILED") {
    return run.severity === "CRITICAL" ? "border-l-red-500" : "border-l-orange-500/80";
  }
  return "border-l-amber-500/80";
}

/* ------------------------------------------------------------------ */
/* Shared ticket action controls                                       */
/* ------------------------------------------------------------------ */

function TicketControlsRow({
  ticket,
  busyId,
  copiedId,
  onMove,
  onCopy,
}: {
  ticket: Ticket;
  busyId: string | null;
  copiedId: string | null;
  onMove: (ticket: Ticket, nextStatus: TicketStatus) => void;
  onCopy: (ticket: Ticket) => void;
}) {
  const isBusy = busyId === ticket.id;
  const isCopied = copiedId === ticket.id;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {ticket.status !== "IN_PROGRESS" && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onMove(ticket, "IN_PROGRESS")}
          className="rounded border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-200 transition hover:bg-sky-500/20 disabled:opacity-40"
        >
          {ticket.status === "DONE" ? "Reopen" : "Start"}
        </button>
      )}
      {ticket.status !== "DONE" && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onMove(ticket, "DONE")}
          className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-40"
        >
          Done
        </button>
      )}
      {ticket.status === "IN_PROGRESS" && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onMove(ticket, "TODO")}
          className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
        >
          To Do
        </button>
      )}
      <button
        type="button"
        onClick={() => onCopy(ticket)}
        className="ml-auto inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 transition hover:bg-slate-800"
      >
        {isCopied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
        {isCopied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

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
        <span className="font-mono">
          {done}/{results.length || 0}
        </span>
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
  linkedTickets,
  onSelect,
  running,
  busyId,
  copiedId,
  onMoveTicket,
  onCopyTicket,
}: {
  run: ScenarioRun;
  linkedTickets: Ticket[];
  onSelect: () => void;
  running?: boolean;
  busyId: string | null;
  copiedId: string | null;
  onMoveTicket: (ticket: Ticket, nextStatus: TicketStatus) => void;
  onCopyTicket: (ticket: Ticket) => void;
}) {
  const status = STATUS_META[run.status];

  return (
    <article
      className={cx(
        "overflow-hidden rounded-lg border border-slate-800 border-l-2 bg-slate-900/90 transition",
        cardAccentBorder(run),
        "hover:border-indigo-500/60 hover:shadow-md hover:shadow-indigo-950/30"
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        className="block w-full p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400/80"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-mono text-[10px] text-slate-400">{run.scenarioId}</span>
            {run.epic && (
              <span className="truncate rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-400">
                {run.epic}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {run.specCompatibilityScore > 0 && (
              <Badge tone={run.specCompatibilityScore >= 80 ? "emerald" : run.specCompatibilityScore >= 50 ? "amber" : "red"}>
                {run.specCompatibilityScore}%
              </Badge>
            )}
            {run.artifacts?.videoFile && run.status !== "PASSED" && (
              <Badge tone="red">
                <Clapperboard className="h-3 w-3" /> video
              </Badge>
            )}
          </div>
        </div>

        <p className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug text-slate-100">
          {run.title}
        </p>

        {run.summary && (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">{run.summary}</p>
        )}

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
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

        <div className="mt-2.5">
          <AcBar run={run} />
        </div>
      </button>

      {linkedTickets.length > 0 && (
        <div className="space-y-2 border-t border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5">
          {linkedTickets.map((t) => {
            const stMeta = TICKET_STATUS_META[t.status];
            return (
              <div key={t.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] text-slate-400">{t.id}</span>
                  <Badge tone={TICKET_TYPE_TONE[t.type]}>{t.type}</Badge>
                  <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
                  {linkedTickets.length > 1 && (
                    <span className="min-w-0 flex-1 truncate text-[11px] text-slate-300">
                      {t.title}
                    </span>
                  )}
                </div>
                <TicketControlsRow
                  ticket={t}
                  busyId={busyId}
                  copiedId={copiedId}
                  onMove={onMoveTicket}
                  onCopy={onCopyTicket}
                />
              </div>
            );
          })}
        </div>
      )}
    </article>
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
        "rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-3.5 transition hover:border-slate-700",
        running && "border-solid border-sky-500/60 bg-sky-950/15 ring-1 ring-sky-500/30"
      )}
    >
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[10px] text-slate-400">{scenario.scenarioId}</span>
        {scenario.epic && (
          <span className="truncate rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-400">
            {scenario.epic}
          </span>
        )}
      </div>
      <p className="mt-1.5 text-sm font-medium leading-snug text-slate-200">{scenario.title}</p>
      <div className="mt-2.5 flex items-center gap-2">
        <Badge tone="neutral">
          <User className="h-3 w-3" /> {scenario.persona}
        </Badge>
        {running && <RunningPill />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Board — columns are drag-reorderable (persisted)                    */
/* ------------------------------------------------------------------ */

type ColumnId = "queued" | "failed" | "blocked" | "accepted";
type QuickFilter = "all" | "critical_major" | "open_tickets";

const COLUMN_IDS: ColumnId[] = ["queued", "failed", "blocked", "accepted"];

const COLUMN_META: Record<
  ColumnId,
  { title: string; accent: string; iconColor: string; icon: React.ReactNode }
> = {
  queued: {
    title: "In Testing / Queued",
    accent: "border-t-sky-500",
    iconColor: "text-sky-400",
    icon: <CircleDot className="h-3.5 w-3.5" />,
  },
  failed: {
    title: "Failed — Needs Dev Fix",
    accent: "border-t-red-500",
    iconColor: "text-red-400",
    icon: <XCircle className="h-3.5 w-3.5" />,
  },
  blocked: {
    title: "Blocked / Spec Ambiguous",
    accent: "border-t-amber-500",
    iconColor: "text-amber-400",
    icon: <ShieldAlert className="h-3.5 w-3.5" />,
  },
  accepted: {
    title: "PO Accepted",
    accent: "border-t-emerald-500",
    iconColor: "text-emerald-400",
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
  },
};

function Column({
  id,
  count,
  unfilteredCount,
  hasActiveFilter,
  onResetFilters,
  accent,
  iconColor,
  icon,
  title,
  handleProps,
  dnd,
  isFullscreen,
  children,
}: {
  id: ColumnId;
  count: number;
  unfilteredCount: number;
  hasActiveFilter: boolean;
  onResetFilters: () => void;
  accent: string;
  iconColor: string;
  icon: React.ReactNode;
  title: string;
  handleProps: DragReorderApi["handleProps"];
  dnd: DragReorderApi;
  isFullscreen: boolean;
  children: React.ReactNode;
}) {
  const items = Array.isArray(children) ? children : [children];
  const isEmpty = items.length === 0 || (items.length === 1 && items[0] == null);

  return (
    <section
      {...dnd.itemProps(id)}
      className={cx(
        "flex min-h-36 flex-col rounded-xl border border-slate-800/90 border-t-4 bg-slate-900/40 p-3 shadow-lg shadow-slate-950/20",
        isFullscreen && "min-h-0",
        accent,
        dnd.isDragging(id) && "opacity-40",
        dnd.isOver(id) && DROP_TARGET_RING
      )}
    >
      <header className="mb-3 flex shrink-0 items-center gap-1.5 px-1">
        <DragHandle handleProps={handleProps(id)} label={`Move "${title}" column`} />
        <span className={iconColor}>{icon}</span>
        <h2 className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wider text-slate-300">
          {title}
        </h2>
        <Badge tone="plain">{count}</Badge>
      </header>
      <div
        className={cx(
          "flex flex-1 flex-col gap-3 pr-1",
          isFullscreen ? "min-h-0 overflow-y-auto" : "max-h-[68vh] overflow-y-auto"
        )}
      >
        {children}
        {isEmpty &&
          (hasActiveFilter && unfilteredCount > 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
              <p className="text-xs font-medium text-slate-400">No matching scenarios</p>
              <button
                type="button"
                onClick={onResetFilters}
                className="rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <EmptyState
              icon={<KanbanSquare className="h-5 w-5" />}
              title="Nothing here yet"
              hint="Scenarios appear as the agent works through the backlog."
            />
          ))}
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
  tickets = [],
  onTicketsChange,
  drawerOpen = false,
}: {
  scenarios: ScenarioRun[];
  backlog: BacklogScenario[];
  runningIds: Set<string>;
  onSelect: (s: ScenarioRun) => void;
  handleProps?: DragReorderApi["handleProps"];
  tickets?: Ticket[];
  onTicketsChange?: (next: Ticket[]) => void;
  drawerOpen?: boolean;
}) {
  // Column order is user-draggable and persisted.
  const [order, setOrder] = usePersistedState<ColumnId[]>("po.board.columns.v1", COLUMN_IDS);
  const dnd = useDragReorder(order, setOrder);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [epicFilter, setEpicFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [showLegacyTickets, setShowLegacyTickets] = useState(false);

  // Lock body scroll and listen for Escape while in full-screen focus mode.
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !drawerOpen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isFullscreen, drawerOpen]);

  const ticketsByScenario = useMemo(() => {
    const map = new Map<string, Ticket[]>();
    for (const t of tickets) {
      const list = map.get(t.scenarioId);
      if (list) list.push(t);
      else map.set(t.scenarioId, [t]);
    }
    return map;
  }, [tickets]);

  const done = useMemo(() => new Set(scenarios.map((s) => s.scenarioId)), [scenarios]);
  const allQueued = useMemo(
    () => backlog.filter((b) => !done.has(b.scenarioId)),
    [backlog, done]
  );

  const epics = useMemo(() => {
    const set = new Set<string>();
    for (const s of scenarios) if (s.epic) set.add(s.epic);
    for (const q of allQueued) if (q.epic) set.add(q.epic);
    return Array.from(set).sort();
  }, [scenarios, allQueued]);

  const openTicketCount = useMemo(
    () => tickets.filter((t) => t.status !== "DONE").length,
    [tickets]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasActiveFilter =
    normalizedQuery.length > 0 || quickFilter !== "all" || epicFilter !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setQuickFilter("all");
    setEpicFilter("all");
  };

  const matchesScenario = (s: ScenarioRun) => {
    if (epicFilter !== "all" && s.epic !== epicFilter) return false;
    const linked = ticketsByScenario.get(s.scenarioId) ?? [];
    if (quickFilter === "critical_major" && s.severity !== "CRITICAL" && s.severity !== "MAJOR") {
      return false;
    }
    if (quickFilter === "open_tickets" && !linked.some((t) => t.status !== "DONE")) {
      return false;
    }
    if (!normalizedQuery) return true;
    const haystack = [
      s.scenarioId,
      s.title,
      s.epic,
      s.personaUsed,
      s.summary,
      ...linked.flatMap((t) => [t.id, t.title]),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  };

  const matchesQueued = (q: BacklogScenario) => {
    if (epicFilter !== "all" && q.epic !== epicFilter) return false;
    if (quickFilter === "critical_major" || quickFilter === "open_tickets") return false;
    if (!normalizedQuery) return true;
    const haystack = [q.scenarioId, q.title, q.epic, q.persona].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(normalizedQuery);
  };

  const allFailed = scenarios
    .filter((s) => s.status === "FAILED")
    .sort((a, b) => sevRank(b.severity) - sevRank(a.severity));
  const allBlocked = scenarios.filter(
    (s) => s.status === "BLOCKED" || s.status === "NEEDS_CLARIFICATION"
  );
  const allAccepted = scenarios.filter((s) => s.status === "PASSED");

  const queued = allQueued.filter(matchesQueued);
  const failed = allFailed.filter(matchesScenario);
  const blocked = allBlocked.filter(matchesScenario);
  const accepted = allAccepted.filter(matchesScenario);

  const scenarioIds = useMemo(() => new Set(scenarios.map((s) => s.scenarioId)), [scenarios]);
  const unlinkedTickets = useMemo(
    () => tickets.filter((t) => !scenarioIds.has(t.scenarioId)),
    [tickets, scenarioIds]
  );

  async function handleMoveTicket(ticket: Ticket, nextStatus: TicketStatus) {
    setBusyId(ticket.id);
    setTicketError(null);
    try {
      const updated = await updateTicketStatus(ticket.id, nextStatus);
      onTicketsChange?.(tickets.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCopyTicket(ticket: Ticket) {
    await navigator.clipboard?.writeText(formatTicketMarkdown(ticket));
    setCopiedId(ticket.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === ticket.id ? null : prev)), 1500);
  }

  const bodies: Record<ColumnId, React.ReactNode> = {
    queued: queued.map((q) => (
      <QueuedCard key={q.scenarioId} scenario={q} running={runningIds.has(q.scenarioId)} />
    )),
    failed: failed.map((s) => (
      <ScenarioCard
        key={s.scenarioId}
        run={s}
        linkedTickets={ticketsByScenario.get(s.scenarioId) ?? []}
        running={runningIds.has(s.scenarioId)}
        onSelect={() => onSelect(s)}
        busyId={busyId}
        copiedId={copiedId}
        onMoveTicket={handleMoveTicket}
        onCopyTicket={handleCopyTicket}
      />
    )),
    blocked: blocked.map((s) => (
      <ScenarioCard
        key={s.scenarioId}
        run={s}
        linkedTickets={ticketsByScenario.get(s.scenarioId) ?? []}
        running={runningIds.has(s.scenarioId)}
        onSelect={() => onSelect(s)}
        busyId={busyId}
        copiedId={copiedId}
        onMoveTicket={handleMoveTicket}
        onCopyTicket={handleCopyTicket}
      />
    )),
    accepted: accepted.map((s) => (
      <ScenarioCard
        key={s.scenarioId}
        run={s}
        linkedTickets={ticketsByScenario.get(s.scenarioId) ?? []}
        running={runningIds.has(s.scenarioId)}
        onSelect={() => onSelect(s)}
        busyId={busyId}
        copiedId={copiedId}
        onMoveTicket={handleMoveTicket}
        onCopyTicket={handleCopyTicket}
      />
    )),
  };

  const counts: Record<ColumnId, number> = {
    queued: queued.length,
    failed: failed.length,
    blocked: blocked.length,
    accepted: accepted.length,
  };

  const unfilteredCounts: Record<ColumnId, number> = {
    queued: allQueued.length,
    failed: allFailed.length,
    blocked: allBlocked.length,
    accepted: allAccepted.length,
  };

  const quickTabs: Array<{ id: QuickFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "critical_major", label: "Critical / Major" },
    ...(tickets.length > 0 ? [{ id: "open_tickets" as const, label: "Open Tickets" }] : []),
  ];

  return (
    <section
      className={cx(
        isFullscreen
          ? "fixed inset-0 z-40 flex flex-col bg-slate-950/95 p-4 backdrop-blur-md sm:p-6"
          : "w-full rounded-xl border border-slate-800/90 bg-slate-900/25 p-4 shadow-xl shadow-slate-950/30"
      )}
    >
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {handleProps && !isFullscreen && (
            <DragHandle handleProps={handleProps("board")} label="Move QA board panel" />
          )}
          <KanbanSquare className="h-4 w-4 text-indigo-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Sprint QA Board
          </h2>
          <Badge tone="plain">{scenarios.length + allQueued.length} scenarios</Badge>
          {openTicketCount > 0 && (
            <Badge tone="red">
              <TicketIcon className="h-3 w-3" /> {openTicketCount} open ticket
              {openTicketCount === 1 ? "" : "s"}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[190px] sm:w-60">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search scenarios, epics, tickets…"
              aria-label="Filter scenarios"
              className="w-full rounded-lg border border-slate-700/80 bg-slate-950/70 py-1.5 pl-8 pr-7 text-xs text-slate-200 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500/60"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear scenario filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-0.5">
            {quickTabs.map((tab) => {
              const active = quickFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQuickFilter(tab.id)}
                  className={cx(
                    "rounded-md px-2.5 py-1 text-[11px] font-medium transition",
                    active
                      ? "bg-indigo-500/20 text-indigo-200 ring-1 ring-inset ring-indigo-500/40"
                      : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {epics.length > 1 && (
            <Select
              aria-label="Filter by epic"
              value={epicFilter}
              onChange={(e) => setEpicFilter(e.target.value)}
              className="max-w-[180px] py-1.5"
            >
              <option value="all">All epics ({epics.length})</option>
              {epics.map((ep) => (
                <option key={ep} value={ep}>
                  {ep}
                </option>
              ))}
            </Select>
          )}

          <IconButton
            label={isFullscreen ? "Exit full screen" : "Expand board to full screen"}
            onClick={() => setIsFullscreen((v) => !v)}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </IconButton>
        </div>
      </header>

      {ticketError && (
        <Alert tone="error" className="mb-3">
          {ticketError}
        </Alert>
      )}

      <div className={cx(isFullscreen && "min-h-0 flex-1 overflow-y-auto md:overflow-hidden")}>
        <div
          className={cx(
            "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4",
            isFullscreen && "h-full"
          )}
        >
          {order.map((id) => {
            const meta = COLUMN_META[id];
            return (
              <Column
                key={id}
                id={id}
                count={counts[id]}
                unfilteredCount={unfilteredCounts[id]}
                hasActiveFilter={hasActiveFilter}
                onResetFilters={resetFilters}
                accent={meta.accent}
                iconColor={meta.iconColor}
                icon={meta.icon}
                title={meta.title}
                handleProps={dnd.handleProps}
                dnd={dnd}
                isFullscreen={isFullscreen}
              >
                {bodies[id]}
              </Column>
            );
          })}
        </div>
      </div>

      {unlinkedTickets.length > 0 && (
        <div className="mt-4 shrink-0 rounded-lg border border-slate-800 bg-slate-950/50">
          <button
            type="button"
            onClick={() => setShowLegacyTickets((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-900/60"
          >
            <span className="flex items-center gap-2">
              <TicketIcon className="h-3.5 w-3.5 text-slate-400" />
              Previous run tickets ({unlinkedTickets.length})
            </span>
            <ChevronDown
              className={cx("h-3.5 w-3.5 text-slate-500 transition", showLegacyTickets && "rotate-180")}
            />
          </button>
          {showLegacyTickets && (
            <div className="grid grid-cols-1 gap-2 border-t border-slate-800 p-3 md:grid-cols-2 xl:grid-cols-3">
              {unlinkedTickets.map((t) => {
                const stMeta = TICKET_STATUS_META[t.status];
                return (
                  <div
                    key={t.id}
                    className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] text-slate-400">{t.id}</span>
                      <Badge tone={TICKET_TYPE_TONE[t.type]}>{t.type}</Badge>
                      <Badge tone={SEVERITY_TONE[t.severity]}>{t.severity}</Badge>
                      <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
                    </div>
                    <p className="font-medium text-slate-100">{t.title}</p>
                    <TicketControlsRow
                      ticket={t}
                      busyId={busyId}
                      copiedId={copiedId}
                      onMove={handleMoveTicket}
                      onCopy={handleCopyTicket}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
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
