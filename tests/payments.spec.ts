import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type APIRequestContext } from "@playwright/test";
import { connectDatabase } from "../packages/db/src/client";
import { createCartFixture } from "./cart-fixtures";
import { cleanupCheckoutFixture, testAddress } from "./checkout-fixtures";
import { checkoutCopy } from "../packages/rish/src/checkout/copy";
import { gatewayReference } from "../packages/rish/src/payments/sslcommerz";
import type { Validation } from "../packages/rish/src/payments/sslcommerz";

const fixtureOrigin = process.env.RISH_SSLCOMMERZ_FIXTURE_ORIGIN;
const reviewDir = process.env.RISH_PAYMENT_REVIEW_DIR;
function post(request: APIRequestContext, origin: string, path: string, data: unknown) {
  return request.post(path, { data, headers: { Origin: origin } });
}
async function capture(page: Page, name: string) {
  expect(await page.evaluate(async () => {
    await document.fonts.ready;
    return document.documentElement.scrollWidth <= innerWidth && document.fonts.check('16px "Noto Sans Bengali"', "পেমেন্ট");
  })).toBe(true);
  const violations = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
  expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target) }))).toEqual([]);
  if (reviewDir) {
    await mkdir(reviewDir, { recursive: true });
    await page.screenshot({ path: join(reviewDir, name + ".png"), fullPage: true });
  }
}

