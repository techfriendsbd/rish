import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { connectDatabase } from "../packages/db/src/client";
import { bootstrapSuperadmin } from "../packages/rish/src/backoffice/staff-store";
import { requireStaff } from "../packages/rish/src/backoffice/session";
import { staffCopy } from "../apps/backoffice/app/components/copy";
import { fillStaffActivation, fillStaffLogin, fixtureStaffPassword, signInStaff } from "./backoffice-auth-fixtures";

const api = "/backoffice/api";
const runFixtures = process.env.RISH_BACKOFFICE_TEST === "1";
const inbox = process.env.RISH_IDENTITY_SMTP_INBOX;
const reviewDir = process.env.RISH_REVIEW_DIR;

async function activate(page: Page, link: string, email: string) {
  await page.goto(link);
  await expect(page).toHaveURL(link);
  await fillStaffActivation(page);
  await page.getByRole("button", { name: staffCopy.en.enroll }).click();
  await expect(page).toHaveURL(/\/backoffice\/sign-in$/);
  await signInStaff(page, email, fixtureStaffPassword);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(staffCopy.en.account);
}

async function token(page: Page) {
  const cookie = (await page.context().cookies()).find(cookie => cookie.name.endsWith("rish_backoffice_session"));
  expect(cookie?.httpOnly).toBe(true);
  return cookie!.value;
}

async function openInviteForm(page: Page, locale: "en" | "bn") {
  const open = page.getByRole("button", { name: staffCopy[locale].createTitle, exact: true });
  if (await open.isVisible()) await open.click();
}

