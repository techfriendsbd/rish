import { expect, type Page } from "@playwright/test";
import { staffCopy } from "../apps/backoffice/app/components/copy";
import { superadminEmail, superadminOtpEmail } from "../packages/rish/src/backoffice/contracts";

export const fixtureStaffPassword = "Ab1$cd2@";
const inbox = process.env.RISH_IDENTITY_SMTP_INBOX;

export async function fillStaffActivation(page: Page, password = fixtureStaffPassword) {
  await page.locator("#staff-password").fill(password);
  await page.locator("#staff-password-confirm").fill(password);
}

export async function fillStaffLogin(page: Page, email: string, password: string) {
  await page.locator("#staff-email").fill(email);
  await page.locator("#staff-password").fill(password);
  await page.getByRole("button", { name: staffCopy.en.signIn, exact: true }).click();
}

async function emails(recipient: string): Promise<{ ID: string }[]> {
  const { messages } = await (await fetch(`${inbox}/api/v1/search?query=${encodeURIComponent(`to:${recipient}`)}`)).json();
  return (messages ?? []).filter((message: { To: { Address: string }[] }) => message.To.some(address => address.Address === recipient));
}

export async function signInStaff(page: Page, email: string, password: string, checkProof = false) {
  const recipient = email === superadminEmail ? superadminOtpEmail : email;
  const previous = inbox ? new Set((await emails(recipient)).map(message => message.ID)) : new Set<string>();
  await page.goto("/backoffice/sign-in");
  const response = page.waitForResponse(response => response.url().endsWith("/backoffice/api/auth/password") && response.request().method() === "POST");
  await fillStaffLogin(page, email, password);
  const { challenge, developmentCode } = await (await response).json();
  if (inbox) expect(developmentCode).toBeUndefined();
  await expect(page.locator("#staff-otp")).toBeVisible();
  let code: string;
  if (!inbox) {
    code = (await page.getByTestId("development-otp").locator("bdi").textContent())!;
  } else {
    code = "";
    await expect.poll(async () => {
      for (const message of await emails(recipient)) {
        if (previous.has(message.ID)) continue;
        const letter = await (await fetch(`${inbox}/api/v1/message/${message.ID}`)).json();
        code = String(letter.Text ?? "").match(/\b\d{6}\b/)?.[0] ?? "";
        if (code) return true;
      }
      return false;
    }).toBe(true);
  }
  expect(code).toMatch(/^\d{6}$/);
  const origin = new URL(page.url()).origin;
  if (checkProof) {
    expect((await (await page.request.get("/backoffice/api/auth/session")).json()).session).toBeNull();
    const wrong = code === "000000" ? "000001" : "000000";
    expect((await page.request.post("/backoffice/api/auth/password", {
      headers: { Origin: origin }, data: { action: "otp", email, challenge, code: wrong }
    })).status()).toBe(401);
  }
  await page.locator("#staff-otp").fill(code);
  await page.getByRole("button", { name: staffCopy.en.verifyOtp }).click();
  await expect(page).toHaveURL(/\/backoffice$/);
  if (checkProof) expect((await page.request.post("/backoffice/api/auth/password", {
    headers: { Origin: origin }, data: { action: "otp", email, challenge, code }
  })).status()).toBe(410);
}
