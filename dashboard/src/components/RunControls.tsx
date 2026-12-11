import { useState } from "react";
import { Brain, Eye, EyeOff, MousePointer2, FileText, ListTodo, Play, RefreshCw, Square } from "lucide-react";
import { stopRun, triggerAuto, triggerPlan, triggerRun, type BacklogScenario, type RunnerStatus, type SpecFileInfo } from "../api";
import { Alert, Button, IconButton, Input, Label, Select, Tooltip, cx } from "../ds";

/** Segmented two-option toggle used for Headless / Headed. */
function Segmented({
  options,
  value,
  onChange,
  disabled,
}: {
  options: Array<{ id: string; label: string; icon: React.ReactNode }>;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Browser mode"
      className="flex items-center gap-0.5 rounded-lg border border-hair2/80 bg-inset/70 p-0.5"
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(opt.id)}
            className={cx(
              "flex items-center gap-1.5 rounded-md px-3 py-1 text-[12px] font-medium transition",
              active
                ? "bg-panelhigh text-fg shadow-sm shadow-black/20"
                : "text-fg3 hover:text-fg",
              disabled && "cursor-not-allowed opacity-40"
            )}
          >
            {opt.icon}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export default function RunControls({
  status,
  specs,
  selectedSpec,
  onSelectSpec,
  onRefreshSpecs,
  backlog = [],
}: {
  status: RunnerStatus | null;
  specs: SpecFileInfo[];
  selectedSpec: string;
  onSelectSpec: (name: string) => void | Promise<void>;
  onRefreshSpecs: () => void;
  backlog?: BacklogScenario[];
}) {
  const [appUrl, setAppUrl] = useState(status?.appBaseUrl ?? "http://localhost:3000");
  const [headed, setHeaded] = useState(status?.headed ?? false);
  const [think, setThink] = useState(status?.think ?? false);
  const [humanMode, setHumanMode] = useState(status?.humanMode ?? false);
  // Sync form state from server status during render (avoids cascading effect renders).
  const [syncedFrom, setSyncedFrom] = useState(status);
  if (status !== syncedFrom) {
    setSyncedFrom(status);
    if (status?.appBaseUrl) setAppUrl(status.appBaseUrl);
    if (status?.headed !== undefined) setHeaded(status.headed);
    if (status?.humanMode !== undefined) setHumanMode(status.humanMode);
  }
  // null = "all scenarios"; otherwise explicit selection (unchecked ids are skipped)
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const allIds = backlog.map((b) => b.scenarioId);
  const effective = new Set(selected ? allIds.filter((id) => selected.has(id)) : allIds);
  function toggle(id: string) {
    const next = new Set(effective);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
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

  async function onAuto() {
    if (busy || pending) return;
    setError(null);
    setPending(true);
    try {
      const res = await triggerAuto({ headed, humanMode });
      if (res.error) setError(res.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  }

  async function onRun() {
    if (busy || pending) return;
    if (backlog.length && effective.size === 0) {
      setError("Select at least one scenario to run.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const res = await triggerRun({
        headed,
        appBaseUrl: appUrl.trim(),
        specFile: selectedSpec || undefined,
        think,
        scenarioIds: backlog.length ? [...effective] : undefined,
        humanMode,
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
    <div className="relative z-40 border-b border-hair bg-panel/50 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center gap-3 px-4 py-2.5 sm:px-6">
        {/* Spec combo box */}
        <div className="flex items-center gap-1.5">
          <Label htmlFor="active-spec-file">
            <FileText className="mr-1 inline icon-xs text-brand" />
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
            <RefreshCw className="icon-xs" />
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

        <Segmented
          options={[
            { id: "headless", label: "Headless", icon: <EyeOff className="icon-xs" /> },
            { id: "headed", label: "Headed", icon: <Eye className="icon-xs" /> },
          ]}
          value={headed ? "headed" : "headless"}
          onChange={(id) => setHeaded(id === "headed")}
          disabled={busy}
        />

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
              ? "border-magic/40 bg-magic/10 text-magic hover:bg-magic/20"
              : "border-hair2 bg-panelhigh/60 text-fg3 hover:bg-panelhigh"
          }
        >
          <Brain className="icon-xs" />
          {think ? "Thinking: On" : "Thinking: Off"}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => setHumanMode((v) => !v)}
          disabled={busy}
          aria-pressed={humanMode}
          title={
            humanMode
              ? "Human-like: visible cursor, natural mouse moves, key-by-key typing and step captions — recorded in the videos (slower)"
              : "Fast mode: direct actions, no cursor or captions"
          }
          className={
            humanMode
              ? "border-brand/40 bg-brand/10 text-brand hover:bg-brand/20"
              : "border-hair2 bg-panelhigh/60 text-fg3 hover:bg-panelhigh"
          }
        >
          <MousePointer2 className="icon-xs" />
          {humanMode ? "Human-like: On" : "Human-like: Off"}
        </Button>

        {status?.phase === "running" ? (
          <Tooltip
            id="stop-tooltip"
            heading="Stop Active Run"
            description="Cancels the running UAT session cleanly after the current step and closes the Playwright browser."
          >
            <Button
              type="button"
              variant="outline"
              onClick={onStop}
              aria-describedby="stop-tooltip"
              title="Stop the active UAT run cleanly"
              className="border-hair2 bg-panelhigh/70 text-fg2 hover:border-bad/40 hover:text-bad"
            >
              <Square className="icon-xs" />
              Stop
            </Button>
          </Tooltip>
        ) : (
          <div className="group relative">
            <Button
              type="button"
              onClick={onRun}
              disabled={busy || pending || (backlog.length > 0 && effective.size === 0)}
              loading={pending}
              aria-haspopup="listbox"
              title="Run NRT: execute the checked scenarios (hover to choose)"
              size="md"
            >
              {!pending && <Play className="icon-sm fill-current" />}
              Run UAT{backlog.length ? ` (${effective.size}/${backlog.length})` : ""}
            </Button>
            {backlog.length > 0 && !busy && (
              <div className="invisible absolute right-0 top-full z-50 w-[26rem] pt-2 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                <div className="glass rounded-xl border border-hair2 bg-raised p-2 shadow-2xl">
                  <div className="mb-1 flex items-center justify-between px-1 text-xs text-fg2">
                    <span>Scenarios to run ({effective.size}/{backlog.length})</span>
                    <span className="flex gap-2">
                      <button type="button" className="text-info hover:underline" onClick={() => setSelected(null)}>all</button>
                      <button type="button" className="text-info hover:underline" onClick={() => setSelected(new Set())}>none</button>
                    </span>
                  </div>
                  <ul className="max-h-72 overflow-y-auto" role="listbox" aria-multiselectable="true">
                    {backlog.map((b) => (
                      <li key={b.scenarioId}>
                        <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-xs hover:bg-panelhigh/70">
                          <input
                            type="checkbox"
                            className="mt-0.5 accent-[var(--brand)]"
                            checked={effective.has(b.scenarioId)}
                            onChange={() => toggle(b.scenarioId)}
                          />
                          <span>
                            <span className="font-mono text-fg3">{b.scenarioId}</span>{" "}
                            <span className="text-fg">{b.title}</span>
                            <span className="ml-1 text-fg3">· {b.persona}</span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        )}

        <Tooltip
          id="plan-tooltip"
          heading="Stage A — Generate Test Backlog"
          description="Simplifies the spec, adds the latest app discovery (artifacts/discovery.json) and asks the OpenRouter reasoning model (local Ollama fallback) for UAT scenarios. Streams live; takes several minutes. Replaces artifacts/backlog.json and clears old plans, reports and tickets."
        >
          <Button
            type="button"
            variant="outline"
            onClick={onPlan}
            disabled={busy || pending}
            loading={planning}
            aria-describedby="plan-tooltip"
            title="Generate the scenario backlog (OpenRouter reasoning model, streamed live)"
          >
            {!planning && <ListTodo className="icon-xs text-magic" />}
            {planning ? "Planning…" : "Plan"}
          </Button>
        </Tooltip>

        <Tooltip
          id="auto-tooltip"
          heading="Autonomous PO loop"
          description="1) Browse every account and describe screens (local LLM) → 2) reason scenarios from spec + discovery (OpenRouter) → 3) run NRT on every scenario → 4) write artifacts/report.md (local LLM). Long-running."
        >
          <Button type="button" variant="outline" onClick={onAuto} disabled={busy || pending} aria-describedby="auto-tooltip">
            Auto
          </Button>
        </Tooltip>

        {displayError && (
          <Alert tone="error" className="max-w-md flex-1 py-1">
            {displayError}
          </Alert>
        )}
      </div>
    </div>
  );
}
