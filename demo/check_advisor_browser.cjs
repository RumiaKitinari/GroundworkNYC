const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const base = process.env.GROUNDWORK_BROWSER_URL || "http://127.0.0.1:5001";
const screenshots = process.env.ADVISOR_SCREENSHOTS;
const checkLive = process.argv.includes("--live");
const viewports = {
  desktop: {width: 1440, height: 960},
  mobile: {width: 390, height: 844},
};

async function screenshot(page, name) {
  if (!screenshots) return;
  fs.mkdirSync(screenshots, {recursive: true});
  await page.screenshot({path: path.join(screenshots, name + ".png"), animations: "disabled"});
}

async function checkLayout(page, theme) {
  const layout = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  assert.equal(layout.theme, theme);
  assert.ok(layout.overflow <= 1, "Page overflows by " + layout.overflow + " pixels");
}

async function sample(page, label, theme) {
  const preview = base + "/site-advisor-preview";
  await page.goto(preview, {waitUntil: "domcontentloaded"});
  const guest = page.getByRole("button", {name: "Continue as guest", exact: true});
  if (await guest.isVisible()) {
    const entered = page.waitForResponse(response => new URL(response.url()).pathname === "/auth/guest");
    await guest.click();
    assert.equal((await entered).status(), 302);
    await guest.waitFor({state: "hidden"});
  }
  assert.equal(new URL(page.url()).searchParams.get("advisor"), "sample");
  assert.equal(await page.locator("#siteAdvisorMode").inputValue(), "sample");
  for (const selector of ["#locationSelect", "#refreshButton", "#briefEditButton", "#analysisNavigation"]) {
    await page.locator(selector).waitFor({state: "hidden"});
  }
  await checkLayout(page, theme);
  await screenshot(page, label + "-sample");
  await page.getByRole("button", {name: "Generate Site Brief"}).click();
  await page.locator("#siteBriefResult").waitFor({state: "visible"});
  assert.match(await page.locator("#siteBriefResult").innerText(), /synthetic/i);
  await page.getByText("Compare a different scenario", {exact: true}).click();
  await page.getByLabel("Saved spend per guest").selectOption("65");
  await page.getByRole("button", {name: "Compare Top Three"}).click();
  await page.locator("#siteScenarioResult").waitFor({state: "visible"});
  assert.match(await page.locator("#siteScenarioResult").innerText(), /65/);
  await checkLayout(page, theme);
  await page.locator("#siteScenarioResult").evaluate(el => el.scrollIntoView({block: "start"}));
  await screenshot(page, label + "-sample-comparison");
}

async function live(page, label, theme) {
  await page.goto(base + "/?advisor=live", {waitUntil: "domcontentloaded"});
  await page.getByRole("button", {name: "New chat", exact: true}).waitFor();
  await page.locator('.workspace[aria-busy="false"]').waitFor();
  await checkLayout(page, theme);
  await screenshot(page, label + "-live");

  async function send(button) {
    const responsePromise = page.waitForResponse(response => new URL(response.url()).pathname === "/api/site-brief/chat");
    await button.click();
    const response = await responsePromise;
    const result = await response.json();
    assert.ok(response.ok(), JSON.stringify(result));
    await page.waitForFunction(() => document.querySelector("#advisorChatForm").getAttribute("aria-busy") === "false");
    return result;
  }

  async function ask(message) {
    await page.locator("#advisorChatMessage").fill(message);
    return send(page.getByRole("button", {name: "Send", exact: true}));
  }

  const initial = await ask("Where should I look for a $35 Italian dinner spot in Queens?");
  assert.ok(initial.cards.length, JSON.stringify(initial));
  const preview = await ask("What if I charge $50 per guest?");
  assert.ok(preview.preview);
  const apply = page.getByRole("button", {name: "Apply scenario", exact: true});
  await apply.waitFor();
  await page.locator("#advisorChatThread").scrollIntoViewIfNeeded();
  await checkLayout(page, theme);
  await screenshot(page, label + "-live-preview");
  const applied = await send(apply);
  assert.match(applied.scope, /\$50 per guest/);
  const undone = await send(page.getByRole("button", {name: "Undo applied scenario", exact: true}));
  assert.equal(undone.scope, initial.scope);
  assert.deepEqual(undone.cards.map(card => card.id), initial.cards.map(card => card.id));
  await page.getByRole("button", {name: "New chat", exact: true}).click();
  assert.equal(await page.locator("#advisorChatThread > *").count(), 0);

  await page.locator("#advisorResearchTools > summary").click();
  await page.locator('#siteDecisionLabForm input[name="average_check"]').first().fill("50");
  const labRequest = page.waitForResponse(response => new URL(response.url()).pathname === "/api/site-brief/decision-lab");
  await page.getByRole("button", {name: "Run Decision Lab", exact: true}).click();
  const labResponse = await labRequest;
  assert.ok(labResponse.ok());
  const lab = await labResponse.json();
  assert.equal(lab.summary.scenario_count, 2);
  assert.ok(lab.candidates.length);
  await page.locator("#siteDecisionLabResult").waitFor({state: "visible"});
  await checkLayout(page, theme);
  await page.locator("#siteDecisionLabResult").evaluate(el => el.scrollIntoView({block: "start"}));
  await screenshot(page, label + "-decision-lab");
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN});
  try {
    for (const [device, viewport] of Object.entries(viewports)) {
      for (const theme of ["light", "dark"]) {
        const label = device + "-" + theme;
        const page = await browser.newPage({viewport, colorScheme: theme, isMobile: device === "mobile", hasTouch: device === "mobile"});
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await sample(page, label, theme);
        if (checkLive) await live(page, label, theme);
        assert.deepEqual(errors, []);
        await page.close();
        console.log(label + " Advisor browser checks passed");
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
