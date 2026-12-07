// Start with check_account_browser.py --google. Only the Firebase SDK boundary is doubled.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {chromium} = require("playwright-core");
const [origin, mailbox] = process.argv.slice(2);

const authModule = `
  export const browserPopupRedirectResolver = {}, inMemoryPersistence = {};
  export const initializeAuth = () => ({currentUser: null});
  export class GoogleAuthProvider { setCustomParameters() {} }
  export async function signInWithEmailAndPassword(auth, email, password) {
    const {verified, uid} = await window.fixtureGoogle({op: "prepare", email, password});
    auth.currentUser = {emailVerified: verified, uid, proof: {email, password, uid}};
    return {user: auth.currentUser};
  }
  function credentials(tokens) {
    return {user: {getIdToken: async () => tokens.idToken, refreshToken: tokens.refreshToken}};
  }
  export async function signInWithPopup() {
    return credentials(await window.fixtureGoogle({op: "popup"}));
  }
  export async function linkWithPopup(user) {
    return credentials(await window.fixtureGoogle({op: "link", ...user.proof}));
  }
  export async function signOut(auth) { auth.currentUser = null; }
`;

async function journey(browser, mobile) {
  const device = mobile ? "mobile" : "desktop";
  const googleEmail = device + "-google@example.test";
  const passwordEmail = device + "-linked@example.test";
  const password = "Restaurant-account-journey";
  const page = await browser.newPage({
    viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 960},
    isMobile: mobile, hasTouch: mobile, colorScheme: mobile ? "dark" : "light",
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let email = googleEmail, failure = "";
  await page.exposeBinding("fixtureGoogleRequest", async (_, data) => {
    if (failure) return {error: failure};
    const response = await page.request.post(origin + "/_test/google-sdk", {
      data: {email, ...data}, headers: {"X-Fixture-Secret": process.env.GOOGLE_FIXTURE_SECRET},
    });
    if (!response.ok()) return {error: "auth/invalid-credential"};
    return response.json();
  });
  await page.addInitScript(() => {
    window.fixtureGoogle = async data => {
      const result = await window.fixtureGoogleRequest(data);
      if (result.error) throw Object.assign(new Error(result.error), {code: result.error});
      return result;
    };
  });
  for (const [name, body] of [
    ["firebase-app", "export const initializeApp = config => config;"],
    ["firebase-auth", authModule],
  ]) {
    await page.route("https://www.gstatic.com/firebasejs/*/" + name + ".js", route => route.fulfill({
      headers: {"Content-Type": "text/javascript", "Access-Control-Allow-Origin": "*"}, body,
    }));
  }
  const form = mode => page.locator(`form[data-google-mode="${mode}"]`);
  const google = () => form("signin").locator('button');
  const access = page.locator("#authForm");

  async function navigate(button) {
    await Promise.all([page.waitForNavigation({waitUntil: "domcontentloaded"}), button.click()]);
  }
  async function enterBrief(name) {
    await page.locator("#briefConceptName").fill(name);
    await page.locator("#briefConceptName").press("Enter");
    await page.locator("#cuisineSearch").fill("Italian");
    await page.locator("#cuisineSearch").press("Enter");
    await page.locator("#briefPriceTier").selectOption("$$");
    await page.getByRole("button", {name: "Find Locations"}).click();
    await page.locator("#briefOverlay").waitFor({state: "hidden"});
  }
  async function settings() {
    if (!await page.locator(".workspace.is-settings").count()) {
      await page.getByRole("button", {name: "Workspace settings"}).click();
    }
    const details = page.locator(".auth-account-details");
    if (await details.count() && !(await details.evaluate(e => e.open))) await details.locator(":scope > summary").click();
  }
  async function logout() {
    await settings();
    await navigate(page.locator("[data-logout]"));
    assert.equal((await page.request.get(origin + "/api/workspace")).status(), 401);
  }
  try {
    await page.goto(origin);
    for (const code of ["auth/popup-closed-by-user", "auth/popup-blocked", "auth/network-request-failed"]) {
      failure = code;
      await google().click();
      await page.waitForFunction(() => {
        const button = document.querySelector('form[data-google-mode="signin"] button');
        return button && !button.disabled;
      });
      assert.equal((await page.request.get(origin + "/api/workspace")).status(), 401);
      if (code !== "auth/popup-closed-by-user") {
        const feedback = await form("signin").innerText();
        assert.match(feedback, code === "auth/popup-blocked" ? /popup|pop-up|allow/i : /network|internet|connection|try again/i);
      }
    }
    failure = "";
    await navigate(google());
    await enterBrief("Bistro");
    await page.waitForFunction(() => /saved to account/i.test(document.querySelector("#workspaceSyncStatus").textContent));
    const owned = (await (await page.request.get(origin + "/api/workspace")).json()).workspace;
    assert.equal(owned.active_brief.conceptName, "Bistro");
    const uid = await page.evaluate(() => window.GROUNDWORK_MENU_OWNER);
    await logout();

    await navigate(page.getByRole("button", {name: "Continue as guest"}));
    await enterBrief("Pizzeria");
    await settings();
    await page.locator('[data-auth-open="login"]').click();
    await navigate(google());
    await page.locator("#guestTransfer[open]").waitFor();
    await navigate(page.locator("[data-transfer-confirm]"));
    const restored = (await (await page.request.get(origin + "/api/workspace")).json()).workspace;
    assert.deepEqual(restored.briefs.map(brief => brief.conceptName).sort(), ["Bistro", "Pizzeria"]);
    assert.equal(await page.evaluate(() => window.GROUNDWORK_MENU_OWNER), uid);
    await settings();
    await page.getByText("Delete account", {exact: true}).click();
    const remove = form("delete");
    await remove.locator("[name=confirmation]").fill("DELETE");
    email = device + "-other@example.test";
    await navigate(remove.locator('button[type="submit"]'));
    assert.equal((await page.request.get(origin + "/api/workspace")).status(), 200);
    email = googleEmail;
    await page.locator(".auth-account-password").filter({has: form("delete")}).evaluate(el => el.open = true);
    await form("delete").locator("[name=confirmation]").fill("DELETE");
    await navigate(form("delete").locator('button[type="submit"]'));
    assert.equal((await page.request.get(origin + "/api/workspace")).status(), 401);

    await page.locator('[data-auth-mode="signup"]').click();
    await access.locator("[name=display_name]").fill("Owner");
    await access.locator("[name=email]").fill(passwordEmail);
    await access.locator("[name=password]").fill(password);
    await access.locator("[name=confirmation]").fill(password);
    await navigate(access.locator('button[type="submit"]'));
    const mail = fs.readFileSync(mailbox, "utf8").trim().split("\n").map(line => JSON.parse(line));
    const verify = mail.find(message => message.email === passwordEmail && message.purpose === "VERIFY_EMAIL");
    assert.ok(verify);
    await page.goto(origin + "/auth/action?" + new URLSearchParams({mode: "verifyEmail", oobCode: verify.code}));
    await navigate(page.locator('#welcomeOverlay form.auth-profile:visible button[type="submit"]'));
    await page.goto(origin);
    await access.locator("[name=email]").fill(passwordEmail);
    await access.locator("[name=password]").fill(password);
    await navigate(access.locator('button[type="submit"]'));
    await enterBrief("Café");
    await settings();
    await page.getByText("Link Google account", {exact: true}).click();
    const link = form("link");
    await link.locator('[name=current_password]').fill(password);
    await link.locator('button[type="submit"]').click();
    await navigate(link.locator('button[type="submit"]'));
    await page.waitForFunction(() => document.readyState === "complete");
    assert.match(await page.locator("body").innerText(), /Google account is linked/i);
    const linkedUid = await page.evaluate(() => window.GROUNDWORK_MENU_OWNER);
    await logout();
    email = passwordEmail;
    await navigate(google());
    assert.equal(await page.evaluate(() => window.GROUNDWORK_MENU_OWNER), linkedUid);
    assert.equal((await (await page.request.get(origin + "/api/workspace")).json()).workspace.active_brief.conceptName, "Café");
    assert.deepEqual(errors, []);
    console.log(device + " Google SDK fixture journey passed");
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  try {
    if (!process.argv.includes("--mobile-only")) await journey(browser, false);
    await journey(browser, true);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
