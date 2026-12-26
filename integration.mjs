import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const origin = process.env.MANDILENS_URL || "http://127.0.0.1:5191";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  p.setDefaultTimeout(9000);
  const calls = new Set(),
    errors = [];
  p.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/")) calls.add(path.slice(8));
    if (/^\/(data|Tomato|Rice|Onion|Wheat)\.json$/i.test(path))
      errors.push(path);
  });
  p.on("pageerror", (e) => errors.push(e.message));
  const text = (sel, hasText) =>
    p.locator(sel).filter({ hasText }).first().waitFor();
  const button = (name) => p.getByRole("button", { name });
  const reference = await p.request.get(
    origin + "/api/v1/mandis/latest?crop=Tomato&date=2026-12-26&limit=1",
    { timeout: 90000 },
  );
  assert(reference.ok());
  const { market_count: count, median } = await reference.json();
  assert(count >= 100 && median > 0);
  await p.goto(origin + "/?day=26/12/2026");
  await text("article", count + " mandis");
  await text("time.updated", /Last updated .*IST/);
  await text(".price", "₹" + median.toLocaleString("en-IN"));
  await button("Mandis · " + count).click();
  await text(".pages", "1–50 of " + count);
  await button("Next").click();
  await text(".pages", "51–100 of " + count);
  await p.reload();
  await text(".pages", "51–100 of " + count);
  await p.getByLabel("History range").selectOption("366");
  await text("article", "26 Dec 2025");
  await p.getByLabel("Variety", { exact: true }).selectOption("deshi");
  await p.getByLabel("Grade", { exact: true }).selectOption("local");
  await text(".row", "deshi");
  await p.locator("summary").first().click();
  await text(".row p", "Modal");
  await button("Wheat").click();
  await button("Onion").click();
  await button("Rice").click();
  await p.getByLabel("Jump to date").fill("2026-11-17");
  await p.getByLabel("State or union territory").selectOption("20");
  await p
    .getByLabel("District", { exact: true })
    .selectOption({ label: "Belagavi" });
  await text(".price", "₹5,597.5");
  await text("article", "limited");
  await p.locator("summary").last().click();
  await text(".row p", "Disputed range");
  await button("Compare").click();
  await p.getByLabel("Region 2").selectOption("0");
  await text("dialog", "absolute difference");
  await p.reload();
  await text("dialog", "absolute difference");
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(origin + "/?crop=Tomato&day=2026-12-18&region=39");
  await p
    .getByLabel("District", { exact: true })
    .selectOption({ label: "Fatehpur" });
  await text(".list", "No reports");
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.route("**/api/v1/data-status", (r) => r.abort());
  await p.reload();
  await button("Retry").waitFor();
  await p.unroute("**/api/v1/data-status");
  await button("Retry").click();
  await text(".list", "No reports");
  assert.deepEqual(errors, []);
  assert.equal(calls.size, 10);
  console.log("Passed:", [...calls].join(", "));
} finally {
  await browser.close();
}
