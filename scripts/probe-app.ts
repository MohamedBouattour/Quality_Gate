// Read-only probe of the target app: what does the deterministic observer see, anonymous vs logged in?
// Usage: ARTIFACTS_DIR=<tmp> npx tsx scripts/probe-app.ts <personaKey>
import { config } from "../src/config.js";
import { loadUsers } from "../src/workflow.js";
import { closeBrowser, openSession } from "../src/exec/driver.js";
import { ensureLoggedIn } from "../src/exec/auth.js";
import { observePage, renderObservation } from "../src/exec/observe.js";

const personaKey = process.argv[2] ?? "anonyme";
const users = await loadUsers();
const persona = users.roles[personaKey];
console.log("APP", config.appBaseUrl, "persona", personaKey);
const s = await openSession("PROBE", personaKey, false, false);
const login = await ensureLoggedIn(s, persona, personaKey);
console.log("LOGIN:", JSON.stringify(login), "URL:", s.page.url());
console.log(renderObservation(await observePage(s.page), true));
await s.page.screenshot({ path: `${config.artifactsDir}/probe-${personaKey}.png` });
await s.close();
await closeBrowser();
