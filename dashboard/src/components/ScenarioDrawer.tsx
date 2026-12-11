import { useEffect, useRef, useState } from "react";
import { Camera, Check, ChevronDown, Copy, FileDown, Image, ListChecks, Ticket as TicketIcon, X } from "lucide-react";
import { artifactUrl, scenarioLogUrl, updateTicketStatus, type ScenarioRun, type Ticket, type TicketStatus } from "../api";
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
        className="h-full w-full max-w-4xl overflow-y-auto border-l border-hair bg-inset p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs text-fg3">{scenario.scenarioId}</p>
            <h2 className="text-lg font-semibold">{scenario.title}</h2>
            <p className="mt-1 text-sm text-fg2">{scenario.summary}</p>
            <a
              href={scenarioLogUrl(scenario.scenarioId)}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-xs text-info hover:underline"
            >
              Open full JSON log
            </a>
          </div>
          <IconButton label="Close scenario details" onClick={onClose} className="size-8">
            <X className="icon-sm" />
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
        <div className="overflow-hidden rounded-lg border border-hair2 bg-black">
          <video
            ref={videoRef}
            src={artifactUrl(videoFile)}
            controls
            className="max-h-[420px] w-full"
          />
          <div className="flex items-center justify-between bg-panelhigh/70 px-3 py-2 text-xs text-fg2">
            <span className="truncate">Playwright screencast: {videoFile}</span>
            <div className="flex gap-1">
              {SPEEDS.map((rate) => (
                <button
                  key={rate}
                  onClick={() => setSpeed(rate)}
                  className={`rounded px-2 py-0.5 ${
                    speed === rate ? "bg-brandstrong text-white" : "bg-panelhigh/80 hover:bg-panelhigh"
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : screenshotFile ? (
        <div className="rounded-lg border border-bad/40 bg-black">
          <img
            src={artifactUrl(screenshotFile)}
            alt="Failure screenshot"
            className="max-h-[420px] w-full object-contain"
          />
          <p className="bg-panelhigh/70 px-3 py-2 text-xs text-fg2">
            <Camera className="mr-1 inline icon-2xs" /> Failure screenshot: {screenshotFile}
          </p>
        </div>
      ) : (
        <p className="rounded-lg border border-hair bg-panel/50 p-4 text-sm text-fg2">
          {videoFile
            ? "Recording was cleaned up (scenario PASSED)."
            : "No video recorded for this scenario."}
        </p>
      )}

      {videoFile && screenshotFile && (
        <button
          onClick={() => setShowScreenshot((v) => !v)}
          className="flex items-center gap-1.5 rounded-lg border border-hair2 px-3 py-1.5 text-xs text-fg2 hover:bg-panelhigh/80"
        >
          <Image className="icon-xs" />
          {showScreenshot ? "Show video" : "Show failure screenshot"}
        </button>
      )}
    </div>
  );
}

function AcTable({ scenario }: { scenario: ScenarioRun }) {
  return (
    <section className="rounded-lg border border-hair">
      <h3 className="flex items-center gap-2 border-b border-hair px-3 py-2 text-sm font-semibold">
        <ListChecks className="icon-sm text-brand" /> Acceptance Criteria — Expected vs Actual
      </h3>
      <div className="divide-y divide-hair">
        {scenario.acceptanceCriteriaResults.map((ac) => (
          <div key={ac.acId} className="p-3 text-xs">
            <div className="mb-2 flex items-center gap-2">
              <Badge tone={ac.passed ? "emerald" : "red"} className="text-[10px] font-semibold">
                {ac.acId} {ac.passed ? "PASS" : "FAIL"}
              </Badge>
              <span className="text-fg2">{ac.requirement}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded bg-panelhigh/70 p-2">
                <p className="mb-1 font-medium text-fg3">Expected (Spec)</p>
                <p className="text-fg">{ac.expected}</p>
              </div>
              <div className="rounded bg-panelhigh/70 p-2">
                <p className="mb-1 font-medium text-fg3">Actual (Observed)</p>
                <p className={ac.passed ? "text-fg" : "text-bad/80"}>{ac.actual}</p>
              </div>
            </div>
            {ac.timestampHint && (
              <p className="mt-1 text-[10px] text-fg3/80">Video chapter: {ac.timestampHint}</p>
            )}
          </div>
        ))}
        {scenario.acceptanceCriteriaResults.length === 0 && (
          <p className="p-3 text-xs text-fg3">No ACs recorded.</p>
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
    <section className="rounded-lg border border-hair">
      <h3 className="flex items-center gap-2 border-b border-hair px-3 py-2 text-sm font-semibold text-fg">
        <TicketIcon className="icon-sm text-brand" />
        Tracked Tickets ({tickets.length})
      </h3>
      {error && (
        <div className="p-3 pb-0">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-hair">
        {tickets.map((t) => {
          const stMeta = TICKET_STATUS_META[t.status];
          const isBusy = busyId === t.id;
          return (
            <div key={t.id} className="space-y-2 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[10px] text-fg2">{t.id}</span>
                <Badge tone={TICKET_TYPE_TONE[t.type]}>{t.type}</Badge>
                <Badge tone={t.severity === "CRITICAL" ? "red" : t.severity === "MAJOR" ? "orange" : "amber"}>
                  {t.severity}
                </Badge>
                <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
              </div>
              <p className="font-semibold text-fg">{t.title}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded bg-panelhigh/70 p-2">
                  <p className="mb-1 font-medium text-fg3">Expected</p>
                  <p className="text-fg">{t.expected}</p>
                </div>
                <div className="rounded bg-panelhigh/70 p-2">
                  <p className="mb-1 font-medium text-fg3">Actual</p>
                  <p className="text-bad/80">{t.actual}</p>
                </div>
              </div>
              {t.stepsToReproduce.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-fg3">Steps to reproduce</p>
                  <ol className="list-decimal space-y-0.5 pl-4 text-fg2">
                    {t.stepsToReproduce.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
              )}
              {t.consoleOrNetworkErrors && t.consoleOrNetworkErrors.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-fg3">Console / network errors</p>
                  <ul className="space-y-0.5 rounded bg-inset/80 p-2 font-mono text-[11px] text-bad">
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
                    className="rounded border border-info/40 bg-info/10 px-2 py-1 text-[10px] font-medium text-info hover:bg-info/20 disabled:opacity-40"
                  >
                    {t.status === "DONE" ? "Reopen" : "Start"}
                  </button>
                )}
                {t.status !== "DONE" && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => moveTicket(t, "DONE")}
                    className="rounded border border-ok/40 bg-ok/10 px-2 py-1 text-[10px] font-medium text-ok hover:bg-ok/20 disabled:opacity-40"
                  >
                    Done
                  </button>
                )}
                {t.status === "IN_PROGRESS" && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => moveTicket(t, "TODO")}
                    className="rounded border border-hair2 px-2 py-1 text-[10px] text-fg2 hover:bg-panelhigh/80 disabled:opacity-40"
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
                  {copiedId === t.id ? <Check className="icon-2xs text-ok" /> : <Copy className="icon-2xs" />}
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
    <section className="rounded-lg border border-bad/40">
      <h3 className="border-b border-bad/30 px-3 py-2 text-sm font-semibold text-bad">
        Generated Bug Tickets ({scenario.defects.length})
      </h3>
      <div className="divide-y divide-bad/20">
        {scenario.defects.map((d) => (
          <div key={d.title} className="p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-bad/80">{d.title}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => copy(d)}
                size="sm"
                className="shrink-0 px-2 py-1 text-[10px]"
              >
                {copied === d.title ? <FileDown className="icon-2xs" /> : <Copy className="icon-2xs" />}
                {copied === d.title ? "Copied!" : "Copy Markdown"}
              </Button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <p className="font-medium text-fg3">Expected</p>
                <p className="text-fg">{d.expected}</p>
              </div>
              <div>
                <p className="font-medium text-fg3">Actual</p>
                <p className="text-bad/80">{d.actual}</p>
              </div>
            </div>
            {d.stepsToReproduce.length > 0 && (
              <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-fg2">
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
    <section className="rounded-lg border border-hair">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-sm font-semibold"
      >
        <span>
          LLM Reasoning / Tool Trace ({scenario.stepsUsed} steps, {(scenario.durationMs / 1000).toFixed(1)}s)
        </span>
        <ChevronDown className={`icon-sm transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="max-h-72 space-y-1 overflow-y-auto border-t border-hair p-3 font-mono text-[11px]">
          {scenario.trace.map((t, i) => (
            <div key={i} className="flex gap-2">
              <span className="text-fg3/80">#{t.step}</span>
              <span className={t.ok ? "text-ok" : "text-bad"}>{t.tool}</span>
              <span className="truncate text-fg2">{t.summary}</span>
              <span className="ml-auto shrink-0 text-fg3/80">{t.latencyMs}ms</span>
            </div>
          ))}
          {scenario.trace.length === 0 && <p className="text-fg3/80">No tool calls recorded.</p>}
        </div>
      )}
    </section>
  );
}
