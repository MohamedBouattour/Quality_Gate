import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { validatePlan, type Step } from "../dsl.js";
import { computeVerdict, type StepResult } from "../verdict.js";
import { executeStep } from "../driver.js";
import { observePage, renderObservation } from "../observe.js";
import { parseDiagnosis } from "../brain.js";
import { startFixture } from "./fixture.js";
import type { Scenario } from "../../types.js";

const AC = ["AC-1", "AC-2"];
const scenario: Scenario = {
  scenarioId: "T-1",
  epic: "Form",
  title: "Signup validation",
  persona: "anonyme",
  preconditions: "none",
  acceptanceCriteria: [
    { acId: "AC-1", requirement: "Invalid email shows 'Adresse e-mail invalide'" },
    { acId: "AC-2", requirement: "Valid data shows 'Compte créé'" },
  ],
};

describe("dsl target normalisation (real-app regressions)", () => {
  it("accepts string targets, text/label keys, missing by, and value-only visibility", () => {
    const v = validatePlan(
      { steps: [
        { op: "expectVisible", description: "a", target: "Demande envoyée", acId: "AC-1" },
        { op: "expectVisible", description: "b", target: { text: "Banner" }, acId: "AC-1" },
        { op: "expectVisible", description: "c", target: { name: "Submit" }, acId: "AC-2" },
        { op: "expectVisible", description: "d", value: "Compte créé", acId: "AC-2" },
        { op: "click", description: "e", target: { role: "button", name: "OK" } },
      ] },
      "T",
      AC
    );
    expect(v.errors).toEqual([]);
    expect(v.ok).toBe(true);
  });
});

describe("acId + quoted-name normalisation", () => {
  it("maps AC-DEC02 / dec02 to DEC02 and takes click name from the description", () => {
    const v = validatePlan(
      { steps: [
        { op: "expectText", description: "x", value: "m", acId: "AC-DEC02" },
        { op: "expectText", description: "y", value: "m", acId: "dec07" },
        { op: "click", description: "Click the 'Enregistrer' button", target: { role: "button" } },
      ] },
      "T",
      ["DEC02", "DEC07"]
    );
    expect(v.errors).toEqual([]);
    expect(v.plan!.steps.map((s) => s.acId)).toEqual(["DEC02", "DEC07", undefined]);
    expect(v.plan!.steps[2].target!.name).toBe("Enregistrer");
  });
});

