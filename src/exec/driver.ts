import fs from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { authDir, config, videoDir } from "../config.js";
import { isAssertOp, type Step, type Target } from "./dsl.js";
import type { StepResult } from "./verdict.js";
import { OVERLAY_INIT_SCRIPT, caption, highlight, humanPause, isTypable, pointAt, tone } from "./humanize.js";
import { startScreencast } from "./liveStream.js";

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

/**
 * Deterministic "what did the page say instead?": the visible line most similar to `want`
 * (word overlap, accent/punctuation-insensitive). Only a HINT for the diagnosis brain and the
 * report — never a pass on its own (similar words can mean the opposite: "acceptée" / "refusée").
 */
export function closestText(want: string, pageText: string, minScore = 0.35): { text: string; score: number } | null {
  const words = (s: string) => loose(s).split(" ").filter((w) => w.length > 1);
  const target = new Set(words(want));
  if (!target.size) return null;
  let best: { text: string; score: number } | null = null;
  for (const raw of pageText.split(/\n+/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (line.length < 3 || line.length > 300) continue;
    const ws = new Set(words(line));
    if (!ws.size) continue;
    let common = 0;
    for (const w of ws) if (target.has(w)) common++;
    const score = (2 * common) / (ws.size + target.size); // Dice coefficient
    if (score >= minScore && (!best || score > best.score)) best = { text: line, score: Math.round(score * 100) / 100 };
  }
  return best;
}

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
        let idx = t.nth ?? 0;
        if (t.nth === undefined && n > 1) {
          // Several matches (e.g. same label in a hidden tab and the active one): prefer a visible one.
          for (let i = 0; i < Math.min(n, 10); i++) {
            if (await c.loc.nth(i).isVisible().catch(() => false)) {
              idx = i;
              break;
            }
          }
        }
        return { loc: c.loc.nth(idx), strategy: c.strategy, matches: n } as Resolved;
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
    deviceScaleFactor: 2, // 2x raster for screenshots + screencast: crisp text/icons when shown on large screens
    recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } },
    ...(hasState ? { storageState: stateFile } : {}),
  });
  // tsx/esbuild (keepNames) wraps named helpers inside page.evaluate callbacks in `__name(...)`, which does
  // not exist in the browser: every such evaluate threw "ReferenceError: __name is not defined" (silently, via .catch).
  await context.addInitScript("globalThis.__name = globalThis.__name || ((fn) => fn);");
  // Training-video mode: visible cursor/caption overlay, recorded in the video and the live stream.
  if (config.humanMode) await context.addInitScript(OVERLAY_INIT_SCRIPT);
  const page = await context.newPage();
  page.setDefaultTimeout(config.stepTimeoutMs);
  // Real-time video for the dashboard's live preview (MJPEG at /api/live/stream).
  const stopScreencast = await startScreencast(page);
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
      await stopScreencast();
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
  if (!config.humanMode || step.op === "checkpoint") return executeStepCore(page, step, baseUrl, scenarioId);
  // Human-like mode: caption the step, then show its outcome on the highlighted element before moving on.
  await caption(page, step.op.replace(/^expect/, "check ").toUpperCase(), step.description);
  const r = await executeStepCore(page, step, baseUrl, scenarioId);
  if (step.target) await tone(page, r.ok ? "ok" : "ko");
  await humanPause();
  if (isAssertOp(step.op)) await humanPause();
  await highlight(page, null);
  return r;
}

