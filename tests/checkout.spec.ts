import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type APIRequestContext } from "@playwright/test";
import { connectDatabase } from "../packages/db/src/client";
import { createCartFixture, cartExamplePrices } from "./cart-fixtures";
import { cleanupCheckoutFixture, testAddress } from "./checkout-fixtures";
import { checkoutCopy } from "../packages/rish/src/checkout/copy";
import { cartCopy } from "../packages/rish/src/cart/copy";
import type { CheckoutRequest } from "../packages/rish/src/checkout/contracts";
import type { CheckoutQuote } from "../packages/rish/src/checkout/service";
import { formatTaka } from "../packages/rish/src/i18n";

const isolated = process.env.RISH_CHECKOUT_TEST === "1";
const live = process.env.RISH_CHECKOUT_LIVE_FIXTURE;
const reviewDir = process.env.RISH_CHECKOUT_REVIEW_DIR;

function post(request: APIRequestContext, origin: string, path: string, data: unknown) {
  return request.post(path, { data, headers: { Origin: origin } });
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(async () => {
    await document.fonts.ready;
    return document.documentElement.scrollWidth <= innerWidth && document.fonts.check('16px "Noto Sans Bengali"', "ঠিকানা");
  })).toBe(true);
  const violations = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
  expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target) }))).toEqual([]);
  if (reviewDir) {
    await mkdir(reviewDir, { recursive: true });
    await page.screenshot({ path: join(reviewDir, name + ".png"), fullPage: true });
  }
}

