import { EventEmitter } from "node:events";
import type { Page } from "playwright";

/**
 * In-process live video of the browser under test. Chrome's screencast (CDP) pushes a JPEG
 * every time the page repaints; the server streams them as MJPEG (/api/live/stream), so
 * the dashboard shows the real browser: navigation, cursor movement and typing, not
 * one screenshot per step.
 */
class LiveStream extends EventEmitter {
  latest: Buffer | null = null;
  latestAt = 0;
  publish(frame: Buffer): void {
    this.latest = frame;
    this.latestAt = Date.now();
    this.emit("frame", frame);
  }
}

export const liveStream = new LiveStream();
liveStream.setMaxListeners(50);

/** Start screencasting `page` into `liveStream`. Best effort: returns a no-op stop on failure. */
export async function startScreencast(page: Page): Promise<() => Promise<void>> {
  try {
    const cdp = await page.context().newCDPSession(page);
    cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number }) => {
      liveStream.publish(Buffer.from(f.data, "base64"));
      cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 80, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
    return async () => {
      await cdp.send("Page.stopScreencast").catch(() => {});
      await cdp.detach().catch(() => {});
    };
  } catch {
    return async () => {};
  }
}