async function inviteLink(page: Page, email: string, previous?: string, container: Page | Locator = page) {
  if (!inbox) {
    const link = container.getByTestId("development-invite");
    await expect(link).toBeVisible();
    if (previous) await expect.poll(async () => {
      const href = await link.getAttribute("href");
      return Boolean(href && href !== previous);
    }).toBe(true);
    return (await link.getAttribute("href"))!;
  }
  let found = "";
  await expect.poll(async () => {
    const { messages } = await (await fetch(`${inbox}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    for (const message of messages ?? []) {
      const letter = await (await fetch(`${inbox}/api/v1/message/${message.ID}`)).json();
      const link = String(letter.Text ?? "").match(/https?:\/\/[^\s]+\/backoffice\/activate(?:\?[^\s#]+)?#[A-Za-z0-9_-]{43}/)?.[0];
      if (link && link !== previous) { found = link; return true; }
    }
    return false;
  }).toBe(true);
  return found;
}

async function matrix(page: Page, name: string, baseURL: string, exercise?: (locale: "en" | "bn") => Promise<void>) {
  if (!reviewDir) return;
  const route = page.url();
  await mkdir(reviewDir, { recursive: true });
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const locale of ["en", "bn"] as const) {
      for (const theme of ["day", "night"] as const) {
        await page.context().addCookies([
          { name: "rish_locale", value: locale, url: baseURL },
          { name: "rish_theme", value: theme, url: baseURL }
        ]);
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
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(results.violations).toEqual([]);
        await page.screenshot({ path: join(reviewDir, `backoffice-${name}-${width}-${locale}-${theme}.png`), fullPage: true });
      }
    }
  }
  await page.context().addCookies([{ name: "rish_locale", value: "en", url: baseURL }, { name: "rish_theme", value: "day", url: baseURL }]);
  await page.reload();
}

test("BackOffice public entry and protected route denial", async ({ page, baseURL }) => {
  await page.goto("/backoffice/sign-in");
  await expect(page.getByRole("button", { name: staffCopy.en.signIn })).toBeVisible();
  expect((await page.request.get(api + "/staff")).status()).toBe(401);
  expect((await page.request.get(api + "/audit")).status()).toBe(401);
  expect((await page.request.post(api + "/staff", {
    headers: { Origin: baseURL! }, data: { email: "anonymous@example.test", permissions: [] }
  })).status()).toBe(401);
  await page.goto("/backoffice/staff");
  await expect(page).toHaveURL(/\/backoffice\/sign-in$/);
  await page.goto("/backoffice/audit");
  await expect(page).toHaveURL(/\/backoffice\/sign-in$/);
  await matrix(page, "sign-in", baseURL!);
});

test("staff invitation, password and OTP, permission gates, disabled access and persisted audit", async ({ browser, baseURL }) => {
  test.skip(!runFixtures || new URL(baseURL!).hostname !== "localhost", "Requires explicitly enabled local fixture database.");
  test.setTimeout(240000);
  const origin = new URL(baseURL!).origin;
  const email = `reviewer-${randomUUID().slice(0, 8)}@example.test`;
  const context = await browser.newContext({ baseURL });
  const staffContext = await browser.newContext({ baseURL });
  const admin = await context.newPage();
  const staff = await staffContext.newPage();
  const sql = connectDatabase(1);
  let adminId: string | undefined;
  let staffId: string | undefined;
  try {
    const bootstrap = await bootstrapSuperadmin();
    adminId = bootstrap.row.accountId;
    await signInStaff(admin, bootstrap.row.email, bootstrap.password, true);
    const adminToken = await token(admin);
    await expect(admin.getByRole("link", { name: staffCopy.en.staff })).toBeVisible();
    const bearer = { Authorization: `Bearer ${adminToken}` };
    expect((await staff.request.get(api + "/staff", { headers: bearer })).status()).toBe(200);
    expect((await staff.request.get(api + "/staff", { headers: { Authorization: `Bearer ${adminToken}x` } })).status()).toBe(401);
    expect((await admin.request.post(api + "/staff", { headers: { Origin: "https://example.test" }, data: { email, permissions: [] } })).status()).toBe(403);

    await admin.getByRole("link", { name: staffCopy.en.staff }).click();
    await expect(admin.getByRole("heading", { name: staffCopy.en.staff, exact: true })).toBeVisible();
    const inviteForm = admin.locator("#invite-form");
    await matrix(admin, "provision", origin, locale => openInviteForm(admin, locale));
    await matrix(admin, "invalid-email", origin, async locale => {
      await openInviteForm(admin, locale);
      await inviteForm.getByRole("button", { name: staffCopy[locale].invite }).click();
      await expect(inviteForm.locator("#staff-email-error")).toHaveText(staffCopy[locale].invalidEmail);
    });
    await openInviteForm(admin, "en");
    await inviteForm.getByLabel(staffCopy.en.email).fill(email);
    await inviteForm.getByLabel(staffCopy.en.permissions["vendor.application.read"], { exact: true }).check();
    // A preference change must not erase the in-progress invitation.
    await admin.getByRole("button", { name: "বাংলা", exact: true }).click();
    await expect(inviteForm.getByLabel(staffCopy.bn.email)).toHaveValue(email);
    await expect(inviteForm.getByLabel(staffCopy.bn.permissions["vendor.application.read"], { exact: true })).toBeChecked();
    await admin.getByRole("button", { name: "EN", exact: true }).click();
    await inviteForm.getByRole("button", { name: staffCopy.en.invite }).click();
    const firstInvite = await inviteLink(admin, email);
    const row = admin.locator(".bo-staff-row").filter({ hasText: email });
    await expect(row).toContainText(staffCopy.en.invited);
    const staffRows = await (await admin.request.get(api + "/staff")).json();
    staffId = staffRows.staff.find((record: { email: string }) => record.email === email).accountId;
    expect(staffRows.staff.find((record: { email: string }) => record.email === email)).not.toHaveProperty("invitationHash");

    await row.locator("summary").click();
    await row.getByRole("button", { name: staffCopy.en.resend }).click();
    const newInvite = await inviteLink(admin, email, firstInvite, row);
    expect(newInvite).not.toBe(firstInvite);
    await staff.goto(firstInvite);
    await fillStaffActivation(staff);
    await staff.getByRole("button", { name: staffCopy.en.enroll }).click();
    await expect(staff.locator(".auth-error[role=alert]")).toHaveText(staffCopy.en.errors.expired);
    await matrix(staff, "expired-invite", origin, async locale => {
      await fillStaffActivation(staff);
      await staff.getByRole("button", { name: staffCopy[locale].enroll }).click();
      await expect(staff.locator(".auth-error[role=alert]")).toHaveText(staffCopy[locale].errors.expired);
    });
    await staff.goto(newInvite);
    await matrix(staff, "activation", origin);
    await activate(staff, newInvite, email);
    const staffToken = await token(staff);
    await requireStaff(staffToken, "vendor.application.read");
    await expect(requireStaff(staffToken, "vendor.document.read")).rejects.toMatchObject({ code: "forbidden" });

    expect((await staff.request.post(api + "/staff", { headers: { Origin: origin }, data: { email: "denied@example.test", permissions: [] } })).status()).toBe(403);
    expect((await staff.request.get(api + "/audit")).status()).toBe(403);
    await staff.goto("/backoffice/staff");
    await expect(staff.getByRole("heading", { level: 1 })).toHaveText(staffCopy.en.restricted);
    await matrix(staff, "permission-denied", origin);
    await staff.goto("/backoffice");
    await matrix(staff, "staff-access", origin);

    await admin.reload();
    await row.locator("summary").click();
    await row.getByLabel(staffCopy.en.permissions["vendor.document.read"], { exact: true }).check();
    await row.getByRole("button", { name: staffCopy.en.save }).click();
    await expect(row.getByRole("status")).toContainText(staffCopy.en.saved);
    await expect(row.locator("p.bo-muted")).toContainText(staffCopy.en.permissions["vendor.document.read"]);
    await requireStaff(staffToken, "vendor.document.read");
    await matrix(admin, "staff-management", origin, async () => { await row.locator("summary").click(); });
    const readPermission = row.getByLabel(staffCopy.en.permissions["vendor.application.read"], { exact: true });
    if (!await readPermission.isVisible()) await row.locator("summary").click();
    await readPermission.uncheck();
    await row.getByRole("button", { name: staffCopy.en.save }).click();
    await expect.poll(async () => (await requireStaff(staffToken)).permissions).not.toContain("vendor.application.read");

    // Returning sign-in uses the enrolled credential and revokes the previous session on sign-out.
    await staff.getByRole("button", { name: staffCopy.en.signOut }).click();
    await expect(staff).toHaveURL(/\/backoffice\/sign-in$/);
    await expect(requireStaff(staffToken)).rejects.toMatchObject({ code: "unauthorized" });
    await signInStaff(staff, email, fixtureStaffPassword);
    const returningToken = await token(staff);
    expect((await requireStaff(returningToken)).accountId).toBe(staffId);

    await row.getByRole("button", { name: staffCopy.en.disable, exact: true }).click();
    await row.getByRole("button", { name: staffCopy.en.confirmDisable }).click();
    await expect(row).toContainText(staffCopy.en.disabled);
    await expect(requireStaff(returningToken)).rejects.toMatchObject({ code: "unauthorized" });
    await staff.goto("/backoffice/sign-in");
    await fillStaffLogin(staff, email, fixtureStaffPassword);
    await expect(staff.locator(".auth-error[role=alert]")).toHaveText(staffCopy.en.errors.proof);

    await row.getByRole("button", { name: staffCopy.en.reinvite }).click();
    const restoredInvite = await inviteLink(admin, email, newInvite, row);
    expect(restoredInvite).not.toBe(newInvite);
    await expect(row).toContainText(staffCopy.en.invited);
    await admin.getByRole("link", { name: staffCopy.en.audit }).click();
    await expect(admin.getByRole("heading", { name: staffCopy.en.actions["staff.disable"] })).toBeVisible();
    await matrix(admin, "audit", origin);

    const audit = await sql`select actor_account_id, occurred_at, target_id, before, after
      from rish_backoffice.audit where action = 'staff.disable' and target_id = ${staffId!}`;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor_account_id: adminId, target_id: staffId, before: { status: "active" }, after: { status: "disabled" } });
    expect(audit[0].occurred_at).toBeTruthy();
    expect(Object.keys(audit[0].before).sort()).toEqual(["invitationExpiresAt", "permissions", "status", "superadmin"]);
    expect(Object.keys(audit[0].after).sort()).toEqual(["invitationExpiresAt", "permissions", "status", "superadmin"]);

    const recovered = await bootstrapSuperadmin(true);
    expect(recovered.row.accountId).toBe(adminId);
    expect(recovered.password).not.toBe(bootstrap.password);
    await expect(requireStaff(adminToken)).rejects.toMatchObject({ code: "unauthorized" });
    await admin.goto("/backoffice/sign-in");
    await fillStaffLogin(admin, bootstrap.row.email, bootstrap.password);
    await expect(admin.locator(".auth-error[role=alert]")).toHaveText(staffCopy.en.errors.proof);
    await signInStaff(admin, recovered.row.email, recovered.password);
  } finally {
    // Opt-in local fixtures only. Clean up only accounts created by this test.
    const [createdStaff] = await sql`select account_id from rish_backoffice.staff_accounts where email = ${email}`;
    for (const id of [staffId ?? createdStaff?.account_id, adminId]) {
      if (!id) continue;
      await sql`delete from rish_backoffice.challenges where account_id = ${id}`;
      await sql`delete from rish_backoffice.passkeys where account_id = ${id}`;
      await sql`delete from rish_backoffice.sessions where account_id = ${id}`;
      await sql`delete from rish_backoffice.audit where target_type = 'staff' and target_id = ${id}`;
      await sql`delete from rish_backoffice.staff_accounts where account_id = ${id}`;
      await sql`delete from rish_auth.accounts where id = ${id}`;
    }
    await sql.end();
    await context.close();
    await staffContext.close();
  }
});
