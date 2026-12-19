import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { connectDatabase } from "../packages/db/src/client";
import { createCartFixture } from "./cart-fixtures";
import { cleanupCheckoutFixture, testAddress } from "./checkout-fixtures";
import { opaqueToken, tokenHash } from "../packages/rish/src/auth/tokens";
import { signStaffToken } from "../packages/rish/src/backoffice/jwt";
import { fulfillmentCopy } from "../packages/rish/src/fulfillment/copy";
import { deliverNextNotice } from "../packages/rish/src/fulfillment/outbox";

const isolated = process.env.RISH_FULFILLMENT_TEST === "1";
const live = process.env.RISH_FULFILLMENT_LIVE_FIXTURE;
const reviewDir = process.env.RISH_FULFILLMENT_REVIEW_DIR;
const inbox = process.env.RISH_IDENTITY_SMTP_INBOX;
const c = fulfillmentCopy.en;
type Fixture = Awaited<ReturnType<typeof createCartFixture>>;
type FixtureAuth = { vendorTokens: string[]; staffToken: string; readOnlyToken: string; staffIds: string[] };
type LiveFixture = Fixture & FixtureAuth;

async function seedAuth(db: ReturnType<typeof connectDatabase>, fixture: Fixture): Promise<FixtureAuth> {
  const tokens = await db.begin(async tx => {
    const vendorTokens: string[] = [];
    for (const shopId of fixture.shopIds) {
      const [row] = await tx<{ account_id: string; email: string }[]>`select a.account_id, a.email from rish_vendor.applications a join rish_vendor.shops s on s.application_id = a.id where s.id = ${shopId}`;
      const [identity] = await tx`insert into rish_auth.identities (account_id, scope, provider, subject, email)
        values (${row.account_id}, 'vendor', 'email', ${row.email}, ${row.email}) returning id`;
      await tx`insert into rish_vendor.shop_memberships (shop_id, account_id) values (${shopId}, ${row.account_id})`;
      const token = opaqueToken();
      await tx`insert into rish_auth.sessions (token_hash, identity_id, expires_at) values (${tokenHash(token)}, ${identity.id}, now() + interval '1 hour')`;
      vendorTokens.push(token);
    }
    const staffIds = [], staffTokens = [];
    for (const permissions of [["orders.read", "orders.support", "finance.manage"], ["orders.read"]]) {
      const accountId = randomUUID();
      const expiresAt = new Date(Math.floor(Date.now() / 1000 + 900) * 1000);
      await tx`insert into rish_auth.accounts (id, scope) values (${accountId}, 'backoffice')`;
      await tx`insert into rish_backoffice.staff_accounts (account_id, email, status, permissions)
        values (${accountId}, ${accountId + "@example.invalid"}, 'active', ${permissions}::text[])`;
      const [session] = await tx`insert into rish_backoffice.sessions (account_id, expires_at) values (${accountId}, ${expiresAt}) returning id`;
      staffIds.push(accountId);
      staffTokens.push(await signStaffToken(accountId, session.id, expiresAt));
    }
    return { vendorTokens, staffToken: staffTokens[0], readOnlyToken: staffTokens[1], staffIds };
  });
  return tokens;
}

