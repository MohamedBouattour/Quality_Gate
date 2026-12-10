#!/usr/bin/env node
import fsSync from "node:fs";
import path from "node:path";
import { config, packageRoot } from "./config.js";
import { startServer } from "./server/index.js";
import { executeAuto, executeDiscover, executePlan, executeRun } from "./workflow.js";

const USAGE = `PO Agent — autonomous Product Owner / UAT verification (local LLM + Playwright MCP)

Usage:
  po-agent [options]          Start the server and immediately open the web dashboard
  po-agent ui [options]       Alias for default start + open browser tab
  po-agent serve [options]    Start the server without opening a browser tab
  po-agent auto [options]     Full autonomous loop: discover → reason scenarios → run NRT → report
  po-agent discover           Browse every account, describe screens (artifacts/discovery.json)
  po-agent plan               Stage A: parse spec + personas into artifacts/backlog.json
  po-agent run [options]      Stage B: execute every scenario in isolated agent loops

Options:
  -p, --port <number>         Port to listen on (default: ${config.serverPort})
      --open                  Open the web dashboard in the default browser
      --no-open               Do not open a browser tab automatically
      --headed                Show the Chromium browser window during run
      --headless              Force headless Chromium during run
  -v, --version               Show CLI version
  -h, --help                  Show this help message
`;

function getVersion(): string {
  try {
    const pkg = JSON.parse(fsSync.readFileSync(path.join(packageRoot, "package.json"), "utf8")) as {
      version?: string;
    };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

interface ParsedCli {
  command?: string;
  port?: number;
  explicitPort: boolean;
  open?: boolean;
  headed?: boolean;
  help: boolean;
  version: boolean;
}

function parsePort(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`Invalid port "${raw}". Expected an integer between 1 and 65535.`);
  }
  return n;
}

function parseArgs(argv: string[]): ParsedCli {
  const result: ParsedCli = { explicitPort: false, help: false, version: false };
  const positionals: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      result.help = true;
    } else if (arg === "-v" || arg === "--version") {
      result.version = true;
    } else if (arg === "--no-open") {
      result.open = false;
    } else if (arg === "--open") {
      result.open = true;
    } else if (arg === "--headed") {
      result.headed = true;
    } else if (arg === "--headless") {
      result.headed = false;
    } else if (arg === "-p" || arg === "--port") {
      const next = argv[++i];
      if (!next) throw new Error(`Missing value for ${arg}.`);
      result.port = parsePort(next);
      result.explicitPort = true;
    } else if (arg.startsWith("--port=")) {
      result.port = parsePort(arg.slice("--port=".length));
      result.explicitPort = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positionals.push(arg);
    }
  }

  result.command = positionals[0];
  if (positionals.length > 1) {
    throw new Error(`Unexpected argument: ${positionals[1]}`);
  }
  return result;
}

async function main(): Promise<void> {
  const cli = parseArgs(process.argv.slice(2));

  if (cli.help) {
    console.log(USAGE);
    return;
  }
  if (cli.version) {
    console.log(getVersion());
    return;
  }

  switch (cli.command) {
    case undefined:
    case "ui":
    case "start":
    case "open":
      await startServer({
        port: cli.port,
        explicitPort: cli.explicitPort,
        open: cli.open ?? true,
      });
      return;
    case "serve":
      await startServer({
        port: cli.port,
        explicitPort: cli.explicitPort,
        open: cli.open ?? false,
      });
      return;
    case "auto":
      await executeAuto({ headed: cli.headed });
      return;
    case "discover":
      await executeDiscover({ headed: cli.headed });
      return;
    case "plan":
      await executePlan();
      return;
    case "run":
      await executeRun({ headed: cli.headed });
      return;
    default:
      console.error(`Unknown command: ${cli.command}\n`);
      console.log(USAGE);
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\n✗ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
