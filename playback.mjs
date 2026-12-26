import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 850 },
  });
  const counts = {};
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/v1/")) {
      const key = path.slice(8);
      counts[key] = (counts[key] || 0) + 1;
    }
  });
  await page.goto(process.env.MANDILENS_URL || "http://127.0.0.1:5191/");
  await page.locator(".list button").first().waitFor();
  await page.locator(".trend canvas").first().waitFor();
  await page.locator(".maplibregl-canvas").waitFor();
  for (let i = 0; i < 30; i++) {
    await page.mouse.move(456 + (i % 2), 426);
    if (i > 6 && (await page.locator("#tip").isVisible())) break;
    await page.waitForTimeout(200);
  }
  await page.locator("#tip").waitFor({ timeout: 1000 });
  console.log(await page.locator("#tip").innerText());
  console.log("Startup", counts);
  for (const key in counts) delete counts[key];
  const date = page.getByLabel("Jump to date");
  const start = await date.inputValue();
  await page.getByLabel("Play", { exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await page.waitForFunction(
      (d) => document.querySelector("[type=date]").value !== d,
      start,
    );
    await page.waitForFunction(
      (d) => document.querySelector("[type=date]").value === d,
      start,
    );
    console.log("Cumulative playback", i + 1, counts);
    assert.deepEqual(counts, { map: 13, rankings: 13 });
  }
  await page.getByLabel("Pause").click();
} finally {
  await browser.close();
}
