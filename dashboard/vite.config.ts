import { defineConfig } from "vitest/config";
import http from "node:http";
import process from "node:process";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const LIVE_RELOAD_PORT = Number(process.env.PO_LIVERELOAD_PORT ?? 35729);

/* ------------------------------------------------------------------ */
/* Live reload for `vite build --watch`                                */
/*                                                                     */
/* The dashboard dist/ is served by the Express backend, so dev-server */
/* HMR is not available there. This plugin:                            */
/*   1. starts a tiny SSE server (active only in --watch mode),        */
/*   2. injects a client <script> into the built index.html that       */
/*      subscribes to it and reloads the page on every rebuild,        */
/*   3. broadcasts "reload" from `closeBundle` after each rebuild.     */
/* Plain `vite build` is unaffected: no server, no injected script.    */
/* ------------------------------------------------------------------ */
function liveReloadPlugin() {
  let enabled = false;
  let server: http.Server | null = null;
  const clients = new Set<http.ServerResponse>();

  function broadcast() {
    for (const res of clients) res.write("event: reload\ndata: now\n\n");
  }

  function json(res: http.ServerResponse, body: unknown) {
    res.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
    });
    res.end(JSON.stringify(body));
  }

  function startServer() {
    if (server) return;
    server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname === "/__livereload" && req.method === "GET") {
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "access-control-allow-origin": "*",
        });
        res.write(": connected\n\n");
        clients.add(res);
        req.on("close", () => clients.delete(res));
      } else if (url.pathname === "/__livereload/clients" && req.method === "GET") {
        // Each open dashboard tab holds exactly one SSE connection.
        json(res, { count: clients.size });
      } else if (url.pathname === "/__livereload/notify" && req.method === "POST") {
        // Trigger refresh in every open tab from another process (e.g. the backend).
        broadcast();
        json(res, { notified: clients.size });
      } else {
        res.writeHead(404, { "access-control-allow-origin": "*" });
        res.end();
      }
    });
    // Heartbeat keeps idle SSE connections from being dropped.
    const heartbeat = setInterval(() => {
      for (const res of clients) res.write(": ping\n\n");
    }, 25_000);
    heartbeat.unref();
    server.on("error", (err) => {
      console.error(`[live-reload] server error: ${String(err)}`);
    });
    server.listen(LIVE_RELOAD_PORT, () => {
      console.log(
        `[live-reload] watching — browser auto-refreshes via http://localhost:${LIVE_RELOAD_PORT}/__livereload`
      );
    });
  }

  return {
    name: "po-live-reload",
    apply: "build" as const,
    configResolved(config: { build: { watch?: unknown } }) {
      enabled = Boolean(config.build.watch);
    },
    buildStart() {
      if (!enabled) return;
      startServer();
    },
    transformIndexHtml() {
      if (!enabled) return [];
      return [
        {
          tag: "script",
          attrs: { type: "module" },
          children: `
            var es = new EventSource("http://localhost:${LIVE_RELOAD_PORT}/__livereload");
            es.addEventListener("reload", function () { location.reload(); });
          `,
          injectTo: "head" as const,
        },
      ];
    },
    closeBundle() {
      if (!enabled) return;
      broadcast();
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), liveReloadPlugin()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    css: false,
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/test/**", "src/main.tsx", "**/*.d.ts"],
    },
  },
});
