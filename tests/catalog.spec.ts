import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page, type APIResponse, type BrowserContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createCatalogFixture, cleanupCatalogFixture, type CatalogFixture } from "./catalog-fixtures";
import { catalogCopy } from "../packages/rish/src/catalog/copy";
import { catalogs } from "../packages/rish/src/i18n";
import type { SpecTemplate } from "../packages/db/src/catalog-schema";
import { connectDatabase } from "../packages/db/src/client";

const reviewDir = process.env.RISH_CATALOG_REVIEW_DIR;
const liveFixtureFile = process.env.RISH_CATALOG_LIVE_FIXTURE;
const useFixtures = process.env.RISH_CATALOG_TEST === "1" || Boolean(liveFixtureFile);
const c = catalogCopy.en;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ZkAAAAASUVORK5CYII=", "base64");
const template: SpecTemplate = { fields: [
  { key: "power", label: { en: "Power", bn: "ক্ষমতা" }, group: { en: "Electrical", bn: "বৈদ্যুতিক" },
    type: "number", unit: "W", required: true, keySpec: true, help: { en: "Rated input power", bn: "নির্ধারিত ইনপুট ক্ষমতা" }, synonyms: ["watt", "ওয়াট"], options: [] },
  { key: "color", label: { en: "Colour", bn: "রং" }, group: { en: "Details", bn: "বিবরণ" },
    type: "choice", unit: "", required: true, keySpec: false, help: { en: "", bn: "" }, synonyms: [], options: ["Black", "White"] },
  { key: "warranty", label: { en: "Warranty", bn: "ওয়ারেন্টি" }, group: { en: "Details", bn: "বিবরণ" },
    type: "boolean", unit: "", required: false, keySpec: true, help: { en: "", bn: "" }, synonyms: [], options: [] }
], rules: [{ field: "power", context: "power", value: 40, label: { en: "Compatible power", bn: "সামঞ্জস্যপূর্ণ ক্ষমতা" } }], synonyms: ["lamp", "বাতি"] };

async function matrix(page: Page, name: string, origin: string, exercise?: (locale: "en" | "bn") => Promise<void>) {
  if (!reviewDir) return;
  const route = page.url();
  await mkdir(reviewDir, { recursive: true });
  for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
    await page.reload();
    await expect(page).toHaveURL(route);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await exercise?.(locale);
    const dimensions = await page.evaluate(async () => {
      await document.fonts.ready;
      return { scroll: document.documentElement.scrollWidth, width: innerWidth, bangla: document.fonts.check('16px "Noto Sans Bengali"', "বাংলা") };
    });
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width);
    expect(dimensions.bangla).toBe(true);
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations).toEqual([]);
    await page.screenshot({ path: join(reviewDir, name + "-" + width + "-" + locale + "-" + theme + ".png"), fullPage: true });
  }
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: origin }, { name: "rish_theme", value: "day", url: origin }]);
  await page.reload();
}

async function successful(response: APIResponse, status = 200) {
  expect(response.status(), await response.text()).toBe(status);
  return response.json();
}

test("anonymous catalog reads are public and restricted mutations require authority", async ({ request, baseURL }) => {
  expect((await request.get("/api/catalog")).status()).toBe(200);
  expect((await request.get("/api/catalog/" + "00000000-0000-4000-8000-000000000001")).status()).toBe(404);
  expect((await request.get("/backoffice/api/catalog")).status()).toBe(401);
  expect((await request.post("/backoffice/api/catalog", { headers: { Origin: baseURL! }, data: {} })).status()).toBe(401);
  expect((await request.get("/vendor/api/shops/00000000-0000-4000-8000-000000000001/offers")).status()).toBe(401);
});

