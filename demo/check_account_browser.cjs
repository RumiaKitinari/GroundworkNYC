/* Start via check_account_browser.py to use the isolated server and Firebase REST test double. */
const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const [base, mailbox] = process.argv.slice(2);
const screenshots = process.env.ACCOUNT_SCREENSHOTS;

async function journey(browser, mobile) {
  const device = mobile ? "mobile" : "desktop";
  const email = device + "@example.test";
  const updated = device + "-updated@example.test";
  const password = "Our-restaurant-journey";
  const next = password + "-two";
  const finalPassword = password + "-three";
  const page = await browser.newPage({
    viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 960},
    colorScheme: mobile ? "dark" : "light", isMobile: mobile, hasTouch: mobile,
  });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  async function shot(state) {
    console.log(device, state);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), state);
    if (screenshots) {
      fs.mkdirSync(screenshots, {recursive: true});
      await page.screenshot({path: path.join(screenshots, device + "-" + state + ".png"), animations: "disabled"});
    }
  }
  function link(recipient, purpose) {
    const messages = fs.readFileSync(mailbox, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
    const requestTypes = {verifyEmail: "VERIFY_EMAIL", resetPassword: "PASSWORD_RESET", verifyAndChangeEmail: "VERIFY_AND_CHANGE_EMAIL"};
    const matching = messages.filter(message => message.email === recipient && message.purpose === requestTypes[purpose]);
    assert.ok(matching.length, "Expected a test action for " + purpose);
    return base + "/auth/action?" + new URLSearchParams({mode: purpose, oobCode: matching.at(-1).code});
  }
  async function submit(form) {
    await Promise.all([page.waitForNavigation({waitUntil: "domcontentloaded"}), form.locator('button[type="submit"]').click()]);
  }
  const auth = page.locator("#authForm");
  const recovery = page.locator("#welcomeOverlay > div .auth-profile:visible").first();
  async function login(address, secret) {
    await auth.locator("[name=email]").fill(address);
    await auth.locator("[name=password]").fill(secret);
    await submit(auth);
  }
  async function settings() {
    await page.getByRole("button", {name: "Workspace settings"}).click();
    const summary = page.locator(".auth-account-details > summary");
    if (!(await summary.evaluate(el => el.parentElement.open))) await summary.click();
  }
  async function brief(name) {
    await page.locator("#briefConceptName").fill(name);
    await page.locator("#briefConceptName").press("Enter");
    await page.locator("#cuisineSearch").fill("Italian");
    await page.locator("#cuisineSearch").press("Enter");
    await page.locator("#briefPriceTier").selectOption("$$");
  }
  await page.goto(base);
  await shot("signin");
  await page.keyboard.press("Tab");
  assert.ok(await page.locator("#welcomeOverlay").evaluate(el => el.contains(document.activeElement)));
  await page.locator('[data-auth-mode="signup"]').click();
  await shot("signup");
  assert.equal(await auth.locator("[name=password]").getAttribute("minlength"), "8");
  assert.equal(await auth.locator("[name=password]").getAttribute("maxlength"), "38");
  await auth.locator("[name=display_name]").fill("Brooklyn Kitchen");
  await auth.locator("[name=email]").fill(email);
  await auth.locator("[name=password]").fill(password);
  await auth.locator("[name=confirmation]").fill(password);
  await submit(auth);
  await shot("verification-sent");
  assert.equal((await page.request.get(base + "/api/workspace")).status(), 401);
  await page.goto(base);
  await login(email, password);
  assert.equal((await page.request.get(base + "/api/workspace")).status(), 401);
  await recovery.locator("[name=password]").fill(password);
  await submit(recovery);
  const verification = link(email, "verifyEmail");
  await page.goto(verification);
  await shot("verify");
  await submit(recovery);
  await page.locator('#welcomeOverlay .auth-notice').waitFor();
  await shot("verified");
  await page.goto(verification);
  await submit(recovery);
  assert.match(await page.locator("#welcomeOverlay .auth-error").innerText(), /used|invalid|expired/i);
  await shot("used-link");
  await page.goto(base);
  await login(email, "incorrect-password");
  await shot("signin-error");
  await login(email, password);
  await page.locator("#briefTitle").waitFor();
  await shot("onboarding");
  await brief("Bistro");
  await page.locator("#briefDescription").fill("Seasonal neighborhood kitchen");
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#briefDescription").value === "Seasonal neighborhood kitchen");
  await page.getByRole("button", {name: "Find Locations"}).click();
  await page.locator("#briefOverlay").waitFor({state: "hidden"});
  await page.waitForFunction(() => document.querySelector("#workspaceSyncStatus").textContent.toLowerCase() === "saved to account");
  if (process.env.CHECK_PRODUCT_JOURNEY === "1") await require("./check_product_browser.cjs")(page, device);
  await settings();
  await shot("settings");
  const profile = page.locator('form[action="/auth/settings"]');
  await profile.locator("[name=company]").fill("Kitchen Studio");
  await submit(profile);
  await page.locator(".auth-account .auth-notice").waitFor();
  assert.equal(await profile.locator("[name=company]").inputValue(), "Kitchen Studio");
  await page.getByText("Change password", {exact: true}).click();
  const change = page.locator('form[action="/auth/password"]');
  await change.locator("[name=current_password]").fill(password);
  await change.locator("[name=password]").fill(next);
  await change.locator("[name=confirmation]").fill(next);
  await shot("change-password");
  await submit(change);
  await Promise.all([
    page.waitForNavigation({waitUntil: "load"}),
    page.locator("[data-logout]").click(),
  ]);
  await page.locator("[data-recovery-open]").click();
  await shot("forgot");
  const forgot = page.locator("[data-forgot-form]");
  await forgot.locator("[name=email]").fill(email);
  await submit(forgot);
  await shot("reset-sent");
  await page.goto(link(email, "resetPassword"));
  await shot("reset");
  await recovery.locator("[name=password]").fill(finalPassword);
  await recovery.locator("[name=confirmation]").fill(finalPassword);
  await submit(recovery);
  await shot("reset-complete");
  // Sign in from a guest session to exercise the transfer prompt and merge.
  await page.getByRole("button", {name: "Continue as guest"}).click();
  await page.waitForFunction(() => window.GROUNDWORK_ACCESS === "guest" && document.querySelector(".app-frame").inert);
  await brief("Pizzeria");
  await page.getByRole("button", {name: "Find Locations"}).click();
  await page.locator("#briefOverlay").waitFor({state: "hidden"}).catch(async error => {
    const invalid = await page.locator("#briefForm :invalid, #briefForm [aria-invalid=true]").evaluateAll(fields => fields.map(field => field.id));
    throw new Error("Guest brief remained open. Invalid fields: " + invalid.join(", "), {cause: error});
  });
  await page.getByRole("button", {name: "Workspace settings"}).click();
  await page.locator('[data-auth-open="login"]').click();
  await login(email, finalPassword);
  await page.locator("#guestTransfer[open]").waitFor();
  await shot("transfer");
  await page.locator("[data-transfer-confirm]").click();
  await page.waitForFunction(() => !document.querySelector("#guestTransfer[open]") && window.GROUNDWORK_ACCESS === "account", null, {timeout: 30000}).catch(async error => {
    const message = await page.locator("#guestTransfer .auth-error").textContent();
    throw new Error("Guest import did not finish. " + message, {cause: error});
  });
  await settings();
  await page.waitForFunction(() => workspaceReady && document.querySelector("#savedBriefs").textContent.trim());
  assert.match(await page.locator("#savedBriefs").innerText(), /Bistro/i);
  assert.match(await page.locator("#savedBriefs").innerText(), /Pizzeria/i);
  await page.getByText("Change email address", {exact:true}).click();
  const address = page.locator('form[action="/auth/email"]');
  await address.locator("[name=email]").fill(updated);
  await address.locator("[name=current_password]").fill(finalPassword);
  await shot("change-email");
  await submit(address);
  await page.goto(link(updated, "verifyAndChangeEmail"));
  const approve = page.locator('form:visible [name=token]').locator("..");
  if (await approve.count()) await submit(approve);
  await shot("new-address-confirmed");
  await page.locator("#welcomeOverlay.is-open #authForm").waitFor({state: "visible"});
  await login(updated, finalPassword);
  await settings();
  await page.getByText("Delete account", {exact:true}).click();
  const remove = page.locator('form[action="/auth/delete"]');
  await remove.locator("[name=current_password]").fill(finalPassword);
  await remove.locator("[name=confirmation]").fill("DELETE");
  await shot("delete");
  await submit(remove);
  await page.locator("#welcomeOverlay.is-open .auth-notice").waitFor();
  assert.equal((await page.request.get(base + "/api/workspace")).status(), 401);
  await shot("deleted");
  assert.deepEqual(errors, []);
  await page.close();
}
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  try {
    if (!process.argv.includes("--mobile-only")) await journey(browser, false);
    await journey(browser, true);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
