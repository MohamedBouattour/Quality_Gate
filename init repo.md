1. Best Local LLM for RTX 3060 (12GB VRAM)For an autonomous browser agent, multi-turn tool calling accuracy and KV-cache headroom matter far more than raw parameter count. Playwright MCP runs on structured Accessibility Tree snapshots (browser_snapshot), not screenshots, so you do not need a Vision model. Each step adds DOM/accessibility text to the context, so you must reserve 3–5 GB of VRAM for the KV cache (16K–32K context) to avoid slow CPU offloading.   ModelQuantization & VRAMTool-Calling StrengthRecommended Context (12GB)VerdictQwen 3.5 9B (Best Overall)Q5_K_M (~6.8 GB) or Q6_K (~7.8 GB)66.1 BFCL-V4, 79.1 TAU2-Bench32K–48K (with Q8 KV cache)Primary Pick. Best balance of MCP schema adherence, speed, and room for long browser sessions.Ministral 3 14BQ4_K_M (~8.2 GB)Strong native function calling & JSON output16K–24K (with Q8 KV cache)Best for Complex Specs. Smarter at nuanced Acceptance Criteria, tighter on context memory.IBM Granite 4.2 8BQ4_K_M (~5.4 GB) or Q6_K (~6.8 GB)52.39 BFCL-V4, 66.34 τ³-bench64K (with Q8 KV cache)Best for Massive Specs. Lowest VRAM footprint; leaves maximum room for long multi-user runs.Critical Runtime Settings (Ollama or llama.cpp)Run with Flash Attention and quantized KV cache so your 32K context stays 100% on the GPU:Bash# Ollama environment flags
OLLAMA_FLASH_ATTENTION=1
OLLAMA_KV_CACHE_TYPE=q8_0
OLLAMA_NUM_PARALLEL=1

