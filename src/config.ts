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
  numCtx: Number(process.env.OLLAMA_NUM_CTX ?? 131_072),

  appBaseUrl: process.env.APP_BASE_URL ?? "http://localhost:3000",

  specFile: resolveDefaultSpecFile(),
  usersFile: resolvePath(process.env.USERS_FILE, "config/users.json"),

  artifactsDir: resolvePath(process.env.ARTIFACTS_DIR, "artifacts"),

  maxStepsPerScenario: Number(process.env.MAX_STEPS ?? 30),
  snapshotsToKeep: Number(process.env.SNAPSHOTS_TO_KEEP ?? 2),
  llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS ?? 300_000),
  thinkingCharCap: Number(process.env.LLM_THINKING_CHAR_CAP ?? 48_000),
  /** Executor thinking mode: on a 9B model it routinely burns 10-30k chars
   *  (minutes of wall time) deliberating over widgets, and can loop entirely.
   *  Disabled by default; the validator sub-agent still thinks. */
  runThink: (process.env.LLM_RUN_THINK ?? "false").toLowerCase() !== "false",
  validateSteps: (process.env.VALIDATE_STEPS ?? "true").toLowerCase() !== "false",

  serverPort: Number(process.env.PORT ?? 8787),

  headless: (process.env.HEADLESS ?? "true").toLowerCase() !== "false",
  mcpCommand: process.env.MCP_COMMAND ?? "npx",
  mcpArgs: (process.env.MCP_ARGS ?? "@playwright/mcp@latest --caps=devtools --isolated").split(" ").filter(Boolean),
};

export const videoDir = path.join(config.artifactsDir, "videos");
export const liveDir = path.join(config.artifactsDir, "live");
