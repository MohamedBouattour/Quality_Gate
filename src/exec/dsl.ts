/**
 * Strict JSON test-plan DSL.
 *
 * The LLM is only the "brain": it emits a plan in this format (grammar-constrained
 * via Ollama `format`, then re-validated here). Deterministic code executes it.
 * Nothing the model writes is ever executed as code — only mapped to a fixed set
 * of Playwright operations.
 */

export const ACTION_OPS = ["goto", "fill", "click", "select", "check", "press"] as const;
export const ASSERT_OPS = [
  "expectVisible",
  "expectHidden",
  "expectText",
  /** Negative check: the page text must NOT contain `value` (e.g. "no request created" -> no "Demande envoyée"). */
  "expectNoText",
  "expectUrl",
  "expectValue",
  "expectCount",
  "expectEnabled",
] as const;
export const CONTROL_OPS = ["checkpoint"] as const;
export const ALL_OPS = [...ACTION_OPS, ...ASSERT_OPS, ...CONTROL_OPS] as const;

export type Op = (typeof ALL_OPS)[number];
export type LocatorBy = "role" | "label" | "placeholder" | "text" | "testid";
export const LOCATOR_BY: readonly LocatorBy[] = ["role", "label", "placeholder", "text", "testid"];
export const SEVERITIES = ["MINOR", "MAJOR", "CRITICAL"] as const;

export interface Target {
  by: LocatorBy;
  /** Accessible name / label / placeholder / text / test id, copied from the page map. */
  name: string;
  /** ARIA role, required when by === "role" (textbox, button, link, checkbox, combobox...). */
  role?: string;
  exact?: boolean;
  /** 0-based index when several elements match. */
  nth?: number;
}

export interface Step {
  id: string;
  op: Op;
  description: string;
  target?: Target;
  /** fill/select value, press key, goto url/path, expectText/expectValue expected text. */
  value?: string;
  /** expectUrl: substring (or /regex/ when wrapped in slashes). */
  url?: string;
  count?: number;
  enabled?: boolean;
  checked?: boolean;
  /** Required on every expect* step: which acceptance criterion it proves. */
  acId?: string;
  /** Severity if this assertion fails (LLM business judgement, validated). */
  severity?: (typeof SEVERITIES)[number];
  /** expectText: "contains" (default) or "equals". */
  match?: "contains" | "equals";
}

export interface Plan {
  scenarioId: string;
  steps: Step[];
}

/** JSON Schema forwarded to Ollama `format` (flat on purpose: robust for grammar sampling). */
export const PLAN_JSON_SCHEMA = {
  type: "object",
  properties: {
    scenarioId: { type: "string" },
    steps: {
      type: "array",
      maxItems: 40,
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          op: { type: "string", enum: [...ALL_OPS] },
          description: { type: "string" },
          target: {
            type: "object",
            properties: {
              by: { type: "string", enum: [...LOCATOR_BY] },
              name: { type: "string" },
              role: { type: "string" },
              exact: { type: "boolean" },
              nth: { type: "integer" },
            },
            required: ["by", "name"],
          },
          value: { type: "string" },
          url: { type: "string" },
          count: { type: "integer" },
          enabled: { type: "boolean" },
          checked: { type: "boolean" },
          acId: { type: "string" },
          severity: { type: "string", enum: [...SEVERITIES] },
          match: { type: "string", enum: ["contains", "equals"] },
        },
        required: ["op", "description"],
      },
    },
  },
  required: ["scenarioId", "steps"],
} as const;

/** Accept the many shapes small models emit: string target, {text|label|placeholder|testid|selector},
 *  missing/invalid `by`, name stored in `value`. Returns a best-effort {by,name,...} or undefined. */
