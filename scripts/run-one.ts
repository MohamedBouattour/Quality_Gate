// Run ONE backlog scenario with the deterministic executor and print the trace.
// Usage: npx tsx scripts/run-one.ts <scenarioId>   (set ARTIFACTS_DIR to keep the board untouched)
import fs from "node:fs";
import { packageRoot } from "../src/config.js";
import { loadUsers } from "../src/workflow.js";
import { runScenarioScripted } from "../src/exec/runScripted.js";
import { closeBrowser } from "../src/exec/driver.js";

const id = process.argv[2];
const backlog = JSON.parse(fs.readFileSync(`${packageRoot}/artifacts/backlog.json`, "utf8")).scenarios;
const found = backlog.find((s: any) => s.scenarioId === id);
if (!found) throw new Error(`No scenario ${id}`);
// optional persona override: npx tsx scripts/run-one.ts <id> <personaKey>
const scenario = process.argv[3] ? { ...found, persona: process.argv[3] } : found;
const run = await runScenarioScripted(scenario, await loadUsers(), {});
console.log(run.status, run.severity, JSON.stringify(run.execution));
console.log("SUMMARY:", run.summary);
for (const t of run.trace) console.log(t.ok ? "OK  " : "FAIL", t.tool.padEnd(13), `${t.latencyMs}ms`, t.summary);
await closeBrowser();
