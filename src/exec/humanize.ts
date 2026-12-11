import type { Locator, Page } from "playwright";

/**
 * "Human-like" presentation mode for training videos: a visible cursor that glides along a curve,
 * click ripples, element highlights, char-by-char typing and an on-screen caption per step.
 *
 * The overlay lives in a CLOSED shadow root: Playwright locators, document.body.innerText and
 * querySelectorAll never see it, so captions can never satisfy an expectText assertion.
 */
export const OVERLAY_INIT_SCRIPT = `(() => {
  if (window.__poOverlay) return;
  const install = () => {
    if (window.__poOverlay || !document.documentElement) return;
    const host = document.createElement("po-overlay");
    host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = '<style>' +
      '.c{position:fixed;left:0;top:0;width:22px;height:22px;transform:translate(-3px,-2px);transition:none;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}' +
      '.r{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid #f59e0b;opacity:0;transform:scale(.3)}' +
      '.r.on{animation:p .5s ease-out}@keyframes p{0%{opacity:1;transform:scale(.3)}100%{opacity:0;transform:scale(1.6)}}' +
      '.h{position:fixed;border:3px solid #f59e0b;border-radius:6px;box-shadow:0 0 0 4px rgba(245,158,11,.25);opacity:0;transition:opacity .2s}' +
      '.h.ok{border-color:#10b981;box-shadow:0 0 0 4px rgba(16,185,129,.25)}.h.ko{border-color:#ef4444;box-shadow:0 0 0 4px rgba(239,68,68,.25)}' +
      '.k{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);max-width:80%;padding:8px 14px;border-radius:10px;background:rgba(17,24,39,.88);color:#fff;font:600 15px/1.35 system-ui,sans-serif;text-align:center;opacity:0;transition:opacity .2s}' +
      '.k b{color:#fbbf24;margin-right:6px}' +
      '</style>' +
      '<div class="h"></div><div class="r"></div>' +
      '<svg class="c" viewBox="0 0 24 24"><path d="M3 2l7 19 2.6-7.6L20 11z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>' +
      '<div class="k"></div>';
    document.documentElement.appendChild(host);
    const cur = root.querySelector(".c"), rip = root.querySelector(".r"), hl = root.querySelector(".h"), cap = root.querySelector(".k");
    const last = (() => { try { return JSON.parse(sessionStorage.getItem("__poCur") || "null"); } catch (e) { return null; } })();
    const place = (x, y) => { cur.style.left = x + "px"; cur.style.top = y + "px"; };
    if (last) place(last.x, last.y);
    document.addEventListener("mousemove", (e) => {
      place(e.clientX, e.clientY);
      try { sessionStorage.setItem("__poCur", JSON.stringify({ x: e.clientX, y: e.clientY })); } catch (err) {}
    }, true);
    document.addEventListener("mousedown", (e) => {
      rip.style.left = e.clientX + "px"; rip.style.top = e.clientY + "px";
      rip.classList.remove("on"); void rip.offsetWidth; rip.classList.add("on");
    }, true);
    window.__poOverlay = {
      highlight: (r, tone) => {
        if (!r) { hl.style.opacity = "0"; return; }
        hl.className = "h" + (tone ? " " + tone : "");
        hl.style.left = (r.x - 4) + "px"; hl.style.top = (r.y - 4) + "px";
        hl.style.width = (r.width + 8) + "px"; hl.style.height = (r.height + 8) + "px";
        hl.style.opacity = "1";
      },
      tone: (t) => { hl.className = "h" + (t ? " " + t : ""); },
      caption: (n, text) => {
        if (!text) { cap.style.opacity = "0"; return; }
        cap.innerHTML = "";
        if (n) { const b = document.createElement("b"); b.textContent = n; cap.appendChild(b); }
        cap.appendChild(document.createTextNode(text));
        cap.style.opacity = "1";
      },
    };
  };
  if (document.documentElement) install();
  document.addEventListener("DOMContentLoaded", install);
})();`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Last known mouse position per page (Playwright does not expose it). */
const cursorPos = new WeakMap<Page, { x: number; y: number }>();

/** Glide the real mouse along an eased, slightly curved path (fires mousemove events the overlay follows). */
export async function glideTo(page: Page, x: number, y: number): Promise<void> {
  const from = cursorPos.get(page) ?? { x: 640, y: 360 };
  const dist = Math.hypot(x - from.x, y - from.y);
  const steps = Math.max(8, Math.min(40, Math.round(dist / 18)));
  // control point offset perpendicular to the path → a natural arc
  const bend = rand(-0.18, 0.18) * dist;
  const nx = -(y - from.y) / (dist || 1);
  const ny = (x - from.x) / (dist || 1);
  const cx = (from.x + x) / 2 + nx * bend;
  const cy = (from.y + y) / 2 + ny * bend;
  for (let i = 1; i <= steps; i++) {
    const t0 = i / steps;
    const t = t0 < 0.5 ? 2 * t0 * t0 : 1 - Math.pow(-2 * t0 + 2, 2) / 2; // ease in-out
    const px = (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * cx + t * t * x;
    const py = (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * cy + t * t * y;
    await page.mouse.move(px, py);
    await sleep(12);
  }
  cursorPos.set(page, { x, y });
}

/** Scroll `loc` into view, glide the cursor onto it and highlight it. Returns false if it has no box. */
export async function pointAt(page: Page, loc: Locator): Promise<boolean> {
  await loc.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const box = await loc.boundingBox({ timeout: 1000 }).catch(() => null);
  if (!box) return false;
  await highlight(page, box);
  await glideTo(page, box.x + box.width / 2, box.y + box.height / 2);
  await sleep(rand(150, 300));
  return true;
}

export async function highlight(page: Page, box: { x: number; y: number; width: number; height: number } | null, tone?: "ok" | "ko"): Promise<void> {
  await page.evaluate(`window.__poOverlay && window.__poOverlay.highlight(${JSON.stringify(box)}, ${JSON.stringify(tone ?? "")})`).catch(() => {});
}

export async function tone(page: Page, t: "ok" | "ko"): Promise<void> {
  await page.evaluate(`window.__poOverlay && window.__poOverlay.tone(${JSON.stringify(t)})`).catch(() => {});
}

export async function caption(page: Page, n: string, text: string): Promise<void> {
  await page.evaluate(`window.__poOverlay && window.__poOverlay.caption(${JSON.stringify(n)}, ${JSON.stringify(text)})`).catch(() => {});
}

/** Text-like controls are typed key by key; dates, numbers spinners, files etc. keep fill(). */
export async function isTypable(loc: Locator): Promise<boolean> {
  return loc
    .evaluate((el) => {
      if (el instanceof HTMLTextAreaElement) return true;
      if ((el as HTMLElement).isContentEditable) return true;
      if (!(el instanceof HTMLInputElement)) return false;
      return ["text", "search", "email", "tel", "url", "password", "number", ""].includes(el.type);
    })
    .catch(() => false);
}

export const humanPause = () => sleep(rand(350, 650));