describe("diagnosis gate", () => {
  const base = { scenario, personaKey: "anonyme", consoleErrors: [], serverErrors: [] };
  it("unconfirmed assertion failure -> NEEDS_CLARIFICATION, not FAILED", () => {
    const v = computeVerdict({ ...base, results: [r({ acId: "AC-1", ok: false, confirmed: false, actual: "not found" }), r({ acId: "AC-2" })] });
    expect(v.status).toBe("NEEDS_CLARIFICATION");
    expect(v.defects).toHaveLength(0);
    expect(v.summary).toMatch(/Could not confirm/);
  });
  it("confirmed failure stays FAILED", () => {
    const v = computeVerdict({ ...base, results: [r({ acId: "AC-1", ok: false, confirmed: true }), r({ acId: "AC-2" })] });
    expect(v.status).toBe("FAILED");
  });
  it("parseDiagnosis validates both outcomes", () => {
    expect(parseDiagnosis({ diagnosis: "APP_DEFECT", reason: "x", evidence: "y", steps: [] }, "T", AC).ok).toBe(true);
    const nr = parseDiagnosis({ diagnosis: "NOT_REACHED", reason: "x", evidence: "", steps: [{ op: "click", description: "open", target: { by: "text", name: "Menu" } }, { op: "expectText", description: "again", value: "m", acId: "AC-1" }] }, "T", AC);
    expect(nr.ok && nr.value.steps).toHaveLength(2);
    expect(parseDiagnosis({ diagnosis: "PRECONDITION_NOT_MET", reason: "already attached", evidence: "CL0320", steps: [] }, "T", AC).ok).toBe(true);
    const pre = parseDiagnosis({ preconditionMet: false, onRightScreen: true, diagnosis: "APP_DEFECT", reason: "r", evidence: "e", steps: [] }, "T", AC);
    expect(pre.ok && pre.value.diagnosis).toBe("PRECONDITION_NOT_MET");
    const nr2 = parseDiagnosis({ preconditionMet: true, onRightScreen: false, diagnosis: "APP_DEFECT", steps: [{ op: "expectText", description: "x", value: "m", acId: "AC-1" }] }, "T", AC);
    expect(nr2.ok && nr2.value.diagnosis).toBe("NOT_REACHED");
    expect(parseDiagnosis({ diagnosis: "MAYBE" }, "T", AC).ok).toBe(false);
    expect(parseDiagnosis({ diagnosis: "NOT_REACHED", steps: [{ op: "evaluate" }] }, "T", AC).ok).toBe(false);
  });
  it("maps generic AC-1/AC-2 onto real ids by position and drops placeholder names", () => {
    const v = validatePlan(
      { steps: [
        { op: "expectText", description: "a", value: "m", acId: "AC-1" },
        { op: "expectText", description: "b", value: "m", acId: "AC2" },
        { op: "expectText", description: "c", value: "m", acId: "AC-9" },
        { op: "expectVisible", description: "d", target: { by: "text", name: "element" }, acId: "ACC01" },
      ] },
      "T",
      ["ACC01", "ACC03"]
    );
    expect(v.errors.join(" ")).toMatch(/steps\[2\].*acId must be one of/);
    const ok = validatePlan({ steps: [{ op: "expectText", description: "a", value: "m", acId: "AC-1" }, { op: "expectText", description: "b", value: "m", acId: "AC2" }] }, "T", ["ACC01", "ACC03"]);
    expect(ok.plan!.steps.map((s) => s.acId)).toEqual(["ACC01", "ACC03"]);
  });
  it("strips spec placeholders from expectText values", () => {
    const v = validatePlan({ steps: [{ op: "expectText", description: "d", value: "Demande envoyée le JJ/MM/AAAA", acId: "AC-1" }, { op: "expectText", description: "e", value: "Bon {numero} créé", acId: "AC-2" }] }, "T", AC);
    expect(v.plan!.steps.map((s) => s.value)).toEqual(["Demande envoyée le", "Bon"]);
    expect(validatePlan({ steps: [{ op: "expectText", description: "x", value: "JJ/MM/AAAA", acId: "AC-1" }] }, "T", AC).ok).toBe(false);
  });
  it("goto accepts path/href aliases", () => {
    const v = validatePlan({ steps: [{ op: "goto", path: "/accueil" }, { op: "goto", href: "/x" }, { op: "goto" }] }, "T", AC);
    expect(v.ok).toBe(true);
    expect(v.plan!.steps.map((x) => x.value)).toEqual(["/accueil", "/x", "/"]);
  });
});

describe("generic browser-MCP syntax aliases", () => {
  it("maps browser_click/browser_type/browser_navigate/browser_press_key", () => {
    const v = validatePlan(
      { steps: [
        { op: "browser_navigate", url: "/x" },
        { op: "browser_type", element: "Adresse e-mail", text: "a@b.co" },
        { op: "browser_click", element: "Envoyer" },
        { op: "browser_press_key", key: "Enter" },
        { tool: "browser_wait_for", text: "Compte créé", acId: "AC-2" },
      ] },
      "T",
      AC
    );
    expect(v.errors).toEqual([]);
    expect(v.plan!.steps.map((s) => s.op)).toEqual(["goto", "fill", "click", "press", "expectText"]);
    expect(v.plan!.steps[1].value).toBe("a@b.co");
    expect(v.plan!.steps[1].target!.name).toBe("Adresse e-mail");
  });
});

