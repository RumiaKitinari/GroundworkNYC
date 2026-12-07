// Invoked by the account browser harness after verification and brief submission.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

module.exports = async function productJourney(page, device) {
  const output = process.env.PRODUCT_SCREENSHOTS;
  const locate = selector => page.locator(selector);
  async function capture(name, selector) {
    const element = locate(selector).first();
    await element.waitFor({state: "visible"});
    await element.evaluate(el => el.scrollIntoView({block: "start", behavior: "instant"}));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " overflow");
    if (output) {
      await fs.mkdir(output, {recursive: true});
      await page.screenshot({path: path.join(output, device + "-" + name + ".png"), animations: "disabled"});
    }
  }
  async function download(selector, expected) {
    const [file] = await Promise.all([page.waitForEvent("download"), locate(selector).click()]);
    assert.match(await fs.readFile(await file.path(), "utf8"), expected);
  }
  await locate('.workspace[aria-busy="false"]').waitFor({timeout: 90000});
  await capture("discovery", "#rankingTable");
  await locate('[data-destination="compare"]').click();
  await locate("#addComparison").selectOption({index: 1});
  await locate("#addComparison").selectOption({index: 1});
  assert.equal(await locate("#compareBoard [data-open-id]").count(), 2);
  await capture("comparison", "#compareBoard");
  await locate('[data-destination="analyze"]').click();
  for (const view of ["scorecard", "access", "whitespace"]) {
    await locate('[data-view="' + view + '"]').click();
    if (view === "scorecard") {
      await locate("#residentDetails > summary").click();
      await locate("#rwCompareArea").selectOption({index: 1});
      await locate(".rw-area-names > div").nth(1).waitFor();
      await locate("#residentDetails > summary").click();
    } else if (view === "whitespace") {
      await locate("#competitionSearch").fill("no matching restaurant name");
      assert.match(await locate("#competitionResultCount").innerText(), /0 of 0/);
      await locate("#competitionClearFilter").click();
      assert.equal(await locate("#competitionSearch").inputValue(), "");
      await locate(".competition-area-card").nth(1).waitFor();
    } else {
      await page.waitForFunction(() => !document.querySelector("#accessOriginRows")?.textContent.includes("Loading"));
    }
    await capture(view, '[data-panel="' + view + '"]');
  }
  await locate('[data-destination="plan"]').click();
  await locate("#propertyRecordType").selectOption("synthetic");
  await locate("#leaseBoard .synthetic-card").first().waitFor();
  assert.ok(await locate("#propertyRecordType").evaluate(el => el === document.activeElement));
  const property = locate("#leaseBoard [data-save-property]").first();
  await property.click();
  assert.equal(await property.getAttribute("aria-pressed"), "true");
  await capture("property", "#leaseBoard");
  await locate('[data-view="menu"]').click();
  await locate("#menuCustomName").fill("Lemon risotto");
  await locate("#menuCustomForm button").click();
  assert.equal(await locate("#menuSaved [data-menu-name]").first().inputValue(), "Lemon risotto");
  await download("#menuExport", /Lemon risotto/);
  await capture("menu", "#menuSaved");
  await locate('[data-view="finance"]').click();
  await locate("#economicsResults > .economics-kpis").waitFor();
  await locate("#scenarioLibraryHeading").click();
  await locate("#scenarioName").fill("Evening service");
  await locate('#saveScenarioForm button[type="submit"]').click();
  await locate("#scenarioLibrary").getByText("Evening service", {exact: true}).first().waitFor();
  await capture("economics", "#economicsResults");
  await locate('[data-view="workspace"]').click();
  await locate("#businessCashChart").waitFor();
  await locate('[data-business-check="property_visit"]').check();
  await capture("business-plan", "#businessPlanResults");
  await locate("#businessPlanResults summary").first().click();
  await download("#businessExport", /cash_balance_usd/);
  await locate('[data-destination="report"]').click();
  await locate("#reportBoard summary").filter({hasText: /^Menu Plan$/}).click();
  await locate("#reportBoard").getByText("Lemon risotto", {exact: true}).waitFor();
  await capture("report", "#reportBoard");
  const pdf = await page.pdf({format: "Letter", preferCSSPageSize: true});
  assert.ok(pdf.subarray(0, 5).equals(Buffer.from("%PDF-")) && pdf.byteLength > 8000);
  await page.waitForFunction(() => document.querySelector("#workspaceSyncStatus").textContent.toLowerCase() === "saved to account");
  await page.reload();
  await locate('.workspace[aria-busy="false"]').waitFor({timeout: 90000});
  await locate('[data-destination="report"]').click();
  await locate("#reportBoard summary").filter({hasText: /^Menu Plan$/}).click();
  assert.match(await locate("#reportBoard").innerText(), /Lemon risotto/);
  await locate('[data-destination="compare"]').click();
  assert.equal(await locate("#compareBoard [data-open-id]").count(), 2);
  console.log(device + " signed-in product journey passed, including persisted comparison and exports");
};
