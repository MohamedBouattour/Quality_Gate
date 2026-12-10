const { chromium } = require("playwright");
const path = require("path");
const tmp = process.env.USERPROFILE + "\\AppData\\Local\\Temp\\opencode";
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1200 } });
  await p.goto("http://localhost:5173", { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: path.join(tmp, "redesign_dark.png"), fullPage: true });
  await p.click('button[aria-label="Switch to light theme"]');
  await p.waitForTimeout(600);
  await p.screenshot({ path: path.join(tmp, "redesign_light.png"), fullPage: true });
  await b.close();
  console.log("shots saved");
})().catch((e) => {
  console.error(String(e).slice(0, 500));
  process.exit(1);
});
