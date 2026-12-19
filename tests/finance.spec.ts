import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type BrowserContext } from "@playwright/test";
import { connectDatabase } from "../packages/db/src/client";
import { createCartFixture } from "./cart-fixtures";
import { cleanupCheckoutFixture, testAddress } from "./checkout-fixtures";
import { seedAuth, auth, post, type LiveFixture } from "./fulfillment-fixtures";
import { gatewayReference, type PaymentGateway } from "../packages/rish/src/payments/sslcommerz";
import { handlePaymentNotification } from "../packages/rish/src/payments/service";
import { dhakaCutoff, weeklySchedule } from "../packages/rish/src/finance/calculate";
import { getFinanceSettings } from "../packages/rish/src/finance/settings";
import { financeCopy } from "../packages/rish/src/finance/copy";
import type { staffFinance, vendorEarnings } from "../packages/rish/src/finance/service";

const isolated = process.env.RISH_FINANCE_TEST === "1";
const live = process.env.RISH_FINANCE_LIVE_FIXTURE;
const reviewDir = process.env.RISH_FINANCE_REVIEW_DIR;
const c = financeCopy.en;
type StaffData = Awaited<ReturnType<typeof staffFinance>>;
type VendorData = Awaited<ReturnType<typeof vendorEarnings>>;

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
      return document.documentElement.scrollWidth <= innerWidth && document.fonts.check('16px "Noto Sans Bengali"', "আয়");
    })).toBe(true);
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(reviewDir, `${name}-${width}-${locale}-${theme}.png`), fullPage: true });
  }
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: origin }, { name: "rish_theme", value: "day", url: origin }]);
  await page.reload();
}

async function getStaff(context: BrowserContext, q = "") {
  const response = await context.request.get("/backoffice/api/finance?q=" + encodeURIComponent(q));
  expect(response.ok(), await response.text()).toBe(true);
  return await response.json() as StaffData;
}

async function getVendor(context: BrowserContext, shopId: string) {
  const response = await context.request.get("/vendor/api/shops/" + shopId + "/earnings");
  expect(response.ok(), await response.text()).toBe(true);
  return await response.json() as VendorData;
}

test("finance APIs deny anonymous access", async ({ page, baseURL }) => {
  const id = randomUUID(), origin = baseURL!;
  expect((await page.request.get("/vendor/api/shops/" + id + "/earnings")).status()).toBe(401);
  expect((await page.request.get("/backoffice/api/finance")).status()).toBe(401);
  expect((await page.request.get("/backoffice/api/finance/payouts/" + id + "/export")).status()).toBe(401);
  expect((await post(page.context(), origin, "/backoffice/api/finance", { action: "adjust", parcelId: id, reference: "test", amountPoisha: 100, reason: "Test" })).status()).toBe(401);
});

