import fs from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright";
import { config } from "../config.js";
import { emitEvent } from "../events.js";
import { chatSafe } from "../llm/ollama.js";
import { closeBrowser, openSession, resolveUrl } from "../exec/driver.js";
import { ensureLoggedIn } from "../exec/auth.js";
import { observePage } from "../exec/observe.js";
import type { UsersFile } from "../types.js";
import { collectSignals, scoreQuality, type QualityScore, type QualitySignals } from "./quality.js";

export interface DiscoveredScreen {
  url: string;
  path: string;
  title: string;
  headings: string[];
  alerts: string[];
  /** "role:name" of the visible interactive elements (compact). */
  controls: string[];
  textSnippet: string;
  via: string;
  /** Local-LLM description grounded on the spec (fallback: deterministic). */
  description: string;
  /** Measured in the browser while the screen was open (phone/tablet/desktop viewports). */
  signals?: QualitySignals;
  accessibility?: QualityScore;
  responsive?: QualityScore;
}

export interface PersonaDiscovery {
  email: string;
  loggedIn: boolean;
  loginMessage: string;
  landing: string;
  screens: DiscoveredScreen[];
}

export interface Discovery {
  generatedAt: string;
  appBaseUrl: string;
  personas: Record<string, PersonaDiscovery>;
}

const discoveryFile = () => path.join(config.artifactsDir, "discovery.json");

export async function loadDiscovery(): Promise<Discovery | null> {
  try {
    return JSON.parse(await fs.readFile(discoveryFile(), "utf8")) as Discovery;
  } catch {
    return null;
  }
}

const log = (message: string) => emitEvent({ type: "log", message, at: new Date().toISOString() });

/** Never click anything that could mutate data or end the session during read-only discovery. */
const UNSAFE_RE =
  /d[ée]connexion|logout|sign.?out|supprim|delete|remove|annul|cancel|valid|envoy|send|submit|enregistr|save|export|t[ée]l[ée]charg|download|import|rejet|refus|approuv|exp[ée]di|confirm|cr[ée]er|ajout|add\b|nouveau|new\b|reset|r[ée]initial/i;

function screenKey(p: { url: string; headings: string[]; title: string }): string {
  try {
    const u = new URL(p.url);
    return `${u.pathname}${u.hash}|${p.headings[0] ?? p.title}`.toLowerCase();
  } catch {
    return p.url;
  }
}

