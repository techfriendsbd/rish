import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const apps = [
  { id: "storefront", path: "/", health: "/api/health", en: "Shop across Bangladesh", bn: "সারা বাংলাদেশ থেকে কেনাকাটা" },
  { id: "vendor", path: "/vendor", health: "/vendor/api/health", en: "Sell on Rish", bn: "রিশে বিক্রি করুন" },
  { id: "backoffice", path: "/backoffice", health: "/backoffice/api/health", en: "BackOffice", bn: "ব্যাকঅফিস" }
];

const viewports = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 }
];

for (const app of apps) {
  test(`${app.id} health reports migrated Postgres and revision`, async ({ request }) => {
    const response = await request.get(app.health);
    expect(response.ok()).toBe(true);
    expect(await response.json()).toEqual({
      status: "ok",
      app: app.id,
      revision: process.env.RISH_BUILD_REVISION ?? "local"
    });
    expect(response.headers()["cache-control"]).toBe("no-store");
  });

  for (const viewport of viewports) {
    test(`${app.id} preferences, focus and contrast at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(`${app.path}?from=foundation`);
      const root = page.locator("html");
      const main = page.getByRole("main");
      const headline = page.getByRole("heading", { level: 1 });
      const logo = page.getByRole("img", { name: "Rish", exact: true });
      const language = page.getByRole("button", { name: /^(বাংলা|EN)$/ });
      const themeButton = page.getByRole("button", { name: /^(Use (Day|Night) theme|(দিন|রাত)ের থিম চালু করুন)$/ });

      await expect(root).toHaveAttribute("lang", process.env.RISH_DEFAULT_LOCALE ?? "en");
      await expect(root).toHaveAttribute("data-theme", process.env.RISH_DEFAULT_THEME ?? "day");
      await expect(page.getByRole("link", { name: /^Rish / })).toHaveAttribute("href", app.path);
      await page.keyboard.press("Tab");
      await expect(page.locator(".skip-link")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(main).toBeFocused();

      await page.goto(`${app.path}?from=foundation`);
      const route = page.url();
      for (const [locale, theme] of [["en", "day"], ["en", "night"], ["bn", "night"], ["bn", "day"]] as const) {
        if (await root.getAttribute("lang") !== locale) {
          const previousTheme = await root.getAttribute("data-theme");
          await language.focus();
          await expect(language).toHaveCSS("outline-style", "solid");
          await page.keyboard.press("Enter");
          await expect(root).toHaveAttribute("lang", locale);
          await expect(language).toBeFocused();
          await expect(root).toHaveAttribute("data-theme", previousTheme ?? "");
        }
        if (await root.getAttribute("data-theme") !== theme) {
          await themeButton.focus();
          await expect(themeButton).toHaveCSS("outline-style", "solid");
          await page.keyboard.press("Space");
          await expect(root).toHaveAttribute("data-theme", theme);
          await expect(themeButton).toBeFocused();
          await expect(root).toHaveAttribute("lang", locale);
        }

        await expect(language).toHaveAccessibleName(locale === "en" ? "বাংলা" : "EN");
        await expect(language).toHaveAccessibleDescription(locale === "en" ? "Switch to Bangla" : "ইংরেজিতে বদলান");
        const nextTheme = theme === "day" ? "night" : "day";
        const themeLabels = {
          en: { day: "Use Day theme", night: "Use Night theme" },
          bn: { day: "দিনের থিম চালু করুন", night: "রাতের থিম চালু করুন" }
        };
        await expect(themeButton).toHaveAccessibleName(themeLabels[locale][nextTheme]);
        await expect(themeButton.locator(theme === "day" ? ".lucide-moon" : ".lucide-sun")).toBeVisible();
        const logoSource = new RegExp(`logo-${theme}\\.`);
        await expect(logo).toHaveAttribute("src", logoSource);
        await expect(headline).toHaveText(app[locale]);
        await expect(page).toHaveURL(route);
        await page.reload();
        await expect(root).toHaveAttribute("lang", locale);
        await expect(root).toHaveAttribute("data-theme", theme);
        await expect(logo).toHaveAttribute("src", logoSource);
        await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
        await expect(headline).toHaveText(app[locale]);

        const sizes = await page.evaluate(async () => {
          await document.fonts.ready;
          return {
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth,
            banglaLoaded: document.fonts.check('16px "Noto Sans Bengali"', "বাংলা"),
            targets: Array.from(document.querySelectorAll(".preferences button"), element => {
              const { width, height } = element.getBoundingClientRect();
              return Math.min(width, height);
            })
          };
        });
        expect(sizes.scrollWidth).toBeLessThanOrEqual(sizes.innerWidth);
        expect(sizes.banglaLoaded).toBe(true);
        expect(sizes.targets).toHaveLength(2);
        expect(Math.min(...sizes.targets)).toBeGreaterThanOrEqual(44);

        const scan = await new AxeBuilder({ page }).withTags([
          "wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"
        ]).analyze();
        expect(scan.violations).toEqual([]);

        const reviewDir = process.env.RISH_REVIEW_DIR;
        if (reviewDir) {
          await mkdir(reviewDir, { recursive: true });
          await page.screenshot({ path: join(reviewDir, `${app.id}-${viewport.width}-${locale}-${theme}.png`) });
        }
      }
    });
  }
}

test("same-origin navigation shares preferences across the three apps", async ({ page, baseURL }) => {
  await page.context().addCookies([
    { name: "rish_locale", value: "en", url: baseURL },
    { name: "rish_theme", value: "day", url: baseURL }
  ]);
  await page.goto("/");
  await page.getByRole("button", { name: "বাংলা", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await page.getByRole("button", { name: "রাতের থিম চালু করুন", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await page.getByRole("link", { name: "ভেন্ডর পোর্টালে যান" }).click();
  await expect(page).toHaveURL(/\/vendor$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await page.goto("/backoffice");
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await page.getByRole("link", { name: "মার্কেটপ্লেসে যান" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
});

test("missing pages render the localized shell and a working home link", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "rish_locale", value: "bn", url: baseURL }]);
  const response = await page.goto("/backoffice/missing");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("পৃষ্ঠাটি পাওয়া যায়নি");
  await page.getByRole("link", { name: "মূল পৃষ্ঠায় যান" }).click();
  await expect(page).toHaveURL(/\/backoffice$/);
});
