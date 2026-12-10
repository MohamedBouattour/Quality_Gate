import fs from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { authDir, config, videoDir } from "../config.js";
import { isAssertOp, type Step, type Target } from "./dsl.js";
import type { StepResult } from "./verdict.js";

const SCREENSHOT_DIR = () => path.join(config.artifactsDir, "screenshots");

let sharedBrowser: Browser | null = null;
export async function getBrowser(headed: boolean): Promise<Browser> {
  if (!sharedBrowser || !sharedBrowser.isConnected()) {
    sharedBrowser = await chromium.launch({ headless: !headed });
  }
  return sharedBrowser;
}
export async function closeBrowser(): Promise<void> {
  const b = sharedBrowser;
  sharedBrowser = null;
  await b?.close().catch(() => {});
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019\u201B`´]/g, "'")
    .replace(/[\u201C\u201D«»]/g, '"')
    .replace(/[\u00A0\u202F\u2009]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
/** Even looser: letters/digits only (ignores punctuation such as trailing "." or ":"). */
const loose = (s: string) => norm(s).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Poll `fn` until it returns a truthy value or the timeout elapses. */
export async function poll<T>(fn: () => Promise<T | null | false | undefined>, timeoutMs: number, everyMs = 200): Promise<T | null> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* page navigating — retry */
    }
    if (Date.now() >= end) return null;
    await sleep(everyMs);
  }
}

/** Candidate locators for a target, most precise first (resilient locator chain). */
export function locatorCandidates(page: Page, t: Target, fieldOp = false): Array<{ strategy: string; loc: Locator }> {
  const exact = t.exact ?? false;
  const out: Array<{ strategy: string; loc: Locator }> = [];
  const add = (strategy: string, loc: Locator) => out.push({ strategy, loc });
  const byRole = () => t.role && add(`role=${t.role}[name~"${t.name}"]`, page.getByRole(t.role as any, { name: t.name, exact }));
  const byLabel = () => add(`label~"${t.name}"`, page.getByLabel(t.name, { exact }));
  const byPlaceholder = () => add(`placeholder~"${t.name}"`, page.getByPlaceholder(t.name, { exact }));
  const byText = () => add(`text~"${t.name}"`, page.getByText(t.name, { exact }));
  const byTestId = () => add(`testid=${t.name}`, page.getByTestId(t.name));
  if (fieldOp) {
    // fill/select/check always target a form control: labels/placeholders beat generic text.
    byLabel(); byPlaceholder(); byRole(); byTestId();
    return out;
  }
  switch (t.by) {
    case "role": byRole(); byLabel(); byPlaceholder(); byText(); break;
    case "label": byLabel(); byPlaceholder(); byRole(); break;
    case "placeholder": byPlaceholder(); byLabel(); byRole(); break;
    case "testid": byTestId(); byLabel(); byRole(); break;
    default: byText(); byRole(); byLabel();
  }
  return out;
}

let snapSeq = 0;
/**
 * Last-resort resolver: find the smallest VISIBLE element whose normalised text/label contains the
 * (normalised) needle, tag it and return a locator. Survives accents, apostrophes, NBSP, punctuation,
 * truncated text and swapped name/role. `interactive` restricts to clickable/fillable elements.
 */
export async function snapLocator(page: Page, name: string, interactive: boolean): Promise<Locator | null> {
  const id = `po${++snapSeq}`;
  const needle = loose(name);
  if (needle.length < 2) return null;
  const ok = await page
    .evaluate(
      ({ needle, interactive, id }) => {
        const L = (s: string) =>
          s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019`´]/g, "'").replace(/[\u00A0\u202F]/g, " ")
            .toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
        const sel = interactive
          ? "a,button,input,select,textarea,label,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=combobox],summary"
          : "*";
        let best: Element | null = null;
        let bestLen = Infinity;
        for (const el of Array.from(document.querySelectorAll(sel))) {
          const r = (el as HTMLElement).getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || ["SCRIPT", "STYLE", "HTML", "BODY"].includes(el.tagName)) continue;
          const own = [(el as HTMLElement).innerText ?? "", el.getAttribute("aria-label") ?? "", el.getAttribute("placeholder") ?? "", el.getAttribute("title") ?? "", (el as HTMLInputElement).value ?? ""].join(" ");
          const t = L(own);
          if (t.includes(needle) && t.length < bestLen) {
            best = el;
            bestLen = t.length;
          }
        }
        if (!best) return false;
        best.setAttribute("data-po-snap", id);
        return true;
      },
      { needle, interactive, id }
    )
    .catch(() => false);
  return ok ? page.locator(`[data-po-snap="${id}"]`) : null;
}