/** Keyword-selected excerpts of the (simplified) spec relevant to a screen — keeps local prompts small. */
export function relevantSpec(spec: string, keywords: string[], maxChars = 3000): string {
  const words = [...new Set(keywords.join(" ").toLowerCase().match(/[\p{L}]{5,}/gu) ?? [])];
  if (!words.length) return "";
  const chunks: string[] = [];
  const lines = spec.split("\n");
  for (let i = 0; i < lines.length; i += 12) chunks.push(lines.slice(i, i + 12).join("\n"));
  const scored = chunks
    .map((c, idx) => {
      const lc = c.toLowerCase();
      return { c, idx, score: words.reduce((n, w) => n + (lc.includes(w) ? 1 : 0), 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  let out = "";
  for (const x of scored) {
    if (out.length + x.c.length > maxChars) break;
    out += x.c + "\n---\n";
  }
  return out;
}

async function collectNav(page: Page, origin: string): Promise<{ links: Array<{ href: string; name: string }>; clicks: string[] }> {
  await page.evaluate("window.__name = window.__name || ((f) => f)");
  const res = (await page.evaluate((org) => {
    const vis = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el as HTMLElement).visibility !== "hidden";
    };
    const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    const links: Array<{ href: string; name: string }> = [];
    for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
      if (!vis(a)) continue;
      try {
        const u = new URL(a.href, location.href);
        if (u.origin !== org || /^(mailto|tel|javascript)/i.test(a.getAttribute("href") ?? "")) continue;
        if (/\.(pdf|zip|xlsx?|csv|docx?|png|jpe?g)$/i.test(u.pathname)) continue;
        links.push({ href: u.href.split("#")[0] + (u.hash.startsWith("#/") ? u.hash : ""), name: clean(a.textContent) || clean(a.getAttribute("aria-label")) });
      } catch {
        /* ignore */
      }
    }
    const clicks = Array.from(document.querySelectorAll<HTMLElement>("[role=tab],[role=menuitem],nav button,[role=navigation] button"))
      .filter(vis)
      .map((e) => clean(e.textContent) || clean(e.getAttribute("aria-label")))
      .filter(Boolean);
    return { links, clicks };
  }, origin)) as { links: Array<{ href: string; name: string }>; clicks: string[] };
  return res;
}

async function snapshot(page: Page, via: string): Promise<DiscoveredScreen> {
  const o = await observePage(page);
  let p = "/";
  try {
    const u = new URL(o.url);
    p = u.pathname + u.hash;
  } catch {
    /* keep */
  }
  return {
    url: o.url,
    path: p,
    title: o.title,
    headings: o.headings,
    alerts: o.alerts,
    controls: o.elements.map((e) => `${e.role}:${e.name}${e.flags.includes("disabled") ? " (disabled)" : ""}`).slice(0, 40),
    textSnippet: o.textSnippet.slice(0, 700),
    via,
    description: "",
    signals: await collectSignals(page).catch(() => undefined),
  };
}

function fallbackDescription(s: DiscoveredScreen): string {
  const h = s.headings.slice(0, 3).join(" / ") || s.title || s.path;
  const btn = s.controls.filter((c) => c.startsWith("button:")).slice(0, 5).map((c) => c.slice(7)).join(", ");
  return `Screen "${h}" at ${s.path}.${btn ? ` Actions: ${btn}.` : ""}`;
}

async function describeScreen(s: DiscoveredScreen, personaKey: string, personaDesc: string, spec: string, signal?: AbortSignal): Promise<string> {
  const excerpt = relevantSpec(spec, [...s.headings, s.title, ...s.controls.slice(0, 12)]);
  const prompt = `Describe this application screen for a QA engineer in 2-3 sentences (purpose, what the user can read/do, notable fields/buttons/states).
Use the SPEC EXCERPTS only to name the feature / user story / business terms correctly; do not invent behaviour not visible on screen.
Write in French when the screen text is French. Plain text, no markdown.

ROLE: ${personaKey}${personaDesc ? ` — ${personaDesc}` : ""}
URL PATH: ${s.path}
TITLE: ${s.title}
HEADINGS: ${s.headings.join(" | ")}
MESSAGES: ${s.alerts.join(" | ")}
CONTROLS: ${s.controls.join("; ")}
VISIBLE TEXT: ${s.textSnippet}

SPEC EXCERPTS:
${excerpt || "(none matched)"}`;
  try {
    const { content } = await chatSafe([{ role: "user", content: prompt }], [], { phase: "plan", think: false, numPredict: 400, signal });
    return content.trim().replace(/\s+/g, " ").slice(0, 700) || fallbackDescription(s);
  } catch (err) {
    if (signal?.aborted) throw err;
    return fallbackDescription(s);
  }
}

export interface DiscoverOpts {
  headed?: boolean;
  signal?: AbortSignal;
  /** Persona keys to crawl; default = every persona in users.json. */
  personas?: string[];
  maxPagesPerPersona?: number;
  /** Simplified spec text used to ground local descriptions. */
  spec?: string;
}

/**
 * Read-only discovery: log in with every account, walk the reachable screens (links + tabs/menu),
 * and have the local LLM describe each one using the spec for vocabulary. Saves artifacts/discovery.json.
 */
export async function discoverApp(users: UsersFile, opts: DiscoverOpts = {}): Promise<Discovery> {
  const spec = opts.spec ?? "";
  const maxPages = opts.maxPagesPerPersona ?? config.discoveryMaxPages;
  const keys = (opts.personas?.length ? opts.personas : Object.keys(users.roles)).filter((k) => users.roles[k]);
  const out: Discovery = { generatedAt: new Date().toISOString(), appBaseUrl: config.appBaseUrl, personas: {} };
  const origin = new URL(config.appBaseUrl).origin;

  for (const key of keys) {
    if (opts.signal?.aborted) break;
    const persona = users.roles[key];
    await log(`Discovery: ${key} — logging in…`);
    const session = await openSession(`DISCOVER-${key}`, key, opts.headed ?? false, true);
    const entry: PersonaDiscovery = { email: persona.email ? String(persona.email) : "", loggedIn: false, loginMessage: "", landing: "", screens: [] };
    out.personas[key] = entry;
    try {
      const login = await ensureLoggedIn(session, persona, key);
      entry.loggedIn = login.loggedIn;
      entry.loginMessage = login.message;
      if (!login.ok) {
        await log(`Discovery: ${key} — ${login.message}; skipped`);
        continue;
      }
      const page = session.page;
      await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
      entry.landing = page.url();
      const seen = new Set<string>();
      const queue: Array<{ href: string; via: string }> = [{ href: page.url(), via: "landing" }];
      const visitedHref = new Set<string>();

      while (queue.length && entry.screens.length < maxPages && !opts.signal?.aborted) {
        const next = queue.shift()!;
        if (visitedHref.has(next.href)) continue;
        visitedHref.add(next.href);
        if (next.via !== "landing") {
          await page.goto(next.href, { waitUntil: "domcontentloaded", timeout: 20_000 }).catch(() => {});
          await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
        }
        // bounced to login = not permitted for this role
        if ((await page.locator("input[type=password]:visible").count()) > 0 && persona.email) continue;

        const screen = await snapshot(page, next.via).catch(() => null);
        if (!screen) continue;
        const k = screenKey(screen);
        if (!seen.has(k)) {
          seen.add(k);
          entry.screens.push(screen);
          await log(`Discovery: ${key} — screen ${entry.screens.length}: ${screen.path} ${screen.headings[0] ?? screen.title}`);
        }

        const nav = await collectNav(page, origin).catch(() => ({ links: [], clicks: [] as string[] }));
        for (const l of nav.links) {
          if (UNSAFE_RE.test(l.name) || visitedHref.has(l.href)) continue;
          queue.push({ href: l.href, via: `link:${l.name || l.href}` });
        }
        // SPA tabs / menu items: click (safe names only), snapshot if the screen changed, then restore.
        for (const name of [...new Set(nav.clicks)].slice(0, 10)) {
          if (UNSAFE_RE.test(name) || entry.screens.length >= maxPages || opts.signal?.aborted) continue;
          try {
            const target = page.locator("[role=tab],[role=menuitem],nav button,[role=navigation] button").filter({ hasText: name }).first();
            await target.click({ timeout: 2000 });
            await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
            const s2 = await snapshot(page, `click:${name}`);
            const k2 = screenKey(s2) + "|" + s2.textSnippet.slice(0, 120);
            if (!seen.has(k2) && !seen.has(screenKey(s2))) {
              seen.add(k2);
              seen.add(screenKey(s2));
              entry.screens.push(s2);
              await log(`Discovery: ${key} — screen ${entry.screens.length}: ${s2.path} [${name}]`);
            }
            if (page.url() !== screen.url) await page.goto(screen.url, { waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => {});
          } catch {
            /* not clickable — ignore */
          }
        }
      }

      for (const s of entry.screens) {
        if (opts.signal?.aborted) break;
        s.description = await describeScreen(s, key, String(persona.description ?? ""), spec, opts.signal);
        if (s.signals) {
          const q = await scoreQuality(s.signals, s, opts.signal);
          s.accessibility = q.accessibility;
          s.responsive = q.responsive;
        }
      }
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      entry.loginMessage = `${entry.loginMessage} (discovery error: ${(err as Error).message.slice(0, 120)})`.trim();
    } finally {
      await session.close().catch(() => {});
    }
    // incremental save so a stop/crash keeps partial results
    await fs.mkdir(config.artifactsDir, { recursive: true });
    await fs.writeFile(discoveryFile(), JSON.stringify(out, null, 2), "utf8");
  }
  await closeBrowser().catch(() => {});
  await fs.mkdir(config.artifactsDir, { recursive: true });
  await fs.writeFile(discoveryFile(), JSON.stringify(out, null, 2), "utf8");
  const total = Object.values(out.personas).reduce((n, p) => n + p.screens.length, 0);
  await log(`Discovery: ${total} screens across ${Object.keys(out.personas).length} accounts saved to discovery.json`);
  return out;
}

/** Compact text for the reasoning planner (descriptions + controls, no raw page text). */
export function renderDiscovery(d: Discovery, maxChars = 60_000): string {
  const lines: string[] = [`APP: ${d.appBaseUrl}`];
  for (const [key, p] of Object.entries(d.personas)) {
    lines.push(`\n## ACCOUNT ${key} — ${p.loggedIn ? "logged in" : p.email ? `LOGIN FAILED (${p.loginMessage})` : "anonymous"}; lands on ${p.landing ? new URL(p.landing).pathname : "?"}`);
    // controls present on every screen are shared chrome (nav bar, theme/lang, logout): print once
    const chrome = p.screens.length > 1 ? p.screens[0].controls.filter((c) => p.screens.every((s) => s.controls.includes(c))) : [];
    if (chrome.length) lines.push(`shared navigation/chrome: ${chrome.join("; ")}`);
    for (const s of p.screens) {
      lines.push(`- [${s.path}] ${s.headings.slice(0, 2).join(" / ") || s.title} (via ${s.via}): ${s.description}`);
      if (s.accessibility && s.responsive) lines.push(`    quality: a11y ${s.accessibility.score}/100, responsive ${s.responsive.score}/100`);
      const btns = s.controls.filter((c) => !chrome.includes(c)).slice(0, 14).join("; ");
      if (btns) lines.push(`    controls: ${btns}`);
      if (s.alerts.length) lines.push(`    messages: ${s.alerts.slice(0, 3).join(" | ")}`);
    }
  }
  const text = lines.join("\n");
  return text.length > maxChars ? text.slice(0, maxChars) + "\n…(truncated)" : text;
}

export function qualityAverages(d: Discovery): { accessibility: number | null; responsive: number | null; worst: Array<{ persona: string; path: string; a11y: number; resp: number; issues: string[] }> } {
  const rows: Array<{ persona: string; path: string; a11y: number; resp: number; issues: string[] }> = [];
  for (const [persona, p] of Object.entries(d.personas))
    for (const s of p.screens)
      if (s.accessibility && s.responsive)
        rows.push({ persona, path: s.path, a11y: s.accessibility.score, resp: s.responsive.score, issues: [...s.accessibility.issues.slice(0, 2), ...s.responsive.issues.slice(0, 2)] });
  const avg = (f: (r: (typeof rows)[number]) => number) => (rows.length ? Math.round(rows.reduce((n, r) => n + f(r), 0) / rows.length) : null);
  return { accessibility: avg((r) => r.a11y), responsive: avg((r) => r.resp), worst: [...rows].sort((a, b) => a.a11y + a.resp - (b.a11y + b.resp)).slice(0, 8) };
}
