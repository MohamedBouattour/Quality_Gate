import path from "node:path";
import { config } from "../config.js";
import { chat } from "../llm/ollama.js";
import { extractJson } from "../llm/extractJson.js";
import { saveBacklog } from "../report.js";
import type { Scenario, UsersFile } from "../types.js";

const PLANNER_SYSTEM = `You are a senior Product Owner converting a product specification into an isolated, executable UAT test backlog.

Rules:
- Derive one test scenario per User Story (or per distinct flow when a story has materially different roles/paths).
- Use ONLY persona keys that exist in the provided users.json roles list.
- Acceptance criteria must quote or closely paraphrase the spec; never invent requirements.
- Keep preconditions short and concrete (starting page, data state).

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
  opts?: { think?: boolean; signal?: AbortSignal }
): Promise<Scenario[]> {
  const personaKeys = Object.keys(users.roles);
  const personaList = personaKeys
    .map((k) => `${k}${users.roles[k]?.description ? ` — ${users.roles[k].description}` : ""}`)
    .join("; ");
  const userMessage = `PRODUCT SPECIFICATION:
${specText.slice(0, 300_000)}

AVAILABLE PERSONAS (role keys only, with description):
${personaList}

Produce the test scenario backlog JSON now.`;

  const { content } = await chat(
    [
      { role: "system", content: PLANNER_SYSTEM },
      { role: "user", content: userMessage },
    ],
    [],
    { phase: "plan", think: opts?.think, signal: opts?.signal }
  );

  const raw = extractJson(content);
  const list: any[] = Array.isArray(raw?.scenarios) ? raw.scenarios : [];
  if (!list.length) throw new Error("Planner returned no scenarios.");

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

  await saveBacklog(scenarios, path.basename(config.specFile));
  return scenarios;
}
