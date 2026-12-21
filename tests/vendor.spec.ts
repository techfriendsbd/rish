import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { connectDatabase, getDatabase } from "../packages/db/src/client";
import { accounts } from "../packages/db/src/identity-schema";
import { staffAccounts } from "../packages/db/src/backoffice-schema";
import { activationLink } from "../packages/rish/src/backoffice/config";
import { opaqueToken, tokenHash } from "../packages/rish/src/auth/tokens";
import { vendorCopy } from "../packages/rish/src/vendor/copy";
import { blankProfile, defaultPolicy } from "../packages/rish/src/vendor/contracts";
import { fillStaffActivation, fixtureStaffPassword, signInStaff } from "./backoffice-auth-fixtures";

const v = "/vendor/api";
const b = "/backoffice/api";
const copy = vendorCopy.en;
const inbox = process.env.RISH_IDENTITY_SMTP_INBOX;
const reviewDir = process.env.RISH_VENDOR_REVIEW_DIR;
const fixture = process.env.RISH_VENDOR_TEST === "1";
const pdf = Buffer.from("%PDF-1.4\nRish synthetic document fixture\n%%EOF\n");
const replacement = Buffer.from("%PDF-1.4\nRish synthetic replacement fixture\n%%EOF\n");
const logo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ZkAAAAASUVORK5CYII=", "base64");

async function matrix(page: Page, name: string, origin: string, exercise?: (locale: "en" | "bn") => Promise<void | (() => Promise<void>)>) {
  if (!reviewDir) return;
  await mkdir(reviewDir, { recursive: true });
  const route = page.url();
  for (const width of [360, 1440]) for (const locale of ["en", "bn"] as const) for (const theme of ["day", "night"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: "rish_locale", value: locale, url: origin }, { name: "rish_theme", value: theme, url: origin }]);
    await page.reload();
    await expect(page).toHaveURL(route);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const finish = await exercise?.(locale);
    const sizes = await page.evaluate(async () => {
      await document.fonts.ready;
      return { width: innerWidth, scroll: document.documentElement.scrollWidth,
        bangla: document.fonts.check('16px "Noto Sans Bengali"', "বাংলা") };
    });
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.width);
    expect(sizes.bangla).toBe(true);
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations).toEqual([]);
    await page.screenshot({ path: join(reviewDir, `${name}-${width}-${locale}-${theme}.png`), fullPage: true });
    await finish?.();
  }
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: origin }, { name: "rish_theme", value: "day", url: origin }]);
  await page.reload();
}

async function signIn(page: Page, email: string, previous?: string) {
  type Message = { ID: string; To: { Address: string }[] };
  async function messagesForAddress(): Promise<Message[]> {
    const { messages } = await (await fetch(inbox + "/api/v1/search?query=" + encodeURIComponent("to:" + email))).json();
    return (messages ?? []).filter((message: Message) => message.To.some(recipient => recipient.Address === email));
  }
  const existing = inbox ? new Set((await messagesForAddress()).map(message => message.ID)) : new Set<string>();
  await page.goto("/vendor/verify-email");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send a code" }).click();
  let code = "";
  if (!inbox) code = (await page.getByTestId("development-code").textContent())!;
  else await expect.poll(async () => {
    for (const message of await messagesForAddress()) {
      if (existing.has(message.ID)) continue;
      const letter = await (await fetch(inbox + "/api/v1/message/" + message.ID)).json();
      const candidate = String(letter.Text).match(/\b\d{6}\b/)?.[0];
      if (candidate && candidate !== previous) { code = candidate; return true; }
    }
    return false;
  }).toBe(true);
  await page.getByLabel("Verification code").fill(code);
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page).toHaveURL(/\/vendor\/become-a-vendor$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(copy.become);
  return code;
}

