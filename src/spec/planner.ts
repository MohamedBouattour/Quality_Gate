import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { chatSafe as chat } from "../llm/ollama.js";
import { chatOpenRouter, openRouterEnabled } from "../llm/openrouter.js";
import { emitEvent } from "../events.js";
import { extractJson } from "../llm/extractJson.js";
import { saveBacklog } from "../report.js";
import type { Scenario, UsersFile } from "../types.js";
import { simplifySpec } from "./simplify.js";

const PLANNER_SYSTEM = `You are a senior Product Owner converting a product specification into an isolated, executable UAT test backlog.

Rules:
- Derive one test scenario per User Story (or per distinct flow when a story has materially different roles/paths).
- Use ONLY persona keys that exist in the provided users.json roles list.
- Acceptance criteria must quote or closely paraphrase the spec; never invent requirements.
- The persona MUST match the precondition state: a scenario about the not-logged-in / access screen (no account, "Identité non disponible", login page) uses the anonymous persona; scenarios needing a logged-in role use that role.
- Split a story into SEPARATE scenarios when its acceptance criteria need different login states or personas (e.g. the not-logged-in screen vs. a logged-in request flow). One scenario = one persona = one starting state.
- Keep preconditions short and concrete (starting page, data state).
- When an APPLICATION DISCOVERY section is given it is ground truth about the real screens each account can reach: pick personas that really see the screen under test, use real screen names/paths in preconditions, and use the exact on-screen wording when it matches the spec.
- Be exhaustive and elaborate: for each story cover the nominal path, validation/error paths, boundary values, permission scoping (a role that must NOT see/do something; cross-region/cross-center isolation) and empty/edge states. Each scenario must be independently executable and have 2-6 atomic, observable acceptance criteria.
- If no discovered account can reach the required state, still emit the scenario but say so in preconditions.
- Think carefully first, then output only the JSON.

Respond ONLY with a valid JSON object, no markdown fences:
{
  "scenarios": [
    {
      "scenarioId": "US-101-S1",
      "epic": "Epic name",
      "title": "Short scenario title",
      "persona": "<role key from users.json>",
      "preconditions": "Starting state",
      "acceptanceCriteria": [
        { "acId": "AC-1", "requirement": "Exact requirement text" }
      ]
    }
  ]
}`;

export async function planScenarios(
  specText: string,
  users: UsersFile,
  opts?: { think?: boolean; signal?: AbortSignal; discovery?: string; onValid?: () => Promise<void> }
): Promise<Scenario[]> {
  const simple = simplifySpec(specText);
  await emitEvent({
    type: "log",
    message: `Planner: spec simplified ${simple.before} → ${simple.after} chars${opts?.discovery ? "; discovery context attached" : ""}`,
    at: new Date().toISOString(),
  });
  const personaKeys = Object.keys(users.roles);
  const personaList = personaKeys
    .map((k) => `${k}${users.roles[k]?.description ? ` — ${users.roles[k].description}` : ""}`)
    .join("; ");
  const discovery = opts?.discovery ? `\n\nAPPLICATION DISCOVERY (what each account really sees):\n${opts.discovery}` : "";
  const build = (specMax: number, discMax: number) => `PRODUCT SPECIFICATION (simplified):
${simple.text.slice(0, specMax)}

AVAILABLE PERSONAS (role keys only, with description):
${personaList}${discovery ? discovery.slice(0, discMax) : ""}

Produce the test scenario backlog JSON now.`;
  const userMessage = build(300_000, 80_000);
  const localMessage = build(40_000, 12_000);

  const askModel = async (fb: string): Promise<string> => {
    const msg = userMessage + fb;
    if (openRouterEnabled()) {
      try {
        const r = await chatOpenRouter(PLANNER_SYSTEM, msg, { signal: opts?.signal });
        await emitEvent({ type: "log", message: `Planner: used OpenRouter model ${r.model}`, at: new Date().toISOString() });
        return r.content;
      } catch (err) {
        await emitEvent({ type: "log", message: `Planner: ${(err as Error).message} — falling back to local Ollama`, at: new Date().toISOString() });
      }
    }
    const { content } = await chat(
      [
        { role: "system", content: PLANNER_SYSTEM },
        { role: "user", content: localMessage + fb },
      ],
      [],
      { phase: "plan", think: opts?.think ?? config.planThink, signal: opts?.signal, format: "json", numPredict: 12_000 }
    );
    return content;
  };

  // JSON validation with corrective retries (max 3 attempts).
  let list: any[] = [];
  let feedback = "";
  for (let attempt = 1; attempt <= 3 && !list.length; attempt++) {
    const content = await askModel(feedback);
    await fs.mkdir(config.artifactsDir, { recursive: true });
    await fs.writeFile(path.join(config.artifactsDir, `planner-raw-${attempt}.txt`), content, "utf8").catch(() => {});
    try {
      const raw = extractJson(content);
      list = (Array.isArray(raw?.scenarios) ? raw.scenarios : []).filter(
        (s: any) => s && typeof s === "object" && Array.isArray(s.acceptanceCriteria) && s.acceptanceCriteria.length
      );
      if (!list.length) feedback = '\n\nYour previous output had no valid scenarios. Return {"scenarios":[{scenarioId,epic,title,persona,preconditions,acceptanceCriteria:[{acId,requirement}]}]} with at least one acceptance criterion each.';
    } catch {
      feedback = "\n\nYour previous output was not valid JSON. Output ONLY the JSON object.";
    }
  }
  if (!list.length) throw new Error("Planner returned no valid scenarios after 3 attempts.");

  const seen = new Set<string>();
  const scenarios: Scenario[] = [];
  for (const s of list) {
    const scenarioId = String(s.scenarioId ?? `S-${scenarios.length + 1}`).trim();
    if (seen.has(scenarioId)) continue;
    seen.add(scenarioId);

    const persona = personaKeys.includes(s.persona) ? s.persona : personaKeys[0];
    const acs = (Array.isArray(s.acceptanceCriteria) ? s.acceptanceCriteria : []).map((a: any, i: number) => ({
      acId: String(a?.acId ?? `AC-${i + 1}`),
      requirement: String(a?.requirement ?? ""),
    }));
    if (!acs.length) continue;

    scenarios.push({
      scenarioId,
      epic: String(s.epic ?? "Unassigned"),
      title: String(s.title ?? scenarioId),
      persona,
      preconditions: String(s.preconditions ?? "None"),
      acceptanceCriteria: acs,
    });
  }

  await opts?.onValid?.(); // only wipe old state once a valid new backlog exists
  await saveBacklog(scenarios, path.basename(config.specFile));
  return scenarios;
}