function normalizeTarget(s: Record<string, unknown>, op: Op): Record<string, unknown> | undefined {
  let t: Record<string, unknown> | undefined =
    typeof s.target === "string" ? { name: s.target } : s.target && typeof s.target === "object" ? { ...(s.target as Record<string, unknown>) } : undefined;
  if (!t) {
    if (ASSERT_NAME_FROM_VALUE.has(op) && str(s.value)) t = { name: s.value };
    else return undefined;
  }
  if (str(t.name) && PLACEHOLDER_NAMES.has(String(t.name).trim().toLowerCase())) delete t.name;
  for (const k of ["text", "label", "placeholder", "testid", "testId", "selector", "accessibleName"]) {
    if (!str(t.name) && str(t[k])) {
      t.name = t[k];
      if (!(LOCATOR_BY as readonly string[]).includes(t.by as string)) t.by = k === "testId" ? "testid" : (LOCATOR_BY as readonly string[]).includes(k) ? k : undefined;
    }
  }
  if (!str(t.name)) {
    const q = /[«"'“‘]([^»"'”’]{2,80})[»"'”’]/.exec(String(s.description ?? ""));
    if (q) t.name = q[1];
  }
  if (!(LOCATOR_BY as readonly string[]).includes(t.by as string)) {
    t.by = str(t.role) ? "role" : op === "fill" || op === "select" || op === "check" ? "label" : "text";
  }
  return t;
}
/** Literal schema words the model sometimes copies as an element name. */
const PLACEHOLDER_NAMES = new Set(["element", "button", "target", "name", "link", "textbox", "field", "input", "text", "selector"]);
const ASSERT_NAME_FROM_VALUE = new Set<Op>(["expectVisible", "expectHidden", "click"]);
const MCP_ALIASES: Record<string, Op> = {
  browser_navigate: "goto", navigate: "goto", open: "goto", visit: "goto",
  browser_click: "click", tap: "click",
  browser_type: "fill", browser_fill: "fill", type: "fill", input: "fill", enter: "fill",
  browser_select_option: "select", select_option: "select",
  browser_press_key: "press", press_key: "press",
  browser_snapshot: "checkpoint", snapshot: "checkpoint",
  browser_wait_for: "expectText", wait_for: "expectText", browser_verify_text_visible: "expectText", verify_text_visible: "expectText",
  browser_verify_element_visible: "expectVisible", verify_element_visible: "expectVisible", assertVisible: "expectVisible", assertText: "expectText",
};
/** Translate generic MCP-style calls into DSL fields (element->target.name, text->value, key->value, url->value). */
function adaptMcpSyntax(s: Record<string, unknown>): Record<string, unknown> {
  if (!s || typeof s !== "object") return s;
  const rawOp = String(s.op ?? s.tool ?? s.name ?? s.action ?? "");
  const mapped = MCP_ALIASES[rawOp] ?? MCP_ALIASES[rawOp.toLowerCase()];
  const out: Record<string, unknown> = { ...s };
  const args = (s.args && typeof s.args === "object" ? (s.args as Record<string, unknown>) : s) as Record<string, unknown>;
  if (mapped) out.op = mapped;
  else if (!s.op && rawOp) out.op = rawOp;
  if (!out.target && typeof args.element === "string") out.target = { name: args.element };
  if (out.value === undefined) {
    const v = args.text ?? args.value ?? args.key ?? args.url ?? (Array.isArray(args.values) ? args.values[0] : undefined);
    if (typeof v === "string") out.value = v;
  }
  if (out.op === "goto" || rawOp === "goto") {
    const u = args.url ?? args.path ?? args.href ?? args.uri ?? args.link ?? args.to ?? args.target;
    if (typeof u === "string" && u.trim()) out.value = u;
    else if (out.value === undefined || out.value === "") out.value = "/";
  }
  return out;
}

const PLACEHOLDER_RE = /\b(JJ\/MM\/AAAA|DD\/MM\/YYYY|MM\/DD\/YYYY|AAAA-MM-JJ|YYYY-MM-DD|JJ\/MM|HH:MM|hh:mm|XXX+|N°\s*X+)\b|<[^>]{1,30}>|\{[^}]{1,30}\}/;
/** "Demande envoyée le JJ/MM/AAAA" -> "Demande envoyée le" (fixed part before the first placeholder). */
export function stripPlaceholders(v: string): string {
  const m = PLACEHOLDER_RE.exec(v);
  return m ? v.slice(0, m.index).trim() : v;
}

/** Map "AC-DEC02", "dec02", "AC DEC02" onto the real id "DEC02" (and vice versa). */
export function resolveAcId(raw: string | undefined, valid: string[]): string | undefined {
  if (!raw) return valid.length === 1 ? valid[0] : undefined;
  if (valid.includes(raw)) return raw;
  const n = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const r = n(raw);
  const hit = valid.filter((v) => n(v) === r) ;
  if (hit.length === 1) return hit[0];
  const part = valid.filter((v) => r.endsWith(n(v)) || n(v).endsWith(r));
  if (part.length === 1) return part[0];
  // generic "AC-1" / "AC2" / "1" -> positional (1-based) when digits are present and in range
  const num = /(\d+)\s*$/.exec(raw);
  if (num) {
    const asNum = Number(num[1]);
    const byNumeric = valid.filter((v) => Number((/(\d+)\s*$/.exec(v) ?? [])[1]) === asNum);
    if (byNumeric.length === 1) return byNumeric[0];
    if (asNum >= 1 && asNum <= valid.length) return valid[asNum - 1];
  }
  return valid.length === 1 ? valid[0] : undefined;
}
const FIELD_ROLES = new Set(["textbox", "combobox", "spinbutton", "searchbox", "checkbox", "radio"]);
const INFER_ROLE: Partial<Record<Op, string>> = { click: "button", fill: "textbox", select: "combobox", check: "checkbox" };
const NEEDS_TARGET = new Set<Op>(["fill", "click", "select", "check", "expectVisible", "expectHidden", "expectText", "expectValue", "expectCount", "expectEnabled"]);
const isAssert = (op: Op) => (ASSERT_OPS as readonly string[]).includes(op);
export const isAssertOp = isAssert;

export interface PlanValidation {
  ok: boolean;
  plan?: Plan;
  errors: string[];
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v : undefined;
}