async function executeStepCore(page: Page, step: Step, baseUrl: string, scenarioId: string): Promise<StepResult> {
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
      if (ok) return done(`page text contains "${step.value}"`, { expected: `page contains "${step.value}"`, actual: "found" });
      const raw = await page.locator("body").innerText().catch(() => "");
      const near = closestText(step.value ?? "", raw);
      return fail(
        `text not found on page${near ? ` (closest: "${trunc(near.text, 120)}")` : ""}`,
        `page contains "${step.value}"`,
        near ? `not found; closest text on page: "${trunc(near.text, 200)}"` : `not found; page text starts: ${trunc(last, 160)}`
      );
    }

    if (step.op === "expectNoText") {
      // Give the page time to react (async submit / toast), then require the text to stay absent.
      const want = norm(step.value ?? "");
      await settle(page);
      const appeared = await poll(async () => {
        const body = norm(await page.locator("body").innerText());
        return body.includes(want) || loose(body).includes(loose(want));
      }, 1500);
      return appeared
        ? fail(`text "${step.value}" is shown but must not be`, `page does NOT contain "${step.value}"`, `"${step.value}" is displayed`)
        : done(`page does not contain "${step.value}"`, { expected: `page does NOT contain "${step.value}"`, actual: "absent" });
    }

    const t = step.target!;
    const isNegative = step.op === "expectHidden";
    const resolved = await resolveTarget(page, t, isNegative ? 600 : T, step.op === "fill" || step.op === "select" || step.op === "check", ["fill", "select", "check", "click", "press"].includes(step.op));
    if (!resolved) {
      // The text is what matters, not the container: small models invent containers ("alert_message", "body").
      if (step.op === "expectText" && step.value?.trim()) {
        const r = await executeStepCore(page, { ...step, target: undefined }, baseUrl, scenarioId);
        return { ...r, message: `${r.message} (container ${describeTarget(t)} not found, searched the whole page)` };
      }
      if (isNegative) return done(`${describeTarget(t)} absent`, { expected: `${describeTarget(t)} hidden`, actual: "not present" });
      if (step.op === "expectCount" && step.count === 0) return done(`count 0`, { expected: "count 0", actual: "0" });
      return fail(`element not found: ${describeTarget(t)}`, `${describeTarget(t)} present`, `element not found: ${describeTarget(t)}`);
    }
    let { loc } = resolved;
    const { strategy, matches } = resolved;
    let via = ` [${strategy}${matches > 1 ? `, ${matches} matches` : ""}]`;

    if (["fill", "click", "select", "check", "press"].includes(step.op)) {
      // The element is in the DOM but may sit in a collapsed <details>/accordion or an inactive tab:
      // open it instead of burning the whole auto-wait on an element that can never become visible.
      const vis = await ensureVisible(loc, T);
      if (vis.opened.length) via += ` (opened: ${vis.opened.join(", ")})`;
      if (!vis.ok) {
        return fail(
          `element is hidden: ${describeTarget(t)} exists on the page but is not visible${vis.opened.length ? ` even after opening ${vis.opened.join(", ")}` : ""} (collapsed section, inactive tab or not yet shown?)`,
          `${describeTarget(t)} visible`,
          "present but hidden"
        );
      }
    }

    if (step.op === "fill" || (step.op === "select" && !(await loc.evaluate((el) => el.tagName === "SELECT").catch(() => false)))) {
      // The label may resolve to a wrapper (label/div) rather than the control itself: retarget to the control inside.
      const editable = await loc.isEditable().catch(() => null);
      if (editable === null) {
        const inner = loc.locator('input:not([type=hidden]), textarea, select, [contenteditable=""], [contenteditable="true"]').first();
        if ((await inner.count().catch(() => 0)) > 0) {
          loc = inner;
          via += " (inner control)";
        }
      } else if (!editable && step.op === "fill" && (await loc.isEnabled().catch(() => false))) {
        return fail(`field is read-only: ${describeTarget(t)} cannot be typed into (picker or computed field?)`, `${describeTarget(t)} editable`, "read-only");
      }
    }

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

    // Human-like mode: glide the visible cursor onto the element (actions and targeted checks alike).
    if (config.humanMode && step.op !== "expectHidden" && step.op !== "expectCount") await pointAt(page, loc);

    switch (step.op) {
      case "fill": {
        if (config.humanMode && (await isTypable(loc))) {
          await loc.click({ timeout: T });
          await loc.fill("", { timeout: T });
          await loc.pressSequentially(step.value ?? "", { delay: 45 + Math.round(Math.random() * 45), timeout: Math.max(T, 200 * (step.value?.length ?? 0)) });
        } else {
          await loc.fill(step.value ?? "", { timeout: T });
        }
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
    const raw = (err as Error).message.split("\n")[0];
    // Name the element: "locator.fill: Timeout 8000ms exceeded." alone says nothing about what failed.
    const msg = step.target ? `${raw} (${step.op} on ${describeTarget(step.target)})` : raw;
    return fail(trunc(msg, 200), undefined, trunc(msg, 200));
  }
}

/**
 * Open what hides `loc`: closed <details> ancestors, collapsed panels whose toggle has aria-expanded=false
 * and inactive tab panels (aria-controls). Returns the labels of what was opened.
 */
async function revealHidden(loc: Locator): Promise<string[]> {
  return loc
    .evaluate((el) => {
      const opened: string[] = [];
      const label = (e: Element) =>
        ((e as HTMLElement).innerText || e.getAttribute("aria-label") || e.tagName.toLowerCase()).replace(/\s+/g, " ").trim().slice(0, 60);
      const toggles = Array.from(document.querySelectorAll("[aria-controls]"));
      for (let a: Element | null = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (a instanceof HTMLDetailsElement && !a.open) {
          const summary = a.querySelector(":scope > summary") as HTMLElement | null;
          summary?.click(); // fires the app's toggle handlers
          if (!a.open) a.open = true; // summary click was intercepted: open it directly
          opened.push(summary ? label(summary) : "details");
          continue;
        }
        if (!a.id) continue;
        const toggle = toggles.find((t) => (t.getAttribute("aria-controls") ?? "").split(/\s+/).includes(a!.id));
        if (toggle && (toggle.getAttribute("aria-expanded") === "false" || toggle.getAttribute("aria-selected") === "false")) {
          (toggle as HTMLElement).click();
          opened.push(label(toggle));
        }
      }
      return opened;
    })
    .catch(() => [] as string[]);
}

/** Make `loc` visible: reveal collapsed containers if needed, then wait (bounded) for it to show. */
async function ensureVisible(loc: Locator, timeoutMs: number): Promise<{ ok: boolean; opened: string[] }> {
  if (await loc.isVisible().catch(() => false)) return { ok: true, opened: [] };
  const opened = await revealHidden(loc);
  const ok = Boolean(await poll(() => loc.isVisible(), timeoutMs));
  return { ok, opened };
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
