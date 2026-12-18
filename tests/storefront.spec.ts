import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { storefrontCopy } from "../packages/rish/src/storefront/copy";
import { cleanupStorefrontFixture, createStorefrontFixture, shortenFlash } from "./storefront-fixtures";

const useFixtures = process.env.RISH_STOREFRONT_TEST === "1";
const reviewDir = process.env.RISH_STOREFRONT_REVIEW_DIR;
const modes = [["en", "day"], ["en", "night"], ["bn", "day"], ["bn", "night"]] as const;

async function review(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(scan.violations).toEqual([]);
  if (reviewDir) {
    await mkdir(reviewDir, { recursive: true });
    await page.screenshot({ path: join(reviewDir, `${name}.png`), fullPage: true });
  }
}

for (const width of [360, 1440]) {
  test(`storefront home and shareable empty search at ${width}px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 860 });
    const url = "/search?q=rish-verification-no-match-71db&verified=1&cod=1&sort=newest";
    for (const [locale, theme] of modes) {
      const c = storefrontCopy[locale];
      await context.addCookies([
        { name: "rish_locale", value: locale, url: baseURL! },
        { name: "rish_theme", value: theme, url: baseURL! }
      ]);
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("combobox", { name: c.searchLabel })).toBeVisible();
      await expect(page.getByRole("navigation", { name: c.navigation }).getByRole("link", { name: c.categories })).toBeVisible();
      await review(page, `${width}-${locale}-${theme}-home`);
      await page.goto(url);
      const verified = page.getByRole("link", { name: c.remove(c.verified) });
      const cod = page.getByRole("link", { name: c.remove(c.cod) });
      await expect(page.getByRole("heading", { name: c.noMatches })).toBeVisible();
      await expect(verified).toBeVisible();
      await expect(cod).toBeVisible();
      const pathname = page.url();
      await page.reload();
      await expect(page).toHaveURL(pathname);
      await expect(verified).toBeVisible();
      await expect(cod).toBeVisible();
      await review(page, `${width}-${locale}-${theme}-empty`);
      if (width === 360) {
        const filters = page.getByRole("button", { name: new RegExp(c.filters) });
        await filters.focus();
        await expect(filters).toHaveCSS("outline-style", "solid");
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog", { name: c.filters });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole("checkbox", { name: c.verified })).toBeChecked();
        await expect(dialog.getByRole("button", { name: c.apply })).toBeInViewport();
        await review(page, `${width}-${locale}-${theme}-filters`);
        await page.keyboard.press("Escape");
        await expect(filters).toBeFocused();
      } else {
        await expect(page.getByRole("complementary", { name: c.filters }).getByRole("checkbox", { name: c.verified })).toBeChecked();
      }
      await verified.click();
      await expect(verified).toHaveCount(0);
      await expect(cod).toBeVisible();
      expect(new URL(page.url()).searchParams.get("sort")).toBe("newest");
      expect(new URL(page.url()).searchParams.get("q")).toBe("rish-verification-no-match-71db");
    }
  });
}

test("approved offer search, delivery filters, suggestions, recommendations and scheduled campaigns", async ({ page, context, browser, baseURL }) => {
  test.skip(!useFixtures, "Requires an isolated catalog and campaign fixture.");
  test.setTimeout(150_000);
  const fixture = await createStorefrontFixture();
  const origin = baseURL!;
  try {
    const search = page.getByRole("combobox", { name: "Search products" });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Compare phones from local vendors" })).toBeVisible();
    await search.fill("Smartphnoe");
    await expect(page.getByRole("option", { name: fixture.title })).toBeVisible();
    await search.press("ArrowDown");
    await expect(search).toHaveAttribute("aria-activedescendant", /option/);
    await search.press("Enter");
    await expect(page).toHaveURL(`${origin}/catalog/${fixture.productId}`);
    await expect.poll(async () => (await context.cookies()).some(cookie => cookie.name === "rish_recent_products")).toBe(true);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Recently viewed" })).toBeVisible();

    const collection = `/catalog?category=${fixture.slug}&sort=price-asc`;
    await page.goto(collection);
    await expect(page.getByRole("status").filter({ hasText: "16 products" })).toBeVisible();
    await expect(page.locator(".store-product:visible")).toHaveCount(12);
    await page.getByRole("link", { name: "Page 2" }).click();
    await expect(page.locator(".store-product:visible")).toHaveCount(4);
    const other = await browser.newPage({ viewport: { width: 360, height: 800 } });
    try {
      await other.goto(origin + collection);
      await expect(other.locator(".store-product:visible")).toHaveCount(12);
      await other.getByRole("link", { name: "Load more products" }).click();
      await expect(other.locator(".store-product:visible")).toHaveCount(16);
      await other.reload();
      await expect(other.locator(".store-product:visible")).toHaveCount(16);
      expect(await other.locator(".store-product:visible .store-product-name").evaluateAll(nodes => nodes.slice(12).map(node => node.textContent)))
        .toEqual(await page.locator(".store-product:visible .store-product-name").allTextContents());
    } finally { await other.close(); }

    const filtered = `/search?q=${encodeURIComponent("Photon মোবাইল")}&category=${fixture.slug}&brand=${fixture.brand}&min=2000&max=2500&rating=4&verified=1&official=1&shipFrom=${fixture.origin}&delivery=free&cod=1&area=dhaka&sort=rating`;
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 860 });
      for (const [locale, theme] of modes) {
        await context.addCookies([
          { name: "rish_locale", value: locale, url: origin },
          { name: "rish_theme", value: theme, url: origin }
        ]);
        const c = storefrontCopy[locale];
        await page.goto(filtered);
        const card = page.locator(".store-product:visible");
        await expect(card).toHaveCount(1);
        await expect(card.getByRole("link", { name: fixture.title })).toBeVisible();
        await expect(card.getByText(c.free, { exact: true })).toBeVisible();
        await expect(card.getByText(c.verifiedOfficial, { exact: true })).toBeVisible();
        await expect(card.locator(".store-product-alternate")).toContainText(locale === "en" ? "2,590" : "২,৫৯০");
        const expected = await card.innerText();
        await page.reload();
        await expect(card).toHaveText(expected, { useInnerText: true });
        await review(page, `${width}-${locale}-${theme}-results`);
        const filters = width === 360 ? page.getByRole("dialog") : page.getByRole("complementary", { name: c.filters });
        if (width === 360) await page.getByRole("button", { name: new RegExp(c.filters) }).click();
        await review(page, `${width}-${locale}-${theme}-selected-filters`);
        await expect(filters.getByRole("checkbox", { name: c.cod })).toBeChecked();
        if (width === 360) await page.keyboard.press("Escape");
        const verified = page.getByRole("link", { name: c.remove(c.verified) });
        await verified.click();
        await expect(verified).toHaveCount(0);
        await expect(card).toHaveCount(1);
        expect(new URL(page.url()).searchParams.has("verified")).toBe(false);
        expect(new URL(page.url()).searchParams.get("cod")).toBe("1");
        await page.goto("/");
        await review(page, `${width}-${locale}-${theme}-populated-home`);
      }
    }

    await context.addCookies([{ name: "rish_locale", value: "en", url: origin }]);
    await page.goto(`/search?q=${fixture.tag}&delivery=express&area=chattogram`);
    await expect(page.getByRole("heading", { name: "No matching products" })).toBeVisible();
    await shortenFlash(fixture, 8);
    await page.goto("/deals");
    await expect(page.getByRole("heading", { name: /Flash deals.*Phone offers/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Flash deals.*Phone offers/ })).toHaveCount(0, { timeout: 12_000 });
    await page.reload();
    await expect(page.getByRole("heading", { name: /Flash deals.*Phone offers/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Compare phones from local vendors" })).toBeVisible();
    const schedule = await (await page.request.get("/api/campaigns")).json();
    expect(schedule.campaigns.map((campaign: { id: string }) => campaign.id)).toContain(fixture.campaignId);
    expect(schedule.campaigns.map((campaign: { id: string }) => campaign.id)).not.toContain(fixture.flashId);
  } finally {
    await cleanupStorefrontFixture(fixture);
  }
});
