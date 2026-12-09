import { useEffect, useRef, useState } from "react";
import { Camera, ChevronDown, Copy, FileDown, Image, ListChecks, X } from "lucide-react";
import { artifactUrl, type ScenarioRun } from "../api";

const SPEEDS = [0.5, 1, 1.5, 2];

export default function ScenarioDrawer({
  scenario,
  onClose,
}: {
  scenario: ScenarioRun | null;
  onClose: () => void;
}) {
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
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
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
            <DefectList scenario={scenario} />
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
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  ac.passed ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"
                }`}
              >
                {ac.acId} {ac.passed ? "PASS" : "FAIL"}
              </span>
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
              <button
                onClick={() => copy(d)}
                className="flex shrink-0 items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
              >
                {copied === d.title ? <FileDown className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied === d.title ? "Copied!" : "Copy Markdown"}
              </button>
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
