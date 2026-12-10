// Dump the HTML of form controls on a page as a persona (read-only).
import { loadUsers } from "../src/workflow.js";
import { closeBrowser, openSession } from "../src/exec/driver.js";
import { ensureLoggedIn } from "../src/exec/auth.js";
const [personaKey, sel] = [process.argv[2], process.argv[3] ?? "input,select,datalist"];
const users = await loadUsers();
const s = await openSession("PROBE", personaKey, false, false);
await ensureLoggedIn(s, users.roles[personaKey], personaKey);
const html = await s.page.evaluate((q) => Array.from(document.querySelectorAll(q)).map((e) => e.outerHTML.slice(0, 400)).join("\n"), sel);
console.log(html);
await s.close();
await closeBrowser();
