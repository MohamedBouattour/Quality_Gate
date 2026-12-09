import { useEffect, useState } from "react";
import { Eye, EyeOff, FileText, ListTodo, Loader2, Play, RefreshCw, Square } from "lucide-react";
import { stopRun, triggerPlan, triggerRun, type RunnerStatus, type SpecFileInfo } from "../api";

export default function RunControls({
  status,
  specs,
  selectedSpec,
  onSelectSpec,
  onRefreshSpecs,
}: {
  status: RunnerStatus | null;
  specs: SpecFileInfo[];
  selectedSpec: string;
  onSelectSpec: (name: string) => void | Promise<void>;
  onRefreshSpecs: () => void;
}) {
  const [appUrl, setAppUrl] = useState(status?.appBaseUrl ?? "http://localhost:3000");
  const [headed, setHeaded] = useState(status?.headed ?? false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (status?.appBaseUrl) setAppUrl(status.appBaseUrl);
    if (status?.headed !== undefined) setHeaded(status.headed);
  }, [status?.appBaseUrl, status?.headed]);

  const busy = status ? status.phase !== "idle" : false;

  async function onSpecChange(name: string) {
    setError(null);
    try {
      await onSelectSpec(name);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function onPlan() {
    if (busy || pending) return;
    setError(null);
    setPending(true);
    try {
      const res = await triggerPlan({ specFile: selectedSpec || undefined });
      if (res.error) setError(res.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  }

  async function onRun() {
    if (busy || pending) return;
    setError(null);
    setPending(true);
    try {
      const res = await triggerRun({
        headed,
        appBaseUrl: appUrl.trim(),
        specFile: selectedSpec || undefined,
      });
      if (res.error) setError(res.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  }

  async function onStop() {
    try {
      await stopRun();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const displayError = error || status?.lastError;

  return (
    <div className="border-b border-slate-800 bg-slate-900/40 px-6 py-2.5">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
        {/* Spec combo box */}
        <div className="flex items-center gap-1.5">
          <label htmlFor="active-spec-file" className="flex shrink-0 items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
            <FileText className="h-3.5 w-3.5 text-indigo-400" />
            Spec
          </label>
          <select
            id="active-spec-file"
            aria-label="Spec file"
            value={specs.some((s) => s.name === selectedSpec) ? selectedSpec : ""}
            onChange={(e) => onSpecChange(e.target.value)}
            disabled={busy || specs.length === 0}
            className="max-w-[230px] rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
          >
            {specs.length === 0 ? (
              <option value="">No spec files in specs/</option>
            ) : (
              specs.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({Math.max(1, Math.round(s.sizeBytes / 1024))} KB)
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={onRefreshSpecs}
            disabled={busy}
            title="Refresh spec files"
            className="rounded-lg border border-slate-700 bg-slate-800/70 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Target app URL */}
        <div className="flex min-w-[220px] flex-1 items-center gap-2">
          <label htmlFor="target-app-url" className="shrink-0 text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Target App
          </label>
          <input
            id="target-app-url"
            type="url"
            value={appUrl}
            onChange={(e) => setAppUrl(e.target.value)}
            disabled={busy}
            placeholder="http://localhost:3000"
            className="w-full max-w-xs rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
          />
        </div>

        <button
          type="button"
          onClick={() => setHeaded((v) => !v)}
          disabled={busy}
          title={headed ? "Visible Chromium window + dashboard preview" : "Headless Chromium + dashboard preview"}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
            headed
              ? "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              : "border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800"
          }`}
        >
          {headed ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {headed ? "Headed window" : "Headless"}
        </button>

        <ActionTooltip
          id="plan-tooltip"
          heading="Stage A — Generate Test Backlog"
          description="Reads the selected spec file and test personas (config/users.json), then asks the local LLM to generate UAT scenarios and acceptance criteria into artifacts/backlog.json."
        >
          <button
            type="button"
            onClick={onPlan}
            disabled={busy || pending}
            aria-describedby="plan-tooltip"
            title="Stage A: Generate UAT scenarios from the selected spec and personas"
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {status?.phase === "planning" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            ) : (
              <ListTodo className="h-3.5 w-3.5 text-sky-400" />
            )}
            {status?.phase === "planning" ? "Planning…" : "Plan"}
          </button>
        </ActionTooltip>

        {status?.phase === "running" ? (
          <ActionTooltip
            id="stop-tooltip"
            heading="Stop Active Run"
            description="Cancels the running UAT session cleanly after the current step and closes the Playwright browser."
          >
            <button
              type="button"
              onClick={onStop}
              aria-describedby="stop-tooltip"
              title="Stop the active UAT run cleanly"
              className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          </ActionTooltip>
        ) : (
          <ActionTooltip
            id="run-uat-tooltip"
            heading="Stage B — Execute Browser Tests"
            description="Launches an isolated Playwright browser for each backlog scenario (planning first if empty), tests the Target App URL step by step, streams live screenshots, and records verdicts and failure videos."
          >
            <button
              type="button"
              onClick={onRun}
              disabled={busy || pending}
              aria-describedby="run-uat-tooltip"
              title="Stage B: Run isolated Playwright UAT scenarios against Target App"
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Run UAT
            </button>
          </ActionTooltip>
        )}

        {displayError && (
          <span className="text-xs text-red-400">{displayError}</span>
        )}
      </div>
    </div>
  );
}

function ActionTooltip({
  id,
  heading,
  description,
  children,
}: {
  id: string;
  heading: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="group relative inline-flex">
      {children}
      <div
        id={id}
        role="tooltip"
        className="pointer-events-none invisible absolute right-0 top-full z-40 mt-2 w-64 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-left text-[11px] leading-relaxed text-slate-300 opacity-0 shadow-xl transition duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
      >
        <p className="mb-0.5 font-semibold text-slate-100">{heading}</p>
        <p>{description}</p>
      </div>
    </div>
  );
}
