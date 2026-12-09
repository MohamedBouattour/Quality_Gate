import { useState } from "react";
import { Check, Copy, ExternalLink, Ticket as TicketIcon, User } from "lucide-react";
import {
  updateTicketStatus,
  type ScenarioRun,
  type Severity,
  type Ticket,
  type TicketStatus,
  type TicketType,
} from "../api";

const TYPE_STYLES: Record<TicketType, string> = {
  BUG: "bg-red-500/15 text-red-300 border-red-500/40",
  BLOCKER: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  CLARIFICATION: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  TASK: "bg-indigo-500/15 text-indigo-300 border-indigo-500/40",
};

const SEVERITY_STYLES: Record<Severity, string> = {
  CRITICAL: "bg-red-500/15 text-red-300 border-red-500/40",
  MAJOR: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  MINOR: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  NONE: "bg-slate-700/40 text-slate-400 border-slate-600/40",
};

const COLUMNS: Array<{ status: TicketStatus; title: string; accent: string }> = [
  { status: "TODO", title: "To Do", accent: "border-t-red-500" },
  { status: "IN_PROGRESS", title: "In Progress", accent: "border-t-sky-500" },
  { status: "DONE", title: "Done", accent: "border-t-emerald-500" },
];

export default function TicketsBoard({
  tickets,
  scenarios,
  onTicketsChange,
  onInspectScenario,
}: {
  tickets: Ticket[];
  scenarios: ScenarioRun[];
  onTicketsChange: (next: Ticket[]) => void;
  onInspectScenario: (scenario: ScenarioRun) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scenarioById = new Map(scenarios.map((s) => [s.scenarioId, s]));

  async function moveTicket(ticket: Ticket, nextStatus: TicketStatus) {
    setBusyId(ticket.id);
    setError(null);
    try {
      const updated = await updateTicketStatus(ticket.id, nextStatus);
      onTicketsChange(tickets.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function copyMarkdown(t: Ticket) {
    const md = [
      `## [${t.id}] ${t.title}`,
      `- **Type:** ${t.type} · **Severity:** ${t.severity} · **Status:** ${t.status}`,
      `- **Scenario:** ${t.scenarioId} (${t.epic}) · **Persona:** ${t.persona}`,
      "",
      `**Expected:** ${t.expected}`,
      `**Actual:** ${t.actual}`,
      t.stepsToReproduce.length
        ? `\n**Steps to reproduce:**\n${t.stepsToReproduce.map((s, i) => `${i + 1}. ${s}`).join("\n")}`
        : "",
      t.consoleOrNetworkErrors?.length
        ? `\n**Errors:**\n${t.consoleOrNetworkErrors.map((e) => `- ${e}`).join("\n")}`
        : "",
      t.videoFile ? `\n**Video:** /api/artifacts/videos/${t.videoFile}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    await navigator.clipboard.writeText(md);
    setCopiedId(t.id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <section className="mt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <TicketIcon className="h-4 w-4 text-indigo-400" />
          Project Tickets Tracker ({tickets.length})
        </h2>
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const items = tickets.filter((t) => t.status === col.status);
          return (
            <div
              key={col.status}
              className={`rounded-xl border border-slate-800 border-t-4 ${col.accent} bg-slate-900/30 p-3`}
            >
              <h3 className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
                {col.title} ({items.length})
              </h3>
              <div className="space-y-3">
                {items.map((t) => {
                  const linked = scenarioById.get(t.scenarioId);
                  const isBusy = busyId === t.id;
                  return (
                    <article
                      key={t.id}
                      className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-400">{t.id}</span>
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${TYPE_STYLES[t.type]}`}>
                          {t.type}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] ${SEVERITY_STYLES[t.severity]}`}>
                          {t.severity}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm font-medium leading-snug text-slate-100">
                        {t.title}
                      </p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                        <span className="font-mono text-indigo-300">{t.scenarioId}</span>
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3" /> {t.persona}
                        </span>
                      </div>

                      <div className="mt-2 space-y-1 rounded bg-slate-950/60 p-2 text-[11px]">
                        <p className="line-clamp-2 text-slate-300">
                          <span className="text-slate-500">Expected:</span> {t.expected}
                        </p>
                        <p className="line-clamp-2 text-red-200/90">
                          <span className="text-slate-500">Actual:</span> {t.actual}
                        </p>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {t.status !== "IN_PROGRESS" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => moveTicket(t, "IN_PROGRESS")}
                            className="rounded border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[10px] font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-40"
                          >
                            {t.status === "DONE" ? "Reopen" : "Start"}
                          </button>
                        )}
                        {t.status !== "DONE" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => moveTicket(t, "DONE")}
                            className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
                          >
                            Done
                          </button>
                        )}
                        {t.status === "IN_PROGRESS" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => moveTicket(t, "TODO")}
                            className="rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                          >
                            Back to To Do
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => copyMarkdown(t)}
                          className="ml-auto flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
                        >
                          {copiedId === t.id ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          {copiedId === t.id ? "Copied" : "Copy"}
                        </button>

                        {linked && (
                          <button
                            type="button"
                            onClick={() => onInspectScenario(linked)}
                            className="flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[10px] text-indigo-300 hover:bg-slate-800"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Inspect
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
                {items.length === 0 && (
                  <p className="px-1 py-4 text-xs text-slate-600">
                    {col.status === "TODO"
                      ? "No open tickets yet."
                      : col.status === "IN_PROGRESS"
                        ? "Nothing in progress."
                        : "No resolved tickets."}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
