// Usage: npx tsx scripts/probe-discover.mts <personaKey> [maxPages]
import { loadUsers } from "../src/workflow.js";
import { discoverApp, renderDiscovery } from "../src/discover/discover.js";
import { config, matchedAppUrl } from "../src/config.js";
const u = matchedAppUrl(config.specFile);
if (u) config.appBaseUrl = u;
const d = await discoverApp(await loadUsers(), { personas: [process.argv[2] ?? "controleur"], maxPagesPerPersona: Number(process.argv[3] ?? 5) });
console.log(renderDiscovery(d).slice(0, 3500));
