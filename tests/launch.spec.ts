import { gzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { connectDatabase } from "../packages/db/src/client";
import { createCartFixture } from "./cart-fixtures";
import { createDetailFixture, cleanupDetailFixture } from "./detail-fixtures";
import { cleanupCheckoutFixture, testAddress } from "./checkout-fixtures";
import { auth, post, seedAuth } from "./fulfillment-fixtures";
import { deletionCopy } from "../apps/storefront/app/sign-in/deletion-copy";

const isolated = process.env.RISH_LAUNCH_TEST === "1", reviewDir = process.env.RISH_LAUNCH_REVIEW_DIR;
const performanceRun = process.env.RISH_LAUNCH_PERF === "1";

async function review(page: Page, origin: string, name: string, prepare?: (locale: "en" | "bn") => Promise<void>) {
  if (!reviewDir) return;
  await mkdir(reviewDir, { recursive: true });
  for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
    await page.reload(); await expect(page.locator("html")).toHaveAttribute("lang", locale); await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await prepare?.(locale);
    expect(await page.evaluate(async () => { await document.fonts.ready; return document.documentElement.scrollWidth <= innerWidth && document.fonts.check('16px "Noto Sans Bengali"', "অ্যাকাউন্ট"); })).toBe(true);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
    await page.screenshot({ path: join(reviewDir, `${name}-${width}-${locale}-${theme}.png`), fullPage: true });
  }
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: origin }, { name: "rish_theme", value: "day", url: origin }]); await page.reload();
}

test("Storefront manifest, icons, robots, sitemap and protected account deletion", async ({ page, baseURL }) => {
  const manifest = await page.request.get("/manifest.webmanifest"); expect(manifest.ok()).toBe(true);
  const data = await manifest.json(); expect(data.display).toBe("standalone"); expect(data.start_url).toBe("/");
  for (const icon of data.icons) { const response = await page.request.get(icon.src); expect(response.ok()).toBe(true); expect(response.headers()["content-type"]).toContain("image/png");
    const bytes = await response.body(); const size = Number(icon.sizes.split("x")[0]); expect(bytes.readUInt32BE(16)).toBe(size); expect(bytes.readUInt32BE(20)).toBe(size); }
  const robots = await (await page.request.get("/robots.txt")).text(); expect(robots).toContain("Sitemap: https://rish.bd/sitemap.xml"); expect(robots).toContain("Disallow: /checkout");
  const sitemap = await page.request.get("/sitemap.xml"); expect(sitemap.ok()).toBe(true); expect(await sitemap.text()).toContain("https://rish.bd/catalog");
  expect((await post(page.context(), baseURL!, "/api/auth/account", { confirm: true })).status()).toBe(401);
  expect((await page.request.post("/api/auth/account", { data: { confirm: true }, headers: { Origin: "https://untrusted.invalid" } })).status()).toBe(403);
});

test("installable Storefront falls back offline without caching private pages", async ({ page, context, baseURL }) => {
  test.skip(!isolated, "Requires an isolated production release image and offline browser.");
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const cdp = await context.newCDPSession(page); const manifests = await cdp.send("Page.getAppManifest");
  expect(manifests.errors.filter(e => e.critical)).toEqual([]);
  const installability = await cdp.send("Page.getInstallabilityErrors");
  expect(installability.installabilityErrors).toEqual([]);
  await page.goto("/sign-in");
  const cached = await page.evaluate(async () => (await (await caches.open("rish-offline-v1")).keys()).map(request => new URL(request.url).pathname));
  expect(cached).toEqual(["/offline.html"]);
  await context.setOffline(true);
  try {
    await page.goto(baseURL! + "/cart"); await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
    if (reviewDir) {
      await mkdir(reviewDir, { recursive: true });
      for (const width of [360, 1440]) for (const colorScheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme });
        await expect(page.getByRole("heading", { name: "ইন্টারনেট সংযোগ নেই" })).toBeVisible();
        expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).violations).toEqual([]);
        await page.screenshot({ path: join(reviewDir, `offline-${width}-${colorScheme}.png`), fullPage: true });
      }
    }
  }
  finally { await context.setOffline(false); }
});

