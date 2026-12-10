import type { Page } from "playwright";
import { chatSafe } from "../llm/ollama.js";
import { extractJson } from "../llm/extractJson.js";

export interface QualityScore {
  score: number; // 0-100
  issues: string[];
  /** "llm" = scored by the local model from measured signals; "heuristic" = deterministic fallback. */
  source: "llm" | "heuristic";
}

export interface A11ySignals {
  lang: string;
  h1Count: number;
  headingSkips: number;
  landmarks: string[];
  imgsNoAlt: number;
  unnamedButtons: number;
  unnamedLinks: number;
  unlabeledFields: number;
  smallTargets: number; // interactive < 24x24 css px
  positiveTabindex: number;
  total: { controls: number; images: number };
}

export interface ViewportSignals {
  width: number;
  hOverflowPx: number;
  clippedElements: number; // visible elements extending beyond the viewport's right edge
  tinyText: number; // text elements < 12px
  smallTargets: number; // interactive < 32px high or wide (mobile guidance 44, tolerated 32)
  controls: number;
}

export interface QualitySignals {
  a11y: A11ySignals;
  viewports: ViewportSignals[]; // 375 (phone), 768 (tablet), 1280 (desktop)
}

const VIEWPORTS = [
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
];

export async function collectSignals(page: Page): Promise<QualitySignals> {
  await page.evaluate("window.__name = window.__name || ((f) => f)");
  const a11y = (await page.evaluate(() => {
    const vis = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const st = getComputedStyle(el as HTMLElement);
      return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
    };
    const nameOf = (el: HTMLElement) =>
      (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title") || el.textContent || (el as HTMLInputElement).value || "").trim() ||
      (el.querySelector("img[alt]:not([alt=''])") ? "x" : "") ||
      (el.querySelector("svg title") ? "x" : "");
    const imgs = Array.from(document.querySelectorAll("img")).filter(vis);
    const buttons = Array.from(document.querySelectorAll<HTMLElement>("button,[role=button]")).filter(vis);
    const links = Array.from(document.querySelectorAll<HTMLElement>("a[href]")).filter(vis);
    const fields = Array.from(document.querySelectorAll<HTMLInputElement>("input:not([type=hidden]):not([type=submit]):not([type=button]),select,textarea")).filter(vis);
    const labeled = (f: HTMLInputElement) =>
      f.getAttribute("aria-label") || f.getAttribute("aria-labelledby") || f.closest("label") || (f.id && document.querySelector(`label[for="${CSS.escape(f.id)}"]`)) || f.getAttribute("title");
    const levels = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6")).filter(vis).map((h) => Number(h.tagName[1]));
    let skips = 0;
    for (let i = 1; i < levels.length; i++) if (levels[i] - levels[i - 1] > 1) skips++;
    const controls = [...buttons, ...links, ...fields];
    const small = controls.filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width < 24 || r.height < 24;
    }).length;
    const landmarks = ["main,[role=main]", "nav,[role=navigation]", "header,[role=banner]", "footer,[role=contentinfo]"]
      .map((q, i) => (document.querySelector(q) ? ["main", "nav", "header", "footer"][i] : ""))
      .filter(Boolean);
    return {
      lang: document.documentElement.lang || "",
      h1Count: levels.filter((l) => l === 1).length,
      headingSkips: skips,
      landmarks,
      imgsNoAlt: imgs.filter((i) => !i.hasAttribute("alt")).length,
      unnamedButtons: buttons.filter((b) => !nameOf(b)).length,
      unnamedLinks: links.filter((a) => !nameOf(a)).length,
      unlabeledFields: fields.filter((f) => !labeled(f)).length,
      smallTargets: small,
      positiveTabindex: document.querySelectorAll("[tabindex]:not([tabindex='0']):not([tabindex^='-'])").length,
      total: { controls: controls.length, images: imgs.length },
    };
  })) as A11ySignals;

  const original = page.viewportSize() ?? { width: 1280, height: 720 };
  const viewports: ViewportSignals[] = [];
  try {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(250);
      const m = (await page.evaluate((w) => {
        const vis = (el: Element) => {
          const r = (el as HTMLElement).getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(el as HTMLElement).visibility !== "hidden";
        };
        const doc = document.documentElement;
        const inter = Array.from(document.querySelectorAll<HTMLElement>("a[href],button,input:not([type=hidden]),select,textarea,[role=button]")).filter(vis);
        let clipped = 0;
        for (const e of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
          if (!vis(e)) continue;
          const r = e.getBoundingClientRect();
          if (r.right > w + 2 && r.left < w) clipped++;
        }
        let tiny = 0;
        for (const e of Array.from(document.body.querySelectorAll<HTMLElement>("p,span,li,td,label,a,button,h1,h2,h3,h4,div"))) {
          if (!vis(e) || !Array.from(e.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? "").trim())) continue;
          if (parseFloat(getComputedStyle(e).fontSize) < 12) tiny++;
        }
        const smallT = inter.filter((e) => {
          const r = e.getBoundingClientRect();
          return r.height < 32 || r.width < 32;
        }).length;
        return { hOverflowPx: Math.max(0, doc.scrollWidth - doc.clientWidth), clippedElements: clipped, tinyText: tiny, smallTargets: smallT, controls: inter.length };
      }, vp.width)) as Omit<ViewportSignals, "width">;
      viewports.push({ width: vp.width, ...m });
    }
  } finally {
    await page.setViewportSize(original).catch(() => {});
  }
  return { a11y, viewports };
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Deterministic baseline; also the fallback when the local LLM is unavailable. */
export function heuristicScores(s: QualitySignals): { accessibility: QualityScore; responsive: QualityScore } {
  const a = s.a11y;
  const ai: string[] = [];
  let ap = 0;
  const pen = (n: number, each: number, cap: number, msg: string) => {
    if (n > 0) {
      ap += Math.min(cap, n * each);
      ai.push(`${n} ${msg}`);
    }
  };
  if (!a.lang) { ap += 8; ai.push("<html> has no lang attribute"); }
  if (a.h1Count !== 1) { ap += 6; ai.push(a.h1Count === 0 ? "no <h1> heading" : `${a.h1Count} <h1> headings`); }
  pen(a.headingSkips, 3, 9, "heading level skips");
  if (!a.landmarks.includes("main")) { ap += 8; ai.push("no <main> landmark"); }
  pen(a.imgsNoAlt, 4, 16, "images without alt");
  pen(a.unnamedButtons, 5, 20, "buttons without accessible name");
  pen(a.unnamedLinks, 4, 16, "links without accessible name");
  pen(a.unlabeledFields, 6, 24, "form fields without label");
  const smallShare = a.total.controls ? a.smallTargets / a.total.controls : 0;
  if (smallShare > 0.15) { ap += Math.min(10, smallShare * 20); ai.push(`${a.smallTargets} interactive targets under 24px`); }
  pen(a.positiveTabindex, 2, 6, "custom tabindex values");

  const [phone, tablet] = s.viewports;
  const ri: string[] = [];
  let rp = 0;
  for (const [name, v, w] of [["phone 375px", phone, 1], ["tablet 768px", tablet, 0.6]] as const) {
    if (!v) continue;
    if (v.hOverflowPx > 4) { rp += Math.min(30, 12 + v.hOverflowPx / 20) * w; ri.push(`horizontal scroll of ${v.hOverflowPx}px on ${name}`); }
    if (v.clippedElements > 0) { rp += Math.min(15, v.clippedElements * 2) * w; ri.push(`${v.clippedElements} elements cut off at the right edge on ${name}`); }
    if (v.tinyText > 0) { rp += Math.min(10, v.tinyText) * w; ri.push(`${v.tinyText} text blocks under 12px on ${name}`); }
    const share = v.controls ? v.smallTargets / v.controls : 0;
    if (share > 0.3) { rp += Math.min(12, share * 15) * w; ri.push(`${v.smallTargets}/${v.controls} touch targets under 32px on ${name}`); }
  }
  return {
    accessibility: { score: clamp(100 - ap), issues: ai, source: "heuristic" },
    responsive: { score: clamp(100 - rp), issues: ri, source: "heuristic" },
  };
}