async function auth(context: BrowserContext, origin: string, scope: string, token: string) {
  // Release builds use the __Host cookie; development uses the unprefixed cookie.
  await context.addCookies([
    { name: "rish_" + scope + "_session", value: token, url: origin, httpOnly: true },
    { name: "__Host-rish_" + scope + "_session", value: token, url: origin.replace(/^http:/, "https:"), secure: true, httpOnly: true }
  ]);
}
async function post(context: BrowserContext, origin: string, url: string, data: unknown) {
  return context.request.post(url, { data, headers: { Origin: origin } });
}
async function matrix(page: Page, origin: string, name: string, expand?: (locale: "en" | "bn") => Promise<void>) {
  if (!reviewDir) return;
  await mkdir(reviewDir, { recursive: true });
  for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expand?.(locale);
    expect(await page.evaluate(async () => {
      await document.fonts.ready;
      return document.documentElement.scrollWidth <= innerWidth && document.fonts.check('16px "Noto Sans Bengali"', "পার্সেল");
    })).toBe(true);
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(reviewDir, `${name}-${width}-${locale}-${theme}.png`), fullPage: true });
  }
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: origin }, { name: "rish_theme", value: "day", url: origin }]);
  await page.reload();
}
test("fulfillment endpoints protect anonymous access", async ({ page, baseURL }) => {
  const id = randomUUID();
  const origin = baseURL!;
  expect((await page.request.get("/vendor/api/shops/" + id + "/parcels")).status()).toBe(401);
  expect((await post(page.context(), origin, "/vendor/api/shops/" + id + "/parcels/" + id, { action: "confirm" })).status()).toBe(401);
  expect((await post(page.context(), origin, "/api/orders/parcels/" + id, { action: "confirm" })).status()).toBe(401);
  expect((await page.request.get("/backoffice/api/orders")).status()).toBe(401);
  expect((await page.request.get("/backoffice/api/orders/" + id)).status()).toBe(401);
  expect((await post(page.context(), origin, "/backoffice/api/orders/" + id + "/support", { action: "open", subject: "Test", note: "Test" })).status()).toBe(401);
});