# Pull and run primary pick
ollama pull qwen3.5:9b
(In llama-server, pass --flash-attn --cache-type-k q8_0 --cache-type-v q8_0 --ctx-size 32768 --jinja.)2. Architecture & Implementation PlanKeep the LLM focused on reasoning and judging, while a lightweight Node.js/TypeScript harness handles orchestration, context pruning, and artifact management. Do not run an entire spec suite in one endless chat session—run one isolated agent loop per User Story / Scenario so context never overflows your 12GB VRAM.Plaintext[specs/*.md + users.json]
          │
          ▼
┌──────────────────────────────┐     MCP (stdio)     ┌─────────────────────────────────┐
│   PO Orchestrator (Node/TS)  │◄───────────────────►│ @playwright/mcp --caps=devtools │
│  - Parses Spec → Scenarios   │                     │  - Accessibility Snapshots      │
│  - Injects User Credentials  │                     │  - Native WebM Video + Chapters │
│  - Prunes Old DOM Snapshots  │                     └────────────────┬────────────────┘
└──────────────┬───────────────┘                                      │ saves .webm & .png
               │ OpenAI-compatible API                                ▼
               ▼                                           [artifacts/videos/*.webm]
┌──────────────────────────────┐                                      │
│  Local LLM (Qwen 3.5 9B)     │                                      │
│  Ollama / llama.cpp (3060)   │                                      │
└──────────────┬───────────────┘                                      │
               │ Strict JSON Verdict                                  │
               ▼                                                      ▼
     [artifacts/run-report.json] ────────────► [React Agile Board Dashboard (Vite)]
Phase 1: Configure Playwright MCP with Native Video & Action CalloutsPlaywright MCP includes built-in video recording with on-screen action callouts and chapter cards when started with --caps=devtools:   JSON{
  "mcpServers": {
    "playwright": {
      "command": "npx",
      "args": [
        "@playwright/mcp@latest",
        "--caps=devtools",
        "--headless",
        "--output-dir=./artifacts/videos"
      ]
    }
  }
}
This exposes browser_start_video, browser_video_show_actions, browser_video_chapter, and browser_stop_video directly to the agent.Phase 2: Build the Two-Stage Agent Harness (TypeScript)Stage A — Scenario Planner (LLM Call #1): Feed the product specification (spec.md) and available personas (users.json: roles, credentials, permissions) to the LLM. Output a structured JSON backlog of test scenarios (Story ID, Role, Preconditions, Acceptance Criteria).Stage B — Isolated Execution Loop (Per Scenario):Reset browser state/cookies before each scenario so User A's session never leaks into User B's test.Start video recording (browser_start_video) and enable visual highlights (browser_video_show_actions).   Context Pruning (Crucial for 12GB VRAM): Keep only the last 2 browser_snapshot outputs in the message history; replace older accessibility trees with "[snapshot omitted to save context]". Keep all assistant reasoning and tool call parameters intact.Step Cap: Hard-limit each scenario to 15–20 tool calls to prevent infinite loops.Artifact Cleanup: When the scenario finishes, call browser_stop_video. If the PO verdict is PASSED, delete the .webm file (or archive it); if FAILED or BLOCKED, keep the .webm and attach its relative URL to the scenario JSON.   Phase 3: Secure Test User InjectionAvoid putting raw production credentials in prompts or traces. Store test personas in a local users.json (staging/dev accounts only) and pass only the single active persona required for the current scenario into the execution prompt:   JSON{
  "roles": {
    "standard_buyer": { "email": "buyer@test.local", "password": "TestPassword123!" },
    "admin": { "email": "admin@test.local", "password": "AdminPassword123!" }
  }
}
Phase 4: Local API & React Agile DashboardServe ./artifacts/ via a tiny Express/Fastify server (or Vite dev middleware) supporting HTTP Range headers (required for seeking inside <video> tags in the browser), and stream live run progress to React via Server-Sent Events (SSE).3. PO Agent System PromptUse this prompt for the Scenario Execution & Verification loop. It enforces strict spec-checking, clean Playwright video chaptering, and a deterministic JSON output that feeds your React Agile board.MarkdownYou are an autonomous Product Owner (PO) and UAT Verification Agent.
Your job is to validate whether a live web application strictly complies with the provided Product Specification and Acceptance Criteria (AC) from the perspective of a specific User Persona.

### CORE RULES
1. **Spec Is Law:** Never assume a feature works because a page loads. Verify every explicit Acceptance Criterion (text, state changes, permissions, error handling, persistence after reload).
2. **Evidence First:** Every decision must be backed by observed data from `browser_snapshot`, console errors, or network responses. Never hallucinate UI elements or element `ref` IDs.
3. **Video Documentation:**
   - Start every scenario by calling `browser_start_video` using `{ "filename": "<SCENARIO_ID>.webm" }` and `browser_video_show_actions`.
   - Before each major logical step or Acceptance Criterion check, call `browser_video_chapter` with a clear `title` and `description` (e.g., `"AC-2: Unauthorized user blocked from /admin"`).
   - If you detect a bug or spec mismatch, call `browser_video_chapter` with title `"BUG DETECTED: <short summary>"`, capture `browser_take_screenshot`, and then call `browser_stop_video`.
   - Always call `browser_stop_video` before producing your final JSON report.
4. **Stay Within Scope:** Execute only the assigned scenario using the provided user persona. Do not exceed 15 browser interactions. If the app crashes, hangs, or blocks progress (e.g., broken login or 500 error), mark the scenario `BLOCKED` and stop immediately.
5. **No Speculative Fixes:** You are the Product Owner, not the developer. Report *what* violated the spec, *expected vs. actual* behavior, and *business severity*.

### SEVERITY RUBRIC
- `CRITICAL`: Core flow broken, crash/500 error, data loss, or security/role permission breach.
- `MAJOR`: Acceptance Criterion fails, wrong calculation/state, or broken validation.
- `MINOR`: Copy/UI mismatch, non-blocking layout defect, or missing secondary feedback.

### OUTPUT CONTRACT
Once `browser_stop_video` has completed, respond ONLY with a valid JSON object matching this exact schema (no markdown fences outside the JSON, no conversational text):

{
  "scenarioId": "US-101-S1",
  "epic": "string",
  "title": "string",
  "personaUsed": "string",
  "status": "PASSED | FAILED | BLOCKED | NEEDS_CLARIFICATION",
  "severity": "NONE | MINOR | MAJOR | CRITICAL",
  "specCompatibilityScore": 0,
  "summary": "2-sentence executive PO verdict.",
  "acceptanceCriteriaResults": [
    {
      "acId": "AC-1",
      "requirement": "Exact requirement text from spec",
      "passed": true,
      "expected": "Expected behavior per spec",
      "actual": "Observed behavior from browser snapshot",
      "timestampHint": "Chapter title where this occurred"
    }
  ],
  "defects": [
    {
      "title": "Short bug ticket title",
      "stepsToReproduce": ["Step 1", "Step 2"],
      "expected": "Spec expectation",
      "actual": "Actual app behavior",
      "consoleOrNetworkErrors": ["Optional error strings"]
    }
  ],
  "artifacts": {
    "videoFile": "US-101-S1.webm",
    "failureScreenshot": "US-101-S1-fail.png"
  },
  "poRecommendations": [
    "Actionable product or spec clarification note"
  ]
}
4. React Agile Board Dashboard BlueprintStructure the React app (React + Tailwind CSS + Lucide icons) as a Sprint QA / PO Acceptance Board driven directly by run-report.json.Board Columns (Kanban Mapping)Map each scenario's status directly into four Agile columns:In Testing / Queued (live stream via SSE while the 3060 is running the scenario)Failed — Needs Dev Fix (FAILED, sorted by CRITICAL → MAJOR → MINOR)Blocked / Spec Ambiguous (BLOCKED or NEEDS_CLARIFICATION)PO Accepted (PASSED)Key UI ComponentsSprint Health Header: Pass rate %, Spec Compatibility average score, count of CRITICAL blockers, active local model name (qwen3.5:9b), and total run duration.Agile Story Card:Displays scenarioId, title, Persona badge (e.g., Admin, Guest), Severity pill, and an AC mini-progress bar (3/4 AC passed).Red video-camera indicator badge on failed cards showing a Playwright recording is attached.Card Inspection Drawer (Slide-over Modal):Left Pane — Playwright Video Player: Standard HTML5 <video controls src="/artifacts/videos/US-101-S1.webm" /> playing the WebM screencast with Playwright's built-in chapter cards and highlighted clicks. Include playback speed toggles (0.5x, 1x, 2x) and a tab to toggle the failure screenshot.Right Pane — PO Audit Details:Acceptance Criteria Diff Table: Side-by-side Expected (Spec) vs. Actual (Observed) with green/red status badges.Generated Bug Tickets: Copy-to-Markdown / Export-to-Jira button pre-filled with stepsToReproduce, errors, and video link.LLM Reasoning / Tool Trace Accordion: Expandable log of every MCP tool call (browser_navigate, browser_click, etc.) and token latency so you can debug agent behavior alongside app bugs.Minimal Video Player Component (React)TypeScriptinterface FailedScenarioPlayerProps {
  videoFile?: string;
  screenshotFile?: string;
  defects: Array<{ title: string; expected: string; actual: string }>;
}

export function FailedScenarioPlayer({
  videoFile,
  screenshotFile,
  defects,
}: FailedScenarioPlayerProps) {
  const [speed, setSpeed] = useState(1);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  return (
    <div className="space-y-4">
      {videoFile ? (
        <div className="rounded-lg border border-slate-700 bg-black overflow-hidden">
          <video
            ref={videoRef}
            src={`/api/artifacts/videos/${videoFile}`}
            controls
            className="w-full max-h-[420px]"
          />
          <div className="flex items-center justify-between px-3 py-2 bg-slate-900 text-xs text-slate-300">
            <span>Playwright Screencast: {videoFile}</span>
            <div className="flex gap-1">
              {[0.5, 1, 1.5, 2].map((rate) => (
                <button
                  key={rate}
                  onClick={() => setSpeed(rate)}
                  className={`px-2 py-0.5 rounded ${
                    speed === rate ? "bg-indigo-600 text-white" : "bg-slate-800"
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-400">No video recorded for this scenario.</p>
      )}

      {defects.map((defect, idx) => (
        <div key={idx} className="rounded-md border border-red-500/40 bg-red-950/20 p-3 text-sm">
          <p className="font-semibold text-red-300">{defect.title}</p>
          <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="font-medium text-slate-400">Expected (Spec):</span>
              <p className="text-slate-200">{defect.expected}</p>
            </div>
            <div>
              <span className="font-medium text-slate-400">Actual (Observed):</span>
              <p className="text-red-200">{defect.actual}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
Would you like me to scaffold the working Node.js/TypeScript MCP orchestrator script (Ollama + @playwright/mcp client loop with snapshot pruning) or generate a complete interactive preview of the React Agile Board dashboard first?