export interface Resolved {
  loc: Locator;
  strategy: string;
  matches: number;
}

export async function resolveTarget(page: Page, t: Target, timeoutMs: number, fieldOp = false, interactive = false): Promise<Resolved | null> {
  return poll(async () => {
    for (const c of locatorCandidates(page, t, fieldOp)) {
      const n = await c.loc.count();
      if (n > 0) {
        const loc = c.loc.nth(t.nth ?? 0);
        return { loc, strategy: c.strategy, matches: n } as Resolved;
      }
    }
    return null;
  }, timeoutMs).then(async (hit) => {
    if (hit) return hit;
    // accent/quote/punctuation-insensitive fallback
    const snapped = await snapLocator(page, t.name, interactive);
    return snapped ? ({ loc: snapped, strategy: `snap~"${t.name}"`, matches: 1 } as Resolved) : null;
  });
}

export interface ScenarioSession {
  context: BrowserContext;
  page: Page;
  consoleErrors: string[];
  serverErrors: string[];
  videoDest: string;
  close: () => Promise<void>;
}

/** Isolated browser context per scenario (fresh cookies/storage; optional cached auth state). */
export async function openSession(scenarioId: string, personaKey: string, headed: boolean, useAuthCache: boolean): Promise<ScenarioSession> {
  const browser = await getBrowser(headed);
  await fs.mkdir(videoDir, { recursive: true });
  const stateFile = path.join(authDir, `${personaKey}.json`);
  const hasState = useAuthCache && (await fs.stat(stateFile).then(() => true, () => false));
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } },
    ...(hasState ? { storageState: stateFile } : {}),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(config.stepTimeoutMs);
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.length < 20 && consoleErrors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => consoleErrors.length < 20 && consoleErrors.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on("response", (r) => r.status() >= 500 && serverErrors.length < 20 && serverErrors.push(`${r.status()} ${r.request().method()} ${r.url().slice(0, 140)}`));
  const videoDest = path.join(videoDir, `${scenarioId}.webm`);
  return {
    context,
    page,
    consoleErrors,
    serverErrors,
    videoDest,
    close: async () => {
      const video = page.video();
      await context.close().catch(() => {});
      try {
        if (video) await video.saveAs(videoDest);
        await video?.delete();
      } catch {
        /* video is best effort */
      }
    },
  };
}

export async function saveAuthState(session: ScenarioSession, personaKey: string): Promise<void> {
  await fs.mkdir(authDir, { recursive: true });
  await session.context.storageState({ path: path.join(authDir, `${personaKey}.json`) });
}

