import fsSync from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { config, liveDir, matchedAppUrl, packageRoot, specsDir } from "../config.js";
import { openDashboardTab } from "../openBrowser.js";
import { loadReport, loadTickets, saveTickets } from "../report.js";
import { estimateTokens } from "../util.js";
import { executeAuto, executePlan, executeRun } from "../workflow.js";
import { loadDiscovery } from "../discover/discover.js";
import { summaryFile } from "../summary.js";
import { liveStream } from "../exec/liveStream.js";
import type { LiveFrame, RunReport, RunnerStatus, TicketStatus } from "../types.js";

const SPEC_EXT_RE = /\.(md|markdown|txt|json)$/i;

function isValidSpecName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length > 0 &&
    !name.startsWith(".") &&
    path.basename(name) === name &&
    SPEC_EXT_RE.test(name)
  );
}

function resolveSafeSpecPath(name: unknown): string | null {
  if (!isValidSpecName(name)) return null;
  const base = path.resolve(specsDir);
  const target = path.resolve(base, name);
  const prefix = base.endsWith(path.sep) ? base : base + path.sep;
  if (!target.startsWith(prefix)) return null;
  return target;
}

/** Auto-match the selected spec file to its registered app URL (config/app-urls.json). Returns the matched URL or undefined. */
function applySpecAppMatch(specFile: string): string | undefined {
  const matched = matchedAppUrl(specFile);
  if (matched && matched !== config.appBaseUrl) {
    config.appBaseUrl = matched;
    return matched;
  }
  return undefined;
}

async function listSpecFiles(): Promise<Array<{ name: string; sizeBytes: number }>> {
  try {
    const entries = await fs.readdir(specsDir, { withFileTypes: true });
    const files: Array<{ name: string; sizeBytes: number }> = [];
    for (const entry of entries) {
      if (!entry.isFile() || !isValidSpecName(entry.name)) continue;
      const fullPath = resolveSafeSpecPath(entry.name);
      if (!fullPath) continue;
      const stat = await fs.stat(fullPath).catch(() => null);
      if (stat?.isFile()) {
        files.push({ name: entry.name, sizeBytes: stat.size });
      }
    }
    return files.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

const CHAT_SYSTEM_PROMPT =
  "You are the PO Agent assistant. Answer concisely. If a spec file is provided, treat it as the product under review.";

const eventsFile = () => path.join(config.artifactsDir, "events.jsonl");
const backlogFile = () => path.join(config.artifactsDir, "backlog.json");
const latestFrameFile = () => path.join(liveDir, "latest.json");

interface SseClient {
  res: express.Response;
}

export interface StartServerOptions {
  port?: number;
  explicitPort?: boolean;
  open?: boolean;
}

export interface ServerHandle {
  url: string;
  port: number;
  close: () => void;
}

async function readLatestFrame(): Promise<LiveFrame | null> {
  try {
    return JSON.parse(await fs.readFile(latestFrameFile(), "utf8")) as LiveFrame;
  } catch {
    return null;
  }
}

async function readBacklogRaw(): Promise<string | null> {
  try {
    return await fs.readFile(backlogFile(), "utf8");
  } catch {
    return null;
  }
}

async function listenWithFallback(
  server: http.Server,
  startPort: number,
  explicitPort: boolean
): Promise<number> {
  const maxAttempts = explicitPort ? 1 : 20;
  let port = startPort;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (err: NodeJS.ErrnoException) => {
          server.off("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          server.off("error", onError);
          resolve();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(port);
      });
      return port;
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      if (e.code === "EADDRINUSE" && !explicitPort && attempt + 1 < maxAttempts) {
        port++;
        continue;
      }
      if (e.code === "EADDRINUSE") {
        throw new Error(`Port ${port} is already in use.`);
      }
      throw err;
    }
  }

  throw new Error(`Port ${port} is already in use.`);
}

