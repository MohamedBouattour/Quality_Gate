/**
 * Sprint health rail — pass-rate donut + severity breakdown.
 * Ported 1:1 from the Stitch design ("Pass Rate" ring + compact legend).
 */
import type { ScenarioRun } from "../api";
import { cx } from "../ds";

const R = 32;
const CIRC = 2 * Math.PI * R; // ≈ 201

export default function Health({
  scenarios,
  passRate,
  dragHandle,
}: {
  scenarios: ScenarioRun[];
  passRate: number; // 0–100
  dragHandle?: React.ReactNode;
}) {
  const passed = scenarios.filter((s) => s.status === "PASSED").length;
  const critical = scenarios.filter((s) => s.severity === "CRITICAL").length;
  const major = scenarios.filter((s) => s.severity === "MAJOR").length;
  const minor = scenarios.filter(
    (s) => s.severity === "MINOR" && s.status !== "PASSED"
  ).length;
  const ambiguous = scenarios.filter(
    (s) => s.status === "NEEDS_CLARIFICATION" || s.status === "BLOCKED"
  ).length;

  const offset = CIRC * (1 - Math.max(0, Math.min(100, passRate)) / 100);
  const ringTone = passRate >= 80 ? "text-ok" : passRate >= 50 ? "text-warn" : "text-bad";

  const legend = [
    { label: "CRITICAL", dot: "bg-bad", count: critical },
    { label: "MAJOR", dot: "bg-info", count: major },
    { label: "MINOR", dot: "bg-fg3", count: minor },
    { label: "SPEC AMBIGUOUS", dot: "bg-magic", count: ambiguous },
  ];

  return (
    <section className="glass rounded-xl border border-hair bg-panel/70 p-4 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        {dragHandle}
        {/* Mini SVG progress ring */}
        <div className="flex items-center gap-4">
          <div className="relative flex h-20 w-20 items-center justify-center">
            <svg className="-rotate-90 h-20 w-20" viewBox="0 0 80 80" aria-hidden>
              <circle className="text-panelhigh" cx="40" cy="40" fill="none" r={R} stroke="currentColor" strokeWidth="6" />
              <circle
                className={cx(ringTone, "transition-all duration-500")}
                cx="40"
                cy="40"
                fill="none"
                r={R}
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={CIRC}
                strokeDashoffset={offset}
              />
            </svg>
            <span className="absolute font-mono text-lg font-semibold text-fg">{passRate}%</span>
          </div>
          <div className="flex flex-col">
            <span className="text-[15px] font-semibold tracking-tight text-fg">Pass Rate</span>
            <span className="font-mono text-[11px] text-fg2">
              {passed} / {scenarios.length || 0} passed
            </span>
          </div>
        </div>

        {/* Compact severity legend */}
        <div className="space-y-1.5 border-l border-hair pl-4">
          {legend.map((row) => (
            <div key={row.label} className="flex items-center gap-2">
              <span className={cx("h-2 w-2 rounded-full", row.dot)} />
              <span className="text-[11px] font-medium text-fg2">{row.label}</span>
              <span className="ml-auto pl-3 font-mono text-[11px] text-fg3">{row.count}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
