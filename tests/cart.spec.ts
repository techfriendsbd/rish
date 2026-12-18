import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { connectDatabase } from "../packages/db/src/client";
import { cartCopy, cartLabels } from "../packages/rish/src/cart/copy";
import { formatTaka } from "../packages/rish/src/i18n";
import type { CartView } from "../packages/rish/src/cart/service";
import { cartExamplePrices, cleanupCartFixture, createCartFixture } from "./cart-fixtures";

const useFixtures = process.env.RISH_CART_TEST === "1";
const liveFixture = process.env.RISH_CART_LIVE_FIXTURE;
const reviewDir = process.env.RISH_CART_REVIEW_DIR;

async function readCart(page: Page): Promise<CartView> {
  const response = await page.request.get("/api/cart");
  expect(response.status(), await response.text()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  return response.json();
}

async function matrix(page: Page, origin: string, name: string, exercise?: (locale: "en" | "bn") => Promise<void>) {
  if (!reviewDir) return;
  await mkdir(reviewDir, { recursive: true });
  const url = page.url();
  for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
    await page.reload();
    await expect(page).toHaveURL(url);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await exercise?.(locale);
    expect(await page.evaluate(async () => {
      await document.fonts.ready;
      return document.documentElement.scrollWidth <= innerWidth && document.fonts.check('16px "Noto Sans Bengali"', "কার্ট");
    })).toBe(true);
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations).toEqual([]);
    await page.screenshot({ path: join(reviewDir, `${name}-${width}-${locale}-${theme}.png`), fullPage: true });
  }
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: origin }, { name: "rish_theme", value: "day", url: origin }]);
  await page.reload();
}

test("empty cart exposes a private scoped count and rejects cross-origin mutations", async ({ page }) => {
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Cart", exact: true })).toBeVisible();
  await expect(page.getByText(cartCopy.en.empty)).toBeVisible();
  const cart = await readCart(page);
  expect(cart).toMatchObject({ count: 0, groups: [], ready: false });
  const forbidden = await page.request.post("/api/cart", { headers: { Origin: "https://example.invalid" }, data: { action: "dismissMerge" } });
  expect(forbidden.status()).toBe(403);
});

