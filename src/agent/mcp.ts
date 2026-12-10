import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { config, videoDir } from "../config.js";

export interface McpHandle {
  client: Client;
  tools: Array<{ name: string; description?: string; inputSchema: unknown }>;
  close: () => Promise<void>;
}

/**
 * Launch a fresh, isolated Playwright MCP server (stdio) for one scenario.
 * A new process per scenario guarantees cookies/sessions never leak between personas.
 */
export async function createPlaywrightMcp(opts?: { headed?: boolean }): Promise<McpHandle> {
  const useHeadless = opts?.headed !== undefined ? !opts.headed : config.headless;
  const baseArgs = config.mcpArgs.filter((a) => a !== "--headless");
  if (useHeadless) baseArgs.push("--headless");

  const outputArgs = ["--output-dir", videoDir];
  const isWin = process.platform === "win32";

  // On Windows, npx must be spawned through cmd.exe
  const command = isWin ? "cmd" : config.mcpCommand;
  const args = isWin
    ? ["/c", config.mcpCommand, ...baseArgs, ...outputArgs]
    : [...baseArgs, ...outputArgs];

  const connect = async (): Promise<{ transport: StdioClientTransport; client: Client }> => {
    const transport = new StdioClientTransport({ command, args });
    const client = new Client({ name: "po-agent", version: "0.1.0" });
    await client.connect(transport);
    return { transport, client };
  };

  // npx occasionally fails to spawn the MCP server under load
  // ("Connection closed") — retry once after a short pause.
  let transport: StdioClientTransport;
  let client: Client;
  try {
    ({ transport, client } = await connect());
  } catch (err) {
    const first = (err as Error).message;
    await new Promise((r) => setTimeout(r, 3_000));
    try {
      ({ transport, client } = await connect());
    } catch (retryErr) {
      throw new Error(
        `Failed to start Playwright MCP (${config.mcpCommand} ${config.mcpArgs.join(" ")}).\n` +
          `Make sure Node/npx is available and run once manually to warm the package cache.\n` +
          `Underlying error: ${first} / retry: ${(retryErr as Error).message}`
      );
    }
  }

  const { tools } = await client.listTools();

  return {
    client,
    tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
    close: async () => {
      try {
        await client.close();
      } catch {
        /* already gone */
      }
    },
  };
}

export function toOpenAiTools(mcpTools: McpHandle["tools"]): unknown[] {
  return mcpTools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description ?? "",
      parameters: t.inputSchema ?? { type: "object", properties: {} },
    },
  }));
}