test("guest checkout address, quote updates, reconfirmation and shop breakdown", async ({ page, baseURL }) => {
  test.skip(!isolated && !live, "Requires isolated or designated checkout fixture.");
  test.setTimeout(300_000);
  const origin = baseURL!;
  const fixture = live ? JSON.parse(await readFile(live, "utf8")) as Awaited<ReturnType<typeof createCartFixture>> : await createCartFixture();
  const email = fixture.tag + "@example.invalid";
  const guests: string[] = [];
  const db = isolated ? connectDatabase(1) : null;
  try {
    for (const offerId of fixture.offerIds) expect((await post(page.request, origin, "/api/cart", { action: "add", offerId, quantity: 1 })).ok()).toBe(true);
    guests.push((await (await page.request.get("/api/guest/session")).json()).guest.id);
    for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
      const prefix = `${width}-${locale}-${theme}`;
      const c = checkoutCopy[locale], cart = cartCopy[locale];
      await page.setViewportSize({ width, height: 900 });
      await page.context().addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
      await page.goto("/checkout");
      await page.evaluate(() => sessionStorage.clear());
      await page.reload();
      await page.getByLabel(c.recipient, { exact: true }).fill(testAddress.name);
      await page.getByLabel(c.phone, { exact: true }).fill(testAddress.phone);
      await page.getByLabel(c.email, { exact: true }).fill("invalid");
      await page.getByLabel(c.division, { exact: true }).selectOption("Dhaka");
      await page.getByLabel(c.district, { exact: true }).selectOption("Dhaka");
      await page.getByLabel(c.area, { exact: true }).fill(testAddress.area);
      await page.getByLabel(c.addressLine, { exact: true }).fill(testAddress.addressLine);
      await page.getByRole("button", { name: c.nextDelivery, exact: true }).click();
      await expect(page.getByText(c.invalidEmail, { exact: true })).toBeVisible();
      expect((await (await page.request.get("/api/cart")).json()).count).toBe(3);
      await capture(page, prefix + "-email-error");
      await page.getByLabel(c.email, { exact: true }).fill(email);
      await page.getByRole("button", { name: c.nextDelivery, exact: true }).click();
      await expect(page.locator(".checkout-summary .checkout-parcel")).toHaveCount(3);
      await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(515_000, locale));
      await capture(page, prefix + "-delivery");
      if (db && width === 360 && locale === "en" && theme === "day") {
        await page.route("**/api/checkout/quote", async route => {
          await new Promise(resolve => setTimeout(resolve, 1000));
          await route.abort();
        }, { times: 1 });
        await page.getByRole("radio", { name: cart.express, exact: true }).check();
        await expect(page.getByRole("button", { name: c.updating, exact: true })).toBeVisible();
        await expect(page.locator(".checkout-main > p[role='alert']")).toHaveText(c.retry);
        await capture(page, prefix + "-retry");
        await page.getByRole("button", { name: c.update, exact: true }).click();
        await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(525_000, locale));
        await page.getByRole("radio", { name: cart.standard, exact: true }).check();
        await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(515_000, locale));
      }
      await page.getByRole("radio", { name: cart.express, exact: true }).check();
      await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(525_000, locale));
      await page.getByRole("radio", { name: cart.standard, exact: true }).check();
      await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(515_000, locale));
      if (width === 360) await page.getByRole("button", { name: c.nextPayment, exact: true }).click();
      await page.getByRole("radio", { name: cart.payments.cod, exact: true }).check();
      await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(517_000, locale));
      await page.reload();
      await expect(page.getByRole("button", { name: new RegExp(c.place) })).toBeVisible();
      await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(517_000, locale));
      await capture(page, prefix + "-payment");
      if (db && width === 360 && locale === "en" && theme === "day") {
        await page.locator(".preference-language").click();
        await expect(page.locator("html")).toHaveAttribute("lang", "bn");
        await expect(page.getByRole("button", { name: new RegExp(checkoutCopy.bn.place) })).toBeVisible();
        await page.getByRole("button", { name: "EN", exact: true }).click();
        await expect(page.locator("html")).toHaveAttribute("lang", "en");
        await page.getByRole("button", { name: "Use Night theme", exact: true }).click();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
        await expect(page.getByRole("button", { name: new RegExp(c.place) })).toBeVisible();
        await page.getByRole("button", { name: "Use Day theme", exact: true }).click();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
        await page.reload();
        await expect(page.getByRole("button", { name: new RegExp(c.place) })).toBeVisible();
        await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(517_000, locale));
      }
      if (width === 360 && theme === "night") {
        await page.getByRole("button", { name: c.address, exact: true }).click();
        await page.getByLabel(c.division, { exact: true }).selectOption("Chattogram");
        await page.getByLabel(c.district, { exact: true }).selectOption("Chattogram");
        await page.getByRole("button", { name: c.nextDelivery, exact: true }).click();
        await expect(page.getByRole("radio", { name: new RegExp(cart.expressUnavailable) })).toBeDisabled();
        await page.getByRole("button", { name: c.nextPayment, exact: true }).click();
        await expect(page.getByRole("radio", { name: new RegExp(cart.codUnavailable) })).toBeDisabled();
        await capture(page, prefix + "-unavailable");
        await page.getByRole("button", { name: c.address, exact: true }).click();
        await page.getByLabel(c.division, { exact: true }).selectOption("Dhaka");
        await page.getByLabel(c.district, { exact: true }).selectOption("Dhaka");
        await page.getByRole("button", { name: c.nextDelivery, exact: true }).click();
        await page.getByRole("button", { name: c.nextPayment, exact: true }).click();
        await expect(page.locator(".checkout-summary .cart-total dd")).toHaveText(formatTaka(517_000, locale));
      }
      if (db) {
        // Force the accepted quote to expire without sleeping ten minutes.
        const response = page.waitForResponse(response => response.url().endsWith("/api/checkout/place"));
        const quoteId = await page.evaluate(() => {
          const key = Object.keys(sessionStorage).find(key => key.startsWith("rish-checkout:"))!;
          return JSON.parse(sessionStorage.getItem(key)!).quote.id as string;
        });
        await db`update rish_order.quotes set expires_at = now() - interval '1 second' where id = ${quoteId}`;
        await page.getByRole("button", { name: new RegExp(c.place) }).click();
        expect((await response).status()).toBe(409);
        await expect(page.getByText(c.expired, { exact: true })).toBeVisible();
        await capture(page, prefix + "-expired");
        await db`update rish_catalog.inventory set quantity = case when quantity = 6 then 5 else 6 end where offer_id = ${fixture.offerIds[0]}`;
        const changed = page.waitForResponse(response => response.url().endsWith("/api/checkout/place"));
        await page.getByRole("button", { name: new RegExp(c.place) }).click();
        expect((await changed).status()).toBe(409);
        await expect(page.getByText(c.changed, { exact: true })).toBeVisible();
        await capture(page, prefix + "-changed");
      }
    }
    const c = checkoutCopy.bn;
    await page.getByRole("button", { name: new RegExp(c.place) }).click();
    await expect(page).toHaveURL(/\/checkout\/orders\/[a-f0-9-]+$/);
    await expect(page.getByRole("heading", { name: c.placed })).toBeVisible();
    await expect(page.locator(".checkout-receipt .checkout-parcel")).toHaveCount(3);
    await expect(page.locator(".checkout-receipt .cart-total dd").first()).toHaveText(formatTaka(517_000, "bn"));
    expect((await (await page.request.get("/api/cart")).json()).count).toBe(0);
    const orderId = page.url().split("/").at(-1)!;
    if (db) {
      const [order] = await db`select * from rish_order.orders where id = ${orderId}`;
      expect(order.address.email).toBe(email);
      expect(order.address.phone).toBe("+8801700000000");
      expect(order.status).toBe("placed");
      expect(Number(order.total_poisha)).toBe(517_000);
      const parcels = await db`select * from rish_order.sub_orders where order_id = ${orderId}`;
      expect(parcels.reduce((sum, parcel) => sum + Number(parcel.total_poisha), 0)).toBe(517_000);
      expect(await db`select status from rish_order.stock_reservations where order_id = ${orderId}`).toEqual(Array(3).fill({ status: "committed" }));
      expect(await db`select * from rish_order.payment_attempts where order_id = ${orderId}`).toEqual([]);
    }
    const outsider = await page.context().browser()!.newContext({ baseURL: origin });
    try {
      const otherPage = await outsider.newPage();
      await otherPage.goto("/checkout/orders/" + orderId);
      await expect(otherPage.getByRole("heading", { name: checkoutCopy.en.placed })).toHaveCount(0);
      await expect(otherPage.getByRole("heading", { name: /Page not found/i })).toBeVisible();
      await expect(otherPage.getByText(orderId, { exact: true })).toHaveCount(0);
    }
    finally { await outsider.close(); }
    for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.context().addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
      await page.reload();
      await capture(page, `${width}-${locale}-${theme}-receipt`);
    }
  } finally {
    if (db) await db.end();
    if (!live) await cleanupCheckoutFixture(fixture, guests);
  }
});