test("catalog definitions, shop offers, media, reports, review and suspension", async ({ browser, baseURL, request }) => {
  test.skip(!useFixtures, "Isolated or designated catalog fixtures only.");
  test.setTimeout(300_000);
  const fixture: CatalogFixture = liveFixtureFile ? JSON.parse(await readFile(liveFixtureFile, "utf8")) : await createCatalogFixture();
  const origin = baseURL!;
  const headers = { Origin: origin };
  const contextList: BrowserContext[] = [];
  const tag = fixture.tag;
  async function context(scope: string, token: string) {
    const ctx = await browser.newContext({ baseURL: origin });
    contextList.push(ctx);
    ctx.setDefaultTimeout(10_000);
    // Development and production use different cookie names.
    await ctx.addCookies([scope, "__Host-" + scope].map(name => ({ name, value: token, domain: new URL(origin).hostname, path: "/", httpOnly: true, secure: name.startsWith("__Host-") })));
    return ctx;
  }
  try {
    const [first, second, applicant] = await Promise.all(fixture.vendors.map(row => context("rish_vendor_session", row.token)));
    const [moderator, reader, denied] = await Promise.all(fixture.staff.map(row => context("rish_backoffice_session", row.token)));
    const adminPage = await moderator.newPage();
    const vendorPage = await first.newPage();
    const shop = fixture.vendors[0].shopId, shop2 = fixture.vendors[1].shopId;
    const vendorApi = "/vendor/api/shops/" + shop + "/offers";
    const vendorApi2 = "/vendor/api/shops/" + shop2 + "/offers";
    const staffApi = "/backoffice/api/catalog";
    const staffWrite = (data: unknown) => moderator.request.post(staffApi, { headers, data });
    const write = (ctx: BrowserContext, url: string, data: unknown) => ctx.request.post(url, { headers, data });

    expect((await denied.request.get(staffApi)).status()).toBe(403);
    expect((await reader.request.get(staffApi)).status()).toBe(200);
    expect((await write(reader, staffApi, { action: "brand", name: "Denied", slug: tag })).status()).toBe(403);
    expect((await moderator.request.post(staffApi, { data: { action: "brand", name: "Denied", slug: tag } })).status()).toBe(403);
    const categoryInput = { action: "category", parentId: null, slug: tag, name: { en: "Synthetic lighting " + tag, bn: "পরীক্ষামূলক আলো " + tag }, template };
    expect((await staffWrite({ ...categoryInput, template: { ...template, fields: [template.fields[0], template.fields[0]] } })).status()).toBe(400);
    const category = await successful(await staffWrite(categoryInput));
    const child = await successful(await staffWrite({ ...categoryInput, slug: tag + "-child", parentId: category.id, name: { en: "Fixture child", bn: "পরীক্ষামূলক উপবিভাগ" } }));
    expect((await staffWrite({ ...categoryInput, id: category.id, revision: category.revision, parentId: child.id })).status()).toBe(400);
    const brand = await successful(await staffWrite({ action: "brand", name: "Synthetic " + tag, slug: tag }));

    await adminPage.goto("/backoffice/catalog?view=templates");
    await matrix(adminPage, "templates", origin, async locale => {
      await adminPage.getByRole("button", { name: catalogCopy[locale].newCategory, exact: true }).click();
      await adminPage.getByRole("button", { name: catalogCopy[locale].addField }).click();
      await adminPage.getByLabel(catalogCopy[locale].fieldKey).fill("power");
      await adminPage.getByRole("button", { name: catalogCopy[locale].addRule }).click();
    });

    await vendorPage.goto("/vendor/shop/" + shop + "/listings");
    await matrix(vendorPage, "new-offer", origin, async locale => {
      const copy = catalogCopy[locale];
      await vendorPage.getByRole("button", { name: copy.newOffer }).click();
      await vendorPage.getByLabel(copy.category, { exact: true }).selectOption(category.id);
    });
    const values = { sku: "FIXTURE-1", pricePoisha: 120000, quantity: 5, vendorSpecs: { power: 45, color: "Black", warranty: false } };
    const create = { action: "create", categoryId: category.id, brandId: brand.id, productName: tag, variantName: "Standard", ...values };
    expect((await write(first, vendorApi2, create)).status()).toBe(403);
    expect((await write(applicant, vendorApi, create)).status()).toBe(403);
    expect((await write(first, vendorApi, { ...create, vendorSpecs: { power: "45", color: "Green" } })).status()).toBe(400);
    expect((await write(first, vendorApi, { ...create, vendorSpecs: { color: "Black", unexpected: 1 } })).status()).toBe(400);
    expect((await write(first, vendorApi, { ...create, pricePoisha: 1.5 })).status()).toBe(400);
    // Exercise listing creation from the actual form.
    await vendorPage.getByRole("button", { name: c.newOffer }).click();
    await vendorPage.getByLabel(c.category, { exact: true }).selectOption(category.id);
    await vendorPage.getByLabel(c.brand, { exact: true }).selectOption(brand.id);
    await vendorPage.getByLabel(c.product, { exact: true }).fill(tag);
    await vendorPage.getByLabel(c.variant, { exact: true }).fill("Standard");
    await vendorPage.getByLabel(c.sku, { exact: true }).fill(values.sku);
    await vendorPage.getByLabel(c.price, { exact: true }).fill("1200");
    await vendorPage.getByLabel(c.stock, { exact: true }).fill("5");
    await vendorPage.getByLabel("Power (W)").fill("45");
    await vendorPage.getByLabel("Colour").selectOption("Black");
    await vendorPage.getByLabel("Warranty").selectOption("false");
    await vendorPage.getByRole("button", { name: catalogs.en.switchTheme.night }).click();
    await expect(vendorPage.locator("html")).toHaveAttribute("data-theme", "night");
    await expect(vendorPage.getByLabel(c.sku, { exact: true })).toHaveValue(values.sku);
    await vendorPage.getByRole("button", { name: "বাংলা", exact: true }).click();
    await expect(vendorPage.getByLabel(catalogCopy.bn.sku, { exact: true })).toHaveValue(values.sku);
    await expect(vendorPage.getByLabel("ক্ষমতা (W)", { exact: true })).toHaveValue("45");
    await vendorPage.getByRole("button", { name: "EN", exact: true }).click();
    await expect(vendorPage.getByLabel(c.sku, { exact: true })).toHaveValue(values.sku);
    if (!liveFixtureFile) {
      let finish = () => {};
      const responseReady = new Promise<void>(resolve => { finish = resolve; });
      await vendorPage.route(new URL(vendorApi, origin).href, async route => {
        await responseReady;
        await route.fulfill({ status: 503, json: { error: "unavailable" } });
      }, { times: 1 });
      try {
        await vendorPage.getByRole("button", { name: c.submit, exact: true }).click();
        await expect(vendorPage.getByRole("status").filter({ hasText: c.saving })).toBeVisible();
        await expect(vendorPage.getByRole("button", { name: c.submit, exact: true })).toBeDisabled();
      } finally { finish(); }
      await expect(vendorPage.getByRole("status").filter({ hasText: c.unavailable })).toBeVisible();
      await expect(vendorPage.getByLabel(c.sku, { exact: true })).toHaveValue(values.sku);
    }
    await vendorPage.getByRole("button", { name: c.submit, exact: true }).click();
    await expect(vendorPage.getByRole("heading", { name: tag + " · Standard" })).toBeVisible();
    let record = (await successful(await first.request.get(vendorApi))).own[0];
    let offer = record.offer;
    const productId = record.product.id, variantId = offer.variantId;
    const detailApi = "/api/catalog/" + productId;
    expect((await request.get(detailApi)).status()).toBe(404);
    expect((await write(second, vendorApi2, { action: "edit", offerId: offer.id, revision: offer.revision, ...values })).status()).toBe(404);
    expect((await write(second, vendorApi2, { action: "attach", variantId, ...values })).status()).toBe(404);

    const photoPath = vendorApi + "/" + offer.id + "/photos?name=fixture.png";
    expect((await first.request.post(photoPath, { headers: { ...headers, "Content-Type": "image/png" }, data: Buffer.from("bad") })).status()).toBe(422);
    expect((await first.request.post(photoPath, { headers: { ...headers, "Content-Type": "image/png" }, data: png })).status()).toBe(201);
    const vendorState = await successful(await first.request.get(vendorApi));
    const photo = vendorState.photos[0];
    const publicPhoto = "/api/catalog/photos/" + photo.id;
    expect((await request.get(publicPhoto)).status()).toBe(404);
    expect((await request.get(publicPhoto + "?w=320")).status()).toBe(404);
    expect((await second.request.get("/vendor/api/shops/" + shop2 + "/photos/" + photo.id)).status()).toBe(404);
    expect((await reader.request.get("/backoffice/api/catalog/photos/" + photo.id)).status()).toBe(200);

    const moderate = (status: string, target = offer) => staffWrite({ action: "moderate", offerId: target.id, revision: target.revision, status, reason: "Fixture decision" });
    expect((await moderate("approved")).status()).toBe(409);
    offer = vendorState.own[0].offer;
    await adminPage.goto("/backoffice/catalog");
    await matrix(adminPage, "moderation", origin, async locale => {
      const copy = catalogCopy[locale];
      await adminPage.getByLabel(copy.search, { exact: true }).fill(tag);
      const listing = adminPage.getByRole("listitem").filter({ has: adminPage.getByRole("heading", { name: tag + " · Standard", exact: true }) });
      await listing.getByText(copy.specs, { exact: true }).click();
      await listing.getByText(copy.verifyValues, { exact: true }).click();
    });
    const listing = adminPage.getByRole("listitem").filter({ has: adminPage.getByRole("heading", { name: tag + " · Standard", exact: true }) });
    await listing.getByLabel(c.status, { exact: true }).selectOption("approved");
    await listing.getByLabel(c.reason, { exact: true }).fill("Fixture decision");
    await listing.getByRole("button", { name: c.approve, exact: true }).click();
    await expect(listing).toHaveCount(0);
    expect((await request.get(publicPhoto)).status()).toBe(200);
    await matrix(vendorPage, "edit-offer", origin, async locale => {
      await vendorPage.getByRole("button", { name: catalogCopy[locale].editOffer, exact: true }).click();
      await expect(vendorPage.getByLabel(catalogCopy[locale].sku)).toHaveValue(values.sku);
    });
    const secondOffer = await successful(await write(second, vendorApi2, { action: "attach", variantId, ...values, pricePoisha: 110000, quantity: 9, sku: "FIXTURE-2" }));
    expect((await write(second, vendorApi2, { action: "attach", variantId, ...values, sku: "DUPLICATE" })).status()).toBe(409);
    await successful(await moderate("approved", secondOffer));
    const visible = await successful(await request.get(detailApi));
    expect(visible.map((row: { offer: { pricePoisha: number; quantity: number } }) => [row.offer.pricePoisha, row.offer.quantity])).toEqual([[110000, 9], [120000, 5]]);
    await successful(await staffWrite({ action: "verify", variantId, values: { power: 40 }, source: "Synthetic manufacturer datasheet" }));
    const verified = await successful(await request.get(detailApi));
    expect(verified[0].variant.brandSpecs.power).toBe(40);
    expect(verified[0].offer.vendorSpecs.power).toBe(45);
    expect((await staffWrite({ ...categoryInput, id: category.id, revision: category.revision, template: { ...template, fields: template.fields.slice(1), rules: [] } })).status()).toBe(409);
    const compatible = { ...template, fields: [...template.fields, { ...template.fields[2], key: "portable", keySpec: false }] };
    await successful(await staffWrite({ ...categoryInput, id: category.id, revision: category.revision, template: compatible }));

    // Reports preserve the reported value and provenance and enter the staff queue.
    const shopperContext = await browser.newContext({ baseURL: origin });
    contextList.push(shopperContext);
    shopperContext.setDefaultTimeout(10_000);
    const shopper = await shopperContext.newPage();
    await shopper.goto("/catalog");
    await matrix(shopper, "catalog", origin);
    await shopper.getByRole("link", { name: tag, exact: true }).click();
    await expect(shopper).toHaveURL(origin + "/catalog/" + productId);
    await shopper.locator(`[data-offer-id="${secondOffer.id}"]`).click();
    const publicOffer = shopper.locator(".detail-specs");
    await matrix(shopper, "public-detail", origin, async locale => {
      await publicOffer.locator("summary").filter({ hasText: catalogCopy[locale].report }).click();
    });
    const issue = "Fixture incorrect specification";
    await publicOffer.locator("summary").filter({ hasText: c.report }).click();
    await publicOffer.getByLabel(c.field, { exact: true }).selectOption("brand:power");
    await publicOffer.getByLabel(c.reportIssue, { exact: true }).fill(issue);
    await publicOffer.getByRole("button", { name: c.report, exact: true }).click();
    await expect(publicOffer.locator(".detail-report").getByRole("status")).toHaveText(c.reportSent);
    expect((await write(shopper.context(), "/api/catalog/reports", { offerId: secondOffer.id, field: "power", source: "brand", reason: "Duplicate" })).status()).toBe(409);
    expect((await write(shopper.context(), "/api/catalog/reports", { offerId: secondOffer.id, field: "missing", source: "vendor", reason: "Invalid" })).status()).toBe(400);
    const queue = await successful(await moderator.request.get(staffApi));
    const report = queue.reports.find((row: { offerId: string; reason: string }) => row.offerId === secondOffer.id && row.reason === issue);
    expect(report.reportedValue).toBe(40);
    await successful(await staffWrite({ action: "report", reportId: report.id, status: "resolved", reason: "Fixture checked" }));
    expect((await staffWrite({ action: "report", reportId: report.id, status: "dismissed", reason: "Stale" })).status()).toBe(409);

    record = (await successful(await first.request.get(vendorApi))).own[0];
    offer = await successful(await write(first, vendorApi, { action: "edit", offerId: record.offer.id, revision: record.offer.revision, ...values, pricePoisha: 125000, quantity: 0 }));
    expect(offer.status).toBe("approved");
    expect((await successful(await request.get(detailApi))).find((row: { offer: { id: string } }) => row.offer.id === offer.id).offer.available).toBe(false);
    offer = await successful(await write(first, vendorApi, { action: "edit", offerId: offer.id, revision: offer.revision, ...values, vendorSpecs: { ...values.vendorSpecs, power: 55 } }));
    expect(offer.status).toBe("pending");
    expect((await successful(await request.get(detailApi))).length).toBe(1);
    await successful(await moderate("declined"));
    record = (await successful(await first.request.get(vendorApi))).own[0];
    expect(record.offer.reason).toBe("Fixture decision");
    offer = await successful(await write(first, vendorApi, { action: "edit", offerId: record.offer.id, revision: record.offer.revision, ...values }));
    offer = await successful(await moderate("approved"));
    offer = await successful(await moderate("unpublished"));
    expect((await request.get(publicPhoto)).status()).toBe(404);
    expect((await request.get(publicPhoto + "?w=320")).status()).toBe(404);
    offer = await successful(await moderate("approved"));

    await adminPage.goto("/backoffice/catalog?view=shops");
    await matrix(adminPage, "shop-suspension", origin, async locale => {
      const item = adminPage.getByRole("listitem").filter({ hasText: "Rish synthetic shop 1 " + tag });
      await item.getByText(new RegExp(catalogCopy[locale].affected)).click();
    });
    await successful(await staffWrite({ action: "suspend", shopId: shop, suspended: true, reason: "Fixture suspension" }));
    expect((await request.get(publicPhoto)).status()).toBe(404);
    expect((await request.get(publicPhoto + "?w=320")).status()).toBe(404);
    expect((await successful(await request.get(detailApi))).length).toBe(1);
    expect((await first.request.get(vendorApi)).status()).toBe(403);
    expect((await write(first, vendorApi, create)).status()).toBe(403);
    expect((await first.request.get("/vendor/api/shops/" + shop)).status()).toBe(403);
    await vendorPage.goto("/vendor");
    await expect(vendorPage.getByText(c.suspendedAccess)).toBeVisible();
    await successful(await staffWrite({ action: "suspend", shopId: shop, suspended: false, reason: "Fixture reinstatement" }));
    expect((await successful(await request.get(detailApi))).length).toBe(2);
    expect((await first.request.get(vendorApi)).status()).toBe(200);

    if (!liveFixtureFile) {
      const db = connectDatabase();
      try {
        const [audit] = await db`select count(*)::int as total from rish_backoffice.audit where actor_account_id = ${fixture.staff[0].accountId} and action like 'catalog.%'`;
        expect(audit.total).toBeGreaterThanOrEqual(12);
      } finally { await db.end(); }
    }
  } finally {
    await Promise.allSettled(contextList.map(ctx => ctx.close()));
    if (!liveFixtureFile) await cleanupCatalogFixture(fixture);
  }
});
