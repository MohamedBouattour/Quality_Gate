import { useEffect, useRef, useState } from "react";
import { Camera, Check, ChevronDown, Copy, FileDown, Image, ListChecks, Ticket as TicketIcon, X } from "lucide-react";
import { artifactUrl, updateTicketStatus, type ScenarioRun, type Ticket, type TicketStatus } from "../api";
import { Alert, Badge, Button, IconButton } from "../ds";
import { formatTicketMarkdown, TICKET_STATUS_META, TICKET_TYPE_TONE } from "../ticketUtils";

const SPEEDS = [0.5, 1, 1.5, 2];

export default function ScenarioDrawer({
  scenario,
  tickets = [],
  onTicketUpdated,
  onClose,
}: {
  scenario: ScenarioRun | null;
  tickets?: Ticket[];
  onTicketUpdated?: (ticket: Ticket) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!scenario) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [scenario, onClose]);

  if (!scenario) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <div
        className="h-full w-full max-w-4xl overflow-y-auto border-l border-slate-800 bg-slate-950 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs text-slate-500">{scenario.scenarioId}</p>
            <h2 className="text-lg font-semibold">{scenario.title}</h2>
            <p className="mt-1 text-sm text-slate-400">{scenario.summary}</p>
          </div>
          <IconButton label="Close scenario details" onClick={onClose} className="size-8">
            <X className="h-4 w-4" />
          </IconButton>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left pane: Playwright video + screenshot */}
          <div className="space-y-4">
            <VideoPlayer
              videoFile={scenario.artifacts?.videoFile}
              screenshotFile={scenario.artifacts?.failureScreenshot}
            />
          </div>

          {/* Right pane: PO audit details */}
          <div className="space-y-4">
            <AcTable scenario={scenario} />
            {tickets.length > 0 ? (
              <LinkedTickets tickets={tickets} onTicketUpdated={onTicketUpdated} />
            ) : (
              <DefectList scenario={scenario} />
            )}
            <TraceAccordion scenario={scenario} />
          </div>
        </div>
      </div>
    </div>
  );
}