test("simultaneous placement retries, stale price, Buy now, stock contention and online expiry", async ({ browser, baseURL }) => {
  test.skip(!isolated, "Requires isolated checkout database.");
  test.setTimeout(90_000);
  const origin = baseURL!;
  const fixture = await createCartFixture();
  const db = connectDatabase(1);
  const first = await browser.newContext({ baseURL: origin });
  const second = await browser.newContext({ baseURL: origin });
  const guests: string[] = [];
  const address = { ...testAddress, email: fixture.tag + "@example.invalid" };
  try {
    const [offerId, cartOfferId] = fixture.offerIds;
    const [row] = await db`select variant_id from rish_catalog.offers where id = ${offerId}`;
    const source: CheckoutRequest["source"] = { intent: "buy-now", selection: { offerId, productId: fixture.productId,
      variantId: row.variant_id, expectedPricePoisha: cartExamplePrices[0], quantity: 1, area: "dhaka" } };
    expect((await post(first.request, origin, "/api/cart", { action: "add", offerId: cartOfferId, quantity: 2 })).ok()).toBe(true);
    const request: CheckoutRequest = { source, address, speed: "standard", payment: "cod" };
    async function quote(context: typeof first, input: CheckoutRequest) {
      const response = await post(context.request, origin, "/api/checkout/quote", input);
      expect(response.status(), await response.text()).toBe(200);
      return await response.json() as CheckoutQuote;
    }
    const stale = await quote(first, request);
    expect(stale.lines).toHaveLength(1);
    await db`update rish_catalog.offers set price_poisha = price_poisha + 100 where id = ${offerId}`;
    const changed = await post(first.request, origin, "/api/checkout/place", { quoteId: stale.id });
    expect(changed.status()).toBe(409);
    const replacement = await changed.json();
    expect(replacement.error).toBe("changed");
    expect(replacement.quote.pricing.totalPoisha).toBe(251_100);
    const results = await Promise.all(Array.from({ length: 5 }, () => post(first.request, origin, "/api/checkout/place", { quoteId: replacement.quote.id })));
    const ids = await Promise.all(results.map(async result => { expect(result.ok()).toBe(true); return (await result.json()).orderId; }));
    expect(new Set(ids).size).toBe(1);
    expect((await (await first.request.get("/api/cart")).json()).count).toBe(2);
    expect((await db`select quantity from rish_catalog.inventory where offer_id = ${offerId}`)[0].quantity).toBe(5);

    // Two independent buyers see the final available unit. Only one can reserve it.
    await db`update rish_catalog.inventory set quantity = 1 where offer_id = ${offerId}`;
    const onlineInput = { ...request, payment: "online" as const };
    const [a, b] = await Promise.all([quote(first, onlineInput), quote(second, onlineInput)]);
    const responses = await Promise.all([post(first.request, origin, "/api/checkout/place", { quoteId: a.id }),
      post(second.request, origin, "/api/checkout/place", { quoteId: b.id })]);
    expect(responses.map(response => response.status()).sort()).toEqual([200, 409]);
    const winner = await responses.find(response => response.ok())!.json();
    const [attempt] = await db`select * from rish_order.payment_attempts where order_id = ${winner.orderId}`;
    expect(attempt).toMatchObject({ status: "pending", currency: "BDT", method: "online" });
    expect(Number(attempt.amount_poisha)).toBe(249_100);
    expect((await db`select quantity from rish_catalog.inventory where offer_id = ${offerId}`)[0].quantity).toBe(0);
    const winningContext = responses[0].ok() ? first : second;
    const winningQuote = responses[0].ok() ? a : b;
    const retry = await post(winningContext.request, origin, "/api/checkout/place", { quoteId: winningQuote.id });
    expect((await retry.json()).orderId).toBe(winner.orderId);

    // Another Buy now selection must honor its own quote even with an unpaid order.
    const [otherOffer] = await db`select variant_id from rish_catalog.offers where id = ${cartOfferId}`;
    const otherQuote = await quote(winningContext, { ...request, source: { intent: "buy-now", selection: {
      offerId: cartOfferId, productId: fixture.productId, variantId: otherOffer.variant_id,
      expectedPricePoisha: cartExamplePrices[1], quantity: 1, area: "dhaka"
    } } });
    const otherPlacement = await post(winningContext.request, origin, "/api/checkout/place", { quoteId: otherQuote.id });
    expect(otherPlacement.ok()).toBe(true);
    const otherOrderId = (await otherPlacement.json()).orderId;
    expect(otherOrderId).not.toBe(winner.orderId);
    expect((await db`select status from rish_order.orders where id = ${otherOrderId}`)[0].status).toBe("placed");
    const [otherParcel] = await db`select lines from rish_order.sub_orders where order_id = ${otherOrderId}`;
    expect(otherParcel.lines.map((line: { offerId: string }) => line.offerId)).toEqual([cartOfferId]);

    await db`update rish_order.orders set hold_expires_at = now() - interval '1 second' where id = ${winner.orderId}`;
    if (process.env.RISH_CHECKOUT_WORKER_TEST === "1") {
      await expect.poll(async () => (await db`select status from rish_order.orders where id = ${winner.orderId}`)[0].status,
        { timeout: 40_000, intervals: [1000] }).toBe("payment_expired");
    }
    await Promise.all([db`select rish_order.expire_holds()`, db`select rish_order.expire_holds()`]);
    expect((await db`select quantity from rish_catalog.inventory where offer_id = ${offerId}`)[0].quantity).toBe(1);
    expect((await db`select status from rish_order.orders where id = ${winner.orderId}`)[0].status).toBe("payment_expired");
    expect((await db`select status from rish_order.payment_attempts where order_id = ${winner.orderId}`)[0].status).toBe("expired");
    expect((await db`select status from rish_order.stock_reservations where order_id = ${winner.orderId}`)[0].status).toBe("released");
    for (const context of [first, second]) guests.push((await (await context.request.get("/api/guest/session")).json()).guest.id);
  } finally {
    await first.close(); await second.close(); await db.end();
    await cleanupCheckoutFixture(fixture, guests);
  }
});