test("signed-in buyer privacy, traced conversion, COD refusal and account deletion", async ({ browser, baseURL }) => {
  test.skip(!isolated || !process.env.RISH_IDENTITY_SMTP_INBOX, "Requires isolated email and database fixtures.");
  test.setTimeout(420_000);
  const origin = baseURL!, db = connectDatabase(1), fixture = await createCartFixture(), credentials = await seedAuth(db, fixture);
  const customer = await browser.newContext({ baseURL: origin }), staff = await browser.newContext({ baseURL: origin });
  const vendors = await Promise.all(fixture.shopIds.map(() => browser.newContext({ baseURL: origin })));
  const email = fixture.tag + "@example.invalid", page = await customer.newPage();
  let accountId: string | undefined, journey: string | undefined;
  try {
    await page.goto("/sign-in"); await page.getByLabel("Email address").fill(email); await page.getByRole("button", { name: "Send a code" }).click();
    let code = "";
    await expect.poll(async () => {
      const messages = (await (await fetch(`${process.env.RISH_IDENTITY_SMTP_INBOX}/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json()).messages ?? [];
      for (const message of messages) { code = String((await (await fetch(`${process.env.RISH_IDENTITY_SMTP_INBOX}/api/v1/message/${message.ID}`)).json()).Text ?? "").match(/\b\d{6}\b/)?.[0] ?? ""; if (code) return true; }
      return false;
    }, { timeout: 15_000 }).toBe(true);
    await page.getByLabel("Verification code").fill(code); await page.getByRole("button", { name: "Verify code" }).click();
    await expect(page.getByRole("heading", { name: "Your Rish account" })).toBeVisible();
    accountId = (await (await customer.request.get("/api/auth/session")).json()).session.accountId;
    await auth(staff, origin, "backoffice", credentials.staffToken);
    for (const [i, vendor] of vendors.entries()) await auth(vendor, origin, "vendor", credentials.vendorTokens[i]);
    await page.goto(`/catalog?category=${fixture.tag}`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://rish.bd/catalog?category=${fixture.tag}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
    await page.goto("/search?q=" + fixture.tag);
    await expect.poll(async () => page.evaluate(() => sessionStorage.getItem("rish_journey"))).toBeTruthy();
    await expect.poll(async () => { const id = await page.evaluate(() => sessionStorage.getItem("rish_journey")); return (await db`select count(*)::int n from rish_observability.journey_events where journey_id=${id!} and stage='search'`)[0].n; }).toBe(1);
    await page.goto(`/catalog/${fixture.productId}`); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://rish.bd/catalog/${fixture.productId}`);
    const schema = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!); expect(schema["@type"]).toBe("Product"); expect(schema.offers).toHaveLength(3);
    const sitemap = await (await customer.request.get("/sitemap.xml")).text(); expect(sitemap).toContain(`/catalog/${fixture.productId}`); expect(sitemap).toContain(`category=${fixture.tag}`);
    await page.getByRole("button", { name: "Add to cart", exact: true }).click(); await expect(page.getByText("Added to your cart.")).toBeVisible();
    journey = await page.evaluate(() => sessionStorage.getItem("rish_journey") ?? undefined); expect(journey).toBeTruthy();
    await expect.poll(async () => (await db`select count(*)::int n from rish_observability.journey_events where journey_id=${journey!}`)[0].n).toBe(3);
    const cart = await (await customer.request.get("/api/cart")).json();
    const present = cart.groups.flatMap((g: { items: { offerId: string }[] }) => g.items.map(i => i.offerId));
    for (const offerId of fixture.offerIds.filter(id => !present.includes(id))) expect((await post(customer, origin, "/api/cart", { action: "add", offerId, quantity: 1 })).ok()).toBe(true);
    const quote = await (await post(customer, origin, "/api/checkout/quote", { source: { intent: "cart" }, address: { ...testAddress, email }, speed: "standard", payment: "cod" })).json();
    expect(quote.ready).toBe(true);
    const placed = await customer.request.post("/api/checkout/place", { data: { quoteId: quote.id }, headers: { Origin: origin, "X-Rish-Journey": journey! } }); expect(placed.ok()).toBe(true);
    const { orderId } = await placed.json();
    const parcels = await db`select id,shop_id from rish_order.sub_orders where order_id=${orderId}`;
    const first = parcels.find(p => p.shop_id === fixture.shopIds[0])!, second = parcels.find(p => p.shop_id === fixture.shopIds[1])!;
    for (const [i, parcel] of [first, second].entries()) {
      const path = `/vendor/api/shops/${fixture.shopIds[i]}/parcels/${parcel.id}`;
      for (const action of [{ action: "confirm" }, { action: "pack" }, { action: "ship", tracking: { courier: "Fixture", number: "TEST" } }]) expect((await post(vendors[i], origin, path, action)).ok()).toBe(true);
      if (i === 0) expect((await post(vendors[i], origin, path, { action: "deliver" })).ok()).toBe(true);
    }
    const scoped = await (await vendors[0].request.get(`/vendor/api/shops/${fixture.shopIds[0]}/parcels`)).json();
    const own = scoped.parcels.find((p: { parcel: { id: string } }) => p.parcel.id === first.id).parcel;
    expect(own.address.phone).toBe("••••0000"); expect(own.address.email).toBe("");
    expect((await vendors[0].request.get(`/vendor/api/shops/${fixture.shopIds[1]}/parcels`)).status()).toBe(403);
    const staffParcel = `/backoffice/api/orders/parcels/${second.id}`;
    expect((await post(staff, origin, staffParcel, { action: "exception", reason: "Designated doorstep refusal", reasonCode: "cod_refusal" })).ok()).toBe(true);
    expect((await db`select count(*)::int n from rish_order.parcel_events where parcel_id=${second.id} and reason_code='cod_refusal'`)[0].n).toBe(1);
    expect((await customer.request.get(`/api/orders/${orderId}`)).ok()).toBe(true);
    const report = await (await staff.request.get("/backoffice/api/reports")).json();
    expect(report.operations.metrics.journey.cart_orders).toBeGreaterThan(0); expect(report.operations.metrics.delivery.cod_refused).toBeGreaterThan(0);
    const staffPage = await staff.newPage(); await staffPage.goto("/backoffice/reports"); await review(staffPage, origin, "launch-measures");
    await page.goto("/sign-in"); await review(page, origin, "delete-account", async locale => { await page.getByText(deletionCopy[locale].title, { exact: true }).click(); const button = page.getByRole("button", { name: deletionCopy[locale].action }); await expect(button).toBeDisabled(); expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44); });
    // Keep a non-empty cart to verify account-scoped state is actually removed.
    expect((await post(customer, origin, "/api/cart", { action: "add", offerId: fixture.offerIds[0], quantity: 1 })).ok()).toBe(true);
    const sessionCookies = await customer.cookies(); const duplicate = await browser.newContext({ baseURL: origin, storageState: { cookies: sessionCookies, origins: [] } });
    try {
      await page.goto("/sign-in"); await page.getByText(deletionCopy.en.title, { exact: true }).click(); await page.getByLabel(deletionCopy.en.confirm).check();
      await page.getByRole("button", { name: deletionCopy.en.action, exact: true }).click(); await expect(page.getByText(deletionCopy.en.deleted)).toBeVisible();
      expect((await (await customer.request.get("/api/auth/session")).json()).session).toBeNull(); expect((await (await duplicate.request.get("/api/auth/session")).json()).session).toBeNull();
      expect((await duplicate.request.get(`/api/orders/${orderId}`)).status()).toBeGreaterThanOrEqual(400);
    } finally { await duplicate.close(); }
    expect((await db`select count(*)::int n from rish_auth.accounts where id=${accountId!}`)[0].n).toBe(0);
    expect((await db`select count(*)::int n from rish_cart.carts where account_id=${accountId!}`)[0].n).toBe(0);
    expect((await db`select count(*)::int n from rish_observability.journey_orders where journey_id=${journey!}`)[0].n).toBe(0);
    const [retained] = await db`select account_id,owner_key,total_poisha,status from rish_order.orders where id=${orderId}`;
    expect(retained.account_id).toBeNull(); expect(retained.owner_key).toMatch(/^deleted:/); expect(retained.status).toBe("placed"); expect(Number(retained.total_poisha)).toBe(quote.pricing.totalPoisha);
  } finally {
    await Promise.all([customer.close(), staff.close(), ...vendors.map(v => v.close())]);
    if (journey) await db`delete from rish_observability.journey_events where journey_id=${journey}`;
    await db`delete from rish_backoffice.audit where actor_account_id=any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_backoffice.sessions where account_id=any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_backoffice.staff_accounts where account_id=any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_auth.accounts where id=any(${credentials.staffIds}::uuid[])`;
    await db`delete from rish_vendor.shop_memberships where shop_id=any(${fixture.shopIds}::uuid[])`;
    await cleanupCheckoutFixture(fixture, []); await db.end();
  }
});

test("measure home, category and product on simulated mid-range Android and 4G", async ({ browser, baseURL }) => {
  test.skip(!performanceRun, "Requires isolated performance fixture and release image.");
  test.setTimeout(240_000);
  const fixture = await createDetailFixture(), results: unknown[] = [];
  try {
    // Use a deterministic, moderately detailed synthetic image in the isolated catalog.
    const sharp = createRequire(join(process.cwd(), "apps/storefront/package.json"))("sharp") as typeof import("../apps/storefront/node_modules/sharp").default;
    const width = 1200, height = 900, pixels = Buffer.alloc(width * height * 3);
    for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 17 ^ Math.floor(i / (width * 3)) * 31 ^ i >> 7) & 255;
    const jpeg = await sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg({ quality: 78 }).toBuffer();
    const db = connectDatabase(1);
    try {
      await db`update rish_catalog.offer_photos set content=${jpeg}, mime='image/jpeg', name='launch-fixture.jpg' where offer_id=any(${fixture.offerIds}::uuid[])`;
      await db`insert into rish_catalog.offer_photos (offer_id,name,mime,content) values (${fixture.offerIds[1]},'launch-fixture.jpg','image/jpeg',${jpeg})`;
      const [photo] = await db`select id from rish_catalog.offer_photos where offer_id=${fixture.offerIds[0]} limit 1`;
      const response = await fetch(`${baseURL}/api/catalog/photos/${photo.id}?w=320`);
      expect(response.headers.get("content-type")).toBe("image/webp");
      const resized = await sharp(Buffer.from(await response.arrayBuffer())).metadata(); expect(resized.width).toBe(320);
      console.log("Launch image fixture bytes", jpeg.length);
    } finally { await db.end(); }
    for (const locale of ["en", "bn"] as const) for (const [name, path] of [["home", "/"], ["category", `/catalog?category=${fixture.tag}`], ["product", `/catalog/${fixture.productId}?offer=${fixture.offerIds[0]}`]]) {
      const context = await browser.newContext({ ...devices["Pixel 5"], baseURL, serviceWorkers: "block" });
      await context.addCookies([{ name: "rish_locale", value: locale, url: baseURL! }, { name: "rish_theme", value: "day", url: baseURL! }]);
      try {
        const page = await context.newPage(), cdp = await context.newCDPSession(page);
        await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await page.addInitScript(() => {
          const measured = { lcp: 0, cls: 0, interaction: 0 };
          Object.assign(window, { launchMetrics: measured });
          new PerformanceObserver(list => { for (const entry of list.getEntries()) measured.lcp = entry.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver(list => { for (const entry of list.getEntries()) { const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number }; if (!shift.hadRecentInput) measured.cls += shift.value; } }).observe({ type: "layout-shift", buffered: true });
          new PerformanceObserver(list => { for (const entry of list.getEntries()) { const timing = entry as PerformanceEventTiming & { interactionId?: number }; if (timing.interactionId) measured.interaction = Math.max(measured.interaction, timing.duration); } }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
        });
        await page.goto(path, { waitUntil: "load" }); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1000);
        const resources = await page.evaluate(() => (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(entry => entry.initiatorType === "script" || entry.name.includes("/_next/static/chunks/") && new URL(entry.name).pathname.endsWith(".js"))
          .map(entry => ({ name: entry.name, bytes: entry.encodedBodySize })));
        const search = page.getByRole("combobox").first(); await search.click(); await search.pressSequentially("rish", { delay: 50 }); await page.waitForTimeout(500);
        const metrics = await page.evaluate(() => (window as unknown as { launchMetrics: { lcp: number; cls: number; interaction: number } }).launchMetrics);
        const scripts = new Map(resources.map(resource => [resource.name, resource.bytes]));
        let jsGzipBytes = 0;
        for (const url of scripts.keys()) { const script = await page.request.get(url); expect(script.ok()).toBe(true); jsGzipBytes += gzipSync(await script.body()).length; }
        const imageResources = await page.evaluate(() => (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(entry => entry.name.includes("/api/catalog/photos/")).map(entry => ({ width: new URL(entry.name).searchParams.get("w"), bytes: entry.encodedBodySize })));
        const record = { name, locale, ...metrics, imageResources, jsEncodedBytes: [...scripts.values()].reduce((sum, bytes) => sum + bytes, 0), jsGzipBytes };
        results.push(record); console.log("Launch performance", JSON.stringify(record)); expect(record.lcp).toBeGreaterThan(0);
      } finally { await context.close(); }
    }
  } finally {
    await cleanupDetailFixture(fixture);
    if (reviewDir) { await mkdir(reviewDir, { recursive: true }); await writeFile(join(reviewDir, "performance.json"), JSON.stringify(results, null, 2)); }
  }
});
