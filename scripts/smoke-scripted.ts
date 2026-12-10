// Live smoke: real Ollama brain + deterministic executor against the local form fixture.
// Usage: ARTIFACTS_DIR=<tmp> npx tsx scripts/smoke-scripted.ts
import { config } from "../src/config.js";
import { startFixture } from "../src/exec/__tests__/fixture.js";
import { runScenarioScripted } from "../src/exec/runScripted.js";
import { closeBrowser } from "../src/exec/driver.js";

const fx = await startFixture(48721);
config.appBaseUrl = fx.url;
const scenario = {
  scenarioId: "SMOKE-1",
  epic: "Signup",
  title: "Signup form validation",
  persona: "anonyme",
  preconditions: "Visitor on the signup page",
  acceptanceCriteria: [
    { acId: "AC-1", requirement: "Submitting an invalid e-mail (e.g. 'nope') shows the message 'Adresse e-mail invalide'." },
    { acId: "AC-2", requirement: "Submitting a password shorter than 8 characters shows '8 caractères minimum'." },
    { acId: "AC-3", requirement: "Submitting valid e-mail and an 8+ character password shows 'Compte créé'." },
  ],
};
const run = await runScenarioScripted(scenario, { roles: { anonyme: { email: "", password: "" } } }, {});
console.log(JSON.stringify({ status: run.status, sev: run.severity, score: run.specCompatibilityScore, ms: run.durationMs, exec: run.execution, summary: run.summary }, null, 1));
for (const t of run.trace) console.log(t.ok ? "OK  " : "FAIL", t.tool.padEnd(14), t.latencyMs + "ms", t.summary);
await closeBrowser();
await fx.close();
