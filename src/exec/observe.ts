import type { Page } from "playwright";

export interface PageElement {
  role: string;
  name: string;
  type?: string;
  flags: string[];
  value?: string;
  /** Visible choices: native <select> options or options peeked from an autocomplete combobox. */
  options?: string[];
}

export interface PageObservation {
  url: string;
  title: string;
  headings: string[];
  alerts: string[];
  elements: PageElement[];
  textSnippet: string;
}

const MAX_ELEMENTS = 60;

/** Deterministic, LLM-free page discovery: a compact map of what is visible and interactive. */
export async function observePage(page: Page): Promise<PageObservation> {
  // tsx/esbuild (keepNames) injects a __name() helper into serialized closures; define it in-page.
  await page.evaluate("window.__name = window.__name || ((f) => f)");
  const data = await page.evaluate((max) => {
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const st = getComputedStyle(el as HTMLElement);
      return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
    };
    const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const labelOf = (el: HTMLElement): string => {
      const aria = el.getAttribute("aria-label");
      if (aria) return clean(aria);
      const lb = el.getAttribute("aria-labelledby");
      if (lb) {
        const t = lb.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
        if (clean(t)) return clean(t);
      }
      const id = el.getAttribute("id");
      if (id) {
        const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        if (l && clean(l.textContent)) return clean(l.textContent);
      }
      const wrap = el.closest("label");
      if (wrap && clean(wrap.textContent)) return clean(wrap.textContent);
      return clean(el.getAttribute("placeholder")) || clean(el.getAttribute("title")) || clean(el.getAttribute("name"));
    };
    const roleOf = (el: HTMLElement): string => {
      const explicit = el.getAttribute("role");
      if (explicit) return explicit;
      const tag = el.tagName.toLowerCase();
      if (tag === "a") return "link";
      if (tag === "button") return "button";
      if (tag === "select") return "combobox";
      if (tag === "textarea") return "textbox";
      if (tag === "input") {
        const t = (el as HTMLInputElement).type;
        if (t === "checkbox") return "checkbox";
        if (t === "radio") return "radio";
        if (["button", "submit", "reset"].includes(t)) return "button";
        if (t === "number") return "spinbutton";
        if (t === "range") return "slider";
        return "textbox";
      }
      return "generic";
    };
    const sel = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=textbox]';
    const elements: any[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      if (elements.length >= max) break;
      if (!visible(el)) continue;
      const role = roleOf(el);
      const tag = el.tagName.toLowerCase();
      const isField = ["input", "select", "textarea"].includes(tag);
      const name = isField ? labelOf(el) : clean(el.textContent) || labelOf(el) || clean((el as HTMLInputElement).value);
      if (!name && !isField) continue;
      const flags: string[] = [];
      if ((el as HTMLInputElement).required || el.getAttribute("aria-required") === "true") flags.push("required");
      if ((el as HTMLInputElement).disabled || el.getAttribute("aria-disabled") === "true") flags.push("disabled");
      if (el.getAttribute("aria-invalid") === "true") flags.push("invalid");
      if ((el as HTMLInputElement).checked) flags.push("checked");
      const type = tag === "input" ? (el as HTMLInputElement).type : undefined;
      const value = isField && type !== "password" ? clean((el as HTMLInputElement).value) : undefined;
      let options: string[] | undefined;
      if (tag === "select") options = Array.from((el as HTMLSelectElement).options).map((o) => clean(o.textContent)).filter(Boolean).slice(0, 10);
      else if (tag === "input" && (el as HTMLInputElement).list) options = Array.from((el as HTMLInputElement).list!.options).map((o) => clean(o.value || o.textContent)).slice(0, 10);
      const autocomplete = el.getAttribute("role") === "combobox" && tag === "input" && !options;
      if (autocomplete) {
        const mark = `poac${elements.length}`;
        el.setAttribute("data-po-ac", mark);
        flags.push(`autocomplete:${mark}`);
      }
      elements.push({ role, name, type, flags, value: value || undefined, options });
    }
    const texts = (q: string, n: number) =>
      Array.from(document.querySelectorAll(q))
        .filter(visible)
        .map((e) => clean(e.textContent))
        .filter(Boolean)
        .slice(0, n);
    return {
      url: location.href,
      title: document.title,
      headings: texts("h1,h2,h3", 6),
      alerts: texts('[role=alert],[role=status],.error,.invalid-feedback,.alert,[class*=error],[class*=toast],[aria-live]', 8),
      elements,
      textSnippet: (document.body?.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 1800),
    };
  }, MAX_ELEMENTS);
  const obs = data as PageObservation;
  // Peek (read-only) at autocomplete comboboxes: focus, collect visible options, Escape. Max 3.
  let peeked = 0;
  for (const el of obs.elements) {
    const flag = el.flags.find((f) => f.startsWith("autocomplete:"));
    if (!flag || peeked >= 3) continue;
    el.flags = el.flags.filter((f) => f !== flag);
    peeked++;
    try {
      const loc = page.locator(`[data-po-ac="${flag.split(":")[1]}"]`);
      await loc.click({ timeout: 1500 });
      const opt = page.locator("[role=option]:visible");
      await opt.first().waitFor({ state: "visible", timeout: 1200 }).catch(() => {});
      const texts = (await opt.allInnerTexts().catch(() => [])).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
      if (texts.length) el.options = texts.slice(0, 8);
      await page.keyboard.press("Escape").catch(() => {});
    } catch {
      /* peek is best effort */
    }
  }
  return obs;
}

/** Render the map as compact text for the LLM prompt (~1-2k tokens max). */
export function renderObservation(o: PageObservation, withText = false): string {
  const lines = [`URL: ${o.url}`, `TITLE: ${o.title}`];
  if (o.headings.length) lines.push(`HEADINGS: ${o.headings.join(" | ")}`);
  if (o.alerts.length) lines.push(`VISIBLE ALERTS/MESSAGES: ${o.alerts.join(" | ")}`);
  lines.push("ELEMENTS (role | name | details):");
  for (const e of o.elements) {
    const det = [e.type ? `type=${e.type}` : "", ...e.flags, e.value ? `value="${e.value}"` : "", e.options?.length ? `options: ${e.options.map((o) => `"${o}"`).join(" | ")}` : ""].filter(Boolean).join(", ");
    lines.push(`- ${e.role} | "${e.name}"${det ? ` | ${det}` : ""}`);
  }
  if (withText) lines.push(`VISIBLE TEXT (first 1800 chars): ${o.textSnippet}`);
  return lines.join("\n");
}
