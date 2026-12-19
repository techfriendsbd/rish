import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { connectDatabase } from "../packages/db/src/client";
import { createCartFixture } from "./cart-fixtures";
import { cleanupCheckoutFixture, testAddress } from "./checkout-fixtures";
import { auth, post, seedAuth } from "./fulfillment-fixtures";
import { marketplaceCopy } from "../apps/backoffice/app/components/MarketplaceCopy";
import type { MarketplacePolicy } from "../packages/rish/src/marketplace/contracts";

const isolated = process.env.RISH_SETTINGS_TEST === "1", live = process.env.RISH_SETTINGS_LIVE_FIXTURE;
const reviewDir = process.env.RISH_SETTINGS_REVIEW_DIR;
const c = marketplaceCopy.en;

async function review(page: Page, origin: string, name: string, prepare?: (locale: "en" | "bn") => Promise<void>) {
  if (!reviewDir) return;
  await mkdir(reviewDir, { recursive: true });
  for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
    await page.setViewportSize({ width, height: 860 });
    await page.context().addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
    await page.reload(); await expect(page.locator("html")).toHaveAttribute("lang", locale); await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await prepare?.(locale);
    expect(await page.evaluate(async () => { await document.fonts.ready; return document.documentElement.scrollWidth <= innerWidth && document.fonts.check('16px "Noto Sans Bengali"', "ক্যাম্পেইন"); })).toBe(true);
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
    await page.screenshot({ path: join(reviewDir, `${name}-${width}-${locale}-${theme}.png`), fullPage: true });
  }
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: origin }, { name: "rish_theme", value: "day", url: origin }]);
  await page.reload();
}

test("marketplace settings, campaign and report APIs deny anonymous access", async ({ page, baseURL }) => {
  for (const route of ["settings", "campaigns", "reports", "reports/export?kind=applications", "reports/export?kind=operations"]) {
    expect((await page.request.get("/backoffice/api/" + route)).status()).toBe(401);
  }
  expect((await post(page.context(), baseURL!, "/backoffice/api/settings", { version: null, reason: "Test", returnWindowDays: 7 })).status()).toBe(401);
});

