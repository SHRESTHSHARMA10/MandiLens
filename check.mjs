import { chromium } from "playwright-core";
const b = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await b.newPage({ viewport: { width: 1360, height: 850 } });
p.on("pageerror", (e) => console.log(e.message));
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 140));
});
await p.goto("http://127.0.0.1:5191/");
await p.waitForTimeout(2200);
async function shot(v) {
  await p.screenshot({ path: v + ".png" });
}
await shot("desktop");
await p.mouse.move(456, 426);
await p.waitForTimeout(250);
console.log(await p.locator("#tip").innerText());
await p.mouse.click(456, 426);
await p.waitForTimeout(950);
console.log(p.url());
await p.locator(".crumb button").first().click();
await p.getByText("Compare", { exact: true }).click();
await p.locator("dialog h3").filter({ hasText: "₹" }).first().waitFor();
await shot("compare");
await p.keyboard.press("Escape");
await p.getByRole("button", { name: "Near me" }).click();
await p.getByLabel("Choose state").selectOption("21");
await p.getByLabel("Choose district").selectOption({ index: 1 });
await p.waitForTimeout(1250);
await shot("district");
await p.locator(".crumb button").last().press("Enter");
await p.waitForTimeout(1000);
await shot("state");
await p.locator(".crumb button").first().press("Enter");
await p.mouse.move(0, 0);
await p.setViewportSize({ width: 390, height: 844 });
await p.waitForTimeout(1700);
await shot("mobile");
await b.close();
