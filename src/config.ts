import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

export const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Load cwd .env first, then fall back to the installed package's .env without overriding cwd/process env.
dotenv.config();
dotenv.config({ path: path.join(packageRoot, ".env") });

function resolvePath(envValue: string | undefined, relativeDefault: string): string {
  if (envValue && envValue.trim().length > 0) {
    return path.resolve(envValue);
  }
  const cwdCandidate = path.resolve(relativeDefault);
  if (fs.existsSync(cwdCandidate)) {
    return cwdCandidate;
  }
  return path.join(packageRoot, relativeDefault);
}

export const specsDir = resolvePath(process.env.SPECS_DIR, "specs");

function resolveDefaultSpecFile(): string {
  const candidate = resolvePath(process.env.SPEC_FILE, "specs/sample-spec.md");
  if (fs.existsSync(candidate)) {
    return candidate;
  }
  if (fs.existsSync(specsDir)) {
    const files = fs
      .readdirSync(specsDir, { withFileTypes: true })
      .filter((d) => d.isFile() && !d.name.startsWith(".") && /\.(md|markdown|txt|json)$/i.test(d.name))
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b));
    if (files.length > 0) {
      return path.join(specsDir, files[0]);
    }
  }
  return candidate;
}

/** Spec file name → app URL registry (auto-matching). Edit config/app-urls.json. */
function loadSpecAppUrls(): Record<string, string> {
  const file = path.join(packageRoot, "config", "app-urls.json");
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (parsed && typeof parsed === "object") {
      const out: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === "string" && /^https?:\/\//i.test(value)) out[key.toLowerCase()] = value;
      }
      return out;
    }
  } catch {
    /* no registry yet — APP_BASE_URL fallback applies */
  }
  return {};
}

export const specAppUrls = loadSpecAppUrls();

const SPEC_NAME_EXT_RE = /\.(md|markdown|txt|json)$/i;

/** Look up the registered app URL for a spec file (exact file name, then name without extension). */
export function matchedAppUrl(specFile: string): string | undefined {
  const base = path.basename(specFile).toLowerCase();
  if (specAppUrls[base]) return specAppUrls[base];
  return specAppUrls[base.replace(SPEC_NAME_EXT_RE, "")];
}

export const config = {
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434",
  model: process.env.OLLAMA_MODEL ?? "qwen3.5:9b",
  numCtx: Number(process.env.OLLAMA_NUM_CTX ?? 32_768),
  numPredict: Number(process.env.LLM_NUM_PREDICT ?? 2_048),
  numPredictThink: Number(process.env.LLM_NUM_PREDICT_THINK ?? 6_144),

  appBaseUrl: process.env.APP_BASE_URL ?? "http://localhost:3000",

  specFile: resolveDefaultSpecFile(),
  usersFile: resolvePath(
    process.env.USERS_FILE,
    fs.existsSync(path.resolve("config/users.local.json")) ? "config/users.local.json" : "config/users.json"
  ),

  artifactsDir: resolvePath(process.env.ARTIFACTS_DIR, "artifacts"),

  maxStepsPerScenario: Number(process.env.MAX_STEPS ?? 30),
  snapshotsToKeep: Number(process.env.SNAPSHOTS_TO_KEEP ?? 2),
  llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS ?? 300_000),
  thinkingCharCap: Number(process.env.LLM_THINKING_CHAR_CAP ?? 6_000),
  /** Executor thinking mode: on a 9B model it routinely burns 10-30k chars
   *  (minutes of wall time) deliberating over widgets, and can loop entirely.
   *  Disabled by default; the validator sub-agent still thinks. */
  runThink: (process.env.LLM_RUN_THINK ?? "false").toLowerCase() === "true",
  /** Planner thinking default (UI may override per request). */
  planThink: (process.env.LLM_PLAN_THINK ?? "false").toLowerCase() === "true",
  /** "deterministic": LLM emits a strict-JSON test plan, Playwright wrapper executes it.
   *  "agent": legacy free-form tool-calling loop over Playwright MCP. */
  executor: (process.env.EXECUTOR ?? "deterministic").toLowerCase() === "agent" ? ("agent" as const) : ("deterministic" as const),
  plansDir: "",
  /** LLM precondition check after login (catches e.g. "unattached" accounts that are attached). */
  /** Generate + save the plan, then stop before executing any step (safe review mode, no writes). */
  planOnly: (process.env.PLAN_ONLY ?? "false").toLowerCase() === "true",
  precheck: (process.env.PRECHECK ?? "true").toLowerCase() !== "false",
  maxDiagnoses: Number(process.env.MAX_DIAGNOSES ?? 4),
  maxRepairs: Number(process.env.MAX_REPAIRS ?? 2),
  stepTimeoutMs: Number(process.env.STEP_TIMEOUT_MS ?? 8_000),
  reuseCachedPlans: (process.env.REUSE_PLANS ?? "true").toLowerCase() !== "false",
  validateSteps: (process.env.VALIDATE_STEPS ?? "true").toLowerCase() !== "false",

  /** OpenRouter (free models) for step 1: spec -> scenarios. Optional; falls back to Ollama. */
  openRouterKey: process.env.OPEN_ROUTER_API_KEY ?? process.env.OPENROUTER_API_KEY ?? "",
  openRouterModels: (process.env.OPENROUTER_MODELS ?? "meta-llama/llama-3.3-70b-instruct:free,qwen/qwen3-235b-a22b:free,deepseek/deepseek-chat-v3-0324:free")
    .split(",").map((m) => m.trim()).filter(Boolean),

  /** Discovery crawl budget per account (read-only). */
  discoveryMaxPages: Number(process.env.DISCOVERY_MAX_PAGES ?? 10),

  serverPort: Number(process.env.PORT ?? 8787),

  headless: (process.env.HEADLESS ?? "true").toLowerCase() !== "false",
  /** Training-video mode: visible cursor, curved mouse moves, key-by-key typing and step captions (slower). */
  humanMode: (process.env.HUMAN_MODE ?? "false").toLowerCase() === "true",
  mcpCommand: process.env.MCP_COMMAND ?? "npx",
  mcpArgs: (process.env.MCP_ARGS ?? "@playwright/mcp@latest --caps=devtools --isolated").split(" ").filter(Boolean),
};

config.plansDir = path.join(config.artifactsDir, "plans");
export const authDir = path.join(config.artifactsDir, "auth");
export const videoDir = path.join(config.artifactsDir, "videos");
export const liveDir = path.join(config.artifactsDir, "live");
