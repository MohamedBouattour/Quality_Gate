import http from "node:http";
import { spawn } from "node:child_process";

/** Port the dashboard build watcher's live-reload server listens on (see dashboard/vite.config.ts). */
const LIVE_RELOAD_PORT = Number(process.env.PO_LIVERELOAD_PORT ?? 35729);

/** Open a URL in the user's default browser without blocking or crashing on failure. */
export function openBrowser(url: string): void {
  const child =
    process.platform === "win32"
      ? spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true })
      : process.platform === "darwin"
        ? spawn("open", [url], { detached: true, stdio: "ignore" })
        : spawn("xdg-open", [url], { detached: true, stdio: "ignore" });

  child.on("error", () => {});
  child.unref();
}

/** Tiny HTTP helper with a hard timeout; resolves null on any failure. */
function requestJson(
  path: string,
  method: "GET" | "POST",
  timeoutMs = 600
): Promise<{ count?: number; notified?: number } | null> {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "localhost", port: LIVE_RELOAD_PORT, path, method, timeout: timeoutMs },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    req.end();
  });
}

/**
 * Open the dashboard, tab-aware:
 *  - If a dashboard tab is already open (registered on the build watcher's
 *    live-reload server), refresh THAT tab instead of opening a duplicate.
 *  - Otherwise open a new browser tab as usual.
 */
export async function openDashboardTab(url: string): Promise<void> {
  const info = await requestJson("/__livereload/clients", "GET");
  if (info && typeof info.count === "number" && info.count > 0) {
    await requestJson("/__livereload/notify", "POST");
    console.log(
      `  dashboard tab already open (${info.count}) — refreshed it instead of opening a new tab.`
    );
    return;
  }
  openBrowser(url);
}