describe("dsl.validatePlan", () => {
  it("accepts a well formed plan and defaults severity", () => {
    const v = validatePlan(
      { steps: [{ op: "fill", description: "x", target: { by: "label", name: "Adresse e-mail" }, value: "a" }, { op: "expectText", description: "y", value: "err", acId: "AC-1" }] },
      "T-1",
      AC
    );
    expect(v.ok).toBe(true);
    expect(v.plan!.steps[1].severity).toBe("MAJOR");
  });
  it("rejects unknown ops, missing acId, missing target, bad acId", () => {
    const v = validatePlan(
      { steps: [{ op: "evaluate", description: "js" }, { op: "click", description: "no target" }, { op: "expectVisible", description: "z", target: { by: "text", name: "a" }, acId: "AC-9" }] },
      "T-1",
      AC
    );
    expect(v.ok).toBe(false);
    expect(v.errors.join("\n")).toMatch(/unknown op/);
    expect(v.errors.join("\n")).toMatch(/needs target/);
    expect(v.errors.join("\n")).toMatch(/acId must be one of/);
  });
  it("infers a missing role from the op instead of rejecting", () => {
    const v = validatePlan({ steps: [{ op: "click", description: "c", target: { by: "role", name: "OK" } }] }, "T", AC);
    expect(v.ok).toBe(true);
    expect(v.plan!.steps[0].target!.role).toBe("button");
    expect(validatePlan("nope", "T", AC).ok).toBe(false);
  });
  it("drops a malformed/field target on expectText (page-level check)", () => {
    const v = validatePlan(
      { steps: [{ op: "expectText", description: "a", value: "m", acId: "AC-1", target: { by: "role", name: "E-mail", role: "textbox" } }, { op: "expectText", description: "b", value: "m", acId: "AC-1", target: { by: "text" } }] },
      "T",
      AC
    );
    expect(v.ok).toBe(true);
    expect(v.plan!.steps.every((s) => s.target === undefined)).toBe(true);
  });
});

const r = (p: Partial<StepResult>): StepResult => ({ stepId: "s", op: "expectText", kind: "assert", description: "d", ok: true, message: "ok", ...p });

describe("computeVerdict", () => {
  const base = { scenario, personaKey: "anonyme", consoleErrors: [], serverErrors: [] };
  it("PASSED when every AC has all assertions passing", () => {
    const v = computeVerdict({ ...base, results: [r({ acId: "AC-1" }), r({ acId: "AC-2" })] });
    expect(v.status).toBe("PASSED");
    expect(v.specCompatibilityScore).toBe(100);
    expect(v.severity).toBe("NONE");
  });
  it("FAILED on any failed assertion, with defect + severity from the step", () => {
    const v = computeVerdict({ ...base, results: [r({ acId: "AC-1", ok: false, severity: "CRITICAL", actual: "nothing" }), r({ acId: "AC-2" })] });
    expect(v.status).toBe("FAILED");
    expect(v.severity).toBe("CRITICAL");
    expect(v.defects).toHaveLength(1);
    expect(v.specCompatibilityScore).toBe(50);
  });
  it("BLOCKED when execution stopped without a failed assertion", () => {
    const v = computeVerdict({ ...base, results: [r({ acId: "AC-1" })], blockedReason: "login failed" });
    expect(v.status).toBe("BLOCKED");
  });
  it("NEEDS_CLARIFICATION when an AC has no assertion", () => {
    const v = computeVerdict({ ...base, results: [r({ acId: "AC-1" })] });
    expect(v.status).toBe("NEEDS_CLARIFICATION");
  });
  it("5xx responses escalate a failure to CRITICAL", () => {
    const v = computeVerdict({ ...base, results: [r({ acId: "AC-1", ok: false }), r({ acId: "AC-2" })], serverErrors: ["500 GET /api"] });
    expect(v.severity).toBe("CRITICAL");
  });
});

