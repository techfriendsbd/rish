import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { connectDatabase, getDatabase } from "../packages/db/src/client";
import { issueIdentitySession, readIdentitySession, revokeIdentitySession } from "../packages/rish/src/auth/identity-store";

const development = process.env.RISH_IDENTITY_DEV_TEST === "1";
const smtpInbox = process.env.RISH_IDENTITY_SMTP_INBOX;
const guestEnabled = development || Boolean(smtpInbox) || process.env.RISH_IDENTITY_GUEST_TEST === "1";

const scopes = [
  { scope: "customer", path: "/sign-in", session: "/api/auth/session" },
  { scope: "vendor", path: "/vendor/verify-email", session: "/vendor/api/auth/session" }
] as const;

const labels = {
  en: {
    email: "Email address", send: "Send a code", code: "Verification code", verify: "Verify code",
    resend: "Send a new code", change: "Change email address", invalidEmail: "Enter a valid email address.",
    invalidCode: "Check the six-digit code and try again.", expired: "This code has expired or was already used. Request a new code.",
    customer: "Your Rish account", vendor: "Become a Vendor"
  },
  bn: {
    email: "ইমেইল ঠিকানা", send: "কোড পাঠান", code: "যাচাই কোড", verify: "কোড যাচাই করুন",
    resend: "নতুন কোড পাঠান", change: "ইমেইল ঠিকানা বদলান", invalidEmail: "সঠিক ইমেইল ঠিকানা লিখুন।",
    invalidCode: "ছয় সংখ্যার কোডটি দেখে আবার চেষ্টা করুন।",
    expired: "কোডটির মেয়াদ শেষ হয়েছে বা এটি আগে ব্যবহার করা হয়েছে। নতুন কোড চান।",
    customer: "আপনার রিশ অ্যাকাউন্ট", vendor: "ভেন্ডর হন"
  }
};