test("signed-in account can order using its verified email", async ({ page, baseURL }) => {
  const development = process.env.RISH_IDENTITY_DEV_TEST === "1";
  const inbox = process.env.RISH_IDENTITY_SMTP_INBOX;
  test.skip(!isolated || (!development && !inbox), "Requires isolated email sign-in fixture.");
  test.setTimeout(90_000);
  const fixture = await createCartFixture();
  const db = connectDatabase(1);
  const email = fixture.tag + "@example.invalid";
  try {
    await page.goto("/sign-in");
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Send a code" }).click();
    let code = "";
    if (development) {
      await expect(page.getByTestId("development-code")).toBeVisible();
      code = (await page.getByTestId("development-code").textContent())!.trim();
    } else {
      await expect.poll(async () => {
        const { messages } = await (await fetch(`${inbox}/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json();
        for (const message of messages ?? []) {
          const letter = await (await fetch(`${inbox}/api/v1/message/${message.ID}`)).json();
          code = String(letter.Text ?? "").match(/\b\d{6}\b/)?.[0] ?? "";
          if (code) return true;
        }
        return false;
      }).toBe(true);
    }
    await page.getByLabel("Verification code").fill(code);
    await page.getByRole("button", { name: "Verify code" }).click();
    await expect(page.getByRole("heading", { name: "Your Rish account" })).toBeVisible();
    const origin = baseURL!;
    expect((await post(page.request, origin, "/api/cart", { action: "add", offerId: fixture.offerIds[0], quantity: 1 })).ok()).toBe(true);
    await page.goto("/checkout");
    await expect(page.getByLabel("Email address")).toHaveValue(email);
    const quote = await post(page.request, origin, "/api/checkout/quote", {
      source: { intent: "cart" }, address: { ...testAddress, email }, speed: "standard", payment: "cod"
    });
    expect(quote.ok()).toBe(true);
    const placed = await post(page.request, origin, "/api/checkout/place", { quoteId: (await quote.json()).id });
    expect(placed.ok()).toBe(true);
    const [order] = await db`select account_id,address from rish_order.orders where id = ${(await placed.json()).orderId}`;
    expect(order.account_id).toBeTruthy();
    expect(order.address.email).toBe(email);
  } finally { await db.end(); await cleanupCheckoutFixture(fixture, []); }
});
