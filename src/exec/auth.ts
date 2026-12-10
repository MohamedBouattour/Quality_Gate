import type { Page } from "playwright";
import { config } from "../config.js";
import type { Persona } from "../types.js";
import { poll, resolveUrl, saveAuthState, type ScenarioSession } from "./driver.js";

export interface LoginOutcome {
  ok: boolean;
  loggedIn: boolean;
  message: string;
}

const SUBMIT_RE = /connexion|se connecter|login|log in|sign in|valider|entrer|continuer|submit/i;

/**
 * Deterministic generic login (no LLM): username = first visible text-like input,
 * password = visible password input, submit = submit button / matching button / Enter.
 * Reuses cached storageState: if the login form is not shown, we are already in.
 */
export async function ensureLoggedIn(session: ScenarioSession, persona: Persona, personaKey: string): Promise<LoginOutcome> {
  const { page } = session;
  await page.goto(resolveUrl(config.appBaseUrl, ""), { waitUntil: "domcontentloaded", timeout: 30_000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});

  if (!persona.email) return { ok: true, loggedIn: false, message: "anonymous persona — no login" };

  const pwd = page.locator("input[type=password]:visible").first();
  const showsForm = await poll(async () => (await pwd.count()) > 0, 5000);
  if (!showsForm) return { ok: true, loggedIn: true, message: "no login form shown (session reused)" };

  const user = await findUserInput(page);
  if (!user) return { ok: false, loggedIn: false, message: "login form: no username field found" };
  await user.fill(persona.email);
  await pwd.fill(persona.password);

  const submit = page.locator("button[type=submit]:visible, input[type=submit]:visible").first();
  if (await submit.count()) await submit.click().catch(() => {});
  else {
    const byName = page.getByRole("button", { name: SUBMIT_RE }).first();
    if (await byName.count()) await byName.click().catch(() => {});
    else await pwd.press("Enter");
  }

  const gone = await poll(async () => (await page.locator("input[type=password]:visible").count()) === 0, 12_000, 300);
  if (!gone) {
    const alert = await page.locator('[role=alert],.error,[class*=error]').first().innerText({ timeout: 500 }).catch(() => "");
    return { ok: false, loggedIn: false, message: `login did not complete${alert ? `: ${alert.slice(0, 120)}` : ""}` };
  }
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
  await saveAuthState(session, personaKey).catch(() => {});
  return { ok: true, loggedIn: true, message: "logged in" };
}

async function findUserInput(page: Page) {
  const prefs = [
    'input[autocomplete=username]:visible',
    'input[name*=user i]:visible, input[id*=user i]:visible, input[name*=login i]:visible, input[id*=login i]:visible',
    'input[type=email]:visible',
    'input[type=text]:visible, input:not([type]):visible',
  ];
  for (const q of prefs) {
    const l = page.locator(q).first();
    if (await l.count()) return l;
  }
  return null;
}