test("multi-shop parcel timeline, recovery, returns, review and support", async ({ browser, baseURL }) => {
  test.skip(!isolated && !live, "Requires isolated or designated live fulfillment test order.");
  test.setTimeout(360_000);
  const origin = baseURL!;
  const db = isolated ? connectDatabase(1) : null;
  const fixture = live ? JSON.parse(await readFile(live, "utf8")) as LiveFixture : await createCartFixture();
  const credentials = live ? fixture as LiveFixture : await seedAuth(db!, fixture);
  const buyer = await browser.newContext({ baseURL: origin });
  const other = await browser.newContext({ baseURL: origin });
  const staff = await browser.newContext({ baseURL: origin });
  const reader = await browser.newContext({ baseURL: origin });
  const vendors = await Promise.all(fixture.shopIds.map(() => browser.newContext({ baseURL: origin })));
  const guests: string[] = [];
  const email = fixture.tag + "@example.invalid";
  try {
    await auth(staff, origin, "backoffice", credentials.staffToken);
    await auth(reader, origin, "backoffice", credentials.readOnlyToken);
    for (const [i, context] of vendors.entries()) await auth(context, origin, "vendor", credentials.vendorTokens[i]);
    await buyer.addCookies([{ name: "rish_locale", value: "bn", url: origin }]);
    for (const offerId of fixture.offerIds) expect((await post(buyer, origin, "/api/cart", { action: "add", offerId, quantity: 1 })).ok()).toBe(true);
    guests.push((await (await buyer.request.get("/api/guest/session")).json()).guest.id);
    const quote = await (await post(buyer, origin, "/api/checkout/quote", { source: { intent: "cart" }, address: { ...testAddress, email }, speed: "standard", payment: "cod" })).json();
    const placed = await post(buyer, origin, "/api/checkout/place", { quoteId: quote.id });
    expect(placed.ok(), await placed.text()).toBe(true);
    const { orderId } = await placed.json();
    await buyer.addCookies([{ name: "rish_locale", value: "en", url: origin }]);
    const receipt = "/checkout/orders/" + orderId;
    const staffPath = "/backoffice/api/orders/" + orderId;
    const staffData = async () => {
      const response = await staff.request.get(staffPath);
      expect(response.ok(), await response.text()).toBe(true);
      return await response.json();
    };
    const detail = await staffData();
    const ids = fixture.shopIds.map(shopId => detail.parcels.find((entry: { parcel: { shopId: string; id: string } }) => entry.parcel.shopId === shopId).parcel.id as string);
    const vendorPath = (index: number, parcel = ids[index]) => `/vendor/api/shops/${fixture.shopIds[index]}/parcels/${parcel}`;
    const buyerPath = (index: number) => "/api/orders/parcels/" + ids[index];
    const staffParcel = (index: number) => "/backoffice/api/orders/parcels/" + ids[index];
    const vendorAction = async (index: number, body: unknown) => {
      const response = await post(vendors[index], origin, vendorPath(index), body);
      expect(response.ok(), await response.text()).toBe(true);
    };
    const buyerPage = await buyer.newPage();
    await buyerPage.goto(receipt);
    await expect(buyerPage.locator(".fulfillment-parcel")).toHaveCount(3);
    expect((await post(other, origin, buyerPath(0), { action: "cancel", reason: "Not mine" })).status()).toBe(401);
    expect((await post(vendors[0], origin, vendorPath(0, ids[1]), { action: "confirm" })).status()).toBe(404);
    expect((await vendors[0].request.get(`/vendor/api/shops/${fixture.shopIds[1]}/parcels`)).status()).toBe(403);
    expect((await post(buyer, origin, buyerPath(0), { action: "review", offerId: fixture.offerIds[0], rating: 5, body: "Too early" })).status()).toBe(409);
    expect((await post(buyer, origin, buyerPath(0), { action: "request_return", reason: "Too early" })).status()).toBe(409);

    const vendorPage = await vendors[0].newPage();
    await vendorPage.goto(`/vendor/shop/${fixture.shopIds[0]}/orders`);
    await expect(vendorPage.locator(".fulfillment-parcel")).toHaveCount(1);
    await vendorPage.getByRole("button", { name: c.actions.confirm }).click();
    await expect(vendorPage.getByRole("button", { name: c.actions.pack })).toBeVisible();
    await vendorPage.getByRole("button", { name: c.actions.pack }).click();
    await expect(vendorPage.locator("summary").filter({ hasText: c.actions.ship })).toBeVisible();
    await matrix(vendorPage, origin, "vendor-pack", async locale => {
      await vendorPage.locator("summary").filter({ hasText: fulfillmentCopy[locale].actions.ship }).click();
    });
    await vendorAction(0, { action: "ship", tracking: { courier: "Manual test courier", number: "RISH-TEST-001", url: "https://tracking.example.invalid/001" } });
    expect((await post(buyer, origin, buyerPath(0), { action: "cancel", reason: "Shipped" })).status()).toBe(409);
    expect((await post(staff, origin, staffParcel(0), { action: "exception", reason: "Designated delayed delivery" })).ok()).toBe(true);
    expect((await staffData()).parcels.find((p: { parcel: { id: string } }) => p.parcel.id === ids[0]).parcel.exception).toBe("Designated delayed delivery");
    expect((await post(staff, origin, staffParcel(0), { action: "clear_exception" })).ok()).toBe(true);
    await vendorAction(0, { action: "deliver" });
    expect((await post(buyer, origin, buyerPath(1), { action: "cancel", reason: "Designated test cancellation" })).ok()).toBe(true);
    expect((await post(buyer, origin, buyerPath(1), { action: "cancel", reason: "Duplicate" })).status()).toBe(409);
    await vendorAction(2, { action: "confirm" });
    await vendorAction(2, { action: "pack" });
    await vendorAction(2, { action: "ship", tracking: { courier: "Manual test courier", number: "RISH-TEST-003" } });
    await vendorAction(2, { action: "deliver" });
    if (db) {
      await db`update rish_order.sub_orders set delivered_at = now() - interval '8 days' where id = ${ids[2]}`;
      expect((await post(buyer, origin, buyerPath(2), { action: "request_return", reason: "Expired" })).status()).toBe(409);
    }
    expect((await post(buyer, origin, buyerPath(2), { action: "review", offerId: fixture.offerIds[0], rating: 5, body: "Other shop" })).status()).toBe(409);
    expect((await post(buyer, origin, buyerPath(2), { action: "review", offerId: fixture.offerIds[2], rating: 4, body: "Designated verified review" })).ok()).toBe(true);
    expect((await post(buyer, origin, buyerPath(2), { action: "review", offerId: fixture.offerIds[2], rating: 5, body: "Duplicate" })).status()).toBe(409);
    const publicReview = await other.request.get("/api/catalog/" + fixture.productId + "?detail=1");
    expect(publicReview.ok()).toBe(true);
    const product = await publicReview.json();
    expect(product.ratingCount).toBe(1);
    expect(product.rating).toBe(400);
    const productPage = await other.newPage();
    await productPage.goto("/catalog/" + fixture.productId);
    await expect(productPage.getByText("Designated verified review", { exact: true })).toBeVisible();
    await productPage.close();
    await buyerPage.reload();
    await expect(buyerPage.getByRole("link", { name: c.track }).or(buyerPage.getByRole("link", { name: fulfillmentCopy.bn.track }))).toHaveAttribute("href", "https://tracking.example.invalid/001");
    await matrix(buyerPage, origin, "buyer-delivered", async locale => {
      await buyerPage.locator(".fulfillment-parcel").filter({ hasText: ids[0] }).locator("summary").filter({ hasText: fulfillmentCopy[locale].actions.request_return }).click();
    });
    const first = buyerPage.locator(".fulfillment-parcel").filter({ hasText: ids[0] });
    const summary = first.locator("summary").filter({ hasText: c.actions.request_return });
    if (!await summary.locator("..").getAttribute("open").then(value => value !== null)) await summary.click();
    await first.getByLabel(c.reason).fill("Designated test return");
    if (db) {
      await buyerPage.route("**/api/orders/parcels/" + ids[0], route => route.fulfill({ status: 409, json: { error: "conflict" } }), { times: 1 });
      await first.getByRole("button", { name: c.actions.request_return }).click();
      await expect(first.getByRole("alert")).toHaveText(c.conflict);
    }
    await first.getByRole("button", { name: c.actions.request_return }).click();
    await expect(first.locator(".fulfillment-state")).toHaveText(c.statuses.return_requested);
    await vendorPage.reload();
    await matrix(vendorPage, origin, "vendor-return");
    await vendorAction(0, { action: "approve_return" });
    await vendorAction(0, { action: "receive_return" });
    expect((await post(reader, origin, staffParcel(0), { action: "approve_refund" })).status()).toBe(403);
    expect((await post(staff, origin, staffParcel(0), { action: "approve_refund" })).ok()).toBe(true);
    // The test records a simulated manual refund; it performs no external transfer.
    expect((await post(staff, origin, staffParcel(0), { action: "record_refund", reference: "FIXTURE-REFUND-ONLY" })).ok()).toBe(true);
    const staffPage = await staff.newPage();
    await staffPage.goto("/backoffice/orders?q=" + encodeURIComponent(email));
    await expect(staffPage.getByRole("link", { name: orderId })).toBeVisible();
    await matrix(staffPage, origin, "staff-lookup");
    await staffPage.getByRole("link", { name: orderId }).click();
    await staffPage.locator("summary").filter({ hasText: c.openCase }).click();
    await staffPage.getByLabel(c.issue).fill("Designated courier support case");
    await staffPage.getByLabel(c.note).fill("Test case history");
    await staffPage.getByRole("button", { name: c.openCase }).click();
    await expect(staffPage.getByRole("heading", { name: "Designated courier support case" })).toBeVisible();
    const result = await staffData();
    const caseId = result.cases[0].record.id;
    expect((await post(reader, origin, staffPath + "/support", { action: "resolve", caseId, note: "Denied" })).status()).toBe(403);
    expect((await post(staff, origin, staffPath + "/support", { action: "resolve", caseId, note: "Designated resolution" })).ok()).toBe(true);
    await staffPage.reload();
    await matrix(staffPage, origin, "staff-support");
    await buyerPage.reload();
    await matrix(buyerPage, origin, "buyer-returned");
    await buyerPage.goto("/notifications");
    await matrix(buyerPage, origin, "buyer-updates");
    await buyerPage.goto("/orders");
    await matrix(buyerPage, origin, "buyer-orders");
    expect((await staffData()).parcels.map((p: { parcel: { fulfillmentState: string } }) => p.parcel.fulfillmentState).sort()).toEqual(["cancelled", "delivered", "returned"]);
    if (db) {
      const [restored] = await db`select quantity from rish_catalog.inventory where offer_id = ${fixture.offerIds[1]}`;
      expect(restored.quantity).toBe(6);
      const [audit] = await db`select action from rish_backoffice.audit where target_id = ${caseId} and action = 'support.resolve'`;
      expect(audit.action).toBe("support.resolve");
      const notices = await db`select n.event_id, n.locale, n.message from rish_order.fulfillment_notices n join rish_order.parcel_events e on e.id = n.event_id where e.order_id = ${orderId}`;
      expect(notices.length).toBeGreaterThan(8);
      expect(notices.every(n => n.locale === "bn" && n.message.startsWith("রিশ:"))).toBe(true);
      const sent: string[] = [];
      for (let i = 0; i < 100; i++) {
        if (!await deliverNextNotice(db, { async send(notice) { sent.push(notice.eventId); return true; } })) break;
      }
      expect(notices.every(n => sent.includes(n.event_id))).toBe(true);
      const [pending] = await db`select count(*)::integer as count from rish_order.fulfillment_notices n join rish_order.parcel_events e on e.id = n.event_id where e.order_id = ${orderId} and n.sent_at is null`;
      expect(pending.count).toBe(0);

      const recovered = await other.newPage();
      await recovered.goto("/orders");
      await recovered.getByLabel(c.orderId, { exact: true }).fill(orderId);
      await recovered.getByLabel(c.email, { exact: true }).fill(email);
      const response = recovered.waitForResponse(r => r.url().endsWith("/api/orders/recover"));
      await recovered.getByRole("button", { name: c.send, exact: true }).click();
      const recover = await response;
      expect(recover.ok(), await recover.text()).toBe(true);
      const recovery = await recover.json();
      await expect(recovered.getByLabel(c.code, { exact: true })).toBeVisible();
      await matrix(recovered, origin, "buyer-recovery-code", async locale => {
        await expect(recovered.getByLabel(fulfillmentCopy[locale].code, { exact: true })).toBeVisible();
      });
      let code = recovery.developmentCode;
      if (inbox) await expect.poll(async () => {
        const { messages } = await (await fetch(inbox + "/api/v1/search?query=" + encodeURIComponent("to:" + email))).json();
        for (const message of messages ?? []) {
          const letter = await (await fetch(inbox + "/api/v1/message/" + message.ID)).json();
          const candidate = String(letter.Text).match(/\b\d{6}\b/)?.[0];
          if (candidate) { code = candidate; return true; }
        }
        return false;
      }).toBe(true);
      expect(code).toMatch(/^\d{6}$/);
      guests.push((await (await other.request.get("/api/guest/session")).json()).guest.id);
      await recovered.getByLabel(c.code, { exact: true }).fill(code === "000000" ? "000001" : "000000");
      await recovered.getByRole("button", { name: c.verify, exact: true }).click();
      await expect(recovered.locator(".fulfillment-recovery").getByRole("alert")).toHaveText(c.recoveryError);
      await recovered.getByLabel(c.code, { exact: true }).fill(code);
      await recovered.getByRole("button", { name: c.verify, exact: true }).click();
      await expect(recovered).toHaveURL(receipt);
      expect((await post(other, origin, "/api/orders/recover", { action: "verify", orderId, token: recovery.token, code })).status()).toBe(400);
      await expect(recovered.locator(".fulfillment-parcel")).toHaveCount(3);
    }
  } finally {
    for (const context of [buyer, other, staff, reader, ...vendors]) await context.close();
    if (db) {
      await db`delete from rish_backoffice.audit where actor_account_id = any(${credentials.staffIds}::uuid[])`;
      await db`delete from rish_backoffice.sessions where account_id = any(${credentials.staffIds}::uuid[])`;
      await db`delete from rish_backoffice.staff_accounts where account_id = any(${credentials.staffIds}::uuid[])`;
      await db`delete from rish_auth.accounts where id = any(${credentials.staffIds}::uuid[])`;
      await db`delete from rish_vendor.shop_memberships where shop_id = any(${fixture.shopIds}::uuid[])`;
      await db.end();
      await cleanupCheckoutFixture(fixture, guests);
    }
  }
});
