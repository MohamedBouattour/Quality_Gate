import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import { chatSafe } from "./llm/ollama.js";
import { emitEvent } from "./events.js";
import type { RunReport } from "./types.js";
import { loadDiscovery, qualityAverages } from "./discover/discover.js";

export const summaryFile = () => path.join(config.artifactsDir, "report.md");

function digest(report: RunReport): string {
  return report.scenarios
    .map((s) => {
      const acs = s.acceptanceCriteriaResults.map((a) => `    ${a.passed ? "✓" : "✗"} ${a.acId}: ${a.requirement.slice(0, 140)}${a.passed ? "" : ` — actual: ${a.actual.slice(0, 160)}`}`).join("\n");
      const defects = s.defects.map((d) => `    DEFECT: ${d.title} (expected: ${d.expected.slice(0, 120)}; actual: ${d.actual.slice(0, 120)})`).join("\n");
      return `- ${s.scenarioId} [${s.epic}] ${s.title} (${s.personaUsed}) → ${s.status}/${s.severity}: ${s.summary.slice(0, 200)}\n${acs}${defects ? "\n" + defects : ""}`;
    })
    .join("\n");
}

function deterministic(report: RunReport): string {
  const c = (st: string) => report.scenarios.filter((s) => s.status === st).length;
  const lines = [
    `# UAT report — ${report.runId}`,
    ``,
    `PASSED ${c("PASSED")} · FAILED ${c("FAILED")} · BLOCKED ${c("BLOCKED")} · NEEDS_CLARIFICATION ${c("NEEDS_CLARIFICATION")} (of ${report.scenarios.length})`,
    ``,
  ];
  for (const s of report.scenarios) {
    lines.push(`## ${s.scenarioId} — ${s.title}`, `${s.status} (${s.severity}) · persona ${s.personaUsed}`, s.summary, "");
    for (const d of s.defects) lines.push(`- DEFECT: ${d.title} — expected: ${d.expected}; actual: ${d.actual}`);
    for (const r of s.poRecommendations) lines.push(`- Recommendation: ${r}`);
    lines.push("");
  }
  return lines.join("\n");
}

/** Final report written by the local LLM from the structured results; deterministic fallback if the LLM fails. */
export async function writeSummary(report: RunReport, signal?: AbortSignal): Promise<string> {
  let md = "";
  try {
    const { content } = await chatSafe(
      [
        {
          role: "system",
          content:
            "You are a Product Owner writing a concise UAT regression report from structured test results. Use ONLY the facts given. Markdown with sections: Executive summary (verdict + counts), Results by epic (table), Defects & risks (by severity, with expected vs actual), Blocked/needs clarification (and what unblocks them), Recommendations / next actions. Do not invent results.",
        },
        { role: "user", content: `RUN ${report.runId} (${report.scenarios.length} scenarios)\n\n${digest(report)}`.slice(0, 40_000) },
      ],
      [],
      { phase: "plan", think: false, numPredict: 3000, signal }
    );
    md = content.trim();
  } catch (err) {
    if (signal?.aborted) throw err;
    await emitEvent({ type: "log", message: `Report: local LLM unavailable (${(err as Error).message.slice(0, 80)}) — deterministic report`, at: new Date().toISOString() });
  }
  if (!md) md = deterministic(report);
  const disc = await loadDiscovery();
  const q = disc ? qualityAverages(disc) : null;
  if (q && q.accessibility !== null) {
    md += `\n\n## Accessibility & responsive scores\n\nAverage over discovered screens — accessibility **${q.accessibility}/100**, responsive **${q.responsive}/100** (measured at 375/768/1280px, scored by the local LLM).\n\n| Account | Screen | A11y | Responsive | Main issues |\n|---|---|---|---|---|\n` +
      q.worst.map((r) => `| ${r.persona} | ${r.path} | ${r.a11y} | ${r.resp} | ${r.issues.join("; ").replace(/\|/g, "/")} |`).join("\n") + "\n";
  }
  await fs.mkdir(config.artifactsDir, { recursive: true });
  await fs.writeFile(summaryFile(), md, "utf8");
  await emitEvent({ type: "log", message: "Report written to artifacts/report.md", at: new Date().toISOString() });
  return md;
}