test("vendor application and reviewer APIs deny anonymous access", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL! };
  const id = randomUUID();
  expect((await page.request.get(v + "/application")).status()).toBe(401);
  expect((await page.request.put(v + "/application", { headers, data: blankProfile })).status()).toBe(401);
  expect((await page.request.put(v + "/application/documents/tin?name=tin.pdf", { headers, data: pdf })).status()).toBe(401);
  expect((await page.request.post(v + "/application/submit", { headers, data: blankProfile })).status()).toBe(401);
  expect((await page.request.get(v + "/documents/" + id)).status()).toBe(401);
  expect((await page.request.get(v + "/shops/" + id)).status()).toBe(401);
  expect((await page.request.get(b + "/applications")).status()).toBe(401);
  expect((await page.request.get(b + "/applications/" + id)).status()).toBe(401);
  expect((await page.request.get(b + "/vendor-documents/" + id)).status()).toBe(401);
  await page.goto("/vendor/become-a-vendor");
  await expect(page).toHaveURL(/\/vendor\/verify-email$/);
  await page.goto("/backoffice/applications");
  await expect(page).toHaveURL(/\/backoffice\/sign-in$/);
});

test("verified applicants, private document revisions, review decisions and scoped shop access", async ({ browser, baseURL }) => {
  test.skip(!fixture || new URL(baseURL!).hostname !== "localhost", "Requires explicitly enabled isolated fixture database.");
  test.setTimeout(300000);
  const origin = new URL(baseURL!).origin;
  const headers = { Origin: origin };
  const label = randomUUID().slice(0, 8);
  const email = "vendor-" + label + "@example.test";
  const otherEmail = "vendor-other-" + label + "@example.test";
  const reviewerEmail = "reviewer-vendor-" + label + "@example.test";
  const contexts = await Promise.all([browser.newContext({ baseURL }), browser.newContext({ baseURL }), browser.newContext({ baseURL })]);
  const [app, other, staff] = await Promise.all(contexts.map(context => context.newPage()));
  const sql = connectDatabase(1);
  let reviewerId: string | undefined;
  const businessName = "Test Textile " + label;
  const profile = { ...blankProfile, businessName, vendorType: "official" as const, contactName: "Fixture Applicant",
    phone: "01700000000", address: "Synthetic Dhaka address", payoutProvider: "Fixture Bank", payoutAccount: "TEST-ONLY" };
  try {
    const initialCode = await signIn(app, email);
    await matrix(app, "profile-empty", origin);
    await app.getByRole("button", { name: copy.submit, exact: true }).click();
    await expect(app.locator("#profile-businessName-error")).toBeVisible();
    await expect(app.getByLabel(copy.businessName)).toBeFocused();
    for (const field of ["businessName", "contactName", "phone", "address", "payoutProvider", "payoutAccount"] as const) {
      await app.getByLabel(copy[field], { exact: true }).fill(profile[field]);
    }
    await app.getByLabel(copy.vendorType, { exact: true }).selectOption("official");
    await app.getByRole("button", { name: "বাংলা", exact: true }).click();
    await expect(app.getByLabel(vendorCopy.bn.businessName)).toHaveValue(businessName);
    await app.getByRole("button", { name: "EN", exact: true }).click();
    await app.getByRole("button", { name: copy.saveDraft }).click();
    await expect(app.getByRole("status").filter({ hasText: copy.saved })).toBeVisible();
    await app.reload();
    await expect(app.getByLabel(copy.businessName)).toHaveValue(businessName);

    await matrix(app, "upload-pending", origin, async locale => {
      const path = "**/vendor/api/application/documents/tin?**";
      let finish!: () => void;
      const gate = new Promise<void>(resolve => { finish = resolve; });
      await app.route(path, async route => { await gate; await route.abort(); });
      const input = app.locator("#upload-tin");
      await input.focus();
      await expect(input).toBeFocused();
      await input.setInputFiles({ name: "pending.pdf", mimeType: "application/pdf", buffer: pdf });
      await expect(app.getByText(vendorCopy[locale].uploading, { exact: true })).toBeVisible();
      await expect(app.getByLabel(vendorCopy[locale].businessName)).toBeDisabled();
      return async () => {
        finish();
        await expect(app.locator("#error-tin")).toBeVisible();
        await expect(app.getByLabel(vendorCopy[locale].businessName)).toHaveValue(businessName);
        await app.unroute(path);
      };
    });
    await matrix(app, "upload-error", origin, async locale => {
      const t = vendorCopy[locale];
      await app.locator("#upload-tin").setInputFiles({ name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("invalid") });
      await expect(app.locator("#error-tin")).toContainText(t.tin);
      await expect(app.getByLabel(t.businessName)).toHaveValue(businessName);
    });
    await app.locator("#upload-tin").setInputFiles({ name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("invalid") });
    await expect(app.locator("#error-tin")).toContainText(copy.errors.document);
    expect(await app.getByLabel(copy.businessName).inputValue()).toBe(businessName);
    expect((await app.request.put(v + "/application", { headers: { Origin: "https://example.invalid" }, data: profile })).status()).toBe(403);
    expect((await app.request.put(v + "/application/documents/tin?name=large.pdf", {
      headers: { ...headers, "Content-Type": "application/pdf" }, data: Buffer.alloc(5 * 1024 * 1024 + 1)
    })).status()).toBe(413);

    async function upload(kind: string, name: string, content = pdf) {
      await app.locator("#upload-" + kind).setInputFiles({ name, mimeType: "application/pdf", buffer: content });
      await expect(app.getByRole("link", { name })).toBeVisible();
    }
    await upload("tin", "tin.pdf");
    await upload("tradeLicense", "trade.pdf");
    await app.getByRole("button", { name: copy.submit, exact: true }).click();
    await expect(app.locator("#error-vat")).toContainText(copy.errors.missingDocument);
    expect(defaultPolicy.official).toContain("vat");
    await upload("vat", "vat.pdf");
    const data = (await (await app.request.get(v + "/application")).json()).data;
    const id = data.application.id;
    const tin = data.files.find((file: { kind: string }) => file.kind === "tin").id;
    const own = await app.request.get(v + "/documents/" + tin);
    expect(own.status()).toBe(200);
    expect(own.headers()["cache-control"]).toBe("private, no-store");
    expect(await own.body()).toEqual(pdf);
    await signIn(other, otherEmail);
    expect((await (await other.request.get(v + "/application")).json()).data).toBeNull();
    expect((await other.request.get(v + "/documents/" + tin)).status()).toBe(404);
    expect((await other.request.get(b + "/applications/" + id)).status()).toBe(401);
    expect((await app.request.get(v + "/shops/" + randomUUID())).status()).toBe(403);

    await app.getByRole("button", { name: copy.submit, exact: true }).click();
    await expect(app.locator(".vendor-state")).toContainText(copy.submitted);
    await matrix(app, "awaiting-review", origin);
    expect((await app.request.put(v + "/application", { headers, data: profile })).status()).toBe(409);
    const invite = opaqueToken();
    reviewerId = await getDatabase().transaction(async tx => {
      const [account] = await tx.insert(accounts).values({ scope: "backoffice" }).returning();
      await tx.insert(staffAccounts).values({
        accountId: account.id, email: reviewerEmail, status: "invited", permissions: ["vendor.application.read"],
        invitationHash: tokenHash(invite), invitationIssuedAt: new Date(), invitationExpiresAt: new Date(Date.now() + 3600000)
      });
      return account.id;
    });
    await staff.goto(activationLink(new URL(origin), invite));
    await fillStaffActivation(staff);
    await staff.getByRole("button", { name: "Create password", exact: true }).click();
    await expect(staff).toHaveURL(/\/backoffice\/sign-in$/);
    await signInStaff(staff, reviewerEmail, fixtureStaffPassword);
    const reviewerSession = (await (await staff.request.get(b + "/auth/session")).json()).session;
    expect(reviewerSession.accountId).toBe(reviewerId);
    await staff.goto("/backoffice/applications");
    await expect(staff.getByRole("heading", { name: copy.queue })).toBeVisible();
    await staff.getByLabel(copy.searchLabel).fill("no-match-" + label);
    await staff.getByRole("button", { name: copy.filter }).click();
    await expect(staff.getByText(copy.empty)).toBeVisible();
    await matrix(staff, "queue-empty", origin);
    await staff.getByLabel(copy.searchLabel).fill(businessName);
    await staff.getByRole("button", { name: copy.filter }).click();
    await expect(staff.getByRole("link", { name: businessName })).toBeVisible();
    await matrix(staff, "queue", origin);
    await staff.getByRole("link", { name: businessName }).click();
    await expect(staff.getByText(copy.fileRestricted)).toBeVisible();
    expect((await staff.request.get(b + "/vendor-documents/" + tin)).status()).toBe(403);
    expect((await staff.request.post(b + "/applications/" + id, { headers, data: { action: "accepted", reason: "fixture", submission: 1 } })).status()).toBe(403);
    const limited = await (await staff.request.get(b + "/applications/" + id)).json();
    expect(limited.files).toEqual([]);
    expect(limited.history[0].snapshot.documentIds).toEqual([]);
    await sql`update rish_backoffice.staff_accounts set permissions = array['vendor.application.read','vendor.document.read','vendor.application.decide'] where account_id = ${reviewerId}`;
    await staff.reload();
    await expect(staff.getByRole("link", { name: "tin.pdf" })).toBeVisible();
    const downloaded = await staff.request.get(b + "/vendor-documents/" + tin);
    expect(await downloaded.body()).toEqual(pdf);
    await staff.getByLabel(copy.reviewNote).fill("staff-only fixture note");
    await staff.getByRole("button", { name: copy.addNote }).click();
    await expect(staff.getByText("staff-only fixture note")).toBeVisible();
    await matrix(staff, "review", origin);
    await staff.getByLabel(copy.action).selectOption("corrections");
    await staff.getByLabel(copy.reason, { exact: true }).fill("Replace the TIN document.");
    await staff.getByRole("button", { name: copy.confirm }).click();
    await expect(staff.getByText("Replace the TIN document.", { exact: true })).toBeVisible();
    if (inbox) await expect.poll(async () => {
      const { messages } = await (await fetch(inbox + "/api/v1/search?query=" + encodeURIComponent("to:" + email))).json();
      return (messages ?? []).some((message: { Subject: string }) => message.Subject.includes("Changes needed"));
    }).toBe(true);
    await app.reload();
    await expect(app.locator(".vendor-state")).toContainText(copy.corrections);
    await expect(app.locator(".vendor-state")).toContainText("Replace the TIN document.");
    await expect(app.getByText("staff-only fixture note")).toHaveCount(0);
    expect(JSON.stringify(await (await app.request.get(v + "/application")).json())).not.toContain("staff-only fixture note");
    await matrix(app, "corrections", origin);
    await upload("tin", "tin-replacement.pdf", replacement);
    const revised = (await (await app.request.get(v + "/application")).json()).data.files.find((file: { kind: string }) => file.kind === "tin").id;
    expect(revised).not.toBe(tin);
    expect((await staff.request.get(b + "/vendor-documents/" + revised)).status()).toBe(404);
    await app.getByRole("button", { name: copy.resubmit }).click();
    await expect(app.locator(".vendor-state")).toContainText(copy.submitted);
    await staff.reload();
    expect((await staff.request.post(b + "/applications/" + id, { headers, data: { action: "accepted", reason: "stale", submission: 1 } })).status()).toBe(409);
    expect(await (await staff.request.get(b + "/vendor-documents/" + revised)).body()).toEqual(replacement);
    expect(await (await staff.request.get(b + "/vendor-documents/" + tin)).body()).toEqual(pdf);
    await staff.getByLabel(copy.action).selectOption("accepted");
    await staff.getByLabel(copy.reason, { exact: true }).fill("Documents verified.");
    await staff.getByRole("button", { name: copy.confirm }).click();
    await expect(staff.getByRole("heading", { name: copy.shop })).toBeVisible();
    expect((await staff.request.post(b + "/applications/" + id, { headers, data: { action: "accepted", reason: "repeat", submission: 2 } })).status()).toBe(409);
    const memberships = await sql`select m.shop_id, m.account_id from rish_vendor.shop_memberships m
      join rish_vendor.shops s on s.id=m.shop_id where s.application_id=${id}`;
    expect(memberships).toHaveLength(1);
    expect(memberships[0].account_id).toBe(data.application.accountId);
    const shopId = memberships[0].shop_id;
    await app.reload();
    await expect(app.locator(".vendor-state")).toContainText(copy.accepted);
    await matrix(app, "approved", origin);
    await app.getByRole("link", { name: copy.openShop }).click();
    await expect(app.getByRole("heading", { name: copy.shop })).toBeVisible();
    await app.getByLabel(copy.name, { exact: true }).fill(businessName + " Updated");
    await app.getByLabel(copy.description).fill("Synthetic shop description");
    await app.getByLabel(copy.policies).fill("Fixture policy");
    await app.getByLabel(copy.pickupAddress).fill("Synthetic pickup address");
    await app.getByRole("button", { name: copy.saveShop }).click();
    await expect(app.getByRole("status").filter({ hasText: copy.saved })).toBeVisible();
    await app.locator("#shop-logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
    await expect(app.getByRole("img", { name: copy.logo })).toBeVisible();
    await expect.poll(() => app.getByRole("img", { name: copy.logo }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await matrix(app, "shop", origin);
    expect((await (await app.request.get(v + "/shops/" + shopId)).json()).shop.name).toBe(businessName + " Updated");
    expect((await other.request.get(v + "/shops/" + shopId)).status()).toBe(403);
    expect((await other.request.get(v + "/shops/" + shopId + "/logo")).status()).toBe(403);
    expect((await other.request.put(v + "/shops/" + shopId, { headers, data: { name: "bad", description: "", pickupAddress: "bad", policies: "" } })).status()).toBe(403);
    await staff.goto("/backoffice/vendors?q=" + shopId);
    await expect(staff.getByRole("link", { name: businessName + " Updated" })).toBeVisible();
    await matrix(staff, "directory", origin);
    await app.goto("/vendor/become-a-vendor");
    await app.getByRole("button", { name: copy.signOut }).click();
    await expect(app).toHaveURL(/\/vendor\/verify-email$/);
    await sql`update rish_auth.email_challenges set created_at=now()-interval '61 seconds' where email=${email}`;
    await signIn(app, email, initialCode);
    await expect(app.getByRole("link", { name: copy.openShop })).toBeVisible();
    const audit = await sql`select action, actor_account_id, before, after from rish_backoffice.audit where target_id=${id} order by occurred_at`;
    expect(audit.map(row => row.action)).toEqual(["vendor.note", "vendor.corrections", "vendor.accepted"]);
    expect(audit[2]).toMatchObject({ actor_account_id: reviewerId, before: { status: "submitted", submission: 2 }, after: { status: "accepted", submission: 2 } });

    // A second verified applicant uploads the independent-shop requirements and is declined.
    const secondProfile = { ...profile, businessName: "Second Fixture " + label, vendorType: "independent" };
    for (const kind of defaultPolicy.independent) {
      expect((await other.request.put(v + "/application/documents/" + kind + "?name=" + kind + ".pdf", {
        headers: { ...headers, "Content-Type": "application/pdf" }, data: pdf
      })).status()).toBe(200);
    }
    const secondSubmit = await other.request.post(v + "/application/submit", { headers, data: secondProfile });
    expect(secondSubmit.status()).toBe(201);
    const secondId = (await secondSubmit.json()).id;
    expect((await staff.request.post(b + "/applications/" + secondId, {
      headers, data: { action: "declined", reason: "Fixture decline", submission: 1 }
    })).status()).toBe(200);
    await other.reload();
    await expect(other.locator(".vendor-state")).toContainText(copy.declined);
    await expect(other.locator(".vendor-state")).toContainText("Fixture decline");
    expect((await other.request.post(v + "/application/submit", { headers, data: secondProfile })).status()).toBe(409);
    await matrix(other, "declined", origin);
    expect((await sql`select id from rish_vendor.shops where application_id=${secondId}`)).toHaveLength(0);
  } finally {
    // Delete only records reserved for this opt-in test.
    for (const address of [email, otherEmail]) {
      const [row] = await sql`select id, account_id from rish_vendor.applications where email=${address}`;
      if (row) {
        await sql`delete from rish_vendor.shop_memberships where shop_id in (select id from rish_vendor.shops where application_id=${row.id})`;
        await sql`delete from rish_vendor.shops where application_id=${row.id}`;
        await sql`delete from rish_vendor.application_events where application_id=${row.id}`;
        await sql`delete from rish_vendor.documents where application_id=${row.id}`;
        await sql`delete from rish_backoffice.audit where target_id=${row.id}`;
        await sql`delete from rish_vendor.applications where id=${row.id}`;
      }
      await sql`delete from rish_auth.accounts where id in (select account_id from rish_auth.identities where scope='vendor' and email=${address})`;
      await sql`delete from rish_auth.email_challenges where email=${address}`;
    }
    if (reviewerId) {
      await sql`delete from rish_backoffice.challenges where account_id=${reviewerId}`;
      await sql`delete from rish_backoffice.passkeys where account_id=${reviewerId}`;
      await sql`delete from rish_backoffice.sessions where account_id=${reviewerId}`;
      await sql`delete from rish_backoffice.staff_accounts where account_id=${reviewerId}`;
      await sql`delete from rish_auth.accounts where id=${reviewerId}`;
    }
    await sql.end();
    await Promise.all(contexts.map(context => context.close()));
  }
});