export async function startServer(opts: StartServerOptions = {}): Promise<ServerHandle> {
  const app = express();
  const clients = new Set<SseClient>();
  let lastReportStr = "";
  let lastBacklogStr = "";
  let lastTicketsStr = "";
  let eventsOffset = 0;

  // Auto-match the .env-selected spec to its registered app URL before first status snapshot.
  applySpecAppMatch(config.specFile);

  const status: RunnerStatus = {
    phase: "idle",
    headed: !config.headless,
    appBaseUrl: config.appBaseUrl,
    specFile: config.specFile,
    model: config.model,
    numCtx: config.numCtx,
    think: config.runThink,
    humanMode: config.humanMode,
    startedAt: null,
    lastError: null,
  };
  let activeAbort: AbortController | null = null;

  const broadcast = (event: string, payload: unknown) => {
    const str = typeof payload === "string" ? payload : JSON.stringify(payload);
    for (const c of clients) {
      try {
        c.res.write(`event: ${event}\ndata: ${str}\n\n`);
      } catch {
        /* ignore broken pipe */
      }
    }
  };

  // Serve live preview screenshots with no-store before general artifacts.
  app.use(
    "/api/artifacts/live",
    express.static(liveDir, {
      cacheControl: false,
      setHeaders: (res) => res.setHeader("Cache-Control", "no-store"),
    })
  );

  // Static artifacts (videos, screenshots). express.static sends Accept-Ranges,
  // which is required for <video> seeking in the browser.
  app.use("/api/artifacts", express.static(config.artifactsDir));

  /**
   * Chat with the local Ollama model. Accepts { messages: [{role, content}...] } for
   * multi-turn conversations (the floating "Chat with PO" widget), or the legacy
   * { prompt, fileText?, fileName?, numCtx?, think? } single-turn shape, and streams
   * NDJSON progress events back:
   *   {type:"start"} {type:"thinking", text} {type:"token", text} {type:"done", ...stats} {type:"error"}
   */
  app.post("/api/chat", express.json({ limit: "12mb" }), async (req, res) => {
    const { prompt, fileText, fileName, numCtx, think, messages } = req.body ?? {};

    const chatMessages: Array<{ role: string; content: string }> = [];
    if (Array.isArray(messages)) {
      for (const m of messages) {
        if (
          m &&
          typeof m === "object" &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim()
        ) {
          chatMessages.push({ role: m.role, content: m.content });
        }
      }
    }

    if (chatMessages.length === 0) {
      if (typeof prompt !== "string" || !prompt.trim()) {
        res.status(400).json({ error: "prompt or messages is required" });
        return;
      }
      const userContent = fileText
        ? `File "${fileName ?? "input.txt"}" (${estimateTokens(fileText)} tokens est.):\n\n${fileText}\n\n---\n\nRequest: ${prompt}`
        : prompt;
      chatMessages.push({ role: "user", content: userContent });
    }

    const effectiveNumCtx =
      typeof numCtx === "number" && Number.isFinite(numCtx) && numCtx >= 2048
        ? Math.min(262_144, Math.round(numCtx))
        : config.numCtx;

    res.writeHead(200, {
      "content-type": "application/x-ndjson",
      "cache-control": "no-cache",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.flushHeaders?.();
    const send = (obj: Record<string, unknown>) => {
      if (!res.writableEnded) res.write(JSON.stringify(obj) + "\n");
    };

    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abort.abort();
    });

    send({ type: "start", model: config.model, numCtx: effectiveNumCtx, stage: "evaluating" });

    try {
      const payload: Record<string, unknown> = {
        model: config.model,
        messages: [
          {
            role: "system",
            content: CHAT_SYSTEM_PROMPT,
          },
          ...chatMessages,
        ],
        options: { num_ctx: effectiveNumCtx },
        stream: true,
      };
      if (typeof think === "boolean") {
        payload.think = think;
      }

      const upstream = await fetch(`${config.ollamaBaseUrl}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(config.llmTimeoutMs * 2)]),
      });

      if (!upstream.ok || !upstream.body) {
        const detail = (await upstream.text().catch(() => "")).slice(0, 300);
        send({ type: "error", message: `Ollama HTTP ${upstream.status}: ${detail}` });
        res.end();
        return;
      }

      const decoder = new TextDecoder();
      let buf = "";
      const started = Date.now();
      for await (const chunk of upstream.body) {
        buf += decoder.decode(chunk as Uint8Array, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          let parsed: any;
          try {
            parsed = JSON.parse(line);
          } catch {
            continue;
          }
          const thinkingPiece: string = parsed.message?.thinking ?? "";
          if (thinkingPiece) {
            send({ type: "thinking", text: thinkingPiece });
          }
          const piece: string = parsed.message?.content ?? "";
          if (piece) {
            send({ type: "token", text: piece });
          }
          if (parsed.done) {
            const elapsedSec = (Date.now() - started) / 1000;
            send({
              type: "done",
              promptTokens: parsed.prompt_eval_count ?? null,
              responseTokens: parsed.eval_count ?? null,
              elapsedSec: Math.round(elapsedSec * 10) / 10,
              tokensPerSec:
                parsed.eval_count && elapsedSec > 0
                  ? Math.round((parsed.eval_count / elapsedSec) * 10) / 10
                  : null,
              doneReason: parsed.done_reason ?? null,
            });
          }
        }
      }
      if (!res.writableEnded) res.end();
    } catch (err) {
      if (abort.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      if (!res.writableEnded) res.end();
    }
  });

  app.get("/api/status", (_req, res) => {
    res.json(status);
  });

  /**
   * Real-time browser video as MJPEG (multipart/x-mixed-replace): an <img> pointed here plays the
   * Chrome screencast of the page under test (cursor, typing, navigation). Frames only flow while a
   * scenario runs in this process; the static /api/live/latest frame remains the fallback.
   */
  app.get("/api/live/stream", (req, res) => {
    const boundary = "poframe";
    res.writeHead(200, {
      "content-type": `multipart/x-mixed-replace; boundary=${boundary}`,
      "cache-control": "no-store, no-cache, must-revalidate",
      connection: "keep-alive",
      pragma: "no-cache",
    });
    const write = (frame: Buffer) => {
      try {
        res.write(`--${boundary}\r\ncontent-type: image/jpeg\r\ncontent-length: ${frame.length}\r\n\r\n`);
        res.write(frame);
        res.write("\r\n");
      } catch {
        /* client went away */
      }
    };
    // Recent frame first, so the image is not blank until the page repaints.
    if (liveStream.latest && Date.now() - liveStream.latestAt < 60_000) write(liveStream.latest);
    liveStream.on("frame", write);
    req.on("close", () => liveStream.off("frame", write));
  });

  app.get("/api/live/latest", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await readLatestFrame());
  });

  app.get("/api/specs", async (_req, res) => {
    const files = await listSpecFiles();
    let selected = path.basename(config.specFile);
    if (!fsSync.existsSync(config.specFile) && files.length > 0) {
      const fallback = resolveSafeSpecPath(files[0].name);
      if (fallback) {
        config.specFile = fallback;
        status.specFile = fallback;
        selected = files[0].name;
      }
    }
    res.json({ specsDir, selected, files });
  });

  app.get("/api/specs/:name", async (req, res) => {
    const filePath = resolveSafeSpecPath(req.params.name);
    if (!filePath) {
      res.status(400).json({ error: "Invalid spec file name." });
      return;
    }
    try {
      const [content, stat] = await Promise.all([
        fs.readFile(filePath, "utf8"),
        fs.stat(filePath),
      ]);
      res.json({
        name: req.params.name,
        content,
        sizeBytes: stat.size,
        estimatedTokens: estimateTokens(content),
      });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      res.status(code === "ENOENT" ? 404 : 500).json({
        error: code === "ENOENT" ? "Spec file not found." : "Failed to read spec file.",
      });
    }
  });

  app.post("/api/spec", express.json(), async (req, res) => {
    const name = req.body?.name;
    const filePath = resolveSafeSpecPath(name);
    if (!filePath) {
      res.status(400).json({ error: "Invalid spec file name." });
      return;
    }
    if (!fsSync.existsSync(filePath)) {
      res.status(404).json({ error: "Spec file not found." });
      return;
    }
    config.specFile = filePath;
    status.specFile = filePath;
    const matchedUrl = applySpecAppMatch(config.specFile);
    if (matchedUrl) status.appBaseUrl = matchedUrl;
    broadcast("status", status);
    res.json({ selected: name, specFile: config.specFile, appBaseUrl: config.appBaseUrl });
  });

  app.post("/api/plan", express.json(), (req, res) => {
    if (status.phase !== "idle") {
      res.status(409).json({ error: `Runner is currently ${status.phase}.` });
      return;
    }
    const body = req.body ?? {};
    if (body.specFile !== undefined) {
      const filePath = resolveSafeSpecPath(body.specFile);
      if (!filePath || !fsSync.existsSync(filePath)) {
        res.status(400).json({ error: "Invalid or missing specFile." });
        return;
      }
      config.specFile = filePath;
      status.specFile = filePath;
      const matchedUrl = applySpecAppMatch(config.specFile);
      if (matchedUrl) status.appBaseUrl = matchedUrl;
    }
    if (typeof body.think === "boolean") {
      status.think = body.think;
    }

    activeAbort = new AbortController();
    status.phase = "planning";
    status.startedAt = new Date().toISOString();
    status.lastError = null;
    broadcast("status", status);
    res.status(202).json({ started: true });

    executePlan({ think: status.think, signal: activeAbort.signal })
      .then((scenarios) => {
        const payload = { scenarios };
        lastBacklogStr = JSON.stringify(payload);
        broadcast("backlog", payload);
      })
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          status.lastError = err instanceof Error ? err.message : String(err);
        }
      })
      .finally(() => {
        activeAbort = null;
        status.phase = "idle";
        status.startedAt = null;
        broadcast("status", status);
      });
  });

  app.post("/api/run", express.json(), (req, res) => {
    if (status.phase !== "idle") {
      res.status(409).json({ error: `Runner is currently ${status.phase}.` });
      return;
    }

    const body = req.body ?? {};
    if (body.specFile !== undefined) {
      const filePath = resolveSafeSpecPath(body.specFile);
      if (!filePath || !fsSync.existsSync(filePath)) {
        res.status(400).json({ error: "Invalid or missing specFile." });
        return;
      }
      config.specFile = filePath;
      status.specFile = filePath;
    }
    const rawUrl: string = typeof body.appBaseUrl === "string" ? body.appBaseUrl.trim() : "";
    if (/^https?:\/\//i.test(rawUrl)) {
      config.appBaseUrl = rawUrl;
      status.appBaseUrl = rawUrl;
    } else {
      // No explicit URL: keep the spec and its registered app URL in sync.
      const matchedUrl = applySpecAppMatch(config.specFile);
      if (matchedUrl) status.appBaseUrl = matchedUrl;
    }
    if (typeof body.headed === "boolean") {
      status.headed = body.headed;
    }
    if (typeof body.think === "boolean") {
      status.think = body.think;
    }
    if (typeof body.humanMode === "boolean") {
      config.humanMode = body.humanMode;
      status.humanMode = body.humanMode;
    }

    activeAbort = new AbortController();
    status.phase = "running";
    status.startedAt = new Date().toISOString();
    status.lastError = null;
    broadcast("status", status);
    res.status(202).json({ started: true });

    executeRun({
      headed: status.headed,
      think: status.think,
      signal: activeAbort.signal,
      scenarioIds: Array.isArray(body.scenarioIds) ? body.scenarioIds.filter((x: unknown) => typeof x === "string") : undefined,
    })
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          status.lastError = err instanceof Error ? err.message : String(err);
        }
      })
      .finally(() => {
        activeAbort = null;
        status.phase = "idle";
        status.startedAt = null;
        broadcast("status", status);
      });
  });

  app.post("/api/auto", express.json(), (req, res) => {
    if (status.phase !== "idle") {
      res.status(409).json({ error: `Runner is currently ${status.phase}.` });
      return;
    }
    const body = req.body ?? {};
    const matchedUrl = applySpecAppMatch(config.specFile);
    if (matchedUrl) status.appBaseUrl = matchedUrl;
    if (typeof body.headed === "boolean") status.headed = body.headed;
    if (typeof body.humanMode === "boolean") {
      config.humanMode = body.humanMode;
      status.humanMode = body.humanMode;
    }
    activeAbort = new AbortController();
    status.phase = "planning";
    status.startedAt = new Date().toISOString();
    status.lastError = null;
    broadcast("status", status);
    res.status(202).json({ started: true });

    executeAuto({
      headed: status.headed,
      think: status.think,
      signal: activeAbort.signal,
      skipDiscovery: body.skipDiscovery === true,
      onPhase: (p) => {
        status.phase = p;
        broadcast("status", status);
      },
    })
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          status.lastError = err instanceof Error ? err.message : String(err);
        }
      })
      .finally(() => {
        activeAbort = null;
        status.phase = "idle";
        status.startedAt = null;
        broadcast("status", status);
      });
  });

  app.get("/api/discovery", async (_req, res) => {
    res.json((await loadDiscovery()) ?? { personas: {} });
  });

  app.get("/api/summary", async (_req, res) => {
    try {
      res.type("text/markdown").send(await fs.readFile(summaryFile(), "utf8"));
    } catch {
      res.status(404).json({ error: "No report yet." });
    }
  });

  app.post("/api/stop", (_req, res) => {
    if (activeAbort) {
      activeAbort.abort();
      res.json({ stopping: true });
    } else {
      res.json({ stopping: false });
    }
  });

  app.get("/api/tickets", async (_req, res) => {
    const tickets = await loadTickets();
    res.json({ tickets });
  });

  app.patch("/api/tickets/:id", express.json(), async (req, res) => {
    const nextStatus = req.body?.status as TicketStatus | undefined;
    if (!nextStatus || !["TODO", "IN_PROGRESS", "DONE"].includes(nextStatus)) {
      res.status(400).json({ error: "status must be TODO, IN_PROGRESS, or DONE." });
      return;
    }
    const tickets = await loadTickets();
    const idx = tickets.findIndex((t) => t.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: `Ticket ${req.params.id} not found.` });
      return;
    }
    const updated = {
      ...tickets[idx],
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    tickets[idx] = updated;
    await saveTickets(tickets);
    const payload = { tickets };
    lastTicketsStr = JSON.stringify(payload);
    broadcast("tickets", payload);
    res.json(updated);
  });

  app.get("/api/report", async (_req, res) => {
    const report = await loadReport();
    res.json(report ?? { runId: null, model: config.model, startedAt: null, scenarios: [] });
  });

  app.get("/api/backlog", async (_req, res) => {
    try {
      res.json(JSON.parse(await fs.readFile(backlogFile(), "utf8")));
    } catch {
      res.json({ scenarios: [] });
    }
  });

  app.get("/api/model", async (_req, res) => {
    try {
      const [tagsRes, psRes, showRes] = await Promise.allSettled([
        fetch(`${config.ollamaBaseUrl}/api/tags`, { signal: AbortSignal.timeout(5_000) }),
        fetch(`${config.ollamaBaseUrl}/api/ps`, { signal: AbortSignal.timeout(5_000) }),
        fetch(`${config.ollamaBaseUrl}/api/show`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: config.model }),
          signal: AbortSignal.timeout(5_000),
        }),
      ]);

      if (tagsRes.status !== "fulfilled" || !tagsRes.value.ok) {
        throw new Error("Ollama unreachable");
      }

      const tagsData = (await tagsRes.value.json()) as {
        models?: Array<{ name: string; size?: number; details?: { context_length?: number } }>;
      };
      const isModelMatch = (name: string) =>
        name === config.model || name.split(":")[0] === config.model.split(":")[0];

      const match = (tagsData.models ?? []).find((m) => isModelMatch(m.name));

      let loadedContextLength: number | null = null;
      if (psRes.status === "fulfilled" && psRes.value.ok) {
        const psData = (await psRes.value.json().catch(() => ({}))) as {
          models?: Array<{ name: string; context_length?: number }>;
        };
        const psMatch = (psData.models ?? []).find((m) => isModelMatch(m.name));
        if (typeof psMatch?.context_length === "number") {
          loadedContextLength = psMatch.context_length;
        }
      }

      let maxContextLength: number | null =
        typeof match?.details?.context_length === "number" ? match.details.context_length : null;
      if (showRes.status === "fulfilled" && showRes.value.ok) {
        const showData = (await showRes.value.json().catch(() => ({}))) as {
          model_info?: Record<string, unknown>;
        };
        const info = showData.model_info ?? {};
        for (const [key, value] of Object.entries(info)) {
          if (key.endsWith(".context_length") && typeof value === "number") {
            maxContextLength = value;
            break;
          }
        }
      }

      const contextLength = maxContextLength ? Math.min(config.numCtx, maxContextLength) : config.numCtx;

      res.json({
        running: true,
        model: config.model,
        available: Boolean(match),
        sizeBytes: match?.size ?? null,
        installed: (tagsData.models ?? []).map((m) => m.name),
        contextLength,
        loadedContextLength,
        maxContextLength,
      });
    } catch {
      res.json({
        running: false,
        model: config.model,
        available: false,
        installed: [],
        contextLength: config.numCtx,
        loadedContextLength: null,
        maxContextLength: null,
      });
    }
  });

  app.get("/api/events", (req, res) => {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    res.write(": connected\n\n");
    const client: SseClient = { res };
    clients.add(client);

    res.write(`event: status\ndata: ${JSON.stringify(status)}\n\n`);

    // Send the current snapshots immediately; skip replaying old event logs.
    loadReport().then((report: RunReport | null) => {
      if (report) {
        const str = JSON.stringify(report);
        lastReportStr = str;
        res.write(`event: report\ndata: ${str}\n\n`);
      }
    });
    readBacklogRaw().then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          const str = JSON.stringify(parsed);
          lastBacklogStr = str;
          res.write(`event: backlog\ndata: ${str}\n\n`);
        } catch {
          /* ignore malformed backlog */
        }
      }
    });
    readLatestFrame().then((frame) => {
      if (frame) {
        res.write(`event: frame\ndata: ${JSON.stringify(frame)}\n\n`);
      }
    });
    loadTickets().then((tickets) => {
      const str = JSON.stringify({ tickets });
      lastTicketsStr = str;
      res.write(`event: tickets\ndata: ${str}\n\n`);
    });
    fs.stat(eventsFile()).then((s) => (eventsOffset = s.size)).catch(() => {});

    req.on("close", () => clients.delete(client));
  });

  const dashboardDist = path.join(packageRoot, "dashboard", "dist");
  const indexHtml = path.join(dashboardDist, "index.html");
  const hasDashboard = fsSync.existsSync(indexHtml);

  if (hasDashboard) {
    app.use(express.static(dashboardDist));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api/")) return next();
      res.sendFile(indexHtml);
    });
  } else {
    app.get("/", (_req, res) => {
      res
        .status(503)
        .type("html")
        .send(
          `<!doctype html><html><body style="font-family:system-ui;background:#020617;color:#e2e8f0;padding:2rem">` +
            `<h1>PO Agent Dashboard Not Built</h1>` +
            `<p>Run <code>npm run dashboard:build</code> in <code>${packageRoot}</code> and refresh.</p>` +
            `</body></html>`
        );
    });
  }

  // Tail artifacts/events.jsonl + watch run-report.json, backlog.json & tickets.json → SSE
  const tail = setInterval(async () => {
    try {
      const stat = await fs.stat(eventsFile()).catch(() => null);
      if (stat && stat.size > eventsOffset) {
        const fh = await fs.open(eventsFile(), "r");
        const buf = Buffer.alloc(stat.size - eventsOffset);
        await fh.read(buf, 0, buf.length, eventsOffset);
        await fh.close();
        eventsOffset = stat.size;
        for (const line of buf.toString("utf8").split("\n")) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed?.type === "llm-stream") {
              broadcast("llm", line);
              continue;
            }
            broadcast("log", line);
            if (parsed?.type === "frame") {
              broadcast("frame", line);
            }
          } catch {
            broadcast("log", line);
          }
        }
      }

      const report = await loadReport().catch(() => null);
      if (report) {
        const str = JSON.stringify(report);
        if (str !== lastReportStr) {
          lastReportStr = str;
          broadcast("report", str);
        }
      }

      const backlogRaw = await readBacklogRaw();
      if (backlogRaw) {
        try {
          const str = JSON.stringify(JSON.parse(backlogRaw));
          if (str !== lastBacklogStr) {
            lastBacklogStr = str;
            broadcast("backlog", str);
          }
        } catch {
          /* ignore */
        }
      }

      const tickets = await loadTickets().catch(() => null);
      if (tickets) {
        const str = JSON.stringify({ tickets });
        if (str !== lastTicketsStr) {
          lastTicketsStr = str;
          broadcast("tickets", str);
        }
      }
    } catch {
      /* keep polling */
    }
  }, 250);

  const server = http.createServer(app);
  const actualPort = await listenWithFallback(
    server,
    opts.port ?? config.serverPort,
    Boolean(opts.explicitPort)
  );
  const url = `http://localhost:${actualPort}`;

  console.log(`PO Agent dashboard: ${url}`);
  console.log(`  artifacts:  ${url}/api/artifacts/videos/...`);
  console.log(`  report:     ${url}/api/report`);
  console.log(`  SSE feed:   ${url}/api/events`);
  if (!hasDashboard) {
    console.warn(`  warning:    dashboard/dist not found — run "npm run dashboard:build" to build the UI.`);
  }
  console.log(`Press Ctrl+C to stop.`);

  if (opts.open) {
    await openDashboardTab(url);
  }

  const close = () => {
    clearInterval(tail);
    for (const c of clients) {
      try {
        c.res.end();
      } catch {
        /* ignore */
      }
    }
    clients.clear();
    server.close();
  };

  const shutdown = () => {
    close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  return { url, port: actualPort, close };
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const resolvedArg = path.resolve(entry);
  const resolvedSelf = path.resolve(fileURLToPath(import.meta.url));
  return process.platform === "win32"
    ? resolvedArg.toLowerCase() === resolvedSelf.toLowerCase()
    : resolvedArg === resolvedSelf;
}

if (isDirectRun()) {
  startServer({ open: false }).catch((err) => {
    console.error("Server failed to start:", err);
    process.exit(1);
  });
}