export function resolveUrl(base: string, value: string): string {
  try {
    return new URL(value, base.endsWith("/") ? base : base + "/").toString();
  } catch {
    return value;
  }
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("domcontentloaded", { timeout: 3000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
}

const trunc = (s: string, n = 240) => (s.length > n ? s.slice(0, n) + "…" : s);

function describeTarget(t?: Target): string {
  return t ? `${t.role ?? t.by} "${t.name}"` : "page";
}

/**
 * Generic deterministic executor: maps ONE validated DSL step to Playwright calls.
 * Never throws; returns a StepResult. No fixed sleeps — only auto-wait/polling.
 */
export async function executeStep(page: Page, step: Step, baseUrl: string, scenarioId: string): Promise<StepResult> {
  const kind: StepResult["kind"] = step.op === "checkpoint" ? "control" : isAssertOp(step.op) ? "assert" : "action";
  const base: StepResult = {
    stepId: step.id,
    op: step.op,
    kind,
    description: step.description,
    ok: true,
    acId: step.acId,
    severity: step.severity,
    message: "ok",
  };
  const T = config.stepTimeoutMs;
  const fail = async (message: string, expected?: string, actual?: string): Promise<StepResult> => {
    let screenshot: string | undefined;
    try {
      await fs.mkdir(SCREENSHOT_DIR(), { recursive: true });
      screenshot = `${scenarioId}-${step.id}-fail.png`;
      await page.screenshot({ path: path.join(SCREENSHOT_DIR(), screenshot) });
    } catch {
      screenshot = undefined;
    }
    return { ...base, ok: false, message, expected, actual: actual ?? message, screenshot, pageUrl: safeUrl(page) };
  };
  const done = (message: string, extra: Partial<StepResult> = {}): StepResult => ({ ...base, message, pageUrl: safeUrl(page), ...extra });

  try {
    if (step.op === "checkpoint") return done("checkpoint");

    if (step.op === "goto") {
      await page.goto(resolveUrl(baseUrl, step.value ?? ""), { waitUntil: "domcontentloaded", timeout: 20_000 });
      await settle(page);
      return done(`navigated to ${page.url()}`);
    }

    if (step.op === "expectUrl") {
      const want = step.url ?? "";
      const re = /^\/(.+)\/$/.exec(want);
      const test = (u: string) => (re ? new RegExp(re[1]).test(u) : u.includes(want));
      const ok = await poll(async () => test(page.url()), T);
      return ok ? done(`url matches ${want}`, { expected: `URL matches ${want}`, actual: page.url() }) : fail(`URL mismatch`, `URL matches ${want}`, page.url());
    }

    if (step.op === "press" && !step.target) {
      await page.keyboard.press(step.value ?? "Enter");
      await settle(page);
      return done(`pressed ${step.value}`);
    }

    if (step.op === "expectText" && !step.target) {
      const want = norm(step.value ?? "");
      let last = "";
      const ok = await poll(async () => {
        last = norm(await page.locator("body").innerText());
        return step.match === "equals" ? last === want : last.includes(want) || loose(last).includes(loose(want));
      }, T);
      return ok ? done(`page text contains "${step.value}"`, { expected: `page contains "${step.value}"`, actual: "found" }) : fail(`text not found on page`, `page contains "${step.value}"`, `not found; page text starts: ${trunc(last, 160)}`);
    }

    const t = step.target!;
    const isNegative = step.op === "expectHidden";
    const resolved = await resolveTarget(page, t, isNegative ? 600 : T, step.op === "fill" || step.op === "select" || step.op === "check", ["fill", "select", "check", "click", "press"].includes(step.op));
    if (!resolved) {
      if (isNegative) return done(`${describeTarget(t)} absent`, { expected: `${describeTarget(t)} hidden`, actual: "not present" });
      if (step.op === "expectCount" && step.count === 0) return done(`count 0`, { expected: "count 0", actual: "0" });
      return fail(`element not found: ${describeTarget(t)}`, `${describeTarget(t)} present`, `element not found: ${describeTarget(t)}`);
    }
    const { loc, strategy, matches } = resolved;
    const via = ` [${strategy}${matches > 1 ? `, ${matches} matches` : ""}]`;

    if (["fill", "click", "select", "check"].includes(step.op)) {
      // Fail fast (and tell the brain why) instead of burning the full auto-wait on a disabled control.
      const enabled = await poll(() => loc.isEnabled(), 1500);
      if (!enabled) {
        const hint = await page.locator("[role=alert],.error,[class*=error],[class*=hint],small").allInnerTexts().catch(() => []);
        return fail(
          `element is disabled: ${describeTarget(t)}${hint.length ? ` (page hints: ${hint.slice(0, 3).join(" | ").slice(0, 160)})` : ""}. A required field or selection is probably missing.`,
          `${describeTarget(t)} enabled`,
          "disabled"
        );
      }
    }

    switch (step.op) {
      case "fill": {
        await loc.fill(step.value ?? "", { timeout: T });
        const picked = await pickAutocompleteOption(page, loc, step.value ?? "");
        return done(`filled ${describeTarget(t)}${picked ? ` and picked option "${picked}"` : ""}${via}`);
      }
      case "click":
        await loc.click({ timeout: T });
        await settle(page);
        return done(`clicked ${describeTarget(t)}${via}`);
      case "check":
        await loc.setChecked(step.checked ?? true, { timeout: T });
        return done(`set ${describeTarget(t)} checked=${step.checked ?? true}${via}`);
      case "select":
        if (!(await loc.evaluate((el) => el.tagName === "SELECT").catch(() => false))) {
          // custom combobox / autocomplete: type, then click the matching option
          await loc.fill(step.value ?? "", { timeout: T });
          const picked = await pickAutocompleteOption(page, loc, step.value ?? "");
          return picked ? done(`picked "${picked}" in ${describeTarget(t)}${via}`) : fail(`no option matching "${step.value}" in ${describeTarget(t)}`, `option "${step.value}"`, "no matching option");
        }
        try {
          await loc.selectOption({ label: step.value ?? "" }, { timeout: T });
        } catch {
          await loc.selectOption(step.value ?? "", { timeout: T });
        }
        return done(`selected "${step.value}" in ${describeTarget(t)}${via}`);
      case "press":
        await loc.press(step.value ?? "Enter", { timeout: T });
        await settle(page);
        return done(`pressed ${step.value} on ${describeTarget(t)}${via}`);
      case "expectVisible": {
        const ok = await poll(() => loc.isVisible(), T);
        return ok ? done(`${describeTarget(t)} visible${via}`, { expected: `${describeTarget(t)} visible`, actual: "visible" }) : fail(`${describeTarget(t)} exists but is not visible`, `${describeTarget(t)} visible`, "present but hidden");
      }
      case "expectHidden": {
        const ok = await poll(async () => !(await loc.isVisible()), T);
        return ok ? done(`${describeTarget(t)} hidden`, { expected: `${describeTarget(t)} hidden`, actual: "hidden" }) : fail(`${describeTarget(t)} is still visible`, `${describeTarget(t)} hidden`, "still visible");
      }
      case "expectText": {
        const want = norm(step.value ?? "");
        let last = "";
        const ok = await poll(async () => {
          last = norm((await loc.innerText({ timeout: 1000 }).catch(() => "")) || (await loc.inputValue({ timeout: 500 }).catch(() => "")));
          return step.match === "equals" ? last === want : last.includes(want) || loose(last).includes(loose(want));
        }, T);
        if (!ok) {
          // A control (input/select/textarea) can never "contain" a message: fall back to page text.
          const isControl = await loc.evaluate((el) => ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)).catch(() => false);
          if (isControl && norm(await page.locator("body").innerText().catch(() => "")).includes(want)) {
            return done(`text found on page (target was a form control)${via}`, { expected: `page contains "${step.value}"`, actual: "found on page" });
          }
        }
        return ok ? done(`${describeTarget(t)} text ok${via}`, { expected: `${describeTarget(t)} ${step.match ?? "contains"} "${step.value}"`, actual: trunc(last) }) : fail(`text mismatch on ${describeTarget(t)}`, `${describeTarget(t)} ${step.match ?? "contains"} "${step.value}"`, `got "${trunc(last)}"`);
      }
      case "expectValue": {
        let last = "";
        const ok = await poll(async () => ((last = await loc.inputValue({ timeout: 1000 })), last === (step.value ?? "")), T);
        return ok ? done(`value ok${via}`, { expected: `value "${step.value}"`, actual: last }) : fail(`value mismatch`, `value "${step.value}"`, `got "${trunc(last)}"`);
      }
      case "expectEnabled": {
        const want = step.enabled ?? true;
        const ok = await poll(async () => (await loc.isEnabled()) === want, T);
        return ok ? done(`${describeTarget(t)} enabled=${want}`, { expected: `enabled=${want}`, actual: String(want) }) : fail(`enabled state mismatch`, `enabled=${want}`, `enabled=${!want}`);
      }
      case "expectCount": {
        const cands = locatorCandidates(page, t);
        let n = matches;
        const ok = await poll(async () => ((n = await cands[0].loc.count()), n === step.count), T);
        return ok ? done(`count ${n}`, { expected: `count ${step.count}`, actual: String(n) }) : fail(`count mismatch`, `count ${step.count}`, `count ${n}`);
      }
      default:
        return fail(`unsupported op ${step.op}`);
    }
  } catch (err) {
    const msg = (err as Error).message.split("\n")[0];
    return fail(trunc(msg, 200), undefined, trunc(msg, 200));
  }
}

/** For ARIA autocomplete comboboxes: wait for the listbox and click the best-matching option. */
async function pickAutocompleteOption(page: Page, loc: Locator, value: string): Promise<string | null> {
  const isCombo = await loc
    .evaluate((el) => el.getAttribute("role") === "combobox" || el.hasAttribute("aria-autocomplete") || el.hasAttribute("list"))
    .catch(() => false);
  if (!isCombo) return null;
  const opts = page.locator("[role=option]:visible");
  const appeared = await poll(async () => (await opts.count()) > 0, 3000);
  if (!appeared) return null;
  const texts = await opts.allInnerTexts();
  const want = loose(value);
  let idx = texts.findIndex((t) => loose(t).includes(want));
  if (idx < 0) idx = texts.findIndex((t) => want.split(" ").some((w) => w.length > 2 && loose(t).includes(w)));
  if (idx < 0) idx = 0; // nothing matches: first suggestion, reported in the step message
  await opts.nth(idx).click({ timeout: 3000 });
  return texts[idx].replace(/\s+/g, " ").trim().slice(0, 80);
}

function safeUrl(page: Page): string | undefined {
  try {
    return page.url();
  } catch {
    return undefined;
  }
}
