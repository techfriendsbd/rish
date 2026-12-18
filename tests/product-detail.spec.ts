import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { catalogCopy } from "../packages/rish/src/catalog/copy";
import { cartCopy } from "../packages/rish/src/cart/copy";
import { detailCopy } from "../apps/storefront/app/components/detail-copy";
import { cleanupDetailFixture, createDetailFixture } from "./detail-fixtures";
import type { ProductDetailData } from "../packages/rish/src/storefront/detail";

const isolated = process.env.RISH_DETAIL_TEST === "1";
const live = process.env.RISH_DETAIL_LIVE_FIXTURE;
const review = process.env.RISH_DETAIL_REVIEW_DIR;

async function capture(page: Page, filename: string) {
  expect(await page.evaluate(async () => {
    await document.fonts.ready;
    return document.documentElement.scrollWidth <= innerWidth && document.fonts.check('16px "Noto Sans Bengali"', "কার্ট");
  })).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  if (review) {
    await mkdir(review, { recursive: true });
    await page.screenshot({ path: join(review, filename + ".png"), fullPage: true });
  }
}

test("ranked product selection, searchable specification provenance and isolated checkout intent", async ({ page, baseURL }) => {
  test.skip(!isolated && !live, "Requires isolated or designated product detail fixture.");
  test.setTimeout(240_000);
  page.setDefaultTimeout(12_000);
  const fixture = live ? JSON.parse(await readFile(live, "utf8")) as Awaited<ReturnType<typeof createDetailFixture>> : await createDetailFixture();
  const route = "/catalog/" + fixture.productId;
  try {
    const response = await page.request.get("/api/catalog/" + fixture.productId + "?detail=1");
    expect(response.ok()).toBe(true);
    const data: ProductDetailData = await response.json();
    expect(data.defaultOfferId).toBe(fixture.offerIds[1]);
    expect(data.ratingCount).toBe(3);
    await page.goto(route);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://rish.bd" + route);
    await expect(page.locator(`[data-offer-id="${fixture.offerIds[1]}"]`)).toHaveAttribute("aria-pressed", "true");
    for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
      const c = detailCopy[locale];
      await page.setViewportSize({ width, height: 900 });
      await page.context().addCookies([{ name: "rish_locale", value: locale, url: baseURL! }, { name: "rish_theme", value: theme, url: baseURL! }]);
      await page.goto(route);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await capture(page, `default-${width}-${locale}-${theme}`);
      const groups = page.locator(".detail-spec-group h3 button");
      await groups.nth(1).click();
      await expect(groups.nth(1)).toHaveAttribute("aria-expanded", "true");
      await groups.first().click();
      const search = page.getByRole("searchbox", { name: c.searchSpecs });
      await search.fill(locale === "bn" ? "ওয়াট" : "watt");
      await expect(groups).toHaveCount(1);
      await expect(groups.first()).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator(".detail-spec-row")).toContainText(locale === "bn" ? "৪০ W" : "40 W");
      await expect(page.locator(".detail-spec-row")).toContainText(catalogCopy[locale].brandVerified);
      await expect(page.locator(".detail-spec-row mark")).toBeVisible();
      await capture(page, `search-${width}-${locale}-${theme}`);
      await search.fill("zzzz-missing");
      await expect(page.getByText(c.noMatches)).toBeVisible();
      await page.getByRole("button", { name: c.clear }).click();
      await expect(groups.first()).toHaveAttribute("aria-expanded", "false");
      await expect(groups.nth(1)).toHaveAttribute("aria-expanded", "true");
      await page.getByRole("checkbox", { name: c.keyOnly }).check();
      await expect(page.locator(".detail-spec-row")).toHaveCount(2);
      await page.getByRole("checkbox", { name: c.keyOnly }).uncheck();
      await page.getByRole("button", { name: /Large/ }).click();
      await expect(page.getByRole("button", { name: cartCopy[locale].add, exact: true })).toBeDisabled();
      await expect(page.getByRole("button", { name: c.buyNow, exact: true })).toBeDisabled();
      await capture(page, `sold-${width}-${locale}-${theme}`);
      await page.getByRole("button", { name: "Standard", exact: true }).click();
      await page.locator(`[data-offer-id="${fixture.offerIds[0]}"]`).click();
      await page.reload();
      await expect(page.locator(`[data-offer-id="${fixture.offerIds[0]}"]`)).toHaveAttribute("aria-pressed", "true");
    }
    await page.context().addCookies([{ name: "rish_locale", value: "en", url: baseURL! }, { name: "rish_theme", value: "day", url: baseURL! }]);
    await page.reload();
    await expect(page.locator(".detail-thumbnails button")).toHaveCount(2);
    await page.getByRole("button", { name: "Product photo 2" }).click();
    await expect(page.getByRole("button", { name: "Product photo 2" })).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel(detailCopy.en.area, { exact: true }).selectOption("chattogram");
    await expect(page.locator(".detail-delivery-lines")).toContainText("3–5 business days");
    await page.getByLabel(detailCopy.en.area, { exact: true }).selectOption("dhaka");
    await expect(page.locator(".detail-delivery-lines")).toContainText("2–3 business days");
    await page.getByRole("button", { name: cartCopy.en.add, exact: true }).click();
    await expect(page.locator(".detail-purchase").getByRole("status")).toHaveText(cartCopy.en.added);
    const before = await (await page.request.get("/api/cart")).json();
    expect(before.count).toBe(1);
    expect(before.groups[0].items[0].offerId).toBe(fixture.offerIds[0]);
    await page.locator(`[data-offer-id="${fixture.offerIds[1]}"]`).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(`[data-offer-id="${fixture.offerIds[1]}"]`)).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("link", { name: detailCopy.en.buyNow }).click();
    await expect(page).toHaveURL(/\/checkout\?intent=buy-now/);
    await expect(page.locator(".detail-checkout-summary")).toContainText("Standard");
    expect(await (await page.request.get("/api/cart")).json()).toEqual(before);
    await page.getByRole("link", { name: detailCopy.en.back }).click();
    if (!live) {
      await page.locator(".detail-report summary").click();
      await page.getByLabel(catalogCopy.en.field, { exact: true }).selectOption("brand:power");
      await page.getByLabel(catalogCopy.en.reportIssue).fill("Fixture report");
      await page.getByRole("button", { name: catalogCopy.en.report, exact: true }).click();
      await expect(page.locator(".detail-report").getByRole("status")).toHaveText(catalogCopy.en.reportSent);
      expect((await page.request.post("/api/catalog/reports", { headers: { Origin: baseURL! },
        data: { offerId: fixture.offerIds[1], field: "power", source: "brand", reason: "Duplicate" } })).status()).toBe(409);
    }
  } finally { if (!live) await cleanupDetailFixture(fixture); }
});
