import type { ChatMessage } from "../llm/ollama.js";

const OMITTED = "[snapshot omitted to save context]";
const SNAPSHOT_MIN_LENGTH = 4_000;

function isSnapshot(m: ChatMessage): boolean {
  if (m.role !== "tool") return false;
  const text = m.content ?? "";
  if (text.length < SNAPSHOT_MIN_LENGTH) return false;
  return Boolean(m.name?.includes("snapshot")) || /accessibility\s|yaml/i.test(text.slice(0, 400));
}

/**
 * Context pruning for 12GB VRAM: keep only the last `keep` browser_snapshot tool
 * results in the message history; replace older accessibility trees with a stub.
 * Assistant reasoning and tool call parameters are always kept intact.
 */
export function pruneSnapshots(messages: ChatMessage[], keep: number): void {
  const snapshotIdx = messages
    .map((m, i) => (isSnapshot(m) && m.content !== OMITTED ? i : -1))
    .filter((i) => i >= 0);

  const toOmit = snapshotIdx.slice(0, Math.max(0, snapshotIdx.length - keep));
  for (const i of toOmit) {
    messages[i].content = OMITTED;
  }
}
