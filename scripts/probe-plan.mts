// Dry plan with the real OpenRouter model into $ARTIFACTS_DIR (use a scratch dir to keep the real backlog).
import { loadUsers } from "../src/workflow.js";
import { planScenarios } from "../src/spec/planner.js";
import { loadDiscovery, renderDiscovery } from "../src/discover/discover.js";
import { readSpec } from "../src/util.js";
const d = await loadDiscovery();
const t = Date.now();
const sc = await planScenarios(await readSpec(), await loadUsers(), { discovery: d ? renderDiscovery(d) : undefined });
console.log(`${sc.length} scenarios in ${Math.round((Date.now() - t) / 1000)}s`);
for (const s of sc) console.log(`${s.scenarioId} [${s.persona}] ${s.title} (${s.acceptanceCriteria.length} ACs)`);