/** Local-LLM judgement over measured signals; stays within ±15 of the heuristic so it cannot hallucinate a score. */
export async function scoreQuality(
  s: QualitySignals,
  ctx: { path: string; title: string; headings: string[] },
  signal?: AbortSignal
): Promise<{ accessibility: QualityScore; responsive: QualityScore }> {
  const base = heuristicScores(s);
  const prompt = `You are an accessibility (WCAG 2.1 AA) and responsive-design auditor. Judge ONE screen from MEASURED signals only; do not invent problems. Only report issues backed by a non-zero signal below (focus styles, colour contrast and keyboard order are NOT measured: never mention them).
Return JSON: {"accessibility":{"score":0-100,"issues":["..."]},"responsive":{"score":0-100,"issues":["..."]}}
Scoring: 100 = no problem found; each real barrier lowers the score (missing labels/names and horizontal scroll on phone weigh most). Max 5 short issues each, most severe first, each with a concrete fix hint.

SCREEN: ${ctx.path} — ${ctx.headings.slice(0, 2).join(" / ") || ctx.title}
ACCESSIBILITY SIGNALS: ${JSON.stringify(s.a11y)}
RESPONSIVE SIGNALS per viewport (hOverflowPx = horizontal scroll, clippedElements = cut off at the right edge, tinyText <12px, smallTargets <32px): ${JSON.stringify(s.viewports)}
BASELINE (rule-based) SCORES: accessibility ${base.accessibility.score}, responsive ${base.responsive.score}`;
  try {
    const { content } = await chatSafe([{ role: "user", content: prompt }], [], { phase: "plan", think: false, format: "json", numPredict: 700, signal });
    const j = extractJson(content);
    const fix = (raw: any, b: QualityScore): QualityScore => {
      const n = Number(raw?.score);
      if (!Number.isFinite(n)) return b;
      const issues = (Array.isArray(raw?.issues) ? raw.issues : []).map((x: unknown) => String(x).slice(0, 200)).slice(0, 5);
      return { score: clamp(Math.max(b.score - 15, Math.min(b.score + 15, n))), issues: issues.length ? issues : b.issues, source: "llm" };
    };
    return { accessibility: fix(j?.accessibility, base.accessibility), responsive: fix(j?.responsive, base.responsive) };
  } catch (err) {
    if (signal?.aborted) throw err;
    return base;
  }
}