describe("deterministic executor against the local form fixture", () => {
  let browser: Browser;
  let page: Page;
  let fx: Awaited<ReturnType<typeof startFixture>>;
  beforeAll(async () => {
    fx = await startFixture();
    browser = await chromium.launch();
    page = await browser.newPage();
    await page.goto(fx.url);
  });
  afterAll(async () => {
    await browser?.close();
    await fx?.close();
  });

  const run = (s: Partial<Step> & Pick<Step, "op">) => executeStep(page, { id: "x", description: s.op, ...s } as Step, fx.url, "T-1");

  it("observePage lists labelled fields and the submit button", async () => {
    const o = await observePage(page);
    const text = renderObservation(o);
    expect(text).toContain('textbox | "Adresse e-mail"');
    expect(text).toContain('button | "Créer le compte"');
  });

  it("runs a full validation scenario and computes PASSED", async () => {
    const steps: Step[] = [
      { id: "1", op: "fill", description: "bad email", target: { by: "label", name: "Adresse e-mail" }, value: "nope" },
      { id: "2", op: "fill", description: "pwd", target: { by: "label", name: "Mot de passe" }, value: "12345678" },
      { id: "3", op: "click", description: "submit", target: { by: "role", role: "button", name: "Créer le compte" } },
      { id: "4", op: "expectText", description: "email error", value: "Adresse e-mail invalide", acId: "AC-1" },
      { id: "5", op: "fill", description: "good email", target: { by: "label", name: "Adresse e-mail" }, value: "a@b.co" },
      { id: "6", op: "click", description: "submit", target: { by: "role", role: "button", name: "Créer le compte" } },
      { id: "7", op: "expectVisible", description: "success", target: { by: "text", name: "Compte créé" }, acId: "AC-2" },
      { id: "8", op: "expectHidden", description: "no email err", target: { by: "text", name: "Adresse e-mail invalide" }, acId: "AC-2" },
    ];
    const results: StepResult[] = [];
    for (const s of steps) results.push(await executeStep(page, s, fx.url, "T-1"));
    expect(results.map((x) => x.ok)).toEqual(steps.map(() => true));
    expect(computeVerdict({ scenario, personaKey: "anonyme", results, consoleErrors: [], serverErrors: [] }).status).toBe("PASSED");
  });

  it("falls back across locator strategies (wrong 'by' still resolves)", async () => {
    const res = await run({ op: "expectVisible", target: { by: "placeholder", name: "Mot de passe" } });
    expect(res.ok).toBe(true);
  });

  it("reports a failed assertion with expected/actual and a screenshot name", async () => {
    const res = await run({ op: "expectText", value: "Message inexistant", acId: "AC-1" });
    expect(res.ok).toBe(false);
    expect(res.expected).toContain("Message inexistant");
    expect(res.screenshot).toMatch(/T-1-x-fail\.png/);
  });

  it("missing element on an action is a (non-assert) failure usable for repair", async () => {
    const res = await run({ op: "click", target: { by: "text", name: "Bouton fantôme" } });
    expect(res.ok).toBe(false);
    expect(res.kind).toBe("action");
  }, 20_000);

  it("autocomplete combobox: observer peeks options, fill picks the matching option", async () => {
    await page.reload();
    const o = await observePage(page);
    const ctr = o.elements.find((e) => e.name === "Centre");
    expect(ctr?.options).toEqual(["CL0105 — Centre Béja", "CL0320 — Centre test Nabeul", "CL0400 — Centre Sfax"]);
    const res = await run({ op: "fill", target: { by: "label", name: "Centre" }, value: "nabeul" });
    expect(res.ok).toBe(true);
    expect(res.message).toContain('picked option "CL0320 — Centre test Nabeul"');
    expect(await page.locator("#picked").innerText()).toBe("Choisi: CL0320 — Centre test Nabeul");
  });

  it("snap resolver: accent/punctuation-insensitive text and truncated names (real-app regression)", async () => {
    await page.reload();
    await run({ op: "fill", target: { by: "label", name: "Adresse e-mail" }, value: "nope" });
    await run({ op: "fill", target: { by: "label", name: "Mot de passe" }, value: "12345678" });
    // no accents, swapped/wrong role, lower-case -> must still click the submit button
    const click = await run({ op: "click", target: { by: "role", role: "link", name: "creer le compte" } });
    expect(click.ok).toBe(true);
    // trailing period + different apostrophe/accents + truncated fragment
    const t1 = await run({ op: "expectText", value: "adresse e-mail invalide." });
    expect(t1.ok).toBe(true);
    const t2 = await run({ op: "expectVisible", target: { by: "text", name: "8 caracteres min" } });
    expect(t2.ok).toBe(false); // hidden message: pwd is valid -> must NOT false-pass
  }, 30_000);
});
