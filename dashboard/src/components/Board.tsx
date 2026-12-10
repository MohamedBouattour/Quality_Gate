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
  Loader2,
  Maximize2,
  Minimize2,
  Search,
  ShieldAlert,
  Ticket as TicketIcon,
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
  MAJOR: "brand",
  MINOR: "neutral",
  NONE: "neutral",
};

const STATUS_META: Record<ScenarioStatus, { tone: BadgeTone; icon: React.ReactNode }> = {
  PASSED: { tone: "emerald", icon: <CheckCircle2 className="h-3 w-3" /> },
  FAILED: { tone: "red", icon: <XCircle className="h-3 w-3" /> },
  BLOCKED: { tone: "amber", icon: <ShieldAlert className="h-3 w-3" /> },
  NEEDS_CLARIFICATION: { tone: "amber", icon: <ShieldAlert className="h-3 w-3" /> },
};

/** Deterministic persona avatar tint (Stitch uses per-persona colored circles). */
const AVATAR_TONES = [
  "border-brand/40 bg-brand/20 text-brand",
  "border-magic/40 bg-magic/20 text-magic",
  "border-ok/40 bg-ok/20 text-ok",
  "border-info/40 bg-info/20 text-info",
] as const;

function personaAvatar(persona: string): React.ReactNode {
  const clean = persona.replace(/[_.\-\d]/g, " ").trim() || persona;
  const parts = clean.split(/[\s_]+/).filter(Boolean);
  const initials = ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase();
  let hash = 0;
  for (const ch of persona) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const tone = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
  return (
    <span
      title={persona}
      className={cx(
        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[9px] font-semibold",
        tone
      )}
    >
      {initials}
    </span>
  );
}