/** Validate + normalise untrusted LLM output into a Plan. Never throws. */
export function validatePlan(raw: unknown, scenarioId: string, validAcIds: string[]): PlanValidation {
  const errors: string[] = [];
  const obj = raw as { steps?: unknown };
  if (!obj || typeof obj !== "object" || !Array.isArray(obj.steps)) {
    return { ok: false, errors: ['Top level must be {"scenarioId": string, "steps": Step[]}.'] };
  }
  const steps: Step[] = [];
  const ids = new Set<string>();
  (obj.steps as unknown[]).forEach((rawStep, i) => {
    const at = `steps[${i}]`;
    let s = rawStep as Record<string, unknown>;
    if (!s || typeof s !== "object") return void errors.push(`${at}: must be an object`);
    // Accept generic browser-MCP tool syntax ({"tool"|"name"|"op":"browser_click","element":"…","text":"…"}).
    s = adaptMcpSyntax(s);
    const op = s.op as Op;
    if (!(ALL_OPS as readonly string[]).includes(op)) return void errors.push(`${at}: unknown op "${String(s.op)}"`);

    let id = str(s.id) ?? `s${i + 1}`;
    while (ids.has(id)) id += "_";
    ids.add(id);
    const step: Step = { id, op, description: str(s.description) ?? op };

    if (NEEDS_TARGET.has(op) || (op === "press" && s.target)) {
      const t = normalizeTarget(s, op);
      const by = t?.by as LocatorBy;
      const name = str(t?.name);
      if (!t || !(LOCATOR_BY as readonly string[]).includes(by) || !name) {
        // expectText may omit/botch its target (page-level text) — everything else needs one.
        if (op === "expectVisible" && typeof s.value === "string" && s.value.trim()) {
          // visibility of a message given only as text -> page-level text assertion
          step.op = "expectText";
        } else if (op !== "expectText") errors.push(`${at} (${op}): needs target {by,name}`);
      } else {
        // Deterministic normalisation instead of rejection: infer a missing ARIA role from the op.
        let role = str(t.role)?.toLowerCase();
        let tby = by;
        if (by === "role" && !role) {
          role = INFER_ROLE[op];
          if (!role) tby = "text";
        }
        step.target = {
          by: tby,
          name,
          ...(role ? { role } : {}),
          ...(typeof t.exact === "boolean" ? { exact: t.exact } : {}),
          ...(Number.isInteger(t.nth) && (t.nth as number) >= 0 ? { nth: t.nth as number } : {}),
        };
      }
    }

    // Plan-quality guard: expectText on a form control is a model mistake (it means
    // "a message is shown"); treat it as a page-level text check.
    if (op === "expectText" && step.target && (FIELD_ROLES.has(step.target.role ?? "") || step.target.by === "label" || step.target.by === "placeholder")) {
      delete step.target;
    }

    const value = typeof s.value === "string" ? s.value : undefined;
    if (value !== undefined) step.value = value;
    if (op === "goto" && !(str(s.value) ?? str(s.url))) errors.push(`${at} (goto): needs value (url or path)`);
    if (op === "goto" && !step.value) step.value = str(s.url);
    if ((op === "fill" || op === "select" || op === "press") && step.value === undefined) errors.push(`${at} (${op}): needs value`);
    if (op === "expectUrl") {
      step.url = str(s.url) ?? str(s.value);
      if (!step.url) errors.push(`${at} (expectUrl): needs url`);
    }
    if (op === "expectText" && step.value === undefined) errors.push(`${at} (expectText): needs value`);
    if (op === "expectNoText" && !str(step.value)) errors.push(`${at} (expectNoText): needs value (the text that must NOT appear)`);
    if (op === "expectText" && step.value) {
      // Spec placeholders are formats, not literal text: keep the fixed prefix.
      const cut = stripPlaceholders(step.value);
      if (cut !== step.value) {
        if (cut.length >= 3) step.value = cut;
        else errors.push(`${at} (expectText): value "${step.value}" is only a placeholder format`);
      }
    }
    if (op === "expectValue" && step.value === undefined) errors.push(`${at} (expectValue): needs value`);
    if (op === "expectCount") {
      if (!Number.isInteger(s.count)) errors.push(`${at} (expectCount): needs integer count`);
      else step.count = s.count as number;
    }
    if (typeof s.enabled === "boolean") step.enabled = s.enabled;
    if (typeof s.checked === "boolean") step.checked = s.checked;
    if (s.match === "equals" || s.match === "contains") step.match = s.match;

    if (isAssert(op)) {
      const acId = resolveAcId(str(s.acId), validAcIds);
      if (!acId || !validAcIds.includes(acId)) errors.push(`${at} (${op}): acId must be one of ${validAcIds.join(", ")}`);
      else step.acId = acId;
      step.severity = (SEVERITIES as readonly string[]).includes(s.severity as string)
        ? (s.severity as Step["severity"])
        : "MAJOR";
    }
    steps.push(step);
  });

  if (!steps.length) errors.push("Plan has no steps.");
  if (steps.length > 40) errors.push("Plan has more than 40 steps.");
  return errors.length ? { ok: false, errors } : { ok: true, plan: { scenarioId, steps }, errors: [] };
}
