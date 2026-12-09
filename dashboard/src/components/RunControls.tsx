import { useState } from "react";
import { Brain, Eye, EyeOff, FileText, ListTodo, Play, RefreshCw, Square } from "lucide-react";
import { stopRun, triggerPlan, triggerRun, type RunnerStatus, type SpecFileInfo } from "../api";
import { Alert, Button, IconButton, Input, Label, Select, Tooltip } from "../ds";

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
  const [think, setThink] = useState(status?.think ?? true);
  // Sync form state from server status during render (avoids cascading effect renders).
  const [syncedFrom, setSyncedFrom] = useState(status);
  if (status !== syncedFrom) {
    setSyncedFrom(status);
    if (status?.appBaseUrl) setAppUrl(status.appBaseUrl);
    if (status?.headed !== undefined) setHeaded(status.headed);
  }
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const busy = status ? status.phase !== "idle" : false;
  const planning = status?.phase === "planning";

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
      const res = await triggerPlan({ specFile: selectedSpec || undefined, think });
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
        think,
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
          <Label htmlFor="active-spec-file">
            <FileText className="mr-1 inline h-3.5 w-3.5 text-indigo-400" />
            Spec
          </Label>
          <Select
            id="active-spec-file"
            aria-label="Spec file"
            value={specs.some((s) => s.name === selectedSpec) ? selectedSpec : ""}
            onChange={(e) => onSpecChange(e.target.value)}
            disabled={busy || specs.length === 0}
            className="max-w-[230px]"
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
          </Select>
          <IconButton label="Refresh spec files" onClick={onRefreshSpecs} disabled={busy}>
            <RefreshCw className="h-3.5 w-3.5" />
          </IconButton>
        </div>

        {/* Target app URL */}
        <div className="flex min-w-[220px] flex-1 items-center gap-2">
          <Label htmlFor="target-app-url">Target App</Label>
          <Input
            id="target-app-url"
            type="url"
            value={appUrl}
            onChange={(e) => setAppUrl(e.target.value)}
            disabled={busy}
            placeholder="http://localhost:3000"
            className="w-full max-w-xs py-1.5 font-mono text-xs"
          />
        </div>

        <Button
          type="button"
          variant={headed ? "outline" : "ghost"}
          onClick={() => setHeaded((v) => !v)}
          disabled={busy}
          title={headed ? "Visible Chromium window + dashboard preview" : "Headless Chromium + dashboard preview"}
          className={
            headed
              ? "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              : "border border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800"
          }
        >
          {headed ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {headed ? "Headed window" : "Headless"}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => setThink((v) => !v)}
          disabled={busy}
          title={
            think
              ? "Thinking enabled: the LLM reasons step-by-step while planning and testing (slower, more thorough)"
              : "Thinking disabled: direct answers only (faster)"
          }
          className={
            think
              ? "border-violet-500/50 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25"
              : "border border-slate-700 bg-slate-800/70 text-slate-400 hover:bg-slate-800"
          }
        >
          <Brain className="h-3.5 w-3.5" />
          {think ? "Thinking: On" : "Thinking: Off"}
        </Button>

        <Tooltip
          id="plan-tooltip"
          heading="Stage A — Generate Test Backlog"
          description="Reads the selected spec file and test personas (config/users.json), then asks the local LLM to generate UAT scenarios and acceptance criteria into artifacts/backlog.json."
        >
          <Button
            type="button"
            variant="outline"
            onClick={onPlan}
            disabled={busy || pending}
            loading={planning}
            aria-describedby="plan-tooltip"
            title="Stage A: Generate UAT scenarios from the selected spec and personas"
          >
            {!planning && <ListTodo className="h-3.5 w-3.5 text-sky-400" />}
            {planning ? "Planning…" : "Plan"}
          </Button>
        </Tooltip>

        {status?.phase === "running" ? (
          <Tooltip
            id="stop-tooltip"
            heading="Stop Active Run"
            description="Cancels the running UAT session cleanly after the current step and closes the Playwright browser."
          >
            <Button
              type="button"
              variant="danger"
              onClick={onStop}
              aria-describedby="stop-tooltip"
              title="Stop the active UAT run cleanly"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </Button>
          </Tooltip>
        ) : (
          <Tooltip
            id="run-uat-tooltip"
            heading="Stage B — Execute Browser Tests"
            description="Launches an isolated Playwright browser for each backlog scenario (planning first if empty), tests the Target App URL step by step, streams live screenshots, and records verdicts and failure videos."
          >
            <Button
              type="button"
              onClick={onRun}
              disabled={busy || pending}
              loading={pending}
              aria-describedby="run-uat-tooltip"
              title="Stage B: Run isolated Playwright UAT scenarios against Target App"
            >
              {!pending && <Play className="h-3.5 w-3.5 fill-current" />}
              Run UAT
            </Button>
          </Tooltip>
        )}

        {displayError && (
          <Alert tone="error" className="max-w-md flex-1 py-1">
            {displayError}
          </Alert>
        )}
      </div>
    </div>
  );
}