function VideoPlayer({
  videoFile,
  screenshotFile,
}: {
  videoFile?: string;
  screenshotFile?: string;
}) {
  const [speed, setSpeed] = useState(1);
  const [showScreenshot, setShowScreenshot] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed, showScreenshot]);

  return (
    <div className="space-y-3">
      {videoFile && !showScreenshot ? (
        <div className="overflow-hidden rounded-lg border border-slate-700 bg-black">
          <video
            ref={videoRef}
            src={artifactUrl(videoFile)}
            controls
            className="max-h-[420px] w-full"
          />
          <div className="flex items-center justify-between bg-slate-900 px-3 py-2 text-xs text-slate-300">
            <span className="truncate">Playwright screencast: {videoFile}</span>
            <div className="flex gap-1">
              {SPEEDS.map((rate) => (
                <button
                  key={rate}
                  onClick={() => setSpeed(rate)}
                  className={`rounded px-2 py-0.5 ${
                    speed === rate ? "bg-indigo-600 text-white" : "bg-slate-800 hover:bg-slate-700"
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : screenshotFile ? (
        <div className="rounded-lg border border-red-500/40 bg-black">
          <img
            src={artifactUrl(screenshotFile)}
            alt="Failure screenshot"
            className="max-h-[420px] w-full object-contain"
          />
          <p className="bg-slate-900 px-3 py-2 text-xs text-slate-300">
            <Camera className="mr-1 inline h-3 w-3" /> Failure screenshot: {screenshotFile}
          </p>
        </div>
      ) : (
        <p className="rounded-lg border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-400">
          {videoFile
            ? "Recording was cleaned up (scenario PASSED)."
            : "No video recorded for this scenario."}
        </p>
      )}

      {videoFile && screenshotFile && (
        <button
          onClick={() => setShowScreenshot((v) => !v)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
        >
          <Image className="h-3.5 w-3.5" />
          {showScreenshot ? "Show video" : "Show failure screenshot"}
        </button>
      )}
    </div>
  );
}

function AcTable({ scenario }: { scenario: ScenarioRun }) {
  return (
    <section className="rounded-lg border border-slate-800">
      <h3 className="flex items-center gap-2 border-b border-slate-800 px-3 py-2 text-sm font-semibold">
        <ListChecks className="h-4 w-4 text-indigo-400" /> Acceptance Criteria — Expected vs Actual
      </h3>
      <div className="divide-y divide-slate-800">
        {scenario.acceptanceCriteriaResults.map((ac) => (
          <div key={ac.acId} className="p-3 text-xs">
            <div className="mb-2 flex items-center gap-2">
              <Badge tone={ac.passed ? "emerald" : "red"} className="text-[10px] font-semibold">
                {ac.acId} {ac.passed ? "PASS" : "FAIL"}
              </Badge>
              <span className="text-slate-300">{ac.requirement}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded bg-slate-900 p-2">
                <p className="mb-1 font-medium text-slate-500">Expected (Spec)</p>
                <p className="text-slate-200">{ac.expected}</p>
              </div>
              <div className="rounded bg-slate-900 p-2">
                <p className="mb-1 font-medium text-slate-500">Actual (Observed)</p>
                <p className={ac.passed ? "text-slate-200" : "text-red-200"}>{ac.actual}</p>
              </div>
            </div>
            {ac.timestampHint && (
              <p className="mt-1 text-[10px] text-slate-600">Video chapter: {ac.timestampHint}</p>
            )}
          </div>
        ))}
        {scenario.acceptanceCriteriaResults.length === 0 && (
          <p className="p-3 text-xs text-slate-500">No ACs recorded.</p>
        )}
      </div>
    </section>
  );
}

function LinkedTickets({
  tickets,
  onTicketUpdated,
}: {
  tickets: Ticket[];
  onTicketUpdated?: (ticket: Ticket) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function moveTicket(ticket: Ticket, nextStatus: TicketStatus) {
    setBusyId(ticket.id);
    setError(null);
    try {
      const updated = await updateTicketStatus(ticket.id, nextStatus);
      onTicketUpdated?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function copyTicket(ticket: Ticket) {
    await navigator.clipboard.writeText(formatTicketMarkdown(ticket));
    setCopiedId(ticket.id);
    setTimeout(() => setCopiedId((prev) => (prev === ticket.id ? null : prev)), 1500);
  }

  return (
    <section className="rounded-lg border border-slate-800">
      <h3 className="flex items-center gap-2 border-b border-slate-800 px-3 py-2 text-sm font-semibold text-slate-200">
        <TicketIcon className="h-4 w-4 text-indigo-400" />
        Tracked Tickets ({tickets.length})
      </h3>
      {error && (
        <div className="p-3 pb-0">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-slate-800">
        {tickets.map((t) => {
          const stMeta = TICKET_STATUS_META[t.status];
          const isBusy = busyId === t.id;
          return (
            <div key={t.id} className="space-y-2 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[10px] text-slate-400">{t.id}</span>
                <Badge tone={TICKET_TYPE_TONE[t.type]}>{t.type}</Badge>
                <Badge tone={t.severity === "CRITICAL" ? "red" : t.severity === "MAJOR" ? "orange" : "amber"}>
                  {t.severity}
                </Badge>
                <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
              </div>
              <p className="font-semibold text-slate-100">{t.title}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded bg-slate-900 p-2">
                  <p className="mb-1 font-medium text-slate-500">Expected</p>
                  <p className="text-slate-200">{t.expected}</p>
                </div>
                <div className="rounded bg-slate-900 p-2">
                  <p className="mb-1 font-medium text-slate-500">Actual</p>
                  <p className="text-red-200">{t.actual}</p>
                </div>
              </div>
              {t.stepsToReproduce.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-slate-500">Steps to reproduce</p>
                  <ol className="list-decimal space-y-0.5 pl-4 text-slate-300">
                    {t.stepsToReproduce.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
              )}
              {t.consoleOrNetworkErrors && t.consoleOrNetworkErrors.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-slate-500">Console / network errors</p>
                  <ul className="space-y-0.5 rounded bg-slate-950/80 p-2 font-mono text-[11px] text-red-300">
                    {t.consoleOrNetworkErrors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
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
                    To Do
                  </button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => copyTicket(t)}
                  size="sm"
                  className="ml-auto shrink-0 px-2 py-1 text-[10px]"
                >
                  {copiedId === t.id ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedId === t.id ? "Copied!" : "Copy Markdown"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function DefectList({ scenario }: { scenario: ScenarioRun }) {
  const [copied, setCopied] = useState<string | null>(null);

  const toMarkdown = (d: ScenarioRun["defects"][number]) =>
    [
      `## ${d.title}`,
      "",
      "**Steps to reproduce:**",
      ...d.stepsToReproduce.map((s, i) => `${i + 1}. ${s}`),
      "",
      `**Expected:** ${d.expected}`,
      `**Actual:** ${d.actual}`,
      d.consoleOrNetworkErrors?.length
        ? `**Errors:**\n${d.consoleOrNetworkErrors.map((e) => `- ${e}`).join("\n")}`
        : "",
      scenario.artifacts?.videoFile
        ? `**Video:** /api/artifacts/videos/${scenario.artifacts.videoFile}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

  const copy = async (d: ScenarioRun["defects"][number]) => {
    await navigator.clipboard.writeText(toMarkdown(d));
    setCopied(d.title);
    setTimeout(() => setCopied(null), 1500);
  };

  if (!scenario.defects.length) return null;

  return (
    <section className="rounded-lg border border-red-500/40">
      <h3 className="border-b border-red-500/30 px-3 py-2 text-sm font-semibold text-red-300">
        Generated Bug Tickets ({scenario.defects.length})
      </h3>
      <div className="divide-y divide-red-500/20">
        {scenario.defects.map((d) => (
          <div key={d.title} className="p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-red-200">{d.title}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => copy(d)}
                size="sm"
                className="shrink-0 px-2 py-1 text-[10px]"
              >
                {copied === d.title ? <FileDown className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied === d.title ? "Copied!" : "Copy Markdown"}
              </Button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <p className="font-medium text-slate-500">Expected</p>
                <p className="text-slate-200">{d.expected}</p>
              </div>
              <div>
                <p className="font-medium text-slate-500">Actual</p>
                <p className="text-red-200">{d.actual}</p>
              </div>
            </div>
            {d.stepsToReproduce.length > 0 && (
              <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-slate-400">
                {d.stepsToReproduce.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function TraceAccordion({ scenario }: { scenario: ScenarioRun }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-lg border border-slate-800">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-sm font-semibold"
      >
        <span>
          LLM Reasoning / Tool Trace ({scenario.stepsUsed} steps, {(scenario.durationMs / 1000).toFixed(1)}s)
        </span>
        <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="max-h-72 space-y-1 overflow-y-auto border-t border-slate-800 p-3 font-mono text-[11px]">
          {scenario.trace.map((t, i) => (
            <div key={i} className="flex gap-2">
              <span className="text-slate-600">#{t.step}</span>
              <span className={t.ok ? "text-emerald-400" : "text-red-400"}>{t.tool}</span>
              <span className="truncate text-slate-400">{t.summary}</span>
              <span className="ml-auto shrink-0 text-slate-600">{t.latencyMs}ms</span>
            </div>
          ))}
          {scenario.trace.length === 0 && <p className="text-slate-600">No tool calls recorded.</p>}
        </div>
      )}
    </section>
  );
}