test("three-shop guest cart updates, previews fresh quotes, and preserves localized state", async ({ page, browser, baseURL }) => {
  test.skip(!useFixtures && !liveFixture, "Requires isolated or designated cart fixtures.");
  test.setTimeout(240_000);
  page.setDefaultTimeout(12_000);
  const fixture = liveFixture ? JSON.parse(await readFile(liveFixture, "utf8")) as Awaited<ReturnType<typeof createCartFixture>> :
    await createCartFixture();
  const origin = baseURL!;
  const c = cartCopy.en;
  const post = (path: string, data: unknown) => page.request.post(path, { data, headers: { Origin: origin } });
  let guestId: string | undefined;
  try {
    await page.goto(`/catalog/${fixture.productId}`);
    await matrix(page, origin, "add");
    for (const offerId of fixture.offerIds) {
      await page.locator(`[data-offer-id="${offerId}"]`).click();
      await page.getByRole("button", { name: c.add, exact: true }).click();
      await expect(page.locator(".detail-purchase").getByRole("status")).toHaveText(c.added);
    }
    const guest = (await (await page.request.get("/api/guest/session")).json()).guest;
    guestId = guest.id;
    expect(new Date(guest.expiresAt).getTime() - Date.now()).toBeGreaterThan(29 * 86400_000);
    expect(new Date(guest.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(30 * 86400_000);
    await expect(page.getByRole("link", { name: "Cart 3 items" })).toBeVisible();
    await page.getByRole("link", { name: "Cart 3 items" }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await page.reload();
    const cart = await readCart(page);
    expect(cart.count).toBe(3);
    expect(cart.groups).toHaveLength(3);
    expect(cart.groups.map(group => group.items[0].unitPoisha).sort((a, b) => a - b)).toEqual([...cartExamplePrices].sort((a, b) => a - b));
    expect(cart.pricing.groups.map(group => group.standardFeePoisha).sort((a, b) => a! - b!)).toEqual([0, 6000, 6000]);
    expect(cart.pricing.totalPoisha).toBe(515_000);
    for (const [speed, payment, total] of [["express", "online", 525_000], ["standard", "cod", 517_000]] as const) {
      const response = await post("/api/cart/quote", { area: "dhaka", speed, payment, vouchers: [] });
      expect(response.status(), await response.text()).toBe(200);
      expect((await response.json()).pricing.totalPoisha).toBe(total);
      await page.getByLabel(c.speed, { exact: true }).selectOption(speed);
      await page.getByLabel(c.payment, { exact: true }).selectOption(payment);
      await page.getByRole("button", { name: c.quote }).click();
      await expect(page.locator(".cart-total dd")).toHaveText(formatTaka(total, "en"));
      expect((await readCart(page)).pricing.totalPoisha).toBe(total);
    }

    await matrix(page, origin, "groups", async locale => {
      const copy = cartCopy[locale];
      const group = page.locator(".cart-shop").first();
      await expect(page.locator(".cart-total dd")).toHaveText(formatTaka(517_000, locale));
      await group.getByLabel(copy.quantity, { exact: true }).fill(locale === "bn" ? "২" : "2");
      await group.getByRole("button", { name: new RegExp(copy.update) }).click();
      await expect(page.getByRole("link", { name: cartLabels(locale).cartCount(4) })).toBeVisible();
      await group.getByLabel(copy.quantity, { exact: true }).fill(locale === "bn" ? "১" : "1");
      await group.getByRole("button", { name: new RegExp(copy.update) }).click();
      await expect(page.getByRole("link", { name: cartLabels(locale).cartCount(3) })).toBeVisible();
    });

    await matrix(page, origin, "errors", async locale => {
      const copy = cartCopy[locale];
      const group = page.locator(".cart-shop").first();
      await group.getByLabel(copy.quantity, { exact: true }).fill(locale === "bn" ? "৭" : "7");
      await group.getByRole("button", { name: new RegExp(copy.update) }).click();
      await expect(page.getByRole("alert").filter({ hasText: copy.errors.stock })).toBeVisible();
      await page.getByLabel(copy.voucher, { exact: true }).fill("MISSING-CODE");
      await page.getByRole("button", { name: copy.apply, exact: true }).click();
      await expect(page.getByRole("alert").filter({ hasText: copy.errors.unknownVoucher })).toBeVisible();
    });

    if (process.env.RISH_CART_VOUCHER_TEST === "1") {
      await page.getByLabel(c.voucher, { exact: true }).fill("cart-test");
      await page.getByRole("button", { name: c.apply, exact: true }).click();
      await expect(page.locator(".cart-total dd")).toHaveText(formatTaka(516_899, "en"));
      const response = await post("/api/cart/quote", { area: "dhaka", speed: "standard", payment: "cod", vouchers: ["CART-TEST"] });
      expect((await response.json()).pricing.totalPoisha).toBe(516_899);
      await page.getByRole("button", { name: "Remove · CART-TEST", exact: true }).click();
      await expect(page.locator(".cart-total dd")).toHaveText(formatTaka(517_000, "en"));
    }

    const privateContext = await browser.newContext({ baseURL: origin });
    try { expect((await (await privateContext.request.get("/api/cart")).json()).count).toBe(0); }
    finally { await privateContext.close(); }
    const originalUrl = page.url();
    await page.getByRole("button", { name: "বাংলা" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "bn");
    await page.locator(".preference-button").last().click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await page.reload();
    await expect(page).toHaveURL(originalUrl);
    await expect(page.locator("html")).toHaveAttribute("lang", "bn");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    expect((await readCart(page)).count).toBe(3);
    if (liveFixture) {
      // Remove designated lines through the deployed API. Guest rows expire at the same time as their cookie.
      for (const offerId of fixture.offerIds) expect((await post("/api/cart", { action: "remove", offerId })).status()).toBe(200);
      expect((await readCart(page)).count).toBe(0);
    }
  } finally {
    if (!guestId) {
      const response = await page.request.get("/api/guest/session").catch(() => null);
      if (response?.ok()) guestId = (await response.json()).guest?.id;
    }
    if (!liveFixture) await cleanupCartFixture(fixture, guestId ? [guestId] : []);
    else if (guestId && process.env.RISH_CART_LIVE_GUEST) await writeFile(process.env.RISH_CART_LIVE_GUEST, guestId + "\n", { mode: 0o600 });
  }
});

test("verified sign-in merges guest items once and exposes price, stock, and availability changes", async ({ page, baseURL }) => {
  test.skip(!useFixtures || process.env.RISH_IDENTITY_DEV_TEST !== "1", "Requires isolated database and development email codes.");
  test.setTimeout(120_000);
  page.setDefaultTimeout(12_000);
  const fixture = await createCartFixture();
  const db = connectDatabase(1);
  const email = fixture.tag + "@example.invalid";
  const [offerId, extra, unavailable] = fixture.offerIds;
  const guestIds: string[] = [];
  async function signIn() {
    await page.goto("/sign-in");
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Send a code" }).click();
    const code = page.getByTestId("development-code");
    await expect(code).toBeVisible();
    await page.getByLabel("Verification code").fill((await code.textContent())!.trim());
    await page.getByRole("button", { name: "Verify code" }).click();
    await expect(page.getByRole("heading", { name: "Your Rish account" })).toBeVisible();
  }
  async function change(data: unknown) {
    return page.request.post("/api/cart", { data, headers: { Origin: baseURL! } });
  }
  try {
    await signIn();
    expect((await change({ action: "add", offerId, quantity: 2 })).ok()).toBe(true);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByLabel("Email address")).toBeVisible();
    for (const [id, quantity] of [[offerId, 5], [extra, 1], [unavailable, 1]] as const) {
      const response = await change({ action: "add", offerId: id, quantity });
      expect(response.status(), await response.text()).toBe(200);
    }
    const guest = (await (await page.request.get("/api/guest/session")).json()).guest;
    guestIds.push(guest.id);
    const token = (await page.context().cookies()).find(cookie => cookie.name.endsWith("rish_guest_session"))!;
    await db`update rish_catalog.inventory set quantity = 3 where offer_id = ${offerId}`;
    await db`update rish_catalog.offers set price_poisha = price_poisha + 100 where id = ${offerId}`;
    await db`update rish_catalog.offers set status = 'unpublished' where id = ${unavailable}`;
    await db`update rish_auth.email_challenges set created_at = now() - interval '61 seconds' where email = ${email}`;
    await signIn();
    await page.getByRole("link", { name: cartCopy.en.reviewMerge }).click();
    await expect(page.getByRole("heading", { name: cartCopy.en.merge })).toBeVisible();
    await expect(page.locator(".cart-merge")).toContainText("1 added");
    await expect(page.locator(".cart-merge")).toContainText("Unavailable at sign-in");
    const merged = await readCart(page);
    expect(merged.count).toBe(4);
    expect(merged.ready).toBe(false);
    expect(merged.mergeNotice).toMatchObject([
      { offerId, added: 1, capped: true, available: 3 }, { offerId: extra, added: 1 }, { offerId: unavailable, unavailable: true }
    ]);
    await expect(page.getByText(cartLabels("en").priceChange(249_000, 249_100))).toBeVisible();
    expect((await change({ action: "acceptPrice", offerId, pricePoisha: 249_000 })).status()).toBe(409);
    await page.getByRole("button", { name: cartCopy.en.accept }).click();
    await expect.poll(async () => (await readCart(page)).ready).toBe(true);

    await db`update rish_catalog.inventory set quantity = 1 where offer_id = ${offerId}`;
    await db`update rish_catalog.offers set status = 'unpublished' where id = ${extra}`;
    await page.reload();
    const changed = await readCart(page);
    expect(changed.groups.flatMap(group => group.items)).toMatchObject([
      { offerId, quantity: 3, stock: 1, billableQuantity: 1 }, { offerId: extra, unavailable: true, billableQuantity: 0 }
    ]);
    expect(changed.ready).toBe(false);
    await expect(page.getByText(/Only 1 left in stock/)).toBeVisible();
    await expect(page.getByText(new RegExp(cartCopy.en.unavailable))).toBeVisible();

    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await page.context().addCookies([token]);
    expect((await readCart(page)).count).toBe(0);
    expect((await change({ action: "add", offerId, quantity: 1 })).status()).toBe(503);
  } finally {
    await db.end();
    await cleanupCartFixture(fixture, guestIds);
  }
});
