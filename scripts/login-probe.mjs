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

function findRef(snapshot, re, kind) {
  const lines = snapshot.split("\n");
  if (kind) {
    for (const line of lines) {
      const m = line.match(/\[ref=(e\d+)\]/);
      if (m && line.includes(kind) && re.test(line)) return m[1];
    }
  }
  for (const line of lines) {
    const m = line.match(/\[ref=(e\d+)\]/);
    if (m && re.test(line)) return m[1];
  }
  return null;
}

function pageUrlOf(snapshot) {
  return snapshot.match(/Page URL:\s*(\S+)/i)?.[1] ?? "";
}

try {
  await call("browser_navigate", { url: URL });
  await sleep(2000);

  // The app login page forwards to the Keycloak-hosted form; credentials may need
  // to be entered again there. Loop: fill + submit, then check where we landed.
  let outcome = "TIMEOUT";
  let snap = "";
  let url = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    snap = (await call("browser_snapshot")).text;
    url = pageUrlOf(snap);
    if (!/auth\/realms|openid-connect/i.test(url) && !/Mot de passe/i.test(snap)) {
      outcome = "LOGIN_OK"; // already on the app, no login form visible
      break;
    }
    const userRef = findRef(snap, /Nom d'utilisateur|courriel|username/i, "textbox");
    const passRef = findRef(snap, /Mot de passe/i, "textbox");
    if (!userRef || !passRef) { outcome = "NO_LOGIN_FORM"; break; }
    await call("browser_type", { element: "username field", target: userRef, text: user, submit: false });
    await call("browser_type", { element: "password field", target: passRef, text: pass, submit: false });
    const btnRef = findRef(snap, /Se connecter|Connexion|Sign in/i, "button");
    if (!btnRef) { outcome = "NO_SUBMIT_BUTTON"; break; }
    await call("browser_click", { element: "submit button", target: btnRef });

    for (let i = 0; i < 4; i++) {
      await sleep(2000);
      snap = (await call("browser_snapshot")).text;
      url = pageUrlOf(snap);
      const onApp = !/auth\/realms|openid-connect/i.test(url) && /\/trace-lait/i.test(url);
      if (onApp) {
        outcome = /Nom d'utilisateur/i.test(snap) && /Mot de passe/i.test(snap) ? "STILL_ON_FORM" : "LOGIN_OK";
        break;
      }
      const formError = /identifiants?\s+invalide|invalid\s+username|invalid\s+password|invalid.*credentials/i.test(snap);
      if (formError) { outcome = "REJECTED"; break; }
    }
    if (outcome !== "TIMEOUT") break;
    // else: we're on another login form (Keycloak) — loop fills it again.
  }
  if (outcome === "TIMEOUT") {
    outcome = /Déconnexion|Se déconnecter|Tableau de bord/i.test(snap) ? "LOGIN_OK" : "REJECTED";
  }
  const head = snap.split("\n").filter((l) => l.trim()).slice(0, 8).join(" | ").slice(0, 250);
  console.log(`RESULT ${user}: ${outcome} url=${url.slice(0, 90)} :: ${head}`);
} catch (e) {
  console.log(`RESULT ${user}: ERROR ${e.message}`);
} finally {
  await client.close().catch(() => {});
  process.exit(0);
}
