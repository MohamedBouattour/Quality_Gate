import type { Ticket, TicketStatus, TicketType } from "./api";
import type { BadgeTone } from "./ds";

export const TICKET_TYPE_TONE: Record<TicketType, BadgeTone> = {
  BUG: "red",
  BLOCKER: "orange",
  CLARIFICATION: "amber",
  TASK: "brand",
};

export const TICKET_STATUS_META: Record<TicketStatus, { label: string; tone: BadgeTone }> = {
  TODO: { label: "To Do", tone: "red" },
  IN_PROGRESS: { label: "In Progress", tone: "sky" },
  DONE: { label: "Done", tone: "emerald" },
};

export function formatTicketMarkdown(t: Ticket): string {
  return [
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
}

/** Live per-scenario progress, built from the SSE event stream (not capped like the feed). */
export interface ScenarioProgress {
  startedAt: number;
  step: number;
  tool?: string;
  ok?: boolean;
  done?: boolean;
}

/** Format milliseconds as m:ss. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