test("audited settings change new quotes, preserve placed orders and publish scheduled campaigns", async ({ browser, baseURL }) => {
  test.skip(!isolated, "Requires an isolated database without concurrent checkout fixtures.");
  test.setTimeout(420_000);
  const origin = baseURL!, fixture = await createCartFixture(), db = connectDatabase(1), credentials = await seedAuth(db, fixture);
  const buyer = await browser.newContext({ baseURL: origin }), staff = await browser.newContext({ baseURL: origin }), reader = await browser.newContext({ baseURL: origin });
  const guests: string[] = [], campaignIds: string[] = [];
  const getPolicy = async () => {
    const resp = await staff.request.get("/backoffice/api/settings"); expect(resp.status()).toBe(200);
    return (await resp.json()).current as { id: string | null; value: MarketplacePolicy };
  };
  const orderRequest = { source: { intent: "cart" }, address: { ...testAddress, email: fixture.tag + "@example.invalid" }, speed: "standard", payment: "cod" };
  async function addItems() {
    for (const offerId of fixture.offerIds) expect((await post(buyer, origin, "/api/cart", { action: "add", offerId, quantity: 1 })).ok()).toBe(true);
    const guest = (await (await buyer.request.get("/api/guest/session")).json()).guest.id;
    if (!guests.includes(guest)) guests.push(guest);
  }
  const quote = async () => (await post(buyer, origin, "/api/checkout/quote", orderRequest)).json();
  const place = async (id: string) => post(buyer, origin, "/api/checkout/place", { quoteId: id });
  try {
    await db`update rish_backoffice.staff_accounts set permissions = array['settings.read','settings.manage','vendor.application.read','orders.read'] where account_id = ${credentials.staffIds[0]}`;
    await db`update rish_backoffice.staff_accounts set permissions = array['settings.read','vendor.application.read'] where account_id = ${credentials.staffIds[1]}`;
    await auth(staff, origin, "backoffice", credentials.staffToken); await auth(reader, origin, "backoffice", credentials.readOnlyToken);
    const baseline = await getPolicy(); expect(baseline.id).toBeNull();
    expect((await post(reader, origin, "/backoffice/api/settings", { version: null, reason: "Denied", returnWindowDays: 3 })).status()).toBe(403);
    expect((await reader.request.get("/backoffice/api/reports/export?kind=operations")).status()).toBe(403);
    const scoped = await (await reader.request.get("/backoffice/api/reports")).json(); expect(scoped.operations).toBeNull(); expect(scoped.applications).toBeTruthy();
    await addItems(); const firstQuote = await quote(); expect(firstQuote.ready).toBe(true);
    const first = await (await place(firstQuote.id)).json(); expect(first.orderId).toBeTruthy();
    await addItems(); const stale = await quote();
    const before = await db`select amounts, return_window_days, settlement_snapshot from rish_order.sub_orders where order_id = ${first.orderId} order by shop_id`;
    const page = await staff.newPage(); await page.goto("/backoffice/settings");
    await page.getByLabel(c.standardFee, { exact: true }).fill(String(baseline.value.pricing.standardFeePoisha + 2000));
    await page.getByLabel(c.reason, { exact: true }).fill("Designated delivery policy");
    const saved = page.waitForResponse(r => r.url().endsWith("/api/settings") && r.request().method() === "POST");
    await page.getByRole("button", { name: c.save, exact: true }).click(); expect((await saved).status()).toBe(200);
    const revised = await getPolicy(); expect(revised.id).toBeTruthy(); expect(revised.value.pricing.standardFeePoisha).toBe(baseline.value.pricing.standardFeePoisha + 2000);
    const changed = await place(stale.id); expect(changed.status()).toBe(409); const replacement = await changed.json(); expect(replacement.error).toBe("changed");
    expect(replacement.quote.pricing.totalPoisha).toBeGreaterThan(stale.pricing.totalPoisha);
    expect((await post(staff, origin, "/backoffice/api/settings", { version: null, reason: "Stale", returnWindowDays: 3 })).status()).toBe(409);
    const finance = { defaultCommissionBps: 1500, categoryCommissionBps: {}, shopCommissionBps: { [fixture.shopIds[0]]: 500 } };
    expect((await post(staff, origin, "/backoffice/api/settings", { version: revised.id, reason: "Designated commission and ranking", finance, returnWindowDays: 3,
      ranking: { price: 0, rating: 0, dispatch: 0, stock: 100, verification: 0 } })).status()).toBe(200);
    const latest = await getPolicy(); const newQuote = await quote(); const second = await (await place(newQuote.id)).json(); expect(second.orderId).toBeTruthy();
    expect(await db`select amounts, return_window_days, settlement_snapshot from rish_order.sub_orders where order_id = ${first.orderId} order by shop_id`).toEqual(before);
    const newParcels = await db`select shop_id, return_window_days, settlement_snapshot from rish_order.sub_orders where order_id = ${second.orderId}`;
    expect(newParcels.every(row => row.return_window_days === 3)).toBe(true);
    expect(newParcels.find(row => row.shop_id === fixture.shopIds[0])!.settlement_snapshot.commissionLines[0].rateBps).toBe(500);
    expect((await db`select settings_version_id from rish_order.orders where id = ${second.orderId}`)[0].settings_version_id).toBe(latest.id);
    await db`update rish_order.sub_orders set exception = 'Designated fixture' where order_id = ${second.orderId} and shop_id=${fixture.shopIds[0]}`;
    await db`insert into rish_order.support_cases (order_id, subject, owner_id) values (${second.orderId}, 'Designated issue', ${credentials.staffIds[0]})`;
    const applicationId = (await db`select application_id from rish_vendor.shops where id = ${fixture.shopIds[0]}`)[0].application_id;
    await db`insert into rish_vendor.application_events (application_id,kind,submission,occurred_at) values (${applicationId}, 'submitted',1,now()-interval '2 hours'),(${applicationId},'accepted',1,now())`;
    const report = await (await staff.request.get("/backoffice/api/reports")).json(); expect(report.applications.completed).toBeGreaterThan(0); expect(report.operations.exceptions.some((r: { orderId: string }) => r.orderId === second.orderId)).toBe(true);
    for (const kind of ["applications", "operations"]) { const csv = await staff.request.get(`/backoffice/api/reports/export?kind=${kind}`); expect(csv.ok()).toBe(true); expect(await csv.text()).toContain(kind === "applications" ? applicationId : second.orderId); }
    const campaign = { kind: "hero", title: { en: "Designated campaign " + fixture.tag, bn: "পরীক্ষামূলক ক্যাম্পেইন " + fixture.tag }, description: { en: "Fixture content", bn: "পরীক্ষার কনটেন্ট" },
      published: true, fixture: true, productIds: [fixture.productId], reason: "Designated campaign schedule", startsAt: new Date(Date.now() + 120_000).toISOString(), endsAt: new Date(Date.now() + 240_000).toISOString() };
    expect((await post(reader, origin, "/backoffice/api/campaigns", campaign)).status()).toBe(403);
    const created = await (await post(staff, origin, "/backoffice/api/campaigns", campaign)).json(); campaignIds.push(created.id);
    const schedule = async () => (await (await buyer.request.get("/api/campaigns")).json()).campaigns;
    expect((await schedule()).some((r: { id: string }) => r.id === created.id)).toBe(false);
    const active = { ...campaign, id: created.id, revision: created.revision, startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(Date.now() + 120_000).toISOString() };
    expect((await post(staff, origin, "/backoffice/api/campaigns", active)).status()).toBe(200);
    expect((await post(staff, origin, "/backoffice/api/campaigns", active)).status()).toBe(409);
    expect((await schedule()).some((row: { id: string; productIds: string[] }) => row.id === created.id && row.productIds.includes(fixture.productId))).toBe(true);
    const store = await buyer.newPage(); await store.goto("/"); await expect(store.getByRole("heading", { name: campaign.title.en })).toBeVisible();
    await db`update rish_storefront.campaigns set ends_at=now()+interval '4 seconds' where id=${created.id}`;
    await store.reload(); await expect(store.getByRole("heading", { name: campaign.title.en })).toBeVisible();
    await expect.poll(async () => (await schedule()).some((r: { id: string }) => r.id === created.id), { timeout: 15_000 }).toBe(false);
    await expect(store.getByRole("heading", { name: campaign.title.en })).toHaveCount(0, { timeout: 15_000 }); await store.close();
    for (const tab of ["delivery", "settlement", "ranking", "history"]) { await page.goto(`/backoffice/settings?view=${tab}`); await review(page, origin, `settings-${tab}`); }
    await page.goto(`/backoffice/campaigns?id=${created.id}`); await review(page, origin, "campaign-preview");
    await page.goto("/backoffice/reports"); await review(page, origin, "reports");
    await page.goto("/backoffice/settings?view=ranking");
    await review(page, origin, "invalid-ranking", async locale => { const copy = marketplaceCopy[locale];
      for (const key of ["price", "rating", "dispatch", "stock", "verification"] as const) await page.getByLabel(copy[key], { exact: true }).fill("0");
      await page.getByLabel(copy.reason).fill("Invalid fixture"); await page.getByRole("button", { name: copy.save, exact: true }).click(); await expect(page.locator(".market-error")).toHaveText(copy.invalid);
    });
    expect((await db`select count(*)::int as n from rish_backoffice.audit where actor_account_id=${credentials.staffIds[0]} and action in ('settings.update','campaign.save','report.export')`)[0].n).toBe(6);
  } finally {
    await Promise.all([buyer.close(), staff.close(), reader.close()]);
    await db`delete from rish_storefront.campaigns where id=any(${campaignIds}::uuid[])`;
    await db`delete from rish_vendor.application_events where application_id in (select application_id from rish_vendor.shops where id=any(${fixture.shopIds}::uuid[]))`;
    await db`delete from rish_vendor.shop_memberships where shop_id=any(${fixture.shopIds}::uuid[])`;
    await cleanupCheckoutFixture(fixture, guests);
    await db`delete from rish_backoffice.marketplace_settings where actor_id=${credentials.staffIds[0]}`;
    await db`delete from rish_backoffice.audit where actor_account_id=any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_backoffice.sessions where account_id=any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_backoffice.staff_accounts where account_id=any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_auth.accounts where id=any(${credentials.staffIds}::uuid[])`;
    await db.end();
  }
});