test("sandbox fixture hosted checkout, callbacks, reconciliation and retry", async ({ page, browser, baseURL, request }) => {
  test.skip(!fixtureOrigin, "Requires loopback SSLCommerz fixture on the development server.");
  test.setTimeout(300_000);
  const origin = baseURL!;
  const sessions = new Map<string, URLSearchParams>();
  const validations = new Map<string, Validation>();
  let sessionRequests = 0;
  let validationRequests = 0;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, fixtureOrigin);
    let result: unknown;
    if (url.pathname === "/gwprocess/v4/api.php") {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const form = new URLSearchParams(Buffer.concat(chunks).toString());
      const reference = form.get("tran_id")!;
      sessions.set(reference, form);
      sessionRequests++;
      result = { status: "SUCCESS", sessionkey: "fixture-" + reference, GatewayPageURL: "https://sandbox.sslcommerz.com/fixture/" + reference };
    } else if (url.pathname.endsWith("/validationserverAPI.php")) {
      validationRequests++;
      result = validations.get(url.searchParams.get("val_id")!) ?? { status: "INVALID_TRANSACTION" };
    } else if (url.pathname.endsWith("/merchantTransIDvalidationAPI.php")) {
      result = { APIConnect: "DONE", element: [...validations.values()].filter(row => row.tran_id === url.searchParams.get("tran_id")) };
    } else { res.writeHead(404).end(); return; }
    res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(Number(new URL(fixtureOrigin!).port), "127.0.0.1", resolve));
  const fixture = await createCartFixture();
  const db = connectDatabase(1);
  const guests: string[] = [];
  const address = { ...testAddress, email: fixture.tag + "@example.invalid" };
  const context = page.context();
  async function freshOrder() {
    const quote = await post(page.request, origin, "/api/checkout/quote", { source: { intent: "cart" }, address, speed: "standard", payment: "online" });
    expect(quote.ok(), await quote.text()).toBe(true);
    const data = await quote.json();
    expect(data.ready).toBe(true);
    const placed = await post(page.request, origin, "/api/checkout/place", { quoteId: data.id });
    expect(placed.ok()).toBe(true);
    const { orderId } = await placed.json();
    const [attempt] = await db`select * from rish_order.payment_attempts where order_id = ${orderId}`;
    const reference = gatewayReference(attempt.reference);
    const count = sessionRequests;
    const [a,b] = await Promise.all([post(page.request, origin, "/api/payments/sslcommerz/start", { orderId }), post(page.request, origin, "/api/payments/sslcommerz/start", { orderId })]);
    expect(a.ok(), await a.text()).toBe(true); expect(b.ok()).toBe(true);
    expect(await a.json()).toEqual(await b.json());
    expect(sessionRequests - count).toBe(1);
    expect(sessions.get(reference)?.get("total_amount")).toBe((Number(attempt.amount_poisha) / 100).toFixed(2));
    return { orderId: orderId as string, attempt, reference };
  }
  async function status(id: string) { return (await db`select status from rish_order.payment_attempts where order_id = ${id}`)[0].status; }
  function validated(attempt: Awaited<ReturnType<typeof freshOrder>>, patch: Partial<Validation> = {}) {
    const valId = randomUUID().replaceAll("-", "");
    validations.set(valId, { status: "VALID", tran_id: attempt.reference, val_id: valId, amount: (Number(attempt.attempt.amount_poisha) / 100).toFixed(2), currency: "BDT", currency_type: "BDT", currency_amount: (Number(attempt.attempt.amount_poisha) / 100).toFixed(2), bank_tran_id: "fixture-" + valId, risk_level: "0", ...patch });
    return valId;
  }
  async function callback(attempt: Awaited<ReturnType<typeof freshOrder>>, result: "success" | "fail" | "cancel" | "ipn", valId?: string, ref = attempt.reference) {
    const path = result === "ipn" ? "/api/payments/sslcommerz/ipn" : `/api/payments/sslcommerz/${result}/${attempt.attempt.id}`;
    // Anonymous provider POST, no owner session or origin header.
    return request.post(path, { form: { tran_id: ref, ...(valId ? { val_id: valId } : {}) }, maxRedirects: 0 });
  }
  async function matrix(id: string, state: keyof typeof checkoutCopy.en) {
    for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await context.addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
      await page.goto(`/checkout/orders/${id}`);
      await expect(page.getByRole("heading", { name: checkoutCopy[locale][state], exact: true })).toBeVisible();
      await capture(page, `${state}-${width}-${locale}-${theme}`);
    }
  }
  try {
    const [offer, added] = fixture.offerIds;
    expect((await post(page.request, origin, "/api/cart", { action: "add", offerId: offer, quantity: 1 })).ok()).toBe(true);
    guests.push((await (await page.request.get("/api/guest/session")).json()).guest.id);
    const first = await freshOrder();
    await matrix(first.orderId, "pending");
    const outsider = await browser.newContext({ baseURL: origin });
    try { expect((await post(outsider.request, origin, "/api/payments/sslcommerz/start", { orderId: first.orderId })).status()).toBe(401); }
    finally { await outsider.close(); }
    // Failure restores stock and leaves the cart available for fresh payment.
    expect((await callback(first, "fail")).status()).toBe(303);
    expect(await status(first.orderId)).toBe("failed");
    expect((await db`select quantity from rish_catalog.inventory where offer_id = ${offer}`)[0].quantity).toBe(6);
    expect((await (await page.request.get("/api/cart")).json()).count).toBe(1);
    await matrix(first.orderId, "paymentFailed");
    // Return to the same selection/address on the Payment step and use the real Pay action.
    await page.getByRole("link", { name: checkoutCopy.bn.retryCheckout }).click();
    await expect(page.getByRole("radio", { name: /অনলাইন/ })).toBeChecked();
    await expect(page.getByLabel(checkoutCopy.bn.recipient, { exact: true })).toHaveValue(address.name);
    for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await context.addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
      await page.reload();
      await expect(page.getByRole("button", { name: new RegExp(`^${checkoutCopy[locale].pay} ·`) })).toBeVisible();
      await capture(page, `payment-selection-${width}-${locale}-${theme}`);
    }
    let browserValId = "";
    await page.route("https://sandbox.sslcommerz.com/fixture/**", route => {
      const ref = route.request().url().split("/").at(-1)!;
      const form = sessions.get(ref)!;
      return route.fulfill({ contentType: "text/html", body: `<h1>SSLCommerz fixture checkout</h1>
        <form action="${form.get("cancel_url")}" method="post"><input type="hidden" name="tran_id" value="${ref}"><button>Cancel fixture payment</button></form>
        <form action="${form.get("success_url")}" method="post"><input type="hidden" name="tran_id" value="${ref}"><input type="hidden" name="val_id" value="${browserValId}"><button>Complete fixture payment</button></form>` });
    });
    await page.getByRole("button", { name: new RegExp(`^${checkoutCopy.bn.pay} ·`) }).click();
    await expect(page.getByRole("heading", { name: "SSLCommerz fixture checkout" })).toBeVisible();
    const ref = page.url().split("/").at(-1)!;
    const [secondRow] = await db`select * from rish_order.payment_attempts where session_key = ${"fixture-" + ref}`;
    const second = { orderId: secondRow.order_id as string, attempt: secondRow, reference: ref };
    expect(await status(second.orderId)).toBe("pending");
    await page.getByRole("button", { name: "Cancel fixture payment" }).click();
    await expect(page).toHaveURL(`${origin}/checkout/orders/${second.orderId}`);
    await expect(page.getByRole("heading", { name: checkoutCopy.bn.paymentCancelled })).toBeVisible();
    expect(await status(second.orderId)).toBe("cancelled");
    await matrix(second.orderId, "paymentCancelled");
    const lateId = validated(second);
    expect((await callback(second, "ipn", lateId)).ok()).toBe(true);
    expect(await status(second.orderId)).toBe("cancelled");
    expect((await db`select reason from rish_order.payment_exceptions where attempt_id = ${second.attempt.id}`)[0].reason).toBe("late_payment");
    const third = await freshOrder();
    const badAmount = validated(third, { amount: "1.00" });
    const badRef = validated(third, { tran_id: gatewayReference(randomUUID()) });
    const badCurrency = validated(third, { currency: "USD" });
    for (const id of [badAmount, badRef, badCurrency, badAmount]) expect((await callback(third, "ipn", id)).ok()).toBe(true);
    expect(await status(third.orderId)).toBe("pending");
    expect((await db`select reason from rish_order.payment_exceptions where attempt_id = ${third.attempt.id} order by reason`).map(row => row.reason)).toEqual(["amount_mismatch", "currency_mismatch", "reference_mismatch"]);
    // Successful provider validation confirms exactly once even when browser and IPN race.
    expect((await post(page.request, origin, "/api/cart", { action: "add", offerId: added, quantity: 1 })).ok()).toBe(true);
    const good = validated(third, { status: "VALIDATED" });
    browserValId = good;
    await page.goto(`https://sandbox.sslcommerz.com/fixture/${third.reference}`);
    const [, firstIpn, replay] = await Promise.all([page.getByRole("button", { name: "Complete fixture payment" }).click(), callback(third, "ipn", good), callback(third, "ipn", good)]);
    expect(firstIpn.status()).toBe(200); expect(replay.status()).toBe(200);
    await expect(page).toHaveURL(`${origin}/checkout/orders/${third.orderId}`);
    expect(await status(third.orderId)).toBe("paid");
    expect((await db`select count(*)::int as count from rish_order.payment_attempts where order_id = ${third.orderId} and status = 'paid'`)[0].count).toBe(1);
    expect((await db`select status from rish_order.stock_reservations where order_id = ${third.orderId}`)[0].status).toBe("committed");
    expect((await (await page.request.get("/api/cart")).json()).count).toBe(1);
    await matrix(third.orderId, "paymentSuccess");
    // A paid parcel can be cancelled before handoff. Payment confirmation is
    // retained and the original parcel allocation becomes a pending refund.
    const [paidParcel] = await db`select id, total_poisha from rish_order.sub_orders where order_id = ${third.orderId}`;
    expect((await post(page.request, origin, "/api/orders/parcels/" + paidParcel.id, { action: "cancel", reason: "Designated paid cancellation" })).ok()).toBe(true);
    const [refund] = await db`select status, amount_poisha from rish_order.parcel_refunds where parcel_id = ${paidParcel.id}`;
    expect(refund.status).toBe("pending");
    expect(Number(refund.amount_poisha)).toBe(Number(paidParcel.total_poisha));
    expect(await status(third.orderId)).toBe("paid");
    const fourth = await freshOrder();
    const ipnOnly = validated(fourth);
    expect((await callback(fourth, "ipn", ipnOnly)).ok()).toBe(true);
    expect(await status(fourth.orderId)).toBe("paid");
    expect((await (await page.request.get("/api/cart")).json()).count).toBe(0);
    expect((await callback(fourth, "cancel")).status()).toBe(303);
    expect(await status(fourth.orderId)).toBe("paid");
    expect(validationRequests).toBeGreaterThanOrEqual(8);
    // COD has no payment attempt or session request.
    expect((await post(page.request, origin, "/api/cart", { action: "add", offerId: offer, quantity: 1 })).ok()).toBe(true);
    const quote = await (await post(page.request, origin, "/api/checkout/quote", { source: { intent: "cart" }, address, speed: "standard", payment: "cod" })).json();
    const { orderId } = await (await post(page.request, origin, "/api/checkout/place", { quoteId: quote.id })).json();
    expect(await db`select * from rish_order.payment_attempts where order_id = ${orderId}`).toEqual([]);
    expect(sessionRequests).toBe(4);
    // Expiry and later validation must not re-reserve or clear the buyer's cart.
    expect((await post(page.request, origin, "/api/cart", { action: "add", offerId: offer, quantity: 1 })).ok()).toBe(true);
    const expired = await freshOrder();
    await db`update rish_order.orders set hold_expires_at = now() - interval '1 second' where id = ${expired.orderId}`;
    const expiredPayment = validated(expired);
    expect((await callback(expired, "ipn", expiredPayment)).ok()).toBe(true);
    expect(await status(expired.orderId)).toBe("expired");
    expect((await db`select reason from rish_order.payment_exceptions where attempt_id = ${expired.attempt.id}`)[0].reason).toBe("late_payment");
    expect((await db`select status from rish_order.stock_reservations where order_id = ${expired.orderId}`)[0].status).toBe("released");
    expect((await (await page.request.get("/api/cart")).json()).count).toBe(1);
  } finally {
    server.close();
    await db.end();
    await cleanupCheckoutFixture(fixture, guests);
  }
});
