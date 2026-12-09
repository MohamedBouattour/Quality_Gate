import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import type { AgentEvent } from "./types.js";

const eventsFile = path.join(config.artifactsDir, "events.jsonl");

/**
 * Fire-and-forget event sink. The artifact server tails events.jsonl and streams
 * it to the React dashboard over SSE, so the orchestrator and server can be
 * separate processes.
 */
export async function emitEvent(event: AgentEvent): Promise<void> {
  try {
    await fs.mkdir(config.artifactsDir, { recursive: true });
    await fs.appendFile(eventsFile, JSON.stringify(event) + "\n", "utf8");
  } catch {
    /* best effort */
  }
}