test("live marketplace settings and schedule read-only", async ({ browser, baseURL }) => {
  test.skip(!live, "Requires a designated read-only staff session.");
  test.setTimeout(180_000);
  const { token, campaignId } = JSON.parse(await readFile(live!, "utf8")) as { token: string; campaignId?: string };
  const origin = baseURL!, context = await browser.newContext({ baseURL: origin });
  try {
    await auth(context, origin, "backoffice", token);
    const settings = await (await context.request.get("/backoffice/api/settings")).json();
    expect(settings.current.value.pricing.areas).toBeTruthy();
    const cart = await (await context.request.get("/api/cart")).json();
    expect(cart.deliverySettings.freeStandardFromPoisha).toBe(settings.current.value.pricing.freeStandardFromPoisha);
    expect(cart.deliverySettings.areas).toEqual(settings.current.value.pricing.areas);
    const campaigns = await (await context.request.get("/backoffice/api/campaigns")).json();
    const schedule = await (await context.request.get("/api/campaigns")).json();
    if (campaignId) {
      const fixture = campaigns.rows.find((row: { id: string }) => row.id === campaignId);
      expect(fixture?.fixture).toBe(true); expect(fixture?.published).toBe(true);
      expect(schedule.nextChangeAt).toBeLessThanOrEqual(new Date(fixture.startsAt).getTime());
      expect(schedule.campaigns.some((row: { id: string }) => row.id === campaignId)).toBe(false);
    }
    for (const active of schedule.campaigns) expect(campaigns.rows.some((c: { id: string; published: boolean }) => c.id === active.id && c.published)).toBe(true);
    const page = await context.newPage();
    for (const route of ["settings", "campaigns", "reports"]) { await page.goto(`/backoffice/${route}`); await expect(page.getByRole("heading", { name: c[route as "settings" | "campaigns" | "reports"], exact: true }).first()).toBeVisible(); await review(page, origin, `live-${route}`); }
    expect((await post(context, origin, "/backoffice/api/settings", { version: settings.current.id, reason: "Denied read-only smoke", returnWindowDays: 7 })).status()).toBe(403);
  } finally { await context.close(); }
});