test("multi-shop finance reconciliation, refunds, remittances and idempotent weekly preparation", async ({ browser, baseURL }) => {
  test.skip(!isolated, "Requires the designated isolated database.");
  test.setTimeout(420_000);
  const origin = baseURL!, db = connectDatabase(1), fixture = await createCartFixture(), credentials = await seedAuth(db, fixture);
  const buyer = await browser.newContext({ baseURL: origin }), staff = await browser.newContext({ baseURL: origin }), reader = await browser.newContext({ baseURL: origin });
  const vendors = await Promise.all(fixture.shopIds.map(() => browser.newContext({ baseURL: origin })));
  const guests: string[] = [];
  const email = fixture.tag + "@example.invalid";
  let runId: string | undefined;
  const financeAction = async (body: unknown) => {
    const response = await post(staff, origin, "/backoffice/api/finance", body);
    expect(response.ok(), await response.text()).toBe(true);
    return await response.json() as { id: string };
  };
  async function checkout(payment: "online" | "cod") {
    for (const offerId of fixture.offerIds) expect((await post(buyer, origin, "/api/cart", { action: "add", offerId, quantity: 1 })).ok()).toBe(true);
    const guest = (await (await buyer.request.get("/api/guest/session")).json()).guest.id;
    if (!guests.includes(guest)) guests.push(guest);
    const quote = await (await post(buyer, origin, "/api/checkout/quote", { source: { intent: "cart" }, address: { ...testAddress, email }, speed: "standard", payment })).json();
    expect(quote.ready).toBe(true);
    const placed = await post(buyer, origin, "/api/checkout/place", { quoteId: quote.id });
    expect(placed.ok(), await placed.text()).toBe(true);
    const { orderId } = await placed.json();
    const parcels = await db<{ id: string; shop_id: string; total_poisha: string; settlement_snapshot: { commissionLines: { commissionPoisha: number }[] } }[]>
      `select id, shop_id, total_poisha, settlement_snapshot from rish_order.sub_orders where order_id = ${orderId}`;
    return { orderId: orderId as string, parcels: fixture.shopIds.map(id => parcels.find(p => p.shop_id === id)!) };
  }
  async function fulfill(parcelId: string, index: number) {
    for (const body of [{ action: "confirm" }, { action: "pack" }, { action: "ship", tracking: { courier: "Fixture courier", number: "FIN-" + parcelId } }, { action: "deliver" }]) {
      const response = await post(vendors[index], origin, `/vendor/api/shops/${fixture.shopIds[index]}/parcels/${parcelId}`, body);
      expect(response.ok(), await response.text()).toBe(true);
    }
  }
  const ref = (suffix: string) => fixture.tag + "-" + suffix;
  try {
    await auth(staff, origin, "backoffice", credentials.staffToken); await auth(reader, origin, "backoffice", credentials.readOnlyToken);
    for (const [i, context] of vendors.entries()) await auth(context, origin, "vendor", credentials.vendorTokens[i]);
    expect((await vendors[0].request.get("/vendor/api/shops/" + fixture.shopIds[1] + "/earnings")).status()).toBe(403);
    const online = await checkout("online");
    const [attempt] = await db`select id, reference, amount_poisha from rish_order.payment_attempts where order_id = ${online.orderId}`;
    const reference = gatewayReference(attempt.reference);
    const validationId = randomUUID().replaceAll("-", "");
    const result = { status: "VALID", tran_id: reference, val_id: validationId, amount: (Number(attempt.amount_poisha) / 100).toFixed(2),
      currency: "BDT", bank_tran_id: ref("bank"), risk_level: "0" };
    const gateway: PaymentGateway = { async validate() { return result; }, async lookup() { return []; }, async createSession() { throw Error("Fixture only"); } };
    const bad: PaymentGateway = { ...gateway, async validate() { return { ...result, amount: "1.00" }; } };
    expect((await handlePaymentNotification({ reference, validationId, result: "ipn" }, bad)).outcome).toBe("exception");
    const confirmations = await Promise.all([1, 2].map(() => handlePaymentNotification({ reference, validationId, result: "ipn" }, gateway)));
    expect(confirmations.map(r => r.outcome)).toEqual(["paid", "paid"]);
    expect((await handlePaymentNotification({ reference: ref("unmatched-online"), result: "ipn" }, gateway)).outcome).toBe("exception");
    expect((await getStaff(staff)).exceptions.find(e => e.exception.reference === ref("unmatched-online"))?.orderId).toBeNull();
    expect((await db`select count(*)::int as count from rish_order.payment_attempts where order_id = ${online.orderId} and status = 'paid'`)[0].count).toBe(1);
    const cod = await checkout("cod");
    for (const [index, p] of online.parcels.entries()) await fulfill(p.id, index);
    for (const [index, p] of cod.parcels.entries()) await fulfill(p.id, index);
    expect((await post(buyer, origin, "/api/orders/parcels/" + online.parcels[1].id, { action: "request_return", reason: "Finance partial-order return fixture" })).ok()).toBe(true);
    for (const action of ["approve_return", "receive_return"]) expect((await post(vendors[1], origin, `/vendor/api/shops/${fixture.shopIds[1]}/parcels/${online.parcels[1].id}`, { action })).ok()).toBe(true);
    expect((await post(staff, origin, "/backoffice/api/orders/parcels/" + online.parcels[1].id, { action: "approve_refund" })).ok()).toBe(true);
    expect((await post(staff, origin, "/backoffice/api/orders/parcels/" + online.parcels[1].id, { action: "record_refund", reference: ref("refund") })).ok()).toBe(true);
    // An older/imported partial-line refund is an unresolved D-15 allocation.
    // The draft holds it for review rather than assigning it to another shop.
    await db`update rish_order.parcel_refunds set amount_poisha = 1000 where parcel_id = ${online.parcels[1].id}`;
    expect((await getStaff(staff)).rows.find(r => r.parcelId === online.parcels[1].id)?.issues).toContain("refund_mismatch");
    await db`update rish_order.parcel_refunds set amount_poisha = ${Number(online.parcels[1].total_poisha)} where parcel_id = ${online.parcels[1].id}`;

    const exception = (await getStaff(staff)).exceptions.find(e => e.orderId === online.orderId)!;
    expect(exception.exception.reason).toBe("amount_mismatch");
    const reviewAction = { action: "review_exception", exceptionId: exception.exception.id, note: "Fixture validation mismatch reviewed" };
    const reviewed = await financeAction(reviewAction);
    expect(await financeAction(reviewAction)).toEqual(reviewed);

    const part = Math.floor(Number(cod.parcels[0].total_poisha) / 2);
    const firstCollection = { action: "record_cod", parcelId: cod.parcels[0].id, provider: "Fixture courier", reference: ref("first"), amountPoisha: part };
    const collectionPage = await staff.newPage();
    await collectionPage.goto("/backoffice/finance?view=cod");
    const collectionForm = collectionPage.locator(".finance-action").first();
    await collectionForm.locator("summary").click();
    await collectionForm.getByLabel(c.parcel, { exact: true }).fill(cod.parcels[0].id);
    await collectionForm.getByLabel(c.provider, { exact: true }).fill(firstCollection.provider);
    await collectionForm.getByLabel(c.reference, { exact: true }).fill(firstCollection.reference);
    await collectionForm.getByLabel(c.amount, { exact: true }).fill((part / 100).toFixed(2));
    const savedCollection = collectionPage.waitForResponse(r => r.url().endsWith("/api/finance") && r.request().method() === "POST");
    await collectionForm.getByRole("button", { name: c.recordCod, exact: true }).click();
    const collectionResponse = await savedCollection;
    expect(collectionResponse.status()).toBe(200);
    const recorded = (await getStaff(staff, firstCollection.reference)).collections.find(row => row.reference === firstCollection.reference);
    expect(recorded?.amountPoisha).toBe(part);
    expect(recorded?.parcelId).toBe(cod.parcels[0].id);
    await collectionPage.close();
    expect(await financeAction(firstCollection)).toEqual({ id: recorded!.id });
    const remainder = { action: "record_cod", provider: "Fixture courier", reference: ref("remainder"), amountPoisha: Number(cod.parcels[0].total_poisha) - part };
    const unmatched = await financeAction(remainder);
    expect((await getStaff(staff)).collections.find(r => r.id === unmatched.id)?.parcelId).toBeNull();
    await financeAction({ action: "match_cod", collectionId: unmatched.id, parcelId: cod.parcels[0].id, reason: "Matched designated remittance" });
    expect(await financeAction(remainder)).toEqual(unmatched);
    await financeAction({ action: "record_cod", parcelId: cod.parcels[1].id, provider: "Fixture courier", reference: ref("under"), amountPoisha: 1000 });
    await financeAction({ action: "record_cod", provider: "Fixture courier", reference: ref("unmatched"), amountPoisha: 5000 });
    const adjustment = { action: "adjust", parcelId: online.parcels[0].id, reference: ref("credit"), amountPoisha: 1234, reason: "Fixture credit" };
    const adjusted = await financeAction(adjustment);
    expect(await financeAction(adjustment)).toEqual(adjusted);
    expect((await post(staff, origin, "/backoffice/api/finance", { ...adjustment, amountPoisha: 4321 })).status()).toBe(409);
    expect((await post(reader, origin, "/backoffice/api/finance", adjustment)).status()).toBe(403);

    // Backdate designated records consistently to put only selected parcels before the weekly cutoff.
    const cutoff = weeklySchedule(new Date(), getFinanceSettings().payoutWeekday).latestCutoff;
    const cutoffDate = dhakaCutoff(cutoff)!;
    const oldDelivery = new Date(cutoffDate.getTime() - 9 * 86_400_000);
    const oldPlacement = new Date(oldDelivery.getTime() - 3 * 86_400_000);
    const oldAdjustment = new Date(cutoffDate.getTime() - 60_000);
    const orderIds = [online.orderId, cod.orderId];
    await db`update rish_order.orders set created_at = ${oldPlacement} where id = any(${orderIds}::uuid[])`;
    await db`update rish_order.payment_attempts set validated_at = ${oldPlacement} where order_id = ${online.orderId}`;
    await db`update rish_order.sub_orders set settlement_snapshot = jsonb_set(settlement_snapshot, '{capturedAt}', to_jsonb(${oldPlacement.toISOString()}::text))
      where order_id = any(${orderIds}::uuid[])`;
    const oldParcels = [online.parcels[0].id, online.parcels[1].id, ...cod.parcels.map(p => p.id)];
    await db`update rish_order.sub_orders set delivered_at = ${oldDelivery} where id = any(${oldParcels}::uuid[])`;
    await db`update rish_order.parcel_events set created_at = ${oldDelivery} where parcel_id = any(${oldParcels}::uuid[]) and kind = 'deliver'`;
    await db`update rish_finance.cod_collections set recorded_at = ${oldDelivery}, matched_at = ${oldDelivery}
      where parcel_id = ${cod.parcels[0].id}`;
    await db`update rish_finance.adjustments set created_at = ${oldAdjustment} where id = ${adjusted.id}`;
    await db`update rish_finance.payment_exception_reviews set reviewed_at = ${oldAdjustment} where exception_id = ${exception.exception.id}`;
    // A prior payment/parcel has no policy snapshot until staff explicitly confirms it.
    await db`update rish_order.sub_orders set settlement_snapshot = null where id = ${cod.parcels[2].id}`;
    expect((await getStaff(staff)).rows.find(r => r.parcelId === cod.parcels[2].id)?.issues).toContain("policy_review");
    await financeAction({ action: "confirm_policy", parcelId: cod.parcels[2].id, reason: "Designated legacy initial policy" });

    const before = await getStaff(staff);
    const row = (id: string, data = before) => data.rows.find(r => r.parcelId === id)!;
    const a = row(online.parcels[0].id), b = row(online.parcels[1].id), held = row(online.parcels[2].id), codA = row(cod.parcels[0].id);
    expect(a.balanceState).toBe("eligible"); expect(codA.balanceState).toBe("eligible");
    expect(b.amounts.netPoisha).toBe(0); expect(b.amounts.refundRecordedPoisha).toBe(Number(online.parcels[1].total_poisha));
    expect(held.balanceState).toBe("held"); expect(row(cod.parcels[1].id).issues).toContain("cod_under"); expect(row(cod.parcels[2].id).issues).toContain("cod_missing");
    for (const p of [a, codA]) {
      expect(p.amounts.collectedPoisha).toBe(p.amounts.customerTotalPoisha);
      expect(p.amounts.netPoisha).toBe(p.amounts.grossPoisha - p.amounts.shopDiscountPoisha - p.amounts.commissionPoisha - p.amounts.processingFeePoisha + p.amounts.adjustmentPoisha);
      expect(p.amounts.commissionPoisha).toBe(p.commissionLines.reduce((sum, l) => sum + l.commissionPoisha, 0));
    }
    const shop = await getVendor(vendors[0], fixture.shopIds[0]);
    expect(shop.rows.every(r => r.shopId === fixture.shopIds[0])).toBe(true);
    expect(shop.summary.eligiblePoisha).toBe(a.amounts.netPoisha + codA.amounts.netPoisha);

    const prepare = { action: "prepare", cutoff };
    const results = await Promise.all([financeAction(prepare), financeAction(prepare)]);
    runId = results[0].id;
    expect(results[1].id).toBe(runId);
    const exportUrl = "/backoffice/api/finance/payouts/" + runId + "/export";
    const csv = await staff.request.get(exportUrl);
    expect(csv.ok()).toBe(true);
    const text = await csv.text();
    expect(text).toContain(a.parcelId); expect(text).toContain(codA.parcelId); expect(text).not.toContain(b.parcelId);
    expect(text).not.toContain(held.parcelId); expect(text).toContain("DRAFT_PREPARED");
    const prepared = await getVendor(vendors[0], fixture.shopIds[0]);
    expect(prepared.summary.eligiblePoisha).toBe(0);
    expect(prepared.summary.preparedPoisha).toBe(a.amounts.netPoisha + codA.amounts.netPoisha);
    expect(prepared.runs.find(r => r.id === runId)?.netPoisha).toBe(prepared.summary.preparedPoisha);
    expect((await db`select count(*)::int as count from rish_finance.payout_entries where parcel_id = any(${[a.parcelId, codA.parcelId]}::uuid[])`)[0].count).toBe(2);

    const vendorPage = await vendors[0].newPage(); await vendorPage.goto(`/vendor/shop/${fixture.shopIds[0]}/earnings`);
    await expect(vendorPage.getByRole("heading", { name: c.earnings })).toBeVisible();
    await matrix(vendorPage, origin, "vendor-earnings", async () => {
      await vendorPage.locator(".finance-allocation summary").first().click();
    });
    const staffPage = await staff.newPage();
    for (const tab of ["ledger", "payments", "cod", "payouts"]) {
      await staffPage.goto("/backoffice/finance?view=" + tab);
      await expect(staffPage.getByRole("heading", { name: c.reconciliation })).toBeVisible();
      await matrix(staffPage, origin, "staff-" + tab, async locale => {
        if (tab === "ledger") await staffPage.locator(".finance-allocation summary").first().click();
        if (tab === "cod") await staffPage.locator("summary").filter({ hasText: financeCopy[locale].recordCod }).first().click();
      });
    }
    // A later adjustment invalidates the draft export. Repreparing the same run
    // removes the changed allocation until the next cutoff, never double pays it.
    await financeAction({ action: "adjust", parcelId: a.parcelId, reference: ref("late"), amountPoisha: -100, reason: "Late designated adjustment" });
    expect((await staff.request.get(exportUrl)).status()).toBe(409);
    await staffPage.reload();
    await matrix(staffPage, origin, "staff-stale");
    expect((await financeAction(prepare)).id).toBe(runId);
    const refreshed = await (await staff.request.get(exportUrl)).text();
    expect(refreshed).not.toContain(a.parcelId); expect(refreshed).toContain(codA.parcelId);
    expect((await db`select count(*)::int as count from rish_finance.adjustments where reference = ${adjustment.reference}`)[0].count).toBe(1);
    expect((await db`select count(*)::int as count from rish_backoffice.audit where actor_account_id = ${credentials.staffIds[0]} and action = 'finance.adjust'`)[0].count).toBe(2);
    const noEdit = await reader.newPage(); await noEdit.goto("/backoffice/finance?view=payouts");
    await expect(noEdit.getByRole("button", { name: c.prepare })).toHaveCount(0);
  } finally {
    for (const context of [buyer, staff, reader, ...vendors]) await context.close();
    await db`delete from rish_finance.cod_collections where reference like ${fixture.tag + "-%"}`;
    await db`delete from rish_order.payment_exceptions where reference = ${ref("unmatched-online")} and attempt_id is null`;
    await db`delete from rish_backoffice.audit where actor_account_id = any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_backoffice.sessions where account_id = any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_backoffice.staff_accounts where account_id = any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_auth.accounts where id = any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_vendor.shop_memberships where shop_id = any(${fixture.shopIds}::uuid[])`;
    await cleanupCheckoutFixture(fixture, guests);
    if (runId) await db`delete from rish_finance.payout_runs where id = ${runId} and not exists (select from rish_finance.payout_entries where run_id = ${runId})`;
    await db.end();
  }
});

