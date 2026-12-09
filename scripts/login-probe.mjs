/* Probe: attempt one real login on the Trace-Lait UAT with a fresh isolated browser.
   Usage: node scripts/login-probe.js <user> <pass> */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [, , user, pass] = process.argv;
const URL = "https://trace-lait.wall-street.cloud/trace-lait";

const transport = new StdioClientTransport({
  command: "cmd",
  args: ["/c", "npx", "-y", "@playwright/mcp@latest", "--caps=devtools", "--isolated", "--headless", "--output-dir", "G:/WORK/PO_AGENT/artifacts/videos"],
});
const client = new Client({ name: "login-probe", version: "0" });
await client.connect(transport);

const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const texts = (r.content ?? []).filter((p) => p.type === "text").map((p) => p.text);
  return { isError: Boolean(r.isError), text: texts.join("\n") };
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findRef(snapshot, re) {
  const lines = snapshot.split("\n");
  for (const line of lines) {
    const m = line.match(/\[ref=(e\d+)\]/);
    if (m && re.test(line)) return m[1];
  }
  return null;
}

try {
  await call("browser_navigate", { url: URL });
  await sleep(1500);
  let snap = (await call("browser_snapshot")).text;

  // If Keycloak or a login route is separate, follow it.
  if (!/Mot de passe/i.test(snap)) {
    const linkRef = findRef(snap, /Se connecter|Connexion|login/i);
    if (linkRef) {
      await call("browser_click", { element: "login link", ref: linkRef });
      await sleep(1500);
      snap = (await call("browser_snapshot")).text;
    }
  }

  const userRef = findRef(snap, /Nom d'utilisateur|courriel|username|Identifiant/i);
  const passRef = findRef(snap, /Mot de passe/i);
  if (!userRef || !passRef) {
    console.log(`RESULT ${user}: NO_LOGIN_FORM`);
  } else {
    await call("browser_type", { element: "username field", ref: userRef, text: user, submit: false });
    await call("browser_type", { element: "password field", ref: passRef, text: pass, submit: false });
    const btnRef = findRef(snap, /Se connecter/i);
    await call("browser_click", { element: "Se connecter", ref: btnRef });
    await sleep(3500);
    snap = (await call("browser_snapshot")).text;
    const urlMatch = snap.match(/Page URL:\s*(\S+)/i);
    const pageUrl = urlMatch ? urlMatch[1] : "";
    if (/invalid|incorrect|invalide|échec|erreur|wrong/i.test(snap) && !/Tableau de bord|Déconnexion|Administrateur|DGPA|menu/i.test(snap)) {
      console.log(`RESULT ${user}: REJECTED (${pageUrl})`);
    } else if (/Déconnexion|Tableau de bord|bienvenue|Compte/i.test(snap)) {
      console.log(`RESULT ${user}: LOGIN_OK (${pageUrl})`);
    } else {
      const head = snap.split("\n").filter((l) => l.trim()).slice(0, 12).join(" | ").slice(0, 400);
      console.log(`RESULT ${user}: UNKNOWN (${pageUrl}) :: ${head}`);
    }
  }
} catch (e) {
  console.log(`RESULT ${user}: ERROR ${e.message}`);
} finally {
  await client.close().catch(() => {});
  process.exit(0);
}