function idToneFor(run: ScenarioRun | null, status: ScenarioStatus): string {
  if (status === "PASSED") return "text-ok";
  if (status === "FAILED") return "text-bad";
  if (status === "NEEDS_CLARIFICATION" || status === "BLOCKED") return "text-magic";
  return "text-fg3";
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
          className="rounded-md border border-info/30 bg-info/10 px-2 py-0.5 text-[10px] font-medium text-info transition hover:bg-info/20 disabled:opacity-40"
        >
          {ticket.status === "DONE" ? "Reopen" : "Start"}
        </button>
      )}
      {ticket.status !== "DONE" && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onMove(ticket, "DONE")}
          className="rounded-md border border-ok/30 bg-ok/10 px-2 py-0.5 text-[10px] font-medium text-ok transition hover:bg-ok/20 disabled:opacity-40"
        >
          Done
        </button>
      )}
      {ticket.status === "IN_PROGRESS" && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onMove(ticket, "TODO")}
          className="rounded-md border border-hair2 px-2 py-0.5 text-[10px] text-fg2 transition hover:bg-panelhigh disabled:opacity-40"
        >
          To Do
        </button>
      )}
      <button
        type="button"
        onClick={() => onCopy(ticket)}
        className="ml-auto inline-flex items-center gap-1 rounded-md border border-hair2 px-2 py-0.5 text-[10px] text-fg2 transition hover:bg-panelhigh"
      >
        {isCopied ? <Check className="h-3 w-3 text-ok" /> : <Copy className="h-3 w-3" />}
        {isCopied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Cards — Stitch card anatomy: mono id + severity chip / title /      */
/* footer meta + persona avatar                                        */
/* ------------------------------------------------------------------ */

function AcBar({ run }: { run: ScenarioRun }) {
  const results = run.acceptanceCriteriaResults;
  const total = results.length || 1;
  const done = results.filter((a) => a.passed).length;
  const pct = (done / total) * 100;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[10px] text-fg3">
        <span>AC progress</span>
        <span className="font-mono">
          {done}/{results.length || 0}
        </span>
      </div>
      <ProgressBar
        value={pct}
        tone={pct === 100 && results.length > 0 ? "emerald" : pct > 50 ? "indigo" : "amber"}
        height="h-1"
      />
    </div>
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
        "space-y-2 rounded-lg border bg-raised p-3 shadow-sm transition-all duration-150",
        "hover:-translate-y-0.5 hover:shadow-md hover:shadow-black/20",
        run.status === "FAILED"
          ? cx("border-hair border-l-2", run.severity === "CRITICAL" ? "border-l-bad" : "border-l-orange")
          : "border-hair2/70",
        run.status === "PASSED" && "border-ok/30",
        (run.status === "BLOCKED" || run.status === "NEEDS_CLARIFICATION") && "border-magic/30"
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        className="block w-full space-y-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/70"
      >
        {/* Header row: mono id + severity / running */}
        <div className="flex items-center justify-between gap-2">
          <span className={cx("font-mono text-[11px] font-semibold", idToneFor(run, run.status))}>
            {run.scenarioId}
          </span>
          {running ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
          ) : (
            <div className="flex shrink-0 items-center gap-1.5">
              {run.artifacts?.videoFile && run.status !== "PASSED" && (
                <Badge tone="red">
                  <Clapperboard className="h-3 w-3" /> video
                </Badge>
              )}
              {run.defects.length > 0 && (
                <span className="flex items-center gap-1 text-[10px] font-medium text-bad">
                  <Bug className="h-3 w-3" /> {run.defects.length}
                </span>
              )}
              <Badge tone={SEVERITY_TONE[run.severity]}>{run.severity}</Badge>
            </div>
          )}
        </div>

        {/* Title */}
        <p className="line-clamp-2 text-[13px] font-medium leading-snug text-fg">
          {run.title}
        </p>

        {run.summary && (
          <p className="line-clamp-2 text-[11px] leading-relaxed text-fg3">{run.summary}</p>
        )}

        {/* Status + persona badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={status.tone}>
            {status.icon} {run.status}
          </Badge>
          <Badge tone="plain">{run.personaUsed}</Badge>
        </div>

        <AcBar run={run} />

        {/* Footer: spec compat · duration + persona avatar */}
        <div className="flex items-center justify-between border-t border-hair pt-2">
          <span className="font-mono text-[11px] text-fg2">
            {run.specCompatibilityScore > 0 && (
              <span className={run.specCompatibilityScore >= 80 ? "text-magic" : run.specCompatibilityScore >= 50 ? "text-warn" : "text-bad"}>
                {run.specCompatibilityScore}%
              </span>
            )}
          </span>
          {personaAvatar(run.personaUsed)}
        </div>
      </button>

      {linkedTickets.length > 0 && (
        <div className="space-y-2 border-t border-hair bg-inset/50 px-3 py-2.5">
          {linkedTickets.map((t) => {
            const stMeta = TICKET_STATUS_META[t.status];
            return (
              <div key={t.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] text-fg3">{t.id}</span>
                  <Badge tone={TICKET_TYPE_TONE[t.type]}>{t.type}</Badge>
                  <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
                  {linkedTickets.length > 1 && (
                    <span className="min-w-0 flex-1 truncate text-[11px] text-fg2">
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
        "space-y-2 rounded-lg border border-dashed border-hair2/60 bg-raised/50 p-3 transition hover:border-hair2",
        running && "border-solid border-brand/50 bg-brand/5 ring-1 ring-brand/30"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-semibold text-fg3">{scenario.scenarioId}</span>
        {running && (
          <span className="flex items-center gap-1 font-mono text-[10px] text-brand">
            <CircleDot className="h-3 w-3 animate-pulse" /> running
          </span>
        )}
      </div>
      <p className="line-clamp-2 text-[13px] font-medium leading-snug text-fg">{scenario.title}</p>
      <div className="flex items-center justify-between border-t border-hair pt-2">
        <Badge tone="plain">{scenario.persona}</Badge>
        {personaAvatar(scenario.persona)}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Board — Stitch "Sprint QA Scenarios" with tinted, reorderable cols  */
/* ------------------------------------------------------------------ */

type ColumnId = "queued" | "failed" | "blocked" | "accepted";
type QuickFilter = "all" | "critical_major" | "open_tickets";

const COLUMN_IDS: ColumnId[] = ["queued", "failed", "blocked", "accepted"];

const COLUMN_META: Record<
  ColumnId,
  { title: string; dot: string; titleClass: string; countClass: string; colClass: string }
> = {
  queued: {
    title: "In Testing / Queued",
    dot: "bg-info",
    titleClass: "col-title-failed",
    countClass: "border-hair2 bg-panelhigh/70 text-fg2",
    colClass: "col-tint",
  },
  failed: {
    title: "Failed — Needs Dev Fix",
    dot: "bg-bad",
    titleClass: "col-title-failed",
    countClass: "border-bad/30 bg-bad/10 text-bad",
    colClass: "col-tint col-failed",
  },
  blocked: {
    title: "Blocked / Spec Ambiguous",
    dot: "bg-magic",
    titleClass: "col-title-blocked",
    countClass: "border-magic/30 bg-magic/10 text-magic",
    colClass: "col-tint col-blocked",
  },
  accepted: {
    title: "PO Accepted",
    dot: "bg-ok",
    titleClass: "col-title-ok",
    countClass: "border-ok/30 bg-ok/10 text-ok",
    colClass: "col-tint col-ok",
  },
};

function Column({
  id,
  count,
  unfilteredCount,
  hasActiveFilter,
  onResetFilters,
  meta,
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
  meta: (typeof COLUMN_META)[ColumnId];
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
        "glass flex min-h-36 flex-col rounded-lg border border-hair p-2.5",
        meta.colClass,
        isFullscreen && "min-h-0",
        dnd.isDragging(id) && "opacity-40",
        dnd.isOver(id) && DROP_TARGET_RING
      )}
    >
      <header className="mb-2.5 flex shrink-0 items-center gap-2 px-1 pb-1">
        <DragHandle handleProps={handleProps(id)} label={`Move "${meta.title}" column`} />
        <span className={cx("h-2 w-2 shrink-0 rounded-full", meta.dot, id === "queued" && "animate-pulse")} />
        <h2 className={cx("min-w-0 flex-1 truncate text-[13px] font-semibold", meta.titleClass)}>
          {meta.title}
        </h2>
        <span className={cx("shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px]", meta.countClass)}>
          {count}
        </span>
      </header>
      <div
        className={cx(
          "flex flex-1 flex-col gap-2.5 pr-0.5",
          isFullscreen ? "min-h-0 overflow-y-auto" : "max-h-[68vh] overflow-y-auto"
        )}
      >
        {children}
        {isEmpty &&
          (hasActiveFilter && unfilteredCount > 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
              <p className="text-xs font-medium text-fg2">No matching scenarios</p>
              <button
                type="button"
                onClick={onResetFilters}
                className="rounded-md border border-hair2 bg-panelhigh/70 px-2.5 py-1 text-[11px] font-medium text-fg transition hover:bg-panelhigh"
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
          ? "fixed inset-0 z-40 flex flex-col bg-canvas/95 p-4 backdrop-blur-md sm:p-6"
          : "glass w-full rounded-xl border border-hair bg-panel/50 p-4 backdrop-blur-sm"
      )}
    >
      {/* Board header — Stitch framing */}
      <header className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {handleProps && !isFullscreen && (
            <DragHandle handleProps={handleProps("board")} label="Move QA board panel" />
          )}
          <KanbanSquare className="h-4 w-4 text-brand" />
          <h2 className="text-[15px] font-semibold tracking-tight text-fg">
            Sprint QA Scenarios
          </h2>
          <Badge tone="plain">{scenarios.length + allQueued.length} total</Badge>
          {openTicketCount > 0 && (
            <Badge tone="red">
              <TicketIcon className="h-3 w-3" /> {openTicketCount} open ticket
              {openTicketCount === 1 ? "" : "s"}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[190px] sm:w-60">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search scenarios, epics, tickets…"
              aria-label="Filter scenarios"
              className="w-full rounded-lg border border-hair2/80 bg-inset/80 py-1.5 pl-8 pr-7 text-xs text-fg placeholder:text-fg3 focus:border-brand/70 focus:outline-none focus:ring-1 focus:ring-brand/50"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear scenario filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-fg3 hover:text-fg"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-hair bg-inset/60 p-0.5">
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
                      ? "bg-brand/15 text-brand ring-1 ring-inset ring-brand/40"
                      : "text-fg3 hover:bg-panelhigh/70 hover:text-fg"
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
            "grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-4",
            isFullscreen && "h-full"
          )}
        >
          {order.map((id) => (
            <Column
              key={id}
              id={id}
              count={counts[id]}
              unfilteredCount={unfilteredCounts[id]}
              hasActiveFilter={hasActiveFilter}
              onResetFilters={resetFilters}
              meta={COLUMN_META[id]}
              handleProps={dnd.handleProps}
              dnd={dnd}
              isFullscreen={isFullscreen}
            >
              {bodies[id]}
            </Column>
          ))}
        </div>
      </div>

      {unlinkedTickets.length > 0 && (
        <div className="mt-4 shrink-0 rounded-lg border border-hair bg-inset/50">
          <button
            type="button"
            onClick={() => setShowLegacyTickets((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-fg2 hover:bg-panelhigh/50"
          >
            <span className="flex items-center gap-2">
              <TicketIcon className="h-3.5 w-3.5 text-fg3" />
              Previous run tickets ({unlinkedTickets.length})
            </span>
            <ChevronDown
              className={cx("h-3.5 w-3.5 text-fg3 transition", showLegacyTickets && "rotate-180")}
            />
          </button>
          {showLegacyTickets && (
            <div className="grid grid-cols-1 gap-2 border-t border-hair p-3 md:grid-cols-2 xl:grid-cols-3">
              {unlinkedTickets.map((t) => {
                const stMeta = TICKET_STATUS_META[t.status];
                return (
                  <div
                    key={t.id}
                    className="space-y-2 rounded-lg border border-hair bg-raised/80 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] text-fg3">{t.id}</span>
                      <Badge tone={TICKET_TYPE_TONE[t.type]}>{t.type}</Badge>
                      <Badge tone={SEVERITY_TONE[t.severity]}>{t.severity}</Badge>
                      <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
                    </div>
                    <p className="font-medium text-fg">{t.title}</p>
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
