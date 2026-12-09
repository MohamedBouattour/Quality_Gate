/* Debug: land on the Keycloak login form and print its interactive elements. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: "cmd",
  args: ["/c", "npx", "-y", "@playwright/mcp@latest", "--caps=devtools", "--isolated", "--headless", "--output-dir", "G:/WORK/PO_AGENT/artifacts/videos"],
});
const client = new Client({ name: "debug", version: "0" });
await client.connect(transport);

const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  return (r.content ?? []).filter((p) => p.type === "text").map((p) => p.text).join("\n");
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const findRef = (snap, re) => {
  for (const line of snap.split("\n")) {
    const m = line.match(/\[ref=(e\d+)\]/);
    if (m && re.test(line)) return m[1];
  }
  return null;
};

await call("browser_navigate", { url: "https://trace-lait.wall-street.cloud/trace-lait" });
await sleep(2000);
let snap = await call("browser_snapshot");
const userRef = findRef(snap, /Nom d'utilisateur|courriel|username/i);
const passRef = findRef(snap, /Mot de passe/i);
const btnRef = findRef(snap, /Se connecter/i);
console.log("APP FORM refs:", { userRef, passRef, btnRef });
await call("browser_type", { element: "username", ref: userRef, text: "medadmin", submit: false });
await call("browser_type", { element: "password", ref: passRef, text: "8o1QVtnREAyRz4AF", submit: false });
await call("browser_click", { element: "submit", ref: btnRef });
await sleep(4000);
snap = await call("browser_snapshot");
console.log("=== AFTER CLICK (Keycloak page) ===");
console.log(snap.split("\n").filter((l) => /\[ref=|Page URL|error|Error|invalide|message/i.test(l)).slice(0, 30).join("\n"));
await client.close().catch(() => {});
process.exit(0);