test("designated deployed finance records reconcile read-only", async ({ browser, baseURL }) => {
  test.skip(!live, "Requires designated live finance fixture.");
  test.setTimeout(300_000);
  const origin = baseURL!;
  const fixture = JSON.parse(await readFile(live!, "utf8")) as LiveFixture & { orderId: string; parcelIds: string[]; totals: number[] };
  const staff = await browser.newContext({ baseURL: origin }), vendor = await browser.newContext({ baseURL: origin });
  try {
    await auth(staff, origin, "backoffice", fixture.readOnlyToken);
    await auth(vendor, origin, "vendor", fixture.vendorTokens[0]);
    const data = await getStaff(staff, fixture.orderId);
    const rows = fixture.parcelIds.map(id => data.rows.find(r => r.parcelId === id)!);
    expect(rows.map(r => r.amounts.customerTotalPoisha)).toEqual(fixture.totals);
    expect(rows[0].amounts.collectedPoisha).toBe(fixture.totals[0]);
    const confirmation = data.payments.find(p => p.orderId === fixture.orderId && p.status === "paid");
    expect(confirmation?.amountPoisha).toBe(fixture.totals.reduce((sum, value) => sum + value, 0));
    expect(confirmation?.bankTransactionId).toBeTruthy();
    expect(rows[1].amounts.refundRecordedPoisha).toBe(fixture.totals[1]);
    expect(rows[1].amounts.netPoisha).toBe(0);
    const earnings = await getVendor(vendor, fixture.shopIds[0]);
    expect(earnings.rows).toHaveLength(1);
    expect(earnings.rows[0].parcelId).toBe(fixture.parcelIds[0]);
    expect(earnings.summary.netPoisha).toBe(rows[0].amounts.netPoisha);
    expect((await vendor.request.get("/vendor/api/shops/" + fixture.shopIds[1] + "/earnings")).status()).toBe(403);
    const vendorPage = await vendor.newPage(); await vendorPage.goto(`/vendor/shop/${fixture.shopIds[0]}/earnings`);
    await matrix(vendorPage, origin, "live-vendor");
    const staffPage = await staff.newPage(); await staffPage.goto("/backoffice/finance?q=" + fixture.orderId);
    await matrix(staffPage, origin, "live-staff");
    await staffPage.goto("/backoffice/finance?view=payments&q=" + fixture.orderId);
    await expect(staffPage.getByText(confirmation!.bankTransactionId!, { exact: false })).toBeVisible();
    await matrix(staffPage, origin, "live-payments");
    await staffPage.goto("/backoffice/finance?view=payouts");
    await expect(staffPage.getByRole("button", { name: c.prepare })).toHaveCount(0);
  } finally { await staff.close(); await vendor.close(); }
});