async function inboxCode(page: Page, email: string, locale: "en" | "bn", previous?: string) {
  if (development) {
    const output = page.getByTestId("development-code");
    await expect(output).toBeVisible();
    if (previous) await expect(output).not.toHaveText(previous);
    return (await output.textContent())!;
  }
  let found = "";
  await expect.poll(async () => {
    const { messages } = await (await fetch(`${smtpInbox}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    for (const message of messages ?? []) {
      const letter = await (await fetch(`${smtpInbox}/api/v1/message/${message.ID}`)).json();
      const text = String(letter.Text ?? "");
      const code = text.match(/\b\d{6}\b/)?.[0];
      if (code && code !== previous && text.includes(locale === "en" ? "10 minutes" : "১০ মিনিট")) {
        found = code;
        return true;
      }
    }
    return false;
  }).toBe(true);
  return found;
}

async function expireCode(email: string) {
  const sql = connectDatabase(1);
  try {
    await sql`update rish_auth.email_challenges set expires_at = now() - interval '1 second',
      created_at = now() - interval '61 seconds' where email = ${email} and consumed_at is null`;
  } finally {
    await sql.end();
  }
}

async function session(page: Page, path: string) {
  const response = await page.request.get(path, { maxRetries: 1 });
  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toBe("no-store");
  return (await response.json()).session as { accountId: string; scope: string } | null;
}

async function review(page: Page, name: string) {
  await expect(page).toHaveTitle(/\S/);
  // Verify the field text and action targets are still usable after translation and zoom-width changes.
  const rendered = await page.locator(".auth-screen").evaluate(async element => {
    await document.fonts.ready;
    return {
      fits: document.documentElement.scrollWidth <= innerWidth,
      banglaLoaded: document.fonts.check('16px "Noto Sans Bengali"', "বাংলা"),
      targets: Array.from(element.querySelectorAll("button")).filter(button => button.getBoundingClientRect().height > 0).map(button => button.getBoundingClientRect().height)
    };
  });
  expect(rendered.fits).toBe(true);
  expect(rendered.banglaLoaded).toBe(true);
  expect(rendered.targets.every(height => height >= 44)).toBe(true);
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(scan.violations).toEqual([]);
  const directory = process.env.RISH_IDENTITY_REVIEW_DIR;
  if (directory) {
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: join(directory, `${name}.png`), fullPage: true });
  }
}

for (const flow of scopes) {
  for (const width of [360, 1440]) {
    for (const locale of ["en", "bn"] as const) {
      for (const theme of ["day", "night"] as const) {
        test(`${flow.scope} email entry and recovery at ${width} px in ${locale} ${theme}`, async ({ page, baseURL }) => {
          test.skip(!development && !smtpInbox, "Requires development code delivery or an isolated SMTP test inbox.");
          const email = `identity-${randomUUID()}@example.test`;
          const copy = labels[locale];
          const evidence = `${flow.scope}-${width}-${locale}-${theme}`;
          await page.setViewportSize({ width, height: 900 });
          await page.context().addCookies([
            { name: "rish_locale", value: locale, url: baseURL },
            { name: "rish_theme", value: theme, url: baseURL }
          ]);
          await page.goto(flow.path);
          expect(await session(page, flow.session)).toBeNull();
          await review(page, `${evidence}-entry`);
          const input = page.getByLabel(copy.email, { exact: true });
          const send = page.getByRole("button", { name: copy.send, exact: true });
          await input.fill("bad-address");
          await send.click();
          await expect(input).toHaveValue("bad-address");
          await expect(page.locator(".auth-screen").getByRole("alert")).toHaveText(copy.invalidEmail);
          await review(page, `${evidence}-invalid-email`);

          await input.fill(email);
          await page.keyboard.press("Tab");
          await expect(send).toBeFocused();
          await expect(send).toHaveCSS("outline-style", "solid");
          await page.keyboard.press("Enter");
          const codeField = page.getByLabel(copy.code, { exact: true });
          await expect(codeField).toBeVisible();
          const original = await inboxCode(page, email, locale);
          await expect(codeField).toBeFocused();
          await review(page, `${evidence}-code`);
          await codeField.fill(original === "000000" ? "111111" : "000000");
          await page.getByRole("button", { name: copy.verify }).click();
          await expect(page.locator(".auth-screen").getByRole("alert")).toHaveText(copy.invalidCode);
          await review(page, `${evidence}-wrong-code`);

          await expireCode(email);
          await page.reload();
          await expect(codeField).toBeVisible();
          await codeField.fill(original);
          await page.getByRole("button", { name: copy.verify }).click();
          await expect(page.locator(".auth-screen").getByRole("alert")).toHaveText(copy.expired);
          await review(page, `${evidence}-expired`);

          await page.getByRole("button", { name: copy.resend }).click();
          const replacement = await inboxCode(page, email, locale, original);
          await expect(codeField).toBeFocused();
          const digits = locale === "bn" ? replacement.replace(/\d/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]) : replacement;
          await codeField.fill(digits);
          await page.getByRole("button", { name: copy.verify }).click();
          await expect(page.getByRole("heading", { level: 1 })).toHaveText(copy[flow.scope]);
          expect(await session(page, flow.session)).toMatchObject({ scope: flow.scope });
          await review(page, `${evidence}-verified`);
        });
      }
    }
  }
}

test("returning email sign-in keeps the same account, scopes stay isolated, and logout revokes the cookie", async ({ page, baseURL }) => {
  test.skip(!development && !smtpInbox, "Requires development code delivery or an isolated SMTP test inbox.");
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: baseURL }]);
  const email = `returning-${randomUUID()}@example.test`;
  let oldCode: string | undefined;
  async function signIn() {
    await page.getByLabel(labels.en.email).fill(email.toUpperCase());
    await page.getByRole("button", { name: labels.en.send }).click();
    oldCode = await inboxCode(page, email, "en", oldCode);
    await page.getByLabel(labels.en.code).fill(oldCode);
    await page.getByRole("button", { name: labels.en.verify }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(labels.en.customer);
    return session(page, "/api/auth/session");
  }

  await page.goto("/sign-in");
  const initial = await signIn();
  const cookie = (await page.context().cookies()).find(item => item.name.endsWith("rish_customer_session"));
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  expect(await session(page, "/vendor/api/auth/session")).toBeNull();
  expect(await session(page, "/backoffice/api/auth/session")).toBeNull();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByLabel(labels.en.email)).toBeVisible();
  expect(await session(page, "/api/auth/session")).toBeNull();
  await page.context().addCookies([cookie!]);
  expect(await session(page, "/api/auth/session")).toBeNull();

  const sql = connectDatabase(1);
  try {
    await sql`update rish_auth.email_challenges set created_at = now() - interval '61 seconds' where email = ${email}`;
  } finally {
    await sql.end();
  }
  expect(await signIn()).toEqual(initial);
});

test("guest continuity covers the public entry point and never grants app access", async ({ page, baseURL }) => {
  test.skip(!guestEnabled, "Requires a configured guest signing key.");
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: baseURL }]);
  await page.goto("/sign-in");
  const guest = async () => {
    const response = await page.request.get("/api/guest/session");
    expect(response.headers()["cache-control"]).toBe("no-store");
    return (await response.json()).guest;
  };

  expect(await guest()).toBeNull();
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/$/);
  const initial = await guest();
  expect(initial).toMatchObject({ id: expect.any(String), expiresAt: expect.any(String) });
  expect(Date.parse(initial.expiresAt) - Date.now()).toBeGreaterThan(29 * 86_400_000);
  await page.reload();
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await guest()).toEqual(initial);
  expect(await session(page, "/api/auth/session")).toBeNull();
  expect(await session(page, "/vendor/api/auth/session")).toBeNull();
  expect(await session(page, "/backoffice/api/auth/session")).toBeNull();
});

test("the vendor profile entry redirects an unverified browser", async ({ page }) => {
  await page.goto("/vendor/become-a-vendor");
  await expect(page).toHaveURL(/\/vendor\/verify-email$/);
  expect(await session(page, "/vendor/api/auth/session")).toBeNull();
});

test("mock Google redirect preserves the Storefront entry and reports cancelled consent", async ({ page }) => {
  test.skip(!development, "Needs development-only dummy Google configuration.");
  await page.goto("/sign-in");
  await page.route("https://accounts.google.com/o/oauth2/v2/auth?**", async route => {
    const params = new URL(route.request().url()).searchParams;
    const callback = new URL(params.get("redirect_uri")!);
    expect(callback.pathname).toBe("/api/auth/google/callback");
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("code_challenge")).toHaveLength(43);
    expect(params.get("nonce")).toHaveLength(43);
    expect(params.get("state")).toHaveLength(43);
    callback.search = new URLSearchParams({ state: params.get("state")!, error: "access_denied" }).toString();
    await route.fulfill({ status: 303, headers: { Location: callback.toString() } });
  });
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.locator(".auth-screen").getByRole("alert")).toHaveText("Google sign-in was cancelled. You can try again.");
  expect(await session(page, "/api/auth/session")).toBeNull();
  await page.goto("/api/auth/google/callback?state=unrecognized");
  await expect(page.locator(".auth-screen").getByRole("alert")).toHaveText("We couldn’t sign you in with Google. Try again or use email.");
});

test("mock Google subjects survive email changes, share no credential with matching email, and serialize first sign-in", async () => {
  test.skip(!development, "Requires the isolated local integration database.");
  const db = getDatabase();
  const email = `provider-${randomUUID()}@example.test`;
  const sub = randomUUID();
  const emailSession = await db.transaction(tx => issueIdentitySession(tx, {
    scope: "customer", provider: "email", subject: email, email
  }));
  const google = (subject: string, address: string) => db.transaction(tx => issueIdentitySession(tx, {
    scope: "customer", provider: "google", subject, email: address
  }));
  const [first, parallel] = await Promise.all([google(sub, email), google(sub, email)]);
  const changed = await google(sub, `changed-${email}`);
  const collision = await google(randomUUID(), email);
  const account = (token: string) => readIdentitySession("customer", token);
  const initial = await account(first.token);
  expect(initial).toMatchObject({ provider: "google", email: `changed-${email}` });
  expect((await account(parallel.token))?.accountId).toBe(initial?.accountId);
  expect((await account(changed.token))?.accountId).toBe(initial?.accountId);
  expect((await account(emailSession.token))?.accountId).not.toBe(initial?.accountId);
  expect((await account(collision.token))?.accountId).not.toBe(initial?.accountId);
  expect(await readIdentitySession("backoffice", first.token)).toBeNull();
  for (const { token } of [first, parallel, changed, collision, emailSession]) {
    await revokeIdentitySession(db, "customer", token);
  }
});

test("verification keeps the pending email through locale and theme changes and reload", async ({ page, baseURL }) => {
  test.skip(!development && !smtpInbox, "Requires development code delivery or an isolated SMTP test inbox.");
  await page.context().addCookies([
    { name: "rish_locale", value: "en", url: baseURL },
    { name: "rish_theme", value: "day", url: baseURL }
  ]);
  await page.goto("/vendor/verify-email");
  const email = `preferences-${randomUUID()}@example.test`;
  await page.getByLabel(labels.en.email).fill(email);
  await page.route("**/vendor/verify-email", async route => {
    if (route.request().method() === "POST") {
      await new Promise(resolve => setTimeout(resolve, 700));
    }
    await route.continue();
  }, { times: 1 });
  await page.getByRole("button", { name: labels.en.send }).click();
  await expect(page.getByRole("button", { name: "Sending code…" })).toBeDisabled();
  const code = await inboxCode(page, email, "en");
  await page.getByRole("button", { name: "বাংলা", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await page.getByRole("button", { name: "রাতের থিম চালু করুন", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.getByLabel(labels.bn.code).fill(code);
  await page.getByRole("button", { name: labels.bn.verify }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(labels.bn.vendor);
});
